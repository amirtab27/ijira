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
const row = (n: number, over: object = {}) => ({
  id: n, key: `DLV-${n}`, summary: `Story ${n}`, workType: task, status: st(1, 'To Do', 'todo'), priority: null, assignee: n === 1 ? lead : null, labels: [], epic: null, parentKey: null, parentSummary: null,
  dueDate: null, flagged: false, storyPoints: null, originalEstimateMinutes: n === 1 ? 150 : null, rank: `0|${n}`, subtaskCount: 0, subtasks: [], ...over,
});
const totals = (e = 0) => ({ todo: { count: 1, estimate: e }, in_progress: { count: 0, estimate: 0 }, done: { count: 0, estimate: 0 } });
const sprint = (id: number, state: string, over: object = {}) => ({
  id, name: `DLV Sprint ${id}`, goal: null, state, startDate: state === 'active' ? '2026-10-26' : null, endDate: state === 'active' ? '2026-10-30' : null, position: id, completedAt: null,
  ownerBoard: { id: 4, name: 'DLV board', spaceKey: 'DLV' }, sharedWith: [], itemCount: 1, canManage: true, canEdit: true, totals: totals(150), assignees: [lead], fromOtherBoard: false, rows: [row(id)], ...over,
});
const planning = (over: object = {}) => ({ boardId: 4, estimationStatistic: 'original_estimate', parallelSprints: false, canManage: true, canEdit: true, sprints: [sprint(1, 'active'), sprint(2, 'future')], backlog: { nextCursor: null, rows: [row(5), row(6)], count: 2 }, ...over });
const boardDto = { id: 4, name: 'DLV board', type: 'scrum', spaceKey: 'DLV', filterQuery: '', columnMode: 'simplified', kanbanBacklog: false, doneHideDays: 14, columns: [], hiddenStatuses: [], canAdminister: true, updatedAt: '2026-10-01T00:00:00.000Z' };
type Routes = Record<string, (r: Request, b: unknown) => { status: number; body?: unknown }>;
const mock = (extra: Routes = {}) =>
  fakeApi({
    'GET /api/v1/settings/public': () => ({ status: 200, body: { productName: 'iJIRA' } }),
    'GET /api/v1/me': () => ({ status: 200, body: me }),
    'GET /api/v1/spaces': () => ({ status: 200, body: { nextCursor: null, items: [] } }),
    'GET /api/v1/spaces/DLV': () => ({ status: 200, body: { id: 1, key: 'DLV', name: 'Delivery', icon: 'rocket', lead, canAdminister: true, boards: [{ id: 4, name: 'DLV board', type: 'scrum' }, { id: 5, name: 'Other', type: 'kanban' }] } }),
    'GET /api/v1/boards/4': () => ({ status: 200, body: boardDto }),
    'GET /api/v1/boards/4/planning': () => ({ status: 200, body: planning() }),
    'GET /api/v1/boards/4/data': () => ({ status: 200, body: { boardId: 4, name: 'DLV board', type: 'scrum', columns: [], sprint: null, activeSprints: [], hiddenStatusItemCount: 0, canEdit: true, canAdminister: true, generatedAt: '' } }),
    ...extra,
  });

describe('Scrum backlog', () => {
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
      'GET /api/v1/boards/4/sprint-end': () => ({ status: 200, body: { endDate: '2026-11-06' } }),
      'POST /api/v1/sprints/2/start': () => ({ status: 200, body: {} }),
    });
    renderApp('/spaces/DLV/boards/4/backlog');
    await user.click(await screen.findByRole('button', { name: 'Start sprint' }));
    const dialog = await screen.findByRole('dialog', { name: 'Start sprint' });
    expect(within(dialog).getByText('1 work items will be included in this sprint.')).toBeInTheDocument();
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/sprint-end'))).toBe(true));
    await user.click(within(dialog).getByRole('button', { name: 'Start' }));
    await waitFor(() => expect(calls.find((c) => c.path === '/api/v1/sprints/2/start')?.body).toMatchObject({ endDate: '2026-11-06', name: 'DLV Sprint 2' }));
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
    mock({ 'GET /api/v1/boards/4/planning': () => ({ status: 200, body: planning({ canManage: false, sprints: [sprint(1, 'active', { canManage: false })] }) }) });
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
