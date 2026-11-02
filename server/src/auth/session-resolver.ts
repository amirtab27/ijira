import { Injectable } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthUser } from './auth.types';

export const SESSION_COOKIE = 'ijira_session';

/** Turns a request into the signed-in user, or null. */
export abstract class SessionResolver {
  abstract resolve(req: Request): Promise<AuthUser | null>;
}

/** BE-0 skeleton: there is no sign-in yet, so nobody has a session. BE-1 replaces this with a sessions table lookup. */
@Injectable()
export class NoSessionResolver extends SessionResolver {
  async resolve(): Promise<AuthUser | null> {
    return null;
  }
}
