import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, unwrap, type ApiSchemas } from '../../api/client';
import { useMe } from '../../app/session';
import { Button, MessageBanner, Modal, RadioGroup, Select, Skeleton, useToast, UserPicker, type AvatarUser, type SelectOption } from '../../components';
import { t } from '../../i18n';
import { lookupUsers, toAvatarUser } from '../spaces/shared';
import { LabelsField } from '../workItem/fields';
import styles from './search.module.css';

type Operation = ApiSchemas['BulkOperation'];
type Selection = { keys?: string[]; query?: string; filterId?: number };
const OPS: Array<{ id: Operation; label: 'bulk.opStatus' | 'bulk.opAssignee' | 'bulk.opSprint' | 'bulk.opLabels' | 'bulk.opPriority' | 'bulk.opDelete' }> = [
  { id: 'status', label: 'bulk.opStatus' }, { id: 'assignee', label: 'bulk.opAssignee' }, { id: 'sprint', label: 'bulk.opSprint' },
  { id: 'labels', label: 'bulk.opLabels' }, { id: 'priority', label: 'bulk.opPriority' }, { id: 'delete', label: 'bulk.opDelete' },
];

/** The bulk change wizard (WI-11): operation, details, confirm with skip reasons, then a background job. */
export function BulkWizard({ count, selection, sampleKey, sampleSpaceKey, spaceKeys, onClose, onFinished }: {
  count: number; selection: Selection; sampleKey: string; sampleSpaceKey: string; spaceKeys: string[]; onClose: () => void; onFinished: () => void;
}) {
  const toast = useToast();
  const me = useMe().data;
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [op, setOp] = useState<Operation>('status');
  const [status, setStatus] = useState<SelectOption | null>(null);
  const [assignee, setAssignee] = useState<AvatarUser | null>(null);
  const [sprint, setSprint] = useState<SelectOption | null>(null);
  const [labelMode, setLabelMode] = useState<'add' | 'replace' | 'remove'>('add');
  const [labels, setLabels] = useState<string[]>([]);
  const [priority, setPriority] = useState<SelectOption | null>(null);
  const [error, setError] = useState<string>();
  const [preview, setPreview] = useState<ApiSchemas['BulkPreviewDto'] | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [jobId, setJobId] = useState<number | null>(null);
  const [closed, setClosed] = useState(false);

  // Option sources. Statuses come from the sample item's allowed transitions; the confirm step shows who is skipped.
  const transitions = useQuery({ queryKey: ['bulk', 'transitions', sampleKey], enabled: op === 'status' && step === 2, queryFn: () => unwrap(api.GET('/api/v1/work-items/{key}/transitions', { params: { path: { key: sampleKey } } })), retry: false });
  const priorities = useQuery({ queryKey: ['space', sampleSpaceKey, 'priorities'], enabled: op === 'priority' && step === 2, queryFn: () => unwrap(api.GET('/api/v1/spaces/{key}/priorities', { params: { path: { key: sampleSpaceKey } } })), retry: false });
  const sprints = useQuery({
    queryKey: ['bulk', 'sprints', spaceKeys.join()], enabled: op === 'sprint' && step === 2, retry: false,
    queryFn: async () => {
      const spaces = await unwrap(api.GET('/api/v1/spaces', { params: { query: { limit: 100 } } }));
      const boards = spaces.items.filter((s) => spaceKeys.includes(s.key)).flatMap((s) => s.boards.filter((b) => b.type === 'scrum'));
      const lists = await Promise.all(boards.flatMap((b) => (['active', 'future'] as const).map((state) => unwrap(api.GET('/api/v1/boards/{id}/sprints', { params: { path: { id: b.id }, query: { state } } })))));
      return [...new Map(lists.flatMap((l) => l.items).map((s) => [s.id, s])).values()];
    },
  });
  const loadUsers = useCallback((q: string) => lookupUsers(q).then((l) => l.map(toAvatarUser)), []);

  const body = (): ApiSchemas['BulkRequestDto'] => ({
    operation: op, ...selection,
    ...(op === 'status' ? { statusId: Number(status?.value) } : {}),
    ...(op === 'assignee' ? { assigneeId: assignee ? Number(assignee.id) : null } : {}),
    ...(op === 'sprint' ? { sprintId: sprint?.value === 'backlog' ? null : Number(sprint?.value) } : {}),
    ...(op === 'labels' ? { labelMode, labels } : {}),
    ...(op === 'priority' ? { priorityId: Number(priority?.value) } : {}),
  });
  const detailsValid = op === 'delete' || (op === 'status' && status) || (op === 'assignee') || (op === 'sprint' && sprint) || (op === 'labels' && labels.length > 0) || (op === 'priority' && priority);

  const next = async () => {
    if (step === 1) { setStep(2); return; }
    if (step === 2) {
      if (!detailsValid) { setError(t('bulk.choose')); return; }
      setError(undefined);
      setBusy(true);
      try {
        setPreview(await unwrap(api.POST('/api/v1/bulk-edit/preview', { body: body() })));
        setStep(3);
      } catch { setFailure(t('bulk.previewFailed')); } finally { setBusy(false); }
      return;
    }
    setBusy(true);
    setFailure(null);
    try {
      const job = await unwrap(api.POST('/api/v1/bulk-edit', { body: body() }));
      setJobId(job.id);
    } catch (e) {
      setFailure(e instanceof ApiError && e.code === 'BULK_BUSY' ? t('bulk.busy') : t('bulk.startFailed'));
    } finally { setBusy(false); }
  };

  // Poll the running job; a closed dialog still reports at the end with a toast.
  const job = useQuery({
    queryKey: ['bulk', 'job', jobId], enabled: jobId !== null, retry: false,
    queryFn: () => unwrap(api.GET('/api/v1/bulk-edit/jobs/{id}', { params: { path: { id: jobId as number } } })),
    refetchInterval: (q) => (q.state.data && q.state.data.status !== 'running' ? false : 800),
  });
  const finished = job.data && job.data.status !== 'running' ? job.data : null;
  useEffect(() => {
    if (!finished) return;
    onFinished();
    if (closed) {
      toast.show({ type: 'success', message: <>{t('bulk.finished', { changed: finished.changed, skipped: finished.skipped })} <Link to="/search">{t('bulk.view')}</Link></> });
      onClose();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished?.id, finished?.status]);

  const skipped = preview?.items.filter((i) => i.outcome === 'skip') ?? [];
  const changes = preview?.items.filter((i) => i.outcome === 'change') ?? [];
  const title = t('bulk.title', { count });

  if (jobId !== null) {
    const j = job.data;
    const bad = j?.results.filter((r) => r.outcome !== 'changed') ?? [];
    return (
      <Modal open onOpenChange={(o) => { if (!o) { if (finished) onClose(); else { setClosed(true); } } }} size="large" title={title}
        footer={finished ? <Button variant="primary" onClick={onClose}>{t('bulk.done')}</Button> : <Button onClick={() => { setClosed(true); }}>{t('bulk.keepRunning')}</Button>}>
        {!finished ? (
          <div className={styles.form}>
            <p role="status">{t('bulk.running', { done: j?.done ?? 0, total: j?.total ?? preview?.willChange ?? count })}</p>
            <div role="progressbar" aria-label={t('bulk.running', { done: j?.done ?? 0, total: j?.total ?? count })} aria-valuemin={0} aria-valuemax={j?.total ?? count} aria-valuenow={j?.done ?? 0} className={styles.progressTrack}>
              <div className={styles.progressFill} style={{ width: `${((j?.done ?? 0) / Math.max(1, j?.total ?? count)) * 100}%` }} />
            </div>
          </div>
        ) : (
          <div className={styles.form}>
            <p>{t('bulk.resultChanged', { count: finished.changed })}{finished.skipped > 0 && ` ${t('bulk.resultSkipped', { count: finished.skipped })}`}{finished.failed > 0 && ` ${t('bulk.resultFailed', { count: finished.failed })}`}</p>
            {finished.error && <MessageBanner type="error">{finished.error}</MessageBanner>}
            {bad.length > 0 && (
              <details><summary>{t('bulk.failures')}</summary>
                <ul>{bad.map((r) => <li key={r.key}><strong>{r.key}</strong> {r.summary} – {r.reason}</li>)}</ul>
              </details>
            )}
          </div>
        )}
      </Modal>
    );
  }

  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} size="large" title={title} submitting={busy} error={failure}
      footer={<>
        <Button variant="subtle" disabled={busy} onClick={onClose}>{t('bulk.cancel')}</Button>
        {step > 1 && <Button disabled={busy} onClick={() => { setStep((step - 1) as 1 | 2); setFailure(null); }}>{t('bulk.back')}</Button>}
        <Button variant={step === 3 && op === 'delete' ? 'danger' : 'primary'} loading={busy} disabled={step === 3 && (preview?.willChange ?? 0) === 0} onClick={() => void next()}>{t(step === 3 ? 'bulk.confirm' : 'bulk.next')}</Button>
      </>}
    >
      <ol className={styles.stepper} aria-label={t('bulk.stepper')}>
        {(['bulk.step1', 'bulk.step2', 'bulk.step3'] as const).map((k, i) => <li key={k} aria-current={step === i + 1 ? 'step' : undefined} style={{ fontWeight: step === i + 1 ? 600 : 400 }}>{i + 1} {t(k)}</li>)}
      </ol>
      {step === 1 && <RadioGroup aria-label={t('bulk.operation')} value={op} onValueChange={(v) => setOp(v as Operation)} options={OPS.map((o) => ({ value: o.id, label: t(o.label) }))} />}
      {step === 2 && (
        <div className={styles.form}>
          {op === 'status' && (transitions.isPending ? <Skeleton height="40px" /> : (
            <Select label={t('bulk.status')} required error={error} options={(transitions.data?.items ?? []).map((x) => ({ value: String(x.toStatusId), label: x.toStatusName }))} value={status} onChange={setStatus} />
          ))}
          {op === 'assignee' && <UserPicker label={t('bulk.assignee')} value={assignee} onChange={setAssignee} loadUsers={loadUsers} allowUnassigned currentUser={me ? { id: String(me.id), name: me.displayName, avatarUrl: me.avatarUrl, initials: me.initials } : undefined} />}
          {op === 'sprint' && <Select label={t('bulk.sprint')} required error={error} options={[{ value: 'backlog', label: t('bulk.backlog') }, ...(sprints.data ?? []).map((s) => ({ value: String(s.id), label: s.name }))]} value={sprint} onChange={setSprint} />}
          {op === 'labels' && (
            <>
              <Select label={t('bulk.labelMode')} options={[{ value: 'add', label: t('bulk.labelAdd') }, { value: 'replace', label: t('bulk.labelReplace') }, { value: 'remove', label: t('bulk.labelRemove') }]} value={{ value: labelMode, label: t(labelMode === 'add' ? 'bulk.labelAdd' : labelMode === 'replace' ? 'bulk.labelReplace' : 'bulk.labelRemove') }} onChange={(o) => o && setLabelMode(o.value as typeof labelMode)} />
              <LabelsField label={t('bulk.labelsField')} value={labels} onChange={setLabels} />
              {error && <p role="alert" className={styles.small}>{error}</p>}
            </>
          )}
          {op === 'priority' && <Select label={t('bulk.priority')} required error={error} options={(priorities.data?.items ?? []).map((p) => ({ value: String(p.id), label: p.name }))} value={priority} onChange={setPriority} />}
          {op === 'delete' && <MessageBanner type="warning">{t('bulk.deleteNote')}</MessageBanner>}
        </div>
      )}
      {step === 3 && preview && (
        <div className={styles.form}>
          <p>{t('bulk.summary', { total: preview.total, change: preview.willChange, skip: preview.willSkip })}</p>
          {op === 'delete' && <MessageBanner type="warning">{t('bulk.deleteConfirm')}</MessageBanner>}
          {changes.length > 0 && <details><summary>{t('bulk.changes')} ({changes.length})</summary><ul>{changes.slice(0, 100).map((i) => <li key={i.key}><strong>{i.key}</strong> {i.summary}</li>)}</ul></details>}
          {skipped.length > 0 && (
            <details><summary>{t('bulk.skipped', { count: skipped.length })}</summary>
              <ul>{skipped.slice(0, 200).map((i) => <li key={i.key}><strong>{i.key}</strong> {i.summary} – {i.reason}</li>)}</ul>
            </details>
          )}
        </div>
      )}
    </Modal>
  );
}
