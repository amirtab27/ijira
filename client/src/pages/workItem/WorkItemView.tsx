import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ChevronDown, Copy, Eye, Flag, ListPlus, Maximize2, MoreHorizontal, Printer, Share2, Trash2, X, Link as LinkIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError, unwrap, type ApiSchemas } from '../../api/client';
import { useMe } from '../../app/session';
import { useShortcut } from '../../app/shortcuts';
import {
  Avatar, Breadcrumbs, Button, Checkbox, ChildProgress, ConfirmDialog, DatePicker, DropdownMenu, DurationField, InlineEdit, Lozenge, MessageBanner, Modal, RichTextEditor,
  Skeleton, Table, TextArea, TextField, Toggle, Tooltip, useToast, type MenuEntry, type TableColumn,
} from '../../components';
import { t } from '../../i18n';
import { formatDate, formatDuration, formatRelativeTime, todayDateOnly } from '../../lib/format';
import { PageState, pageStateFor } from '../../shell/PageState';
import { PriorityGlyph, WorkTypeTile, toAvatarUser } from '../spaces/shared';
import { useCreateDialog } from './CreateDialog';
import { itemKey, itemUrl, useSpaceMeta, useWorkItem, type WorkItem } from './data';
import { LabelsField, PersonField, PrioritySelect, RefMultiSelect } from './fields';
import { InlineCreate } from './InlineCreate';
import styles from './workItem.module.css';

export type ItemForm = 'page' | 'panel';
type Patch = ApiSchemas['UpdateWorkItemDto'];

const CATEGORY_CLASS = { todo: styles.cat_todo, in_progress: styles.cat_in_progress, done: styles.cat_done };
const LOZENGE = { todo: 'todo', in_progress: 'inProgress', done: 'done' } as const;

function useUpdate(item: WorkItem) {
  const queryClient = useQueryClient();
  const toast = useToast();
  return async (patch: Patch): Promise<void> => {
    try {
      const updated = await unwrap(api.PATCH('/api/v1/work-items/{key}', { params: { path: { key: item.key } }, body: patch }));
      queryClient.setQueryData(itemKey(item.key), updated);
      void queryClient.invalidateQueries({ queryKey: ['children'] });
    } catch (e) {
      toast.show({ type: 'error', message: t('item.saveFailed') });
      throw e;
    }
  };
}

/** The work item view (U-WIV) as a page or a side panel's body. */
export function WorkItemView({ itemKey: key, form, onClose, onOpenFull }: { itemKey: string; form: ItemForm; onClose?: () => void; onOpenFull?: () => void }) {
  const query = useWorkItem(key);
  const navigate = useNavigate();
  if (query.isPending) return <div className={styles.page} aria-busy="true"><Skeleton width="60%" height="var(--space-300)" /><Skeleton height="120px" /><Skeleton height="80px" /></div>;
  if (query.error) {
    if (form === 'page') return <PageState kind={pageStateFor(query.error)} onRetry={() => void query.refetch()} />;
    return <MessageBanner type="error" action={<Button size="compact" onClick={() => void query.refetch()}>{t('common.retry')}</Button>}>{query.error instanceof ApiError && query.error.status === 404 ? t('message.notFound') : t('item.loadFailed')}</MessageBanner>;
  }
  const item = query.data;
  if (form === 'page' && item.movedFrom && item.key.toLowerCase() !== key.toLowerCase()) {
    navigate(itemUrl(item.key), { replace: true, state: { movedFrom: item.movedFrom } });
  }
  return <ItemBody item={item} form={form} onClose={onClose} onOpenFull={onOpenFull} />;
}

