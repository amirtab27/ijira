import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ApiError, unwrap } from '../../api/client';
import { usePageTitle } from '../../app/session';
import { Button, MessageBanner, Skeleton, TextField, useToast } from '../../components';
import { t } from '../../i18n';
import { PageState } from '../../shell/PageState';
import { useTimeSettings } from './useTimeSettings';
import styles from '../workflows/workflows.module.css';

/** /settings/time-tracking (TT-01): site admins only. */
export function TimeTrackingSettings() {
  usePageTitle(t('timeSettings.page'));
  const query = useTimeSettings();
  if (query.error instanceof ApiError && query.error.status === 403) return <PageState kind="denied" site />;
  if (query.isPending) return <div className={styles.page}><Skeleton width="240px" height="var(--space-300)" /><Skeleton height="120px" /></div>;
  if (query.isError) return <div className={styles.page}><MessageBanner type="error" action={<Button size="compact" onClick={() => void query.refetch()}>{t('common.retry')}</Button>}>{t('timeSettings.loadFailed')}</MessageBanner></div>;
  return <Form initial={query.data} />;
}

function Form({ initial }: { initial: { hoursPerDay: number; daysPerWeek: number; hasStoredTime?: boolean } }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [hours, setHours] = useState(String(initial.hoursPerDay));
  const [days, setDays] = useState(String(initial.daysPerWeek));
  const [errors, setErrors] = useState<{ hours?: string; days?: string }>({});
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const h = Number(hours);
  const d = Number(days);
  const hOk = Number.isInteger(h) && h >= 1 && h <= 24;
  const dOk = Number.isInteger(d) && d >= 1 && d <= 7;
  const dirty = hours !== String(initial.hoursPerDay) || days !== String(initial.daysPerWeek);
  const submit = async () => {
    setFailed(false);
    const found = { hours: hOk ? undefined : t('timeSettings.hoursInvalid'), days: dOk ? undefined : t('timeSettings.daysInvalid') };
    setErrors(found);
    if (found.hours || found.days) return;
    setSaving(true);
    try {
      await unwrap(api.PUT('/api/v1/settings/time-tracking', { body: { hoursPerDay: h, daysPerWeek: d } }));
      await queryClient.invalidateQueries({ queryKey: ['settings', 'time-tracking'] });
      toast.show({ type: 'success', message: t('timeSettings.saved') });
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className={styles.page}>
      <h1 tabIndex={-1} className={styles.title}>{t('timeSettings.title')}</h1>
      <form className={styles.form} style={{ maxWidth: 480, marginTop: 16 }} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {failed && <MessageBanner type="error">{t('timeSettings.failed')}</MessageBanner>}
        {initial.hasStoredTime && dirty && <MessageBanner type="information">{t('timeSettings.stored')}</MessageBanner>}
        <TextField label={t('timeSettings.hours')} required inputMode="numeric" value={hours} error={errors.hours} onValueChange={(v) => { setHours(v); setErrors((x) => ({ ...x, hours: undefined })); }} />
        <TextField label={t('timeSettings.days')} required inputMode="numeric" value={days} error={errors.days} onValueChange={(v) => { setDays(v); setErrors((x) => ({ ...x, days: undefined })); }} />
        <p className={styles.small}>{hOk && dOk ? t('timeSettings.example', { h, d, m: h * d }) : ''}</p>
        <div><Button type="submit" variant="primary" loading={saving} disabled={!dirty}>{t('timeSettings.save')}</Button></div>
      </form>
    </div>
  );
}
