import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MoreHorizontal } from 'lucide-react';
import { useCallback, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError, unwrap, type ApiSchemas } from '../../api/client';
import { useMe, usePageTitle } from '../../app/session';
import {
  Breadcrumbs, Button, Checkbox, ConfirmDialog, DropdownMenu, InlineEdit, MessageBanner, Modal, MultiSelect, RadioGroup, Select, Skeleton, Table, Tag, TextField, useToast,
  type SelectOption, type TableColumn,
} from '../../components';
import { t, type StringKey } from '../../i18n';
import { PageState, pageStateFor } from '../../shell/PageState';
import { MigrationMapping } from './MigrationMapping';
import { categoryText, StatusLozenge } from './shared';
import { StatusDialog } from './StatusAdmin';
import styles from './workflows.module.css';

type Workflow = ApiSchemas['WorkflowDto'];
type WfStatus = ApiSchemas['WorkflowStatusDto'];
type Transition = ApiSchemas['TransitionDto'];
type Field = NonNullable<ApiSchemas['ValidatorsDto']['requiredFields']>[number];

const FIELD_LABEL: Record<Field, StringKey> = {
  description: 'workflows.fieldDescription', assignee: 'workflows.fieldAssignee', priority: 'workflows.fieldPriority', due_date: 'workflows.fieldDue',
  start_date: 'workflows.fieldStart', story_points: 'workflows.fieldPoints', original_estimate: 'workflows.fieldEstimate', labels: 'workflows.fieldLabels',
  components: 'workflows.fieldComponents', fix_versions: 'workflows.fieldFix', affects_versions: 'workflows.fieldAffects',
};
const FIELDS = Object.keys(FIELD_LABEL) as Field[];

type Selection = { kind: 'status'; id: number } | { kind: 'transition'; index: number } | null;

/** Checks the draft the way Publish will (workflow-admin.md section 5). */
export function validateDefinition(statuses: WfStatus[], transitions: Transition[]): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const start = statuses.find((s) => s.isInitial);
  if (!start) errors.push(t('workflows.errNoStart'));
  else {
    const reached = new Set<number>([start.id]);
    const anyTarget = new Set(transitions.filter((x) => x.fromStatusId === null).map((x) => x.toStatusId));
    anyTarget.forEach((id) => reached.add(id));
    let grew = true;
    while (grew) {
      grew = false;
      for (const x of transitions) {
        if (x.fromStatusId !== null && reached.has(x.fromStatusId) && !reached.has(x.toStatusId)) { reached.add(x.toStatusId); grew = true; }
      }
    }
    for (const s of statuses) if (!reached.has(s.id)) errors.push(t('workflows.errUnreachable', { status: s.name }));
  }
  if (!statuses.some((s) => s.isFinal)) warnings.push(t('workflows.warnNoFinal'));
  return { errors, warnings };
}

