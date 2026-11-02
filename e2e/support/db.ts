// Direct access to the QA database, for setup the API can't do (ageing a session) and for checking stored state.
import pg from 'pg';
import { assertTestDatabase, QA_DATABASE_URL } from '../scripts/paths.mjs';

assertTestDatabase(QA_DATABASE_URL);

let pool: pg.Pool | undefined;

export function db(): pg.Pool {
  pool ??= new pg.Pool({ connectionString: QA_DATABASE_URL, max: 2 });
  return pool;
}

export async function query<T extends pg.QueryResultRow = Record<string, unknown>>(text: string, values: unknown[] = []): Promise<T[]> {
  return (await db().query<T>(text, values)).rows;
}

export async function closeDb(): Promise<void> {
  await pool?.end();
  pool = undefined;
}
