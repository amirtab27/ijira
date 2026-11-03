import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { api, unwrap, type ApiSchemas } from '../../api/client';
import { useShortcut } from '../../app/shortcuts';
import { Avatar, Button, ConfirmDialog, ContentTabs, Lozenge, MessageBanner, RichTextEditor, Skeleton, Tooltip, useToast } from '../../components';
import { t } from '../../i18n';
import { formatDateTime, formatDuration, formatRelativeTime } from '../../lib/format';
import { WorkLogList } from '../time/WorkLogList';
import { lookupUsers, toAvatarUser } from '../spaces/shared';
import type { WorkItem } from './data';
import styles from './workItem.module.css';

type Comment = ApiSchemas['CommentDto'];
type History = ApiSchemas['HistoryEntryDto'];
type Order = 'asc' | 'desc';
const LOZENGE = { todo: 'todo', in_progress: 'inProgress', done: 'done' } as const;

/** Ids of people mentioned in comment or description HTML (the server doesn't parse it, P-54). */
export const mentionedIds = (html: string): number[] => [...new Set([...html.matchAll(/data-id="(\d+)"/g)].map((m) => Number(m[1])))];

function useOrder(): [Order, (o: Order) => void] {
  const [order, set] = useState<Order>(() => (localStorage.getItem('ijira.activity.order') === 'asc' ? 'asc' : 'desc'));
  return [order, (o) => { localStorage.setItem('ijira.activity.order', o); set(o); }];
}

function useComments(key: string, order: Order) {
  return useInfiniteQuery({
    queryKey: ['comments', key, order], initialPageParam: undefined as string | undefined, retry: false, refetchInterval: 5000,
    queryFn: ({ pageParam }) => unwrap(api.GET('/api/v1/work-items/{key}/comments', { params: { path: { key }, query: { cursor: pageParam, limit: 25, order } } })),
    getNextPageParam: (l) => l.nextCursor ?? undefined,
  });
}
function useHistory(key: string, order: Order) {
  return useInfiniteQuery({
    queryKey: ['history', key, order], initialPageParam: undefined as string | undefined, retry: false, refetchInterval: 5000,
    queryFn: ({ pageParam }) => unwrap(api.GET('/api/v1/work-items/{key}/history', { params: { path: { key }, query: { cursor: pageParam, limit: 25, order } } })),
    getNextPageParam: (l) => l.nextCursor ?? undefined,
  });
}

