import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/audit.service';
import { CustomFieldsService } from '../custom-fields/custom-fields.service';
import type { AuthUser } from '../auth/auth.types';
import { ApiError } from '../common/api-error';
import { fieldConflict, isUniqueViolation } from '../common/db-errors';
import { decodeCursor, encodeCursor } from '../common/pagination';
import { DATABASE, Database } from '../db/database.module';
import { SUMMARY_COLUMNS, toSummary } from '../users/users.service';
import { WorkflowsService } from '../workflows/workflows.service';
import { ADMINISTRATOR, DEFAULT_FIELDS, DEFAULT_GRANTS, DEFAULT_PRIORITIES, DEFAULT_ROLES, DEFAULT_WORK_TYPES, Permission, PERMISSIONS, SITE_ADMIN_PERMISSIONS } from './permissions';
import { canSeeSpace } from './space-access.service';
import { CreateSpaceDto, ListSpacesQueryDto, SpaceDto, SpaceFilterOptionsDto, SpaceListDto, UpdateSpaceDto } from './spaces.dto';

/** SP-03. */
export const TRASH_DAYS = 60;
const PURGE_INTERVAL_MS = 60 * 60 * 1000;

const SORT = {
  name: sql<string>`lower(s.name)`,
  key: sql<string>`s.key`,
  lead: sql<string>`lower(coalesce(l.name, ''))`,
};

function keyTaken(err: unknown) {
  return isUniqueViolation(err, 'spaces_key_key') ? fieldConflict('SPACE_KEY_TAKEN', 'key', 'This key is already in use.') : err;
}

export function defaultBoardFilter(key: string): string {
  return `space = ${key} ORDER BY Rank ASC`;
}

