import * as RM from '@radix-ui/react-dropdown-menu';
import { Check, ChevronRight } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { t } from '../i18n';
import { cx } from '../lib/cx';
import styles from './DropdownMenu.module.css';
import { Skeleton } from './Spinner';
import { usePortalContainer } from '../lib/portal';

export type MenuEntry =
  | {
      id: string;
      type?: 'item';
      label: string;
      icon?: ReactNode;
      description?: string;
      checked?: boolean;
      disabled?: boolean;
      destructive?: boolean;
      onSelect?: () => void;
      /** Makes this item open a submenu. */
      items?: MenuEntry[];
    }
  | { id: string; type: 'heading'; label: string }
  | { id: string; type: 'divider' };

export interface DropdownMenuProps {
  /** One focusable element that accepts a ref. */
  trigger: ReactNode;
  items: MenuEntry[];
  loading?: boolean;
  emptyLabel?: string;
  /** Controlled open state, so the `.` shortcut can open the menu (N-KEYS). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: 'start' | 'center' | 'end';
  /** Non-interactive content above the items, such as the signed-in user. */
  header?: ReactNode;
}

/** The first item takes focus on open, however the menu was opened (components.md, DEF-010). */
function FocusFirstItem() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const timer = setTimeout(() => {
      const menu = ref.current?.closest<HTMLElement>('[role="menu"]');
      menu?.querySelector<HTMLElement>('[role^="menuitem"]:not([data-disabled])')?.focus();
    }, 0);
    return () => clearTimeout(timer);
  }, []);
  return <span ref={ref} hidden />;
}

function Entries({ items }: { items: MenuEntry[] }) {
  const container = usePortalContainer();
  return (
    <>
      {items.map((entry) => {
        if (entry.type === 'divider') return <RM.Separator key={entry.id} className={styles.divider} />;
        if (entry.type === 'heading') return <RM.Label key={entry.id} className={styles.heading}>{entry.label}</RM.Label>;
        const body = (
          <>
            {entry.icon && <span className={styles.icon}>{entry.icon}</span>}
            <span className={styles.body}>
              <span>{entry.label}</span>
              {entry.description && <span className={styles.description}>{entry.description}</span>}
            </span>
          </>
        );
        const itemClass = cx(styles.item, entry.destructive && styles.destructive);
        if (entry.items) {
          return (
            <RM.Sub key={entry.id}>
              <RM.SubTrigger className={itemClass} disabled={entry.disabled}>
                {body}
                <ChevronRight size={16} aria-hidden="true" className={styles.end} />
              </RM.SubTrigger>
              <RM.Portal container={container}>
                <RM.SubContent className={styles.menu} sideOffset={4} collisionBoundary={container ?? undefined} collisionPadding={8}>
                  <Entries items={entry.items} />
                </RM.SubContent>
              </RM.Portal>
            </RM.Sub>
          );
        }
        if (entry.checked !== undefined) {
          return (
            <RM.CheckboxItem
              key={entry.id}
              className={itemClass}
              checked={entry.checked}
              disabled={entry.disabled}
              onSelect={entry.onSelect}
            >
              {body}
              <RM.ItemIndicator className={styles.end}><Check size={16} aria-hidden="true" /></RM.ItemIndicator>
            </RM.CheckboxItem>
          );
        }
        return (
          <RM.Item key={entry.id} className={itemClass} disabled={entry.disabled} onSelect={entry.onSelect}>
            {body}
          </RM.Item>
        );
      })}
    </>
  );
}

/** WAI-ARIA menu: arrows, Home, End, typing to jump; Esc returns focus to the trigger. */
export function DropdownMenu({ trigger, items, loading, emptyLabel, open, onOpenChange, align = 'start', header }: DropdownMenuProps) {
  // Inside a dialog the menu renders inside it, so the dialog's overlay and focus trap don't swallow it (DEF-008).
  const container = usePortalContainer();
  return (
    <RM.Root open={open} onOpenChange={onOpenChange}>
      <RM.Trigger asChild>{trigger}</RM.Trigger>
      <RM.Portal container={container}>
        <RM.Content className={styles.menu} align={align} sideOffset={4} collisionBoundary={container ?? undefined} collisionPadding={8} aria-busy={loading || undefined}
        >
          <FocusFirstItem />
          {header && <RM.Label className={styles.header}>{header}</RM.Label>}
          {loading ? (
            <div className={styles.loading}>
              <Skeleton /><Skeleton /><Skeleton />
            </div>
          ) : items.length === 0 ? (
            <div className={styles.empty}>{emptyLabel ?? t('menu.empty')}</div>
          ) : (
            <Entries items={items} />
          )}
        </RM.Content>
      </RM.Portal>
    </RM.Root>
  );
}
