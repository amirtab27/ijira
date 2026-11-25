import { useRef, useState, type ReactNode } from 'react';
import { ChartLine, CircleCheck, ListFilter, Lock, MoreHorizontal, RefreshCw, TrendingDown, ChartPie, Activity as ActivityIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Avatar, Button, DropdownMenu, EmptyState, Lozenge, MessageBanner, Modal, Skeleton, Spinner, type MenuEntry } from '../../components';
import { t } from '../../i18n';
import { formatDate, formatRelativeTime, todayDateOnly } from '../../lib/format';
import type { ApiSchemas } from '../../api/client';
import { useMe } from '../../app/session';
import { WorkTypeTile, PriorityGlyph, toAvatarUser } from '../spaces/shared';
import { itemUrl } from '../workItem/data';
import { sentence } from '../board/SummaryTab';
import { boardUrl, useBoard } from '../board/data';
import { DonutChart, type Slice } from '../reports/chart/DonutChart';
import { DataTable, DrillPanel, Legend, type TableColumn, type TableRow } from '../reports/chart/parts';
import { XYChart } from '../reports/chart/XYChart';
import type { DrillTarget } from '../reports/chart/ChartSurface';
import { dayLabel, plain, scaled, shortDay, unitName, withUnit } from '../reports/units';
import { dashboardsKey, useGadgetData, type Dashboard, type Gadget } from './data';
import styles from './dashboards.module.css';

const LOZENGE = { todo: 'todo', in_progress: 'inProgress', done: 'done' } as const;
export const gadgetName = (type: ApiSchemas['GadgetType']): string => t(`dashboards.gadget_${type}` as 'dashboards.gadget_filter_results');
const isChart = (type: ApiSchemas['GadgetType']) => type === 'sprint_burndown' || type === 'created_vs_resolved' || type === 'pie_chart';

type Data = ApiSchemas['GadgetDataDto'];

function ItemRow({ item, today }: { item: ApiSchemas['ForYouItemDto']; today: string }) {
  const overdue = item.dueDate && item.dueDate <= today && !item.status.isFinal;
  return (
    <tr>
      <td className={styles.keyCell}><WorkTypeTile icon={item.workType.icon as never} color={item.workType.color as never} label={item.workType.name} /><Link to={itemUrl(item.key)}>{item.key}</Link></td>
      <td className={styles.summaryCell}>{item.summary}</td>
      <td><Lozenge category={LOZENGE[item.status.category]}>{item.status.name}</Lozenge></td>
      <td>{item.priority && <PriorityGlyph icon={item.priority.icon as never} label={item.priority.name} />}</td>
      <td className={overdue ? styles.overdue : undefined}>{item.dueDate ? formatDate(item.dueDate) : '–'}</td>
    </tr>
  );
}

function Footer({ children }: { children: ReactNode }) { return <div className={styles.gadgetFooter}>{children}</div>; }