function ItemBody({ item, form, onClose, onOpenFull }: { item: WorkItem; form: ItemForm; onClose?: () => void; onOpenFull?: () => void }) {
  const update = useUpdate(item);
  const toast = useToast();
  const queryClient = useQueryClient();
  const edit = item.permissions.edit && !item.archived;
  const [movedDismissed, setMovedDismissed] = useState(false);
  const create = useCreateDialog();
  const meta = useSpaceMeta(item.spaceKey);
  const meId = useMe().data?.id ?? 0;

  const watch = async () => {
    try {
      if (item.watching) await unwrap(api.DELETE('/api/v1/work-items/{key}/watchers/{userId}', { params: { path: { key: item.key, userId: 0 } } }));
      else await unwrap(api.POST('/api/v1/work-items/{key}/watchers', { params: { path: { key: item.key } }, body: {} }));
      void queryClient.invalidateQueries({ queryKey: itemKey(item.key) });
    } catch {
      toast.show({ type: 'error', message: t('item.watchFailed') });
    }
  };
  const copyLink = () => {
    void navigator.clipboard?.writeText(`${window.location.origin}${itemUrl(item.key)}`);
    toast.show({ type: 'success', message: t('item.linkCopied') });
  };

  const crumbs = [
    { label: t('spaceSettings.crumbSpaces'), to: '/spaces' },
    { label: item.spaceName, to: `/spaces/${item.spaceKey}` },
    ...(item.parent ? [{ label: item.parent.key, to: itemUrl(item.parent.key) }] : []),
    { label: item.key },
  ];
  const isLevel0 = item.workType.level === 0;
  const isEpic = item.workType.level === 1;

  return (
    <div className={form === 'page' ? styles.page : styles.panelBody}>
      {form === 'page' && history.state?.usr?.movedFrom && !movedDismissed && (
        <MessageBanner type="information" action={<Button size="compact" variant="subtle" onClick={() => setMovedDismissed(true)}>{t('item.dismiss')}</Button>}>
          {t('item.movedBanner', { oldKey: history.state.usr.movedFrom as string, newKey: item.key })}
        </MessageBanner>
      )}
      {item.archived && (
        <MessageBanner type="warning" action={item.permissions.delete ? <RestoreButton item={item} /> : undefined}>{t('item.archivedBanner')}</MessageBanner>
      )}
      <div className={styles.header}>
        <Breadcrumbs items={crumbs} />
        <div className={styles.headerActions}>
          <Tooltip content={t('item.watchers')}>
            <Button variant="subtle" size="compact" aria-pressed={item.watching} icon={<Eye size={16} aria-hidden="true" />} onClick={() => void watch()} aria-label={`${item.watching ? t('item.stopWatching') : t('item.watch')}, ${t('item.watchers')} ${item.watcherCount}`}>{item.watcherCount}</Button>
          </Tooltip>
          <Button variant="icon" size="compact" label={t('item.share')} icon={<Share2 size={16} aria-hidden="true" />} onClick={copyLink} />
          <ItemMenu item={item} onCopyLink={copyLink} />
          {form === 'panel' && <Button variant="icon" size="compact" label={t('item.openFull')} icon={<Maximize2 size={16} aria-hidden="true" />} onClick={onOpenFull} />}
          {form === 'panel' && <Button variant="icon" size="compact" label={t('item.close')} icon={<X size={16} aria-hidden="true" />} onClick={onClose} />}
        </div>
      </div>
      <h1 tabIndex={-1} className={styles.titleRow}>
        <InlineEdit
          label={t('item.summary')} value={item.summary} readOnly={!edit}
          validate={(v) => (!v.trim() ? t('item.summaryRequired') : v.length > 255 ? t('item.summaryLength') : undefined)}
          onSave={(v) => update({ summary: v.trim() })}
        />
      </h1>
      {edit && (
        <div className={styles.actionRow}>
          {item.workType.level >= 0 && !isEpic && item.workType.level !== -1 && item.permissions.create && (
            <Button size="compact" icon={<ListPlus size={16} aria-hidden="true" />} onClick={() => create.open({ spaceKey: item.spaceKey, parentKey: item.key, workTypeId: meta.workTypes.find((w) => w.level === -1)?.id })}>{t('item.addChild')}</Button>
          )}
          {isEpic && item.permissions.create && (
            <Button size="compact" icon={<ListPlus size={16} aria-hidden="true" />} onClick={() => create.open({ spaceKey: item.spaceKey, parentKey: item.key })}>{t('item.addChild')}</Button>
          )}
        </div>
      )}
      <div className={styles.columns}>
        <div className={styles.left}>
          <Description item={item} edit={edit} />
          {item.workType.level !== -1 && (isLevel0 || isEpic) && <ChildItems item={item} />}
        </div>
        <div className={styles.right}>
          <StatusButton item={item} />
          {item.flagged && <span className={styles.small}><Flag size={14} aria-hidden="true" /> {t('item.flagged')}</span>}
          <Details item={item} edit={edit} />
          <div className={styles.small}>
            <div>{t('item.created', { time: formatRelativeTime(item.createdAt) })}</div>
            <div>{t('item.updated', { time: formatRelativeTime(item.updatedAt) })}</div>
            {item.resolvedAt && <div>{t('item.resolved', { time: formatRelativeTime(item.resolvedAt) })}</div>}
            {item.permissions.administer && <Link to={`/spaces/${item.spaceKey}/settings/fields`}>{t('item.configure')}</Link>}
          </div>
        </div>
      </div>
    </div>
  );
}

