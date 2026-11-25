import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { ApiError } from '../common/api-error';
import { decodeCursor, encodeCursor } from '../common/pagination';
import { BoardsService } from '../boards/boards.service';
import { filterCondition } from '../boards/board-filter';
import { rankBetween } from '../common/rank';
import { DATABASE, Database } from '../db/database.module';
import { SpaceAccess, SpaceContext } from '../spaces/space-access.service';
import { recordHistory } from '../work-items/item-support';
import { inSprint, sprintEnd, visibleToBoard } from './sprint-scope';
import {
  CompleteDestinationDto,
  CompletePreviewDto,
  CompleteResultDto,
  CompleteSprintDto,
  CreateSprintDto,
  MoveToSprintDto,
  ShareSprintDto,
  SprintBoardRefDto,
  SprintDto,
  SprintEndDto,
  SprintListDto,
  SprintListQueryDto,
  StartSprintDto,
  UpdateSprintDto,
} from './sprints.dto';

type SprintRow = { id: number; board_id: number; name: string; goal: string | null; start_date: string | null; end_date: string | null; state: 'future' | 'active' | 'closed'; completed_at: Date | null; position: number };
const COLS = ['id', 'board_id', 'name', 'goal', 'start_date', 'end_date', 'state', 'completed_at', 'position'] as const;

