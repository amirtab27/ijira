import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axeViolations } from '../../test/axe';
import { error, fakeApi, userFixture } from '../../test/fakeApi';
import { renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());
beforeEach(() => localStorage.clear());
const me = { ...userFixture, passwordChangeRequired: null };
const owner = { id: 7, username: 'asha.rao', displayName: 'Asha Rao', avatarUrl: null, initials: 'AR', active: true };
const other = { id: 8, username: 'ravi', displayName: 'Ravi Menon', avatarUrl: null, initials: 'RM', active: true };
const sharing = (level = 'private', over: object = {}) => ({ level, spaceKey: null, spaceName: null, groupId: null, groupName: null, ...over });
const summary = (id: number, name: string, over: object = {}) => ({ id, name, description: null, layout: 'two_equal', isDefault: false, owner, sharing: sharing(), gadgetCount: 2, canEdit: true, updatedAt: '2026-11-10T00:00:00.000Z', lastViewedAt: null, ...over });
const gadget = (id: number, type: string, column: number, position: number, over: object = {}) => ({ id, type, title: null, settings: {}, configured: true, column, position, ...over });
const dashboard = (over: object = {}) => ({ ...summary(1, 'Sprint overview'), columns: 2, gadgets: [gadget(11, 'assigned_to_me', 0, 0), gadget(12, 'pie_chart', 1, 0), gadget(13, 'filter_results', 0, 1)], ...over });
const catalogue = { maxGadgets: 20, items: [
  { type: 'assigned_to_me', name: 'Assigned to me', description: 'Open work items assigned to you.', category: 'Work items', settings: [{ key: 'rows', label: 'Rows', kind: 'select', required: false, default: 10, options: ['5', '10'] }] },
  { type: 'pie_chart', name: 'Pie chart', description: 'Work items split by a field.', category: 'Charts', settings: [{ key: 'source', label: 'Source', kind: 'source', required: true, default: null, options: [] }, { key: 'by', label: 'Group by', kind: 'select', required: true, default: 'status', options: ['status'] }] },
] };
const data = (gadgetId: number, type: string, status = 'ok', extra: object = {}) => ({ gadgetId, type, status, subtitle: null, ...extra });
const row = { key: 'PTB-1', summary: 'Fix login', status: { id: 1, name: 'To Do', category: 'todo', isFinal: false }, priority: { id: 1, name: 'High', icon: 'chevron-up' }, workType: { id: 2, name: 'Task', icon: 'check', color: 'task', level: 0 }, dueDate: null, assignee: null, updatedAt: '2026-11-10T00:00:00.000Z' };
type Routes = Record<string, (r: Request, b: unknown) => { status: number; body?: unknown }>;
const mock = (extra: Routes = {}) => fakeApi({
  'GET /api/v1/settings/public': () => ({ status: 200, body: { productName: 'iJIRA' } }),
  'GET /api/v1/me': () => ({ status: 200, body: me }),
  'GET /api/v1/spaces': () => ({ status: 200, body: { nextCursor: null, items: [{ id: 1, key: 'PTB', name: 'Portal', icon: 'rocket', lead: owner, canAdminister: true, myPermissions: [], boards: [{ id: 1, name: 'PTB board', type: 'scrum' }], archivedAt: null, deletedAt: null, purgeAt: null }] } }),
  'GET /api/v1/notifications/unread-counts': () => ({ status: 200, body: { direct: 0, watching: 0, total: 0 } }),
  'GET /api/v1/gadgets': () => ({ status: 200, body: catalogue }),
  'GET /api/v1/groups': () => ({ status: 200, body: { nextCursor: null, items: [{ id: 3, name: 'QA team', description: null, memberCount: 2 }] } }),
  ...extra,
});
const listOf = (_scope: 'mine', mine: object[], shared: object[]) => (r: Request) => ({ status: 200, body: { nextCursor: null, items: new URL(r.url).searchParams.get('scope') === 'shared' ? shared : mine } });

