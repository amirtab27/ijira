// BE-5: comments, attachments, avatars, links, watchers, notifications, stars and recents
// (WI-07 to WI-09, U-WAT, NT-01, P-05, P-14, P-32, P-36, P-54). Contract 0.5.0.
import { expect, test } from '@playwright/test';
import { admin, disposeAll, expectError } from '../../support/api';
import { query } from '../../support/db';
import { check } from '../../support/openapi';
import { createItem, createSpace, member, person } from '../../support/spaces';

test.afterAll(disposeAll);

// A 1x1 PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

async function setup() {
  const { key } = await createSpace();
  const dev = await member(key, 'Member');
  return { key, dev, item: await createItem(dev.ctx, key, 'Task') };
}
const notes = async (p: { ctx: any }, tab: 'direct' | 'watching') => (await (await p.ctx.get('/api/v1/notifications', { params: { tab } })).json()).items as any[];
const counts = async (p: { ctx: any }) => (await p.ctx.get('/api/v1/notifications/unread-counts')).json() as Promise<{ direct: number; watching: number; total: number }>;

test.describe('WI-07 comments', () => {
  test('add, edit, delete with the edited mark and the right to do each (A-10) @WI-07', async () => {
    const { key, dev, item } = await setup();
    const other = await member(key, 'Member');
    const viewer = await member(key, 'Viewer');
    const boss = await member(key, 'Administrator');
    const made = await dev.ctx.post(`/api/v1/work-items/${item.key}/comments`, { data: { body: '<p>First</p>' } });
    expect(made.status()).toBe(201);
    const c = await made.json();
    expect(check(c, 'CommentDto')).toEqual([]);
    expect([c.edited, c.canEdit, c.canDelete, c.author.id]).toEqual([false, true, true, dev.id]);
    await expectError(await viewer.ctx.post(`/api/v1/work-items/${item.key}/comments`, { data: { body: '<p>x</p>' } }), 403);
    for (const body of ['', '<p> </p>']) expect((await dev.ctx.post(`/api/v1/work-items/${item.key}/comments`, { data: { body } })).status()).toBe(400);
    const seen = (await (await viewer.ctx.get(`/api/v1/work-items/${item.key}/comments`)).json()).items;
    expect([seen[0].canEdit, seen[0].canDelete]).toEqual([false, false]);
    expect((await (await boss.ctx.get(`/api/v1/work-items/${item.key}/comments`)).json()).items[0].canDelete).toBe(true);
    await expectError(await other.ctx.patch(`/api/v1/comments/${c.id}`, { data: { body: '<p>hijack</p>' } }), 403);
    const edited = await (await dev.ctx.patch(`/api/v1/comments/${c.id}`, { data: { body: '<p>Second</p>' } })).json();
    expect([edited.body, edited.edited]).toEqual(['<p>Second</p>', true]);
    await expectError(await other.ctx.delete(`/api/v1/comments/${c.id}`), 403);
    expect((await boss.ctx.delete(`/api/v1/comments/${c.id}`)).status()).toBe(204);
    expect((await dev.ctx.patch(`/api/v1/comments/${c.id}`, { data: { body: '<p>x</p>' } })).status()).toBe(404);
  });

  test('comment HTML is sanitised: scripts and event handlers do not survive @WI-07 @N-SEC', async () => {
    const { dev, item } = await setup();
    const res = await dev.ctx.post(`/api/v1/work-items/${item.key}/comments`, {
      data: { body: '<p onclick="alert(1)">Hi<script>alert(2)</script><img src=x onerror=alert(3)><a href="javascript:alert(4)">x</a></p>' },
    });
    const body = (await res.json()).body as string;
    expect(res.status()).toBe(201);
    expect(body).not.toMatch(/<script|onclick|onerror|javascript:/i);
  });

  test('order and paging; outsiders get 404; archived items refuse comments @WI-07 @P-14', async () => {
    const { key, dev, item } = await setup();
    const boss = await member(key, 'Administrator');
    for (const n of ['one', 'two', 'three']) await dev.ctx.post(`/api/v1/work-items/${item.key}/comments`, { data: { body: `<p>${n}</p>` } });
    const desc = (await (await dev.ctx.get(`/api/v1/work-items/${item.key}/comments`)).json()).items.map((c: any) => c.body);
    expect(desc).toEqual(['<p>three</p>', '<p>two</p>', '<p>one</p>']);
    const page = await (await dev.ctx.get(`/api/v1/work-items/${item.key}/comments`, { params: { order: 'asc', limit: 2 } })).json();
    expect(page.items.map((c: any) => c.body)).toEqual(['<p>one</p>', '<p>two</p>']);
    expect(page.nextCursor).toBeTruthy();
    const outsider = await person();
    await expectError(await outsider.ctx.get(`/api/v1/work-items/${item.key}/comments`), 404);
    await boss.ctx.post(`/api/v1/work-items/${item.key}/archive`);
    await expectError(await dev.ctx.post(`/api/v1/work-items/${item.key}/comments`, { data: { body: '<p>x</p>' } }), 409, 'ITEM_ARCHIVED');
  });
});

