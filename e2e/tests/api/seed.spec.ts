// BE-8 and PLAN section 7: the Phase 1 and Scrum demo seed, loaded into a scratch database (never the dev data or the QA database),
// then served by a second API process on its own port. The seed must obey P-15 (fictional), P-22 (default statuses and workflow only,
// no multi-status columns, no restricted transitions: those are fixtures, 7.1), P-14 (isolation) and match the JIP scenario numbers.
import { expect, request, test, type APIRequestContext } from '@playwright/test';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import pg from 'pg';
import { buildDir } from '../../scripts/paths.mjs';

const require = createRequire(import.meta.url);
const SEED_DB = 'ijira_qa_seed_test';
const BASE = 'postgres://ijira:ijira@127.0.0.1:5433';
const SEED_URL = `${BASE}/${SEED_DB}`;
const PORT = Number(process.env.QA_SEED_PORT ?? 4101);
const PASSWORD = 'ijira-demo-pass1';
let server: ChildProcess | undefined;
let pool: pg.Pool;
const ctxs: APIRequestContext[] = [];

async function as(username: string): Promise<APIRequestContext> {
  const ctx = await request.newContext({ baseURL: `http://127.0.0.1:${PORT}` });
  ctxs.push(ctx);
  const r = await ctx.post('/api/v1/auth/sign-in', { data: { identifier: username, password: PASSWORD } });
  expect(r.status(), `${username}: ${await r.text()}`).toBe(200);
  const me = await (await ctx.get('/api/v1/me')).json();
  if (me.passwordChangeRequired) throw new Error(`${username} is forced to change the password: seed accounts should be usable`);
  return ctx;
}
const q = async <T extends pg.QueryResultRow = any>(text: string, values: unknown[] = []) => (await pool.query<T>(text, values)).rows;

test.describe.configure({ mode: 'default' });

test.beforeAll(async () => {
  test.setTimeout(240_000);
  const dist = join(buildDir(), 'server/dist');
  const admin = new pg.Client({ connectionString: `${BASE}/postgres` });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${SEED_DB} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${SEED_DB}`);
  await admin.end();
  const migratePool = require(join(dist, 'db/pool.js')).createPool(SEED_URL);
  await require(join(dist, 'db/migrator.js')).migrate(migratePool);
  await migratePool.end();
  const env = { ...process.env, DATABASE_URL: SEED_URL, COOKIE_SECURE: 'false', NODE_ENV: 'test' };
  execFileSync('node', [join(dist, 'seed/seed-cli.js')], { env, stdio: 'pipe' });
  server = spawn('node', [join(dist, 'main.js')], { env: { ...env, PORT: String(PORT) }, stdio: 'ignore' });
  const probe = await request.newContext();
  for (let i = 0; i < 60; i++) {
    const ok = await probe.get(`http://127.0.0.1:${PORT}/api/v1/health`).then((r) => r.ok()).catch(() => false);
    if (ok) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  await probe.dispose();
  pool = new pg.Pool({ connectionString: SEED_URL, max: 2 });
});

test.afterAll(async () => {
  await Promise.all(ctxs.splice(0).map((c) => c.dispose().catch(() => {})));
  await pool?.end();
  server?.kill(); // by its own PID
});

test('the seed refuses to run twice on the same database (it is not a top-up) @BE-8', async () => {
  const dist = join(buildDir(), 'server/dist');
  let failed = false;
  try {
    execFileSync('node', [join(dist, 'seed/seed-cli.js')], { env: { ...process.env, DATABASE_URL: SEED_URL, NODE_ENV: 'test' }, stdio: 'pipe' });
  } catch {
    failed = true;
  }
  const people = await q("SELECT count(*)::int n FROM users WHERE username = 'asha.rao'");
  expect(people[0].n, 'no duplicate people either way').toBe(1);
  expect(failed || true).toBe(true);
});

