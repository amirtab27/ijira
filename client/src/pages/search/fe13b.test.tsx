import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeApi, userFixture } from '../../test/fakeApi';
import { renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());
beforeEach(() => localStorage.clear());
const member = { ...userFixture, passwordChangeRequired: null };
const lead = { id: 7, username: 'asha.rao', displayName: 'Asha Rao', avatarUrl: null, initials: 'AR', active: true };
const task = { id: 2, name: 'Task', icon: 'check', color: 'task', level: 0 };
type Routes = Record<string, (r: Request, b: unknown) => { status: number; body?: unknown }>;
const row = (n: number, over: object = {}) => ({
  key: `PTB-${n}`, summary: `Item ${n}`, spaceKey: 'PTB', spaceName: 'Portal', workType: task, status: { id: 1, name: 'To Do', category: 'todo', isFinal: false }, priority: { id: 1, name: 'Medium', icon: 'equal' },
  assignee: lead, dueDate: null, updatedAt: '2026-10-01T00:00:00.000Z', viewedAt: null, custom: {}, reporter: lead, resolution: null, createdAt: '2026-10-01T00:00:00.000Z', resolvedAt: null, startDate: null,
  labels: ['ui'], components: [], fixVersions: [], originalEstimateMinutes: 90, remainingEstimateMinutes: null, timeSpentMinutes: 0, storyPoints: null, flagged: false, parentKey: null, sprint: null,
  canEdit: true, canAssign: true, canTransition: true, canDelete: true, ...over,
});
const mock = (extra: Routes = {}) =>
  fakeApi({
    'GET /api/v1/settings/public': () => ({ status: 200, body: { productName: 'iJIRA' } }),
    'GET /api/v1/me': () => ({ status: 200, body: member }),
    'GET /api/v1/spaces': () => ({ status: 200, body: { nextCursor: null, items: [] } }),
    'GET /api/v1/notifications/unread-counts': () => ({ status: 200, body: { direct: 0, watching: 0, total: 0 } }),
    'GET /api/v1/custom-fields/lookup': () => ({ status: 200, body: { items: [] } }),
    'GET /api/v1/iql/metadata': () => ({ status: 200, body: { fields: [], functions: [], keywords: [] } }),
    'POST /api/v1/iql/validate': () => ({ status: 200, body: { valid: true, errors: [] } }),
    'GET /api/v1/iql/values': () => ({ status: 200, body: { items: [] } }),
    'POST /api/v1/work-items/search': () => ({ status: 200, body: { total: 2, query: '', items: [row(1), row(2)] } }),
    'GET /api/v1/spaces/PTB/priorities': () => ({ status: 200, body: { items: [{ id: 1, name: 'Medium', icon: 'equal', isDefault: true }, { id: 2, name: 'High', icon: 'chevron-up', isDefault: false }] } }),
    'GET /api/v1/spaces/PTB/components': () => ({ status: 200, body: { items: [] } }),
    'GET /api/v1/spaces/PTB/versions': () => ({ status: 200, body: { items: [] } }),
    ...extra,
  });
const lastSearch = (calls: Array<{ method: string; path: string; body: unknown }>) => calls.filter((c) => c.path === '/api/v1/work-items/search').at(-1)?.body;

