import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, ChevronLeft, ChevronRight, Inbox, MoreHorizontal, Star } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate, useParams, useSearchParams, Link } from 'react-router-dom';
import { api, unwrap, type ApiSchemas } from '../../api/client';
import { usePageTitle } from '../../app/session';
import { Avatar, Breadcrumbs, Button, DropdownMenu, EmptyState, Lozenge, PageTabs, Popover, Skeleton, type MenuEntry } from '../../components';
import { t } from '../../i18n';
import { PageState, pageStateFor } from '../../shell/PageState';
import { Backlog } from './Backlog';
import { SummaryTab } from './SummaryTab';
import { ReleasesTab } from './ReleasesTab';
import { ScrumBacklog } from './ScrumBacklog';
import { CreateBoardDialog, DeleteBoardDialog, ReleaseDialog } from './BoardAdmin';
import { ConfigureColumns } from './ConfigureColumns';
import { ReportsRoutes } from '../reports/ReportsRoutes';
import { BoardView } from './BoardView';
import { boardUrl, useBoard, useBoardData, useSpaceEvents, type Board } from './data';
import { toAvatarUser } from '../spaces/shared';
import { itemUrl } from '../workItem/data';
import styles from './board.module.css';

type CalendarItem = ApiSchemas['SearchRowDto'];

function calendarQuery(board: Board) {
  const filter = board.filterQuery
    .replace(/\s+ORDER\s+BY[\s\S]*$/i, '')
    .trim() || `space = "${board.spaceKey}"`;

  return `(${filter}) AND due >= "1970-01-01" ORDER BY due ASC`;
}

