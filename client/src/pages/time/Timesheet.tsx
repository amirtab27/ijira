import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, unwrap, type ApiSchemas } from '../../api/client';
import { useMe, usePageTitle } from '../../app/session';
import { Button, MessageBanner, Popover, Skeleton, TextField, Tooltip, useToast } from '../../components';
import { t } from '../../i18n';
import { formatDate, formatDuration, parseDateOnly, parseDuration, todayDateOnly, toDateOnly } from '../../lib/format';
import { WorkTypeTile } from '../spaces/shared';
import { LogWorkDialog, type WorkLog } from './LogWorkDialog';
import styles from './timesheet.module.css';

type Sheet = ApiSchemas['TimesheetDto'];
type Row = ApiSchemas['TimesheetRowDto'];
const addDays = (iso: string, n: number) => { const d = parseDateOnly(iso) as Date; d.setUTCDate(d.getUTCDate() + n); return toDateOnly(d); };
const dayLabel = (iso: string) => new Intl.DateTimeFormat('en-US', { weekday: 'short', day: 'numeric', timeZone: 'UTC' }).format(parseDateOnly(iso) as Date);
const dayLong = (iso: string) => { const d = parseDateOnly(iso) as Date; const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { ...o, timeZone: 'UTC' }).format(d); return `${f({ weekday: 'long' })} ${f({ day: 'numeric' })} ${f({ month: 'long' })}`; };
const startFor = (day: string, today: string) => {
  if (day === today) return new Date().toISOString();
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 9, 0).toISOString();
};

