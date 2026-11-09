import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleDot, MoreHorizontal } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, ApiError, unwrap, type ApiSchemas } from '../../api/client';
import { useMe, usePageTitle } from '../../app/session';
import {
  Button, Checkbox, DropdownMenu, EmptyState, MessageBanner, Modal, RadioGroup, Select, Spinner, Table, TextField, Toggle, Tooltip, useToast, type TableColumn,
} from '../../components';
import { t } from '../../i18n';
import { useDebounced } from '../../lib/useDebounced';
import { PageState } from '../../shell/PageState';
import { CATEGORIES, categoryText, StatusLozenge, type StatusCategory } from './shared';
import styles from './workflows.module.css';

type Row = ApiSchemas['StatusAdminRowDto'];
const PAGE_SIZE = 100;

/** /settings/statuses (WF-01, WF-02): site statuses. Site admins only. */
export function StatusAdmin() {
  usePageTitle(t('statusAdmin.page'));
  const toast = useToast();
  const me = useMe().data;
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const urlSearch = params.get('q') ?? '';
  const category = CATEGORIES.find((c) => c === params.get('category')) ?? null;
  const [text, setText] = useState(urlSearch);
  const search = useDebounced(text, 300).trim();
  const [editing, setEditing] = useState<Row | 'new' | null>(null);
  const [flagging, setFlagging] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);

  const setParam = (changes: Record<string, string | null>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) { if (v) p.set(k, v); else p.delete(k); }
    setParams(p, { replace: true });
  };
  useEffect(() => {
    if (search !== urlSearch) setParam({ q: search || null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const query = useInfiniteQuery({
    queryKey: ['statuses', { q: urlSearch, category }],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => unwrap(api.GET('/api/v1/statuses', { params: { query: { cursor: pageParam, limit: PAGE_SIZE, search: urlSearch || undefined, category: category ?? undefined } } })),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: false,
  });
  if ((me && me.siteRole !== 'admin') || (query.error instanceof ApiError && query.error.status === 403)) return <PageState kind="denied" site />;
  const rows = query.data?.pages.flatMap((p) => p.items) ?? [];
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['statuses'] });
  const categoryOptions = CATEGORIES.map((c) => ({ value: c, label: categoryText(c) }));
  const filtered = Boolean(urlSearch || category);

  const columns: TableColumn<Row>[] = [
    { id: 'name', header: t('statusAdmin.colName'), render: (r) => <StatusLozenge name={r.name} category={r.category} /> },
    { id: 'category', header: t('statusAdmin.colCategory'), width: '140px', render: (r) => categoryText(r.category) },
    {
      id: 'final', header: t('statusAdmin.colFinal'), width: '100px',
      render: (r) => (r.category === 'done'
        ? <Toggle checked={r.isFinal} aria-label={t('statusAdmin.finalFor', { name: r.name })} onCheckedChange={() => setFlagging(r)} />
        : t('statusAdmin.none')),
    },
    {
      id: 'workflows', header: t('statusAdmin.colWorkflows'), width: '120px', className: styles.hideNarrow,
      render: (r) => <Tooltip content={r.usage.workflowNames.join(', ') || t('statusAdmin.none')}><span>{r.usage.workflowCount}</span></Tooltip>,
    },
    { id: 'items', header: t('statusAdmin.colItems'), width: '120px', render: (r) => r.usage.itemCount },
    {
      id: 'actions', header: t('statusAdmin.colActions'), width: '48px',
      render: (r) => (
        <DropdownMenu
          align="end"
          items={[
            { id: 'edit', label: t('statusAdmin.edit'), onSelect: () => setEditing(r) },
            { id: 'delete', label: t('statusAdmin.delete'), destructive: true, onSelect: () => setDeleting(r) },
          ]}
          trigger={<Button variant="icon" size="compact" label={t('statusAdmin.menuLabel', { name: r.name })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />}
        />
      ),
    },
  ];
  const clear = () => { setText(''); setParams(new URLSearchParams(), { replace: true }); };

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 tabIndex={-1} className={styles.title}>{t('statusAdmin.title')}</h1>
        <Button variant="primary" onClick={() => setEditing('new')}>{t('statusAdmin.create')}</Button>
      </div>
      <p className={styles.sentence}>{t('statusAdmin.intro')}</p>
      <div className={styles.toolbar}>
        <TextField variant="search" hideLabel label={t('statusAdmin.search')} placeholder={t('statusAdmin.search')} className={styles.search} value={text} onValueChange={setText} />
        <Select
          hideLabel label={t('statusAdmin.categoryFilter')} placeholder={t('statusAdmin.allCategories')} className={styles.filter} clearable
          options={categoryOptions} value={categoryOptions.find((o) => o.value === category) ?? null} onChange={(o) => setParam({ category: o?.value ?? null })}
        />
      </div>
      <div className={styles.table}>
        <Table
          aria-label={t('statusAdmin.tableLabel')} columns={columns} rows={rows} getRowId={(r) => String(r.id)} getRowLabel={(r) => r.name}
          loading={query.isPending} skeletonRows={8} error={query.isError} errorMessage={t('statusAdmin.loadFailed')} onRetry={() => void query.refetch()}
          empty={filtered
            ? <EmptyState variant="compact" icon={CircleDot} title={t('statusAdmin.noMatchesTitle')} action={<Button onClick={clear}>{t('common.clearFilters')}</Button>} />
            : <EmptyState variant="compact" icon={CircleDot} title={t('statusAdmin.emptyTitle')} action={<Button variant="primary" onClick={() => setEditing('new')}>{t('statusAdmin.create')}</Button>} />}
        />
      </div>
      {query.hasNextPage && <Button className={styles.loadMore} loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>{t('statusAdmin.loadMore')}</Button>}
      {editing && <StatusDialog status={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={refresh} onFlag={(r) => { setEditing(null); setFlagging(r); }} />}
      {flagging && <FinalDialog status={flagging} onClose={() => setFlagging(null)} onDone={refresh} />}
      {deleting && <DeleteDialog status={deleting} onClose={() => setDeleting(null)} onDone={refresh} toast={toast} />}
    </div>
  );
}

/** Create or edit (status-admin.md sections 2 and 3). */
export function StatusDialog({ status, onClose, onSaved, onFlag, onCreated }: {
  status: Row | null; onClose: () => void; onSaved: () => void; onFlag?: (r: Row) => void; onCreated?: (s: ApiSchemas['StatusDto']) => void;
}) {
  const toast = useToast();
  const [name, setName] = useState(status?.name ?? '');
  const [category, setCategory] = useState<StatusCategory | ''>(status?.category ?? '');
  const [isFinal, setIsFinal] = useState(false);
  const [another, setAnother] = useState(false);
  const [errors, setErrors] = useState<{ name?: string; category?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const categoryChanged = Boolean(status && category && category !== status.category);
  const blocked = status?.isFinal && categoryChanged;

  const submit = async () => {
    setFailure(null);
    const found = { name: name.trim() ? undefined : t('statusAdmin.nameRequired'), category: category ? undefined : t('statusAdmin.categoryRequired') };
    setErrors(found);
    if (found.name || found.category || !category) return;
    if (blocked) { setFailure(t('statusAdmin.finalBlocked')); return; }
    setSubmitting(true);
    try {
      if (status) {
        await unwrap(api.PATCH('/api/v1/statuses/{id}', { params: { path: { id: status.id } }, body: { name: name.trim(), category } }));
        toast.show({ type: 'success', message: t('statusAdmin.saved', { name: name.trim() }) });
      } else {
        const created = await unwrap(api.POST('/api/v1/statuses', { body: { name: name.trim(), category, isFinal: category === 'done' && isFinal } }));
        toast.show({ type: 'success', message: t('statusAdmin.created', { name: created.name }) });
        onCreated?.(created);
      }
      onSaved();
      if (another && !status) { setName(''); setSubmitting(false); } else onClose();
    } catch (e) {
      setSubmitting(false);
      if (e instanceof ApiError && e.code === 'NAME_TAKEN') setErrors({ name: t('statusAdmin.nameTaken') });
      else if (e instanceof ApiError && e.code === 'FINAL_STATUS_CATEGORY') setFailure(t('statusAdmin.finalBlocked'));
      else setFailure(t('statusAdmin.failedGeneric'));
    }
  };
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} size="small" title={t(status ? 'statusAdmin.editTitle' : 'statusAdmin.createTitle')}
      submitting={submitting} error={failure} onSubmit={() => void submit()} dirty={name !== (status?.name ?? '') || categoryChanged}
      footerLeft={status ? undefined : <Checkbox label={t('statusAdmin.createAnother')} checked={another} onCheckedChange={(v) => setAnother(v === true)} />}
      footer={<><Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={submitting} onClick={() => void submit()}>{t(status ? 'common.save' : 'common.create')}</Button></>}
    >
      <form className={styles.form} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <TextField label={t('statusAdmin.name')} required value={name} onValueChange={(v) => { setName(v); setErrors((x) => ({ ...x, name: undefined })); }} error={errors.name} helper={status ? t('statusAdmin.renameHelp') : undefined} maxLength={60} autoFocus />
        <div>
          <div className={styles.groupLabel} id="status-category-label">{t('statusAdmin.category')} *</div>
          <RadioGroup
            aria-labelledby="status-category-label" invalid={Boolean(errors.category)} value={category}
            onValueChange={(v) => { setCategory(v as StatusCategory); setErrors((x) => ({ ...x, category: undefined })); }}
            options={CATEGORIES.map((c) => ({ value: c, label: <StatusLozenge name={categoryText(c)} category={c} /> }))}
          />
          {errors.category && <div className={styles.fieldError}>{errors.category}</div>}
        </div>
        {categoryChanged && status && status.usage.itemCount > 0 && !blocked && <MessageBanner type="warning">{t('statusAdmin.categoryChange', { count: status.usage.itemCount })}</MessageBanner>}
        {blocked && <MessageBanner type="warning">{t('statusAdmin.finalBlocked')}</MessageBanner>}
        {!status && category === 'done' && (
          <Checkbox label={t('statusAdmin.finalStatus')} checked={isFinal} onCheckedChange={(v) => setIsFinal(v === true)} />
        )}
        {!status && category === 'done' && <p className={styles.sentence}>{t('statusAdmin.finalHelp')}</p>}
        {status && status.category === 'done' && onFlag && (
          <Button variant="subtle" onClick={() => onFlag(status)}>{t(status.isFinal ? 'statusAdmin.unmarkConfirm' : 'statusAdmin.markConfirm')}</Button>
        )}
      </form>
    </Modal>
  );
}

/** Marking or unmarking final always confirms, with counts fetched as it opens (P-24). */
function FinalDialog({ status, onClose, onDone }: { status: Row; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const target = !status.isFinal;
  const usage = useQuery({
    queryKey: ['statuses', 'usage', status.id],
    queryFn: () => unwrap(api.GET('/api/v1/statuses/{id}/usage', { params: { path: { id: status.id } } })),
    retry: false,
  });
  const finals = useQuery({
    queryKey: ['statuses', 'finals'],
    enabled: !target,
    queryFn: () => unwrap(api.GET('/api/v1/statuses', { params: { query: { limit: 200 } } })),
    retry: false,
  });
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const items = usage.data?.itemCount ?? 0;
  const lastFinal = !target && finals.data ? finals.data.items.filter((s) => s.isFinal && s.id !== status.id).length === 0 : false;
  const run = async () => {
    setSubmitting(true);
    setFailure(null);
    if (items > 0) toast.show({ type: 'information', message: t('statusAdmin.updating', { count: items }) });
    try {
      await unwrap(api.PATCH('/api/v1/statuses/{id}', { params: { path: { id: status.id } }, body: { isFinal: target } }));
      onDone();
      toast.show({ type: 'success', message: t('statusAdmin.saved', { name: status.name }) });
      onClose();
    } catch {
      setSubmitting(false);
      const message = t('statusAdmin.saveFailed', { name: status.name });
      setFailure(message);
      toast.show({ type: 'error', message });
    }
  };
  const loading = usage.isPending || (!target && finals.isPending);
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} size="small" title={t(target ? 'statusAdmin.markTitle' : 'statusAdmin.unmarkTitle', { name: status.name })}
      submitting={submitting} error={failure}
      footer={<><Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button><Button variant={target ? 'primary' : 'danger'} loading={submitting} disabled={loading || usage.isError} onClick={() => void run()}>{t(target ? 'statusAdmin.markConfirm' : 'statusAdmin.unmarkConfirm')}</Button></>}
    >
      {loading ? <Spinner size={24} delayed={false} /> : (
        <div className={styles.form}>
          {target ? (
            items > 0 ? (<><p className={styles.sentence}>{t('statusAdmin.markItems', { count: items, name: status.name })}</p><p className={styles.sentence}>{t('statusAdmin.markOverdue')}</p></>)
              : <p className={styles.sentence}>{t('statusAdmin.markNone', { name: status.name })}</p>
          ) : (
            <>
              {items > 0 && <p className={styles.sentence}>{t('statusAdmin.unmarkItems', { count: items, name: status.name })}</p>}
              {lastFinal && <MessageBanner type="warning">{t('statusAdmin.unmarkLast')}</MessageBanner>}
              {(usage.data?.transitionsSettingResolution ?? 0) > 0 && <p className={styles.sentence}>{t('statusAdmin.unmarkTransitions', { count: usage.data?.transitionsSettingResolution ?? 0 })}</p>}
            </>
          )}
        </div>
      )}
    </Modal>
  );
}

