import * as RP from '@radix-ui/react-popover';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { LOCALE, t } from '../i18n';
import { cx } from '../lib/cx';
import { formatDate, parseDateOnly, parseDateText, toDateOnly, todayDateOnly } from '../lib/format';
import { usePortalContainer } from '../lib/portal';
import styles from './DatePicker.module.css';
import { Field } from './Field';

const addDays = (iso: string, days: number) => {
  const d = parseDateOnly(iso) as Date;
  d.setUTCDate(d.getUTCDate() + days);
  return toDateOnly(d);
};
/** Same day in another month, held to the month's last day. */
const addMonths = (iso: string, months: number) => {
  const d = parseDateOnly(iso) as Date;
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return toDateOnly(d);
};

/** Weeks of the month holding `iso`, Sunday first (en-US). Each week has seven days. */
function monthWeeks(iso: string): string[][] {
  const d = parseDateOnly(iso) as Date;
  const first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
  const start = addDays(toDateOnly(first), -first.getUTCDay());
  const month = d.getUTCMonth();
  const weeks: string[][] = [];
  for (let cursor = start; ; ) {
    const week = Array.from({ length: 7 }, (_, i) => addDays(cursor, i));
    weeks.push(week);
    cursor = addDays(cursor, 7);
    if ((parseDateOnly(cursor) as Date).getUTCMonth() !== month) break;
  }
  return weeks;
}

const WEEKDAYS = Array.from({ length: 7 }, (_, i) => {
  // 4 Jan 2026 is a Sunday.
  const d = new Date(Date.UTC(2026, 0, 4 + i));
  return {
    short: new Intl.DateTimeFormat(LOCALE, { weekday: 'narrow', timeZone: 'UTC' }).format(d),
    long: new Intl.DateTimeFormat(LOCALE, { weekday: 'long', timeZone: 'UTC' }).format(d),
  };
});

