import { login, q } from './lib.mjs';
const a = await login('priya.nair');
let pass = 0, fail = 0; const lines = [];
const eq = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++; lines.push(`${ok ? 'PASS' : 'FAIL'} ${name}: api=${JSON.stringify(got)} hand=${JSON.stringify(want)}`); };
const base = "w.space_id=(select id from spaces where key='PTB') and w.deleted_at is null and w.archived_at is null";
const n = async (sql, args) => Number((await q(sql, args))[0].n);
// H1 summary
const s = (await a.get('/boards/1/reports')).body;
eq('summary itemCount', s.itemCount, await n(`select count(*) n from work_items w where ${base}`));
eq('summary doneCount', s.doneCount, await n(`select count(*) n from work_items w join statuses st on st.id=w.status_id where ${base} and st.is_final`));
eq('summary openCount', s.openCount, await n(`select count(*) n from work_items w join statuses st on st.id=w.status_id where ${base} and not st.is_final`));
eq('summary completedSprintCount', s.completedSprintCount, await n(`select count(*) n from sprints where state='closed'`));
// H2 pie by status/priority/type/assignee
for (const [by, sql] of [['status', 'select st.name l, count(*) c from work_items w join statuses st on st.id=w.status_id'], ['priority', "select coalesce(p.name,'None') l, count(*) c from work_items w left join priorities p on p.id=w.priority_id"], ['workType', 'select t.name l, count(*) c from work_items w join work_types t on t.id=w.type_id'], ['assignee', "select coalesce(u.name,'Unassigned') l, count(*) c from work_items w left join users u on u.id=w.assignee_id"]]) {
  const r = (await a.get('/boards/1/reports/pie-chart?by=' + by)).body;
  const hand = await q(`${sql} where ${base} group by 1 order by 1`);
  const api = Object.fromEntries(r.segments.map((x) => [x.label, x.count]));
  eq(`pie by ${by} total`, r.total, hand.reduce((t, x) => t + Number(x.c), 0));
  eq(`pie by ${by} segments`, Object.fromEntries(Object.entries(api).sort()), Object.fromEntries(hand.map((x) => [x.l, Number(x.c)]).sort()));
  eq(`pie by ${by} keys length = count`, r.segments.every((x) => x.keys.length === x.count || x.truncated), true);
}
// open scope
{ const r = (await a.get('/boards/1/reports/pie-chart?by=status&scope=open')).body; eq('pie scope=open excludes Done', r.segments.some((x) => x.label === 'Done'), false); eq('pie scope=open total = open', r.total, s.openCount); }
// H3 velocity and sprint report, sprint 1 (closed)
{ const sp = (await q("select * from sprints where id=1"))[0];
  const mem = async (t) => q(`select w.key, w.original_estimate_min e, st.is_final f, w.resolved_at from sprint_items si join work_items w on w.id=si.work_item_id join statuses st on st.id=w.status_id where si.sprint_id=1 and si.added_at<=$1 and (si.removed_at is null or si.removed_at>$1)`, [t]);
  const memEnd = async (t) => q(`select w.key, w.original_estimate_min e, st.is_final f, w.resolved_at from sprint_items si join work_items w on w.id=si.work_item_id join statuses st on st.id=w.status_id where si.sprint_id=1 and si.added_at<=$1 and (si.removed_at is null or si.removed_at>=$1)`, [t]);
  const atStart = await mem(sp.started_at), atEnd = await memEnd(sp.completed_at);
  const committed = atStart.reduce((t, x) => t + (x.e ?? 0), 0);
  const doneEnd = atEnd.filter((x) => x.f && x.resolved_at && new Date(x.resolved_at) <= new Date(sp.completed_at));
  const completed = doneEnd.reduce((t, x) => t + (x.e ?? 0), 0);
  const v = (await a.get('/boards/1/reports/velocity')).body.sprints[0];
  eq('velocity committed (minutes)', v.committed, committed); eq('velocity completed (minutes)', v.completed, completed);
  eq('velocity completedKeys', [...v.completedKeys].sort(), doneEnd.map((x) => x.key).sort());
  const r = (await a.get('/boards/1/reports/sprint-report?sprintId=1')).body;
  eq('sprint report committed count/est', [r.committed.count, r.committed.estimate], [atStart.length, committed]);
  eq('sprint report completed count/est', [r.completed.count, r.completed.estimate], [doneEnd.length, completed]);
  eq('sprint report notCompleted count', r.notCompleted.count, atEnd.length - doneEnd.length);
  eq('sprint report added/removed', [r.added.count, r.removed.count], [0, 0]);
  const cs = (await a.get('/boards/1/reports/completed-sprints')).body.items;
  eq('completed-sprints list', cs.map((x) => [x.name, x.committedCount, x.completedCount, x.notCompletedCount]), [['PTB Sprint 2', atStart.length, doneEnd.length, atEnd.length - doneEnd.length]]);
}
// H5 burndown sprint 2 (Sprint 3): per day
{ const sp = (await q("select * from sprints where id=2"))[0]; const bd = (await a.get('/boards/1/reports/burndown?sprintId=2')).body;
  const tz = 'Asia/Kolkata';
  const rem = async (day) => { const t = (await q(`select (($1::date + 1)::timestamp at time zone $2) - interval '1 millisecond' t`, [day, tz]))[0].t; const T = new Date(t) > new Date() ? new Date() : t;
    const r = await q(`select w.key, w.original_estimate_min e,
        coalesce((select st.is_final from history h join statuses st on st.id = any(h.new_refs) where h.work_item_id=w.id and h.field='status' and h.changed_at<=$1 order by h.changed_at desc, h.id desc limit 1), false) done
        from work_items w where w.created_at<=$1 and w.deleted_at is null and w.id in (select si.work_item_id from sprint_items si where si.sprint_id=2 and si.added_at<=$1 and (si.removed_at is null or si.removed_at>$1) union select c.id from work_items c join sprint_items si on si.work_item_id=c.parent_id where si.sprint_id=2 and si.added_at<=$1 and (si.removed_at is null or si.removed_at>$1) and c.created_at<=$1)`, [T]);
    return { scope: r.reduce((t, x) => t + (x.e ?? 0), 0), remaining: r.filter((x) => !x.done).reduce((t, x) => t + (x.e ?? 0), 0), done: r.filter((x) => x.done).reduce((t, x) => t + (x.e ?? 0), 0) }; };
  eq('burndown committed', bd.committed, (await q(`select coalesce(sum(w.original_estimate_min),0) n from work_items w where w.id in (select si.work_item_id from sprint_items si where si.sprint_id=2 and si.added_at<=$1 and (si.removed_at is null or si.removed_at>$1) union select c.id from work_items c join sprint_items si on si.work_item_id=c.parent_id where si.sprint_id=2 and si.added_at<=$1 and (si.removed_at is null or si.removed_at>$1))`, [sp.started_at]))[0].n * 1);
  for (const p of bd.points.filter((p) => p.actual)) { const h = await rem(p.date); eq(`burndown ${p.date} scope/remaining`, [p.scope, p.remaining], [h.scope, h.remaining]); }
  console.log('burndown points', bd.points.map((p) => `${p.date}${p.working ? '' : '(off)'} ideal=${p.ideal} actual=${p.actual} rem=${p.remaining}`).join(' | '));
  console.log('burndown meta', JSON.stringify({ unit: bd.meta.unit, warnings: bd.meta.warnings, tz: bd.meta.timeZone }));
}
console.log(lines.join('\n')); console.log(`PASS ${pass} FAIL ${fail}`); process.exit(0);
