import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { firstValueFrom, take, timeout } from 'rxjs';
import { FilterSyntaxError, parseBoardFilter } from '../src/boards/board-filter';
import { parseIql } from '../src/iql';
import { LiveEvents } from '../src/live/live-events.service';
import { Agent, createHarness } from './helpers/harness';

type H = Awaited<ReturnType<typeof createHarness>>;
type Person = { id: number; agent: Agent };
type Card = { key: string; status: { name: string } };
type Column = { id: number; name: string; count: number; isLast: boolean; truncated: boolean; cards: Card[]; maxItems: number | null };

describe('board filter text (full query language since BE-9)', () => {
  it('reads conditions, lists, empty tests, ORDER BY and the old board filters unchanged', () => {
    const q = parseIql('space = PTB AND type in (Bug, "Epic") AND labels != cost ORDER BY Rank DESC');
    expect(q.order).toEqual([{ field: 'Rank', pos: expect.anything(), dir: 'desc' }]);
    expect(q.where).toMatchObject({ type: 'and', right: { type: 'cond', field: 'labels', op: '!=' } });
    expect(parseIql('assignee IS EMPTY').where).toMatchObject({ op: 'is empty' });
    expect(parseIql('status NOT IN (Done)').where).toMatchObject({ op: 'not in' });
    expect(parseIql('space = PTB ORDER BY Rank ASC').order).toHaveLength(1);
  });

  it('reports the line and column of the first mistake', () => {
    const at = (text: string) => {
      try {
        parseBoardFilter(text, 'PTB');
      } catch (e) {
        return e instanceof FilterSyntaxError ? e.message : 'other';
      }
      return 'no error';
    };
    expect(at('type = Bug AND status =')).toBe('Line 1, column 24: expected a value.');
    expect(at('type = Bug AND')).toBe('Line 1, column 15: expected a field after AND.');
    expect(at('colour = red')).toBe("Line 1, column 1: Field 'colour' doesn't exist.");
    expect(at('type = Bug\nAND status ~ x')).toBe("Line 2, column 12: The operator ~ can't be used with status.");
    expect(at('type = Bug status = x')).toBe('Line 1, column 12: expected AND, OR or ORDER BY.');
    expect(at('type = Bug ORDER BY colour')).toBe("Line 1, column 21: Field 'colour' doesn't exist.");
    expect(at('')).toBe('no error');
    expect(at('type = "Bug')).toMatch(/quote is never closed/);
    expect(at('type = Bug OR status = Done')).toBe('no error');
  });
});

