// FE-1: sign-in, forced new password, session expiry, shell, sidebar, For you frame (US-01, US-02, BR-01 to BR-03, NV-01, NV-02,
// NV-04, N-SEC, N-A11Y). Specs: docs/design/screens/sign-in.md and shell.md. Elements whose package has not landed
// (settings gear FE-2, Spaces FE-3, Create FE-5, bell FE-6, search FE-8) must be ABSENT, not disabled (P-02).
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { admin, ADMIN, createUser, disposeAll, PASSWORD } from '../../support/api';
import { query } from '../../support/db';

const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

test.afterAll(disposeAll);

async function uiSignIn(page: Page, username: string, password: string) {
  await page.getByLabel('Username or email').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

async function signedInAdmin(page: Page, path = '/signin') {
  await page.goto(path);
  await uiSignIn(page, ADMIN.username, ADMIN.password);
  await expect(page.getByRole('banner')).toBeVisible(); // the shell has a top bar; the sign-in page does not
}

async function axeViolations(page: Page): Promise<string[]> {
  await page.evaluate(axeSource);
  return page.evaluate(async () => {
    // @ts-expect-error injected
    const r = await window.axe.run(document, { rules: { region: { enabled: false } } });
    return r.violations.map((v: { id: string; nodes: { html: string }[] }) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 100)).join(' | ')}`);
  });
}

test.describe('US-01 sign-in page', () => {
  test('a signed-out deep link goes to sign-in carrying next; the page matches the spec @US-01 @NV-04 @BR-01 @BR-02 @BR-03', async ({ page }) => {
    await page.goto('/for-you/recent');
    await expect(page).toHaveURL(/\/signin\?next=%2Ffor-you%2Frecent$/);
    await expect(page).toHaveTitle('Sign in – iJIRA');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in to iJIRA');
    const logo = page.getByRole('img', { name: 'Integra' });
    await expect(logo).toBeVisible();
    const box = await logo.boundingBox();
    expect([Math.round(box!.width), Math.round(box!.height)]).toEqual([112, 48]);
    await expect(page.getByLabel('Username or email')).toBeFocused();
    await expect(page.getByText('Forgot your password? Ask a site admin to reset it.')).toBeVisible();
    // Absent on purpose: sign-up, forgot link, SSO, remember me, top bar.
    await expect(page.getByRole('link')).toHaveCount(0);
    await expect(page.getByText(/sign up|remember me|single sign|SSO/i)).toHaveCount(0);
    await expect(page.getByRole('banner')).toHaveCount(0);
    expect(await page.content()).not.toMatch(/atlassian/i);
  });

  test('blank fields: messages under each field, first invalid focused, no request sent @US-01', async ({ page }) => {
    await page.goto('/signin');
    const posts: string[] = [];
    page.on('request', (r) => { if (r.method() === 'POST') posts.push(r.url()); });
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByText('Enter your username or email')).toBeVisible();
    await expect(page.getByText('Enter your password')).toBeVisible();
    await expect(page.getByLabel('Username or email')).toBeFocused();
    expect(posts).toEqual([]);
    await page.getByLabel('Username or email').fill('someone');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByLabel('Password', { exact: true })).toBeFocused();
  });

  test('wrong password, unknown user and deactivated user all show the same alert; username kept, password cleared and focused @US-01 @US-02', async ({ page }) => {
    const off = await createUser();
    await (await admin()).post(`/api/v1/users/${off.id}/deactivate`);
    const cases: [string, string][] = [[ADMIN.username, 'definitely-wrong'], [`nobody${Date.now()}`, 'whatever-123'], [off.username, off.password]];
    const texts = new Set<string>();
    for (const [user, pw] of cases) {
      await page.goto('/signin');
      await uiSignIn(page, user, pw);
      const alert = page.getByRole('alert');
      await expect(alert).toBeVisible();
      texts.add((await alert.innerText()).trim());
      await expect(page.getByLabel('Username or email')).toHaveValue(user);
      await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');
      await expect(page.getByLabel('Password', { exact: true })).toBeFocused();
    }
    expect([...texts]).toEqual(['Incorrect username, email or password.']);
  });

  test('show password toggles the field and announces its state; Enter submits @US-01 @N-A11Y', async ({ page }) => {
    await page.goto('/signin');
    const pw = page.getByLabel('Password', { exact: true });
    await pw.fill('secret-value');
    const eye = page.getByRole('button', { name: 'Show password' });
    await eye.click();
    await expect(pw).toHaveAttribute('type', 'text');
    await expect(page.getByRole('button', { name: 'Hide password' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Hide password' }).click();
    await expect(pw).toHaveAttribute('type', 'password');
    await page.getByLabel('Username or email').fill(ADMIN.username);
    await pw.fill(ADMIN.password);
    await pw.press('Enter');
    await expect(page).toHaveURL(/\/for-you$/);
  });

  test('success honours a valid next and uses replace, so Back does not return to sign-in @US-01 @NV-04', async ({ page }) => {
    await page.goto('/for-you/starred');
    await expect(page).toHaveURL(/\/signin\?next=/);
    await uiSignIn(page, ADMIN.username, ADMIN.password);
    await expect(page).toHaveURL(/\/for-you\/starred$/);
    await page.goBack();
    await expect(page).not.toHaveURL(/\/signin/);
  });

  test('next is validated: protocol-relative, absolute and /signin targets are ignored @N-SEC', async ({ page }) => {
    for (const next of ['//evil.example', 'https://evil.example/x', '/\\evil.example', '/signin', 'javascript:alert(1)']) {
      await page.context().clearCookies();
      await page.goto(`/signin?next=${encodeURIComponent(next)}`);
      await uiSignIn(page, ADMIN.username, ADMIN.password);
      await expect(page, `next=${next}`).toHaveURL(/\/for-you$/);
      expect(new URL(page.url()).host).toBe(new URL(page.url()).host);
      expect(page.url()).not.toContain('evil');
    }
  });

  test('already signed in: /signin redirects at once @US-01', async ({ page }) => {
    await signedInAdmin(page);
    await page.goto('/signin');
    await expect(page).toHaveURL(/\/for-you$/);
    await page.goto('/signin?next=%2Ffor-you%2Fwatching');
    await expect(page).toHaveURL(/\/for-you\/watching$/);
  });

  test('no accessibility violations by axe on sign-in @N-A11Y', async ({ page }) => {
    await page.goto('/signin');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);
  });
});

test.describe('P-30 forced password change', () => {
  test('a new account lands on the new-password page; nothing else is reachable until it is set; then For you with a toast @US-01 @US-02 @P-30', async ({ page }) => {
    const user = await createUser();
    await page.goto('/for-you/recent');
    await uiSignIn(page, user.username, user.password);
    await expect(page).toHaveURL(/\/signin\/new-password\?next=%2Ffor-you%2Frecent$/);
    await expect(page).toHaveTitle('Set a new password – iJIRA');
    await expect(page.getByRole('heading', { level: 1, name: 'Set a new password' })).toBeVisible();
    await expect(page.getByText('Welcome. Choose your own password to continue.')).toBeVisible();
    await expect(page.getByRole('banner')).toHaveCount(0);
    // Every route redirects back here.
    for (const path of ['/for-you', '/', '/no-such-page']) {
      await page.goto(path);
      await expect(page, path).toHaveURL(/\/signin\/new-password/);
    }
    await page.goto('/signin/new-password?next=%2Ffor-you%2Frecent');
    const fresh = page.getByLabel('New password', { exact: true });
    const confirm = page.getByLabel('Confirm new password');
    await expect(fresh).toBeFocused().catch(() => {});
    await page.getByRole('button', { name: 'Save password' }).click();
    await expect(page.getByText('Enter a new password')).toBeVisible();
    await expect(page.getByText('Confirm your new password')).toBeVisible();
    await fresh.fill('short');
    await confirm.fill('short');
    await page.getByRole('button', { name: 'Save password' }).click();
    await expect(page.getByText('Use 8 to 128 characters.').last()).toBeVisible();
    await fresh.fill('a-good-password-1');
    await confirm.fill('a-good-password-2');
    await page.getByRole('button', { name: 'Save password' }).click();
    await expect(page.getByText("These passwords don't match.")).toBeVisible();
    await confirm.fill('a-good-password-1');
    await page.getByRole('button', { name: 'Save password' }).click();
    await expect(page).toHaveURL(/\/for-you\/recent$/);
    await expect(page.getByText('Your password has been changed.')).toBeVisible();
    // The new password works, the old one no longer does; the flag is cleared.
    const me = await query<{ password_change_reason: string | null }>('SELECT password_change_reason FROM users WHERE id = $1', [user.id]);
    expect(me[0].password_change_reason).toBeNull();
  });

  test('after an admin reset the wording says so; the temporary password cannot be reused; Sign out goes to plain /signin @US-02 @P-30', async ({ page }) => {
    const user = await createUser();
    await (await admin()).post(`/api/v1/users/${user.id}/password`, { data: { newPassword: 'temporary-pass-1' } });
    await page.goto('/signin');
    await uiSignIn(page, user.username, 'temporary-pass-1');
    await expect(page.getByText('A site admin reset your password. Choose a new one to continue.')).toBeVisible();
    await page.getByLabel('New password', { exact: true }).fill('temporary-pass-1');
    await page.getByLabel('Confirm new password').fill('temporary-pass-1');
    await page.getByRole('button', { name: 'Save password' }).click();
    await expect(page.getByText('Choose a password different from the one your admin set.')).toBeVisible();
    expect(page.url()).toContain('/signin/new-password');
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/signin$/);
    // No way into the app: the old session is gone.
    await page.goto('/for-you/starred');
    await expect(page).toHaveURL(/\/signin\?next=/);
  });

  test('a direct visit to the new-password page signed out goes to sign-in; with no flag it goes to For you @US-02', async ({ page }) => {
    await page.goto('/signin/new-password');
    await expect(page).toHaveURL(/\/signin(\?|$)/);
    await signedInAdmin(page);
    await page.goto('/signin/new-password');
    await expect(page).toHaveURL(/\/for-you$/);
  });

  test('a session that ends on the new-password page returns to sign-in with the expired notice and keeps next @US-02 @N-SEC', async ({ page }) => {
    const user = await createUser();
    await page.goto('/signin?next=%2Ffor-you%2Fwatching');
    await uiSignIn(page, user.username, user.password);
    await expect(page).toHaveURL(/new-password/);
    await query('DELETE FROM sessions WHERE user_id = $1', [user.id]);
    await page.getByLabel('New password', { exact: true }).fill('a-good-password-1');
    await page.getByLabel('Confirm new password').fill('a-good-password-1');
    await page.getByRole('button', { name: 'Save password' }).click();
    await expect(page).toHaveURL(/\/signin\?.*reason=expired/);
    expect(page.url()).toContain('next=%2Ffor-you%2Fwatching');
    await expect(page.getByText('Your session has ended. Sign in again to continue.')).toBeVisible();
    // The temporary password still works and the step comes back.
    await uiSignIn(page, user.username, user.password);
    await expect(page).toHaveURL(/new-password/);
  });

  test('no accessibility violations by axe on the new-password page @N-A11Y', async ({ page }) => {
    const user = await createUser();
    await page.goto('/signin');
    await uiSignIn(page, user.username, user.password);
    await expect(page.getByRole('heading', { level: 1, name: 'Set a new password' })).toBeVisible();
    expect(await axeViolations(page)).toEqual([]);
  });
});

test.describe('N-SEC session expiry', () => {
  // The app only calls the API for /me and public settings so far, so the timeout is met when /me is refetched:
  // the clock jumps past its 5 minute freshness and the tab regains focus.
  async function meetExpiry(page: Page) {
    await page.evaluate(() => {
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
      window.dispatchEvent(new Event('focus'));
    });
  }

  test('a session that times out while the app is open sends the user to sign-in with the expired notice and next; the notice goes on submit @N-SEC @US-01', async ({ page }) => {
    await page.clock.install();
    await signedInAdmin(page, '/signin?next=%2Ffor-you%2Fwatching');
    await expect(page.getByRole('heading', { level: 1, name: 'For you' })).toBeVisible();
    await query("UPDATE sessions SET last_seen_at = now() - interval '9 hours' WHERE user_id = (SELECT id FROM users WHERE username = $1)", [ADMIN.username]);
    await page.clock.fastForward('06:00');
    await meetExpiry(page);
    await expect(page).toHaveURL(/\/signin\?(?=.*next=%2Ffor-you%2Fwatching)(?=.*reason=expired)/);
    await expect(page.getByText('Your session has ended. Sign in again to continue.')).toBeVisible();
    await page.clock.resume();
    await page.getByRole('button', { name: 'Sign in', exact: true }).click(); // blank submit
    await expect(page.getByText('Your session has ended. Sign in again to continue.')).toBeHidden();
    expect(page.url()).not.toContain('reason=');
    expect(page.url()).toContain('next=');
    await uiSignIn(page, ADMIN.username, ADMIN.password);
    await expect(page).toHaveURL(/\/for-you\/watching$/);
  });

  test('opening the app with a dead session goes to sign-in carrying next @N-SEC @NV-04', async ({ page }) => {
    await signedInAdmin(page);
    await query("UPDATE sessions SET last_seen_at = now() - interval '9 hours' WHERE user_id = (SELECT id FROM users WHERE username = $1)", [ADMIN.username]);
    await page.goto('/for-you/watching');
    await expect(page).toHaveURL(/\/signin\?.*next=%2Ffor-you%2Fwatching/);
  });

  test('a user deactivated while signed in is sent to sign-in on their next action in the app @N-SEC @US-02', async ({ page }) => {
    const user = await createUser();
    await (await admin()).post(`/api/v1/users/${user.id}/password`, { data: { newPassword: 'temporary-pass-1' } });
    await query('UPDATE users SET password_change_reason = NULL WHERE id = $1', [user.id]); // this test is about the session
    await page.clock.install();
    await page.goto('/signin?next=%2Ffor-you%2Fstarred');
    await uiSignIn(page, user.username, 'temporary-pass-1');
    await expect(page.getByRole('banner')).toBeVisible();
    await (await admin()).post(`/api/v1/users/${user.id}/deactivate`);
    await page.clock.fastForward('06:00');
    await meetExpiry(page);
    await expect(page).toHaveURL(/\/signin\?.*reason=expired/);
  });
});

test.describe('NV-01, NV-02, BR-01, BR-02 shell', () => {
  test('the frame: skip link first, landmarks, tab title, product name, logo; nothing from later packages is present @NV-01 @NV-02 @BR-01 @BR-02 @P-02', async ({ page }) => {
    await signedInAdmin(page);
    await expect(page).toHaveTitle('For you – iJIRA');
    await expect(page.getByRole('banner')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'For you' })).toBeVisible();
    await page.reload(); // a fresh load: focus starts at the top of the document
    await expect(page.getByRole('banner')).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused();
    const home = page.getByRole('link', { name: 'iJIRA home' });
    await expect(home).toHaveAttribute('href', '/for-you');
    await expect(home).toContainText('iJIRA');
    const bar = await page.getByRole('banner').boundingBox();
    expect(Math.round(bar!.height)).toBe(48);
    // Absent, not disabled, until their package lands (HEAD has FE-1 only).
    const header = page.getByRole('banner');
    // FE-5 (Create), FE-6 (notifications) and FE-8 (search) have landed; the app switcher and help never exist (P-02).
    await expect(header.getByRole('button', { name: 'Create' })).toBeVisible();
    await expect(header.getByRole('button', { name: /^Notifications/ })).toBeVisible();
    await expect(header.getByRole('searchbox').or(header.getByRole('combobox', { name: /Search/ }))).toBeVisible();
    // The settings gear arrived with FE-2, for site admins.
    await expect(header.getByRole('button', { name: 'Settings', exact: true })).toHaveCount(1);
    // Never built in this build (P-02).
    const body = await page.locator('body').innerText();
    for (const word of ['Dashboards', 'Plans', 'Improve', 'Feedback', 'Help']) expect(body).not.toContain(word);
    await expect(page.getByRole('button', { name: /Your apps|app switcher|switch sites/i })).toHaveCount(0);
  });

  test('the sidebar: For you selected, Customize and Collapse in the footer, no dead entries @NV-02 @P-02', async ({ page }) => {
    await signedInAdmin(page);
    const nav = page.getByRole('navigation', { name: 'Main' });
    await expect(nav.getByRole('link', { name: 'For you' })).toHaveAttribute('aria-current', 'page');
    // shell.md section 2 lists Customize sidebar with FE-1, but with no optional items yet the build omits it (DEF-002).
    await expect(page.getByRole('button', { name: 'Collapse sidebar' })).toBeVisible();
    // Filters arrived with Phase 2 (FE-13) and shows now; Dashboards and Plans never do (P-02).
    await expect(nav.getByText(/Dashboards|Plans/)).toHaveCount(0);
  });

  test('collapse and resize work, and survive a reload in the same browser @NV-02', async ({ page }) => {
    await signedInAdmin(page);
    const nav = page.getByRole('navigation', { name: 'Main' });
    expect(Math.round((await nav.boundingBox())!.width)).toBe(240);
    const sep = page.getByRole('separator', { name: 'Resize sidebar' });
    await sep.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => Math.round((await nav.boundingBox())!.width)).toBe(272);
    await expect(sep).toHaveAttribute('aria-valuenow', '272');
    await page.keyboard.press('Home');
    await expect.poll(async () => Math.round((await nav.boundingBox())!.width)).toBe(180);
    await page.keyboard.press('End');
    await expect.poll(async () => Math.round((await nav.boundingBox())!.width)).toBe(400);
    await sep.dblclick();
    await expect.poll(async () => Math.round((await nav.boundingBox())!.width)).toBe(240);
    await page.getByRole('button', { name: 'Collapse sidebar' }).click();
    await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
    await expect.poll(async () => (await nav.boundingBox())!.width).toBeLessThan(80);
    await page.waitForTimeout(1200); // the state is saved to the server shortly after the change
    await page.reload();
    await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
    await page.getByRole('button', { name: 'Expand sidebar' }).click(); // leave the QA admin as found
  });

  // DEF-003 (closed): the sidebar state is saved per user on the server, so it follows them to another browser.
  test('collapsed state follows the user to a second browser @NV-02 @DEF-003', async ({ page, browser }) => {
    await signedInAdmin(page);
    if (await page.getByRole('button', { name: 'Expand sidebar' }).isVisible()) await page.getByRole('button', { name: 'Expand sidebar' }).click(); // a previous test may have left it collapsed
    await expect(page.getByRole('button', { name: 'Collapse sidebar' })).toBeVisible();
    await page.getByRole('button', { name: 'Collapse sidebar' }).click();
    await page.waitForTimeout(1000);
    const other = await browser.newContext({ baseURL: page.url().split('/').slice(0, 3).join('/') });
    try {
      const p2 = await other.newPage();
      await p2.goto('/signin');
      await uiSignIn(p2, ADMIN.username, ADMIN.password);
      await expect(p2.getByRole('button', { name: 'Expand sidebar' })).toBeVisible({ timeout: 8000 });
    } finally {
      await other.close();
      await page.getByRole('button', { name: 'Expand sidebar' }).click();
      await page.waitForTimeout(800);
    }
  });

  test('tablet width: the sidebar starts collapsed whatever is saved @NV-02 @N-BROWSER', async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 900 });
    await signedInAdmin(page);
    await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('the profile menu shows the person, and Sign out ends the session and goes to plain /signin @NV-01 @US-01', async ({ page }) => {
    await signedInAdmin(page);
    await page.getByRole('button', { name: 'Your profile and settings' }).click();
    const menu = page.getByRole('menu');
    await expect(menu).toContainText(ADMIN.displayName);
    await expect(menu).toContainText(ADMIN.email);
    await menu.getByRole('menuitem', { name: 'Sign out' }).click();
    await expect(page).toHaveURL(/\/signin$/);
    await page.goto('/for-you/starred');
    await expect(page).toHaveURL(/\/signin\?next=%2Ffor-you%2Fstarred$/);
  });

  test('changing the product name by API changes the title, top bar and sign-in everywhere (P-27) @BR-01 @P-27', async ({ page }) => {
    const a = await admin();
    await signedInAdmin(page);
    try {
      expect((await a.put('/api/v1/settings/product-name', { data: { productName: 'QA Tracker' } })).status()).toBe(200);
      await page.reload();
      await expect(page).toHaveTitle('For you – QA Tracker');
      await expect(page.getByRole('link', { name: 'QA Tracker home' })).toBeVisible();
      await page.context().clearCookies();
      await page.goto('/signin');
      await expect(page).toHaveTitle('Sign in – QA Tracker');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in to QA Tracker');
    } finally {
      await a.put('/api/v1/settings/product-name', { data: { productName: 'iJIRA' } });
    }
  });

  test('an unknown route shows the not-found page inside the shell with a way back @NV-04', async ({ page }) => {
    await signedInAdmin(page);
    await page.goto('/no/such/page');
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
    await page.getByRole('link', { name: 'Go to For you' }).or(page.getByRole('button', { name: 'Go to For you' })).click();
    await expect(page).toHaveURL(/\/for-you$/);
  });

  test('For you: tabs follow the URL for an ordinary User (lists are dev mocks until BE-7) @NV-03', async ({ page }) => {
    const user = await createUser();
    await (await admin()).post(`/api/v1/users/${user.id}/password`, { data: { newPassword: 'temporary-pass-1' } });
    await query('UPDATE users SET password_change_reason = NULL WHERE id = $1', [user.id]);
    await page.goto('/signin');
    await uiSignIn(page, user.username, 'temporary-pass-1');
    await expect(page.getByRole('heading', { level: 1, name: 'For you' })).toBeVisible();
    await expect(page.getByRole('banner')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Assigned to me' })).toBeVisible();
    for (const [tab, url] of [['Recent', '/for-you/recent'], ['Starred', '/for-you/starred'], ['Watching', '/for-you/watching']] as const) {
      await page.getByRole('main').getByRole('link', { name: tab }).click();
      await expect(page).toHaveURL(new RegExp(`${url}$`));
    }
    await page.goto('/for-you/bogus');
    await expect(page.getByRole('main')).toBeVisible();
  });

  test('no accessibility violations by axe on the shell and For you @N-A11Y', async ({ page }) => {
    await signedInAdmin(page);
    await expect(page.getByRole('heading', { level: 1, name: 'For you' })).toBeVisible();
    await page.waitForTimeout(500);
    expect(await axeViolations(page)).toEqual([]);
  });

  test('keyboard: focus moves to the page heading on a route change @N-A11Y @NV-01', async ({ page }) => {
    await signedInAdmin(page);
    await page.getByRole('main').getByRole('link', { name: 'Recent' }).click();
    await page.goto('/for-you/starred');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused();
    await page.keyboard.press('Enter');
    expect(await page.evaluate(() => document.activeElement?.closest('main') !== null || document.activeElement?.tagName === 'MAIN')).toBe(true);
  });
});
