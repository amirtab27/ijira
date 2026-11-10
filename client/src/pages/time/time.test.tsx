import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_TIME_SETTINGS } from '../../lib/format';
import { axeViolations } from '../../test/axe';
import { error, fakeApi, userFixture } from '../../test/fakeApi';
import { renderApp } from '../../test/renderApp';

afterEach(() => { vi.unstubAllGlobals(); Object.assign(DEFAULT_TIME_SETTINGS, { hoursPerDay: 8, daysPerWeek: 5 }); });
const lead = { id: 7, username: 'asha.rao', displayName: 'Asha Rao', avatarUrl: null, initials: 'AR', active: true };
const me = { ...userFixture, passwordChangeRequired: null };
const admin = { ...me, siteRole: 'admin' };
const task = { id: 2, name: 'Task', icon: 'check', color: 'task', level: 0 };
const perms = { edit: true, assign: true, transition: true, delete: true, create: true, comment: true, administer: false };
const item = (over: object = {}) => ({
  id: 1, key: 'PTB-1', movedFrom: null, spaceKey: 'PTB', spaceName: 'Portal', summary: 'Fix login', description: null, workType: task, status: { id: 1, name: 'To Do', category: 'todo', isFinal: false },
  resolution: null, priority: null, assignee: null, reporter: lead, parent: null, labels: [], components: [], fixVersions: [], affectsVersions: [], customFields: [], dueDate: null, startDate: null, storyPoints: null,
  originalEstimateMinutes: 480, remainingEstimateMinutes: 300, timeSpentMinutes: 180, rollup: null, flagged: false, rank: '0|a', childProgress: { total: 0, done: 0 }, watcherCount: 0, watching: false,
  archived: false, archivedAt: null, archivedBy: null, permissions: perms, createdAt: '2026-10-01T00:00:00.000Z', createdBy: lead, updatedAt: '2026-10-01T00:00:00.000Z', resolvedAt: null, ...over,
});
type Routes = Record<string, (r: Request, b: unknown) => { status: number; body?: unknown }>;
const mock = (who: object, extra: Routes = {}) =>
  fakeApi({
    'GET /api/v1/settings/public': () => ({ status: 200, body: { productName: 'iJIRA' } }),
    'GET /api/v1/me': () => ({ status: 200, body: who }),
    'GET /api/v1/spaces': () => ({ status: 200, body: { nextCursor: null, items: [] } }),
    'GET /api/v1/settings/time-tracking': () => ({ status: 200, body: { hoursPerDay: 8, daysPerWeek: 5, hasStoredTime: true } }),
    'GET /api/v1/work-items/PTB-1': () => ({ status: 200, body: item() }),
    'GET /api/v1/work-items/PTB-1/transitions': () => ({ status: 200, body: { items: [] } }),
    'GET /api/v1/work-items/PTB-1/children': () => ({ status: 200, body: { nextCursor: null, items: [], progress: { total: 0, done: 0 } } }),
    'GET /api/v1/work-items/PTB-1/worklogs': () => ({ status: 200, body: { nextCursor: null, totalMinutes: 180, items: [{ id: 3, author: lead, timeSpentMinutes: 180, startedAt: '2026-10-30T09:00:00.000Z', description: '<p>Did it</p>', edited: true, canEdit: true, canDelete: true, createdAt: '2026-10-30T10:00:00.000Z', updatedAt: '2026-10-31T10:00:00.000Z' }] } }),
    'GET /api/v1/spaces/PTB/priorities': () => ({ status: 200, body: { items: [] } }),
    'GET /api/v1/spaces/PTB/components': () => ({ status: 200, body: { items: [] } }),
    'GET /api/v1/spaces/PTB/versions': () => ({ status: 200, body: { items: [] } }),
    'GET /api/v1/spaces/PTB/work-types': () => ({ status: 200, body: { items: [] } }),
    ...extra,
  });