function RestoreButton({ item }: { item: WorkItem }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  return (
    <Button size="compact" onClick={() => {
      unwrap(api.POST('/api/v1/work-items/{key}/restore', { params: { path: { key: item.key } } }))
        .then((restored) => { queryClient.setQueryData(itemKey(item.key), restored); toast.show({ type: 'success', message: t('item.restored', { key: item.key }) }); })
        .catch(() => toast.show({ type: 'error', message: t('item.actionFailed') }));
    }}>{t('item.restore')}</Button>
  );
}

function Description({ item, edit }: { item: WorkItem; edit: boolean }) {
  const update = useUpdate(item);
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  if (!edit && !item.description) return null;
  return (
    <section className={styles.section} aria-labelledby="item-desc">
      <h2 id="item-desc" className={styles.sectionTitle}>{t('item.description')}</h2>
      <RichTextEditor
        key={item.updatedAt} label={t('item.description')} html={item.description} readOnly={!edit} saving={saving}
        collapsedPlaceholder={edit && !item.description ? t('item.descriptionPlaceholder') : undefined}
        onSave={(_json, html) => {
          setSaving(true);
          update({ description: html }).then(() => toast.show({ type: 'success', message: t('item.descriptionSave') })).catch(() => {}).finally(() => setSaving(false));
        }}
      />
    </section>
  );
}

function ChildItems({ item }: { item: WorkItem }) {
  const meta = useSpaceMeta(item.spaceKey);
  const children = useQuery({
    queryKey: ['children', item.key],
    queryFn: () => unwrap(api.GET('/api/v1/work-items/{key}/children', { params: { path: { key: item.key }, query: { limit: 100 } } })),
    retry: false,
  });
  const rows = children.data?.items ?? [];
  const isEpic = item.workType.level === 1;
  const defaultType = meta.workTypes.find((w) => (isEpic ? w.name === 'Story' : w.level === -1)) ?? meta.workTypes.find((w) => (isEpic ? w.level === 0 : w.level === -1));
  if (!children.isPending && rows.length === 0 && !item.permissions.create) return null;
  const columns: TableColumn<ApiSchemas['ChildItemDto']>[] = [
    {
      id: 'key', header: t('item.colKey'), width: '120px',
      render: (c) => <span className={styles.keyCell}><WorkTypeTile icon={c.workType.icon as never} color={c.workType.color as never} label={c.workType.name} /><Link to={itemUrl(c.key)} className={styles.link}>{c.key}</Link></span>,
    },
    { id: 'summary', header: t('item.colSummary'), render: (c) => <Link to={itemUrl(c.key)} className={styles.link}>{c.summary}</Link> },
    { id: 'priority', header: t('item.colPriority'), width: '80px', render: (c) => (c.priority ? <PriorityGlyph icon={c.priority.icon as never} label={c.priority.name} /> : t('item.none')) },
    { id: 'assignee', header: t('item.colAssignee'), width: '80px', render: (c) => <Avatar user={c.assignee ? toAvatarUser(c.assignee) : null} size="small" /> },
    { id: 'status', header: t('item.colStatus'), width: '140px', render: (c) => <Lozenge category={LOZENGE[c.status.category]}>{c.status.name}</Lozenge> },
  ];
  return (
    <section className={styles.section} aria-labelledby="item-children">
      <h2 id="item-children" className={styles.sectionTitle}>{t(isEpic ? 'item.childItems' : 'item.subtasks')}</h2>
      {children.data && children.data.progress.total > 0 && <ChildProgress done={children.data.progress.done} total={children.data.progress.total} />}
      {(rows.length > 0 || children.isPending) && (
        <Table aria-label={t('item.childTable')} columns={columns} rows={rows} getRowId={(c) => String(c.id)} getRowLabel={(c) => c.key} loading={children.isPending} skeletonRows={2} error={children.isError} onRetry={() => void children.refetch()} />
      )}
      {item.permissions.create && !item.archived && <InlineCreate spaceKey={item.spaceKey} parentKey={item.key} workTypeId={defaultType?.id} />}
    </section>
  );
}

