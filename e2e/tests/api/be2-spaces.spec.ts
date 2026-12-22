// BE-2: spaces, roles, permissions, visibility, archive and trash (SP-01 to SP-03, U-DIR, U-SET, US-06, US-07, P-14, P-39).
import { expect, test } from '@playwright/test';
import { admin, disposeAll, expectError, session, signInRequest } from '../../support/api';
import { check } from '../../support/openapi';
import { query } from '../../support/db';
import { createSpace, insertItem, member, person, roleId, spaceKey } from '../../support/spaces';

test.afterAll(disposeAll);

// The 11 permissions of US-07 and the default grants. The spec's table is not in the text documents the team may read
// (CLAUDE.md), so this is the matrix as documented in server/src/spaces/permissions.ts. P-93: Administrator no longer holds delete_items
// or edit_all_worklogs, as in Integra's Jira; the site admin does.
const MATRIX: Record<string, string[]> = {
  Administrator: ['browse_space', 'create_items', 'edit_items', 'assign_items', 'transition_items', 'manage_own_comments', 'log_work', 'manage_sprints', 'administer_space'],
  Member: ['browse_space', 'create_items', 'edit_items', 'assign_items', 'transition_items', 'manage_own_comments', 'log_work'],
  Viewer: ['browse_space'],
};

test.describe('SP-01 and SP-02 creating a space', () => {
  test('creates a board, default workflow, work types, priorities and a permission scheme; the lead becomes Administrator @SP-01 @SP-02', async () => {
    const lead = await person();
    const { key, body } = await createSpace(lead.id);
    expect(check(body, 'SpaceDto')).toEqual([]);
    expect(body.key).toBe(key);
    expect(body.boards).toHaveLength(1);
    expect(body.boards[0].type).toBe('kanban');
    const a = await admin();
    const types = (await (await a.get(`/api/v1/spaces/${key}/work-types`)).json()).items;
    expect(types.map((t: { name: string }) => t.name)).toEqual(['Epic', 'Story', 'Task', 'Bug', 'Sub-task']);
    expect(new Set(types.map((t: { workflowName: string }) => t.workflowName))).toEqual(new Set(['Default workflow']));
    const prios = (await (await a.get(`/api/v1/spaces/${key}/priorities`)).json()).items;
    expect(prios.map((p: { name: string }) => p.name)).toEqual(['Highest', 'High', 'Medium', 'Low', 'Lowest']);
    const roles = (await (await a.get(`/api/v1/spaces/${key}/roles`)).json()).items;
    expect(roles.map((r: { name: string }) => r.name)).toEqual(expect.arrayContaining(['Administrator', 'Member', 'Viewer']));
    const asLead = await (await lead.ctx.get(`/api/v1/spaces/${key}`)).json();
    expect(asLead.myRole).toBe('Administrator');
    expect(asLead.canAdminister).toBe(true);
    // P-22: the board has three columns To Do, In Progress, Done, each holding the status of the same name.
    const cols = await query<{ name: string; n: number }>(
      'SELECT c.name, cardinality(c.status_ids) n FROM board_columns c WHERE c.board_id = $1 ORDER BY c.position', [body.boards[0].id]);
    expect(cols).toEqual([{ name: 'To Do', n: 1 }, { name: 'In Progress', n: 1 }, { name: 'Done', n: 1 }]);
  });

  test('only site admins create spaces (A-03); the key is 2 to 10 uppercase letters and unique; unknown templates are refused @SP-01', async () => {
    const user = await person();
    await expectError(await user.ctx.post('/api/v1/spaces', { data: { template: 'kanban', name: 'X', key: 'NOPEA' } }), 403, 'FORBIDDEN');
    const a = await admin();
    for (const key of ['A', 'abc', 'TOOLONGKEYXX', 'AB1', 'A B']) {
      const body = await expectError(await a.post('/api/v1/spaces', { data: { template: 'kanban', name: 'X', key } }), 400);
      expect(body.fieldErrors.map((f) => f.field)).toContain('key');
    }
    expect((await a.post('/api/v1/spaces', { data: { template: 'scrum', name: 'Scrum X', key: spaceKey() } })).status(), 'Scrum is offered since BE-11').toBe(201);
    await expectError(await a.post('/api/v1/spaces', { data: { template: 'waterfall', name: 'X', key: spaceKey() } }), 400);
    const { key } = await createSpace();
    const dup = await expectError(await a.post('/api/v1/spaces', { data: { template: 'kanban', name: 'Again', key } }), 409, 'SPACE_KEY_TAKEN');
    expect(dup.fieldErrors.map((f) => f.field)).toContain('key');
  });

  test('every default role matches the permission table, for 11 permissions @US-07 @US-06', async () => {
    const { key } = await createSpace();
    const scheme = await (await (await admin()).get(`/api/v1/spaces/${key}/permissions`)).json();
    expect(scheme.permissions).toHaveLength(11);
    for (const [role, expected] of Object.entries(MATRIX)) {
      const p = await member(key, role, { pristine: true });
      const mine = (await (await p.ctx.get(`/api/v1/spaces/${key}`)).json()).myPermissions as string[];
      expect([...mine].sort(), role).toEqual([...expected].sort());
    }
  });

  test('the key can change only while the space has no items; settings pages need Administer space @U-SET', async () => {
    const lead = await person();
    const { key } = await createSpace(lead.id);
    const a = await admin();
    const next = spaceKey();
    expect((await a.patch(`/api/v1/spaces/${key}`, { data: { key: next } })).status()).toBe(200);
    await insertItem(next, 'Task', 'To Do');
    await expectError(await a.patch(`/api/v1/spaces/${next}`, { data: { key: spaceKey() } }), 409, 'SPACE_KEY_LOCKED');
    expect((await a.patch(`/api/v1/spaces/${next}`, { data: { name: 'Renamed' } })).status()).toBe(200);
    const viewer = await member(next, 'Viewer');
    for (const [method, path, data] of [
      ['PATCH', '', { name: 'No' }], ['POST', '/versions', { name: 'v1' }], ['POST', '/roles', { name: 'QA' }],
      ['POST', '/components', { name: 'API' }], ['GET', '/members'], ['GET', '/permissions'], ['GET', '/settings-summary'],
    ] as [string, string, object?][]) {
      await expectError(await viewer.ctx.fetch(`/api/v1/spaces/${next}${path}`, { method, data }), 403, 'FORBIDDEN');
    }
  });
});

