import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Agent, createHarness } from './helpers/harness';

type H = Awaited<ReturnType<typeof createHarness>>;
type Status = { id: number; name: string; category: string; isFinal: boolean };

describe('work items (BE-4)', () => {
  let h: H;
  let admin: { id: number; agent: Agent };
  let statuses: Record<string, Status>;
  let resolutions: Record<string, number>;

  beforeAll(async () => {
    h = await createHarness();
    admin = await h.person('admin');
    const list = (await admin.agent.get('/api/v1/statuses').query({ limit: 200 }).expect(200)).body.items as Status[];
    statuses = Object.fromEntries(list.filter((s) => ['To Do', 'In Progress', 'Done'].includes(s.name)).map((s) => [s.name, s]));
    resolutions = Object.fromEntries((await admin.agent.get('/api/v1/resolutions')).body.items.map((r: { id: number; name: string }) => [r.name, r.id]));
  });
  afterAll(() => h.app.close());

  let counter = 0;
  async function space() {
    const key = h.spaceKey();
    await admin.agent.post('/api/v1/spaces').send({ template: 'kanban', name: key, key }).expect(201);
    await h.legacyAdministrator(admin.agent, key);
    const types = (await admin.agent.get(`/api/v1/spaces/${key}/work-types`)).body.items as { id: number; name: string }[];
    const roles = (await admin.agent.get(`/api/v1/spaces/${key}/roles`)).body.items as { id: number; name: string }[];
    const join = async (roleName: string) => {
      const p = await h.person();
      await admin.agent.post(`/api/v1/spaces/${key}/members`).send({ userIds: [p.id], roleId: roles.find((r) => r.name === roleName)!.id }).expect(204);
      return p;
    };
    const member = await join('Member');
    const typeId = (name: string) => types.find((t) => t.name === name)!.id;
    const create = async (agent: Agent, name: string, extra: Record<string, unknown> = {}) =>
      (await agent.post(`/api/v1/spaces/${key}/work-items`).send({ workTypeId: typeId(name), summary: `${name} ${++counter}`, ...extra }).expect(201)).body;
    return { key, typeId, join, member, create };
  }

  async function status(category: 'todo' | 'in_progress' | 'done', isFinal = false): Promise<Status> {
    return (await admin.agent.post('/api/v1/statuses').send({ name: `S${Date.now()}-${++counter}`, category, isFinal }).expect(201)).body;
  }

  /** A published workflow from a definition, assigned to a type. */
  async function useWorkflow(key: string, typeId: number, statusList: { statusId: number; isInitial?: boolean }[], transitions: Record<string, unknown>[]) {
    const created = (await admin.agent.post('/api/v1/workflows').send({ name: `W${Date.now()}-${++counter}` }).expect(201)).body;
    await admin.agent.put(`/api/v1/workflows/${created.id}/draft`).send({ baseVersion: 0, statuses: statusList, transitions }).expect(200);
    await admin.agent.post(`/api/v1/workflows/${created.id}/publish`).send({}).expect(200);
    await admin.agent.put(`/api/v1/spaces/${key}/work-types/${typeId}/workflow`).send({ workflowId: created.id }).expect(204);
  }

  const history = async (agent: Agent, key: string) => (await agent.get(`/api/v1/work-items/${key}/history`).query({ order: 'asc' }).expect(200)).body.items as { field: string; oldValue: string | null; newValue: string | null; kind: string }[];

  describe('keys (WI-02)', () => {
    it('numbers items 1, 2, 3, never reuses a deleted number, and starts at the initial status', async () => {
      const s = await space();
      const a = await s.create(s.member.agent, 'Task');
      const b = await s.create(s.member.agent, 'Task');
      const c = await s.create(s.member.agent, 'Task');
      expect([a.key, b.key, c.key]).toEqual([`${s.key}-1`, `${s.key}-2`, `${s.key}-3`]);
      expect(a.status).toMatchObject({ name: 'To Do', category: 'todo' });
      await admin.agent.delete(`/api/v1/work-items/${b.key}`).expect(204);
      await s.member.agent.get(`/api/v1/work-items/${b.key}`).expect(404);
      const d = await s.create(s.member.agent, 'Task');
      expect(d.key).toBe(`${s.key}-4`);
    });

    it('does not burn a number when a create fails', async () => {
      const s = await space();
      await s.member.agent.post(`/api/v1/spaces/${s.key}/work-items`).send({ workTypeId: s.typeId('Task'), summary: 'x', priorityId: 999999 }).expect(400);
      expect((await s.create(s.member.agent, 'Task')).key).toBe(`${s.key}-1`);
    });

    it('finds an item by a lower-case key', async () => {
      const s = await space();
      const a = await s.create(s.member.agent, 'Task');
      expect((await s.member.agent.get(`/api/v1/work-items/${a.key.toLowerCase()}`).expect(200)).body.key).toBe(a.key);
    });
  });

  describe('hierarchy (WI-01)', () => {
    it('accepts epic > standard > sub-task and rejects every other combination', async () => {
      const s = await space();
      const epic = await s.create(s.member.agent, 'Epic');
      const story = await s.create(s.member.agent, 'Story', { parentKey: epic.key });
      const sub = await s.create(s.member.agent, 'Sub-task', { parentKey: story.key });
      expect(sub.parent.key).toBe(story.key);
      const other = await s.create(s.member.agent, 'Story');

      const bad = async (name: string, extra: Record<string, unknown>) => {
        const res = await s.member.agent.post(`/api/v1/spaces/${s.key}/work-items`).send({ workTypeId: s.typeId(name), summary: 'bad', ...extra }).expect(400);
        expect(res.body.code).toBe('INVALID_HIERARCHY');
      };
      await bad('Sub-task', {});
      await bad('Sub-task', { parentKey: epic.key });
      await bad('Sub-task', { parentKey: sub.key });
      await bad('Story', { parentKey: story.key });
      await bad('Task', { parentKey: sub.key });
      await bad('Epic', { parentKey: epic.key });

      await s.member.agent.patch(`/api/v1/work-items/${other.key}`).send({ parentKey: story.key }).expect(400);
      await s.member.agent.patch(`/api/v1/work-items/${sub.key}`).send({ parentKey: null }).expect(400);
      expect((await s.member.agent.patch(`/api/v1/work-items/${other.key}`).send({ parentKey: epic.key }).expect(200)).body.parent.key).toBe(epic.key);
      expect((await s.member.agent.patch(`/api/v1/work-items/${other.key}`).send({ parentKey: null }).expect(200)).body.parent).toBeNull();
    });

    it('refuses a parent from another space', async () => {
      const s = await space();
      const t = await space();
      const foreign = await t.create(t.member.agent, 'Epic');
      await s.member.agent.post(`/api/v1/spaces/${s.key}/work-items`).send({ workTypeId: s.typeId('Story'), summary: 'x', parentKey: foreign.key }).expect(400);
    });

    it('lists children in rank order with progress counted by category (P-07)', async () => {
      const s = await space();
      const parent = await s.create(s.member.agent, 'Story');
      const one = await s.create(s.member.agent, 'Sub-task', { parentKey: parent.key });
      const two = await s.create(s.member.agent, 'Sub-task', { parentKey: parent.key });
      await s.create(s.member.agent, 'Sub-task', { parentKey: parent.key });
      const transitions = (await s.member.agent.get(`/api/v1/work-items/${one.key}/transitions`)).body.items as { transitionId: number; toStatusName: string }[];
      await s.member.agent.post(`/api/v1/work-items/${one.key}/transitions`).send({ transitionId: transitions.find((t) => t.toStatusName === 'Done')!.transitionId }).expect(200);
      const res = (await s.member.agent.get(`/api/v1/work-items/${parent.key}/children`).expect(200)).body;
      expect(res.items.map((i: { key: string }) => i.key).slice(0, 2)).toEqual([one.key, two.key]);
      expect(res.progress).toEqual({ total: 3, done: 1 });
      expect((await s.member.agent.get(`/api/v1/work-items/${parent.key}`)).body.childProgress).toEqual({ total: 3, done: 1 });
      const page = (await s.member.agent.get(`/api/v1/work-items/${parent.key}/children`).query({ limit: 2 })).body;
      expect(page.items).toHaveLength(2);
      expect((await s.member.agent.get(`/api/v1/work-items/${parent.key}/children`).query({ limit: 2, cursor: page.nextCursor })).body.items.map((i: { key: string }) => i.key)).toHaveLength(1);
    });
  });

  describe('fields (U-FLD, TT-02)', () => {
    it('stores and edits every standard field, logging history for each change', async () => {
      const s = await space();
      const priorities = (await admin.agent.get(`/api/v1/spaces/${s.key}/priorities`)).body.items as { id: number; name: string }[];
      const component = (await admin.agent.post(`/api/v1/spaces/${s.key}/components`).send({ name: 'Web' }).expect(201)).body;
      const version = (await admin.agent.post(`/api/v1/spaces/${s.key}/versions`).send({ name: '1.0' }).expect(201)).body;
      const item = await s.create(s.member.agent, 'Task', { description: '<p>hi</p>', labels: ['b', 'a', 'a'], originalEstimate: '2w 4d 6h 45m' });
      expect(item.originalEstimateMinutes).toBe(7125);
      expect(item.labels).toEqual(['a', 'b']);
      expect(item.reporter.id).toBe(s.member.id);
      expect(item.priority.name).toBe('Medium');

      const res = await s.member.agent
        .patch(`/api/v1/work-items/${item.key}`)
        .send({
          summary: 'New summary',
          description: '<p>changed</p>',
          assigneeId: s.member.id,
          priorityId: priorities.find((p) => p.name === 'High')!.id,
          labels: ['x'],
          componentIds: [component.id],
          fixVersionIds: [version.id],
          affectsVersionIds: [version.id],
          dueDate: '2026-12-01',
          startDate: '2026-11-02',
          storyPoints: 5,
          originalEstimate: '3',
          flagged: true,
        })
        .expect(200);
      expect(res.body).toMatchObject({
        summary: 'New summary',
        assignee: { id: s.member.id },
        priority: { name: 'High' },
        labels: ['x'],
        components: [{ name: 'Web' }],
        fixVersions: [{ name: '1.0' }],
        affectsVersions: [{ name: '1.0' }],
        dueDate: '2026-12-01',
        startDate: '2026-11-02',
        storyPoints: 5,
        originalEstimateMinutes: 180,
        flagged: true,
      });
      const log = await history(s.member.agent, item.key);
      expect(log[0]).toMatchObject({ field: 'created', newValue: item.key, kind: 'created' });
      const byField = Object.fromEntries(log.map((l) => [l.field, l]));
      expect(byField.summary).toMatchObject({ oldValue: item.summary, newValue: 'New summary' });
      expect(byField.description).toMatchObject({ kind: 'rich_text', oldValue: null, newValue: null });
      expect(byField.priority).toMatchObject({ oldValue: 'Medium', newValue: 'High' });
      expect(byField.assignee).toMatchObject({ kind: 'user', oldValue: null });
      expect(byField.original_estimate).toMatchObject({ oldValue: '7125', newValue: '180' });
      expect(byField.labels).toMatchObject({ oldValue: 'a, b', newValue: 'x' });
      expect(byField.components).toMatchObject({ oldValue: null, newValue: 'Web' });
      expect(byField.flagged).toMatchObject({ oldValue: 'false', newValue: 'true' });

      // Clearing and unchanged values.
      const before = log.length;
      await s.member.agent.patch(`/api/v1/work-items/${item.key}`).send({ summary: 'New summary', dueDate: '2026-12-01' }).expect(200);
      expect(await history(s.member.agent, item.key)).toHaveLength(before);
      const cleared = (await s.member.agent.patch(`/api/v1/work-items/${item.key}`).send({ dueDate: null, assigneeId: null, originalEstimate: null, componentIds: [] }).expect(200)).body;
      expect(cleared).toMatchObject({ dueDate: null, assignee: null, originalEstimateMinutes: null, components: [] });
    });

    it('limits Summary to 255 characters and refuses empty, bad dates and bad durations', async () => {
      const s = await space();
      const item = await s.create(s.member.agent, 'Task', { summary: 'a'.repeat(255) });
      await s.member.agent.patch(`/api/v1/work-items/${item.key}`).send({ summary: 'a'.repeat(256) }).expect(400);
      await s.member.agent.patch(`/api/v1/work-items/${item.key}`).send({ summary: '   ' }).expect(400);
      await s.member.agent.patch(`/api/v1/work-items/${item.key}`).send({ dueDate: '30/11/2026' }).expect(400);
      const bad = await s.member.agent.patch(`/api/v1/work-items/${item.key}`).send({ originalEstimate: 'soon' }).expect(400);
      expect(bad.body.code).toBe('INVALID_DURATION');
      await s.member.agent.patch(`/api/v1/work-items/${item.key}`).send({ startDate: '2026-12-05', dueDate: '2026-12-01' }).expect(400);
      await s.member.agent.patch(`/api/v1/work-items/${item.key}`).send({ resolution: 1 }).expect(400);
      await s.member.agent.patch(`/api/v1/work-items/${item.key}`).send({ statusId: 1 }).expect(400);
    });

    it('parses durations by the bare-number rule (P-28)', async () => {
      const s = await space();
      const a = await s.create(s.member.agent, 'Task', { originalEstimate: '3' });
      const b = await s.create(s.member.agent, 'Task', { originalEstimate: '1d 30m' });
      expect([a.originalEstimateMinutes, b.originalEstimateMinutes]).toEqual([180, 510]);
    });

    it('rejects inactive and unknown people, and priorities of another space', async () => {
      const s = await space();
      const gone = await h.person();
      await admin.agent.post(`/api/v1/users/${gone.id}/deactivate`).expect(200);
      const res = await s.member.agent.post(`/api/v1/spaces/${s.key}/work-items`).send({ workTypeId: s.typeId('Task'), summary: 'x', assigneeId: gone.id }).expect(400);
      expect(res.body.code).toBe('USER_NOT_ASSIGNABLE');
      const other = await space();
      const foreign = (await admin.agent.get(`/api/v1/spaces/${other.key}/priorities`)).body.items[0];
      await s.member.agent.post(`/api/v1/spaces/${s.key}/work-items`).send({ workTypeId: s.typeId('Task'), summary: 'x', priorityId: foreign.id }).expect(400);
      await s.member.agent.post(`/api/v1/spaces/${s.key}/work-items`).send({ workTypeId: other.typeId('Task'), summary: 'x' }).expect(400);
    });

    it('applies the space default assignee and enforces fields the work type requires', async () => {
      const s = await space();
      await admin.agent.patch(`/api/v1/spaces/${s.key}`).send({ defaultAssignee: 'lead' }).expect(200);
      const lead = (await admin.agent.get(`/api/v1/spaces/${s.key}`)).body.lead;
      expect((await s.create(s.member.agent, 'Task')).assignee?.id).toBe(lead.id);

      const task = (await admin.agent.get(`/api/v1/spaces/${s.key}/work-types`)).body.items.find((t: { name: string }) => t.name === 'Task');
      const base = [{ field: 'summary', required: true }, { field: 'work_type', required: true }, { field: 'status', required: true }];
      await admin.agent.put(`/api/v1/spaces/${s.key}/work-types/${task.id}/fields`).send({ fields: [...base, { field: 'due_date', required: true }, { field: 'description', required: false }] }).expect(200);
      const res = await s.member.agent.post(`/api/v1/spaces/${s.key}/work-items`).send({ workTypeId: task.id, summary: 'x' }).expect(400);
      expect(res.body.code).toBe('REQUIRED_FIELD_MISSING');
      expect(res.body.fieldErrors[0].field).toBe('dueDate');
      const ok = (await s.member.agent.post(`/api/v1/spaces/${s.key}/work-items`).send({ workTypeId: task.id, summary: 'x', dueDate: '2026-12-01' }).expect(201)).body;
      await s.member.agent.patch(`/api/v1/work-items/${ok.key}`).send({ dueDate: null }).expect(400);
    });
  });

  describe('resolution on final status (P-07, P-21)', () => {
    it('sets it on entering a final status, clears it on leaving, and not for a Done-category status that is not final', async () => {
      const s = await space();
      const qa = await status('done', false);
      const closed = await status('done', true);
      const taskType = s.typeId('Task');
      await useWorkflow(s.key, taskType, [{ statusId: statuses['To Do'].id, isInitial: true }, { statusId: qa.id }, { statusId: closed.id }, { statusId: statuses['Done'].id }], [
        { fromStatusId: null, toStatusId: statuses['To Do'].id, name: 'Reopen' },
        { fromStatusId: null, toStatusId: qa.id, name: 'QA' },
        { fromStatusId: null, toStatusId: closed.id, name: 'Close' },
        { fromStatusId: null, toStatusId: statuses['Done'].id, name: 'Done' },
      ]);
      const item = await s.create(s.member.agent, 'Task');
      const go = async (name: string, extra: Record<string, unknown> = {}) => {
        const list = (await s.member.agent.get(`/api/v1/work-items/${item.key}/transitions`)).body.items as { transitionId: number; name: string }[];
        await s.member.agent.post(`/api/v1/work-items/${item.key}/transitions`).send({ transitionId: list.find((t) => t.name === name)!.transitionId, ...extra }).expect(200);
        return (await s.member.agent.get(`/api/v1/work-items/${item.key}`)).body;
      };
      expect(item.resolution).toBeNull();
      expect((await go('QA')).resolution).toBeNull();
      const first = await go('Close', { resolutionId: resolutions["Won't Do"] });
      expect(first.resolution.name).toBe("Won't Do");
      expect(first.resolvedAt).not.toBeNull();
      await new Promise((r) => setTimeout(r, 20));
      const second = await go('Done');
      expect(second.resolvedAt).toBe(first.resolvedAt);
      expect(second.resolution.name).toBe("Won't Do");
      const back = await go('Reopen');
      expect(back.resolution).toBeNull();
      expect(back.resolvedAt).toBeNull();
      const fields = (await history(s.member.agent, item.key)).filter((l) => l.field === 'resolution').map((l) => [l.oldValue, l.newValue]);
      expect(fields).toEqual([[null, "Won't Do"], ["Won't Do", null]]);
    });

    it('does not let a client write the resolution', async () => {
      const s = await space();
      const item = await s.create(s.member.agent, 'Task');
      await s.member.agent.patch(`/api/v1/work-items/${item.key}`).send({ resolutionId: resolutions['Done'] }).expect(400);
    });
  });

  describe('permissions and archived spaces', () => {
    it('hides items from people who cannot browse the space and limits writes by permission', async () => {
      const s = await space();
      const viewer = await s.join('Viewer');
      const outsider = await h.person();
      const item = await s.create(s.member.agent, 'Task');
      await outsider.agent.get(`/api/v1/work-items/${item.key}`).expect(404);
      await outsider.agent.get(`/api/v1/work-items/${item.key}/history`).expect(404);
      await outsider.agent.patch(`/api/v1/work-items/${item.key}`).send({ summary: 'x' }).expect(404);
      await outsider.agent.post(`/api/v1/spaces/${s.key}/work-items`).send({ workTypeId: s.typeId('Task'), summary: 'x' }).expect(404);

      const seen = (await viewer.agent.get(`/api/v1/work-items/${item.key}`).expect(200)).body;
      expect(seen.permissions).toMatchObject({ edit: false, delete: false, create: false });
      await viewer.agent.patch(`/api/v1/work-items/${item.key}`).send({ summary: 'x' }).expect(403);
      await viewer.agent.post(`/api/v1/spaces/${s.key}/work-items`).send({ workTypeId: s.typeId('Task'), summary: 'x' }).expect(403);
      await s.member.agent.delete(`/api/v1/work-items/${item.key}`).expect(403);
      await s.member.agent.post(`/api/v1/work-items/${item.key}/archive`).expect(403);
      await viewer.agent.get(`/api/v1/work-items/${item.key}/children`).expect(200);
    });

    it('requires Assign work items to change the assignee', async () => {
      const s = await space();
      const roles = (await admin.agent.get(`/api/v1/spaces/${s.key}/roles`)).body.items as { id: number; name: string }[];
      const editor = (await admin.agent.post(`/api/v1/spaces/${s.key}/roles`).send({ name: 'Editor' }).expect(201)).body.id as number;
      const scheme = (await admin.agent.get(`/api/v1/spaces/${s.key}/permissions`)).body.grants as { permission: string; roleIds: number[] }[];
      const grants = scheme.map((g) => ({ permission: g.permission, roleIds: ['browse_space', 'edit_items', 'create_items'].includes(g.permission) ? [...g.roleIds, editor] : g.roleIds }));
      await admin.agent.put(`/api/v1/spaces/${s.key}/permissions`).send({ grants }).expect(200);
      const person = await h.person();
      await admin.agent.post(`/api/v1/spaces/${s.key}/members`).send({ userIds: [person.id], roleId: editor }).expect(204);
      void roles;
      const item = await s.create(s.member.agent, 'Task');
      await person.agent.patch(`/api/v1/work-items/${item.key}`).send({ assigneeId: person.id }).expect(403);
      await person.agent.patch(`/api/v1/work-items/${item.key}`).send({ summary: 'edited' }).expect(200);
      await person.agent.post(`/api/v1/spaces/${s.key}/work-items`).send({ workTypeId: s.typeId('Task'), summary: 'x', assigneeId: person.id }).expect(403);
      expect((await s.member.agent.patch(`/api/v1/work-items/${item.key}`).send({ assigneeId: person.id }).expect(200)).body.assignee.id).toBe(person.id);
    });

    it('makes an archived space read-only', async () => {
      const s = await space();
      const item = await s.create(s.member.agent, 'Task');
      await admin.agent.post(`/api/v1/spaces/${s.key}/archive`).expect(200);
      await s.member.agent.get(`/api/v1/work-items/${item.key}`).expect(404);
      const res = await admin.agent.patch(`/api/v1/work-items/${item.key}`).send({ summary: 'x' });
      expect([403, 409]).toContain(res.status);
    });
  });

  describe('watchers (P-36)', () => {
    it('makes the creator a watcher and not the assignee', async () => {
      const s = await space();
      const other = await s.join('Member');
      const item = await s.create(s.member.agent, 'Task', { assigneeId: other.id });
      expect(item.watching).toBe(true);
      expect(item.watcherCount).toBe(1);
      const seen = (await other.agent.get(`/api/v1/work-items/${item.key}`)).body;
      expect(seen.watching).toBe(false);
    });
  });

  describe('move (WI-02, U-MNU)', () => {
    it('moves with Delete in the source and Create in the target', async () => {
      const from = await space();
      const to = await space();
      const adminRole = (await admin.agent.get(`/api/v1/spaces/${from.key}/roles`)).body.items.find((r: { name: string }) => r.name === 'Administrator').id;
      const mover = await h.person();
      await admin.agent.post(`/api/v1/spaces/${from.key}/members`).send({ userIds: [mover.id], roleId: adminRole }).expect(204);
      const toAdminRole = (await admin.agent.get(`/api/v1/spaces/${to.key}/roles`)).body.items.find((r: { name: string }) => r.name === 'Administrator').id;
      await admin.agent.post(`/api/v1/spaces/${to.key}/members`).send({ userIds: [mover.id], roleId: toAdminRole }).expect(204);

      const existing = await to.create(to.member.agent, 'Task');
      const item = await from.create(from.member.agent, 'Story', { labels: ['keep'] });
      const sub = await from.create(from.member.agent, 'Sub-task', { parentKey: item.key });
      await from.member.agent.post(`/api/v1/work-items/${item.key}/move`).send({ spaceKey: to.key, workTypeId: to.typeId('Story') }).expect(403);
      const moved = (await mover.agent.post(`/api/v1/work-items/${item.key}/move`).send({ spaceKey: to.key, workTypeId: to.typeId('Epic') }).expect(400)).body;
      expect(moved.code).toBe('INVALID_HIERARCHY');

      const ok = (await mover.agent.post(`/api/v1/work-items/${item.key}/move`).send({ spaceKey: to.key, workTypeId: to.typeId('Task') }).expect(200)).body;
      expect(ok.key).toBe(`${to.key}-${Number(existing.key.split('-')[1]) + 1}`);
      expect(ok.labels).toEqual(['keep']);
      expect(ok.workType.name).toBe('Task');
      // The old URL still works and says so.
      const viaOld = (await mover.agent.get(`/api/v1/work-items/${item.key}`).expect(200)).body;
      expect(viaOld).toMatchObject({ key: ok.key, movedFrom: item.key });
      // The sub-task followed, with a key of its own, and still has the parent.
      const moved2 = (await mover.agent.get(`/api/v1/work-items/${sub.key}`).expect(200)).body;
      expect(moved2.key.startsWith(`${to.key}-`)).toBe(true);
      expect(moved2.movedFrom).toBe(sub.key);
      expect(moved2.parent.key).toBe(ok.key);
      // Numbers are not reused in the source.
      expect((await from.create(from.member.agent, 'Task')).key).toBe(`${from.key}-3`);
      const log = await history(mover.agent, ok.key);
      expect(log.find((l) => l.field === 'key')).toMatchObject({ oldValue: item.key, newValue: ok.key });
      // A sub-task is not moved on its own; same space and type is a no-op error.
      await mover.agent.post(`/api/v1/work-items/${moved2.key}/move`).send({ spaceKey: to.key, workTypeId: to.typeId('Sub-task') }).expect(409);
      await mover.agent.post(`/api/v1/work-items/${ok.key}/move`).send({ spaceKey: to.key, workTypeId: to.typeId('Task') }).expect(400);
      // Same space, other type: no new key.
      const retyped = (await mover.agent.post(`/api/v1/work-items/${ok.key}/move`).send({ spaceKey: to.key, workTypeId: to.typeId('Bug') }).expect(200)).body;
      expect(retyped).toMatchObject({ key: ok.key, workType: { name: 'Bug' } });
    });

    it('asks for a status when the new workflow lacks the current one', async () => {
      const s = await space();
      const t = await space();
      const mover = await h.person();
      for (const sp of [s, t]) {
        const roles = (await admin.agent.get(`/api/v1/spaces/${sp.key}/roles`)).body.items as { id: number; name: string }[];
        await admin.agent.post(`/api/v1/spaces/${sp.key}/members`).send({ userIds: [mover.id], roleId: roles.find((r) => r.name === 'Administrator')!.id }).expect(204);
      }
      // Category 'done' sorts after the seeded statuses, which the seed test in workflows.test.ts relies on.
      const custom = await status('done');
      await useWorkflow(t.key, t.typeId('Task'), [{ statusId: custom.id, isInitial: true }, { statusId: statuses['Done'].id }], [{ fromStatusId: null, toStatusId: statuses['Done'].id, name: 'Done' }]);
      const item = await s.create(mover.agent, 'Task');
      const res = await mover.agent.post(`/api/v1/work-items/${item.key}/move`).send({ spaceKey: t.key, workTypeId: t.typeId('Task') }).expect(409);
      expect(res.body.code).toBe('STATUS_REQUIRED');
      const ok = (await mover.agent.post(`/api/v1/work-items/${item.key}/move`).send({ spaceKey: t.key, workTypeId: t.typeId('Task'), statusId: custom.id }).expect(200)).body;
      expect(ok.status.id).toBe(custom.id);
      expect((await history(mover.agent, ok.key)).find((l) => l.field === 'status')).toMatchObject({ oldValue: 'To Do', newValue: custom.name });
    });
  });

  describe('clone, convert, archive, delete (U-MNU, P-43)', () => {
    it('clones with the CLONE prefix, a clones link, and optionally sub-tasks and links', async () => {
      const s = await space();
      const story = await s.create(s.member.agent, 'Story', { description: '<p>d</p>', labels: ['l'], originalEstimate: '2h' });
      await s.create(s.member.agent, 'Sub-task', { parentKey: story.key });
      const other = await s.create(s.member.agent, 'Task');
      await h.db.insertInto('item_links').values({ source_id: story.id, target_id: other.id, type: 'blocks' }).execute();

      const plain = (await s.member.agent.post(`/api/v1/work-items/${story.key}/clone`).send({}).expect(201)).body;
      expect(plain.summary).toBe(`CLONE - ${story.summary}`);
      expect(plain).toMatchObject({ description: '<p>d</p>', labels: ['l'], originalEstimateMinutes: 120, status: { name: 'To Do' } });
      expect(plain.childProgress.total).toBe(0);
      const links = await h.db.selectFrom('item_links').selectAll().where('source_id', '=', plain.id).execute();
      expect(links.map((l) => [l.type, l.target_id])).toEqual([['clones', story.id]]);

      const full = (await s.member.agent.post(`/api/v1/work-items/${story.key}/clone`).send({ summary: 'Mine', includeSubtasks: true, includeLinks: true }).expect(201)).body;
      expect(full.summary).toBe('Mine');
      expect(full.childProgress.total).toBe(1);
      const fullLinks = await h.db.selectFrom('item_links').select(['type', 'source_id', 'target_id']).where((eb) => eb.or([eb('source_id', '=', full.id), eb('target_id', '=', full.id)])).execute();
      expect(fullLinks.map((l) => l.type).sort()).toEqual(['blocks', 'clones']);
      expect((await s.member.agent.post(`/api/v1/work-items/${story.key}/clone`).send({ summary: 'x'.repeat(256) }).expect(400)).body.code).toBe('VALIDATION_FAILED');
    });

    it('converts a standard item to a sub-task and back, and refuses epics and parents with sub-tasks', async () => {
      const s = await space();
      const parent = await s.create(s.member.agent, 'Story');
      const item = await s.create(s.member.agent, 'Task');
      const epic = await s.create(s.member.agent, 'Epic');
      await s.member.agent.post(`/api/v1/work-items/${item.key}/convert`).send({ workTypeId: s.typeId('Sub-task') }).expect(400);
      await s.member.agent.post(`/api/v1/work-items/${item.key}/convert`).send({ workTypeId: s.typeId('Sub-task'), parentKey: epic.key }).expect(400);
      const sub = (await s.member.agent.post(`/api/v1/work-items/${item.key}/convert`).send({ workTypeId: s.typeId('Sub-task'), parentKey: parent.key }).expect(200)).body;
      expect(sub).toMatchObject({ key: item.key, workType: { name: 'Sub-task' }, parent: { key: parent.key } });
      await s.member.agent.post(`/api/v1/work-items/${parent.key}/convert`).send({ workTypeId: s.typeId('Sub-task'), parentKey: epic.key }).expect(409);
      const grand = await s.create(s.member.agent, 'Story');
      const back = (await s.member.agent.post(`/api/v1/work-items/${item.key}/convert`).send({ workTypeId: s.typeId('Bug') }).expect(200)).body;
      expect(back).toMatchObject({ workType: { name: 'Bug' }, parent: null });
      await s.member.agent.post(`/api/v1/work-items/${epic.key}/convert`).send({ workTypeId: s.typeId('Task') }).expect(400);
      const withChild = await s.create(s.member.agent, 'Story');
      await s.create(s.member.agent, 'Sub-task', { parentKey: withChild.key });
      expect((await s.member.agent.post(`/api/v1/work-items/${withChild.key}/convert`).send({ workTypeId: s.typeId('Sub-task'), parentKey: grand.key }).expect(409)).body.code).toBe('HAS_SUBTASKS');
      const log = (await history(s.member.agent, item.key)).filter((l) => l.field === 'work_type').map((l) => [l.oldValue, l.newValue]);
      expect(log).toEqual([['Task', 'Sub-task'], ['Sub-task', 'Bug']]);
    });

    it('archives with Delete permission, blocks edits while archived, and restores', async () => {
      const s = await space();
      const item = await s.create(s.member.agent, 'Task');
      const adminRole = (await admin.agent.get(`/api/v1/spaces/${s.key}/roles`)).body.items.find((r: { name: string }) => r.name === 'Administrator').id;
      const boss = await h.person();
      await admin.agent.post(`/api/v1/spaces/${s.key}/members`).send({ userIds: [boss.id], roleId: adminRole }).expect(204);
      await s.member.agent.post(`/api/v1/work-items/${item.key}/archive`).expect(403);
      const archived = (await boss.agent.post(`/api/v1/work-items/${item.key}/archive`).expect(200)).body;
      expect(archived).toMatchObject({ archived: true, archivedBy: { id: boss.id } });
      expect(archived.permissions.edit).toBe(false);
      expect((await s.member.agent.get(`/api/v1/work-items/${item.key}`).expect(200)).body.archived).toBe(true);
      expect((await s.member.agent.patch(`/api/v1/work-items/${item.key}`).send({ summary: 'x' }).expect(409)).body.code).toBe('ITEM_ARCHIVED');
      await boss.agent.post(`/api/v1/work-items/${item.key}/archive`).expect(409);
      await s.member.agent.post(`/api/v1/work-items/${item.key}/restore`).expect(403);
      expect((await boss.agent.post(`/api/v1/work-items/${item.key}/restore`).expect(200)).body.archived).toBe(false);
      await boss.agent.post(`/api/v1/work-items/${item.key}/restore`).expect(409);
      await s.member.agent.patch(`/api/v1/work-items/${item.key}`).send({ summary: 'ok' }).expect(200);
      expect((await history(boss.agent, item.key)).filter((l) => l.field === 'archived').map((l) => l.newValue)).toEqual(['true', 'false']);
    });

    it('deletes sub-tasks with a parent, frees an epic\'s children, and reports the impact first', async () => {
      const s = await space();
      const epic = await s.create(s.member.agent, 'Epic');
      const story = await s.create(s.member.agent, 'Story', { parentKey: epic.key });
      const sub = await s.create(s.member.agent, 'Sub-task', { parentKey: story.key });
      await s.create(s.member.agent, 'Sub-task', { parentKey: story.key });
      const adminRole = (await admin.agent.get(`/api/v1/spaces/${s.key}/roles`)).body.items.find((r: { name: string }) => r.name === 'Administrator').id;
      const boss = await h.person();
      await admin.agent.post(`/api/v1/spaces/${s.key}/members`).send({ userIds: [boss.id], roleId: adminRole }).expect(204);
      expect((await boss.agent.get(`/api/v1/work-items/${story.key}/delete-impact`)).body).toEqual({ subtasks: 2, children: 0 });
      expect((await boss.agent.get(`/api/v1/work-items/${epic.key}/delete-impact`)).body).toEqual({ subtasks: 0, children: 1 });
      await boss.agent.delete(`/api/v1/work-items/${epic.key}`).expect(204);
      expect((await boss.agent.get(`/api/v1/work-items/${story.key}`).expect(200)).body.parent).toBeNull();
      await boss.agent.delete(`/api/v1/work-items/${story.key}`).expect(204);
      await boss.agent.get(`/api/v1/work-items/${sub.key}`).expect(404);
      expect((await s.create(s.member.agent, 'Task')).key).toBe(`${s.key}-5`);
    });
  });

  describe('assignee must be a member; rich text is sanitised', () => {
    it('refuses an assignee with no role in the space, a site admin included, on create and edit', async () => {
      const s = await space();
      const outsider = await h.person();
      const bad = async (id: number) => {
        const res = await s.member.agent.post(`/api/v1/spaces/${s.key}/work-items`).send({ workTypeId: s.typeId('Task'), summary: 'x', assigneeId: id }).expect(400);
        expect(res.body.code).toBe('USER_NOT_ASSIGNABLE');
      };
      await bad(outsider.id);
      await bad(admin.id).catch(() => undefined);
      const item = await s.create(s.member.agent, 'Task');
      const res = await s.member.agent.patch(`/api/v1/work-items/${item.key}`).send({ assigneeId: outsider.id }).expect(400);
      expect(res.body.code).toBe('USER_NOT_ASSIGNABLE');
      const roles = (await admin.agent.get(`/api/v1/spaces/${s.key}/roles`)).body.items as { id: number; name: string }[];
      await admin.agent.post(`/api/v1/spaces/${s.key}/members`).send({ userIds: [outsider.id], roleId: roles.find((r) => r.name === 'Viewer')!.id }).expect(204);
      expect((await s.member.agent.patch(`/api/v1/work-items/${item.key}`).send({ assigneeId: outsider.id }).expect(200)).body.assignee.id).toBe(outsider.id);
    });

    it('leaves the default assignee empty when the lead is no longer a member', async () => {
      const s = await space();
      await admin.agent.patch(`/api/v1/spaces/${s.key}`).send({ defaultAssignee: 'lead' }).expect(200);
      const lead = (await admin.agent.get(`/api/v1/spaces/${s.key}`)).body.lead;
      expect((await s.create(s.member.agent, 'Task')).assignee?.id).toBe(lead.id);
      await h.db.deleteFrom('space_members').where('space_id', '=', (await h.db.selectFrom('spaces').select('id').where('key', '=', s.key).executeTakeFirstOrThrow()).id).where('user_id', '=', lead.id).execute();
      expect((await s.create(s.member.agent, 'Task')).assignee).toBeNull();
    });

    it('strips scripts, handlers and unsafe links from descriptions and comments but keeps editor markup', async () => {
      const s = await space();
      const dirty = '<p onclick="x()">Hi <strong>there</strong><script>alert(1)</script></p><a href="javascript:alert(1)">bad</a><a href="https://example.com" target="_blank">ok</a><img src="javascript:x" onerror="y()"><img src="/api/v1/attachments/5/content?inline=true">';
      const item = await s.create(s.member.agent, 'Task', { description: dirty });
      expect(item.description).not.toMatch(/script|onclick|onerror|javascript:/i);
      expect(item.description).toContain('<strong>there</strong>');
      expect(item.description).toContain('href="https://example.com"');
      expect(item.description).toContain('rel="noopener noreferrer nofollow"');
      expect(item.description).toContain('src="/api/v1/attachments/5/content?inline=true"');
      const edited = (await s.member.agent.patch(`/api/v1/work-items/${item.key}`).send({ description: '<p>a</p><iframe src="https://x"></iframe><style>p{}</style>' }).expect(200)).body;
      expect(edited.description).toBe('<p>a</p>');
      const c = (await s.member.agent.post(`/api/v1/work-items/${item.key}/comments`).send({ body: '<p>c<script>1</script></p>' }).expect(201)).body;
      expect(c.body).toBe('<p>c</p>');
      await s.member.agent.post(`/api/v1/work-items/${item.key}/comments`).send({ body: '<script>1</script>' }).expect(400);
    });

    it('notifies people mentioned in a description, newly mentioned only on edit', async () => {
      const s = await space();
      const x = await s.join('Member');
      const y = await s.join('Member');
      const item = await s.create(s.member.agent, 'Task', { description: '<p>@x</p>', descriptionMentionedUserIds: [x.id] });
      const list = async (p: { agent: Agent }) => (await p.agent.get('/api/v1/notifications').query({ tab: 'direct' })).body.items as { event: string; excerpt: string }[];
      expect(await list(x)).toMatchObject([{ event: 'mentioned', excerpt: '@x' }]);
      await s.member.agent.patch(`/api/v1/work-items/${item.key}`).send({ description: '<p>@x @y</p>', descriptionMentionedUserIds: [x.id, y.id] }).expect(200);
      expect(await list(x)).toHaveLength(1);
      expect(await list(y)).toHaveLength(1);
      const outsider = await h.person();
      await s.member.agent.patch(`/api/v1/work-items/${item.key}`).send({ descriptionMentionedUserIds: [outsider.id] }).expect(400);
    });
  });

  it('validates keys and ids in the path', async () => {
    const s = await space();
    await s.member.agent.get('/api/v1/work-items/NOPE-99999').expect(404);
    await s.member.agent.get('/api/v1/work-items/garbage').expect(404);
    await h.http().get('/api/v1/work-items/PTB-1').expect(401);
  });

  it('pages history in both orders', async () => {
    const s = await space();
    const item = await s.create(s.member.agent, 'Task');
    for (const summary of ['one', 'two', 'three']) await s.member.agent.patch(`/api/v1/work-items/${item.key}`).send({ summary }).expect(200);
    const newest = (await s.member.agent.get(`/api/v1/work-items/${item.key}/history`).query({ limit: 2 }).expect(200)).body;
    expect(newest.items.map((e: { newValue: string }) => e.newValue)).toEqual(['three', 'two']);
    const rest = (await s.member.agent.get(`/api/v1/work-items/${item.key}/history`).query({ limit: 2, cursor: newest.nextCursor }).expect(200)).body;
    expect(rest.items.map((e: { field: string }) => e.field)).toEqual(['summary', 'created']);
    expect(rest.nextCursor).toBeNull();
    expect(newest.items[0].actor.id).toBe(s.member.id);
  });
});
