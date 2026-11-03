import { useQueryClient } from '@tanstack/react-query';
import { Inbox, MoreHorizontal } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { DragEndEvent, DragStartEvent } from '@dnd-kit/core';
import { api, ApiError, unwrap, type ApiSchemas } from '../../api/client';
import { useMe } from '../../app/session';
import {
  Avatar, Button, DragDrop, DropdownMenu, DraggableItem, DropZone, EmptyState, MessageBanner, Select, Spinner, TextField, useToast, type MenuEntry,
} from '../../components';
import { TriangleAlert } from 'lucide-react';
import { t } from '../../i18n';
import { cx } from '../../lib/cx';
import { toAvatarUser } from '../spaces/shared';
import { InlineCreate } from '../workItem/InlineCreate';
import { itemKey, itemUrl } from '../workItem/data';
import { TransitionDialog } from '../workItem/WorkItemView';
import { CompleteSprintDialog } from './SprintDialogs';
import { CardView } from './CardView';
import type { BoardData, Card, Column } from './data';
import styles from './board.module.css';

type Transition = ApiSchemas['AvailableTransitionDto'];
const UNASSIGNED = 'unassigned';

/** Moves a card in a copy of the board data, for the optimistic update. */
function moved(data: BoardData, key: string, toColumn: number, statusId?: number): BoardData {
  let card: Card | undefined;
  const columns = data.columns.map((c) => {
    const found = c.cards.find((x) => x.key === key);
    if (found) card = found;
    return { ...c, cards: c.cards.filter((x) => x.key !== key) };
  });
  if (!card) return data;
  const placed = statusId ? { ...card, status: { ...card.status, ...(columns.find((c) => c.id === toColumn)?.statuses.find((s) => s.id === statusId) ?? {}) } } : card;
  return { ...data, columns: columns.map((c) => (c.id === toColumn ? { ...c, cards: [...c.cards, placed], count: c.count } : c)) };
}