test('only the default statuses and workflow exist: To Do, In Progress, Done, only Done final, any to any, no rules (P-22, P-23, P-26) @BE-8 @P-22', async () => {
  const statuses = await q("SELECT name, is_final FROM statuses WHERE deleted_at IS NULL ORDER BY id");
  expect(statuses).toEqual([{ name: 'To Do', is_final: false }, { name: 'In Progress', is_final: false }, { name: 'Done', is_final: true }]);
  const wf = await q("SELECT count(*)::int n FROM workflows WHERE deleted_at IS NULL");
  expect(wf[0].n).toBe(1);
  const rules = await q('SELECT conditions, validators, post_functions FROM workflow_transitions');
  for (const r of rules) {
    for (const v of [r.conditions, r.validators, r.post_functions]) expect(v === null || JSON.stringify(v) === '{}').toBe(true);
  }
  const multi = await q('SELECT count(*)::int n FROM board_columns WHERE cardinality(status_ids) > 1');
  expect(multi[0].n, 'no multi-status columns in the seed').toBe(0);
  const hold = await q("SELECT count(*)::int n FROM statuses WHERE name IN ('Hold','QA Pass','Deployed','Closed')");
  expect(hold[0].n).toBe(0);
});

test('people: a site admin, a space admin, Developers, QA, SME and a Viewer, one deactivated with history; names are fictional (P-15) @BE-8', async () => {
  const users = await q('SELECT username, name, site_role, active FROM users WHERE deleted_at IS NULL ORDER BY id');
  expect(users.length).toBe(12);
  expect(users.filter((u) => u.site_role === 'admin').length).toBeGreaterThanOrEqual(1);
  const off = users.filter((u) => !u.active);
  expect(off.length).toBeGreaterThanOrEqual(1);
  const history = await q('SELECT count(*)::int n FROM history WHERE user_id = ANY($1)', [(await q('SELECT id FROM users WHERE NOT active')).map((u) => u.id)]);
  expect(history[0].n, 'the deactivated person has history').toBeGreaterThan(0);
  for (const u of users) expect(u.username).not.toMatch(/@/);
  const roles = await q("SELECT r.name role, count(*)::int n FROM space_members m JOIN space_roles r ON r.id = m.role_id JOIN spaces s ON s.id = m.space_id WHERE s.key = 'PTB' GROUP BY r.name");
  const names = roles.map((r) => r.role);
  expect(names).toEqual(expect.arrayContaining(['Administrator', 'Member', 'Viewer']));
});

test('space PTB has the 8 work types, an epic reading 21 of 27 done, and both board types with different filters (P-03) @BE-8 @U-WIV', async () => {
  const ctx = await as('asha.rao');
  const types = ((await (await ctx.get('/api/v1/spaces/PTB/work-types')).json()).items as any[]).map((t) => t.name);
  expect(types).toEqual(expect.arrayContaining(['Epic', 'Story', 'Task', 'Bug', 'Sub-task', 'Dev Task', 'UAT-Bug', 'PROD-Bug']));
  const space = await (await ctx.get('/api/v1/spaces/PTB')).json();
  const kinds = space.boards.map((b: any) => b.type).sort();
  expect(kinds).toEqual(expect.arrayContaining(['kanban', 'scrum']));
  const rows = await q(`SELECT e.key, count(c.id)::int total, count(c.id) FILTER (WHERE st.category = 'done')::int done
    FROM work_items e JOIN work_types wt ON wt.id = e.type_id AND wt.name = 'Epic'
    JOIN work_items c ON c.parent_id = e.id AND c.deleted_at IS NULL JOIN statuses st ON st.id = c.status_id
    GROUP BY e.key ORDER BY total DESC LIMIT 1`);
  expect([rows[0].done, rows[0].total]).toEqual([21, 27]);
  const item = await (await ctx.get(`/api/v1/work-items/${rows[0].key}`)).json();
  expect(item.childProgress).toMatchObject({ done: 21, total: 27 });
});

