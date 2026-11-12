import { RawBuilder, sql } from 'kysely';
import { parseDuration } from '../common/duration';
import { Condition, IqlError, Operator, Pos, Value } from './ast';
import { CustomFieldDef, iqlRuntime } from './runtime';

export type FieldKind = 'reference' | 'user' | 'text' | 'key' | 'date' | 'number' | 'duration' | 'labels' | 'bool' | 'sprint';
export type Ctx = { uid: number };

const SET_OPS: Operator[] = ['=', '!=', 'in', 'not in'];
const EMPTY_OPS: Operator[] = ['is empty', 'is not empty'];
const COMPARE: Operator[] = ['=', '!=', '>', '>=', '<', '<='];

export type FieldDef = {
  name: string;
  aliases: string[];
  kind: FieldKind;
  /** Which operators a person may use; the editor offers exactly these. */
  operators: Operator[];
  sortable: boolean;
  /** Functions that return a value for this field. */
  functions: string[];
  custom?: CustomFieldDef;
};

const FUNCTIONS: Record<string, { returns: string; args: string; description: string }> = {
  currentuser: { returns: 'user', args: '', description: 'The signed-in user.' },
  membersof: { returns: 'user', args: '"group name"', description: 'Everyone in a user group.' },
  now: { returns: 'date', args: '', description: 'The current moment.' },
  startofday: { returns: 'date', args: '["offset"]', description: 'Midnight today in your time zone; an offset such as "-1d" moves it.' },
  endofday: { returns: 'date', args: '["offset"]', description: 'The last moment of today in your time zone.' },
  startofweek: { returns: 'date', args: '["offset"]', description: 'Monday 00:00 of this week in your time zone.' },
  endofweek: { returns: 'date', args: '["offset"]', description: 'The last moment of Sunday of this week.' },
  startofmonth: { returns: 'date', args: '["offset"]', description: 'The first day of this month.' },
  endofmonth: { returns: 'date', args: '["offset"]', description: 'The last moment of this month.' },
  opensprints: { returns: 'sprint', args: '', description: 'Future and active sprints.' },
};
export const FUNCTION_LIST = Object.entries(FUNCTIONS).map(([key, f]) => ({
  name: { currentuser: 'currentUser', membersof: 'membersOf', now: 'now', startofday: 'startOfDay', endofday: 'endOfDay', startofweek: 'startOfWeek', endofweek: 'endOfWeek', startofmonth: 'startOfMonth', endofmonth: 'endOfMonth', opensprints: 'openSprints' }[key]!,
  ...f,
}));

/** The history entry a field's changes are recorded under, how its values are written there, and its current value for items never changed. */
const HISTORY: Record<string, { field: string; user?: boolean; current: RawBuilder<unknown> | null }> = {
  status: { field: 'status', current: sql`(SELECT s.name FROM statuses s WHERE s.id = i.status_id)` },
  resolution: { field: 'resolution', current: sql`(SELECT r.name FROM resolutions r WHERE r.id = i.resolution_id)` },
  priority: { field: 'priority', current: sql`(SELECT p.name FROM priorities p WHERE p.id = i.priority_id)` },
  assignee: { field: 'assignee', user: true, current: sql`i.assignee_id::text` },
  reporter: { field: 'reporter', user: true, current: sql`i.reporter_id::text` },
  summary: { field: 'summary', current: sql`i.summary` },
  sprint: { field: 'sprint', current: null },
  due: { field: 'due_date', current: sql`i.due_date::text` },
  start: { field: 'start_date', current: sql`i.start_date::text` },
  storyPoints: { field: 'story_points', current: sql`i.story_points::text` },
};
const HISTORY_OPS: Operator[] = ['was', 'was not', 'was in', 'was not in', 'changed'];
const withHistory = (def: FieldDef, ops: Operator[]): Operator[] => (HISTORY[def.name] ? [...ops, ...HISTORY_OPS] : ops);
const DATE_WORDS = ['now', 'startOfDay', 'endOfDay', 'startOfWeek', 'endOfWeek', 'startOfMonth', 'endOfMonth'];

const std = (name: string, aliases: string[], kind: FieldKind, operators: Operator[], sortable: boolean, functions: string[] = []): FieldDef => ({ name, aliases, kind, operators: withHistory({ name } as FieldDef, operators), sortable, functions });