/** Activity (work-item-view.md section 7): All, Comments, History, Work log. */
export function Activity({ item, hideWorkLog }: { item: WorkItem; hideWorkLog?: boolean }) {
  const [order, setOrder] = useOrder();
  const [tab, setTab] = useState('all');
  const comments = useComments(item.key, order);
  const history = useHistory(item.key, order);
  const canComment = item.permissions.comment && !item.archived;
  const [focusEditor, setFocusEditor] = useState(0);
  useShortcut('m', (e) => { e.preventDefault(); setTab('comments'); setFocusEditor((n) => n + 1); }, canComment);
  const commentRows = comments.data?.pages.flatMap((p) => p.items) ?? [];
  const historyRows = history.data?.pages.flatMap((p) => p.items) ?? [];
  const merged = [
    ...commentRows.map((c) => ({ at: c.createdAt, node: <CommentEntry key={`c${c.id}`} item={item} comment={c} /> })),
    ...historyRows.map((h) => ({ at: h.changedAt, node: <HistoryEntry key={`h${h.id}`} entry={h} /> })),
  ].sort((a, b) => (order === 'asc' ? a.at.localeCompare(b.at) : b.at.localeCompare(a.at)));
  const more = comments.hasNextPage || history.hasNextPage;
  const loadMore = () => { if (comments.hasNextPage) void comments.fetchNextPage(); if (history.hasNextPage) void history.fetchNextPage(); };
  const failed = comments.isError || history.isError;

  const list = (nodes: React.ReactNode[], empty: string | null, pending: boolean) => (
    pending ? <Skeleton height="48px" /> : nodes.length === 0 && empty ? <p className={styles.small}>{empty}</p> : <ul className={styles.feed}>{nodes.map((n, i) => <li key={i}>{n}</li>)}</ul>
  );
  return (
    <section className={styles.section} aria-labelledby="item-activity">
      <div className={styles.header}>
        <h2 id="item-activity" className={styles.sectionTitle}>{t('activity.heading')}</h2>
        <Button variant="subtle" size="compact" onClick={() => setOrder(order === 'desc' ? 'asc' : 'desc')}>{t(order === 'desc' ? 'activity.newest' : 'activity.oldest')}</Button>
      </div>
      {failed && <MessageBanner type="error" action={<Button size="compact" onClick={() => { void comments.refetch(); void history.refetch(); }}>{t('common.retry')}</Button>}>{t('activity.loadFailed')}</MessageBanner>}
      <ContentTabs
        aria-label={t('activity.tabs')} value={tab} onValueChange={setTab}
        tabs={[
          { id: 'all', label: t('activity.all'), content: <>{canComment && <CommentEditor item={item} nonce={0} />}{list(merged.map((m) => m.node), null, comments.isPending || history.isPending)}</> },
          { id: 'comments', label: t('activity.comments'), content: <>{canComment && <CommentEditor item={item} nonce={focusEditor} />}{list(commentRows.map((c) => <CommentEntry key={c.id} item={item} comment={c} />), t('activity.noComments'), comments.isPending)}</> },
          { id: 'history', label: t('activity.history'), content: list(historyRows.map((h) => <HistoryEntry key={h.id} entry={h} />), null, history.isPending) },
          ...(hideWorkLog || item.workType.level === 1 ? [] : [{ id: 'worklog', label: t('activity.workLog'), content: <WorkLogList item={item} /> }]),
        ]}
      />
      {tab !== 'worklog' && more && <Button onClick={loadMore} loading={comments.isFetchingNextPage || history.isFetchingNextPage}>{t('activity.loadMore')}</Button>}
    </section>
  );
}

function CommentEditor({ item, nonce }: { item: WorkItem; nonce: number }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [version, setVersion] = useState(0);
  const search = useCallback((q: string) => lookupUsers(q, item.spaceKey).then((list) => list.map(toAvatarUser)), [item.spaceKey]);
  return (
    <div style={{ marginBottom: 16 }} key={`${version}:${nonce}`}>
      <RichTextEditor
        label={t('activity.commentLabel')} variant="compact" collapsedPlaceholder={t('activity.addComment')} autoFocus={nonce > 0} saving={saving} searchMentions={search}
        onCancel={() => setVersion((v) => v + 1)}
        onSave={(_json, html) => {
          setSaving(true);
          unwrap(api.POST('/api/v1/work-items/{key}/comments', { params: { path: { key: item.key } }, body: { body: html, mentionedUserIds: mentionedIds(html) } }))
            .then(() => { void queryClient.invalidateQueries({ queryKey: ['comments', item.key] }); void queryClient.invalidateQueries({ queryKey: ['history', item.key] }); setVersion((v) => v + 1); toast.show({ type: 'success', message: t('activity.commentSaved') }); })
            .catch(() => toast.show({ type: 'error', message: t('activity.commentFailed') })).finally(() => setSaving(false));
        }}
      />
    </div>
  );
}

