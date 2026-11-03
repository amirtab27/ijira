import { ListFilter } from 'lucide-react';
import { Button, MultiSelect, Popover, Tag } from '../../components';
import { t } from '../../i18n';
import type { Card } from './data';
import styles from './board.module.css';

type Values = Record<'type' | 'label' | 'epic' | 'priority' | 'fix', string[]>;

/** The Kanban toolbar's Filter popover (kanban-board.md section 2): AND across fields, OR within one. */
export function FilterPopover({ cards, values, count, onChange, onClear }: { cards: Card[]; values: Values; count: number; onChange: (name: keyof Values, v: string[]) => void; onClear: () => void }) {
  const uniq = (list: Array<string | null | undefined>) => [...new Set(list.filter((x): x is string => Boolean(x)))].sort((a, b) => a.localeCompare(b)).map((v) => ({ value: v, label: v }));
  const fields: Array<{ name: keyof Values; label: string; options: Array<{ value: string; label: string }> }> = [
    { name: 'type', label: t('lanes.type'), options: uniq(cards.map((c) => c.workType.name)) },
    { name: 'label', label: t('lanes.label'), options: uniq(cards.flatMap((c) => c.labels)) },
    { name: 'epic', label: t('lanes.epicFilter'), options: uniq(cards.map((c) => c.epic?.name)) },
    { name: 'priority', label: t('lanes.priority'), options: uniq(cards.map((c) => c.priority?.name)) },
    { name: 'fix', label: t('lanes.fixVersion'), options: uniq(cards.flatMap((c) => c.fixVersions)) },
  ];
  return (
    <Popover
      aria-label={t('lanes.filterTitle')}
      trigger={<Button icon={<ListFilter size={16} aria-hidden="true" />}>{t('lanes.filter')}{count > 0 && <> <Tag>{String(count)}</Tag></>}</Button>}
    >
      <div className={styles.form} style={{ minWidth: 280 }}>
        {fields.map((f) => (
          <MultiSelect key={f.name} label={f.label} options={f.options} value={values[f.name].map((v) => ({ value: v, label: v }))} onChange={(opts) => onChange(f.name, opts.map((o) => o.value))} />
        ))}
        {count > 0 && <Button variant="subtle" onClick={onClear}>{t('lanes.filterClear')}</Button>}
      </div>
    </Popover>
  );
}
