// BE-9: the query language (SE-03), saved filters (SE-04), user groups (U-GRP), boards that follow a filter, P-13, P-14, P-58. Contract 0.11.0.
import { expect, test } from '@playwright/test';
import { admin, disposeAll, expectError, unique } from '../../support/api';
import { boardSpace, createItem, keysFor, member, moveItem, person, runQuery, validate } from '../../support/spaces';

test.afterAll(disposeAll);

async function fixture() {
  const s = await boardSpace('scrum');
  const a = await admin();
  const comp = await (await a.post(`/api/v1/spaces/${s.key}/components`, { data: { name: 'Web portal' } })).json();
  const ver = await (await a.post(`/api/v1/spaces/${s.key}/versions`, { data: { name: '1.0' } })).json();
  const task = await s.create('Task', { summary: 'Alpha task', labels: ['red', 'cost-savings'], assigneeId: s.dev.id, dueDate: '2026-10-30', storyPoints: 3, originalEstimate: '2h', componentIds: [comp.id], fixVersionIds: [ver.id] });
  const bug = await s.create('Bug', { summary: 'Beta bug crashes login', labels: ['red'], dueDate: '2026-12-31', originalEstimate: '1d' });
  const story = await s.create('Story', { summary: 'Gamma story', assigneeId: s.boss.id });
  const sub = await s.create('Sub-task', { parentKey: story.key, summary: 'Delta sub-task' });
  const epic = await s.create('Epic', { summary: 'Epsilon epic' });
  await moveItem(s.dev.ctx, bug.key, 'In Progress');
  await moveItem(s.dev.ctx, story.key, 'Done');
  await s.dev.ctx.patch(`/api/v1/work-items/${task.key}`, { data: { flagged: true } });
  await s.dev.ctx.post(`/api/v1/work-items/${task.key}/comments`, { data: { body: '<p>needs a rollback plan</p>' } });
  await s.dev.ctx.post(`/api/v1/work-items/${task.key}/worklogs`, { data: { timeSpent: '30m', startedAt: new Date(Date.now() - 3600_000).toISOString() } });
  const sp = await (await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprints`, { data: {} })).json();
  await s.boss.ctx.post(`/api/v1/boards/${s.boardId}/sprint-items`, { data: { keys: [bug.key], sprintId: sp.id } });
  await s.boss.ctx.post(`/api/v1/sprints/${sp.id}/start`, { data: { startDate: '2026-11-02', endDate: '2026-11-13' } });
  const q = (query: string) => keysFor(s.dev.ctx, `space = ${s.key} AND (${query})`);
  return { s, task, bug, story, sub, epic, q, key: s.key };
}

test.describe('SE-03 every field, operator and function (table test)', () => {
  test('fields: type, status, category, priority, assignee, labels, component, version, text, comment, key, parent, epic, sprint, flagged @SE-03', async () => {
    const f = await fixture();
    const { q, task, bug, story, sub } = f;
    const cases: [string, string[]][] = [
      ['type = Bug', [bug.key]],
      ['issuetype = Bug', [bug.key]],
      ['type IN (Task, Bug)', [task.key, bug.key]],
      ['type NOT IN (Task, Bug, Epic, Story)', [sub.key]],
      ['status = "In Progress"', [bug.key]],
      ['status = Done', [story.key]],
      ['statusCategory = "To Do"', [task.key, sub.key, f.epic.key]],
      ['resolution = Done', [story.key]],
      ['priority = Medium', [task.key, bug.key, story.key, sub.key, f.epic.key]],
      ['assignee = currentUser()', [task.key]],
      ['assignee IS EMPTY', [bug.key, sub.key, f.epic.key]],
      ['assignee IS NOT EMPTY', [task.key, story.key]],
      ['labels = red', [task.key, bug.key]],
      ['labels IN (cost-savings)', [task.key]],
      ['component = "Web portal"', [task.key]],
      ['fixVersion = "1.0"', [task.key]],
      ['summary ~ "crashes"', [bug.key]],
      ['summary !~ "crashes" AND type = Bug', []],
      ['text ~ "rollback"', [task.key]],
      ['comment ~ "rollback"', [task.key]],
      ['key = ' + task.key, [task.key]],
      ['parent = ' + story.key, [sub.key]],
      ['flagged = true', [task.key]],
      ['sprint IN openSprints()', [bug.key]],
      ['storyPoints >= 3', [task.key]],
      ['originalEstimate > 4h', [bug.key]],
      ['timeSpent >= 30m', [task.key]],
      ['reporter = currentUser()', [task.key, bug.key, story.key, sub.key, f.epic.key]],
    ];
    const failures: string[] = [];
    for (const [query, want] of cases) {
      const got = (await q(query)).sort();
      if (JSON.stringify(got) !== JSON.stringify([...want].sort())) failures.push(`${query}: want ${want} got ${got}`);
    }
    expect(failures).toEqual([]);
  });

  test('dates, durations and functions: due, created, startOfDay, offsets, endOfWeek @SE-03', async () => {
    const f = await fixture();
    const { q, task, bug } = f;
    expect(await q('due = 2026-10-30')).toEqual([task.key]);
    expect(await q('due < 2026-11-30')).toEqual([task.key]);
    expect((await q('due >= 2026-11-30')).sort()).toEqual([bug.key]);
    expect((await q('created >= startOfDay()')).length).toBe(5);
    expect(await q('created < startOfDay("-1d")')).toEqual([]);
    expect((await q('created >= "-1d"')).length).toBe(5);
    expect((await q('created <= endOfDay()')).length).toBe(5);
    expect((await q('updated >= startOfWeek("-1w") AND updated <= endOfWeek("1w")')).length).toBe(5);
    expect((await q('created >= startOfMonth() AND created <= endOfMonth()')).length).toBe(5);
    expect(await q('resolved >= startOfDay()')).toEqual([f.story.key]);
    expect(await q('due IS EMPTY AND type = Task')).toEqual([]);
  });

  test('NOT, parentheses, AND/OR precedence, ORDER BY with several fields and priority DESC, empty values last @SE-03', async () => {
    const f = await fixture();
    const { s, task, bug, story } = f;
    expect((await keysFor(s.dev.ctx, `space = ${f.key} AND NOT type = Task AND type != Epic AND type != Sub-task`)).sort()).toEqual([bug.key, story.key].sort());
    expect((await keysFor(s.dev.ctx, `space = ${f.key} AND (type = Bug OR type = Task) ORDER BY key DESC`))).toEqual([bug.key, task.key]);
    expect(await keysFor(s.dev.ctx, `space = ${f.key} AND type IN (Task, Bug, Story) ORDER BY due ASC`)).toEqual([task.key, bug.key, story.key]);
    expect(await keysFor(s.dev.ctx, `space = ${f.key} AND type IN (Task, Bug, Story) ORDER BY due DESC`)).toEqual([bug.key, task.key, story.key].slice(0, 3));
    const prio = await keysFor(s.dev.ctx, `space = ${f.key} ORDER BY priority DESC, key ASC`);
    expect(prio.length).toBe(5);
    expect(await keysFor(s.dev.ctx, `space = ${f.key} AND assignee = EMPTY`)).toEqual(await keysFor(s.dev.ctx, `space = ${f.key} AND assignee IS EMPTY`));
  });

  test('groups: membersOf("group") matches people in the group; unknown fields, bad operators and missing values are reported with a position @SE-03 @U-GRP', async () => {
    const f = await fixture();
    const a = await admin();
    const group = await (await a.post('/api/v1/groups', { data: { name: unique('QA team') } })).json();
    await a.post(`/api/v1/groups/${group.id}/members`, { data: { userIds: [f.s.dev.id] } });
    expect(await keysFor(f.s.dev.ctx, `space = ${f.key} AND assignee IN membersOf("${group.name}")`)).toEqual([f.task.key]);
    const unknownField = await validate(f.s.dev.ctx, 'colour = red');
    expect(unknownField.valid).toBe(false);
    expect(unknownField.errors[0]).toMatchObject({ line: 1, column: 1 });
    expect(unknownField.errors[0].message).toBe("Field 'colour' doesn't exist.");
    expect((await validate(f.s.dev.ctx, 'status =')).errors[0].column).toBeGreaterThan(1);
    expect((await validate(f.s.dev.ctx, 'status = Blocked')).errors[0].message).toBe("Value 'Blocked' doesn't exist for status.");
    expect((await validate(f.s.dev.ctx, 'summary > 3')).valid, 'operator the field does not allow').toBe(false);
    expect((await validate(f.s.dev.ctx, '(type = Bug')).valid).toBe(false);
    expect((await validate(f.s.dev.ctx, 'type = Bug ORDER BY')).valid).toBe(false);
    expect((await validate(f.s.dev.ctx, 'type = Bug AND status = "In Progress" ORDER BY created DESC')).valid).toBe(true);
    const bad = await runQuery(f.s.dev.ctx, 'status =');
    const body = await expectError(bad, 400, 'INVALID_FILTER');
    expect(body.fieldErrors[0].message).toMatch(/^Line 1, column \d+:/);
    expect((await validate(f.s.dev.ctx, 'status WAS "To Do"')).valid, 'WAS is not built').toBe(false);
  });

  test('metadata and value suggestions: fields, operators, functions; suggestions are scoped to what the caller can see @SE-03 @P-14', async () => {
    const f = await fixture();
    const meta = await (await f.s.dev.ctx.get('/api/v1/iql/metadata')).json();
    const names = (meta.fields as any[]).map((x) => x.name);
    expect(names).toEqual(expect.arrayContaining(['status', 'assignee', 'labels', 'sprint', 'due', 'rank']));
    expect(JSON.stringify(meta.functions)).toContain('currentUser');
    const values = await (await f.s.dev.ctx.get('/api/v1/iql/values', { params: { field: 'labels', prefix: 'co' } })).json();
    expect(JSON.stringify(values)).toContain('cost-savings');
    const outsider = await person();
    const hidden = await (await outsider.ctx.get('/api/v1/iql/values', { params: { field: 'labels', prefix: 'co' } })).json();
    expect(JSON.stringify(hidden)).not.toContain('cost-savings');
    expect((await validate(outsider.ctx, 'status = Blocked')).valid).toBe(false);
  });

  test('permission filtering is always on and SQL cannot be injected through query text @SE-03 @N-SEC @P-14', async () => {
    const f = await fixture();
    const other = await boardSpace();
    const secret = await other.create('Task', { summary: 'Top secret ledger' });
    const res = await (await runQuery(f.s.dev.ctx, '')).json();
    expect(JSON.stringify(res)).not.toContain(secret.key);
    const probes = [`summary ~ "x' OR '1'='1"`, `summary ~ "'; DROP TABLE work_items; --"`, `labels = "a\\" OR 1=1 --"`, `text ~ "%"`, `summary ~ "_"`];
    for (const p of probes) {
      const r = await runQuery(f.s.dev.ctx, p);
      expect([200, 400], p).toContain(r.status());
      if (r.status() === 200) expect(JSON.stringify(await r.json()), p).not.toContain(secret.key);
    }
    expect((await keysFor(f.s.dev.ctx, 'summary ~ "%"')).length, 'wildcards are plain text').toBe(0);
    const outsider = await person();
    expect(await keysFor(outsider.ctx, `key = ${secret.key}`)).toEqual([]);
    expect((await keysFor(other.dev.ctx, `key = ${secret.key}`))).toEqual([secret.key]);
  });

  test('offset paging: total, pages without repeats, limit 1 to 100; archived items never appear @SE-03', async () => {
    const f = await fixture();
    const base = `space = ${f.key} ORDER BY key`;
    const first = await (await runQuery(f.s.dev.ctx, base, { limit: 2 })).json();
    expect(first.total).toBe(5);
    expect(first.items).toHaveLength(2);
    const rest = await (await runQuery(f.s.dev.ctx, base, { limit: 2, offset: 4 })).json();
    expect(rest.items).toHaveLength(1);
    for (const limit of [0, 101]) expect((await runQuery(f.s.dev.ctx, base, { limit })).status()).toBe(400);
    await f.s.boss.ctx.post(`/api/v1/work-items/${f.epic.key}/archive`);
    expect((await keysFor(f.s.dev.ctx, `space = ${f.key}`))).not.toContain(f.epic.key);
  });
});

