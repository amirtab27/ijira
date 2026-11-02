import { describe, expect, it } from 'vitest';
import { isValidRank, rankBetween } from '../src/common/rank';

describe('rankBetween', () => {
  it('refuses the known defect case, where no string can fit', () => {
    // It used to return "a0i", which sorts after the upper bound.
    expect(() => rankBetween('a', 'a0')).toThrow('nothing sorts between');
    expect(() => rankBetween('a', 'a000')).toThrow('nothing sorts between');
    expect(() => rankBetween('', '0')).toThrow('nothing sorts between');
    expect(() => rankBetween('a0', 'a00')).toThrow('nothing sorts between');
  });

  it('still finds room near an upper bound with trailing zeros, when room exists', () => {
    for (const [a, b] of [['a', 'a01'], ['a', 'a10'], ['a0', 'a10'], ['9', 'a0']]) {
      const r = rankBetween(a, b);
      expect(a < r && r < b, `${a} < ${r} < ${b}`).toBe(true);
    }
  });

  it('refuses misordered bounds and foreign characters', () => {
    expect(() => rankBetween('b', 'a')).toThrow('not before');
    expect(() => rankBetween('a', 'a')).toThrow('not before');
    expect(() => rankBetween('A', 'b')).toThrow('outside');
    expect(() => rankBetween('a', 'b-')).toThrow('outside');
  });

  it('handles open ends', () => {
    expect(isValidRank(rankBetween())).toBe(true);
    expect(rankBetween('', 'a') < 'a').toBe(true);
    expect(rankBetween('z') > 'z').toBe(true);
    expect(rankBetween('zzz') > 'zzz').toBe(true);
    expect(rankBetween('', '1') < '1').toBe(true);
  });

  it('holds its ordering across many random valid and arbitrary bounds', () => {
    const chars = '0123456789abcdefghijklmnopqrstuvwxyz';
    let seed = 42;
    const next = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
    const word = () => Array.from({ length: 1 + next(5) }, () => chars[next(next(2) ? 3 : 36)]).join('');
    let checked = 0;
    for (let i = 0; i < 20000; i++) {
      const [a, b] = [word(), word()].sort();
      if (a === b || (b.startsWith(a) && /^0+$/.test(b.slice(a.length)))) continue;
      const r = rankBetween(a, b);
      expect(a < r && r < b, `${a} < ${r} < ${b}`).toBe(true);
      expect(isValidRank(r)).toBe(true);
      checked++;
    }
    expect(checked).toBeGreaterThan(10000);
  });

  it('keeps inserting at one spot without running out', () => {
    let lo = rankBetween();
    const hi = rankBetween(lo);
    for (let i = 0; i < 500; i++) {
      const r = rankBetween(lo, hi);
      expect(lo < r && r < hi).toBe(true);
      lo = r;
    }
  });
});

describe('isValidRank', () => {
  it('rejects ranks that can leave no room, and foreign characters', () => {
    expect(isValidRank('a')).toBe(true);
    expect(isValidRank('a01')).toBe(true);
    for (const bad of ['', '0', 'a0', 'A', 'a-b']) expect(isValidRank(bad), bad).toBe(false);
  });
});
