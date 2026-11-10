import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { ApiError, FieldError } from '../common/api-error';
import { DATABASE, Database } from '../db/database.module';
import { SUMMARY_COLUMNS, toSummary } from '../users/users.service';
import { inActiveSprintOf } from '../sprints/sprint-scope';
import { filterCondition, parseBoardFilter } from './board-filter';
import { readSettings } from './board-display.service';
import {
  BoardSettingsDto,
  FilterImpactDto,
  SaveCardColorsDto,
  SaveCardLayoutDto,
  SaveEstimationDto,
  SaveQuickFiltersDto,
  SaveSwimlanesDto,
  SaveWorkingDaysDto,
  SetBoardAdminsDto,
} from './board-settings.dto';
import { IqlService } from '../iql/iql.service';
import { BoardsService } from './boards.service';

/** SC-18 to SC-21. Each section saves by itself. */
@Injectable()
export class BoardConfigService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly boards: BoardsService,
    private readonly audit: AuditService,
    private readonly iql: IqlService,
  ) {}

  /** Checks every query of a list and reports the first mistake against the row that holds it. */
  private async checkQueries(user: AuthUser, rows: { query: string }[], field: string): Promise<void> {
    const errors: FieldError[] = [];
    for (const [i, r] of rows.entries()) {
      const result = await this.iql.validate(r.query, user);
      if (!result.valid) errors.push({ field: `${field}.${i}.query`, message: result.errors[0].text });
    }
    if (errors.length) throw new ApiError(400, 'INVALID_FILTER', errors[0].message, errors);
  }

  private uniqueNames(rows: { name: string }[], field: string): void {
    const seen = new Set<string>();
    rows.forEach((r, i) => {
      const k = r.name.toLowerCase();
      if (seen.has(k)) throw ApiError.validation([{ field: `${field}.${i}.name`, message: 'This name is already used on the board.' }]);
      seen.add(k);
    });
  }

  async get(id: number, user: AuthUser): Promise<BoardSettingsDto> {
    const { board } = await this.boards.manage(id, user);
    const row = await this.db.selectFrom('boards').select(['swimlane_config', 'quick_filters', 'card_colors', 'card_layout', 'estimation_statistic', 'estimation_field_id', 'time_tracking', 'working_days', 'non_working_dates', 'non_working_names']).where('id', '=', id).executeTakeFirstOrThrow();
    const s = readSettings(row);
    const admins = await this.db.selectFrom('board_admins as ba').innerJoin('users as u', 'u.id', 'ba.user_id').select(SUMMARY_COLUMNS.map((c) => `u.${c}`) as unknown as ['u.id']).where('ba.board_id', '=', id).orderBy('u.name').execute();
    const names = (row.non_working_names ?? {}) as Record<string, string>;
    return {
      boardId: board.id,
      admins: admins.map((a) => toSummary(a as never)),
      swimlanes: s.swimlanes,
      quickFilters: s.quickFilters,
      cardColors: s.cardColors,
      cardLayout: s.cardLayout,
      estimation: { statistic: row.estimation_statistic as 'original_estimate', customFieldId: row.estimation_field_id, timeTracking: row.time_tracking },
      workingDays: {
        days: [...row.working_days].sort((a, b) => a - b),
        nonWorkingDates: ((row.non_working_dates as unknown as string[]) ?? []).slice().sort().map((date) => ({ date, name: names[date] ?? null })),
      },
    };
  }

  private async save(id: number, user: AuthUser, set: Record<string, unknown>, section: string, check?: (spaceKey: string, type: 'kanban' | 'scrum') => void | Promise<void>): Promise<BoardSettingsDto> {
    const { board, context } = await this.boards.manage(id, user);
    await check?.(context.space.key, board.type);
    await this.db.transaction().execute(async (trx) => {
      await trx.updateTable('boards').set(set).where('id', '=', id).execute();
      await this.audit.record({ actorId: user.id, action: 'board.settings', entity: 'board', entityId: id, detail: { section } }, trx);
    });
    return this.get(id, user);
  }

  setAdmins(id: number, dto: SetBoardAdminsDto, user: AuthUser): Promise<BoardSettingsDto> {
    return this.boards.manage(id, user).then(async ({ board }) => {
      const wanted = [...new Set(dto.userIds)];
      const keep = await this.db.selectFrom('board_admins').select('user_id').where('board_id', '=', id).execute();
      const kept = new Set(keep.map((k) => k.user_id));
      // Anyone already an administrator may stay, even if deactivated; new ones must be active and see the space.
      const added = wanted.filter((u) => !kept.has(u));
      if (added.length) {
        const ok = await this.db
          .selectFrom('users as u')
          .select('u.id')
          .where('u.id', 'in', added)
          .where('u.active', '=', true)
          .where('u.deleted_at', 'is', null)
          .where((eb) =>
            eb.or([
              eb('u.site_role', '=', 'admin'),
              eb('u.id', 'in', eb.selectFrom('space_members as m').innerJoin('space_permissions as p', (j) => j.onRef('p.space_id', '=', 'm.space_id').onRef('p.role_id', '=', 'm.role_id')).select('m.user_id').where('m.space_id', '=', board.space_id).where('p.permission', '=', 'browse_space')),
            ]),
          )
          .execute();
        if (ok.length !== added.length) throw ApiError.validation([{ field: 'userIds', message: 'Choose active people who can see this space.' }]);
      }
      await this.db.transaction().execute(async (trx) => {
        await trx.deleteFrom('board_admins').where('board_id', '=', id).execute();
        if (wanted.length) await trx.insertInto('board_admins').values(wanted.map((user_id) => ({ board_id: id, user_id }))).execute();
        await this.audit.record({ actorId: user.id, action: 'board.admins', entity: 'board', entityId: id, detail: { userIds: wanted } }, trx);
      });
      return this.get(id, user);
    });
  }

  saveSwimlanes(id: number, dto: SaveSwimlanesDto, user: AuthUser) {
    const queries = dto.queries ?? [];
    return this.save(id, user, { swimlane_config: JSON.stringify({ base: dto.base, queries }) }, 'swimlanes', async (key, type) => {
      if (type !== 'scrum') throw ApiError.validation([{ field: 'base', message: 'Kanban boards group from the toolbar only.' }]);
      if (dto.base === 'queries' && queries.length === 0) throw ApiError.validation([{ field: 'queries', message: 'Add at least one swimlane query.' }]);
      this.uniqueNames(queries, 'queries');
      await this.checkQueries(user, queries, 'queries');
    });
  }

  saveQuickFilters(id: number, dto: SaveQuickFiltersDto, user: AuthUser) {
    return this.save(id, user, { quick_filters: JSON.stringify(dto.filters) }, 'quick_filters', async () => {
      this.uniqueNames(dto.filters, 'filters');
      await this.checkQueries(user, dto.filters, 'filters');
    });
  }

  saveCardColors(id: number, dto: SaveCardColorsDto, user: AuthUser) {
    const rules = dto.rules ?? [];
    return this.save(id, user, { card_colors: JSON.stringify({ by: dto.by, rules }) }, 'card_colors', async () => {
      if (dto.by === 'queries' && rules.length === 0) throw ApiError.validation([{ field: 'rules', message: 'Add at least one colour rule.' }]);
      await this.checkQueries(user, rules, 'rules');
    });
  }

  async saveCardLayout(id: number, dto: SaveCardLayoutDto, user: AuthUser) {
    const current = readSettings(await this.boards.manage(id, user).then(() => this.db.selectFrom('boards').select(['swimlane_config', 'quick_filters', 'card_colors', 'card_layout']).where('id', '=', id).executeTakeFirstOrThrow())).cardLayout;
    const next = { backlog: dto.backlog ?? current.backlog, activeSprints: dto.activeSprints ?? current.activeSprints, board: dto.board ?? current.board };
    const customIds = Object.values(next).flat().flatMap((f) => (f.startsWith('cf:') ? [Number(f.slice(3))] : []));
    if (customIds.length) {
      const known = await this.db.selectFrom('custom_fields').select('id').where('id', 'in', customIds).where('deleted_at', 'is', null).execute();
      if (known.length !== new Set(customIds).size) throw ApiError.validation([{ field: 'board', message: 'Choose custom fields that exist.' }]);
    }
    for (const [tab, fields] of Object.entries(next)) {
      if (new Set(fields).size !== fields.length) throw ApiError.validation([{ field: tab, message: 'Each field can be added once.' }]);
    }
    return this.save(id, user, { card_layout: JSON.stringify(next) }, 'card_layout');
  }

  async saveEstimation(id: number, dto: SaveEstimationDto, user: AuthUser) {
    return this.save(
      id,
      user,
      { estimation_statistic: dto.statistic, estimation_field_id: dto.statistic === 'custom_field' ? (dto.customFieldId ?? null) : null, time_tracking: dto.timeTracking },
      'estimation',
      async (_key, type) => {
        if (type !== 'scrum') throw ApiError.validation([{ field: 'statistic', message: 'Kanban boards have no estimation settings.' }]);
        if (dto.statistic === 'custom_field') {
          const field = dto.customFieldId == null ? undefined : await this.db.selectFrom('custom_fields').select('id').where('id', '=', dto.customFieldId).where('type', '=', 'number').where('deleted_at', 'is', null).executeTakeFirst();
          if (!field) throw ApiError.validation([{ field: 'customFieldId', message: 'Choose a numeric custom field.' }]);
        }
      },
    );
  }

  saveWorkingDays(id: number, dto: SaveWorkingDaysDto, user: AuthUser) {
    const days = [...new Set(dto.days)].sort((a, b) => a - b);
    const dates = new Map(dto.nonWorkingDates.map((d) => [d.date, d.name?.trim() || null]));
    const invalid = [...dates.keys()].find((d) => Number.isNaN(Date.parse(`${d}T00:00:00Z`)) || new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) !== d);
    return this.save(id, user, { working_days: days, non_working_dates: [...dates.keys()].sort(), non_working_names: JSON.stringify(Object.fromEntries([...dates].filter(([, n]) => n))) }, 'working_days', (_k, type) => {
      if (type !== 'scrum') throw ApiError.validation([{ field: 'days', message: 'Working days are a Scrum board setting.' }]);
      if (invalid) throw ApiError.validation([{ field: 'nonWorkingDates', message: `${invalid} is not a date.` }]);
    });
  }

  /** "{n} work items in the active sprint no longer match this filter and will leave the board." (board settings 7.1) */
  async filterImpact(id: number, filterQuery: string | null, user: AuthUser): Promise<FilterImpactDto> {
    const { board, context } = await this.boards.manage(id, user);
    const next = filterQuery?.trim() ? filterQuery.trim() : `space = ${context.space.key} ORDER BY Rank ASC`;
    await this.iql.assertValid(next, user, 'filterQuery');
    const parsedNext = parseBoardFilter(next, context.space.key);
    const parsedOld = this.boards.parse(board, context.space.key);
    const row = await this.db
      .selectFrom('work_items as i')
      .select(sql<number>`count(*)::int`.as('n'))
      .where('i.deleted_at', 'is', null)
      .where('i.archived_at', 'is', null)
      .where(filterCondition(parsedOld, board.space_id, user.id))
      .where(sql<boolean>`NOT ${filterCondition(parsedNext, board.space_id, user.id)}`)
      .where(inActiveSprintOf(id))
      .executeTakeFirstOrThrow();
    return { leavingActiveSprints: row.n };
  }
}
