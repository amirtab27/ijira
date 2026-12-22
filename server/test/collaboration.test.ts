import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Agent, createHarness } from './helpers/harness';

type H = Awaited<ReturnType<typeof createHarness>>;
type Person = { id: number; agent: Agent };

// 1x1 PNG, a JPEG header, and a WebP header: enough for the type check, which reads the bytes.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

describe('comments, attachments, links, watchers, notifications, avatar, stars, recents (BE-5)', () => {
  let h: H;
  let admin: Person;

  beforeAll(async () => {
    h = await createHarness();
    admin = await h.person('admin');
  });
  afterAll(() => h.app.close());

  let counter = 0;
  async function space() {
    const key = h.spaceKey();
    await admin.agent.post('/api/v1/spaces').send({ template: 'kanban', name: key, key }).expect(201);
    await h.legacyAdministrator(admin.agent, key);
    const types = (await admin.agent.get(`/api/v1/spaces/${key}/work-types`)).body.items as { id: number; name: string }[];
    const roles = (await admin.agent.get(`/api/v1/spaces/${key}/roles`)).body.items as { id: number; name: string }[];
    const roleId = (name: string) => roles.find((r) => r.name === name)!.id;
    const join = async (role: string): Promise<Person> => {
      const p = await h.person();
      await admin.agent.post(`/api/v1/spaces/${key}/members`).send({ userIds: [p.id], roleId: roleId(role) }).expect(204);
      return p;
    };
    const create = async (agent: Agent, name = 'Task', extra: Record<string, unknown> = {}) =>
      (await agent.post(`/api/v1/spaces/${key}/work-items`).send({ workTypeId: types.find((t) => t.name === name)!.id, summary: `${name} ${++counter}`, ...extra }).expect(201)).body;
    return { key, join, create, roleId };
  }

  const notes = async (p: Person, tab: 'direct' | 'watching') => (await p.agent.get('/api/v1/notifications').query({ tab }).expect(200)).body.items as { id: number; event: string; read: boolean; excerpt: string | null; actor: { id: number } | null; workItem: { key: string } | null; status: string | null; fields: string[] }[];
  const counts = async (p: Person) => (await p.agent.get('/api/v1/notifications/unread-counts').expect(200)).body as { direct: number; watching: number; total: number };

  describe('comments (WI-07) and auto-watch (P-36)', () => {
    it('adds, edits and deletes comments with the right marks and rights', async () => {
      const s = await space();
      const author = await s.join('Member');
      const other = await s.join('Member');
      const viewer = await s.join('Viewer');
      const boss = await s.join('Administrator');
      const item = await s.create(author.agent);

      const made = (await author.agent.post(`/api/v1/work-items/${item.key}/comments`).send({ body: '<p>First</p>' }).expect(201)).body;
      expect(made).toMatchObject({ body: '<p>First</p>', edited: false, canEdit: true, canDelete: true, author: { id: author.id } });
      await viewer.agent.post(`/api/v1/work-items/${item.key}/comments`).send({ body: '<p>x</p>' }).expect(403);
      await author.agent.post(`/api/v1/work-items/${item.key}/comments`).send({ body: '<p> </p>' }).expect(400);
      await author.agent.post(`/api/v1/work-items/${item.key}/comments`).send({ body: '' }).expect(400);

      const seen = (await viewer.agent.get(`/api/v1/work-items/${item.key}/comments`).expect(200)).body.items;
      expect(seen[0]).toMatchObject({ id: made.id, canEdit: false, canDelete: false });
      expect((await boss.agent.get(`/api/v1/work-items/${item.key}/comments`)).body.items[0]).toMatchObject({ canEdit: false, canDelete: true });

      await other.agent.patch(`/api/v1/comments/${made.id}`).send({ body: '<p>hijack</p>' }).expect(403);
      const edited = (await author.agent.patch(`/api/v1/comments/${made.id}`).send({ body: '<p>Second</p>' }).expect(200)).body;
      expect(edited).toMatchObject({ body: '<p>Second</p>', edited: true });

      await viewer.agent.delete(`/api/v1/comments/${made.id}`).expect(403);
      await other.agent.delete(`/api/v1/comments/${made.id}`).expect(403);
      await boss.agent.delete(`/api/v1/comments/${made.id}`).expect(204);
      expect((await author.agent.get(`/api/v1/work-items/${item.key}/comments`)).body.items).toEqual([]);
      await author.agent.patch(`/api/v1/comments/${made.id}`).send({ body: '<p>x</p>' }).expect(404);

      const own = (await other.agent.post(`/api/v1/work-items/${item.key}/comments`).send({ body: '<p>mine</p>' }).expect(201)).body;
      await other.agent.delete(`/api/v1/comments/${own.id}`).expect(204);
    });

    it('orders and pages comments, and refuses outsiders and archived items', async () => {
      const s = await space();
      const m = await s.join('Member');
      const outsider = await h.person();
      const item = await s.create(m.agent);
      for (const n of [1, 2, 3]) await m.agent.post(`/api/v1/work-items/${item.key}/comments`).send({ body: `<p>c${n}</p>` }).expect(201);
      const first = (await m.agent.get(`/api/v1/work-items/${item.key}/comments`).query({ limit: 2 })).body;
      expect(first.items.map((c: { body: string }) => c.body)).toEqual(['<p>c3</p>', '<p>c2</p>']);
      const rest = (await m.agent.get(`/api/v1/work-items/${item.key}/comments`).query({ limit: 2, cursor: first.nextCursor })).body;
      expect(rest.items.map((c: { body: string }) => c.body)).toEqual(['<p>c1</p>']);
      expect((await m.agent.get(`/api/v1/work-items/${item.key}/comments`).query({ order: 'asc' })).body.items[0].body).toBe('<p>c1</p>');
      await outsider.agent.get(`/api/v1/work-items/${item.key}/comments`).expect(404);
      await outsider.agent.post(`/api/v1/work-items/${item.key}/comments`).send({ body: '<p>x</p>' }).expect(404);

      const boss = await s.join('Administrator');
      await boss.agent.post(`/api/v1/work-items/${item.key}/archive`).expect(200);
      expect((await m.agent.post(`/api/v1/work-items/${item.key}/comments`).send({ body: '<p>x</p>' }).expect(409)).body.code).toBe('ITEM_ARCHIVED');
    });

    it('makes a commenter a watcher, and not the assignee', async () => {
      const s = await space();
      const creator = await s.join('Member');
      const assignee = await s.join('Member');
      const commenter = await s.join('Member');
      const item = await s.create(creator.agent, 'Task', { assigneeId: assignee.id });
      expect((await assignee.agent.get(`/api/v1/work-items/${item.key}`)).body.watching).toBe(false);
      await commenter.agent.post(`/api/v1/work-items/${item.key}/comments`).send({ body: '<p>hi</p>' }).expect(201);
      const list = (await creator.agent.get(`/api/v1/work-items/${item.key}/watchers`).expect(200)).body;
      expect(list.items.map((u: { id: number }) => u.id).sort()).toEqual([creator.id, commenter.id].sort());
      expect(list).toMatchObject({ count: 2, watching: true });
    });
  });

  describe('notifications (NT-01, P-05)', () => {
    it('sends mention and assignment to Direct, commented and status changes to Watching, and never to the actor', async () => {
      const s = await space();
      const creator = await s.join('Member');
      const assignee = await s.join('Member');
      const mentioned = await s.join('Member');
      const watcher = await s.join('Member');
      const item = await s.create(creator.agent, 'Task', { assigneeId: assignee.id });
      await watcher.agent.post(`/api/v1/work-items/${item.key}/watchers`).send({}).expect(200);

      // Assignment at creation.
      expect(await notes(assignee, 'direct')).toMatchObject([{ event: 'assigned', read: false, workItem: { key: item.key }, actor: { id: creator.id } }]);
      expect(await notes(creator, 'direct')).toEqual([]);

      // A comment with a mention.
      await creator.agent.post(`/api/v1/work-items/${item.key}/comments`).send({ body: '<p>Hello <span>@Someone</span> look</p>', mentionedUserIds: [mentioned.id] }).expect(201);
      const mention = await notes(mentioned, 'direct');
      expect(mention[0]).toMatchObject({ event: 'mentioned', excerpt: 'Hello @Someone look' });
      expect((await notes(watcher, 'watching'))[0]).toMatchObject({ event: 'commented', excerpt: 'Hello @Someone look' });
      expect(await notes(creator, 'watching')).toEqual([]);
      // Mentioned and watching: one row, in Direct.
      await mentioned.agent.post(`/api/v1/work-items/${item.key}/watchers`).send({}).expect(200);
      await creator.agent.post(`/api/v1/work-items/${item.key}/comments`).send({ body: '<p>again</p>', mentionedUserIds: [mentioned.id] }).expect(201);
      expect((await notes(mentioned, 'direct')).map((n) => n.event)).toEqual(['mentioned', 'mentioned']);
      expect((await notes(mentioned, 'watching')).map((n) => n.event)).toEqual([]);

      // A move along the workflow.
      const transitions = (await creator.agent.get(`/api/v1/work-items/${item.key}/transitions`)).body.items as { transitionId: number; toStatusName: string }[];
      await creator.agent.post(`/api/v1/work-items/${item.key}/transitions`).send({ transitionId: transitions.find((t) => t.toStatusName === 'In Progress')!.transitionId }).expect(200);
      expect((await notes(watcher, 'watching'))[0]).toMatchObject({ event: 'status_changed', status: 'In Progress' });

      // Field edits, and a reassignment.
      await creator.agent.patch(`/api/v1/work-items/${item.key}`).send({ dueDate: '2026-12-01', labels: ['a'] }).expect(200);
      expect((await notes(watcher, 'watching'))[0]).toMatchObject({ event: 'updated', fields: expect.arrayContaining(['due_date', 'labels']) });
      await creator.agent.patch(`/api/v1/work-items/${item.key}`).send({ assigneeId: mentioned.id }).expect(200);
      expect((await notes(mentioned, 'direct'))[0]).toMatchObject({ event: 'assigned' });
      expect((await notes(watcher, 'watching'))[0]).toMatchObject({ event: 'assignee_changed' });
      await creator.agent.patch(`/api/v1/work-items/${item.key}`).send({ assigneeId: null }).expect(200);
      expect((await notes(watcher, 'watching'))[0]).toMatchObject({ event: 'unassigned' });
      // Assigning yourself says nothing to yourself.
      const before = (await counts(creator)).total;
      await creator.agent.patch(`/api/v1/work-items/${item.key}`).send({ assigneeId: creator.id }).expect(200);
      expect((await counts(creator)).total).toBe(before);
    });

    it('counts, marks one read and marks all read', async () => {
      const s = await space();
      const a = await s.join('Member');
      const b = await s.join('Member');
      const first = await s.create(b.agent, 'Task', { assigneeId: a.id });
      await s.create(b.agent, 'Task', { assigneeId: a.id });
      await b.agent.post(`/api/v1/work-items/${first.key}/comments`).send({ body: '<p>x</p>' }).expect(201);
      await a.agent.post(`/api/v1/work-items/${first.key}/watchers`).send({}).expect(200);
      await b.agent.post(`/api/v1/work-items/${first.key}/comments`).send({ body: '<p>y</p>' }).expect(201);
      expect(await counts(a)).toEqual({ direct: 2, watching: 1, total: 3 });
      const direct = await notes(a, 'direct');
      await a.agent.post(`/api/v1/notifications/${direct[0].id}/read`).expect(204);
      await a.agent.post(`/api/v1/notifications/${direct[0].id}/read`).expect(204);
      expect(await counts(a)).toEqual({ direct: 1, watching: 1, total: 2 });
      expect((await a.agent.get('/api/v1/notifications').query({ tab: 'direct', unreadOnly: true })).body.items).toHaveLength(1);
      await b.agent.post(`/api/v1/notifications/${direct[0].id}/read`).expect(404);
      await a.agent.post('/api/v1/notifications/read-all').expect(204);
      expect(await counts(a)).toEqual({ direct: 0, watching: 0, total: 0 });
      expect(await notes(a, 'direct')).toHaveLength(2);
      await a.agent.get('/api/v1/notifications').query({ tab: 'other' }).expect(400);
      const page = (await a.agent.get('/api/v1/notifications').query({ tab: 'direct', limit: 1 })).body;
      expect(page.items).toHaveLength(1);
      expect((await a.agent.get('/api/v1/notifications').query({ tab: 'direct', limit: 1, cursor: page.nextCursor })).body.items).toHaveLength(1);
    });

    it('hides notifications about items the person can no longer see (P-14)', async () => {
      const s = await space();
      const a = await s.join('Member');
      const b = await s.join('Member');
      await s.create(b.agent, 'Task', { assigneeId: a.id });
      expect((await counts(a)).direct).toBe(1);
      await admin.agent.delete(`/api/v1/spaces/${s.key}/members/${a.id}`).expect(204);
      expect(await counts(a)).toEqual({ direct: 0, watching: 0, total: 0 });
      expect(await notes(a, 'direct')).toEqual([]);
    });

    it('refuses a mention of someone who cannot see the space', async () => {
      const s = await space();
      const m = await s.join('Member');
      const outsider = await h.person();
      const item = await s.create(m.agent);
      const res = await m.agent.post(`/api/v1/work-items/${item.key}/comments`).send({ body: '<p>x</p>', mentionedUserIds: [outsider.id] }).expect(400);
      expect(res.body.fieldErrors[0].field).toBe('mentionedUserIds');
    });

    it('notifies only people newly mentioned when a comment is edited', async () => {
      const s = await space();
      const m = await s.join('Member');
      const x = await s.join('Member');
      const y = await s.join('Member');
      const item = await s.create(m.agent);
      const c = (await m.agent.post(`/api/v1/work-items/${item.key}/comments`).send({ body: '<p>hi</p>', mentionedUserIds: [x.id] }).expect(201)).body;
      await m.agent.patch(`/api/v1/comments/${c.id}`).send({ body: '<p>hi again</p>', mentionedUserIds: [x.id, y.id] }).expect(200);
      expect((await notes(x, 'direct')).length).toBe(1);
      expect((await notes(y, 'direct')).length).toBe(1);
    });
  });

  describe('attachments (WI-08)', () => {
    it('uploads, lists, serves and deletes, with history and rights', async () => {
      const s = await space();
      const m = await s.join('Member');
      const other = await s.join('Member');
      const viewer = await s.join('Viewer');
      const boss = await s.join('Administrator');
      const item = await s.create(m.agent);

      const up = (await m.agent.post(`/api/v1/work-items/${item.key}/attachments`).attach('file', PNG, 'pic.png').expect(201)).body;
      expect(up).toMatchObject({ filename: 'pic.png', sizeBytes: PNG.length, isImage: true, canDelete: true, uploadedBy: { id: m.id } });
      // The browser-sent type is what we keep; supertest sends image/png for .png.
      expect(up.mimeType).toBe('image/png');
      const text = (await m.agent.post(`/api/v1/work-items/${item.key}/attachments`).attach('file', Buffer.from('<script>alert(1)</script>'), { filename: 'évil.html', contentType: 'text/html' }).expect(201)).body;
      expect(text.filename).toBe('évil.html');

      const list = (await viewer.agent.get(`/api/v1/work-items/${item.key}/attachments`).expect(200)).body.items;
      expect(list.map((a: { filename: string }) => a.filename)).toEqual(['pic.png', 'évil.html']);
      expect(list.every((a: { canDelete: boolean }) => !a.canDelete)).toBe(true);

      const file = await viewer.agent.get(up.contentUrl).buffer().parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
      expect(file.status).toBe(200);
      expect(Buffer.compare(file.body as Buffer, PNG)).toBe(0);
      expect(file.headers['content-disposition']).toContain('attachment');
      const inline = await viewer.agent.get(`${up.contentUrl}?inline=true`).expect(200);
      expect(inline.headers['content-disposition']).toContain('inline');
      expect(inline.headers['content-type']).toContain('image/png');
      const html = await viewer.agent.get(`${text.contentUrl}?inline=true`).expect(200);
      expect(html.headers['content-disposition']).toContain('attachment');
      expect(html.headers['content-type']).toContain('application/octet-stream');

      await viewer.agent.post(`/api/v1/work-items/${item.key}/attachments`).attach('file', PNG, 'x.png').expect(403);
      await other.agent.delete(`/api/v1/attachments/${up.id}`).expect(403);
      await h.person().then((outsider) => outsider.agent.get(up.contentUrl).expect(404));
      await m.agent.delete(`/api/v1/attachments/${up.id}`).expect(204);
      await boss.agent.delete(`/api/v1/attachments/${text.id}`).expect(204);
      await m.agent.get(up.contentUrl).expect(404);
      expect((await m.agent.get(`/api/v1/work-items/${item.key}/attachments`)).body.items).toEqual([]);
      const history = (await m.agent.get(`/api/v1/work-items/${item.key}/history`).query({ order: 'asc' })).body.items as { field: string; oldValue: string | null; newValue: string | null }[];
      expect(history.filter((e) => e.field === 'attachment').map((e) => [e.oldValue, e.newValue])).toEqual([[null, 'pic.png'], [null, 'évil.html'], ['pic.png', null], ['évil.html', null]]);
    });

    it('accepts 10 MB and rejects more, and rejects an empty file', async () => {
      const s = await space();
      const m = await s.join('Member');
      const item = await s.create(m.agent);
      await m.agent.post(`/api/v1/work-items/${item.key}/attachments`).attach('file', Buffer.alloc(10 * 1024 * 1024), 'ten.bin').expect(201);
      const big = await m.agent.post(`/api/v1/work-items/${item.key}/attachments`).attach('file', Buffer.alloc(10 * 1024 * 1024 + 1), 'big.bin').expect(413);
      expect(big.body.code).toBe('PAYLOAD_TOO_LARGE');
      await m.agent.post(`/api/v1/work-items/${item.key}/attachments`).attach('file', Buffer.alloc(0), 'empty.txt').expect(400);
      await m.agent.post(`/api/v1/work-items/${item.key}/attachments`).send({}).expect(400);
      expect((await m.agent.get(`/api/v1/work-items/${item.key}/attachments`)).body.items).toHaveLength(1);
    });

    it('refuses new attachments on an archived item', async () => {
      const s = await space();
      const m = await s.join('Member');
      const boss = await s.join('Administrator');
      const item = await s.create(m.agent);
      await boss.agent.post(`/api/v1/work-items/${item.key}/archive`).expect(200);
      expect((await m.agent.post(`/api/v1/work-items/${item.key}/attachments`).attach('file', PNG, 'a.png').expect(409)).body.code).toBe('ITEM_ARCHIVED');
    });
  });

  describe('avatar upload (US-03, P-32)', () => {
    it('stores a PNG, serves it, replaces it and removes it', async () => {
      const p = await h.person();
      const other = await h.person();
      await other.agent.get(`/api/v1/avatars/${p.id}`).expect(404);
      const me = (await p.agent.post('/api/v1/me/avatar').attach('file', PNG, 'me.png').expect(200)).body;
      expect(me.avatarUrl).toMatch(new RegExp(`^/api/v1/avatars/${p.id}\\?v=`));
      const served = await other.agent.get(me.avatarUrl).expect(200);
      expect(served.headers['content-type']).toContain('image/png');
      const first = (await h.db.selectFrom('users').select('avatar_file').where('id', '=', p.id).executeTakeFirstOrThrow()).avatar_file;
      const again = (await p.agent.post('/api/v1/me/avatar').attach('file', PNG, 'me2.png').expect(200)).body;
      expect(again.avatarUrl).not.toBe(me.avatarUrl);
      expect((await h.db.selectFrom('users').select('avatar_file').where('id', '=', p.id).executeTakeFirstOrThrow()).avatar_file).not.toBe(first);
      // Others see it in summaries too.
      await p.agent.delete('/api/v1/me/avatar').expect(204);
      await p.agent.delete('/api/v1/me/avatar').expect(204);
      expect((await p.agent.get('/api/v1/me')).body.avatarUrl).toBeNull();
      await other.agent.get(`/api/v1/avatars/${p.id}`).expect(404);
      await h.http().get(`/api/v1/avatars/${p.id}`).expect(401);
    });

    it('refuses other types, SVG, a file whose name lies, and anything over 2 MB', async () => {
      const p = await h.person();
      const svg = await p.agent.post('/api/v1/me/avatar').attach('file', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), { filename: 'a.png', contentType: 'image/png' }).expect(400);
      expect(svg.body.fieldErrors[0].field).toBe('file');
      await p.agent.post('/api/v1/me/avatar').attach('file', Buffer.from('GIF89a......'), 'a.gif').expect(400);
      const big = Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024)]);
      await p.agent.post('/api/v1/me/avatar').attach('file', big, 'big.png').expect(413);
      await p.agent.post('/api/v1/me/avatar').send({}).expect(400);
    });

    it('drops the uploaded photo when the user is deleted', async () => {
      const p = await h.person();
      await p.agent.post('/api/v1/me/avatar').attach('file', PNG, 'me.png').expect(200);
      await admin.agent.delete(`/api/v1/users/${p.id}`).expect(204);
      const row = await h.db.selectFrom('users').select(['avatar', 'avatar_file']).where('id', '=', p.id).executeTakeFirstOrThrow();
      expect(row).toEqual({ avatar: null, avatar_file: null });
    });
  });

  describe('links (WI-09)', () => {
    it('shows each of the four types in the right wording on both items, and removes from both', async () => {
      const s = await space();
      const m = await s.join('Member');
      const a = await s.create(m.agent);
      const b = await s.create(m.agent);
      const wording = async (key: string) => (await m.agent.get(`/api/v1/work-items/${key}/links`).expect(200)).body.items.map((l: { wording: string; item: { key: string } }) => [l.wording, l.item.key]);

      const pairs: [string, string][] = [['blocks', 'is_blocked_by'], ['duplicates', 'is_duplicated_by'], ['clones', 'is_cloned_by']];
      for (const [forward, inverse] of pairs) {
        const c = await s.create(m.agent);
        await m.agent.post(`/api/v1/work-items/${c.key}/links`).send({ wording: forward, targetKey: a.key }).expect(201);
        expect(await wording(c.key)).toEqual([[forward, a.key]]);
        expect((await wording(a.key)).some(([w, k]: string[]) => w === inverse && k === c.key)).toBe(true);
      }
      await m.agent.post(`/api/v1/work-items/${a.key}/links`).send({ wording: 'relates_to', targetKey: b.key }).expect(201);
      expect((await wording(b.key))).toEqual([['relates_to', a.key]]);
      // Inverse wordings store the same link the other way round.
      await m.agent.post(`/api/v1/work-items/${a.key}/links`).send({ wording: 'is_blocked_by', targetKey: b.key }).expect(201);
      expect(await wording(b.key)).toEqual([['blocks', a.key], ['relates_to', a.key]]);

      expect((await m.agent.post(`/api/v1/work-items/${b.key}/links`).send({ wording: 'relates_to', targetKey: a.key }).expect(409)).body.code).toBe('LINK_EXISTS');
      expect((await m.agent.post(`/api/v1/work-items/${a.key}/links`).send({ wording: 'blocks', targetKey: a.key }).expect(400)).body.fieldErrors[0].field).toBe('targetKey');
      await m.agent.post(`/api/v1/work-items/${a.key}/links`).send({ wording: 'nope', targetKey: b.key }).expect(400);
      await m.agent.post(`/api/v1/work-items/${a.key}/links`).send({ wording: 'blocks', targetKey: 'ZZZZ-999999' }).expect(400);

      const link = (await m.agent.get(`/api/v1/work-items/${b.key}/links`)).body.items[0];
      await m.agent.delete(`/api/v1/work-items/${b.key}/links/${link.id}`).expect(204);
      await m.agent.delete(`/api/v1/work-items/${b.key}/links/${link.id}`).expect(404);
      expect(await wording(b.key)).toEqual([['relates_to', a.key]]);
      const log = (await m.agent.get(`/api/v1/work-items/${b.key}/history`).query({ order: 'asc' })).body.items as { field: string; newValue: string | null; oldValue: string | null }[];
      expect(log.filter((e) => e.field === 'link').map((e) => e.newValue ?? `-${e.oldValue}`)).toEqual([`relates to ${a.key}`, `blocks ${a.key}`, `-blocks ${a.key}`]);
    });

    it('needs Edit to link and hides items the caller cannot see', async () => {
      const s = await space();
      const t = await space();
      const m = await s.join('Member');
      const viewer = await s.join('Viewer');
      const a = await s.create(m.agent);
      const hidden = await (async () => {
        const member = await t.join('Member');
        return t.create(member.agent);
      })();
      await viewer.agent.post(`/api/v1/work-items/${a.key}/links`).send({ wording: 'blocks', targetKey: a.key }).expect(403);
      await m.agent.post(`/api/v1/work-items/${a.key}/links`).send({ wording: 'blocks', targetKey: hidden.key }).expect(400);
      // Linked by someone who sees both, then viewed by someone who sees only one side.
      const both = await s.join('Member');
      await admin.agent.post(`/api/v1/spaces/${t.key}/members`).send({ userIds: [both.id], roleId: t.roleId('Member') }).expect(204);
      await both.agent.post(`/api/v1/work-items/${a.key}/links`).send({ wording: 'blocks', targetKey: hidden.key }).expect(201);
      expect((await m.agent.get(`/api/v1/work-items/${a.key}/links`)).body.items).toEqual([]);
      expect((await both.agent.get(`/api/v1/work-items/${a.key}/links`)).body.items).toHaveLength(1);
    });
  });

  describe('watchers (U-WAT)', () => {
    it('lets anyone who can see an item watch and stop, and Edit holders manage others', async () => {
      const s = await space();
      const m = await s.join('Member');
      const viewer = await s.join('Viewer');
      const other = await s.join('Member');
      const outsider = await h.person();
      const item = await s.create(m.agent);

      expect((await viewer.agent.post(`/api/v1/work-items/${item.key}/watchers`).send({}).expect(200)).body).toMatchObject({ count: 2, watching: true });
      await viewer.agent.post(`/api/v1/work-items/${item.key}/watchers`).send({}).expect(200);
      expect((await viewer.agent.get(`/api/v1/work-items/${item.key}`)).body).toMatchObject({ watching: true, watcherCount: 2 });
      await viewer.agent.post(`/api/v1/work-items/${item.key}/watchers`).send({ userId: other.id }).expect(403);
      await m.agent.post(`/api/v1/work-items/${item.key}/watchers`).send({ userId: outsider.id }).expect(400);
      await m.agent.post(`/api/v1/work-items/${item.key}/watchers`).send({ userId: other.id }).expect(200);
      await viewer.agent.delete(`/api/v1/work-items/${item.key}/watchers/${other.id}`).expect(403);
      await viewer.agent.delete(`/api/v1/work-items/${item.key}/watchers/${viewer.id}`).expect(204);
      await viewer.agent.delete(`/api/v1/work-items/${item.key}/watchers/${viewer.id}`).expect(204);
      await m.agent.delete(`/api/v1/work-items/${item.key}/watchers/${other.id}`).expect(204);
      expect((await m.agent.get(`/api/v1/work-items/${item.key}/watchers`)).body.items.map((u: { id: number }) => u.id)).toEqual([m.id]);
      await outsider.agent.post(`/api/v1/work-items/${item.key}/watchers`).send({}).expect(404);
    });
  });

  describe('stars and recents', () => {
    it('stars spaces and boards, repeatably, only for what the caller can see', async () => {
      const s = await space();
      const hiddenSpace = await space();
      const m = await s.join('Member');
      const space1 = (await m.agent.get(`/api/v1/spaces/${s.key}`)).body;
      const board = space1.boards[0];
      await m.agent.put(`/api/v1/me/stars/space/${space1.id}`).expect(204);
      await m.agent.put(`/api/v1/me/stars/space/${space1.id}`).expect(204);
      await m.agent.put(`/api/v1/me/stars/board/${board.id}`).expect(204);
      const stars = (await m.agent.get('/api/v1/me/stars').expect(200)).body.items;
      expect(stars.map((x: { kind: string; id: number }) => [x.kind, x.id])).toEqual([['space', space1.id], ['board', board.id]]);
      expect(stars[1]).toMatchObject({ spaceKey: s.key, boardType: 'kanban' });
      expect((await m.agent.get(`/api/v1/spaces/${s.key}`)).body.starred).toBe(true);

      const hidden = (await admin.agent.get(`/api/v1/spaces/${hiddenSpace.key}`)).body;
      await m.agent.put(`/api/v1/me/stars/space/${hidden.id}`).expect(404);
      await m.agent.put(`/api/v1/me/stars/board/${hidden.boards[0].id}`).expect(404);
      await m.agent.put(`/api/v1/me/stars/filter/999999`).expect(404);
      await m.agent.put(`/api/v1/me/stars/nonsense/1`).expect(400);

      await m.agent.delete(`/api/v1/me/stars/space/${space1.id}`).expect(204);
      await m.agent.delete(`/api/v1/me/stars/space/${space1.id}`).expect(204);
      expect((await m.agent.get('/api/v1/me/stars')).body.items).toHaveLength(1);
      // Losing access hides the star without deleting it.
      await admin.agent.delete(`/api/v1/spaces/${s.key}/members/${m.id}`).expect(204);
      expect((await m.agent.get('/api/v1/me/stars')).body.items).toEqual([]);
    });

    it('records opened items and spaces, newest first, leaving out archived items and lost access', async () => {
      const s = await space();
      const m = await s.join('Member');
      const boss = await s.join('Administrator');
      const one = await s.create(m.agent);
      const two = await s.create(m.agent);
      const three = await s.create(m.agent);
      expect((await m.agent.get('/api/v1/me/recent-items')).body.items).toEqual([]);
      for (const i of [one, two, three, one]) await m.agent.get(`/api/v1/work-items/${i.key}`).expect(200);
      const recent = (await m.agent.get('/api/v1/me/recent-items')).body.items as { key: string; status: { name: string }; spaceKey: string }[];
      expect(recent.map((r) => r.key)).toEqual([one.key, three.key, two.key]);
      expect(recent[0]).toMatchObject({ status: { name: 'To Do' }, spaceKey: s.key });
      expect((await m.agent.get('/api/v1/me/recent-items').query({ limit: 2 })).body.items).toHaveLength(2);
      await boss.agent.post(`/api/v1/work-items/${two.key}/archive`).expect(200);
      expect((await m.agent.get('/api/v1/me/recent-items')).body.items.map((r: { key: string }) => r.key)).toEqual([one.key, three.key]);

      await m.agent.get(`/api/v1/spaces/${s.key}`).expect(200);
      expect((await m.agent.get('/api/v1/me/recent-spaces')).body.items.map((r: { key: string }) => r.key)).toEqual([s.key]);
      await admin.agent.delete(`/api/v1/spaces/${s.key}/members/${m.id}`).expect(204);
      expect((await m.agent.get('/api/v1/me/recent-items')).body.items).toEqual([]);
      expect((await m.agent.get('/api/v1/me/recent-spaces')).body.items).toEqual([]);
    });

    it('keeps the latest 50 recents', async () => {
      const s = await space();
      const m = await s.join('Member');
      const keys: string[] = [];
      for (let i = 0; i < 52; i++) keys.push((await s.create(m.agent)).key);
      for (const k of keys) await m.agent.get(`/api/v1/work-items/${k}`).expect(200);
      const stored = await h.db.selectFrom('recent_items').select('work_item_id').where('user_id', '=', m.id).execute();
      expect(stored).toHaveLength(50);
      expect((await m.agent.get('/api/v1/me/recent-items')).body.items[0].key).toBe(keys[51]);
    });
  });
});
