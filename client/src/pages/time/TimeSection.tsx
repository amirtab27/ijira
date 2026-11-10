import { useQueryClient } from '@tanstack/react-query';
import { Clock } from 'lucide-react';
import { useState } from 'react';
import { api, unwrap } from '../../api/client';
import { Button, DurationField, Popover, TimeProgress, useToast } from '../../components';
import { t } from '../../i18n';
import { formatDuration, parseDuration } from '../../lib/format';
import { itemKey, type WorkItem } from '../workItem/data';
import { LogWorkDialog } from './LogWorkDialog';
import styles from '../workItem/workItem.module.css';

function Bar({ label, original, logged, remaining }: { label?: string; original: number | null; logged: number; remaining: number | null; }) {
  const fmt = (m: number) => formatDuration(m);
  if (original === null && remaining === null) {
    return (
      <div>
        {label && <div className={styles.small}>{label}</div>}
        {logged > 0 ? <span className={styles.small}>{t('time.logged', { duration: fmt(logged) })}</span> : <span className={styles.small}>{t('time.noEstimate')} · {t('time.noWork')}</span>}
      </div>
    );
  }
  return (
    <div>
      {label && <div className={styles.small}>{label}</div>}
      <TimeProgress logged={logged} remaining={remaining ?? 0} original={original} />
    </div>
  );
}

/** The Time tracking block on the work item (TT-03, TT-07), in place of Details' Original estimate row. */
export function TimeSection({ item }: { item: WorkItem }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [logging, setLogging] = useState(false);
  const [open, setOpen] = useState(false);
  const [original, setOriginal] = useState('');
  const [remaining, setRemaining] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  if (item.workType.level === 1) return null; // epics have no estimate
  const canEdit = item.permissions.edit && !item.archived;
  const canLog = item.permissions.edit && !item.archived;
  const own = { original: item.originalEstimateMinutes, logged: item.timeSpentMinutes, remaining: item.remainingEstimateMinutes };
  const hasNothing = own.original === null && own.remaining === null && own.logged === 0;

  const save = async () => {
    const o = original.trim() ? parseDuration(original) : null;
    const r = remaining.trim() ? parseDuration(remaining) : null;
    if ((original.trim() && o === null) || (remaining.trim() && r === null)) { setError(t('field.durationInvalid')); return; }
    setSaving(true);
    try {
      const updated = await unwrap(api.PATCH('/api/v1/work-items/{key}', { params: { path: { key: item.key } }, body: { originalEstimate: original.trim() || null, remainingEstimate: remaining.trim() || null } }));
      queryClient.setQueryData(itemKey(item.key), updated);
      setOpen(false);
    } catch {
      toast.show({ type: 'error', message: t('time.saveFailed') });
    } finally {
      setSaving(false);
    }
  };
  const bar = (
    <div className={styles.section}>
      <h2 className={styles.sectionTitle} style={{ fontSize: 'var(--font-style-label-size)' }}>{t('time.heading')}</h2>
      <Bar original={own.original} logged={own.logged} remaining={own.remaining} label={item.rollup ? t('time.thisItem') : undefined} />
      {item.rollup && <Bar label={t('time.withSubtasks')} original={item.rollup.originalMinutes} logged={item.rollup.loggedMinutes} remaining={item.rollup.remainingMinutes} />}
    </div>
  );
  return (
    <div className={styles.details}>
      {canEdit ? (
        <Popover
          aria-label={t('time.editTitle')} open={open}
          onOpenChange={(o) => { setOpen(o); if (o) { setOriginal(own.original !== null ? formatDuration(own.original) : ''); setRemaining(own.remaining !== null ? formatDuration(own.remaining) : ''); setError(undefined); } }}
          trigger={<button type="button" className={styles.valueButton} style={{ display: 'block', textAlign: 'left' }}><span className="sr-only">{t('time.editBar')} </span>{bar}</button>}
        >
          <div className={styles.form} style={{ minWidth: 260 }}>
            <DurationField label={t('time.original')} value={original} onValueChange={setOriginal} error={error} />
            <DurationField label={t('time.remaining')} value={remaining} onValueChange={setRemaining} />
            <div style={{ display: 'flex', gap: 8 }}>
              <Button variant="subtle" onClick={() => setOpen(false)}>{t('common.cancel')}</Button>
              <Button variant="primary" loading={saving} onClick={() => void save()}>{t('time.save')}</Button>
            </div>
          </div>
        </Popover>
      ) : bar}
      {hasNothing && canEdit && <Button variant="subtle" size="compact" onClick={() => setOpen(true)}>{t('time.setEstimate')}</Button>}
      {canLog && <Button icon={<Clock size={16} aria-hidden="true" />} onClick={() => setLogging(true)}>{t('time.logWork')}</Button>}
      {logging && <LogWorkDialog itemKey={item.key} originalMinutes={own.original} remainingMinutes={own.remaining} onlyOnItem onClose={() => setLogging(false)} />}
    </div>
  );
}