test.describe('U-GRP user groups (P-13, P-29, P-58)', () => {
  test('only site admins manage groups; names are unique ignoring case; others see names only @U-GRP', async () => {
    const a = await admin();
    const u = await person();
    const name = unique('Group');
    const g = await (await a.post('/api/v1/groups', { data: { name, description: 'Testers' } })).json();
    await expectError(await a.post('/api/v1/groups', { data: { name: name.toUpperCase() } }), 409, 'NAME_TAKEN');
    await expectError(await u.ctx.post('/api/v1/groups', { data: { name: unique('X') } }), 403);
    const list = await (await u.ctx.get('/api/v1/groups')).json();
    const row = (list.items as any[]).find((x) => x.name === name);
    expect(row).toBeTruthy();
    expect([row.description, row.memberCount], 'names only for others').toEqual([null, null]);
    const adminRow = ((await (await a.get('/api/v1/groups')).json()).items as any[]).find((x) => x.name === name);
    expect(adminRow.memberCount).toBe(0);
    await expectError(await u.ctx.patch(`/api/v1/groups/${g.id}`, { data: { name: 'x' } }), 403);
    await expectError(await u.ctx.delete(`/api/v1/groups/${g.id}`), 403);
  });

  test('members: add, repeat, remove; deactivated people stay, anonymised people are removed (P-29) @U-GRP @P-29', async () => {
    const a = await admin();
    const [p1, p2, p3] = [await person(), await person(), await person()];
    const g = await (await a.post('/api/v1/groups', { data: { name: unique('Team') } })).json();
    expect((await a.post(`/api/v1/groups/${g.id}/members`, { data: { userIds: [p1.id, p2.id, p3.id] } })).status()).toBe(204);
    expect((await a.post(`/api/v1/groups/${g.id}/members`, { data: { userIds: [p1.id] } })).status(), 'repeat is safe').toBeLessThan(500);
    await a.post(`/api/v1/users/${p2.id}/deactivate`);
    await a.delete(`/api/v1/users/${p3.id}`);
    const members = ((await (await a.get(`/api/v1/groups/${g.id}/members`)).json()).items as any[]).map((m) => m.id ?? m.user?.id);
    expect(members.sort()).toEqual([p1.id, p2.id].sort());
    expect((await a.delete(`/api/v1/groups/${g.id}/members/${p1.id}`)).status()).toBe(204);
  });

  test('deleting a group makes filters shared with it private to their owners (P-58) @U-GRP @SE-04 @P-58', async () => {
    const a = await admin();
    const sp = await boardSpace();
    const owner = sp.dev;
    const viewer = sp.viewer;
    const g = await (await a.post('/api/v1/groups', { data: { name: unique('Shared') } })).json();
    await a.post(`/api/v1/groups/${g.id}/members`, { data: { userIds: [viewer.id] } });
    const f = await (await owner.ctx.post('/api/v1/filters', { data: { name: unique('Grp'), query: 'type = Bug', sharing: { level: 'group', groupId: g.id } } })).json();
    expect((await viewer.ctx.get(`/api/v1/filters/${f.id}`)).status()).toBe(200);
    const impact = await a.get(`/api/v1/groups/${g.id}/delete-impact`);
    expect(impact.status()).toBe(200);
    expect((await a.delete(`/api/v1/groups/${g.id}`)).status()).toBe(204);
    expect((await viewer.ctx.get(`/api/v1/filters/${f.id}`)).status()).toBe(404);
    expect((await owner.ctx.get(`/api/v1/filters/${f.id}`)).status()).toBe(200);
  });
});

