import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/audit.service';
import { ApiError } from '../common/api-error';
import { DATABASE, Database } from '../db/database.module';
import { AttemptLimiter } from './attempt-limiter';
import { verifyPassword } from './password';
import { SessionService } from './session.service';

const MAX_FAILURES_PER_IDENTIFIER_AND_IP = 10;
const MAX_FAILURES_PER_IP = 200;

export function tooManyAttempts() {
  return new ApiError(HttpStatus.TOO_MANY_REQUESTS, 'TOO_MANY_ATTEMPTS', 'Too many failed attempts. Try again in 15 minutes.');
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly sessions: SessionService,
    private readonly limiter: AttemptLimiter,
  ) {}

  /** Every failure gets the same answer, whether the account is unknown, deactivated or deleted, or the password is wrong (US-01). */
  async signIn(identifier: string, password: string, ip: string, previousToken: string | null): Promise<{ userId: number; token: string }> {
    const name = identifier.trim();
    const identifierKey = `sign-in:${name.toLowerCase()}|${ip}`;
    const ipKey = `sign-in-ip:${ip}`;
    // Counted whether or not the account exists, so being blocked reveals nothing about it.
    if (
      this.limiter.isBlocked(identifierKey, MAX_FAILURES_PER_IDENTIFIER_AND_IP) ||
      this.limiter.isBlocked(ipKey, MAX_FAILURES_PER_IP)
    ) {
      throw tooManyAttempts();
    }

    const user = await this.db
      .selectFrom('users')
      .select(['id', 'password_hash', 'active'])
      .where('deleted_at', 'is', null)
      .where((eb) =>
        eb.or([
          eb(sql`lower(username)`, '=', sql`lower(${name})`),
          eb(sql`lower(email)`, '=', sql`lower(${name})`),
        ]),
      )
      .executeTakeFirst();

    const passwordOk = await verifyPassword(user?.password_hash, password);
    if (!user || !passwordOk || !user.active) {
      this.limiter.recordFailure(identifierKey);
      this.limiter.recordFailure(ipKey);
      // Text that matches no account is left out of the log: it may be a password typed in the wrong box.
      if (user) await this.audit.record({ actorId: null, action: 'auth.sign_in_failed', entity: 'user', entityId: user.id, detail: { ip } });
      throw new ApiError(HttpStatus.UNAUTHORIZED, 'INVALID_CREDENTIALS', 'The username, email or password is incorrect.');
    }

    this.limiter.clear(identifierKey);
    const token = await this.db.transaction().execute(async (trx) => {
      if (previousToken) await this.sessions.revoke(previousToken, trx);
      const created = await this.sessions.create(user.id, trx);
      await trx.updateTable('users').set({ last_sign_in_at: sql`now()` }).where('id', '=', user.id).execute();
      await this.audit.record({ actorId: user.id, action: 'auth.sign_in', entity: 'user', entityId: user.id, detail: { ip } }, trx);
      return created;
    });
    return { userId: user.id, token };
  }

  async signOut(token: string | null): Promise<void> {
    if (!token) return;
    await this.db.transaction().execute(async (trx) => {
      const userId = await this.sessions.revoke(token, trx);
      if (userId !== null) await this.audit.record({ actorId: userId, action: 'auth.sign_out', entity: 'user', entityId: userId }, trx);
    });
  }
}
