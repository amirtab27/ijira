import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, Flag, GripVertical, Inbox, MoreHorizontal, Target, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { DragEndEvent } from '@dnd-kit/core';
import { api, unwrap, type ApiSchemas } from '../../api/client';
import { cardExtras } from './CardView';
import { useMe } from '../../app/session';
import {
  Avatar, AvatarGroup, Button, Checkbox, DragDrop, DragHandleItem, DropdownMenu, DropZone, EmptyState, InlineEdit, Lozenge, MessageBanner, Select, Skeleton, Tag, TextField, Tooltip, useToast, type MenuEntry,
} from '../../components';
import { t } from '../../i18n';
import { cx } from '../../lib/cx';
import { formatDate, formatDuration, todayDateOnly } from '../../lib/format';
import { PriorityGlyph, WorkTypeTile, toAvatarUser } from '../spaces/shared';
import { InlineCreate } from '../workItem/InlineCreate';
import { boardUrl } from './data';
import { FilterPopover } from './FilterPopover';
import { CompleteSprintDialog, DeleteSprintDialog, SprintDialog, type Sprint } from './SprintDialogs';
import styles from './board.module.css';

type Row = ApiSchemas['PlanningRowDto'];
type Planning = ApiSchemas['PlanningDto'];
const LOZENGE = { todo: 'todo', in_progress: 'inProgress', done: 'done' } as const;
const UNASSIGNED = 'unassigned';

const planningKey = (id: number) => ['board', id, 'planning'];

function estimateText(statistic: Planning['estimationStatistic'], value: { minutes: number | null; points: number | null; custom?: string | null }): string | null {
  if (statistic === 'issue_count') return null;
  if (statistic === 'custom_field') return value.custom ?? t('scrum.noEstimate');
  if (statistic === 'story_points') return value.points === null ? t('scrum.noEstimate') : String(value.points);
  return value.minutes === null ? t('scrum.noEstimate') : formatDuration(value.minutes);
}
const totalText = (statistic: Planning['estimationStatistic'], n: { count: number; estimate: number }) =>
  statistic === 'issue_count' ? String(n.count) : statistic === 'original_estimate' ? (n.estimate ? formatDuration(n.estimate) : t('scrum.zeroTime')) : String(n.estimate);

