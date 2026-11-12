import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api/client';
import { error, fakeApi, userFixture } from '../test/fakeApi';
import { renderApp } from '../test/renderApp';
import { newPasswordPath, safeNext, signInPath } from './next';
import { SEQUENCE_TIMEOUT_MS, ShortcutProvider, useShortcut } from './shortcuts';
import { PASSWORD_LENGTH } from '../pages/NewPassword';
import type { ForYouSource } from '../pages/forYou/source';

const location = () => screen.getByTestId('location').textContent;
const settings = () => ({ status: 200, body: { productName: 'iJIRA' } });
const signedIn = (extra: object = {}) => ({ status: 200, body: { ...userFixture, ...extra } });

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('next parameter (N-SEC: no open redirect)', () => {
  it('keeps safe in-app paths', () => {
    expect(safeNext('/browse/PTB-1?x=1')).toBe('/browse/PTB-1?x=1');
  });
  it('refuses anything else', () => {
    for (const bad of [null, '', 'https://evil.test', '//evil.test', '/\\evil.test', 'javascript:alert(1)', '/signin', '/signin/new-password', 'relative', '/a\nb']) {
      expect(safeNext(bad)).toBe('/for-you');
    }
  });
  it('builds sign-in and new-password URLs', () => {
    expect(signInPath('/browse/PTB-1', 'expired')).toBe('/signin?next=%2Fbrowse%2FPTB-1&reason=expired');
    expect(signInPath('/for-you')).toBe('/signin');
    expect(signInPath('//evil')).toBe('/signin');
    expect(newPasswordPath('/browse/PTB-1')).toBe('/signin/new-password?next=%2Fbrowse%2FPTB-1');
  });
});

describe('shortcut framework (N-KEYS)', () => {
  function Probe({ onKey }: { onKey: (k: string) => void }) {
    useShortcut('j', () => onKey('j'));
    useShortcut('g b', () => onKey('gb'));
    return <><input aria-label="Field" /><button type="button">Elsewhere</button></>;
  }
  it('fires single keys and two-key sequences', async () => {
    const onKey = vi.fn();
    const user = userEvent.setup();
    render(<ShortcutProvider><Probe onKey={onKey} /></ShortcutProvider>);
    await user.keyboard('j');
    await user.keyboard('gb');
    expect(onKey.mock.calls.map((c) => c[0])).toEqual(['j', 'gb']);
  });
  it('drops a sequence after the timeout', () => {
    vi.useFakeTimers();
    const onKey = vi.fn();
    render(<ShortcutProvider><Probe onKey={onKey} /></ShortcutProvider>);
    fireEvent.keyDown(document.body, { key: 'g' });
    vi.advanceTimersByTime(SEQUENCE_TIMEOUT_MS + 1);
    fireEvent.keyDown(document.body, { key: 'b' });
    expect(onKey).not.toHaveBeenCalled();
  });
  it('ignores keys in text inputs, with modifiers, and while an overlay is open', async () => {
    const onKey = vi.fn();
    const user = userEvent.setup();
    render(<ShortcutProvider><Probe onKey={onKey} /></ShortcutProvider>);
    await user.click(screen.getByLabelText('Field'));
    await user.keyboard('j');
    await user.click(screen.getByRole('button', { name: 'Elsewhere' }));
    await user.keyboard('{Control>}j{/Control}');
    expect(onKey).not.toHaveBeenCalled();
    const overlay = document.createElement('div');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    document.body.append(overlay);
    await user.keyboard('j');
    expect(onKey).not.toHaveBeenCalled();
    overlay.remove();
    await user.keyboard('j');
    expect(onKey).toHaveBeenCalledTimes(1);
  });
});