test.describe('P-14 visibility and U-DIR directory', () => {
  test('a non-member gets 404 on the space and every page of it; site admins see everything @P-14', async () => {
    const { key } = await createSpace();
    const outsider = await person();
    for (const path of ['', '/roles', '/priorities', '/work-types', '/versions', '/components', '/members', '/permissions', '/settings-summary']) {
      await expectError(await outsider.ctx.get(`/api/v1/spaces/${key}${path}`), 404, 'NOT_FOUND');
    }
    await expectError(await outsider.ctx.patch(`/api/v1/spaces/${key}`, { data: { name: 'Hijack' } }), 404);
    await expectError(await outsider.ctx.get('/api/v1/user-lookup', { params: { spaceKey: key } }), 404);
    expect((await (await outsider.ctx.get('/api/v1/spaces', { params: { search: key } })).json()).items).toEqual([]);
    expect((await (await (await admin()).get('/api/v1/spaces', { params: { search: key } })).json()).items.map((s: { key: string }) => s.key)).toEqual([key]);
  });

  test('the directory lists only the caller\'s spaces; filter options come from visible spaces only @U-DIR @P-14', async () => {
    const lead = await person();
    const mine = await createSpace(lead.id);
    const other = await createSpace();
    const a = await admin();
    await a.patch(`/api/v1/spaces/${mine.key}`, { data: { category: 'Mine only' } });
    await a.patch(`/api/v1/spaces/${other.key}`, { data: { category: 'Hidden category' } });
    const list = await (await lead.ctx.get('/api/v1/spaces', { params: { limit: 200 } })).json();
    expect(check(list, 'SpaceListDto')).toEqual([]);
    const keys = list.items.map((s: { key: string }) => s.key);
    expect(keys).toContain(mine.key);
    expect(keys).not.toContain(other.key);
    const options = await (await lead.ctx.get('/api/v1/spaces/filter-options')).json();
    expect(options.categories).toEqual(['Mine only']);
    expect(options.leads.map((l: { id: number }) => l.id)).toEqual([lead.id]);
  });

  test('the directory searches by name and pages without repeats, sorted @U-DIR', async () => {
    const tag = `Dir${Date.now().toString(36)}`;
    const made: string[] = [];
    for (let i = 0; i < 5; i++) {
      const { key } = await createSpace(undefined, { name: `${tag} ${String.fromCharCode(97 + i)}` });
      made.push(key);
    }
    const a = await admin();
    const seen: string[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 10; page++) {
      const body = await (await a.get('/api/v1/spaces', { params: { search: `${tag} `, limit: 2, sort: 'name', dir: 'asc', ...(cursor ? { cursor } : {}) } })).json();
      seen.push(...body.items.map((s: { key: string }) => s.key));
      cursor = body.nextCursor ?? undefined;
      if (!cursor) break;
    }
    expect(seen).toEqual(made);
  });

  test('a member can see but not administer: 403 on admin actions, not 404 @US-07', async () => {
    const { key } = await createSpace();
    const dev = await member(key, 'Member');
    expect((await dev.ctx.get(`/api/v1/spaces/${key}`)).status()).toBe(200);
    await expectError(await dev.ctx.post(`/api/v1/spaces/${key}/versions`, { data: { name: 'v1' } }), 403, 'FORBIDDEN');
  });
});

