// P-61 to P-64 and WF-08: board administrators add, rename, reorder and delete columns; a new column creates a status through a
// space-owned workflow copy (P-62); deleting a column with active-sprint items warns then allows (P-63); an empty last column or a
// changed last column during a running sprint warns and allows (P-64). Contracts 0.11.0 and 0.12.0.
import { expect, test } from '@playwright/test';
import { admin, disposeAll, expectError, unique } from '../../support/api';
import { boardSpace, defaultStatuses, defaultWorkflowId, moveItem } from '../../support/spaces';

test.afterAll(disposeAll);

const board = async (s: any) => (await (await s.boss.ctx.get(`/api/v1/boards/${s.boardId}`)).json()) as any;
const layout = (cols: any[]) => cols.map((c) => ({ id: c.id, name: c.name, statusIds: c.statuses.map((x: any) => x.id) }));
const save = (ctx: any, id: number, columns: unknown[]) => ctx.put(`/api/v1/boards/${id}/columns`, { data: { columns } });
const previewCols = (ctx: any, id: number, columns: unknown[]) => ctx.post(`/api/v1/boards/${id}/columns/preview`, { data: { columns } });
const ownWorkflows = async (key: string) =>
  (((await (await (await admin()).get('/api/v1/workflows', { params: { limit: 200 } })).json()).items as any[]).filter((w) => w.ownerSpaceKey === key));

