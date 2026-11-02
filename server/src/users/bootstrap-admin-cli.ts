import { parseArgs } from 'node:util';
import { Kysely, PostgresDialect } from 'kysely';
import { createPool } from '../db/pool';
import type { DB } from '../db/types';
import { bootstrapAdmin } from './bootstrap-admin';

// The password comes from the environment, so it stays out of shell history and process listings.
async function main() {
  const { values } = parseArgs({
    options: { username: { type: 'string' }, name: { type: 'string' }, email: { type: 'string' } },
  });
  const password = process.env.IJIRA_ADMIN_PASSWORD;
  if (!values.username || !values.name || !values.email || !password) {
    throw new Error('Usage: IJIRA_ADMIN_PASSWORD=... npm run admin:bootstrap -- --username <u> --name <display name> --email <e>');
  }
  const db = new Kysely<DB>({ dialect: new PostgresDialect({ pool: createPool() }) });
  try {
    const id = await bootstrapAdmin(db, { username: values.username, displayName: values.name, email: values.email, password });
    console.log(`Created site admin ${values.username} (id ${id})`);
  } finally {
    await db.destroy();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
