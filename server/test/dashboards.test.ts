import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Agent, createHarness } from './helpers/harness';

type H = Awaited<ReturnType<typeof createHarness>>;
type Person = { id: number; agent: Agent };

/** BE-17 (RP-04, P-69, P-72, P-73). */
describe('dashboards and gadgets (BE-17)', () => {
  let h: H;
  let admin: Person;
  let admin2: Person;
  let owner: Person;
  let groupie: Person;
  let spacer: Person;
  let stranger: Person;
  let key = '';
  let otherKey = '';
  let boardId = 0;
  let sprintId = 0;
  let groupId = 0;
  const stamp = Date.now().toString(36);
  let counter = 0;
  const dname = (base: string) => `${base} ${stamp}${++counter}`;
  const k: Record<string, string> = {};

  const make = async (who: Person, body: Record<string, unknown> = {}) => (await who.agent.post('/api/v1/dashboards').send({ name: dname('Board'), ...body }).expect(201)).body;
  const gadget = async (who: Person, id: number, body: Record<string, unknown>) => (await who.agent.post(`/api/v1/dashboards/${id}/gadgets`).send(body).expect(201)).body;
  const data = async (who: Person, id: number, gid: number) => (await who.agent.get(`/api/v1/dashboards/${id}/gadgets/${gid}/data`).expect(200)).body;
  const share = (who: Person, id: number, body: Record<string, unknown>) => who.agent.put(`/api/v1/dashboards/${id}/sharing`).send(body);

  beforeAll(async () => {
    h = await createHarness();
    admin = await h.person('admin');
    admin2 = await h.person('admin');
    owner = await h.person();
    groupie = await h.person();
    spacer = await h.person();
    stranger = await h.person();
    key = h.spaceKey();
    otherKey = h.spaceKey();
    await admin.agent.post('/api/v1/spaces').send({ template: 'scrum', name: key, key }).expect(201);
    await admin.agent.post('/api/v1/spaces').send({ template: 'kanban', name: otherKey, key: otherKey }).expect(201);
    const roleOf = async (space: string, name: string) => ((await admin.agent.get(`/api/v1/spaces/${space}/roles`)).body.items as { id: number; name: string }[]).find((r) => r.name === name)!.id;
    const adminRole = await roleOf(key, 'Administrator');
    const memberRole = await roleOf(key, 'Member');
    const viewerRole = await roleOf(key, 'Viewer');
    const otherAdminRole = await roleOf(otherKey, 'Administrator');
    await admin.agent.post(`/api/v1/spaces/${key}/members`).send({ userIds: [owner.id], roleId: adminRole }).expect(204);
    await admin.agent.post(`/api/v1/spaces/${key}/members`).send({ userIds: [spacer.id], roleId: memberRole }).expect(204);
    await admin.agent.post(`/api/v1/spaces/${key}/members`).send({ userIds: [groupie.id], roleId: viewerRole }).expect(204);
    await admin.agent.post(`/api/v1/spaces/${otherKey}/members`).send({ userIds: [owner.id], roleId: otherAdminRole }).expect(204);
    groupId = (await admin.agent.post('/api/v1/groups').send({ name: `Dash group ${stamp}` }).expect(201)).body.id;
    await admin.agent.post(`/api/v1/groups/${groupId}/members`).send({ userIds: [groupie.id] }).expect(204);

    const types = Object.fromEntries(((await admin.agent.get(`/api/v1/spaces/${key}/work-types`)).body.items as { id: number; name: string }[]).map((t) => [t.name, t.id]));
    boardId = (await admin.agent.get(`/api/v1/spaces/${key}`)).body.boards[0].id;
    const item = async (who: Person, name: string, extra: Record<string, unknown> = {}) => {
      k[name] = (await who.agent.post(`/api/v1/spaces/${key}/work-items`).send({ workTypeId: types.Task, summary: `${name} task`, ...extra }).expect(201)).body.key;
    };
    await item(owner, 'mine1', { assigneeId: owner.id });
    await item(owner, 'mine2', { assigneeId: owner.id });
    await item(owner, 'theirs', { assigneeId: spacer.id });
    await item(owner, 'plain');
    const sprint = (await owner.agent.post(`/api/v1/boards/${boardId}/sprints`).send({ name: 'Dash sprint' }).expect(201)).body;
    sprintId = sprint.id;
    await owner.agent.post(`/api/v1/boards/${boardId}/sprint-items`).send({ keys: [k.mine1, k.theirs, k.plain], sprintId }).expect(200);
    await owner.agent.post(`/api/v1/sprints/${sprintId}/start`).send({ startDate: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10), endDate: new Date(Date.now() + 4 * 86_400_000).toISOString().slice(0, 10) }).expect(200);
  }, 120_000);
  afterAll(() => h.app.close());

  describe('catalogue and dashboards', () => {
    it('lists exactly the six first gadgets, with their settings (P-72)', async () => {
      const c = (await owner.agent.get('/api/v1/gadgets').expect(200)).body;
      expect(c.items.map((g: { type: string }) => g.type)).toEqual(['filter_results', 'assigned_to_me', 'sprint_burndown', 'created_vs_resolved', 'pie_chart', 'recent_activity']);
      expect(c.maxGadgets).toBe(20);
      expect(c.items[0].settings.find((s: { key: string }) => s.key === 'filterId')).toMatchObject({ required: true, kind: 'filter' });
      await request(h.app.getHttpServer()).get('/api/v1/gadgets').expect(401);
    });

    it('creates several dashboards, none the default, with unique names ignoring case', async () => {
      const name = dname('Mine');
      const a = await make(owner, { name, description: 'Team view', layout: 'three' });
      expect(a).toMatchObject({ name, description: 'Team view', layout: 'three', columns: 3, isDefault: false, canEdit: true, gadgets: [], gadgetCount: 0, sharing: { level: 'private', spaceKey: null } });
      const dup = await owner.agent.post('/api/v1/dashboards').send({ name: name.toUpperCase() }).expect(409);
      expect(dup.body).toMatchObject({ code: 'NAME_TAKEN', fieldErrors: [{ field: 'name', message: 'You already have a dashboard with this name.' }] });
      await stranger.agent.post('/api/v1/dashboards').send({ name }).expect(201);
      await owner.agent.post('/api/v1/dashboards').send({ name: '' }).expect(400);
      await owner.agent.post('/api/v1/dashboards').send({ name: 'x'.repeat(81) }).expect(400);
      await owner.agent.post('/api/v1/dashboards').send({ name: dname('L'), layout: 'grid' }).expect(400);
      expect((await make(owner)).layout).toBe('two_equal');
      expect((await owner.agent.get('/api/v1/dashboards/me').catch(() => ({ status: 404 }))).status).toBeGreaterThanOrEqual(400);
    });

    it('lists yours by name with search and paging, and by last viewed with the default first', async () => {
      const p = await h.person();
      const names = ['Bravo', 'alpha', 'Charlie'];
      const made = [];
      for (const n of names) made.push((await p.agent.post('/api/v1/dashboards').send({ name: n }).expect(201)).body);
      const page1 = (await p.agent.get('/api/v1/dashboards').query({ limit: 2 }).expect(200)).body;
      expect(page1.items.map((d: { name: string }) => d.name)).toEqual(['alpha', 'Bravo']);
      const page2 = (await p.agent.get('/api/v1/dashboards').query({ limit: 2, cursor: page1.nextCursor }).expect(200)).body;
      expect(page2.items.map((d: { name: string }) => d.name)).toEqual(['Charlie']);
      expect((await p.agent.get('/api/v1/dashboards').query({ search: 'ravo' })).body.items.map((d: { name: string }) => d.name)).toEqual(['Bravo']);
      await p.agent.get(`/api/v1/dashboards/${made[2].id}`).expect(200);
      await p.agent.put(`/api/v1/dashboards/${made[0].id}/default`).send({ isDefault: true }).expect(200);
      const recent = (await p.agent.get('/api/v1/dashboards').query({ sort: 'recent', limit: 8 }).expect(200)).body.items;
      expect(recent.map((d: { name: string }) => d.name)).toEqual(['Bravo', 'Charlie', 'alpha']);
      expect(recent[0].isDefault).toBe(true);
      expect(recent[1].lastViewedAt).not.toBeNull();
    });
  });

  it('answers every scope and sort combination, with and without search (no 500s)', async () => {
    const p = await h.person();
    const mine = await p.agent.post('/api/v1/dashboards').send({ name: dname('Combo') }).expect(201);
    const shared = await owner.agent.post('/api/v1/dashboards').send({ name: dname('Combo shared') }).expect(201);
    await owner.agent.put(`/api/v1/dashboards/${shared.body.id}/sharing`).send({ level: 'group', groupId }).expect(200);
    await admin.agent.post(`/api/v1/groups/${groupId}/members`).send({ userIds: [p.id] }).expect(204);
    for (const scope of [undefined, 'mine', 'shared']) {
      for (const sort of [undefined, 'name', 'recent']) {
        for (const search of [undefined, 'Combo']) {
          const query: Record<string, string> = { limit: '5' };
          if (scope) query.scope = scope;
          if (sort) query.sort = sort;
          if (search) query.search = search;
          const res = await p.agent.get('/api/v1/dashboards').query(query);
          expect(res.status, JSON.stringify(query)).toBe(200);
          const ids = res.body.items.map((d: { id: number }) => d.id);
          if (scope === 'shared') expect(ids, JSON.stringify(query)).toContain(shared.body.id);
          else expect(ids, JSON.stringify(query)).toContain(mine.body.id);
          if (scope === 'shared') expect(ids).not.toContain(mine.body.id);
          else expect(ids).not.toContain(shared.body.id);
        }
      }
    }
    // An empty search means no search (DEF-029), in every combination, and a blank one is still refused as too short only when it has no words.
    for (const scope of ['mine', 'shared']) {
      const withEmpty = await p.agent.get('/api/v1/dashboards').query({ scope, search: '' });
      const without = await p.agent.get('/api/v1/dashboards').query({ scope });
      expect(withEmpty.status, scope).toBe(200);
      expect(withEmpty.body.items.map((d: { id: number }) => d.id)).toEqual(without.body.items.map((d: { id: number }) => d.id));
    }
    // Recent puts what you opened last first; shared the same.
    const other = await p.agent.post('/api/v1/dashboards').send({ name: dname('Combo later') }).expect(201);
    await p.agent.get(`/api/v1/dashboards/${other.body.id}`).expect(200);
    await p.agent.get(`/api/v1/dashboards/${shared.body.id}`).expect(200);
    expect((await p.agent.get('/api/v1/dashboards').query({ scope: 'shared', sort: 'recent', limit: 5 })).body.items[0].id).toBe(shared.body.id);
    expect((await p.agent.get('/api/v1/dashboards').query({ scope: 'mine', sort: 'recent', limit: 5 })).body.items[0].id).toBe(other.body.id);
    await p.agent.get('/api/v1/dashboards').query({ scope: 'everyone' }).expect(400);
    await p.agent.get('/api/v1/dashboards').query({ sort: 'size' }).expect(400);
  });

  describe('the default dashboard (P-73)', () => {
    it('is chosen by the owner, one at a time, and For you reads it', async () => {
      const a = await make(owner);
      const b = await make(owner);
      expect((await owner.agent.get('/api/v1/me/default-dashboard').expect(200)).body).toEqual({ dashboard: null });
      expect((await owner.agent.put(`/api/v1/dashboards/${a.id}/default`).send({ isDefault: true }).expect(200)).body.isDefault).toBe(true);
      expect((await owner.agent.get('/api/v1/me/default-dashboard')).body.dashboard.id).toBe(a.id);
      await owner.agent.put(`/api/v1/dashboards/${b.id}/default`).send({ isDefault: true }).expect(200);
      expect((await owner.agent.get(`/api/v1/dashboards/${a.id}`)).body.isDefault).toBe(false);
      expect((await owner.agent.get('/api/v1/me/default-dashboard')).body.dashboard.id).toBe(b.id);
      await owner.agent.put(`/api/v1/dashboards/${b.id}/default`).send({ isDefault: false }).expect(200);
      expect((await owner.agent.get('/api/v1/me/default-dashboard')).body.dashboard).toBeNull();
      await owner.agent.put(`/api/v1/dashboards/${b.id}/default`).send({ isDefault: 'yes' }).expect(400);
    });

    it('is only ever your own: a viewer cannot make a shared dashboard theirs, and deleting the default clears it', async () => {
      const d = await make(owner);
      await share(owner, d.id, { level: 'group', groupId }).expect(200);
      const res = await groupie.agent.put(`/api/v1/dashboards/${d.id}/default`).send({ isDefault: true }).expect(403);
      expect(res.body.code).toBe('DASHBOARD_VIEW_ONLY');
      expect((await groupie.agent.get('/api/v1/me/default-dashboard')).body.dashboard).toBeNull();
      await owner.agent.put(`/api/v1/dashboards/${d.id}/default`).send({ isDefault: true }).expect(200);
      // The viewer sees it is not their default, even though it is the owner's.
      expect((await groupie.agent.get(`/api/v1/dashboards/${d.id}`)).body.isDefault).toBe(false);
      await owner.agent.delete(`/api/v1/dashboards/${d.id}`).expect(204);
      expect((await owner.agent.get('/api/v1/me/default-dashboard')).body.dashboard).toBeNull();
      await owner.agent.get(`/api/v1/dashboards/${d.id}`).expect(404);
    });
  });

  describe('gadgets and layout', () => {
    it('adds gadgets to the column with the fewest, configures them, and refuses unknown or incomplete settings', async () => {
      const d = await make(owner, { layout: 'two_equal' });
      const a = await gadget(owner, d.id, { type: 'assigned_to_me' });
      expect(a).toMatchObject({ type: 'assigned_to_me', configured: true, column: 0, position: 0, settings: { rows: 10 }, title: null });
      const b = await gadget(owner, d.id, { type: 'recent_activity' });
      expect([b.column, b.position]).toEqual([1, 0]);
      const c = await gadget(owner, d.id, { type: 'assigned_to_me', title: 'Mine again' });
      expect([c.column, c.position, c.title]).toEqual([0, 0, 'Mine again']);
      const detail = (await owner.agent.get(`/api/v1/dashboards/${d.id}`)).body;
      expect(detail.gadgets.map((g: { id: number }) => g.id)).toEqual([c.id, a.id, b.id]);
      expect(detail.gadgets.map((g: { position: number }) => g.position)).toEqual([0, 1, 0]);
      // A gadget with a required setting is added unconfigured; its data says so.
      const f = await gadget(owner, d.id, { type: 'filter_results' });
      expect(f.configured).toBe(false);
      expect((await data(owner, d.id, f.id)).status).toBe('needs_setup');
      const bad = await owner.agent.patch(`/api/v1/dashboards/${d.id}/gadgets/${f.id}`).send({ settings: {} }).expect(400);
      expect(bad.body.fieldErrors).toEqual([{ field: 'settings.filterId', message: 'Choose a filter.' }]);
      await owner.agent.patch(`/api/v1/dashboards/${d.id}/gadgets/${f.id}`).send({ settings: { filterId: 999999 } }).expect(400);
      await owner.agent.patch(`/api/v1/dashboards/${d.id}/gadgets/${f.id}`).send({ settings: { filterId: 1, nonsense: true } }).expect(400);
      await owner.agent.patch(`/api/v1/dashboards/${d.id}/gadgets/${a.id}`).send({ settings: { rows: 7 } }).expect(400);
      expect((await owner.agent.patch(`/api/v1/dashboards/${d.id}/gadgets/${a.id}`).send({ title: '  Renamed ', settings: { rows: 5 } }).expect(200)).body).toMatchObject({ title: 'Renamed', settings: { rows: 5 } });
      await owner.agent.post(`/api/v1/dashboards/${d.id}/gadgets`).send({ type: 'weather' }).expect(400);
      await owner.agent.delete(`/api/v1/dashboards/${d.id}/gadgets/${c.id}`).expect(204);
      expect((await owner.agent.get(`/api/v1/dashboards/${d.id}`)).body.gadgets.map((g: { position: number; column: number }) => [g.column, g.position])).toEqual([[0, 0], [1, 0], [1, 1]]);
      await owner.agent.delete(`/api/v1/dashboards/${d.id}/gadgets/${c.id}`).expect(404);
      const other = await make(owner);
      await owner.agent.patch(`/api/v1/dashboards/${other.id}/gadgets/${a.id}`).send({ title: 'x' }).expect(404);
    });

    it('holds at most 20 gadgets', async () => {
      const d = await make(owner);
      for (let i = 0; i < 20; i++) await gadget(owner, d.id, { type: 'assigned_to_me' });
      const res = await owner.agent.post(`/api/v1/dashboards/${d.id}/gadgets`).send({ type: 'assigned_to_me' }).expect(409);
      expect(res.body).toMatchObject({ code: 'TOO_MANY_GADGETS', message: 'A dashboard can hold 20 gadgets.' });
    });

    it('saves a layout and every position together, and folds gadgets when columns go', async () => {
      const d = await make(owner, { layout: 'three' });
      const g = [await gadget(owner, d.id, { type: 'assigned_to_me' }), await gadget(owner, d.id, { type: 'assigned_to_me' }), await gadget(owner, d.id, { type: 'assigned_to_me' }), await gadget(owner, d.id, { type: 'recent_activity' })].map((x) => x.id);
      const saved = (await owner.agent.put(`/api/v1/dashboards/${d.id}/layout`).send({ layout: 'two_wide_left', columns: [[g[3], g[0]], [g[2], g[1]]] }).expect(200)).body;
      expect(saved).toMatchObject({ layout: 'two_wide_left', columns: 2 });
      expect(saved.gadgets.map((x: { id: number; column: number; position: number }) => [x.id, x.column, x.position])).toEqual([[g[3], 0, 0], [g[0], 0, 1], [g[2], 1, 0], [g[1], 1, 1]]);
      const bad = (columns: number[][], layout = 'two_wide_left') => owner.agent.put(`/api/v1/dashboards/${d.id}/layout`).send({ layout, columns }).expect(400);
      await bad([[g[0]], [g[1]]]);
      await bad([[g[0], g[1], g[2], g[3]]]);
      await bad([[g[0], g[0], g[1]], [g[2], g[3]]]);
      await bad([[g[0], g[1], 999999], [g[2], g[3]]]);
      // One column: everything folds into it in order.
      const one = (await owner.agent.patch(`/api/v1/dashboards/${d.id}`).send({ layout: 'one' }).expect(200)).body;
      expect(one.gadgets.map((x: { id: number; column: number }) => [x.id, x.column])).toEqual([[g[3], 0], [g[0], 0], [g[2], 0], [g[1], 0]]);
      // More columns again: nothing moves.
      const three = (await owner.agent.patch(`/api/v1/dashboards/${d.id}`).send({ layout: 'three' }).expect(200)).body;
      expect(three.gadgets.map((x: { column: number }) => x.column)).toEqual([0, 0, 0, 0]);
    });

    it('notices when a dashboard changed elsewhere (expectedUpdatedAt)', async () => {
      const d = await make(owner);
      const opened = d.updatedAt;
      await owner.agent.patch(`/api/v1/dashboards/${d.id}`).send({ description: 'moved on' }).expect(200);
      const res = await owner.agent.patch(`/api/v1/dashboards/${d.id}`).send({ name: dname('Late'), expectedUpdatedAt: opened }).expect(409);
      expect(res.body.code).toBe('DASHBOARD_CHANGED');
      await owner.agent.put(`/api/v1/dashboards/${d.id}/layout`).send({ layout: 'one', columns: [[]], expectedUpdatedAt: opened }).expect(409);
      const fresh = (await owner.agent.get(`/api/v1/dashboards/${d.id}`)).body.updatedAt;
      await owner.agent.patch(`/api/v1/dashboards/${d.id}`).send({ name: dname('Fresh'), expectedUpdatedAt: fresh }).expect(200);
    });
  });

  describe('sharing is view-only, to one group or one space (P-73)', () => {
    it('is private until shared, and going private takes access away at once', async () => {
      const d = await make(owner);
      for (const who of [groupie, spacer, stranger, admin2]) await who.agent.get(`/api/v1/dashboards/${d.id}`).expect(404);
      const shared = (await share(owner, d.id, { level: 'group', groupId }).expect(200)).body;
      expect(shared.sharing).toMatchObject({ level: 'group', groupId, groupName: `Dash group ${stamp}`, spaceKey: null });
      const seen = (await groupie.agent.get(`/api/v1/dashboards/${d.id}`).expect(200)).body;
      expect(seen).toMatchObject({ canEdit: false, isDefault: false, owner: { id: owner.id } });
      expect((await groupie.agent.get('/api/v1/dashboards').query({ scope: 'shared' })).body.items.map((x: { id: number }) => x.id)).toContain(d.id);
      expect((await groupie.agent.get('/api/v1/dashboards').query({ scope: 'mine' })).body.items.map((x: { id: number }) => x.id)).not.toContain(d.id);
      for (const who of [spacer, stranger, admin2]) await who.agent.get(`/api/v1/dashboards/${d.id}`).expect(404);
      await share(owner, d.id, { level: 'private' }).expect(200);
      await groupie.agent.get(`/api/v1/dashboards/${d.id}`).expect(404);
      expect((await groupie.agent.get('/api/v1/dashboards').query({ scope: 'shared' })).body.items.map((x: { id: number }) => x.id)).not.toContain(d.id);
    });

    it('lets site admins see no one else\'s dashboards, even shared ones they are not in', async () => {
      const d = await make(owner);
      await share(owner, d.id, { level: 'space', spaceKey: key }).expect(200);
      await admin2.agent.get(`/api/v1/dashboards/${d.id}`).expect(404);
      expect((await admin2.agent.get('/api/v1/dashboards').query({ scope: 'shared', limit: 200 })).body.items.map((x: { id: number }) => x.id)).not.toContain(d.id);
      expect((await admin2.agent.get('/api/v1/dashboards').query({ scope: 'mine', limit: 200 })).body.items.map((x: { id: number }) => x.id)).not.toContain(d.id);
      await admin2.agent.delete(`/api/v1/dashboards/${d.id}`).expect(404);
      await admin2.agent.patch(`/api/v1/dashboards/${d.id}`).send({ name: 'Mine now' }).expect(404);
    });

    it('shares with a space you belong to, for its members only', async () => {
      const d = await make(owner);
      await share(owner, d.id, { level: 'space', spaceKey: key.toLowerCase() }).expect(200);
      const seen = (await spacer.agent.get(`/api/v1/dashboards/${d.id}`).expect(200)).body;
      expect(seen.sharing).toMatchObject({ level: 'space', spaceKey: key, spaceName: key });
      await groupie.agent.get(`/api/v1/dashboards/${d.id}`).expect(200); // a Viewer member of the space
      await stranger.agent.get(`/api/v1/dashboards/${d.id}`).expect(404);
      // Not a space the owner is in; a space that does not exist; missing choices.
      const nope = (await share(owner, d.id, { level: 'space', spaceKey: h.spaceKey() }).expect(400)).body;
      expect(nope.fieldErrors).toEqual([{ field: 'spaceKey', message: 'Choose a space you belong to.' }]);
      await share(spacer, d.id, { level: 'private' }).expect(403);
      await share(owner, d.id, { level: 'space' }).expect(400);
      await share(owner, d.id, { level: 'group' }).expect(400);
      await share(owner, d.id, { level: 'group', groupId: 999999 }).expect(400);
      await share(owner, d.id, { level: 'everyone' }).expect(400);
      // One at a time: choosing a group replaces the space.
      const swapped = (await share(owner, d.id, { level: 'group', groupId }).expect(200)).body;
      expect(swapped.sharing).toMatchObject({ level: 'group', spaceKey: null });
      await spacer.agent.get(`/api/v1/dashboards/${d.id}`).expect(404);
    });

    it('gives a viewer no way to change it, and makes it private again when the group is deleted', async () => {
      const d = await make(owner);
      await gadget(owner, d.id, { type: 'assigned_to_me' });
      const own = (await make(owner)).id;
      const temp = (await admin.agent.post('/api/v1/groups').send({ name: `Temp ${stamp}${++counter}` }).expect(201)).body.id;
      await admin.agent.post(`/api/v1/groups/${temp}/members`).send({ userIds: [groupie.id] }).expect(204);
      await share(owner, own, { level: 'group', groupId: temp }).expect(200);
      await share(owner, d.id, { level: 'group', groupId }).expect(200);
      const view = groupie.agent;
      const gid = (await view.get(`/api/v1/dashboards/${d.id}`)).body.gadgets[0].id;
      const attempts: (() => request.Test)[] = [
        () => view.patch(`/api/v1/dashboards/${d.id}`).send({ name: 'Hijack' }),
        () => view.delete(`/api/v1/dashboards/${d.id}`),
        () => view.post(`/api/v1/dashboards/${d.id}/gadgets`).send({ type: 'assigned_to_me' }),
        () => view.patch(`/api/v1/dashboards/${d.id}/gadgets/${gid}`).send({ title: 'x' }),
        () => view.delete(`/api/v1/dashboards/${d.id}/gadgets/${gid}`),
        () => view.put(`/api/v1/dashboards/${d.id}/layout`).send({ layout: 'one', columns: [[gid]] }),
        () => view.put(`/api/v1/dashboards/${d.id}/sharing`).send({ level: 'private' }),
      ];
      for (const attempt of attempts) {
        const res = await attempt();
        expect(res.status).toBe(403);
        expect(res.body.code).toBe('DASHBOARD_VIEW_ONLY');
      }
      expect((await owner.agent.get(`/api/v1/dashboards/${d.id}`)).body.name).toBe(d.name);
      await admin.agent.delete(`/api/v1/groups/${temp}`).expect(204);
      const after = (await owner.agent.get(`/api/v1/dashboards/${own}`)).body;
      expect(after.sharing).toMatchObject({ level: 'private', groupId: null });
      await groupie.agent.get(`/api/v1/dashboards/${own}`).expect(404);
    });

    it('lets anyone who can see a dashboard copy it into their own, privately and not as the default', async () => {
      const d = await make(owner, { layout: 'two_wide_right', description: 'Original' });
      const f = await gadget(owner, d.id, { type: 'assigned_to_me', title: 'My stuff', settings: { rows: 15 } });
      await gadget(owner, d.id, { type: 'recent_activity' });
      await owner.agent.put(`/api/v1/dashboards/${d.id}/default`).send({ isDefault: true }).expect(200);
      await share(owner, d.id, { level: 'group', groupId }).expect(200);
      await stranger.agent.post(`/api/v1/dashboards/${d.id}/copy`).send({}).expect(404);
      const copy = (await groupie.agent.post(`/api/v1/dashboards/${d.id}/copy`).send({}).expect(201)).body;
      expect(copy).toMatchObject({ name: `${d.name} (copy)`, description: 'Original', layout: 'two_wide_right', isDefault: false, canEdit: true, sharing: { level: 'private' }, owner: { id: groupie.id } });
      expect(copy.gadgets.map((g: { type: string; title: string | null }) => [g.type, g.title]).sort()).toEqual([['assigned_to_me', 'My stuff'], ['recent_activity', null]]);
      expect(copy.gadgets.find((g: { type: string }) => g.type === 'assigned_to_me').settings.rows).toBe(15);
      expect(copy.gadgets.map((g: { id: number }) => g.id)).not.toContain(f.id);
      const second = (await groupie.agent.post(`/api/v1/dashboards/${d.id}/copy`).send({}).expect(201)).body;
      expect(second.name).toBe(`${d.name} (copy) (2)`);
      expect((await groupie.agent.post(`/api/v1/dashboards/${d.id}/copy`).send({ name: copy.name }).expect(409)).body.code).toBe('NAME_TAKEN');
      // The copy is theirs to change.
      await groupie.agent.patch(`/api/v1/dashboards/${copy.id}`).send({ name: dname('Theirs') }).expect(200);
      await owner.agent.get(`/api/v1/dashboards/${copy.id}`).expect(404);
      expect((await groupie.agent.get('/api/v1/me/default-dashboard')).body.dashboard).toBeNull();
    });
  });

  describe('gadget data follows the viewer (P-14)', () => {
    let saved = 0;

    it('lists a saved filter\'s work items by the viewer\'s own permissions', async () => {
      saved = (await owner.agent.post('/api/v1/filters').send({ name: `Dash filter ${stamp}`, query: `space = ${key} ORDER BY created ASC` }).expect(201)).body.id;
      const d = await make(owner);
      const f = await gadget(owner, d.id, { type: 'filter_results', settings: { filterId: saved, rows: 5, columns: ['status', 'dueDate'] } });
      expect(f.configured).toBe(true);
      const mine = await data(owner, d.id, f.id);
      expect(mine).toMatchObject({ status: 'ok', subtitle: `Dash filter ${stamp}`, filterResults: { filterId: saved, total: 4, columns: ['status', 'dueDate'], query: `space = ${key} ORDER BY created ASC` } });
      expect(mine.filterResults.rows.map((r: { key: string }) => r.key)).toEqual([k.mine1, k.mine2, k.theirs, k.plain]);
      // The owner's private filter is not the viewer's to use: unavailable, the same as if it were deleted.
      await share(owner, d.id, { level: 'space', spaceKey: key }).expect(200);
      expect((await data(spacer, d.id, f.id)).status).toBe('unavailable');
      await owner.agent.patch(`/api/v1/filters/${saved}`).send({ sharing: { level: 'space', spaceKey: key } }).expect(200);
      const viewer = await data(spacer, d.id, f.id);
      expect(viewer.status).toBe('ok');
      expect(viewer.filterResults.total).toBe(4);
      // A viewer in the space without Browse elsewhere sees fewer: the filter reaches into a space they are not in.
      await owner.agent.patch(`/api/v1/filters/${saved}`).send({ query: 'summary ~ task OR summary ~ Hidden' }).expect(200);
      const otherTypes = (await admin.agent.get(`/api/v1/spaces/${otherKey}/work-types`)).body.items as { id: number; name: string }[];
      await owner.agent.post(`/api/v1/spaces/${otherKey}/work-items`).send({ workTypeId: otherTypes[0].id, summary: 'Hidden elsewhere' }).expect(201);
      expect((await data(owner, d.id, f.id)).filterResults.total).toBe(5);
      expect((await data(spacer, d.id, f.id)).filterResults.total).toBe(4);
      // A filter that names a space the viewer cannot see does not parse for them: unavailable, not an error and not a leak.
      await owner.agent.patch(`/api/v1/filters/${saved}`).send({ query: `space IN (${key}, ${otherKey})` }).expect(200);
      expect((await data(owner, d.id, f.id)).status).toBe('ok');
      expect((await data(spacer, d.id, f.id)).status).toBe('unavailable');
      await owner.agent.patch(`/api/v1/filters/${saved}`).send({ query: `space = ${key} ORDER BY created ASC` }).expect(200);
    });

    it('shows Assigned to me as each viewer\'s own open work (P-34)', async () => {
      const d = await make(owner);
      const g = await gadget(owner, d.id, { type: 'assigned_to_me' });
      await share(owner, d.id, { level: 'space', spaceKey: key }).expect(200);
      const keysOf = async (who: Person) => (await data(who, d.id, g.id)).assigned.items.map((i: { key: string }) => i.key).sort();
      expect(await keysOf(owner)).toEqual([k.mine1, k.mine2].sort());
      expect(await keysOf(spacer)).toEqual([k.theirs]);
      expect(await keysOf(groupie)).toEqual([]);
      expect((await data(owner, d.id, g.id)).subtitle).toBe('Assigned to you');
    });

    it('draws the sprint burndown of the active sprint or a chosen one, and says when there is none', async () => {
      const d = await make(owner);
      const g = await gadget(owner, d.id, { type: 'sprint_burndown', settings: { boardId } });
      const res = await data(owner, d.id, g.id);
      expect(res).toMatchObject({ status: 'ok', subtitle: 'Dash sprint', burndown: { boardId, sprintId, sprintName: 'Dash sprint', unit: 'minutes' } });
      expect(res.burndown.points.length).toBeGreaterThanOrEqual(5);
      expect(res.burndown.points[0]).toHaveProperty('ideal');
      expect(res.burndown.points[0]).not.toHaveProperty('remainingKeys');
      expect(res.burndown.daysLeft).toBeGreaterThan(0);
      const chosen = await gadget(owner, d.id, { type: 'sprint_burndown', settings: { boardId, sprintMode: 'specific', sprintId } });
      expect((await data(owner, d.id, chosen.id)).burndown.sprintName).toBe('Dash sprint');
      await owner.agent.patch(`/api/v1/dashboards/${d.id}/gadgets/${chosen.id}`).send({ settings: { boardId, sprintMode: 'specific' } }).expect(400);
      // A board of a space the viewer cannot browse is unavailable to them.
      await share(owner, d.id, { level: 'group', groupId }).expect(200);
      const outsideSpace = await h.person();
      await admin.agent.post(`/api/v1/groups/${groupId}/members`).send({ userIds: [outsideSpace.id] }).expect(204);
      expect((await data(outsideSpace, d.id, g.id)).status).toBe('unavailable');
      expect((await data(groupie, d.id, g.id)).status).toBe('ok');
      // A Kanban board is not a sprint board.
      const kanban = (await admin.agent.get(`/api/v1/spaces/${otherKey}`)).body.boards[0].id;
      const bad = await owner.agent.post(`/api/v1/dashboards/${d.id}/gadgets`).send({ type: 'sprint_burndown', settings: { boardId: kanban } }).expect(400);
      expect(bad.body.fieldErrors[0].field).toBe('settings.boardId');
      // With no active sprint the gadget follows the board and has nothing to draw.
      await owner.agent.post(`/api/v1/sprints/${sprintId}/complete`).send({ destination: { type: 'backlog' } }).expect(200);
      const none = await data(owner, d.id, g.id);
      expect(none).toMatchObject({ status: 'ok', burndown: { sprintId: null, sprintName: null, points: [] } });
    });

    it('charts created vs resolved from a board or a saved filter, with cumulative totals', async () => {
      const d = await make(owner);
      const g = await gadget(owner, d.id, { type: 'created_vs_resolved', settings: { source: { type: 'board', id: boardId }, days: 7, groupBy: 'day', cumulative: true } });
      const res = await data(owner, d.id, g.id);
      expect(res).toMatchObject({ status: 'ok', createdVsResolved: { boardId, filterId: null } });
      expect(res.createdVsResolved.points).toHaveLength(7);
      expect(res.createdVsResolved.totalCreated).toBeGreaterThanOrEqual(4);
      const last = res.createdVsResolved.points[6];
      expect(last.createdTotal).toBe(res.createdVsResolved.totalCreated);
      const f = await gadget(owner, d.id, { type: 'created_vs_resolved', settings: { source: { type: 'filter', id: saved } } });
      const fr = await data(owner, d.id, f.id);
      expect(fr.createdVsResolved).toMatchObject({ boardId: null, filterId: saved });
      expect(fr.createdVsResolved.points).toHaveLength(30);
      expect(fr.createdVsResolved.points[0].createdTotal).toBe(fr.createdVsResolved.points[0].created);
      await owner.agent.post(`/api/v1/dashboards/${d.id}/gadgets`).send({ type: 'created_vs_resolved', settings: { source: { type: 'board', id: 999999 } } }).expect(400);
      await owner.agent.post(`/api/v1/dashboards/${d.id}/gadgets`).send({ type: 'created_vs_resolved', settings: { source: { type: 'team', id: 1 } } }).expect(400);
      await owner.agent.post(`/api/v1/dashboards/${d.id}/gadgets`).send({ type: 'created_vs_resolved', settings: { days: 45 } }).expect(400);
    });

    it('groups work items in a pie, seven groups and Other, and can leave done work out', async () => {
      const d = await make(owner);
      const g = await gadget(owner, d.id, { type: 'pie_chart', settings: { source: { type: 'board', id: boardId }, by: 'assignee' } });
      const res = await data(owner, d.id, g.id);
      expect(res.pie).toMatchObject({ boardId, by: 'assignee', total: 4 });
      expect(res.pie.segments.map((s: { label: string; count: number }) => s.count).reduce((n: number, c: number) => n + c, 0)).toBe(4);
      expect(res.pie.segments.find((s: { label: string }) => s.label === 'Unassigned')).toMatchObject({ count: 1, query: `space = ${key} AND assignee IS EMPTY` });
      const byFilter = await gadget(owner, d.id, { type: 'pie_chart', settings: { source: { type: 'filter', id: saved }, by: 'status' } });
      const fr = await data(owner, d.id, byFilter.id);
      expect(fr.pie).toMatchObject({ boardId: null, by: 'status' });
      expect(fr.pie.segments.every((s: { query: string | null }) => s.query === null)).toBe(true);
      await owner.agent.post(`/api/v1/dashboards/${d.id}/gadgets`).send({ type: 'pie_chart', settings: { source: { type: 'board', id: boardId }, by: 'customField' } }).expect(400);
      // Done work out.
      const transitions = (await owner.agent.get(`/api/v1/work-items/${k.plain}/transitions`)).body.items as { transitionId: number; toStatusName: string }[];
      await owner.agent.post(`/api/v1/work-items/${k.plain}/transitions`).send({ transitionId: transitions.find((t) => t.toStatusName === 'Done')!.transitionId }).expect(200);
      const open = await gadget(owner, d.id, { type: 'pie_chart', settings: { source: { type: 'board', id: boardId }, by: 'status', includeDone: false } });
      expect((await data(owner, d.id, open.id)).pie).toMatchObject({ total: 3, segments: [{ label: 'To Do', count: 3 }] });
      expect((await data(owner, d.id, g.id)).pie.total).toBe(4);
    });

    it('feeds recent activity from the spaces the viewer can browse', async () => {
      const d = await make(owner);
      const all = await gadget(owner, d.id, { type: 'recent_activity', settings: { rows: 5 } });
      const res = await data(owner, d.id, all.id);
      expect(res).toMatchObject({ status: 'ok', subtitle: 'All your spaces', activity: { allSpaces: true } });
      expect(res.activity.items.length).toBe(5);
      const times = res.activity.items.map((i: { at: string }) => i.at);
      expect(times).toEqual([...times].sort().reverse());
      const one = await gadget(owner, d.id, { type: 'recent_activity', settings: { spaceKeys: [otherKey.toLowerCase()] } });
      const only = await data(owner, d.id, one.id);
      expect(only.subtitle).toBe('1 space');
      expect(only.activity.items.every((i: { itemKey: string }) => i.itemKey.startsWith(otherKey))).toBe(true);
      // A viewer is limited to what they can browse: asking for a space they are not in gives nothing, not an error.
      await share(owner, d.id, { level: 'space', spaceKey: key }).expect(200);
      expect((await data(spacer, d.id, one.id)).activity.items).toEqual([]);
      expect((await data(spacer, d.id, all.id)).activity.items.every((i: { itemKey: string }) => i.itemKey.startsWith(key))).toBe(true);
      await spacer.agent.get(`/api/v1/dashboards/${d.id}/gadgets/999999/data`).expect(404);
    });
  });

  it('records dashboard changes in the audit log (N-AUDIT)', async () => {
    const d = await make(owner);
    await gadget(owner, d.id, { type: 'assigned_to_me' });
    await share(owner, d.id, { level: 'group', groupId }).expect(200);
    await owner.agent.put(`/api/v1/dashboards/${d.id}/default`).send({ isDefault: true }).expect(200);
    await groupie.agent.post(`/api/v1/dashboards/${d.id}/copy`).send({}).expect(201);
    await owner.agent.delete(`/api/v1/dashboards/${d.id}`).expect(204);
    const rows = await h.db.selectFrom('audit_log').select(['action', 'actor_id']).where('entity', '=', 'dashboard').where('entity_id', '=', String(d.id)).execute();
    expect(rows.map((r) => r.action).sort()).toEqual(['dashboard.create', 'dashboard.delete', 'dashboard.gadget_add', 'dashboard.set_default', 'dashboard.share']);
    expect(rows.every((r) => r.actor_id === owner.id)).toBe(true);
  });
});
