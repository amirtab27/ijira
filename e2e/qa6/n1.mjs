import { login } from './lib.mjs';
let pass = 0, fail = 0; const eq = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: got=${JSON.stringify(got).slice(0, 200)} want=${JSON.stringify(want)}`); };
const p = await login('priya.nair'), r = await login('ravi.menon'), g = await login('grace.liu');
for (const [u, c] of [['priya', p], ['ravi', r], ['grace', g]]) for (const scope of ['mine', 'shared']) for (const sort of ['name', 'recent']) { const x = await c.get(`/dashboards?scope=${scope}&sort=${sort}&search=`); eq(`${u} list scope=${scope} sort=${sort}`, x.status, 200); }
eq('search param works', (await p.get('/dashboards?scope=mine&search=quality')).body.items.map((d) => d.name), ['Quality watch']);
eq('shared&sort=recent for ravi lists the shared dashboard', (await r.get('/dashboards?scope=shared&sort=recent')).body.items.map((d) => d.name), ['Sprint overview']);
// CFD drill
for (const board of [1, 3]) {
  const cfd = (await p.get(`/boards/${board}/reports/cumulative-flow`)).body; const cols = cfd.columns;
  const last = cfd.points.at(-1), mid = cfd.points[Math.floor(cfd.points.length / 2)];
  for (const pt of [last, mid]) for (let i = 0; i < cols.length; i++) {
    const x = await p.get(`/boards/${board}/reports/cumulative-flow/items?date=${pt.date}&columnId=${cols[i].id}`);
    eq(`board ${board} CFD drill ${pt.date} col ${cols[i].name}: 200, count = band, keys length = count`, [x.status, x.body?.count, x.body?.keys?.length], [200, pt.counts[i], pt.counts[i]]);
  }
}
const bad = await p.get('/boards/1/reports/cumulative-flow/items?date=2026-11-19&columnId=9999'); eq('unknown column -> 404 or 400', [400, 404].includes(bad.status), true); console.log('  status', bad.status);
eq('no date -> 400', (await p.get('/boards/1/reports/cumulative-flow/items?columnId=1')).status, 400);
eq('ines cannot drill PTB board', (await (await login('ines.costa')).get('/boards/1/reports/cumulative-flow/items?date=2026-11-19&columnId=1')).status, 404);
// natural pie order
const seg = async (by) => (await p.get(`/boards/1/reports/pie-chart?by=${by}`)).body.segments.map((s) => s.label);
eq('pie status in column order', await seg('status'), ['To Do', 'In Progress', 'Done']);
eq('pie priority in configured order', await seg('priority'), ['Highest', 'High', 'Medium', 'Low', 'Lowest']);
console.log('  workType', await seg('workType')); console.log('  assignee', await seg('assignee')); console.log('  resolution', await seg('resolution')); console.log('  statusCategory', await seg('statusCategory'));
console.log(`PASS ${pass} FAIL ${fail}`);