test.describe('P-62 a new column creates a status', () => {
  test('a board administrator (not a site admin) adds a column: a status named like it is created, never final, category defaults to In Progress, the shared default stays untouched @P-62 @P-42', async () => {
    const s = await boardSpace('kanban');
    const a = await admin();
    const before = ((await (await a.get('/api/v1/statuses', { params: { limit: 200 } })).json()).items as any[]).length;
    const defId = await defaultWorkflowId();
    const defBefore = await (await a.get(`/api/v1/workflows/${defId}`)).json();
    const cols = (await board(s)).columns;
    const r = await save(s.boss.ctx, s.boardId, [...layout(cols), { name: 'Review', statusIds: [], createStatus: {} }]);
    expect(r.status(), await r.text()).toBe(200);
    const saved = await r.json();
    const review = saved.columns.at(-1);
    expect([review.name, review.statuses[0].name, review.statuses[0].category, review.statuses[0].isFinal]).toEqual(['Review', 'Review', 'in_progress', false]);
    const after = ((await (await a.get('/api/v1/statuses', { params: { limit: 200 } })).json()).items as any[]).length;
    expect(after, 'exactly one site-wide status was created').toBe(before + 1);
    const defAfter = await (await a.get(`/api/v1/workflows/${defId}`)).json();
    expect([defAfter.version, defAfter.statusCount, defAfter.canEdit]).toEqual([defBefore.version, defBefore.statusCount, false]);
    const own = await ownWorkflows(s.key);
    expect(own).toHaveLength(1);
    expect(own[0]).toMatchObject({ name: `${s.key} workflow`, statusCount: 4, isTemplate: false });
    const types = ((await (await s.boss.ctx.get(`/api/v1/spaces/${s.key}/work-types`)).json()).items as any[]);
    expect(new Set(types.map((t) => t.workflowName))).toEqual(new Set([own[0].name]));
    const t = await s.create('Task');
    await moveItem(s.dev.ctx, t.key, 'Review');
    expect((await (await s.dev.ctx.get(`/api/v1/work-items/${t.key}`)).json()).status.name).toBe('Review');
    expect((await (await a.get(`/api/v1/workflows/${own[0].id}`)).json()).canEdit, 'site admins can still edit the copy').toBe(true);
    // The board shows the card in the new column (rank order, counts).
    expect((await s.data(s.dev)).columns.at(-1)).toMatchObject({ name: 'Review', count: 1 });
  });

  test('later additions edit the same copy; the chosen category is honoured; a status is never final, so a Done-category column gives no resolution (P-07) @P-62 @P-07', async () => {
    const s = await boardSpace('kanban');
    const first = await (await save(s.boss.ctx, s.boardId, [...layout((await board(s)).columns), { name: 'QA', statusIds: [], createStatus: { category: 'todo' } }])).json();
    const ids = await ownWorkflows(s.key);
    const second = await (await save(s.boss.ctx, s.boardId, [...layout(first.columns), { name: 'Shipped', statusIds: [], createStatus: { category: 'done' } }])).json();
    const after = await ownWorkflows(s.key);
    expect(after).toHaveLength(1);
    expect(after[0].id).toBe(ids[0].id);
    expect(after[0].statusCount).toBe(5);
    expect(second.columns.map((c: any) => [c.name, c.statuses[0].category, c.statuses[0].isFinal])).toEqual([
      ['To Do', 'todo', false], ['In Progress', 'in_progress', false], ['Done', 'done', true], ['QA', 'todo', false], ['Shipped', 'done', false],
    ]);
    const t = await s.create('Task');
    await moveItem(s.dev.ctx, t.key, 'Shipped');
    const item = await (await s.dev.ctx.get(`/api/v1/work-items/${t.key}`)).json();
    expect([item.resolution, item.status.category]).toEqual([null, 'done']);
  });

  test('a name already held by another column is refused (STATUS_NAME_TAKEN, on the field); a hidden status of that name is reused; the same name twice is refused @P-62', async () => {
    const s = await boardSpace('kanban');
    const cols = (await board(s)).columns;
    const taken = await save(s.boss.ctx, s.boardId, [...layout(cols), { name: 'in progress', statusIds: [], createStatus: {} }]);
    const body = await expectError(taken, 409, 'STATUS_NAME_TAKEN');
    expect(body.fieldErrors[0].field).toBe('columns.3.name');
    const l = layout(cols);
    const reuse = await (await save(s.boss.ctx, s.boardId, [l[0], l[2], { name: 'IN PROGRESS', statusIds: [], createStatus: { category: 'done' } }])).json();
    expect(reuse.columns.at(-1).statuses[0]).toMatchObject({ name: 'In Progress', category: 'in_progress' });
    expect(reuse.hiddenStatuses).toEqual([]);
    expect((await ownWorkflows(s.key)).length, 'nothing was copied: the status was already available').toBe(0);
    expect((await save(s.boss.ctx, s.boardId, [...layout(reuse.columns), { name: 'Blocked', statusIds: [], createStatus: {} }, { name: 'blocked', statusIds: [], createStatus: {} }])).status()).toBe(409);
  });

  test('rights: Members and Viewers are refused; createStatus on an existing column is a 400; a failed save leaves no status or workflow behind; another space is untouched @P-62 @US-07', async () => {
    const s = await boardSpace('scrum');
    const other = await boardSpace('scrum');
    const a = await admin();
    const cols = (await board(s)).columns;
    const statusCount = async () => ((await (await a.get('/api/v1/statuses', { params: { limit: 200 } })).json()).items as any[]).length;
    const before = await statusCount();
    await expectError(await save(s.dev.ctx, s.boardId, [...layout(cols), { name: 'Review', statusIds: [], createStatus: {} }]), 403);
    await expectError(await save(s.viewer.ctx, s.boardId, [...layout(cols), { name: 'Review', statusIds: [], createStatus: {} }]), 403);
    const l = layout(cols);
    expect((await save(s.boss.ctx, s.boardId, [{ ...l[0], createStatus: {} }, l[1], l[2]])).status(), 'createStatus belongs on new columns only').toBe(400);
    expect((await save(s.boss.ctx, s.boardId, [...l, { name: 'Fine', statusIds: [], createStatus: {} }, { name: 'Bad', statusIds: [999999] }])).status()).toBe(400);
    expect(await statusCount(), 'an atomic failure leaves nothing behind').toBe(before);
    expect(await ownWorkflows(s.key)).toEqual([]);
    await save(s.boss.ctx, s.boardId, [...l, { name: 'Mine', statusIds: [], createStatus: {} }]);
    const otherTypes = ((await (await other.boss.ctx.get(`/api/v1/spaces/${other.key}/work-types`)).json()).items as any[]);
    expect(new Set(otherTypes.map((t) => t.workflowName))).toEqual(new Set(['Default workflow']));
    const copy = (await ownWorkflows(s.key))[0];
    const pick = await other.boss.ctx.put(`/api/v1/spaces/${other.key}/work-types/${otherTypes[0].id}/workflow`, { data: { workflowId: copy.id } });
    await expectError(pick, 400, 'WORKFLOW_NOT_AVAILABLE');
  });

  test('a status added to a restricted workflow gets a way in and out; rename, reorder and delete keep working on the copy @P-62 @P-61 @WF-08', async () => {
    const s = await boardSpace('kanban');
    const a = await admin();
    const d = await defaultStatuses();
    const restricted = await (await a.post('/api/v1/workflows', { data: { name: unique('Restricted') } })).json();
    await a.put(`/api/v1/workflows/${restricted.id}/draft`, {
      data: { baseVersion: 0, statuses: [{ statusId: d['To Do'].id, isInitial: true }, { statusId: d['In Progress'].id }, { statusId: d.Done.id }],
        transitions: [{ fromStatusId: d['To Do'].id, toStatusId: d['In Progress'].id, name: 'Start' }, { fromStatusId: d['In Progress'].id, toStatusId: d.Done.id, name: 'Finish' }] },
    });
    await a.post(`/api/v1/workflows/${restricted.id}/publish`, { data: {} });
    const taskType = ((await (await s.boss.ctx.get(`/api/v1/spaces/${s.key}/work-types`)).json()).items as any[]).find((t) => t.name === 'Task');
    expect((await s.boss.ctx.put(`/api/v1/spaces/${s.key}/work-types/${taskType.id}/workflow`, { data: { workflowId: restricted.id } })).status()).toBe(204);
    const cols = (await board(s)).columns;
    const saved = await (await save(s.boss.ctx, s.boardId, [...layout(cols), { name: 'Review', statusIds: [], createStatus: {} }])).json();
    const t = await s.create('Task');
    await moveItem(s.dev.ctx, t.key, 'In Progress');
    await moveItem(s.dev.ctx, t.key, 'Review');
    await moveItem(s.dev.ctx, t.key, 'Done');
    // Rename and reorder the new column, then delete it: its status is hidden, never removed.
    const ls = layout(saved.columns);
    const renamed = await save(s.boss.ctx, s.boardId, [ls[0], ls[3], ls[1], ls[2]].map((c, i) => (i === 1 ? { ...c, name: 'Peer review' } : c)));
    expect(renamed.status()).toBe(200);
    expect(((await renamed.json()).columns as any[]).map((c) => c.name)).toEqual(['To Do', 'Peer review', 'In Progress', 'Done']);
    const deleted = await (await save(s.boss.ctx, s.boardId, [ls[0], ls[1], ls[2]])).json();
    expect(deleted.hiddenStatuses.map((h: any) => h.name)).toEqual(['Review']);
  });
});

