// Reads docs/api/openapi.yaml, the contract (PLAN.md 6.1), and checks response bodies against its schemas.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { load } from 'js-yaml';

type Schema = {
  $ref?: string;
  type?: string | string[];
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
  enum?: unknown[];
  allOf?: Schema[];
  format?: string;
  nullable?: boolean;
};

type Operation = { operationId: string; security?: unknown[]; tags?: string[]; summary?: string };
type Doc = { paths: Record<string, Record<string, Operation>>; components: { schemas: Record<string, Schema> } };

// The contract that belongs to the build under test: the archived revision for head, the working tree for worktree.
const here = dirname(fileURLToPath(import.meta.url));
const archived = join(here, '../.build', process.env.QA_SERVER ?? 'head', 'docs/api/openapi.yaml');
export const CONTRACT_PATH = existsSync(archived) ? archived : join(here, '../../docs/api/openapi.yaml');
export const contract = load(readFileSync(CONTRACT_PATH, 'utf8')) as Doc;

export type Op = { method: string; path: string; operationId: string; isPublic: boolean; adminOnly: boolean };

/** Every operation, with a concrete path (ids filled with 1) so it can be called. */
export function operations(): Op[] {
  return Object.entries(contract.paths).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, op]) => ({
      method: method.toUpperCase(),
      path: path.replace(/\{[^}]+\}/g, '1'),
      operationId: op.operationId,
      isPublic: Array.isArray(op.security) && op.security.length === 0,
      adminOnly: /site admins only/i.test(op.summary ?? ''),
    })),
  );
}

function resolve(schema: Schema): Schema {
  if (schema.$ref) return resolve(contract.components.schemas[schema.$ref.split('/').pop()!]);
  if (schema.allOf?.length === 1) return resolve(schema.allOf[0]);
  return schema;
}

function typeOf(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value === 'number' ? 'number' : typeof value;
}

/** Returns a list of problems; empty means the value matches. Extra properties count as problems. */
export function check(value: unknown, schemaOrName: Schema | string, at = '$'): string[] {
  const raw: Schema = typeof schemaOrName === 'string' ? { $ref: `#/components/schemas/${schemaOrName}` } : schemaOrName;
  const schema = resolve(raw);
  // OpenAPI 3.0 nullable, on the property (next to a $ref or allOf) or on the schema itself.
  if (value === null && ([] as string[]).concat(raw.type ?? []).includes('null')) return [];
  if (value === null && (raw.nullable || schema.nullable || raw.allOf?.some((s) => s.nullable))) return [];
  const problems: string[] = [];
  const types = schema.type ? ([] as string[]).concat(schema.type) : [];
  const actual = typeOf(value);
  if (types.length && !types.includes(actual) && !(actual === 'number' && types.includes('integer'))) {
    return [`${at}: expected ${types.join('|')}, got ${actual}`];
  }
  if (schema.enum && !schema.enum.includes(value)) problems.push(`${at}: ${JSON.stringify(value)} not in enum`);
  if (actual === 'string' && schema.format === 'date-time' && Number.isNaN(Date.parse(value as string))) {
    problems.push(`${at}: not a date-time`);
  }
  if (actual === 'object' && schema.properties) {
    const obj = value as Record<string, unknown>;
    for (const key of schema.required ?? []) if (!(key in obj)) problems.push(`${at}.${key}: missing`);
    for (const [key, v] of Object.entries(obj)) {
      const prop = schema.properties[key];
      if (!prop) problems.push(`${at}.${key}: not in the contract`);
      else problems.push(...check(v, prop, `${at}.${key}`));
    }
  }
  if (actual === 'array' && schema.items) (value as unknown[]).forEach((v, i) => problems.push(...check(v, schema.items!, `${at}[${i}]`)));
  return problems;
}
