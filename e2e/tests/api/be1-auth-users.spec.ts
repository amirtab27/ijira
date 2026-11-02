// BE-1: sign-in, sessions, users, profile, site roles (US-01 to US-05, N-SEC).
// Tests tagged @BE-1R cover P-29 to P-31 and P-38 and are skipped as expected-pending on a build that doesn't have BE-1R
// (detected from the contract: UserDto.passwordChangeRequired).
import { expect, test } from '@playwright/test';
import { query } from '../../support/db';
import {
  activeAdminIds, ADMIN, admin, createUser, disposeAll, expectError, newSignedInUser, PASSWORD, resetToSingleAdmin, session,
  SESSION_COOKIE, signIn, signInRequest, unique,
} from '../../support/api';
import { check, contract } from '../../support/openapi';

const be1r = 'passwordChangeRequired' in (contract.components.schemas.UserDto.properties ?? {});
const pendingBe1r = () => test.skip(!be1r, 'expected-pending: BE-1R not in this build');

test.afterAll(disposeAll);
test.beforeEach(async () => {
  // Tests that promote users leave extra admins behind; each test starts with the QA admin alone.
  await resetToSingleAdmin();
});

test.describe('US-01 sign-in', () => {
  test('username and email both work, in any case; the cookie is HttpOnly and SameSite=Lax @US-01 @US-04', async () => {
    const user = await createUser();
    for (const id of [user.username, user.username.toUpperCase(), user.email, user.email.toUpperCase(), `  ${user.username}  `]) {
      const ctx = await session();
      const res = await signInRequest(ctx, id, user.password);
      expect(res.status(), `identifier "${id}"`).toBe(200);
      const body = await res.json();
      expect(body.id).toBe(user.id);
      expect(check(body, 'UserDto')).toEqual([]);
      const cookie = res.headersArray().find((h) => h.name.toLowerCase() === 'set-cookie')!.value;
      expect(cookie).toContain(`${SESSION_COOKIE}=`);
      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/SameSite=Lax/i);
    }
  });

  test('every failure gets the same 401 answer: wrong password, unknown name, deactivated, deleted @US-01', async () => {
    const wrong = await createUser();
    const off = await createUser();
    await (await admin()).post(`/api/v1/users/${off.id}/deactivate`);
    const gone = await createUser();
    await (await admin()).delete(`/api/v1/users/${gone.id}`);
    const messages = new Set<string>();
    const attempts: [string, string][] = [
      [wrong.username, 'not-the-password'], [unique('nobody'), PASSWORD], [off.username, off.password], [gone.username, gone.password],
    ];
    for (const [id, pw] of attempts) {
      const body = await expectError(await signInRequest(await session(), id, pw), 401, 'INVALID_CREDENTIALS');
      messages.add(body.message);
    }
    expect([...messages]).toHaveLength(1);
  });

  test('no response ever carries a password hash @N-SEC', async () => {
    const user = await createUser();
    const ctx = (await signIn(user.username, user.password)).ctx;
    const a = await admin();
    const bodies = [
      await (await a.get('/api/v1/users')).text(),
      await (await a.get(`/api/v1/users/${user.id}`)).text(),
      await (await ctx.get('/api/v1/me')).text(),
    ];
    for (const text of bodies) expect(text).not.toMatch(/password_?hash|\$argon2|\$2[aby]\$|"password"/i);
  });

  test('blocks after 10 failures for one name, even with the right password; other names are unaffected @US-01 @N-SEC', async () => {
    const victim = await createUser();
    const other = await createUser();
    const ctx = await session();
    for (let i = 0; i < 10; i++) await expectError(await signInRequest(ctx, victim.username, 'wrong-password'), 401, 'INVALID_CREDENTIALS');
    await expectError(await signInRequest(ctx, victim.username, victim.password), 429, 'TOO_MANY_ATTEMPTS');
    // An unknown name is counted the same way, so the answer does not reveal whether an account exists.
    const ghost = unique('ghost');
    for (let i = 0; i < 10; i++) await signInRequest(ctx, ghost, 'wrong-password');
    await expectError(await signInRequest(ctx, ghost, 'wrong-password'), 429, 'TOO_MANY_ATTEMPTS');
    expect((await signInRequest(await session(), other.username, other.password)).status()).toBe(200);
  });

  test('malformed sign-in bodies are 400 in the shared error shape @US-01', async () => {
    const ctx = await session();
    for (const data of [{}, { identifier: 'x' }, { password: 'x' }, { identifier: 1, password: 2 }, { identifier: 'a', password: 'b', extra: true }]) {
      await expectError(await ctx.post('/api/v1/auth/sign-in', { data }), 400, 'VALIDATION_FAILED');
    }
  });

  test('sign-in stamps last sign-in, visible in the admin list @US-04', async () => {
    const user = await createUser();
    const a = await admin();
    expect((await (await a.get(`/api/v1/users/${user.id}`)).json()).lastSignInAt).toBeNull();
    await signIn(user.username, user.password);
    const after = (await (await a.get(`/api/v1/users/${user.id}`)).json()).lastSignInAt;
    expect(Date.now() - Date.parse(after)).toBeLessThan(60_000);
    const list = await (await a.get('/api/v1/users', { params: { search: user.username } })).json();
    expect(list.items[0].lastSignInAt).toBe(after);
  });
});

