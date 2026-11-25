import { open, signIn, shot, out } from './ulib.mjs';
const h = await open({ width: 1440, height: 900 }); const { page } = h; await signIn(page, 'priya.nair');
for (const b of [1]) { await page.goto(`/spaces/PTB/boards/${b}/reports/cumulative-flow`); await page.waitForTimeout(2000);
  const box = await page.locator('main svg').evaluateAll((s) => { const b = s.map((x) => x.getBoundingClientRect()).sort((a, c) => c.width * c.height - a.width * a.height)[0]; return { x: b.x, y: b.y, width: b.width, height: b.height }; }); out('svg box', JSON.stringify(box));
  for (const fx of [0.5, 0.9, 0.97]) for (const fy of [0.15, 0.35, 0.55, 0.75, 0.9]) {
    await page.goto(`/spaces/PTB/boards/${b}/reports/cumulative-flow`); await page.waitForTimeout(1200);
    await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy); await page.waitForTimeout(700);
    const head = await page.locator('[class*=drill]').first().innerText().catch(() => '(none)'); out(`click x=${fx} y=${fy}`, head.split('\n')[0]);
  } }
await h.browser.close();
