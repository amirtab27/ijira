import { describe, expect, it } from 'vitest';
import { weekDay } from '../src/seed/seed';

describe('demo seed dates', () => {
  // 2026-11-11 is a Wednesday.
  it('puts the active sprint in the working week that holds today', () => {
    for (const day of ['2026-11-09', '2026-11-11', '2026-11-13']) {
      const now = new Date(`${day}T12:00:00`);
      expect([weekDay(0, 0, now), weekDay(0, 4, now)]).toEqual(['2026-11-09', '2026-11-13']);
    }
  });
  it('uses the coming week on a weekend', () => {
    for (const day of ['2026-11-14', '2026-11-15']) {
      expect(weekDay(0, 0, new Date(`${day}T12:00:00`))).toBe('2026-11-16');
    }
  });
  it('puts the closed sprint the week before and the future one the week after', () => {
    const now = new Date('2026-11-11T12:00:00');
    expect([weekDay(-1, 0, now), weekDay(-1, 4, now)]).toEqual(['2026-11-02', '2026-11-06']);
    expect([weekDay(1, 0, now), weekDay(1, 4, now)]).toEqual(['2026-11-16', '2026-11-20']);
  });
});