describe('Dashboards list', () => {
  it('lists mine with the default marked, switches to Shared with me with the owner and Copy, and has no axe violations', async () => {
    const user = userEvent.setup();
    mock({ 'GET /api/v1/dashboards': listOf('mine', [summary(1, 'Sprint overview', { isDefault: true }), summary(2, 'Team health')], [summary(5, 'Ops view', { owner: other, canEdit: false, sharing: sharing('group', { groupId: 3, groupName: 'QA team' }) })]) });
    renderApp('/dashboards');
    const table = await screen.findByRole('table', { name: 'My dashboards' });
    expect(await within(table).findByRole('link', { name: 'Sprint overview' })).toHaveAttribute('href', '/dashboards/1');
    expect(within(table).getByText('Default')).toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);
    await user.click(screen.getByRole('link', { name: 'Shared with me' }));
    const shared = await screen.findByRole('table', { name: 'Shared with me' });
    expect(await within(shared).findByText('Ravi Menon')).toBeInTheDocument();
    expect(within(shared).getByText('Group: QA team')).toBeInTheDocument();
    await user.click(within(shared).getByRole('button', { name: 'Actions for Ops view' }));
    expect(await screen.findByRole('menuitem', { name: 'Copy dashboard' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Delete' })).not.toBeInTheDocument();
  });

  it('creates a dashboard, refuses a taken name, and goes to the new page', async () => {
    const user = userEvent.setup();
    let taken = true;
    const { calls } = mock({
      'GET /api/v1/dashboards': listOf('mine', [], []),
      'POST /api/v1/dashboards': () => (taken ? error(409, 'NAME_TAKEN') : { status: 201, body: dashboard({ id: 9, name: 'New one', gadgets: [] }) }),
      'GET /api/v1/dashboards/9': () => ({ status: 200, body: dashboard({ id: 9, name: 'New one', gadgets: [] }) }),
    });
    renderApp('/dashboards');
    expect(await screen.findByText('No dashboards yet')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Create dashboard' })[0]);
    const dialog = await screen.findByRole('dialog', { name: 'Create dashboard' });
    await user.type(within(dialog).getByLabelText(/^Name/), 'New one');
    await user.click(within(dialog).getByRole('button', { name: 'Create dashboard' }));
    expect(await within(dialog).findByText('You already have a dashboard with this name.')).toBeInTheDocument();
    taken = false;
    await user.click(within(dialog).getByRole('button', { name: 'Create dashboard' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.path === '/api/v1/dashboards')?.body).toMatchObject({ name: 'New one', layout: 'two_equal' }));
    expect(await screen.findByRole('heading', { name: 'New one', level: 1 })).toBeInTheDocument();
    expect(await screen.findByText('This dashboard is empty')).toBeInTheDocument();
  });
});

describe('Dashboard page', () => {
  const gadgetRoutes: Routes = {
    'GET /api/v1/dashboards/1/gadgets/11/data': () => ({ status: 200, body: data(11, 'assigned_to_me', 'ok', { subtitle: 'Assigned to you', assigned: { items: [{ ...row, spaceKey: 'PTB', spaceName: 'Portal', updatedAt: '', viewedAt: null }] } }) }),
    'GET /api/v1/dashboards/1/gadgets/12/data': () => ({ status: 200, body: data(12, 'pie_chart', 'ok', { subtitle: 'PTB board', pie: { sourceName: 'PTB board', boardId: 1, by: 'status', total: 3, segments: [{ label: 'To Do', count: 2, query: 'status = "To Do"' }, { label: 'Done', count: 1, query: null }] } }) }),
    'GET /api/v1/dashboards/1/gadgets/13/data': () => ({ status: 200, body: data(13, 'filter_results', 'unavailable') }),
  };

  it('shows each gadget as a section with its own states: a list, a chart, and an unavailable source', async () => {
    mock({ 'GET /api/v1/dashboards/1': () => ({ status: 200, body: dashboard() }), ...gadgetRoutes });
    renderApp('/dashboards/1');
    expect(await screen.findByRole('heading', { name: 'Sprint overview', level: 1 })).toBeInTheDocument();
    const assigned = await screen.findByRole('region', { name: 'Assigned to me' });
    expect(await within(assigned).findByRole('link', { name: 'PTB-1' })).toBeInTheDocument();
    const pie = screen.getByRole('region', { name: 'Pie chart' });
    expect(await within(pie).findByRole('button', { name: /^To Do\s?2 \(67%\)$/ })).toBeInTheDocument();
    const filter = screen.getByRole('region', { name: 'Filter results' });
    expect(await within(filter).findByText("This gadget's filter or board isn't available.")).toBeInTheDocument();
    expect(within(filter).getByRole('button', { name: 'Configure' })).toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);
  });

  it('a pie slice opens its work items by query', async () => {
    const user = userEvent.setup();
    const { calls } = mock({ 'GET /api/v1/dashboards/1': () => ({ status: 200, body: dashboard() }), ...gadgetRoutes, 'POST /api/v1/work-items/search': () => ({ status: 200, body: { total: 2, query: '', items: [] } }) });
    renderApp('/dashboards/1');
    await user.click(await screen.findByRole('button', { name: /^To Do\s?2 \(67%\)$/ }));
    await screen.findByRole('dialog', { name: 'To Do' });
    await waitFor(() => expect(calls.some((c) => c.path === '/api/v1/work-items/search' && (c.body as { query: string }).query === 'status = "To Do"')).toBe(true));
  });

  it('a viewer sees no edit controls, an explanation, and Copy dashboard', async () => {
    mock({ 'GET /api/v1/dashboards/1': () => ({ status: 200, body: dashboard({ canEdit: false, owner: other, sharing: sharing('space', { spaceKey: 'PTB', spaceName: 'Portal' }) }) }), ...gadgetRoutes });
    renderApp('/dashboards/1');
    expect(await screen.findByText(/Ravi Menon shared this dashboard with Space: Portal\. You can view it but not change it\./)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy dashboard' })).toBeInTheDocument();
    for (const name of ['Add gadget', 'Edit layout', 'Share']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    const filter = await screen.findByRole('region', { name: 'Filter results' });
    expect(await within(filter).findByText("This gadget's filter or board isn't available.")).toBeInTheDocument();
    expect(within(filter).queryByRole('button', { name: 'Configure' })).not.toBeInTheDocument();
  });

  it('Add gadget lists only the catalogue; one with required settings opens Configure, and Cancel removes it', async () => {
    const user = userEvent.setup();
    const { calls } = mock({
      'GET /api/v1/dashboards/1': () => ({ status: 200, body: dashboard({ gadgets: [] }) }),
      'POST /api/v1/dashboards/1/gadgets': () => ({ status: 201, body: gadget(20, 'pie_chart', 0, 0, { configured: false }) }),
      'DELETE /api/v1/dashboards/1/gadgets/20': () => ({ status: 204 }),
    });
    renderApp('/dashboards/1');
    await user.click((await screen.findAllByRole('button', { name: 'Add gadget' }))[0]);
    const picker = await screen.findByRole('dialog', { name: 'Add a gadget' });
    expect(await within(picker).findAllByRole('button', { name: /^Add / })).toHaveLength(2);
    await user.click(within(picker).getByRole('button', { name: 'Add Pie chart' }));
    const cfg = await screen.findByRole('dialog', { name: 'Configure Pie chart' });
    await user.click(within(cfg).getByRole('button', { name: 'Add gadget' }));
    expect((await within(cfg).findAllByText(/Choose a/)).length).toBeGreaterThan(0);
    await user.click(within(cfg).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE' && c.path === '/api/v1/dashboards/1/gadgets/20')).toBe(true));
  });

  it('Edit layout: Move buttons rearrange, the layout saves as columns of ids, and the move is announced', async () => {
    const user = userEvent.setup();
    const { calls } = mock({ 'GET /api/v1/dashboards/1': () => ({ status: 200, body: dashboard() }), ...gadgetRoutes, 'PUT /api/v1/dashboards/1/layout': () => ({ status: 200, body: dashboard() }) });
    renderApp('/dashboards/1');
    await user.click(await screen.findByRole('button', { name: 'Edit layout' }));
    expect(screen.getByText('Drag gadgets, or use their menus, to rearrange them.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Move Assigned to me down' }));
    expect(screen.getAllByRole('status').map((n) => n.textContent).join(' ')).toContain('Assigned to me moved to column 1, position 2 of 2');
    await user.click(screen.getByRole('button', { name: 'Save layout' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT' && c.path.endsWith('/layout'))?.body).toMatchObject({ layout: 'two_equal', columns: [[13, 11], [12]] }));
  });

  it('Share needs a space for a space, then saves; Set as default says so', async () => {
    const user = userEvent.setup();
    const { calls } = mock({
      'GET /api/v1/dashboards/1': () => ({ status: 200, body: dashboard() }), ...gadgetRoutes,
      'PUT /api/v1/dashboards/1/sharing': () => ({ status: 200, body: dashboard() }),
      'PUT /api/v1/dashboards/1/default': () => ({ status: 200, body: dashboard({ isDefault: true }) }),
    });
    renderApp('/dashboards/1');
    await user.click(await screen.findByRole('button', { name: 'Share' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share Sprint overview' });
    await user.click(within(dialog).getByRole('radio', { name: /Space/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('Choose a space')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('combobox', { name: /Space/ }));
    await user.click(await screen.findByRole('option', { name: /Portal/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT' && c.path.endsWith('/sharing'))?.body).toEqual({ level: 'space', spaceKey: 'PTB' }));
    await user.click(await screen.findByRole('button', { name: 'More actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Set as default' }));
    expect(await screen.findByText('Sprint overview is now your default dashboard')).toBeInTheDocument();
  });

  it('a dashboard that does not exist, or is not visible, shows the not-found page', async () => {
    mock({ 'GET /api/v1/dashboards/4': () => error(404, 'NOT_FOUND') });
    renderApp('/dashboards/4');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});

describe('sidebar and For you', () => {
  it('the Dashboards flyout lists mine (default first, tagged), shared with the owner, and a link to all', async () => {
    const user = userEvent.setup();
    mock({ 'GET /api/v1/dashboards': listOf('mine', [summary(1, 'Sprint overview', { isDefault: true }), summary(2, 'Team health')], [summary(5, 'Ops view', { owner: other, canEdit: false })]) });
    renderApp('/for-you');
    await user.click(await screen.findByRole('button', { name: 'Dashboards' }));
    const flyout = await screen.findByRole('dialog', { name: 'Dashboards' });
    expect(await within(flyout).findByRole('link', { name: 'Sprint overview' })).toHaveAttribute('href', '/dashboards/1');
    expect(within(flyout).getByText('Default')).toBeInTheDocument();
    expect(within(flyout).getByRole('link', { name: 'Ops view' })).toBeInTheDocument();
    expect(within(flyout).getByText('Ravi Menon')).toBeInTheDocument();
    expect(within(flyout).getByRole('link', { name: 'View all dashboards' })).toHaveAttribute('href', '/dashboards');
    expect(within(flyout).getByRole('button', { name: 'Create dashboard' })).toBeInTheDocument();
    // The rows are styled as menu items: a bare link would render blue and underlined with no hover state.
    for (const el of [within(flyout).getByRole('link', { name: 'Sprint overview' }).parentElement, within(flyout).getByRole('link', { name: 'Ops view' }).parentElement]) expect(el?.className).toMatch(/flyRow/);
    expect(within(flyout).getByRole('link', { name: 'Sprint overview' }).className).toMatch(/flyLink/);
    expect(within(flyout).getByRole('button', { name: 'Create dashboard' }).className).toMatch(/flyAction/);
    expect(within(flyout).getByText('Your dashboards').className).toMatch(/flyHeading/);
    expect(within(flyout).getByRole('link', { name: 'View all dashboards' }).className).toMatch(/flyRow/);
    expect(within(flyout).getByRole('link', { name: 'View all dashboards' }).parentElement?.className).toMatch(/flyFooter/);
  });

  it('with a default dashboard, For you opens it as the first tab with no edit controls', async () => {
    mock({ 'GET /api/v1/me/default-dashboard': () => ({ status: 200, body: { dashboard: dashboard({ isDefault: true }) } }), ...{
      'GET /api/v1/dashboards/1/gadgets/11/data': () => ({ status: 200, body: data(11, 'assigned_to_me', 'ok', { assigned: { items: [] } }) }),
      'GET /api/v1/dashboards/1/gadgets/12/data': () => ({ status: 200, body: data(12, 'pie_chart', 'unavailable') }),
      'GET /api/v1/dashboards/1/gadgets/13/data': () => ({ status: 200, body: data(13, 'filter_results', 'unavailable') }),
    } });
    renderApp('/for-you');
    expect(await screen.findByRole('link', { name: 'Dashboard' })).toHaveAttribute('href', '/for-you/dashboard');
    expect(await screen.findByRole('link', { name: 'Open dashboard' })).toHaveAttribute('href', '/dashboards/1');
    expect(screen.queryByRole('button', { name: 'Edit layout' })).not.toBeInTheDocument();
    expect(await screen.findByRole('region', { name: 'Assigned to me' })).toBeInTheDocument();
    expect(await screen.findAllByRole('button', { name: /More actions for/ })).toHaveLength(3);
  });

  it('without a default dashboard, For you is as before: no Dashboard tab', async () => {
    mock({ 'GET /api/v1/me/default-dashboard': () => ({ status: 200, body: { dashboard: null } }) });
    renderApp('/for-you');
    await screen.findByRole('heading', { name: 'For you' });
    await waitFor(() => expect(screen.getByRole('link', { name: 'Assigned to me' })).toBeInTheDocument());
    expect(screen.queryByRole('link', { name: 'Dashboard' })).not.toBeInTheDocument();
  });
});
