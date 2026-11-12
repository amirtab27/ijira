import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseIql } from '../src/iql';
import { Agent, createHarness } from './helpers/harness';

type Person = { id: number; agent: Agent };

/** SE-03: WAS and CHANGED read an item's history. */
describe('query language history operators (WAS, CHANGED)', () => {
  let h: Awaited<ReturnType<typeof createHarness>>;
  let me: Person & { name: string };
  let other: Person & { name: string };
  const k: Record<string, string> = {};
  let key = '';

  const keys = async (query: string) => {
    const res = await me.agent.post('/api/v1/work-items/search').send({ query: `space = ${key} AND ${query}` });
    expect(res.status, `${query} -> ${JSON.stringify(res.body)}`).toBe(200);
    const byKey = Object.fromEntries(Object.entries(k).map(([n, v]) => [v, n]));
    return (res.body.items as { key: string }[]).map((i) => byKey[i.key] ?? i.key).sort();
  };
  const move = async (who: Person, itemKey: string, to: string) => {
    const list = (await who.agent.get(`/api/v1/work-items/${itemKey}/transitions`)).body.items as { transitionId: number; toStatusName: string }[];
    await who.agent.post(`/api/v1/work-items/${itemKey}/transitions`).send({ transitionId: list.find((t) => t.toStatusName === to)!.transitionId }).expect(200);
  };

  beforeAll(async () => {
    h = await createHarness();
    const admin = await h.person('admin');
    me = { ...(await h.person('user', 'Hana Historian')), name: 'Hana Historian' };
    other = { ...(await h.person('user', 'Otto Other')), name: 'Otto Other' };
    key = h.spaceKey();
    await admin.agent.post('/api/v1/spaces').send({ template: 'scrum', name: key, key }).expect(201);
    const roles = (await admin.agent.get(`/api/v1/spaces/${key}/roles`)).body.items as { id: number; name: string }[];
    for (const p of [me, other]) await admin.agent.post(`/api/v1/spaces/${key}/members`).send({ userIds: [p.id], roleId: roles.find((r) => r.name === 'Administrator')!.id }).expect(204);
    const types = Object.fromEntries(((await admin.agent.get(`/api/v1/spaces/${key}/work-types`)).body.items as { id: number; name: string }[]).map((t) => [t.name, t.id]));
    const make = async (name: string, extra: Record<string, unknown> = {}) => {
      k[name] = (await me.agent.post(`/api/v1/spaces/${key}/work-items`).send({ workTypeId: types.Task, summary: `${name} item`, ...extra }).expect(201)).body.key;
    };
    await make('a', { assigneeId: me.id });
    await make('b');
    await make('c');
    await move(me, k.a, 'In Progress');
    await move(me, k.a, 'Done');
    await move(me, k.b, 'In Progress');
    await me.agent.patch(`/api/v1/work-items/${k.a}`).send({ assigneeId: other.id }).expect(200);
  });
  afterAll(() => h.app.close());

  it('parses WAS and CHANGED with their words', () => {
    const w = parseIql('status WAS NOT IN ("To Do", Done) BY me AFTER 2026-01-01 BEFORE 2026-02-01').where as { op: string; values: unknown[]; history: Record<string, unknown> };
    expect(w.op).toBe('was not in');
    expect(w.values).toHaveLength(2);
    expect(Object.keys(w.history).sort()).toEqual(['after', 'before', 'by']);
    const c = parseIql('status CHANGED FROM "To Do" TO Done DURING (2026-01-01, 2026-02-01)').where as { op: string; history: { during: unknown[] } };
    expect(c.op).toBe('changed');
    expect(c.history.during).toHaveLength(2);
    expect(() => parseIql('status WAS Done FROM "To Do"')).toThrow(/FROM and TO go with CHANGED/);
    expect(() => parseIql('status CHANGED BY a BY b')).toThrow(/BY can be used once/);
    expect(() => parseIql('status WAS IN Done')).toThrow(/expected \(/);
    expect(() => parseIql('status CHANGED DURING (2026-01-01)')).toThrow(/comma/);
  });

  it('WAS finds items that held a value at any time, including now', async () => {
    expect(await keys('status WAS "In Progress"')).toEqual(['a', 'b']);
    expect(await keys('status WAS "To Do"')).toEqual(['a', 'b', 'c']);
    expect(await keys('status WAS Done')).toEqual(['a']);
    expect(await keys('status WAS IN (Done, "In Progress")')).toEqual(['a', 'b']);
  });

  it('WAS NOT finds items that never held it', async () => {
    expect(await keys('status WAS NOT "In Progress"')).toEqual(['c']);
    expect(await keys('status WAS NOT IN (Done, "In Progress")')).toEqual(['c']);
    expect(await keys('status WAS NOT Done')).toEqual(['b', 'c']);
  });

  it('CHANGED, with FROM and TO', async () => {
    expect(await keys('status CHANGED')).toEqual(['a', 'b']);
    expect(await keys('status CHANGED TO Done')).toEqual(['a']);
    expect(await keys('status CHANGED FROM "To Do" TO "In Progress"')).toEqual(['a', 'b']);
    expect(await keys('status CHANGED FROM "In Progress" TO Done')).toEqual(['a']);
    expect(await keys('status CHANGED FROM Done')).toEqual([]);
    expect(await keys('NOT status CHANGED')).toEqual(['c'].concat([]).concat(await keys('issuetype = Epic')));
  });

  it('narrows by who and when', async () => {
    expect(await keys(`status CHANGED BY "${me.name}"`)).toEqual(['a', 'b']);
    expect(await keys(`status CHANGED BY "${other.name}"`)).toEqual([]);
    expect(await keys('status CHANGED BY currentUser()')).toEqual(['a', 'b']);
    expect(await keys('status CHANGED AFTER startOfDay("-1d")')).toEqual(['a', 'b']);
    expect(await keys('status CHANGED BEFORE startOfDay("-1d")')).toEqual([]);
    expect(await keys('status CHANGED AFTER startOfDay("+1d")')).toEqual([]);
    expect(await keys('status CHANGED ON startOfDay()')).toEqual(['a', 'b']);
    expect(await keys('status CHANGED DURING (startOfDay("-1d"), endOfDay("+1d"))')).toEqual(['a', 'b']);
    expect(await keys('status CHANGED DURING (startOfDay("-3d"), startOfDay("-1d"))')).toEqual([]);
    // A value held until now counts as held after tomorrow's start; one it left today does not.
    expect(await keys('status WAS "In Progress" AFTER startOfDay("+1d")')).toEqual(['b']);
    expect(await keys('status WAS "In Progress" BEFORE startOfDay("-1d")')).toEqual([]);
    expect(await keys('status WAS "In Progress" ON startOfDay()')).toEqual(['a', 'b']);
    expect(await keys(`status WAS "In Progress" BY "${me.name}"`)).toEqual(['a', 'b']);
    expect(await keys(`status WAS "In Progress" BY "${other.name}"`)).toEqual([]);
    // Never changed: held its status since creation.
    expect(await keys('status WAS "To Do" BEFORE startOfDay("+1d")')).toEqual(['a', 'b', 'c']);
    expect(await keys('status WAS "To Do" AFTER startOfDay("+1d")')).toEqual(['c']);
  });

  it('works for people, with names and functions', async () => {
    expect(await keys(`assignee WAS "${me.name}"`)).toEqual(['a']);
    expect(await keys(`assignee WAS "${other.name}"`)).toEqual(['a']);
    expect(await keys('assignee WAS currentUser()')).toEqual(['a']);
    expect(await keys(`assignee WAS NOT "${me.name}"`)).toEqual(['b', 'c'].concat(await keys('issuetype = Epic')));
    expect(await keys(`assignee CHANGED FROM "${me.name}" TO "${other.name}"`)).toEqual(['a']);
    expect(await keys('assignee CHANGED')).toEqual(['a']);
    expect(await keys('summary CHANGED')).toEqual([]);
  });

  it('refuses fields and words that make no sense, with the position', async () => {
    const bad = async (q: string) => (await me.agent.post('/api/v1/work-items/search').send({ query: q }).expect(400)).body.message as string;
    expect(await bad('labels WAS x')).toMatch(/^Line 1, column 8: WAS and CHANGED can't be used with labels\./);
    expect(await bad('status WAS Done FROM "To Do"')).toMatch(/FROM and TO go with CHANGED/);
    expect(await bad('status CHANGED AFTER soon')).toMatch(/'soon' is not a date/);
    expect(await bad('status = Done WAS x')).toMatch(/expected AND, OR or ORDER BY/);
    const meta = (await me.agent.get('/api/v1/iql/metadata').expect(200)).body.fields as { name: string; operators: string[] }[];
    expect(meta.find((f) => f.name === 'status')!.operators).toEqual(expect.arrayContaining(['WAS', 'WAS NOT', 'WAS IN', 'WAS NOT IN', 'CHANGED']));
    expect(meta.find((f) => f.name === 'labels')!.operators).not.toContain('WAS');
  });
});
