// PLAN section 7: the JIP scenario tests 1 to 7 end to end through the API (scenario 8, the admin setup rehearsal, is a screen test in
// ui/fe4-workflows.spec.ts). Each scenario is the story as the team would live it, not one rule.
import { expect, test } from '@playwright/test';
import { admin, disposeAll } from '../../support/api';
import { boardSpace, member, moveItem, person, workTypeId } from '../../support/spaces';

test.afterAll(disposeAll);

test('1. Plan a sprint: drag dated items in, leave the rest, start it; a due date alone does not bring an item in (D-04) @JIP-1 @D-04 @SC-05 @SC-08', async () => {
  const s = await boardSpace('scrum');
  const dated = [await s.create('Task', { dueDate: '2026-11-04' }), await s.create('Task', { dueDate: '2026-11-05' }), await s.create('Bug', { dueDate: '2026-11-06' })];
  const rest = [await s.create('Task'), await s.create('Task', { dueDate: '2026-11-20' }), await s.create('Task')];
  const before = await (await s.dev.ctx.get(`/api/v1/boards/${s.boardId}/planning`)).json();
  expect(before.backlog.rows.map((r: any) => r.key).sort(), 'every item starts in the backlog, dated or not').toEqual([...dated, ...rest].map((i) => i.key).sort());
  const sp = await (await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprints`, { data: {} })).json();
  expect(sp.name).toBe(`${s.key} Sprint 1`);
  expect((await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprint-items`, { data: { keys: dated.map((i) => i.key), sprintId: sp.id } })).status()).toBe(200);
  const end = (await (await s.boss.ctx.get(`/api/v1/boards/${s.boardId}/sprint-end`, { params: { start: '2026-11-02', weeks: 1 } })).json()).endDate;
  expect(end).toBe('2026-11-06');
  expect((await s.boss.ctx.post(`/api/v1/sprints/${sp.id}/start`, { data: { startDate: '2026-11-02', endDate: end } })).status()).toBe(200);
  const p = await (await s.dev.ctx.get(`/api/v1/boards/${s.boardId}/planning`)).json();
  expect(p.sprints[0].rows.map((r: any) => r.key).sort()).toEqual(dated.map((i) => i.key).sort());
  expect(p.backlog.rows.map((r: any) => r.key).sort(), 'the undated and later-dated items stay in the backlog').toEqual(rest.map((i) => i.key).sort());
  expect(p.sprints[0].state).toBe('active');
});

test('2. Daily work: To Do, In Progress, Done, log time, comment with a mention; resolution appears on Done and clears if reopened @JIP-2 @WI-07 @TT-04 @P-07', async () => {
  const s = await boardSpace('scrum');
  const colleague = await member(s.key, 'Member');
  const t = await s.create('Task', { assigneeId: s.dev.id, originalEstimate: '4h' });
  await moveItem(s.dev.ctx, t.key, 'In Progress');
  expect((await (await s.dev.ctx.get(`/api/v1/work-items/${t.key}`)).json()).resolution).toBeNull();
  const log = await (await s.dev.ctx.post(`/api/v1/work-items/${t.key}/worklogs`, { data: { timeSpent: '2h 30m', startedAt: new Date(Date.now() - 3600_000).toISOString() } })).json();
  expect([log.timeSpentMinutes, log.remainingEstimateMinutes]).toEqual([150, 90]);
  await s.dev.ctx.post(`/api/v1/work-items/${t.key}/comments`, { data: { body: '<p>Ready for review @colleague</p>', mentionedUserIds: [colleague.id] } });
  const note = ((await (await colleague.ctx.get('/api/v1/notifications', { params: { tab: 'direct' } })).json()).items as any[])[0];
  expect([note.event, note.workItem.key]).toEqual(['mentioned', t.key]);
  await moveItem(s.dev.ctx, t.key, 'Done');
  const done = await (await s.dev.ctx.get(`/api/v1/work-items/${t.key}`)).json();
  expect([done.resolution.name, done.resolvedAt !== null]).toEqual(['Done', true]);
  await moveItem(s.dev.ctx, t.key, 'To Do');
  const reopened = await (await s.dev.ctx.get(`/api/v1/work-items/${t.key}`)).json();
  expect([reopened.resolution, reopened.resolvedAt]).toEqual([null, null]);
  const hist = ((await (await s.dev.ctx.get(`/api/v1/work-items/${t.key}/history`)).json()).items as any[]).map((h) => h.field);
  expect(hist).toEqual(expect.arrayContaining(['status', 'resolution']));
});

