import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, unwrap, type ApiSchemas } from '../../api/client';
import { Button, DatePicker, Lozenge, MessageBanner, Modal, Select, Skeleton, TextArea, TextField, useToast, type SelectOption } from '../../components';
import { t } from '../../i18n';
import { todayDateOnly } from '../../lib/format';
import { WorkTypeTile } from '../spaces/shared';
import { boardUrl } from './data';
import styles from './board.module.css';

export type Sprint = ApiSchemas['SprintSectionDto'];
const LOZENGE = { todo: 'todo', in_progress: 'inProgress', done: 'done' } as const;
const PRESETS = [{ weeks: 1, label: 'scrum.week1' }, { weeks: 2, label: 'scrum.week2' }, { weeks: 3, label: 'scrum.week3' }, { weeks: 4, label: 'scrum.week4' }] as const;

function useInvalidate(boardId: number) {
  const queryClient = useQueryClient();
  return () => Promise.all([queryClient.invalidateQueries({ queryKey: ['board', boardId] }), queryClient.invalidateQueries({ queryKey: ['item'] })]);
}

/** Start sprint (SC-08) and Edit sprint (section 4.1) share their fields. */
export function SprintDialog({ mode, board, sprint, itemCount, onClose }: { mode: 'start' | 'edit'; board: { id: number; spaceKey: string }; sprint: Sprint; itemCount: number; onClose: () => void }) {
  const toast = useToast();
  const invalidate = useInvalidate(board.id);
  const active = sprint.state === 'active';
  const [name, setName] = useState(sprint.name);
  const [weeks, setWeeks] = useState<number | 'custom'>(mode === 'start' ? 1 : 'custom');
  const [start, setStart] = useState<string | null>(sprint.startDate ?? (mode === 'start' ? todayDateOnly(new Date()) : null));
  const [end, setEnd] = useState<string | null>(sprint.endDate);
  const [goal, setGoal] = useState(sprint.goal ?? '');
  const [errors, setErrors] = useState<{ name?: string; start?: string; end?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // A preset computes the end from the start by the board's working days (P-49).
  useEffect(() => {
    if (weeks === 'custom' || !start) return undefined;
    let current = true;
    unwrap(api.GET('/api/v1/boards/{id}/sprint-end', { params: { path: { id: board.id }, query: { start, weeks } } }))
      .then((r) => { if (current) setEnd(r.endDate); }).catch(() => {});
    return () => { current = false; };
  }, [weeks, start, board.id]);

  const submit = async () => {
    setFailure(null);
    const found: typeof errors = {};
    if (!name.trim()) found.name = t('scrum.nameRequired');
    if (mode === 'start') {
      if (!start) found.start = t('scrum.datesRequired');
      if (!end) found.end = t('scrum.datesRequired');
    }
    if (start && end && end <= start) found.end = t('scrum.endAfterStart');
    setErrors(found);
    if (Object.keys(found).length) return;
    setSubmitting(true);
    try {
      if (mode === 'start') {
        await unwrap(api.POST('/api/v1/sprints/{id}/start', { params: { path: { id: sprint.id } }, body: { name: name.trim(), startDate: start as string, endDate: end as string, goal: goal.trim() || null } }));
        toast.show({ type: 'success', message: <>{t('scrum.started', { sprint: name.trim() })} <Link to={boardUrl(board.spaceKey, board.id)}>{t('scrum.goToActive')}</Link></> });
      } else {
        await unwrap(api.PATCH('/api/v1/sprints/{id}', { params: { path: { id: sprint.id } }, body: { name: name.trim(), goal: goal.trim() || null, ...(active ? {} : { startDate: start, endDate: end }), ...(active ? { endDate: end } : {}) } }));
        toast.show({ type: 'success', message: t('scrum.updated', { sprint: name.trim() }) });
      }
      await invalidate();
      onClose();
    } catch (e) {
      setSubmitting(false);
      if (e instanceof ApiError && e.code === 'SPRINT_ALREADY_ACTIVE') setFailure(t('scrum.alreadyActive'));
      else setFailure(t(mode === 'start' ? 'scrum.startFailed' : 'scrum.updateFailed'));
    }
  };
  const title = t(mode === 'start' ? 'scrum.startTitle' : 'scrum.editSprint');
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} size="medium" title={title} submitting={submitting} error={failure} onSubmit={() => void submit()}
      footer={<><Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={submitting} onClick={() => void submit()}>{t(mode === 'start' ? 'scrum.start' : 'scrum.update')}</Button></>}
    >
      <form className={styles.form} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {mode === 'start' && <p>{t('scrum.startSentence', { count: itemCount })}</p>}
        <p className={styles.meta}>{t('createItem.required')}</p>
        <TextField label={t('scrum.name')} required value={name} maxLength={100} error={errors.name} onValueChange={(v) => { setName(v); setErrors((x) => ({ ...x, name: undefined })); }} />
        {!active && (
          <Select
            label={t('scrum.duration')} required
            options={[...PRESETS.map((p) => ({ value: String(p.weeks), label: t(p.label) })), { value: 'custom', label: t('scrum.custom') }]}
            value={{ value: String(weeks), label: weeks === 'custom' ? t('scrum.custom') : t(PRESETS[weeks - 1].label) }}
            onChange={(o) => o && setWeeks(o.value === 'custom' ? 'custom' : Number(o.value))}
          />
        )}
        <DatePicker label={t('scrum.startDate')} required={mode === 'start'} disabled={active} value={start} error={errors.start} onChange={(v) => { setStart(v); setErrors((x) => ({ ...x, start: undefined })); }} />
        <DatePicker label={t('scrum.endDate')} required={mode === 'start'} value={end} error={errors.end} onChange={(v) => { setEnd(v); setWeeks('custom'); setErrors((x) => ({ ...x, end: undefined })); }} />
        <TextArea label={t('scrum.goalField')} value={goal} onValueChange={setGoal} maxLength={500} rows={3} />
      </form>
    </Modal>
  );
}