function StatusButton({ item }: { item: WorkItem }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const transitions = useQuery({
    queryKey: ['item', item.key.toUpperCase(), 'transitions', item.status.id],
    enabled: item.permissions.transition && !item.archived,
    queryFn: () => unwrap(api.GET('/api/v1/work-items/{key}/transitions', { params: { path: { key: item.key } } })),
    retry: false,
  });
  const [pending, setPending] = useState<ApiSchemas['AvailableTransitionDto'] | null>(null);
  const [busy, setBusy] = useState(false);
  const list = transitions.data?.items ?? [];

  const run = async (tr: ApiSchemas['AvailableTransitionDto'], comment?: string) => {
    setBusy(true);
    try {
      const result = await unwrap(api.POST('/api/v1/work-items/{key}/transitions', { params: { path: { key: item.key } }, body: { transitionId: tr.transitionId, comment } }));
      void result;
      await queryClient.invalidateQueries({ queryKey: ['item', item.key.toUpperCase()] });
      void queryClient.invalidateQueries({ queryKey: ['children'] });
    } catch (e) {
      if (e instanceof ApiError && (e.code === 'TRANSITION_NOT_ALLOWED' || e.code === 'TRANSITION_CONDITION_FAILED')) {
        toast.show({ type: 'error', message: t('item.moveNotAllowed') });
        void transitions.refetch();
      } else toast.show({ type: 'error', message: t('item.moveFailed', { key: item.key }) });
      throw e;
    } finally {
      setBusy(false);
    }
  };
  const choose = (tr: ApiSchemas['AvailableTransitionDto']) => {
    if (tr.requiresComment || tr.missingFields.length) setPending(tr);
    else void run(tr).catch(() => {});
  };

  const lozenge = <Lozenge category={LOZENGE[item.status.category]}>{item.status.name}</Lozenge>;
  if (!item.permissions.transition || item.archived || list.length === 0) return lozenge;
  const entries: MenuEntry[] = list.map((tr) => ({ id: String(tr.transitionId), label: `${tr.name} → ${tr.toStatusName}`, onSelect: () => choose(tr) }));
  return (
    <>
      <DropdownMenu
        items={entries}
        trigger={
          <button type="button" className={`${styles.statusButton} ${CATEGORY_CLASS[item.status.category]}`} aria-label={t('item.statusMenu', { status: item.status.name })} aria-busy={busy || undefined} disabled={busy}>
            {item.status.name}<ChevronDown size={16} aria-hidden="true" />
          </button>
        }
      />
      {pending && <TransitionDialog item={item} transition={pending} onClose={() => setPending(null)} onRun={run} />}
    </>
  );
}

