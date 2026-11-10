import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { Link, matchPath, useLocation } from 'react-router-dom';
import { Briefcase } from 'lucide-react';
import { api, ApiError, unwrap } from '../../api/client';
import { useMe } from '../../app/session';
import { useShortcut } from '../../app/shortcuts';
import { Button, Checkbox, DatePicker, DurationField, EmptyState, Lozenge, Modal, RichTextEditor, Select, TextField, useToast, type SelectOption } from '../../components';
import { t } from '../../i18n';
import { WorkTypeTile, type UserSummary } from '../spaces/shared';
import { itemUrl, useSpaceMeta } from './data';
import { LabelsField, PersonField, PrioritySelect } from './fields';
import { ItemPicker } from './ItemPicker';
import { CustomControl, isEmptyValue, validateValue } from '../customFields/values';
import styles from './workItem.module.css';

export interface CreateOptions {
  spaceKey?: string;
  parentKey?: string;
  workTypeId?: number;
  summary?: string;
}
interface CreateApi { open: (options?: CreateOptions) => void }
const CreateContext = createContext<CreateApi | null>(null);
export function useCreateDialog(): CreateApi {
  const api = useContext(CreateContext);
  if (!api) throw new Error('CreateProvider missing');
  return api;
}

/** Owns the Create dialog so the top bar, `C`, and screens can open it (WI-04). */
export function CreateProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<CreateOptions | null>(null);
  const open = useCallback((o?: CreateOptions) => setOptions(o ?? {}), []);
  const value = useMemo(() => ({ open }), [open]);
  useShortcut('c', (e) => { e.preventDefault(); open(); });
  return (
    <CreateContext.Provider value={value}>
      {children}
      {options && <CreateDialog options={options} onClose={() => setOptions(null)} />}
    </CreateContext.Provider>
  );
}

const LAST_TYPE_KEY = 'ijira.create.lastType.';

