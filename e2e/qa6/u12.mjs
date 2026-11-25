import { open, signIn, shot, step, out, axe } from './ulib.mjs';
import { login } from './lib.mjs';
const txt = async (page) => (await page.locator('main').innerText()).replace(/\n+/g, ' | ');
// ines: no dashboards
let h = await open({ width: 1440, height: 900 }); let page = h.page; await signIn(page, 'ines.costa');
await step(h, 'X-ines', async () => { await page.goto('/for-you'); await page.waitForTimeout(2000); out('ines for-you tabs', (await page.locator('main [role=tab], main a[role=tab], main button[role=tab]').allInnerTexts()).join(' | '), 'url', page.url().replace('http://127.0.0.1:5340', '')); await shot(h, 'X-ines-foryou');
  for (const u of ['/dashboards/1', '/dashboards/2', '/dashboards/999']) { await page.goto(u); await page.waitForTimeout(1500); out('ines', u, '->', (await txt(page)).slice(0, 150)); } await shot(h, 'X-ines-hidden-dashboard'); await page.goto('/dashboards'); await page.waitForTimeout(1500); out('ines dashboards list', (await txt(page)).slice(0, 300)); await shot(h, 'X-ines-dashboards'); });
await h.ctx.close();
// ravi: copy
h = await open({ width: 1440, height: 900 }); page = h.page; await signIn(page, 'ravi.menon');
await step(h, 'X-copy', async () => { await page.goto('/dashboards/1'); await page.waitForTimeout(1800); await page.getByRole('button', { name: 'Copy dashboard' }).click(); await page.waitForTimeout(1500); out('after Copy dashboard url', page.url().replace('http://127.0.0.1:5340', ''), '|', (await txt(page)).slice(0, 260)); await shot(h, 'X-copy-result'); });
await step(h, 'X-shared-tab', async () => { await page.goto('/dashboards'); await page.waitForTimeout(1500); await page.getByRole('tab', { name: /Shared with me/ }).click(); await page.waitForTimeout(900); out('ravi shared tab', (await txt(page)).slice(0, 400)); await shot(h, 'X-shared-tab'); });
await h.ctx.close();
// priya: default dashboard becomes first tab on For you
const api = await login('priya.nair'); const list = (await api.get('/dashboards?scope=mine')).body.items; const mine = list.find((d) => d.name === 'QA6 board');
await api.put(`/dashboards/${mine.id}/default`, { isDefault: true });
h = await open({ width: 1440, height: 900 }); page = h.page; await signIn(page, 'priya.nair');
await step(h, 'X-default', async () => { await page.goto('/'); await page.waitForTimeout(2200); out('priya / ->', page.url().replace('http://127.0.0.1:5340', ''), '|', (await txt(page)).slice(0, 220)); await shot(h, 'X-priya-default');
  await api.put(`/dashboards/${mine.id}/default`, { isDefault: false }); await page.goto('/for-you'); await page.waitForTimeout(2000); out('after clearing default, for-you shows', (await txt(page)).slice(0, 140), '| tabs', (await page.getByRole('tab').allInnerTexts()).join(',')); });
await h.browser.close();
