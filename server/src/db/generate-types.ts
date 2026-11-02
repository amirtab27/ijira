import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { databaseUrl } from '../config';

// Regenerates src/db/types.ts from a migrated database. Run after adding a migration.
// The mappings match the type parsers in pool.ts.
execFileSync(
  'npx',
  [
    'kysely-codegen',
    '--dialect', 'postgres',
    '--url', databaseUrl(),
    '--out-file', resolve(__dirname, 'types.ts'),
    '--exclude-pattern', 'schema_migrations',
    '--numeric-parser', 'number',
    '--type-mapping', JSON.stringify({ date: 'string' }),
  ],
  { stdio: 'inherit' },
);
