import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { MoreHorizontal, Users, X } from 'lucide-react';
import { useCallback, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError, unwrap, type ApiSchemas } from '../../api/client';
import { usePageTitle } from '../../app/session';
import {
  Avatar, Breadcrumbs, Button, DropdownMenu, EmptyState, Modal, MultiSelect, Skeleton, Table, Tag, TextArea, TextField, Tooltip, useToast, type SelectOption, type TableColumn,
} from '../../components';
import { t } from '../../i18n';
import { useDebounced } from '../../lib/useDebounced';
import { PageState, pageStateFor } from '../../shell/PageState';
import { lookupUsers } from '../spaces/shared';
import styles from '../workflows/workflows.module.css';

type Group = ApiSchemas['GroupDto'];

function GroupDialog({ group, onClose, onSaved }: { group: Group | null; onClose: () => void; onSaved: (g: Group) => void }) {
  const [name, setName] = useState(group?.name ?? '');
  const [description, setDescription] = useState(group?.description ?? '');
  const [error, setError] = useState<string>();
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const renaming = Boolean(group && name.trim() !== group.name);
  const submit = async () => {
    setFailure(null);
    if (!name.trim() || name.trim().length > 60) { setError(t('groups.nameRequired')); return; }
    setBusy(true);
    try {
      const body = { name: name.trim(), description: description.trim() || null };
      const saved = group ? await unwrap(api.PATCH('/api/v1/groups/{id}', { params: { path: { id: group.id } }, body })) : await unwrap(api.POST('/api/v1/groups', { body }));
      onSaved(saved);
      onClose();
    } catch (e) {
      setBusy(false);
      if (e instanceof ApiError && e.code === 'NAME_TAKEN') setError(t('groups.nameTaken')); else setFailure(t('groups.saveFailed'));
    }
  };
  return (
    <Modal open onOpenChange={(o) => { if (!o) onClose(); }} size="small" title={t(group ? 'groups.editTitle' : 'groups.createTitle')} submitting={busy} error={failure} onSubmit={() => void submit()}
      footer={<><Button variant="subtle" disabled={busy} onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={busy} onClick={() => void submit()}>{t(group ? 'common.save' : 'common.create')}</Button></>}>
      <form className={styles.form} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <TextField label={t('groups.name')} required value={name} error={error} maxLength={60} autoFocus onValueChange={(v) => { setName(v); setError(undefined); }} />
        <TextArea label={t('groups.description')} value={description} maxLength={200} rows={3} onValueChange={setDescription} />
        {renaming && <p className={styles.small}>{t('groups.renameNote')}</p>}
      </form>
    </Modal>
  );
}

function DeleteGroup({ group, onClose, onDone }: { group: Group; onClose: () => void; onDone: () => void }) {
  const impact = useQuery({ queryKey: ['groups', group.id, 'impact'], queryFn: () => unwrap(api.GET('/api/v1/groups/{id}/delete-impact', { params: { path: { id: group.id } } })), retry: false });
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  return (
    <Modal open onOpenChange={(o) => { if (!o) onClose(); }} size="small" title={t('groups.deleteTitle', { name: group.name })} submitting={busy} error={failure}
      footer={<><Button variant="subtle" disabled={busy} onClick={onClose}>{t('common.cancel')}</Button><Button variant="danger" loading={busy} disabled={impact.isPending} onClick={() => {
        setBusy(true);
        unwrap(api.DELETE('/api/v1/groups/{id}', { params: { path: { id: group.id } } })).then(() => { onDone(); onClose(); }).catch(() => { setBusy(false); setFailure(t('groups.actionFailed')); });
      }}>{t('groups.deleteConfirm')}</Button></>}>
      {impact.data ? (impact.data.filters > 0 ? t('groups.deleteBody', { count: impact.data.filters }) : t('groups.deleteBodyNone')) : <Skeleton />}
    </Modal>
  );
}

