import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axeViolations } from '../../test/axe';
import { error, fakeApi, userFixture } from '../../test/fakeApi';
import { renderApp } from '../../test/renderApp';

afterEach(() => vi.unstubAllGlobals());
beforeEach(() => localStorage.clear());
const admin = { ...userFixture, siteRole: 'admin', passwordChangeRequired: null };
const member = { ...userFixture, passwordChangeRequired: null };
const lead = { id: 7, username: 'asha.rao', displayName: 'Asha Rao', avatarUrl: null, initials: 'AR', active: true };
const opt = (id: number, name: string, itemCount = 0, disabled = false) => ({ id, name, disabled, itemCount });
const field = (over: object = {}) => ({ id: 12, name: 'Team', type: 'select', description: null, options: [opt(1, 'Red', 3), opt(2, 'Blue')], spaceKeys: ['PTB'], itemCount: 3, createdAt: '2026-10-01T00:00:00.000Z', ...over });
type Routes = Record<string, (r: Request, b: unknown) => { status: number; body?: unknown }>;
const mock = (me: object, extra: Routes = {}) =>
  fakeApi({
    'GET /api/v1/settings/public': () => ({ status: 200, body: { productName: 'iJIRA' } }),
    'GET /api/v1/me': () => ({ status: 200, body: me }),
    'GET /api/v1/spaces': () => ({ status: 200, body: { nextCursor: null, items: [{ id: 1, key: 'PTB', name: 'Portal', icon: 'rocket', lead, canAdminister: false, myPermissions: ['create_items'], boards: [], archivedAt: null, deletedAt: null, purgeAt: null }] } }),
    'GET /api/v1/custom-fields': () => ({ status: 200, body: { nextCursor: null, items: [field(), field({ id: 13, name: 'Points', type: 'number', options: [], spaceKeys: [], itemCount: 0 })] } }),
    ...extra,
  });

