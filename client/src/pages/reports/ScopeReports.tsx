import { Package, Tags, Zap } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api, unwrap } from '../../api/client';
import { Button, MessageBanner, Select, Tag, type SelectOption } from '../../components';
import { t } from '../../i18n';
import { formatDate } from '../../lib/format';
import type { Board } from '../board/data';
import { BarChart } from './chart/BarChart';
import { ChartFrame, DrillCell, Legend, StatTile } from './chart/parts';
import { XYChart, type XYSeries } from './chart/XYChart';
import type { DrillTarget } from './chart/ChartSurface';
import { ReportBanners, ReportEmpty, ReportPage, useDrill, useParam } from './common';
import { useSpaceEpics, useSpaceVersions } from './data';
import { axisName, dayLabel, plain, scaled, shortDay, unitName, withUnit, type Unit } from './units';
import styles from './reports.module.css';

const drillOf = (title: string, keys: string[], unit: Unit, value?: number): DrillTarget => ({ title, keys, count: keys.length, detail: value === undefined ? undefined : withUnit(unit, value) });

type Series = import('../../api/client').ApiSchemas['ScopeSeriesDto'];

/** Epic and release burndown share one chart: scope and work done over time for the items in a scope (scrum-reports.md 6 and 7). */
function ScopeChart({ board, series, id, title, subtitle, current, options, referenceDate, extraBanners, state, onRetry, tilesExtra, lateBanner }: {
  board: Board; series?: Series; id: string; title: string; subtitle: string; current: string; options: React.ReactNode; referenceDate?: string | null; extraBanners?: React.ReactNode;
  state: 'loading' | 'error' | 'ready'; onRetry: () => void; tilesExtra?: React.ReactNode; lateBanner?: (forecastDate: string | null) => React.ReactNode;
}) {
  const unit: Unit = series?.meta.unit ?? 'items';
  const { open, panel } = useDrill(unit);
  const queryClient = useQueryClient();
  const pts = series?.points ?? [];
  const lastActual = pts.reduce((a, p, i) => (p.actual ? i : a), -1);
  const last = lastActual >= 0 ? pts[lastActual] : undefined;
  const fmt = (v: number) => withUnit(unit, unit === 'minutes' ? v * 60 : v);
  const num = (v: number | null) => (v === null ? null : scaled(unit, v));
  const dr = (label: string, keys: string[], v: number | null) => (keys.length ? drillOf(label, keys, unit, v ?? undefined) : undefined);
  const chartSeries: XYSeries[] = [
    { id: 'scope', name: t('reports.scope'), color: 'var(--color-chart-single)', step: true, marker: 'circle', values: pts.map((p) => num(p.scope)), format: fmt, endLabel: last ? `${t('reports.scopeShort')} ${plain(unit, last.scope ?? 0)}` : undefined },
    { id: 'done', name: t('reports.done'), color: 'var(--color-chart-done)', step: true, marker: 'square', values: pts.map((p) => num(p.completed)), format: fmt, drill: (i) => dr(t('reports.doneBy', { date: dayLabel(pts[i].date) }), pts[i].completedKeys, pts[i].completed), endLabel: last ? `${t('reports.doneShort')} ${plain(unit, last.completed ?? 0)}` : undefined },
    { id: 'remaining', name: t('reports.remaining'), color: 'var(--color-chart-in-progress)', step: true, values: pts.map((p) => num(p.remaining)), format: fmt, drill: (i) => dr(t('reports.notDoneBy', { date: dayLabel(pts[i].date) }), pts[i].remainingKeys, pts[i].remaining) },
  ];
  const summary = t('reports.scopeSummary', { title, unit: unitName(unit), scope: plain(unit, last?.scope ?? 0), done: plain(unit, last?.completed ?? 0), remaining: plain(unit, last?.remaining ?? 0), days: pts.length });
  const sprints = series?.sprints ?? [];
  const fc = series?.forecast;
  const forecastCols = sprints.length > 0 && fc ? fc.remainingColumns : [];
  const cats = [...sprints.map((s) => ({ key: String(s.sprintId), label: s.name.length > 14 ? `${s.name.slice(0, 13)}…` : s.name, title: s.name })), ...forecastCols.map((_, k) => ({ key: `f${k}`, label: t('reports.forecastN', { n: k + 1 }), title: t('reports.forecastN', { n: k + 1 }) }))];
  const sd = (v: number | undefined) => scaled(unit, v ?? 0);
  const barSeries = [
    { id: 'done', name: t('reports.done'), color: 'var(--color-chart-done)', values: [...sprints.map((s) => sd(s.completed)), ...forecastCols.map(() => null)], format: fmt, drill: (i: number) => (sprints[i] && sprints[i].doneKeys.length ? drillOf(`${sprints[i].name}: ${t('reports.doneInSprint')}`, sprints[i].doneKeys, unit, sprints[i].doneEstimate) : undefined) },
    { id: 'remaining', name: t('reports.remaining'), color: 'var(--color-chart-in-progress)', values: [...sprints.map((s) => sd(s.remaining)), ...forecastCols.map(() => null)], format: fmt },
    ...(forecastCols.length ? [{ id: 'forecast', name: t('reports.forecast'), color: 'var(--color-chart-guideline)', dashed: true, values: [...sprints.map(() => null), ...forecastCols.map((v) => sd(v))], format: fmt }] : []),
  ];
  const forecastText = !fc ? null : fc.sprintsNeeded === null ? ((last?.remaining ?? 0) === 0 ? t('reports.allDone') : t('reports.noForecast')) : t('reports.moreSprints', { count: fc.sprintsNeeded });
  const refIndex = referenceDate ? pts.findIndex((p) => p.date === referenceDate) : -1;
  const empty = pts.length === 0 || pts.every((p) => (p.scope ?? 0) === 0);
  return (
    <ReportPage board={board} current={current}>
      <ChartFrame
        id={id} title={title} subtitle={subtitle} options={options} onRetry={onRetry} onRefresh={() => void queryClient.invalidateQueries({ queryKey: ['reports', board.id] })} refreshing={false}
        state={state !== 'ready' ? state : empty ? { empty: <ReportEmpty icon={Zap} title={t('reports.nothingToBurn')} body={t('reports.noWorkInScope')} /> } : 'ready'}
        banners={<><ReportBanners board={board} meta={series?.meta} />{extraBanners}{lateBanner?.(fc?.date ?? null)}</>}
        tiles={series && (<>
          <StatTile value={withUnit(unit, last?.scope ?? 0)} label={t('reports.scope')} />
          <StatTile value={withUnit(unit, last?.completed ?? 0)} label={t('reports.done')} onClick={last?.completedKeys.length ? () => open(drillOf(t('reports.done'), last.completedKeys, unit, last.completed ?? 0)) : undefined} />
          <StatTile value={withUnit(unit, last?.remaining ?? 0)} label={t('reports.remaining')} onClick={last?.remainingKeys.length ? () => open(drillOf(t('reports.remaining'), last.remainingKeys, unit, last.remaining ?? 0)) : undefined} />
          {forecastText && <div className={styles.tile}><span className={styles.tileValue}>{forecastText}</span><span className={styles.tileLabel}>{t('reports.forecast')}</span></div>}
          {tilesExtra}
        </>)}
        plot={series && (sprints.length > 0
          ? <BarChart labelledBy={`${id}-title`} summary={summary} categories={cats} series={barSeries} stacked yTitle={axisName(unit)} tickFormat={(v) => plain('items', v)} onDrill={open} />
          : <XYChart labelledBy={`${id}-title`} summary={summary} xs={pts.map((p) => ({ key: p.date, label: shortDay(p.date), title: dayLabel(p.date) }))} series={chartSeries} yTitle={axisName(unit)} tickFormat={(v) => plain('items', v)} height={360} today={lastActual >= 0 && lastActual < pts.length - 1 ? lastActual : null} referenceX={refIndex >= 0 ? { index: refIndex, label: t('reports.releaseOn', { date: formatDate(referenceDate as string) }) } : null} onDrill={open} endLabelSpace={72} />)}
        legend={sprints.length > 0
          ? <Legend items={[{ id: 'done', name: t('reports.done'), color: 'var(--color-chart-done)' }, { id: 'remaining', name: t('reports.remaining'), color: 'var(--color-chart-in-progress)' }, ...(forecastCols.length ? [{ id: 'forecast', name: t('reports.forecast'), color: 'var(--color-chart-guideline)', shape: 'dashed' as const }] : [])]} />
          : <Legend items={chartSeries.map((s) => ({ id: s.id, name: s.name, color: s.color, shape: 'line' as const }))} />}
        tableCaption={summary}
        columns={sprints.length > 0
          ? [{ key: 'sprint', header: t('reports.colSprint') }, { key: 'done', header: `${t('reports.done')} (${unitName(unit)})`, align: 'end' }, { key: 'remaining', header: `${t('reports.remaining')} (${unitName(unit)})`, align: 'end' }, { key: 'scope', header: `${t('reports.scope')} (${unitName(unit)})`, align: 'end' }, { key: 'added', header: t('reports.addedInSprint'), align: 'end' }, { key: 'doneIn', header: t('reports.doneInSprint'), align: 'end' }, { key: 'note', header: t('reports.colNote') }]
          : [{ key: 'date', header: t('reports.colDate') }, { key: 'scope', header: `${t('reports.scope')} (${unitName(unit)})`, align: 'end' }, { key: 'done', header: `${t('reports.done')} (${unitName(unit)})`, align: 'end' }, { key: 'remaining', header: `${t('reports.remaining')} (${unitName(unit)})`, align: 'end' }, { key: 'added', header: t('reports.added'), align: 'end' }, { key: 'removed', header: t('reports.removed'), align: 'end' }, { key: 'note', header: t('reports.colNote') }]}
        rows={sprints.length > 0
          ? [...sprints.map((sp) => ({
            sprint: sp.name, done: plain(unit, sp.completed), remaining: plain(unit, sp.remaining), scope: plain(unit, sp.scope),
            added: <DrillCell value={`+${plain(unit, sp.addedEstimate)}`} target={sp.addedKeys.length ? drillOf(`${sp.name}: ${t('reports.addedInSprint')}`, sp.addedKeys, unit, sp.addedEstimate) : undefined} onDrill={open} />,
            doneIn: <DrillCell value={plain(unit, sp.doneEstimate)} target={sp.doneKeys.length ? drillOf(`${sp.name}: ${t('reports.doneInSprint')}`, sp.doneKeys, unit, sp.doneEstimate) : undefined} onDrill={open} />,
            note: sp.state === 'active' ? t('reports.activeSprint') : '',
          })), ...forecastCols.map((v, k) => ({ sprint: t('reports.forecastN', { n: k + 1 }), remaining: plain(unit, v), note: t('reports.forecast') }))]
          : pts.map((p, i) => ({
            date: dayLabel(p.date), scope: p.scope === null ? '' : plain(unit, p.scope),
            done: <DrillCell value={p.completed === null ? '' : plain(unit, p.completed)} target={dr(t('reports.doneBy', { date: dayLabel(p.date) }), p.completedKeys, p.completed)} onDrill={open} />,
            remaining: <DrillCell value={p.remaining === null ? '' : plain(unit, p.remaining)} target={dr(t('reports.notDoneBy', { date: dayLabel(p.date) }), p.remainingKeys, p.remaining)} onDrill={open} />,
            added: <DrillCell value={p.addedEstimate ? `+${plain(unit, p.addedEstimate)}` : ''} target={dr(t('reports.addedOn', { date: dayLabel(p.date) }), p.addedKeys, p.addedEstimate)} onDrill={open} />,
            removed: <DrillCell value={p.removedEstimate ? `−${plain(unit, p.removedEstimate)}` : ''} target={dr(t('reports.removedOn', { date: dayLabel(p.date) }), p.removedKeys, p.removedEstimate)} onDrill={open} />,
            note: [i === lastActual && lastActual < pts.length - 1 ? t('reports.today') : '', p.date === referenceDate ? t('reports.releaseDate') : ''].filter(Boolean).join(', '),
          }))}
      />
      {panel}
    </ReportPage>
  );
}

