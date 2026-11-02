import { describe, expect, it, vi } from 'vitest';
import { ApiError, NETWORK_ERROR, UNEXPECTED_RESPONSE, api, createApiClient, setSessionHandlers, unwrap } from './client';
import { shouldRetry } from './queryClient';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const clientReturning = (response: Response | Error) =>
  createApiClient({
    baseUrl: 'http://test',
    fetch: vi.fn(async () => {
      if (response instanceof Error) throw response;
      return response;
    }),
  });

describe('generated client', () => {
  it('returns typed data for a contract path', async () => {
    const client = clientReturning(json(200, { productName: 'iJIRA' }));
    const data = await unwrap(client.GET('/api/v1/settings/public'));
    expect(data.productName).toBe('iJIRA');
  });

  it('refuses paths outside the contract at compile time', () => {
    // @ts-expect-error not in openapi.yaml; fails typecheck if the types stop being enforced.
    const call = () => api.GET('/api/v1/not-in-contract');
    expect(call).toBeTypeOf('function');
  });

  it('throws the contract error shape, with field errors', async () => {
    const client = clientReturning(json(400, {
      code: 'VALIDATION_FAILED', message: 'The request has invalid fields.',
      fieldErrors: [{ field: 'productName', message: 'Too long' }],
    }));
    const error = await unwrap(client.PUT('/api/v1/settings/product-name', { body: { productName: 'x' } })).catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, code: 'VALIDATION_FAILED' });
    expect(error.fieldError('productName')).toBe('Too long');
  });

  it('wraps a response that has no contract error body', async () => {
    const client = clientReturning(new Response('<html>Bad gateway</html>', { status: 502, statusText: 'Bad Gateway' }));
    await expect(unwrap(client.GET('/api/v1/health'))).rejects.toMatchObject({ status: 502, code: UNEXPECTED_RESPONSE });
  });

  it('wraps a network failure', async () => {
    const client = clientReturning(new TypeError('Failed to fetch'));
    await expect(unwrap(client.GET('/api/v1/health'))).rejects.toMatchObject({ status: 0, code: NETWORK_ERROR });
  });
});

describe('signed-out handling', () => {
  const unauthorized = () => json(401, { code: 'UNAUTHENTICATED', message: 'Sign in.', fieldErrors: [] });
  it('reports a 401 from any call, such as after the idle timeout', async () => {
    const handler = vi.fn();
    setSessionHandlers({ onUnauthorized: handler });
    await unwrap(clientReturning(unauthorized()).GET('/api/v1/me')).catch(() => {});
    expect(handler).toHaveBeenCalledTimes(1);
    setSessionHandlers({});
  });
  it('does not treat wrong sign-in details as signed out', async () => {
    const handler = vi.fn();
    setSessionHandlers({ onUnauthorized: handler });
    const client = clientReturning(json(401, { code: 'INVALID_CREDENTIALS', message: 'x', fieldErrors: [] }));
    await expect(unwrap(client.POST('/api/v1/auth/sign-in', { body: { identifier: 'a', password: 'b' } }))).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(handler).not.toHaveBeenCalled();
    setSessionHandlers({});
  });
});

it('reports the forced password change, read from the error body', async () => {
  const handler = vi.fn();
  setSessionHandlers({ onPasswordChangeRequired: handler });
  const client = clientReturning(json(403, { code: 'PASSWORD_CHANGE_REQUIRED', message: 'x', fieldErrors: [] }));
  await expect(unwrap(client.GET('/api/v1/users'))).rejects.toMatchObject({ status: 403, code: 'PASSWORD_CHANGE_REQUIRED' });
  expect(handler).toHaveBeenCalledTimes(1);
  const other = clientReturning(json(403, { code: 'FORBIDDEN', message: 'x', fieldErrors: [] }));
  await unwrap(other.GET('/api/v1/users')).catch(() => {});
  expect(handler).toHaveBeenCalledTimes(1);
  setSessionHandlers({});
});

describe('query retry', () => {
  const body = { code: 'X', message: 'x', fieldErrors: [] };
  it('never retries client errors', () => {
    expect(shouldRetry(0, new ApiError(404, body))).toBe(false);
  });
  it('retries server errors twice', () => {
    expect(shouldRetry(1, new ApiError(503, body))).toBe(true);
    expect(shouldRetry(2, new ApiError(503, body))).toBe(false);
  });
});
