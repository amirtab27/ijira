import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChartArea, ChartLine, ChartPie, ChartScatter, Clock, Timer, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, unwrap, type ApiSchemas } from '../../api/client';
import { Checkbox, Select, type SelectOption } from '../../components';
import { t } from '../../i18n';
import { formatDate, formatDuration } from '../../lib/format';
import type { Board } from '../board/data';
import { BarChart } from './chart/BarChart';
import { DonutChart, type Slice } from './chart/DonutChart';
import { ScatterChart, type Dot } from './chart/ScatterChart';
import { ChartFrame, DrillCell, Legend, StatTile } from './chart/parts';
import { XYChart, type XYSeries } from './chart/XYChart';
import type { DrillTarget } from './chart/ChartSurface';
import { ReportBanners, ReportEmpty, ReportPage, useDrill, useParam } from './common';
import { SprintSelect, usePeriod } from './pickers';
import { useReportSprints } from './data';
import { dayLabel, plain, shortDay } from './units';
import styles from './reports.module.css';

const drillOf = (title: string, keys: string[], count?: number, query?: string | null): DrillTarget => ({ title, keys, count: count ?? keys.length, query });

function useRefresh(board: Board) {
  const queryClient = useQueryClient();
  return () => void queryClient.invalidateQueries({ queryKey: ['reports', board.id] });
}
const pq = (q: { days?: number; from?: string; to?: string }) => q;

/** Cumulative flow (general-reports.md 1): work items in each column over time, stacked, last column at the bottom. */
export function CumulativeFlowPage({ board }: { board: Board }) {
  const period = usePeriod(30);
  const [hidden, setHidden] = useState<string[]>([]);
  const refresh = useRefresh(board);
  const report = useQuery({ queryKey: ['reports', board.id, 'cfd', period.query], enabled: period.ready, retry: false, queryFn: () => unwrap(api.GET('/api/v1/boards/{id}/reports/cumulative-flow', { params: { path: { id: board.id }, query: pq(period.query) } })) });
  const d = report.data;
  const { open, panel } = useDrill('items');
  const cols = d?.columns ?? [];
  const pts = d?.points ?? [];
  const color = (i: number): string => (i === cols.length - 1 ? 'var(--color-chart-done)' : cols.length === 3 ? (i === 0 ? 'var(--color-chart-todo)' : 'var(--color-chart-in-progress)') : `var(--color-chart-series-${(i % 6) + 1})`);
  // Series from the last column up, so the last column is the bottom band.
  const order = cols.map((c, i) => ({ c, i })).reverse().filter(({ c }) => !hidden.includes(String(c.id)));
  const bandDrill = (pi: number, ci: number): DrillTarget | undefined => {
    const count = pts[pi]?.counts[ci] ?? 0;
    const date = pts[pi]?.date;
    if (!count || !date) return undefined;
    const col = cols[ci];
    return {
      title: t('reports.bandTitle', { column: col.name, date: dayLabel(date) }), count, loadKey: `${board.id}:${date}:${col.id}`,
      load: async () => { const r = await unwrap(api.GET('/api/v1/boards/{id}/reports/cumulative-flow/items', { params: { path: { id: board.id }, query: { date, columnId: col.id } } })); return { keys: r.keys, count: r.count, truncated: r.truncated }; },
    };
  };
  const series: XYSeries[] = order.map(({ c, i }) => ({ id: String(c.id), name: c.name, color: color(i), values: pts.map((p) => p.counts[i] ?? 0), format: (v) => String(Math.round(v)), drill: (pi) => bandDrill(pi, i) }));
  const lastP = pts[pts.length - 1];
  const total = lastP ? lastP.counts.reduce((a, b) => a + b, 0) : 0;
  const doneN = lastP ? lastP.counts[cols.length - 1] ?? 0 : 0;
  const middle = cols.slice(1, -1).map((_, k) => k + 1);
  const avgWip = pts.length && middle.length ? pts.reduce((a, p) => a + middle.reduce((x, k) => x + (p.counts[k] ?? 0), 0), 0) / pts.length : 0;
  const summary = t('reports.cfdSummary', { range: period.label, total, done: doneN });
  return (
    <ReportPage board={board} current="cumulative-flow">
      <ChartFrame
        id="cfd" title={t('reports.name_cumulative_flow')} subtitle={t('reports.cfdSubtitle', { range: period.label })} options={period.control} onRefresh={refresh} refreshing={report.isFetching && !report.isPending}
        state={report.isPending ? 'loading' : report.isError ? 'error' : pts.length === 0 || total === 0 ? { empty: <ReportEmpty icon={ChartArea} title={t('reports.nothingForPeriod')} body={t('reports.cfdEmpty')} /> } : 'ready'} onRetry={() => void report.refetch()}
        banners={<><ReportBanners board={board} meta={d?.meta} /><p className={styles.sentence}>{t('reports.cfdColumnsNote')}</p></>}
        tiles={<><StatTile value={total} label={t('reports.tileItems')} /><StatTile value={total - doneN} label={t('reports.tileNotDone')} /><StatTile value={doneN} label={t('reports.tileDone')} /><StatTile value={plain('items', Math.round(avgWip * 10) / 10)} label={t('reports.avgWip')} /></>}
        plot={<XYChart labelledBy="cfd-title" summary={summary} xs={pts.map((p) => ({ key: p.date, label: shortDay(p.date), title: dayLabel(p.date) }))} series={series} stacked yTitle={t('reports.axisItems')} tickFormat={(v) => String(Math.round(v))} height={360} onDrill={open} />}
        legend={<Legend items={[...cols].reverse().map((c, k) => ({ id: String(c.id), name: c.name, color: color(cols.length - 1 - k), pressed: !hidden.includes(String(c.id)), onToggle: () => setHidden((h) => (h.includes(String(c.id)) ? h.filter((x) => x !== String(c.id)) : [...h, String(c.id)])) }))} />}
        tableCaption={summary}
        columns={[{ key: 'date', header: t('reports.colDate') }, ...cols.map((c) => ({ key: `c${c.id}`, header: c.name, align: 'end' as const })), { key: 'total', header: t('reports.total'), align: 'end' }]}
        rows={pts.map((p, pi) => ({ date: dayLabel(p.date), ...Object.fromEntries(cols.map((c, i) => [`c${c.id}`, <DrillCell key={c.id} value={String(p.counts[i] ?? 0)} target={bandDrill(pi, i)} onDrill={open} />])), total: String(p.counts.reduce((a, b) => a + b, 0)) }))}
      />
      {panel}
    </ReportPage>
  );
}