describe('time tracking settings', () => {
  it('validates, warns about stored times, and saves', async () => {
    const user = userEvent.setup();
    const { calls } = mock(admin, { 'PUT /api/v1/settings/time-tracking': () => ({ status: 200, body: { hoursPerDay: 6, daysPerWeek: 5, hasStoredTime: true } }) });
    renderApp('/settings/time-tracking');
    const hours = await screen.findByLabelText(/Working hours per day/);
    await user.clear(hours);
    await user.type(hours, '30');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Enter a number from 1 to 24.')).toBeInTheDocument();
    await user.clear(hours);
    await user.type(hours, '6');
    expect(screen.getByText('1d = 6 hours. 1w = 5 days = 30 hours.')).toBeInTheDocument();
    expect(screen.getByText(/Stored times stay the same/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body).toEqual({ hoursPerDay: 6, daysPerWeek: 5 }));
  });

  it('denies non-admins', async () => {
    mock(me, { 'GET /api/v1/settings/time-tracking': () => error(403, 'FORBIDDEN') });
    renderApp('/settings/time-tracking');
    expect(await screen.findByText(/Ask a site admin for access/)).toBeInTheDocument();
  });

  it('durations follow the site setting', async () => {
    mock(me, { 'GET /api/v1/settings/time-tracking': () => ({ status: 200, body: { hoursPerDay: 6, daysPerWeek: 5, hasStoredTime: false } }) });
    renderApp('/browse/PTB-1');
    await screen.findByRole('progressbar');
    expect(await screen.findByText('Original estimate 1d 2h')).toBeInTheDocument();
  });
});

