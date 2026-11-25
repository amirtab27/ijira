import { open, signIn, shot, step, out } from './ulib.mjs';
const h = await open({ width: 1440, height: 900 }); const { page } = h; await signIn(page, 'priya.nair');
await step(h, 'D-pie', async () => {
  await page.goto('/spaces/PTB/boards/1/reports/pie-chart'); await page.waitForTimeout(1800);
  await page.getByRole('button', { name: /^Done, 61/ }).click(); await page.waitForTimeout(1500); await shot(h, 'D-pie-drill');
  const panel = page.locator('[class*=drill]').first(); out('drill panel text', (await panel.innerText()).replace(/\n+/g, ' | ').slice(0, 400));
  out('drill rows', await panel.locator('li, tr, [role=row]').count());
});
await step(h, 'D-open-search', async () => { await page.getByRole('button', { name: /Open in search/ }).click(); await page.waitForTimeout(1800); out('open in search url', decodeURIComponent(page.url()).replace('http://127.0.0.1:5340', '')); out('search count text', (await page.locator('main').innerText()).split('\n').filter((l) => /work item|results/i.test(l)).slice(0, 3).join(' | ')); await shot(h, 'D-search-from-drill'); });
await h.browser.close();