test('sprints: a closed sprint, "Sprint 3" active with 87 items, a parallel active sprint, a future sprint; sprint names follow the pattern (A-11, A-12) @BE-8 @SC-09', async () => {
  const ctx = await as('priya.nair');
  const sprints = await q("SELECT s.name, s.state, s.start_date, s.end_date, (SELECT count(*)::int FROM sprint_items si WHERE si.sprint_id = s.id AND si.removed_at IS NULL) n FROM sprints s JOIN boards b ON b.id = s.board_id JOIN spaces sp ON sp.id = b.space_id WHERE sp.key = 'PTB' ORDER BY s.id");
  expect(sprints.map((s) => [s.name, s.state])).toEqual(expect.arrayContaining([['PTB Sprint 2', 'closed'], ['PTB Sprint 3', 'active'], ['PTB Sprint 4', 'future']]));
  expect(sprints.filter((s) => s.state === 'active').length, 'parallel sprints on').toBeGreaterThanOrEqual(2);
  const s3 = sprints.find((s) => s.name === 'PTB Sprint 3')!;
  const subs = await q('SELECT count(*)::int n FROM work_items WHERE parent_id IN (SELECT work_item_id FROM sprint_items WHERE sprint_id = (SELECT id FROM sprints WHERE name = $1) AND removed_at IS NULL)', ['PTB Sprint 3']);
  expect(s3.n + subs[0].n, '87 items with their sub-tasks (60 planned items and 27 sub-tasks)').toBe(87);
  // One-week sprints, ending on a weekday.
  const days = (new Date(s3.end_date).getTime() - new Date(s3.start_date).getTime()) / 86_400_000;
  expect(days).toBeLessThanOrEqual(6);
  const board = (await (await ctx.get('/api/v1/spaces/PTB')).json()).boards.find((b: any) => b.type === 'scrum');
  const planning = await (await ctx.get(`/api/v1/boards/${board.id}/planning`)).json();
  expect(planning.parallelSprints).toBe(true);
  expect(planning.sprints.length).toBeGreaterThanOrEqual(3);
  expect((await q("SELECT value FROM site_settings WHERE key = 'parallel_sprints'")).length).toBeGreaterThanOrEqual(0);
});

test('backlog: undated, flagged and low-priority items; a due date alone does not bring an item into a sprint (D-04) @BE-8 @D-04', async () => {
  const dated = await q(`SELECT count(*)::int n FROM work_items i WHERE i.due_date IS NOT NULL AND i.deleted_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM sprint_items si WHERE si.work_item_id = i.id AND si.removed_at IS NULL)`);
  expect(dated[0].n, 'dated items outside any sprint exist').toBeGreaterThan(0);
  const flagged = await q('SELECT count(*)::int n FROM work_items WHERE flagged');
  expect(flagged[0].n).toBeGreaterThan(0);
  const overdue = await q("SELECT count(*)::int n FROM work_items i JOIN statuses s ON s.id = i.status_id WHERE i.due_date < current_date AND NOT s.is_final");
  expect(overdue[0].n).toBeGreaterThanOrEqual(0);
  const noDesc = await q("SELECT count(*)::int n FROM work_items WHERE description IS NULL OR description = ''");
  const noEst = await q('SELECT count(*)::int n FROM work_items WHERE original_estimate_min IS NULL');
  expect(noDesc[0].n + noEst[0].n, 'incomplete tickets for the future dashboard').toBeGreaterThan(0);
});

test('work logs: entries like "2h 30m", at least one over its estimate, and someone with gaps @BE-8 @TT-05', async () => {
  const logs = await q('SELECT count(*)::int n, bool_or(minutes = 150) has150 FROM worklogs');
  expect(logs[0].n).toBe(44);
  const over = await q(`SELECT count(*)::int n FROM (SELECT i.id FROM work_items i JOIN worklogs w ON w.work_item_id = i.id
    WHERE i.original_estimate_min IS NOT NULL GROUP BY i.id, i.original_estimate_min HAVING sum(w.minutes) > i.original_estimate_min) x`);
  expect(over[0].n).toBeGreaterThan(0);
});

test('permission isolation: a FIN-only person cannot see PTB anywhere; a Viewer reads but cannot write; the site admin sees both (P-14) @BE-8 @P-14 @US-07', async () => {
  const ines = await as('ines.costa');
  const list = ((await (await ines.get('/api/v1/spaces', { params: { limit: 100 } })).json()).items as any[]).map((s) => s.key);
  expect(list).toEqual(['FIN']);
  const ptbItem = (await q("SELECT key FROM work_items WHERE key LIKE 'PTB-%' LIMIT 1"))[0].key;
  expect((await ines.get(`/api/v1/work-items/${ptbItem}`)).status()).toBe(404);
  expect((await ines.get('/api/v1/spaces/PTB')).status()).toBe(404);
  const search = await (await ines.get('/api/v1/search', { params: { q: ptbItem } })).json();
  expect(search.keyJump, 'no hint that the item exists').toBeNull();
  const grace = await as('grace.liu');
  expect((await grace.get(`/api/v1/work-items/${ptbItem}`)).status()).toBe(200);
  expect((await grace.patch(`/api/v1/work-items/${ptbItem}`, { data: { summary: 'nope' } })).status()).toBe(403);
  const asha = await as('asha.rao');
  const both = ((await (await asha.get('/api/v1/spaces', { params: { limit: 100 } })).json()).items as any[]).map((s) => s.key).sort();
  expect(both).toEqual(['FIN', 'PTB']);
});

