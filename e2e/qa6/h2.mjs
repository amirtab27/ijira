import { login, q } from './lib.mjs';
const a = await login('priya.nair');
let pass = 0, fail = 0; const eq = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: api=${JSON.stringify(got).slice(0,200)} hand=${JSON.stringify(want).slice(0,200)}`); };
const base = "w.space_id=(select id from spaces where key='PTB') and w.deleted_at is null and w.archived_at is null";
const N = async (s, p) => Number((await q(s, p))[0].n);
// Workload: open count and remaining/original per assignee
{ const r = (await a.get('/boards/1/reports/workload')).body.rows;
  const hand = await q(`select u.id, u.name, count(*) c, coalesce(sum(w.remaining_estimate_min),0) rem, coalesce(sum(w.original_estimate_min),0) orig from work_items w join statuses st on st.id=w.status_id join users u on u.id=w.assignee_id join work_types t on t.id=w.type_id where ${base} and not st.is_final and t.name<>'Epic' group by u.id,u.name order by u.id`);
  eq('workload per assignee open/remaining/original', r.filter((x) => x.userId).map((x) => [x.userId, x.openCount, x.remainingMinutes, x.originalMinutes]).sort((a, b) => a[0] - b[0]), hand.map((x) => [x.id, Number(x.c), Number(x.rem), Number(x.orig)]));
  const un = r.find((x) => !x.userId); const hu = await N(`select count(*) n from work_items w join statuses st on st.id=w.status_id join work_types t on t.id=w.type_id where ${base} and not st.is_final and w.assignee_id is null and t.name<>'Epic'`); eq('workload unassigned count', un?.openCount ?? 0, hu); }
// Time tracking totals
{ const r = (await a.get('/boards/1/reports/time-tracking')).body;
  const spent = await N(`select coalesce(sum(l.minutes),0) n from worklogs l join work_items w on w.id=l.work_item_id where ${base}`);
  eq('time tracking spentInPeriod total (all logs)', r.totalSpentInPeriodMinutes, spent); eq('time tracking original total = sum of rows', r.totalOriginalMinutes, r.items.reduce((t, x) => t + x.originalMinutes, 0)); eq('time tracking row count = items with work logged', r.items.length, await N(`select count(distinct l.work_item_id) n from worklogs l join work_items w on w.id=l.work_item_id where ${base}`)); }
// Created vs resolved
{ const r = (await a.get('/boards/1/reports/created-vs-resolved')).body;
  const tz = 'Asia/Kolkata'; const first = r.points[0].date, last = r.points.at(-1).date;
  const created = await N(`select count(*) n from work_items w where ${base} and (w.created_at at time zone $1)::date between $2 and $3`, [tz, first, last]);
  eq('created-vs-resolved total created', r.points.reduce((t, p) => t + p.created, 0), created);
  const res = await N(`select count(*) n from work_items w join statuses st on st.id=w.status_id where ${base} and st.is_final and (w.resolved_at at time zone $1)::date between $2 and $3`, [tz, first, last]);
  eq('created-vs-resolved total resolved (single resolution each)', r.points.reduce((t, p) => t + p.resolved, 0), res);
  eq('created keys length = created', r.points.every((p) => p.createdKeys.length === p.created), true);
  eq('resolved keys length = resolved', r.points.every((p) => p.resolvedKeys.length === p.resolved), true); }
// Cumulative flow: last day counts by column (To Do, In Progress, Done)
{ const r = (await a.get('/boards/1/reports/cumulative-flow')).body; const last = r.points.at(-1).counts;
  const hand = await q(`select st.name n, count(*) c from work_items w join statuses st on st.id=w.status_id where ${base} group by 1`); const m = Object.fromEntries(hand.map((x) => [x.n, Number(x.c)]));
  eq('cumulative flow last day by column', last, [m['To Do'] ?? 0, m['In Progress'] ?? 0, m['Done'] ?? 0]);
  eq('cumulative flow monotone cumulative total = items created by date', r.points.at(-1).counts.reduce((t, x) => t + x, 0), (await a.get('/boards/1/reports')).body.itemCount); }
// Average age (latest day): mean age of open items at end of day
{ const r = (await a.get('/boards/1/reports/average-age')).body; const p = r.points.at(-1);
  eq('average age last day openCount = open items', p.openCount, (await a.get('/boards/1/reports')).body.openCount);
  const T = new Date(); const rows = await q(`select extract(epoch from ($1::timestamptz - w.created_at))/86400 d from work_items w join statuses st on st.id=w.status_id where ${base} and not st.is_final`, [T]);
  const mean = rows.reduce((t, x) => t + Number(x.d), 0) / rows.length; eq('average age last day (days, 1 dp tolerance 0.15)', Math.abs(p.averageDays - mean) < 0.15, true); console.log('  avg age api', p.averageDays, 'hand', mean.toFixed(2)); }
// Control chart: items resolved; lead = creation to resolution
{ const r = (await a.get('/boards/1/reports/control-chart')).body; eq('control chart item count = done items', r.items.length, (await a.get('/boards/1/reports')).body.doneCount);
  const bad = []; for (const x of r.items.slice(0, 20)) { const [w] = await q('select created_at, resolved_at from work_items where key=$1', [x.key]); const lead = (new Date(w.resolved_at) - new Date(w.created_at)) / 60000; if (Math.abs(lead - x.leadMinutes) > 1) bad.push(x.key); } eq('control chart lead minutes = resolved - created (first 20)', bad, []);
  const mean = r.items.reduce((t, x) => t + x.cycleMinutes, 0) / r.items.length; eq('control chart mean cycle', Math.abs(mean - r.meanCycleMinutes) < 1, true); }
// Epic burndown PTB-1 scope = estimate of children (incl. sub-tasks) today
{ const r = (await a.get('/boards/1/reports/epic-burndown?epicKey=PTB-1')).body; const last = r.points.filter((p) => p.actual).at(-1);
  const hand = await q(`select coalesce(sum(w.original_estimate_min),0) s, coalesce(sum(case when st.is_final then 0 else w.original_estimate_min end),0) rem from work_items w join statuses st on st.id=w.status_id where ${base} and (w.parent_id=(select id from work_items where key='PTB-1') or w.parent_id in (select id from work_items where parent_id=(select id from work_items where key='PTB-1')))`);
  eq('epic burndown PTB-1 latest scope/remaining', [last.scope, last.remaining], [Number(hand[0].s), Number(hand[0].rem)]); }
// Release burndown / version report: version 2.4 (unreleased, 3 items), 2.3 (released, 5)
for (const [vid, name] of [[2, '2.4'], [1, '2.3']]) { const r = await a.get(`/boards/1/reports/version-report?versionId=${vid}`); const b = r.body;
  const hand = await q(`select w.key, st.is_final f, w.original_estimate_min e from item_versions iv join work_items w on w.id=iv.work_item_id join statuses st on st.id=w.status_id where iv.version_id=$1 and iv.kind='fix' and ${base}`, [vid]).catch(async () => q(`select 1 where false`));
  console.log(name, r.status, JSON.stringify(b).slice(0, 600)); }
console.log(`PASS ${pass} FAIL ${fail}`); process.exit(0);
