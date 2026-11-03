import { useCallback } from 'react';
import { PriorityGlyph, lookupUsers, toAvatarUser, type UserSummary } from '../spaces/shared';
import { MultiSelect, Select, UserPicker, type AvatarUser, type SelectOption } from '../../components';
import { t } from '../../i18n';
import type { ApiSchemas } from '../../api/client';

/** Assignee and reporter: active members of the space only (U-FLD). */
export function PersonField({ label, spaceKey, value, onChange, allowUnassigned, currentUser, hideLabel, disabled }: {
  label: string; spaceKey: string; value: UserSummary | null; onChange: (user: UserSummary | null) => void;
  allowUnassigned?: boolean; currentUser?: AvatarUser; hideLabel?: boolean; disabled?: boolean;
}) {
  const loadUsers = useCallback((q: string) => lookupUsers(q, spaceKey).then((list) => list.map(toAvatarUser)), [spaceKey]);
  const cache = new Map<string, UserSummary>();
  if (value) cache.set(String(value.id), value);
  return (
    <UserPicker
      label={label} hideLabel={hideLabel} disabled={disabled} value={value ? toAvatarUser(value) : null} loadUsers={loadUsers} allowUnassigned={allowUnassigned} currentUser={currentUser}
      onChange={(u) => onChange(u ? { id: Number(u.id), username: null, displayName: u.name, avatarUrl: u.avatarUrl ?? null, initials: u.initials ?? '', active: true } : null)}
    />
  );
}

export function PrioritySelect({ priorities, value, onChange, label, hideLabel, disabled }: {
  priorities: ApiSchemas['PriorityDto'][]; value: number | null; onChange: (id: number | null) => void; label?: string; hideLabel?: boolean; disabled?: boolean;
}) {
  const options: SelectOption[] = priorities.map((p) => ({ value: String(p.id), label: p.name, leading: <PriorityGlyph icon={p.icon} label="" /> }));
  return (
    <Select
      label={label ?? t('item.priority')} hideLabel={hideLabel} disabled={disabled} options={options}
      value={options.find((o) => o.value === String(value)) ?? null} onChange={(o) => onChange(o ? Number(o.value) : null)}
    />
  );
}

/** Labels: choose from what is typed, creating by typing. */
export function LabelsField({ value, onChange, label, hideLabel, disabled }: { value: string[]; onChange: (labels: string[]) => void; label?: string; hideLabel?: boolean; disabled?: boolean }) {
  const loadOptions = useCallback(async (q: string) => (q.trim() ? [{ value: q.trim(), label: q.trim() }] : []), []);
  return (
    <MultiSelect
      label={label ?? t('item.labels')} hideLabel={hideLabel} disabled={disabled} loadOptions={loadOptions}
      value={value.map((v) => ({ value: v, label: v }))} onChange={(opts) => onChange(opts.map((o) => o.value))}
    />
  );
}

export function RefMultiSelect({ label, items, value, onChange, hideLabel, disabled }: {
  label: string; items: Array<{ id: number; name: string }>; value: Array<{ id: number; name: string }>; onChange: (ids: number[]) => void; hideLabel?: boolean; disabled?: boolean;
}) {
  const options = items.map((i) => ({ value: String(i.id), label: i.name }));
  return (
    <MultiSelect
      label={label} hideLabel={hideLabel} disabled={disabled} options={options}
      value={value.map((v) => ({ value: String(v.id), label: v.name }))} onChange={(opts) => onChange(opts.map((o) => Number(o.value)))}
    />
  );
}
