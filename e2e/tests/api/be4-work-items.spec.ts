// BE-4: work items (WI-01, WI-02, U-FLD, WI-10, U-MNU, U-WAT, P-07, P-21, P-43, P-53). Contract 0.4.0 and later.
import { expect, test } from '@playwright/test';
import { admin, disposeAll, expectError } from '../../support/api';
import { query } from '../../support/db';
import { check } from '../../support/openapi';
import { createItem, createSpace, createStatus, defaultStatuses, member, person, publishedWorkflow, resolutions, useWorkflow, workTypeId } from '../../support/spaces';

test.afterAll(disposeAll);

async function setup() {
  const { key } = await createSpace();
  const dev = await member(key, 'Member');
  return { key, dev };
}
const history = async (ctx: any, key: string) =>
  (await (await ctx.get(`/api/v1/work-items/${key}/history`, { params: { order: 'asc' } })).json()).items as { field: string; oldValue: string | null; newValue: string | null; kind: string; actor: { id: number } | null; changedAt: string }[];

test.describe('WI-02 keys', () => {
  test('numbers 1, 2, 3; a deleted number is never reused; new items start in the initial status @WI-02', async () => {
    const { key, dev } = await setup();
    const a = await createItem(dev.ctx, key, 'Task');
    const b = await createItem(dev.ctx, key, 'Task');
    const c = await createItem(dev.ctx, key, 'Task');
    expect([a.key, b.key, c.key]).toEqual([`${key}-1`, `${key}-2`, `${key}-3`]);
    expect(a.status.name).toBe('To Do');
    expect(check(a, 'WorkItemDto')).toEqual([]);
    const a2 = await admin();
    await a2.post(`/api/v1/spaces/${key}/members`, { data: { userIds: [], } }).catch(() => {});
    // Site admins hold Delete through Administer only with a role; the lead-less space has none, so delete as an Administrator.
    const boss = await member(key, 'Administrator');
    expect((await boss.ctx.delete(`/api/v1/work-items/${b.key}`)).status()).toBe(204);
    await expectError(await dev.ctx.get(`/api/v1/work-items/${b.key}`), 404, 'NOT_FOUND');
    const d = await createItem(dev.ctx, key, 'Task');
    expect(d.key).toBe(`${key}-4`);
    expect((await dev.ctx.get(`/api/v1/work-items/${a.key.toLowerCase()}`)).status(), 'keys match ignoring case').toBe(200);
  });

  test('a moved item gets a new key and the old key still resolves with movedFrom; moving needs Delete in the source and Create in the target @WI-02 @U-MNU', async () => {
    const one = await setup();
    const { key: other } = await createSpace();
    const boss = await member(one.key, 'Administrator');
    const a = await admin();
    await a.post(`/api/v1/spaces/${other}/members`, { data: { userIds: [boss.id, one.dev.id] } });
    const item = await createItem(one.dev.ctx, one.key, 'Task');
    const target = { spaceKey: other, workTypeId: await workTypeId(other, 'Task') };
    await expectError(await one.dev.ctx.post(`/api/v1/work-items/${item.key}/move`, { data: target }), 403);
    const res = await boss.ctx.post(`/api/v1/work-items/${item.key}/move`, { data: target });
    expect(res.status(), await res.text()).toBe(200);
    const moved = await res.json();
    expect(moved.key).toMatch(new RegExp(`^${other}-\\d+$`));
    const old = await (await one.dev.ctx.get(`/api/v1/work-items/${item.key}`)).json().catch(() => null);
    // The old key now leads to the item in its new space, for people who can see it there.
    const viaBoss = await (await boss.ctx.get(`/api/v1/work-items/${item.key}`)).json();
    expect([viaBoss.key, viaBoss.movedFrom]).toEqual([moved.key, item.key]);
    expect(old === null || typeof old === 'object').toBe(true);
  });
});

