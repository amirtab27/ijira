import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, unwrap } from '../../api/client';
import { Avatar, Button, ConfirmDialog, MessageBanner, RichTextEditor, Skeleton, Tooltip, useToast } from '../../components';
import { t } from '../../i18n';
import { formatDateTime, formatDuration, formatRelativeTime } from '../../lib/format';
import { toAvatarUser } from '../spaces/shared';
import { itemKey, type WorkItem } from '../workItem/data';
import { LogWorkDialog, type WorkLog } from './LogWorkDialog';
import styles from '../workItem/workItem.module.css';

/** Work log entries (TT-05). Joins the Activity tabs when they exist (FE-6); until then it is its own section. */
export function WorkLogList({ item }: { item: WorkItem }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [editing, setEditing] = useState<WorkLog | null>(null);
  const [deleting, setDeleting] = useState<WorkLog | null>(null);
  const [logging, setLogging] = useState(false);
  const query = useInfiniteQuery({
    queryKey: ['worklogs', item.key],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => unwrap(api.GET('/api/v1/work-items/{key}/worklogs', { params: { path: { key: item.key }, query: { cursor: pageParam, limit: 25 } } })),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: false,
    refetchInterval: 5000,
  });
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  const total = query.data?.pages[0]?.totalMinutes ?? 0;
  const canLog = item.permissions.edit && !item.archived;
  const refresh = () => { void queryClient.invalidateQueries({ queryKey: ['worklogs', item.key] }); void queryClient.invalidateQueries({ queryKey: itemKey(item.key) }); };
  if (item.workType.level === 1) return null;
  if (query.isError) return <MessageBanner type="error" action={<Button size="compact" onClick={() => void query.refetch()}>{t('common.retry')}</Button>}>{t('time.loadFailed')}</MessageBanner>;
  return (
    <section className={styles.section} aria-labelledby="item-worklog">
      <h2 id="item-worklog" className={styles.sectionTitle}>{t('time.logHeading')}</h2>
      {query.isPending ? <Skeleton height="48px" /> : items.length === 0 ? (
        <div><p className={styles.small}>{t('time.empty')}</p>{canLog && <Button onClick={() => setLogging(true)}>{t('time.logWork')}</Button>}</div>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {items.map((l) => (
            <li key={l.id} style={{ display: 'flex', gap: 12 }}>
              <Avatar user={l.author ? toAvatarUser(l.author) : null} size="small" />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div><strong>{t('time.logEntry', { name: l.author?.displayName ?? '', duration: formatDuration(l.timeSpentMinutes), timeAgo: formatRelativeTime(l.createdAt) })}</strong></div>
                <div className={styles.small}>
                  {t('time.startedAt', { date: formatDateTime(l.startedAt) })}
                  {l.edited && <> · <Tooltip content={formatDateTime(l.updatedAt)}><span>{t('time.edited')}</span></Tooltip></>}
                </div>
                {l.description && <RichTextEditor readOnly label={t('time.description')} html={l.description} />}
                {(l.canEdit || l.canDelete) && (
                  <div style={{ display: 'flex', gap: 8 }}>
                    {l.canEdit && <Button variant="subtle" size="compact" onClick={() => setEditing(l)}>{t('time.edit')}</Button>}
                    {l.canDelete && <Button variant="subtle" size="compact" onClick={() => setDeleting(l)}>{t('time.delete')}</Button>}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {query.hasNextPage && <Button loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>{t('time.loadMore')}</Button>}
      {items.length > 0 && <p className={styles.small}>{t('time.total', { duration: formatDuration(total) })}</p>}
      {(editing || logging) && <LogWorkDialog itemKey={item.key} originalMinutes={item.originalEstimateMinutes} remainingMinutes={item.remainingEstimateMinutes} log={editing ?? undefined} onlyOnItem onClose={() => { setEditing(null); setLogging(false); }} onSaved={refresh} />}
      {deleting && (
        <ConfirmDialog
          open onOpenChange={(o) => { if (!o) setDeleting(null); }} title={t('time.deleteTitle')} confirmLabel={t('time.delete')} destructive
          onConfirm={() => {
            unwrap(api.DELETE('/api/v1/worklogs/{id}', { params: { path: { id: deleting.id } } }))
              .then(() => { refresh(); toast.show({ type: 'success', message: t('time.deleted') }); })
              .catch(() => toast.show({ type: 'error', message: t('time.deleteFailed') })).finally(() => setDeleting(null));
          }}
        >
          {t('time.deleteBody', { duration: formatDuration(deleting.timeSpentMinutes) })}
        </ConfirmDialog>
      )}
    </section>
  );
}
