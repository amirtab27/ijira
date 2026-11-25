import { useEffect, useState, type ReactNode } from 'react';
import { Table2 } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api, ApiError, unwrap, type ApiSchemas } from '../../../api/client';
import { Avatar, Button, Lozenge, MessageBanner, SidePanel, Skeleton } from '../../../components';
import { t } from '../../../i18n';
import { WorkTypeTile, toAvatarUser } from '../../spaces/shared';
import { itemUrl } from '../../workItem/data';
import styles from '../reports.module.css';
import type { DrillTarget } from './ChartSurface';
import { plain, type Unit } from '../units';

const LOZENGE = { todo: 'todo', in_progress: 'inProgress', done: 'done' } as const;

/** A summary figure; a button when it drills (charts.md 2, 5). */
export function StatTile({ value, label, hint, onClick, ariaLabel }: { value: ReactNode; label: string; hint?: string; onClick?: () => void; ariaLabel?: string }) {
  const body = (<><span className={styles.tileValue}>{value}</span><span className={styles.tileLabel}>{label}</span>{hint && <span className={styles.tileHint}>{hint}</span>}</>);
  return onClick
    ? <button type="button" className={`${styles.tile} ${styles.tileButton}`} onClick={onClick} aria-label={ariaLabel}>{body}</button>
    : <div className={styles.tile}>{body}</div>;
}

export interface LegendItem { id: string; name: string; color: string; shape?: 'swatch' | 'dashed' | 'line' | 'up' | 'down' | 'diamond' | 'square' | 'hatch'; pressed?: boolean; onToggle?: () => void }
export function Legend({ items, label }: { items: LegendItem[]; label?: string }) {
  if (items.length < 2) return null;
  return (
    <ul className={styles.legend} aria-label={label ?? t('reports.legend')}>
      {items.map((i) => (
        <li key={i.id}>
          {i.onToggle
            ? <button type="button" className={styles.legendButton} aria-pressed={i.pressed} onClick={i.onToggle}><Swatch item={i} />{i.name}</button>
            : <span className={styles.legendItem}><Swatch item={i} />{i.name}</span>}
        </li>
      ))}
    </ul>
  );
}
function Swatch({ item }: { item: LegendItem }) {
  const c = item.color;
  if (item.shape === 'dashed') return <span aria-hidden="true" className={styles.swatchDash} style={{ borderColor: c }} />;
  if (item.shape === 'line') return <span aria-hidden="true" className={styles.swatchLine} style={{ background: c }} />;
  if (item.shape === 'up') return <svg aria-hidden="true" width="12" height="12"><polygon points="6,1 11,11 1,11" style={{ fill: c }} /></svg>;
  if (item.shape === 'down') return <svg aria-hidden="true" width="12" height="12"><polygon points="1,1 11,1 6,11" style={{ fill: c }} /></svg>;
  if (item.shape === 'diamond') return <svg aria-hidden="true" width="12" height="12"><polygon points="6,0 12,6 6,12 0,6" style={{ fill: c }} /></svg>;
  return <span aria-hidden="true" className={styles.swatch} style={{ background: c }} />;
}

export interface TableColumn { key: string; header: string; align?: 'end' }
export type TableRow = Record<string, ReactNode>;

/** The data table alternative: a real table with the chart's numbers (charts.md 6.2). Over 100 rows it pages. */
export function DataTable({ caption, columns, rows, label }: { caption: string; columns: TableColumn[]; rows: TableRow[]; label: string }) {
  const [shown, setShown] = useState(100);
  const keep = columns.filter((c) => rows.some((r) => r[c.key] !== undefined && r[c.key] !== null && r[c.key] !== ''));
  return (
    <div className={styles.tableWrap}>
      <table className={styles.dataTable} aria-label={label}>
        <caption className={styles.caption}>{caption}</caption>
        <thead><tr>{keep.map((c) => <th key={c.key} scope="col" className={c.align === 'end' ? styles.end : undefined}>{c.header}</th>)}</tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={Math.max(1, keep.length)}>{t('reports.noData')}</td></tr>}
          {rows.slice(0, shown).map((r, i) => <tr key={i}>{keep.map((c) => <td key={c.key} className={c.align === 'end' ? styles.end : undefined}>{r[c.key] ?? ''}</td>)}</tr>)}
        </tbody>
      </table>
      {rows.length > shown && <Button size="compact" onClick={() => setShown((s) => s + 100)}>{t('reports.loadMore')}</Button>}
    </div>
  );
}

