import { Inject, Injectable } from '@nestjs/common';
import { RawBuilder, sql } from 'kysely';
import type { AuthUser } from '../auth/auth.types';
import { ApiError } from '../common/api-error';
import { filterCondition } from '../boards/board-filter';
import { DATABASE, Database } from '../db/database.module';
import { inSprint, visibleToBoard } from '../sprints/sprint-scope';
import { ReportContext, ReportDataService } from './report-data.service';
import { round } from './replay';
import type {
  AverageAgeDto, ControlChartDto, CreatedVsResolvedDto, CumulativeFlowDto, FlowItemsDto, PeriodQueryDto, PieChartDto, PieQueryDto, PieSegmentDto, ReportSummaryDto, TimeTrackingDto, WorkloadDto,
} from './reports.dto';
import { addDays, endOfLocalDay, isoWeekday, localDate, startOfLocalDay } from './time';

const KEY_CAP = 500;
/** A query-language string, or a marker that makes the whole query unavailable when the name holds a quote. */
const q = (v: string) => (v.includes('"') ? '\u0000' : `"${v}"`);

type Bucket = { date: string; start: number; end: number };

/** RP-03 and RP-01: reports that read the board's whole population. Large boards are answered in SQL (P-12). */
@Injectable()
export class FlowReportsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly data: ReportDataService,
  ) {}

  /** The viewer's days from the period's start to its end, grouped, each with the instants it covers. */
  private buckets(ctx: ReportContext, p: PeriodQueryDto): { buckets: Bucket[]; from: string; to: string } {
    const today = localDate(Date.now(), ctx.tz);
    const to = p.to && p.to < today ? p.to : today;
    const from = p.from ?? addDays(to, -((p.days ?? 30) - 1));
    if (from > to) throw ApiError.validation([{ field: 'from', message: 'The start must not be after the end.' }]);
    if (Date.parse(to) - Date.parse(from) > 366 * 86_400_000) throw ApiError.validation([{ field: 'from', message: 'A report covers at most 366 days.' }]);
    const group = p.groupBy ?? 'day';
    const starts: string[] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) {
      const first = group === 'day' ? d : group === 'week' ? addDays(d, -(isoWeekday(d) - 1)) : `${d.slice(0, 7)}-01`;
      if (starts[starts.length - 1] !== first) starts.push(first);
    }
    const buckets = starts.map((s, i) => {
      const nextStart = starts[i + 1];
      const last = nextStart ? addDays(nextStart, -1) : to;
      const firstDay = s < from ? from : s;
      return { date: s, start: startOfLocalDay(firstDay, ctx.tz), end: Math.min(endOfLocalDay(last > to ? to : last, ctx.tz), Date.now()) };
    });
    return { buckets, from, to };
  }

  /** The board's items, with each item's status over time as periods [f, t) (t null while current). Status ids come from history (BE-16). */
  private withPeriods(ctx: ReportContext): RawBuilder<unknown> {
    return sql`
      pop AS (SELECT i.id, i.key, i.summary, i.created_at, i.status_id, i.resolved_at FROM work_items i WHERE i.deleted_at IS NULL AND ${ctx.scope}),
      ch AS (
        SELECT h.work_item_id AS id, h.changed_at AS at, h.old_refs[1] AS old_s, h.new_refs[1] AS new_s,
               row_number() OVER w AS rn, lead(h.changed_at) OVER w AS next_at
        FROM history h WHERE h.field = 'status' AND h.work_item_id IN (SELECT id FROM pop)
        WINDOW w AS (PARTITION BY h.work_item_id ORDER BY h.changed_at, h.id)),
      periods AS (
        SELECT p.id, p.status_id AS sid, p.created_at AS f, NULL::timestamptz AS t FROM pop p WHERE NOT EXISTS (SELECT 1 FROM ch WHERE ch.id = p.id)
        UNION ALL SELECT ch.id, ch.old_s, p.created_at, ch.at FROM ch JOIN pop p ON p.id = ch.id WHERE ch.rn = 1
        UNION ALL SELECT ch.id, ch.new_s, ch.at, ch.next_at FROM ch)`;
  }

  private async unmatchedStatusWarning(ctx: ReportContext) {
    const bad = await sql<{ n: number }>`
      SELECT count(*)::int AS n FROM history h JOIN work_items i ON i.id = h.work_item_id
      WHERE h.field = 'status' AND (h.new_refs IS NULL OR h.old_refs IS NULL) AND i.space_id = ${ctx.spaceId}::int`.execute(this.db);
    if (bad.rows[0]?.n) ctx.warnings.push('Some status changes recorded before ids were kept no longer match a status name, so those items are counted as having no status for that period.');
  }

  private async activity(ctx: ReportContext) {
    // Keep one row per visible item, even when it has carried over across sprints.
    const result = await sql<NonNullable<ReportSummaryDto['activity']>[number]>`
      WITH ${this.withPeriods(ctx)},
      durations AS (
        SELECT p.id, s.name, min(p.f) FILTER (WHERE s.category = 'in_progress') AS started,
          sum(greatest(0, extract(epoch FROM (coalesce(p.t, now()) - p.f)))) / 86400 AS duration
        FROM periods p JOIN statuses s ON s.id = p.sid GROUP BY p.id, s.name
      ), times AS (
        SELECT id, min(started) AS started, jsonb_object_agg(name, duration) AS days FROM durations GROUP BY id
      )
      SELECT coalesce(sprint.name, 'No sprint') AS sprint, wt.name AS kind,
        coalesce(u.name, 'Unassigned') AS assignee, coalesce(team.label, 'No team') AS team,
        s.is_final AS completed, coalesce(times.days, '{}'::jsonb) AS days,
        CASE WHEN s.is_final AND i.resolved_at >= times.started
          THEN extract(epoch FROM (i.resolved_at - times.started))::float8 / 86400 END AS cycle,
        CASE WHEN s.is_final AND i.resolved_at >= i.created_at
          THEN extract(epoch FROM (i.resolved_at - i.created_at))::float8 / 86400 END AS lead
      FROM pop JOIN work_items i ON i.id = pop.id JOIN work_types wt ON wt.id = i.type_id
      JOIN statuses s ON s.id = i.status_id LEFT JOIN users u ON u.id = i.assignee_id
      LEFT JOIN times ON times.id = i.id
      LEFT JOIN LATERAL (
        SELECT sp.name, sp.id FROM sprint_items si JOIN sprints sp ON sp.id = si.sprint_id
        WHERE si.work_item_id = CASE WHEN wt.level = -1 THEN i.parent_id ELSE i.id END
          AND si.removed_at IS NULL AND sp.deleted_at IS NULL AND ${visibleToBoard(ctx.boardId)}
        ORDER BY si.added_at DESC, sp.id DESC LIMIT 1
      ) sprint ON true
      LEFT JOIN LATERAL (
        SELECT CASE WHEN f.type = 'select' THEN
          (SELECT opt->>'name' FROM jsonb_array_elements(f.options) opt WHERE opt->>'id' = cv.value #>> '{}' LIMIT 1)
          ELSE cv.value #>> '{}' END AS label
        FROM custom_field_values cv JOIN custom_fields f ON f.id = cv.field_id
        WHERE cv.work_item_id = i.id AND f.deleted_at IS NULL AND f.type IN ('text','select')
          AND lower(f.name) IN ('team','delivery unit')
        ORDER BY lower(f.name) = 'team' DESC LIMIT 1
      ) team ON true
      WHERE i.archived_at IS NULL ORDER BY sprint.id NULLS FIRST, i.id`.execute(this.db);
    return result.rows;
  }

  async summary(boardId: number, user: AuthUser): Promise<ReportSummaryDto> {
    const ctx = await this.data.context(boardId, user);
    const r = await sql<{ n: number; done: number }>`
      SELECT count(*)::int AS n, count(*) FILTER (WHERE s.is_final)::int AS done
      FROM work_items i JOIN statuses s ON s.id = i.status_id
      WHERE i.deleted_at IS NULL AND i.archived_at IS NULL AND ${ctx.scope}`.execute(this.db);
    const { n, done } = r.rows[0];
    let completedSprintCount = 0;
    let activeSprint: ReportSummaryDto['activeSprint'] = null;
    if (ctx.boardType === 'scrum') {
      completedSprintCount = Number((await this.db.selectFrom('sprints as sp').select(sql<number>`count(*)`.as('n')).where('sp.deleted_at', 'is', null).where('sp.state', '=', 'closed').where(visibleToBoard(boardId)).executeTakeFirstOrThrow()).n);
      const a = await this.db.selectFrom('sprints as sp').select(['sp.id', 'sp.name', 'sp.goal', 'sp.state', 'sp.start_date', 'sp.end_date', 'sp.started_at', 'sp.completed_at']).where('sp.deleted_at', 'is', null).where('sp.state', '=', 'active').where(visibleToBoard(boardId)).orderBy('sp.start_date').executeTakeFirst();
      if (a) activeSprint = { id: a.id, name: a.name, goal: a.goal, state: a.state, startDate: a.start_date as unknown as string, endDate: a.end_date as unknown as string, startedAt: a.started_at?.toISOString() ?? null, completedAt: null };
    }
    const scrum = ctx.boardType === 'scrum';
    const entries = (ids: [string, string][], group: 'scrum' | 'general') => ids.map(([id, name]) => ({ id, name, group, count: null as number | null }));
    return {
      meta: this.data.meta(ctx),
      boardType: ctx.boardType,
      activity: await this.activity(ctx),
      reports: [
        ...(scrum
          ? entries([['burndown', 'Sprint burndown'], ['burnup', 'Sprint burnup'], ['sprint-report', 'Sprint report'], ['velocity', 'Velocity'], ['epic-burndown', 'Epic burndown'], ['release-burndown', 'Release burndown'], ['version-report', 'Version report']], 'scrum').map((e) => (e.id === 'sprint-report' ? { ...e, count: completedSprintCount } : e))
          : []),
        ...entries([['cumulative-flow', 'Cumulative flow'], ['control-chart', 'Control chart'], ['created-vs-resolved', 'Created vs resolved'], ['average-age', 'Average age'], ['time-tracking', 'Time tracking'], ['workload', 'User workload'], ['pie-chart', 'Pie chart']], 'general'),
      ],
      itemCount: n,
      openCount: n - done,
      doneCount: done,
      completedSprintCount,
      activeSprint,
    };
  }

  async cumulativeFlow(boardId: number, p: PeriodQueryDto, user: AuthUser): Promise<CumulativeFlowDto> {
    const ctx = await this.data.context(boardId, user);
    const { buckets } = this.buckets(ctx, p);
    await this.unmatchedStatusWarning(ctx);
    const columns = await this.db.selectFrom('board_columns').select(['id', 'name', 'status_ids']).where('board_id', '=', boardId).orderBy('position').execute();
    const colOf = new Map<number, number>();
    columns.forEach((c, i) => c.status_ids.forEach((s) => colOf.set(s, i)));
    // Counted from changes, not by testing every item against every day: each period adds one to its status when it begins
    // and takes one away when it ends, and a running total over the days gives each day's counts. One pass at any size (P-12).
    const ends = buckets.map((b) => b.end / 1000);
    const rows = await sql<{ b: number; sid: number | null; d: number }>`
      WITH ${this.withPeriods(ctx)},
      ev AS (
        SELECT per.sid, extract(epoch FROM per.f) AS at, 1 AS d FROM periods per
        UNION ALL SELECT per.sid, extract(epoch FROM per.t), -1 FROM periods per WHERE per.t IS NOT NULL)
      SELECT width_bucket(ev.at - 0.000001, ${ends}::float8[]) AS b, ev.sid, sum(ev.d)::int AS d
      FROM ev GROUP BY 1, 2`.execute(this.db);
    const counts = buckets.map(() => columns.map(() => 0));
    const delta = buckets.map(() => columns.map(() => 0));
    for (const r of rows.rows) {
      const c = r.sid === null ? undefined : colOf.get(r.sid);
      if (c !== undefined && r.b < buckets.length) delta[r.b][c] += r.d;
    }
    columns.forEach((_, c) => {
      let run = 0;
      buckets.forEach((_b, i) => {
        run += delta[i][c];
        counts[i][c] = run;
      });
    });
    return { meta: this.data.meta(ctx), columns: columns.map((c) => ({ id: c.id, name: c.name })), points: buckets.map((b, i) => ({ date: b.date, counts: counts[i] })) };
  }

  /** The work items behind one band of the cumulative flow: a day and a column (RP-05). Computed on demand, since keys for every band of every day cost seconds at 100,000 items. */
  async flowItems(boardId: number, date: string, columnId: number, user: AuthUser): Promise<FlowItemsDto> {
    const ctx = await this.data.context(boardId, user);
    const today = localDate(Date.now(), ctx.tz);
    if (date > today || Date.parse(today) - Date.parse(date) > 366 * 86_400_000) throw ApiError.validation([{ field: 'date', message: 'Choose a day in the last 366 days.' }]);
    const column = await this.db.selectFrom('board_columns').select(['id', 'name', 'status_ids']).where('id', '=', columnId).where('board_id', '=', boardId).executeTakeFirst();
    if (!column) throw ApiError.notFound();
    await this.unmatchedStatusWarning(ctx);
    const end = new Date(Math.min(endOfLocalDay(date, ctx.tz), Date.now())).toISOString();
    const rows = await sql<{ key: string }>`
      WITH ${this.withPeriods(ctx)}
      SELECT pop.key FROM periods per JOIN pop ON pop.id = per.id
      WHERE per.f <= ${end}::timestamptz AND (per.t IS NULL OR per.t > ${end}::timestamptz) AND per.sid = ANY(${column.status_ids}::int[])
      ORDER BY pop.id`.execute(this.db);
    return { date, columnId, columnName: column.name, count: rows.rows.length, keys: rows.rows.slice(0, KEY_CAP).map((r) => r.key), truncated: rows.rows.length > KEY_CAP };
  }

  async createdVsResolved(boardId: number, p: PeriodQueryDto, user: AuthUser): Promise<CreatedVsResolvedDto> {
    return this.createdVsResolvedFor(await this.data.context(boardId, user), p);
  }

  /** For a board's context or, from a dashboard gadget, a saved filter's. */
  async createdVsResolvedFor(ctx: ReportContext, p: PeriodQueryDto): Promise<CreatedVsResolvedDto> {
    const { buckets } = this.buckets(ctx, p);
    const iso = (n: number) => new Date(n).toISOString();
    const ends = buckets.map((b) => iso(b.end));
    // One pass per measure: width_bucket drops each timestamp into its day, week or month.
    const starts = buckets.map((b) => b.start / 1000);
    const startsOf = sql`${starts}::float8[]`;
    const cond = ctx.scope;
    const within = (b: string) => sql`(${sql.raw(b)} IS NOT NULL AND ${sql.raw(b)} <= ${ends[ends.length - 1]}::timestamptz AND ${sql.raw(b)} >= ${iso(buckets[0].start)}::timestamptz)`;
    const grouped = async (column: 'created_at' | 'resolved_at') =>
      sql<{ b: number; n: number; keys: string[] }>`
        SELECT width_bucket(extract(epoch FROM i.${sql.raw(column)}), ${startsOf}) - 1 AS b, count(*)::int AS n, (array_agg(i.key ORDER BY i.${sql.raw(column)}))[1:${KEY_CAP}] AS keys
        FROM work_items i WHERE i.deleted_at IS NULL AND ${cond} AND ${within(`i.${column}`)} GROUP BY 1`.execute(this.db);
    const created = await grouped('created_at');
    // Resolved is each entry into a final status, so an item reopened and resolved again counts again. Items loaded without status history count by their resolved time.
    const resolved = await sql<{ b: number; n: number; keys: string[] }>`
      WITH pop AS (SELECT i.id, i.key, i.resolved_at FROM work_items i WHERE i.deleted_at IS NULL AND ${cond}),
      ev AS (
        SELECT p.key, h.changed_at AS at FROM history h JOIN pop p ON p.id = h.work_item_id JOIN statuses s ON s.id = h.new_refs[1] AND s.is_final WHERE h.field = 'status'
        UNION ALL SELECT p.key, p.resolved_at FROM pop p WHERE p.resolved_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM history h WHERE h.work_item_id = p.id AND h.field = 'status'))
      SELECT width_bucket(extract(epoch FROM ev.at), ${startsOf}) - 1 AS b, count(*)::int AS n, (array_agg(DISTINCT ev.key))[1:${KEY_CAP}] AS keys
      FROM ev WHERE ev.at >= ${iso(buckets[0].start)}::timestamptz AND ev.at <= ${ends[ends.length - 1]}::timestamptz GROUP BY 1`.execute(this.db);
    // Created in the period and resolved by each day's end: the share of the new work that is no longer open.
    const closedNew = await sql<{ b: number; n: number }>`
      SELECT width_bucket(extract(epoch FROM i.resolved_at), ${startsOf}) - 1 AS b, count(*)::int AS n
      FROM work_items i WHERE i.deleted_at IS NULL AND ${cond} AND i.created_at >= ${iso(buckets[0].start)}::timestamptz AND ${within('i.resolved_at')} GROUP BY 1`.execute(this.db);
    const open: { rows: { b: number; n: number }[] } = { rows: [] };
    let createdRun = 0;
    let closedRun = 0;
    const cn = new Map(created.rows.map((x) => [x.b, x.n]));
    const rn = new Map(closedNew.rows.map((x) => [x.b, x.n]));
    buckets.forEach((_b, i) => {
      createdRun += cn.get(i) ?? 0;
      closedRun += rn.get(i) ?? 0;
      open.rows.push({ b: i, n: createdRun - closedRun });
    });
    const by = <T extends { b: number }>(rows: T[]) => new Map(rows.map((r) => [r.b, r]));
    const c = by(created.rows);
    const r = by(resolved.rows);
    const o = by(open.rows);
    return {
      meta: this.data.meta(ctx),
      points: buckets.map((b, i) => ({
        date: b.date,
        created: c.get(i)?.n ?? 0,
        resolved: r.get(i)?.n ?? 0,
        unresolvedCreated: o.get(i)?.n ?? 0,
        createdKeys: c.get(i)?.keys ?? [],
        resolvedKeys: r.get(i)?.keys ?? [],
        truncated: (c.get(i)?.n ?? 0) > KEY_CAP || (r.get(i)?.n ?? 0) > KEY_CAP,
      })),
    };
  }

  async averageAge(boardId: number, p: PeriodQueryDto, user: AuthUser): Promise<AverageAgeDto> {
    const ctx = await this.data.context(boardId, user);
    const { buckets } = this.buckets(ctx, p);
    await this.unmatchedStatusWarning(ctx);
    // Open items and the sum of their creation times, as running totals of changes (see cumulativeFlow).
    const ends = buckets.map((b) => b.end / 1000);
    const rows = await sql<{ b: number; dn: number; dc: number }>`
      WITH ${this.withPeriods(ctx)},
      open_periods AS (
        SELECT extract(epoch FROM per.f) AS f, extract(epoch FROM per.t) AS t, extract(epoch FROM pop.created_at) AS c
        FROM periods per JOIN pop ON pop.id = per.id LEFT JOIN statuses s ON s.id = per.sid WHERE s.is_final IS NOT TRUE),
      ev AS (SELECT f AS at, 1 AS d, c FROM open_periods UNION ALL SELECT t, -1, c FROM open_periods WHERE t IS NOT NULL)
      SELECT width_bucket(ev.at - 0.000001, ${ends}::float8[]) AS b, sum(ev.d)::int AS dn, sum(ev.d * ev.c)::float8 AS dc
      FROM ev GROUP BY 1`.execute(this.db);
    const dn = buckets.map(() => 0);
    const dc = buckets.map(() => 0);
    for (const r of rows.rows) if (r.b < buckets.length) {
      dn[r.b] += r.dn;
      dc[r.b] += r.dc;
    }
    let n = 0;
    let sum = 0;
    const points = buckets.map((b, i) => {
      n += dn[i];
      sum += dc[i];
      return { date: b.date, averageDays: n > 0 ? round((b.end / 1000 - sum / n) / 86400) : null, openCount: n };
    });
    return { meta: this.data.meta(ctx), points };
  }

  async controlChart(boardId: number, p: PeriodQueryDto, user: AuthUser): Promise<ControlChartDto> {
    const ctx = await this.data.context(boardId, user);
    const { buckets } = this.buckets(ctx, { ...p, groupBy: 'day' });
    await this.unmatchedStatusWarning(ctx);
    const firstIds = (await this.db.selectFrom('board_columns').select('status_ids').where('board_id', '=', boardId).orderBy('position').limit(1).executeTakeFirst())?.status_ids ?? [];
    const rows = await sql<{ key: string; summary: string; resolved_at: Date; lead: number; cycle: number | null }>`
      WITH ${this.withPeriods(ctx)},
      done AS (SELECT pop.id, pop.key, pop.summary, pop.created_at, pop.resolved_at FROM pop
               WHERE pop.resolved_at >= ${new Date(buckets[0].start).toISOString()}::timestamptz AND pop.resolved_at <= ${new Date(buckets[buckets.length - 1].end).toISOString()}::timestamptz),
      first_ip AS (
        -- Cycle time starts when an item first left the board's first column (an item created further along starts at creation).
        SELECT per.id, min(per.f) AS at FROM periods per JOIN done d ON d.id = per.id AND per.f <= d.resolved_at
        WHERE per.sid IS NOT NULL AND NOT (per.sid = ANY(${firstIds}::int[])) GROUP BY per.id)
      SELECT d.key, d.summary, d.resolved_at,
             (extract(epoch FROM (d.resolved_at - d.created_at)) / 60)::float8 AS lead,
             (extract(epoch FROM (d.resolved_at - fi.at)) / 60)::float8 AS cycle
      FROM done d LEFT JOIN first_ip fi ON fi.id = d.id
      ORDER BY d.resolved_at, d.id LIMIT 1001`.execute(this.db);
    const items = rows.rows.slice(0, 1000).map((r) => ({ key: r.key, summary: r.summary, resolvedAt: r.resolved_at.toISOString(), leadMinutes: round(r.lead), cycleMinutes: r.cycle === null ? null : round(r.cycle) }));
    const cycles = items.flatMap((i) => (i.cycleMinutes === null ? [] : [i.cycleMinutes])).sort((a, b) => a - b);
    const mean = cycles.length ? cycles.reduce((n, c) => n + c, 0) / cycles.length : null;
    const median = cycles.length ? (cycles.length % 2 ? cycles[(cycles.length - 1) / 2] : (cycles[cycles.length / 2 - 1] + cycles[cycles.length / 2]) / 2) : null;
    const sd = mean === null ? null : Math.sqrt(cycles.reduce((n, c) => n + (c - mean) ** 2, 0) / cycles.length);
    return { meta: this.data.meta(ctx), items, meanCycleMinutes: mean === null ? null : round(mean), medianCycleMinutes: median === null ? null : round(median), stdDevCycleMinutes: sd === null ? null : round(sd), truncated: rows.rows.length > 1000 };
  }

  async timeTracking(boardId: number, p: PeriodQueryDto, user: AuthUser): Promise<TimeTrackingDto> {
    const ctx = await this.data.context(boardId, user);
    const { buckets } = this.buckets(ctx, { ...p, groupBy: 'day' });
    const from = new Date(buckets[0].start).toISOString();
    const to = new Date(buckets[buckets.length - 1].end).toISOString();
    const rows = await sql<{ key: string; summary: string; original: number | null; remaining: number | null; spent: number; period: number }>`
      SELECT i.key, i.summary, i.original_estimate_min AS original, i.remaining_estimate_min AS remaining,
             coalesce(sum(w.minutes), 0)::int AS spent,
             coalesce(sum(w.minutes) FILTER (WHERE w.started_at >= ${from}::timestamptz AND w.started_at <= ${to}::timestamptz), 0)::int AS period
      FROM work_items i JOIN worklogs w ON w.work_item_id = i.id AND w.deleted_at IS NULL
      WHERE i.deleted_at IS NULL AND ${ctx.scope}
      GROUP BY i.id HAVING coalesce(sum(w.minutes) FILTER (WHERE w.started_at >= ${from}::timestamptz AND w.started_at <= ${to}::timestamptz), 0) > 0
      ORDER BY period DESC, i.id`.execute(this.db);
    const all = rows.rows;
    return {
      meta: this.data.meta(ctx),
      items: all.slice(0, 200).map((r) => ({ key: r.key, summary: r.summary, originalMinutes: r.original, remainingMinutes: r.remaining, spentMinutes: r.spent, spentInPeriodMinutes: r.period, accuracy: r.original ? round(r.spent / r.original) : null })),
      totalSpentInPeriodMinutes: all.reduce((n, r) => n + r.period, 0),
      totalOriginalMinutes: all.reduce((n, r) => n + (r.original ?? 0), 0),
      totalRemainingMinutes: all.reduce((n, r) => n + (r.remaining ?? 0), 0),
      truncated: all.length > 200,
    };
  }

  async workload(boardId: number, user: AuthUser, sprintId?: number): Promise<WorkloadDto> {
    const ctx = await this.data.context(boardId, user);
    if (sprintId !== undefined) {
      if (ctx.boardType !== 'scrum') throw ApiError.conflict('NOT_A_SCRUM_BOARD', 'Sprints are on Scrum boards.');
      if (!(await this.db.selectFrom('sprints as sp').select('sp.id').where('sp.id', '=', sprintId).where('sp.deleted_at', 'is', null).where(visibleToBoard(boardId)).executeTakeFirst())) throw ApiError.notFound();
    }
    const inSprintOnly = sprintId === undefined ? sql`` : sql`AND ${inSprint(sprintId)}`;
    const rows = await sql<{ uid: number | null; name: string | null; n: number; remaining: number; original: number; points: number; unest: number; keys: string[] }>`
      SELECT i.assignee_id AS uid, u.name, count(*)::int AS n,
             coalesce(sum(i.remaining_estimate_min), 0)::int AS remaining, coalesce(sum(i.original_estimate_min), 0)::int AS original,
             coalesce(sum(i.story_points), 0)::float8 AS points,
             count(*) FILTER (WHERE i.remaining_estimate_min IS NULL)::int AS unest,
             (array_agg(i.key ORDER BY i.id))[1:${KEY_CAP}] AS keys
      FROM work_items i JOIN statuses s ON s.id = i.status_id JOIN work_types t ON t.id = i.type_id LEFT JOIN users u ON u.id = i.assignee_id
      WHERE i.deleted_at IS NULL AND i.archived_at IS NULL AND NOT s.is_final AND t.level <> 1 AND ${ctx.scope} ${inSprintOnly}
      GROUP BY i.assignee_id, u.name ORDER BY remaining DESC, n DESC`.execute(this.db);
    return {
      meta: this.data.meta(ctx),
      rows: rows.rows.map((r) => ({ userId: r.uid, name: r.name ?? 'Unassigned', openCount: r.n, remainingMinutes: r.remaining, originalMinutes: r.original, storyPoints: round(r.points), unestimated: r.unest, keys: r.keys, truncated: r.n > KEY_CAP })),
    };
  }

  async pie(boardId: number, p: PieQueryDto, user: AuthUser): Promise<PieChartDto> {
    return this.pieFor(await this.data.context(boardId, user), p);
  }

  /**
   * Slices come in the natural order of the field, not by size (general-reports.md 7): statuses in the board's column order,
   * priorities and resolutions in their configured order, everything else A to Z. Work items with no value form one slice,
   * named by the field, after the others.
   */
  async pieFor(ctx: ReportContext, p: PieQueryDto): Promise<PieChartDto> {
    const open = p.scope === 'open' ? sql`AND NOT s.is_final` : sql``;
    const columnOrder = ctx.boardId ? (await this.db.selectFrom('board_columns').select('status_ids').where('board_id', '=', ctx.boardId).orderBy('position').execute()).flatMap((c) => c.status_ids) : [];
    const NONE: Record<string, string> = { assignee: 'Unassigned', priority: 'No priority', component: 'No component', fixVersion: 'No fix version', label: 'No labels', resolution: 'No resolution', epic: 'No epic' };
    const category = sql`CASE s.category WHEN 'todo' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END`;
    const label: Record<string, { select: RawBuilder<unknown>; join: RawBuilder<unknown>; query: (label: string, qv: string | null) => string | null }> = {
      status: { select: sql`s.name AS label, NULL AS qv, (coalesce(array_position(${columnOrder}::int[], s.id), 9999) * 10 + ${category} + s.id / 1e7)::float8 AS ord`, join: sql``, query: (l) => `status = ${q(l)}` },
      statusCategory: { select: sql`CASE s.category WHEN 'todo' THEN 'To Do' WHEN 'in_progress' THEN 'In Progress' ELSE 'Done' END AS label, NULL AS qv, ${category}::float8 AS ord`, join: sql``, query: (l) => `statusCategory = ${q(l)}` },
      assignee: { select: sql`coalesce(u.name, ${NONE.assignee}) AS label, NULL AS qv, NULL::float8 AS ord`, join: sql`LEFT JOIN users u ON u.id = i.assignee_id`, query: (l) => (l === NONE.assignee ? 'assignee IS EMPTY' : `assignee = ${q(l)}`) },
      reporter: { select: sql`coalesce(u.name, 'Unknown') AS label, NULL AS qv, NULL::float8 AS ord`, join: sql`LEFT JOIN users u ON u.id = i.reporter_id`, query: (l) => `reporter = ${q(l)}` },
      priority: { select: sql`coalesce(pr.name, ${NONE.priority}) AS label, NULL AS qv, pr.position::float8 AS ord`, join: sql`LEFT JOIN priorities pr ON pr.id = i.priority_id`, query: (l) => (l === NONE.priority ? 'priority IS EMPTY' : `priority = ${q(l)}`) },
      workType: { select: sql`t.name AS label, NULL AS qv, NULL::float8 AS ord`, join: sql``, query: (l) => `type = ${q(l)}` },
      component: { select: sql`coalesce(c.name, ${NONE.component}) AS label, NULL AS qv, NULL::float8 AS ord`, join: sql`LEFT JOIN item_components ic ON ic.work_item_id = i.id LEFT JOIN components c ON c.id = ic.component_id`, query: (l) => (l === NONE.component ? 'component IS EMPTY' : `component = ${q(l)}`) },
      fixVersion: { select: sql`coalesce(v.name, ${NONE.fixVersion}) AS label, NULL AS qv, NULL::float8 AS ord`, join: sql`LEFT JOIN item_versions iv ON iv.work_item_id = i.id AND iv.kind = 'fix' LEFT JOIN versions v ON v.id = iv.version_id`, query: (l) => (l === NONE.fixVersion ? 'fixVersion IS EMPTY' : `fixVersion = ${q(l)}`) },
      label: { select: sql`coalesce(lb, ${NONE.label}) AS label, NULL AS qv, NULL::float8 AS ord`, join: sql`LEFT JOIN LATERAL unnest(i.labels) AS lb ON true`, query: (l) => (l === NONE.label ? 'labels IS EMPTY' : `labels = ${q(l)}`) },
      resolution: { select: sql`coalesce(r.name, ${NONE.resolution}) AS label, NULL AS qv, r.position::float8 AS ord`, join: sql`LEFT JOIN resolutions r ON r.id = i.resolution_id`, query: (l) => (l === NONE.resolution ? 'resolution IS EMPTY' : `resolution = ${q(l)}`) },
      epic: {
        select: sql`coalesce(CASE WHEN pt.level = 1 THEN par.summary WHEN gp.id IS NOT NULL THEN gp.summary END, ${NONE.epic}) AS label, CASE WHEN pt.level = 1 THEN par.key WHEN gp.id IS NOT NULL THEN gp.key END AS qv, NULL::float8 AS ord`,
        join: sql`LEFT JOIN work_items par ON par.id = i.parent_id LEFT JOIN work_types pt ON pt.id = par.type_id LEFT JOIN work_items gp ON gp.id = par.parent_id AND pt.level = 0`,
        query: (_l, qv) => (qv ? `epic = ${qv}` : 'epic IS EMPTY'),
      },
    };
    const where = sql`i.deleted_at IS NULL AND i.archived_at IS NULL AND ${ctx.scope} ${open}`;
    type Row = { key: string; label: string; qv: string | null; ord?: number | null };
    let rows: Row[];
    let noneLabel = NONE[p.by] ?? null;
    let queryOf: (l: string, qv: string | null) => string | null;
    if (p.by === 'customField') {
      if (!p.customFieldId) throw ApiError.validation([{ field: 'customFieldId', message: 'Choose a custom field.' }]);
      const f = await this.db.selectFrom('custom_fields').select(['id', 'name', 'type', 'options']).where('id', '=', p.customFieldId).where('deleted_at', 'is', null).executeTakeFirst();
      if (!f) throw ApiError.validation([{ field: 'customFieldId', message: 'That field does not exist.' }]);
      const opts = new Map<number, string>(((f.options as unknown as { id: number; name: string }[]) ?? []).map((o) => [o.id, o.name]));
      const raw = await sql<{ key: string; value: unknown; uname: string | null }>`
        SELECT i.key, cv.value, u.name AS uname FROM work_items i JOIN statuses s ON s.id = i.status_id
        LEFT JOIN custom_field_values cv ON cv.work_item_id = i.id AND cv.field_id = ${f.id}::int
        LEFT JOIN users u ON jsonb_typeof(cv.value) = 'number' AND u.id = (cv.value #>> '{}')::int AND ${f.type} = 'user'
        WHERE ${where}`.execute(this.db);
      noneLabel = `No ${f.name}`;
      const optOrder = new Map<string, number>(((f.options as unknown as { id: number; name: string }[]) ?? []).map((o, i) => [o.name, i]));
      rows = raw.rows.flatMap((r) => {
        const v = r.value;
        if (v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)) return [{ key: r.key, label: noneLabel!, qv: null }];
        const one = (x: unknown): string => (f.type === 'select' || f.type === 'multiselect' ? (opts.get(Number(x)) ?? 'Removed option') : f.type === 'user' ? (r.uname ?? 'Former user') : f.type === 'checkbox' ? (x ? 'Yes' : 'No') : String(x));
        return (Array.isArray(v) ? v : [v]).map((x) => ({ key: r.key, label: one(x), qv: null, ord: optOrder.get(one(x)) ?? null }));
      });
      queryOf = (l) => (l === noneLabel ? `${q(f.name)} IS EMPTY` : f.type === 'checkbox' ? `${q(f.name)} = ${l === 'Yes' ? 'true' : 'false'}` : `${q(f.name)} = ${q(l)}`);
    } else {
      const spec = label[p.by];
      rows = (await sql<Row>`SELECT i.key, ${spec.select} FROM work_items i JOIN statuses s ON s.id = i.status_id JOIN work_types t ON t.id = i.type_id ${spec.join} WHERE ${where}`.execute(this.db)).rows;
      queryOf = spec.query;
    }
    const groups = new Map<string, { keys: string[]; count: number; qv: string | null; ord: number | null }>();
    for (const r of rows) {
      const g = groups.get(r.label) ?? { keys: [], count: 0, qv: r.qv, ord: r.ord ?? null };
      g.count++;
      if (g.keys.length < KEY_CAP) g.keys.push(r.key);
      groups.set(r.label, g);
    }
    const segments: PieSegmentDto[] = [...groups.entries()]
      .sort(([la, a], [lb, b]) => Number(la === noneLabel) - Number(lb === noneLabel) || (a.ord ?? Infinity) - (b.ord ?? Infinity) || la.localeCompare(lb, undefined, { sensitivity: 'base' }))
      .map(([l, g]) => {
        const iql = queryOf(l, g.qv);
        return { label: l, count: g.count, keys: g.keys, truncated: g.count > KEY_CAP, query: ctx.queryPrefix && iql && !iql.includes('\u0000') ? `${ctx.queryPrefix} AND ${iql}` : null };
      });
    return { meta: this.data.meta(ctx), by: p.by, total: new Set(rows.map((r) => r.key)).size, segments };
  }
}