/** Collects what a transition's validators require (WF-04), then moves the item. */
export function TransitionDialog({ item, transition, onClose, onRun }: {
  item: WorkItem; transition: ApiSchemas['AvailableTransitionDto']; onClose: () => void; onRun: (tr: ApiSchemas['AvailableTransitionDto'], comment?: string) => Promise<void>;
}) {
  const update = useUpdate(item);
  const meta = useSpaceMeta(item.spaceKey);
  const [comment, setComment] = useState('');
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const missing = transition.missingFields;
  const set = (k: string, v: unknown) => { setValues((x) => ({ ...x, [k]: v })); setErrors((e) => ({ ...e, [k]: '' })); };
  const empty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

  const submit = async () => {
    const found: Record<string, string> = {};
    for (const f of missing) if (empty(values[f])) found[f] = t('item.transitionRequired');
    if (transition.requiresComment && !comment.trim()) found.comment = t('item.transitionRequired');
    setErrors(found);
    if (Object.keys(found).length) return;
    setSubmitting(true);
    try {
      const patch: Patch = {};
      if (!empty(values.description)) patch.description = `<p>${String(values.description)}</p>`;
      if (!empty(values.assignee)) patch.assigneeId = (values.assignee as { id: number }).id;
      if (!empty(values.priority)) patch.priorityId = values.priority as number;
      if (!empty(values.due_date)) patch.dueDate = values.due_date as string;
      if (!empty(values.start_date)) patch.startDate = values.start_date as string;
      if (!empty(values.story_points)) patch.storyPoints = Number(values.story_points);
      if (!empty(values.original_estimate)) patch.originalEstimate = String(values.original_estimate);
      if (!empty(values.labels)) patch.labels = values.labels as string[];
      if (!empty(values.components)) patch.componentIds = values.components as number[];
      if (!empty(values.fix_versions)) patch.fixVersionIds = values.fix_versions as number[];
      if (!empty(values.affects_versions)) patch.affectsVersionIds = values.affects_versions as number[];
      if (Object.keys(patch).length) await update(patch);
      await onRun(transition, comment.trim() || undefined);
      onClose();
    } catch {
      setSubmitting(false);
    }
  };
  const field = (f: (typeof missing)[number]): ReactNode => {
    const err = errors[f] || undefined;
    switch (f) {
      case 'description': return <TextArea key={f} label={t('item.description')} required value={String(values[f] ?? '')} onValueChange={(v) => set(f, v)} error={err} />;
      case 'assignee': return <PersonField key={f} label={t('item.assignee')} spaceKey={item.spaceKey} value={(values[f] as never) ?? null} onChange={(u) => set(f, u)} />;
      case 'priority': return <PrioritySelect key={f} priorities={meta.priorities} value={(values[f] as number) ?? null} onChange={(v) => set(f, v)} />;
      case 'due_date': return <DatePicker key={f} label={t('item.dueDate')} required value={(values[f] as string) ?? null} onChange={(v) => set(f, v)} error={err} />;
      case 'start_date': return <DatePicker key={f} label={t('item.startDate')} required value={(values[f] as string) ?? null} onChange={(v) => set(f, v)} error={err} />;
      case 'story_points': return <TextField key={f} label={t('item.storyPoints')} required value={String(values[f] ?? '')} onValueChange={(v) => set(f, v)} error={err} />;
      case 'original_estimate': return <DurationField key={f} label={t('item.originalEstimate')} required value={String(values[f] ?? '')} onValueChange={(v) => set(f, v)} error={err} />;
      case 'labels': return <LabelsField key={f} value={(values[f] as string[]) ?? []} onChange={(v) => set(f, v)} />;
      case 'components': return <RefMultiSelect key={f} label={t('item.components')} items={meta.components} value={meta.components.filter((c) => ((values[f] as number[]) ?? []).includes(c.id))} onChange={(v) => set(f, v)} />;
      case 'fix_versions': return <RefMultiSelect key={f} label={t('item.fixVersions')} items={meta.versions} value={meta.versions.filter((c) => ((values[f] as number[]) ?? []).includes(c.id))} onChange={(v) => set(f, v)} />;
      default: return <RefMultiSelect key={f} label={t('item.affectsVersions')} items={meta.versions} value={meta.versions.filter((c) => ((values[f] as number[]) ?? []).includes(c.id))} onChange={(v) => set(f, v)} />;
    }
  };
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} title={transition.name} size="medium" submitting={submitting} onSubmit={() => void submit()}
      footer={<><Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={submitting} onClick={() => void submit()}>{transition.name}</Button></>}
    >
      <form noValidate style={{ display: 'flex', flexDirection: 'column', gap: 16 }} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {missing.map(field)}
        {transition.requiresComment && <TextArea label={t('item.transitionComment')} required value={comment} onValueChange={(v) => { setComment(v); setErrors((e) => ({ ...e, comment: '' })); }} error={errors.comment || undefined} />}
      </form>
    </Modal>
  );
}

