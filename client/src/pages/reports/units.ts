import { t } from '../../i18n';
import { formatDuration } from '../../lib/format';
import type { ApiSchemas } from '../../api/client';

export type Unit = ApiSchemas['ReportUnit'];

/** The unit named everywhere a number appears (charts.md 3). */
export const unitName = (unit: Unit): string => t(unit === 'items' ? 'reports.unitItems' : unit === 'points' ? 'reports.unitPoints' : 'reports.unitHours');
export const axisName = (unit: Unit): string => t(unit === 'items' ? 'reports.axisItems' : unit === 'points' ? 'reports.axisPoints' : 'reports.axisHours');

const trim = (n: number, digits: number) => String(Math.round(n * 10 ** digits) / 10 ** digits);

/** A value in the report's unit as a number string: hours from stored minutes. */
export function plain(unit: Unit, value: number): string {
  if (unit === 'minutes') return trim(value / 60, 1);
  if (unit === 'points') return trim(value, 1);
  return String(Math.round(value));
}
/** Chart-scale number (minutes to hours) for the axis. */
export const scaled = (unit: Unit, value: number): number => (unit === 'minutes' ? value / 60 : value);

/** "56 story points", "56h (1w 2d)". */
export function withUnit(unit: Unit, value: number): string {
  if (unit === 'minutes') return `${plain(unit, value)}h (${formatDuration(value)})`;
  return `${plain(unit, value)} ${unitName(unit)}`;
}
export const signed = (unit: Unit, value: number): string => `${value > 0 ? '+' : value < 0 ? '−' : ''}${withUnit(unit, Math.abs(value))}`;

/** "Thu 29 Oct" from a plain date (no time zone, N-TZ). */
export function dayLabel(date: string, withWeekday = true): string {
  const d = new Date(`${date}T00:00:00Z`);
  const f = new Intl.DateTimeFormat('en-GB', { weekday: withWeekday ? 'short' : undefined, day: 'numeric', month: 'short', timeZone: 'UTC' });
  return f.format(d).replace(',', '');
}
export const shortDay = (date: string): string => dayLabel(date, false);
