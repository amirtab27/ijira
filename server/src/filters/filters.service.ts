import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { ApiError } from '../common/api-error';
import { decodeCursor, encodeCursor } from '../common/pagination';
import { DATABASE, Database } from '../db/database.module';
import { IqlService } from '../iql/iql.service';
import { SpaceAccess } from '../spaces/space-access.service';
import { SUMMARY_COLUMNS, toSummary } from '../users/users.service';
import { filterVisible } from './filter-access';
import { BoardUseDto, CreateFilterDto, FilterListQueryDto, SavedFilterDto, SavedFilterListDto, SharingDto, UpdateFilterDto } from './filters.dto';

type Row = { id: number; name: string; query: string; owner_id: number; sharing: string; share_space_id: number | null; share_group_id: number | null; created_at: Date; updated_at: Date };
const nameTaken = () => new ApiError(409, 'NAME_TAKEN', 'You already have a filter with this name.', [{ field: 'name', message: 'You already have a filter with this name.' }]);

/** SE-04, P-58. */
@Injectable()
export class FiltersService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly iql: IqlService,
    private readonly access: SpaceAccess,
  ) {}

  private base(user: AuthUser) {
    return this.db.selectFrom('saved_filters as f').selectAll('f').where(filterVisible(user));
  }

  async toDtos(rows: Row[], user: AuthUser): Promise<SavedFilterDto[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const owners = new Map((await this.db.selectFrom('users').select(SUMMARY_COLUMNS).where('id', 'in', [...new Set(rows.map((r) => r.owner_id))]).execute()).map((u) => [u.id, toSummary(u)]));
    const spaces = new Map((await this.db.selectFrom('spaces').select(['id', 'key', 'name']).where('id', 'in', rows.flatMap((r) => (r.share_space_id ? [r.share_space_id] : []))).execute().catch(() => [])).map((s) => [s.id, s]));
    const groupIds = rows.flatMap((r) => (r.share_group_id ? [r.share_group_id] : []));
    const groups = new Map((groupIds.length ? await this.db.selectFrom('user_groups').select(['id', 'name']).where('id', 'in', groupIds).execute() : []).map((g) => [g.id, g.name]));
    const uses = new Map((await this.db.selectFrom('boards').select(['saved_filter_id', sql<number>`count(*)::int`.as('n')]).where('saved_filter_id', 'in', ids).where('deleted_at', 'is', null).groupBy('saved_filter_id').execute()).map((b) => [b.saved_filter_id!, b.n]));
    const starred = new Set((await this.db.selectFrom('stars').select('target_id').where('user_id', '=', user.id).where('kind', '=', 'filter').where('target_id', 'in', ids).execute()).map((s) => s.target_id));
    return rows.map((r) => {
      const space = r.share_space_id ? spaces.get(r.share_space_id) : undefined;
      return {
        id: r.id,
        name: r.name,
        query: r.query,
        owner: owners.get(r.owner_id) ?? null,
        sharing: { level: r.sharing as 'private', spaceKey: space?.key ?? null, spaceName: space?.name ?? null, groupId: r.share_group_id, groupName: r.share_group_id ? (groups.get(r.share_group_id) ?? null) : null },
        boardCount: uses.get(r.id) ?? 0,
        starred: starred.has(r.id),
        canEdit: r.owner_id === user.id || user.siteRole === 'admin',
        createdAt: r.created_at.toISOString(),
        updatedAt: r.updated_at.toISOString(),
      };
    });
  }

  async visible(id: number, user: AuthUser): Promise<Row> {
    const row = await this.base(user).where('f.id', '=', id).executeTakeFirst();
    if (!row) throw ApiError.notFound();
    return row as unknown as Row;
  }

  async get(id: number, user: AuthUser): Promise<SavedFilterDto> {
    return (await this.toDtos([await this.visible(id, user)], user))[0];
  }

  async list(query: FilterListQueryDto, user: AuthUser): Promise<SavedFilterListDto> {
    if (query.tab === 'all' && user.siteRole !== 'admin') throw ApiError.forbidden();
    let q = this.base(user);
    if (query.tab === 'mine') q = q.where('f.owner_id', '=', user.id);
    else if (query.tab === 'shared') {
      q = q.where('f.owner_id', '!=', user.id).where('f.sharing', '!=', 'private');
      if (query.ownerId) q = q.where('f.owner_id', '=', query.ownerId);
    } else if (query.tab === 'starred') q = q.where('f.id', 'in', (eb) => eb.selectFrom('stars').select('target_id').where('user_id', '=', user.id).where('kind', '=', 'filter'));
    if (query.search) q = q.where('f.name', 'ilike', `%${query.search.replace(/[\\%_]/g, '\\$&')}%`);
    if (query.cursor) {
      const c = decodeCursor<{ name: string; id: number }>(query.cursor);
      q = q.where(sql<boolean>`(lower(f.name), f.id) > (lower(${c.name}), ${c.id}::int)`);
    }
    const rows = (await q.orderBy(sql`lower(f.name)`).orderBy('f.id').limit(query.limit + 1).execute()) as unknown as Row[];
    const page = rows.slice(0, query.limit);
    const last = page[page.length - 1];
    return { items: await this.toDtos(page, user), nextCursor: rows.length > query.limit && last ? encodeCursor({ name: last.name, id: last.id }) : null };
  }

  private async sharingColumns(sharing: SharingDto | undefined, user: AuthUser) {
    const level = sharing?.level ?? 'private';
    if (level === 'space') {
      if (!sharing?.spaceKey) throw ApiError.validation([{ field: 'sharing.spaceKey', message: 'Choose a space.' }]);
      const { space } = await this.access.browse(sharing.spaceKey.toUpperCase(), user).catch(() => {
        throw ApiError.validation([{ field: 'sharing.spaceKey', message: 'Choose a space you can see.' }]);
      });
      return { sharing: 'space', share_space_id: space.id, share_group_id: null };
    }
    if (level === 'group') {
      const g = sharing?.groupId ? await this.db.selectFrom('user_groups').select('id').where('id', '=', sharing.groupId).where('deleted_at', 'is', null).executeTakeFirst() : undefined;
      if (!g) throw ApiError.validation([{ field: 'sharing.groupId', message: 'Choose a group.' }]);
      return { sharing: 'group', share_space_id: null, share_group_id: g.id };
    }
    return { sharing: level, share_space_id: null, share_group_id: null };
  }

  private async assertName(db: Database, ownerId: number, name: string, exceptId: number | null): Promise<void> {
    let q = db.selectFrom('saved_filters').select('id').where('owner_id', '=', ownerId).where('deleted_at', 'is', null).where(sql<boolean>`lower(name) = lower(${name})`);
    if (exceptId !== null) q = q.where('id', '!=', exceptId);
    if (await q.executeTakeFirst()) throw nameTaken();
  }

  async create(dto: CreateFilterDto, user: AuthUser): Promise<SavedFilterDto> {
    await this.iql.assertValid(dto.query, user);
    const cols = await this.sharingColumns(dto.sharing, user);
    const id = await this.db.transaction().execute(async (trx) => {
      await this.assertName(trx, user.id, dto.name, null);
      const row = await trx.insertInto('saved_filters').values({ name: dto.name, query: dto.query.trim(), owner_id: user.id, created_by: user.id, ...cols }).returning('id').executeTakeFirstOrThrow();
      await this.audit.record({ actorId: user.id, action: 'filter.create', entity: 'filter', entityId: row.id, detail: { name: dto.name, sharing: cols.sharing } }, trx);
      return row.id;
    });
    return this.get(id, user);
  }

  /** The owner or a site admin; others save a copy (search.md section 4.2). */
  async update(id: number, dto: UpdateFilterDto, user: AuthUser): Promise<SavedFilterDto> {
    const before = await this.visible(id, user);
    if (before.owner_id !== user.id && user.siteRole !== 'admin') throw ApiError.forbidden('Only the owner can change this filter. Save a copy instead.');
    const set: Record<string, unknown> = {};
    if (dto.query !== undefined) {
      await this.iql.assertValid(dto.query, user);
      set.query = dto.query.trim();
    }
    if (dto.sharing) Object.assign(set, await this.sharingColumns(dto.sharing, user));
    await this.db.transaction().execute(async (trx) => {
      if (dto.name !== undefined && dto.name !== before.name) {
        await this.assertName(trx, before.owner_id, dto.name, id);
        set.name = dto.name;
      }
      if (Object.keys(set).length) {
        await trx.updateTable('saved_filters').set(set).where('id', '=', id).execute();
        await this.audit.record({ actorId: user.id, action: 'filter.update', entity: 'filter', entityId: id, detail: { fields: Object.keys(set) } }, trx);
      }
    });
    return this.get(id, user);
  }

  async boardsUsing(id: number): Promise<BoardUseDto[]> {
    return (await this.db.selectFrom('boards as b').innerJoin('spaces as s', 's.id', 'b.space_id').select(['b.id', 'b.name', 's.key as spaceKey']).where('b.saved_filter_id', '=', id).where('b.deleted_at', 'is', null).orderBy('b.id').execute()) as BoardUseDto[];
  }

  /** Blocked while boards follow it (P-58). */
  async remove(id: number, user: AuthUser): Promise<void> {
    const f = await this.visible(id, user);
    if (f.owner_id !== user.id && user.siteRole !== 'admin') throw ApiError.forbidden();
    const boards = await this.boardsUsing(id);
    if (boards.length) {
      throw new ApiError(409, 'FILTER_IN_USE', `${boards.map((b) => b.name).join(', ')} use this filter.`, [], { boards });
    }
    await this.db.transaction().execute(async (trx) => {
      await trx.updateTable('saved_filters').set({ deleted_at: new Date() }).where('id', '=', id).execute();
      await trx.deleteFrom('stars').where('kind', '=', 'filter').where('target_id', '=', id).execute();
      await this.audit.record({ actorId: user.id, action: 'filter.delete', entity: 'filter', entityId: id, detail: { name: f.name } }, trx);
    });
  }
}