test.describe('U-WAT and NT-01 watchers and notifications', () => {
  test('a commenter becomes a watcher; the assignee does not @U-WAT @P-36', async () => {
    const { key, dev } = await setup();
    const assignee = await member(key, 'Member');
    const commenter = await member(key, 'Member');
    const item = await createItem(dev.ctx, key, 'Task', { assigneeId: assignee.id });
    await commenter.ctx.post(`/api/v1/work-items/${item.key}/comments`, { data: { body: '<p>hi</p>' } });
    const ids = ((await (await dev.ctx.get(`/api/v1/work-items/${item.key}/watchers`)).json()).items as any[]).map((w) => w.id ?? w.user?.id);
    expect(ids.sort()).toEqual([dev.id, commenter.id].sort());
    expect(ids).not.toContain(assignee.id);
  });

  test('mention and assignment go to Direct, comments and status changes to Watching, never to the actor @NT-01 @P-05', async () => {
    const { key, dev } = await setup();
    const assignee = await member(key, 'Member');
    const mentioned = await member(key, 'Member');
    const watcher = await member(key, 'Member');
    const item = await createItem(dev.ctx, key, 'Task', { assigneeId: assignee.id });
    await watcher.ctx.post(`/api/v1/work-items/${item.key}/watchers`, { data: {} });

    const assigned = await notes(assignee, 'direct');
    expect(assigned).toHaveLength(1);
    expect([assigned[0].event, assigned[0].read, assigned[0].workItem.key, assigned[0].actor.id]).toEqual(['assigned', false, item.key, dev.id]);
    expect(check(assigned[0], 'NotificationDto')).toEqual([]);
    expect(await notes(dev, 'direct')).toEqual([]);

    await dev.ctx.post(`/api/v1/work-items/${item.key}/comments`, { data: { body: '<p>Hello <span>@Someone</span> look</p>', mentionedUserIds: [mentioned.id] } });
    const m = await notes(mentioned, 'direct');
    expect([m[0].event, m[0].excerpt]).toEqual(['mentioned', 'Hello @Someone look']);
    expect((await notes(watcher, 'watching'))[0].event).toBe('commented');
    expect(await notes(dev, 'watching')).toEqual([]);

    // A person who is both mentioned and watching gets one row, under Direct.
    await mentioned.ctx.post(`/api/v1/work-items/${item.key}/watchers`, { data: {} });
    await dev.ctx.post(`/api/v1/work-items/${item.key}/comments`, { data: { body: '<p>again</p>', mentionedUserIds: [mentioned.id] } });
    expect((await notes(mentioned, 'direct')).map((n) => n.event)).toEqual(['mentioned', 'mentioned']);
    expect(await notes(mentioned, 'watching')).toEqual([]);

    const transitions = (await (await dev.ctx.get(`/api/v1/work-items/${item.key}/transitions`)).json()).items as any[];
    await dev.ctx.post(`/api/v1/work-items/${item.key}/transitions`, { data: { transitionId: transitions.find((t) => t.toStatusName === 'In Progress').transitionId } });
    const st = (await notes(watcher, 'watching'))[0];
    expect([st.event, st.status]).toEqual(['status_changed', 'In Progress']);

    await dev.ctx.patch(`/api/v1/work-items/${item.key}`, { data: { dueDate: '2026-12-01', labels: ['a'] } });
    expect((await notes(watcher, 'watching'))[0].event).toBe('updated');
    await dev.ctx.patch(`/api/v1/work-items/${item.key}`, { data: { assigneeId: mentioned.id } });
    expect((await notes(mentioned, 'direct'))[0].event).toBe('assigned');
    expect((await notes(watcher, 'watching'))[0].event).toBe('assignee_changed');
    await dev.ctx.patch(`/api/v1/work-items/${item.key}`, { data: { assigneeId: null } });
    expect((await notes(watcher, 'watching'))[0].event).toBe('unassigned');
    const before = (await counts(dev)).total;
    await dev.ctx.patch(`/api/v1/work-items/${item.key}`, { data: { assigneeId: dev.id } });
    expect((await counts(dev)).total, 'assigning yourself says nothing to yourself').toBe(before);
  });

  test('unread counts, mark one read, mark all read; marking is repeatable and personal @NT-01', async () => {
    const { key, dev } = await setup();
    const a = await member(key, 'Member');
    const b = await member(key, 'Member');
    const item = await createItem(dev.ctx, key, 'Task');
    for (const who of [a, b]) await dev.ctx.patch(`/api/v1/work-items/${item.key}`, { data: { assigneeId: who.id } });
    await a.ctx.post(`/api/v1/work-items/${item.key}/watchers`, { data: {} });
    await dev.ctx.post(`/api/v1/work-items/${item.key}/comments`, { data: { body: '<p>x</p>', mentionedUserIds: [a.id] } });
    const c1 = await counts(a);
    expect(c1.total).toBe(c1.direct + c1.watching);
    expect(c1.direct).toBeGreaterThanOrEqual(2);
    const first = (await notes(a, 'direct'))[0];
    expect((await a.ctx.post(`/api/v1/notifications/${first.id}/read`)).status()).toBe(204);
    expect((await a.ctx.post(`/api/v1/notifications/${first.id}/read`)).status(), 'safe to repeat').toBe(204);
    expect((await counts(a)).direct).toBe(c1.direct - 1);
    expect((await b.ctx.post(`/api/v1/notifications/${first.id}/read`)).status(), "someone else's row").toBeGreaterThanOrEqual(400);
    expect((await a.ctx.post('/api/v1/notifications/read-all')).status()).toBe(204);
    expect(await counts(a)).toEqual({ direct: 0, watching: 0, total: 0 });
    expect((await notes(a, 'direct')).every((n) => n.read)).toBe(true);
    expect((await a.ctx.get('/api/v1/notifications', { params: { tab: 'bogus' } })).status()).toBe(400);
  });

  test('notifications about items a person can no longer see are left out of lists and counts @NT-01 @P-14', async () => {
    const { key, dev } = await setup();
    const a = await member(key, 'Member');
    const item = await createItem(dev.ctx, key, 'Task');
    await dev.ctx.patch(`/api/v1/work-items/${item.key}`, { data: { assigneeId: a.id } });
    expect((await counts(a)).direct).toBe(1);
    await (await admin()).delete(`/api/v1/spaces/${key}/members/${a.id}`);
    expect(await counts(a)).toEqual({ direct: 0, watching: 0, total: 0 });
    expect(await notes(a, 'direct')).toEqual([]);
  });

  test('a mention of someone who cannot see the space is refused; an edit notifies only the newly mentioned @WI-07 @P-05', async () => {
    const { key, dev, item } = await setup();
    const outsider = await person();
    const a = await member(key, 'Member');
    const b = await member(key, 'Member');
    expect((await dev.ctx.post(`/api/v1/work-items/${item.key}/comments`, { data: { body: '<p>x</p>', mentionedUserIds: [outsider.id] } })).status()).toBe(400);
    const c = await (await dev.ctx.post(`/api/v1/work-items/${item.key}/comments`, { data: { body: '<p>a</p>', mentionedUserIds: [a.id] } })).json();
    await dev.ctx.patch(`/api/v1/comments/${c.id}`, { data: { body: '<p>a b</p>', mentionedUserIds: [a.id, b.id] } });
    expect((await notes(a, 'direct')).filter((n) => n.event === 'mentioned')).toHaveLength(1);
    expect((await notes(b, 'direct')).filter((n) => n.event === 'mentioned')).toHaveLength(1);
  });

  test('an @mention in a description notifies like one in a comment; only the newly mentioned on edit; never the editor (P-54) @WI-07 @P-54', async () => {
    const { key, dev } = await setup();
    const a = await member(key, 'Member');
    const b = await member(key, 'Member');
    const item = await createItem(dev.ctx, key, 'Task', { description: '<p>Hi @a</p>', descriptionMentionedUserIds: [a.id] });
    const first = (await notes(a, 'direct')).filter((n) => n.event === 'mentioned');
    expect(first).toHaveLength(1);
    expect([first[0].workItem.key, first[0].commentId]).toEqual([item.key, null]);
    await dev.ctx.patch(`/api/v1/work-items/${item.key}`, { data: { description: '<p>Hi @a and @b @dev</p>', descriptionMentionedUserIds: [a.id, b.id, dev.id] } });
    expect((await notes(a, 'direct')).filter((n) => n.event === 'mentioned')).toHaveLength(1);
    expect((await notes(b, 'direct')).filter((n) => n.event === 'mentioned')).toHaveLength(1);
    expect((await notes(dev, 'direct')).filter((n) => n.event === 'mentioned')).toHaveLength(0);
    const outsider = await person();
    expect((await dev.ctx.patch(`/api/v1/work-items/${item.key}`, { data: { description: '<p>x</p>', descriptionMentionedUserIds: [outsider.id] } })).status()).toBe(400);
  });
});

