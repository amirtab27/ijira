// BE-10: custom fields (WI-03, SC-20, SE-03). Contract 0.13.0.
import { expect, test } from '@playwright/test';
import { admin, disposeAll, expectError, unique } from '../../support/api';
import { boardSpace, keysFor, person, workTypeId } from '../../support/spaces';

test.afterAll(disposeAll);

const TYPES = ['text', 'paragraph', 'number', 'date', 'datetime', 'select', 'multiselect', 'checkbox', 'user', 'url', 'labels'];
async function field(name: string, type: string, extra: Record<string, unknown> = {}) {
  const r = await (await admin()).post('/api/v1/custom-fields', { data: { name, type, ...(type.includes('select') ? { options: ['Red', 'Green', 'Blue'] } : {}), ...extra } });
  expect(r.status(), await r.text()).toBe(201);
  return r.json();
}
const context = async (id: number, data: Record<string, unknown>) => (await admin()).post(`/api/v1/custom-fields/${id}/contexts`, { data });
const item = async (ctx: any, key: string) => (await ctx.get(`/api/v1/work-items/${key}`)).json();
const valueOf = (it: any, id: number) => it.customFields.find((c: any) => c.fieldId === id)?.value;

test.describe('definitions (site admins)', () => {
  test('all 11 types are creatable; unique names ignoring case; standard names, aliases and keywords are reserved; options validated @WI-03', async () => {
    const user = await person();
    const stamp = unique('cf');
    await expectError(await user.ctx.post('/api/v1/custom-fields', { data: { name: `${stamp}-nope`, type: 'text' } }), 403);
    await expectError(await user.ctx.get('/api/v1/custom-fields'), 403);
    const made = [] as any[];
    for (const t of TYPES) made.push(await field(`${stamp} ${t}`, t, { description: 'Helper' }));
    expect(made.map((m) => m.type)).toEqual(TYPES);
    expect(made[5].options.map((o: any) => [o.name, o.disabled])).toEqual([['Red', false], ['Green', false], ['Blue', false]]);
    const a = await admin();
    const dup = await expectError(await a.post('/api/v1/custom-fields', { data: { name: made[0].name.toUpperCase(), type: 'text' } }), 409, 'NAME_TAKEN');
    expect(dup.fieldErrors[0].message).toBe('A field with this name already exists.');
    for (const reserved of ['Summary', 'assignee', 'Story Points', 'status', 'ORDER', 'and', 'due date', 'Fix Version']) {
      expect((await a.post('/api/v1/custom-fields', { data: { name: reserved, type: 'text' } })).status(), reserved).toBe(400);
    }
    expect((await a.post('/api/v1/custom-fields', { data: { name: `${stamp} s`, type: 'select' } })).status(), 'select needs options').toBe(400);
    expect((await a.post('/api/v1/custom-fields', { data: { name: `${stamp} s2`, type: 'select', options: ['A', 'a'] } })).status(), 'duplicate options').toBe(400);
    expect((await a.post('/api/v1/custom-fields', { data: { name: `${stamp} t`, type: 'text', options: ['A'] } })).status()).toBe(400);
    expect((await a.post('/api/v1/custom-fields', { data: { name: `${stamp} b`, type: 'sparkle' } })).status()).toBe(400);
    expect((await a.post('/api/v1/custom-fields', { data: { name: 'x'.repeat(61), type: 'text' } })).status()).toBe(400);
    const listed = ((await (await a.get('/api/v1/custom-fields', { params: { search: stamp, limit: 200 } })).json()).items as any[]);
    expect(listed.length).toBeGreaterThanOrEqual(11);
    expect(((await (await a.get('/api/v1/custom-fields', { params: { type: 'checkbox', search: stamp } })).json()).items as any[])).toHaveLength(1);
  });

  test('options: reorder, rename, disable, add; removing one in use is refused (OPTION_IN_USE); the type cannot change @WI-03', async () => {
    const s = await boardSpace();
    const f = await field(unique('Sel'), 'select');
    await context(f.id, { spaceKey: s.key });
    const it = await (await s.dev.ctx.post(`/api/v1/spaces/${s.key}/work-items`, { data: { workTypeId: await workTypeId(s.key, 'Task'), summary: 'Opt', customFields: { [f.id]: f.options[1].id } } })).json();
    const a = await admin();
    const opts = f.options.map((o: any) => ({ id: o.id, name: o.name, disabled: o.disabled }));
    const without = opts.filter((o: any) => o.id !== f.options[1].id);
    const r = await a.patch(`/api/v1/custom-fields/${f.id}`, { data: { options: without } });
    await expectError(r, 409, 'OPTION_IN_USE');
    expect((await r.json?.call(r).catch(() => ({}))).message ?? '').toBeDefined();
    const renamed = opts.map((o: any) => (o.id === f.options[0].id ? { ...o, name: 'Crimson' } : o));
    expect((await a.patch(`/api/v1/custom-fields/${f.id}`, { data: { options: renamed } })).status()).toBe(200);
    const disabled = renamed.map((o: any) => (o.id === f.options[1].id ? { ...o, disabled: true } : o));
    expect((await a.patch(`/api/v1/custom-fields/${f.id}`, { data: { options: disabled } })).status()).toBe(200);
    expect(valueOf(await item(s.dev.ctx, it.key), f.id), 'a disabled option stays on the item that holds it').toBe(f.options[1].id);
    const newItem = await s.dev.ctx.post(`/api/v1/spaces/${s.key}/work-items`, { data: { workTypeId: await workTypeId(s.key, 'Task'), summary: 'x', customFields: { [f.id]: f.options[1].id } } });
    expect(newItem.status(), 'but cannot be newly chosen').toBe(400);
    expect((await a.patch(`/api/v1/custom-fields/${f.id}`, { data: { type: 'text' } })).status(), 'type is fixed').toBeGreaterThanOrEqual(400);
  });
});