/** /settings/groups (U-GRP): site admins only. */
export function GroupList() {
  usePageTitle(t('groups.page'));
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [text, setText] = useState('');
  const search = useDebounced(text.trim(), 300);
  const [dialog, setDialog] = useState<{ kind: 'edit'; group: Group | null } | { kind: 'delete'; group: Group } | null>(null);
  const query = useInfiniteQuery({
    queryKey: ['groups', 'list', search], initialPageParam: undefined as string | undefined, retry: false,
    queryFn: ({ pageParam }) => unwrap(api.GET('/api/v1/groups', { params: { query: { cursor: pageParam, limit: 50, search: search || undefined } } })),
    getNextPageParam: (l) => l.nextCursor ?? undefined,
  });
  if (query.error instanceof ApiError && query.error.status === 403) return <PageState kind="denied" site />;
  const rows = query.data?.pages.flatMap((p) => p.items) ?? [];
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['groups'] });
  const columns: TableColumn<Group>[] = [
    { id: 'name', header: t('groups.colName'), render: (g) => <Link to={`/settings/groups/${g.id}`}>{g.name}</Link> },
    { id: 'description', header: t('groups.colDescription'), render: (g) => (g.description ? <Tooltip content={g.description}><span>{g.description}</span></Tooltip> : '') },
    { id: 'members', header: t('groups.colMembers'), width: '100px', render: (g) => g.memberCount ?? 0 },
    {
      id: 'actions', header: t('groups.colActions'), width: '48px',
      render: (g) => <DropdownMenu align="end" items={[{ id: 'edit', label: t('groups.edit'), onSelect: () => setDialog({ kind: 'edit', group: g }) }, { id: 'delete', label: t('groups.delete'), destructive: true, onSelect: () => setDialog({ kind: 'delete', group: g }) }]} trigger={<Button variant="icon" size="compact" label={t('groups.menu', { name: g.name })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />} />,
    },
  ];
  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 tabIndex={-1} className={styles.title}>{t('groups.title')}</h1>
        <Button variant="primary" onClick={() => setDialog({ kind: 'edit', group: null })}>{t('groups.create')}</Button>
      </div>
      <div className={styles.toolbar}><TextField variant="search" hideLabel label={t('groups.search')} placeholder={t('groups.search')} className={styles.search} value={text} onValueChange={setText} /></div>
      <div className={styles.table}>
        <Table aria-label={t('groups.table')} columns={columns} rows={rows} getRowId={(g) => String(g.id)} getRowLabel={(g) => g.name} loading={query.isPending} error={query.isError} errorMessage={t('groups.loadFailed')} onRetry={() => void query.refetch()}
          empty={search ? <EmptyState variant="compact" icon={Users} title={t('groups.noMatches')} action={<Button onClick={() => setText('')}>{t('common.clearFilters')}</Button>} />
            : <EmptyState variant="compact" icon={Users} title={t('groups.emptyTitle')} description={t('groups.emptyBody')} action={<Button variant="primary" onClick={() => setDialog({ kind: 'edit', group: null })}>{t('groups.create')}</Button>} />} />
      </div>
      {query.hasNextPage && <Button className={styles.loadMore} loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>{t('groups.loadMore')}</Button>}
      {dialog?.kind === 'edit' && <GroupDialog group={dialog.group} onClose={() => setDialog(null)} onSaved={(g) => { refresh(); if (!dialog.group) navigate(`/settings/groups/${g.id}`); }} />}
      {dialog?.kind === 'delete' && <DeleteGroup group={dialog.group} onClose={() => setDialog(null)} onDone={() => { refresh(); toast.show({ type: 'success', message: t('groups.deleted', { name: dialog.group.name }) }); }} />}
    </div>
  );
}

