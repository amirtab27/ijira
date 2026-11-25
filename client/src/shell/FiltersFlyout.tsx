import { useQuery } from '@tanstack/react-query';
import { Clock, LayoutDashboard, ListFilter, Plus, Star, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, unwrap } from '../api/client';
import { Button, Popover, Skeleton, Tag, Tooltip } from '../components';
import { DashboardDialog } from '../pages/dashboards/dialogs';
import { useDashboardFlyout, useInvalidateDashboards } from '../pages/dashboards/data';
import { t, type StringKey } from '../i18n';
import { WorkTypeTile } from '../pages/spaces/shared';
import { itemUrl } from '../pages/workItem/data';
import styles from './Shell.module.css';

/** A sidebar flyout (shell.md 4.3): a row that opens a small list, with a "View all" link. */
function Flyout({ icon: Icon, label, collapsed, children }: { icon: LucideIcon; label: string; collapsed: boolean; children: (state: { open: boolean; close: () => void }) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const trigger = collapsed
    ? <Button variant="icon" size="compact" label={label} aria-haspopup="dialog" aria-expanded={open} icon={<Icon size={20} aria-hidden="true" />} />
    : (
      <button type="button" className={styles.navItem} aria-haspopup="dialog" aria-expanded={open}>
        <Icon size={20} aria-hidden="true" className={styles.navIcon} />
        <span className={styles.navText}>{label}</span>
      </button>
    );
  return (
    <Popover open={open} onOpenChange={setOpen} aria-label={label} trigger={collapsed ? <Tooltip content={label} side="right">{trigger}</Tooltip> : trigger}>
      <div className={styles.flyout}>{children({ open, close: () => setOpen(false) })}</div>
    </Popover>
  );
}

/** The "View all" link, set apart from the list by a rule. */
function FlyFooter({ to, close, children }: { to: string; close: () => void; children: ReactNode }) {
  return <div className={styles.flyFooter}><Link className={styles.flyRow} to={to} onClick={close}>{children}</Link></div>;
}

function ListState({ query, empty, emptyKey }: { query: { isPending: boolean; isError: boolean; isSuccess: boolean; refetch: () => unknown }; empty: boolean; emptyKey: StringKey }) {
  return (
    <>
      {query.isPending && <div className={styles.flySkeleton} aria-busy="true"><Skeleton height="20px" /><Skeleton height="20px" /><Skeleton height="20px" /></div>}
      {query.isError && <p className={styles.flyNote}>{t('sidebar.filtersFailed')} <button type="button" className={styles.linkButton} onClick={() => void query.refetch()}>{t('common.retry')}</button></p>}
      {query.isSuccess && empty && <p className={styles.flyNote}>{t(emptyKey)}</p>}
    </>
  );
}

/** The user's starred filters, and a link to all of them. */
export function FiltersFlyout({ collapsed }: { collapsed: boolean }) {
  return (
    <Flyout icon={ListFilter} label={t('sidebar.filters')} collapsed={collapsed}>
      {({ open, close }) => <FiltersBody open={open} close={close} />}
    </Flyout>
  );
}
function FiltersBody({ open, close }: { open: boolean; close: () => void }) {
  const list = useQuery({ queryKey: ['filters', 'flyout'], enabled: open, queryFn: () => unwrap(api.GET('/api/v1/filters', { params: { query: { tab: 'starred', limit: 8 } } })), retry: false });
  return (
    <>
      <ListState query={list} empty={list.data?.items.length === 0} emptyKey="sidebar.filtersEmpty" />
      {list.data?.items.map((f) => <Link key={f.id} className={styles.flyRow} to={`/search?filter=${f.id}`} onClick={close} title={f.name}><span className={styles.flyText}>{f.name}</span></Link>)}
      <FlyFooter to="/filters" close={close}>{t('sidebar.viewAllFilters')}</FlyFooter>
    </>
  );
}

/** Up to 8 recently viewed work items, newest first. */
export function RecentFlyout({ collapsed }: { collapsed: boolean }) {
  return (
    <Flyout icon={Clock} label={t('sidebar.recent')} collapsed={collapsed}>
      {({ open, close }) => <RecentBody open={open} close={close} />}
    </Flyout>
  );
}
function RecentBody({ open, close }: { open: boolean; close: () => void }) {
  const list = useQuery({ queryKey: ['sidebar', 'recent'], enabled: open, staleTime: 0, queryFn: () => unwrap(api.GET('/api/v1/me/recent-items', { params: { query: { limit: 8 } } })), retry: false });
  const items = list.data?.items ?? [];
  return (
    <>
      <ListState query={list} empty={items.length === 0} emptyKey="sidebar.recentEmpty" />
      {items.map((i) => (
        <Link key={i.key} className={styles.flyRow} to={itemUrl(i.key)} onClick={close} title={i.summary}>
          <WorkTypeTile icon={i.workType.icon as never} color={i.workType.color as never} label={i.workType.name} />
          <span className={styles.flyKey}>{i.key}</span>
          <span className={styles.flyText}>{i.summary}</span>
        </Link>
      ))}
      <FlyFooter to="/for-you/recent" close={close}>{t('sidebar.viewAll')}</FlyFooter>
    </>
  );
}

/** Starred spaces, boards and filters, grouped. */
export function StarredFlyout({ collapsed }: { collapsed: boolean }) {
  return (
    <Flyout icon={Star} label={t('sidebar.starred')} collapsed={collapsed}>
      {({ open, close }) => <StarredBody open={open} close={close} />}
    </Flyout>
  );
}
function StarredBody({ open, close }: { open: boolean; close: () => void }) {
  const list = useQuery({ queryKey: ['sidebar', 'starred'], enabled: open, staleTime: 0, queryFn: () => unwrap(api.GET('/api/v1/me/stars')), retry: false });
  const items = list.data?.items ?? [];
  const group = (kind: string, heading: StringKey, to: (s: (typeof items)[number]) => string) => {
    const rows = items.filter((s) => s.kind === kind);
    if (rows.length === 0) return null;
    return (
      <section key={kind} className={styles.flySection} aria-label={t(heading)}>
        <div className={styles.flyHeading}>{t(heading)}</div>
        {rows.map((s) => <Link key={`${kind}${s.id}`} className={styles.flyRow} to={to(s)} onClick={close} title={s.name}><span className={styles.flyText}>{s.name}</span></Link>)}
      </section>
    );
  };
  return (
    <>
      <ListState query={list} empty={items.length === 0} emptyKey="sidebar.starredEmpty" />
      {group('space', 'sidebar.groupSpaces', (s) => `/spaces/${s.spaceKey}`)}
      {group('board', 'sidebar.groupBoards', (s) => `/spaces/${s.spaceKey}/boards/${s.id}`)}
      {group('filter', 'sidebar.groupFilters', (s) => `/search?filter=${s.id}`)}
      <FlyFooter to="/for-you/starred" close={close}>{t('sidebar.viewAll')}</FlyFooter>
    </>
  );
}

/** Dashboards (dashboards.md 1): create, your dashboards (default first), what is shared with you, and a link to all of them. */
export function DashboardsFlyout({ collapsed }: { collapsed: boolean }) {
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
  const invalidate = useInvalidateDashboards();
  return (
    <>
      <Flyout icon={LayoutDashboard} label={t('sidebar.dashboards')} collapsed={collapsed}>
        {({ open, close }) => <DashboardsBody open={open} close={close} onCreate={() => { close(); setCreating(true); }} />}
      </Flyout>
      {creating && <DashboardDialog onClose={() => setCreating(false)} onDone={(d) => { setCreating(false); void invalidate(); navigate(`/dashboards/${d.id}`); }} />}
    </>
  );
}
function DashboardsBody({ open, close, onCreate }: { open: boolean; close: () => void; onCreate: () => void }) {
  const list = useDashboardFlyout(open);
  const mine = list.data?.mine ?? [];
  const shared = list.data?.shared ?? [];
  return (
    <>
      <button type="button" className={styles.flyAction} onClick={onCreate}><Plus size={16} aria-hidden="true" /> {t('dashboards.createTitle')}</button>
      <ListState query={list} empty={mine.length === 0 && shared.length === 0} emptyKey="sidebar.dashboardsEmpty" />
      {mine.length > 0 && (
        <section className={styles.flySection} aria-label={t('sidebar.yourDashboards')}>
          <div className={styles.flyHeading}>{t('sidebar.yourDashboards')}</div>
          {mine.map((d) => <div key={d.id} className={styles.flyRow}><Link className={styles.flyLink} to={`/dashboards/${d.id}`} onClick={close} title={d.name}>{d.name}</Link>{d.isDefault && <Tag>{t('dashboards.default')}</Tag>}</div>)}
        </section>
      )}
      {shared.length > 0 && (
        <section className={styles.flySection} aria-label={t('sidebar.sharedWithYou')}>
          <div className={styles.flyHeading}>{t('sidebar.sharedWithYou')}</div>
          {shared.map((d) => <div key={d.id} className={styles.flyRow}><Link className={styles.flyLink} to={`/dashboards/${d.id}`} onClick={close} title={d.name}>{d.name}</Link><span className={styles.flyMeta}>{d.owner.displayName}</span></div>)}
        </section>
      )}
      <FlyFooter to="/dashboards" close={close}>{t('sidebar.viewAllDashboards')}</FlyFooter>
    </>
  );
}
