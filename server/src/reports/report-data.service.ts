import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { AuthUser } from '../auth/auth.types';
import { RawBuilder } from 'kysely';
import { filterCondition, ParsedFilter } from '../boards/board-filter';
import { compileIql } from '../iql';
import { FiltersService } from '../filters/filters.service';
import { canSeeSpace } from '../spaces/space-access.service';
import { BoardsService } from '../boards/boards.service';
import { DATABASE, Database } from '../db/database.module';
import { Fact, Span, Step, stepsOf } from './replay';
import type { ReportMetaDto } from './reports.dto';

export type StatusInfo = { id: number; name: string; category: 'todo' | 'in_progress' | 'done'; isFinal: boolean };

export type ReportContext = {
  boardId: number;
  spaceId: number;
  spaceKey: string;
  boardType: 'scrum' | 'kanban';
  /** SQL over a work_items row aliased i: the items this report is about, already limited to what the viewer may see (P-14). */
  scope: RawBuilder<boolean>;
  parsed: ParsedFilter | null;
  boardName: string;
  /** Words for the banner: statuses in the board's last column that are not final (P-70). */
  lastColumnNonFinal: string[];
  /** Set by version reports: items with the version that the board's filter leaves out. */
  hiddenByBoardFilter: number | null;
  /** The start of a prefix for pie segment queries; null when no query can describe the scope. */
  queryPrefix: string | null;
  userId: number;
  tz: string;
  statistic: 'original_estimate' | 'story_points' | 'issue_count' | 'custom_field';
  unit: 'items' | 'points' | 'minutes';
  estimateFieldId: number | null;
  estimateFieldName: string | null;
  workingDays: number[];
  nonWorking: Set<string>;
  statuses: Map<number, StatusInfo>;
  finalIds: Set<number>;
  warnings: string[];
};

export type ItemLite = {
  id: number;
  key: string;
  summary: string;
  created_at: Date;
  status_id: number;
  resolved_at: Date | null;
  archived_at: Date | null;
  parent_id: number | null;
  level: number;
  story_points: string | number | null;
  original_estimate_min: number | null;
};

const BIG = 5_000;

/** Everything a report needs that is not a report: the board, its settings, who may see what, and history replay (BE-16). */
@Injectable()
export class ReportDataService {
  constructor(
    @Inject(DATABASE) readonly db: Database,
    private readonly boards: BoardsService,
    private readonly filters: FiltersService,
  ) {}

  async context(boardId: number, user: AuthUser): Promise<ReportContext> {
    const { board, context, spaceKey } = await this.boards.open(boardId, user);
    const settings = await this.db.selectFrom('boards').select(['estimation_statistic', 'estimation_field_id', 'working_days', 'non_working_dates']).where('id', '=', boardId).executeTakeFirstOrThrow();
    const tz = (await this.db.selectFrom('users').select('time_zone').where('id', '=', user.id).executeTakeFirstOrThrow()).time_zone || 'UTC';
    const statusRows = await this.db.selectFrom('statuses').select(['id', 'name', 'category', 'is_final']).execute();
    const statuses = new Map<number, StatusInfo>(statusRows.map((s) => [s.id, { id: s.id, name: s.name, category: s.category as StatusInfo['category'], isFinal: s.is_final }]));
    const statistic = settings.estimation_statistic as ReportContext['statistic'];
    const field = statistic === 'custom_field' && settings.estimation_field_id ? await this.db.selectFrom('custom_fields').select(['id', 'name']).where('id', '=', settings.estimation_field_id).where('deleted_at', 'is', null).executeTakeFirst() : undefined;
    const parsed = this.boards.parse(board, spaceKey);
    const lastColumn = (await this.db.selectFrom('board_columns').select('status_ids').where('board_id', '=', boardId).orderBy('position', 'desc').limit(1).executeTakeFirst())?.status_ids ?? [];
    return {
      boardId,
      spaceId: board.space_id,
      spaceKey,
      boardType: board.type as 'scrum' | 'kanban',
      scope: filterCondition(parsed, board.space_id, user.id),
      parsed,
      boardName: board.name,
      lastColumnNonFinal: lastColumn.flatMap((id) => (statuses.get(id) && !statuses.get(id)!.isFinal ? [statuses.get(id)!.name] : [])),
      hiddenByBoardFilter: null,
      queryPrefix: `space = ${spaceKey}`,
      userId: user.id,
      tz,
      statistic,
      unit: statistic === 'issue_count' ? 'items' : statistic === 'original_estimate' ? 'minutes' : 'points',
      estimateFieldId: field?.id ?? null,
      estimateFieldName: field?.name ?? null,
      workingDays: [...settings.working_days],
      nonWorking: new Set((settings.non_working_dates as unknown as string[]) ?? []),
      statuses,
      finalIds: new Set(statusRows.filter((s) => s.is_final).map((s) => s.id)),
      warnings: [],
    };
  }

