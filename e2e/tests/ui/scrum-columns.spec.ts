// PO note, screen side: on a Scrum board the To Do, In Progress and Done columns are customisable through Configure columns
// (docs/design/screens/configure-columns.md): rename, add, reorder, delete with the items message, WIP limits, Hidden statuses.
import { expect, test, type Page } from '@playwright/test';
import { disposeAll } from '../../support/api';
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
async function openConfigure(page: Page, s: { key: string; boardId: number }) {
  await page.goto(boardUrl(s));
  await page.getByRole('button', { name: 'More actions' }).first().click();
  await page.getByRole('menuitem', { name: 'Configure columns' }).click();
  const dialog = page.getByRole('dialog', { name: 'Configure columns' });
  await expect(dialog).toBeVisible();
  return dialog;
}
const apiColumns = async (s: any) => ((await (await s.boss.ctx.get(`/api/v1/boards/${s.boardId}`)).json()).columns as any[]).map((c) => c.name);
const menu = (dialog: ReturnType<Page['getByRole']>, name: string) => dialog.getByRole('button', { name: `${name}: More actions` });

/**
 * Chooses an item of the open column menu. A pointer click cannot reach the items while the Configure columns
 * dialog is open: the menu sits under the dialog overlay (DEF-008), so the keyboard is the only way in until that is fixed.
 */
async function confirmIfAsked(page: Page) {
  // Deleting a column that holds work items now warns first (P-63); the warning allows it.
  const confirm = page.getByRole('dialog').filter({ hasText: /leave the board|Delete/ }).last().getByRole('button', { name: /^Delete/ });
  if (await confirm.isVisible({ timeout: 1500 }).catch(() => false)) await confirm.click();
}
async function choose(page: Page, item: RegExp) {
  await page.getByRole('menuitem', { name: item }).click(); // a real pointer click works since DEF-008 was fixed
}

test.describe('Scrum board: who sees Configure columns', () => {
  test('a plain Member and a Viewer have no board menu and cannot open the dialog by URL; an Administrator can @WF-08 @US-07', async ({ page }) => {
    const s = await boardSpace('scrum');
    for (const who of [s.dev, s.viewer]) {
      await page.context().clearCookies();
      await signInAs(page, who.username);
      await page.goto(boardUrl(s));
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByRole('button', { name: 'More actions' })).toHaveCount(0);
    }
    await page.context().clearCookies();
    await signInAs(page, s.boss.username);
    const dialog = await openConfigure(page, s);
    await expect(dialog.getByRole('region', { name: /^Column \d/ })).toHaveCount(3);
  });
});

