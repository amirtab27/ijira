import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, unwrap, type ApiSchemas } from '../../api/client';
import { Button, DateTimePicker, DurationField, Modal, RichTextEditor, useToast } from '../../components';
import { t } from '../../i18n';
import { formatDuration, parseDuration } from '../../lib/format';
import { itemKey, itemUrl } from '../workItem/data';
import styles from '../workItem/workItem.module.css';

export type WorkLog = ApiSchemas['WorkLogDto'];

/** Log work and Edit work log (TT-04). `startedAt` presets the day when opened from the timesheet. */
export function LogWorkDialog({ itemKey: key, originalMinutes, remainingMinutes, log, startedAt, onlyOnItem, onClose, onSaved }: {
  itemKey: string; originalMinutes?: number | null; remainingMinutes?: number | null; log?: WorkLog; startedAt?: string; onlyOnItem?: boolean; onClose: () => void; onSaved?: () => void;
}) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const editing = Boolean(log);
  const [text, setText] = useState(log ? formatDuration(log.timeSpentMinutes) : '');
  const [started, setStarted] = useState<string | null>(log?.startedAt ?? startedAt ?? new Date().toISOString());
  const [html, setHtml] = useState<string | null>(log?.description ?? null);
  const [errors, setErrors] = useState<{ time?: string; started?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const minutes = text.trim() ? parseDuration(text) : null;

  const submit = async () => {
    setFailure(null);
    const found: typeof errors = {};
    if (minutes === null) found.time = text.trim() ? t('field.durationInvalid') : t('time.timeZero');
    else if (minutes <= 0) found.time = t('time.timeZero');
    if (!started) found.started = t('time.futureStart');
    else if (new Date(started).getTime() > Date.now() + 60_000) found.started = t('time.futureStart');
    setErrors(found);
    if (found.time || found.started || !started) return;
    setSubmitting(true);
    try {
      const body = { timeSpent: text.trim(), startedAt: started, description: html && html !== '<p></p>' ? html : null };
      if (log) await unwrap(api.PATCH('/api/v1/worklogs/{id}', { params: { path: { id: log.id } }, body }));
      else await unwrap(api.POST('/api/v1/work-items/{key}/worklogs', { params: { path: { key } }, body }));
      void queryClient.invalidateQueries({ queryKey: itemKey(key) });
      void queryClient.invalidateQueries({ queryKey: ['worklogs', key] });
      void queryClient.invalidateQueries({ queryKey: ['timesheet'] });
      if (!editing) { const msg = t('time.logged2', { duration: formatDuration(minutes ?? 0), key }); toast.show({ type: 'success', message: onlyOnItem ? msg : <Link to={itemUrl(key)}>{msg}</Link> }); }
      onSaved?.();
      onClose();
    } catch (e) {
      setSubmitting(false);
      if (e instanceof ApiError && e.fieldError('timeSpent')) setErrors({ time: t('field.durationInvalid') });
      else if (e instanceof ApiError && e.fieldError('startedAt')) setErrors({ started: t('time.futureStart') });
      else setFailure(t('time.logFailed'));
    }
  };
  const remainingAfter = remainingMinutes !== null && remainingMinutes !== undefined && minutes ? Math.max(0, remainingMinutes - minutes) : null;
  return (
    <Modal
      open onOpenChange={(o) => { if (!o) onClose(); }} size="medium" title={t(editing ? 'time.editLogTitle' : 'time.logTitle')} submitting={submitting} error={failure} onSubmit={() => void submit()} dirty={Boolean(text) && !editing}
      footer={<><Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button><Button variant="primary" loading={submitting} onClick={() => void submit()}>{t('time.logSave')}</Button></>}
    >
      <form className={styles.form} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {originalMinutes ? <p className={styles.helper}>{t('time.originalNote', { duration: formatDuration(originalMinutes) })}</p> : null}
        <p className={styles.helper}>{t('time.required')}</p>
        <DurationField label={t('time.timeSpent')} required autoFocus helper={t('time.timeHelp')} value={text} error={errors.time} onValueChange={(v) => { setText(v); setErrors((x) => ({ ...x, time: undefined })); }} />
        <DateTimePicker label={t('time.started')} required value={started} error={errors.started} onChange={(v) => { setStarted(v); setErrors((x) => ({ ...x, started: undefined })); }} />
        {editing ? <p className={styles.helper}>{t('time.remainingAdjusted')}</p> : remainingAfter !== null ? <p className={styles.helper} aria-live="polite">{t('time.remainingBecomes', { duration: formatDuration(remainingAfter) })}</p> : null}
        <div>
          <div className={styles.fieldLabel}>{t('time.description')}</div>
          <RichTextEditor label={t('time.description')} variant="compact" html={log?.description ?? null} placeholder={t('time.descriptionPlaceholder')} onChange={(_j, h) => setHtml(h)} />
        </div>
      </form>
    </Modal>
  );
}
