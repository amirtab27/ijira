import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, unwrap, type ApiSchemas } from '../../../api/client';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { Button, Checkbox, MessageBanner, Select, Skeleton, Table, Tooltip, useToast, type TableColumn } from '../../../components';
import { typeLabel } from '../../customFields/values';
import { t } from '../../../i18n';
import styles from '../spaces.module.css';
import { LoadFailed } from './common';
import type { SettingsPageProps } from './SpaceSettings';

type FieldConfig = ApiSchemas['FieldConfigDto'];

const FIELD_NAMES: Record<ApiSchemas['StandardField'], string> = {
  summary: 'Summary', work_type: 'Work type', status: 'Status', description: 'Description', priority: 'Priority', assignee: 'Assignee',
  reporter: 'Reporter', parent: 'Parent', labels: 'Labels', components: 'Components', fix_versions: 'Fix versions',
  affects_versions: 'Affects versions', due_date: 'Due date', start_date: 'Start date', story_points: 'Story points',
  original_estimate: 'Original estimate', resolution: 'Resolution',
};

/** Fields (space-settings.md section 6): required flags per work type. */
export function FieldsPage({ space }: SettingsPageProps) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const types = useQuery({
    queryKey: ['space', space.key, 'work-types'],
    queryFn: () => unwrap(api.GET('/api/v1/spaces/{key}/work-types', { params: { path: { key: space.key } } })),
    retry: false,
  });
  const typeOptions = (types.data?.items ?? []).map((w) => ({ value: String(w.id), label: w.name }));
  const selectedId = typeOptions.find((o) => o.value === params.get('type'))?.value ?? typeOptions[0]?.value;
  const fields = useQuery({
    queryKey: ['space', space.key, 'fields', selectedId],
    enabled: Boolean(selectedId),
    queryFn: () => unwrap(api.GET('/api/v1/spaces/{key}/work-types/{id}/fields', { params: { path: { key: space.key, id: Number(selectedId) } } })),
    retry: false,
  });
  const [draft, setDraft] = useState<FieldConfig[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => setDraft(null), [selectedId, fields.data]);
  const rows = draft ?? fields.data?.items ?? [];
  const dirty = draft !== null;

  const setRequired = (field: FieldConfig['field'], required: boolean) =>
    setDraft(rows.map((r) => (r.field === field ? { ...r, required } : r)));
  const save = async () => {
    setSaving(true);
    setFailed(false);
    try {
      await unwrap(api.PUT('/api/v1/spaces/{key}/work-types/{id}/fields', {
        params: { path: { key: space.key, id: Number(selectedId) } },
        body: { fields: rows.filter((r) => !r.locked).map((r) => ({ field: r.field, required: r.required })) },
      }));
      void queryClient.invalidateQueries({ queryKey: ['space', space.key] });
      toast.show({ type: 'success', message: t('spaceSettings.fieldsSaved') });
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  const columns: TableColumn<FieldConfig>[] = [
    { id: 'field', header: t('spaceSettings.colField'), render: (r) => FIELD_NAMES[r.field] ?? r.field },
    {
      id: 'shown', header: t('spaceSettings.colShown'), width: '100px',
      render: (r) => <Checkbox checked={r.shown || r.required} disabled aria-label={t('spaceSettings.shownFor', { field: FIELD_NAMES[r.field] })} />,
    },
    {
      id: 'required', header: t('spaceSettings.colRequired'), width: '100px',
      render: (r) => (
        <Checkbox
          checked={r.required} disabled={r.locked || !r.canRequire}
          aria-label={t('spaceSettings.requiredFor', { field: FIELD_NAMES[r.field] })}
          onCheckedChange={(v) => setRequired(r.field, v === true)}
        />
      ),
    },
  ];
  if (types.isError) return <LoadFailed onRetry={() => void types.refetch()} />;
  if (types.isPending) return <Skeleton height="120px" />;
  return (
    <>
      <Select
        label={t('spaceSettings.fieldsWorkType')} className={styles.filter} options={typeOptions}
        value={typeOptions.find((o) => o.value === selectedId) ?? null}
        onChange={(o) => { if (o) setParams({ type: o.value }, { replace: true }); }}
      />
      {failed && <MessageBanner type="error">{t('spaceSettings.saveFailed')}</MessageBanner>}
      {fields.isError ? (
        <LoadFailed onRetry={() => void fields.refetch()} />
      ) : (
        <Table aria-label={t('spaceSettings.fieldsTable')} columns={columns} rows={rows} getRowId={(r) => r.field} getRowLabel={(r) => FIELD_NAMES[r.field]} loading={fields.isPending} />
      )}
      <div className={styles.footerRow}>
        <Button variant="primary" loading={saving} disabled={!dirty} onClick={() => void save()}>{t('spaceSettings.save')}</Button>
        <Button variant="subtle" disabled={!dirty || saving} onClick={() => setDraft(null)}>{t('spaceSettings.cancel')}</Button>
      </div>
      {selectedId && <CustomFieldRows spaceKey={space.key} typeId={Number(selectedId)} />}
    </>
  );
}

type TypeField = ApiSchemas['TypeFieldDto'];

/** Custom fields that apply to the work type (custom-fields.md section 3): shown, required and order. Shows nothing without any. */
function CustomFieldRows({ spaceKey, typeId }: { spaceKey: string; typeId: number }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const list = useQuery({
    queryKey: ['space', spaceKey, 'work-types', typeId, 'custom-fields'], retry: false,
    queryFn: () => unwrap(api.GET('/api/v1/spaces/{key}/work-types/{typeId}/custom-fields', { params: { path: { key: spaceKey, typeId } } })),
  });
  const [draft, setDraft] = useState<TypeField[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => setDraft(null), [typeId, list.data]);
  const rows = draft ?? list.data?.items ?? [];
  if (list.isPending || (list.isSuccess && rows.length === 0)) return null;
  if (list.isError) return <LoadFailed onRetry={() => void list.refetch()} />;
  const edit = (id: number, change: Partial<TypeField>) => setDraft(rows.map((r) => (r.fieldId === id ? { ...r, ...change } : r)));
  const move = (i: number, d: number) => { const n = [...rows]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x); setDraft(n); };
  const save = async () => {
    setSaving(true);
    setFailed(false);
    try {
      await unwrap(api.PUT('/api/v1/spaces/{key}/work-types/{typeId}/custom-fields', {
        params: { path: { key: spaceKey, typeId } }, body: { fields: rows.filter((r) => r.shown || r.required).map((r) => ({ fieldId: r.fieldId, required: r.required })) },
      }));
      void queryClient.invalidateQueries({ queryKey: ['space', spaceKey] });
      void queryClient.invalidateQueries({ queryKey: ['item'] });
      toast.show({ type: 'success', message: t('spaceSettings.fieldsSaved') });
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };
  const columns: TableColumn<TypeField>[] = [
    { id: 'field', header: t('spaceSettings.colField'), render: (r) => <><div>{r.name}</div><div className={styles.sentence}>{typeLabel(r.type)}</div></> },
    {
      id: 'shown', header: t('spaceSettings.colShown'), width: '100px',
      render: (r) => <Checkbox checked={r.shown || r.required} disabled={r.required} aria-label={t('spaceSettings.shownFor', { field: r.name })} onCheckedChange={(v) => edit(r.fieldId, { shown: v === true })} />,
    },
    {
      id: 'required', header: t('spaceSettings.colRequired'), width: '100px',
      render: (r) => {
        const box = <Checkbox checked={r.required} disabled={!r.canRequire} aria-label={t('spaceSettings.requiredFor', { field: r.name })} onCheckedChange={(v) => edit(r.fieldId, { required: v === true, shown: v === true ? true : r.shown })} />;
        return r.canRequire ? box : <Tooltip content={t('customFields.checkboxNeverEmpty')}><span>{box}</span></Tooltip>;
      },
    },
    {
      id: 'order', header: t('customFields.colOrder'), width: '100px',
      render: (r) => { const i = rows.findIndex((x) => x.fieldId === r.fieldId); return (
        <span style={{ display: 'inline-flex' }}>
          <Button variant="icon" size="compact" label={t('customFields.moveUp', { name: r.name })} disabled={i === 0} icon={<ArrowUp size={16} aria-hidden="true" />} onClick={() => move(i, -1)} />
          <Button variant="icon" size="compact" label={t('customFields.moveDown', { name: r.name })} disabled={i === rows.length - 1} icon={<ArrowDown size={16} aria-hidden="true" />} onClick={() => move(i, 1)} />
        </span>
      ); },
    },
  ];
  return (
    <>
      <h2 className={styles.groupLabel}>{t('customFields.title')}</h2>
      {failed && <MessageBanner type="error">{t('spaceSettings.saveFailed')}</MessageBanner>}
      <Table aria-label={t('customFields.spaceTable')} columns={columns} rows={rows} getRowId={(r) => String(r.fieldId)} getRowLabel={(r) => r.name} />
      <div className={styles.footerRow}>
        <Button variant="primary" loading={saving} disabled={draft === null} onClick={() => void save()}>{t('spaceSettings.save')}</Button>
        <Button variant="subtle" disabled={draft === null || saving} onClick={() => setDraft(null)}>{t('spaceSettings.cancel')}</Button>
      </div>
    </>
  );
}
