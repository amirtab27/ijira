import { Inject, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { CustomFieldsService } from '../custom-fields/custom-fields.service';
import { DATABASE, Database } from '../db/database.module';
import { parseIql } from '../iql';
import { filterCondition } from './board-filter';
import { BoardCardDto } from './boards.dto';
import { BoardDisplayDto, CardColorSettingsDto, CardLayoutDto, ColorRuleDto, QuickFilterDto, SwimlaneQueryDto } from './board-settings.dto';

export type StoredSettings = {
  swimlanes: { base: BoardDisplayDto['swimlaneBase']; queries: SwimlaneQueryDto[] };
  quickFilters: QuickFilterDto[];
  cardColors: CardColorSettingsDto;
  cardLayout: CardLayoutDto;
};

const EMPTY_LAYOUT: CardLayoutDto = { backlog: [], activeSprints: [], board: [] };

/** Reads the jsonb settings columns with their defaults, whatever shape an older row has. */
export function readSettings(row: { swimlane_config: unknown; quick_filters: unknown; card_colors: unknown; card_layout: unknown }): StoredSettings {
  const swim = (row.swimlane_config ?? {}) as Partial<StoredSettings['swimlanes']>;
  const colors = (row.card_colors ?? {}) as Partial<CardColorSettingsDto>;
  const layout = Array.isArray(row.card_layout) ? {} : ((row.card_layout ?? {}) as Partial<CardLayoutDto>);
  return {
    swimlanes: { base: swim.base ?? 'none', queries: swim.queries ?? [] },
    quickFilters: Array.isArray(row.quick_filters) ? (row.quick_filters as QuickFilterDto[]) : [],
    cardColors: { by: colors.by ?? 'none', rules: colors.rules ?? [] },
    cardLayout: { ...EMPTY_LAYOUT, ...layout },
  };
}

/** SC-19: lanes, colours and quick filters that are queries are evaluated here, so the client never reads the query language. */
@Injectable()
export class BoardDisplayService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly custom: CustomFieldsService,
  ) {}

  async load(boardId: number) {
    return this.db.selectFrom('boards').select(['swimlane_config', 'quick_filters', 'card_colors', 'card_layout', 'estimation_statistic', 'time_tracking']).where('id', '=', boardId).executeTakeFirstOrThrow();
  }

  async display(boardId: number, page: 'backlog' | 'activeSprints' | 'board'): Promise<BoardDisplayDto> {
    const row = await this.load(boardId);
    const s = readSettings(row);
    const estimateId = (await this.db.selectFrom('boards').select('estimation_field_id').where('id', '=', boardId).executeTakeFirstOrThrow()).estimation_field_id;
    const ids = [...s.cardLayout[page].flatMap((f) => (/^cf:\d+$/.test(f) ? [Number(f.slice(3))] : [])), ...(estimateId ? [estimateId] : [])];
    const defs = ids.length ? await this.db.selectFrom('custom_fields').select(['id', 'name', 'type']).where('id', 'in', ids).where('deleted_at', 'is', null).execute() : [];
    const info = (id: number) => defs.find((d) => d.id === id);
    return {
      cardFieldInfo: s.cardLayout[page].flatMap((f) => (/^cf:\d+$/.test(f) && info(Number(f.slice(3))) ? [info(Number(f.slice(3)))!] : [])),
      estimateField: estimateId && info(estimateId) ? info(estimateId)! : null,
      swimlaneBase: s.swimlanes.base,
      swimlaneNames: s.swimlanes.queries.map((q) => q.name),
      colorBy: s.cardColors.by,
      colorRules: s.cardColors.rules.map((r) => r.color),
      quickFilters: s.quickFilters,
      cardFields: s.cardLayout[page],
      estimationStatistic: row.estimation_statistic as BoardDisplayDto['estimationStatistic'],
      timeTracking: row.time_tracking,
    };
  }

  /** Marks each card (and sub-task) with the first matching lane and colour rule, and every quick filter it matches. */
  async annotate(boardId: number, spaceId: number, cards: BoardCardDto[], user: AuthUser): Promise<void> {
    if (cards.length === 0) return;
    const s = readSettings(await this.load(boardId));
    const ids = cards.map((c) => c.id);
    const matching = async (query: string): Promise<Set<number>> => {
      const rows = await this.db.selectFrom('work_items as i').select('i.id').where('i.id', 'in', ids).where(filterCondition(parseIql(query), spaceId, user.id)).execute();
      return new Set(rows.map((r) => r.id));
    };
    const lanes = s.swimlanes.base === 'queries' ? await Promise.all(s.swimlanes.queries.map((q) => matching(q.query))) : [];
    const colors = s.cardColors.by === 'queries' ? await Promise.all(s.cardColors.rules.map((r: ColorRuleDto) => matching(r.query))) : [];
    const quick = await Promise.all(s.quickFilters.map((q) => matching(q.query)));
    // Custom fields in the card layout, and the custom estimate field, as text (SC-19, SC-20).
    const wanted = [...new Set([...s.cardLayout.backlog, ...s.cardLayout.activeSprints, ...s.cardLayout.board].flatMap((f) => (/^cf:\d+$/.test(f) ? [Number(f.slice(3))] : [])))];
    const settings = await this.load(boardId);
    const estimateId = (await this.db.selectFrom('boards').select('estimation_field_id').where('id', '=', boardId).executeTakeFirstOrThrow()).estimation_field_id;
    void settings;
    const cells = await this.custom.cells(this.db, ids, [...wanted, ...(estimateId ? [estimateId] : [])]);
    for (const c of cards) {
      const mine = cells.get(c.id) ?? {};
      c.custom = Object.fromEntries(Object.entries(mine).filter(([id]) => wanted.includes(Number(id))).map(([id, v]) => [id, v.display]));
      if (estimateId && mine[String(estimateId)]) c.custom.estimate = mine[String(estimateId)].display;
      const lane = lanes.findIndex((set) => set.has(c.id));
      c.swimlane = lane >= 0 ? lane : null;
      const color = colors.findIndex((set) => set.has(c.id));
      c.colorRule = color >= 0 ? color : null;
      c.quickFilters = quick.flatMap((set, i) => (set.has(c.id) ? [i] : []));
    }
  }
}