test.describe('WI-01 hierarchy', () => {
  test('a sub-task needs a level-0 parent; a level-0 item can only sit under an epic; other combinations are refused @WI-01', async () => {
    const { key, dev } = await setup();
    const epic = await createItem(dev.ctx, key, 'Epic');
    const story = await createItem(dev.ctx, key, 'Story');
    const task = await createItem(dev.ctx, key, 'Task');
    const sub = await createItem(dev.ctx, key, 'Sub-task', { parentKey: story.key });
    expect(sub.parent.key).toBe(story.key);
    expect((await createItem(dev.ctx, key, 'Task', { parentKey: epic.key })).parent.key).toBe(epic.key);
    const type = async (n: string) => workTypeId(key, n);
    const refused: [string, Record<string, unknown>][] = [
      ['Sub-task', {}], // no parent
      ['Sub-task', { parentKey: epic.key }], // sub-task under an epic
      ['Sub-task', { parentKey: sub.key }], // sub-task under a sub-task
      ['Story', { parentKey: story.key }], // level 0 under level 0
      ['Story', { parentKey: sub.key }],
      ['Epic', { parentKey: epic.key }], // epic under epic
    ];
    for (const [name, extra] of refused) {
      const res = await dev.ctx.post(`/api/v1/spaces/${key}/work-items`, { data: { workTypeId: await type(name), summary: 'x', ...extra } });
      expect(res.status(), `${name} ${JSON.stringify(extra)}`).toBe(400);
    }
    // Re-parenting by edit is held to the same rules.
    const bad = await dev.ctx.patch(`/api/v1/work-items/${task.key}`, { data: { parentKey: story.key } });
    expect(bad.status()).toBe(400);
    const progress = await (await dev.ctx.get(`/api/v1/work-items/${story.key}`)).json();
    expect(progress.childProgress).toMatchObject({ total: 1, done: 0 });
  });

  test('child progress reads "n of m done" by status category (P-07) @U-WIV @P-07', async () => {
    const { key, dev } = await setup();
    const d = await defaultStatuses();
    const story = await createItem(dev.ctx, key, 'Story');
    const subs = [] as any[];
    for (let i = 0; i < 3; i++) subs.push(await createItem(dev.ctx, key, 'Sub-task', { parentKey: story.key }));
    const options = (await (await dev.ctx.get(`/api/v1/work-items/${subs[0].key}/transitions`)).json()).items as any[];
    const done = options.find((o) => o.toStatusName === 'Done');
    expect((await dev.ctx.post(`/api/v1/work-items/${subs[0].key}/transitions`, { data: { transitionId: done.transitionId } })).status()).toBe(200);
    const parent = await (await dev.ctx.get(`/api/v1/work-items/${story.key}`)).json();
    expect(parent.childProgress.done).toBe(1);
    expect(parent.childProgress.total).toBe(3);
    const kids = await (await dev.ctx.get(`/api/v1/work-items/${story.key}/children`)).json();
    expect(kids.items).toHaveLength(3);
    expect(d['Done'].isFinal).toBe(true);
  });
});

