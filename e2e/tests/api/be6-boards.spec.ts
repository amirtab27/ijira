// BE-6: boards, columns, WIP, hidden statuses, multi-status columns, rank, Kanban backlog, release, live updates
// (SP-04, U-BRD, KB-02 to KB-06, WF-07, WF-08, WF-10, P-20, P-37, P-46, P-47, N-LIVE). Contract 0.6.0.
import { expect, test } from '@playwright/test';
import { admin, disposeAll, expectError } from '../../support/api';
import { query } from '../../support/db';
import { boardSpace, createStatus, defaultStatuses, moveItem, person, publishedWorkflow, useWorkflow } from '../../support/spaces';

test.afterAll(disposeAll);

const layoutOf = (board: any, over: Record<string, Record<string, unknown>> = {}) =>
  (board.columns as any[]).map((c) => ({ id: c.id, name: c.name, statusIds: c.statuses.map((s: any) => s.id), ...(over[c.name] ?? {}) }));

test.describe('U-BRD creating and deleting boards (P-37, P-47)', () => {
  test('Administer space adds a Kanban board with a filter; names are unique; others refused; board only shows its filter @U-BRD @SP-04', async () => {
    const s = await boardSpace();
    const bug = await s.create('Bug');
    const task = await s.create('Task');
    const res = await s.boss.ctx.post(`/api/v1/spaces/${s.key}/boards`, { data: { type: 'kanban', name: 'Bugs', filterQuery: 'type = Bug' } });
    expect(res.status(), await res.text()).toBe(201);
    const board = await res.json();
    const seen = (await s.data(s.dev, board.id)).columns.flatMap((c: any) => c.cards.map((k: any) => k.key));
    expect(seen).toEqual([bug.key]);
    const main = (await s.data()).columns.flatMap((c: any) => c.cards.map((k: any) => k.key));
    expect(main.sort()).toEqual([bug.key, task.key].sort());
    await expectError(await s.boss.ctx.post(`/api/v1/spaces/${s.key}/boards`, { data: { type: 'kanban', name: 'bugs' } }), 409, 'BOARD_NAME_TAKEN');
    const bad = await expectError(await s.boss.ctx.post(`/api/v1/spaces/${s.key}/boards`, { data: { type: 'kanban', name: 'X', filterQuery: 'type = Bug AND status =' } }), 400, 'INVALID_FILTER');
    expect(bad.fieldErrors[0].message).toMatch(/Line 1, column/);
    expect((await s.boss.ctx.post(`/api/v1/spaces/${s.key}/boards`, { data: { type: 'kanban', name: 'Other', filterQuery: 'space = ZZZ' } })).status(), 'a board is limited to its own space').toBe(400);
    await expectError(await s.dev.ctx.post(`/api/v1/spaces/${s.key}/boards`, { data: { type: 'kanban', name: 'Nope' } }), 403);
    expect((await s.boss.ctx.post(`/api/v1/spaces/${s.key}/boards`, { data: { type: 'kanban', name: 'x'.repeat(61) } })).status()).toBe(400);
  });

  test('delete is soft, keeps the items, is refused for the last board and for a board with an active sprint, and has no restore @U-BRD @P-37 @P-47', async () => {
    const s = await boardSpace();
    const item = await s.create('Task');
    await expectError(await s.boss.ctx.delete(`/api/v1/boards/${s.boardId}`), 409, 'LAST_BOARD');
    const second = await (await s.boss.ctx.post(`/api/v1/spaces/${s.key}/boards`, { data: { type: 'kanban', name: 'Second' } })).json();
    await expectError(await s.dev.ctx.delete(`/api/v1/boards/${second.id}`), 403);
    expect((await s.boss.ctx.delete(`/api/v1/boards/${second.id}`)).status()).toBe(204);
    await expectError(await s.boss.ctx.get(`/api/v1/boards/${second.id}`), 404);
    const [row] = await query<{ deleted_at: Date | null }>('SELECT deleted_at FROM boards WHERE id = $1', [second.id]);
    expect(row.deleted_at).not.toBeNull();
    expect((await s.dev.ctx.get(`/api/v1/work-items/${item.key}`)).status(), 'items stay in the space').toBe(200);
    const restore = await s.boss.ctx.post(`/api/v1/boards/${second.id}/restore`);
    expect(restore.status(), 'no restore endpoint').toBe(404);
    const scrum = await s.boss.ctx.post(`/api/v1/spaces/${s.key}/boards`, { data: { type: 'scrum', name: 'Sprinty' } });
    expect(scrum.status(), await scrum.text()).toBe(201);
    const sb = await scrum.json();
    const sp = await (await s.boss.ctx.post(`/api/v1/boards/${sb.id}/sprints`, { data: {} })).json();
    await s.boss.ctx.post(`/api/v1/sprints/${sp.id}/start`, { data: { startDate: '2026-11-02', endDate: '2026-11-06' } });
    await expectError(await s.boss.ctx.delete(`/api/v1/boards/${sb.id}`), 409, 'BOARD_HAS_ACTIVE_SPRINT');
  });
});

