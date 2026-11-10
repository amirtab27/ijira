import { Injectable, Inject, OnModuleInit } from '@nestjs/common';
import { sql } from 'kysely';
import type { AuthUser } from '../auth/auth.types';
import { ApiError } from '../common/api-error';
import { DATABASE, Database } from '../db/database.module';
import { SettingsService } from '../settings/settings.service';
import { canSeeSpace } from '../spaces/space-access.service';
import { SUMMARY_COLUMNS, toSummary } from '../users/users.service';
import { IqlError, Value } from './ast';
import { compileIql, conditions } from './compile';
import { allFields, findField, FUNCTION_LIST } from './fields';
import { IqlFieldDto, IqlIssueDto, IqlMetadataDto, IqlValueListDto, ValidationResultDto } from './iql.dto';
import { parseIql } from './parser';
import { CustomFieldDef, iqlRuntime } from './runtime';

const issue = (e: IqlError): IqlIssueDto => ({ line: e.line, column: e.column, message: e.message.replace(/^Line \d+, column \d+: /, ''), text: e.message });

@Injectable()
export class IqlService implements OnModuleInit {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly settings: SettingsService,
  ) {}

  async onModuleInit() {
    try {
      iqlRuntime.time = await this.settings.getTimeSettings();
      await this.refreshCustomFields();
    } catch {
      // The database may not be reachable while the OpenAPI document is generated; the defaults stand.
    }
  }

  /** Called when custom fields change (BE-10). */
  async refreshCustomFields(): Promise<void> {
    const rows = await this.db.selectFrom('custom_fields').select(['id', 'name', 'type']).where('deleted_at', 'is', null).orderBy('id').execute();
    iqlRuntime.customFields = rows.map((r) => ({ id: r.id, name: r.name, type: r.type as CustomFieldDef['type'] }));
  }

  /** Syntax, fields, operators and functions: no database. */
  static dryRun(source: string): void {
    compileIql(source, { uid: 0 });
  }

  /** The 400 a bad query gives, in the shape every filter field uses. */
  static asApiError(e: unknown, field = 'query'): never {
    if (e instanceof IqlError) throw new ApiError(400, 'INVALID_FILTER', e.message, [{ field, message: e.message }]);
    throw e;
  }

  metadata(): IqlMetadataDto {
    return {
      fields: allFields().map<IqlFieldDto>((f) => ({ name: f.name, aliases: f.aliases, kind: f.kind, operators: f.operators.map((o) => o.toUpperCase()), sortable: f.sortable, functions: f.functions, custom: !!f.custom, id: f.custom?.id ?? null, customType: f.custom?.type ?? null })),
      functions: FUNCTION_LIST,
      keywords: ['AND', 'OR', 'NOT', 'ORDER BY', 'ASC', 'DESC'],
    };
  }

  /** Full check: the structure first, then that each named value exists where the caller can see it. */
  async validate(source: string, user: AuthUser): Promise<ValidationResultDto> {
    try {
      const query = parseIql(source);
      compileIql(query, { uid: user.id });
      const errors = await this.unknownValues(query, user);
      return { valid: errors.length === 0, errors: errors.map(issue) };
    } catch (e) {
      if (e instanceof IqlError) return { valid: false, errors: [issue(e)] };
      throw e;
    }
  }

  /** Throws the standard 400 for the first problem. */
  async assertValid(source: string, user: AuthUser, field = 'query'): Promise<void> {
    const result = await this.validate(source, user);
    if (!result.valid) {
      const first = result.errors[0];
      throw new ApiError(400, 'INVALID_FILTER', first.text, result.errors.map((e) => ({ field, message: e.text })));
    }
  }

  private async unknownValues(query: ReturnType<typeof parseIql>, user: AuthUser): Promise<IqlError[]> {
    const errors: IqlError[] = [];
    for (const c of conditions(query.where)) {
      if (!['=', '!=', 'in', 'not in'].includes(c.op)) continue;
      const def = findField(c.field, c.fieldPos);
      if (def.custom && !['select', 'multiselect', 'user'].includes(def.custom.type)) continue;
      for (const v of c.values) {
        if (v.kind === 'func') {
          if (v.name.toLowerCase() === 'membersof' && v.args[0] && !(await this.db.selectFrom('user_groups').select('id').where('deleted_at', 'is', null).where(sql<boolean>`lower(name) = lower(${v.args[0]})`).executeTakeFirst())) {
            errors.push(IqlError.at(v.pos, `Group '${v.args[0]}' doesn't exist.`));
          }
          continue;
        }
        if (/^(empty|null)$/i.test(v.text)) continue;
        if (!(await this.exists(def.name, def.kind, v, user, def.custom?.id))) errors.push(IqlError.at(v.pos, `Value '${v.text}' doesn't exist for ${def.name}.`));
      }
    }
    return errors;
  }

  private async exists(field: string, kind: string, v: Extract<Value, { kind: 'word' | 'string' }>, user: AuthUser, customId?: number): Promise<boolean> {
    const name = v.text.trim().toLowerCase();
    if (customId !== undefined && kind === 'reference') {
      const row = await this.db.selectFrom('custom_fields').select('options').where('id', '=', customId).executeTakeFirst();
      return ((row?.options as { name: string }[] | undefined) ?? []).some((o) => o.name.toLowerCase() === name);
    }
    const found = async (q: { executeTakeFirst(): Promise<unknown> }) => (await q.executeTakeFirst()) !== undefined;
    switch (field) {
      case 'type': return found(this.db.selectFrom('work_types as t').select('t.id').where('t.deleted_at', 'is', null).where(sql<boolean>`lower(t.name) = ${name}`).where(canSeeSpace(sql.ref('t.space_id'), user)).limit(1));
      case 'status': return found(this.db.selectFrom('statuses').select('id').where('deleted_at', 'is', null).where(sql<boolean>`lower(name) = ${name}`).limit(1));
      case 'statusCategory': return ['to do', 'todo', 'in progress', 'inprogress', 'done'].includes(name);
      case 'resolution': return found(this.db.selectFrom('resolutions').select('id').where('deleted_at', 'is', null).where(sql<boolean>`lower(name) = ${name}`).limit(1));
      case 'priority': return found(this.db.selectFrom('priorities as p').select('p.id').where('p.deleted_at', 'is', null).where(sql<boolean>`lower(p.name) = ${name}`).where(canSeeSpace(sql.ref('p.space_id'), user)).limit(1));
      case 'component': return found(this.db.selectFrom('components as c').select('c.id').where('c.deleted_at', 'is', null).where(sql<boolean>`lower(c.name) = ${name}`).where(canSeeSpace(sql.ref('c.space_id'), user)).limit(1));
      case 'fixVersion':
      case 'affectedVersion': return found(this.db.selectFrom('versions as v').select('v.id').where('v.deleted_at', 'is', null).where(sql<boolean>`lower(v.name) = ${name}`).where(canSeeSpace(sql.ref('v.space_id'), user)).limit(1));
      case 'space': return found(this.db.selectFrom('spaces as s').select('s.id').where('s.deleted_at', 'is', null).where(sql<boolean>`(lower(s.key) = ${name} OR lower(s.name) = ${name})`).where(canSeeSpace(sql.ref('s.id'), user)).limit(1));
      case 'sprint':
        if (/^\d+$/.test(name)) return true;
        return found(this.db.selectFrom('sprints as sp').innerJoin('boards as b', 'b.id', 'sp.board_id').select('sp.id').where('sp.deleted_at', 'is', null).where(sql<boolean>`lower(sp.name) = ${name}`).where(canSeeSpace(sql.ref('b.space_id'), user)).limit(1));
      default:
        if (kind === 'user') return found(this.db.selectFrom('users').select('id').where('deleted_at', 'is', null).where(sql<boolean>`(lower(username) = ${name} OR lower(name) = ${name} OR lower(email) = ${name})`).limit(1));
        return true;
    }
  }

  /** Autocomplete values for a field, limited to what the caller can see. */
  async values(fieldName: string, prefix: string, user: AuthUser): Promise<IqlValueListDto> {
    const def = (() => {
      try {
        return findField(fieldName, { line: 1, column: 1 });
      } catch {
        return null;
      }
    })();
    if (!def) return { items: [] };
    const like = `${prefix.replace(/[\\%_]/g, '\\$&')}%`;
    const plain = (rows: { name: string; detail?: string | null }[]) => ({ items: rows.map((r) => ({ value: r.name, detail: r.detail ?? null, user: null })) });
    const pre = (col: string) => sql<boolean>`${sql.ref(col)} ILIKE ${like}`;
    switch (def.name) {
      case 'type': return plain(await this.db.selectFrom('work_types as t').select(sql<string>`min(t.name)`.as('name')).where('t.deleted_at', 'is', null).where(canSeeSpace(sql.ref('t.space_id'), user)).where(pre('t.name')).groupBy(sql`lower(t.name)`).orderBy(sql`lower(min(t.name))`).limit(10).execute());
      case 'status': return plain(await this.db.selectFrom('statuses').select('name').where('deleted_at', 'is', null).where(pre('name')).orderBy('id').limit(10).execute());
      case 'statusCategory': return plain(['To Do', 'In Progress', 'Done'].filter((n) => n.toLowerCase().startsWith(prefix.toLowerCase())).map((name) => ({ name })));
      case 'resolution': return plain(await this.db.selectFrom('resolutions').select('name').where('deleted_at', 'is', null).where(pre('name')).orderBy('position').limit(10).execute());
      case 'priority': return plain(await this.db.selectFrom('priorities as p').select(sql<string>`min(p.name)`.as('name')).where('p.deleted_at', 'is', null).where(canSeeSpace(sql.ref('p.space_id'), user)).where(pre('p.name')).groupBy(sql`lower(p.name)`).orderBy(sql`min(p.position)`).limit(10).execute());
      case 'component': return plain(await this.db.selectFrom('components as c').select(sql<string>`min(c.name)`.as('name')).where('c.deleted_at', 'is', null).where(canSeeSpace(sql.ref('c.space_id'), user)).where(pre('c.name')).groupBy(sql`lower(c.name)`).orderBy(sql`lower(min(c.name))`).limit(10).execute());
      case 'fixVersion':
      case 'affectedVersion': return plain(await this.db.selectFrom('versions as v').select(sql<string>`min(v.name)`.as('name')).where('v.deleted_at', 'is', null).where(canSeeSpace(sql.ref('v.space_id'), user)).where(pre('v.name')).groupBy(sql`lower(v.name)`).orderBy(sql`lower(min(v.name))`).limit(10).execute());
      case 'space': return plain(await this.db.selectFrom('spaces as s').select(['s.key as name', 's.name as detail']).where('s.deleted_at', 'is', null).where('s.archived_at', 'is', null).where(canSeeSpace(sql.ref('s.id'), user)).where((eb) => eb.or([sql<boolean>`s.key ILIKE ${like}`, sql<boolean>`s.name ILIKE ${like}`])).orderBy('s.key').limit(10).execute());
      case 'sprint': return plain(await this.db.selectFrom('sprints as sp').innerJoin('boards as b', 'b.id', 'sp.board_id').select(sql<string>`min(sp.name)`.as('name')).where('sp.deleted_at', 'is', null).where(canSeeSpace(sql.ref('b.space_id'), user)).where(pre('sp.name')).groupBy(sql`lower(sp.name)`).orderBy(sql`lower(min(sp.name))`).limit(10).execute());
      case 'labels': {
        const rows = await sql<{ name: string }>`SELECT DISTINCT l AS name FROM work_items i, unnest(i.labels) l WHERE i.deleted_at IS NULL AND ${canSeeSpace(sql.ref('i.space_id'), user)} AND l ILIKE ${like} ORDER BY l LIMIT 10`.execute(this.db);
        return plain(rows.rows);
      }
      default:
        if (def.custom && def.kind === 'reference') {
          const row = await this.db.selectFrom('custom_fields').select('options').where('id', '=', def.custom.id).executeTakeFirst();
          return plain(((row?.options as { name: string; disabled?: boolean }[] | undefined) ?? []).filter((o) => !o.disabled && o.name.toLowerCase().startsWith(prefix.toLowerCase())).slice(0, 10).map((o) => ({ name: o.name })));
        }
        if (def.kind === 'user') {
          const rows = await this.db.selectFrom('users').select(SUMMARY_COLUMNS).where('deleted_at', 'is', null).where('active', '=', true).where((eb) => eb.or([sql<boolean>`name ILIKE ${like}`, sql<boolean>`username ILIKE ${like}`])).orderBy(sql`lower(name)`).limit(10).execute();
          return { items: rows.map((r) => ({ value: r.username ?? r.name, detail: r.name, user: toSummary(r) })) };
        }
        return { items: [] };
    }
  }
}