test('3. Bug found in UAT: raise a UAT-Bug linked to the story; both items show the link in the right wording @JIP-3 @WI-09 @WI-01', async () => {
  const s = await boardSpace();
  const a = await admin();
  const uat = await a.post(`/api/v1/spaces/${s.key}/work-types`, { data: { name: 'UAT-Bug', icon: 'bug', color: 'uatBug' } });
  expect(uat.status(), await uat.text()).toBe(201);
  const story = await s.create('Story', { summary: 'Checkout flow' });
  const bug = await (await s.dev.ctx.post(`/api/v1/spaces/${s.key}/work-items`, { data: { workTypeId: await workTypeId(s.key, 'UAT-Bug'), summary: 'Total wrong in UAT' } })).json();
  const link = await s.dev.ctx.post(`/api/v1/work-items/${bug.key}/links`, { data: { wording: 'relates_to', targetKey: story.key } });
  expect(link.status(), await link.text()).toBe(201);
  const blocks = await s.dev.ctx.post(`/api/v1/work-items/${bug.key}/links`, { data: { wording: 'blocks', targetKey: story.key } });
  expect(blocks.status()).toBe(201);
  const onStory = (await (await s.dev.ctx.get(`/api/v1/work-items/${story.key}/links`)).json()).items as any[];
  expect(onStory.map((l) => [l.wording, l.item.key]).sort()).toEqual([['is_blocked_by', bug.key], ['relates_to', bug.key]].sort());
  const onBug = (await (await s.dev.ctx.get(`/api/v1/work-items/${bug.key}/links`)).json()).items as any[];
  expect(onBug.map((l) => l.wording).sort()).toEqual(['blocks', 'relates_to']);
  expect((await (await s.dev.ctx.get(`/api/v1/work-items/${bug.key}`)).json()).workType.name).toBe('UAT-Bug');
});

test('4. Complete a sprint with unfinished work: sub-tasks move with their parent; an open sub-task under a parent in the last column blocks (P-09, P-19) @JIP-4 @SC-15 @SC-16 @P-09 @P-19', async () => {
  const s = await boardSpace('scrum');
  const sp = await (await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprints`, { data: {} })).json();
  const next = await (await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprints`, { data: {} })).json();
  const finished = await s.create('Task');
  const open = await s.create('Story');
  const openSub = await s.create('Sub-task', { parentKey: open.key });
  const doneParent = await s.create('Story');
  const stuckSub = await s.create('Sub-task', { parentKey: doneParent.key });
  await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprint-items`, { data: { keys: [finished.key, open.key, doneParent.key], sprintId: sp.id } });
  await s.boss.ctx.post(`/api/v1/sprints/${sp.id}/start`, { data: { startDate: '2026-11-02', endDate: '2026-11-06' } });
  await moveItem(s.dev.ctx, finished.key, 'Done');
  await moveItem(s.dev.ctx, doneParent.key, 'Done');
  await moveItem(s.dev.ctx, stuckSub.key, 'In Progress');
  // The open sub-task under a parent in the last column blocks, with a clear message.
  const blocked = await s.boss.ctx.post(`/api/v1/sprints/${sp.id}/complete`, { data: { destination: { type: 'sprint', sprintId: next.id } } });
  expect(blocked.status()).toBe(409);
  const body = await blocked.json();
  expect(body.code).toBe('SPRINT_HAS_OPEN_SUBTASKS');
  expect(body.message.length).toBeGreaterThan(20);
  expect(body.details.subtasks.map((x: any) => x.key)).toEqual([stuckSub.key]);
  await moveItem(s.dev.ctx, stuckSub.key, 'Done');
  const ok = await (await s.boss.ctx.post(`/api/v1/sprints/${sp.id}/complete`, { data: { destination: { type: 'sprint', sprintId: next.id } } })).json();
  expect([ok.completed, ok.moved]).toEqual([3, 2]); // finished, doneParent and its sub-task are complete; the open story and its sub-task move
  const rows = (await (await s.dev.ctx.get(`/api/v1/boards/${s.boardId}/planning`)).json()).sprints[0].rows as any[];
  expect(rows.map((r) => r.key)).toEqual([open.key]);
  expect(rows[0].subtaskCount).toBe(1);
  expect((await (await s.dev.ctx.get(`/api/v1/work-items/${openSub.key}`)).json()).sprint.id, 'sub-tasks move with their parent').toBe(next.id);
});

test('5. Run two sprints in parallel: both start, each has its own board view, a selector lists both @JIP-5 @SC-09 @A-12', async () => {
  const s = await boardSpace('scrum');
  const [a, b] = [await (await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprints`, { data: {} })).json(), await (await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprints`, { data: { name: 'Hotfix sprint' } })).json()];
  const [x, y] = [await s.create('Task'), await s.create('Bug')];
  await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprint-items`, { data: { keys: [x.key], sprintId: a.id } });
  await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprint-items`, { data: { keys: [y.key], sprintId: b.id } });
  expect((await s.boss.ctx.post(`/api/v1/sprints/${a.id}/start`, { data: { startDate: '2026-11-02', endDate: '2026-11-06' } })).status()).toBe(200);
  expect((await s.boss.ctx.post(`/api/v1/sprints/${b.id}/start`, { data: { startDate: '2026-11-03', endDate: '2026-11-05' } })).status()).toBe(200);
  const first = await s.data();
  expect(first.activeSprints.map((x: any) => x.id)).toEqual([a.id, b.id]);
  expect(first.columns[0].cards.map((c: any) => c.key)).toEqual([x.key]);
  const second = await s.data(s.dev, s.boardId, { sprintId: b.id });
  expect(second.columns[0].cards.map((c: any) => c.key)).toEqual([y.key]);
});

test('6. A request arrives on Kanban, is picked up, done, released @JIP-6 @KB-06', async () => {
  const s = await boardSpace('kanban');
  const req = await s.create('Task', { summary: 'Add cost-savings label', labels: ['cost-savings'] });
  expect((await s.data()).columns[0].cards.map((c: any) => c.key)).toEqual([req.key]);
  await s.dev.ctx.patch(`/api/v1/work-items/${req.key}`, { data: { assigneeId: s.dev.id } });
  await moveItem(s.dev.ctx, req.key, 'In Progress');
  await moveItem(s.dev.ctx, req.key, 'Done');
  expect((await s.data()).columns[2].cards.map((c: any) => c.key)).toEqual([req.key]);
  await expect(async () => {
    const r = await s.dev.ctx.post(`/api/v1/boards/${s.boardId}/release`, { data: { name: '1.0' } });
    expect(r.status(), 'only Administer space can release (P-46)').toBe(403);
  }).toPass();
  const rel = await (await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/release`, { data: { name: '1.0', releaseDate: '2026-11-06' } })).json();
  expect(rel.released).toBe(1);
  expect((await s.data()).columns[2].cards).toEqual([]);
  const item = await (await s.dev.ctx.get(`/api/v1/work-items/${req.key}`)).json();
  expect(item.fixVersions.map((v: any) => v.name)).toEqual(['1.0']);
  const versions = (await (await s.dev.ctx.get(`/api/v1/spaces/${s.key}/versions`)).json()).items as any[];
  expect(versions.find((v) => v.name === '1.0').status).toBe('released');
});