const DAY = 1440;
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const sd = (a: number[]) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };

/** Control chart (general-reports.md 2): cycle time of each work item resolved in the period. */
export function ControlChartPage({ board }: { board: Board }) {
  const period = usePeriod(30);
  const [rollingOn, setRolling] = useParam('rolling');
  const showRolling = rollingOn !== '0';
  const refresh = useRefresh(board);
  const report = useQuery({ queryKey: ['reports', board.id, 'control', period.query], enabled: period.ready, retry: false, queryFn: () => unwrap(api.GET('/api/v1/boards/{id}/reports/control-chart', { params: { path: { id: board.id }, query: pq(period.query) } })) });
  const d = report.data;
  const { open, panel } = useDrill('items');
  const items = useMemo(() => (d?.items ?? []).filter((i) => i.cycleMinutes !== null).map((i) => ({ ...i, days: (i.cycleMinutes as number) / DAY, at: Date.parse(i.resolvedAt) })), [d]);
  const dots: Dot[] = items.map((i) => ({ key: i.key, t: i.at, y: i.days, title: `${i.key} ${i.summary}`, value: t('reports.daysValue', { value: (Math.round(i.days * 10) / 10).toString() }), drill: { title: i.key, count: 1, single: i.key } }));
  const days = items.map((i) => i.days);
  const rolling = items.map((_, i) => { const w = days.slice(Math.max(0, i - 4), i + 1); return { t: items[i].at, y: mean(w), lo: Math.max(0, mean(w) - sd(w)), hi: mean(w) + sd(w) }; });
  const to = Date.now();
  const spanDays = 'days' in period.query ? (period.query.days as number) : Math.max(1, (Date.parse(period.query.to as string) - Date.parse(period.query.from as string)) / 86400000);
  const from = 'from' in period.query ? Date.parse(period.query.from as string) : to - spanDays * 86400000;
  const end = 'to' in period.query ? Date.parse(period.query.to as string) + 86400000 : to;
  const avg = d?.meanCycleMinutes != null ? d.meanCycleMinutes / DAY : null;
  const dd = (v: number | null | undefined) => (v === null || v === undefined ? '–' : (Math.round((v / DAY) * 10) / 10).toString());
  const summary = t('reports.controlSummary', { range: period.label, count: items.length, average: dd(d?.meanCycleMinutes) });
  const keys = items.map((i) => i.key);
  return (
    <ReportPage board={board} current="control-chart">
      <ChartFrame
        id="control" title={t('reports.name_control_chart')} subtitle={t('reports.controlSubtitle', { range: period.label.toLowerCase() })} onRefresh={refresh} refreshing={report.isFetching && !report.isPending}
        options={<>{period.control}<Checkbox label={t('reports.showRolling')} checked={showRolling} onCheckedChange={(v) => setRolling(v === true ? null : '0')} /></>}
        state={report.isPending ? 'loading' : report.isError ? 'error' : items.length === 0 ? { empty: <ReportEmpty icon={ChartScatter} title={t('reports.nothingResolved')} body={t('reports.nothingResolvedBody')} /> } : 'ready'} onRetry={() => void report.refetch()}
        banners={<><ReportBanners board={board} meta={d?.meta} />{d?.truncated && <p className={styles.sentence}>{t('reports.recent1000')}</p>}</>}
        tiles={<><StatTile value={items.length} label={t('reports.resolved')} onClick={keys.length ? () => open(drillOf(t('reports.resolved'), keys)) : undefined} /><StatTile value={t('reports.daysValue', { value: dd(d?.meanCycleMinutes) })} label={t('reports.average')} /><StatTile value={t('reports.daysValue', { value: dd(d?.medianCycleMinutes) })} label={t('reports.median')} /><StatTile value={items.length > 1 ? t('reports.daysValue', { value: dd(d?.stdDevCycleMinutes) }) : '–'} label={t('reports.stdDev')} /></>}
        plot={<ScatterChart labelledBy="control-title" summary={summary} dots={dots} from={Math.min(from, ...items.map((i) => i.at))} to={Math.max(end, ...items.map((i) => i.at))} yTitle={t('reports.axisDays')} tickFormat={(v) => String(Math.round(v * 10) / 10)} average={avg} averageLabel={t('reports.averageLabel', { value: dd(d?.meanCycleMinutes) })} rolling={showRolling && items.length > 1 ? rolling : undefined} band={showRolling && items.length > 1 ? rolling.map((r) => ({ t: r.t, lo: r.lo, hi: r.hi })) : null} xLabel={(v) => shortDay(new Date(v).toISOString().slice(0, 10))} onDrill={open} />}
        legend={<Legend items={[{ id: 'd', name: t('reports.workItem'), color: 'var(--color-chart-single)' }, { id: 'a', name: t('reports.average'), color: 'var(--color-chart-guideline)', shape: 'dashed' }, ...(showRolling ? [{ id: 'r', name: t('reports.rolling'), color: 'var(--color-chart-series-2)', shape: 'line' as const }] : [])]} />}
        tableCaption={summary}
        columns={[{ key: 'resolved', header: t('reports.colResolved') }, { key: 'key', header: t('reports.colKey') }, { key: 'summary', header: t('reports.colSummary') }, { key: 'cycle', header: t('reports.colCycleDays'), align: 'end' }]}
        rows={items.map((i) => ({ resolved: formatDate(i.resolvedAt), key: <Link to={`/browse/${i.key}`}>{i.key}</Link>, summary: i.summary, cycle: (Math.round(i.days * 10) / 10).toString() }))}
      />
      {panel}
    </ReportPage>
  );
}