/** /settings/workflows/ID: list view of the shared draft, with the details pane. */
export function WorkflowEditor() {
  const { id: rawId } = useParams();
  const id = Number(rawId);
  const meUser = useMe().data;
  const queryClient = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const key = ['workflows', 'one', id];
  const query = useQuery({ queryKey: key, queryFn: () => unwrap(api.GET('/api/v1/workflows/{id}', { params: { path: { id } } })), retry: false, enabled: Number.isFinite(id) });
  const [selection, setSelection] = useState<Selection>(null);
  const [dialog, setDialog] = useState<'status' | 'transition' | 'publish' | 'discard' | null>(null);
  const [mapping, setMapping] = useState<ApiSchemas['MigrationImpactDto'] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  usePageTitle(query.data?.name ?? t('workflows.page'));

  const wf = query.data;
  const def = wf ? (wf.draft ?? wf.published) : null;
  const editable = Boolean(wf?.canEdit) && !wf?.isTemplate;

  const save = useCallback(async (statuses: WfStatus[], transitions: Transition[]) => {
    if (!wf) return;
    setFailure(null);
    try {
      const updated = await unwrap(api.PUT('/api/v1/workflows/{id}/draft', {
        params: { path: { id } },
        body: {
          baseVersion: wf.draft?.baseVersion ?? wf.version,
          statuses: statuses.map((s) => ({ statusId: s.id, isInitial: s.isInitial, layoutX: s.layoutX, layoutY: s.layoutY })),
          transitions: transitions.map((x) => ({
            id: x.id ?? undefined, fromStatusId: x.fromStatusId, toStatusId: x.toStatusId, name: x.name,
            conditions: x.conditions, validators: x.validators, postFunctions: x.postFunctions,
          })),
        },
      }));
      queryClient.setQueryData(key, updated);
      void queryClient.invalidateQueries({ queryKey: ['workflows', 'list'] });
    } catch (e) {
      setFailure(e instanceof ApiError && e.code === 'WORKFLOW_CHANGED' ? t('workflows.staleBanner') : t('workflows.saveFailed'));
      toast.show({ type: 'error', message: t('workflows.saveFailed') });
      void query.refetch();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wf, id]);

  if (meUser && meUser.siteRole !== 'admin') return <PageState kind="denied" site />;
  if (!Number.isFinite(id)) return <PageState kind="notFound" />;
  if (query.isPending) return <div className={styles.page} aria-busy="true"><Skeleton width="240px" height="var(--space-300)" /><Skeleton height="200px" /></div>;
  if (query.error) return <PageState kind={pageStateFor(query.error)} site onRetry={() => void query.refetch()} />;
  if (!wf || !def) return null;
  const statuses = def.statuses;
  const transitions = def.transitions;
  const name = (sid: number | null) => (sid === null ? t('workflows.anyFrom') : statuses.find((s) => s.id === sid)?.name ?? '');
  const validation = validateDefinition(statuses, transitions);

  const publish = async (mappings?: ApiSchemas['StatusMappingDto'][]) => {
    await unwrap(api.POST('/api/v1/workflows/{id}/publish', { params: { path: { id } }, body: mappings ? { mappings } : {} }));
    void queryClient.invalidateQueries({ queryKey: ['workflows'] });
    toast.show({ type: 'success', message: t('workflows.published2', { name: wf.name }) });
  };
  const startPublish = async () => {
    setFailure(null);
    if (validation.errors.length) return;
    try {
      const impact = await unwrap(api.POST('/api/v1/workflows/{id}/draft/impact', { params: { path: { id } } }));
      if (impact.requiredMappings.length) setMapping(impact);
      else setDialog('publish');
    } catch {
      setFailure(t('workflows.publishFailed'));
    }
  };
  const discard = async () => {
    try {
      await unwrap(api.DELETE('/api/v1/workflows/{id}/draft', { params: { path: { id } } }));
      toast.show({ type: 'success', message: t('workflows.discarded') });
      setDialog(null);
      setSelection(null);
      void queryClient.invalidateQueries({ queryKey: ['workflows'] });
    } catch {
      setFailure(t('workflows.saveFailed'));
      setDialog(null);
    }
  };

  const setStart = (sid: number) => void save(statuses.map((s) => ({ ...s, isInitial: s.id === sid })), transitions);
  const removeStatus = (sid: number) => {
    setSelection(null);
    void save(statuses.filter((s) => s.id !== sid), transitions.filter((x) => x.fromStatusId !== sid && x.toStatusId !== sid));
  };
  const addStatus = (s: { id: number; name: string; category: ApiSchemas['StatusCategory']; isFinal: boolean }) =>
    save([...statuses, { ...s, isInitial: statuses.length === 0, layoutX: null, layoutY: null }], transitions);
  const updateTransition = (index: number, change: Partial<Transition>) =>
    void save(statuses, transitions.map((x, i) => (i === index ? { ...x, ...change } : x)));
  const removeTransition = (index: number) => { setSelection(null); void save(statuses, transitions.filter((_, i) => i !== index)); };
  const toggleAllowAll = (sid: number, on: boolean) => {
    const s = statuses.find((x) => x.id === sid);
    if (!s) return;
    void save(statuses, on ? [...transitions, { id: null, fromStatusId: null, toStatusId: sid, name: s.name, conditions: {}, validators: {}, postFunctions: {} }] : transitions.filter((x) => !(x.fromStatusId === null && x.toStatusId === sid)));
  };

  const columns: TableColumn<WfStatus>[] = [
    {
      id: 'status', header: t('workflows.colStatus'),
      render: (s) => (
        <span className={styles.row}>
          <button type="button" className={styles.linkButton} aria-label={t('workflows.selectStatus', { name: s.name })} onClick={() => setSelection({ kind: 'status', id: s.id })}>
            <StatusLozenge name={s.name} category={s.category} />
          </button>
          {s.isInitial && <Tag>{t('workflows.startTag')}</Tag>}
          {s.isFinal && <Tag>{t('workflows.finalTag')}</Tag>}
        </span>
      ),
    },
    { id: 'category', header: t('workflows.colCategory'), width: '120px', render: (s) => categoryText(s.category) },
    {
      id: 'out', header: t('workflows.colTransitionsOut'),
      render: (s) => {
        const out = transitions.map((x, index) => ({ x, index })).filter(({ x }) => x.fromStatusId === s.id);
        if (!out.length) return <span className={styles.small}>{t('workflows.noTransitions')}</span>;
        return (
          <div className={styles.stack}>
            {out.map(({ x, index }) => (
              <button key={index} type="button" className={styles.linkButton} aria-label={t('workflows.selectTransition', { name: x.name, target: name(x.toStatusId) })} onClick={() => setSelection({ kind: 'transition', index })}>
                {x.name} → {name(x.toStatusId)}
              </button>
            ))}
          </div>
        );
      },
    },
    { id: 'any', header: t('workflows.colAllowAll'), width: '120px', render: (s) => (transitions.some((x) => x.fromStatusId === null && x.toStatusId === s.id) ? <Tag>{t('workflows.anyStatus')}</Tag> : null) },
    ...(editable ? [{
      id: 'actions', header: t('common.moreActions'), width: '48px',
      render: (s: WfStatus) => (
        <DropdownMenu
          align="end"
          items={[
            { id: 'start', label: t('workflows.setStart'), disabled: s.isInitial, onSelect: () => setStart(s.id) },
            { id: 'remove', label: t('workflows.removeStatus'), destructive: true, onSelect: () => removeStatus(s.id) },
          ]}
          trigger={<Button variant="icon" size="compact" label={t('workflows.statusActions', { name: s.name })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />}
        />
      ),
    }] : []),
  ];

  const selectedTransition = selection?.kind === 'transition' ? transitions[selection.index] : null;
  const selectedStatus = selection?.kind === 'status' ? statuses.find((s) => s.id === selection.id) : null;

  return (
    <div className={styles.page}>
      <Breadcrumbs items={[{ label: t('workflows.crumbWorkflows'), to: '/settings/workflows' }, { label: wf.name }]} />
      <div className={styles.header}>
        <h1 tabIndex={-1} className={styles.title}>
          {editable
            ? <InlineEdit label={t('workflows.rename')} value={wf.name} onSave={async (v) => { await unwrap(api.PATCH('/api/v1/workflows/{id}', { params: { path: { id } }, body: { name: v } })); void queryClient.invalidateQueries({ queryKey: ['workflows'] }); }} />
            : wf.name}
        </h1>
        <div className={styles.actions}>
          {wf.draft && <Tag>{t('workflows.draftTag')}</Tag>}
          {editable && <Button disabled={!wf.draft} onClick={() => setDialog('discard')}>{t('workflows.discard')}</Button>}
          {editable && <Button variant="primary" disabled={!wf.draft} onClick={() => void startPublish()}>{t('workflows.publish')}</Button>}
        </div>
      </div>
      {wf.isTemplate && <MessageBanner type="information" action={<CopyButton workflow={wf} onCopied={(w) => navigate(`/settings/workflows/${w.id}`)} />}>{t('workflows.lockedBanner')}</MessageBanner>}
      {!wf.canEdit && !wf.isTemplate && <MessageBanner type="information">{t('workflows.readOnly')}</MessageBanner>}
      {wf.draft?.stale && <MessageBanner type="warning" action={<Button size="compact" onClick={() => void query.refetch()}>{t('workflows.reload')}</Button>}>{t('workflows.staleBanner')}</MessageBanner>}
      {failure && <MessageBanner type="error">{failure}</MessageBanner>}
      {validation.errors.length > 0 && wf.draft && (
        <MessageBanner type="error"><strong>{t('workflows.validationTitle')}</strong><ul className={styles.errorList}>{validation.errors.map((e) => <li key={e}>{e}</li>)}</ul></MessageBanner>
      )}
      {validation.warnings.map((w) => <MessageBanner key={w} type="warning">{w}</MessageBanner>)}
      <div className={styles.editor}>
        <div className={styles.editorMain}>
          {editable && (
            <div className={styles.actions}>
              <Button onClick={() => setDialog('status')}>{t('workflows.addStatus')}</Button>
              <Button disabled={statuses.length === 0} onClick={() => setDialog('transition')}>{t('workflows.addTransition')}</Button>
            </div>
          )}
          <Table aria-label={t('workflows.listLabel')} columns={columns} rows={statuses} getRowId={(s) => String(s.id)} getRowLabel={(s) => s.name} />
        </div>
        {(selectedStatus || selectedTransition) && (
          <aside className={styles.pane} aria-label={t(selectedStatus ? 'workflows.paneStatus' : 'workflows.paneTransition')}>
            <div className={styles.header}>
              <h2 className={styles.paneTitle}>{t(selectedStatus ? 'workflows.paneStatus' : 'workflows.paneTransition')}</h2>
              <Button variant="subtle" size="compact" onClick={() => setSelection(null)}>{t('workflows.closePane')}</Button>
            </div>
            {selectedStatus && (
              <>
                <StatusLozenge name={selectedStatus.name} category={selectedStatus.category} />
                <span className={styles.small}>{categoryText(selectedStatus.category)}</span>
                <Link to="/settings/statuses">{t('workflows.editInStatuses')}</Link>
                <Checkbox
                  label={t('workflows.allowAll')} disabled={!editable}
                  checked={transitions.some((x) => x.fromStatusId === null && x.toStatusId === selectedStatus.id)}
                  onCheckedChange={(v) => toggleAllowAll(selectedStatus.id, v === true)}
                />
                {editable && <Button variant="danger" onClick={() => removeStatus(selectedStatus.id)}>{t('workflows.removeStatus')}</Button>}
              </>
            )}
            {selection?.kind === 'transition' && selectedTransition && (
              <TransitionPane
                key={selection.index} transition={selectedTransition} statuses={statuses} editable={editable}
                onChange={(c) => updateTransition(selection.index, c)} onRemove={() => removeTransition(selection.index)}
              />
            )}
          </aside>
        )}
      </div>
      {dialog === 'status' && <AddStatusDialog existing={new Set(statuses.map((s) => s.id))} onClose={() => setDialog(null)} onAdd={(s) => void addStatus(s)} />}
      {dialog === 'transition' && <AddTransitionDialog statuses={statuses} onClose={() => setDialog(null)} onAdd={(x) => void save(statuses, [...transitions, x])} />}
      {dialog === 'publish' && (
        <ConfirmDialog open onOpenChange={(o) => { if (!o) setDialog(null); }} title={t('workflows.publishTitle', { name: wf.name })} confirmLabel={t('workflows.publish')}
          onConfirm={() => void publish().then(() => setDialog(null)).catch(() => { setDialog(null); setFailure(t('workflows.publishFailed')); })}>
          {t('workflows.publishBody', { count: wf.spaceCount })}
        </ConfirmDialog>
      )}
      {dialog === 'discard' && (
        <ConfirmDialog open onOpenChange={(o) => { if (!o) setDialog(null); }} title={t('workflows.discardTitle')} confirmLabel={t('workflows.discardConfirm')} cancelLabel={t('workflows.keepEditing')} destructive onConfirm={() => void discard()} />
      )}
      {mapping && (
        <MigrationMapping
          title={t('migration.titlePublish', { name: wf.name })} confirmLabel={(n) => t('migration.confirmPublish', { total: n })}
          rows={mapping.requiredMappings} boards={mapping.boards}
          targets={statuses.map((s) => ({ id: s.id, name: s.name, category: s.category, isFinal: s.isFinal }))}
          onSubmit={async (m) => { await publish(m); setMapping(null); }}
          onReload={() => void unwrap(api.POST('/api/v1/workflows/{id}/draft/impact', { params: { path: { id } } })).then(setMapping)}
          onClose={() => setMapping(null)}
        />
      )}
    </div>
  );
}

function CopyButton({ workflow, onCopied }: { workflow: Workflow; onCopied: (w: Workflow) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button size="compact" loading={busy} onClick={() => {
      setBusy(true);
      unwrap(api.POST('/api/v1/workflows/{id}/copy', { params: { path: { id: workflow.id } }, body: { name: t('workflows.copyName', { name: workflow.name }) } }))
        .then(onCopied).catch(() => setBusy(false));
    }}>{t('workflows.copy')}</Button>
  );
}

function AddStatusDialog({ existing, onClose, onAdd }: { existing: Set<number>; onClose: () => void; onAdd: (s: ApiSchemas['StatusDto']) => void }) {
  const [creating, setCreating] = useState(false);
  const [picked, setPicked] = useState<SelectOption | null>(null);
  const all = useQuery({ queryKey: ['statuses', 'all-for-picker'], queryFn: () => unwrap(api.GET('/api/v1/statuses', { params: { query: { limit: 200 } } })), retry: false });
  const available = (all.data?.items ?? []).filter((s) => !existing.has(s.id));
  const options = available.map((s) => ({ value: String(s.id), label: s.name }));
  if (creating) {
    return <StatusDialog status={null} onClose={() => setCreating(false)} onSaved={() => void all.refetch()} onCreated={(s) => { onAdd(s); setCreating(false); onClose(); }} />;
  }
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} size="small" title={t('workflows.addStatus')}
      footerLeft={<Button variant="subtle" onClick={() => setCreating(true)}>{t('workflows.createStatusOption')}</Button>}
      footer={<><Button variant="subtle" onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" disabled={!picked} onClick={() => { const s = available.find((x) => String(x.id) === picked?.value); if (s) { onAdd(s); onClose(); } }}>{t('workflows.addStatus')}</Button></>}
    >
      <Select label={t('workflows.statusToAdd')} required options={options} value={picked} onChange={setPicked} placeholder={options.length === 0 ? t('workflows.noMoreStatuses') : undefined} />
    </Modal>
  );
}

function AddTransitionDialog({ statuses, onClose, onAdd }: { statuses: WfStatus[]; onClose: () => void; onAdd: (x: Transition) => void }) {
  const from: SelectOption[] = [{ value: 'any', label: t('workflows.anyFrom') }, ...statuses.map((s) => ({ value: String(s.id), label: s.name }))];
  const to: SelectOption[] = statuses.map((s) => ({ value: String(s.id), label: s.name }));
  const [f, setF] = useState<SelectOption | null>(null);
  const [tt, setTt] = useState<SelectOption | null>(null);
  const [name, setName] = useState('');
  const [nameEdited, setNameEdited] = useState(false);
  const [errors, setErrors] = useState<{ f?: string; t?: string; n?: string }>({});
  const submit = () => {
    const found = { f: f ? undefined : t('workflows.nameRequired'), t: tt ? undefined : t('workflows.nameRequired'), n: name.trim() ? undefined : t('workflows.nameRequired') };
    setErrors(found);
    if (found.f || found.t || found.n || !f || !tt) return;
    onAdd({ id: null, fromStatusId: f.value === 'any' ? null : Number(f.value), toStatusId: Number(tt.value), name: name.trim(), conditions: {}, validators: {}, postFunctions: {} });
    onClose();
  };
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} size="small" title={t('workflows.addTransition')} onSubmit={submit}
      footer={<><Button variant="subtle" onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" onClick={submit}>{t('workflows.addTransition')}</Button></>}
    >
      <form className={styles.form} noValidate onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Select label={t('workflows.from')} required options={from} value={f} onChange={setF} error={errors.f} />
        <Select label={t('workflows.to')} required options={to} value={tt} error={errors.t} onChange={(o) => { setTt(o); if (!nameEdited && o) setName(o.label); }} />
        <TextField label={t('workflows.transitionName')} required value={name} error={errors.n} onValueChange={(v) => { setName(v); setNameEdited(true); }} />
      </form>
    </Modal>
  );
}

