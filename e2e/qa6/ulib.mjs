import { chromium } from '/Users/amirtab/Amirta/iJira/node_modules/@playwright/test/index.mjs';
import { readFileSync, appendFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire('/Users/amirtab/Amirta/iJira/e2e/package.json');
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
export const BASE = 'http://127.0.0.1:5340';
export const SHOTS = '/private/tmp/claude-501/-Users-amirtab-Amirta-iJira/60ad5dc1-6e1a-4f09-8a7c-931a31cd44e3/scratchpad/shots6';
export const LOG = '/private/tmp/claude-501/-Users-amirtab-Amirta-iJira/60ad5dc1-6e1a-4f09-8a7c-931a31cd44e3/scratchpad/qa6.log';
export async function open(size = { width: 1440, height: 900 }) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const ctx = await browser.newContext({ viewport: size, baseURL: BASE, acceptDownloads: true });
  const page = await ctx.newPage(); page.setDefaultTimeout(8000);
  const state = { errors: [], failed: [] };
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') state.errors.push(m.type() + ': ' + m.text().slice(0, 160)); });
  page.on('pageerror', (e) => state.errors.push('PAGEERROR ' + e.message.slice(0, 160)));
  page.on('response', (r) => { if (r.status() >= 400 && r.url().includes('/api/') && !r.url().endsWith('/auth/me') && !r.url().endsWith('/api/v1/me')) state.failed.push(`${r.status()} ${r.request().method()} ${r.url().replace(BASE, '')}`); });
  return { browser, ctx, page, state, size };
}
export async function signIn(page, user, pw = 'ijira-demo-pass1') {
  await page.goto('/signin'); await page.getByLabel('Username or email').fill(user); await page.getByLabel('Password', { exact: true }).fill(pw);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click(); await page.waitForTimeout(1500);
}
export async function axe(page) {
  await page.evaluate(axeSource);
  return page.evaluate(async () => (await window.axe.run(document, { resultTypes: ['violations'] })).violations.map((v) => `${v.id}(${v.nodes.length})`));
}
export const out = (...a) => { const l = a.join(' '); console.log(l); appendFileSync(LOG, l + '\n'); };
export async function shot(h, name, extra = '') {
  const { page, state, size } = h; await page.waitForTimeout(500);
  await page.screenshot({ path: `${SHOTS}/${name}-${size.width}.png` });
  const side = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  out(`${size.width} | ${name} | ${page.url().replace(BASE, '')} | ${[side ? 'PAGE SCROLLS SIDEWAYS' : '', ...state.errors.map((e) => 'console: ' + e), ...state.failed.map((f) => 'req: ' + f)].filter(Boolean).join(' ; ') || 'ok'} ${extra}`);
  state.errors.length = 0; state.failed.length = 0;
}
export async function step(h, name, fn) { try { await fn(); } catch (e) { out(`${h.size.width} | ${name} | STEP FAILED: ${String(e.message).split('\n')[0].slice(0, 220)}`); try { await h.page.screenshot({ path: `${SHOTS}/${name}-${h.size.width}-FAILED.png` }); } catch {} } }