export function EpicBurndownPage({ board }: { board: Board }) {
  const epics = useSpaceEpics(board.spaceKey);
  const [param, setParam] = useParam('epic');
  const list = epics.data ?? [];
  const chosen = list.find((e) => e.key === param) ?? list[0];
  const report = useQuery({ queryKey: ['reports', board.id, 'epic', chosen?.key], enabled: Boolean(chosen), retry: false, queryFn: () => unwrap(api.GET('/api/v1/boards/{id}/reports/epic-burndown', { params: { path: { id: board.id }, query: { epicKey: chosen?.key as string } } })) });
  const options: SelectOption[] = list.map((e) => ({ value: e.key, label: `${e.key} ${e.summary}` }));
  if (epics.isSuccess && list.length === 0) return <ReportPage board={board} current="epic-burndown"><ReportEmpty icon={Zap} title={t('reports.noEpics')} body={t('reports.noEpicsBody')} /></ReportPage>;
  return (
    <ScopeChart
      board={board} series={report.data} id="epic" current="epic-burndown" title={chosen ? t('reports.epicTitle', { epic: chosen.summary }) : t('reports.name_epic_burndown')} subtitle={t('reports.epicSubtitle', { unit: unitName(report.data?.meta.unit ?? 'items') })}
      options={<Select className={styles.optionSelect} label={t('reports.epic')} options={options} value={options.find((o) => o.value === chosen?.key) ?? null} onChange={(o) => { if (o) setParam(o.value); }} />}
      state={epics.isPending || report.isPending ? 'loading' : report.isError ? 'error' : 'ready'} onRetry={() => void report.refetch()}
      tilesExtra={chosen ? <div className={styles.tile}><Link to={`/browse/${chosen.key}`}>{chosen.key}</Link><span className={styles.tileLabel}>{t('reports.epic')}</span></div> : null}
    />
  );
}