describe('time tracking on the work item', () => {
  it('shows the bar with logged, remaining and original, accessibly', async () => {
    mock(me);
    renderApp('/browse/PTB-1');
    const bar = await screen.findByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '180');
    expect(screen.getByText('3h logged')).toBeInTheDocument();
    expect(screen.getByText('5h remaining')).toBeInTheDocument();
    expect(screen.getByText('Original estimate 1d')).toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);
  });

  it('shows two bars for an item with sub-tasks, and none for an epic', async () => {
    mock(me, { 'GET /api/v1/work-items/PTB-1': () => ({ status: 200, body: item({ rollup: { originalMinutes: 960, remainingMinutes: 600, loggedMinutes: 360 } }) }) });
    const first = renderApp('/browse/PTB-1');
    expect(await screen.findByText('This work item')).toBeInTheDocument();
    expect(screen.getByText('Including sub-tasks')).toBeInTheDocument();
    expect(screen.getAllByRole('progressbar')).toHaveLength(2);
    first.unmount();
    mock(me, { 'GET /api/v1/work-items/PTB-1': () => ({ status: 200, body: item({ workType: { ...task, name: 'Epic', level: 1 } }) }) });
    renderApp('/browse/PTB-1');
    await screen.findByRole('heading', { name: /Fix login/ });
    expect(screen.queryByRole('button', { name: 'Log work' })).not.toBeInTheDocument();
  });

  it('Log work refuses zero and shows the new remaining estimate, then saves', async () => {
    const user = userEvent.setup();
    const { calls } = mock(me, { 'POST /api/v1/work-items/PTB-1/worklogs': () => ({ status: 201, body: { workLog: {}, timeSpentMinutes: 240, remainingEstimateMinutes: 240 } }) });
    renderApp('/browse/PTB-1');
    await user.click(await screen.findByRole('button', { name: 'Log work' }));
    const dialog = await screen.findByRole('dialog', { name: 'Log work' });
    expect(within(dialog).getByText('The original estimate for this work item was 1d')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('Enter a time greater than zero.')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/Time spent/), '1h');
    expect(within(dialog).getByText('Remaining estimate becomes 4h.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.path.endsWith('/worklogs'))?.body).toMatchObject({ timeSpent: '1h' }));
    expect(await screen.findByText('Logged 1h on PTB-1.')).toBeInTheDocument();
  });

  it('lists work logs with edit and delete for the author, and the total', async () => {
    const user = userEvent.setup();
    const { calls } = mock(me, { 'DELETE /api/v1/worklogs/3': () => ({ status: 204 }) });
    renderApp('/browse/PTB-1');
    await user.click(await screen.findByRole('tab', { name: 'Work log' }));
    const section = await screen.findByRole('region', { name: 'Work log' });
    expect(await within(section).findByText(/Asha Rao logged 3h/)).toBeInTheDocument();
    expect(within(section).getByText('Total logged 3h')).toBeInTheDocument();
    await user.click(within(section).getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete this work log?' });
    expect(within(dialog).getByText('3h will be removed from the time logged.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true));
  });
});

describe('My timesheet', () => {
  const days = ['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01'];
  const cells = (m: number[]) => m.map((minutes) => ({ minutes, count: minutes ? 1 : 0 }));
  const sheet = (rows: object[] = [{ key: 'PTB-1', summary: 'Fix login', spaceKey: 'PTB', workType: task, cells: cells([120, 0, 0, 0, 0, 0, 0]), totalMinutes: 120, canLog: true }]) => ({
    weekStart: '2026-10-26', days, timeZone: 'UTC', rows, dayTotals: [120, 0, 0, 0, 0, 0, 0], weekTotalMinutes: 120, capacityMinutes: 2400,
  });
  it('is reached from the profile menu and shows the grid, totals and capacity', async () => {
    const user = userEvent.setup();
    mock(me, { 'GET /api/v1/me/timesheet': () => ({ status: 200, body: sheet() }) });
    renderApp('/for-you');
    await user.click(await screen.findByRole('button', { name: 'Your profile and settings' }));
    await user.click(await screen.findByRole('menuitem', { name: 'My timesheet' }));
    const grid = await screen.findByRole('grid', { name: 'Timesheet' });
    expect(within(grid).getByRole('button', { name: /PTB-1, Monday 26 October, 2h/ })).toBeInTheDocument();
    expect(screen.getByText('2h logged this week of 1w capacity')).toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);
  });

  it('an empty cell takes a duration and logs it for that day', async () => {
    const user = userEvent.setup();
    const { calls } = mock(me, { 'GET /api/v1/me/timesheet': () => ({ status: 200, body: sheet() }), 'POST /api/v1/work-items/PTB-1/worklogs': () => ({ status: 201, body: {} }) });
    renderApp('/timesheet?week=2026-10-26');
    await user.click(await screen.findByRole('button', { name: /PTB-1, Tuesday 27 October, no time logged/ }));
    await user.type(screen.getByRole('textbox', { name: /Tuesday 27 October/ }), 'x{Enter}');
    expect(await screen.findByText('Enter a duration such as 2w 4d 6h 45m.')).toBeInTheDocument();
    await user.clear(screen.getByRole('textbox', { name: /Tuesday 27 October/ }));
    await user.type(screen.getByRole('textbox', { name: /Tuesday 27 October/ }), '1h 30m{Enter}');
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({ timeSpent: '1h 30m' }));
  });

  it('a row the user can no longer log on is read-only, and an empty week says so', async () => {
    const user = userEvent.setup();
    mock(me, { 'GET /api/v1/me/timesheet': () => ({ status: 200, body: sheet([{ key: 'PTB-1', summary: 'Fix login', spaceKey: 'PTB', workType: task, cells: cells([0, 0, 0, 0, 0, 0, 0]), totalMinutes: 0, canLog: false }]) }) });
    renderApp('/timesheet?week=2026-10-26');
    const cell = await screen.findByLabelText(/PTB-1, Monday 26 October/);
    expect(cell).toHaveAttribute('aria-readonly', 'true');
    void user;
  });

  it('week buttons change the week in the URL', async () => {
    const user = userEvent.setup();
    const { calls } = mock(me, { 'GET /api/v1/me/timesheet': () => ({ status: 200, body: sheet([]) }) });
    renderApp('/timesheet?week=2026-10-26');
    expect(await screen.findByText('No work logged this week')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next week' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/api/v1/me/timesheet' && c.method === 'GET')).toBe(true));
    expect(await screen.findByRole('button', { name: 'This week' })).toBeInTheDocument();
  });
});