/** Created vs resolved (general-reports.md 3). */
export function CreatedVsResolvedPage({ board }: { board: Board }) {
  const period = usePeriod(30);
  const [group, setGroup] = useParam('by');
  const [cumulativeParam, setCumulative] = useParam('cumulative');
  const cumulative = cumulativeParam === '1';
  const days = 'days' in period.query ? (period.query.days as number) : 91;
  const groupBy = (['day', 'week', 'month'].includes(group ?? '') ? group : days <= 30 ? 'day' : 'week') as 'day' | 'week' | 'month';
  const refresh = useRefresh(board);
  const report = useQuery({ queryKey: ['reports', board.id, 'cvr', period.query, groupBy], enabled: period.ready, retry: false, queryFn: () => unwrap(api.GET('/api/v1/boards/{id}/reports/created-vs-resolved', { params: { path: { id: board.id }, query: { ...pq(period.query), groupBy } } })) });
  const d = report.data;
  const { open, panel } = useDrill('items');
  const pts = d?.points ?? [];
  const run = (f: (p: (typeof pts)[number]) => number) => { let a = 0; return pts.map((p) => { a += f(p); return a; }); };
  const cumC = run((p) => p.created);
  const cumR = run((p) => p.resolved);
  const vc = cumulative ? cumC : pts.map((p) => p.created);
  const vr = cumulative ? cumR : pts.map((p) => p.resolved);
  const label = (date: string) => (groupBy === 'week' ? t('reports.weekOf', { date: shortDay(date) }) : groupBy === 'month' ? new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`)) : shortDay(date));
  const created = pts.reduce((a, p) => a + p.created, 0);
  const resolved = pts.reduce((a, p) => a + p.resolved, 0);
  const diff = created - resolved;
  const series: XYSeries[] = [
    { id: 'created', name: t('reports.created'), color: 'var(--color-chart-series-2)', marker: 'circle', values: vc, format: (v) => String(Math.round(v)), drill: (i) => (pts[i].createdKeys.length ? drillOf(t('reports.createdIn', { period: label(pts[i].date) }), pts[i].createdKeys, pts[i].created) : undefined), endLabel: pts.length ? `${vc[vc.length - 1]}` : undefined },
    { id: 'resolved', name: t('reports.resolvedWord'), color: 'var(--color-chart-done)', marker: 'square', values: vr, format: (v) => String(Math.round(v)), drill: (i) => (pts[i].resolvedKeys.length ? drillOf(t('reports.resolvedIn', { period: label(pts[i].date) }), pts[i].resolvedKeys, pts[i].resolved) : undefined), endLabel: pts.length ? `${vr[vr.length - 1]}` : undefined },
  ];
  const summary = t('reports.cvrSummary', { range: period.label, created, resolved });
  const groupOpts: SelectOption[] = ['day', 'week', 'month'].map((g) => ({ value: g, label: t(`reports.group_${g}` as 'reports.group_day') }));
  return (
    <ReportPage board={board} current="created-vs-resolved">
      <ChartFrame
        id="cvr" title={t('reports.name_created_vs_resolved')} subtitle={t('reports.cvrSubtitle', { by: t(`reports.by_${groupBy}` as 'reports.by_day'), range: period.label })} onRefresh={refresh} refreshing={report.isFetching && !report.isPending}
        options={<>{period.control}<Select className={styles.optionW160} label={t('reports.groupBy')} options={groupOpts} value={groupOpts.find((o) => o.value === groupBy) ?? null} onChange={(o) => { if (o) setGroup(o.value); }} /><Checkbox label={t('reports.showCumulative')} checked={cumulative} onCheckedChange={(v) => setCumulative(v === true ? '1' : null)} /></>}
        state={report.isPending ? 'loading' : report.isError ? 'error' : created + resolved === 0 ? { empty: <ReportEmpty icon={ChartLine} title={t('reports.noActivity')} body={t('reports.noActivityBody')} /> } : 'ready'} onRetry={() => void report.refetch()}
        banners={<ReportBanners board={board} meta={d?.meta} />}
        tiles={<><StatTile value={created} label={t('reports.created')} onClick={created ? () => open(drillOf(t('reports.created'), [...new Set(pts.flatMap((p) => p.createdKeys))], created)) : undefined} /><StatTile value={resolved} label={t('reports.resolvedWord')} onClick={resolved ? () => open(drillOf(t('reports.resolvedWord'), [...new Set(pts.flatMap((p) => p.resolvedKeys))], resolved)) : undefined} /><StatTile value={diff === 0 ? t('reports.equal') : t(diff > 0 ? 'reports.moreCreated' : 'reports.moreResolved', { count: Math.abs(diff) })} label={t('reports.difference')} /></>}
        plot={<XYChart labelledBy="cvr-title" summary={summary} xs={pts.map((p) => ({ key: p.date, label: label(p.date), title: label(p.date) }))} series={series} yTitle={t('reports.axisItems')} tickFormat={(v) => String(Math.round(v))} height={360} onDrill={open} endLabelSpace={40} />}
        legend={<Legend items={[{ id: 'c', name: t('reports.created'), color: 'var(--color-chart-series-2)', shape: 'line' }, { id: 'r', name: t('reports.resolvedWord'), color: 'var(--color-chart-done)', shape: 'line' }]} />}
        tableCaption={summary}
        columns={[{ key: 'period', header: t('reports.colPeriod') }, { key: 'created', header: t('reports.created'), align: 'end' }, { key: 'resolved', header: t('reports.resolvedWord'), align: 'end' }, { key: 'diff', header: t('reports.difference'), align: 'end' }, ...(cumulative ? [{ key: 'cc', header: t('reports.createdTotal'), align: 'end' as const }, { key: 'cr', header: t('reports.resolvedTotal'), align: 'end' as const }] : [])]}
        rows={pts.map((p, i) => ({ period: label(p.date), created: <DrillCell value={String(p.created)} target={p.createdKeys.length ? drillOf(t('reports.createdIn', { period: label(p.date) }), p.createdKeys, p.created) : undefined} onDrill={open} />, resolved: <DrillCell value={String(p.resolved)} target={p.resolvedKeys.length ? drillOf(t('reports.resolvedIn', { period: label(p.date) }), p.resolvedKeys, p.resolved) : undefined} onDrill={open} />, diff: String(p.created - p.resolved), cc: String(cumC[i]), cr: String(cumR[i]) }))}
      />
      {panel}
    </ReportPage>
  );
}

/** Average age (general-reports.md 4). */
export function AverageAgePage({ board }: { board: Board }) {
  const period = usePeriod(90, [30, 90, 180, 365]);
  const [group, setGroup] = useParam('by');
  const groupBy = group === 'month' ? 'month' : 'week';
  const refresh = useRefresh(board);
  const report = useQuery({ queryKey: ['reports', board.id, 'age', period.query, groupBy], enabled: period.ready, retry: false, queryFn: () => unwrap(api.GET('/api/v1/boards/{id}/reports/average-age', { params: { path: { id: board.id }, query: { ...pq(period.query), groupBy } } })) });
  const d = report.data;
  const { open, panel } = useDrill('items');
  const pts = d?.points ?? [];
  const last = pts[pts.length - 1];
  const label = (date: string) => (groupBy === 'month' ? new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`)) : shortDay(date));
  const r1 = (v: number) => (Math.round(v * 10) / 10).toString();
  const summary = t('reports.ageSummary', { range: period.label, now: last?.averageDays == null ? '–' : r1(last.averageDays), open: last?.openCount ?? 0 });
  const groupOpts: SelectOption[] = ['week', 'month'].map((g) => ({ value: g, label: t(`reports.group_${g}` as 'reports.group_week') }));
  return (
    <ReportPage board={board} current="average-age">
      <ChartFrame
        id="age" title={t('reports.name_average_age')} subtitle={t('reports.ageSubtitle', { by: t(`reports.by_${groupBy}` as 'reports.by_week') })} onRefresh={refresh} refreshing={report.isFetching && !report.isPending}
        options={<>{period.control}<Select className={styles.optionW160} label={t('reports.groupBy')} options={groupOpts} value={groupOpts.find((o) => o.value === groupBy) ?? null} onChange={(o) => { if (o) setGroup(o.value); }} /></>}
        state={report.isPending ? 'loading' : report.isError ? 'error' : pts.every((p) => p.openCount === 0) ? { empty: <ReportEmpty icon={Timer} title={t('reports.nothingUnresolved')} body={t('reports.nothingUnresolvedBody')} /> } : 'ready'} onRetry={() => void report.refetch()}
        banners={<ReportBanners board={board} meta={d?.meta} />}
        tiles={<><StatTile value={last?.averageDays == null ? '–' : t('reports.daysValue', { value: r1(last.averageDays) })} label={t('reports.ageNow')} /><StatTile value={last?.openCount ?? 0} label={t('reports.unresolved')} /></>}
        plot={<BarChart labelledBy="age-title" summary={summary} yTitle={t('reports.axisDays')} tickFormat={(v) => String(Math.round(v))} categories={pts.map((p) => ({ key: p.date, label: label(p.date), title: label(p.date) }))} series={[{ id: 'age', name: t('reports.averageAge'), color: 'var(--color-chart-single)', values: pts.map((p) => p.averageDays ?? 0), format: (v) => t('reports.daysValue', { value: r1(v) }), tipLabel: pts.length <= 12 }]} onDrill={open} />}
        tableCaption={summary}
        columns={[{ key: 'period', header: t('reports.colPeriodEnding') }, { key: 'age', header: t('reports.colAverageAgeDays'), align: 'end' }, { key: 'open', header: t('reports.unresolved'), align: 'end' }]}
        rows={pts.map((p, i) => ({ period: i === pts.length - 1 ? `${label(p.date)} (${t('reports.now')})` : label(p.date), age: p.averageDays == null ? '–' : r1(p.averageDays), open: String(p.openCount) }))}
      />
      {panel}
    </ReportPage>
  );
}

