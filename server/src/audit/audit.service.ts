import { Inject, Injectable } from '@nestjs/common';
import { DATABASE, Database } from '../db/database.module';

export type AuditEntry = {
  /** Null for actions the system takes itself. */
  actorId: number | null;
  /** Dotted verb, such as 'setting.update'. */
  action: string;
  entity: string;
  entityId?: string | number;
  detail?: Record<string, unknown>;
};

/** N-AUDIT. Pass the open transaction so the audit row commits or rolls back with the change it describes. */
@Injectable()
export class AuditService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async record(entry: AuditEntry, db: Database = this.db): Promise<void> {
    await db
      .insertInto('audit_log')
      .values({
        actor_id: entry.actorId,
        action: entry.action,
        entity: entry.entity,
        entity_id: entry.entityId === undefined ? null : String(entry.entityId),
        detail: entry.detail === undefined ? null : JSON.stringify(entry.detail),
      })
      .execute();
  }
}