export const STANDARD_FIELDS: FieldDef[] = [
  std('key', ['issuekey', 'id'], 'key', SET_OPS, true),
  std('summary', [], 'text', ['~', '!~', '=', '!='], true),
  std('description', [], 'text', ['~', '!~', ...EMPTY_OPS], false),
  std('text', [], 'text', ['~', '!~'], false),
  std('comment', [], 'text', ['~', '!~'], false),
  std('type', ['issuetype', 'worktype'], 'reference', SET_OPS, true),
  std('status', [], 'reference', SET_OPS, true),
  std('statusCategory', [], 'reference', SET_OPS, false),
  std('resolution', [], 'reference', [...SET_OPS, ...EMPTY_OPS], true),
  std('priority', [], 'reference', [...SET_OPS, ...EMPTY_OPS], true),
  std('assignee', [], 'user', [...SET_OPS, ...EMPTY_OPS], true, ['currentUser', 'membersOf']),
  std('reporter', [], 'user', [...SET_OPS, ...EMPTY_OPS], true, ['currentUser', 'membersOf']),
  std('creator', [], 'user', SET_OPS, false, ['currentUser', 'membersOf']),
  std('watcher', [], 'user', [...SET_OPS, ...EMPTY_OPS], false, ['currentUser', 'membersOf']),
  std('labels', ['label'], 'labels', [...SET_OPS, ...EMPTY_OPS], false),
  std('component', ['components'], 'reference', [...SET_OPS, ...EMPTY_OPS], false),
  std('fixVersion', [], 'reference', [...SET_OPS, ...EMPTY_OPS], false),
  std('affectedVersion', ['affectsVersion'], 'reference', [...SET_OPS, ...EMPTY_OPS], false),
  std('space', ['project'], 'reference', SET_OPS, true),
  std('parent', [], 'key', [...SET_OPS, ...EMPTY_OPS], false),
  std('epic', [], 'key', [...SET_OPS, ...EMPTY_OPS], false),
  std('sprint', [], 'sprint', [...SET_OPS, ...EMPTY_OPS], false, ['openSprints']),
  std('created', ['createdDate'], 'date', COMPARE, true, ['now', 'startOfDay', 'endOfDay', 'startOfWeek', 'endOfWeek', 'startOfMonth', 'endOfMonth']),
  std('updated', ['updatedDate'], 'date', COMPARE, true, ['now', 'startOfDay', 'endOfDay', 'startOfWeek', 'endOfWeek', 'startOfMonth', 'endOfMonth']),
  std('resolved', ['resolutionDate'], 'date', [...COMPARE, ...EMPTY_OPS], true, ['now', 'startOfDay', 'endOfDay', 'startOfWeek', 'endOfWeek', 'startOfMonth', 'endOfMonth']),
  std('due', ['dueDate'], 'date', [...COMPARE, ...EMPTY_OPS], true, ['now', 'startOfDay', 'endOfDay', 'startOfWeek', 'endOfWeek', 'startOfMonth', 'endOfMonth']),
  std('start', ['startDate'], 'date', [...COMPARE, ...EMPTY_OPS], true, ['now', 'startOfDay', 'endOfDay', 'startOfWeek', 'endOfWeek', 'startOfMonth', 'endOfMonth']),
  std('storyPoints', ['story points'], 'number', [...COMPARE, ...EMPTY_OPS], true),
  std('originalEstimate', ['original estimate'], 'duration', [...COMPARE, ...EMPTY_OPS], true),
  std('remainingEstimate', ['remaining estimate'], 'duration', [...COMPARE, ...EMPTY_OPS], true),
  std('timeSpent', ['time spent'], 'duration', COMPARE, true),
  std('flagged', [], 'bool', ['=', '!='], false),
  std('rank', [], 'key', [], true),
];

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, '');

export function customToField(c: CustomFieldDef): FieldDef {
  const kindOf: Record<CustomFieldDef['type'], FieldKind> = { text: 'text', paragraph: 'text', number: 'number', date: 'date', datetime: 'date', select: 'reference', multiselect: 'reference', checkbox: 'bool', user: 'user', url: 'text', labels: 'labels' };
  const kind = kindOf[c.type];
  const operators: Operator[] =
    kind === 'text' ? ['~', '!~', '=', '!=', ...EMPTY_OPS] : kind === 'number' || kind === 'date' ? [...COMPARE, ...EMPTY_OPS] : kind === 'bool' ? ['=', '!='] : [...SET_OPS, ...EMPTY_OPS];
  return { name: c.name, aliases: [], kind, operators, sortable: ['text', 'paragraph', 'number', 'date', 'datetime', 'select', 'url'].includes(c.type), functions: kind === 'user' ? ['currentUser', 'membersOf'] : [], custom: c };
}

export function allFields(): FieldDef[] {
  return [...STANDARD_FIELDS, ...iqlRuntime.customFields.map(customToField)];
}

export function findField(name: string, pos: Pos): FieldDef {
  const key = norm(name);
  const found = allFields().find((f) => norm(f.name) === key || f.aliases.some((a) => norm(a) === key));
  if (!found) throw IqlError.at(pos, `Field '${name}' doesn't exist.`);
  return found;
}

// ---------- Values ----------

const text = (v: Value) => (v.kind === 'func' ? v.name : v.text);
const lowerAll = (vs: string[]) => vs.map((s) => s.toLowerCase());
const likeEscape = (s: string) => s.replace(/[\\%_]/g, '\\$&');
const STRIPPED = sql`regexp_replace(coalesce(i.description, ''), '<[^>]+>', ' ', 'g')`;
const isEmptyWord = (v: Value) => v.kind === 'word' && /^(empty|null)$/i.test(v.text);

