import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { sql, Selectable, Updateable } from 'kysely';
import { AuditService } from '../audit/audit.service';
import { AttemptLimiter } from '../auth/attempt-limiter';
import { tooManyAttempts } from '../auth/auth.service';
import { hashPassword, verifyPassword } from '../auth/password';
import { SessionService } from '../auth/session.service';
import { ApiError } from '../common/api-error';
import { decodeCursor, encodeCursor } from '../common/pagination';
import { FileStorage } from '../storage/file-storage.service';
import { DATABASE, Database } from '../db/database.module';
import type { Users } from '../db/types';
import {
  CreateUserDto,
  ListUsersQueryDto,
  PasswordChangeReason,
  PREFERENCE_KEY,
  PREFERENCE_MAX_BYTES,
  PreferenceDto,
  UpdateProfileDto,
  UpdateUserDto,
  UserDto,
  UserListDto,
  UserLookupQueryDto,
  UserSummaryDto,
  UserSummaryListDto,
} from './users.dto';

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
  'password_change_reason',
  'last_sign_in_at',
  'created_at',
  'updated_at',
] as const;

type PublicRow = Pick<UserRow, (typeof USER_COLUMNS)[number]>;

export const FORMER_USER = 'Former user';

export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = Array.from(words[0] ?? '')[0] ?? '';
  const last = words.length > 1 ? (Array.from(words[words.length - 1])[0] ?? '') : '';
  return (first + last).toUpperCase();
}

/** Deleted users never reach this: every query that feeds it excludes them. */
function toDto(row: PublicRow): UserDto {
  return {
    id: row.id,
    username: row.username as string,
    displayName: row.name,
    email: row.email as string,
    employeeId: row.employee_id,
    avatarUrl: row.avatar,
    initials: initialsOf(row.name),
    timeZone: row.time_zone,
    weeklyCapacityHours: Number(row.weekly_capacity_hours),
    siteRole: row.site_role as UserDto['siteRole'],
    active: row.active,
    passwordChangeRequired: row.password_change_reason as PasswordChangeReason | null,
    lastSignInAt: row.last_sign_in_at ? (row.last_sign_in_at as Date).toISOString() : null,
    createdAt: (row.created_at as Date).toISOString(),
    updatedAt: (row.updated_at as Date).toISOString(),
  };
}

export type SummaryRow = { id: number; username: string | null; name: string; avatar: string | null; active: boolean };
export const SUMMARY_COLUMNS = ['id', 'username', 'name', 'avatar', 'active'] as const;

export function toSummary(row: SummaryRow): UserSummaryDto {
  return { id: row.id, username: row.username, displayName: row.name, avatarUrl: row.avatar, initials: initialsOf(row.name), active: row.active };
}

// Keys in audit details that name or identify a person, cleared when they are anonymised (P-29, P-38).
const PERSONAL_KEYS = new Set(['username', 'email', 'name', 'displayName', 'employee_id', 'avatar', 'ip']);

