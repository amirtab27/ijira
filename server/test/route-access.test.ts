import { DiscoveryModule, DiscoveryService, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { IS_PUBLIC, REQUIRED_SITE_ROLE } from '../src/auth/auth.decorators';
import { createHarness } from './helpers/harness';
import { ROUTE_ACCESS } from './helpers/route-access';

type Route = { method: string; path: string; public: boolean; admin: boolean; label: string };
const METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'];
const PUBLIC_ROUTES = ['GET /health', 'GET /settings/public', 'POST /auth/sign-in', 'POST /auth/sign-out'];
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

/** N-SEC, P-12: who may call each route is decided in one place, and a new route cannot skip the decision. */
describe('route access review (P-12)', () => {
  let h: Awaited<ReturnType<typeof createHarness>>;
  let routes: Route[] = [];

  beforeAll(async () => {
    h = await createHarness();
    const module = await Test.createTestingModule({ imports: [AppModule, DiscoveryModule] }).compile();
    const reflector = new Reflector();
    const discovery = module.get(DiscoveryService);
    for (const wrapper of discovery.getControllers()) {
      const instance = wrapper.instance as Record<string, unknown> | undefined;
      if (!instance) continue;
      const cls = instance.constructor;
      const base = Reflect.getMetadata('path', cls) as string;
      for (const name of Object.getOwnPropertyNames(Object.getPrototypeOf(instance))) {
        const fn = instance[name];
        if (typeof fn !== 'function' || name === 'constructor') continue;
        const method = Reflect.getMetadata('method', fn) as number | undefined;
        if (method === undefined) continue;
        const sub = Reflect.getMetadata('path', fn) as string;
        const path = '/' + [base, sub].filter((x) => x && x !== '/').join('/');
        routes.push({
          method: METHODS[method],
          path,
          public: !!reflector.getAllAndOverride(IS_PUBLIC, [fn, cls]),
          admin: reflector.getAllAndOverride(REQUIRED_SITE_ROLE, [fn, cls]) === 'admin',
          label: `${METHODS[method]} ${path}`,
        });
      }
    }
    await module.close();
  });
  afterAll(() => h.app.close());

  const call = (agent: { get: (u: string) => unknown }, method: string, url: string) => (agent as unknown as Record<string, (u: string) => { send: (b: unknown) => Promise<{ status: number; body: Record<string, unknown> }> }>)[method.toLowerCase()](url);

  it('finds the routes', () => {
    expect(routes.length).toBeGreaterThan(150);
  });

  it('allows exactly four routes without a session', () => {
    expect(routes.filter((r) => r.public).map((r) => r.label).sort()).toEqual([...PUBLIC_ROUTES].sort());
  });

  it('has an access class for every other route, and none left over', () => {
    const open = routes.filter((r) => !r.public && !r.admin).map((r) => r.label);
    const missing = open.filter((l) => !ROUTE_ACCESS[l]);
    expect(missing, `Add these routes to test/helpers/route-access.ts after deciding who may call them: ${missing.join(', ')}`).toEqual([]);
    expect(Object.keys(ROUTE_ACCESS).filter((l) => !open.includes(l)), 'stale entries in route-access.ts').toEqual([]);
  });

  it('answers 401 to a signed-out caller and 403 to a non-admin on admin routes, on every route', async () => {
    const stranger = await h.person();
    for (const r of routes.filter((x) => !x.public)) {
      const url = '/api/v1' + r.path.replace(/:\w+/g, '1');
      const anon = await call(request.agent(h.app.getHttpServer()), r.method, url).send({});
      expect(anon.status, `${r.label} signed out`).toBe(401);
      if (r.admin) expect((await call(stranger.agent, r.method, url).send({})).status, `${r.label} as User`).toBe(403);
    }
  });

  it('keeps a non-member out of every space and resource route, and a viewer from changing anything', async () => {
    const admin = await h.person('admin');
    const key = h.spaceKey();
    await admin.agent.post('/api/v1/spaces').send({ template: 'scrum', name: key, key }).expect(201);
    const roles = (await admin.agent.get(`/api/v1/spaces/${key}/roles`)).body.items as { id: number; name: string }[];
    const viewer = await h.person();
    await admin.agent.post(`/api/v1/spaces/${key}/members`).send({ userIds: [viewer.id], roleId: roles.find((r) => r.name === 'Viewer')!.id }).expect(204);
    const outsider = await h.person();
    const types = Object.fromEntries(((await admin.agent.get(`/api/v1/spaces/${key}/work-types`)).body.items as { id: number; name: string }[]).map((t) => [t.name, t.id]));
    const boardId = (await admin.agent.get(`/api/v1/spaces/${key}`)).body.boards[0].id as number;
    const item = (await admin.agent.post(`/api/v1/spaces/${key}/work-items`).send({ workTypeId: types.Task, summary: 'Secret' }).expect(201)).body;
    const sprint = (await admin.agent.post(`/api/v1/boards/${boardId}/sprints`).send({}).expect(201)).body;
    const comment = (await admin.agent.post(`/api/v1/work-items/${item.key}/comments`).send({ body: '<p>Secret</p>' }).expect(201)).body;
    const worklog = (await admin.agent.post(`/api/v1/work-items/${item.key}/worklogs`).send({ timeSpent: '1h', startedAt: new Date(Date.now() - 3600_000).toISOString() }).expect(201)).body;
    const attachment = (await admin.agent.post(`/api/v1/work-items/${item.key}/attachments`).attach('file', PNG, 'pic.png').expect(201)).body;
    const pageLink = (await admin.agent.post(`/api/v1/work-items/${item.key}/page-links`).send({ url: 'https://example.com/a' }).expect(201)).body;

    const url = (r: Route) => {
      let i = 0;
      const extra: Record<string, string> = {
        'GET /boards/:id/sprint-end': '?start=2026-11-02&weeks=1',
        'GET /boards/:id/reports/burndown': '?sprintId=1', 'GET /boards/:id/reports/burnup': '?sprintId=1', 'GET /boards/:id/reports/sprint-report': '?sprintId=1',
        'GET /boards/:id/reports/epic-burndown': '?epicKey=AAA-1', 'GET /boards/:id/reports/release-burndown': '?versionId=1', 'GET /boards/:id/reports/version-report': '?versionId=1',
        'GET /boards/:id/reports/pie-chart': '?by=status', 'GET /boards/:id/reports/cumulative-flow/items': '?date=2026-11-02&columnId=1',
      };
      const query = extra[r.label] ?? '';
      return '/api/v1' + r.path.replace(/:(\w+)/g, (_m, name: string) => {
        if (name === 'key' || name === 'spaceKey') return r.path.startsWith('/work-items') ? item.key : key;
        const id = i++;
        void id;
        if (r.path.startsWith('/boards')) return String(boardId);
        if (r.path.startsWith('/sprints')) return name === 'boardId' ? String(boardId) : String(sprint.id);
        if (r.path.startsWith('/comments')) return String(comment.id);
        if (r.path.startsWith('/worklogs')) return String(worklog.id);
        if (r.path.startsWith('/attachments')) return String(attachment.id);
        if (r.path.startsWith('/page-links')) return String(pageLink.id);
        return '1';
      }) + query;
    };
    const scoped = routes.filter((r) => ['space', 'resource'].includes(ROUTE_ACCESS[r.label]));
    expect(scoped.length).toBeGreaterThan(100);
    // GETs must be refused outright. Writes may also fail validation first (400), but must never succeed.
    const leaks: string[] = [];
    for (const r of scoped) {
      if (r.label === 'GET /spaces/:key/events') continue; // an open stream; checked below
      const res = await call(outsider.agent, r.method, url(r)).send({});
      const ok = r.method === 'GET' ? [403, 404] : [400, 403, 404];
      if (!ok.includes(res.status)) leaks.push(`${r.label} as non-member -> ${res.status}`);
    }
    expect(leaks).toEqual([]);
    await outsider.agent.get(`/api/v1/spaces/${key}/events`).expect((res) => expect([403, 404]).toContain(res.status));

    const writes: string[] = [];
    for (const r of scoped.filter((x) => x.method !== 'GET')) {
      if (r.label === 'POST /work-items/:key/watchers' || r.label === 'DELETE /work-items/:key/watchers/:userId') continue; // anyone who can see may watch
      const res = await call(viewer.agent, r.method, url(r)).send({});
      if (res.status < 300) writes.push(`${r.label} as Viewer -> ${res.status}`);
    }
    expect(writes).toEqual([]);
    // The data is untouched by all that.
    expect((await admin.agent.get(`/api/v1/work-items/${item.key}`).expect(200)).body.summary).toBe('Secret');
  });

  it('keeps one person\'s filters, bulk jobs and notifications from another', async () => {
    const a = await h.person();
    const b = await h.person();
    const filter = (await a.agent.post('/api/v1/filters').send({ name: 'Mine', query: 'status = Done' }).expect(201)).body;
    await b.agent.get(`/api/v1/filters/${filter.id}`).expect((r) => expect([403, 404]).toContain(r.status));
    await b.agent.patch(`/api/v1/filters/${filter.id}`).send({ name: 'Taken' }).expect((r) => expect([403, 404]).toContain(r.status));
    await b.agent.delete(`/api/v1/filters/${filter.id}`).expect((r) => expect([403, 404]).toContain(r.status));
    expect((await a.agent.get(`/api/v1/filters/${filter.id}`).expect(200)).body.name).toBe('Mine');
    await b.agent.get('/api/v1/bulk-edit/jobs/999999').expect((r) => expect([403, 404]).toContain(r.status));
    await b.agent.post('/api/v1/notifications/999999/read').expect((r) => expect([403, 404]).toContain(r.status));
  });
});
