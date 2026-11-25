import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChartLine, ChartColumn, History } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, unwrap, type ApiSchemas } from '../../api/client';
import { Button, MessageBanner, Select, Skeleton, Tag, TextField } from '../../components';
import { t } from '../../i18n';
import { formatDate, formatDateRange, formatDateTime } from '../../lib/format';
import type { Board } from '../board/data';
import { boardUrl } from '../board/data';
import { BarChart } from './chart/BarChart';
import { ChartFrame, DataTable, DrillCell, Legend, StatTile } from './chart/parts';
import { XYChart, type XYMarker, type XYSeries } from './chart/XYChart';
import type { DrillTarget } from './chart/ChartSurface';
import { ReportBanners, ReportEmpty, ReportPage, reportsBase, useDrill, useParam } from './common';
import { useReportSprints } from './data';
import { SprintSelect, useSprintChoice } from './pickers';
import { dayLabel, plain, scaled, shortDay, signed, unitName, withUnit, axisName, type Unit } from './units';
import styles from './reports.module.css';

const CHART_HEIGHT = 360;
const drillOf = (title: string, keys: string[], unit: Unit, value?: number): DrillTarget => ({ title, keys, count: keys.length, detail: value === undefined ? undefined : withUnit(unit, value) });
const uniq = (lists: string[][]) => [...new Set(lists.flat())];

/**
 * "{n} work items have no {statistic} and count as 0" with Show them (charts.md 3). Sub-tasks have no story points of their own, so they
 * are named separately and left out of the count and the list: the banner is about what someone can still estimate.
 */
function NoEstimateBanner({ unit, keys, count, onShow }: { unit: Unit; keys: string[]; count: number; onShow: (title: string, keys: string[]) => void }) {
  const subs = useQuery({
    queryKey: ['reports', 'unestimated-subtasks', keys.join(',')], enabled: unit !== 'items' && keys.length > 0 && keys.length <= 500, retry: false,
    queryFn: async () => {
      // The search API caps a page at 100, so ask about at most 100 keys per request.
      const chunks: string[][] = [];
      for (let i = 0; i < keys.length; i += 100) chunks.push(keys.slice(i, i + 100));
      const pages = await Promise.all(chunks.map((c) => unwrap(api.POST('/api/v1/work-items/search', { body: { query: `key IN (${c.map((k) => `"${k}"`).join(', ')}) AND type = "Sub-task" ORDER BY key ASC`, limit: 100, offset: 0 } }))));
      return { items: pages.flatMap((pg) => pg.items) };
    },
  });
  if (unit === 'items' || count === 0) return null;
  if (keys.length > 0 && subs.isPending) return null;
  const subKeys = new Set((subs.data?.items ?? []).map((r) => r.key));
  const own = keys.filter((k) => !subKeys.has(k));
  const ownCount = Math.max(0, count - subKeys.size);
  return (
    <>
      {ownCount > 0 && (
        <MessageBanner type="information" action={own.length > 0 ? <Button size="compact" onClick={() => onShow(t('reports.noEstimateShow', { statistic: unitName(unit) }), own)}>{t('reports.showThem')}</Button> : undefined}>
          {t('reports.noEstimateBanner', { count: ownCount, statistic: unitName(unit) })}
        </MessageBanner>
      )}
      {subKeys.size > 0 && <MessageBanner type="information">{t('reports.subtasksNoEstimate', { count: subKeys.size, statistic: unitName(unit) })}</MessageBanner>}
    </>
  );
}

function NoSprints({ board }: { board: Board }) {
  return <ReportEmpty icon={ChartLine} title={t('reports.noSprintsTitle')} body={t('reports.noSprintsBody')} action={<Link to={`${boardUrl(board.spaceKey, board.id)}/backlog`}>{t('reports.goBacklog')}</Link>} />;
}

