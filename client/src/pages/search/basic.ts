/** Basic mode criteria and their query form (search.md 1.2, 2.4). */
export type DateMode = 'any' | '7' | '30' | 'custom';
export interface DateRange { mode: DateMode; from: string | null; to: string | null }
export interface BasicCriteria {
  text: string; spaces: string[]; types: string[]; statuses: string[]; assignees: string[]; mine?: boolean;
  reporters: string[]; priorities: string[]; labels: string[]; fixVersions: string[]; components: string[]; resolutions: string[];
  created: DateRange; updated: DateRange; due: DateRange;
}
export const ANY: DateRange = { mode: 'any', from: null, to: null };
export const EMPTY_BASIC: BasicCriteria = {
  text: '', spaces: [], types: [], statuses: [], assignees: [], reporters: [], priorities: [], labels: [], fixVersions: [], components: [], resolutions: [], created: ANY, updated: ANY, due: ANY,
};

const quote = (v: string) => `"${v.replace(/"/g, '\\"')}"`;
const inList = (field: string, values: string[]) => (values.length === 1 ? `${field} = ${quote(values[0])}` : `${field} IN (${values.map(quote).join(', ')})`);
const isoDaysAgo = (n: number, now: Date) => { const d = new Date(now); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };

function dateClauses(field: string, r: DateRange, now: Date): string[] {
  if (r.mode === 'any') return [];
  if (r.mode === 'custom') return [...(r.from ? [`${field} >= ${quote(r.from)}`] : []), ...(r.to ? [`${field} <= ${quote(r.to)}`] : [])];
  return [`${field} >= ${quote(isoDaysAgo(Number(r.mode), now))}`];
}

/** Assignee values may be "Unassigned" or "Current user". */
export function buildQuery(c: BasicCriteria, now: Date = new Date()): string {
  const parts: string[] = [];
  if (c.text.trim()) parts.push(`text ~ ${quote(c.text.trim())}`);
  const lists: Array<[string, string[]]> = [['space', c.spaces], ['type', c.types], ['status', c.statuses], ['reporter', c.reporters], ['priority', c.priorities], ['labels', c.labels], ['fixVersion', c.fixVersions], ['component', c.components], ['resolution', c.resolutions]];
  for (const [field, values] of lists) if (values.length) parts.push(inList(field, values));
  const people = c.assignees.filter((a) => a !== 'Unassigned' && a !== 'Current user');
  const assignee: string[] = [];
  if (people.length) assignee.push(inList('assignee', people));
  if (c.assignees.includes('Current user') || c.mine) assignee.push('assignee = currentUser()');
  if (c.assignees.includes('Unassigned')) assignee.push('assignee IS EMPTY');
  if (assignee.length) parts.push(assignee.length === 1 ? assignee[0] : `(${assignee.join(' OR ')})`);
  parts.push(...dateClauses('created', c.created, now), ...dateClauses('updated', c.updated, now), ...dateClauses('due', c.due, now));
  return `${parts.join(' AND ')}${parts.length ? ' ' : ''}ORDER BY updated DESC`;
}

/** Splits on a keyword outside quotes and brackets. */
function splitTop(text: string, word: 'AND' | 'OR'): string[] {
  const out: string[] = [];
  let depth = 0; let quoted = false; let start = 0;
  const re = new RegExp(`^\\s${word}\\s`, 'i');
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"' && text[i - 1] !== '\\') quoted = !quoted;
    else if (!quoted && ch === '(') depth += 1;
    else if (!quoted && ch === ')') depth -= 1;
    else if (!quoted && depth === 0 && re.test(text.slice(i, i + word.length + 2))) { out.push(text.slice(start, i)); start = i + word.length + 2; i = start - 1; }
  }
  out.push(text.slice(start));
  return out.map((s) => s.trim()).filter(Boolean);
}
const unquote = (v: string) => v.trim().replace(/^"(.*)"$/s, '$1').replace(/\\"/g, '"');
const values = (v: string): string[] | null => {
  const t = v.trim();
  if (t.startsWith('(') && t.endsWith(')')) return splitList(t.slice(1, -1));
  return t.startsWith('"') || /^[\w.-]+$/.test(t) ? [unquote(t)] : null;
};
function splitList(text: string): string[] {
  const out: string[] = []; let cur = ''; let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '"' && text[i - 1] !== '\\') quoted = !quoted;
    if (ch === ',' && !quoted) { out.push(unquote(cur)); cur = ''; } else cur += ch;
  }
  out.push(unquote(cur));
  return out.filter(Boolean);
}
const FIELD_KEYS: Record<string, keyof BasicCriteria> = { space: 'spaces', type: 'types', status: 'statuses', reporter: 'reporters', priority: 'priorities', labels: 'labels', fixversion: 'fixVersions', component: 'components', resolution: 'resolutions' };

/** The Basic controls for a query, or null when it uses more than they can show. */
export function parseBasic(query: string): BasicCriteria | null {
  const body = query.replace(/\s+ORDER\s+BY\s+[\w.]+(\s+(ASC|DESC))?\s*$/i, '').trim();
  const c: BasicCriteria = { ...EMPTY_BASIC, spaces: [], types: [], statuses: [], assignees: [], reporters: [], priorities: [], labels: [], fixVersions: [], components: [], resolutions: [] };
  if (!body) return c;
  for (const clause of splitTop(body, 'AND')) {
    let m: RegExpMatchArray | null;
    if ((m = clause.match(/^text\s*~\s*(".*")$/is))) { c.text = unquote(m[1]); continue; }
    if ((m = clause.match(/^(space|type|status|reporter|priority|labels|fixVersion|component|resolution)\s*(?:=|IN)\s*(.+)$/is))) {
      const v = values(m[2]); if (!v) return null;
      (c[FIELD_KEYS[m[1].toLowerCase()]] as string[]).push(...v); continue;
    }
    const assignees = clause.startsWith('(') && clause.endsWith(')') ? splitTop(clause.slice(1, -1), 'OR') : [clause];
    if (assignees.every((a) => /^assignee\b/i.test(a))) {
      let ok = true;
      for (const a of assignees) {
        if (/^assignee\s*=\s*currentUser\(\)$/i.test(a)) c.assignees.push('Current user');
        else if (/^assignee\s+IS\s+EMPTY$/i.test(a)) c.assignees.push('Unassigned');
        else if ((m = a.match(/^assignee\s*(?:=|IN)\s*(.+)$/is)) && values(m[1])) c.assignees.push(...(values(m[1]) as string[]));
        else ok = false;
      }
      if (ok) continue;
      return null;
    }
    if ((m = clause.match(/^(created|updated|due)\s*(>=|<=)\s*"(\d{4}-\d{2}-\d{2})"$/i))) {
      const key = m[1].toLowerCase() as 'created' | 'updated' | 'due';
      const r = c[key].mode === 'custom' ? c[key] : { mode: 'custom' as DateMode, from: null, to: null };
      c[key] = m[2] === '>=' ? { ...r, from: m[3] } : { ...r, to: m[3] };
      continue;
    }
    return null;
  }
  return c;
}
