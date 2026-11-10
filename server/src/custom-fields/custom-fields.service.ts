import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { AuthUser } from '../auth/auth.types';
import { canSeeSpace } from '../spaces/space-access.service';
import { AuditService } from '../audit/audit.service';
import { ApiError, FieldError } from '../common/api-error';
import { decodeCursor, encodeCursor } from '../common/pagination';
import { DATABASE, Database } from '../db/database.module';
import { STANDARD_FIELDS as IQL_STANDARD } from '../iql/fields';
import { IqlService } from '../iql/iql.service';
import type { CustomFieldType } from '../iql/runtime';
import { FieldChange } from '../work-items/item-support';
import {
  ContextDto,
  ContextListDto,
  CreateContextDto,
  CreateCustomFieldDto,
  CustomFieldDto,
  CustomFieldListDto,
  CustomFieldListQueryDto,
  CustomFieldLookupDto,
  ItemCustomFieldDto,
  OptionDto,
  SaveTypeFieldsDto,
  TypeFieldDto,
  TypeFieldListDto,
  UpdateContextDto,
  UpdateCustomFieldDto,
} from './custom-fields.dto';
import { displayText, FIELD_TYPES, FieldDef, isEmptyValue, Option, parseValue } from './values';

const KEYWORDS = ['and', 'or', 'not', 'in', 'is', 'empty', 'null', 'order', 'by', 'asc', 'desc', 'was', 'changed'];
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, '');
const SELECT_TYPES: CustomFieldType[] = ['select', 'multiselect'];

type Row = { id: number; name: string; type: string; description: string | null; options: unknown; created_at: Date };
const toOptions = (raw: unknown): Option[] => ((raw as Option[] | null) ?? []).map((o) => ({ id: o.id, name: o.name, disabled: !!o.disabled }));

export type Write = { def: FieldDef; stored: unknown; old: unknown };