function scrub(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(scrub);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, PERSONAL_KEYS.has(k) ? '[removed]' : scrub(v)]));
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
    private readonly storage: FileStorage,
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
            password_change_reason: 'new_account',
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

  private async avatarFile(id: number): Promise<string | null> {
    return (await this.db.selectFrom('users').select('avatar_file').where('id', '=', id).executeTakeFirst())?.avatar_file ?? null;
  }

  /** Both the profile page and the admin edit come here; what each may send is set by its DTO. */
  async update(id: number, dto: UpdateProfileDto | UpdateUserDto, actorId: number): Promise<UserDto> {
    const patch = toColumns(dto);
    // Setting or clearing the avatar by URL replaces an uploaded photo (P-32), so its file goes too.
    const replacedFile = patch.avatar !== undefined ? await this.avatarFile(id) : null;
    try {
      const result = await this.db.transaction().execute(async (trx) => {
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
        if (changes.avatar) await trx.updateTable('users').set({ avatar_file: null }).where('id', '=', id).execute();
        await this.audit.record({ actorId, action: 'user.update', entity: 'user', entityId: id, detail: { changes } }, trx);
        return toDto(row);
      });
      if (replacedFile && (await this.avatarFile(id)) !== replacedFile) await this.storage.remove(replacedFile);
      return result;
    } catch (err) {
      throw asConflict(err);
    }
  }

  /**
   * US-02. Other sessions end, in case the password changed because someone else had it; this one carries on.
   * While a change is required (P-30) the current password isn't asked for: the user has just signed in with it.
   */
  async changeOwnPassword(id: number, currentPassword: string | undefined, newPassword: string, currentToken: string | null): Promise<void> {
    const key = `password-change:${id}`;
    if (this.limiter.isBlocked(key, MAX_PASSWORD_CHANGE_FAILURES)) throw tooManyAttempts();
    const user = await this.db.selectFrom('users').select(['password_hash', 'password_change_reason']).where('id', '=', id).executeTakeFirstOrThrow();
    if (user.password_change_reason === null) {
      if (currentPassword === undefined) throw ApiError.validation([{ field: 'currentPassword', message: 'currentPassword is required' }]);
      if (!(await verifyPassword(user.password_hash, currentPassword))) {
        this.limiter.recordFailure(key);
        // Not 401: the session is fine, and the client must not treat this as being signed out.
        throw new ApiError(HttpStatus.BAD_REQUEST, 'WRONG_PASSWORD', 'The current password is incorrect.', [
          { field: 'currentPassword', message: 'The current password is incorrect.' },
        ]);
      }
      this.limiter.clear(key);
    }
    if (user.password_hash && (await verifyPassword(user.password_hash, newPassword))) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'SAME_PASSWORD', 'Choose a password different from the current one.', [
        { field: 'newPassword', message: 'Choose a password different from the current one.' },
      ]);
    }
    const passwordHash = await hashPassword(newPassword);
    await this.db.transaction().execute(async (trx) => {
      await trx.updateTable('users').set({ password_hash: passwordHash, password_change_reason: null }).where('id', '=', id).execute();
      await this.sessions.revokeAllForUser(id, trx, currentToken);
      await this.audit.record({ actorId: id, action: 'user.password_change', entity: 'user', entityId: id, detail: { required: user.password_change_reason } }, trx);
    });
  }

  /** US-02, A-02: the admin's way back in for someone locked out. Ends all that user's sessions. */
  async resetPassword(id: number, newPassword: string, actorId: number): Promise<void> {
    const passwordHash = await hashPassword(newPassword);
    await this.db.transaction().execute(async (trx) => {
      await this.lockUser(trx, id);
      await trx.updateTable('users').set({ password_hash: passwordHash, password_change_reason: 'reset' }).where('id', '=', id).execute();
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

  /**
   * P-29, P-38: the row stays, so work, comments and history still link to someone, but everything identifying goes:
   * the person shows as "Former user", and their username and email are free for reuse. Text others wrote is untouched.
   */
  async delete(id: number, actorId: number): Promise<void> {
    const file = await this.avatarFile(id);
    await this.db.transaction().execute(async (trx) => {
      const admins = await this.lockActiveAdmins(trx);
      await this.lockUser(trx, id);
      this.assertNotLastAdmin(admins, id);
      await trx
        .updateTable('users')
        .set({
          deleted_at: sql`now()`,
          active: false,
          name: FORMER_USER,
          username: null,
          email: null,
          employee_id: null,
          avatar: null,
          avatar_file: null,
          password_hash: null,
          sso_id: null,
          password_change_reason: null,
        })
        .where('id', '=', id)
        .execute();
      await this.sessions.revokeAllForUser(id, trx);
      // Access and personal settings serve no one now.
      for (const table of ['space_members', 'user_preferences', 'watchers', 'stars', 'recent_items', 'recent_spaces', 'user_group_members', 'board_admins'] as const) {
        await trx.deleteFrom(table).where('user_id', '=', id).execute();
      }
      // The audit trail keeps what happened and the link to the row; details that named the person are cleared.
      const rows = await trx.selectFrom('audit_log').select(['id', 'detail']).where('entity', '=', 'user').where('entity_id', '=', String(id)).where('detail', 'is not', null).execute();
      for (const row of rows) {
        await trx.updateTable('audit_log').set({ detail: JSON.stringify(scrub(row.detail)) }).where('id', '=', row.id).execute();
      }
      await this.audit.record({ actorId, action: 'user.delete', entity: 'user', entityId: id, detail: { anonymised: true } }, trx);
    });
    await this.storage.remove(file);
  }

  /** Pickers (assignee, lead, people): active people only, as deactivated ones can't be given work (US-02). No emails. */
  async lookup(query: UserLookupQueryDto, spaceId: number | null): Promise<UserSummaryListDto> {
    let q = this.db.selectFrom('users').select(SUMMARY_COLUMNS).where('deleted_at', 'is', null).where('active', '=', true);
    if (spaceId !== null) q = q.where('id', 'in', (eb) => eb.selectFrom('space_members').select('user_id').where('space_id', '=', spaceId));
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
    return { items: page.map(toSummary), nextCursor: rows.length > query.limit ? encodeCursor({ name: last.name, id: last.id }) : null };
  }

  async preferences(userId: number): Promise<PreferenceDto[]> {
    const rows = await this.db.selectFrom('user_preferences').selectAll().where('user_id', '=', userId).orderBy('key').execute();
    return rows.map((r) => ({ key: r.key, value: r.value as Record<string, unknown>, updatedAt: (r.updated_at as Date).toISOString() }));
  }

  async preference(userId: number, key: string): Promise<PreferenceDto> {
    const row = await this.db.selectFrom('user_preferences').selectAll().where('user_id', '=', userId).where('key', '=', key).executeTakeFirst();
    if (!row) return { key, value: null, updatedAt: null };
    return { key: row.key, value: row.value as Record<string, unknown>, updatedAt: (row.updated_at as Date).toISOString() };
  }

  async putPreference(userId: number, key: string, value: Record<string, unknown>): Promise<PreferenceDto> {
    if (!PREFERENCE_KEY.test(key)) throw ApiError.validation([{ field: 'key', message: 'key must be a lowercase name, optionally with a suffix after a colon, such as tabs:PTB' }]);
    const json = JSON.stringify(value);
    if (Buffer.byteLength(json) > PREFERENCE_MAX_BYTES) throw ApiError.validation([{ field: 'value', message: `value must be at most ${PREFERENCE_MAX_BYTES / 1024} KB` }]);
    const row = await this.db
      .insertInto('user_preferences')
      .values({ user_id: userId, key, value: json })
      .onConflict((oc) => oc.columns(['user_id', 'key']).doUpdateSet({ value: json, updated_at: sql`now()` }))
      .returningAll()
      .executeTakeFirstOrThrow();
    return { key: row.key, value: row.value as Record<string, unknown>, updatedAt: (row.updated_at as Date).toISOString() };
  }

  async deletePreference(userId: number, key: string): Promise<void> {
    await this.db.deleteFrom('user_preferences').where('user_id', '=', userId).where('key', '=', key).execute();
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
