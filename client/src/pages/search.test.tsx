import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axeViolations } from '../test/axe';
import { fakeApi, userFixture } from '../test/fakeApi';
import { renderApp } from '../test/renderApp';
import { createApiSource } from './forYou/apiSource';

afterEach(() => vi.unstubAllGlobals());
const me = { ...userFixture, passwordChangeRequired: null };
const lead = { id: 7, username: 'asha.rao', displayName: 'Asha Rao', avatarUrl: null, initials: 'AR', active: true };
const task = { id: 2, name: 'Task', icon: 'check', color: 'task', level: 0 };
const status = { id: 1, name: 'To Do', category: 'todo', isFinal: false };
const hit = { key: 'PTB-1', summary: 'Fix login', spaceKey: 'PTB', spaceName: 'Portal', workType: task, status };
type Routes = Record<string, (r: Request, b: unknown) => { status: number; body?: unknown }>;
const mock = (extra: Routes = {}) =>
  fakeApi({
    'GET /api/v1/settings/public': () => ({ status: 200, body: { productName: 'iJIRA' } }),
    'GET /api/v1/me': () => ({ status: 200, body: me }),
    'GET /api/v1/spaces': () => ({ status: 200, body: { nextCursor: null, items: [] } }),
    'GET /api/v1/notifications/unread-counts': () => ({ status: 200, body: { direct: 0, watching: 0, total: 0 } }),
    'GET /api/v1/me/recent-items': () => ({ status: 200, body: { items: [{ ...hit, priority: null, assignee: null, dueDate: null, viewedAt: '2026-10-30T00:00:00.000Z' }] } }),
    'GET /api/v1/me/recent-boards': () => ({ status: 200, body: { items: [{ id: 4, name: 'Portal board', type: 'kanban', spaceKey: 'PTB', spaceName: 'Portal', viewedAt: '2026-10-30T00:00:00.000Z' }] } }),
    'GET /api/v1/me/recent-spaces': () => ({ status: 200, body: { items: [{ id: 1, key: 'PTB', name: 'Portal', icon: 'rocket', viewedAt: '2026-10-30T00:00:00.000Z' }] } }),
    'GET /api/v1/search': (r) => {
      const q = new URL(r.url).searchParams.get('q') ?? '';
      return { status: 200, body: { keyJump: q.toLowerCase() === 'ptb-1' ? hit : null, items: q === 'zzz' ? [] : [hit], spaces: q === 'zzz' ? [] : [{ id: 1, key: 'PTB', name: 'Portal', icon: 'rocket' }], boards: [], people: q === 'zzz' ? [] : [{ id: 9, displayName: 'Bea Lee', email: 'bea@example.com', timeZone: 'Asia/Kolkata', avatarUrl: null, initials: 'BL' }] } };
    },
    ...extra,
  });

