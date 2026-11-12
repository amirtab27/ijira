import { useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, unwrap, type ApiSchemas } from '../../api/client';
import { DatePicker, DropdownMenu, DurationField, Lozenge } from '../../components';
import { formatDuration } from '../../lib/format';
import { CustomControl, commitsOnBlur, isEmptyValue, validateValue, type CustomFieldType } from '../customFields/values';
import { t } from '../../i18n';
import { LabelsField, PersonField, PrioritySelect, RefMultiSelect } from '../workItem/fields';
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
  if (!editing) return <button ref={button} type="button" className={styles.cellButton} onClick={() => setEditing(true)}><span className="sr-only">{label}: </span>{display || <span className={styles.small}>{t('item.add')}</span>}</button>;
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

type Patch = ApiSchemas['UpdateWorkItemDto'];
const LOZENGE = { todo: 'todo', in_progress: 'inProgress', done: 'done' } as const;

/** Status: the lozenge opens the transitions the person may run. One that needs a comment or fields is left to the work item. */
export function StatusCell({ row, onTransition }: { row: Row; onTransition: (transitionId: number) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const list = useQuery({
    queryKey: ['transitions', row.key], enabled: open, staleTime: 0, retry: false,
    queryFn: () => unwrap(api.GET('/api/v1/work-items/{key}/transitions', { params: { path: { key: row.key } } })),
  });
  const items = (list.data?.items ?? []).map((tr) => {
    const needsMore = tr.requiresComment || tr.missingFields.length > 0;
    return { id: String(tr.transitionId), label: tr.toStatusName, description: needsMore ? t('bulk.needsItem') : undefined, disabled: needsMore, onSelect: () => { void onTransition(tr.transitionId); } };
  });
  return (
    <DropdownMenu
      open={open} onOpenChange={setOpen} loading={list.isPending && open} items={items} emptyLabel={t('bulk.noTransitions')}
      trigger={<button type="button" className={styles.cellButton}><span className="sr-only">{t('searchPage.colStatus')}: </span><Lozenge category={LOZENGE[row.status.category]}>{row.status.name}</Lozenge><ChevronDown size={16} aria-hidden="true" /></button>}
    />
  );
}

export function LabelsCell({ row, onSave }: { row: Row; onSave: (patch: Patch) => Promise<void> }) {
  return (
    <Cell label={t('item.labels')} display={row.labels.join(', ')}>
      {() => <LabelsField label={t('item.labels')} hideLabel value={row.labels} onChange={(labels) => { void onSave({ labels }); }} />}
    </Cell>
  );
}

/** Components or fix versions: the row carries names, the edit sends ids from the space. */
export function RefCell({ row, kind, onSave }: { row: Row; kind: 'components' | 'fixVersions'; onSave: (patch: Patch) => Promise<void> }) {
  const meta = useSpaceMeta(row.spaceKey);
  const known = kind === 'components' ? meta.components : meta.versions;
  const names = row[kind];
  const value = known.filter((k) => names.includes(k.name));
  const label = t(kind === 'components' ? 'item.components' : 'item.fixVersions');
  return (
    <Cell label={label} display={names.join(', ')}>
      {() => <RefMultiSelect label={label} hideLabel items={known} value={value} onChange={(ids) => { void onSave(kind === 'components' ? { componentIds: ids } : { fixVersionIds: ids }); }} />}
    </Cell>
  );
}

export function EstimateCell({ row, onSave }: { row: Row; onSave: (patch: Patch) => Promise<void> }) {
  const current = row.originalEstimateMinutes === null ? '' : formatDuration(row.originalEstimateMinutes);
  const [text, setText] = useState(current);
  return (
    <Cell label={t('item.originalEstimate')} display={current}>
      {(close) => (
        <div onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (text.trim() !== current) void onSave({ originalEstimate: text.trim() }); close(); } }}>
          <DurationField label={t('item.originalEstimate')} hideLabel value={text} onValueChange={setText} />
        </div>
      )}
    </Cell>
  );
}

/** Custom field types that edit in a cell: those without a fixed option list, which the lookup does not carry. */
export const CELL_EDITABLE: CustomFieldType[] = ['text', 'paragraph', 'number', 'date', 'datetime', 'checkbox', 'user', 'url', 'labels'];

export function CustomCell({ row, field, onSave }: { row: Row; field: { id: number; name: string; type: CustomFieldType }; onSave: (patch: Patch) => Promise<void> }) {
  const cell = row.custom?.[String(field.id)];
  const [draft, setDraft] = useState<unknown>(cell?.value ?? null);
  const [error, setError] = useState<string>();
  const onBlurType = commitsOnBlur(field.type);
  const commit = (value: unknown) => {
    const problem = validateValue(field.type, value);
    if (problem) { setError(problem); return false; }
    if (JSON.stringify(value ?? null) !== JSON.stringify(cell?.value ?? null)) void onSave({ customFields: { [field.id]: isEmptyValue(field.type, value) && field.type !== 'checkbox' ? null : value } });
    return true;
  };
  return (
    <Cell label={field.name} display={cell?.display ?? ''}>
      {(close) => (
        <div onKeyDown={(e) => { if (e.key === 'Enter' && onBlurType && field.type !== 'paragraph') { e.preventDefault(); if (commit(draft)) close(); } }}>
          <CustomControl
            field={{ fieldId: field.id, name: field.name, type: field.type, description: null, options: [] }} hideLabel value={draft} error={error} spaceKey={row.spaceKey} userName={cell?.display}
            onChange={(v) => { setDraft(v); setError(undefined); if (!onBlurType) { commit(v); if (['date', 'user'].includes(field.type)) close(); } }}
            onBlur={onBlurType ? () => { commit(draft); } : undefined}
          />
        </div>
      )}
    </Cell>
  );
}
