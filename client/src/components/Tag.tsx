import { X } from 'lucide-react';
import type { MouseEventHandler } from 'react';
import { Link } from 'react-router-dom';
import { t } from '../i18n';
import { cx } from '../lib/cx';
import styles from './Tag.module.css';

export interface TagProps {
  children: string;
  /** Epic colour, from the epic's data (SC-04, SC-12). */
  color?: string;
  /** Link form. */
  to?: string;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  onRemove?: () => void;
  className?: string;
}

export function Tag({ children, color, to, onClick, onRemove, className }: TagProps) {
  const style = color ? { background: color, color: 'var(--color-text-inverse)' } : undefined;
  let text = <span className={styles.text}>{children}</span>;
  if (to) text = <Link className={styles.link} style={style} to={to}>{children}</Link>;
  else if (onClick) text = <button type="button" className={styles.link} style={style} onClick={onClick}>{children}</button>;
  return (
    <span className={cx(styles.tag, className)} style={style}>
      {text}
      {onRemove && (
        <button
          type="button"
          className={styles.remove}
          style={style}
          aria-label={t('tag.remove', { label: children })}
          onClick={onRemove}
        >
          <X size={12} aria-hidden="true" />
        </button>
      )}
    </span>
  );
}
