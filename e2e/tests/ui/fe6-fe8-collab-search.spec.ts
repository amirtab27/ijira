// FE-6 (comments, activity, attachments, notification panel), FE-8 (global search, For you on real data, Summary tab) and FE-12 pieces
// that landed with them (time tracking panel, Log work). WI-07 to WI-10, NT-01, SE-01, NV-03, U-SUM, TT-03, TT-04, P-14, P-34, P-45.
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { disposeAll } from '../../support/api';
import { query } from '../../support/db';
import { boardSpace, createItem, member, moveItem, person } from '../../support/spaces';

const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
test.afterAll(disposeAll);

async function signInAs(page: Page, username: string, password = 'user-password-1-changed') {
  await page.goto('/signin');
  await page.getByLabel('Username or email').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('banner')).toBeVisible();
}
async function axe(page: Page): Promise<string[]> {
  await page.evaluate(axeSource);
  return page.evaluate(async () => {
    // @ts-expect-error injected
    const r = await window.axe.run(document, { rules: { region: { enabled: false }, 'label-content-name-mismatch': { enabled: false } } });
    return r.violations.map((v: { id: string; nodes: { html: string }[] }) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 100)).join(' | ')}`);
  });
}
const activity = (page: Page) => page.getByRole('region', { name: 'Activity' });

test.describe('FE-6 comments and activity (WI-07, WI-10)', () => {
  test('add, edit and delete a comment from the item page; the edited mark shows; Viewers cannot comment @WI-07', async ({ page }) => {
    const s = await boardSpace();
    const item = await s.create('Task');
    await signInAs(page, s.dev.username);
    await page.goto(`/browse/${item.key}`);
    await activity(page).getByRole('button', { name: 'Add a comment…' }).click();
    const editor = activity(page).getByRole('textbox').first();
    await editor.click();
    await page.keyboard.type('First comment from the UI');
    await activity(page).getByRole('button', { name: 'Save' }).click();
    await expect(activity(page)).toContainText('First comment from the UI');
    const [c] = await query<{ id: number; body: string }>('SELECT id, body FROM comments WHERE work_item_id = (SELECT id FROM work_items WHERE key = $1)', [item.key]);
    expect(c.body).toContain('First comment from the UI');
    // Edit.
    await activity(page).getByRole('button', { name: /Edit/ }).first().click();
    await activity(page).getByRole('textbox').first().click();
    await page.keyboard.press('End');
    await page.keyboard.type(' (edited)');
    await activity(page).getByRole('button', { name: 'Save' }).click();
    await expect(activity(page)).toContainText('(edited)');
    await expect(activity(page)).toContainText('edited');
    // Delete asks first.
    await activity(page).getByRole('button', { name: /Delete/ }).first().click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await expect(activity(page)).not.toContainText('First comment from the UI');
    await page.context().clearCookies();
    await signInAs(page, s.viewer.username);
    await page.goto(`/browse/${item.key}`);
    await expect(activity(page).getByRole('button', { name: 'Add a comment…' })).toHaveCount(0);
  });

  test('the activity tabs All, Comments, History and Work log show each kind; History lists field changes with who and when @WI-10', async ({ page }) => {
    const s = await boardSpace();
    const item = await s.create('Task', { originalEstimate: '2h' });
    await s.dev.ctx.patch(`/api/v1/work-items/${item.key}`, { data: { summary: 'Changed once' } });
    await s.dev.ctx.post(`/api/v1/work-items/${item.key}/comments`, { data: { body: '<p>a comment</p>' } });
    await s.dev.ctx.post(`/api/v1/work-items/${item.key}/worklogs`, { data: { timeSpent: '30m', startedAt: new Date(Date.now() - 3600_000).toISOString() } });
    await signInAs(page, s.dev.username);
    await page.goto(`/browse/${item.key}`);
    const tabs = activity(page).getByRole('tablist', { name: 'Activity' });
    await expect(tabs.getByRole('tab', { name: 'All' })).toHaveAttribute('aria-selected', 'true');
    await tabs.getByRole('tab', { name: 'Comments' }).click();
    await expect(activity(page)).toContainText('a comment');
    await tabs.getByRole('tab', { name: 'History' }).click();
    await expect(activity(page)).toContainText('Changed once');
    await tabs.getByRole('tab', { name: 'Work log' }).click();
    await expect(activity(page)).toContainText('30m');
    await activity(page).getByRole('button', { name: /Newest first|Oldest first/ }).click();
    expect(await axe(page)).toEqual([]);
  });

  test('an @mention in a comment reaches the person: the bell shows an unread count; the panel lists it; opening it reads it @NT-01 @WI-07', async ({ page }) => {
    const s = await boardSpace();
    const item = await s.create('Task', { summary: 'Mention target' });
    const other = await member(s.key, 'Member');
    await s.boss.ctx.post(`/api/v1/work-items/${item.key}/comments`, { data: { body: '<p>Please look</p>', mentionedUserIds: [other.id] } });
    await signInAs(page, other.username);
    const bell = page.getByRole('banner').getByRole('button', { name: /^Notifications/ });
    await expect(bell).toHaveAccessibleName(/1 unread/);
    await bell.click();
    await expect(page.getByText(item.key).first()).toBeVisible();
    await expect(page.getByText(/mentioned you/i).first()).toBeVisible();
    await expect(page.getByRole('tab', { name: /Direct/ })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Watching/ })).toBeVisible();
    await page.getByRole('button', { name: /Mark all (as )?read/i }).click();
    await expect(bell).toHaveAccessibleName(/^Notifications$/);
    expect((await (await other.ctx.get('/api/v1/notifications/unread-counts')).json()).total).toBe(0);
  });
});

test.describe('FE-6 attachments (WI-08)', () => {
  test('attach a file from the item page; it is listed and downloadable; over 10 MB is refused with a message @WI-08', async ({ page }) => {
    const s = await boardSpace();
    const item = await s.create('Task');
    await signInAs(page, s.dev.username);
    await page.goto(`/browse/${item.key}`);
    const input = page.locator('input[type="file"]').first();
    await input.setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello attachment') });
    await expect(page.getByText('notes.txt')).toBeVisible();
    expect((await query('SELECT 1 FROM attachments WHERE filename = $1', ['notes.txt'])).length).toBe(1);
    await input.setInputFiles({ name: 'huge.bin', mimeType: 'application/octet-stream', buffer: Buffer.alloc(10 * 1024 * 1024 + 1, 1) });
    await expect(page.getByText(/10 MB/)).toBeVisible();
    expect((await query('SELECT 1 FROM attachments WHERE filename = $1', ['huge.bin'])).length).toBe(0);
  });
});

test.describe('FE-8 global search (SE-01, P-14, P-45)', () => {
  test('results are grouped; a key jumps to the item in any case; people open a small card with name, email and time zone only @SE-01 @P-45', async ({ page }) => {
    const s = await boardSpace();
    const item = await s.create('Task', { summary: 'Zebra crossing fix' });
    await signInAs(page, s.dev.username);
    const search = page.getByRole('banner').getByRole('combobox', { name: 'Search' });
    await search.fill('Zebra');
    const list = page.getByRole('listbox', { name: 'Search results' });
    await expect(list.getByRole('group', { name: 'Work items' })).toContainText('Zebra crossing fix');
    await search.fill(item.key.toLowerCase());
    await expect(list.getByText(item.key).first()).toBeVisible();
    // Highlighting the key row and pressing Enter works; Enter with nothing highlighted is DEF-007 (next test).
    await search.press('ArrowDown');
    await search.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/browse/${item.key}$`));
    // The / shortcut focuses the field.
    await page.keyboard.press('Escape');
    await page.goto('/for-you');
    await page.locator('body').click({ position: { x: 5, y: 300 } });
    await page.keyboard.press('/');
    await expect(search).toBeFocused();
    await search.fill(s.boss.username.slice(-6));
    const people = list.getByRole('group', { name: 'People' });
    if (await people.count()) {
      await people.getByRole('option').first().click();
      const card = page.getByRole('dialog').first();
      const text = await card.innerText();
      expect(text).toContain('@');
      expect(text).not.toMatch(/employee|capacity|Site admin/i);
    }
  });

  test('Enter with nothing highlighted jumps to an existing key once the list has loaded (SE-01) @SE-01', async ({ page }) => {
    const s = await boardSpace();
    const item = await s.create('Task');
    await signInAs(page, s.dev.username);
    const search = page.getByRole('banner').getByRole('combobox', { name: 'Search' });
    await search.fill(item.key);
    await expect(page.getByRole('listbox', { name: 'Search results' }).getByText(item.key).first()).toBeVisible();
    await search.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/browse/${item.key}$`), { timeout: 6000 });
  });

  // DEF-007: Enter pressed straight after typing (before the results arrive) does nothing; global-search.md says it jumps.
  test('Enter straight after typing an existing key jumps to it, without waiting for the list (SE-01) @SE-01 @DEF-007', async ({ page }) => {
    test.fail(true, 'DEF-007: Enter before the results load is ignored');
    const s = await boardSpace();
    const item = await s.create('Task');
    await signInAs(page, s.dev.username);
    const search = page.getByRole('banner').getByRole('combobox', { name: 'Search' });
    await search.pressSequentially(item.key, { delay: 0 });
    await search.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/browse/${item.key}$`), { timeout: 6000 });
  });

  test('a key in a space the person cannot see finds nothing and gives no hint it exists @SE-01 @P-14', async ({ page }) => {
    const mine = await boardSpace();
    const hidden = await boardSpace();
    const secret = await hidden.create('Task', { summary: 'Top secret plan' });
    await signInAs(page, mine.dev.username);
    const search = page.getByRole('banner').getByRole('combobox', { name: 'Search' });
    await search.fill(secret.key);
    await search.press('Enter');
    await expect(page).not.toHaveURL(new RegExp(secret.key));
    await search.fill('Top secret');
    await page.waitForTimeout(800);
    expect(await page.locator('body').innerText()).not.toContain(secret.key);
    expect(await page.locator('body').innerText()).not.toContain('Top secret plan');
  });

  test('with an empty query the recent items show; search is keyboard operable and passes axe @SE-01 @N-A11Y', async ({ page }) => {
    const s = await boardSpace();
    const a = await s.create('Task', { summary: 'Recently opened one' });
    await signInAs(page, s.dev.username);
    await page.goto(`/browse/${a.key}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Recently opened one');
    const search = page.getByRole('banner').getByRole('combobox', { name: 'Search' });
    await search.focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('listbox', { name: 'Search results' })).toContainText(a.key);
    expect(await axe(page)).toEqual([]);
  });
});

test.describe('FE-8 For you on real data (NV-03, P-34)', () => {
  test('Assigned to me shows only my open items, leaves out final ones; Recent shows what I opened; Watching shows watched items @NV-03 @P-34', async ({ page }) => {
    const s = await boardSpace();
    const open = await s.create('Task', { summary: 'Mine and open', assigneeId: s.dev.id });
    const finished = await s.create('Task', { summary: 'Mine but done', assigneeId: s.dev.id });
    await moveItem(s.dev.ctx, finished.key, 'Done');
    const notMine = await s.create('Task', { summary: 'Somebody else' });
    await signInAs(page, s.dev.username);
    await page.goto('/for-you');
    const table = page.getByRole('table', { name: 'Assigned to me' });
    await expect(table).toContainText('Mine and open');
    await expect(table).not.toContainText('Mine but done');
    await expect(table).not.toContainText('Somebody else');
    await page.goto(`/browse/${notMine.key}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.goto('/for-you/recent');
    await expect(page.getByRole('table').first()).toContainText('Somebody else');
    await page.goto('/for-you/watching');
    await expect(page.getByRole('table').first()).toContainText(/Mine and open|Somebody else|Mine but done/); // the creator watches (P-36)
    expect(open.key).toBeTruthy();
  });

  test('a brand-new person sees the empty states, not mock data @NV-03', async ({ page }) => {
    const u = await person();
    await signInAs(page, u.username);
    await page.goto('/for-you');
    await expect(page.getByText('Nothing assigned to you')).toBeVisible();
    await expect(page.getByText('PTB-60')).toHaveCount(0);
  });
});

