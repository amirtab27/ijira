// PO note: on a Scrum board the To Do, In Progress and Done columns are customisable: add, rename, reorder and delete a column,
// WIP limits and hidden statuses (WF-07, WF-08, WF-10, SC-11, SC-16, P-07, P-37). Board administrators and Administer space holders can;
// plain Members and Viewers are refused. Contracts 0.6.0 and 0.8.0 (board administrators may configure columns).
import { expect, test } from '@playwright/test';
import { disposeAll, expectError } from '../../support/api';
import { boardSpace, member, moveItem, person } from '../../support/spaces';

test.afterAll(disposeAll);

const board = async (s: any) => (await (await s.boss.ctx.get(`/api/v1/boards/${s.boardId}`)).json()) as any;
const layoutOf = (b: any) => (b.columns as any[]).map((c) => ({ id: c.id, name: c.name, statusIds: c.statuses.map((x: any) => x.id), minItems: c.minItems ?? null, maxItems: c.maxItems ?? null }));
const save = (ctx: any, id: number, columns: unknown[]) => ctx.put(`/api/v1/boards/${id}/columns`, { data: { columns } });
const names = async (s: any, who = s.dev) => (await s.data(who)).columns.map((c: any) => c.name);

async function activeSprint(s: any, keys: string[]) {
  const sp = await (await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprints`, { data: {} })).json();
  expect((await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprint-items`, { data: { keys, sprintId: sp.id } })).status()).toBe(200);
  expect((await s.boss.ctx.post(`/api/v1/sprints/${sp.id}/start`, { data: { startDate: '2026-11-02', endDate: '2026-11-06' } })).status()).toBe(200);
  return sp;
}

test.describe('who may configure the columns of a Scrum board', () => {
  test('Administer space holders and named board administrators can; Members, Viewers and outsiders cannot @WF-08 @SC-18 @US-07', async () => {
    const s = await boardSpace('scrum');
    const lead = await member(s.key, 'Member');
    const out = await person();
    const b = await board(s);
    expect(b.type).toBe('scrum');
    expect(b.columns.map((c: any) => c.name)).toEqual(['To Do', 'In Progress', 'Done']);
    const layout = layoutOf(b);
    await expectError(await save(s.dev.ctx, s.boardId, layout), 403);
    await expectError(await save(s.viewer.ctx, s.boardId, layout), 403);
    await expectError(await save(out.ctx, s.boardId, layout), 404);
    await expectError(await s.dev.ctx.patch(`/api/v1/boards/${s.boardId}`, { data: { columnMode: 'advanced' } }), 403);
    expect((await save(s.boss.ctx, s.boardId, layout)).status()).toBe(200);
    // Naming a board administrator gives a Member the right, for this board only.
    expect((await s.boss.ctx.put(`/api/v1/boards/${s.boardId}/settings/admins`, { data: { userIds: [lead.id] } })).status()).toBe(200);
    const renamed = layout.map((c) => (c.name === 'Done' ? { ...c, name: 'Shipped' } : c));
    expect((await save(lead.ctx, s.boardId, renamed)).status()).toBe(200);
    expect(await names(s)).toEqual(['To Do', 'In Progress', 'Shipped']);
    await expectError(await save(s.dev.ctx, s.boardId, layout), 403);
    expect((await s.dev.ctx.get(`/api/v1/boards/${s.boardId}/data`)).status(), 'a Member still reads and uses the board').toBe(200);
  });
});

test.describe('rename and reorder (the last column is the one that counts as complete, P-07)', () => {
  test('rename keeps the statuses and the items; reordering changes which column is last and so what completes a sprint @WF-08 @SC-16 @P-07', async () => {
    const s = await boardSpace('scrum');
    const a = await s.create('Task');
    const b = await s.create('Task');
    const sp = await activeSprint(s, [a.key, b.key]);
    await moveItem(s.dev.ctx, a.key, 'Done');
    await moveItem(s.dev.ctx, b.key, 'In Progress');
    const cur = layoutOf(await board(s));
    expect((await save(s.boss.ctx, s.boardId, cur.map((c) => (c.name === 'In Progress' ? { ...c, name: 'Doing' } : c)))).status()).toBe(200);
    const after = await s.data(s.boss);
    expect(after.columns.map((c: any) => [c.name, c.cards.map((k: any) => k.key)])).toEqual([['To Do', []], ['Doing', [b.key]], ['Done', [a.key]]]);
    // Swap the last two: Doing is now the last column, so it counts as complete and Done does not.
    const [todo, doing, done] = layoutOf(await board(s));
    expect((await save(s.boss.ctx, s.boardId, [todo, done, doing])).status()).toBe(200);
    expect(await names(s)).toEqual(['To Do', 'Done', 'Doing']);
    const preview = await (await s.boss.ctx.get(`/api/v1/sprints/${sp.id}/complete-preview`)).json();
    expect([preview.lastColumnName, preview.completed, preview.open]).toEqual(['Doing', 1, 1]);
    expect((await s.data(s.boss)).columns.map((c: any) => c.isLast)).toEqual([false, false, true]);
    // Items did not move status, and nothing was resolved or unresolved by reordering.
    const item = await (await s.dev.ctx.get(`/api/v1/work-items/${a.key}`)).json();
    expect([item.status.name, item.resolution?.name ?? null]).toEqual(['Done', 'Done']);
  });

  test('names are limited and may repeat only if allowed by the contract; empty or blank names are refused @WF-08', async () => {
    const s = await boardSpace('scrum');
    const cur = layoutOf(await board(s));
    expect((await save(s.boss.ctx, s.boardId, cur.map((c, i) => (i === 0 ? { ...c, name: '' } : c)))).status()).toBe(400);
    expect((await save(s.boss.ctx, s.boardId, cur.map((c, i) => (i === 0 ? { ...c, name: '   ' } : c)))).status()).toBe(400);
    expect((await save(s.boss.ctx, s.boardId, cur.map((c, i) => (i === 0 ? { ...c, name: 'x'.repeat(200) } : c)))).status()).toBe(400);
    expect(await names(s)).toEqual(['To Do', 'In Progress', 'Done']);
  });
});

