import { ApiError } from '../common/api-error';
import type { CustomFieldType } from '../iql/runtime';

export const FIELD_TYPES: readonly CustomFieldType[] = ['text', 'paragraph', 'number', 'date', 'datetime', 'select', 'multiselect', 'checkbox', 'user', 'url', 'labels'];
export type Option = { id: number; name: string; disabled: boolean };
export type FieldDef = { id: number; name: string; type: CustomFieldType; options: Option[] };

const WEB_ADDRESS = /^https?:\/\/[^\s/$.?#][^\s]*$/i;

const fail = (field: string, message: string): never => {
  throw ApiError.validation([{ field, message }]);
};

export const isEmptyValue = (type: CustomFieldType, v: unknown): boolean =>
  v === null || v === undefined || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0) || (type === 'checkbox' && v === false);

/**
 * What a value is stored as (jsonb), by type: text, paragraph, url and labels as text, number as a number, date as "YYYY-MM-DD",
 * datetime as an ISO instant, select as an option id, multiselect as option ids, checkbox as true or false, user as a user id.
 * Returns null to clear the value. `held` is what the item holds now: a disabled option or a deactivated person it already
 * has may stay, but cannot be newly chosen.
 */
export function parseValue(def: FieldDef, input: unknown, path: string, held: unknown = null, inactiveUsers: Set<number> = new Set()): unknown {
  if (def.type === 'checkbox') {
    if (input === null || input === undefined) return false;
    if (typeof input !== 'boolean') return fail(path, `${def.name} must be true or false.`);
    return input;
  }
  if (isEmptyValue(def.type, input)) return null;
  switch (def.type) {
    case 'text': {
      if (typeof input !== 'string') return fail(path, `${def.name} must be text.`);
      const t = input.trim();
      if (t.length > 255) return fail(path, `${def.name} can't be longer than 255 characters.`);
      return t;
    }
    case 'paragraph': {
      if (typeof input !== 'string') return fail(path, `${def.name} must be text.`);
      if (input.length > 32000) return fail(path, `${def.name} can't be longer than 32,000 characters.`);
      return input;
    }
    case 'url': {
      if (typeof input !== 'string' || input.trim().length > 2048 || !WEB_ADDRESS.test(input.trim())) return fail(path, 'Enter a web address starting with http:// or https://.');
      return input.trim();
    }
    case 'number': {
      const n = typeof input === 'string' && input.trim() !== '' ? Number(input) : input;
      if (typeof n !== 'number' || !Number.isFinite(n) || Math.abs(n) > 1e12) return fail(path, `${def.name} must be a number.`);
      return n;
    }
    case 'date': {
      if (typeof input !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(input) || new Date(`${input}T00:00:00Z`).toISOString().slice(0, 10) !== input) return fail(path, `${def.name} must be a date such as 2026-11-30.`);
      return input;
    }
    case 'datetime': {
      const d = typeof input === 'string' ? new Date(input) : null;
      if (!d || Number.isNaN(d.getTime())) return fail(path, `${def.name} must be a date and time such as 2026-11-30T09:00:00Z.`);
      return d.toISOString();
    }
    case 'select': {
      const opt = def.options.find((o) => o.id === input);
      if (!opt) return fail(path, `Choose one of the options of ${def.name}.`);
      if (opt.disabled && held !== opt.id) return fail(path, `${opt.name} is disabled and can't be chosen.`);
      return opt.id;
    }
    case 'multiselect': {
      if (!Array.isArray(input)) return fail(path, `${def.name} takes a list of options.`);
      const ids = [...new Set(input)];
      const heldIds = Array.isArray(held) ? held : [];
      for (const id of ids) {
        const opt = def.options.find((o) => o.id === id);
        if (!opt) return fail(path, `Choose options of ${def.name}.`);
        if (opt.disabled && !heldIds.includes(opt.id)) return fail(path, `${opt.name} is disabled and can't be chosen.`);
      }
      return ids;
    }
    case 'user': {
      if (typeof input !== 'number' || !Number.isInteger(input)) return fail(path, `${def.name} takes a person.`);
      if (inactiveUsers.has(input) && held !== input) return fail(path, 'Choose an active person.');
      return input;
    }
    case 'labels': {
      if (!Array.isArray(input) || input.length > 50 || input.some((l) => typeof l !== 'string' || !/^\S{1,255}$/.test(l.trim()))) return fail(path, 'Labels have no spaces and are up to 255 characters; up to 50.');
      return [...new Set((input as string[]).map((l) => l.trim()))].sort((a, b) => a.localeCompare(b));
    }
  }
}

/** A stored value as text, for history, CSV and notifications. */
export function displayText(def: FieldDef, stored: unknown, userNames: Map<number, string> = new Map()): string | null {
  if (stored === null || stored === undefined) return null;
  switch (def.type) {
    case 'select': return def.options.find((o) => o.id === stored)?.name ?? null;
    case 'multiselect': return (stored as number[]).map((id) => def.options.find((o) => o.id === id)?.name).filter(Boolean).join(', ') || null;
    case 'checkbox': return stored ? 'Yes' : 'No';
    case 'user': return userNames.get(stored as number) ?? 'Former user';
    case 'labels': return (stored as string[]).join(' ') || null;
    default: return String(stored);
  }
}