test.describe('N-SEC sessions', () => {
  test('sign-out ends the session: the same cookie is refused afterwards; sign-out is safe to repeat @N-SEC', async () => {
    const { ctx } = await newSignedInUser();
    expect((await ctx.get('/api/v1/me')).status()).toBe(200);
    const cookie = (await ctx.storageState()).cookies.find((c) => c.name === SESSION_COOKIE)!.value;
    expect((await ctx.post('/api/v1/auth/sign-out')).status()).toBe(204);
    await expectError(await ctx.get('/api/v1/me'), 401, 'UNAUTHENTICATED');
    const replay = await (await session()).get('/api/v1/me', { headers: { cookie: `${SESSION_COOKIE}=${cookie}` } });
    await expectError(replay, 401, 'UNAUTHENTICATED');
    expect((await (await session()).post('/api/v1/auth/sign-out')).status()).toBe(204);
  });

  test('a session idle for more than 8 hours is refused; activity keeps it alive @N-SEC @US-01', async () => {
    const { user, ctx } = await newSignedInUser();
    await query("UPDATE sessions SET last_seen_at = now() - interval '7 hours 50 minutes' WHERE user_id = $1", [user.id]);
    expect((await ctx.get('/api/v1/me')).status()).toBe(200);
    // The request above renewed it, so 7h50m more of idle time is again within the limit.
    await query("UPDATE sessions SET last_seen_at = now() - interval '7 hours 50 minutes' WHERE user_id = $1", [user.id]);
    expect((await ctx.get('/api/v1/me')).status()).toBe(200);
    await query("UPDATE sessions SET last_seen_at = now() - interval '8 hours 5 minutes' WHERE user_id = $1", [user.id]);
    await expectError(await ctx.get('/api/v1/me'), 401, 'UNAUTHENTICATED');
  });

  test('the database holds only a hash of the session token @N-SEC', async () => {
    const { user, ctx } = await newSignedInUser();
    const token = decodeURIComponent((await ctx.storageState()).cookies.find((c) => c.name === SESSION_COOKIE)!.value);
    const rows = await query<{ token_hash: string }>('SELECT token_hash FROM sessions WHERE user_id = $1', [user.id]);
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r.token_hash).not.toBe(token);
    const stored = await query<{ n: string }>('SELECT count(*) n FROM sessions WHERE token_hash = $1', [token]);
    expect(Number(stored[0].n)).toBe(0);
  });

  test('passwords are stored hashed, never as typed @N-SEC', async () => {
    const user = await createUser();
    const [row] = await query<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [user.id]);
    expect(row.password_hash).toMatch(/^\$(argon2|2[aby]\$)/);
    expect(row.password_hash).not.toContain(user.password);
  });
});