describe('global search', () => {
  it('shows recents on focus, and `/` focuses the field', async () => {
    const user = userEvent.setup();
    mock();
    renderApp('/for-you');
    const field = await screen.findByRole('combobox', { name: 'Search' });
    await user.keyboard('/');
    expect(field).toHaveFocus();
    const list = await screen.findByRole('listbox', { name: 'Search results' });
    expect(await within(list).findByText('Recent work items')).toBeInTheDocument();
    expect(within(list).getByText('Recent boards')).toBeInTheDocument();
    expect(within(list).getByText('Recent spaces')).toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);
  });

  it('groups results, jumps on a typed key with Enter, and ignores case', async () => {
    const user = userEvent.setup();
    mock({ 'GET /api/v1/work-items/PTB-1': () => ({ status: 404, body: { code: 'NOT_FOUND', message: 'x', fieldErrors: [] } }) });
    renderApp('/for-you');
    const field = await screen.findByRole('combobox', { name: 'Search' });
    await user.type(field, 'ptb-1');
    const list = await screen.findByRole('listbox', { name: 'Search results' });
    expect(await within(list).findByText('Go to PTB-1')).toBeInTheDocument();
    expect(within(list).getByText('Work items')).toBeInTheDocument();
    expect(within(list).getByText('Spaces')).toBeInTheDocument();
    expect(within(list).getByText('People')).toBeInTheDocument();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
  });

  it('DEF-007: Enter straight after typing a key jumps once the results arrive', async () => {
    const user = userEvent.setup();
    mock({ 'GET /api/v1/work-items/PTB-1': () => ({ status: 404, body: { code: 'NOT_FOUND', message: 'x', fieldErrors: [] } }) });
    renderApp('/for-you');
    await user.type(await screen.findByRole('combobox', { name: 'Search' }), 'ptb-1{Enter}');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/browse/PTB-1');
  });

  it('a person row opens a profile card instead of navigating', async () => {
    const user = userEvent.setup();
    mock();
    renderApp('/for-you');
    await user.type(await screen.findByRole('combobox', { name: 'Search' }), 'bea');
    await user.click(await screen.findByRole('option', { name: /Bea Lee/ }));
    const card = await screen.findByRole('dialog', { name: 'Profile of Bea Lee' });
    expect(within(card).getByText('bea@example.com')).toBeInTheDocument();
    expect(within(card).getByText(/Asia\/Kolkata/)).toBeInTheDocument();
  });

  it('says so when nothing matches', async () => {
    const user = userEvent.setup();
    mock();
    renderApp('/for-you');
    await user.type(await screen.findByRole('combobox', { name: 'Search' }), 'zzz');
    expect(await screen.findByText('No results for "zzz"')).toBeInTheDocument();
  });

  it('Esc closes, and a second Esc clears the text', async () => {
    const user = userEvent.setup();
    mock();
    renderApp('/for-you');
    const field = await screen.findByRole('combobox', { name: 'Search' });
    await user.type(field, 'zzz');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(field).toHaveValue('');
  });
});

describe('For you on real data', () => {
  it('maps the assigned list and sends the cursor', async () => {
    const { calls } = mock({
      'GET /api/v1/for-you/assigned': () => ({ status: 200, body: { nextCursor: 'c2', items: [{ ...hit, priority: { id: 1, name: 'High', icon: 'chevron-up' }, assignee: lead, dueDate: '2026-11-05', updatedAt: '2026-10-30T00:00:00.000Z', viewedAt: null }] } }),
    });
    const page = await createApiSource().list('assigned', 'c1');
    expect(page.nextCursor).toBe('c2');
    expect(page.items[0]).toMatchObject({ key: 'PTB-1', typeName: 'Task', statusCategory: 'todo', priorityIcon: 'high', dueDate: '2026-11-05', statusFinal: false });
    expect(calls[0].path).toBe('/api/v1/for-you/assigned');
  });

  it('stars a space by its id and a board by its id', async () => {
    const { calls } = mock({
      'GET /api/v1/me/stars': () => ({ status: 200, body: { items: [{ kind: 'space', id: 1, name: 'Portal', spaceKey: 'PTB', spaceName: 'Portal', spaceIcon: 'rocket', boardType: null }, { kind: 'board', id: 4, name: 'Portal board', spaceKey: 'PTB', spaceName: 'Portal', spaceIcon: 'rocket', boardType: 'kanban' }] } }),
      'PUT /api/v1/me/stars/space/1': () => ({ status: 204 }),
      'DELETE /api/v1/me/stars/board/4': () => ({ status: 204 }),
    });
    const source = createApiSource();
    const data = await source.starred();
    expect(data.spaces).toEqual([{ key: 'PTB', name: 'Portal' }]);
    expect(data.boards[0]).toMatchObject({ id: '4', name: 'Portal board' });
    await source.setStar({ kind: 'space', key: 'PTB' }, true);
    await source.setStar({ kind: 'board', id: '4' }, false);
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(expect.arrayContaining(['PUT /api/v1/me/stars/space/1', 'DELETE /api/v1/me/stars/board/4']));
    void render;
  });
});