/** Burndown and burnup (scrum-reports.md 2 and 3): one step-line chart of a sprint, with scope changes marked and listed. */
export function BurnPage({ board, kind }: { board: Board; kind: 'burndown' | 'burnup' }) {
  const sprints = useReportSprints(board.id, true);
  const { chosen, setSprint } = useSprintChoice(sprints.data);
  const queryClient = useQueryClient();
  const [showAll, setShowAll] = useState(false);
  const report = useQuery({
    queryKey: ['reports', board.id, kind, chosen?.id], enabled: Boolean(chosen), retry: false,
    queryFn: () => unwrap(kind === 'burndown'
      ? api.GET('/api/v1/boards/{id}/reports/burndown', { params: { path: { id: board.id }, query: { sprintId: chosen?.id as number } } })
      : api.GET('/api/v1/boards/{id}/reports/burnup', { params: { path: { id: board.id }, query: { sprintId: chosen?.id as number } } })),
  });
  const data = report.data;
  const unit: Unit = data?.meta.unit ?? 'items';
  const { open, panel } = useDrill(unit);
  const name = t(kind === 'burndown' ? 'reports.name_burndown' : 'reports.name_burnup');
  const id = `burn-${kind}`;
  const derived = useMemo(() => {
    if (!data) return null;
    const pts = data.points;
    const lastActual = pts.reduce((a, p, i) => (p.actual ? i : a), -1);
    const last = lastActual >= 0 ? pts[lastActual] : undefined;
    const working = pts.filter((p) => p.working);
    const workingDone = pts.filter((p, i) => p.working && i <= lastActual).length;
    const added = pts.reduce((n, p) => n + p.addedEstimate, 0);
    const removed = pts.reduce((n, p) => n + p.removedEstimate, 0);
    const ideal = (i: number): number | null => {
      if (kind === 'burndown') return pts[i].ideal;
      const k = pts.slice(0, i + 1).filter((p) => p.working).length;
      return working.length ? (data.committed * k) / working.length : 0;
    };
    return { pts, lastActual, last, working, workingDone, added, removed, ideal };
  }, [data, kind]);

  if (sprints.isPending) return <ReportPage board={board} current={kind}><ChartFrame id={id} title={name} subtitle="" plot={null} tableCaption="" columns={[]} rows={[]} state="loading" /></ReportPage>;
  if (!chosen) return <ReportPage board={board} current={kind}><NoSprints board={board} /></ReportPage>;
  const sprintTitle = `${name}: ${chosen.name}`;
  const range = chosen.startDate && chosen.endDate ? formatDateRange(chosen.startDate, chosen.endDate) : '';
  const fmt = (v: number) => withUnit(unit, unit === 'minutes' ? v * 60 : v);
  const options = <SprintSelect sprints={sprints.data ?? []} value={chosen.id} onChange={setSprint} />;
  if (report.isPending || report.isError || !data || !derived) {
    return <ReportPage board={board} current={kind}><ChartFrame id={id} title={sprintTitle} subtitle={range} options={options} plot={null} tableCaption="" columns={[]} rows={[]} state={report.isError ? 'error' : 'loading'} onRetry={() => void report.refetch()} /></ReportPage>;
  }
  const { pts, lastActual, last, workingDone, added, removed, ideal } = derived;
  const addedKeys = uniq(pts.map((p) => p.addedKeys));
  const removedKeys = uniq(pts.map((p) => p.removedKeys));
  // A sprint with work items but no values for the statistic is not empty: the chart is flat at 0 and a banner says why.
  const anyKeys = data.committedKeys.length > 0 || pts.some((p) => p.remainingKeys.length + p.completedKeys.length + p.addedKeys.length > 0);
  const empty = !anyKeys && data.committed === 0 && pts.every((p) => (p.scope ?? 0) === 0) && added === 0;
  const noEstimate = <NoEstimateBanner unit={unit} keys={data.unestimated?.keys ?? []} count={data.unestimated?.count ?? 0} onShow={(title, keys) => open(drillOf(title, keys, unit))} />;
  const xs = pts.map((p) => ({ key: p.date, label: shortDay(p.date), title: dayLabel(p.date), nonWorking: !p.working }));
  const num = (v: number | null) => (v === null ? null : scaled(unit, v));
  const dr = (title: string, keys: string[] | undefined, value?: number) => (keys && keys.length > 0 ? drillOf(title, keys, unit, value) : undefined);
  const series: XYSeries[] = kind === 'burndown'
    ? [
      { id: 'remaining', name: t('reports.remaining'), color: 'var(--color-chart-single)', step: true, marker: 'circle', values: pts.map((p) => num(p.remaining)), format: fmt, drill: (i) => dr(t('reports.notDoneOn', { date: dayLabel(pts[i].date) }), pts[i].remainingKeys, pts[i].remaining ?? undefined), endLabel: last ? `${plain(unit, last.remaining ?? 0)}` : undefined },
      { id: 'guide', name: t('reports.guideline'), color: 'var(--color-chart-guideline)', dashed: true, values: pts.map((_, i) => num(ideal(i))), format: fmt },
    ]
    : [
      { id: 'scope', name: t('reports.totalScope'), color: 'var(--color-chart-single)', step: true, marker: 'circle', values: pts.map((p) => num(p.scope)), format: fmt, endLabel: last ? `${t('reports.scopeShort')} ${plain(unit, last.scope ?? 0)}` : undefined },
      { id: 'done', name: t('reports.workDone'), color: 'var(--color-chart-done)', step: true, marker: 'square', values: pts.map((p) => num(p.completed)), format: fmt, drill: (i) => dr(t('reports.doneOn', { date: dayLabel(pts[i].date) }), pts[i].completedKeys, pts[i].completed ?? undefined), endLabel: last ? `${t('reports.doneShort')} ${plain(unit, last.completed ?? 0)}` : undefined },
      { id: 'guide', name: t('reports.guideline'), color: 'var(--color-chart-guideline)', dashed: true, values: pts.map((_, i) => num(ideal(i))), format: fmt },
    ];
  const markers: XYMarker[] = pts.flatMap((p, i) => [
    ...(p.addedEstimate > 0 ? [{ xIndex: i, type: 'added' as const, label: `+${plain(unit, p.addedEstimate)}`, name: t('reports.markAdded'), drill: dr(t('reports.addedOn', { date: dayLabel(p.date) }), p.addedKeys, p.addedEstimate) }] : []),
    ...(p.removedEstimate > 0 ? [{ xIndex: i, type: 'removed' as const, label: `−${plain(unit, p.removedEstimate)}`, name: t('reports.markRemoved'), drill: dr(t('reports.removedOn', { date: dayLabel(p.date) }), p.removedKeys, p.removedEstimate) }] : []),
  ]);
  const legend = [
    ...series.map((s) => ({ id: s.id, name: s.name, color: s.color, shape: s.dashed ? ('dashed' as const) : ('line' as const) })),
    ...(markers.some((m) => m.type === 'added') ? [{ id: 'added', name: t('reports.markAddedLegend'), color: 'var(--color-chart-scope)', shape: 'up' as const }] : []),
    ...(markers.some((m) => m.type === 'removed') ? [{ id: 'removed', name: t('reports.markRemovedLegend'), color: 'var(--color-chart-scope)', shape: 'down' as const }] : []),
  ];
  const remaining = last?.remaining ?? 0;
  const done = last?.completed ?? 0;
  const scopeNow = last?.scope ?? data.committed;
  const active = chosen.state === 'active';
  const summary = kind === 'burndown'
    ? t('reports.burndownSummary', { sprint: chosen.name, unit: unitName(unit), start: plain(unit, data.committed), remaining: plain(unit, remaining), days: workingDone, total: derived.working.length, guide: plain(unit, ideal(Math.max(0, lastActual)) ?? 0) })
    : t('reports.burnupSummary', { sprint: chosen.name, unit: unitName(unit), scope: plain(unit, scopeNow), done: plain(unit, done), days: workingDone, total: derived.working.length });
  const tiles = kind === 'burndown'
    ? [
      <StatTile key="s" value={withUnit(unit, data.committed)} label={t('reports.atStart')} onClick={data.committedKeys.length ? () => open(drillOf(t('reports.atStart'), data.committedKeys, unit, data.committed)) : undefined} />,
      <StatTile key="a" value={signed(unit, added)} label={t('reports.added')} onClick={addedKeys.length ? () => open(drillOf(t('reports.added'), addedKeys, unit, added)) : undefined} />,
      <StatTile key="r" value={signed(unit, -removed)} label={t('reports.removed')} onClick={removedKeys.length ? () => open(drillOf(t('reports.removed'), removedKeys, unit, removed)) : undefined} />,
      <StatTile key="d" value={withUnit(unit, done)} label={t('reports.done')} onClick={last?.completedKeys.length ? () => open(drillOf(t('reports.done'), last.completedKeys, unit, done)) : undefined} />,
      <StatTile key="m" value={withUnit(unit, remaining)} label={t(!active ? 'reports.notCompleted' : 'reports.remaining')} onClick={last?.remainingKeys.length ? () => open(drillOf(t('reports.remaining'), last.remainingKeys, unit, remaining)) : undefined} />,
    ]
    : [
      <StatTile key="s" value={withUnit(unit, data.committed)} label={t('reports.scopeAtStart')} onClick={data.committedKeys.length ? () => open(drillOf(t('reports.scopeAtStart'), data.committedKeys, unit, data.committed)) : undefined} />,
      <StatTile key="n" value={withUnit(unit, scopeNow)} label={t('reports.scopeNow')} />,
      <StatTile key="d" value={withUnit(unit, done)} label={t('reports.done')} onClick={last?.completedKeys.length ? () => open(drillOf(t('reports.done'), last.completedKeys, unit, done)) : undefined} />,
      <StatTile key="l" value={withUnit(unit, Math.max(0, scopeNow - done))} label={t('reports.leftToDo')} onClick={last?.remainingKeys.length ? () => open(drillOf(t('reports.leftToDo'), last.remainingKeys, unit, scopeNow - done)) : undefined} />,
    ];
  const columns = [
    { key: 'date', header: t('reports.colDate') },
    ...(kind === 'burndown' ? [{ key: 'remaining', header: `${t('reports.remaining')} (${unitName(unit)})`, align: 'end' as const }] : [{ key: 'scope', header: `${t('reports.totalScope')} (${unitName(unit)})`, align: 'end' as const }]),
    ...(kind === 'burnup' ? [{ key: 'done', header: `${t('reports.workDone')} (${unitName(unit)})`, align: 'end' as const }] : []),
    { key: 'guide', header: `${t('reports.guideline')} (${unitName(unit)})`, align: 'end' as const },
    ...(kind === 'burndown' ? [{ key: 'doneKeys', header: t('reports.done'), align: 'end' as const }] : []),
    { key: 'added', header: t('reports.added'), align: 'end' as const }, { key: 'removed', header: t('reports.removed'), align: 'end' as const }, { key: 'note', header: t('reports.colNote') },
  ];
  const rows = pts.map((p, i) => {
    const g = ideal(i);
    return {
      date: dayLabel(p.date),
      remaining: p.remaining === null ? '' : plain(unit, p.remaining),
      scope: p.scope === null ? '' : plain(unit, p.scope),
      done: <DrillCell value={p.completed === null ? '' : plain(unit, p.completed)} target={dr(t('reports.doneOn', { date: dayLabel(p.date) }), p.completedKeys, p.completed ?? undefined)} onDrill={open} />,
      doneKeys: <DrillCell value={p.completed === null ? '' : plain(unit, p.completed)} target={dr(t('reports.doneOn', { date: dayLabel(p.date) }), p.completedKeys, p.completed ?? undefined)} onDrill={open} />,
      guide: g === null ? '' : plain(unit, g),
      added: <DrillCell value={p.addedEstimate ? `+${plain(unit, p.addedEstimate)}` : ''} target={dr(t('reports.addedOn', { date: dayLabel(p.date) }), p.addedKeys, p.addedEstimate)} onDrill={open} />,
      removed: <DrillCell value={p.removedEstimate ? `−${plain(unit, p.removedEstimate)}` : ''} target={dr(t('reports.removedOn', { date: dayLabel(p.date) }), p.removedKeys, p.removedEstimate)} onDrill={open} />,
      note: [!p.working ? t('reports.nonWorkingDay') : '', i === lastActual && active ? t('reports.today') : '', !active && i === lastActual ? t('reports.sprintEnded') : ''].filter(Boolean).join(', '),
    };
  });
  const changes = pts.flatMap((p) => [
    ...(p.addedKeys.length ? [{ date: p.date, keys: p.addedKeys, change: t('reports.markAdded'), amount: `+${plain(unit, p.addedEstimate)}` }] : []),
    ...(p.removedKeys.length ? [{ date: p.date, keys: p.removedKeys, change: t('reports.markRemoved'), amount: `−${plain(unit, p.removedEstimate)}` }] : []),
  ]);
  return (
    <ReportPage board={board} current={kind}>
      <ChartFrame
        id={id} title={sprintTitle} subtitle={kind === 'burndown' ? t('reports.burndownSubtitle', { unit: unitName(unit), range }) : t('reports.burnupSubtitle', { unit: unitName(unit), range })}
        options={options} state={empty ? { empty: <ReportEmpty icon={ChartLine} title={t('reports.nothingToBurn')} body={t('reports.nothingToBurnBody')} /> } : 'ready'} onRetry={() => void report.refetch()}
        onRefresh={() => void queryClient.invalidateQueries({ queryKey: ['reports', board.id] })} refreshing={report.isFetching && !report.isPending}
        banners={<ReportBanners board={board} meta={data.meta} extra={noEstimate} />}
        tiles={tiles}
        plot={<XYChart labelledBy={`${id}-title`} summary={summary} xs={xs} series={series} yTitle={axisName(unit)} tickFormat={(v) => plain('items', v)} height={CHART_HEIGHT} today={active && lastActual >= 0 ? lastActual : null} markers={markers} onDrill={open} endLabelSpace={72} />}
        legend={<Legend items={legend} />}
        after={(
          <section aria-labelledby={`${id}-changes`}>
            <h3 id={`${id}-changes`} className={styles.sectionTitle}>{t('reports.scopeChanges')} <span className={styles.subtitle}>{t('reports.scopeChangesCount', { count: changes.length })}</span></h3>
            {changes.length === 0
              ? <p className={styles.sentence}>{t('reports.noScopeChanges')}</p>
              : (
                <div className={styles.tableWrap}>
                  <table className={styles.dataTable} aria-label={t('reports.scopeChanges')}>
                    <thead><tr><th scope="col">{t('reports.colWhen')}</th><th scope="col">{t('reports.colWorkItems')}</th><th scope="col">{t('reports.colChange')}</th><th scope="col" className={styles.end}>{t('reports.colAmount', { unit: unitName(unit) })}</th></tr></thead>
                    <tbody>
                      {(showAll ? changes : changes.slice(0, 5)).map((c, i) => (
                        <tr key={i}><td>{dayLabel(c.date)}</td><td>{c.keys.map((k, j) => <span key={k}>{j > 0 && ', '}<Link to={`/browse/${k}`}>{k}</Link></span>)}</td><td>{c.change}</td><td className={styles.end}>{c.amount}</td></tr>
                      ))}
                    </tbody>
                  </table>
                  {changes.length > 5 && !showAll && <Button size="compact" onClick={() => setShowAll(true)}>{t('reports.showAll')}</Button>}
                </div>
              )}
          </section>
        )}
        tableCaption={summary} columns={columns} rows={rows}
      />
      {panel}
    </ReportPage>
  );
}

