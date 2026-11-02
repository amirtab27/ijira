import { defineConfig, devices } from '@playwright/test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDir, QA_API_PORT, QA_DATABASE_URL, QA_WEB_PORT } from './scripts/paths.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const API = `http://127.0.0.1:${QA_API_PORT}`;
const WEB = `http://127.0.0.1:${QA_WEB_PORT}`;

/**
 * Run through `npm run qa` (root) or `npm test -w e2e`, which first build the server into e2e/.build and rebuild the
 * QA database. Playwright then starts both servers on the QA ports and stops them, by their own PIDs, at the end.
 *
 * One worker: the API tests share one database and assert on site-wide state such as how many admins are active.
 */
export default defineConfig({
  testDir: './tests',
  outputDir: './.run/test-results',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['json', { outputFile: '.run/results.json' }], ['html', { outputFolder: '.run/report', open: 'never' }]],
  use: { trace: 'retain-on-failure' },
  projects: [
    { name: 'api', testDir: './tests/api', use: { baseURL: API } },
    {
      name: 'ui',
      testDir: './tests/ui',
      // The Playwright browser CDN is not reachable here, so the installed Google Chrome is used.
      use: { ...devices['Desktop Chrome'], channel: process.env.QA_BROWSER_CHANNEL ?? 'chrome', baseURL: WEB },
    },
  ],
  webServer: [
    {
      command: `node ${join(buildDir(), 'server/dist/main.js')}`,
      url: `${API}/api/v1/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: { PORT: String(QA_API_PORT), DATABASE_URL: QA_DATABASE_URL, COOKIE_SECURE: 'false', NODE_ENV: 'test' },
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      command: `node ${join(here, '../node_modules/vite/bin/vite.js')} --config ${join(here, 'vite.qa.config.mjs')}`,
      url: `${WEB}/`,
      reuseExistingServer: false,
      timeout: 60_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
  ],
});