/** /timesheet (TT-08): the signed-in user's own week. */
export function Timesheet() {
  usePageTitle(t('timesheet.page'));
  const me = useMe().data;
  const queryClient = useQueryClient();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const week = params.get('week') ?? undefined;
  const [extra, setExtra] = useState<string[]>([]);
  const [addKey, setAddKey] = useState('');
  const [dialog, setDialog] = useState<{ key: string; startedAt: string; log?: WorkLog } | null>(null);
  const sheet = useQuery({ queryKey: ['timesheet', week ?? 'current'], queryFn: () => unwrap(api.GET('/api/v1/me/timesheet', { params: { query: week ? { week } : {} } })), retry: false, refetchInterval: 5000 });
  const today = todayDateOnly(new Date(), me?.timeZone);
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['timesheet'] });

  const data = sheet.data;
  const go = (n: number) => data && setParams(new URLSearchParams({ week: addDays(data.weekStart, n * 7) }), { replace: true });
  const isCurrent = data ? data.days.includes(today) : true;

  const quickAdd = async (row: Row, day: string, text: string): Promise<string | undefined> => {
    const minutes = parseDuration(text);
    if (minutes === null || minutes <= 0) return t('field.durationInvalid');
    try {
      await unwrap(api.POST('/api/v1/work-items/{key}/worklogs', { params: { path: { key: row.key } }, body: { timeSpent: text.trim(), startedAt: startFor(day, today) } }));
      refresh();
      void queryClient.invalidateQueries({ queryKey: ['item', row.key.toUpperCase()] });
      return undefined;
    } catch {
      toast.show({ type: 'error', message: t('timesheet.saveFailed') });
      return undefined;
    }
  };

  const rows: Row[] = [...(data?.rows ?? [])];
  if (data) for (const key of extra) if (!rows.some((r) => r.key === key)) rows.push({ key, summary: '', spaceKey: key.split('-')[0], workType: { id: 0, name: '', icon: 'check', color: 'task', level: 0 }, cells: data.days.map(() => ({ minutes: 0, count: 0 })), totalMinutes: 0, canLog: true });

  const onGridKey = (e: KeyboardEvent<HTMLTableElement>) => {
    const target = e.target as HTMLElement;
    const cell = target.closest<HTMLElement>('[data-cell]');
    if (!cell || target.tagName === 'INPUT') return;
    const [r, c] = (cell.dataset.cell ?? '').split(':').map(Number);
    const move = (dr: number, dc: number) => { e.preventDefault(); e.currentTarget.querySelector<HTMLElement>(`[data-cell="${r + dr}:${c + dc}"]`)?.focus(); };
    if (e.key === 'ArrowRight') move(0, 1); else if (e.key === 'ArrowLeft') move(0, -1); else if (e.key === 'ArrowDown') move(1, 0); else if (e.key === 'ArrowUp') move(-1, 0);
    else if (e.key === 'Home') move(0, -c); else if (e.key === 'End') move(0, 6 - c);
  };

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 tabIndex={-1} className={styles.title}>{t('timesheet.title')}</h1>
        <div className={styles.controls}>
          <Button variant="icon" label={t('timesheet.prev')} icon={<ChevronLeft size={20} aria-hidden="true" />} disabled={!data} onClick={() => go(-1)} />
          {data && <span aria-live="polite">{t('timesheet.range', { from: formatDate(data.days[0]), to: formatDate(data.days[6], { withYear: true }) })}</span>}
          <Button variant="icon" label={t('timesheet.next')} icon={<ChevronRight size={20} aria-hidden="true" />} disabled={!data} onClick={() => go(1)} />
          {!isCurrent && <Button onClick={() => setParams(new URLSearchParams(), { replace: true })}>{t('timesheet.thisWeek')}</Button>}
        </div>
      </div>
      {sheet.isError && <MessageBanner type="error" action={<Button size="compact" onClick={() => void sheet.refetch()}>{t('common.retry')}</Button>}>{t('timesheet.loadFailed')}</MessageBanner>}
      {sheet.isPending && <div aria-busy="true"><Skeleton height="40px" /><Skeleton height="40px" /><Skeleton height="40px" /></div>}
      {data && (
        <>
          <Summary data={data} />
          <div className={styles.scroll}>
            <table role="grid" aria-label={t('timesheet.grid')} className={styles.grid} onKeyDown={onGridKey}>
              <thead>
                <tr>
                  <th scope="col" className={styles.itemCol}>{t('timesheet.colItem')}</th>
                  {data.days.map((d) => <th key={d} scope="col" className={d === today ? styles.today : undefined}>{dayLabel(d)}</th>)}
                  <th scope="col">{t('timesheet.colTotal')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, r) => (
                  <tr key={row.key}>
                    <th scope="row" className={styles.itemCol}>
                      <span className={styles.item}>
                        {row.workType.name && <WorkTypeTile icon={row.workType.icon as never} color={row.workType.color as never} label={row.workType.name} />}
                        <a href={`?item=${row.key}`} onClick={(e) => { e.preventDefault(); setParams((p) => { const n = new URLSearchParams(p); n.set('item', row.key); return n; }); }}>{row.key}</a>
                        <span className={styles.summary}>{row.summary}</span>
                      </span>
                    </th>
                    {data.days.map((d, c) => (
                      <Cell key={d} row={row} day={d} dayIndex={c} rowIndex={r} minutes={row.cells[c]?.minutes ?? 0} count={row.cells[c]?.count ?? 0} weekend={c >= 5}
                        onQuickAdd={(text) => quickAdd(row, d, text)} onAdd={() => setDialog({ key: row.key, startedAt: startFor(d, today) })} onEdit={(log) => setDialog({ key: row.key, startedAt: log.startedAt, log })} onChanged={refresh} />
                    ))}
                    <td className={styles.total}>{row.totalMinutes ? formatDuration(row.totalMinutes) : ''}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" className={styles.itemCol}>{t('timesheet.total')}</th>
                  {data.dayTotals.map((m, i) => <td key={i} className={styles.total}>{m ? formatDuration(m) : ''}</td>)}
                  <td className={styles.total}>{formatDuration(data.weekTotalMinutes)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          {data.rows.length === 0 && extra.length === 0 && <p className={styles.empty}><Clock size={16} aria-hidden="true" /> {t('timesheet.empty')}</p>}
          <form className={styles.addRow} onSubmit={(e) => { e.preventDefault(); const k = addKey.trim().toUpperCase(); if (k) { setExtra([...extra, k]); setAddKey(''); } }}>
            <TextField label={t('timesheet.addItem')} placeholder={t('timesheet.addItemPlaceholder')} value={addKey} onValueChange={setAddKey} className={styles.addField} />
            <Button type="submit" disabled={!addKey.trim()}>{t('timesheet.add')}</Button>
          </form>
        </>
      )}
      {dialog && <LogWorkDialog itemKey={dialog.key} log={dialog.log} startedAt={dialog.startedAt} onClose={() => setDialog(null)} onSaved={refresh} />}
    </div>
  );
}

