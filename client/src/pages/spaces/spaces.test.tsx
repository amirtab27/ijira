import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axeViolations } from '../../test/axe';
import { error, fakeApi, userFixture } from '../../test/fakeApi';
import { renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());

const lead = { id: 7, username: 'asha.rao', displayName: 'Asha Rao', avatarUrl: null, initials: 'AR', active: true };
const space = (over: object = {}) => ({
  id: 1, key: 'PTB', name: 'Portal', description: null, category: 'Product', icon: 'rocket', lead, defaultAssignee: 'unassigned', defaultPriorityId: null,
  keyEditable: true, archivedAt: null, deletedAt: null, purgeAt: null, itemCount: 0, starred: false, canAdminister: true, myRole: 'Administrator',
  myPermissions: [], boards: [], createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-01T00:00:00.000Z', ...over,
});
const admin = { ...userFixture, siteRole: 'admin', passwordChangeRequired: null };
const member = { ...userFixture, passwordChangeRequired: null };

type Routes = Record<string, (r: Request, b: unknown) => { status: number; body?: unknown }>;
const mock = (me: object, extra: Routes = {}) =>
  fakeApi({
    'GET /api/v1/settings/public': () => ({ status: 200, body: { productName: 'iJIRA' } }),
    'GET /api/v1/me': () => ({ status: 200, body: me }),
    'GET /api/v1/spaces': () => ({ status: 200, body: { nextCursor: null, items: [space(), space({ id: 2, key: 'OPS', name: 'Operations', category: null })] } }),
    'GET /api/v1/spaces/filter-options': () => ({ status: 200, body: { categories: ['Product'], leads: [lead] } }),
    'GET /api/v1/spaces/PTB': () => ({ status: 200, body: space() }),
    ...extra,
  });

describe('sidebar Spaces section', () => {
  it('lists spaces and More spaces; the create button is for site admins only', async () => {
    mock(member);
    const first = renderApp('/for-you');
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    expect(await within(nav).findByRole('link', { name: 'Portal' })).toHaveAttribute('href', '/spaces/PTB');
    expect(within(nav).getByRole('link', { name: 'More spaces' })).toHaveAttribute('href', '/spaces');
    expect(within(nav).queryByRole('button', { name: 'Create space' })).not.toBeInTheDocument();
    first.unmount();
    mock(admin);
    renderApp('/for-you');
    expect(await within(await screen.findByRole('navigation', { name: 'Main' })).findByRole('button', { name: 'Create space' })).toBeInTheDocument();
  });
});

