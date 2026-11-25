import { login } from './lib.mjs';
let pass = 0, fail = 0; const eq = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: got=${JSON.stringify(got).slice(0, 160)} want=${JSON.stringify(want)}`); };
const U = {}; for (const u of ['priya.nair', 'ravi.menon', 'grace.liu', 'ines.costa', 'asha.rao', 'tomas.berg']) U[u] = await login(u);
const ids = async (u, qs = '') => ((await U[u].get('/dashboards' + qs)).body.items ?? []).map((d) => d.name);
const seen = async (u) => [...new Set([...(await ids(u, '?scope=mine')), ...(await ids(u, '?scope=shared'))])];
// who sees which (list)
eq('priya list', (await ids('priya.nair')).sort(), ['Quality watch', 'Sprint overview']);
eq('ravi list (own + shared via space PTB; not QA team)', (await seen('ravi.menon')).sort(), ['My day', 'Sprint overview']);
eq('tomas list (QA team group + space PTB)', (await seen('tomas.berg')).sort(), ['Quality watch', 'Sprint overview']);
eq('grace viewer list (space PTB share)', (await seen('grace.liu')).sort(), ['Sprint overview']);
eq('ines (FIN only) list: nothing of PTB', await seen('ines.costa'), []);
eq('asha site admin sees only own (P-81)', await seen('asha.rao'), ['Everything at a glance']);
// GET by id
const st = async (u, path) => (await U[u].get(path)).status;
eq('ines GET Sprint overview -> 404', await st('ines.costa', '/dashboards/1'), 404);
eq('ines GET Quality watch -> 404', await st('ines.costa', '/dashboards/2'), 404);
eq('asha (site admin, in PTB space) GET space-shared Sprint overview -> 200 (shared to her space)', await st('asha.rao', '/dashboards/1'), 200);
eq('asha site admin GET Quality watch (group share, she is not in it) -> 404 (P-81)', await st('asha.rao', '/dashboards/2'), 404);
eq('ravi GET Quality watch (not in QA team) -> 404', await st('ravi.menon', '/dashboards/2'), 404);
eq('ravi GET Sprint overview -> 200', await st('ravi.menon', '/dashboards/1'), 200);
eq('nonexistent id -> 404', await st('priya.nair', '/dashboards/9999'), 404);
// canEdit false for viewers
eq('ravi canEdit on shared dashboard = false', (await U['ravi.menon'].get('/dashboards/1')).body.canEdit, false);
eq('owner canEdit = true', (await U['priya.nair'].get('/dashboards/1')).body.canEdit, true);
// view-only: viewer cannot change
const bad = async (name, r, codes) => eq(name, codes.includes(r.status), true);
const rv = U['ravi.menon'];
{ const r = await rv.patch('/dashboards/1', { name: 'Hacked' }); eq('viewer PATCH shared -> 403 (or 404)', [403, 404].includes(r.status), true); console.log('  status', r.status); }
{ const r = await rv.post('/dashboards/1/gadgets', { type: 'assigned_to_me' }); eq('viewer add gadget -> 403', [403, 404].includes(r.status), true); console.log('  status', r.status); }
{ const r = await rv.del('/dashboards/1'); eq('viewer delete -> 403', [403, 404].includes(r.status), true); console.log('  status', r.status); }
{ const r = await rv.put('/dashboards/1/sharing', { level: 'private' }); console.log('  sharing PUT status', r.status); eq('viewer change sharing -> 403', [403, 404, 405].includes(r.status), true); }
{ const r = await rv.put('/dashboards/1/default', { isDefault: true }); console.log('  default PUT status', r.status); eq('viewer set default on others -> 403', [403, 404].includes(r.status), true); }
{ const r = await rv.put('/dashboards/1/layout', { gadgets: [] }); console.log('  layout PUT status', r.status); eq('viewer layout -> 403', [403, 404, 400].includes(r.status), true); }
eq('after attempts, dashboard 1 unchanged', (await U['priya.nair'].get('/dashboards/1')).body.name, 'Sprint overview');
// gadget data for viewer
{ const d = (await rv.get('/dashboards/1')).body; const res = []; for (const g of d.gadgets) { const r = await rv.get(`/dashboards/1/gadgets/${g.id}/data`); res.push([g.type, r.status]); } console.log('  ravi gadget data statuses', JSON.stringify(res)); eq('ravi gadget data all 200', res.every((x) => x[1] === 200), true); }
{ const d = (await U['grace.liu'].get('/dashboards/1')).body; const res = []; for (const g of d.gadgets) { const r = await U['grace.liu'].get(`/dashboards/1/gadgets/${g.id}/data`); res.push([g.type, r.status]); } console.log('  grace gadget data statuses', JSON.stringify(res)); eq('grace (viewer) gadget data all 200', res.every((x) => x[1] === 200), true); }
{ const r = await U['ines.costa'].get('/dashboards/1/gadgets/1/data'); eq('ines gadget data of hidden dashboard -> 404', r.status, 404); }
// copy
let copyId;
{ const r = await rv.post('/dashboards/1/copy', {}); console.log('  copy', r.status, JSON.stringify(r.body).slice(0, 300)); eq('viewer Copy dashboard -> 201/200', [200, 201].includes(r.status), true); copyId = r.body?.id; eq('copy is private, not default, owned by ravi, editable', [r.body?.sharing?.level, r.body?.isDefault, r.body?.owner?.username, r.body?.canEdit], ['private', false, 'ravi.menon', true]); eq('copy has same gadget count', r.body?.gadgets?.length ?? r.body?.gadgetCount, 5); }
{ const r = await U['ines.costa'].post('/dashboards/1/copy', {}); eq('ines copy hidden dashboard -> 404', r.status, 404); }
{ const r = await U['ines.costa'].get('/dashboards/' + copyId); eq('copy not visible to others (ines) -> 404', r.status, 404); const r2 = await U['priya.nair'].get('/dashboards/' + copyId); eq('copy not visible to original owner -> 404', r2.status, 404); }
// CRUD rules as ravi
{ const c = await rv.post('/dashboards', { name: 'qa6 one' }); eq('create dashboard', c.status, 201); eq('first/new dashboard not default', c.body?.isDefault, false);
  const dup = await rv.post('/dashboards', { name: 'QA6 ONE' }); eq('duplicate name (case-insensitive) -> 409', dup.status, 409);
  const empty = await rv.post('/dashboards', { name: '' }); eq('empty name -> 400', empty.status, 400);
  const long = await rv.post('/dashboards', { name: 'x'.repeat(81) }); eq('81-char name -> 400', long.status, 400);
  const ok80 = await rv.post('/dashboards', { name: 'y'.repeat(80) }); eq('80-char name ok', ok80.status, 201);
  const id = c.body.id;
  const def = await rv.put(`/dashboards/${id}/default`, { isDefault: true }); eq('set default own', def.status, 200);
  const list = (await rv.get('/dashboards')).body.items; eq('only one default after change (the new one)', list.filter((d) => d.isDefault).map((d) => d.name), ['qa6 one']);
  // gadgets
  let g; for (let i = 0; i < 20; i++) { g = await rv.post(`/dashboards/${id}/gadgets`, { type: 'assigned_to_me' }); if (g.status !== 201) break; }
  eq('20 gadgets accepted', (await rv.get('/dashboards/' + id)).body.gadgets.length, 20);
  const g21 = await rv.post(`/dashboards/${id}/gadgets`, { type: 'assigned_to_me' }); eq('21st gadget -> 409 TOO_MANY_GADGETS', [g21.status, g21.body?.code], [409, 'TOO_MANY_GADGETS']);
  const bt = await rv.post(`/dashboards/${id}/gadgets`, { type: 'nope' }); eq('unknown gadget type -> 400', bt.status, 400);
  const bs = await rv.post(`/dashboards/${id}/gadgets`, { type: 'created_vs_resolved', settings: { source: { type: 'board', id: 999 } } }); console.log('  bad board settings', bs.status, JSON.stringify(bs.body).slice(0, 160));
  // sharing: two targets at once
  const sh = await rv.put(`/dashboards/${id}/sharing`, { level: 'space', spaceKey: 'PTB', groupId: 1 }); console.log('  share two targets', sh.status, JSON.stringify(sh.body).slice(0, 140));
  const sh2 = await rv.put(`/dashboards/${id}/sharing`, { level: 'space', spaceKey: 'FIN' }); console.log('  share to FIN (ravi not member)', sh2.status, JSON.stringify(sh2.body).slice(0, 140)); eq('share to a space you are not in -> refused', [400, 403, 404, 422].includes(sh2.status), true);
  const sh3 = await rv.put(`/dashboards/${id}/sharing`, { level: 'group', groupId: 1 }); eq('share to group QA team', sh3.status, 200);
  eq('tomas (QA team) now sees it', (await seen('tomas.berg')).includes('qa6 one'), true); eq('grace (not in group) does not', (await seen('grace.liu')).includes('qa6 one'), false);
  const sh4 = await rv.put(`/dashboards/${id}/sharing`, { level: 'everyone' }); console.log('  share everyone', sh4.status); eq('no Everyone level (P-81) -> 400', sh4.status, 400);
  // delete group -> private (P-58 style)
  const dg = await U['asha.rao'].del('/groups/1'); console.log('  delete group 1 (asha)', dg.status);
  const after = (await rv.get('/dashboards/' + id)).body; eq('after group deleted the dashboard is private', after.sharing?.level, 'private'); eq('tomas no longer sees it', (await seen('tomas.berg')).includes('qa6 one'), false);
  eq('delete own dashboard', (await rv.del('/dashboards/' + id)).status, 204); }
// default shown for For you: GET /me default? 
{ const r = await rv.get('/dashboards?scope=mine'); console.log('  ravi mine', (r.body.items ?? []).map((d) => `${d.name}${d.isDefault ? '*' : ''}`).join(', ')); }
console.log(`PASS ${pass} FAIL ${fail}`); process.exit(0);
