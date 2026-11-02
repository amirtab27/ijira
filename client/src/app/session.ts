import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api, ApiError, setSessionHandlers, unwrap, type ApiSchemas } from '../api/client';
import { shouldRetry } from '../api/queryClient';
import { t } from '../i18n';
import { tabTitle } from '../lib/format';
import { newPasswordPath, signInPath } from './next';

export type Me = ApiSchemas['UserDto'];
export const ME_KEY = ['me'] as const;
const PUBLIC_SETTINGS_KEY = ['settings', 'public'] as const;

export function useMe() {
  return useQuery<Me, ApiError>({
    queryKey: ME_KEY,
    queryFn: () => unwrap(api.GET('/api/v1/me')),
    retry: shouldRetry,
    staleTime: 5 * 60_000,
  });
}

export type PasswordChangeReason = 'new_account' | 'reset';

/**
 * Whether the user must set a new password, and why (P-30).
 * Bridge: BE-1R adds `passwordChangeRequired` to UserDto; until the regenerated contract has it,
 * the field is read defensively. Replace with `user.passwordChangeRequired` once it lands.
 */
export function passwordChangeReason(user: Me | undefined): PasswordChangeReason | 'unknown' | null {
  const value = (user as { passwordChangeRequired?: unknown } | undefined)?.passwordChangeRequired;
  if (value === 'new_account' || value === 'reset') return value;
  return value ? 'unknown' : null;
}

/** The product name setting (BR-01), with the resource default while it loads or if it fails. */
export function useProductName(): string {
  const { data } = useQuery({
    queryKey: PUBLIC_SETTINGS_KEY,
    queryFn: () => unwrap(api.GET('/api/v1/settings/public')),
    staleTime: Infinity,
    retry: shouldRetry,
  });
  return data?.productName ?? t('product.defaultName');
}

/** Sets the tab title to "{page} – {productName}" (BR-01). */
export function usePageTitle(page: string): void {
  const productName = useProductName();
  useEffect(() => {
    document.title = tabTitle(page, productName);
  }, [page, productName]);
}

/** Ends the session and forgets everything cached for the user. Throws if the call fails. */
export function useSignOut() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useCallback(async () => {
    await unwrap(api.POST('/api/v1/auth/sign-out'));
    clearSession(queryClient);
    navigate('/signin', { replace: true });
  }, [queryClient, navigate]);
}

export function clearSession(queryClient: QueryClient): void {
  // Keep the public settings, which don't depend on who is signed in.
  queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== PUBLIC_SETTINGS_KEY[0] });
}

/** Where to come back to: the current page, or the `next` already carried by a sign-in page. */
function currentNext(pathname: string, search: string): string {
  if (pathname.startsWith('/signin')) return new URLSearchParams(search).get('next') ?? '';
  return pathname + search;
}

/**
 * Connects the API client's session signals to navigation. A 401 after sign-in means the
 * session ended, such as by the 8 h idle timeout (N-SEC); a 401 before it is left to the
 * route guard, which sends the user to sign-in without the "session ended" message.
 */
export function SessionWatcher() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const here = useRef(location);
  here.current = location;
  useEffect(() => {
    setSessionHandlers({
      onUnauthorized: () => {
        if (!queryClient.getQueryData(ME_KEY)) return;
        const next = currentNext(here.current.pathname, here.current.search);
        clearSession(queryClient);
        navigate(signInPath(next, 'expired'), { replace: true });
      },
      onPasswordChangeRequired: () => {
        if (here.current.pathname === '/signin/new-password') return;
        void queryClient.invalidateQueries({ queryKey: ME_KEY });
        navigate(newPasswordPath(currentNext(here.current.pathname, here.current.search)), { replace: true });
      },
    });
    return () => setSessionHandlers({});
  }, [queryClient, navigate]);
  return null;
}