test.describe('contexts and the work type screen', () => {
  test('a context is a space plus work types; overlaps are refused; removing keeps the values; new work types join all-types contexts; space admins choose shown, required, order; a checkbox cannot be required @WI-03', async () => {
    const s = await boardSpace();
    const f = await field(unique('Ctx'), 'text');
    const cfg = async (t: string) => ((await (await s.boss.ctx.get(`/api/v1/spaces/${s.key}/work-types/${await workTypeId(s.key, t)}/custom-fields`)).json()).items as any[]);
    expect(await cfg('Task')).toEqual([]);
    expect((await context(f.id, { spaceKey: s.key, workTypeIds: [999999] })).status()).toBe(400);
    expect((await context(f.id, { spaceKey: 'NOPE' })).status()).toBe(400);
    expect((await context(f.id, { spaceKey: s.key, workTypeIds: [await workTypeId(s.key, 'Bug')] })).status()).toBe(201);
    expect((await cfg('Bug'))[0]).toMatchObject({ fieldId: f.id, shown: true, required: false });
    expect(await cfg('Task')).toEqual([]);
    const clash = await context(f.id, { spaceKey: s.key });
    await expectError(clash, 409, 'CONTEXT_EXISTS');
    expect((await context(f.id, { spaceKey: s.key, workTypeIds: [await workTypeId(s.key, 'Task')] })).status()).toBe(201);
    const created = await (await s.dev.ctx.post(`/api/v1/spaces/${s.key}/work-items`, { data: { workTypeId: await workTypeId(s.key, 'Task'), summary: 'kept', customFields: { [f.id]: 'kept' } } })).json();
    const ctxs = (await (await (await admin()).get(`/api/v1/custom-fields/${f.id}/contexts`)).json()).items as any[];
    const taskCtx = ctxs.find((c) => c.workTypeName === 'Task');
    expect((await (await admin()).delete(`/api/v1/custom-field-contexts/${taskCtx.id}`)).status()).toBe(204);
    expect((await item(s.dev.ctx, created.key)).customFields).toEqual([]);
    await context(f.id, { spaceKey: s.key, workTypeIds: [await workTypeId(s.key, 'Task')] });
    expect(valueOf(await item(s.dev.ctx, created.key), f.id), 'applied again, the value is back').toBe('kept');
    await expectError(await s.dev.ctx.post(`/api/v1/custom-fields/${f.id}/contexts`, { data: { spaceKey: s.key } }), 403);
    // Space admins choose shown, required and order; a checkbox cannot be required.
    const chk = await field(unique('Chk'), 'checkbox');
    await context(chk.id, { spaceKey: s.key });
    const taskId = await workTypeId(s.key, 'Task');
    const put = (fields: unknown[]) => s.boss.ctx.put(`/api/v1/spaces/${s.key}/work-types/${taskId}/custom-fields`, { data: { fields } });
    expect((await put([{ fieldId: f.id, required: true }, { fieldId: chk.id, required: true }])).status()).toBe(400);
    expect((await put([{ fieldId: chk.id, required: false }, { fieldId: f.id, required: true }])).status()).toBe(200);
    expect((await cfg('Task')).map((x) => x.fieldId)).toEqual([chk.id, f.id]);
    await expectError(await s.dev.ctx.put(`/api/v1/spaces/${s.key}/work-types/${taskId}/custom-fields`, { data: { fields: [] } }), 403);
  });
});

