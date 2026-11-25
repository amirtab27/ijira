import { open, signIn, shot, step, out, axe } from './ulib.mjs';
const size = { width: Number(process.argv[2] || 1440), height: Number(process.argv[3] || 900) };
const h = await open(size); const { page } = h; await signIn(page, 'priya.nair');
const txt = async () => (await page.locator('main').innerText()).replace(/\n+/g, ' | ');
await step(h, 'P-list', async () => { await page.goto('/dashboards'); await page.waitForTimeout(2000); out('list main', (await txt()).slice(0, 700)); out('list buttons', (await page.locator('main').getByRole('button').allInnerTexts()).filter(Boolean).join(' | ')); await shot(h, 'P-dashboards-list', `| axe=${(await axe(page)).join(',') || 'none'}`); });
await step(h, 'P-open', async () => { await page.goto('/dashboards/1'); await page.waitForTimeout(2500); out('own dashboard buttons', (await page.locator('main').getByRole('button').allInnerTexts()).filter(Boolean).slice(0, 20).join(' | ')); await shot(h, 'P-dashboard-own', `| axe=${(await axe(page)).join(',') || 'none'}`); });
await h.browser.close();
