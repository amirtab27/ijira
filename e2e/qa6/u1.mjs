import { open, signIn, shot, step, axe, out } from './ulib.mjs';
const size = { width: Number(process.argv[2] || 1440), height: Number(process.argv[3] || 900) };
const h = await open(size); const { page } = h; await signIn(page, 'priya.nair');
const scrum = ['burndown', 'burnup', 'sprint-report', 'velocity', 'completed-sprints', 'epic-burndown', 'release-burndown', 'version-report'];
const general = ['cumulative-flow', 'control-chart', 'created-vs-resolved', 'average-age', 'time-tracking', 'user-workload', 'pie-chart'];
async function inspect(board, r) {
  await page.goto(`/spaces/PTB/boards/${board}/reports/${r}`); await page.waitForTimeout(1800);
  const info = await page.evaluate(() => { const m = document.querySelector('main') ?? document.body; const t = m.innerText; return { h1: document.querySelector('h1')?.innerText, h2: [...m.querySelectorAll('h2')].map((x) => x.innerText).slice(0, 2), subtitle: (t.match(/(Remaining|Completed|work items|hours|story points|minutes|Hours|Story points)[^\n]{0,80}/) ?? [''])[0], note: /this board|board only|only this board|Showing work items on/i.test(t), banner: [...m.querySelectorAll('[role=status],[role=alert],[class*=banner],[class*=Banner]')].map((x) => x.innerText.slice(0, 80)).slice(0, 2), svg: m.querySelectorAll('svg').length, toggle: [...m.querySelectorAll('button')].some((b) => /data table/i.test(b.innerText)), empty: /No (data|work items|sprint|completed|epics|versions)/i.test(t) }; });
  const v = await axe(page).catch((e) => ['axe-error']);
  await shot(h, `R${board}-${r}`, `| ${JSON.stringify(info)} | axe=${v.join(',') || 'none'}`);
}
for (const r of scrum) await step(h, `R1-${r}`, () => inspect(1, r));
for (const r of general) await step(h, `R1-${r}`, () => inspect(1, r));
for (const r of general) await step(h, `R3-${r}`, () => inspect(3, r));
await step(h, 'R3-scrum-only', async () => { await page.goto('/spaces/PTB/boards/3/reports/burndown'); await page.waitForTimeout(1200); out('kanban /reports/burndown lands on', page.url().replace('http://127.0.0.1:5340', '')); });
await step(h, 'R-home1', async () => { await page.goto('/spaces/PTB/boards/1/reports'); await page.waitForTimeout(1500); await shot(h, 'R1-home', `| axe=${(await axe(page)).join(',') || 'none'}`); out('home1 text', (await page.locator('main').innerText()).replace(/\n+/g, ' | ').slice(0, 900)); });
await step(h, 'R-home3', async () => { await page.goto('/spaces/PTB/boards/3/reports'); await page.waitForTimeout(1500); await shot(h, 'R3-home', `| axe=${(await axe(page)).join(',') || 'none'}`); out('home3 text', (await page.locator('main').innerText()).replace(/\n+/g, ' | ').slice(0, 900)); });
await h.browser.close();
