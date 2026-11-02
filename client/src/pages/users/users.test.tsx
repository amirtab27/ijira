import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axeViolations } from '../../test/axe';
import { error, fakeApi, userFixture } from '../../test/fakeApi';
import { renderApp } from '../../test/renderApp';

const admin = { ...userFixture, id: 1, displayName: 'Ada Admin', username: 'ada', email: 'ada@example.com', initials: 'AA', siteRole: 'admin', passwordChangeRequired: null };
const bob = { ...userFixture, id: 2, displayName: 'Bob Brown', username: 'bob', email: 'bob@example.com', initials: 'BB', passwordChangeRequired: 'new_account', lastSignInAt: null };
const cy = { ...userFixture, id: 3, displayName: 'Cy Cole', username: 'cy', email: 'cy@example.com', initials: 'CC', active: false, passwordChangeRequired: null };

afterEach(() => vi.unstubAllGlobals());

const base = (me: object, extra: Record<string, (r: Request, b: unknown) => { status: number; body?: unknown }> = {}) =>
  fakeApi({
    'GET /api/v1/settings/public': () => ({ status: 200, body: { productName: 'iJIRA' } }),
    'GET /api/v1/me': () => ({ status: 200, body: me }),
    'GET /api/v1/users': () => ({ status: 200, body: { nextCursor: null, items: [admin, bob, cy] } }),
    ...extra,
  });

describe('user admin (/settings/users)', () => {
  it('shows the table with status tags, and the settings gear for admins', async () => {
    base(admin);
    renderApp('/settings/users');
    expect(await screen.findByRole('heading', { name: 'Users' })).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: 'Users' });
    expect(within(table).getByText('Must change password')).toBeInTheDocument();
    expect(within(table).getByText('Deactivated')).toBeInTheDocument();
    expect(within(table).getByText('(You)')).toBeInTheDocument();
    expect(within(table).getAllByText('Never').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Settings' })).toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);
  });

  it('denies a non-admin', async () => {
    base(userFixture);
    renderApp('/settings/users');
    expect(await screen.findByText(/Ask a site admin for access/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Settings' })).not.toBeInTheDocument();
  });

  it('hides Deactivate, Delete and Reset on your own row, which is the only admin', async () => {
    const user = userEvent.setup();
    base(admin);
    renderApp('/settings/users');
    await user.click(await screen.findByRole('button', { name: 'Actions for Ada Admin' }));
    expect(await screen.findByRole('menuitem', { name: 'Edit' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Deactivate' })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Delete' })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Reset password' })).not.toBeInTheDocument();
  });

  it('adds a user, validating first, and shows a taken username under the field', async () => {
    const user = userEvent.setup();
    const { calls } = base(admin, { 'POST /api/v1/users': () => error(409, 'USERNAME_TAKEN', [{ field: 'username', message: 'x' }]) });
    renderApp('/settings/users');
    await user.click(await screen.findByRole('button', { name: 'Add user' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add user' });
    await user.click(within(dialog).getByRole('button', { name: 'Add user' }));
    expect(await within(dialog).findByText('Enter a display name')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    await user.type(within(dialog).getByLabelText(/Display name/), 'Dee Doe');
    await user.type(within(dialog).getByLabelText(/Username/), 'bob');
    await user.type(within(dialog).getByLabelText(/Email/), 'dee@example.com');
    await user.type(within(dialog).getByLabelText(/Temporary password/), 'longenough1');
    await user.click(within(dialog).getByRole('button', { name: 'Add user' }));
    expect(await within(dialog).findByText('This username is already in use.')).toBeInTheDocument();
    const post = calls.find((c) => c.method === 'POST');
    expect(post?.body).toMatchObject({ username: 'bob', password: 'longenough1', siteRole: 'user', weeklyCapacityHours: 40 });
  });

  it('resets a password and deactivates after confirming', async () => {
    const user = userEvent.setup();
    const { calls } = base(admin, {
      'POST /api/v1/users/2/password': () => ({ status: 204 }),
      'POST /api/v1/users/2/deactivate': () => ({ status: 200, body: { ...bob, active: false } }),
    });
    renderApp('/settings/users');
    await user.click(await screen.findByRole('button', { name: 'Actions for Bob Brown' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Reset password' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reset password for Bob Brown?' });
    await user.type(within(dialog).getByLabelText(/Temporary password/), 'newtemp-123');
    await user.click(within(dialog).getByRole('button', { name: 'Reset password' }));
    await waitFor(() => expect(calls.find((c) => c.path === '/api/v1/users/2/password')?.body).toEqual({ newPassword: 'newtemp-123' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Actions for Bob Brown' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Deactivate' }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Deactivate Bob Brown?' })).getByRole('button', { name: 'Deactivate' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/api/v1/users/2/deactivate')).toBe(true));
  });

  it('delete offers deactivating instead, and shows a LAST_ADMIN refusal in the dialog', async () => {
    const user = userEvent.setup();
    base(admin, { 'DELETE /api/v1/users/2': () => error(409, 'LAST_ADMIN') });
    renderApp('/settings/users');
    await user.click(await screen.findByRole('button', { name: 'Actions for Bob Brown' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Bob Brown?' });
    expect(within(dialog).getByRole('button', { name: 'Deactivate instead' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(await within(dialog).findByText(/only active site admin/)).toBeInTheDocument();
  });

  it('filters by search, sending it to the API', async () => {
    const user = userEvent.setup();
    const { fetchMock } = base(admin);
    renderApp('/settings/users');
    await user.type(await screen.findByRole('searchbox', { name: 'Search users' }), 'bob');
    await waitFor(() => expect(fetchMock.mock.calls.some(([r]) => (r as Request).url.includes('search=bob'))).toBe(true));
  });
});
