import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, unwrap, type ApiSchemas } from '../../../api/client';
import { Button, Checkbox, MessageBanner, Select, Skeleton, Table, useToast, type TableColumn } from '../../../components';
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
    </>
  );
}