export function DeleteSprintDialog({ boardId, sprint, onClose }: { boardId: number; sprint: Sprint; onClose: () => void }) {
  const toast = useToast();
  const invalidate = useInvalidate(boardId);
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const run = async () => {
    setSubmitting(true);
    try {
      await unwrap(api.DELETE('/api/v1/sprints/{id}', { params: { path: { id: sprint.id } } }));
      await invalidate();
      toast.show({ type: 'success', message: t('scrum.deleted', { sprint: sprint.name }) });
      onClose();
    } catch {
      setSubmitting(false);
      setFailure(t('scrum.deleteFailed'));
    }
  };
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} size="small" title={t('scrum.deleteTitle', { sprint: sprint.name })} submitting={submitting} error={failure}
      footer={<><Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button><Button variant="danger" loading={submitting} onClick={() => void run()}>{t('scrum.deleteSprint')}</Button></>}
    >
      {sprint.itemCount > 0 ? t('scrum.deleteBody', { count: sprint.itemCount }) : t('scrum.deleteEmpty')}
    </Modal>
  );
}

/** Complete sprint (SC-15, SC-16), including the blocked case (P-19). */
export function CompleteSprintDialog({ board, sprint, onClose }: { board: { id: number; spaceKey: string }; sprint: { id: number; name: string; ownerBoardId?: number }; onClose: () => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const invalidate = useInvalidate(board.id);
  const [completed, setCompleted] = useState(false);
  const preview = useQuery({
    queryKey: ['board', board.id, 'complete-preview', sprint.id],
    // After completing, the preview answers 409; it must not be refetched while the dialog closes.
    enabled: !completed,
    queryFn: () => unwrap(api.GET('/api/v1/sprints/{id}/complete-preview', { params: { path: { id: sprint.id } } })),
    retry: false, gcTime: 0,
  });
  const p = preview.data;
  const [dest, setDest] = useState<SelectOption | null>(null);
  const [showOpen, setShowOpen] = useState(false);
  const [blockedList, setBlockedList] = useState<ApiSchemas['OpenSubtaskDto'][] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const options: SelectOption[] = p ? [
    ...p.destinations.map((d) => ({ value: `sprint:${d.id}`, label: d.name })),
    { value: 'new', label: t('scrum.newSprint') },
    { value: 'backlog', label: t('scrum.backlogOption') },
  ] : [];
  const chosen = dest ?? options[0] ?? null;
  const blocked = blockedList ?? (p && p.blockedCount > 0 ? p.blockedBy : null);
  const blockedCount = blockedList ? blockedList.length : p?.blockedCount ?? 0;

  const submit = async () => {
    if (!p) return;
    setSubmitting(true);
    setFailure(null);
    try {
      const destination: ApiSchemas['CompleteDestinationDto'] | undefined = p.open === 0 || !chosen ? undefined
        : chosen.value === 'backlog' ? { type: 'backlog' } : chosen.value === 'new' ? { type: 'new' } : { type: 'sprint', sprintId: Number(chosen.value.split(':')[1]) };
      await unwrap(api.POST('/api/v1/sprints/{id}/complete', { params: { path: { id: sprint.id } }, body: { boardId: board.id, destination } }));
      queryClient.removeQueries({ queryKey: ['board', board.id, 'complete-preview', sprint.id] });
      setCompleted(true);
      await invalidate();
      toast.show({ type: 'success', message: p.open === 0 ? t('scrum.completedToastNone', { sprint: sprint.name, done: p.completed }) : t('scrum.completedToast', { sprint: sprint.name, done: p.completed, open: p.open, destination: chosen?.label ?? '' }) });
      onClose();
    } catch (e) {
      setSubmitting(false);
      if (e instanceof ApiError && e.code === 'SPRINT_HAS_OPEN_SUBTASKS') {
        const list = (e as unknown as { details?: { subtasks?: ApiSchemas['OpenSubtaskDto'][] } }).details?.subtasks;
        setBlockedList(list ?? p.blockedBy);
      } else setFailure(t('scrum.completeFailed'));
    }
  };
  const title = t('scrum.completeTitle', { sprint: sprint.name });
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} size="medium" title={title} submitting={submitting} error={failure}
      footer={<>
        <Button variant="subtle" disabled={submitting} onClick={onClose}>{t(blocked ? 'scrum.close' : 'common.cancel')}</Button>
        <Button variant="primary" loading={submitting} disabled={!p || Boolean(blocked)} disabledReason={blocked ? t('scrum.resolveFirst') : undefined} onClick={() => void submit()}>{t('scrum.completeSprint')}</Button>
      </>}
    >
      {preview.isPending && <div className={styles.form}><Skeleton /><Skeleton /><Skeleton height="var(--size-control-default)" /></div>}
      {preview.isError && <MessageBanner type="error">{t('scrum.completeFailed')}</MessageBanner>}
      {p && blocked && (
        <div className={styles.form}>
          <MessageBanner type="error">{t('scrum.blockedBanner', { sprint: sprint.name, count: blockedCount, column: p.lastColumnName })}</MessageBanner>
          <p>{t('scrum.blockedHelp', { column: p.lastColumnName })}</p>
          <ul style={{ margin: 0, padding: 0, listStyle: 'none', maxHeight: '35vh', overflowY: 'auto' }} tabIndex={0} aria-label={t('scrum.blockedList')}>
            {blocked.slice(0, 50).map((s) => (
              <li key={s.key} style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 40 }}>
                <a href={`/browse/${s.key}`} target="_blank" rel="noreferrer">{s.key}</a><span style={{ flex: 1 }}>{s.summary}</span>
                <Lozenge category={LOZENGE[s.status.category]}>{s.status.name}</Lozenge>
                <a href={`/browse/${s.parentKey}`} target="_blank" rel="noreferrer">{t('scrum.parentLink', { key: s.parentKey })}</a>
              </li>
            ))}
            {blocked.length > 50 && <li>{t('scrum.andMore', { count: blocked.length - 50 })}</li>}
          </ul>
        </div>
      )}
      {p && !blocked && (
        <div className={styles.form}>
          {p.sharedWith.length > 0 && <MessageBanner type="information">{t('scrum.sharedNote', { boards: p.sharedWith.map((b) => b.name).join(', '), board: board.spaceKey })}</MessageBanner>}
          <div>
            <div>{t('scrum.completedLine', { count: p.completed })}</div>
            <div>{p.open > 0 ? t('scrum.openLine', { count: p.open }) : t('scrum.noneOpen')}</div>
          </div>
          {p.subtasksMoveWithParent && <p className={styles.meta}>{t('scrum.subtasksMove')}</p>}
          {p.open > 0 && (
            <>
              <Select label={t('scrum.moveOpenTo')} required options={options} value={chosen} onChange={setDest} />
              <div>
                <Button variant="subtle" size="compact" aria-expanded={showOpen} onClick={() => setShowOpen((s) => !s)}>{t(showOpen ? 'scrum.hideOpen' : 'scrum.showOpen')}</Button>
                {showOpen && (
                  <ul style={{ margin: 0, padding: 0, listStyle: 'none', maxHeight: '30vh', overflowY: 'auto' }} tabIndex={0} aria-label={t('scrum.openList')}>
                    {p.openItems.slice(0, 50).map((i) => (
                      <li key={i.key} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <WorkTypeTile icon={i.workType.icon as never} color={i.workType.color as never} label={i.workType.name} />{i.key}<span style={{ flex: 1 }}>{i.summary}</span><Lozenge category={LOZENGE[i.status.category]}>{i.status.name}</Lozenge>
                      </li>
                    ))}
                    {p.open > 50 && <li>{t('scrum.andMore', { count: p.open - 50 })}</li>}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