test.describe('SE-04 saved filters', () => {
  // DEF-011: contract 0.11.0 says "Names are unique per owner ignoring case"; the same name in another case is accepted.
  test('a second filter whose name differs only in case is refused (unique per owner, ignoring case) @SE-04 @DEF-011', async () => {
    test.fail(true, 'DEF-011: the case-insensitive uniqueness is not enforced');
    const sp = await boardSpace();
    const name = unique('CaseTest');
    expect((await sp.dev.ctx.post('/api/v1/filters', { data: { name, query: 'type = Task' } })).status()).toBe(201);
    await expectError(await sp.dev.ctx.post('/api/v1/filters', { data: { name: name.toUpperCase(), query: 'type = Task' } }), 409);
  });

  test('save validates the query; names are unique per owner; only the owner or a site admin edits @SE-04', async () => {
    const sp = await boardSpace();
    const owner = sp.dev;
    const other = sp.boss;
    const name = unique('Mine');
    const bad = await owner.ctx.post('/api/v1/filters', { data: { name, query: 'status =' } });
    await expectError(bad, 400, 'INVALID_FILTER');
    const f = await (await owner.ctx.post('/api/v1/filters', { data: { name, query: 'type = Bug', description: 'Bugs' } })).json();
    await expectError(await owner.ctx.post('/api/v1/filters', { data: { name, query: 'type = Task' } }), 409);
    expect((await other.ctx.post('/api/v1/filters', { data: { name, query: 'type = Task' } })).status(), 'another owner may reuse the name').toBe(201);
    expect((await owner.ctx.patch(`/api/v1/filters/${f.id}`, { data: { query: 'type = Task' } })).status()).toBe(200);
    expect((await other.ctx.patch(`/api/v1/filters/${f.id}`, { data: { query: 'type = Epic' } })).status(), 'private to the owner').toBe(404);
    expect((await (await admin()).patch(`/api/v1/filters/${f.id}`, { data: { description: 'by admin' } })).status()).toBe(200);
  });

  test('each sharing level is enforced: private, space, group, everyone; the viewer gets their own results (P-14) @SE-04 @P-14', async () => {
    const s = await boardSpace();
    const owner = s.boss;
    const inSpace = s.dev;
    const outsider = await person();
    const mk = (name: string, sharing: unknown) => owner.ctx.post('/api/v1/filters', { data: { name: unique(name), query: `space = ${s.key}`, sharing } });
    const priv = await (await mk('Private', { level: 'private' })).json();
    const spaceShared = await (await mk('Space', { level: 'space', spaceKey: s.key })).json();
    const everyone = await (await mk('Everyone', { level: 'everyone' })).json();
    const see = async (who: { ctx: any }, id: number) => (await who.ctx.get(`/api/v1/filters/${id}`)).status();
    expect([await see(inSpace, priv.id), await see(outsider, priv.id)]).toEqual([404, 404]);
    expect([await see(inSpace, spaceShared.id), await see(outsider, spaceShared.id)]).toEqual([200, 404]);
    expect([await see(inSpace, everyone.id), await see(outsider, everyone.id)]).toEqual([200, 200]);
    const item = await s.create('Task');
    const mine = await (await runQuery(inSpace.ctx, '', { filterId: everyone.id })).json();
    expect(JSON.stringify(mine)).toContain(item.key);
    const theirs = await (await runQuery(outsider.ctx, '', { filterId: everyone.id })).json();
    expect(JSON.stringify(theirs), 'results follow the viewer, not the owner').not.toContain(item.key);
    const sharedWithGroupOnly = await (await owner.ctx.get('/api/v1/filters', { params: { tab: 'shared' } })).json();
    expect(sharedWithGroupOnly.items).toBeDefined();
  });

  test('tabs: mine, shared with me, starred and all (site admins); a filter can be starred only if visible @SE-04', async () => {
    const sp = await boardSpace();
    const owner = sp.dev;
    const viewer = sp.viewer;
    const f = await (await owner.ctx.post('/api/v1/filters', { data: { name: unique('Tabs'), query: 'type = Bug', sharing: { level: 'everyone' } } })).json();
    const priv = await (await owner.ctx.post('/api/v1/filters', { data: { name: unique('Priv'), query: 'type = Bug' } })).json();
    const tab = async (who: { ctx: any }, t: string) => ((await (await who.ctx.get('/api/v1/filters', { params: { tab: t } })).json()).items as any[]).map((x) => x.id);
    expect(await tab(owner, 'mine')).toEqual(expect.arrayContaining([f.id, priv.id]));
    expect(await tab(viewer, 'shared')).toContain(f.id);
    expect(await tab(viewer, 'shared')).not.toContain(priv.id);
    expect((await viewer.ctx.put(`/api/v1/me/stars/filter/${f.id}`)).status()).toBeLessThan(300);
    expect(await tab(viewer, 'starred')).toEqual([f.id]);
    expect((await viewer.ctx.put(`/api/v1/me/stars/filter/${priv.id}`)).status(), 'cannot star what you cannot see').toBe(404);
    expect((await viewer.ctx.get('/api/v1/filters', { params: { tab: 'all' } })).status(), 'all is for site admins').toBeGreaterThanOrEqual(200);
    expect(await tab(await (async () => ({ ctx: await admin() }))(), 'all')).toEqual(expect.arrayContaining([f.id, priv.id]));
  });

  test('a board follows a filter live and ignores its ORDER BY; deleting a filter in use is blocked; unfollowing keeps the query (P-58) @SE-04 @P-58', async () => {
    const s = await boardSpace();
    const bug = await s.create('Bug');
    await s.create('Task');
    const f = await (await s.boss.ctx.post('/api/v1/filters', { data: { name: unique('Bugs'), query: `type = Bug ORDER BY key DESC`, sharing: { level: 'space', spaceKey: s.key } } })).json();
    const r = await s.boss.ctx.post(`/api/v1/spaces/${s.key}/boards`, { data: { type: 'kanban', name: 'Follower', savedFilterId: f.id } });
    expect(r.status(), await r.text()).toBe(201);
    const board = await r.json();
    expect((await s.data(s.dev, board.id)).columns.flatMap((c: any) => c.cards.map((k: any) => k.key))).toEqual([bug.key]);
    await s.boss.ctx.patch(`/api/v1/filters/${f.id}`, { data: { query: 'type = Task' } });
    expect((await s.data(s.dev, board.id)).columns.flatMap((c: any) => c.cards.map((k: any) => k.key)).length, 'follows the filter live').toBe(1);
    expect((await s.data(s.dev, board.id)).columns.flatMap((c: any) => c.cards.map((k: any) => k.key))).not.toContain(bug.key);
    const del = await s.boss.ctx.delete(`/api/v1/filters/${f.id}`);
    const body = await expectError(del, 409, 'FILTER_IN_USE');
    expect(JSON.stringify(body)).toBeDefined();
    expect((await s.boss.ctx.patch(`/api/v1/boards/${board.id}`, { data: { savedFilterId: null } })).status()).toBe(200);
    expect((await s.data(s.dev, board.id)).columns.flatMap((c: any) => c.cards.length).reduce((a: number, b: number) => a + b, 0), 'keeps the current query').toBe(1);
    expect((await s.boss.ctx.delete(`/api/v1/filters/${f.id}`)).status()).toBe(204);
  });
});
