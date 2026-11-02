import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError, unwrap } from '../../../api/client';
import { useMe } from '../../../app/session';
import { Button, ConfirmDialog, MessageBanner, Modal, RadioGroup, TextArea, TextField, UserPicker, useToast, type AvatarUser } from '../../../components';
import { t } from '../../../i18n';
import { IconPicker } from '../IconPicker';
import { lookupUsers, SPACE_KEY_PATTERN, toAvatarUser, type SpaceIconKey } from '../shared';
import styles from '../spaces.module.css';
import type { SettingsPageProps } from './SpaceSettings';

/** Details (space-settings.md section 2). */
export function DetailsPage({ space }: SettingsPageProps) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const isAdmin = useMe().data?.siteRole === 'admin';
  const [name, setName] = useState(space.name);
  const [key, setKey] = useState(space.key);
  const [lead, setLead] = useState<AvatarUser>(toAvatarUser(space.lead));
  const [category, setCategory] = useState(space.category ?? '');
  const [description, setDescription] = useState(space.description ?? '');
  const [icon, setIcon] = useState<SpaceIconKey>(space.icon);
  const [assignee, setAssignee] = useState(space.defaultAssignee);
  const [errors, setErrors] = useState<{ name?: string; key?: string }>({});
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState<'archive' | 'delete' | null>(null);
  const loadUsers = useCallback((q: string) => lookupUsers(q).then((list) => list.map(toAvatarUser)), []);

  const submit = async () => {
    setFailed(false);
    const found = {
      name: !name.trim() ? t('createSpace.nameRequired') : name.trim().length > 120 ? t('createSpace.nameLength') : undefined,
      key: space.keyEditable && !SPACE_KEY_PATTERN.test(key) ? t('createSpace.keyInvalid') : undefined,
    };
    setErrors(found);
    if (found.name || found.key) return;
    setSaving(true);
    try {
      const saved = await unwrap(api.PATCH('/api/v1/spaces/{key}', {
        params: { path: { key: space.key } },
        body: {
          name: name.trim(), leadId: Number(lead.id), category: category.trim() || null, description: description.trim() || null, icon, defaultAssignee: assignee,
          ...(space.keyEditable && key !== space.key ? { key } : {}),
        },
      }));
      void queryClient.invalidateQueries({ queryKey: ['spaces'] });
      toast.show({ type: 'success', message: t('spaceSettings.detailsSaved') });
      if (saved.key !== space.key) navigate(`/spaces/${saved.key}/settings/details`, { replace: true });
    } catch (error) {
      if (error instanceof ApiError && error.code === 'SPACE_KEY_TAKEN') setErrors({ key: t('createSpace.keyTaken') });
      else setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <form className={`${styles.form} ${styles.narrowForm}`} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {failed && <MessageBanner type="error">{t('spaceSettings.saveFailed')}</MessageBanner>}
        <TextField label={t('createSpace.name')} required value={name} onValueChange={(v) => { setName(v); setErrors((e) => ({ ...e, name: undefined })); }} error={errors.name} maxLength={120} />
        <TextField
          label={t('createSpace.key')} required className={styles.keyField} value={key} readOnly={!space.keyEditable} error={errors.key}
          helper={space.keyEditable ? t('createSpace.keyHelp', { key: key || 'KEY' }) : t('spaceSettings.keyReadOnly')}
          onValueChange={(v) => { setKey(v.toUpperCase()); setErrors((e) => ({ ...e, key: undefined })); }} maxLength={10}
        />
        <UserPicker label={t('createSpace.lead')} required value={lead} onChange={(u) => u && setLead(u)} loadUsers={loadUsers} />
        <TextField label={t('createSpace.category')} value={category} onValueChange={setCategory} maxLength={80} />
        <TextArea label={t('createSpace.description')} value={description} onValueChange={setDescription} rows={3} />
        <IconPicker value={icon} onChange={setIcon} />
        <div>
          <div className={styles.groupLabel} id="default-assignee-label">{t('spaceSettings.defaultAssignee')}</div>
          <RadioGroup
            aria-labelledby="default-assignee-label" value={assignee} onValueChange={(v) => setAssignee(v as typeof assignee)}
            options={[{ value: 'unassigned', label: t('spaceSettings.assigneeUnassigned') }, { value: 'lead', label: t('spaceSettings.assigneeLead') }]}
          />
        </div>
        <div className={styles.footerRow}><Button type="submit" variant="primary" loading={saving}>{t('spaceSettings.save')}</Button></div>
      </form>
      {isAdmin && (
        <section className={styles.danger} aria-labelledby="archive-heading">
          <h2 id="archive-heading" className={styles.sectionTitle}>{t('spaceSettings.archiveTitle')}</h2>
          <div className={styles.footerRow}>
            <Button onClick={() => setConfirm('archive')}>{t('spaceSettings.archiveSpace')}</Button>
            <Button variant="danger" onClick={() => setConfirm('delete')}>{t('spaceSettings.deleteSpace')}</Button>
          </div>
        </section>
      )}
      {confirm && <ArchiveDeleteDialog kind={confirm} space={space} onClose={() => setConfirm(null)} />}
    </>
  );
}

/** Archive, or delete with the key typed (space-settings.md section 11). Shared with the Spaces admin. */
export function ArchiveDeleteDialog({ kind, space, onClose, onDone }: {
  kind: 'archive' | 'delete'; space: Pick<ApiSchemasSpace, 'key' | 'name'>; onClose: () => void; onDone?: () => void;
}) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const [typed, setTyped] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const run = async () => {
    setSubmitting(true);
    setFailure(null);
    try {
      if (kind === 'archive') await unwrap(api.POST('/api/v1/spaces/{key}/archive', { params: { path: { key: space.key } } }));
      else await unwrap(api.DELETE('/api/v1/spaces/{key}', { params: { path: { key: space.key } } }));
      void queryClient.invalidateQueries({ queryKey: ['spaces'] });
      toast.show({ type: 'success', message: t(kind === 'archive' ? 'spaceSettings.archived' : 'spaceSettings.deleted', { name: space.name }) });
      onClose();
      if (onDone) onDone(); else navigate('/settings/spaces', { replace: true });
    } catch {
      setSubmitting(false);
      setFailure(t('spacesAdmin.actionFailed'));
    }
  };
  if (kind === 'archive') {
    return (
      <ConfirmDialog
        open onOpenChange={(o) => { if (!o) onClose(); }} title={t('spaceSettings.archiveConfirmTitle', { name: space.name })}
        confirmLabel={t('spaceSettings.archiveSpace')} submitting={submitting} error={failure} onConfirm={() => void run()}
      >
        {t('spaceSettings.archiveConfirmBody')}
      </ConfirmDialog>
    );
  }
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} title={t('spaceSettings.deleteConfirmTitle', { name: space.name })} size="small"
      submitting={submitting} error={failure}
      footer={
        <>
          <Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="danger" loading={submitting} disabled={typed !== space.key} onClick={() => void run()}>{t('spaceSettings.deleteSpace')}</Button>
        </>
      }
    >
      <form className={styles.form} onSubmit={(e) => { e.preventDefault(); if (typed === space.key) void run(); }}>
        <p className={styles.sentence}>{t('spaceSettings.deleteConfirmBody')}</p>
        <TextField label={t('spaceSettings.deleteTypeKey', { key: space.key })} value={typed} onValueChange={setTyped} autoComplete="off" />
      </form>
    </Modal>
  );
}

type ApiSchemasSpace = import('../shared').Space;
