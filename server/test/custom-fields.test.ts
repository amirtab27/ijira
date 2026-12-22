import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Agent, createHarness } from './helpers/harness';

type H = Awaited<ReturnType<typeof createHarness>>;
type Person = { id: number; agent: Agent };
type Field = { id: number; name: string; type: string; options: { id: number; name: string; disabled: boolean; itemCount: number }[] };

describe('custom fields (BE-10, WI-03)', () => {
  let h: H;
  let admin: Person;
  let counter = 0;
  const stamp = Date.now().toString(36);
  const fname = (base: string) => `${base} ${stamp}${++counter}`;

  beforeAll(async () => {
    h = await createHarness();
    admin = await h.person('admin');
  });
  afterAll(() => h.app.close());

  async function space(template: 'kanban' | 'scrum' = 'scrum') {
    const key = h.spaceKey();
    await admin.agent.post('/api/v1/spaces').send({ template, name: key, key }).expect(201);
    await h.legacyAdministrator(admin.agent, key);
    const roles = (await admin.agent.get(`/api/v1/spaces/${key}/roles`)).body.items as { id: number; name: string }[];
    const join = async (role: string): Promise<Person> => {
      const p = await h.person();
      await admin.agent.post(`/api/v1/spaces/${key}/members`).send({ userIds: [p.id], roleId: roles.find((r) => r.name === role)!.id }).expect(204);
      return p;
    };
    const boss = await join('Administrator');
    const dev = await join('Member');
    const viewer = await join('Viewer');
    const types = Object.fromEntries(((await admin.agent.get(`/api/v1/spaces/${key}/work-types`)).body.items as { id: number; name: string }[]).map((t) => [t.name, t.id]));
    const boardId = (await admin.agent.get(`/api/v1/spaces/${key}`)).body.boards[0].id as number;
    const create = (who: Person, type: string, extra: Record<string, unknown> = {}) => who.agent.post(`/api/v1/spaces/${key}/work-items`).send({ workTypeId: types[type], summary: `${type} ${++counter}`, ...extra });
    return { key, boss, dev, viewer, types, boardId, create };
  }
  const field = async (body: Record<string, unknown>) => (await admin.agent.post('/api/v1/custom-fields').send(body).expect(201)).body as Field;
  const context = (id: number, body: Record<string, unknown>) => admin.agent.post(`/api/v1/custom-fields/${id}/contexts`).send(body);
  const item = async (who: Person, k: string) => (await who.agent.get(`/api/v1/work-items/${k}`)).body;
  const valueOf = (it: { customFields: { fieldId: number; value: unknown }[] }, id: number) => it.customFields.find((f) => f.fieldId === id)?.value;

  describe('definitions and options', () => {
    it('is for site admins, makes all 11 types, and keeps names unique and out of the standard names', async () => {
      const user = await h.person();
      await user.agent.post('/api/v1/custom-fields').send({ name: fname('Nope'), type: 'text' }).expect(403);
      await user.agent.get('/api/v1/custom-fields').expect(403);
      const types = ['text', 'paragraph', 'number', 'date', 'datetime', 'select', 'multiselect', 'checkbox', 'user', 'url', 'labels'];
      const made: Field[] = [];
      for (const type of types) made.push(await field({ name: fname(`F ${type}`), type, description: 'Helper', ...(type.includes('select') ? { options: ['One', 'Two'] } : {}) }));
      expect(made.map((m) => m.type)).toEqual(types);
      expect(made[5].options.map((o) => [o.id, o.name, o.disabled])).toEqual([[1, 'One', false], [2, 'Two', false]]);
      const name = made[0].name;
      expect((await admin.agent.post('/api/v1/custom-fields').send({ name: name.toUpperCase(), type: 'text' }).expect(409)).body.fieldErrors[0].message).toBe('A field with this name already exists.');
      for (const reserved of ['Summary', 'assignee', 'Story Points', 'status', 'ORDER', 'and', 'due date', 'Fix Version']) {
        const res = await admin.agent.post('/api/v1/custom-fields').send({ name: reserved, type: 'text' });
        expect(res.status, reserved).toBe(400);
        expect(res.body.fieldErrors[0].message).toBe('That name is used by a standard field.');
      }
      await admin.agent.post('/api/v1/custom-fields').send({ name: fname('Sel'), type: 'select' }).expect(400);
      await admin.agent.post('/api/v1/custom-fields').send({ name: fname('Sel'), type: 'select', options: ['A', 'a'] }).expect(400);
      await admin.agent.post('/api/v1/custom-fields').send({ name: fname('Txt'), type: 'text', options: ['A'] }).expect(400);
      await admin.agent.post('/api/v1/custom-fields').send({ name: fname('Bad'), type: 'sparkle' }).expect(400);
      await admin.agent.post('/api/v1/custom-fields').send({ name: 'x'.repeat(61), type: 'text' }).expect(400);
      const listed = (await admin.agent.get('/api/v1/custom-fields').query({ search: stamp, limit: 200 })).body.items as Field[];
      expect(listed.length).toBeGreaterThanOrEqual(11);
      expect((await admin.agent.get('/api/v1/custom-fields').query({ type: 'checkbox', search: stamp })).body.items).toHaveLength(1);
    });

    it('edits options: reorder, rename, disable, add, and refuses removing one that is in use', async () => {
      const s = await space();
      const f = await field({ name: fname('Pick'), type: 'select', options: ['A', 'B', 'C'] });
      await context(f.id, { spaceKey: s.key }).expect(201);
      const it1 = (await s.create(s.dev, 'Task', { customFields: { [f.id]: 2 } }).expect(201)).body;
      expect(valueOf(it1, f.id)).toBe(2);

      const renamed = (await admin.agent.patch(`/api/v1/custom-fields/${f.id}`).send({ name: fname('Renamed'), options: [{ id: 3, name: 'C' }, { id: 2, name: 'Bee' }, { id: 1, name: 'A', disabled: true }, { name: 'D' }] }).expect(200)).body as Field;
      expect(renamed.options.map((o) => [o.id, o.name, o.disabled, o.itemCount])).toEqual([[3, 'C', false, 0], [2, 'Bee', false, 1], [1, 'A', true, 0], [4, 'D', false, 0]]);
      expect((await item(s.dev, it1.key)).customFields[0]).toMatchObject({ value: 2, display: 'Bee' });
      const removal = await admin.agent.patch(`/api/v1/custom-fields/${f.id}`).send({ options: [{ id: 3, name: 'C' }, { id: 1, name: 'A' }, { id: 4, name: 'D' }] }).expect(409);
      expect(removal.body.code).toBe('OPTION_IN_USE');
      expect(removal.body.message).toBe('In use by 1 work items. Disable it instead.');
      // An unused option can be deleted; a name clash and an empty list are refused; the type cannot change.
      await admin.agent.patch(`/api/v1/custom-fields/${f.id}`).send({ options: [{ id: 2, name: 'Bee' }, { id: 3, name: 'C' }] }).expect(200);
      await admin.agent.patch(`/api/v1/custom-fields/${f.id}`).send({ options: [{ id: 2, name: 'Bee' }, { name: 'bee' }] }).expect(400);
      await admin.agent.patch(`/api/v1/custom-fields/${f.id}`).send({ options: [] }).expect(400);
      await admin.agent.patch(`/api/v1/custom-fields/${f.id}`).send({ options: [{ id: 99, name: 'x' }] }).expect(400);
      await admin.agent.patch(`/api/v1/custom-fields/${f.id}`).send({ type: 'text' }).expect(400);
      const text = await field({ name: fname('Plain'), type: 'text' });
      await admin.agent.patch(`/api/v1/custom-fields/${text.id}`).send({ options: [{ name: 'x' }] }).expect(400);
      // A disabled option cannot be newly chosen, but an item that holds it keeps it.
      await admin.agent.patch(`/api/v1/custom-fields/${f.id}`).send({ options: [{ id: 2, name: 'Bee', disabled: true }, { id: 3, name: 'C' }] }).expect(200);
      expect((await s.dev.agent.patch(`/api/v1/work-items/${it1.key}`).send({ summary: 'still fine', customFields: { [f.id]: 2 } }).expect(200)).body.customFields[0].value).toBe(2);
      const other = (await s.create(s.dev, 'Task').expect(201)).body;
      await s.dev.agent.patch(`/api/v1/work-items/${other.key}`).send({ customFields: { [f.id]: 2 } }).expect(400);
    });
  });

  describe('contexts and the Fields page', () => {
    it('shows a field on the types a context covers, refuses overlaps, and removes it again with values kept', async () => {
      const s = await space();
      const f = await field({ name: fname('Ctx'), type: 'text' });
      const cfg = async (typeName: string) => (await s.boss.agent.get(`/api/v1/spaces/${s.key}/work-types/${s.types[typeName]}/custom-fields`).expect(200)).body.items as { fieldId: number; shown: boolean; required: boolean }[];
      expect(await cfg('Task')).toEqual([]);
      const bad = await context(f.id, { spaceKey: s.key, workTypeIds: [999999] });
      expect(bad.status).toBe(400);
      await context(f.id, { spaceKey: 'NOPE' }).expect(400);
      await context(f.id, { spaceKey: s.key, workTypeIds: [s.types.Bug] }).expect(201);
      expect((await cfg('Bug'))[0]).toMatchObject({ fieldId: f.id, shown: true, required: false });
      expect(await cfg('Task')).toEqual([]);
      const clash = await context(f.id, { spaceKey: s.key });
      expect(clash.status).toBe(409);
      expect(clash.body).toMatchObject({ code: 'CONTEXT_EXISTS', message: `This field already applies to those work types in ${s.key}.` });
      await context(f.id, { spaceKey: s.key, workTypeIds: [s.types.Bug, s.types.Task] }).expect(409);
      await context(f.id, { spaceKey: s.key, workTypeIds: [s.types.Task] }).expect(201);
      expect((await cfg('Task')).map((x) => x.fieldId)).toEqual([f.id]);
      expect((await admin.agent.get(`/api/v1/custom-fields/${f.id}/contexts`)).body.items.map((c: { workTypeName: string }) => c.workTypeName)).toEqual(['Bug', 'Task']);
      expect((await admin.agent.get('/api/v1/custom-fields').query({ search: f.name })).body.items[0].spaceKeys).toEqual([s.key]);

      const task = (await s.create(s.dev, 'Task', { customFields: { [f.id]: 'kept' } }).expect(201)).body;
      const ctxId = (await admin.agent.get(`/api/v1/custom-fields/${f.id}/contexts`)).body.items.find((c: { workTypeName: string }) => c.workTypeName === 'Task').id;
      await admin.agent.delete(`/api/v1/custom-field-contexts/${ctxId}`).expect(204);
      await admin.agent.delete(`/api/v1/custom-field-contexts/${ctxId}`).expect(404);
      expect(await cfg('Task')).toEqual([]);
      expect((await item(s.dev, task.key)).customFields).toEqual([]);
      // Applied again, the value is still there.
      await context(f.id, { spaceKey: s.key, workTypeIds: [s.types.Task] }).expect(201);
      expect(valueOf(await item(s.dev, task.key), f.id)).toBe('kept');
      await s.dev.agent.post(`/api/v1/custom-fields/${f.id}/contexts`).send({ spaceKey: s.key }).expect(403);
    });

    it('lets space admins choose shown, required and order, never requiring a checkbox, and joins new work types to all-types contexts', async () => {
      const s = await space();
      const a = await field({ name: fname('A'), type: 'text' });
      const b = await field({ name: fname('B'), type: 'number' });
      const c = await field({ name: fname('C'), type: 'checkbox' });
      for (const f of [a, b, c]) await context(f.id, { spaceKey: s.key }).expect(201);
      const url = `/api/v1/spaces/${s.key}/work-types/${s.types.Story}/custom-fields`;
      expect((await s.viewer.agent.get(url).expect(200)).body.items.map((x: { fieldId: number }) => x.fieldId)).toEqual([a.id, b.id, c.id]);
      await s.dev.agent.put(url).send({ fields: [] }).expect(403);
      await s.boss.agent.put(url).send({ fields: [{ fieldId: c.id, required: true }] }).expect(400);
      await s.boss.agent.put(url).send({ fields: [{ fieldId: a.id, required: false }, { fieldId: a.id, required: true }] }).expect(400);
      await s.boss.agent.put(url).send({ fields: [{ fieldId: 999999, required: false }] }).expect(400);
      const saved = (await s.boss.agent.put(url).send({ fields: [{ fieldId: b.id, required: true }, { fieldId: a.id, required: false }] }).expect(200)).body.items;
      expect(saved.map((x: { fieldId: number; shown: boolean; required: boolean }) => [x.fieldId, x.shown, x.required])).toEqual([[b.id, true, true], [a.id, true, false], [c.id, false, false]]);
      expect(saved.find((x: { fieldId: number }) => x.fieldId === c.id).canRequire).toBe(false);
      // A work type made later applies the all-types fields.
      const made = (await s.boss.agent.post(`/api/v1/spaces/${s.key}/work-types`).send({ name: 'Spike', icon: 'zap', color: 'task' }).expect(201)).body;
      const fresh = (await s.boss.agent.get(`/api/v1/spaces/${s.key}/work-types/${made.id}/custom-fields`).expect(200)).body.items;
      expect(fresh.map((x: { fieldId: number; shown: boolean }) => [x.fieldId, x.shown])).toEqual([[a.id, true], [b.id, true], [c.id, true]]);
    });
  });

  describe('values on work items', () => {
    it('stores each of the 11 types, shows them with display text, and refuses bad values', async () => {
      const s = await space();
      const person = s.dev;
      const f = {
        text: await field({ name: fname('t'), type: 'text' }),
        para: await field({ name: fname('p'), type: 'paragraph' }),
        num: await field({ name: fname('n'), type: 'number' }),
        date: await field({ name: fname('d'), type: 'date' }),
        dt: await field({ name: fname('dt'), type: 'datetime' }),
        sel: await field({ name: fname('s'), type: 'select', options: ['Red', 'Green'] }),
        multi: await field({ name: fname('m'), type: 'multiselect', options: ['X', 'Y', 'Z'] }),
        check: await field({ name: fname('c'), type: 'checkbox' }),
        user: await field({ name: fname('u'), type: 'user' }),
        url: await field({ name: fname('l'), type: 'url' }),
        labels: await field({ name: fname('lb'), type: 'labels' }),
      };
      for (const x of Object.values(f)) await context(x.id, { spaceKey: s.key }).expect(201);
      const ok = {
        [f.text.id]: 'hello', [f.para.id]: 'line one\nline two', [f.num.id]: 12.5, [f.date.id]: '2026-12-01', [f.dt.id]: '2026-12-01T09:30:00Z',
        [f.sel.id]: 2, [f.multi.id]: [1, 3], [f.check.id]: true, [f.user.id]: person.id, [f.url.id]: 'https://example.com/a', [f.labels.id]: ['b', 'a'],
      };
      const made = (await s.create(person, 'Task', { customFields: ok }).expect(201)).body;
      const got = Object.fromEntries((await item(person, made.key)).customFields.map((c: { fieldId: number; value: unknown; display: string | null }) => [c.fieldId, [c.value, c.display]]));
      expect(got[f.text.id]).toEqual(['hello', 'hello']);
      expect(got[f.num.id]).toEqual([12.5, '12.5']);
      expect(got[f.date.id]).toEqual(['2026-12-01', '2026-12-01']);
      expect(got[f.dt.id][0]).toBe('2026-12-01T09:30:00.000Z');
      expect(got[f.sel.id]).toEqual([2, 'Green']);
      expect(got[f.multi.id]).toEqual([[1, 3], 'X, Z']);
      expect(got[f.check.id]).toEqual([true, 'Yes']);
      expect(got[f.user.id][1]).toBe((await h.db.selectFrom('users').select('name').where('id', '=', person.id).executeTakeFirstOrThrow()).name);
      expect(got[f.url.id][0]).toBe('https://example.com/a');
      expect(got[f.labels.id]).toEqual([['a', 'b'], 'a b']);
      // An empty one reads as null, and a checkbox as unticked.
      const empty = (await s.create(person, 'Task').expect(201)).body;
      expect(valueOf(await item(person, empty.key), f.text.id)).toBeNull();
      expect(valueOf(await item(person, empty.key), f.check.id)).toBe(false);

      const bad = async (id: number, value: unknown) => {
        const res = await person.agent.patch(`/api/v1/work-items/${empty.key}`).send({ customFields: { [id]: value } });
        expect(res.status, `${id} ${JSON.stringify(value)}`).toBe(400);
        expect(res.body.fieldErrors[0].field).toBe(`customFields.${id}`);
      };
      await bad(f.text.id, 'x'.repeat(256));
      await bad(f.text.id, 5);
      await bad(f.para.id, 'x'.repeat(32001));
      await bad(f.num.id, 'abc');
      await bad(f.num.id, 1e13);
      await bad(f.date.id, '2026-02-31');
      await bad(f.date.id, '01/12/2026');
      await bad(f.dt.id, 'soon');
      await bad(f.sel.id, 9);
      await bad(f.sel.id, 'Red');
      await bad(f.multi.id, [1, 9]);
      await bad(f.multi.id, 'X');
      await bad(f.check.id, 'yes');
      await bad(f.user.id, 999999);
      await bad(f.user.id, 'me');
      await bad(f.url.id, 'javascript:alert(1)');
      await bad(f.url.id, 'ftp://x.test');
      await bad(f.labels.id, ['has space']);
      await bad(f.labels.id, 'a');
      const unknown = await person.agent.patch(`/api/v1/work-items/${empty.key}`).send({ customFields: { 999999: 'x' } });
      expect(unknown.status).toBe(400);
      expect(unknown.body.fieldErrors[0].message).toBe("This field doesn't apply to this work type.");
      await person.agent.patch(`/api/v1/work-items/${empty.key}`).send({ customFields: [1] }).expect(400);
      expect((await person.agent.patch(`/api/v1/work-items/${empty.key}`).send({ customFields: { [f.num.id]: '7' } }).expect(200)).body.customFields.find((c: { fieldId: number }) => c.fieldId === f.num.id).value).toBe(7);

      // Clearing, history (rendered by type), and a viewer's refusal.
      await person.agent.patch(`/api/v1/work-items/${made.key}`).send({ customFields: { [f.sel.id]: null, [f.check.id]: false, [f.text.id]: 'changed' } }).expect(200);
      const history = ((await person.agent.get(`/api/v1/work-items/${made.key}/history`).query({ order: 'asc' })).body.items as { field: string; oldValue: string | null; newValue: string | null }[]).filter((e) => [f.sel.name, f.check.name, f.text.name].includes(e.field));
      expect(Object.fromEntries(history.map((e) => [e.field, [e.oldValue, e.newValue]]))).toEqual({ [f.sel.name]: ['Green', null], [f.check.name]: ['Yes', 'No'], [f.text.name]: ['hello', 'changed'] });
      await s.viewer.agent.patch(`/api/v1/work-items/${made.key}`).send({ customFields: { [f.text.id]: 'no' } }).expect(403);
    });

    it('enforces required fields on create and edit, and applies context defaults', async () => {
      const s = await space();
      const need = await field({ name: fname('Need'), type: 'text' });
      const pick = await field({ name: fname('Pick'), type: 'select', options: ['Lo', 'Hi'] });
      const flag = await field({ name: fname('Flag'), type: 'checkbox' });
      await context(need.id, { spaceKey: s.key }).expect(201);
      await context(pick.id, { spaceKey: s.key, defaultValue: 2 }).expect(201);
      await context(flag.id, { spaceKey: s.key }).expect(201);
      await context(need.id, { spaceKey: s.key }).expect(409);
      const url = `/api/v1/spaces/${s.key}/work-types/${s.types.Task}/custom-fields`;
      await s.boss.agent.put(url).send({ fields: [{ fieldId: need.id, required: true }, { fieldId: pick.id, required: true }, { fieldId: flag.id, required: false }] }).expect(200);
      expect((await s.boss.agent.get(url)).body.items.find((x: { fieldId: number }) => x.fieldId === pick.id).defaultValue).toBe(2);

      const missing = await s.create(s.dev, 'Task');
      expect(missing.status).toBe(400);
      expect(missing.body.code).toBe('REQUIRED_FIELD_MISSING');
      expect(missing.body.fieldErrors).toEqual([{ field: `customFields.${need.id}`, message: `Enter a value for ${need.name}.` }]);
      // The default fills the select, so only the text is missing.
      const made = (await s.create(s.dev, 'Task', { customFields: { [need.id]: 'ok' } }).expect(201)).body;
      expect(made.customFields.map((c: { fieldId: number; required: boolean; value: unknown }) => [c.fieldId, c.required, c.value])).toEqual([[need.id, true, 'ok'], [pick.id, true, 2], [flag.id, false, false]]);
      const clear = await s.dev.agent.patch(`/api/v1/work-items/${made.key}`).send({ customFields: { [need.id]: null } });
      expect(clear.status).toBe(400);
      expect(clear.body).toMatchObject({ code: 'REQUIRED_FIELD_MISSING', fieldErrors: [{ field: `customFields.${need.id}`, message: `${need.name} is required.` }] });
      await s.dev.agent.patch(`/api/v1/work-items/${made.key}`).send({ customFields: { [need.id]: '   ' } }).expect(400);
      expect((await s.dev.agent.patch(`/api/v1/work-items/${made.key}`).send({ summary: 'edit elsewhere' }).expect(200)).body.summary).toBe('edit elsewhere');
      // Other work types are not asked.
      const bug = (await s.create(s.dev, 'Bug').expect(201)).body;
      expect(bug.customFields.every((c: { required: boolean }) => !c.required)).toBe(true);
      // An existing item whose required field is empty can still be edited elsewhere.
      await h.db.deleteFrom('custom_field_values').where('work_item_id', '=', made.id).where('field_id', '=', need.id).execute();
      await s.dev.agent.patch(`/api/v1/work-items/${made.key}`).send({ priorityId: undefined, labels: ['x'] }).expect(200);
    });

    it('copies values on clone and drops the ones that do not apply after a move or a conversion, with history', async () => {
      const a = await space();
      const b = await space();
      const f = await field({ name: fname('Keep'), type: 'text' });
      const g = await field({ name: fname('Only A'), type: 'text' });
      await context(f.id, { spaceKey: a.key }).expect(201);
      await context(f.id, { spaceKey: b.key }).expect(201);
      await context(g.id, { spaceKey: a.key, workTypeIds: [a.types.Task] }).expect(201);
      const original = (await a.create(a.boss, 'Task', { customFields: { [f.id]: 'one', [g.id]: 'two' } }).expect(201)).body;
      const clone = (await a.boss.agent.post(`/api/v1/work-items/${original.key}/clone`).send({}).expect(201)).body;
      expect([valueOf(clone, f.id), valueOf(clone, g.id)]).toEqual(['one', 'two']);

      const roles = (await admin.agent.get(`/api/v1/spaces/${b.key}/roles`)).body.items as { id: number; name: string }[];
      await admin.agent.post(`/api/v1/spaces/${b.key}/members`).send({ userIds: [a.boss.id], roleId: roles.find((r) => r.name === 'Administrator')!.id }).expect(204);
      const moved = (await a.boss.agent.post(`/api/v1/work-items/${original.key}/move`).send({ spaceKey: b.key, workTypeId: b.types.Task }).expect(200)).body;
      expect(valueOf(moved, f.id)).toBe('one');
      expect(moved.customFields.map((c: { fieldId: number }) => c.fieldId)).toEqual([f.id]);
      const hist = ((await a.boss.agent.get(`/api/v1/work-items/${moved.key}/history`).query({ order: 'asc' })).body.items as { field: string; oldValue: string | null; newValue: string | null }[]).find((e) => e.field === g.name);
      expect(hist).toMatchObject({ oldValue: 'two', newValue: null });
      // Converting to a sub-task drops a field scoped to Task.
      const story = (await a.create(a.boss, 'Story').expect(201)).body;
      const conv = (await a.boss.agent.post(`/api/v1/work-items/${clone.key}/convert`).send({ workTypeId: a.types['Sub-task'], parentKey: story.key }).expect(200)).body;
      expect(conv.customFields.map((c: { fieldId: number }) => c.fieldId)).toEqual([f.id]);
    });

    it('deletes a field, keeping stored values out of sight, and blocks deleting a board\'s estimate field', async () => {
      const s = await space();
      const f = await field({ name: fname('Gone'), type: 'text' });
      const est = await field({ name: fname('Est'), type: 'number' });
      await context(f.id, { spaceKey: s.key }).expect(201);
      await context(est.id, { spaceKey: s.key }).expect(201);
      const made = (await s.create(s.dev, 'Task', { customFields: { [f.id]: 'bye' } }).expect(201)).body;
      await s.boss.agent.put(`/api/v1/boards/${s.boardId}/settings/estimation`).send({ statistic: 'custom_field', customFieldId: est.id, timeTracking: true }).expect(200);
      const blocked = await admin.agent.delete(`/api/v1/custom-fields/${est.id}`).expect(409);
      expect(blocked.body).toMatchObject({ code: 'FIELD_IN_USE_AS_ESTIMATE', details: { boards: [{ id: s.boardId, spaceKey: s.key }] } });
      await admin.agent.delete(`/api/v1/custom-fields/${f.id}`).expect(204);
      await admin.agent.get(`/api/v1/custom-fields/${f.id}`).expect(404);
      expect((await item(s.dev, made.key)).customFields.map((c: { fieldId: number }) => c.fieldId)).toEqual([est.id]);
      expect((await admin.agent.post('/api/v1/iql/validate').send({ query: `"${f.name}" = bye` })).body.valid).toBe(false);
      // The name is free again.
      await field({ name: f.name, type: 'number' });
    });
  });

  describe('query language, search and export', () => {
    it('searches and sorts every custom field type by name', async () => {
      const s = await space();
      const text = await field({ name: fname('Note'), type: 'text' });
      const num = await field({ name: fname('Score'), type: 'number' });
      const date = await field({ name: fname('Due2'), type: 'date' });
      const dt = await field({ name: fname('When'), type: 'datetime' });
      const sel = await field({ name: fname('Colour'), type: 'select', options: ['Red', 'Green', 'Blue'] });
      const multi = await field({ name: fname('Tags'), type: 'multiselect', options: ['X', 'Y', 'Z'] });
      const check = await field({ name: fname('Done?'), type: 'checkbox' });
      const user = await field({ name: fname('Owner'), type: 'user' });
      const labels = await field({ name: fname('Lbls'), type: 'labels' });
      const url = await field({ name: fname('Link'), type: 'url' });
      for (const x of [text, num, date, dt, sel, multi, check, user, labels, url]) await context(x.id, { spaceKey: s.key }).expect(201);
      const group = (await admin.agent.post('/api/v1/groups').send({ name: fname('G') }).expect(201)).body;
      await admin.agent.post(`/api/v1/groups/${group.id}/members`).send({ userIds: [s.dev.id] }).expect(204);
      const mk = async (name: string, values: Record<number, unknown>) => {
        const it = (await s.create(s.dev, 'Task', { summary: name, customFields: values }).expect(201)).body;
        return it.key as string;
      };
      const today = new Date().toISOString().slice(0, 10);
      const a = await mk('A', { [text.id]: 'Alpha beta', [num.id]: 10, [date.id]: today, [dt.id]: new Date().toISOString(), [sel.id]: 1, [multi.id]: [1, 2], [check.id]: true, [user.id]: s.dev.id, [labels.id]: ['u', 'v'], [url.id]: 'https://example.com/alpha' });
      const b = await mk('B', { [text.id]: 'Gamma', [num.id]: 3, [date.id]: '2020-01-01', [sel.id]: 3, [multi.id]: [3] });
      const c = await mk('C', {});
      const names: Record<string, string> = { [a]: 'A', [b]: 'B', [c]: 'C' };
      const run = async (query: string) => {
        const res = await s.dev.agent.post('/api/v1/work-items/search').send({ query: `space = ${s.key} AND ${query}` });
        expect(res.status, `${query} -> ${JSON.stringify(res.body)}`).toBe(200);
        return (res.body.items as { key: string }[]).map((i) => names[i.key]).sort();
      };
      expect(await run(`"${text.name}" ~ beta`)).toEqual(['A']);
      expect(await run(`"${text.name}" !~ beta AND "${text.name}" IS NOT EMPTY`)).toEqual(['B']);
      expect(await run(`"${text.name}" = gamma`)).toEqual(['B']);
      expect(await run(`"${text.name}" IS EMPTY`)).toEqual(['C']);
      expect(await run(`"${num.name}" > 5`)).toEqual(['A']);
      expect(await run(`"${num.name}" <= 10 AND "${num.name}" >= 3`)).toEqual(['A', 'B']);
      expect(await run(`"${num.name}" IS EMPTY`)).toEqual(['C']);
      expect(await run(`"${date.name}" = ${today}`)).toEqual(['A']);
      expect(await run(`"${date.name}" < ${today}`)).toEqual(['B']);
      expect(await run(`"${date.name}" >= "2025-01-01"`)).toEqual(['A']);
      expect(await run(`"${dt.name}" >= "2020-01-01"`)).toEqual(['A']);
      expect(await run(`"${dt.name}" IS EMPTY`)).toEqual(['B', 'C']);
      expect(await run(`"${sel.name}" = red`)).toEqual(['A']);
      expect(await run(`"${sel.name}" IN (Red, Blue)`)).toEqual(['A', 'B']);
      expect(await run(`"${sel.name}" != Red`)).toEqual(['B', 'C']);
      expect(await run(`"${sel.name}" IS EMPTY`)).toEqual(['C']);
      expect(await run(`"${multi.name}" = X`)).toEqual(['A']);
      expect(await run(`"${multi.name}" IN (Y, Z)`)).toEqual(['A', 'B']);
      expect(await run(`"${multi.name}" != X`)).toEqual(['B', 'C']);
      expect(await run(`"${multi.name}" IS EMPTY`)).toEqual(['C']);
      expect(await run(`"${check.name}" = true`)).toEqual(['A']);
      expect(await run(`"${check.name}" = false`)).toEqual(['B', 'C']);
      expect(await run(`"${user.name}" = currentUser()`)).toEqual(['C'].filter(() => false).concat(['A']));
      expect(await run(`"${user.name}" IN membersOf("${group.name}")`)).toEqual(['A']);
      expect(await run(`"${user.name}" IS EMPTY`)).toEqual(['B', 'C']);
      expect(await run(`"${labels.name}" = v`)).toEqual(['A']);
      expect(await run(`"${labels.name}" IS EMPTY`)).toEqual(['B', 'C']);
      expect(await run(`"${url.name}" ~ example.com`)).toEqual(['A']);
      // Sorting, with empty values last, and a value check that names the position.
      const order = async (clause: string) => ((await s.dev.agent.post('/api/v1/work-items/search').send({ query: `space = ${s.key} ORDER BY ${clause}` }).expect(200)).body.items as { key: string }[]).map((i) => names[i.key]);
      expect(await order(`"${num.name}" ASC`)).toEqual(['B', 'A', 'C']);
      expect(await order(`"${num.name}" DESC`)).toEqual(['A', 'B', 'C']);
      expect(await order(`"${date.name}" ASC`)).toEqual(['B', 'A', 'C']);
      expect(await order(`"${sel.name}" ASC`)).toEqual(['B', 'A', 'C']);
      expect(await order(`"${text.name}" DESC`)).toEqual(['B', 'A', 'C']);
      await s.dev.agent.post('/api/v1/work-items/search').send({ query: `"${multi.name}" ORDER BY "${multi.name}"` }).expect(400);
      const invalid = (await s.dev.agent.post('/api/v1/iql/validate').send({ query: `"${sel.name}" = Purple` })).body;
      expect(invalid.errors[0].text).toBe(`Line 1, column ${sel.name.length + 6}: Value 'Purple' doesn't exist for ${sel.name}.`);
      expect((await s.dev.agent.post('/api/v1/iql/validate').send({ query: `"${num.name}" ~ 4` })).body.errors[0].text).toMatch(/can't be used with/);
      // Metadata and suggestions list them.
      const meta = (await s.dev.agent.get('/api/v1/iql/metadata')).body.fields as { name: string; custom: boolean; sortable: boolean }[];
      expect(meta.find((x) => x.name === num.name)).toMatchObject({ custom: true, sortable: true });
      expect(meta.find((x) => x.name === multi.name)).toMatchObject({ custom: true, sortable: false });
      expect((await s.dev.agent.get('/api/v1/iql/values').query({ field: sel.name, prefix: 'g' })).body.items.map((v: { value: string }) => v.value)).toEqual(['Green']);

      // Search rows carry the columns asked for; the export names them.
      const rows = (await s.dev.agent.post('/api/v1/work-items/search').send({ query: `key = ${a}`, customFieldIds: [num.id, sel.id, multi.id, check.id] }).expect(200)).body.items;
      expect(rows[0].custom).toEqual({ [num.id]: { value: 10, display: '10' }, [sel.id]: { value: 1, display: 'Red' }, [multi.id]: { value: [1, 2], display: 'X, Y' }, [check.id]: { value: true, display: 'Yes' } });
      expect((await s.dev.agent.post('/api/v1/work-items/search').send({ query: `key = ${c}`, customFieldIds: [num.id] })).body.items[0].custom).toEqual({});
      const csv = (await s.dev.agent.post('/api/v1/work-items/export').send({ query: `space = ${s.key} ORDER BY key`, columns: ['key', `cf:${num.id}`, `cf:${multi.id}`] }).expect(200)).text.replace(/^﻿/, '').trim().split('\r\n');
      expect(csv[0]).toBe(`Key,${num.name},${multi.name}`);
      expect(csv[1]).toBe(`${a},10,"X, Y"`);
      expect(csv[3]).toBe(`${c},,`);
      const all = (await s.dev.agent.post('/api/v1/work-items/export').send({ query: `key = ${a}`, mode: 'all' }).expect(200)).text;
      expect(all).toContain(num.name);
      await s.dev.agent.post('/api/v1/work-items/export').send({ columns: ['cf:abc'] }).expect(400);
    });

    it('uses a numeric custom field as a Scrum board\'s estimate and shows custom fields on cards (SC-19, SC-20)', async () => {
      const s = await space();
      const est = await field({ name: fname('Points2'), type: 'number' });
      const note = await field({ name: fname('Card note'), type: 'text' });
      const text = await field({ name: fname('NotNum'), type: 'text' });
      for (const x of [est, note, text]) await context(x.id, { spaceKey: s.key }).expect(201);
      const one = (await s.create(s.dev, 'Task', { customFields: { [est.id]: 5, [note.id]: 'hello' } }).expect(201)).body;
      const two = (await s.create(s.dev, 'Task', { customFields: { [est.id]: 2.5 } }).expect(201)).body;
      const sp = (await s.boss.agent.post(`/api/v1/boards/${s.boardId}/sprints`).send({}).expect(201)).body;
      await s.boss.agent.post(`/api/v1/boards/${s.boardId}/sprint-items`).send({ keys: [one.key, two.key], sprintId: sp.id }).expect(200);
      await s.boss.agent.put(`/api/v1/boards/${s.boardId}/settings/estimation`).send({ statistic: 'custom_field', customFieldId: text.id, timeTracking: true }).expect(400);
      await s.boss.agent.put(`/api/v1/boards/${s.boardId}/settings/estimation`).send({ statistic: 'custom_field', customFieldId: est.id, timeTracking: true }).expect(200);
      expect((await s.dev.agent.get(`/api/v1/boards/${s.boardId}/planning`)).body.sprints[0].totals.todo).toEqual({ count: 2, estimate: 7.5 });
      await s.boss.agent.put(`/api/v1/boards/${s.boardId}/settings/card-layout`).send({ backlog: [`cf:${note.id}`], activeSprints: [`cf:${note.id}`, 'labels'] }).expect(200);
      await s.boss.agent.put(`/api/v1/boards/${s.boardId}/settings/card-layout`).send({ backlog: ['cf:999999'] }).expect(400);
      await s.boss.agent.put(`/api/v1/boards/${s.boardId}/settings/card-layout`).send({ backlog: ['nonsense'] }).expect(400);
      await s.boss.agent.post(`/api/v1/sprints/${sp.id}/start`).send({ startDate: '2026-11-02', endDate: '2026-11-06' }).expect(200);
      const data = (await s.dev.agent.get(`/api/v1/boards/${s.boardId}/data`)).body;
      expect(data.display.cardFields).toEqual([`cf:${note.id}`, 'labels']);
      const cards = Object.fromEntries(data.columns.flatMap((c: { cards: { key: string; custom: Record<string, string> }[] }) => c.cards).map((c: { key: string; custom: Record<string, string> }) => [c.key, c.custom]));
      expect(data.display.cardFieldInfo).toEqual([{ id: note.id, name: note.name, type: 'text' }]);
      expect(data.display.estimateField).toEqual({ id: est.id, name: est.name, type: 'number' });
      // The backlog layout and values reach the Scrum backlog rows too.
      const plan = (await s.dev.agent.get(`/api/v1/boards/${s.boardId}/planning`)).body;
      expect(plan.display.cardFields).toEqual([`cf:${note.id}`]);
      expect(plan.display.cardFieldInfo).toEqual([{ id: note.id, name: note.name, type: 'text' }]);
      const rows = [...plan.sprints.flatMap((x: { rows: unknown[] }) => x.rows), ...plan.backlog.rows] as { key: string; custom: Record<string, string> }[];
      expect(rows.find((r) => r.key === one.key)!.custom).toEqual({ [note.id]: 'hello', estimate: '5' });
      expect(cards[one.key]).toEqual({ [note.id]: 'hello', estimate: '5' });
      expect(cards[two.key]).toEqual({ estimate: '2.5' });
    });
  });
  describe('pickers for people who are not site admins (FE-9)', () => {
    it('lists id, name and type of the fields in spaces you can see, and puts ids in the query metadata', async () => {
      const a = await space();
      const b = await space();
      const seen = await field({ name: fname('Seen'), type: 'select', options: ['A'] });
      const hidden = await field({ name: fname('Hidden'), type: 'text' });
      const nowhere = await field({ name: fname('Nowhere'), type: 'number' });
      await context(seen.id, { spaceKey: a.key }).expect(201);
      await context(hidden.id, { spaceKey: b.key }).expect(201);
      const mine = (await a.dev.agent.get('/api/v1/custom-fields/lookup').expect(200)).body.items as { id: number; name: string; type: string }[];
      expect(mine).toContainEqual({ id: seen.id, name: seen.name, type: 'select' });
      expect(mine.map((f) => f.id)).not.toContain(hidden.id);
      expect(mine.map((f) => f.id)).not.toContain(nowhere.id);
      expect(Object.keys(mine[0]).sort()).toEqual(['id', 'name', 'type']);
      const all = (await admin.agent.get('/api/v1/custom-fields/lookup').expect(200)).body.items.map((f: { id: number }) => f.id);
      expect(all).toEqual(expect.arrayContaining([seen.id, hidden.id, nowhere.id]));
      await h.person().then((p) => p.agent.get('/api/v1/custom-fields/lookup').expect(200)).then((r) => expect(r.body.items.map((f: { id: number }) => f.id)).not.toContain(seen.id));
      await a.dev.agent.get('/api/v1/custom-fields').expect(403);
      const unauth = await import('supertest').then((m) => m.default(h.app.getHttpServer()).get('/api/v1/custom-fields/lookup'));
      expect(unauth.status).toBe(401);

      const meta = (await a.dev.agent.get('/api/v1/iql/metadata').expect(200)).body.fields as { name: string; id: number | null; customType: string | null; custom: boolean }[];
      expect(meta.find((f) => f.name === seen.name)).toMatchObject({ id: seen.id, customType: 'select', custom: true });
      expect(meta.find((f) => f.name === 'status')).toMatchObject({ id: null, customType: null, custom: false });
    });

    it('shows the Kanban backlog the backlog card layout with custom values', async () => {
      const s = await space('kanban');
      const note = await field({ name: fname('Kb note'), type: 'text' });
      await context(note.id, { spaceKey: s.key }).expect(201);
      await s.boss.agent.put(`/api/v1/boards/${s.boardId}/settings/card-layout`).send({ backlog: [`cf:${note.id}`] }).expect(200);
      await s.boss.agent.patch(`/api/v1/boards/${s.boardId}`).send({ kanbanBacklog: true }).expect(200);
      const made = (await s.create(s.dev, 'Task', { customFields: { [note.id]: 'kb value' } }).expect(201)).body;
      const res = await s.dev.agent.get(`/api/v1/boards/${s.boardId}/backlog`).expect(200);
      expect(res.body.display.cardFields).toEqual([`cf:${note.id}`]);
      expect(res.body.display.cardFieldInfo).toEqual([{ id: note.id, name: note.name, type: 'text' }]);
      const card = [...res.body.items, ...res.body.boardItems].find((c: { key: string }) => c.key === made.key);
      expect(card.custom).toEqual({ [note.id]: 'kb value' });
    });
  });
});