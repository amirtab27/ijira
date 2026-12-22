import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseIql } from '../src/iql';
import { Agent, createHarness } from './helpers/harness';

type H = Awaited<ReturnType<typeof createHarness>>;
type Person = { id: number; agent: Agent; username: string };

describe('query language (BE-9, SE-03)', () => {
  let h: H;
  let admin: Person;
  let me: Person;
  let other: Person;
  let outsider: Person;
  let key = '';
  const k: Record<string, string> = {};
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

  const run = (who: Person, query: string) => who.agent.post('/api/v1/work-items/search').send({ query });
  const keys = async (query: string, who: Person = me) => {
    const res = await run(who, query);
    expect(res.status, `${query} -> ${JSON.stringify(res.body)}`).toBe(200);
    return (res.body.items as { key: string }[]).map((i) => i.key);
  };
  const names = async (query: string, who: Person = me) => (await keys(query, who)).map((x) => Object.entries(k).find(([, v]) => v === x)?.[0] ?? x).sort();

  beforeAll(async () => {
    h = await createHarness();
    admin = { ...(await h.person('admin')), username: '' };
    me = { ...(await h.person('user', 'Mia Test')), username: '' };
    other = { ...(await h.person('user', 'Omar Other')), username: '' };
    outsider = { ...(await h.person()), username: '' };
    for (const p of [me, other, outsider]) p.username = (await h.db.selectFrom('users').select('username').where('id', '=', p.id).executeTakeFirstOrThrow()).username!;

    key = h.spaceKey();
    await admin.agent.post('/api/v1/spaces').send({ template: 'scrum', name: `IQL ${key}`, key }).expect(201);
    await h.legacyAdministrator(admin.agent, key);
    const roles = (await admin.agent.get(`/api/v1/spaces/${key}/roles`)).body.items as { id: number; name: string }[];
    for (const p of [me, other]) await admin.agent.post(`/api/v1/spaces/${key}/members`).send({ userIds: [p.id], roleId: roles.find((r) => r.name === 'Administrator')!.id }).expect(204);
    const types = Object.fromEntries(((await admin.agent.get(`/api/v1/spaces/${key}/work-types`)).body.items as { id: number; name: string }[]).map((t) => [t.name, t.id]));
    const prio = Object.fromEntries(((await admin.agent.get(`/api/v1/spaces/${key}/priorities`)).body.items as { id: number; name: string }[]).map((p) => [p.name, p.id]));
    const comp = (await admin.agent.post(`/api/v1/spaces/${key}/components`).send({ name: 'Web portal' }).expect(201)).body.id;
    const v1 = (await admin.agent.post(`/api/v1/spaces/${key}/versions`).send({ name: '1.0' }).expect(201)).body.id;
    const group = (await admin.agent.post('/api/v1/groups').send({ name: `QA team ${key}` }).expect(201)).body.id;
    await admin.agent.post(`/api/v1/groups/${group}/members`).send({ userIds: [other.id] }).expect(204);
    k.group = `QA team ${key}`;

    const make = async (name: string, type: string, extra: Record<string, unknown>) => {
      const item = (await me.agent.post(`/api/v1/spaces/${key}/work-items`).send({ workTypeId: types[type], summary: `${name} item`, ...extra }).expect(201)).body;
      k[name] = item.key;
      return item;
    };
    const epic = await make('epic', 'Epic', {});
    await make('bug', 'Bug', { summary: 'Login fails on retry', description: '<p>timeout in <b>auth</b> flow</p>', priorityId: prio.High, assigneeId: me.id, labels: ['x'], dueDate: day(0), componentIds: [comp], fixVersionIds: [v1], storyPoints: 5, originalEstimate: '2h' });
    await make('task', 'Task', { priorityId: prio.Medium, assigneeId: other.id, reporterId: other.id });
    await me.agent.patch(`/api/v1/work-items/${k.task}`).send({ flagged: true }).expect(200);
    await make('story', 'Story', { priorityId: prio.Low, labels: ['x', 'y'], parentKey: k.epic, dueDate: day(10), originalEstimate: '1d' });
    await make('sub', 'Sub-task', { parentKey: k.story, assigneeId: me.id });
    await make('plain', 'Task', { priorityId: prio.Lowest });
    await me.agent.post(`/api/v1/work-items/${k.task}/comments`).send({ body: '<p>needs a rollback plan</p>' }).expect(201);
    const trans = async (itemKey: string, to: string) => {
      const list = (await me.agent.get(`/api/v1/work-items/${itemKey}/transitions`)).body.items as { transitionId: number; toStatusName: string }[];
      await me.agent.post(`/api/v1/work-items/${itemKey}/transitions`).send({ transitionId: list.find((t) => t.toStatusName === to)!.transitionId }).expect(200);
    };
    await trans(k.sub, 'Done');
    await trans(k.task, 'In Progress');
    // A sprint holding the bug.
    const board = (await admin.agent.get(`/api/v1/spaces/${key}`)).body.boards[0].id;
    const sp = (await me.agent.post(`/api/v1/boards/${board}/sprints`).send({ name: 'Sprint Q' }).expect(201)).body;
    await me.agent.post(`/api/v1/boards/${board}/sprint-items`).send({ keys: [k.bug], sprintId: sp.id }).expect(200);
    await h.db.updateTable('work_items').set({ created_at: new Date(Date.now() - 10 * 86_400_000) }).where('key', '=', k.plain).execute();
  }, 120_000);
  afterAll(() => h.app.close());

  describe('syntax', () => {
    it('parses and, or, not, parentheses, lists and order by', () => {
      const q = parseIql('(status = Done OR status = "In Progress") AND NOT labels = x ORDER BY priority DESC, key');
      expect(q.where).toMatchObject({ type: 'and', right: { type: 'not' } });
      expect(q.order.map((o) => [o.field, o.dir])).toEqual([['priority', 'desc'], ['key', 'asc']]);
      expect(parseIql('').where).toBeNull();
      expect(parseIql('ORDER BY created').where).toBeNull();
      expect(parseIql('assignee in (a, "b c", membersOf("G"))').where).toMatchObject({ values: [{ text: 'a' }, { text: 'b c' }, { name: 'membersOf', args: ['G'] }] });
    });

    it('answers a mistake with its line and column', async () => {
      const check = async (query: string) => (await me.agent.post('/api/v1/iql/validate').send({ query })).body;
      expect(await check('type = Bug AND status =')).toEqual({ valid: false, errors: [{ line: 1, column: 24, message: 'expected a value.', text: 'Line 1, column 24: expected a value.' }] });
      expect((await check('assignee = (')).errors[0].text).toBe('Line 1, column 12: expected a value.');
      expect((await check('colour = red')).errors[0].text).toBe("Line 1, column 1: Field 'colour' doesn't exist.");
      expect((await check('status > Done')).errors[0].text).toBe("Line 1, column 8: The operator > can't be used with status.");
      expect((await check('status = Done\nAND (priority = High')).errors[0].text).toBe('Line 2, column 21: expected ).');
      expect((await check('created > yesterday')).errors[0].text).toMatch(/^Line 1, column 11: 'yesterday' is not a date/);
      expect((await check('status = Done ORDER BY labels')).errors[0].text).toBe("Line 1, column 24: You can't sort by labels.");
      expect((await check('assignee = currentUser(1,')).errors[0].text).toMatch(/expected/);
      expect((await check('status = now()')).errors[0].text).toBe("Line 1, column 10: The function now() can't be used with status.");
      expect((await check('assignee = bogus()')).errors[0].text).toBe("Line 1, column 12: Function 'bogus' doesn't exist.");
      expect((await check('summary ~ "open')).errors[0].text).toMatch(/quote is never closed/);
      expect((await check('"original estimate" > soon')).errors[0].text).toMatch(/not a duration/);
      expect((await check('')).valid).toBe(true);
      const bad = await run(me, 'status =');
      expect(bad.status).toBe(400);
      expect(bad.body).toMatchObject({ code: 'INVALID_FILTER', fieldErrors: [{ field: 'query', message: 'Line 1, column 9: expected a value.' }] });
    });

    it('lists values that do not exist, where the caller can see', async () => {
      const check = async (query: string, who: Person = me) => (await who.agent.post('/api/v1/iql/validate').send({ query })).body;
      const res = await check('status = Blocked AND type IN (Bug, Wizard) AND assignee = nobody.at.all AND priority = Urgent');
      expect(res.valid).toBe(false);
      expect(res.errors.map((e: { text: string }) => e.text)).toEqual([
        "Line 1, column 10: Value 'Blocked' doesn't exist for status.",
        "Line 1, column 36: Value 'Wizard' doesn't exist for type.",
        "Line 1, column 59: Value 'nobody.at.all' doesn't exist for assignee.",
        "Line 1, column 88: Value 'Urgent' doesn't exist for priority.",
      ]);
      expect((await check('assignee in membersOf("No such group")')).errors[0].text).toMatch(/Group 'No such group' doesn't exist/);
      expect((await check(`space = ${key}`, me)).valid).toBe(true);
      expect((await check(`space = ${key}`, outsider)).errors[0].text).toMatch(/doesn't exist for space/);
      expect((await check('fixVersion = 1.0', outsider)).errors[0].text).toMatch(/doesn't exist for fixVersion/);
    });
  });

  describe('every field and operator', () => {
    it('equality, inequality, lists and the negations keep items with no value', async () => {
      expect(await names('type = Bug')).toEqual(['bug']);
      expect(await names('type IN (Bug, Story)')).toEqual(['bug', 'story']);
      expect(await names(`space = ${key} AND type NOT IN (Epic, Sub-task, Bug, Story)`)).toEqual(['plain', 'task']);
      expect(await names('status = "In Progress"')).toEqual(['task']);
      expect(await names('status != "To Do"')).toEqual(['sub', 'task']);
      expect(await names('statusCategory = Done')).toEqual(['sub']);
      expect(await names('statusCategory = "In Progress"')).toEqual(['task']);
      expect(await names('priority = high')).toEqual(['bug']);
      expect(await names('priority != High AND type = Task')).toEqual(['plain', 'task']);
      // Every item starts with the space's default priority, so none is empty until someone clears it.
      expect(await names('priority IS EMPTY')).toEqual([]);
      expect(await names('resolution IS EMPTY AND type = Bug')).toEqual(['bug']);
      expect(await names('resolution = Done')).toEqual(['sub']);
      expect(await names('resolution IS NOT EMPTY')).toEqual(['sub']);
    });

    it('people: names, usernames, emails, EMPTY, currentUser() and membersOf()', async () => {
      expect(await names(`assignee = ${me.username}`)).toEqual(['bug', 'sub']);
      expect(await names('assignee = "Omar Other"')).toEqual(['task']);
      expect(await names('assignee = currentUser()')).toEqual(['bug', 'sub']);
      expect(await names('assignee = currentUser()', other)).toEqual(['task']);
      expect(await names('assignee != currentUser() AND type = Task')).toEqual(['plain', 'task']);
      expect(await names(`assignee IN (${me.username}, "Omar Other")`)).toEqual(['bug', 'sub', 'task']);
      expect(await names(`assignee IN membersOf("${k.group}")`)).toEqual(['task']);
      expect(await names('assignee IS EMPTY AND type IN (Story, Task)')).toEqual(['plain', 'story']);
      expect(await names('assignee = EMPTY AND type = Story')).toEqual(['story']);
      expect(await names('assignee != EMPTY AND type = Story')).toEqual([]);
      expect(await names('reporter = "Omar Other"')).toEqual(['task']);
      expect(await names('creator = currentUser() AND type = Bug')).toEqual(['bug']);
      expect(await names('creator = currentUser() AND type = Bug', other)).toEqual([]);
    });

    it('labels, components, versions, parents and epics', async () => {
      expect(await names('labels = x')).toEqual(['bug', 'story']);
      expect(await names('labels IN (y, z)')).toEqual(['story']);
      expect(await names('labels != x AND type = Task')).toEqual(['plain', 'task']);
      expect(await names('labels IS EMPTY AND type = Task')).toEqual(['plain', 'task']);
      expect(await names('labels IS NOT EMPTY')).toEqual(['bug', 'story']);
      expect(await names('component = "Web portal"')).toEqual(['bug']);
      expect(await names('component IS EMPTY AND type = Bug')).toEqual([]);
      expect(await names('fixVersion = 1.0')).toEqual(['bug']);
      expect(await names('fixVersion IS EMPTY AND type = Story')).toEqual(['story']);
      expect(await names('affectedVersion IS EMPTY AND type = Bug')).toEqual(['bug']);
      expect(await names(`parent = ${k.story}`)).toEqual(['sub']);
      expect(await names('parent IS EMPTY AND type = Task')).toEqual(['plain', 'task']);
      // The epic's children include its stories' sub-tasks.
      expect(await names(`epic = ${k.epic}`)).toEqual(['story', 'sub']);
    });

    it('keys, old keys and text: contains, not contains, summary, description, comments', async () => {
      expect(await keys(`key = ${k.bug.toLowerCase()}`)).toEqual([k.bug]);
      expect(await names(`key IN (${k.bug}, ${k.task})`)).toEqual(['bug', 'task']);
      expect(await names(`key != ${k.bug} AND type = Bug`)).toEqual([]);
      expect(await names('summary ~ login')).toEqual(['bug']);
      expect(await names('summary ~ "fails on"')).toEqual(['bug']);
      expect(await names('summary !~ item AND type = Bug')).toEqual(['bug']);
      expect(await names('summary = "Login fails on retry"')).toEqual(['bug']);
      expect(await names('description ~ timeout')).toEqual(['bug']);
      expect(await names('description ~ "<b>"')).toEqual([]);
      expect(await names('description IS EMPTY AND type = Task')).toEqual(['plain', 'task']);
      expect(await names('comment ~ rollback')).toEqual(['task']);
      expect(await names('text ~ rollback')).toEqual(['task']);
      expect(await names('text ~ auth')).toEqual(['bug']);
      expect(await names('text ~ "%"')).toEqual([]);
    });

    it('numbers, durations and flags', async () => {
      expect(await names('"story points" = 5')).toEqual(['bug']);
      expect(await names('storyPoints > 3')).toEqual(['bug']);
      expect(await names('storyPoints IS EMPTY AND type = Story')).toEqual(['story']);
      expect(await names('"original estimate" = "2h"')).toEqual(['bug']);
      expect(await names('"original estimate" = 2')).toEqual(['bug']);
      expect(await names('originalEstimate >= "1d"')).toEqual(['story']);
      expect(await names('originalEstimate < "1d"')).toEqual(['bug']);
      expect(await names('"time spent" = 0 AND type = Bug')).toEqual(['bug']);
      expect(await names('flagged = true')).toEqual(['task']);
      expect(await names('flagged = false AND type = Task')).toEqual(['plain']);
      expect(await names('flagged != true AND type = Task')).toEqual(['plain']);
    });

    it('dates: literals, relative values, functions and date-only fields', async () => {
      expect(await names(`due = ${day(0)}`)).toEqual(['bug']);
      expect(await names(`due > ${day(0)}`)).toEqual(['story']);
      expect(await names(`due >= ${day(0)} AND due <= ${day(10)}`)).toEqual(['bug', 'story']);
      expect(await names('due IS EMPTY AND type = Task')).toEqual(['plain', 'task']);
      expect(await names('due >= startOfDay() AND due <= endOfWeek("+2w")')).toEqual(['bug', 'story']);
      expect(await names('due < "+5d" AND due > "-1d"')).toEqual(['bug']);
      expect(await names('created > "-1d" AND type = Task')).toEqual(['task']);
      expect(await names('created < "-5d"')).toEqual(['plain']);
      expect(await names(`created < ${day(-9)}`)).toEqual(['plain']);
      expect(await names(`created = ${day(0)} AND type = Bug`)).toEqual(['bug']);
      expect(await names(`created != ${day(0)}`)).toEqual(['plain']);
      expect(await names('created >= startOfDay("-1d") AND type = Bug')).toEqual(['bug']);
      expect(await names('updated >= now()')).toEqual([]);
      expect(await names('updated <= now() AND type = Bug')).toEqual(['bug']);
      expect(await names('resolved >= startOfDay()')).toEqual(['sub']);
      expect(await names('resolved IS EMPTY AND type = Bug')).toEqual(['bug']);
      expect(await names('created >= startOfMonth("-1y") AND created <= endOfMonth() AND type = Bug')).toEqual(['bug']);
      expect(await names(`created > "${day(-30)} 09:30" AND type = Bug`)).toEqual(['bug']);
    });

    it('sprints', async () => {
      expect(await names('sprint = "Sprint Q"')).toEqual(['bug']);
      expect(await names('sprint IN openSprints()')).toEqual(['bug']);
      expect(await names('sprint IS EMPTY AND type = Bug')).toEqual([]);
      expect(await names('sprint IS NOT EMPTY')).toEqual(['bug']);
      expect(await names('sprint != "Sprint Q" AND type IN (Bug, Task)')).toEqual(['plain', 'task']);
    });

    it('combines with AND, OR, NOT and parentheses', async () => {
      expect(await names('type = Bug OR type = Story')).toEqual(['bug', 'story']);
      expect(await names('type = Bug OR (type = Task AND flagged = true)')).toEqual(['bug', 'task']);
      expect(await names('NOT type IN (Bug, Story, Epic, Sub-task, Task)')).toEqual([]);
      expect(await names('NOT (type = Task OR type = Epic OR type = Sub-task)')).toEqual(['bug', 'story']);
      expect(await names('type = Task AND NOT flagged = true')).toEqual(['plain']);
    });

    it('sorts by several fields, nulls last, with priority DESC meaning highest first', async () => {
      expect(await keys('type IN (Bug, Task, Story) ORDER BY priority DESC')).toEqual([k.bug, k.task, k.story, k.plain]);
      expect(await keys('type IN (Bug, Task, Story) ORDER BY priority ASC')).toEqual([k.plain, k.story, k.task, k.bug]);
      expect(await keys('type = Task ORDER BY summary DESC')).toEqual([k.task, k.plain]);
      expect(await keys('type IN (Bug, Story, Task) ORDER BY due ASC, key DESC')).toEqual([k.bug, k.story, k.plain, k.task]);
      expect(await keys('type = Task ORDER BY assignee ASC')).toEqual([k.task, k.plain]);
      expect(await keys(`space = ${key} AND type = Task ORDER BY key ASC`)).toEqual([k.task, k.plain]);
      expect(await keys(`space = ${key} ORDER BY created ASC`)).toContain(k.plain);
      expect((await keys(`space = ${key} ORDER BY created ASC`))[0]).toBe(k.plain);
      expect(await keys(`type = Task ORDER BY rank DESC`)).toEqual([k.plain, k.task]);
    });

    it('pages with a total', async () => {
      const first = (await me.agent.post('/api/v1/work-items/search').send({ query: `space = ${key} ORDER BY key`, limit: 2 })).body;
      expect(first.total).toBe(6);
      expect(first.items).toHaveLength(2);
      const rest = (await me.agent.post('/api/v1/work-items/search').send({ query: `space = ${key} ORDER BY key`, limit: 2, offset: 4 })).body;
      expect(rest.items.map((i: { key: string }) => i.key)).toEqual([k.sub, k.plain]);
    });
  });

  describe('permissions and safety', () => {
    it('never returns what the caller cannot see, whatever the query says', async () => {
      // To an outsider the space does not exist: no results and no hint (P-14).
      expect((await run(outsider, `space = ${key}`)).status).toBe(400);
      expect(await keys(`key = ${k.bug} OR status = "To Do"`, outsider)).toEqual([]);
      expect(await keys('', outsider)).not.toContain(k.bug);
      const total = (await outsider.agent.post('/api/v1/work-items/search').send({ query: 'NOT status = "Done"' })).body;
      expect(total.items.map((i: { key: string }) => i.key)).not.toContain(k.bug);
      // Archived items leave search (P-43).
      await me.agent.post(`/api/v1/work-items/${k.plain}/archive`).expect(200);
      expect(await keys(`key = ${k.plain}`)).toEqual([]);
      await me.agent.post(`/api/v1/work-items/${k.plain}/restore`).expect(200);
      expect(await keys(`key = ${k.plain}`)).toEqual([k.plain]);
    });

    it('treats every value as data: quotes, comments, semicolons, wildcards and backslashes', async () => {
      const attacks = [
        `summary ~ "' OR 1=1 --"`,
        `summary ~ "\\"; DROP TABLE work_items; --"`,
        `summary = "x' ); DELETE FROM users; --"`,
        `labels = "x') OR ('1'='1"`,
        `assignee = "' UNION SELECT id FROM users --"`,
        `summary ~ "%"`,
        `summary ~ "_"`,
        `summary ~ "\\\\"`,
        `text ~ "$1"`,
        `comment ~ "'; SELECT pg_sleep(5); --"`,
      ];
      for (const q of attacks) {
        const started = Date.now();
        const res = await run(me, q);
        expect([200, 400], `${q} -> ${res.status}`).toContain(res.status);
        if (res.status === 200) expect(res.body.items, q).toEqual([]);
        expect(Date.now() - started).toBeLessThan(4000);
      }
      // Wildcards are literal: "%" does not match everything.
      expect(await keys('summary ~ "%"')).toEqual([]);
      // The tables are still there.
      expect(await names(`key = ${k.bug}`)).toEqual(['bug']);
      expect((await h.db.selectFrom('users').select('id').where('id', '=', me.id).executeTakeFirst())?.id).toBe(me.id);
    });
  });

  describe('metadata and autocomplete', () => {
    it('lists fields, operators and functions', async () => {
      const meta = (await me.agent.get('/api/v1/iql/metadata').expect(200)).body;
      const status = meta.fields.find((f: { name: string }) => f.name === 'status');
      expect(status).toMatchObject({ kind: 'reference', operators: ['=', '!=', 'IN', 'NOT IN', 'WAS', 'WAS NOT', 'WAS IN', 'WAS NOT IN', 'CHANGED'], sortable: true, custom: false });
      expect(meta.fields.find((f: { name: string }) => f.name === 'summary').operators).toContain('~');
      expect(meta.functions.map((f: { name: string }) => f.name)).toEqual(expect.arrayContaining(['currentUser', 'membersOf', 'now', 'startOfDay', 'startOfWeek', 'endOfWeek', 'openSprints']));
      expect(meta.keywords).toContain('ORDER BY');
    });

    it('suggests values scoped to what the caller can see', async () => {
      const values = async (field: string, prefix = '', who: Person = me) => (await who.agent.get('/api/v1/iql/values').query({ field, prefix }).expect(200)).body.items as { value: string; user: { id: number } | null }[];
      expect((await values('status', 'in')).map((v) => v.value)).toEqual(['In Progress']);
      expect((await values('statusCategory')).map((v) => v.value)).toEqual(['To Do', 'In Progress', 'Done']);
      expect((await values('type', 'bu')).map((v) => v.value)).toEqual(['Bug']);
      expect((await values('component')).map((v) => v.value)).toContain('Web portal');
      expect(await values('component', '', outsider)).toEqual([]);
      expect((await values('fixVersion')).map((v) => v.value)).toContain('1.0');
      expect((await values('labels', 'x')).map((v) => v.value)).toEqual(['x']);
      expect(await values('labels', 'x', outsider)).toEqual([]);
      expect((await values('sprint', 'sprint q')).map((v) => v.value)).toEqual(['Sprint Q']);
      expect((await values('space', key.slice(0, 3))).map((v) => v.value)).toContain(key);
      expect((await values('assignee', 'mia'))[0].user?.id).toBe(me.id);
      expect(await values('nonsense')).toEqual([]);
    });
  });
});
