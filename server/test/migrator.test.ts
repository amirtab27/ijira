import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate, MIGRATIONS_DIR } from '../src/db/migrator';
import { createPool } from '../src/db/pool';

const name = `ijira_migrator_${process.pid}_test`;
const baseUrl = new URL(process.env.DATABASE_URL as string);

async function admin(sql: string) {
  const url = new URL(baseUrl);
  url.pathname = '/postgres';
  const client = new Client({ connectionString: url.href });
  await client.connect();
  await client.query(sql);
  await client.end();
}

describe('migrator', () => {
  let pool: Pool;

  beforeAll(async () => {
    await admin(`CREATE DATABASE "${name}"`);
    const url = new URL(baseUrl);
    url.pathname = `/${name}`;
    pool = createPool(url.href);
  });

  afterAll(async () => {
    await pool.end();
    await admin(`DROP DATABASE "${name}" WITH (FORCE)`);
  });

  const dir = () => mkdtempSync(join(tmpdir(), 'ijira-migrations-'));

  it('applies pending files in order and only once', async () => {
    const d = dir();
    writeFileSync(join(d, '0001_a.sql'), 'CREATE TABLE a (id int);');
    writeFileSync(join(d, '0002_b.sql'), 'CREATE TABLE b (id int);');
    expect(await migrate(pool, d)).toEqual(['0001_a.sql', '0002_b.sql']);
    expect(await migrate(pool, d)).toEqual([]);
  });

  it('rolls back a failing file whole, keeping what came before', async () => {
    const d = dir();
    writeFileSync(join(d, '0001_a.sql'), 'CREATE TABLE a (id int);');
    writeFileSync(join(d, '0002_b.sql'), 'CREATE TABLE b (id int);');
    writeFileSync(join(d, '0003_bad.sql'), 'CREATE TABLE c (id int); SELECT nonsense;');
    await expect(migrate(pool, d)).rejects.toThrow('0003_bad.sql failed');
    const { rows } = await pool.query(`SELECT to_regclass('public.c') AS t`);
    expect(rows[0].t).toBeNull();
    const applied = await pool.query('SELECT version FROM schema_migrations ORDER BY version');
    expect(applied.rows.map((r) => r.version)).toEqual(['0001_a.sql', '0002_b.sql']);
  });

  it('refuses an edited, a missing or an out-of-order file', async () => {
    const edited = dir();
    writeFileSync(join(edited, '0001_a.sql'), 'CREATE TABLE changed (id int);');
    writeFileSync(join(edited, '0002_b.sql'), 'CREATE TABLE b (id int);');
    await expect(migrate(pool, edited)).rejects.toThrow('edited after being applied');

    const missing = dir();
    writeFileSync(join(missing, '0001_a.sql'), 'CREATE TABLE a (id int);');
    await expect(migrate(pool, missing)).rejects.toThrow('missing from disk');

    const early = dir();
    writeFileSync(join(early, '0001_a.sql'), 'CREATE TABLE a (id int);');
    writeFileSync(join(early, '0001_z.sql'), 'CREATE TABLE z (id int);');
    writeFileSync(join(early, '0002_b.sql'), 'CREATE TABLE b (id int);');
    await expect(migrate(pool, early)).rejects.toThrow('sorts before');
  });

  it('refuses a badly named file', async () => {
    const d = dir();
    writeFileSync(join(d, 'oops.sql'), 'SELECT 1;');
    await expect(migrate(pool, d)).rejects.toThrow('not named');
  });

  it('applies the real migrations to a clean schema', async () => {
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    expect(await migrate(pool, MIGRATIONS_DIR)).toEqual(['0001_baseline.sql', '0002_product_name.sql', '0003_users_rework.sql', '0004_spaces_workflows.sql', '0005_collaboration.sql', '0006_description_mentions.sql', '0007_boards.sql', '0008_sprints.sql', '0009_board_settings.sql', '0010_recent_boards.sql', '0011_search_indexes.sql', '0012_filters_groups.sql', '0013_space_workflows.sql', '0014_bulk_jobs.sql', '0015_custom_fields.sql', '0016_report_history.sql', '0017_dashboards.sql', '0018_email_queue.sql', '0019_integra_access.sql']);
  });
});
