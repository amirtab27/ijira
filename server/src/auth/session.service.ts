import { Inject, Injectable } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import { sql } from 'kysely';
import { createHash, randomBytes } from 'node:crypto';
import { cookieSecure } from '../config';
import { DATABASE, Database } from '../db/database.module';
import type { AuthUser, SiteRole } from './auth.types';
import { SESSION_COOKIE, SessionResolver } from './session-resolver';

/** N-SEC: a session ends after 8 hours with no request. */
export const SESSION_IDLE_SECONDS = 8 * 60 * 60;
/** Saves a write per request; the idle clock can therefore run up to this much early. */
const TOUCH_INTERVAL_SECONDS = 60;

const idleCutoff = sql<Date>`now() - make_interval(secs => ${SESSION_IDLE_SECONDS})`;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function cookieOptions(): CookieOptions {
  return { httpOnly: true, sameSite: 'lax', secure: cookieSecure(), path: '/' };
}

export function sessionToken(req: Request): string | null {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  return typeof token === 'string' && token ? token : null;
}

/** Only a hash of the token is stored, so reading the sessions table gives nobody a usable session. */
@Injectable()
export class SessionService extends SessionResolver {
  constructor(@Inject(DATABASE) private readonly db: Database) {
    super();
  }

  /** Reads the user on every request, so a role change or deactivation takes effect at once. */
  async resolve(req: Request): Promise<AuthUser | null> {
    const token = sessionToken(req);
    if (!token) return null;
    const tokenHash = hashToken(token);

    const row = await this.db
      .selectFrom('sessions as s')
      .innerJoin('users as u', 'u.id', 's.user_id')
      .select([
        'u.id',
        'u.site_role',
        'u.password_change_reason',
        sql<boolean>`s.last_seen_at < now() - make_interval(secs => ${TOUCH_INTERVAL_SECONDS})`.as('stale'),
      ])
      .where('s.token_hash', '=', tokenHash)
      .where('s.last_seen_at', '>', idleCutoff)
      .where('u.active', '=', true)
      .where('u.deleted_at', 'is', null)
      .executeTakeFirst();
    if (!row) return null;

    if (row.stale) {
      await this.db.updateTable('sessions').set({ last_seen_at: sql`now()` }).where('token_hash', '=', tokenHash).execute();
      if (req.res) this.setCookie(req.res, token);
    }
    return { id: row.id, siteRole: row.site_role as SiteRole, passwordChangeRequired: row.password_change_reason !== null };
  }

  /** Runs in the caller's transaction. Also clears out expired rows, so the table needs no scheduled job. */
  async create(userId: number, db: Database = this.db): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await db.deleteFrom('sessions').where('last_seen_at', '<=', idleCutoff).execute();
    await db.insertInto('sessions').values({ token_hash: hashToken(token), user_id: userId }).execute();
    return token;
  }

  /** Returns the user whose session ended, or null if the token matched none. */
  async revoke(token: string, db: Database = this.db): Promise<number | null> {
    const row = await db.deleteFrom('sessions').where('token_hash', '=', hashToken(token)).returning('user_id').executeTakeFirst();
    return row?.user_id ?? null;
  }

  async revokeAllForUser(userId: number, db: Database = this.db, exceptToken?: string | null): Promise<void> {
    let query = db.deleteFrom('sessions').where('user_id', '=', userId);
    if (exceptToken) query = query.where('token_hash', '!=', hashToken(exceptToken));
    await query.execute();
  }

  /** Renewed as the session is used, so the browser's copy lasts exactly as long as the server's idle limit. */
  setCookie(res: Response, token: string): void {
    res.cookie(SESSION_COOKIE, token, { ...cookieOptions(), maxAge: SESSION_IDLE_SECONDS * 1000 });
  }

  clearCookie(res: Response): void {
    res.clearCookie(SESSION_COOKIE, cookieOptions());
  }
}
