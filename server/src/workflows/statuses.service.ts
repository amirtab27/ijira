import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { ApiError } from '../common/api-error';
import { fieldConflict, isUniqueViolation } from '../common/db-errors';
import { decodeCursor, encodeCursor } from '../common/pagination';
import { DATABASE, Database } from '../db/database.module';
import { recalculateFinal } from './status-moves';
import { Category, CreateStatusDto, ListStatusesQueryDto, StatusAdminRowDto, StatusDto, StatusListDto, StatusUsageDto, UpdateStatusDto } from './workflows.dto';

const COLUMNS = ['id', 'name', 'category', 'is_final'] as const;
type Row = { id: number; name: string; category: string; is_final: boolean };
const toDto = (r: Row): StatusDto => ({ id: r.id, name: r.name, category: r.category as Category, isFinal: r.is_final });
const CATEGORY_ORDER = sql<number>`array_position(ARRAY['todo','in_progress','done']::text[], category)`;

function asConflict(err: unknown) {
  return isUniqueViolation(err, 'statuses_name_uniq') ? fieldConflict('NAME_TAKEN', 'name', 'A status with this name already exists.') : err;
}

/** Provisional rule (status-admin.md section 4, with the PO): only a Done-category status can be final. */
function assertFinalInDone(category: string, isFinal: boolean, changingCategory: boolean): void {
  if (!isFinal || category === 'done') return;
  throw changingCategory
    ? ApiError.conflict('FINAL_STATUS_CATEGORY', 'Remove final before changing the category.')
    : ApiError.validation([{ field: 'isFinal', message: 'Only a status in the Done category can be final.' }]);
}

