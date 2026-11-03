import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, ApiError, unwrap } from '../../api/client';
import { useMe, usePageTitle } from '../../app/session';
import { Avatar, Button, DropdownMenu, PageTabs, Table, useToast, type TableColumn } from '../../components';
import { t } from '../../i18n';
import { formatDate } from '../../lib/format';
import { PageState } from '../../shell/PageState';
import { ArchiveDeleteDialog } from './settings/DetailsPage';
import { toAvatarUser, type Space } from './shared';
import styles from './spaces.module.css';
import { MoreHorizontal } from 'lucide-react';

const TABS = ['active', 'archived', 'trash'] as const;
type Tab = (typeof TABS)[number];

/** /settings/spaces (SP-03, P-39): archive, restore, delete and trash. Site admins only. */
export function SpacesAdmin() {
  usePageTitle(t('spacesAdmin.page'));
  const me = useMe().data;
  const toast = useToast();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const tab: Tab = TABS.find((x) => x === params.get('tab')) ?? 'active';
  const [dialog, setDialog] = useState<{ kind: 'archive' | 'delete'; space: Space } | null>(null);

  const query = useInfiniteQuery({
    queryKey: ['spaces', 'admin', tab],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => unwrap(api.GET('/api/v1/spaces', { params: { query: { cursor: pageParam, limit: 50, state: tab, sort: 'name', dir: 'asc' } } })),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: me?.siteRole === 'admin',
    retry: false,
  });
  if (me && me.siteRole !== 'admin') return <PageState kind="denied" site />;
  if (query.error instanceof ApiError && query.error.status === 403) return <PageState kind="denied" site />;

  const rows = query.data?.pages.flatMap((p) => p.items) ?? [];
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['spaces'] });
  const restore = async (s: Space) => {
    try {
      if (tab === 'trash') await unwrap(api.POST('/api/v1/spaces/trash/{key}/restore', { params: { path: { key: s.key } } }));
      else await unwrap(api.POST('/api/v1/spaces/{key}/unarchive', { params: { path: { key: s.key } } }));
      refresh();
      toast.show({ type: 'success', message: t('spacesAdmin.restored', { name: s.name }) });
    } catch {
      toast.show({ type: 'error', message: t('spacesAdmin.actionFailed') });
    }
  };

  const name: TableColumn<Space> = {
    id: 'name', header: t('spacesAdmin.colName'),
    render: (s) => (tab === 'trash' ? s.name : <Link to={`/spaces/${s.key}/settings/details`} className={styles.link}>{s.name}</Link>),
  };
  const key: TableColumn<Space> = { id: 'key', header: t('spacesAdmin.colKey'), width: '96px', render: (s) => s.key };
  const lead: TableColumn<Space> = {
    id: 'lead', header: t('spacesAdmin.colLead'), width: '200px',
    render: (s) => <span className={styles.leadCell}><Avatar user={toAvatarUser(s.lead)} size="small" showTooltip={false} />{s.lead.displayName}</span>,
  };
  const date = (id: string, header: string, pick: (s: Space) => string | null): TableColumn<Space> => ({
    id, header, width: '140px', render: (s) => { const v = pick(s); return v ? formatDate(v, { withYear: true, timeZone: me?.timeZone }) : t('spaces.none'); },
  });
  const actionItems = (s: Space) => {
    if (tab === 'active') return [
      { id: 'archive', label: t('spacesAdmin.archive'), onSelect: () => setDialog({ kind: 'archive', space: s }) },
      { id: 'delete', label: t('spacesAdmin.delete'), destructive: true, onSelect: () => setDialog({ kind: 'delete', space: s }) },
    ];
    if (tab === 'archived') return [
      { id: 'restore', label: t('spacesAdmin.restore'), onSelect: () => void restore(s) },
      { id: 'delete', label: t('spacesAdmin.delete'), destructive: true, onSelect: () => setDialog({ kind: 'delete', space: s }) },
    ];
    return [{ id: 'restore', label: t('spacesAdmin.restore'), onSelect: () => void restore(s) }];
  };
  const columns: TableColumn<Space>[] = [
    name, key,
    ...(tab === 'trash' ? [] : [lead]),
    ...(tab === 'active' ? [{ id: 'items', header: t('spacesAdmin.colItems'), width: '80px', render: (s: Space) => s.itemCount ?? t('spaces.none') }] : []),
    ...(tab === 'archived' ? [date('archivedOn', t('spacesAdmin.colArchivedOn'), (s) => s.archivedAt)] : []),
    ...(tab === 'trash' ? [date('deletedOn', t('spacesAdmin.colDeletedOn'), (s) => s.deletedAt), date('purgedOn', t('spacesAdmin.colPurgedOn'), (s) => s.purgeAt)] : []),
    {
      id: 'actions', header: t('common.moreActions'), width: '48px',
      render: (s) => (
        <DropdownMenu
          align="end" items={actionItems(s)}
          trigger={<Button variant="icon" size="compact" label={t('spacesAdmin.menuLabel', { name: s.name })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />}
        />
      ),
    },
  ];
  const emptyText = t(tab === 'active' ? 'spacesAdmin.emptyActive' : tab === 'archived' ? 'spacesAdmin.emptyArchived' : 'spacesAdmin.emptyTrash');
  return (
    <div className={styles.page}>
      <h1 tabIndex={-1} className={styles.title}>{t('spacesAdmin.title')}</h1>
      <div style={{ margin: 'var(--space-200) 0' }}>
        <PageTabs
          aria-label={t('spacesAdmin.tabs')}
          activeId={tab}
          tabs={[
            { id: 'active', label: t('spacesAdmin.tabActive'), to: '/settings/spaces' },
            { id: 'archived', label: t('spacesAdmin.tabArchived'), to: '/settings/spaces?tab=archived' },
            { id: 'trash', label: t('spacesAdmin.tabTrash'), to: '/settings/spaces?tab=trash' },
          ]}
        />
      </div>
      <Table
        aria-label={t('spacesAdmin.title')} columns={columns} rows={rows} getRowId={(s) => String(s.id)} getRowLabel={(s) => s.name}
        loading={query.isPending} error={query.isError} errorMessage={t('spacesAdmin.loadFailed')} onRetry={() => void query.refetch()}
        empty={<p className={styles.sentence}>{emptyText}</p>}
      />
      {query.hasNextPage && <Button className={styles.loadMore} loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>{t('spaces.loadMore')}</Button>}
      {dialog && <ArchiveDeleteDialog kind={dialog.kind} space={dialog.space} onClose={() => setDialog(null)} onDone={refresh} />}
    </div>
  );
}
