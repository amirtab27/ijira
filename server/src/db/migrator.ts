import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Pool } from 'pg';

export const MIGRATIONS_DIR = resolve(__dirname, '../../migrations');

const FILE_NAME = /^\d{4}_[a-z0-9_]+\.sql$/;
const LOCK_ID = 7_413_001;

type Migration = { version: string; sql: string; checksum: string };

function loadMigrations(dir: string): Migration[] {
  return readdirSync(dir)
    .sort()
    .map((version) => {
      if (!FILE_NAME.test(version)) throw new Error(`Migration file "${version}" is not named NNNN_name.sql`);
      const sql = readFileSync(join(dir, version), 'utf8');
      return { version, sql, checksum: createHash('sha256').update(sql).digest('hex') };
    });
}

/**
 * Applies pending versioned SQL files in name order, each in its own transaction. Forward-only.
 * Refuses to run if an applied file was edited, or if a new file sorts before one already applied.
 */
export async function migrate(pool: Pool, dir = MIGRATIONS_DIR): Promise<string[]> {
  const migrations = loadMigrations(dir);
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_ID]);
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version text PRIMARY KEY,
      checksum text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const { rows } = await client.query<{ version: string; checksum: string }>(
      'SELECT version, checksum FROM schema_migrations ORDER BY version',
    );
    const applied = new Map(rows.map((r) => [r.version, r.checksum]));
    const latest = rows.at(-1)?.version ?? '';

    for (const { version } of rows) {
      if (!migrations.some((m) => m.version === version)) throw new Error(`Applied migration ${version} is missing from disk`);
    }
    const pending: Migration[] = [];
    for (const m of migrations) {
      const checksum = applied.get(m.version);
      if (checksum === undefined) {
        if (m.version < latest) throw new Error(`Migration ${m.version} sorts before already applied ${latest}`);
        pending.push(m);
      } else if (checksum !== m.checksum) {
        throw new Error(`Migration ${m.version} was edited after being applied. Add a new migration instead.`);
      }
    }

    for (const m of pending) {
      try {
        await client.query('BEGIN');
        await client.query(m.sql);
        await client.query('INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)', [m.version, m.checksum]);
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${m.version} failed and was rolled back: ${(err as Error).message}`, { cause: err });
      }
    }
    return pending.map((m) => m.version);
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_ID]).catch(() => undefined);
    client.release();
  }
}