test.describe('KB-02, KB-03, WF-07 board data', () => {
  test('cards sit in their columns in rank order with counts; the three default columns match the statuses (P-22) @KB-03 @WF-08', async () => {
    const s = await boardSpace();
    const a = await s.create('Task');
    const b = await s.create('Bug', { labels: ['x'] });
    const c = await s.create('Story');
    await moveItem(s.dev.ctx, b.key, 'In Progress');
    await moveItem(s.dev.ctx, c.key, 'Done');
    const data = await s.data();
    expect(data.columns.map((x: any) => [x.name, x.count, x.cards.map((k: any) => k.key), x.isLast])).toEqual([
      ['To Do', 1, [a.key], false], ['In Progress', 1, [b.key], false], ['Done', 1, [c.key], true],
    ]);
    expect(data.canEdit).toBe(true);
    expect((await s.data(s.viewer)).canEdit).toBe(false);
    expect(data.columns[1].cards[0]).toMatchObject({ labels: ['x'], workType: { name: 'Bug' }, flagged: false });
    await expectError(await (await person()).ctx.get(`/api/v1/boards/${s.boardId}/data`), 404);
  });

  test('archived items are left out; epic and parent show on cards @KB-02', async () => {
    const s = await boardSpace();
    const epic = await s.create('Epic');
    const story = await s.create('Story', { parentKey: epic.key });
    const sub = await s.create('Sub-task', { parentKey: story.key });
    const gone = await s.create('Task');
    await s.boss.ctx.post(`/api/v1/work-items/${gone.key}/archive`);
    const cards = (await s.data()).columns.flatMap((c: any) => c.cards) as any[];
    expect(cards.find((x) => x.key === story.key)).toMatchObject({ epic: { key: epic.key }, parentKey: epic.key });
    expect(cards.find((x) => x.key === sub.key)).toMatchObject({ epic: { key: epic.key }, parentKey: story.key });
    expect(cards.some((x) => x.key === gone.key)).toBe(false);
  });

  test('an item in an unmapped status is absent from the board; administrators see the count and the hidden status @WF-07', async () => {
    const s = await boardSpace();
    const a = await s.create('Task');
    const b = await s.create('Task');
    await moveItem(s.dev.ctx, b.key, 'In Progress');
    const board = await (await s.boss.ctx.get(`/api/v1/boards/${s.boardId}`)).json();
    const cols = board.columns as any[];
    const without = layoutOf({ columns: [cols[0], cols[2]] }).length; // sanity: helper keeps shape
    expect(without).toBe(2);
    const kept = [cols[0], cols[2]].map((c) => ({ id: c.id, name: c.name, statusIds: c.statuses.map((x: any) => x.id) }));
    expect((await s.boss.ctx.put(`/api/v1/boards/${s.boardId}/columns`, { data: { columns: kept } })).status()).toBe(200);
    const after = await (await s.boss.ctx.get(`/api/v1/boards/${s.boardId}`)).json();
    expect(after.hiddenStatuses.map((h: any) => [h.name, h.itemCount])).toEqual([['In Progress', 1]]);
    const adminView = await s.data(s.boss);
    expect(adminView.columns.flatMap((c: any) => c.cards.map((k: any) => k.key))).toEqual([a.key]);
    expect(adminView.hiddenStatusItemCount).toBe(1);
    expect((await s.data()).hiddenStatusItemCount).toBe(0);
  });
});

