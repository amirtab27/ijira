import { Inject, Injectable } from '@nestjs/common';
import { Selectable, SelectQueryBuilder, sql } from 'kysely';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { ApiError, FieldError } from '../common/api-error';
import { nameMustBeFree } from '../common/db-errors';
import { decodeCursor, encodeCursor } from '../common/pagination';
import { DATABASE, Database } from '../db/database.module';
import type { DB } from '../db/types';
import { toSummary } from '../users/users.service';
import { WorkflowsService } from '../workflows/workflows.service';
import {
  ADMINISTRATOR,
  DEFAULT_GRANTS,
  DEFAULT_ROLES,
  LOCKED_FIELDS,
  MEMBER,
  NEVER_REQUIRED,
  PERMISSIONS,
  STANDARD_FIELDS,
  StandardField,
} from './permissions';
import {
  AddMembersDto,
  ComponentDto,
  CreateComponentDto,
  CreatePriorityDto,
  CreateVersionDto,
  CreateWorkTypeDto,
  FieldConfigDto,
  ListMembersQueryDto,
  MemberListDto,
  PermissionSchemeDto,
  PriorityDto,
  RemoveWorkTypeDto,
  RoleDto,
  SpaceSettingsSummaryDto,
  UpdateComponentDto,
  UpdateFieldsDto,
  UpdatePermissionsDto,
  UpdatePriorityDto,
  UpdateVersionDto,
  UpdateWorkTypeDto,
  VersionDto,
  WorkTypeDto,
} from './spaces.dto';
import { SpacesService } from './spaces.service';

const now = sql<Date>`now()`;