function Details({ item, edit }: { item: WorkItem; edit: boolean }) {
  const update = useUpdate(item);
  const me = useMe().data;
  const meta = useSpaceMeta(item.spaceKey);
  const [parent, setParent] = useState(item.parent?.key ?? '');
  const [parentError, setParentError] = useState<string>();
  const [estimate, setEstimate] = useState(item.originalEstimateMinutes ? formatDuration(item.originalEstimateMinutes) : '');
  const canAssign = item.permissions.assign && !item.archived;
  const isFinal = item.status.isFinal;
  const overdue = item.dueDate && !isFinal && item.dueDate <= todayDateOnly(new Date(), me?.timeZone);
  const row = (label: string, control: ReactNode) => (<div className={styles.detailRow}><div className={styles.detailLabel}>{label}</div><div>{control}</div></div>);
  const meUser = me ? { id: String(me.id), name: me.displayName, avatarUrl: me.avatarUrl, initials: me.initials } : undefined;
  const text = (v: ReactNode) => v ?? t('item.none');

  return (
    <div className={styles.details}>
      <h2 className={styles.sectionTitle}>{t('item.details')}</h2>
      {row(t('item.assignee'), canAssign ? (
        <>
          <PersonField label={t('item.assignee')} hideLabel spaceKey={item.spaceKey} allowUnassigned value={item.assignee} currentUser={meUser} onChange={(u) => void update({ assigneeId: u?.id ?? null }).catch(() => {})} />
          {me && item.assignee?.id !== me.id && <button type="button" className={styles.link} style={{ background: 'none', border: 0, cursor: 'pointer', color: 'var(--color-text-link)' }} onClick={() => void update({ assigneeId: me.id }).catch(() => {})}>{t('item.assignToMe')}</button>}
        </>
      ) : text(item.assignee?.displayName ?? t('item.unassigned')))}
      {row(t('item.reporter'), edit ? <PersonField label={t('item.reporter')} hideLabel spaceKey={item.spaceKey} value={item.reporter} onChange={(u) => u && void update({ reporterId: u.id }).catch(() => {})} /> : text(item.reporter?.displayName))}
      {row(t('item.priority'), edit ? <PrioritySelect label={t('item.priority')} hideLabel priorities={meta.priorities} value={item.priority?.id ?? null} onChange={(id) => void update({ priorityId: id }).catch(() => {})} /> : text(item.priority?.name))}
      {!isEpic(item) && row(t('item.parent'), edit ? (
        <TextField
          hideLabel label={t('item.parent')} value={parent} error={parentError} helper={undefined} placeholder={t('item.add')}
          onValueChange={(v) => { setParent(v.toUpperCase()); setParentError(undefined); }}
          onBlur={() => {
            if (parent === (item.parent?.key ?? '')) return;
            if (!parent && item.workType.level === -1) { setParent(item.parent?.key ?? ''); return; }
            update({ parentKey: parent || null }).catch((e) => { setParentError(e instanceof ApiError && e.fieldError('parentKey') ? t('item.parentNotFound') : t('item.saveFailed')); });
          }}
        />
      ) : text(item.parent ? <Link to={itemUrl(item.parent.key)}>{item.parent.key}</Link> : null))}
      {row(t('item.labels'), edit ? <LabelsField label={t('item.labels')} hideLabel value={item.labels} onChange={(labels) => void update({ labels }).catch(() => {})} /> : text(item.labels.join(', ') || null))}
      {row(t('item.components'), edit ? <RefMultiSelect label={t('item.components')} hideLabel items={meta.components} value={item.components} onChange={(ids) => void update({ componentIds: ids }).catch(() => {})} /> : text(item.components.map((c) => c.name).join(', ') || null))}
      {row(t('item.fixVersions'), edit ? <RefMultiSelect label={t('item.fixVersions')} hideLabel items={meta.versions} value={item.fixVersions} onChange={(ids) => void update({ fixVersionIds: ids }).catch(() => {})} /> : text(item.fixVersions.map((c) => c.name).join(', ') || null))}
      {row(t('item.dueDate'), edit ? (
        <>
          <DatePicker label={t('item.dueDate')} hideLabel value={item.dueDate} onChange={(v) => void update({ dueDate: v }).catch(() => {})} />
          {overdue && <span className={styles.overdue}>{t('item.overdue')}</span>}
        </>
      ) : <span className={overdue ? styles.overdue : undefined}>{item.dueDate ? formatDate(item.dueDate, { withYear: true }) : t('item.none')}</span>)}
      {row(t('item.resolution'), item.resolution?.name ?? t('item.none'))}
      {row(t('item.originalEstimate'), edit ? (
        <DurationField hideLabel label={t('item.originalEstimate')} value={estimate} onValueChange={setEstimate} onBlur={() => {
          const was = item.originalEstimateMinutes ? formatDuration(item.originalEstimateMinutes) : '';
          if (estimate !== was) update({ originalEstimate: estimate.trim() || null }).catch(() => {});
        }} />
      ) : text(item.originalEstimateMinutes ? formatDuration(item.originalEstimateMinutes) : null))}
      <details>
        <summary>{t('item.moreFields')}</summary>
        {row(t('item.affectsVersions'), edit ? <RefMultiSelect label={t('item.affectsVersions')} hideLabel items={meta.versions} value={item.affectsVersions} onChange={(ids) => void update({ affectsVersionIds: ids }).catch(() => {})} /> : text(item.affectsVersions.map((c) => c.name).join(', ') || null))}
        {row(t('item.startDate'), edit ? <DatePicker label={t('item.startDate')} hideLabel value={item.startDate} onChange={(v) => void update({ startDate: v }).catch(() => {})} /> : text(item.startDate ? formatDate(item.startDate, { withYear: true }) : null))}
        {row(t('item.flagged'), <Toggle checked={item.flagged} disabled={!edit} aria-label={t('item.flagged')} onCheckedChange={(v) => void update({ flagged: v }).catch(() => {})} />)}
      </details>
    </div>
  );
}
const isEpic = (item: WorkItem) => item.workType.level === 1;

