import { useQuery } from '@tanstack/react-query';
import { MoreHorizontal, Package } from 'lucide-react';
import { useCallback, useState } from 'react';
import { api, unwrap, type ApiSchemas } from '../../../api/client';
import { Avatar, Button, ConfirmDialog, DropdownMenu, EmptyState, Modal, RadioGroup, Table, TextField, UserPicker, type AvatarUser, type TableColumn } from '../../../components';
import { t, type StringKey } from '../../../i18n';
import { lookupUsers, toAvatarUser } from '../shared';
import styles from '../spaces.module.css';
import { isCode, LoadFailed, useInvalidateSpace } from './common';
import type { SettingsPageProps } from './SpaceSettings';

type Component = ApiSchemas['ComponentDto'];
const ASSIGNEE_LABEL: Record<Component['defaultAssignee'], StringKey> = {
  component_lead: 'spaceSettings.assigneeComponentLead', space_default: 'spaceSettings.assigneeSpaceDefault', unassigned: 'spaceSettings.assigneeUnassigned',
};

/** Components (space-settings.md section 10). */
export function ComponentsPage({ space }: SettingsPageProps) {
  const invalidate = useInvalidateSpace(space.key);
  const [editing, setEditing] = useState<Component | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Component | null>(null);
  const list = useQuery({
    queryKey: ['space', space.key, 'components'],
    queryFn: () => unwrap(api.GET('/api/v1/spaces/{key}/components', { params: { path: { key: space.key } } })),
    retry: false,
  });
  const columns: TableColumn<Component>[] = [
    { id: 'name', header: t('spaceSettings.name'), render: (c) => c.name },
    { id: 'lead', header: t('spaceSettings.colLead'), width: '200px', render: (c) => (c.lead ? <span className={styles.nameCell}><Avatar user={toAvatarUser(c.lead)} size="small" showTooltip={false} />{c.lead.displayName}</span> : t('spaceSettings.none')) },
    { id: 'assignee', header: t('spaceSettings.colDefaultAssignee'), width: '180px', render: (c) => t(ASSIGNEE_LABEL[c.defaultAssignee]) },
    { id: 'items', header: t('spaceSettings.colItems'), width: '80px', render: (c) => c.itemCount },
    {
      id: 'actions', header: t('common.moreActions'), width: '48px',
      render: (c) => (
        <DropdownMenu
          align="end"
          items={[{ id: 'edit', label: t('spaceSettings.edit'), onSelect: () => setEditing(c) }, { id: 'delete', label: t('spaceSettings.delete'), destructive: true, onSelect: () => setDeleting(c) }]}
          trigger={<Button variant="icon" size="compact" label={t('spaceSettings.actionsFor', { name: c.name })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />}
        />
      ),
    },
  ];
  if (list.isError) return <LoadFailed onRetry={() => void list.refetch()} />;
  return (
    <>
      <div className={styles.footerRow}><Button variant="primary" onClick={() => setEditing('new')}>{t('spaceSettings.addComponent')}</Button></div>
      <Table
        aria-label={t('spaceSettings.componentsTable')} columns={columns} rows={list.data?.items ?? []} getRowId={(c) => String(c.id)} getRowLabel={(c) => c.name} loading={list.isPending}
        empty={<EmptyState variant="compact" icon={Package} title={t('spaceSettings.noComponentsTitle')} />}
      />
      {editing && <ComponentDialog spaceKey={space.key} component={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => void invalidate('components', 'summary')} />}
      {deleting && <DeleteComponent spaceKey={space.key} component={deleting} onClose={() => setDeleting(null)} onDone={() => void invalidate('components', 'summary')} />}
    </>
  );
}

function ComponentDialog({ spaceKey, component, onClose, onSaved }: { spaceKey: string; component: Component | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(component?.name ?? '');
  const [lead, setLead] = useState<AvatarUser | null>(component?.lead ? toAvatarUser(component.lead) : null);
  const [assignee, setAssignee] = useState<Component['defaultAssignee']>(component?.defaultAssignee ?? 'space_default');
  const [error, setError] = useState<string>();
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const loadUsers = useCallback((q: string) => lookupUsers(q, spaceKey).then((list) => list.map(toAvatarUser)), [spaceKey]);
  const submit = async () => {
    setFailure(null);
    if (!name.trim()) { setError(t('spaceSettings.nameRequired')); return; }
    setSubmitting(true);
    try {
      const body = { name: name.trim(), leadId: lead ? Number(lead.id) : null, defaultAssignee: assignee };
      if (component) await unwrap(api.PATCH('/api/v1/spaces/{key}/components/{id}', { params: { path: { key: spaceKey, id: component.id } }, body }));
      else await unwrap(api.POST('/api/v1/spaces/{key}/components', { params: { path: { key: spaceKey } }, body }));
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
      open onOpenChange={(o) => { if (!o) onClose(); }} size="small" title={t(component ? 'spaceSettings.editComponent' : 'spaceSettings.addComponent')} submitting={submitting} error={failure} onSubmit={() => void submit()}
      dirty={name !== (component?.name ?? '')}
      footer={<><Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={submitting} onClick={() => void submit()}>{t('common.save')}</Button></>}
    >
      <form className={styles.form} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <TextField label={t('spaceSettings.name')} required value={name} onValueChange={(v) => { setName(v); setError(undefined); }} error={error} maxLength={80} />
        <UserPicker label={t('spaceSettings.colLead')} value={lead} onChange={setLead} loadUsers={loadUsers} allowUnassigned />
        <div>
          <div className={styles.groupLabel} id="comp-assignee-label">{t('spaceSettings.colDefaultAssignee')}</div>
          <RadioGroup
            aria-labelledby="comp-assignee-label" value={assignee} onValueChange={(v) => setAssignee(v as Component['defaultAssignee'])}
            options={(['component_lead', 'space_default', 'unassigned'] as const).map((v) => ({ value: v, label: t(ASSIGNEE_LABEL[v]) }))}
          />
        </div>
      </form>
    </Modal>
  );
}

function DeleteComponent({ spaceKey, component, onClose, onDone }: { spaceKey: string; component: Component; onClose: () => void; onDone: () => void }) {
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const run = async () => {
    setSubmitting(true);
    try {
      await unwrap(api.DELETE('/api/v1/spaces/{key}/components/{id}', { params: { path: { key: spaceKey, id: component.id } } }));
      onDone();
      onClose();
    } catch {
      setSubmitting(false);
      setFailure(t('spaceSettings.saveFailed'));
    }
  };
  return (
    <ConfirmDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t('spaceSettings.deleteComponentTitle', { name: component.name })} confirmLabel={t('spaceSettings.delete')} destructive submitting={submitting} error={failure} onConfirm={() => void run()}>
      {t('spaceSettings.deleteComponentBody', { count: component.itemCount })}
    </ConfirmDialog>
  );
}