/** A table cell that drills: the value reads as a link and says what it opens (charts.md 6.2). */
export function DrillCell({ value, target, onDrill }: { value: string; target?: DrillTarget; onDrill: (t: DrillTarget) => void }) {
  if (!target || target.count === 0) return <>{value}</>;
  return <button type="button" className={styles.cellLink} aria-label={t('reports.cellDrill', { value })} onClick={() => onDrill(target)}>{value}</button>;
}

/** The chart frame (charts.md 2): title, subtitle, options, banners, tiles, plot, legend, data table, and the states. */
export function ChartFrame({ id, title, subtitle, options, banners, tiles, plot, legend, tableCaption, columns, rows, state, onRetry, onRefresh, refreshing, noTable, notes, after }: {
  id: string; title: string; subtitle: string; options?: ReactNode; banners?: ReactNode; tiles?: ReactNode; plot: ReactNode; legend?: ReactNode;
  tableCaption: string; columns: TableColumn[]; rows: TableRow[]; state: 'loading' | 'error' | 'ready' | { empty: ReactNode }; onRetry?: () => void; onRefresh?: () => void; refreshing?: boolean; noTable?: boolean; notes?: ReactNode; /** Under the legend, before the data table. */ after?: ReactNode;
}) {
  const [params, setParams] = useSearchParams();
  const open = params.get('table') === '1';
  const toggle = () => setParams((p) => { const n = new URLSearchParams(p); if (open) n.delete('table'); else n.set('table', '1'); return n; }, { replace: true });
  const titleId = `${id}-title`;
  const tableId = `${id}-table`;
  return (
    <section className={styles.frame} aria-labelledby={titleId} aria-busy={state === 'loading' || refreshing || undefined}>
      <div className={styles.frameHead}>
        <h2 id={titleId} className={styles.frameTitle}>{title}</h2>
        <div className={styles.frameActions}>
          {onRefresh && <Button variant="subtle" size="compact" onClick={onRefresh} loading={refreshing}>{t('reports.refresh')}</Button>}
          {!noTable && state !== 'loading' && <Button size="compact" icon={<Table2 size={16} aria-hidden="true" />} aria-expanded={open} aria-controls={tableId} onClick={toggle}>{t(open ? 'reports.hideTable' : 'reports.showTable')}</Button>}
        </div>
      </div>
      <p className={styles.subtitle}>{subtitle}</p>
      {options && <div className={styles.options}>{options}</div>}
      {banners}
      {state === 'loading' && <div className={styles.skeletons} aria-label={t('reports.loading')}><div className={styles.tileRow}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} height="72px" />)}</div><Skeleton height="var(--layout-chart-height)" /></div>}
      {state === 'error' && <MessageBanner type="error" action={onRetry && <Button size="compact" onClick={onRetry}>{t('common.retry')}</Button>}>{t('reports.chartFailed')}</MessageBanner>}
      {typeof state === 'object' && state.empty}
      {state === 'ready' && (
        <div className={refreshing ? styles.refreshing : undefined}>
          {tiles && <div className={styles.tileRow}>{tiles}</div>}
          {notes}
          <div className={styles.plotBox}>{plot}</div>
          {legend}
          {after}
        </div>
      )}
      {state === 'ready' && (noTable || open) && <div id={tableId}><DataTable caption={tableCaption} columns={columns} rows={rows} label={title} /></div>}
    </section>
  );
}

