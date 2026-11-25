import { login } from './lib.mjs';
import { open, signIn, shot, step, out } from './ulib.mjs';
const a = await login('priya.nair');
for (const st of ['story_points', 'issue_count']) {
  const r = await a.put('/boards/1/settings/estimation', { statistic: st, customFieldId: null, timeTracking: true }); console.log(st, 'PUT', r.status, JSON.stringify(r.body).slice(0, 120));
  const bd = (await a.get('/boards/1/reports/burndown?sprintId=2')).body; console.log(' burndown unit', bd.meta.unit, 'statistic', bd.meta.statistic, 'committed', bd.committed, 'warnings', JSON.stringify(bd.meta.warnings));
  const vel = (await a.get('/boards/1/reports/velocity')).body; console.log(' velocity', vel.meta.unit, JSON.stringify(vel.sprints[0] && { c: vel.sprints[0].committed, d: vel.sprints[0].completed }));
  const h = await open({ width: 1440, height: 900 }); await signIn(h.page, 'priya.nair');
  await step(h, 'Z-' + st, async () => { await h.page.goto('/spaces/PTB/boards/1/reports/burndown'); await h.page.waitForTimeout(1800); const t = (await h.page.locator('main').innerText()).replace(/\n+/g, ' | '); out('UI', st, '|', t.slice(0, 420)); await shot(h, 'Z-' + st); });
  await h.browser.close();
}
await a.put('/boards/1/settings/estimation', { statistic: 'original_estimate', customFieldId: null, timeTracking: true });
