import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PERMISSIONS } from '../src/spaces/permissions';
import { SpacesService } from '../src/spaces/spaces.service';
import { Agent, createHarness } from './helpers/harness';

type H = Awaited<ReturnType<typeof createHarness>>;

// US-07, as printed in the spec, with P-93: like Integra's Jira, the default Administrator role does not delete work items or edit other
// people's work logs. Site admins do.
const SPEC_MATRIX: Record<string, string[]> = {
  Administrator: PERMISSIONS.filter((p) => !['delete_items', 'edit_all_worklogs'].includes(p)),
  Member: ['browse_space', 'create_items', 'edit_items', 'assign_items', 'transition_items', 'manage_own_comments', 'log_work'],
  Viewer: ['browse_space'],
};

describe('spaces and space settings (BE-2)', () => {
  let h: H;
  let admin: { id: number; agent: Agent };

  beforeAll(async () => {
    h = await createHarness();
    admin = await h.person('admin');
  });
  afterAll(() => h.app.close());

  async function space(lead?: number) {
    const key = h.spaceKey();
    const res = await admin.agent.post('/api/v1/spaces').send({ template: 'kanban', name: `Space ${key}`, key, ...(lead ? { leadId: lead } : {}) }).expect(201);
    return { key, id: res.body.id as number, body: res.body };
  }

  async function roleId(key: string, name: string): Promise<number> {
    const res = await admin.agent.get(`/api/v1/spaces/${key}/roles`).expect(200);
    return res.body.items.find((r: { name: string }) => r.name === name).id;
  }

  async function member(key: string, roleName: string) {
    const p = await h.person();
    const role = await roleId(key, roleName);
    await admin.agent.post(`/api/v1/spaces/${key}/members`).send({ userIds: [p.id], roleId: role }).expect(204);
    return p;
  }

  describe('creating (SP-01, SP-02, A-03)', () => {
    it('creates the board, default workflow, work types, priorities and permission scheme', async () => {
      const lead = await h.person();
      const { key, body } = await space(lead.id);
      expect(body).toMatchObject({ key, icon: 'folder-kanban', defaultAssignee: 'unassigned', keyEditable: true, lead: { id: lead.id } });
      expect(body.boards).toEqual([{ id: expect.any(Number), name: `${key} board`, type: 'kanban' }]);

      const columns = await h.db
        .selectFrom('board_columns as c')
        .select(['c.name', 'c.status_ids'])
        .where('c.board_id', '=', body.boards[0].id)
        .orderBy('c.position')
        .execute();
      const statuses = await h.db.selectFrom('statuses').select(['id', 'name']).where('created_by', 'is', null).orderBy('id').execute();
      // P-22: three columns, each holding the status of the same name.
      expect(columns).toEqual(statuses.map((s) => ({ name: s.name, status_ids: [s.id] })));

      const types = (await admin.agent.get(`/api/v1/spaces/${key}/work-types`).expect(200)).body.items;
      expect(types.map((t: { name: string; level: number }) => [t.name, t.level])).toEqual([['Epic', 1], ['Story', 0], ['Task', 0], ['Bug', 0], ['Sub-task', -1]]);
      expect(new Set(types.map((t: { workflowName: string }) => t.workflowName))).toEqual(new Set(['Default workflow']));

      const priorities = (await admin.agent.get(`/api/v1/spaces/${key}/priorities`).expect(200)).body.items;
      expect(priorities.map((p: { name: string }) => p.name)).toEqual(['Highest', 'High', 'Medium', 'Low', 'Lowest']);
      expect(priorities.find((p: { isDefault: boolean }) => p.isDefault).name).toBe('Medium');

      // The lead is an Administrator of the new space.
      const asLead = (await lead.agent.get(`/api/v1/spaces/${key}`).expect(200)).body;
      expect(asLead).toMatchObject({ myRole: 'Administrator', canAdminister: true });
    });

    it('matches the spec permission table for each default role (US-07)', async () => {
      const { key } = await space();
      for (const [role, expected] of Object.entries(SPEC_MATRIX)) {
        const p = await member(key, role);
        const res = await p.agent.get(`/api/v1/spaces/${key}`).expect(200);
        expect(res.body.myPermissions, role).toEqual(expected);
      }
      const scheme = (await admin.agent.get(`/api/v1/spaces/${key}/permissions`).expect(200)).body;
      expect(scheme.permissions).toHaveLength(11);
      expect(scheme.defaults.manage_sprints).toEqual(['Administrator']);
    });

    it('P-93: a site admin deletes, archives and corrects other people\'s work; a space Administrator does not', async () => {
      const { key } = await space();
      const boss = await member(key, 'Administrator');
      const dev = await member(key, 'Member');
      const item = await h.item(key, 'Task', 'To Do', { reporter_id: dev.id });
      const keyOf = item.key;

      // The Administrator role has neither permission, in this space and in the scheme's defaults.
      const scheme = (await admin.agent.get(`/api/v1/spaces/${key}/permissions`).expect(200)).body;
      expect(scheme.grants.find((g: { permission: string }) => g.permission === 'delete_items').roleIds).toEqual([]);
      expect(scheme.grants.find((g: { permission: string }) => g.permission === 'edit_all_worklogs').roleIds).toEqual([]);

      const comment = (await dev.agent.post(`/api/v1/work-items/${keyOf}/comments`).send({ body: '<p>Mine</p>' }).expect(201)).body;
      const log = (await dev.agent.post(`/api/v1/work-items/${keyOf}/worklogs`).send({ timeSpent: '1h', startedAt: new Date(Date.now() - 3600_000).toISOString() }).expect(201)).body.workLog;

      // A space Administrator can run the space but not tidy up other people's work.
      expect((await boss.agent.get(`/api/v1/work-items/${keyOf}`).expect(200)).body.permissions.delete).toBe(false);
      await boss.agent.post(`/api/v1/work-items/${keyOf}/archive`).expect(403);
      await boss.agent.delete(`/api/v1/comments/${comment.id}`).expect(403);
      await boss.agent.delete(`/api/v1/worklogs/${log.id}`).expect(403);
      const file = (await dev.agent.post(`/api/v1/work-items/${keyOf}/attachments`).attach('file', Buffer.from('hello'), { filename: 'a.txt', contentType: 'text/plain' }).expect(201)).body;
      await boss.agent.delete(`/api/v1/attachments/${file.id}`).expect(403);

      // A site admin with no role in the space can.
      expect((await admin.agent.get(`/api/v1/work-items/${keyOf}`).expect(200)).body.permissions.delete).toBe(true);
      await admin.agent.delete(`/api/v1/worklogs/${log.id}`).expect(204);
      await admin.agent.delete(`/api/v1/comments/${comment.id}`).expect(204);
      await admin.agent.delete(`/api/v1/attachments/${file.id}`).expect(204);
      await admin.agent.post(`/api/v1/work-items/${keyOf}/archive`).expect(200);
    });

    it('is for site admins only, validates the key, and refuses a taken one', async () => {
      const user = await h.person();
      await user.agent.post('/api/v1/spaces').send({ template: 'kanban', name: 'X', key: 'NOPE' }).expect(403);
      for (const key of ['A', 'abc', 'TOOLONGKEYXX', 'AB1']) {
        const res = await admin.agent.post('/api/v1/spaces').send({ template: 'kanban', name: 'X', key }).expect(400);
        expect(res.body.fieldErrors[0].field).toBe('key');
      }
      await admin.agent.post('/api/v1/spaces').send({ template: 'bogus', name: 'X', key: 'SCRUMX' }).expect(400);
      const { key } = await space();
      const dup = await admin.agent.post('/api/v1/spaces').send({ template: 'kanban', name: 'X', key }).expect(409);
      expect(dup.body).toMatchObject({ code: 'SPACE_KEY_TAKEN', fieldErrors: [{ field: 'key' }] });
    });
  });

  describe('visibility (P-14)', () => {
    it('hides a space from non-members as not found, everywhere', async () => {
      const { key } = await space();
      const outsider = await h.person();
      for (const path of ['', '/roles', '/priorities', '/work-types', '/versions', '/components', '/members', '/permissions', '/settings-summary']) {
        const res = await outsider.agent.get(`/api/v1/spaces/${key}${path}`).expect(404);
        expect(res.body.code).toBe('NOT_FOUND');
      }
      await outsider.agent.patch(`/api/v1/spaces/${key}`).send({ name: 'Hijack' }).expect(404);
      await outsider.agent.get('/api/v1/user-lookup').query({ spaceKey: key }).expect(404);
      const list = (await outsider.agent.get('/api/v1/spaces').query({ search: key }).expect(200)).body.items;
      expect(list).toEqual([]);
    });

    it('lists only the caller\'s spaces, and all for site admins; filter options follow', async () => {
      const lead = await h.person(undefined, 'Zed Lead');
      const mine = await space(lead.id);
      await admin.agent.patch(`/api/v1/spaces/${mine.key}`).send({ category: 'Mine only' }).expect(200);
      const other = await space();
      await admin.agent.patch(`/api/v1/spaces/${other.key}`).send({ category: 'Hidden category' }).expect(200);

      const keys = (await lead.agent.get('/api/v1/spaces').query({ limit: 200 }).expect(200)).body.items.map((s: { key: string }) => s.key);
      expect(keys).toContain(mine.key);
      expect(keys).not.toContain(other.key);
      const options = (await lead.agent.get('/api/v1/spaces/filter-options').expect(200)).body;
      expect(options.categories).toEqual(['Mine only']);
      expect(options.leads.map((l: { id: number }) => l.id)).toEqual([lead.id]);

      const all = (await admin.agent.get('/api/v1/spaces').query({ limit: 200 }).expect(200)).body.items.map((s: { key: string }) => s.key);
      expect(all).toEqual(expect.arrayContaining([mine.key, other.key]));
      expect((await admin.agent.get('/api/v1/spaces/filter-options')).body.categories).toEqual(expect.arrayContaining(['Mine only', 'Hidden category']));
    });

    it('lets members see but not administer; 403 rather than 404', async () => {
      const { key } = await space();
      const viewer = await member(key, 'Viewer');
      await viewer.agent.get(`/api/v1/spaces/${key}/work-types`).expect(200);
      for (const call of [
        () => viewer.agent.patch(`/api/v1/spaces/${key}`).send({ name: 'No' }),
        () => viewer.agent.get(`/api/v1/spaces/${key}/members`),
        () => viewer.agent.get(`/api/v1/spaces/${key}/permissions`),
        () => viewer.agent.post(`/api/v1/spaces/${key}/versions`).send({ name: 'v1' }),
        () => viewer.agent.post(`/api/v1/spaces/${key}/roles`).send({ name: 'QA' }),
      ]) {
        const res = await call().expect(403);
        expect(res.body.code).toBe('FORBIDDEN');
      }
    });

    it('pages and sorts the directory', async () => {
      const tag = h.spaceKey().slice(0, 4);
      const created: string[] = [];
      for (const n of ['b', 'A', 'c']) {
        const key = `${tag}${n.toUpperCase()}${h.spaceKey().slice(-3)}`.slice(0, 10);
        await admin.agent.post('/api/v1/spaces').send({ template: 'kanban', name: `${tag} ${n}`, key }).expect(201);
        created.push(key);
      }
      const seen: string[] = [];
      let cursor: string | null = null;
      do {
        const res: { body: { items: { name: string }[]; nextCursor: string | null } } = await admin.agent
          .get('/api/v1/spaces')
          .query({ search: `${tag} `, limit: 2, sort: 'name', dir: 'desc', ...(cursor ? { cursor } : {}) })
          .expect(200);
        seen.push(...res.body.items.map((s) => s.name.slice(-1)));
        cursor = res.body.nextCursor;
      } while (cursor);
      expect(seen).toEqual(['c', 'b', 'A']);
    });
  });

  describe('archive and trash (SP-03, Q5)', () => {
    it('archives: hidden from members, read-only for administrators, site admins only', async () => {
      const lead = await h.person();
      const { key } = await space(lead.id);
      const dev = await member(key, 'Member');
      await lead.agent.post(`/api/v1/spaces/${key}/archive`).expect(403);
      await admin.agent.post(`/api/v1/spaces/${key}/archive`).expect(200);

      await dev.agent.get(`/api/v1/spaces/${key}`).expect(404);
      expect((await dev.agent.get('/api/v1/spaces').query({ search: key })).body.items).toEqual([]);
      await lead.agent.get(`/api/v1/spaces/${key}`).expect(200);
      expect((await lead.agent.patch(`/api/v1/spaces/${key}`).send({ name: 'x' }).expect(409)).body.code).toBe('SPACE_ARCHIVED');
      await dev.agent.get('/api/v1/spaces').query({ state: 'archived' }).expect(403);
      expect((await admin.agent.get('/api/v1/spaces').query({ state: 'archived', search: key })).body.items).toHaveLength(1);

      await admin.agent.post(`/api/v1/spaces/${key}/unarchive`).expect(200);
      await dev.agent.get(`/api/v1/spaces/${key}`).expect(200);
    });

    it('trashes, restores, and purges after 60 days with everything in it', async () => {
      const { key, id } = await space();
      const item = await h.item(key, 'Task', 'To Do');
      await admin.agent.delete(`/api/v1/spaces/${key}`).expect(204);
      await admin.agent.get(`/api/v1/spaces/${key}`).expect(404);
      const trash = (await admin.agent.get('/api/v1/spaces').query({ state: 'trash', search: key }).expect(200)).body.items[0];
      expect(new Date(trash.purgeAt).getTime() - new Date(trash.deletedAt).getTime()).toBe(60 * 86_400_000);
      await admin.agent.post('/api/v1/spaces').send({ template: 'kanban', name: 'Same key', key }).expect(409);

      await admin.agent.post(`/api/v1/spaces/trash/${key}/restore`).expect(200);
      await admin.agent.get(`/api/v1/spaces/${key}`).expect(200);

      await admin.agent.delete(`/api/v1/spaces/${key}`).expect(204);
      await h.db.updateTable('spaces').set({ deleted_at: sql<Date>`now() - interval '60 days 1 minute'` }).where('id', '=', id).execute();
      await admin.agent.post(`/api/v1/spaces/trash/${key}/restore`).expect(404);
      expect(await h.app.get(SpacesService).purgeExpired()).toContain(key);
      expect(await h.db.selectFrom('spaces').select('id').where('id', '=', id).execute()).toEqual([]);
      expect(await h.db.selectFrom('work_items').select('id').where('id', '=', item.id).execute()).toEqual([]);
    });
  });

  describe('details', () => {
    it('allows a key change until items exist, keeping the board filter in step', async () => {
      const { key, id } = await space();
      const next = h.spaceKey();
      await admin.agent.patch(`/api/v1/spaces/${key}`).send({ key: next, description: 'About', icon: 'rocket', defaultAssignee: 'lead' }).expect(200);
      const board = await h.db.selectFrom('boards').select('filter_query').where('space_id', '=', id).executeTakeFirstOrThrow();
      expect(board.filter_query).toBe(`space = ${next} ORDER BY Rank ASC`);
      await h.item(next, 'Task', 'To Do');
      const res = await admin.agent.patch(`/api/v1/spaces/${next}`).send({ key: h.spaceKey() }).expect(409);
      expect(res.body.code).toBe('SPACE_KEY_LOCKED');
      expect((await admin.agent.get(`/api/v1/spaces/${next}`)).body.keyEditable).toBe(false);
    });

    it('needs an active lead, and makes a new lead an Administrator', async () => {
      const { key } = await space();
      const gone = await h.person();
      await h.db.updateTable('users').set({ active: false }).where('id', '=', gone.id).execute();
      expect((await admin.agent.patch(`/api/v1/spaces/${key}`).send({ leadId: gone.id }).expect(400)).body.code).toBe('USER_NOT_ASSIGNABLE');
      const lead = await h.person();
      await admin.agent.patch(`/api/v1/spaces/${key}`).send({ leadId: lead.id }).expect(200);
      expect((await lead.agent.get(`/api/v1/spaces/${key}`)).body.myRole).toBe('Administrator');
    });
  });

  describe('roles, people, permissions (US-06, US-07)', () => {
    it('adds custom roles with no permissions, protects the defaults, and moves people on delete', async () => {
      const { key } = await space();
      const qa = (await admin.agent.post(`/api/v1/spaces/${key}/roles`).send({ name: 'QA' }).expect(201)).body;
      expect((await admin.agent.post(`/api/v1/spaces/${key}/roles`).send({ name: 'qa' }).expect(409)).body.code).toBe('NAME_TAKEN');
      const tester = await member(key, 'QA');
      // No permissions, not even Browse: invisible until granted.
      await tester.agent.get(`/api/v1/spaces/${key}`).expect(404);

      const memberRole = await roleId(key, 'Member');
      expect((await admin.agent.patch(`/api/v1/spaces/${key}/roles/${memberRole}`).send({ name: 'Dev' }).expect(409)).body.code).toBe('ROLE_PROTECTED');
      expect((await admin.agent.delete(`/api/v1/spaces/${key}/roles/${qa.id}`).expect(409)).body.code).toBe('ROLE_IN_USE');
      await admin.agent.delete(`/api/v1/spaces/${key}/roles/${qa.id}`).query({ moveMembersTo: memberRole }).expect(204);
      await tester.agent.get(`/api/v1/spaces/${key}`).expect(200);
      // The name is free again once deleted.
      await admin.agent.post(`/api/v1/spaces/${key}/roles`).send({ name: 'QA' }).expect(201);
    });

    it('applies a matrix change at once, and keeps Administer space on Administrator', async () => {
      const { key } = await space();
      const viewer = await member(key, 'Viewer');
      const scheme = (await admin.agent.get(`/api/v1/spaces/${key}/permissions`)).body;
      const viewerRole = scheme.roles.find((r: { name: string }) => r.name === 'Viewer').id;
      const adminRole = scheme.roles.find((r: { name: string }) => r.name === 'Administrator').id;

      const without = scheme.grants.map((g: { permission: string; roleIds: number[] }) => (g.permission === 'administer_space' ? { ...g, roleIds: [] } : g));
      expect((await admin.agent.put(`/api/v1/spaces/${key}/permissions`).send({ grants: without }).expect(400)).body.fieldErrors[0].message).toContain('Administer space');

      const noBrowse = scheme.grants.map((g: { permission: string; roleIds: number[] }) =>
        g.permission === 'browse_space' ? { ...g, roleIds: g.roleIds.filter((r) => r !== viewerRole) } : g,
      );
      await admin.agent.put(`/api/v1/spaces/${key}/permissions`).send({ grants: noBrowse }).expect(200);
      await viewer.agent.get(`/api/v1/spaces/${key}`).expect(404);
      expect(adminRole).toBeGreaterThan(0);
      const audit = await h.db.selectFrom('audit_log').select('action').where('action', '=', 'space.permissions_update').execute();
      expect(audit.length).toBeGreaterThan(0);
    });

    it('manages people, keeps the last Administrator unless a site admin acts, and refuses deactivated users', async () => {
      const lead = await h.person();
      const { key } = await space(lead.id);
      const people = (await lead.agent.get(`/api/v1/spaces/${key}/members`).expect(200)).body.items;
      expect(people).toEqual([{ user: expect.objectContaining({ id: lead.id }), email: expect.stringContaining('@'), roleId: expect.any(Number), roleName: 'Administrator' }]);

      const res = await lead.agent.delete(`/api/v1/spaces/${key}/members/${lead.id}`).expect(409);
      expect(res.body.code).toBe('LAST_SPACE_ADMIN');
      const memberRole = await roleId(key, 'Member');
      await lead.agent.patch(`/api/v1/spaces/${key}/members/${lead.id}`).send({ roleId: memberRole }).expect(409);

      const gone = await h.person();
      await h.db.updateTable('users').set({ active: false }).where('id', '=', gone.id).execute();
      await lead.agent.post(`/api/v1/spaces/${key}/members`).send({ userIds: [gone.id] }).expect(400);
      const dev = await h.person();
      await lead.agent.post(`/api/v1/spaces/${key}/members`).send({ userIds: [dev.id] }).expect(204);
      await lead.agent.post(`/api/v1/spaces/${key}/members`).send({ userIds: [dev.id] }).expect(400);
      expect((await dev.agent.get(`/api/v1/spaces/${key}`)).body.myRole).toBe('Member');

      const lookup = (await dev.agent.get('/api/v1/user-lookup').query({ spaceKey: key }).expect(200)).body.items.map((u: { id: number }) => u.id);
      expect(lookup.sort()).toEqual([lead.id, dev.id].sort());

      await admin.agent.delete(`/api/v1/spaces/${key}/members/${lead.id}`).expect(204);
    });
  });

  describe('priorities, work types, fields', () => {
    it('keeps the default and the last priority, moves items off a deleted one, and reorders', async () => {
      const { key } = await space();
      const list = (await admin.agent.get(`/api/v1/spaces/${key}/priorities`)).body.items;
      const medium = list.find((p: { name: string }) => p.name === 'Medium');
      const high = list.find((p: { name: string }) => p.name === 'High');
      expect((await admin.agent.delete(`/api/v1/spaces/${key}/priorities/${medium.id}`).expect(409)).body.code).toBe('PRIORITY_IS_DEFAULT');

      const item = await h.item(key, 'Task', 'To Do', { priority_id: high.id });
      expect((await admin.agent.delete(`/api/v1/spaces/${key}/priorities/${high.id}`).expect(409)).body.code).toBe('PRIORITY_IN_USE');
      await admin.agent.delete(`/api/v1/spaces/${key}/priorities/${high.id}`).query({ moveItemsTo: medium.id }).expect(204);
      const moved = await h.db.selectFrom('work_items').select('priority_id').where('id', '=', item.id).executeTakeFirstOrThrow();
      expect(moved.priority_id).toBe(medium.id);
      const history = await h.db.selectFrom('history').select(['field', 'old_value', 'new_value']).where('work_item_id', '=', item.id).execute();
      expect(history).toEqual([{ field: 'priority', old_value: 'High', new_value: 'Medium' }]);

      const ids = (await admin.agent.get(`/api/v1/spaces/${key}/priorities`)).body.items.map((p: { id: number }) => p.id).reverse();
      const reordered = (await admin.agent.put(`/api/v1/spaces/${key}/priorities/order`).send({ ids }).expect(200)).body.items.map((p: { id: number }) => p.id);
      expect(reordered).toEqual(ids);
      await admin.agent.put(`/api/v1/spaces/${key}/priorities/order`).send({ ids: ids.slice(1) }).expect(400);
    });

    it('adds level-0 types, protects Epic and Sub-task, and moves items off a removed type', async () => {
      const { key } = await space();
      const dev = (await admin.agent.post(`/api/v1/spaces/${key}/work-types`).send({ name: 'Dev Task', icon: 'code', color: 'devTask' }).expect(201)).body;
      expect(dev).toMatchObject({ level: 0, workflowName: 'Default workflow', isProtected: false });
      const types = (await admin.agent.get(`/api/v1/spaces/${key}/work-types`)).body.items;
      const epic = types.find((t: { name: string }) => t.name === 'Epic');
      const task = types.find((t: { name: string }) => t.name === 'Task');
      expect((await admin.agent.post(`/api/v1/spaces/${key}/work-types/${epic.id}/remove`).send({}).expect(409)).body.code).toBe('WORK_TYPE_PROTECTED');

      const item = await h.item(key, 'Dev Task', 'In Progress');
      expect((await admin.agent.post(`/api/v1/spaces/${key}/work-types/${dev.id}/remove`).send({}).expect(409)).body.code).toBe('WORK_TYPE_IN_USE');
      const impact = (await admin.agent.post(`/api/v1/spaces/${key}/work-types/${dev.id}/remove/impact`).send({ moveItemsTo: task.id }).expect(200)).body;
      expect(impact.requiredMappings).toEqual([]);
      await admin.agent.post(`/api/v1/spaces/${key}/work-types/${dev.id}/remove`).send({ moveItemsTo: task.id }).expect(204);
      const row = await h.db.selectFrom('work_items').select('type_id').where('id', '=', item.id).executeTakeFirstOrThrow();
      expect(row.type_id).toBe(task.id);
    });

    it('keeps Summary, Work type and Status shown and required, and never requires Status or Resolution', async () => {
      const { key } = await space();
      const story = (await admin.agent.get(`/api/v1/spaces/${key}/work-types`)).body.items.find((t: { name: string }) => t.name === 'Story');
      const fields = (await admin.agent.get(`/api/v1/spaces/${key}/work-types/${story.id}/fields`).expect(200)).body.items;
      expect(fields.slice(0, 3)).toEqual([
        { field: 'summary', shown: true, required: true, locked: true, canRequire: true },
        { field: 'work_type', shown: true, required: true, locked: true, canRequire: true },
        { field: 'status', shown: true, required: true, locked: true, canRequire: false },
      ]);
      const base = [{ field: 'summary', required: true }, { field: 'work_type', required: true }, { field: 'status', required: true }];
      await admin.agent.put(`/api/v1/spaces/${key}/work-types/${story.id}/fields`).send({ fields: base.slice(1) }).expect(400);
      await admin.agent.put(`/api/v1/spaces/${key}/work-types/${story.id}/fields`).send({ fields: [...base, { field: 'resolution', required: true }] }).expect(400);
      const saved = (await admin.agent.put(`/api/v1/spaces/${key}/work-types/${story.id}/fields`).send({ fields: [...base, { field: 'due_date', required: true }, { field: 'priority', required: false }] }).expect(200)).body.items;
      expect(saved.filter((f: { shown: boolean }) => f.shown).map((f: { field: string; required: boolean }) => [f.field, f.required])).toEqual([
        ['summary', true], ['work_type', true], ['status', true], ['due_date', true], ['priority', false],
      ]);
    });
  });

  describe('versions and components', () => {
    it('manages versions; deleting one takes it off items', async () => {
      const { key } = await space();
      const v = (await admin.agent.post(`/api/v1/spaces/${key}/versions`).send({ name: 'v1.0', startDate: '2026-11-01', releaseDate: '2026-11-30' }).expect(201)).body;
      expect(v).toMatchObject({ status: 'unreleased', startDate: '2026-11-01', releaseDate: '2026-11-30', itemCount: 0 });
      await admin.agent.post(`/api/v1/spaces/${key}/versions`).send({ name: 'bad', startDate: '2026-12-01', releaseDate: '2026-11-01' }).expect(400);
      await admin.agent.post(`/api/v1/spaces/${key}/versions`).send({ name: 'V1.0' }).expect(409);
      const item = await h.item(key, 'Task', 'To Do');
      await h.db.insertInto('item_versions').values({ work_item_id: item.id, version_id: v.id, kind: 'fix' }).execute();
      expect((await admin.agent.patch(`/api/v1/spaces/${key}/versions/${v.id}`).send({ status: 'released' }).expect(200)).body).toMatchObject({ status: 'released', itemCount: 1 });
      await admin.agent.delete(`/api/v1/spaces/${key}/versions/${v.id}`).expect(204);
      expect(await h.db.selectFrom('item_versions').select('version_id').where('work_item_id', '=', item.id).execute()).toEqual([]);
      expect((await admin.agent.get(`/api/v1/spaces/${key}/versions`)).body.items).toEqual([]);
    });

    it('manages components with a lead and default assignee', async () => {
      const { key } = await space();
      const lead = await h.person();
      const c = (await admin.agent.post(`/api/v1/spaces/${key}/components`).send({ name: 'API', leadId: lead.id, defaultAssignee: 'component_lead' }).expect(201)).body;
      expect(c).toMatchObject({ name: 'API', lead: { id: lead.id }, defaultAssignee: 'component_lead', itemCount: 0 });
      expect((await admin.agent.patch(`/api/v1/spaces/${key}/components/${c.id}`).send({ leadId: null, defaultAssignee: 'unassigned' }).expect(200)).body).toMatchObject({ lead: null, defaultAssignee: 'unassigned' });
      await admin.agent.delete(`/api/v1/spaces/${key}/components/${c.id}`).expect(204);
      const summary = (await admin.agent.get(`/api/v1/spaces/${key}/settings-summary`).expect(200)).body;
      expect(summary).toMatchObject({ componentCount: 0, unreleasedVersionCount: 0, nextReleaseDate: null });
      expect(summary.roles.map((r: { name: string }) => r.name)).toEqual(['Administrator', 'Member', 'Viewer']);
    });
  });
});
