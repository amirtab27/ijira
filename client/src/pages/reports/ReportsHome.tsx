import { AgentsReport } from './AgentsReport';
import { useMe } from '../../app/session';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Button, MessageBanner, Skeleton } from '../../components';
import { t } from '../../i18n';
import type { Board } from '../board/data';
import { GROUPS, offered, reportName, reportText } from './catalog';
import { StatTile } from './chart/parts';
import { ReportBanners, reportsBase } from './common';
import { reportSummaryKey, useReportSummary } from './data';
import styles from './reports.module.css';

/** Reports home (reports-tab.md 2): tiles that add up, and the cards for the reports this board type offers. */
export function ReportsHome({ board }: { board: Board }) {
  const viewer = useMe().data?.id;
  const summary = useReportSummary(board.id);
  const queryClient = useQueryClient();
  const scrum = board.type === 'scrum';
  const s = summary.data;
  const active = s?.activeSprint ?? null;
  const headline = (id: string): string | null => {
    if (!s) return null;
    if (id === 'burndown' || id === 'burnup' || id === 'sprint-report') return active ? active.name : t('reports.noActiveSprint');
    if (id === 'completed-sprints') return t('reports.completedCount', { count: s.completedSprintCount });
    if (id === 'velocity') return s.completedSprintCount === 0 ? t('reports.noCompletedSprints') : null;
    return null;
  };
  return (
    <div className={styles.page}>
      {s?.activity && <AgentsReport scrum={scrum} key={board.id + "/" + viewer} rows={s.activity ?? []} />}
      <div className={styles.homeRow}>
        <div>
          <h2 className={styles.homeTitle}>{t('reports.title')}</h2>
          <p className={styles.sentence}>{t('reports.homeSubtitle', { board: board.name })}</p>
        </div>
        <Button variant="subtle" size="compact" loading={summary.isFetching} onClick={() => void queryClient.invalidateQueries({ queryKey: reportSummaryKey(board.id) })}>{t('reports.refresh')}</Button>
      </div>
      <ReportBanners board={board} meta={s?.meta} />
      {summary.isError && <MessageBanner type="error" action={<Button size="compact" onClick={() => void summary.refetch()}>{t('common.retry')}</Button>}>{t('reports.tilesFailed')}</MessageBanner>}
      {summary.isPending && <div className={styles.tileRow}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} height="72px" />)}</div>}
      {s && (
        <div className={styles.tileRow}>
          <StatTile value={s.itemCount} label={t('reports.tileItems')} />
          <StatTile value={s.doneCount} label={t('reports.tileDone')} />
          <StatTile value={s.openCount} label={t('reports.tileNotDone')} />
          {scrum && (active
            ? <Link to={`${reportsBase(board)}/burndown?sprint=${active.id}`} className={`${styles.tile} ${styles.tileButton}`} style={{ textDecoration: 'none' }}><span className={styles.tileValue}>{active.name}</span><span className={styles.tileLabel}>{t('reports.tileActiveSprint')}</span></Link>
            : <div className={styles.tile}><span className={styles.tileLabel}>{t('reports.noActiveSprint')}</span></div>)}
        </div>
      )}
      {GROUPS.map((g) => {
        const list = offered(scrum).filter((r) => r.group === g);
        if (list.length === 0) return null;
        return (
          <section key={g} aria-labelledby={`grp-${g}`}>
            <h3 id={`grp-${g}`} className={styles.groupTitle}>{t(`reports.group_${g}` as 'reports.group_sprint')}</h3>
            <ul className={styles.cards}>
              {list.map((r) => {
                const figure = headline(r.id);
                return (
                  <li key={r.id}>
                    <Link to={`${reportsBase(board)}/${r.route}`} className={styles.card}>
                      <span className={styles.cardName}><r.icon size={20} aria-hidden="true" className={styles.cardIcon} />{reportName(r.id)}</span>
                      <span className={styles.cardText}>{reportText(r.id)}</span>
                      {figure && <span className={styles.cardFigure}>{figure}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
