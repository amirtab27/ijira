import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axeViolations } from '../../test/axe';
import { error, fakeApi, userFixture } from '../../test/fakeApi';
import { renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());
const me = { ...userFixture, passwordChangeRequired: null };
const lead = { id: 7, username: 'asha.rao', displayName: 'Asha Rao', avatarUrl: null, initials: 'AR', active: true };
const perms = { edit: true, assign: true, transition: true, delete: true, create: true, comment: true, administer: false };
const task = { id: 2, name: 'Task', icon: 'check', color: 'task', level: 0 };
const subtaskType = { id: 3, name: 'Sub-task', icon: 'list-tree', color: 'subTask', level: -1 };
const item = (over: object = {}) => ({
  id: 1, key: 'PTB-1', movedFrom: null, spaceKey: 'PTB', spaceName: 'Portal', summary: 'Fix login', description: '<p>Broken</p>', workType: task,
  status: { id: 1, name: 'To Do', category: 'todo', isFinal: false }, resolution: null, priority: { id: 1, name: 'Medium', icon: 'equal' }, assignee: null, reporter: lead, parent: null,
  labels: [], components: [], fixVersions: [], affectsVersions: [], customFields: [], dueDate: null, startDate: null, storyPoints: null, originalEstimateMinutes: null, remainingEstimateMinutes: null,
  timeSpentMinutes: 0, flagged: false, rank: '0|a', childProgress: { total: 0, done: 0 }, watcherCount: 1, watching: false, archived: false, archivedAt: null, archivedBy: null,
  permissions: perms, createdAt: '2026-10-01T00:00:00.000Z', createdBy: lead, updatedAt: '2026-10-01T00:00:00.000Z', resolvedAt: null, ...over,
});
type Routes = Record<string, (r: Request, b: unknown) => { status: number; body?: unknown }>;
const mock = (extra: Routes = {}) =>
  fakeApi({
    'GET /api/v1/settings/public': () => ({ status: 200, body: { productName: 'iJIRA' } }),
    'GET /api/v1/me': () => ({ status: 200, body: me }),
    'GET /api/v1/spaces': () => ({ status: 200, body: { nextCursor: null, items: [{ id: 1, key: 'PTB', name: 'Portal', icon: 'rocket', lead, canAdminister: false, myPermissions: ['create_items'], boards: [], archivedAt: null, deletedAt: null, purgeAt: null }] } }),
    'GET /api/v1/work-items/PTB-1': () => ({ status: 200, body: item() }),
    'GET /api/v1/work-items/PTB-1/transitions': () => ({ status: 200, body: { items: [{ transitionId: 5, name: 'Start', fromAny: true, toStatusId: 2, toStatusName: 'In Progress', toCategory: 'in_progress', toFinal: false, resolutionFixed: false, requiresComment: false, missingFields: [] }] } }),
    'GET /api/v1/work-items/PTB-1/children': () => ({ status: 200, body: { nextCursor: null, items: [], progress: { total: 0, done: 0 } } }),
    'GET /api/v1/spaces/PTB/priorities': () => ({ status: 200, body: { items: [{ id: 1, name: 'Medium', icon: 'equal', isDefault: true }, { id: 2, name: 'High', icon: 'chevron-up', isDefault: false }] } }),
    'GET /api/v1/spaces/PTB/components': () => ({ status: 200, body: { items: [] } }),
    'GET /api/v1/spaces/PTB/versions': () => ({ status: 200, body: { items: [] } }),
    'GET /api/v1/spaces/PTB/work-types': () => ({ status: 200, body: { items: [{ ...task, workflowId: 1, workflowName: 'W', descriptionTemplate: null, fieldCount: 5, isProtected: false }, { ...subtaskType, workflowId: 1, workflowName: 'W', descriptionTemplate: null, fieldCount: 5, isProtected: true }] } }),
    'GET /api/v1/user-lookup': () => ({ status: 200, body: { nextCursor: null, items: [lead] } }),
    ...extra,
  });