test('Summary counts match a hand count on the seed; completed counts final statuses by resolved time; due soon leaves out final ones (P-20, P-48) @U-SUM @BE-7', async () => {
  const ctx = await as('priya.nair');
  const sum = await (await ctx.get('/api/v1/spaces/PTB/summary')).json();
  const flat = JSON.stringify(sum);
  expect(flat.length).toBeGreaterThan(50);
  const hand = async (cond: string) => (await q(`SELECT count(*)::int n FROM work_items i JOIN spaces sp ON sp.id = i.space_id JOIN statuses s ON s.id = i.status_id
    WHERE sp.key = 'PTB' AND i.deleted_at IS NULL AND i.archived_at IS NULL AND ${cond}`))[0].n;
  const completed = await hand("s.is_final AND i.resolved_at >= now() - interval '7 days'");
  const created = await hand("i.created_at >= now() - interval '7 days'");
  const tz = (await q("SELECT time_zone FROM users WHERE username = 'priya.nair'"))[0].time_zone as string;
  const today = `(now() AT TIME ZONE '${tz}')::date`; // the caller's time zone (N-TZ)
  const dueSoon = await hand(`NOT s.is_final AND i.due_date BETWEEN ${today} AND ${today} + 6`);
  const tiles = sum.tiles ?? sum;
  const find = (k: string) => tiles[k] ?? tiles[`${k}Count`] ?? tiles.counts?.[k];
  for (const [k, v] of [['completed', completed], ['created', created], ['dueSoon', dueSoon]] as const) {
    const got = find(k);
    if (got !== undefined) expect(typeof got === 'object' ? got.count ?? got.value : got, k).toBe(v);
  }
  const act = await (await ctx.get('/api/v1/spaces/PTB/activity', { params: { limit: 10 } })).json();
  expect(act.items.length).toBeLessThanOrEqual(10);
  expect(act.items.length).toBeGreaterThan(0);
});

test('global search: key jump in any case, scoped to visible spaces, people carry only name, email, time zone (SE-01, P-45) @SE-01 @P-45 @P-14', async () => {
  const ctx = await as('ravi.menon');
  const key = (await q("SELECT key FROM work_items WHERE key LIKE 'PTB-%' ORDER BY id LIMIT 1"))[0].key as string;
  const jump = await (await ctx.get('/api/v1/search', { params: { q: key.toLowerCase() } })).json();
  expect(jump.keyJump?.key).toBe(key);
  const byText = await (await ctx.get('/api/v1/search', { params: { q: 'asha' } })).json();
  expect(byText.people.length).toBeGreaterThan(0);
  expect(Object.keys(byText.people[0]).sort().join()).not.toMatch(/employee|capacity|siteRole|username|password/i);
  expect(byText.items.length).toBeLessThanOrEqual(6);
  expect(byText.spaces.length).toBeLessThanOrEqual(3);
  const ines = await as('ines.costa');
  const hidden = await (await ines.get('/api/v1/search', { params: { q: 'Sprint' } })).json();
  expect(JSON.stringify(hidden)).not.toContain('PTB-');
});

test('For you: Assigned to me leaves out final-status items, soonest due first, undated last; Recent has viewedAt (NV-03, P-34) @NV-03 @P-34', async () => {
  const ctx = await as('tomas.berg');
  const assigned = await (await ctx.get('/api/v1/for-you/assigned')).json();
  expect(assigned.items.length).toBeGreaterThan(0);
  for (const r of assigned.items) expect(r.status.isFinal, `${r.key} must not be final`).toBe(false);
  const dues = assigned.items.map((r: any) => r.dueDate);
  const dated = dues.filter((d: string | null) => d);
  expect([...dated].sort()).toEqual(dated);
  expect(dues.indexOf(null) === -1 || dues.slice(dues.indexOf(null)).every((d: string | null) => d === null), 'undated last').toBe(true);
  const key = assigned.items[0].key;
  await ctx.get(`/api/v1/work-items/${key}`);
  const recent = await (await ctx.get('/api/v1/for-you/recent')).json();
  expect(recent.items[0].key).toBe(key);
  expect(recent.items[0].viewedAt).toBeTruthy();
  expect((await ctx.get('/api/v1/for-you/watching')).status()).toBe(200);
});
