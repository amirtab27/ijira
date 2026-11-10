import { Ellipsis } from 'lucide-react';
import { Fragment, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { t } from '../i18n';
import { Button } from './Button';
import styles from './Breadcrumbs.module.css';
import { DropdownMenu } from './DropdownMenu';

export interface Crumb {
  label: string;
  /** Omit on the current page. */
  to?: string;
}

/** Spaces / Space / Parent / Key. Middle items collapse into a "…" menu when narrow. */
export function Breadcrumbs({ items, 'aria-label': ariaLabel }: { items: Crumb[]; /** Distinguishes a second trail on the page, such as the one in a side panel. */ 'aria-label'?: string }) {
  const listRef = useRef<HTMLOListElement>(null);
  const fullWidth = useRef(0);
  const [collapsed, setCollapsed] = useState(false);
  const navigate = useNavigate();

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return undefined;
    const check = () => {
      if (list.scrollWidth > list.clientWidth) {
        fullWidth.current = Math.max(fullWidth.current, list.scrollWidth);
        setCollapsed(true);
      } else if (list.clientWidth >= fullWidth.current) {
        setCollapsed(false);
      }
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(list);
    return () => observer.disconnect();
  }, [items]);

  const canCollapse = collapsed && items.length > 2;
  const middle = canCollapse ? items.slice(1, -1) : [];
  const shown = canCollapse ? [items[0], null, items[items.length - 1]] : items;

  return (
    <nav aria-label={ariaLabel ?? t('breadcrumb.label')}>
      <ol ref={listRef} className={styles.list}>
        {shown.map((item, i) => (
          <Fragment key={item ? item.label : 'collapsed'}>
            {i > 0 && <li aria-hidden="true" className={styles.separator}>/</li>}
            <li className={styles.item}>
              {item === null ? (
                <DropdownMenu
                  items={middle.map((m) => ({ id: m.label, label: m.label, onSelect: () => { if (m.to) navigate(m.to); } }))}
                  trigger={<Button variant="icon" size="compact" label={t('breadcrumb.collapsed')} icon={<Ellipsis size={16} aria-hidden="true" />} />}
                />
              ) : i === shown.length - 1 || !item.to ? (
                <span aria-current={i === shown.length - 1 ? 'page' : undefined}>{item.label}</span>
              ) : (
                <Link to={item.to}>{item.label}</Link>
              )}
            </li>
          </Fragment>
        ))}
      </ol>
    </nav>
  );
}
