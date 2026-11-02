import { t } from '../i18n';
import { cx } from '../lib/cx';
import styles from './Spinner.module.css';

export interface SpinnerProps {
  size?: 16 | 24;
  /** Appears after 200 ms to avoid flicker. Turn off inside a button, where the wait is known. */
  delayed?: boolean;
  className?: string;
}

export function Spinner({ size = 16, delayed = true, className }: SpinnerProps) {
  return (
    <span
      role="status"
      className={cx(styles.spinner, size === 24 && styles.large, delayed && styles.delayed, className)}
    >
      <span className="sr-only">{t('common.loading')}</span>
    </span>
  );
}

export interface SkeletonProps {
  width?: string;
  height?: string;
  round?: boolean;
  className?: string;
}

/** Placeholder shape. Purely visual; give the loading region its own aria-busy. */
export function Skeleton({ width = '100%', height = 'var(--space-200)', round, className }: SkeletonProps) {
  return (
    <span
      aria-hidden="true"
      className={cx(styles.skeleton, round && styles.round, className)}
      style={{ width, height }}
    />
  );
}
