import { RawBuilder, sql } from 'kysely';

/**
 * The Phase 1 subset of the query language (PLAN 5.2): space, type, status, assignee and labels, joined with AND, then
 * an optional ORDER BY Rank. BE-9 replaces this with the full engine; the stored text stays valid.
 */
export type Clause =
  | { field: 'space' | 'type' | 'status' | 'assignee' | 'labels'; op: '=' | '!=' | 'in' | 'not in'; values: string[] }
  | { field: 'assignee' | 'labels'; op: 'empty' | 'not empty' };
export type ParsedFilter = { clauses: Clause[]; order: 'asc' | 'desc' };

export class FilterSyntaxError extends Error {
  constructor(
    readonly line: number,
    readonly column: number,
    detail: string,
  ) {
    super(`Line ${line}, column ${column}: ${detail}`);
  }
}

type Token = { text: string; quoted: boolean; line: number; column: number };

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let line = 1;
  let column = 1;
  let i = 0;
  const advance = () => {
    if (source[i] === '\n') {
      line++;
      column = 1;
    } else column++;
    i++;
  };
  while (i < source.length) {
    const ch = source[i];
    if (/\s/.test(ch)) {
      advance();
      continue;
    }
    const start = { line, column };
    if (ch === '"' || ch === "'") {
      advance();
      let text = '';
      while (i < source.length && source[i] !== ch) {
        text += source[i];
        advance();
      }
      if (i >= source.length) throw new FilterSyntaxError(start.line, start.column, 'the quote is never closed.');
      advance();
      tokens.push({ text, quoted: true, ...start });
    } else if ('(),'.includes(ch)) {
      tokens.push({ text: ch, quoted: false, ...start });
      advance();
    } else if (ch === '!' || ch === '=') {
      let text = ch;
      advance();
      if (source[i] === '=' && ch === '!') {
        text += '=';
        advance();
      }
      if (text === '!') throw new FilterSyntaxError(start.line, start.column, 'expected != here.');
      tokens.push({ text, quoted: false, ...start });
    } else {
      let text = '';
      while (i < source.length && !/[\s(),"'=!]/.test(source[i])) {
        text += source[i];
        advance();
      }
      tokens.push({ text, quoted: false, ...start });
    }
  }
  return tokens;
}

const FIELDS = ['space', 'type', 'status', 'assignee', 'labels'] as const;
const word = (t: Token | undefined, w: string) => !!t && !t.quoted && t.text.toLowerCase() === w;

export function parseFilter(source: string): ParsedFilter {
  const tokens = tokenize(source);
  const end = { line: 1, column: source.length + 1 };
  let p = 0;
  const here = (t?: Token) => t ?? { ...end, text: '', quoted: false };
  const fail = (t: Token | undefined, detail: string): never => {
    const at = here(t);
    throw new FilterSyntaxError(at.line, at.column, detail);
  };
  const value = (): string => {
    const t = tokens[p];
    if (!t || (!t.quoted && ['(', ')', ',', '=', '!='].includes(t.text))) return fail(t, 'expected a value.');
    p++;
    return t.text;
  };

  const clauses: Clause[] = [];
  let order: ParsedFilter['order'] = 'asc';
  if (tokens.length === 0) return fail(undefined, 'expected a field such as space, type, status, assignee or labels.');
  for (;;) {
    if (word(tokens[p], 'order')) break;
    const f = tokens[p];
    const field = FIELDS.find((x) => word(f, x));
    if (!field) return fail(f, 'expected space, type, status, assignee or labels.');
    p++;
    const o = tokens[p];
    if (word(o, 'is')) {
      p++;
      let not = false;
      if (word(tokens[p], 'not')) {
        not = true;
        p++;
      }
      if (!word(tokens[p], 'empty')) return fail(tokens[p], 'expected EMPTY.');
      if (field !== 'assignee' && field !== 'labels') return fail(f, `${field} cannot be empty; use assignee or labels.`);
      p++;
      clauses.push({ field, op: not ? 'not empty' : 'empty' });
    } else if (o && (o.text === '=' || o.text === '!=') && !o.quoted) {
      p++;
      clauses.push({ field, op: o.text, values: [value()] });
    } else if (word(o, 'in') || (word(o, 'not') && word(tokens[p + 1], 'in'))) {
      const negate = word(o, 'not');
      p += negate ? 2 : 1;
      if (tokens[p]?.text !== '(') return fail(tokens[p], 'expected ( after IN.');
      p++;
      const values = [value()];
      while (tokens[p]?.text === ',' && !tokens[p].quoted) {
        p++;
        values.push(value());
      }
      if (tokens[p]?.text !== ')' || tokens[p].quoted) return fail(tokens[p], 'expected ) or a comma.');
      p++;
      clauses.push({ field, op: negate ? 'not in' : 'in', values });
    } else return fail(o, 'expected =, !=, IN, NOT IN or IS EMPTY.');

    if (p >= tokens.length) break;
    if (word(tokens[p], 'and')) {
      p++;
      if (p >= tokens.length) return fail(undefined, 'expected a field after AND.');
      continue;
    }
    if (word(tokens[p], 'order')) break;
    return fail(tokens[p], 'expected AND or ORDER BY.');
  }
  if (p < tokens.length) {
    p++; // ORDER
    if (!word(tokens[p], 'by')) return fail(tokens[p], 'expected BY.');
    p++;
    if (!word(tokens[p], 'rank')) return fail(tokens[p], 'only ORDER BY Rank is available for now.');
    p++;
    if (word(tokens[p], 'asc') || word(tokens[p], 'desc')) order = tokens[p++].text.toLowerCase() as 'asc' | 'desc';
    if (p < tokens.length) return fail(tokens[p], 'nothing may follow ORDER BY Rank.');
  }
  return { clauses, order };
}