function TransitionPane({ transition, statuses, editable, onChange, onRemove }: {
  transition: Transition; statuses: WfStatus[]; editable: boolean; onChange: (c: Partial<Transition>) => void; onRemove: () => void;
}) {
  const [name, setName] = useState(transition.name);
  const roleNames = useQuery({ queryKey: ['role-names'], queryFn: () => unwrap(api.GET('/api/v1/role-names')), retry: false });
  const resolutions = useQuery({ queryKey: ['resolutions'], queryFn: () => unwrap(api.GET('/api/v1/resolutions')), retry: false });
  const target = statuses.find((s) => s.id === transition.toStatusId);
  const statusOptions = statuses.map((s) => ({ value: String(s.id), label: s.name }));
  const fromOptions = [{ value: 'any', label: t('workflows.anyFrom') }, ...statusOptions];
  const cond = transition.conditions ?? {};
  const mode = cond.assigneeOnly ? 'assignee' : cond.roles && cond.roles.length ? 'roles' : 'anyone';
  const roleOptions = (roleNames.data?.items ?? []).map((r) => ({ value: r, label: r }));
  const val = transition.validators ?? {};
  const post = transition.postFunctions ?? {};
  const resolutionOptions = (resolutions.data?.items ?? []).map((r) => ({ value: String(r.id), label: r.name }));
  const fromId = transition.fromStatusId === null ? 'any' : String(transition.fromStatusId);
  return (
    <>
      <TextField
        label={t('workflows.transitionName')} required helper={t('workflows.transitionNameHelp')} value={name} readOnly={!editable}
        onValueChange={setName} onBlur={() => { if (name.trim() && name !== transition.name) onChange({ name: name.trim() }); }}
      />
      <Select label={t('workflows.from')} disabled={!editable} options={fromOptions} value={fromOptions.find((o) => o.value === fromId) ?? null} onChange={(o) => o && onChange({ fromStatusId: o.value === 'any' ? null : Number(o.value) })} />
      <Select label={t('workflows.to')} disabled={!editable} options={statusOptions} value={statusOptions.find((o) => o.value === String(transition.toStatusId)) ?? null} onChange={(o) => o && onChange({ toStatusId: Number(o.value) })} />
      <div>
        <div className={styles.groupLabel} id="cond-label">{t('workflows.conditions')}</div>
        <RadioGroup
          aria-labelledby="cond-label" value={mode} disabled={!editable}
          onValueChange={(v) => onChange({ conditions: v === 'assignee' ? { assigneeOnly: true } : v === 'roles' ? { roles: cond.roles?.length ? cond.roles : roleOptions.slice(0, 1).map((r) => r.value) } : {} })}
          options={[{ value: 'anyone', label: t('workflows.condAnyone') }, { value: 'roles', label: t('workflows.condRoles') }, { value: 'assignee', label: t('workflows.condAssignee') }]}
        />
        {mode === 'roles' && (
          <MultiSelect label={t('workflows.roles')} disabled={!editable} options={roleOptions} value={(cond.roles ?? []).map((r) => ({ value: r, label: r }))} onChange={(v) => onChange({ conditions: { roles: v.map((x) => x.value) } })} />
        )}
      </div>
      <div>
        <div className={styles.groupLabel}>{t('workflows.validators')}</div>
        <MultiSelect
          label={t('workflows.requiredFields')} disabled={!editable} options={FIELDS.map((f) => ({ value: f, label: t(FIELD_LABEL[f]) }))}
          value={(val.requiredFields ?? []).map((f) => ({ value: f, label: t(FIELD_LABEL[f]) }))}
          onChange={(v) => onChange({ validators: { ...val, requiredFields: v.map((x) => x.value as Field) } })}
        />
        <Checkbox label={t('workflows.requireComment')} disabled={!editable} checked={Boolean(val.requireComment)} onCheckedChange={(v) => onChange({ validators: { ...val, requireComment: v === true } })} />
      </div>
      <div>
        <div className={styles.groupLabel}>{t('workflows.postFunctions')}</div>
        <Checkbox label={t('workflows.assignReporter')} disabled={!editable} checked={Boolean(post.assignToReporter)} onCheckedChange={(v) => onChange({ postFunctions: { ...post, assignToReporter: v === true } })} />
        <Checkbox label={t('workflows.clearAssignee')} disabled={!editable} checked={Boolean(post.clearAssignee)} onCheckedChange={(v) => onChange({ postFunctions: { ...post, clearAssignee: v === true } })} />
        {target?.isFinal ? (
          <Select
            label={t('workflows.setResolution')} disabled={!editable} clearable options={resolutionOptions}
            placeholder={t('workflows.resolutionNone')}
            value={resolutionOptions.find((o) => o.value === String(post.setResolutionId)) ?? null}
            onChange={(o) => onChange({ postFunctions: { ...post, setResolutionId: o ? Number(o.value) : null } })}
          />
        ) : (
          <>
            <p className={styles.small}>{t('workflows.resolutionOnlyFinal', { status: target?.name ?? '' })} <Link to="/settings/statuses">{t('workflows.editInStatuses')}</Link></p>
            {post.setResolutionId != null && <MessageBanner type="warning">{t('workflows.notFinalAnymore', { status: target?.name ?? '' })}</MessageBanner>}
          </>
        )}
      </div>
      {editable && <Button variant="danger" onClick={onRemove}>{t('workflows.removeTransition')}</Button>}
    </>
  );
}
