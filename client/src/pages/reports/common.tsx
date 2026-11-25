import { useState, type ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Button, EmptyState, MessageBanner, Select, type SelectOption } from '../../components';
import { t } from '../../i18n';
import type { Board } from '../board/data';
import { boardUrl } from '../board/data';
import { GROUPS, offered, reportName } from './catalog';
import { DrillPanel } from './chart/parts';
import type { DrillTarget } from './chart/ChartSurface';
import { nonFinalLastStatus, type Meta } from './data';
import type { Unit } from './units';
import type { LucideIcon } from 'lucide-react';
import styles from './reports.module.css';

export const reportsBase = (board: Board) => `${boardUrl(board.spaceKey, board.id)}/reports`;

/** Back link and the report switch (reports-tab.md 2.3). */
export function ReportNav({ board, current }: { board: Board; current: string }) {
  const navigate = useNavigate();
  const scrum = board.type === 'scrum';
  const options: SelectOption[] = GROUPS.flatMap((g) => offered(scrum).filter((r) => r.group === g)).map((r) => ({ value: r.route, label: reportName(r.id) }));
  return (
    <div className={styles.nav}>
      <Link to={reportsBase(board)} className={styles.backLink}><ChevronLeft size={16} aria-hidden="true" />{t('reports.allReports')}</Link>
      <Select className={styles.navSelect} label={t('reports.reportSwitch')} hideLabel options={options} value={options.find((o) => o.value === current) ?? null} onChange={(o) => { if (o) navigate(`${reportsBase(board)}/${o.value}`); }} />
    </div>
  );
}

/** The drill-through panel state of a report page. */
export function useDrill(unit: Unit) {
  const [target, setTarget] = useState<DrillTarget | null>(null);
  return { open: setTarget, panel: <DrillPanel target={target} unit={unit} onClose={() => setTarget(null)} /> };
}

/** Information banners every report may show: a last column that isn't final (charts.md 1), and what the history couldn't answer. */
export function ReportBanners({ board, meta, extra }: { board: Board; meta?: Meta; extra?: ReactNode }) {
  // The report says which statuses it left out; the board's own columns are the fallback while it loads.
  const status = meta ? (meta.lastColumnNotFinal ? meta.lastColumnNonFinalStatuses.join(', ') : null) : nonFinalLastStatus(board);
  return (
    <>
      {status && (
        <MessageBanner type="information" action={board.canConfigure ? <Link to={`${boardUrl(board.spaceKey, board.id)}?dialog=columns`}>{t('boardAdmin.configureColumns')}</Link> : undefined}>
          {t('reports.lastNotFinal', { status })}
        </MessageBanner>
      )}
      {meta?.warnings.map((w) => <MessageBanner key={w} type="information">{w}</MessageBanner>)}
      {extra}
    </>
  );
}

export function ReportEmpty({ icon, title, body, action }: { icon: LucideIcon; title: string; body: string; action?: ReactNode }) {
  return <EmptyState icon={icon} title={title} description={body} action={action} />;
}

export function ReportPage({ board, current, children }: { board: Board; current: string; children: ReactNode }) {
  return <div className={styles.page}><ReportNav board={board} current={current} />{children}</div>;
}

/** A page setting kept in the URL so a view can be bookmarked (charts.md 7). */
export function useParam(name: string): [string | null, (value: string | null) => void] {
  const [params, setParams] = useSearchParams();
  return [params.get(name), (value) => setParams((p) => { const n = new URLSearchParams(p); if (value === null || value === '') n.delete(name); else n.set(name, value); return n; }, { replace: true })];
}

export function RetryBanner({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <MessageBanner type="error" action={<Button size="compact" onClick={onRetry}>{t('common.retry')}</Button>}>{message}</MessageBanner>;
}
