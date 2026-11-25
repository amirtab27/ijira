import type { FieldError } from '../common/api-error';
import { PIE_FIELDS } from '../reports/reports.dto';
import { GADGET_TYPES, GadgetCatalogueItemDto } from './dashboards.dto';

export type GadgetType = (typeof GADGET_TYPES)[number];

const ROWS = [5, 10, 15, 20];
const COLUMNS = ['status', 'assignee', 'priority', 'workType', 'dueDate', 'updated'];
const DAYS = [7, 14, 30, 90];
const GROUPS = ['day', 'week', 'month'];
const PIE_BY = PIE_FIELDS.filter((f) => f !== 'customField');

const setting = (key: string, label: string, kind: string, required: boolean, def: unknown, options: string[] = []) => ({ key, label, kind, required, default: def, options });

/** The first gadgets (P-72). The picker shows exactly this list. */
export const CATALOGUE: GadgetCatalogueItemDto[] = [
  {
    type: 'filter_results', name: 'Filter results', description: 'A list of work items from a saved filter.', category: 'Work items',
    settings: [setting('filterId', 'Filter', 'filter', true, null), setting('columns', 'Columns', 'multiselect', false, ['status', 'assignee', 'priority'], COLUMNS), setting('rows', 'Rows', 'select', false, 10, ROWS.map(String))],
  },
  { type: 'assigned_to_me', name: 'Assigned to me', description: 'Open work items assigned to you.', category: 'Work items', settings: [setting('rows', 'Rows', 'select', false, 10, ROWS.map(String))] },
  {
    type: 'sprint_burndown', name: 'Sprint burndown', description: 'Work left in a sprint, day by day.', category: 'Charts',
    settings: [setting('boardId', 'Board', 'board', true, null), setting('sprintMode', 'Sprint', 'select', false, 'active', ['active', 'specific']), setting('sprintId', 'Specific sprint', 'sprint', false, null)],
  },
  {
    type: 'created_vs_resolved', name: 'Created vs resolved', description: 'Work coming in against work finished.', category: 'Charts',
    settings: [setting('source', 'Source', 'source', true, null), setting('days', 'Period (days)', 'select', false, 30, DAYS.map(String)), setting('groupBy', 'Group by', 'select', false, 'day', GROUPS), setting('cumulative', 'Show cumulative totals', 'boolean', false, false)],
  },
  {
    type: 'pie_chart', name: 'Pie chart', description: 'Work items split by a field.', category: 'Charts',
    settings: [setting('source', 'Source', 'source', true, null), setting('by', 'Group by', 'select', true, 'status', PIE_BY), setting('includeDone', 'Include done work items', 'boolean', false, true)],
  },
  { type: 'recent_activity', name: 'Recent activity', description: 'The latest changes in your spaces.', category: 'Activity', settings: [setting('spaceKeys', 'Spaces', 'spaces', false, []), setting('rows', 'Rows', 'select', false, 10, ROWS.map(String))] },
];

type Source = { type: 'board' | 'filter'; id: number };
const isSource = (v: unknown): v is Source => !!v && typeof v === 'object' && ['board', 'filter'].includes((v as Source).type) && Number.isInteger((v as Source).id) && (v as Source).id > 0;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * Checks a gadget's settings and fills in defaults. `partial` lets required ones be missing (a gadget just added, waiting
 * for its Configure dialog); otherwise each required one is demanded with the message the dialog shows. Unknown keys are refused.
 * Whether a filter or board exists is the caller's check.
 */
export function normaliseSettings(type: GadgetType, input: Record<string, unknown>, partial: boolean): { settings: Record<string, unknown>; errors: FieldError[]; configured: boolean } {
  const spec = CATALOGUE.find((c) => c.type === type)!;
  const errors: FieldError[] = [];
  const out: Record<string, unknown> = {};
  const err = (key: string, message: string) => errors.push({ field: `settings.${key}`, message });
  for (const key of Object.keys(input)) if (!spec.settings.some((s) => s.key === key)) err(key, 'This setting does not exist for this gadget.');
  const given = (key: string) => input[key] !== undefined && input[key] !== null;
  const oneOf = <T>(key: string, allowed: T[], def: T) => {
    if (!given(key)) return (out[key] = def);
    if (!allowed.includes(input[key] as T)) err(key, `Choose one of: ${allowed.join(', ')}.`);
    else out[key] = input[key];
  };
  const bool = (key: string, def: boolean) => {
    if (!given(key)) return (out[key] = def);
    if (typeof input[key] !== 'boolean') err(key, 'Must be true or false.');
    else out[key] = input[key];
  };
  const id = (key: string, message: string, required: boolean) => {
    if (!given(key)) {
      if (required) out[key] = null;
      return;
    }
    if (!Number.isInteger(input[key]) || (input[key] as number) < 1) err(key, message);
    else out[key] = input[key];
  };
  const source = (message: string) => {
    if (!given('source')) return void (out.source = null);
    if (!isSource(input.source)) err('source', message);
    else out.source = { type: input.source.type, id: input.source.id };
  };

  switch (type) {
    case 'filter_results': {
      id('filterId', 'Choose a filter.', true);
      if (!given('columns')) out.columns = ['status', 'assignee', 'priority'];
      else if (!Array.isArray(input.columns) || input.columns.some((c) => !COLUMNS.includes(c as string)) || new Set(input.columns).size !== input.columns.length) err('columns', `Choose from: ${COLUMNS.join(', ')}.`);
      else out.columns = input.columns;
      oneOf('rows', ROWS, 10);
      break;
    }
    case 'assigned_to_me':
      oneOf('rows', ROWS, 10);
      break;
    case 'sprint_burndown': {
      id('boardId', 'Choose a board.', true);
      oneOf('sprintMode', ['active', 'specific'], 'active');
      id('sprintId', 'Choose a sprint.', false);
      if (out.sprintMode === 'specific' && !out.sprintId && !partial) err('sprintId', 'Choose a sprint.');
      if (out.sprintMode === 'active') out.sprintId = null;
      break;
    }
    case 'created_vs_resolved':
      source('Choose a board or a saved filter.');
      oneOf('days', DAYS, 30);
      oneOf('groupBy', GROUPS, 'day');
      bool('cumulative', false);
      break;
    case 'pie_chart':
      source('Choose a board or a saved filter.');
      oneOf('by', PIE_BY as string[], 'status');
      bool('includeDone', true);
      break;
    case 'recent_activity':
      if (!given('spaceKeys')) out.spaceKeys = [];
      else if (!Array.isArray(input.spaceKeys) || input.spaceKeys.length > 20 || input.spaceKeys.some((k) => typeof k !== 'string' || !/^[A-Za-z]{2,10}$/.test(k))) err('spaceKeys', 'Choose up to 20 spaces.');
      else out.spaceKeys = [...new Set((input.spaceKeys as string[]).map((k) => k.toUpperCase()))];
      oneOf('rows', ROWS, 10);
      break;
  }

  const required = spec.settings.filter((s) => s.required).map((s) => s.key);
  const missing = required.filter((k) => out[k] === null || out[k] === undefined);
  const configured = missing.length === 0 && !(type === 'sprint_burndown' && out.sprintMode === 'specific' && !out.sprintId);
  if (!partial) for (const k of missing) if (!errors.some((e) => e.field === `settings.${k}`)) err(k, k === 'source' ? 'Choose a board or a saved filter.' : k === 'boardId' ? 'Choose a board.' : k === 'filterId' ? 'Choose a filter.' : `Choose a ${k}.`);
  void isObj;
  return { settings: out, errors, configured };
}