describe('sign-in (US-01)', () => {
  it('a signed-out deep link goes to sign-in with next, then back after sign-in', async () => {
    const user = userEvent.setup();
    let session = false;
    const api = fakeApi({
      'GET /api/v1/settings/public': settings,
      'GET /api/v1/me': () => (session ? signedIn() : error(401, 'UNAUTHENTICATED')),
      'POST /api/v1/auth/sign-in': () => {
        session = true;
        return signedIn();
      },
    });
    renderApp('/for-you/recent');
    await waitFor(() => expect(location()).toBe('/signin?next=%2Ffor-you%2Frecent'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Sign in to iJIRA' })).toBeInTheDocument();
    expect(screen.getByLabelText('Username or email')).toHaveFocus();
    await user.type(screen.getByLabelText('Username or email'), '  asha.rao  ');
    await user.type(screen.getByLabelText('Password'), ' secret ');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(location()).toBe('/for-you/recent'));
    expect(api.calls.find((c) => c.path === '/api/v1/auth/sign-in')?.body).toEqual({ identifier: 'asha.rao', password: ' secret ' });
    expect(await screen.findByRole('heading', { name: 'For you' })).toBeInTheDocument();
    expect(document.title).toBe('For you – iJIRA');
  });

  it('validates empty fields on submit without calling the API', async () => {
    const user = userEvent.setup();
    const api = fakeApi({ 'GET /api/v1/settings/public': settings, 'GET /api/v1/me': () => error(401, 'UNAUTHENTICATED') });
    renderApp('/signin');
    await user.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(screen.getByLabelText('Username or email')).toHaveAccessibleDescription('Enter your username or email');
    expect(screen.getByLabelText('Password')).toHaveAccessibleDescription('Enter your password');
    expect(screen.getByLabelText('Username or email')).toHaveFocus();
    expect(api.calls.some((c) => c.path === '/api/v1/auth/sign-in')).toBe(false);
  });

  it('wrong details: one generic message, password cleared and focused, username kept', async () => {
    const user = userEvent.setup();
    fakeApi({
      'GET /api/v1/settings/public': settings,
      'GET /api/v1/me': () => error(401, 'UNAUTHENTICATED'),
      'POST /api/v1/auth/sign-in': () => error(401, 'INVALID_CREDENTIALS'),
    });
    renderApp('/signin?next=%2Ffor-you%2Fwatching');
    await user.type(await screen.findByLabelText('Username or email'), 'asha');
    await user.type(screen.getByLabelText('Password'), 'bad');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect username, email or password.');
    expect(screen.getByLabelText('Password')).toHaveValue('');
    expect(screen.getByLabelText('Password')).toHaveFocus();
    expect(screen.getByLabelText('Username or email')).toHaveValue('asha');
    expect(location()).toBe('/signin?next=%2Ffor-you%2Fwatching');
  });

  it.each([
    [429, 'TOO_MANY_ATTEMPTS', 'Too many attempts. Wait a few minutes and try again.'],
    [503, 'UNAVAILABLE', "Couldn't sign in. Check your connection and try again."],
  ])('%i shows its banner and keeps both fields', async (status, code, message) => {
    const user = userEvent.setup();
    fakeApi({
      'GET /api/v1/settings/public': settings,
      'GET /api/v1/me': () => error(401, 'UNAUTHENTICATED'),
      'POST /api/v1/auth/sign-in': () => error(status, code),
    });
    renderApp('/signin');
    await user.type(await screen.findByLabelText('Username or email'), 'asha');
    await user.type(screen.getByLabelText('Password'), 'pw');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByLabelText('Password')).toHaveValue('pw');
  });

  it('show password toggles with aria-pressed and hides again on submit', async () => {
    const user = userEvent.setup();
    fakeApi({ 'GET /api/v1/settings/public': settings, 'GET /api/v1/me': () => error(401, 'UNAUTHENTICATED') });
    renderApp('/signin');
    const toggle = await screen.findByRole('button', { name: 'Show password' });
    await user.click(toggle);
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password');
  });

  it('session ended: information banner, removed on the next submit', async () => {
    const user = userEvent.setup();
    fakeApi({ 'GET /api/v1/settings/public': settings, 'GET /api/v1/me': () => error(401, 'UNAUTHENTICATED') });
    renderApp('/signin?next=%2Ffor-you&reason=expired');
    expect(await screen.findByRole('status')).toHaveTextContent('Your session has ended. Sign in again to continue.');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.queryByText('Your session has ended. Sign in again to continue.')).not.toBeInTheDocument();
  });

  it('already signed in: straight to next', async () => {
    fakeApi({ 'GET /api/v1/settings/public': settings, 'GET /api/v1/me': () => signedIn() });
    renderApp('/signin?next=%2Ffor-you%2Fstarred');
    await waitFor(() => expect(location()).toBe('/for-you/starred'));
  });

  it('ignores an unsafe next', async () => {
    fakeApi({ 'GET /api/v1/settings/public': settings, 'GET /api/v1/me': () => signedIn() });
    renderApp('/signin?next=https%3A%2F%2Fevil.test');
    await waitFor(() => expect(location()).toBe('/for-you'));
  });

  it('uses the resource default name if settings fail, never a blank title', async () => {
    fakeApi({ 'GET /api/v1/settings/public': () => error(503, 'DOWN'), 'GET /api/v1/me': () => error(401, 'UNAUTHENTICATED') });
    renderApp('/signin');
    expect(await screen.findByRole('heading', { name: 'Sign in to iJIRA' })).toBeInTheDocument();
    expect(document.title).toBe('Sign in – iJIRA');
  });

  it('takes the product name from the setting (BR-01)', async () => {
    fakeApi({ 'GET /api/v1/settings/public': () => ({ status: 200, body: { productName: 'Tracker' } }), 'GET /api/v1/me': () => error(401, 'UNAUTHENTICATED') });
    renderApp('/signin');
    expect(await screen.findByRole('heading', { name: 'Sign in to Tracker' })).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Sign in – Tracker'));
  });
});

