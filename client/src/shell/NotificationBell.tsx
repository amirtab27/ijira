import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Eye } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, unwrap, type ApiSchemas } from '../api/client';
import { Avatar, Button, ContentTabs, EmptyState, MessageBanner, SidePanel, Skeleton, Tooltip, useToast } from '../components';
import { t } from '../i18n';
import { formatDateTime, formatDuration, formatRelativeTime } from '../lib/format';
import { toAvatarUser, WorkTypeTile } from '../pages/spaces/shared';
import { itemUrl } from '../pages/workItem/data';
import styles from './Shell.module.css';

type Notification = ApiSchemas['NotificationDto'];
type Tab = ApiSchemas['NotificationTab'];
const COUNTS = ['notifications', 'counts'] as const;

function sentence(n: Notification): string {
  const key = n.workItem?.key ?? '';
  const vars = {
    actor: n.actor?.displayName ?? t('notifications.someone'), key, status: n.status ?? '', assignee: n.assignee?.displayName ?? '',
    field: n.fields.join(', '), duration: formatDuration(n.minutes ?? 0),
  };
  return t(`notifications.${n.event}` as 'notifications.mentioned', vars);
}

/** Bell with its unread count, and the notification panel (NT-01). In-app only (P-05). */
export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const counts = useQuery({ queryKey: COUNTS, queryFn: () => unwrap(api.GET('/api/v1/notifications/unread-counts')), refetchInterval: 30_000, retry: false });
  const total = counts.data?.total ?? 0;
  const label = total > 0 ? t('topBar.notifications', { count: total }) : t('topBar.notificationsNone');
  return (
    <>
      <span style={{ position: 'relative', display: 'inline-flex' }}>
        <Button variant="icon" label={label} aria-expanded={open} selected={open} icon={<Bell size={20} aria-hidden="true" />} onClick={() => setOpen((o) => !o)} />
        {total > 0 && <span className={styles.badge} aria-hidden="true">{total > 99 ? '99+' : total}</span>}
      </span>
      {open && <Panel counts={counts.data} onClose={() => setOpen(false)} />}
    </>
  );
}

function Panel({ counts, onClose }: { counts?: ApiSchemas['UnreadCountsDto']; onClose: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('direct');
  const readAll = () => {
    queryClient.setQueryData(COUNTS, { direct: 0, watching: 0, total: 0 });
    unwrap(api.POST('/api/v1/notifications/read-all'))
      .then(() => queryClient.invalidateQueries({ queryKey: ['notifications'] }))
      .catch(() => { void queryClient.invalidateQueries({ queryKey: ['notifications'] }); toast.show({ type: 'error', message: t('notifications.failed') }); });
  };
  return (
    <SidePanel open onOpenChange={(o) => { if (!o) onClose(); }} variant="notification" title={t('notifications.panel')}>
      <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '0 16px' }}>
        {(counts?.total ?? 0) > 0 && <Button variant="subtle" size="compact" onClick={readAll}>{t('notifications.markAll')}</Button>}
      </div>
      <ContentTabs
        aria-label={t('notifications.panel')} value={tab} onValueChange={(v) => setTab(v as Tab)}
        tabs={[
          { id: 'direct', label: `${t('notifications.direct')}${counts?.direct ? ` (${counts.direct})` : ''}`, content: <List tab="direct" onClose={onClose} /> },
          { id: 'watching', label: `${t('notifications.watching')}${counts?.watching ? ` (${counts.watching})` : ''}`, content: <List tab="watching" onClose={onClose} /> },
        ]}
      />
    </SidePanel>
  );
}