function funcName(v: Value, field: FieldDef): string {
  if (v.kind !== 'func') return '';
  const key = v.name.toLowerCase();
  const canonical = FUNCTION_LIST.find((f) => f.name.toLowerCase() === key);
  if (!canonical) throw IqlError.at(v.pos, `Function '${v.name}' doesn't exist.`);
  if (!field.functions.some((f) => f.toLowerCase() === key)) throw IqlError.at(v.pos, `The function ${canonical.name}() can't be used with ${field.name}.`);
  return key;
}

/** SQL naming the user ids a user-valued condition refers to. */
function userIds(values: Value[], field: FieldDef, ctx: Ctx): RawBuilder<number> {
  const names: string[] = [];
  const groups: string[] = [];
  let me = false;
  for (const v of values) {
    const fn = funcName(v, field);
    if (fn === 'currentuser') me = true;
    else if (fn === 'membersof') {
      if (v.kind === 'func' && v.args.length !== 1) throw IqlError.at(v.pos, 'membersOf() takes one group name, such as membersOf("QA team").');
      groups.push((v as Extract<Value, { kind: 'func' }>).args[0]);
    } else names.push(text(v));
  }
  const n = lowerAll(names);
  return sql<number>`(SELECT u.id FROM users u WHERE u.deleted_at IS NULL AND (
      lower(u.username) = ANY(${n}::text[]) OR lower(u.name) = ANY(${n}::text[]) OR lower(u.email) = ANY(${n}::text[])
      OR (${me}::boolean AND u.id = ${ctx.uid}::int)
      OR u.id IN (SELECT m.user_id FROM user_group_members m JOIN user_groups g ON g.id = m.group_id WHERE g.deleted_at IS NULL AND lower(g.name) = ANY(${lowerAll(groups)}::text[]))))`;
}

/** The negative form of a positive set test, which also keeps items that have no value at all. */
const negate = (positive: RawBuilder<boolean>) => sql<boolean>`NOT coalesce(${positive}, false)`;
const isNegative = (op: Operator) => op === '!=' || op === 'not in';

function relative(word: string): { n: number; unit: string } | null {
  const m = /^([+-]?\d+)([mhdwMy])$/.exec(word);
  return m ? { n: Number(m[1]), unit: m[2] } : null;
}
function intervalOf(n: number, unit: string): RawBuilder<unknown> {
  const u = { m: 'minute', h: 'hour', d: 'day', w: 'week', M: 'month', y: 'year' }[unit]!;
  return sql`(${n}::int * ${sql.raw(`interval '1 ${u}'`)})`;
}

type Instant = { ts: RawBuilder<unknown>; day: boolean };

function tz(ctx: Ctx): RawBuilder<string> {
  return sql<string>`(SELECT time_zone FROM users WHERE id = ${ctx.uid}::int)`;
}

function instant(v: Value, field: FieldDef, ctx: Ctx): Instant {
  const zone = tz(ctx);
  if (v.kind === 'func') {
    const fn = funcName(v, field);
    if (v.args.length > 1) throw IqlError.at(v.pos, `${v.name}() takes at most one offset argument, such as "-1d".`);
    const offset = v.args[0];
    let shift: RawBuilder<unknown> = sql`interval '0'`;
    if (offset !== undefined) {
      const r = relative(offset.replace(/^\+/, '+'));
      if (!r) throw IqlError.at(v.pos, `'${offset}' is not an offset. Use something like "-1d", "+2w" or "1M".`);
      shift = intervalOf(r.n, r.unit);
    }
    if (fn === 'now') return { ts: sql`now()`, day: false };
    const unit = fn.includes('week') ? 'week' : fn.includes('month') ? 'month' : 'day';
    const start = sql`(date_trunc(${unit}, now() AT TIME ZONE ${zone}) + ${shift})`;
    if (fn.startsWith('start')) return { ts: sql`(${start} AT TIME ZONE ${zone})`, day: false };
    return { ts: sql`((${start} + ${sql.raw(`interval '1 ${unit}'`)} - interval '1 millisecond') AT TIME ZONE ${zone})`, day: false };
  }
  const word = v.text.trim();
  const rel = relative(word);
  if (rel) return { ts: sql`(now() + ${intervalOf(rel.n, rel.unit)})`, day: false };
  if (/^\d{4}-\d{2}-\d{2}$/.test(word)) {
    if (Number.isNaN(Date.parse(`${word}T00:00:00Z`)) || new Date(`${word}T00:00:00Z`).toISOString().slice(0, 10) !== word) throw IqlError.at(v.pos, `'${word}' is not a date.`);
    return { ts: sql`(${word}::date::timestamp AT TIME ZONE ${zone})`, day: true };
  }
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}$/.test(word)) return { ts: sql`(${word.replace(' ', 'T')}::timestamp AT TIME ZONE ${zone})`, day: false };
  throw IqlError.at(v.pos, `'${word}' is not a date. Use 2026-10-30, 2026-10-30 14:00, -7d or a function such as startOfWeek().`);
}

const CMP: Record<string, string> = { '=': '=', '!=': '<>', '>': '>', '>=': '>=', '<': '<', '<=': '<=' };

