import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { sql, Selectable, Updateable } from 'kysely';
import { AuditService } from '../audit/audit.service';
import { AttemptLimiter } from '../auth/attempt-limiter';
import { tooManyAttempts } from '../auth/auth.service';
import { hashPassword, verifyPassword } from '../auth/password';
import { SessionService } from '../auth/session.service';
import { ApiError } from '../common/api-error';
import { decodeCursor, encodeCursor } from '../common/pagination';
import { DATABASE, Database } from '../db/database.module';
import type { Users } from '../db/types';
import { CreateUserDto, ListUsersQueryDto, UpdateProfileDto, UpdateUserDto, UserDto, UserListDto } from './users.dto';

type UserRow = Selectable<Users>;

const MAX_PASSWORD_CHANGE_FAILURES = 10;

// Never includes password_hash or sso_id: nothing that reaches a response or the audit log may hold them.
const USER_COLUMNS = [
  'id',
  'username',
  'name',
  'email',
  'employee_id',
  'avatar',
  'time_zone',
  'weekly_capacity_hours',
  'site_role',
  'active',
  'last_sign_in_at',
  'created_at',
  'updated_at',
] as const;

type PublicRow = Pick<UserRow, (typeof USER_COLUMNS)[number]>;

export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = Array.from(words[0] ?? '')[0] ?? '';
  const last = words.length > 1 ? (Array.from(words[words.length - 1])[0] ?? '') : '';
  return (first + last).toUpperCase();
}

function toDto(row: PublicRow): UserDto {
  return {
    id: row.id,
    username: row.username,
    displayName: row.name,
    email: row.email,
    employeeId: row.employee_id,
    avatarUrl: row.avatar,
    initials: initialsOf(row.name),
    timeZone: row.time_zone,
    weeklyCapacityHours: Number(row.weekly_capacity_hours),
    siteRole: row.site_role as UserDto['siteRole'],
    active: row.active,
    lastSignInAt: row.last_sign_in_at ? (row.last_sign_in_at as Date).toISOString() : null,
    createdAt: (row.created_at as Date).toISOString(),
    updatedAt: (row.updated_at as Date).toISOString(),
  };
}

function toColumns(dto: UpdateUserDto): Updateable<Users> {
  const columns: Updateable<Users> = {};
  if (dto.username !== undefined) columns.username = dto.username;
  if (dto.displayName !== undefined) columns.name = dto.displayName;
  if (dto.email !== undefined) columns.email = dto.email;
  if (dto.employeeId !== undefined) columns.employee_id = dto.employeeId;
  if (dto.avatarUrl !== undefined) columns.avatar = dto.avatarUrl;
  if (dto.timeZone !== undefined) columns.time_zone = dto.timeZone;
  if (dto.weeklyCapacityHours !== undefined) columns.weekly_capacity_hours = dto.weeklyCapacityHours;
  if (dto.siteRole !== undefined) columns.site_role = dto.siteRole;
  return columns;
}

/** Deleted accounts keep their row, so these stay taken too. */
function asConflict(err: unknown): unknown {
  const { code, constraint } = (err ?? {}) as { code?: string; constraint?: string };
  if (code !== '23505') return err;
  if (constraint === 'users_username_uniq') {
    return new ApiError(HttpStatus.CONFLICT, 'USERNAME_TAKEN', 'That username is already in use.', [
      { field: 'username', message: 'That username is already in use.' },
    ]);
  }
  if (constraint === 'users_email_uniq') {
    return new ApiError(HttpStatus.CONFLICT, 'EMAIL_TAKEN', 'That email is already in use.', [
      { field: 'email', message: 'That email is already in use.' },
    ]);
  }
  return err;
}