test.describe('WF-08 and WF-10 columns and WIP limits', () => {
  test('save columns and WIP limits; a breach is a number, never a block; min above max refused; Members cannot @WF-10 @KB-05', async () => {
    const s = await boardSpace();
    const board = await (await s.boss.ctx.get(`/api/v1/boards/${s.boardId}`)).json();
    const saved = await s.boss.ctx.put(`/api/v1/boards/${s.boardId}/columns`, { data: { columns: layoutOf(board, { 'In Progress': { name: 'Doing', minItems: 1, maxItems: 1 } }) } });
    expect(saved.status(), await saved.text()).toBe(200);
    const a = await s.create('Task');
    const b = await s.create('Task');
    await moveItem(s.dev.ctx, a.key, 'In Progress');
    await moveItem(s.dev.ctx, b.key, 'In Progress'); // the move still succeeds over the limit
    const col = (await s.data()).columns[1];
    expect([col.name, col.count, col.maxItems]).toEqual(['Doing', 2, 1]);
    const fresh = await (await s.boss.ctx.get(`/api/v1/boards/${s.boardId}`)).json();
    expect((await s.boss.ctx.put(`/api/v1/boards/${s.boardId}/columns`, { data: { columns: layoutOf(fresh, { Doing: { minItems: 3, maxItems: 1 } }) } })).status()).toBe(400);
    await expectError(await s.dev.ctx.put(`/api/v1/boards/${s.boardId}/columns`, { data: { columns: layoutOf(fresh) } }), 403);
    expect((await s.boss.ctx.put(`/api/v1/boards/${s.boardId}/columns`, { data: { columns: [] } })).status()).toBe(400);
  });

  test('PLAN 7.1 fixture: a multi-status column needs advanced mode; cards carry their status; a stale publish is refused @WF-08 @WF-09 @P-26', async () => {
    const s = await boardSpace();
    const d = await defaultStatuses();
    const qaPass = await createStatus('done', false);
    const closed = await createStatus('done', true);
    const wf = await publishedWorkflow(
      [{ statusId: d['To Do'].id, isInitial: true }, { statusId: d['In Progress'].id }, { statusId: qaPass.id }, { statusId: closed.id }],
      [
        { fromStatusId: null, toStatusId: d['To Do'].id, name: 'To Do' },
        { fromStatusId: null, toStatusId: d['In Progress'].id, name: 'In Progress' },
        { fromStatusId: null, toStatusId: qaPass.id, name: 'QA Pass' },
        { fromStatusId: d['In Progress'].id, toStatusId: closed.id, name: 'Close' },
      ],
    );
    await useWorkflow(s.key, 'Task', wf);
    const board = await (await s.boss.ctx.get(`/api/v1/boards/${s.boardId}`)).json();
    const [todo, doing] = board.columns as any[];
    const layout = [
      { id: todo.id, name: 'To Do', statusIds: todo.statuses.map((x: any) => x.id) },
      { id: doing.id, name: 'Doing', statusIds: [d['In Progress'].id, qaPass.id] },
      { name: 'Closed', statusIds: [closed.id] },
    ];
    // Simplified mode allows one status per column.
    expect((await s.boss.ctx.put(`/api/v1/boards/${s.boardId}/columns`, { data: { columns: layout } })).status()).toBe(400);
    expect((await s.boss.ctx.patch(`/api/v1/boards/${s.boardId}`, { data: { columnMode: 'advanced' } })).status()).toBe(200);
    const current = (await (await s.boss.ctx.get(`/api/v1/boards/${s.boardId}`)).json()).updatedAt;
    const ok = await s.boss.ctx.put(`/api/v1/boards/${s.boardId}/columns`, { data: { columns: layout, expectedUpdatedAt: current } });
    expect(ok.status(), await ok.text()).toBe(200);
    await expectError(await s.boss.ctx.put(`/api/v1/boards/${s.boardId}/columns`, { data: { columns: layout, expectedUpdatedAt: board.updatedAt } }), 409, 'BOARD_CHANGED');
    // A status in two columns, or unknown, is refused; going back to simplified is refused while a column holds several.
    expect((await s.boss.ctx.put(`/api/v1/boards/${s.boardId}/columns`, { data: { columns: [{ name: 'A', statusIds: [d['To Do'].id] }, { name: 'B', statusIds: [d['To Do'].id] }] } })).status()).toBe(400);
    expect((await s.boss.ctx.put(`/api/v1/boards/${s.boardId}/columns`, { data: { columns: [{ name: 'A', statusIds: [999999] }] } })).status()).toBe(400);
    await expectError(await s.boss.ctx.patch(`/api/v1/boards/${s.boardId}`, { data: { columnMode: 'simplified' } }), 409, 'COLUMN_HOLDS_SEVERAL_STATUSES');

    const t = await s.create('Task');
    await moveItem(s.dev.ctx, t.key, 'In Progress');
    let data = await s.data();
    expect(data.columns.map((c: any) => c.name)).toEqual(['To Do', 'Doing', 'Closed']);
    expect(data.columns[1].cards.map((c: any) => [c.key, c.status.name])).toEqual([[t.key, 'In Progress']]);
    // QA Pass is Done-category but not final and sits in a middle column: not "completed", no resolution.
    await moveItem(s.dev.ctx, t.key, qaPass.name);
    data = await s.data();
    expect(data.columns[1].cards.map((c: any) => c.status.name)).toEqual([qaPass.name]);
    expect(data.columns.map((c: any) => c.isLast)).toEqual([false, false, true]);
    expect((await (await s.dev.ctx.get(`/api/v1/work-items/${t.key}`)).json()).resolution).toBeNull();
    // Transitions reflect the drop zones: from QA Pass the workflow offers the any-status moves only.
    const opts = ((await (await s.dev.ctx.get(`/api/v1/work-items/${t.key}/transitions`)).json()).items as any[]).map((o) => o.toStatusName).sort();
    expect(opts, 'Close is offered only from In Progress').toEqual(['In Progress', 'To Do']);
  });
});