/** U-SET: the settings pages of one space. Callers have already checked Administer space (or Browse, for reads). */
@Injectable()
export class SpaceConfigService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly spaces: SpacesService,
    private readonly workflows: WorkflowsService,
  ) {}

  private log(trx: Database, actorId: number, action: string, entity: string, entityId: number, detail?: Record<string, unknown>) {
    return this.audit.record({ actorId, action, entity, entityId, detail }, trx);
  }

  // ---------- Roles (US-06) ----------

  async roles(spaceId: number, db: Database = this.db): Promise<RoleDto[]> {
    const rows = await db
      .selectFrom('space_roles as r')
      .select(['r.id', 'r.name', sql<number>`(SELECT count(*)::int FROM space_members m JOIN users u ON u.id = m.user_id WHERE m.role_id = r.id AND u.deleted_at IS NULL)`.as('members')])
      .where('r.space_id', '=', spaceId)
      .where('r.deleted_at', 'is', null)
      .orderBy('r.id')
      .execute();
    return rows.map((r) => ({ id: r.id, name: r.name, isDefault: DEFAULT_ROLES.includes(r.name), memberCount: r.members }));
  }

  async roleNames(): Promise<string[]> {
    const rows = await this.db.selectFrom('space_roles').select('name').distinct().where('deleted_at', 'is', null).execute();
    const custom = rows.map((r) => r.name).filter((n) => !DEFAULT_ROLES.includes(n)).sort((a, b) => a.localeCompare(b));
    return [...DEFAULT_ROLES, ...custom];
  }

  /** A new role starts with no permissions (space-settings.md section 9). */
  async createRole(spaceId: number, name: string, actorId: number): Promise<RoleDto> {
    const id = await nameMustBeFree('space_roles_name_uniq', () =>
      this.db.transaction().execute(async (trx) => {
        const row = await trx.insertInto('space_roles').values({ space_id: spaceId, name, created_by: actorId }).returning('id').executeTakeFirstOrThrow();
        await this.log(trx, actorId, 'space_role.create', 'space_role', row.id, { spaceId, name });
        return row.id;
      }),
    );
    return (await this.roles(spaceId)).find((r) => r.id === id)!;
  }

  async renameRole(spaceId: number, roleId: number, name: string, actorId: number): Promise<RoleDto> {
    await nameMustBeFree('space_roles_name_uniq', () =>
      this.db.transaction().execute(async (trx) => {
        const role = await this.customRole(trx, spaceId, roleId);
        await trx.updateTable('space_roles').set({ name }).where('id', '=', roleId).execute();
        await this.log(trx, actorId, 'space_role.rename', 'space_role', roleId, { old: role.name, new: name });
      }),
    );
    return (await this.roles(spaceId)).find((r) => r.id === roleId)!;
  }

  async deleteRole(spaceId: number, roleId: number, moveMembersTo: number | undefined, actorId: number): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      const role = await this.customRole(trx, spaceId, roleId);
      const members = await trx.selectFrom('space_members').select('user_id').where('role_id', '=', roleId).execute();
      if (members.length) {
        if (moveMembersTo === undefined || moveMembersTo === roleId) {
          throw ApiError.conflict('ROLE_IN_USE', `${members.length} people have this role. Choose a role to move them to.`);
        }
        await this.role(trx, spaceId, moveMembersTo);
        await trx.updateTable('space_members').set({ role_id: moveMembersTo }).where('role_id', '=', roleId).execute();
      }
      await trx.deleteFrom('space_permissions').where('role_id', '=', roleId).execute();
      await trx.updateTable('space_roles').set({ deleted_at: now }).where('id', '=', roleId).execute();
      await this.log(trx, actorId, 'space_role.delete', 'space_role', roleId, { name: role.name, membersMovedTo: members.length ? moveMembersTo : null });
    });
  }

  private async role(db: Database, spaceId: number, roleId: number) {
    const role = await db.selectFrom('space_roles').select(['id', 'name']).where('id', '=', roleId).where('space_id', '=', spaceId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!role) throw ApiError.validation([{ field: 'roleId', message: 'That role is not in this space.' }]);
    return role;
  }

  private async customRole(db: Database, spaceId: number, roleId: number) {
    const role = await db.selectFrom('space_roles').select(['id', 'name']).where('id', '=', roleId).where('space_id', '=', spaceId).where('deleted_at', 'is', null).forUpdate().executeTakeFirst();
    if (!role) throw ApiError.notFound();
    if (DEFAULT_ROLES.includes(role.name)) throw ApiError.conflict('ROLE_PROTECTED', 'Administrator, Member and Viewer cannot be renamed or deleted.');
    return role;
  }

  // ---------- People ----------

  async members(spaceId: number, query: ListMembersQueryDto): Promise<MemberListDto> {
    let q = this.db
      .selectFrom('space_members as m')
      .innerJoin('users as u', 'u.id', 'm.user_id')
      .innerJoin('space_roles as r', 'r.id', 'm.role_id')
      .select(['u.id', 'u.username', 'u.name', 'u.avatar', 'u.active', 'u.email', 'r.id as role_id', 'r.name as role_name'])
      .where('m.space_id', '=', spaceId)
      .where('u.deleted_at', 'is', null);
    if (query.roleId) q = q.where('m.role_id', '=', query.roleId);
    if (query.search) {
      const pattern = `%${query.search.replace(/[\\%_]/g, '\\$&')}%`;
      q = q.where((eb) => eb.or([eb('u.name', 'ilike', pattern), eb('u.username', 'ilike', pattern), eb('u.email', 'ilike', pattern)]));
    }
    if (query.cursor) {
      const p = decodeCursor<{ n?: unknown; id?: unknown } | null>(query.cursor);
      if (typeof p?.n !== 'string' || !Number.isInteger(p?.id)) throw ApiError.badRequest('INVALID_CURSOR', 'The cursor is not valid.');
      q = q.where(sql<boolean>`(lower(u.name), u.id) > (${p.n}::text, ${p.id}::int)`);
    }
    const rows = await q.orderBy(sql`lower(u.name)`).orderBy('u.id').limit(query.limit + 1).execute();
    const page = rows.slice(0, query.limit);
    const last = page[page.length - 1];
    return {
      items: page.map((r) => ({ user: toSummary(r), email: r.email, roleId: r.role_id, roleName: r.role_name })),
      nextCursor: rows.length > query.limit ? encodeCursor({ n: last.name.toLowerCase(), id: last.id }) : null,
    };
  }

  async addMembers(spaceId: number, dto: AddMembersDto, actorId: number): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      const roleId = dto.roleId ?? (await trx.selectFrom('space_roles').select('id').where('space_id', '=', spaceId).where('name', '=', MEMBER).where('deleted_at', 'is', null).executeTakeFirstOrThrow()).id;
      await this.role(trx, spaceId, roleId);
      const ids = [...new Set(dto.userIds)];
      const active = await trx.selectFrom('users').select('id').where('id', 'in', ids).where('active', '=', true).where('deleted_at', 'is', null).execute();
      const errors: FieldError[] = [];
      if (active.length !== ids.length) errors.push({ field: 'userIds', message: 'Deactivated or unknown users cannot be added.' });
      const existing = await trx.selectFrom('space_members').select('user_id').where('space_id', '=', spaceId).where('user_id', 'in', ids).execute();
      if (existing.length) errors.push({ field: 'userIds', message: 'Some of these people are already members.' });
      if (errors.length) throw ApiError.validation(errors);
      await trx.insertInto('space_members').values(ids.map((user_id) => ({ space_id: spaceId, user_id, role_id: roleId }))).execute();
      await this.log(trx, actorId, 'space_member.add', 'space', spaceId, { userIds: ids, roleId });
    });
  }

  async changeMemberRole(spaceId: number, userId: number, roleId: number, actor: AuthUser): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      const member = await this.lockMember(trx, spaceId, userId);
      const role = await this.role(trx, spaceId, roleId);
      if (member.role_id === roleId) return;
      if (role.name !== ADMINISTRATOR) await this.assertNotLastAdministrator(trx, spaceId, member.role_id, actor);
      await trx.updateTable('space_members').set({ role_id: roleId }).where('space_id', '=', spaceId).where('user_id', '=', userId).execute();
      await this.log(trx, actor.id, 'space_member.role_change', 'space', spaceId, { userId, old: member.role_id, new: roleId });
    });
  }

  async removeMember(spaceId: number, userId: number, actor: AuthUser): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      const member = await this.lockMember(trx, spaceId, userId);
      await this.assertNotLastAdministrator(trx, spaceId, member.role_id, actor);
      await trx.deleteFrom('space_members').where('space_id', '=', spaceId).where('user_id', '=', userId).execute();
      await this.log(trx, actor.id, 'space_member.remove', 'space', spaceId, { userId });
    });
  }

  private async lockMember(trx: Database, spaceId: number, userId: number) {
    // Members of the space are locked together, so two removals can't both pass the last-Administrator check.
    const all = await trx.selectFrom('space_members').select(['user_id', 'role_id']).where('space_id', '=', spaceId).orderBy('user_id').forUpdate().execute();
    const member = all.find((m) => m.user_id === userId);
    if (!member) throw ApiError.notFound();
    return member;
  }

  /** space-settings.md section 8: a space keeps at least one Administrator, unless a site admin says otherwise. */
  private async assertNotLastAdministrator(trx: Database, spaceId: number, roleId: number, actor: AuthUser): Promise<void> {
    if (actor.siteRole === 'admin') return;
    const role = await trx.selectFrom('space_roles').select('name').where('id', '=', roleId).executeTakeFirstOrThrow();
    if (role.name !== ADMINISTRATOR) return;
    const count = await trx
      .selectFrom('space_members as m')
      .innerJoin('users as u', 'u.id', 'm.user_id')
      .select((eb) => eb.fn.countAll<number>().as('n'))
      .where('m.space_id', '=', spaceId)
      .where('m.role_id', '=', roleId)
      .where('u.deleted_at', 'is', null)
      .executeTakeFirstOrThrow();
    if (Number(count.n) <= 1) throw ApiError.conflict('LAST_SPACE_ADMIN', 'A space needs at least one Administrator.');
  }

  // ---------- Permissions (US-07, A-05) ----------

  async permissionScheme(spaceId: number): Promise<PermissionSchemeDto> {
    const grants = await this.db.selectFrom('space_permissions').select(['permission', 'role_id']).where('space_id', '=', spaceId).execute();
    return {
      permissions: [...PERMISSIONS],
      roles: await this.roles(spaceId),
      grants: PERMISSIONS.map((permission) => ({ permission, roleIds: grants.filter((g) => g.permission === permission).map((g) => g.role_id).sort((a, b) => a - b) })),
      defaults: Object.fromEntries(PERMISSIONS.map((p) => [p, DEFAULT_ROLES.filter((r) => DEFAULT_GRANTS[r].includes(p))])),
    };
  }

  /** Replaces the matrix. Administrator always keeps Administer space, so a space can't lock itself out. */
  async updatePermissions(spaceId: number, dto: UpdatePermissionsDto, actorId: number): Promise<PermissionSchemeDto> {
    await this.db.transaction().execute(async (trx) => {
      const roles = await this.roles(spaceId, trx);
      const known = new Set(roles.map((r) => r.id));
      const administrator = roles.find((r) => r.name === ADMINISTRATOR)!;
      const errors: FieldError[] = [];
      const seen = new Set<string>();
      dto.grants.forEach((g, i) => {
        if (seen.has(g.permission)) errors.push({ field: `grants.${i}.permission`, message: 'Each permission may appear once.' });
        seen.add(g.permission);
        if (g.roleIds.some((id) => !known.has(id))) errors.push({ field: `grants.${i}.roleIds`, message: 'A role is not in this space.' });
      });
      const administer = dto.grants.find((g) => g.permission === 'administer_space');
      if (!administer?.roleIds.includes(administrator.id)) errors.push({ field: 'grants', message: 'Administrator must keep Administer space.' });
      if (errors.length) throw ApiError.validation(errors);

      const before = await this.permissionScheme(spaceId);
      await trx.deleteFrom('space_permissions').where('space_id', '=', spaceId).execute();
      const rows = dto.grants.flatMap((g) => [...new Set(g.roleIds)].map((role_id) => ({ space_id: spaceId, permission: g.permission, role_id })));
      if (rows.length) await trx.insertInto('space_permissions').values(rows).execute();
      await this.log(trx, actorId, 'space.permissions_update', 'space', spaceId, { old: before.grants, new: dto.grants });
    });
    return this.permissionScheme(spaceId);
  }

  // ---------- Priorities ----------

  async priorities(spaceId: number, db: Database = this.db): Promise<PriorityDto[]> {
    const space = await db.selectFrom('spaces').select('default_priority_id').where('id', '=', spaceId).executeTakeFirstOrThrow();
    const rows = await db.selectFrom('priorities').select(['id', 'name', 'icon']).where('space_id', '=', spaceId).where('deleted_at', 'is', null).orderBy('position').orderBy('id').execute();
    return rows.map((r) => ({ ...r, isDefault: r.id === space.default_priority_id }));
  }

  async createPriority(spaceId: number, dto: CreatePriorityDto, actorId: number): Promise<PriorityDto> {
    const id = await nameMustBeFree('priorities_name_uniq', () =>
      this.db.transaction().execute(async (trx) => {
        const max = await trx.selectFrom('priorities').select((eb) => eb.fn.max('position').as('p')).where('space_id', '=', spaceId).executeTakeFirstOrThrow();
        const row = await trx.insertInto('priorities').values({ space_id: spaceId, name: dto.name, icon: dto.icon, position: Number(max.p ?? -1) + 1, created_by: actorId }).returning('id').executeTakeFirstOrThrow();
        await this.log(trx, actorId, 'priority.create', 'priority', row.id, { spaceId, ...dto });
        return row.id;
      }),
    );
    return (await this.priorities(spaceId)).find((p) => p.id === id)!;
  }

  async updatePriority(spaceId: number, id: number, dto: UpdatePriorityDto, actorId: number): Promise<PriorityDto> {
    await nameMustBeFree('priorities_name_uniq', () =>
      this.db.transaction().execute(async (trx) => {
        const before = await this.scoped(trx, 'priorities', spaceId, id);
        if (dto.isDefault === false) throw ApiError.validation([{ field: 'isDefault', message: 'Make another priority the default instead.' }]);
        if (dto.name !== undefined || dto.icon !== undefined) await trx.updateTable('priorities').set({ name: dto.name ?? before.name, icon: dto.icon ?? before.icon }).where('id', '=', id).execute();
        if (dto.isDefault) await trx.updateTable('spaces').set({ default_priority_id: id }).where('id', '=', spaceId).execute();
        await this.log(trx, actorId, 'priority.update', 'priority', id, { ...dto });
      }),
    );
    return (await this.priorities(spaceId)).find((p) => p.id === id)!;
  }

  async reorderPriorities(spaceId: number, ids: number[], actorId: number): Promise<PriorityDto[]> {
    await this.db.transaction().execute(async (trx) => {
      const current = (await this.priorities(spaceId, trx)).map((p) => p.id);
      if (current.length !== ids.length || current.some((id) => !ids.includes(id))) throw ApiError.validation([{ field: 'ids', message: 'List every priority of the space exactly once.' }]);
      for (const [position, id] of ids.entries()) await trx.updateTable('priorities').set({ position }).where('id', '=', id).execute();
      await this.log(trx, actorId, 'priority.reorder', 'space', spaceId, { ids });
    });
    return this.priorities(spaceId);
  }

  async deletePriority(spaceId: number, id: number, moveItemsTo: number | undefined, actorId: number): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      await this.scoped(trx, 'priorities', spaceId, id);
      const all = await this.priorities(spaceId, trx);
      if (all.length === 1) throw ApiError.conflict('LAST_PRIORITY', 'The last priority cannot be removed.');
      if (all.find((p) => p.id === id)?.isDefault) throw ApiError.conflict('PRIORITY_IS_DEFAULT', 'Choose another default priority first.');
      const used = await this.count(trx.selectFrom('work_items').where('priority_id', '=', id));
      if (used) {
        if (moveItemsTo === undefined || moveItemsTo === id || !all.some((p) => p.id === moveItemsTo)) {
          throw ApiError.conflict('PRIORITY_IN_USE', `${used} work items use this priority. Choose a priority to move them to.`);
        }
        const items = await trx.updateTable('work_items').set({ priority_id: moveItemsTo }).where('priority_id', '=', id).returning('id').execute();
        await this.history(trx, items.map((i) => i.id), actorId, 'priority', all.find((p) => p.id === id)!.name, all.find((p) => p.id === moveItemsTo)!.name);
      }
      await trx.updateTable('priorities').set({ deleted_at: now }).where('id', '=', id).execute();
      await this.log(trx, actorId, 'priority.delete', 'priority', id, { movedTo: used ? moveItemsTo : null, items: used });
    });
  }

  // ---------- Work types and their fields ----------

  async workTypes(spaceId: number): Promise<WorkTypeDto[]> {
    const rows = await this.db
      .selectFrom('work_types as t')
      .innerJoin('workflows as w', 'w.id', 't.workflow_id')
      .select([
        't.id',
        't.name',
        't.icon',
        't.color',
        't.level',
        't.workflow_id',
        'w.name as workflow_name',
        't.description_template',
        sql<number>`(SELECT count(*)::int FROM work_type_fields f WHERE f.work_type_id = t.id)`.as('field_count'),
      ])
      .where('t.space_id', '=', spaceId)
      .where('t.deleted_at', 'is', null)
      .orderBy(sql`t.level DESC`)
      .orderBy('t.id')
      .execute();
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      icon: r.icon,
      color: r.color,
      level: r.level,
      workflowId: r.workflow_id,
      workflowName: r.workflow_name,
      descriptionTemplate: r.description_template,
      fieldCount: r.field_count,
      isProtected: r.level !== 0,
    }));
  }

  /** New types are always level 0 (WI-01), on the default workflow. */
  async createWorkType(spaceId: number, dto: CreateWorkTypeDto, actorId: number): Promise<WorkTypeDto> {
    const id = await nameMustBeFree('work_types_name_uniq', () =>
      this.db.transaction().execute(async (trx) => {
        const workflowId = await this.workflows.defaultWorkflowId(trx);
        const typeId = await this.spaces.createWorkType(trx, spaceId, { ...dto, level: 0, workflowId }, actorId);
        await this.log(trx, actorId, 'work_type.create', 'work_type', typeId, { spaceId, name: dto.name });
        return typeId;
      }),
    );
    return (await this.workTypes(spaceId)).find((t) => t.id === id)!;
  }

  async updateWorkType(spaceId: number, id: number, dto: UpdateWorkTypeDto, actorId: number): Promise<WorkTypeDto> {
    await nameMustBeFree('work_types_name_uniq', () =>
      this.db.transaction().execute(async (trx) => {
        const before = await this.scoped(trx, 'work_types', spaceId, id);
        await trx
          .updateTable('work_types')
          .set({
            name: dto.name ?? before.name,
            icon: dto.icon ?? before.icon,
            color: dto.color ?? before.color,
            description_template: dto.descriptionTemplate === undefined ? before.description_template : dto.descriptionTemplate,
          })
          .where('id', '=', id)
          .execute();
        await this.log(trx, actorId, 'work_type.update', 'work_type', id, { ...dto });
      }),
    );
    return (await this.workTypes(spaceId)).find((t) => t.id === id)!;
  }

  /** Epic and Sub-task stay. Items move to another level-0 type first, with statuses mapped where workflows differ. */
  async removeWorkType(spaceId: number, id: number, dto: RemoveWorkTypeDto, actorId: number): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      const type = await this.scoped(trx, 'work_types', spaceId, id);
      if (type.level !== 0) throw ApiError.conflict('WORK_TYPE_PROTECTED', 'Epic and Sub-task cannot be removed.');
      const others = await trx.selectFrom('work_types').select('id').where('space_id', '=', spaceId).where('level', '=', 0).where('deleted_at', 'is', null).where('id', '!=', id).execute();
      if (others.length === 0) throw ApiError.conflict('LAST_WORK_TYPE', 'A space needs at least one standard work type.');
      const used = await this.count(trx.selectFrom('work_items').where('type_id', '=', id));
      if (used) {
        if (dto.moveItemsTo === undefined || !others.some((o) => o.id === dto.moveItemsTo)) {
          throw ApiError.conflict('WORK_TYPE_IN_USE', `${used} work items use this type. Choose a standard type to move them to.`);
        }
        await this.workflows.retype(trx, id, dto.moveItemsTo, dto.mappings ?? [], actorId);
      }
      await trx.updateTable('work_types').set({ deleted_at: now }).where('id', '=', id).execute();
      await this.log(trx, actorId, 'work_type.delete', 'work_type', id, { name: type.name, movedTo: used ? dto.moveItemsTo : null, items: used });
    });
  }

  async fields(spaceId: number, typeId: number): Promise<FieldConfigDto[]> {
    await this.scoped(this.db, 'work_types', spaceId, typeId);
    const rows = await this.db.selectFrom('work_type_fields').select(['standard_field', 'required']).where('work_type_id', '=', typeId).where('standard_field', 'is not', null).orderBy('position').execute();
    const shown = rows.map((r) => r.standard_field as StandardField);
    const config = (field: StandardField, isShown: boolean, required: boolean): FieldConfigDto => ({
      field,
      shown: isShown,
      required,
      locked: LOCKED_FIELDS.includes(field),
      canRequire: !NEVER_REQUIRED.includes(field),
    });
    return [
      ...rows.map((r) => config(r.standard_field as StandardField, true, r.required)),
      ...STANDARD_FIELDS.filter((f) => !shown.includes(f)).map((f) => config(f, false, false)),
    ];
  }

  async updateFields(spaceId: number, typeId: number, dto: UpdateFieldsDto, actorId: number): Promise<FieldConfigDto[]> {
    await this.db.transaction().execute(async (trx) => {
      await this.scoped(trx, 'work_types', spaceId, typeId);
      const errors: FieldError[] = [];
      const names = dto.fields.map((f) => f.field);
      if (new Set(names).size !== names.length) errors.push({ field: 'fields', message: 'Each field may appear once.' });
      for (const locked of LOCKED_FIELDS) {
        const entry = dto.fields.find((f) => f.field === locked);
        if (!entry?.required) errors.push({ field: 'fields', message: `${locked} is always shown and required.` });
      }
      dto.fields.forEach((f, i) => {
        if (f.required && NEVER_REQUIRED.includes(f.field) && !LOCKED_FIELDS.includes(f.field)) errors.push({ field: `fields.${i}.required`, message: `${f.field} is set by the system, so it can't be required.` });
      });
      if (errors.length) throw ApiError.validation(errors);
      await trx.deleteFrom('work_type_fields').where('work_type_id', '=', typeId).where('standard_field', 'is not', null).execute();
      await trx.insertInto('work_type_fields').values(dto.fields.map((f, position) => ({ work_type_id: typeId, standard_field: f.field, position, required: f.required }))).execute();
      await this.log(trx, actorId, 'work_type.fields_update', 'work_type', typeId, { fields: dto.fields });
    });
    return this.fields(spaceId, typeId);
  }

  // ---------- Versions ----------

  async versions(spaceId: number): Promise<VersionDto[]> {
    const rows = await this.db
      .selectFrom('versions as v')
      .select([
        'v.id',
        'v.name',
        'v.description',
        'v.status',
        'v.start_date',
        'v.release_date',
        sql<number>`(SELECT count(DISTINCT iv.work_item_id)::int FROM item_versions iv JOIN work_items i ON i.id = iv.work_item_id WHERE iv.version_id = v.id AND i.deleted_at IS NULL)`.as('items'),
      ])
      .where('v.space_id', '=', spaceId)
      .where('v.deleted_at', 'is', null)
      .orderBy(sql`array_position(ARRAY['unreleased','released','archived']::text[], v.status)`)
      .orderBy(sql`v.release_date NULLS LAST`)
      .orderBy('v.id')
      .execute();
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      status: r.status as VersionDto['status'],
      startDate: r.start_date,
      releaseDate: r.release_date,
      itemCount: r.items,
    }));
  }

  async createVersion(spaceId: number, dto: CreateVersionDto, actorId: number): Promise<VersionDto> {
    this.checkDates(dto.startDate ?? null, dto.releaseDate ?? null);
    const id = await nameMustBeFree('versions_name_uniq', () =>
      this.db.transaction().execute(async (trx) => {
        const row = await trx
          .insertInto('versions')
          .values({ space_id: spaceId, name: dto.name, description: dto.description ?? null, start_date: dto.startDate ?? null, release_date: dto.releaseDate ?? null, created_by: actorId })
          .returning('id')
          .executeTakeFirstOrThrow();
        await this.log(trx, actorId, 'version.create', 'version', row.id, { spaceId, ...dto });
        return row.id;
      }),
    );
    return (await this.versions(spaceId)).find((v) => v.id === id)!;
  }

  async updateVersion(spaceId: number, id: number, dto: UpdateVersionDto, actorId: number): Promise<VersionDto> {
    await nameMustBeFree('versions_name_uniq', () =>
      this.db.transaction().execute(async (trx) => {
        const before = await this.scoped(trx, 'versions', spaceId, id);
        const next = {
          name: dto.name ?? before.name,
          description: dto.description === undefined ? before.description : dto.description,
          start_date: dto.startDate === undefined ? before.start_date : dto.startDate,
          release_date: dto.releaseDate === undefined ? before.release_date : dto.releaseDate,
          status: dto.status ?? before.status,
        };
        this.checkDates(next.start_date, next.release_date);
        await trx.updateTable('versions').set(next).where('id', '=', id).execute();
        await this.log(trx, actorId, 'version.update', 'version', id, { ...dto });
      }),
    );
    return (await this.versions(spaceId)).find((v) => v.id === id)!;
  }

  /** Items lose the version (space-settings.md section 10). */
  async deleteVersion(spaceId: number, id: number, actorId: number): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      const before = await this.scoped(trx, 'versions', spaceId, id);
      const removed = await trx.deleteFrom('item_versions').where('version_id', '=', id).returning(['work_item_id', 'kind']).execute();
      for (const kind of ['fix', 'affects'] as const) {
        await this.history(trx, removed.filter((r) => r.kind === kind).map((r) => r.work_item_id), actorId, kind === 'fix' ? 'fix_versions' : 'affects_versions', before.name, null);
      }
      await trx.updateTable('versions').set({ deleted_at: now }).where('id', '=', id).execute();
      await this.log(trx, actorId, 'version.delete', 'version', id, { name: before.name, items: removed.length });
    });
  }

  private checkDates(start: string | null, release: string | null): void {
    if (start && release && start > release) throw ApiError.validation([{ field: 'releaseDate', message: 'The release date must not be before the start date.' }]);
  }

  // ---------- Components ----------

  async components(spaceId: number): Promise<ComponentDto[]> {
    const rows = await this.db
      .selectFrom('components as c')
      .leftJoin('users as l', 'l.id', 'c.lead_id')
      .select([
        'c.id',
        'c.name',
        'c.description',
        'c.default_assignee',
        'l.id as lead_id',
        'l.username',
        'l.name as lead_name',
        'l.avatar',
        'l.active',
        sql<number>`(SELECT count(*)::int FROM item_components ic JOIN work_items i ON i.id = ic.work_item_id WHERE ic.component_id = c.id AND i.deleted_at IS NULL)`.as('items'),
      ])
      .where('c.space_id', '=', spaceId)
      .where('c.deleted_at', 'is', null)
      .orderBy(sql`lower(c.name)`)
      .execute();
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      lead: r.lead_id === null ? null : toSummary({ id: r.lead_id, username: r.username, name: r.lead_name as string, avatar: r.avatar, active: !!r.active }),
      defaultAssignee: r.default_assignee,
      itemCount: r.items,
    }));
  }

  async createComponent(spaceId: number, dto: CreateComponentDto, actorId: number): Promise<ComponentDto> {
    if (dto.leadId != null) await this.spaces.assertAssignable(dto.leadId, 'leadId');
    const id = await nameMustBeFree('components_name_uniq', () =>
      this.db.transaction().execute(async (trx) => {
        const row = await trx
          .insertInto('components')
          .values({ space_id: spaceId, name: dto.name, description: dto.description ?? null, lead_id: dto.leadId ?? null, default_assignee: dto.defaultAssignee ?? 'space_default', created_by: actorId })
          .returning('id')
          .executeTakeFirstOrThrow();
        await this.log(trx, actorId, 'component.create', 'component', row.id, { spaceId, ...dto });
        return row.id;
      }),
    );
    return (await this.components(spaceId)).find((c) => c.id === id)!;
  }

  async updateComponent(spaceId: number, id: number, dto: UpdateComponentDto, actorId: number): Promise<ComponentDto> {
    if (dto.leadId != null) await this.spaces.assertAssignable(dto.leadId, 'leadId');
    await nameMustBeFree('components_name_uniq', () =>
      this.db.transaction().execute(async (trx) => {
        const before = await this.scoped(trx, 'components', spaceId, id);
        await trx
          .updateTable('components')
          .set({
            name: dto.name ?? before.name,
            description: dto.description === undefined ? before.description : dto.description,
            lead_id: dto.leadId === undefined ? before.lead_id : dto.leadId,
            default_assignee: dto.defaultAssignee ?? before.default_assignee,
          })
          .where('id', '=', id)
          .execute();
        await this.log(trx, actorId, 'component.update', 'component', id, { ...dto });
      }),
    );
    return (await this.components(spaceId)).find((c) => c.id === id)!;
  }

  async deleteComponent(spaceId: number, id: number, actorId: number): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      const before = await this.scoped(trx, 'components', spaceId, id);
      const removed = await trx.deleteFrom('item_components').where('component_id', '=', id).returning('work_item_id').execute();
      await this.history(trx, removed.map((r) => r.work_item_id), actorId, 'components', before.name, null);
      await trx.updateTable('components').set({ deleted_at: now }).where('id', '=', id).execute();
      await this.log(trx, actorId, 'component.delete', 'component', id, { name: before.name, items: removed.length });
    });
  }

  // ---------- Summary ----------

  async summary(spaceId: number): Promise<SpaceSettingsSummaryDto> {
    const versions = await this.versions(spaceId);
    const unreleased = versions.filter((v) => v.status === 'unreleased');
    const upcoming = unreleased.map((v) => v.releaseDate).filter((d): d is string => !!d).sort();
    return {
      workTypes: (await this.workTypes(spaceId)).map((t) => ({ id: t.id, name: t.name, icon: t.icon, color: t.color, workflowName: t.workflowName, fieldCount: t.fieldCount })),
      priorities: await this.priorities(spaceId),
      roles: await this.roles(spaceId),
      unreleasedVersionCount: unreleased.length,
      nextReleaseDate: upcoming[0] ?? null,
      componentCount: (await this.components(spaceId)).length,
    };
  }

  // ---------- Helpers ----------

  private async scoped<T extends 'priorities' | 'work_types' | 'versions' | 'components'>(db: Database, table: T, spaceId: number, id: number) {
    const row = await db
      .selectFrom(table as 'priorities')
      .selectAll()
      .where('id', '=', id)
      .where('space_id', '=', spaceId)
      .where('deleted_at', 'is', null)
      .forUpdate()
      .executeTakeFirst();
    if (!row) throw ApiError.notFound();
    // The tables share id, space_id and deleted_at; each caller reads its own columns.
    return row as unknown as Selectable<DB[T]>;
  }

  private async count(q: SelectQueryBuilder<DB, 'work_items', object>): Promise<number> {
    const row = await q.select((eb) => eb.fn.countAll<number>().as('n')).executeTakeFirstOrThrow();
    return Number(row.n);
  }

  private async history(trx: Database, itemIds: number[], actorId: number, field: string, oldValue: string | null, newValue: string | null): Promise<void> {
    if (itemIds.length === 0) return;
    await trx.insertInto('history').values(itemIds.map((work_item_id) => ({ work_item_id, user_id: actorId, field, old_value: oldValue, new_value: newValue }))).execute();
  }
}