function compareTimestamp(col: RawBuilder<unknown>, op: Operator, at: Instant): RawBuilder<boolean> {
  const day = sql`${at.ts}`;
  const next = sql`(${at.ts} + interval '1 day')`;
  if (!at.day) return sql<boolean>`${col} ${sql.raw(CMP[op])} ${day}`;
  // A date without a time means the whole day in the person's time zone.
  switch (op) {
    case '=': return sql<boolean>`(${col} >= ${day} AND ${col} < ${next})`;
    case '!=': return sql<boolean>`(${col} < ${day} OR ${col} >= ${next})`;
    case '>': return sql<boolean>`${col} >= ${next}`;
    case '>=': return sql<boolean>`${col} >= ${day}`;
    case '<': return sql<boolean>`${col} < ${day}`;
    default: return sql<boolean>`${col} < ${next}`;
  }
}

function compareDate(col: RawBuilder<unknown>, op: Operator, at: Instant, ctx: Ctx): RawBuilder<boolean> {
  return sql<boolean>`${col} ${sql.raw(CMP[op])} (${at.ts} AT TIME ZONE ${tz(ctx)})::date`;
}

function numberOf(v: Value): number {
  const t = text(v);
  if (v.kind === 'func' || !/^-?\d+(\.\d+)?$/.test(t)) throw IqlError.at(v.pos, `'${t}' is not a number.`);
  return Number(t);
}
function minutesOf(v: Value): number {
  if (v.kind === 'func') throw IqlError.at(v.pos, 'expected a duration such as "2h 30m".');
  try {
    return parseDuration(v.text, iqlRuntime.time);
  } catch {
    throw IqlError.at(v.pos, `'${v.text}' is not a duration. Use a format like "2w 4d 6h 45m".`);
  }
}

// ---------- Per field ----------

type Named = { positive: RawBuilder<boolean> };

function referenceMatch(def: FieldDef, vals: string[]): RawBuilder<boolean> {
  const l = lowerAll(vals);
  switch (def.name) {
    case 'type': return sql<boolean>`i.type_id IN (SELECT id FROM work_types WHERE lower(name) = ANY(${l}::text[]))`;
    case 'status': return sql<boolean>`i.status_id IN (SELECT id FROM statuses WHERE lower(name) = ANY(${l}::text[]))`;
    case 'statusCategory': {
      const cats = l.map((c) => c.replace(/\s+/g, '').replace('todo', 'todo').replace('inprogress', 'in_progress'));
      return sql<boolean>`i.status_id IN (SELECT id FROM statuses WHERE category = ANY(${cats}::text[]))`;
    }
    case 'resolution': return sql<boolean>`i.resolution_id IN (SELECT id FROM resolutions WHERE lower(name) = ANY(${l}::text[]))`;
    case 'priority': return sql<boolean>`i.priority_id IN (SELECT id FROM priorities WHERE lower(name) = ANY(${l}::text[]))`;
    case 'component': return sql<boolean>`EXISTS (SELECT 1 FROM item_components ic JOIN components c ON c.id = ic.component_id WHERE ic.work_item_id = i.id AND lower(c.name) = ANY(${l}::text[]))`;
    case 'fixVersion': return sql<boolean>`EXISTS (SELECT 1 FROM item_versions iv JOIN versions v ON v.id = iv.version_id WHERE iv.work_item_id = i.id AND iv.kind = 'fix' AND lower(v.name) = ANY(${l}::text[]))`;
    case 'affectedVersion': return sql<boolean>`EXISTS (SELECT 1 FROM item_versions iv JOIN versions v ON v.id = iv.version_id WHERE iv.work_item_id = i.id AND iv.kind = 'affects' AND lower(v.name) = ANY(${l}::text[]))`;
    case 'space': return sql<boolean>`i.space_id IN (SELECT id FROM spaces WHERE lower(key) = ANY(${l}::text[]) OR lower(name) = ANY(${l}::text[]))`;
    default: return sql<boolean>`false`;
  }
}

