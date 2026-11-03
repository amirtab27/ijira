import { useQuery } from '@tanstack/react-query';
import { MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, unwrap, type ApiSchemas } from '../../../api/client';
import { Button, DropdownMenu, Modal, Select, Table, TextArea, TextField, useToast, type TableColumn } from '../../../components';
import { t } from '../../../i18n';
import { MigrationMapping } from '../../workflows/MigrationMapping';
import { WORK_TYPE_COLORS, WORK_TYPE_ICON_KEYS, WORK_TYPE_ICONS, WorkTypeTile } from '../shared';
import styles from '../spaces.module.css';
import { isCode, LoadFailed, useInvalidateSpace } from './common';
import type { SettingsPageProps } from './SpaceSettings';

type WorkType = ApiSchemas['WorkTypeDto'];

const levelLabel = (level: number) => t(level === 1 ? 'spaceSettings.levelEpic' : level === -1 ? 'spaceSettings.levelSubtask' : 'spaceSettings.levelStandard');

/** Work types (space-settings.md section 4). New types are always level 0 (WI-01). */
export function WorkTypesPage({ space }: SettingsPageProps) {
  const invalidate = useInvalidateSpace(space.key);
  const [editing, setEditing] = useState<WorkType | 'new' | null>(null);
  const [removing, setRemoving] = useState<WorkType | null>(null);
  const list = useQuery({
    queryKey: ['space', space.key, 'work-types'],
    queryFn: () => unwrap(api.GET('/api/v1/spaces/{key}/work-types', { params: { path: { key: space.key } } })),
    retry: false,
  });
  const columns: TableColumn<WorkType>[] = [
    { id: 'tile', header: t('spaceSettings.colTile'), width: '56px', render: (w) => <WorkTypeTile icon={w.icon} color={w.color} label={w.name} /> },
    { id: 'name', header: t('spaceSettings.name'), render: (w) => w.name },
    { id: 'level', header: t('spaceSettings.colLevel'), width: '120px', render: (w) => levelLabel(w.level) },
    { id: 'workflow', header: t('spaceSettings.colWorkflow'), width: '200px', render: (w) => w.workflowName },
    { id: 'fields', header: t('spaceSettings.colFields'), width: '120px', render: (w) => <Link to={`/spaces/${space.key}/settings/fields?type=${w.id}`}>{w.fieldCount}</Link> },
    {
      id: 'actions', header: t('common.moreActions'), width: '48px',
      render: (w) => (
        <DropdownMenu
          align="end"
          items={[
            { id: 'edit', label: t('spaceSettings.edit'), onSelect: () => setEditing(w) },
            ...(w.isProtected ? [] : [{ id: 'remove', label: t('spaceSettings.remove'), destructive: true, onSelect: () => setRemoving(w) }]),
          ]}
          trigger={<Button variant="icon" size="compact" label={t('spaceSettings.actionsFor', { name: w.name })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />}
        />
      ),
    },
  ];
  if (list.isError) return <LoadFailed onRetry={() => void list.refetch()} />;
  return (
    <>
      <div className={styles.footerRow}><Button variant="primary" onClick={() => setEditing('new')}>{t('spaceSettings.addWorkType')}</Button></div>
      <Table aria-label={t('spaceSettings.workTypesTable')} columns={columns} rows={list.data?.items ?? []} getRowId={(w) => String(w.id)} getRowLabel={(w) => w.name} loading={list.isPending} />
      {editing && <WorkTypeDialog spaceKey={space.key} workType={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => void invalidate('work-types', 'summary')} />}
      {removing && <RemoveWorkTypeDialog spaceKey={space.key} workType={removing} others={(list.data?.items ?? []).filter((w) => w.id !== removing.id && w.level === 0)} onClose={() => setRemoving(null)} onDone={() => void invalidate('work-types', 'summary', 'fields')} />}
    </>
  );
}

function WorkTypeDialog({ spaceKey, workType, onClose, onSaved }: { spaceKey: string; workType: WorkType | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(workType?.name ?? '');
  const [icon, setIcon] = useState<ApiSchemas['WorkTypeIcon']>(workType?.icon ?? 'check');
  const [color, setColor] = useState<ApiSchemas['WorkTypeColor']>(workType?.color ?? 'task');
  const [template, setTemplate] = useState(workType?.descriptionTemplate ?? '');
  const [error, setError] = useState<string>();
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submit = async () => {
    setFailure(null);
    if (!name.trim()) { setError(t('spaceSettings.nameRequired')); return; }
    setSubmitting(true);
    try {
      const body = { name: name.trim(), icon, color, descriptionTemplate: template.trim() || null };
      if (workType) await unwrap(api.PATCH('/api/v1/spaces/{key}/work-types/{id}', { params: { path: { key: spaceKey, id: workType.id } }, body }));
      else await unwrap(api.POST('/api/v1/spaces/{key}/work-types', { params: { path: { key: spaceKey } }, body }));
      onSaved();
      toast.show({ type: 'success', message: t('spaceSettings.saved') });
      onClose();
    } catch (e) {
      setSubmitting(false);
      if (isCode(e, 'NAME_TAKEN')) setError(t('spaceSettings.nameTaken'));
      else setFailure(t('spaceSettings.saveFailed'));
    }
  };
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} title={t(workType ? 'spaceSettings.editWorkType' : 'spaceSettings.addWorkType')} size="large"
      submitting={submitting} error={failure} dirty={name !== (workType?.name ?? '') || template !== (workType?.descriptionTemplate ?? '')} onSubmit={() => void submit()}
      footer={<><Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={submitting} onClick={() => void submit()}>{t('common.save')}</Button></>}
    >
      <form className={styles.form} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <TextField label={t('spaceSettings.name')} required value={name} onValueChange={(v) => { setName(v); setError(undefined); }} error={error} maxLength={80} />
        <div>
          <div className={styles.groupLabel} id="wt-icon-label">{t('spaceSettings.icon')}</div>
          <div role="radiogroup" aria-labelledby="wt-icon-label" className={styles.tilePick}>
            {WORK_TYPE_ICON_KEYS.map((key) => {
              const Icon = WORK_TYPE_ICONS[key];
              return (
                <button key={key} type="button" role="radio" aria-checked={icon === key} aria-label={key} className={styles.iconCell} onClick={() => setIcon(key)}>
                  <Icon size={16} aria-hidden="true" />
                </button>
              );
            })}
          </div>
        </div>
        <div>
          <div className={styles.groupLabel} id="wt-colour-label">{t('spaceSettings.colour')}</div>
          <div role="radiogroup" aria-labelledby="wt-colour-label" className={styles.tilePick}>
            {WORK_TYPE_COLORS.map((c) => (
              <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={c} className={styles.iconCell} onClick={() => setColor(c)}>
                <WorkTypeTile icon={icon} color={c} label={c} />
              </button>
            ))}
          </div>
        </div>
        <TextArea label={t('spaceSettings.descriptionTemplate')} value={template} onValueChange={setTemplate} rows={4} />
      </form>
    </Modal>
  );
}

