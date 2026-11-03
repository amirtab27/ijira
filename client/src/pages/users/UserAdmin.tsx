import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { MoreHorizontal, SearchX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, ApiError, unwrap } from '../../api/client';
import { useMe, usePageTitle } from '../../app/session';
import {
  Avatar, Button, DropdownMenu, EmptyState, Select, Table, Tag, TextField, Tooltip, useToast, type MenuEntry, type TableColumn,
} from '../../components';
import { t } from '../../i18n';
import { formatDateTime, formatRelativeTime } from '../../lib/format';
import { useDebounced } from '../../lib/useDebounced';
import { PageState } from '../../shell/PageState';
import { ConfirmUserDialog, ResetPasswordDialog, UserFormDialog, type UserRow } from './UserDialogs';
import styles from './users.module.css';

const STATUSES = ['all', 'active', 'deactivated'] as const;
type Status = (typeof STATUSES)[number];
const PAGE_SIZE = 50;

type Dialog = { kind: 'add' } | { kind: 'edit' | 'reset' | 'deactivate' | 'delete'; user: UserRow } | null;

/** /settings/users (US-01, US-02, US-04). Site admins only. */
export function UserAdmin() {
  usePageTitle(t('userAdmin.page'));
  const me = useMe();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const urlSearch = params.get('q') ?? '';
  const status: Status = STATUSES.find((s) => s === params.get('status')) ?? 'all';
  const [text, setText] = useState(urlSearch);
  const search = useDebounced(text, 300).trim();
  const [dialog, setDialog] = useState<Dialog>(null);

  const update = (next: { q?: string; status?: Status }) => {
    const p = new URLSearchParams(params);
    const q = next.q ?? search;
    const s = next.status ?? status;
    if (q) p.set('q', q); else p.delete('q');
    if (s !== 'all') p.set('status', s); else p.delete('status');
    setParams(p, { replace: true });
  };
  // Keep the query string in step with what was typed, after the debounce.
  useEffect(() => {
    if (search !== urlSearch) update({ q: search });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const query = useInfiniteQuery({
    queryKey: ['users', { search: urlSearch, status }],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      unwrap(api.GET('/api/v1/users', { params: { query: { cursor: pageParam, limit: PAGE_SIZE, search: urlSearch || undefined, status } } })),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: false,
  });

  if (me.data && me.data.siteRole !== 'admin') return <PageState kind="denied" site />;
  if (query.error instanceof ApiError && query.error.status === 403) return <PageState kind="denied" site />;

  const rows = query.data?.pages.flatMap((p) => p.items) ?? [];
  const everyoneLoaded = !query.hasNextPage && !urlSearch && status === 'all';
  const activeAdmins = rows.filter((u) => u.siteRole === 'admin' && u.active);
  const isOnlyAdmin = (u: UserRow) => everyoneLoaded && activeAdmins.length === 1 && activeAdmins[0].id === u.id;

  const reactivate = async (u: UserRow) => {
    try {
      await unwrap(api.POST('/api/v1/users/{id}/reactivate', { params: { path: { id: u.id } } }));
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.show({ type: 'success', message: t('userAdmin.reactivated', { name: u.displayName }) });
    } catch {
      toast.show({ type: 'error', message: t('userAdmin.actionFailed') });
    }
  };

  const menu = (u: UserRow): MenuEntry[] => {
    const own = u.id === me.data?.id;
    const items: MenuEntry[] = [{ id: 'edit', label: t('userAdmin.edit'), onSelect: () => setDialog({ kind: 'edit', user: u }) }];
    if (!own) items.push({ id: 'reset', label: t('userAdmin.reset'), onSelect: () => setDialog({ kind: 'reset', user: u }) });
    const lastAdmin = isOnlyAdmin(u);
    if (!own && !lastAdmin) {
      items.push(u.active
        ? { id: 'deactivate', label: t('userAdmin.deactivate'), onSelect: () => setDialog({ kind: 'deactivate', user: u }) }
        : { id: 'reactivate', label: t('userAdmin.reactivate'), onSelect: () => void reactivate(u) });
      items.push({ id: 'divider', type: 'divider' }, { id: 'delete', label: t('userAdmin.delete'), destructive: true, onSelect: () => setDialog({ kind: 'delete', user: u }) });
    }
    return items;
  };

  const columns: TableColumn<UserRow>[] = [
    {
      id: 'name', header: t('userAdmin.colName'),
      render: (u) => (
        <span className={styles.name}>
          <Avatar user={{ id: String(u.id), name: u.displayName, avatarUrl: u.avatarUrl, initials: u.initials, deactivated: !u.active }} size="small" showTooltip={false} />
          <span>{u.displayName}</span>
          {u.id === me.data?.id && <span className={styles.subtle}>{t('userAdmin.you')}</span>}
        </span>
      ),
    },
    { id: 'username', header: t('userAdmin.colUsername'), width: '160px', className: styles.hideNarrow, render: (u) => u.username ?? t('userAdmin.none') },
    {
      id: 'email', header: t('userAdmin.colEmail'), width: '240px',
      render: (u) => (u.email ? <Tooltip content={u.email}><span className={styles.ellipsis}>{u.email}</span></Tooltip> : t('userAdmin.none')),
    },
    { id: 'employeeId', header: t('userAdmin.colEmployeeId'), width: '112px', className: styles.hideNarrow, render: (u) => u.employeeId ?? t('userAdmin.none') },
    { id: 'role', header: t('userAdmin.colRole'), width: '112px', render: (u) => t(u.siteRole === 'admin' ? 'userAdmin.roleAdmin' : 'userAdmin.roleUser') },
    {
      id: 'status', header: t('userAdmin.colStatus'), width: '112px',
      render: (u) => <Tag>{t(!u.active ? 'userAdmin.statusDeactivated' : u.passwordChangeRequired ? 'userAdmin.statusMustChange' : 'userAdmin.statusActive')}</Tag>,
    },
    {
      id: 'lastSignIn', header: t('userAdmin.colLastSignIn'), width: '144px',
      render: (u) => u.lastSignInAt
        ? <Tooltip content={formatDateTime(u.lastSignInAt, { timeZone: me.data?.timeZone })}><span>{formatRelativeTime(u.lastSignInAt, { timeZone: me.data?.timeZone })}</span></Tooltip>
        : t('userAdmin.never'),
    },
    {
      id: 'actions', header: t('userAdmin.colActions'), width: '48px',
      render: (u) => (
        <DropdownMenu
          align="end"
          items={menu(u)}
          trigger={<Button variant="icon" size="compact" label={t('userAdmin.menuLabel', { name: u.displayName })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />}
        />
      ),
    },
  ];

  const filtered = Boolean(urlSearch) || status !== 'all';
  const statusOptions = STATUSES.map((s) => ({ value: s, label: t(s === 'all' ? 'userAdmin.all' : s === 'active' ? 'userAdmin.active' : 'userAdmin.deactivated') }));
  const close = () => setDialog(null);
  const adminZone = me.data?.timeZone ?? '';

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 tabIndex={-1} className={styles.title}>{t('userAdmin.title')}</h1>
        <Button variant="primary" onClick={() => setDialog({ kind: 'add' })}>{t('userAdmin.add')}</Button>
      </div>
      <div className={styles.toolbar}>
        <TextField
          variant="search" hideLabel label={t('userAdmin.search')} placeholder={t('userAdmin.search')} className={styles.search}
          value={text} onValueChange={setText}
        />
        <Select
          hideLabel label={t('userAdmin.filterLabel')} className={styles.filter} options={statusOptions}
          value={statusOptions.find((o) => o.value === status) ?? null}
          onChange={(o) => o && update({ status: o.value as Status })}
        />
      </div>
      <div className={styles.table}>
        <Table
          aria-label={t('userAdmin.tableLabel')}
          columns={columns}
          rows={rows}
          getRowId={(u) => String(u.id)}
          getRowLabel={(u) => u.displayName}
          loading={query.isPending}
          skeletonRows={8}
          error={query.isError}
          errorMessage={t('userAdmin.loadFailed')}
          onRetry={() => void query.refetch()}
          empty={
            <EmptyState
              variant="compact" icon={SearchX} title={t('userAdmin.noMatchesTitle')}
              action={filtered ? <Button onClick={() => { setText(''); setParams(new URLSearchParams(), { replace: true }); }}>{t('common.clearFilters')}</Button> : undefined}
            />
          }
        />
      </div>
      {query.hasNextPage && (
        <Button className={styles.loadMore} loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>{t('userAdmin.loadMore')}</Button>
      )}
      {dialog?.kind === 'add' && <UserFormDialog user={null} adminZone={adminZone} onClose={close} />}
      {dialog?.kind === 'edit' && <UserFormDialog user={dialog.user} adminZone={adminZone} onlyAdmin={isOnlyAdmin(dialog.user)} onClose={close} />}
      {dialog?.kind === 'reset' && <ResetPasswordDialog user={dialog.user} onClose={close} />}
      {(dialog?.kind === 'deactivate' || dialog?.kind === 'delete') && (
        <ConfirmUserDialog
          kind={dialog.kind} user={dialog.user} onClose={close}
          onDeactivateInstead={dialog.kind === 'delete' ? () => setDialog({ kind: 'deactivate', user: dialog.user }) : undefined}
        />
      )}
    </div>
  );
}