function emptyTest(def: FieldDef): RawBuilder<boolean> {
  switch (def.name) {
    case 'resolution': return sql<boolean>`i.resolution_id IS NULL`;
    case 'priority': return sql<boolean>`i.priority_id IS NULL`;
    case 'component': return sql<boolean>`NOT EXISTS (SELECT 1 FROM item_components ic WHERE ic.work_item_id = i.id)`;
    case 'fixVersion': return sql<boolean>`NOT EXISTS (SELECT 1 FROM item_versions iv WHERE iv.work_item_id = i.id AND iv.kind = 'fix')`;
    case 'affectedVersion': return sql<boolean>`NOT EXISTS (SELECT 1 FROM item_versions iv WHERE iv.work_item_id = i.id AND iv.kind = 'affects')`;
    case 'labels': return sql<boolean>`cardinality(i.labels) = 0`;
    case 'assignee': return sql<boolean>`i.assignee_id IS NULL`;
    case 'reporter': return sql<boolean>`i.reporter_id IS NULL`;
    case 'watcher': return sql<boolean>`NOT EXISTS (SELECT 1 FROM watchers w WHERE w.work_item_id = i.id)`;
    case 'parent': return sql<boolean>`i.parent_id IS NULL`;
    case 'epic': return sql<boolean>`NOT EXISTS (SELECT 1 FROM work_items p WHERE p.id = i.parent_id AND (p.type_id IN (SELECT id FROM work_types WHERE level = 1) OR p.parent_id IS NOT NULL))`;
    case 'sprint': return sql<boolean>`NOT EXISTS (SELECT 1 FROM sprint_items si JOIN sprints sp ON sp.id = si.sprint_id WHERE si.removed_at IS NULL AND sp.deleted_at IS NULL AND (si.work_item_id = i.id OR si.work_item_id = i.parent_id))`;
    case 'description': return sql<boolean>`${STRIPPED} !~ '\\S'`;
    case 'resolved': return sql<boolean>`i.resolved_at IS NULL`;
    case 'due': return sql<boolean>`i.due_date IS NULL`;
    case 'start': return sql<boolean>`i.start_date IS NULL`;
    case 'storyPoints': return sql<boolean>`i.story_points IS NULL`;
    case 'originalEstimate': return sql<boolean>`i.original_estimate_min IS NULL`;
    case 'remainingEstimate': return sql<boolean>`i.remaining_estimate_min IS NULL`;
    default: return sql<boolean>`false`;
  }
}

const COLUMNS: Record<string, string> = {
  created: 'i.created_at', updated: 'i.updated_at', resolved: 'i.resolved_at', due: 'i.due_date', start: 'i.start_date',
  storyPoints: 'i.story_points', originalEstimate: 'i.original_estimate_min', remainingEstimate: 'i.remaining_estimate_min', timeSpent: 'i.time_spent_min',
};

// ---------- WAS and CHANGED (SE-03) ----------

/** A history value, as the person typed it, matched against a column of recorded values. */
function recordedMatch(col: RawBuilder<unknown>, values: Value[], def: FieldDef, ctx: Ctx): RawBuilder<boolean> {
  const h = HISTORY[def.name];
  const parts: RawBuilder<boolean>[] = [];
  const named = values.filter((v) => !isEmptyWord(v) && !(h.user && v.kind === 'func'));
  if (values.some(isEmptyWord)) parts.push(sql<boolean>`${col} IS NULL`);
  if (h.user) {
    const rest = values.filter((v) => !isEmptyWord(v));
    if (rest.length) parts.push(sql<boolean>`(${col} ~ '^[0-9]+$' AND ${col}::int IN ${userIds(rest, def, ctx)})`);
  } else if (named.length) {
    for (const v of named) if (v.kind === 'func') throw IqlError.at(v.pos, `The function ${v.name}() can't be used with ${def.name}.`);
    parts.push(sql<boolean>`lower(${col}) = ANY(${lowerAll(named.map(text))}::text[])`);
  }
  return parts.length ? sql<boolean>`(${sql.join(parts, sql` OR `)})` : sql<boolean>`false`;
}

