import { describe, expect, it } from 'vitest';
import { parseDuration } from '../src/common/duration';

describe('parseDuration', () => {
  it('reads the TT-02 example under the default settings', () => {
    expect(parseDuration('2w 4d 6h 45m')).toBe(7125);
  });
  it('follows the hours-per-day setting', () => {
    expect(parseDuration('1d', { hoursPerDay: 6, daysPerWeek: 5 })).toBe(360);
  });
  it('refuses invalid text with the shared error', () => {
    expect(() => parseDuration('soon')).toThrow('not a valid duration');
  });
});