test.describe('delete a column: its statuses become hidden, items stay (WF-07)', () => {
  test('deleting In Progress hides its status and its items; admins see the count; items keep status and history; the status can be given to a new column @WF-07 @WF-08', async () => {
    const s = await boardSpace('scrum');
    const a = await s.create('Task');
    const b = await s.create('Task');
    const c = await s.create('Task');
    await activeSprint(s, [a.key, b.key, c.key]);
    await moveItem(s.dev.ctx, a.key, 'In Progress');
    await moveItem(s.dev.ctx, b.key, 'In Progress');
    const cols = layoutOf(await board(s));
    const [todo, doing, done] = cols;
    expect((await save(s.boss.ctx, s.boardId, [todo, done])).status()).toBe(200);
    expect(await names(s)).toEqual(['To Do', 'Done']);
    const after = await board(s);
    expect(after.hiddenStatuses.map((h: any) => [h.name, h.itemCount])).toEqual([['In Progress', 2]]);
    const adminView = await s.data(s.boss);
    expect(adminView.hiddenStatusItemCount).toBe(2);
    expect(adminView.columns.flatMap((x: any) => x.cards.map((k: any) => k.key))).toEqual([c.key]);
    expect((await s.data()).hiddenStatusItemCount, 'only Administer space holders see the count').toBe(0);
    // The items are untouched: same status, still in the sprint, still found by key.
    const item = await (await s.dev.ctx.get(`/api/v1/work-items/${a.key}`)).json();
    expect([item.status.name, item.sprint?.state]).toEqual(['In Progress', 'active']);
    // A new column takes the hidden status back and the items return to the board in place.
    expect((await save(s.boss.ctx, s.boardId, [todo, { name: 'Review', statusIds: doing.statusIds }, done])).status()).toBe(200);
    const back = await s.data();
    expect(back.columns.map((x: any) => [x.name, x.cards.length])).toEqual([['To Do', 1], ['Review', 2], ['Done', 0]]);
    expect((await board(s)).hiddenStatuses).toEqual([]);
  });

  test('deleting the Done column makes the previous one the last: completing counts that column, Done items are hidden and open for the sprint @SC-16 @P-07', async () => {
    const s = await boardSpace('scrum');
    const done1 = await s.create('Task');
    const doing = await s.create('Task');
    const sp = await activeSprint(s, [done1.key, doing.key]);
    await moveItem(s.dev.ctx, done1.key, 'Done');
    await moveItem(s.dev.ctx, doing.key, 'In Progress');
    const [todo, prog] = layoutOf(await board(s));
    expect((await save(s.boss.ctx, s.boardId, [todo, prog])).status()).toBe(200);
    const preview = await (await s.boss.ctx.get(`/api/v1/sprints/${sp.id}/complete-preview`)).json();
    expect(preview.lastColumnName).toBe('In Progress');
    expect([preview.completed, preview.open], 'the Done item sits in a hidden status, so it is not complete').toEqual([1, 1]);
    expect((await board(s)).hiddenStatuses.map((h: any) => h.name)).toEqual(['Done']);
    // Resolution is by final status, not by column (P-07): the Done item keeps its resolution.
    expect((await (await s.dev.ctx.get(`/api/v1/work-items/${done1.key}`)).json()).resolution).not.toBeNull();
  });

  test('at least one column must remain; a status cannot be in two columns; unknown statuses are refused @WF-08', async () => {
    const s = await boardSpace('scrum');
    const [todo, doing] = layoutOf(await board(s));
    expect((await save(s.boss.ctx, s.boardId, [])).status()).toBe(400);
    expect((await save(s.boss.ctx, s.boardId, [todo])).status(), 'one column is allowed').toBe(200);
    expect((await save(s.boss.ctx, s.boardId, [{ name: 'A', statusIds: todo.statusIds }, { name: 'B', statusIds: todo.statusIds }])).status()).toBe(400);
    expect((await save(s.boss.ctx, s.boardId, [{ name: 'A', statusIds: [999999] }])).status()).toBe(400);
    expect(doing.name).toBe('In Progress');
  });
});

