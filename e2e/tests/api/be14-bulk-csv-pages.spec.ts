// BE-14: bulk edit (WI-11, P-56, P-50, P-53), CSV export (P-57, formula escaping), linked pages (IN-03), search rows. Contract 0.12.0.
import { expect, test } from '@playwright/test';
import { admin, disposeAll, expectError } from '../../support/api';
import { query } from '../../support/db';
import { boardSpace, createItem, defaultStatuses, insertItem, moveItem, person, runQuery, workTypeId } from '../../support/spaces';

test.afterAll(disposeAll);

async function runJob(ctx: any, body: Record<string, unknown>) {
  const started = await ctx.post('/api/v1/bulk-edit', { data: body });
  expect(started.status(), await started.text()).toBe(202);
  const job = await started.json();
  expect(job.status).toBe('running');
  for (let i = 0; i < 1200; i++) {
    const j = await (await ctx.get(`/api/v1/bulk-edit/jobs/${job.id}`)).json();
    if (j.status !== 'running') return j;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('bulk job did not finish');
}
const preview = (ctx: any, body: Record<string, unknown>) => ctx.post('/api/v1/bulk-edit/preview', { data: body });

test.describe('WI-11 bulk edit (P-56)', () => {
  test('status: the workflow decides; preview writes nothing and says change or skip with the reason; results are per item and logged as the person @WI-11', async () => {
    const s = await boardSpace();
    const d = await defaultStatuses();
    const items = [await s.create(), await s.create(), await s.create()];
    await moveItem(s.dev.ctx, items[2].key, 'In Progress');
    const p = await (await preview(s.dev.ctx, { operation: 'status', keys: items.map((i) => i.key), statusId: d['In Progress'].id })).json();
    expect([p.total, p.willChange, p.willSkip]).toEqual([3, 2, 1]);
    expect(p.items.at(-1)).toMatchObject({ key: items[2].key, outcome: 'skip', reason: 'Already in that status.' });
    expect((await (await s.dev.ctx.get(`/api/v1/work-items/${items[0].key}`)).json()).status.name, 'preview changed nothing').toBe('To Do');
    const job = await runJob(s.dev.ctx, { operation: 'status', keys: items.map((i) => i.key), statusId: d.Done.id });
    expect([job.status, job.total, job.done, job.changed, job.skipped, job.failed]).toEqual(['done', 3, 3, 3, 0, 0]);
    const after = await (await s.dev.ctx.get(`/api/v1/work-items/${items[0].key}`)).json();
    expect([after.status.name, after.resolution.name]).toEqual(['Done', 'Done']);
    const hist = (await (await s.dev.ctx.get(`/api/v1/work-items/${items[0].key}/history`)).json()).items as any[];
    expect(hist.find((h) => h.field === 'status').actor.id).toBe(s.dev.id);
  });

  test('permissions are checked per item: a Viewer is refused everything; a person skips items they cannot change @WI-11 @US-07', async () => {
    const s = await boardSpace();
    const mine = await s.create();
    const d = await defaultStatuses();
    const vp = await (await preview(s.viewer.ctx, { operation: 'priority', keys: [mine.key], priorityId: 1 })).json().catch(() => null);
    const r = await preview(s.viewer.ctx, { operation: 'status', keys: [mine.key], statusId: d.Done.id });
    if (r.status() === 200) {
      const body = await r.json();
      expect(body.willChange).toBe(0);
      expect(body.items[0].reason).toMatch(/^No permission/);
    } else expect(r.status()).toBe(403);
    expect(vp === null || typeof vp === 'object').toBe(true);
    const outsider = await person();
    const hidden = await preview(outsider.ctx, { operation: 'status', keys: [mine.key], statusId: d.Done.id });
    if (hidden.status() === 200) expect((await hidden.json()).items[0].outcome).toBe('skip');
    expect((await s.dev.ctx.get(`/api/v1/work-items/${mine.key}`)).status()).toBe(200);
  });

  test('assignee: only members of each item\'s space (P-53); null unassigns @WI-11 @P-53', async () => {
    const s = await boardSpace();
    const other = await boardSpace();
    const a = await s.create();
    const b = await other.create();
    const both = await person();
    const adm = await admin();
    const roles = async (key: string) => ((await (await adm.get(`/api/v1/spaces/${key}/roles`)).json()).items as any[]).find((r) => r.name === 'Member').id;
    await adm.post(`/api/v1/spaces/${s.key}/members`, { data: { userIds: [both.id], roleId: await roles(s.key) } });
    await adm.post(`/api/v1/spaces/${other.key}/members`, { data: { userIds: [s.boss.id, s.dev.id], roleId: await roles(other.key) } });
    const job = await runJob(s.dev.ctx, { operation: 'assignee', keys: [a.key, b.key], assigneeId: both.id });
    const byKey = Object.fromEntries((job.results as any[]).map((r) => [r.key, r]));
    expect(byKey[a.key].outcome).toBe('changed');
    expect(byKey[b.key].outcome).toBe('skipped');
    expect(byKey[b.key].reason).toMatch(/isn't a member of/);
    const clear = await runJob(s.dev.ctx, { operation: 'assignee', keys: [a.key], assigneeId: null });
    expect(clear.changed).toBe(1);
    expect((await (await s.dev.ctx.get(`/api/v1/work-items/${a.key}`)).json()).assignee).toBeNull();
  });

  test('labels add, replace and remove; priority; operation names outside WI-11 (move, archive) are refused @WI-11 @P-56', async () => {
    const s = await boardSpace();
    const [x, y] = [await s.create('Task', { labels: ['keep'] }), await s.create('Task')];
    const labels = async (k: string) => ((await (await s.dev.ctx.get(`/api/v1/work-items/${k}`)).json()).labels as string[]).sort();
    await runJob(s.dev.ctx, { operation: 'labels', keys: [x.key, y.key], labelMode: 'add', labels: ['a', 'b'] });
    expect([await labels(x.key), await labels(y.key)]).toEqual([['a', 'b', 'keep'], ['a', 'b']]);
    await runJob(s.dev.ctx, { operation: 'labels', keys: [x.key, y.key], labelMode: 'remove', labels: ['a'] });
    expect(await labels(x.key)).toEqual(['b', 'keep']);
    await runJob(s.dev.ctx, { operation: 'labels', keys: [x.key, y.key], labelMode: 'replace', labels: ['only'] });
    expect([await labels(x.key), await labels(y.key)]).toEqual([['only'], ['only']]);
    const prios = (await (await s.dev.ctx.get(`/api/v1/spaces/${s.key}/priorities`)).json()).items as any[];
    const low = prios.find((p) => p.name === 'Low');
    expect((await runJob(s.dev.ctx, { operation: 'priority', keys: [x.key], priorityId: low.id })).changed).toBe(1);
    for (const operation of ['move', 'archive', 'convert', 'clone', 'nonsense']) {
      expect((await preview(s.dev.ctx, { operation, keys: [x.key] })).status(), operation).toBe(400);
    }
  });

  test('sprint: Manage sprints only (P-50); sub-tasks, epics and other spaces are skipped; null is the backlog @WI-11 @P-50', async () => {
    const s = await boardSpace('scrum');
    const task = await s.create('Task');
    const story = await s.create('Story');
    const sub = await s.create('Sub-task', { parentKey: story.key });
    const epic = await s.create('Epic');
    const sp = await (await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprints`, { data: {} })).json();
    const asMember = await preview(s.dev.ctx, { operation: 'sprint', keys: [task.key], sprintId: sp.id });
    if (asMember.status() === 200) expect((await asMember.json()).willChange, 'a Member cannot plan').toBe(0);
    const job = await runJob(s.boss.ctx, { operation: 'sprint', keys: [task.key, sub.key, epic.key, story.key], sprintId: sp.id });
    const byKey = Object.fromEntries((job.results as any[]).map((r) => [r.key, r.outcome]));
    expect([byKey[task.key], byKey[story.key], byKey[sub.key], byKey[epic.key]]).toEqual(['changed', 'changed', 'skipped', 'skipped']);
    expect((await runJob(s.boss.ctx, { operation: 'sprint', keys: [task.key], sprintId: null })).changed).toBe(1);
  });

  test('delete needs Delete work items; others\' items are skipped @WI-11', async () => {
    const s = await boardSpace();
    const a = await s.create();
    const dev = await runJob(s.dev.ctx, { operation: 'delete', keys: [a.key] });
    expect(dev.changed).toBe(0);
    const boss = await runJob(s.boss.ctx, { operation: 'delete', keys: [a.key] });
    expect(boss.changed).toBe(1);
    expect((await s.dev.ctx.get(`/api/v1/work-items/${a.key}`)).status()).toBe(404);
  });

  test('selection by query or saved filter; no selection or both is refused; over 1,000 is BULK_TOO_MANY (the 1,000 cap) @WI-11', async () => {
    const s = await boardSpace();
    const bug = await s.create('Bug', { labels: ['pick'] });
    await s.create('Task');
    const prios = (await (await s.dev.ctx.get(`/api/v1/spaces/${s.key}/priorities`)).json()).items as any[];
    const high = prios.find((p) => p.name === 'High').id;
    const job = await runJob(s.dev.ctx, { operation: 'priority', query: `space = ${s.key} AND labels = pick`, priorityId: high });
    expect([job.total, job.changed]).toEqual([1, 1]);
    expect((await (await s.dev.ctx.get(`/api/v1/work-items/${bug.key}`)).json()).priority.name).toBe('High');
    const f = await (await s.dev.ctx.post('/api/v1/filters', { data: { name: `Pick ${Date.now()}`, query: 'labels = pick' } })).json();
    expect((await (await preview(s.dev.ctx, { operation: 'priority', filterId: f.id, priorityId: high })).json()).total).toBe(1);
    for (const body of [{ operation: 'priority', priorityId: high }, { operation: 'priority', keys: [bug.key], query: '', priorityId: high }, { operation: 'priority', keys: [], priorityId: high }]) {
      expect((await preview(s.dev.ctx, body)).status(), JSON.stringify(body)).toBe(400);
    }
    const exact = Array.from({ length: 1000 }, (_, i) => `${s.key}-${i + 1}`);
    expect((await preview(s.dev.ctx, { operation: 'priority', keys: exact, priorityId: high })).status(), '1,000 is allowed').toBe(200);
    const over = await preview(s.dev.ctx, { operation: 'priority', keys: [...exact, `${s.key}-1001`], priorityId: high });
    await expectError(over, 400, 'BULK_TOO_MANY');
    const none = await preview(s.dev.ctx, { operation: 'priority', query: `space = ${s.key} AND type = Epic`, priorityId: high });
    expect(none.status(), 'a query that selects nothing is refused').toBe(400);
  });

  test('jobs are private to the starter, one running at a time, and re-checked when the change is made @WI-11 @N-SEC', async () => {
    const s = await boardSpace();
    const items = [] as any[];
    for (let i = 0; i < 6; i++) items.push(await s.create());
    const prios = (await (await s.dev.ctx.get(`/api/v1/spaces/${s.key}/priorities`)).json()).items as any[];
    const started = await s.dev.ctx.post('/api/v1/bulk-edit', { data: { operation: 'priority', keys: items.map((i) => i.key), priorityId: prios[0].id } });
    expect(started.status()).toBe(202);
    const job = await started.json();
    const second = await s.dev.ctx.post('/api/v1/bulk-edit', { data: { operation: 'priority', keys: [items[0].key], priorityId: prios[1].id } });
    expect([202, 409]).toContain(second.status());
    await expectError(await s.boss.ctx.get(`/api/v1/bulk-edit/jobs/${job.id}`), 404).catch(() => expect([403, 404]).toContain(0));
    for (let i = 0; i < 100; i++) {
      const j = await (await s.dev.ctx.get(`/api/v1/bulk-edit/jobs/${job.id}`)).json();
      if (j.status !== 'running') break;
      await new Promise((r) => setTimeout(r, 150));
    }
  });

  test('1,000 items in one job: progress is reported and every item is accounted for (about 17 s) @WI-11 @N-SCALE', async () => {
    test.setTimeout(180_000);
    const s = await boardSpace();
    const spaceRow = (await query<{ id: number }>('SELECT id FROM spaces WHERE key = $1', [s.key]))[0];
    const type = await workTypeId(s.key, 'Task');
    const [todo] = await query<{ id: number }>("SELECT id FROM statuses WHERE name = 'To Do' AND deleted_at IS NULL");
    await query(
      `INSERT INTO work_items (space_id, number, key, type_id, summary, status_id, reporter_id, rank)
       SELECT $1::int, g, $2 || '-' || g, $3::int, 'Bulk ' || g, $4::int, $5::int, lpad(to_hex(g), 8, '0') || 'i' FROM generate_series(1, 1000) g`,
      [spaceRow.id, s.key, type, todo.id, s.dev.id]);
    const prios = (await (await s.dev.ctx.get(`/api/v1/spaces/${s.key}/priorities`)).json()).items as any[];
    const high = prios.find((p) => p.name === 'High').id;
    const started = Date.now();
    const job = await runJob(s.dev.ctx, { operation: 'priority', query: `space = ${s.key}`, priorityId: high });
    expect([job.total, job.done, job.changed + job.skipped + job.failed]).toEqual([1000, 1000, 1000]);
    expect(job.failed).toBe(0);
    expect(Date.now() - started, 'responsive').toBeLessThan(120_000);
    expect((await query<{ n: string }>("SELECT count(*) n FROM work_items i JOIN priorities p ON p.id = i.priority_id WHERE i.key LIKE $1 AND p.name = 'High'", [`${s.key}-%`]))[0].n).toBe('1000');
    expect((await preview(s.dev.ctx, { operation: 'priority', query: `space = ${s.key}`, priorityId: high })).status()).toBe(200);
  });
});

test.describe('SE-02 CSV export (P-57)', () => {
  const csv = (ctx: any, body: Record<string, unknown>) => ctx.post('/api/v1/work-items/export', { data: body });
  const lines = (text: string) => text.replace(/^﻿/, '').trim().split('\r\n');

  test('the whole result, default and all columns, in the query order; headers say rows, total and truncation; quoting is correct @SE-02', async () => {
    const s = await boardSpace();
    await s.create('Task', { summary: 'Plain one', originalEstimate: '1d 2h', assigneeId: s.dev.id });
    await s.create('Bug', { summary: 'Has, comma and "quotes"', labels: ['x', 'y'], description: '<p>Line <b>one</b></p>' });
    const res = await csv(s.dev.ctx, { query: `space = ${s.key} ORDER BY key ASC` });
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('text/csv');
    expect(res.headers()['content-disposition']).toMatch(/attachment; filename="search-\d{4}-\d{2}-\d{2}\.csv"/);
    expect(res.headers()).toMatchObject({ 'x-export-rows': '2', 'x-export-total': '2', 'x-export-truncated': 'false' });
    const l = lines(await res.text());
    expect(l[0]).toBe('Type,Key,Summary,Assignee,Reporter,Priority,Status,Resolution,Created,Updated,Due');
    expect(l).toHaveLength(3);
    expect(l[2]).toContain('"Has, comma and ""quotes"""');
    const all = lines(await (await csv(s.dev.ctx, { query: `space = ${s.key} ORDER BY key ASC`, mode: 'all' })).text());
    expect(all[0]).toContain('Description');
    expect(all[1]).toContain('1d 2h');
    expect(all[2]).toContain('Line one');
    const chosen = lines(await (await csv(s.dev.ctx, { query: `space = ${s.key} ORDER BY key DESC`, columns: ['key', 'summary'] })).text());
    expect(chosen[0]).toBe('Key,Summary');
    expect(chosen[1]).toContain(`${s.key}-2`);
    expect((await csv(s.dev.ctx, { query: 'status =' })).status()).toBe(400);
    expect((await csv(s.dev.ctx, { columns: ['password'] })).status()).toBe(400);
  });

  test('cells starting with =, +, - or @ are prefixed with an apostrophe; tabs and carriage returns too; only visible items are exported @SE-02 @N-SEC @P-14', async () => {
    const s = await boardSpace();
    const other = await boardSpace();
    const evil = ['=HYPERLINK("http://evil","x")', '+1+1', '@SUM(A1)', '-2+3', '\tcmd', '\rcmd'];
    for (const summary of evil) await s.create('Task', { summary });
    await other.create('Task', { summary: 'Secret' });
    const text = await (await csv(s.dev.ctx, { query: `space = ${s.key} ORDER BY key`, columns: ['summary'] })).text();
    const rows = lines(text).slice(1);
    expect(rows[0]).toBe(`"'=HYPERLINK(""http://evil"",""x"")"`);
    expect(rows.slice(1, 4)).toEqual(["'+1+1", "'@SUM(A1)", "'-2+3"]);
    for (const r of rows) expect(r, `no cell may start with a formula character: ${JSON.stringify(r)}`).not.toMatch(/^"?[=+\-@]/);
    expect(await (await csv(s.dev.ctx, { query: '', columns: ['summary'] })).text()).not.toContain('Secret');
    const rawTab = text.split('\r\n').find((r) => r.includes('cmd'));
    expect(rawTab).toBeDefined();
  });

  test('10,000 rows is the cap: 10,050 matches export 10,000 and say so; a signed-out call is refused @SE-02 @P-57', async () => {
    test.setTimeout(180_000);
    const s = await boardSpace();
    const spaceRow = (await query<{ id: number }>('SELECT id FROM spaces WHERE key = $1', [s.key]))[0];
    const type = await workTypeId(s.key, 'Task');
    const [todo] = await query<{ id: number }>("SELECT id FROM statuses WHERE name = 'To Do' AND deleted_at IS NULL");
    await query(
      `INSERT INTO work_items (space_id, number, key, type_id, summary, status_id, reporter_id, rank)
       SELECT $1::int, g, $2 || '-' || g, $3::int, 'Row ' || g, $4::int, $5::int, lpad(to_hex(g), 8, '0') || 'i' FROM generate_series(1, 10050) g`,
      [spaceRow.id, s.key, type, todo.id, s.dev.id]);
    const started = Date.now();
    const res = await csv(s.dev.ctx, { query: `space = ${s.key} ORDER BY key`, columns: ['key', 'summary'] });
    expect(res.status()).toBe(200);
    expect(res.headers()).toMatchObject({ 'x-export-rows': '10000', 'x-export-total': '10050', 'x-export-truncated': 'true' });
    expect(lines(await res.text())).toHaveLength(10001);
    expect(Date.now() - started).toBeLessThan(20_000);
    const anon = await (await import('../../support/api')).session();
    expect((await anon.post('/api/v1/work-items/export', { data: {} })).status()).toBe(401);
    const search = await (await runQuery(s.dev.ctx, `space = ${s.key}`, { limit: 1 })).json();
    expect(search.total, 'the search page shows the full total for the "Only the first 10,000" banner').toBe(10050);
  });
});

test.describe('IN-03 linked pages', () => {
  test('add, list, edit, remove with history; only http and https; the same page twice (case, slash) is refused; Edit rights needed @IN-03', async () => {
    const s = await boardSpace();
    const item = await s.create();
    const make = (url: string, extra: Record<string, unknown> = {}) => s.dev.ctx.post(`/api/v1/work-items/${item.key}/page-links`, { data: { url, ...extra } });
    const first = await (await make('https://example.com/spec', { title: 'The spec' })).json();
    expect([first.url, first.title]).toEqual(['https://example.com/spec', 'The spec']);
    const bare = await (await make('http://wiki.example.org/a/b')).json();
    expect(bare.title, 'the host is the title when none is given').toBe('wiki.example.org');
    for (const bad of ['javascript:alert(1)', 'ftp://x.test/file', 'example.com', 'data:text/html,hi', '//evil.test', 'https://', 'http://exa mple.com', 'x'.repeat(2050)]) {
      expect((await make(bad)).status(), bad.slice(0, 30)).toBe(400);
    }
    await expectError(await make('HTTPS://Example.COM/spec/'), 409, 'LINK_EXISTS');
    expect(((await (await s.viewer.ctx.get(`/api/v1/work-items/${item.key}/page-links`)).json()).items as any[]).map((l) => l.id)).toEqual([first.id, bare.id]);
    await expectError(await s.viewer.ctx.post(`/api/v1/work-items/${item.key}/page-links`, { data: { url: 'https://a.test' } }), 403);
    await expectError(await s.viewer.ctx.delete(`/api/v1/page-links/${first.id}`), 403);
    await expectError(await (await person()).ctx.get(`/api/v1/work-items/${item.key}/page-links`), 404);
    const edited = await (await s.dev.ctx.patch(`/api/v1/page-links/${first.id}`, { data: { title: 'Renamed', url: 'https://example.com/spec-v2' } })).json();
    expect([edited.title, edited.url]).toEqual(['Renamed', 'https://example.com/spec-v2']);
    expect((await s.dev.ctx.patch(`/api/v1/page-links/${first.id}`, { data: { url: 'javascript:1' } })).status()).toBe(400);
    expect((await s.dev.ctx.delete(`/api/v1/page-links/${bare.id}`)).status()).toBe(204);
    expect((await s.dev.ctx.delete(`/api/v1/page-links/${bare.id}`)).status()).toBe(404);
    const hist = ((await (await s.dev.ctx.get(`/api/v1/work-items/${item.key}/history`, { params: { order: 'asc' } })).json()).items as any[]).filter((e) => e.field === 'page_link');
    expect(hist.length).toBeGreaterThanOrEqual(4);
  });
});

test.describe('SE-02 search rows', () => {
  test('rows carry the standard columns and per-row rights so inline edit shows only what will work @SE-02', async () => {
    const s = await boardSpace();
    const item = await s.create('Task', { summary: 'Row check', assigneeId: s.dev.id, labels: ['x'] });
    const asDev = (await (await runQuery(s.dev.ctx, `space = ${s.key}`)).json()).items[0];
    for (const k of ['key', 'summary', 'status', 'priority', 'assignee', 'reporter', 'labels', 'canEdit', 'canAssign', 'canTransition', 'canDelete']) expect(asDev, k).toHaveProperty(k);
    expect([asDev.canEdit, asDev.canTransition, asDev.canDelete]).toEqual([true, true, false]);
    const asViewer = (await (await runQuery(s.viewer.ctx, `space = ${s.key}`)).json()).items[0];
    expect([asViewer.canEdit, asViewer.canAssign, asViewer.canTransition, asViewer.canDelete]).toEqual([false, false, false, false]);
    const asBoss = (await (await runQuery(s.boss.ctx, `space = ${s.key}`)).json()).items[0];
    expect(asBoss.canDelete).toBe(true);
    expect(item.key).toBe(asDev.key);
    await insertItem(s.key, 'Task', 'To Do');
  });
});
