import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { ApiError, FieldError } from '../common/api-error';
import { decodeCursor, encodeCursor } from '../common/pagination';
import { rankBetween } from '../common/rank';
import { DATABASE, Database } from '../db/database.module';
import { inActiveSprintOf, inSprint, visibleToBoard } from '../sprints/sprint-scope';
import { SpaceAccess, SpaceContext } from '../spaces/space-access.service';
import { SUMMARY_COLUMNS, toSummary } from '../users/users.service';
import type { UserSummaryDto } from '../users/users.dto';
import { ItemGate } from '../work-items/item-gate.service';
import { findItem, recordHistory } from '../work-items/item-support';
import { FiltersService } from '../filters/filters.service';
import { IqlService } from '../iql/iql.service';
import { SpaceWorkflowService } from './space-workflow.service';
import { BoardDisplayService } from './board-display.service';
import { allItemsFilter, filterCondition, FilterSyntaxError, ParsedFilter, parseBoardFilter } from './board-filter';
import {
  BacklogDto,
  BacklogQueryDto,
  BoardCardDto,
  BoardColumnDto,
  BoardDataDto,
  BoardDto,
  ColumnPreviewDto,
  ColumnWarningDto,
  CreateBoardDto,
  HiddenStatusDto,
  RankDto,
  ReleaseDto,
  ReleasePreviewDto,
  ReleaseResultDto,
  SaveColumnsDto,
  UpdateBoardDto,
} from './boards.dto';

const CARD_CAP = 500;
const DEFAULT_COLUMNS = ['To Do', 'In Progress', 'Done'];

export type BoardRow = {
  id: number;
  space_id: number;
  name: string;
  type: 'kanban' | 'scrum';
  filter_query: string;
  column_mode: 'simplified' | 'advanced';
  kanban_backlog: boolean;
  done_hide_days: number;
  updated_at: Date;
  saved_filter_id?: number | null;
  saved_filter_name?: string | null;
};
type ColumnRow = { id: number; name: string; position: number; status_ids: number[]; min_items: number | null; max_items: number | null };
type StatusRow = { id: number; name: string; category: string; is_final: boolean };

type CardRow = {
  id: number; key: string; summary: string; labels: string[]; due_date: string | null; flagged: boolean; story_points: number | null; original_estimate_min: number | null; rank: string; assignee_id: number | null;
  type_id: number; type_name: string; type_icon: string; type_color: string; type_level: number;
  status_id: number; status_name: string; status_category: string; status_final: boolean;
  priority_id: number | null; priority_name: string | null; priority_icon: string | null;
  parent_key: string | null; parent_summary: string | null; epic_key: string | null; epic_name: string | null;
  reporter_id: number | null; component_names: string[]; fix_version_names: string[];
};

const iso = (d: unknown) => (d as Date).toISOString();

function invalidFilter(e: unknown): never {
  if (e instanceof FilterSyntaxError) throw new ApiError(400, 'INVALID_FILTER', e.message, [{ field: 'filterQuery', message: e.message }]);
  throw e;
}

/** The statuses of every workflow the space's work types use: all a column can hold (configure-columns.md section 2). */
async function availableStatuses(db: Database, spaceId: number): Promise<StatusRow[]> {
  return db
    .selectFrom('statuses as s')
    .select(['s.id', 's.name', 's.category', 's.is_final'])
    .where('s.deleted_at', 'is', null)
    .where('s.id', 'in', (eb) =>
      eb
        .selectFrom('workflow_statuses as ws')
        .innerJoin('work_types as t', 't.workflow_id', 'ws.workflow_id')
        .select('ws.status_id')
        .where('t.space_id', '=', spaceId)
        .where('t.deleted_at', 'is', null),
    )
    .orderBy(sql`CASE s.category WHEN 'todo' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END`)
    .orderBy(sql`lower(s.name)`)
    .execute();
}

