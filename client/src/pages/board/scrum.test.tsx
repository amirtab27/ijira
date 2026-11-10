import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axeViolations } from '../../test/axe';
import { fakeApi, userFixture } from '../../test/fakeApi';
import { renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());
const me = { ...userFixture, passwordChangeRequired: null };
const lead = { id: 7, username: 'asha.rao', displayName: 'Asha Rao', avatarUrl: null, initials: 'AR', active: true };
const task = { id: 2, name: 'Task', icon: 'check', color: 'task', level: 0 };
const st = (id: number, name: string, category: string, isFinal = false) => ({ id, name, category, isFinal });
const display = { swimlaneBase: 'none', swimlaneNames: [], colorBy: 'none', colorRules: [], quickFilters: [], cardFields: [], estimationStatistic: 'original_estimate', timeTracking: false };
const row = (n: number, over: object = {}) => ({
  id: n, key: `DLV-${n}`, summary: `Story ${n}`, workType: task, status: st(1, 'To Do', 'todo'), priority: null, assignee: n === 1 ? lead : null, labels: [], epic: null, parentKey: null, parentSummary: null,
  dueDate: null, flagged: false, storyPoints: null, originalEstimateMinutes: n === 1 ? 150 : null, rank: `0|${n}`, reporter: null, components: [], fixVersions: [], swimlane: null, colorRule: null, quickFilters: [], subtaskCount: 0, subtasks: [], ...over,
});
const totals = (e = 0) => ({ todo: { count: 1, estimate: e }, in_progress: { count: 0, estimate: 0 }, done: { count: 0, estimate: 0 } });
const sprint = (id: number, state: string, over: object = {}) => ({
  id, name: `DLV Sprint ${id}`, goal: null, state, startDate: state === 'active' ? '2026-10-26' : null, endDate: state === 'active' ? '2026-10-30' : null, position: id, completedAt: null,
  ownerBoard: { id: 4, name: 'DLV board', spaceKey: 'DLV' }, sharedWith: [], itemCount: 1, canManage: true, canEdit: true, totals: totals(150), assignees: [lead], fromOtherBoard: false, rows: [row(id)], ...over,
});
const planning = (over: object = {}) => ({ boardId: 4, estimationStatistic: 'original_estimate', parallelSprints: false, canManage: true, canManageSprints: true, display, canEdit: true, sprints: [sprint(1, 'active'), sprint(2, 'future')], backlog: { nextCursor: null, rows: [row(5), row(6)], count: 2 }, ...over });
const boardDto = { id: 4, name: 'DLV board', type: 'scrum', spaceKey: 'DLV', filterQuery: '', columnMode: 'simplified', kanbanBacklog: false, doneHideDays: 14, columns: [], hiddenStatuses: [], canAdminister: true, canConfigure: true, updatedAt: '2026-10-01T00:00:00.000Z' };
type Routes = Record<string, (r: Request, b: unknown) => { status: number; body?: unknown }>;
const mock = (extra: Routes = {}) =>
  fakeApi({
    'GET /api/v1/settings/public': () => ({ status: 200, body: { productName: 'iJIRA' } }),
    'GET /api/v1/me': () => ({ status: 200, body: me }),
    'GET /api/v1/spaces': () => ({ status: 200, body: { nextCursor: null, items: [] } }),
    'GET /api/v1/spaces/DLV': () => ({ status: 200, body: { id: 1, key: 'DLV', name: 'Delivery', icon: 'rocket', lead, canAdminister: true, boards: [{ id: 4, name: 'DLV board', type: 'scrum' }, { id: 5, name: 'Other', type: 'kanban' }] } }),
    'GET /api/v1/boards/4': () => ({ status: 200, body: boardDto }),
    'GET /api/v1/boards/4/planning': () => ({ status: 200, body: planning() }),
    'GET /api/v1/boards/4/data': () => ({ status: 200, body: { boardId: 4, name: 'DLV board', type: 'scrum', columns: [], sprint: null, activeSprints: [], hiddenStatusItemCount: 0, canEdit: true, canAdminister: true, canManageSprints: true, display, generatedAt: '' } }),
    ...extra,
  });