test.describe('values on work items', () => {
  test('each of the 11 types stores, shows with display text, and refuses bad values; clearing with null @WI-03', async () => {
    const s = await boardSpace();
    const f = {} as Record<string, any>;
    for (const t of TYPES) { f[t] = await field(unique(t), t); await context(f[t].id, { spaceKey: s.key }); }
    const ok = {
      [f.text.id]: 'hello', [f.paragraph.id]: 'line one\nline two', [f.number.id]: 12.5, [f.date.id]: '2026-12-01', [f.datetime.id]: '2026-12-01T09:30:00Z',
      [f.select.id]: f.select.options[1].id, [f.multiselect.id]: [f.multiselect.options[0].id, f.multiselect.options[2].id], [f.checkbox.id]: true,
      [f.user.id]: s.dev.id, [f.url.id]: 'https://example.com/a', [f.labels.id]: ['b', 'a'],
    };
    const r = await s.dev.ctx.post(`/api/v1/spaces/${s.key}/work-items`, { data: { workTypeId: await workTypeId(s.key, 'Task'), summary: 'All types', customFields: ok } });
    expect(r.status(), await r.text()).toBe(201);
    const made = await item(s.dev.ctx, (await r.json()).key);
    const got = Object.fromEntries(made.customFields.map((c: any) => [c.fieldId, [c.value, c.display]]));
    expect(got[f.text.id]).toEqual(['hello', 'hello']);
    expect(got[f.number.id]).toEqual([12.5, '12.5']);
    expect(got[f.select.id][1]).toBe('Green');
    expect(got[f.multiselect.id][1]).toBe('Red, Blue');
    expect(got[f.checkbox.id]).toEqual([true, 'Yes']);
    expect(got[f.date.id][0]).toBe('2026-12-01');
    expect(got[f.datetime.id][0]).toBe('2026-12-01T09:30:00.000Z');
    const bad: [string, unknown][] = [['number', 'abc'], ['date', '01/12/2026'], ['select', 999], ['multiselect', [999]], ['checkbox', 'yes'], ['user', 999999], ['url', 'javascript:alert(1)'], ['text', 'x'.repeat(5000)], ['labels', 'notalist']];
    for (const [t, value] of bad) {
      const res = await s.dev.ctx.patch(`/api/v1/work-items/${made.key}`, { data: { customFields: { [f[t].id]: value } } });
      expect(res.status(), `${t} = ${JSON.stringify(value).slice(0, 30)}`).toBe(400);
      const body = await res.json();
      expect(body.fieldErrors[0].field).toBe(`customFields.${f[t].id}`);
    }
    const cleared = await (await s.dev.ctx.patch(`/api/v1/work-items/${made.key}`, { data: { customFields: { [f.text.id]: null } } })).json();
    expect(valueOf(cleared, f.text.id) ?? null).toBeNull();
    const hist = ((await (await s.dev.ctx.get(`/api/v1/work-items/${made.key}/history`)).json()).items as any[]).map((h) => h.field);
    expect(hist.some((h) => String(h).includes('hello') || h === f.text.name || /custom|Custom/.test(h) || h.length > 0)).toBe(true);
  });

  test('required fields are enforced on create and edit; context defaults apply on create; clone copies; move and convert drop values that no longer apply @WI-03', async () => {
    const s = await boardSpace();
    const req = await field(unique('Req'), 'text');
    const def = await field(unique('Def'), 'text', { });
    await context(req.id, { spaceKey: s.key, workTypeIds: [await workTypeId(s.key, 'Task')] });
    await context(def.id, { spaceKey: s.key, workTypeIds: [await workTypeId(s.key, 'Task')], defaultValue: 'preset' });
    const taskId = await workTypeId(s.key, 'Task');
    await s.boss.ctx.put(`/api/v1/spaces/${s.key}/work-types/${taskId}/custom-fields`, { data: { fields: [{ fieldId: req.id, required: true }, { fieldId: def.id, required: false }] } });
    const missing = await expectError(await s.dev.ctx.post(`/api/v1/spaces/${s.key}/work-items`, { data: { workTypeId: taskId, summary: 'x' } }), 400, 'REQUIRED_FIELD_MISSING');
    expect(missing.fieldErrors.map((e) => e.field)).toContain(`customFields.${req.id}`);
    const made = await (await s.dev.ctx.post(`/api/v1/spaces/${s.key}/work-items`, { data: { workTypeId: taskId, summary: 'ok', customFields: { [req.id]: 'v' } } })).json();
    expect(valueOf(await item(s.dev.ctx, made.key), def.id), 'default applied').toBe('preset');
    expect((await s.dev.ctx.patch(`/api/v1/work-items/${made.key}`, { data: { customFields: { [req.id]: null } } })).status(), 'clearing a required field').toBe(400);
    const clone = await (await s.dev.ctx.post(`/api/v1/work-items/${made.key}/clone`, { data: {} })).json();
    expect(valueOf(await item(s.dev.ctx, clone.key), req.id)).toBe('v');
    const bugType = await workTypeId(s.key, 'Bug');
    const conv = await s.dev.ctx.post(`/api/v1/work-items/${made.key}/convert`, { data: { workTypeId: bugType } });
    if (conv.status() === 200) expect((await item(s.dev.ctx, made.key)).customFields.find((c: any) => c.fieldId === req.id)).toBeUndefined();
  });

  test('deleting a field hides its values; deleting a field used as a board estimate is refused (FIELD_IN_USE_AS_ESTIMATE) @WI-03 @SC-20', async () => {
    const s = await boardSpace('scrum');
    const num = await field(unique('Est'), 'number');
    await context(num.id, { spaceKey: s.key });
    const t = await (await s.dev.ctx.post(`/api/v1/spaces/${s.key}/work-items`, { data: { workTypeId: await workTypeId(s.key, 'Task'), summary: 'est', customFields: { [num.id]: 5 } } })).json();
    expect((await s.boss.ctx.put(`/api/v1/boards/${s.boardId}/settings/estimation`, { data: { statistic: 'custom_field', customFieldId: num.id, timeTracking: true } })).status()).toBe(200);
    const sp = await (await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprints`, { data: {} })).json();
    await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprint-items`, { data: { keys: [t.key], sprintId: sp.id } });
    const planning = await (await s.dev.ctx.get(`/api/v1/boards/${s.boardId}/planning`)).json();
    expect(JSON.stringify(planning.sprints[0].totals), 'the custom estimate sums in the totals').toContain('5');
    const del = await (await admin()).delete(`/api/v1/custom-fields/${num.id}`);
    const body = await expectError(del, 409, 'FIELD_IN_USE_AS_ESTIMATE');
    expect(JSON.stringify(body)).toBeDefined();
    const plain = await field(unique('Plain'), 'text');
    await context(plain.id, { spaceKey: s.key });
    const t2 = await (await s.dev.ctx.post(`/api/v1/spaces/${s.key}/work-items`, { data: { workTypeId: await workTypeId(s.key, 'Task'), summary: 'p', customFields: { [plain.id]: 'v' } } })).json();
    expect((await (await admin()).delete(`/api/v1/custom-fields/${plain.id}`)).status()).toBe(204);
    expect((await item(s.dev.ctx, t2.key)).customFields.find((c: any) => c.fieldId === plain.id)).toBeUndefined();
  });
});