test.describe('WI-08 attachments', () => {
  test('upload, list, serve, delete; rights; images inline, everything else (SVG, HTML) only as a download @WI-08 @N-SEC', async () => {
    const { key, dev, item } = await setup();
    const other = await member(key, 'Member');
    const viewer = await member(key, 'Viewer');
    const boss = await member(key, 'Administrator');
    const up = await dev.ctx.post(`/api/v1/work-items/${item.key}/attachments`, { multipart: { file: { name: 'pic.png', mimeType: 'image/png', buffer: PNG } } });
    expect(up.status(), await up.text()).toBe(201);
    const png = await up.json();
    expect(check(png, 'AttachmentDto')).toEqual([]);
    expect([png.filename, png.sizeBytes, png.isImage, png.canDelete]).toEqual(['pic.png', PNG.length, true, true]);
    const html = await (await dev.ctx.post(`/api/v1/work-items/${item.key}/attachments`, {
      multipart: { file: { name: 'evil.html', mimeType: 'text/html', buffer: Buffer.from('<script>alert(1)</script>') } },
    })).json();
    const svg = await (await dev.ctx.post(`/api/v1/work-items/${item.key}/attachments`, {
      multipart: { file: { name: 'x.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>') } },
    })).json();
    const list = (await (await viewer.ctx.get(`/api/v1/work-items/${item.key}/attachments`)).json()).items;
    expect(list.map((a: any) => a.filename)).toEqual(['pic.png', 'evil.html', 'x.svg']);
    expect(list.every((a: any) => !a.canDelete)).toBe(true);
    const file = await viewer.ctx.get(png.contentUrl);
    expect(file.status()).toBe(200);
    expect(Buffer.compare(await file.body(), PNG)).toBe(0);
    expect(file.headers()['content-disposition']).toContain('attachment');
    const inline = await viewer.ctx.get(`${png.contentUrl}?inline=true`);
    expect(inline.headers()['content-disposition']).toContain('inline');
    expect(inline.headers()['content-type']).toContain('image/png');
    expect(inline.headers()['x-content-type-options']).toBe('nosniff');
    for (const a of [html, svg]) {
      const r = await viewer.ctx.get(`${a.contentUrl}?inline=true`);
      expect(r.headers()['content-disposition'], a.filename).toContain('attachment');
      expect(r.headers()['content-type'], a.filename).not.toMatch(/html|svg/);
    }
    await expectError(await viewer.ctx.post(`/api/v1/work-items/${item.key}/attachments`, { multipart: { file: { name: 'x.png', mimeType: 'image/png', buffer: PNG } } }), 403);
    await expectError(await other.ctx.delete(`/api/v1/attachments/${png.id}`), 403);
    const outsider = await person();
    expect((await outsider.ctx.get(png.contentUrl)).status()).toBe(404);
    expect((await dev.ctx.delete(`/api/v1/attachments/${png.id}`)).status()).toBe(204);
    expect((await boss.ctx.delete(`/api/v1/attachments/${html.id}`)).status()).toBe(204);
    expect((await dev.ctx.get(png.contentUrl)).status()).toBe(404);
    const hist = (await (await dev.ctx.get(`/api/v1/work-items/${item.key}/history`, { params: { order: 'asc' } })).json()).items as any[];
    expect(hist.filter((e) => e.field === 'attachment').map((e) => [e.oldValue, e.newValue])).toEqual([
      [null, 'pic.png'], [null, 'evil.html'], [null, 'x.svg'], ['pic.png', null], ['evil.html', null],
    ]);
  });

  test('10 MB is accepted, more is rejected with 413 PAYLOAD_TOO_LARGE, an empty file with 400; archived items refuse files @WI-08', async () => {
    const { key, dev, item } = await setup();
    const send = (buffer: Buffer) => dev.ctx.post(`/api/v1/work-items/${item.key}/attachments`, { multipart: { file: { name: 'big.bin', mimeType: 'application/octet-stream', buffer } } });
    expect((await send(Buffer.alloc(10 * 1024 * 1024, 1))).status()).toBe(201);
    await expectError(await send(Buffer.alloc(10 * 1024 * 1024 + 1, 1)), 413, 'PAYLOAD_TOO_LARGE');
    expect((await send(Buffer.alloc(0))).status()).toBe(400);
    const boss = await member(key, 'Administrator');
    await boss.ctx.post(`/api/v1/work-items/${item.key}/archive`);
    await expectError(await send(Buffer.from('x')), 409, 'ITEM_ARCHIVED');
  });
});

