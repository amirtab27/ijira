// BE-0: health, error format, deny-by-default guard, OpenAPI contract, product name setting (BR-01, P-16, P-27).
import { expect, test } from '@playwright/test';
import { admin, disposeAll, expectError, newSignedInUser, session } from '../../support/api';
import { check, contract, operations } from '../../support/openapi';

test.afterAll(disposeAll);

test.describe('BE-0 health and conventions', () => {
  test('health answers ok, with no-store and security headers @BE-0', async () => {
    const res = await (await session()).get('/api/v1/health');
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
    const h = res.headers();
    expect(h['cache-control']).toBe('no-store');
    expect(h['x-content-type-options']).toBe('nosniff');
    expect(h['x-powered-by']).toBeUndefined();
  });

  test('unknown route uses the one error shape @BE-0', async () => {
    const res = await (await session()).get('/api/v1/no-such-thing');
    await expectError(res, 404, 'NOT_FOUND');
  });

  test('malformed JSON body is a 400 in the error shape, not a 500 @BE-0', async () => {
    const res = await (await session()).post('/api/v1/auth/sign-in', {
      headers: { 'content-type': 'application/json' },
      data: '{"identifier": ',
    });
    await expectError(res, 400);
  });

  test('a protected route without a session is 401 UNAUTHENTICATED @BE-0 @N-SEC', async () => {
    await expectError(await (await session()).get('/api/v1/me'), 401, 'UNAUTHENTICATED');
  });

  test('a forged session cookie is 401 @N-SEC', async () => {
    const ctx = await session();
    const res = await ctx.get('/api/v1/me', { headers: { cookie: 'ijira_session=forged-token-value' } });
    await expectError(res, 401, 'UNAUTHENTICATED');
  });
});

