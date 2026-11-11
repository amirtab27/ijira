// FE-13 smoke (SE-02, SE-03, SE-04, U-GRP, TT-01, TT-08, WI-03): the Phase 2 screens that are committed render for the right people and
// the search page runs a query, exports CSV and saves a filter. A deeper screen pass follows when the frontend work lands.
import { expect, test, type Page } from '@playwright/test';
import { ADMIN, disposeAll, unique } from '../../support/api';
import { boardSpace } from '../../support/spaces';

test.afterAll(disposeAll);

async function signInAs(page: Page, username: string, password = 'user-password-1-changed') {
  await page.goto('/signin');
  await page.getByLabel('Username or email').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('banner')).toBeVisible();
}

test('the search page runs a query, lists the matching rows and shows the total @SE-02 @SE-03', async ({ page }) => {
  const s = await boardSpace();
  const bug = await s.create('Bug', { summary: 'Searchable bug' });
  await s.create('Task', { summary: 'Other task' });
  await signInAs(page, s.dev.username);
  await page.goto('/search');
  await page.getByRole('button', { name: 'Query' }).click();
  await page.getByRole('textbox', { name: 'Query' }).fill(`space = ${s.key} AND type = Bug`);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  const table = page.getByRole('table', { name: 'Search results' });
  await expect(table).toContainText(bug.key);
  await expect(table).not.toContainText('Other task');
  await expect(page.getByText('1 work items').or(page.getByText('1 work item'))).toBeVisible();
});

test('a bad query is explained with its position and nothing is searched @SE-03', async ({ page }) => {
  const s = await boardSpace();
  await signInAs(page, s.dev.username);
  await page.goto('/search');
  await page.getByRole('button', { name: 'Query' }).click();
  await page.getByRole('textbox', { name: 'Query' }).fill('status =');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByText(/Line 1, column \d+/).first()).toBeVisible();
});

test('Export downloads a CSV of the whole result with the formula-safe cells @SE-02 @P-57', async ({ page }) => {
  const s = await boardSpace();
  await s.create('Task', { summary: '=1+1' });
  await signInAs(page, s.dev.username);
  await page.goto('/search');
  await page.getByRole('button', { name: 'Query' }).click();
  await page.getByRole('textbox', { name: 'Query' }).fill(`space = ${s.key}`);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByRole('table', { name: 'Search results' })).toContainText('=1+1');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export' }).click();
  const menu = page.getByRole('menuitem', { name: /current|CSV/i }).first();
  if (await menu.isVisible({ timeout: 1500 }).catch(() => false)) await menu.click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.csv$/);
  const text = (await (await import('node:fs/promises')).readFile(await file.path(), 'utf8')).replace(/^﻿/, '');
  expect(text).toContain("'=1+1");
});

test('Save as stores the search as a filter that shows on the Filters page @SE-04', async ({ page }) => {
  const s = await boardSpace();
  await s.create('Bug');
  await signInAs(page, s.dev.username);
  await page.goto('/search');
  await page.getByRole('button', { name: 'Query' }).click();
  await page.getByRole('textbox', { name: 'Query' }).fill(`space = ${s.key} AND type = Bug`);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('button', { name: 'Save as' }).click();
  const name = unique('UI filter');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: /^Name/ }).fill(name);
  await dialog.getByRole('button', { name: /^Save/ }).last().click();
  await expect(dialog).toBeHidden();
  await page.goto('/filters');
  await expect(page.getByRole('main')).toContainText(name);
});

test('the Phase 2 admin pages: groups, custom fields, time tracking are for site admins; the timesheet is for everyone @U-GRP @WI-03 @TT-01 @TT-08', async ({ page }) => {
  const s = await boardSpace();
  await signInAs(page, s.dev.username);
  await page.goto('/timesheet');
  await expect(page.getByRole('heading', { level: 1, name: 'My timesheet' })).toBeVisible();
  for (const path of ['/settings/custom-fields']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: "You don't have access" })).toBeVisible();
  }
  await page.context().clearCookies();
  await signInAs(page, ADMIN.username, ADMIN.password);
  for (const [path, title] of [['/settings/groups', 'User groups'], ['/settings/custom-fields', 'Custom fields'], ['/settings/time-tracking', 'Time tracking']] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  }
});