describe('set a new password (P-30)', () => {
  const setup = (reason: string | null = 'reset', reply: () => { status: number; body?: unknown } = () => ({ status: 204 })) => {
    let due = reason;
    const api = fakeApi({
      'GET /api/v1/settings/public': settings,
      'GET /api/v1/me': () => signedIn({ passwordChangeRequired: due }),
      'POST /api/v1/me/password': () => {
        const r = reply();
        if (r.status === 204) due = null;
        return r;
      },
      'POST /api/v1/auth/sign-out': () => ({ status: 204 }),
    });
    return api;
  };

  it('every route redirects here while a change is due, keeping next', async () => {
    setup();
    renderApp('/for-you/watching');
    await waitFor(() => expect(location()).toBe('/signin/new-password?next=%2Ffor-you%2Fwatching'));
    expect(await screen.findByText('A site admin reset your password. Choose a new one to continue.')).toBeInTheDocument();
    expect(screen.getByLabelText('New password')).toHaveFocus();
  });

  it('sign-in with the flag on goes here instead of next', async () => {
    const user = userEvent.setup();
    let session = false;
    fakeApi({
      'GET /api/v1/settings/public': settings,
      'GET /api/v1/me': () => (session ? signedIn({ passwordChangeRequired: 'new_account' }) : error(401, 'UNAUTHENTICATED')),
      'POST /api/v1/auth/sign-in': () => {
        session = true;
        return signedIn({ passwordChangeRequired: 'new_account' });
      },
    });
    renderApp('/signin?next=%2Ffor-you%2Frecent');
    await user.type(await screen.findByLabelText('Username or email'), 'asha');
    await user.type(screen.getByLabelText('Password'), 'temporary1');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(location()).toBe('/signin/new-password?next=%2Ffor-you%2Frecent'));
    expect(await screen.findByText('Welcome. Choose your own password to continue.')).toBeInTheDocument();
  });

  it('validates: empty, length, match', async () => {
    const user = userEvent.setup();
    const api = setup();
    renderApp('/signin/new-password');
    const save = await screen.findByRole('button', { name: 'Save password' });
    await user.click(save);
    expect(screen.getByLabelText('New password')).toHaveAccessibleDescription('Enter a new password');
    expect(screen.getByLabelText('Confirm new password')).toHaveAccessibleDescription('Confirm your new password');
    await user.type(screen.getByLabelText('New password'), 'x'.repeat(PASSWORD_LENGTH.min - 1));
    await user.type(screen.getByLabelText('Confirm new password'), 'x');
    await user.click(save);
    expect(screen.getByLabelText('New password')).toHaveAccessibleDescription('Use 8 to 128 characters.');
    await user.clear(screen.getByLabelText('New password'));
    await user.type(screen.getByLabelText('New password'), 'long enough');
    await user.click(save);
    expect(screen.getByLabelText('Confirm new password')).toHaveAccessibleDescription("These passwords don't match.");
    expect(screen.getByLabelText('Confirm new password')).toHaveFocus();
    expect(api.calls.some((c) => c.path === '/api/v1/me/password')).toBe(false);
  });

  it('saves without the current password, then goes to next with a toast', async () => {
    const user = userEvent.setup();
    const api = setup();
    renderApp('/signin/new-password?next=%2Ffor-you%2Frecent');
    await user.type(await screen.findByLabelText('New password'), 'brand new pass');
    await user.type(screen.getByLabelText('Confirm new password'), 'brand new pass');
    await user.click(screen.getByRole('button', { name: 'Save password' }));
    await waitFor(() => expect(location()).toBe('/for-you/recent'));
    expect(api.calls.find((c) => c.path === '/api/v1/me/password')?.body).toEqual({ newPassword: 'brand new pass' });
    expect(await screen.findByText('Your password has been changed.')).toBeInTheDocument();
  });

  it('same as the temporary password: message under the field', async () => {
    const user = userEvent.setup();
    setup('reset', () => error(400, 'SAME_PASSWORD'));
    renderApp('/signin/new-password');
    await user.type(await screen.findByLabelText('New password'), 'temporary1');
    await user.type(screen.getByLabelText('Confirm new password'), 'temporary1');
    await user.click(screen.getByRole('button', { name: 'Save password' }));
    await waitFor(() => expect(screen.getByLabelText('New password')).toHaveAccessibleDescription('Choose a password different from the one your admin set.'));
  });

  it('server failure keeps the fields and shows a banner', async () => {
    const user = userEvent.setup();
    setup('reset', () => error(500, 'BOOM'));
    renderApp('/signin/new-password');
    await user.type(await screen.findByLabelText('New password'), 'brand new pass');
    await user.type(screen.getByLabelText('Confirm new password'), 'brand new pass');
    await user.click(screen.getByRole('button', { name: 'Save password' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save your password. Try again.");
    expect(screen.getByLabelText('New password')).toHaveValue('brand new pass');
  });

  it('flag off: a direct visit goes on to next', async () => {
    setup(null);
    renderApp('/signin/new-password?next=%2Ffor-you%2Fstarred');
    await waitFor(() => expect(location()).toBe('/for-you/starred'));
  });

  it('signed out: a direct visit goes to sign-in', async () => {
    fakeApi({ 'GET /api/v1/settings/public': settings, 'GET /api/v1/me': () => error(401, 'UNAUTHENTICATED') });
    renderApp('/signin/new-password');
    await waitFor(() => expect(location()).toBe('/signin'));
  });

  it('Sign out ends the session and goes to plain sign-in', async () => {
    const user = userEvent.setup();
    const api = setup();
    renderApp('/signin/new-password?next=%2Ffor-you%2Frecent');
    await user.click(await screen.findByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(location()).toBe('/signin'));
    expect(api.calls.some((c) => c.path === '/api/v1/auth/sign-out')).toBe(true);
  });
});

describe('shell (NV-01, NV-02)', () => {
  const signedInApi = (extra: Record<string, () => { status: number; body?: unknown }> = {}) =>
    fakeApi({ 'GET /api/v1/settings/public': settings, 'GET /api/v1/me': () => signedIn(), 'POST /api/v1/auth/sign-out': () => ({ status: 204 }), ...extra });

  it('/ goes to For you; landmarks, skip link and home link are present', async () => {
    signedInApi();
    renderApp('/');
    await waitFor(() => expect(location()).toBe('/for-you'));
    expect(await screen.findByRole('link', { name: 'iJIRA home' })).toHaveAttribute('href', '/for-you');
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute('href', '#main');
    expect(screen.getByRole('link', { name: 'For you' })).toHaveAttribute('aria-current', 'page');
  });

  it('has Recent, Starred and Filters flyouts and a Customize sidebar that hides them (shell.md 4.3, 4.4; DEF-002)', async () => {
    const user = userEvent.setup();
    signedInApi();
    renderApp('/for-you');
    await screen.findByRole('heading', { name: 'For you' });
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(within(nav).getAllByRole('button').map((b) => b.textContent).slice(0, 3)).toEqual(['Recent', 'Starred', 'Filters']);
    await user.click(screen.getByRole('button', { name: 'Customize sidebar' }));
    await user.click(await screen.findByRole('checkbox', { name: 'Starred' }));
    await waitFor(() => expect(within(nav).queryByRole('button', { name: 'Starred' })).not.toBeInTheDocument());
    expect(within(nav).getByRole('button', { name: 'Recent' })).toBeInTheDocument();
  });

  it('ships no controls for later packages (shell.md section 2)', async () => {
    signedInApi();
    renderApp('/for-you');
    await screen.findByRole('heading', { name: 'For you' });
    for (const name of [/search/i, /^settings$/i, /help/i, /dashboards/i, /plans/i, /^spaces$/i]) {
      expect(within(screen.getByRole('banner')).queryByRole('button', { name })).not.toBeInTheDocument();
      expect(within(screen.getByRole('navigation', { name: 'Main' })).queryByRole('link', { name })).not.toBeInTheDocument();
      expect(within(screen.getByRole('navigation', { name: 'Main' })).queryByRole('button', { name })).not.toBeInTheDocument();
    }
  });

  it('an unknown route shows not found inside the shell, never a placeholder', async () => {
    signedInApi();
    renderApp('/no/such/page');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.queryByText(/Nothing here yet/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Go to For you' }));
    await waitFor(() => expect(location()).toBe('/for-you'));
  });

  it('profile menu shows the user and signs out to plain sign-in', async () => {
    const user = userEvent.setup();
    const api = signedInApi();
    renderApp('/for-you');
    await user.click(await screen.findByRole('button', { name: 'Your profile and settings' }));
    expect(await screen.findByText('asha.rao@example.com')).toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Sign out' }));
    await waitFor(() => expect(location()).toBe('/signin'));
    expect(api.calls.some((c) => c.path === '/api/v1/auth/sign-out')).toBe(true);
  });

  it('failed sign-out stays and shows a toast', async () => {
    const user = userEvent.setup();
    signedInApi({ 'POST /api/v1/auth/sign-out': () => error(500, 'BOOM') });
    renderApp('/for-you');
    await user.click(await screen.findByRole('button', { name: 'Your profile and settings' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't sign out. Try again.");
    expect(location()).toBe('/for-you');
  });

  it('a 401 once signed in ends the session with reason=expired (N-SEC)', async () => {
    let expired = false;
    const source: ForYouSource = {
      list: async () => ({ items: [], nextCursor: null }),
      starred: async () => {
        expired = true;
        // Any API call that answers 401 triggers the watcher; use /me as the stand-in.
        await api.GET('/api/v1/me');
        return { boards: [], spaces: [] };
      },
      setStar: async () => {},
    };
    fakeApi({ 'GET /api/v1/settings/public': settings, 'GET /api/v1/me': () => (expired ? error(401, 'UNAUTHENTICATED') : signedIn()) });
    const { queryClient } = renderApp('/for-you', source);
    await screen.findByRole('heading', { name: 'For you' });
    await act(async () => {
      await source.starred();
      await queryClient.refetchQueries({ queryKey: ['me'] });
    });
    await waitFor(() => expect(location()).toBe('/signin?next=%2Ffor-you&reason=expired'));
    expect(await screen.findByRole('status')).toHaveTextContent('Your session has ended.');
  });

  it('a 403 PASSWORD_CHANGE_REQUIRED from any call sends the user to set a password', async () => {
    let due = false;
    fakeApi({
      'GET /api/v1/settings/public': settings,
      'GET /api/v1/me': () => signedIn({ passwordChangeRequired: due ? 'reset' : null }),
      'GET /api/v1/users': () => {
        due = true;
        return error(403, 'PASSWORD_CHANGE_REQUIRED');
      },
    });
    renderApp('/for-you/recent');
    await screen.findByRole('heading', { name: 'For you' });
    await act(async () => { await api.GET('/api/v1/users'); });
    await waitFor(() => expect(location()).toBe('/signin/new-password?next=%2Ffor-you%2Frecent'));
  });

  it('collapses, persists per user, and resizes by keyboard', async () => {
    const user = userEvent.setup();
    signedInApi();
    const first = renderApp('/for-you');
    const resize = await screen.findByRole('separator', { name: 'Resize sidebar' });
    expect(resize).toHaveAttribute('aria-valuenow', '240');
    resize.focus();
    await user.keyboard('{ArrowRight}');
    expect(resize).toHaveAttribute('aria-valuenow', '256');
    await user.keyboard('{End}');
    expect(resize).toHaveAttribute('aria-valuenow', '400');
    await user.keyboard('{Home}');
    expect(resize).toHaveAttribute('aria-valuenow', '180');
    await user.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('separator')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'For you' })).toBeInTheDocument();
    first.unmount();
    renderApp('/for-you');
    expect(await screen.findByRole('button', { name: 'Expand sidebar' })).toBeInTheDocument();
  });

  it('moves focus to the new page heading after navigation', async () => {
    const user = userEvent.setup();
    signedInApi();
    renderApp('/for-you');
    await screen.findByRole('heading', { name: 'For you' });
    await user.click(screen.getByRole('link', { name: 'Recent' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'For you', level: 1 })).toHaveFocus());
  });
});
