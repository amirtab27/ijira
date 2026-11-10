import { useCallback } from 'react';
import { api, unwrap } from '../../api/client';
import { Select, type SelectOption } from '../../components';
import { t } from '../../i18n';

const KEY_PATTERN = /^[A-Za-z][A-Za-z0-9]*-\d+$/;
const quote = (v: string) => `"${v.replace(/"/g, '\\"')}"`;

/** Async work item search by key, summary or text (POST /work-items/search), for link and parent targets. */
export function ItemPicker({ label, value, onChange, hideLabel, required, error, helper, exclude, clearable, filter }: {
  label: string; value: { key: string; summary?: string } | null; onChange: (item: { key: string; summary: string } | null) => void; hideLabel?: boolean; required?: boolean;
  error?: string; helper?: string; exclude?: string; clearable?: boolean; /** Extra query text, such as `type = Epic`. */ filter?: string;
}) {
  const load = useCallback(async (q: string): Promise<SelectOption[]> => {
    const term = q.trim();
    const base = !term ? '' : KEY_PATTERN.test(term) ? `key = ${term.toUpperCase()}` : `text ~ ${quote(term)}`;
    const query = [base, filter].filter(Boolean).join(' AND ');
    const r = await unwrap(api.POST('/api/v1/work-items/search', { body: { query: `${query}${query ? ' ' : ''}ORDER BY updated DESC`, limit: 10, offset: 0 } }));
    return r.items.filter((i) => i.key !== exclude).map((i) => ({ value: i.key, label: `${i.key} ${i.summary}` }));
  }, [exclude, filter]);
  return (
    <Select
      label={label} hideLabel={hideLabel} required={required} error={error} helper={helper} clearable={clearable} loadOptions={load}
      placeholder={t('item.searchItems')}
      value={value ? { value: value.key, label: value.summary ? `${value.key} ${value.summary}` : value.key } : null}
      onChange={(o) => onChange(o ? { key: o.value, summary: o.label.slice(o.value.length + 1) } : null)}
    />
  );
}
