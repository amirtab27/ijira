import { useQuery, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, unwrap, type ApiSchemas } from '../../api/client';
import { Avatar, Button, Lozenge, Select, Skeleton, useToast } from '../../components';
import { t } from '../../i18n';
import { toAvatarUser, WorkTypeTile } from '../spaces/shared';
import { itemUrl, type WorkItem } from './data';
import { ItemPicker } from './ItemPicker';
import styles from './workItem.module.css';

const WORDINGS: Array<ApiSchemas['LinkWording']> = ['blocks', 'is_blocked_by', 'relates_to', 'duplicates', 'is_duplicated_by', 'clones', 'is_cloned_by'];
const LOZENGE = { todo: 'todo', in_progress: 'inProgress', done: 'done' } as const;

export function useLinkAdd() {
  return useState(false);
}

/** Linked work items (WI-09): grouped by wording; absent until one exists or Link is pressed. */
export function Links({ item, adding, onAddingChange }: { item: WorkItem; adding: boolean; onAddingChange: (v: boolean) => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const edit = item.permissions.edit && !item.archived;
  const list = useQuery({ queryKey: ['links', item.key], queryFn: () => unwrap(api.GET('/api/v1/work-items/{key}/links', { params: { path: { key: item.key } } })), retry: false });
  const [wording, setWording] = useState<ApiSchemas['LinkWording']>('relates_to');
  const [target, setTarget] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const items = list.data?.items ?? [];
  if (list.isPending) return null;
  if (items.length === 0 && !adding) return null;
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['links', item.key] });

  const save = async () => {
    const key = target.trim().toUpperCase();
    if (!key) { setError(t('links.targetHelp')); return; }
    if (key === item.key) { setError(t('links.self')); return; }
    setBusy(true);
    try {
      await unwrap(api.POST('/api/v1/work-items/{key}/links', { params: { path: { key: item.key } }, body: { wording, targetKey: key } }));
      refresh();
      setTarget('');
      onAddingChange(false);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'LINK_EXISTS') setError(t('links.exists'));
      else if (e instanceof ApiError && (e.status === 404 || e.fieldError('targetKey'))) setError(t('links.notFound'));
      else setError(t('links.failed'));
    } finally {
      setBusy(false);
    }
  };
  const remove = (id: number) => {
    unwrap(api.DELETE('/api/v1/work-items/{key}/links/{linkId}', { params: { path: { key: item.key, linkId: id } } }))
      .then(() => { refresh(); toast.show({ type: 'success', message: t('links.removed') }); })
      .catch(() => toast.show({ type: 'error', message: t('links.removeFailed') }));
  };
  const options = WORDINGS.map((w) => ({ value: w, label: t(`links.${w}` as 'links.blocks') }));
  return (
    <section className={styles.section} aria-labelledby="item-links">
      <h2 id="item-links" className={styles.sectionTitle}>{t('links.heading')}</h2>
      {WORDINGS.map((w) => {
        const group = items.filter((l) => l.wording === w);
        if (!group.length) return null;
        return (
          <div key={w} role="group" aria-label={t(`links.${w}` as 'links.blocks')}>
            <div className={styles.fieldLabel}>{t(`links.${w}` as 'links.blocks')}</div>
            {group.map((l) => (
              <div key={l.id} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 40 }}>
                <WorkTypeTile icon={l.item.workType.icon as never} color={l.item.workType.color as never} label={l.item.workType.name} />
                <Link to={itemUrl(l.item.key)} className={styles.link}>{l.item.key}</Link>
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.item.summary}</span>
                <Avatar user={l.item.assignee ? toAvatarUser(l.item.assignee) : null} size="small" />
                <Lozenge category={LOZENGE[l.item.status.category]}>{l.item.status.name}</Lozenge>
                {edit && <Button variant="icon" size="compact" label={t('links.remove', { key: l.item.key })} icon={<X size={16} aria-hidden="true" />} onClick={() => remove(l.id)} />}
              </div>
            ))}
          </div>
        );
      })}
      {adding && edit && (
        <form style={{ display: 'flex', gap: 8, alignItems: 'flex-start', flexWrap: 'wrap' }} noValidate onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <Select label={t('links.wording')} options={options} value={options.find((o) => o.value === wording) ?? null} onChange={(o) => o && setWording(o.value as typeof wording)} />
          <ItemPicker label={t('links.target')} required value={target ? { key: target } : null} exclude={item.key} error={error} onChange={(i) => { setTarget(i?.key ?? ''); setError(undefined); }} />
          <div style={{ display: 'flex', gap: 8, paddingTop: 24 }}>
            <Button type="submit" variant="primary" loading={busy}>{t('links.save')}</Button>
            <Button variant="subtle" onClick={() => { onAddingChange(false); setError(undefined); }}>{t('links.cancel')}</Button>
          </div>
        </form>
      )}
      {list.isError && <Skeleton />}
    </section>
  );
}
