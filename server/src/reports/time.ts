/** Calendar helpers for reports: days are the viewer's local days (N-TZ), whole-day arithmetic is on plain YYYY-MM-DD strings. */

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    formatters.set(tz, f);
  }
  return f;
}

/** Minutes east of UTC at an instant, in milliseconds. */
function offset(ms: number, tz: string): number {
  const p = Object.fromEntries(formatter(tz).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const local = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
  return local - Math.floor(ms / 1000) * 1000;
}

export function localDate(ms: number, tz: string): string {
  const p = Object.fromEntries(formatter(tz).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The instant a local day begins. */
export function startOfLocalDay(date: string, tz: string): number {
  const guess = Date.parse(`${date}T00:00:00Z`);
  return guess - offset(guess - offset(guess, tz), tz);
}

/** The last millisecond of a local day. */
export function endOfLocalDay(date: string, tz: string): number {
  return startOfLocalDay(addDays(date, 1), tz) - 1;
}

export const isoWeekday = (date: string): number => ((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;

export function eachDay(from: string, to: string): string[] {
  const days: string[] = [];
  for (let d = from; d <= to && days.length < 800; d = addDays(d, 1)) days.push(d);
  return days;
}
