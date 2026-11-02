import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import { api, unwrap, type ApiSchemas } from '../../../api/client';
import { Button, DropdownMenu, Modal, RadioGroup, Select, Table, TextField, useToast, type TableColumn } from '../../../components';
import { t } from '../../../i18n';
import { PRIORITY_ICON_KEYS, PriorityGlyph } from '../shared';
import styles from '../spaces.module.css';
import { isCode, LoadFailed, useInvalidateSpace } from './common';
import type { SettingsPageProps } from './SpaceSettings';

type Priority = ApiSchemas['PriorityDto'];

/** Priorities (space-settings.md section 7): ordered, one default. Move up and down buttons order them. */
export function PrioritiesPage({ space }: SettingsPageProps) {
  const invalidate = useInvalidateSpace(space.key);
  const toast = useToast();
  const [editing, setEditing] = useState<Priority | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Priority | null>(null);
  const list = useQuery({
    queryKey: ['space', space.key, 'priorities'],
    queryFn: () => unwrap(api.GET('/api/v1/spaces/{key}/priorities', { params: { path: { key: space.key } } })),
    retry: false,
  });
  const items = list.data?.items ?? [];
  const fail = () => toast.show({ type: 'error', message: t('spaceSettings.saveFailed') });

  const move = async (index: number, delta: number) => {
    const ids = items.map((p) => p.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(index + delta, 0, moved);
    try {
      await unwrap(api.PUT('/api/v1/spaces/{key}/priorities/order', { params: { path: { key: space.key } }, body: { ids } }));
      void invalidate('priorities', 'summary');
    } catch { fail(); }
  };
  const makeDefault = async (p: Priority) => {
    try {
      await unwrap(api.PATCH('/api/v1/spaces/{key}/priorities/{id}', { params: { path: { key: space.key, id: p.id } }, body: { isDefault: true } }));
      void invalidate('priorities', 'summary');
    } catch { fail(); }
  };

  const columns: TableColumn<Priority>[] = [
    { id: 'priority', header: t('spaceSettings.colPriority'), render: (p) => <span className={styles.cardRow}><PriorityGlyph icon={p.icon} label={p.name} /><span>{p.name}</span></span> },
    {
      id: 'default', header: t('spaceSettings.colDefault'), width: '100px',
      render: (p) => (
        <RadioGroup
          aria-label={t('spaceSettings.defaultPriorityFor', { name: p.name })}
          value={p.isDefault ? 'on' : ''} onValueChange={() => void makeDefault(p)}
          options={[{ value: 'on', label: <span className="sr-only">{t('spaceSettings.defaultPriorityFor', { name: p.name })}</span> }]}
        />
      ),
    },
    {
      id: 'order', header: t('spaceSettings.colOrder'), width: '88px',
      render: (p) => {
        const i = items.findIndex((x) => x.id === p.id);
        return (
          <span className={styles.rowActions}>
            <Button variant="icon" size="compact" label={t('spaceSettings.moveUp', { name: p.name })} disabled={i === 0} icon={<ArrowUp size={16} aria-hidden="true" />} onClick={() => void move(i, -1)} />
            <Button variant="icon" size="compact" label={t('spaceSettings.moveDown', { name: p.name })} disabled={i === items.length - 1} icon={<ArrowDown size={16} aria-hidden="true" />} onClick={() => void move(i, 1)} />
          </span>
        );
      },
    },
    {
      id: 'actions', header: t('common.moreActions'), width: '48px',
      render: (p) => (
        <DropdownMenu
          align="end"
          items={[
            { id: 'edit', label: t('spaceSettings.edit'), onSelect: () => setEditing(p) },
            { id: 'delete', label: t('spaceSettings.delete'), destructive: true, disabled: items.length <= 1 || p.isDefault, onSelect: () => setDeleting(p) },
          ]}
          trigger={<Button variant="icon" size="compact" label={t('spaceSettings.actionsFor', { name: p.name })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />}
        />
      ),
    },
  ];
  if (list.isError) return <LoadFailed onRetry={() => void list.refetch()} />;
  return (
    <>
      <div className={styles.footerRow}><Button variant="primary" onClick={() => setEditing('new')}>{t('spaceSettings.addPriority')}</Button></div>
      <Table aria-label={t('spaceSettings.prioritiesTable')} columns={columns} rows={items} getRowId={(p) => String(p.id)} getRowLabel={(p) => p.name} loading={list.isPending} />
      {editing && <PriorityDialog spaceKey={space.key} priority={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => void invalidate('priorities', 'summary')} />}
      {deleting && <DeletePriorityDialog spaceKey={space.key} priority={deleting} others={items.filter((p) => p.id !== deleting.id)} onClose={() => setDeleting(null)} onDone={() => void invalidate('priorities', 'summary')} />}
    </>
  );
}

function PriorityDialog({ spaceKey, priority, onClose, onSaved }: { spaceKey: string; priority: Priority | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(priority?.name ?? '');
  const [icon, setIcon] = useState<ApiSchemas['PriorityIcon']>(priority?.icon ?? 'equal');
  const [error, setError] = useState<string>();
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submit = async () => {
    setFailure(null);
    if (!name.trim()) { setError(t('spaceSettings.nameRequired')); return; }
    setSubmitting(true);
    try {
      if (priority) await unwrap(api.PATCH('/api/v1/spaces/{key}/priorities/{id}', { params: { path: { key: spaceKey, id: priority.id } }, body: { name: name.trim(), icon } }));
      else await unwrap(api.POST('/api/v1/spaces/{key}/priorities', { params: { path: { key: spaceKey } }, body: { name: name.trim(), icon } }));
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
      open onOpenChange={(o) => { if (!o) onClose(); }} title={t(priority ? 'spaceSettings.editPriority' : 'spaceSettings.addPriority')} size="small"
      submitting={submitting} error={failure} onSubmit={() => void submit()} dirty={name !== (priority?.name ?? '')}
      footer={<><Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={submitting} onClick={() => void submit()}>{t('common.save')}</Button></>}
    >
      <form className={styles.form} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <TextField label={t('spaceSettings.name')} required value={name} onValueChange={(v) => { setName(v); setError(undefined); }} error={error} maxLength={60} />
        <div>
          <div className={styles.groupLabel} id="prio-icon-label">{t('spaceSettings.priorityIcon')}</div>
          <div role="radiogroup" aria-labelledby="prio-icon-label" className={styles.tilePick}>
            {PRIORITY_ICON_KEYS.map((k) => (
              <button key={k} type="button" role="radio" aria-checked={icon === k} aria-label={k} className={styles.iconCell} onClick={() => setIcon(k)}>
                <PriorityGlyph icon={k} label={k} />
              </button>
            ))}
          </div>
        </div>
      </form>
    </Modal>
  );
}

function DeletePriorityDialog({ spaceKey, priority, others, onClose, onDone }: { spaceKey: string; priority: Priority; others: Priority[]; onClose: () => void; onDone: () => void }) {
  const [needsMove, setNeedsMove] = useState(false);
  const [target, setTarget] = useState<{ value: string; label: string } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const run = async () => {
    setSubmitting(true);
    setFailure(null);
    try {
      await unwrap(api.DELETE('/api/v1/spaces/{key}/priorities/{id}', { params: { path: { key: spaceKey, id: priority.id }, query: target ? { moveItemsTo: Number(target.value) } : {} } }));
      onDone();
      onClose();
    } catch (e) {
      setSubmitting(false);
      if (isCode(e, 'PRIORITY_IN_USE')) setNeedsMove(true);
      else if (isCode(e, 'LAST_PRIORITY')) setFailure(t('spaceSettings.lastPriority'));
      else if (isCode(e, 'PRIORITY_IS_DEFAULT')) setFailure(t('spaceSettings.defaultPriorityBlocked'));
      else setFailure(t('spaceSettings.saveFailed'));
    }
  };
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} size="small" title={t('spaceSettings.deletePriorityTitle', { name: priority.name })} submitting={submitting} error={failure}
      footer={<><Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button><Button variant="danger" loading={submitting} disabled={needsMove && !target} onClick={() => void run()}>{t('spaceSettings.delete')}</Button></>}
    >
      {needsMove && <Select label={t('spaceSettings.moveTo')} required options={others.map((p) => ({ value: String(p.id), label: p.name }))} value={target} onChange={setTarget} />}
    </Modal>
  );
}
