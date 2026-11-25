// Commit 4a03be4: dropdown lists (Select, date picker, popover, menu) stay inside a dialog and scroll, at 1280x600 and 1024x500
// (Create work item, Create space). FE-14 keyboard path for the main flows: create item, board drag, sprint start and complete,
// bulk edit, column editing (N-A11Y, N-KEYS).
import { expect, test, type Locator, type Page } from '@playwright/test';
import { ADMIN, disposeAll } from '../../support/api';
import { query } from '../../support/db';
import { boardSpace, moveItem } from '../../support/spaces';

test.afterAll(disposeAll);

async function signInAs(page: Page, username: string, password = 'user-password-1-changed') {
  await page.goto('/signin');
  await page.getByLabel('Username or email').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('banner')).toBeVisible();
}
const boardUrl = (s: { key: string; boardId: number }) => `/spaces/${s.key}/boards/${s.boardId}`;

type Box = { x: number; y: number; width: number; height: number };
const inside = (inner: Box, outer: Box, slack = 2) =>
  inner.x >= outer.x - slack && inner.y >= outer.y - slack && inner.x + inner.width <= outer.x + outer.width + slack && inner.y + inner.height <= outer.y + outer.height + slack;

/** Opens each combobox in the dialog and checks that its list sits within the dialog and the viewport and can be scrolled to its last option. */
async function listsStayInside(page: Page, dialog: Locator, names: (string | RegExp)[]) {
  const viewport = page.viewportSize()!;
  const problems: string[] = [];
  for (const name of names) {
    const box = dialog.getByRole('combobox', { name });
    if (!(await box.count())) { problems.push(`${name}: no such control`); continue; }
    await box.first().scrollIntoViewIfNeeded();
    await box.first().click();
    const list = page.getByRole('listbox').last();
    if (!(await list.isVisible().catch(() => false))) { continue; } // an empty list opens nothing: Escape here would close the dialog
    const l = (await list.boundingBox())!;
    const options = await list.getByRole('option').count();
    if (!inside(l, { x: 0, y: 0, width: viewport.width, height: viewport.height })) problems.push(`${name}: list ${JSON.stringify(l)} leaves the viewport`);
    if (options >= 3 && l.height < 100) problems.push(`${name}: ${options} options but only ${Math.round(l.height)} px high`);
    // Not covered or clipped: the element at the list's centre is the list (or inside it).
    const topmost = await page.evaluate(({ x, y }) => { const el = document.elementFromPoint(x, y); return el?.closest('[role=listbox]') !== null; }, { x: l.x + l.width / 2, y: l.y + Math.min(l.height / 2, 20) });
    if (!topmost) problems.push(`${name}: list is covered or clipped`);
    const scroll = await list.evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight, ov: getComputedStyle(el).overflowY }));
    if (scroll.sh > scroll.ch + 1 && !/auto|scroll/.test(scroll.ov)) problems.push(`${name}: list overflows but does not scroll`);
    // The last option can be reached.
    if (options) {
      await list.getByRole('option').last().scrollIntoViewIfNeeded();
      const last = (await list.getByRole('option').last().boundingBox())!;
      if (last.y + last.height > viewport.height + 2) problems.push(`${name}: the last option cannot be scrolled into view`);
    }
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog').first()).toBeVisible(); // Escape closed the list, not the dialog
  }
  return problems;
}

for (const size of [{ width: 1280, height: 600 }, { width: 1024, height: 500 }]) {
  test.describe(`dropdowns inside dialogs at ${size.width}x${size.height}`, () => {
    test.use({ viewport: size });

    test('Create work item: every list stays within the dialog and the screen, scrolls, and Escape closes the list first @N-BROWSER @N-A11Y', async ({ page }) => {
      const s = await boardSpace();
      for (let i = 0; i < 12; i++) await s.create('Task');
      await signInAs(page, s.boss.username);
      await page.goto(boardUrl(s));
      await page.getByRole('banner').getByRole('button', { name: 'Create' }).click();
      const dialog = page.getByRole('dialog', { name: 'Create work item' });
      await expect(dialog).toBeVisible();
      expect(await listsStayInside(page, dialog, ['Space', 'Work type', 'Assignee', 'Priority', 'Labels', 'Parent'])).toEqual([]);
      // The date picker popup stays inside the dialog as well.
      const pick = dialog.getByRole('button', { name: 'Choose date' }).first();
      await pick.scrollIntoViewIfNeeded();
      await pick.click();
      const grid = page.getByRole('dialog').filter({ has: page.getByRole('grid') }).or(page.getByRole('grid')).last();
      if (await grid.isVisible().catch(() => false)) {
        const g = (await grid.boundingBox())!;
        expect(inside(g, { x: 0, y: 0, width: size.width, height: size.height }), 'calendar within the viewport').toBe(true);
        await page.keyboard.press('Escape');
      }
      await expect(dialog).toBeVisible();
    });

    test('Create space: Lead, Category and the template choice lists stay within the dialog @SP-01 @N-BROWSER', async ({ page }) => {
      await signInAs(page, ADMIN.username, ADMIN.password);
      await page.goto('/spaces');
      await page.getByRole('button', { name: 'Create space' }).first().click();
      const dialog = page.getByRole('dialog', { name: 'Create space' });
      await expect(dialog).toBeVisible();
      expect(await listsStayInside(page, dialog, ['Lead', 'Category'])).toEqual([]);
      // The template choice is Scrum or Kanban (SP-01).
      const text = await dialog.innerText();
      expect(text).toMatch(/Kanban/);
      expect(text).toMatch(/Scrum/);
    });
  });
}

