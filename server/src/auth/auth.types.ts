import type { Request } from 'express';

export type SiteRole = 'admin' | 'user';
export type AuthUser = { id: number; siteRole: SiteRole };
export type AuthedRequest = Request & { user?: AuthUser };