function FilterBody({ d }: { d: NonNullable<Data['filterResults']> }) {
  const cols = d.columns.map((c) => c.toLowerCase());
  const has = (k: string) => cols.includes(k.toLowerCase());
  if (d.rows.length === 0) return <EmptyState variant="compact" icon={ListFilter} title={t('dashboards.noFilterMatches')} />;
  return (
    <>
      <div className={styles.gadgetScroll}>
        <table className={styles.gadgetTable} aria-label={d.filterName}>
          <thead><tr><th scope="col">{t('reports.colKey')}</th><th scope="col">{t('reports.colSummary')}</th>{has('status') && <th scope="col">{t('reports.colStatus')}</th>}{has('assignee') && <th scope="col">{t('reports.colAssignee')}</th>}{has('priority') && <th scope="col">{t('dashboards.colPriority')}</th>}{has('worktype') && <th scope="col">{t('dashboards.colWorkType')}</th>}{has('duedate') && <th scope="col">{t('dashboards.colDue')}</th>}{has('updated') && <th scope="col">{t('dashboards.colUpdated')}</th>}</tr></thead>
          <tbody>
            {d.rows.map((r) => (
              <tr key={r.key}>
                <td className={styles.keyCell}><WorkTypeTile icon={r.workType.icon as never} color={r.workType.color as never} label={r.workType.name} /><Link to={itemUrl(r.key)}>{r.key}</Link></td>
                <td className={styles.summaryCell}>{r.summary}</td>
                {has('status') && <td><Lozenge category={LOZENGE[r.status.category]}>{r.status.name}</Lozenge></td>}
                {has('assignee') && <td><Avatar user={r.assignee ? toAvatarUser(r.assignee) : null} size="small" /></td>}
                {has('priority') && <td>{r.priority && <PriorityGlyph icon={r.priority.icon as never} label={r.priority.name} />}</td>}
                {has('worktype') && <td>{r.workType.name}</td>}
                {has('duedate') && <td>{r.dueDate ? formatDate(r.dueDate) : '–'}</td>}
                {has('updated') && <td>{formatRelativeTime(r.updatedAt)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Footer><span className={styles.sub}>{t('dashboards.showingOf', { n: d.rows.length, m: d.total })}</span><Link to={`/search?query=${encodeURIComponent(d.query)}`}>{t('reports.openInSearch')}</Link></Footer>
    </>
  );
}

function AssignedBody({ d }: { d: NonNullable<Data['assigned']> }) {
  const me = useMe().data;
  const today = todayDateOnly(new Date(), me?.timeZone);
  if (d.items.length === 0) return <EmptyState variant="compact" icon={CircleCheck} title={t('dashboards.nothingAssigned')} />;
  return (
    <>
      <div className={styles.gadgetScroll}>
        <table className={styles.gadgetTable} aria-label={t('dashboards.gadget_assigned_to_me')}>
          <thead><tr><th scope="col">{t('reports.colKey')}</th><th scope="col">{t('reports.colSummary')}</th><th scope="col">{t('reports.colStatus')}</th><th scope="col">{t('dashboards.colPriority')}</th><th scope="col">{t('dashboards.colDue')}</th></tr></thead>
          <tbody>{d.items.map((i) => <ItemRow key={i.key} item={i} today={today} />)}</tbody>
        </table>
      </div>
      <Footer><Link to="/for-you/assigned">{t('dashboards.viewAll')}</Link></Footer>
    </>
  );
}

function BoardLink({ boardId, path, children }: { boardId: number; path: string; children: ReactNode }) {
  const board = useBoard(boardId);
  if (!board.data) return null;
  return <Link to={`${boardUrl(board.data.spaceKey, boardId)}/reports/${path}`}>{children}</Link>;
}

function BurndownBody({ d, onTable }: { d: NonNullable<Data['burndown']>; onTable: (t: ReactNode) => void }) {
  const unit = d.unit;
  const fmt = (v: number) => withUnit(unit, unit === 'minutes' ? v * 60 : v);
  const pts = d.points;
  const num = (v: number | null) => (v === null ? null : scaled(unit, v));
  const lastActual = pts.reduce((a, p, i) => (p.actual ? i : a), -1);
  if (d.sprintId === null) return null;
  if (pts.length === 0 || pts.every((p) => (p.scope ?? 0) === 0)) return <EmptyState variant="compact" icon={TrendingDown} title={t('reports.nothingToBurn')} />;
  const summary = t('dashboards.burndownSummary', { sprint: d.sprintName ?? '', unit: unitName(unit), remaining: plain(unit, d.remaining ?? 0) });
  const rows = pts.map((p) => ({ date: dayLabel(p.date), remaining: p.remaining === null ? '' : plain(unit, p.remaining), guide: p.ideal === null ? '' : plain(unit, p.ideal), note: !p.working ? t('reports.nonWorkingDay') : '' }));
  const cols: TableColumn[] = [{ key: 'date', header: t('reports.colDate') }, { key: 'remaining', header: `${t('reports.remaining')} (${unitName(unit)})`, align: 'end' }, { key: 'guide', header: `${t('reports.guideline')} (${unitName(unit)})`, align: 'end' }, { key: 'note', header: t('reports.colNote') }];
  onTable(<DataTable caption={summary} columns={cols} rows={rows} label={gadgetName('sprint_burndown')} />);
  return (
    <>
      <p className={styles.sub}>{t('dashboards.remainingLine', { value: withUnit(unit, d.remaining ?? 0), days: d.daysLeft === null ? '–' : d.daysLeft })}</p>
      <XYChart
        labelledBy="" summary={summary} height={220} minWidth={240} onDrill={() => {}} yTitle={unitName(unit)} tickFormat={(v) => plain('items', v)}
        xs={pts.map((p) => ({ key: p.date, label: shortDay(p.date), title: dayLabel(p.date), nonWorking: !p.working }))}
        series={[
          { id: 'r', name: t('reports.remaining'), color: 'var(--color-chart-single)', step: true, marker: 'circle', values: pts.map((p) => num(p.remaining)), format: fmt },
          { id: 'g', name: t('reports.guideline'), color: 'var(--color-chart-guideline)', dashed: true, values: pts.map((p) => num(p.ideal)), format: fmt },
        ]}
        today={lastActual >= 0 && lastActual < pts.length - 1 ? lastActual : null}
      />
      <Footer><BoardLink boardId={d.boardId} path={`burndown?sprint=${d.sprintId}`}>{t('dashboards.openBurndown')}</BoardLink></Footer>
    </>
  );
}

function CvrBody({ d, onTable }: { d: NonNullable<Data['createdVsResolved']>; onTable: (t: ReactNode) => void }) {
  const pts = d.points;
  if (d.totalCreated + d.totalResolved === 0) return <EmptyState variant="compact" icon={ChartLine} title={t('reports.noActivity')} />;
  const summary = t('dashboards.cvrSummary', { source: d.sourceName, created: d.totalCreated, resolved: d.totalResolved });
  onTable(<DataTable caption={summary} label={gadgetName('created_vs_resolved')} columns={[{ key: 'date', header: t('reports.colPeriod') }, { key: 'c', header: t('reports.created'), align: 'end' }, { key: 'r', header: t('reports.resolvedWord'), align: 'end' }]} rows={pts.map((p) => ({ date: dayLabel(p.date), c: String(p.createdTotal), r: String(p.resolvedTotal) }))} />);
  return (
    <>
      <XYChart
        labelledBy="" summary={summary} height={220} minWidth={240} onDrill={() => {}} yTitle={t('reports.axisItems')} tickFormat={(v) => String(Math.round(v))}
        xs={pts.map((p) => ({ key: p.date, label: shortDay(p.date), title: dayLabel(p.date) }))}
        series={[
          { id: 'c', name: t('reports.created'), color: 'var(--color-chart-series-2)', marker: 'circle', values: pts.map((p) => p.createdTotal), format: (v) => String(Math.round(v)) },
          { id: 'r', name: t('reports.resolvedWord'), color: 'var(--color-chart-done)', marker: 'square', values: pts.map((p) => p.resolvedTotal), format: (v) => String(Math.round(v)) },
        ]}
      />
      <Legend items={[{ id: 'c', name: t('reports.created'), color: 'var(--color-chart-series-2)', shape: 'line' }, { id: 'r', name: t('reports.resolvedWord'), color: 'var(--color-chart-done)', shape: 'line' }]} />
      <Footer><span className={styles.sub}>{t('dashboards.createdResolved', { c: d.totalCreated, r: d.totalResolved })}</span>
        {d.boardId !== null ? <BoardLink boardId={d.boardId} path="created-vs-resolved">{t('dashboards.openFullReport')}</BoardLink> : d.filterId !== null ? <Link to={`/search?filter=${d.filterId}`}>{t('reports.openInSearch')}</Link> : null}
      </Footer>
    </>
  );
}

function PieBody({ d, onTable, onDrill }: { d: NonNullable<Data['pie']>; onTable: (t: ReactNode) => void; onDrill: (t: DrillTarget) => void }) {
  if (d.total === 0) return <EmptyState variant="compact" icon={ChartPie} title={t('reports.noPieItems')} />;
  const slices: Slice[] = d.segments.map((s, i) => ({ key: s.label + i, label: s.label, count: s.count, color: s.query === null && i === d.segments.length - 1 && d.segments.length > 7 ? 'var(--color-chart-other)' : `var(--color-chart-series-${(i % 7) + 1})`, share: `${Math.round((s.count / d.total) * 100)}%`, drill: s.query ? { title: s.label, query: s.query, count: s.count } : undefined }));
  const summary = t('dashboards.pieSummary', { source: d.sourceName, total: d.total, by: d.by });
  onTable(<DataTable caption={summary} label={gadgetName('pie_chart')} columns={[{ key: 'f', header: d.by }, { key: 'n', header: t('reports.tileItems'), align: 'end' }, { key: 's', header: t('reports.share'), align: 'end' }]} rows={slices.map((s) => ({ f: s.label, n: String(s.count), s: s.share }))} />);
  return (
    <>
      <div className={styles.pieRow}>
        <DonutChart labelledBy="" summary={summary} slices={slices} total={d.total} centerLabel={t('reports.axisItems').toLowerCase()} onDrill={onDrill} size={160} />
        <ul className={styles.pieList} aria-label={t('reports.legend')}>
          {slices.map((s) => (
            <li key={s.key}>
              <button type="button" className={styles.pieEntry} onClick={() => s.drill && onDrill(s.drill)} disabled={!s.drill}>
                <span className={styles.swatch} style={{ background: s.color }} aria-hidden="true" />{s.label}<span className={styles.pieCount}>{s.count} ({s.share})</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {d.boardId !== null && <Footer><BoardLink boardId={d.boardId} path={`pie-chart?by=${d.by}`}>{t('dashboards.openFullReport')}</BoardLink></Footer>}
    </>
  );
}

function ActivityBody({ d }: { d: NonNullable<Data['activity']> }) {
  if (d.items.length === 0) return <EmptyState variant="compact" icon={ActivityIcon} title={t('dashboards.noActivity')} />;
  return (
    <ul className={styles.feed}>
      {d.items.map((a, i) => (
        <li key={i} className={styles.feedRow}>
          <Avatar user={a.actor ? toAvatarUser(a.actor) : null} size="small" showTooltip={false} />
          <span className={styles.feedText}>{sentence(a).split(a.itemKey).flatMap((part, j, arr) => (j < arr.length - 1 ? [part, <Link key={j} to={itemUrl(a.itemKey)}>{a.itemKey}</Link>] : [part]))}</span>
          <span className={styles.sub}>{formatRelativeTime(a.at)}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * One gadget card (dashboards.md 3.4): header with title, Refresh and menu; a body for its type; and the loading, error,
 * needs-setup and unavailable states, so one gadget's failure never touches another. `inert` is edit mode.
 */
export function GadgetCard({ dashboard, gadget, canEdit, inert, onConfigure, onRemove, headerExtra, editControls, titleRef }: {
  dashboard: Dashboard; gadget: Gadget; canEdit: boolean; inert?: boolean; onConfigure: () => void; onRemove: () => void; headerExtra?: ReactNode; /** Edit mode: Move up, Move down and the menu. */ editControls?: ReactNode; titleRef?: (el: HTMLElement | null) => void;
}) {
  const queryClient = useQueryClient();
  const q = useGadgetData(dashboard.id, gadget.id, JSON.stringify([gadget.settings, dashboard.updatedAt]), gadget.configured);
  // The chart bodies hand over their data table while rendering; it is read when the menu opens it.
  const tableRef = useRef<ReactNode>(null);
  const [showTable, setShowTable] = useState(false);
  const [drill, setDrill] = useState<DrillTarget | null>(null);
  const title = gadget.title ?? gadgetName(gadget.type);
  const titleId = `gadget-${gadget.id}-title`;
  const d = q.data;
  const menu: MenuEntry[] = [
    ...(canEdit ? [{ id: 'configure', label: t('dashboards.configure'), onSelect: onConfigure }] : []),
    { id: 'refresh', label: t('reports.refresh'), onSelect: () => void q.refetch() },
    ...(isChart(gadget.type) && d?.status === 'ok' ? [{ id: 'table', label: t('reports.showTable'), onSelect: () => setShowTable(true) }] : []),
    ...(canEdit ? [{ id: 'remove', label: t('dashboards.remove'), destructive: true, onSelect: onRemove }] : []),
  ];
  const setTableNode = (node: ReactNode) => { tableRef.current = node; };
  let body: ReactNode;
  if (!gadget.configured) body = <div className={styles.gadgetBody}><EmptyState variant="compact" icon={ListFilter} title={t('dashboards.needsSetup')} action={canEdit ? <Button size="compact" onClick={onConfigure}>{t('dashboards.configure')}</Button> : undefined} /></div>;
  else if (q.isPending) body = <div className={styles.gadgetBody} aria-busy="true"><Skeleton height="24px" /><Skeleton height="24px" /><Skeleton height="24px" /></div>;
  else if (q.isError) body = <div className={styles.gadgetBody}><MessageBanner type="error" action={<Button size="compact" onClick={() => void q.refetch()}>{t('common.retry')}</Button>}>{t('dashboards.gadgetFailed')}</MessageBanner></div>;
  else if (d?.status === 'unavailable') body = <div className={styles.gadgetBody}><EmptyState variant="compact" icon={Lock} title={t('dashboards.unavailable')} action={canEdit ? <Button size="compact" onClick={onConfigure}>{t('dashboards.configure')}</Button> : undefined} /></div>;
  else if (d?.status === 'needs_setup' || !gadget.configured) body = <div className={styles.gadgetBody}><EmptyState variant="compact" icon={ListFilter} title={t('dashboards.needsSetup')} action={canEdit ? <Button size="compact" onClick={onConfigure}>{t('dashboards.configure')}</Button> : undefined} /></div>;
  else if (d) {
    body = (
      <div className={`${styles.gadgetBody} ${q.isFetching ? styles.refreshing : ''}`} {...(inert ? { inert: '' } : {})}>
        {d.filterResults && <FilterBody d={d.filterResults} />}
        {d.assigned && <AssignedBody d={d.assigned} />}
        {d.burndown && (d.burndown.sprintId === null
          ? <EmptyState variant="compact" icon={TrendingDown} title={t('dashboards.noActiveSprint')} description={t('dashboards.followsActive', { board: d.burndown.boardName })} />
          : <BurndownBody d={d.burndown} onTable={setTableNode} />)}
        {d.createdVsResolved && <CvrBody d={d.createdVsResolved} onTable={setTableNode} />}
        {d.pie && <PieBody d={d.pie} onTable={setTableNode} onDrill={setDrill} />}
        {d.activity && <ActivityBody d={d.activity} />}
      </div>
    );
  }
  return (
    <section className={`${styles.gadget} ${inert ? styles.gadgetEditing : ''}`} aria-labelledby={titleId}>
      <header className={styles.gadgetHeader}>
        {headerExtra}
        <div className={styles.gadgetTitleBlock}>
          <h2 id={titleId} ref={titleRef} tabIndex={-1} className={styles.gadgetTitle} title={title}>{title}</h2>
          {d?.subtitle && <span className={styles.sub}>{d.subtitle}</span>}
        </div>
        {inert && editControls}
        {!inert && (
          <>
            <Button variant="icon" size="compact" label={t('reports.refresh')} icon={q.isFetching && !q.isPending ? <Spinner size={16} delayed={false} /> : <RefreshCw size={16} aria-hidden="true" />} onClick={() => { void q.refetch(); void queryClient.invalidateQueries({ queryKey: [...dashboardsKey, dashboard.id, 'gadget', gadget.id] }); }} />
            <DropdownMenu align="end" items={menu} trigger={<Button variant="icon" size="compact" label={t('dashboards.moreActionsFor', { title })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />} />
          </>
        )}
      </header>
      {body}
      {showTable && <Modal open onOpenChange={(o) => { if (!o) setShowTable(false); }} size="medium" title={title} footer={<Button variant="primary" onClick={() => setShowTable(false)}>{t('common.close')}</Button>}>{tableRef.current}</Modal>}
      {drill && <DrillPanel target={drill} unit="items" onClose={() => setDrill(null)} />}
    </section>
  );
}
