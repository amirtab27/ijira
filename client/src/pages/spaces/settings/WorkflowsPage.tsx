import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, unwrap, type ApiSchemas } from '../../../api/client';
import { Button, Select, Table, useToast, type TableColumn } from '../../../components';
import { t } from '../../../i18n';
import { MigrationMapping } from '../../workflows/MigrationMapping';
import { WorkTypeTile } from '../shared';
import { LoadFailed } from './common';
import type { SettingsPageProps } from './SpaceSettings';

type WorkType = ApiSchemas['WorkTypeDto'];

/** Workflows (workflow-admin.md section 7): the workflow of each work type. */
export function WorkflowsPage({ space }: SettingsPageProps) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const types = useQuery({
    queryKey: ['space', space.key, 'work-types'],
    queryFn: () => unwrap(api.GET('/api/v1/spaces/{key}/work-types', { params: { path: { key: space.key } } })),
    retry: false,
  });
  const workflows = useQuery({
    queryKey: ['workflows', 'list'],
    queryFn: () => unwrap(api.GET('/api/v1/workflows', { params: { query: { limit: 100 } } })),
    retry: false,
  });
  const [chosen, setChosen] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [mapping, setMapping] = useState<{ type: WorkType; workflowId: number; impact: ApiSchemas['MigrationImpactDto']; targets: ApiSchemas['WorkflowStatusDto'][] } | null>(null);
  const options = (workflows.data?.items ?? []).map((w) => ({ value: String(w.id), label: w.name }));

  const done = (type: WorkType, withStatuses: boolean) => {
    void queryClient.invalidateQueries({ queryKey: ['space', space.key] });
    setChosen((c) => { const n = { ...c }; delete n[type.id]; return n; });
    toast.show({ type: 'success', message: t('workflowScheme.applied', { name: type.name }) + (withStatuses ? ` ${t('workflowScheme.newStatusesHint')}` : '') });
  };
  const apply = async (type: WorkType) => {
    const workflowId = Number(chosen[type.id]);
    setBusy(type.id);
    try {
      const impact = await unwrap(api.POST('/api/v1/spaces/{key}/work-types/{id}/workflow/impact', { params: { path: { key: space.key, id: type.id } }, body: { workflowId } }));
      if (impact.requiredMappings.length) {
        const target = await unwrap(api.GET('/api/v1/workflows/{id}', { params: { path: { id: workflowId } } }));
        setMapping({ type, workflowId, impact, targets: target.published.statuses });
      } else {
        await unwrap(api.PUT('/api/v1/spaces/{key}/work-types/{id}/workflow', { params: { path: { key: space.key, id: type.id } }, body: { workflowId } }));
        done(type, true);
      }
    } catch {
      toast.show({ type: 'error', message: t('workflowScheme.saveFailed') });
    } finally {
      setBusy(null);
    }
  };

  const columns: TableColumn<WorkType>[] = [
    { id: 'type', header: t('workflowScheme.colType'), render: (w) => <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><WorkTypeTile icon={w.icon} color={w.color} label={w.name} />{w.name}</span> },
    {
      id: 'workflow', header: t('workflowScheme.colWorkflow'), width: '320px',
      render: (w) => (
        <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
          <Select
            hideLabel label={t('workflowScheme.workflowFor', { name: w.name })} options={options}
            value={options.find((o) => o.value === (chosen[w.id] ?? String(w.workflowId))) ?? { value: String(w.workflowId), label: w.workflowName }}
            onChange={(o) => o && setChosen((c) => ({ ...c, [w.id]: o.value }))}
          />
          {chosen[w.id] && chosen[w.id] !== String(w.workflowId) && (
            <Button variant="primary" size="compact" loading={busy === w.id} onClick={() => void apply(w)}>{t('workflowScheme.save')}</Button>
          )}
        </span>
      ),
    },
    { id: 'view', header: t('workflowScheme.view'), width: '80px', render: (w) => <Link to={`/settings/workflows/${w.workflowId}`}>{t('workflowScheme.view')}</Link> },
  ];
  if (types.isError) return <LoadFailed onRetry={() => void types.refetch()} />;
  return (
    <>
      <Table aria-label={t('workflowScheme.tableLabel')} columns={columns} rows={types.data?.items ?? []} getRowId={(w) => String(w.id)} getRowLabel={(w) => w.name} loading={types.isPending} />
      {mapping && (
        <MigrationMapping
          title={t('migration.titleChange', { name: mapping.type.name })} confirmLabel={(n) => t('migration.confirmApply', { total: n })}
          rows={mapping.impact.requiredMappings} boards={mapping.impact.boards}
          targets={mapping.targets.map((s) => ({ id: s.id, name: s.name, category: s.category, isFinal: s.isFinal }))}
          onSubmit={async (mappings) => {
            await unwrap(api.PUT('/api/v1/spaces/{key}/work-types/{id}/workflow', { params: { path: { key: space.key, id: mapping.type.id } }, body: { workflowId: mapping.workflowId, mappings } }));
            done(mapping.type, true);
            setMapping(null);
          }}
          onReload={() => void unwrap(api.POST('/api/v1/spaces/{key}/work-types/{id}/workflow/impact', { params: { path: { key: space.key, id: mapping.type.id } }, body: { workflowId: mapping.workflowId } })).then((impact) => setMapping((m) => (m ? { ...m, impact } : m)))}
          onClose={() => setMapping(null)}
        />
      )}
    </>
  );
}
