import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiError } from '../common/api-error';
import { IS_PUBLIC, REQUIRED_SITE_ROLE } from './auth.decorators';
import type { AuthedRequest, SiteRole } from './auth.types';
import { SessionResolver } from './session-resolver';

/** Global and deny by default: a route is protected unless it says @Public(). */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionResolver,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const user = await this.sessions.resolve(req);
    if (!user) throw ApiError.unauthenticated();
    req.user = user;

    const role = this.reflector.getAllAndOverride<SiteRole | undefined>(REQUIRED_SITE_ROLE, targets);
    if (role && user.siteRole !== role) throw ApiError.forbidden();
    return true;
  }
}