test.describe('SP-03 archive and trash (P-39)', () => {
  test('only site admins archive; archived spaces are hidden from members, still open to their administrators read-only @SP-03 @P-39', async () => {
    const lead = await person();
    const { key } = await createSpace(lead.id);
    const dev = await member(key, 'Member');
    const a = await admin();
    await expectError(await lead.ctx.post(`/api/v1/spaces/${key}/archive`), 403, 'FORBIDDEN');
    await expectError(await dev.ctx.post(`/api/v1/spaces/${key}/archive`), 403, 'FORBIDDEN');
    expect((await a.post(`/api/v1/spaces/${key}/archive`)).status()).toBe(200);
    await expectError(await dev.ctx.get(`/api/v1/spaces/${key}`), 404, 'NOT_FOUND');
    expect((await (await dev.ctx.get('/api/v1/spaces', { params: { search: key } })).json()).items).toEqual([]);
    expect((await lead.ctx.get(`/api/v1/spaces/${key}`)).status(), 'the space admin still sees it').toBe(200);
    await expectError(await lead.ctx.patch(`/api/v1/spaces/${key}`, { data: { name: 'x' } }), 409, 'SPACE_ARCHIVED');
    expect((await (await a.get('/api/v1/spaces', { params: { state: 'archived', search: key } })).json()).items).toHaveLength(1);
    expect((await dev.ctx.get('/api/v1/spaces', { params: { state: 'archived' } })).status()).toBe(403);
    await expectError(await lead.ctx.post(`/api/v1/spaces/${key}/unarchive`), 403);
    expect((await a.post(`/api/v1/spaces/${key}/unarchive`)).status()).toBe(200);
    expect((await dev.ctx.get(`/api/v1/spaces/${key}`)).status()).toBe(200);
  });

  test('delete goes to the trash for 60 days, keeps the key reserved, and restores @SP-03 @P-39', async () => {
    const lead = await person();
    const { key } = await createSpace(lead.id);
    const a = await admin();
    await expectError(await lead.ctx.delete(`/api/v1/spaces/${key}`), 403, 'FORBIDDEN');
    expect((await a.delete(`/api/v1/spaces/${key}`)).status()).toBe(204);
    await expectError(await a.get(`/api/v1/spaces/${key}`), 404);
    const trash = (await (await a.get('/api/v1/spaces', { params: { state: 'trash', search: key } })).json()).items[0];
    expect(Date.parse(trash.purgeAt) - Date.parse(trash.deletedAt)).toBe(60 * 86_400_000);
    await expectError(await a.post('/api/v1/spaces', { data: { template: 'kanban', name: 'Same key', key } }), 409, 'SPACE_KEY_TAKEN');
    await expectError(await lead.ctx.post(`/api/v1/spaces/trash/${key}/restore`), 403);
    expect((await a.post(`/api/v1/spaces/trash/${key}/restore`)).status()).toBe(200);
    expect((await a.get(`/api/v1/spaces/${key}`)).status()).toBe(200);
    // Past 60 days the space can no longer be restored.
    await a.delete(`/api/v1/spaces/${key}`);
    await query("UPDATE spaces SET deleted_at = now() - interval '60 days 1 minute' WHERE key = $1", [key]);
    await expectError(await a.post(`/api/v1/spaces/trash/${key}/restore`), 404);
  });
});

