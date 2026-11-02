import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ApiError, unwrap, type ApiSchemas } from '../../api/client';
import { Button, ConfirmDialog, Modal, RadioGroup, Select, TextField, useToast } from '../../components';
import { t } from '../../i18n';
import { browserTimeZone, timeZoneOptions } from '../../lib/timeZones';
import { RevealButton } from '../AuthCard';
import styles from './users.module.css';

export type UserRow = ApiSchemas['UserDto'];
export const PASSWORD_RULE = { min: 8, max: 128 };
const USERNAME_PATTERN = /^[A-Za-z0-9._-]{2,64}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Message for a failed call that the dialog doesn't show per field. */
function failureMessage(error: unknown): string {
  if (error instanceof ApiError && error.code === 'LAST_ADMIN') return t('userAdmin.lastAdmin');
  return t('userAdmin.actionFailed');
}

interface Form {
  displayName: string; username: string; email: string; password: string; employeeId: string;
  timeZone: string; capacity: string; siteRole: 'admin' | 'user';
}
type Errors = Partial<Record<keyof Form, string>>;

function initialForm(user: UserRow | null, adminZone: string): Form {
  return {
    displayName: user?.displayName ?? '', username: user?.username ?? '', email: user?.email ?? '', password: '',
    employeeId: user?.employeeId ?? '', timeZone: user?.timeZone ?? adminZone,
    capacity: String(user?.weeklyCapacityHours ?? 40), siteRole: user?.siteRole ?? 'user',
  };
}

function validate(form: Form, creating: boolean): Errors {
  const e: Errors = {};
  if (!form.displayName.trim()) e.displayName = t('userAdmin.displayNameRequired');
  if (!form.username.trim()) e.username = t('userAdmin.usernameRequired');
  else if (!USERNAME_PATTERN.test(form.username)) e.username = t('userAdmin.usernameInvalid');
  if (!form.email.trim()) e.email = t('userAdmin.emailRequired');
  else if (!EMAIL_PATTERN.test(form.email)) e.email = t('userAdmin.emailInvalid');
  if (creating && (form.password.length < PASSWORD_RULE.min || form.password.length > PASSWORD_RULE.max)) e.password = t('userAdmin.passwordLength');
  const capacity = Number(form.capacity);
  if (form.capacity.trim() === '' || !Number.isFinite(capacity) || capacity < 0 || capacity > 168) e.capacity = t('userAdmin.capacityInvalid');
  return e;
}