/** WI-03: the 11 field types, their contexts, and values on work items. */
@Injectable()
export class CustomFieldsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly iql: IqlService,
  ) {}

  // ---------- Definitions ----------

  async defs(db: Database, ids?: number[]): Promise<Map<number, FieldDef>> {
    let q = db.selectFrom('custom_fields').select(['id', 'name', 'type', 'options']).where('deleted_at', 'is', null);
    if (ids) {
      if (ids.length === 0) return new Map();
      q = q.where('id', 'in', ids);
    }
    return new Map((await q.execute()).map((r) => [r.id, { id: r.id, name: r.name, type: r.type as CustomFieldType, options: toOptions(r.options) }]));
  }

  private reserved(name: string): boolean {
    const n = norm(name);
    return IQL_STANDARD.some((f) => norm(f.name) === n || f.aliases.some((a) => norm(a) === n)) || KEYWORDS.includes(n);
  }

  private async assertName(db: Database, name: string, exceptId: number | null): Promise<void> {
    if (this.reserved(name)) throw ApiError.validation([{ field: 'name', message: 'That name is used by a standard field.' }]);
    let q = db.selectFrom('custom_fields').select('id').where('deleted_at', 'is', null).where(sql<boolean>`lower(name) = lower(${name})`);
    if (exceptId !== null) q = q.where('id', '!=', exceptId);
    if (await q.executeTakeFirst()) throw new ApiError(409, 'NAME_TAKEN', 'A field with this name already exists.', [{ field: 'name', message: 'A field with this name already exists.' }]);
  }

  private async usage(ids: number[]): Promise<Map<number, number>> {
    if (ids.length === 0) return new Map();
    const rows = await this.db
      .selectFrom('custom_field_values as v')
      .innerJoin('work_items as i', 'i.id', 'v.work_item_id')
      .select(['v.field_id', sql<number>`count(*)::int`.as('n')])
      .where('v.field_id', 'in', ids)
      .where('i.deleted_at', 'is', null)
      .where(sql<boolean>`v.value IS NOT NULL AND v.value <> 'null'::jsonb AND v.value <> '""'::jsonb AND v.value <> '[]'::jsonb`)
      .groupBy('v.field_id')
      .execute();
    return new Map(rows.map((r) => [r.field_id, r.n]));
  }

  private async optionUse(fieldId: number, type: string): Promise<Map<number, number>> {
    const rows =
      type === 'select'
        ? await sql<{ id: number; n: number }>`SELECT (v.value #>> '{}')::int AS id, count(*)::int AS n FROM custom_field_values v JOIN work_items i ON i.id = v.work_item_id WHERE v.field_id = ${fieldId}::int AND i.deleted_at IS NULL AND jsonb_typeof(v.value) = 'number' GROUP BY 1`.execute(this.db)
        : await sql<{ id: number; n: number }>`SELECT e::int AS id, count(DISTINCT v.work_item_id)::int AS n FROM custom_field_values v JOIN work_items i ON i.id = v.work_item_id, jsonb_array_elements_text(v.value) e WHERE v.field_id = ${fieldId}::int AND i.deleted_at IS NULL AND jsonb_typeof(v.value) = 'array' GROUP BY 1`.execute(this.db);
    return new Map(rows.rows.map((r) => [r.id, r.n]));
  }

  private async toDtos(rows: Row[]): Promise<CustomFieldDto[]> {
    const ids = rows.map((r) => r.id);
    const usage = await this.usage(ids);
    const spaces = ids.length ? await this.db.selectFrom('custom_field_contexts as c').innerJoin('spaces as s', 's.id', 'c.space_id').select(['c.field_id', 's.key']).where('c.field_id', 'in', ids).where('s.deleted_at', 'is', null).orderBy('s.key').execute() : [];
    const out: CustomFieldDto[] = [];
    for (const r of rows) {
      const options: OptionDto[] = [];
      if (SELECT_TYPES.includes(r.type as CustomFieldType)) {
        const use = await this.optionUse(r.id, r.type);
        for (const o of toOptions(r.options)) options.push({ ...o, itemCount: use.get(o.id) ?? 0 });
      }
      out.push({ id: r.id, name: r.name, type: r.type, description: r.description, options, spaceKeys: [...new Set(spaces.filter((s) => s.field_id === r.id).map((s) => s.key))], itemCount: usage.get(r.id) ?? 0, createdAt: r.created_at.toISOString() });
    }
    return out;
  }

  /** Id, name and type of the fields that apply in spaces the caller can see; every field for a site admin. For column and card pickers. */
  async lookup(user: AuthUser): Promise<CustomFieldLookupDto> {
    let q = this.db.selectFrom('custom_fields as f').select(['f.id', 'f.name', 'f.type']).where('f.deleted_at', 'is', null);
    if (user.siteRole !== 'admin') {
      q = q.where(sql<boolean>`EXISTS (SELECT 1 FROM custom_field_contexts c JOIN spaces s ON s.id = c.space_id WHERE c.field_id = f.id AND s.deleted_at IS NULL AND ${canSeeSpace(sql.ref('s.id'), user)})`);
    }
    const rows = await q.orderBy(sql`lower(f.name)`).orderBy('f.id').execute();
    return { items: rows.map((r) => ({ id: r.id, name: r.name, type: r.type })) };
  }

  async list(query: CustomFieldListQueryDto): Promise<CustomFieldListDto> {
    let q = this.db.selectFrom('custom_fields').select(['id', 'name', 'type', 'description', 'options', 'created_at']).where('deleted_at', 'is', null);
    if (query.search) q = q.where('name', 'ilike', `%${query.search.replace(/[\\%_]/g, '\\$&')}%`);
    if (query.type) q = q.where('type', '=', query.type);
    if (query.cursor) {
      const c = decodeCursor<{ name: string; id: number }>(query.cursor);
      q = q.where(sql<boolean>`(lower(name), id) > (lower(${c.name}), ${c.id}::int)`);
    }
    const rows = await q.orderBy(sql`lower(name)`).orderBy('id').limit(query.limit + 1).execute();
    const page = rows.slice(0, query.limit);
    const last = page[page.length - 1];
    return { items: await this.toDtos(page), nextCursor: rows.length > query.limit && last ? encodeCursor({ name: last.name, id: last.id }) : null };
  }

  private async load(id: number, db: Database = this.db): Promise<Row> {
    const row = await db.selectFrom('custom_fields').select(['id', 'name', 'type', 'description', 'options', 'created_at']).where('id', '=', id).where('deleted_at', 'is', null).executeTakeFirst();
    if (!row) throw ApiError.notFound();
    return row;
  }

  async get(id: number): Promise<CustomFieldDto> {
    return (await this.toDtos([await this.load(id)]))[0];
  }

  async create(dto: CreateCustomFieldDto, actorId: number): Promise<CustomFieldDto> {
    if (!(FIELD_TYPES as readonly string[]).includes(dto.type)) throw ApiError.validation([{ field: 'type', message: 'Choose one of the 11 types.' }]);
    const isSelect = SELECT_TYPES.includes(dto.type as CustomFieldType);
    const names = (dto.options ?? []).map((o) => o.trim());
    if (!isSelect && names.length) throw ApiError.validation([{ field: 'options', message: 'Only select fields have options.' }]);
    if (isSelect) this.checkOptionNames(names.map((name) => ({ name })));
    const options: Option[] = names.map((name, i) => ({ id: i + 1, name, disabled: false }));
    const id = await this.db.transaction().execute(async (trx) => {
      await this.assertName(trx, dto.name, null);
      const row = await trx.insertInto('custom_fields').values({ name: dto.name, type: dto.type, description: dto.description?.trim() || null, options: JSON.stringify(options), created_by: actorId }).returning('id').executeTakeFirstOrThrow();
      await this.audit.record({ actorId, action: 'custom_field.create', entity: 'custom_field', entityId: row.id, detail: { name: dto.name, type: dto.type } }, trx);
      return row.id;
    });
    await this.iql.refreshCustomFields();
    return this.get(id);
  }

  private checkOptionNames(options: { name: string }[]): void {
    const errors: FieldError[] = [];
    if (options.length === 0) errors.push({ field: 'options', message: 'Add at least one option.' });
    const seen = new Set<string>();
    options.forEach((o, i) => {
      const k = o.name.trim().toLowerCase();
      if (k.length < 1 || k.length > 80) errors.push({ field: `options.${i}.name`, message: 'Option must be 1 to 80 characters' });
      else if (seen.has(k)) errors.push({ field: `options.${i}.name`, message: 'That option already exists.' });
      seen.add(k);
    });
    if (errors.length) throw ApiError.validation(errors);
  }

  async update(id: number, dto: UpdateCustomFieldDto, actorId: number): Promise<CustomFieldDto> {
    await this.db.transaction().execute(async (trx) => {
      const row = await trx.selectFrom('custom_fields').select(['id', 'name', 'type', 'options']).where('id', '=', id).where('deleted_at', 'is', null).forUpdate().executeTakeFirst();
      if (!row) throw ApiError.notFound();
      const set: Record<string, unknown> = {};
      if (dto.name !== undefined && dto.name !== row.name) {
        await this.assertName(trx, dto.name, id);
        set.name = dto.name;
      }
      if (dto.description !== undefined) set.description = dto.description?.trim() || null;
      if (dto.options !== undefined) {
        if (!SELECT_TYPES.includes(row.type as CustomFieldType)) throw ApiError.validation([{ field: 'options', message: 'Only select fields have options.' }]);
        const current = toOptions(row.options);
        this.checkOptionNames(dto.options);
        for (const [i, o] of dto.options.entries()) {
          if (o.id !== undefined && !current.some((c) => c.id === o.id)) throw ApiError.validation([{ field: `options.${i}.id`, message: 'This option does not belong to this field.' }]);
        }
        const keep = new Set(dto.options.flatMap((o) => (o.id !== undefined ? [o.id] : [])));
        const removed = current.filter((c) => !keep.has(c.id));
        if (removed.length) {
          const use = await this.optionUse(id, row.type);
          const inUse = removed.filter((r) => (use.get(r.id) ?? 0) > 0);
          if (inUse.length) {
            throw new ApiError(409, 'OPTION_IN_USE', `In use by ${use.get(inUse[0].id)} work items. Disable it instead.`, inUse.map((o) => ({ field: 'options', message: `${o.name}: in use by ${use.get(o.id)} work items. Disable it instead.` })));
          }
        }
        let next = Math.max(0, ...current.map((c) => c.id)) + 1;
        set.options = JSON.stringify(dto.options.map((o) => ({ id: o.id ?? next++, name: o.name.trim(), disabled: !!o.disabled })));
      }
      if (Object.keys(set).length) {
        await trx.updateTable('custom_fields').set(set).where('id', '=', id).execute();
        await this.audit.record({ actorId, action: 'custom_field.update', entity: 'custom_field', entityId: id, detail: { fields: Object.keys(set), old: row.name } }, trx);
      }
    });
    await this.iql.refreshCustomFields();
    return this.get(id);
  }

  async remove(id: number, actorId: number): Promise<void> {
    const f = await this.load(id);
    const boards = await this.db.selectFrom('boards as b').innerJoin('spaces as s', 's.id', 'b.space_id').select(['b.id', 'b.name', 's.key as spaceKey']).where('b.estimation_field_id', '=', id).where('b.deleted_at', 'is', null).execute();
    if (boards.length) {
      throw new ApiError(409, 'FIELD_IN_USE_AS_ESTIMATE', `${boards.map((b) => b.name).join(', ')} use it for estimates. Change their estimation first.`, [], { boards });
    }
    await this.db.transaction().execute(async (trx) => {
      await trx.deleteFrom('work_type_fields').where('custom_field_id', '=', id).execute();
      await trx.deleteFrom('custom_field_contexts').where('field_id', '=', id).execute();
      await trx.updateTable('custom_fields').set({ deleted_at: new Date() }).where('id', '=', id).execute();
      await this.audit.record({ actorId, action: 'custom_field.delete', entity: 'custom_field', entityId: id, detail: { name: f.name } }, trx);
    });
    await this.iql.refreshCustomFields();
  }

  // ---------- Contexts ----------

  async contexts(fieldId: number): Promise<ContextListDto> {
    await this.load(fieldId);
    const rows = await this.db
      .selectFrom('custom_field_contexts as c')
      .innerJoin('spaces as s', 's.id', 'c.space_id')
      .leftJoin('work_types as t', 't.id', 'c.work_type_id')
      .select(['c.id', 'c.default_value', 'c.work_type_id', 's.key', 's.name as space_name', 't.name as type_name'])
      .where('c.field_id', '=', fieldId)
      .where('s.deleted_at', 'is', null)
      .orderBy('s.key')
      .orderBy('c.id')
      .execute();
    return { items: rows.map((r): ContextDto => ({ id: r.id, spaceKey: r.key, spaceName: r.space_name, workTypeId: r.work_type_id, workTypeName: r.type_name, defaultValue: r.default_value })) };
  }

  private async checkDefault(db: Database, fieldId: number, value: unknown): Promise<unknown> {
    if (value === undefined || value === null) return null;
    const def = (await this.defs(db, [fieldId])).get(fieldId)!;
    if (def.type === 'user') {
      const u = await db.selectFrom('users').select('id').where('id', '=', value as number).where('active', '=', true).where('deleted_at', 'is', null).executeTakeFirst();
      if (!u) throw ApiError.validation([{ field: 'defaultValue', message: 'Choose an active person.' }]);
    }
    return parseValue(def, value, 'defaultValue');
  }

  async addContext(fieldId: number, dto: CreateContextDto, actorId: number): Promise<ContextListDto> {
    await this.load(fieldId);
    await this.db.transaction().execute(async (trx) => {
      const space = await trx.selectFrom('spaces').select(['id', 'key']).where('key', '=', dto.spaceKey.toUpperCase()).where('deleted_at', 'is', null).executeTakeFirst();
      if (!space) throw ApiError.validation([{ field: 'spaceKey', message: 'Choose a space.' }]);
      const typeIds = [...new Set(dto.workTypeIds ?? [])];
      if (typeIds.length) {
        const ok = await trx.selectFrom('work_types').select('id').where('space_id', '=', space.id).where('deleted_at', 'is', null).where('id', 'in', typeIds).execute();
        if (ok.length !== typeIds.length) throw ApiError.validation([{ field: 'workTypeIds', message: 'Choose work types of that space.' }]);
      }
      const existing = await trx.selectFrom('custom_field_contexts').select(['id', 'work_type_id']).where('field_id', '=', fieldId).where('space_id', '=', space.id).execute();
      const clash = typeIds.length === 0 ? existing.length > 0 : existing.some((e) => e.work_type_id === null || typeIds.includes(e.work_type_id));
      if (clash) throw new ApiError(409, 'CONTEXT_EXISTS', `This field already applies to those work types in ${space.key}.`, [{ field: 'workTypeIds', message: `This field already applies to those work types in ${space.key}.` }]);
      const defaultValue = await this.checkDefault(trx, fieldId, dto.defaultValue);
      const rows = (typeIds.length ? typeIds : [null]).map((work_type_id) => ({ field_id: fieldId, space_id: space.id, work_type_id, default_value: defaultValue === null ? null : JSON.stringify(defaultValue) }));
      await trx.insertInto('custom_field_contexts').values(rows).execute();
      await this.syncRows(trx, fieldId, space.id);
      await this.audit.record({ actorId, action: 'custom_field.context_add', entity: 'custom_field', entityId: fieldId, detail: { space: space.key, workTypeIds: typeIds } }, trx);
    });
    return this.contexts(fieldId);
  }

  async updateContext(id: number, dto: UpdateContextDto, actorId: number): Promise<ContextListDto> {
    const ctx = await this.db.selectFrom('custom_field_contexts').select(['id', 'field_id']).where('id', '=', id).executeTakeFirst();
    if (!ctx) throw ApiError.notFound();
    const value = await this.checkDefault(this.db, ctx.field_id, dto.defaultValue);
    await this.db.updateTable('custom_field_contexts').set({ default_value: value === null ? null : JSON.stringify(value) }).where('id', '=', id).execute();
    await this.audit.record({ actorId, action: 'custom_field.context_update', entity: 'custom_field', entityId: ctx.field_id, detail: { contextId: id } });
    return this.contexts(ctx.field_id);
  }

  async removeContext(id: number, actorId: number): Promise<void> {
    const ctx = await this.db.selectFrom('custom_field_contexts').select(['id', 'field_id', 'space_id']).where('id', '=', id).executeTakeFirst();
    if (!ctx) throw ApiError.notFound();
    await this.db.transaction().execute(async (trx) => {
      await trx.deleteFrom('custom_field_contexts').where('id', '=', id).execute();
      // Types no longer covered stop showing it. The stored values stay.
      const covered = await this.coveredTypes(trx, ctx.field_id, ctx.space_id);
      const types = await trx.selectFrom('work_types').select('id').where('space_id', '=', ctx.space_id).execute();
      const drop = types.map((t) => t.id).filter((t) => !covered.has(t));
      if (drop.length) await trx.deleteFrom('work_type_fields').where('custom_field_id', '=', ctx.field_id).where('work_type_id', 'in', drop).execute();
      await this.audit.record({ actorId, action: 'custom_field.context_remove', entity: 'custom_field', entityId: ctx.field_id, detail: { contextId: id } }, trx);
    });
  }

  private async coveredTypes(db: Database, fieldId: number, spaceId: number): Promise<Set<number>> {
    const ctx = await db.selectFrom('custom_field_contexts').select('work_type_id').where('field_id', '=', fieldId).where('space_id', '=', spaceId).execute();
    if (ctx.some((c) => c.work_type_id === null)) return new Set((await db.selectFrom('work_types').select('id').where('space_id', '=', spaceId).where('deleted_at', 'is', null).execute()).map((t) => t.id));
    return new Set(ctx.flatMap((c) => (c.work_type_id === null ? [] : [c.work_type_id])));
  }

  /** A new context shows the field on the types it covers, after the custom fields they already show. */
  private async syncRows(db: Database, fieldId: number, spaceId: number): Promise<void> {
    for (const typeId of await this.coveredTypes(db, fieldId, spaceId)) {
      const has = await db.selectFrom('work_type_fields').select('id').where('work_type_id', '=', typeId).where('custom_field_id', '=', fieldId).executeTakeFirst();
      if (has) continue;
      const last = await db.selectFrom('work_type_fields').select(sql<number>`coalesce(max(position), -1)`.as('p')).where('work_type_id', '=', typeId).executeTakeFirstOrThrow();
      await db.insertInto('work_type_fields').values({ work_type_id: typeId, custom_field_id: fieldId, position: last.p + 1, required: false }).execute();
    }
  }

  /** A work type made later joins every all-types context of its space. */
  async onWorkTypeCreated(trx: Database, spaceId: number, typeId: number): Promise<void> {
    const all = await trx
      .selectFrom('custom_field_contexts as c')
      .innerJoin('custom_fields as f', 'f.id', 'c.field_id')
      .select('c.field_id')
      .where('c.space_id', '=', spaceId)
      .where('c.work_type_id', 'is', null)
      .where('f.deleted_at', 'is', null)
      .orderBy('c.field_id')
      .execute();
    for (const [i, c] of all.entries()) await trx.insertInto('work_type_fields').values({ work_type_id: typeId, custom_field_id: c.field_id, position: 1000 + i, required: false }).execute();
  }

  // ---------- A work type's screen (space settings, Fields page) ----------

  async typeConfig(spaceId: number, typeId: number): Promise<TypeFieldListDto> {
    const type = await this.db.selectFrom('work_types').select('id').where('id', '=', typeId).where('space_id', '=', spaceId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!type) throw ApiError.notFound();
    const contexts = await this.db
      .selectFrom('custom_field_contexts as c')
      .innerJoin('custom_fields as f', 'f.id', 'c.field_id')
      .select(['f.id', 'f.name', 'f.type', 'f.description', 'f.options', 'c.default_value'])
      .where('c.space_id', '=', spaceId)
      .where('f.deleted_at', 'is', null)
      .where((eb) => eb.or([eb('c.work_type_id', '=', typeId), eb('c.work_type_id', 'is', null)]))
      .execute();
    const rows = await this.db.selectFrom('work_type_fields').select(['custom_field_id', 'position', 'required']).where('work_type_id', '=', typeId).where('custom_field_id', 'is not', null).orderBy('position').execute();
    const shown = new Map(rows.map((r, i) => [r.custom_field_id!, { index: i, required: r.required }]));
    const dto = (c: (typeof contexts)[number]): TypeFieldDto => ({
      fieldId: c.id,
      name: c.name,
      type: c.type,
      description: c.description,
      options: toOptions(c.options).map((o) => ({ ...o, itemCount: 0 })),
      shown: shown.has(c.id),
      required: shown.get(c.id)?.required ?? false,
      canRequire: c.type !== 'checkbox',
      defaultValue: c.default_value,
    });
    const items = contexts.filter((c) => shown.has(c.id)).sort((a, b) => shown.get(a.id)!.index - shown.get(b.id)!.index).map(dto);
    return { items: [...items, ...contexts.filter((c) => !shown.has(c.id)).sort((a, b) => a.name.localeCompare(b.name)).map(dto)] };
  }

  async saveTypeConfig(spaceId: number, typeId: number, dto: SaveTypeFieldsDto, actorId: number): Promise<TypeFieldListDto> {
    const current = await this.typeConfig(spaceId, typeId);
    const covered = new Map(current.items.map((f) => [f.fieldId, f]));
    const errors: FieldError[] = [];
    const ids = dto.fields.map((f) => f.fieldId);
    if (new Set(ids).size !== ids.length) errors.push({ field: 'fields', message: 'Each field may appear once.' });
    dto.fields.forEach((f, i) => {
      const c = covered.get(f.fieldId);
      if (!c) errors.push({ field: `fields.${i}.fieldId`, message: 'This field does not apply to this work type. Add a context first.' });
      else if (f.required && !c.canRequire) errors.push({ field: `fields.${i}.required`, message: 'A checkbox always has a value.' });
    });
    if (errors.length) throw ApiError.validation(errors);
    await this.db.transaction().execute(async (trx) => {
      await trx.deleteFrom('work_type_fields').where('work_type_id', '=', typeId).where('custom_field_id', 'is not', null).execute();
      if (dto.fields.length) await trx.insertInto('work_type_fields').values(dto.fields.map((f, position) => ({ work_type_id: typeId, custom_field_id: f.fieldId, position, required: f.required }))).execute();
      await this.audit.record({ actorId, action: 'work_type.custom_fields_update', entity: 'work_type', entityId: typeId, detail: { fields: dto.fields } }, trx);
    });
    return this.typeConfig(spaceId, typeId);
  }

  // ---------- Values on work items ----------

  /** The shown custom fields of an item's work type with the item's values (WI-03). */
  async forItem(db: Database, itemId: number, typeId: number): Promise<ItemCustomFieldDto[]> {
    const rows = await db
      .selectFrom('work_type_fields as w')
      .innerJoin('custom_fields as f', 'f.id', 'w.custom_field_id')
      .select(['f.id', 'f.name', 'f.type', 'f.description', 'f.options', 'w.required'])
      .where('w.work_type_id', '=', typeId)
      .where('f.deleted_at', 'is', null)
      .orderBy('w.position')
      .execute();
    if (rows.length === 0) return [];
    const values = new Map((await db.selectFrom('custom_field_values').select(['field_id', 'value']).where('work_item_id', '=', itemId).where('field_id', 'in', rows.map((r) => r.id)).execute()).map((v) => [v.field_id, v.value]));
    const userIds = rows.flatMap((r) => (r.type === 'user' && typeof values.get(r.id) === 'number' ? [values.get(r.id) as number] : []));
    const names = await this.userNames(db, userIds);
    return rows.map((r) => {
      const def: FieldDef = { id: r.id, name: r.name, type: r.type as CustomFieldType, options: toOptions(r.options) };
      const stored = values.has(r.id) && !isEmptyValue(def.type, values.get(r.id)) ? values.get(r.id) : def.type === 'checkbox' ? false : null;
      return { fieldId: r.id, name: r.name, type: r.type, description: r.description, required: r.required, options: def.options.map((o) => ({ ...o, itemCount: 0 })), value: stored, display: displayText(def, stored, names) };
    });
  }

  private async userNames(db: Database, ids: number[]): Promise<Map<number, string>> {
    if (ids.length === 0) return new Map();
    return new Map((await db.selectFrom('users').select(['id', 'name']).where('id', 'in', [...new Set(ids)]).execute()).map((u) => [u.id, u.name]));
  }

  /**
   * Checks the values sent for an item against its work type and works out what to write. On create, omitted fields take their
   * context default, and shown required fields must end up with a value; on edit, a required field cannot be cleared.
   */
  async prepare(db: Database, args: { spaceId: number; typeId: number; input: Record<string, unknown> | undefined; itemId: number | null }): Promise<Write[]> {
    const cfg = await this.typeConfig(args.spaceId, args.typeId);
    const byId = new Map(cfg.items.map((f) => [f.fieldId, f]));
    const defs = await this.defs(db, [...byId.keys()]);
    const held = new Map<number, unknown>();
    if (args.itemId !== null && byId.size) for (const v of await db.selectFrom('custom_field_values').select(['field_id', 'value']).where('work_item_id', '=', args.itemId).execute()) held.set(v.field_id, v.value);
    const userInputs = [...Object.entries(args.input ?? {})].flatMap(([k, v]) => (defs.get(Number(k))?.type === 'user' && typeof v === 'number' ? [v] : []));
    const inactive = userInputs.length ? new Set((await db.selectFrom('users').select('id').where('id', 'in', userInputs).where((eb) => eb.or([eb('active', '=', false), eb('deleted_at', 'is not', null)])).execute()).map((u) => u.id)) : new Set<number>();

    const writes: Write[] = [];
    const errors: FieldError[] = [];
    const sent = new Set<number>();
    for (const [key, raw] of Object.entries(args.input ?? {})) {
      const id = Number(key);
      const path = `customFields.${key}`;
      const def = defs.get(id);
      if (!Number.isInteger(id) || !def || !byId.has(id)) {
        errors.push({ field: path, message: "This field doesn't apply to this work type." });
        continue;
      }
      sent.add(id);
      try {
        const stored = parseValue(def, raw, path, held.get(id) ?? null, inactive);
        if (def.type === 'user' && typeof stored === 'number' && !inactive.has(stored)) {
          const exists = await db.selectFrom('users').select('id').where('id', '=', stored).where('deleted_at', 'is', null).executeTakeFirst();
          if (!exists) throw ApiError.validation([{ field: path, message: 'Choose an active person.' }]);
        }
        const cfgField = byId.get(id)!;
        if (cfgField.shown && cfgField.required && def.type !== 'checkbox' && isEmptyValue(def.type, stored)) {
          errors.push({ field: path, message: args.itemId === null ? `Enter a value for ${def.name}.` : `${def.name} is required.` });
          continue;
        }
        writes.push({ def, stored, old: held.get(id) ?? null });
      } catch (e) {
        if (e instanceof ApiError && e.fieldErrors.length) errors.push(...e.fieldErrors);
        else throw e;
      }
    }
    if (args.itemId === null) {
      for (const f of cfg.items.filter((x) => x.shown && !sent.has(x.fieldId))) {
        const def = defs.get(f.fieldId)!;
        let stored: unknown = null;
        if (f.defaultValue !== null && f.defaultValue !== undefined) {
          try {
            stored = parseValue(def, f.defaultValue, `customFields.${f.fieldId}`, f.defaultValue);
          } catch {
            stored = null;
          }
        }
        if (f.required && def.type !== 'checkbox' && isEmptyValue(def.type, stored)) errors.push({ field: `customFields.${f.fieldId}`, message: `Enter a value for ${def.name}.` });
        else if (stored !== null && !isEmptyValue(def.type, stored)) writes.push({ def, stored, old: null });
      }
    }
    if (errors.length) {
      const onlyRequired = errors.every((e) => /^(Enter a value for|.* is required\.)/.test(e.message));
      throw new ApiError(400, onlyRequired ? 'REQUIRED_FIELD_MISSING' : 'VALIDATION_FAILED', 'Some custom fields need attention.', errors);
    }
    return writes;
  }

  /** Writes the values and returns history entries, one per change. */
  async write(db: Database, itemId: number, writes: Write[]): Promise<FieldChange[]> {
    const changes: FieldChange[] = [];
    const userIds = writes.flatMap((w) => [w.stored, w.old].filter((v): v is number => w.def.type === 'user' && typeof v === 'number'));
    const names = await this.userNames(db, userIds);
    for (const w of writes) {
      const same = JSON.stringify(w.stored) === JSON.stringify(w.old) || (isEmptyValue(w.def.type, w.stored) && isEmptyValue(w.def.type, w.old) && w.def.type !== 'checkbox');
      if (same) continue;
      if (w.stored === null || (w.def.type !== 'checkbox' && isEmptyValue(w.def.type, w.stored))) await db.deleteFrom('custom_field_values').where('work_item_id', '=', itemId).where('field_id', '=', w.def.id).execute();
      else {
        await db
          .insertInto('custom_field_values')
          .values({ work_item_id: itemId, field_id: w.def.id, value: JSON.stringify(w.stored) })
          .onConflict((oc) => oc.columns(['work_item_id', 'field_id']).doUpdateSet({ value: JSON.stringify(w.stored) }))
          .execute();
      }
      changes.push({ field: w.def.name, old: displayText(w.def, w.old, names), new: displayText(w.def, w.stored, names) });
    }
    return changes;
  }

  async copyValues(db: Database, fromItemId: number, toItemId: number): Promise<void> {
    await sql`INSERT INTO custom_field_values (work_item_id, field_id, value) SELECT ${toItemId}::int, field_id, value FROM custom_field_values WHERE work_item_id = ${fromItemId}::int`.execute(db);
  }

  /** After a move or a change of type: values of fields that no longer apply are dropped, and history says so. */
  async pruneUncovered(db: Database, itemId: number, spaceId: number, typeId: number): Promise<FieldChange[]> {
    const covered = new Set((await this.typeConfig(spaceId, typeId)).items.map((f) => f.fieldId));
    const held = await db.selectFrom('custom_field_values as v').innerJoin('custom_fields as f', 'f.id', 'v.field_id').select(['v.field_id', 'v.value', 'f.name', 'f.type', 'f.options']).where('v.work_item_id', '=', itemId).where('f.deleted_at', 'is', null).execute();
    const changes: FieldChange[] = [];
    for (const h of held) {
      if (covered.has(h.field_id)) continue;
      const def: FieldDef = { id: h.field_id, name: h.name, type: h.type as CustomFieldType, options: toOptions(h.options) };
      await db.deleteFrom('custom_field_values').where('work_item_id', '=', itemId).where('field_id', '=', h.field_id).execute();
      const names = await this.userNames(db, def.type === 'user' && typeof h.value === 'number' ? [h.value] : []);
      changes.push({ field: h.name, old: displayText(def, h.value, names), new: null });
    }
    return changes;
  }

  /** Values of chosen fields for many items, shaped like a work item's (value and display), for search rows and CSV. */
  async cells(db: Database, itemIds: number[], fieldIds: number[]): Promise<Map<number, Record<string, { value: unknown; display: string | null }>>> {
    const out = new Map<number, Record<string, { value: unknown; display: string | null }>>();
    if (itemIds.length === 0 || fieldIds.length === 0) return out;
    const defs = await this.defs(db, fieldIds);
    const rows = await db.selectFrom('custom_field_values').select(['work_item_id', 'field_id', 'value']).where('work_item_id', 'in', itemIds).where('field_id', 'in', [...defs.keys()].concat([0])).execute();
    const names = await this.userNames(db, rows.flatMap((r) => (defs.get(r.field_id)?.type === 'user' && typeof r.value === 'number' ? [r.value] : [])));
    for (const r of rows) {
      const def = defs.get(r.field_id)!;
      if (isEmptyValue(def.type, r.value) && def.type !== 'checkbox') continue;
      (out.get(r.work_item_id) ?? out.set(r.work_item_id, {}).get(r.work_item_id)!)[String(r.field_id)] = { value: r.value, display: displayText(def, r.value, names) };
    }
    return out;
  }
}
