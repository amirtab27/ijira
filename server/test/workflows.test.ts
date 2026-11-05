import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Agent, createHarness } from './helpers/harness';

type H = Awaited<ReturnType<typeof createHarness>>;
type Status = { id: number; name: string; category: string; isFinal: boolean };

describe('statuses, workflows and transitions (BE-3)', () => {
  let h: H;
  let admin: { id: number; agent: Agent };
  let defaults: Record<string, Status>;
  let resolutions: Record<string, number>;
  let defaultWorkflowId: number;

  beforeAll(async () => {
    h = await createHarness();
    admin = await h.person('admin');
    const list = (await admin.agent.get('/api/v1/statuses').query({ limit: 200 }).expect(200)).body.items as Status[];
    defaults = Object.fromEntries(list.filter((s) => ['To Do', 'In Progress', 'Done'].includes(s.name)).map((s) => [s.name, s]));
    resolutions = Object.fromEntries((await admin.agent.get('/api/v1/resolutions')).body.items.map((r: { id: number; name: string }) => [r.name, r.id]));
    defaultWorkflowId = (await admin.agent.get('/api/v1/workflows')).body.items.find((w: { isTemplate: boolean }) => w.isTemplate).id;
  });
  afterAll(() => h.app.close());

  let statusCounter = 0;
  async function status(category: 'todo' | 'in_progress' | 'done', isFinal = false): Promise<Status> {
    const res = await admin.agent.post('/api/v1/statuses').send({ name: `S${Date.now()}-${++statusCounter}`, category, isFinal }).expect(201);
    return res.body;
  }

  async function space() {
    const key = h.spaceKey();
    await admin.agent.post('/api/v1/spaces').send({ template: 'kanban', name: key, key }).expect(201);
    const types = (await admin.agent.get(`/api/v1/spaces/${key}/work-types`)).body.items as { id: number; name: string }[];
    const join = async (roleName: string) => {
      const roles = (await admin.agent.get(`/api/v1/spaces/${key}/roles`)).body.items as { id: number; name: string }[];
      const p = await h.person();
      const roleId = roles.find((r) => r.name === roleName)!.id;
      await admin.agent.post(`/api/v1/spaces/${key}/members`).send({ userIds: [p.id], roleId }).expect(204);
      return p;
    };
    return { key, typeId: (name: string) => types.find((t) => t.name === name)!.id, join };
  }

  async function itemRow(id: number) {
    return h.db.selectFrom('work_items').select(['status_id', 'resolution_id', 'resolved_at', 'assignee_id']).where('id', '=', id).executeTakeFirstOrThrow();
  }

  /** A published workflow from a definition, via create, draft and publish. */
  async function workflow(statuses: { statusId: number; isInitial?: boolean }[], transitions: Record<string, unknown>[]): Promise<number> {
    const created = (await admin.agent.post('/api/v1/workflows').send({ name: `W${Date.now()}-${++statusCounter}` }).expect(201)).body;
    await admin.agent.put(`/api/v1/workflows/${created.id}/draft`).send({ baseVersion: 0, statuses, transitions }).expect(200);
    await admin.agent.post(`/api/v1/workflows/${created.id}/publish`).send({}).expect(200);
    return created.id;
  }

  async function useWorkflow(key: string, typeId: number, workflowId: number) {
    await admin.agent.put(`/api/v1/spaces/${key}/work-types/${typeId}/workflow`).send({ workflowId }).expect(204);
  }

  it('gives a User 403 on every operation marked site admins only (US-05, N-SEC)', async () => {
    const { buildOpenApi } = await import('../src/openapi/document');
    const user = await h.person();
    let checked = 0;
    for (const [path, item] of Object.entries(buildOpenApi(h.app).paths)) {
      for (const [method, op] of Object.entries(item as Record<string, { summary?: string }>)) {
        if (!op.summary?.includes('Site admins only')) continue;
        const url = path.replace(/\{[^}]+\}/g, '1');
        const res = await (user.agent as unknown as Record<string, (p: string) => { send: (b: object) => Promise<{ status: number; body: { code: string } }> }>)[method](url).send({});
        expect(res.status, `${method} ${path}`).toBe(403);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(20);
  });

  describe('statuses (WF-01, WF-02, P-21, P-24, Q6)', () => {
    it('seeds To Do, In Progress and Done, only Done final, readable by anyone signed in', async () => {
      const user = await h.person();
      // Other test files add statuses to this shared database, so look at the three seeded ones only.
      const items = ((await user.agent.get('/api/v1/statuses').query({ limit: 200 }).expect(200)).body.items as (Status & { usage: unknown })[]).filter((x) => ['To Do', 'In Progress', 'Done'].includes(x.name));
      expect(items.slice(0, 3).map((s) => [s.name, s.category, s.isFinal, s.usage])).toEqual([
        ['To Do', 'todo', false, null],
        ['In Progress', 'in_progress', false, null],
        ['Done', 'done', true, null],
      ]);
      const asAdmin = (await admin.agent.get('/api/v1/statuses').query({ search: 'Done' })).body.items[0];
      expect(asAdmin.usage).toMatchObject({ workflowNames: expect.arrayContaining(['Default workflow']) });
    });

    it('is managed by site admins only; names are unique ignoring case; not final by default', async () => {
      const user = await h.person();
      await user.agent.post('/api/v1/statuses').send({ name: 'Nope', category: 'todo' }).expect(403);
      const s = (await admin.agent.post('/api/v1/statuses').send({ name: 'Code Review', category: 'in_progress' }).expect(201)).body;
      expect(s.isFinal).toBe(false);
      expect((await admin.agent.post('/api/v1/statuses').send({ name: 'code review', category: 'todo' }).expect(409)).body.code).toBe('NAME_TAKEN');
      const renamed = (await admin.agent.patch(`/api/v1/statuses/${s.id}`).send({ name: 'Peer Review' }).expect(200)).body;
      expect(renamed).toMatchObject({ category: 'in_progress', isFinal: false });
    });

    it('lets only Done-category statuses be final (Q6)', async () => {
      await admin.agent.post('/api/v1/statuses').send({ name: `Odd${Date.now()}`, category: 'in_progress', isFinal: true }).expect(400);
      const closed = await status('done', true);
      expect((await admin.agent.patch(`/api/v1/statuses/${closed.id}`).send({ category: 'in_progress' }).expect(409)).body.code).toBe('FINAL_STATUS_CATEGORY');
      await admin.agent.patch(`/api/v1/statuses/${closed.id}`).send({ isFinal: false, category: 'in_progress' }).expect(200);
    });

    it('recalculates items at once when the final flag changes, with history (P-24)', async () => {
      const qaPass = await status('done');
      const { key, typeId } = await space();
      const wf = await workflow(
        [{ statusId: defaults['To Do'].id, isInitial: true }, { statusId: qaPass.id }],
        [{ fromStatusId: null, toStatusId: qaPass.id, name: 'Pass' }, { fromStatusId: null, toStatusId: defaults['To Do'].id, name: 'Reopen' }],
      );
      await useWorkflow(key, typeId('Task'), wf);
      const a = await h.item(key, 'Task', qaPass.name);
      const b = await h.item(key, 'Task', qaPass.name);
      expect((await itemRow(a.id)).resolution_id).toBeNull();

      expect((await admin.agent.get(`/api/v1/statuses/${qaPass.id}/usage`).expect(200)).body).toMatchObject({ itemCount: 2, workflowCount: 1 });
      await admin.agent.patch(`/api/v1/statuses/${qaPass.id}`).send({ isFinal: true }).expect(200);
      for (const item of [a, b]) {
        const row = await itemRow(item.id);
        expect(row.resolution_id).toBe(resolutions.Done);
        expect(row.resolved_at).toBeInstanceOf(Date);
      }
      await admin.agent.patch(`/api/v1/statuses/${qaPass.id}`).send({ isFinal: false }).expect(200);
      expect(await itemRow(a.id)).toMatchObject({ resolution_id: null, resolved_at: null });
      const history = await h.db.selectFrom('history').select(['field', 'old_value', 'new_value', 'user_id']).where('work_item_id', '=', a.id).orderBy('id').execute();
      expect(history).toEqual([
        { field: 'resolution', old_value: null, new_value: 'Done', user_id: admin.id },
        { field: 'resolution', old_value: 'Done', new_value: null, user_id: admin.id },
      ]);
    });

    it('refuses to delete a status in use, even a default one', async () => {
      expect((await admin.agent.delete(`/api/v1/statuses/${defaults.Done.id}`).expect(409)).body.code).toBe('STATUS_IN_USE');
      const unused = await status('todo');
      await admin.agent.delete(`/api/v1/statuses/${unused.id}`).expect(204);
      await admin.agent.post('/api/v1/statuses').send({ name: unused.name, category: 'todo' }).expect(201);
    });
  });

  describe('workflows (WF-03, WF-05, WF-06, Q7, Q8)', () => {
    it('has the default locked, any to any; copying it gives a published, editable workflow', async () => {
      const wf = (await admin.agent.get(`/api/v1/workflows/${defaultWorkflowId}`).expect(200)).body;
      expect(wf).toMatchObject({ isTemplate: true, version: 1, canEdit: false, draft: null });
      expect(wf.published.transitions.map((t: { fromStatusId: null; name: string }) => [t.fromStatusId, t.name])).toEqual([[null, 'To Do'], [null, 'In Progress'], [null, 'Done']]);
      for (const call of [
        () => admin.agent.put(`/api/v1/workflows/${defaultWorkflowId}/draft`).send({ baseVersion: 1, statuses: [], transitions: [] }),
        () => admin.agent.patch(`/api/v1/workflows/${defaultWorkflowId}`).send({ name: 'Mine' }),
        () => admin.agent.delete(`/api/v1/workflows/${defaultWorkflowId}`),
      ]) {
        expect((await call().expect(409)).body.code).toBe('WORKFLOW_LOCKED');
      }
      const copy = (await admin.agent.post(`/api/v1/workflows/${defaultWorkflowId}/copy`).send({ name: `Copy of Default ${Date.now()}` }).expect(201)).body;
      expect(copy).toMatchObject({ isTemplate: false, version: 1, canEdit: true, statusCount: 3 });
    });

    it('is edited by site admins only; space admins pick per work type (Q7)', async () => {
      const { key, typeId, join } = await space();
      const spaceAdmin = await join('Administrator');
      await spaceAdmin.agent.post('/api/v1/workflows').send({ name: 'Mine' }).expect(403);
      await spaceAdmin.agent.get(`/api/v1/workflows/${defaultWorkflowId}`).expect(200);
      const copy = (await admin.agent.post(`/api/v1/workflows/${defaultWorkflowId}/copy`).send({ name: `Pick ${Date.now()}` })).body;
      await spaceAdmin.agent.put(`/api/v1/workflows/${copy.id}/draft`).send({ baseVersion: 1, statuses: [], transitions: [] }).expect(403);
      await spaceAdmin.agent.put(`/api/v1/spaces/${key}/work-types/${typeId('Bug')}/workflow`).send({ workflowId: copy.id }).expect(204);
      const viewer = await join('Viewer');
      await viewer.agent.put(`/api/v1/spaces/${key}/work-types/${typeId('Bug')}/workflow`).send({ workflowId: defaultWorkflowId }).expect(403);
    });

    it('keeps one shared draft: stale drafts are refused, and unpublished workflows cannot be assigned', async () => {
      const created = (await admin.agent.post('/api/v1/workflows').send({ name: `Draft ${Date.now()}`, description: 'Testing' }).expect(201)).body;
      expect(created).toMatchObject({ version: 0, hasDraft: true });
      expect(created.draft.statuses.map((s: { name: string; isInitial: boolean }) => [s.name, s.isInitial])).toEqual([['To Do', true]]);

      const { key, typeId } = await space();
      const refused = await admin.agent.put(`/api/v1/spaces/${key}/work-types/${typeId('Task')}/workflow`).send({ workflowId: created.id }).expect(400);
      expect(refused.body.code).toBe('WORKFLOW_NOT_AVAILABLE');

      const def = {
        statuses: [{ statusId: defaults['To Do'].id, isInitial: true }, { statusId: defaults.Done.id }],
        transitions: [{ fromStatusId: defaults['To Do'].id, toStatusId: defaults.Done.id, name: 'Finish' }],
      };
      await admin.agent.put(`/api/v1/workflows/${created.id}/draft`).send({ baseVersion: 0, ...def }).expect(200);
      await admin.agent.post(`/api/v1/workflows/${created.id}/publish`).send({}).expect(200);
      expect((await admin.agent.put(`/api/v1/workflows/${created.id}/draft`).send({ baseVersion: 0, ...def }).expect(409)).body.code).toBe('WORKFLOW_CHANGED');

      // A draft saved, then someone publishes another: the first is stale and can't publish.
      await admin.agent.put(`/api/v1/workflows/${created.id}/draft`).send({ baseVersion: 1, ...def }).expect(200);
      await h.db.updateTable('workflows').set({ version: 2 }).where('id', '=', created.id).execute();
      const wf = (await admin.agent.get(`/api/v1/workflows/${created.id}`)).body;
      expect(wf.draft.stale).toBe(true);
      expect((await admin.agent.post(`/api/v1/workflows/${created.id}/publish`).send({}).expect(409)).body.code).toBe('WORKFLOW_CHANGED');
      await admin.agent.delete(`/api/v1/workflows/${created.id}/draft`).expect(204);
      expect((await admin.agent.post(`/api/v1/workflows/${created.id}/publish`).send({}).expect(409)).body.code).toBe('NO_DRAFT');
    });

    it('checks the definition: start status, reachability, P-21 on set-resolution, references', async () => {
      const created = (await admin.agent.post('/api/v1/workflows').send({ name: `Checks ${Date.now()}` })).body;
      const todo = defaults['To Do'].id;
      const prog = defaults['In Progress'].id;
      const save = (body: object) => admin.agent.put(`/api/v1/workflows/${created.id}/draft`).send({ baseVersion: 0, ...body });

      const nonFinal = await save({ statuses: [{ statusId: todo, isInitial: true }, { statusId: prog }], transitions: [{ fromStatusId: todo, toStatusId: prog, name: 'Go', postFunctions: { setResolutionId: resolutions["Won't Do"] } }] }).expect(400);
      expect(nonFinal.body.fieldErrors[0]).toMatchObject({ field: 'transitions.0.postFunctions.setResolutionId', message: expect.stringContaining("isn't final") });
      await save({ statuses: [{ statusId: todo }], transitions: [{ fromStatusId: todo, toStatusId: todo, name: 'Loop' }] }).expect(400);
      await save({ statuses: [{ statusId: todo }], transitions: [{ fromStatusId: todo, toStatusId: prog, name: 'Out' }] }).expect(400);
      await save({ statuses: [{ statusId: todo }], transitions: [{ id: 999999, fromStatusId: null, toStatusId: todo, name: 'Foreign' }] }).expect(400);

      // Lenient while drafting, strict at publish.
      await save({ statuses: [{ statusId: todo }, { statusId: prog }], transitions: [] }).expect(200);
      let res = await admin.agent.post(`/api/v1/workflows/${created.id}/publish`).send({}).expect(400);
      expect(res.body.fieldErrors.map((e: { message: string }) => e.message)).toEqual(['Set a start status.']);
      await save({ statuses: [{ statusId: todo, isInitial: true }, { statusId: prog }], transitions: [] }).expect(200);
      res = await admin.agent.post(`/api/v1/workflows/${created.id}/publish`).send({}).expect(400);
      expect(res.body.fieldErrors.map((e: { message: string }) => e.message)).toEqual(["In Progress can't be reached."]);
      // Two transitions may join one pair.
      await save({
        statuses: [{ statusId: todo, isInitial: true }, { statusId: prog }],
        transitions: [{ fromStatusId: todo, toStatusId: prog, name: 'Start' }, { fromStatusId: todo, toStatusId: prog, name: 'Start urgently' }],
      }).expect(200);
      await admin.agent.post(`/api/v1/workflows/${created.id}/publish`).send({}).expect(200);
    });

    it('migrates items when a published status is removed, against the counts seen (WF-06)', async () => {
      const review = await status('in_progress');
      const { key, typeId } = await space();
      const todo = defaults['To Do'].id;
      const done = defaults.Done.id;
      const def = [{ statusId: todo, isInitial: true }, { statusId: review.id }, { statusId: done }];
      const anyTo = (id: number, name: string) => ({ fromStatusId: null, toStatusId: id, name });
      const wf = await workflow(def, [anyTo(todo, 'To Do'), anyTo(review.id, 'Review'), anyTo(done, 'Done')]);
      await useWorkflow(key, typeId('Task'), wf);
      await useWorkflow(key, typeId('Bug'), wf);
      const tasks = [await h.item(key, 'Task', review.name), await h.item(key, 'Task', review.name)];
      const bug = await h.item(key, 'Bug', review.name);

      const current = (await admin.agent.get(`/api/v1/workflows/${wf}`)).body;
      const keep = current.published.transitions.filter((t: { toStatusId: number }) => t.toStatusId !== review.id);
      await admin.agent.put(`/api/v1/workflows/${wf}/draft`).send({ baseVersion: 1, statuses: [def[0], def[2]], transitions: keep }).expect(200);
      const impact = (await admin.agent.post(`/api/v1/workflows/${wf}/draft/impact`).expect(200)).body;
      expect(impact.requiredMappings.map((r: { workTypeName: string; itemCount: number; spaceKey: string }) => [r.workTypeName, r.itemCount, r.spaceKey])).toEqual([
        ['Task', 2, key],
        ['Bug', 1, key],
      ]);
      expect(impact.boards[0]).toMatchObject({ spaceKey: key, statusIds: expect.arrayContaining([todo, done]) });

      const missing = await admin.agent.post(`/api/v1/workflows/${wf}/publish`).send({}).expect(409);
      expect(missing.body.code).toBe('MIGRATION_REQUIRED');
      expect(missing.body.fieldErrors).toHaveLength(2);
      const mappings = [
        { fromStatusId: review.id, workTypeId: typeId('Task'), toStatusId: done, itemCount: 2 },
        { fromStatusId: review.id, workTypeId: typeId('Bug'), toStatusId: todo, itemCount: 0 },
      ];
      expect((await admin.agent.post(`/api/v1/workflows/${wf}/publish`).send({ mappings }).expect(409)).body.code).toBe('MIGRATION_COUNTS_CHANGED');
      const bad = [...mappings.slice(0, 1), { ...mappings[1], toStatusId: review.id, itemCount: 1 }];
      await admin.agent.post(`/api/v1/workflows/${wf}/publish`).send({ mappings: bad }).expect(400);
      mappings[1].itemCount = 1;
      const published = (await admin.agent.post(`/api/v1/workflows/${wf}/publish`).send({ mappings }).expect(200)).body;
      expect(published).toMatchObject({ version: 2, draft: null, statusCount: 2 });
      // Kept transitions keep their ids.
      expect(published.published.transitions.map((t: { id: number }) => t.id)).toEqual(keep.map((t: { id: number }) => t.id));

      for (const t of tasks) {
        expect(await itemRow(t.id)).toMatchObject({ status_id: done, resolution_id: resolutions.Done });
      }
      expect(await itemRow(bug.id)).toMatchObject({ status_id: todo, resolution_id: null });
      const history = await h.db.selectFrom('history').select(['field', 'old_value', 'new_value']).where('work_item_id', '=', tasks[0].id).orderBy('id').execute();
      expect(history).toEqual([
        { field: 'status', old_value: review.name, new_value: 'Done' },
        { field: 'resolution', old_value: null, new_value: 'Done' },
      ]);
      const log = await h.db.selectFrom('audit_log').select('detail').where('action', '=', 'workflow.publish').where('entity_id', '=', String(wf)).orderBy('id', 'desc').executeTakeFirstOrThrow();
      expect(log.detail).toMatchObject({ version: 2, itemsMigrated: 3 });
    });

    it('migrates a work type\'s items when its workflow changes (WF-06)', async () => {
      const closed = await status('done', true);
      const { key, typeId } = await space();
      const wf = await workflow([{ statusId: defaults['To Do'].id, isInitial: true }, { statusId: closed.id }], [{ fromStatusId: null, toStatusId: closed.id, name: 'Close' }]);
      const inProgress = await h.item(key, 'Story', 'In Progress');
      const done = await h.item(key, 'Story', 'Done');
      const doneBefore = await itemRow(done.id);

      const impact = (await admin.agent.post(`/api/v1/spaces/${key}/work-types/${typeId('Story')}/workflow/impact`).send({ workflowId: wf }).expect(200)).body;
      expect(impact.requiredMappings.map((r: { statusName: string; itemCount: number }) => [r.statusName, r.itemCount])).toEqual([['In Progress', 1], ['Done', 1]]);
      await admin.agent.put(`/api/v1/spaces/${key}/work-types/${typeId('Story')}/workflow`).send({ workflowId: wf }).expect(409);
      await admin.agent
        .put(`/api/v1/spaces/${key}/work-types/${typeId('Story')}/workflow`)
        .send({
          workflowId: wf,
          mappings: [
            { fromStatusId: defaults['In Progress'].id, workTypeId: typeId('Story'), toStatusId: defaults['To Do'].id, itemCount: 1 },
            { fromStatusId: defaults.Done.id, workTypeId: typeId('Story'), toStatusId: closed.id, itemCount: 1 },
          ],
        })
        .expect(204);
      expect((await itemRow(inProgress.id)).status_id).toBe(defaults['To Do'].id);
      // Final to final keeps the first resolved time (P-21).
      const after = await itemRow(done.id);
      expect(after).toMatchObject({ status_id: closed.id, resolution_id: resolutions.Done });
      expect(after.resolved_at).toEqual(doneBefore.resolved_at);
    });
  });

  describe('transitions (WF-04, WF-05, P-21)', () => {
    it('follows the default workflow: any to any, resolution on Done only, cleared on leaving', async () => {
      const { key, join } = await space();
      const dev = await join('Member');
      const item = await h.item(key, 'Task', 'To Do');
      const options = (await dev.agent.get(`/api/v1/work-items/${item.key}/transitions`).expect(200)).body.items;
      expect(options.map((o: { name: string; fromAny: boolean }) => [o.name, o.fromAny])).toEqual([['In Progress', true], ['Done', true]]);
      const to = (name: string) => options.find((o: { name: string }) => o.name === name).transitionId;

      let res = await dev.agent.post(`/api/v1/work-items/${item.key}/transitions`).send({ transitionId: to('In Progress') }).expect(200);
      expect(res.body).toMatchObject({ statusId: defaults['In Progress'].id, resolutionId: null, resolvedAt: null });
      await dev.agent.post(`/api/v1/work-items/${item.key}/transitions`).send({ transitionId: to('In Progress') }).expect(409);
      res = await dev.agent.post(`/api/v1/work-items/${item.key}/transitions`).send({ transitionId: to('Done'), resolutionId: resolutions.Duplicate }).expect(200);
      expect(res.body).toMatchObject({ statusId: defaults.Done.id, resolutionId: resolutions.Duplicate });
      expect(res.body.resolvedAt).not.toBeNull();

      const back = (await dev.agent.get(`/api/v1/work-items/${item.key}/transitions`)).body.items.find((o: { name: string }) => o.name === 'To Do');
      await dev.agent.post(`/api/v1/work-items/${item.key}/transitions`).send({ transitionId: back.transitionId, resolutionId: resolutions.Done }).expect(400);
      res = await dev.agent.post(`/api/v1/work-items/${item.key}/transitions`).send({ transitionId: back.transitionId }).expect(200);
      expect(res.body).toMatchObject({ resolutionId: null, resolvedAt: null });
    });

    it('enforces Browse and Transition permissions', async () => {
      const { key, join } = await space();
      const viewer = await join('Viewer');
      const outsider = await h.person();
      const item = await h.item(key, 'Task', 'To Do');
      expect((await viewer.agent.get(`/api/v1/work-items/${item.key}/transitions`).expect(200)).body.items).toEqual([]);
      const anyId = (await h.db.selectFrom('workflow_transitions').select('id').where('workflow_id', '=', defaultWorkflowId).executeTakeFirstOrThrow()).id;
      await viewer.agent.post(`/api/v1/work-items/${item.key}/transitions`).send({ transitionId: anyId }).expect(403);
      await outsider.agent.get(`/api/v1/work-items/${item.key}/transitions`).expect(404);
      await outsider.agent.post(`/api/v1/work-items/${item.key}/transitions`).send({ transitionId: anyId }).expect(404);
      await admin.agent.get('/api/v1/work-items/NOPE-1/transitions').expect(404);
    });

    it('runs conditions, validators and post-functions (fixtures; none seeded, P-26)', async () => {
      const qa = await status('in_progress');
      const closed = await status('done', true);
      const { key, typeId, join } = await space();
      await admin.agent.post(`/api/v1/spaces/${key}/roles`).send({ name: 'QA' }).expect(201);
      const scheme = (await admin.agent.get(`/api/v1/spaces/${key}/permissions`)).body;
      const qaRole = scheme.roles.find((r: { name: string }) => r.name === 'QA').id;
      const grants = scheme.grants.map((g: { permission: string; roleIds: number[] }) =>
        ['browse_space', 'transition_items'].includes(g.permission) ? { ...g, roleIds: [...g.roleIds, qaRole] } : g,
      );
      await admin.agent.put(`/api/v1/spaces/${key}/permissions`).send({ grants }).expect(200);
      const dev = await join('Member');
      const tester = await join('QA');

      const todo = defaults['To Do'].id;
      const wf = await workflow(
        [{ statusId: todo, isInitial: true }, { statusId: qa.id }, { statusId: closed.id }],
        [
          { fromStatusId: todo, toStatusId: qa.id, name: 'Send to QA', conditions: { assigneeOnly: true }, postFunctions: { assignToReporter: true } },
          { fromStatusId: qa.id, toStatusId: closed.id, name: 'Pass', conditions: { roles: ['QA'] }, validators: { requiredFields: ['due_date'], requireComment: true }, postFunctions: { clearAssignee: true } },
          { fromStatusId: qa.id, toStatusId: closed.id, name: "Won't do", postFunctions: { setResolutionId: resolutions["Won't Do"] } },
          { fromStatusId: null, toStatusId: todo, name: 'Reopen' },
        ],
      );
      await useWorkflow(key, typeId('Task'), wf);
      const item = await h.item(key, 'Task', 'To Do', { assignee_id: dev.id, reporter_id: tester.id });

      // Assignee only: the tester doesn't see it; the dev does.
      const forTester = (await tester.agent.get(`/api/v1/work-items/${item.key}/transitions`)).body.items.map((o: { name: string }) => o.name);
      expect(forTester).toEqual([]);
      const send = (await dev.agent.get(`/api/v1/work-items/${item.key}/transitions`)).body.items.find((o: { name: string }) => o.name === 'Send to QA');
      const denied = await tester.agent.post(`/api/v1/work-items/${item.key}/transitions`).send({ transitionId: send.transitionId }).expect(403);
      expect(denied.body.code).toBe('TRANSITION_CONDITION_FAILED');
      let res = await dev.agent.post(`/api/v1/work-items/${item.key}/transitions`).send({ transitionId: send.transitionId }).expect(200);
      expect(res.body.assigneeId).toBe(tester.id);
      const assigneeHistory = await h.db.selectFrom('history').select(['old_value', 'new_value']).where('work_item_id', '=', item.id).where('field', '=', 'assignee').executeTakeFirstOrThrow();
      // User fields keep ids, so anonymising shows Former user here too.
      expect(assigneeHistory).toEqual({ old_value: String(dev.id), new_value: String(tester.id) });

      // Role condition and validators.
      const forDev = (await dev.agent.get(`/api/v1/work-items/${item.key}/transitions`)).body.items.map((o: { name: string }) => o.name);
      expect(forDev).toEqual(["Won't do", 'Reopen']);
      const options = (await tester.agent.get(`/api/v1/work-items/${item.key}/transitions`)).body.items;
      const pass = options.find((o: { name: string }) => o.name === 'Pass');
      expect(pass).toMatchObject({ toFinal: true, requiresComment: true, missingFields: ['due_date'], resolutionFixed: false });
      const invalid = await tester.agent.post(`/api/v1/work-items/${item.key}/transitions`).send({ transitionId: pass.transitionId }).expect(400);
      expect(invalid.body.code).toBe('TRANSITION_VALIDATION_FAILED');
      expect(invalid.body.fieldErrors.map((e: { field: string }) => e.field).sort()).toEqual(['comment', 'due_date']);
      await h.db.updateTable('work_items').set({ due_date: '2026-11-30' }).where('id', '=', item.id).execute();
      res = await tester.agent.post(`/api/v1/work-items/${item.key}/transitions`).send({ transitionId: pass.transitionId, comment: 'Looks good' }).expect(200);
      expect(res.body).toMatchObject({ statusId: closed.id, resolutionId: resolutions.Done, assigneeId: null });
      expect(await h.db.selectFrom('comments').select('body').where('work_item_id', '=', item.id).execute()).toEqual([{ body: 'Looks good' }]);

      // A set-resolution post-function wins over the person's choice, and does nothing once the target isn't final.
      const reopen = (await tester.agent.get(`/api/v1/work-items/${item.key}/transitions`)).body.items.find((o: { name: string }) => o.name === 'Reopen');
      await tester.agent.post(`/api/v1/work-items/${item.key}/transitions`).send({ transitionId: reopen.transitionId }).expect(200);
      await tester.agent.post(`/api/v1/work-items/${item.key}/transitions`).send({ transitionId: send.transitionId }).expect(403);
      await h.db.updateTable('work_items').set({ status_id: qa.id }).where('id', '=', item.id).execute();
      const wont = (await tester.agent.get(`/api/v1/work-items/${item.key}/transitions`)).body.items.find((o: { name: string }) => o.name === "Won't do");
      expect(wont.resolutionFixed).toBe(true);
      res = await tester.agent.post(`/api/v1/work-items/${item.key}/transitions`).send({ transitionId: wont.transitionId, resolutionId: resolutions.Duplicate }).expect(200);
      expect(res.body.resolutionId).toBe(resolutions["Won't Do"]);

      await admin.agent.patch(`/api/v1/statuses/${closed.id}`).send({ isFinal: false }).expect(200);
      expect((await itemRow(item.id)).resolution_id).toBeNull();
      await h.db.updateTable('work_items').set({ status_id: qa.id }).where('id', '=', item.id).execute();
      res = await tester.agent.post(`/api/v1/work-items/${item.key}/transitions`).send({ transitionId: wont.transitionId }).expect(200);
      expect(res.body).toMatchObject({ statusId: closed.id, resolutionId: null, resolvedAt: null });
      expect((await admin.agent.get(`/api/v1/statuses/${closed.id}/usage`)).body.transitionsSettingResolution).toBe(1);
    });

    it('refuses moves in archived spaces and on archived items', async () => {
      const { key, join } = await space();
      const dev = await join('Member');
      const item = await h.item(key, 'Task', 'To Do');
      const anyId = (await dev.agent.get(`/api/v1/work-items/${item.key}/transitions`)).body.items[0].transitionId;
      await h.db.updateTable('work_items').set({ archived_at: new Date() }).where('id', '=', item.id).execute();
      expect((await dev.agent.post(`/api/v1/work-items/${item.key}/transitions`).send({ transitionId: anyId }).expect(409)).body.code).toBe('ITEM_ARCHIVED');
      await h.db.updateTable('work_items').set({ archived_at: null }).where('id', '=', item.id).execute();
      await admin.agent.post(`/api/v1/spaces/${key}/archive`).expect(200);
      await dev.agent.post(`/api/v1/work-items/${item.key}/transitions`).send({ transitionId: anyId }).expect(404);
    });
  });
});
