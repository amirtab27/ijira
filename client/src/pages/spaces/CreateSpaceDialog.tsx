import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError, unwrap } from '../../api/client';
import { useMe } from '../../app/session';
import { Button, Modal, RadioGroup, TextArea, TextField, UserPicker, useToast, type AvatarUser } from '../../components';
import { t } from '../../i18n';
import { IconPicker } from './IconPicker';
import { keyFromName, lookupUsers, SPACE_KEY_PATTERN, toAvatarUser, type SpaceIconKey } from './shared';
import styles from './spaces.module.css';

/** Create space (SP-01): site admins only. The template picks the first board's type (P-03). */
export function CreateSpaceDialog({ onClose }: { onClose: () => void }) {
  const me = useMe().data;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const [template, setTemplate] = useState<'kanban' | 'scrum'>('kanban');
  const [name, setName] = useState('');
  const [key, setKey] = useState('');
  const [keyEdited, setKeyEdited] = useState(false);
  const [lead, setLead] = useState<AvatarUser | null>(null);
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState<SpaceIconKey>('folder-kanban');
  const [errors, setErrors] = useState<{ name?: string; key?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const options = useQuery({
    queryKey: ['spaces', 'filter-options'],
    queryFn: () => unwrap(api.GET('/api/v1/spaces/filter-options')),
    retry: false,
  });
  const creator: AvatarUser | undefined = me ? { id: String(me.id), name: me.displayName, avatarUrl: me.avatarUrl, initials: me.initials } : undefined;
  const effectiveLead = lead ?? creator ?? null;
  const loadUsers = useCallback((q: string) => lookupUsers(q).then((list) => list.map(toAvatarUser)), []);

  const checkKey = (value: string): string | undefined => (SPACE_KEY_PATTERN.test(value) ? undefined : t('createSpace.keyInvalid'));
  const submit = async () => {
    setFailure(null);
    const found = {
      name: !name.trim() ? t('createSpace.nameRequired') : name.trim().length > 120 ? t('createSpace.nameLength') : undefined,
      key: checkKey(key),
    };
    setErrors(found);
    if (found.name || found.key) return;
    setSubmitting(true);
    try {
      const space = await unwrap(api.POST('/api/v1/spaces', {
        body: {
          template, name: name.trim(), key, icon,
          leadId: effectiveLead ? Number(effectiveLead.id) : undefined,
          category: category.trim() || null, description: description.trim() || null,
        },
      }));
      void queryClient.invalidateQueries({ queryKey: ['spaces'] });
      toast.show({ type: 'success', message: t('createSpace.created', { name: space.name }) });
      onClose();
      navigate(`/spaces/${space.key}`);
    } catch (error) {
      setSubmitting(false);
      if (error instanceof ApiError && error.code === 'SPACE_KEY_TAKEN') setErrors({ key: t('createSpace.keyTaken') });
      else setFailure(t('createSpace.failed'));
    }
  };

  const dirty = Boolean(name || key || category || description || lead || icon !== 'folder-kanban');
  return (
    <Modal
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title={t('createSpace.title')}
      size="large"
      submitting={submitting}
      error={failure}
      dirty={dirty}
      onSubmit={() => void submit()}
      footer={
        <>
          <Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" loading={submitting} onClick={() => void submit()}>{t('createSpace.submit')}</Button>
        </>
      }
    >
      <form className={styles.form} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <div>
          <div className={styles.groupLabel} id="space-template-label">{t('createSpace.template')} *</div>
          <RadioGroup
            aria-labelledby="space-template-label" value={template} onValueChange={(v) => setTemplate(v as typeof template)}
            options={[{ value: 'kanban', label: t('createSpace.templateKanban') }, { value: 'scrum', label: t('createSpace.templateScrum') }]}
          />
          <p className={styles.sentence}>{t(template === 'scrum' ? 'createSpace.templateScrumHelp' : 'createSpace.templateKanbanHelp')}</p>
        </div>
        <TextField
          label={t('createSpace.name')} required value={name} error={errors.name} maxLength={120}
          onValueChange={(v) => {
            setName(v);
            setErrors((e) => ({ ...e, name: undefined }));
            if (!keyEdited) setKey(keyFromName(v));
          }}
        />
        <TextField
          label={t('createSpace.key')} required className={styles.keyField} value={key} error={errors.key}
          helper={t('createSpace.keyHelp', { key: key || 'KEY' })}
          maxLength={10}
          onValueChange={(v) => { setKey(v.toUpperCase()); setKeyEdited(true); setErrors((e) => ({ ...e, key: undefined })); }}
          onBlur={() => key && setErrors((e) => ({ ...e, key: checkKey(key) }))}
        />
        <UserPicker label={t('createSpace.lead')} required value={effectiveLead} onChange={(u) => setLead(u ?? creator ?? null)} loadUsers={loadUsers} currentUser={creator} />
        <TextField
          label={t('createSpace.category')} value={category} onValueChange={setCategory} list="space-categories" maxLength={80}
        />
        <datalist id="space-categories">{(options.data?.categories ?? []).map((c) => <option key={c} value={c} />)}</datalist>
        <TextArea label={t('createSpace.description')} value={description} onValueChange={setDescription} rows={3} />
        <IconPicker value={icon} onChange={setIcon} />
      </form>
    </Modal>
  );
}
