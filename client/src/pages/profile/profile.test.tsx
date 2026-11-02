import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axeViolations } from '../../test/axe';
import { error, fakeApi, userFixture } from '../../test/fakeApi';
import { renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());
const api = (extra: Record<string, (r: Request, b: unknown) => { status: number; body?: unknown }> = {}) =>
  fakeApi({
    'GET /api/v1/settings/public': () => ({ status: 200, body: { productName: 'iJIRA' } }),
    'GET /api/v1/me': () => ({ status: 200, body: { ...userFixture, passwordChangeRequired: null } }),
    ...extra,
  });

describe('profile (/profile)', () => {
  it('is reached from the profile menu, with admin-only fields read-only and no avatar controls', async () => {
    const user = userEvent.setup();
    api();
    renderApp('/for-you');
    await user.click(await screen.findByRole('button', { name: 'Your profile and settings' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Profile' }));
    expect(await screen.findByRole('heading', { name: 'Profile' })).toBeInTheDocument();
    expect(screen.getAllByText('Ask a site admin to change this.')).toHaveLength(3);
    expect(screen.getByText('40 hours')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /upload photo/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(await axeViolations()).toEqual([]);
  });

  it('saves only display name and time zone', async () => {
    const user = userEvent.setup();
    const { calls } = api({ 'PATCH /api/v1/me': (_r, b) => ({ status: 200, body: { ...userFixture, ...(b as object), passwordChangeRequired: null } }) });
    renderApp('/profile');
    const name = await screen.findByLabelText(/Display name/);
    await user.clear(name);
    await user.type(name, 'Asha R');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ displayName: 'Asha R', timeZone: 'UTC' }));
    expect(await screen.findByText('Your profile has been saved.')).toBeInTheDocument();
  });

  it('changes the password, and a wrong current one shows under its field', async () => {
    const user = userEvent.setup();
    let wrong = true;
    const { calls } = api({
      'POST /api/v1/me/password': () => (wrong ? error(400, 'WRONG_PASSWORD') : { status: 204 }),
    });
    renderApp('/profile');
    await screen.findByRole('heading', { name: 'Password' });
    await user.type(screen.getByLabelText(/Current password/), 'oldpassword');
    await user.type(screen.getByLabelText(/^New password/), 'brandnew-pass');
    await user.type(screen.getByLabelText(/Confirm new password/), 'brandnew-pass');
    await user.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText("That password isn't correct.")).toBeInTheDocument();
    wrong = false;
    await user.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText('Your password has been changed.')).toBeInTheDocument();
    expect(screen.getByLabelText(/Current password/)).toHaveValue('');
    expect(calls.filter((c) => c.path === '/api/v1/me/password')[0].body).toEqual({ currentPassword: 'oldpassword', newPassword: 'brandnew-pass' });
  });

  it('checks the new password locally', async () => {
    const user = userEvent.setup();
    const { calls } = api();
    renderApp('/profile');
    await screen.findByRole('heading', { name: 'Password' });
    await user.type(screen.getByLabelText(/Current password/), 'x');
    await user.type(screen.getByLabelText(/^New password/), 'short');
    await user.type(screen.getByLabelText(/Confirm new password/), 'other');
    await user.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findAllByText('Use 8 to 128 characters.')).not.toHaveLength(0);
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });
});