test.describe('KB-06, P-20, P-46 sub-filter and release', () => {
  test('final items resolved more than N days ago leave the board, counted from resolved time; Done-hide days are validated @KB-06 @P-20', async () => {
    const s = await boardSpace();
    const old = await s.create('Task');
    const fresh = await s.create('Task');
    await moveItem(s.dev.ctx, old.key, 'Done');
    await moveItem(s.dev.ctx, fresh.key, 'Done');
    await query("UPDATE work_items SET resolved_at = now() - interval '20 days' WHERE key = $1", [old.key]);
    expect((await s.data()).columns[2].cards.map((c: any) => c.key)).toEqual([fresh.key]);
    expect((await s.boss.ctx.patch(`/api/v1/boards/${s.boardId}`, { data: { doneHideDays: 30 } })).status()).toBe(200);
    expect((await s.data()).columns[2].cards.map((c: any) => c.key).sort()).toEqual([old.key, fresh.key].sort());
    for (const doneHideDays of [0, 366]) expect((await s.boss.ctx.patch(`/api/v1/boards/${s.boardId}`, { data: { doneHideDays } })).status()).toBe(400);
    expect((await s.dev.ctx.get(`/api/v1/work-items/${old.key}`)).status(), 'still reachable').toBe(200);
  });

  test('Release is for Administer space only; moves the last column to a released version; repeats and name clashes refused @KB-06 @P-46', async () => {
    const s = await boardSpace();
    const a = await s.create('Task');
    const b = await s.create('Task');
    const open = await s.create('Task');
    await moveItem(s.dev.ctx, a.key, 'Done');
    await moveItem(s.dev.ctx, b.key, 'Done');
    await expectError(await s.dev.ctx.get(`/api/v1/boards/${s.boardId}/release-preview`), 403);
    await expectError(await s.dev.ctx.post(`/api/v1/boards/${s.boardId}/release`, { data: { name: '1.0' } }), 403);
    const preview = await (await s.boss.ctx.get(`/api/v1/boards/${s.boardId}/release-preview`)).json();
    expect([preview.columnName, preview.count]).toEqual(['Done', 2]);
    expect((await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/release`, { data: {} })).status()).toBe(400);
    const r = await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/release`, { data: { name: '1.0', releaseDate: '2026-11-02' } });
    expect(r.status(), await r.text()).toBe(200);
    const result = await r.json();
    expect([result.versionName, result.released]).toEqual(['1.0', 2]);
    const item = await (await s.dev.ctx.get(`/api/v1/work-items/${a.key}`)).json();
    expect(item.fixVersions.map((v: any) => v.name)).toEqual(['1.0']);
    const ver = ((await (await s.boss.ctx.get(`/api/v1/spaces/${s.key}/versions`)).json()).items as any[]).find((v) => v.id === result.versionId);
    expect([ver.status, ver.releaseDate]).toEqual(['released', '2026-11-02']);
    const data = await s.data();
    expect(data.columns[2].cards).toEqual([]);
    expect(data.columns[0].cards.map((c: any) => c.key)).toEqual([open.key]);
    await expectError(await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/release`, { data: { name: '2.0' } }), 409, 'NOTHING_TO_RELEASE');
    const c = await s.create('Task');
    await moveItem(s.dev.ctx, c.key, 'Done');
    await expectError(await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/release`, { data: { name: '1.0' } }), 409, 'NAME_TAKEN');
  });
});

