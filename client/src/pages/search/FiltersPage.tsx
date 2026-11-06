import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { MoreHorizontal, Star } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError, unwrap, type ApiSchemas } from '../../api/client';
import { useMe, usePageTitle } from '../../app/session';
import { Avatar, Button, ConfirmDialog, DropdownMenu, EmptyState, Modal, PageTabs, Table, TextField, Tooltip, useToast, type TableColumn } from '../../components';
import { t } from '../../i18n';
import { useDebounced } from '../../lib/useDebounced';
import { SaveFilterDialog } from './SearchPage';
import styles from './search.module.css';

type Filter = ApiSchemas['SavedFilterDto'];
type Tab = ApiSchemas['FilterTab'];

/** /filters (SE-04, section 4.4). */
export function FiltersPage() {
  usePageTitle(t('filters.page'));
  const me = useMe().data;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [params] = useSearchParams();
  const admin = me?.siteRole === 'admin';
  const tabs: Tab[] = admin ? ['starred', 'mine', 'shared', 'all'] : ['starred', 'mine', 'shared'];
  const tab = (tabs.find((x) => x === params.get('tab')) ?? 'mine') as Tab;
  const [text, setText] = useState('');
  const search = useDebounced(text.trim(), 300);
  const [dialog, setDialog] = useState<{ kind: 'delete' | 'duplicate' | 'edit'; filter: Filter } | null>(null);
  const query = useInfiniteQuery({
    queryKey: ['filters', 'list', tab, search], initialPageParam: undefined as string | undefined, retry: false,
    queryFn: ({ pageParam }) => unwrap(api.GET('/api/v1/filters', { params: { query: { tab, search: search || undefined, cursor: pageParam, limit: 50 } } })),
    getNextPageParam: (l) => l.nextCursor ?? undefined,
  });
  const rows = query.data?.pages.flatMap((p) => p.items) ?? [];
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['filters'] });
  const toggleStar = (f: Filter) => {
    const req = f.starred ? api.DELETE('/api/v1/me/stars/{kind}/{id}', { params: { path: { kind: 'filter', id: f.id } } }) : api.PUT('/api/v1/me/stars/{kind}/{id}', { params: { path: { kind: 'filter', id: f.id } } });
    unwrap(req).then(refresh).catch(() => toast.show({ type: 'error', message: t('filters.actionFailed') }));
  };
  const sharedWith = (f: Filter) => (f.sharing.level === 'private' ? t('filters.private') : f.sharing.level === 'everyone' ? t('filters.everyone') : f.sharing.level === 'space' ? f.sharing.spaceName ?? '' : f.sharing.groupName ?? '');
  const columns: TableColumn<Filter>[] = [
    { id: 'star', header: t('filters.colStar'), width: '48px', render: (f) => <Button variant="icon" size="compact" aria-pressed={f.starred} label={t(f.starred ? 'filters.unstar' : 'filters.star', { name: f.name })} icon={<Star size={16} aria-hidden="true" fill={f.starred ? 'currentColor' : 'none'} />} onClick={() => toggleStar(f)} /> },
    { id: 'name', header: t('filters.colName'), render: (f) => <Link to={`/search?filter=${f.id}`}>{f.name}</Link> },
    { id: 'query', header: t('filters.colQuery'), render: (f) => <Tooltip content={f.query}><code style={{ fontFamily: 'var(--font-family-code)' }}>{f.query}</code></Tooltip> },
    { id: 'owner', header: t('filters.colOwner'), width: '160px', render: (f) => <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>{f.owner && <Avatar user={{ id: String(f.owner.id), name: f.owner.displayName, avatarUrl: f.owner.avatarUrl, initials: f.owner.initials }} size="small" showTooltip={false} />}{f.owner?.displayName}</span> },
    { id: 'shared', header: t('filters.colShared'), width: '140px', render: sharedWith },
    { id: 'boards', header: t('filters.colBoards'), width: '80px', render: (f) => f.boardCount },
    {
      id: 'actions', header: t('filters.colActions'), width: '48px',
      render: (f) => <DropdownMenu align="end" items={[
        { id: 'open', label: t('filters.open'), onSelect: () => navigate(`/search?filter=${f.id}`) },
        { id: 'dup', label: t('filters.duplicate'), onSelect: () => setDialog({ kind: 'duplicate', filter: f }) },
        ...(f.canEdit ? [{ id: 'rename', label: t('filters.rename'), onSelect: () => setDialog({ kind: 'edit', filter: f }) }, { id: 'sharing', label: t('filters.changeSharing'), onSelect: () => setDialog({ kind: 'edit', filter: f }) }] : []),
        ...(f.canEdit ? [{ id: 'delete', label: t('filters.delete'), destructive: true, onSelect: () => setDialog({ kind: 'delete', filter: f }) }] : []),
      ]} trigger={<Button variant="icon" size="compact" label={t('filters.menu', { name: f.name })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />} />,
    },
  ];
  const emptyTitle = t(tab === 'starred' ? 'filters.emptyStarred' : tab === 'shared' ? 'filters.emptyShared' : 'filters.emptyMine');
  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 tabIndex={-1} className={styles.title}>{t('filters.title')}</h1>
        <span style={{ flex: 1 }} />
        <Button variant="primary" onClick={() => navigate('/search')}>{t('filters.new')}</Button>
      </div>
      <PageTabs aria-label={t('filters.tabs')} activeId={tab} tabs={tabs.map((x) => ({ id: x, label: t(`filters.${x}` as 'filters.mine'), to: `/filters?tab=${x}` }))} />
      <TextField variant="search" hideLabel label={t('filters.search')} placeholder={t('filters.search')} value={text} onValueChange={setText} />
      <Table aria-label={t('filters.table')} columns={columns} rows={rows} getRowId={(f) => String(f.id)} getRowLabel={(f) => f.name} loading={query.isPending} error={query.isError} errorMessage={t('filters.loadFailed')} onRetry={() => void query.refetch()}
        empty={<EmptyState variant="compact" icon={Star} title={emptyTitle} description={tab === 'mine' ? t('filters.emptyMineBody') : undefined} />} />
      {query.hasNextPage && <Button loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>{t('filters.loadMore')}</Button>}
      {dialog?.kind === 'edit' && <SaveFilterDialog query={dialog.filter.query} existing={dialog.filter} onClose={() => setDialog(null)} onSaved={refresh} />}
      {dialog?.kind === 'duplicate' && <SaveFilterDialog query={dialog.filter.query} initialName={`Copy of ${dialog.filter.name}`} onClose={() => setDialog(null)} onSaved={(f) => { refresh(); navigate(`/search?filter=${f.id}`); }} />}
      {dialog?.kind === 'delete' && <DeleteFilter filter={dialog.filter} onClose={() => setDialog(null)} onDone={() => { refresh(); toast.show({ type: 'success', message: t('filters.deleted', { name: dialog.filter.name }) }); }} />}
    </div>
  );
}

function DeleteFilter({ filter, onClose, onDone }: { filter: Filter; onClose: () => void; onDone: () => void }) {
  const [blocked, setBlocked] = useState(filter.boardCount > 0);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (blocked) {
    return <Modal open onOpenChange={(o) => { if (!o) onClose(); }} size="small" title={t('filters.cantDelete', { name: filter.name })} footer={<Button variant="primary" onClick={onClose}>{t('common.close')}</Button>}>{t('filters.cantDeleteBody', { count: filter.boardCount })}</Modal>;
  }
  return (
    <ConfirmDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t('filters.deleteTitle', { name: filter.name })} confirmLabel={t('filters.deleteConfirm')} destructive submitting={busy} error={failure}
      onConfirm={() => {
        setBusy(true);
        unwrap(api.DELETE('/api/v1/filters/{id}', { params: { path: { id: filter.id } } })).then(() => { onDone(); onClose(); })
          .catch((e) => { setBusy(false); if (e instanceof ApiError && e.status === 409) setBlocked(true); else setFailure(t('filters.actionFailed')); });
      }}>{t('filters.deleteBody')}</ConfirmDialog>
  );
}