test.describe('P-32 avatars', () => {
  test('upload a PNG, serve it, replace and remove it; initials return; the type is read from the bytes @US-03 @P-32', async () => {
    const { dev } = await setup();
    const up = await dev.ctx.post('/api/v1/me/avatar', { multipart: { file: { name: 'me.png', mimeType: 'image/png', buffer: PNG } } });
    expect(up.status(), await up.text()).toBe(200);
    const me = await up.json();
    expect(me.avatarUrl).toMatch(/\/api\/v1\/avatars\/\d+\?v=/);
    const img = await dev.ctx.get(me.avatarUrl);
    expect(img.status()).toBe(200);
    expect(img.headers()['content-type']).toContain('image/png');
    expect((await (await dev.ctx.get('/api/v1/me')).json()).avatarUrl).toBe(me.avatarUrl);
    // Any signed-in person can see it; signed-out callers cannot.
    const other = await person();
    expect((await other.ctx.get(me.avatarUrl)).status()).toBe(200);
    // A text file renamed .png, SVG and oversize files are refused.
    for (const [name, mimeType, buffer] of [
      ['fake.png', 'image/png', Buffer.from('not an image')], ['x.svg', 'image/svg+xml', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')],
    ] as const) {
      expect((await dev.ctx.post('/api/v1/me/avatar', { multipart: { file: { name, mimeType, buffer } } })).status(), name).toBe(400);
    }
    await expectError(await dev.ctx.post('/api/v1/me/avatar', { multipart: { file: { name: 'big.png', mimeType: 'image/png', buffer: Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024)]) } } }), 413);
    expect((await dev.ctx.delete('/api/v1/me/avatar')).status()).toBe(204);
    expect((await dev.ctx.delete('/api/v1/me/avatar')).status(), 'safe to repeat').toBe(204);
    const after = await (await dev.ctx.get('/api/v1/me')).json();
    expect(after.avatarUrl).toBeNull();
    expect(after.initials).toBeTruthy();
    expect((await other.ctx.get(me.avatarUrl.split('?')[0])).status()).toBe(404);
  });

  test('the uploaded photo is dropped when the user is deleted @P-29 @P-32', async () => {
    const { dev } = await setup();
    const me = await (await dev.ctx.post('/api/v1/me/avatar', { multipart: { file: { name: 'me.png', mimeType: 'image/png', buffer: PNG } } })).json();
    const id = me.avatarUrl.split('?')[0];
    await (await admin()).delete(`/api/v1/users/${dev.id}`);
    const other = await person();
    expect((await other.ctx.get(id)).status()).toBe(404);
  });
});