  /** A saved filter as the population (dashboard gadgets): the filter's query, limited to spaces the viewer can see. Count-based, so no estimation statistic. */
  async contextForFilter(filterId: number, user: AuthUser): Promise<ReportContext> {
    const filter = await this.filters.visible(filterId, user);
    const { condition } = compileIql(filter.query, { uid: user.id });
    const base = await this.context0(user);
    return { ...base, boardId: 0, spaceId: 0, spaceKey: '', boardType: 'kanban', scope: sql<boolean>`(${condition} AND ${canSeeSpace(sql.ref('i.space_id'), user)} AND i.archived_at IS NULL)`, parsed: null, boardName: '', lastColumnNonFinal: [], queryPrefix: null, statistic: 'issue_count', unit: 'items', estimateFieldId: null, estimateFieldName: null };
  }

  /** What every context shares: the viewer, their zone, working days by default, the status table. */
  private async context0(user: AuthUser) {
    const tz = (await this.db.selectFrom('users').select('time_zone').where('id', '=', user.id).executeTakeFirstOrThrow()).time_zone || 'UTC';
    const statusRows = await this.db.selectFrom('statuses').select(['id', 'name', 'category', 'is_final']).execute();
    return {
      userId: user.id,
      tz,
      workingDays: [1, 2, 3, 4, 5],
      nonWorking: new Set<string>(),
      statuses: new Map<number, StatusInfo>(statusRows.map((s) => [s.id, { id: s.id, name: s.name, category: s.category as StatusInfo['category'], isFinal: s.is_final }])),
      finalIds: new Set(statusRows.filter((s) => s.is_final).map((s) => s.id)),
      warnings: [] as string[],
      hiddenByBoardFilter: null as number | null,
    };
  }

  meta(ctx: ReportContext): ReportMetaDto {
    return {
      boardId: ctx.boardId, statistic: ctx.statistic, unit: ctx.unit, timeZone: ctx.tz, generatedAt: new Date().toISOString(), warnings: [...new Set(ctx.warnings)],
      boardName: ctx.boardName,
      boardItemsOnly: ctx.boardId !== 0,
      lastColumnNotFinal: ctx.lastColumnNonFinal.length > 0,
      lastColumnNonFinalStatuses: ctx.lastColumnNonFinal,
      hiddenByBoardFilter: ctx.hiddenByBoardFilter,
    };
  }

  /** Items of the board's population among these ids: its filter and the viewer's permissions are always applied (P-14). Archived ones are kept: they leave a report at the moment they were archived. */
  async visible(ctx: ReportContext, ids: number[]): Promise<ItemLite[]> {
    if (ids.length === 0) return [];
    const out: ItemLite[] = [];
    for (let i = 0; i < ids.length; i += BIG) {
      const rows = await this.db
        .selectFrom('work_items as i')
        .innerJoin('work_types as t', 't.id', 'i.type_id')
        .select(['i.id', 'i.key', 'i.summary', 'i.created_at', 'i.status_id', 'i.resolved_at', 'i.archived_at', 'i.parent_id', 't.level', 'i.story_points', 'i.original_estimate_min'])
        .where('i.id', 'in', ids.slice(i, i + BIG))
        .where('i.deleted_at', 'is', null)
        .where(ctx.scope)
        .orderBy('i.id')
        .execute();
      out.push(...(rows as unknown as ItemLite[]));
    }
    return out;
  }

  /** Status ids over time for each item. A change whose id could not be recovered leaves a warning, never a guess. */
  async statusSteps(ctx: ReportContext, items: ItemLite[]): Promise<Map<number, Step<number | null>[]>> {
    const out = new Map<number, Step<number | null>[]>();
    const rows = await this.history(items.map((i) => i.id), 'status');
    const by = new Map<number, typeof rows>();
    for (const r of rows) by.set(r.work_item_id, [...(by.get(r.work_item_id) ?? []), r]);
    for (const item of items) {
      const mine = by.get(item.id) ?? [];
      if (mine.length === 0) {
        // No recorded change. Finished items without history (loaded directly) are dated by resolved time (P-20).
        out.set(item.id, item.resolved_at && ctx.finalIds.has(item.status_id) ? stepsOf<number | null>(null, [{ at: item.resolved_at.getTime(), v: item.status_id }]) : stepsOf<number | null>(item.status_id, []));
        continue;
      }
      if (mine.some((r) => !r.new_refs?.length) || !mine[0].old_refs?.length) ctx.warnings.push('Some status changes recorded before ids were kept no longer match a status name, so those items are counted as having no status for that period.');
      out.set(item.id, stepsOf<number | null>(mine[0].old_refs?.[0] ?? null, mine.map((r) => ({ at: r.changed_at.getTime(), v: r.new_refs?.[0] ?? null }))));
    }
    return out;
  }