test.describe('US-06 and US-07 roles, people, permissions', () => {
  test('custom roles start with no permissions, defaults are protected, deleting moves people @US-06', async () => {
    const { key } = await createSpace();
    const a = await admin();
    const qa = await (await a.post(`/api/v1/spaces/${key}/roles`, { data: { name: 'QA' } })).json();
    await expectError(await a.post(`/api/v1/spaces/${key}/roles`, { data: { name: 'qa' } }), 409, 'NAME_TAKEN');
    const tester = await member(key, 'QA');
    await expectError(await tester.ctx.get(`/api/v1/spaces/${key}`), 404); // no Browse yet, so invisible (P-14)
    const memberRole = await roleId(key, 'Member');
    await expectError(await a.patch(`/api/v1/spaces/${key}/roles/${memberRole}`, { data: { name: 'Dev' } }), 409, 'ROLE_PROTECTED');
    await expectError(await a.delete(`/api/v1/spaces/${key}/roles/${qa.id}`), 409, 'ROLE_IN_USE');
    expect((await a.delete(`/api/v1/spaces/${key}/roles/${qa.id}`, { params: { moveMembersTo: memberRole } })).status()).toBe(204);
    expect((await tester.ctx.get(`/api/v1/spaces/${key}`)).status()).toBe(200);
  });

  test('a matrix change applies at once; Administer space stays on Administrator @US-07', async () => {
    const { key } = await createSpace();
    const a = await admin();
    const viewer = await member(key, 'Viewer');
    const scheme = await (await a.get(`/api/v1/spaces/${key}/permissions`)).json();
    const viewerRole = scheme.roles.find((r: { name: string }) => r.name === 'Viewer').id;
    const noAdmin = scheme.grants.map((g: { permission: string; roleIds: number[] }) => (g.permission === 'administer_space' ? { ...g, roleIds: [] } : g));
    const refused = await expectError(await a.put(`/api/v1/spaces/${key}/permissions`, { data: { grants: noAdmin } }), 400);
    expect(refused.fieldErrors[0].message).toContain('Administer space');
    const noBrowse = scheme.grants.map((g: { permission: string; roleIds: number[] }) =>
      g.permission === 'browse_space' ? { ...g, roleIds: g.roleIds.filter((r) => r !== viewerRole) } : g);
    expect((await a.put(`/api/v1/spaces/${key}/permissions`, { data: { grants: noBrowse } })).status()).toBe(200);
    await expectError(await viewer.ctx.get(`/api/v1/spaces/${key}`), 404);
    const rows = await query("SELECT 1 FROM audit_log WHERE action = 'space.permissions_update'");
    expect(rows.length).toBeGreaterThan(0);
  });

  test('people: the last Administrator stays unless a site admin acts; deactivated users cannot be added; no duplicates @US-06', async () => {
    const lead = await person();
    const { key } = await createSpace(lead.id);
    const a = await admin();
    const people = (await (await lead.ctx.get(`/api/v1/spaces/${key}/members`)).json()).items;
    expect(people).toHaveLength(1);
    expect(people[0].roleName).toBe('Administrator');
    await expectError(await lead.ctx.delete(`/api/v1/spaces/${key}/members/${lead.id}`), 409, 'LAST_SPACE_ADMIN');
    await expectError(await lead.ctx.patch(`/api/v1/spaces/${key}/members/${lead.id}`, { data: { roleId: await roleId(key, 'Member') } }), 409, 'LAST_SPACE_ADMIN');
    const gone = await person();
    await a.post(`/api/v1/users/${gone.id}/deactivate`);
    expect((await lead.ctx.post(`/api/v1/spaces/${key}/members`, { data: { userIds: [gone.id] } })).status()).toBe(400);
    const dev = await person();
    expect((await lead.ctx.post(`/api/v1/spaces/${key}/members`, { data: { userIds: [dev.id] } })).status()).toBe(204);
    expect((await lead.ctx.post(`/api/v1/spaces/${key}/members`, { data: { userIds: [dev.id] } })).status()).toBe(400);
    const lookup = (await (await dev.ctx.get('/api/v1/user-lookup', { params: { spaceKey: key } })).json()).items.map((u: { id: number }) => u.id);
    expect(lookup.sort()).toEqual([lead.id, dev.id].sort());
    expect((await a.delete(`/api/v1/spaces/${key}/members/${lead.id}`)).status(), 'a site admin may remove the last one').toBe(204);
  });

  test('a deactivated lead cannot be chosen; a new lead becomes Administrator @SP-02', async () => {
    const { key } = await createSpace();
    const a = await admin();
    const gone = await person();
    await a.post(`/api/v1/users/${gone.id}/deactivate`);
    await expectError(await a.patch(`/api/v1/spaces/${key}`, { data: { leadId: gone.id } }), 400, 'USER_NOT_ASSIGNABLE');
    const lead = await person();
    expect((await a.patch(`/api/v1/spaces/${key}`, { data: { leadId: lead.id } })).status()).toBe(200);
    expect((await (await lead.ctx.get(`/api/v1/spaces/${key}`)).json()).myRole).toBe('Administrator');
  });
});