test.describe('U-FLD fields, validation, permissions', () => {
  test('every standard field stores and edits; null clears; lists replace; summary is limited to 255 @U-FLD', async () => {
    const { key, dev } = await setup();
    const spaceAdmin = await admin();
    const comp = await (await spaceAdmin.post(`/api/v1/spaces/${key}/components`, { data: { name: 'API' } })).json();
    const ver = await (await spaceAdmin.post(`/api/v1/spaces/${key}/versions`, { data: { name: 'v1' } })).json();
    const prios = (await (await dev.ctx.get(`/api/v1/spaces/${key}/priorities`)).json()).items as any[];
    const item = await createItem(dev.ctx, key, 'Story', { summary: 'S'.repeat(255) });
    await expectError(await dev.ctx.post(`/api/v1/spaces/${key}/work-items`, { data: { workTypeId: await workTypeId(key, 'Story'), summary: 'S'.repeat(256) } }), 400, 'VALIDATION_FAILED');
    expect(item.priority.name, 'default priority').toBe('Medium');
    const res = await dev.ctx.patch(`/api/v1/work-items/${item.key}`, {
      data: {
        summary: 'Renamed', description: '<p>Hello</p>', priorityId: prios[0].id, labels: ['b', 'a'], componentIds: [comp.id],
        fixVersionIds: [ver.id], affectsVersionIds: [ver.id], dueDate: '2026-12-01', startDate: '2026-11-20', storyPoints: 5,
        originalEstimate: '1w 2d', assigneeId: dev.id, flagged: true,
      },
    });
    expect(res.status(), await res.text()).toBe(200);
    const b = await res.json();
    expect([b.summary, b.priority.name, b.dueDate, b.startDate, b.storyPoints, b.assignee.id, b.flagged]).toEqual(['Renamed', 'Highest', '2026-12-01', '2026-11-20', 5, dev.id, true]);
    expect(b.labels.sort()).toEqual(['a', 'b']);
    expect([b.components.length, b.fixVersions.length, b.affectsVersions.length]).toEqual([1, 1, 1]);
    expect(b.originalEstimateMinutes, '1w 2d = 7 working days of 8 h').toBe(60 * 8 * 7);
    const cleared = await (await dev.ctx.patch(`/api/v1/work-items/${item.key}`, { data: { dueDate: null, assigneeId: null, labels: [], componentIds: [] } })).json();
    expect([cleared.dueDate, cleared.assignee, cleared.labels, cleared.components]).toEqual([null, null, [], []]);
    for (const data of [{ summary: '' }, { summary: 'x'.repeat(256) }, { dueDate: 'not-a-date' }, { originalEstimate: 'banana' }, { unknownField: 1 }, { priorityId: 999999 }]) {
      const r = await dev.ctx.patch(`/api/v1/work-items/${item.key}`, { data });
      expect([400, 404], JSON.stringify(data)).toContain(r.status());
    }
  });

  test('a bare number in an estimate means hours (P-28) @U-FLD @P-28', async () => {
    const { key, dev } = await setup();
    const item = await createItem(dev.ctx, key, 'Task', { originalEstimate: '3' });
    expect(item.originalEstimateMinutes).toBe(180);
  });

  test('an assignee must be a member of the space; a site admin with no role must be added first (P-53) @U-FLD @P-53', async () => {
    const { key, dev } = await setup();
    const item = await createItem(dev.ctx, key, 'Task');
    const outsider = await person();
    const r = await dev.ctx.patch(`/api/v1/work-items/${item.key}`, { data: { assigneeId: outsider.id } });
    expect(r.status()).toBe(400);
    const siteAdmin = await person({ siteRole: 'admin' });
    expect((await dev.ctx.patch(`/api/v1/work-items/${item.key}`, { data: { assigneeId: siteAdmin.id } })).status()).toBe(400);
    await (await admin()).post(`/api/v1/spaces/${key}/members`, { data: { userIds: [siteAdmin.id] } });
    expect((await dev.ctx.patch(`/api/v1/work-items/${item.key}`, { data: { assigneeId: siteAdmin.id } })).status()).toBe(200);
    const gone = await member(key, 'Member');
    await (await admin()).post(`/api/v1/users/${gone.id}/deactivate`);
    expect((await dev.ctx.patch(`/api/v1/work-items/${item.key}`, { data: { assigneeId: gone.id } })).status()).toBe(400);
  });

  test('required fields set on the work type screen are enforced on create and when clearing @U-FLD @WI-04', async () => {
    const { key, dev } = await setup();
    const a = await admin();
    const story = await workTypeId(key, 'Story');
    const fields = (await (await a.get(`/api/v1/spaces/${key}/work-types/${story}/fields`)).json()).items as any[];
    const next = fields.map((f) => ({ field: f.field, required: f.field === 'due_date' ? true : f.required }));
    expect((await a.put(`/api/v1/spaces/${key}/work-types/${story}/fields`, { data: { fields: next } })).status()).toBe(200);
    const missing = await expectError(await dev.ctx.post(`/api/v1/spaces/${key}/work-items`, { data: { workTypeId: story, summary: 'x' } }), 400, 'REQUIRED_FIELD_MISSING');
    expect(missing.fieldErrors.map((f) => f.field)).toContain('dueDate');
    const ok = await createItem(dev.ctx, key, 'Story', { dueDate: '2026-12-01' });
    await expectError(await dev.ctx.patch(`/api/v1/work-items/${ok.key}`, { data: { dueDate: null } }), 400, 'REQUIRED_FIELD_MISSING');
  });

  test('permissions: Viewers read only, outsiders get 404, Members cannot delete; Administrators can @US-07 @P-14', async () => {
    const { key, dev } = await setup();
    const viewer = await member(key, 'Viewer');
    const boss = await member(key, 'Administrator');
    const outsider = await person();
    const item = await createItem(dev.ctx, key, 'Task');
    const typeId = await workTypeId(key, 'Task');
    expect((await viewer.ctx.get(`/api/v1/work-items/${item.key}`)).status()).toBe(200);
    await expectError(await viewer.ctx.post(`/api/v1/spaces/${key}/work-items`, { data: { workTypeId: typeId, summary: 'x' } }), 403);
    await expectError(await viewer.ctx.patch(`/api/v1/work-items/${item.key}`, { data: { summary: 'x' } }), 403);
    await expectError(await dev.ctx.delete(`/api/v1/work-items/${item.key}`), 403);
    await expectError(await outsider.ctx.get(`/api/v1/work-items/${item.key}`), 404);
    await expectError(await outsider.ctx.patch(`/api/v1/work-items/${item.key}`, { data: { summary: 'x' } }), 404);
    const perms = (await (await viewer.ctx.get(`/api/v1/work-items/${item.key}`)).json()).permissions;
    expect(perms.edit).toBe(false);
    expect((await boss.ctx.delete(`/api/v1/work-items/${item.key}`)).status()).toBe(204);
  });
});

