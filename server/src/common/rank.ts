const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';
const TOP = ALPHABET.length;

/**
 * Whether a stored rank leaves room below it for later inserts. Anything arriving from outside, such as seed or
 * import data, must pass: a rank ending in "0" can leave no string between it and its neighbour.
 */
export function isValidRank(rank: string): boolean {
  return /^[0-9a-z]*[1-9a-z]$/.test(rank);
}

/**
 * Returns a string sorting strictly between a and b, in byte order (the rank column is COLLATE "C").
 * An empty bound means open-ended. Results always satisfy isValidRank.
 * Throws if the bounds are misordered or use other characters, or if nothing fits between them: when b is a
 * followed only by zeros ('a' and 'a0'), no such string exists.
 */
export function rankBetween(a = '', b = ''): string {
  for (const bound of [a, b]) {
    if (!/^[0-9a-z]*$/.test(bound)) throw new Error(`rankBetween: "${bound}" has characters outside 0-9a-z`);
  }
  if (b && a >= b) throw new Error(`rankBetween: "${a}" is not before "${b}"`);
  if (b.startsWith(a) && /^0+$/.test(b.slice(a.length))) throw new Error(`rankBetween: nothing sorts between "${a}" and "${b}"`);

  let prefix = '';
  let bounded = !!b;
  for (let i = 0; ; i++) {
    const lo = i < a.length ? ALPHABET.indexOf(a[i]) : 0;
    const hi = bounded && i < b.length ? ALPHABET.indexOf(b[i]) : TOP;
    if (hi - lo > 1) return prefix + ALPHABET[Math.floor((lo + hi) / 2)];
    prefix += ALPHABET[lo];
    if (lo < hi) bounded = false;
  }
}