@Injectable()
export class SpacesService {
  private readonly logger = new Logger(SpacesService.name);

  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly workflows: WorkflowsService,
    private readonly customFields: CustomFieldsService,
  ) {}

  /** SP-01, SP-02: the space, its roles and permission scheme (A-05), priorities, work types on the default workflow, and a Kanban board. */
  async create(dto: CreateSpaceDto, actor: AuthUser): Promise<SpaceDto> {
    const leadId = dto.leadId ?? actor.id;
    await this.assertAssignable(leadId, 'leadId');
    try {
      const id = await this.db.transaction().execute(async (trx) => {
        const space = await trx
          .insertInto('spaces')
          .values({ key: dto.key, name: dto.name, lead_id: leadId, category: dto.category ?? null, description: dto.description ?? null, icon: dto.icon ?? 'folder-kanban', created_by: actor.id })
          .returning('id')
          .executeTakeFirstOrThrow();

        const roleIds: Record<string, number> = {};
        for (const name of DEFAULT_ROLES) {
          roleIds[name] = (await trx.insertInto('space_roles').values({ space_id: space.id, name, created_by: actor.id }).returning('id').executeTakeFirstOrThrow()).id;
        }
        await trx
          .insertInto('space_permissions')
          .values(DEFAULT_ROLES.flatMap((role) => DEFAULT_GRANTS[role].map((permission) => ({ space_id: space.id, permission, role_id: roleIds[role] }))))
          .execute();
        await trx.insertInto('space_members').values({ space_id: space.id, user_id: leadId, role_id: roleIds[ADMINISTRATOR] }).execute();

        let defaultPriority = 0;
        for (const [position, p] of DEFAULT_PRIORITIES.entries()) {
          const row = await trx.insertInto('priorities').values({ space_id: space.id, name: p.name, icon: p.icon, position, created_by: actor.id }).returning('id').executeTakeFirstOrThrow();
          if (p.isDefault) defaultPriority = row.id;
        }
        await trx.updateTable('spaces').set({ default_priority_id: defaultPriority }).where('id', '=', space.id).execute();

        const workflowId = await this.workflows.defaultWorkflowId(trx);
        for (const t of DEFAULT_WORK_TYPES) {
          await this.createWorkType(trx, space.id, { ...t, workflowId }, actor.id);
        }

        const board = await trx
          .insertInto('boards')
          .values({ space_id: space.id, name: `${dto.key} board`, type: dto.template, filter_query: defaultBoardFilter(dto.key), created_by: actor.id })
          .returning('id')
          .executeTakeFirstOrThrow();
        // P-22: one column per default status, holding the status of the same name.
        const statuses = await trx
          .selectFrom('workflow_statuses as ws')
          .innerJoin('statuses as st', 'st.id', 'ws.status_id')
          .select(['st.id', 'st.name'])
          .where('ws.workflow_id', '=', workflowId)
          .orderBy('ws.position')
          .execute();
        await trx
          .insertInto('board_columns')
          .values(statuses.map((s, position) => ({ board_id: board.id, name: s.name, position, status_ids: [s.id], created_by: actor.id })))
          .execute();

        await this.audit.record({ actorId: actor.id, action: 'space.create', entity: 'space', entityId: space.id, detail: { key: dto.key, name: dto.name, leadId } }, trx);
        return space.id;
      });
      return this.getById(id, actor);
    } catch (err) {
      throw keyTaken(err);
    }
  }

  /** Shared with BE-2's work type page: a type with the default screen. */
  async createWorkType(
    trx: Database,
    spaceId: number,
    t: { name: string; icon: string; color: string; level: number; workflowId: number; descriptionTemplate?: string | null },
    actorId: number,
  ): Promise<number> {
    const type = await trx
      .insertInto('work_types')
      .values({ space_id: spaceId, name: t.name, icon: t.icon, color: t.color, level: t.level, workflow_id: t.workflowId, description_template: t.descriptionTemplate ?? null, created_by: actorId })
      .returning('id')
      .executeTakeFirstOrThrow();
    await trx
      .insertInto('work_type_fields')
      .values(DEFAULT_FIELDS.map((field, position) => ({ work_type_id: type.id, standard_field: field, position, required: ['summary', 'work_type', 'status'].includes(field) })))
      .execute();
    // A field set to apply to all work types of the space applies to this one too.
    await this.customFields.onWorkTypeCreated(trx, spaceId, type.id);
    return type.id;
  }

  /** U-DIR, P-14: the caller's spaces only; site admins see all, and alone see archived and trashed ones. */
  async list(query: ListSpacesQueryDto, user: AuthUser): Promise<SpaceListDto> {
    if (query.state !== 'active' && user.siteRole !== 'admin') throw ApiError.forbidden();
    let q = this.baseQuery(user, query.state);
    if (query.search) {
      const pattern = `%${query.search.replace(/[\\%_]/g, '\\$&')}%`;
      q = q.where((eb) => eb.or([eb('s.name', 'ilike', pattern), eb('s.key', 'ilike', pattern)]));
    }
    if (query.category) q = q.where('s.category', '=', query.category);
    if (query.leadId) q = q.where('s.lead_id', '=', query.leadId);
    const sortExpr = SORT[query.sort];
    const op = query.dir === 'asc' ? sql`>` : sql`<`;
    if (query.cursor) {
      const p = decodeCursor<{ v?: unknown; id?: unknown } | null>(query.cursor);
      if (typeof p?.v !== 'string' || !Number.isInteger(p?.id)) throw ApiError.badRequest('INVALID_CURSOR', 'The cursor is not valid.');
      q = q.where(sql<boolean>`(${sortExpr}, s.id) ${op} (${p.v}::text, ${p.id}::int)`);
    }
    const rows = await q
      .select(sortExpr.as('sort_value'))
      .orderBy(sortExpr, query.dir)
      .orderBy('s.id', query.dir)
      .limit(query.limit + 1)
      .execute();
    const page = rows.slice(0, query.limit);
    const last = page[page.length - 1];
    return {
      items: await this.toDtos(page, user),
      nextCursor: rows.length > query.limit ? encodeCursor({ v: last.sort_value, id: last.id }) : null,
    };
  }

  async filterOptions(user: AuthUser): Promise<SpaceFilterOptionsDto> {
    const visible = canSeeSpace(sql.ref('s.id'), user);
    const categories = await this.db
      .selectFrom('spaces as s')
      .select('s.category')
      .distinct()
      .where('s.deleted_at', 'is', null)
      .where('s.archived_at', 'is', null)
      .where('s.category', 'is not', null)
      .where(visible)
      .orderBy('s.category')
      .execute();
    const leads = await this.db
      .selectFrom('users')
      .select(SUMMARY_COLUMNS)
      .where('id', 'in', (eb) => eb.selectFrom('spaces as s').select('s.lead_id').where('s.deleted_at', 'is', null).where('s.archived_at', 'is', null).where('s.lead_id', 'is not', null).where(visible))
      .orderBy(sql`lower(name)`)
      .execute();
    return { categories: categories.map((c) => c.category as string), leads: leads.map(toSummary) };
  }

  async getById(id: number, user: AuthUser): Promise<SpaceDto> {
    const row = await this.baseQuery(user, 'any').where('s.id', '=', id).executeTakeFirstOrThrow();
    return (await this.toDtos([row], user))[0];
  }

  async update(spaceId: number, dto: UpdateSpaceDto, actor: AuthUser): Promise<SpaceDto> {
    if (dto.leadId !== undefined) await this.assertAssignable(dto.leadId, 'leadId');
    try {
      await this.db.transaction().execute(async (trx) => {
        const before = await trx.selectFrom('spaces').selectAll().where('id', '=', spaceId).forUpdate().executeTakeFirstOrThrow();
        if (dto.key !== undefined && dto.key !== before.key) {
          const item = await trx.selectFrom('work_items').select('id').where('space_id', '=', spaceId).limit(1).executeTakeFirst();
          if (item) throw ApiError.conflict('SPACE_KEY_LOCKED', "The key can't change once work items exist.");
          await trx.updateTable('boards').set({ filter_query: defaultBoardFilter(dto.key) }).where('space_id', '=', spaceId).where('filter_query', '=', defaultBoardFilter(before.key)).execute();
        }
        const patch = {
          name: dto.name ?? before.name,
          key: dto.key ?? before.key,
          lead_id: dto.leadId ?? before.lead_id,
          category: dto.category === undefined ? before.category : dto.category,
          description: dto.description === undefined ? before.description : dto.description,
          icon: dto.icon ?? before.icon,
          default_assignee: dto.defaultAssignee ?? before.default_assignee,
        };
        await trx.updateTable('spaces').set(patch).where('id', '=', spaceId).execute();
        if (dto.leadId !== undefined && dto.leadId !== before.lead_id) await this.ensureAdministrator(trx, spaceId, dto.leadId);
        const changes = Object.fromEntries(
          Object.entries(patch)
            .filter(([k, v]) => before[k as keyof typeof before] !== v)
            .map(([k, v]) => [k, { old: before[k as keyof typeof before], new: v }]),
        );
        if (Object.keys(changes).length) await this.audit.record({ actorId: actor.id, action: 'space.update', entity: 'space', entityId: spaceId, detail: { changes } }, trx);
      });
    } catch (err) {
      throw keyTaken(err);
    }
    return this.getById(spaceId, actor);
  }

  /** Space settings (provisional, space-settings.md section 13): site admins archive, restore and delete. */
  async setArchived(key: string, archived: boolean, actor: AuthUser): Promise<SpaceDto> {
    const id = await this.db.transaction().execute(async (trx) => {
      const space = await trx.selectFrom('spaces').select(['id', 'archived_at']).where('key', '=', key).where('deleted_at', 'is', null).forUpdate().executeTakeFirst();
      if (!space) throw ApiError.notFound();
      if ((space.archived_at !== null) !== archived) {
        await trx.updateTable('spaces').set({ archived_at: archived ? sql`now()` : null }).where('id', '=', space.id).execute();
        await this.audit.record({ actorId: actor.id, action: archived ? 'space.archive' : 'space.unarchive', entity: 'space', entityId: space.id }, trx);
      }
      return space.id;
    });
    return this.getById(id, actor);
  }

  /** SP-03: to the trash for 60 days. The key stays taken (create-space.md). */
  async trash(key: string, actor: AuthUser): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      const space = await trx.selectFrom('spaces').select('id').where('key', '=', key).where('deleted_at', 'is', null).forUpdate().executeTakeFirst();
      if (!space) throw ApiError.notFound();
      await trx.updateTable('spaces').set({ deleted_at: sql`now()` }).where('id', '=', space.id).execute();
      await this.audit.record({ actorId: actor.id, action: 'space.delete', entity: 'space', entityId: space.id, detail: { key } }, trx);
    });
  }

  async restore(key: string, actor: AuthUser): Promise<SpaceDto> {
    const id = await this.db.transaction().execute(async (trx) => {
      const space = await trx
        .selectFrom('spaces')
        .select('id')
        .where('key', '=', key)
        .where('deleted_at', 'is not', null)
        .where(sql<boolean>`deleted_at > now() - make_interval(days => ${TRASH_DAYS})`)
        .forUpdate()
        .executeTakeFirst();
      if (!space) throw ApiError.notFound();
      await trx.updateTable('spaces').set({ deleted_at: null }).where('id', '=', space.id).execute();
      await this.audit.record({ actorId: actor.id, action: 'space.restore', entity: 'space', entityId: space.id, detail: { key } }, trx);
      return space.id;
    });
    return this.getById(id, actor);
  }

  /** Hard-deletes spaces past their 60 days, with everything in them. Returns the keys purged. */
  async purgeExpired(): Promise<string[]> {
    const expired = await this.db
      .selectFrom('spaces')
      .select(['id', 'key'])
      .where('deleted_at', 'is not', null)
      .where(sql<boolean>`deleted_at <= now() - make_interval(days => ${TRASH_DAYS})`)
      .execute();
    for (const space of expired) {
      await this.db.transaction().execute(async (trx) => {
        const items = trx.selectFrom('work_items').select('id').where('space_id', '=', space.id);
        const boards = trx.selectFrom('boards').select('id').where('space_id', '=', space.id);
        await trx.deleteFrom('old_keys').where('work_item_id', 'in', items).execute();
        await trx.deleteFrom('stars').where((eb) => eb.or([eb.and([eb('kind', '=', 'space'), eb('target_id', '=', space.id)]), eb.and([eb('kind', '=', 'board'), eb('target_id', 'in', boards)])])).execute();
        await trx.updateTable('spaces').set({ default_priority_id: null }).where('id', '=', space.id).execute();
        await trx.deleteFrom('work_items').where('space_id', '=', space.id).execute();
        await trx.deleteFrom('spaces').where('id', '=', space.id).execute();
        await this.audit.record({ actorId: null, action: 'space.purge', entity: 'space', entityId: space.id, detail: { key: space.key } }, trx);
      });
    }
    return expired.map((s) => s.key);
  }

  /** Runs hourly in the server process; started from main.ts, so tests and the OpenAPI build don't run it. */
  startPurgeSchedule(): void {
    const run = () =>
      this.purgeExpired()
        .then((keys) => keys.length && this.logger.log(`Purged spaces from trash: ${keys.join(', ')}`))
        .catch((err) => this.logger.error(`Trash purge failed: ${err instanceof Error ? err.message : String(err)}`));
    void run();
    setInterval(run, PURGE_INTERVAL_MS).unref();
  }

  async ensureAdministrator(trx: Database, spaceId: number, userId: number): Promise<void> {
    const role = await trx.selectFrom('space_roles').select('id').where('space_id', '=', spaceId).where('name', '=', ADMINISTRATOR).where('deleted_at', 'is', null).executeTakeFirstOrThrow();
    await trx.insertInto('space_members').values({ space_id: spaceId, user_id: userId, role_id: role.id }).onConflict((oc) => oc.doNothing()).execute();
  }

  async assertAssignable(userId: number, field: string): Promise<void> {
    const user = await this.db.selectFrom('users').select('id').where('id', '=', userId).where('active', '=', true).where('deleted_at', 'is', null).executeTakeFirst();
    if (!user) throw new ApiError(HttpStatus.BAD_REQUEST, 'USER_NOT_ASSIGNABLE', 'Choose an active user.', [{ field, message: 'Choose an active user.' }]);
  }

  private baseQuery(user: AuthUser, state: 'active' | 'archived' | 'trash' | 'any') {
    let q = this.db
      .selectFrom('spaces as s')
      .leftJoin('users as l', 'l.id', 's.lead_id')
      .leftJoin('space_members as m', (j) => j.onRef('m.space_id', '=', 's.id').on('m.user_id', '=', user.id))
      .leftJoin('space_roles as r', 'r.id', 'm.role_id')
      .select([
        's.id',
        's.key',
        's.name',
        's.description',
        's.category',
        's.icon',
        's.default_assignee',
        's.default_priority_id',
        's.archived_at',
        's.deleted_at',
        's.created_at',
        's.updated_at',
        'l.id as lead_id',
        'l.username as lead_username',
        'l.name as lead_name',
        'l.avatar as lead_avatar',
        'l.active as lead_active',
        'r.name as role_name',
        sql<string[]>`coalesce((SELECT array_agg(p.permission) FROM space_permissions p WHERE p.space_id = s.id AND p.role_id = m.role_id), '{}')`.as('permissions'),
        sql<boolean>`EXISTS (SELECT 1 FROM work_items i WHERE i.space_id = s.id)`.as('has_items'),
        sql<number>`(SELECT count(*)::int FROM work_items i WHERE i.space_id = s.id AND i.deleted_at IS NULL)`.as('item_count'),
        sql<boolean>`EXISTS (SELECT 1 FROM stars st WHERE st.user_id = ${user.id} AND st.kind = 'space' AND st.target_id = s.id)`.as('starred'),
      ]);
    if (state === 'trash') q = q.where('s.deleted_at', 'is not', null);
    else if (state !== 'any') {
      q = q.where('s.deleted_at', 'is', null);
      q = state === 'active' ? q.where('s.archived_at', 'is', null) : q.where('s.archived_at', 'is not', null);
    }
    if (user.siteRole !== 'admin') q = q.where(canSeeSpace(sql.ref('s.id'), user));
    return q;
  }

  private async toDtos(
    rows: {
      id: number;
      key: string;
      name: string;
      description: string | null;
      category: string | null;
      icon: string;
      default_assignee: string;
      default_priority_id: number | null;
      archived_at: unknown;
      deleted_at: unknown;
      created_at: unknown;
      updated_at: unknown;
      lead_id: number | null;
      lead_username: string | null;
      lead_name: string | null;
      lead_avatar: string | null;
      lead_active: boolean | null;
      role_name: string | null;
      permissions: string[];
      has_items: boolean;
      item_count: number;
      starred: boolean;
    }[],
    user: AuthUser,
  ): Promise<SpaceDto[]> {
    const ids = rows.map((r) => r.id);
    const boards = ids.length
      ? await this.db.selectFrom('boards').select(['id', 'name', 'type', 'space_id']).where('space_id', 'in', ids).where('deleted_at', 'is', null).orderBy('id').execute()
      : [];
    const iso = (d: unknown) => (d ? (d as Date).toISOString() : null);
    return rows.map((r) => {
      const permissions = new Set<Permission>(r.permissions as Permission[]);
      if (user.siteRole === 'admin') SITE_ADMIN_PERMISSIONS.forEach((p) => permissions.add(p));
      return {
        id: r.id,
        key: r.key,
        name: r.name,
        description: r.description,
        category: r.category,
        icon: r.icon,
        lead: r.lead_id === null ? null : toSummary({ id: r.lead_id, username: r.lead_username, name: r.lead_name as string, avatar: r.lead_avatar, active: !!r.lead_active }),
        defaultAssignee: r.default_assignee as 'unassigned' | 'lead',
        defaultPriorityId: r.default_priority_id,
        keyEditable: !r.has_items,
        archivedAt: iso(r.archived_at),
        deletedAt: iso(r.deleted_at),
        purgeAt: r.deleted_at ? new Date((r.deleted_at as Date).getTime() + TRASH_DAYS * 86_400_000).toISOString() : null,
        itemCount: user.siteRole === 'admin' ? r.item_count : null,
        starred: r.starred,
        canAdminister: permissions.has('administer_space'),
        myRole: r.role_name,
        myPermissions: PERMISSIONS.filter((p) => permissions.has(p)),
        boards: boards.filter((b) => b.space_id === r.id).map((b) => ({ id: b.id, name: b.name, type: b.type as 'scrum' | 'kanban' })),
        createdAt: iso(r.created_at) as string,
        updatedAt: iso(r.updated_at) as string,
      };
    });
  }
}