test.describe('add a column', () => {
  test('a new column starts empty (statuses are site-wide: none is created), may hold a hidden status, and appears in order @WF-08', async () => {
    const s = await boardSpace('scrum');
    const before = await (await s.boss.ctx.get('/api/v1/statuses', { params: { limit: 200 } })).json();
    const cols = layoutOf(await board(s));
    const added = [...cols, { name: 'Parking lot', statusIds: [] }];
    const r = await save(s.boss.ctx, s.boardId, added);
    expect(r.status(), await r.text()).toBe(200);
    expect(await names(s)).toEqual(['To Do', 'In Progress', 'Done', 'Parking lot']);
    const after = await (await s.boss.ctx.get('/api/v1/statuses', { params: { limit: 200 } })).json();
    expect(after.items.length, 'adding a column creates no status').toBe(before.items.length);
    const fresh = (await s.data()).columns.find((c: any) => c.name === 'Parking lot');
    expect([fresh.count, fresh.cards]).toEqual([0, []]);
    // With the new column last, Done no longer counts as complete.
    expect((await s.data()).columns.map((c: any) => c.isLast)).toEqual([false, false, false, true]);
    // Simplified mode: one status per column.
    const todo = cols[0];
    const two = [{ ...todo, statusIds: [...todo.statusIds, ...cols[1].statusIds] }, cols[2]];
    expect((await save(s.boss.ctx, s.boardId, two)).status()).toBe(400);
  });
});

test.describe('WIP limits (WF-10, SC-11)', () => {
  test('Min and Max are saved per column and returned on the Active sprints board; a breach never blocks a move; min above max is refused @WF-10', async () => {
    const s = await boardSpace('scrum');
    const items = [await s.create('Task'), await s.create('Task'), await s.create('Task')];
    await activeSprint(s, items.map((i) => i.key));
    const cols = layoutOf(await board(s));
    const withWip = cols.map((c) => (c.name === 'In Progress' ? { ...c, minItems: 1, maxItems: 2 } : c));
    expect((await save(s.boss.ctx, s.boardId, withWip)).status()).toBe(200);
    for (const i of items) await moveItem(s.dev.ctx, i.key, 'In Progress'); // the third goes over the limit
    const col = (await s.data()).columns.find((c: any) => c.name === 'In Progress');
    expect([col.count, col.minItems, col.maxItems]).toEqual([3, 1, 2]);
    expect((await save(s.boss.ctx, s.boardId, cols.map((c) => (c.name === 'In Progress' ? { ...c, minItems: 5, maxItems: 2 } : c)))).status()).toBe(400);
    expect((await save(s.boss.ctx, s.boardId, cols.map((c) => (c.name === 'In Progress' ? { ...c, minItems: -1 } : c)))).status()).toBe(400);
    expect((await save(s.boss.ctx, s.boardId, cols.map((c) => (c.name === 'In Progress' ? { ...c, maxItems: null, minItems: null } : c)))).status(), 'limits can be removed').toBe(200);
    expect((await s.data()).columns.find((c: any) => c.name === 'In Progress').maxItems).toBeNull();
    await expectError(await save(s.dev.ctx, s.boardId, withWip), 403);
  });
});

test.describe('stale edits', () => {
  test('two administrators: the second save with an old updatedAt is refused (advanced mode) and nothing is lost @WF-08', async () => {
    const s = await boardSpace('scrum');
    expect((await s.boss.ctx.patch(`/api/v1/boards/${s.boardId}`, { data: { columnMode: 'advanced' } })).status()).toBe(200);
    const first = await board(s);
    const cols = layoutOf(first);
    const put = (columns: unknown[], expectedUpdatedAt: string) => s.boss.ctx.put(`/api/v1/boards/${s.boardId}/columns`, { data: { columns, expectedUpdatedAt } });
    expect((await put(cols.map((c) => (c.name === 'Done' ? { ...c, name: 'Shipped' } : c)), first.updatedAt)).status()).toBe(200);
    await expectError(await put(cols.map((c) => (c.name === 'To Do' ? { ...c, name: 'Ideas' } : c)), first.updatedAt), 409, 'BOARD_CHANGED');
    expect(await names(s)).toEqual(['To Do', 'In Progress', 'Shipped']);
  });
});
