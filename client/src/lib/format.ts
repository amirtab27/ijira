import { LOCALE, t } from '../i18n';

/** Stored in the site's time settings (TT-01); these are the spec's defaults. */
export interface TimeSettings {
  hoursPerDay: number;
  daysPerWeek: number;
}
export const DEFAULT_TIME_SETTINGS: TimeSettings = { hoursPerDay: 8, daysPerWeek: 5 };

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Reads YYYY-MM-DD as a UTC date so it never shifts between zones (N-TZ). */
export function parseDateOnly(value: string): Date | null {
  const m = DATE_ONLY.exec(value);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? d : null;
}

export function toDateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Today in the given zone (the browser's by default), as YYYY-MM-DD. */
export function todayDateOnly(now: Date = new Date(), timeZone?: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric', month: '2-digit', day: '2-digit', timeZone,
  }).format(now);
  return parts;
}

function dateParts(d: Date, timeZone: string | undefined) {
  const parts = new Intl.DateTimeFormat(LOCALE, {
    day: 'numeric', month: 'short', year: 'numeric', timeZone,
  }).formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return { day: get('day'), month: get('month'), year: get('year') };
}

/** "30 Oct" in the current year, otherwise "30 Oct 2025". Takes YYYY-MM-DD or an ISO timestamp. */
export function formatDate(
  value: string,
  opts: { now?: Date; timeZone?: string; withYear?: boolean } = {},
): string {
  const dateOnly = parseDateOnly(value);
  const zone = dateOnly ? 'UTC' : opts.timeZone;
  const parts = dateParts(dateOnly ?? new Date(value), zone);
  const thisYear = dateParts(opts.now ?? new Date(), opts.timeZone).year;
  return opts.withYear || parts.year !== thisYear
    ? t('format.dateYear', parts)
    : t('format.dateShort', parts);
}

/** "26 Oct – 30 Oct" */
export function formatDateRange(
  start: string,
  end: string,
  opts: { now?: Date; timeZone?: string } = {},
): string {
  return t('format.dateRange', { start: formatDate(start, opts), end: formatDate(end, opts) });
}

/** "30 Oct 2026, 2:45 PM" in the given zone (the browser's by default). */
export function formatDateTime(iso: string, opts: { timeZone?: string } = {}): string {
  const d = new Date(iso);
  const time = new Intl.DateTimeFormat(LOCALE, {
    hour: 'numeric', minute: '2-digit', timeZone: opts.timeZone,
  })
    .format(d)
    .replace(/ /g, ' ');
  return t('format.dateTime', { date: formatDate(iso, { ...opts, withYear: true }), time });
}

const STEPS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['second', 60], ['minute', 60], ['hour', 24], ['day', 7],
];

/** "5 minutes ago", "yesterday"; absolute after 7 days. */
export function formatRelativeTime(
  iso: string,
  opts: { now?: Date; timeZone?: string } = {},
): string {
  const now = opts.now ?? new Date();
  let delta = (new Date(iso).getTime() - now.getTime()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'auto' });
  for (const [unit, size] of STEPS) {
    if (Math.abs(delta) < size) return rtf.format(Math.round(delta), unit);
    delta /= size;
  }
  return formatDate(iso, opts);
}

/** "2w 4d 6h 45m" from whole minutes. */
export function formatDuration(
  minutes: number,
  settings: TimeSettings = DEFAULT_TIME_SETTINGS,
): string {
  const perHour = 60;
  const perDay = settings.hoursPerDay * perHour;
  const perWeek = settings.daysPerWeek * perDay;
  let rest = Math.max(0, Math.round(minutes));
  const out: string[] = [];
  for (const [size, suffix] of [[perWeek, 'w'], [perDay, 'd'], [perHour, 'h'], [1, 'm']] as const) {
    const n = Math.floor(rest / size);
    if (n > 0) out.push(`${n}${suffix}`);
    rest -= n * size;
  }
  return out.length ? out.join(' ') : '0m';
}

/**
 * Reads typed durations for the field's inline error (TT-02). A bare number means hours (P-28).
 * Returns whole minutes, or null if the text is invalid. The server remains the authority.
 */
export function parseDuration(
  text: string,
  settings: TimeSettings = DEFAULT_TIME_SETTINGS,
): number | null {
  const value = text.trim().toLowerCase();
  if (!value) return null;
  if (/^\d+$/.test(value)) return Number(value) * 60;
  if (!/^(\d+\s*[wdhm]\s*)+$/.test(value)) return null;
  const perDay = settings.hoursPerDay * 60;
  const size = { w: settings.daysPerWeek * perDay, d: perDay, h: 60, m: 1 } as const;
  let total = 0;
  for (const m of value.matchAll(/(\d+)\s*([wdhm])/g)) {
    total += Number(m[1]) * size[m[2] as keyof typeof size];
  }
  return total;
}

const MONTH_NAMES = Array.from({ length: 12 }, (_, i) =>
  new Intl.DateTimeFormat(LOCALE, { month: 'short', timeZone: 'UTC' })
    .format(new Date(Date.UTC(2026, i, 1)))
    .toLowerCase(),
);

/** Reads "2026-10-30", "30 Oct 2026" or "30 Oct" into YYYY-MM-DD, or null. */
export function parseDateText(text: string, now: Date = new Date()): string | null {
  const value = text.trim();
  if (parseDateOnly(value)) return value;
  const m = /^(\d{1,2})\s+([a-z]{3,})(?:\s+(\d{4}))?$/i.exec(value);
  if (!m) return null;
  const month = MONTH_NAMES.indexOf(m[2].slice(0, 3).toLowerCase());
  if (month < 0) return null;
  const year = m[3] ?? String(now.getFullYear());
  const iso = `${year}-${String(month + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return parseDateOnly(iso) ? iso : null;
}

/** Sets the browser tab title in the form BR-01 requires. */
export function tabTitle(page: string, productName: string): string {
  return t('product.tabTitle', { page, productName });
}
