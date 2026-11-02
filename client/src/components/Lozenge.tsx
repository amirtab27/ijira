import { ChevronDown } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import { cx } from '../lib/cx';
import { DropdownMenu, type MenuEntry } from './DropdownMenu';
import styles from './Lozenge.module.css';
import { Spinner } from './Spinner';
import { useToast } from './Toast';
import { Tooltip } from './Tooltip';

/** Status colour comes from the category only, never from the column (P-07). */
export type StatusCategory = 'todo' | 'inProgress' | 'done';

export interface LozengeProps {
  category: StatusCategory;
  /** Status name as stored; uppercase is styling only. */
  children: string;
  className?: string;
}

export function Lozenge({ category, children, className }: LozengeProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const [truncated, setTruncated] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el) setTruncated(el.scrollWidth > el.clientWidth);
  }, [children]);
  const lozenge = (
    <span
      ref={ref}
      tabIndex={truncated ? 0 : undefined}
      className={cx(styles.lozenge, styles[category], className)}
    >
      {children}
    </span>
  );
  return truncated ? <Tooltip content={children}>{lozenge}</Tooltip> : lozenge;
}

export interface LozengeTransition {
  id: string;
  /** Transition name, not status name (WF-04). */
  name: string;
}

export interface InteractiveLozengeProps {
  category: StatusCategory;
  children: string;
  /** Only the transitions allowed to this user. */
  transitions: LozengeTransition[];
  /** A rejection leaves the old status in place and shows a toast. */
  onTransition: (transitionId: string) => Promise<void>;
  /** Overrides the default failure text, for example to name the work item. */
  failureMessage?: string;
}

/** Menu button that applies a transition (SC-04, item view). */
export function InteractiveLozenge({ category, children, transitions, onTransition, failureMessage }: InteractiveLozengeProps) {
  const [pending, setPending] = useState(false);
  const toast = useToast();
  const apply = async (id: string) => {
    setPending(true);
    try {
      await onTransition(id);
    } catch {
      toast.show({ type: 'error', message: failureMessage ?? t('lozenge.failed') });
    } finally {
      setPending(false);
    }
  };
  const items: MenuEntry[] = transitions.map((tr) => ({
    id: tr.id,
    label: tr.name,
    onSelect: () => void apply(tr.id),
  }));
  return (
    <DropdownMenu
      items={items}
      emptyLabel={t('lozenge.noTransitions')}
      trigger={
        <button
          type="button"
          className={cx(styles.lozenge, styles.interactive, styles[category])}
          aria-label={t('lozenge.changeStatus', { status: children })}
          aria-busy={pending || undefined}
          disabled={pending}
        >
          <span className={styles.text}>{children}</span>
          {pending ? <Spinner delayed={false} /> : <ChevronDown size={12} aria-hidden="true" />}
        </button>
      }
    />
  );
}
