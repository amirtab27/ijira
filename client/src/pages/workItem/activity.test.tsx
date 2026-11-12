import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axeViolations } from '../../test/axe';
import { fakeApi, userFixture } from '../../test/fakeApi';
import { renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());
const lead = { id: 7, username: 'asha.rao', displayName: 'Asha Rao', avatarUrl: null, initials: 'AR', active: true };
const me = { ...userFixture, passwordChangeRequired: null };
const task = { id: 2, name: 'Task', icon: 'check', color: 'task', level: 0 };
const perms = { edit: true, assign: true, transition: true, delete: true, create: true, comment: true, administer: false };
const item = (over: object = {}) => ({
  id: 1, key: 'PTB-1', movedFrom: null, spaceKey: 'PTB', spaceName: 'Portal', summary: 'Fix login', description: null, workType: task, status: { id: 1, name: 'To Do', category: 'todo', isFinal: false },
  resolution: null, priority: null, assignee: null, reporter: lead, parent: null, labels: [], components: [], fixVersions: [], affectsVersions: [], customFields: [], dueDate: null, startDate: null, storyPoints: null,
  originalEstimateMinutes: null, remainingEstimateMinutes: null, timeSpentMinutes: 0, rollup: null, flagged: false, rank: '0|a', childProgress: { total: 0, done: 0 }, watcherCount: 0, watching: false,
  archived: false, archivedAt: null, archivedBy: null, permissions: perms, createdAt: '2026-10-01T00:00:00.000Z', createdBy: lead, updatedAt: '2026-10-01T00:00:00.000Z', resolvedAt: null, ...over,
});
const comment = { id: 11, body: '<p>Looks <strong>good</strong></p>', author: lead, mentions: [], edited: true, canEdit: true, canDelete: true, createdAt: '2026-10-30T10:00:00.000Z', updatedAt: '2026-10-31T10:00:00.000Z' };
type Routes = Record<string, (r: Request, b: unknown) => { status: number; body?: unknown }>;
const mock = (extra: Routes = {}) =>
  fakeApi({
    'GET /api/v1/settings/public': () => ({ status: 200, body: { productName: 'iJIRA' } }),
    'GET /api/v1/me': () => ({ status: 200, body: me }),
    'GET /api/v1/spaces': () => ({ status: 200, body: { nextCursor: null, items: [] } }),
    'GET /api/v1/settings/time-tracking': () => ({ status: 200, body: { hoursPerDay: 8, daysPerWeek: 5, hasStoredTime: false } }),
    'GET /api/v1/work-items/PTB-1': () => ({ status: 200, body: item() }),
    'GET /api/v1/work-items/PTB-1/transitions': () => ({ status: 200, body: { items: [] } }),
    'GET /api/v1/work-items/PTB-1/children': () => ({ status: 200, body: { nextCursor: null, items: [], progress: { total: 0, done: 0 } } }),
    'GET /api/v1/work-items/PTB-1/worklogs': () => ({ status: 200, body: { nextCursor: null, totalMinutes: 0, items: [] } }),
    'GET /api/v1/work-items/PTB-1/comments': () => ({ status: 200, body: { nextCursor: null, items: [comment] } }),
    'GET /api/v1/work-items/PTB-1/history': () => ({ status: 200, body: { nextCursor: null, items: [
      { id: 1, field: 'status', kind: 'status', oldValue: 'To Do', newValue: 'Done', oldCategory: 'todo', newCategory: 'done', actor: lead, changedAt: '2026-10-29T10:00:00.000Z' },
      { id: 2, field: 'created', kind: 'created', oldValue: null, newValue: null, oldCategory: null, newCategory: null, actor: lead, changedAt: '2026-10-01T10:00:00.000Z' },
    ] } }),
    'GET /api/v1/work-items/PTB-1/attachments': () => ({ status: 200, body: { items: [] } }),
    'GET /api/v1/work-items/PTB-1/links': () => ({ status: 200, body: { items: [] } }),
    'GET /api/v1/notifications/unread-counts': () => ({ status: 200, body: { direct: 2, watching: 1, total: 3 } }),
    'GET /api/v1/spaces/PTB/priorities': () => ({ status: 200, body: { items: [] } }),
    'GET /api/v1/spaces/PTB/components': () => ({ status: 200, body: { items: [] } }),
    'GET /api/v1/spaces/PTB/versions': () => ({ status: 200, body: { items: [] } }),
    'GET /api/v1/spaces/PTB/work-types': () => ({ status: 200, body: { items: [] } }),
    ...extra,
  });