function RemoveWorkTypeDialog({ spaceKey, workType, others, onClose, onDone }: { spaceKey: string; workType: WorkType; others: WorkType[]; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [needsMove, setNeedsMove] = useState<number | null>(null);
  const [target, setTarget] = useState<{ value: string; label: string } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [mapping, setMapping] = useState<{ impact: ApiSchemas['MigrationImpactDto']; statuses: ApiSchemas['WorkflowStatusDto'][] } | null>(null);
  const loadMapping = async () => {
    if (!target) return;
    const to = others.find((w) => String(w.id) === target.value);
    try {
      const impact = await unwrap(api.POST('/api/v1/spaces/{key}/work-types/{id}/remove/impact', { params: { path: { key: spaceKey, id: workType.id } }, body: { moveItemsTo: Number(target.value) } }));
      const wf = await unwrap(api.GET('/api/v1/workflows/{id}', { params: { path: { id: to?.workflowId ?? 0 } } }));
      setMapping({ impact, statuses: wf.published.statuses });
    } catch {
      setFailure(t('spaceSettings.migrationNeeded'));
    }
  };
  const finish = (mappings?: ApiSchemas['StatusMappingDto'][]) =>
    unwrap(api.POST('/api/v1/spaces/{key}/work-types/{id}/remove', {
      params: { path: { key: spaceKey, id: workType.id } },
      body: { moveItemsTo: Number(target?.value), mappings: mappings?.map((m) => ({ fromStatusId: m.fromStatusId, toStatusId: m.toStatusId, itemCount: m.itemCount })) },
    }));
  const run = async () => {
    setFailure(null);
    setSubmitting(true);
    try {
      await unwrap(api.POST('/api/v1/spaces/{key}/work-types/{id}/remove', {
        params: { path: { key: spaceKey, id: workType.id } }, body: target ? { moveItemsTo: Number(target.value) } : {},
      }));
      onDone();
      toast.show({ type: 'success', message: t('spaceSettings.saved') });
      onClose();
    } catch (e) {
      setSubmitting(false);
      if (isCode(e, 'WORK_TYPE_IN_USE')) {
        setNeedsMove(0);
      } else if (isCode(e, 'MIGRATION_REQUIRED')) void loadMapping();
      else setFailure(isCode(e, 'WORK_TYPE_PROTECTED') ? t('spaceSettings.protectedType') : t('spaceSettings.saveFailed'));
    }
  };
  const options = others.map((w) => ({ value: String(w.id), label: w.name }));
  return (
    <>
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} size="small"
      title={needsMove !== null ? t('spaceSettings.removeWorkTypeMove') : t('spaceSettings.removeWorkTypeTitle', { name: workType.name })}
      submitting={submitting} error={failure}
      footer={<><Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button><Button variant="danger" loading={submitting} disabled={needsMove !== null && !target} onClick={() => void run()}>{t('spaceSettings.remove')}</Button></>}
    >
      {needsMove !== null ? (
        <Select label={t('spaceSettings.moveTo')} required options={options} value={target} onChange={setTarget} />
      ) : (
        <p className={styles.sentence}>{t('spaceSettings.removeWorkTypeBody')}</p>
      )}
    </Modal>
      {mapping && (
        <MigrationMapping
          title={t('migration.titleRemove', { name: workType.name })} confirmLabel={(n) => t('migration.confirmApply', { total: n })}
          rows={mapping.impact.requiredMappings} boards={mapping.impact.boards}
          targets={mapping.statuses.map((s) => ({ id: s.id, name: s.name, category: s.category, isFinal: s.isFinal }))}
          onSubmit={async (m) => { await finish(m); onDone(); toast.show({ type: 'success', message: t('spaceSettings.saved') }); setMapping(null); onClose(); }}
          onReload={() => void loadMapping()} onClose={() => setMapping(null)}
        />
      )}
    </>
  );
}
