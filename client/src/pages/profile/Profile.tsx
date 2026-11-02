import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, unwrap } from '../../api/client';
import { ME_KEY, useMe, usePageTitle, type Me } from '../../app/session';
import { Avatar, Button, MessageBanner, Select, Skeleton, TextField, useToast } from '../../components';
import { t } from '../../i18n';
import { timeZoneOptions } from '../../lib/timeZones';
import { PageState } from '../../shell/PageState';
import { PASSWORD_LENGTH } from '../NewPassword';
import { RevealButton } from '../AuthCard';
import styles from './profile.module.css';

function ReadOnly({ label, value }: { label: string; value: string }) {
  return (
    <div className={styles.readOnly}>
      <span className={styles.readOnlyLabel}>{label}</span>
      <span className={styles.readOnlyValue}>{value}</span>
      <span className={styles.small}>{t('profile.adminOnly')}</span>
    </div>
  );
}

/** /profile (US-03): own details and password. */
export function Profile() {
  usePageTitle(t('profile.page'));
  const me = useMe();
  if (me.isPending) {
    return (
      <div className={styles.page} aria-busy="true">
        <Skeleton width="160px" height="var(--space-300)" />
        <Skeleton height="96px" /><Skeleton height="var(--size-control-default)" /><Skeleton height="var(--size-control-default)" />
      </div>
    );
  }
  if (!me.data) return <PageState kind="error" onRetry={() => void me.refetch()} />;
  return (
    <div className={styles.page}>
      <h1 tabIndex={-1} className={styles.title}>{t('profile.title')}</h1>
      <div className={styles.headerRow}>
        <Avatar user={{ id: String(me.data.id), name: me.data.displayName, avatarUrl: me.data.avatarUrl, initials: me.data.initials }} size="large" showTooltip={false} />
        <div className={styles.headerText}>
          <span className={styles.name}>{me.data.displayName}</span>
          <span className={styles.small}>{me.data.email}</span>
        </div>
      </div>
      <DetailsForm me={me.data} />
      <PasswordForm />
    </div>
  );
}

function DetailsForm({ me }: { me: Me }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState(me.displayName);
  const [zone, setZone] = useState(me.timeZone);
  const [error, setError] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const dirty = name !== me.displayName || zone !== me.timeZone;
  const zones = timeZoneOptions(zone);

  // Leaving the page with unsaved changes (reload, close tab).
  useEffect(() => {
    if (!dirty) return undefined;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFailed(false);
    const trimmed = name.trim();
    if (!trimmed) { setError(t('profile.displayNameRequired')); return; }
    if (trimmed.length > 120) { setError(t('profile.displayNameLength')); return; }
    setSaving(true);
    try {
      const saved = await unwrap(api.PATCH('/api/v1/me', { body: { displayName: trimmed, timeZone: zone } }));
      queryClient.setQueryData(ME_KEY, saved);
      setName(saved.displayName);
      toast.show({ type: 'success', message: t('profile.saved') });
    } catch (err) {
      if (err instanceof ApiError && err.status === 400 && err.fieldError('displayName')) setError(t('profile.displayNameLength'));
      else setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className={styles.form} noValidate onSubmit={onSubmit}>
      {failed && <MessageBanner type="error">{t('profile.saveFailed')}</MessageBanner>}
      <TextField label={t('profile.displayName')} required value={name} onValueChange={(v) => { setName(v); setError(undefined); }} error={error} />
      <Select
        label={t('profile.timeZone')}
        options={zones}
        value={zones.find((z) => z.value === zone) ?? null}
        onChange={(o) => o && setZone(o.value)}
      />
      <ReadOnly label={t('profile.email')} value={me.email} />
      <ReadOnly label={t('profile.employeeId')} value={me.employeeId ?? t('userAdmin.none')} />
      <ReadOnly label={t('profile.capacity')} value={t('profile.capacityValue', { count: me.weeklyCapacityHours })} />
      <div className={styles.readOnly}>
        <span className={styles.readOnlyLabel}>{t('profile.username')}</span>
        <span className={styles.readOnlyValue}>{me.username}</span>
      </div>
      <div className={styles.footer}>
        <Button type="submit" variant="primary" loading={saving} disabled={!dirty}>{t('profile.save')}</Button>
      </div>
    </form>
  );
}

function PasswordForm() {
  const toast = useToast();
  const [values, setValues] = useState({ current: '', next: '', confirm: '' });
  const [shown, setShown] = useState({ current: false, next: false, confirm: false });
  const [errors, setErrors] = useState<Partial<Record<'current' | 'next' | 'confirm', string>>>({});
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const set = (key: keyof typeof values) => (v: string) => {
    setValues((s) => ({ ...s, [key]: v }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };
  const field = (key: keyof typeof values, label: string, helper?: string) => (
    <TextField
      label={label} required helper={helper} type={shown[key] ? 'text' : 'password'}
      value={values[key]} onValueChange={set(key)} error={errors[key]}
      autoComplete={key === 'current' ? 'current-password' : 'new-password'}
      trailing={<RevealButton shown={shown[key]} onToggle={() => setShown((s) => ({ ...s, [key]: !s[key] }))} />}
    />
  );

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFailed(false);
    const found: typeof errors = {};
    if (!values.current) found.current = t('profile.currentRequired');
    if (!values.next) found.next = t('newPassword.newRequired');
    else if (values.next.length < PASSWORD_LENGTH.min || values.next.length > PASSWORD_LENGTH.max) found.next = t('newPassword.length');
    if (!values.confirm) found.confirm = t('newPassword.confirmRequired');
    else if (!found.next && values.next !== values.confirm) found.confirm = t('newPassword.mismatch');
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    try {
      await unwrap(api.POST('/api/v1/me/password', { body: { currentPassword: values.current, newPassword: values.next } }));
      setValues({ current: '', next: '', confirm: '' });
      setShown({ current: false, next: false, confirm: false });
      toast.show({ type: 'success', message: t('newPassword.changed') });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'WRONG_PASSWORD') setErrors({ current: t('profile.wrongPassword') });
      else if (err instanceof ApiError && err.code === 'SAME_PASSWORD') setErrors({ next: t('newPassword.same') });
      else setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className={styles.form} noValidate onSubmit={onSubmit} aria-labelledby="password-heading">
      <h2 id="password-heading" className={styles.section}>{t('profile.passwordTitle')}</h2>
      {failed && <MessageBanner type="error">{t('profile.passwordSaveFailed')}</MessageBanner>}
      {field('current', t('profile.current'))}
      {field('next', t('profile.new'), t('newPassword.lengthHelp'))}
      {field('confirm', t('profile.confirm'))}
      <div className={styles.footer}>
        <Button type="submit" loading={saving}>{t('profile.changePassword')}</Button>
      </div>
      <p className={styles.small}>{t('profile.changeSentence')}</p>
    </form>
  );
}
