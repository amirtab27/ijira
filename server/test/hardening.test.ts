import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { rateLimit } from '../src/common/rate-limit';
import { createHarness, PASSWORD } from './helpers/harness';

const saved = { ...process.env };
afterEach(() => {
  for (const k of ['COOKIE_SECURE', 'TRUST_PROXY', 'RATE_LIMIT_PER_MINUTE', 'NODE_ENV']) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

/** P-12 hardening: cookies, proxy trust, request limits, audit coverage. */
describe('hardening (P-12, N-SEC, N-AUDIT)', () => {
  describe('session cookie', () => {
    let h: Awaited<ReturnType<typeof createHarness>>;
    let username: string;
    beforeAll(async () => {
      h = await createHarness();
      username = (await h.person()).username;
    });
    afterAll(() => h.app.close());
    const cookieFor = async () => {
      const res = await request(h.app.getHttpServer()).post('/api/v1/auth/sign-in').send({ identifier: username, password: PASSWORD }).expect(200);
      return (res.headers['set-cookie'] as unknown as string[])[0];
    };

    it('is HttpOnly and SameSite=Lax always, and Secure when COOKIE_SECURE=true', async () => {
      process.env.COOKIE_SECURE = 'true';
      expect(await cookieFor()).toMatch(/HttpOnly/);
      expect(await cookieFor()).toMatch(/Secure/);
      expect(await cookieFor()).toMatch(/SameSite=Lax/);
    });

    it('is Secure by default in production and plain in development', async () => {
      delete process.env.COOKIE_SECURE;
      process.env.NODE_ENV = 'production';
      expect(await cookieFor()).toMatch(/Secure/);
      process.env.NODE_ENV = 'development';
      expect(await cookieFor()).not.toMatch(/Secure/);
      process.env.COOKIE_SECURE = 'false';
      process.env.NODE_ENV = 'production';
      expect(await cookieFor()).not.toMatch(/Secure/);
    });

    it('lasts 8 hours in the browser to match the idle limit, and is cleared on sign-out', async () => {
      expect(await cookieFor()).toMatch(/Max-Age=28800/);
      const out = await request(h.app.getHttpServer()).post('/api/v1/auth/sign-out');
      expect((out.headers['set-cookie'] as unknown as string[])[0]).toMatch(/Expires=Thu, 01 Jan 1970/);
    });

    it('sends the security headers and no-store', async () => {
      const res = await request(h.app.getHttpServer()).get('/api/v1/health');
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['strict-transport-security']).toBeDefined();
      expect(res.headers['x-powered-by']).toBeUndefined();
    });
  });

  describe('trust proxy', () => {
    const failedSignInIp = async (header: string) => {
      const h = await createHarness();
      const p = await h.person();
      await request(h.app.getHttpServer()).post('/api/v1/auth/sign-in').set('X-Forwarded-For', header).send({ identifier: p.username, password: 'wrong-password-x' }).expect(401);
      const row = await h.db.selectFrom('audit_log').select('detail').where('action', '=', 'auth.sign_in_failed').where('entity_id', '=', String(p.id)).executeTakeFirstOrThrow();
      await h.app.close();
      return (row.detail as { ip: string }).ip;
    };

    it('ignores X-Forwarded-For when unset, so a caller cannot choose the address that is limited and logged', async () => {
      delete process.env.TRUST_PROXY;
      expect(await failedSignInIp('203.0.113.9')).not.toBe('203.0.113.9');
    });

    it('uses the forwarded address when TRUST_PROXY=1', async () => {
      process.env.TRUST_PROXY = '1';
      expect(await failedSignInIp('203.0.113.9')).toBe('203.0.113.9');
    });
  });

  describe('request limit', () => {
    it('counts per address in a window, resets, and skips health', () => {
      let clock = 0;
      const limiter = rateLimit(3, 1000, () => clock);
      const sent: { status?: number; headers: Record<string, string> }[] = [];
      const call = (path = '/api/v1/me', ip = '1.1.1.1') => {
        const res = { headers: {} as Record<string, string>, status(n: number) { this.statusCode = n; return this; }, statusCode: 200, setHeader(k: string, v: string) { this.headers[k] = v; }, json() { return this; } };
        let passed = false;
        limiter({ path, ip } as never, res as never, () => (passed = true));
        sent.push({ status: res.statusCode, headers: res.headers });
        return passed;
      };
      expect([call(), call(), call(), call()]).toEqual([true, true, true, false]);
      expect(sent[3]).toMatchObject({ status: 429, headers: { 'Retry-After': '1' } });
      expect(call('/api/v1/me', '2.2.2.2')).toBe(true);
      expect(call('/api/v1/health')).toBe(true);
      clock = 1001;
      expect(call()).toBe(true);
    });

    it('answers 429 in the shared error shape through the app', async () => {
      process.env.RATE_LIMIT_PER_MINUTE = '4';
      const h = await createHarness();
      const http = request(h.app.getHttpServer());
      for (let i = 0; i < 4; i++) await http.get('/api/v1/settings/public').expect(200);
      const res = await http.get('/api/v1/settings/public').expect(429);
      expect(res.body).toEqual({ code: 'RATE_LIMITED', message: 'Too many requests. Wait a moment and try again.', fieldErrors: [] });
      expect(res.headers['retry-after']).toBeDefined();
      await http.get('/api/v1/health').expect(200);
      await h.app.close();
    });
  });

  describe('audit log coverage (N-AUDIT)', () => {
    it('records who and what for items, permissions, workflows and users', async () => {
      const h = await createHarness();
      const admin = await h.person('admin');
      const key = h.spaceKey();
      await admin.agent.post('/api/v1/spaces').send({ template: 'scrum', name: key, key }).expect(201);
      const types = (await admin.agent.get(`/api/v1/spaces/${key}/work-types`)).body.items as { id: number; name: string }[];
      const item = (await admin.agent.post(`/api/v1/spaces/${key}/work-items`).send({ workTypeId: types[0].id, summary: 'Audited' }).expect(201)).body;
      await admin.agent.patch(`/api/v1/work-items/${item.key}`).send({ summary: 'Audited again' }).expect(200);
      const roles = (await admin.agent.get(`/api/v1/spaces/${key}/roles`)).body.items as { id: number; name: string }[];
      const person = await h.person();
      await admin.agent.post(`/api/v1/spaces/${key}/members`).send({ userIds: [person.id], roleId: roles[0].id }).expect(204);
      await admin.agent.patch(`/api/v1/spaces/${key}/members/${person.id}`).send({ roleId: roles[1].id }).expect(204);
      await admin.agent.delete(`/api/v1/spaces/${key}/members/${person.id}`).expect(204);
      const wf = (await admin.agent.post('/api/v1/workflows').send({ name: `Audit wf ${key}` }).expect(201)).body;
      await admin.agent.post(`/api/v1/users/${person.id}/deactivate`).expect(200);
      const rows = await h.db.selectFrom('audit_log').select(['action', 'actor_id', 'entity', 'entity_id', 'created_at']).where('actor_id', '=', admin.id).execute();
      const actions = rows.map((r) => r.action);
      for (const a of ['space.create', 'work_item.create', 'work_item.update', 'space_member.add', 'space_member.role_change', 'space_member.remove', 'workflow.create', 'user.deactivate']) expect(actions, a).toContain(a);
      expect(rows.every((r) => r.created_at instanceof Date && r.actor_id === admin.id)).toBe(true);
      expect(rows.find((r) => r.action === 'workflow.create')!.entity_id).toBe(String(wf.id));
      await h.app.close();
    });
  });
});