describe('custom fields admin (/settings/custom-fields)', () => {
  it('lists fields with their type and use, and has no accessibility violations', async () => {
    mock(admin);
    renderApp('/settings/custom-fields');
    const table = await screen.findByRole('table', { name: 'Custom fields' });
    expect(await within(table).findByText('Team')).toBeInTheDocument();
    expect(within(table).getByText('Select (single)')).toBeInTheDocument();
    expect(within(table).getByText('1 space')).toBeInTheDocument();
    expect(within(table).getByText('Not used')).toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);
  });

  it('is for site admins only', async () => {
    mock(member, { 'GET /api/v1/custom-fields': () => error(403, 'FORBIDDEN') });
    renderApp('/settings/custom-fields');
    expect(await screen.findByRole('heading', { name: "You don't have access" })).toBeInTheDocument();
  });

  it('creates a select field with its options in order, and shows a taken name', async () => {
    const user = userEvent.setup();
    let taken = true;
    const { calls } = mock(admin, { 'POST /api/v1/custom-fields': () => (taken ? error(409, 'NAME_TAKEN') : { status: 201, body: field() }) });
    renderApp('/settings/custom-fields');
    await user.click(await screen.findByRole('button', { name: 'Create field' }));
    const dialog = await screen.findByRole('dialog', { name: 'Create field' });
    await user.type(within(dialog).getByLabelText(/^Name/), 'Team');
    await user.click(within(dialog).getByRole('combobox', { name: /^Type/ }));
    await user.click(await screen.findByRole('option', { name: 'Select (single)' }));
    await user.type(await within(dialog).findByRole('textbox', { name: 'Option 1' }), 'Red{Enter}');
    await user.type(await within(dialog).findByRole('textbox', { name: 'Option 2' }), 'Blue');
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));
    expect(await within(dialog).findByText('A field with this name already exists.')).toBeInTheDocument();
    taken = false;
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(calls.filter((c) => c.method === 'POST' && c.path === '/api/v1/custom-fields').at(-1)?.body).toEqual({ name: 'Team', type: 'select', description: null, options: ['Red', 'Blue'] }));
  });

  it('an option in use cannot be deleted, only disabled; the whole list is saved with ids', async () => {
    const user = userEvent.setup();
    const { calls } = mock(admin, { 'PATCH /api/v1/custom-fields/12': () => ({ status: 200, body: field() }) });
    renderApp('/settings/custom-fields');
    await user.click(await screen.findByRole('button', { name: 'Actions for Team' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit field' });
    expect(within(dialog).getByRole('combobox', { name: /^Type/ })).toBeDisabled();
    expect(within(dialog).getByText('In use by 3 work items. Disable it instead.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Actions for Red' }));
    expect(screen.queryByRole('menuitem', { name: 'Delete' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('menuitem', { name: 'Disable' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({ options: [{ id: 1, name: 'Red', disabled: true }, { id: 2, name: 'Blue', disabled: false }] }));
  });

  it('options have a drag handle and Move up/down buttons, and moving saves the new order', async () => {
    const user = userEvent.setup();
    const { calls } = mock(admin, { 'PATCH /api/v1/custom-fields/12': () => ({ status: 200, body: field() }) });
    renderApp('/settings/custom-fields');
    await user.click(await screen.findByRole('button', { name: 'Actions for Team' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit field' });
    expect(within(dialog).getByRole('button', { name: 'Drag Red to reorder' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Move Red down' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect((calls.find((c) => c.method === 'PATCH')?.body as { options: Array<{ id: number }> }).options.map((o) => o.id)).toEqual([2, 1]));
  });

  it('contexts: lists where a field applies and adds one for chosen work types', async () => {
    const user = userEvent.setup();
    const { calls } = mock(admin, {
      'GET /api/v1/custom-fields/12/contexts': () => ({ status: 200, body: { items: [{ id: 1, spaceKey: 'PTB', spaceName: 'Portal', workTypeId: null, workTypeName: null, defaultValue: 2 }] } }),
      'GET /api/v1/spaces/PTB/work-types': () => ({ status: 200, body: { items: [{ id: 2, name: 'Task', icon: 'check', color: 'task', level: 0, workflowId: 1, workflowName: 'W', descriptionTemplate: null, fieldCount: 5, isProtected: false }] } }),
      'POST /api/v1/custom-fields/12/contexts': () => ({ status: 201, body: { items: [] } }),
    });
    renderApp('/settings/custom-fields');
    await user.click(await screen.findByRole('button', { name: 'Actions for Team' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Contexts' }));
    const panel = await screen.findByRole('dialog', { name: 'Team: contexts' });
    const table = await within(panel).findByRole('table');
    expect(within(table).getByText('All work types')).toBeInTheDocument();
    expect(within(table).getByText('Blue')).toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Add context' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add context' });
    await user.click(within(dialog).getByRole('combobox', { name: /^Space/ }));
    await user.click(await screen.findByRole('option', { name: 'Portal (PTB)' }));
    await user.click(within(dialog).getByRole('combobox', { name: 'Work types' }));
    await user.click(await screen.findByRole('option', { name: 'Task' }));
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.path.endsWith('/contexts'))?.body).toEqual({ spaceKey: 'PTB', workTypeIds: [2] }));
  });

  it('deleting a field used as an estimate names the boards', async () => {
    const user = userEvent.setup();
    mock(admin, { 'DELETE /api/v1/custom-fields/12': () => ({ status: 409, body: { code: 'FIELD_IN_USE_AS_ESTIMATE', message: 'x', fieldErrors: [], details: { boards: ['Delivery board'] } } }) });
    renderApp('/settings/custom-fields');
    await user.click(await screen.findByRole('button', { name: 'Actions for Team' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete Team?' });
    expect(within(confirm).getByText(/disappears from 1 spaces and its values on 3 work items/)).toBeInTheDocument();
    await user.click(within(confirm).getByRole('button', { name: 'Delete field' }));
    const blocked = await screen.findByRole('dialog', { name: "Can't delete Team" });
    expect(within(blocked).getByText(/Delivery board use it for estimates/)).toBeInTheDocument();
  });
});

describe('custom fields on a work item', () => {
  const task = { id: 2, name: 'Task', icon: 'check', color: 'task', level: 0 };
  const perms = { edit: true, assign: true, transition: true, delete: true, create: true, comment: true, administer: false };
  const cf = (over: object) => ({ fieldId: 20, name: 'Customer', type: 'text', description: null, required: false, options: [], value: null, display: null, ...over });
  const item = (customFields: object[]) => ({
    id: 1, key: 'PTB-1', movedFrom: null, spaceKey: 'PTB', spaceName: 'Portal', summary: 'Fix login', description: '<p>x</p>', workType: task,
    status: { id: 1, name: 'To Do', category: 'todo', isFinal: false }, resolution: null, priority: null, assignee: null, reporter: lead, parent: null,
    labels: [], components: [], fixVersions: [], affectsVersions: [], customFields, dueDate: null, startDate: null, storyPoints: null, originalEstimateMinutes: null, remainingEstimateMinutes: null,
    timeSpentMinutes: 0, flagged: false, rank: '0|a', childProgress: { total: 0, done: 0 }, watcherCount: 1, watching: false, archived: false, archivedAt: null, archivedBy: null,
    permissions: perms, createdAt: '2026-10-01T00:00:00.000Z', createdBy: lead, updatedAt: '2026-10-01T00:00:00.000Z', resolvedAt: null,
  });
  const base = (fields: object[], extra: Routes = {}) => mock(member, {
    'GET /api/v1/work-items/PTB-1': () => ({ status: 200, body: item(fields) }),
    'GET /api/v1/work-items/PTB-1/transitions': () => ({ status: 200, body: { items: [] } }),
    'GET /api/v1/work-items/PTB-1/children': () => ({ status: 200, body: { nextCursor: null, items: [], progress: { total: 0, done: 0 } } }),
    'GET /api/v1/spaces/PTB/priorities': () => ({ status: 200, body: { items: [] } }),
    'GET /api/v1/spaces/PTB/components': () => ({ status: 200, body: { items: [] } }),
    'GET /api/v1/spaces/PTB/versions': () => ({ status: 200, body: { items: [] } }),
    'GET /api/v1/spaces/PTB/work-types': () => ({ status: 200, body: { items: [] } }),
    'GET /api/v1/user-lookup': () => ({ status: 200, body: { nextCursor: null, items: [lead] } }),
    ...extra,
  });

  it('a required field sits in Details and says Required until set; the others are under More fields', async () => {
    const user = userEvent.setup();
    const { calls } = base([cf({ required: true }), cf({ fieldId: 21, name: 'Link', type: 'url', value: 'https://example.com', display: 'https://example.com' })], {
      'PATCH /api/v1/work-items/PTB-1': () => ({ status: 200, body: item([cf({ required: true, value: 'ACME', display: 'ACME' })]) }),
    });
    renderApp('/browse/PTB-1');
    const required = await screen.findByRole('button', { name: /Customer/ });
    expect(required).toHaveTextContent('Required');
    const more = screen.getByText('More fields').closest('details') as HTMLElement;
    expect(within(more).queryByText('Customer')).not.toBeInTheDocument();
    expect(within(more).getByRole('link', { name: 'Open Link in a new tab' })).toHaveAttribute('rel', 'noopener noreferrer');
    await user.click(required);
    await user.type(await screen.findByLabelText(/^Customer/), 'ACME{Enter}');
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ customFields: { 20: 'ACME' } }));
  });

  it('refuses to clear a required field, and a web address that is not http(s)', async () => {
    const user = userEvent.setup();
    const { calls } = base([cf({ required: true, value: 'ACME', display: 'ACME' }), cf({ fieldId: 21, name: 'Link', type: 'url' })]);
    renderApp('/browse/PTB-1');
    await user.click(await screen.findByRole('button', { name: /Customer/ }));
    await user.clear(await screen.findByLabelText(/^Customer/));
    await user.keyboard('{Enter}');
    expect(await screen.findByText('Customer is required.')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(screen.getByText('More fields'));
    await user.click(await screen.findByRole('button', { name: /^Link:\s*Add/ }));
    await user.type(await screen.findByRole('textbox', { name: 'Link' }), 'ftp://x{Enter}');
    expect(await screen.findByText('Enter a web address starting with http:// or https://.')).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
  });

  it('a checkbox saves on click and a number sends a number', async () => {
    const user = userEvent.setup();
    const fields = [cf({ fieldId: 30, name: 'Reviewed', type: 'checkbox', value: false, display: 'No' }), cf({ fieldId: 31, name: 'Effort', type: 'number' })];
    const { calls } = base(fields, { 'PATCH /api/v1/work-items/PTB-1': () => ({ status: 200, body: item(fields) }) });
    renderApp('/browse/PTB-1');
    await user.click(await screen.findByText('More fields'));
    await user.click(await screen.findByRole('switch', { name: 'Reviewed' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ customFields: { 30: true } }));
    await user.click(await screen.findByRole('button', { name: /Effort/ }));
    await user.type(await screen.findByLabelText('Effort'), '2.5{Enter}');
    await waitFor(() => expect(calls.filter((c) => c.method === 'PATCH').at(-1)?.body).toEqual({ customFields: { 31: 2.5 } }));
  });
});

describe('custom fields in the create dialog', () => {
  const task = { id: 2, name: 'Task', icon: 'check', color: 'task', level: 0 };
  const typeField = (over: object) => ({ fieldId: 20, name: 'Customer', type: 'text', description: null, options: [], shown: true, required: true, canRequire: true, defaultValue: null, ...over });
  const base = (fields: object[], extra: Routes = {}) => mock(member, {
    'GET /api/v1/spaces/PTB/priorities': () => ({ status: 200, body: { items: [{ id: 1, name: 'Medium', icon: 'equal', isDefault: true }] } }),
    'GET /api/v1/spaces/PTB/components': () => ({ status: 200, body: { items: [] } }),
    'GET /api/v1/spaces/PTB/versions': () => ({ status: 200, body: { items: [] } }),
    'GET /api/v1/spaces/PTB/work-types': () => ({ status: 200, body: { items: [{ ...task, workflowId: 1, workflowName: 'W', descriptionTemplate: null, fieldCount: 5, isProtected: false }] } }),
    'GET /api/v1/spaces/PTB/work-types/2/custom-fields': () => ({ status: 200, body: { items: fields } }),
    'GET /api/v1/user-lookup': () => ({ status: 200, body: { nextCursor: null, items: [lead] } }),
    ...extra,
  });

  it('asks for a required field, prefills defaults, and sends the values by field id', async () => {
    const user = userEvent.setup();
    const { calls } = base([typeField({}), typeField({ fieldId: 21, name: 'Region', required: false, defaultValue: 'EU' })], {
      'POST /api/v1/spaces/PTB/work-items': () => ({ status: 201, body: { key: 'PTB-11' } }),
    });
    renderApp('/for-you');
    await user.click(await screen.findByRole('button', { name: 'Create' }));
    const dialog = await screen.findByRole('dialog', { name: 'Create work item' });
    expect(await within(dialog).findByLabelText('Region')).toHaveValue('EU');
    await user.type(within(dialog).getByLabelText(/^Summary/), 'Brand new');
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));
    expect(await within(dialog).findByText('Enter a value for Customer.')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/^Customer/), 'ACME');
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.path.endsWith('/work-items'))?.body).toMatchObject({ customFields: { 20: 'ACME', 21: 'EU' } }));
  });
});

describe('custom fields as search columns', () => {
  it('any signed-in person can add a custom field column from the lookup, and the search asks for it', async () => {
    const user = userEvent.setup();
    const row = { key: 'PTB-1', summary: 'Fix', spaceKey: 'PTB', spaceName: 'Portal', workType: { id: 2, name: 'Task', icon: 'check', color: 'task', level: 0 }, status: { id: 1, name: 'To Do', category: 'todo', isFinal: false }, priority: null, assignee: null, dueDate: null, updatedAt: '2026-10-01T00:00:00.000Z', viewedAt: null, custom: { 12: { value: 1, display: 'Red' } }, reporter: null, resolution: null, createdAt: '2026-10-01T00:00:00.000Z', resolvedAt: null, labels: [], sprint: null, parentKey: null, canEdit: false, canAssign: false, canTransition: false, canDelete: false };
    const { calls } = mock(member, {
      'GET /api/v1/custom-fields/lookup': () => ({ status: 200, body: { items: [{ id: 12, name: 'Team', type: 'select' }] } }),
      'GET /api/v1/iql/metadata': () => ({ status: 200, body: { fields: [], functions: [], keywords: [] } }),
      'POST /api/v1/iql/validate': () => ({ status: 200, body: { valid: true, errors: [] } }),
      'POST /api/v1/work-items/search': () => ({ status: 200, body: { total: 1, query: '', items: [row] } }),
    });
    renderApp('/search');
    await user.click(await screen.findByRole('button', { name: 'Columns' }));
    await user.click(await screen.findByRole('checkbox', { name: 'Team' }));
    expect(await screen.findByText('Red')).toBeInTheDocument();
    await waitFor(() => expect(calls.filter((c) => c.path === '/api/v1/work-items/search').at(-1)?.body).toMatchObject({ customFieldIds: [12] }));
  });
});