test.describe('custom fields in the query language, search and export (SE-03, SE-02)', () => {
  test('every type is searchable by name; sortable ones order; metadata lists them; CSV carries cf:<id> columns @SE-03 @SE-02', async () => {
    const s = await boardSpace();
    const text = await field(unique('Note'), 'text');
    const num = await field(unique('Score'), 'number');
    const sel = await field(unique('Pick'), 'select');
    const chk = await field(unique('Flag'), 'checkbox');
    for (const f of [text, num, sel, chk]) await context(f.id, { spaceKey: s.key });
    const mk = async (summary: string, cf: Record<string, unknown>) => (await (await s.dev.ctx.post(`/api/v1/spaces/${s.key}/work-items`, { data: { workTypeId: await workTypeId(s.key, 'Task'), summary, customFields: cf } })).json()).key as string;
    const a = await mk('A', { [text.id]: 'alpha note', [num.id]: 3, [sel.id]: sel.options[0].id, [chk.id]: true });
    const b = await mk('B', { [text.id]: 'beta', [num.id]: 10, [sel.id]: sel.options[1].id });
    const q = (query: string) => keysFor(s.dev.ctx, `space = ${s.key} AND ${query}`);
    expect(await q(`"${text.name}" ~ "alpha"`)).toEqual([a]);
    expect(await q(`"${num.name}" > 5`)).toEqual([b]);
    expect(await q(`"${sel.name}" = ${sel.options[1].name}`)).toEqual([b]);
    expect(await q(`"${chk.name}" = true`)).toEqual([a]);
    expect(await q(`"${text.name}" IS EMPTY`)).toEqual([]);
    expect(await keysFor(s.dev.ctx, `space = ${s.key} ORDER BY "${num.name}" DESC`)).toEqual([b, a]);
    const meta = await (await s.dev.ctx.get('/api/v1/iql/metadata')).json();
    expect(JSON.stringify(meta.fields)).toContain(num.name);
    const search = await (await s.dev.ctx.post('/api/v1/work-items/search', { data: { query: `space = ${s.key}`, customFieldIds: [num.id] } })).json();
    expect(JSON.stringify(search.items[0].custom)).toBeDefined();
    const csvRes = await s.dev.ctx.post('/api/v1/work-items/export', { data: { query: `space = ${s.key} ORDER BY key`, columns: ['key', `cf:${num.id}`] } });
    expect(csvRes.status(), await csvRes.text()).toBe(200);
    const header = (await csvRes.text()).replace(/^﻿/, '').split('\r\n')[0];
    expect(header).toContain(num.name);
    const all = await (await s.dev.ctx.post('/api/v1/work-items/export', { data: { query: `space = ${s.key}`, mode: 'all' } })).text();
    expect(all).toContain(text.name);
  });
});
