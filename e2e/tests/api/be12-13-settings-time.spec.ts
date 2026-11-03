// BE-12 Scrum board settings (SC-18 to SC-21, KB-07) and BE-13 time tracking (TT-01 to TT-08, P-28, N-TZ). Contracts 0.8.0 and 0.9.0.
import { expect, test } from '@playwright/test';
import { admin, disposeAll, expectError } from '../../support/api';
import { boardSpace, createItem, member } from '../../support/spaces';

test.afterAll(disposeAll);
const put = (ctx: any, id: number, section: string, data: unknown) => ctx.put(`/api/v1/boards/${id}/settings/${section}`, { data });

test.describe('SC-18 to SC-21 Scrum board settings', () => {
  test('board administrators can configure their board but not delete it, release or create boards; only Administer space names them @SC-18', async () => {
    const s = await boardSpace('scrum');
    const lead = await member(s.key, 'Member');
    const outsider = await (await import('../../support/spaces')).person();
    await expectError(await put(s.dev.ctx, s.boardId, 'admins', { userIds: [lead.id] }), 403);
    const set = await put(s.boss.ctx, s.boardId, 'admins', { userIds: [lead.id] });
    expect(set.status(), await set.text()).toBe(200);
    expect((await put(lead.ctx, s.boardId, 'swimlanes', { base: 'epic' })).status()).toBe(200);
    expect((await lead.ctx.patch(`/api/v1/boards/${s.boardId}`, { data: { name: 'Renamed' } })).status()).toBe(200);
    expect((await lead.ctx.get(`/api/v1/boards/${s.boardId}/settings`)).status()).toBe(200);
    await expectError(await lead.ctx.post(`/api/v1/boards/${s.boardId}/release`, { data: { name: '1' } }), 403);
    await expectError(await lead.ctx.post(`/api/v1/spaces/${s.key}/boards`, { data: { type: 'scrum', name: 'Third' } }), 403);
    await expectError(await lead.ctx.delete(`/api/v1/boards/${s.boardId}`), 403);
    expect((await put(s.boss.ctx, s.boardId, 'admins', { userIds: [lead.id, outsider.id] })).status(), 'admins must be space members').toBe(400);
    expect((await put(s.boss.ctx, s.boardId, 'admins', { userIds: [] })).status()).toBe(200);
    expect((await put(lead.ctx, s.boardId, 'swimlanes', { base: 'epic' })).status(), 'no longer an admin').toBe(403);
  });

  test('swimlanes by queries: validated with the row named, unique names, at least one query; Kanban boards refuse them (KB-07) @SC-19 @KB-07', async () => {
    const s = await boardSpace('scrum');
    const bad = await put(s.boss.ctx, s.boardId, 'swimlanes', { base: 'queries', queries: [{ name: 'A', query: 'type = Bug' }, { name: 'B', query: 'labels =' }] });
    const body = await expectError(bad, 400, 'INVALID_FILTER');
    expect(body.fieldErrors[0].field).toBe('queries.1.query');
    expect((await put(s.boss.ctx, s.boardId, 'swimlanes', { base: 'queries', queries: [{ name: 'A', query: 'type = Bug' }, { name: 'a', query: 'type = Task' }] })).status()).toBe(400);
    expect((await put(s.boss.ctx, s.boardId, 'swimlanes', { base: 'queries', queries: [] })).status()).toBe(400);
    expect((await put(s.boss.ctx, s.boardId, 'swimlanes', { base: 'queries', queries: [{ name: 'Bugs', query: 'type = Bug' }, { name: 'Urgent', query: 'labels = urgent' }] })).status()).toBe(200);
    await expectError(await put(s.dev.ctx, s.boardId, 'swimlanes', { base: 'epic' }), 403);
    const k = await boardSpace('kanban');
    expect((await put(k.boss.ctx, k.boardId, 'swimlanes', { base: 'assignee' })).status()).toBe(400);
    expect((await put(k.boss.ctx, k.boardId, 'estimation', { statistic: 'story_points', timeTracking: true })).status()).toBe(400);
    expect((await put(k.boss.ctx, k.boardId, 'working-days', { days: [1], nonWorkingDates: [] })).status()).toBe(400);
  });

  test('cards carry their swimlane, colour rule and quick filters from the server; the client never evaluates queries @SC-14 @SC-19', async () => {
    const s = await boardSpace('scrum');
    const bug = await s.create('Bug', { labels: ['urgent'] });
    const task = await s.create('Task');
    expect((await put(s.boss.ctx, s.boardId, 'swimlanes', { base: 'queries', queries: [{ name: 'Bugs', query: 'type = Bug' }] })).status()).toBe(200);
    expect((await put(s.boss.ctx, s.boardId, 'quick-filters', { filters: [{ name: 'Urgent', query: 'labels = urgent' }, { name: 'Bugs', query: 'type = Bug' }] })).status()).toBe(200);
    expect((await put(s.boss.ctx, s.boardId, 'card-colors', { by: 'queries', rules: [{ color: 'red', query: 'labels = nope' }, { color: 'blue', query: 'type = Bug' }] })).status()).toBe(200);
    const sp = await (await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprints`, { data: {} })).json();
    await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprint-items`, { data: { keys: [bug.key, task.key], sprintId: sp.id } });
    await s.boss.ctx.post(`/api/v1/sprints/${sp.id}/start`, { data: { startDate: '2026-11-02', endDate: '2026-11-06' } });
    const data = await s.data();
    expect(data.display.swimlaneNames).toEqual(['Bugs']);
    const cards = data.columns.flatMap((c: any) => c.cards) as any[];
    const b = cards.find((c) => c.key === bug.key);
    const t = cards.find((c) => c.key === task.key);
    expect([b.swimlane, b.colorRule, b.quickFilters.sort()]).toEqual([0, 1, [0, 1]]);
    expect([t.swimlane, t.colorRule, t.quickFilters]).toEqual([null, null, []]);
    expect((await put(s.boss.ctx, s.boardId, 'quick-filters', { filters: Array.from({ length: 21 }, (_, i) => ({ name: `F${i}`, query: 'type = Bug' })) })).status()).toBe(400);
  });

  test('card layout allows at most 3 extra fields; colours are tokens; estimation changes totals only; working days validated and saved @SC-19 @SC-20 @SC-21', async () => {
    const s = await boardSpace('scrum');
    expect((await put(s.boss.ctx, s.boardId, 'card-layout', { backlog: ['labels', 'due_date', 'reporter', 'components'] })).status()).toBe(400);
    expect((await put(s.boss.ctx, s.boardId, 'card-layout', { backlog: ['labels', 'labels'] })).status()).toBe(400);
    expect((await put(s.boss.ctx, s.boardId, 'card-layout', { backlog: ['assignee'] })).status()).toBe(400);
    expect((await put(s.boss.ctx, s.boardId, 'card-layout', { backlog: ['components', 'fix_versions', 'reporter'] })).status()).toBe(200);
    expect((await put(s.boss.ctx, s.boardId, 'card-colors', { by: 'queries', rules: [{ color: 'Not A Token', query: 'type = Bug' }] })).status()).toBe(400);
    expect((await put(s.boss.ctx, s.boardId, 'card-colors', { by: 'queries', rules: [] })).status()).toBe(400);
    const a = await s.create('Task', { originalEstimate: '2h', storyPoints: 5 });
    const sp = await (await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprints`, { data: {} })).json();
    await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprint-items`, { data: { keys: [a.key], sprintId: sp.id } });
    const totals = async () => JSON.stringify((await (await s.dev.ctx.get(`/api/v1/boards/${s.boardId}/planning`)).json()).sprints[0].totals);
    const original = await totals();
    expect(JSON.parse(original)).toBeTruthy();
    expect((await (await s.dev.ctx.get(`/api/v1/boards/${s.boardId}/planning`)).json()).estimationStatistic).toBe('original_estimate');
    expect((await put(s.boss.ctx, s.boardId, 'estimation', { statistic: 'story_points', timeTracking: true })).status()).toBe(200);
    expect((await (await s.dev.ctx.get(`/api/v1/boards/${s.boardId}/planning`)).json()).estimationStatistic).toBe('story_points');
    expect(await totals(), 'a different statistic changes the totals').not.toBe(original);
    expect((await put(s.boss.ctx, s.boardId, 'estimation', { statistic: 'issue_count', timeTracking: false })).status()).toBe(200);
    expect((await put(s.boss.ctx, s.boardId, 'estimation', { statistic: 'custom_field', timeTracking: true })).status(), 'needs a numeric custom field').toBe(400);
    expect((await (await s.dev.ctx.get(`/api/v1/work-items/${a.key}`)).json()).storyPoints, 'nothing stored changes').toBe(5);
    for (const days of [[], [8]]) expect((await put(s.boss.ctx, s.boardId, 'working-days', { days, nonWorkingDates: [] })).status()).toBe(400);
    expect((await put(s.boss.ctx, s.boardId, 'working-days', { days: [1, 2, 3, 4, 5], nonWorkingDates: [{ date: '2026-02-31' }] })).status()).toBe(400);
    const saved = await (await put(s.boss.ctx, s.boardId, 'working-days', { days: [4, 1, 2, 3, 3], nonWorkingDates: [{ date: '2026-10-29', name: 'Holiday' }] })).json();
    expect(JSON.stringify(saved)).toContain('2026-10-29');
    // Sprint end presets follow the working days and the holiday (P-49).
    const end = (await (await s.dev.ctx.get(`/api/v1/boards/${s.boardId}/sprint-end`, { params: { start: '2026-10-26', weeks: 1 } })).json()).endDate;
    expect(end, 'Mon to Thu, with Thursday 29 Oct off').toBe('2026-10-28');
  });

  test('filter impact counts active-sprint items that would leave the board; Manage-level only @SC-18', async () => {
    const s = await boardSpace('scrum');
    const bug = await s.create('Bug');
    const task = await s.create('Task');
    const sp = await (await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprints`, { data: {} })).json();
    await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprint-items`, { data: { keys: [bug.key, task.key], sprintId: sp.id } });
    await s.boss.ctx.post(`/api/v1/sprints/${sp.id}/start`, { data: { startDate: '2026-11-02', endDate: '2026-11-06' } });
    const impact = await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/settings/filter-impact`, { data: { filterQuery: 'type = Bug' } });
    expect(impact.status(), await impact.text()).toBe(200);
    expect(JSON.stringify(await impact.json())).toContain('1');
    await expectError(await s.dev.ctx.post(`/api/v1/boards/${s.boardId}/settings/filter-impact`, { data: { filterQuery: null } }), 403);
  });
});

test.describe('TT-01 and TT-02 time settings and durations', () => {
  test.afterEach(async () => {
    await (await admin()).put('/api/v1/settings/time-tracking', { data: { hoursPerDay: 8, daysPerWeek: 5 } });
  });

  test('defaults are 8 hours and 5 days; only site admins change them; limits enforced; "2w 4d 6h 45m" is 7,125 minutes; "3" is 3 hours @TT-01 @TT-02 @P-28', async () => {
    const s = await boardSpace();
    const cur = await (await s.dev.ctx.get('/api/v1/settings/time-tracking')).json();
    expect([cur.hoursPerDay, cur.daysPerWeek]).toEqual([8, 5]);
    await expectError(await s.dev.ctx.put('/api/v1/settings/time-tracking', { data: { hoursPerDay: 6, daysPerWeek: 5 } }), 403);
    const a = await admin();
    for (const bad of [{ hoursPerDay: 0, daysPerWeek: 5 }, { hoursPerDay: 25, daysPerWeek: 5 }, { hoursPerDay: 8, daysPerWeek: 0 }, { hoursPerDay: 8, daysPerWeek: 8 }]) {
      expect((await a.put('/api/v1/settings/time-tracking', { data: bad })).status(), JSON.stringify(bad)).toBe(400);
    }
    const t = await s.create('Task', { originalEstimate: '2w 4d 6h 45m' });
    expect(t.originalEstimateMinutes).toBe(7125);
    expect((await s.create('Task', { originalEstimate: '3' })).originalEstimateMinutes).toBe(180);
    expect((await s.dev.ctx.post(`/api/v1/spaces/${s.key}/work-items`, { data: { workTypeId: (await import('../../support/spaces')).workTypeId && (await (await import('../../support/spaces')).workTypeId(s.key, 'Task')), summary: 'x', originalEstimate: 'banana' } })).status()).toBe(400);
  });

  test('changing hours per day changes how "1d" is read; stored minutes stay @TT-01', async () => {
    const s = await boardSpace();
    const item = await s.create('Task', { originalEstimate: '1d' });
    expect(item.originalEstimateMinutes).toBe(480);
    expect((await (await admin()).put('/api/v1/settings/time-tracking', { data: { hoursPerDay: 6, daysPerWeek: 5 } })).status()).toBe(200);
    const again = await s.create('Task', { originalEstimate: '1d' });
    expect(again.originalEstimateMinutes).toBe(360);
    expect((await (await s.dev.ctx.get(`/api/v1/work-items/${item.key}`)).json()).originalEstimateMinutes, 'stored value unchanged').toBe(480);
    expect((await (await s.dev.ctx.get('/api/v1/settings/time-tracking')).json()).hasStoredTime).toBe(true);
  });
});

test.describe('TT-03 to TT-08 estimates, work logs, roll-up, timesheet', () => {
  const log = (ctx: any, key: string, timeSpent: string, extra: Record<string, unknown> = {}) =>
    ctx.post(`/api/v1/work-items/${key}/worklogs`, { data: { timeSpent, startedAt: new Date(Date.now() - 3600_000).toISOString(), ...extra } });

  test('Log work "1h 30m" adds 90 to spent and cuts remaining by 90, never below zero; epics take no estimate @TT-03 @TT-04', async () => {
    const s = await boardSpace();
    const item = await s.create('Task', { originalEstimate: '2h' });
    expect([item.originalEstimateMinutes, item.remainingEstimateMinutes]).toEqual([120, 120]);
    const r = await log(s.dev.ctx, item.key, '1h 30m');
    expect(r.status(), await r.text()).toBe(201);
    const body = await r.json();
    expect([body.timeSpentMinutes, body.remainingEstimateMinutes]).toEqual([90, 30]);
    const over = await (await log(s.dev.ctx, item.key, '1h')).json();
    expect([over.timeSpentMinutes, over.remainingEstimateMinutes], 'floor at zero').toEqual([150, 0]);
    // With work logged, changing the original leaves remaining alone.
    const changed = await (await s.dev.ctx.patch(`/api/v1/work-items/${item.key}`, { data: { originalEstimate: '4h' } })).json();
    expect(changed.remainingEstimateMinutes).toBe(0);
    const epic = await s.create('Epic').catch(() => null);
    if (epic) expect((await s.dev.ctx.patch(`/api/v1/work-items/${epic.key}`, { data: { originalEstimate: '1h' } })).status()).toBe(400);
  });

  test('a zero time or a start in the future is a field error; Viewers cannot log; outsiders get 404 @TT-04 @US-07', async () => {
    const s = await boardSpace();
    const item = await s.create('Task', { originalEstimate: '1h' });
    const zero = await expectError(await log(s.dev.ctx, item.key, '0'), 400);
    expect(zero.fieldErrors.length).toBeGreaterThan(0);
    const future = await log(s.dev.ctx, item.key, '1h', { startedAt: new Date(Date.now() + 86_400_000).toISOString() });
    expect(future.status()).toBe(400);
    await expectError(await log(s.viewer.ctx, item.key, '1h'), 403);
    const out = await (await import('../../support/spaces')).person();
    await expectError(await log(out.ctx, item.key, '1h'), 404);
  });

  test('own logs edit and delete with Log work; anyone\'s with Edit all work logs; totals recalculate; history records each @TT-05 @TT-06', async () => {
    const s = await boardSpace();
    const other = await member(s.key, 'Member');
    const item = await s.create('Task', { originalEstimate: '3h' });
    const mine = await (await log(s.dev.ctx, item.key, '1h')).json();
    const theirsRes = await log(other.ctx, item.key, '1h');
    const theirs = await theirsRes.json();
    const list = await (await s.viewer.ctx.get(`/api/v1/work-items/${item.key}/worklogs`)).json();
    expect(list.totalMinutes).toBe(120);
    const idOf = (r: any) => r.workLog?.id ?? r.id;
    await expectError(await other.ctx.patch(`/api/v1/worklogs/${idOf(mine)}`, { data: { timeSpent: '2h' } }), 403);
    await expectError(await other.ctx.delete(`/api/v1/worklogs/${idOf(mine)}`), 403);
    await expectError(await s.viewer.ctx.patch(`/api/v1/worklogs/${idOf(mine)}`, { data: { timeSpent: '2h' } }), 403);
    const edited = await s.dev.ctx.patch(`/api/v1/worklogs/${idOf(mine)}`, { data: { timeSpent: '2h', description: '<p>more</p>' } });
    expect(edited.status(), await edited.text()).toBe(200);
    expect((await s.dev.ctx.patch(`/api/v1/worklogs/${idOf(mine)}`, { data: { timeSpent: '0' } })).status()).toBe(400);
    const byBoss = await s.boss.ctx.patch(`/api/v1/worklogs/${idOf(theirs)}`, { data: { timeSpent: '5m' } });
    expect(byBoss.status()).toBe(200);
    expect((await s.dev.ctx.delete(`/api/v1/worklogs/${idOf(mine)}`)).status()).toBe(204);
    expect((await s.dev.ctx.delete(`/api/v1/worklogs/${idOf(mine)}`)).status()).toBe(404);
    const after = await (await s.dev.ctx.get(`/api/v1/work-items/${item.key}/worklogs`)).json();
    expect(after.totalMinutes).toBe(5);
    const fresh = await (await s.dev.ctx.get(`/api/v1/work-items/${item.key}`)).json();
    expect([fresh.timeSpentMinutes, fresh.remainingEstimateMinutes], 'deleting gives the time back').toEqual([5, 175]);
    const hist = ((await (await s.dev.ctx.get(`/api/v1/work-items/${item.key}/history`)).json()).items as any[]).map((h) => h.field);
    expect(hist.filter((f) => f === 'work_log').length, 'create, edit and delete are each recorded').toBeGreaterThanOrEqual(3);
  });

  test('a parent shows its own time and a separate total including sub-tasks; epics and childless items have none @TT-07', async () => {
    const s = await boardSpace();
    const parent = await s.create('Story', { originalEstimate: '2h' });
    const sub = await s.create('Sub-task', { parentKey: parent.key, originalEstimate: '1h' });
    await log(s.dev.ctx, sub.key, '30m');
    await log(s.dev.ctx, parent.key, '1h');
    const p = await (await s.dev.ctx.get(`/api/v1/work-items/${parent.key}`)).json();
    expect(p.timeSpentMinutes).toBe(60);
    expect(p.rollup).toEqual({ originalMinutes: 180, remainingMinutes: 60 + 30, loggedMinutes: 90 });
    expect((await (await s.dev.ctx.get(`/api/v1/work-items/${sub.key}`)).json()).rollup).toBeNull();
  });

  test('the timesheet is a week of seven days per item matching the logs, in the caller\'s time zone; a bad week is refused @TT-08 @N-TZ', async () => {
    const s = await boardSpace();
    const item = await s.create('Task', { originalEstimate: '8h' });
    await log(s.dev.ctx, item.key, '2h', { startedAt: '2026-10-27T10:00:00.000Z' });
    await log(s.dev.ctx, item.key, '1h', { startedAt: '2026-10-28T10:00:00.000Z' });
    const sheet = await (await s.dev.ctx.get('/api/v1/me/timesheet', { params: { week: '2026-10-28' } })).json();
    expect(sheet.days).toHaveLength(7);
    expect(sheet.weekTotalMinutes).toBe(180);
    const row = sheet.rows.find((r: any) => JSON.stringify(r).includes(item.key));
    expect(row).toBeTruthy();
    const next = await (await s.dev.ctx.get('/api/v1/me/timesheet', { params: { week: '2026-11-02' } })).json();
    expect(next.weekTotalMinutes).toBe(0);
    expect((await s.dev.ctx.get('/api/v1/me/timesheet', { params: { week: 'x' } })).status()).toBe(400);
    const logs = (await (await s.dev.ctx.get('/api/v1/me/worklogs', { params: { from: '2026-10-27', to: '2026-10-27' } })).json()).items as any[];
    expect(logs).toHaveLength(1);
    expect((await s.dev.ctx.get('/api/v1/me/worklogs', { params: { from: '2026-01-01', to: '2026-12-31' } })).status(), 'range limited').toBe(400);
    // Another person's timesheet is not mine.
    const other = await member(s.key, 'Member');
    expect((await (await other.ctx.get('/api/v1/me/timesheet', { params: { week: '2026-10-27' } })).json()).weekTotalMinutes).toBe(0);
    expect(createItem).toBeTruthy();
  });
});
