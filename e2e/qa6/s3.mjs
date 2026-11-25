import { login, q } from './lib.mjs';
const asha = await login('asha.rao'), priya = await login('priya.nair'), ines = await login('ines.costa'), tomas = await login('tomas.berg');
const g = await q("select id,name from user_groups"); console.log(JSON.stringify(g));
const ines_id = (await q("select id from users where username='ines.costa'"))[0].id;
const add = await asha.post('/groups/2/members', { userIds: [ines_id] }); console.log('add ines to Developers', add.status, JSON.stringify(add.body).slice(0, 100));
// priya dashboard with PTB gadgets (id 5 from earlier UI run: pie, activity, cvr) shared with Developers
const sh = await priya.put('/dashboards/5/sharing', { level: 'group', groupId: 2 }); console.log('share dash5 -> Developers', sh.status);
const list = await ines.get('/dashboards?scope=shared'); console.log('ines shared list', list.status, (list.body.items ?? []).map((d) => d.name));
const d = await ines.get('/dashboards/5'); console.log('ines GET dash5', d.status, 'gadgets', (d.body.gadgets ?? []).map((x) => `${x.type}:${x.configured}`));
for (const x of d.body.gadgets ?? []) { const r = await ines.get(`/dashboards/5/gadgets/${x.id}/data`); console.log(' ines data', x.type, r.status, JSON.stringify(r.body).slice(0, 260)); }
// tomas: Quality watch gadgets (filter 3 etc.)
for (const x of (await tomas.get('/dashboards/2')).body.gadgets) { const r = await tomas.get(`/dashboards/2/gadgets/${x.id}/data`); console.log(' tomas data', x.type, r.status, JSON.stringify(r.body).slice(0, 160)); }