export function BoardView({ board, data }: { board: { id: number; spaceKey: string; canAdminister: boolean }; data: BoardData }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const me = useMe().data;
  const [params, setParams] = useSearchParams();
  const search = params.get('q') ?? '';
  const assignees = (params.get('assignees') ?? '').split(',').filter(Boolean);
  const selectedKey = params.get('item');
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [announce, setAnnounce] = useState('');
  const [busyKeys, setBusyKeys] = useState<Set<string>>(new Set());
  const [pendingTransition, setPendingTransition] = useState<{ item: ApiSchemas['WorkItemDto']; transition: Transition } | null>(null);
  const transitionsCache = useRef(new Map<string, Transition[]>());
  const [completing, setCompleting] = useState(false);
  const sprintParam = Number(params.get('sprint')) || undefined;
  const dataKey = ['board', board.id, 'data', sprintParam ?? null];

  const setParam = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) { if (v) next.set(k, v); else next.delete(k); }
    setParams(next, { replace: true });
  };
  const canEdit = data.canEdit;
  const allCards = data.columns.flatMap((c) => c.cards);
  const people = useMemo(() => {
    const map = new Map<number, ApiSchemas['UserSummaryDto']>();
    allCards.forEach((c) => { if (c.assignee) map.set(c.assignee.id, c.assignee); });
    return [...map.values()].sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [allCards]);
  const filtered = Boolean(search || assignees.length);
  const matches = (c: Card) => {
    const q = search.trim().toLowerCase();
    if (q && !(c.key.toLowerCase().includes(q) || c.summary.toLowerCase().includes(q) || c.labels.some((l) => l.toLowerCase().includes(q)))) return false;
    if (assignees.length) {
      const id = c.assignee ? String(c.assignee.id) : UNASSIGNED;
      if (!assignees.includes(id)) return false;
    }
    return true;
  };
  const shownCount = data.columns.reduce((n, c) => n + c.cards.filter(matches).length, 0);

  const fetchTransitions = async (key: string): Promise<Transition[]> => {
    const list = (await unwrap(api.GET('/api/v1/work-items/{key}/transitions', { params: { path: { key } } }))).items;
    transitionsCache.current.set(key, list);
    return list;
  };
  const setBusy = (key: string, on: boolean) => setBusyKeys((s) => { const n = new Set(s); if (on) n.add(key); else n.delete(key); return n; });
  const reload = () => queryClient.invalidateQueries({ queryKey: ['board', board.id] });

  const rank = async (key: string, body: { afterKey?: string; beforeKey?: string }) => {
    setBusy(key, true);
    try {
      await unwrap(api.POST('/api/v1/work-items/{key}/rank', { params: { path: { key } }, body }));
    } catch {
      toast.show({ type: 'error', message: t('board.rankFailed', { key }) });
    } finally {
      setBusy(key, false);
      void reload();
    }
  };

  const moveToColumn = async (card: Card, column: Column) => {
    const previous = queryClient.getQueryData<BoardData>(dataKey);
    setBusy(card.key, true);
    try {
      const list = await fetchTransitions(card.key);
      const ids = new Set(column.statuses.map((s) => s.id));
      const tr = list.find((x) => ids.has(x.toStatusId));
      if (!tr) {
        toast.show({ type: 'error', message: t('board.noTransition') });
        return;
      }
      if (tr.requiresComment || tr.missingFields.length) {
        const item = await unwrap(api.GET('/api/v1/work-items/{key}', { params: { path: { key: card.key } } }));
        setPendingTransition({ item, transition: tr });
        return;
      }
      queryClient.setQueryData<BoardData>(dataKey, (d) => (d ? moved(d, card.key, column.id, tr.toStatusId) : d));
      if (column.maxItems !== null && column.cards.length + 1 > column.maxItems) setAnnounce(t('board.overLimitLive', { column: column.name }));
      await unwrap(api.POST('/api/v1/work-items/{key}/transitions', { params: { path: { key: card.key } }, body: { transitionId: tr.transitionId } }));
      void queryClient.invalidateQueries({ queryKey: itemKey(card.key) });
    } catch (e) {
      if (previous) queryClient.setQueryData(dataKey, previous);
      toast.show({ type: 'error', message: e instanceof ApiError && e.code.startsWith('TRANSITION_') ? t('item.moveNotAllowed') : t('workItem.moveFailed', { key: card.key }) });
    } finally {
      setBusy(card.key, false);
      void reload();
    }
  };

  const onDragStart = (e: DragStartEvent) => {
    setActiveKey(String(e.active.id));
    void fetchTransitions(String(e.active.id)).catch(() => {});
  };
  const onDragEnd = (e: DragEndEvent) => {
    setActiveKey(null);
    const key = String(e.active.id);
    const over = e.over ? String(e.over.id) : null;
    const from = data.columns.find((c) => c.cards.some((x) => x.key === key));
    const card = from?.cards.find((x) => x.key === key);
    if (!over || !from || !card || !canEdit) return;
    if (over.startsWith('card:')) {
      const targetKey = over.slice(5);
      if (targetKey === key) return;
      const column = data.columns.find((c) => c.cards.some((x) => x.key === targetKey));
      if (!column) return;
      if (column.id === from.id) {
        const fromIndex = from.cards.findIndex((x) => x.key === key);
        const toIndex = from.cards.findIndex((x) => x.key === targetKey);
        void rank(key, fromIndex < toIndex ? { afterKey: targetKey } : { beforeKey: targetKey });
      } else void moveToColumn(card, column);
    } else if (over.startsWith('col:')) {
      const column = data.columns.find((c) => `col:${c.id}` === over);
      if (!column) return;
      if (column.id === from.id) {
        const last = column.cards[column.cards.length - 1];
        if (last && last.key !== key) void rank(key, { afterKey: last.key });
      } else void moveToColumn(card, column);
    }
  };

  const allowedFor = (column: Column): boolean => {
    if (!activeKey) return true;
    const from = data.columns.find((c) => c.cards.some((x) => x.key === activeKey));
    if (from?.id === column.id) return true;
    const list = transitionsCache.current.get(activeKey);
    if (!list) return true;
    return list.some((x) => column.statuses.some((s) => s.id === x.toStatusId));
  };

  const cardMenu = (card: Card, from: Column): MenuEntry[] => {
    if (!canEdit) return [{ id: 'copy', label: t('board.copyLink'), onSelect: () => void navigator.clipboard?.writeText(`${window.location.origin}${itemUrl(card.key)}`) }];
    return [
      { id: 'move', label: t('board.moveTo'), items: data.columns.filter((c) => c.id !== from.id).map((c) => ({ id: `c${c.id}`, label: c.name, onSelect: () => void moveToColumn(card, c) })) },
      {
        id: 'flag', label: t(card.flagged ? 'board.unflag' : 'board.flag'),
        onSelect: () => { unwrap(api.PATCH('/api/v1/work-items/{key}', { params: { path: { key: card.key } }, body: { flagged: !card.flagged } })).then(reload).catch(() => toast.show({ type: 'error', message: t('item.saveFailed') })); },
      },
      { id: 'copy', label: t('board.copyLink'), onSelect: () => void navigator.clipboard?.writeText(`${window.location.origin}${itemUrl(card.key)}`) },
    ];
  };

  const toggleAssignee = (id: string) => setParam({ assignees: (assignees.includes(id) ? assignees.filter((x) => x !== id) : [...assignees, id]).join(',') || null });
  const describe = (id: string | number) => String(id).replace(/^(card|col):/, '');
  const activeCard = activeKey ? allCards.find((c) => c.key === activeKey) : null;

  return (
    <>
      <div className={styles.toolbar} role="toolbar" aria-label={t('board.search')}>
        <TextField variant="search" hideLabel label={t('board.search')} placeholder={t('board.search')} className={styles.search} value={search} onValueChange={(v) => setParam({ q: v || null })} />
        <div role="group" aria-label={t('board.assignees')} style={{ display: 'flex', gap: 4 }}>
          {people.slice(0, 6).map((p) => (
            <button key={p.id} type="button" aria-pressed={assignees.includes(String(p.id))} aria-label={p.displayName} onClick={() => toggleAssignee(String(p.id))} style={{ background: 'none', border: assignees.includes(String(p.id)) ? '2px solid var(--color-brand-primary)' : '2px solid transparent', borderRadius: '50%', padding: 0, cursor: 'pointer' }}>
              <Avatar user={toAvatarUser(p)} size="small" showTooltip={false} />
            </button>
          ))}
          {allCards.some((c) => !c.assignee) && (
            <button type="button" aria-pressed={assignees.includes(UNASSIGNED)} aria-label={t('board.unassigned')} onClick={() => toggleAssignee(UNASSIGNED)} style={{ background: 'none', border: assignees.includes(UNASSIGNED) ? '2px solid var(--color-brand-primary)' : '2px solid transparent', borderRadius: '50%', padding: 0, cursor: 'pointer' }}>
              <Avatar user={null} size="small" showTooltip={false} />
            </button>
          )}
        </div>
        {filtered && <Button variant="subtle" onClick={() => setParam({ q: null, assignees: null })}>{t('board.clearFilters')}</Button>}
        <span className={styles.metaSpacer} />
        {data.sprint && data.activeSprints.length > 1 && (
          <Select
            hideLabel label={t('scrum.sprintSelect')} options={data.activeSprints.map((s) => ({ value: String(s.id), label: s.name }))}
            value={{ value: String(data.sprint.id), label: data.sprint.name }} onChange={(o) => o && setParam({ sprint: o.value })}
          />
        )}
        {data.sprint && data.sprint.name && data.activeSprints.length === 1 && <strong>{data.sprint.name}</strong>}
        {data.sprint && data.canEdit && <Button variant="primary" onClick={() => setCompleting(true)}>{t('scrum.completeSprint')}</Button>}
        {board.canAdminister && data.hiddenStatusItemCount > 0 && <span className={styles.meta}>{t('board.hiddenItems', { count: data.hiddenStatusItemCount })}</span>}
      </div>
      {filtered && shownCount === 0 && allCards.length > 0 && (
        <div className={styles.pad}><MessageBanner type="information" action={<Button size="compact" onClick={() => setParam({ q: null, assignees: null })}>{t('board.clearFilters')}</Button>}>{t('board.noMatch')}</MessageBanner></div>
      )}
      <div role="status" className="sr-only">{announce}</div>
      <DragDrop describe={describe} activeId={activeKey} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActiveKey(null)}
        renderOverlay={() => (activeCard ? <div className={styles.card}><p className={styles.summary}>{activeCard.summary}</p></div> : null)}>
        <div className={styles.board}>
          {data.columns.map((column) => {
            const cards = column.cards.filter(matches);
            const over = column.maxItems !== null && column.cards.length > column.maxItems;
            const under = column.minItems !== null && column.cards.length < column.minItems;
            const invalid = !allowedFor(column);
            return (
              <section key={column.id} className={cx(styles.column, invalid && styles.invalid)} aria-label={t('board.columnLabel', { name: column.name })} aria-disabled={invalid || undefined}>
                <div className={cx(styles.columnHeader, (over || under) && styles.breach)}>
                  <span className={styles.columnName}>{filtered ? t('board.columnCountOf', { name: column.name, shown: cards.length, count: column.cards.length }) : t('board.columnCount', { name: column.name, count: column.cards.length })}</span>
                  {(over || under) && <TriangleAlert size={16} role="img" aria-label={over ? t('board.overLimit', { n: column.maxItems ?? 0 }) : t('board.underMin', { n: column.minItems ?? 0 })} />}
                  {(column.minItems !== null || column.maxItems !== null) && (
                    <span className={styles.limit}>{column.minItems !== null && column.maxItems !== null ? t('board.minMax', { min: column.minItems, max: column.maxItems }) : column.maxItems !== null ? t('board.max', { n: column.maxItems }) : t('board.min', { n: column.minItems ?? 0 })}</span>
                  )}
                </div>
                <DropZone id={`col:${column.id}`} invalid={invalid || !canEdit} active={Boolean(activeKey)} className={styles.columnDrop}>
                  <div className={styles.cards}>
                    {cards.length === 0 && column.cards.length === 0 && (
                      <EmptyState variant="compact" icon={Inbox} title={t('board.emptyTitle')} description={t('board.emptyBody')} />
                    )}
                    {cards.map((card) => (
                      <DropZone key={card.key} id={`card:${card.key}`} invalid={!canEdit}>
                        <div className={styles.cardWrap} onClick={() => setParam({ item: card.key })} onKeyDown={(e) => { if (e.key === 'Enter' && (e.target as HTMLElement).getAttribute('aria-roledescription') === 'draggable') setParam({ item: card.key }); }}>
                          <DraggableItem id={card.key} disabled={!canEdit}>
                            <CardView
                              card={card} isLast={column.isLast} timeZone={me?.timeZone} selected={selectedKey === card.key} busy={busyKeys.has(card.key)} showStatus={column.statuses.length > 1}
                            />
                          </DraggableItem>
                          <div className={styles.cardMenu} onClick={(e) => e.stopPropagation()}>
                            <DropdownMenu align="end" items={cardMenu(card, column)} trigger={<Button variant="icon" size="compact" label={t('board.cardMenu', { key: card.key })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />} />
                          </div>
                        </div>
                      </DropZone>
                    ))}
                  </div>
                  {data.canEdit && <InlineCreate spaceKey={board.spaceKey} />}
                </DropZone>
              </section>
            );
          })}
        </div>
      </DragDrop>
      {pendingTransition && (
        <TransitionDialog item={pendingTransition.item} transition={pendingTransition.transition} onClose={() => { setPendingTransition(null); void reload(); }}
          onRun={async (tr, comment) => {
            await unwrap(api.POST('/api/v1/work-items/{key}/transitions', { params: { path: { key: pendingTransition.item.key } }, body: { transitionId: tr.transitionId, comment } }));
            void reload();
          }} />
      )}
      {completing && data.sprint && <CompleteSprintDialog board={board} sprint={{ id: data.sprint.id, name: data.sprint.name }} onClose={() => setCompleting(false)} />}
      {busyKeys.size > 0 && <span className="sr-only"><Spinner /></span>}
    </>
  );
}
