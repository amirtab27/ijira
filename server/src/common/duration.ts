import { ApiError } from './api-error';

const UNIT_MIN = { m: 1, h: 60 };

export type TimeSettings = { hoursPerDay: number; daysPerWeek: number };
export const DEFAULT_TIME: TimeSettings = { hoursPerDay: 8, daysPerWeek: 5 };

/** Parses "2w 4d 6h 45m" into minutes (TT-02). A bare number means hours, the default unit. */
export function parseDuration(input: string, t: TimeSettings = DEFAULT_TIME): number {
  const text = input.trim().toLowerCase();
  if (/^\d+(\.\d+)?$/.test(text)) return Math.round(parseFloat(text) * 60);
  if (!/^(\d+(\.\d+)?\s*[wdhm]\s*)+$/.test(text)) {
    throw ApiError.badRequest('INVALID_DURATION', `"${input}" is not a valid duration. Use a format like 2w 4d 6h 45m.`);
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
