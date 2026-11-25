import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../src/db/database.module';
import { migrate } from '../src/db/migrator';
import { createPool } from '../src/db/pool';
import { SeedApi } from '../src/seed/seed-api';
import { SEED_OTHER_SPACE, SEED_PASSWORD, SEED_SPACE, seedPhase1, sprintWindows } from '../src/seed/seed';

const name = `ijira_seed_${process.pid}_test`;
const baseUrl = new URL(process.env.DATABASE_URL as string);
const original = process.env.DATABASE_URL;

async function admin(sql: string) {
  const url = new URL(baseUrl);
  url.pathname = '/postgres';
  const client = new Client({ connectionString: url.href });
  await client.connect();
  await client.query(sql);
  await client.end();
}

describe('Phase 1 seed (BE-8)', () => {
  let app: INestApplication;
  let url: string;
  let summary: Awaited<ReturnType<typeof seedPhase1>>;
  let db: Database;

  beforeAll(async () => {
    await admin(`CREATE DATABASE "${name}"`);
    const scratch = new URL(baseUrl);
    scratch.pathname = `/${name}`;
    const pool = createPool(scratch.href);
    await migrate(pool);
    await pool.end();
    process.env.DATABASE_URL = scratch.href;
    const { AppModule } = await import('../src/app.module');
    const { configureApp } = await import('../src/app.setup');
    const { DATABASE } = await import('../src/db/database.module');
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(module.createNestApplication({ logger: false }));
    await app.init();
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();
    db = app.get(DATABASE);
    summary = await seedPhase1(db, url);
  }, 240_000);

  afterAll(async () => {
    await app.close();
    process.env.DATABASE_URL = original;
    await admin(`DROP DATABASE "${name}" WITH (FORCE)`);
  });

  const as = async (username: string) => new SeedApi(url, 0, username).signIn(SEED_PASSWORD);

  it('creates the promised data on the default statuses only (P-22, P-23, PLAN 7.1)', async () => {
    expect(summary).toMatchObject({ users: 12, spaces: [SEED_SPACE, SEED_OTHER_SPACE] });
    const statuses = await db.selectFrom('statuses').select(['name', 'is_final']).orderBy('id').execute();
    expect(statuses).toEqual([{ name: 'To Do', is_final: false }, { name: 'In Progress', is_final: false }, { name: 'Done', is_final: true }]);
    const workflows = await db.selectFrom('workflows').select('name').where('deleted_at', 'is', null).execute();
    expect(workflows.map((w: { name: string }) => w.name)).toEqual(['Default workflow']);
    // No fixtures: every column holds one status, and every transition is the allow-all of the default workflow.
    const columns = await db.selectFrom('board_columns').select('status_ids').execute();
    expect(columns.every((c: { status_ids: number[] }) => c.status_ids.length === 1)).toBe(true);
    const restricted = await db.selectFrom('workflow_transitions').select('id').where('from_status_id', 'is not', null).execute();
    expect(restricted).toEqual([]);
    const used = await db.selectFrom('work_items as i').innerJoin('statuses as s', 's.id', 'i.status_id').select('s.name').distinct().execute();
    expect(used.map((u: { name: string }) => u.name).sort()).toEqual(['Done', 'In Progress', 'To Do']);
  });

  it('seeds the 14 team custom fields with placeholder options and some values (WI-03, P-15)', async () => {
    const fields = await db.selectFrom('custom_fields').select(['name', 'type']).where('deleted_at', 'is', null).orderBy('id').execute();
    expect(fields).toHaveLength(14);
    expect(fields.map((f: { name: string }) => f.name)).toEqual(expect.arrayContaining(['Delivery Unit', 'Customer', 'Customer (Single)', 'Work Category', 'AI Usage (Dev)', 'Number of Cycles', 'Cycle 1 Pass Test Case Count', 'Cycle 3 Fail Test Case Count', 'Total Number of Test Cases', 'Severity']));
    expect(fields.find((f: { name: string }) => f.name === 'AI Usage (Dev)')!.type).toBe('text');
    const values = await db.selectFrom('custom_field_values').select('field_id').execute();
    expect(values.length).toBeGreaterThan(50);
  });

  it('is demo-ready: groups, saved filters, attachments, notifications, a WIP limit near its edge, a released version', async () => {
    const asha = await as('asha.rao');
    const priya = await as('priya.nair');
    expect((await asha.get('/groups')).items.map((g: { name: string }) => g.name).sort()).toEqual(['Developers', 'QA team']);
    const filters = (await priya.get('/filters')).items as { name: string; sharing: { level: string }; starred: boolean }[];
    expect(filters.map((f) => f.sharing.level)).toEqual(expect.arrayContaining(['private', 'space', 'group', 'everyone']));
    expect(filters.filter((f) => f.starred).length).toBeGreaterThanOrEqual(3);
    expect((await db.selectFrom('attachments').select('id').execute()).length).toBeGreaterThanOrEqual(3);
    for (const user of [asha, priya]) {
      const unread = await user.get('/notifications/unread-counts');
      expect(unread.direct + unread.watching, 'notifications').toBeGreaterThan(0);
    }
    const kanban = await db.selectFrom('boards').select('id').where('name', '=', 'Quick requests').executeTakeFirstOrThrow();
    const data = await priya.get(`/boards/${kanban.id}/data`);
    const progress = data.columns.find((c: { name: string }) => c.name === 'In Progress');
    expect(data.columns.every((c: { cards: unknown[] }) => c.cards.length > 0)).toBe(true);
    expect(progress.maxItems).toBe(5);
    expect(progress.cards.length).toBe(4);
    expect((await db.selectFrom('versions').select('name').where('status', '=', 'released').execute()).map((v: { name: string }) => v.name)).toContain('2.3');
  });

  it('has demo dashboards: defaults for the leads, one shared with the space, one with the QA group (RP-04)', async () => {
    const priya = await as('priya.nair');
    const asha = await as('asha.rao');
    const meera = await as('meera.iyer');
    const nadia = await as('nadia.haddad');
    const ines = await as('ines.costa');
    const mine = (await priya.get('/dashboards?limit=50')).items as { id: number; name: string; isDefault: boolean; gadgetCount: number; sharing: { level: string } }[];
    expect(mine.map((d) => d.name).sort()).toEqual(['Quality watch', 'Sprint overview']);
    expect(mine.find((d) => d.name === 'Sprint overview')).toMatchObject({ isDefault: true, gadgetCount: 5, sharing: { level: 'space' } });
    expect((await asha.get('/me/default-dashboard')).dashboard.name).toBe('Everything at a glance');
    // Every gadget of the default dashboard has something to show.
    const sprintOverview = await priya.get(`/dashboards/${mine.find((d) => d.name === 'Sprint overview')!.id}`);
    for (const g of sprintOverview.gadgets) {
      const d = await priya.get(`/dashboards/${sprintOverview.id}/gadgets/${g.id}/data`);
      expect(d.status, g.type).toBe('ok');
    }
    const burn = (await priya.get(`/dashboards/${sprintOverview.id}/gadgets/${sprintOverview.gadgets.find((g: { type: string }) => g.type === 'sprint_burndown').id}/data`)).burndown;
    expect(burn.sprintName).toBe('PTB Sprint 3');
    // The space sees the first, the QA group the second, the other space neither (P-14, P-73).
    expect((await meera.get('/dashboards?scope=shared')).items.map((d: { name: string }) => d.name)).toEqual(['Sprint overview']);
    expect((await nadia.get('/dashboards?scope=shared&limit=50')).items.map((d: { name: string }) => d.name).sort()).toEqual(['Quality watch', 'Sprint overview']);
    expect((await ines.get('/dashboards?scope=shared')).items).toEqual([]);
    const quality = (await nadia.get('/dashboards?scope=shared&limit=50')).items.find((d: { name: string }) => d.name === 'Quality watch');
    const qaGadget = (await nadia.get(`/dashboards/${quality.id}`)).gadgets.find((g: { type: string }) => g.type === 'filter_results');
    expect((await nadia.get(`/dashboards/${quality.id}/gadgets/${qaGadget.id}/data`)).status).toBe('ok');
  });

  it('shows the epic at 21 of 27 done and the active sprint with 87 items', async () => {
    const priya = await as('priya.nair');
    const space = await priya.get(`/spaces/${SEED_SPACE}`);
    const boardId = space.boards.find((b: { type: string }) => b.type === 'scrum').id;
    const planning = await priya.get(`/boards/${boardId}/planning`);
    const byName = Object.fromEntries(planning.sprints.map((s: { name: string }) => [s.name, s]));
    expect(byName['PTB Sprint 3']).toMatchObject({ state: 'active', itemCount: 87, startDate: sprintWindows().active[0], endDate: sprintWindows().active[1] });
    expect(byName['PTB Hotfix sprint']).toMatchObject({ state: 'active' });
    expect(byName['PTB Sprint 4']).toMatchObject({ state: 'future' });
    expect(planning.sprints.filter((s: { state: string }) => s.state === 'active')).toHaveLength(2);
    expect(planning.backlog.count).toBeGreaterThan(10);
    const closed = await priya.get(`/boards/${boardId}/sprints?state=closed`);
    expect(closed.items.map((s: { name: string }) => s.name)).toEqual(['PTB Sprint 2']);
    const epic = await db.selectFrom('work_items').select('key').where('summary', '=', 'Customer portal revamp').executeTakeFirstOrThrow();
    expect((await priya.get(`/work-items/${epic.key}`)).childProgress).toEqual({ total: 27, done: 21 });
  });

  it('has a Kanban board with its own filter, cards in the three states, and the card situations', async () => {
    const ravi = await as('ravi.menon');
    const space = await ravi.get(`/spaces/${SEED_SPACE}`);
    const kanban = space.boards.find((b: { type: string }) => b.type === 'kanban');
    expect(kanban.name).toBe('Quick requests');
    const data = await ravi.get(`/boards/${kanban.id}/data`);
    expect(data.columns.map((c: { name: string }) => c.name)).toEqual(['To Do', 'In Progress', 'Done']);
    expect(data.columns.every((c: { cards: unknown[] }) => c.cards.length > 0)).toBe(true);
    const labels = data.columns.flatMap((c: { cards: { labels: string[] }[] }) => c.cards.flatMap((k) => k.labels));
    expect(new Set(labels)).toEqual(new Set(['quick-request']));
    const dates = await db.selectFrom('work_items as i').innerJoin('statuses as s', 's.id', 'i.status_id').select(['i.due_date', 'i.flagged', 'i.labels', 's.is_final']).execute();
    const today = new Date().toISOString().slice(0, 10);
    expect(dates.some((d: { due_date: string | null; is_final: boolean }) => d.due_date && d.due_date < today && !d.is_final)).toBe(true);
    expect(dates.some((d: { due_date: string | null }) => d.due_date === today)).toBe(true);
    expect(dates.some((d: { flagged: boolean }) => d.flagged)).toBe(true);
    expect(dates.some((d: { labels: string[] }) => d.labels.includes('cost-savings'))).toBe(true);
    // Incomplete tickets for the future dashboard: missing estimate, description and due date.
    expect((await db.selectFrom('work_items').select('id').where('original_estimate_min', 'is', null).where('parent_id', 'is', null).execute()).length).toBeGreaterThan(5);
    expect((await db.selectFrom('work_items').select('id').where('description', 'is', null).execute()).length).toBeGreaterThan(3);
  });

  it('keeps the second space to its own members (P-14) and deactivates the leaver with history intact', async () => {
    const priya = await as('priya.nair');
    await priya.call('GET', `/spaces/${SEED_OTHER_SPACE}`, undefined, [404]);
    const ines = await as('ines.costa');
    expect((await ines.get(`/spaces/${SEED_OTHER_SPACE}`)).key).toBe(SEED_OTHER_SPACE);
    await ines.call('GET', `/spaces/${SEED_SPACE}`, undefined, [404]);
    const asha = await as('asha.rao');
    const list = await asha.get('/users?limit=50');
    expect(list.items.find((u: { username: string; active: boolean }) => u.username === 'sam.okafor').active).toBe(false);
    const history = await db.selectFrom('history').select('id').where('user_id', '=', list.items.find((u: { username: string }) => u.username === 'sam.okafor').id).execute();
    expect(history.length).toBeGreaterThan(0);
    const viewer = await as('grace.liu');
    const board = (await viewer.get(`/spaces/${SEED_SPACE}`)).boards[0];
    expect((await viewer.get(`/boards/${board.id}/data`)).canEdit).toBe(false);
  });

  it('has work logs including one over its estimate, comments with mentions, and notifications', async () => {
    const logs = await db.selectFrom('worklogs').select('id').where('deleted_at', 'is', null).execute();
    expect(logs.length).toBeGreaterThan(30);
    const over = await db.selectFrom('work_items').select(['time_spent_min', 'original_estimate_min']).where('summary', '=', 'Hotfix: session expiry notice').executeTakeFirstOrThrow();
    expect(over.time_spent_min).toBeGreaterThan(over.original_estimate_min!);
    // The logs are one to five days old, so ask for the week of yesterday rather than "this week", which may be new.
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const sheet = await (await as('meera.iyer')).get(`/me/timesheet?week=${yesterday}`);
    expect(sheet.rows.length).toBeGreaterThan(0);
    const ravi = await as('ravi.menon');
    expect((await ravi.get('/notifications/unread-counts')).total).toBeGreaterThan(0);
    expect((await ravi.get('/notifications?tab=direct')).items.some((n: { event: string }) => n.event === 'mentioned')).toBe(true);
    expect((await ravi.get('/for-you/assigned')).items.length).toBeGreaterThan(0);
  });

  it('gives every report some history to draw (BE-16)', async () => {
    const priya = await as('priya.nair');
    const board = await db.selectFrom('boards').select('id').where('type', '=', 'scrum').executeTakeFirstOrThrow();
    const sprints = (await db.selectFrom('sprints').select(['id', 'name', 'state']).execute()) as { id: number; name: string; state: string }[];
    const s2 = sprints.find((x) => x.name === 'PTB Sprint 2')!;
    const s3 = sprints.find((x) => x.name === 'PTB Sprint 3')!;
    const base = `/boards/${board.id}/reports`;
    // Sprint 2, closed: 16 committed, 14 done, the 2 open ones moved on.
    const r2 = await priya.get(`${base}/sprint-report?sprintId=${s2.id}`);
    expect([r2.committed.count, r2.completed.count, r2.notCompleted.count]).toEqual([16, 14, 2]);
    expect((await priya.get(`${base}/completed-sprints`)).items.map((x: { name: string }) => x.name)).toEqual(['PTB Sprint 2']);
    const velocity = await priya.get(`${base}/velocity`);
    expect(velocity.sprints[0]).toMatchObject({ name: 'PTB Sprint 2' });
    expect(velocity.sprints[0].completed).toBeGreaterThan(0);
    // Story points are on most of the sprint's work, with a few left out on purpose, so switching the statistic still draws a chart (DEF-026).
    const withPoints = await db.selectFrom('sprint_items as si').innerJoin('work_items as i', 'i.id', 'si.work_item_id').select(['i.story_points']).where('si.sprint_id', '=', s3.id).execute();
    expect(withPoints.filter((r) => r.story_points !== null).length).toBeGreaterThan(30);
    expect(withPoints.filter((r) => r.story_points === null).length).toBeGreaterThan(3);
    await priya.put(`/boards/${board.id}/settings/estimation`, { statistic: 'story_points', timeTracking: true });
    const bp = await priya.get(`${base}/burndown?sprintId=${s3.id}`);
    await priya.put(`/boards/${board.id}/settings/estimation`, { statistic: 'original_estimate', timeTracking: true });
    expect(bp.meta.unit).toBe('points');
    expect(bp.committed).toBeGreaterThan(50);
    expect(bp.unestimated.count).toBeGreaterThan(3);
    expect(bp.points.filter((p: { actual: boolean }) => p.actual).length).toBeGreaterThanOrEqual(2);
    // Sprint 3, active: the burndown has a start, scope that grew, and work done so far.
    const b3 = await priya.get(`${base}/burndown?sprintId=${s3.id}`);
    expect(b3.committed).toBeGreaterThan(0);
    const actual = b3.points.filter((p: { actual: boolean }) => p.actual);
    expect(actual[actual.length - 1].completed).toBeGreaterThan(0);
    expect(actual.reduce((n: number, p: { addedEstimate: number }) => n + p.addedEstimate, 0)).toBeGreaterThan(0);
    expect((await priya.get(`${base}/sprint-report?sprintId=${s3.id}`)).added.count).toBeGreaterThan(0);
    // General reports over the last month.
    const flow = await priya.get(`${base}/cumulative-flow?days=28`);
    expect(flow.points[flow.points.length - 1].counts.reduce((n: number, c: number) => n + c, 0)).toBeGreaterThan(100);
    expect(flow.points[0].counts.reduce((n: number, c: number) => n + c, 0)).toBeLessThan(flow.points[flow.points.length - 1].counts.reduce((n: number, c: number) => n + c, 0));
    const cr = await priya.get(`${base}/created-vs-resolved?days=28&groupBy=week`);
    expect(cr.points.reduce((n: number, p: { resolved: number }) => n + p.resolved, 0)).toBeGreaterThan(20);
    expect((await priya.get(`${base}/control-chart?days=28`)).items.length).toBeGreaterThan(10);
    expect((await priya.get(`${base}/time-tracking?days=28`)).items.length).toBeGreaterThan(5);
    expect((await priya.get(`${base}/workload`)).rows.length).toBeGreaterThan(3);
    expect((await priya.get(`${base}/pie-chart?by=status`)).total).toBeGreaterThan(100);
    const v23 = (await priya.get(`/spaces/${SEED_SPACE}/versions`)).items.find((v: { name: string }) => v.name === '2.3');
    expect(await priya.get(`${base}/version-report?versionId=${v23.id}`)).toMatchObject({ total: 5, done: 5, percentDone: 100 });
    const release = await priya.get(`${base}/release-burndown?versionId=${v23.id}`);
    expect(release.points[release.points.length - 1]).toMatchObject({ scope: expect.any(Number), remaining: 0 });
    const epic = await db.selectFrom('work_items as i').innerJoin('work_types as t', 't.id', 'i.type_id').select('i.key').where('t.level', '=', 1).where('i.deleted_at', 'is', null).executeTakeFirstOrThrow();
    const e = await priya.get(`${base}/epic-burndown?epicKey=${epic.key}`);
    expect(e.points[e.points.length - 1].scope).toBeGreaterThan(20);
  });

  it('lets the demo complete the active sprint: nothing blocks, real open items move on (P-09, P-19)', async () => {
    const priya = await as('priya.nair');
    const sprints = (await db.selectFrom('sprints').select(['id', 'name', 'state']).execute()) as { id: number; name: string; state: string }[];
    const s3 = sprints.find((x) => x.name === 'PTB Sprint 3')!;
    const s4 = sprints.find((x) => x.name === 'PTB Sprint 4')!;
    const preview = await priya.get(`/sprints/${s3.id}/complete-preview`);
    expect(preview.blockedCount).toBe(0);
    expect(preview.completed).toBeGreaterThan(10);
    expect(preview.open).toBeGreaterThan(10);
    expect(preview.openItems.length).toBeGreaterThan(5);
    expect(preview.destinations.map((d: { id: number }) => d.id)).toContain(s4.id);
    await priya.post(`/sprints/${s3.id}/complete`, { destination: { type: 'sprint', sprintId: s4.id } });
    expect((await db.selectFrom('sprints').select('state').where('id', '=', s3.id).executeTakeFirstOrThrow()).state).toBe('closed');
    const moved = await db.selectFrom('sprint_items').select('id').where('sprint_id', '=', s4.id).where('removed_at', 'is', null).execute();
    expect(moved.length).toBeGreaterThan(preview.openItems.length - 1);
  });

  it('refuses to seed twice', async () => {
    await expect(seedPhase1(db, url)).rejects.toThrow(/already exists/);
  });
});