describe('Activity', () => {
  it('merges comments and history under All, with tabs for each', async () => {
    mock();
    renderApp('/browse/PTB-1');
    const tabs = await screen.findByRole('tablist', { name: 'Activity' });
    expect(within(tabs).getAllByRole('tab').map((x) => x.textContent)).toEqual(['All', 'Comments', 'History', 'Work log']);
    expect(await screen.findByText(/Asha Rao changed status/)).toBeInTheDocument();
    expect(screen.getByText('Asha Rao created the work item')).toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);
  });

  it('adds a comment with the mentioned ids parsed from the body', async () => {
    const user = userEvent.setup();
    const { calls } = mock({ 'POST /api/v1/work-items/PTB-1/comments': () => ({ status: 201, body: comment }) });
    renderApp('/browse/PTB-1');
    await user.click(await screen.findByRole('tab', { name: 'Comments' }));
    await user.click(await screen.findByText('Add a comment…'));
    const box = await screen.findByRole('textbox', { name: 'Comment' });
    await user.type(box, 'Thanks');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.path.endsWith('/comments'))?.body).toMatchObject({ body: '<p>Thanks</p>', mentionedUserIds: [] }));
  });

  it('DEF-022: opening the comment editor puts the caret in it, and Save waits for some text', async () => {
    const user = userEvent.setup();
    mock();
    renderApp('/browse/PTB-1');
    await user.click(await screen.findByRole('tab', { name: 'Comments' }));
    await user.click(await screen.findByText('Add a comment…'));
    const box = await screen.findByRole('textbox', { name: 'Comment' });
    await waitFor(() => expect(box).toHaveFocus());
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.keyboard('Typed straight away');
    expect(box).toHaveTextContent('Typed straight away');
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
  });

  it('shows edited comments with Edit and Delete, deleting after confirming', async () => {
    const user = userEvent.setup();
    const { calls } = mock({ 'DELETE /api/v1/comments/11': () => ({ status: 204 }) });
    renderApp('/browse/PTB-1');
    await user.click(await screen.findByRole('tab', { name: 'Comments' }));
    expect(await screen.findByText('edited')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Delete this comment?' })).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE' && c.path === '/api/v1/comments/11')).toBe(true));
  });

  it('a viewer sees no comment editor, Edit or Delete', async () => {
    mock({
      'GET /api/v1/work-items/PTB-1': () => ({ status: 200, body: item({ permissions: { ...perms, comment: false, edit: false } }) }),
      'GET /api/v1/work-items/PTB-1/comments': () => ({ status: 200, body: { nextCursor: null, items: [{ ...comment, canEdit: false, canDelete: false }] } }),
    });
    renderApp('/browse/PTB-1');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('tab', { name: 'Comments' }));
    await screen.findByText('edited');
    expect(screen.queryByText('Add a comment…')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
  });
});

