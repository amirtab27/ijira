import { open, signIn, shot, step, out, axe } from './ulib.mjs';
const size = { width: Number(process.argv[2] || 1440), height: Number(process.argv[3] || 900) };
const h = await open(size); const { page } = h; await signIn(page, 'ravi.menon');
const txt = async () => (await page.locator('main').innerText()).replace(/\n+/g, ' | ');
await step(h, 'F-foryou', async () => { await page.goto('/'); await page.waitForTimeout(2500); out('landing url', page.url().replace('http://127.0.0.1:5340', '')); out('for you tabs', (await page.getByRole('tab').allInnerTexts()).join(' | ')); out('for you main', (await txt()).slice(0, 500)); await shot(h, 'F-foryou', `| axe=${(await axe(page)).join(',') || 'none'}`); });
await step(h, 'F-sidebar', async () => { out('sidebar links', (await page.locator('nav a, aside a').allInnerTexts()).join(' | ')); await page.getByRole('link', { name: 'Dashboards' }).first().click(); await page.waitForTimeout(1500); out('dashboards url', page.url().replace('http://127.0.0.1:5340', '')); out('dashboards main', (await txt()).slice(0, 600)); await shot(h, 'F-dashboards-list', `| axe=${(await axe(page)).join(',') || 'none'}`); });
await step(h, 'F-shared', async () => { await page.goto('/dashboards/1'); await page.waitForTimeout(2500); out('shared dashboard main', (await txt()).slice(0, 700)); out('buttons', (await page.locator('main').getByRole('button').allInnerTexts()).filter(Boolean).slice(0, 14).join(' | ')); await shot(h, 'F-shared-dashboard', `| axe=${(await axe(page)).join(',') || 'none'}`); });
await h.browser.close();