function DeleteDialog({ status, onClose, onDone, toast }: { status: Row; onClose: () => void; onDone: () => void; toast: ReturnType<typeof useToast> }) {
  const used = status.usage.workflowCount > 0 || status.usage.itemCount > 0;
  const [submitting, setSubmitting] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const run = async () => {
    setSubmitting(true);
    try {
      await unwrap(api.DELETE('/api/v1/statuses/{id}', { params: { path: { id: status.id } } }));
      onDone();
      toast.show({ type: 'success', message: t('statusAdmin.deleted', { name: status.name }) });
      onClose();
    } catch {
      setSubmitting(false);
      setFailure(t('statusAdmin.deleteFailed', { name: status.name }));
    }
  };
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} size="small" title={t('statusAdmin.deleteTitle', { name: status.name })} submitting={submitting} error={failure}
      footer={used
        ? <Button variant="primary" onClick={onClose}>{t('common.close')}</Button>
        : <><Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button><Button variant="danger" loading={submitting} onClick={() => void run()}>{t('statusAdmin.deleteConfirm')}</Button></>}
    >
      {used && (
        <div className={styles.form}>
          <p className={styles.sentence}>{t('statusAdmin.deleteBlocked', { name: status.name, workflows: status.usage.workflowCount, items: status.usage.itemCount })}</p>
          {status.usage.workflowCount > 0 && <Link to="/settings/workflows">{t('statusAdmin.workflowsLink')}</Link>}
        </div>
      )}
    </Modal>
  );
}
