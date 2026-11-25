import pg from '/Users/amirtab/Amirta/iJira/node_modules/pg/lib/index.js';
export const API = 'http://127.0.0.1:4130/api/v1';
export async function login(u, pw = 'ijira-demo-pass1') {
  const r = await fetch(API + '/auth/sign-in', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: u, password: pw }) });
  const c = (r.headers.getSetCookie?.() ?? []).map((x) => x.split(';')[0]).join('; ');
  if (!r.ok) throw new Error('login ' + u + ' ' + r.status + ' ' + (await r.text()));
  const call = async (method, path, body) => { const x = await fetch(API + path, { method, headers: { cookie: c, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); let j = null; try { j = await x.json(); } catch {} return { status: x.status, body: j }; };
  return { get: (p) => call('GET', p), post: (p, b) => call('POST', p, b), put: (p, b) => call('PUT', p, b), patch: (p, b) => call('PATCH', p, b), del: (p) => call('DELETE', p) };
}
export const db = new pg.Pool({ connectionString: 'postgres://ijira:ijira@127.0.0.1:5433/ijira_qa6_test' });
export const q = async (s, a = []) => (await db.query(s, a)).rows;
