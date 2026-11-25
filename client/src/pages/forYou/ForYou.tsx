import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { CircleCheck, Clock, Eye, FolderKanban, SquareKanban, Star, TriangleAlert, type LucideIcon } from 'lucide-react';
import { createContext, useContext, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useMe, usePageTitle } from '../../app/session';
import { useShortcut } from '../../app/shortcuts';
import {
  Avatar, Button, EmptyState, Lozenge, MessageBanner, PageTabs, PriorityIcon, Skeleton, Table, Tooltip, useToast, WorkTypeIcon,
  type TableColumn,
} from '../../components';
import { t, type StringKey } from '../../i18n';
import { cx } from '../../lib/cx';
import { formatDate, formatRelativeTime, todayDateOnly } from '../../lib/format';
import { PageState } from '../../shell/PageState';
import { DashboardGrid } from '../dashboards/DashboardGrid';
import { useDefaultDashboard } from '../dashboards/data';
import styles from './ForYou.module.css';
import type { ForYouItem, ForYouList, ForYouSource, StarredData } from './source';

const SourceContext = createContext<ForYouSource | null>(null);
export const ForYouSourceProvider = SourceContext.Provider;
function useSource(): ForYouSource {
  const source = useContext(SourceContext);
  if (!source) throw new Error('ForYouSourceProvider missing');
  return source;
}

const TABS = [
  { id: 'assigned', label: 'forYou.tabAssigned', to: '/for-you/assigned' },
  { id: 'recent', label: 'forYou.tabRecent', to: '/for-you/recent' },
  { id: 'starred', label: 'forYou.tabStarred', to: '/for-you/starred' },
  { id: 'watching', label: 'forYou.tabWatching', to: '/for-you/watching' },
] as const;
type TabId = (typeof TABS)[number]['id'];

const EMPTY: Record<TabId, { icon: LucideIcon; title: StringKey; body: StringKey }> = {
  assigned: { icon: CircleCheck, title: 'forYou.emptyAssignedTitle', body: 'forYou.emptyAssigned' },
  recent: { icon: Clock, title: 'forYou.emptyRecentTitle', body: 'forYou.emptyRecent' },
  starred: { icon: Star, title: 'forYou.emptyStarredTitle', body: 'forYou.emptyStarred' },
  watching: { icon: Eye, title: 'forYou.emptyWatchingTitle', body: 'forYou.emptyWatching' },
};

/** /for-you and its tabs (NV-03). With a default dashboard, Dashboard is the first tab and /for-you opens it (dashboards.md 8); otherwise /for-you shows Assigned to me. */
export function ForYou() {
  const { tab } = useParams();
  usePageTitle(t('forYou.page'));
  const def = useDefaultDashboard();
  const dash = def.data ?? null;
  const tabs = dash ? [{ id: 'dashboard', label: 'forYou.tabDashboard', to: '/for-you/dashboard' }, ...TABS] : [...TABS];
  const pending = tab === undefined && def.isPending;
  const requested = tab ?? (dash ? 'dashboard' : 'assigned');
  if (tab === 'dashboard' && def.isPending) return <div className={styles.page}><h1 tabIndex={-1} className={styles.title}>{t('forYou.title')}</h1><Skeleton height="200px" /></div>;
  if (!tabs.some((x) => x.id === requested)) return tab === 'dashboard' ? <Navigate to="/for-you/assigned" replace /> : <PageState kind="notFound" />;
  const current = requested as TabId | 'dashboard';
  return (
    <div className={styles.page}>
      <h1 tabIndex={-1} className={styles.title}>{t('forYou.title')}</h1>
      <div className={styles.tabs}>
        <PageTabs
          aria-label={t('forYou.tabsLabel')}
          tabs={tabs.map((x) => ({ id: x.id, label: t(x.label as StringKey), to: x.to }))}
          activeId={current}
        />
      </div>
      {pending ? <Skeleton height="200px" /> : current === 'dashboard' && dash ? <DashboardTab dashboard={dash} />
        : current === 'starred' ? <StarredTab /> : <ItemTab key={current} list={current as ForYouList} />}
    </div>
  );
}

