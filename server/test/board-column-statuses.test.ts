import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Agent, createHarness } from './helpers/harness';

type H = Awaited<ReturnType<typeof createHarness>>;
type Person = { id: number; agent: Agent };
type Col = { id: number; name: string; statuses: { id: number; name: string; category: string; isFinal: boolean }[]; minItems: number | null; maxItems: number | null };

describe('a new board column creates a status through a space-owned workflow (PO; P-41, P-42)', () => {
  let h: H;
  let admin: Person;
  let defaultWorkflowId: number;

  beforeAll(async () => {
    h = await createHarness();
    admin = await h.person('admin');
    defaultWorkflowId = (await admin.agent.get('/api/v1/workflows')).body.items.find((w: { isTemplate: boolean }) => w.isTemplate).id;
  });
  afterAll(() => h.app.close());

  let counter = 0;
  async function space(template: 'kanban' | 'scrum' = 'scrum') {
    const key = h.spaceKey();
    await admin.agent.post('/api/v1/spaces').send({ template, name: key, key }).expect(201);
    const roles = (await admin.agent.get(`/api/v1/spaces/${key}/roles`)).body.items as { id: number; name: string }[];
    const join = async (role: string): Promise<Person> => {
      const p = await h.person();
      await admin.agent.post(`/api/v1/spaces/${key}/members`).send({ userIds: [p.id], roleId: roles.find((r) => r.name === role)!.id }).expect(204);
      return p;
    };
    const boss = await join('Administrator');
    const dev = await join('Member');
    const lead = await join('Member');
    const viewer = await join('Viewer');
    const boardId = (await admin.agent.get(`/api/v1/spaces/${key}`)).body.boards[0].id as number;
    await boss.agent.put(`/api/v1/boards/${boardId}/settings/admins`).send({ userIds: [lead.id] }).expect(200);
    const types = Object.fromEntries(((await admin.agent.get(`/api/v1/spaces/${key}/work-types`)).body.items as { id: number; name: string }[]).map((t) => [t.name, t.id]));
    const create = async () => (await dev.agent.post(`/api/v1/spaces/${key}/work-items`).send({ workTypeId: types.Task, summary: `Task ${++counter}` }).expect(201)).body;
    const transitions = async (itemKey: string) => (await dev.agent.get(`/api/v1/work-items/${itemKey}/transitions`)).body.items as { transitionId: number; toStatusName: string; name: string }[];
    const move = async (itemKey: string, to: string) => {
      const list = await transitions(itemKey);
      await dev.agent.post(`/api/v1/work-items/${itemKey}/transitions`).send({ transitionId: list.find((t) => t.toStatusName === to)!.transitionId }).expect(200);
    };
    const board = async () => (await boss.agent.get(`/api/v1/boards/${boardId}`)).body as { columns: Col[]; hiddenStatuses: { name: string }[] };
    const layout = (cols: Col[]) => cols.map((c) => ({ id: c.id, name: c.name, statusIds: c.statuses.map((s) => s.id), minItems: c.minItems, maxItems: c.maxItems }));
    const save = (who: Person, columns: unknown[]) => who.agent.put(`/api/v1/boards/${boardId}/columns`).send({ columns });
    const workflows = async () => ((await admin.agent.get('/api/v1/workflows').query({ limit: 200 })).body.items as { id: number; name: string; ownerSpaceKey: string | null; statusCount: number; version: number; isTemplate: boolean }[]).filter((w) => w.ownerSpaceKey === key);
    const typeWorkflows = async () => ((await admin.agent.get(`/api/v1/spaces/${key}/work-types`)).body.items as { workflowId: number }[]).map((t) => t.workflowId);
    return { key, boss, dev, lead, viewer, boardId, types, create, move, transitions, board, layout, save, workflows, typeWorkflows };
  }

  it('lets a board administrator add a column that creates a status, without a site admin', async () => {
    const s = await space('kanban');
    const item = await s.create();
    const cols = (await s.board()).columns;
    const before = (await admin.agent.get('/api/v1/statuses').query({ limit: 200 })).body.items.length;

    const res = await s.save(s.lead, [...s.layout(cols), { name: 'Review', statusIds: [], createStatus: {} }]).expect(200);
    const review = res.body.columns.at(-1);
    expect(review).toMatchObject({ name: 'Review', statuses: [{ name: 'Review', category: 'in_progress', isFinal: false }] });
    expect((await admin.agent.get('/api/v1/statuses').query({ limit: 200 })).body.items).toHaveLength(before + 1);

    // The default workflow is untouched (P-42); the space now has its own copy, with the new status usable any-to-any.
    const def = (await admin.agent.get(`/api/v1/workflows/${defaultWorkflowId}`)).body;
    expect(def).toMatchObject({ statusCount: 3, version: 1, isTemplate: true });
    const own = await s.workflows();
    expect(own).toHaveLength(1);
    expect(own[0]).toMatchObject({ name: `${s.key} workflow`, statusCount: 4, version: 2, isTemplate: false });
    expect(new Set(await s.typeWorkflows())).toEqual(new Set([own[0].id]));
    await s.move(item.key, 'Review');
    expect((await s.dev.agent.get(`/api/v1/work-items/${item.key}`)).body.status).toMatchObject({ name: 'Review', category: 'in_progress' });
    expect((await s.transitions(item.key)).map((t) => t.toStatusName).sort()).toEqual(['Done', 'In Progress', 'To Do']);
    const data = (await s.dev.agent.get(`/api/v1/boards/${s.boardId}/data`)).body;
    expect(data.columns.at(-1)).toMatchObject({ name: 'Review', count: 1, cards: [{ key: item.key }] });

    // A site admin can still see and edit the copy (P-41); the default stays locked.
    expect((await admin.agent.get(`/api/v1/workflows/${own[0].id}`)).body.canEdit).toBe(true);
    expect((await admin.agent.get(`/api/v1/workflows/${defaultWorkflowId}`)).body.canEdit).toBe(false);

    // Audited.
    const actions = (await h.db.selectFrom('audit_log').select('action').where('actor_id', '=', s.lead.id).execute()).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(['status.create', 'workflow.copy', 'workflow.status_add', 'board.columns']));
  });

  it('edits the space\'s own copy on later additions, honours the category, and never marks a status final', async () => {
    const s = await space();
    const first = (await s.save(s.boss, [...s.layout((await s.board()).columns), { name: 'QA', statusIds: [], createStatus: { category: 'todo' } }]).expect(200)).body;
    const ids = await s.workflows();
    const second = (await s.save(s.boss, [...s.layout(first.columns), { name: 'Shipped', statusIds: [], createStatus: { category: 'done' } }]).expect(200)).body;
    const after = await s.workflows();
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ id: ids[0].id, statusCount: 5, version: ids[0].version + 1 });
    expect(second.columns.map((c: Col) => [c.name, c.statuses[0].category, c.statuses[0].isFinal])).toEqual([['To Do', 'todo', false], ['In Progress', 'in_progress', false], ['Done', 'done', true], ['QA', 'todo', false], ['Shipped', 'done', false]]);
    // A Done-category status that is not final gives no resolution (P-07).
    const item = await s.create();
    await s.move(item.key, 'Shipped');
    expect((await s.dev.agent.get(`/api/v1/work-items/${item.key}`)).body).toMatchObject({ resolution: null, resolvedAt: null, status: { name: 'Shipped', category: 'done' } });
  });

  it('reuses a status of that name when no other column holds it, and refuses (409) when one does', async () => {
    const s = await space();
    const cols = (await s.board()).columns;
    // "in progress" (any case) is held by the In Progress column: refused.
    const taken = await s.save(s.lead, [...s.layout(cols), { name: 'in progress', statusIds: [], createStatus: {} }]).expect(409);
    expect(taken.body).toMatchObject({ code: 'STATUS_NAME_TAKEN', fieldErrors: [{ field: 'columns.3.name' }] });
    // Take that column away (its status goes hidden), and the name can be reused, keeping the existing category.
    const reuse = (await s.save(s.lead, [s.layout(cols)[0], s.layout(cols)[2], { name: 'IN PROGRESS', statusIds: [], createStatus: { category: 'done' } }]).expect(200)).body;
    expect(reuse.columns.at(-1)).toMatchObject({ name: 'IN PROGRESS', statuses: [{ id: cols[1].statuses[0].id, name: 'In Progress', category: 'in_progress' }] });
    expect(reuse.hiddenStatuses).toEqual([]);
    // Nothing new was created or copied: the status was already in the space's workflows.
    expect(await s.workflows()).toEqual([]);
    // The same name twice in one save is also refused.
    await s.save(s.lead, [...s.layout(reuse.columns), { name: 'Blocked', statusIds: [], createStatus: {} }, { name: 'blocked', statusIds: [], createStatus: {} }]).expect(409);
  });

  it('adds an existing site status that this space\'s workflows lack, through the space\'s copy', async () => {
    const s = await space();
    const other = await space();
    const name = `Parked ${s.key}`;
    const made = (await admin.agent.post('/api/v1/statuses').send({ name, category: 'todo' }).expect(201)).body;
    const res = await s.save(s.lead, [...s.layout((await s.board()).columns), { name: name.toLowerCase(), statusIds: [], createStatus: { category: 'done' } }]).expect(200);
    expect(res.body.columns.at(-1).statuses).toMatchObject([{ id: made.id, name, category: 'todo' }]);
    expect(await s.workflows()).toHaveLength(1);
    // Another space is untouched.
    expect(await other.workflows()).toEqual([]);
    expect((await other.board()).hiddenStatuses.map((x) => x.name)).not.toContain(name);
    expect(new Set(await other.typeWorkflows())).toEqual(new Set([defaultWorkflowId]));
    // The copy cannot be picked by another space (P-41: a space admin chooses among shared workflows).
    const own = (await s.workflows())[0];
    await other.boss.agent.put(`/api/v1/spaces/${other.key}/work-types/${other.types.Task}/workflow`).send({ workflowId: own.id }).expect(400);
  });

  it('keeps the rights and rules: members and viewers are refused, and a failed save leaves nothing behind', async () => {
    const s = await space();
    const cols = (await s.board()).columns;
    await s.save(s.dev, [...s.layout(cols), { name: 'Review', statusIds: [], createStatus: {} }]).expect(403);
    await s.save(s.viewer, [...s.layout(cols), { name: 'Review', statusIds: [], createStatus: {} }]).expect(403);
    // createStatus belongs to new columns.
    await s.save(s.boss, s.layout(cols).map((c, i) => (i === 0 ? { ...c, createStatus: {} } : c))).expect(400);
    // One bad column fails the whole save, including the status that would have been made.
    const bad = await s.save(s.boss, [...s.layout(cols), { name: 'Atomic', statusIds: [], createStatus: {} }, { name: 'Bad limits', statusIds: [], minItems: 5, maxItems: 1 }]);
    expect(bad.status).toBe(400);
    expect((await admin.agent.get('/api/v1/statuses').query({ limit: 200 })).body.items.map((x: { name: string }) => x.name)).not.toContain('Atomic');
    expect(await s.workflows()).toEqual([]);
    expect((await s.board()).columns).toHaveLength(3);
    await s.save(s.boss, [...s.layout(cols), { name: '', statusIds: [], createStatus: {} }]).expect(400);
    await s.save(s.boss, [...s.layout(cols), { name: 'x'.repeat(41), statusIds: [], createStatus: {} }]).expect(400);
    await s.save(s.boss, [...s.layout(cols), { name: 'Fine', statusIds: [], createStatus: { category: 'bogus' } }]).expect(400);
  });

  it('works on Kanban boards in advanced mode with several statuses in a column', async () => {
    const s = await space('kanban');
    await s.boss.agent.patch(`/api/v1/boards/${s.boardId}`).send({ columnMode: 'advanced' }).expect(200);
    const cols = (await s.board()).columns;
    const res = (await s.save(s.lead, [{ id: cols[0].id, name: 'To Do', statusIds: cols[0].statuses.map((x) => x.id) }, { name: 'Waiting', statusIds: [cols[1].statuses[0].id], createStatus: {} }, s.layout(cols)[2]]).expect(200)).body;
    expect(res.columns[1].statuses.map((x: { name: string }) => x.name)).toEqual(['In Progress', 'Waiting']);
  });

  it('gives a status added to a restricted workflow a way in and out', async () => {
    const s = await space();
    const todo = (await admin.agent.get('/api/v1/statuses').query({ limit: 200 })).body.items.filter((x: { name: string }) => ['To Do', 'Done'].includes(x.name)) as { id: number; name: string }[];
    const todoId = todo.find((x) => x.name === 'To Do')!.id;
    const doneId = todo.find((x) => x.name === 'Done')!.id;
    const wf = (await admin.agent.post('/api/v1/workflows').send({ name: `Strict ${s.key}` }).expect(201)).body;
    await admin.agent.put(`/api/v1/workflows/${wf.id}/draft`).send({ baseVersion: 0, statuses: [{ statusId: todoId, isInitial: true }, { statusId: doneId }], transitions: [{ fromStatusId: todoId, toStatusId: doneId, name: 'Finish' }] }).expect(200);
    await admin.agent.post(`/api/v1/workflows/${wf.id}/publish`).send({}).expect(200);
    await admin.agent.put(`/api/v1/spaces/${s.key}/work-types/${s.types.Task}/workflow`).send({ workflowId: wf.id, mappings: [] }).expect(204).catch(() => undefined);
    const item = await s.create();
    const cols = (await s.board()).columns;
    await s.save(s.lead, [...s.layout(cols), { name: 'Review', statusIds: [], createStatus: {} }]).expect(200);
    // The Task type moved to a copy of the strict workflow; the copy keeps Finish and adds the way into and out of Review.
    expect((await s.transitions(item.key)).map((t) => t.name).sort()).toEqual(['Finish', 'Review']);
    await s.move(item.key, 'Review');
    expect((await s.transitions(item.key)).map((t) => t.toStatusName).sort()).toEqual(['Done', 'To Do']);
    // The shared strict workflow itself is unchanged.
    expect((await admin.agent.get(`/api/v1/workflows/${wf.id}`)).body).toMatchObject({ statusCount: 2, version: 1 });
  });
});