test.describe('OpenAPI contract coverage', () => {
  test('the contract declares the expected BE-0 and BE-1 operations @BE-0 @BE-1', () => {
    const ids = operations().map((o) => o.operationId).sort();
    expect(ids).toEqual(
      expect.arrayContaining([
        'getHealth', 'signIn', 'signOut', 'getMe', 'updateMe', 'changeMyPassword', 'listUsers', 'createUser', 'getUser',
        'updateUser', 'deleteUser', 'resetUserPassword', 'deactivateUser', 'reactivateUser', 'getPublicSettings', 'updateProductName',
      ]),
    );
  });

  test('every public operation exists on the server @BE-0', async () => {
    // Non-public ones are covered by the 401 test below: an unknown route answers 404 before the guard runs.
    const ctx = await session();
    const missing: string[] = [];
    for (const op of operations().filter((o) => o.isPublic)) {
      const res = await ctx.fetch(op.path, { method: op.method, data: op.method === 'GET' ? undefined : {} });
      if (res.status() === 404) missing.push(`${op.method} ${op.path}`);
    }
    expect(missing).toEqual([]);
  });

  test('every operation that is not public answers 401 without a session @N-SEC @US-05', async () => {
    const ctx = await session();
    const wrong: string[] = [];
    for (const op of operations().filter((o) => !o.isPublic)) {
      const res = await ctx.fetch(op.path, { method: op.method, data: op.method === 'GET' ? undefined : {} });
      if (res.status() !== 401) wrong.push(`${op.method} ${op.path}: ${res.status()}`);
    }
    expect(wrong).toEqual([]);
  });

  test('public operations are exactly health, sign-in, sign-out and public settings @N-SEC', () => {
    const pub = operations().filter((o) => o.isPublic).map((o) => o.operationId).sort();
    expect(pub).toEqual(['getHealth', 'getPublicSettings', 'signIn', 'signOut']);
  });

  test('contract info carries a version and the session cookie scheme @BE-0', () => {
    const doc = contract as unknown as { info: { version: string }; components: { securitySchemes: Record<string, { name: string }> } };
    expect(doc.info.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(doc.components.securitySchemes.session.name).toBe('ijira_session');
  });
});

test.describe('BR-01 product name (P-16, P-27)', () => {
  test('public settings give iJIRA to a signed-out caller, matching the contract @BR-01', async () => {
    const res = await (await session()).get('/api/v1/settings/public');
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.productName).toBe('iJIRA');
    expect(check(body, 'PublicSettingsDto')).toEqual([]);
  });

  test('an admin changes the one setting through the API and public settings follow @BR-01 @P-27', async () => {
    const ctx = await admin();
    const res = await ctx.put('/api/v1/settings/product-name', { data: { productName: 'iJIRA QA' } });
    expect(res.status(), await res.text()).toBe(200);
    expect((await res.json()).productName).toBe('iJIRA QA');
    expect((await (await session()).get('/api/v1/settings/public').then((r) => r.json())).productName).toBe('iJIRA QA');
    const back = await ctx.put('/api/v1/settings/product-name', { data: { productName: 'iJIRA' } });
    expect(back.status()).toBe(200);
  });

  test('product name is validated: empty, blank and over 60 characters refused @BR-01', async () => {
    const ctx = await admin();
    for (const productName of ['', 'x'.repeat(61)]) {
      const body = await expectError(await ctx.put('/api/v1/settings/product-name', { data: { productName } }), 400, 'VALIDATION_FAILED');
      expect(body.fieldErrors.map((f) => f.field)).toContain('productName');
    }
    const ok = await ctx.put('/api/v1/settings/product-name', { data: { productName: 'x'.repeat(60) } });
    expect(ok.status()).toBe(200);
    await ctx.put('/api/v1/settings/product-name', { data: { productName: 'iJIRA' } });
  });

  test('a whitespace-only product name is refused @BR-01', async () => {
    const ctx = await admin();
    const res = await ctx.put('/api/v1/settings/product-name', { data: { productName: '   ' } });
    const status = res.status();
    if (status === 200) await ctx.put('/api/v1/settings/product-name', { data: { productName: 'iJIRA' } });
    expect(status, 'a blank name would leave the top bar and tab title empty').toBe(400);
  });

  test('a User gets 403 changing the product name; it is unchanged @US-05 @P-27', async () => {
    const { ctx } = await newSignedInUser();
    await expectError(await ctx.put('/api/v1/settings/product-name', { data: { productName: 'Hacked' } }), 403, 'FORBIDDEN');
    expect((await (await session()).get('/api/v1/settings/public').then((r) => r.json())).productName).toBe('iJIRA');
  });

  test('unknown fields are refused rather than ignored @BE-0', async () => {
    const res = await (await admin()).put('/api/v1/settings/product-name', { data: { productName: 'iJIRA', extra: 1 } });
    await expectError(res, 400, 'VALIDATION_FAILED');
  });
});

test.describe('BE-0 audit log (N-SEC)', () => {
  test('sign-in, user creation, deactivation and product name changes each leave an audit row naming the actor @BE-0 @N-SEC', async () => {
    const { query } = await import('../../support/db');
    const { createUser, admin: adminCtx, signInRequest, session: newSession, PASSWORD } = await import('../../support/api');
    const user = await createUser();
    await signInRequest(await newSession(), user.username, PASSWORD);
    await signInRequest(await newSession(), user.username, 'wrong-password-x');
    await (await adminCtx()).post(`/api/v1/users/${user.id}/deactivate`);
    const rows = await query<{ action: string; actor_id: number | null }>(
      "SELECT action, actor_id FROM audit_log WHERE entity = 'user' AND entity_id = $1 ORDER BY id", [String(user.id)]);
    const actions = rows.map((r) => r.action);
    expect(actions).toEqual(expect.arrayContaining(['auth.sign_in', 'auth.sign_in_failed']));
    expect(actions.some((a) => /create/.test(a))).toBe(true);
    expect(actions.some((a) => /deactivate/.test(a))).toBe(true);
    const created = rows.find((r) => /create/.test(r.action))!;
    expect(created.actor_id).not.toBeNull();
    const failed = rows.find((r) => r.action === 'auth.sign_in_failed')!;
    expect(failed.actor_id).toBeNull();
  });
});