/** The drill-through panel (charts.md 5): the work items behind a mark, 25 at a time. */
export function DrillPanel({ target, unit, onClose }: { target: DrillTarget | null; unit: Unit; onClose: () => void }) {
  const navigate = useNavigate();
  const [, setParams] = useSearchParams();
  const loaded = useQuery({ queryKey: ['reports', 'drill-load', target?.loadKey], enabled: Boolean(target?.load), retry: false, queryFn: () => (target?.load as NonNullable<DrillTarget['load']>)() });
  const keys = target?.keys ?? loaded.data?.keys ?? [];
  const query = target?.query ?? (keys.length > 0 ? `key IN (${keys.map((k) => `"${k}"`).join(', ')}) ORDER BY key ASC` : null);
  useEffect(() => {
    if (target?.single) { setParams((p) => { const n = new URLSearchParams(p); n.set('item', target.single as string); return n; }); onClose(); }
  }, [target]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = useInfiniteQuery({
    queryKey: ['reports', 'drill', query], enabled: Boolean(target && !target.single && query && !(target.load && loaded.isPending)), initialPageParam: 0, retry: false,
    queryFn: ({ pageParam }) => unwrap(api.POST('/api/v1/work-items/search', { body: { query: query ?? '', limit: 25, offset: pageParam } })),
    getNextPageParam: (last, all) => (all.reduce((n, p) => n + p.items.length, 0) < last.total ? all.reduce((n, p) => n + p.items.length, 0) : undefined),
  });
  if (!target || target.single) return null;
  const rows = list.data?.pages.flatMap((p) => p.items) ?? [];
  const total = list.data?.pages[0]?.total;
  const stale = total !== undefined && !target.keys?.length ? false : total !== undefined && total !== target.count && keys.length === target.count;
  const value = (r: ApiSchemas['SearchRowDto']) => (unit === 'points' ? (r.storyPoints === null ? '–' : plain(unit, r.storyPoints)) : unit === 'minutes' ? (r.originalEstimateMinutes === null ? '–' : plain(unit, r.originalEstimateMinutes)) : '');
  return (
    <SidePanel open onOpenChange={(o) => { if (!o) onClose(); }} title={target.title} variant="notification" minWidth={420}>
      <div className={styles.drill}>
        <p className={styles.subtitle}>{target.detail ? `${target.detail}, ` : ''}{t('reports.workItemsCount', { count: target.count })}</p>
        {stale && <MessageBanner type="warning">{t('reports.staleList', { count: total ?? 0 })}</MessageBanner>}
        {loaded.isError && <MessageBanner type="error" action={<Button size="compact" onClick={() => void loaded.refetch()}>{t('common.retry')}</Button>}>{t(loaded.error instanceof ApiError && loaded.error.status === 404 ? 'reports.drillGone' : 'reports.drillFailed')}</MessageBanner>}
        {(list.isPending && query || loaded.isPending && target.load) && <div aria-busy="true">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} height="40px" />)}</div>}
        {list.isError && <MessageBanner type="error" action={<Button size="compact" onClick={() => void list.refetch()}>{t('common.retry')}</Button>}>{t('reports.drillFailed')}</MessageBanner>}
        {rows.length > 0 && (
          <table className={styles.dataTable} aria-label={target.title}>
            <thead><tr><th scope="col">{t('reports.colKey')}</th><th scope="col">{t('reports.colSummary')}</th><th scope="col">{t('reports.colStatus')}</th><th scope="col">{t('reports.colAssignee')}</th>{unit !== 'items' && <th scope="col" className={styles.end}>{t('reports.colEstimate')}</th>}</tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key}>
                  <td className={styles.keyCell}><WorkTypeTile icon={r.workType.icon as never} color={r.workType.color as never} label={r.workType.name} /><Link to={itemUrl(r.key)}>{r.key}</Link></td>
                  <td><Link to={itemUrl(r.key)}>{r.summary}</Link></td>
                  <td><Lozenge category={LOZENGE[r.status.category]}>{r.status.name}</Lozenge></td>
                  <td><Avatar user={r.assignee ? toAvatarUser(r.assignee) : null} size="small" /></td>
                  {unit !== 'items' && <td className={styles.end}>{value(r)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {list.hasNextPage && <Button loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>{t('reports.loadMore')}</Button>}
        {query && <Button onClick={() => navigate(`/search?query=${encodeURIComponent(query)}`)}>{t('reports.openInSearch')}</Button>}
      </div>
    </SidePanel>
  );
}