function historyCondition(c: Condition, def: FieldDef, ctx: Ctx): RawBuilder<boolean> {
  const h = HISTORY[def.name];
  if (!h) throw IqlError.at(c.opPos, `WAS and CHANGED can't be used with ${def.name}. Use them with ${Object.keys(HISTORY).join(', ')}.`);
  const dateField = findField('created', c.fieldPos);
  const when = (v: Value) => instant(v, { ...dateField, functions: DATE_WORDS }, ctx);
  const f = c.history ?? {};
  /** ON means the whole day, whether it is given as a date or a function such as startOfDay(). */
  const onDay = (v: Value) => ({ ...when(v), day: true });
  const people = (vs: Value[]) => userIds(vs, findField('assignee', c.fieldPos), ctx);

  if (c.op === 'changed') {
    const t: RawBuilder<boolean>[] = [sql<boolean>`hh.work_item_id = i.id`, sql<boolean>`hh.field = ${h.field}`];
    if (f.from) t.push(recordedMatch(sql`hh.old_value`, f.from, def, ctx));
    if (f.to) t.push(recordedMatch(sql`hh.new_value`, f.to, def, ctx));
    if (f.by) t.push(sql<boolean>`hh.user_id IN ${people(f.by)}`);
    const at = sql`hh.changed_at`;
    if (f.after) t.push(compareTimestamp(at, '>', when(f.after)));
    if (f.before) t.push(compareTimestamp(at, '<', when(f.before)));
    if (f.on) t.push(compareTimestamp(at, '=', onDay(f.on)));
    if (f.during) {
      t.push(compareTimestamp(at, '>=', when(f.during[0])));
      t.push(compareTimestamp(at, '<=', when(f.during[1])));
    }
    return sql<boolean>`EXISTS (SELECT 1 FROM history hh WHERE ${sql.join(t, sql` AND `)})`;
  }

  // WAS: every period the field held a value. The first runs from creation to the first change, each later one to the next change.
  const periods = sql`(
    (SELECT x.old_value AS v, i.created_at AS s, x.changed_at AS e, i.created_by AS u FROM history x WHERE x.work_item_id = i.id AND x.field = ${h.field} ORDER BY x.changed_at, x.id LIMIT 1)
    UNION ALL
    (SELECT y.new_value, y.changed_at, lead(y.changed_at) OVER (ORDER BY y.changed_at, y.id), y.user_id FROM history y WHERE y.work_item_id = i.id AND y.field = ${h.field}))`;
  const t: RawBuilder<boolean>[] = [recordedMatch(sql`p.v`, c.values, def, ctx)];
  if (f.by) t.push(sql<boolean>`p.u IN ${people(f.by)}`);
  if (f.after) t.push(sql<boolean>`(p.e IS NULL OR ${compareTimestamp(sql`p.e`, '>', when(f.after))})`);
  if (f.before) t.push(compareTimestamp(sql`p.s`, '<', when(f.before)));
  if (f.on) t.push(sql<boolean>`(${compareTimestamp(sql`p.s`, '<=', onDay(f.on))} AND (p.e IS NULL OR ${compareTimestamp(sql`p.e`, '>=', onDay(f.on))}))`);
  if (f.during) t.push(sql<boolean>`(${compareTimestamp(sql`p.s`, '<=', when(f.during[1]))} AND (p.e IS NULL OR ${compareTimestamp(sql`p.e`, '>=', when(f.during[0]))}))`);
  const everHad = sql<boolean>`EXISTS (SELECT 1 FROM ${periods} p WHERE ${sql.join(t, sql` AND `)})`;
  // Never changed: it has held its current value since creation, so time and person filters use that period.
  const untouched = h.current
    ? sql<boolean>`(NOT EXISTS (SELECT 1 FROM history z WHERE z.work_item_id = i.id AND z.field = ${h.field}) AND EXISTS (SELECT 1 FROM (SELECT ${h.current} AS v, i.created_at AS s, NULL::timestamptz AS e, i.created_by AS u) p WHERE ${sql.join(t, sql` AND `)}))`
    : sql<boolean>`false`;
  const had = sql<boolean>`(${everHad} OR ${untouched})`;
  return c.op === 'was not' || c.op === 'was not in' ? sql<boolean>`NOT ${had}` : had;
}

