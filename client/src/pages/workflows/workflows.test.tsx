import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { axeViolations } from '../../test/axe';
import { error, fakeApi, userFixture } from '../../test/fakeApi';
import { renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());
const admin = { ...userFixture, siteRole: 'admin', passwordChangeRequired: null };
const usage = (over: object = {}) => ({ itemCount: 0, workflowCount: 0, workflowNames: [], transitionsSettingResolution: 0, ...over });
const statuses = [
  { id: 1, name: 'To Do', category: 'todo', isFinal: false, usage: usage({ workflowCount: 1, workflowNames: ['Default workflow'], itemCount: 5 }) },
  { id: 2, name: 'In Progress', category: 'in_progress', isFinal: false, usage: usage({ workflowCount: 1 }) },
  { id: 3, name: 'Done', category: 'done', isFinal: true, usage: usage({ workflowCount: 1, itemCount: 7 }) },
];
type Routes = Record<string, (r: Request, b: unknown) => { status: number; body?: unknown }>;
const mock = (me: object, extra: Routes = {}) =>
  fakeApi({
    'GET /api/v1/settings/public': () => ({ status: 200, body: { productName: 'iJIRA' } }),
    'GET /api/v1/me': () => ({ status: 200, body: me }),
    'GET /api/v1/spaces': () => ({ status: 200, body: { nextCursor: null, items: [] } }),
    'GET /api/v1/statuses': () => ({ status: 200, body: { nextCursor: null, items: statuses } }),
    ...extra,
  });

describe('status admin (/settings/statuses)', () => {
  it('lists statuses; Final toggle only on Done rows', async () => {
    mock(admin);
    renderApp('/settings/statuses');
    const table = await screen.findByRole('table', { name: 'Statuses' });
    expect(await within(table).findByRole('switch', { name: 'Done is final' })).toBeChecked();
    expect(within(table).queryByRole('switch', { name: 'To Do is final' })).not.toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);
  });

  it('unmarking final confirms with the item count, and warns when it is the last final', async () => {
    const user = userEvent.setup();
    const { calls } = mock(admin, {
      'GET /api/v1/statuses/3/usage': () => ({ status: 200, body: usage({ itemCount: 7, transitionsSettingResolution: 2 }) }),
      'PATCH /api/v1/statuses/3': () => ({ status: 200, body: { id: 3, name: 'Done', category: 'done', isFinal: false } }),
    });
    renderApp('/settings/statuses');
    await user.click(await screen.findByRole('switch', { name: 'Done is final' }));
    const dialog = await screen.findByRole('dialog', { name: 'Remove final from Done?' });
    expect(await within(dialog).findByText(/7 work items in Done lose their resolution/)).toBeInTheDocument();
    expect(within(dialog).getByText(/No status will be final/)).toBeInTheDocument();
    expect(within(dialog).getByText(/2 transitions set a resolution here/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Remove final' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ isFinal: false }));
  });

  it('delete of a used status explains instead of deleting', async () => {
    const user = userEvent.setup();
    mock(admin);
    renderApp('/settings/statuses');
    await user.click(await screen.findByRole('button', { name: 'Actions for To Do' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete To Do?' });
    expect(within(dialog).getByText(/used by 1 workflows and 5 work items/)).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });

  it('creating requires a category, and Create another keeps the dialog open', async () => {
    const user = userEvent.setup();
    const { calls } = mock(admin, { 'POST /api/v1/statuses': (_r, b) => ({ status: 201, body: { id: 9, ...(b as object) } }) });
    renderApp('/settings/statuses');
    await user.click(await screen.findByRole('button', { name: 'Create status' }));
    const dialog = await screen.findByRole('dialog', { name: 'Create status' });
    await user.type(within(dialog).getByLabelText(/^Name/), 'Review');
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));
    expect(await within(dialog).findByText('Choose a category')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('radio', { name: /In Progress/ }));
    await user.click(within(dialog).getByRole('checkbox', { name: 'Create another' }));
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ name: 'Review', category: 'in_progress', isFinal: false }));
    expect(screen.getByRole('dialog', { name: 'Create status' })).toBeInTheDocument();
    expect(within(screen.getByRole('dialog')).getByLabelText(/^Name/)).toHaveValue('');
  });

  it('denies non-admins', async () => {
    mock({ ...userFixture, passwordChangeRequired: null }, { 'GET /api/v1/statuses': () => error(403, 'FORBIDDEN') });
    renderApp('/settings/statuses');
    expect(await screen.findByText(/Ask a site admin for access/)).toBeInTheDocument();
  });
});

const published = {
  statuses: [
    { id: 1, name: 'To Do', category: 'todo', isFinal: false, isInitial: true, layoutX: null, layoutY: null },
    { id: 2, name: 'Done', category: 'done', isFinal: true, isInitial: false, layoutX: null, layoutY: null },
  ],
  transitions: [{ id: 10, fromStatusId: 1, toStatusId: 2, name: 'Finish', conditions: {}, validators: {}, postFunctions: {} }],
};
const workflow = (over: object = {}) => ({
  id: 5, name: 'Team flow', description: null, isTemplate: false, version: 3, hasDraft: false, statusCount: 2, spaceCount: 1, workTypeCount: 1,
  updatedAt: '2026-10-01T00:00:00.000Z', published, draft: null, usedBy: [], canEdit: true, ...over,
});