test('7. An admin adds a person with a role and they see only what the role allows; a non-member cannot see the space (P-14) @JIP-7 @US-06 @US-07 @P-14', async () => {
  const s = await boardSpace();
  const item = await s.create('Task');
  const newcomer = await person();
  expect((await newcomer.ctx.get(`/api/v1/spaces/${s.key}`)).status(), 'a non-member cannot see the space').toBe(404);
  expect((await newcomer.ctx.get(`/api/v1/work-items/${item.key}`)).status()).toBe(404);
  const a = await admin();
  const roles = (await (await a.get(`/api/v1/spaces/${s.key}/roles`)).json()).items as any[];
  expect((await s.boss.ctx.post(`/api/v1/spaces/${s.key}/members`, { data: { userIds: [newcomer.id], roleId: roles.find((r) => r.name === 'Viewer').id } })).status()).toBe(204);
  expect((await newcomer.ctx.get(`/api/v1/work-items/${item.key}`)).status()).toBe(200);
  expect((await newcomer.ctx.patch(`/api/v1/work-items/${item.key}`, { data: { summary: 'nope' } })).status()).toBe(403);
  expect((await newcomer.ctx.post(`/api/v1/spaces/${s.key}/work-items`, { data: { workTypeId: await workTypeId(s.key, 'Task'), summary: 'x' } })).status()).toBe(403);
  await s.boss.ctx.patch(`/api/v1/spaces/${s.key}/members/${newcomer.id}`, { data: { roleId: roles.find((r) => r.name === 'Member').id } });
  expect((await newcomer.ctx.patch(`/api/v1/work-items/${item.key}`, { data: { summary: 'now ok' } })).status()).toBe(200);
  expect((await newcomer.ctx.delete(`/api/v1/work-items/${item.key}`)).status(), 'a Member still cannot delete').toBe(403);
});