function Summary({ data }: { data: Sheet }) {
  const text = t('timesheet.summary', { logged: formatDuration(data.weekTotalMinutes), capacity: formatDuration(data.capacityMinutes) });
  const pct = data.capacityMinutes > 0 ? Math.min(100, (data.weekTotalMinutes / data.capacityMinutes) * 100) : 0;
  return (
    <div className={styles.summaryBox}>
      <span className={styles.small}>{text}</span>
      <div role="progressbar" aria-label={text} aria-valuemin={0} aria-valuemax={data.capacityMinutes} aria-valuenow={data.weekTotalMinutes} className={styles.track}><div className={styles.fill} style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

function Cell({ row, day, dayIndex, rowIndex, minutes, count, weekend, onQuickAdd, onAdd, onEdit, onChanged }: {
  row: Row; day: string; dayIndex: number; rowIndex: number; minutes: number; count: number; weekend: boolean;
  onQuickAdd: (text: string) => Promise<string | undefined>; onAdd: () => void; onEdit: (log: WorkLog) => void; onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();
  const [open, setOpen] = useState(false);
  const label = t('timesheet.cell', { key: row.key, day: dayLong(day), value: minutes ? formatDuration(minutes) : t('timesheet.noTime') });
  const cls = weekend ? styles.weekend : undefined;
  const pos = `${rowIndex}:${dayIndex}`;
  if (!row.canLog) {
    return <td className={cls} role="gridcell"><Tooltip content={t('timesheet.locked')}><span data-cell={pos} tabIndex={0} aria-label={label} aria-readonly="true" className={styles.cellButton}>{minutes ? formatDuration(minutes) : ''}</span></Tooltip></td>;
  }
  if (editing) {
    return (
      <td className={cls} role="gridcell">
        <TextField
          hideLabel label={label} value={text} error={error} autoFocus data-cell={pos}
          onValueChange={(v) => { setText(v); setError(undefined); }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') { e.stopPropagation(); setEditing(false); setText(''); }
            if (e.key === 'Enter') { e.preventDefault(); void onQuickAdd(text).then((err) => { if (err) setError(err); else { setEditing(false); setText(''); } }); }
          }}
        />
      </td>
    );
  }
  if (count === 0) {
    return (
      <td className={cls} role="gridcell">
        <button type="button" data-cell={pos} className={styles.cellButton} aria-label={label} onClick={() => setEditing(true)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); setEditing(true); } }} />
      </td>
    );
  }
  return (
    <td className={cls} role="gridcell">
      <Popover
        aria-label={t('timesheet.dayLogs', { day: dayLong(day) })} open={open} onOpenChange={setOpen}
        trigger={<button type="button" data-cell={pos} className={styles.cellButton} aria-label={label}>{formatDuration(minutes)}</button>}
      >
        {open && <DayLogs itemKey={row.key} day={day} onAdd={() => { setOpen(false); onAdd(); }} onEdit={(l) => { setOpen(false); onEdit(l); }} onChanged={onChanged} />}
      </Popover>
    </td>
  );
}

function DayLogs({ itemKey, day, onAdd, onEdit, onChanged }: { itemKey: string; day: string; onAdd: () => void; onEdit: (l: WorkLog) => void; onChanged: () => void }) {
  const toast = useToast();
  const logs = useQuery({ queryKey: ['worklogs', 'mine', itemKey, day], queryFn: () => unwrap(api.GET('/api/v1/me/worklogs', { params: { query: { from: day, to: day, itemKey } } })), retry: false });
  const list = (logs.data?.items ?? []) as unknown as WorkLog[];
  return (
    <div className={styles.dayLogs} aria-label={t('timesheet.logsFor', { key: itemKey, day: dayLong(day) })}>
      {logs.isPending && <Skeleton height="40px" />}
      {list.map((l) => (
        <div key={l.id} className={styles.logRow}>
          <strong>{formatDuration(l.timeSpentMinutes)}</strong> <span className={styles.small}>{t('timesheet.startedTime', { time: new Date(l.startedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) })}</span>
          <div style={{ display: 'flex', gap: 4 }}>
            {l.canEdit && <Button variant="subtle" size="compact" onClick={() => onEdit(l)}>{t('time.edit')}</Button>}
            {l.canDelete && <Button variant="subtle" size="compact" onClick={() => { unwrap(api.DELETE('/api/v1/worklogs/{id}', { params: { path: { id: l.id } } })).then(onChanged).catch(() => toast.show({ type: 'error', message: t('time.deleteFailed') })); }}>{t('time.delete')}</Button>}
          </div>
        </div>
      ))}
      <Button onClick={onAdd}>{t('timesheet.addLog')}</Button>
    </div>
  );
}
