import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { ApiError } from '../common/api-error';
import { sanitizeRichText } from '../common/sanitize';
import { parseDuration } from '../common/duration';
import { decodeCursor, encodeCursor } from '../common/pagination';
import { DATABASE, Database } from '../db/database.module';
import { NotificationsService } from '../notifications/notifications.service';
import { SettingsService } from '../settings/settings.service';
import { SpaceAccess, SpaceContext } from '../spaces/space-access.service';
import { SUMMARY_COLUMNS, toSummary } from '../users/users.service';
import type { UserSummaryDto } from '../users/users.dto';
import { ItemGate } from './item-gate.service';
import { findItem, recordHistory } from './item-support';
import {
  CreateWorkLogDto,
  MyWorkLogListDto,
  MyWorkLogsQueryDto,
  TimesheetDto,
  TimesheetQueryDto,
  UpdateWorkLogDto,
  WorkLogDto,
  WorkLoggedDto,
  WorkLogListDto,
  WorkLogListQueryDto,
} from './worklogs.dto';

type LogRow = { id: number; work_item_id: number; user_id: number; started_at: Date; minutes: number; description: string | null; created_at: Date; updated_at: Date };
const iso = (d: Date) => d.toISOString();

function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function mondayOf(date: string): string {
  const wd = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(date, -wd);
}

