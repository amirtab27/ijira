import { HttpError } from './db.js';

const UNIT_MIN = { m: 1, h: 60 };

export type TimeSettings = { hoursPerDay: number; daysPerWeek: number };
export const DEFAULT_TIME: TimeSettings = { hoursPerDay: 8, daysPerWeek: 5 };

/** Parses "2w 4d 6h 45m" into minutes (TT-02). A bare number means hours, the default unit. */
export function parseDuration(input: string, t: TimeSettings = DEFAULT_TIME): number {
  const text = input.trim().toLowerCase();
  if (/^\d+(\.\d+)?$/.test(text)) return Math.round(parseFloat(text) * 60);
  if (!/^(\d+(\.\d+)?\s*[wdhm]\s*)+$/.test(text)) {
    throw new HttpError(400, `"${input}" is not a valid duration. Use a format like 2w 4d 6h 45m.`);
  }
  let total = 0;
  for (const [, n, unit] of text.matchAll(/(\d+(?:\.\d+)?)\s*([wdhm])/g)) {
    const value = parseFloat(n);
    if (unit === 'w') total += value * t.daysPerWeek * t.hoursPerDay * 60;
    else if (unit === 'd') total += value * t.hoursPerDay * 60;
    else total += value * UNIT_MIN[unit as 'm' | 'h'];
  }
  return Math.round(total);
}

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

/** Returns a string sorting strictly between a and b; an empty bound means open-ended. */
export function rankBetween(a = '', b = ''): string {
  if (b && a >= b) throw new Error(`rankBetween: "${a}" is not before "${b}"`);
  let prefix = '';
  let bounded = !!b;
  for (let i = 0; ; i++) {
    const lo = i < a.length ? ALPHABET.indexOf(a[i]) : 0;
    const hi = bounded && i < b.length ? ALPHABET.indexOf(b[i]) : ALPHABET.length;
    if (hi - lo > 1) return prefix + ALPHABET[Math.floor((lo + hi) / 2)];
    prefix += ALPHABET[lo];
    if (lo < hi) bounded = false;
  }
}
