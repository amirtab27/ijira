import { useQueryClient } from '@tanstack/react-query';
import { LayoutDashboard, MoreHorizontal } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, unwrap } from '../../api/client';
import { usePageTitle } from '../../app/session';
import { Avatar, Button, DropdownMenu, EmptyState, PageTabs, Table, Tag, TextField, useToast, type TableColumn } from '../../components';
import { t } from '../../i18n';
import { formatRelativeTime } from '../../lib/format';
import { useDebounced } from '../../lib/useDebounced';
import { toAvatarUser } from '../spaces/shared';
import { DashboardDialog, DeleteDashboardDialog, ShareDialog } from './dialogs';
import { dashboardsKey, useDashboardList, type DashboardSummary } from './data';
import styles from './dashboards.module.css';

/** /dashboards (dashboards.md 2): my dashboards and the ones shared with me. */
export function DashboardsPage() {
  usePageTitle(t('dashboards.page'));
  const toast = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'shared' ? 'shared' : 'mine';
  const urlSearch = params.get('q') ?? '';
  const [text, setText] = useState(urlSearch);
  const search = useDebounced(text, 300).trim();
  const [dialog, setDialog] = useState<{ kind: 'create' } | { kind: 'edit' | 'share' | 'delete'; d: DashboardSummary } | null>(null);
  useEffect(() => {
    if (search !== urlSearch) setParams((p) => { const n = new URLSearchParams(p); if (search) n.set('q', search); else n.delete('q'); return n; }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);
  const list = useDashboardList(tab, urlSearch);
  const rows = list.data?.pages.flatMap((p) => p.items) ?? [];
  const refresh = () => void queryClient.invalidateQueries({ queryKey: dashboardsKey });

  const setDefault = async (d: DashboardSummary, on: boolean) => {
    try { await unwrap(api.PUT('/api/v1/dashboards/{id}/default', { params: { path: { id: d.id } }, body: { isDefault: on } })); refresh(); toast.show({ type: 'success', message: on ? t('dashboards.nowDefault', { name: d.name }) : t('dashboards.noLongerDefault', { name: d.name }) }); } catch { toast.show({ type: 'error', message: t('dashboards.actionFailed') }); }
  };
  const copy = async (d: DashboardSummary) => {
    try { const c = await unwrap(api.POST('/api/v1/dashboards/{id}/copy', { params: { path: { id: d.id } }, body: {} })); refresh(); toast.show({ type: 'success', message: t('dashboards.copied', { name: c.name }) }); navigate(`/dashboards/${c.id}`); } catch { toast.show({ type: 'error', message: t('dashboards.actionFailed') }); }
  };
  const sharing = (d: DashboardSummary) => (d.sharing.level === 'private' ? t('dashboards.private') : d.sharing.level === 'space' ? t('dashboards.sharedWithSpace', { name: d.sharing.spaceName ?? '' }) : t('dashboards.sharedWithGroup', { name: d.sharing.groupName ?? '' }));
  const columns: TableColumn<DashboardSummary>[] = [
    { id: 'name', header: t('dashboards.name'), render: (d) => <span className={styles.nameCell}><LayoutDashboard size={20} aria-hidden="true" /><Link to={`/dashboards/${d.id}`}>{d.name}</Link>{d.isDefault && <Tag>{t('dashboards.default')}</Tag>}</span> },
    ...(tab === 'shared' ? [{ id: 'owner', header: t('dashboards.owner'), width: '200px', render: (d: DashboardSummary) => <span className={styles.nameCell}><Avatar user={toAvatarUser(d.owner)} size="small" />{d.owner.displayName}</span> }] : []),
    { id: 'sharing', header: t('dashboards.sharedWith'), width: '200px', render: sharing },
    { id: 'gadgets', header: t('dashboards.gadgets'), width: '96px', render: (d) => d.gadgetCount },
    { id: 'updated', header: t('dashboards.updated'), width: '120px', render: (d) => formatRelativeTime(d.updatedAt) },
    {
      id: 'actions', header: t('dashboards.actions'), width: '48px',
      render: (d) => (
        <DropdownMenu
          align="end"
          items={d.canEdit
            ? [
              { id: 'open', label: t('dashboards.open'), onSelect: () => navigate(`/dashboards/${d.id}`) },
              { id: 'edit', label: t('dashboards.editDetails'), onSelect: () => setDialog({ kind: 'edit', d }) },
              { id: 'share', label: t('dashboards.share'), onSelect: () => setDialog({ kind: 'share', d }) },
              { id: 'default', label: t(d.isDefault ? 'dashboards.removeDefault' : 'dashboards.setDefault'), onSelect: () => void setDefault(d, !d.isDefault) },
              { id: 'delete', label: t('dashboards.delete'), destructive: true, onSelect: () => setDialog({ kind: 'delete', d }) },
            ]
            : [{ id: 'open', label: t('dashboards.open'), onSelect: () => navigate(`/dashboards/${d.id}`) }, { id: 'copy', label: t('dashboards.copy'), onSelect: () => void copy(d) }]}
          trigger={<Button variant="icon" size="compact" label={t('dashboards.menuLabel', { name: d.name })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />}
        />
      ),
    },
  ];
  const filtered = Boolean(urlSearch);
  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 tabIndex={-1} className={styles.title}>{t('dashboards.title')}</h1>
        <Button variant="primary" onClick={() => setDialog({ kind: 'create' })}>{t('dashboards.createTitle')}</Button>
      </div>
      <PageTabs aria-label={t('dashboards.title')} activeId={tab} tabs={[{ id: 'mine', label: t('dashboards.tabMine'), to: '/dashboards' }, { id: 'shared', label: t('dashboards.tabShared'), to: '/dashboards?tab=shared' }]} />
      <div className={styles.toolbar}><TextField variant="search" hideLabel label={t('dashboards.search')} placeholder={t('dashboards.search')} className={styles.search} value={text} onValueChange={setText} /></div>
      <div className={styles.tableWrap}>
        <Table
          aria-label={t(tab === 'mine' ? 'dashboards.tabMine' : 'dashboards.tabShared')} columns={columns} rows={rows} getRowId={(d) => String(d.id)} getRowLabel={(d) => d.name}
          loading={list.isPending} skeletonRows={8} error={list.isError} errorMessage={t('dashboards.loadFailed')} onRetry={() => void list.refetch()}
          empty={filtered
            ? <EmptyState variant="compact" icon={LayoutDashboard} title={t('dashboards.noMatches')} action={<Button onClick={() => { setText(''); setParams(new URLSearchParams(tab === 'shared' ? { tab: 'shared' } : {}), { replace: true }); }}>{t('common.clearFilters')}</Button>} />
            : tab === 'mine'
              ? <EmptyState variant="compact" icon={LayoutDashboard} title={t('dashboards.noDashboards')} description={t('dashboards.noDashboardsBody')} action={<Button variant="primary" onClick={() => setDialog({ kind: 'create' })}>{t('dashboards.createTitle')}</Button>} />
              : <EmptyState variant="compact" icon={LayoutDashboard} title={t('dashboards.nothingShared')} />}
        />
      </div>
      {list.hasNextPage && <Button loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>{t('reports.loadMore')}</Button>}
      {dialog?.kind === 'create' && <DashboardDialog onClose={() => setDialog(null)} onDone={(d) => { setDialog(null); refresh(); navigate(`/dashboards/${d.id}`); }} />}
      {dialog?.kind === 'edit' && <DashboardDialog dashboard={dialog.d} onClose={() => setDialog(null)} onDone={() => { setDialog(null); refresh(); }} />}
      {dialog?.kind === 'share' && <ShareDialog dashboard={dialog.d} onClose={() => setDialog(null)} onDone={() => { setDialog(null); refresh(); }} />}
      {dialog?.kind === 'delete' && <DeleteDashboardDialog dashboard={dialog.d} onClose={() => setDialog(null)} onDone={() => { const name = dialog.d.name; setDialog(null); refresh(); toast.show({ type: 'success', message: t('dashboards.deleted', { name }) }); }} />}
    </div>
  );
}
