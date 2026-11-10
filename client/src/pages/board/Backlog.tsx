import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, unwrap, type ApiSchemas } from '../../api/client';
import { Avatar, Button, DropdownMenu, EmptyState, Lozenge, MessageBanner, Skeleton, Tag, useToast } from '../../components';
import { cardExtras } from './CardView';
import { Inbox } from 'lucide-react';
import { t } from '../../i18n';
import { cx } from '../../lib/cx';
import { formatDate } from '../../lib/format';
import { PriorityGlyph, WorkTypeTile, toAvatarUser } from '../spaces/shared';
import { InlineCreate } from '../workItem/InlineCreate';
import type { Card } from './data';
import styles from './board.module.css';

const LOZENGE = { todo: 'todo', in_progress: 'inProgress', done: 'done' } as const;

function Row({ card, menu, onOpen, display }: { card: Card; menu: Parameters<typeof DropdownMenu>[0]['items']; onOpen: () => void; display?: ApiSchemas['BoardDisplayDto'] }) {
  const extras = cardExtras(card, display);
  return (
    <div className={styles.row} role="group" aria-label={`${card.key} ${card.summary}`} onClick={(e) => { if (!(e.target as HTMLElement).closest('button, a')) onOpen(); }}>
      <WorkTypeTile icon={card.workType.icon as never} color={card.workType.color as never} label={card.workType.name} />
      <span className={cx(card.status.isFinal && styles.struck)}>{card.key}</span>
      <button type="button" className={styles.rowSummaryButton} onClick={onOpen}>{card.summary}</button>
      {card.epic && <Tag>{card.epic.name}</Tag>}
      {extras.map((x) => <span key={x.key} className={styles.meta}>{x.text}</span>)}
      <Lozenge category={LOZENGE[card.status.category]}>{card.status.name}</Lozenge>
      {card.dueDate && <span className={styles.meta}>{formatDate(card.dueDate)}</span>}
      {card.priority && <PriorityGlyph icon={card.priority.icon as never} label={card.priority.name} />}
      <Avatar user={card.assignee ? toAvatarUser(card.assignee) : null} size="small" />
      {menu.length > 0 && <DropdownMenu align="end" items={menu} trigger={<Button variant="icon" size="compact" label={t('board.rowMenu', { key: card.key })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />} />}
    </div>
  );
}

/** Kanban backlog tab (KB-04). */
export function Backlog({ board }: { board: { id: number; spaceKey: string } }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [, setParams] = useSearchParams();
  const [boardOpen, setBoardOpen] = useState(false);
  const query = useInfiniteQuery({
    queryKey: ['board', board.id, 'backlog'],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => unwrap(api.GET('/api/v1/boards/{id}/backlog', { params: { path: { id: board.id }, query: { cursor: pageParam, limit: 50 } } })),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: false,
  });
  if (query.isPending) return <div className={styles.section}><Skeleton height="40px" /><Skeleton height="40px" /></div>;
  if (query.isError) return <div className={styles.section}><MessageBanner type="error" action={<Button size="compact" onClick={() => void query.refetch()}>{t('common.retry')}</Button>}>{t('board.loadFailed')}</MessageBanner></div>;
  const first = query.data.pages[0];
  const items = query.data.pages.flatMap((p) => p.items);
  const open = (key: string) => setParams((p) => { const n = new URLSearchParams(p); n.set('item', key); n.set('board', String(board.id)); return n; });
  const reload = () => queryClient.invalidateQueries({ queryKey: ['board', board.id] });
  const fail = () => toast.show({ type: 'error', message: t('item.actionFailed') });

  const rank = (key: string, body: { afterKey?: string; beforeKey?: string }) =>
    unwrap(api.POST('/api/v1/work-items/{key}/rank', { params: { path: { key } }, body })).then(reload).catch(fail);
  const moveToBoard = async (card: Card) => {
    try {
      const list = (await unwrap(api.GET('/api/v1/work-items/{key}/transitions', { params: { path: { key: card.key } } }))).items;
      const tr = list.find((x) => x.toStatusId === first.moveToStatusId);
      if (!tr) { toast.show({ type: 'error', message: t('board.noTransition') }); return; }
      await unwrap(api.POST('/api/v1/work-items/{key}/transitions', { params: { path: { key: card.key } }, body: { transitionId: tr.transitionId } }));
      void reload();
    } catch { fail(); }
  };

  const rowMenu = (card: Card, index: number): Parameters<typeof DropdownMenu>[0]['items'] => {
    if (!first.canEdit) return [];
    return [
      ...(first.moveToStatusId ? [{ id: 'board', label: t('board.moveToBoard'), onSelect: () => void moveToBoard(card) }] : []),
      { id: 'top', label: t('board.moveTop'), disabled: index === 0, onSelect: () => void rank(card.key, { beforeKey: items[0].key }) },
      { id: 'bottom', label: t('board.moveBottom'), disabled: index === items.length - 1, onSelect: () => void rank(card.key, { afterKey: items[items.length - 1].key }) },
    ];
  };

  return (
    <div className={styles.section}>
      {first.boardColumnName && (
        <>
          <button type="button" className={styles.sectionHeader} aria-expanded={boardOpen} onClick={() => setBoardOpen((o) => !o)}>
            {boardOpen ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
            {t('board.kanbanSection')} <span className={styles.limit}>{first.boardItemCount}</span>
          </button>
          {boardOpen && <div className={styles.rowList}>{first.boardItems.map((c) => <Row key={c.key} card={c} display={first.display} menu={[]} onOpen={() => open(c.key)} />)}</div>}
        </>
      )}
      <h2 className={styles.sectionHeader} style={{ cursor: 'default' }}>{first.backlogColumnName || t('board.backlogHeading')} <span className={styles.limit}>{first.backlogCount}</span></h2>
      {items.length === 0 ? <p className={styles.meta}>{t('board.backlogEmpty')}</p> : (
        <div className={styles.rowList}>{items.map((c, i) => <Row key={c.key} card={c} display={first.display} menu={rowMenu(c, i)} onOpen={() => open(c.key)} />)}</div>
      )}
      {query.hasNextPage && <Button loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>{t('board.backlogLoadMore')}</Button>}
      {first.canEdit && <InlineCreate spaceKey={board.spaceKey} />}
      {items.length === 0 && !first.canEdit && <EmptyState variant="compact" icon={Inbox} title={t('board.backlogEmpty')} />}
    </div>
  );
}
