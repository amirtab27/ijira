import { open, signIn, shot, step, out } from './ulib.mjs';
const size = { width: Number(process.argv[2] || 1440), height: Number(process.argv[3] || 900) };
const h = await open(size); const { page } = h; await signIn(page, 'priya.nair');
const pages = [[1, 'burndown'], [1, 'burnup'], [1, 'velocity'], [1, 'epic-burndown'], [1, 'release-burndown'], [1, 'version-report'], [1, 'cumulative-flow'], [1, 'control-chart'], [1, 'created-vs-resolved'], [1, 'average-age'], [1, 'user-workload'], [1, 'pie-chart'], [3, 'cumulative-flow'], [3, 'control-chart'], [3, 'created-vs-resolved'], [3, 'average-age'], [3, 'user-workload'], [3, 'pie-chart']];
for (const [b, r] of pages) await step(h, `K-${b}-${r}`, async () => {
  await page.goto(`/spaces/PTB/boards/${b}/reports/${r}`); await page.waitForTimeout(1600);
  const btn = page.getByRole('button', { name: /Show data table/ }); const has = await btn.count();
  let tbl = 'no toggle';
  if (has) { await btn.click(); await page.waitForTimeout(500); const t = page.locator('main table').first(); const rows = await t.locator('tbody tr').count(); const hdr = (await t.locator('thead th').allInnerTexts()).join('|'); tbl = `table rows=${rows} hdr=${hdr} expanded=${await page.getByRole('button', { name: /Hide data table/ }).getAttribute('aria-expanded')}`; }
  // keyboard: focus the chart region, arrow, read the live text
  const plot = page.locator('main [role=application], main [role=img][tabindex], main [tabindex="0"][class*=plot], main svg[tabindex="0"], main [class*=surface][tabindex]').first();
  let kb = 'no focusable plot';
  if (await plot.count()) { await plot.focus(); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(250); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(250); const live = await page.locator('[aria-live]').allInnerTexts(); kb = 'live=' + live.filter(Boolean).join(' / ').slice(0, 140) + ' | tooltip=' + ((await page.locator('[role=tooltip]').first().innerText().catch(() => '')).replace(/\n/g, ' ').slice(0, 100)); }
  await shot(h, `K${b}-${r}-table`, `| ${tbl} | ${kb}`);
});
await h.browser.close();