/** Time tracking report (general-reports.md 5): the table is always shown and is the data alternative. */
export function TimeTrackingPage({ board }: { board: Board }) {
  const period = usePeriod(30);
  const refresh = useRefresh(board);
  const report = useQuery({ queryKey: ['reports', board.id, 'time', period.query], enabled: period.ready, retry: false, queryFn: () => unwrap(api.GET('/api/v1/boards/{id}/reports/time-tracking', { params: { path: { id: board.id }, query: pq(period.query) } })) });
  const d = report.data;
  const items = d?.items ?? [];
  const h = (m: number) => `${plain('minutes', m)}`;
  const over = d ? d.totalSpentInPeriodMinutes + d.totalRemainingMinutes - d.totalOriginalMinutes : 0;
  const top = [...items].sort((a, b) => Math.abs(b.spentMinutes + (b.remainingMinutes ?? 0) - (b.originalMinutes ?? 0)) - Math.abs(a.spentMinutes + (a.remainingMinutes ?? 0) - (a.originalMinutes ?? 0))).slice(0, 10);
  const summary = d ? t('reports.timeSummary', { range: period.label, spent: formatDuration(d.totalSpentInPeriodMinutes), original: formatDuration(d.totalOriginalMinutes), remaining: formatDuration(d.totalRemainingMinutes) }) : '';
  return (
    <ReportPage board={board} current="time-tracking">
      <ChartFrame
        id="time" title={t('reports.name_time_tracking')} subtitle={t('reports.timeSubtitle', { range: period.label })} options={period.control} onRefresh={refresh} refreshing={report.isFetching && !report.isPending} noTable
        state={report.isPending ? 'loading' : report.isError ? 'error' : items.length === 0 ? { empty: <ReportEmpty icon={Clock} title={t('reports.noTimeTracked')} body={t('reports.noTimeTrackedBody')} /> } : 'ready'} onRetry={() => void report.refetch()}
        banners={<><ReportBanners board={board} meta={d?.meta} />{d?.truncated && <p className={styles.sentence}>{t('reports.truncated200')}</p>}</>}
        tiles={d && (<><StatTile value={formatDuration(d.totalOriginalMinutes)} label={t('reports.originalEstimate')} /><StatTile value={formatDuration(d.totalSpentInPeriodMinutes)} label={t('reports.timeSpentInPeriod')} /><StatTile value={formatDuration(d.totalRemainingMinutes)} label={t('reports.timeRemaining')} /><StatTile value={over === 0 ? t('reports.onEstimate') : t(over > 0 ? 'reports.over' : 'reports.under', { value: formatDuration(Math.abs(over)) })} label={t('reports.againstEstimate')} /></>)}
        plot={<BarChart labelledBy="time-title" summary={summary} horizontal stacked labelWidth={120} yTitle={t('reports.axisHours')} tickFormat={(v) => String(Math.round(v * 10) / 10)}
          categories={top.map((i) => ({ key: i.key, label: i.key, title: `${i.key} ${i.summary}` }))}
          series={[{ id: 'spent', name: t('reports.spent'), color: 'var(--color-chart-done)', values: top.map((i) => i.spentMinutes / 60), format: (v) => `${Math.round(v * 10) / 10}h` }, { id: 'remaining', name: t('reports.timeRemaining'), color: 'var(--color-chart-in-progress)', values: top.map((i) => (i.remainingMinutes ?? 0) / 60), format: (v) => `${Math.round(v * 10) / 10}h` }]}
          marks={top.map((i) => (i.originalMinutes === null ? null : i.originalMinutes / 60))} onDrill={() => {}} />}
        legend={<Legend items={[{ id: 's', name: t('reports.spent'), color: 'var(--color-chart-done)' }, { id: 'r', name: t('reports.timeRemaining'), color: 'var(--color-chart-in-progress)' }, { id: 'o', name: t('reports.originalEstimate'), color: 'var(--color-text-primary)', shape: 'line' }]} />}
        notes={<p className={styles.subtitle}>{t('reports.largestDifference', { n: top.length, m: items.length })}</p>}
        tableCaption={summary}
        columns={[{ key: 'item', header: t('reports.colWorkItem') }, { key: 'original', header: t('reports.originalEstimate'), align: 'end' }, { key: 'spent', header: t('reports.timeSpent'), align: 'end' }, { key: 'inPeriod', header: t('reports.timeSpentInPeriod'), align: 'end' }, { key: 'remaining', header: t('reports.timeRemaining'), align: 'end' }, { key: 'accuracy', header: t('reports.againstEstimate'), align: 'end' }]}
        rows={[...items.map((i) => ({ item: <><Link to={`/browse/${i.key}`}>{i.key}</Link> {i.summary}</>, original: i.originalMinutes === null ? '–' : formatDuration(i.originalMinutes), spent: formatDuration(i.spentMinutes), inPeriod: formatDuration(i.spentInPeriodMinutes), remaining: i.remainingMinutes === null ? '–' : formatDuration(i.remainingMinutes), accuracy: i.accuracy === null ? '–' : `${Math.round(i.accuracy * 100)}%` })),
          ...(d ? [{ item: <strong>{t('reports.total')}</strong>, original: formatDuration(d.totalOriginalMinutes), spent: '', inPeriod: formatDuration(d.totalSpentInPeriodMinutes), remaining: formatDuration(d.totalRemainingMinutes), accuracy: '' }] : [])]}
      />
      <span className="sr-only">{h(0)}</span>
    </ReportPage>
  );
}

