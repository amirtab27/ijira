import { useEffect, useRef, type ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { PASSWORD_CHANGE_REQUIRED } from '../api/client';
import { newPasswordPath, signInPath } from '../app/next';
import { passwordChangeReason, useMe, type Me } from '../app/session';
import { Skeleton } from '../components';
import { t } from '../i18n';
import { PageErrorBoundary, PageState } from './PageState';
import styles from './Shell.module.css';
import { Sidebar } from './Sidebar';
import { useIsTablet, useSidebarPrefs } from './sidebarPrefs';
import { useTimeSettings } from '../pages/time/useTimeSettings';
import { TopBar } from './TopBar';
import { CreateProvider } from '../pages/workItem/CreateDialog';
import { ItemPanelHost } from './ItemPanelHost';

/** After a route change, focus the page's h1 so screen readers start at the new page. */
function useFocusHeadingOnNavigate(mainRef: React.RefObject<HTMLElement>) {
  const { pathname } = useLocation();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    mainRef.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
  }, [pathname, mainRef]);
}

export function ShellFrame({ me, children }: { me: Me | undefined; children: ReactNode }) {
  useTimeSettings(Boolean(me));
  const [prefs, updatePrefs] = useSidebarPrefs(me?.id);
  const tablet = useIsTablet();
  const mainRef = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  useFocusHeadingOnNavigate(mainRef);
  return (
    <CreateProvider>
    <div className={styles.frame}>
      <a href="#main" className={styles.skipLink}>{t('shell.skipLink')}</a>
      <TopBar me={me} />
      <div className={styles.body}>
        {me ? (
          <Sidebar prefs={prefs} onPrefsChange={updatePrefs} tablet={tablet} isAdmin={me.siteRole === 'admin'} />
        ) : (
          <div className={styles.sidebar} aria-busy="true">
            <Skeleton height="var(--size-control-default)" />
            <Skeleton height="var(--size-control-default)" />
            <Skeleton height="var(--size-control-default)" />
          </div>
        )}
        <main id="main" ref={mainRef} tabIndex={-1} className={styles.main}>
          {me ? <PageErrorBoundary resetKey={pathname}>{children}</PageErrorBoundary> : <AppLoading />}
        </main>
      </div>
      {me && <ItemPanelHost />}
    </div>
    </CreateProvider>
  );
}

function AppLoading() {
  return (
    <div className={styles.page} aria-busy="true">
      <span className="sr-only">{t('shell.loading')}</span>
      <Skeleton width="200px" height="var(--space-300)" />
      <Skeleton />
      <Skeleton />
      <Skeleton width="60%" />
    </div>
  );
}

/**
 * Guards every signed-in route. Signed out: to sign-in, keeping where the user was going
 * (NV-04). Password change due: to the new-password step, which every route redirects to (P-30).
 */
export function SignedInShell() {
  const me = useMe();
  const location = useLocation();
  const here = location.pathname + location.search;
  if (me.error?.status === 401) return <Navigate to={signInPath(here)} replace />;
  if (me.error?.code === PASSWORD_CHANGE_REQUIRED || passwordChangeReason(me.data)) {
    return <Navigate to={newPasswordPath(here)} replace />;
  }
  if (me.error) {
    return <ShellFrame me={undefined}><PageState kind="error" onRetry={() => void me.refetch()} /></ShellFrame>;
  }
  return <ShellFrame me={me.data}><Outlet /></ShellFrame>;
}
