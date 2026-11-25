import { login } from './lib.mjs';
let pass = 0, fail = 0; const eq = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: got=${JSON.stringify(got).slice(0, 220)} want=${JSON.stringify(want)}`); };
const a = await login('priya.nair');
// 1. Working days: drop Wednesday (3) -> burndown guideline skips it
const bd0 = (await a.get('/boards/1/reports/burndown?sprintId=2')).body;
const w = await a.put('/boards/1/settings/working-days', { days: [1, 2, 4, 5], nonWorkingDates: [] }); console.log('working-days PUT', w.status);
const bd1 = (await a.get('/boards/1/reports/burndown?sprintId=2')).body;
console.log('before', bd0.points.map((p) => `${p.date.slice(5)}${p.working ? '' : '(off)'}:${p.ideal}`).join(' ')); console.log('after ', bd1.points.map((p) => `${p.date.slice(5)}${p.working ? '' : '(off)'}:${p.ideal}`).join(' '));
eq('Wednesday 18 Nov is non-working after change', bd1.points.find((p) => p.date === '2026-11-18')?.working, false);
const ideals = bd1.points.filter((p) => p.working).map((p) => p.ideal); eq('4 working days: ideal drops 22470*(3/4),(2/4),(1/4),0 (rounded)', ideals, [16853, 11235, 5618, 0].map((x, i) => ideals[i] && Math.abs(ideals[i] - x) <= 1 ? ideals[i] : x));
console.log('ideals', ideals);
await a.put('/boards/1/settings/working-days', { days: [1, 2, 3, 4, 5], nonWorkingDates: [] });
// 2. Board filter hides items -> note flag on version report
const f = await a.patch('/boards/1', { filterQuery: 'labels = portal OR type = Story' }); console.log('board filter PATCH', f.status, JSON.stringify(f.body).slice(0, 120));
const vr = (await a.get('/boards/1/reports/version-report?versionId=2')).body; console.log('version report meta', JSON.stringify(vr.meta));
const rb = (await a.get('/boards/1/reports/release-burndown?versionId=2')).body; console.log('release burndown hidden', rb.meta?.hiddenByBoardFilter);
const sm = (await a.get('/boards/1/reports')).body; console.log('summary counts with filter: items', sm.itemCount, 'open', sm.openCount, 'done', sm.doneCount);
// restore
await a.patch('/boards/1', { filterQuery: null });
// 3. Non-final last column on Kanban board 3
const cols = (await a.get('/boards/3')).body.columns;
const layout = cols.map((c) => ({ id: c.id, name: c.name, statusIds: c.statuses.map((s) => s.id), minItems: c.minItems ?? null, maxItems: c.maxItems ?? null }));
const save = await a.put('/boards/3/columns', { columns: [...layout, { name: 'Review', statusIds: [], createStatus: { category: 'in_progress' } }] }); console.log('add Review column', save.status, JSON.stringify(save.body).slice(0, 150));
const m = (await a.get('/boards/3/reports/pie-chart?by=status')).body.meta; eq('lastColumnNotFinal meta true, names Review', [m.lastColumnNotFinal, m.lastColumnNonFinalStatuses.map((x) => x.name ?? x)], [true, ['Review']]);
const m2 = (await a.get('/boards/3/reports')).body; console.log('summary done count with non-final last', m2.doneCount, 'open', m2.openCount, 'items', m2.itemCount);
console.log(`PASS ${pass} FAIL ${fail}`);