function List({ tab, onClose }: { tab: Tab; onClose: () => void }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const query = useInfiniteQuery({
    queryKey: ['notifications', tab], initialPageParam: undefined as string | undefined, retry: false,
    queryFn: ({ pageParam }) => unwrap(api.GET('/api/v1/notifications', { params: { query: { tab, cursor: pageParam, limit: 20 } } })),
    getNextPageParam: (l) => l.nextCursor ?? undefined,
  });
  const rows = query.data?.pages.flatMap((p) => p.items) ?? [];
  const markRead = async (n: Notification) => {
    if (n.read) return;
    queryClient.setQueryData<ApiSchemas['UnreadCountsDto']>(COUNTS, (c) => (c ? { ...c, [n.tab]: Math.max(0, c[n.tab] - 1), total: Math.max(0, c.total - 1) } : c));
    try {
      await unwrap(api.POST('/api/v1/notifications/{id}/read', { params: { path: { id: n.id } } }));
      void queryClient.invalidateQueries({ queryKey: ['notifications', tab] });
    } catch {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      toast.show({ type: 'error', message: t('notifications.failed') });
    }
  };
  const topId = rows[0]?.id;
  const seenTop = useRef<number | undefined>(undefined);
  const [fresh, setFresh] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (seenTop.current !== undefined && topId !== undefined && topId > seenTop.current) {
      const scroller = listRef.current?.closest<HTMLElement>('[class*="body"], [class*="panel"]') ?? listRef.current?.parentElement;
      if ((scroller?.scrollTop ?? 0) > 0) setFresh(true);
    }
    if (topId !== undefined) seenTop.current = topId;
  }, [topId]);
  if (query.isPending) return <div aria-busy="true">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} height="64px" />)}</div>;
  if (query.isError) return <div style={{ padding: 16 }}><MessageBanner type="error" action={<Button size="compact" onClick={() => void query.refetch()}>{t('common.retry')}</Button>}>{t('notifications.loadFailed')}</MessageBanner></div>;
  if (rows.length === 0) {
    return <EmptyState variant="compact" icon={tab === 'direct' ? Bell : Eye} title={t('notifications.emptyTitle')} description={t(tab === 'direct' ? 'notifications.emptyDirect' : 'notifications.emptyWatching')} />;
  }
  return (
    <>
      {fresh && <Button size="compact" onClick={() => { listRef.current?.scrollIntoView({ block: 'start' }); setFresh(false); }}>{t('notifications.newOnes')}</Button>}
      <ul ref={listRef} style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {rows.map((n) => (
          <li key={n.id} className={n.read ? styles.notifRead : styles.notifUnread} style={{ display: 'flex', gap: 12, padding: '12px 16px', borderBottom: '1px solid var(--color-border-default)', alignItems: 'flex-start' }}>
            <Avatar user={n.actor ? toAvatarUser(n.actor) : null} size="medium" showTooltip={false} />
            <button
              type="button" style={{ all: 'unset', cursor: 'pointer', flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}
              onClick={() => { void markRead(n); onClose(); if (n.workItem) navigate(`${itemUrl(n.workItem.key)}${n.commentId ? `#comment-${n.commentId}` : ''}`); }}
            >
              {!n.read && <span className="sr-only">{t('notifications.unread')}. </span>}
              <span>{sentence(n)}</span>
              {n.workItem && <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontSize: 'var(--font-style-small-size)' }}><WorkTypeTile icon={n.workItem.workType.icon as never} color={n.workItem.workType.color as never} label={n.workItem.workType.name} />{n.workItem.key} · {n.workItem.summary}</span>}
              {n.excerpt && <span style={{ fontSize: 'var(--font-style-small-size)', color: 'var(--color-text-subtle)' }}>{n.excerpt}</span>}
              <Tooltip content={formatDateTime(n.createdAt)}><span style={{ fontSize: 'var(--font-style-small-size)', color: 'var(--color-text-subtle)' }}>{formatRelativeTime(n.createdAt)}</span></Tooltip>
            </button>
            {!n.read && (
              <Button variant="icon" size="compact" data-mark-read="" label={t('notifications.markRead')} icon={<span className={styles.dot} />}
                onClick={(e) => {
                  const li = e.currentTarget.closest('li');
                  void markRead(n).then(() => {
                    // Focus moves to the next row's control, or to the active tab when none remain.
                    const next = li?.nextElementSibling?.querySelector<HTMLElement>('[data-mark-read]');
                    (next ?? document.querySelector<HTMLElement>('[role="tab"][data-state="active"]'))?.focus();
                  });
                }} />
            )}
          </li>
        ))}
      </ul>
      {query.hasNextPage && <Button loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>{t('notifications.loadMore')}</Button>}
    </>
  );
}
