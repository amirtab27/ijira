import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Agent, createHarness } from './helpers/harness';

type H = Awaited<ReturnType<typeof createHarness>>;
type Person = { id: number; agent: Agent };
type Job = { id: number; status: string; total: number; done: number; changed: number; skipped: number; failed: number; results: { key: string; outcome: string; reason: string | null }[] };

describe('bulk edit (BE-14, WI-11, P-56)', () => {
  let h: H;
  let admin: Person;

  beforeAll(async () => {
    h = await createHarness();
    admin = await h.person('admin');
  });
  afterAll(() => h.app.close());

  let counter = 0;
  async function space(template: 'kanban' | 'scrum' = 'scrum') {
    const key = h.spaceKey();
    await admin.agent.post('/api/v1/spaces').send({ template, name: key, key }).expect(201);
    await h.legacyAdministrator(admin.agent, key);
    const roles = (await admin.agent.get(`/api/v1/spaces/${key}/roles`)).body.items as { id: number; name: string }[];
    const join = async (role: string): Promise<Person> => {
      const p = await h.person();
      await admin.agent.post(`/api/v1/spaces/${key}/members`).send({ userIds: [p.id], roleId: roles.find((r) => r.name === role)!.id }).expect(204);
      return p;
    };
    const boss = await join('Administrator');
    const dev = await join('Member');
    const viewer = await join('Viewer');
    const types = Object.fromEntries(((await admin.agent.get(`/api/v1/spaces/${key}/work-types`)).body.items as { id: number; name: string }[]).map((t) => [t.name, t.id]));
    const prio = Object.fromEntries(((await admin.agent.get(`/api/v1/spaces/${key}/priorities`)).body.items as { id: number; name: string }[]).map((p) => [p.name, p.id]));
    const boardId = (await admin.agent.get(`/api/v1/spaces/${key}`)).body.boards[0].id as number;
    const create = async (type = 'Task', extra: Record<string, unknown> = {}, who: Person = dev) => (await who.agent.post(`/api/v1/spaces/${key}/work-items`).send({ workTypeId: types[type], summary: `${type} ${++counter}`, ...extra }).expect(201)).body;
    const statusId = async (name: string) => ((await admin.agent.get('/api/v1/statuses').query({ limit: 200 })).body.items as { id: number; name: string }[]).find((s) => s.name === name)!.id;
    return { key, boss, dev, viewer, boardId, types, prio, create, join, statusId };
  }

  async function runJob(who: Person, body: Record<string, unknown>): Promise<Job> {
    const started = await who.agent.post('/api/v1/bulk-edit').send(body).expect(202);
    expect(started.body).toMatchObject({ status: 'running' });
    for (let i = 0; i < 1500; i++) {
      const job = (await who.agent.get(`/api/v1/bulk-edit/jobs/${started.body.id}`).expect(200)).body as Job;
      if (job.status !== 'running') return job;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error('The bulk job did not finish');
  }
  const preview = (who: Person, body: Record<string, unknown>) => who.agent.post('/api/v1/bulk-edit/preview').send(body);

  it('changes the status of many items by the transitions the workflow allows, and reports each', async () => {
    const s = await space('kanban');
    const items = [await s.create(), await s.create(), await s.create()];
    const inProgress = await s.statusId('In Progress');
    const done = await s.statusId('Done');
    const options = (await s.dev.agent.get(`/api/v1/work-items/${items[2].key}/transitions`)).body.items as { transitionId: number; toStatusName: string }[];
    await s.dev.agent.post(`/api/v1/work-items/${items[2].key}/transitions`).send({ transitionId: options.find((t) => t.toStatusName === 'In Progress')!.transitionId }).expect(200);

    const p = (await preview(s.dev, { operation: 'status', keys: items.map((i) => i.key), statusId: inProgress }).expect(200)).body;
    expect(p).toMatchObject({ total: 3, willChange: 2, willSkip: 1 });
    expect(p.items.at(-1)).toEqual({ key: items[2].key, summary: items[2].summary, outcome: 'skip', reason: 'Already in that status.' });

    const job = await runJob(s.dev, { operation: 'status', keys: items.map((i) => i.key), statusId: done });
    expect(job).toMatchObject({ status: 'done', total: 3, done: 3, changed: 3, skipped: 0, failed: 0 });
    expect(job.results.map((r) => r.outcome)).toEqual(['changed', 'changed', 'changed']);
    const after = (await s.dev.agent.get(`/api/v1/work-items/${items[0].key}`)).body;
    expect(after).toMatchObject({ status: { name: 'Done' }, resolution: { name: 'Done' } });
    // Logged as the person, in history.
    const hist = (await s.dev.agent.get(`/api/v1/work-items/${items[0].key}/history`)).body.items as { field: string; actor: { id: number } | null }[];
    expect(hist.find((e) => e.field === 'status')?.actor?.id).toBe(s.dev.id);
  });

  it('checks permission for every item and skips the ones it cannot change', async () => {
    const a = await space();
    const b = await space();
    // The caller can edit in A (Member) but only view in B.
    const roles = (await admin.agent.get(`/api/v1/spaces/${b.key}/roles`)).body.items as { id: number; name: string }[];
    await admin.agent.post(`/api/v1/spaces/${b.key}/members`).send({ userIds: [a.dev.id], roleId: roles.find((r) => r.name === 'Viewer')!.id }).expect(204);
    const mine = await a.create();
    const theirs = await b.create();
    const hidden = await (async () => (await (await space()).create()))();
    const priority = a.prio.High;
    const p = (await preview(a.dev, { operation: 'priority', keys: [mine.key, theirs.key, hidden.key, 'NOPE-1'], priorityId: priority }).expect(200)).body;
    expect(p).toMatchObject({ total: 4, willChange: 1, willSkip: 3 });
    expect(p.items.map((i: { key: string; reason: string | null }) => [i.key, i.reason])).toEqual([
      [mine.key, null],
      [theirs.key, 'No permission to edit.'],
      [hidden.key, 'Not found, or you do not have access.'],
      ['NOPE-1', 'Not found, or you do not have access.'],
    ]);
    const job = await runJob(a.dev, { operation: 'priority', keys: [mine.key, theirs.key, hidden.key], priorityId: priority });
    expect(job).toMatchObject({ changed: 1, skipped: 2, failed: 0 });
    expect((await a.dev.agent.get(`/api/v1/work-items/${mine.key}`)).body.priority.name).toBe('High');
    expect((await admin.agent.get(`/api/v1/work-items/${theirs.key}`)).body.priority.name).toBe('Medium');
    // A priority of another space is skipped with a reason, and a viewer changes nothing.
    const foreign = (await preview(a.dev, { operation: 'priority', keys: [mine.key], priorityId: b.prio.Low }).expect(200)).body;
    expect(foreign.items[0].reason).toBe("That priority isn't in this work item's space.");
    expect((await preview(a.viewer, { operation: 'priority', keys: [mine.key], priorityId: priority }).expect(200)).body.items[0].reason).toBe('No permission to edit.');
  });

  it('assigns only people who are members of each item\'s space (P-53)', async () => {
    const a = await space();
    const b = await space();
    const person = await a.join('Member');
    const roles = (await admin.agent.get(`/api/v1/spaces/${b.key}/roles`)).body.items as { id: number; name: string }[];
    await admin.agent.post(`/api/v1/spaces/${b.key}/members`).send({ userIds: [a.dev.id], roleId: roles.find((r) => r.name === 'Member')!.id }).expect(204);
    const inA = await a.create();
    const inB = await b.create();
    const p = (await preview(a.dev, { operation: 'assignee', keys: [inA.key, inB.key], assigneeId: person.id }).expect(200)).body;
    expect(p.items.map((i: { reason: string | null }) => i.reason)).toEqual([null, expect.stringMatching(/ isn't a member of /)]);
    const job = await runJob(a.dev, { operation: 'assignee', keys: [inA.key, inB.key], assigneeId: person.id });
    expect(job).toMatchObject({ changed: 1, skipped: 1 });
    expect((await a.dev.agent.get(`/api/v1/work-items/${inA.key}`)).body.assignee.id).toBe(person.id);
    // Unassign, and already unassigned is skipped.
    expect((await runJob(a.dev, { operation: 'assignee', keys: [inA.key, inB.key], assigneeId: null })).results.map((r) => r.outcome)).toEqual(['changed', 'skipped']);
  });

  it('adds, replaces and removes labels', async () => {
    const s = await space();
    const one = await s.create('Task', { labels: ['a', 'b'] });
    const two = await s.create('Task', { labels: ['c'] });
    const keys = [one.key, two.key];
    const labels = async (k: string) => (await s.dev.agent.get(`/api/v1/work-items/${k}`)).body.labels;
    expect((await runJob(s.dev, { operation: 'labels', keys, labelMode: 'add', labels: ['b', 'z'] })).results.map((r) => r.outcome)).toEqual(['changed', 'changed']);
    expect([await labels(one.key), await labels(two.key)]).toEqual([['a', 'b', 'z'], ['b', 'c', 'z']]);
    expect((await runJob(s.dev, { operation: 'labels', keys, labelMode: 'remove', labels: ['z', 'nothing'] })).changed).toBe(2);
    expect((await runJob(s.dev, { operation: 'labels', keys, labelMode: 'replace', labels: ['b'] })).changed).toBe(2);
    expect([await labels(one.key), await labels(two.key)]).toEqual([['b'], ['b']]);
    const again = await runJob(s.dev, { operation: 'labels', keys, labelMode: 'replace', labels: ['b'] });
    expect(again).toMatchObject({ changed: 0, skipped: 2 });
    expect(again.results[0].reason).toBe('No change.');
    await s.dev.agent.post('/api/v1/bulk-edit/preview').send({ operation: 'labels', keys, labelMode: 'add' }).expect(400);
    await s.dev.agent.post('/api/v1/bulk-edit/preview').send({ operation: 'labels', keys, labels: ['x'] }).expect(400);
  });

  it('moves items between sprints and the backlog with Manage sprints only (P-50), skipping sub-tasks, epics and other spaces', async () => {
    const s = await space();
    const other = await space();
    const story = await s.create('Story');
    const sub = await s.create('Sub-task', { parentKey: story.key });
    const epic = await s.create('Epic');
    const task = await s.create('Task');
    const sp = (await s.boss.agent.post(`/api/v1/boards/${s.boardId}/sprints`).send({}).expect(201)).body;
    const foreign = (await other.boss.agent.post(`/api/v1/boards/${other.boardId}/sprints`).send({}).expect(201)).body;
    const keys = [story.key, sub.key, epic.key, task.key];

    // A developer lacks Manage sprints.
    expect((await preview(s.dev, { operation: 'sprint', keys, sprintId: sp.id }).expect(200)).body.items.every((i: { reason: string | null }) => i.reason === 'No permission to manage sprints.')).toBe(true);
    const p = (await preview(s.boss, { operation: 'sprint', keys, sprintId: sp.id }).expect(200)).body;
    expect(Object.fromEntries(p.items.map((i: { key: string; reason: string | null }) => [i.key, i.reason]))).toEqual({
      [story.key]: null, [task.key]: null, [sub.key]: 'A sub-task goes with its parent.', [epic.key]: 'Epics are not placed in sprints.',
    });
    expect((await runJob(s.boss, { operation: 'sprint', keys, sprintId: sp.id })).changed).toBe(2);
    expect((await s.dev.agent.get(`/api/v1/work-items/${sub.key}`)).body.sprint).toMatchObject({ id: sp.id });
    expect((await preview(s.boss, { operation: 'sprint', keys: [task.key], sprintId: sp.id }).expect(200)).body.items[0].reason).toBe('Already in this sprint.');
    expect((await preview(s.boss, { operation: 'sprint', keys: [task.key], sprintId: foreign.id }).expect(200)).body.items[0].reason).toBe("Not in this sprint's space.");
    // Backlog.
    expect((await runJob(s.boss, { operation: 'sprint', keys: [story.key, task.key], sprintId: null })).changed).toBe(2);
    expect((await s.dev.agent.get(`/api/v1/work-items/${task.key}`)).body.sprint).toBeNull();
    expect((await preview(s.boss, { operation: 'sprint', keys: [task.key], sprintId: null }).expect(200)).body.items[0].reason).toBe('Already in the backlog.');
  });

  it('deletes with Delete permission and leaves the rest', async () => {
    const s = await space();
    const [a, b] = [await s.create(), await s.create()];
    expect((await preview(s.dev, { operation: 'delete', keys: [a.key, b.key] }).expect(200)).body).toMatchObject({ willChange: 0, willSkip: 2 });
    const job = await runJob(s.boss, { operation: 'delete', keys: [a.key] });
    expect(job).toMatchObject({ changed: 1 });
    await s.dev.agent.get(`/api/v1/work-items/${a.key}`).expect(404);
    await s.dev.agent.get(`/api/v1/work-items/${b.key}`).expect(200);
  });

  it('selects by query or saved filter, and refuses over 1,000 with BULK_TOO_MANY', async () => {
    const s = await space();
    const bug = await s.create('Bug', { labels: ['pick'] });
    await s.create('Task');
    const job = await runJob(s.dev, { operation: 'priority', query: `space = ${s.key} AND labels = pick`, priorityId: s.prio.Low });
    expect(job).toMatchObject({ total: 1, changed: 1 });
    expect((await s.dev.agent.get(`/api/v1/work-items/${bug.key}`)).body.priority.name).toBe('Low');
    const filter = (await s.dev.agent.post('/api/v1/filters').send({ name: 'Pick', query: 'labels = pick' }).expect(201)).body;
    expect((await preview(s.dev, { operation: 'priority', filterId: filter.id, priorityId: s.prio.High }).expect(200)).body.total).toBe(1);
    await preview(s.dev, { operation: 'priority', query: `type = Epic AND space = ${s.key}`, priorityId: s.prio.High }).expect(400);
    await preview(s.dev, { operation: 'priority', priorityId: s.prio.High }).expect(400);
    await preview(s.dev, { operation: 'priority', keys: [bug.key], query: '', priorityId: s.prio.High }).expect(400);
    await preview(s.dev, { operation: 'nonsense', keys: [bug.key] }).expect(400);
    await preview(s.dev, { operation: 'priority', keys: [], priorityId: s.prio.High }).expect(400);
    const many = Array.from({ length: 1001 }, (_, i) => `${s.key}-${i + 1}`);
    const over = await preview(s.dev, { operation: 'priority', keys: many, priorityId: s.prio.High }).expect(400);
    expect(over.body.code).toBe('BULK_TOO_MANY');
  });

  it('keeps jobs private, one running at a time, and checks again when the change is made', async () => {
    const s = await space();
    const [a, b] = [await s.create(), await s.create()];
    const started = await s.dev.agent.post('/api/v1/bulk-edit').send({ operation: 'priority', keys: [a.key, b.key], priorityId: s.prio.High }).expect(202);
    await s.boss.agent.get(`/api/v1/bulk-edit/jobs/${started.body.id}`).expect(404);
    await h.http().get(`/api/v1/bulk-edit/jobs/${started.body.id}`).expect(401);
    // Wait for it, then a new one is allowed.
    for (let i = 0; i < 100; i++) {
      if ((await s.dev.agent.get(`/api/v1/bulk-edit/jobs/${started.body.id}`)).body.status !== 'running') break;
      await new Promise((r) => setTimeout(r, 50));
    }
    expect((await runJob(s.dev, { operation: 'priority', keys: [a.key], priorityId: s.prio.Low })).changed).toBe(1);
    // Rights lost between preview and confirm: the dev becomes a viewer, so nothing changes.
    const roles = (await admin.agent.get(`/api/v1/spaces/${s.key}/roles`)).body.items as { id: number; name: string }[];
    expect((await preview(s.dev, { operation: 'priority', keys: [a.key], priorityId: s.prio.High }).expect(200)).body.willChange).toBe(1);
    await admin.agent.patch(`/api/v1/spaces/${s.key}/members/${s.dev.id}`).send({ roleId: roles.find((r) => r.name === 'Viewer')!.id }).expect(204);
    const job = await runJob(s.dev, { operation: 'priority', keys: [a.key], priorityId: s.prio.High });
    expect(job).toMatchObject({ changed: 0, skipped: 1 });
    expect(job.results[0].reason).toBe('No permission to edit.');
  });

  it('handles 1,000 work items in one job and reports progress', async () => {
    const s = await space('kanban');
    const sp = (await h.db.selectFrom('spaces').select('id').where('key', '=', s.key).executeTakeFirstOrThrow()).id;
    const taskType = s.types.Task;
    const status = await h.db.selectFrom('statuses').select('id').where('name', '=', 'To Do').executeTakeFirstOrThrow();
    await h.db.executeQuery({
      sql: `INSERT INTO work_items (space_id, number, key, type_id, summary, status_id, priority_id, reporter_id, rank)
            SELECT $1::int, g, $2 || '-' || g, $3::int, 'Bulk ' || g, $4::int, $5::int, $6::int, lpad(to_hex(g), 8, '0') || 'i' FROM generate_series(1, 1000) g`,
      parameters: [sp, s.key, taskType, status.id, s.prio.Medium, s.dev.id],
      query: { kind: 'RawNode' } as never,
      queryId: { queryId: 'bulk-seed' } as never,
    } as never);
    await h.db.updateTable('spaces').set({ next_number: 1001 }).where('id', '=', sp).execute();
    const keys = Array.from({ length: 1000 }, (_, i) => `${s.key}-${i + 1}`);
    const started = Date.now();
    const p = (await preview(s.dev, { operation: 'priority', keys, priorityId: s.prio.High }).expect(200)).body;
    const previewMs = Date.now() - started;
    expect(p).toMatchObject({ total: 1000, willChange: 1000 });
    const job = await runJob(s.dev, { operation: 'priority', keys, priorityId: s.prio.High });
    console.log(`1,000 items: preview ${previewMs} ms, job ${Date.now() - started - previewMs} ms`);
    expect(job).toMatchObject({ status: 'done', total: 1000, done: 1000, changed: 1000, skipped: 0, failed: 0 });
    expect(job.results).toHaveLength(1000);
    const high = await h.db.selectFrom('work_items').select('id').where('space_id', '=', sp).where('priority_id', '=', s.prio.High).execute();
    expect(high).toHaveLength(1000);
  }, 180_000);
});