function SprintHeader({ sprint, board }: { sprint: ApiSchemas['ReportSprintDto']; board: Board }) {
  return (
    <div className={styles.headerBlock}>
      <h2 className={styles.homeTitle}>{sprint.name} <Tag>{t(sprint.state === 'active' ? 'reports.tagActive' : 'reports.tagCompleted')}</Tag></h2>
      <p className={styles.sentence}>{sprint.startDate && sprint.endDate ? formatDateRange(sprint.startDate, sprint.endDate) : ''}{sprint.completedAt ? ` · ${t('reports.completedOn', { date: formatDate(sprint.completedAt) })}` : ''}</p>
      <p>{sprint.goal ?? <span className={styles.sentence}>{t('reports.noGoal')}</span>}</p>
      {sprint.state === 'active' && <Link to={boardUrl(board.spaceKey, board.id)}>{t('reports.goActive')}</Link>}
    </div>
  );
}

function ItemTable({ title, items, unit, empty, closed }: { title: string; items: ApiSchemas['ReportItemDto'][]; unit: Unit; empty: string; closed: boolean }) {
  const total = items.reduce((n, i) => n + i.estimateAtEnd, 0);
  return (
    <section aria-label={title}>
      <h3 className={styles.sectionTitle}>{title} ({items.length})</h3>
      {items.length === 0 ? <p className={styles.sentence}>{empty}</p> : (
        <div className={styles.tableWrap}>
          <table className={styles.dataTable} aria-label={title}>
            <thead><tr><th scope="col">{t('reports.colKey')}</th><th scope="col">{t('reports.colSummary')}</th><th scope="col">{closed ? t('reports.colStatusAtCompletion') : t('reports.colStatus')}</th>{unit !== 'items' && <th scope="col" className={styles.end}>{unitName(unit)}</th>}<th scope="col"><span className="sr-only">{t('reports.colNote')}</span></th>
            </tr></thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.key}>
                  <td><Link to={`/browse/${i.key}`}>{i.key}</Link></td><td>{i.summary}</td><td>{i.statusName}</td>
                  {unit !== 'items' && <td className={styles.end}>{plain(unit, i.estimateAtEnd)}</td>}
                  <td>{i.addedAfterStart && <Tag>{t('reports.addedAfterStart')}</Tag>}</td>
                </tr>
              ))}
              {unit !== 'items' && <tr><td colSpan={3}><strong>{t('reports.total')}</strong></td><td className={styles.end}><strong>{plain(unit, total)}</strong></td><td /></tr>}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Sprint report (scrum-reports.md 4): what a sprint finished and what it didn't, in lists that are real tables. */
