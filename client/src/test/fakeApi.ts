import { vi } from 'vitest';

type Reply = { status: number; body?: unknown } | Promise<{ status: number; body?: unknown }>;
type Route = (request: Request, body: unknown) => Reply;

export const userFixture = {
  id: 7, username: 'asha.rao', displayName: 'Asha Rao', email: 'asha.rao@example.com', employeeId: null,
  avatarUrl: null, initials: 'AR', timeZone: 'UTC', weeklyCapacityHours: 40, siteRole: 'user', active: true,
  lastSignInAt: null, createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-01T00:00:00.000Z',
};

export const error = (status: number, code: string, fieldErrors: unknown[] = []) => ({
  status, body: { code, message: code, fieldErrors },
});

/** Replaces fetch with a tiny router: "GET /api/v1/me" to a reply. Unknown routes answer 404. */
export function fakeApi(routes: Record<string, Route>) {
  const calls: Array<{ method: string; path: string; body: unknown }> = [];
  const fetchMock = vi.fn(async (input: Request) => {
    const url = new URL(input.url);
    const text = input.method === 'GET' ? '' : await input.text();
    const body = text ? JSON.parse(text) : undefined;
    calls.push({ method: input.method, path: url.pathname, body });
    const route = routes[`${input.method} ${url.pathname}`];
    const reply = route ? await route(input, body) : error(404, 'NOT_FOUND');
    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), {
      status: reply.status,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls, fetchMock };
}
