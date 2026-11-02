import { Client } from 'pg';
import { createPool } from './src/db/pool';
import { migrate } from './src/db/migrator';
import { TEST_DATABASE_URL } from './vitest.config';

/** Rebuilds a dedicated test database, so the suite never touches the development one. */
export default async function setup() {
  const url = new URL(TEST_DATABASE_URL);
  const name = url.pathname.slice(1);
  if (!name.endsWith('_test')) throw new Error(`Refusing to rebuild "${name}": test databases must end in _test`);

  const adminUrl = new URL(url);
  adminUrl.pathname = '/postgres';
  const admin = new Client({ connectionString: adminUrl.href });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  await admin.query(`CREATE DATABASE "${name}"`);
  await admin.end();

  const pool = createPool(url.href);
  await migrate(pool);
  await pool.end();
}
