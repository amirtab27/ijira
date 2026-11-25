import { open, signIn, shot, step, out } from './ulib.mjs';
const h = await open({ width: 1440, height: 900 }); const { page } = h; await signIn(page, 'priya.nair');
const pages = [[1, 'burndown'], [1, 'burnup'], [1, 'velocity'], [1, 'epic-burndown'], [1, 'release-burndown'], [1, 'version-report'], [1, 'cumulative-flow'], [1, 'created-vs-resolved'], [1, 'average-age'], [1, 'user-workload'], [3, 'created-vs-resolved'], [3, 'user-workload'], [3, 'cumulative-flow']];
for (const [b, r] of pages) await step(h, `T-${b}-${r}`, async () => {
  await page.goto(`/spaces/PTB/boards/${b}/reports/${r}`); await page.waitForTimeout(1800);
  const tiles = await page.locator('main button[class*=tileButton]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  const res = [];
  for (let i = 0; i < tiles.length; i++) {
    await page.goto(`/spaces/PTB/boards/${b}/reports/${r}`); await page.waitForTimeout(1200);
    await page.locator('main button[class*=tileButton]').nth(i).click(); await page.waitForTimeout(1200);
    const panel = page.locator('[class*=drill]').first(); const head = (await panel.innerText().catch(() => '(no panel)')).split('\n')[0];
    res.push(`${tiles[i]} => ${head}`);
  }
  out(`TILES ${b}/${r}: ${res.join(' ;; ')}`);
});
await h.browser.close();