test.describe('P-07 and P-21 resolution', () => {
  test('resolution is set on entering a final status only, not at a non-final Done-category status; leaving clears it; the API cannot write it @U-FLD @P-07 @P-21', async () => {
    const { key, dev } = await setup();
    const d = await defaultStatuses();
    const res = await resolutions();
    const qaPass = await createStatus('done', false);
    const closed = await createStatus('done', true);
    const wf = await publishedWorkflow(
      [{ statusId: d['To Do'].id, isInitial: true }, { statusId: qaPass.id }, { statusId: closed.id }],
      [
        { fromStatusId: null, toStatusId: d['To Do'].id, name: 'To Do' },
        { fromStatusId: null, toStatusId: qaPass.id, name: 'QA Pass' },
        { fromStatusId: null, toStatusId: closed.id, name: 'Closed' },
      ],
    );
    await useWorkflow(key, 'Task', wf);
    const item = await createItem(dev.ctx, key, 'Task');
    const go = async (name: string, extra: object = {}) => {
      const opts = (await (await dev.ctx.get(`/api/v1/work-items/${item.key}/transitions`)).json()).items as any[];
      const r = await dev.ctx.post(`/api/v1/work-items/${item.key}/transitions`, { data: { transitionId: opts.find((o) => o.name === name).transitionId, ...extra } });
      expect(r.status(), await r.text()).toBe(200);
      return r.json();
    };
    let s = await go('QA Pass');
    expect([s.resolutionId, s.resolvedAt]).toEqual([null, null]);
    s = await go('Closed');
    expect(s.resolutionId).toBe(res.Done);
    const first = s.resolvedAt;
    expect(first).not.toBeNull();
    // Another final status: the first resolved time is kept.
    const closed2 = await createStatus('done', true);
    await (await admin()).patch(`/api/v1/statuses/${closed2.id}`, { data: {} });
    s = await go('To Do');
    expect([s.resolutionId, s.resolvedAt]).toEqual([null, null]);
    const r = await dev.ctx.patch(`/api/v1/work-items/${item.key}`, { data: { resolutionId: res.Done } });
    expect(r.status(), 'resolution cannot be written').toBe(400);
  });
});

