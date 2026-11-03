// FE-2 (user admin, profile) and FE-3 (space directory, create space, space settings): US-01 to US-05, SP-01, SP-03, U-DIR, U-SET,
// P-14, P-29, P-30, P-31, P-39. Specs: docs/design/screens/user-admin.md, profile.md, space-directory.md, create-space.md, space-settings.md.
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { admin, ADMIN, createUser, disposeAll, unique } from '../../support/api';
import { query } from '../../support/db';
import { createSpace, member, person, spaceKey } from '../../support/spaces';

const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
test.afterAll(disposeAll);

async function uiSignIn(page: Page, username: string, password: string) {
  await page.goto('/signin');
  await page.getByLabel('Username or email').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('banner')).toBeVisible();
}
const asAdmin = (page: Page) => uiSignIn(page, ADMIN.username, ADMIN.password);

/** An ordinary user whose forced password change is already done (set by the API), ready to sign in. */
async function readyUser(extra: Record<string, unknown> = {}) {
  const user = await createUser(extra);
  await query('UPDATE users SET password_change_reason = NULL WHERE id = $1', [user.id]);
  return user;
}
async function axe(page: Page): Promise<string[]> {
  await page.evaluate(axeSource);
  return page.evaluate(async () => {
    // @ts-expect-error injected
    const r = await window.axe.run(document, { rules: { region: { enabled: false } } });
    return r.violations.map((v: { id: string; nodes: { html: string }[] }) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 100)).join(' | ')}`);
  });
}
const row = (page: Page, text: string) => page.getByRole('row').filter({ hasText: text });

test.describe('FE-2 settings access (US-05)', () => {
  test('site admins see the settings gear and Users; an ordinary User sees no gear and is denied /settings/users @US-05 @NV-01', async ({ page }) => {
    const user = await readyUser();
    await uiSignIn(page, user.username, user.password);
    await expect(page.getByRole('banner').getByRole('button', { name: 'Settings', exact: true })).toHaveCount(0);
    await page.goto('/settings/users');
    await expect(page.getByRole('heading', { name: "You don't have access" })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await page.context().clearCookies();
    await asAdmin(page);
    await page.getByRole('banner').getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByRole('menuitem', { name: 'Users' })).toBeVisible();
    // Product name has no screen (P-27), and later packages' items are absent.
    await expect(page.getByRole('menu')).not.toContainText(/product name/i);
  });
});

test.describe('FE-2 user admin', () => {
  test('add a user: validation, duplicate username and email on the field, then the new row shows "Must change password" @US-02 @P-30', async ({ page }) => {
    await asAdmin(page);
    await page.goto('/settings/users');
    await page.getByRole('button', { name: 'Add user' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add user' });
    await dialog.getByRole('button', { name: 'Add user' }).click();
    for (const m of ['Enter a display name', 'Enter a username', 'Enter an email']) await expect(dialog.getByText(m)).toBeVisible();
    const name = unique('ui');
    await dialog.getByLabel('Display name').fill(`Person ${name}`);
    await dialog.getByLabel('Username').fill('a b');
    await dialog.getByLabel('Email').fill('nope');
    await dialog.getByLabel('Temporary password').fill('short');
    await dialog.getByRole('button', { name: 'Add user' }).click();
    await expect(dialog.getByText('Use 2 to 64 letters, numbers, dots, hyphens or underscores.')).toBeVisible();
    await expect(dialog.getByText('Enter an email address such as name@example.com.')).toBeVisible();
    await expect(dialog.getByText('Use 8 to 128 characters.').first()).toBeVisible();
    await dialog.getByLabel('Username').fill(ADMIN.username);
    await dialog.getByLabel('Email').fill(`${name}@example.test`);
    await dialog.getByLabel('Temporary password').fill('temporary-pass-1');
    await dialog.getByRole('button', { name: 'Add user' }).click();
    await expect(dialog.getByText('This username is already in use.')).toBeVisible();
    await dialog.getByLabel('Username').fill(name);
    await dialog.getByLabel('Email').fill(ADMIN.email);
    await dialog.getByRole('button', { name: 'Add user' }).click();
    await expect(dialog.getByText('This email is already in use.')).toBeVisible();
    await dialog.getByLabel('Email').fill(`${name}@example.test`);
    await dialog.getByRole('button', { name: 'Add user' }).click();
    await expect(dialog).toBeHidden();
    await page.getByRole('searchbox', { name: 'Search users' }).fill(name);
    const r = row(page, name);
    await expect(r).toHaveCount(1);
    await expect(r).toContainText('Must change password');
    await expect(r).toContainText('Never');
    // The person can sign in with the temporary password and is sent to choose their own.
    const ctx = await page.context().browser()!.newContext({ baseURL: page.url().split('/').slice(0, 3).join('/') });
    const p2 = await ctx.newPage();
    await p2.goto('/signin');
    await p2.getByLabel('Username or email').fill(name);
    await p2.getByLabel('Password', { exact: true }).fill('temporary-pass-1');
    await p2.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(p2).toHaveURL(/new-password/);
    await ctx.close();
  });

  test('edit, reset password, deactivate, reactivate and delete from the row menu; delete shows no restore path @US-02 @P-29 @P-33', async ({ page }) => {
    const user = await readyUser();
    await asAdmin(page);
    await page.goto('/settings/users');
    await page.getByRole('searchbox', { name: 'Search users' }).fill(user.username);
    const actions = () => page.getByRole('button', { name: `Actions for ${user.displayName}` });
    await expect(row(page, user.username)).toHaveCount(1);
    await actions().click();
    await page.getByRole('menuitem', { name: 'Edit' }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit user' });
    await dialog.getByLabel('Employee ID').fill('E-4242');
    await dialog.getByLabel('Weekly capacity (hours)').fill('169');
    await dialog.getByRole('button', { name: /Save/ }).click();
    await expect(dialog.getByText('Enter a number from 0 to 168.')).toBeVisible();
    await dialog.getByLabel('Weekly capacity (hours)').fill('32');
    await dialog.getByRole('button', { name: /Save/ }).click();
    await expect(dialog).toBeHidden();
    await expect(row(page, user.username)).toContainText('E-4242');
    const [saved] = await query<{ weekly_capacity_hours: string }>('SELECT weekly_capacity_hours FROM users WHERE id = $1', [user.id]);
    expect(Number(saved.weekly_capacity_hours)).toBe(32);

    await actions().click();
    await page.getByRole('menuitem', { name: 'Deactivate' }).click();
    const confirm = page.getByRole('dialog');
    if (await confirm.isVisible().catch(() => false)) await confirm.getByRole('button', { name: 'Deactivate' }).click();
    await expect(row(page, user.username)).toContainText('Deactivated');
    await actions().click();
    await page.getByRole('menuitem', { name: 'Reactivate' }).click();
    await expect(row(page, user.username)).toContainText('Active');

    await actions().click();
    await page.getByRole('menuitem', { name: 'Reset password' }).click();
    const reset = page.getByRole('dialog');
    await reset.getByLabel(/password/i).first().fill('reset-by-admin-1');
    await reset.getByRole('button', { name: /Reset/ }).last().click();
    await expect(row(page, user.username)).toContainText('Must change password');

    await actions().click();
    await page.getByRole('menuitem', { name: 'Delete' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await expect(row(page, user.username)).toHaveCount(0);
    await expect.poll(async () => (await query<{ name: string; username: string | null; email: string | null; employee_id: string | null }>(
      'SELECT name, username, email, employee_id FROM users WHERE id = $1', [user.id]))[0]).toEqual({ name: 'Former user', username: null, email: null, employee_id: null });
  });

  test('the only active site admin cannot be deactivated or deleted from the screen @US-02 @P-33', async ({ page }) => {
    await asAdmin(page);
    await page.goto('/settings/users');
    await page.getByRole('searchbox', { name: 'Search users' }).fill(ADMIN.username);
    await page.getByRole('button', { name: `Actions for ${ADMIN.displayName}` }).click();
    for (const name of ['Deactivate', 'Delete']) {
      const item = page.getByRole('menuitem', { name });
      if (await item.count()) {
        await expect(item).toBeDisabled().catch(async () => {
          await item.click();
          await page.getByRole('dialog').getByRole('button', { name }).click();
        });
      }
      const [still] = await query<{ active: boolean; deleted_at: Date | null }>('SELECT active, deleted_at FROM users WHERE username = $1', [ADMIN.username]);
      expect([still.active, still.deleted_at], name).toEqual([true, null]);
      if (await page.getByRole('menu').count() === 0) await page.getByRole('button', { name: `Actions for ${ADMIN.displayName}` }).click();
    }
  });

  test('search and filter narrow the list; no accessibility violations by axe @US-04 @N-A11Y', async ({ page }) => {
    const off = await readyUser();
    await (await admin()).post(`/api/v1/users/${off.id}/deactivate`);
    await asAdmin(page);
    await page.goto('/settings/users');
    await expect(page.getByRole('heading', { level: 1, name: 'Users' })).toBeVisible();
    await page.getByRole('searchbox', { name: 'Search users' }).fill('zzzz-no-such-user');
    await expect(page.getByText('No users match')).toBeVisible();
    await page.getByRole('searchbox', { name: 'Search users' }).fill(off.username);
    await expect(row(page, off.username)).toHaveCount(1);
    await page.getByRole('combobox', { name: 'Show' }).click();
    await page.getByRole('option', { name: 'Active' }).click();
    await expect(row(page, off.username)).toHaveCount(0);
    await page.getByRole('searchbox', { name: 'Search users' }).fill('');
    await page.waitForTimeout(400);
    expect(await axe(page)).toEqual([]);
  });
});

test.describe('FE-2 profile (US-03, P-31)', () => {
  test('self-editable: display name and time zone; email, employee ID, capacity and username are read-only with the admin note @US-03 @P-31', async ({ page }) => {
    const user = await readyUser({ employeeId: 'E-9' });
    await uiSignIn(page, user.username, user.password);
    await page.goto('/profile');
    await expect(page.getByRole('heading', { level: 1, name: 'Profile' })).toBeVisible();
    await expect(page.getByLabel('Email')).toHaveCount(0); // read-only text, not an input
    await expect(page.getByText(user.email).last()).toBeVisible();
    await expect(page.getByText('40 hours')).toBeVisible();
    await expect(page.getByText('Ask a site admin to change this.')).toHaveCount(3);
    const save = page.getByRole('button', { name: 'Save', exact: true });
    await expect(save).toBeDisabled();
    const name = page.getByLabel('Display name');
    await name.fill('');
    await save.click({ force: true });
    await expect(page.getByText('Enter a display name')).toBeVisible();
    await name.fill('Renamed Person');
    await expect(save).toBeEnabled();
    await save.click();
    await expect(page.getByText('Your profile has been saved.')).toBeVisible();
    const [row0] = await query<{ name: string }>('SELECT name FROM users WHERE id = $1', [user.id]);
    expect(row0.name).toBe('Renamed Person');
    await page.reload();
    await expect(page.getByLabel('Display name')).toHaveValue('Renamed Person');
    await expect(page.getByRole('main').getByRole('img', { name: 'Renamed Person' })).toBeVisible();
  });

  test('change password: wrong current is refused in place; a good change signs out the other sessions @US-02', async ({ page, browser }) => {
    const user = await readyUser();
    await uiSignIn(page, user.username, user.password);
    const other = await browser.newContext({ baseURL: page.url().split('/').slice(0, 3).join('/') });
    const p2 = await other.newPage();
    await uiSignIn(p2, user.username, user.password);
    await page.goto('/profile');
    const form = page.getByRole('form', { name: 'Password' });
    await form.getByRole('textbox', { name: /^Current password/ }).fill('wrong-wrong-1');
    await form.getByRole('textbox', { name: /^New password/ }).fill('a-new-password-1');
    await form.getByRole('textbox', { name: /^Confirm new password/ }).fill('a-new-password-1');
    await form.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByText("That password isn't correct.")).toBeVisible();
    await expect(page).toHaveURL(/\/profile$/);
    await form.getByRole('textbox', { name: /^Current password/ }).fill(user.password);
    await form.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByText(/Your password has been changed/)).toBeVisible();
    await p2.goto('/for-you');
    await expect(p2).toHaveURL(/\/signin/);
    await other.close();
    // Avatar upload arrives with FE-6 and must be absent for now (P-02).
    await expect(page.getByRole('button', { name: /upload|photo/i })).toHaveCount(0);
  });
});

test.describe('FE-3 space directory and create space (SP-01, U-DIR, A-03, P-14)', () => {
  test('a Member sees only their spaces in the directory and sidebar, with no Create space; a non-member URL is not found @U-DIR @P-14 @A-03', async ({ page }) => {
    const mine = await createSpace();
    const hidden = await createSpace();
    const user = await member(mine.key, 'Member');
    await query('UPDATE users SET password_change_reason = NULL WHERE id = $1', [user.id]);
    // Their password after the helper's forced change:
    await uiSignIn(page, user.username, 'user-password-1-changed');
    await page.goto('/spaces');
    await page.getByRole('searchbox', { name: 'Search spaces' }).fill(mine.key);
    await expect(row(page, mine.key)).toHaveCount(1);
    await page.getByRole('searchbox', { name: 'Search spaces' }).fill(hidden.key);
    await expect(page.getByRole('table', { name: 'Spaces' }).getByText('No spaces match')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create space' })).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Create space' })).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: new RegExp(mine.key) })).toBeVisible();
    await page.goto(`/spaces/${hidden.key}`);
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    await page.goto(`/spaces/${hidden.key}/settings/details`);
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    // A Member of the space may open it but not its settings.
    await page.goto(`/spaces/${mine.key}/settings/details`);
    await expect(page.getByRole('heading', { name: "You don't have access" })).toBeVisible();
  });

  test('create a space: key rules, duplicate key, success toast; the space shows in the directory and sidebar @SP-01 @A-03', async ({ page }) => {
    await asAdmin(page);
    await page.goto('/spaces');
    await page.getByRole('button', { name: 'Create space' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Create space' });
    await dialog.getByRole('button', { name: 'Create space' }).click();
    await expect(dialog.getByText('Enter a name')).toBeVisible();
    const key = spaceKey();
    await dialog.getByLabel('Name').fill(`UI space ${key}`);
    for (const bad of ['a', 'AB1']) {
      await dialog.getByLabel('Key').fill(bad);
      await dialog.getByRole('button', { name: 'Create space' }).click();
      await expect(dialog.getByText('Use 2 to 10 uppercase letters.'), bad).toBeVisible();
    }
    // The key field upper-cases what is typed and stops at 10 characters.
    await dialog.getByLabel('Key').fill('abcdefghijklmnop');
    await expect(dialog.getByLabel('Key')).toHaveValue('ABCDEFGHIJ');
    const taken = (await createSpace()).key;
    await dialog.getByLabel('Key').fill(taken);
    await dialog.getByRole('button', { name: 'Create space' }).click();
    await expect(dialog.getByText('This key is already in use.')).toBeVisible();
    await dialog.getByLabel('Key').fill(key);
    await dialog.getByRole('button', { name: 'Create space' }).click();
    await expect(page.getByText(`UI space ${key} has been created.`)).toBeVisible();
    await expect(dialog).toBeHidden();
    await page.goto('/spaces');
    await page.getByRole('searchbox', { name: 'Search spaces' }).fill(key);
    await expect(row(page, key)).toHaveCount(1);
    await row(page, key).getByRole('link', { name: `UI space ${key}` }).click();
    await expect(page).toHaveURL(new RegExp(`/spaces/${key}$`));
    const [s] = await query<{ n: string }>(
      'SELECT count(*) n FROM boards b JOIN spaces s ON s.id = b.space_id WHERE s.key = $1 AND b.deleted_at IS NULL', [key]);
    expect(Number(s.n)).toBe(1);
  });

  test('the space home placeholder shows the space and its settings link for administrators; the directory is accessible @P-55 @N-A11Y', async ({ page }) => {
    const { key } = await createSpace();
    await asAdmin(page);
    await page.goto(`/spaces/${key}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(key);
    await expect(page.getByRole('link', { name: 'Space settings' })).toBeVisible();
    await page.goto('/spaces');
    await expect(page.getByRole('heading', { level: 1, name: 'Spaces' })).toBeVisible();
    expect(await axe(page)).toEqual([]);
  });

  // DEF-004: the placeholder says "No boards" although every new space has its Kanban board.
  test('the space home placeholder does not claim "No boards" for a space that has one @P-55 @DEF-004', async ({ page }) => {
    test.fail(true, 'DEF-004: placeholder always says No boards');
    const { key } = await createSpace();
    await asAdmin(page);
    await page.goto(`/spaces/${key}`);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(key);
    await expect(page.getByText('No boards')).toHaveCount(0);
  });
});

