import { SearchX, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { t } from '../i18n';
import { cx } from '../lib/cx';
import { Button } from './Button';
import styles from './EmptyState.module.css';

export interface EmptyStateProps {
  /** Lucide icon on a neutral circle; never an illustration (BR-03). */
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  variant?: 'page' | 'compact';
  className?: string;
}

export function EmptyState({ icon: Icon, title, description, action, variant = 'page', className }: EmptyStateProps) {
  return (
    <div className={cx(styles.root, variant === 'compact' && styles.compact, className)}>
      <span className={styles.circle}>
        <Icon aria-hidden="true" size={variant === 'compact' ? 16 : 20} />
      </span>
      <div className={styles.title}>{title}</div>
      {description && <p className={styles.description}>{description}</p>}
      {action}
    </div>
  );
}

/** Filters matched nothing, with "Clear filters". */
export function NoResults({ onClear }: { onClear: () => void }) {
  return (
    <EmptyState
      icon={SearchX}
      title={t('empty.noResultsTitle')}
      description={t('empty.noResults')}
      action={<Button onClick={onClear}>{t('common.clearFilters')}</Button>}
    />
  );
}