/** /settings/groups/ID: members. */
export function GroupPage() {
  const { id: raw } = useParams();
  const id = Number(raw);
  const queryClient = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const search = useDebounced(text.trim(), 300);
  const [adding, setAdding] = useState<SelectOption[]>([]);
  const [dialog, setDialog] = useState<'edit' | 'delete' | null>(null);
  const group = useQuery({ queryKey: ['groups', id], queryFn: () => unwrap(api.GET('/api/v1/groups/{id}', { params: { path: { id } } })), retry: false, enabled: Number.isFinite(id) });
  usePageTitle(group.data?.name ?? t('groups.page'));
  const members = useInfiniteQuery({
    queryKey: ['groups', id, 'members', search], initialPageParam: undefined as string | undefined, retry: false, enabled: group.isSuccess,
    queryFn: ({ pageParam }) => unwrap(api.GET('/api/v1/groups/{id}/members', { params: { path: { id }, query: { cursor: pageParam, limit: 50, search: search || undefined } } })),
    getNextPageParam: (l) => l.nextCursor ?? undefined,
  });
  const rows = members.data?.pages.flatMap((p) => p.items) ?? [];
  const loadOptions = useCallback(async (q: string) => (await lookupUsers(q)).filter((u) => !rows.some((m) => m.id === u.id)).map((u) => ({ value: String(u.id), label: u.displayName })), [rows]);
  if (group.isPending) return <div className={styles.page}><Skeleton width="240px" height="var(--space-300)" /></div>;
  if (group.error) return <PageState kind={pageStateFor(group.error)} site onRetry={() => void group.refetch()} />;
  const g = group.data;
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['groups'] });
  const columns: TableColumn<ApiSchemas['GroupMemberDto']>[] = [
    { id: 'name', header: t('groups.colMember'), render: (m) => <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><Avatar user={{ id: String(m.id), name: m.displayName, avatarUrl: m.avatarUrl, initials: m.initials, deactivated: !m.active }} size="small" showTooltip={false} />{m.displayName}</span> },
    { id: 'email', header: t('groups.colEmail'), width: '240px', render: (m) => m.email ?? '' },
    { id: 'status', header: t('groups.colStatus'), width: '120px', render: (m) => (m.active ? '' : <Tag>{t('groups.deactivated')}</Tag>) },
    {
      id: 'actions', header: t('groups.colActions'), width: '48px',
      render: (m) => <Button variant="icon" size="compact" label={t('groups.removeMember', { name: m.displayName })} icon={<X size={16} aria-hidden="true" />} onClick={() => {
        unwrap(api.DELETE('/api/v1/groups/{id}/members/{userId}', { params: { path: { id, userId: m.id } } })).then(() => { refresh(); toast.show({ type: 'success', message: t('groups.removed', { name: m.displayName }) }); }).catch(() => toast.show({ type: 'error', message: t('groups.actionFailed') }));
      }} />,
    },
  ];
  return (
    <div className={styles.page}>
      <Breadcrumbs items={[{ label: t('groups.crumb') }, { label: t('groups.title'), to: '/settings/groups' }, { label: g.name }]} />
      <div className={styles.header}>
        <h1 tabIndex={-1} className={styles.title}>{g.name}</h1>
        <div className={styles.actions}>
          <Button onClick={() => setDialog('edit')}>{t('groups.edit')}</Button>
          <Button variant="danger" onClick={() => setDialog('delete')}>{t('groups.delete')}</Button>
        </div>
      </div>
      {g.description && <p className={styles.sentence}>{g.description}</p>}
      <form className={styles.toolbar} onSubmit={(e) => {
        e.preventDefault();
        if (!adding.length) return;
        unwrap(api.POST('/api/v1/groups/{id}/members', { params: { path: { id } }, body: { userIds: adding.map((a) => Number(a.value)) } }))
          .then(() => { toast.show({ type: 'success', message: t('groups.added', { count: adding.length }) }); setAdding([]); refresh(); })
          .catch(() => toast.show({ type: 'error', message: t('groups.actionFailed') }));
      }}>
        <div style={{ minWidth: 320 }}><MultiSelect label={t('groups.addPeople')} loadOptions={loadOptions} value={adding} onChange={setAdding} /></div>
        <div style={{ paddingTop: 24 }}><Button type="submit" variant="primary" disabled={!adding.length}>{t('groups.add')}</Button></div>
      </form>
      <div className={styles.toolbar}><TextField variant="search" hideLabel label={t('groups.searchMembers')} placeholder={t('groups.searchMembers')} className={styles.search} value={text} onValueChange={setText} /></div>
      <div className={styles.table}>
        <Table aria-label={t('groups.membersTable')} columns={columns} rows={rows} getRowId={(m) => String(m.id)} getRowLabel={(m) => m.displayName} loading={members.isPending} error={members.isError} onRetry={() => void members.refetch()}
          empty={<EmptyState variant="compact" icon={Users} title={t('groups.noMembersTitle')} description={t('groups.noMembers')} />} />
      </div>
      {members.hasNextPage && <Button className={styles.loadMore} loading={members.isFetchingNextPage} onClick={() => void members.fetchNextPage()}>{t('groups.loadMore')}</Button>}
      {dialog === 'edit' && <GroupDialog group={g} onClose={() => setDialog(null)} onSaved={refresh} />}
      {dialog === 'delete' && <DeleteGroup group={g} onClose={() => setDialog(null)} onDone={() => { refresh(); toast.show({ type: 'success', message: t('groups.deleted', { name: g.name }) }); navigate('/settings/groups'); }} />}
    </div>
  );
}