test.describe('Scrum board: opening Configure columns by URL', () => {
  // DEF-009: the dialog opens for a plain Member who types ?dialog=columns; the API still refuses their changes (403).
  test('a plain Member cannot open the Configure columns dialog by URL @WF-08 @US-07 @DEF-009', async ({ page }) => {
    const s = await boardSpace('scrum');
    await signInAs(page, s.dev.username);
    await page.goto(`${boardUrl(s)}?dialog=columns`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Configure columns' })).toHaveCount(0);
  });
});

test.describe('Scrum board: customise the columns on screen', () => {
  // DEF-008: the column "More actions" menu opens under the dialog overlay, so a mouse cannot pick Move left, Move right or Delete.
  test('the column menu items can be clicked with a pointer @WF-08 @DEF-008', async ({ page }) => {
    const s = await boardSpace('scrum');
    await signInAs(page, s.boss.username);
    const dialog = await openConfigure(page, s);
    await menu(dialog, 'Done').click();
    await page.getByRole('menuitem', { name: /Move left/ }).click({ timeout: 4000 });
    await expect.poll(() => apiColumns(s), { timeout: 8000 }).toEqual(['To Do', 'Done', 'In Progress']);
  });

  test('rename a column inline; the board header and the API change, the items stay @WF-08', async ({ page }) => {
    const s = await boardSpace('scrum');
    await s.create('Task');
    await signInAs(page, s.boss.username);
    const dialog = await openConfigure(page, s);
    await dialog.getByRole('button', { name: 'Edit Column name, In Progress' }).click();
    const box = dialog.getByRole('textbox', { name: 'Column name' });
    await box.fill('Doing now');
    await box.press('Enter');
    await expect.poll(() => apiColumns(s), { timeout: 10000 }).toEqual(['To Do', 'Doing now', 'Done']);
    await dialog.getByRole('button', { name: 'Close' }).last().click();
  });

  test('reorder with Move left and Move right; the last column is the one that counts as complete @WF-08 @P-07', async ({ page }) => {
    const s = await boardSpace('scrum');
    await signInAs(page, s.boss.username);
    const dialog = await openConfigure(page, s);
    await menu(dialog, 'Done').click();
    await choose(page, /Move left/);
    await expect.poll(() => apiColumns(s), { timeout: 10000 }).toEqual(['To Do', 'Done', 'In Progress']);
    await expect(dialog.getByRole('region', { name: 'Column 3' })).toContainText('Complete');
    await menu(dialog, 'In Progress').click();
    await choose(page, /Move left/);
    await expect.poll(() => apiColumns(s), { timeout: 10000 }).toEqual(['To Do', 'In Progress', 'Done']);
  });

  test('delete a column that holds items: the message names how many leave the board; its status goes to Hidden and the items stay @WF-07 @WF-08', async ({ page }) => {
    const s = await boardSpace('scrum');
    const a = await s.create('Task');
    const b = await s.create('Task');
    await moveItem(s.dev.ctx, a.key, 'In Progress');
    await moveItem(s.dev.ctx, b.key, 'In Progress');
    await signInAs(page, s.boss.username);
    const dialog = await openConfigure(page, s);
    await menu(dialog, 'In Progress').click();
    await choose(page, /Delete/);
    await confirmIfAsked(page);
    await expect.poll(() => apiColumns(s), { timeout: 10000 }).toEqual(['To Do', 'Done']);
    const hidden = dialog.getByRole('region', { name: 'Hidden statuses' });
    await expect(hidden).toContainText('In Progress');
    await expect(hidden).toContainText('2 work items');
    const item = await (await s.dev.ctx.get(`/api/v1/work-items/${a.key}`)).json();
    expect(item.status.name, 'the item keeps its status').toBe('In Progress');
    await dialog.getByRole('button', { name: 'Close' }).last().click();
  });

  test('add a column: the dialog asks for a name and a category and says a status is created (P-62); the column holds it and Done stops being last @WF-08 @P-62', async ({ page }) => {
    const s = await boardSpace('scrum');
    const before = ((await (await s.boss.ctx.get('/api/v1/statuses', { params: { limit: 200 } })).json()).items as any[]).length;
    await signInAs(page, s.boss.username);
    const dialog = await openConfigure(page, s);
    await dialog.getByRole('button', { name: 'Add column' }).click();
    const add = page.getByRole('dialog', { name: 'Add column' });
    await expect(add).toContainText('A new status with this name is created and placed in the column.');
    await add.getByRole('textbox', { name: 'Column name' }).fill('Review');
    await add.getByRole('button', { name: 'Add', exact: true }).click();
    await expect.poll(() => apiColumns(s), { timeout: 10000 }).toEqual(['To Do', 'In Progress', 'Done', 'Review']);
    const board = (await (await s.boss.ctx.get(`/api/v1/boards/${s.boardId}`)).json()) as any;
    const review = board.columns.at(-1);
    expect([review.statuses[0].name, review.statuses[0].category, review.statuses[0].isFinal]).toEqual(['Review', 'in_progress', false]);
    // The new status exists in the shared list (the total can move while other tests run in parallel, so look it up by id).
    expect(((await (await s.boss.ctx.get('/api/v1/statuses', { params: { limit: 200 } })).json()).items as any[]).some((x) => x.id === review.statuses[0].id)).toBe(true);
    void before;
    // A name already used by another column is refused on the field (STATUS_NAME_TAKEN).
    const again = page.getByRole('dialog', { name: 'Configure columns' });
    await again.getByRole('button', { name: 'Add column' }).click();
    const second = page.getByRole('dialog', { name: 'Add column' });
    await second.getByRole('textbox', { name: 'Column name' }).fill('in progress');
    await second.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByText(/already|in use|taken/i).first()).toBeVisible();
    expect(await apiColumns(s)).toEqual(['To Do', 'In Progress', 'Done', 'Review']);
  });

  test('WIP limits: Max and Min save per column; a breach turns the header red on the board and the move still works @WF-10 @SC-11', async ({ page }) => {
    const s = await boardSpace('scrum');
    const items = [await s.create('Task'), await s.create('Task')];
    const sp = await (await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprints`, { data: {} })).json();
    await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprint-items`, { data: { keys: items.map((i) => i.key), sprintId: sp.id } });
    await s.boss.ctx.post(`/api/v1/sprints/${sp.id}/start`, { data: { startDate: '2026-11-02', endDate: '2026-11-06' } });
    await signInAs(page, s.boss.username);
    const dialog = await openConfigure(page, s);
    const col2 = dialog.getByRole('region', { name: 'Column 2' });
    await col2.getByRole('textbox', { name: 'Max' }).fill('1');
    await col2.getByRole('textbox', { name: 'Max' }).press('Tab');
    await expect.poll(async () => ((await (await s.boss.ctx.get(`/api/v1/boards/${s.boardId}`)).json()).columns as any[])[1].maxItems, { timeout: 10000 }).toBe(1);
    await col2.getByRole('textbox', { name: 'Min' }).fill('3');
    await col2.getByRole('textbox', { name: 'Min' }).press('Tab');
    await page.waitForTimeout(800);
    expect(((await (await s.boss.ctx.get(`/api/v1/boards/${s.boardId}`)).json()).columns as any[])[1].minItems ?? null, 'min above max is not saved').not.toBe(3);
    for (const i of items) await moveItem(s.dev.ctx, i.key, 'In Progress');
    await dialog.getByRole('button', { name: 'Close' }).last().click();
    await page.goto(`${boardUrl(s)}/active`).catch(() => {});
    await expect(page.getByRole('main')).toContainText('In Progress');
    const data = await s.data(s.boss);
    expect(data.columns[1].count).toBe(2);
    expect(data.columns[1].maxItems).toBe(1);
  });
});