test.describe('P-63 and P-64 warnings: they inform, never block', () => {
  async function runningSprint() {
    const s = await boardSpace('scrum');
    const idle = await s.create();
    const doing = await s.create();
    await moveItem(s.dev.ctx, doing.key, 'In Progress');
    const sp = await (await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprints`, { data: { name: 'Run' } })).json();
    await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprint-items`, { data: { keys: [idle.key, doing.key], sprintId: sp.id } });
    await s.boss.ctx.post(`/api/v1/sprints/${sp.id}/start`, { data: { startDate: '2026-11-02', endDate: '2026-11-06' } });
    return { s, idle, doing, sp };
  }
  const codes = (r: any) => (r.warnings as any[]).map((w) => w.code).sort();

  test('deleting a column that holds active-sprint items: preview and save both warn with counts, the save still happens, the sprint keeps the items and counts them open @P-63', async () => {
    const { s, doing, sp } = await runningSprint();
    const cols = (await board(s)).columns;
    const l = layout(cols);
    const without = [l[0], l[2]];
    const pre = await (await previewCols(s.boss.ctx, s.boardId, without)).json();
    expect(codes(pre)).toEqual(['items_leave_board', 'sprint_items_leave_board']);
    expect(pre.warnings.find((w: any) => w.code === 'sprint_items_leave_board').count).toBe(1);
    expect(pre.warnings.find((w: any) => w.code === 'items_leave_board').message).toBe('1 work items leave the board.');
    expect((await board(s)).columns, 'a preview saves nothing').toHaveLength(3);
    const saved = await save(s.boss.ctx, s.boardId, without);
    expect(saved.status(), 'warnings never block').toBe(200);
    const body = await saved.json();
    expect(codes(body)).toEqual(['items_leave_board', 'sprint_items_leave_board']);
    expect((await board(s)).warnings, 'a plain read has no warnings').toEqual([]);
    const item = await (await s.dev.ctx.get(`/api/v1/work-items/${doing.key}`)).json();
    expect(item.sprint.id, 'still in the sprint').toBe(sp.id);
    const preview = await (await s.boss.ctx.get(`/api/v1/sprints/${sp.id}/complete-preview`)).json();
    expect(preview.open, 'hidden items count as open when the sprint completes').toBeGreaterThanOrEqual(1);
    await expectError(await previewCols(s.dev.ctx, s.boardId, without), 403);
  });

  test('putting In Progress last, or leaving the last column empty, during a running sprint warns (last_column_changed, last_column_not_final, last_column_empty) @P-64', async () => {
    const { s } = await runningSprint();
    const cols = (await board(s)).columns;
    const l = layout(cols);
    const swapped = [l[0], l[2], l[1]];
    const warn = await (await save(s.boss.ctx, s.boardId, swapped)).json();
    expect(codes(warn)).toEqual(expect.arrayContaining(['last_column_changed', 'last_column_not_final']));
    expect(warn.warnings.find((w: any) => w.code === 'last_column_changed').message).toBe('Changing the last column changes what counts as complete in Run.');
    const now = layout((await board(s)).columns);
    const empty = await (await previewCols(s.boss.ctx, s.boardId, [...now, { name: 'Empty', statusIds: [] }])).json();
    expect(codes(empty)).toContain('last_column_empty');
    expect(empty.warnings.find((w: any) => w.code === 'last_column_empty').message).toBe('Nothing can count as complete until this column has a status.');
    const done = await save(s.boss.ctx, s.boardId, [...now, { name: 'Empty', statusIds: [] }]);
    expect(done.status(), 'an empty last column is allowed').toBe(200);
  });

  test('no warnings for a harmless change; a final status away from the last column warns; with no running sprint the last column change is not announced @P-64', async () => {
    const s = await boardSpace('scrum');
    const l = layout((await board(s)).columns);
    const rename = await (await previewCols(s.boss.ctx, s.boardId, l.map((c, i) => (i === 1 ? { ...c, name: 'Doing' } : c)))).json();
    expect(rename.warnings).toEqual([]);
    const moved = await (await previewCols(s.boss.ctx, s.boardId, [l[2], l[0], l[1]])).json();
    expect(codes(moved)).toEqual(expect.arrayContaining(['final_not_in_last']));
    expect(codes(moved)).not.toContain('last_column_changed');
  });
});

