// BE-3: statuses and the final flag, workflows, migration mapping, transitions (WF-01 to WF-06, P-07, P-17 to P-24, P-40 to P-42).
// Work items have no API until BE-4, so items are fixtures inserted into the QA database (PLAN.md 7.1).
// Multi-status board columns need the board API (BE-6): not testable yet, see the test plan.
import { expect, test } from '@playwright/test';
import { admin, disposeAll, expectError, unique } from '../../support/api';
import { query } from '../../support/db';
import { check } from '../../support/openapi';
import {
  createSpace, createStatus, defaultStatuses, defaultWorkflowId, insertItem, itemRow, member, person, publishedWorkflow, resolutions,
  roleId, useWorkflow, workTypeId,
} from '../../support/spaces';

test.afterAll(disposeAll);

test.describe('WF-01 and WF-02 statuses, final flag (P-21, P-24, P-40)', () => {
  test('seeds To Do, In Progress and Done; only Done is final; anyone signed in can read; usage is admin-only detail @WF-02 @P-23', async () => {
    const user = await person();
    const list = await (await user.ctx.get('/api/v1/statuses')).json();
    expect(check(list, 'StatusListDto')).toEqual([]);
    expect(list.items.slice(0, 3).map((s: { name: string; category: string; isFinal: boolean; usage: unknown }) => [s.name, s.category, s.isFinal, s.usage]))
      .toEqual([['To Do', 'todo', false, null], ['In Progress', 'in_progress', false, null], ['Done', 'done', true, null]]);
    expect(list.items.slice(0, 3).filter((s: { isFinal: boolean }) => s.isFinal).map((s: { name: string }) => s.name)).toEqual(['Done']);
    const resolutionsList = (await (await user.ctx.get('/api/v1/resolutions')).json()).items.map((r: { name: string }) => r.name);
    expect(resolutionsList).toEqual(expect.arrayContaining(['Done', "Won't Do", 'Duplicate']));
  });

  test('statuses are managed by site admins only; names unique ignoring case; not final unless asked @WF-02 @P-21', async () => {
    const user = await person();
    await expectError(await user.ctx.post('/api/v1/statuses', { data: { name: unique('N'), category: 'todo' } }), 403, 'FORBIDDEN');
    const s = await createStatus('in_progress', false, unique('Code Review'));
    expect(s.isFinal).toBe(false);
    await expectError(await (await admin()).post('/api/v1/statuses', { data: { name: s.name.toUpperCase(), category: 'todo' } }), 409, 'NAME_TAKEN');
    const renamed = await (await (await admin()).patch(`/api/v1/statuses/${s.id}`, { data: { name: unique('Peer') } })).json();
    expect(renamed.category).toBe('in_progress');
    expect(renamed.isFinal).toBe(false);
  });

  test('only Done-category statuses can be final, at creation and on change @P-40', async () => {
    const a = await admin();
    expect((await a.post('/api/v1/statuses', { data: { name: unique('Odd'), category: 'in_progress', isFinal: true } })).status()).toBe(400);
    expect((await a.post('/api/v1/statuses', { data: { name: unique('Odd'), category: 'todo', isFinal: true } })).status()).toBe(400);
    const closed = await createStatus('done', true);
    await expectError(await a.patch(`/api/v1/statuses/${closed.id}`, { data: { category: 'in_progress' } }), 409, 'FINAL_STATUS_CATEGORY');
    const inProg = await createStatus('in_progress');
    expect((await a.patch(`/api/v1/statuses/${inProg.id}`, { data: { isFinal: true } })).status()).toBeGreaterThanOrEqual(400);
    expect((await a.patch(`/api/v1/statuses/${closed.id}`, { data: { isFinal: false, category: 'in_progress' } })).status()).toBe(200);
  });

  test('a Done-category status that is not final does not resolve items (QA Pass); flipping the flag recalculates at once with history @P-07 @P-24 @P-21', async () => {
    const a = await admin();
    const d = await defaultStatuses();
    const res = await resolutions();
    const qaPass = await createStatus('done', false, unique('QA Pass'));
    const { key } = await createSpace();
    const wf = await publishedWorkflow(
      [{ statusId: d['To Do'].id, isInitial: true }, { statusId: qaPass.id }],
      [{ fromStatusId: null, toStatusId: qaPass.id, name: 'Pass' }, { fromStatusId: null, toStatusId: d['To Do'].id, name: 'Reopen' }],
    );
    await useWorkflow(key, 'Task', wf);
    const x = await insertItem(key, 'Task', qaPass.name);
    const y = await insertItem(key, 'Task', qaPass.name);
    expect((await itemRow(x.id)).resolution_id, 'no resolution at a non-final Done-category status').toBeNull();
    const usage = await (await a.get(`/api/v1/statuses/${qaPass.id}/usage`)).json();
    expect([usage.itemCount, usage.workflowCount]).toEqual([2, 1]);

    expect((await a.patch(`/api/v1/statuses/${qaPass.id}`, { data: { isFinal: true } })).status()).toBe(200);
    for (const item of [x, y]) {
      const row = await itemRow(item.id);
      expect(row.resolution_id).toBe(res.Done);
      expect(Date.now() - row.resolved_at!.getTime(), 'dated at the change').toBeLessThan(60_000);
    }
    expect((await a.patch(`/api/v1/statuses/${qaPass.id}`, { data: { isFinal: false } })).status()).toBe(200);
    const row = await itemRow(x.id);
    expect([row.resolution_id, row.resolved_at]).toEqual([null, null]);
    const history = await query<{ field: string; old_value: string | null; new_value: string | null }>(
      'SELECT field, old_value, new_value FROM history WHERE work_item_id = $1 ORDER BY id', [x.id]);
    expect(history).toEqual([
      { field: 'resolution', old_value: null, new_value: 'Done' },
      { field: 'resolution', old_value: 'Done', new_value: null },
    ]);
  });

  test('a status in use cannot be deleted, even a default one; an unused one can, and its name is reusable @WF-02', async () => {
    const a = await admin();
    const d = await defaultStatuses();
    await expectError(await a.delete(`/api/v1/statuses/${d.Done.id}`), 409, 'STATUS_IN_USE');
    const unused = await createStatus('todo');
    expect((await a.delete(`/api/v1/statuses/${unused.id}`)).status()).toBe(204);
    expect((await a.post('/api/v1/statuses', { data: { name: unused.name, category: 'todo' } })).status()).toBe(201);
  });

  test('every operation marked "Site admins only" answers 403 to a User (US-05, N-SEC) @US-05', async () => {
    const { contract } = await import('../../support/openapi');
    const user = await person();
    let checked = 0;
    for (const [path, item] of Object.entries(contract.paths)) {
      for (const [method, op] of Object.entries(item)) {
        if (!/site admins only/i.test((op as { summary?: string }).summary ?? '')) continue;
        const res = await user.ctx.fetch(path.replace(/\{[^}]+\}/g, '1'), { method: method.toUpperCase(), data: method === 'get' ? undefined : {} });
        expect(res.status(), `${method.toUpperCase()} ${path}`).toBe(403);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(20);
  });
});

test.describe('WF-03 and WF-05 workflows (P-22, P-41, P-42)', () => {
  test('the seeded default is Jira\'s: To Do, In Progress, Done, any to any, and locked (copy it to change it) @P-22 @P-42', async () => {
    const a = await admin();
    const id = await defaultWorkflowId();
    const wf = await (await a.get(`/api/v1/workflows/${id}`)).json();
    expect(check(wf, 'WorkflowDto')).toEqual([]);
    expect([wf.isTemplate, wf.canEdit, wf.draft]).toEqual([true, false, null]);
    expect(wf.published.transitions.map((t: { fromStatusId: number | null; name: string }) => [t.fromStatusId, t.name])).toEqual([[null, 'To Do'], [null, 'In Progress'], [null, 'Done']]);
    for (const call of [
      () => a.put(`/api/v1/workflows/${id}/draft`, { data: { baseVersion: 1, statuses: [], transitions: [] } }),
      () => a.patch(`/api/v1/workflows/${id}`, { data: { name: 'Mine' } }),
      () => a.delete(`/api/v1/workflows/${id}`),
    ]) await expectError(await call(), 409, 'WORKFLOW_LOCKED');
    const copy = await (await a.post(`/api/v1/workflows/${id}/copy`, { data: { name: unique('Copy') } })).json();
    expect([copy.isTemplate, copy.canEdit, copy.statusCount]).toEqual([false, true, 3]);
  });

  test('bugs follow the same default workflow as every other type in a new space @P-22', async () => {
    const { key } = await createSpace();
    const types = (await (await (await admin()).get(`/api/v1/spaces/${key}/work-types`)).json()).items as { workflowName: string }[];
    expect(new Set(types.map((t) => t.workflowName))).toEqual(new Set(['Default workflow']));
  });

  test('only site admins edit workflows; space admins may choose one per work type; Viewers may not @P-41', async () => {
    const { key } = await createSpace();
    const spaceAdmin = await member(key, 'Administrator');
    const viewer = await member(key, 'Viewer');
    const id = await defaultWorkflowId();
    const a = await admin();
    await expectError(await spaceAdmin.ctx.post('/api/v1/workflows', { data: { name: 'Mine' } }), 403, 'FORBIDDEN');
    expect((await spaceAdmin.ctx.get(`/api/v1/workflows/${id}`)).status()).toBe(200);
    const copy = await (await a.post(`/api/v1/workflows/${id}/copy`, { data: { name: unique('Pick') } })).json();
    await expectError(await spaceAdmin.ctx.put(`/api/v1/workflows/${copy.id}/draft`, { data: { baseVersion: 1, statuses: [], transitions: [] } }), 403);
    const bug = await workTypeId(key, 'Bug');
    expect((await spaceAdmin.ctx.put(`/api/v1/spaces/${key}/work-types/${bug}/workflow`, { data: { workflowId: copy.id } })).status()).toBe(204);
    await expectError(await viewer.ctx.put(`/api/v1/spaces/${key}/work-types/${bug}/workflow`, { data: { workflowId: id } }), 403);
    const types = (await (await spaceAdmin.ctx.get(`/api/v1/spaces/${key}/work-types`)).json()).items as { name: string; workflowName: string }[];
    expect(types.find((t) => t.name === 'Bug')!.workflowName).toBe(copy.name);
    expect(types.find((t) => t.name === 'Task')!.workflowName).toBe('Default workflow');
  });

  test('one shared draft: unpublished workflows cannot be assigned, stale drafts are refused, publish needs a draft @WF-03', async () => {
    const a = await admin();
    const d = await defaultStatuses();
    const created = await (await a.post('/api/v1/workflows', { data: { name: unique('Draft'), description: 'Testing' } })).json();
    expect([created.version, created.hasDraft]).toEqual([0, true]);
    expect(created.draft.statuses.map((s: { name: string; isInitial: boolean }) => [s.name, s.isInitial])).toEqual([['To Do', true]]);
    const { key } = await createSpace();
    const refused = await expectError(
      await a.put(`/api/v1/spaces/${key}/work-types/${await workTypeId(key, 'Task')}/workflow`, { data: { workflowId: created.id } }), 400, 'WORKFLOW_NOT_AVAILABLE');
    expect(refused.code).toBe('WORKFLOW_NOT_AVAILABLE');
    const def = {
      statuses: [{ statusId: d['To Do'].id, isInitial: true }, { statusId: d.Done.id }],
      transitions: [{ fromStatusId: d['To Do'].id, toStatusId: d.Done.id, name: 'Finish' }],
    };
    expect((await a.put(`/api/v1/workflows/${created.id}/draft`, { data: { baseVersion: 0, ...def } })).status()).toBe(200);
    expect((await a.post(`/api/v1/workflows/${created.id}/publish`, { data: {} })).status()).toBe(200);
    await expectError(await a.put(`/api/v1/workflows/${created.id}/draft`, { data: { baseVersion: 0, ...def } }), 409, 'WORKFLOW_CHANGED');
    await a.put(`/api/v1/workflows/${created.id}/draft`, { data: { baseVersion: 1, ...def } });
    expect((await a.delete(`/api/v1/workflows/${created.id}/draft`)).status()).toBe(204);
    await expectError(await a.post(`/api/v1/workflows/${created.id}/publish`, { data: {} }), 409, 'NO_DRAFT');
  });

  test('the definition is checked: start status, reachability, no loops, references, set-resolution only on final statuses @WF-03 @P-21', async () => {
    const a = await admin();
    const d = await defaultStatuses();
    const res = await resolutions();
    const created = await (await a.post('/api/v1/workflows', { data: { name: unique('Checks') } })).json();
    const save = (body: object) => a.put(`/api/v1/workflows/${created.id}/draft`, { data: { baseVersion: 0, ...body } });
    const todo = d['To Do'].id;
    const prog = d['In Progress'].id;
    const nonFinal = await save({
      statuses: [{ statusId: todo, isInitial: true }, { statusId: prog }],
      transitions: [{ fromStatusId: todo, toStatusId: prog, name: 'Go', postFunctions: { setResolutionId: res["Won't Do"] } }],
    });
    const body = await expectError(nonFinal, 400);
    expect(body.fieldErrors[0].field).toBe('transitions.0.postFunctions.setResolutionId');
    expect(body.fieldErrors[0].message).toContain("isn't final");
    expect((await save({ statuses: [{ statusId: todo }], transitions: [{ fromStatusId: todo, toStatusId: todo, name: 'Loop' }] })).status()).toBe(400);
    expect((await save({ statuses: [{ statusId: todo }], transitions: [{ fromStatusId: todo, toStatusId: prog, name: 'Out' }] })).status()).toBe(400);
    expect((await save({ statuses: [{ statusId: todo }, { statusId: prog }], transitions: [] })).status(), 'lenient while drafting').toBe(200);
    let pub = await expectError(await a.post(`/api/v1/workflows/${created.id}/publish`, { data: {} }), 400);
    expect(pub.fieldErrors.map((e) => e.message)).toEqual(['Set a start status.']);
    await save({ statuses: [{ statusId: todo, isInitial: true }, { statusId: prog }], transitions: [] });
    pub = await expectError(await a.post(`/api/v1/workflows/${created.id}/publish`, { data: {} }), 400);
    expect(pub.fieldErrors.map((e) => e.message)).toEqual(["In Progress can't be reached."]);
    await save({
      statuses: [{ statusId: todo, isInitial: true }, { statusId: prog }],
      transitions: [{ fromStatusId: todo, toStatusId: prog, name: 'Start' }, { fromStatusId: todo, toStatusId: prog, name: 'Start urgently' }],
    });
    expect((await a.post(`/api/v1/workflows/${created.id}/publish`, { data: {} })).status()).toBe(200);
  });

  test('a workflow in use by a work type cannot be deleted; an unused one can @WF-03', async () => {
    const a = await admin();
    const d = await defaultStatuses();
    const wf = await publishedWorkflow([{ statusId: d['To Do'].id, isInitial: true }], []);
    const { key } = await createSpace();
    await useWorkflow(key, 'Task', wf);
    expect((await a.delete(`/api/v1/workflows/${wf}`)).status()).toBeGreaterThanOrEqual(400);
    await useWorkflow(key, 'Task', await defaultWorkflowId());
    expect((await a.delete(`/api/v1/workflows/${wf}`)).status()).toBe(204);
  });
});

test.describe('WF-06 migration mapping', () => {
  test('removing a published status needs a mapping for every item; counts are checked; items, resolution and history follow @WF-06 @P-21', async () => {
    const a = await admin();
    const d = await defaultStatuses();
    const res = await resolutions();
    const review = await createStatus('in_progress');
    const { key } = await createSpace();
    const taskId = await workTypeId(key, 'Task');
    const bugId = await workTypeId(key, 'Bug');
    const def = [{ statusId: d['To Do'].id, isInitial: true }, { statusId: review.id }, { statusId: d.Done.id }];
    const anyTo = (id: number, name: string) => ({ fromStatusId: null, toStatusId: id, name });
    const wf = await publishedWorkflow(def, [anyTo(d['To Do'].id, 'To Do'), anyTo(review.id, 'Review'), anyTo(d.Done.id, 'Done')]);
    await useWorkflow(key, 'Task', wf);
    await useWorkflow(key, 'Bug', wf);
    const tasks = [await insertItem(key, 'Task', review.name), await insertItem(key, 'Task', review.name)];
    const bug = await insertItem(key, 'Bug', review.name);

    const current = await (await a.get(`/api/v1/workflows/${wf}`)).json();
    const keep = current.published.transitions.filter((t: { toStatusId: number }) => t.toStatusId !== review.id);
    expect((await a.put(`/api/v1/workflows/${wf}/draft`, { data: { baseVersion: 1, statuses: [def[0], def[2]], transitions: keep } })).status()).toBe(200);
    const impact = await (await a.post(`/api/v1/workflows/${wf}/draft/impact`)).json();
    expect(check(impact, 'MigrationImpactDto')).toEqual([]);
    expect(impact.requiredMappings.map((r: { workTypeName: string; itemCount: number }) => [r.workTypeName, r.itemCount])).toEqual([['Task', 2], ['Bug', 1]]);
    expect(impact.boards[0].spaceKey).toBe(key);

    const missing = await expectError(await a.post(`/api/v1/workflows/${wf}/publish`, { data: {} }), 409, 'MIGRATION_REQUIRED');
    expect(missing.fieldErrors).toHaveLength(2);
    const mappings = [
      { fromStatusId: review.id, workTypeId: taskId, toStatusId: d.Done.id, itemCount: 2 },
      { fromStatusId: review.id, workTypeId: bugId, toStatusId: d['To Do'].id, itemCount: 0 },
    ];
    await expectError(await a.post(`/api/v1/workflows/${wf}/publish`, { data: { mappings } }), 409, 'MIGRATION_COUNTS_CHANGED');
    mappings[1].itemCount = 1;
    const published = await a.post(`/api/v1/workflows/${wf}/publish`, { data: { mappings } });
    expect(published.status(), await published.text()).toBe(200);
    const body = await published.json();
    expect([body.version, body.draft, body.statusCount]).toEqual([2, null, 2]);
    for (const t of tasks) {
      const row = await itemRow(t.id);
      expect([row.status_id, row.resolution_id]).toEqual([d.Done.id, res.Done]);
    }
    const bugRow = await itemRow(bug.id);
    expect([bugRow.status_id, bugRow.resolution_id]).toEqual([d['To Do'].id, null]);
    const history = await query<{ field: string; old_value: string | null; new_value: string | null }>(
      'SELECT field, old_value, new_value FROM history WHERE work_item_id = $1 ORDER BY id', [tasks[0].id]);
    expect(history).toEqual([
      { field: 'status', old_value: review.name, new_value: 'Done' },
      { field: 'resolution', old_value: null, new_value: 'Done' },
    ]);
  });

  test('changing a work type\'s workflow migrates its items; a final-to-final move keeps the first resolved time @WF-06 @P-21', async () => {
    const a = await admin();
    const d = await defaultStatuses();
    const closed = await createStatus('done', true);
    const { key } = await createSpace();
    const story = await workTypeId(key, 'Story');
    const wf = await publishedWorkflow([{ statusId: d['To Do'].id, isInitial: true }, { statusId: closed.id }], [{ fromStatusId: null, toStatusId: closed.id, name: 'Close' }]);
    const inProgress = await insertItem(key, 'Story', 'In Progress');
    const done = await insertItem(key, 'Story', 'Done');
    const before = await itemRow(done.id);
    const impact = await (await a.post(`/api/v1/spaces/${key}/work-types/${story}/workflow/impact`, { data: { workflowId: wf } })).json();
    expect(impact.requiredMappings.map((r: { statusName: string; itemCount: number }) => [r.statusName, r.itemCount])).toEqual([['In Progress', 1], ['Done', 1]]);
    expect((await a.put(`/api/v1/spaces/${key}/work-types/${story}/workflow`, { data: { workflowId: wf } })).status(), 'mapping required').toBe(409);
    const set = await a.put(`/api/v1/spaces/${key}/work-types/${story}/workflow`, {
      data: {
        workflowId: wf,
        mappings: [
          { fromStatusId: d['In Progress'].id, workTypeId: story, toStatusId: d['To Do'].id, itemCount: 1 },
          { fromStatusId: d.Done.id, workTypeId: story, toStatusId: closed.id, itemCount: 1 },
        ],
      },
    });
    expect(set.status(), await set.text()).toBe(204);
    expect((await itemRow(inProgress.id)).status_id).toBe(d['To Do'].id);
    const after = await itemRow(done.id);
    expect(after.status_id).toBe(closed.id);
    expect(after.resolved_at).toEqual(before.resolved_at);
  });
});

test.describe('WF-04 and WF-05 transitions (fixtures; none seeded, P-26)', () => {
  test('default workflow: any to any, resolution set on Done and cleared on leaving it (scenario 2) @WF-05 @P-07', async () => {
    const d = await defaultStatuses();
    const res = await resolutions();
    const { key } = await createSpace();
    const dev = await member(key, 'Member');
    const item = await insertItem(key, 'Task', 'To Do');
    const options = (await (await dev.ctx.get(`/api/v1/work-items/${item.key}/transitions`)).json()).items as { name: string; transitionId: number; fromAny: boolean }[];
    expect(options.map((o) => [o.name, o.fromAny])).toEqual([['In Progress', true], ['Done', true]]);
    const to = (name: string) => options.find((o) => o.name === name)!.transitionId;
    const post = (data: object) => dev.ctx.post(`/api/v1/work-items/${item.key}/transitions`, { data });
    let r = await post({ transitionId: to('In Progress') });
    expect(r.status(), await r.text()).toBe(200);
    let body = await r.json();
    expect([body.statusId, body.resolutionId, body.resolvedAt]).toEqual([d['In Progress'].id, null, null]);
    expect((await post({ transitionId: to('In Progress') })).status(), 'already there').toBe(409);
    r = await post({ transitionId: to('Done'), resolutionId: res.Duplicate });
    body = await r.json();
    expect([body.statusId, body.resolutionId]).toEqual([d.Done.id, res.Duplicate]);
    expect(body.resolvedAt).not.toBeNull();
    const back = (await (await dev.ctx.get(`/api/v1/work-items/${item.key}/transitions`)).json()).items.find((o: { name: string }) => o.name === 'To Do');
    expect((await post({ transitionId: back.transitionId, resolutionId: res.Done })).status(), 'resolution only into a final status').toBe(400);
    body = await (await post({ transitionId: back.transitionId })).json();
    expect([body.resolutionId, body.resolvedAt]).toEqual([null, null]);
  });

  test('Browse and Transition permissions: Viewers have no moves and get 403; outsiders get 404 @WF-04 @P-14', async () => {
    const { key } = await createSpace();
    const viewer = await member(key, 'Viewer');
    const outsider = await person();
    const item = await insertItem(key, 'Task', 'To Do');
    expect((await (await viewer.ctx.get(`/api/v1/work-items/${item.key}/transitions`)).json()).items).toEqual([]);
    const [any] = await query<{ id: number }>('SELECT id FROM workflow_transitions WHERE workflow_id = $1 LIMIT 1', [await defaultWorkflowId()]);
    await expectError(await viewer.ctx.post(`/api/v1/work-items/${item.key}/transitions`, { data: { transitionId: any.id } }), 403);
    await expectError(await outsider.ctx.get(`/api/v1/work-items/${item.key}/transitions`), 404);
    await expectError(await outsider.ctx.post(`/api/v1/work-items/${item.key}/transitions`, { data: { transitionId: any.id } }), 404);
    await expectError(await (await admin()).get('/api/v1/work-items/NOPE-1/transitions'), 404);
  });

  test('conditions, validators and post-functions run; QA Pass (non-final Done) gives no resolution, Closed (final) does @WF-04 @P-07 @P-26', async () => {
    const a = await admin();
    const d = await defaultStatuses();
    const res = await resolutions();
    const qaPass = await createStatus('done', false, unique('QA Pass'));
    const closed = await createStatus('done', true, unique('Closed'));
    const { key } = await createSpace();
    await a.post(`/api/v1/spaces/${key}/roles`, { data: { name: 'QA' } });
    const scheme = await (await a.get(`/api/v1/spaces/${key}/permissions`)).json();
    const qaRole = scheme.roles.find((r: { name: string }) => r.name === 'QA').id;
    const grants = scheme.grants.map((g: { permission: string; roleIds: number[] }) =>
      ['browse_space', 'transition_items'].includes(g.permission) ? { ...g, roleIds: [...g.roleIds, qaRole] } : g);
    expect((await a.put(`/api/v1/spaces/${key}/permissions`, { data: { grants } })).status()).toBe(200);
    const dev = await member(key, 'Member');
    const tester = await member(key, 'QA');
    const todo = d['To Do'].id;
    const wf = await publishedWorkflow(
      [{ statusId: todo, isInitial: true }, { statusId: qaPass.id }, { statusId: closed.id }],
      [
        { fromStatusId: todo, toStatusId: qaPass.id, name: 'Pass QA', conditions: { roles: ['QA'] }, validators: { requiredFields: ['due_date'], requireComment: true } },
        { fromStatusId: qaPass.id, toStatusId: closed.id, name: 'Close', conditions: { assigneeOnly: true } },
        { fromStatusId: null, toStatusId: todo, name: 'Reopen' },
      ],
    );
    await useWorkflow(key, 'Task', wf);
    const item = await insertItem(key, 'Task', 'To Do', { assigneeId: dev.id });
    const names = async (p: { ctx: typeof dev.ctx }) =>
      ((await (await p.ctx.get(`/api/v1/work-items/${item.key}/transitions`)).json()).items as { name: string }[]).map((o) => o.name);
    expect(await names(dev), 'role condition hides the move from a Member').toEqual([]);
    const options = (await (await tester.ctx.get(`/api/v1/work-items/${item.key}/transitions`)).json()).items;
    const pass = options.find((o: { name: string }) => o.name === 'Pass QA');
    expect([pass.toFinal, pass.requiresComment, pass.missingFields]).toEqual([false, true, ['due_date']]);
    const denied = await expectError(await dev.ctx.post(`/api/v1/work-items/${item.key}/transitions`, { data: { transitionId: pass.transitionId } }), 403);
    expect(denied.code).toBe('TRANSITION_CONDITION_FAILED');
    const invalid = await expectError(await tester.ctx.post(`/api/v1/work-items/${item.key}/transitions`, { data: { transitionId: pass.transitionId } }), 400, 'TRANSITION_VALIDATION_FAILED');
    expect(invalid.fieldErrors.map((e) => e.field).sort()).toEqual(['comment', 'due_date']);
    await query("UPDATE work_items SET due_date = '2026-11-30' WHERE id = $1", [item.id]);
    const ok = await tester.ctx.post(`/api/v1/work-items/${item.key}/transitions`, { data: { transitionId: pass.transitionId, comment: 'Looks good' } });
    expect(ok.status(), await ok.text()).toBe(200);
    const afterPass = await itemRow(item.id);
    expect([afterPass.status_id, afterPass.resolution_id], 'QA Pass is Done-category but not final: no resolution').toEqual([qaPass.id, null]);
    expect((await query('SELECT body FROM comments WHERE work_item_id = $1', [item.id])).length).toBe(1);

    const close = (await (await dev.ctx.get(`/api/v1/work-items/${item.key}/transitions`)).json()).items.find((o: { name: string }) => o.name === 'Close');
    const closedRes = await dev.ctx.post(`/api/v1/work-items/${item.key}/transitions`, { data: { transitionId: close.transitionId } });
    expect(closedRes.status(), await closedRes.text()).toBe(200);
    const final = await itemRow(item.id);
    expect([final.status_id, final.resolution_id]).toEqual([closed.id, res.Done]);
    const firstResolved = final.resolved_at;
    // Final to final keeps the first resolved time: flip Closed -> reopen -> check cleared.
    const reopen = (await (await dev.ctx.get(`/api/v1/work-items/${item.key}/transitions`)).json()).items.find((o: { name: string }) => o.name === 'Reopen');
    await dev.ctx.post(`/api/v1/work-items/${item.key}/transitions`, { data: { transitionId: reopen.transitionId } });
    const reopened = await itemRow(item.id);
    expect([reopened.resolution_id, reopened.resolved_at]).toEqual([null, null]);
    expect(firstResolved).not.toBeNull();
  });

  test('moves are refused on archived items and in archived spaces @WF-04', async () => {
    const { key } = await createSpace();
    const dev = await member(key, 'Member');
    const item = await insertItem(key, 'Task', 'To Do');
    const anyId = (await (await dev.ctx.get(`/api/v1/work-items/${item.key}/transitions`)).json()).items[0].transitionId;
    await query('UPDATE work_items SET archived_at = now() WHERE id = $1', [item.id]);
    await expectError(await dev.ctx.post(`/api/v1/work-items/${item.key}/transitions`, { data: { transitionId: anyId } }), 409, 'ITEM_ARCHIVED');
    await query('UPDATE work_items SET archived_at = NULL WHERE id = $1', [item.id]);
    await (await admin()).post(`/api/v1/spaces/${key}/archive`);
    await expectError(await dev.ctx.post(`/api/v1/work-items/${item.key}/transitions`, { data: { transitionId: anyId } }), 404);
  });

  test.fixme('multi-status board columns: drop zones and card lozenges (PLAN 7.1) @KB-02 @P-26', async () => {
    // Needs the board API (BE-6) to configure columns; expected-pending, not a defect.
  });
});
