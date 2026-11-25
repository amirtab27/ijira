import { PanelLeftClose, PanelLeftOpen, SlidersHorizontal, User, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Button, Checkbox, Popover, Tooltip } from '../components';
import { t, type StringKey } from '../i18n';
import { cx } from '../lib/cx';
import styles from './Shell.module.css';
import { SIDEBAR_WIDTH, type SidebarPrefs } from './sidebarPrefs';
import { DashboardsFlyout, FiltersFlyout, RecentFlyout, StarredFlyout } from './FiltersFlyout';
import { SpacesSection } from './SpacesSection';

const RESIZE_STEP = 16;

interface NavItem {
  id: string;
  label: StringKey;
  icon: LucideIcon;
  to: string;
  /** Can be hidden through Customize sidebar. */
  optional?: boolean;
}

/**
 * Items present in this build so far (shell.md section 2): Recent and Starred arrive with
 * FE-6, Spaces and More spaces with FE-3, Filters in Phase 2. Nothing is rendered disabled.
 */
const ITEMS: NavItem[] = [{ id: 'forYou', label: 'sidebar.forYou', icon: User, to: '/for-you' }];

export interface SidebarProps {
  prefs: SidebarPrefs;
  onPrefsChange: (change: Partial<SidebarPrefs>) => void;
  /** Tablet: collapsed unless opened as an overlay; nothing is saved. */
  tablet: boolean;
  isAdmin?: boolean;
}

export function Sidebar({ prefs, onPrefsChange, tablet, isAdmin = false }: SidebarProps) {
  const [overlayOpen, setOverlayOpen] = useState(false);
  const { pathname } = useLocation();
  const ref = useRef<HTMLElement>(null);
  const collapsed = tablet ? !overlayOpen : prefs.collapsed;
  const optional: Array<{ id: string; label: StringKey }> = [{ id: 'recent', label: 'sidebar.recent' }, { id: 'starred', label: 'sidebar.starred' }, { id: 'filters', label: 'sidebar.filters' }, { id: 'dashboards', label: 'sidebar.dashboards' }];
  const show = (id: string) => !prefs.hidden.includes(id);
  const visible = ITEMS.filter((item) => !prefs.hidden.includes(item.id));

  // Tablet overlay closes on navigation, outside click and Esc.
  useEffect(() => setOverlayOpen(false), [pathname]);
  useEffect(() => {
    if (!tablet || !overlayOpen) return undefined;
    const onPointer = (e: globalThis.PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOverlayOpen(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setOverlayOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [tablet, overlayOpen]);

  const toggle = () => {
    if (tablet) setOverlayOpen((open) => !open);
    else onPrefsChange({ collapsed: !prefs.collapsed });
  };

  const clamp = (n: number) => Math.min(SIDEBAR_WIDTH.max, Math.max(SIDEBAR_WIDTH.min, n));
  const startResize = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    const left = ref.current?.getBoundingClientRect().left ?? 0;
    const move = (ev: globalThis.PointerEvent) => onPrefsChange({ width: clamp(ev.clientX - left) });
    const stop = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', stop);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', stop);
  };
  const resizeKeys = (e: KeyboardEvent) => {
    const changes: Record<string, number> = {
      ArrowLeft: prefs.width - RESIZE_STEP,
      ArrowRight: prefs.width + RESIZE_STEP,
      Home: SIDEBAR_WIDTH.min,
      End: SIDEBAR_WIDTH.max,
    };
    if (!(e.key in changes)) return;
    e.preventDefault();
    onPrefsChange({ width: clamp(changes[e.key]) });
  };

  const width = collapsed ? undefined : tablet ? SIDEBAR_WIDTH.default : prefs.width;
  const toggleLabel = t(collapsed ? 'shell.expand' : 'shell.collapse');
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;

  return (
    <nav
      ref={ref}
      aria-label={t('shell.mainNav')}
      className={cx(styles.sidebar, collapsed && styles.collapsed, tablet && overlayOpen && styles.overlay)}
      style={width ? { width } : undefined}
    >
      <div className={styles.navScroll}>
      <ul className={styles.navList}>
        {visible.map((item) => {
          const label = t(item.label);
          const link = (
            <NavLink to={item.to} className={styles.navItem} aria-label={collapsed ? label : undefined}>
              <item.icon size={20} aria-hidden="true" className={styles.navIcon} />
              {!collapsed && <span className={styles.navText}>{label}</span>}
            </NavLink>
          );
          return (
            <li key={item.id}>
              {collapsed ? <Tooltip content={label} side="right">{link}</Tooltip> : link}
            </li>
          );
        })}
      </ul>
      <ul className={styles.navList}>
        {show('recent') && <li><RecentFlyout collapsed={collapsed} /></li>}
        {show('starred') && <li><StarredFlyout collapsed={collapsed} /></li>}
        {show('filters') && <li><FiltersFlyout collapsed={collapsed} /></li>}
        {show('dashboards') && <li><DashboardsFlyout collapsed={collapsed} /></li>}
      </ul>
      <SpacesSection collapsed={collapsed} isAdmin={isAdmin} expanded={prefs.expanded} onExpandedChange={(expanded) => onPrefsChange({ expanded })} />
      </div>
      <div className={styles.sidebarFooter}>
        {optional.length > 0 && (
          <Popover
            aria-label={t('shell.customize')}
            trigger={
              collapsed ? (
                <Button variant="icon" size="compact" label={t('shell.customize')} icon={<SlidersHorizontal size={20} aria-hidden="true" />} />
              ) : (
                <button type="button" className={cx(styles.navItem, styles.footerRow)}>
                  <SlidersHorizontal size={20} aria-hidden="true" className={styles.navIcon} />
                  <span className={styles.navText}>{t('shell.customize')}</span>
                </button>
              )
            }
          >
            <div className={styles.customize}>
              <div className={styles.customizeTitle}>{t('shell.customize')}</div>
              {optional.map((item) => (
                <Checkbox
                  key={item.id}
                  label={t(item.label)}
                  checked={!prefs.hidden.includes(item.id)}
                  onCheckedChange={(on) =>
                    onPrefsChange({ hidden: on ? prefs.hidden.filter((h) => h !== item.id) : [...prefs.hidden, item.id] })
                  }
                />
              ))}
            </div>
          </Popover>
        )}
        <Button
          variant="icon"
          size="compact"
          className={styles.collapseButton}
          label={toggleLabel}
          aria-expanded={!collapsed}
          icon={<ToggleIcon size={20} aria-hidden="true" />}
          onClick={toggle}
        />
      </div>
      {!collapsed && !tablet && (
        <div
          role="separator"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label={t('shell.resize')}
          aria-valuemin={SIDEBAR_WIDTH.min}
          aria-valuemax={SIDEBAR_WIDTH.max}
          aria-valuenow={prefs.width}
          className={styles.resize}
          onPointerDown={startResize}
          onKeyDown={resizeKeys}
          onDoubleClick={() => onPrefsChange({ width: SIDEBAR_WIDTH.default })}
        />
      )}
    </nav>
  );
}
