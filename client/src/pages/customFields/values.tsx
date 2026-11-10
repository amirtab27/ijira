import { ExternalLink } from 'lucide-react';
import { useCallback, useState, type ReactNode } from 'react';
import { type ApiSchemas } from '../../api/client';
import { Checkbox, DatePicker, DateTimePicker, MultiSelect, Select, TextArea, TextField, UserPicker, type SelectOption } from '../../components';
import { t } from '../../i18n';
import { formatDate } from '../../lib/format';
import { lookupUsers, toAvatarUser } from '../spaces/shared';

export type CustomFieldType = ApiSchemas['CustomFieldType'];
export type CustomValue = unknown;

export const FIELD_TYPES: CustomFieldType[] = ['text', 'paragraph', 'number', 'date', 'datetime', 'select', 'multiselect', 'checkbox', 'user', 'url', 'labels'];
export const typeLabel = (type: CustomFieldType) => t(`customFields.type_${type}` as 'customFields.type_text');
export const isSelectType = (type: CustomFieldType) => type === 'select' || type === 'multiselect';

/** The slice of a field the controls need; item, type-field and definition DTOs all fit. */
export interface FieldShape {
  fieldId: number;
  name: string;
  type: CustomFieldType;
  description: string | null;
  options: ApiSchemas['OptionDto'][];
}

export function isEmptyValue(type: CustomFieldType, value: CustomValue): boolean {
  if (value === null || value === undefined) return true;
  if (type === 'checkbox') return false;
  if (Array.isArray(value)) return value.length === 0;
  return value === '';
}

export const URL_PATTERN = /^https?:\/\/\S+$/i;
export function validateValue(type: CustomFieldType, value: CustomValue): string | undefined {
  if (type === 'url' && typeof value === 'string' && value && !URL_PATTERN.test(value)) return t('customFields.urlInvalid');
  if (type === 'text' && typeof value === 'string' && value.length > 255) return t('customFields.textLength');
  return undefined;
}

/** The read view of a value: text by type, with a link for URLs. */
export function ValueDisplay({ type, value, display }: { type: CustomFieldType; value: CustomValue; display: string | null }): ReactNode {
  if (type === 'url' && typeof value === 'string' && URL_PATTERN.test(value)) {
    return <a href={value} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>{value}<ExternalLink size={16} aria-hidden="true" /></a>;
  }
  if (type === 'paragraph') return <span style={{ whiteSpace: 'pre-wrap' }}>{display ?? String(value ?? '')}</span>;
  if (display !== null && display !== undefined) return display;
  if (type === 'checkbox') return value ? t('customFields.yes') : t('customFields.no');
  if (type === 'date' && typeof value === 'string') return formatDate(value, { withYear: true });
  if (Array.isArray(value)) return value.join(', ');
  return value === null || value === undefined ? '' : String(value);
}

const activeOptions = (options: ApiSchemas['OptionDto'][], keep: number[]): SelectOption[] =>
  options.filter((o) => !o.disabled || keep.includes(o.id)).map((o) => ({ value: String(o.id), label: o.disabled ? t('customFields.optionDisabledName', { name: o.name }) : o.name, disabled: o.disabled && !keep.includes(o.id) }));

/**
 * The edit control for a value, by type (custom-fields.md section 1). `onChange` is called with the
 * value in the API's shape, or null when it is cleared. Text types report on every change.
 */
export function CustomControl({ field, value, onChange, hideLabel, error, required, userName, spaceKey, label, onBlur }: {
  field: FieldShape; value: CustomValue; onChange: (value: CustomValue) => void; hideLabel?: boolean; error?: string; required?: boolean;
  /** Display text for a current user value, since only the id is stored. */
  userName?: string | null; spaceKey?: string; label?: string; onBlur?: () => void;
}) {
  const common = { label: label ?? field.name, hideLabel, helper: field.description ?? undefined, error, required };
  const [numberDraft, setNumberDraft] = useState<string | null>(null);
  const loadUsers = useCallback((q: string) => lookupUsers(q, spaceKey).then((list) => list.map(toAvatarUser)), [spaceKey]);
  const loadLabels = useCallback(async (q: string) => (q.trim() ? [{ value: q.trim(), label: q.trim() }] : []), []);
  switch (field.type) {
    case 'text':
      return <TextField {...common} maxLength={255} value={typeof value === 'string' ? value : ''} onValueChange={(v) => onChange(v === '' ? null : v)} onBlur={onBlur} />;
    case 'url':
      return <TextField {...common} type="url" inputMode="url" value={typeof value === 'string' ? value : ''} onValueChange={(v) => onChange(v === '' ? null : v)} onBlur={onBlur} />;
    case 'paragraph':
      return <TextArea {...common} rows={4} maxLength={32000} value={typeof value === 'string' ? value : ''} onValueChange={(v) => onChange(v === '' ? null : v)} onBlur={onBlur} />;
    case 'number':
      return (
        <TextField
          {...common} inputMode="decimal" value={numberDraft ?? (typeof value === 'number' ? String(value) : '')}
          onValueChange={(v) => {
            setNumberDraft(v);
            const n = Number(v.replace(',', '.'));
            onChange(v.trim() === '' || Number.isNaN(n) ? null : n);
          }}
          onBlur={() => { setNumberDraft(null); onBlur?.(); }}
        />
      );
    case 'date':
      return <DatePicker {...common} value={typeof value === 'string' ? value : null} onChange={(v) => onChange(v)} />;
    case 'datetime':
      return <DateTimePicker {...common} value={typeof value === 'string' ? value : null} onChange={(v) => onChange(v)} />;
    case 'checkbox':
      return <Checkbox label={label ?? field.name} checked={value === true} onCheckedChange={(v) => onChange(v === true)} />;
    case 'select': {
      const current = typeof value === 'number' ? value : null;
      const options = activeOptions(field.options, current === null ? [] : [current]);
      return <Select {...common} clearable={!required} options={options} value={options.find((o) => o.value === String(current)) ?? null} onChange={(o) => onChange(o ? Number(o.value) : null)} />;
    }
    case 'multiselect': {
      const ids = Array.isArray(value) ? (value as number[]) : [];
      const options = activeOptions(field.options, ids);
      return <MultiSelect {...common} options={options} value={options.filter((o) => ids.includes(Number(o.value)))} onChange={(opts) => onChange(opts.length ? opts.map((o) => Number(o.value)) : null)} />;
    }
    case 'user': {
      const id = typeof value === 'number' ? value : null;
      const current = id === null ? null : toAvatarUser({ id, username: null, displayName: userName ?? String(id), avatarUrl: null, initials: (userName ?? '?').slice(0, 2).toUpperCase(), active: true });
      return <UserPicker {...common} value={current} loadUsers={loadUsers} allowUnassigned={!required} onChange={(u) => onChange(u ? Number(u.id) : null)} />;
    }
    case 'labels': {
      const list = Array.isArray(value) ? (value as string[]) : [];
      return <MultiSelect {...common} loadOptions={loadLabels} value={list.map((v) => ({ value: v, label: v }))} onChange={(opts) => onChange(opts.length ? opts.map((o) => o.value) : null)} />;
    }
    default:
      return null;
  }
}

/** Types whose editor reports on every keystroke and so saves when focus leaves, not on change. */
export const commitsOnBlur = (type: CustomFieldType) => type === 'text' || type === 'url' || type === 'paragraph' || type === 'number';
