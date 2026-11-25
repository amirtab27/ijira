import { open, signIn, shot, out } from './ulib.mjs';
const h = await open({ width: 1440, height: 900 }); const { page } = h; await signIn(page, 'ravi.menon');
await page.goto('/dashboards'); await page.waitForTimeout(1800);
out('mine', (await page.locator('main').innerText()).replace(/\n+/g, ' | ').slice(0, 200));
await page.getByRole('link', { name: 'Shared with me' }).click(); await page.waitForTimeout(1500); await shot(h, 'S-shared-tab');
out('shared', (await page.locator('main').innerText()).replace(/\n+/g, ' | ').slice(0, 300), '| url', page.url().replace('http://127.0.0.1:5340', ''));
const sort = page.getByRole('combobox', { name: /Sort/ }); out('sort control', await sort.count()); if (await sort.count()) { await sort.click(); out('sort options', (await page.getByRole('option').allInnerTexts()).join(' | ')); await page.getByRole('option', { name: /recent/i }).click(); await page.waitForTimeout(1200); out('after sort recent', (await page.locator('main').innerText()).replace(/\n+/g, ' | ').slice(0, 200)); }
await h.browser.close();