export function ScrumBacklog({ board }: { board: { id: number; spaceKey: string } }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const me = useMe().data;
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const assignees = (params.get('assignees') ?? '').split(',').filter(Boolean);
  const quick = (params.get('quick') ?? '').split(',').filter(Boolean).map(Number);
  const pf = (name: string) => (params.get(name) ?? '').split('|').filter(Boolean);
  const popover: Record<'type' | 'label' | 'epic' | 'priority' | 'fix', string[]> = { type: pf('type'), label: pf('label'), epic: pf('epic'), priority: pf('priority'), fix: pf('fix') };
  const popoverCount = Object.values(popover).filter((v) => v.length > 0).length;
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [collapsed, setCollapsed] = useState<Set<number>>(() => {
    try { return new Set(JSON.parse(localStorage.getItem(`ijira.sprints.collapsed.${board.id}`) ?? '[]') as number[]); } catch { return new Set(); }
  });
  const [dialog, setDialog] = useState<{ kind: 'start' | 'edit' | 'delete' | 'complete'; sprint: Sprint } | null>(null);
  const [extra, setExtra] = useState<Row[]>([]);
  const [cursor, setCursor] = useState<string | null | undefined>(undefined);
  const [loadingMore, setLoadingMore] = useState(false);
  const [renameId, setRenameId] = useState<number | null>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);

  const query = useQuery({ queryKey: planningKey(board.id), queryFn: () => unwrap(api.GET('/api/v1/boards/{id}/planning', { params: { path: { id: board.id } } })), retry: false });
  useEffect(() => { setExtra([]); setCursor(undefined); }, [query.data]);
  const reload = () => queryClient.invalidateQueries({ queryKey: ['board', board.id] });

  const data = query.data;
  const backlogRows = [...(data?.backlog.rows ?? []), ...extra];
  const nextCursor = cursor === undefined ? data?.backlog.nextCursor ?? null : cursor;
  const allRows = useMemo(() => [...(data?.sprints.flatMap((s) => s.rows) ?? []), ...backlogRows], [data, extra]); // eslint-disable-line react-hooks/exhaustive-deps

  if (query.isPending) return <div className={styles.section}><Skeleton height="48px" /><Skeleton height="40px" /><Skeleton height="40px" /></div>;
  if (query.isError || !data) return <div className={styles.section}><MessageBanner type="error" action={<Button size="compact" onClick={() => void query.refetch()}>{t('common.retry')}</Button>}>{t('scrum.loadFailed')}</MessageBanner></div>;

  const setParam = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) { if (v) next.set(k, v); else next.delete(k); }
    setParams(next, { replace: true });
  };
  const filtered = Boolean(q || assignees.length || quick.length || popoverCount);
  const matches = (r: Row) => {
    const needle = q.trim().toLowerCase();
    if (needle && !(r.key.toLowerCase().includes(needle) || r.summary.toLowerCase().includes(needle) || r.labels.some((l) => l.toLowerCase().includes(needle)))) return false;
    if (assignees.length && !assignees.includes(r.assignee ? String(r.assignee.id) : UNASSIGNED)) return false;
    if (quick.length && !quick.every((i) => r.quickFilters.includes(i))) return false;
    if (popover.type.length && !popover.type.includes(r.workType.name)) return false;
    if (popover.label.length && !popover.label.some((l) => r.labels.includes(l))) return false;
    if (popover.epic.length && !(r.epic && popover.epic.includes(r.epic.name))) return false;
    if (popover.priority.length && !(r.priority && popover.priority.includes(r.priority.name))) return false;
    if (popover.fix.length && !popover.fix.some((v) => r.fixVersions.includes(v))) return false;
    return true;
  };
  const clearAll = () => setParam({ q: null, assignees: null, quick: null, type: null, label: null, epic: null, priority: null, fix: null });
  const people = [...new Map(allRows.filter((r) => r.assignee).map((r) => [r.assignee?.id, r.assignee as ApiSchemas['UserSummaryDto']])).values()];
  const toggleAssignee = (id: string) => setParam({ assignees: (assignees.includes(id) ? assignees.filter((x) => x !== id) : [...assignees, id]).join(',') || null });
  const toggleSelect = (key: string) => setSelected((s) => { const n = new Set(s); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const toggleCollapse = (id: number) => setCollapsed((c) => {
    const n = new Set(c);
    if (n.has(id)) n.delete(id); else n.add(id);
    localStorage.setItem(`ijira.sprints.collapsed.${board.id}`, JSON.stringify([...n]));
    return n;
  });

  const canManage = data.canManageSprints;
  const moveTo = async (keys: string[], sprintId: number | null, label: string, placement: 'top' | 'bottom' = 'bottom') => {
    try {
      await unwrap(api.POST('/api/v1/boards/{id}/sprint-items', { params: { path: { id: board.id } }, body: { keys, sprintId, placement } }));
      toast.show({ type: 'success', message: t('scrum.moved', { count: keys.length, target: label }) });
      setSelected(new Set());
      await reload();
    } catch {
      toast.show({ type: 'error', message: t('scrum.moveFailed') });
    }
  };
  const rankRow = (key: string, body: { afterKey?: string; beforeKey?: string }) =>
    unwrap(api.POST('/api/v1/work-items/{key}/rank', { params: { path: { key } }, body })).then(reload).catch(() => toast.show({ type: 'error', message: t('scrum.moveFailed') }));
  const createSprint = async () => {
    try {
      const s = await unwrap(api.POST('/api/v1/boards/{id}/sprints', { params: { path: { id: board.id } }, body: {} }));
      toast.show({ type: 'success', message: t('scrum.sprintCreated', { sprint: s.name }) });
      setRenameId(s.id);
      await reload();
    } catch {
      toast.show({ type: 'error', message: t('scrum.sprintCreateFailed') });
    }
  };
  const loadMore = async () => {
    if (!nextCursor) return;
    setLoadingMore(true);
    try {
      const page = await unwrap(api.GET('/api/v1/boards/{id}/planning/backlog', { params: { path: { id: board.id }, query: { cursor: nextCursor } } }));
      setExtra((e) => [...e, ...page.rows]);
      setCursor(page.nextCursor);
    } finally {
      setLoadingMore(false);
    }
  };

  const targets = [...data.sprints.filter((s) => s.state !== 'closed').map((s) => ({ id: s.id as number | null, label: s.name })), { id: null as number | null, label: t('scrum.backlogOption') }];
  const rowMenu = (row: Row, sectionId: number | null, rows: Row[]): MenuEntry[] => {
    const keys = selected.has(row.key) && selected.size > 1 ? [...selected] : [row.key];
    const i = rows.findIndex((r) => r.key === row.key);
    return [
      ...(canManage ? [{ id: 'move', label: t('scrum.moveToMenu'), items: targets.filter((x) => x.id !== sectionId).map((x) => ({ id: `t${x.id}`, label: x.label, onSelect: () => void moveTo(keys, x.id, x.label) })) }] : []),
      ...(data.canEdit ? [
        { id: 'top', label: t('scrum.moveTop'), disabled: i <= 0, onSelect: () => void rankRow(row.key, { beforeKey: rows[0].key }) },
        { id: 'bottom', label: t('scrum.moveBottom'), disabled: i === rows.length - 1, onSelect: () => void rankRow(row.key, { afterKey: rows[rows.length - 1].key }) },
        { id: 'flag', label: t(row.flagged ? 'scrum.unflag' : 'scrum.flag'), onSelect: () => { unwrap(api.PATCH('/api/v1/work-items/{key}', { params: { path: { key: row.key } }, body: { flagged: !row.flagged } })).then(reload).catch(() => {}); } },
      ] : []),
      { id: 'copy', label: t('scrum.copyLink'), onSelect: () => void navigator.clipboard?.writeText(`${window.location.origin}/browse/${row.key}`) },
    ];
  };

  const open = (key: string) => setParam({ item: key, board: String(board.id) });
  const sectionOf = (key: string): number | null | undefined => {
    for (const sp of data.sprints) if (sp.rows.some((r) => r.key === key)) return sp.id;
    return backlogRows.some((r) => r.key === key) ? null : undefined;
  };
  const rowsOf = (section: number | null): Row[] => (section === null ? backlogRows : data.sprints.find((x) => x.id === section)?.rows ?? []);
  const onDragEnd = (e: DragEndEvent) => {
    setDragKey(null);
    const key = String(e.active.id);
    const over = e.over ? String(e.over.id) : null;
    const from = sectionOf(key);
    if (!over || from === undefined) return;
    const keys = selected.has(key) && selected.size > 1 ? [...selected] : [key];
    if (over.startsWith('row:')) {
      const target = over.slice(4);
      const to = sectionOf(target);
      if (to === undefined || target === key) return;
      if (to === from) {
        const rows = rowsOf(from);
        void rankRow(key, rows.findIndex((r) => r.key === key) < rows.findIndex((r) => r.key === target) ? { afterKey: target } : { beforeKey: target });
      } else if (canManage) {
        const label = targets.find((x) => x.id === to)?.label ?? '';
        void moveTo(keys, to, label).then(() => { if (keys.length === 1) void rankRow(key, { beforeKey: target }); });
      }
    } else if (over.startsWith('sec:') && canManage) {
      const to = over === 'sec:backlog' ? null : Number(over.slice(4));
      if (to === from && keys.length === 1) return;
      void moveTo(keys, to, targets.find((x) => x.id === to)?.label ?? '');
    }
  };
  const dragRow = dragKey ? allRows.find((r) => r.key === dragKey) : undefined;
  const statistic = data.estimationStatistic;
  const active = data.sprints.filter((s) => s.state === 'active');
  const emptyAll = data.sprints.length === 0 && backlogRows.length === 0;

  const renderRows = (rows: Row[], sectionId: number | null) => {
    const shown = rows.filter(matches);
    return shown.map((r) => (
      <DropZone key={r.key} id={`row:${r.key}`} invalid={!data.canEdit}>
        <PlanRow row={r} display={data.display} statistic={statistic} canSelect={canManage} selected={selected.has(r.key)} anySelected={selected.size > 0} timeZone={me?.timeZone} draggable={data.canEdit}
          menu={rowMenu(r, sectionId, rows)} onToggle={() => toggleSelect(r.key)} onOpen={() => open(r.key)} />
      </DropZone>
    ));
  };
  const count = (rows: Row[], total: number) => (filtered ? t('scrum.sectionCountOf', { shown: rows.filter(matches).length, total }) : t('scrum.sectionCount', { count: total }));

  return (
    <>
      <div className={styles.toolbar} role="toolbar" aria-label={t('scrum.search')}>
        <TextField variant="search" hideLabel label={t('scrum.search')} placeholder={t('scrum.search')} className={styles.search} value={q} onValueChange={(v) => setParam({ q: v || null })} />
        <div role="group" aria-label={t('scrum.assignees')} style={{ display: 'flex', gap: 4 }}>
          {people.slice(0, 6).map((p) => (
            <button key={p.id} type="button" aria-pressed={assignees.includes(String(p.id))} aria-label={p.displayName} onClick={() => toggleAssignee(String(p.id))} style={{ background: 'none', border: assignees.includes(String(p.id)) ? '2px solid var(--color-brand-primary)' : '2px solid transparent', borderRadius: '50%', padding: 0, cursor: 'pointer' }}>
              <Avatar user={toAvatarUser(p)} size="small" showTooltip={false} />
            </button>
          ))}
        </div>
        {data.display.quickFilters.length > 0 && (
          <div role="group" aria-label={t('lanes.quickFilters')} style={{ display: 'flex', gap: 4 }}>
            {data.display.quickFilters.map((qf, i) => (
              <Button key={qf.name} size="compact" selected={quick.includes(i)} aria-pressed={quick.includes(i)} title={qf.description ?? undefined} onClick={() => setParam({ quick: (quick.includes(i) ? quick.filter((x) => x !== i) : [...quick, i]).join(',') || null })}>{qf.name}</Button>
            ))}
          </div>
        )}
        <FilterPopover cards={allRows} values={popover} count={popoverCount} onChange={(name, v) => setParam({ [name]: v.join('|') || null })} onClear={() => setParam({ type: null, label: null, epic: null, priority: null, fix: null })} />
        {filtered && <Button variant="subtle" onClick={clearAll}>{t('scrum.clearFilters')}</Button>}
      </div>
      <DragDrop describe={(id) => String(id).replace(/^(row|sec):/, '')} activeId={dragKey} onDragStart={(e) => setDragKey(String(e.active.id))} onDragEnd={onDragEnd} onDragCancel={() => setDragKey(null)}
        renderOverlay={() => (dragRow ? <div className={styles.row}>{dragRow.key} {dragRow.summary}</div> : null)}>
      <div className={styles.section}>
        {data.sprints.map((s) => {
          const isCollapsed = collapsed.has(s.id);
          const sprint = s as Sprint;
          const otherActive = active.find((a) => a.id !== s.id);
          const startBlocked = !data.parallelSprints && Boolean(otherActive);
          const owner = !s.fromOtherBoard;
          const future = s.state === 'future';
          const futures = data.sprints.filter((x) => x.state === 'future');
          const fi = futures.findIndex((x) => x.id === s.id);
          const menu: MenuEntry[] = canManage && owner ? [
            { id: 'edit', label: t('scrum.editSprint'), onSelect: () => setDialog({ kind: 'edit', sprint }) },
            ...(future ? [
              { id: 'top', label: t('scrum.moveTop'), disabled: fi === 0, onSelect: () => { unwrap(api.POST('/api/v1/sprints/{id}/position', { params: { path: { id: s.id } }, body: { placement: 'top' } })).then(reload).catch(() => {}); } },
              { id: 'bottom', label: t('scrum.moveBottom'), disabled: fi === futures.length - 1, onSelect: () => { unwrap(api.POST('/api/v1/sprints/{id}/position', { params: { path: { id: s.id } }, body: { placement: 'bottom' } })).then(reload).catch(() => {}); } },
              { id: 'delete', label: t('scrum.deleteSprint'), destructive: true, onSelect: () => setDialog({ kind: 'delete', sprint }) },
            ] : []),
          ] : [];
          const shown = s.rows.filter(matches);
          return (
            <section key={s.id} aria-label={s.name}>
              <DropZone id={`sec:${s.id}`} invalid={!canManage}>
              <div className={styles.sprintHeader}>
                <button type="button" className={styles.sprintToggle} aria-expanded={!isCollapsed} aria-label={t('scrum.toggle', { name: s.name })} onClick={() => toggleCollapse(s.id)}>
                  {isCollapsed ? <ChevronRight size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
                </button>
                <div className={styles.sprintTitle}>
                  <div className={styles.sprintLine}>
                    {canManage && owner ? (
                      <InlineEdit label={t('scrum.name')} value={s.name} validate={(v) => (v.trim() ? undefined : t('scrum.nameRequired'))} onSave={async (v) => { await unwrap(api.PATCH('/api/v1/sprints/{id}', { params: { path: { id: s.id } }, body: { name: v.trim() } })); await reload(); }} />
                    ) : <strong>{s.name}</strong>}
                    {s.state === 'active' && <Tag>{t('scrum.active')}</Tag>}
                    <span className={styles.meta}>
                      {s.startDate && s.endDate ? `${formatDate(s.startDate)} – ${formatDate(s.endDate)}` : future && canManage && owner
                        ? <>{t('scrum.noDates')} <button type="button" className={styles.linkButton} onClick={() => setDialog({ kind: 'edit', sprint })}>{t('scrum.addDates')}</button></> : t('scrum.noDates')}
                    </span>
                    {s.fromOtherBoard && <Link to={boardUrl(s.ownerBoard.spaceKey, s.ownerBoard.id) + '/backlog'} className={styles.meta}>{t('scrum.fromBoard', { board: s.ownerBoard.name })}</Link>}
                    <span className={styles.meta}>({count(s.rows, s.itemCount)})</span>
                    {renameId === s.id && <span className="sr-only">{t('scrum.sprintCreated', { sprint: s.name })}</span>}
                  </div>
                  {s.goal && <Tooltip content={s.goal}><span className={styles.meta}><Target size={16} aria-hidden="true" /> {s.goal}</span></Tooltip>}
                </div>
                <AvatarGroup users={s.assignees.map(toAvatarUser)} size="small" />
                {(['todo', 'in_progress', 'done'] as const).map((c) => (
                  <span key={c} className={styles.total} aria-label={t('scrum.totalLabel', { category: t(c === 'todo' ? 'scrum.todo' : c === 'in_progress' ? 'scrum.inProgress' : 'scrum.done'), value: totalText(statistic, s.totals[c]) })}>
                    <Lozenge category={LOZENGE[c]}>{totalText(statistic, s.totals[c])}</Lozenge>
                  </span>
                ))}
                {canManage && future && (
                  <Button disabledReason={startBlocked ? t('scrum.startDisabled', { sprint: otherActive?.name ?? '' }) : undefined} onClick={() => setDialog({ kind: 'start', sprint })}>{t('scrum.startSprint')}</Button>
                )}
                {canManage && s.state === 'active' && <Button onClick={() => setDialog({ kind: 'complete', sprint })}>{t('scrum.completeSprint')}</Button>}
                {menu.length > 0 && <DropdownMenu align="end" items={menu} trigger={<Button variant="icon" size="compact" label={t('scrum.sprintMenu', { name: s.name })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />} />}
              </div>
              </DropZone>
              {!isCollapsed && (
                <>
                  {s.rows.length === 0 ? <DropZone id={`sec:${s.id}`} invalid={!canManage}><div className={styles.emptyBox}>{t('scrum.emptySprint')}</div></DropZone>
                    : shown.length === 0 ? <p className={styles.meta}>{t('scrum.noMatch')}</p> : <div className={styles.rowList}>{renderRows(s.rows, s.id)}</div>}
                  {data.canEdit && <PlanCreate boardId={board.id} spaceKey={board.spaceKey} sprintId={s.id} />}
                </>
              )}
            </section>
          );
        })}
        <section aria-label={t('scrum.backlogHeading')}>
          <DropZone id="sec:backlog" invalid={!canManage}>
          <div className={styles.sprintHeader}>
            <strong style={{ flex: 1 }}>{t('scrum.backlogHeading')} <span className={styles.meta}>({count(backlogRows, data.backlog.count)})</span></strong>
            {canManage && <Button onClick={() => void createSprint()}>{t('scrum.createSprint')}</Button>}
          </div>
          </DropZone>
          {backlogRows.length === 0 ? (
            emptyAll ? (
              <EmptyState variant="compact" icon={Inbox} title={t('scrum.emptyBacklogTitle')} description={t('scrum.emptyBacklog')} />
            ) : <EmptyState variant="compact" icon={Inbox} title={t('scrum.emptyBacklogTitle')} description={t('scrum.emptyBacklog')} />
          ) : renderRows(backlogRows, null).length === 0 ? <p className={styles.meta}>{t('scrum.noMatch')}</p> : <div className={styles.rowList}>{renderRows(backlogRows, null)}</div>}
          {nextCursor && <Button loading={loadingMore} onClick={() => void loadMore()}>{t('scrum.loadMore')}</Button>}
          {data.canEdit && <PlanCreate boardId={board.id} spaceKey={board.spaceKey} sprintId={null} />}
          {emptyAll && canManage && <p className={styles.meta}>{t('scrum.createSprintHint')}</p>}
        </section>
      </div>
      </DragDrop>
      {selected.size > 0 && (
        <div className={styles.selectionBar} role="region" aria-label={t('scrum.selected', { count: selected.size })}>
          <span aria-live="polite">{t('scrum.selected', { count: selected.size })}</span>
          <DropdownMenu
            items={targets.map((x) => ({ id: `t${x.id}`, label: x.label, onSelect: () => void moveTo([...selected], x.id, x.label) }))}
            trigger={<Button>{t('scrum.moveTo')}</Button>}
          />
          <Button variant="subtle" onClick={() => setSelected(new Set())}>{t('scrum.clearSelection')}</Button>
        </div>
      )}
      {dialog?.kind === 'start' && <SprintDialog mode="start" board={board} sprint={dialog.sprint} itemCount={dialog.sprint.itemCount} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'edit' && <SprintDialog mode="edit" board={board} sprint={dialog.sprint} itemCount={dialog.sprint.itemCount} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'delete' && <DeleteSprintDialog boardId={board.id} sprint={dialog.sprint} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'complete' && <CompleteSprintDialog board={board} sprint={dialog.sprint} onClose={() => setDialog(null)} />}
    </>
  );
}

/** Inline create at the end of a section: creates, then places the item in the sprint (A-07: at the bottom). */
function PlanCreate({ boardId, spaceKey, sprintId }: { boardId: number; spaceKey: string; sprintId: number | null }) {
  const queryClient = useQueryClient();
  return (
    <div className={styles.pad}>
      <InlineCreate spaceKey={spaceKey} onCreated={(item) => {
        const done = () => void queryClient.invalidateQueries({ queryKey: ['board', boardId] });
        if (sprintId === null) { done(); return; }
        unwrap(api.POST('/api/v1/boards/{id}/sprint-items', { params: { path: { id: boardId } }, body: { keys: [item.key], sprintId, placement: 'bottom' } })).finally(done);
      }} />
    </div>
  );
}

function PlanRow({ display, row, statistic, canSelect, selected, anySelected, timeZone, menu, onToggle, onOpen, draggable }: {
  display?: Planning['display']; draggable?: boolean; row: Row; statistic: Planning['estimationStatistic']; canSelect: boolean; selected: boolean; anySelected: boolean; timeZone?: string; menu: MenuEntry[]; onToggle: () => void; onOpen: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const overdue = row.dueDate && !row.status.isFinal && row.dueDate <= todayDateOnly(new Date(), timeZone);
  const extras = cardExtras(row, display);
  const estimate = estimateText(statistic, { minutes: row.originalEstimateMinutes, points: row.storyPoints, custom: row.custom?.estimate });
  return (
    <>
      <DragHandleItem id={row.key} disabled={!draggable}>
      {({ handleRef, handleProps }) => (
      <div className={cx(styles.row, row.flagged && styles.cardFlagged, selected && styles.rowSelected)} role="group" aria-label={`${row.key} ${row.summary}`}>
        {draggable ? <button type="button" ref={handleRef as never} className={styles.dragHandle} aria-label={t('scrum.dragHandle', { key: row.key })} {...handleProps}><GripVertical size={16} aria-hidden="true" /></button> : <span style={{ width: 16 }} />}
        {row.subtaskCount > 0
          ? <button type="button" className={styles.linkButton} aria-expanded={expanded} aria-label={t('scrum.expand', { key: row.key })} onClick={() => setExpanded((e) => !e)}>{expanded ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronRight size={16} aria-hidden="true" />}</button>
          : <span style={{ width: 16 }} />}
        {canSelect && <Checkbox checked={selected} aria-label={t('scrum.select', { key: row.key })} onCheckedChange={onToggle} style={anySelected || selected ? undefined : undefined} />}
        <WorkTypeTile icon={row.workType.icon as never} color={row.workType.color as never} label={row.workType.name} />
        {row.flagged && <Flag size={16} role="img" aria-label={t('board.flagged')} className={styles.flagIcon} />}
        <span className={cx(styles.meta, row.status.isFinal && styles.struck)}>{row.key}</span>
        <button type="button" className={styles.rowSummaryButton} onClick={onOpen}>{row.summary}</button>
        {row.subtaskCount > 0 && <span className={styles.meta}>{t('scrum.subtasks', { count: row.subtaskCount })}</span>}
        {row.epic && <Tag>{row.epic.name}</Tag>}
        {extras.map((x) => <span key={x.key} className={styles.meta}>{x.text}</span>)}
        <Lozenge category={LOZENGE[row.status.category]}>{row.status.name}</Lozenge>
        {row.dueDate && (overdue
          ? <span className={styles.overdue} aria-label={t('board.overdue', { date: formatDate(row.dueDate, { withYear: true }) })}><TriangleAlert size={16} aria-hidden="true" />{formatDate(row.dueDate)}</span>
          : <span className={styles.meta}>{formatDate(row.dueDate)}</span>)}
        {row.priority && <PriorityGlyph icon={row.priority.icon as never} label={row.priority.name} />}
        {estimate !== null && <span className={styles.badge} aria-label={t('scrum.estimate', { value: estimate })}>{estimate}</span>}
        <Avatar user={row.assignee ? toAvatarUser(row.assignee) : null} size="small" />
        <DropdownMenu align="end" items={menu} trigger={<Button variant="icon" size="compact" label={t('scrum.rowMenu', { key: row.key })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />} />
      </div>
      )}
      </DragHandleItem>
      {expanded && row.subtasks.map((s) => (
        <div key={s.key} className={styles.row} style={{ paddingLeft: 32 }} role="group" aria-label={`${s.key} ${s.summary}`}>
          <WorkTypeTile icon={s.workType.icon as never} color={s.workType.color as never} label={s.workType.name} />
          <span className={cx(styles.meta, s.status.isFinal && styles.struck)}>{s.key}</span>
          <span className={styles.rowSummary}>{s.summary}</span>
          <Lozenge category={LOZENGE[s.status.category]}>{s.status.name}</Lozenge>
          <Avatar user={s.assignee ? toAvatarUser(s.assignee) : null} size="small" />
        </div>
      ))}
    </>
  );
}