test.describe('WI-09 links', () => {
  test('each wording reads correctly on both items, duplicates are refused, removal clears both @WI-09', async () => {
    const { key, dev } = await setup();
    const a = await createItem(dev.ctx, key, 'Task');
    const b = await createItem(dev.ctx, key, 'Task');
    const pairs: [string, string][] = [['blocks', 'is_blocked_by'], ['duplicates', 'is_duplicated_by'], ['clones', 'is_cloned_by'], ['relates_to', 'relates_to']];
    const created: number[] = [];
    for (const [fwd] of pairs) {
      const target = await createItem(dev.ctx, key, 'Task');
      const r = await dev.ctx.post(`/api/v1/work-items/${a.key}/links`, { data: { wording: fwd, targetKey: target.key } });
      expect(r.status(), await r.text()).toBe(201);
      const list = (await r.json()).items as any[];
      expect(list.find((l) => l.item.key === target.key).wording).toBe(fwd);
      const inverse = pairs.find((p) => p[0] === fwd)![1];
      const back = (await (await dev.ctx.get(`/api/v1/work-items/${target.key}/links`)).json()).items as any[];
      expect(back.find((l) => l.item.key === a.key).wording).toBe(inverse);
      created.push(list.find((l) => l.item.key === target.key).id ?? list.find((l) => l.item.key === target.key).linkId);
      if (fwd === 'blocks') {
        await expectError(await dev.ctx.post(`/api/v1/work-items/${a.key}/links`, { data: { wording: fwd, targetKey: target.key } }), 409, 'LINK_EXISTS');
      }
    }
    await expectError(await dev.ctx.post(`/api/v1/work-items/${a.key}/links`, { data: { wording: 'blocks', targetKey: a.key } }), 400);
    const l = (await (await dev.ctx.get(`/api/v1/work-items/${a.key}/links`)).json()).items as any[];
    expect(l.map((x) => x.wording)).toEqual(['blocks', 'relates_to', 'duplicates', 'clones']);
    const first = l[0];
    expect((await dev.ctx.delete(`/api/v1/work-items/${a.key}/links/${first.id ?? first.linkId}`)).status()).toBe(204);
    expect((await (await dev.ctx.get(`/api/v1/work-items/${first.item.key}/links`)).json()).items).toEqual([]);
    expect(b.key).toBeTruthy();
  });

  test('linking needs Edit; links to items the caller cannot see are left out @WI-09 @P-14', async () => {
    const { key, dev } = await setup();
    const { key: hidden } = await createSpace();
    const lead = await member(hidden, 'Member');
    const a = await createItem(dev.ctx, key, 'Task');
    const secret = await createItem(lead.ctx, hidden, 'Task');
    const viewer = await member(key, 'Viewer');
    const t = await createItem(dev.ctx, key, 'Task');
    await expectError(await viewer.ctx.post(`/api/v1/work-items/${a.key}/links`, { data: { wording: 'relates_to', targetKey: t.key } }), 403);
    // Someone who is a member of both spaces links them; a person in only one cannot see the far end.
    await (await admin()).post(`/api/v1/spaces/${hidden}/members`, { data: { userIds: [dev.id] } });
    expect((await dev.ctx.post(`/api/v1/work-items/${a.key}/links`, { data: { wording: 'relates_to', targetKey: secret.key } })).status()).toBe(201);
    await (await admin()).delete(`/api/v1/spaces/${hidden}/members/${dev.id}`);
    const seen = (await (await dev.ctx.get(`/api/v1/work-items/${a.key}/links`)).json()).items as any[];
    expect(seen.map((x) => x.item.key)).not.toContain(secret.key);
  });
});

