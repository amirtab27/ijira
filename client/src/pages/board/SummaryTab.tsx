import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Calendar, CircleCheck, Inbox, Pencil, Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api, unwrap, type ApiSchemas } from '../../api/client';
import { Avatar, Button, EmptyState, Lozenge, Skeleton, Tooltip } from '../../components';
import { t } from '../../i18n';
import { formatRelativeTime } from '../../lib/format';
import { PriorityGlyph, WorkTypeTile, toAvatarUser } from '../spaces/shared';
import { itemUrl } from '../workItem/data';
import styles from './summary.module.css';
import { BoardOverview } from './BoardOverview';
import type { Board } from './data';

const LOZENGE = { todo: 'todo', in_progress: 'inProgress', done: 'done' } as const;
const CATEGORY_VAR = { todo: 'var(--color-chart-todo)', in_progress: 'var(--color-chart-in-progress)', done: 'var(--color-chart-done)' } as const;

function Card({ title, sub, children, failed, onRetry, pending }: { title: string; sub?: string; children: ReactNode; failed?: boolean; onRetry?: () => void; pending?: boolean }) {
  return (
    <section className={styles.card} aria-label={title}>
      <h2 className={styles.cardTitle}>{title}</h2>
      {sub && <p className={styles.sub}>{sub}</p>}
      {pending ? <Skeleton height="96px" /> : failed ? <p>{t('summary.cardFailed')} <Button size="compact" onClick={onRetry}>{t('common.retry')}</Button></p> : children}
    </section>
  );
}