test.describe('Create space: Scrum or Kanban template (SP-01, P-03)', () => {
  test('both templates are offered; each makes a board of that type with the defaults; an unknown template is refused; only site admins create @SP-01 @A-03', async () => {
    const a = await admin();
    for (const template of ['kanban', 'scrum'] as const) {
      const key = `Q${Date.now().toString(26).toUpperCase().replace(/[0-9]/g, 'X').slice(-6)}${template === 'scrum' ? 'S' : 'K'}`;
      const r = await a.post('/api/v1/spaces', { data: { template, name: `${template} ${key}`, key } });
      expect(r.status(), await r.text()).toBe(201);
      const space = await r.json();
      expect(space.boards).toHaveLength(1);
      expect(space.boards[0].type).toBe(template);
      const b = await (await a.get(`/api/v1/boards/${space.boards[0].id}`)).json();
      expect(b.columns.map((c: any) => c.name)).toEqual(['To Do', 'In Progress', 'Done']);
      if (template === 'scrum') expect(JSON.stringify(await (await a.get(`/api/v1/boards/${space.boards[0].id}/planning`)).json())).toContain('original_estimate');
      else expect((await a.get(`/api/v1/boards/${space.boards[0].id}/planning`)).status()).toBe(409);
    }
    expect((await a.post('/api/v1/spaces', { data: { template: 'waterfall', name: 'x', key: 'QWATER' } })).status()).toBe(400);
    expect((await a.post('/api/v1/spaces', { data: { name: 'x', key: 'QNOTPL' } })).status(), 'the template is a required choice or has a documented default').toBeLessThan(500);
  });
});
