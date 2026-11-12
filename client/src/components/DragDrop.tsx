import {
  DndContext, DragOverlay, KeyboardCode, KeyboardSensor, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors,
  type DndContextProps, type KeyboardCoordinateGetter, type UniqueIdentifier,
} from '@dnd-kit/core';
import { useMemo, type ReactNode } from 'react';
import { t } from '../i18n';
import { cx } from '../lib/cx';
import styles from './DragDrop.module.css';

const LONG_PRESS_MS = 250;

export interface DragDropProps extends Omit<DndContextProps, 'accessibility' | 'sensors'> {
  /** Readable names for live-region announcements, by draggable or droppable id. */
  describe: (id: UniqueIdentifier) => string;
  /** Rendered under the pointer while dragging, by active id. */
  renderOverlay?: (activeId: UniqueIdentifier) => ReactNode;
  activeId?: UniqueIdentifier | null;
  /** Coordinates for arrow keys. Screens supply one to move between columns. */
  keyboardCoordinateGetter?: KeyboardCoordinateGetter;
  children: ReactNode;
}

/**
 * Shared drag and drop (components.md). Space lifts, arrows move, Space drops, Esc cancels;
 * each step is announced. Enter is left free, as it opens a focused card. Touch: long press.
 */
/**
 * Arrow keys jump to the nearest drop target in that direction (the next column, the next row)
 * rather than nudging by pixels, so a keyboard user can move an item between lists.
 */
export const directionalCoordinates: KeyboardCoordinateGetter = (event, { context: { active, droppableRects, droppableContainers, collisionRect } }) => {
  const dir = ({ ArrowRight: 'right', ArrowLeft: 'left', ArrowDown: 'down', ArrowUp: 'up' } as Record<string, string>)[event.code];
  if (!dir || !active || !collisionRect) return undefined;
  event.preventDefault();
  const cx = collisionRect.left + collisionRect.width / 2;
  const cy = collisionRect.top + collisionRect.height / 2;
  let best: { left: number; top: number; width: number; height: number } | undefined;
  let bestScore = Infinity;
  for (const container of droppableContainers.getEnabled()) {
    if (container.id === active.id) continue;
    const r = droppableRects.get(container.id);
    if (!r) continue;
    const dx = r.left + r.width / 2 - cx;
    const dy = r.top + r.height / 2 - cy;
    const ahead = dir === 'right' ? dx > 8 : dir === 'left' ? dx < -8 : dir === 'down' ? dy > 8 : dy < -8;
    if (!ahead) continue;
    const score = dir === 'left' || dir === 'right' ? Math.abs(dx) + 2 * Math.abs(dy) : Math.abs(dy) + 2 * Math.abs(dx);
    if (score < bestScore) { best = r; bestScore = score; }
  }
  if (!best) return undefined;
  return { x: best.left + (best.width - collisionRect.width) / 2, y: best.top + Math.min(24, (best.height - collisionRect.height) / 2) };
};

export function DragDrop({ describe, renderOverlay, activeId, keyboardCoordinateGetter, children, ...rest }: DragDropProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: LONG_PRESS_MS, tolerance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: keyboardCoordinateGetter ?? directionalCoordinates,
      keyboardCodes: {
        start: [KeyboardCode.Space],
        cancel: [KeyboardCode.Esc],
        end: [KeyboardCode.Space, KeyboardCode.Enter],
      },
    }),
  );
  const accessibility = useMemo<DndContextProps['accessibility']>(() => ({
    screenReaderInstructions: { draggable: t('drag.instructions') },
    announcements: {
      onDragStart: ({ active }) => t('drag.lifted', { item: describe(active.id) }),
      onDragOver: ({ active, over }) =>
        over
          ? t('drag.over', { item: describe(active.id), target: describe(over.id) })
          : t('drag.away', { item: describe(active.id) }),
      onDragEnd: ({ active, over }) =>
        over
          ? t('drag.dropped', { item: describe(active.id), target: describe(over.id) })
          : t('drag.droppedNowhere', { item: describe(active.id) }),
      onDragCancel: ({ active }) => t('drag.cancelled', { item: describe(active.id) }),
    },
  }), [describe]);
  return (
    <DndContext sensors={sensors} accessibility={accessibility} {...rest}>
      {children}
      <DragOverlay dropAnimation={null}>
        {activeId != null && renderOverlay ? <div className={styles.overlay}>{renderOverlay(activeId)}</div> : null}
      </DragOverlay>
    </DndContext>
  );
}

export interface DraggableItemProps {
  id: UniqueIdentifier;
  disabled?: boolean;
  children: ReactNode;
  className?: string;
}

/** The whole item is the handle; no grip icon at rest. A placeholder holds its place. */
export function DraggableItem({ id, disabled, children, className }: DraggableItemProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id, disabled });
  return (
    <div
      ref={setNodeRef}
      className={cx(styles.item, isDragging && styles.placeholder, className)}
      {...attributes}
      {...listeners}
    >
      {children}
    </div>
  );
}

export interface DropZoneProps {
  id: UniqueIdentifier;
  /** Disallowed target: greyed and not droppable (WF-09). */
  invalid?: boolean;
  /** A valid target while something is being dragged. */
  active?: boolean;
  children?: ReactNode;
  className?: string;
}

export function DropZone({ id, invalid, active, children, className }: DropZoneProps) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled: invalid });
  return (
    <div
      ref={setNodeRef}
      data-over={isOver || undefined}
      className={cx(styles.zone, active && !invalid && styles.valid, isOver && !invalid && styles.over, invalid && styles.invalid, className)}
    >
      {children}
    </div>
  );
}

export interface DragHandleItemProps {
  id: UniqueIdentifier;
  disabled?: boolean;
  className?: string;
  /** Spread `handleProps` and `handleRef` on a single button: only it lifts the item, so the item can hold other controls. */
  children: (handle: { handleRef: (el: HTMLElement | null) => void; handleProps: Record<string, unknown> }) => ReactNode;
}

/** A draggable whose handle is a dedicated button, for rows with their own checkbox, links and menu. */
export function DragHandleItem({ id, disabled, className, children }: DragHandleItemProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({ id, disabled });
  return (
    <div ref={setNodeRef} className={cx(isDragging && styles.placeholder, className)}>
      {children({ handleRef: setActivatorNodeRef, handleProps: { ...attributes, ...listeners } })}
    </div>
  );
}
