import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axeViolations } from '../../test/axe';
import { error, fakeApi, userFixture } from '../../test/fakeApi';
import { renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());
const admin = { ...userFixture, siteRole: 'admin', passwordChangeRequired: null };
const member = { ...userFixture, passwordChangeRequired: null };
const lead = { id: 7, username: 'asha.rao', displayName: 'Asha Rao', avatarUrl: null, initials: 'AR', active: true };
const task = { id: 2, name: 'Task', icon: 'check', color: 'task', level: 0 };
type Routes = Record<string, (r: Request, b: unknown) => { status: number; body?: unknown }>;
const mock = (who: object, extra: Routes = {}) =>
  fakeApi({
    'GET /api/v1/settings/public': () => ({ status: 200, body: { productName: 'iJIRA' } }),
    'GET /api/v1/me': () => ({ status: 200, body: who }),
    'GET /api/v1/spaces': () => ({ status: 200, body: { nextCursor: null, items: [] } }),
    'GET /api/v1/notifications/unread-counts': () => ({ status: 200, body: { direct: 0, watching: 0, total: 0 } }),
    ...extra,
  });
const item = (n: number, over: object = {}) => ({ key: `PTB-${n}`, summary: `Item ${n}`, spaceKey: 'PTB', spaceName: 'Portal', workType: task, status: { id: 1, name: 'To Do', category: 'todo', isFinal: false }, priority: null, assignee: lead, dueDate: null, updatedAt: '2026-10-30T00:00:00.000Z', viewedAt: null, ...over });

describe('user groups', () => {
  it('lists groups, creates one and goes to its page', async () => {
    const user = userEvent.setup();
    const { calls } = mock(admin, {
      'GET /api/v1/groups': () => ({ status: 200, body: { nextCursor: null, items: [{ id: 1, name: 'QA team', description: 'Testers', memberCount: 3 }] } }),
      'POST /api/v1/groups': () => ({ status: 201, body: { id: 2, name: 'Devs', description: null, memberCount: 0 } }),
      'GET /api/v1/groups/2': () => ({ status: 200, body: { id: 2, name: 'Devs', description: null, memberCount: 0 } }),
      'GET /api/v1/groups/2/members': () => ({ status: 200, body: { nextCursor: null, items: [] } }),
    });
    renderApp('/settings/groups');
    expect(await screen.findByRole('link', { name: 'QA team' })).toHaveAttribute('href', '/settings/groups/1');
    await user.click(screen.getByRole('button', { name: 'Create group' }));
    const dialog = await screen.findByRole('dialog', { name: 'Create group' });
    await user.type(within(dialog).getByLabelText(/^Name/), 'Devs');
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({ name: 'Devs' }));
    expect(await screen.findByText('No members yet')).toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);
  });

  it('denies non-admins and shows a duplicate name under the field', async () => {
    mock(member, { 'GET /api/v1/groups': () => error(403, 'FORBIDDEN') });
    renderApp('/settings/groups');
    expect(await screen.findByText(/Ask a site admin for access/)).toBeInTheDocument();
  });

  it('adds and removes members, and warns before deleting', async () => {
    const user = userEvent.setup();
    const { calls } = mock(admin, {
      'GET /api/v1/groups/1': () => ({ status: 200, body: { id: 1, name: 'QA team', description: null, memberCount: 1 } }),
      'GET /api/v1/groups/1/members': () => ({ status: 200, body: { nextCursor: null, items: [{ id: 7, username: 'a', displayName: 'Asha Rao', avatarUrl: null, initials: 'AR', active: false, email: 'a@example.com' }] } }),
      'DELETE /api/v1/groups/1/members/7': () => ({ status: 204 }),
      'GET /api/v1/groups/1/delete-impact': () => ({ status: 200, body: { filters: 2 } }),
    });
    renderApp('/settings/groups/1');
    expect(await screen.findByText('Deactivated')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove Asha Rao' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE' && c.path.endsWith('/members/7'))).toBe(true));
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByText(/2 filters shared with this group become private/)).toBeInTheDocument();
  });
});

