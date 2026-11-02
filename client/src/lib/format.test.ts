import { describe, expect, it } from 'vitest';
import { formatDate, formatDateRange, formatDateTime, formatDuration, formatRelativeTime, parseDateOnly, parseDateText, parseDuration, tabTitle } from './format';

const now = new Date('2026-11-01T12:00:00.000Z');

describe('dates', () => {
  it('shows short dates, adding the year only when not the current one', () => {
    expect(formatDate('2026-10-30', { now })).toBe('30 Oct');
    expect(formatDate('2025-10-30', { now })).toBe('30 Oct 2025');
  });
  it('never shifts a date-only value, whatever the zone (N-TZ)', () => {
    expect(formatDate('2026-10-30', { now, timeZone: 'Pacific/Auckland' })).toBe('30 Oct');
    expect(formatDate('2026-10-30', { now, timeZone: 'Pacific/Honolulu' })).toBe('30 Oct');
  });
  it('shows timestamps in the given zone', () => {
    expect(formatDateTime('2026-10-30T21:45:00.000Z', { timeZone: 'UTC' })).toBe('30 Oct 2026, 9:45 PM');
    expect(formatDateTime('2026-10-30T21:45:00.000Z', { timeZone: 'Asia/Tokyo' })).toBe('31 Oct 2026, 6:45 AM');
  });
  it('formats a range as SC-02 prints it', () => {
    expect(formatDateRange('2026-10-26', '2026-10-30', { now })).toBe('26 Oct – 30 Oct');
  });
  it('uses relative time up to 7 days, then absolute', () => {
    expect(formatRelativeTime('2026-11-01T11:55:00.000Z', { now })).toBe('5 minutes ago');
    expect(formatRelativeTime('2026-10-31T12:00:00.000Z', { now })).toBe('yesterday');
    expect(formatRelativeTime('2026-10-20T12:00:00.000Z', { now })).toBe('20 Oct');
  });
  it('rejects impossible dates and reads typed text', () => {
    expect(parseDateOnly('2026-02-30')).toBeNull();
    expect(parseDateText('30 Oct 2026')).toBe('2026-10-30');
    expect(parseDateText('2026-10-30')).toBe('2026-10-30');
    expect(parseDateText('5 Jan', now)).toBe('2026-01-05');
    expect(parseDateText('31 Feb 2026')).toBeNull();
    expect(parseDateText('soon')).toBeNull();
  });
});

describe('durations (TT-02)', () => {
  it('reads the spec example as 7,125 minutes under defaults', () => {
    expect(parseDuration('2w 4d 6h 45m')).toBe(7125);
  });
  it('reads a bare number as hours (P-28)', () => {
    expect(parseDuration('3')).toBe(180);
  });
  it('follows the hours per day setting (TT-01)', () => {
    expect(parseDuration('1d', { hoursPerDay: 6, daysPerWeek: 5 })).toBe(360);
  });
  it('refuses invalid text', () => {
    for (const bad of ['', 'abc', '1x', '1h and 2m', '1.5h', '1h 3']) expect(parseDuration(bad)).toBeNull();
  });
  it('formats minutes back to the same text', () => {
    expect(formatDuration(7125)).toBe('2w 4d 6h 45m');
    expect(formatDuration(0)).toBe('0m');
  });
});

it('builds the tab title with an en dash (BR-01)', () => {
  expect(tabTitle('Board', 'iJIRA')).toBe('Board – iJIRA');
});