test.describe('US-05 site roles', () => {
  test('a User gets 403 on every site admin API; admin APIs are open to admins @US-05', async () => {
    const { ctx } = await newSignedInUser();
    const target = await createUser();
    const calls: [string, string, unknown?][] = [
      ['GET', '/api/v1/users'],
      ['POST', '/api/v1/users', { username: unique('x'), displayName: 'X', email: `${unique('x')}@example.test`, password: PASSWORD }],
      ['GET', `/api/v1/users/${target.id}`],
      ['PATCH', `/api/v1/users/${target.id}`, { displayName: 'Z' }],
      ['DELETE', `/api/v1/users/${target.id}`],
      ['POST', `/api/v1/users/${target.id}/password`, { newPassword: PASSWORD }],
      ['POST', `/api/v1/users/${target.id}/deactivate`],
      ['POST', `/api/v1/users/${target.id}/reactivate`],
      ['PUT', '/api/v1/settings/product-name', { productName: 'Nope' }],
    ];
    for (const [method, path, data] of calls) {
      const res = await ctx.fetch(path, { method, data: data as object | undefined });
      await expectError(res, 403, 'FORBIDDEN');
    }
    const after = await (await (await admin()).get(`/api/v1/users/${target.id}`)).json();
    expect(after.displayName).toBe(target.displayName);
    expect(after.active).toBe(true);
  });

  test('a role change applies to a live session at once @US-05', async () => {
    const { user, ctx } = await newSignedInUser();
    expect((await ctx.get('/api/v1/users')).status()).toBe(403);
    expect((await (await admin()).patch(`/api/v1/users/${user.id}`, { data: { siteRole: 'admin' } })).status()).toBe(200);
    expect((await ctx.get('/api/v1/users')).status()).toBe(200);
    expect((await (await admin()).patch(`/api/v1/users/${user.id}`, { data: { siteRole: 'user' } })).status()).toBe(200);
    expect((await ctx.get('/api/v1/users')).status()).toBe(403);
  });

  test('the last active admin cannot be demoted, deactivated or deleted; a second admin lifts the block @US-05 @US-02 @P-33', async () => {
    const a = await admin();
    const id = (await activeAdminIds())[0];
    await expectError(await a.patch(`/api/v1/users/${id}`, { data: { siteRole: 'user' } }), 409, 'LAST_ADMIN');
    await expectError(await a.post(`/api/v1/users/${id}/deactivate`), 409, 'LAST_ADMIN');
    await expectError(await a.delete(`/api/v1/users/${id}`), 409, 'LAST_ADMIN');
    expect(await activeAdminIds()).toEqual([id]);
    const second = await createUser({ siteRole: 'admin' });
    expect((await a.patch(`/api/v1/users/${second.id}`, { data: { siteRole: 'user' } })).status()).toBe(200);
  });

  test('two admins removing each other at once leave exactly one @US-05 @P-33', async () => {
    const a = await admin();
    const second = await createUser({ siteRole: 'admin' });
    const { ctx: secondCtx } = await signIn(second.username, second.password);
    const first = (await activeAdminIds())[0];
    const results = await Promise.all([
      a.post(`/api/v1/users/${second.id}/deactivate`),
      secondCtx.post(`/api/v1/users/${first}/deactivate`),
    ]);
    const statuses = results.map((r) => r.status()).sort();
    expect(statuses, 'one succeeds, one is refused (or the second session is already ended)').not.toEqual([200, 200]);
    expect((await activeAdminIds()).length).toBeGreaterThanOrEqual(1);
  });
});