/** The default dashboard, in view mode and without edit controls, even for its owner (dashboards.md 8). */
function DashboardTab({ dashboard }: { dashboard: NonNullable<ReturnType<typeof useDefaultDashboard>['data']> }) {
  return (
    <div className={styles.groups}>
      <div className={styles.dashHead}>
        <h2 className={styles.groupTitle}>{dashboard.name}</h2>
        <Link to={`/dashboards/${dashboard.id}`}>{t('forYou.openDashboard')}</Link>
      </div>
      {dashboard.gadgets.length === 0
        ? <EmptyState variant="compact" icon={CircleCheck} title={t('forYou.dashboardEmpty')} action={dashboard.canEdit ? <Link to={`/dashboards/${dashboard.id}`}>{t('forYou.addGadgets')}</Link> : undefined} />
        : <DashboardGrid dashboard={dashboard} canEdit={false} onConfigure={() => {}} onRemove={() => {}} />}
    </div>
  );
}

function DueCell({ item, today }: { item: ForYouItem; today: string }) {
  if (!item.dueDate) {
    return <span className={styles.noDue} aria-label={t('forYou.noDue')}>–</span>;
  }
  const date = formatDate(item.dueDate);
  // A-08, P-17: due today or earlier warns, unless the status is final.
  if (item.dueDate <= today && !item.statusFinal) {
    return (
      <span className={styles.overdue} role="img" aria-label={t('forYou.overdue', { date })}>
        <TriangleAlert size={16} aria-hidden="true" />
        <span aria-hidden="true">{date}</span>
      </span>
    );
  }
  return <span>{date}</span>;
}

function columnsFor(list: ForYouList, today: string): TableColumn<ForYouItem>[] {
  const cols: TableColumn<ForYouItem>[] = [
    {
      id: 'key', header: t('forYou.colKey'), width: '112px',
      render: (x) => (
        <span className={styles.key}>
          <WorkTypeIcon type={x.typeIcon} label={x.typeName} />
          <Link to={`/browse/${x.key}`} className={styles.keyLink}>{x.key}</Link>
        </span>
      ),
    },
    {
      id: 'summary', header: t('forYou.colSummary'),
      render: (x) => (
        <Tooltip content={x.summary}>
          <Link to={`/browse/${x.key}`} className={styles.summary}>{x.summary}</Link>
        </Tooltip>
      ),
    },
    { id: 'space', header: t('forYou.colSpace'), width: '160px', className: styles.wideOnly, render: (x) => <span className={styles.small}>{x.spaceName}</span> },
    { id: 'status', header: t('forYou.colStatus'), width: '136px', render: (x) => <Lozenge category={x.statusCategory}>{x.statusName}</Lozenge> },
    {
      id: 'priority', header: t('forYou.colPriority'), width: '48px',
      render: (x) => <Tooltip content={x.priorityName}><span tabIndex={0} className={styles.iconCell}><PriorityIcon priority={x.priorityIcon} label={x.priorityName} /></span></Tooltip>,
    },
  ];
  if (list !== 'assigned') {
    cols.push({ id: 'assignee', header: t('forYou.colAssignee'), width: '48px', render: (x) => <Avatar user={x.assignee} /> });
  }
  if (list === 'assigned') cols.push({ id: 'due', header: t('forYou.colDue'), width: '88px', render: (x) => <DueCell item={x} today={today} /> });
  if (list === 'recent') {
    cols.push({ id: 'viewed', header: t('forYou.colViewed'), width: '112px', className: styles.wideOnly, render: (x) => <span className={styles.small}>{x.viewedAt ? formatRelativeTime(x.viewedAt) : ''}</span> });
  }
  if (list === 'watching') {
    cols.push({ id: 'updated', header: t('forYou.colUpdated'), width: '112px', className: styles.wideOnly, render: (x) => <span className={styles.small}>{formatRelativeTime(x.updatedAt)}</span> });
  }
  return cols;
}

/** J and K start the row highlight from the first row when focus is elsewhere (N-KEYS). */
function useRowShortcuts() {
  const focusRow = (which: 'first' | 'last') => {
    const rows = document.querySelectorAll<HTMLElement>('main tbody tr[data-row-id]');
    (which === 'first' ? rows[0] : rows[rows.length - 1])?.focus();
  };
  useShortcut('j', () => focusRow('first'));
  useShortcut('k', () => focusRow('first'));
}