/** User workload (general-reports.md 6): open work per assignee, busiest first, Unassigned last. */
export function WorkloadPage({ board }: { board: Board }) {
  const [measure, setMeasure] = useParam('measure');
  const byEstimate = measure === 'estimate';
  const refresh = useRefresh(board);
  const scrum = board.type === 'scrum';
  const [sprintParam, setSprintParam] = useParam('sprint');
  const sprints = useReportSprints(board.id, scrum);
  const sprintId = scrum && sprintParam ? Number(sprintParam) : undefined;
  const report = useQuery({ queryKey: ['reports', board.id, 'workload', sprintId ?? null], retry: false, queryFn: () => unwrap(api.GET('/api/v1/boards/{id}/reports/workload', { params: { path: { id: board.id }, query: sprintId ? { sprintId } : {} } })) });
  const d = report.data;
  const { open, panel } = useDrill('items');
  const rows = useMemo(() => {
    const all = d?.rows ?? [];
    const value = (r: (typeof all)[number]) => (byEstimate ? r.remainingMinutes / 60 : r.openCount);
    const people = all.filter((r) => r.userId !== null).sort((a, b) => value(b) - value(a));
    const un = all.find((r) => r.userId === null);
    const top = people.slice(0, 15);
    const rest = people.slice(15);
    return { list: [...top, ...(un ? [un] : [])], rest, value };
  }, [d, byEstimate]);
  const fmt = (v: number) => (byEstimate ? `${Math.round(v * 10) / 10}h` : String(Math.round(v)));
  const total = (d?.rows ?? []).reduce((a, r) => a + r.openCount, 0);
  const unassigned = (d?.rows ?? []).find((r) => r.userId === null)?.openCount ?? 0;
  const summary = t('reports.workloadSummary', { people: (d?.rows ?? []).filter((r) => r.userId !== null).length, open: total });
  const measureOpts: SelectOption[] = [{ value: 'items', label: t('reports.measureItems') }, { value: 'estimate', label: t('reports.measureEstimate') }];
  const all = d?.rows ?? [];
  return (
    <ReportPage board={board} current="user-workload">
      <ChartFrame
        id="workload" title={t('reports.name_user_workload')} subtitle={t(byEstimate ? 'reports.workloadSubtitleEstimate' : 'reports.workloadSubtitle')} onRefresh={refresh} refreshing={report.isFetching && !report.isPending}
        options={<><Select className={styles.optionW200} label={t('reports.measure')} options={measureOpts} value={measureOpts.find((o) => o.value === (byEstimate ? 'estimate' : 'items')) ?? null} onChange={(o) => { if (o) setMeasure(o.value === 'items' ? null : o.value); }} />
          {scrum && <Select className={styles.optionW200} label={t('reports.include')} options={[{ value: 'all', label: t('reports.includeAll') }, { value: 'sprint', label: t('reports.includeSprint') }]} value={sprintId ? { value: 'sprint', label: t('reports.includeSprint') } : { value: 'all', label: t('reports.includeAll') }} onChange={(o) => { if (!o) return; if (o.value === 'all') setSprintParam(null); else if (sprints.data?.[0]) setSprintParam(String(sprints.data[0].id)); }} />}
          {scrum && sprintId && sprints.data && <SprintSelect sprints={sprints.data} value={sprintId} onChange={(id) => setSprintParam(String(id))} />}</>}
        state={report.isPending ? 'loading' : report.isError ? 'error' : all.length === 0 ? { empty: <ReportEmpty icon={Users} title={t('reports.noOpenWork')} body={t('reports.noOpenWorkBody')} /> } : 'ready'} onRetry={() => void report.refetch()}
        banners={<ReportBanners board={board} meta={d?.meta} />}
        tiles={<><StatTile value={all.filter((r) => r.userId !== null).length} label={t('reports.peopleWithWork')} /><StatTile value={total} label={t('reports.openItems')} /><StatTile value={unassigned} label={t('reports.unassignedItems')} onClick={unassigned ? () => open(drillOf(t('reports.unassignedItems'), all.find((r) => r.userId === null)?.keys ?? [], unassigned)) : undefined} /></>}
        plot={<BarChart labelledBy="workload-title" summary={summary} horizontal labelWidth={200} yTitle={byEstimate ? t('reports.axisHours') : t('reports.axisItems')} tickFormat={(v) => fmt(v)}
          categories={[...rows.list.map((r) => ({ key: String(r.userId ?? 'none'), label: r.userId === null ? t('reports.unassigned') : r.name, title: r.userId === null ? t('reports.unassigned') : r.name })), ...(rows.rest.length ? [{ key: 'other', label: t('reports.otherPeople', { count: rows.rest.length }), title: t('reports.otherPeople', { count: rows.rest.length }) }] : [])]}
          series={[{ id: 'open', name: t('reports.openWork'), color: 'var(--color-chart-single)', values: [...rows.list.map((r) => rows.value(r)), ...(rows.rest.length ? [rows.rest.reduce((a, r) => a + rows.value(r), 0)] : [])], format: fmt, drill: (i) => { const r = rows.list[i]; return r ? drillOf(r.userId === null ? t('reports.unassigned') : r.name, r.keys, r.openCount) : drillOf(t('reports.otherPeople', { count: rows.rest.length }), rows.rest.flatMap((x) => x.keys)); } }]} onDrill={open} />}
        tableCaption={summary}
        columns={[{ key: 'person', header: t('reports.colPerson') }, { key: 'open', header: t('reports.openWork'), align: 'end' }, { key: 'remaining', header: `${t('reports.timeRemaining')} (${t('reports.unitHours')})`, align: 'end' }, { key: 'points', header: t('reports.storyPoints'), align: 'end' }, { key: 'un', header: t('reports.unestimated'), align: 'end' }]}
        rows={all.map((r) => ({ person: r.userId === null ? t('reports.unassigned') : r.name, open: <DrillCell value={String(r.openCount)} target={r.keys.length ? drillOf(r.userId === null ? t('reports.unassigned') : r.name, r.keys, r.openCount) : undefined} onDrill={open} />, remaining: plain('minutes', r.remainingMinutes), points: String(r.storyPoints), un: String(r.unestimated) }))}
      />
      {panel}
    </ReportPage>
  );
}

