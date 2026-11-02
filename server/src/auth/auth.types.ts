import type { Request } from 'express';

export type SiteRole = 'admin' | 'user';
/** passwordChangeRequired: P-30, the session may only change the password or sign out. */
export type AuthUser = { id: number; siteRole: SiteRole; passwordChangeRequired?: boolean };
export type AuthedRequest = Request & { user?: AuthUser };
