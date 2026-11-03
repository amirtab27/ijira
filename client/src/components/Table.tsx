import { ArrowDown, ArrowUp, Inbox } from 'lucide-react';
import { useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { t } from '../i18n';
import { cx } from '../lib/cx';
import { Button } from './Button';
import { Checkbox } from './Checkable';
import { EmptyState } from './EmptyState';
import { MessageBanner } from './MessageBanner';
import { Skeleton } from './Spinner';
import styles from './Table.module.css';

export interface TableColumn<Row> {
  id: string;
  header: string;
  render: (row: Row) => ReactNode;
  sortable?: boolean;
  /** Any CSS width. */
  width?: string;
  /** Applied to the header and every cell, such as to hide the column on narrow screens. */
  className?: string;
}

export interface TableSort {
  columnId: string;
  direction: 'ascending' | 'descending';
}

export interface TableProps<Row> {
  'aria-label': string;
  columns: TableColumn<Row>[];
  rows: Row[];
  getRowId: (row: Row) => string;
  /** Name of a row, for its selection checkbox. */
  getRowLabel?: (row: Row) => string;
  sort?: TableSort | null;
  onSortChange?: (sort: TableSort) => void;
  /** Passing this adds the checkbox column. Shift-click selects a range; Ctrl/Cmd-click toggles a row. */
  selectedIds?: ReadonlySet<string>;
  onSelectionChange?: (ids: Set<string>) => void;
  /** Enter or double-click opens a row; with `openOnClick`, a single click does too. */
  onRowOpen?: (row: Row) => void;
  openOnClick?: boolean;
  loading?: boolean;
  skeletonRows?: number;
  /** Load failed; shows the message and Retry. */
  error?: boolean;
  /** Names the list in the load-error banner: "Couldn't load users." */
  errorMessage?: string;
  onRetry?: () => void;
  /** Shown when there are no rows. */
  empty?: ReactNode;
}

const IGNORE_ROW_KEYS = 'input, textarea, select, [contenteditable="true"], [role="combobox"]';

/** Rows 40 px, sticky header. J and K move between rows (N-KEYS), never inside a text input. */
export function Table<Row>({
  'aria-label': ariaLabel, columns, rows, getRowId, getRowLabel, sort, onSortChange, selectedIds, onSelectionChange,
  onRowOpen, openOnClick, loading, skeletonRows = 5, error, onRetry, empty, errorMessage,
}: TableProps<Row>) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const anchor = useRef<string | null>(null);
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  const selectable = Boolean(selectedIds && onSelectionChange);
  const colCount = columns.length + (selectable ? 1 : 0);
  const ids = rows.map(getRowId);
  const rovingId = activeId && ids.includes(activeId) ? activeId : ids[0];

  const selectedCount = selectable ? ids.filter((id) => selectedIds?.has(id)).length : 0;
  const allSelected = rows.length > 0 && selectedCount === rows.length;

  const toggle = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    anchor.current = id;
    onSelectionChange?.(next);
  };
  const selectRange = (id: string) => {
    const from = ids.indexOf(anchor.current ?? id);
    const to = ids.indexOf(id);
    const next = new Set(selectedIds);
    ids.slice(Math.min(from, to), Math.max(from, to) + 1).forEach((x) => next.add(x));
    onSelectionChange?.(next);
  };
  const focusRow = (id: string) => {
    setActiveId(id);
    bodyRef.current?.querySelector<HTMLElement>(`tr[data-row-id="${CSS.escape(id)}"]`)?.focus();
  };

  const onBodyKeyDown = (e: KeyboardEvent<HTMLTableSectionElement>) => {
    if ((e.target as HTMLElement).closest(IGNORE_ROW_KEYS) || e.ctrlKey || e.metaKey || e.altKey) return;
    const current = ids.indexOf(rovingId ?? '');
    const key = e.key.toLowerCase();
    if (key === 'j' || key === 'k') {
      e.preventDefault();
      const next = ids[Math.min(ids.length - 1, Math.max(0, current + (key === 'j' ? 1 : -1)))];
      if (next) focusRow(next);
    } else if (e.key === 'Enter' && onRowOpen && (e.target as HTMLElement).tagName === 'TR') {
      onRowOpen(rows[current]);
    }
  };
  const onRowClick = (e: MouseEvent, id: string, row: Row) => {
    setActiveId(id);
    if (openOnClick && onRowOpen && !selectable && !(e.target as HTMLElement).closest('a, button, input')) {
      onRowOpen(row);
      return;
    }
    if (!selectable) return;
    if (e.shiftKey) {
      e.preventDefault();
      selectRange(id);
    } else if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      toggle(id);
    }
  };

  let body: ReactNode;
  if (loading) {
    body = Array.from({ length: skeletonRows }, (_, i) => (
      <tr key={i} className={styles.row}>
        {Array.from({ length: colCount }, (__, c) => <td key={c} className={styles.cell}><Skeleton /></td>)}
      </tr>
    ));
  } else if (error) {
    body = (
      <tr><td colSpan={colCount} className={styles.cell}>
        <MessageBanner type="error" action={onRetry && <Button size="compact" onClick={onRetry}>{t('common.retry')}</Button>}>
          {errorMessage ?? t('table.failed')}
        </MessageBanner>
      </td></tr>
    );
  } else if (rows.length === 0) {
    body = (
      <tr><td colSpan={colCount} className={styles.cell}>
        {empty ?? <EmptyState variant="compact" icon={Inbox} title={t('table.empty')} />}
      </td></tr>
    );
  } else {
    body = rows.map((row) => {
      const id = getRowId(row);
      const selected = selectedIds?.has(id);
      const label = getRowLabel?.(row) ?? id;
      return (
        <tr
          key={id}
          data-row-id={id}
          tabIndex={id === rovingId ? 0 : -1}
          aria-selected={selectable ? Boolean(selected) : undefined}
          className={cx(styles.row, styles.dataRow, selected && styles.selected)}
          onClick={(e) => onRowClick(e, id, row)}
          onDoubleClick={onRowOpen && (() => onRowOpen(row))}
        >
          {selectable && (
            <td className={styles.cell}>
              <Checkbox
                aria-label={t('table.selectRow', { label })}
                checked={Boolean(selected)}
                onCheckedChange={() => toggle(id)}
                onClick={(e) => {
                  if (e.shiftKey) {
                    e.preventDefault();
                  }
                }}
              />
            </td>
          )}
          {columns.map((col) => <td key={col.id} className={cx(styles.cell, col.className)}>{col.render(row)}</td>)}
        </tr>
      );
    });
  }

  return (
    <div className={styles.wrap}>
      <table className={cx(styles.table, openOnClick && styles.clickable)} aria-label={ariaLabel} aria-busy={loading || undefined}>
        <thead>
          <tr>
            {selectable && (
              <th scope="col" className={cx(styles.head, styles.checkHead)}>
                <Checkbox
                  aria-label={t('table.selectAll')}
                  checked={allSelected ? true : selectedCount > 0 ? 'indeterminate' : false}
                  onCheckedChange={() => onSelectionChange?.(allSelected ? new Set() : new Set(ids))}
                />
              </th>
            )}
            {columns.map((col) => {
              const sorted = sort?.columnId === col.id ? sort.direction : undefined;
              return (
                <th key={col.id} scope="col" className={cx(styles.head, col.className)} style={{ width: col.width }} aria-sort={col.sortable ? sorted ?? 'none' : undefined}>
                  {col.sortable ? (
                    <button
                      type="button"
                      className={styles.sort}
                      onClick={() => onSortChange?.({ columnId: col.id, direction: sorted === 'ascending' ? 'descending' : 'ascending' })}
                    >
                      {col.header}
                      {sorted === 'ascending' && <ArrowUp size={12} aria-hidden="true" />}
                      {sorted === 'descending' && <ArrowDown size={12} aria-hidden="true" />}
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody ref={bodyRef} onKeyDown={onBodyKeyDown}>{body}</tbody>
      </table>
    </div>
  );
}