/** TT-04 to TT-08. */
@Injectable()
export class WorkLogsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly gate: ItemGate,
    private readonly access: SpaceAccess,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly settings: SettingsService,
  ) {}

  // ---------- Item work logs ----------

  private async toDtos(rows: LogRow[], user: AuthUser, context: SpaceContext, archived: boolean): Promise<WorkLogDto[]> {
    const ids = [...new Set(rows.map((r) => r.user_id))];
    const people = new Map<number, UserSummaryDto>((ids.length ? await this.db.selectFrom('users').select(SUMMARY_COLUMNS).where('id', 'in', ids).execute() : []).map((u) => [u.id, toSummary(u)]));
    const writable = !context.space.archived && !archived;
    return rows.map((r) => {
      const mayEdit = writable && ((r.user_id === user.id && context.permissions.has('log_work')) || context.permissions.has('edit_all_worklogs'));
      return {
        id: r.id,
        author: people.get(r.user_id) ?? null,
        timeSpentMinutes: r.minutes,
        startedAt: iso(r.started_at),
        description: r.description,
        edited: r.updated_at.getTime() - r.created_at.getTime() > 1000,
        canEdit: mayEdit,
        canDelete: mayEdit,
        createdAt: iso(r.created_at),
        updatedAt: iso(r.updated_at),
      };
    });
  }

  async list(key: string, query: WorkLogListQueryDto, user: AuthUser): Promise<WorkLogListDto> {
    const { item, context } = await this.gate.open(key, user);
    const desc = query.order === 'desc';
    let q = this.db.selectFrom('worklogs').selectAll().where('work_item_id', '=', item.id).where('deleted_at', 'is', null);
    if (query.cursor) q = q.where(sql<boolean>`(started_at, id) ${sql.raw(desc ? '<' : '>')} (${decodeCursor<{ at: string; id: number }>(query.cursor).at}::timestamptz, ${decodeCursor<{ at: string; id: number }>(query.cursor).id}::int)`);
    const rows = (await q.orderBy('started_at', desc ? 'desc' : 'asc').orderBy('id', desc ? 'desc' : 'asc').limit(query.limit + 1).execute()) as unknown as LogRow[];
    const page = rows.slice(0, query.limit);
    const total = await this.db.selectFrom('work_items').select('time_spent_min').where('id', '=', item.id).executeTakeFirstOrThrow();
    const last = page[page.length - 1];
    return {
      items: await this.toDtos(page, user, context, item.archived_at !== null),
      totalMinutes: total.time_spent_min,
      nextCursor: rows.length > query.limit && last ? encodeCursor({ at: iso(last.started_at), id: last.id }) : null,
    };
  }

  private minutesOf(text: string, time: Awaited<ReturnType<SettingsService['getTimeSettings']>>): number {
    const m = parseDuration(text, time);
    if (m <= 0) throw ApiError.validation([{ field: 'timeSpent', message: 'Enter a time greater than zero.' }]);
    return m;
  }

  private checkStart(startedAt: string): Date {
    const at = new Date(startedAt);
    if (at.getTime() > Date.now() + 60_000) throw ApiError.validation([{ field: 'startedAt', message: 'The start can\'t be in the future.' }]);
    return at;
  }

  async create(key: string, dto: CreateWorkLogDto, user: AuthUser): Promise<WorkLoggedDto> {
    const { item, context } = await this.gate.open(key, user, 'log_work', true);
    const time = await this.settings.getTimeSettings();
    const minutes = this.minutesOf(dto.timeSpent, time);
    const startedAt = this.checkStart(dto.startedAt);
    const description = dto.description?.trim() ? sanitizeRichText(dto.description) : null;
    const result = await this.db.transaction().execute(async (trx) => {
      await trx.selectFrom('work_items').select('id').where('id', '=', item.id).forUpdate().executeTakeFirstOrThrow();
      const row = await trx.insertInto('worklogs').values({ work_item_id: item.id, user_id: user.id, started_at: startedAt, minutes, description, created_by: user.id }).returningAll().executeTakeFirstOrThrow();
      // TT-04: spent goes up and remaining comes down by the same time, never below zero.
      const totals = await trx
        .updateTable('work_items')
        .set({ time_spent_min: sql<number>`time_spent_min + ${minutes}::int`, remaining_estimate_min: sql<number | null>`CASE WHEN remaining_estimate_min IS NULL THEN NULL ELSE greatest(0, remaining_estimate_min - ${minutes}::int) END` })
        .where('id', '=', item.id)
        .returning(['time_spent_min', 'remaining_estimate_min'])
        .executeTakeFirstOrThrow();
      await this.notifications.itemEvent(trx, { workItemId: item.id, actorId: user.id, watching: { event: 'work_logged' }, detail: { minutes } });
      await this.audit.record({ actorId: user.id, action: 'worklog.create', entity: 'work_item', entityId: item.id, detail: { worklogId: row.id, minutes } }, trx);
      return { row: row as unknown as LogRow, totals };
    });
    return { workLog: (await this.toDtos([result.row], user, context, false))[0], timeSpentMinutes: result.totals.time_spent_min, remainingEstimateMinutes: result.totals.remaining_estimate_min };
  }

  private async locate(id: number) {
    const row = await this.db
      .selectFrom('worklogs as w')
      .innerJoin('work_items as i', 'i.id', 'w.work_item_id')
      .select(['w.id', 'w.user_id', 'w.minutes', 'i.key as itemKey'])
      .where('w.id', '=', id)
      .where('w.deleted_at', 'is', null)
      .where('i.deleted_at', 'is', null)
      .executeTakeFirst();
    if (!row) throw ApiError.notFound();
    return row;
  }

  /** TT-06: your own with Log work; anyone's with Edit all work logs. */
  private mayChange(ownerId: number, user: AuthUser, context: SpaceContext): boolean {
    return (ownerId === user.id && context.permissions.has('log_work')) || context.permissions.has('edit_all_worklogs');
  }

  async update(id: number, dto: UpdateWorkLogDto, user: AuthUser): Promise<WorkLoggedDto> {
    const found = await this.locate(id);
    const { item, context } = await this.gate.open(found.itemKey, user, undefined, true);
    if (!this.mayChange(found.user_id, user, context)) throw ApiError.forbidden();
    const time = await this.settings.getTimeSettings();
    const minutes = dto.timeSpent === undefined ? found.minutes : this.minutesOf(dto.timeSpent, time);
    const startedAt = dto.startedAt === undefined ? undefined : this.checkStart(dto.startedAt);
    const result = await this.db.transaction().execute(async (trx) => {
      await trx.selectFrom('work_items').select('id').where('id', '=', item.id).forUpdate().executeTakeFirstOrThrow();
      const before = await trx.selectFrom('worklogs').selectAll().where('id', '=', id).where('deleted_at', 'is', null).executeTakeFirst();
      if (!before) throw ApiError.notFound();
      const set: Record<string, unknown> = { minutes };
      if (startedAt) set.started_at = startedAt;
      if (dto.description !== undefined) set.description = dto.description?.trim() ? sanitizeRichText(dto.description) : null;
      const row = await trx.updateTable('worklogs').set(set).where('id', '=', id).returningAll().executeTakeFirstOrThrow();
      const diff = minutes - before.minutes;
      // The opposite move on remaining, never below zero (TT-06).
      const totals = await trx
        .updateTable('work_items')
        .set({ time_spent_min: sql<number>`time_spent_min + ${diff}::int`, remaining_estimate_min: sql<number | null>`CASE WHEN remaining_estimate_min IS NULL THEN NULL ELSE greatest(0, remaining_estimate_min - ${diff}::int) END` })
        .where('id', '=', item.id)
        .returning(['time_spent_min', 'remaining_estimate_min'])
        .executeTakeFirstOrThrow();
      await recordHistory(trx, item.id, user.id, [{ field: 'work_log', old: String(before.minutes), new: String(minutes) }]);
      await this.audit.record({ actorId: user.id, action: 'worklog.update', entity: 'work_item', entityId: item.id, detail: { worklogId: id, from: before.minutes, to: minutes } }, trx);
      return { row: row as unknown as LogRow, totals };
    });
    return { workLog: (await this.toDtos([result.row], user, context, false))[0], timeSpentMinutes: result.totals.time_spent_min, remainingEstimateMinutes: result.totals.remaining_estimate_min };
  }

  async remove(id: number, user: AuthUser): Promise<void> {
    const found = await this.locate(id);
    const { item, context } = await this.gate.open(found.itemKey, user, undefined, true);
    if (!this.mayChange(found.user_id, user, context)) throw ApiError.forbidden();
    await this.db.transaction().execute(async (trx) => {
      await trx.selectFrom('work_items').select('id').where('id', '=', item.id).forUpdate().executeTakeFirstOrThrow();
      const before = await trx.updateTable('worklogs').set({ deleted_at: new Date() }).where('id', '=', id).where('deleted_at', 'is', null).returning('minutes').executeTakeFirst();
      if (!before) throw ApiError.notFound();
      // The removed time is no longer spent, and remaining is raised by it (TT-06).
      await trx
        .updateTable('work_items')
        .set({ time_spent_min: sql<number>`greatest(0, time_spent_min - ${before.minutes}::int)`, remaining_estimate_min: sql<number | null>`CASE WHEN remaining_estimate_min IS NULL THEN NULL ELSE remaining_estimate_min + ${before.minutes}::int END` })
        .where('id', '=', item.id)
        .execute();
      await recordHistory(trx, item.id, user.id, [{ field: 'work_log', old: String(before.minutes), new: null }]);
      await this.audit.record({ actorId: user.id, action: 'worklog.delete', entity: 'work_item', entityId: item.id, detail: { worklogId: id, minutes: before.minutes } }, trx);
    });
  }

  // ---------- My timesheet (TT-08) ----------

  private async zone(userId: number): Promise<{ tz: string; capacity: number }> {
    const u = await this.db.selectFrom('users').select(['time_zone', 'weekly_capacity_hours']).where('id', '=', userId).executeTakeFirstOrThrow();
    return { tz: u.time_zone, capacity: Math.round(Number(u.weekly_capacity_hours) * 60) };
  }

  /** A user's logs with the day each falls on in their own time zone (N-TZ). */
  private dayRows(userId: number, tz: string, from: string, to: string) {
    return this.db
      .selectFrom('worklogs as w')
      .innerJoin('work_items as i', 'i.id', 'w.work_item_id')
      .selectAll('w')
      .select([sql<string>`(w.started_at AT TIME ZONE ${tz})::date`.as('day'), 'i.key as item_key', 'i.summary as item_summary', 'i.space_id'])
      .where('w.user_id', '=', userId)
      .where('w.deleted_at', 'is', null)
      .where('i.deleted_at', 'is', null)
      .where(sql<boolean>`(w.started_at AT TIME ZONE ${tz})::date BETWEEN ${from}::date AND ${to}::date`);
  }

  async timesheet(query: TimesheetQueryDto, user: AuthUser): Promise<TimesheetDto> {
    const { tz, capacity } = await this.zone(user.id);
    const today = (await sql<{ d: string }>`SELECT (now() AT TIME ZONE ${tz})::date AS d`.execute(this.db)).rows[0].d;
    const start = mondayOf(query.week ?? today);
    const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
    const logs = await this.dayRows(user.id, tz, days[0], days[6]).orderBy('w.started_at').orderBy('w.id').execute();

    const byItem = new Map<number, { key: string; summary: string; spaceId: number; firstDay: string; cells: { minutes: number; count: number }[] }>();
    for (const l of logs) {
      const row = byItem.get(l.work_item_id) ?? { key: l.item_key, summary: l.item_summary, spaceId: l.space_id, firstDay: l.day, cells: days.map(() => ({ minutes: 0, count: 0 })) };
      const cell = row.cells[days.indexOf(l.day)];
      cell.minutes += l.minutes;
      cell.count += 1;
      if (l.day < row.firstDay) row.firstDay = l.day;
      byItem.set(l.work_item_id, row);
    }
    const ids = [...byItem.keys()];
    const types = ids.length ? await this.db.selectFrom('work_items as i').innerJoin('work_types as t', 't.id', 'i.type_id').select(['i.id', 't.id as type_id', 't.name', 't.icon', 't.color', 't.level']).where('i.id', 'in', ids).execute() : [];
    const spaceKeys = ids.length ? await this.db.selectFrom('work_items as i').innerJoin('spaces as s', 's.id', 'i.space_id').select(['i.id', 's.key']).where('i.id', 'in', ids).execute() : [];
    const canLog = new Map<number, boolean>();
    for (const spaceId of new Set([...byItem.values()].map((r) => r.spaceId))) {
      const ctx = await this.access.forId(spaceId, user).catch(() => null);
      canLog.set(spaceId, !!ctx && ctx.permissions.has('log_work') && !ctx.space.archived);
    }
    const rows = [...byItem.entries()]
      .sort(([, a], [, b]) => a.firstDay.localeCompare(b.firstDay) || a.key.localeCompare(b.key, undefined, { numeric: true }))
      .map(([id, r]) => {
        const t = types.find((x) => x.id === id)!;
        return {
          key: r.key,
          summary: r.summary,
          spaceKey: spaceKeys.find((x) => x.id === id)!.key,
          workType: { id: t.type_id, name: t.name, icon: t.icon, color: t.color, level: t.level },
          cells: r.cells,
          totalMinutes: r.cells.reduce((a, c) => a + c.minutes, 0),
          canLog: canLog.get(r.spaceId) ?? false,
        };
      });
    const dayTotals = days.map((_, i) => rows.reduce((a, r) => a + r.cells[i].minutes, 0));
    return { weekStart: start, days, timeZone: tz, rows, dayTotals, weekTotalMinutes: dayTotals.reduce((a, b) => a + b, 0), capacityMinutes: capacity };
  }

  async myLogs(query: MyWorkLogsQueryDto, user: AuthUser): Promise<MyWorkLogListDto> {
    if (query.to < query.from || (Date.parse(query.to) - Date.parse(query.from)) / 86_400_000 > 31) {
      throw ApiError.validation([{ field: 'to', message: 'Ask for at most 31 days, with the end not before the start.' }]);
    }
    const { tz } = await this.zone(user.id);
    let q = this.dayRows(user.id, tz, query.from, query.to);
    if (query.itemKey) {
      const found = await findItem(this.db, query.itemKey);
      q = q.where('w.work_item_id', '=', found?.item.id ?? 0);
    }
    const rows = await q.orderBy('w.started_at').orderBy('w.id').limit(500).execute();
    const contexts = new Map<number, SpaceContext | null>();
    for (const sid of new Set(rows.map((r) => r.space_id))) contexts.set(sid, await this.access.forId(sid, user).catch(() => null));
    const me = toSummary((await this.db.selectFrom('users').select(SUMMARY_COLUMNS).where('id', '=', user.id).executeTakeFirstOrThrow()));
    return {
      items: rows.map((r) => {
        const ctx = contexts.get(r.space_id);
        const mayEdit = !!ctx && !ctx.space.archived && ctx.permissions.has('log_work');
        return {
          id: r.id, author: me, timeSpentMinutes: r.minutes, startedAt: iso(r.started_at), description: r.description, edited: r.updated_at.getTime() - r.created_at.getTime() > 1000,
          canEdit: mayEdit, canDelete: mayEdit, createdAt: iso(r.created_at), updatedAt: iso(r.updated_at), itemKey: r.item_key, itemSummary: r.item_summary, day: r.day,
        };
      }),
    };
  }
}