describe('workflow list and editor', () => {
  it('lists workflows with the locked default and its state', async () => {
    mock(admin, { 'GET /api/v1/workflows': () => ({ status: 200, body: { nextCursor: null, items: [{ ...workflow(), id: 1, name: 'Default workflow', isTemplate: true }, { ...workflow({ hasDraft: true }) }] } }) });
    renderApp('/settings/workflows');
    const table = await screen.findByRole('table', { name: 'Workflows' });
    expect(await within(table).findByRole('img', { name: 'Default workflow, read-only' })).toBeInTheDocument();
    expect(within(table).getByText('Draft changes')).toBeInTheDocument();
  });

  it('the default workflow is read-only with a Copy button', async () => {
    mock(admin, { 'GET /api/v1/workflows/1': () => ({ status: 200, body: workflow({ id: 1, name: 'Default workflow', isTemplate: true }) }) });
    renderApp('/settings/workflows/1');
    expect(await screen.findByText('This is the default for new spaces. Copy it to make changes.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add status' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Publish' })).not.toBeInTheDocument();
  });

  it('blocks publishing a draft with unreachable statuses, naming them', async () => {
    mock(admin, {
      'GET /api/v1/workflows/5': () => ({
        status: 200,
        body: workflow({ hasDraft: true, draft: { ...published, transitions: [], baseVersion: 3, stale: false, updatedAt: '2026-10-02T00:00:00.000Z', updatedBy: null } }),
      }),
    });
    renderApp('/settings/workflows/5');
    expect(await screen.findByText('Done can\'t be reached.')).toBeInTheDocument();
    expect(screen.getByText('Fix these before publishing')).toBeInTheDocument();
  });

  it('adding a transition saves the whole draft against the published version', async () => {
    const user = userEvent.setup();
    const { calls } = mock(admin, {
      'GET /api/v1/workflows/5': () => ({ status: 200, body: workflow() }),
      'PUT /api/v1/workflows/5/draft': () => ({ status: 200, body: workflow() }),
    });
    renderApp('/settings/workflows/5');
    await user.click(await screen.findByRole('button', { name: 'Add transition' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add transition' });
    await user.click(within(dialog).getByRole('combobox', { name: /From/ }));
    await user.click(await screen.findByRole('option', { name: 'Done' }));
    await user.click(within(dialog).getByRole('combobox', { name: /To/ }));
    await user.click(await screen.findByRole('option', { name: 'To Do' }));
    expect(within(dialog).getByLabelText(/^Name/)).toHaveValue('To Do');
    await user.click(within(dialog).getByRole('button', { name: 'Add transition' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')).toBeTruthy());
    const body = calls.find((c) => c.method === 'PUT')?.body as { baseVersion: number; transitions: unknown[] };
    expect(body.baseVersion).toBe(3);
    expect(body.transitions).toHaveLength(2);
  });

  it('publishing with items to move opens the mapping, which needs every choice', async () => {
    const user = userEvent.setup();
    const { calls } = mock(admin, {
      'GET /api/v1/workflows/5': () => ({ status: 200, body: workflow({ hasDraft: true, draft: { ...published, baseVersion: 3, stale: false, updatedAt: '2026-10-02T00:00:00.000Z', updatedBy: null } }) }),
      'POST /api/v1/workflows/5/draft/impact': () => ({ status: 200, body: { requiredMappings: [{ statusId: 9, statusName: 'Review', statusIsFinal: false, workTypeId: 4, workTypeName: 'Story', spaceKey: 'PTB', itemCount: 6 }], boards: [] } }),
      'POST /api/v1/workflows/5/publish': () => ({ status: 200, body: workflow() }),
    });
    renderApp('/settings/workflows/5');
    await user.click(await screen.findByRole('button', { name: 'Publish' }));
    const dialog = await screen.findByRole('dialog', { name: 'Publish Team flow: move work items' });
    expect(within(dialog).getByText(/6 work items are in statuses that won't exist/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Move 6 and publish' }));
    expect(await within(dialog).findByText('Choose a status')).toBeInTheDocument();
    expect(calls.some((c) => c.path.endsWith('/publish'))).toBe(false);
    await user.click(within(dialog).getByRole('combobox', { name: /New status for Review, Story/ }));
    await user.click(await screen.findByRole('option', { name: 'Done' }));
    expect(within(dialog).getByText('These get the resolution Done, dated now.') ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Move 6 and publish' }));
    await waitFor(() => expect(calls.find((c) => c.path.endsWith('/publish'))?.body).toEqual({ mappings: [{ fromStatusId: 9, workTypeId: 4, toStatusId: 2, itemCount: 6 }] }));
  });

  it('DEF-005: ordinary users get the no-access page for statuses, and a read-only workflow list with no Create (PO accepted)', async () => {
    mock({ ...userFixture, passwordChangeRequired: null }, { 'GET /api/v1/workflows': () => ({ status: 200, body: { nextCursor: null, items: [{ ...workflow(), id: 1, name: 'Default workflow', isTemplate: true }] } }) });
    const first = renderApp('/settings/statuses');
    expect(await screen.findByText(/Ask a site admin for access/)).toBeInTheDocument();
    first.unmount();
    renderApp('/settings/workflows');
    expect(await screen.findByRole('table', { name: 'Workflows' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create workflow' })).not.toBeInTheDocument();
  });
});