export function SprintReportPage({ board }: { board: Board }) {
  const sprints = useReportSprints(board.id, true);
  const { chosen, setSprint } = useSprintChoice(sprints.data);
  const report = useQuery({
    queryKey: ['reports', board.id, 'sprint-report', chosen?.id], enabled: Boolean(chosen), retry: false,
    queryFn: () => unwrap(api.GET('/api/v1/boards/{id}/reports/sprint-report', { params: { path: { id: board.id }, query: { sprintId: chosen?.id as number } } })),
  });
  const d = report.data;
  const unit: Unit = d?.meta.unit ?? 'items';
  if (sprints.isPending) return <ReportPage board={board} current="sprint-report"><Skeleton height="200px" /></ReportPage>;
  if (!chosen) return <ReportPage board={board} current="sprint-report"><NoSprints board={board} /></ReportPage>;
  const closed = chosen.state === 'closed';
  const sub = (x: ApiSchemas['SprintTotalDto']) => (unit === 'items' ? String(x.count) : plain(unit, x.estimate));
  return (
    <ReportPage board={board} current="sprint-report">
      <SprintSelect sprints={sprints.data ?? []} value={chosen.id} onChange={setSprint} />
      {report.isError && <MessageBanner type="error" action={<Button size="compact" onClick={() => void report.refetch()}>{t('common.retry')}</Button>}>{t('reports.sprintReportFailed')}</MessageBanner>}
      {report.isPending && <Skeleton height="240px" />}
      {d && (
        <>
          <SprintHeader sprint={d.sprint} board={board} />
          <ReportBanners board={board} meta={d.meta} />
          <div className={styles.tileRow}>
            <StatTile value={sub(d.committed)} label={t('reports.committed')} hint={unit === 'items' ? undefined : unitName(unit)} />
            <StatTile value={sub(d.completed)} label={t('reports.completed')} hint={unit === 'items' ? undefined : unitName(unit)} />
            <StatTile value={sub(d.notCompleted)} label={t('reports.notCompleted')} hint={unit === 'items' ? undefined : unitName(unit)} />
            <StatTile value={sub(d.added)} label={t('reports.addedAfterStartTile')} hint={unit === 'items' ? undefined : unitName(unit)} />
            <StatTile value={sub(d.removed)} label={t('reports.removed')} hint={unit === 'items' ? undefined : unitName(unit)} />
          </div>
          <p className={styles.sentence}>{t(closed ? 'reports.completedRuleClosed' : 'reports.completedRuleActive')}</p>
          <ItemTable title={t('reports.listCompleted')} items={d.completedItems} unit={unit} empty={t('reports.emptyCompleted')} closed={closed} />
          <ItemTable title={t('reports.listNotCompleted')} items={d.notCompletedItems} unit={unit} empty={t(closed ? 'reports.emptyNotCompletedClosed' : 'reports.emptyNotCompletedActive')} closed={closed} />
          <ItemTable title={t('reports.listRemoved')} items={d.removedItems} unit={unit} empty={t('reports.emptyRemoved')} closed={closed} />
        </>
      )}
    </ReportPage>
  );
}

