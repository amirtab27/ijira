import { ArrowDown, ArrowUp, Columns3 } from 'lucide-react';
import { useState } from 'react';
import { Button, Checkbox, Popover, TextField } from '../../components';
import { t } from '../../i18n';
import styles from './search.module.css';

export interface ColumnChoice { id: string; label: string }

/** Choose and order result columns (search.md 1.4). The choice persists per user in this browser. */
export function ColumnsPopover({ all, selected, onChange, defaults }: { all: ColumnChoice[]; selected: string[]; onChange: (ids: string[]) => void; defaults: string[] }) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const [warning, setWarning] = useState(false);
  const label = (id: string) => all.find((c) => c.id === id)?.label ?? id;
  const toggle = (id: string, on: boolean) => {
    if (!on && selected.length === 1) { setWarning(true); return; }
    setWarning(false);
    onChange(on ? [...selected, id] : selected.filter((x) => x !== id));
  };
  const move = (i: number, d: number) => { const n = [...selected]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x); onChange(n); };
  return (
    <Popover open={open} onOpenChange={setOpen} aria-label={t('searchPage.columnsTitle')} trigger={<Button icon={<Columns3 size={16} aria-hidden="true" />}>{t('searchPage.columns')}</Button>}>
      <div className={styles.form} style={{ width: 320 }}>
        <TextField variant="search" hideLabel label={t('searchPage.columnsSearch')} placeholder={t('searchPage.columnsSearch')} value={filter} onValueChange={setFilter} />
        <div role="group" aria-label={t('searchPage.columnsTitle')}>
          {all.filter((c) => c.label.toLowerCase().includes(filter.toLowerCase())).map((c) => (
            <Checkbox key={c.id} label={c.label} checked={selected.includes(c.id)} onCheckedChange={(v) => toggle(c.id, v === true)} />
          ))}
        </div>
        {warning && <p role="alert" className={styles.small}>{t('searchPage.keepOne')}</p>}
        <div className={styles.groupLabel}>{t('searchPage.columnsSelected')}</div>
        <ol style={{ margin: 0, padding: 0, listStyle: 'none' }}>
          {selected.map((id, i) => (
            <li key={id} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <span style={{ flex: 1 }}>{label(id)}</span>
              <Button variant="icon" size="compact" label={t('searchPage.moveUp', { name: label(id) })} disabled={i === 0} icon={<ArrowUp size={16} aria-hidden="true" />} onClick={() => move(i, -1)} />
              <Button variant="icon" size="compact" label={t('searchPage.moveDown', { name: label(id) })} disabled={i === selected.length - 1} icon={<ArrowDown size={16} aria-hidden="true" />} onClick={() => move(i, 1)} />
            </li>
          ))}
        </ol>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button variant="subtle" onClick={() => { onChange(defaults); setWarning(false); }}>{t('searchPage.columnsReset')}</Button>
          <Button variant="primary" onClick={() => setOpen(false)}>{t('searchPage.columnsDone')}</Button>
        </div>
      </div>
    </Popover>
  );
}