test.describe('KB-04 Kanban backlog and ranking (P-50)', () => {
  test('the setting takes the first column to a Backlog tab; drag ranking needs only Edit; bad targets refused @KB-04', async () => {
    const s = await boardSpace();
    const [a, b, c] = [await s.create('Task'), await s.create('Task'), await s.create('Task')];
    const running = await s.create('Task');
    await moveItem(s.dev.ctx, running.key, 'In Progress');
    expect((await s.boss.ctx.patch(`/api/v1/boards/${s.boardId}`, { data: { kanbanBacklog: true } })).status()).toBe(200);
    const backlog = async () => ((await (await s.dev.ctx.get(`/api/v1/boards/${s.boardId}/backlog`)).json()).items as any[]).map((i) => i.key);
    expect(await backlog()).toEqual([a.key, b.key, c.key]);
    expect((await s.data()).columns.map((x: any) => x.name)).not.toContain('To Do');
    expect((await s.dev.ctx.post(`/api/v1/work-items/${c.key}/rank`, { data: {} })).status()).toBe(200);
    expect((await s.dev.ctx.post(`/api/v1/work-items/${b.key}/rank`, { data: { afterKey: c.key, beforeKey: a.key } })).status()).toBe(200);
    const order = await backlog();
    expect(order, 'c to the top, then b between c and a').toEqual([c.key, b.key, a.key]);
    await expectError(await s.viewer.ctx.post(`/api/v1/work-items/${a.key}/rank`, { data: {} }), 403);
    expect((await s.dev.ctx.post(`/api/v1/work-items/${a.key}/rank`, { data: { afterKey: a.key } })).status()).toBe(400);
    const other = await boardSpace();
    const foreign = await other.create('Task');
    expect((await s.dev.ctx.post(`/api/v1/work-items/${a.key}/rank`, { data: { afterKey: foreign.key } })).status()).toBe(400);
    const page = await (await s.dev.ctx.get(`/api/v1/boards/${s.boardId}/backlog`, { params: { limit: 2 } })).json();
    expect(page.items).toHaveLength(2);
    expect(page.nextCursor).toBeTruthy();
    expect((await s.boss.ctx.patch(`/api/v1/boards/${s.boardId}`, { data: { kanbanBacklog: false } })).status()).toBe(200);
    await expectError(await s.dev.ctx.get(`/api/v1/boards/${s.boardId}/backlog`), 409, 'BACKLOG_DISABLED');
  });
});

test.describe('N-LIVE live updates', () => {
  test('a write in the space is announced on the event stream within a second; outsiders are refused @N-LIVE', async () => {
    const s = await boardSpace();
    const outsider = await person();
    expect((await outsider.ctx.get(`/api/v1/spaces/${s.key}/events`)).status()).toBe(404);
    const item = await s.create('Task');
    const cookie = (await s.dev.ctx.storageState()).cookies.map((c) => `${c.name}=${c.value}`).join('; ');
    const ac = new AbortController();
    const res = await fetch(`http://127.0.0.1:${process.env.QA_API_PORT ?? 4100}/api/v1/spaces/${s.key}/events`, { headers: { cookie, accept: 'text/event-stream' }, signal: ac.signal });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const reader = res.body!.getReader();
    let text = '';
    const started = Date.now();
    setTimeout(() => void s.dev.ctx.patch(`/api/v1/work-items/${item.key}`, { data: { summary: 'Live edit' } }), 300);
    while (!text.includes('event: changed') && Date.now() - started < 5000) {
      const { value, done } = await reader.read();
      if (done) break;
      text += new TextDecoder().decode(value);
    }
    ac.abort();
    expect(text).toContain('event: changed');
    expect(text).toContain(item.key);
    expect(Date.now() - started, 'within about a second of the write').toBeLessThan(3000);
  });
});