function ItemMenu({ item, onCopyLink }: { item: WorkItem; onCopyLink: () => void }) {
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const update = useUpdate(item);
  const [dialog, setDialog] = useState<'clone' | 'archive' | 'delete' | null>(null);
  const [open, setOpen] = useState(false);
  useShortcut('.', (e) => { e.preventDefault(); setOpen(true); });
  const entries: MenuEntry[] = [
    ...(item.permissions.edit && !item.archived ? [{ id: 'flag', label: t(item.flagged ? 'item.unflag' : 'item.flag'), icon: <Flag size={16} aria-hidden="true" />, onSelect: () => void update({ flagged: !item.flagged }).catch(() => {}) }] : []),
    ...(item.permissions.create && !item.archived ? [{ id: 'clone', label: t('item.clone'), icon: <Copy size={16} aria-hidden="true" />, onSelect: () => setDialog('clone') }] : []),
    ...(item.permissions.delete && !item.archived ? [{ id: 'archive', label: t('item.archive'), icon: <Archive size={16} aria-hidden="true" />, onSelect: () => setDialog('archive') }] : []),
    ...(item.permissions.delete ? [{ id: 'delete', label: t('item.delete'), icon: <Trash2 size={16} aria-hidden="true" />, destructive: true, onSelect: () => setDialog('delete') }] : []),
    { id: 'divider', type: 'divider' as const },
    { id: 'copy', label: t('item.copyLink'), icon: <LinkIcon size={16} aria-hidden="true" />, onSelect: onCopyLink },
    { id: 'print', label: t('item.print'), icon: <Printer size={16} aria-hidden="true" />, onSelect: () => window.print() },
  ];
  return (
    <>
      <DropdownMenu open={open} onOpenChange={setOpen} align="end" items={entries} trigger={<Button variant="icon" size="compact" label={t('item.menu')} icon={<MoreHorizontal size={16} aria-hidden="true" />} />} />
      {dialog === 'clone' && <CloneDialog item={item} onClose={() => setDialog(null)} />}
      {dialog === 'archive' && (
        <ConfirmDialog open onOpenChange={(o) => { if (!o) setDialog(null); }} title={t('item.archiveTitle', { key: item.key })} confirmLabel={t('item.archive')}
          onConfirm={() => {
            unwrap(api.POST('/api/v1/work-items/{key}/archive', { params: { path: { key: item.key } } }))
              .then((archived) => { queryClient.setQueryData(itemKey(item.key), archived); toast.show({ type: 'success', message: t('item.archived', { key: item.key }) }); })
              .catch(() => toast.show({ type: 'error', message: t('item.actionFailed') })).finally(() => setDialog(null));
          }}>{t('item.archiveBody')}</ConfirmDialog>
      )}
      {dialog === 'delete' && <DeleteDialog item={item} onClose={() => setDialog(null)} onDeleted={() => navigate(`/spaces/${item.spaceKey}`, { replace: true })} />}
    </>
  );
}