function Bars({ rows }: { rows: Array<{ id: string; label: ReactNode; text: string; count: number; colour: string }> }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  const total = rows.reduce((n, r) => n + r.count, 0) || 1;
  return (
    <ul className={styles.bars}>
      {rows.map((r) => {
        const value = t('summary.percent', { count: r.count, percent: Math.round((r.count / total) * 100) });
        return (
          <li key={r.id} className={styles.barRow} aria-label={`${r.text}: ${value}`}>
            <Tooltip content={`${r.text}: ${value}`}>
              <span className={styles.barLabel}>{r.label}</span>
            </Tooltip>
            <span className={styles.barTrack}><span className={styles.bar} style={{ width: `${(r.count / max) * 100}%`, background: r.colour }} /></span>
            <span className={styles.barValue}>{value}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** Summary tab (U-SUM): the whole space, not the board's filter. */
export function SummaryTab({ board }: { board: Board }) {
  const { spaceKey } = board;
  const q = useQuery({ queryKey: ['space', spaceKey, 'summary-tab'], queryFn: () => unwrap(api.GET('/api/v1/spaces/{key}/summary', { params: { path: { key: spaceKey } } })), retry: false, refetchOnWindowFocus: true });
  const d = q.data;
  const tiles = [
    { icon: CircleCheck, n: d?.tiles.completed, label: t('summary.tileCompleted') }, { icon: Pencil, n: d?.tiles.updated, label: t('summary.tileUpdated') },
    { icon: Plus, n: d?.tiles.created, label: t('summary.tileCreated') }, { icon: Calendar, n: d?.tiles.dueSoon, label: t('summary.tileDue') },
  ];
  const empty = d && d.total === 0;
  const emptyState = <EmptyState variant="compact" icon={Inbox} title={t('summary.empty')} />;
  const workload = d ? [
    ...d.workload.map((w) => ({ id: String(w.assignee?.id ?? 'none'), label: <span className={styles.person}><Avatar user={w.assignee ? toAvatarUser(w.assignee) : null} size="small" showTooltip={false} />{w.assignee?.displayName ?? t('summary.unassigned')}</span>, text: w.assignee?.displayName ?? t('summary.unassigned'), count: w.count, colour: 'var(--color-chart-single)' })),
    ...(d.otherCount > 0 ? [{ id: 'other', label: <span>{t('summary.other', { n: d.otherPeople })}</span>, text: t('summary.other', { n: d.otherPeople }), count: d.otherCount, colour: 'var(--color-chart-single)' }] : []),
  ] : [];
  return (
    <div className={styles.page}>
      <BoardOverview key={board.id} board={board} />
      <h2 className={styles.cardTitle}>Space summary · {spaceKey}</h2>
      <div className={styles.tiles}>
        {tiles.map(({ icon: Icon, n, label }) => (
          <div key={label} className={styles.tile}>
            <Icon size={20} aria-hidden="true" className={styles.tileIcon} />
            {q.isPending ? <Skeleton width="48px" /> : <span className={styles.tileNumber}>{n ?? 0}</span>}
            <span>{label}</span>
          </div>
        ))}
      </div>
      <div className={styles.grid}>
        <Card title={t('summary.statusTitle')} sub={t('summary.statusSub')} pending={q.isPending} failed={q.isError} onRetry={() => void q.refetch()}>
          <div className={styles.legend} aria-hidden="true">
            {(['todo', 'in_progress', 'done'] as const).map((c) => <span key={c}><i style={{ background: CATEGORY_VAR[c] }} />{t(c === 'todo' ? 'summary.legendTodo' : c === 'in_progress' ? 'summary.legendProgress' : 'summary.legendDone')}</span>)}
          </div>
          {empty ? emptyState : <Bars rows={(d?.statuses ?? []).map((s) => ({ id: String(s.status.id), label: <Lozenge category={LOZENGE[s.status.category]}>{s.status.name}</Lozenge>, text: s.status.name, count: s.count, colour: CATEGORY_VAR[s.status.category] }))} />}
        </Card>
        <Card title={t('summary.priorityTitle')} sub={t('summary.prioritySub')} pending={q.isPending} failed={q.isError} onRetry={() => void q.refetch()}>
          {empty ? emptyState : <Bars rows={(d?.priorities ?? []).map((p) => ({ id: String(p.priority?.id ?? 'none'), label: <span className={styles.person}>{p.priority && <PriorityGlyph icon={p.priority.icon as never} label={p.priority.name} />}{p.priority?.name ?? t('summary.noPriority')}</span>, text: p.priority?.name ?? t('summary.noPriority'), count: p.count, colour: 'var(--color-chart-single)' }))} />}
        </Card>
        <Card title={t('summary.typeTitle')} sub={t('summary.typeSub')} pending={q.isPending} failed={q.isError} onRetry={() => void q.refetch()}>
          {empty ? emptyState : <Bars rows={(d?.workTypes ?? []).map((w) => ({ id: String(w.workType.id), label: <span className={styles.person}><WorkTypeTile icon={w.workType.icon as never} color={w.workType.color as never} label={w.workType.name} />{w.workType.name}</span>, text: w.workType.name, count: w.count, colour: 'var(--color-chart-single)' }))} />}
        </Card>
        <Card title={t('summary.workloadTitle')} sub={t('summary.workloadSub')} pending={q.isPending} failed={q.isError} onRetry={() => void q.refetch()}>
          {empty || workload.length === 0 ? emptyState : <Bars rows={workload} />}
        </Card>
      </div>
      <ActivityCard spaceKey={spaceKey} />
    </div>
  );
}

export function sentence(a: ApiSchemas['ActivityDto']): string {
  const name = a.actor?.displayName ?? t('activity.system');
  if (a.kind === 'created') return t('summary.created', { name, key: a.itemKey });
  if (a.kind === 'commented') return t('summary.commented', { name, key: a.itemKey });
  const field = (a.field ?? '').replace(/_/g, ' ');
  return a.newValue ? t('summary.changed', { name, field, key: a.itemKey, value: a.newValue }) : t('summary.changedNoValue', { name, field, key: a.itemKey });
}

function ActivityCard({ spaceKey }: { spaceKey: string }) {
  const q = useInfiniteQuery({
    queryKey: ['space', spaceKey, 'activity'], initialPageParam: undefined as string | undefined, retry: false,
    queryFn: ({ pageParam }) => unwrap(api.GET('/api/v1/spaces/{key}/activity', { params: { path: { key: spaceKey }, query: { cursor: pageParam, limit: 10 } } })),
    getNextPageParam: (l) => l.nextCursor ?? undefined,
  });
  const rows = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <section className={`${styles.card} ${styles.wide}`} aria-label={t('summary.activityTitle')}>
      <h2 className={styles.cardTitle}>{t('summary.activityTitle')}</h2>
      {q.isPending ? <Skeleton height="96px" /> : q.isError ? <p>{t('summary.cardFailed')} <Button size="compact" onClick={() => void q.refetch()}>{t('common.retry')}</Button></p> : rows.length === 0 ? <p className={styles.sub}>{t('summary.noActivity')}</p> : (
        <ul className={styles.feed}>
          {rows.map((a, i) => (
            <li key={i} className={styles.feedRow}>
              <Avatar user={a.actor ? toAvatarUser(a.actor) : null} size="small" showTooltip={false} />
              <span style={{ flex: 1 }}>{sentence(a).split(a.itemKey).flatMap((part, j, arr) => (j < arr.length - 1 ? [part, <Link key={j} to={itemUrl(a.itemKey)}>{a.itemKey}</Link>] : [part]))}</span>
              <span className={styles.sub}>{formatRelativeTime(a.at)}</span>
            </li>
          ))}
        </ul>
      )}
      {q.hasNextPage && <Button loading={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>{t('summary.loadMore')}</Button>}
    </section>
  );
}
