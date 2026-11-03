import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { usePageTitle } from '../../app/session';
import { Breadcrumbs, MessageBanner, PageTabs, Skeleton } from '../../components';
import { t } from '../../i18n';
import { PageState, pageStateFor } from '../../shell/PageState';
import { Backlog } from './Backlog';
import { BoardView } from './BoardView';
import { boardUrl, useBoard, useBoardData, useSpaceEvents } from './data';
import styles from './board.module.css';

/** /spaces/KEY/boards/ID and its tabs (tab-bar.md). Tabs exist only once their view does (P-02). */
export function BoardPage() {
  const { key = '', id: rawId } = useParams();
  const id = Number(rawId);
  const board = useBoard(id);
  const data = useBoardData(id, board.data?.type === 'kanban');
  useSpaceEvents(board.data?.spaceKey);
  const { pathname } = useLocation();
  const tab = pathname.endsWith('/backlog') ? 'backlog' : 'board';
  const spaceName = key;
  usePageTitle(board.data ? (tab === 'backlog' ? t('board.backlogTab', { space: spaceName }) : t('board.titleTab', { board: board.data.name, space: spaceName })) : t('spaces.page'));

  if (board.isPending) return <div className={styles.head}><Skeleton width="240px" height="var(--space-300)" /><Skeleton height="40px" /></div>;
  if (board.error) return <PageState kind={pageStateFor(board.error)} onRetry={() => void board.refetch()} />;
  const b = board.data;
  if (b.spaceKey.toLowerCase() !== key.toLowerCase()) return <PageState kind="notFound" />;
  const base = boardUrl(b.spaceKey, b.id);
  const tabs = b.type === 'kanban'
    ? [
        ...(b.kanbanBacklog ? [{ id: 'backlog', label: t('board.tabBacklog'), to: `${base}/backlog` }] : []),
        { id: 'board', label: t('board.tabBoard'), to: base },
      ]
    : [];
  return (
    <div className={styles.shell}>
      <div className={styles.head}>
        <Breadcrumbs items={[{ label: t('spaceSettings.crumbSpaces'), to: '/spaces' }, { label: b.spaceKey }]} />
        <div className={styles.titleRow}><h1 tabIndex={-1} className={styles.title}>{b.name}</h1></div>
        {tabs.length > 0 && <PageTabs aria-label={b.spaceKey} tabs={tabs} activeId={tab === 'backlog' && b.kanbanBacklog ? 'backlog' : 'board'} />}
      </div>
      {b.type === 'scrum' ? (
        <div className={styles.pad}><MessageBanner type="information">{t('board.scrumLater')}</MessageBanner></div>
      ) : (
        <Routes>
          <Route path="backlog" element={b.kanbanBacklog ? <Backlog board={b} /> : <Navigate to={base} replace />} />
          <Route index element={data.isPending ? <div className={styles.toolbar}><Skeleton width="200px" /></div> : data.error ? <PageState kind={pageStateFor(data.error)} onRetry={() => void data.refetch()} /> : <BoardView board={b} data={data.data} />} />
          <Route path="*" element={<Navigate to={base} replace />} />
        </Routes>
      )}
    </div>
  );
}