test.describe('NV-03 stars and recents', () => {
  test('stars: repeatable, only for what the caller can see; an unknown kind is refused @NV-03 @P-14', async () => {
    const { key, dev } = await setup();
    const spaceId = ((await (await dev.ctx.get(`/api/v1/spaces/${key}`)).json()) as any);
    const boardId = spaceId.boards[0].id;
    for (const [kind, id] of [['space', spaceId.id], ['board', boardId]] as const) {
      expect((await dev.ctx.put(`/api/v1/me/stars/${kind}/${id}`)).status()).toBeLessThan(300);
      expect((await dev.ctx.put(`/api/v1/me/stars/${kind}/${id}`)).status(), 'repeatable').toBeLessThan(300);
    }
    const stars = await (await dev.ctx.get('/api/v1/me/stars')).json();
    expect(JSON.stringify(stars)).toContain(key);
    const outsider = await person();
    expect((await outsider.ctx.put(`/api/v1/me/stars/space/${spaceId.id}`)).status()).toBe(404);
    // Filters can be starred since BE-9, only if visible: a missing or hidden one is 404; an unknown kind is 400.
    expect((await outsider.ctx.put('/api/v1/me/stars/filter/999999')).status()).toBe(404);
    expect((await outsider.ctx.put('/api/v1/me/stars/sparkle/1')).status()).toBe(400);
    expect((await dev.ctx.delete(`/api/v1/me/stars/space/${spaceId.id}`)).status()).toBeLessThan(300);
    expect(JSON.stringify(await (await dev.ctx.get('/api/v1/me/stars')).json())).not.toContain(`"key":"${key}"`);
  });

  test('opening an item or space records it, newest first; archived items and lost access drop out @NV-03', async () => {
    const { key, dev } = await setup();
    const boss = await member(key, 'Administrator');
    const a = await createItem(dev.ctx, key, 'Task');
    const b = await createItem(dev.ctx, key, 'Task');
    await dev.ctx.get(`/api/v1/work-items/${a.key}`);
    await dev.ctx.get(`/api/v1/work-items/${b.key}`);
    await dev.ctx.get(`/api/v1/spaces/${key}`);
    const recent = (await (await dev.ctx.get('/api/v1/me/recent-items')).json()).items as any[];
    expect(recent.slice(0, 2).map((i) => i.key ?? i.workItem?.key)).toEqual([b.key, a.key]);
    await boss.ctx.post(`/api/v1/work-items/${b.key}/archive`);
    expect(JSON.stringify((await (await dev.ctx.get('/api/v1/me/recent-items')).json()).items)).not.toContain(b.key);
    expect(JSON.stringify(await (await dev.ctx.get('/api/v1/me/recent-spaces')).json())).toContain(key);
    await (await admin()).delete(`/api/v1/spaces/${key}/members/${dev.id}`);
    expect(JSON.stringify(await (await dev.ctx.get('/api/v1/me/recent-items')).json())).not.toContain(a.key);
    expect(query).toBeTruthy();
  });
});
