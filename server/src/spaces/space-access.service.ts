import { Global, Inject, Injectable, Module } from '@nestjs/common';
import { Expression, RawBuilder, sql } from 'kysely';
import type { AuthUser } from '../auth/auth.types';
import { ApiError } from '../common/api-error';
import { DATABASE, Database } from '../db/database.module';
import { Permission, SITE_ADMIN_PERMISSIONS } from './permissions';

export type SpaceContext = {
  space: { id: number; key: string; name: string; archived: boolean };
  roleName: string | null;
  permissions: Set<Permission>;
};

/**
 * Every space-scoped route comes through here. Not able to browse means 404, so a hidden space looks like a missing
 * one (P-14); able to browse but lacking the permission means 403.
 */
@Injectable()
export class SpaceAccess {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async forKey(key: string, user: AuthUser): Promise<SpaceContext> {
    return this.build(await this.spaceQuery().where('key', '=', key).executeTakeFirst(), user);
  }

  async forId(id: number, user: AuthUser): Promise<SpaceContext> {
    return this.build(await this.spaceQuery().where('id', '=', id).executeTakeFirst(), user);
  }

  /** Reading in a space the caller can see. */
  browse(key: string, user: AuthUser): Promise<SpaceContext> {
    return this.forKey(key, user);
  }

  /** Space settings. Archived spaces are read-only until restored. */
  async administer(key: string, user: AuthUser): Promise<SpaceContext> {
    const context = await this.forKey(key, user);
    this.require(context, 'administer_space');
    this.requireWritable(context);
    return context;
  }

  require(context: SpaceContext, permission: Permission): void {
    if (!context.permissions.has(permission)) throw ApiError.forbidden();
  }

  requireWritable(context: SpaceContext): void {
    if (context.space.archived) throw ApiError.conflict('SPACE_ARCHIVED', 'This space is archived. Restore it to make changes.');
  }

  private spaceQuery() {
    return this.db.selectFrom('spaces').select(['id', 'key', 'name', 'archived_at']).where('deleted_at', 'is', null);
  }

  private async build(
    space: { id: number; key: string; name: string; archived_at: unknown } | undefined,
    user: AuthUser,
  ): Promise<SpaceContext> {
    if (!space) throw ApiError.notFound();
    const member = await this.db
      .selectFrom('space_members as m')
      .innerJoin('space_roles as r', 'r.id', 'm.role_id')
      .select(['r.id', 'r.name'])
      .where('m.space_id', '=', space.id)
      .where('m.user_id', '=', user.id)
      .executeTakeFirst();

    const permissions = new Set<Permission>(user.siteRole === 'admin' ? SITE_ADMIN_PERMISSIONS : []);
    if (member) {
      const grants = await this.db.selectFrom('space_permissions').select('permission').where('space_id', '=', space.id).where('role_id', '=', member.id).execute();
      for (const grant of grants) permissions.add(grant.permission as Permission);
    }

    const archived = space.archived_at !== null;
    // Archived spaces are out of sight for everyone but their administrators.
    if (!permissions.has('browse_space') || (archived && !permissions.has('administer_space'))) throw ApiError.notFound();
    return { space: { id: space.id, key: space.key, name: space.name, archived }, roleName: member?.name ?? null, permissions };
  }
}

/**
 * SQL test that the space with this id is one the user can see (P-14), for lists that must leave hidden spaces out.
 * Mirrors SpaceAccess: site admins see all; archived spaces only their administrators.
 */
export function canSeeSpace(spaceId: Expression<number | null>, user: AuthUser): RawBuilder<boolean> {
  if (user.siteRole === 'admin') return sql<boolean>`true`;
  return sql<boolean>`EXISTS (
    SELECT 1 FROM space_members m
    JOIN spaces vs ON vs.id = m.space_id
    JOIN space_permissions p ON p.space_id = m.space_id AND p.role_id = m.role_id AND p.permission = 'browse_space'
    WHERE m.space_id = ${spaceId} AND m.user_id = ${user.id} AND vs.deleted_at IS NULL
      AND (vs.archived_at IS NULL OR EXISTS (
        SELECT 1 FROM space_permissions a WHERE a.space_id = m.space_id AND a.role_id = m.role_id AND a.permission = 'administer_space')))`;
}

@Global()
@Module({ providers: [SpaceAccess], exports: [SpaceAccess] })
export class SpaceAccessModule {}
