/**
 * Replaying history (BE-16). A report asks what an item looked like at a moment: was it in the sprint, what was its
 * status, what was its estimate. History gives the changes; these helpers turn them into answers.
 */

/** A value that holds from `at` until the next step. The first step's `at` is -Infinity: the value from creation. */
export type Step<T> = { at: number; v: T };
export type Span = { from: number; to: number };

export function stepsOf<T>(initial: T, changes: { at: number; v: T }[]): Step<T>[] {
  return [{ at: -Infinity, v: initial }, ...[...changes].sort((a, b) => a.at - b.at)];
}

export function valueAt<T>(steps: Step<T>[], t: number): T {
  let v = steps[0].v;
  for (const s of steps) {
    if (s.at <= t) v = s.v;
    else break;
  }
  return v;
}

/** The moments at which the value became `match`-ing after not matching (for "when was it done"). */
export function enteredAt<T>(steps: Step<T>[], match: (v: T) => boolean): number[] {
  const out: number[] = [];
  let was = match(steps[0].v);
  for (const s of steps.slice(1)) {
    const now = match(s.v);
    if (now && !was) out.push(s.at);
    was = now;
  }
  return out;
}

export const inSpans = (spans: Span[], t: number): boolean => spans.some((s) => s.from <= t && t < s.to);
/** Inclusive of the moment a span ended: used at the very end of a sprint, where items moved on at completion still count as having been in it. */
export const inSpansInclusive = (spans: Span[], t: number): boolean => spans.some((s) => s.from <= t && t <= s.to);

export type Fact = {
  id: number;
  key: string;
  summary: string;
  /** When the item belonged to the thing being reported on (a sprint, an epic, a version). */
  spans: Span[];
  /** Status ids over time; null before the first known status. */
  status: Step<number | null>[];
  /** The report's estimate over time: story points, minutes, a custom number, or 1 for counting. */
  estimate: Step<number>[];
};

export type Snapshot = { members: Fact[]; scope: number; done: number; doneKeys: string[]; remainingKeys: string[]; memberKeys: string[] };

export function snapshot(facts: Fact[], t: number, finalIds: Set<number>, inclusive = false): Snapshot {
  const members = facts.filter((f) => (inclusive ? inSpansInclusive(f.spans, t) : inSpans(f.spans, t)));
  let scope = 0;
  let done = 0;
  const doneKeys: string[] = [];
  const remainingKeys: string[] = [];
  for (const f of members) {
    const e = valueAt(f.estimate, t);
    scope += e;
    const s = valueAt(f.status, t);
    if (s !== null && finalIds.has(s)) {
      done += e;
      doneKeys.push(f.key);
    } else remainingKeys.push(f.key);
  }
  return { members, scope, done, doneKeys, remainingKeys, memberKeys: members.map((m) => m.key) };
}

export const isDoneAt = (f: Fact, t: number, finalIds: Set<number>): boolean => {
  const s = valueAt(f.status, t);
  return s !== null && finalIds.has(s);
};

/** Ideal remaining at the end of each day: the committed amount falling evenly over the working days only (SC-21). */
export function idealRemaining(days: string[], working: (d: string) => boolean, committed: number): Map<string, number> {
  const w = days.filter(working);
  const out = new Map<string, number>();
  let seen = 0;
  for (const d of days) {
    if (working(d)) seen++;
    out.set(d, w.length === 0 ? 0 : round(committed * (1 - seen / w.length)));
  }
  return out;
}

export const round = (n: number): number => Math.round(n * 100) / 100;
