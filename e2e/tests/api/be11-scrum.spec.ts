// BE-11: Scrum template, sprints, backlog, Start and Complete rules (SC-01 to SC-09, SC-15 to SC-17; P-09, P-19, P-49 to P-52, A-06, A-11, A-12).
// Contract 0.7.0.
import { expect, test } from '@playwright/test';
import { admin, disposeAll, expectError } from '../../support/api';
import { boardSpace, moveItem, person } from '../../support/spaces';

test.afterAll(disposeAll);

async function scrum() {
  const s = await boardSpace('scrum');
  const sprint = async (name?: string) => {
    const r = await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprints`, { data: name ? { name } : {} });
    expect(r.status(), await r.text()).toBe(201);
    return r.json();
  };
  const put = (keys: string[], sprintId: number | null, extra: Record<string, unknown> = {}, who = s.boss, board = s.boardId) =>
    who.ctx.post(`/api/v1/boards/${board}/sprint-items`, { data: { keys, sprintId, ...extra } });
  const start = (id: number, extra: Record<string, unknown> = {}) =>
    s.boss.ctx.post(`/api/v1/sprints/${id}/start`, { data: { startDate: '2026-11-02', endDate: '2026-11-06', ...extra } });
  const planning = async (who = s.dev, board = s.boardId) => (await (await who.ctx.get(`/api/v1/boards/${board}/planning`)).json()) as any;
  const complete = (id: number, body: Record<string, unknown> = {}) => s.boss.ctx.post(`/api/v1/sprints/${id}/complete`, { data: body });
  const keys = (rows: any[]) => rows.map((r) => r.key);
  return { ...s, sprint, put, start, planning, complete, keys, move: (k: string, st: string) => moveItem(s.dev.ctx, k, st) };
}

test.describe('SC-01, SC-06, P-52, A-11 the Scrum template and sprint creation', () => {
  test('a Scrum space starts with a Scrum board; the estimation statistic is original estimate (P-52); a Kanban board has no planning @SP-01 @P-52', async () => {
    const s = await scrum();
    const p = await s.planning();
    expect([p.boardId, p.estimationStatistic, p.parallelSprints, p.canManage, p.sprints]).toEqual([s.boardId, 'original_estimate', true, false, []]);
    expect((await (await s.boss.ctx.get(`/api/v1/boards/${s.boardId}`)).json()).type).toBe('scrum');
    expect((await s.planning(s.boss)).canManage).toBe(true);
    const k = await boardSpace('kanban');
    await expectError(await k.dev.ctx.get(`/api/v1/boards/${k.boardId}/planning`), 409, 'NOT_A_SCRUM_BOARD');
    await expectError(await k.boss.ctx.post(`/api/v1/boards/${k.boardId}/sprints`, { data: {} }), 409);
  });

  test('sprints are named "KEY Sprint n", one above the highest used; Manage sprints only @SC-06 @A-11', async () => {
    const s = await scrum();
    expect((await s.sprint()).name).toBe(`${s.key} Sprint 1`);
    expect((await s.sprint()).name).toBe(`${s.key} Sprint 2`);
    expect((await s.sprint('Hardening')).name).toBe('Hardening');
    expect((await s.sprint(`${s.key} Sprint 7`)).name).toBe(`${s.key} Sprint 7`);
    expect((await s.sprint()).name).toBe(`${s.key} Sprint 8`);
    await expectError(await s.dev.ctx.post(`/api/v1/boards/${s.boardId}/sprints`, { data: {} }), 403);
    expect(await (await s.dev.ctx.get(`/api/v1/boards/${s.boardId}/sprints`)).json()).toBeTruthy();
  });

  test('a Scrum board can be added next to a Kanban board in one space (P-03) @P-03 @SP-04', async () => {
    const s = await boardSpace('kanban');
    const r = await s.boss.ctx.post(`/api/v1/spaces/${s.key}/boards`, { data: { type: 'scrum', name: 'Planning' } });
    expect(r.status(), await r.text()).toBe(201);
    const types = ((await (await s.dev.ctx.get(`/api/v1/spaces/${s.key}`)).json()).boards as any[]).map((b) => b.type).sort();
    expect(types).toEqual(['kanban', 'scrum']);
  });
});

test.describe('SC-02, SC-03, SC-05 planning, edit, order and delete (A-06, P-50)', () => {
  test('edit a future sprint, reorder top and bottom, delete returns its items to the backlog, with history @SC-03', async () => {
    const s = await scrum();
    const [a, b, c] = [await s.sprint(), await s.sprint(), await s.sprint()];
    const item = await s.create('Task');
    expect((await s.put([item.key], a.id)).status()).toBe(200);
    expect((await (await s.dev.ctx.get(`/api/v1/work-items/${item.key}`)).json()).sprint).toMatchObject({ id: a.id, state: 'future' });
    const edited = await (await s.boss.ctx.patch(`/api/v1/sprints/${a.id}`, { data: { name: 'Alpha', goal: 'Ship it', startDate: '2026-11-02', endDate: '2026-11-09' } })).json();
    expect([edited.name, edited.goal, edited.itemCount, edited.canEdit]).toEqual(['Alpha', 'Ship it', 1, true]);
    expect((await s.boss.ctx.patch(`/api/v1/sprints/${a.id}`, { data: { endDate: '2026-11-02' } })).status()).toBe(400);
    expect((await s.boss.ctx.patch(`/api/v1/sprints/${a.id}`, { data: { name: '' } })).status()).toBe(400);
    await expectError(await s.dev.ctx.patch(`/api/v1/sprints/${a.id}`, { data: { name: 'X' } }), 403);
    await s.boss.ctx.post(`/api/v1/sprints/${c.id}/position`, { data: { placement: 'top' } });
    expect((await s.planning()).sprints.map((x: any) => x.id)).toEqual([c.id, a.id, b.id]);
    await s.boss.ctx.post(`/api/v1/sprints/${c.id}/position`, { data: { placement: 'bottom' } });
    expect((await s.planning()).sprints.map((x: any) => x.id)).toEqual([a.id, b.id, c.id]);
    expect((await s.boss.ctx.delete(`/api/v1/sprints/${a.id}`)).status()).toBe(204);
    expect((await s.dev.ctx.get(`/api/v1/sprints/${a.id}`)).status()).toBe(404);
    expect((await (await s.dev.ctx.get(`/api/v1/work-items/${item.key}`)).json()).sprint).toBeNull();
    expect(s.keys((await s.planning()).backlog.rows)).toEqual([item.key]);
    const log = ((await (await s.dev.ctx.get(`/api/v1/work-items/${item.key}/history`, { params: { order: 'asc' } })).json()).items as any[]).filter((e) => e.field === 'sprint');
    expect(log.map((e) => [e.oldValue, e.newValue])).toEqual([[null, a.name], ['Alpha', null]]);
  });

  test('only Manage sprints holders move items between sprints and the backlog; sub-tasks, epics, archived items and bad targets refused @SC-05 @P-50 @A-06', async () => {
    const s = await scrum();
    const sp = await s.sprint();
    const epic = await s.create('Epic');
    const story = await s.create('Story');
    const sub = await s.create('Sub-task', { parentKey: story.key });
    const gone = await s.create('Task');
    await s.boss.ctx.post(`/api/v1/work-items/${gone.key}/archive`);
    expect((await s.put([story.key], sp.id, {}, s.dev)).status()).toBe(403);
    expect((await (await s.put([sub.key], sp.id)).json()).code).toBe('MOVE_PARENT_INSTEAD');
    expect((await (await s.put([epic.key], sp.id)).json()).code).toBe('EPIC_NOT_PLANNABLE');
    expect((await (await s.put([gone.key], sp.id)).json()).code).toBe('ITEM_ARCHIVED');
    expect((await s.put([story.key], 999999)).status()).toBe(400);
    expect((await s.put([], sp.id)).status()).toBe(400);
    const other = await scrum();
    const foreign = await other.create('Task');
    expect((await s.put([foreign.key], sp.id)).status()).toBe(400);
    expect(await (await s.put([story.key], sp.id)).json()).toEqual({ moved: 1 });
    expect(await (await s.put([story.key], sp.id)).json()).toEqual({ moved: 0 });
    const sp2 = await s.sprint();
    expect(await (await s.put([story.key], sp2.id)).json()).toEqual({ moved: 1 });
    const p = await s.planning();
    expect(p.sprints.find((x: any) => x.id === sp.id).rows).toEqual([]);
    const row = p.sprints.find((x: any) => x.id === sp2.id).rows[0];
    expect([row.key, row.subtaskCount, row.subtasks.map((x: any) => x.key)]).toEqual([story.key, 1, [sub.key]]);
    expect(s.keys(p.sprints.flatMap((x: any) => x.rows)).concat(s.keys(p.backlog.rows))).not.toContain(epic.key);
    expect(await (await s.put([story.key], null)).json()).toEqual({ moved: 1 });
    expect(s.keys((await s.planning()).backlog.rows)).toContain(story.key);
    // Reordering inside a list needs only edit rights.
    expect((await s.dev.ctx.post(`/api/v1/work-items/${story.key}/rank`, { data: {} })).status()).toBe(200);
  });

  test('moved items land at the top or bottom of the target list; the backlog pages @SC-05', async () => {
    const s = await scrum();
    const sp = await s.sprint();
    const [a, b, c] = [await s.create('Task'), await s.create('Task'), await s.create('Task')];
    await s.put([a.key, b.key], sp.id);
    await s.put([c.key], sp.id, { placement: 'top' });
    expect(s.keys((await s.planning()).sprints[0].rows)).toEqual([c.key, a.key, b.key]);
    const items = [] as any[];
    for (let i = 0; i < 4; i++) items.push(await s.create('Task'));
    const page = await (await s.dev.ctx.get(`/api/v1/boards/${s.boardId}/planning/backlog`, { params: { limit: 2 } })).json();
    expect(page.rows).toHaveLength(2);
    expect(page.nextCursor).toBeTruthy();
  });

  test('preset end dates end on the last working day of the n-th week (P-49) @SC-08 @P-49', async () => {
    const s = await scrum();
    const end = async (start: string, weeks: number) =>
      (await (await s.dev.ctx.get(`/api/v1/boards/${s.boardId}/sprint-end`, { params: { start, weeks } })).json()).endDate;
    expect(await end('2026-10-26', 1)).toBe('2026-10-30');
    expect(await end('2026-10-26', 2)).toBe('2026-11-06');
    expect(await end('2026-10-28', 1)).toBe('2026-11-03');
  });
});

test.describe('SC-08, SC-09 start and parallel sprints (A-12)', () => {
  test('start needs dates and Manage sprints; start date locks afterwards, end date stays editable, an active sprint cannot be deleted @SC-08', async () => {
    const s = await scrum();
    const sp = await s.sprint();
    await expectError(await s.dev.ctx.post(`/api/v1/sprints/${sp.id}/start`, { data: { startDate: '2026-11-02', endDate: '2026-11-06' } }), 403);
    expect((await s.start(sp.id, { endDate: '2026-11-02' })).status(), 'end before start').toBe(400);
    expect((await s.boss.ctx.post(`/api/v1/sprints/${sp.id}/start`, { data: { startDate: '2026-11-02' } })).status()).toBe(400);
    const started = await (await s.start(sp.id, { name: 'Go', goal: 'Win' })).json();
    expect([started.state, started.name, started.goal, started.startDate, started.endDate]).toEqual(['active', 'Go', 'Win', '2026-11-02', '2026-11-06']);
    expect((await (await s.start(sp.id)).json()).code).toBe('SPRINT_STATE');
    expect((await s.boss.ctx.patch(`/api/v1/sprints/${sp.id}`, { data: { startDate: '2026-11-03' } })).status()).toBe(400);
    expect((await (await s.boss.ctx.patch(`/api/v1/sprints/${sp.id}`, { data: { endDate: '2026-11-13' } })).json()).endDate).toBe('2026-11-13');
    expect((await (await s.boss.ctx.delete(`/api/v1/sprints/${sp.id}`)).json()).code).toBe('SPRINT_STATE');
  });

  test('parallel sprints are on by default; with the site setting off a second start is refused, and only site admins change it @SC-09 @A-12', async () => {
    const s = await scrum();
    const [a, b] = [await s.sprint(), await s.sprint()];
    expect((await s.start(a.id)).status()).toBe(200);
    expect((await s.start(b.id)).status()).toBe(200);
    const c = await s.sprint();
    await expectError(await s.dev.ctx.put('/api/v1/settings/parallel-sprints', { data: { enabled: false } }), 403);
    const a2 = await admin();
    expect((await a2.put('/api/v1/settings/parallel-sprints', { data: { enabled: false } })).status()).toBe(200);
    try {
      await expectError(await s.start(c.id), 409, 'SPRINT_ALREADY_ACTIVE');
      expect((await s.planning()).parallelSprints).toBe(false);
    } finally {
      expect((await a2.put('/api/v1/settings/parallel-sprints', { data: { enabled: true } })).status()).toBe(200);
    }
    expect((await s.start(c.id)).status()).toBe(200);
  });

  test('the Active sprints board shows the chosen active sprint, sub-tasks as cards, nothing from other sprints @SC-11 @SC-12', async () => {
    const s = await scrum();
    const [a, b] = [await s.sprint(), await s.sprint()];
    const story = await s.create('Story');
    const sub = await s.create('Sub-task', { parentKey: story.key });
    const other = await s.create('Task');
    const outside = await s.create('Task');
    await s.put([story.key], a.id);
    await s.put([other.key], b.id);
    const empty = await s.data();
    expect([empty.sprint, empty.activeSprints]).toEqual([null, []]);
    await s.start(a.id);
    await s.start(b.id, { startDate: '2026-11-03' });
    await s.move(sub.key, 'In Progress');
    const first = await s.data();
    expect(first.sprint.id).toBe(a.id);
    expect(first.activeSprints.map((x: any) => x.id)).toEqual([a.id, b.id]);
    expect(first.columns.map((c: any) => c.cards.map((k: any) => k.key))).toEqual([[story.key], [sub.key], []]);
    const second = await s.data(s.dev, s.boardId, { sprintId: b.id });
    expect(second.columns[0].cards.map((k: any) => k.key)).toEqual([other.key]);
    expect([...first.columns, ...second.columns].flatMap((c: any) => c.cards.map((k: any) => k.key))).not.toContain(outside.key);
  });
});

test.describe('SC-15, SC-16, SC-17, P-09, P-19 completing', () => {
  test('3 open items to "New sprint" give a new sprint with exactly those 3; finished items stay in the closed sprint @SC-15 @SC-17', async () => {
    const s = await scrum();
    const sp = await s.sprint();
    const items = [] as any[];
    for (let i = 0; i < 5; i++) items.push(await s.create('Task'));
    await s.put(items.map((i) => i.key), sp.id);
    await s.start(sp.id);
    await s.move(items[0].key, 'Done');
    await s.move(items[1].key, 'Done');
    await s.move(items[2].key, 'In Progress');
    const preview = await (await s.boss.ctx.get(`/api/v1/sprints/${sp.id}/complete-preview`)).json();
    expect([preview.lastColumnName, preview.completed, preview.open, preview.blockedCount]).toEqual(['Done', 2, 3, 0]);
    expect(s.keys(preview.openItems)).toEqual([items[2].key, items[3].key, items[4].key]);
    expect((await s.complete(sp.id, {})).status(), 'a destination is needed').toBe(400);
    await expectError(await s.dev.ctx.post(`/api/v1/sprints/${sp.id}/complete`, { data: { destination: { type: 'new' } } }), 403);
    const done = await (await s.complete(sp.id, { destination: { type: 'new' } })).json();
    expect([done.completed, done.moved, done.destination.state, done.destination.itemCount]).toEqual([2, 3, 'future', 3]);
    expect(done.destination.name).toBe(`${s.key} Sprint 2`);
    const p = await s.planning();
    expect(p.sprints).toHaveLength(1);
    expect(s.keys(p.sprints[0].rows)).toEqual([items[2].key, items[3].key, items[4].key]);
    const closed = await (await s.dev.ctx.get(`/api/v1/sprints/${sp.id}`)).json();
    expect([closed.state, closed.itemCount]).toEqual(['closed', 2]);
    expect(closed.completedAt).not.toBeNull();
    const list = await (await s.dev.ctx.get(`/api/v1/boards/${s.boardId}/sprints`, { params: { state: 'closed' } })).json();
    expect(list.items.map((x: any) => x.id)).toEqual([sp.id]);
    expect(p.backlog.rows, 'finished work is not back in the backlog').toEqual([]);
    expect((await (await s.complete(sp.id, { destination: { type: 'backlog' } })).json()).code).toBe('SPRINT_STATE');
    expect((await s.boss.ctx.patch(`/api/v1/sprints/${sp.id}`, { data: { name: 'x' } })).status()).toBe(409);
  });

  test('open items go to the backlog or to a chosen sprint; with nothing open no destination is needed @SC-15', async () => {
    const s = await scrum();
    const [a, b] = [await s.sprint(), await s.sprint()];
    const [one, two] = [await s.create('Task'), await s.create('Task')];
    await s.put([one.key, two.key], a.id);
    await s.start(a.id);
    const preview = await (await s.boss.ctx.get(`/api/v1/sprints/${a.id}/complete-preview`)).json();
    expect(preview.destinations.map((d: any) => d.id)).toEqual([b.id]);
    expect((await s.complete(a.id, { destination: { type: 'sprint', sprintId: a.id } })).status()).toBe(400);
    expect((await s.complete(a.id, { destination: { type: 'sprint' } })).status()).toBe(400);
    const moved = await (await s.complete(a.id, { destination: { type: 'sprint', sprintId: b.id } })).json();
    expect([moved.moved, moved.destination.id, moved.destination.itemCount]).toEqual([2, b.id, 2]);

    const c = await s.sprint();
    const three = await s.create('Task');
    await s.put([three.key], c.id);
    await s.start(c.id);
    await s.move(three.key, 'Done');
    const nothing = await (await s.complete(c.id)).json();
    expect([nothing.completed, nothing.moved, nothing.destination]).toEqual([1, 0, null]);

    const d = await s.sprint();
    const four = await s.create('Task');
    await s.put([four.key], d.id);
    await s.start(d.id);
    const back = await (await s.complete(d.id, { destination: { type: 'backlog' } })).json();
    expect([back.moved, back.destination]).toEqual([1, null]);
    expect(s.keys((await s.planning()).backlog.rows)).toContain(four.key);
    expect((await (await s.dev.ctx.get(`/api/v1/work-items/${four.key}`)).json()).sprint).toBeNull();
  });

  test('an open sub-task under a parent in the last column blocks completion with a clear message (P-09, P-19) @SC-16 @P-09 @P-19', async () => {
    const s = await scrum();
    const sp = await s.sprint();
    const parent = await s.create('Story');
    const sub = await s.create('Sub-task', { parentKey: parent.key });
    await s.put([parent.key], sp.id);
    await s.start(sp.id);
    await s.move(parent.key, 'Done');
    await s.move(sub.key, 'In Progress');
    const preview = await (await s.boss.ctx.get(`/api/v1/sprints/${sp.id}/complete-preview`)).json();
    expect(preview.blockedCount).toBe(1);
    expect(preview.blockedBy.map((b: any) => [b.key, b.parentKey])).toEqual([[sub.key, parent.key]]);
    const res = await s.complete(sp.id, { destination: { type: 'backlog' } });
    const body = await expectError(res, 409, 'SPRINT_HAS_OPEN_SUBTASKS');
    expect(body.message.length).toBeGreaterThan(10);
    const details = JSON.parse(await res.text()).details;
    expect([details.count, details.lastColumn, details.subtasks.map((x: any) => x.key)]).toEqual([1, 'Done', [sub.key]]);
    expect((await (await s.dev.ctx.get(`/api/v1/sprints/${sp.id}`)).json()).state).toBe('active');
    await s.move(sub.key, 'Done');
    const ok = await (await s.complete(sp.id)).json();
    expect([ok.completed, ok.moved]).toEqual([2, 0]);
  });

  test('open sub-tasks under an open parent complete and move with their parent @SC-15 @SC-16 @P-09', async () => {
    const s = await scrum();
    const sp = await s.sprint();
    const parent = await s.create('Story');
    const doneSub = await s.create('Sub-task', { parentKey: parent.key });
    await s.create('Sub-task', { parentKey: parent.key });
    await s.put([parent.key], sp.id);
    await s.start(sp.id);
    await s.move(doneSub.key, 'Done');
    const preview = await (await s.boss.ctx.get(`/api/v1/sprints/${sp.id}/complete-preview`)).json();
    expect([preview.completed, preview.open, preview.blockedCount, preview.subtasksMoveWithParent]).toEqual([1, 2, 0, true]);
    const res = await (await s.complete(sp.id, { destination: { type: 'new' } })).json();
    expect([res.completed, res.moved, res.destination.itemCount]).toEqual([1, 2, 3]);
    const row = (await s.planning()).sprints[0].rows[0];
    expect([row.key, row.subtaskCount]).toEqual([parent.key, 2]);
  });

  test('only the last column counts as complete, whatever the category or final flag (P-07) @SC-16 @P-07', async () => {
    const s = await scrum();
    const sp = await s.sprint();
    const a = await s.create('Task');
    await s.put([a.key], sp.id);
    await s.start(sp.id);
    await s.move(a.key, 'Done');
    const board = await (await s.boss.ctx.get(`/api/v1/boards/${s.boardId}`)).json();
    const [todo, doing] = board.columns as any[];
    const cols = [todo, doing].map((c) => ({ id: c.id, name: c.name, statusIds: c.statuses.map((x: any) => x.id) }));
    expect((await s.boss.ctx.put(`/api/v1/boards/${s.boardId}/columns`, { data: { columns: cols } })).status()).toBe(200);
    const preview = await (await s.boss.ctx.get(`/api/v1/sprints/${sp.id}/complete-preview`)).json();
    expect([preview.completed, preview.open, preview.lastColumnName]).toEqual([0, 1, 'In Progress']);
  });
});

test.describe('SC-07, P-51 shared sprints', () => {
  test('a sharing board starts and completes a shared sprint; only its own items move; edits stay with the owner @SC-07 @P-51', async () => {
    const s = await scrum();
    const r = await s.boss.ctx.post(`/api/v1/spaces/${s.key}/boards`, { data: { type: 'scrum', name: 'Bugs board', filterQuery: 'type = Bug' } });
    expect(r.status(), await r.text()).toBe(201);
    const second = await r.json();
    const sprint = await s.sprint();
    const task = await s.create('Task');
    const bug = await s.create('Bug');
    await s.put([task.key, bug.key], sprint.id);
    await expectError(await s.dev.ctx.post(`/api/v1/sprints/${sprint.id}/share`, { data: { boardId: second.id } }), 403);
    const shared = await (await s.boss.ctx.post(`/api/v1/sprints/${sprint.id}/share`, { data: { boardId: second.id } })).json();
    expect(shared.sharedWith.map((b: any) => b.id)).toEqual([second.id]);
    expect((await s.boss.ctx.post(`/api/v1/sprints/${sprint.id}/share`, { data: { boardId: s.boardId } })).status()).toBe(400);
    const seen = await s.planning(s.boss, second.id);
    expect([seen.sprints[0].id, seen.sprints[0].fromOtherBoard]).toEqual([sprint.id, true]);
    expect(s.keys(seen.sprints[0].rows)).toEqual([bug.key]);
    expect((await s.start(sprint.id)).status()).toBe(200);
    await s.move(bug.key, 'In Progress');
    const res = await (await s.complete(sprint.id, { boardId: second.id, destination: { type: 'new' } })).json();
    expect([res.completed, res.moved, res.destination.ownerBoard.id, res.destination.itemCount]).toEqual([0, 1, second.id, 1]);
    expect((await s.complete(sprint.id, { boardId: 999999 })).status()).toBe(409);
  });
});
