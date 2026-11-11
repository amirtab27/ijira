import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError, unwrap, type ApiSchemas } from '../../api/client';
import { useMe, usePageTitle } from '../../app/session';
import { Button, ConfirmDialog, DropdownMenu, Modal, Table, Tag, TextField, Tooltip, useToast, type TableColumn } from '../../components';
import { t } from '../../i18n';
import { PageState } from '../../shell/PageState';
import styles from './workflows.module.css';

type Summary = ApiSchemas['WorkflowSummaryDto'];

/** /settings/workflows (WF-03): site admins only. */
export function WorkflowList() {
  usePageTitle(t('workflows.page'));
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const meUser = useMe().data;
  const isAdmin = meUser?.siteRole === 'admin';
  const [dialog, setDialog] = useState<{ kind: 'create' } | { kind: 'copy' | 'delete'; workflow: Summary } | null>(null);
  const query = useInfiniteQuery({
    queryKey: ['workflows', 'list'],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => unwrap(api.GET('/api/v1/workflows', { params: { query: { cursor: pageParam, limit: 100 } } })),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: false,
  });
  if (meUser && meUser.siteRole !== 'admin') return <PageState kind="denied" site />;
  if (query.error instanceof ApiError && query.error.status === 403) return <PageState kind="denied" site />;
  const rows = query.data?.pages.flatMap((p) => p.items) ?? [];
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['workflows'] });

  const columns: TableColumn<Summary>[] = [
    {
      id: 'name', header: t('workflows.colName'),
      render: (w) => (
        <span className={styles.row}>
          {w.isTemplate && <Lock size={16} aria-label={t('workflows.locked')} role="img" />}
          <Link to={`/settings/workflows/${w.id}`}>{w.name}</Link>
        </span>
      ),
    },
    { id: 'statuses', header: t('workflows.colStatuses'), width: '100px', render: (w) => w.statusCount },
    {
      id: 'usedBy', header: t('workflows.colUsedBy'), width: '200px',
      render: (w) => <Tooltip content={t('workflows.usedBy', { spaces: w.spaceCount, types: w.workTypeCount })}><span>{t('workflows.usedBy', { spaces: w.spaceCount, types: w.workTypeCount })}</span></Tooltip>,
    },
    { id: 'state', header: t('workflows.colState'), width: '140px', render: (w) => <Tag>{t(w.hasDraft ? 'workflows.draftChanges' : 'workflows.published')}</Tag> },
    {
      id: 'actions', header: t('workflows.colActions'), width: '48px',
      render: (w) => (
        <DropdownMenu
          align="end"
          items={[
            { id: 'open', label: t('workflows.open'), onSelect: () => navigate(`/settings/workflows/${w.id}`) },
            ...(isAdmin ? [
              { id: 'copy', label: t('workflows.copy'), onSelect: () => setDialog({ kind: 'copy', workflow: w }) },
              { id: 'delete', label: t('workflows.delete'), destructive: true, disabled: w.isTemplate || w.workTypeCount > 0, onSelect: () => setDialog({ kind: 'delete', workflow: w }) },
            ] : [])]}
          trigger={<Button variant="icon" size="compact" label={t('workflows.menuLabel', { name: w.name })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />}
        />
      ),
    },
  ];
  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 tabIndex={-1} className={styles.title}>{t('workflows.title')}</h1>
        {isAdmin && <Button variant="primary" onClick={() => setDialog({ kind: 'create' })}>{t('workflows.create')}</Button>}
      </div>
      <div className={styles.table}>
        <Table
          aria-label={t('workflows.tableLabel')} columns={columns} rows={rows} getRowId={(w) => String(w.id)} getRowLabel={(w) => w.name}
          loading={query.isPending} skeletonRows={4} error={query.isError} errorMessage={t('workflows.loadFailed')} onRetry={() => void query.refetch()}
        />
      </div>
      {query.hasNextPage && <Button className={styles.loadMore} loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>{t('workflows.loadMore')}</Button>}
      {dialog && (dialog.kind === 'delete'
        ? <DeleteWorkflow workflow={dialog.workflow} onClose={() => setDialog(null)} onDone={refresh} />
        : <NameDialog source={dialog.kind === 'copy' ? dialog.workflow : null} onClose={() => setDialog(null)} onDone={(w) => { refresh(); toast.show({ type: 'success', message: t('workflows.created', { name: w.name }) }); navigate(`/settings/workflows/${w.id}`); }} />)}
    </div>
  );
}

function NameDialog({ source, onClose, onDone }: { source: Summary | null; onClose: () => void; onDone: (w: ApiSchemas['WorkflowDto']) => void }) {
  const [name, setName] = useState(source ? t('workflows.copyName', { name: source.name }) : '');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string>();
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submit = async () => {
    setFailure(null);
    if (!name.trim()) { setError(t('workflows.nameRequired')); return; }
    setSubmitting(true);
    try {
      const created = source
        ? await unwrap(api.POST('/api/v1/workflows/{id}/copy', { params: { path: { id: source.id } }, body: { name: name.trim() } }))
        : await unwrap(api.POST('/api/v1/workflows', { body: { name: name.trim(), description: description.trim() || null } }));
      onDone(created);
      onClose();
    } catch (e) {
      setSubmitting(false);
      if (e instanceof ApiError && e.code === 'NAME_TAKEN') setError(t('workflows.nameTaken'));
      else setFailure(t('workflows.saveFailed'));
    }
  };
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} size="small" title={t(source ? 'workflows.copyTitle' : 'workflows.createTitle')} submitting={submitting} error={failure} onSubmit={() => void submit()}
      footer={<><Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={submitting} onClick={() => void submit()}>{t(source ? 'workflows.copy' : 'common.create')}</Button></>}
    >
      <form className={styles.form} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <TextField label={t('workflows.name')} required value={name} onValueChange={(v) => { setName(v); setError(undefined); }} error={error} maxLength={80} autoFocus />
        {!source && <TextField label={t('workflows.description')} value={description} onValueChange={setDescription} />}
      </form>
    </Modal>
  );
}

function DeleteWorkflow({ workflow, onClose, onDone }: { workflow: Summary; onClose: () => void; onDone: () => void }) {
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const run = async () => {
    setSubmitting(true);
    try {
      await unwrap(api.DELETE('/api/v1/workflows/{id}', { params: { path: { id: workflow.id } } }));
      onDone();
      onClose();
    } catch (e) {
      setSubmitting(false);
      setFailure(e instanceof ApiError && e.code === 'WORKFLOW_IN_USE' ? t('workflows.deleteInUse', { name: workflow.name }) : t('workflows.deleteFailed'));
    }
  };
  return (
    <ConfirmDialog open onOpenChange={(o) => { if (!o) onClose(); }} title={t('workflows.deleteTitle', { name: workflow.name })} confirmLabel={t('workflows.delete')} destructive submitting={submitting} error={failure} onConfirm={() => void run()}>
      {t('workflows.deleteBody')}
    </ConfirmDialog>
  );
}