function useVersionChoice(board: Board) {
  const versions = useSpaceVersions(board.spaceKey);
  const [param, setParam] = useParam('version');
  const list = versions.data ?? [];
  const chosen = list.find((v) => String(v.id) === param) ?? list[0];
  const options: SelectOption[] = list.map((v) => ({ value: String(v.id), label: `${v.name} · ${t(`reports.version_${v.status}` as 'reports.version_released')}` }));
  const select = <Select className={styles.optionSelect} label={t('reports.version')} options={options} value={options.find((o) => o.value === String(chosen?.id)) ?? null} onChange={(o) => { if (o) setParam(o.value); }} />;
  return { versions, chosen, select };
}

export function ReleaseBurndownPage({ board }: { board: Board }) {
  const { versions, chosen, select } = useVersionChoice(board);
  const report = useQuery({ queryKey: ['reports', board.id, 'release', chosen?.id], enabled: Boolean(chosen), retry: false, queryFn: () => unwrap(api.GET('/api/v1/boards/{id}/reports/release-burndown', { params: { path: { id: board.id }, query: { versionId: chosen?.id as number } } })) });
  if (versions.isSuccess && !chosen) return <ReportPage board={board} current="release-burndown"><ReportEmpty icon={Package} title={t('reports.noVersions')} body={t('reports.noVersionsBody')} /></ReportPage>;
  const release = chosen?.releaseDate ?? null;
  const banner = chosen ? (chosen.status === 'released' ? <MessageBanner type="information">{t('reports.releasedOn', { date: release ? formatDate(release) : '' })}</MessageBanner> : !release ? <MessageBanner type="information">{t('reports.noReleaseDate')}</MessageBanner> : null) : null;
  return (
    <ScopeChart
      board={board} series={report.data} id="release" current="release-burndown" title={chosen ? t('reports.releaseTitle', { version: chosen.name }) : t('reports.name_release_burndown')} subtitle={t('reports.releaseSubtitle', { unit: unitName(report.data?.meta.unit ?? 'items') })}
      options={select} referenceDate={release} extraBanners={<>{banner}{(report.data?.meta.hiddenByBoardFilter ?? 0) > 0 && <p className={styles.sentence}>{t('reports.boardItemsOnly', { board: report.data?.meta.boardName ?? board.name })}</p>}</>}
      lateBanner={(date) => (release && date && date > release ? <MessageBanner type="warning">{t('reports.lateForecast', { date: formatDate(release, { withYear: true }) })}</MessageBanner> : null)}
      state={versions.isPending || report.isPending ? 'loading' : report.isError ? 'error' : 'ready'} onRetry={() => void report.refetch()}
      tilesExtra={<div className={styles.tile}><span className={styles.tileValue}>{release ? formatDate(release, { withYear: true }) : t('reports.notSet')}</span><span className={styles.tileLabel}>{t('reports.releaseDate')}</span></div>}
    />
  );
}