function DeleteDialog({ item, onClose, onDeleted }: { item: WorkItem; onClose: () => void; onDeleted: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const impact = useQuery({ queryKey: ['item', item.key, 'delete-impact'], queryFn: () => unwrap(api.GET('/api/v1/work-items/{key}/delete-impact', { params: { path: { key: item.key } } })), retry: false });
  const [busy, setBusy] = useState(false);
  return (
    <ConfirmDialog
      open onOpenChange={(o) => { if (!o) onClose(); }} title={t('workItem.deleteTitle', { key: item.key })} confirmLabel={t('item.delete')} destructive submitting={busy}
      onConfirm={() => {
        setBusy(true);
        unwrap(api.DELETE('/api/v1/work-items/{key}', { params: { path: { key: item.key } } }))
          .then(() => { void queryClient.invalidateQueries({ queryKey: ['children'] }); toast.show({ type: 'success', message: t('item.deleted', { key: item.key }) }); onClose(); onDeleted(); })
          .catch(() => { setBusy(false); toast.show({ type: 'error', message: t('item.actionFailed') }); });
      }}
    >
      {impact.data && impact.data.subtasks > 0 ? t('item.deleteBody', { count: impact.data.subtasks }) : t('item.deleteBodyNone')}
    </ConfirmDialog>
  );
}

function CloneDialog({ item, onClose }: { item: WorkItem; onClose: () => void }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [summary, setSummary] = useState(`CLONE - ${item.summary}`);
  const [subtasks, setSubtasks] = useState(false);
  const [links, setLinks] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    try {
      const clone = await unwrap(api.POST('/api/v1/work-items/{key}/clone', { params: { path: { key: item.key } }, body: { summary, includeSubtasks: subtasks, includeLinks: links } }));
      toast.show({ type: 'success', message: <Link to={itemUrl(clone.key)}>{t('item.cloned', { key: clone.key })}</Link> });
      onClose();
      navigate(itemUrl(clone.key));
    } catch {
      setBusy(false);
      setFailure(t('item.actionFailed'));
    }
  };
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} size="small" title={t('item.cloneTitle', { key: item.key })} submitting={busy} error={failure} onSubmit={() => void run()}
      footer={<><Button variant="subtle" disabled={busy} onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={busy} disabled={!summary.trim()} onClick={() => void run()}>{t('item.clone')}</Button></>}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <TextField label={t('item.cloneSummary')} value={summary} onValueChange={setSummary} maxLength={255} />
        <Checkbox label={t('item.includeSubtasks')} checked={subtasks} onCheckedChange={(v) => setSubtasks(v === true)} />
        <Checkbox label={t('item.includeLinks')} checked={links} onCheckedChange={(v) => setLinks(v === true)} />
      </div>
    </Modal>
  );
}