function CreateDialog({ options, onClose }: { options: CreateOptions; onClose: () => void }) {
  const me = useMe().data;
  const queryClient = useQueryClient();
  const toast = useToast();
  const { pathname } = useLocation();
  const routeSpace = matchPath('/spaces/:key/*', pathname)?.params.key ?? matchPath('/browse/:key', pathname)?.params.key?.split('-')[0];
  const spaces = useQuery({ queryKey: ['spaces', 'creatable'], queryFn: () => unwrap(api.GET('/api/v1/spaces', { params: { query: { limit: 100, sort: 'name', dir: 'asc' } } })), retry: false });
  const creatable = (spaces.data?.items ?? []).filter((s) => s.canAdminister || s.myPermissions.includes('create_items'));
  const [spaceKey, setSpaceKey] = useState<string | null>(options.spaceKey ?? routeSpace ?? localStorage.getItem('ijira.create.lastSpace'));
  const space = creatable.find((s) => s.key === spaceKey) ?? creatable[0];
  const meta = useSpaceMeta(space?.key);
  const [typeId, setTypeId] = useState<number | null>(options.workTypeId ?? null);
  const type = meta.workTypes.find((w) => w.id === typeId)
    ?? meta.workTypes.find((w) => String(w.id) === localStorage.getItem(LAST_TYPE_KEY + (space?.key ?? '')))
    ?? meta.workTypes.find((w) => w.name === 'Task') ?? meta.workTypes[0];
  const [summary, setSummary] = useState(options.summary ?? '');
  const [html, setHtml] = useState<string | null>(null);
  const [descEdited, setDescEdited] = useState(false);
  const [assignee, setAssignee] = useState<UserSummary | null | undefined>(undefined);
  const [priorityId, setPriorityId] = useState<number | null | undefined>(undefined);
  const [labels, setLabels] = useState<string[]>([]);
  const [parentKey, setParentKey] = useState(options.parentKey ?? '');
  const [dueDate, setDueDate] = useState<string | null>(null);
  const [estimate, setEstimate] = useState('');
  const [another, setAnother] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resetCount, setResetCount] = useState(0);
  const [cfEdits, setCfEdits] = useState<Record<number, unknown>>({});
  const typeFields = useQuery({
    queryKey: ['space', space?.key, 'work-types', type?.id, 'custom-fields'], enabled: Boolean(space && type), retry: false,
    queryFn: () => unwrap(api.GET('/api/v1/spaces/{key}/work-types/{typeId}/custom-fields', { params: { path: { key: space?.key as string, typeId: type?.id as number } } })),
  });
  useEffect(() => { setCfEdits({}); }, [space?.key, type?.id]);
  const shownFields = (typeFields.data?.items ?? []).filter((f) => f.shown || f.required);
  const cfValue = (f: (typeof shownFields)[number]) => (f.fieldId in cfEdits ? cfEdits[f.fieldId] : f.defaultValue);

  const defaultPriority = meta.priorities.find((p) => p.isDefault)?.id ?? null;
  const priority = priorityId === undefined ? defaultPriority : priorityId;
  const subtask = type?.level === -1;
  const epic = type?.level === 1;
  const spaceOptions: SelectOption[] = creatable.map((s) => ({ value: s.key, label: `${s.name} (${s.key})` }));
  const typeOptions: SelectOption[] = meta.workTypes.map((w) => ({ value: String(w.id), label: w.name, leading: <WorkTypeTile icon={w.icon} color={w.color} label="" /> }));
  const dirty = Boolean(summary || descEdited || labels.length || estimate || dueDate || Object.keys(cfEdits).length);

  const submit = async () => {
    setFailure(null);
    const found: Record<string, string> = {};
    if (!space) found.space = t('createItem.spaceRequired');
    if (!type) found.type = t('createItem.typeRequired');
    if (!summary.trim()) found.summary = t('createItem.summaryRequired');
    else if (summary.length > 255) found.summary = t('item.summaryLength');
    if (subtask && !parentKey.trim()) found.parent = t('createItem.parentRequired');
    for (const f of shownFields) {
      const v = cfValue(f);
      if (f.required && isEmptyValue(f.type, v)) found[`cf${f.fieldId}`] = t('customFields.enterValue', { name: f.name });
      else { const bad = validateValue(f.type, v); if (bad) found[`cf${f.fieldId}`] = bad; }
    }
    setErrors(found);
    if (Object.keys(found).length || !space || !type) return;
    setSubmitting(true);
    try {
      const body = {
        workTypeId: type.id, summary: summary.trim(),
        description: descEdited ? html : undefined,
        assigneeId: assignee === undefined ? undefined : assignee?.id ?? null,
        priorityId: priority ?? undefined, labels: labels.length ? labels : undefined,
        parentKey: parentKey.trim() ? parentKey.trim().toUpperCase() : undefined,
        dueDate: dueDate ?? undefined, originalEstimate: estimate.trim() || undefined,
        customFields: shownFields.reduce<Record<string, unknown>>((acc, f) => { const v = cfValue(f); if (!isEmptyValue(f.type, v)) acc[String(f.fieldId)] = v; return acc; }, {}),
      };
      const created = await unwrap(api.POST('/api/v1/spaces/{spaceKey}/work-items', { params: { path: { spaceKey: space.key } }, body }));
      localStorage.setItem(LAST_TYPE_KEY + space.key, String(type.id));
      localStorage.setItem('ijira.create.lastSpace', space.key);
      void queryClient.invalidateQueries({ queryKey: ['item'] });
      void queryClient.invalidateQueries({ queryKey: ['children'] });
      toast.show({ type: 'success', message: <Link to={itemUrl(created.key)}>{t('workItem.created', { key: created.key })}</Link> });
      if (another) {
        setSummary(''); setHtml(null); setDescEdited(false); setEstimate(''); setSubmitting(false); setResetCount((n) => n + 1);
      } else onClose();
    } catch (e) {
      setSubmitting(false);
      if (e instanceof ApiError && e.fieldError('summary')) setErrors({ summary: t('createItem.summaryRequired') });
      else if (e instanceof ApiError && e.fieldError('originalEstimate')) setErrors({ estimate: t('field.durationInvalid') });
      else if (e instanceof ApiError && e.fieldErrors.some((x) => x.field.startsWith('customFields.'))) {
        const next: Record<string, string> = {};
        for (const fe of e.fieldErrors) if (fe.field.startsWith('customFields.')) next[`cf${fe.field.slice('customFields.'.length)}`] = fe.message;
        setErrors(next);
      } else if (e instanceof ApiError && e.fieldError('parentKey')) setErrors({ parent: t('item.parentNotFound') });
      else setFailure(t('createItem.failed'));
    }
  };

  if (spaces.isSuccess && creatable.length === 0) {
    return (
      <Modal open onOpenChange={(o) => { if (!o) onClose(); }} title={t('createItem.title')} size="large" footer={<Button onClick={onClose}>{t('common.close')}</Button>}>
        <EmptyState icon={Briefcase} title={t('createItem.noPermissionTitle')} description={t('createItem.noPermission')} />
      </Modal>
    );
  }
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} title={t('createItem.title')} size="large" submitting={submitting} error={failure} dirty={dirty} onSubmit={() => void submit()}
      footerLeft={<Checkbox label={t('createItem.createAnother')} checked={another} onCheckedChange={(v) => setAnother(v === true)} />}
      footer={<><Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={submitting} onClick={() => void submit()}>{t('createItem.submit')}</Button></>}
    >
      <form className={styles.form} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <p className={styles.helper}>{t('createItem.required')}</p>
        <Select
          label={t('createItem.space')} required options={spaceOptions} value={spaceOptions.find((o) => o.value === space?.key) ?? null} error={errors.space}
          onChange={(o) => { if (o) { setSpaceKey(o.value); setTypeId(null); setAssignee(undefined); setPriorityId(undefined); setParentKey(''); } }}
        />
        <Select label={t('createItem.workType')} required options={typeOptions} value={typeOptions.find((o) => o.value === String(type?.id)) ?? null} error={errors.type} onChange={(o) => o && setTypeId(Number(o.value))} />
        <div>
          <div className={styles.fieldLabel}>{t('createItem.status')}</div>
          <Lozenge category="todo">{t('statusAdmin.todo')}</Lozenge>
          <p className={styles.helper}>{t('createItem.statusHelp')}</p>
        </div>
        <TextField label={t('createItem.summary')} required value={summary} onValueChange={(v) => { setSummary(v); setErrors((e) => ({ ...e, summary: '' })); }} error={errors.summary || undefined} maxLength={255} autoFocus />
        <div key={`${type?.id}-${resetCount}`}>
          <div className={styles.fieldLabel} id="create-desc-label">{t('createItem.description')}</div>
          <RichTextEditor label={t('createItem.description')} html={type?.descriptionTemplate ?? null} onChange={(_json, h) => { setHtml(h); setDescEdited(h !== '<p></p>' && h !== (type?.descriptionTemplate ?? '')); }} />
        </div>
        {space && <PersonField label={t('createItem.assignee')} spaceKey={space.key} allowUnassigned value={assignee === undefined ? null : assignee} onChange={setAssignee}
          currentUser={me ? { id: String(me.id), name: me.displayName, avatarUrl: me.avatarUrl, initials: me.initials } : undefined} />}
        <PrioritySelect label={t('createItem.priority')} priorities={meta.priorities} value={priority} onChange={setPriorityId} />
        <LabelsField label={t('createItem.labels')} value={labels} onChange={setLabels} />
        {!epic && (
          <ItemPicker label={t('createItem.parent')} required={subtask} value={parentKey ? { key: parentKey } : null} clearable={!subtask} filter={subtask ? 'type != "Sub-task" AND type != Epic' : 'type = Epic'}
            onChange={(p) => { setParentKey(p?.key ?? ''); setErrors((e) => ({ ...e, parent: '' })); }} error={errors.parent || undefined} />
        )}
        <DatePicker label={t('createItem.dueDate')} value={dueDate} onChange={setDueDate} />
        <DurationField label={t('createItem.originalEstimate')} value={estimate} onValueChange={setEstimate} error={errors.estimate} />
        {shownFields.map((f) => (
          <CustomControl
            key={`${type?.id}-${f.fieldId}-${resetCount}`} field={f} required={f.required} spaceKey={space?.key} value={cfValue(f)} error={errors[`cf${f.fieldId}`] || undefined}
            onChange={(v) => { setCfEdits((e) => ({ ...e, [f.fieldId]: v })); setErrors((e) => ({ ...e, [`cf${f.fieldId}`]: '' })); }}
          />
        ))}
      </form>
    </Modal>
  );
}
