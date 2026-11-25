import type { DragEndEvent } from '@dnd-kit/core';
import { ArrowDown, ArrowUp, GripVertical, MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import { Button, DragDrop, DragHandleItem, DropdownMenu, DropZone, type MenuEntry } from '../../components';
import { t } from '../../i18n';
import { GadgetCard, gadgetName } from './Gadget';
import { TEMPLATE, columnsOf, type Dashboard, type Gadget, type Layout } from './data';
import styles from './dashboards.module.css';

/** Gadget ids per column, top to bottom, for a layout: gadgets in columns that no longer exist go to the end of the last one. */
export function arrange(gadgets: Gadget[], layout: Layout): number[][] {
  const n = columnsOf(layout);
  const cols: number[][] = Array.from({ length: n }, () => []);
  const sorted = [...gadgets].sort((a, b) => a.column - b.column || a.position - b.position);
  for (const g of sorted) cols[Math.min(g.column, n - 1)].push(g.id);
  return cols;
}

function Column({ id, edit, active, children }: { id: string; edit: boolean; active: boolean; children: React.ReactNode }) {
  return edit ? <DropZone id={id} className={styles.column} active={active}>{children}</DropZone> : <div className={styles.column}>{children}</div>;
}

/** The dashboard's grid (dashboards.md 3.3): view mode, or edit mode with handles, Move buttons and drag and drop (section 9). */
export function DashboardGrid({ dashboard, canEdit, edit, onConfigure, onRemove, onMove, focusGadget, setTitleRef }: {
  dashboard: Dashboard; canEdit: boolean; edit?: { layout: Layout; columns: number[][] }; onConfigure: (g: Gadget) => void; onRemove: (g: Gadget) => void;
  onMove?: (columns: number[][], message: string) => void; focusGadget?: number | null; setTitleRef?: (id: number, el: HTMLElement | null) => void;
}) {
  const layout = edit?.layout ?? dashboard.layout;
  const columns = edit?.columns ?? arrange(dashboard.gadgets, dashboard.layout);
  const byId = new Map(dashboard.gadgets.map((g) => [g.id, g]));
  const [dragId, setDragId] = useState<number | null>(null);
  void focusGadget;

  const find = (id: number) => { for (let c = 0; c < columns.length; c += 1) { const i = columns[c].indexOf(id); if (i >= 0) return { c, i }; } return null; };
  const commit = (next: number[][], id: number) => {
    const at = find2(next, id);
    const g = byId.get(id);
    onMove?.(next, t('dashboards.movedTo', { title: g?.title ?? (g ? gadgetName(g.type) : ''), column: at.c + 1, position: at.i + 1, total: next[at.c].length }));
  };
  const find2 = (cols: number[][], id: number) => { for (let c = 0; c < cols.length; c += 1) { const i = cols[c].indexOf(id); if (i >= 0) return { c, i }; } return { c: 0, i: 0 }; };
  const moveWithin = (id: number, d: number) => {
    const at = find(id); if (!at) return;
    const j = at.i + d; if (j < 0 || j >= columns[at.c].length) return;
    const next = columns.map((c) => [...c]);
    next[at.c].splice(at.i, 1); next[at.c].splice(j, 0, id);
    commit(next, id);
  };
  const toColumn = (id: number, to: number) => {
    const at = find(id); if (!at) return;
    const next = columns.map((c) => [...c]);
    next[at.c].splice(at.i, 1); next[to].push(id);
    commit(next, id);
  };
  const onDragEnd = (e: DragEndEvent) => {
    setDragId(null);
    const id = Number(String(e.active.id).slice(2));
    const over = e.over ? String(e.over.id) : null;
    if (!over) return;
    const next = columns.map((c) => c.filter((x) => x !== id));
    if (over.startsWith('c:')) next[Number(over.slice(2))].push(id);
    else { const target = Number(over.slice(2)); const at = find2(next, target); next[at.c].splice(at.i, 0, id); }
    commit(next, id);
  };
  const describe = (id: string | number) => { const g = byId.get(Number(String(id).slice(2))); return String(id).startsWith('c:') ? t('dashboards.columnN', { n: Number(String(id).slice(2)) + 1 }) : g?.title ?? (g ? gadgetName(g.type) : String(id)); };

  const grid = (
    <div className={styles.grid} style={{ gridTemplateColumns: TEMPLATE[layout] }}>
      {columns.map((col, ci) => (
        <Column key={ci} id={`c:${ci}`} edit={Boolean(edit)} active={dragId !== null}>
          {col.length === 0 && edit && <div className={styles.dropArea}>{t('dashboards.dropHere')}</div>}
          {col.map((id, pos) => {
            const g = byId.get(id);
            if (!g) return null;
            const title = g.title ?? gadgetName(g.type);
            const common = { dashboard, gadget: g, canEdit, onConfigure: () => onConfigure(g), onRemove: () => onRemove(g), titleRef: (el: HTMLElement | null) => setTitleRef?.(g.id, el) };
            if (!edit) return <GadgetCard key={id} {...common} />;
            const others: MenuEntry[] = columns.map((_, k) => k).filter((k) => k !== ci).map((k) => ({ id: `col${k}`, label: t('dashboards.moveToColumn', { n: k + 1 }), onSelect: () => toColumn(id, k) }));
            return (
              <DropZone key={id} id={`g:${id}`}>
                <DragHandleItem id={`g:${id}`}>
                  {({ handleRef, handleProps }) => (
                    <GadgetCard
                      {...common} inert canEdit={false}
                      headerExtra={<button type="button" ref={handleRef as never} className={styles.dragHandle} aria-label={t('dashboards.dragGadget', { title })} {...handleProps}><GripVertical size={16} aria-hidden="true" /></button>}
                      editControls={(
                        <>
                          <Button variant="icon" size="compact" label={t('dashboards.moveUp', { title })} disabled={pos === 0} icon={<ArrowUp size={16} aria-hidden="true" />} onClick={() => moveWithin(id, -1)} />
                          <Button variant="icon" size="compact" label={t('dashboards.moveDown', { title })} disabled={pos === col.length - 1} icon={<ArrowDown size={16} aria-hidden="true" />} onClick={() => moveWithin(id, 1)} />
                          <DropdownMenu align="end" items={[...others, ...(others.length ? [{ id: 'd', type: 'divider' as const }] : []), { id: 'remove', label: t('dashboards.remove'), destructive: true, onSelect: () => onRemove(g) }]} trigger={<Button variant="icon" size="compact" label={t('dashboards.moreActionsFor', { title })} icon={<MoreHorizontal size={16} aria-hidden="true" />} />} />
                        </>
                      )}
                    />
                  )}
                </DragHandleItem>
              </DropZone>
            );
          })}
        </Column>
      ))}
    </div>
  );
  return edit
    ? <DragDrop describe={describe} activeId={dragId} onDragStart={(e) => setDragId(Number(String(e.active.id).slice(2)))} onDragEnd={onDragEnd} onDragCancel={() => setDragId(null)} renderOverlay={(id) => <div className={styles.dragOverlay}>{describe(id)}</div>}>{grid}</DragDrop>
    : grid;
}
