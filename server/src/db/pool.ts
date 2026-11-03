import { Pool, types } from 'pg';
import { databaseUrl } from '../config';

// Date-only columns stay 'YYYY-MM-DD' strings so they carry no time zone (N-TZ); bigint and numeric come back as numbers.
types.setTypeParser(types.builtins.DATE, (v) => v);
// date[] (OID 1182) stays plain strings too, as in boards.non_working_dates.
types.setTypeParser(1182 as unknown as number, (v) => v.replace(/[{}]/g, '').split(',').filter(Boolean));
types.setTypeParser(types.builtins.INT8, Number);
types.setTypeParser(types.builtins.NUMERIC, Number);

export function createPool(connectionString = databaseUrl()): Pool {
  return new Pool({ connectionString });
}