function compileCondition(c: Condition, def: FieldDef, ctx: Ctx): RawBuilder<boolean> {
  if (HISTORY_OPS.includes(c.op)) {
    if (def.custom) throw IqlError.at(c.opPos, `WAS and CHANGED can't be used with ${def.name}.`);
    return historyCondition(c, def, ctx);
  }
  if (!def.operators.includes(c.op)) {
    const names: Record<string, string> = { 'is empty': 'IS EMPTY', 'is not empty': 'IS NOT EMPTY', in: 'IN', 'not in': 'NOT IN' };
    const op = names[c.op] ?? c.op;
    throw IqlError.at(c.opPos, `The operator ${op} can't be used with ${def.name}.`);
  }
  // "= EMPTY" and "!= EMPTY" read as IS EMPTY and IS NOT EMPTY.
  let op = c.op;
  let values = c.values;
  if (values.length === 1 && isEmptyWord(values[0]) && (op === '=' || op === '!=')) {
    if (!def.operators.includes('is empty')) throw IqlError.at(values[0].pos, `${def.name} can't be empty.`);
    op = op === '=' ? 'is empty' : 'is not empty';
    values = [];
  }
  if (op === 'is empty' || op === 'is not empty') {
    const empty = def.custom ? customEmpty(def.custom) : emptyTest(def);
    return op === 'is empty' ? empty : sql<boolean>`NOT (${empty})`;
  }

  if (def.custom) return customCondition(c, op, values, def, ctx);
  const strings = () => values.map((v) => {
    if (v.kind === 'func') throw IqlError.at(v.pos, `The function ${v.name}() can't be used with ${def.name}.`);
    return v.text;
  });
  const neg = isNegative(op);
  const wrap = (positive: RawBuilder<boolean>) => (neg ? negate(positive) : positive);

  switch (def.kind) {
    case 'reference': return wrap(referenceMatch(def, strings()));
    case 'labels': {
      const l = lowerAll(strings());
      return wrap(sql<boolean>`EXISTS (SELECT 1 FROM unnest(i.labels) lb WHERE lower(lb) = ANY(${l}::text[]))`);
    }
    case 'user': {
      const ids = userIds(values, def, ctx);
      const col = { assignee: sql`i.assignee_id`, reporter: sql`i.reporter_id`, creator: sql`i.created_by` }[def.name];
      if (def.name === 'watcher') return wrap(sql<boolean>`i.id IN (SELECT work_item_id FROM watchers WHERE user_id IN ${ids})`);
      return wrap(sql<boolean>`${col} IN ${ids}`);
    }
    case 'key': {
      const keys = strings().map((k) => k.toUpperCase());
      if (def.name === 'key') return wrap(sql<boolean>`(i.key = ANY(${keys}::text[]) OR i.id IN (SELECT work_item_id FROM old_keys WHERE key = ANY(${keys}::text[])))`);
      if (def.name === 'parent') return wrap(sql<boolean>`i.parent_id IN (SELECT id FROM work_items WHERE key = ANY(${keys}::text[]))`);
      // epic: the item's parent is the epic, or its parent's parent is.
      return wrap(sql<boolean>`(i.parent_id IN (SELECT id FROM work_items WHERE key = ANY(${keys}::text[]))
        OR i.parent_id IN (SELECT id FROM work_items WHERE parent_id IN (SELECT id FROM work_items WHERE key = ANY(${keys}::text[]))))`);
    }
    case 'sprint': {
      const names: string[] = [];
      const ids: number[] = [];
      let open = false;
      for (const v of values) {
        if (funcName(v, def) === 'opensprints') open = true;
        else if (/^\d+$/.test(text(v))) ids.push(Number(text(v)));
        else names.push(text(v));
      }
      const member = sql<boolean>`EXISTS (SELECT 1 FROM sprint_items si JOIN sprints sp ON sp.id = si.sprint_id
        WHERE si.removed_at IS NULL AND sp.deleted_at IS NULL AND (si.work_item_id = i.id OR si.work_item_id = i.parent_id)
          AND (lower(sp.name) = ANY(${lowerAll(names)}::text[]) OR sp.id = ANY(${ids}::int[]) OR (${open}::boolean AND sp.state IN ('future', 'active'))))`;
      return wrap(member);
    }
    case 'text': {
      if (op === '=' || op === '!=') {
        const eq = sql<boolean>`lower(i.summary) = lower(${strings()[0]})`;
        return op === '=' ? eq : negate(eq);
      }
      const like = `%${likeEscape(strings()[0])}%`;
      const match =
        def.name === 'summary' ? sql<boolean>`i.summary ILIKE ${like}`
        : def.name === 'description' ? sql<boolean>`${STRIPPED} ILIKE ${like}`
        : def.name === 'comment' ? sql<boolean>`EXISTS (SELECT 1 FROM comments cm WHERE cm.work_item_id = i.id AND cm.deleted_at IS NULL AND regexp_replace(cm.body, '<[^>]+>', ' ', 'g') ILIKE ${like})`
        : sql<boolean>`(i.summary ILIKE ${like} OR ${STRIPPED} ILIKE ${like} OR i.key ILIKE ${like}
            OR EXISTS (SELECT 1 FROM comments cm WHERE cm.work_item_id = i.id AND cm.deleted_at IS NULL AND regexp_replace(cm.body, '<[^>]+>', ' ', 'g') ILIKE ${like}))`;
      return op === '!~' ? negate(match) : match;
    }
    case 'date': {
      const at = instant(values[0], def, ctx);
      const col = sql.raw(COLUMNS[def.name]);
      if (def.name === 'due' || def.name === 'start') return compareDate(col, op, at, ctx);
      return compareTimestamp(col, op, at);
    }
    case 'number': return sql<boolean>`${sql.raw(COLUMNS[def.name])} ${sql.raw(CMP[op])} ${numberOf(values[0])}::numeric`;
    case 'duration': return sql<boolean>`${sql.raw(COLUMNS[def.name])} ${sql.raw(CMP[op])} ${minutesOf(values[0])}::int`;
    case 'bool': {
      const t = text(values[0]).toLowerCase();
      if (!['true', 'false', 'yes', 'no'].includes(t)) throw IqlError.at(values[0].pos, `'${text(values[0])}' is not true or false.`);
      const on = t === 'true' || t === 'yes';
      const flag = sql<boolean>`i.flagged = ${on}::boolean`;
      return op === '=' ? flag : negate(flag);
    }
    default: throw IqlError.at(c.fieldPos, `${def.name} can't be searched.`);
  }
}

// ---------- Custom fields (WI-03) ----------
// Values are jsonb in custom_field_values: text as a string, number as a number, date as "YYYY-MM-DD", datetime as an ISO
// instant, select as an option id, multiselect as option ids, checkbox as a boolean, user as a user id, labels as strings.

const cv = (id: number) => sql`(SELECT v.value FROM custom_field_values v WHERE v.work_item_id = i.id AND v.field_id = ${id}::int)`;
const cvText = (id: number) => sql`(${cv(id)} #>> '{}')`;