@Injectable()
export class StatusesService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListStatusesQueryDto, user: AuthUser): Promise<StatusListDto> {
    let q = this.db.selectFrom('statuses').select([...COLUMNS, CATEGORY_ORDER.as('ord')]).where('deleted_at', 'is', null);
    if (query.category) q = q.where('category', '=', query.category);
    if (query.search) q = q.where('name', 'ilike', `%${query.search.replace(/[\\%_]/g, '\\$&')}%`);
    if (query.cursor) {
      const p = decodeCursor<{ o?: unknown; n?: unknown; id?: unknown } | null>(query.cursor);
      if (!Number.isInteger(p?.o) || typeof p?.n !== 'string' || !Number.isInteger(p?.id)) throw ApiError.badRequest('INVALID_CURSOR', 'The cursor is not valid.');
      q = q.where(sql<boolean>`(${CATEGORY_ORDER}, lower(name), id) > (${p.o}::int, ${p.n}::text, ${p.id}::int)`);
    }
    const rows = await q.orderBy(CATEGORY_ORDER).orderBy(sql`lower(name)`).orderBy('id').limit(query.limit + 1).execute();
    const page = rows.slice(0, query.limit);
    const items: StatusAdminRowDto[] = [];
    for (const r of page) items.push({ ...toDto(r), usage: user.siteRole === 'admin' ? await this.counts(this.db, r.id) : null });
    const last = page[page.length - 1];
    return { items, nextCursor: rows.length > query.limit ? encodeCursor({ o: last.ord, n: last.name.toLowerCase(), id: last.id }) : null };
  }

  async create(dto: CreateStatusDto, actorId: number): Promise<StatusDto> {
    assertFinalInDone(dto.category, dto.isFinal ?? false, false);
    try {
      return await this.db.transaction().execute(async (trx) => {
        const row = await trx
          .insertInto('statuses')
          .values({ name: dto.name, category: dto.category, is_final: dto.isFinal ?? false, created_by: actorId })
          .returning(COLUMNS)
          .executeTakeFirstOrThrow();
        await this.audit.record({ actorId, action: 'status.create', entity: 'status', entityId: row.id, detail: { ...row } }, trx);
        return toDto(row);
      });
    } catch (err) {
      throw asConflict(err);
    }
  }

  async update(id: number, dto: UpdateStatusDto, actorId: number): Promise<StatusDto> {
    try {
      return await this.db.transaction().execute(async (trx) => {
        const before = await trx.selectFrom('statuses').select(COLUMNS).where('id', '=', id).where('deleted_at', 'is', null).forUpdate().executeTakeFirst();
        if (!before) throw ApiError.notFound();
        const category = dto.category ?? before.category;
        const isFinal = dto.isFinal ?? before.is_final;
        assertFinalInDone(category, isFinal, dto.isFinal === undefined && category !== before.category);
        const row = await trx
          .updateTable('statuses')
          .set({ name: dto.name ?? before.name, category, is_final: isFinal })
          .where('id', '=', id)
          .returning(COLUMNS)
          .executeTakeFirstOrThrow();
        // P-24: items already here gain or lose their resolution now.
        const recalculated = row.is_final !== before.is_final ? await recalculateFinal(trx, id, row.is_final, actorId) : 0;
        await this.audit.record(
          { actorId, action: 'status.update', entity: 'status', entityId: id, detail: { old: { ...before }, new: { ...row }, itemsRecalculated: recalculated } },
          trx,
        );
        return toDto(row);
      });
    } catch (err) {
      throw asConflict(err);
    }
  }

  async usage(id: number): Promise<StatusUsageDto> {
    const exists = await this.db.selectFrom('statuses').select('id').where('id', '=', id).where('deleted_at', 'is', null).executeTakeFirst();
    if (!exists) throw ApiError.notFound();
    return this.counts(this.db, id);
  }

  /** Allowed only when nothing uses it, the three defaults included. */
  async delete(id: number, actorId: number): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      const row = await trx.selectFrom('statuses').select('name').where('id', '=', id).where('deleted_at', 'is', null).forUpdate().executeTakeFirst();
      if (!row) throw ApiError.notFound();
      const { itemCount, workflowCount } = await this.counts(trx, id);
      if (itemCount > 0 || workflowCount > 0) {
        throw ApiError.conflict('STATUS_IN_USE', `${row.name} is used by ${workflowCount} workflows and ${itemCount} work items. Remove it from those workflows first.`);
      }
      await trx.updateTable('statuses').set({ deleted_at: sql`now()` }).where('id', '=', id).execute();
      await this.audit.record({ actorId, action: 'status.delete', entity: 'status', entityId: id, detail: { name: row.name } }, trx);
    });
  }

  /** Workflows count if the status is in the published version or in a draft. */
  private async counts(db: Database, id: number): Promise<StatusUsageDto> {
    const items = await db.selectFrom('work_items').select((eb) => eb.fn.countAll<number>().as('n')).where('status_id', '=', id).executeTakeFirstOrThrow();
    const workflows = await db
      .selectFrom('workflows as w')
      .select('w.name')
      .where('w.deleted_at', 'is', null)
      .where((eb) =>
        eb.or([
          eb.exists(eb.selectFrom('workflow_statuses as ws').select('ws.status_id').whereRef('ws.workflow_id', '=', 'w.id').where('ws.status_id', '=', id)),
          eb(sql`w.draft -> 'statuses'`, '@>', sql`jsonb_build_array(jsonb_build_object('statusId', ${id}::int))`),
        ]),
      )
      .orderBy('w.name')
      .execute();
    const setting = await db
      .selectFrom('workflow_transitions as t')
      .innerJoin('workflows as w', 'w.id', 't.workflow_id')
      .select((eb) => eb.fn.countAll<number>().as('n'))
      .where('t.to_status_id', '=', id)
      .where('w.deleted_at', 'is', null)
      .where(sql<boolean>`t.post_functions ->> 'setResolutionId' IS NOT NULL`)
      .executeTakeFirstOrThrow();
    return {
      itemCount: Number(items.n),
      workflowCount: workflows.length,
      workflowNames: workflows.map((w) => w.name),
      transitionsSettingResolution: Number(setting.n),
    };
  }
}