/** Velocity (scrum-reports.md 5): committed and completed in each completed sprint, with the average. */
export function VelocityPage({ board }: { board: Board }) {
  const [limitParam, setLimit] = useParam('limit');
  const limit = [5, 7, 10].includes(Number(limitParam)) ? Number(limitParam) : 7;
  const queryClient = useQueryClient();
  const report = useQuery({ queryKey: ['reports', board.id, 'velocity', limit], retry: false, queryFn: () => unwrap(api.GET('/api/v1/boards/{id}/reports/velocity', { params: { path: { id: board.id }, query: { limit } } })) });
  const d = report.data;
  const unit: Unit = d?.meta.unit ?? 'items';
  const { open, panel } = useDrill(unit);
  const fmt = (v: number) => withUnit(unit, unit === 'minutes' ? v * 60 : v);
  const sprints = d?.sprints ?? [];
  const summary = d ? t('reports.velocitySummary', { unit: unitName(unit), count: sprints.length, average: plain(unit, d.averageCompleted) }) : '';
  const short = (s: string) => (s.length > 14 ? `${s.slice(0, 13)}…` : s);
  const options = <Select className={styles.optionSelect} label={t('reports.show')} options={[5, 7, 10].map((n) => ({ value: String(n), label: t('reports.lastSprints', { count: n }) }))} value={{ value: String(limit), label: t('reports.lastSprints', { count: limit }) }} onChange={(o) => { if (o) setLimit(o.value); }} />;
  const last = sprints[sprints.length - 1];
  return (
    <ReportPage board={board} current="velocity">
      <ChartFrame
        id="velocity" title={t('reports.name_velocity')} subtitle={t('reports.velocitySubtitle', { unit: unitName(unit), count: sprints.length })} options={options}
        state={report.isPending ? 'loading' : report.isError ? 'error' : sprints.length === 0 ? { empty: <ReportEmpty icon={ChartColumn} title={t('reports.noCompletedSprints')} body={t('reports.velocityEmptyBody')} /> } : 'ready'}
        onRetry={() => void report.refetch()} onRefresh={() => void queryClient.invalidateQueries({ queryKey: ['reports', board.id] })} refreshing={report.isFetching && !report.isPending}
        banners={<ReportBanners board={board} meta={d?.meta} />}
        tiles={d && (<>
          <StatTile value={withUnit(unit, d.averageCompleted)} label={t('reports.averageCompleted')} />
          <StatTile value={last ? withUnit(unit, last.completed) : '–'} label={t('reports.lastCompleted')} onClick={last?.completedKeys.length ? () => open(drillOf(last.name, last.completedKeys, unit, last.completed)) : undefined} />
          <StatTile value={sprints.length} label={t('reports.sprintsShown')} />
        </>)}
        plot={d && <BarChart
          labelledBy="velocity-title" summary={summary} yTitle={axisName(unit)} tickFormat={(v) => plain('items', v)}
          categories={sprints.map((s) => ({ key: String(s.sprintId), label: short(s.name), title: s.name }))}
          series={[
            { id: 'committed', name: t('reports.committed'), color: 'var(--color-chart-todo)', values: sprints.map((s) => scaled(unit, s.committed)), format: fmt, drill: (i) => (sprints[i].committedKeys.length ? drillOf(`${sprints[i].name}: ${t('reports.committed')}`, sprints[i].committedKeys, unit, sprints[i].committed) : undefined) },
            { id: 'completed', name: t('reports.completed'), color: 'var(--color-chart-done)', tipLabel: true, tipFormat: (v) => String(Math.round(v * 10) / 10), values: sprints.map((s) => scaled(unit, s.completed)), format: fmt, drill: (i) => (sprints[i].completedKeys.length ? drillOf(`${sprints[i].name}: ${t('reports.completed')}`, sprints[i].completedKeys, unit, sprints[i].completed) : undefined) },
          ]}
          reference={{ value: scaled(unit, d.averageCompleted), label: t('reports.averageLabel', { value: plain(unit, d.averageCompleted) }) }} onDrill={open}
        />}
        legend={<Legend items={[{ id: 'c', name: t('reports.committed'), color: 'var(--color-chart-todo)' }, { id: 'd', name: t('reports.completed'), color: 'var(--color-chart-done)' }, { id: 'a', name: t('reports.average'), color: 'var(--color-chart-guideline)', shape: 'dashed' }]} />}
        tableCaption={summary}
        columns={[{ key: 'sprint', header: t('reports.colSprint') }, { key: 'dates', header: t('reports.colDates') }, { key: 'committed', header: `${t('reports.committed')} (${unitName(unit)})`, align: 'end' }, { key: 'completed', header: `${t('reports.completed')} (${unitName(unit)})`, align: 'end' }, { key: 'on', header: t('reports.colCompletedOn') }]}
        rows={sprints.map((s) => ({
          sprint: s.name, dates: s.startDate && s.endDate ? formatDateRange(s.startDate, s.endDate) : '',
          committed: <DrillCell value={plain(unit, s.committed)} target={s.committedKeys.length ? drillOf(`${s.name}: ${t('reports.committed')}`, s.committedKeys, unit, s.committed) : undefined} onDrill={open} />,
          completed: <DrillCell value={plain(unit, s.completed)} target={s.completedKeys.length ? drillOf(`${s.name}: ${t('reports.completed')}`, s.completedKeys, unit, s.completed) : undefined} onDrill={open} />,
          on: s.completedAt ? formatDate(s.completedAt) : '',
        }))}
      />
      {panel}
    </ReportPage>
  );
}

