import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import request from 'supertest';
import { MIGRATIONS_DIR } from '../src/db/migrator';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Agent, createHarness } from './helpers/harness';

type H = Awaited<ReturnType<typeof createHarness>>;
type Person = { id: number; agent: Agent };

/**
 * BE-16 (RP-01 to RP-03, RP-05, SC-17, SC-21, P-70). One space with a week of history, stamped by hand so every figure
 * can be checked against a hand calculation. Week of Monday 2 Nov 2026, UTC. Story points are the estimate.
 *
 * Sprint S (started Mon 09:00, completed Fri 17:00): A5 B3 C8 F3 committed (19).
 *   Mon 10:00 A in progress.  Tue 12:00 F leaves (-3).  Tue 15:00 A done.  Wed 10:00 E5 joins.
 *   Wed 14:00 B re-estimated 3 to 5.  Thu 11:00 B done.  Wed 11:00 E in progress, Fri 16:00 E done.  Fri 17:00 C moves on.
 * Epic Ep: X3 (in the epic from the start, done Tue 15:00), Y5 (moved in Wed 10:00, done Thu 12:00).
 * Version V: P2 (in from Mon 09:30, done Tue 09:00), Q3 (in from Wed 09:00, done Thu 13:00).
 */
describe('reports (BE-16)', () => {
  let h: H;
  let admin: Person;
  let boss: Person;
  let dev: Person;
  let viewer: Person;
  let outsider: Person;
  let key = '';
  let boardId = 0;
  let sprintId = 0;
  let nextSprintId = 0;
  let versionId = 0;
  const k: Record<string, string> = {};
  const T = (day: number, hh: number, mm = 0) => new Date(Date.UTC(2026, 10, day, hh, mm));
  const url = (path: string, query: Record<string, string | number> = {}) => `/api/v1/boards/${boardId}/reports${path}?${new URLSearchParams(Object.entries(query).map(([a, b]) => [a, String(b)] as [string, string]))}`;
  const get = async (who: Person, path: string, query: Record<string, string | number> = {}) => {
    const res = await who.agent.get(url(path, query));
    expect(res.status, `${path} ${JSON.stringify(res.body)}`).toBe(200);
    return res.body;
  };
  const point = (series: { points: { date: string }[] }, date: string) => series.points.find((p) => p.date === date) as Record<string, any>;
  const itemId = async (itemKey: string) => (await h.db.selectFrom('work_items').select('id').where('key', '=', itemKey).executeTakeFirstOrThrow()).id;

  beforeAll(async () => {
    h = await createHarness();
    admin = await h.person('admin');
    boss = await h.person();
    dev = await h.person();
    viewer = await h.person();
    outsider = await h.person();
    key = h.spaceKey();
    await admin.agent.post('/api/v1/spaces').send({ template: 'scrum', name: key, key }).expect(201);
    await h.legacyAdministrator(admin.agent, key);
    const roles = (await admin.agent.get(`/api/v1/spaces/${key}/roles`)).body.items as { id: number; name: string }[];
    for (const [p, role] of [[boss, 'Administrator'], [dev, 'Member'], [viewer, 'Viewer']] as const) await admin.agent.post(`/api/v1/spaces/${key}/members`).send({ userIds: [p.id], roleId: roles.find((r) => r.name === role)!.id }).expect(204);
    const types = Object.fromEntries(((await admin.agent.get(`/api/v1/spaces/${key}/work-types`)).body.items as { id: number; name: string }[]).map((t) => [t.name, t.id]));
    boardId = (await admin.agent.get(`/api/v1/spaces/${key}`)).body.boards[0].id;
    await boss.agent.put(`/api/v1/boards/${boardId}/settings/estimation`).send({ statistic: 'story_points', timeTracking: true }).expect(200);
    const make = async (name: string, type: string, extra: Record<string, unknown> = {}) => {
      k[name] = (await dev.agent.post(`/api/v1/spaces/${key}/work-items`).send({ workTypeId: types[type], summary: `${name} item`, ...extra }).expect(201)).body.key;
    };
    const move = async (name: string, to: string) => {
      const list = (await dev.agent.get(`/api/v1/work-items/${k[name]}/transitions`)).body.items as { transitionId: number; toStatusName: string }[];
      await dev.agent.post(`/api/v1/work-items/${k[name]}/transitions`).send({ transitionId: list.find((t) => t.toStatusName === to)!.transitionId }).expect(200);
    };
    const sprintItems = (keys: string[], sid: number | null) => boss.agent.post(`/api/v1/boards/${boardId}/sprint-items`).send({ keys, sprintId: sid }).expect(200);

    await make('A', 'Task', { storyPoints: 5, originalEstimate: '4h' });
    await make('B', 'Task', { storyPoints: 3, originalEstimate: '1h' });
    await make('C', 'Task', { storyPoints: 8, originalEstimate: '2h', assigneeId: boss.id });
    await make('F', 'Task', { storyPoints: 3, assigneeId: dev.id });
    sprintId = (await boss.agent.post(`/api/v1/boards/${boardId}/sprints`).send({ name: 'Report sprint' }).expect(201)).body.id;
    nextSprintId = (await boss.agent.post(`/api/v1/boards/${boardId}/sprints`).send({ name: 'Next sprint' }).expect(201)).body.id;
    await sprintItems([k.A, k.B, k.C, k.F], sprintId);
    await boss.agent.post(`/api/v1/sprints/${sprintId}/start`).send({ startDate: '2026-11-02', endDate: '2026-11-06' }).expect(200);
    await move('A', 'In Progress');
    await sprintItems([k.F], null);
    await move('A', 'Done');
    await make('E', 'Task', { storyPoints: 5 });
    await sprintItems([k.E], sprintId);
    await dev.agent.patch(`/api/v1/work-items/${k.B}`).send({ storyPoints: 5 }).expect(200);
    await move('B', 'Done');
    await move('E', 'In Progress');
    await move('E', 'Done');
    await boss.agent.post(`/api/v1/sprints/${sprintId}/complete`).send({ destination: { type: 'sprint', sprintId: nextSprintId } }).expect(200);

    await make('Ep', 'Epic');
    await make('X', 'Task', { storyPoints: 3, parentKey: k.Ep });
    await make('Y', 'Task', { storyPoints: 5 });
    await dev.agent.patch(`/api/v1/work-items/${k.Y}`).send({ parentKey: k.Ep }).expect(200);
    await move('X', 'Done');
    await move('Y', 'Done');

    versionId = (await boss.agent.post(`/api/v1/spaces/${key}/versions`).send({ name: 'V1' }).expect(201)).body.id;
    await make('P', 'Task', { storyPoints: 2 });
    await make('Q', 'Task', { storyPoints: 3 });
    await dev.agent.patch(`/api/v1/work-items/${k.P}`).send({ fixVersionIds: [versionId] }).expect(200);
    await dev.agent.patch(`/api/v1/work-items/${k.Q}`).send({ fixVersionIds: [versionId] }).expect(200);
    await move('P', 'Done');
    await move('Q', 'Done');

    // Work logged: A 2h and B 1h inside the week, C 30m before it.
    await dev.agent.post(`/api/v1/work-items/${k.A}/worklogs`).send({ timeSpent: '2h', startedAt: T(3, 10).toISOString() }).expect(201);
    await dev.agent.post(`/api/v1/work-items/${k.B}/worklogs`).send({ timeSpent: '1h', startedAt: T(5, 10).toISOString() }).expect(201);
    await dev.agent.post(`/api/v1/work-items/${k.C}/worklogs`).send({ timeSpent: '30m', startedAt: T(-12, 10).toISOString() }).expect(201);

    // ---- Stamp the history onto the week. Everything above ran in a second; this is when it "happened". ----
    const spaceId = (await h.db.selectFrom('spaces').select('id').where('key', '=', key).executeTakeFirstOrThrow()).id;
    await h.db.updateTable('work_items').set({ created_at: T(2, 8) }).where('space_id', '=', spaceId).execute();
    const stamp = async (name: string, field: string, newValue: string, at: Date) => {
      const res = await h.db.updateTable('history').set({ changed_at: at }).where('work_item_id', '=', await itemId(k[name])).where('field', '=', field).where('new_value', '=', newValue).executeTakeFirst();
      expect(Number(res.numUpdatedRows), `${name} ${field} ${newValue}`).toBe(1);
    };
    const resolved = async (name: string, at: Date) => h.db.updateTable('work_items').set({ resolved_at: at }).where('key', '=', k[name]).execute();
    await stamp('A', 'status', 'In Progress', T(2, 10));
    await stamp('A', 'status', 'Done', T(3, 15));
    await stamp('B', 'status', 'Done', T(5, 11));
    await stamp('B', 'story_points', '5', T(4, 14));
    await stamp('E', 'status', 'In Progress', T(4, 11));
    await stamp('E', 'status', 'Done', T(6, 16));
    await stamp('X', 'status', 'Done', T(3, 15));
    await stamp('Y', 'status', 'Done', T(5, 12));
    await stamp('Y', 'parent', k.Ep, T(4, 10));
    await stamp('P', 'status', 'Done', T(3, 9));
    await stamp('Q', 'status', 'Done', T(5, 13));
    await stamp('P', 'fix_versions', 'V1', T(2, 9, 30));
    await stamp('Q', 'fix_versions', 'V1', T(4, 9));
    for (const [name, at] of [['A', T(3, 15)], ['B', T(5, 11)], ['E', T(6, 16)], ['X', T(3, 15)], ['Y', T(5, 12)], ['P', T(3, 9)], ['Q', T(5, 13)]] as const) await resolved(name, at);
    const sprintRow = async (name: string, set: { added_at?: Date; removed_at?: Date }) => h.db.updateTable('sprint_items').set(set).where('sprint_id', '=', sprintId).where('work_item_id', '=', await itemId(k[name])).execute();
    for (const n of ['A', 'B', 'C', 'F']) await sprintRow(n, { added_at: T(2, 8, 30) });
    await sprintRow('F', { removed_at: T(3, 12) });
    await sprintRow('E', { added_at: T(4, 10) });
    await sprintRow('C', { removed_at: T(6, 17) });
    await h.db.updateTable('sprints').set({ started_at: T(2, 9), completed_at: T(6, 17) }).where('id', '=', sprintId).execute();
  }, 120_000);
  afterAll(() => h.app.close());

  describe('Scrum reports (RP-02)', () => {
    it('burns down the committed work day by day, with scope changes and an ideal line (P-70, SC-21)', async () => {
      const b = await get(boss, '/burndown', { sprintId });
      expect(b.meta).toMatchObject({ statistic: 'story_points', unit: 'points', timeZone: 'UTC', warnings: [] });
      expect(b.sprint).toMatchObject({ name: 'Report sprint', state: 'closed', startedAt: T(2, 9).toISOString(), completedAt: T(6, 17).toISOString() });
      expect(b.committed).toBe(19);
      expect(b.unestimated).toEqual({ count: 0, keys: [] });
      expect([...b.committedKeys].sort()).toEqual([k.A, k.B, k.C, k.F].sort());
      expect(b.points.map((p: { date: string }) => p.date)).toEqual(['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06']);
      const day = (d: string) => point(b, d);
      expect([day('2026-11-02').scope, day('2026-11-02').completed, day('2026-11-02').remaining]).toEqual([19, 0, 19]);
      expect([day('2026-11-03').scope, day('2026-11-03').completed, day('2026-11-03').remaining, day('2026-11-03').removedEstimate]).toEqual([16, 5, 11, 3]);
      expect(day('2026-11-03').removedKeys).toEqual([k.F]);
      // E joined (+5) and B was re-estimated 3 to 5 (+2): start 19, then 19 + 7 - 3 = 23 with 5 done, so remaining = start + added - removed - done holds.
      expect([day('2026-11-04').scope, day('2026-11-04').completed, day('2026-11-04').remaining, day('2026-11-04').addedEstimate]).toEqual([23, 5, 18, 7]);
      expect(day('2026-11-04').addedKeys).toEqual([k.E]);
      expect([day('2026-11-05').scope, day('2026-11-05').completed, day('2026-11-05').remaining]).toEqual([23, 10, 13]);
      // Friday ends at completion: C moved on (-8), E done.
      expect([day('2026-11-06').scope, day('2026-11-06').completed, day('2026-11-06').remaining, day('2026-11-06').removedEstimate]).toEqual([15, 15, 0, 8]);
      expect([...day('2026-11-06').completedKeys].sort()).toEqual([k.A, k.B, k.E].sort());
      expect(day('2026-11-03').remainingKeys.sort()).toEqual([k.B, k.C].sort());
      expect(b.points.map((p: { ideal: number }) => p.ideal)).toEqual([15.2, 11.4, 7.6, 3.8, 0]);
      expect(b.points.every((p: { working: boolean; actual: boolean }) => p.working && p.actual)).toBe(true);
    });

    it('lets the ideal line rest on a non-working day (SC-21)', async () => {
      await boss.agent.put(`/api/v1/boards/${boardId}/settings/working-days`).send({ days: [1, 2, 3, 4, 5], nonWorkingDates: [{ date: '2026-11-04' }] }).expect(200);
      const b = await get(boss, '/burndown', { sprintId });
      expect(b.points.map((p: { ideal: number }) => p.ideal)).toEqual([14.25, 9.5, 9.5, 4.75, 0]);
      expect(b.points.map((p: { working: boolean }) => p.working)).toEqual([true, true, false, true, true]);
      await boss.agent.put(`/api/v1/boards/${boardId}/settings/working-days`).send({ days: [1, 2, 3, 4, 5], nonWorkingDates: [] }).expect(200);
      await boss.agent.put(`/api/v1/boards/${boardId}/settings/working-days`).send({ days: [1, 2, 3, 4], nonWorkingDates: [] }).expect(200);
      const four = await get(boss, '/burndown', { sprintId });
      expect(four.points.map((p: { ideal: number }) => p.ideal)).toEqual([14.25, 9.5, 4.75, 0, 0]);
      expect(four.points.map((p: { working: boolean }) => p.working)).toEqual([true, true, true, true, false]);
      await boss.agent.put(`/api/v1/boards/${boardId}/settings/working-days`).send({ days: [1, 2, 3, 4, 5], nonWorkingDates: [] }).expect(200);
    });

    it('cuts days at the viewer\'s midnight (N-TZ)', async () => {
      await dev.agent.patch('/api/v1/me').send({ timeZone: 'Pacific/Auckland' }).expect(200);
      const b = await get(dev, '/burndown', { sprintId }).finally(() => dev.agent.patch('/api/v1/me').send({ timeZone: 'UTC' }));
      expect(b.meta.timeZone).toBe('Pacific/Auckland');
      // Auckland is 13 hours ahead: the sprint started Monday 22:00 there, and the Tuesday 12:00 UTC removal and 15:00 UTC completion of A fall on Wednesday.
      expect(b.points[0].date).toBe('2026-11-02');
      expect([point(b, '2026-11-03').scope, point(b, '2026-11-03').completed]).toEqual([19, 0]);
      // Wednesday there ends 10:59 UTC: E has joined (10:00) but B is not yet re-estimated (14:00).
      expect([point(b, '2026-11-04').scope, point(b, '2026-11-04').completed]).toEqual([21, 5]);
      await dev.agent.patch('/api/v1/me').send({ timeZone: 'UTC' }).expect(200);
    });

    it('draws the burnup from the same replay, without an ideal line', async () => {
      const b = await get(boss, '/burnup', { sprintId });
      expect(b.points.map((p: { scope: number }) => p.scope)).toEqual([19, 16, 23, 23, 15]);
      expect(b.points.map((p: { completed: number }) => p.completed)).toEqual([0, 5, 5, 10, 15]);
      expect(b.points.every((p: { ideal: number | null }) => p.ideal === null)).toBe(true);
    });

    it('follows the board\'s estimation statistic (P-71)', async () => {
      await boss.agent.put(`/api/v1/boards/${boardId}/settings/estimation`).send({ statistic: 'issue_count', timeTracking: true }).expect(200);
      const c = await get(boss, '/burndown', { sprintId });
      expect(c.meta).toMatchObject({ statistic: 'issue_count', unit: 'items' });
      expect([c.committed, ...c.points.map((p: { scope: number }) => p.scope)]).toEqual([4, 4, 3, 4, 4, 3]);
      expect(c.points.map((p: { remaining: number }) => p.remaining)).toEqual([4, 2, 3, 2, 0]);
      // A-06: a sub-task is in the sprint while its parent is, from the day it exists.
      const subType = ((await admin.agent.get(`/api/v1/spaces/${key}/work-types`)).body.items as { id: number; name: string }[]).find((t) => t.name === 'Sub-task')!.id;
      const sub = (await dev.agent.post(`/api/v1/spaces/${key}/work-items`).send({ workTypeId: subType, summary: 'C1 sub-task', parentKey: k.C }).expect(201)).body;
      await h.db.updateTable('work_items').set({ created_at: T(2, 8) }).where('key', '=', sub.key).execute();
      const withSub = await get(boss, '/burndown', { sprintId });
      expect([withSub.committed, ...withSub.points.map((p: { scope: number }) => p.scope)]).toEqual([5, 5, 4, 5, 5, 3]);
      expect(withSub.points.map((p: { remaining: number }) => p.remaining)).toEqual([5, 3, 4, 3, 0]);
      expect(point(withSub, '2026-11-02').remainingKeys).toContain(sub.key);
      await boss.agent.delete(`/api/v1/work-items/${sub.key}`).expect(204);
      await boss.agent.put(`/api/v1/boards/${boardId}/settings/estimation`).send({ statistic: 'original_estimate', timeTracking: true }).expect(200);
      const m = await get(boss, '/burndown', { sprintId });
      expect(m.meta).toMatchObject({ statistic: 'original_estimate', unit: 'minutes' });
      // A 4h, B 1h, C 2h, F none: 420 minutes at the start.
      expect(m.committed).toBe(420);
      // E has points but no time estimate: it is in the sprint at the end and counts as 0 (the "no estimate" banner).
      expect(m.unestimated).toEqual({ count: 1, keys: [k.E] });
      await boss.agent.put(`/api/v1/boards/${boardId}/settings/estimation`).send({ statistic: 'story_points', timeTracking: true }).expect(200);
    });

    it('reports the sprint: committed, added, completed, not completed, removed (WF-08/11, P-70)', async () => {
      const r = await get(boss, '/sprint-report', { sprintId });
      expect(r.committed).toEqual({ count: 4, estimate: 19 });
      expect(r.added).toEqual({ count: 1, estimate: 5 });
      expect(r.completed).toEqual({ count: 3, estimate: 15 });
      expect(r.notCompleted).toEqual({ count: 1, estimate: 8 });
      expect(r.removed).toEqual({ count: 1, estimate: 3 });
      expect(r.completedItems.map((i: { key: string }) => i.key).sort()).toEqual([k.A, k.B, k.E].sort());
      expect(r.notCompletedItems).toEqual([expect.objectContaining({ key: k.C, statusName: 'To Do', done: false, estimateAtStart: 8, estimateAtEnd: 8 })]);
      expect(r.removedItems.map((i: { key: string }) => i.key)).toEqual([k.F]);
      const b = r.completedItems.find((i: { key: string }) => i.key === k.B);
      expect(b).toMatchObject({ estimateAtStart: 3, estimateAtEnd: 5, addedAfterStart: false, done: true, statusName: 'Done' });
      expect(r.completedItems.find((i: { key: string }) => i.key === k.E)).toMatchObject({ estimateAtStart: null, addedAfterStart: true });
    });

    it('lists velocity and completed sprints, newest first (SC-17)', async () => {
      const v = await get(boss, '/velocity');
      expect(v.sprints).toEqual([expect.objectContaining({ sprintId, name: 'Report sprint', committed: 19, completed: 15 })]);
      expect(v.averageCompleted).toBe(15);
      const done = await get(boss, '/completed-sprints');
      expect(done.items).toEqual([expect.objectContaining({ id: sprintId, state: 'closed', committedCount: 4, completedCount: 3, notCompletedCount: 1, completedEstimate: 15 })]);
    });

    it('burns down an epic from its parent history, so work moved in shows when it arrived', async () => {
      const e = await get(boss, '/epic-burndown', { epicKey: k.Ep, from: '2026-11-02' });
      expect(e.subject).toMatchObject({ key: k.Ep });
      const d = (date: string) => point(e, date);
      expect([d('2026-11-02').scope, d('2026-11-02').completed]).toEqual([3, 0]);
      expect([d('2026-11-03').scope, d('2026-11-03').completed, d('2026-11-03').remaining]).toEqual([3, 3, 0]);
      expect([d('2026-11-04').scope, d('2026-11-04').completed, d('2026-11-04').remaining, d('2026-11-04').addedKeys]).toEqual([8, 3, 5, [k.Y]]);
      expect([d('2026-11-05').scope, d('2026-11-05').completed, d('2026-11-05').remaining]).toEqual([8, 8, 0]);
      expect(e.points[e.points.length - 1].date).toBe(new Date().toISOString().slice(0, 10));
      await boss.agent.get(url('/epic-burndown', { epicKey: k.A })).expect(404);
    });

    it('burns down a release from fix version history and reports the version', async () => {
      const r = await get(boss, '/release-burndown', { versionId, from: '2026-11-02' });
      expect(r.subject).toMatchObject({ name: 'V1', versionId });
      const d = (date: string) => point(r, date);
      expect([d('2026-11-02').scope, d('2026-11-02').completed]).toEqual([2, 0]);
      expect([d('2026-11-03').scope, d('2026-11-03').completed, d('2026-11-03').remaining]).toEqual([2, 2, 0]);
      expect([d('2026-11-04').scope, d('2026-11-04').completed, d('2026-11-04').remaining]).toEqual([5, 2, 3]);
      expect([d('2026-11-05').scope, d('2026-11-05').completed, d('2026-11-05').remaining]).toEqual([5, 5, 0]);
      const v = await get(boss, '/version-report', { versionId });
      expect(v).toMatchObject({ total: 2, done: 2, inProgress: 0, todo: 0, estimate: 5, doneEstimate: 5, unestimated: 0, percentDone: 100, truncated: false });
      expect(v.items.map((i: { key: string }) => i.key).sort()).toEqual([k.P, k.Q].sort());
      await boss.agent.get(url('/release-burndown', { versionId: 999999 })).expect(404);
    });

    it('refuses a sprint that has not started, another board\'s sprint, and a Kanban board', async () => {
      await boss.agent.get(url('/burndown', { sprintId: nextSprintId })).expect(409);
      await boss.agent.get(url('/burndown', { sprintId: 999999 })).expect(404);
      await boss.agent.get(url('/burndown')).expect(400);
      const kanban = (await boss.agent.post(`/api/v1/spaces/${key}/boards`).send({ type: 'kanban', name: 'Flow board', filterQuery: `space = ${key}` }).expect(201)).body;
      const res = await boss.agent.get(`/api/v1/boards/${kanban.id}/reports/velocity`);
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('NOT_A_SCRUM_BOARD');
      const summary = (await boss.agent.get(`/api/v1/boards/${kanban.id}/reports`).expect(200)).body;
      expect(summary.boardType).toBe('kanban');
      expect(summary.activity).toHaveLength(summary.doneCount + summary.openCount);
      expect(summary.activity.filter((r: {completed: boolean}) => r.completed)).toHaveLength(summary.doneCount);
      expect(summary.reports.every((r: { group: string }) => r.group === 'general')).toBe(true);
      await boss.agent.get(`/api/v1/boards/${kanban.id}/reports/workload`).expect(200);
    });
  });

  describe('Kanban and general reports (RP-03)', () => {
    const week = { from: '2026-11-02', to: '2026-11-06' };

    it('summarises the board for the Reports tab (RP-01)', async () => {
      const s = await get(dev, '');
      expect(s.boardType).toBe('scrum');
      expect(s.reports.map((r: { id: string }) => r.id)).toEqual(expect.arrayContaining(['burndown', 'velocity', 'cumulative-flow', 'pie-chart']));
      expect(s).toMatchObject({ itemCount: 10, doneCount: 7, openCount: 3, completedSprintCount: 1, activeSprint: null });
    });

    it('counts items per column at the end of each day', async () => {
      const f = await get(dev, '/cumulative-flow', week);
      expect(f.columns.map((c: { name: string }) => c.name)).toEqual(['TO DO', 'IN PROGRESS', 'DONE'].map((n) => f.columns.find((c: { name: string }) => c.name.toUpperCase() === n)!.name));
      const row = (d: string) => f.points.find((p: { date: string }) => p.date === d).counts;
      expect(row('2026-11-02')).toEqual([9, 1, 0]);
      expect(row('2026-11-03')).toEqual([7, 0, 3]);
      expect(row('2026-11-04')).toEqual([6, 1, 3]);
      expect(row('2026-11-05')).toEqual([3, 1, 6]);
      expect(row('2026-11-06')).toEqual([3, 0, 7]);
    });

    it('counts created and resolved per day and per week, with keys', async () => {
      const c = await get(dev, '/created-vs-resolved', week);
      expect(c.points.map((p: { created: number }) => p.created)).toEqual([10, 0, 0, 0, 0]);
      expect(c.points.map((p: { resolved: number }) => p.resolved)).toEqual([0, 3, 0, 3, 1]);
      expect(c.points.map((p: { unresolvedCreated: number }) => p.unresolvedCreated)).toEqual([10, 7, 7, 4, 3]);
      expect(c.points[1].resolvedKeys.sort()).toEqual([k.A, k.X, k.P].sort());
      expect(c.points[0].createdKeys).toHaveLength(10);
      const w = await get(dev, '/created-vs-resolved', { ...week, groupBy: 'week' });
      expect(w.points).toEqual([expect.objectContaining({ date: '2026-11-02', created: 10, resolved: 7, unresolvedCreated: 3 })]);
    });

    it('averages the age of open work', async () => {
      const a = await get(dev, '/average-age', week);
      const at = (d: string) => a.points.find((p: { date: string }) => p.date === d);
      expect(at('2026-11-02')).toEqual({ date: '2026-11-02', averageDays: 0.67, openCount: 10 });
      expect(at('2026-11-06')).toEqual({ date: '2026-11-06', averageDays: 4.67, openCount: 3 });
    });

    it('charts lead and cycle time of what was resolved', async () => {
      const c = await get(dev, '/control-chart', week);
      expect(c.items.map((i: { key: string }) => i.key).sort()).toEqual([k.A, k.B, k.E, k.P, k.Q, k.X, k.Y].sort());
      const by = (name: string) => c.items.find((i: { key: string }) => i.key === k[name]);
      expect(by('A')).toMatchObject({ leadMinutes: 31 * 60, cycleMinutes: 29 * 60 });
      expect(by('E')).toMatchObject({ leadMinutes: (4 * 24 + 8) * 60, cycleMinutes: 53 * 60 });
      // Cycle time starts when the item first left the first column: B, X, Y, P and Q went straight to Done, so theirs is 0.
      expect(by('B').cycleMinutes).toBe(0);
      expect(by('X').cycleMinutes).toBe(0);
      expect(c.meanCycleMinutes).toBe(702.86);
      expect(c.medianCycleMinutes).toBe(0);
      expect(c.stdDevCycleMinutes).toBe(1176.07);
    });

    it('totals time tracking for the period', async () => {
      const t = await get(dev, '/time-tracking', week);
      expect(t.items.map((i: { key: string }) => i.key)).toEqual([k.A, k.B]);
      expect(t.items[0]).toMatchObject({ originalMinutes: 240, spentMinutes: 120, spentInPeriodMinutes: 120, accuracy: 0.5 });
      expect(t.items[1]).toMatchObject({ originalMinutes: 60, spentInPeriodMinutes: 60, accuracy: 1 });
      expect(t.totalSpentInPeriodMinutes).toBe(180);
      expect(t.totalOriginalMinutes).toBe(300);
    });

    it('shows open work per person, leaving epics out', async () => {
      const w = await get(dev, '/workload');
      expect(w.rows).toEqual([
        expect.objectContaining({ userId: boss.id, openCount: 1, originalMinutes: 120, remainingMinutes: 90, storyPoints: 8, keys: [k.C] }),
        expect.objectContaining({ userId: dev.id, openCount: 1, unestimated: 1, keys: [k.F] }),
      ]);
    });

    it('limits workload to one sprint on a Scrum board', async () => {
      const w = await get(dev, '/workload', { sprintId: nextSprintId });
      // C moved to the next sprint when the first completed; F left earlier.
      expect(w.rows).toEqual([expect.objectContaining({ userId: boss.id, openCount: 1, keys: [k.C] })]);
      await dev.agent.get(url('/workload', { sprintId: 999999 })).expect(404);
    });

    it('groups items in a pie, and every segment opens its items (RP-05)', async () => {
      const byStatus = await get(dev, '/pie-chart', { by: 'status' });
      expect(byStatus.total).toBe(10);
      // The board's column order, not size: To Do comes before Done although Done is larger.
      expect(byStatus.segments.map((s: { label: string; count: number }) => [s.label, s.count])).toEqual([['To Do', 3], ['Done', 7]]);
      for (const by of ['status', 'statusCategory', 'assignee', 'priority', 'workType', 'resolution', 'epic', 'fixVersion', 'label', 'component']) {
        const pie = await get(dev, '/pie-chart', { by });
        for (const seg of pie.segments as { label: string; count: number; keys: string[]; query: string | null; truncated: boolean }[]) {
          expect(seg.keys.length, `${by} ${seg.label}`).toBe(seg.count);
          if (!seg.query) continue;
          const found = await dev.agent.post('/api/v1/work-items/search').send({ query: seg.query });
          expect(found.status, seg.query).toBe(200);
          expect((found.body.items as { key: string }[]).map((i) => i.key).sort(), `${by} ${seg.label}: ${seg.query}`).toEqual([...seg.keys].sort());
        }
      }
      const open = await get(dev, '/pie-chart', { by: 'status', scope: 'open' });
      expect(open.segments.map((s: { label: string }) => s.label)).toEqual(['To Do']);
      const epic = await get(dev, '/pie-chart', { by: 'epic' });
      expect(epic.segments.find((s: { label: string }) => s.label === 'Ep item')).toMatchObject({ count: 2, query: `space = ${key} AND epic = ${k.Ep}` });
      const assignee = await get(dev, '/pie-chart', { by: 'assignee' });
      expect(assignee.segments.find((s: { label: string }) => s.label === 'Unassigned').count).toBe(8);
    });

    it('orders slices naturally and names the no-value slice by its field (general-reports.md 7)', async () => {
      const priorities = ((await dev.agent.get(`/api/v1/spaces/${key}/priorities`)).body.items as { id: number; name: string }[]);
      const labels = (field: string) => get(dev, '/pie-chart', { by: field });
      const medium = priorities.find((x) => x.name === 'Medium')!;
      await dev.agent.patch(`/api/v1/work-items/${k.A}`).send({ priorityId: priorities[priorities.length - 1].id }).expect(200);
      await dev.agent.patch(`/api/v1/work-items/${k.B}`).send({ priorityId: priorities[0].id }).expect(200);
      await dev.agent.patch(`/api/v1/work-items/${k.C}`).send({ priorityId: null }).expect(200);
      // The space's priority order, whatever the sizes (Medium has by far the most); the no-value slice last.
      const ordered = await labels('priority');
      const present = [priorities[0].name, medium.name, priorities[priorities.length - 1].name];
      expect(ordered.segments.map((x: { label: string }) => x.label)).toEqual([...new Set(priorities.map((x) => x.name).filter((n) => present.includes(n)))].concat('No priority'));
      expect(ordered.segments[ordered.segments.length - 1]).toMatchObject({ label: 'No priority', count: 1, query: `space = ${key} AND priority IS EMPTY` });
      // Names go A to Z whatever their size; the no-value slice follows.
      await dev.agent.patch(`/api/v1/work-items/${k.C}`).send({ labels: ['zebra'] }).expect(200);
      await dev.agent.patch(`/api/v1/work-items/${k.F}`).send({ labels: ['apple', 'zebra'] }).expect(200);
      const byLabel = await labels('label');
      expect(byLabel.segments.map((x: { label: string; count: number }) => [x.label, x.count])).toEqual([['apple', 1], ['zebra', 2], ['No labels', 8]]);
      const byAssignee = await labels('assignee');
      const names = byAssignee.segments.map((x: { label: string }) => x.label);
      expect(names[names.length - 1]).toBe('Unassigned');
      expect(names.slice(0, -1)).toEqual([...names.slice(0, -1)].sort((a: string, b: string) => a.localeCompare(b)));
      for (const [by, none] of [['component', 'No component'], ['fixVersion', 'No fix version'], ['resolution', 'No resolution'], ['epic', 'No epic']] as const) {
        expect((await labels(by)).segments.map((x: { label: string }) => x.label), by).toContain(none);
      }
      await dev.agent.patch(`/api/v1/work-items/${k.A}`).send({ priorityId: medium.id }).expect(200);
      await dev.agent.patch(`/api/v1/work-items/${k.B}`).send({ priorityId: medium.id }).expect(200);
      await dev.agent.patch(`/api/v1/work-items/${k.C}`).send({ priorityId: medium.id }).expect(200);
      await dev.agent.patch(`/api/v1/work-items/${k.C}`).send({ labels: [] }).expect(200);
      await dev.agent.patch(`/api/v1/work-items/${k.F}`).send({ labels: [] }).expect(200);
    });

    it('opens the work items behind a band of the cumulative flow (RP-05)', async () => {
      const flow = await get(dev, '/cumulative-flow', week);
      for (const day of ['2026-11-02', '2026-11-03', '2026-11-05', '2026-11-06']) {
        const counts = flow.points.find((p: { date: string }) => p.date === day).counts as number[];
        for (const [i, c] of (flow.columns as { id: number; name: string }[]).entries()) {
          const band = await get(dev, '/cumulative-flow/items', { date: day, columnId: c.id });
          expect(band, `${day} ${c.name}`).toMatchObject({ date: day, columnId: c.id, columnName: c.name, count: counts[i], truncated: false });
          expect(band.keys).toHaveLength(counts[i]);
        }
      }
      // Hand count: at the end of Tuesday A, X and P were done.
      const done = (flow.columns as { id: number; name: string }[]).find((c) => c.name.toUpperCase() === 'DONE')!;
      expect((await get(dev, '/cumulative-flow/items', { date: '2026-11-03', columnId: done.id })).keys.sort()).toEqual([k.A, k.X, k.P].sort());
      await dev.agent.get(url('/cumulative-flow/items', { date: '2026-11-03', columnId: 999999 })).expect(404);
      await dev.agent.get(url('/cumulative-flow/items', { date: '2999-01-01', columnId: done.id })).expect(400);
      await dev.agent.get(url('/cumulative-flow/items', { date: 'tomorrow', columnId: done.id })).expect(400);
      await outsider.agent.get(url('/cumulative-flow/items', { date: '2026-11-03', columnId: done.id })).expect((r) => expect([403, 404]).toContain(r.status));
    });

    it('groups by a custom field', async () => {
      const field = (await admin.agent.post('/api/v1/custom-fields').send({ name: `Risk ${key}`, type: 'select', options: ['Low', 'High'] }).expect(201)).body;
      await admin.agent.post(`/api/v1/custom-fields/${field.id}/contexts`).send({ spaceKey: key }).expect(201);
      await dev.agent.patch(`/api/v1/work-items/${k.C}`).send({ customFields: { [field.id]: 2 } }).expect(200);
      await dev.agent.patch(`/api/v1/work-items/${k.F}`).send({ customFields: { [field.id]: 2 } }).expect(200);
      const pie = await get(dev, '/pie-chart', { by: 'customField', customFieldId: field.id });
      // Option order first, then the no-value slice named by the field.
      expect(pie.segments.map((s: { label: string; count: number }) => [s.label, s.count])).toEqual([['High', 2], [`No Risk ${key}`, 8]]);
      expect(pie.segments.find((s: { label: string }) => s.label === 'High').query).toBe(`space = ${key} AND "Risk ${key}" = "High"`);
      await dev.agent.get(url('/pie-chart', { by: 'customField' })).expect(400);
      await dev.agent.get(url('/pie-chart', { by: 'bogus' })).expect(400);
    });

    it('lists the allowed values when a pie field is wrong (DEF-027)', async () => {
      const res = await dev.agent.get(url('/pie-chart', { by: 'type' })).expect(400);
      expect(res.body.fieldErrors[0]).toMatchObject({ field: 'by' });
      expect(res.body.fieldErrors[0].message).toBe('by must be one of: status, statusCategory, assignee, reporter, priority, workType, component, fixVersion, label, resolution, epic, customField');
      const group = await dev.agent.get(url('/created-vs-resolved', { groupBy: 'year' })).expect(400);
      expect(group.body.fieldErrors[0].message).toBe('groupBy must be one of: day, week, month');
    });

    it('validates the period', async () => {
      await dev.agent.get(url('/created-vs-resolved', { from: '2026-11-06', to: '2026-11-02' })).expect(400);
      await dev.agent.get(url('/created-vs-resolved', { from: '2024-01-01', to: '2026-11-02' })).expect(400);
      await dev.agent.get(url('/created-vs-resolved', { from: 'soon' })).expect(400);
    });
  });

  it('reconciles Scrum and label-filtered Kanban activity and pie totals after item mutations', async () => {
    const types = (await admin.agent.get(`/api/v1/spaces/${key}/work-types`)).body.items as {name:string; id:number}[];
    const kanban = (await boss.agent.post(`/api/v1/spaces/${key}/boards`).send({
      type:'kanban', name:'Quick requests', filterQuery:'labels = quick-request',
    }).expect(201)).body.id;
    const baseline = (await get(viewer, '')).itemCount;
    const check = async (added: number, quick: number) => {
      for (const [id, expected] of [[boardId, baseline + added], [kanban, quick]]) {
        const path = `/api/v1/boards/${id}/reports`;
        const summary = (await viewer.agent.get(path).expect(200)).body;
        expect(summary.itemCount).toBe(expected);
        expect(summary.activity).toHaveLength(expected);
        expect(summary.doneCount + summary.openCount).toBe(expected);
        const pie = (await viewer.agent.get(path + '/pie-chart?by=status&scope=all').expect(200)).body;
        expect(pie.total).toBe(expected);
      }
    };
    await check(0, 0);
    const item = (await dev.agent.post(`/api/v1/spaces/${key}/work-items`).send({
      workTypeId:types.find(t => t.name === 'Task')!.id, summary:'Report lifecycle', labels:['quick-request'],
    }).expect(201)).body;
    const path = `/api/v1/work-items/${item.key}`;
    await check(1, 1);
    await dev.agent.patch(path).send({labels:[]}).expect(200);
    await check(1, 0);
    await dev.agent.patch(path).send({labels:['quick-request']}).expect(200);
    await check(1, 1);
    await boss.agent.delete(path).expect(204);
    await check(0, 0);
  });

  describe('permissions (P-14, P-71)', () => {
    it('lets anyone who can browse read reports, and keeps everyone else out', async () => {
      await viewer.agent.get(url('/burndown', { sprintId })).expect(200);
      await viewer.agent.get(url('/workload')).expect(200);
      const extra: Record<string, Record<string, string | number>> = { '/burndown': { sprintId }, '/pie-chart': { by: 'status' } };
      for (const path of ['', '/burndown', '/velocity', '/workload', '/cumulative-flow', '/pie-chart']) {
        const res = await outsider.agent.get(url(path, extra[path] ?? {}));
        expect([403, 404], path).toContain(res.status);
      }
      await request(h.app.getHttpServer()).get(url('/workload')).expect(401);
    });

    it('counts only what the board\'s filter shows', async () => {
      const filtered = (await boss.agent.post(`/api/v1/spaces/${key}/boards`).send({ type: 'kanban', name: 'Only done', filterQuery: 'statusCategory = Done' }).expect(201)).body;
      const s = (await dev.agent.get(`/api/v1/boards/${filtered.id}/reports`).expect(200)).body;
      expect(s).toMatchObject({ itemCount: 7, openCount: 0, doneCount: 7 });
      const pie = (await dev.agent.get(`/api/v1/boards/${filtered.id}/reports/pie-chart?by=status`).expect(200)).body;
      expect(pie.segments.map((x: { label: string }) => x.label)).toEqual(['Done']);
    });
  });

  describe('history carries ids (migration 0016)', () => {
    const rows = async (field: string) => h.db.selectFrom('history').select(['work_item_id', 'old_value', 'new_value', 'old_refs', 'new_refs']).where('field', '=', field).where('work_item_id', 'in', h.db.selectFrom('work_items').select('id').where('key', 'in', Object.values(k))).execute();

    it('records the ids behind status, parent and version changes', async () => {
      const statusIds = new Map((await h.db.selectFrom('statuses').select(['id', 'name']).execute()).map((x) => [x.name, x.id]));
      const status = await rows('status');
      expect(status.length).toBeGreaterThan(8);
      for (const r of status) expect(r.new_refs, r.new_value ?? '').toEqual([statusIds.get(r.new_value!)]);
      const parent = await rows('parent');
      expect(parent).toEqual([expect.objectContaining({ new_value: k.Ep, old_refs: null, new_refs: [await itemId(k.Ep)] })]);
      const versions = await rows('fix_versions');
      expect(versions).toHaveLength(2);
      for (const r of versions) expect(r.new_refs).toEqual([versionId]);
    });

    it('backfills old rows from names, as the migration does', async () => {
      const before = await rows('status');
      await h.db.updateTable('history').set({ old_refs: null, new_refs: null }).where('field', 'in', ['status', 'parent', 'fix_versions']).where('work_item_id', 'in', h.db.selectFrom('work_items').select('id').where('key', 'in', Object.values(k))).execute();
      const sql = readFileSync(join(MIGRATIONS_DIR, '0016_report_history.sql'), 'utf8');
      const backfill = sql.slice(sql.indexOf('UPDATE history h SET'), sql.indexOf('CREATE INDEX history_field_item'));
      const { Client } = await import('pg');
      const c = new Client({ connectionString: process.env.DATABASE_URL });
      await c.connect();
      // Only this space's rows were cleared; the statements rewrite every row, which is the same thing for the rest.
      await c.query(backfill);
      await c.end();
      const after = await rows('status');
      // By name, as the migration does: after other suites renamed statuses, a name can now be a different row than when the change was made.
      const byName = new Map<string, number[]>();
      for (const st of await h.db.selectFrom('statuses').select(['id', 'name']).execute()) byName.set(st.name, [...(byName.get(st.name) ?? []), st.id]);
      expect(after.length).toBe(before.length);
      for (const r of after) {
        expect(r.new_refs, r.new_value ?? '').toEqual(byName.get(r.new_value!));
        expect(r.old_refs, r.old_value ?? '').toEqual(byName.get(r.old_value!));
      }
      expect((await rows('fix_versions')).every((r) => r.new_refs?.[0] === versionId)).toBe(true);
      expect((await rows('parent'))[0].new_refs).toEqual([await itemId(k.Ep)]);
    });
  });

  describe('reopened work', () => {
    it('counts a reopened work item as resolved again (created vs resolved)', async () => {
      const list = async (name: string) => (await dev.agent.get(`/api/v1/work-items/${k[name]}/transitions`)).body.items as { transitionId: number; toStatusName: string }[];
      const toDo = (await list('B')).find((t) => t.toStatusName === 'To Do')!.transitionId;
      await dev.agent.post(`/api/v1/work-items/${k.B}/transitions`).send({ transitionId: toDo }).expect(200);
      const back = (await list('B')).find((t) => t.toStatusName === 'Done')!.transitionId;
      await dev.agent.post(`/api/v1/work-items/${k.B}/transitions`).send({ transitionId: back }).expect(200);
      // Resolved on Thursday (stamped) and again just now.
      const today = new Date().toISOString().slice(0, 10);
      const c = await get(dev, '/created-vs-resolved', { from: '2026-11-02', to: today });
      const day = (d: string) => c.points.find((p: { date: string }) => p.date === d);
      expect(day('2026-11-05').resolved).toBe(3);
      expect(day(today).resolved).toBe(1);
      expect(day(today).resolvedKeys).toEqual([k.B]);
    });

  });

  describe('what the report meta says about its scope (P-70)', () => {
    it('flags a board whose last column is not final, so the client can show the information banner', async () => {
      const board = (await boss.agent.post(`/api/v1/spaces/${key}/boards`).send({ type: 'kanban', name: 'Odd last column', filterQuery: `space = ${key}` }).expect(201)).body;
      const ids = Object.fromEntries((await h.db.selectFrom('statuses').select(['id', 'name']).where('name', 'in', ['To Do', 'In Progress', 'Done']).execute()).map((x) => [x.name, x.id]));
      const meta = async (id: number) => (await dev.agent.get(`/api/v1/boards/${id}/reports/workload`).expect(200)).body.meta;
      expect(await meta(board.id)).toMatchObject({ lastColumnNotFinal: false, lastColumnNonFinalStatuses: [] });
      await boss.agent.put(`/api/v1/boards/${board.id}/columns`).send({ columns: [{ name: 'Todo', statusIds: [ids['To Do']] }, { name: 'Finished', statusIds: [ids.Done] }, { name: 'Doing', statusIds: [ids['In Progress']] }] }).expect(200);
      expect(await meta(board.id)).toMatchObject({ lastColumnNotFinal: true, lastColumnNonFinalStatuses: ['In Progress'], boardName: 'Odd last column', boardItemsOnly: true });
      // The flag is on every report, not only one.
      for (const path of ['/pie-chart?by=status', '/cumulative-flow', '/created-vs-resolved']) {
        expect((await dev.agent.get(`/api/v1/boards/${board.id}/reports${path}`).expect(200)).body.meta.lastColumnNotFinal, path).toBe(true);
      }
    });

    it('says a version report covers only this board\'s items, and how many the board\'s filter leaves out', async () => {
      const types = ((await admin.agent.get(`/api/v1/spaces/${key}/work-types`)).body.items as { id: number; name: string }[]);
      const r = (await dev.agent.post(`/api/v1/spaces/${key}/work-items`).send({ workTypeId: types.find((t) => t.name === 'Task')!.id, summary: 'R open item', fixVersionIds: [versionId] }).expect(201)).body;
      const doneBoard = (await boss.agent.post(`/api/v1/spaces/${key}/boards`).send({ type: 'scrum', name: 'Done only', filterQuery: 'statusCategory = Done' }).expect(201)).body;
      const all = (await dev.agent.get(url('/version-report', { versionId }))).body;
      expect(all.meta).toMatchObject({ boardItemsOnly: true, hiddenByBoardFilter: 0, boardName: expect.any(String) });
      expect(all.total).toBe(3);
      const narrow = (await dev.agent.get(`/api/v1/boards/${doneBoard.id}/reports/version-report?versionId=${versionId}`).expect(200)).body;
      expect(narrow.meta).toMatchObject({ boardItemsOnly: true, hiddenByBoardFilter: 1, boardName: 'Done only' });
      expect(narrow.total).toBe(2);
      expect(narrow.items.map((i: { key: string }) => i.key)).not.toContain(r.key);
      const release = (await dev.agent.get(`/api/v1/boards/${doneBoard.id}/reports/release-burndown?versionId=${versionId}&from=2026-11-02`).expect(200)).body;
      expect(release.meta.hiddenByBoardFilter).toBe(1);
      expect((await dev.agent.get(url('/workload'))).body.meta.hiddenByBoardFilter).toBeNull();
    });
  });

  describe('sprint columns and the forecast (epic and release charts)', () => {
    it('gives the state at the end of each sprint and forecasts from the last three', async () => {
      const types = ((await admin.agent.get(`/api/v1/spaces/${key}/work-types`)).body.items as { id: number; name: string }[]);
      const type = (name: string) => types.find((t) => t.name === name)!.id;
      const epic = (await dev.agent.post(`/api/v1/spaces/${key}/work-items`).send({ workTypeId: type('Epic'), summary: 'Forecast epic' }).expect(201)).body;
      const child = async (name: string, points: number) => (await dev.agent.post(`/api/v1/spaces/${key}/work-items`).send({ workTypeId: type('Task'), summary: name, storyPoints: points, parentKey: epic.key }).expect(201)).body.key as string;
      const rest = await child('never done', 10);
      const today = new Date().toISOString().slice(0, 10);
      const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
      for (let n = 1; n <= 3; n++) {
        const c = await child(`done in sprint ${n}`, 4);
        const sp = (await boss.agent.post(`/api/v1/boards/${boardId}/sprints`).send({ name: `Forecast sprint ${n}` }).expect(201)).body;
        await boss.agent.post(`/api/v1/boards/${boardId}/sprint-items`).send({ keys: [c], sprintId: sp.id }).expect(200);
        await boss.agent.post(`/api/v1/sprints/${sp.id}/start`).send({ startDate: today, endDate: tomorrow }).expect(200);
        const list = (await dev.agent.get(`/api/v1/work-items/${c}/transitions`)).body.items as { transitionId: number; toStatusName: string }[];
        await dev.agent.post(`/api/v1/work-items/${c}/transitions`).send({ transitionId: list.find((t) => t.toStatusName === 'Done')!.transitionId }).expect(200);
        await boss.agent.post(`/api/v1/sprints/${sp.id}/complete`).send({ destination: { type: 'backlog' } }).expect(200);
      }
      const e = await get(boss, '/epic-burndown', { epicKey: epic.key });
      expect(e.sprints.map((c: { name: string }) => c.name)).toEqual(['Forecast sprint 1', 'Forecast sprint 2', 'Forecast sprint 3']);
      // Done is cumulative, and what was done in each sprint is its own.
      expect(e.sprints.map((c: { completed: number }) => c.completed)).toEqual([4, 8, 12]);
      expect(e.sprints.map((c: { doneEstimate: number }) => c.doneEstimate)).toEqual([4, 4, 4]);
      expect(e.sprints.map((c: { scope: number }) => c.scope)).toEqual([14, 18, 22]);
      expect(e.sprints[2]).toMatchObject({ state: 'closed', remaining: 10, addedEstimate: 0 });
      expect(e.sprints[0].doneKeys).toHaveLength(1);
      expect(e.forecast).toEqual({ sprintsNeeded: 3, averageDonePerSprint: 4, sprintsUsed: 3, remainingColumns: [6, 2, 0], date: null });
      expect(e.points[e.points.length - 1].remainingKeys).toEqual([rest]);
      // Too little history: no forecast, and the sprints it has are still listed.
      const small = (await dev.agent.post(`/api/v1/spaces/${key}/work-items`).send({ workTypeId: type('Epic'), summary: 'No history epic' }).expect(201)).body;
      const none = await get(boss, '/epic-burndown', { epicKey: small.key });
      expect(none.sprints).toEqual([]);
      expect(none.forecast).toEqual({ sprintsNeeded: null, averageDonePerSprint: null, sprintsUsed: 0, remainingColumns: [], date: null });
    });

    it('forecasts an unreleased version\'s date from its last 28 days', async () => {
      const v = await get(boss, '/version-report', { versionId });
      expect(v).toHaveProperty('forecastDate');
      const r = await get(boss, '/release-burndown', { versionId, from: '2026-10-01' });
      // V1 finished its first work on 3 Nov and its last on 5 Nov, then R (open) arrived: nothing completed in the last 28 days.
      expect(r.forecast.date).toBeNull();
      expect(r.forecast.sprintsNeeded).toBeNull();
    });
  });
});
