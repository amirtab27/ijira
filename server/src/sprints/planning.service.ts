import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { AuthUser } from '../auth/auth.types';
import { ApiError } from '../common/api-error';
import { decodeCursor, encodeCursor } from '../common/pagination';
import { BoardsService } from '../boards/boards.service';
import { BoardDisplayService } from '../boards/board-display.service';
import { BoardCardDto } from '../boards/boards.dto';
import { filterCondition } from '../boards/board-filter';
import { DATABASE, Database } from '../db/database.module';
import { SUMMARY_COLUMNS, toSummary } from '../users/users.service';
import { finishedInClosedSprint, inOpenSprint, inSprint, visibleToBoard } from './sprint-scope';
import { SprintsService } from './sprints.service';
import { BacklogSectionDto, PlanningDto, PlanningRowDto, SprintSectionDto, SprintTotalsDto } from './sprints.dto';

type SprintRow = Parameters<SprintsService['toDto']>[0];

/** The Scrum backlog tab: sprint sections and the backlog (SC-01 to SC-05). */
@Injectable()
export class PlanningService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly boards: BoardsService,
    private readonly sprints: SprintsService,
    private readonly display: BoardDisplayService,
  ) {}

  private async scrum(boardId: number, user: AuthUser) {
    const opened = await this.boards.open(boardId, user);
    if (opened.board.type !== 'scrum') throw ApiError.conflict('NOT_A_SCRUM_BOARD', 'Only Scrum boards have this backlog. Kanban boards use the Kanban backlog.');
    return opened;
  }

  /** Rows are level-0 items; their sub-tasks ride along (A-06). */
  private async toRows(boardId: number, cards: BoardCardDto[], user: AuthUser): Promise<PlanningRowDto[]> {
    if (cards.length === 0) return [];
    const board = await this.boards.open(boardId, user);
    const parsed = this.boards.parse(board.board, board.spaceKey);
    const subRows = await this.boards
      .cardSelect(this.db, board.board, parsed, user)
      .where('i.parent_id', 'in', cards.map((c) => c.id))
      .where('t.level', '=', -1)
      .select(this.boards.cardColumns())
      .orderBy('i.rank')
      .orderBy('i.id')
      .execute();
    const subs = await this.boards.toCards(subRows as never);
    const byParent = new Map<string, BoardCardDto[]>();
    for (const s of subs) byParent.set(s.parentKey!, [...(byParent.get(s.parentKey!) ?? []), s]);
    const rows = cards.map((c) => ({ ...c, subtaskCount: (byParent.get(c.key) ?? []).length, subtasks: byParent.get(c.key) ?? [] }));
    await this.display.annotate(boardId, board.board.space_id, [...rows, ...subs], user);
    return rows;
  }

  async view(boardId: number, user: AuthUser, limit = 50): Promise<PlanningDto> {
    const { board, context, spaceKey } = await this.scrum(boardId, user);
    const parsed = this.boards.parse(board, spaceKey);
    const boardRow = await this.db.selectFrom('boards').select(['estimation_statistic', 'estimation_field_id']).where('id', '=', boardId).executeTakeFirstOrThrow();
    const stat = boardRow.estimation_statistic;
    const estimateField = boardRow.estimation_field_id;

    const sprintRows = (await this.db
      .selectFrom('sprints as sp')
      .select(['sp.id', 'sp.board_id', 'sp.name', 'sp.goal', 'sp.start_date', 'sp.end_date', 'sp.state', 'sp.completed_at', 'sp.position'])
      .where('sp.deleted_at', 'is', null)
      .where('sp.state', 'in', ['future', 'active'])
      .where(visibleToBoard(boardId))
      .orderBy(sql`sp.state = 'future'`)
      .orderBy(sql`CASE WHEN sp.state = 'active' THEN sp.start_date END`)
      .orderBy('sp.position')
      .orderBy('sp.id')
      .execute()) as unknown as SprintRow[];

    const sections: SprintSectionDto[] = [];
    for (const sprint of sprintRows) {
      const dto = await this.sprints.toDto(sprint, user);
      const effective = () => this.boards.cardSelect(this.db, board, parsed, user).where(inSprint(sprint.id));
      const agg = await effective()
        .select([
          's.category',
          sql<number>`count(*)::int`.as('n'),
          sql<number>`coalesce(sum(i.original_estimate_min), 0)::float8`.as('minutes'),
          sql<number>`coalesce(sum(i.story_points), 0)::float8`.as('points'),
          // SC-20: a numeric custom field as the estimate.
          sql<number>`coalesce(sum((SELECT (cv.value #>> '{}')::numeric FROM custom_field_values cv WHERE cv.work_item_id = i.id AND cv.field_id = ${estimateField ?? 0}::int AND jsonb_typeof(cv.value) = 'number')), 0)::float8`.as('custom'),
        ])
        .groupBy('s.category')
        .execute();
      const total = (cat: string) => {
        const r = agg.find((a) => a.category === cat);
        const estimate = !r ? 0 : stat === 'original_estimate' ? r.minutes : stat === 'story_points' ? r.points : stat === 'custom_field' ? r.custom : r.n;
        return { count: r?.n ?? 0, estimate };
      };
      const totals: SprintTotalsDto = { todo: total('todo'), in_progress: total('in_progress'), done: total('done') };
      const assigneeIds = (await effective().select('i.assignee_id').where('i.assignee_id', 'is not', null).groupBy('i.assignee_id').limit(20).execute()).map((r) => r.assignee_id!);
      const assignees = assigneeIds.length ? (await this.db.selectFrom('users').select(SUMMARY_COLUMNS).where('id', 'in', assigneeIds).orderBy('name').execute()).map(toSummary) : [];
      const rowCards = await this.boards.toCards(
        (await effective().where('t.level', '=', 0).where(sql<boolean>`EXISTS (SELECT 1 FROM sprint_items si WHERE si.sprint_id = ${sprint.id}::int AND si.work_item_id = i.id AND si.removed_at IS NULL)`).select(this.boards.cardColumns()).orderBy('i.rank').orderBy('i.id').execute()) as never,
      );
      sections.push({ ...dto, totals, assignees, fromOtherBoard: sprint.board_id !== boardId, rows: await this.toRows(boardId, rowCards, user) });
    }
    return {
      boardId,
      estimationStatistic: stat as PlanningDto['estimationStatistic'],
      parallelSprints: await this.sprints.parallelAllowed(),
      canManage: context.permissions.has('manage_sprints') && !context.space.archived,
      canManageSprints: context.permissions.has('manage_sprints') && !context.space.archived,
      canEdit: context.permissions.has('edit_items') && !context.space.archived,
      display: await this.display.display(boardId, 'backlog'),
      sprints: sections,
      backlog: await this.backlog(boardId, undefined, limit, user),
    };
  }

  async backlog(boardId: number, cursor: string | undefined, limit: number, user: AuthUser): Promise<BacklogSectionDto> {
    const { board, spaceKey } = await this.scrum(boardId, user);
    const parsed = this.boards.parse(board, spaceKey);
    const columns = await this.boards.columnsOf(this.db, boardId);
    const lastIds = columns[columns.length - 1]?.status_ids ?? [];
    const base = () =>
      this.boards
        .cardSelect(this.db, board, parsed, user)
        .where('t.level', '=', 0)
        .where(sql<boolean>`NOT ${inOpenSprint()}`)
        .where(sql<boolean>`NOT ${finishedInClosedSprint(lastIds)}`);
    const count = Number((await base().select(sql<number>`count(*)`.as('n')).executeTakeFirstOrThrow()).n);
    let q = base();
    if (cursor) {
      const { rank, id } = decodeCursor<{ rank: string; id: number }>(cursor);
      q = q.where(sql<boolean>`(i.rank, i.id) > (${rank}::text COLLATE "C", ${id}::int)`);
    }
    const rows = await q.select(this.boards.cardColumns()).orderBy('i.rank').orderBy('i.id').limit(limit + 1).execute();
    const page = rows.slice(0, limit);
    const cards = await this.boards.toCards(page as never);
    const last = page[page.length - 1];
    return { rows: await this.toRows(boardId, cards, user), count, nextCursor: rows.length > limit && last ? encodeCursor({ rank: last.rank, id: last.id }) : null };
  }
}