describe('boards (BE-6)', () => {
  let h: H;
  let admin: Person;

  beforeAll(async () => {
    h = await createHarness();
    admin = await h.person('admin');
  });
  afterAll(() => h.app.close());

  let counter = 0;
  async function space() {
    const key = h.spaceKey();
    await admin.agent.post('/api/v1/spaces').send({ template: 'kanban', name: key, key }).expect(201);
    await h.legacyAdministrator(admin.agent, key);
    const types = (await admin.agent.get(`/api/v1/spaces/${key}/work-types`)).body.items as { id: number; name: string }[];
    const roles = (await admin.agent.get(`/api/v1/spaces/${key}/roles`)).body.items as { id: number; name: string }[];
    const join = async (role: string): Promise<Person> => {
      const p = await h.person();
      await admin.agent.post(`/api/v1/spaces/${key}/members`).send({ userIds: [p.id], roleId: roles.find((r) => r.name === role)!.id }).expect(204);
      return p;
    };
    const member = await join('Member');
    const boss = await join('Administrator');
    const info = (await admin.agent.get(`/api/v1/spaces/${key}`)).body;
    const boardId = info.boards[0].id as number;
    const create = async (name = 'Task', extra: Record<string, unknown> = {}) =>
      (await member.agent.post(`/api/v1/spaces/${key}/work-items`).send({ workTypeId: types.find((t) => t.name === name)!.id, summary: `${name} ${++counter}`, ...extra }).expect(201)).body;
    const move = async (itemKey: string, toStatus: string) => {
      const list = (await member.agent.get(`/api/v1/work-items/${itemKey}/transitions`)).body.items as { transitionId: number; toStatusName: string }[];
      await member.agent.post(`/api/v1/work-items/${itemKey}/transitions`).send({ transitionId: list.find((t) => t.toStatusName === toStatus)!.transitionId }).expect(200);
    };
    const data = async (id = boardId, who: Person = member) => (await who.agent.get(`/api/v1/boards/${id}/data`).expect(200)).body as { columns: Column[]; hiddenStatusItemCount: number; canEdit: boolean };
    return { key, boardId, member, boss, join, create, move, data, types };
  }

  describe('create, edit, delete (P-37, P-47)', () => {
    it('creates boards with the default columns, a filter, and a unique name', async () => {
      const s = await space();
      const board = (await s.boss.agent.post(`/api/v1/spaces/${s.key}/boards`).send({ type: 'kanban', name: 'Bugs', filterQuery: 'type = Bug' }).expect(201)).body;
      expect(board).toMatchObject({ name: 'Bugs', type: 'kanban', filterQuery: 'type = Bug', columnMode: 'simplified', kanbanBacklog: false, doneHideDays: 14, canAdminister: true });
      expect(board.columns.map((c: { name: string; statuses: { name: string }[]; isLast: boolean }) => [c.name, c.statuses.map((x) => x.name), c.isLast])).toEqual([
        ['To Do', ['To Do'], false],
        ['In Progress', ['In Progress'], false],
        ['Done', ['Done'], true],
      ]);
      expect(board.hiddenStatuses).toEqual([]);
      const all = (await s.boss.agent.post(`/api/v1/spaces/${s.key}/boards`).send({ type: 'kanban', name: 'Everything' }).expect(201)).body;
      expect(all.filterQuery).toBe(`space = ${s.key} ORDER BY Rank ASC`);
      expect((await s.boss.agent.post(`/api/v1/spaces/${s.key}/boards`).send({ type: 'kanban', name: 'bugs' }).expect(409)).body.code).toBe('BOARD_NAME_TAKEN');
      const bad = await s.boss.agent.post(`/api/v1/spaces/${s.key}/boards`).send({ type: 'kanban', name: 'X', filterQuery: 'type = Bug AND status =' }).expect(400);
      expect(bad.body).toMatchObject({ code: 'INVALID_FILTER', fieldErrors: [{ field: 'filterQuery', message: 'Line 1, column 24: expected a value.' }] });
      await s.boss.agent.post(`/api/v1/spaces/${s.key}/boards`).send({ type: 'kanban', name: 'Other', filterQuery: 'space = ZZZ' }).expect(400);
      await s.member.agent.post(`/api/v1/spaces/${s.key}/boards`).send({ type: 'kanban', name: 'Nope' }).expect(403);
      await s.boss.agent.post(`/api/v1/spaces/${s.key}/boards`).send({ type: 'kanban', name: 'x'.repeat(61) }).expect(400);
      expect((await s.member.agent.get(`/api/v1/spaces/${s.key}`)).body.boards.map((b: { name: string }) => b.name)).toEqual([`${s.key} board`, 'Bugs', 'Everything']);
      expect((await s.member.agent.get(`/api/v1/boards/${board.id}`).expect(200)).body.canAdminister).toBe(false);
    });

    it('shows different items on two boards of one space (SP-04)', async () => {
      const s = await space();
      const bug = await s.create('Bug');
      const task = await s.create('Task');
      const board = (await s.boss.agent.post(`/api/v1/spaces/${s.key}/boards`).send({ type: 'kanban', name: 'Bugs', filterQuery: 'type = Bug' }).expect(201)).body;
      const onBugs = (await s.data(board.id)).columns.flatMap((c) => c.cards.map((x) => x.key));
      const onMain = (await s.data()).columns.flatMap((c) => c.cards.map((x) => x.key));
      expect(onBugs).toEqual([bug.key]);
      expect(onMain.sort()).toEqual([bug.key, task.key].sort());
    });

    it('edits settings, and refuses a name clash, a bad filter and out-of-range days', async () => {
      const s = await space();
      const updated = (await s.boss.agent.patch(`/api/v1/boards/${s.boardId}`).send({ name: 'Main', doneHideDays: 30, filterQuery: 'labels = a AND assignee IS EMPTY' }).expect(200)).body;
      expect(updated).toMatchObject({ name: 'Main', doneHideDays: 30, filterQuery: 'labels = a AND assignee IS EMPTY' });
      await s.boss.agent.patch(`/api/v1/boards/${s.boardId}`).send({ doneHideDays: 0 }).expect(400);
      await s.boss.agent.patch(`/api/v1/boards/${s.boardId}`).send({ doneHideDays: 366 }).expect(400);
      await s.boss.agent.patch(`/api/v1/boards/${s.boardId}`).send({ filterQuery: 'nonsense' }).expect(400);
      await s.member.agent.patch(`/api/v1/boards/${s.boardId}`).send({ name: 'X' }).expect(403);
      await s.boss.agent.post(`/api/v1/spaces/${s.key}/boards`).send({ type: 'kanban', name: 'Second' }).expect(201);
      expect((await s.boss.agent.patch(`/api/v1/boards/${s.boardId}`).send({ name: 'second' }).expect(409)).body.code).toBe('BOARD_NAME_TAKEN');
      await s.boss.agent.patch(`/api/v1/boards/${s.boardId}`).send({ filterQuery: null }).expect(200);
      expect((await s.boss.agent.get(`/api/v1/boards/${s.boardId}`)).body.filterQuery).toBe(`space = ${s.key} ORDER BY Rank ASC`);
    });

    it('soft-deletes a board, keeps the items and the name free, and never the last board', async () => {
      const s = await space();
      const item = await s.create('Task');
      await s.boss.agent.delete(`/api/v1/boards/${s.boardId}`).expect(409).then((r) => expect(r.body.code).toBe('LAST_BOARD'));
      const second = (await s.boss.agent.post(`/api/v1/spaces/${s.key}/boards`).send({ type: 'kanban', name: 'Second' }).expect(201)).body;
      await s.member.agent.put(`/api/v1/me/stars/board/${second.id}`).expect(204);
      await s.member.agent.delete(`/api/v1/boards/${second.id}`).expect(403);
      await s.boss.agent.delete(`/api/v1/boards/${second.id}`).expect(204);
      await s.member.agent.get(`/api/v1/boards/${second.id}`).expect(404);
      await s.member.agent.get(`/api/v1/boards/${second.id}/data`).expect(404);
      expect((await s.member.agent.get('/api/v1/me/stars')).body.items).toEqual([]);
      expect((await s.member.agent.get(`/api/v1/spaces/${s.key}`)).body.boards).toHaveLength(1);
      expect((await s.member.agent.get(`/api/v1/work-items/${item.key}`).expect(200)).body.key).toBe(item.key);
      await s.boss.agent.post(`/api/v1/spaces/${s.key}/boards`).send({ type: 'kanban', name: 'Second' }).expect(201);
      const row = await h.db.selectFrom('boards').select('deleted_at').where('id', '=', second.id).executeTakeFirstOrThrow();
      expect(row.deleted_at).not.toBeNull();
    });

    it('refuses to delete a board with an active sprint', async () => {
      const s = await space();
      const second = (await s.boss.agent.post(`/api/v1/spaces/${s.key}/boards`).send({ type: 'kanban', name: 'Second' }).expect(201)).body;
      await h.db.insertInto('sprints').values({ board_id: second.id, name: 'S1', state: 'active' }).execute();
      expect((await s.boss.agent.delete(`/api/v1/boards/${second.id}`).expect(409)).body.code).toBe('BOARD_HAS_ACTIVE_SPRINT');
    });
  });

  describe('board data (WF-07, WF-10, KB-03)', () => {
    it('puts cards in their columns in rank order and counts them', async () => {
      const s = await space();
      const a = await s.create('Task');
      const b = await s.create('Bug', { labels: ['x'] });
      const c = await s.create('Story');
      await s.move(b.key, 'In Progress');
      await s.move(c.key, 'Done');
      const data = await s.data();
      expect(data.columns.map((x) => [x.name, x.count, x.cards.map((k) => k.key), x.isLast])).toEqual([
        ['To Do', 1, [a.key], false],
        ['In Progress', 1, [b.key], false],
        ['Done', 1, [c.key], true],
      ]);
      expect(data.canEdit).toBe(true);
      expect(data.columns[1].cards[0]).toMatchObject({ labels: ['x'], workType: { name: 'Bug' }, priority: { name: 'Medium' }, assignee: null, flagged: false });
      const viewer = await s.join('Viewer');
      expect((await s.data(s.boardId, viewer)).canEdit).toBe(false);
      await (await h.person()).agent.get(`/api/v1/boards/${s.boardId}/data`).expect(404);
    });

    it('shows epic and parent on cards, and leaves out archived items', async () => {
      const s = await space();
      const epic = await s.create('Epic');
      const story = await s.create('Story', { parentKey: epic.key });
      const sub = await s.create('Sub-task', { parentKey: story.key });
      const gone = await s.create('Task');
      await s.boss.agent.post(`/api/v1/work-items/${gone.key}/archive`).expect(200);
      const cards = (await s.data()).columns.flatMap((c) => c.cards) as unknown as { key: string; epic: { key: string } | null; parentKey: string | null }[];
      expect(cards.find((x) => x.key === story.key)).toMatchObject({ epic: { key: epic.key }, parentKey: epic.key });
      expect(cards.find((x) => x.key === sub.key)).toMatchObject({ epic: { key: epic.key }, parentKey: story.key });
      expect(cards.some((x) => x.key === gone.key)).toBe(false);
    });

    it('lets an admin save columns and WIP limits, and keeps a breach a number, never a block (WF-10)', async () => {
      const s = await space();
      const board = (await s.boss.agent.get(`/api/v1/boards/${s.boardId}`)).body;
      const [todo, doing, done] = board.columns as { id: number; name: string; statuses: { id: number }[] }[];
      const layout = (maxDoing: number | null) => [
        { id: todo.id, name: 'To Do', statusIds: todo.statuses.map((x) => x.id) },
        { id: doing.id, name: 'Doing', statusIds: doing.statuses.map((x) => x.id), minItems: 1, maxItems: maxDoing },
        { id: done.id, name: 'Done', statusIds: done.statuses.map((x) => x.id) },
      ];
      const saved = (await s.boss.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: layout(1) }).expect(200)).body;
      expect(saved.columns[1]).toMatchObject({ name: 'Doing', minItems: 1, maxItems: 1 });
      const a = await s.create('Task');
      const b = await s.create('Task');
      await s.move(a.key, 'In Progress');
      await s.move(b.key, 'In Progress');
      const col = (await s.data()).columns[1];
      expect(col).toMatchObject({ name: 'Doing', count: 2, maxItems: 1 });
      await s.boss.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: layout(0).map((c, i) => (i === 1 ? { ...c, minItems: 3, maxItems: 1 } : c)) }).expect(400);
      await s.member.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: layout(1) }).expect(403);
      await s.boss.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: [] }).expect(400);
    });

    it('hides unmapped statuses and counts their items for administrators (WF-07)', async () => {
      const s = await space();
      const a = await s.create('Task');
      const b = await s.create('Task');
      await s.move(b.key, 'In Progress');
      const board = (await s.boss.agent.get(`/api/v1/boards/${s.boardId}`)).body;
      const cols = board.columns as { id: number; name: string; statuses: { id: number }[] }[];
      await s.boss.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: [cols[0], cols[2]].map((c) => ({ id: c.id, name: c.name, statusIds: c.statuses.map((x) => x.id) })) }).expect(200);
      const after = (await s.boss.agent.get(`/api/v1/boards/${s.boardId}`)).body;
      expect(after.hiddenStatuses).toMatchObject([{ name: 'In Progress', itemCount: 1 }]);
      const seen = await s.data(s.boardId, s.boss);
      expect(seen.columns.flatMap((c) => c.cards.map((x) => x.key))).toEqual([a.key]);
      expect(seen.hiddenStatusItemCount).toBe(1);
      expect((await s.data()).hiddenStatusItemCount).toBe(0);
    });

    it('allows several statuses in a column only in advanced mode, and detects a concurrent publish', async () => {
      const s = await space();
      const board = (await s.boss.agent.get(`/api/v1/boards/${s.boardId}`)).body;
      const [todo, doing, done] = board.columns as { id: number; name: string; statuses: { id: number }[] }[];
      const merged = [
        { id: todo.id, name: 'Open', statusIds: [...todo.statuses, ...doing.statuses].map((x) => x.id) },
        { id: done.id, name: 'Done', statusIds: done.statuses.map((x) => x.id) },
      ];
      await s.boss.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: merged }).expect(400);
      await s.boss.agent.patch(`/api/v1/boards/${s.boardId}`).send({ columnMode: 'advanced' }).expect(200);
      const current = (await s.boss.agent.get(`/api/v1/boards/${s.boardId}`)).body.updatedAt;
      const saved = (await s.boss.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: merged, expectedUpdatedAt: current }).expect(200)).body;
      expect(saved.columns).toHaveLength(2);
      const stale = (await s.boss.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: merged, expectedUpdatedAt: board.updatedAt }).expect(409)).body;
      expect(stale.code).toBe('BOARD_CHANGED');
      const res = await s.boss.agent.patch(`/api/v1/boards/${s.boardId}`).send({ columnMode: 'simplified' }).expect(409);
      expect(res.body.code).toBe('COLUMN_HOLDS_SEVERAL_STATUSES');
      const a = await s.create('Task');
      await s.move(a.key, 'In Progress');
      expect((await s.data()).columns[0].cards.map((c) => [c.key, c.status.name])).toEqual([[a.key, 'In Progress']]);
      // A status that is not in this space's workflows, or in two columns, is refused.
      await s.boss.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: [{ name: 'A', statusIds: [999999] }] }).expect(400);
      await s.boss.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: [{ name: 'A', statusIds: [saved.columns[0].statuses[0].id] }, { name: 'B', statusIds: [saved.columns[0].statuses[0].id] }] }).expect(400);
    });
  });

  describe('sub-filter and release (KB-06, P-20, P-46)', () => {
    it('hides final items resolved more than N days ago, counted from resolved time', async () => {
      const s = await space();
      const old = await s.create('Task');
      const fresh = await s.create('Task');
      await s.move(old.key, 'Done');
      await s.move(fresh.key, 'Done');
      await h.db.updateTable('work_items').set({ resolved_at: new Date(Date.now() - 20 * 86_400_000) }).where('key', '=', old.key).execute();
      expect((await s.data()).columns[2].cards.map((c) => c.key)).toEqual([fresh.key]);
      await s.boss.agent.patch(`/api/v1/boards/${s.boardId}`).send({ doneHideDays: 30 }).expect(200);
      expect((await s.data()).columns[2].cards.map((c) => c.key).sort()).toEqual([old.key, fresh.key].sort());
      // Still reachable on the item.
      expect((await s.member.agent.get(`/api/v1/work-items/${old.key}`).expect(200)).body.resolution).not.toBeNull();
    });

    it('releases the last column to a new version only for administrators of the space', async () => {
      const s = await space();
      const a = await s.create('Task');
      const b = await s.create('Task');
      const open = await s.create('Task');
      await s.move(a.key, 'Done');
      await s.move(b.key, 'Done');
      await s.member.agent.get(`/api/v1/boards/${s.boardId}/release-preview`).expect(403);
      await s.member.agent.post(`/api/v1/boards/${s.boardId}/release`).send({ name: '1.0' }).expect(403);
      const preview = (await s.boss.agent.get(`/api/v1/boards/${s.boardId}/release-preview`).expect(200)).body;
      expect(preview).toMatchObject({ columnName: 'Done', count: 2 });
      expect(preview.items.map((i: { key: string }) => i.key)).toEqual([a.key, b.key]);

      await s.boss.agent.post(`/api/v1/boards/${s.boardId}/release`).send({}).expect(400);
      const result = (await s.boss.agent.post(`/api/v1/boards/${s.boardId}/release`).send({ name: '1.0', releaseDate: '2026-11-02' }).expect(200)).body;
      expect(result).toMatchObject({ versionName: '1.0', released: 2 });
      const item = (await s.member.agent.get(`/api/v1/work-items/${a.key}`)).body;
      expect(item.fixVersions).toEqual([{ id: result.versionId, name: '1.0' }]);
      const version = (await s.boss.agent.get(`/api/v1/spaces/${s.key}/versions`)).body.items.find((v: { id: number }) => v.id === result.versionId);
      expect(version).toMatchObject({ status: 'released', releaseDate: '2026-11-02' });
      const data = await s.data();
      expect(data.columns[2].cards).toEqual([]);
      expect(data.columns[0].cards.map((c) => c.key)).toEqual([open.key]);
      const log = (await s.member.agent.get(`/api/v1/work-items/${a.key}/history`).query({ order: 'asc' })).body.items as { field: string; newValue: string }[];
      expect(log.find((e) => e.field === 'fix_versions')?.newValue).toBe('1.0');

      expect((await s.boss.agent.post(`/api/v1/boards/${s.boardId}/release`).send({ name: '2.0' }).expect(409)).body.code).toBe('NOTHING_TO_RELEASE');
      const c = await s.create('Task');
      await s.move(c.key, 'Done');
      expect((await s.boss.agent.post(`/api/v1/boards/${s.boardId}/release`).send({ name: '1.0' }).expect(409)).body.code).toBe('NAME_TAKEN');
      expect((await s.boss.agent.post(`/api/v1/boards/${s.boardId}/release`).send({ versionId: result.versionId }).expect(400)).body.code).toBe('VALIDATION_FAILED');
      const planned = (await s.boss.agent.post(`/api/v1/spaces/${s.key}/versions`).send({ name: '3.0' }).expect(201)).body;
      expect((await s.boss.agent.post(`/api/v1/boards/${s.boardId}/release`).send({ versionId: planned.id }).expect(200)).body.released).toBe(1);
    });

    it('releases whatever sits in the last column, final or not (KB-06)', async () => {
      const s = await space();
      const board = (await s.boss.agent.get(`/api/v1/boards/${s.boardId}`)).body;
      const [todo, doing] = board.columns as { id: number; name: string; statuses: { id: number }[] }[];
      // The In Progress status becomes the last column: not final, yet its items are released.
      await s.boss.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: [todo, doing].map((c) => ({ id: c.id, name: c.name, statusIds: c.statuses.map((x) => x.id) })) }).expect(200);
      const a = await s.create('Task');
      await s.move(a.key, 'In Progress');
      expect((await s.boss.agent.post(`/api/v1/boards/${s.boardId}/release`).send({ name: 'R1' }).expect(200)).body.released).toBe(1);
      expect((await s.member.agent.get(`/api/v1/work-items/${a.key}`)).body.resolution).toBeNull();
    });
  });

  describe('Kanban backlog (KB-04) and ranking', () => {
    it('moves the first column off the board and ranks its items', async () => {
      const s = await space();
      const [a, b, c] = [await s.create('Task'), await s.create('Task'), await s.create('Task')];
      const inProgress = await s.create('Task');
      await s.move(inProgress.key, 'In Progress');
      await s.member.agent.get(`/api/v1/boards/${s.boardId}/backlog`).expect(409);
      await s.boss.agent.patch(`/api/v1/boards/${s.boardId}`).send({ kanbanBacklog: true }).expect(200);

      const board = await s.data();
      expect(board.columns.map((x) => x.name)).toEqual(['In Progress', 'Done']);
      const backlog = (await s.member.agent.get(`/api/v1/boards/${s.boardId}/backlog`).expect(200)).body;
      expect(backlog).toMatchObject({ backlogColumnName: 'To Do', backlogCount: 3, boardColumnName: 'In Progress', boardItemCount: 1, canEdit: true });
      expect(backlog.items.map((i: { key: string }) => i.key)).toEqual([a.key, b.key, c.key]);
      expect(backlog.boardItems.map((i: { key: string }) => i.key)).toEqual([inProgress.key]);
      expect(typeof backlog.moveToStatusId).toBe('number');

      // Drag c to the top, then between a and b.
      await s.member.agent.post(`/api/v1/work-items/${c.key}/rank`).send({}).expect(200);
      await s.member.agent.post(`/api/v1/work-items/${b.key}/rank`).send({ afterKey: c.key, beforeKey: a.key }).expect(200);
      const reordered = (await s.member.agent.get(`/api/v1/boards/${s.boardId}/backlog`)).body.items.map((i: { key: string }) => i.key);
      expect(reordered).toEqual([c.key, b.key, a.key]);
      const page = (await s.member.agent.get(`/api/v1/boards/${s.boardId}/backlog`).query({ limit: 2 })).body;
      expect(page.items).toHaveLength(2);
      expect((await s.member.agent.get(`/api/v1/boards/${s.boardId}/backlog`).query({ limit: 2, cursor: page.nextCursor })).body.items.map((i: { key: string }) => i.key)).toEqual([a.key]);

      await s.boss.agent.patch(`/api/v1/boards/${s.boardId}`).send({ kanbanBacklog: false }).expect(200);
      expect((await s.data()).columns[0].cards.map((x) => x.key).sort()).toEqual([a.key, b.key, c.key].sort());
    });

    it('needs at least two columns for the backlog', async () => {
      const s = await space();
      const board = (await s.boss.agent.get(`/api/v1/boards/${s.boardId}`)).body;
      await s.boss.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: [{ id: board.columns[0].id, name: 'One', statusIds: [board.columns[0].statuses[0].id] }] }).expect(200);
      expect((await s.boss.agent.patch(`/api/v1/boards/${s.boardId}`).send({ kanbanBacklog: true }).expect(409)).body.code).toBe('BACKLOG_NEEDS_TWO_COLUMNS');
    });

    it('ranks with Edit rights only, rejects strangers, and survives ties', async () => {
      const s = await space();
      const viewer = await s.join('Viewer');
      const items = [];
      for (let i = 0; i < 4; i++) items.push(await s.create('Task'));
      const other = await space();
      const foreign = await other.create('Task');
      await viewer.agent.post(`/api/v1/work-items/${items[0].key}/rank`).send({}).expect(403);
      await s.member.agent.post(`/api/v1/work-items/${items[0].key}/rank`).send({ afterKey: foreign.key }).expect(400);
      await s.member.agent.post(`/api/v1/work-items/${items[0].key}/rank`).send({ afterKey: items[0].key }).expect(400);
      // Force equal ranks, which no string can separate.
      await h.db.updateTable('work_items').set({ rank: 'm' }).where('key', 'in', [items[1].key, items[2].key]).execute();
      await s.member.agent.post(`/api/v1/work-items/${items[0].key}/rank`).send({ afterKey: items[1].key }).expect(200);
      const order = (await s.data()).columns[0].cards.map((c) => c.key);
      expect(order.indexOf(items[0].key)).toBeGreaterThan(order.indexOf(items[1].key));
      for (const [x, y] of [[items[3].key, items[2].key]]) {
        await s.member.agent.post(`/api/v1/work-items/${x}/rank`).send({ beforeKey: y }).expect(200);
      }
      const after = (await s.data()).columns[0].cards.map((c) => c.key);
      expect(after.indexOf(items[3].key)).toBe(after.indexOf(items[2].key) - 1);
    });
  });

  describe('live updates (N-LIVE)', () => {
    it('announces item and board writes to the space within a second', async () => {
      const s = await space();
      const spaceId = (await h.db.selectFrom('spaces').select('id').where('key', '=', s.key).executeTakeFirstOrThrow()).id;
      const live = h.app.get(LiveEvents);
      const item = await s.create('Task');
      const next = firstValueFrom(live.changesIn(spaceId, 100).pipe(take(1), timeout(3000)));
      await s.member.agent.patch(`/api/v1/work-items/${item.key}`).send({ summary: 'Changed' }).expect(200);
      expect((await next).itemKeys).toContain(item.key);

      const boardNext = firstValueFrom(live.changesIn(spaceId, 100).pipe(take(1), timeout(3000)));
      await s.boss.agent.patch(`/api/v1/boards/${s.boardId}`).send({ doneHideDays: 20 }).expect(200);
      expect((await boardNext).boardIds).toContain(s.boardId);

      // A failed write says nothing, and another space's changes are not heard here.
      const other = await space();
      const quiet = firstValueFrom(live.changesIn(spaceId, 200).pipe(take(1), timeout(800))).then(() => 'heard', () => 'quiet');
      await other.create('Task');
      await s.member.agent.patch(`/api/v1/work-items/${item.key}`).send({ summary: '' }).expect(400);
      expect(await quiet).toBe('quiet');
    });

    it('serves the stream only to people who can see the space', async () => {
      const s = await space();
      const outsider = await h.person();
      await outsider.agent.get(`/api/v1/spaces/${s.key}/events`).expect(404);
      await h.http().get(`/api/v1/spaces/${s.key}/events`).expect(401);
    });

    it('streams a changed event over a real connection', async () => {
      const s = await space();
      await h.app.listen(0, '127.0.0.1');
      const base = await h.app.getUrl();
      const member = await h.db.selectFrom('users').select('username').where('id', '=', s.member.id).executeTakeFirstOrThrow();
      const signIn = await fetch(`${base}/api/v1/auth/sign-in`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: member.username, password: 'harness-password-1' }) });
      const cookie = signIn.headers.get('set-cookie')!.split(';')[0];
      const abort = new AbortController();
      const res = await fetch(`${base}/api/v1/spaces/${s.key}/events`, { headers: { cookie }, signal: abort.signal });
      expect(res.headers.get('content-type')).toContain('text/event-stream');
      const item = await s.create('Task');
      const reader = res.body!.getReader();
      let text = '';
      const deadline = Date.now() + 4000;
      while (!text.includes('event: changed') && Date.now() < deadline) text += new TextDecoder().decode((await reader.read()).value);
      abort.abort();
      expect(text).toContain('event: changed');
      expect(text).toContain(item.key);
    });
  });
});
