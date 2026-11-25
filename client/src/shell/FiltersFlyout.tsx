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
      <div style={{ minWidth: 260, maxWidth: 360, display: 'flex', flexDirection: 'column', gap: 4 }}>{children({ open, close: () => setOpen(false) })}</div>
    </Popover>
  );
}

function ListState({ query, empty, emptyKey }: { query: { isPending: boolean; isError: boolean; isSuccess: boolean; refetch: () => unknown }; empty: boolean; emptyKey: StringKey }) {
  return (
    <>
      {query.isPending && <Skeleton height="32px" />}
      {query.isError && <p className={styles.sectionNote}>{t('sidebar.filtersFailed')} <button type="button" className={styles.linkButton} onClick={() => void query.refetch()}>{t('common.retry')}</button></p>}
      {query.isSuccess && empty && <p className={styles.sectionNote}>{t(emptyKey)}</p>}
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
      {list.data?.items.map((f) => <Link key={f.id} to={`/search?filter=${f.id}`} onClick={close}>{f.name}</Link>)}
      <Link to="/filters" onClick={close}>{t('sidebar.viewAllFilters')}</Link>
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
        <Link key={i.key} to={itemUrl(i.key)} onClick={close} style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <WorkTypeTile icon={i.workType.icon as never} color={i.workType.color as never} label={i.workType.name} />
          <span className={styles.sectionNote}>{i.key}</span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i.summary}</span>
        </Link>
      ))}
      <Link to="/for-you/recent" onClick={close}>{t('sidebar.viewAll')}</Link>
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
      <section key={kind} aria-label={t(heading)}>
        <div className={styles.sectionNote}>{t(heading)}</div>
        {rows.map((s) => <div key={`${kind}${s.id}`}><Link to={to(s)} onClick={close}>{s.name}</Link></div>)}
      </section>
    );
  };
  return (
    <>
      <ListState query={list} empty={items.length === 0} emptyKey="sidebar.starredEmpty" />
      {group('space', 'sidebar.groupSpaces', (s) => `/spaces/${s.spaceKey}`)}
      {group('board', 'sidebar.groupBoards', (s) => `/spaces/${s.spaceKey}/boards/${s.id}`)}
      {group('filter', 'sidebar.groupFilters', (s) => `/search?filter=${s.id}`)}
      <Link to="/for-you/starred" onClick={close}>{t('sidebar.viewAll')}</Link>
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
      <button type="button" className={styles.linkButton} onClick={onCreate}><Plus size={16} aria-hidden="true" /> {t('dashboards.createTitle')}</button>
      <ListState query={list} empty={mine.length === 0 && shared.length === 0} emptyKey="sidebar.dashboardsEmpty" />
      {mine.length > 0 && (
        <section aria-label={t('sidebar.yourDashboards')}>
          <div className={styles.sectionNote}>{t('sidebar.yourDashboards')}</div>
          {mine.map((d) => <div key={d.id}><Link to={`/dashboards/${d.id}`} onClick={close}>{d.name}</Link> {d.isDefault && <Tag>{t('dashboards.default')}</Tag>}</div>)}
        </section>
      )}
      {shared.length > 0 && (
        <section aria-label={t('sidebar.sharedWithYou')}>
          <div className={styles.sectionNote}>{t('sidebar.sharedWithYou')}</div>
          {shared.map((d) => <div key={d.id}><Link to={`/dashboards/${d.id}`} onClick={close}>{d.name}</Link> <span className={styles.sectionNote}>{d.owner.displayName}</span></div>)}
        </section>
      )}
      <Link to="/dashboards" onClick={close}>{t('sidebar.viewAllDashboards')}</Link>
    </>
  );
}
