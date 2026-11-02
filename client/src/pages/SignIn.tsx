import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError, unwrap } from '../api/client';
import { newPasswordPath, safeNext } from '../app/next';
import { ME_KEY, passwordChangeReason, useMe, usePageTitle, useProductName } from '../app/session';
import { Button, MessageBanner, TextField } from '../components';
import { t, type StringKey } from '../i18n';
import { AuthCard, authStyles as styles, RevealButton } from './AuthCard';

type Banner = { type: 'error' | 'information'; key: StringKey } | null;

/** /signin (US-01). One field takes username or email; failures never say which part was wrong. */
export function SignIn() {
  const [params, setParams] = useSearchParams();
  const next = params.get('next');
  const productName = useProductName();
  usePageTitle(t('signIn.page'));
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const me = useMe();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [errors, setErrors] = useState<{ identifier?: string; password?: string }>({});
  const [banner, setBanner] = useState<Banner>(
    params.get('reason') === 'expired' ? { type: 'information', key: 'signIn.expired' } : null,
  );
  const [submitting, setSubmitting] = useState(false);
  const identifierRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  // Already signed in: straight on (or to the new-password step).
  if (me.data && !submitting) {
    return <Navigate to={passwordChangeReason(me.data) ? newPasswordPath(next) : safeNext(next)} replace />;
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setShown(false);
    setBanner(null);
    if (params.has('reason')) {
      const kept = new URLSearchParams(params);
      kept.delete('reason');
      setParams(kept, { replace: true });
    }
    const id = identifier.trim();
    const found = {
      identifier: id ? undefined : t('signIn.identifierRequired'),
      password: password ? undefined : t('signIn.passwordRequired'),
    };
    setErrors(found);
    if (found.identifier || found.password) {
      (found.identifier ? identifierRef : passwordRef).current?.focus();
      return;
    }
    setSubmitting(true);
    try {
      const user = await unwrap(api.POST('/api/v1/auth/sign-in', { body: { identifier: id, password } }));
      queryClient.setQueryData(ME_KEY, user);
      navigate(passwordChangeReason(user) ? newPasswordPath(next) : safeNext(next), { replace: true });
    } catch (error) {
      setSubmitting(false);
      const status = error instanceof ApiError ? error.status : 0;
      if (status === 401) {
        setBanner({ type: 'error', key: 'signIn.wrong' });
        setPassword('');
        passwordRef.current?.focus();
      } else if (status === 429) {
        setBanner({ type: 'error', key: 'signIn.tooMany' });
      } else {
        setBanner({ type: 'error', key: 'signIn.server' });
      }
    }
  };

  return (
    <AuthCard title={t('signIn.title', { productName })}>
      {banner && <MessageBanner type={banner.type} className={styles.banner}>{t(banner.key)}</MessageBanner>}
      <form className={styles.form} noValidate onSubmit={onSubmit}>
        <TextField
          ref={identifierRef}
          label={t('signIn.identifier')}
          value={identifier}
          onValueChange={setIdentifier}
          error={errors.identifier}
          readOnly={submitting}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus
        />
        <TextField
          ref={passwordRef}
          type={shown ? 'text' : 'password'}
          label={t('signIn.password')}
          value={password}
          onValueChange={setPassword}
          error={errors.password}
          readOnly={submitting}
          autoComplete="current-password"
          trailing={<RevealButton shown={shown} onToggle={() => setShown((s) => !s)} />}
        />
        <Button type="submit" variant="primary" loading={submitting} className={styles.submit}>
          {t('signIn.submit')}
        </Button>
      </form>
      <p className={styles.help}>{t('signIn.help')}</p>
    </AuthCard>
  );
}