@Injectable()
export class BoardsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly access: SpaceAccess,
    private readonly audit: AuditService,
    private readonly gate: ItemGate,
    private readonly display: BoardDisplayService,
    private readonly iql: IqlService,
    private readonly filters: FiltersService,
    private readonly spaceFlow: SpaceWorkflowService,
  ) {}

  // ---------- Access ----------

  async open(id: number, user: AuthUser): Promise<{ board: BoardRow; context: SpaceContext; spaceKey: string }> {
    const row = await this.db
      .selectFrom('boards as b')
      .leftJoin('saved_filters as sf', (j) => j.onRef('sf.id', '=', 'b.saved_filter_id').on('sf.deleted_at', 'is', null))
      .select(['b.id', 'b.space_id', 'b.name', 'b.type', 'b.filter_query', 'b.column_mode', 'b.kanban_backlog', 'b.done_hide_days', 'b.updated_at', 'b.saved_filter_id', 'sf.name as saved_filter_name', 'sf.query as saved_filter_query'])
      .where('b.id', '=', id)
      .where('b.deleted_at', 'is', null)
      .executeTakeFirst();
    if (!row) throw ApiError.notFound();
    // A board that follows a saved filter uses its query live; the board sets its own order (search.md 4.5).
    const board = { ...row, filter_query: row.saved_filter_query ?? row.filter_query };
    const context = await this.access.forId(board.space_id, user);
    return { board: board as BoardRow, context, spaceKey: context.space.key };
  }

  /** Administer space, or administrator of this board (SC-18): settings and Configure columns. Delete and Release stay with `administer`. */
  async manage(id: number, user: AuthUser) {
    const opened = await this.open(id, user);
    if (!opened.context.permissions.has('administer_space')) {
      const isAdmin = await this.db.selectFrom('board_admins').select('user_id').where('board_id', '=', id).where('user_id', '=', user.id).executeTakeFirst();
      if (!isAdmin) throw ApiError.forbidden();
    }
    this.access.requireWritable(opened.context);
    return opened;
  }

  private async administer(id: number, user: AuthUser) {
    const opened = await this.open(id, user);
    this.access.require(opened.context, 'administer_space');
    this.access.requireWritable(opened.context);
    return opened;
  }

  parse(board: BoardRow, spaceKey: string): ParsedFilter {
    try {
      return parseBoardFilter(board.filter_query, spaceKey);
    } catch (e) {
      return invalidFilter(e);
    }
  }

  // ---------- Reading ----------

  async get(id: number, user: AuthUser): Promise<BoardDto> {
    const { board, context, spaceKey } = await this.open(id, user);
    await this.db
      .insertInto('recent_boards')
      .values({ user_id: user.id, board_id: id })
      .onConflict((oc) => oc.columns(['user_id', 'board_id']).doUpdateSet({ viewed_at: sql`now()` }))
      .execute();
    return this.toDto(board, spaceKey, context.permissions.has('administer_space'), user);
  }

  async columnsOf(db: Database, boardId: number): Promise<ColumnRow[]> {
    return db.selectFrom('board_columns').select(['id', 'name', 'position', 'status_ids', 'min_items', 'max_items']).where('board_id', '=', boardId).orderBy('position').orderBy('id').execute();
  }

  /** Items that count toward the chips: the board filter and not archived, whatever the sub-filter says. */
  private async countsByStatus(board: BoardRow, spaceKey: string, user: AuthUser): Promise<Map<number, number>> {
    const parsed = this.parse(board, spaceKey);
    const rows = await this.db
      .selectFrom('work_items as i')
      .select(['i.status_id', sql<number>`count(*)::int`.as('n')])
      .where('i.deleted_at', 'is', null)
      .where('i.archived_at', 'is', null)
      .where(filterCondition(parsed, board.space_id, user.id))
      .groupBy('i.status_id')
      .execute();
    return new Map(rows.map((r) => [r.status_id, r.n]));
  }

  async toDto(board: BoardRow, spaceKey: string, canAdminister: boolean, user: AuthUser): Promise<BoardDto> {
    const isBoardAdmin = canAdminister || !!(await this.db.selectFrom('board_admins').select('user_id').where('board_id', '=', board.id).where('user_id', '=', user.id).executeTakeFirst());
    const columns = await this.columnsOf(this.db, board.id);
    const available = await availableStatuses(this.db, board.space_id);
    const byId = new Map(available.map((s) => [s.id, s]));
    const counts = await this.countsByStatus(board, spaceKey, user);
    const chip = (s: StatusRow) => ({ id: s.id, name: s.name, category: s.category as 'todo', isFinal: s.is_final, itemCount: counts.get(s.id) ?? 0 });
    const placed = new Set(columns.flatMap((c) => c.status_ids));
    const dtoColumns: BoardColumnDto[] = columns.map((c, i) => ({
      id: c.id,
      name: c.name,
      position: i,
      // A status removed from every workflow still shows on a column that holds it, so an admin can move it out.
      statuses: c.status_ids.flatMap((id) => (byId.get(id) ? [chip(byId.get(id)!)] : [])),
      minItems: c.min_items,
      maxItems: c.max_items,
      isLast: i === columns.length - 1,
    }));
    const hiddenStatuses: HiddenStatusDto[] = available.filter((s) => !placed.has(s.id)).map(chip);
    return {
      id: board.id,
      name: board.name,
      type: board.type,
      spaceKey,
      filterQuery: board.filter_query,
      savedFilter: board.saved_filter_id && board.saved_filter_name ? { id: board.saved_filter_id, name: board.saved_filter_name } : null,
      columnMode: board.column_mode,
      kanbanBacklog: board.kanban_backlog,
      doneHideDays: board.done_hide_days,
      columns: dtoColumns,
      hiddenStatuses,
      canAdminister,
      canConfigure: isBoardAdmin,
      warnings: [],
      updatedAt: iso(board.updated_at),
    };
  }

  // ---------- Create, edit, delete (P-37) ----------

  async create(spaceKey: string, dto: CreateBoardDto, user: AuthUser): Promise<BoardDto> {
    const context = await this.access.administer(spaceKey, user);
    if (dto.savedFilterId != null && dto.filterQuery?.trim()) throw ApiError.validation([{ field: 'savedFilterId', message: 'Give a filter query or a saved filter, not both.' }]);
    const followed = dto.savedFilterId != null ? await this.filters.visible(dto.savedFilterId, user).catch(() => { throw ApiError.validation([{ field: 'savedFilterId', message: 'Choose a saved filter you can see.' }]); }) : null;
    const filter = followed ? followed.query : dto.filterQuery?.trim() ? dto.filterQuery.trim() : allItemsFilter(context.space.key);
    await this.iql.assertValid(filter, user, followed ? 'savedFilterId' : 'filterQuery');
    const id = await this.db.transaction().execute(async (trx) => {
      await this.assertNameFree(trx, context.space.id, dto.name, null);
      const board = await trx
        .insertInto('boards')
        .values({ space_id: context.space.id, name: dto.name, type: dto.type, filter_query: followed ? allItemsFilter(context.space.key) : filter, saved_filter_id: followed?.id ?? null, created_by: user.id })
        .returning('id')
        .executeTakeFirstOrThrow();
      const available = await availableStatuses(trx, context.space.id);
      await trx
        .insertInto('board_columns')
        .values(DEFAULT_COLUMNS.map((name, position) => ({ board_id: board.id, name, position, status_ids: available.filter((s) => s.name === name).map((s) => s.id), created_by: user.id })))
        .execute();
      await this.audit.record({ actorId: user.id, action: 'board.create', entity: 'board', entityId: board.id, detail: { name: dto.name, type: dto.type, space: context.space.key } }, trx);
      return board.id;
    });
    return this.get(id, user);
  }

  async update(id: number, dto: UpdateBoardDto, user: AuthUser): Promise<BoardDto> {
    const { board, context } = await this.manage(id, user);
    const set: Record<string, unknown> = {};
    if (dto.name !== undefined) set.name = dto.name;
    if (dto.savedFilterId !== undefined) {
      if (dto.savedFilterId === null) {
        set.saved_filter_id = null;
        set.filter_query = board.filter_query;
      }
      else {
        if (dto.filterQuery?.trim()) throw ApiError.validation([{ field: 'savedFilterId', message: 'Give a filter query or a saved filter, not both.' }]);
        const followed = await this.filters.visible(dto.savedFilterId, user).catch(() => { throw ApiError.validation([{ field: 'savedFilterId', message: 'Choose a saved filter you can see.' }]); });
        await this.iql.assertValid(followed.query, user, 'savedFilterId');
        set.saved_filter_id = followed.id;
      }
    }
    if (dto.filterQuery !== undefined) {
      set.saved_filter_id = null;
      const filter = dto.filterQuery?.trim() ? dto.filterQuery.trim() : allItemsFilter(context.space.key);
      await this.iql.assertValid(filter, user, 'filterQuery');
      set.filter_query = filter;
    }
    if (dto.kanbanBacklog !== undefined || dto.doneHideDays !== undefined) {
      if (board.type !== 'kanban') throw ApiError.validation([{ field: dto.kanbanBacklog !== undefined ? 'kanbanBacklog' : 'doneHideDays', message: 'This setting is for Kanban boards.' }]);
      if (dto.kanbanBacklog !== undefined) set.kanban_backlog = dto.kanbanBacklog;
      if (dto.doneHideDays !== undefined) set.done_hide_days = dto.doneHideDays;
    }
    await this.db.transaction().execute(async (trx) => {
      const columns = await this.columnsOf(trx, id);
      if (dto.name !== undefined) await this.assertNameFree(trx, board.space_id, dto.name, id);
      if (dto.kanbanBacklog === true && columns.length < 2) throw ApiError.conflict('BACKLOG_NEEDS_TWO_COLUMNS', 'The Backlog tab takes the first column, so the board needs at least two.');
      if (dto.columnMode === 'simplified' && columns.some((c) => c.status_ids.length > 1)) {
        const c = columns.find((x) => x.status_ids.length > 1)!;
        throw ApiError.conflict('COLUMN_HOLDS_SEVERAL_STATUSES', `${c.name} holds ${c.status_ids.length} statuses. Leave one per column first.`);
      }
      if (dto.columnMode !== undefined) set.column_mode = dto.columnMode;
      if (Object.keys(set).length) await trx.updateTable('boards').set(set).where('id', '=', id).execute();
      await this.audit.record({ actorId: user.id, action: 'board.update', entity: 'board', entityId: id, detail: { fields: Object.keys(set) } }, trx);
    });
    return this.get(id, user);
  }

  async remove(id: number, user: AuthUser): Promise<void> {
    const { board } = await this.administer(id, user);
    await this.db.transaction().execute(async (trx) => {
      // Two deletes at once must not leave a space with no board.
      await trx.selectFrom('spaces').select('id').where('id', '=', board.space_id).forUpdate().executeTakeFirstOrThrow();
      const others = await trx.selectFrom('boards').select('id').where('space_id', '=', board.space_id).where('deleted_at', 'is', null).where('id', '!=', id).executeTakeFirst();
      if (!others) throw ApiError.conflict('LAST_BOARD', 'A space needs at least one board.');
      const active = await trx
        .selectFrom('sprints as sp')
        .select('sp.id')
        .where('sp.deleted_at', 'is', null)
        .where('sp.state', '=', 'active')
        .where((eb) => eb.or([eb('sp.board_id', '=', id), eb('sp.id', 'in', eb.selectFrom('sprint_boards').select('sprint_id').where('board_id', '=', id))]))
        .executeTakeFirst();
      if (active) throw ApiError.conflict('BOARD_HAS_ACTIVE_SPRINT', 'Complete the active sprint first.');
      await trx.updateTable('boards').set({ deleted_at: new Date() }).where('id', '=', id).execute();
      await trx.deleteFrom('stars').where('kind', '=', 'board').where('target_id', '=', id).execute();
      await this.audit.record({ actorId: user.id, action: 'board.delete', entity: 'board', entityId: id, detail: { name: board.name } }, trx);
    });
  }

  private async assertNameFree(db: Database, spaceId: number, name: string, exceptId: number | null): Promise<void> {
    let q = db.selectFrom('boards').select('id').where('space_id', '=', spaceId).where('deleted_at', 'is', null).where(sql<boolean>`lower(name) = lower(${name})`);
    if (exceptId !== null) q = q.where('id', '!=', exceptId);
    if (await q.executeTakeFirst()) throw new ApiError(409, 'BOARD_NAME_TAKEN', 'This space already has a board with this name.', [{ field: 'name', message: 'This space already has a board with this name.' }]);
  }

  // ---------- Columns (WF-07, WF-08, WF-10) ----------

  async saveColumns(id: number, dto: SaveColumnsDto, user: AuthUser): Promise<BoardDto> {
    const { board } = await this.manage(id, user);
    const before = await this.columnsOf(this.db, id);
    await this.db.transaction().execute(async (trx) => {
      const locked = await trx.selectFrom('boards').select('updated_at').where('id', '=', id).forUpdate().executeTakeFirstOrThrow();
      if (dto.expectedUpdatedAt && dto.expectedUpdatedAt !== iso(locked.updated_at)) {
        throw ApiError.conflict('BOARD_CHANGED', 'This board\'s columns changed. Reload to see the latest.');
      }
      const existing = await this.columnsOf(trx, id);
      // New columns that ask for a status get one first, so it is a normal status of the space's workflows below.
      const layout = dto.columns.map((c) => ({ ...c, statusIds: [...c.statusIds] }));
      const createErrors: FieldError[] = [];
      for (const [i, c] of layout.entries()) {
        if (!c.createStatus) continue;
        if (c.id !== undefined) {
          createErrors.push({ field: `columns.${i}.createStatus`, message: 'A status can be created only for a new column.' });
          continue;
        }
        const usedElsewhere = new Set(layout.flatMap((o, j) => (j === i ? [] : o.statusIds)));
        const space = await trx.selectFrom('spaces').select(['id', 'key']).where('id', '=', board.space_id).executeTakeFirstOrThrow();
        const statusId = await this.spaceFlow.statusForColumn(trx, space, c.name, c.createStatus.category ?? 'in_progress', usedElsewhere, `columns.${i}.name`, user.id);
        if (c.statusIds.includes(statusId)) createErrors.push({ field: `columns.${i}.statusIds`, message: 'This column already holds that status.' });
        c.statusIds.push(statusId);
      }
      if (createErrors.length) throw ApiError.validation(createErrors);
      dto = { ...dto, columns: layout };
      const available = new Set((await availableStatuses(trx, board.space_id)).map((s) => s.id));
      const errors: FieldError[] = [];
      const seen = new Set<number>();
      const ids = new Set(existing.map((c) => c.id));
      dto.columns.forEach((c, i) => {
        if (c.id !== undefined && !ids.has(c.id)) errors.push({ field: `columns.${i}.id`, message: 'This column does not belong to this board.' });
        for (const s of c.statusIds) {
          if (!available.has(s) && !existing.some((e) => e.status_ids.includes(s))) errors.push({ field: `columns.${i}.statusIds`, message: 'Choose statuses of this space\'s workflows.' });
          if (seen.has(s)) errors.push({ field: `columns.${i}.statusIds`, message: 'A status can be in one column only.' });
          seen.add(s);
        }
        if (board.column_mode === 'simplified' && c.statusIds.length > 1) errors.push({ field: `columns.${i}.statusIds`, message: 'Simplified mode allows one status per column.' });
        if (c.minItems != null && c.maxItems != null && c.maxItems < c.minItems) errors.push({ field: `columns.${i}.maxItems`, message: 'Max can\'t be less than min.' });
      });
      if (errors.length) throw ApiError.validation(errors);
      if (board.kanban_backlog && dto.columns.length < 2) throw ApiError.conflict('BACKLOG_NEEDS_TWO_COLUMNS', 'The Backlog tab takes the first column, so the board needs at least two.');

      const keep = new Set(dto.columns.flatMap((c) => (c.id !== undefined ? [c.id] : [])));
      const drop = existing.filter((c) => !keep.has(c.id)).map((c) => c.id);
      if (drop.length) await trx.deleteFrom('board_columns').where('id', 'in', drop).execute();
      for (const [position, c] of dto.columns.entries()) {
        const values = { name: c.name, position, status_ids: [...new Set(c.statusIds)], min_items: c.minItems ?? null, max_items: c.maxItems ?? null };
        if (c.id !== undefined) await trx.updateTable('board_columns').set(values).where('id', '=', c.id).execute();
        else await trx.insertInto('board_columns').values({ board_id: id, ...values, created_by: user.id }).execute();
      }
      await trx.updateTable('boards').set({ updated_at: new Date() }).where('id', '=', id).execute();
      await this.audit.record({ actorId: user.id, action: 'board.columns', entity: 'board', entityId: id, detail: { columns: dto.columns.map((c) => ({ name: c.name, statusIds: c.statusIds })) } }, trx);
    });
    const saved = await this.get(id, user);
    const after = saved.columns.map((c) => ({ id: c.id, name: c.name, statusIds: c.statuses.map((x) => x.id) }));
    return { ...saved, warnings: await this.columnWarnings(board, before, after, user) };
  }

  /** The same warnings without saving, so the dialog can show them before Publish (configure-columns.md section 5). */
  async previewColumns(id: number, dto: SaveColumnsDto, user: AuthUser): Promise<ColumnPreviewDto> {
    const { board } = await this.manage(id, user);
    const before = await this.columnsOf(this.db, id);
    // A column that would get a new status is shown with no status yet; its name stands in for it.
    const after = dto.columns.map((c) => ({ id: c.id, name: c.name, statusIds: c.statusIds, pending: c.createStatus ? c.name : undefined }));
    return { warnings: await this.columnWarnings(board, before, after, user) };
  }

  private async columnWarnings(
    board: BoardRow,
    before: ColumnRow[],
    after: { id?: number; name: string; statusIds: number[]; pending?: string }[],
    user: AuthUser,
  ): Promise<ColumnWarningDto[]> {
    const warnings: ColumnWarningDto[] = [];
    const statuses = new Map((await this.db.selectFrom('statuses').select(['id', 'name', 'is_final']).execute()).map((s) => [s.id, s]));
    const last = after[after.length - 1];
    const placed = new Set(after.flatMap((c) => c.statusIds));

    // What "complete" means for this board (P-07, WF-11).
    if (last && last.statusIds.length === 0 && !last.pending) {
      warnings.push({ code: 'last_column_empty', message: 'Nothing can count as complete until this column has a status.', columnName: last.name, statusName: null, count: null });
    }
    for (const sid of last?.statusIds ?? []) {
      const s = statuses.get(sid);
      if (s && !s.is_final) warnings.push({ code: 'last_column_not_final', message: `Work items in ${s.name} show a green tick but get no resolution, as ${s.name} isn't final.`, columnName: last.name, statusName: s.name, count: null });
    }
    if (last?.pending) warnings.push({ code: 'last_column_not_final', message: `Work items in ${last.pending} show a green tick but get no resolution, as ${last.pending} isn't final.`, columnName: last.name, statusName: last.pending, count: null });
    for (const c of after.slice(0, -1)) {
      for (const sid of c.statusIds) {
        const s = statuses.get(sid);
        if (s?.is_final) warnings.push({ code: 'final_not_in_last', message: `${s.name} is final, but not in the last column. Items here get a resolution without counting as complete.`, columnName: c.name, statusName: s.name, count: null });
      }
    }

    // Statuses that leave the board, and how many items go with them.
    const wasPlaced = new Map(before.flatMap((c) => c.status_ids.map((sid) => [sid, c.name] as const)));
    const leaving = [...wasPlaced.keys()].filter((sid) => !placed.has(sid));
    if (leaving.length) {
      const parsed = this.parse(board, (await this.db.selectFrom('spaces').select('key').where('id', '=', board.space_id).executeTakeFirstOrThrow()).key);
      const counts = await this.cardSelect(this.db, board, parsed, user).where('i.status_id', 'in', leaving).select(['i.status_id', sql<number>`count(*)::int`.as('n')]).groupBy('i.status_id').execute();
      const inSprint = board.type === 'scrum'
        ? await this.cardSelect(this.db, board, parsed, user).where(inActiveSprintOf(board.id)).where('i.status_id', 'in', leaving).select(['i.status_id', sql<number>`count(*)::int`.as('n')]).groupBy('i.status_id').execute()
        : [];
      const active = board.type === 'scrum' ? await this.db.selectFrom('sprints as sp').select('sp.name').where('sp.state', '=', 'active').where('sp.deleted_at', 'is', null).where(visibleToBoard(board.id)).execute() : [];
      for (const sid of leaving) {
        const n = counts.find((c) => c.status_id === sid)?.n ?? 0;
        const s = statuses.get(sid);
        const inSp = inSprint.find((c) => c.status_id === sid)?.n ?? 0;
        if (inSp > 0) {
          warnings.push({ code: 'sprint_items_leave_board', message: `${inSp} work items in ${s?.name ?? 'this status'} are in the active sprint ${active.map((a) => a.name).join(', ')}. They leave the board but stay in the sprint, and count as open when it is completed.`, columnName: wasPlaced.get(sid) ?? null, statusName: s?.name ?? null, count: inSp });
        }
        if (n > 0) warnings.push({ code: 'items_leave_board', message: `${n} work items leave the board.`, columnName: wasPlaced.get(sid) ?? null, statusName: s?.name ?? null, count: n });
      }
    }

    // A different last column changes what a running sprint counts as done.
    const oldLast = before[before.length - 1];
    const lastChanged = !!oldLast && (!last || last.id !== oldLast.id || [...last.statusIds].sort().join() !== [...oldLast.status_ids].sort().join());
    if (lastChanged && board.type === 'scrum') {
      const active = await this.db.selectFrom('sprints as sp').select('sp.name').where('sp.state', '=', 'active').where('sp.deleted_at', 'is', null).where(visibleToBoard(board.id)).execute();
      if (active.length) {
        warnings.push({ code: 'last_column_changed', message: `Changing the last column changes what counts as complete in ${active.map((a) => a.name).join(', ')}.`, columnName: last?.name ?? null, statusName: null, count: null });
      }
    }
    return warnings;
  }

  // ---------- Board data ----------

  cardSelect(db: Database, board: BoardRow, parsed: ParsedFilter, user: AuthUser) {
    return db
      .selectFrom('work_items as i')
      .innerJoin('work_types as t', 't.id', 'i.type_id')
      .innerJoin('statuses as s', 's.id', 'i.status_id')
      .leftJoin('priorities as p', 'p.id', 'i.priority_id')
      .leftJoin('work_items as par', 'par.id', 'i.parent_id')
      .leftJoin('work_types as pt', 'pt.id', 'par.type_id')
      .leftJoin('work_items as gp', 'gp.id', 'par.parent_id')
      .where('i.deleted_at', 'is', null)
      .where('i.archived_at', 'is', null)
      .where(filterCondition(parsed, board.space_id, user.id));
  }

  cardColumns() {
    return [
      'i.id', 'i.key', 'i.summary', 'i.labels', 'i.due_date', 'i.flagged', 'i.story_points', 'i.original_estimate_min', 'i.rank', 'i.assignee_id',
      't.id as type_id', 't.name as type_name', 't.icon as type_icon', 't.color as type_color', 't.level as type_level',
      's.id as status_id', 's.name as status_name', 's.category as status_category', 's.is_final as status_final',
      'p.id as priority_id', 'p.name as priority_name', 'p.icon as priority_icon',
      'par.key as parent_key', 'par.summary as parent_summary', 'i.reporter_id',
      sql<string[]>`coalesce((SELECT array_agg(c.name ORDER BY c.name) FROM item_components ic JOIN components c ON c.id = ic.component_id WHERE ic.work_item_id = i.id), '{}')`.as('component_names'),
      sql<string[]>`coalesce((SELECT array_agg(v.name ORDER BY v.name) FROM item_versions iv JOIN versions v ON v.id = iv.version_id WHERE iv.work_item_id = i.id AND iv.kind = 'fix'), '{}')`.as('fix_version_names'),
      sql<string | null>`CASE WHEN pt.level = 1 THEN par.key WHEN gp.id IS NOT NULL THEN gp.key END`.as('epic_key'),
      sql<string | null>`CASE WHEN pt.level = 1 THEN par.summary WHEN gp.id IS NOT NULL THEN gp.summary END`.as('epic_name'),
    ] as const;
  }

  async toCards(rows: CardRow[]): Promise<BoardCardDto[]> {
    const ids = [...new Set(rows.flatMap((r) => [r.assignee_id, r.reporter_id].filter((x): x is number => x !== null)))];
    const people = new Map<number, UserSummaryDto>((ids.length ? await this.db.selectFrom('users').select(SUMMARY_COLUMNS).where('id', 'in', ids).execute() : []).map((u) => [u.id, toSummary(u)]));
    return rows.map((r) => ({
      id: r.id,
      key: r.key,
      summary: r.summary,
      workType: { id: r.type_id, name: r.type_name, icon: r.type_icon, color: r.type_color, level: r.type_level },
      status: { id: r.status_id, name: r.status_name, category: r.status_category as 'todo', isFinal: r.status_final },
      priority: r.priority_id ? { id: r.priority_id, name: r.priority_name!, icon: r.priority_icon! } : null,
      assignee: r.assignee_id ? (people.get(r.assignee_id) ?? null) : null,
      labels: r.labels,
      epic: r.epic_key ? { key: r.epic_key, name: r.epic_name! } : null,
      parentKey: r.parent_key,
      parentSummary: r.parent_summary,
      dueDate: r.due_date,
      flagged: r.flagged,
      storyPoints: r.story_points === null ? null : Number(r.story_points),
      originalEstimateMinutes: r.original_estimate_min,
      rank: r.rank,
      reporter: r.reporter_id ? (people.get(r.reporter_id) ?? null) : null,
      components: r.component_names,
      fixVersions: r.fix_version_names,
      swimlane: null,
      colorRule: null,
      quickFilters: [],
      custom: {},
    }));
  }

  /**
   * What a Kanban board hides on top of its filter: final items resolved more than N days ago (KB-06, P-20), and last-column
   * items that already carry a released fix version (the Release action, KB-06).
   */
  private kanbanHides(board: BoardRow, lastStatusIds: number[]) {
    if (board.type !== 'kanban') return sql<boolean>`true`;
    return sql<boolean>`NOT (s.is_final AND i.resolved_at IS NOT NULL AND i.resolved_at < now() - make_interval(days => ${board.done_hide_days}::int))
      AND NOT (i.status_id = ANY(${lastStatusIds}::int[]) AND EXISTS (
        SELECT 1 FROM item_versions iv JOIN versions v ON v.id = iv.version_id
        WHERE iv.work_item_id = i.id AND iv.kind = 'fix' AND v.status = 'released' AND v.deleted_at IS NULL))`;
  }

  async data(id: number, user: AuthUser, sprintId?: number): Promise<BoardDataDto> {
    const { board, context, spaceKey } = await this.open(id, user);
    const parsed = this.parse(board, spaceKey);
    const allColumns = await this.columnsOf(this.db, id);
    const available = await availableStatuses(this.db, board.space_id);
    const byId = new Map(available.map((s) => [s.id, s]));
    const last = allColumns[allColumns.length - 1];
    const visibleColumns = board.type === 'kanban' && board.kanban_backlog ? allColumns.slice(1) : allColumns;
    const canAdminister = context.permissions.has('administer_space');
    const hides = this.kanbanHides(board, last?.status_ids ?? []);

    // Scrum shows the items of one active sprint (SC-09, SC-10).
    let activeSprints: { id: number; name: string; goal: string | null; startDate: string | null; endDate: string | null }[] = [];
    let shown: (typeof activeSprints)[number] | null = null;
    if (board.type === 'scrum') {
      const rows = await this.db.selectFrom('sprints as sp').select(['sp.id', 'sp.name', 'sp.goal', 'sp.start_date', 'sp.end_date']).where('sp.state', '=', 'active').where('sp.deleted_at', 'is', null).where(visibleToBoard(board.id)).orderBy('sp.start_date').orderBy('sp.id').execute();
      activeSprints = rows.map((r) => ({ id: r.id, name: r.name, goal: r.goal, startDate: r.start_date, endDate: r.end_date }));
      shown = activeSprints.find((s) => s.id === sprintId) ?? activeSprints[0] ?? null;
    }
    const sprintScope = board.type === 'scrum' ? (shown ? inSprint(shown.id) : sql<boolean>`false`) : sql<boolean>`true`;

    const columns = [];
    for (const c of visibleColumns) {
      const scoped = () => this.cardSelect(this.db, board, parsed, user).where('i.status_id', 'in', c.status_ids.length ? c.status_ids : [0]).where(hides).where(sprintScope);
      const total = Number((await scoped().select(sql<number>`count(*)`.as('n')).executeTakeFirstOrThrow()).n);
      const rows = await scoped().select(this.cardColumns()).orderBy('i.rank').orderBy('i.id').limit(CARD_CAP).execute();
      columns.push({
        id: c.id,
        name: c.name,
        statuses: c.status_ids.flatMap((sid) => (byId.get(sid) ? [{ id: sid, name: byId.get(sid)!.name, category: byId.get(sid)!.category as 'todo', isFinal: byId.get(sid)!.is_final }] : [])),
        minItems: c.min_items,
        maxItems: c.max_items,
        isLast: c.id === last?.id,
        count: total,
        truncated: total > CARD_CAP,
        cards: await this.toCards(rows),
      });
    }

    let hiddenStatusItemCount = 0;
    if (canAdminister) {
      const placed = new Set(allColumns.flatMap((c) => c.status_ids));
      const hiddenIds = available.filter((s) => !placed.has(s.id)).map((s) => s.id);
      if (hiddenIds.length) {
        hiddenStatusItemCount = Number((await this.cardSelect(this.db, board, parsed, user).where(sprintScope).where('i.status_id', 'in', hiddenIds).select(sql<number>`count(*)`.as('n')).executeTakeFirstOrThrow()).n);
      }
    }
    await this.display.annotate(board.id, board.space_id, columns.flatMap((c) => c.cards), user);
    return {
      boardId: board.id,
      name: board.name,
      type: board.type,
      display: await this.display.display(board.id, board.type === 'kanban' ? 'board' : 'activeSprints'),
      columns,
      sprint: shown,
      activeSprints,
      hiddenStatusItemCount,
      canEdit: !context.space.archived && context.permissions.has('edit_items') && context.permissions.has('transition_items'),
      canAdminister,
      canManageSprints: context.permissions.has('manage_sprints') && !context.space.archived,
      generatedAt: new Date().toISOString(),
    };
  }

  // ---------- Kanban backlog (KB-04) ----------

  async backlog(id: number, query: BacklogQueryDto, user: AuthUser): Promise<BacklogDto> {
    const { board, context, spaceKey } = await this.open(id, user);
    if (board.type !== 'kanban') throw ApiError.conflict('NOT_A_KANBAN_BOARD', 'Only Kanban boards have this backlog. Scrum boards have the Backlog tab with sprints.');
    if (!board.kanban_backlog) throw ApiError.conflict('BACKLOG_DISABLED', 'Turn on the Kanban backlog in Board settings first.');
    const parsed = this.parse(board, spaceKey);
    const columns = await this.columnsOf(this.db, id);
    const backlogCol = columns[0];
    const boardCol = columns[1] ?? null;
    const inColumn = (c: ColumnRow) => this.cardSelect(this.db, board, parsed, user).where('i.status_id', 'in', c.status_ids.length ? c.status_ids : [0]);
    const count = async (c: ColumnRow) => Number((await inColumn(c).select(sql<number>`count(*)`.as('n')).executeTakeFirstOrThrow()).n);

    let q = inColumn(backlogCol);
    if (query.cursor) {
      const { rank, id: lastId } = decodeCursor<{ rank: string; id: number }>(query.cursor);
      q = q.where(sql<boolean>`(i.rank, i.id) > (${rank}::text COLLATE "C", ${lastId}::int)`);
    }
    const rows = await q.select(this.cardColumns()).orderBy('i.rank').orderBy('i.id').limit(query.limit + 1).execute();
    const page = rows.slice(0, query.limit);
    const boardRows = boardCol ? await inColumn(boardCol).select(this.cardColumns()).orderBy('i.rank').orderBy('i.id').limit(200).execute() : [];
    const lastRow = page[page.length - 1];
    const boardCards = await this.toCards(boardRows);
    const itemCards = await this.toCards(page);
    await this.display.annotate(id, board.space_id, [...boardCards, ...itemCards], user);
    return {
      display: await this.display.display(id, 'backlog'),
      boardColumnId: boardCol?.id ?? null,
      boardColumnName: boardCol?.name ?? null,
      boardItems: boardCards,
      boardItemCount: boardCol ? await count(boardCol) : 0,
      moveToStatusId: boardCol?.status_ids[0] ?? null,
      backlogColumnName: backlogCol.name,
      items: itemCards,
      backlogCount: await count(backlogCol),
      nextCursor: rows.length > query.limit && lastRow ? encodeCursor({ rank: lastRow.rank, id: lastRow.id }) : null,
      canEdit: !context.space.archived && context.permissions.has('edit_items'),
    };
  }

  // ---------- Rank (KB-04, SC-05, P-50: reordering needs Edit work items only) ----------

  async rank(rawKey: string, dto: RankDto, user: AuthUser): Promise<{ rank: string }> {
    const { item } = await this.gate.open(rawKey, user, 'edit_items', true);
    const after = dto.afterKey ? await findItem(this.db, dto.afterKey) : null;
    const before = dto.beforeKey ? await findItem(this.db, dto.beforeKey) : null;
    for (const [field, found, given] of [['afterKey', after, dto.afterKey], ['beforeKey', before, dto.beforeKey]] as const) {
      if (given && (!found || found.item.space_id !== item.space_id || found.item.id === item.id)) {
        throw ApiError.validation([{ field, message: 'Choose another work item of the same space.' }]);
      }
    }
    const rank = await this.db.transaction().execute(async (trx) => {
      await trx.selectFrom('spaces').select('id').where('id', '=', item.space_id).forUpdate().executeTakeFirstOrThrow();
      const rankOf = async (id: number) => (await trx.selectFrom('work_items').select('rank').where('id', '=', id).executeTakeFirstOrThrow()).rank;
      const others = () => trx.selectFrom('work_items').select('rank').where('space_id', '=', item.space_id).where('id', '!=', item.id);
      // A neighbour tied with another item cannot be placed "directly after" or "before"; spreading the ranks fixes the tie.
      const assertNoTie = async (neighbourId: number) => {
        const r = await rankOf(neighbourId);
        const tie = await trx.selectFrom('work_items').select('id').where('space_id', '=', item.space_id).where('rank', '=', r).where('id', 'not in', [neighbourId, item.id]).limit(1).executeTakeFirst();
        if (tie) throw new Error('tie');
      };
      const compute = async (): Promise<string> => {
        if (after) await assertNoTie(after.item.id);
        if (before) await assertNoTie(before.item.id);
        if (after) {
          const a = await rankOf(after.item.id);
          const next = before ? await rankOf(before.item.id) : ((await others().where('rank', '>', a).orderBy('rank').limit(1).executeTakeFirst())?.rank ?? '');
          return rankBetween(a, next);
        }
        if (before) {
          const b = await rankOf(before.item.id);
          const prev = (await others().where('rank', '<', b).orderBy('rank', 'desc').limit(1).executeTakeFirst())?.rank ?? '';
          return rankBetween(prev, b);
        }
        const first = (await others().orderBy('rank').limit(1).executeTakeFirst())?.rank ?? '';
        return rankBetween('', first);
      };
      let next: string;
      try {
        next = await compute();
      } catch {
        // Ties or a full gap: spread the space's ranks out evenly once, then place the item.
        await this.rebalance(trx, item.space_id);
        try {
          next = await compute();
        } catch {
          throw ApiError.validation([{ field: before ? 'beforeKey' : 'afterKey', message: 'These work items are not next to each other.' }]);
        }
      }
      await trx.updateTable('work_items').set({ rank: next }).where('id', '=', item.id).execute();
      return next;
    });
    return { rank };
  }

  private async rebalance(trx: Database, spaceId: number): Promise<void> {
    const ids = await trx.selectFrom('work_items').select('id').where('space_id', '=', spaceId).orderBy('rank').orderBy('id').execute();
    // Every 36th value, ending in a non-zero digit, so each rank leaves room below it.
    for (const [i, row] of ids.entries()) {
      await trx.updateTable('work_items').set({ rank: ((i + 1) * 36 + 18).toString(36).padStart(5, '0') }).where('id', '=', row.id).execute();
    }
  }

  // ---------- Release (KB-06, P-46) ----------

  private async releasable(board: BoardRow, spaceKey: string, user: AuthUser) {
    if (board.type !== 'kanban') throw ApiError.conflict('NOT_A_KANBAN_BOARD', 'Scrum boards release through their versions.');
    const parsed = this.parse(board, spaceKey);
    const columns = await this.columnsOf(this.db, board.id);
    const last = columns[columns.length - 1];
    const hides = this.kanbanHides(board, last.status_ids);
    const q = this.cardSelect(this.db, board, parsed, user).where('i.status_id', 'in', last.status_ids.length ? last.status_ids : [0]).where(hides);
    return { last, q };
  }

  async releasePreview(id: number, user: AuthUser): Promise<ReleasePreviewDto> {
    const { board, context, spaceKey } = await this.open(id, user);
    this.access.require(context, 'administer_space');
    const { last, q } = await this.releasable(board, spaceKey, user);
    const count = Number((await q.select(sql<number>`count(*)`.as('n')).executeTakeFirstOrThrow()).n);
    const rows = await q.select(['i.key', 'i.summary', 't.id as type_id', 't.name as type_name', 't.icon as type_icon', 't.color as type_color', 't.level as type_level']).orderBy('i.rank').limit(50).execute();
    return {
      columnName: last.name,
      count,
      items: rows.map((r) => ({ key: r.key, summary: r.summary, workType: { id: r.type_id, name: r.type_name, icon: r.type_icon, color: r.type_color, level: r.type_level } })),
    };
  }

  async release(id: number, dto: ReleaseDto, user: AuthUser): Promise<ReleaseResultDto> {
    const { board, context, spaceKey } = await this.administer(id, user);
    if ((dto.versionId === undefined) === (dto.name === undefined)) {
      throw ApiError.validation([{ field: dto.versionId === undefined ? 'name' : 'versionId', message: 'Give either an existing version or the name of a new one.' }]);
    }
    const { last, q } = await this.releasable(board, spaceKey, user);
    return this.db.transaction().execute(async (trx) => {
      const items = await q.select(['i.id']).orderBy('i.rank').execute();
      if (items.length === 0) throw ApiError.conflict('NOTHING_TO_RELEASE', `There's nothing in ${last.name} to release.`);
      const today = new Date().toISOString().slice(0, 10);
      let version: { id: number; name: string };
      if (dto.versionId !== undefined) {
        const v = await trx.selectFrom('versions').select(['id', 'name', 'status']).where('id', '=', dto.versionId).where('space_id', '=', board.space_id).where('deleted_at', 'is', null).executeTakeFirst();
        if (!v || v.status !== 'unreleased') throw ApiError.validation([{ field: 'versionId', message: 'Choose an unreleased version of this space.' }]);
        await trx.updateTable('versions').set({ status: 'released', release_date: dto.releaseDate ?? today }).where('id', '=', v.id).execute();
        version = v;
      } else {
        const taken = await trx.selectFrom('versions').select('id').where('space_id', '=', board.space_id).where('deleted_at', 'is', null).where(sql<boolean>`lower(name) = lower(${dto.name!})`).executeTakeFirst();
        if (taken) throw new ApiError(409, 'NAME_TAKEN', 'A version with this name already exists.', [{ field: 'name', message: 'A version with this name already exists.' }]);
        version = await trx
          .insertInto('versions')
          .values({ space_id: board.space_id, name: dto.name!, description: dto.description ?? null, release_date: dto.releaseDate ?? today, status: 'released', created_by: user.id })
          .returning(['id', 'name'])
          .executeTakeFirstOrThrow();
      }
      const ids = items.map((i) => i.id);
      const existing = await trx.selectFrom('item_versions as iv').innerJoin('versions as v', 'v.id', 'iv.version_id').select(['iv.work_item_id', 'v.id as version_id', 'v.name']).where('iv.work_item_id', 'in', ids).where('iv.kind', '=', 'fix').execute();
      await trx.insertInto('item_versions').values(ids.map((work_item_id) => ({ work_item_id, version_id: version.id, kind: 'fix' }))).onConflict((oc) => oc.doNothing()).execute();
      for (const itemId of ids) {
        const before = existing.filter((e) => e.work_item_id === itemId).map((e) => e.name).sort((a, b) => a.localeCompare(b));
        const after = [...new Set([...before, version.name])].sort((a, b) => a.localeCompare(b));
        if (before.length !== after.length) await recordHistory(trx, itemId, user.id, [{ field: 'fix_versions', old: before.join(', ') || null, new: after.join(', '), oldRefs: existing.filter((e) => e.work_item_id === itemId).map((e) => e.version_id), newRefs: [...new Set([...existing.filter((e) => e.work_item_id === itemId).map((e) => e.version_id), version.id])] }]);
      }
      await this.audit.record({ actorId: user.id, action: 'board.release', entity: 'board', entityId: id, detail: { versionId: version.id, version: version.name, items: ids.length, space: context.space.key } }, trx);
      return { versionId: version.id, versionName: version.name, released: ids.length };
    });
  }
}