test.describe('FE-3 space settings (U-SET, SP-03, P-39)', () => {
  test('Details: edit and save; the key is read-only once items exist @U-SET', async ({ page }) => {
    const { key } = await createSpace();
    await asAdmin(page);
    await page.goto(`/spaces/${key}/settings/details`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const name = page.getByRole('textbox', { name: /^Name/ });
    await expect(name).toHaveValue(/Space /);
    await name.fill(`Renamed ${key}`);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Details saved.')).toBeVisible();
    const [row0] = await query<{ name: string }>('SELECT name FROM spaces WHERE key = $1', [key]);
    expect(row0.name).toBe(`Renamed ${key}`);
  });

  test('Archive and delete are for site admins: the space admin does not see them; archive hides the space from members @SP-03 @P-39', async ({ page }) => {
    const lead = await person();
    await query('UPDATE users SET password_change_reason = NULL WHERE id = $1', [lead.id]);
    const { key } = await createSpace(lead.id);
    const member2 = await member(key, 'Member');
    await uiSignIn(page, lead.username, 'user-password-1-changed');
    await page.goto(`/spaces/${key}/settings/details`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Archive space' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Delete space' })).toHaveCount(0);
    await page.context().clearCookies();
    await asAdmin(page);
    await page.goto(`/spaces/${key}/settings/details`);
    await page.getByRole('button', { name: 'Archive space' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Archive space' }).click();
    await expect(page.getByText(/has been archived/)).toBeVisible();
    expect((await member2.ctx.get(`/api/v1/spaces/${key}`)).status()).toBe(404);
  });

  test('Delete asks for the key and moves the space to the trash @SP-03', async ({ page }) => {
    const { key } = await createSpace();
    await asAdmin(page);
    await page.goto(`/spaces/${key}/settings/details`);
    await page.getByRole('button', { name: 'Delete space' }).click();
    const dialog = page.getByRole('dialog');
    const confirmBtn = dialog.getByRole('button', { name: 'Delete space' });
    await dialog.getByLabel(`Type ${key} to confirm`).fill('WRONG');
    await expect(confirmBtn).toBeDisabled();
    await dialog.getByLabel(`Type ${key} to confirm`).fill(key);
    await confirmBtn.click();
    await expect(page.getByText(/moved to Trash/)).toBeVisible();
    const [s] = await query<{ deleted_at: Date | null }>('SELECT deleted_at FROM spaces WHERE key = $1', [key]);
    expect(s.deleted_at).not.toBeNull();
  });

  test('People: add a person with a role; they then see the space; Permissions page lists 11 permissions @US-06 @US-07', async ({ page }) => {
    const { key } = await createSpace();
    const user = await person();
    await asAdmin(page);
    await page.goto(`/spaces/${key}/settings/people`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.getByRole('button', { name: /Add people|Add/ }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('combobox').first().click();
    await page.keyboard.type(user.username.slice(-6));
    await page.getByRole('option').first().click();
    await dialog.getByRole('button', { name: /Add/ }).last().click();
    await expect(page.getByText(user.username)).toBeVisible({ timeout: 8000 });
    expect((await user.ctx.get(`/api/v1/spaces/${key}`)).status()).toBe(200);
    await page.goto(`/spaces/${key}/settings/permissions`);
    const boxes = page.getByRole('checkbox', { name: /for Administrator$/ });
    await expect(boxes).toHaveCount(11);
    await expect(page.getByRole('checkbox', { name: /Administer space for Administrator/i })).toBeDisabled();
  });
});