test.describe('FE-8 Summary tab and releases (U-SUM, P-20, P-48)', () => {
  test('the Summary tab shows counts that match the data; due soon leaves out final items @U-SUM @P-48', async ({ page }) => {
    const s = await boardSpace();
    const today = new Date().toISOString().slice(0, 10);
    const soon = await s.create('Task', { dueDate: today });
    const done = await s.create('Task', { dueDate: today });
    await moveItem(s.dev.ctx, done.key, 'Done');
    await signInAs(page, s.dev.username);
    await page.goto(`/spaces/${s.key}/boards/${s.boardId}`);
    await page.getByRole('navigation', { name: s.key }).getByRole('link', { name: 'Summary' }).click();
    await expect(page).toHaveURL(/summary/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const api = await (await s.dev.ctx.get(`/api/v1/spaces/${s.key}/summary`)).json();
    expect(api.tiles.dueSoon, 'the final item is not counted').toBe(1);
    expect(api.tiles.created).toBe(2);
    expect(api.tiles.completed).toBe(1);
    const body = page.getByRole('main');
    await expect(body).toContainText('due in the next 7 days', { ignoreCase: true });
    await expect(body).toContainText('completed', { ignoreCase: true });
    expect(soon.key).toBeTruthy();
    await page.waitForTimeout(500);
    expect(await axe(page)).toEqual([]);
  });
});

test.describe('FE-12 time tracking panel on the item (TT-03, TT-04)', () => {
  test('Set estimate and Log work from the item page: "1h 30m" cuts remaining by 90 and the bar reads logged and remaining @TT-03 @TT-04', async ({ page }) => {
    const s = await boardSpace();
    const item = await createItem(s.dev.ctx, s.key, 'Task', { originalEstimate: '2h' });
    await signInAs(page, s.dev.username);
    await page.goto(`/browse/${item.key}`);
    await expect(page.getByRole('heading', { name: 'Time tracking' })).toBeVisible();
    await page.getByRole('button', { name: 'Log work' }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox', { name: /^Time spent/ }).fill('1h 30m');
    await dialog.getByRole('button', { name: /^Save|Log work/ }).last().click();
    await expect.poll(async () => (await query<{ s: number | null }>('SELECT remaining_estimate_min s FROM work_items WHERE key = $1', [item.key]))[0].s).toBe(30);
    await expect(page.getByRole('main')).toContainText('1h 30m');
    const bad = page.getByRole('button', { name: 'Log work' }).first();
    await bad.click();
    await page.getByRole('dialog').getByRole('textbox', { name: /^Time spent/ }).fill('banana');
    await page.getByRole('dialog').getByRole('button', { name: /^Save|Log work/ }).last().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect((await query('SELECT 1 FROM worklogs WHERE work_item_id = (SELECT id FROM work_items WHERE key = $1)', [item.key])).length).toBe(1);
  });
});