function ItemTab({ list }: { list: ForYouList }) {
  const source = useSource();
  const me = useMe();
  const navigate = useNavigate();
  const toast = useToast();
  const today = todayDateOnly(new Date(), me.data?.timeZone);
  useRowShortcuts();
  const query = useInfiniteQuery({
    queryKey: ['forYou', list],
    queryFn: ({ pageParam }) => source.list(list, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
  const rows = query.data?.pages.flatMap((p) => p.items) ?? [];
  const empty = EMPTY[list];

  if (query.isError && !query.data) {
    return (
      <MessageBanner type="error" action={<Button size="compact" onClick={() => void query.refetch()}>{t('common.retry')}</Button>}>
        {t('forYou.error')}
      </MessageBanner>
    );
  }
  if (query.isSuccess && rows.length === 0) {
    return <EmptyState icon={empty.icon} title={t(empty.title)} description={t(empty.body)} />;
  }
  return (
    <div className={styles.list}>
      <Table
        aria-label={t(TABS.find((x) => x.id === list)?.label ?? 'forYou.title')}
        columns={columnsFor(list, today)}
        rows={rows}
        getRowId={(x) => x.key}
        loading={query.isPending}
        skeletonRows={8}
        onRowOpen={(x) => navigate(`/browse/${x.key}`)}
        openOnClick
      />
      {query.hasNextPage && (
        <Button
          className={styles.loadMore}
          loading={query.isFetchingNextPage}
          onClick={() => {
            query.fetchNextPage().then((r) => {
              if (r.isError) toast.show({ type: 'error', message: t('forYou.loadMoreFailed') });
            });
          }}
        >
          {t('forYou.loadMore')}
        </Button>
      )}
    </div>
  );
}

function StarButton({ label, onToggle }: { label: string; onToggle: (on: boolean) => Promise<void> }) {
  const [on, setOn] = useState(true);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return (
    <Button
      variant="icon"
      size="compact"
      label={t(on ? 'forYou.removeStar' : 'forYou.star')}
      aria-pressed={on}
      aria-describedby={undefined}
      loading={busy}
      icon={<Star size={16} aria-hidden="true" className={cx(styles.star, on && styles.starOn)} />}
      onClick={async () => {
        const next = !on;
        setOn(next);
        setBusy(true);
        try {
          await onToggle(next);
        } catch {
          setOn(!next);
          toast.show({ type: 'error', message: t('forYou.starFailed') });
        } finally {
          setBusy(false);
        }
      }}
      data-target={label}
    />
  );
}

function StarredTab() {
  const source = useSource();
  // Rows stay until the tab changes, so an unstar can be undone (for-you.md).
  const query = useQuery<StarredData>({ queryKey: ['forYou', 'starred'], queryFn: () => source.starred(), refetchOnWindowFocus: false, staleTime: Infinity, gcTime: 0 });
  if (query.isPending) {
    return <div className={styles.skeletons} aria-busy="true">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} height="var(--size-control-default)" />)}</div>;
  }
  if (query.isError) {
    return (
      <MessageBanner type="error" action={<Button size="compact" onClick={() => void query.refetch()}>{t('common.retry')}</Button>}>
        {t('forYou.error')}
      </MessageBanner>
    );
  }
  const boards = [...query.data.boards].sort((a, b) => a.name.localeCompare(b.name));
  const spaces = [...query.data.spaces].sort((a, b) => a.name.localeCompare(b.name));
  if (boards.length === 0 && spaces.length === 0) {
    const empty = EMPTY.starred;
    return (
      <EmptyState
        icon={empty.icon}
        title={t(empty.title)}
        description={t(empty.body)}
        // "View spaces" joins when /spaces exists (FE-3); shell.md section 2 ships no dead links.
      />
    );
  }
  return (
    <div className={styles.groups}>
      {boards.length > 0 && (
        <section>
          <h2 className={styles.groupTitle}>{t('forYou.groupBoards')}</h2>
          <ul className={styles.starList}>
            {boards.map((b) => (
              <li key={b.id} className={styles.starRow}>
                <SquareKanban size={20} aria-hidden="true" className={styles.rowIcon} />
                <Link to={`/spaces/${b.spaceKey}/boards/${b.id}`} className={styles.rowLink}>{b.name}</Link>
                <span className={styles.small}>{b.spaceName}</span>
                <span className={styles.rowEnd}><StarButton label={b.name} onToggle={(on) => source.setStar({ kind: 'board', id: b.id }, on)} /></span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {spaces.length > 0 && (
        <section>
          <h2 className={styles.groupTitle}>{t('forYou.groupSpaces')}</h2>
          <ul className={styles.starList}>
            {spaces.map((s) => (
              <li key={s.key} className={styles.starRow}>
                <FolderKanban size={20} aria-hidden="true" className={styles.rowIcon} />
                <Link to={`/spaces/${s.key}`} className={styles.rowLink}>{s.name}</Link>
                <span className={styles.small}>{s.key}</span>
                <span className={styles.rowEnd}><StarButton label={s.name} onToggle={(on) => source.setStar({ kind: 'space', key: s.key }, on)} /></span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
