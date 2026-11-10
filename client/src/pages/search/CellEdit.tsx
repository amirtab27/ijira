import { useEffect, useRef, useState, type ReactNode } from 'react';
import { type ApiSchemas } from '../../api/client';
import { DatePicker } from '../../components';
import { t } from '../../i18n';
import { PersonField, PrioritySelect } from '../workItem/fields';
import { useSpaceMeta } from '../workItem/data';
import styles from './search.module.css';

type Row = ApiSchemas['SearchRowDto'];

/** A results cell that edits in place (search.md 1.3): the value is a button; the editor closes on change, Esc or blur. */
function Cell({ label, display, children }: { label: string; display: ReactNode; children: (close: () => void) => ReactNode }) {
  const [editing, setEditing] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const restore = useRef(false);
  useEffect(() => {
    if (editing) box.current?.querySelector<HTMLElement>('input, button, [role="combobox"]')?.focus();
    else if (restore.current) { restore.current = false; button.current?.focus(); }
  }, [editing]);
  const close = () => { restore.current = true; setEditing(false); };
  if (!editing) return <button ref={button} type="button" className={styles.cellButton} aria-label={`${label}: ${typeof display === 'string' ? display || t('item.add') : ''}`.replace(/: $/, '')} onClick={() => setEditing(true)}>{display || <span className={styles.small}>{t('item.add')}</span>}</button>;
  return (
    <div ref={box} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null) && !(e.relatedTarget as HTMLElement | null)?.closest('[role="listbox"], [data-radix-popper-content-wrapper]')) setEditing(false); }}>
      {children(close)}
    </div>
  );
}

export function PriorityCell({ row, onSave }: { row: Row; onSave: (patch: ApiSchemas['UpdateWorkItemDto']) => Promise<void> }) {
  const meta = useSpaceMeta(row.spaceKey);
  return (
    <Cell label={t('item.priority')} display={row.priority?.name ?? ''}>
      {(close) => <PrioritySelect label={t('item.priority')} hideLabel priorities={meta.priorities} value={row.priority?.id ?? null} onChange={(id) => { void onSave({ priorityId: id }); close(); }} />}
    </Cell>
  );
}

export function DueCell({ row, text, onSave }: { row: Row; text: ReactNode; onSave: (patch: ApiSchemas['UpdateWorkItemDto']) => Promise<void> }) {
  return (
    <Cell label={t('item.dueDate')} display={row.dueDate ? <>{text}</> : ''}>
      {(close) => <DatePicker label={t('item.dueDate')} hideLabel value={row.dueDate} onChange={(v) => { void onSave({ dueDate: v }); close(); }} />}
    </Cell>
  );
}

export function AssigneeCell({ row, onSave }: { row: Row; onSave: (patch: ApiSchemas['UpdateWorkItemDto']) => Promise<void> }) {
  return (
    <Cell label={t('item.assignee')} display={row.assignee?.displayName ?? ''}>
      {(close) => <PersonField label={t('item.assignee')} hideLabel spaceKey={row.spaceKey} allowUnassigned value={row.assignee} onChange={(u) => { void onSave({ assigneeId: u?.id ?? null }); close(); }} />}
    </Cell>
  );
}