describe('links and attachments', () => {
  it('groups links by wording and adds one by key', async () => {
    const user = userEvent.setup();
    const linked = { id: 5, wording: 'blocks', item: { key: 'PTB-9', summary: 'Other', workType: task, status: { id: 1, name: 'To Do', category: 'todo', isFinal: false }, priority: null, assignee: null } };
    const { calls } = mock({ 'GET /api/v1/work-items/PTB-1/links': () => ({ status: 200, body: { items: [linked] } }), 'POST /api/v1/work-items/PTB-1/links': () => ({ status: 201, body: linked }), 'POST /api/v1/work-items/search': () => ({ status: 200, body: { total: 1, query: '', items: [{ key: 'PTB-2', summary: 'Second', spaceKey: 'PTB', spaceName: 'Portal', workType: task, status: { id: 1, name: 'To Do', category: 'todo', isFinal: false }, priority: null, assignee: null, dueDate: null, updatedAt: '' }] } }) });
    renderApp('/browse/PTB-1');
    const group = await screen.findByRole('group', { name: 'blocks' });
    expect(within(group).getByRole('link', { name: 'PTB-9' })).toHaveAttribute('href', '/browse/PTB-9');
    await user.click(screen.getAllByRole('button', { name: 'Link' })[0]);
    await user.click(await screen.findByRole('menuitem', { name: 'Work item' }));
    await user.click(await screen.findByRole('combobox', { name: /Work item key/ }));
    await user.click(await screen.findByRole('option', { name: /PTB-2 Second/ }));
    await user.click(within(screen.getByRole('region', { name: 'Linked work items' })).getByRole('button', { name: 'Link' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.path.endsWith('/links'))).toBe(true));
  });

  it('shows attachments and refuses a file over 10 MB', async () => {
    const user = userEvent.setup();
    mock({ 'GET /api/v1/work-items/PTB-1/attachments': () => ({ status: 200, body: { items: [{ id: 4, filename: 'notes.pdf', mimeType: 'application/pdf', sizeBytes: 2048, isImage: false, contentUrl: '/api/v1/attachments/4/content', uploadedBy: lead, canDelete: true, createdAt: '2026-10-30T10:00:00.000Z' }] } }) });
    renderApp('/browse/PTB-1');
    expect(await screen.findByText('Attachments (1)')).toBeInTheDocument();
    const big = new File([new ArrayBuffer(11 * 1024 * 1024)], 'huge.bin');
    await user.upload(screen.getByTestId('attach-input'), big);
    expect(await screen.findByText('huge.bin is over 10 MB. Choose a smaller file.')).toBeInTheDocument();
  });
});

describe('linked pages', () => {
  it('lists pages in a new tab, adds one, and refuses a non-http address', async () => {
    const user = userEvent.setup();
    const page = { id: 2, url: 'https://example.com/spec', title: 'Spec', rawTitle: 'Spec', addedBy: lead, createdAt: '' };
    const { calls } = mock({
      'GET /api/v1/work-items/PTB-1/page-links': () => ({ status: 200, body: { items: [page] } }),
      'POST /api/v1/work-items/PTB-1/page-links': () => ({ status: 201, body: page }),
    });
    renderApp('/browse/PTB-1');
    const link = await screen.findByRole('link', { name: 'Spec' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await user.click(screen.getAllByRole('button', { name: 'Link' })[0]);
    await user.click(await screen.findByRole('menuitem', { name: 'Web page' }));
    await user.type(await screen.findByLabelText(/^URL/), 'ftp://x');
    await user.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('Enter a web address starting with http:// or https://.')).toBeInTheDocument();
    await user.clear(screen.getByLabelText(/^URL/));
    await user.type(screen.getByLabelText(/^URL/), 'https://example.com/new');
    await user.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.path.endsWith('/page-links'))?.body).toMatchObject({ url: 'https://example.com/new', title: null }));
  });
});

