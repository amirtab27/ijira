import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Inbox, MoreHorizontal, Star } from 'lucide-react';
import { useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams, useSearchParams, Link } from 'react-router-dom';
import { api, unwrap } from '../../api/client';
import { usePageTitle } from '../../app/session';
import { Breadcrumbs, Button, DropdownMenu, EmptyState, PageTabs, Skeleton, type MenuEntry } from '../../components';
import { t } from '../../i18n';
import { PageState, pageStateFor } from '../../shell/PageState';
import { Backlog } from './Backlog';
import { SummaryTab } from './SummaryTab';
import { ReleasesTab } from './ReleasesTab';
import { ScrumBacklog } from './ScrumBacklog';
import { CreateBoardDialog, DeleteBoardDialog, ReleaseDialog } from './BoardAdmin';
import { ConfigureColumns } from './ConfigureColumns';
import { ReportsRoutes } from '../reports/ReportsRoutes';
import { BoardView } from './BoardView';
import { boardUrl, useBoard, useBoardData, useSpaceEvents } from './data';
import styles from './board.module.css';

/** /spaces/KEY/boards/ID and its tabs (tab-bar.md). Tabs exist only once their view does (P-02). */
export function BoardPage() {
  const { key = '', id: rawId } = useParams();
  const [params, setParams] = useSearchParams();
  const id = Number(rawId);
  const board = useBoard(id);
  const sprintParam = Number(params.get('sprint')) || undefined;
  const data = useBoardData(id, board.data !== undefined, sprintParam);
  useSpaceEvents(board.data?.spaceKey);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const stars = useQuery({ queryKey: ['me', 'stars'], queryFn: () => unwrap(api.GET('/api/v1/me/stars')), retry: false });
  const starred = stars.data?.items.some((s) => s.kind === 'board' && s.id === id) ?? false;
  const toggleStar = () => {
    const req = starred
      ? api.DELETE('/api/v1/me/stars/{kind}/{id}', { params: { path: { kind: 'board', id } } })
      : api.PUT('/api/v1/me/stars/{kind}/{id}', { params: { path: { kind: 'board', id } } });
    unwrap(req).then(() => queryClient.invalidateQueries({ queryKey: ['me', 'stars'] })).catch(() => {});
  };
  const [dialog, setDialog] = useState<'create' | 'delete' | 'release' | null>(null);
  const space = useQuery({ queryKey: ['spaces', 'one', key], queryFn: () => unwrap(api.GET('/api/v1/spaces/{key}', { params: { path: { key } } })), retry: false });
  const tab = pathname.includes('/reports') ? 'reports' : pathname.endsWith('/backlog') ? 'backlog' : pathname.endsWith('/releases') ? 'releases' : pathname.endsWith('/summary') ? 'summary' : 'board';
  usePageTitle(board.data ? (tab === 'reports' ? t('reports.pageTitle', { space: space.data?.name ?? key }) : tab === 'backlog' ? t('board.backlogTab', { space: space.data?.name ?? key }) : t('board.titleTab', { board: board.data.name, space: space.data?.name ?? key })) : t('spaces.page'));

  if (board.isPending) return <div className={styles.head}><Skeleton width="240px" height="var(--space-300)" /><Skeleton height="40px" /></div>;
  if (board.error) return <PageState kind={pageStateFor(board.error)} onRetry={() => void board.refetch()} />;
  const b = board.data;
  if (b.spaceKey.toLowerCase() !== key.toLowerCase()) return <PageState kind="notFound" />;
  const base = boardUrl(b.spaceKey, b.id);
  const scrum = b.type === 'scrum';
  const tabs = scrum
    ? [{ id: 'summary', label: t('summary.tab'), to: `${base}/summary` }, { id: 'backlog', label: t('scrum.tabBacklog'), to: `${base}/backlog` }, { id: 'board', label: t('scrum.tabSprints'), to: base }, { id: 'reports', label: t('reports.tab'), to: `${base}/reports` }, { id: 'releases', label: t('releases.tab'), to: `${base}/releases` }]
    : [
        { id: 'summary', label: t('summary.tab'), to: `${base}/summary` },
        ...(b.kanbanBacklog ? [{ id: 'backlog', label: t('board.tabBacklog'), to: `${base}/backlog` }] : []),
        { id: 'board', label: t('board.tabBoard'), to: base },
        { id: 'reports', label: t('reports.tab'), to: `${base}/reports` },
        { id: 'releases', label: t('releases.tab'), to: `${base}/releases` },
      ];
  const spaceName = space.data?.name ?? b.spaceKey;
  const menu: MenuEntry[] = [
    ...(b.canAdminister && b.type === 'kanban' ? [{ id: 'release', label: t('boardAdmin.release'), onSelect: () => setDialog('release') }] : []),
    ...(b.canConfigure ? [
      { id: 'columns', label: t('boardAdmin.configureColumns'), onSelect: () => setParams((p) => { const n = new URLSearchParams(p); n.set('dialog', 'columns'); return n; }) },
      { id: 'settings', label: t('boardAdmin.boardSettings'), onSelect: () => navigate(`${base}/settings/general`) },
    ] : []),
    ...(b.canAdminister ? [
      { id: 'create', label: t('boardAdmin.createBoard'), onSelect: () => setDialog('create') },
      { id: 'delete', label: t('boardAdmin.deleteBoard'), destructive: true, onSelect: () => setDialog('delete') },
    ] : []),
  ];
  return (
    <div className={styles.shell}>
      <div className={styles.head}>
        <Breadcrumbs items={[{ label: t('spaceSettings.crumbSpaces'), to: '/spaces' }, { label: b.spaceKey }]} />
        <div className={styles.titleRow}><h1 tabIndex={-1} className={styles.title}>{b.name}</h1><Button variant="icon" size="compact" aria-pressed={starred} label={t(starred ? 'board.unstarBoard' : 'board.starBoard')} icon={<Star size={20} aria-hidden="true" fill={starred ? 'currentColor' : 'none'} />} onClick={toggleStar} />{menu.length > 0 && <DropdownMenu align="end" items={menu} trigger={<Button variant="icon" label={t('boardAdmin.menu')} icon={<MoreHorizontal size={20} aria-hidden="true" />} />} />}</div>
        {tabs.length > 0 && <PageTabs aria-label={b.spaceKey} tabs={tabs} activeId={tab === 'reports' ? 'reports' : tab === 'releases' ? 'releases' : tab === 'summary' ? 'summary' : tab === 'backlog' && (scrum || b.kanbanBacklog) ? 'backlog' : 'board'} />}
      </div>
      <Routes>
        <Route path="backlog" element={scrum ? <ScrumBacklog board={b} /> : b.kanbanBacklog ? <Backlog board={b} /> : <Navigate to={base} replace />} />
        <Route index element={data.isPending ? <div className={styles.toolbar}><Skeleton width="200px" /></div> : data.error ? <PageState kind={pageStateFor(data.error)} onRetry={() => void data.refetch()} /> : scrum && !data.data.sprint ? <div className={styles.pad}><EmptyState icon={Inbox} title={t('scrum.activeNone')} description={t('scrum.activeNoneBody')} action={<Link to={`${base}/backlog`}>{t('scrum.goBacklog')}</Link>} /></div> : <BoardView board={b} data={data.data} />} />
        <Route path="reports/*" element={<ReportsRoutes board={b} />} />
        <Route path="summary" element={<SummaryTab spaceKey={b.spaceKey} />} />
        <Route path="releases" element={<ReleasesTab spaceKey={b.spaceKey} canAdminister={b.canAdminister} />} />
        <Route path="*" element={<Navigate to={base} replace />} />
      </Routes>
      {params.get('dialog') === 'columns' && b.canConfigure && <ConfigureColumns boardId={b.id} onClose={() => setParams((p) => { const n = new URLSearchParams(p); n.delete('dialog'); return n; })} />}
      {dialog === 'create' && <CreateBoardDialog spaceKey={b.spaceKey} spaceName={spaceName} onClose={() => setDialog(null)} />}
      {dialog === 'delete' && <DeleteBoardDialog board={b} spaceName={spaceName} lastBoard={(space.data?.boards.length ?? 2) <= 1} onClose={() => setDialog(null)} />}
      {dialog === 'release' && <ReleaseDialog board={b} onClose={() => setDialog(null)} />}
    </div>
  );
}
