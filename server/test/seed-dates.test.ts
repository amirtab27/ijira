import { describe, expect, it } from 'vitest';
import { sprintWindows, weekDay } from '../src/seed/seed';

describe('demo seed dates', () => {
  // 2026-11-11 is a Wednesday.
  it('puts the active sprint in the working week that holds today', () => {
    for (const day of ['2026-11-09', '2026-11-11', '2026-11-13']) {
      const now = new Date(`${day}T12:00:00`);
      expect([weekDay(0, 0, now), weekDay(0, 4, now)]).toEqual(['2026-11-09', '2026-11-13']);
    }
  });
  it('uses the coming week for weekDay on a weekend', () => {
    for (const day of ['2026-11-14', '2026-11-15']) {
      expect(weekDay(0, 0, new Date(`${day}T12:00:00`))).toBe('2026-11-16');
    }
  });
  it('puts the closed sprint the week before and the future one the week after', () => {
    const now = new Date('2026-11-11T12:00:00');
    expect([weekDay(-1, 0, now), weekDay(-1, 4, now)]).toEqual(['2026-11-02', '2026-11-06']);
    expect([weekDay(1, 0, now), weekDay(1, 4, now)]).toEqual(['2026-11-16', '2026-11-20']);
  });

  it('keeps the active sprint running, with working days behind it, whatever day it is seeded', () => {
    const working = (d: string) => ![0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay());
    for (const day of ['2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15']) {
      const w = sprintWindows(new Date(`${day}T12:00:00`));
      const [start, end] = w.active;
      expect(start < day, `${day}: starts before today`).toBe(true);
      expect(end >= day, `${day}: not ended`).toBe(true);
      let past = 0;
      for (let d = start; d < day; d = new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)) if (working(d)) past++;
      expect(past, `${day}: working days behind it`).toBeGreaterThanOrEqual(1);
      expect(w.closed[1] < start && w.future[0] > start && w.hotfix[0] > start).toBe(true);
      expect(w.closed[0] < w.closed[1] && w.future[0] < w.future[1]).toBe(true);
    }
    // Monday and weekends move the sprint back so there is something to draw; the rest keep Monday to Friday.
    expect(sprintWindows(new Date('2026-11-09T12:00:00')).active).toEqual(['2026-11-04', '2026-11-10']);
    expect(sprintWindows(new Date('2026-11-14T12:00:00')).active).toEqual(['2026-11-11', '2026-11-17']);
    expect(sprintWindows(new Date('2026-11-15T12:00:00')).active).toEqual(['2026-11-11', '2026-11-17']);
    expect(sprintWindows(new Date('2026-11-11T12:00:00')).active).toEqual(['2026-11-09', '2026-11-13']);
  });
});