/** Version report (scrum-reports.md 8): the version's scope and completion over time, with the lists behind them. */
export function VersionReportPage({ board }: { board: Board }) {
  const { versions, chosen, select } = useVersionChoice(board);
  const queryClient = useQueryClient();
  const report = useQuery({ queryKey: ['reports', board.id, 'version', chosen?.id], enabled: Boolean(chosen), retry: false, queryFn: () => unwrap(api.GET('/api/v1/boards/{id}/reports/version-report', { params: { path: { id: board.id }, query: { versionId: chosen?.id as number } } })) });
  const series = useQuery({ queryKey: ['reports', board.id, 'release', chosen?.id], enabled: Boolean(chosen), retry: false, queryFn: () => unwrap(api.GET('/api/v1/boards/{id}/reports/release-burndown', { params: { path: { id: board.id }, query: { versionId: chosen?.id as number } } })) });
  const d = report.data;
  const unit: Unit = d?.meta.unit ?? 'items';
  const { open, panel } = useDrill(unit);
  if (versions.isSuccess && !chosen) return <ReportPage board={board} current="version-report"><ReportEmpty icon={Tags} title={t('reports.noVersions')} body={t('reports.noVersionsBody')} /></ReportPage>;
  const items = d?.items ?? [];
  const doneItems = items.filter((i) => i.done);
  const openItems = items.filter((i) => !i.done);
  const pts = series.data?.points ?? [];
  const fmt = (v: number) => withUnit(unit, unit === 'minutes' ? v * 60 : v);
  const lines: XYSeries[] = [
    { id: 'scope', name: t('reports.totalScope'), color: 'var(--color-chart-single)', step: true, marker: 'circle', values: pts.map((p) => (p.scope === null ? null : scaled(unit, p.scope))), format: fmt },
    { id: 'done', name: t('reports.completed'), color: 'var(--color-chart-done)', step: true, marker: 'square', values: pts.map((p) => (p.completed === null ? null : scaled(unit, p.completed))), format: fmt, drill: (i) => (pts[i].completedKeys.length ? drillOf(t('reports.doneBy', { date: dayLabel(pts[i].date) }), pts[i].completedKeys, unit, pts[i].completed ?? undefined) : undefined) },
  ];
  const summary = d ? t('reports.versionSummary', { version: d.subject.name, unit: unitName(unit), done: d.done, total: d.total, percent: Math.round(d.percentDone) }) : '';
  const ItemRows = ({ list }: { list: typeof items }) => (
    <tbody>{list.map((i) => <tr key={i.key}><td><Link to={`/browse/${i.key}`}>{i.key}</Link></td><td>{i.summary}</td><td>{i.statusName}</td>{unit !== 'items' && <td className={styles.end}>{plain(unit, i.estimateAtEnd)}</td>}</tr>)}</tbody>
  );
  const listTable = (title: string, list: typeof items) => (
    <section aria-label={title}>
      <h3 className={styles.sectionTitle}>{title} ({list.length})</h3>
      <div className={styles.tableWrap}><table className={styles.dataTable} aria-label={title}><thead><tr><th scope="col">{t('reports.colKey')}</th><th scope="col">{t('reports.colSummary')}</th><th scope="col">{t('reports.colStatus')}</th>{unit !== 'items' && <th scope="col" className={styles.end}>{unitName(unit)}</th>}</tr></thead><ItemRows list={list} /></table></div>
    </section>
  );
  return (
    <ReportPage board={board} current="version-report">
      {d && (
        <div className={styles.headerBlock}>
          <h2 className={styles.homeTitle}>{d.subject.name} {chosen && <Tag>{t(`reports.version_${chosen.status}` as 'reports.version_released')}</Tag>}</h2>
          <p className={styles.sentence}>{d.subject.releaseDate ? t('reports.releaseOn', { date: formatDate(d.subject.releaseDate, { withYear: true }) }) : t('reports.notSet')}</p>
        </div>
      )}
      <ChartFrame
        id="version" title={chosen ? t('reports.versionTitle', { version: chosen.name }) : t('reports.name_version_report')} subtitle={t('reports.versionSubtitle', { unit: unitName(unit) })} options={select}
        state={report.isPending || series.isPending ? 'loading' : report.isError ? 'error' : 'ready'} onRetry={() => void report.refetch()} onRefresh={() => void queryClient.invalidateQueries({ queryKey: ['reports', board.id] })}
        banners={<><ReportBanners board={board} meta={d?.meta} />{(d?.meta.hiddenByBoardFilter ?? 0) > 0 && <p className={styles.sentence}>{t('reports.boardItemsOnly', { board: d?.meta.boardName ?? board.name })}</p>}{d?.truncated && <MessageBanner type="information">{t('reports.truncated500')}</MessageBanner>}{d && d.unestimated > 0 && unit !== 'items' && <MessageBanner type="information" action={<Button size="compact" onClick={() => open(drillOf(t('reports.noEstimateShow', { statistic: unitName(unit) }), items.filter((i) => i.estimateAtEnd === 0).map((i) => i.key), unit))}>{t('reports.showThem')}</Button>}>{t('reports.noEstimateBanner', { count: d.unestimated, statistic: unitName(unit) })}</MessageBanner>}</>}
        tiles={d && (<>
          <StatTile value={withUnit(unit, d.estimate)} label={t('reports.scope')} hint={t('reports.itemsCount', { count: d.total })} />
          <StatTile value={withUnit(unit, d.doneEstimate)} label={t('reports.completed')} hint={t('reports.itemsCount', { count: d.done })} onClick={doneItems.length ? () => open(drillOf(t('reports.completed'), doneItems.map((i) => i.key), unit, d.doneEstimate)) : undefined} />
          <StatTile value={withUnit(unit, d.estimate - d.doneEstimate)} label={t('reports.notCompleted')} hint={t('reports.itemsCount', { count: d.total - d.done })} onClick={openItems.length ? () => open(drillOf(t('reports.notCompleted'), openItems.map((i) => i.key), unit, d.estimate - d.doneEstimate)) : undefined} />
          <StatTile value={d.unestimated} label={t('reports.withoutEstimate', { statistic: unitName(unit) })} />
          <StatTile value={`${Math.round(d.percentDone)}%`} label={t('reports.percentDone')} />
          <StatTile value={d.forecastDate ? formatDate(d.forecastDate, { withYear: true }) : t('reports.noForecast')} label={t('reports.forecast')} />
        </>)}
        plot={<XYChart labelledBy="version-title" summary={summary} xs={pts.map((p) => ({ key: p.date, label: shortDay(p.date), title: dayLabel(p.date) }))} series={lines} yTitle={axisName(unit)} tickFormat={(v) => plain('items', v)} height={360} referenceX={d?.subject.releaseDate && pts.findIndex((p) => p.date === d.subject.releaseDate) >= 0 ? { index: pts.findIndex((p) => p.date === d.subject.releaseDate), label: t('reports.releaseOn', { date: formatDate(d.subject.releaseDate) }) } : null} onDrill={open} />}
        legend={<Legend items={lines.map((s) => ({ id: s.id, name: s.name, color: s.color, shape: 'line' as const }))} />}
        after={<>{listTable(t('reports.listCompletedItems'), doneItems)}{listTable(t('reports.listNotCompletedItems'), openItems)}</>}
        tableCaption={summary}
        columns={[{ key: 'date', header: t('reports.colDate') }, { key: 'scope', header: `${t('reports.totalScope')} (${unitName(unit)})`, align: 'end' }, { key: 'done', header: `${t('reports.completed')} (${unitName(unit)})`, align: 'end' }]}
        rows={pts.map((p) => ({ date: dayLabel(p.date), scope: p.scope === null ? '' : plain(unit, p.scope), done: <DrillCell value={p.completed === null ? '' : plain(unit, p.completed)} target={p.completedKeys.length ? drillOf(t('reports.doneBy', { date: dayLabel(p.date) }), p.completedKeys, unit, p.completed ?? undefined) : undefined} onDrill={open} /> }))}
      />
      {panel}
    </ReportPage>
  );
}
