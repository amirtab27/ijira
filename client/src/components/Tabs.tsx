import * as RT from '@radix-ui/react-tabs';
import { ChevronDown } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { t } from '../i18n';
import { Button } from './Button';
import { DropdownMenu } from './DropdownMenu';
import styles from './Tabs.module.css';

export interface ContentTab {
  id: string;
  label: string;
  content: ReactNode;
}

export interface ContentTabsProps {
  tabs: ContentTab[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (id: string) => void;
  'aria-label'?: string;
}

/** Tab pattern: arrows move, Home and End. Used for Activity: All, Comments, History, Work log. */
export function ContentTabs({ tabs, value, defaultValue, onValueChange, 'aria-label': ariaLabel }: ContentTabsProps) {
  return (
    <RT.Root value={value} defaultValue={defaultValue ?? tabs[0]?.id} onValueChange={onValueChange}>
      <RT.List className={styles.list} aria-label={ariaLabel}>
        {tabs.map((tab) => (
          <RT.Trigger key={tab.id} value={tab.id} className={styles.tab}>{tab.label}</RT.Trigger>
        ))}
      </RT.List>
      {tabs.map((tab) => (
        <RT.Content key={tab.id} value={tab.id} className={styles.panel}>{tab.content}</RT.Content>
      ))}
    </RT.Root>
  );
}

export interface PageTab {
  id: string;
  label: string;
  to: string;
}

export interface PageTabsProps {
  tabs: PageTab[];
  'aria-label': string;
  /** Marks a tab current when its URL alone can't, as /for-you showing Assigned to me. */
  activeId?: string;
  priorityId?: string;
}

/** Links with URLs in a nav (NV-04); those that don't fit move into a "More" menu (SP-05). */
export function PageTabs({ tabs, 'aria-label': ariaLabel, activeId, priorityId }: PageTabsProps) {
  const navRef = useRef<HTMLElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(tabs.length);
  const navigate = useNavigate();
  const { pathname } = useLocation();

  useLayoutEffect(() => {
    const nav = navRef.current;
    const measure = measureRef.current;
    if (!nav || !measure) return undefined;
    const recalc = () => {
      const available = nav.clientWidth;
      const widths = Array.from(measure.children, (c) => (c as HTMLElement).offsetWidth);
      // The last measured child is the More button.
      const moreWidth = widths.pop() ?? 0;
      const total = widths.reduce((a, b) => a + b, 0);
      if (total <= available) {
        setFit(tabs.length);
        return;
      }
      let used = moreWidth;
      let count = 0;
      const priority = tabs.findIndex(t => t.id === priorityId);
      if (priority >= 0) {
        used += widths[priority];
        count++;
      }
      for (const [index, w] of widths.entries()) {
        if (index === priority) continue;
        if (used + w > available) break;
        used += w;
        count += 1;
      }
      setFit(count);
    };
    recalc();
    const observer = new ResizeObserver(recalc);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [tabs, priorityId]);

  const ordered = [...tabs];
  const pin = ordered.findIndex(t => t.id === priorityId);
  if (pin >= fit && fit > 0) ordered.splice(fit - 1, 0, ...ordered.splice(pin, 1));
  const visible = ordered.slice(0, fit);
  const overflow = ordered.slice(fit);
  const overflowActive = overflow.some((tab) => (activeId === undefined ? tab.to === pathname : tab.id === activeId));

  return (
    <nav ref={navRef} aria-label={ariaLabel} className={styles.pageNav}>
      <div ref={measureRef} className={styles.measure} aria-hidden="true">
        {tabs.map((tab) => <span key={tab.id} className={styles.tab}>{tab.label}</span>)}
        <span className={styles.tab}>{t('tabs.more')}</span>
      </div>
      <ul className={styles.list}>
        {visible.map((tab) => (
          <li key={tab.id}>
            {activeId === undefined ? (
              <NavLink to={tab.to} className={styles.tab} end>{tab.label}</NavLink>
            ) : (
              <Link to={tab.to} className={styles.tab} aria-current={tab.id === activeId ? 'page' : undefined}>{tab.label}</Link>
            )}
          </li>
        ))}
        {overflow.length > 0 && (
          <li>
            <DropdownMenu
              items={overflow.map((tab) => ({ id: tab.id, label: tab.label, onSelect: () => navigate(tab.to) }))}
              trigger={
                <Button variant="subtle" data-active={overflowActive || undefined} className={styles.more}>
                  {t('tabs.more')}
                  <ChevronDown size={16} aria-hidden="true" />
                </Button>
              }
            />
          </li>
        )}
      </ul>
    </nav>
  );
}