describe('work item page (/browse/KEY)', () => {
  it('shows the summary, status, details and breadcrumb', async () => {
    mock();
    renderApp('/browse/PTB-1');
    expect(await screen.findByRole('heading', { name: /Fix login/ })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Change status, now To Do' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Details' })).toBeInTheDocument();
    expect(document.title).toBe('PTB-1 Fix login – iJIRA');
    expect(await axeViolations()).toEqual([]);
  });

  it('DEF-016: the description reads as text until clicked, then edits with Save and Cancel', async () => {
    const user = userEvent.setup();
    const { calls } = mock({ 'PATCH /api/v1/work-items/PTB-1': () => ({ status: 200, body: item({ description: '<p>Changed</p>' }) }) });
    renderApp('/browse/PTB-1');
    await screen.findByText('Broken');
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Description' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Edit description' }));
    expect(await screen.findByRole('textbox', { name: 'Description' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    await user.click(screen.getByText('Broken'));
    await user.click(await screen.findByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
  });

  it('a viewer sees plain values: no status chevron, no action row', async () => {
    mock({ 'GET /api/v1/work-items/PTB-1': () => ({ status: 200, body: item({ permissions: { ...perms, edit: false, assign: false, transition: false, create: false } }) }) });
    renderApp('/browse/PTB-1');
    await screen.findByRole('heading', { name: /Fix login/ });
    expect(screen.queryByRole('button', { name: /Change status/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add child' })).not.toBeInTheDocument();
  });

  it('moves the item through a transition by its name', async () => {
    const user = userEvent.setup();
    const { calls } = mock({ 'POST /api/v1/work-items/PTB-1/transitions': () => ({ status: 200, body: {} }) });
    renderApp('/browse/PTB-1');
    await user.click(await screen.findByRole('button', { name: 'Change status, now To Do' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Start → In Progress' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.path.endsWith('/transitions'))?.body).toMatchObject({ transitionId: 5 }));
  });

  it('a transition with a required comment opens a dialog and refuses an empty one', async () => {
    const user = userEvent.setup();
    const { calls } = mock({
      'GET /api/v1/work-items/PTB-1/transitions': () => ({ status: 200, body: { items: [{ transitionId: 6, name: 'Reject', fromAny: true, toStatusId: 3, toStatusName: 'Rejected', toCategory: 'done', toFinal: true, resolutionFixed: false, requiresComment: true, missingFields: [] }] } }),
      'POST /api/v1/work-items/PTB-1/transitions': () => ({ status: 200, body: {} }),
    });
    renderApp('/browse/PTB-1');
    await user.click(await screen.findByRole('button', { name: 'Change status, now To Do' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Reject → Rejected' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reject' });
    await user.click(within(dialog).getByRole('button', { name: 'Reject' }));
    expect(await within(dialog).findByText('Enter a value')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    await user.type(within(dialog).getByLabelText(/Comment/), 'Not needed');
    await user.click(within(dialog).getByRole('button', { name: 'Reject' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({ transitionId: 6, comment: 'Not needed' }));
  });

  it('editing the priority sends only that field', async () => {
    const user = userEvent.setup();
    const { calls } = mock({ 'PATCH /api/v1/work-items/PTB-1': () => ({ status: 200, body: item({ priority: { id: 2, name: 'High', icon: 'chevron-up' } }) }) });
    renderApp('/browse/PTB-1');
    await user.click(await screen.findByRole('button', { name: /^Priority.*Medium/ }));
    await user.click(await screen.findByRole('combobox', { name: 'Priority' }));
    await user.click(await screen.findByRole('option', { name: 'High' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ priorityId: 2 }));
  });

  it('an epic child table shows progress and inline create sends the summary and parent', async () => {
    const user = userEvent.setup();
    const { calls } = mock({
      'GET /api/v1/work-items/PTB-1': () => ({ status: 200, body: item() }),
      'GET /api/v1/work-items/PTB-1/children': () => ({ status: 200, body: { nextCursor: null, items: [{ id: 9, key: 'PTB-9', summary: 'Sub one', workType: subtaskType, status: { id: 3, name: 'Done', category: 'done', isFinal: true }, priority: null, assignee: null, rank: 'a', archived: false }], progress: { total: 2, done: 1 } } }),
      'POST /api/v1/spaces/PTB/work-items': () => ({ status: 201, body: item({ id: 10, key: 'PTB-10' }) }),
    });
    renderApp('/browse/PTB-1');
    expect(await screen.findByText('1 of 2 done')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'PTB-9' })).toHaveAttribute('href', '/browse/PTB-9');
    const section = screen.getByRole('region', { name: 'Subtasks' });
    await user.click(within(section).getByRole('button', { name: 'Create' }));
    await user.type(await within(section).findByRole('textbox', { name: 'New work item summary' }), 'More work{Enter}');
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.path.endsWith('/work-items'))?.body).toMatchObject({ summary: 'More work', parentKey: 'PTB-1', workTypeId: 3 }));
  });

  it('deleting names its sub-tasks', async () => {
    const user = userEvent.setup();
    mock({ 'GET /api/v1/work-items/PTB-1/delete-impact': () => ({ status: 200, body: { subtasks: 2, children: 0 } }), 'DELETE /api/v1/work-items/PTB-1': () => ({ status: 204 }), 'GET /api/v1/spaces/PTB': () => ({ status: 200, body: { key: 'PTB', name: 'Portal', icon: 'rocket', canAdminister: false } }) });
    renderApp('/browse/PTB-1');
    await user.click(await screen.findByRole('button', { name: 'More actions' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    expect(await screen.findByText('Its 2 sub-tasks are deleted too.')).toBeInTheDocument();
  });

  it('not found shows the shell page', async () => {
    mock({ 'GET /api/v1/work-items/PTB-1': () => error(404, 'NOT_FOUND') });
    renderApp('/browse/PTB-1');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });

  it('?item=KEY opens the side panel on another page', async () => {
    mock();
    renderApp('/for-you?item=PTB-1');
    const panel = await screen.findByRole('dialog');
    expect(await within(panel).findByRole('heading', { name: /Fix login/ })).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Open full page' })).toBeInTheDocument();
  });
});

describe('create dialog', () => {
  it('opens from the top bar with C, requires a summary, and creates', async () => {
    const user = userEvent.setup();
    const { calls } = mock({ 'POST /api/v1/spaces/PTB/work-items': () => ({ status: 201, body: item({ key: 'PTB-11' }) }) });
    renderApp('/for-you');
    await user.click(await screen.findByRole('button', { name: 'Create' }));
    const dialog = await screen.findByRole('dialog', { name: 'Create work item' });
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));
    expect(await within(dialog).findByText('Enter a summary')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/^Summary/), 'Brand new');
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.path.endsWith('/work-items'))?.body).toMatchObject({ summary: 'Brand new', workTypeId: 2, priorityId: 1 }));
    expect(await screen.findByRole('link', { name: 'PTB-11 has been created' })).toHaveAttribute('href', '/browse/PTB-11');
  });

  it('a sub-task needs a parent', async () => {
    const user = userEvent.setup();
    const { calls } = mock();
    renderApp('/for-you');
    await user.click(await screen.findByRole('button', { name: 'Create' }));
    const dialog = await screen.findByRole('dialog', { name: 'Create work item' });
    await user.click(within(dialog).getByRole('combobox', { name: /Work type/ }));
    await user.click(await screen.findByRole('option', { name: 'Sub-task' }));
    await user.type(within(dialog).getByLabelText(/^Summary/), 'x');
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));
    expect(await within(dialog).findByText('Choose a parent')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });
});
