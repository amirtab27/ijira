import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, Inbox, MoreHorizontal } from 'lucide-react';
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
import { formatDate, todayDateOnly } from '../../lib/format';
import { toAvatarUser } from '../spaces/shared';
import { InlineCreate } from '../workItem/InlineCreate';
import { itemKey, itemUrl } from '../workItem/data';
import { TransitionDialog } from '../workItem/WorkItemView';
import { FilterPopover } from './FilterPopover';
import { CompleteSprintDialog } from './SprintDialogs';
import { CardView } from './CardView';
import { useColumnEditing } from './ColumnEdit';
import type { Board, BoardData, Card, Column } from './data';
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

/** Working days left including today (Mon to Fri; the board's own working days arrive with its settings page). */
function TimeLeft({ end, tz }: { end: string; tz?: string }) {
  const today = todayDateOnly(new Date(), tz);
  const days = (from: string, to: string) => {
    let n = 0;
    for (const d = new Date(`${from}T00:00:00Z`); d <= new Date(`${to}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) n += 1;
    return n;
  };
  if (end < today) {
    const ago = Math.max(1, days(end, today) - 1);
    return <span className={styles.overdue}><TriangleAlert size={16} aria-hidden="true" />{t('lanes.endedAgo', { count: ago })}</span>;
  }
  if (end === today) return <span className={styles.meta}>{t('lanes.endsToday')}</span>;
  return <span className={styles.meta}>{t('lanes.daysLeft', { count: days(today, end) })}</span>;
}

export function BoardView({ board, data }: { board: Board; data: BoardData }) {
  const columnEdit = useColumnEditing(board);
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
  const display = data.display;
  const quick = (params.get('quick') ?? '').split(',').filter(Boolean).map(Number);
  const filterParam = (name: string) => (params.get(name) ?? '').split('|').filter(Boolean);
  const popoverFilters: Record<'type' | 'label' | 'epic' | 'priority' | 'fix', string[]> = { type: filterParam('type'), label: filterParam('label'), epic: filterParam('epic'), priority: filterParam('priority'), fix: filterParam('fix') };
  const popoverCount = Object.values(popoverFilters).filter((v) => v.length > 0).length;
  const groupKey = `ijira.group.${board.id}`;
  const [group, setGroupState] = useState<string>(() => localStorage.getItem(groupKey) ?? display.swimlaneBase);
  const setGroup = (g: string) => { setGroupState(g); localStorage.setItem(groupKey, g); };
  const [collapsedLanes, setCollapsedLanes] = useState<Set<string>>(() => { try { return new Set(JSON.parse(localStorage.getItem(`${groupKey}.collapsed`) ?? '[]') as string[]); } catch { return new Set(); } });
  const toggleLane = (id: string) => setCollapsedLanes((c) => { const n = new Set(c); if (n.has(id)) n.delete(id); else n.add(id); localStorage.setItem(`${groupKey}.collapsed`, JSON.stringify([...n])); return n; });
  const sprintMode = data.type === 'scrum';
  const canEdit = data.canEdit;
  const allCards = data.columns.flatMap((c) => c.cards);
  const people = useMemo(() => {
    const map = new Map<number, ApiSchemas['UserSummaryDto']>();
    allCards.forEach((c) => { if (c.assignee) map.set(c.assignee.id, c.assignee); });
    return [...map.values()].sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [allCards]);
  const filtered = Boolean(search || assignees.length || quick.length || popoverCount > 0);
  const matches = (c: Card) => {
    const q = search.trim().toLowerCase();
    if (q && !(c.key.toLowerCase().includes(q) || c.summary.toLowerCase().includes(q) || c.labels.some((l) => l.toLowerCase().includes(q)))) return false;
    if (assignees.length) {
      const id = c.assignee ? String(c.assignee.id) : UNASSIGNED;
      if (!assignees.includes(id)) return false;
    }
    if (quick.length && !quick.every((i) => c.quickFilters.includes(i))) return false;
    if (popoverFilters.type.length && !popoverFilters.type.includes(c.workType.name)) return false;
    if (popoverFilters.label.length && !popoverFilters.label.some((l) => c.labels.includes(l))) return false;
    if (popoverFilters.epic.length && !(c.epic && popoverFilters.epic.includes(c.epic.name))) return false;
    if (popoverFilters.priority.length && !(c.priority && popoverFilters.priority.includes(c.priority.name))) return false;
    if (popoverFilters.fix.length && !popoverFilters.fix.some((v) => c.fixVersions.includes(v))) return false;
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
      const colId = Number(over.split(':')[1]);
      const column = data.columns.find((c) => c.id === colId);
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
  // Spoken by the live region (DEF-006): a column is named, never shown by its id.
  const describe = (id: string | number) => {
    const text = String(id);
    if (text.startsWith('col:')) return data.columns.find((c) => c.id === Number(text.split(':')[1]))?.name ?? text;
    if (text.startsWith('card:')) {
      const key = text.slice(5);
      const column = data.columns.find((c) => c.cards.some((x) => x.key === key));
      return column && key !== activeKey ? t('board.cardInColumn', { key, column: column.name }) : key;
    }
    return text;
  };
  const activeCard = activeKey ? allCards.find((c) => c.key === activeKey) : null;

  const header = (column: Column, cards: Card[]) => {
    const over = column.maxItems !== null && column.cards.length > column.maxItems;
    const under = column.minItems !== null && column.cards.length < column.minItems;
    return (
      <div className={cx(styles.columnHeader, (over || under) && styles.breach)}>
        <span className={styles.columnName}>{filtered ? t('board.columnCountOf', { name: column.name, shown: cards.length, count: column.cards.length }) : t('board.columnCount', { name: column.name, count: column.cards.length })}</span>
        {(over || under) && <TriangleAlert size={16} role="img" aria-label={over ? t('board.overLimit', { n: column.maxItems ?? 0 }) : t('board.underMin', { n: column.minItems ?? 0 })} />}
        {columnEdit.enabled && columnEdit.menuButton(column.id, column.name)}
        {(column.minItems !== null || column.maxItems !== null) && (
          <span className={styles.limit}>{column.minItems !== null && column.maxItems !== null ? t('board.minMax', { min: column.minItems, max: column.maxItems }) : column.maxItems !== null ? t('board.max', { n: column.maxItems }) : t('board.min', { n: column.minItems ?? 0 })}</span>
        )}
      </div>
    );
  };
  const cardNode = (card: Card, column: Column) => (
    <DropZone key={card.key} id={`card:${card.key}`} invalid={!canEdit}>
      <div className={styles.cardWrap} onClick={() => setParam({ item: card.key, board: String(board.id) })} onKeyDown={(e) => { if (e.key === 'Enter' && (e.target as HTMLElement).getAttribute('aria-roledescription') === 'draggable') setParam({ item: card.key, board: String(board.id) }); }}>
        <DraggableItem id={card.key} disabled={!canEdit}>
          <CardView card={card} display={display} isLast={column.isLast} timeZone={me?.timeZone} selected={selectedKey === card.key} busy={busyKeys.has(card.key)} showStatus={column.statuses.length > 1} />
        </DraggableItem>
        <div className={styles.cardMenu} onClick={(e) => e.stopPropagation()}>
          <DropdownMenu align="end" items={cardMenu(card, column)} trigger={<Button variant="icon" size="compact" label={t('board.cardMenu', { key: card.key })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />} />
        </div>
      </div>
    </DropZone>
  );

  // Swimlanes (SC-14): the server tags query lanes; the other groupings are derived from the cards.
  const laneOf = (c: Card): { id: string; name: string } => {
    switch (group) {
      case 'assignee': return c.assignee ? { id: `a${c.assignee.id}`, name: c.assignee.displayName } : { id: 'a-none', name: t('lanes.unassigned') };
      case 'epic': return c.epic ? { id: `e${c.epic.key}`, name: c.epic.name } : { id: 'e-none', name: t('lanes.noEpic') };
      case 'subtask': return c.parentKey ? { id: `p${c.parentKey}`, name: `${c.parentKey} ${c.parentSummary ?? ''}`.trim() } : { id: 'p-none', name: t('lanes.other') };
      case 'queries': return c.swimlane === null ? { id: 'q-none', name: t('lanes.everything') } : { id: `q${c.swimlane}`, name: display.swimlaneNames[c.swimlane] ?? '' };
      default: return { id: 'all', name: '' };
    }
  };
  const laneList = (() => {
    if (group === 'none') return null;
    const map = new Map<string, { id: string; name: string; count: number }>();
    for (const col of data.columns) for (const c of col.cards.filter(matches)) {
      const l = laneOf(c);
      const e = map.get(l.id);
      if (e) e.count += 1; else map.set(l.id, { ...l, count: 1 });
    }
    const last = new Set(['a-none', 'e-none', 'p-none', 'q-none']);
    return [...map.values()].sort((x, y) => (last.has(x.id) ? 1 : 0) - (last.has(y.id) ? 1 : 0) || (group === 'queries' ? Number(x.id.slice(1)) - Number(y.id.slice(1)) : x.name.localeCompare(y.name)));
  })();
  const activeLane = activeCard ? laneOf(activeCard).id : null;

  return (
    <>
      {data.sprint && (
        <div className={styles.sprintBar}>
          <div className={styles.sprintTitle}>
            {data.activeSprints.length > 1 ? (
              <Select hideLabel label={t('scrum.sprintSelect')} options={data.activeSprints.map((x) => ({ value: String(x.id), label: x.name }))} value={{ value: String(data.sprint.id), label: data.sprint.name }} onChange={(o) => o && setParam({ sprint: o.value })} />
            ) : <h2 className={styles.title} style={{ fontSize: 'var(--font-style-section-title-size)' }}>{data.sprint.name}</h2>}
            <span className={styles.meta}>
              {data.sprint.startDate && data.sprint.endDate ? `${formatDate(data.sprint.startDate)} – ${formatDate(data.sprint.endDate)}` : ''}
              {data.sprint.goal ? ` · ${data.sprint.goal}` : ''}
            </span>
          </div>
          {data.sprint.endDate && <TimeLeft end={data.sprint.endDate} tz={me?.timeZone} />}
          {data.canManageSprints && <Button variant="primary" onClick={() => setCompleting(true)}>{t('scrum.completeSprint')}</Button>}
        </div>
      )}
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
        {display.quickFilters.length > 0 && (
          <div role="group" aria-label={t('lanes.quickFilters')} style={{ display: 'flex', gap: 4 }}>
            {display.quickFilters.map((qf, i) => (
              <Button key={qf.name} size="compact" selected={quick.includes(i)} aria-pressed={quick.includes(i)} title={qf.description ?? undefined} onClick={() => setParam({ quick: (quick.includes(i) ? quick.filter((x) => x !== i) : [...quick, i]).join(',') || null })}>{qf.name}</Button>
            ))}
          </div>
        )}
        {!sprintMode && <FilterPopover cards={allCards} values={popoverFilters} count={popoverCount} onChange={(name, v) => setParam({ [name]: v.join('|') || null })} onClear={() => setParam({ type: null, label: null, epic: null, priority: null, fix: null })} />}
        <Select
          hideLabel label={t('lanes.groupLabel')} className={styles.filter}
          options={[{ value: 'none', label: t('lanes.none') }, { value: 'assignee', label: t('lanes.assignee') }, { value: 'epic', label: t('lanes.epic') }, { value: 'subtask', label: t('lanes.subtask') }, ...(display.swimlaneNames.length ? [{ value: 'queries', label: t('lanes.queries') }] : [])]}
          value={{ value: group, label: t('lanes.group', { choice: t(`lanes.${group === 'none' ? 'none' : group}` as 'lanes.none') }) }}
          onChange={(o) => o && setGroup(o.value)}
        />
        {filtered && <Button variant="subtle" onClick={() => setParam({ q: null, assignees: null, quick: null, type: null, label: null, epic: null, priority: null, fix: null })}>{t('board.clearFilters')}</Button>}
        <span className={styles.metaSpacer} />
        {board.canAdminister && data.hiddenStatusItemCount > 0 && <span className={styles.meta}>{t('board.hiddenItems', { count: data.hiddenStatusItemCount })}</span>}
      </div>
      {filtered && shownCount === 0 && allCards.length > 0 && (
        <div className={styles.pad}><MessageBanner type="information" action={<Button size="compact" onClick={() => setParam({ q: null, assignees: null, quick: null, type: null, label: null, epic: null, priority: null, fix: null })}>{t('board.clearFilters')}</Button>}>{t('board.noMatch')}</MessageBanner></div>
      )}
      <div role="status" className="sr-only">{announce}</div>
      <DragDrop describe={describe} activeId={activeKey} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActiveKey(null)}
        renderOverlay={() => (activeCard ? <div className={styles.card}><p className={styles.summary}>{activeCard.summary}</p></div> : null)}>
        {laneList ? (
          <div className={styles.board} style={{ flexDirection: 'column' }}>
            <div className={styles.laneRow}>
              {data.columns.map((column) => <div key={column.id} className={cx(styles.laneCell, styles.column)} style={{ background: 'none', padding: 0 }}>{header(column, column.cards.filter(matches))}</div>)}
              {columnEdit.enabled && <div className={styles.addColumn}>{columnEdit.addButton}</div>}
            </div>
            {laneList.map((lane) => {
              const open = !collapsedLanes.has(lane.id);
              return (
                <section key={lane.id} aria-label={lane.name}>
                  <button type="button" className={styles.laneHeader} aria-expanded={open} aria-label={t('lanes.toggleLane', { name: lane.name })} onClick={() => toggleLane(lane.id)}>
                    {open ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}
                    <strong>{lane.name}</strong> <span className={styles.limit}>{t('lanes.laneCount', { count: lane.count })}</span>
                  </button>
                  {open && (
                    <div className={styles.laneRow}>
                      {data.columns.map((column) => {
                        const cards = column.cards.filter((c) => matches(c) && laneOf(c).id === lane.id);
                        const invalid = !allowedFor(column) || Boolean(activeKey && activeLane !== lane.id);
                        return (
                          <div key={column.id} className={cx(styles.laneCell, styles.column, invalid && styles.invalid)}>
                            <DropZone id={`col:${column.id}:${lane.id}`} invalid={invalid || !canEdit} active={Boolean(activeKey)} className={styles.columnDrop}>
                              <div className={styles.cards}>{cards.map((card) => cardNode(card, column))}</div>
                            </DropZone>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        ) : (
          <div className={styles.board}>
            {data.columns.map((column) => {
              const cards = column.cards.filter(matches);
              const invalid = !allowedFor(column);
              return (
                <section key={column.id} className={cx(styles.column, invalid && styles.invalid)} aria-label={t('board.columnLabel', { name: column.name })} aria-disabled={invalid || undefined}>
                  {header(column, cards)}
                  <DropZone id={`col:${column.id}`} invalid={invalid || !canEdit} active={Boolean(activeKey)} className={styles.columnDrop}>
                    <div className={styles.cards}>
                      {cards.length === 0 && column.cards.length === 0 && (
                        <EmptyState variant="compact" icon={Inbox} title={t('board.emptyTitle')} description={t('board.emptyBody')} />
                      )}
                      {cards.map((card) => cardNode(card, column))}
                    </div>
                    {data.canEdit && !sprintMode && <InlineCreate spaceKey={board.spaceKey} statusId={column.statuses[0]?.id} />}
                  </DropZone>
                </section>
              );
            })}
            {columnEdit.enabled && <div className={styles.addColumn}>{columnEdit.addButton}</div>}
          </div>
        )}
      </DragDrop>
      {columnEdit.dialogs}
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
