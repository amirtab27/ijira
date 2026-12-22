import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sprintEnd } from '../src/sprints/sprint-scope';
import { Agent, createHarness } from './helpers/harness';

type H = Awaited<ReturnType<typeof createHarness>>;
type Person = { id: number; agent: Agent };
type Row = { key: string; subtaskCount: number; subtasks: { key: string }[] };

describe('sprint end dates (P-49)', () => {
  const mf = [1, 2, 3, 4, 5];
  it('ends on the last working day of the n-th week', () => {
    expect(sprintEnd('2026-10-26', 1, mf, [])).toBe('2026-10-30');
    expect(sprintEnd('2026-10-26', 2, mf, [])).toBe('2026-11-06');
    expect(sprintEnd('2026-10-28', 1, mf, [])).toBe('2026-11-03');
    expect(sprintEnd('2026-10-26', 1, [1, 2, 3, 4], [])).toBe('2026-10-29');
    expect(sprintEnd('2026-10-26', 1, mf, ['2026-10-30'])).toBe('2026-10-29');
  });
});

describe('sprints and Scrum boards (BE-11)', () => {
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
    await h.legacyAdministrator(admin.agent, key);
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
    const move = async (itemKey: string, toStatus: string) => {
      const list = (await member.agent.get(`/api/v1/work-items/${itemKey}/transitions`)).body.items as { transitionId: number; toStatusName: string }[];
      await member.agent.post(`/api/v1/work-items/${itemKey}/transitions`).send({ transitionId: list.find((t) => t.toStatusName === toStatus)!.transitionId }).expect(200);
    };
    const sprint = async (name?: string) => (await boss.agent.post(`/api/v1/boards/${boardId}/sprints`).send(name ? { name } : {}).expect(201)).body;
    const put = async (keys: string[], sprintId: number | null, extra: Record<string, unknown> = {}, who: Person = boss, board = boardId) =>
      who.agent.post(`/api/v1/boards/${board}/sprint-items`).send({ keys, sprintId, ...extra });
    const start = async (id: number, extra: Record<string, unknown> = {}) =>
      boss.agent.post(`/api/v1/sprints/${id}/start`).send({ startDate: '2026-11-02', endDate: '2026-11-06', ...extra });
    const planning = async (who: Person = member, board = boardId) => (await who.agent.get(`/api/v1/boards/${board}/planning`).expect(200)).body;
    const complete = (id: number, body: Record<string, unknown> = {}) => boss.agent.post(`/api/v1/sprints/${id}/complete`).send(body);
    return { key, types, join, member, boss, boardId, create, move, sprint, put, start, planning, complete };
  }

  describe('the Scrum template and sprint creation (SC-01, SC-06, A-11)', () => {
    it('makes the first board Scrum with original time estimate as the statistic (P-52)', async () => {
      const s = await scrum();
      const p = await s.planning();
      expect(p).toMatchObject({ boardId: s.boardId, estimationStatistic: 'original_estimate', parallelSprints: true, canManage: false, sprints: [] });
      expect((await s.boss.agent.get(`/api/v1/boards/${s.boardId}`)).body.type).toBe('scrum');
      expect((await s.boss.agent.get(`/api/v1/boards/${s.boardId}/planning`)).body.canManage).toBe(true);
      const kanban = await scrum('kanban');
      await kanban.member.agent.get(`/api/v1/boards/${kanban.boardId}/planning`).expect(409);
      await kanban.boss.agent.post(`/api/v1/boards/${kanban.boardId}/sprints`).send({}).expect(409);
    });

    it('names sprints by the pattern, one above the highest used in the space', async () => {
      const s = await scrum();
      expect((await s.sprint()).name).toBe(`${s.key} Sprint 1`);
      expect((await s.sprint()).name).toBe(`${s.key} Sprint 2`);
      expect((await s.sprint('Hardening')).name).toBe('Hardening');
      expect((await s.sprint(`${s.key} Sprint 7`)).name).toBe(`${s.key} Sprint 7`);
      expect((await s.sprint()).name).toBe(`${s.key} Sprint 8`);
      await s.member.agent.post(`/api/v1/boards/${s.boardId}/sprints`).send({}).expect(403);
      const p = await s.planning();
      expect(p.sprints.map((x: { name: string; state: string }) => [x.name, x.state])).toEqual([[`${s.key} Sprint 1`, 'future'], [`${s.key} Sprint 2`, 'future'], ['Hardening', 'future'], [`${s.key} Sprint 7`, 'future'], [`${s.key} Sprint 8`, 'future']]);
    });

    it('edits, reorders and deletes future sprints, returning items to the backlog', async () => {
      const s = await scrum();
      const [a, b, c] = [await s.sprint(), await s.sprint(), await s.sprint()];
      const item = await s.create('Task');
      await s.put([item.key], a.id).then((r) => expect(r.status).toBe(200));
      expect((await s.member.agent.get(`/api/v1/work-items/${item.key}`)).body.sprint).toMatchObject({ id: a.id, state: 'future' });

      const edited = (await s.boss.agent.patch(`/api/v1/sprints/${a.id}`).send({ name: 'Alpha', goal: 'Ship it', startDate: '2026-11-02', endDate: '2026-11-09' }).expect(200)).body;
      expect(edited).toMatchObject({ name: 'Alpha', goal: 'Ship it', startDate: '2026-11-02', endDate: '2026-11-09', itemCount: 1, canEdit: true });
      await s.boss.agent.patch(`/api/v1/sprints/${a.id}`).send({ endDate: '2026-11-02' }).expect(400);
      await s.boss.agent.patch(`/api/v1/sprints/${a.id}`).send({ name: '' }).expect(400);
      await s.member.agent.patch(`/api/v1/sprints/${a.id}`).send({ name: 'X' }).expect(403);

      await s.boss.agent.post(`/api/v1/sprints/${c.id}/position`).send({ placement: 'top' }).expect(200);
      expect((await s.planning()).sprints.map((x: { id: number }) => x.id)).toEqual([c.id, a.id, b.id]);
      await s.boss.agent.post(`/api/v1/sprints/${c.id}/position`).send({ placement: 'bottom' }).expect(200);
      expect((await s.planning()).sprints.map((x: { id: number }) => x.id)).toEqual([a.id, b.id, c.id]);

      await s.boss.agent.delete(`/api/v1/sprints/${a.id}`).expect(204);
      await s.member.agent.get(`/api/v1/sprints/${a.id}`).expect(404);
      expect((await s.member.agent.get(`/api/v1/work-items/${item.key}`)).body.sprint).toBeNull();
      expect((await s.planning()).backlog.rows.map((r: Row) => r.key)).toEqual([item.key]);
      const log = (await s.member.agent.get(`/api/v1/work-items/${item.key}/history`).query({ order: 'asc' })).body.items as { field: string; oldValue: string | null; newValue: string | null }[];
      expect(log.filter((e) => e.field === 'sprint').map((e) => [e.oldValue, e.newValue])).toEqual([[null, a.name], ['Alpha', null]]);
    });
  });

  describe('planning: rows, sub-tasks, moves, totals (SC-02, SC-04, SC-05, P-50, A-06)', () => {
    it('lists level-0 items with sub-tasks nested, leaves epics out, and totals by category', async () => {
      const s = await scrum();
      const sp = await s.sprint();
      const epic = await s.create('Epic');
      const story = await s.create('Story', { parentKey: epic.key, originalEstimate: '2h' });
      const sub = await s.create('Sub-task', { parentKey: story.key, originalEstimate: '1h' });
      const lone = await s.create('Task', { originalEstimate: '30m' });
      await s.move(sub.key, 'Done');
      expect((await s.put([story.key, lone.key], sp.id)).status).toBe(200);

      const p = await s.planning();
      const section = p.sprints[0];
      expect(section.rows.map((r: Row) => r.key)).toEqual([story.key, lone.key]);
      expect(section.rows[0]).toMatchObject({ subtaskCount: 1, subtasks: [{ key: sub.key }], epic: { key: epic.key } });
      expect(section).toMatchObject({ itemCount: 3, fromOtherBoard: false, totals: { todo: { count: 2, estimate: 150 }, in_progress: { count: 0, estimate: 0 }, done: { count: 1, estimate: 60 } } });
      expect(p.backlog.rows).toEqual([]);
      expect((await s.member.agent.get(`/api/v1/work-items/${sub.key}`)).body.sprint).toMatchObject({ id: sp.id });
      // Epic is in the backlog data? No: epics are never rows.
      expect(p.backlog.count).toBe(0);
    });

    it('lets only Manage sprints holders move items, and refuses sub-tasks, epics, archived and closed targets', async () => {
      const s = await scrum();
      const sp = await s.sprint();
      const epic = await s.create('Epic');
      const story = await s.create('Story');
      const sub = await s.create('Sub-task', { parentKey: story.key });
      const gone = await s.create('Task');
      await s.boss.agent.post(`/api/v1/work-items/${gone.key}/archive`).expect(200);
      expect((await s.put([story.key], sp.id, {}, s.member)).status).toBe(403);
      expect((await s.put([sub.key], sp.id)).body.code).toBe('MOVE_PARENT_INSTEAD');
      expect((await s.put([epic.key], sp.id)).body.code).toBe('EPIC_NOT_PLANNABLE');
      expect((await s.put([gone.key], sp.id)).body.code).toBe('ITEM_ARCHIVED');
      expect((await s.put([story.key], 999999)).status).toBe(400);
      expect((await s.put([], sp.id)).status).toBe(400);
      const other = await scrum();
      const foreign = await other.create('Task');
      expect((await s.put([foreign.key], sp.id)).status).toBe(400);

      expect((await s.put([story.key], sp.id)).body).toEqual({ moved: 1 });
      expect((await s.put([story.key], sp.id)).body).toEqual({ moved: 0 });
      const sp2 = await s.sprint();
      expect((await s.put([story.key], sp2.id)).body).toEqual({ moved: 1 });
      const p = await s.planning();
      expect(p.sprints.find((x: { id: number }) => x.id === sp.id).rows).toEqual([]);
      expect(p.sprints.find((x: { id: number }) => x.id === sp2.id).rows.map((r: Row) => r.key)).toEqual([story.key]);
      expect((await s.put([story.key], null)).body).toEqual({ moved: 1 });
      expect((await s.planning()).backlog.rows.map((r: Row) => r.key)).toContain(story.key);
      // Reordering needs only edit rights (P-50).
      await s.member.agent.post(`/api/v1/work-items/${story.key}/rank`).send({}).expect(200);
    });

    it('places moved items at the top or bottom of the target list', async () => {
      const s = await scrum();
      const sp = await s.sprint();
      const [a, b, c] = [await s.create('Task'), await s.create('Task'), await s.create('Task')];
      await s.put([a.key, b.key], sp.id);
      await s.put([c.key], sp.id, { placement: 'top' });
      expect((await s.planning()).sprints[0].rows.map((r: Row) => r.key)).toEqual([c.key, a.key, b.key]);
      await s.put([c.key, a.key], sp.id, { placement: 'bottom' });
      expect((await s.planning()).sprints[0].rows.map((r: Row) => r.key)).toEqual([b.key, c.key, a.key]);
    });

    it('pages the backlog', async () => {
      const s = await scrum();
      for (let i = 0; i < 3; i++) await s.create('Task');
      const first = (await s.member.agent.get(`/api/v1/boards/${s.boardId}/planning`).query({ limit: 2 })).body.backlog;
      expect(first.rows).toHaveLength(2);
      expect(first.count).toBe(3);
      const rest = (await s.member.agent.get(`/api/v1/boards/${s.boardId}/planning/backlog`).query({ limit: 2, cursor: first.nextCursor })).body;
      expect(rest.rows).toHaveLength(1);
      expect(rest.nextCursor).toBeNull();
    });
  });

  describe('starting (SC-08, SC-09, P-49)', () => {
    it('computes preset end dates from the board\'s working days', async () => {
      const s = await scrum();
      expect((await s.member.agent.get(`/api/v1/boards/${s.boardId}/sprint-end`).query({ start: '2026-10-26', weeks: 1 }).expect(200)).body.endDate).toBe('2026-10-30');
      await h.db.updateTable('boards').set({ working_days: [1, 2, 3, 4] }).where('id', '=', s.boardId).execute();
      expect((await s.member.agent.get(`/api/v1/boards/${s.boardId}/sprint-end`).query({ start: '2026-10-26', weeks: 2 }).expect(200)).body.endDate).toBe('2026-11-05');
      await s.member.agent.get(`/api/v1/boards/${s.boardId}/sprint-end`).query({ start: 'x', weeks: 2 }).expect(400);
    });

    it('starts a sprint with dates, refusing a bad range, a non-manager and a restart', async () => {
      const s = await scrum();
      const sp = await s.sprint();
      await s.member.agent.post(`/api/v1/sprints/${sp.id}/start`).send({ startDate: '2026-11-02', endDate: '2026-11-06' }).expect(403);
      await s.start(sp.id, { endDate: '2026-11-02' }).then((r) => expect(r.status).toBe(400));
      await s.boss.agent.post(`/api/v1/sprints/${sp.id}/start`).send({ startDate: '2026-11-02' }).expect(400);
      const started = (await s.start(sp.id, { name: 'Go', goal: 'Win' })).body;
      expect(started).toMatchObject({ state: 'active', name: 'Go', goal: 'Win', startDate: '2026-11-02', endDate: '2026-11-06' });
      expect((await s.start(sp.id)).body.code).toBe('SPRINT_STATE');
      // Active sprints: start date locked, end date editable, no deletion.
      await s.boss.agent.patch(`/api/v1/sprints/${sp.id}`).send({ startDate: '2026-11-03' }).expect(400);
      expect((await s.boss.agent.patch(`/api/v1/sprints/${sp.id}`).send({ endDate: '2026-11-13' }).expect(200)).body.endDate).toBe('2026-11-13');
      expect((await s.boss.agent.delete(`/api/v1/sprints/${sp.id}`).expect(409)).body.code).toBe('SPRINT_STATE');
      expect((await s.planning()).sprints[0]).toMatchObject({ state: 'active', id: sp.id });
    });

    it('allows parallel sprints when the site setting is on and refuses a second start when off (SC-09)', async () => {
      const s = await scrum();
      const [a, b] = [await s.sprint(), await s.sprint()];
      expect((await s.start(a.id)).status).toBe(200);
      expect((await s.start(b.id)).status).toBe(200);
      const c = await s.sprint();
      await s.member.agent.put('/api/v1/settings/parallel-sprints').send({ enabled: false }).expect(403);
      await admin.agent.put('/api/v1/settings/parallel-sprints').send({ enabled: false }).expect(200);
      try {
        const res = await s.start(c.id);
        expect(res.status).toBe(409);
        expect(res.body.code).toBe('SPRINT_ALREADY_ACTIVE');
        expect((await s.planning()).parallelSprints).toBe(false);
      } finally {
        await admin.agent.put('/api/v1/settings/parallel-sprints').send({ enabled: true }).expect(200);
      }
      expect((await s.start(c.id)).status).toBe(200);
    });
  });

  describe('the Active sprints board (SC-09 to SC-12)', () => {
    it('shows the items of the chosen active sprint in their columns, sub-tasks included', async () => {
      const s = await scrum();
      const [a, b] = [await s.sprint(), await s.sprint()];
      const story = await s.create('Story');
      const sub = await s.create('Sub-task', { parentKey: story.key });
      const other = await s.create('Task');
      const outside = await s.create('Task');
      await s.put([story.key], a.id);
      await s.put([other.key], b.id);
      const empty = (await s.member.agent.get(`/api/v1/boards/${s.boardId}/data`).expect(200)).body;
      expect(empty).toMatchObject({ sprint: null, activeSprints: [] });
      expect(empty.columns.every((c: { cards: unknown[] }) => c.cards.length === 0)).toBe(true);
      await s.start(a.id);
      await s.start(b.id, { startDate: '2026-11-03' });
      await s.move(sub.key, 'In Progress');
      const first = (await s.member.agent.get(`/api/v1/boards/${s.boardId}/data`).expect(200)).body;
      expect(first.sprint.id).toBe(a.id);
      expect(first.activeSprints.map((x: { id: number }) => x.id)).toEqual([a.id, b.id]);
      expect(first.columns.map((c: { cards: { key: string }[] }) => c.cards.map((k) => k.key))).toEqual([[story.key], [sub.key], []]);
      const second = (await s.member.agent.get(`/api/v1/boards/${s.boardId}/data`).query({ sprintId: b.id })).body;
      expect(second.columns[0].cards.map((k: { key: string }) => k.key)).toEqual([other.key]);
      expect([...first.columns, ...second.columns].flatMap((c: { cards: { key: string }[] }) => c.cards.map((k) => k.key))).not.toContain(outside.key);
    });
  });

  describe('completing (SC-15, SC-16, SC-17, P-09, P-19)', () => {
    it('moves exactly the three open items to a new sprint, and keeps the finished ones in the closed sprint', async () => {
      const s = await scrum();
      const sp = await s.sprint();
      const items = [await s.create('Task'), await s.create('Task'), await s.create('Task'), await s.create('Task'), await s.create('Task')];
      await s.put(items.map((i) => i.key), sp.id);
      await s.start(sp.id);
      await s.move(items[0].key, 'Done');
      await s.move(items[1].key, 'Done');
      await s.move(items[2].key, 'In Progress');

      const preview = (await s.boss.agent.get(`/api/v1/sprints/${sp.id}/complete-preview`).expect(200)).body;
      expect(preview).toMatchObject({ lastColumnName: 'Done', completed: 2, open: 3, blockedCount: 0, subtasksMoveWithParent: false });
      expect(preview.openItems.map((i: { key: string }) => i.key)).toEqual([items[2].key, items[3].key, items[4].key]);
      await s.boss.agent.post(`/api/v1/sprints/${sp.id}/complete`).send({}).expect(400);
      await s.member.agent.post(`/api/v1/sprints/${sp.id}/complete`).send({ destination: { type: 'new' } }).expect(403);

      const done = (await s.complete(sp.id, { destination: { type: 'new' } })).body;
      expect(done).toMatchObject({ completed: 2, moved: 3, destination: { name: `${s.key} Sprint 2`, state: 'future', itemCount: 3 } });
      const p = await s.planning();
      expect(p.sprints).toHaveLength(1);
      expect(p.sprints[0].rows.map((r: Row) => r.key)).toEqual([items[2].key, items[3].key, items[4].key]);
      // The closed sprint and its finished membership stay queryable; finished work is not back in the backlog.
      const closed = (await s.member.agent.get(`/api/v1/sprints/${sp.id}`).expect(200)).body;
      expect(closed).toMatchObject({ state: 'closed', itemCount: 2 });
      expect(closed.completedAt).not.toBeNull();
      expect((await s.member.agent.get(`/api/v1/boards/${s.boardId}/sprints`).query({ state: 'closed' })).body.items.map((x: { id: number }) => x.id)).toEqual([sp.id]);
      expect(p.backlog.rows).toEqual([]);
      expect((await s.complete(sp.id, { destination: { type: 'backlog' } })).body.code).toBe('SPRINT_STATE');
      await s.boss.agent.patch(`/api/v1/sprints/${sp.id}`).send({ name: 'x' }).expect(409);
    });

    it('sends open items to the backlog or to a chosen sprint, and needs no destination when nothing is open', async () => {
      const s = await scrum();
      const [a, b] = [await s.sprint(), await s.sprint()];
      const one = await s.create('Task');
      const two = await s.create('Task');
      await s.put([one.key, two.key], a.id);
      await s.start(a.id);
      const preview = (await s.boss.agent.get(`/api/v1/sprints/${a.id}/complete-preview`)).body;
      expect(preview.destinations.map((d: { id: number }) => d.id)).toEqual([b.id]);
      await s.complete(a.id, { destination: { type: 'sprint', sprintId: a.id } }).then((r) => expect(r.status).toBe(400));
      await s.complete(a.id, { destination: { type: 'sprint' } }).then((r) => expect(r.status).toBe(400));
      expect((await s.complete(a.id, { destination: { type: 'sprint', sprintId: b.id } })).body).toMatchObject({ moved: 2, destination: { id: b.id, itemCount: 2 } });

      const c = await s.sprint();
      const three = await s.create('Task');
      await s.put([three.key], c.id);
      await s.start(c.id);
      await s.move(three.key, 'Done');
      expect((await s.complete(c.id)).body).toMatchObject({ completed: 1, moved: 0, destination: null });

      const d = await s.sprint();
      const four = await s.create('Task');
      await s.put([four.key], d.id);
      await s.start(d.id);
      expect((await s.complete(d.id, { destination: { type: 'backlog' } })).body).toMatchObject({ moved: 1, destination: null });
      expect((await s.planning()).backlog.rows.map((r: Row) => r.key)).toContain(four.key);
      expect((await s.member.agent.get(`/api/v1/work-items/${four.key}`)).body.sprint).toBeNull();
    });

    it('blocks completion while an open sub-task has a parent in the last column (P-09, P-19)', async () => {
      const s = await scrum();
      const sp = await s.sprint();
      const parent = await s.create('Story');
      const sub = await s.create('Sub-task', { parentKey: parent.key });
      await s.put([parent.key], sp.id);
      await s.start(sp.id);
      await s.move(parent.key, 'Done');
      await s.move(sub.key, 'In Progress');
      const preview = (await s.boss.agent.get(`/api/v1/sprints/${sp.id}/complete-preview`)).body;
      expect(preview).toMatchObject({ blockedCount: 1, blockedBy: [{ key: sub.key, parentKey: parent.key }] });
      const res = await s.complete(sp.id, { destination: { type: 'backlog' } });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('SPRINT_HAS_OPEN_SUBTASKS');
      expect(res.body.details).toMatchObject({ count: 1, lastColumn: 'Done', subtasks: [{ key: sub.key, parentKey: parent.key }] });
      expect((await s.member.agent.get(`/api/v1/sprints/${sp.id}`)).body.state).toBe('active');
      await s.move(sub.key, 'Done');
      expect((await s.complete(sp.id)).body).toMatchObject({ completed: 2, moved: 0 });
    });

    it('lets open sub-tasks move with an open parent, and counts them', async () => {
      const s = await scrum();
      const sp = await s.sprint();
      const parent = await s.create('Story');
      const doneSub = await s.create('Sub-task', { parentKey: parent.key });
      await s.create('Sub-task', { parentKey: parent.key });
      await s.put([parent.key], sp.id);
      await s.start(sp.id);
      await s.move(doneSub.key, 'Done');
      const preview = (await s.boss.agent.get(`/api/v1/sprints/${sp.id}/complete-preview`)).body;
      expect(preview).toMatchObject({ completed: 1, open: 2, blockedCount: 0, subtasksMoveWithParent: true });
      const res = (await s.complete(sp.id, { destination: { type: 'new' } })).body;
      expect(res).toMatchObject({ completed: 1, moved: 2, destination: { itemCount: 3 } });
      expect((await s.planning()).sprints[0].rows[0]).toMatchObject({ key: parent.key, subtaskCount: 2 });
    });

    it('counts only the last column as complete, whatever the category or final flag (P-07)', async () => {
      const s = await scrum();
      const sp = await s.sprint();
      const a = await s.create('Task');
      await s.put([a.key], sp.id);
      await s.start(sp.id);
      await s.move(a.key, 'Done');
      const board = (await s.boss.agent.get(`/api/v1/boards/${s.boardId}`)).body;
      // Take Done out of the board: In Progress becomes the last column, so Done no longer counts.
      const [todo, doing] = board.columns as { id: number; name: string; statuses: { id: number }[] }[];
      await s.boss.agent.put(`/api/v1/boards/${s.boardId}/columns`).send({ columns: [todo, doing].map((c) => ({ id: c.id, name: c.name, statusIds: c.statuses.map((x) => x.id) })) }).expect(200);
      expect((await s.boss.agent.get(`/api/v1/sprints/${sp.id}/complete-preview`)).body).toMatchObject({ completed: 0, open: 1, lastColumnName: 'In Progress' });
    });
  });

  describe('shared sprints (SC-07, P-51)', () => {
    it('lets a sharing board start and complete it, moves only that board\'s items, and keeps edits with the owner', async () => {
      const s = await scrum();
      const second = (await s.boss.agent.post(`/api/v1/spaces/${s.key}/boards`).send({ type: 'scrum', name: 'Bugs board', filterQuery: 'type = Bug' }).expect(201)).body;
      const sprint = await s.sprint();
      const task = await s.create('Task');
      const bug = await s.create('Bug');
      await s.put([task.key, bug.key], sprint.id);

      // Only the owner shares; a sharing-board manager cannot edit.
      await s.member.agent.post(`/api/v1/sprints/${sprint.id}/share`).send({ boardId: second.id }).expect(403);
      expect((await s.boss.agent.post(`/api/v1/sprints/${sprint.id}/share`).send({ boardId: second.id }).expect(200)).body.sharedWith).toMatchObject([{ id: second.id }]);
      await s.boss.agent.post(`/api/v1/sprints/${sprint.id}/share`).send({ boardId: s.boardId }).expect(400);
      const seen = await s.planning(s.boss, second.id);
      expect(seen.sprints[0]).toMatchObject({ id: sprint.id, fromOtherBoard: true });
      expect(seen.sprints[0].rows.map((r: Row) => r.key)).toEqual([bug.key]);

      // A user who manages sprints on the sharing board only (a role in the space with that permission) can start it.
      expect((await s.start(sprint.id)).status).toBe(200);
      await s.move(bug.key, 'In Progress');
      // Completing from the sharing board moves its items only; the owner's task stays in the closed sprint.
      const res = (await s.complete(sprint.id, { boardId: second.id, destination: { type: 'new' } })).body;
      expect(res).toMatchObject({ completed: 0, moved: 1, destination: { ownerBoard: { id: second.id }, itemCount: 1 } });
      const rows = await h.db.selectFrom('sprint_items').select(['work_item_id', 'removed_at']).where('sprint_id', '=', sprint.id).execute();
      expect(rows.filter((r) => r.removed_at === null)).toHaveLength(1);
      await s.complete(sprint.id, { boardId: 999999 }).then((r) => expect(r.status).toBe(409));
    });

    it('refuses a start by someone who manages sprints on no board of it', async () => {
      const s = await scrum();
      const sprint = await s.sprint();
      const other = await scrum();
      await other.boss.agent.post(`/api/v1/sprints/${sprint.id}/start`).send({ startDate: '2026-11-02', endDate: '2026-11-06' }).expect(404);
      await s.member.agent.post(`/api/v1/sprints/${sprint.id}/start`).send({ startDate: '2026-11-02', endDate: '2026-11-06' }).expect(403);
    });
  });

  it('announces sprint changes to the space (N-LIVE)', async () => {
    const s = await scrum();
    const sprint = await s.sprint();
    const row = await h.db.selectFrom('boards').select('space_id').where('id', '=', s.boardId).executeTakeFirstOrThrow();
    const { LiveEvents } = await import('../src/live/live-events.service');
    const { firstValueFrom, take, timeout } = await import('rxjs');
    const live = h.app.get(LiveEvents);
    const next = firstValueFrom(live.changesIn(row.space_id, 100).pipe(take(1), timeout(3000)));
    await s.start(sprint.id);
    expect((await next).boardIds).toContain(s.boardId);
  });
});
