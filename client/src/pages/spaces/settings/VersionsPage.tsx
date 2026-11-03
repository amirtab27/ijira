import { useQuery } from '@tanstack/react-query';
import { MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import { api, unwrap, type ApiSchemas } from '../../../api/client';
import { Button, ConfirmDialog, DatePicker, DropdownMenu, Modal, Table, Tag, TextField, useToast, type MenuEntry, type TableColumn } from '../../../components';
import { t, type StringKey } from '../../../i18n';
import { formatDate } from '../../../lib/format';
import styles from '../spaces.module.css';
import { isCode, LoadFailed, useInvalidateSpace } from './common';
import type { SettingsPageProps } from './SpaceSettings';

type Version = ApiSchemas['VersionDto'];
export const STATUS_LABEL: Record<Version['status'], StringKey> = { unreleased: 'spaceSettings.statusUnreleased', released: 'spaceSettings.statusReleased', archived: 'spaceSettings.statusArchived' };

/** Versions (space-settings.md section 10). */
export function VersionsPage({ space }: SettingsPageProps) {
  const invalidate = useInvalidateSpace(space.key);
  const toast = useToast();
  const [editing, setEditing] = useState<Version | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Version | null>(null);
  const list = useQuery({
    queryKey: ['space', space.key, 'versions'],
    queryFn: () => unwrap(api.GET('/api/v1/spaces/{key}/versions', { params: { path: { key: space.key } } })),
    retry: false,
  });
  const setStatus = async (v: Version, status: Version['status']) => {
    try {
      await unwrap(api.PATCH('/api/v1/spaces/{key}/versions/{id}', { params: { path: { key: space.key, id: v.id } }, body: { status } }));
      void invalidate('versions', 'summary');
    } catch {
      toast.show({ type: 'error', message: t('spaceSettings.saveFailed') });
    }
  };
  const menu = (v: Version): MenuEntry[] => [
    { id: 'edit', label: t('spaceSettings.edit'), onSelect: () => setEditing(v) },
    v.status === 'released'
      ? { id: 'unrelease', label: t('spaceSettings.unrelease'), onSelect: () => void setStatus(v, 'unreleased') }
      : { id: 'release', label: t('spaceSettings.release'), disabled: v.status === 'archived', onSelect: () => void setStatus(v, 'released') },
    v.status === 'archived'
      ? { id: 'unarchive', label: t('spaceSettings.unarchive'), onSelect: () => void setStatus(v, 'unreleased') }
      : { id: 'archive', label: t('spaceSettings.archive'), onSelect: () => void setStatus(v, 'archived') },
    { id: 'divider', type: 'divider' },
    { id: 'delete', label: t('spaceSettings.delete'), destructive: true, onSelect: () => setDeleting(v) },
  ];
  const columns: TableColumn<Version>[] = [
    { id: 'name', header: t('spaceSettings.name'), render: (v) => v.name },
    { id: 'status', header: t('spaceSettings.colStatus'), width: '120px', render: (v) => <Tag>{t(STATUS_LABEL[v.status])}</Tag> },
    { id: 'start', header: t('spaceSettings.colStart'), width: '130px', render: (v) => (v.startDate ? formatDate(v.startDate, { withYear: true }) : t('spaceSettings.none')) },
    { id: 'release', header: t('spaceSettings.colRelease'), width: '130px', render: (v) => (v.releaseDate ? formatDate(v.releaseDate, { withYear: true }) : t('spaceSettings.none')) },
    { id: 'items', header: t('spaceSettings.colItems'), width: '80px', render: (v) => v.itemCount },
    {
      id: 'actions', header: t('common.moreActions'), width: '48px',
      render: (v) => <DropdownMenu align="end" items={menu(v)} trigger={<Button variant="icon" size="compact" label={t('spaceSettings.actionsFor', { name: v.name })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />} />,
    },
  ];
  if (list.isError) return <LoadFailed onRetry={() => void list.refetch()} />;
  return (
    <>
      <div className={styles.footerRow}><Button variant="primary" onClick={() => setEditing('new')}>{t('spaceSettings.addVersion')}</Button></div>
      <Table aria-label={t('spaceSettings.versionsTable')} columns={columns} rows={list.data?.items ?? []} getRowId={(v) => String(v.id)} getRowLabel={(v) => v.name} loading={list.isPending} />
      {editing && <VersionDialog spaceKey={space.key} version={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => void invalidate('versions', 'summary')} />}
      {deleting && <DeleteVersion spaceKey={space.key} version={deleting} onClose={() => setDeleting(null)} onDone={() => void invalidate('versions', 'summary')} />}
    </>
  );
}

export function VersionDialog({ spaceKey, version, onClose, onSaved }: { spaceKey: string; version: Version | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(version?.name ?? '');
  const [start, setStart] = useState<string | null>(version?.startDate ?? null);
  const [release, setRelease] = useState<string | null>(version?.releaseDate ?? null);
  const [error, setError] = useState<string>();
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submit = async () => {
    setFailure(null);
    if (!name.trim()) { setError(t('spaceSettings.nameRequired')); return; }
    setSubmitting(true);
    try {
      const body = { name: name.trim(), startDate: start, releaseDate: release };
      if (version) await unwrap(api.PATCH('/api/v1/spaces/{key}/versions/{id}', { params: { path: { key: spaceKey, id: version.id } }, body }));
      else await unwrap(api.POST('/api/v1/spaces/{key}/versions', { params: { path: { key: spaceKey } }, body }));
      onSaved();
      onClose();
    } catch (e) {
      setSubmitting(false);
      if (isCode(e, 'NAME_TAKEN')) setError(t('spaceSettings.nameTaken'));
      else setFailure(t('spaceSettings.saveFailed'));
    }
  };
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} size="small" title={t(version ? 'spaceSettings.editVersion' : 'spaceSettings.addVersion')} submitting={submitting} error={failure} onSubmit={() => void submit()}
      dirty={name !== (version?.name ?? '') || start !== (version?.startDate ?? null) || release !== (version?.releaseDate ?? null)}
      footer={<><Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={submitting} onClick={() => void submit()}>{t('common.save')}</Button></>}
    >
      <form className={styles.form} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <TextField label={t('spaceSettings.name')} required value={name} onValueChange={(v) => { setName(v); setError(undefined); }} error={error} maxLength={80} />
        <DatePicker label={t('spaceSettings.colStart')} value={start} onChange={setStart} />
        <DatePicker label={t('spaceSettings.colRelease')} value={release} onChange={setRelease} />
      </form>
    </Modal>
  );
}

export function DeleteVersion({ spaceKey, version, onClose, onDone }: { spaceKey: string; version: Version; onClose: () => void; onDone: () => void }) {
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const run = async () => {
    setSubmitting(true);
    try {
      await unwrap(api.DELETE('/api/v1/spaces/{key}/versions/{id}', { params: { path: { key: spaceKey, id: version.id } } }));
      onDone();
      onClose();
    } catch {
      setSubmitting(false);
      setFailure(t('spaceSettings.saveFailed'));
    }
  };
  return (
    <ConfirmDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t('spaceSettings.deleteVersionTitle', { name: version.name })} confirmLabel={t('spaceSettings.delete')} destructive submitting={submitting} error={failure} onConfirm={() => void run()}>
      {t('spaceSettings.deleteVersionBody', { count: version.itemCount })}
    </ConfirmDialog>
  );
}