function CalendarGrid({ value, today, onSelect }: { value: string | null; today: string; onSelect: (iso: string) => void }) {
  const [focused, setFocused] = useState(value ?? today);
  const gridRef = useRef<HTMLTableElement>(null);
  const weeks = useMemo(() => monthWeeks(focused), [focused]);
  const focusedDate = parseDateOnly(focused) as Date;
  const heading = new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(focusedDate);

  useEffect(() => {
    gridRef.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
  }, [focused]);

  const onKeyDown = (e: KeyboardEvent) => {
    const moves: Record<string, () => string> = {
      ArrowLeft: () => addDays(focused, -1),
      ArrowRight: () => addDays(focused, 1),
      ArrowUp: () => addDays(focused, -7),
      ArrowDown: () => addDays(focused, 7),
      PageUp: () => addMonths(focused, -1),
      PageDown: () => addMonths(focused, 1),
    };
    if (moves[e.key]) {
      e.preventDefault();
      setFocused(moves[e.key]());
    }
  };

  return (
    <div className={styles.calendar}>
      <div className={styles.calendarHeader}>
        <button type="button" className={styles.nav} aria-label={t('datePicker.previousMonth')} onClick={() => setFocused(addMonths(focused, -1))}>
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <span aria-live="polite" className={styles.month}>{heading}</span>
        <button type="button" className={styles.nav} aria-label={t('datePicker.nextMonth')} onClick={() => setFocused(addMonths(focused, 1))}>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
      <table ref={gridRef} role="grid" aria-label={heading} className={styles.grid} onKeyDown={onKeyDown}>
        <thead>
          <tr>
            {WEEKDAYS.map((w) => <th key={w.long} scope="col" abbr={w.long} className={styles.weekday}>{w.short}</th>)}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]}>
              {week.map((iso) => {
                const date = parseDateOnly(iso) as Date;
                const outside = date.getUTCMonth() !== focusedDate.getUTCMonth();
                return (
                  <td key={iso} role="gridcell" aria-selected={iso === value}>
                    <button
                      type="button"
                      tabIndex={iso === focused ? 0 : -1}
                      aria-label={formatDate(iso, { withYear: true })}
                      aria-current={iso === today ? 'date' : undefined}
                      className={cx(styles.day, outside && styles.outside, iso === today && styles.today, iso === value && styles.selected)}
                      onClick={() => onSelect(iso)}
                    >
                      {date.getUTCDate()}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface DatePickerProps {
  label: ReactNode;
  hideLabel?: boolean;
  helper?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  disabled?: boolean;
  /** YYYY-MM-DD, with no time zone (N-TZ). */
  value: string | null;
  onChange: (value: string | null) => void;
  className?: string;
}

/** Date only, such as a due date. Type into the field, or use the calendar. */
export function DatePicker({ label, hideLabel, helper, error, required, disabled, value, onChange, className }: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const display = value ? formatDate(value, { withYear: true }) : '';
  const [text, setText] = useState(display);
  const [invalid, setInvalid] = useState(false);
  const container = usePortalContainer();

  useEffect(() => {
    setText(display);
    setInvalid(false);
  }, [display]);

  const commitText = () => {
    const trimmed = text.trim();
    if (!trimmed) {
      setInvalid(false);
      if (value !== null) onChange(null);
      return;
    }
    const parsed = parseDateText(trimmed);
    if (parsed === null) {
      setInvalid(true);
    } else {
      setInvalid(false);
      if (parsed !== value) onChange(parsed);
      else setText(display);
    }
  };

  return (
    <Field {...{ label, hideLabel, helper, required, className }} error={error ?? (invalid ? t('field.dateInvalid') : undefined)}>
      {(control) => (
        <RP.Root open={open} onOpenChange={setOpen}>
          <div className={cx(styles.box, (Boolean(error) || invalid) && styles.invalid, disabled && styles.disabled)}>
            <input
              {...control}
              className={styles.input}
              disabled={disabled}
              autoComplete="off"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onBlur={commitText}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitText();
                }
              }}
            />
            <RP.Trigger asChild>
              <button type="button" className={styles.nav} disabled={disabled} aria-label={t('datePicker.open')}>
                <Calendar size={16} aria-hidden="true" />
              </button>
            </RP.Trigger>
          </div>
          <RP.Portal container={container}>
            <RP.Content
              className={styles.popup}
              align="end"
              sideOffset={4}
              collisionBoundary={container ?? undefined} collisionPadding={8}
              role="dialog"
              aria-label={t('datePicker.open')}
              onOpenAutoFocus={(e) => e.preventDefault()}
            >
              <CalendarGrid
                value={value}
                today={todayDateOnly()}
                onSelect={(iso) => {
                  onChange(iso);
                  setOpen(false);
                }}
              />
            </RP.Content>
          </RP.Portal>
        </RP.Root>
      )}
    </Field>
  );
}

const pad = (n: number) => String(n).padStart(2, '0');

export interface DateTimePickerProps extends Omit<DatePickerProps, 'value' | 'onChange'> {
  /** UTC ISO 8601. Shown and edited in the browser's zone (TT-04). */
  value: string | null;
  onChange: (value: string | null) => void;
}

export function DateTimePicker({ value, onChange, disabled, className, ...rest }: DateTimePickerProps) {
  const local = value ? new Date(value) : null;
  const date = local ? `${local.getFullYear()}-${pad(local.getMonth() + 1)}-${pad(local.getDate())}` : null;
  const time = local ? `${pad(local.getHours())}:${pad(local.getMinutes())}` : '';
  const emit = (nextDate: string | null, nextTime: string) => {
    if (!nextDate) {
      onChange(null);
      return;
    }
    const [y, m, d] = nextDate.split('-').map(Number);
    const [hh, mm] = (nextTime || '00:00').split(':').map(Number);
    onChange(new Date(y, m - 1, d, hh, mm).toISOString());
  };
  return (
    <div className={cx(styles.dateTime, className)}>
      <DatePicker {...rest} disabled={disabled} value={date} onChange={(d) => emit(d, time)} className={styles.dateTimeDate} />
      <Field label={t('field.time')}>
        {(control) => (
          <input
            {...control}
            type="time"
            className={cx(styles.box, styles.timeInput)}
            disabled={disabled || !date}
            value={time}
            onChange={(e) => emit(date, e.target.value)}
          />
        )}
      </Field>
    </div>
  );
}
