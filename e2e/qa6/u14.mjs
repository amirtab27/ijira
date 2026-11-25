import { open, signIn, shot, step, out, axe } from './ulib.mjs';
const h = await open({ width: Number(process.argv[2] || 1440), height: Number(process.argv[3] || 900) }); const { page } = h; await signIn(page, 'priya.nair');
const txt = async () => (await page.locator('main').innerText()).replace(/\n+/g, ' | ');
for (const b of [1, 3]) await step(h, 'C' + b, async () => {
  await page.goto(`/spaces/PTB/boards/${b}/reports/cumulative-flow`); await page.waitForTimeout(2000);
  const plot = page.locator('main [tabindex="0"]').filter({ has: page.locator('svg') }).first(); const alt = page.locator('main [role=application], main svg[tabindex="0"], main [class*=surface][tabindex]').first();
  const target = (await plot.count()) ? plot : alt; out('cfd plot focusable', await target.count());
  await target.focus(); for (let i = 0; i < 29; i++) await page.keyboard.press('ArrowRight'); await page.waitForTimeout(300);
  out(`board ${b} live`, (await page.locator('[aria-live]').allInnerTexts()).filter(Boolean).join(' / ').slice(0, 160));
  await page.keyboard.press('Enter'); await page.waitForTimeout(1500); const panel = page.locator('[class*=drill]').first(); out(`board ${b} cfd drill head`, (await panel.innerText().catch(() => '(no panel)')).split('\n').slice(0, 2).join(' | ')); await shot(h, `C${b}-cfd-drill`, `| axe=${(await axe(page)).join(',') || 'none'}`);
});
await step(h, 'C-click', async () => { await page.goto('/spaces/PTB/boards/1/reports/cumulative-flow'); await page.waitForTimeout(2000); const box = await page.locator('main svg').first().boundingBox(); await page.mouse.click(box.x + box.width - 60, box.y + box.height * 0.8); await page.waitForTimeout(1500); out('click on band -> drill', (await page.locator('[class*=drill]').first().innerText().catch(() => '(no panel)')).split('\n').slice(0, 2).join(' | ')); await shot(h, 'C-cfd-click'); });
await step(h, 'C-pie', async () => { await page.goto('/spaces/PTB/boards/1/reports/pie-chart'); await page.waitForTimeout(1800); out('pie legend order', (await page.locator('main button[class*=pieEntry]').evaluateAll((e) => e.map((x) => x.getAttribute('aria-label')))).join(' | ')); });
for (const r of ['pie-chart', 'created-vs-resolved', 'user-workload', '']) await step(h, 'A' + r, async () => { await page.goto(`/spaces/PTB/boards/1/reports/${r}`); await page.waitForTimeout(1800); out('axe', r || 'home', (await axe(page)).join(',') || 'none'); });
await step(h, 'A-dash', async () => { await page.goto('/dashboards/1'); await page.waitForTimeout(2200); out('axe dashboard 1', (await axe(page)).join(',') || 'none'); });
await h.browser.close();