/** Add user (user is null) or Edit user. `onlyAdmin` blocks demoting the last active site admin. */
export function UserFormDialog({ user, adminZone, onlyAdmin, onClose }: { user: UserRow | null; adminZone: string; onlyAdmin?: boolean; onClose: () => void }) {
  const creating = user === null;
  const queryClient = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState(() => initialForm(user, adminZone || browserTimeZone()));
  const [errors, setErrors] = useState<Errors>({});
  const [shown, setShown] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const set = <K extends keyof Form>(key: K) => (value: Form[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const submit = async () => {
    const found = validate(form, creating);
    setErrors(found);
    setFailure(null);
    if (Object.keys(found).length) return;
    setSubmitting(true);
    const common = {
      displayName: form.displayName.trim(), username: form.username.trim(), email: form.email.trim(),
      employeeId: form.employeeId.trim() || null, timeZone: form.timeZone,
      weeklyCapacityHours: Number(form.capacity), siteRole: form.siteRole,
    };
    try {
      const saved = creating
        ? await unwrap(api.POST('/api/v1/users', { body: { ...common, password: form.password } }))
        : await unwrap(api.PATCH('/api/v1/users/{id}', { params: { path: { id: user.id } }, body: common }));
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.show({ type: 'success', message: t(creating ? 'userAdmin.created' : 'userAdmin.saved', { name: saved.displayName }) });
      onClose();
    } catch (error) {
      setSubmitting(false);
      if (error instanceof ApiError && error.code === 'USERNAME_TAKEN') setErrors({ username: t('userAdmin.usernameTaken') });
      else if (error instanceof ApiError && error.code === 'EMAIL_TAKEN') setErrors({ email: t('userAdmin.emailTaken') });
      else setFailure(error instanceof ApiError && error.code === 'LAST_ADMIN' ? t('userAdmin.lastAdmin') : t('userAdmin.saveFailed'));
    }
  };

  const zones = timeZoneOptions(form.timeZone);
  return (
    <Modal
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title={t(creating ? 'userAdmin.addTitle' : 'userAdmin.editTitle')}
      size="large"
      submitting={submitting}
      error={failure}
      onSubmit={() => void submit()}
      dirty={JSON.stringify(form) !== JSON.stringify(initialForm(user, adminZone || browserTimeZone()))}
      footer={
        <>
          <Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" loading={submitting} onClick={() => void submit()}>{t(creating ? 'userAdmin.add' : 'common.save')}</Button>
        </>
      }
    >
      <form className={styles.form} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <TextField label={t('userAdmin.displayName')} required value={form.displayName} onValueChange={set('displayName')} error={errors.displayName} maxLength={120} />
        <div className={styles.twoCols}>
          <TextField label={t('userAdmin.username')} required value={form.username} onValueChange={set('username')} error={errors.username} autoComplete="off" />
          <TextField label={t('userAdmin.email')} required type="email" value={form.email} onValueChange={set('email')} error={errors.email} autoComplete="off" />
        </div>
        {creating && (
          <TextField
            label={t('userAdmin.tempPassword')}
            required
            type={shown ? 'text' : 'password'}
            helper={errors.password ?? t('userAdmin.shareSentence')}
            error={errors.password}
            value={form.password}
            onValueChange={set('password')}
            autoComplete="new-password"
            trailing={<RevealButton shown={shown} onToggle={() => setShown((s) => !s)} />}
          />
        )}
        <div className={styles.twoCols}>
          <TextField label={t('userAdmin.employeeId')} value={form.employeeId} onValueChange={set('employeeId')} />
          <TextField label={t('userAdmin.capacity')} inputMode="decimal" value={form.capacity} onValueChange={set('capacity')} error={errors.capacity} />
        </div>
        <Select
          label={t('userAdmin.timeZone')}
          options={zones}
          value={zones.find((z) => z.value === form.timeZone) ?? null}
          onChange={(o) => o && set('timeZone')(o.value)}
        />
        <div>
          <div className={styles.groupLabel} id="site-role-label">{t('userAdmin.siteRole')}</div>
          <RadioGroup
            aria-labelledby="site-role-label"
            value={form.siteRole}
            onValueChange={(v) => set('siteRole')(v as 'admin' | 'user')}
            options={[
              { value: 'user', label: t('userAdmin.roleUser'), disabled: Boolean(onlyAdmin) },
              { value: 'admin', label: t('userAdmin.roleAdmin') },
            ]}
          />
          {onlyAdmin && <p className={styles.sentence}>{t('userAdmin.lastAdmin')}</p>}
        </div>
      </form>
    </Modal>
  );
}

export function ResetPasswordDialog({ user, onClose }: { user: UserRow; onClose: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [error, setError] = useState<string>();
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submit = async () => {
    setFailure(null);
    if (password.length < PASSWORD_RULE.min || password.length > PASSWORD_RULE.max) {
      setError(t('userAdmin.passwordLength'));
      return;
    }
    setSubmitting(true);
    try {
      await unwrap(api.POST('/api/v1/users/{id}/password', { params: { path: { id: user.id } }, body: { newPassword: password } }));
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.show({ type: 'success', message: t('userAdmin.resetDone', { name: user.displayName }) });
      onClose();
    } catch (e) {
      setSubmitting(false);
      setFailure(failureMessage(e));
    }
  };
  return (
    <Modal
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title={t('userAdmin.resetTitle', { name: user.displayName })}
      size="small"
      submitting={submitting}
      error={failure}
      onSubmit={() => void submit()}
      footer={
        <>
          <Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" loading={submitting} onClick={() => void submit()}>{t('userAdmin.reset')}</Button>
        </>
      }
    >
      <form className={styles.form} noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <p className={styles.sentence}>{t('userAdmin.resetBody')}</p>
        <TextField
          label={t('userAdmin.tempPassword')}
          required
          type={shown ? 'text' : 'password'}
          helper={error ?? t('userAdmin.shareSentence')}
          error={error}
          value={password}
          onValueChange={(v) => { setPassword(v); setError(undefined); }}
          autoComplete="new-password"
          trailing={<RevealButton shown={shown} onToggle={() => setShown((s) => !s)} />}
        />
      </form>
    </Modal>
  );
}

/** Deactivate or delete, both confirmed. Reports a refusal in the dialog. */
export function ConfirmUserDialog({ kind, user, onClose, onDeactivateInstead }: {
  kind: 'deactivate' | 'delete'; user: UserRow; onClose: () => void; onDeactivateInstead?: () => void;
}) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const confirm = async () => {
    setSubmitting(true);
    setFailure(null);
    try {
      if (kind === 'deactivate') await unwrap(api.POST('/api/v1/users/{id}/deactivate', { params: { path: { id: user.id } } }));
      else await unwrap(api.DELETE('/api/v1/users/{id}', { params: { path: { id: user.id } } }));
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.show({ type: 'success', message: t(kind === 'deactivate' ? 'userAdmin.deactivated2' : 'userAdmin.deleted', { name: user.displayName }) });
      onClose();
    } catch (e) {
      setSubmitting(false);
      setFailure(failureMessage(e));
    }
  };
  if (kind === 'deactivate') {
    return (
      <ConfirmDialog
        open onOpenChange={(open) => { if (!open) onClose(); }}
        title={t('userAdmin.deactivateTitle', { name: user.displayName })}
        confirmLabel={t('userAdmin.deactivate')} destructive submitting={submitting} error={failure} onConfirm={() => void confirm()}
      >
        {t('userAdmin.deactivateBody')}
      </ConfirmDialog>
    );
  }
  return (
    <Modal
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title={t('userAdmin.deleteTitle', { name: user.displayName })}
      size="small"
      submitting={submitting}
      error={failure}
      footerLeft={user.active && onDeactivateInstead ? <Button variant="subtle" disabled={submitting} onClick={onDeactivateInstead}>{t('userAdmin.deactivateInstead')}</Button> : undefined}
      footer={
        <>
          <Button variant="subtle" disabled={submitting} onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="danger" loading={submitting} onClick={() => void confirm()}>{t('userAdmin.delete')}</Button>
        </>
      }
    >
      {t('userAdmin.deleteBody')}
    </Modal>
  );
}
