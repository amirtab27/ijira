import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Agent, createHarness } from './helpers/harness';

type H = Awaited<ReturnType<typeof createHarness>>;
type Person = { id: number; agent: Agent };

describe('time tracking (BE-13)', () => {
  let h: H;
  let admin: Person;

  beforeAll(async () => {
    h = await createHarness();
    admin = await h.person('admin');
  });
  afterAll(async () => {
    await admin.agent.put('/api/v1/settings/time-tracking').send({ hoursPerDay: 8, daysPerWeek: 5 });
    await h.app.close();
  });

  let counter = 0;
  async function space() {
    const key = h.spaceKey();
    await admin.agent.post('/api/v1/spaces').send({ template: 'scrum', name: key, key }).expect(201);
    await h.legacyAdministrator(admin.agent, key);
    const types = (await admin.agent.get(`/api/v1/spaces/${key}/work-types`)).body.items as { id: number; name: string }[];
    const roles = (await admin.agent.get(`/api/v1/spaces/${key}/roles`)).body.items as { id: number; name: string }[];
    const join = async (role: string): Promise<Person> => {
      const p = await h.person();
      await admin.agent.post(`/api/v1/spaces/${key}/members`).send({ userIds: [p.id], roleId: roles.find((r) => r.name === role)!.id }).expect(204);
      return p;
    };
    const member = await join('Member');
    const create = async (name = 'Task', extra: Record<string, unknown> = {}) =>
      (await member.agent.post(`/api/v1/spaces/${key}/work-items`).send({ workTypeId: types.find((t) => t.name === name)!.id, summary: `${name} ${++counter}`, ...extra }).expect(201)).body;
    const log = (who: Person, itemKey: string, timeSpent: string, extra: Record<string, unknown> = {}) =>
      who.agent.post(`/api/v1/work-items/${itemKey}/worklogs`).send({ timeSpent, startedAt: new Date(Date.now() - 3600_000).toISOString(), ...extra });
    const item = async (who: Person, k: string) => (await who.agent.get(`/api/v1/work-items/${k}`)).body;
    return { key, join, member, create, log, item };
  }

  describe('site settings (TT-01, TT-02)', () => {
    it('defaults to 8 and 5, is admin-only, validates, and changes how days and weeks are read', async () => {
      const s = await space();
      expect((await s.member.agent.get('/api/v1/settings/time-tracking').expect(200)).body).toMatchObject({ hoursPerDay: 8, daysPerWeek: 5 });
      await s.member.agent.put('/api/v1/settings/time-tracking').send({ hoursPerDay: 6, daysPerWeek: 5 }).expect(403);
      for (const bad of [{ hoursPerDay: 0, daysPerWeek: 5 }, { hoursPerDay: 25, daysPerWeek: 5 }, { hoursPerDay: 8, daysPerWeek: 8 }, { hoursPerDay: 8.5, daysPerWeek: 5 }]) {
        await admin.agent.put('/api/v1/settings/time-tracking').send(bad).expect(400);
      }
      expect((await s.create('Task', { originalEstimate: '2w 4d 6h 45m' })).originalEstimateMinutes).toBe(7125);
      expect((await s.create('Task', { originalEstimate: '3' })).originalEstimateMinutes).toBe(180);
      await s.member.agent.post(`/api/v1/spaces/${s.key}/work-items`).send({ workTypeId: 1, summary: 'x', originalEstimate: 'soon' }).expect(400);
      expect((await s.member.agent.get('/api/v1/settings/time-tracking')).body.hasStoredTime).toBe(true);
      try {
        await admin.agent.put('/api/v1/settings/time-tracking').send({ hoursPerDay: 6, daysPerWeek: 4 }).expect(200);
        const a = await s.create('Task', { originalEstimate: '1d' });
        const b = await s.create('Task', { originalEstimate: '1w' });
        expect([a.originalEstimateMinutes, b.originalEstimateMinutes]).toEqual([360, 1440]);
        // Stored minutes stay put.
        expect((await s.item(s.member, a.key)).originalEstimateMinutes).toBe(360);
      } finally {
        await admin.agent.put('/api/v1/settings/time-tracking').send({ hoursPerDay: 8, daysPerWeek: 5 }).expect(200);
      }
      expect((await s.create('Task', { originalEstimate: '1d' })).originalEstimateMinutes).toBe(480);
    });
  });

  describe('estimates (TT-03)', () => {
    it('sets remaining with the original while nothing is logged, and leaves it once work is logged', async () => {
      const s = await space();
      const item = await s.create('Task', { originalEstimate: '4h' });
      expect(item).toMatchObject({ originalEstimateMinutes: 240, remainingEstimateMinutes: 240, timeSpentMinutes: 0 });
      const changed = (await s.member.agent.patch(`/api/v1/work-items/${item.key}`).send({ originalEstimate: '6h' }).expect(200)).body;
      expect(changed).toMatchObject({ originalEstimateMinutes: 360, remainingEstimateMinutes: 360 });
      await s.log(s.member, item.key, '1h').then((r) => expect(r.status).toBe(201));
      const after = (await s.member.agent.patch(`/api/v1/work-items/${item.key}`).send({ originalEstimate: '8h' }).expect(200)).body;
      expect(after).toMatchObject({ originalEstimateMinutes: 480, remainingEstimateMinutes: 300, timeSpentMinutes: 60 });
      const direct = (await s.member.agent.patch(`/api/v1/work-items/${item.key}`).send({ remainingEstimate: '2h' }).expect(200)).body;
      expect(direct).toMatchObject({ originalEstimateMinutes: 480, remainingEstimateMinutes: 120 });
      expect((await s.member.agent.patch(`/api/v1/work-items/${item.key}`).send({ remainingEstimate: null }).expect(200)).body.remainingEstimateMinutes).toBeNull();
      const log = (await s.member.agent.get(`/api/v1/work-items/${item.key}/history`).query({ order: 'asc' })).body.items as { field: string; kind: string; oldValue: string | null; newValue: string | null }[];
      expect(log.filter((e) => e.field === 'remaining_estimate').map((e) => [e.kind, e.oldValue, e.newValue])).toEqual([['duration', '240', '360'], ['duration', '300', '120'], ['duration', '120', null]]);
    });

    it('gives epics no estimate', async () => {
      const s = await space();
      const epicType = (await admin.agent.get(`/api/v1/spaces/${s.key}/work-types`)).body.items.find((t: { name: string }) => t.name === 'Epic').id;
      await s.member.agent.post(`/api/v1/spaces/${s.key}/work-items`).send({ workTypeId: epicType, summary: 'E', originalEstimate: '1h' }).expect(400);
      const epic = await s.create('Epic');
      await s.member.agent.patch(`/api/v1/work-items/${epic.key}`).send({ originalEstimate: '1h' }).expect(400);
      await s.member.agent.patch(`/api/v1/work-items/${epic.key}`).send({ originalEstimate: null }).expect(200);
    });

    it('rolls up separately over sub-tasks and shows nothing for a lone item or an epic (TT-07)', async () => {
      const s = await space();
      const story = await s.create('Story', { originalEstimate: '2h' });
      const sub1 = await s.create('Sub-task', { parentKey: story.key, originalEstimate: '1h' });
      await s.create('Sub-task', { parentKey: story.key, originalEstimate: '30m' });
      await s.log(s.member, story.key, '15m');
      await s.log(s.member, sub1.key, '30m');
      const parent = await s.item(s.member, story.key);
      expect(parent).toMatchObject({ originalEstimateMinutes: 120, timeSpentMinutes: 15, remainingEstimateMinutes: 105 });
      expect(parent.rollup).toEqual({ originalMinutes: 210, remainingMinutes: 105 + 30 + 30, loggedMinutes: 45 });
      expect((await s.item(s.member, sub1.key)).rollup).toBeNull();
      const epic = await s.create('Epic');
      await s.create('Story', { parentKey: epic.key });
      expect((await s.item(s.member, epic.key)).rollup).toBeNull();
    });
  });

  describe('work logs (TT-04 to TT-06)', () => {
    it('adds 90 to spent and cuts remaining by 90, never below zero', async () => {
      const s = await space();
      const item = await s.create('Task', { originalEstimate: '2h' });
      const res = (await s.log(s.member, item.key, '1h 30m', { description: '<p>Did <b>stuff</b><script>x</script></p>' })).body;
      expect(res).toMatchObject({ timeSpentMinutes: 90, remainingEstimateMinutes: 30, workLog: { timeSpentMinutes: 90, canEdit: true, edited: false, author: { id: s.member.id } } });
      expect(res.workLog.description).toBe('<p>Did <b>stuff</b></p>');
      expect((await s.log(s.member, item.key, '1h')).body).toMatchObject({ timeSpentMinutes: 150, remainingEstimateMinutes: 0 });
      const lone = await s.create('Task');
      expect((await s.log(s.member, lone.key, '45m')).body).toMatchObject({ timeSpentMinutes: 45, remainingEstimateMinutes: null });
      expect((await s.log(s.member, item.key, '3')).body.timeSpentMinutes).toBe(150 + 180);
    });

    it('refuses zero, junk, a future start, a viewer, an outsider and an archived item', async () => {
      const s = await space();
      const viewer = await s.join('Viewer');
      const boss = await s.join('Administrator');
      const outsider = await h.person();
      const item = await s.create('Task');
      const zero = await s.log(s.member, item.key, '0m');
      expect(zero.status).toBe(400);
      expect(zero.body.fieldErrors[0]).toMatchObject({ field: 'timeSpent', message: 'Enter a time greater than zero.' });
      expect((await s.log(s.member, item.key, 'lots')).body.code).toBe('INVALID_DURATION');
      const future = await s.log(s.member, item.key, '1h', { startedAt: new Date(Date.now() + 3 * 3600_000).toISOString() });
      expect(future.body.fieldErrors[0].field).toBe('startedAt');
      await s.log(s.member, item.key, '1h', { startedAt: 'yesterday' }).then((r) => expect(r.status).toBe(400));
      expect((await s.log(viewer, item.key, '1h')).status).toBe(403);
      expect((await s.log(outsider, item.key, '1h')).status).toBe(404);
      await boss.agent.post(`/api/v1/work-items/${item.key}/archive`).expect(200);
      expect((await s.log(s.member, item.key, '1h')).body.code).toBe('ITEM_ARCHIVED');
    });

    it('lists, edits and deletes with the right rights, totals and history (TT-05, TT-06)', async () => {
      const s = await space();
      const other = await s.join('Member');
      const boss = await s.join('Administrator');
      const viewer = await s.join('Viewer');
      const item = await s.create('Task', { originalEstimate: '3h' });
      const mine = (await s.log(s.member, item.key, '1h')).body.workLog;
      const theirs = (await s.log(other, item.key, '30m')).body.workLog;

      const seen = (await viewer.agent.get(`/api/v1/work-items/${item.key}/worklogs`).expect(200)).body;
      expect(seen.totalMinutes).toBe(90);
      expect(seen.items.map((l: { timeSpentMinutes: number; canEdit: boolean }) => [l.timeSpentMinutes, l.canEdit])).toEqual([[30, false], [60, false]]);
      expect((await s.member.agent.get(`/api/v1/work-items/${item.key}/worklogs`)).body.items.map((l: { canEdit: boolean }) => l.canEdit)).toEqual([false, true]);
      expect((await boss.agent.get(`/api/v1/work-items/${item.key}/worklogs`)).body.items.every((l: { canEdit: boolean }) => l.canEdit)).toBe(true);
      expect((await s.member.agent.get(`/api/v1/work-items/${item.key}/worklogs`).query({ order: 'asc', limit: 1 })).body.nextCursor).not.toBeNull();

      await other.agent.patch(`/api/v1/worklogs/${mine.id}`).send({ timeSpent: '2h' }).expect(403);
      await other.agent.delete(`/api/v1/worklogs/${mine.id}`).expect(403);
      await viewer.agent.patch(`/api/v1/worklogs/${mine.id}`).send({ timeSpent: '2h' }).expect(403);

      // 1h -> 2h: spent +60, remaining -60.
      const edited = (await s.member.agent.patch(`/api/v1/worklogs/${mine.id}`).send({ timeSpent: '2h', description: '<p>more</p>' }).expect(200)).body;
      expect(edited).toMatchObject({ timeSpentMinutes: 150, remainingEstimateMinutes: 30, workLog: { timeSpentMinutes: 120, description: '<p>more</p>' } });
      await s.member.agent.patch(`/api/v1/worklogs/${mine.id}`).send({ timeSpent: '0' }).expect(400);
      // An administrator may change anyone's: 30m -> 5m gives 25 back.
      expect((await boss.agent.patch(`/api/v1/worklogs/${theirs.id}`).send({ timeSpent: '5m' }).expect(200)).body).toMatchObject({ timeSpentMinutes: 125, remainingEstimateMinutes: 55 });
      // Delete raises remaining by the removed time.
      await s.member.agent.delete(`/api/v1/worklogs/${mine.id}`).expect(204);
      await s.member.agent.delete(`/api/v1/worklogs/${mine.id}`).expect(404);
      const after = await s.item(s.member, item.key);
      expect(after).toMatchObject({ timeSpentMinutes: 5, remainingEstimateMinutes: 175 });
      expect((await s.member.agent.get(`/api/v1/work-items/${item.key}/worklogs`)).body).toMatchObject({ totalMinutes: 5 });

      const history = (await s.member.agent.get(`/api/v1/work-items/${item.key}/history`).query({ order: 'asc' })).body.items as { field: string; kind: string; oldValue: string | null; newValue: string | null }[];
      expect(history.filter((e) => e.field === 'work_log').map((e) => [e.kind, e.oldValue, e.newValue])).toEqual([['duration', '60', '120'], ['duration', '30', '5'], ['duration', '120', null]]);
    });

    it('notifies watchers of logged work, not the person who logged it', async () => {
      const s = await space();
      const watcher = await s.join('Member');
      const item = await s.create('Task');
      await watcher.agent.post(`/api/v1/work-items/${item.key}/watchers`).send({}).expect(200);
      await s.log(s.member, item.key, '1h 15m').then((r) => expect(r.status).toBe(201));
      const notes = (await watcher.agent.get('/api/v1/notifications').query({ tab: 'watching' })).body.items;
      expect(notes[0]).toMatchObject({ event: 'work_logged', minutes: 75, actor: { id: s.member.id }, workItem: { key: item.key } });
      expect((await s.member.agent.get('/api/v1/notifications').query({ tab: 'watching' })).body.items.filter((n: { event: string }) => n.event === 'work_logged')).toEqual([]);
    });
  });

  describe('my timesheet (TT-08, N-TZ)', () => {
    it('lays a week out by item and day in the caller\'s time zone, with capacity', async () => {
      const s = await space();
      await h.db.updateTable('users').set({ time_zone: 'Asia/Kolkata', weekly_capacity_hours: 30 }).where('id', '=', s.member.id).execute();
      const a = await s.create('Task');
      const b = await s.create('Task');
      const at = (iso: string) => ({ startedAt: iso });
      // 2026-10-26 is a Monday. 20:00Z Sunday is 01:30 Monday in Kolkata, so it belongs to Monday.
      await s.log(s.member, b.key, '1h', at('2026-10-25T20:00:00.000Z'));
      await s.log(s.member, a.key, '2h', at('2026-10-27T05:00:00.000Z'));
      await s.log(s.member, a.key, '30m', at('2026-10-27T09:00:00.000Z'));
      await s.log(s.member, a.key, '15m', at('2026-11-01T20:00:00.000Z'));
      await s.log(s.member, b.key, '10m', at('2026-10-20T09:00:00.000Z'));
      const sheet = (await s.member.agent.get('/api/v1/me/timesheet').query({ week: '2026-10-28' }).expect(200)).body;
      expect(sheet).toMatchObject({ weekStart: '2026-10-26', timeZone: 'Asia/Kolkata', capacityMinutes: 1800 });
      expect(sheet.days).toEqual(['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01']);
      expect(sheet.rows.map((r: { key: string }) => r.key)).toEqual([b.key, a.key]);
      expect(sheet.rows[0].cells.map((c: { minutes: number }) => c.minutes)).toEqual([60, 0, 0, 0, 0, 0, 0]);
      expect(sheet.rows[1].cells.map((c: { minutes: number; count: number }) => [c.minutes, c.count]).slice(0, 2)).toEqual([[0, 0], [150, 2]]);
      expect(sheet.rows[1]).toMatchObject({ totalMinutes: 150, canLog: true, spaceKey: s.key });
      // 20:00Z Sunday 1 Nov is 01:30 Monday 2 Nov in Kolkata: next week.
      expect(sheet.dayTotals).toEqual([60, 150, 0, 0, 0, 0, 0]);
      expect(sheet.weekTotalMinutes).toBe(210);
      const next = (await s.member.agent.get('/api/v1/me/timesheet').query({ week: '2026-11-02' })).body;
      expect(next.dayTotals[0]).toBe(15);
      expect((await s.member.agent.get('/api/v1/me/timesheet').query({ week: 'x' })).status).toBe(400);
      expect((await s.member.agent.get('/api/v1/me/timesheet').query({ week: '2030-01-09' })).body.rows).toEqual([]);
      expect((await s.member.agent.get('/api/v1/me/timesheet')).body.days).toHaveLength(7);
    });

    it('is private to the caller, lists a day\'s logs for the popover, and locks cells after access is lost', async () => {
      const s = await space();
      const other = await s.join('Member');
      const item = await s.create('Task');
      await s.log(s.member, item.key, '1h', { startedAt: '2026-10-27T09:00:00.000Z' });
      await s.log(other, item.key, '2h', { startedAt: '2026-10-27T09:00:00.000Z' });
      const mine = (await s.member.agent.get('/api/v1/me/worklogs').query({ from: '2026-10-27', to: '2026-10-27' }).expect(200)).body.items;
      expect(mine).toMatchObject([{ itemKey: item.key, day: '2026-10-27', timeSpentMinutes: 60, canEdit: true, author: { id: s.member.id } }]);
      expect((await s.member.agent.get('/api/v1/me/worklogs').query({ from: '2026-10-27', to: '2026-10-27', itemKey: 'ZZZ-1' })).body.items).toEqual([]);
      expect((await s.member.agent.get('/api/v1/me/worklogs').query({ from: '2026-01-01', to: '2026-12-31' })).status).toBe(400);
      expect((await other.agent.get('/api/v1/me/timesheet').query({ week: '2026-10-27' })).body.weekTotalMinutes).toBe(120);

      // Viewer role only: the row stays, the cells lock.
      const roles = (await admin.agent.get(`/api/v1/spaces/${s.key}/roles`)).body.items as { id: number; name: string }[];
      await admin.agent.patch(`/api/v1/spaces/${s.key}/members/${s.member.id}`).send({ roleId: roles.find((r) => r.name === 'Viewer')!.id }).expect(204);
      const sheet = (await s.member.agent.get('/api/v1/me/timesheet').query({ week: '2026-10-27' })).body;
      expect(sheet.rows[0].canLog).toBe(false);
      expect((await s.member.agent.get('/api/v1/me/worklogs').query({ from: '2026-10-27', to: '2026-10-27' })).body.items[0].canEdit).toBe(false);
    });
  });
});