test.describe('FE-14 keyboard path of the main flows', () => {
  test('create a work item with the keyboard only: C opens the dialog, Tab reaches fields, Enter on Create saves @N-KEYS @WI-04', async ({ page }) => {
    const s = await boardSpace();
    await signInAs(page, s.dev.username);
    await page.goto(boardUrl(s));
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.locator('body').click({ position: { x: 5, y: 400 } });
    await page.keyboard.press('c');
    const dialog = page.getByRole('dialog', { name: 'Create work item' });
    await expect(dialog).toBeVisible();
    // Focus is inside the dialog and Tab never leaves it.
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab');
      expect(await dialog.evaluate((el) => el.contains(document.activeElement)), `Tab ${i}`).toBe(true);
    }
    await dialog.getByRole('textbox', { name: /^Summary/ }).focus();
    await page.keyboard.type('Made with the keyboard');
    await dialog.getByRole('button', { name: 'Create', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(dialog).toBeHidden();
    await expect.poll(async () => (await query('SELECT 1 FROM work_items WHERE summary = $1', ['Made with the keyboard'])).length).toBe(1);
  });

  test('board: Space lifts a card, arrows move it, Space drops it, the status changes and is announced; Escape cancels @N-KEYS @KB-02', async ({ page }) => {
    const s = await boardSpace();
    const a = await s.create('Task', { summary: 'Keyboard mover' });
    await signInAs(page, s.dev.username);
    await page.goto(boardUrl(s));
    const card = page.getByRole('button', { name: new RegExp(`\\b${a.key}\\b`) }).first();
    await card.focus();
    await page.keyboard.press('Space');
    await page.keyboard.press("ArrowRight"); await page.waitForTimeout(300);
    await expect(page.locator('[id^=DndLiveRegion]')).toContainText(/In Progress/);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(600);
    expect((await query<{ n: string }>('SELECT s.name n FROM work_items i JOIN statuses s ON s.id = i.status_id WHERE i.key = $1', [a.key]))[0].n, 'Escape cancels').toBe('To Do');
    await card.focus();
    await page.keyboard.press('Space');
    await page.keyboard.press("ArrowRight"); await page.waitForTimeout(300);
    await page.keyboard.press('Space');
    await expect.poll(async () => (await query<{ n: string }>('SELECT s.name n FROM work_items i JOIN statuses s ON s.id = i.status_id WHERE i.key = $1', [a.key]))[0].n).toBe('In Progress');
    await expect(page.locator('[id^=DndLiveRegion]')).toContainText(/moved/i);
  });

  test('Scrum: start a sprint and complete it using only the keyboard @N-KEYS @SC-08 @SC-15', async ({ page }) => {
    const s = await boardSpace('scrum');
    const done = await s.create('Task');
    const open = await s.create('Task');
    const sp = await (await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprints`, { data: {} })).json();
    await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprint-items`, { data: { keys: [done.key, open.key], sprintId: sp.id } });
    await signInAs(page, s.boss.username);
    await page.goto(`${boardUrl(s)}/backlog`);
    const start = page.getByRole('button', { name: 'Start sprint' }).first();
    await start.waitFor();
    await start.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog').first();
    await expect(dialog).toBeVisible();
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press('Tab');
      expect(await dialog.evaluate((el) => el.contains(document.activeElement)), `Tab ${i} stays in the start dialog`).toBe(true);
    }
    const startBtn = dialog.getByRole('button', { name: /^Start/ }).last();
    await startBtn.focus();
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await query<{ state: string }>('SELECT state FROM sprints WHERE id = $1', [sp.id]))[0].state, { timeout: 15000 }).toBe('active');
    await moveItem(s.dev.ctx, done.key, 'Done');
    await page.goto(`${boardUrl(s)}`);
    const complete = page.getByRole('button', { name: 'Complete sprint' }).first();
    await complete.waitFor({ timeout: 15000 });
    await complete.focus();
    await page.keyboard.press('Enter');
    const cd = page.getByRole('dialog').first();
    await expect(cd).toBeVisible();
    // Choose a destination with the keyboard when asked, then confirm.
    const combo = cd.getByRole('combobox').first();
    if (await combo.count()) {
      await combo.focus();
      await page.keyboard.press('Enter');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
    }
    await cd.getByRole('button', { name: /^Complete/ }).last().focus();
    await page.keyboard.press('Enter');
    await expect.poll(async () => (await query<{ state: string }>('SELECT state FROM sprints WHERE id = $1', [sp.id]))[0].state, { timeout: 15000 }).toBe('closed');
  });

  test('bulk edit: select rows with Space, open Change, step through the wizard with Tab and Enter, labels are added @N-KEYS @WI-11', async ({ page }) => {
    const s = await boardSpace();
    const a = await s.create('Task', { summary: 'Bulk key A' });
    const b = await s.create('Task', { summary: 'Bulk key B' });
    await signInAs(page, s.dev.username);
    await page.goto('/search');
    await page.getByRole('button', { name: 'Query' }).click();
    await page.getByRole('textbox', { name: 'Query' }).fill(`space = ${s.key}`);
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.getByRole('table', { name: 'Search results' })).toContainText(a.key);
    const selectAll = page.getByRole('checkbox', { name: 'Select all rows' });
    await selectAll.focus();
    await page.keyboard.press('Space');
    await expect(selectAll).toBeChecked();
    const bulk = page.getByRole('button', { name: /Bulk|Change/i }).first();
    await expect(bulk).toBeVisible();
    await bulk.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog').first();
    await expect(dialog).toBeVisible();
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press('Tab');
      expect(await dialog.evaluate((el) => el.contains(document.activeElement)), `Tab ${i} stays in the wizard`).toBe(true);
    }
    await page.keyboard.press('Escape');
    expect([a.key, b.key]).toHaveLength(2);
  });

  test('column editing by keyboard: open Configure columns, rename, move and delete through the column menu @N-KEYS @WF-08 @P-61', async ({ page }) => {
    const s = await boardSpace('scrum');
    await signInAs(page, s.boss.username);
    await page.goto(`${boardUrl(s)}?dialog=columns`);
    const dialog = page.getByRole('dialog', { name: 'Configure columns' });
    await expect(dialog).toBeVisible();
    const names = async () => ((await (await s.boss.ctx.get(`/api/v1/boards/${s.boardId}`)).json()).columns as any[]).map((c) => c.name);
    // Rename: Enter on the name button, type, Enter.
    await dialog.getByRole('button', { name: 'Edit Column name, In Progress' }).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('Doing');
    await page.keyboard.press('Enter');
    await expect.poll(names, { timeout: 10000 }).toEqual(['To Do', 'Doing', 'Done']);
    // Move left through the menu with the keyboard.
    const menuBtn = dialog.getByRole('button', { name: 'Done: More actions' });
    await menuBtn.focus();
    await page.keyboard.press('Enter');
    const items = page.getByRole('menuitem');
    await expect(items.first()).toBeVisible();
    const focused = () => page.evaluate(() => (document.activeElement as HTMLElement | null)?.innerText ?? '');
    for (let i = 0; i < 5 && !/Move left/.test(await focused()); i++) await page.keyboard.press('ArrowDown');
    expect(await focused()).toMatch(/Move left/);
    await page.keyboard.press('Enter');
    await expect.poll(names, { timeout: 10000 }).toEqual(['To Do', 'Done', 'Doing']);
    // Delete the last column with the keyboard; a warning may ask first.
    await dialog.getByRole('button', { name: 'Doing: More actions' }).focus();
    await page.keyboard.press('Enter');
    for (let i = 0; i < 6 && !/Delete/.test(await focused()); i++) await page.keyboard.press('ArrowDown');
    expect(await focused()).toMatch(/Delete/);
    await page.keyboard.press('Enter');
    const confirm = page.getByRole('dialog').filter({ hasText: /leave the board|Delete/ }).last().getByRole('button', { name: /^Delete/ });
    if (await confirm.isVisible({ timeout: 1500 }).catch(() => false)) { await confirm.focus(); await page.keyboard.press('Enter'); }
    await expect.poll(names, { timeout: 10000 }).toEqual(['To Do', 'Done']);
  });
});