test.describe('U-SET priorities, work types, fields, versions, components', () => {
  test('priorities: default and last one kept, reorder validated, delete moves items @U-SET', async () => {
    const { key } = await createSpace();
    const a = await admin();
    const list = (await (await a.get(`/api/v1/spaces/${key}/priorities`)).json()).items as { id: number; name: string; isDefault: boolean }[];
    const medium = list.find((p) => p.isDefault)!;
    expect(medium.name).toBe('Medium');
    const reversed = [...list].reverse().map((p) => p.id);
    const order = await (await a.put(`/api/v1/spaces/${key}/priorities/order`, { data: { ids: reversed } })).json();
    expect(order.items.map((p: { id: number }) => p.id)).toEqual(reversed);
    expect((await a.put(`/api/v1/spaces/${key}/priorities/order`, { data: { ids: reversed.slice(1) } })).status()).toBe(400);
    const high = list.find((p) => p.name === 'High')!;
    expect((await a.delete(`/api/v1/spaces/${key}/priorities/${high.id}`, { params: { moveItemsTo: medium.id } })).status()).toBe(204);
    const dflt = await a.delete(`/api/v1/spaces/${key}/priorities/${medium.id}`, { params: { moveItemsTo: list[0].id } });
    expect(dflt.status(), 'the default priority cannot be deleted').toBeGreaterThanOrEqual(400);
  });

  test('work types: add a level-0 type, Epic and Sub-task protected, in-use types need a destination @WI-01 @U-SET', async () => {
    const { key } = await createSpace();
    const a = await admin();
    const dev = await (await a.post(`/api/v1/spaces/${key}/work-types`, { data: { name: 'Dev Task', icon: 'code', color: 'devTask' } })).json();
    const types = (await (await a.get(`/api/v1/spaces/${key}/work-types`)).json()).items as { id: number; name: string }[];
    const epic = types.find((t) => t.name === 'Epic')!;
    const task = types.find((t) => t.name === 'Task')!;
    await expectError(await a.post(`/api/v1/spaces/${key}/work-types/${epic.id}/remove`, { data: {} }), 409, 'WORK_TYPE_PROTECTED');
    const item = await insertItem(key, 'Dev Task', 'To Do');
    await expectError(await a.post(`/api/v1/spaces/${key}/work-types/${dev.id}/remove`, { data: {} }), 409, 'WORK_TYPE_IN_USE');
    expect((await a.post(`/api/v1/spaces/${key}/work-types/${dev.id}/remove`, { data: { moveItemsTo: task.id } })).status()).toBe(204);
    const [row] = await query<{ type_id: number }>('SELECT type_id FROM work_items WHERE id = $1', [item.id]);
    expect(row.type_id).toBe(task.id);
  });

  test('screens: Summary, Work type and Status are always shown and required; Status and Resolution are never required @U-SET', async () => {
    const { key } = await createSpace();
    const a = await admin();
    const story = (await (await a.get(`/api/v1/spaces/${key}/work-types`)).json()).items.find((t: { name: string }) => t.name === 'Story');
    const fields = (await (await a.get(`/api/v1/spaces/${key}/work-types/${story.id}/fields`)).json()).items as { field: string; required: boolean }[];
    for (const f of ['summary', 'work_type', 'status']) expect(fields.find((x) => x.field === f)?.required ?? true).toBe(true);
    const base = fields.filter((f) => ['summary', 'work_type', 'status'].includes(f.field)).map((f) => ({ field: f.field, required: f.required }));
    expect((await a.put(`/api/v1/spaces/${key}/work-types/${story.id}/fields`, { data: { fields: base.slice(1) } })).status()).toBe(400);
    expect((await a.put(`/api/v1/spaces/${key}/work-types/${story.id}/fields`, { data: { fields: [...base, { field: 'resolution', required: true }] } })).status()).toBe(400);
    const saved = await a.put(`/api/v1/spaces/${key}/work-types/${story.id}/fields`, { data: { fields: [...base, { field: 'due_date', required: true }] } });
    expect(saved.status(), await saved.text()).toBe(200);
  });

  test('versions: validated dates, unique names ignoring case, release, delete @U-SET', async () => {
    const { key } = await createSpace();
    const a = await admin();
    const v = await (await a.post(`/api/v1/spaces/${key}/versions`, { data: { name: 'v1.0', startDate: '2026-11-01', releaseDate: '2026-11-30' } })).json();
    expect((await a.post(`/api/v1/spaces/${key}/versions`, { data: { name: 'bad', startDate: '2026-12-01', releaseDate: '2026-11-01' } })).status()).toBe(400);
    expect((await a.post(`/api/v1/spaces/${key}/versions`, { data: { name: 'V1.0' } })).status()).toBe(409);
    const released = await (await a.patch(`/api/v1/spaces/${key}/versions/${v.id}`, { data: { status: 'released' } })).json();
    expect(released.status).toBe('released');
    expect((await a.delete(`/api/v1/spaces/${key}/versions/${v.id}`)).status()).toBe(204);
  });

  test('components: lead and default assignee, unique names @U-SET', async () => {
    const lead = await person();
    const { key } = await createSpace();
    const a = await admin();
    await a.post(`/api/v1/spaces/${key}/members`, { data: { userIds: [lead.id] } });
    const c = await (await a.post(`/api/v1/spaces/${key}/components`, { data: { name: 'API', leadId: lead.id, defaultAssignee: 'component_lead' } })).json();
    expect(c.defaultAssignee).toBe('component_lead');
    expect((await a.post(`/api/v1/spaces/${key}/components`, { data: { name: 'api' } })).status()).toBe(409);
    const cleared = await (await a.patch(`/api/v1/spaces/${key}/components/${c.id}`, { data: { leadId: null, defaultAssignee: 'unassigned' } })).json();
    expect(cleared.lead).toBeNull();
  });
});
