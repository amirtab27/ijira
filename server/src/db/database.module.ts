import { Global, Inject, Module, OnApplicationShutdown } from '@nestjs/common';
import { Kysely, PostgresDialect } from 'kysely';
import { createPool } from './pool';
import type { DB } from './types';

export const DATABASE = Symbol('DATABASE');
export type Database = Kysely<DB>;

@Global()
@Module({
  providers: [
    {
      provide: DATABASE,
      // The pool connects on first query, so booting and OpenAPI generation need no running database.
      useFactory: (): Database => new Kysely<DB>({ dialect: new PostgresDialect({ pool: createPool() }) }),
    },
  ],
  exports: [DATABASE],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async onApplicationShutdown() {
    await this.db.destroy();
  }
}