@Injectable()
export class SprintsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly access: SpaceAccess,
    private readonly audit: AuditService,
    private readonly boards: BoardsService,
  ) {}

  // ---------- Access ----------

  async parallelAllowed(db: Database = this.db): Promise<boolean> {
    const row = await db.selectFrom('site_settings').select('value').where('key', '=', 'parallel_sprints').executeTakeFirst();
    return row ? row.value === true : true;
  }

  private async boardRefs(ids: number[]): Promise<Map<number, SprintBoardRefDto & { spaceId: number }>> {
    if (ids.length === 0) return new Map();
    const rows = await this.db.selectFrom('boards as b').innerJoin('spaces as s', 's.id', 'b.space_id').select(['b.id', 'b.name', 's.key', 's.id as space_id']).where('b.id', 'in', ids).execute();
    return new Map(rows.map((r) => [r.id, { id: r.id, name: r.name, spaceKey: r.key, spaceId: r.space_id }]));
  }

  /** What the caller may do with a sprint, across the owner board and every board it is shared with (P-51). */
  private async rights(sprint: SprintRow, user: AuthUser) {
    const shared = (await this.db.selectFrom('sprint_boards').select('board_id').where('sprint_id', '=', sprint.id).execute()).map((r) => r.board_id);
    const refs = await this.boardRefs([sprint.board_id, ...shared]);
    const live = await this.db.selectFrom('boards').select('id').where('id', 'in', [sprint.board_id, ...shared]).where('deleted_at', 'is', null).execute();
    const liveIds = new Set(live.map((b) => b.id));
    let canBrowse = false;
    let manageVia: number | null = null;
    let ownerContext: SpaceContext | null = null;
    for (const id of [sprint.board_id, ...shared]) {
      if (!liveIds.has(id)) continue;
      const context = await this.access.forId(refs.get(id)!.spaceId, user).catch(() => null);
      if (!context) continue;
      canBrowse = true;
      if (id === sprint.board_id) ownerContext = context;
      if (context.permissions.has('manage_sprints') && !context.space.archived && manageVia === null) manageVia = id;
    }
    return {
      canBrowse,
      canManage: manageVia !== null,
      canEdit: ownerContext !== null && ownerContext.permissions.has('manage_sprints') && !ownerContext.space.archived,
      shared,
      refs,
      ownerBoardId: sprint.board_id,
    };
  }

  private async load(id: number, db: Database = this.db, lock = false): Promise<SprintRow> {
    let q = db.selectFrom('sprints').select(COLS).where('id', '=', id).where('deleted_at', 'is', null);
    if (lock) q = q.forUpdate();
    const row = await q.executeTakeFirst();
    if (!row) throw ApiError.notFound();
    return row as SprintRow;
  }

  private async open(id: number, user: AuthUser) {
    const sprint = await this.load(id);
    const rights = await this.rights(sprint, user);
    if (!rights.canBrowse) throw ApiError.notFound();
    return { sprint, rights };
  }

  async toDto(sprint: SprintRow, user: AuthUser, rights?: Awaited<ReturnType<SprintsService['rights']>>): Promise<SprintDto> {
    const r = rights ?? (await this.rights(sprint, user));
    const count = await this.db.selectFrom('work_items as i').select(sql<number>`count(*)::int`.as('n')).where('i.deleted_at', 'is', null).where('i.archived_at', 'is', null).where(inSprint(sprint.id)).executeTakeFirstOrThrow();
    const strip = ({ spaceId: _s, ...ref }: SprintBoardRefDto & { spaceId: number }): SprintBoardRefDto => ref;
    return {
      id: sprint.id,
      name: sprint.name,
      goal: sprint.goal,
      state: sprint.state,
      startDate: sprint.start_date,
      endDate: sprint.end_date,
      position: sprint.position,
      completedAt: sprint.completed_at ? sprint.completed_at.toISOString() : null,
      ownerBoard: strip(r.refs.get(sprint.board_id)!),
      sharedWith: r.shared.flatMap((id) => (r.refs.get(id) ? [strip(r.refs.get(id)!)] : [])),
      itemCount: count.n,
      canManage: r.canManage,
      canEdit: r.canEdit && sprint.state !== 'closed',
    };
  }

  async get(id: number, user: AuthUser): Promise<SprintDto> {
    const { sprint, rights } = await this.open(id, user);
    return this.toDto(sprint, user, rights);
  }

  async list(boardId: number, query: SprintListQueryDto, user: AuthUser): Promise<SprintListDto> {
    await this.boards.open(boardId, user);
    let q = this.db.selectFrom('sprints as sp').select(COLS.map((c) => `sp.${c}`) as unknown as ['sp.id']).where('sp.deleted_at', 'is', null).where(visibleToBoard(boardId));
    if (query.state) q = q.where('sp.state', '=', query.state);
    if (query.cursor) q = q.where('sp.id', '<', decodeCursor<{ id: number }>(query.cursor).id);
    const rows = (await q.orderBy('sp.id', 'desc').limit(query.limit + 1).execute()) as unknown as SprintRow[];
    const page = rows.slice(0, query.limit);
    const items = [];
    for (const s of page) items.push(await this.toDto(s, user));
    return { items, nextCursor: rows.length > query.limit ? encodeCursor({ id: page[page.length - 1].id }) : null };
  }

  // ---------- Create, edit, order, delete (SC-03, SC-06) ----------

  /** A-11: "{space} Sprint {n}", n one more than the highest number any sprint of the space already uses. */
  async nextName(db: Database, boardId: number, spaceKey: string): Promise<string> {
    const rows = await db.selectFrom('sprints as sp').innerJoin('boards as b', 'b.id', 'sp.board_id').innerJoin('spaces as s', 's.id', 'b.space_id').select('sp.name').where('s.key', '=', spaceKey).execute();
    const pattern = new RegExp(`^${spaceKey} Sprint (\\d+)$`);
    const highest = Math.max(0, ...rows.map((r) => Number(pattern.exec(r.name)?.[1] ?? 0)));
    return `${spaceKey} Sprint ${highest + 1}`;
  }

  async create(boardId: number, dto: CreateSprintDto, user: AuthUser): Promise<SprintDto> {
    const { board, context } = await this.boards.open(boardId, user);
    this.access.require(context, 'manage_sprints');
    this.access.requireWritable(context);
    if (board.type !== 'scrum') throw ApiError.conflict('NOT_A_SCRUM_BOARD', 'Only Scrum boards have sprints.');
    const id = await this.db.transaction().execute(async (trx) => {
      await trx.selectFrom('boards').select('id').where('id', '=', boardId).forUpdate().executeTakeFirstOrThrow();
      const name = dto.name ?? (await this.nextName(trx, boardId, context.space.key));
      const last = await trx.selectFrom('sprints').select(sql<number>`coalesce(max(position), 0)`.as('p')).where('board_id', '=', boardId).where('deleted_at', 'is', null).executeTakeFirstOrThrow();
      const row = await trx.insertInto('sprints').values({ board_id: boardId, name, position: last.p + 1, created_by: user.id }).returning('id').executeTakeFirstOrThrow();
      await this.audit.record({ actorId: user.id, action: 'sprint.create', entity: 'sprint', entityId: row.id, detail: { name, board: boardId } }, trx);
      return row.id;
    });
    return this.get(id, user);
  }

  /** Only the owner board changes a sprint (P-51). */
  private async editable(id: number, user: AuthUser, allowed: SprintRow['state'][]) {
    const { sprint, rights } = await this.open(id, user);
    if (!rights.canEdit) throw ApiError.forbidden(rights.canManage ? 'Only the board that owns this sprint can change it.' : undefined);
    if (!allowed.includes(sprint.state)) throw ApiError.conflict('SPRINT_STATE', sprint.state === 'closed' ? 'This sprint is completed.' : 'This is not allowed while the sprint is in this state.');
    return sprint;
  }

  async update(id: number, dto: UpdateSprintDto, user: AuthUser): Promise<SprintDto> {
    const sprint = await this.editable(id, user, ['future', 'active']);
    if (sprint.state === 'active' && dto.startDate !== undefined && dto.startDate !== sprint.start_date) {
      throw ApiError.validation([{ field: 'startDate', message: 'The start date of an active sprint cannot change.' }]);
    }
    const start = dto.startDate !== undefined ? dto.startDate : sprint.start_date;
    const end = dto.endDate !== undefined ? dto.endDate : sprint.end_date;
    if (start && end && end <= start) throw ApiError.validation([{ field: 'endDate', message: 'The end date must be after the start date.' }]);
    if (sprint.state === 'active' && !end) throw ApiError.validation([{ field: 'endDate', message: 'An active sprint needs an end date.' }]);
    const set: Record<string, unknown> = {};
    if (dto.name !== undefined) set.name = dto.name;
    if (dto.goal !== undefined) set.goal = dto.goal?.trim() ? dto.goal : null;
    if (dto.startDate !== undefined) set.start_date = dto.startDate;
    if (dto.endDate !== undefined) set.end_date = dto.endDate;
    if (Object.keys(set).length) {
      await this.db.updateTable('sprints').set(set).where('id', '=', id).execute();
      await this.audit.record({ actorId: user.id, action: 'sprint.update', entity: 'sprint', entityId: id, detail: { fields: Object.keys(set) } });
    }
    return this.get(id, user);
  }

  async place(id: number, placement: 'top' | 'bottom', user: AuthUser): Promise<SprintDto> {
    const sprint = await this.editable(id, user, ['future']);
    await this.db.transaction().execute(async (trx) => {
      const edge = await trx.selectFrom('sprints').select(placement === 'top' ? sql<number>`min(position)`.as('p') : sql<number>`max(position)`.as('p')).where('board_id', '=', sprint.board_id).where('state', '=', 'future').where('deleted_at', 'is', null).where('id', '!=', id).executeTakeFirstOrThrow();
      const position = edge.p === null ? 1 : placement === 'top' ? edge.p - 1 : edge.p + 1;
      await trx.updateTable('sprints').set({ position }).where('id', '=', id).execute();
    });
    return this.get(id, user);
  }

  /** The items go back to the backlog at the rank they have (SC-03). */
  async remove(id: number, user: AuthUser): Promise<void> {
    const sprint = await this.editable(id, user, ['future']);
    await this.db.transaction().execute(async (trx) => {
      const members = await trx.updateTable('sprint_items').set({ removed_at: new Date() }).where('sprint_id', '=', id).where('removed_at', 'is', null).returning('work_item_id').execute();
      for (const m of members) await recordHistory(trx, m.work_item_id, user.id, [{ field: 'sprint', old: sprint.name, new: null }]);
      await trx.updateTable('sprints').set({ deleted_at: new Date() }).where('id', '=', id).execute();
      await this.audit.record({ actorId: user.id, action: 'sprint.delete', entity: 'sprint', entityId: id, detail: { name: sprint.name, items: members.length } }, trx);
    });
  }

  // ---------- Sharing (SC-07) ----------

  async share(id: number, dto: ShareSprintDto, user: AuthUser): Promise<SprintDto> {
    const sprint = await this.editable(id, user, ['future', 'active']);
    const target = await this.db.selectFrom('boards').select(['id', 'type']).where('id', '=', dto.boardId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!target || target.id === sprint.board_id) throw ApiError.validation([{ field: 'boardId', message: 'Choose another Scrum board.' }]);
    if (target.type !== 'scrum') throw ApiError.validation([{ field: 'boardId', message: 'Sprints are shared with Scrum boards.' }]);
    await this.boards.open(dto.boardId, user);
    await this.db.insertInto('sprint_boards').values({ sprint_id: id, board_id: dto.boardId }).onConflict((oc) => oc.doNothing()).execute();
    await this.audit.record({ actorId: user.id, action: 'sprint.share', entity: 'sprint', entityId: id, detail: { board: dto.boardId } });
    return this.get(id, user);
  }

  async unshare(id: number, boardId: number, user: AuthUser): Promise<void> {
    await this.editable(id, user, ['future', 'active']);
    await this.db.deleteFrom('sprint_boards').where('sprint_id', '=', id).where('board_id', '=', boardId).execute();
    await this.audit.record({ actorId: user.id, action: 'sprint.unshare', entity: 'sprint', entityId: id, detail: { board: boardId } });
  }

  // ---------- Start (SC-08, SC-09, P-49) ----------

  async endDate(boardId: number, start: string, weeks: number, user: AuthUser): Promise<SprintEndDto> {
    await this.boards.open(boardId, user);
    const b = await this.db.selectFrom('boards').select(['working_days', 'non_working_dates']).where('id', '=', boardId).executeTakeFirstOrThrow();
    return { endDate: sprintEnd(start, weeks, b.working_days, (b.non_working_dates as unknown as string[]) ?? []) };
  }

  async start(id: number, dto: StartSprintDto, user: AuthUser): Promise<SprintDto> {
    const { sprint: seen, rights } = await this.open(id, user);
    if (!rights.canManage) throw ApiError.forbidden();
    if (dto.endDate <= dto.startDate) throw ApiError.validation([{ field: 'endDate', message: 'The end date must be after the start date.' }]);
    await this.db.transaction().execute(async (trx) => {
      // Serialise starts on a board family so two clicks cannot both pass the parallel check.
      await trx.selectFrom('boards').select('id').where('id', '=', seen.board_id).forUpdate().executeTakeFirstOrThrow();
      const sprint = await this.load(id, trx, true);
      if (sprint.state !== 'future') throw ApiError.conflict('SPRINT_STATE', sprint.state === 'active' ? 'This sprint has already started.' : 'This sprint is completed.');
      if (!(await this.parallelAllowed(trx))) {
        const boardIds = [sprint.board_id, ...rights.shared];
        const other = await trx
          .selectFrom('sprints as sp')
          .select('sp.id')
          .where('sp.state', '=', 'active')
          .where('sp.deleted_at', 'is', null)
          .where('sp.id', '!=', id)
          .where((eb) => eb.or([eb('sp.board_id', 'in', boardIds), eb('sp.id', 'in', eb.selectFrom('sprint_boards').select('sprint_id').where('board_id', 'in', boardIds))]))
          .executeTakeFirst();
        if (other) throw ApiError.conflict('SPRINT_ALREADY_ACTIVE', 'Another sprint is already active. Complete it before starting this one.');
      }
      await trx
        .updateTable('sprints')
        .set({ state: 'active', started_at: sql`now()`, start_date: dto.startDate, end_date: dto.endDate, name: dto.name ?? sprint.name, goal: dto.goal === undefined ? sprint.goal : dto.goal?.trim() ? dto.goal : null })
        .where('id', '=', id)
        .execute();
      await this.audit.record({ actorId: user.id, action: 'sprint.start', entity: 'sprint', entityId: id, detail: { start: dto.startDate, end: dto.endDate } }, trx);
    });
    return this.get(id, user);
  }

  // ---------- Complete (SC-15, SC-16, P-09, P-19) ----------

  /** The completing board: the owner unless a sharing board is named; the caller must hold Manage sprints there. */
  private async completingBoard(sprint: SprintRow, boardId: number | undefined, rights: Awaited<ReturnType<SprintsService['rights']>>, user: AuthUser) {
    const id = boardId ?? sprint.board_id;
    if (id !== sprint.board_id && !rights.shared.includes(id)) throw ApiError.validation([{ field: 'boardId', message: 'This sprint is not on that board.' }]);
    const { board, context } = await this.boards.open(id, user);
    this.access.require(context, 'manage_sprints');
    this.access.requireWritable(context);
    return { board, context };
  }

  private async analyse(db: Database, sprint: SprintRow, board: Awaited<ReturnType<BoardsService['open']>>['board'], spaceKey: string, user: AuthUser) {
    const columns = await this.boards.columnsOf(db, board.id);
    const last = columns[columns.length - 1];
    const lastIds = new Set(last?.status_ids ?? []);
    const parsed = this.boards.parse(board, spaceKey);
    const rows = await db
      .selectFrom('work_items as i')
      .innerJoin('work_types as t', 't.id', 'i.type_id')
      .innerJoin('statuses as s', 's.id', 'i.status_id')
      .leftJoin('work_items as par', 'par.id', 'i.parent_id')
      .select(['i.id', 'i.key', 'i.summary', 'i.parent_id', 'i.status_id', 't.id as type_id', 't.name as type_name', 't.icon as type_icon', 't.color as type_color', 't.level', 's.name as status_name', 's.category', 's.is_final', 'par.key as parent_key'])
      .where('i.deleted_at', 'is', null)
      .where('i.archived_at', 'is', null)
      .where(inSprint(sprint.id))
      .where(filterCondition(parsed, board.space_id, user.id))
      .orderBy('i.rank')
      .execute();
    const done = (r: { status_id: number }) => lastIds.has(r.status_id);
    const byId = new Map(rows.map((r) => [r.id, r]));
    const blocked = rows.filter((r) => r.level === -1 && !done(r) && r.parent_id !== null && byId.has(r.parent_id) && done(byId.get(r.parent_id)!));
    // Units that move: open level-0 items (rows of their own), with their sub-tasks.
    const units = rows.filter((r) => r.level === 0 && !done(r));
    const unitIds = new Set(units.map((u) => u.id));
    const subtasksWithOpenParent = rows.some((r) => r.level === -1 && r.parent_id !== null && unitIds.has(r.parent_id));
    const completed = rows.filter(done).length;
    const open = rows.length - completed;
    return { rows, last, units, blocked, completed, open, subtasksWithOpenParent };
  }

  private chip(r: { status_id: number; status_name: string; category: string; is_final: boolean }) {
    return { id: r.status_id, name: r.status_name, category: r.category as 'todo', isFinal: r.is_final };
  }

  async completePreview(id: number, boardId: number | undefined, user: AuthUser): Promise<CompletePreviewDto> {
    const { sprint, rights } = await this.open(id, user);
    if (sprint.state !== 'active') throw ApiError.conflict('SPRINT_STATE', 'Only an active sprint can be completed.');
    const { board, context } = await this.completingBoard(sprint, boardId, rights, user);
    const a = await this.analyse(this.db, sprint, board, context.space.key, user);
    const destinations = await this.destinations(board.id, id, user);
    return {
      lastColumnName: a.last?.name ?? '',
      completed: a.completed,
      open: a.open,
      subtasksMoveWithParent: a.subtasksWithOpenParent,
      blockedBy: a.blocked.slice(0, 50).map((r) => ({ key: r.key, summary: r.summary, status: this.chip(r), parentKey: r.parent_key! })),
      blockedCount: a.blocked.length,
      openItems: a.rows.filter((r) => !a.last?.status_ids.includes(r.status_id)).slice(0, 50).map((r) => ({ key: r.key, summary: r.summary, workType: { id: r.type_id, name: r.type_name, icon: r.type_icon, color: r.type_color, level: r.level }, status: this.chip(r) })),
      sharedWith: rights.shared.flatMap((sid) => (rights.refs.get(sid) && sid !== board.id ? [{ id: sid, name: rights.refs.get(sid)!.name, spaceKey: rights.refs.get(sid)!.spaceKey }] : [])),
      destinations,
    };
  }

  private async destinations(boardId: number, exceptSprintId: number, user: AuthUser): Promise<SprintDto[]> {
    const parallel = await this.parallelAllowed();
    const rows = (await this.db
      .selectFrom('sprints as sp')
      .select(COLS.map((c) => `sp.${c}`) as unknown as ['sp.id'])
      .where('sp.deleted_at', 'is', null)
      .where('sp.id', '!=', exceptSprintId)
      .where(visibleToBoard(boardId))
      .where((eb) => (parallel ? eb('sp.state', 'in', ['future', 'active']) : eb('sp.state', '=', 'future')))
      .orderBy(sql`sp.state = 'active'`)
      .orderBy('sp.position')
      .execute()) as unknown as SprintRow[];
    const out = [];
    for (const r of rows) out.push(await this.toDto(r, user));
    return out;
  }

  async complete(id: number, dto: CompleteSprintDto, user: AuthUser): Promise<CompleteResultDto> {
    const { sprint: seen, rights } = await this.open(id, user);
    if (seen.state !== 'active') throw ApiError.conflict('SPRINT_STATE', 'Only an active sprint can be completed.');
    const { board, context } = await this.completingBoard(seen, dto.boardId, rights, user);

    const result = await this.db.transaction().execute(async (trx) => {
      const sprint = await this.load(id, trx, true);
      if (sprint.state !== 'active') throw ApiError.conflict('SPRINT_STATE', 'Only an active sprint can be completed.');
      const a = await this.analyse(trx, sprint, board, context.space.key, user);
      if (a.blocked.length) {
        throw new ApiError(409, 'SPRINT_HAS_OPEN_SUBTASKS', `Can't complete ${sprint.name}. ${a.blocked.length} open sub-tasks have a parent that is already in ${a.last?.name}.`, [], {
          lastColumn: a.last?.name,
          subtasks: a.blocked.slice(0, 50).map((r) => ({ key: r.key, summary: r.summary, status: this.chip(r), parentKey: r.parent_key })),
          count: a.blocked.length,
        });
      }
      let destination: SprintRow | null = null;
      if (a.units.length > 0) {
        if (!dto.destination) throw ApiError.validation([{ field: 'destination', message: 'Choose where the open work items go.' }]);
        destination = await this.resolveDestination(trx, dto.destination, sprint, board.id, context.space.key, user.id);
      }
      const now = new Date();
      if (a.units.length) {
        const ids = a.units.map((u) => u.id);
        await trx.updateTable('sprint_items').set({ removed_at: now }).where('sprint_id', '=', id).where('work_item_id', 'in', ids).where('removed_at', 'is', null).execute();
        if (destination) {
          await trx.insertInto('sprint_items').values(ids.map((work_item_id) => ({ sprint_id: destination!.id, work_item_id }))).execute();
        }
        for (const u of a.units) await recordHistory(trx, u.id, user.id, [{ field: 'sprint', old: sprint.name, new: destination?.name ?? null }]);
      }
      await trx.updateTable('sprints').set({ state: 'closed', completed_at: now }).where('id', '=', id).execute();
      await this.audit.record({ actorId: user.id, action: 'sprint.complete', entity: 'sprint', entityId: id, detail: { completed: a.completed, open: a.open, destination: destination?.id ?? null, board: board.id } }, trx);
      return { completed: a.completed, moved: a.open, destinationId: destination?.id ?? null };
    });
    return { completed: result.completed, moved: result.moved, destination: result.destinationId ? await this.get(result.destinationId, user) : null };
  }

  private async resolveDestination(trx: Database, d: CompleteDestinationDto, from: SprintRow, boardId: number, spaceKey: string, actorId: number): Promise<SprintRow | null> {
    if (d.type === 'backlog') return null;
    if (d.type === 'new') {
      const name = await this.nextName(trx, boardId, spaceKey);
      const last = await trx.selectFrom('sprints').select(sql<number>`coalesce(max(position), 0)`.as('p')).where('board_id', '=', boardId).where('deleted_at', 'is', null).executeTakeFirstOrThrow();
      const row = await trx.insertInto('sprints').values({ board_id: boardId, name, position: last.p + 1, created_by: actorId }).returning(COLS).executeTakeFirstOrThrow();
      return row as SprintRow;
    }
    if (d.sprintId === undefined) throw ApiError.validation([{ field: 'destination.sprintId', message: 'Choose a sprint.' }]);
    const target = await trx.selectFrom('sprints as sp').select(COLS.map((c) => `sp.${c}`) as unknown as ['sp.id']).where('sp.id', '=', d.sprintId).where('sp.deleted_at', 'is', null).where(visibleToBoard(boardId)).executeTakeFirst();
    const row = target as unknown as SprintRow | undefined;
    if (!row || row.id === from.id || row.state === 'closed') throw ApiError.validation([{ field: 'destination.sprintId', message: 'Choose a future or active sprint of this board.' }]);
    if (row.state === 'active' && !(await this.parallelAllowed(trx))) throw ApiError.validation([{ field: 'destination.sprintId', message: 'Parallel sprints are off: choose a future sprint.' }]);
    return row;
  }

  // ---------- Moving items between sprints and the backlog (SC-05, P-50) ----------

  async moveItems(boardId: number, dto: MoveToSprintDto, user: AuthUser): Promise<{ moved: number }> {
    const { board, context } = await this.boards.open(boardId, user);
    this.access.require(context, 'manage_sprints');
    this.access.requireWritable(context);
    if (board.type !== 'scrum') throw ApiError.conflict('NOT_A_SCRUM_BOARD', 'Only Scrum boards have sprints.');
    const keys = [...new Set(dto.keys.map((k) => k.toUpperCase()))];
    return this.db.transaction().execute(async (trx) => {
      const target = dto.sprintId === null ? null : await trx.selectFrom('sprints as sp').select(COLS.map((c) => `sp.${c}`) as unknown as ['sp.id']).where('sp.id', '=', dto.sprintId).where('sp.deleted_at', 'is', null).where(visibleToBoard(boardId)).forUpdate().executeTakeFirst().then((r) => r as unknown as SprintRow | undefined);
      if (dto.sprintId !== null && !target) throw ApiError.validation([{ field: 'sprintId', message: 'Choose a sprint of this board.' }]);
      if (target && target.state === 'closed') throw ApiError.conflict('SPRINT_STATE', 'This sprint is completed.');
      const items = await trx
        .selectFrom('work_items as i')
        .innerJoin('work_types as t', 't.id', 'i.type_id')
        .select(['i.id', 'i.key', 'i.space_id', 'i.archived_at', 't.level'])
        .where('i.key', 'in', keys)
        .where('i.deleted_at', 'is', null)
        .execute();
      if (items.length !== keys.length || items.some((i) => i.space_id !== board.space_id)) {
        throw ApiError.validation([{ field: 'keys', message: 'Choose work items of this board\'s space.' }]);
      }
      const sub = items.find((i) => i.level === -1);
      if (sub) throw ApiError.conflict('MOVE_PARENT_INSTEAD', `${sub.key} is a sub-task. Move its parent; sub-tasks go with it.`);
      const epic = items.find((i) => i.level === 1);
      if (epic) throw ApiError.conflict('EPIC_NOT_PLANNABLE', `${epic.key} is an epic. Epics are not placed in sprints.`);
      const archived = items.find((i) => i.archived_at !== null);
      if (archived) throw ApiError.conflict('ITEM_ARCHIVED', `${archived.key} is archived. Restore it first.`);

      const ordered = keys.map((k) => items.find((i) => i.key === k)!);
      let moved = 0;
      for (const item of ordered) {
        const current = await trx
          .selectFrom('sprint_items as si')
          .innerJoin('sprints as sp', 'sp.id', 'si.sprint_id')
          .select(['si.id', 'sp.id as sprint_id', 'sp.name'])
          .where('si.work_item_id', '=', item.id)
          .where('si.removed_at', 'is', null)
          .where('sp.state', 'in', ['future', 'active'])
          .where('sp.deleted_at', 'is', null)
          .executeTakeFirst();
        if ((current?.sprint_id ?? null) === (target?.id ?? null)) continue;
        if (current) await trx.updateTable('sprint_items').set({ removed_at: new Date() }).where('id', '=', current.id).execute();
        if (target) await trx.insertInto('sprint_items').values({ sprint_id: target.id, work_item_id: item.id }).execute();
        await recordHistory(trx, item.id, user.id, [{ field: 'sprint', old: current?.name ?? null, new: target?.name ?? null }]);
        moved++;
      }
      if (dto.placement) await this.place_ranks(trx, board.space_id, ordered.map((i) => i.id), dto.placement);
      await this.audit.record({ actorId: user.id, action: 'sprint.items', entity: 'board', entityId: boardId, detail: { keys, sprint: target?.id ?? null, moved } }, trx);
      return { moved };
    });
  }

  /** Move to top, Move to bottom: ranks are space-wide, so the edge of the whole space is the edge of any list. */
  private async place_ranks(trx: Database, spaceId: number, ids: number[], placement: 'top' | 'bottom'): Promise<void> {
    await trx.selectFrom('spaces').select('id').where('id', '=', spaceId).forUpdate().executeTakeFirstOrThrow();
    const others = () => trx.selectFrom('work_items').select('rank').where('space_id', '=', spaceId).where('id', 'not in', ids);
    if (placement === 'bottom') {
      let prev = (await others().orderBy('rank', 'desc').limit(1).executeTakeFirst())?.rank ?? '';
      for (const id of ids) {
        prev = rankBetween(prev, '');
        await trx.updateTable('work_items').set({ rank: prev }).where('id', '=', id).execute();
      }
    } else {
      let next = (await others().orderBy('rank').limit(1).executeTakeFirst())?.rank ?? '';
      for (const id of [...ids].reverse()) {
        next = rankBetween('', next);
        await trx.updateTable('work_items').set({ rank: next }).where('id', '=', id).execute();
      }
    }
  }
}