describe('space directory (/spaces)', () => {
  it('shows spaces, no Type column, and Create space only for admins', async () => {
    mock(member);
    renderApp('/spaces');
    const table = await screen.findByRole('table', { name: 'Spaces' });
    expect(await within(table).findByText('Operations')).toBeInTheDocument();
    expect(within(table).queryByRole('columnheader', { name: /type/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create space' })).not.toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);
  });

  it('sends search and ignores an unknown category in the URL', async () => {
    const user = userEvent.setup();
    const { fetchMock } = mock(member);
    renderApp('/spaces?category=Nope');
    await user.type(await screen.findByRole('searchbox', { name: 'Search spaces' }), 'port');
    await waitFor(() => expect(fetchMock.mock.calls.some(([r]) => (r as Request).url.includes('search=port'))).toBe(true));
    const last = fetchMock.mock.calls.map(([r]) => (r as Request).url).filter((u) => u.includes('/api/v1/spaces?')).pop() ?? '';
    expect(last).not.toContain('category=');
  });

  it('shows the member empty state and the admin one', async () => {
    mock(member, { 'GET /api/v1/spaces': () => ({ status: 200, body: { nextCursor: null, items: [] } }) });
    const first = renderApp('/spaces');
    expect(await screen.findByText('You aren\'t a member of any spaces. Ask a site admin to add you.')).toBeInTheDocument();
    first.unmount();
    mock(admin, { 'GET /api/v1/spaces': () => ({ status: 200, body: { nextCursor: null, items: [] } }) });
    renderApp('/spaces');
    expect(await screen.findByText('Create a space to get started.')).toBeInTheDocument();
  });
});

describe('stars', () => {
  it('the directory star toggles by space id, with pressed state', async () => {
    const user = userEvent.setup();
    const { calls } = mock(member, { 'PUT /api/v1/me/stars/space/1': () => ({ status: 204 }) });
    renderApp('/spaces');
    const button = await screen.findByRole('button', { name: 'Star Portal' });
    expect(button).toHaveAttribute('aria-pressed', 'false');
    await user.click(button);
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT' && c.path === '/api/v1/me/stars/space/1')).toBe(true));
  });
});

describe('create space', () => {
  it('suggests a key from the name, shows a taken key, then creates', async () => {
    const user = userEvent.setup();
    let taken = true;
    const { calls } = mock(admin, {
      'POST /api/v1/spaces': () => (taken ? error(409, 'SPACE_KEY_TAKEN') : { status: 201, body: space({ key: 'CRM', name: 'Customer Relations' }) }),
      'GET /api/v1/user-lookup': () => ({ status: 200, body: { nextCursor: null, items: [lead] } }),
      'GET /api/v1/spaces/CRM': () => ({ status: 200, body: space({ key: 'CRM', name: 'Customer Relations' }) }),
    });
    renderApp('/spaces');
    await user.click(await within(await screen.findByRole('main')).findByRole('button', { name: 'Create space' }));
    const dialog = await screen.findByRole('dialog', { name: 'Create space' });
    expect(within(dialog).getByText('Creates a Kanban board.')).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: 'Kanban' })).toBeChecked();
    await user.type(within(dialog).getByLabelText(/^Name/), 'Customer Relations');
    expect(within(dialog).getByLabelText(/^Key/)).toHaveValue('CR');
    await user.clear(within(dialog).getByLabelText(/^Key/));
    await user.type(within(dialog).getByLabelText(/^Key/), 'crm');
    expect(within(dialog).getByLabelText(/^Key/)).toHaveValue('CRM');
    await user.click(within(dialog).getByRole('button', { name: 'Create space' }));
    expect(await within(dialog).findByText('This key is already in use.')).toBeInTheDocument();
    taken = false;
    await user.click(within(dialog).getByRole('button', { name: 'Create space' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Create space' })).not.toBeInTheDocument());
    expect(calls.filter((c) => c.method === 'POST').at(-1)?.body).toMatchObject({ template: 'kanban', name: 'Customer Relations', key: 'CRM', icon: 'folder-kanban', leadId: 7 });
    expect(await screen.findByText('Customer Relations has been created.')).toBeInTheDocument();
  });

  it('Scrum template: the help text changes and the chosen template is sent', async () => {
    const user = userEvent.setup();
    const { calls } = mock(admin, {
      'POST /api/v1/spaces': () => ({ status: 201, body: space({ key: 'DLV', name: 'Delivery' }) }),
      'GET /api/v1/user-lookup': () => ({ status: 200, body: { nextCursor: null, items: [lead] } }),
      'GET /api/v1/spaces/DLV': () => ({ status: 200, body: space({ key: 'DLV', name: 'Delivery' }) }),
    });
    renderApp('/spaces');
    await user.click(await within(await screen.findByRole('main')).findByRole('button', { name: 'Create space' }));
    const dialog = await screen.findByRole('dialog', { name: 'Create space' });
    await user.click(within(dialog).getByRole('radio', { name: 'Scrum' }));
    expect(within(dialog).getByText('Creates a Scrum board, with a backlog and sprints.')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/^Name/), 'Delivery');
    await user.clear(within(dialog).getByLabelText(/^Key/));
    await user.type(within(dialog).getByLabelText(/^Key/), 'DLV');
    await user.click(within(dialog).getByRole('button', { name: 'Create space' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.path === '/api/v1/spaces')?.body).toMatchObject({ template: 'scrum', key: 'DLV' }));
  });

  it('refuses a key that is not 2 to 10 uppercase letters', async () => {
    const user = userEvent.setup();
    const { calls } = mock(admin, { 'GET /api/v1/user-lookup': () => ({ status: 200, body: { nextCursor: null, items: [lead] } }) });
    renderApp('/spaces');
    await user.click(await within(await screen.findByRole('main')).findByRole('button', { name: 'Create space' }));
    const dialog = await screen.findByRole('dialog', { name: 'Create space' });
    await user.type(within(dialog).getByLabelText(/^Name/), 'X');
    await user.click(within(dialog).getByRole('button', { name: 'Create space' }));
    expect(await within(dialog).findByText('Use 2 to 10 uppercase letters.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });
});

describe('space settings', () => {
  const roles = [{ id: 1, name: 'Administrator', isDefault: true, memberCount: 1 }, { id: 2, name: 'Member', isDefault: true, memberCount: 3 }, { id: 3, name: 'Viewer', isDefault: true, memberCount: 0 }];

  it('redirects to details, hides archive and delete from non-site-admins, and locks the key once items exist', async () => {
    mock(member, { 'GET /api/v1/spaces/PTB': () => ({ status: 200, body: space({ keyEditable: false }) }) });
    renderApp('/spaces/PTB/settings');
    expect(await screen.findByRole('heading', { name: 'Details' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Key/)).toHaveAttribute('readonly');
    expect(screen.getByText("The key can't change once work items exist.")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Archive space' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Workflows' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Automation' })).not.toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);
  });

  it('shows permission denied to someone who cannot administer, and not found for absent pages', async () => {
    mock(member, { 'GET /api/v1/spaces/PTB': () => ({ status: 200, body: space({ canAdminister: false }) }) });
    const first = renderApp('/spaces/PTB/settings/details');
    expect(await screen.findByText(/Ask a space admin for access/)).toBeInTheDocument();
    first.unmount();
    mock(admin);
    renderApp('/spaces/PTB/settings/automation');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });

  it('a non-member sees not found', async () => {
    mock(member, { 'GET /api/v1/spaces/PTB': () => error(404, 'NOT_FOUND') });
    renderApp('/spaces/PTB/settings/details');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });

  it('site admins archive after confirming', async () => {
    const user = userEvent.setup();
    const { calls } = mock(admin, { 'POST /api/v1/spaces/PTB/archive': () => ({ status: 200, body: space({ archivedAt: '2026-11-01T00:00:00.000Z' }) }), 'GET /api/v1/spaces': () => ({ status: 200, body: { nextCursor: null, items: [] } }) });
    renderApp('/spaces/PTB/settings/details');
    await user.click(await screen.findByRole('button', { name: 'Archive space' }));
    const dialog = await screen.findByRole('dialog', { name: 'Archive Portal?' });
    await user.click(within(dialog).getByRole('button', { name: 'Archive space' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/api/v1/spaces/PTB/archive')).toBe(true));
  });

  it('permissions: Administer space for Administrator is checked and disabled; save sends every permission', async () => {
    const user = userEvent.setup();
    const permissions = ['browse_space', 'administer_space'];
    const { calls } = mock(admin, {
      'GET /api/v1/spaces/PTB/permissions': () => ({ status: 200, body: { permissions, roles, grants: [{ permission: 'browse_space', roleIds: [1, 2, 3] }, { permission: 'administer_space', roleIds: [1] }], defaults: { browse_space: ['Administrator', 'Member', 'Viewer'], administer_space: ['Administrator'] } } }),
      'PUT /api/v1/spaces/PTB/permissions': () => ({ status: 200, body: {} }),
    });
    renderApp('/spaces/PTB/settings/permissions');
    const lock = await screen.findByRole('checkbox', { name: 'Administer space for Administrator' });
    expect(lock).toBeDisabled();
    expect(lock).toBeChecked();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'Browse space for Viewer' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ grants: [{ permission: 'browse_space', roleIds: [1, 2] }, { permission: 'administer_space', roleIds: [1] }] }));
  });

  it('people: the last-administrator refusal shows its message', async () => {
    const user = userEvent.setup();
    mock(admin, {
      'GET /api/v1/spaces/PTB/roles': () => ({ status: 200, body: { items: roles } }),
      'GET /api/v1/spaces/PTB/members': () => ({ status: 200, body: { nextCursor: null, items: [{ user: lead, email: 'asha.rao@example.com', roleId: 1, roleName: 'Administrator' }] } }),
      'DELETE /api/v1/spaces/PTB/members/7': () => error(409, 'LAST_SPACE_ADMIN'),
    });
    renderApp('/spaces/PTB/settings/people');
    await user.click(await screen.findByRole('button', { name: 'Actions for Asha Rao' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Remove' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Remove' }));
    expect(await within(dialog).findByText('A space needs at least one Administrator.')).toBeInTheDocument();
  });

  it('priorities: the default and the last cannot be deleted, and reorder uses buttons', async () => {
    const user = userEvent.setup();
    const items = [{ id: 1, name: 'High', icon: 'chevron-up', isDefault: false }, { id: 2, name: 'Medium', icon: 'equal', isDefault: true }];
    const { calls } = mock(admin, {
      'GET /api/v1/spaces/PTB/priorities': () => ({ status: 200, body: { items } }),
      'PUT /api/v1/spaces/PTB/priorities/order': () => ({ status: 200, body: { items } }),
    });
    renderApp('/spaces/PTB/settings/priorities');
    await user.click(await screen.findByRole('button', { name: 'Move Medium up' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ ids: [2, 1] }));
    expect(screen.getByRole('button', { name: 'Move High up' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Actions for Medium' }));
    expect(await screen.findByRole('menuitem', { name: 'Delete' })).toHaveAttribute('aria-disabled', 'true');
  });
});

describe('spaces admin (/settings/spaces)', () => {
  it('lists active spaces for site admins, with Trash showing the purge date', async () => {
    const user = userEvent.setup();
    mock(admin, {
      'GET /api/v1/spaces': (r) => {
        const state = new URL(r.url).searchParams.get('state');
        return { status: 200, body: { nextCursor: null, items: state === 'trash' ? [space({ deletedAt: '2026-10-01T00:00:00.000Z', purgeAt: '2026-11-30T00:00:00.000Z' })] : [space({ itemCount: 4 })] } };
      },
    });
    renderApp('/settings/spaces');
    expect(await screen.findByRole('heading', { name: 'Spaces' })).toBeInTheDocument();
    expect(await within(screen.getByRole('main')).findByRole('link', { name: 'Portal' })).toHaveAttribute('href', '/spaces/PTB/settings/details');
    await user.click(screen.getByRole('link', { name: 'Trash' }));
    expect(await screen.findByRole('columnheader', { name: 'Purged on' })).toBeInTheDocument();
    expect(await screen.findByText('30 Nov 2026')).toBeInTheDocument();
  });

  it('denies non-admins', async () => {
    mock(member);
    renderApp('/settings/spaces');
    expect(await screen.findByText(/Ask a site admin for access/)).toBeInTheDocument();
  });
});
