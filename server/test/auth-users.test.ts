import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { sql } from 'kysely';
import { createHash } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { AttemptLimiter } from '../src/auth/attempt-limiter';
import { DATABASE, Database } from '../src/db/database.module';
import { buildOpenApi } from '../src/openapi/document';
import { bootstrapAdmin } from '../src/users/bootstrap-admin';
import { initialsOf } from '../src/users/users.service';

const ADMIN = { identifier: 'root.admin', password: 'admin-password-1' };
const PASSWORD = 'user-password-1';
const GENERIC = { code: 'INVALID_CREDENTIALS', message: 'The username, email or password is incorrect.', fieldErrors: [] };

describe('sign-in, sessions and users', () => {
  let app: INestApplication;
  let db: Database;
  let adminId: number;
  let admin: ReturnType<typeof request.agent>;
  let counter = 0;

  const http = () => request(app.getHttpServer());
  const agent = () => request.agent(app.getHttpServer());

  async function signIn(identifier: string, password = PASSWORD) {
    const a = agent();
    await a.post('/api/v1/auth/sign-in').send({ identifier, password }).expect(200);
    return a;
  }

  async function newUser(extra: Record<string, unknown> = {}) {
    const username = `user${++counter}`;
    const res = await admin
      .post('/api/v1/users')
      .send({ username, displayName: `Test User${counter}`, email: `${username}@example.test`, password: PASSWORD, ...extra })
      .expect(201);
    // Most tests want a settled account; the forced change (P-30) has its own tests.
    await db.updateTable('users').set({ password_change_reason: null }).where('id', '=', res.body.id).execute();
    return res.body as { id: number; username: string; email: string };
  }

  const setLastSeen = (userId: number, secondsAgo: number) =>
    db
      .updateTable('sessions')
      .set({ last_seen_at: sql`now() - make_interval(secs => ${secondsAgo})` })
      .where('user_id', '=', userId)
      .execute();

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(module.createNestApplication({ logger: false }));
    await app.init();
    db = app.get(DATABASE);
    // Other test files may leave admins behind; this one asserts on how many exist.
    await db.updateTable('users').set({ active: false }).where('site_role', '=', 'admin').execute();
    adminId = await bootstrapAdmin(db, {
      username: ADMIN.identifier,
      displayName: 'Root Admin',
      email: 'root.admin@example.test',
      password: ADMIN.password,
    });
    admin = await signIn(ADMIN.identifier, ADMIN.password);
  });

  afterAll(() => app.close());

  beforeEach(() => app.get(AttemptLimiter).reset());

  describe('bootstrap', () => {
    it('refuses once an active admin exists', async () => {
      await expect(
        bootstrapAdmin(db, { username: 'second', displayName: 'Second', email: 'second@example.test', password: 'long-enough-1' }),
      ).rejects.toThrow('already exists');
    });

    it('refuses a short password', async () => {
      await expect(bootstrapAdmin(db, { username: 'third', displayName: 'T', email: 't@example.test', password: 'short' })).rejects.toThrow('password');
    });
  });

  describe('sign-in (US-01, US-04, N-SEC)', () => {
    it('accepts the username or the email, in any case, and records the time', async () => {
      const user = await newUser();
      expect((await admin.get(`/api/v1/users/${user.id}`)).body.lastSignInAt).toBeNull();

      for (const identifier of [user.username, user.email, user.email.toUpperCase(), `  ${user.username.toUpperCase()} `]) {
        const res = await http().post('/api/v1/auth/sign-in').send({ identifier, password: PASSWORD }).expect(200);
        expect(res.body.id).toBe(user.id);
      }
      const row = await admin.get(`/api/v1/users/${user.id}`);
      expect(Date.now() - new Date(row.body.lastSignInAt).getTime()).toBeLessThan(60_000);
    });

    it('gives one generic answer for every kind of failure', async () => {
      const wrong = await newUser();
      const deactivated = await newUser();
      await admin.post(`/api/v1/users/${deactivated.id}/deactivate`).expect(200);
      const deleted = await newUser();
      await admin.delete(`/api/v1/users/${deleted.id}`).expect(204);

      const attempts = [
        { identifier: wrong.username, password: 'wrong-password' },
        { identifier: 'nobody-at-all', password: PASSWORD },
        { identifier: deactivated.username, password: PASSWORD },
        { identifier: deleted.username, password: PASSWORD },
      ];
      for (const attempt of attempts) {
        const res = await http().post('/api/v1/auth/sign-in').send(attempt).expect(401);
        expect(res.body).toEqual(GENERIC);
      }
    });

    it('sets a protected cookie and stores only hashes', async () => {
      const user = await newUser();
      const res = await http().post('/api/v1/auth/sign-in').send({ identifier: user.username, password: PASSWORD }).expect(200);
      const cookie = (res.headers['set-cookie'] as unknown as string[])[0];
      expect(cookie).toMatch(/^ijira_session=/);
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('SameSite=Lax');
      expect(cookie).toContain('Max-Age=28800');

      const token = decodeURIComponent(cookie.split(';')[0].split('=')[1]);
      const session = await db.selectFrom('sessions').selectAll().where('user_id', '=', user.id).executeTakeFirstOrThrow();
      expect(session.token_hash).toBe(createHash('sha256').update(token).digest('hex'));
      expect(session.token_hash).not.toBe(token);

      const row = await db.selectFrom('users').select('password_hash').where('id', '=', user.id).executeTakeFirstOrThrow();
      expect(row.password_hash).toMatch(/^\$argon2id\$/);
    });

    it('never returns a password hash', async () => {
      const user = await newUser();
      const res = await admin.get(`/api/v1/users/${user.id}`).expect(200);
      expect(JSON.stringify(res.body)).not.toContain('argon2');
      expect(res.body).not.toHaveProperty('passwordHash');
      expect(res.body).not.toHaveProperty('password_hash');
    });

    it('blocks repeated failures, even with the right password next, for known and unknown names alike', async () => {
      const user = await newUser();
      for (const identifier of [user.username, 'no-such-person']) {
        for (let i = 0; i < 10; i++) {
          await http().post('/api/v1/auth/sign-in').send({ identifier, password: 'wrong-password' }).expect(401);
        }
      }
      for (const identifier of [user.username, 'no-such-person']) {
        const res = await http().post('/api/v1/auth/sign-in').send({ identifier, password: PASSWORD }).expect(429);
        expect(res.body.code).toBe('TOO_MANY_ATTEMPTS');
      }
    });

    it('refuses a malformed request in the shared shape', async () => {
      const res = await http().post('/api/v1/auth/sign-in').send({ identifier: 'x' }).expect(400);
      expect(res.body.code).toBe('VALIDATION_FAILED');
    });
  });

  describe('sessions (N-SEC)', () => {
    it('works until sign-out, after which the same cookie is refused', async () => {
      const user = await newUser();
      const res = await http().post('/api/v1/auth/sign-in').send({ identifier: user.username, password: PASSWORD }).expect(200);
      const cookie = (res.headers['set-cookie'] as unknown as string[])[0].split(';')[0];

      const me = await http().get('/api/v1/me').set('Cookie', cookie).expect(200);
      expect(me.body.id).toBe(user.id);
      expect(me.headers['cache-control']).toBe('no-store');

      const out = await http().post('/api/v1/auth/sign-out').set('Cookie', cookie).expect(204);
      expect((out.headers['set-cookie'] as unknown as string[])[0]).toMatch(/^ijira_session=;/);

      const after = await http().get('/api/v1/me').set('Cookie', cookie).expect(401);
      expect(after.body.code).toBe('UNAUTHENTICATED');
      await http().post('/api/v1/auth/sign-out').set('Cookie', cookie).expect(204);
      await http().post('/api/v1/auth/sign-out').expect(204);
    });

    it('replaces the session a request already carried', async () => {
      const user = await newUser();
      const a = await signIn(user.username);
      await a.post('/api/v1/auth/sign-in').send({ identifier: user.username, password: PASSWORD }).expect(200);
      const count = await db.selectFrom('sessions').select((eb) => eb.fn.countAll<number>().as('n')).where('user_id', '=', user.id).executeTakeFirstOrThrow();
      expect(count.n).toBe(1);
    });

    it('refuses a made-up cookie', async () => {
      await http().get('/api/v1/me').set('Cookie', 'ijira_session=made-up').expect(401);
    });

    it('ends after 8 hours idle, and stays alive with use', async () => {
      const user = await newUser();
      const a = await signIn(user.username);

      await setLastSeen(user.id, 8 * 3600 - 60);
      const renewed = await a.get('/api/v1/me').expect(200);
      expect((renewed.headers['set-cookie'] as unknown as string[])[0]).toContain('Max-Age=28800');
      const row = await db
        .selectFrom('sessions')
        .select(sql<number>`extract(epoch from now() - last_seen_at)`.as('age'))
        .where('user_id', '=', user.id)
        .executeTakeFirstOrThrow();
      expect(row.age).toBeLessThan(60);

      await setLastSeen(user.id, 8 * 3600 + 1);
      await a.get('/api/v1/me').expect(401);
    });

    it('clears out expired sessions at the next sign-in', async () => {
      const user = await newUser();
      await signIn(user.username);
      await setLastSeen(user.id, 8 * 3600 + 1);
      const other = await newUser();
      await signIn(other.username);
      expect(await db.selectFrom('sessions').select('user_id').where('user_id', '=', user.id).execute()).toEqual([]);
    });
  });

  describe('site roles (US-05)', () => {
    it('gives a User 403 on every site admin API', async () => {
      const user = await newUser();
      const a = await signIn(user.username);
      const paths = buildOpenApi(app).paths;
      const adminRoutes = Object.entries(paths).filter(([path]) => /^\/api\/v1\/users|product-name/.test(path));
      let checked = 0;
      for (const [path, item] of adminRoutes) {
        for (const method of Object.keys(item as object)) {
          const res = await (a as unknown as Record<string, (p: string) => request.Test>)[method](path.replace('{id}', String(adminId)));
          expect(res.status, `${method} ${path}`).toBe(403);
          expect(res.body.code).toBe('FORBIDDEN');
          checked++;
        }
      }
      expect(checked).toBe(9);
      // The admin it aimed at is untouched.
      expect((await admin.get(`/api/v1/users/${adminId}`)).body.active).toBe(true);
    });

    it('applies a role change to live sessions at once', async () => {
      const user = await newUser();
      const a = await signIn(user.username);
      await a.get('/api/v1/users').expect(403);
      await admin.patch(`/api/v1/users/${user.id}`).send({ siteRole: 'admin' }).expect(200);
      await a.get('/api/v1/users').expect(200);
      await admin.patch(`/api/v1/users/${user.id}`).send({ siteRole: 'user' }).expect(200);
      await a.get('/api/v1/users').expect(403);
    });

    it('lets a site admin change the product name, with a real session', async () => {
      await admin.put('/api/v1/settings/product-name').send({ productName: 'iJIRA' }).expect(200);
    });
  });

  describe('last admin', () => {
    it('refuses to remove the only active admin, and allows it once there is another', async () => {
      for (const attempt of [
        () => admin.post(`/api/v1/users/${adminId}/deactivate`),
        () => admin.delete(`/api/v1/users/${adminId}`),
        () => admin.patch(`/api/v1/users/${adminId}`).send({ siteRole: 'user' }),
      ]) {
        const res = await attempt().expect(409);
        expect(res.body.code).toBe('LAST_ADMIN');
      }

      const second = await newUser({ siteRole: 'admin' });
      await admin.patch(`/api/v1/users/${second.id}`).send({ siteRole: 'user' }).expect(200);
    });

    it('keeps one admin when two remove each other at once', async () => {
      const x = await newUser({ siteRole: 'admin' });
      const y = await newUser({ siteRole: 'admin' });
      const asX = await signIn(x.username);
      const asY = await signIn(y.username);
      // Take the root admin out of the count, so x and y are the only two.
      await db.updateTable('users').set({ active: false }).where('id', '=', adminId).execute();
      try {
        await Promise.all([asX.post(`/api/v1/users/${y.id}/deactivate`), asY.post(`/api/v1/users/${x.id}/deactivate`)]);
        const left = await db.selectFrom('users').select('id').where('id', 'in', [x.id, y.id]).where('active', '=', true).execute();
        expect(left).toHaveLength(1);
      } finally {
        await db.updateTable('users').set({ active: true }).where('id', '=', adminId).execute();
      }
      await db.updateTable('users').set({ site_role: 'user' }).where('id', 'in', [x.id, y.id]).execute();
    });
  });

  describe('profile (US-03)', () => {
    it('defaults capacity to 40, zone to UTC, and the avatar to initials', async () => {
      const user = await newUser({ displayName: 'Asha Rao' });
      const a = await signIn(user.username);
      const me = (await a.get('/api/v1/me').expect(200)).body;
      expect(me).toMatchObject({ weeklyCapacityHours: 40, timeZone: 'UTC', avatarUrl: null, initials: 'AR', employeeId: null, siteRole: 'user', active: true });
    });

    it('edits display name, avatar and time zone, and records old and new in the audit log (P-31)', async () => {
      const user = await newUser();
      const a = await signIn(user.username);
      const res = await a.patch('/api/v1/me').send({ displayName: 'New Name', avatarUrl: 'https://example.test/a.png', timeZone: 'Asia/Kolkata' }).expect(200);
      expect(res.body).toMatchObject({ displayName: 'New Name', initials: 'NN', avatarUrl: 'https://example.test/a.png', timeZone: 'Asia/Kolkata' });

      const audit = await db.selectFrom('audit_log').selectAll().where('action', '=', 'user.update').where('entity_id', '=', String(user.id)).executeTakeFirstOrThrow();
      expect(audit.actor_id).toBe(user.id);
      expect(audit.detail).toMatchObject({ changes: { name: { new: 'New Name' }, time_zone: { old: 'UTC', new: 'Asia/Kolkata' } } });
      await a.patch('/api/v1/me').send({ avatarUrl: null }).expect(200);
    });

    it('leaves email, employee ID and capacity to admins (P-31)', async () => {
      const user = await newUser();
      const a = await signIn(user.username);
      for (const body of [{ email: 'mine@example.test' }, { employeeId: 'E1' }, { weeklyCapacityHours: 30 }]) {
        const res = await a.patch('/api/v1/me').send(body).expect(400);
        expect(res.body.fieldErrors[0].field).toBe(Object.keys(body)[0]);
      }
      const email = `edited${counter}@example.test`;
      const res = await admin.patch(`/api/v1/users/${user.id}`).send({ email, employeeId: 'E1', weeklyCapacityHours: 37.5 }).expect(200);
      expect(res.body).toMatchObject({ email, employeeId: 'E1', weeklyCapacityHours: 37.5 });
      await agent().post('/api/v1/auth/sign-in').send({ identifier: email, password: PASSWORD }).expect(200);
      const audit = await db.selectFrom('audit_log').selectAll().where('action', '=', 'user.update').where('entity_id', '=', String(user.id)).executeTakeFirstOrThrow();
      expect(audit.actor_id).toBe(adminId);
      expect(audit.detail).toMatchObject({ changes: { weekly_capacity_hours: { old: 40, new: 37.5 } } });
    });

    it('writes no audit row when nothing changed', async () => {
      const user = await newUser();
      const a = await signIn(user.username);
      await a.patch('/api/v1/me').send({ timeZone: 'UTC' }).expect(200);
      expect(await db.selectFrom('audit_log').select('id').where('action', '=', 'user.update').where('entity_id', '=', String(user.id)).execute()).toEqual([]);
    });

    it.each([
      ['timeZone', 'Mars/Olympus'],
      ['timeZone', '+05:30'],
      ['displayName', ' '],
      ['displayName', null],
      ['avatarUrl', 'javascript:alert(1)'],
      ['avatarUrl', 'http://example.test/a.png'],
    ])('refuses %s = %j on the profile', async (field, value) => {
      const user = await newUser();
      const a = await signIn(user.username);
      const res = await a.patch('/api/v1/me').send({ [field]: value }).expect(400);
      expect(res.body.fieldErrors.map((e: { field: string }) => e.field)).toContain(field);
    });

    it('does not let people change their own role, status or username', async () => {
      const user = await newUser();
      const a = await signIn(user.username);
      for (const body of [{ siteRole: 'admin' }, { active: false }, { username: 'taken-over' }, { passwordHash: 'x' }, { passwordChangeRequired: null }]) {
        await a.patch('/api/v1/me').send(body).expect(400);
      }
      expect((await a.get('/api/v1/me')).body).toMatchObject({ siteRole: 'user', username: user.username });
    });

    it('reports a taken email or username as a conflict on the field', async () => {
      const first = await newUser();
      const second = await newUser();
      const res = await admin.patch(`/api/v1/users/${second.id}`).send({ email: first.email.toUpperCase() }).expect(409);
      expect(res.body).toMatchObject({ code: 'EMAIL_TAKEN', fieldErrors: [{ field: 'email' }] });

      const dup = await admin.post('/api/v1/users').send({ username: first.username.toUpperCase(), displayName: 'D', email: 'dup@example.test', password: PASSWORD }).expect(409);
      expect(dup.body).toMatchObject({ code: 'USERNAME_TAKEN', fieldErrors: [{ field: 'username' }] });
    });

    it('works out initials sensibly', () => {
      expect(initialsOf('Asha Rao')).toBe('AR');
      expect(initialsOf('Mary Ann de Souza')).toBe('MS');
      expect(initialsOf('madonna')).toBe('M');
      expect(initialsOf('  ')).toBe('');
    });
  });

  it.each([
    ['weeklyCapacityHours', -1],
    ['weeklyCapacityHours', 169],
    ['weeklyCapacityHours', '40'],
    ['weeklyCapacityHours', null],
    ['email', 'not-an-email'],
    ['email', null],
  ])('refuses %s = %j from an admin', async (field, value) => {
    const user = await newUser();
    const res = await admin.patch(`/api/v1/users/${user.id}`).send({ [field]: value }).expect(400);
    expect(res.body.fieldErrors.map((e: { field: string }) => e.field)).toContain(field);
  });

  describe('forced password change (P-30)', () => {
    async function freshAccount(): Promise<{ id: number; username: string }> {
      const username = `fresh${++counter}`;
      const res = await admin.post('/api/v1/users').send({ username, displayName: 'Fresh One', email: `${username}@example.test`, password: 'temporary-1' }).expect(201);
      return res.body;
    }

    it('applies to a new account: only me, password change and sign-out until it clears', async () => {
      const user = await freshAccount();
      const a = agent();
      const signedIn = await a.post('/api/v1/auth/sign-in').send({ identifier: user.username, password: 'temporary-1' }).expect(200);
      expect(signedIn.body.passwordChangeRequired).toBe('new_account');
      expect((await a.get('/api/v1/me').expect(200)).body.passwordChangeRequired).toBe('new_account');
      for (const call of [() => a.patch('/api/v1/me').send({ timeZone: 'UTC' }), () => a.get('/api/v1/spaces'), () => a.get('/api/v1/me/preferences'), () => a.get('/api/v1/statuses')]) {
        const res = await call().expect(403);
        expect(res.body.code).toBe('PASSWORD_CHANGE_REQUIRED');
      }

      const same = await a.post('/api/v1/me/password').send({ newPassword: 'temporary-1' }).expect(400);
      expect(same.body).toMatchObject({ code: 'SAME_PASSWORD', fieldErrors: [{ field: 'newPassword' }] });
      // The temporary password isn't asked for again.
      await a.post('/api/v1/me/password').send({ newPassword: 'my-own-password' }).expect(204);
      expect((await a.get('/api/v1/me').expect(200)).body.passwordChangeRequired).toBeNull();
      await a.get('/api/v1/spaces').expect(200);
    });

    it('applies after an admin reset, and needs the current password again once cleared', async () => {
      const user = await newUser();
      await admin.post(`/api/v1/users/${user.id}/password`).send({ newPassword: 'reset-temp-1' }).expect(204);
      expect((await admin.get(`/api/v1/users/${user.id}`)).body.passwordChangeRequired).toBe('reset');
      const a = await signIn(user.username, 'reset-temp-1');
      await a.get('/api/v1/spaces').expect(403);
      await a.post('/api/v1/auth/sign-out').expect(204);
      const b = await signIn(user.username, 'reset-temp-1');
      await b.post('/api/v1/me/password').send({ newPassword: 'chosen-after-reset' }).expect(204);
      const res = await b.post('/api/v1/me/password').send({ newPassword: 'another-one-here' }).expect(400);
      expect(res.body.fieldErrors[0].field).toBe('currentPassword');
    });

    it('does not apply to the bootstrapped admin', async () => {
      expect((await admin.get('/api/v1/me')).body.passwordChangeRequired).toBeNull();
    });

    it('publishes the length rule for the client', async () => {
      const res = await http().get('/api/v1/settings/public').expect(200);
      expect(res.body).toMatchObject({ passwordMinLength: 8, passwordMaxLength: 128 });
    });
  });

  describe('preferences (NV-02, SP-05)', () => {
    it('saves, replaces, lists and removes per user', async () => {
      const one = await signIn((await newUser()).username);
      const two = await signIn((await newUser()).username);
      await one.put('/api/v1/me/preferences/sidebar').send({ value: { width: 280, collapsed: false } }).expect(200);
      await one.put('/api/v1/me/preferences/tabs:PTB').send({ value: { order: ['summary', 'board'], hidden: [] } }).expect(200);
      const replaced = await one.put('/api/v1/me/preferences/sidebar').send({ value: { width: 300 } }).expect(200);
      expect(replaced.body.value).toEqual({ width: 300 });
      expect((await one.get('/api/v1/me/preferences')).body.items.map((p: { key: string }) => p.key)).toEqual(['sidebar', 'tabs:PTB']);
      expect((await two.get('/api/v1/me/preferences')).body.items).toEqual([]);
      expect((await two.get('/api/v1/me/preferences/sidebar').expect(200)).body).toEqual({ key: 'sidebar', value: null, updatedAt: null });
      await one.delete('/api/v1/me/preferences/sidebar').expect(204);
      expect((await one.get('/api/v1/me/preferences/sidebar').expect(200)).body.value).toBeNull();
    });

    it('refuses bad keys, non-objects and oversized values', async () => {
      const a = await signIn((await newUser()).username);
      await a.put('/api/v1/me/preferences/Bad Key').send({ value: {} }).expect(400);
      await a.put('/api/v1/me/preferences/sidebar').send({ value: [1, 2] }).expect(400);
      await a.put('/api/v1/me/preferences/sidebar').send({ value: 'x' }).expect(400);
      await a.put('/api/v1/me/preferences/sidebar').send({ value: { big: 'x'.repeat(17 * 1024) } }).expect(400);
    });
  });

  describe('user lookup', () => {
    it('finds active people without emails, for any signed-in user', async () => {
      const tag = `zqlook${Date.now()}`;
      const found = await newUser({ displayName: `${tag} Found` });
      const gone = await newUser({ displayName: `${tag} Gone` });
      await admin.post(`/api/v1/users/${gone.id}/deactivate`).expect(200);
      const a = await signIn((await newUser()).username);
      const res = await a.get('/api/v1/user-lookup').query({ search: tag }).expect(200);
      expect(res.body.items.map((u: { id: number }) => u.id)).toEqual([found.id]);
      expect(res.body.items[0]).not.toHaveProperty('email');
      expect(res.body.items[0]).toMatchObject({ displayName: `${tag} Found`, active: true });
    });
  });

  describe('passwords (US-02)', () => {
    it('changes your own after checking the current one, and ends your other sessions', async () => {
      const user = await newUser();
      const here = await signIn(user.username);
      const elsewhere = await signIn(user.username);

      const wrong = await here.post('/api/v1/me/password').send({ currentPassword: 'wrong', newPassword: 'brand-new-password' }).expect(400);
      expect(wrong.body).toMatchObject({ code: 'WRONG_PASSWORD', fieldErrors: [{ field: 'currentPassword' }] });
      await elsewhere.get('/api/v1/me').expect(200);

      const same = await here.post('/api/v1/me/password').send({ currentPassword: PASSWORD, newPassword: PASSWORD }).expect(400);
      expect(same.body.code).toBe('SAME_PASSWORD');
      await here.post('/api/v1/me/password').send({ currentPassword: PASSWORD, newPassword: 'brand-new-password' }).expect(204);
      await here.get('/api/v1/me').expect(200);
      await elsewhere.get('/api/v1/me').expect(401);

      await http().post('/api/v1/auth/sign-in').send({ identifier: user.username, password: PASSWORD }).expect(401);
      await http().post('/api/v1/auth/sign-in').send({ identifier: user.username, password: 'brand-new-password' }).expect(200);
    });

    it('stops guessing the current password', async () => {
      const user = await newUser();
      const a = await signIn(user.username);
      for (let i = 0; i < 10; i++) await a.post('/api/v1/me/password').send({ currentPassword: 'wrong', newPassword: 'brand-new-password' }).expect(400);
      await a.post('/api/v1/me/password').send({ currentPassword: PASSWORD, newPassword: 'brand-new-password' }).expect(429);
    });

    it('refuses a password that is too short or too long', async () => {
      const user = await newUser();
      const a = await signIn(user.username);
      for (const newPassword of ['short', 'x'.repeat(129)]) {
        await a.post('/api/v1/me/password').send({ currentPassword: PASSWORD, newPassword }).expect(400);
      }
    });

    it('lets an admin reset one, which ends that user\'s sessions and leaves no secret in the log', async () => {
      const user = await newUser();
      const a = await signIn(user.username);
      await admin.post(`/api/v1/users/${user.id}/password`).send({ newPassword: 'reset-by-admin-1' }).expect(204);
      await a.get('/api/v1/me').expect(401);
      const again = await http().post('/api/v1/auth/sign-in').send({ identifier: user.username, password: 'reset-by-admin-1' }).expect(200);
      expect(again.body.passwordChangeRequired).toBe('reset');

      const rows = await db.selectFrom('audit_log').selectAll().where('entity_id', '=', String(user.id)).execute();
      expect(rows.map((r) => r.action)).toEqual(expect.arrayContaining(['user.create', 'user.password_reset', 'auth.sign_in']));
      expect(JSON.stringify(rows)).not.toMatch(/reset-by-admin|argon2|user-password/);
    });
  });

  describe('deactivate and delete (US-02)', () => {
    it('deactivates: ends sessions, blocks sign-in, keeps the record, and can be undone', async () => {
      const user = await newUser();
      const a = await signIn(user.username);
      const res = await admin.post(`/api/v1/users/${user.id}/deactivate`).expect(200);
      expect(res.body.active).toBe(false);
      await a.get('/api/v1/me').expect(401);
      await http().post('/api/v1/auth/sign-in').send({ identifier: user.username, password: PASSWORD }).expect(401);
      await admin.get(`/api/v1/users/${user.id}`).expect(200);
      await admin.post(`/api/v1/users/${user.id}/deactivate`).expect(200);

      await admin.post(`/api/v1/users/${user.id}/reactivate`).expect(200);
      await http().post('/api/v1/auth/sign-in').send({ identifier: user.username, password: PASSWORD }).expect(200);
    });

    it('stops a deactivated user\'s session even if the row escapes the revoke', async () => {
      const user = await newUser();
      const a = await signIn(user.username);
      await db.updateTable('users').set({ active: false }).where('id', '=', user.id).execute();
      await a.get('/api/v1/me').expect(401);
    });

    it('deletes by anonymising: Former user, identifiers and credentials cleared and reusable, history kept (P-29, P-38)', async () => {
      const user = await newUser({ employeeId: 'E77', avatarUrl: 'https://example.test/x.png' });
      const a = await signIn(user.username);
      await admin.patch(`/api/v1/users/${user.id}`).send({ displayName: 'Renamed Person' }).expect(200);
      await admin.delete(`/api/v1/users/${user.id}`).expect(204);

      await a.get('/api/v1/me').expect(401);
      await admin.get(`/api/v1/users/${user.id}`).expect(404);
      await admin.delete(`/api/v1/users/${user.id}`).expect(404);
      await http().post('/api/v1/auth/sign-in').send({ identifier: user.email, password: PASSWORD }).expect(401);

      const row = await db.selectFrom('users').selectAll().where('id', '=', user.id).executeTakeFirstOrThrow();
      expect(row).toMatchObject({ name: 'Former user', username: null, email: null, employee_id: null, avatar: null, password_hash: null, active: false });
      expect(row.deleted_at).toBeInstanceOf(Date);

      // The audit trail keeps its rows and links, without the details that named them.
      const audit = await db.selectFrom('audit_log').select(['action', 'detail', 'actor_id']).where('entity_id', '=', String(user.id)).where('entity', '=', 'user').execute();
      expect(audit.map((r) => r.action)).toEqual(expect.arrayContaining(['user.create', 'user.update', 'auth.sign_in', 'user.delete']));
      const text = JSON.stringify(audit);
      expect(text).not.toContain(user.username);
      expect(text).not.toContain(user.email);
      expect(text).not.toContain('Renamed Person');

      // Identifiers are free again, and several Former users coexist.
      const again = await admin.post('/api/v1/users').send({ username: user.username, displayName: 'New Owner', email: user.email, password: PASSWORD }).expect(201);
      await admin.delete(`/api/v1/users/${again.body.id}`).expect(204);
      const former = await db.selectFrom('users').select('id').where('name', '=', 'Former user').where('id', 'in', [user.id, again.body.id]).execute();
      expect(former).toHaveLength(2);
    });
  });

  describe('admin list (US-04)', () => {
    it('pages by display name without repeats, and filters', async () => {
      const tag = `zqlist${Date.now()}`;
      const ids: number[] = [];
      for (const displayName of [`${tag} b`, `${tag} A`, `${tag} c`, `${tag} D`, `${tag} E`]) ids.push((await newUser({ displayName })).id);
      await admin.post(`/api/v1/users/${ids[4]}/deactivate`).expect(200);

      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const res: request.Response = await admin.get('/api/v1/users').query({ search: tag, limit: 2, ...(cursor ? { cursor } : {}) }).expect(200);
        expect(res.body.items.length).toBeLessThanOrEqual(2);
        expect(res.body.items[0]).toHaveProperty('lastSignInAt');
        seen.push(...res.body.items.map((u: { displayName: string }) => u.displayName.slice(tag.length + 1)));
        cursor = res.body.nextCursor;
      } while (cursor);
      expect(seen).toEqual(['A', 'b', 'c', 'D', 'E']);

      const active = await admin.get('/api/v1/users').query({ search: tag, status: 'active' }).expect(200);
      expect(active.body.items).toHaveLength(4);
      const deactivated = await admin.get('/api/v1/users').query({ search: tag, status: 'deactivated' }).expect(200);
      expect(deactivated.body.items.map((u: { id: number }) => u.id)).toEqual([ids[4]]);
    });

    it('treats search wildcards as plain text', async () => {
      const res = await admin.get('/api/v1/users').query({ search: '%' }).expect(200);
      expect(res.body.items).toEqual([]);
    });

    it('refuses a bad cursor and answers 404 for ids that cannot exist', async () => {
      for (const cursor of ['not-base64-json', Buffer.from('null').toString('base64url'), Buffer.from('{"name":"a","id":"1;drop"}').toString('base64url')]) {
        const res = await admin.get('/api/v1/users').query({ cursor }).expect(400);
        expect(res.body.code).toBe('INVALID_CURSOR');
      }
      for (const id of ['abc', '0', '-1', '99999999999', '1.5']) await admin.get(`/api/v1/users/${id}`).expect(404);
    });
  });
});
