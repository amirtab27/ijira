import { login } from './lib.mjs';
const p = await login('priya.nair');
for (const q of ['scope=mine&sort=name', 'scope=shared&sort=recent', 'scope=mine&sort=recent&search=qa', 'scope=shared&sort=name&search=sprint', 'scope=mine&search=', 'scope=mine&sort=name&search=']) console.log(q, (await p.get('/dashboards?' + q)).status);
const bd = (await p.get('/boards/1/reports/burndown?sprintId=2')).body; console.log(bd.points.map((x) => `${x.date.slice(5)}:${x.scope}/${x.remaining}`).join(' '));