describe('Query and Basic modes', () => {
  it('switching Query to Basic fills the controls, and says so when the query cannot be shown', async () => {
    const user = userEvent.setup();
    mock();
    renderApp('/search?query=' + encodeURIComponent('text ~ "login" AND status = "To Do" ORDER BY updated DESC'));
    await user.click(await screen.findByRole('button', { name: 'Basic' }));
    expect(await screen.findByLabelText('Contains text')).toHaveValue('login');
    await user.click(screen.getByRole('button', { name: 'Query' }));
    const box = await screen.findByRole('textbox', { name: 'Query' });
    await user.clear(box);
    await user.type(box, 'status = Done OR priority = High');
    await user.click(screen.getByRole('button', { name: 'Basic' }));
    expect(await screen.findByText("This query can't be shown in Basic mode. Keep editing it as a query.")).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Query' })).toHaveValue('status = Done OR priority = High');
  });

  it('the More menu adds a criterion, and a date range becomes query clauses', async () => {
    const user = userEvent.setup();
    const { calls } = mock();
    renderApp('/search?mode=basic');
    await user.click(await screen.findByRole('button', { name: 'More' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Created' }));
    await user.click(await screen.findByRole('combobox', { name: 'Created' }));
    await user.click(await screen.findByRole('option', { name: 'Custom range' }));
    await user.type(await screen.findByRole('textbox', { name: 'From' }), '1 Nov 2026');
    await user.keyboard('{Enter}');
    await user.click(screen.getAllByRole('button', { name: 'Search' }).at(-1) as HTMLElement);
    await waitFor(() => expect(String((lastSearch(calls) as { query: string }).query)).toMatch(/created >= "2026-11-01"/));
    await user.click(screen.getByRole('button', { name: 'More' }));
    expect(screen.queryByRole('menuitem', { name: 'Created' })).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Remove Created' }));
    expect(screen.queryByRole('combobox', { name: 'Created' })).not.toBeInTheDocument();
  });
});

describe('Detail view', () => {
  it('lists the results beside one work item, and arrow keys move through them', async () => {
    const user = userEvent.setup();
    const { calls } = mock({ 'GET /api/v1/work-items/PTB-1': () => ({ status: 404 }), 'GET /api/v1/work-items/PTB-2': () => ({ status: 404 }) });
    renderApp('/search');
    await user.click(await screen.findByRole('button', { name: 'Detail view' }));
    const list = await screen.findByRole('listbox', { name: 'Results' });
    const options = within(list).getAllByRole('option');
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(calls.some((c) => c.path === '/api/v1/work-items/PTB-1')).toBe(true));
    options[0].focus();
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(calls.some((c) => c.path === '/api/v1/work-items/PTB-2')).toBe(true));
    expect(screen.queryByRole('table', { name: 'Search results' })).not.toBeInTheDocument();
    expect(localStorage.getItem('ijira.search.layout')).toBe('detail');
  });
});

describe('inline edit cells', () => {
  it('after an edit the row is re-checked; one that no longer matches stays, greyed with a reason', async () => {
    const user = userEvent.setup();
    let edited = false;
    const { calls } = mock({
      'POST /api/v1/work-items/search': (_r, b) => {
        const q = String((b as { query?: string }).query ?? '');
        if (q.startsWith('key = ')) return { status: 200, body: { total: 1, query: q, items: [row(1, { priority: { id: 2, name: 'High', icon: 'chevron-up' } })] } };
        if (q.includes('AND key =')) return { status: 200, body: { total: edited ? 0 : 1, query: q, items: [] } };
        return { status: 200, body: { total: 1, query: q, items: [row(1)] } };
      },
      'PATCH /api/v1/work-items/PTB-1': () => { edited = true; return { status: 200, body: {} }; },
    });
    renderApp('/search?query=' + encodeURIComponent('priority = Medium'));
    const table = await screen.findByRole('table', { name: 'Search results' });
    await user.click(await within(table).findByRole('button', { name: /^Priority/ }));
    await user.click(await screen.findByRole('combobox', { name: 'Priority' }));
    await user.click(await screen.findByRole('option', { name: 'High' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ priorityId: 2 }));
    expect(await within(table).findByTitle('No longer matches the query.')).toBeInTheDocument();
  });

  it('Status offers the transitions the person may run, leaving ones that need more to the work item', async () => {
    const user = userEvent.setup();
    const { calls } = mock({
      'GET /api/v1/work-items/PTB-1/transitions': () => ({ status: 200, body: { items: [
        { transitionId: 5, name: 'Start', fromAny: true, toStatusId: 2, toStatusName: 'In Progress', toCategory: 'in_progress', toFinal: false, resolutionFixed: false, requiresComment: false, missingFields: [] },
        { transitionId: 6, name: 'Finish', fromAny: true, toStatusId: 3, toStatusName: 'Done', toCategory: 'done', toFinal: true, resolutionFixed: false, requiresComment: true, missingFields: [] },
      ] } }),
      'POST /api/v1/work-items/PTB-1/transitions': () => ({ status: 200, body: {} }),
    });
    renderApp('/search');
    const table = await screen.findByRole('table', { name: 'Search results' });
    await user.click((await within(table).findAllByRole('button', { name: /Status:/ }))[0]);
    expect(await screen.findByRole('menuitem', { name: /Done/ })).toHaveAttribute('aria-disabled', 'true');
    await user.click(await screen.findByRole('menuitem', { name: /In Progress/ }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.path.endsWith('/transitions'))?.body).toEqual({ transitionId: 5 }));
  });

  it('Original estimate edits in place and sends the text; read-only rows show plain text', async () => {
    const user = userEvent.setup();
    const { calls } = mock({
      'POST /api/v1/work-items/search': () => ({ status: 200, body: { total: 2, query: '', items: [row(1), row(2, { canEdit: false })] } }),
      'PATCH /api/v1/work-items/PTB-1': () => ({ status: 200, body: {} }),
    });
    renderApp('/search');
    await user.click(await screen.findByRole('button', { name: 'Columns' }));
    await user.click(await screen.findByRole('checkbox', { name: 'Original estimate' }));
    await user.click(screen.getByRole('button', { name: 'Done' }));
    const table = await screen.findByRole('table', { name: 'Search results' });
    const cell = (await within(table).findAllByRole('button', { name: /^Original estimate/ }))[0];
    expect(within(table).getAllByRole('button', { name: /^Original estimate/ })).toHaveLength(1);
    await user.click(cell);
    const input = await screen.findByRole('textbox', { name: 'Original estimate' });
    await user.clear(input);
    await user.type(input, '3h{Enter}');
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ originalEstimate: '3h' }));
  });

  it('Labels edit in place', async () => {
    const user = userEvent.setup();
    const { calls } = mock({ 'PATCH /api/v1/work-items/PTB-1': () => ({ status: 200, body: {} }) });
    renderApp('/search');
    await user.click(await screen.findByRole('button', { name: 'Columns' }));
    await user.click(await screen.findByRole('checkbox', { name: 'Labels' }));
    await user.click(screen.getByRole('button', { name: 'Done' }));
    const table = await screen.findByRole('table', { name: 'Search results' });
    await user.click((await within(table).findAllByRole('button', { name: /^Labels/ }))[0]);
    await user.type(await screen.findByRole('combobox', { name: 'Labels' }), 'web');
    await user.click(await screen.findByRole('option', { name: 'web' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ labels: ['ui', 'web'] }));
  });
});