  /** The report's estimate over time, from history of the board's statistic. */
  async estimateSteps(ctx: ReportContext, items: ItemLite[]): Promise<Map<number, Step<number>[]>> {
    const out = new Map<number, Step<number>[]>();
    if (ctx.statistic === 'issue_count') {
      for (const i of items) out.set(i.id, stepsOf(1, []));
      return out;
    }
    const field = ctx.statistic === 'story_points' ? 'story_points' : ctx.statistic === 'original_estimate' ? 'original_estimate' : ctx.estimateFieldName;
    const current = new Map<number, number>();
    if (ctx.statistic === 'custom_field') {
      const vals = ctx.estimateFieldId && items.length ? await this.db.selectFrom('custom_field_values').select(['work_item_id', 'value']).where('field_id', '=', ctx.estimateFieldId).where('work_item_id', 'in', items.map((i) => i.id)).execute() : [];
      for (const v of vals) if (typeof v.value === 'number') current.set(v.work_item_id, v.value);
    } else {
      for (const i of items) current.set(i.id, Number((ctx.statistic === 'story_points' ? i.story_points : i.original_estimate_min) ?? 0));
    }
    const rows = field ? await this.history(items.map((i) => i.id), field) : [];
    const by = new Map<number, typeof rows>();
    for (const r of rows) by.set(r.work_item_id, [...(by.get(r.work_item_id) ?? []), r]);
    const num = (v: string | null) => (v === null || v === '' || Number.isNaN(Number(v)) ? 0 : Number(v));
    for (const item of items) {
      const mine = by.get(item.id) ?? [];
      out.set(item.id, mine.length === 0 ? stepsOf(current.get(item.id) ?? 0, []) : stepsOf(num(mine[0].old_value), mine.map((r) => ({ at: r.changed_at.getTime(), v: num(r.new_value) }))));
    }
    if (ctx.statistic === 'custom_field' && !ctx.estimateFieldName) ctx.warnings.push('The board\'s estimate field no longer exists, so estimates count as 0.');
    return out;
  }

  async history(ids: number[], field: string) {
    const out: { work_item_id: number; changed_at: Date; old_value: string | null; new_value: string | null; old_refs: number[] | null; new_refs: number[] | null }[] = [];
    for (let i = 0; i < ids.length; i += BIG) {
      out.push(
        ...(await this.db
          .selectFrom('history')
          .select(['work_item_id', 'changed_at', 'old_value', 'new_value', 'old_refs', 'new_refs'])
          .where('field', '=', field)
          .where('work_item_id', 'in', ids.slice(i, i + BIG))
          .orderBy('work_item_id')
          .orderBy('changed_at')
          .orderBy('id')
          .execute()),
      );
    }
    return out as typeof out;
  }

  async facts(ctx: ReportContext, items: ItemLite[], spans: Map<number, Span[]>): Promise<Fact[]> {
    const status = await this.statusSteps(ctx, items);
    const estimate = await this.estimateSteps(ctx, items);
    return items.map((i) => ({
      id: i.id,
      key: i.key,
      summary: i.summary,
      spans: (spans.get(i.id) ?? [])
        .map((s) => ({ from: s.from, to: i.archived_at ? Math.min(s.to, i.archived_at.getTime()) : s.to }))
        .filter((s) => s.to > s.from),
      status: status.get(i.id)!,
      estimate: estimate.get(i.id)!,
    }));
  }

  /** Sub-tasks of these parents, as items. */
  async subtasksOf(parentIds: number[]): Promise<{ id: number; parent_id: number; created_at: Date }[]> {
    if (parentIds.length === 0) return [];
    return (await sql<{ id: number; parent_id: number; created_at: Date }>`
      SELECT i.id, i.parent_id, i.created_at FROM work_items i JOIN work_types t ON t.id = i.type_id
      WHERE t.level = -1 AND i.deleted_at IS NULL AND i.parent_id = ANY(${parentIds}::int[])`.execute(this.db)).rows;
  }
}
