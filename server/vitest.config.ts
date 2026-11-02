import { tmpdir } from 'node:os';
import { join } from 'node:path';
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://ijira:ijira@127.0.0.1:5433/ijira_test';

export default defineConfig({
  // esbuild cannot emit the decorator metadata NestJS injection relies on.
  plugins: [
    swc.vite({
      module: { type: 'es6' },
      jsc: {
        target: 'es2022',
        parser: { syntax: 'typescript', decorators: true },
        transform: { legacyDecorator: true, decoratorMetadata: true },
      },
    }),
  ],
  test: {
    include: ['test/**/*.test.ts'],
    // The files share one database, and some assert on site-wide state such as how many admins exist.
    fileParallelism: false,
    // Each test builds spaces and signs people in with real password hashing, which is slow on a busy machine.
    testTimeout: 30_000,
    hookTimeout: 30_000,
    globalSetup: ['./vitest.global-setup.ts'],
    env: { DATABASE_URL: TEST_DATABASE_URL, FILE_STORAGE_DIR: join(tmpdir(), 'ijira-test-uploads') },
  },
});
