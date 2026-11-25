import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { AuthUser } from '../auth/auth.types';
import { ApiError } from '../common/api-error';
import { DATABASE, Database } from '../db/database.module';
import { visibleToBoard } from '../sprints/sprint-scope';
import { Fact, idealRemaining, inSpans, inSpansInclusive, isDoneAt, round, snapshot, Span, stepsOf, valueAt } from './replay';
import { ItemLite, ReportContext, ReportDataService } from './report-data.service';
import type {
  CompletedSprintListDto, ReportItemDto, ReportSprintDto, ScopeForecastDto, ScopePointDto, ScopeSeriesDto, ScopeSprintDto, SprintPointDto, SprintReportDto, SprintSeriesDto, SprintTotalDto, VelocityDto, VersionItemDto, VersionReportDto,
} from './reports.dto';
import { addDays, eachDay, endOfLocalDay, isoWeekday, localDate, startOfLocalDay } from './time';

type SprintRow = { id: number; name: string; goal: string | null; state: string; start_date: string | null; end_date: string | null; started_at: Date | null; completed_at: Date | null };

type SprintCtx = { ctx: ReportContext; sprint: SprintRow; startedAt: number; endAt: number; facts: Fact[] };

const KEY_CAP = 500;

/** RP-02: the Scrum reports. Every figure is a replay of sprint membership, status and estimate history (BE-16). */
@Injectable()
export class ScrumReportsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly data: ReportDataService,
  ) {}

  private requireScrum(ctx: ReportContext) {
    if (ctx.boardType !== 'scrum') throw ApiError.conflict('NOT_A_SCRUM_BOARD', 'Scrum reports are on Scrum boards. Kanban boards have the general reports.');
  }

  private toSprintDto(s: SprintRow): ReportSprintDto {
    return { id: s.id, name: s.name, goal: s.goal, state: s.state, startDate: s.start_date, endDate: s.end_date, startedAt: s.started_at?.toISOString() ?? null, completedAt: s.completed_at?.toISOString() ?? null };
  }

  private async sprintRow(ctx: ReportContext, sprintId: number): Promise<SprintRow> {
    const row = await this.db
      .selectFrom('sprints as sp')
      .select(['sp.id', 'sp.name', 'sp.goal', 'sp.state', 'sp.start_date', 'sp.end_date', 'sp.started_at', 'sp.completed_at'])
      .where('sp.id', '=', sprintId)
      .where('sp.deleted_at', 'is', null)
      .where(visibleToBoard(ctx.boardId))
      .executeTakeFirst();
    if (!row) throw ApiError.notFound();
    return row as unknown as SprintRow;
  }

  /** The sprint and everything that was ever in it, replayed. */
  private async load(ctx: ReportContext, sprint: SprintRow): Promise<SprintCtx> {
    if (sprint.state === 'future') throw ApiError.conflict('SPRINT_NOT_STARTED', 'This sprint has not started, so it has no report yet.');
    const startedAt = (sprint.started_at ?? new Date(`${sprint.start_date}T00:00:00Z`)).getTime();
    if (!sprint.started_at) ctx.warnings.push('This sprint started before start moments were recorded; its start date is used as the start.');
    const endAt = sprint.state === 'closed' && sprint.completed_at ? sprint.completed_at.getTime() : Date.now();

    const rows = await this.db.selectFrom('sprint_items').select(['work_item_id', 'added_at', 'removed_at']).where('sprint_id', '=', sprint.id).execute();
    const spans = new Map<number, Span[]>();
    for (const r of rows) spans.set(r.work_item_id, [...(spans.get(r.work_item_id) ?? []), { from: r.added_at.getTime(), to: r.removed_at ? r.removed_at.getTime() : Infinity }]);
    // A-06: sub-tasks are in the sprint while their parent is, from the day they exist.
    const subs = await this.data.subtasksOf([...spans.keys()]);
    for (const s of subs) {
      const parent = spans.get(s.parent_id) ?? [];
      const mine = parent.map((p) => ({ from: Math.max(p.from, s.created_at.getTime()), to: p.to })).filter((p) => p.to > p.from);
      if (mine.length) spans.set(s.id, mine);
    }
    const items = await this.data.visible(ctx, [...spans.keys()]);
    const facts = await this.data.facts(ctx, items, spans);
    return { ctx, sprint, startedAt, endAt, facts };
  }

  private working(ctx: ReportContext) {
    return (d: string) => ctx.workingDays.includes(isoWeekday(d)) && !ctx.nonWorking.has(d);
  }

  private async series(sc: SprintCtx, withIdeal: boolean): Promise<SprintSeriesDto> {
    const { ctx, sprint, facts, startedAt, endAt } = sc;
    const startDay = localDate(startedAt, ctx.tz);
    const planned = sprint.end_date && sprint.end_date >= startDay ? sprint.end_date : startDay;
    const lastDay = sprint.state === 'closed' ? [planned, localDate(endAt, ctx.tz)].sort().pop()! : planned >= localDate(endAt, ctx.tz) ? planned : localDate(endAt, ctx.tz);
    const days = eachDay(startDay, lastDay);
    const atStart = snapshot(facts, startedAt, ctx.finalIds);
    const ideal = idealRemaining(days, this.working(ctx), atStart.scope);
    const points: SprintPointDto[] = [];
    let prev = atStart;
    let prevT = startedAt;
    for (const d of days) {
      const dayStart = startOfLocalDay(d, ctx.tz);
      const base = { date: d, working: this.working(ctx)(d), ideal: withIdeal ? ideal.get(d)! : null };
      if (dayStart > endAt) {
        points.push({ ...base, actual: false, scope: null, completed: null, remaining: null, addedEstimate: 0, removedEstimate: 0, remainingKeys: [], completedKeys: [], addedKeys: [], removedKeys: [] });
        continue;
      }
      const T = Math.min(endOfLocalDay(d, ctx.tz), endAt);
      const now = snapshot(facts, T, ctx.finalIds);
      const nowSet = new Set(now.memberKeys);
      const prevSet = new Set(prev.memberKeys);
      const added = now.members.filter((m) => !prevSet.has(m.key));
      const removed = prev.members.filter((m) => !nowSet.has(m.key));
      const stayed = now.members.filter((m) => prevSet.has(m.key));
      // Re-estimating work that stays counts by its difference, so start + added - removed - done = remaining (P-75).
      const delta = stayed.map((f) => valueAt(f.estimate, T) - valueAt(f.estimate, prevT));
      points.push({
        ...base,
        actual: true,
        scope: round(now.scope),
        completed: round(now.done),
        remaining: round(now.scope - now.done),
        addedEstimate: round(added.reduce((n, f) => n + valueAt(f.estimate, T), 0) + delta.filter((d) => d > 0).reduce((n, d) => n + d, 0)),
        removedEstimate: round(removed.reduce((n, f) => n + valueAt(f.estimate, prevT), 0) - delta.filter((d) => d < 0).reduce((n, d) => n + d, 0)),
        remainingKeys: now.remainingKeys,
        completedKeys: now.doneKeys,
        addedKeys: added.map((f) => f.key),
        removedKeys: removed.map((f) => f.key),
      });
      prev = now;
      prevT = T;
    }
    const last = snapshot(facts, endAt, ctx.finalIds, true);
    const none = ctx.statistic === 'issue_count' ? [] : last.members.filter((f) => valueAt(f.estimate, endAt) === 0).map((f) => f.key);
    return { meta: this.data.meta(ctx), sprint: this.toSprintDto(sprint), committed: round(atStart.scope), committedKeys: atStart.memberKeys, unestimated: { count: none.length, keys: none }, points };
  }

  async burndown(boardId: number, sprintId: number, user: AuthUser): Promise<SprintSeriesDto> {
    const ctx = await this.data.context(boardId, user);
    this.requireScrum(ctx);
    return this.series(await this.load(ctx, await this.sprintRow(ctx, sprintId)), true);
  }

  async burnup(boardId: number, sprintId: number, user: AuthUser): Promise<SprintSeriesDto> {
    const ctx = await this.data.context(boardId, user);
    this.requireScrum(ctx);
    return this.series(await this.load(ctx, await this.sprintRow(ctx, sprintId)), false);
  }

  private itemDto(f: Fact, sc: SprintCtx, committed: Set<number>, addedAfter: Set<number>): ReportItemDto {
    const status = valueAt(f.status, sc.endAt);
    return {
      key: f.key,
      summary: f.summary,
      statusName: (status !== null ? sc.ctx.statuses.get(status)?.name : null) ?? 'Unknown',
      done: isDoneAt(f, sc.endAt, sc.ctx.finalIds),
      estimateAtStart: committed.has(f.id) ? valueAt(f.estimate, sc.startedAt) : null,
      estimateAtEnd: valueAt(f.estimate, sc.endAt),
      addedAfterStart: addedAfter.has(f.id),
    };
  }

  private total(facts: Fact[], at: number): SprintTotalDto {
    return { count: facts.length, estimate: round(facts.reduce((n, f) => n + valueAt(f.estimate, at), 0)) };
  }

  private report(sc: SprintCtx): SprintReportDto {
    const { ctx, facts, startedAt, endAt } = sc;
    const start = snapshot(facts, startedAt, ctx.finalIds);
    const end = snapshot(facts, endAt, ctx.finalIds, true);
    const committed = new Set(start.members.map((m) => m.id));
    const endMembers = new Set(end.members.map((m) => m.id));
    const addedAfter = new Set(facts.filter((f) => !committed.has(f.id) && f.spans.some((s) => s.from > startedAt)).map((f) => f.id));
    const completed = end.members.filter((f) => isDoneAt(f, endAt, ctx.finalIds));
    const notCompleted = end.members.filter((f) => !isDoneAt(f, endAt, ctx.finalIds));
    const removed = facts.filter((f) => !endMembers.has(f.id) && f.spans.some((s) => s.to > startedAt && s.from <= endAt));
    const dto = (list: Fact[]) => list.map((f) => this.itemDto(f, sc, committed, addedAfter));
    return {
      meta: this.data.meta(ctx),
      sprint: this.toSprintDto(sc.sprint),
      committed: this.total(start.members, startedAt),
      added: this.total(facts.filter((f) => addedAfter.has(f.id) && endMembers.has(f.id)), endAt),
      completed: this.total(completed, endAt),
      notCompleted: this.total(notCompleted, endAt),
      removed: this.total(removed, endAt),
      completedItems: dto(completed),
      notCompletedItems: dto(notCompleted),
      removedItems: dto(removed),
    };
  }

  async sprintReport(boardId: number, sprintId: number, user: AuthUser): Promise<SprintReportDto> {
    const ctx = await this.data.context(boardId, user);
    this.requireScrum(ctx);
    return this.report(await this.load(ctx, await this.sprintRow(ctx, sprintId)));
  }

  private async closedSprints(ctx: ReportContext, limit: number): Promise<SprintRow[]> {
    return (await this.db
      .selectFrom('sprints as sp')
      .select(['sp.id', 'sp.name', 'sp.goal', 'sp.state', 'sp.start_date', 'sp.end_date', 'sp.started_at', 'sp.completed_at'])
      .where('sp.deleted_at', 'is', null)
      .where('sp.state', '=', 'closed')
      .where(visibleToBoard(ctx.boardId))
      .orderBy(sql`sp.completed_at DESC NULLS LAST`)
      .orderBy('sp.id', 'desc')
      .limit(limit)
      .execute()) as unknown as SprintRow[];
  }

  async velocity(boardId: number, limit: number, user: AuthUser): Promise<VelocityDto> {
    const ctx = await this.data.context(boardId, user);
    this.requireScrum(ctx);
    const sprints: VelocityDto['sprints'] = [];
    for (const row of (await this.closedSprints(ctx, limit)).reverse()) {
      const sc = await this.load(ctx, row);
      const start = snapshot(sc.facts, sc.startedAt, ctx.finalIds);
      const end = snapshot(sc.facts, sc.endAt, ctx.finalIds, true);
      sprints.push({ sprintId: row.id, name: row.name, startDate: row.start_date, endDate: row.end_date, completedAt: row.completed_at?.toISOString() ?? null, committed: round(start.scope), completed: round(end.done), committedKeys: start.memberKeys, completedKeys: end.doneKeys });
    }
    return { meta: this.data.meta(ctx), sprints, averageCompleted: sprints.length ? round(sprints.reduce((n, s) => n + s.completed, 0) / sprints.length) : 0 };
  }

  /** SC-17: closed sprints and what became of their work. */
  async completedSprints(boardId: number, limit: number, user: AuthUser): Promise<CompletedSprintListDto> {
    const ctx = await this.data.context(boardId, user);
    this.requireScrum(ctx);
    const items: CompletedSprintListDto['items'] = [];
    for (const row of await this.closedSprints(ctx, limit)) {
      const sc = await this.load(ctx, row);
      const r = this.report(sc);
      items.push({ ...this.toSprintDto(row), committedCount: r.committed.count, completedCount: r.completed.count, notCompletedCount: r.notCompleted.count, completedEstimate: r.completed.estimate });
    }
    return { meta: this.data.meta(ctx), items };
  }

  // ---------- Epic burndown and release reports: the same replay over a different membership ----------

  private async scopeSeries(ctx: ReportContext, facts: Fact[], from: string, subject: ScopeSeriesDto['subject'], unreleased = false): Promise<ScopeSeriesDto> {
    const today = localDate(Date.now(), ctx.tz);
    const days = eachDay(from, today);
    const points: ScopePointDto[] = [];
    let prev = snapshot(facts, startOfLocalDay(from, ctx.tz) - 1, ctx.finalIds);
    let prevT = startOfLocalDay(from, ctx.tz) - 1;
    for (const d of days) {
      const T = Math.min(endOfLocalDay(d, ctx.tz), Date.now());
      const now = snapshot(facts, T, ctx.finalIds);
      const nowSet = new Set(now.memberKeys);
      const prevSet = new Set(prev.memberKeys);
      const added = now.members.filter((m) => !prevSet.has(m.key));
      const removed = prev.members.filter((m) => !nowSet.has(m.key));
      const stayed = now.members.filter((m) => prevSet.has(m.key));
      // Re-estimating work that stays counts by its difference, so start + added - removed - done = remaining (P-75).
      const delta = stayed.map((f) => valueAt(f.estimate, T) - valueAt(f.estimate, prevT));
      points.push({
        date: d,
        actual: true,
        scope: round(now.scope),
        completed: round(now.done),
        remaining: round(now.scope - now.done),
        addedEstimate: round(added.reduce((n, f) => n + valueAt(f.estimate, T), 0) + delta.filter((d) => d > 0).reduce((n, d) => n + d, 0)),
        removedEstimate: round(removed.reduce((n, f) => n + valueAt(f.estimate, prevT), 0) - delta.filter((d) => d < 0).reduce((n, d) => n + d, 0)),
        remainingKeys: now.remainingKeys,
        completedKeys: now.doneKeys,
        addedKeys: added.map((f) => f.key),
        removedKeys: removed.map((f) => f.key),
      });
      prev = now;
      prevT = T;
    }
    const { sprints, forecast } = await this.sprintColumns(ctx, facts, points, subject.versionId !== null && unreleased);
    return { meta: this.data.meta(ctx), subject, points, sprints, forecast };
  }

  /**
   * The sprint columns of the epic and release charts: the state of the work at the end of each sprint it had a sprint in,
   * and a forecast from the pace of the last three closed sprints. A version also gets a date from its last 28 days.
   */
  private async sprintColumns(ctx: ReportContext, facts: Fact[], points: ScopePointDto[], unreleasedVersion: boolean): Promise<{ sprints: ScopeSprintDto[]; forecast: ScopeForecastDto }> {
    const ids = facts.map((f) => f.id);
    const parentRows = ids.length ? await this.db.selectFrom('work_items').select(['id', 'parent_id']).where('id', 'in', ids).execute() : [];
    const parentOf = new Map(parentRows.map((r) => [r.id, r.parent_id]));
    const rows = ids.length ? await this.db.selectFrom('sprint_items').select(['sprint_id', 'work_item_id']).where('work_item_id', 'in', [...new Set([...ids, ...parentRows.flatMap((r) => (r.parent_id ? [r.parent_id] : []))])]).execute() : [];
    const had = new Set(rows.map((r) => r.sprint_id));
    const itemSprints = new Map<number, Set<number>>();
    for (const r of rows) itemSprints.set(r.work_item_id, (itemSprints.get(r.work_item_id) ?? new Set()).add(r.sprint_id));
    // A fact counts for a sprint when it, or the parent it follows, was placed in it.
    const touches = (f: Fact, sprintId: number) => !!itemSprints.get(f.id)?.has(sprintId) || !!itemSprints.get(parentOf.get(f.id) ?? -1)?.has(sprintId);
    const sprintRows = had.size
      ? await this.db.selectFrom('sprints as sp').select(['sp.id', 'sp.name', 'sp.state', 'sp.started_at', 'sp.completed_at', 'sp.start_date']).where('sp.id', 'in', [...had]).where('sp.deleted_at', 'is', null).where('sp.state', 'in', ['active', 'closed']).where(visibleToBoard(ctx.boardId)).orderBy('sp.started_at').orderBy('sp.id').execute()
      : [];
    const columns: ScopeSprintDto[] = [];
    for (const sp of sprintRows) {
      const mine = facts.filter((f) => touches(f, sp.id));
      if (mine.length === 0) continue;
      const startedAt = (sp.started_at ?? new Date(`${sp.start_date}T00:00:00Z`)).getTime();
      const at = sp.state === 'closed' && sp.completed_at ? sp.completed_at.getTime() : Date.now();
      const before = snapshot(facts, startedAt, ctx.finalIds);
      const end = snapshot(facts, at, ctx.finalIds);
      const beforeKeys = new Set(before.memberKeys);
      const beforeDone = new Set(before.doneKeys);
      const added = end.members.filter((m) => !beforeKeys.has(m.key));
      const done = end.members.filter((m) => end.doneKeys.includes(m.key) && !beforeDone.has(m.key));
      columns.push({
        sprintId: sp.id, name: sp.name, state: sp.state, at: new Date(at).toISOString(), scope: round(end.scope), completed: round(end.done), remaining: round(end.scope - end.done),
        addedEstimate: round(added.reduce((n, f) => n + valueAt(f.estimate, at), 0)), doneEstimate: round(done.reduce((n, f) => n + valueAt(f.estimate, at), 0)), addedKeys: added.map((f) => f.key), doneKeys: done.map((f) => f.key),
      });
    }
    const shown = columns.slice(-10);
    const worked = shown.filter((c) => c.state === 'closed' && c.doneEstimate > 0).slice(-3);
    const remaining = points.length ? (points[points.length - 1].remaining ?? 0) : 0;
    const average = worked.length >= 3 ? worked.reduce((n, c) => n + c.doneEstimate, 0) / 3 : null;
    const remainingColumns: number[] = [];
    if (average && average > 0) for (let k = 1, left = remaining; k <= 6 && left > 0; k++) remainingColumns.push((left = Math.max(0, round(left - average))));
    let date: string | null = null;
    if (unreleasedVersion && points.length > 28 && remaining > 0) {
      const last = points[points.length - 1].completed ?? 0;
      const rate = (last - (points[points.length - 29].completed ?? 0)) / 28;
      if (rate > 0) date = addDays(points[points.length - 1].date, Math.ceil(remaining / rate));
    }
    return {
      sprints: shown,
      forecast: { sprintsNeeded: average && average > 0 ? (remaining > 0 ? Math.ceil(remaining / average) : 0) : null, averageDonePerSprint: average === null ? null : round(average), sprintsUsed: worked.length, remainingColumns, date },
    };
  }

  private clampFrom(ctx: ReportContext, from: string | undefined, natural: string): string {
    const floor = addDays(localDate(Date.now(), ctx.tz), -366);
    const chosen = from ?? natural;
    return chosen < floor ? floor : chosen;
  }

  async epicBurndown(boardId: number, epicKey: string, from: string | undefined, user: AuthUser): Promise<ScopeSeriesDto> {
    const ctx = await this.data.context(boardId, user);
    this.requireScrum(ctx);
    const epic = await this.db
      .selectFrom('work_items as i')
      .innerJoin('work_types as t', 't.id', 'i.type_id')
      .select(['i.id', 'i.key', 'i.summary', 'i.created_at'])
      .where('i.key', '=', epicKey.toUpperCase())
      .where('i.space_id', '=', ctx.spaceId)
      .where('i.deleted_at', 'is', null)
      .where('t.level', '=', 1)
      .executeTakeFirst();
    if (!epic) throw ApiError.notFound();
    if ((await this.data.visible(ctx, [epic.id])).length === 0) throw ApiError.notFound();

    // Children over time: current ones, and any item whose parent history names the epic.
    const hist = await this.db.selectFrom('history').select('work_item_id').where('field', '=', 'parent').where(sql<boolean>`${epic.id}::int = ANY(old_refs) OR ${epic.id}::int = ANY(new_refs)`).execute();
    const current = await this.db.selectFrom('work_items').select('id').where('parent_id', '=', epic.id).execute();
    const candidateIds = [...new Set([...hist.map((h) => h.work_item_id), ...current.map((c) => c.id)])];
    const items = (await this.data.visible(ctx, candidateIds)).filter((i) => i.level === 0);
    const parentRows = await this.data.history(items.map((i) => i.id), 'parent');
    const spans = new Map<number, Span[]>();
    for (const i of items) {
      const mine = parentRows.filter((r) => r.work_item_id === i.id);
      const steps = mine.length ? stepsOf<number | null>(mine[0].old_refs?.[0] ?? null, mine.map((r) => ({ at: r.changed_at.getTime(), v: r.new_refs?.[0] ?? null }))) : stepsOf<number | null>(i.parent_id, []);
      const out: Span[] = [];
      let open: number | null = null;
      for (let k = 0; k < steps.length; k++) {
        const inEpic = steps[k].v === epic.id;
        if (inEpic && open === null) open = Math.max(steps[k].at, i.created_at.getTime());
        if (!inEpic && open !== null) {
          out.push({ from: open, to: steps[k].at });
          open = null;
        }
      }
      if (open !== null) out.push({ from: open, to: Infinity });
      if (out.length) spans.set(i.id, out);
    }
    const subs = await this.data.subtasksOf([...spans.keys()]);
    for (const s of subs) {
      const mine = (spans.get(s.parent_id) ?? []).map((p) => ({ from: Math.max(p.from, s.created_at.getTime()), to: p.to })).filter((p) => p.to > p.from);
      if (mine.length) spans.set(s.id, mine);
    }
    const all = await this.data.visible(ctx, [...spans.keys()]);
    const facts = await this.data.facts(ctx, all, spans);
    const first = Math.min(epic.created_at.getTime(), ...facts.flatMap((f) => f.spans.map((s) => s.from)));
    return this.scopeSeries(ctx, facts, this.clampFrom(ctx, from, localDate(first, ctx.tz)), { name: epic.summary, key: epic.key, versionId: null, releaseDate: null });
  }

  private async versionFacts(ctx: ReportContext, versionId: number) {
    const version = await this.db.selectFrom('versions').select(['id', 'name', 'start_date', 'release_date', 'created_at', 'status']).where('id', '=', versionId).where('space_id', '=', ctx.spaceId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!version) throw ApiError.notFound();
    const hist = await this.db.selectFrom('history').select('work_item_id').where('field', '=', 'fix_versions').where(sql<boolean>`${versionId}::int = ANY(old_refs) OR ${versionId}::int = ANY(new_refs)`).execute();
    const current = await this.db.selectFrom('item_versions').select('work_item_id').where('version_id', '=', versionId).where('kind', '=', 'fix').execute();
    const ids = [...new Set([...hist.map((h) => h.work_item_id), ...current.map((c) => c.work_item_id)])];
    const items = await this.data.visible(ctx, ids);
    // Versions are space-wide; this report shows the version's items on this board only, and says how many that leaves out.
    const nowIds = current.map((c) => c.work_item_id);
    const live = nowIds.length ? (await this.db.selectFrom('work_items').select('id').where('id', 'in', nowIds).where('deleted_at', 'is', null).where('archived_at', 'is', null).execute()).length : 0;
    const shown = items.filter((i) => nowIds.includes(i.id) && !i.archived_at).length;
    ctx.hiddenByBoardFilter = Math.max(0, live - shown);
    const rows = await this.data.history(items.map((i) => i.id), 'fix_versions');
    const nowIn = new Set(current.map((c) => c.work_item_id));
    const spans = new Map<number, Span[]>();
    for (const i of items) {
      const mine = rows.filter((r) => r.work_item_id === i.id);
      const steps = mine.length ? stepsOf<boolean>(!!mine[0].old_refs?.includes(versionId), mine.map((r) => ({ at: r.changed_at.getTime(), v: !!r.new_refs?.includes(versionId) }))) : stepsOf<boolean>(nowIn.has(i.id), []);
      const out: Span[] = [];
      let open: number | null = null;
      for (const s of steps) {
        if (s.v && open === null) open = Math.max(s.at, i.created_at.getTime());
        if (!s.v && open !== null) {
          out.push({ from: open, to: s.at });
          open = null;
        }
      }
      if (open !== null) out.push({ from: open, to: Infinity });
      if (out.length) spans.set(i.id, out);
    }
    return { version, items, facts: await this.data.facts(ctx, items, spans), nowIn };
  }

  async releaseBurndown(boardId: number, versionId: number, from: string | undefined, user: AuthUser): Promise<ScopeSeriesDto> {
    const ctx = await this.data.context(boardId, user);
    this.requireScrum(ctx);
    const { version, facts } = await this.versionFacts(ctx, versionId);
    const first = Math.min(version.created_at.getTime(), ...facts.flatMap((f) => f.spans.map((s) => s.from)));
    const natural = version.start_date ?? localDate(first, ctx.tz);
    return this.scopeSeries(ctx, facts, this.clampFrom(ctx, from, natural), { name: version.name, key: null, versionId: version.id, releaseDate: version.release_date }, version.status === 'unreleased');
  }

  async versionReport(boardId: number, versionId: number, user: AuthUser): Promise<VersionReportDto> {
    const ctx = await this.data.context(boardId, user);
    this.requireScrum(ctx);
    const { version, items, facts, nowIn } = await this.versionFacts(ctx, versionId);
    const now = Date.now();
    const byId = new Map(items.map((i) => [i.id, i]));
    const rows: VersionItemDto[] = [];
    let done = 0;
    let inProgress = 0;
    let todo = 0;
    let estimate = 0;
    let doneEstimate = 0;
    let unestimated = 0;
    for (const f of facts.filter((x) => nowIn.has(x.id))) {
      const item = byId.get(f.id) as ItemLite;
      const info = ctx.statuses.get(item.status_id)!;
      const e = valueAt(f.estimate, now);
      const isDone = ctx.finalIds.has(item.status_id);
      if (isDone) done++;
      else if (info.category === 'in_progress') inProgress++;
      else todo++;
      estimate += e;
      if (isDone) doneEstimate += e;
      if (e === 0) unestimated++;
      rows.push({ key: f.key, summary: f.summary, statusName: info.name, statusCategory: info.category, done: isDone, estimateAtStart: null, estimateAtEnd: e, addedAfterStart: false });
    }
    const total = done + inProgress + todo;
    const first = Math.min(version.created_at.getTime(), ...facts.flatMap((f) => f.spans.map((sp) => sp.from)));
    const series = await this.scopeSeries(ctx, facts, this.clampFrom(ctx, undefined, version.start_date ?? localDate(first, ctx.tz)), { name: version.name, key: null, versionId: version.id, releaseDate: version.release_date }, version.status === 'unreleased');
    return {
      meta: this.data.meta(ctx),
      subject: { name: version.name, key: null, versionId: version.id, releaseDate: version.release_date },
      forecastDate: series.forecast.date,
      total,
      done,
      inProgress,
      todo,
      estimate: round(estimate),
      doneEstimate: round(doneEstimate),
      unestimated,
      percentDone: ctx.statistic === 'issue_count' || estimate === 0 ? (total ? round((done / total) * 100) : 0) : round((doneEstimate / estimate) * 100),
      items: rows.slice(0, KEY_CAP),
      truncated: rows.length > KEY_CAP,
    };
  }
}