/** The same text for every board without a filter of its own: all of the space's work items. */
export function allItemsFilter(spaceKey: string): string {
  return `space = ${spaceKey} ORDER BY Rank ASC`;
}

/** Rejects a filter that names another space, and returns it parsed. Every board is limited to its own space (board-admin.md). */
export function parseBoardFilter(source: string, spaceKey: string): ParsedFilter {
  const parsed = parseFilter(source);
  for (const c of parsed.clauses) {
    if (c.field === 'space' && 'values' in c && c.values.some((v) => v.toUpperCase() !== spaceKey.toUpperCase())) {
      throw new FilterSyntaxError(1, 1, `a board can only show work items of its own space, ${spaceKey}.`);
    }
  }
  return parsed;
}

/** SQL for a work_items row aliased `i`. Always includes the space itself. */
export function filterCondition(parsed: ParsedFilter, spaceId: number, currentUserId: number): RawBuilder<boolean> {
  const parts: RawBuilder<boolean>[] = [sql<boolean>`i.space_id = ${spaceId}::int`];
  for (const c of parsed.clauses) {
    if (c.field === 'space') {
      // Already limited to its own space; the clause can only restate it or exclude it.
      if ('values' in c && (c.op === '!=' || c.op === 'not in')) parts.push(sql<boolean>`false`);
      continue;
    }
    if ('values' in c) {
      const values = c.values.map((v) => v.toLowerCase());
      const negate = c.op === '!=' || c.op === 'not in';
      let match: RawBuilder<boolean>;
      if (c.field === 'type') match = sql<boolean>`i.type_id IN (SELECT id FROM work_types WHERE space_id = ${spaceId}::int AND lower(name) = ANY(${values}::text[]))`;
      else if (c.field === 'status') match = sql<boolean>`i.status_id IN (SELECT id FROM statuses WHERE lower(name) = ANY(${values}::text[]))`;
      else if (c.field === 'assignee') {
        const wantsMe = values.includes('currentuser()');
        match = sql<boolean>`i.assignee_id IN (SELECT id FROM users WHERE lower(username) = ANY(${values}::text[]) OR (${wantsMe}::boolean AND id = ${currentUserId}::int))`;
      } else match = sql<boolean>`EXISTS (SELECT 1 FROM unnest(i.labels) l WHERE lower(l) = ANY(${values}::text[]))`;
      // A negated assignee or label test keeps items that have none, as a person would expect.
      parts.push(negate ? sql<boolean>`NOT coalesce(${match}, false)` : match);
    } else if (c.field === 'assignee') parts.push(c.op === 'empty' ? sql<boolean>`i.assignee_id IS NULL` : sql<boolean>`i.assignee_id IS NOT NULL`);
    else parts.push(c.op === 'empty' ? sql<boolean>`cardinality(i.labels) = 0` : sql<boolean>`cardinality(i.labels) > 0`);
  }
  return sql<boolean>`(${sql.join(parts, sql` AND `)})`;
}
