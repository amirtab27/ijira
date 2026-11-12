import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axeViolations } from '../../test/axe';
import { fakeApi, userFixture } from '../../test/fakeApi';
import { renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());
beforeEach(() => localStorage.clear());
const me = { ...userFixture, passwordChangeRequired: null };
const lead = { id: 7, username: 'asha.rao', displayName: 'Asha Rao', avatarUrl: null, initials: 'AR', active: true };
const task = { id: 2, name: 'Task', icon: 'check', color: 'task', level: 0 };
const st = (id: number, name: string, category: string, isFinal = false) => ({ id, name, category, isFinal });
const display = { swimlaneBase: 'none', swimlaneNames: [], colorBy: 'none', colorRules: [], quickFilters: [], cardFields: [], estimationStatistic: 'original_estimate', timeTracking: false };
const card = (n: number, over: object = {}) => ({
  id: n, key: `PTB-${n}`, summary: `Card ${n}`, workType: task, status: st(1, 'To Do', 'todo'), priority: { id: 1, name: 'Medium', icon: 'equal' }, assignee: n === 1 ? lead : null,
  labels: [], epic: null, parentKey: null, parentSummary: null, dueDate: null, flagged: false, storyPoints: null, originalEstimateMinutes: null, rank: `0|${n}`, reporter: null, components: [], fixVersions: [], swimlane: null, colorRule: null, quickFilters: [], ...over,
});
const column = (id: number, name: string, cards: object[], over: object = {}) => ({
  id, name, statuses: [st(id, name, id === 1 ? 'todo' : id === 2 ? 'in_progress' : 'done', id === 3)], minItems: null, maxItems: null, isLast: id === 3, count: cards.length, truncated: false, cards, ...over,
});
const boardDto = (over: object = {}) => ({ id: 4, name: 'Portal board', type: 'kanban', spaceKey: 'PTB', filterQuery: '', columnMode: 'simplified', kanbanBacklog: false, doneHideDays: 14, columns: [], hiddenStatuses: [], canAdminister: true, canConfigure: true, updatedAt: '2026-10-01T00:00:00.000Z', ...over });
const data = (over: object = {}) => ({
  boardId: 4, name: 'Portal board', type: 'kanban', hiddenStatusItemCount: 0, canEdit: true, canAdminister: true, canManageSprints: true, sprint: null, activeSprints: [], display, generatedAt: '2026-11-01T00:00:00.000Z',
  columns: [column(1, 'To Do', [card(1), card(2)]), column(2, 'In Progress', [card(3, { status: st(2, 'In Progress', 'in_progress'), flagged: true, dueDate: '2020-01-01' })], { maxItems: 0 }), column(3, 'Done', [])], ...over,
});
type Routes = Record<string, (r: Request, b: unknown) => { status: number; body?: unknown }>;
const mock = (extra: Routes = {}) =>
  fakeApi({
    'GET /api/v1/settings/public': () => ({ status: 200, body: { productName: 'iJIRA' } }),
    'GET /api/v1/me': () => ({ status: 200, body: me }),
    'GET /api/v1/spaces': () => ({ status: 200, body: { nextCursor: null, items: [{ id: 1, key: 'PTB', name: 'Portal', icon: 'rocket', lead, canAdminister: true, myPermissions: [], boards: [{ id: 4, name: 'Portal board', type: 'kanban' }], archivedAt: null, deletedAt: null, purgeAt: null }] } }),
    'GET /api/v1/spaces/PTB': () => ({ status: 200, body: { id: 1, key: 'PTB', name: 'Portal', icon: 'rocket', lead, canAdminister: true, boards: [{ id: 4, name: 'Portal board', type: 'kanban' }], description: null } }),
    'GET /api/v1/boards/4': () => ({ status: 200, body: boardDto() }),
    'GET /api/v1/boards/4/data': () => ({ status: 200, body: data() }),
    ...extra,
  });

