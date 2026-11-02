import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError, unwrap } from '../api/client';
import { safeNext } from '../app/next';
import { ME_KEY, passwordChangeReason, useMe, usePageTitle, useSignOut, type Me } from '../app/session';
import { Button, MessageBanner, Spinner, TextField, useToast } from '../components';
import { t } from '../i18n';
import { AuthCard, authStyles as styles, RevealButton } from './AuthCard';

/** P-30: fixed at 8 to 128 characters, length rule only. */
export const PASSWORD_LENGTH = { min: 8, max: 128 };
const SAME_PASSWORD = 'SAME_PASSWORD';

type Body = { newPassword: string };

/**
 * Sets the password without the current one, which only works while a change is due.
 * Bridge: the current contract still requires `currentPassword`; BE-1R makes it optional in this
 * state. Remove the cast when the regenerated schema has it.
 */
function setNewPassword(newPassword: string) {
  const body: Body = { newPassword };
  return unwrap(api.POST('/api/v1/me/password', { body: body as never }));
}

/** /signin/new-password: forced after an admin reset or for a new account (P-30). No way past it. */
export function NewPassword() {
  const [params] = useSearchParams();
  const next = params.get('next');
  usePageTitle(t('newPassword.page'));
  const me = useMe();

  if (me.isPending) return <AuthCard title={t('newPassword.title')}><Spinner size={24} /></AuthCard>;
  if (!me.data) return <Navigate to="/signin" replace />;
  const reason = passwordChangeReason(me.data);
  if (!reason) return <Navigate to={safeNext(next)} replace />;
  return <NewPasswordForm me={me.data} reason={reason} next={next} />;
}

function NewPasswordForm({ me, reason, next }: { me: Me; reason: string; next: string | null }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const signOut = useSignOut();
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const [shown, setShown] = useState({ first: false, second: false });
  const [errors, setErrors] = useState<{ first?: string; second?: string }>({});
  const [failed, setFailed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const firstRef = useRef<HTMLInputElement>(null);
  const secondRef = useRef<HTMLInputElement>(null);

  const sentence =
    reason === 'reset' ? t('newPassword.reasonReset') : reason === 'new_account' ? t('newPassword.reasonNewAccount') : t('newPassword.reasonUnknown');

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFailed(false);
    setShown({ first: false, second: false });
    const found: { first?: string; second?: string } = {};
    if (!first) found.first = t('newPassword.newRequired');
    else if (first.length < PASSWORD_LENGTH.min || first.length > PASSWORD_LENGTH.max) found.first = t('newPassword.length');
    if (!second) found.second = t('newPassword.confirmRequired');
    else if (!found.first && first !== second) found.second = t('newPassword.mismatch');
    setErrors(found);
    if (found.first || found.second) {
      (found.first ? firstRef : secondRef).current?.focus();
      return;
    }
    setSubmitting(true);
    try {
      await setNewPassword(first);
      queryClient.setQueryData<Me>(ME_KEY, { ...me, passwordChangeRequired: null } as Me);
      void queryClient.invalidateQueries({ queryKey: ME_KEY });
      toast.show({ type: 'success', message: t('newPassword.changed') });
      navigate(safeNext(next), { replace: true });
    } catch (error) {
      setSubmitting(false);
      if (error instanceof ApiError && error.code === SAME_PASSWORD) {
        setErrors({ first: t('newPassword.same') });
        firstRef.current?.focus();
      } else if (error instanceof ApiError && error.status === 400 && error.fieldError('newPassword')) {
        setErrors({ first: t('newPassword.length') });
        firstRef.current?.focus();
      } else if (!(error instanceof ApiError && error.status === 401)) {
        // A 401 is handled by the session watcher: back to sign-in, keeping `next`.
        setFailed(true);
      }
    }
  };

  return (
    <AuthCard title={t('newPassword.title')}>
      <p className={styles.sentence}>{sentence}</p>
      {failed && <MessageBanner type="error" className={styles.banner}>{t('newPassword.server')}</MessageBanner>}
      <form className={styles.form} noValidate onSubmit={onSubmit}>
        <input type="text" name="username" autoComplete="username" value={me.username} readOnly hidden />
        <TextField
          ref={firstRef}
          type={shown.first ? 'text' : 'password'}
          label={t('newPassword.newLabel')}
          helper={t('newPassword.lengthHelp')}
          value={first}
          onValueChange={setFirst}
          error={errors.first}
          readOnly={submitting}
          autoComplete="new-password"
          autoFocus
          trailing={<RevealButton shown={shown.first} onToggle={() => setShown((s) => ({ ...s, first: !s.first }))} />}
        />
        <TextField
          ref={secondRef}
          type={shown.second ? 'text' : 'password'}
          label={t('newPassword.confirmLabel')}
          value={second}
          onValueChange={setSecond}
          error={errors.second}
          readOnly={submitting}
          autoComplete="new-password"
          trailing={<RevealButton shown={shown.second} onToggle={() => setShown((s) => ({ ...s, second: !s.second }))} />}
        />
        <Button type="submit" variant="primary" loading={submitting} className={styles.submit}>{t('newPassword.save')}</Button>
        <Button
          variant="subtle"
          className={styles.secondary}
          disabled={submitting}
          onClick={() => {
            signOut().catch(() => toast.show({ type: 'error', message: t('shell.signOutFailed') }));
          }}
        >
          {t('newPassword.signOut')}
        </Button>
      </form>
    </AuthCard>
  );
}
