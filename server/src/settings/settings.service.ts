import { Inject, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { DATABASE, Database } from '../db/database.module';

const PRODUCT_NAME = 'product_name';

@Injectable()
export class SettingsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  /** No fallback in code: the migration's row is the single source of the name (P-16). */
  async getProductName(): Promise<string> {
    const row = await this.db
      .selectFrom('site_settings')
      .select('value')
      .where('key', '=', PRODUCT_NAME)
      .executeTakeFirstOrThrow();
    return row.value as string;
  }

  async setProductName(name: string, actorId: number): Promise<string> {
    return this.db.transaction().execute(async (trx) => {
      const before = await trx
        .selectFrom('site_settings')
        .select('value')
        .where('key', '=', PRODUCT_NAME)
        .forUpdate()
        .executeTakeFirstOrThrow();
      await trx
        .updateTable('site_settings')
        .set({ value: JSON.stringify(name), updated_by: actorId })
        .where('key', '=', PRODUCT_NAME)
        .execute();
      await this.audit.record(
        { actorId, action: 'setting.update', entity: 'site_setting', entityId: PRODUCT_NAME, detail: { old: before.value, new: name } },
        trx,
      );
      return name;
    });
  }
}
