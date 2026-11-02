import { CircleX, SearchX, ShieldAlert } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { usePageTitle } from '../app/session';
import { Button, EmptyState } from '../components';
import { t } from '../i18n';
import styles from './Shell.module.css';

export type PageStateKind = 'notFound' | 'denied' | 'error';

const CONTENT = {
  notFound: { icon: SearchX, title: 'shell.notFoundTitle', body: 'shell.notFoundBody' },
  denied: { icon: ShieldAlert, title: 'shell.deniedTitle', body: 'shell.deniedBody' },
  error: { icon: CircleX, title: 'shell.errorTitle', body: 'shell.errorBody' },
} as const;

/** Not found, permission denied and server error pages, inside the shell (shell.md section 7). */
export function PageState({ kind, onRetry, site }: { kind: PageStateKind; onRetry?: () => void; /** Site settings pages: ask a site admin, not a space admin. */ site?: boolean }) {
  const navigate = useNavigate();
  const content = kind === 'denied' && site ? { ...CONTENT.denied, body: 'shell.deniedBodySite' as const } : CONTENT[kind];
  usePageTitle(t(content.title));
  const action =
    kind === 'error' ? (
      <Button variant="primary" onClick={onRetry ?? (() => window.location.reload())}>{t('common.retry')}</Button>
    ) : (
      <Button variant="primary" onClick={() => navigate('/for-you')}>{t('shell.goForYou')}</Button>
    );
  return (
    <div className={styles.page}>
      <h1 tabIndex={-1} className="sr-only">{t(content.title)}</h1>
      <EmptyState icon={content.icon} title={t(content.title)} description={t(content.body)} action={action} />
    </div>
  );
}

/** Picks the page state for a failed main load: 404, 403 or anything else. */
export function pageStateFor(error: unknown): PageStateKind {
  if (error instanceof ApiError && error.status === 404) return 'notFound';
  if (error instanceof ApiError && error.status === 403) return 'denied';
  return 'error';
}

interface BoundaryProps {
  /** Changing it clears a caught error, so navigating away recovers. */
  resetKey: string;
  children: ReactNode;
}

/** Catches a render crash and shows the server error page. */
export class PageErrorBoundary extends Component<BoundaryProps, { failed: boolean; key: string }> {
  state = { failed: false, key: this.props.resetKey };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: BoundaryProps, state: { failed: boolean; key: string }) {
    return props.resetKey === state.key ? null : { failed: false, key: props.resetKey };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  render() {
    return this.state.failed ? <PageState kind="error" onRetry={() => this.setState({ failed: false })} /> : this.props.children;
  }
}
