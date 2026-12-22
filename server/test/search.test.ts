import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Agent, createHarness } from './helpers/harness';

type H = Awaited<ReturnType<typeof createHarness>>;
type Person = { id: number; agent: Agent };

describe('search, For you and Summary (BE-7)', () => {
  let h: H;
  let admin: Person;

  beforeAll(async () => {
    h = await createHarness();
    admin = await h.person('admin');
  });
  afterAll(() => h.app.close());

  let counter = 0;
  async function space(template: 'kanban' | 'scrum' = 'kanban') {
    const key = h.spaceKey();
    await admin.agent.post('/api/v1/spaces').send({ template, name: `Space ${key}`, key }).expect(201);
    await h.legacyAdministrator(admin.agent, key);
    const types = (await admin.agent.get(`/api/v1/spaces/${key}/work-types`)).body.items as { id: number; name: string }[];
    const roles = (await admin.agent.get(`/api/v1/spaces/${key}/roles`)).body.items as { id: number; name: string }[];
    const join = async (role = 'Member'): Promise<Person> => {
      const p = await h.person();
      await admin.agent.post(`/api/v1/spaces/${key}/members`).send({ userIds: [p.id], roleId: roles.find((r) => r.name === role)!.id }).expect(204);
      return p;
    };
    const member = await join();
    const create = async (name = 'Task', extra: Record<string, unknown> = {}, who: Person = member) =>
      (await who.agent.post(`/api/v1/spaces/${key}/work-items`).send({ workTypeId: types.find((t) => t.name === name)!.id, summary: `${name} ${++counter}`, ...extra }).expect(201)).body;
    const move = async (itemKey: string, toStatus: string, who: Person = member) => {
      const list = (await who.agent.get(`/api/v1/work-items/${itemKey}/transitions`)).body.items as { transitionId: number; toStatusName: string }[];
      await who.agent.post(`/api/v1/work-items/${itemKey}/transitions`).send({ transitionId: list.find((t) => t.toStatusName === toStatus)!.transitionId }).expect(200);
    };
    return { key, join, member, create, move };
  }
  const find = (who: Person, q: string) => who.agent.get('/api/v1/search').query({ q });

  describe('global search (SE-01, P-14, P-45)', () => {
    it('jumps to a key in any case and gives no hint about a key the caller cannot see', async () => {
      const s = await space();
      const secret = await space();
      const hidden = await secret.create('Task', { summary: 'Hidden thing' });
      const item = await s.create('Task', { summary: 'Fix the login page' });
      const res = (await find(s.member, item.key.toLowerCase()).then((r) => r.body));
      expect(res.keyJump).toMatchObject({ key: item.key, summary: 'Fix the login page', spaceKey: s.key, status: { name: 'To Do' } });
      expect(res.items.map((i: { key: string }) => i.key)).not.toContain(item.key);
      expect((await find(s.member, hidden.key)).body).toEqual({ keyJump: null, items: [], spaces: [], boards: [], people: [] });
      expect((await find(s.member, 'ZZZ-123')).body.keyJump).toBeNull();
      await h.http().get('/api/v1/search').query({ q: 'x' }).expect(401);
      await s.member.agent.get('/api/v1/search').expect(400);
    });

    it('moves a moved item\'s old key to the new one', async () => {
      const from = await space();
      const to = await space();
      const roles = (await admin.agent.get(`/api/v1/spaces/${to.key}/roles`)).body.items as { id: number; name: string }[];
      await admin.agent.post(`/api/v1/spaces/${to.key}/members`).send({ userIds: [from.member.id], roleId: roles.find((r) => r.name === 'Administrator')!.id }).expect(204);
      const fromRoles = (await admin.agent.get(`/api/v1/spaces/${from.key}/roles`)).body.items as { id: number; name: string }[];
      await admin.agent.patch(`/api/v1/spaces/${from.key}/members/${from.member.id}`).send({ roleId: fromRoles.find((r) => r.name === 'Administrator')!.id }).expect(204);
      const item = await from.create('Task');
      const types = (await admin.agent.get(`/api/v1/spaces/${to.key}/work-types`)).body.items as { id: number; name: string }[];
      const moved = (await from.member.agent.post(`/api/v1/work-items/${item.key}/move`).send({ spaceKey: to.key, workTypeId: types.find((t) => t.name === 'Task')!.id }).expect(200)).body;
      expect((await find(from.member, item.key)).body.keyJump.key).toBe(moved.key);
    });

    it('finds work items by summary and description, puts recently viewed first, and stays inside visible spaces', async () => {
      const s = await space();
      const other = await space();
      const word = `zebra${Date.now().toString(36)}`;
      const a = await s.create('Task', { summary: `${word} alpha` });
      const b = await s.create('Task', { summary: `${word} beta` });
      const c = await s.create('Task', { summary: 'Plain', description: `<p>talks about <b>${word}</b> inside</p>` });
      await other.create('Task', { summary: `${word} elsewhere` });
      const keys = async () => (await find(s.member, word)).body.items.map((i: { key: string }) => i.key);
      expect((await keys()).sort()).toEqual([a.key, b.key, c.key].sort());
      await s.member.agent.get(`/api/v1/work-items/${c.key}`).expect(200);
      expect((await keys())[0]).toBe(c.key);
      await s.member.agent.get(`/api/v1/work-items/${a.key}`).expect(200);
      expect((await keys()).slice(0, 2)).toEqual([a.key, c.key]);
      expect((await find(s.member, `${word.toUpperCase().slice(0, 6)}`)).body.items.length).toBeGreaterThan(0);
      expect((await find(s.member, '%')).body.items).toEqual([]);
      // Archived items are not found.
      const boss = await s.join('Administrator');
      await boss.agent.post(`/api/v1/work-items/${b.key}/archive`).expect(200);
      expect(await keys()).not.toContain(b.key);
    });

    it('limits each group, finds spaces, boards and people, and shows only P-45 person fields', async () => {
      const s = await space();
      const outsider = await h.person();
      const stamp = `Quokka${Date.now().toString(36)}`;
      await h.db.updateTable('spaces').set({ name: `${stamp} space` }).where('key', '=', s.key).execute();
      await s.member.agent.post(`/api/v1/spaces/${s.key}/boards`).send({ type: 'kanban', name: `${stamp} board` }).expect(403);
      const boss = await s.join('Administrator');
      await boss.agent.post(`/api/v1/spaces/${s.key}/boards`).send({ type: 'kanban', name: `${stamp} board` }).expect(201);
      await h.db.updateTable('users').set({ name: `${stamp} Person`, time_zone: 'Asia/Kolkata' }).where('id', '=', s.member.id).execute();
      const res = (await find(s.member, stamp)).body;
      expect(res.spaces).toMatchObject([{ key: s.key }]);
      expect(res.boards).toMatchObject([{ name: `${stamp} board`, spaceKey: s.key }]);
      expect(res.people).toEqual([{ id: s.member.id, displayName: `${stamp} Person`, email: expect.stringContaining('@'), timeZone: 'Asia/Kolkata', avatarUrl: null, initials: expect.any(String) }]);
      expect(Object.keys(res.people[0]).sort()).toEqual(['avatarUrl', 'displayName', 'email', 'id', 'initials', 'timeZone']);
      // Someone outside the space sees the person but not the space or its board.
      const outside = (await find(outsider, stamp)).body;
      expect(outside.spaces).toEqual([]);
      expect(outside.boards).toEqual([]);
      expect(outside.people).toHaveLength(1);
      // Deactivated people are not offered.
      await admin.agent.post(`/api/v1/users/${s.member.id}/deactivate`).expect(200);
      expect((await find(outsider, stamp)).body.people).toEqual([]);
    });

    it('lists recent boards and drops them on losing access', async () => {
      const s = await space();
      const board = (await admin.agent.get(`/api/v1/spaces/${s.key}`)).body.boards[0];
      expect((await s.member.agent.get('/api/v1/me/recent-boards')).body.items).toEqual([]);
      await s.member.agent.get(`/api/v1/boards/${board.id}`).expect(200);
      expect((await s.member.agent.get('/api/v1/me/recent-boards')).body.items).toMatchObject([{ id: board.id, spaceKey: s.key, type: 'kanban' }]);
      await admin.agent.delete(`/api/v1/spaces/${s.key}/members/${s.member.id}`).expect(204);
      expect((await s.member.agent.get('/api/v1/me/recent-boards')).body.items).toEqual([]);
    });
  });

  describe('For you (NV-03, P-34)', () => {
    it('lists assigned items by due date, leaving out final ones (P-34), archived ones and lost spaces', async () => {
      const s = await space();
      const me = s.member;
      const undated = await s.create('Task', { assigneeId: me.id });
      const later = await s.create('Task', { assigneeId: me.id, dueDate: '2026-12-31' });
      const sooner = await s.create('Bug', { assigneeId: me.id, dueDate: '2026-11-05' });
      const done = await s.create('Task', { assigneeId: me.id, dueDate: '2026-11-01' });
      const archived = await s.create('Task', { assigneeId: me.id });
      const notMine = await s.create('Task');
      await s.move(done.key, 'Done');
      const boss = await s.join('Administrator');
      await boss.agent.post(`/api/v1/work-items/${archived.key}/archive`).expect(200);
      const list = (await me.agent.get('/api/v1/for-you/assigned').expect(200)).body;
      expect(list.items.map((i: { key: string }) => i.key)).toEqual([sooner.key, later.key, undated.key]);
      expect(list.items[0]).toMatchObject({ spaceKey: s.key, workType: { name: 'Bug' }, status: { name: 'To Do', isFinal: false }, dueDate: '2026-11-05', assignee: { id: me.id } });
      expect(list.items.map((i: { key: string }) => i.key)).not.toContain(notMine.key);
      const page = (await me.agent.get('/api/v1/for-you/assigned').query({ limit: 2 })).body;
      expect(page.items).toHaveLength(2);
      expect((await me.agent.get('/api/v1/for-you/assigned').query({ limit: 2, cursor: page.nextCursor })).body.items.map((i: { key: string }) => i.key)).toEqual([undated.key]);
      await admin.agent.delete(`/api/v1/spaces/${s.key}/members/${me.id}`).expect(204);
      expect((await me.agent.get('/api/v1/for-you/assigned')).body.items).toEqual([]);
    });

    it('orders undated items by latest update, then lists Recent and Watching', async () => {
      const s = await space();
      const a = await s.create('Task');
      const b = await s.create('Task');
      expect((await s.member.agent.get('/api/v1/for-you/recent')).body.items).toEqual([]);
      await s.member.agent.get(`/api/v1/work-items/${a.key}`);
      await s.member.agent.get(`/api/v1/work-items/${b.key}`);
      const recent = (await s.member.agent.get('/api/v1/for-you/recent')).body.items;
      expect(recent.map((i: { key: string }) => i.key)).toEqual([b.key, a.key]);
      expect(recent[0].viewedAt).not.toBeNull();
      // The creator watches both; touching a moves it to the top of Watching.
      await s.member.agent.patch(`/api/v1/work-items/${a.key}`).send({ summary: 'Touched' }).expect(200);
      const watching = (await s.member.agent.get('/api/v1/for-you/watching')).body;
      expect(watching.items.map((i: { key: string }) => i.key)).toEqual([a.key, b.key]);
      await s.member.agent.delete(`/api/v1/work-items/${a.key}/watchers/${s.member.id}`).expect(204);
      expect((await s.member.agent.get('/api/v1/for-you/watching')).body.items.map((i: { key: string }) => i.key)).toEqual([b.key]);
      const page = (await s.member.agent.get('/api/v1/for-you/watching').query({ limit: 1 })).body;
      expect(page.items).toHaveLength(1);
      expect(page.nextCursor).toBeNull();
    });
  });

  describe('Summary tab (U-SUM, P-20, P-48)', () => {
    it('counts tiles and breakdowns against a hand count', async () => {
      const s = await space();
      const other = await s.join('Member');
      const p = (await admin.agent.get(`/api/v1/spaces/${s.key}/priorities`)).body.items as { id: number; name: string }[];
      const high = p.find((x) => x.name === 'High')!.id;
      const today = new Date().toISOString().slice(0, 10);
      const plus = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
      const a = await s.create('Task', { assigneeId: s.member.id, priorityId: high, dueDate: today });
      const b = await s.create('Bug', { assigneeId: s.member.id, dueDate: plus(3) });
      const c = await s.create('Task', { assigneeId: other.id, dueDate: plus(10) });
      const d = await s.create('Task', { dueDate: today });
      const e = await s.create('Story', { assigneeId: other.id, dueDate: today });
      await s.move(e.key, 'Done');
      await s.move(b.key, 'In Progress');
      const old = await s.create('Task');
      await h.db.updateTable('work_items').set({ created_at: new Date(Date.now() - 30 * 86_400_000), updated_at: new Date(Date.now() - 20 * 86_400_000) }).where('key', '=', old.key).execute();
      const gone = await s.create('Task');
      const boss = await s.join('Administrator');
      await boss.agent.post(`/api/v1/work-items/${gone.key}/archive`).expect(200);
      void a; void c; void d;

      const sum = (await s.member.agent.get(`/api/v1/spaces/${s.key}/summary`).expect(200)).body;
      expect(sum.total).toBe(6);
      // Due soon: a (today), b (+3), d (today); not c (+10), not e (final).
      // The updated_at trigger stamps the test's own back-dating, so only created_at can be made old here.
      expect(sum.tiles).toEqual({ completed: 1, updated: 6, created: 5, dueSoon: 3 });
      expect(sum.statuses.map((x: { status: { name: string }; count: number }) => [x.status.name, x.count])).toEqual([['To Do', 4], ['In Progress', 1], ['Done', 1]]);
      expect(sum.priorities.map((x: { priority: { name: string } | null; count: number }) => [x.priority?.name ?? null, x.count])).toEqual([['Highest', 0], ['High', 1], ['Medium', 5], ['Low', 0], ['Lowest', 0]]);
      expect(sum.workTypes.map((x: { workType: { name: string }; count: number }) => [x.workType.name, x.count])).toEqual([['Task', 4], ['Story', 1], ['Bug', 1]]);
      // Workload counts open items only: the Done story is excluded.
      expect(sum.workload.map((x: { assignee: { id: number } | null; count: number }) => [x.assignee?.id ?? null, x.count])).toEqual([[s.member.id, 2], [other.id, 1], [null, 2]]);
      expect(sum).toMatchObject({ otherPeople: 0, otherCount: 0 });
      await (await h.person()).agent.get(`/api/v1/spaces/${s.key}/summary`).expect(404);
    });

    it('is empty for an empty space, and folds people beyond the top ten', async () => {
      const s = await space();
      const empty = (await s.member.agent.get(`/api/v1/spaces/${s.key}/summary`)).body;
      expect(empty).toMatchObject({ total: 0, tiles: { completed: 0, updated: 0, created: 0, dueSoon: 0 }, statuses: [], workTypes: [], workload: [] });
      for (let i = 0; i < 12; i++) {
        const p = await s.join();
        await s.create('Task', { assigneeId: p.id });
      }
      const sum = (await s.member.agent.get(`/api/v1/spaces/${s.key}/summary`)).body;
      expect(sum.workload).toHaveLength(10);
      expect(sum).toMatchObject({ otherPeople: 2, otherCount: 2 });
    });

    it('lists recent activity: created, changed and commented, newest first and paged', async () => {
      const s = await space();
      const item = await s.create('Task');
      await s.member.agent.patch(`/api/v1/work-items/${item.key}`).send({ summary: 'Renamed' }).expect(200);
      await s.move(item.key, 'In Progress');
      await s.member.agent.post(`/api/v1/work-items/${item.key}/comments`).send({ body: '<p>hi</p>' }).expect(201);
      const all = (await s.member.agent.get(`/api/v1/spaces/${s.key}/activity`).expect(200)).body;
      expect(all.items.map((a: { kind: string; field: string | null }) => [a.kind, a.field])).toEqual([['commented', null], ['changed', 'status'], ['changed', 'summary'], ['created', null]]);
      expect(all.items[1]).toMatchObject({ newValue: 'In Progress', itemKey: item.key, actor: { id: s.member.id } });
      const first = (await s.member.agent.get(`/api/v1/spaces/${s.key}/activity`).query({ limit: 3 })).body;
      expect(first.items).toHaveLength(3);
      const rest = (await s.member.agent.get(`/api/v1/spaces/${s.key}/activity`).query({ limit: 3, cursor: first.nextCursor })).body;
      expect(rest.items.map((a: { kind: string }) => a.kind)).toEqual(['created']);
      expect(rest.nextCursor).toBeNull();
      await (await h.person()).agent.get(`/api/v1/spaces/${s.key}/activity`).expect(404);
    });
  });
});