async function loadCalendarItems(board: Board): Promise<CalendarItem[]> {
  const query = calendarQuery(board);
  const items: CalendarItem[] = [];
  let offset = 0;
  let total = Number.POSITIVE_INFINITY;

  while (offset < total) {
    const page = await unwrap(api.POST('/api/v1/work-items/search', {
      body: { query, limit: 100, offset },
    }));

    items.push(...page.items);
    total = page.total;
    if (page.items.length === 0) break;
    offset += page.items.length;
  }

  return items.filter((item) => item.assignee && item.dueDate);
}

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function CalendarTab({ board }: { board: Board }) {
  const [month, setMonth] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );

  const items = useQuery({
    queryKey: ['board', board.id, 'calendar', board.filterQuery],
    queryFn: () => loadCalendarItems(board),
    retry: false,
  });

  const itemsByDate = useMemo(() => {
    const map = new Map<string, CalendarItem[]>();

    for (const item of items.data ?? []) {
      if (!item.dueDate) continue;
      const list = map.get(item.dueDate) ?? [];
      list.push(item);
      map.set(item.dueDate, list);
    }

    return map;
  }, [items.data]);

  const firstOfMonth = new Date(month.getFullYear(), month.getMonth(), 1);
  const gridStart = new Date(firstOfMonth);
  gridStart.setDate(1 - ((firstOfMonth.getDay() + 6) % 7));

  const days = Array.from({ length: 42 }, (_, index) => {
    const date = new Date(gridStart);
    date.setDate(gridStart.getDate() + index);
    return date;
  });

  const monthLabel = new Intl.DateTimeFormat(undefined, {
    month: 'long',
    year: 'numeric',
  }).format(month);

  const weekdays = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(2026, 0, 5 + index);
    return new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(date);
  });

  const buttonStyle: React.CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    padding: '8px 12px',
    border: '1px solid var(--color-border-default)',
    borderRadius: 6,
    background: 'var(--color-surface-default)',
    color: 'var(--color-text-primary)',
    cursor: 'pointer',
  };

  if (items.isPending) {
    return <p role="status" style={{ padding: 24 }}>Loading calendar…</p>;
  }

  if (items.error) {
    return (
      <div role="alert" style={{ padding: 24 }}>
        <p>Could not load calendar items.</p>
        <Button onClick={() => void items.refetch()}>Try again</Button>
      </div>
    );
  }

  return (
    <section aria-label="Work item calendar" style={{ padding: 24 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
        <Button onClick={() => setMonth(new Date())}>Today</Button>

        <Button
          variant="icon"
          label="Previous month"
          icon={<ChevronLeft size={18} aria-hidden="true" />}
          onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
        />

        <h2 style={{ margin: '0 8px', fontSize: 20 }}>{monthLabel}</h2>

        <Button
          variant="icon"
          label="Next month"
          icon={<ChevronRight size={18} aria-hidden="true" />}
          onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
        />
      </div>

      <div
        aria-hidden="true"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
          borderTop: '1px solid var(--color-border-default)',
          borderLeft: '1px solid var(--color-border-default)',
          background: 'var(--color-surface-sunken)',
          textAlign: 'center',
          fontWeight: 600,
        }}
      >
        {weekdays.map((day, index) => (
          <div
            key={`${day}-${index}`}
            style={{
              padding: 10,
              borderRight: '1px solid var(--color-border-default)',
              borderBottom: '1px solid var(--color-border-default)',
            }}
          >
            {day}
          </div>
        ))}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
          borderLeft: '1px solid var(--color-border-default)',
        }}
      >
        {days.map((date) => {
          const key = dateKey(date);
          const dayItems = itemsByDate.get(key) ?? [];
          const outsideMonth = date.getMonth() !== month.getMonth();

          return (
            <div
              key={key}
              aria-label={`${key}, ${dayItems.length} assigned tasks`}
              style={{
                minWidth: 0,
                minHeight: 125,
                padding: 8,
                overflow: 'hidden',
                borderRight: '1px solid var(--color-border-default)',
                borderBottom: '1px solid var(--color-border-default)',
                background: outsideMonth
                  ? 'var(--color-surface-sunken)'
                  : 'var(--color-surface-default)',
                color: outsideMonth
                  ? 'var(--color-text-subtle)'
                  : 'var(--color-text-primary)',
              }}
            >
              <span style={{ display: 'block', marginBottom: 8, fontSize: 12 }}>
                {date.getDate()}
              </span>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {dayItems.map((item) => (
                  <Popover
                    key={item.key}
                    aria-label={`Details for ${item.key}`}
                    trigger={
                      <button
                        type="button"
                        aria-label={`${item.key}: ${item.summary}, assigned to ${item.assignee?.displayName ?? 'nobody'}`}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          width: '100%',
                          padding: 5,
                          border: 0,
                          borderRadius: 5,
                          background: 'var(--color-brand-selected-bg)',
                          color: 'var(--color-text-primary)',
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        <span
                          style={{
                            flex: 1,
                            minWidth: 0,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {item.summary}
                        </span>
                        <Avatar
                          size="small"
                          user={item.assignee ? toAvatarUser(item.assignee) : null}
                        />
                      </button>
                    }
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: 260, padding: 8 }}>
                      <strong style={{ fontSize: 16 }}>{item.summary}</strong>
                      <Link to={itemUrl(item.key)}>{item.key}</Link>
                      <Lozenge
  category={item.status.category === 'in_progress' ? 'inProgress' : item.status.category}
>
  {item.status.name}
</Lozenge>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Avatar
                          size="small"
                          user={item.assignee ? toAvatarUser(item.assignee) : null}
                        />
                        <span>{item.assignee?.displayName}</span>
                      </div>
                      <span>Due {item.dueDate}</span>
                    </div>
                  </Popover>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** /spaces/KEY/boards/ID and its tabs (tab-bar.md). Tabs exist only once their view does (P-02). */
export function BoardPage() {
  const { key = '', id: rawId } = useParams();
  const [params, setParams] = useSearchParams();
  const id = Number(rawId);
  const board = useBoard(id);
  const sprintParam = Number(params.get('sprint')) || undefined;
  const data = useBoardData(id, board.data !== undefined, sprintParam);
  useSpaceEvents(board.data?.spaceKey);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const stars = useQuery({ queryKey: ['me', 'stars'], queryFn: () => unwrap(api.GET('/api/v1/me/stars')), retry: false });
  const starred = stars.data?.items.some((s) => s.kind === 'board' && s.id === id) ?? false;
  const toggleStar = () => {
    const req = starred
      ? api.DELETE('/api/v1/me/stars/{kind}/{id}', { params: { path: { kind: 'board', id } } })
      : api.PUT('/api/v1/me/stars/{kind}/{id}', { params: { path: { kind: 'board', id } } });
    unwrap(req).then(() => queryClient.invalidateQueries({ queryKey: ['me', 'stars'] })).catch(() => {});
  };
  const [dialog, setDialog] = useState<'create' | 'delete' | 'release' | null>(null);
  const space = useQuery({ queryKey: ['spaces', 'one', key], queryFn: () => unwrap(api.GET('/api/v1/spaces/{key}', { params: { path: { key } } })), retry: false });
  const tab = pathname.includes('/reports')
    ? 'reports'
    : pathname.endsWith('/calendar')
      ? 'calendar'
      : pathname.endsWith('/backlog')
        ? 'backlog'
        : pathname.endsWith('/releases')
          ? 'releases'
          : pathname.endsWith('/summary')
            ? 'summary'
            : 'board';

  usePageTitle(
    board.data
      ? tab === 'reports'
        ? t('reports.pageTitle', { space: space.data?.name ?? key })
        : tab === 'backlog'
          ? t('board.backlogTab', { space: space.data?.name ?? key })
          : t('board.titleTab', { board: board.data.name, space: space.data?.name ?? key })
      : t('spaces.page'),
  );

  if (board.isPending) return <div className={styles.head}><Skeleton width="240px" height="var(--space-300)" /><Skeleton height="40px" /></div>;
  if (board.error) return <PageState kind={pageStateFor(board.error)} onRetry={() => void board.refetch()} />;

  const b = board.data;
  if (b.spaceKey.toLowerCase() !== key.toLowerCase()) return <PageState kind="notFound" />;

  const base = boardUrl(b.spaceKey, b.id);
  const scrum = b.type === 'scrum';

  const tabs = scrum
    ? [
        { id: 'summary', label: t('summary.tab'), to: `${base}/summary` },
        { id: 'backlog', label: t('scrum.tabBacklog'), to: `${base}/backlog` },
        { id: 'board', label: t('scrum.tabSprints'), to: base },
        { id: 'calendar', label: 'Calendar', to: `${base}/calendar` },
        { id: 'reports', label: t('reports.tab'), to: `${base}/reports` },
        { id: 'releases', label: t('releases.tab'), to: `${base}/releases` },
      ]
    : [
        { id: 'summary', label: t('summary.tab'), to: `${base}/summary` },
        ...(b.kanbanBacklog ? [{ id: 'backlog', label: t('board.tabBacklog'), to: `${base}/backlog` }] : []),
        { id: 'board', label: t('board.tabBoard'), to: base },
        { id: 'calendar', label: 'Calendar', to: `${base}/calendar` },
        { id: 'reports', label: t('reports.tab'), to: `${base}/reports` },
        { id: 'releases', label: t('releases.tab'), to: `${base}/releases` },
      ];

  const spaceName = space.data?.name ?? b.spaceKey;
  const menu: MenuEntry[] = [
    ...(b.canAdminister && b.type === 'kanban' ? [{ id: 'release', label: t('boardAdmin.release'), onSelect: () => setDialog('release') }] : []),
    ...(b.canConfigure ? [
      { id: 'columns', label: t('boardAdmin.configureColumns'), onSelect: () => setParams((p) => { const n = new URLSearchParams(p); n.set('dialog', 'columns'); return n; }) },
      { id: 'settings', label: t('boardAdmin.boardSettings'), onSelect: () => navigate(`${base}/settings/general`) },
    ] : []),
    ...(b.canAdminister ? [
      { id: 'create', label: t('boardAdmin.createBoard'), onSelect: () => setDialog('create') },
      { id: 'delete', label: t('boardAdmin.deleteBoard'), destructive: true, onSelect: () => setDialog('delete') },
    ] : []),
  ];

  return (
    <div className={styles.shell}>
      <div className={styles.head}>
        <Breadcrumbs items={[{ label: t('spaceSettings.crumbSpaces'), to: '/spaces' }, { label: b.spaceKey }]} />
        <div className={styles.titleRow}>
          <h1 tabIndex={-1} className={styles.title}>{b.name}</h1>
          <Button
            variant="icon"
            size="compact"
            aria-pressed={starred}
            label={t(starred ? 'board.unstarBoard' : 'board.starBoard')}
            icon={<Star size={20} aria-hidden="true" fill={starred ? 'currentColor' : 'none'} />}
            onClick={toggleStar}
          />
          {menu.length > 0 && (
            <DropdownMenu
              align="end"
              items={menu}
              trigger={<Button variant="icon" label={t('boardAdmin.menu')} icon={<MoreHorizontal size={20} aria-hidden="true" />} />}
            />
          )}
        </div>

        {tabs.length > 0 && (
          <PageTabs
            priorityId={scrum ? 'reports' : undefined}
            aria-label={b.spaceKey}
            tabs={tabs}
            activeId={
              tab === 'reports' ? 'reports'
                : tab === 'calendar' ? 'calendar'
                  : tab === 'releases' ? 'releases'
                    : tab === 'summary' ? 'summary'
                      : tab === 'backlog' && (scrum || b.kanbanBacklog) ? 'backlog'
                        : 'board'
            }
          />
        )}
      </div>

      <Routes>
        <Route
          path="backlog"
          element={scrum ? <ScrumBacklog board={b} /> : b.kanbanBacklog ? <Backlog board={b} /> : <Navigate to={base} replace />}
        />
        <Route
          path="calendar"
          element={<CalendarTab board={b} />}
        />
        <Route
          index
          element={
            data.isPending
              ? <div className={styles.toolbar}><Skeleton width="200px" /></div>
              : data.error
                ? <PageState kind={pageStateFor(data.error)} onRetry={() => void data.refetch()} />
                : scrum && !data.data.sprint
                  ? <div className={styles.pad}><EmptyState icon={Inbox} title={t('scrum.activeNone')} description={t('scrum.activeNoneBody')} action={<Link to={`${base}/backlog`}>{t('scrum.goBacklog')}</Link>} /></div>
                  : <BoardView board={b} data={data.data} />
          }
        />
        <Route path="reports/*" element={<ReportsRoutes board={b} />} />
        <Route path="summary" element={<SummaryTab board={b} />} />
        <Route path="releases" element={<ReleasesTab spaceKey={b.spaceKey} canAdminister={b.canAdminister} />} />
        <Route path="*" element={<Navigate to={base} replace />} />
      </Routes>

      {params.get('dialog') === 'columns' && b.canConfigure && (
        <ConfigureColumns
          boardId={b.id}
          onClose={() => setParams((p) => { const n = new URLSearchParams(p); n.delete('dialog'); return n; })}
        />
      )}
      {dialog === 'create' && <CreateBoardDialog spaceKey={b.spaceKey} spaceName={spaceName} onClose={() => setDialog(null)} />}
      {dialog === 'delete' && <DeleteBoardDialog board={b} spaceName={spaceName} lastBoard={(space.data?.boards.length ?? 2) <= 1} onClose={() => setDialog(null)} />}
      {dialog === 'release' && <ReleaseDialog board={b} onClose={() => setDialog(null)} />}
    </div>
  );
}