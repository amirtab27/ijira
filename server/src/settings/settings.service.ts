import { Inject, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { DEFAULT_TIME, TimeSettings } from '../common/duration';
import { iqlRuntime } from '../iql/runtime';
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

  async setParallelSprints(enabled: boolean, actorId: number): Promise<boolean> {
    await this.db.transaction().execute(async (trx) => {
      const before = await trx.selectFrom('site_settings').select('value').where('key', '=', 'parallel_sprints').forUpdate().executeTakeFirst();
      await trx
        .insertInto('site_settings')
        .values({ key: 'parallel_sprints', value: JSON.stringify(enabled), updated_by: actorId })
        .onConflict((oc) => oc.column('key').doUpdateSet({ value: JSON.stringify(enabled), updated_by: actorId }))
        .execute();
      await this.audit.record({ actorId, action: 'setting.update', entity: 'site_setting', entityId: 'parallel_sprints', detail: { old: before?.value ?? null, new: enabled } }, trx);
    });
    return enabled;
  }

  /** TT-01. The two numbers that decide what "1d" and "1w" mean; stored minutes never change. */
  async getTimeSettings(db: Database = this.db): Promise<TimeSettings> {
    const row = await db.selectFrom('site_settings').select('value').where('key', '=', 'time_tracking').executeTakeFirst();
    const v = (row?.value ?? {}) as Partial<TimeSettings>;
    return { hoursPerDay: v.hoursPerDay ?? DEFAULT_TIME.hoursPerDay, daysPerWeek: v.daysPerWeek ?? DEFAULT_TIME.daysPerWeek };
  }

  /** Whether any estimate or work log exists, for the "stored times stay the same" notice. */
  async hasStoredTime(): Promise<boolean> {
    const e = await this.db.selectFrom('work_items').select('id').where((eb) => eb.or([eb('original_estimate_min', 'is not', null), eb('remaining_estimate_min', 'is not', null)])).limit(1).executeTakeFirst();
    if (e) return true;
    return (await this.db.selectFrom('worklogs').select('id').where('deleted_at', 'is', null).limit(1).executeTakeFirst()) !== undefined;
  }

  async setTimeSettings(next: TimeSettings, actorId: number): Promise<TimeSettings> {
    await this.db.transaction().execute(async (trx) => {
      const before = await this.getTimeSettings(trx);
      await trx
        .insertInto('site_settings')
        .values({ key: 'time_tracking', value: JSON.stringify(next), updated_by: actorId })
        .onConflict((oc) => oc.column('key').doUpdateSet({ value: JSON.stringify(next), updated_by: actorId }))
        .execute();
      await this.audit.record({ actorId, action: 'setting.update', entity: 'site_setting', entityId: 'time_tracking', detail: { old: before, new: next } }, trx);
    });
    iqlRuntime.time = next;
    return next;
  }
}
