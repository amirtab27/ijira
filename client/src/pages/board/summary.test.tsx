import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axeViolations } from '../../test/axe';
import { fakeApi, userFixture } from '../../test/fakeApi';
import { renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());
const lead = { id: 7, username: 'asha.rao', displayName: 'Asha Rao', avatarUrl: null, initials: 'AR', active: true };
const task = { id: 2, name: 'Task', icon: 'check', color: 'task', level: 0 };
const board = { id: 4, name: 'Portal board', type: 'kanban', spaceKey: 'PTB', filterQuery: '', columnMode: 'simplified', kanbanBacklog: false, doneHideDays: 14, columns: [], hiddenStatuses: [], canAdminister: false, canConfigure: false, updatedAt: '' };
const summary = (total = 10) => ({
  total, tiles: { completed: 3, updated: 8, created: 2, dueSoon: 1 },
  statuses: [{ status: { id: 1, name: 'To Do', category: 'todo', isFinal: false }, count: 6 }, { status: { id: 3, name: 'Done', category: 'done', isFinal: true }, count: 4 }],
  priorities: [{ priority: { id: 1, name: 'High', icon: 'chevron-up' }, count: 5 }, { priority: null, count: 5 }],
  workTypes: [{ workType: task, count: 10 }], workload: [{ assignee: lead, count: 4 }, { assignee: null, count: 2 }], otherPeople: 3, otherCount: 1,
});
const mock = (summaryBody: object, activity: object[] = []) =>
  fakeApi({
    'GET /api/v1/settings/public': () => ({ status: 200, body: { productName: 'iJIRA' } }),
    'GET /api/v1/me': () => ({ status: 200, body: { ...userFixture, passwordChangeRequired: null } }),
    'GET /api/v1/spaces': () => ({ status: 200, body: { nextCursor: null, items: [] } }),
    'GET /api/v1/spaces/PTB': () => ({ status: 200, body: { id: 1, key: 'PTB', name: 'Portal', boards: [] } }),
    'GET /api/v1/notifications/unread-counts': () => ({ status: 200, body: { direct: 0, watching: 0, total: 0 } }),
    'GET /api/v1/boards/4': () => ({ status: 200, body: board }),
    'POST /api/v1/work-items/search': () => ({ status: 200, body: { total: 2, items: [
      { key: 'PTB-1', summary: 'First', assignee: lead, status: { id: 1, name: 'To Do', isFinal: false }, createdAt: new Date().toISOString() },
      { key: 'PTB-2', summary: 'Second', assignee: null, status: { id: 2, name: 'Done', isFinal: true }, resolvedAt: new Date().toISOString() },
    ] } }),
    'GET /api/v1/boards/4/data': () => ({ status: 200, body: { boardId: 4, name: 'b', type: 'kanban', columns: [], sprint: null, activeSprints: [], hiddenStatusItemCount: 0, canEdit: false, canAdminister: false, canManageSprints: false, display: { swimlaneBase: 'none', swimlaneNames: [], colorBy: 'none', colorRules: [], quickFilters: [], cardFields: [], estimationStatistic: 'original_estimate', timeTracking: false }, generatedAt: '' } }),
    'GET /api/v1/spaces/PTB/summary': () => ({ status: 200, body: summaryBody }),
    'GET /api/v1/spaces/PTB/activity': () => ({ status: 200, body: { nextCursor: null, items: activity } }),
  });

describe('Summary tab', () => {
  it('shows the tiles, breakdown bars as lists, "Other" for the workload tail, and recent activity', async () => {
    mock(summary(), [{ kind: 'changed', actor: lead, itemKey: 'PTB-1', itemSummary: 'Fix', field: 'status', newValue: 'Done', at: '2026-10-30T10:00:00.000Z' }, { kind: 'created', actor: lead, itemKey: 'PTB-2', itemSummary: 'New', field: null, newValue: null, at: '2026-10-29T10:00:00.000Z' }]);
    renderApp('/spaces/PTB/boards/4/summary');
    expect(await screen.findByText('completed in the last 7 days')).toBeInTheDocument();
    expect(screen.getByText('due in the next 7 days')).toBeInTheDocument();
    const status = screen.getByRole('region', { name: 'Status overview' });
    expect(await within(status).findByLabelText('To Do: 6 (60%)')).toBeInTheDocument();
    expect(await within(screen.getByRole('region', { name: 'Workload by assignee' })).findByText('Other (3 people)')).toBeInTheDocument();
    expect(await within(screen.getByRole('region', { name: 'Priority breakdown' })).findByText('No priority')).toBeInTheDocument();
    const activity = await screen.findByRole('region', { name: 'Recent activity' });
    expect(await within(activity).findByText(/Asha Rao changed status of/)).toBeInTheDocument();
    expect(within(activity).getByRole('link', { name: 'PTB-2' })).toHaveAttribute('href', '/browse/PTB-2');
    expect(await axeViolations()).toEqual([]);
  });

  it('filters the board snapshot without changing the existing space cards', async () => {
    mock(summary());
    const user = userEvent.setup();
    renderApp('/spaces/PTB/boards/4/summary');
    const panel = within(await screen.findByRole('region', { name: 'Board summary' }));
    expect(await panel.findByText('1 completed')).toBeVisible();
    expect(panel.getByRole('link', { name: 'Take me to Reports' })).toHaveAttribute('href', '/spaces/PTB/boards/4/reports');
    await user.click(panel.getByRole('button', { name: 'Asha Rao' }));
    expect(panel.getByText('0 completed')).toBeVisible();
    expect(screen.getByLabelText('To Do: 6 (60%)')).toBeVisible();
    await user.click(panel.getByText('Clear filters'));
    expect(panel.getByText('1 completed')).toBeVisible();
  });

  it('an empty space shows zero tiles and empty cards', async () => {
    mock({ ...summary(0), tiles: { completed: 0, updated: 0, created: 0, dueSoon: 0 }, statuses: [], priorities: [], workTypes: [], workload: [], otherCount: 0 });
    renderApp('/spaces/PTB/boards/4/summary');
    expect((await screen.findAllByText('No work items yet')).length).toBe(4);
    expect(await screen.findByText('No activity yet.')).toBeInTheDocument();
    void userEvent;
  });
});