test.describe('US-02 admin user management', () => {
  test('create validates and reports duplicates on the field; username may not contain @ @US-02 @A-01', async () => {
    const a = await admin();
    const base = { username: unique('v'), displayName: 'V', email: `${unique('v')}@example.test`, password: PASSWORD };
    expect((await a.post('/api/v1/users', { data: base })).status()).toBe(201);
    const dupUser = await expectError(await a.post('/api/v1/users', { data: { ...base, email: `${unique('v')}@example.test` } }), 409);
    expect(dupUser.fieldErrors.map((f) => f.field)).toContain('username');
    const dupMail = await expectError(
      await a.post('/api/v1/users', { data: { ...base, username: unique('v'), email: base.email.toUpperCase() } }), 409);
    expect(dupMail.fieldErrors.map((f) => f.field)).toContain('email');
    const bad: Record<string, unknown>[] = [
      { ...base, username: 'a@b' }, { ...base, username: 'x' }, { ...base, username: unique('w'), email: 'not-an-email' },
      { ...base, username: unique('w'), displayName: '' }, { ...base, username: unique('w'), siteRole: 'owner' },
      { ...base, username: unique('w'), timeZone: '+05:30' }, { ...base, username: unique('w'), weeklyCapacityHours: 169 },
    ];
    for (const data of bad) await expectError(await a.post('/api/v1/users', { data }), 400, 'VALIDATION_FAILED');
  });

  test('passwords: 8 to 128 characters accepted, outside refused, no other rule @US-01 @P-30', async () => {
    const a = await admin();
    for (const [pw, ok] of [['1234567', false], ['12345678', true], ['x'.repeat(128), true], ['x'.repeat(129), false], ['aaaaaaaa', true]] as const) {
      const res = await a.post('/api/v1/users', {
        data: { username: unique('p'), displayName: 'P', email: `${unique('p')}@example.test`, password: pw },
      });
      expect(res.status(), `length ${pw.length}`).toBe(ok ? 201 : 400);
    }
  });

  test('a user changes their own password: needs the current one, ends their other sessions @US-02', async () => {
    const { user, ctx, password } = await newSignedInUser();
    const other = (await signIn(user.username, password)).ctx;
    const wrong = await ctx.post('/api/v1/me/password', { data: { currentPassword: 'nope-nope-nope', newPassword: 'brand-new-password' } });
    expect(wrong.status()).toBeGreaterThanOrEqual(400);
    expect(wrong.status()).toBeLessThan(500);
    const short = await ctx.post('/api/v1/me/password', { data: { currentPassword: password, newPassword: 'short' } });
    await expectError(short, 400, 'VALIDATION_FAILED');
    const ok = await ctx.post('/api/v1/me/password', { data: { currentPassword: password, newPassword: 'brand-new-password' } });
    expect(ok.status()).toBe(204);
    expect((await ctx.get('/api/v1/me')).status(), 'the session that changed it survives').toBe(200);
    expect((await other.get('/api/v1/me')).status(), 'other sessions end').toBe(401);
    await expectError(await signInRequest(await session(), user.username, password), 401, 'INVALID_CREDENTIALS');
    expect((await signInRequest(await session(), user.username, 'brand-new-password')).status()).toBe(200);
  });

  test('an admin reset ends that user\'s sessions, the new password works, and the log holds no secret @US-02 @N-SEC', async () => {
    const { user, ctx, password } = await newSignedInUser();
    const secret = 'reset-secret-value-9';
    const res = await (await admin()).post(`/api/v1/users/${user.id}/password`, { data: { newPassword: secret } });
    expect(res.status(), await res.text()).toBe(204);
    expect((await ctx.get('/api/v1/me')).status()).toBe(401);
    await expectError(await signInRequest(await session(), user.username, password), 401, 'INVALID_CREDENTIALS');
    expect((await signInRequest(await session(), user.username, secret)).status()).toBe(200);
    const log = await query<{ detail: unknown }>("SELECT detail FROM audit_log WHERE entity = 'user' AND entity_id = $1", [String(user.id)]);
    expect(log.length).toBeGreaterThan(0);
    expect(JSON.stringify(log)).not.toContain(secret);
    expect(JSON.stringify(log)).not.toContain(password);
  });

  test('deactivate ends sessions and blocks sign-in, keeps the record, and reactivate undoes it @US-02', async () => {
    const { user, ctx, password } = await newSignedInUser();
    const a = await admin();
    const off = await a.post(`/api/v1/users/${user.id}/deactivate`);
    expect(off.status()).toBe(200);
    expect((await off.json()).active).toBe(false);
    expect((await ctx.get('/api/v1/me')).status()).toBe(401);
    await expectError(await signInRequest(await session(), user.username, password), 401, 'INVALID_CREDENTIALS');
    const kept = await a.get(`/api/v1/users/${user.id}`);
    expect(kept.status()).toBe(200);
    expect((await kept.json()).username).toBe(user.username);
    const listed = await (await a.get('/api/v1/users', { params: { status: 'deactivated', search: user.username } })).json();
    expect(listed.items.map((u: { id: number }) => u.id)).toContain(user.id);
    expect((await a.post(`/api/v1/users/${user.id}/reactivate`)).status()).toBe(200);
    expect((await signIn(user.username, password)).ctx).toBeTruthy();
  });

  test('a deleted user cannot sign in, is gone from the active list and answers 404 @US-02', async () => {
    const user = await createUser();
    const a = await admin();
    expect((await a.delete(`/api/v1/users/${user.id}`)).status()).toBe(204);
    await expectError(await signInRequest(await session(), user.username, user.password), 401, 'INVALID_CREDENTIALS');
    const row = await query<{ active: boolean; password_hash: string | null; deleted_at: Date | null }>(
      'SELECT active, password_hash, deleted_at FROM users WHERE id = $1', [user.id]);
    expect(row[0].deleted_at).not.toBeNull();
    expect(row[0].password_hash).toBeNull();
    await expectError(await a.delete(`/api/v1/users/${user.id}`), 404, 'NOT_FOUND');
  });

  test('delete anonymises: "Former user", username, email, employee ID and avatar cleared and reusable, two can coexist @US-02 @P-29 @P-38 @BE-1R', async () => {
    pendingBe1r();
    const a = await admin();
    const first = await createUser({ employeeId: unique('E') });
    const second = await createUser();
    await a.delete(`/api/v1/users/${first.id}`);
    await a.delete(`/api/v1/users/${second.id}`);
    const rows = await query<Record<string, unknown>>(
      'SELECT name, username, email, employee_id, avatar, password_hash FROM users WHERE id = ANY($1)', [[first.id, second.id]]);
    expect(rows).toHaveLength(2);
    for (const r of rows) {
      expect(r.name).toBe('Former user');
      expect([r.username, r.email, r.employee_id, r.avatar, r.password_hash]).toEqual([null, null, null, null, null]);
    }
    // The freed username and email can be used again.
    const reuse = await a.post('/api/v1/users', {
      data: { username: first.username, displayName: 'New', email: first.email, password: PASSWORD },
    });
    expect(reuse.status(), await reuse.text()).toBe(201);
  });
});

