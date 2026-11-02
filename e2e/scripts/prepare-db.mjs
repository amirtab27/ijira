// Rebuilds the QA database from empty, the same way server/vitest.global-setup.ts rebuilds ijira_test:
// drop, create, run the built server's migrations, then bootstrap one site admin. No seed data is loaded.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import pg from 'pg';
import { Kysely, PostgresDialect } from 'kysely';
import { assertTestDatabase, buildDir, QA_ADMIN, QA_DATABASE_URL } from './paths.mjs';

const require = createRequire(import.meta.url);
const dist = join(buildDir(), 'server/dist');
const { migrate } = require(join(dist, 'db/migrator.js'));
const { createPool } = require(join(dist, 'db/pool.js'));
const { bootstrapAdmin } = require(join(dist, 'users/bootstrap-admin.js'));

const name = assertTestDatabase(QA_DATABASE_URL);
const adminUrl = new URL(QA_DATABASE_URL);
adminUrl.pathname = '/postgres';
const admin = new pg.Client({ connectionString: adminUrl.href });
await admin.connect();
await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
await admin.query(`CREATE DATABASE "${name}"`);
await admin.end();

const pool = createPool(QA_DATABASE_URL);
await migrate(pool);
const db = new Kysely({ dialect: new PostgresDialect({ pool }) });
const id = await bootstrapAdmin(db, QA_ADMIN);
await db.destroy();
console.log(`Rebuilt ${name}; bootstrapped ${QA_ADMIN.username} (id ${id})`);