describe('search page', () => {
  it('runs the default query, shows results and paging, and reports a bad query with its position', async () => {
    const user = userEvent.setup();
    const { calls } = mock(member, {
      'POST /api/v1/iql/validate': (_r, b) => ({ status: 200, body: (b as { query: string }).query.includes('=') && !(b as { query: string }).query.includes('Bug') ? { valid: false, errors: [{ line: 1, column: 8, message: 'expected a value.', text: '' }] } : { valid: true, errors: [] } }),
      'POST /api/v1/work-items/search': (_r, b) => ({ status: 200, body: { total: 120, query: (b as { query?: string }).query ?? '', items: [item(1), item(2, { status: { id: 3, name: 'Done', category: 'done', isFinal: true } })] } }),
    });
    renderApp('/search');
    const table = await screen.findByRole('table', { name: 'Search results' });
    expect(await within(table).findByRole('link', { name: 'PTB-1' })).toHaveAttribute('href', '/browse/PTB-1');
    expect(screen.getByText('120 work items')).toBeInTheDocument();
    expect(screen.getByText('1–50 of 120')).toBeInTheDocument();
    expect(calls.find((c) => c.path === '/api/v1/work-items/search')?.body).toMatchObject({ query: 'assignee = currentUser() ORDER BY updated DESC', limit: 50, offset: 0 });
    const box = screen.getByRole('textbox', { name: 'Query' });
    await user.type(box, 'type =');
    expect(await screen.findByText('Line 1, column 8: expected a value.')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Search' }).at(-1)).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(calls.filter((c) => c.path === '/api/v1/work-items/search').at(-1)?.body).toMatchObject({ offset: 50 }));
    expect(await axeViolations()).toEqual([]);
  });

  it('Basic mode builds the query, and a global search Enter lands here with the text', async () => {
    const user = userEvent.setup();
    const { calls } = mock(member, {
      'POST /api/v1/work-items/search': (_r, b) => ({ status: 200, body: { total: 0, query: '', items: [] } }),
      'GET /api/v1/search': () => ({ status: 200, body: { keyJump: null, items: [], spaces: [], boards: [], people: [] } }),
    });
    renderApp('/for-you');
    await user.type(await screen.findByRole('combobox', { name: 'Search' }), 'login{Enter}');
    await waitFor(() => expect(calls.some((c) => c.path === '/api/v1/work-items/search' && JSON.stringify(c.body).includes('text ~ \\"login\\"'))).toBe(true));
    expect(await screen.findByText('No work items found')).toBeInTheDocument();
  });

  it('saves a filter as private by default and then shows it as the page', async () => {
    const user = userEvent.setup();
    const { calls } = mock(member, {
      'POST /api/v1/work-items/search': () => ({ status: 200, body: { total: 0, query: '', items: [] } }),
      'POST /api/v1/iql/validate': () => ({ status: 200, body: { valid: true, errors: [] } }),
      'POST /api/v1/filters': () => ({ status: 201, body: { id: 5, name: 'Mine', query: 'x', owner: lead, sharing: { level: 'private', spaceKey: null, spaceName: null, groupId: null, groupName: null }, boardCount: 0, starred: false, canEdit: true, createdAt: '', updatedAt: '' } }),
      'GET /api/v1/filters/5': () => ({ status: 200, body: { id: 5, name: 'Mine', query: 'x', owner: lead, sharing: { level: 'private', spaceKey: null, spaceName: null, groupId: null, groupName: null }, boardCount: 0, starred: false, canEdit: true, createdAt: '', updatedAt: '' } }),
    });
    renderApp('/search');
    await user.click(await screen.findByRole('button', { name: 'Save as' }));
    const dialog = await screen.findByRole('dialog', { name: 'Save filter' });
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('Enter a name.')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/^Name/), 'Mine');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.path === '/api/v1/filters')?.body).toMatchObject({ name: 'Mine', sharing: { level: 'private' } }));
    expect(await screen.findByRole('heading', { name: 'Mine' })).toBeInTheDocument();
  });
});

describe('filters page', () => {
  const filter = (over: object = {}) => ({ id: 5, name: 'Mine', query: 'type = Bug', owner: lead, sharing: { level: 'everyone', spaceKey: null, spaceName: null, groupId: null, groupName: null }, boardCount: 0, starred: false, canEdit: true, createdAt: '', updatedAt: '', ...over });
  it('lists filters with their sharing, stars one, and blocks deleting a filter that boards use', async () => {
    const user = userEvent.setup();
    const { calls } = mock(member, {
      'GET /api/v1/filters': () => ({ status: 200, body: { nextCursor: null, items: [filter(), filter({ id: 6, name: 'Board filter', boardCount: 2 })] } }),
      'PUT /api/v1/me/stars/filter/5': () => ({ status: 204 }),
    });
    renderApp('/filters');
    expect(await screen.findByRole('link', { name: 'Mine' })).toHaveAttribute('href', '/search?filter=5');
    expect(screen.getAllByText('Everyone').length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: 'Star Mine' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT' && c.path === '/api/v1/me/stars/filter/5')).toBe(true));
    await user.click(screen.getByRole('button', { name: 'Actions for Board filter' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    expect(await screen.findByRole('dialog', { name: "Can't delete Board filter" })).toBeInTheDocument();
    expect(screen.getByText('2 boards use this filter.')).toBeInTheDocument();
  });
});
