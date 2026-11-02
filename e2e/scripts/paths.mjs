// Shared by the scripts and playwright.config.ts. Plain JS so both Node and Playwright can load it.
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const e2eRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const QA_API_PORT = Number(process.env.QA_API_PORT ?? 4100);
export const QA_WEB_PORT = Number(process.env.QA_WEB_PORT ?? 5273);

/** Never the dev database: its name must end in _test, and the default differs from the server suite's ijira_test. */
export const QA_DATABASE_URL = process.env.QA_DATABASE_URL ?? 'postgres://ijira:ijira@127.0.0.1:5433/ijira_qa_test';

export const QA_ADMIN = { username: 'qa.admin', displayName: 'QA Admin', email: 'qa.admin@example.test', password: 'qa-admin-password-1' };

export function target() {
  const t = process.env.QA_SERVER ?? 'head';
  if (t !== 'head' && t !== 'worktree') throw new Error(`QA_SERVER must be head or worktree, not ${t}`);
  return t;
}

export function buildDir() {
  return join(e2eRoot, '.build', target());
}

/** The frontend the UI project serves: the committed snapshot for head, the live client/ for worktree. */
export function clientDir() {
  return target() === 'head' ? join(buildDir(), 'client') : resolve(e2eRoot, '../client');
}

export function assertTestDatabase(url) {
  const name = new URL(url).pathname.slice(1);
  if (!name.endsWith('_test')) throw new Error(`Refusing to use "${name}": QA databases must end in _test`);
  return name;
}
