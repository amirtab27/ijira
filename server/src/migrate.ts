import { readFileSync } from 'node:fs';
import { pool, one } from './db.js';

export async function migrate() {
  const exists = await one(`SELECT to_regclass('public.users') AS t`);
  if (exists?.t) return false;
  await pool.query(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  return true;
}

if (process.argv[1]?.endsWith('migrate.ts')) {
  const created = await migrate();
  console.log(created ? 'Schema created.' : 'Schema already present.');
  await pool.end();
}
