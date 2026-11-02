const DEFAULT_DESTINATION = '/for-you';

/**
 * The `next` parameter, or For you if it isn't a safe in-app path (N-SEC: no open redirect).
 * Must start with one `/`, not `//` or `/\`, carry no scheme, and not lead back to sign-in.
 */
export function safeNext(raw: string | null | undefined): string {
  if (!raw) return DEFAULT_DESTINATION;
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return DEFAULT_DESTINATION;
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw) || /[\u0000-\u001f]/.test(raw)) return DEFAULT_DESTINATION;
  const path = raw.split(/[?#]/)[0];
  if (path === '/signin' || path.startsWith('/signin/')) return DEFAULT_DESTINATION;
  return raw;
}

/** `/signin` with `next` and an optional reason, for a redirect. */
export function signInPath(next?: string | null, reason?: 'expired'): string {
  const params = new URLSearchParams();
  if (next && safeNext(next) === next && (reason || next !== DEFAULT_DESTINATION)) params.set('next', next);
  if (reason) params.set('reason', reason);
  const query = params.toString();
  return query ? `/signin?${query}` : '/signin';
}

export function newPasswordPath(next?: string | null): string {
  return next && safeNext(next) === next ? `/signin/new-password?next=${encodeURIComponent(next)}` : '/signin/new-password';
}
