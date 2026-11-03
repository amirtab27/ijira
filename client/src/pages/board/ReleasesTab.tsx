import { useQuery } from '@tanstack/react-query';
import { MoreHorizontal, Package, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { api, unwrap, type ApiSchemas } from '../../api/client';
import { Button, DropdownMenu, EmptyState, Select, Table, Tag, TextField, useToast, type MenuEntry, type TableColumn } from '../../components';
import { t } from '../../i18n';
import { formatDate, todayDateOnly } from '../../lib/format';
import { DeleteVersion, STATUS_LABEL, VersionDialog } from '../spaces/settings/VersionsPage';
import { useQueryClient } from '@tanstack/react-query';
import styles from './board.module.css';

type Version = ApiSchemas['VersionDto'];
const FILTERS = ['all', 'unreleased', 'released', 'archived'] as const;

/** Releases tab (release.md section 2), on both board types (P-35). Space-wide versions. */
export function ReleasesTab({ spaceKey, canAdminister }: { spaceKey: string; canAdminister: boolean }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [text, setText] = useState('');
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('all');
  const [editing, setEditing] = useState<Version | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Version | null>(null);
  const list = useQuery({ queryKey: ['space', spaceKey, 'versions'], queryFn: () => unwrap(api.GET('/api/v1/spaces/{key}/versions', { params: { path: { key: spaceKey } } })), retry: false });
  const today = todayDateOnly(new Date());
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['space', spaceKey] });

  const all = list.data?.items ?? [];
  const shown = all
    .filter((v) => (filter === 'all' ? v.status !== 'archived' : v.status === filter))
    .filter((v) => v.name.toLowerCase().includes(text.trim().toLowerCase()))
    .sort((a, b) => {
      const rank = (v: Version) => (v.status === 'released' ? 1 : 0);
      if (rank(a) !== rank(b)) return rank(a) - rank(b);
      if (a.status === 'released') return (b.releaseDate ?? '').localeCompare(a.releaseDate ?? '');
      return (a.releaseDate ?? '9999').localeCompare(b.releaseDate ?? '9999');
    });
  const setStatus = async (v: Version, status: Version['status']) => {
    try {
      await unwrap(api.PATCH('/api/v1/spaces/{key}/versions/{id}', { params: { path: { key: spaceKey, id: v.id } }, body: { status } }));
      refresh();
    } catch {
      toast.show({ type: 'error', message: t('spaceSettings.saveFailed') });
    }
  };
  const menu = (v: Version): MenuEntry[] => [
    { id: 'edit', label: t('spaceSettings.edit'), onSelect: () => setEditing(v) },
    v.status === 'released' ? { id: 'unrelease', label: t('spaceSettings.unrelease'), onSelect: () => void setStatus(v, 'unreleased') } : { id: 'release', label: t('spaceSettings.release'), disabled: v.status === 'archived', onSelect: () => void setStatus(v, 'released') },
    v.status === 'archived' ? { id: 'unarchive', label: t('spaceSettings.unarchive'), onSelect: () => void setStatus(v, 'unreleased') } : { id: 'archive', label: t('spaceSettings.archive'), onSelect: () => void setStatus(v, 'archived') },
    { id: 'divider', type: 'divider' },
    { id: 'delete', label: t('spaceSettings.delete'), destructive: true, onSelect: () => setDeleting(v) },
  ];
  const columns: TableColumn<Version>[] = [
    { id: 'name', header: t('releases.colVersion'), render: (v) => v.name },
    { id: 'status', header: t('releases.colStatus'), width: '120px', render: (v) => <Tag>{t(STATUS_LABEL[v.status])}</Tag> },
    { id: 'start', header: t('releases.colStart'), width: '130px', render: (v) => (v.startDate ? formatDate(v.startDate, { withYear: true }) : t('spaceSettings.none')) },
    {
      id: 'release', header: t('releases.colRelease'), width: '150px',
      render: (v) => {
        if (!v.releaseDate) return t('spaceSettings.none');
        const late = v.status === 'unreleased' && v.releaseDate < today;
        return late ? <span className={styles.overdue}><TriangleAlert size={16} aria-label={t('releases.overdue')} role="img" />{formatDate(v.releaseDate, { withYear: true })}</span> : formatDate(v.releaseDate, { withYear: true });
      },
    },
    { id: 'items', header: t('releases.colItems'), width: '80px', render: (v) => v.itemCount },
    ...(canAdminister ? [{ id: 'actions', header: t('common.moreActions'), width: '48px', render: (v: Version) => <DropdownMenu align="end" items={menu(v)} trigger={<Button variant="icon" size="compact" label={t('releases.menu', { name: v.name })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />} /> }] : []),
  ];
  const options = FILTERS.map((f) => ({ value: f, label: t(`releases.${f}`) }));
  return (
    <div className={styles.section}>
      <div className={styles.toolbar} style={{ padding: 0 }}>
        <TextField variant="search" hideLabel label={t('releases.search')} placeholder={t('releases.search')} className={styles.search} value={text} onValueChange={setText} />
        <Select hideLabel label={t('releases.filter')} options={options} value={options.find((o) => o.value === filter) ?? null} onChange={(o) => o && setFilter(o.value as (typeof FILTERS)[number])} />
        <span className={styles.metaSpacer} />
        {canAdminister && <Button variant="primary" onClick={() => setEditing('new')}>{t('releases.create')}</Button>}
      </div>
      <Table
        aria-label={t('releases.table')} columns={columns} rows={shown} getRowId={(v) => String(v.id)} getRowLabel={(v) => v.name} loading={list.isPending} error={list.isError} errorMessage={t('releases.loadFailed')} onRetry={() => void list.refetch()}
        empty={all.length === 0
          ? <EmptyState variant="compact" icon={Package} title={t('releases.emptyTitle')} description={t('releases.emptyBody')} action={canAdminister ? <Button onClick={() => setEditing('new')}>{t('releases.create')}</Button> : undefined} />
          : <EmptyState variant="compact" icon={Package} title={t('releases.noMatches')} action={<Button onClick={() => { setText(''); setFilter('all'); }}>{t('common.clearFilters')}</Button>} />}
      />
      {editing && <VersionDialog spaceKey={spaceKey} version={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={refresh} />}
      {deleting && <DeleteVersion spaceKey={spaceKey} version={deleting} onClose={() => setDeleting(null)} onDone={refresh} />}
    </div>
  );
}
