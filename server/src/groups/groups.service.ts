import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { ApiError } from '../common/api-error';
import { decodeCursor, encodeCursor } from '../common/pagination';
import { DATABASE, Database } from '../db/database.module';
import { SUMMARY_COLUMNS, toSummary } from '../users/users.service';
import { AddMembersDto, CreateGroupDto, GroupDeleteImpactDto, GroupDto, GroupListDto, GroupListQueryDto, GroupMemberListDto, UpdateGroupDto } from './groups.dto';
import { PageQueryDto } from '../common/pagination';

const nameTaken = () => new ApiError(409, 'NAME_TAKEN', 'A group with this name already exists.', [{ field: 'name', message: 'A group with this name already exists.' }]);

/** U-GRP, P-13: a name, a description and members. They carry no permissions in this build. */
@Injectable()
export class GroupsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  private async load(db: Database, id: number) {
    const g = await db.selectFrom('user_groups').selectAll().where('id', '=', id).where('deleted_at', 'is', null).executeTakeFirst();
    if (!g) throw ApiError.notFound();
    return g;
  }

  private async dto(id: number, user: AuthUser): Promise<GroupDto> {
    const g = await this.load(this.db, id);
    return this.toDto(g, user.siteRole === 'admin' ? (await this.counts([id])).get(id) ?? 0 : null, user);
  }

  private toDto(g: { id: number; name: string; description: string | null }, count: number | null, user: AuthUser): GroupDto {
    const admin = user.siteRole === 'admin';
    return { id: g.id, name: g.name, description: admin ? g.description : null, memberCount: admin ? count : null };
  }

  private async counts(ids: number[]): Promise<Map<number, number>> {
    if (ids.length === 0) return new Map();
    const rows = await this.db.selectFrom('user_group_members').select(['group_id', sql<number>`count(*)::int`.as('n')]).where('group_id', 'in', ids).groupBy('group_id').execute();
    return new Map(rows.map((r) => [r.group_id, r.n]));
  }

  async list(query: GroupListQueryDto, user: AuthUser): Promise<GroupListDto> {
    let q = this.db.selectFrom('user_groups').select(['id', 'name', 'description']).where('deleted_at', 'is', null);
    if (query.search) q = q.where('name', 'ilike', `%${query.search.replace(/[\\%_]/g, '\\$&')}%`);
    if (query.cursor) {
      const c = decodeCursor<{ name: string; id: number }>(query.cursor);
      q = q.where(sql<boolean>`(lower(name), id) > (lower(${c.name}), ${c.id}::int)`);
    }
    const rows = await q.orderBy(sql`lower(name)`).orderBy('id').limit(query.limit + 1).execute();
    const page = rows.slice(0, query.limit);
    const counts = user.siteRole === 'admin' ? await this.counts(page.map((g) => g.id)) : new Map<number, number>();
    const last = page[page.length - 1];
    return { items: page.map((g) => this.toDto(g, counts.get(g.id) ?? 0, user)), nextCursor: rows.length > query.limit && last ? encodeCursor({ name: last.name, id: last.id }) : null };
  }

  get(id: number, user: AuthUser) {
    return this.dto(id, user);
  }

  async create(dto: CreateGroupDto, user: AuthUser): Promise<GroupDto> {
    const id = await this.db.transaction().execute(async (trx) => {
      await this.assertFree(trx, dto.name, null);
      const row = await trx.insertInto('user_groups').values({ name: dto.name, description: dto.description?.trim() || null, created_by: user.id }).returning('id').executeTakeFirstOrThrow();
      await this.audit.record({ actorId: user.id, action: 'group.create', entity: 'group', entityId: row.id, detail: { name: dto.name } }, trx);
      return row.id;
    });
    return this.dto(id, user);
  }

  async update(id: number, dto: UpdateGroupDto, user: AuthUser): Promise<GroupDto> {
    await this.db.transaction().execute(async (trx) => {
      const before = await this.load(trx, id);
      const set: Record<string, unknown> = {};
      if (dto.name !== undefined && dto.name !== before.name) {
        await this.assertFree(trx, dto.name, id);
        set.name = dto.name;
      }
      if (dto.description !== undefined) set.description = dto.description?.trim() || null;
      if (Object.keys(set).length) {
        await trx.updateTable('user_groups').set(set).where('id', '=', id).execute();
        await this.audit.record({ actorId: user.id, action: 'group.update', entity: 'group', entityId: id, detail: { old: before.name, fields: Object.keys(set) } }, trx);
      }
    });
    return this.dto(id, user);
  }

  private async assertFree(db: Database, name: string, exceptId: number | null): Promise<void> {
    let q = db.selectFrom('user_groups').select('id').where('deleted_at', 'is', null).where(sql<boolean>`lower(name) = lower(${name})`);
    if (exceptId !== null) q = q.where('id', '!=', exceptId);
    if (await q.executeTakeFirst()) throw nameTaken();
  }

  async deleteImpact(id: number): Promise<GroupDeleteImpactDto> {
    await this.load(this.db, id);
    const row = await this.db.selectFrom('saved_filters').select(sql<number>`count(*)::int`.as('n')).where('deleted_at', 'is', null).where('sharing', '=', 'group').where('share_group_id', '=', id).executeTakeFirstOrThrow();
    return { filters: row.n };
  }

  /** Filters shared with the group become private to their owners (P-58). */
  async remove(id: number, user: AuthUser): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      const g = await this.load(trx, id);
      const filters = await trx.updateTable('saved_filters').set({ sharing: 'private', share_group_id: null }).where('share_group_id', '=', id).returning('id').execute();
      // Dashboards shared with the group become private to their owners too (P-73, as for filters).
      const dashboards = await trx.updateTable('dashboards').set({ sharing: 'private', share_group_id: null }).where('share_group_id', '=', id).returning('id').execute();
      await trx.deleteFrom('user_group_members').where('group_id', '=', id).execute();
      await trx.updateTable('user_groups').set({ deleted_at: new Date() }).where('id', '=', id).execute();
      await this.audit.record({ actorId: user.id, action: 'group.delete', entity: 'group', entityId: id, detail: { name: g.name, filtersMadePrivate: filters.length, dashboardsMadePrivate: dashboards.length } }, trx);
    });
  }

  async members(id: number, query: PageQueryDto & { search?: string }): Promise<GroupMemberListDto> {
    await this.load(this.db, id);
    let q = this.db
      .selectFrom('user_group_members as m')
      .innerJoin('users as u', 'u.id', 'm.user_id')
      .select([...SUMMARY_COLUMNS.map((c) => `u.${c}`), 'u.email'] as unknown as ['u.id'])
      .where('m.group_id', '=', id)
      .where('u.deleted_at', 'is', null);
    if (query.search) {
      const p = `%${query.search.replace(/[\\%_]/g, '\\$&')}%`;
      q = q.where((eb) => eb.or([eb('u.name', 'ilike', p), eb('u.username', 'ilike', p), eb('u.email', 'ilike', p)]));
    }
    if (query.cursor) {
      const c = decodeCursor<{ name: string; id: number }>(query.cursor);
      q = q.where(sql<boolean>`(lower(u.name), u.id) > (lower(${c.name}), ${c.id}::int)`);
    }
    const rows = (await q.orderBy(sql`lower(u.name)`).orderBy('u.id').limit(query.limit + 1).execute()) as unknown as { id: number; username: string | null; name: string; avatar: string | null; active: boolean; email: string | null }[];
    const page = rows.slice(0, query.limit);
    const last = page[page.length - 1];
    return { items: page.map((r) => ({ ...toSummary(r), email: r.email })), nextCursor: rows.length > query.limit && last ? encodeCursor({ name: last.name, id: last.id }) : null };
  }

  async addMembers(id: number, dto: AddMembersDto, user: AuthUser): Promise<void> {
    await this.load(this.db, id);
    const ids = [...new Set(dto.userIds)];
    if (ids.length === 0) return;
    const ok = await this.db.selectFrom('users').select('id').where('id', 'in', ids).where('active', '=', true).where('deleted_at', 'is', null).execute();
    if (ok.length !== ids.length) throw ApiError.validation([{ field: 'userIds', message: 'Choose active people.' }]);
    await this.db.transaction().execute(async (trx) => {
      await trx.insertInto('user_group_members').values(ids.map((user_id) => ({ group_id: id, user_id }))).onConflict((oc) => oc.doNothing()).execute();
      await this.audit.record({ actorId: user.id, action: 'group.members.add', entity: 'group', entityId: id, detail: { userIds: ids } }, trx);
    });
  }

  async removeMember(id: number, userId: number, user: AuthUser): Promise<void> {
    await this.load(this.db, id);
    await this.db.transaction().execute(async (trx) => {
      await trx.deleteFrom('user_group_members').where('group_id', '=', id).where('user_id', '=', userId).execute();
      await this.audit.record({ actorId: user.id, action: 'group.members.remove', entity: 'group', entityId: id, detail: { userId } }, trx);
    });
  }
}
