import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Agent, createHarness } from './helpers/harness';

type H = Awaited<ReturnType<typeof createHarness>>;
type Person = { id: number; agent: Agent };
type Col = { id: number; name: string; statuses: { id: number; name: string }[]; minItems: number | null; maxItems: number | null; isLast: boolean };

describe('Scrum board columns are customisable (PO, WF-07, WF-08, SC-18)', () => {
  let h: H;
  let admin: Person;

  beforeAll(async () => {
    h = await createHarness();
    admin = await h.person('admin');
  });
  afterAll(() => h.app.close());

  let counter = 0;
  async function scrum() {
    const key = h.spaceKey();
    await admin.agent.post('/api/v1/spaces').send({ template: 'scrum', name: key, key }).expect(201);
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
    const create = async (who: Person = dev) => (await who.agent.post(`/api/v1/spaces/${key}/work-items`).send({ workTypeId: types.Task, summary: `Task ${++counter}` }).expect(201)).body;
    const move = async (itemKey: string, to: string) => {
      const list = (await dev.agent.get(`/api/v1/work-items/${itemKey}/transitions`)).body.items as { transitionId: number; toStatusName: string }[];
      await dev.agent.post(`/api/v1/work-items/${itemKey}/transitions`).send({ transitionId: list.find((t) => t.toStatusName === to)!.transitionId }).expect(200);
    };
    const board = async (who: Person = boss) => (await who.agent.get(`/api/v1/boards/${boardId}`)).body as { columns: Col[]; hiddenStatuses: { name: string; itemCount: number }[]; updatedAt: string };
    const layout = (cols: Col[]) => cols.map((c) => ({ id: c.id, name: c.name, statusIds: c.statuses.map((s) => s.id), minItems: c.minItems, maxItems: c.maxItems }));
    const sprint = async (itemKeys: string[]) => {
      const sp = (await boss.agent.post(`/api/v1/boards/${boardId}/sprints`).send({}).expect(201)).body;
      await boss.agent.post(`/api/v1/boards/${boardId}/sprint-items`).send({ keys: itemKeys, sprintId: sp.id }).expect(200);
      await boss.agent.post(`/api/v1/sprints/${sp.id}/start`).send({ startDate: '2026-11-02', endDate: '2026-11-06' }).expect(200);
      return sp.id as number;
    };
    return { key, boss, dev, lead, viewer, boardId, create, move, board, layout, sprint };
  }

  it('lets a board administrator add, rename, reorder and delete columns on a Scrum board', async () => {
    const s = await scrum();
    const start = await s.board();
    expect(start.columns.map((c) => c.name)).toEqual(['To Do', 'In Progress', 'Done']);
    const [todo, doing, done] = start.columns;

    // Add an empty column, rename another, and put the new one second.
    const added = (await s.lead.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({
      columns: [
        { id: todo.id, name: 'Backlog', statusIds: todo.statuses.map((x) => x.id) },
        { name: 'Review', statusIds: [] },
        { id: doing.id, name: 'Doing', statusIds: doing.statuses.map((x) => x.id), minItems: 1, maxItems: 4 },
        { id: done.id, name: 'Done', statusIds: done.statuses.map((x) => x.id) },
      ],
    }).expect(200)).body;
    expect(added.columns.map((c: Col) => [c.name, c.statuses.length, c.isLast])).toEqual([['Backlog', 1, false], ['Review', 0, false], ['Doing', 1, false], ['Done', 1, true]]);
    expect(added.columns[2]).toMatchObject({ minItems: 1, maxItems: 4 });

    // Reorder: Done first. The last column is now In Progress, and that is what counts as complete.
    const reordered = (await s.lead.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: s.layout([added.columns[3], added.columns[0], added.columns[1], added.columns[2]]) }).expect(200)).body;
    expect(reordered.columns.map((c: Col) => c.name)).toEqual(['Done', 'Backlog', 'Review', 'Doing']);
    expect(reordered.columns.find((c: Col) => c.isLast)!.name).toBe('Doing');
    expect(reordered.columns.map((c: Col) => c.id)).toEqual([added.columns[3].id, added.columns[0].id, added.columns[1].id, added.columns[2].id]);

    // Delete two; their statuses become hidden and the board still has columns.
    const trimmed = (await s.lead.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: s.layout([reordered.columns[1], reordered.columns[3]]) }).expect(200)).body;
    expect(trimmed.columns.map((c: Col) => c.name)).toEqual(['Backlog', 'Doing']);
    expect(trimmed.hiddenStatuses.map((x: { name: string }) => x.name)).toEqual(['Done']);

    // The same rights and rules hold for Administer space; others are refused.
    const current = (await s.board()).columns;
    await s.boss.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: s.layout(current) }).expect(200);
    await s.dev.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: s.layout(trimmed.columns) }).expect(403);
    await s.viewer.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: s.layout(trimmed.columns) }).expect(403);
    await s.boss.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: [] }).expect(400);
    // Simplified mode: one status per column.
    await s.lead.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: [{ id: trimmed.columns[0].id, name: 'All', statusIds: [...trimmed.columns[0].statuses, ...trimmed.columns[1].statuses].map((x: { id: number }) => x.id) }] }).expect(400);
    await s.lead.agent.patch(`/api/v1/boards/${s.boardId}`).send({ columnMode: 'advanced' }).expect(200);
    await s.lead.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: [{ id: trimmed.columns[0].id, name: 'All', statusIds: [...trimmed.columns[0].statuses, ...trimmed.columns[1].statuses].map((x: { id: number }) => x.id) }] }).expect(200);
  });

  it('takes items in a deleted column off the Active sprints board without removing them from the sprint', async () => {
    const s = await scrum();
    const a = await s.create();
    const b = await s.create();
    await s.move(b.key, 'In Progress');
    const sprintId = await s.sprint([a.key, b.key]);
    const data = async (who: Person = s.dev) => (await who.agent.get(`/api/v1/boards/${s.boardId}/data`)).body;
    expect((await data()).columns.flatMap((c: { cards: { key: string }[] }) => c.cards.map((x) => x.key)).sort()).toEqual([a.key, b.key].sort());

    const cols = (await s.board()).columns;
    await s.lead.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: s.layout([cols[0], cols[2]]) }).expect(200);
    const after = await data();
    expect(after.columns.flatMap((c: { cards: { key: string }[] }) => c.cards.map((x) => x.key))).toEqual([a.key]);
    expect(after.hiddenStatusItemCount).toBe(0);
    expect((await data(s.boss)).hiddenStatusItemCount).toBe(1);
    expect((await s.dev.agent.get(`/api/v1/sprints/${sprintId}`)).body.itemCount).toBe(2);
    expect((await s.board()).hiddenStatuses).toMatchObject([{ name: 'In Progress', itemCount: 1 }]);

    // Completing: only the last column counts as done, so a hidden item is open and moves on with the rest.
    const preview = (await s.boss.agent.get(`/api/v1/sprints/${sprintId}/complete-preview`)).body;
    expect(preview).toMatchObject({ lastColumnName: 'Done', completed: 0, open: 2 });
    expect((await s.boss.agent.post(`/api/v1/sprints/${sprintId}/complete`).send({ destination: { type: 'backlog' } }).expect(200)).body).toMatchObject({ completed: 0, moved: 2 });
  });

  it('allows a column with no statuses, and nothing counts as complete while it is the last column', async () => {
    const s = await scrum();
    const a = await s.create();
    await s.move(a.key, 'Done');
    const sprintId = await s.sprint([a.key]);
    expect((await s.boss.agent.get(`/api/v1/sprints/${sprintId}/complete-preview`)).body).toMatchObject({ completed: 1, open: 0 });

    const cols = (await s.board()).columns;
    const saved = (await s.lead.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: [...s.layout(cols), { name: 'Shipped', statusIds: [] }] }).expect(200)).body;
    expect(saved.columns.at(-1)).toMatchObject({ name: 'Shipped', statuses: [], isLast: true });
    const data = (await s.dev.agent.get(`/api/v1/boards/${s.boardId}/data`)).body;
    expect(data.columns.at(-1)).toMatchObject({ name: 'Shipped', count: 0, cards: [], isLast: true });
    expect((await s.boss.agent.get(`/api/v1/sprints/${sprintId}/complete-preview`)).body).toMatchObject({ lastColumnName: 'Shipped', completed: 0, open: 1 });
    // Taking it away restores the old meaning.
    await s.lead.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: s.layout(cols) }).expect(200);
    expect((await s.boss.agent.get(`/api/v1/sprints/${sprintId}/complete-preview`)).body).toMatchObject({ lastColumnName: 'Done', completed: 1 });
  });

  it('keeps unrelated rules: names 1 to 40 characters, WIP limits, one column minimum', async () => {
    const s = await scrum();
    const cols = (await s.board()).columns;
    const bad = (override: Record<string, unknown>) => s.lead.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: s.layout(cols).map((c, i) => (i === 0 ? { ...c, ...override } : c)) });
    expect((await bad({ name: '' })).status).toBe(400);
    expect((await bad({ name: 'x'.repeat(41) })).status).toBe(400);
    expect((await bad({ minItems: 5, maxItems: 2 })).status).toBe(400);
    expect((await bad({ statusIds: [999999] })).status).toBe(400);
    const one = await s.lead.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: s.layout(cols).slice(0, 1) }).expect(200);
    expect(one.body.columns).toHaveLength(1);
  });
});