@Injectable()
export class UsersService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly sessions: SessionService,
    private readonly limiter: AttemptLimiter,
  ) {}

  async get(id: number): Promise<UserDto> {
    const row = await this.db.selectFrom('users').select(USER_COLUMNS).where('id', '=', id).where('deleted_at', 'is', null).executeTakeFirst();
    if (!row) throw ApiError.notFound();
    return toDto(row);
  }

  /** Ordered by display name, for the admin list (US-04). Deleted accounts are never listed. */
  async list(query: ListUsersQueryDto): Promise<UserListDto> {
    let q = this.db.selectFrom('users').select(USER_COLUMNS).where('deleted_at', 'is', null);
    if (query.status !== 'all') q = q.where('active', '=', query.status === 'active');
    if (query.search) {
      const pattern = `%${query.search.replace(/[\\%_]/g, '\\$&')}%`;
      q = q.where((eb) => eb.or([eb('name', 'ilike', pattern), eb('username', 'ilike', pattern), eb('email', 'ilike', pattern)]));
    }
    if (query.cursor) {
      const { name, id } = this.readCursor(query.cursor);
      q = q.where(sql<boolean>`(lower(name), id) > (lower(${name}), ${id}::int)`);
    }
    const rows = await q.orderBy(sql`lower(name)`).orderBy('id').limit(query.limit + 1).execute();
    const page = rows.slice(0, query.limit);
    const last = page[page.length - 1];
    return {
      items: page.map(toDto),
      nextCursor: rows.length > query.limit ? encodeCursor({ name: last.name, id: last.id }) : null,
    };
  }

  async create(dto: CreateUserDto, actorId: number): Promise<UserDto> {
    const passwordHash = await hashPassword(dto.password);
    try {
      return await this.db.transaction().execute(async (trx) => {
        const { username, displayName, email } = dto;
        const row = await trx
          .insertInto('users')
          .values({
            ...toColumns(dto),
            username,
            name: displayName,
            email,
            password_hash: passwordHash,
            created_by: actorId,
          })
          .returning(USER_COLUMNS)
          .executeTakeFirstOrThrow();
        await this.audit.record(
          { actorId, action: 'user.create', entity: 'user', entityId: row.id, detail: { username, email, siteRole: row.site_role } },
          trx,
        );
        return toDto(row);
      });
    } catch (err) {
      throw asConflict(err);
    }
  }

  /** Both the profile page and the admin edit come here; what each may send is set by its DTO. */
  async update(id: number, dto: UpdateProfileDto | UpdateUserDto, actorId: number): Promise<UserDto> {
    const patch = toColumns(dto);
    try {
      return await this.db.transaction().execute(async (trx) => {
        const admins = patch.site_role === 'user' ? await this.lockActiveAdmins(trx) : [];
        const before = await this.lockUser(trx, id);

        const changes: Record<string, { old: unknown; new: unknown }> = {};
        for (const [column, value] of Object.entries(patch)) {
          const old = before[column as keyof PublicRow];
          const same = column === 'weekly_capacity_hours' ? Number(old) === value : old === value;
          if (!same) changes[column] = { old, new: value };
        }
        if (Object.keys(changes).length === 0) return toDto(before);

        if (changes.site_role) this.assertNotLastAdmin(admins, id);
        const row = await trx.updateTable('users').set(patch).where('id', '=', id).returning(USER_COLUMNS).executeTakeFirstOrThrow();
        await this.audit.record({ actorId, action: 'user.update', entity: 'user', entityId: id, detail: { changes } }, trx);
        return toDto(row);
      });
    } catch (err) {
      throw asConflict(err);
    }
  }

  /** US-02. Other sessions end, in case the password changed because someone else had it. This one carries on. */
  async changeOwnPassword(id: number, currentPassword: string, newPassword: string, currentToken: string | null): Promise<void> {
    const key = `password-change:${id}`;
    if (this.limiter.isBlocked(key, MAX_PASSWORD_CHANGE_FAILURES)) throw tooManyAttempts();
    const user = await this.db.selectFrom('users').select('password_hash').where('id', '=', id).executeTakeFirstOrThrow();
    if (!(await verifyPassword(user.password_hash, currentPassword))) {
      this.limiter.recordFailure(key);
      // Not 401: the session is fine, and the client must not treat this as being signed out.
      throw new ApiError(HttpStatus.BAD_REQUEST, 'WRONG_PASSWORD', 'The current password is incorrect.', [
        { field: 'currentPassword', message: 'The current password is incorrect.' },
      ]);
    }
    this.limiter.clear(key);
    const passwordHash = await hashPassword(newPassword);
    await this.db.transaction().execute(async (trx) => {
      await trx.updateTable('users').set({ password_hash: passwordHash }).where('id', '=', id).execute();
      await this.sessions.revokeAllForUser(id, trx, currentToken);
      await this.audit.record({ actorId: id, action: 'user.password_change', entity: 'user', entityId: id }, trx);
    });
  }

  /** US-02, A-02: the admin's way back in for someone locked out. Ends all that user's sessions. */
  async resetPassword(id: number, newPassword: string, actorId: number): Promise<void> {
    const passwordHash = await hashPassword(newPassword);
    await this.db.transaction().execute(async (trx) => {
      await this.lockUser(trx, id);
      await trx.updateTable('users').set({ password_hash: passwordHash }).where('id', '=', id).execute();
      await this.sessions.revokeAllForUser(id, trx);
      await this.audit.record({ actorId, action: 'user.password_reset', entity: 'user', entityId: id }, trx);
    });
  }

  async deactivate(id: number, actorId: number): Promise<UserDto> {
    return this.db.transaction().execute(async (trx) => {
      const admins = await this.lockActiveAdmins(trx);
      const before = await this.lockUser(trx, id);
      if (!before.active) return toDto(before);
      this.assertNotLastAdmin(admins, id);
      const row = await trx.updateTable('users').set({ active: false }).where('id', '=', id).returning(USER_COLUMNS).executeTakeFirstOrThrow();
      await this.sessions.revokeAllForUser(id, trx);
      await this.audit.record({ actorId, action: 'user.deactivate', entity: 'user', entityId: id }, trx);
      return toDto(row);
    });
  }

  async reactivate(id: number, actorId: number): Promise<UserDto> {
    return this.db.transaction().execute(async (trx) => {
      const before = await this.lockUser(trx, id);
      if (before.active) return toDto(before);
      const row = await trx.updateTable('users').set({ active: true }).where('id', '=', id).returning(USER_COLUMNS).executeTakeFirstOrThrow();
      await this.audit.record({ actorId, action: 'user.reactivate', entity: 'user', entityId: id }, trx);
      return toDto(row);
    });
  }

  /** The row stays so work items, comments and history still name the person. Their credentials go. */
  async delete(id: number, actorId: number): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      const admins = await this.lockActiveAdmins(trx);
      await this.lockUser(trx, id);
      this.assertNotLastAdmin(admins, id);
      await trx
        .updateTable('users')
        .set({ deleted_at: sql`now()`, active: false, password_hash: null, sso_id: null })
        .where('id', '=', id)
        .execute();
      await this.sessions.revokeAllForUser(id, trx);
      await this.audit.record({ actorId, action: 'user.delete', entity: 'user', entityId: id }, trx);
    });
  }

  private async lockUser(trx: Database, id: number): Promise<PublicRow> {
    const row = await trx.selectFrom('users').select(USER_COLUMNS).where('id', '=', id).where('deleted_at', 'is', null).forUpdate().executeTakeFirst();
    if (!row) throw ApiError.notFound();
    return row;
  }

  /** Locked in id order, so two admins removing each other at once can't both pass the check, or deadlock. */
  private async lockActiveAdmins(trx: Database): Promise<number[]> {
    const rows = await trx
      .selectFrom('users')
      .select('id')
      .where('site_role', '=', 'admin')
      .where('active', '=', true)
      .where('deleted_at', 'is', null)
      .orderBy('id')
      .forUpdate()
      .execute();
    return rows.map((r) => r.id);
  }

  /** Accounts are only made by admins (A-01), so losing the last one would lock everybody out of administration. */
  private assertNotLastAdmin(activeAdmins: number[], id: number): void {
    if (activeAdmins.length === 1 && activeAdmins[0] === id) {
      throw ApiError.conflict('LAST_ADMIN', 'This is the only active site admin. Make someone else a site admin first.');
    }
  }

  private readCursor(cursor: string): { name: string; id: number } {
    const position = decodeCursor<{ name?: unknown; id?: unknown } | null>(cursor);
    const name = position?.name;
    const id = position?.id;
    if (typeof name !== 'string' || !Number.isInteger(id) || (id as number) < 1 || (id as number) > 2_147_483_647) {
      throw ApiError.badRequest('INVALID_CURSOR', 'The cursor is not valid.');
    }
    return { name, id: id as number };
  }
}