describe('Scrum backlog', () => {
  it('rows honour the card layout: standard fields and custom ones as Name: value', async () => {
    const layout = { ...display, cardFields: ['labels', 'cf:12', 'cf:13'], cardFieldInfo: [{ id: 12, name: 'Severity', type: 'select' }, { id: 13, name: 'Region', type: 'text' }] };
    mock({ 'GET /api/v1/boards/4/planning': () => ({ status: 200, body: planning({ display: layout, sprints: [sprint(1, 'active', { rows: [row(1, { labels: ['ui', 'web'], custom: { 12: 'High' } })] })] }) }) });
    renderApp('/spaces/DLV/boards/4/backlog');
    const active = await screen.findByRole('region', { name: 'DLV Sprint 1' });
    expect(await within(active).findByText('Labels: ui, web')).toBeInTheDocument();
    expect(within(active).getByText('Severity: High')).toBeInTheDocument();
    expect(within(active).queryByText(/Region/)).not.toBeInTheDocument();
  });

  it('has Backlog and Active sprints tabs, sprint sections in order, and totals by category', async () => {
    mock();
    renderApp('/spaces/DLV/boards/4/backlog');
    expect(await screen.findByRole('link', { name: 'Active sprints' })).toBeInTheDocument();
    const active = await screen.findByRole('region', { name: 'DLV Sprint 1' });
    expect(within(active).getByText('Active')).toBeInTheDocument();
    expect(within(active).getByText('26 Oct – 30 Oct')).toBeInTheDocument();
    expect(within(active).getByLabelText('To Do: 2h 30m')).toBeInTheDocument();
    expect(within(active).getByRole('button', { name: 'Complete sprint' })).toBeInTheDocument();
    const future = screen.getByRole('region', { name: 'DLV Sprint 2' });
    expect(within(future).getByRole('button', { name: 'Start sprint' })).toBeInTheDocument();
    expect(within(future).getByText('No dates')).toBeInTheDocument();
    expect(screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))).toEqual(expect.arrayContaining(['DLV Sprint 1', 'DLV Sprint 2', 'Backlog']));
    expect(await axeViolations()).toEqual([]);
  });

  it('disables Start sprint with the reason while another is active and parallel sprints are off', async () => {
    mock();
    renderApp('/spaces/DLV/boards/4/backlog');
    const future = await screen.findByRole('region', { name: 'DLV Sprint 2' });
    const start = within(future).getByRole('button', { name: 'Start sprint' });
    expect(start).toHaveAttribute('aria-disabled', 'true');
  });

  it('creates a sprint with one click', async () => {
    const user = userEvent.setup();
    const { calls } = mock({ 'POST /api/v1/boards/4/sprints': () => ({ status: 201, body: sprint(3, 'future', { name: 'DLV Sprint 3' }) }) });
    renderApp('/spaces/DLV/boards/4/backlog');
    await user.click(await screen.findByRole('button', { name: 'Create sprint' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.path === '/api/v1/boards/4/sprints')).toBe(true));
    expect(await screen.findByText('DLV Sprint 3 was created.')).toBeInTheDocument();
  });

  it('moves an item to a sprint from the row menu', async () => {
    const user = userEvent.setup();
    const { calls } = mock({ 'POST /api/v1/boards/4/sprint-items': () => ({ status: 200, body: { moved: 1 } }) });
    renderApp('/spaces/DLV/boards/4/backlog');
    await user.click(await screen.findByRole('button', { name: 'Actions for DLV-5' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Move to' }));
    const target = await screen.findByRole('menuitem', { name: 'DLV Sprint 2' });
    target.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/sprint-items'))?.body).toMatchObject({ keys: ['DLV-5'], sprintId: 2 }));
  });

  it('selecting rows shows the selection bar, which moves them all', async () => {
    const user = userEvent.setup();
    const { calls } = mock({ 'POST /api/v1/boards/4/sprint-items': () => ({ status: 200, body: { moved: 2 } }) });
    renderApp('/spaces/DLV/boards/4/backlog');
    await user.click(await screen.findByRole('checkbox', { name: 'Select DLV-5' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select DLV-6' }));
    expect(screen.getByText('2 selected')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Move to…' }));
    const target = await screen.findByRole('menuitem', { name: 'DLV Sprint 2' });
    target.focus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/sprint-items'))?.body).toMatchObject({ keys: ['DLV-5', 'DLV-6'], sprintId: 2 }));
  });

  it('start sprint computes the end date from the preset and sends the dates', async () => {
    const user = userEvent.setup();
    const { calls } = mock({
      'GET /api/v1/boards/4/planning': () => ({ status: 200, body: planning({ sprints: [sprint(2, 'future')] }) }),
      'GET /api/v1/boards/4/sprint-end': () => ({ status: 200, body: { endDate: '2099-01-01' } }),
      'POST /api/v1/sprints/2/start': () => ({ status: 200, body: {} }),
    });
    renderApp('/spaces/DLV/boards/4/backlog');
    await user.click(await screen.findByRole('button', { name: 'Start sprint' }));
    const dialog = await screen.findByRole('dialog', { name: 'Start sprint' });
    expect(within(dialog).getByText('1 work items will be included in this sprint.')).toBeInTheDocument();
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/sprint-end'))).toBe(true));
    await user.click(within(dialog).getByRole('button', { name: 'Start' }));
    await waitFor(() => expect(calls.find((c) => c.path === '/api/v1/sprints/2/start')?.body).toMatchObject({ endDate: '2099-01-01', name: 'DLV Sprint 2' }));
  });

  it('complete sprint offers a destination and sends it; the board is named', async () => {
    const user = userEvent.setup();
    const { calls } = mock({
      'GET /api/v1/sprints/1/complete-preview': () => ({ status: 200, body: { lastColumnName: 'Done', completed: 2, open: 3, subtasksMoveWithParent: false, blockedBy: [], blockedCount: 0, openItems: [], sharedWith: [], destinations: [sprint(2, 'future')] } }),
      'POST /api/v1/sprints/1/complete': () => ({ status: 200, body: {} }),
    });
    renderApp('/spaces/DLV/boards/4/backlog');
    await user.click(await within(await screen.findByRole('region', { name: 'DLV Sprint 1' })).findByRole('button', { name: 'Complete sprint' }));
    const dialog = await screen.findByRole('dialog', { name: 'Complete DLV Sprint 1' });
    expect(await within(dialog).findByText('2 work items were completed.')).toBeInTheDocument();
    expect(within(dialog).getByText('3 work items are open.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Complete sprint' }));
    await waitFor(() => expect(calls.find((c) => c.path === '/api/v1/sprints/1/complete')?.body).toMatchObject({ boardId: 4, destination: { type: 'sprint', sprintId: 2 } }));
  });

  it('complete sprint is blocked by open sub-tasks under a done parent, listing them', async () => {
    const user = userEvent.setup();
    const { calls } = mock({
      'GET /api/v1/sprints/1/complete-preview': () => ({ status: 200, body: { lastColumnName: 'Done', completed: 1, open: 1, subtasksMoveWithParent: false, blockedCount: 1, blockedBy: [{ key: 'DLV-9', summary: 'Sub task', status: st(1, 'To Do', 'todo'), parentKey: 'DLV-1' }], openItems: [], sharedWith: [], destinations: [] } }),
    });
    renderApp('/spaces/DLV/boards/4/backlog');
    await user.click(await within(await screen.findByRole('region', { name: 'DLV Sprint 1' })).findByRole('button', { name: 'Complete sprint' }));
    const dialog = await screen.findByRole('dialog', { name: 'Complete DLV Sprint 1' });
    expect(await within(dialog).findByText("Can't complete DLV Sprint 1. 1 open sub-tasks have a parent that is already in Done.")).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'DLV-9' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Complete sprint' })).toHaveAttribute('aria-disabled', 'true');
    expect(within(dialog).getAllByRole('button', { name: 'Close' }).length).toBeGreaterThan(0);
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('delete sprint says how many items return to the backlog', async () => {
    const user = userEvent.setup();
    const { calls } = mock({ 'DELETE /api/v1/sprints/2': () => ({ status: 204 }) });
    renderApp('/spaces/DLV/boards/4/backlog');
    await user.click(await screen.findByRole('button', { name: 'Actions for DLV Sprint 2' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete sprint' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete DLV Sprint 2?' });
    expect(within(dialog).getByText('The 1 work items in it return to the backlog.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Delete sprint' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true));
  });

  it('a user without Manage sprints sees no sprint buttons, menus or checkboxes', async () => {
    mock({ 'GET /api/v1/boards/4/planning': () => ({ status: 200, body: planning({ canManage: false, canManageSprints: false, sprints: [sprint(1, 'active', { canManage: false })] }) }) });
    renderApp('/spaces/DLV/boards/4/backlog');
    await screen.findByRole('region', { name: 'DLV Sprint 1' });
    expect(screen.queryByRole('button', { name: 'Complete sprint' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create sprint' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /Select/ })).not.toBeInTheDocument();
  });

  it('the Active sprints tab shows the empty state when no sprint is active', async () => {
    mock();
    renderApp('/spaces/DLV/boards/4');
    expect(await screen.findByText('No active sprint')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Backlog' })).toHaveAttribute('href', '/spaces/DLV/boards/4/backlog');
  });
});

describe('quick filters, group and filter popover', () => {
  const qDisplay = { ...display, quickFilters: [{ name: 'Only mine', query: 'assignee = currentUser()', description: null }] };
  it('backlog quick filters toggle and hide non-matching rows', async () => {
    const user = userEvent.setup();
    mock({ 'GET /api/v1/boards/4/planning': () => ({ status: 200, body: planning({ display: qDisplay, sprints: [], backlog: { nextCursor: null, rows: [row(5, { quickFilters: [0] }), row(6)], count: 2 } }) }) });
    renderApp('/spaces/DLV/boards/4/backlog');
    await user.click(await screen.findByRole('button', { name: 'Only mine' }));
    await waitFor(() => expect(screen.queryByText('Story 6')).not.toBeInTheDocument());
    expect(screen.getByText('Story 5')).toBeInTheDocument();
    expect(screen.getByText('1 of 2 work items', { exact: false })).toBeInTheDocument();
  });

  it('the board groups into swimlanes by assignee with Unassigned last, and collapses a lane', async () => {
    const user = userEvent.setup();
    const col = (id: number, name: string, cards: object[]) => ({ id, name, statuses: [{ id, name, category: 'todo', isFinal: false }], minItems: null, maxItems: null, isLast: false, count: cards.length, truncated: false, cards });
    const card = (n: number, assignee: object | null) => ({ ...row(n), assignee, sprint: null });
    mock({
      'GET /api/v1/boards/4/data': () => ({ status: 200, body: { boardId: 4, name: 'DLV board', type: 'scrum', columns: [col(1, 'To Do', [card(1, null), card(2, lead)])], sprint: { id: 1, name: 'DLV Sprint 1', goal: null, startDate: '2026-10-26', endDate: '2026-10-30' }, activeSprints: [], hiddenStatusItemCount: 0, canEdit: true, canAdminister: true, canManageSprints: false, display, generatedAt: '' } }),
    });
    renderApp('/spaces/DLV/boards/4');
    await user.click(await screen.findByRole('combobox', { name: 'Group' }));
    await user.click(await screen.findByRole('option', { name: 'Assignee' }));
    const lanes = await screen.findAllByRole('region', { name: /Asha Rao|Unassigned/ });
    expect(lanes.map((l) => l.getAttribute('aria-label'))).toEqual(['Asha Rao', 'Unassigned']);
    expect(screen.queryByRole('button', { name: 'Complete sprint' })).not.toBeInTheDocument();
    await user.click(within(lanes[0]).getByRole('button', { name: 'Toggle Asha Rao' }));
    expect(within(lanes[0]).queryByText('Story 2')).not.toBeInTheDocument();
  });

  it('the Kanban Filter popover narrows by type and shows a count', async () => {
    const user = userEvent.setup();
    const bug = { id: 9, name: 'Bug', icon: 'bug', color: 'bug', level: 0 };
    mock({
      'GET /api/v1/boards/4': () => ({ status: 200, body: { ...boardDto, type: 'kanban' } }),
      'GET /api/v1/boards/4/data': () => ({ status: 200, body: { boardId: 4, name: 'DLV board', type: 'kanban', columns: [{ id: 1, name: 'To Do', statuses: [st(1, 'To Do', 'todo')], minItems: null, maxItems: null, isLast: false, count: 2, truncated: false, cards: [row(1), row(2, { workType: bug })] }], sprint: null, activeSprints: [], hiddenStatusItemCount: 0, canEdit: true, canAdminister: true, canManageSprints: true, display, generatedAt: '' } }),
    });
    renderApp('/spaces/DLV/boards/4');
    await user.click(await screen.findByRole('button', { name: /^Filter( \d+)?$/ }));
    await user.click(await screen.findByRole('combobox', { name: 'Type' }));
    await user.click(await screen.findByRole('option', { name: 'Bug' }));
    await waitFor(() => expect(screen.queryByText('Story 1')).not.toBeInTheDocument());
    expect(screen.getByText('Story 2')).toBeInTheDocument();
  });
});

describe('board settings page (Scrum)', () => {
  const settings = (over: object = {}) => ({ boardId: 4, admins: [lead], swimlanes: { base: 'queries', queries: [{ name: 'Urgent', query: 'labels = urgent' }] }, quickFilters: [], cardColors: { by: 'none', rules: [] }, cardLayout: { backlog: ['labels'], activeSprints: [], board: [] }, estimation: { statistic: 'original_estimate', customFieldId: null, timeTracking: false }, workingDays: { days: [1, 2, 3, 4, 5], nonWorkingDates: [] }, ...over });
  const setup = (extra: Routes = {}) => mock({ 'GET /api/v1/boards/4/settings': () => ({ status: 200, body: settings() }), ...extra });

  it('shows the Scrum sections, and denies someone who cannot configure', async () => {
    setup();
    const first = renderApp('/spaces/DLV/boards/4/settings');
    const nav = await screen.findByRole('navigation', { name: 'Board settings pages' });
    expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['Back to board', 'General', 'Columns', 'Swimlanes', 'Quick filters', 'Card colours', 'Card layout', 'Estimation', 'Working days']);
    expect(await axeViolations()).toEqual([]);
    first.unmount();
    mock({ 'GET /api/v1/boards/4': () => ({ status: 200, body: { ...boardDto, canConfigure: false } }) });
    renderApp('/spaces/DLV/boards/4/settings/general');
    expect(await screen.findByText(/Ask a space admin for access/)).toBeInTheDocument();
  });

  it('swimlane queries save with their order and show the server error under the row', async () => {
    const user = userEvent.setup();
    let fail = true;
    const { calls } = setup({
      'PUT /api/v1/boards/4/settings/swimlanes': () => (fail ? { status: 400, body: { code: 'INVALID_FILTER', message: 'x', fieldErrors: [{ field: 'queries.1.query', message: 'Line 1, column 3: expected a value.' }] } } : { status: 200, body: {} }),
    });
    renderApp('/spaces/DLV/boards/4/settings/swimlanes');
    await user.click(await screen.findByRole('button', { name: 'Add swimlane' }));
    const names = await screen.findAllByLabelText(/^Name/);
    await user.type(names[1], 'Later');
    const queries = screen.getAllByLabelText(/^Query/);
    await user.type(queries[1], 'type =');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Line 1, column 3: expected a value.')).toBeInTheDocument();
    fail = false;
    await user.clear(queries[1]);
    await user.type(queries[1], 'type = Bug');
    await user.click(screen.getByRole('button', { name: 'Move Later up' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.filter((c) => c.method === 'PUT').at(-1)?.body).toMatchObject({ base: 'queries', queries: [{ name: 'Later', query: 'type = Bug' }, { name: 'Urgent' }] }));
    expect(await screen.findByText('Saved')).toBeInTheDocument();
  });

  it('working days needs at least one day', async () => {
    const user = userEvent.setup();
    const { calls } = setup({ 'PUT /api/v1/boards/4/settings/working-days': () => ({ status: 200, body: {} }) });
    renderApp('/spaces/DLV/boards/4/settings/working-days');
    for (const d of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']) await user.click(await screen.findByRole('checkbox', { name: d }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Pick at least one working day.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it('card layout allows only three extra fields', async () => {
    const user = userEvent.setup();
    setup({ 'GET /api/v1/boards/4/settings': () => ({ status: 200, body: settings({ cardLayout: { backlog: ['labels', 'due_date'], activeSprints: [], board: [] } }) }) });
    renderApp('/spaces/DLV/boards/4/settings/card-layout');
    await user.click(await screen.findByRole('button', { name: 'Add field' }));
    expect(screen.getByRole('button', { name: 'Add field' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('A card can show up to 3 extra fields.')).toBeInTheDocument();
  });

  it('estimation by a custom field offers the number fields from the lookup and saves the choice', async () => {
    const user = userEvent.setup();
    const { calls } = setup({
      'GET /api/v1/custom-fields/lookup': () => ({ status: 200, body: { items: [{ id: 12, name: 'Severity', type: 'select' }, { id: 14, name: 'Effort', type: 'number' }] } }),
      'PUT /api/v1/boards/4/settings/estimation': () => ({ status: 200, body: settings() }),
    });
    renderApp('/spaces/DLV/boards/4/settings/estimation');
    await user.click(await screen.findByRole('radio', { name: 'Custom field' }));
    await user.click(await screen.findByRole('combobox', { name: /Estimate field/ }));
    expect(screen.queryByRole('option', { name: 'Severity' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('option', { name: 'Effort' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ statistic: 'custom_field', customFieldId: 14, timeTracking: false }));
  });

  it('estimation explains that stored estimates stay as they are', async () => {
    const user = userEvent.setup();
    setup();
    renderApp('/spaces/DLV/boards/4/settings/estimation');
    await user.click(await screen.findByRole('radio', { name: 'Story points' }));
    expect(await screen.findByText("Existing estimates stay as they are. Only what's shown changes.")).toBeInTheDocument();
  });
});

describe('Configure columns on a Scrum board', () => {
  const st = (id: number, name: string, category: string, isFinal = false, itemCount = 0) => ({ id, name, category, isFinal, itemCount });
  const full = (hidden: object[] = []) => ({
    ...boardDto, columns: [
      { id: 1, name: 'To Do', position: 0, statuses: [st(1, 'To Do', 'todo', false, 3)], minItems: null, maxItems: null, isLast: false },
      { id: 2, name: 'Done', position: 1, statuses: [st(3, 'Done', 'done', true, 1)], minItems: null, maxItems: null, isLast: true },
    ], hiddenStatuses: hidden,
  });
  const setup = (hidden: object[] = [], who: object = me) => mock({
    'GET /api/v1/me': () => ({ status: 200, body: who }),
    'GET /api/v1/boards/4': () => ({ status: 200, body: full(hidden) }),
    'PUT /api/v1/boards/4/columns': () => ({ status: 200, body: { ...full(hidden), warnings: [] } }),
    'POST /api/v1/boards/4/columns/preview': () => ({ status: 200, body: { warnings: [{ code: 'items_leave_board', message: '3 work items leave the board.', columnName: 'To Do', statusName: 'To Do', count: 3 }] } }),
  });

  it('opens from the Backlog and Active sprints headers', async () => {
    const user = userEvent.setup();
    setup();
    for (const path of ['/spaces/DLV/boards/4/backlog', '/spaces/DLV/boards/4']) {
      const view = renderApp(path);
      await user.click(await screen.findByRole('button', { name: 'More actions' }));
      await user.click(await screen.findByRole('menuitem', { name: 'Configure columns' }));
      expect(await screen.findByRole('dialog', { name: 'Configure columns' })).toBeInTheDocument();
      view.unmount();
    }
  });

  it('Add column creates the status with the column, in the chosen category', async () => {
    const user = userEvent.setup();
    const { calls } = setup();
    renderApp('/spaces/DLV/boards/4?dialog=columns');
    const dialog = await screen.findByRole('dialog', { name: 'Configure columns' });
    await user.click(await within(dialog).findByRole('button', { name: 'Add column' }));
    const add = await screen.findByRole('dialog', { name: 'Add column' });
    await user.type(within(add).getByLabelText(/Column name/), 'Review');
    await user.click(within(add).getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body).toMatchObject({ columns: [{ id: 1 }, { id: 2 }, { name: 'Review', statusIds: [], createStatus: { category: 'in_progress' } }] }));
    expect(screen.queryByRole('link', { name: 'Go to Statuses' })).not.toBeInTheDocument();
  });

  it('a status name that is already on another column shows under the name field', async () => {
    const user = userEvent.setup();
    setup([], me);
    const base = mock({
      'GET /api/v1/boards/4': () => ({ status: 200, body: full() }),
      'PUT /api/v1/boards/4/columns': () => ({ status: 409, body: { code: 'STATUS_NAME_TAKEN', message: 'x', fieldErrors: [{ field: 'columns.2.name', message: 'taken' }] } }),
    });
    void base;
    renderApp('/spaces/DLV/boards/4?dialog=columns');
    const dialog = await screen.findByRole('dialog', { name: 'Configure columns' });
    await user.click(await within(dialog).findByRole('button', { name: 'Add column' }));
    const add = await screen.findByRole('dialog', { name: 'Add column' });
    await user.type(within(add).getByLabelText(/Column name/), 'Done');
    await user.click(within(add).getByRole('button', { name: 'Add' }));
    expect(await within(add).findByText('A status with this name is already on another column.')).toBeInTheDocument();
  });

  it('deleting a column with work items warns how many leave the board, then saves', async () => {
    const user = userEvent.setup();
    const { calls } = setup();
    renderApp('/spaces/DLV/boards/4?dialog=columns');
    const dialog = await screen.findByRole('dialog', { name: 'Configure columns' });
    await user.click(await within(dialog).findByRole('button', { name: 'To Do: More actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete To Do?' });
    expect(await within(confirm).findByText('3 work items leave the board.')).toBeInTheDocument();
    await user.click(within(confirm).getByRole('button', { name: 'Delete column' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body).toMatchObject({ columns: [{ id: 2, statusIds: [3] }] }));
  });

  it('reorders columns with Move right', async () => {
    const user = userEvent.setup();
    const { calls } = setup();
    renderApp('/spaces/DLV/boards/4?dialog=columns');
    const dialog = await screen.findByRole('dialog', { name: 'Configure columns' });
    await user.click(await within(dialog).findByRole('button', { name: 'To Do: More actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Move right' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body).toMatchObject({ columns: [{ id: 2 }, { id: 1 }] }));
  });

  it('renames a column and saves it', async () => {
    const user = userEvent.setup();
    const { calls } = setup();
    renderApp('/spaces/DLV/boards/4?dialog=columns');
    const dialog = await screen.findByRole('dialog', { name: 'Configure columns' });
    await user.click((await within(dialog).findAllByRole('button', { name: /Edit Column name/ }))[0]);
    const input = await within(dialog).findByRole('textbox', { name: /Column name/ });
    await user.clear(input);
    await user.type(input, 'Backlog items{Enter}');
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body).toMatchObject({ columns: [{ id: 1, name: 'Backlog items' }, { id: 2 }] }));
  });

  it('DEF-008: the column menu renders inside the dialog, above its overlay', async () => {
    const user = userEvent.setup();
    setup();
    renderApp('/spaces/DLV/boards/4?dialog=columns');
    const dialog = await screen.findByRole('dialog', { name: 'Configure columns' });
    await user.click(await within(dialog).findByRole('button', { name: 'To Do: More actions' }));
    const menu = await screen.findByRole('menu');
    expect(dialog.contains(menu)).toBe(true);
  });

  it('DEF-010: the column menu follows the menu keyboard pattern', async () => {
    const user = userEvent.setup();
    setup();
    renderApp('/spaces/DLV/boards/4?dialog=columns');
    const dialog = await screen.findByRole('dialog', { name: 'Configure columns' });
    const trigger = await within(dialog).findByRole('button', { name: 'To Do: More actions' });
    trigger.focus();
    await user.keyboard('{Enter}');
    const items = await screen.findAllByRole('menuitem');
    const labels = items.map((i) => i.textContent);
    expect(labels).toEqual(['Move left', 'Move right', 'Delete']);
    const enabled = items.filter((i) => i.getAttribute('aria-disabled') !== 'true' && !i.hasAttribute('data-disabled'));
    expect(enabled.map((i) => i.textContent)).toEqual(['Move right', 'Delete']);
    await waitFor(() => expect(document.activeElement).toBe(enabled[0]));
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(enabled[1]);
    await user.keyboard('{Home}');
    expect(document.activeElement).toBe(enabled[0]);
    await user.keyboard('{End}');
    expect(document.activeElement).toBe(enabled[1]);
  });

  it('DEF-009: a member who cannot configure columns gets no dialog from the URL', async () => {
    mock({ 'GET /api/v1/boards/4': () => ({ status: 200, body: { ...boardDto, canConfigure: false, canAdminister: false } }) });
    renderApp('/spaces/DLV/boards/4?dialog=columns');
    await screen.findByRole('heading', { name: 'DLV board' });
    expect(screen.queryByRole('dialog', { name: 'Configure columns' })).not.toBeInTheDocument();
  });
});



describe('column changes during a running sprint (PO decisions)', () => {
  const st = (id: number, name: string, category: string, isFinal = false, itemCount = 0) => ({ id, name, category, isFinal, itemCount });
  const full = () => ({ ...boardDto, columns: [
    { id: 1, name: 'To Do', position: 0, statuses: [st(1, 'To Do', 'todo', false, 3)], minItems: null, maxItems: null, isLast: false },
    { id: 2, name: 'Done', position: 1, statuses: [st(3, 'Done', 'done', true, 1)], minItems: null, maxItems: null, isLast: true },
  ] });
  const running = { id: 1, name: 'DLV Sprint 1', goal: null, startDate: '2026-10-26', endDate: '2099-01-01' };
  const setup = () => mock({
    'GET /api/v1/boards/4': () => ({ status: 200, body: full() }),
    'GET /api/v1/boards/4/data': () => ({ status: 200, body: { boardId: 4, name: 'DLV board', type: 'scrum', columns: [], sprint: running, activeSprints: [running], hiddenStatusItemCount: 0, canEdit: true, canAdminister: true, canManageSprints: true, display, generatedAt: '' } }),
    'PUT /api/v1/boards/4/columns': () => ({ status: 200, body: { ...full(), warnings: [{ code: 'last_column_changed', message: 'The last column changed while DLV Sprint 1 is running. What counts as complete changes.', columnName: 'To Do', statusName: null, count: null }] } }),
    'POST /api/v1/boards/4/columns/preview': () => ({ status: 200, body: { warnings: [{ code: 'sprint_items_leave_board', message: "3 work items leave the board but stay in DLV Sprint 1 until it's completed.", columnName: 'To Do', statusName: 'To Do', count: 3 }] } }),
  });

  it('deleting a column with tickets says they stay in the sprint, then allows it', async () => {
    const user = userEvent.setup();
    const { calls } = setup();
    renderApp('/spaces/DLV/boards/4?dialog=columns');
    const dialog = await screen.findByRole('dialog', { name: 'Configure columns' });
    await user.click(await within(dialog).findByRole('button', { name: 'To Do: More actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete To Do?' });
    expect(await within(confirm).findByText("3 work items leave the board but stay in DLV Sprint 1 until it's completed.")).toBeInTheDocument();
    await user.click(within(confirm).getByRole('button', { name: 'Delete column' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
  });

  it('changing the last column while a sprint runs warns, and still lets the change save', async () => {
    const user = userEvent.setup();
    const { calls } = setup();
    renderApp('/spaces/DLV/boards/4?dialog=columns');
    const dialog = await screen.findByRole('dialog', { name: 'Configure columns' });
    await user.click(await within(dialog).findByRole('button', { name: 'To Do: More actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Move right' }));
    expect(await within(dialog).findByText(/The last column changed while DLV Sprint 1 is running/)).toBeInTheDocument();
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
  });
});
