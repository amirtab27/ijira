import { applyDecorators, createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { ApiExtension } from '@nestjs/swagger';
import type { AuthedRequest, AuthUser, SiteRole } from './auth.types';

export const IS_PUBLIC = 'auth:isPublic';
export const REQUIRED_SITE_ROLE = 'auth:requiredSiteRole';
export const OPENAPI_PUBLIC_MARK = 'x-public';
export const ALLOWED_DURING_PASSWORD_CHANGE = 'auth:allowedDuringPasswordChange';

/** Still open to a session whose user must choose a new password (P-30). Everything else answers 403 PASSWORD_CHANGE_REQUIRED. */
export const AllowDuringPasswordChange = () => SetMetadata(ALLOWED_DURING_PASSWORD_CHANGE, true);

/** Opens a route to signed-out callers. Every other route needs a session. */
export const Public = () => applyDecorators(SetMetadata(IS_PUBLIC, true), ApiExtension(OPENAPI_PUBLIC_MARK, true));

/** Restricts a route to a site role (US-05). Space permissions are a separate check, from BE-2. */
export const RequireSiteRole = (role: SiteRole) => SetMetadata(REQUIRED_SITE_ROLE, role);

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest<AuthedRequest>().user as AuthUser,
);