const PIE_FIELDS: Array<ApiSchemas['PieField']> = ['status', 'statusCategory', 'assignee', 'priority', 'workType', 'reporter', 'resolution', 'component', 'fixVersion', 'label', 'epic'];
const MULTI = ['component', 'fixVersion', 'label'];

/** Pie chart (general-reports.md 7): a donut and a list that doubles as the legend. */
export function PieChartPage({ board }: { board: Board }) {
  const [byParam, setBy] = useParam('by');
  const by = (PIE_FIELDS.includes(byParam as ApiSchemas['PieField']) ? byParam : 'status') as ApiSchemas['PieField'];
  const [doneParam, setDone] = useParam('done');
  const includeDone = doneParam !== '0';
  const [activeKey, setActive] = useState<string | null>(null);
  const refresh = useRefresh(board);
  const report = useQuery({ queryKey: ['reports', board.id, 'pie', by, includeDone], retry: false, queryFn: () => unwrap(api.GET('/api/v1/boards/{id}/reports/pie-chart', { params: { path: { id: board.id }, query: { by, scope: includeDone ? 'all' : 'open' } } })) });
  const d = report.data;
  const { open, panel } = useDrill('items');
  const segs = d?.segments ?? [];
  const field = t(`reports.field_${by}` as 'reports.field_status');
  const shown = segs.length > 7 ? segs.slice(0, 7) : segs;
  const other = segs.length > 7 ? segs.slice(7) : [];
  const slices: Slice[] = [
    ...shown.map((s, i) => ({ key: s.label, label: s.label, count: s.count, color: `var(--color-chart-series-${i + 1})`, share: `${d?.total ? Math.round((s.count / d.total) * 100) : 0}%`, drill: s.keys.length || s.query ? ({ title: s.label, keys: s.keys, query: s.truncated ? s.query : null, count: s.count } as DrillTarget) : undefined })),
    ...(other.length ? [{ key: '__other', label: t('reports.otherGroups', { count: other.length }), count: other.reduce((a, s) => a + s.count, 0), color: 'var(--color-chart-other)', share: `${d?.total ? Math.round((other.reduce((a, s) => a + s.count, 0) / d.total) * 100) : 0}%`, drill: { title: t('reports.otherGroups', { count: other.length }), keys: other.flatMap((s) => s.keys), count: other.reduce((a, s) => a + s.count, 0) } as DrillTarget }] : []),
  ];
  const sum = slices.reduce((a, s) => a + s.count, 0);
  const byOpts: SelectOption[] = PIE_FIELDS.map((f) => ({ value: f, label: t(`reports.field_${f}` as 'reports.field_status') }));
  const summary = t('reports.pieSummary', { field, total: d?.total ?? 0, groups: segs.length });
  return (
    <ReportPage board={board} current="pie-chart">
      <ChartFrame
        id="pie" title={t('reports.pieTitle', { field })} subtitle={t('reports.pieSubtitle', { field })} onRefresh={refresh} refreshing={report.isFetching && !report.isPending}
        options={<><Select className={styles.optionW200} label={t('reports.groupBy')} options={byOpts} value={byOpts.find((o) => o.value === by) ?? null} onChange={(o) => { if (o) setBy(o.value === 'status' ? null : o.value); }} /><Checkbox label={t('reports.includeDone')} checked={includeDone} onCheckedChange={(v) => setDone(v === true ? null : '0')} /></>}
        state={report.isPending ? 'loading' : report.isError ? 'error' : (d?.total ?? 0) === 0 ? { empty: <ReportEmpty icon={ChartPie} title={t('reports.noPieItems')} body={t('reports.noPieItemsBody')} /> } : 'ready'} onRetry={() => void report.refetch()}
        banners={<><ReportBanners board={board} meta={d?.meta} />{MULTI.includes(by) && <p className={styles.sentence}>{t('reports.multiValued')}</p>}</>}
        tiles={<><StatTile value={d?.total ?? 0} label={t('reports.tileItems')} /><StatTile value={segs.length} label={t('reports.groups')} /></>}
        plot={(
          <div className={styles.pieLayout}>
            <DonutChart labelledBy="pie-title" summary={summary} slices={slices} total={sum} centerLabel={t('reports.axisItems').toLowerCase()} onDrill={open} activeKey={activeKey} />
            <ul className={styles.pieList} aria-label={t('reports.legend')}>
              {slices.map((s) => (
                <li key={s.key}>
                  <button type="button" className={styles.pieEntry} onMouseEnter={() => setActive(s.key)} onMouseLeave={() => setActive(null)} onFocus={() => setActive(s.key)} onBlur={() => setActive(null)} onClick={() => s.drill && open(s.drill)}>
                    <span className={styles.swatch} style={{ background: s.color }} aria-hidden="true" />{s.label}<span className={styles.pieCount}>{s.count} ({s.share})</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        tableCaption={summary}
        columns={[{ key: 'f', header: field }, { key: 'n', header: t('reports.tileItems'), align: 'end' }, { key: 's', header: t('reports.share'), align: 'end' }]}
        rows={[...slices.map((s) => ({ f: s.label, n: <DrillCell value={String(s.count)} target={s.drill} onDrill={open} />, s: s.share })), { f: <strong>{t('reports.total')}</strong>, n: String(d?.total ?? 0), s: '' }]}
      />
      {panel}
    </ReportPage>
  );
}