/** Completed sprints (reports-tab.md 3, SC-17). */
export function CompletedSprintsPage({ board }: { board: Board }) {
  const report = useQuery({ queryKey: ['reports', board.id, 'completed-sprints'], retry: false, queryFn: () => unwrap(api.GET('/api/v1/boards/{id}/reports/completed-sprints', { params: { path: { id: board.id }, query: { limit: 100 } } })) });
  const [q, setQ] = useState('');
  const unit: Unit = report.data?.meta.unit ?? 'items';
  const rows = (report.data?.items ?? []).filter((s) => !q.trim() || `${s.name} ${s.goal ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <ReportPage board={board} current="completed-sprints">
      <h2 className={styles.homeTitle}>{t('reports.name_completed_sprints')}</h2>
      <div className={styles.options}><TextField variant="search" hideLabel label={t('reports.searchSprints')} placeholder={t('reports.searchSprints')} value={q} onValueChange={setQ} className={styles.optionSelect} /></div>
      {report.isError && <MessageBanner type="error" action={<Button size="compact" onClick={() => void report.refetch()}>{t('common.retry')}</Button>}>{t('reports.completedFailed')}</MessageBanner>}
      {report.isPending && <div aria-busy="true">{[0, 1, 2, 3].map((i) => <Skeleton key={i} height="40px" />)}</div>}
      {report.data && report.data.items.length === 0 && <ReportEmpty icon={History} title={t('reports.noCompletedSprints')} body={t('reports.completedEmptyBody')} />}
      {report.data && report.data.items.length > 0 && rows.length === 0 && <p className={styles.sentence}>{t('reports.noSprintMatches')} <Button size="compact" onClick={() => setQ('')}>{t('common.clearFilters')}</Button></p>}
      {rows.length > 0 && (
        <div className={styles.tableWrap} style={{ maxHeight: 'none' }}>
          <table className={styles.dataTable} aria-label={t('reports.name_completed_sprints')}>
            <thead><tr><th scope="col">{t('reports.colSprint')}</th><th scope="col">{t('reports.colDates')}</th><th scope="col">{t('reports.colGoal')}</th><th scope="col" className={styles.end}>{t('reports.committed')}</th><th scope="col" className={styles.end}>{t('reports.completed')}</th><th scope="col" className={styles.end}>{t('reports.notCompleted')}</th>{unit !== 'items' && <th scope="col" className={styles.end}>{t('reports.completedHeading', { unit: unitName(unit) })}</th>}<th scope="col">{t('reports.colCompletedOn')}</th></tr></thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id}>
                  <td><Link to={`${reportsBase(board)}/sprint-report?sprint=${s.id}`}>{s.name}</Link></td>
                  <td>{s.startDate && s.endDate ? formatDateRange(s.startDate, s.endDate) : ''}</td>
                  <td title={s.goal ?? undefined}>{s.goal ?? '–'}</td>
                  <td className={styles.end}>{s.committedCount}</td><td className={styles.end}>{s.completedCount}</td><td className={styles.end}>{s.notCompletedCount}</td>
                  {unit !== 'items' && <td className={styles.end}>{plain(unit, s.completedEstimate)}</td>}
                  <td>{s.completedAt ? formatDateTime(s.completedAt).split(',')[0] : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </ReportPage>
  );
}

