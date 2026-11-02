import type { Request } from 'express';
import type { AuthUser } from './auth.types';

export const SESSION_COOKIE = 'ijira_session';

/** Turns a request into the signed-in user, or null. */
export abstract class SessionResolver {
  abstract resolve(req: Request): Promise<AuthUser | null>;
}
