import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Agent, createHarness } from './helpers/harness';

type H = Awaited<ReturnType<typeof createHarness>>;
type Person = { id: number; agent: Agent };

describe('Scrum board settings (BE-12)', () => {
  let h: H;
  let admin: Person;

  beforeAll(async () => {
    h = await createHarness();
    admin = await h.person('admin');
  });
  afterAll(() => h.app.close());

  let counter = 0;
  async function scrum(template: 'scrum' | 'kanban' = 'scrum') {
    const key = h.spaceKey();
    await admin.agent.post('/api/v1/spaces').send({ template, name: key, key }).expect(201);
    const types = (await admin.agent.get(`/api/v1/spaces/${key}/work-types`)).body.items as { id: number; name: string }[];
    const roles = (await admin.agent.get(`/api/v1/spaces/${key}/roles`)).body.items as { id: number; name: string }[];
    const join = async (role: string): Promise<Person> => {
      const p = await h.person();
      await admin.agent.post(`/api/v1/spaces/${key}/members`).send({ userIds: [p.id], roleId: roles.find((r) => r.name === role)!.id }).expect(204);
      return p;
    };
    const member = await join('Member');
    const boss = await join('Administrator');
    const boardId = (await admin.agent.get(`/api/v1/spaces/${key}`)).body.boards[0].id as number;
    const create = async (name = 'Task', extra: Record<string, unknown> = {}) =>
      (await member.agent.post(`/api/v1/spaces/${key}/work-items`).send({ workTypeId: types.find((t) => t.name === name)!.id, summary: `${name} ${++counter}`, ...extra }).expect(201)).body;
    const save = (section: string, body: unknown, who: Person = boss, board = boardId) => who.agent.put(`/api/v1/boards/${board}/settings/${section}`).send(body as object);
    const sprintWith = async (keys: string[]) => {
      const sp = (await boss.agent.post(`/api/v1/boards/${boardId}/sprints`).send({}).expect(201)).body;
      await boss.agent.post(`/api/v1/boards/${boardId}/sprint-items`).send({ keys, sprintId: sp.id }).expect(200);
      return sp;
    };
    return { key, join, member, boss, boardId, create, save, sprintWith };
  }

  it('lets board administrators in, and only them, for settings and columns but not delete or release (SC-18)', async () => {
    const s = await scrum();
    const lead = await s.join('Member');
    await s.member.agent.get(`/api/v1/boards/${s.boardId}/settings`).expect(403);
    await s.member.agent.put(`/api/v1/boards/${s.boardId}/settings/admins`).send({ userIds: [lead.id] }).expect(403);
    const set = (await s.boss.agent.put(`/api/v1/boards/${s.boardId}/settings/admins`).send({ userIds: [lead.id] }).expect(200)).body;
    expect(set.admins.map((a: { id: number }) => a.id)).toEqual([lead.id]);
    expect((await lead.agent.get(`/api/v1/boards/${s.boardId}`)).body).toMatchObject({ canConfigure: true, canAdminister: false });
    expect((await s.member.agent.get(`/api/v1/boards/${s.boardId}`)).body.canConfigure).toBe(false);
    await lead.agent.get(`/api/v1/boards/${s.boardId}/settings`).expect(200);
    await lead.agent.patch(`/api/v1/boards/${s.boardId}`).send({ name: 'Renamed' }).expect(200);
    const board = (await lead.agent.get(`/api/v1/boards/${s.boardId}`)).body;
    await lead.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: board.columns.map((c: { id: number; name: string; statuses: { id: number }[] }) => ({ id: c.id, name: c.name, statusIds: c.statuses.map((x) => x.id) })) }).expect(200);
    await s.boss.agent.post(`/api/v1/spaces/${s.key}/boards`).send({ type: 'scrum', name: 'Other' }).expect(201);
    await lead.agent.delete(`/api/v1/boards/${s.boardId}`).expect(403);
    await lead.agent.post(`/api/v1/boards/${s.boardId}/release`).send({ name: '1' }).expect(403);
    await lead.agent.post(`/api/v1/spaces/${s.key}/boards`).send({ type: 'scrum', name: 'Third' }).expect(403);
    // Only active people who can see the space; a former admin stays listed until removed.
    const outsider = await h.person();
    await s.boss.agent.put(`/api/v1/boards/${s.boardId}/settings/admins`).send({ userIds: [lead.id, outsider.id] }).expect(400);
    await s.boss.agent.put(`/api/v1/boards/${s.boardId}/settings/admins`).send({ userIds: [] }).expect(200);
    await lead.agent.get(`/api/v1/boards/${s.boardId}/settings`).expect(403);
  });

  it('tells the page whether the caller manages sprints', async () => {
    const s = await scrum();
    expect((await s.member.agent.get(`/api/v1/boards/${s.boardId}/data`)).body.canManageSprints).toBe(false);
    expect((await s.boss.agent.get(`/api/v1/boards/${s.boardId}/data`)).body.canManageSprints).toBe(true);
    expect((await s.member.agent.get(`/api/v1/boards/${s.boardId}/planning`)).body).toMatchObject({ canManage: false, canManageSprints: false });
    expect((await s.boss.agent.get(`/api/v1/boards/${s.boardId}/planning`)).body).toMatchObject({ canManage: true, canManageSprints: true });
  });

  it('returns every section with defaults on a new Scrum board', async () => {
    const s = await scrum();
    const all = (await s.boss.agent.get(`/api/v1/boards/${s.boardId}/settings`).expect(200)).body;
    expect(all).toMatchObject({
      admins: [],
      swimlanes: { base: 'none', queries: [] },
      quickFilters: [],
      cardColors: { by: 'none', rules: [] },
      cardLayout: { backlog: [], activeSprints: [], board: [] },
      estimation: { statistic: 'original_estimate', customFieldId: null, timeTracking: true },
      workingDays: { days: [1, 2, 3, 4, 5], nonWorkingDates: [] },
    });
  });

  it('evaluates swimlane queries on the server and refuses a bad query with its row (SC-19)', async () => {
    const s = await scrum();
    const bug = await s.create('Bug');
    const task = await s.create('Task', { labels: ['urgent'] });
    const other = await s.create('Task');
    const sp = await s.sprintWith([bug.key, task.key, other.key]);
    await s.boss.agent.post(`/api/v1/sprints/${sp.id}/start`).send({ startDate: '2026-11-02', endDate: '2026-11-06' }).expect(200);

    const bad = await s.save('swimlanes', { base: 'queries', queries: [{ name: 'A', query: 'type = Bug' }, { name: 'B', query: 'labels =' }] });
    expect(bad.status).toBe(400);
    expect(bad.body).toMatchObject({ code: 'INVALID_FILTER', fieldErrors: [{ field: 'queries.1.query' }] });
    expect((await s.save('swimlanes', { base: 'queries', queries: [{ name: 'A', query: 'type = Bug' }, { name: 'a', query: 'type = Task' }] })).status).toBe(400);
    expect((await s.save('swimlanes', { base: 'queries', queries: [] })).status).toBe(400);
    expect((await s.save('swimlanes', { base: 'queries', queries: [{ name: 'Bugs', query: 'type = Bug' }, { name: 'Urgent', query: 'labels = urgent' }] })).status).toBe(200);
    expect((await s.save('swimlanes', { base: 'epic' }, s.member)).status).toBe(403);

    const data = (await s.member.agent.get(`/api/v1/boards/${s.boardId}/data`).expect(200)).body;
    expect(data.display).toMatchObject({ swimlaneBase: 'queries', swimlaneNames: ['Bugs', 'Urgent'] });
    const lanes = Object.fromEntries(data.columns.flatMap((c: { cards: { key: string; swimlane: number | null }[] }) => c.cards).map((c: { key: string; swimlane: number | null }) => [c.key, c.swimlane]));
    expect(lanes).toEqual({ [bug.key]: 0, [task.key]: 1, [other.key]: null });

    const kanban = await scrum('kanban');
    expect((await kanban.save('swimlanes', { base: 'assignee' })).status).toBe(400);
  });

  it('saves quick filters, marks the cards that match, and limits them to 20 (SC-19)', async () => {
    const s = await scrum();
    const a = await s.create('Bug', { labels: ['x'] });
    const b = await s.create('Task');
    const spr = await s.sprintWith([a.key, b.key]);
    expect(spr.id).toBeGreaterThan(0);
    expect((await s.save('quick-filters', { filters: [{ name: 'Bugs', query: 'type = Bug' }, { name: 'bugs', query: 'type = Bug' }] })).status).toBe(400);
    expect((await s.save('quick-filters', { filters: [{ name: 'Bugs', query: 'type =' }] })).body.code).toBe('INVALID_FILTER');
    expect((await s.save('quick-filters', { filters: Array.from({ length: 21 }, (_, i) => ({ name: `F${i}`, query: 'type = Bug' })) })).status).toBe(400);
    const saved = (await s.save('quick-filters', { filters: [{ name: 'Bugs', query: 'type = Bug', description: 'Only bugs' }, { name: 'Labelled', query: 'labels = x' }] }).then((r) => r.body));
    expect(saved.quickFilters.map((q: { name: string }) => q.name)).toEqual(['Bugs', 'Labelled']);
    const plan = (await s.member.agent.get(`/api/v1/boards/${s.boardId}/planning`)).body;
    expect(plan.display.quickFilters).toHaveLength(2);
    const rows = plan.sprints[0].rows as { key: string; quickFilters: number[] }[];
    expect(rows.find((r) => r.key === a.key)!.quickFilters).toEqual([0, 1]);
    expect(rows.find((r) => r.key === b.key)!.quickFilters).toEqual([]);
  });

  it('colours cards by a mode or by queries, first match winning (SC-19)', async () => {
    const s = await scrum();
    const a = await s.create('Bug', { labels: ['x'] });
    const spr = await s.sprintWith([a.key]);
    await s.boss.agent.post(`/api/v1/sprints/${spr.id}/start`).send({ startDate: '2026-11-02', endDate: '2026-11-06' }).expect(200);
    expect((await s.save('card-colors', { by: 'queries', rules: [] })).status).toBe(400);
    expect((await s.save('card-colors', { by: 'queries', rules: [{ color: 'Not A Token', query: 'type = Bug' }] })).status).toBe(400);
    await s.save('card-colors', { by: 'queries', rules: [{ color: 'red', query: 'labels = nope' }, { color: 'blue', query: 'type = Bug' }, { color: 'green', query: 'type = Bug' }] }).then((r) => expect(r.status).toBe(200));
    const data = (await s.member.agent.get(`/api/v1/boards/${s.boardId}/data`)).body;
    expect(data.display).toMatchObject({ colorBy: 'queries', colorRules: ['red', 'blue', 'green'] });
    expect(data.columns.flatMap((c: { cards: { colorRule: number | null }[] }) => c.cards)[0].colorRule).toBe(1);
    await s.save('card-colors', { by: 'priority' }).then((r) => expect(r.body.cardColors).toEqual({ by: 'priority', rules: [] }));
  });

  it('keeps at most three extra card fields per page and carries their values (SC-19)', async () => {
    const s = await scrum();
    const component = (await s.boss.agent.post(`/api/v1/spaces/${s.key}/components`).send({ name: 'Web' }).expect(201)).body;
    const version = (await s.boss.agent.post(`/api/v1/spaces/${s.key}/versions`).send({ name: '1.0' }).expect(201)).body;
    const item = await s.create('Task', { componentIds: [component.id], fixVersionIds: [version.id] });
    await s.sprintWith([item.key]);
    expect((await s.save('card-layout', { backlog: ['labels', 'due_date', 'reporter', 'components'] })).status).toBe(400);
    expect((await s.save('card-layout', { backlog: ['labels', 'labels'] })).status).toBe(400);
    expect((await s.save('card-layout', { backlog: ['assignee'] })).status).toBe(400);
    const saved = (await s.save('card-layout', { backlog: ['components', 'fix_versions', 'reporter'] })).body;
    expect(saved.cardLayout).toEqual({ backlog: ['components', 'fix_versions', 'reporter'], activeSprints: [], board: [] });
    await s.save('card-layout', { activeSprints: ['labels'] }).then((r) => expect(r.body.cardLayout).toEqual({ backlog: ['components', 'fix_versions', 'reporter'], activeSprints: ['labels'], board: [] }));
    const plan = (await s.member.agent.get(`/api/v1/boards/${s.boardId}/planning`)).body;
    expect(plan.display.cardFields).toEqual(['components', 'fix_versions', 'reporter']);
    expect(plan.sprints[0].rows[0]).toMatchObject({ components: ['Web'], fixVersions: ['1.0'], reporter: { id: s.member.id } });
  });

  it('switches the estimation statistic without changing stored values (SC-20, P-52)', async () => {
    const s = await scrum();
    const item = await s.create('Task', { originalEstimate: '2h', storyPoints: 5 });
    await s.sprintWith([item.key]);
    const total = async () => (await s.member.agent.get(`/api/v1/boards/${s.boardId}/planning`)).body.sprints[0].totals.todo;
    expect(await total()).toEqual({ count: 1, estimate: 120 });
    await s.save('estimation', { statistic: 'story_points', timeTracking: true }).then((r) => expect(r.body.estimation.statistic).toBe('story_points'));
    expect(await total()).toEqual({ count: 1, estimate: 5 });
    await s.save('estimation', { statistic: 'issue_count', timeTracking: false }).then((r) => expect(r.body.estimation).toMatchObject({ statistic: 'issue_count', timeTracking: false }));
    expect(await total()).toEqual({ count: 1, estimate: 1 });
    expect((await s.member.agent.get(`/api/v1/work-items/${item.key}`)).body).toMatchObject({ originalEstimateMinutes: 120, storyPoints: 5 });
    expect((await s.member.agent.get(`/api/v1/boards/${s.boardId}/planning`)).body.display.timeTracking).toBe(false);
    expect((await s.save('estimation', { statistic: 'custom_field', timeTracking: true })).status).toBe(400);
    expect((await s.save('estimation', { statistic: 'custom_field', customFieldId: 999999, timeTracking: true })).status).toBe(400);
    const kanban = await scrum('kanban');
    expect((await kanban.save('estimation', { statistic: 'story_points', timeTracking: true })).status).toBe(400);
  });

  it('saves working days and non-working dates, and sprint presets follow them (SC-21)', async () => {
    const s = await scrum();
    expect((await s.save('working-days', { days: [], nonWorkingDates: [] })).status).toBe(400);
    expect((await s.save('working-days', { days: [8], nonWorkingDates: [] })).status).toBe(400);
    expect((await s.save('working-days', { days: [1, 2, 3, 4, 5], nonWorkingDates: [{ date: '2026-02-31' }] })).status).toBe(400);
    const saved = (await s.save('working-days', { days: [4, 1, 2, 3, 3], nonWorkingDates: [{ date: '2026-10-29', name: 'Holiday' }, { date: '2026-10-27' }] })).body;
    expect(saved.workingDays).toEqual({ days: [1, 2, 3, 4], nonWorkingDates: [{ date: '2026-10-27', name: null }, { date: '2026-10-29', name: 'Holiday' }] });
    expect((await s.member.agent.get(`/api/v1/boards/${s.boardId}/sprint-end`).query({ start: '2026-10-26', weeks: 1 })).body.endDate).toBe('2026-10-28');
    const kanban = await scrum('kanban');
    expect((await kanban.save('working-days', { days: [1], nonWorkingDates: [] })).status).toBe(400);
  });

  it('reports how many active-sprint items a new filter would drop (SC-18)', async () => {
    const s = await scrum();
    const bug = await s.create('Bug');
    const task = await s.create('Task');
    const outside = await s.create('Task');
    const sp = await s.sprintWith([bug.key, task.key]);
    await s.boss.agent.post(`/api/v1/sprints/${sp.id}/start`).send({ startDate: '2026-11-02', endDate: '2026-11-06' }).expect(200);
    void outside;
    const impact = (filterQuery: string | null) => s.boss.agent.post(`/api/v1/boards/${s.boardId}/settings/filter-impact`).send({ filterQuery });
    expect((await impact('type = Bug')).body).toEqual({ leavingActiveSprints: 1 });
    expect((await impact(null)).body).toEqual({ leavingActiveSprints: 0 });
    expect((await impact('type =')).status).toBe(400);
    await s.member.agent.post(`/api/v1/boards/${s.boardId}/settings/filter-impact`).send({ filterQuery: null }).expect(403);
  });
});