test.describe('US-03 profile and US-04 admin list', () => {
  test('defaults: capacity 40, zone UTC, initials avatar @US-03', async () => {
    const user = await createUser({ displayName: 'Asha Rao' });
    expect(user.weeklyCapacityHours).toBe(40);
    expect(user.timeZone).toBe('UTC');
    expect(user.avatarUrl).toBeNull();
    expect(user.initials).toBe('AR');
    expect(user.siteRole).toBe('user');
    expect(check(user, 'UserDto').filter((p) => !p.includes('password'))).toEqual([]);
  });

  test('self-edit of display name, time zone and avatar works; an unchanged edit writes no audit row @US-03', async () => {
    const { user, ctx } = await newSignedInUser();
    const res = await ctx.patch('/api/v1/me', { data: { displayName: 'Renamed Person', timeZone: 'Asia/Kolkata', avatarUrl: 'https://example.test/a.png' } });
    expect(res.status(), await res.text()).toBe(200);
    const body = await res.json();
    expect([body.displayName, body.timeZone, body.avatarUrl, body.initials]).toEqual(['Renamed Person', 'Asia/Kolkata', 'https://example.test/a.png', 'RP']);
    const [{ n: before }] = await query<{ n: string }>("SELECT count(*) n FROM audit_log WHERE entity='user' AND entity_id=$1", [String(user.id)]);
    expect((await ctx.patch('/api/v1/me', { data: { displayName: 'Renamed Person' } })).status()).toBe(200);
    const [{ n: after }] = await query<{ n: string }>("SELECT count(*) n FROM audit_log WHERE entity='user' AND entity_id=$1", [String(user.id)]);
    expect(after).toBe(before);
    expect((await (await ctx.patch('/api/v1/me', { data: { avatarUrl: null } })).json()).avatarUrl).toBeNull();
  });

  test('bad profile values are refused: zone offsets, http avatar, empty name, javascript URL @US-03', async () => {
    const { ctx } = await newSignedInUser();
    for (const data of [{ timeZone: '+05:30' }, { timeZone: 'Mars/Base' }, { avatarUrl: 'http://example.test/a.png' }, { avatarUrl: 'javascript:alert(1)' }, { displayName: '' }, { displayName: 'x'.repeat(121) }]) {
      await expectError(await ctx.patch('/api/v1/me', { data }), 400, 'VALIDATION_FAILED');
    }
  });

  test('people cannot change their own role, status or username through /me @US-05 @N-SEC', async () => {
    const { user, ctx } = await newSignedInUser();
    for (const data of [{ siteRole: 'admin' }, { active: true }, { username: 'taken-over' }]) {
      const res = await ctx.patch('/api/v1/me', { data });
      expect([400, 403], JSON.stringify(data)).toContain(res.status());
    }
    const now = await (await ctx.get('/api/v1/me')).json();
    expect([now.siteRole, now.username]).toEqual(['user', user.username]);
  });

  test('email, employee ID and weekly capacity are admin-only: refused for the person, allowed for an admin @US-03 @P-31 @BE-1R', async () => {
    pendingBe1r();
    const { user, ctx } = await newSignedInUser();
    for (const data of [{ email: `${unique('e')}@example.test` }, { employeeId: 'E-1' }, { weeklyCapacityHours: 10 }]) {
      const res = await ctx.patch('/api/v1/me', { data });
      expect([400, 403], JSON.stringify(data)).toContain(res.status());
    }
    const same = await (await admin()).get(`/api/v1/users/${user.id}`).then((r) => r.json());
    expect([same.email, same.employeeId, same.weeklyCapacityHours]).toEqual([user.email, null, 40]);
    const ok = await (await admin()).patch(`/api/v1/users/${user.id}`, { data: { employeeId: 'E-77', weeklyCapacityHours: 32.5 } });
    expect(ok.status()).toBe(200);
    expect((await ok.json()).weeklyCapacityHours).toBe(32.5);
  });

  test('forced password change: a new account and an admin reset can use only me, password change and sign-out until cleared @US-01 @US-02 @P-30 @BE-1R', async () => {
    pendingBe1r();
    const user = await createUser();
    const ctx = await session();
    expect((await signInRequest(ctx, user.username, user.password)).status()).toBe(200);
    const me = await (await ctx.get('/api/v1/me')).json();
    expect(me.passwordChangeRequired).toBeTruthy();
    const blocked = await ctx.get('/api/v1/users');
    expect(blocked.status()).toBe(403);
    const blockedProfile = await ctx.patch('/api/v1/me', { data: { displayName: 'Nope' } });
    expect(blockedProfile.status()).toBe(403);
    const change = await ctx.post('/api/v1/me/password', { data: { newPassword: 'chosen-by-me-1' } });
    expect(change.status(), await change.text()).toBe(204);
    expect((await (await ctx.get('/api/v1/me')).json()).passwordChangeRequired).toBeNull();
    expect((await ctx.patch('/api/v1/me', { data: { displayName: 'Now allowed' } })).status()).toBe(200);
    // After an admin reset it applies again.
    await (await admin()).post(`/api/v1/users/${user.id}/password`, { data: { newPassword: 'reset-by-admin-1' } });
    const again = await session();
    await signInRequest(again, user.username, 'reset-by-admin-1');
    expect((await (await again.get('/api/v1/me')).json()).passwordChangeRequired).toBeTruthy();
    // The bootstrapped admin is never forced.
    const adminCtx = await session();
    await signInRequest(adminCtx, ADMIN.username, ADMIN.password);
    expect((await (await adminCtx.get('/api/v1/me')).json()).passwordChangeRequired ?? null).toBeNull();
  });

  test('admin list: pages by display name without repeats, filters, treats wildcards as text, rejects a bad cursor @US-04', async () => {
    const tag = unique('pg');
    const made = [];
    for (let i = 0; i < 5; i++) made.push(await createUser({ username: `${tag}${i}`, displayName: `Zz ${tag} ${String.fromCharCode(97 + i)}` }));
    const a = await admin();
    const seen: number[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 10; page++) {
      const res = await a.get('/api/v1/users', { params: { search: tag, limit: 2, ...(cursor ? { cursor } : {}) } });
      expect(res.status(), await res.text()).toBe(200);
      const body = await res.json();
      expect(check(body, 'UserListDto')).toEqual([]);
      seen.push(...body.items.map((u: { id: number }) => u.id));
      cursor = body.nextCursor ?? null;
      if (!cursor) break;
    }
    expect(seen).toEqual(made.map((u) => u.id));
    expect(new Set(seen).size).toBe(seen.length);
    const wild = await (await a.get('/api/v1/users', { params: { search: '%' } })).json();
    expect(wild.items.every((u: { username: string; displayName: string; email: string }) => /%/.test(u.username + u.displayName + u.email))).toBe(true);
    await expectError(await a.get('/api/v1/users', { params: { cursor: 'not-a-cursor' } }), 400, 'INVALID_CURSOR');
    await expectError(await a.get('/api/v1/users/999999'), 404, 'NOT_FOUND');
    await expectError(await a.get('/api/v1/users/abc'), 404, 'NOT_FOUND');
  });
});