function customCondition(c: Condition, op: Operator, values: Value[], def: FieldDef, ctx: Ctx): RawBuilder<boolean> {
  const f = def.custom!;
  const neg = isNegative(op);
  const wrap = (positive: RawBuilder<boolean>) => (neg ? negate(positive) : positive);
  const strings = () => values.map((v) => {
    if (v.kind === 'func') throw IqlError.at(v.pos, `The function ${v.name}() can't be used with ${def.name}.`);
    return v.text;
  });
  switch (f.type) {
    case 'text':
    case 'paragraph':
    case 'url': {
      if (op === '=' || op === '!=') {
        const eq = sql<boolean>`lower(${cvText(f.id)}) = lower(${strings()[0]})`;
        return op === '=' ? eq : negate(eq);
      }
      const match = sql<boolean>`${cvText(f.id)} ILIKE ${`%${likeEscape(strings()[0])}%`}`;
      return op === '!~' ? negate(match) : match;
    }
    case 'number': return sql<boolean>`(${cvText(f.id)})::numeric ${sql.raw(CMP[op])} ${numberOf(values[0])}::numeric`;
    case 'date': {
      const at = instant(values[0], def, ctx);
      return compareDate(sql`(${cvText(f.id)})::date`, op, at, ctx);
    }
    case 'datetime': return compareTimestamp(sql`(${cvText(f.id)})::timestamptz`, op, instant(values[0], def, ctx));
    case 'select': {
      const names = lowerAll(strings());
      const ids = sql`(SELECT (o->>'id')::int FROM custom_fields cf, jsonb_array_elements(cf.options) o WHERE cf.id = ${f.id}::int AND lower(o->>'name') = ANY(${names}::text[]))`;
      return wrap(sql<boolean>`(${cvText(f.id)})::int IN ${ids}`);
    }
    case 'multiselect': {
      const names = lowerAll(strings());
      const ids = sql`(SELECT (o->>'id')::int FROM custom_fields cf, jsonb_array_elements(cf.options) o WHERE cf.id = ${f.id}::int AND lower(o->>'name') = ANY(${names}::text[]))`;
      return wrap(sql<boolean>`EXISTS (SELECT 1 FROM jsonb_array_elements_text(coalesce(${cv(f.id)}, '[]'::jsonb)) e WHERE e::int IN ${ids})`);
    }
    case 'checkbox': {
      const t = text(values[0]).toLowerCase();
      if (!['true', 'false', 'yes', 'no'].includes(t)) throw IqlError.at(values[0].pos, `'${text(values[0])}' is not true or false.`);
      const on = t === 'true' || t === 'yes';
      const match = sql<boolean>`coalesce((${cvText(f.id)})::boolean, false) = ${on}::boolean`;
      return op === '=' ? match : negate(match);
    }
    case 'user': return wrap(sql<boolean>`(${cvText(f.id)})::int IN ${userIds(values, def, ctx)}`);
    case 'labels': return wrap(sql<boolean>`EXISTS (SELECT 1 FROM jsonb_array_elements_text(coalesce(${cv(f.id)}, '[]'::jsonb)) e WHERE lower(e) = ANY(${lowerAll(strings())}::text[]))`);
  }
  throw IqlError.at(c.fieldPos, `${def.name} can't be searched.`);
}

function customEmpty(f: CustomFieldDef): RawBuilder<boolean> {
  const v = cv(f.id);
  return sql<boolean>`(${v} IS NULL OR ${v} = 'null'::jsonb OR ${v} = '""'::jsonb OR ${v} = '[]'::jsonb${f.type === 'checkbox' ? sql` OR ${v} = 'false'::jsonb` : sql``})`;
}

function customSort(f: CustomFieldDef): RawBuilder<unknown> {
  switch (f.type) {
    case 'number': return sql`(${cvText(f.id)})::numeric`;
    case 'date': return sql`(${cvText(f.id)})::date`;
    case 'datetime': return sql`(${cvText(f.id)})::timestamptz`;
    case 'select': return sql`(SELECT lower(o->>'name') FROM custom_fields cf, jsonb_array_elements(cf.options) o WHERE cf.id = ${f.id}::int AND (o->>'id')::int = (${cvText(f.id)})::int)`;
    default: return sql`lower(${cvText(f.id)})`;
  }
}

export { compileCondition };

// ---------- Sorting ----------

export function sortExpression(def: FieldDef): RawBuilder<unknown> {
  if (def.custom) return customSort(def.custom);
  switch (def.name) {
    case 'key': return sql`(SELECT sp.key FROM spaces sp WHERE sp.id = i.space_id) || lpad(i.number::text, 9, '0')`;
    case 'summary': return sql`lower(i.summary)`;
    case 'type': return sql`(SELECT name FROM work_types WHERE id = i.type_id)`;
    case 'status': return sql`(SELECT CASE category WHEN 'todo' THEN '0' WHEN 'in_progress' THEN '1' ELSE '2' END || lower(name) FROM statuses WHERE id = i.status_id)`;
    case 'resolution': return sql`(SELECT position FROM resolutions WHERE id = i.resolution_id)`;
    // Position 0 is the highest, so the negative makes DESC mean highest first.
    case 'priority': return sql`(SELECT -position FROM priorities WHERE id = i.priority_id)`;
    case 'assignee': return sql`(SELECT lower(name) FROM users WHERE id = i.assignee_id)`;
    case 'reporter': return sql`(SELECT lower(name) FROM users WHERE id = i.reporter_id)`;
    case 'space': return sql`(SELECT lower(name) FROM spaces WHERE id = i.space_id)`;
    case 'rank': return sql`i.rank COLLATE "C"`;
    default: return COLUMNS[def.name] ? sql.raw(COLUMNS[def.name]) : sql`i.id`;
  }
}