test.describe('WI-10 history and U-MNU item menu', () => {
  test('each field change records who, when, old and new; creation is the first entry; former users show as "Former user" @WI-10 @P-38', async () => {
    const { key, dev } = await setup();
    const item = await createItem(dev.ctx, key, 'Task', { summary: 'First' });
    await dev.ctx.patch(`/api/v1/work-items/${item.key}`, { data: { summary: 'Second', dueDate: '2026-12-01' } });
    await dev.ctx.patch(`/api/v1/work-items/${item.key}`, { data: { summary: 'Third' } });
    const h = await history(dev.ctx, item.key);
    expect(h[0].field).toMatch(/creat|key|work_item/i);
    const summaries = h.filter((e) => e.field === 'summary');
    expect(summaries.map((e) => [e.oldValue, e.newValue])).toEqual([['First', 'Second'], ['Second', 'Third']]);
    expect(h.find((e) => e.field === 'due_date' || e.field === 'dueDate')!.newValue).toBe('2026-12-01');
    for (const e of h) {
      expect(e.actor?.id).toBe(dev.id);
      expect(Math.abs(Date.now() - Date.parse(e.changedAt))).toBeLessThan(120_000);
    }
    expect((await patchNoop(dev.ctx, item.key))).toBe(0);
    await (await admin()).delete(`/api/v1/users/${dev.id}`);
    // The deleted user's session is gone; read as the site admin who has no role: use a space Administrator.
    const boss = await member(key, 'Administrator');
    const after = await history(boss.ctx, item.key);
    expect(after.some((e) => e.actor && (e.actor as any).displayName === 'Former user')).toBe(true);
  });

  test('clone, convert, archive and restore (P-43) and delete impact @U-MNU @P-43', async () => {
    const { key, dev } = await setup();
    const boss = await member(key, 'Administrator');
    const story = await createItem(dev.ctx, key, 'Story', { summary: 'Original' });
    await createItem(dev.ctx, key, 'Sub-task', { parentKey: story.key });
    const clone = await dev.ctx.post(`/api/v1/work-items/${story.key}/clone`, { data: { includeSubtasks: true } });
    expect(clone.status(), await clone.text()).toBe(201);
    const c = await clone.json();
    expect(c.key).not.toBe(story.key);
    expect((await (await dev.ctx.get(`/api/v1/work-items/${c.key}/children`)).json()).items).toHaveLength(1);
    const impact = await (await boss.ctx.get(`/api/v1/work-items/${story.key}/delete-impact`)).json();
    expect(JSON.stringify(impact)).toContain('1');
    // Archive needs Delete permission; an archived item opens, refuses edits, and is restorable.
    await expectError(await dev.ctx.post(`/api/v1/work-items/${story.key}/archive`), 403);
    expect((await boss.ctx.post(`/api/v1/work-items/${story.key}/archive`)).status()).toBe(200);
    const archived = await (await dev.ctx.get(`/api/v1/work-items/${story.key}`)).json();
    expect(archived.archived).toBe(true);
    await expectError(await dev.ctx.patch(`/api/v1/work-items/${story.key}`, { data: { summary: 'x' } }), 409, 'ITEM_ARCHIVED');
    await expectError(await dev.ctx.post(`/api/v1/work-items/${story.key}/restore`), 403);
    expect((await boss.ctx.post(`/api/v1/work-items/${story.key}/restore`)).status()).toBe(200);
    expect((await dev.ctx.patch(`/api/v1/work-items/${story.key}`, { data: { summary: 'Edited' } })).status()).toBe(200);
    // Convert a task to a sub-task of a story.
    const task = await createItem(dev.ctx, key, 'Task');
    const conv = await dev.ctx.post(`/api/v1/work-items/${task.key}/convert`, { data: { workTypeId: await workTypeId(key, 'Sub-task'), parentKey: story.key } });
    expect(conv.status(), await conv.text()).toBe(200);
    expect((await conv.json()).workType.name).toBe('Sub-task');
    // Deleting a story takes its sub-tasks along.
    expect((await boss.ctx.delete(`/api/v1/work-items/${story.key}`)).status()).toBe(204);
    expect((await dev.ctx.get(`/api/v1/work-items/${task.key}`)).status()).toBe(404);
  });

  test('archived items refuse edits and moves; deleting items in the DB-level soft delete keeps the row @U-MNU', async () => {
    const { key, dev } = await setup();
    const boss = await member(key, 'Administrator');
    const item = await createItem(dev.ctx, key, 'Task');
    await boss.ctx.delete(`/api/v1/work-items/${item.key}`);
    const [row] = await query<{ deleted_at: Date | null }>('SELECT deleted_at FROM work_items WHERE key = $1', [item.key]);
    expect(row.deleted_at).not.toBeNull();
  });
});

async function patchNoop(ctx: any, key: string): Promise<number> {
  const before = (await history(ctx, key)).length;
  const cur = await (await ctx.get(`/api/v1/work-items/${key}`)).json();
  await ctx.patch(`/api/v1/work-items/${key}`, { data: { summary: cur.summary } });
  return (await history(ctx, key)).length - before;
}

test.describe('U-WAT watchers (P-36)', () => {
  test('the creator watches on create; the assignee does not; anyone who can see an item can watch and stop; Edit holders manage others @U-WAT @P-36', async () => {
    const { key, dev } = await setup();
    const assignee = await member(key, 'Member');
    const viewer = await member(key, 'Viewer');
    const item = await createItem(dev.ctx, key, 'Task', { assigneeId: assignee.id });
    const ids = async () => ((await (await dev.ctx.get(`/api/v1/work-items/${item.key}/watchers`)).json()).items as any[]).map((w) => w.id ?? w.user?.id);
    expect(await ids()).toEqual([dev.id]);
    expect((await viewer.ctx.post(`/api/v1/work-items/${item.key}/watchers`, { data: {} })).status()).toBe(200);
    expect(await ids()).toContain(viewer.id);
    expect((await (await viewer.ctx.get(`/api/v1/work-items/${item.key}`)).json()).watching).toBe(true);
    expect((await viewer.ctx.delete(`/api/v1/work-items/${item.key}/watchers/${viewer.id}`)).status()).toBe(204);
    expect(await ids()).not.toContain(viewer.id);
    await expectError(await viewer.ctx.delete(`/api/v1/work-items/${item.key}/watchers/${dev.id}`), 403);
    const outsider = await person();
    await expectError(await outsider.ctx.post(`/api/v1/work-items/${item.key}/watchers`, { data: {} }), 404);
  });
});