function CommentEntry({ item, comment }: { item: WorkItem; comment: Comment }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const search = useCallback((q: string) => lookupUsers(q, item.spaceKey).then((list) => list.map(toAvatarUser)), [item.spaceKey]);
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['comments', item.key] });
  return (
    <div id={`comment-${comment.id}`} style={{ display: 'flex', gap: 12 }}>
      <Avatar user={comment.author ? toAvatarUser(comment.author) : null} size="medium" />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div>
          <strong>{comment.author?.displayName}</strong> <span className={styles.small}>{formatRelativeTime(comment.createdAt)}</span>
          {comment.edited && <> <Tooltip content={formatDateTime(comment.updatedAt)}><span className={styles.small}>{t('activity.edited')}</span></Tooltip></>}
        </div>
        {editing ? (
          <RichTextEditor
            label={t('activity.commentLabel')} variant="compact" html={comment.body} autoFocus saving={saving} searchMentions={search} onCancel={() => setEditing(false)}
            onSave={(_j, html) => {
              setSaving(true);
              unwrap(api.PATCH('/api/v1/comments/{id}', { params: { path: { id: comment.id } }, body: { body: html, mentionedUserIds: mentionedIds(html) } }))
                .then(() => { refresh(); setEditing(false); }).catch(() => toast.show({ type: 'error', message: t('activity.commentFailed') })).finally(() => setSaving(false));
            }}
          />
        ) : <RichTextEditor readOnly label={t('activity.commentLabel')} html={comment.body} />}
        {!editing && (comment.canEdit || comment.canDelete) && (
          <div style={{ display: 'flex', gap: 8 }}>
            {comment.canEdit && <Button variant="subtle" size="compact" onClick={() => setEditing(true)}>{t('activity.edit')}</Button>}
            {comment.canDelete && <Button variant="subtle" size="compact" onClick={() => setDeleting(true)}>{t('activity.delete')}</Button>}
          </div>
        )}
      </div>
      {deleting && (
        <ConfirmDialog open onOpenChange={(o) => { if (!o) setDeleting(false); }} title={t('activity.deleteTitle')} confirmLabel={t('activity.delete')} destructive
          onConfirm={() => { unwrap(api.DELETE('/api/v1/comments/{id}', { params: { path: { id: comment.id } } })).then(() => { refresh(); toast.show({ type: 'success', message: t('activity.deleted') }); }).catch(() => toast.show({ type: 'error', message: t('activity.deleteFailed') })).finally(() => setDeleting(false)); }}>
          {t('activity.deleteBody')}
        </ConfirmDialog>
      )}
    </div>
  );
}

function Value({ entry, which }: { entry: History; which: 'old' | 'new' }) {
  const v = which === 'old' ? entry.oldValue : entry.newValue;
  const cat = which === 'old' ? entry.oldCategory : entry.newCategory;
  if (v === null || v === '') return <>{t('activity.dash')}</>;
  if (entry.kind === 'status' && cat) return <Lozenge category={LOZENGE[cat]}>{v}</Lozenge>;
  if (entry.kind === 'duration' && /^\d+$/.test(v)) return <>{formatDuration(Number(v))}</>;
  return <>{v}</>;
}

function HistoryEntry({ entry }: { entry: History }) {
  const name = entry.actor?.displayName ?? t('activity.system');
  let title: string;
  if (entry.kind === 'created') title = t('activity.createdBy', { name });
  else if (entry.field === 'work_log') title = t(entry.newValue === null ? 'activity.deletedWorkLog' : 'activity.changedWorkLog', { name });
  else if (entry.kind === 'rich_text') title = t('activity.changedDescription', { name });
  else title = t('activity.changed', { name, field: entry.field.replace(/_/g, ' ') });
  return (
    <div style={{ display: 'flex', gap: 12 }}>
      <Avatar user={entry.actor ? toAvatarUser(entry.actor) : null} size="small" />
      <div style={{ flex: 1 }}>
        <div>{title} <span className={styles.small}>{formatRelativeTime(entry.changedAt)}</span></div>
        {entry.kind !== 'created' && entry.kind !== 'rich_text' && <div className={styles.small}><Value entry={entry} which="old" /> → <Value entry={entry} which="new" /></div>}
      </div>
    </div>
  );
}
