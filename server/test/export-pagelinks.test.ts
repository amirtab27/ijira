import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Agent, createHarness } from './helpers/harness';

type H = Awaited<ReturnType<typeof createHarness>>;
type Person = { id: number; agent: Agent };

describe('search rows, CSV export, linked pages and column warnings (BE-14)', () => {
  let h: H;
  let admin: Person;

  beforeAll(async () => {
    h = await createHarness();
    admin = await h.person('admin');
  });
  afterAll(() => h.app.close());

  let counter = 0;
  async function space(template: 'kanban' | 'scrum' = 'scrum') {
    const key = h.spaceKey();
    await admin.agent.post('/api/v1/spaces').send({ template, name: key, key }).expect(201);
    await h.legacyAdministrator(admin.agent, key);
    const roles = (await admin.agent.get(`/api/v1/spaces/${key}/roles`)).body.items as { id: number; name: string }[];
    const join = async (role: string): Promise<Person> => {
      const p = await h.person();
      await admin.agent.post(`/api/v1/spaces/${key}/members`).send({ userIds: [p.id], roleId: roles.find((r) => r.name === role)!.id }).expect(204);
      return p;
    };
    const boss = await join('Administrator');
    const dev = await join('Member');
    const viewer = await join('Viewer');
    const types = Object.fromEntries(((await admin.agent.get(`/api/v1/spaces/${key}/work-types`)).body.items as { id: number; name: string }[]).map((t) => [t.name, t.id]));
    const boardId = (await admin.agent.get(`/api/v1/spaces/${key}`)).body.boards[0].id as number;
    const create = async (type = 'Task', extra: Record<string, unknown> = {}) => (await dev.agent.post(`/api/v1/spaces/${key}/work-items`).send({ workTypeId: types[type], summary: `${type} ${++counter}`, ...extra }).expect(201)).body;
    return { key, boss, dev, viewer, boardId, types, create, join };
  }

  describe('search rows', () => {
    it('carries every standard column and per-row rights for inline edit', async () => {
      const a = await space();
      const b = await space();
      const roles = (await admin.agent.get(`/api/v1/spaces/${b.key}/roles`)).body.items as { id: number; name: string }[];
      await admin.agent.post(`/api/v1/spaces/${b.key}/members`).send({ userIds: [a.dev.id], roleId: roles.find((r) => r.name === 'Viewer')!.id }).expect(204);
      const comp = (await admin.agent.post(`/api/v1/spaces/${a.key}/components`).send({ name: 'Web' }).expect(201)).body.id;
      const mine = await a.create('Task', { labels: ['x'], componentIds: [comp], originalEstimate: '2h', storyPoints: 3, dueDate: '2026-12-01', reporterId: a.boss.id });
      const inB = (await b.dev.agent.post(`/api/v1/spaces/${b.key}/work-items`).send({ workTypeId: b.types.Task, summary: 'In B' }).expect(201)).body;
      const res = (await a.dev.agent.post('/api/v1/work-items/search').send({ query: `key IN (${mine.key}, ${inB.key}) ORDER BY key` }).expect(200)).body;
      expect(res.total).toBe(2);
      const row = res.items.find((r: { key: string }) => r.key === mine.key);
      expect(row).toMatchObject({ labels: ['x'], components: ['Web'], originalEstimateMinutes: 120, remainingEstimateMinutes: 120, timeSpentMinutes: 0, storyPoints: 3, dueDate: '2026-12-01', flagged: false, resolution: null, reporter: { id: a.boss.id }, canEdit: true, canAssign: true, canTransition: true, canDelete: false });
      expect(res.items.find((r: { key: string }) => r.key === inB.key)).toMatchObject({ canEdit: false, canAssign: false, canTransition: false, canDelete: false });
      const boss = (await a.boss.agent.post('/api/v1/work-items/search').send({ query: `key = ${mine.key}` }).expect(200)).body.items[0];
      expect(boss.canDelete).toBe(true);
      expect((await a.viewer.agent.post('/api/v1/work-items/search').send({ query: `key = ${mine.key}` })).body.items[0]).toMatchObject({ canEdit: false, canTransition: false });
    });

    it('shows the open sprint and parent', async () => {
      const s = await space();
      const story = await s.create('Story');
      const sub = await s.create('Sub-task', { parentKey: story.key });
      const sp = (await s.boss.agent.post(`/api/v1/boards/${s.boardId}/sprints`).send({ name: 'Sprint X' }).expect(201)).body;
      await s.boss.agent.post(`/api/v1/boards/${s.boardId}/sprint-items`).send({ keys: [story.key], sprintId: sp.id }).expect(200);
      const rows = (await s.dev.agent.post('/api/v1/work-items/search').send({ query: `key IN (${story.key}, ${sub.key})` })).body.items;
      expect(Object.fromEntries(rows.map((r: { key: string; sprint: string | null; parentKey: string | null }) => [r.key, [r.sprint, r.parentKey]]))).toEqual({ [story.key]: ['Sprint X', null], [sub.key]: ['Sprint X', story.key] });
    });
  });

  describe('CSV export (P-57)', () => {
    it('exports the whole result with the default or all columns, in the query order', async () => {
      const s = await space();
      await s.create('Task', { summary: 'Plain one', originalEstimate: '1d 2h', assigneeId: s.dev.id });
      await s.create('Bug', { summary: 'Has, comma and "quotes"', labels: ['x', 'y'], description: '<p>Line <b>one</b></p>' });
      const csv = async (body: Record<string, unknown>) => {
        const res = await s.dev.agent.post('/api/v1/work-items/export').send(body).expect(200);
        return { res, text: res.text };
      };
      const out = await csv({ query: `space = ${s.key} ORDER BY key ASC` });
      expect(out.res.headers['content-type']).toContain('text/csv');
      expect(out.res.headers['content-disposition']).toMatch(/attachment; filename="search-\d{4}-\d{2}-\d{2}\.csv"/);
      expect(out.res.headers).toMatchObject({ 'x-export-rows': '2', 'x-export-total': '2', 'x-export-truncated': 'false' });
      const lines = out.text.replace(/^﻿/, '').trim().split('\r\n');
      expect(lines[0]).toBe('Type,Key,Summary,Assignee,Reporter,Priority,Status,Resolution,Created,Updated,Due');
      expect(lines).toHaveLength(3);
      expect(lines[1]).toContain('Task,');
      expect(lines[2]).toContain('"Has, comma and ""quotes"""');

      const all = await csv({ query: `space = ${s.key} ORDER BY key ASC`, mode: 'all' });
      const allLines = all.text.replace(/^﻿/, '').trim().split('\r\n');
      expect(allLines[0]).toContain('Description');
      expect(allLines[0]).toContain('Original estimate');
      expect(allLines[1]).toContain('1d 2h');
      expect(allLines[2]).toContain('Line one');
      expect(allLines[2]).toContain('x y');

      const chosen = await csv({ query: `space = ${s.key} ORDER BY key DESC`, columns: ['key', 'summary'] });
      expect(chosen.text.replace(/^﻿/, '').split('\r\n')[0]).toBe('Key,Summary');
      expect(chosen.text).toContain(`${s.key}-2,`);
      const filter = (await s.dev.agent.post('/api/v1/filters').send({ name: 'My bugs!', query: 'type = Bug' }).expect(201)).body;
      expect((await csv({ filterId: filter.id })).res.headers['content-disposition']).toMatch(/filename="My-bugs-\d{4}/);
      await s.dev.agent.post('/api/v1/work-items/export').send({ query: 'status =' }).expect(400);
      await s.dev.agent.post('/api/v1/work-items/export').send({ columns: ['password'] }).expect(400);
      await h.http().post('/api/v1/work-items/export').send({}).expect(401);
    });

    it('turns spreadsheet formulas into text, and exports only what the caller may see', async () => {
      const s = await space();
      const other = await space();
      await s.create('Task', { summary: '=HYPERLINK("http://evil","x")' });
      await s.create('Task', { summary: '+1+1' });
      await s.create('Task', { summary: '@SUM(A1)' });
      await s.create('Task', { summary: '-2+3' });
      const mine = (await s.dev.agent.post('/api/v1/work-items/export').send({ query: `space = ${s.key} ORDER BY key`, columns: ['summary'] }).expect(200)).text;
      const lines = mine.replace(/^﻿/, '').trim().split('\r\n').slice(1);
      expect(lines).toEqual([`"'=HYPERLINK(""http://evil"",""x"")"`, "'+1+1", "'@SUM(A1)", "'-2+3"]);
      await other.create('Task', { summary: 'Secret' });
      const text = (await s.dev.agent.post('/api/v1/work-items/export').send({ query: '', columns: ['summary'] }).expect(200)).text;
      expect(text).not.toContain('Secret');
    });

    it('caps at 10,000 rows and says so', async () => {
      const s = await space('kanban');
      const spaceId = (await h.db.selectFrom('spaces').select('id').where('key', '=', s.key).executeTakeFirstOrThrow()).id;
      const status = await h.db.selectFrom('statuses').select('id').where('name', '=', 'To Do').executeTakeFirstOrThrow();
      await h.db.executeQuery({
        sql: `INSERT INTO work_items (space_id, number, key, type_id, summary, status_id, reporter_id, rank)
              SELECT $1::int, g, $2 || '-' || g, $3::int, 'Row ' || g, $4::int, $5::int, lpad(to_hex(g), 8, '0') || 'i' FROM generate_series(1, 10050) g`,
        parameters: [spaceId, s.key, s.types.Task, status.id, s.dev.id],
        query: { kind: 'RawNode' } as never,
        queryId: { queryId: 'export-seed' } as never,
      } as never);
      const started = Date.now();
      const res = await s.dev.agent.post('/api/v1/work-items/export').send({ query: `space = ${s.key} ORDER BY key`, columns: ['key', 'summary'] }).expect(200);
      console.log(`10,000-row export: ${Date.now() - started} ms`);
      expect(res.headers).toMatchObject({ 'x-export-rows': '10000', 'x-export-total': '10050', 'x-export-truncated': 'true' });
      expect(res.text.trim().split('\r\n')).toHaveLength(10001);
    }, 120_000);
  });

  describe('linked pages (IN-03)', () => {
    it('adds, lists, edits and removes web links with history, and refuses anything but http and https', async () => {
      const s = await space();
      const item = await s.create();
      const make = (url: string, extra: Record<string, unknown> = {}) => s.dev.agent.post(`/api/v1/work-items/${item.key}/page-links`).send({ url, ...extra });
      const first = (await make('https://example.com/spec', { title: 'The spec' }).expect(201)).body;
      expect(first).toMatchObject({ url: 'https://example.com/spec', title: 'The spec', rawTitle: 'The spec', addedBy: { id: s.dev.id } });
      const bare = (await make('http://wiki.example.org/a/b').expect(201)).body;
      expect(bare).toMatchObject({ title: 'wiki.example.org', rawTitle: null });
      for (const bad of ['javascript:alert(1)', 'ftp://x.test/file', 'example.com', 'data:text/html,hi', '//evil.test', 'https://', 'http://exa mple.com']) {
        const res = await make(bad).catch((e) => e);
        expect(res.status, bad).toBe(400);
      }
      await make('x'.repeat(2050)).expect(400);
      // Same page, any case or trailing slash.
      const dup = await make('HTTPS://Example.COM/spec/');
      expect(dup.status).toBe(409);
      expect(dup.body).toMatchObject({ code: 'LINK_EXISTS', fieldErrors: [{ field: 'url', message: 'That page is already linked.' }] });

      expect((await s.viewer.agent.get(`/api/v1/work-items/${item.key}/page-links`).expect(200)).body.items.map((l: { id: number }) => l.id)).toEqual([first.id, bare.id]);
      await s.viewer.agent.post(`/api/v1/work-items/${item.key}/page-links`).send({ url: 'https://a.test' }).expect(403);
      await s.viewer.agent.patch(`/api/v1/page-links/${first.id}`).send({ title: 'x' }).expect(403);
      await s.viewer.agent.delete(`/api/v1/page-links/${first.id}`).expect(403);
      await (await h.person()).agent.get(`/api/v1/work-items/${item.key}/page-links`).expect(404);

      const edited = (await s.dev.agent.patch(`/api/v1/page-links/${first.id}`).send({ title: 'Renamed', url: 'https://example.com/spec-v2' }).expect(200)).body;
      expect(edited).toMatchObject({ title: 'Renamed', url: 'https://example.com/spec-v2' });
      await s.dev.agent.patch(`/api/v1/page-links/${first.id}`).send({ url: 'http://wiki.example.org/a/b' }).expect(409);
      await s.dev.agent.patch(`/api/v1/page-links/${first.id}`).send({ url: 'javascript:1' }).expect(400);
      expect((await s.dev.agent.patch(`/api/v1/page-links/${first.id}`).send({ title: null }).expect(200)).body.title).toBe('example.com');
      await s.dev.agent.delete(`/api/v1/page-links/${bare.id}`).expect(204);
      await s.dev.agent.delete(`/api/v1/page-links/${bare.id}`).expect(404);
      expect((await s.dev.agent.get(`/api/v1/work-items/${item.key}/page-links`)).body.items).toHaveLength(1);
      const history = (await s.dev.agent.get(`/api/v1/work-items/${item.key}/history`).query({ order: 'asc' })).body.items as { field: string; oldValue: string | null; newValue: string | null }[];
      expect(history.filter((e) => e.field === 'page_link').map((e) => [e.oldValue, e.newValue])).toEqual([[null, 'https://example.com/spec'], [null, 'http://wiki.example.org/a/b'], ['https://example.com/spec', 'https://example.com/spec-v2'], ['http://wiki.example.org/a/b', null]]);
    });
  });

  describe('warnings on column changes (PO)', () => {
    it('warns, and still allows, when a column holding sprint items is deleted or the last column changes', async () => {
      const s = await space('scrum');
      const item = await s.create();
      const doing = await s.create();
      const options = (await s.dev.agent.get(`/api/v1/work-items/${doing.key}/transitions`)).body.items as { transitionId: number; toStatusName: string }[];
      await s.dev.agent.post(`/api/v1/work-items/${doing.key}/transitions`).send({ transitionId: options.find((t) => t.toStatusName === 'In Progress')!.transitionId }).expect(200);
      const sp = (await s.boss.agent.post(`/api/v1/boards/${s.boardId}/sprints`).send({ name: 'Run' }).expect(201)).body;
      await s.boss.agent.post(`/api/v1/boards/${s.boardId}/sprint-items`).send({ keys: [item.key, doing.key], sprintId: sp.id }).expect(200);
      await s.boss.agent.post(`/api/v1/sprints/${sp.id}/start`).send({ startDate: '2026-11-02', endDate: '2026-11-06' }).expect(200);
      type Col = { id: number; name: string; statuses: { id: number; name: string }[] };
      const cols = ((await s.boss.agent.get(`/api/v1/boards/${s.boardId}`)).body.columns as Col[]).map((c) => ({ id: c.id, name: c.name, statusIds: c.statuses.map((x) => x.id) }));

      const withoutDoing = [cols[0], cols[2]];
      const pre = (await s.boss.agent.post(`/api/v1/boards/${s.boardId}/columns/preview`).send({ columns: withoutDoing }).expect(200)).body.warnings as { code: string; message: string; count: number | null }[];
      expect(pre.map((w) => w.code).sort()).toEqual(['items_leave_board', 'sprint_items_leave_board']);
      expect(pre.find((w) => w.code === 'sprint_items_leave_board')).toMatchObject({ count: 1 });
      expect(pre.find((w) => w.code === 'items_leave_board')!.message).toBe('1 work items leave the board.');
      expect((await s.boss.agent.get(`/api/v1/boards/${s.boardId}`)).body.columns).toHaveLength(3);

      const saved = (await s.boss.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: withoutDoing }).expect(200)).body;
      expect(saved.columns).toHaveLength(2);
      expect(saved.warnings.map((w: { code: string }) => w.code).sort()).toEqual(['items_leave_board', 'sprint_items_leave_board']);
      expect((await s.boss.agent.get(`/api/v1/boards/${s.boardId}`)).body.warnings).toEqual([]);

      // Putting In Progress last makes the last column not final, and changes what counts as complete in the running sprint.
      const doingCol = ((await s.boss.agent.get(`/api/v1/boards/${s.boardId}`)).body.hiddenStatuses as { id: number; name: string }[]).find((x) => x.name === 'In Progress')!;
      const now = (await s.boss.agent.get(`/api/v1/boards/${s.boardId}`)).body.columns as Col[];
      const moved = (await s.boss.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: [{ id: now[0].id, name: now[0].name, statusIds: now[0].statuses.map((x) => x.id) }, { name: 'Last', statusIds: [doingCol.id] }, { id: now[1].id, name: now[1].name, statusIds: now[1].statuses.map((x) => x.id) }].slice(0, 2) }).expect(200)).body;
      expect(moved.warnings.map((w: { code: string }) => w.code).sort()).toEqual(['last_column_changed', 'last_column_not_final']);
      expect(moved.warnings.find((w: { code: string }) => w.code === 'last_column_changed').message).toBe('Changing the last column changes what counts as complete in Run.');
      // Final status away from the last column, and an empty last column.
      const empty = (await s.boss.agent.post(`/api/v1/boards/${s.boardId}/columns/preview`).send({ columns: [...(moved.columns as Col[]).map((c) => ({ id: c.id, name: c.name, statusIds: c.statuses.map((x) => x.id) })), { name: 'Empty', statusIds: [] }] }).expect(200)).body.warnings as { code: string; message: string }[];
      expect(empty.map((w) => w.code)).toContain('last_column_empty');
      expect(empty.find((w) => w.code === 'last_column_empty')!.message).toBe('Nothing can count as complete until this column has a status.');
      await s.dev.agent.post(`/api/v1/boards/${s.boardId}/columns/preview`).send({ columns: withoutDoing }).expect(403);
    });
  });
});
