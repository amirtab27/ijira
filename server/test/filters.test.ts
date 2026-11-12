import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Agent, createHarness } from './helpers/harness';

type H = Awaited<ReturnType<typeof createHarness>>;
type Person = { id: number; agent: Agent };

describe('user groups, saved filters and boards that follow them (BE-9, U-GRP, SE-04, P-58)', () => {
  let h: H;
  let admin: Person;

  beforeAll(async () => {
    h = await createHarness();
    admin = await h.person('admin');
  });
  afterAll(() => h.app.close());

  let counter = 0;
  const gname = () => `Group ${Date.now().toString(36)}${++counter}`;
  async function space(template: 'kanban' | 'scrum' = 'kanban') {
    const key = h.spaceKey();
    await admin.agent.post('/api/v1/spaces').send({ template, name: key, key }).expect(201);
    const roles = (await admin.agent.get(`/api/v1/spaces/${key}/roles`)).body.items as { id: number; name: string }[];
    const join = async (role = 'Member'): Promise<Person> => {
      const p = await h.person();
      await admin.agent.post(`/api/v1/spaces/${key}/members`).send({ userIds: [p.id], roleId: roles.find((r) => r.name === role)!.id }).expect(204);
      return p;
    };
    const boss = await join('Administrator');
    const types = Object.fromEntries(((await admin.agent.get(`/api/v1/spaces/${key}/work-types`)).body.items as { id: number; name: string }[]).map((t) => [t.name, t.id]));
    const create = async (who: Person, type: string, extra: Record<string, unknown> = {}) => (await who.agent.post(`/api/v1/spaces/${key}/work-items`).send({ workTypeId: types[type], summary: `${type} ${++counter}`, ...extra }).expect(201)).body;
    const boardId = (await admin.agent.get(`/api/v1/spaces/${key}`)).body.boards[0].id as number;
    return { key, join, boss, create, boardId };
  }
  const save = (who: Person, body: Record<string, unknown>) => who.agent.post('/api/v1/filters').send(body);

  describe('user groups (U-GRP, P-13)', () => {
    it('lets only site admins manage groups, with unique names, and shows others names only', async () => {
      const user = await h.person();
      const name = gname();
      await user.agent.post('/api/v1/groups').send({ name }).expect(403);
      const g = (await admin.agent.post('/api/v1/groups').send({ name, description: 'Testers' }).expect(201)).body;
      expect(g).toMatchObject({ name, description: 'Testers', memberCount: 0 });
      expect((await admin.agent.post('/api/v1/groups').send({ name: name.toUpperCase() }).expect(409)).body.fieldErrors[0].message).toBe('A group with this name already exists.');
      await admin.agent.post('/api/v1/groups').send({ name: '' }).expect(400);
      const listed = (await user.agent.get('/api/v1/groups').query({ search: name }).expect(200)).body.items;
      expect(listed).toEqual([{ id: g.id, name, description: null, memberCount: null }]);
      await user.agent.get(`/api/v1/groups/${g.id}`).expect(403);
      await user.agent.get(`/api/v1/groups/${g.id}/members`).expect(403);
      expect((await admin.agent.get('/api/v1/groups').query({ search: name })).body.items[0]).toMatchObject({ description: 'Testers', memberCount: 0 });
      const renamed = (await admin.agent.patch(`/api/v1/groups/${g.id}`).send({ name: `${name} 2` }).expect(200)).body;
      expect(renamed.name).toBe(`${name} 2`);
      await admin.agent.patch(`/api/v1/groups/${g.id}`).send({ name: `${name} 2`, description: null }).expect(200);
    });

    it('adds and removes members, keeps deactivated ones, and drops anonymised ones (P-29)', async () => {
      const g = (await admin.agent.post('/api/v1/groups').send({ name: gname() }).expect(201)).body;
      const [a, b, c] = [await h.person(), await h.person(), await h.person()];
      await admin.agent.post(`/api/v1/groups/${g.id}/members`).send({ userIds: [a.id, b.id, c.id] }).expect(204);
      await admin.agent.post(`/api/v1/groups/${g.id}/members`).send({ userIds: [a.id] }).expect(204);
      expect((await admin.agent.get(`/api/v1/groups/${g.id}`)).body.memberCount).toBe(3);
      await admin.agent.post(`/api/v1/users/${b.id}/deactivate`).expect(200);
      const members = (await admin.agent.get(`/api/v1/groups/${g.id}/members`).expect(200)).body.items;
      expect(members.map((m: { id: number; active: boolean }) => [m.id === b.id, m.active])).toContainEqual([true, false]);
      expect(members.every((m: { email: string }) => m.email?.includes('@'))).toBe(true);
      await admin.agent.post(`/api/v1/groups/${g.id}/members`).send({ userIds: [b.id] }).expect(400);
      await admin.agent.delete(`/api/v1/groups/${g.id}/members/${a.id}`).expect(204);
      await admin.agent.delete(`/api/v1/users/${c.id}`).expect(204);
      expect((await admin.agent.get(`/api/v1/groups/${g.id}/members`)).body.items.map((m: { id: number }) => m.id)).toEqual([b.id]);
      expect((await admin.agent.get(`/api/v1/groups/${g.id}/members`).query({ search: 'nobody-here' })).body.items).toEqual([]);
    });

    it('makes filters shared with a deleted group private to their owners (P-58)', async () => {
      const owner = await h.person();
      const member = await h.person();
      const g = (await admin.agent.post('/api/v1/groups').send({ name: gname() }).expect(201)).body;
      await admin.agent.post(`/api/v1/groups/${g.id}/members`).send({ userIds: [member.id] }).expect(204);
      const f = (await save(owner, { name: 'Shared', query: 'status = "To Do"', sharing: { level: 'group', groupId: g.id } }).then((r) => r.body));
      expect((await member.agent.get(`/api/v1/filters/${f.id}`).expect(200)).body.sharing).toMatchObject({ level: 'group', groupId: g.id, groupName: g.name });
      expect((await admin.agent.get(`/api/v1/groups/${g.id}/delete-impact`)).body).toEqual({ filters: 1 });
      await admin.agent.delete(`/api/v1/groups/${g.id}`).expect(204);
      await admin.agent.get(`/api/v1/groups/${g.id}`).expect(404);
      await member.agent.get(`/api/v1/filters/${f.id}`).expect(404);
      expect((await owner.agent.get(`/api/v1/filters/${f.id}`)).body.sharing).toMatchObject({ level: 'private', groupId: null });
      // A saved query that still names the group now says so.
      const check = await owner.agent.post('/api/v1/iql/validate').send({ query: `assignee in membersOf("${g.name}")` });
      expect(check.body.errors[0].text).toMatch(/Group .* doesn't exist/);
    });
  });

  describe('saved filters (SE-04)', () => {
    it('saves, validates, renames per owner, edits and shows owners only the rights they have', async () => {
      const [a, b] = [await h.person(), await h.person()];
      const f = (await save(a, { name: 'My open work', query: 'status != Done ORDER BY updated DESC' }).expect(201)).body;
      expect(f).toMatchObject({ name: 'My open work', query: 'status != Done ORDER BY updated DESC', sharing: { level: 'private' }, boardCount: 0, starred: false, canEdit: true, owner: { id: a.id } });
      expect((await save(a, { name: 'MY OPEN WORK', query: '' }).expect(409)).body.fieldErrors[0].message).toBe('You already have a filter with this name.');
      await save(b, { name: 'My open work', query: '' }).expect(201);
      // DEF-011: case never makes a name different, on create or rename, but an owner may re-case their own.
      expect((await save(a, { name: 'CaseTest1', query: '' }).expect(201)).body.name).toBe('CaseTest1');
      await save(a, { name: 'CASETEST1', query: '' }).expect(409);
      const second = (await save(a, { name: 'Second one', query: '' }).expect(201)).body;
      await a.agent.patch(`/api/v1/filters/${second.id}`).send({ name: 'caseTEST1' }).expect(409);
      const recased = (await a.agent.patch(`/api/v1/filters/${f.id}`).send({ name: 'my OPEN work' }).expect(200)).body;
      expect(recased.name).toBe('my OPEN work');
      await a.agent.patch(`/api/v1/filters/${f.id}`).send({ name: 'My open work' }).expect(200);
      const bad = await save(a, { name: 'Broken', query: 'status = Blocked' }).expect(400);
      expect(bad.body.code).toBe('INVALID_FILTER');
      await save(a, { name: 'Broken', query: 'status =' }).expect(400);
      await save(a, { name: '', query: '' }).expect(400);
      await b.agent.get(`/api/v1/filters/${f.id}`).expect(404);
      await b.agent.patch(`/api/v1/filters/${f.id}`).send({ name: 'x' }).expect(404);

      const changed = (await a.agent.patch(`/api/v1/filters/${f.id}`).send({ name: 'Open', query: 'status = "In Progress"' }).expect(200)).body;
      expect(changed).toMatchObject({ name: 'Open', query: 'status = "In Progress"' });
      await a.agent.patch(`/api/v1/filters/${f.id}`).send({ query: 'type =' }).expect(400);
      expect((await admin.agent.patch(`/api/v1/filters/${f.id}`).send({ name: 'Renamed by admin' }).expect(200)).body.name).toBe('Renamed by admin');
      await a.agent.delete(`/api/v1/filters/${f.id}`).expect(204);
      await a.agent.get(`/api/v1/filters/${f.id}`).expect(404);
    });

    it('enforces each sharing level, and gives the viewer their own results (P-14)', async () => {
      const s = await space();
      const owner = await s.join();
      const inSpace = await s.join('Viewer');
      const outsider = await h.person();
      const item = await s.create(owner, 'Task', { summary: 'Shared work' });
      await s.create(owner, 'Bug');
      const g = (await admin.agent.post('/api/v1/groups').send({ name: gname() }).expect(201)).body;
      await admin.agent.post(`/api/v1/groups/${g.id}/members`).send({ userIds: [outsider.id] }).expect(204);

      const make = async (name: string, sharing: Record<string, unknown>) => (await save(owner, { name, query: `space = ${s.key} AND type = Task`, sharing }).expect(201)).body;
      const priv = await make('private', { level: 'private' });
      const spaceF = await make('space', { level: 'space', spaceKey: s.key });
      const groupF = await make('group', { level: 'group', groupId: g.id });
      const everyone = await make('everyone', { level: 'everyone' });
      const sees = async (who: Person, f: { id: number }) => (await who.agent.get(`/api/v1/filters/${f.id}`)).status === 200;
      expect([await sees(inSpace, priv), await sees(inSpace, spaceF), await sees(inSpace, groupF), await sees(inSpace, everyone)]).toEqual([false, true, false, true]);
      expect([await sees(outsider, priv), await sees(outsider, spaceF), await sees(outsider, groupF), await sees(outsider, everyone)]).toEqual([false, false, true, true]);
      expect([await sees(admin, priv), await sees(admin, spaceF)]).toEqual([true, true]);

      // Sharing a space the person cannot see, or a missing group, is refused.
      await save(outsider, { name: 'bad space', query: '', sharing: { level: 'space', spaceKey: s.key } }).expect(400);
      await save(owner, { name: 'bad group', query: '', sharing: { level: 'group', groupId: 999999 } }).expect(400);
      await save(owner, { name: 'no space', query: '', sharing: { level: 'space' } }).expect(400);

      // Running someone else's filter returns only what the runner may see.
      const own = await owner.agent.post('/api/v1/work-items/search').send({ filterId: spaceF.id }).expect(200);
      expect(own.body.items.map((i: { key: string }) => i.key)).toEqual([item.key]);
      const viewer = await outsider.agent.post('/api/v1/work-items/search').send({ filterId: everyone.id });
      expect(viewer.status).toBe(400);
      await outsider.agent.post('/api/v1/work-items/search').send({ filterId: priv.id }).expect(404);
      const viewerSpace = await inSpace.agent.post('/api/v1/work-items/search').send({ filterId: spaceF.id }).expect(200);
      expect(viewerSpace.body).toMatchObject({ total: 1, query: `space = ${s.key} AND type = Task` });
    });

    it('lists the tabs: mine, shared with me, starred and all', async () => {
      const [a, b] = [await h.person(), await h.person()];
      const mine = (await save(a, { name: 'Alpha', query: '' }).expect(201)).body;
      const shared = (await save(a, { name: 'Beta', query: '', sharing: { level: 'everyone' } }).expect(201)).body;
      const theirs = (await save(b, { name: 'Gamma', query: '' }).expect(201)).body;
      const tab = async (who: Person, t: string, extra: Record<string, unknown> = {}) => (await who.agent.get('/api/v1/filters').query({ tab: t, ...extra }).expect(200)).body.items.map((f: { id: number }) => f.id);
      expect(await tab(a, 'mine')).toEqual([mine.id, shared.id]);
      expect(await tab(b, 'mine')).toEqual([theirs.id]);
      const bShared = await tab(b, 'shared');
      expect(bShared).toContain(shared.id);
      expect(bShared).not.toContain(mine.id);
      expect(await tab(b, 'shared', { ownerId: a.id })).toEqual([shared.id]);
      expect(await tab(a, 'mine', { search: 'bet' })).toEqual([shared.id]);
      await a.agent.get('/api/v1/filters').query({ tab: 'all' }).expect(403);
      expect((await tab(admin, 'all')).length).toBeGreaterThanOrEqual(3);

      await b.agent.put(`/api/v1/me/stars/filter/${shared.id}`).expect(204);
      await b.agent.put(`/api/v1/me/stars/filter/${mine.id}`).expect(404);
      expect(await tab(b, 'starred')).toEqual([shared.id]);
      expect((await b.agent.get(`/api/v1/filters/${shared.id}`)).body.starred).toBe(true);
      expect((await b.agent.get('/api/v1/me/stars')).body.items).toContainEqual({ kind: 'filter', id: shared.id, name: 'Beta', spaceKey: null, spaceName: null, spaceIcon: null, boardType: null });
      // Losing visibility drops the star from the list silently.
      await a.agent.patch(`/api/v1/filters/${shared.id}`).send({ sharing: { level: 'private' } }).expect(200);
      expect(await tab(b, 'starred')).toEqual([]);
      expect((await b.agent.get('/api/v1/me/stars')).body.items.filter((i: { kind: string }) => i.kind === 'filter')).toEqual([]);
    });
  });

  describe('boards that follow a filter (SC-18, search.md 4.5)', () => {
    it('uses the filter live, ignores its ORDER BY, and blocks deleting it while in use (P-58)', async () => {
      const s = await space('scrum');
      const dev = await s.join();
      const bug = await s.create(dev, 'Bug');
      const task = await s.create(dev, 'Task');
      const f = (await save(s.boss, { name: 'Bugs only', query: `type = Bug ORDER BY created DESC`, sharing: { level: 'space', spaceKey: s.key } }).expect(201)).body;

      const board = (await s.boss.agent.post(`/api/v1/spaces/${s.key}/boards`).send({ type: 'kanban', name: 'Follows', savedFilterId: f.id }).expect(201)).body;
      expect(board).toMatchObject({ savedFilter: { id: f.id, name: 'Bugs only' }, filterQuery: 'type = Bug ORDER BY created DESC' });
      const keysOn = async (id: number) => ((await dev.agent.get(`/api/v1/boards/${id}/data`)).body.columns as { cards: { key: string }[] }[]).flatMap((c) => c.cards.map((x) => x.key));
      expect(await keysOn(board.id)).toEqual([bug.key]);
      await s.boss.agent.post(`/api/v1/spaces/${s.key}/boards`).send({ type: 'kanban', name: 'Both', savedFilterId: f.id, filterQuery: 'type = Task' }).expect(400);
      await dev.agent.post(`/api/v1/spaces/${s.key}/boards`).send({ type: 'kanban', name: 'No rights', savedFilterId: f.id }).expect(403);
      const stranger = await h.person();
      const hidden = (await save(stranger, { name: 'Hidden', query: '' }).expect(201)).body;
      await s.boss.agent.post(`/api/v1/spaces/${s.key}/boards`).send({ type: 'kanban', name: 'Nope', savedFilterId: hidden.id }).expect(400);

      // Editing the filter changes the board; the filter knows how many boards it moves.
      expect((await s.boss.agent.get(`/api/v1/filters/${f.id}`)).body.boardCount).toBe(1);
      await s.boss.agent.patch(`/api/v1/filters/${f.id}`).send({ query: 'type = Task' }).expect(200);
      expect(await keysOn(board.id)).toEqual([task.key]);

      const blocked = await s.boss.agent.delete(`/api/v1/filters/${f.id}`).expect(409);
      expect(blocked.body).toMatchObject({ code: 'FILTER_IN_USE', message: 'Follows use this filter.', details: { boards: [{ id: board.id, name: 'Follows', spaceKey: s.key }] } });

      // Stop following: the board keeps the query it had, and the filter can go.
      const detached = (await s.boss.agent.patch(`/api/v1/boards/${board.id}`).send({ savedFilterId: null }).expect(200)).body;
      expect(detached).toMatchObject({ savedFilter: null, filterQuery: 'type = Task' });
      expect(await keysOn(board.id)).toEqual([task.key]);
      await s.boss.agent.delete(`/api/v1/filters/${f.id}`).expect(204);
      // Typing a query on a board replaces a followed filter.
      const again = (await save(s.boss, { name: 'Again', query: 'type = Bug' }).expect(201)).body;
      await s.boss.agent.patch(`/api/v1/boards/${board.id}`).send({ savedFilterId: again.id }).expect(200);
      expect((await s.boss.agent.patch(`/api/v1/boards/${board.id}`).send({ filterQuery: 'type = Task' }).expect(200)).body.savedFilter).toBeNull();
    });

    it('lets a Scrum board follow a filter for its backlog too', async () => {
      const s = await space('scrum');
      const dev = await s.join();
      const bug = await s.create(dev, 'Bug');
      await s.create(dev, 'Task');
      const f = (await save(s.boss, { name: 'Bugs', query: 'type = Bug', sharing: { level: 'space', spaceKey: s.key } }).expect(201)).body;
      await s.boss.agent.patch(`/api/v1/boards/${s.boardId}`).send({ savedFilterId: f.id }).expect(200);
      const plan = (await dev.agent.get(`/api/v1/boards/${s.boardId}/planning`)).body;
      expect(plan.backlog.rows.map((r: { key: string }) => r.key)).toEqual([bug.key]);
    });
  });
});