describe('watchers and attachment preview', () => {
  it('the watcher count opens a list with Watch and Add watcher', async () => {
    const user = userEvent.setup();
    const { calls } = mock({
      'GET /api/v1/work-items/PTB-1/watchers': () => ({ status: 200, body: { items: [lead], count: 1, watching: false } }),
      'POST /api/v1/work-items/PTB-1/watchers': () => ({ status: 200, body: {} }),
    });
    renderApp('/browse/PTB-1');
    await user.click(await screen.findByRole('button', { name: 'Watchers: 0' }));
    expect((await screen.findAllByText('Asha Rao')).length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: 'Watch' }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.path.endsWith('/watchers'))).toBe(true));
    expect(screen.getByLabelText(/Add watcher/)).toBeInTheDocument();
  });

  it('an image attachment opens a preview with previous and next', async () => {
    const user = userEvent.setup();
    const att = (id: number, name: string) => ({ id, filename: name, mimeType: 'image/png', sizeBytes: 100, isImage: true, contentUrl: `/api/v1/attachments/${id}/content`, uploadedBy: lead, canDelete: false, createdAt: '2026-10-30T10:00:00.000Z' });
    mock({ 'GET /api/v1/work-items/PTB-1/attachments': () => ({ status: 200, body: { items: [att(1, 'a.png'), att(2, 'b.png')] } }) });
    renderApp('/browse/PTB-1');
    await user.click(await screen.findByRole('link', { name: 'Preview a.png' }));
    const dialog = await screen.findByRole('dialog', { name: 'a.png' });
    await user.click(within(dialog).getByRole('button', { name: 'Next image' }));
    expect(await screen.findByRole('dialog', { name: 'b.png' })).toBeInTheDocument();
  });
});

describe('notifications', () => {
  const notification = (over: object = {}) => ({ id: 1, tab: 'direct', event: 'mentioned', actor: lead, workItem: { key: 'PTB-1', summary: 'Fix login', workType: task }, excerpt: 'Hi @you', commentId: 11, status: null, assignee: null, fields: [], minutes: null, read: false, createdAt: '2026-10-30T10:00:00.000Z', ...over });
  it('shows the unread count on the bell, and the panel marks one and all as read', async () => {
    const user = userEvent.setup();
    const { calls } = mock({
      'GET /api/v1/notifications': () => ({ status: 200, body: { nextCursor: null, items: [notification()] } }),
      'POST /api/v1/notifications/1/read': () => ({ status: 204 }),
      'POST /api/v1/notifications/read-all': () => ({ status: 204 }),
    });
    renderApp('/for-you');
    await user.click(await screen.findByRole('button', { name: 'Notifications, 3 unread' }));
    const panel = await screen.findByRole('dialog');
    expect(await within(panel).findByText('Asha Rao mentioned you in PTB-1')).toBeInTheDocument();
    expect(within(panel).getByText('Hi @you')).toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Mark as read' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/api/v1/notifications/1/read')).toBe(true));
    await user.click(within(panel).getByRole('button', { name: 'Mark all as read' }));
    await waitFor(() => expect(calls.some((c) => c.path.endsWith('/read-all'))).toBe(true));
  });

  it('after Mark as read focus moves to the next row, then to the active tab', async () => {
    const user = userEvent.setup();
    mock({
      'GET /api/v1/notifications': () => ({ status: 200, body: { nextCursor: null, items: [notification({ id: 2 }), notification({ id: 1 })] } }),
      'POST /api/v1/notifications/1/read': () => ({ status: 204 }),
      'POST /api/v1/notifications/2/read': () => ({ status: 204 }),
    });
    renderApp('/for-you');
    await user.click(await screen.findByRole('button', { name: /^Notifications/ }));
    const panel = await screen.findByRole('dialog');
    const buttons = await within(panel).findAllByRole('button', { name: 'Mark as read' });
    await user.click(buttons[0]);
    await waitFor(() => expect(document.activeElement).toBe(buttons[1]));
    await user.click(buttons[1]);
    await waitFor(() => expect(document.activeElement).toBe(within(panel).getByRole('tab', { selected: true })));
  });

  it('has an empty state per tab', async () => {
    const user = userEvent.setup();
    mock({ 'GET /api/v1/notifications': () => ({ status: 200, body: { nextCursor: null, items: [] } }) });
    renderApp('/for-you');
    await user.click(await screen.findByRole('button', { name: /^Notifications/ }));
    expect(await screen.findByText('Mentions and work assigned to you show up here.')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /Watching/ }));
    expect(await screen.findByText('Changes to work items you watch show up here.')).toBeInTheDocument();
  });
});