describe('Kanban board', () => {
  it('shows columns with counts, a WIP breach, flagged and overdue cards, and the last-column tick', async () => {
    mock();
    renderApp('/spaces/PTB/boards/4');
    expect(await screen.findByRole('heading', { name: 'Portal board' })).toBeInTheDocument();
    const todo = await screen.findByRole('region', { name: 'To Do column' });
    expect(within(todo).getByText('To Do 2')).toBeInTheDocument();
    const progress = screen.getByRole('region', { name: 'In Progress column' });
    expect(within(progress).getByRole('img', { name: 'Over the limit of 0' })).toBeInTheDocument();
    expect(within(progress).getByRole('img', { name: 'Flagged' })).toBeInTheDocument();
    expect(within(progress).getByLabelText(/Overdue, due/)).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Done column' })).getByText('No work items.')).toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);
  });

  it('the space link and sidebar lead to the first board', async () => {
    mock();
    renderApp('/spaces/PTB');
    expect(await screen.findByRole('heading', { name: 'Portal board' })).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'Portal board' })).toHaveAttribute('href', '/spaces/PTB/boards/4');
  });

  it('search filters the cards in the browser and keeps the URL in step', async () => {
    const user = userEvent.setup();
    mock();
    renderApp('/spaces/PTB/boards/4');
    await user.type(await screen.findByRole('searchbox', { name: 'Search board' }), 'Card 2');
    await waitFor(() => expect(screen.queryByText('Card 1')).not.toBeInTheDocument());
    expect(screen.getByText('Card 2')).toBeInTheDocument();
    expect(screen.getByText('To Do 1 of 2')).toBeInTheDocument();
  });

  it('Move to via the card menu runs the allowed transition', async () => {
    const user = userEvent.setup();
    const { calls } = mock({
      'GET /api/v1/work-items/PTB-2/transitions': () => ({ status: 200, body: { items: [{ transitionId: 8, name: 'Start', fromAny: true, toStatusId: 2, toStatusName: 'In Progress', toCategory: 'in_progress', toFinal: false, resolutionFixed: false, requiresComment: false, missingFields: [] }] } }),
      'POST /api/v1/work-items/PTB-2/transitions': () => ({ status: 200, body: {} }),
    });
    renderApp('/spaces/PTB/boards/4');
    await user.click(await screen.findByRole('button', { name: 'Actions for PTB-2' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Move to' }));
    const sub = await screen.findByRole('menuitem', { name: 'In Progress' });
    sub.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(calls.find((c) => c.path === '/api/v1/work-items/PTB-2/transitions' && c.method === 'POST')?.body).toMatchObject({ transitionId: 8 }));
  });

  it('refuses a move with no allowed transition and puts nothing on the server', async () => {
    const user = userEvent.setup();
    const { calls } = mock({ 'GET /api/v1/work-items/PTB-2/transitions': () => ({ status: 200, body: { items: [] } }) });
    renderApp('/spaces/PTB/boards/4');
    await user.click(await screen.findByRole('button', { name: 'Actions for PTB-2' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Move to' }));
    const sub = await screen.findByRole('menuitem', { name: 'Done' });
    sub.focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByText("This move isn't allowed.")).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('a viewer cannot drag or create, and only gets Copy link', async () => {
    const user = userEvent.setup();
    mock({ 'GET /api/v1/boards/4/data': () => ({ status: 200, body: data({ canEdit: false }) }) });
    renderApp('/spaces/PTB/boards/4');
    await user.click(await screen.findByRole('button', { name: 'Actions for PTB-1' }));
    expect(await screen.findByRole('menuitem', { name: 'Copy link' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Move to' })).not.toBeInTheDocument();
  });

  it('clicking a card opens the item in the side panel', async () => {
    const user = userEvent.setup();
    mock({ 'GET /api/v1/work-items/PTB-1': () => ({ status: 404, body: { code: 'NOT_FOUND', message: 'x', fieldErrors: [] } }) });
    renderApp('/spaces/PTB/boards/4');
    await user.click(await screen.findByRole('button', { name: /Card 1/ }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('an unknown board is not found; a board of another space too', async () => {
    mock({ 'GET /api/v1/boards/4': () => ({ status: 200, body: boardDto({ spaceKey: 'OPS' }) }) });
    renderApp('/spaces/PTB/boards/4');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});

describe('Kanban backlog', () => {
  it('rows show the card layout, custom values as Name: value', async () => {
    mock({
      'GET /api/v1/boards/4': () => ({ status: 200, body: boardDto({ kanbanBacklog: true }) }),
      'GET /api/v1/boards/4/backlog': () => ({ status: 200, body: { boardColumnId: null, boardColumnName: null, boardItems: [], boardItemCount: 0, moveToStatusId: null, backlogColumnName: 'Backlog', items: [{ ...card(1), custom: { 12: 'High' } }], backlogCount: 1, nextCursor: null, canEdit: false, display: { ...display, cardFields: ['cf:12'], cardFieldInfo: [{ id: 12, name: 'Severity', type: 'select' }] } } }),
    });
    renderApp('/spaces/PTB/boards/4/backlog');
    expect(await screen.findByText('Severity: High')).toBeInTheDocument();
  });

  it('shows the Backlog tab when the setting is on, with ranked rows and the board section collapsed', async () => {
    const user = userEvent.setup();
    mock({
      'GET /api/v1/boards/4': () => ({ status: 200, body: boardDto({ kanbanBacklog: true }) }),
      'GET /api/v1/boards/4/backlog': () => ({ status: 200, body: { boardColumnId: 2, boardColumnName: 'In Progress', boardItems: [card(5)], boardItemCount: 1, moveToStatusId: 2, backlogColumnName: 'Backlog', items: [card(1), card(2)], backlogCount: 2, nextCursor: null, canEdit: true } }),
    });
    renderApp('/spaces/PTB/boards/4/backlog');
    expect(await screen.findByRole('link', { name: 'Backlog' })).toHaveAttribute('href', '/spaces/PTB/boards/4/backlog');
    expect(await screen.findByText('Card 1')).toBeInTheDocument();
    expect(screen.queryByText('Card 5')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Kanban board/ }));
    expect(screen.getByText('Card 5')).toBeInTheDocument();
  });

  it('redirects the backlog URL to the board when the setting is off', async () => {
    mock();
    renderApp('/spaces/PTB/boards/4/backlog');
    expect(await screen.findByRole('region', { name: 'To Do column' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Backlog' })).not.toBeInTheDocument();
  });
});

describe('board admin', () => {
  const openMenu = async (user: ReturnType<typeof userEvent.setup>, item: string) => {
    await user.click(await screen.findByRole('button', { name: 'More actions' }));
    await user.click(await screen.findByRole('menuitem', { name: item }));
  };
  it('creates a Scrum board, naming it by type, and goes to it', async () => {
    const user = userEvent.setup();
    const { calls } = mock({
      'POST /api/v1/spaces/PTB/boards': () => ({ status: 201, body: boardDto({ id: 9, name: 'Scrum board', type: 'scrum' }) }),
      'GET /api/v1/boards/9': () => ({ status: 200, body: boardDto({ id: 9, name: 'Scrum board', type: 'scrum' }) }),
    });
    renderApp('/spaces/PTB/boards/4');
    await openMenu(user, 'Create board');
    const dialog = await screen.findByRole('dialog', { name: 'Create board' });
    await user.click(within(dialog).getByRole('radio', { name: 'Scrum' }));
    expect(within(dialog).getByLabelText(/^Name/)).toHaveValue('Scrum board');
    await user.click(within(dialog).getByRole('button', { name: 'Create board' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.path.endsWith('/boards'))?.body).toMatchObject({ type: 'scrum', name: 'Scrum board', filterQuery: null }));
    expect(await screen.findByRole('heading', { name: 'Scrum board' })).toBeInTheDocument();
  });

  it('shows the filter error with its position under the field', async () => {
    const user = userEvent.setup();
    mock({ 'POST /api/v1/spaces/PTB/boards': () => ({ status: 400, body: { code: 'INVALID_FILTER', message: 'bad', fieldErrors: [{ field: 'filterQuery', message: 'Line 1, column 18: expected a value.' }] } }) });
    renderApp('/spaces/PTB/boards/4');
    await openMenu(user, 'Create board');
    const dialog = await screen.findByRole('dialog', { name: 'Create board' });
    await user.click(within(dialog).getByRole('radio', { name: 'Only work items matching a filter' }));
    await user.type(within(dialog).getByLabelText(/^Filter/), 'type =');
    await user.click(within(dialog).getByRole('button', { name: 'Create board' }));
    expect(await within(dialog).findByText('Line 1, column 18: expected a value.')).toBeInTheDocument();
  });

  it("the space's last board cannot be deleted, and the reason is shown", async () => {
    const user = userEvent.setup();
    mock();
    renderApp('/spaces/PTB/boards/4');
    await openMenu(user, 'Delete board');
    expect(await screen.findByRole('dialog', { name: "Can't delete Portal board" })).toBeInTheDocument();
    expect(screen.getByText('A space needs at least one board.')).toBeInTheDocument();
  });

  it('board settings is a page: validates the sub-filter days, and saves the backlog toggle', async () => {
    const user = userEvent.setup();
    const { calls } = mock({
      'GET /api/v1/boards/4/settings': () => ({ status: 200, body: { boardId: 4, admins: [], swimlanes: { base: 'none', queries: [] }, quickFilters: [], cardColors: { by: 'none', rules: [] }, cardLayout: { backlog: [], activeSprints: [], board: [] }, estimation: { statistic: 'original_estimate', customFieldId: null, timeTracking: false }, workingDays: { days: [1, 2, 3, 4, 5], nonWorkingDates: [] } } }),
      'PATCH /api/v1/boards/4': () => ({ status: 200, body: boardDto() }),
      'PUT /api/v1/boards/4/settings/admins': () => ({ status: 200, body: {} }),
    });
    renderApp('/spaces/PTB/boards/4');
    await openMenu(user, 'Board settings');
    expect(await screen.findByRole('heading', { name: 'General' })).toBeInTheDocument();
    const days = await screen.findByLabelText(/Hide completed work items after/);
    await user.clear(days);
    await user.type(days, '999');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Enter a number from 1 to 365.')).toBeInTheDocument();
    await user.clear(days);
    await user.type(days, '30');
    await user.click(screen.getByRole('switch', { name: /Show the first column/ }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({ kanbanBacklog: true, doneHideDays: 30 }));
    expect(await screen.findByText('Saved')).toBeInTheDocument();
  });

  it('release says what will happen and sends a new version', async () => {
    const user = userEvent.setup();
    const { calls } = mock({
      'GET /api/v1/boards/4/release-preview': () => ({ status: 200, body: { columnName: 'Done', count: 2, items: [{ key: 'PTB-1', summary: 'One', workType: task }] } }),
      'GET /api/v1/spaces/PTB/versions': () => ({ status: 200, body: { items: [] } }),
      'POST /api/v1/boards/4/release': () => ({ status: 200, body: { versionId: 1, versionName: 'v1', released: 2 } }),
    });
    renderApp('/spaces/PTB/boards/4');
    await openMenu(user, 'Release');
    const dialog = await screen.findByRole('dialog', { name: 'Release' });
    expect(await within(dialog).findByText('2 work items in Done will be released and leave the board.')).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText(/^Name/));
    await user.type(within(dialog).getByLabelText(/^Name/), 'v1');
    await user.click(within(dialog).getByRole('button', { name: 'Release' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.path.endsWith('/release'))?.body).toMatchObject({ name: 'v1' }));
    expect(await screen.findByText('v1 released: 2 work items.')).toBeInTheDocument();
  });

  it('configure columns: moving a status to Hidden saves the whole layout in simplified mode', async () => {
    const user = userEvent.setup();
    const st = (id: number, name: string, category: string, isFinal = false) => ({ id, name, category, isFinal, itemCount: 1 });
    const full = boardDto({ columns: [{ id: 1, name: 'To Do', position: 0, statuses: [st(1, 'To Do', 'todo')], minItems: null, maxItems: null, isLast: false }, { id: 3, name: 'Done', position: 1, statuses: [st(3, 'Done', 'done', true)], minItems: null, maxItems: null, isLast: true }], hiddenStatuses: [st(2, 'In Progress', 'in_progress')] });
    const { calls } = mock({ 'GET /api/v1/boards/4': () => ({ status: 200, body: full }), 'PUT /api/v1/boards/4/columns': () => ({ status: 200, body: full }) });
    renderApp('/spaces/PTB/boards/4?dialog=columns');
    const dialog = await screen.findByRole('dialog', { name: 'Configure columns' });
    expect(await within(dialog).findByRole('region', { name: 'Hidden statuses' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Move To Do to' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Hidden' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body).toMatchObject({ columns: [{ id: 1, statusIds: [] }, { id: 3, statusIds: [3] }] }));
  });

  it('a column with several statuses shows the status lozenge on its cards', async () => {
    mock({ 'GET /api/v1/boards/4/data': () => ({ status: 200, body: data({ columns: [{ ...column(1, 'To Do', [card(1)]), statuses: [st(1, 'To Do', 'todo'), st(5, 'Review', 'in_progress')] }] }) }) });
    renderApp('/spaces/PTB/boards/4');
    const col = await screen.findByRole('region', { name: 'To Do column' });
    expect(within(col).getByText('To Do', { selector: 'span' })).toBeInTheDocument();
  });
});

describe('sidebar state (DEF-003)', () => {
  it('is saved to the server preferences and applied from them', async () => {
    const user = userEvent.setup();
    const { calls } = mock({
      'GET /api/v1/me/preferences/sidebar': () => ({ status: 200, body: { key: 'sidebar', value: { collapsed: true } } }),
      'PUT /api/v1/me/preferences/sidebar': (_r, b) => ({ status: 200, body: { key: 'sidebar', value: (b as { value: object }).value } }),
    });
    renderApp('/for-you');
    await screen.findByRole('button', { name: 'Expand sidebar' });
    await user.click(screen.getByRole('button', { name: 'Expand sidebar' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT' && c.path.endsWith('/sidebar'))?.body).toMatchObject({ value: { collapsed: false } }));
  });
});

describe('editing columns on the board (WF-08)', () => {
  const cols = [
    { id: 1, name: 'To Do', position: 0, statuses: [{ id: 1, name: 'To Do', category: 'todo', isFinal: false, itemCount: 2 }], minItems: null, maxItems: null, isLast: false },
    { id: 3, name: 'Done', position: 1, statuses: [{ id: 3, name: 'Done', category: 'done', isFinal: true, itemCount: 0 }], minItems: null, maxItems: null, isLast: true },
  ];
  const setup = (over: object = {}) => mock({
    'GET /api/v1/boards/4': () => ({ status: 200, body: boardDto({ columns: cols, ...over }) }),
    'PUT /api/v1/boards/4/columns': () => ({ status: 200, body: boardDto({ columns: cols, warnings: [] }) }),
    'POST /api/v1/boards/4/columns/preview': () => ({ status: 200, body: { warnings: [{ code: 'items_leave_board', message: '2 work items leave the board.', columnName: 'To Do', statusName: 'To Do', count: 2 }] } }),
  });

  it('administrators see Add column and a menu on each header without opening other menus', async () => {
    setup();
    renderApp('/spaces/PTB/boards/4');
    expect(await screen.findByRole('button', { name: 'Add column' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Column actions for To Do' })).toBeInTheDocument();
  });

  it('others, and Advanced mode, get plain headers', async () => {
    setup({ canConfigure: false });
    const first = renderApp('/spaces/PTB/boards/4');
    await screen.findByRole('region', { name: 'To Do column' });
    expect(screen.queryByRole('button', { name: 'Add column' })).not.toBeInTheDocument();
    first.unmount();
    setup({ columnMode: 'advanced' });
    renderApp('/spaces/PTB/boards/4');
    await screen.findByRole('region', { name: 'To Do column' });
    expect(screen.queryByRole('button', { name: 'Add column' })).not.toBeInTheDocument();
  });

  it('renames, moves and deletes in place, saving the whole layout each time', async () => {
    const user = userEvent.setup();
    const { calls } = setup();
    renderApp('/spaces/PTB/boards/4');
    const puts = () => calls.filter((c) => c.method === 'PUT').map((c) => c.body as { columns: Array<{ id: number; name: string }> });
    await user.click(await screen.findByRole('button', { name: 'Column actions for To Do' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Rename' }));
    const rename = await screen.findByRole('dialog', { name: 'Rename column' });
    await user.clear(within(rename).getByLabelText(/Column name/));
    await user.type(within(rename).getByLabelText(/Column name/), 'Ready');
    await user.click(within(rename).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(puts().at(-1)?.columns[0]).toMatchObject({ id: 1, name: 'Ready' }));
    await user.click(screen.getByRole('button', { name: 'Column actions for To Do' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Move right' }));
    await waitFor(() => expect(puts().at(-1)?.columns.map((c) => c.id)).toEqual([3, 1]));
    await user.click(screen.getByRole('button', { name: 'Column actions for To Do' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete To Do?' });
    expect(await within(confirm).findByText('2 work items leave the board.')).toBeInTheDocument();
    await user.click(within(confirm).getByRole('button', { name: 'Delete column' }));
    await waitFor(() => expect(puts().at(-1)?.columns.map((c) => c.id)).toEqual([3]));
  });

  it('Add column asks for a name and a category defaulting to In Progress', async () => {
    const user = userEvent.setup();
    setup();
    renderApp('/spaces/PTB/boards/4');
    await user.click(await screen.findByRole('button', { name: 'Add column' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add column' });
    expect(within(dialog).getByRole('combobox', { name: /Status category/ })).toHaveAttribute('placeholder', 'In Progress');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(await within(dialog).findByText('Enter a name')).toBeInTheDocument();
  });

  it('Add column sends createStatus with the chosen category, in one save', async () => {
    const user = userEvent.setup();
    const { calls } = setup();
    renderApp('/spaces/PTB/boards/4');
    await user.click(await screen.findByRole('button', { name: 'Add column' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add column' });
    await user.type(within(dialog).getByLabelText(/Column name/), 'Review');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body).toMatchObject({ columns: [{ id: 1 }, { id: 3 }, { name: 'Review', createStatus: { category: 'in_progress' } }] }));
  });
});
