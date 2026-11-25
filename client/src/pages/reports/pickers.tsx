import { useMemo } from 'react';
import { DatePicker, Select, type SelectOption } from '../../components';
import { t } from '../../i18n';
import { formatDateRange } from '../../lib/format';
import type { ApiSchemas } from '../../api/client';
import { useParam } from './common';
import styles from './reports.module.css';

type Sprint = ApiSchemas['SprintDto'];

/** Sprint select (scrum-reports.md 1): active sprints first, then completed. Default the first. */
export function useSprintChoice(sprints: Sprint[] | undefined) {
  const [param, setParam] = useParam('sprint');
  const chosen = sprints?.find((s) => String(s.id) === param) ?? sprints?.[0];
  return { chosen, setSprint: (id: number) => setParam(String(id)) };
}
export function SprintSelect({ sprints, value, onChange }: { sprints: Sprint[]; value: number | undefined; onChange: (id: number) => void }) {
  const options: SelectOption[] = sprints.map((s) => ({
    value: String(s.id),
    label: `${s.name}${s.startDate && s.endDate ? ` · ${formatDateRange(s.startDate, s.endDate)}` : ''} · ${t(s.state === 'active' ? 'reports.tagActive' : 'reports.tagCompleted')}`,
  }));
  return <Select className={styles.optionW380} label={t('reports.sprint')} options={options} value={options.find((o) => o.value === String(value)) ?? null} onChange={(o) => { if (o) onChange(Number(o.value)); }} />;
}

export const PERIODS = [7, 14, 30, 90, 365] as const;
/** The shared period select: "Last N days" or a custom range of at most 365 days (general-reports.md). Settings live in the URL. */
export function usePeriod(defaultDays: number, allowed: readonly number[] = PERIODS) {
  const [range, setRange] = useParam('range');
  const [from, setFrom] = useParam('from');
  const [to, setTo] = useParam('to');
  const custom = range === 'custom' || Boolean(from && to);
  const days = allowed.includes(Number(range)) ? Number(range) : defaultDays;
  const tooLong = custom && from && to ? (Date.parse(to) - Date.parse(from)) / 86400000 > 366 : false;
  const query = useMemo(() => (custom && from && to && !tooLong ? { from, to } : { days }), [custom, from, to, days, tooLong]);
  const label = custom && from && to ? formatDateRange(from, to) : t('reports.lastDays', { count: days });
  const control = (
    <>
      <Select
        className={styles.optionW180} label={t('reports.period')}
        options={[...allowed.map((d) => ({ value: String(d), label: t('reports.lastDays', { count: d }) })), { value: 'custom', label: t('reports.customRange') }]}
        value={custom ? { value: 'custom', label: t('reports.customRange') } : { value: String(days), label: t('reports.lastDays', { count: days }) }}
        onChange={(o) => { if (!o) return; if (o.value === 'custom') { setRange('custom'); } else { setFrom(null); setTo(null); setRange(o.value); } }}
      />
      {custom && <DatePicker label={t('reports.from')} value={from} onChange={setFrom} />}
      {custom && <DatePicker label={t('reports.to')} value={to} onChange={setTo} error={tooLong ? t('reports.rangeTooLong') : undefined} />}
    </>
  );
  return { query, label, control, ready: !custom || Boolean(from && to && !tooLong) };
}
