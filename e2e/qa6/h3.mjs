import { login } from './lib.mjs';
let pass = 0, fail = 0; const eq = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: got=${JSON.stringify(got).slice(0, 150)} want=${JSON.stringify(want)}`); };
const U = {}; for (const u of ['priya.nair', 'ravi.menon', 'grace.liu', 'ines.costa', 'asha.rao']) U[u] = await login(u);
const paths = ['', '/completed-sprints', '/velocity', '/cumulative-flow', '/control-chart', '/created-vs-resolved', '/average-age', '/time-tracking', '/workload', '/pie-chart?by=status', '/burndown?sprintId=2', '/burnup?sprintId=2', '/sprint-report?sprintId=2', '/epic-burndown?epicKey=PTB-1', '/version-report?versionId=2', '/release-burndown?versionId=2'];
for (const p of paths) { const r = await U['ines.costa'].get('/boards/1/reports' + p); eq(`ines (FIN only) ${p || '/'} -> 404`, r.status, 404); }
for (const p of paths) { const r = await U['grace.liu'].get('/boards/1/reports' + p); eq(`grace viewer ${p || '/'} -> 200`, r.status, 200); }
for (const u of ['ravi.menon', 'asha.rao']) eq(`${u} summary 200`, (await U[u].get('/boards/1/reports')).status, 200);
// permission filtering: items the viewer cannot see are left out. Make ravi lose browse? Compare ines on FIN board: she sees FIN counts only.
const fin = await U['ines.costa'].get('/spaces/FIN/boards'); console.log('FIN boards', fin.status);
// unauthenticated
const r0 = await fetch('http://127.0.0.1:4130/api/v1/boards/1/reports'); eq('anonymous -> 401', r0.status, 401);
// scrum report on kanban with valid ids -> 409
eq('kanban velocity 409', (await U['priya.nair'].get('/boards/3/reports/velocity')).status, 409);
eq('kanban burndown valid sprint -> 409 (type check before sprint lookup)', (await U['priya.nair'].get('/boards/3/reports/burndown?sprintId=2')).status, 409);
eq('sprint of other board id unknown -> 404', (await U['priya.nair'].get('/boards/1/reports/burndown?sprintId=9999')).status, 404);
eq('bad epicKey format -> 400', (await U['priya.nair'].get('/boards/1/reports/epic-burndown?epicKey=bad')).status, 400);
console.log(`PASS ${pass} FAIL ${fail}`);
