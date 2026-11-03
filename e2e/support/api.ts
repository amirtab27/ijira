// API helpers. Each APIRequestContext keeps its own cookies, so one context stands for one browser session.
import { expect, request, type APIRequestContext, type APIResponse } from '@playwright/test';
import { QA_ADMIN, QA_API_PORT } from '../scripts/paths.mjs';
import { query } from './db';

export const BASE_URL = `http://127.0.0.1:${QA_API_PORT}`;
export const PASSWORD = 'user-password-1';
export const ADMIN = QA_ADMIN;
export const SESSION_COOKIE = 'ijira_session';

export type UserDto = {
  id: number;
  username: string;
  displayName: string;
  email: string;
  employeeId: string | null;
  avatarUrl: string | null;
  initials: string;
  timeZone: string;
  weeklyCapacityHours: number;
  siteRole: 'admin' | 'user';
  active: boolean;
  lastSignInAt: string | null;
  passwordChangeRequired?: unknown;
};

const contexts: APIRequestContext[] = [];

export async function session(): Promise<APIRequestContext> {
  const ctx = await request.newContext({ baseURL: BASE_URL });
  contexts.push(ctx);
  return ctx;
}

export async function disposeAll(): Promise<void> {
  adminCtx = undefined; // its context is disposed below; the next spec file signs in again
  await Promise.all(contexts.splice(0).map((c) => c.dispose().catch(() => {})));
}

export function signInRequest(ctx: APIRequestContext, identifier: string, password: string): Promise<APIResponse> {
  return ctx.post('/api/v1/auth/sign-in', { data: { identifier, password } });
}

/**
 * Signs in and, if the server demands a new password first (P-30, BE-1R), sets one so the session is usable.
 * Returns the session and the password that now works.
 */
export async function signIn(identifier: string, password = PASSWORD): Promise<{ ctx: APIRequestContext; password: string }> {
  const ctx = await session();
  const res = await signInRequest(ctx, identifier, password);
  expect(res.status(), `sign-in as ${identifier}: ${await res.text()}`).toBe(200);
  const me = await (await ctx.get('/api/v1/me')).json();
  if (me.passwordChangeRequired) {
    const fresh = `${password}-changed`;
    const change = await ctx.post('/api/v1/me/password', { data: { currentPassword: password, newPassword: fresh } });
    expect(change.status(), await change.text()).toBe(204);
    return { ctx, password: fresh };
  }
  return { ctx, password };
}

let adminCtx: APIRequestContext | undefined;
export async function admin(): Promise<APIRequestContext> {
  // A UI test may have aged or ended the admin's sessions; sign in again if the cached one is dead.
  if (adminCtx && (await adminCtx.get('/api/v1/me')).status() === 401) {
    await adminCtx.dispose();
    adminCtx = undefined;
  }
  if (!adminCtx) adminCtx = (await signIn(ADMIN.username, ADMIN.password)).ctx;
  return adminCtx;
}
export function forgetAdmin() {
  adminCtx = undefined;
}

let counter = 0;
export function unique(prefix = 'qa'): string {
  return `${prefix}${Date.now().toString(36)}${(++counter).toString(36)}`;
}

/** Creates a user through the admin API. */
export async function createUser(extra: Record<string, unknown> = {}): Promise<UserDto & { password: string }> {
  const username = (extra.username as string) ?? unique('u');
  const body = { username, displayName: `Test ${username}`, email: `${username}@example.test`, password: PASSWORD, ...extra };
  const res = await (await admin()).post('/api/v1/users', { data: body });
  expect(res.status(), await res.text()).toBe(201);
  return { ...(await res.json()), password: body.password as string };
}

/** A new user, signed in, past any forced password change. */
export async function newSignedInUser(extra: Record<string, unknown> = {}) {
  const user = await createUser(extra);
  const { ctx, password } = await signIn(user.username, user.password);
  return { user, ctx, password };
}

export async function expectError(res: APIResponse, status: number, code?: string) {
  const text = await res.text();
  expect(res.status(), text).toBe(status);
  const body = JSON.parse(text);
  expect(Object.keys(body).filter((k) => k !== 'details').sort()).toEqual(['code', 'fieldErrors', 'message']); // details is optional (contract 0.7.0)
  expect(typeof body.message).toBe('string');
  expect(Array.isArray(body.fieldErrors)).toBe(true);
  if (code) expect(body.code).toBe(code);
  return body as { code: string; message: string; fieldErrors: { field: string; message: string }[] };
}

/** Number of active, undeleted site admins. Several tests need exactly one. */
export async function activeAdminIds(): Promise<number[]> {
  const rows = await query<{ id: number }>(
    "SELECT id FROM users WHERE site_role = 'admin' AND active AND deleted_at IS NULL ORDER BY id",
  );
  return rows.map((r) => r.id);
}

/** Puts the site back to one active admin, the bootstrapped QA admin, by demoting others directly in the database. */
export async function resetToSingleAdmin(): Promise<number> {
  const rows = await query<{ id: number }>('SELECT id FROM users WHERE username = $1', [ADMIN.username]);
  const id = rows[0].id;
  await query("UPDATE users SET site_role = 'user' WHERE site_role = 'admin' AND id <> $1", [id]);
  return id;
}
