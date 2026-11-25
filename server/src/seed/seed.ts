import { spreadHistory } from './seed-history';
import { hashPassword } from '../auth/password';
import type { Database } from '../db/database.module';
import { SeedApi } from './seed-api';

/**
 * BE-8: the Phase 1 and Scrum seed. Fictional people and work (P-15), on the default statuses and workflow (P-22): To Do,
 * In Progress, Done, any to any, only Done final. No team statuses, no Hold, no multi-status columns, no restricted
 * transitions: those belong to test fixtures and to the admin rehearsal (PLAN 7, 7.1), never to this seed.
 * Everything goes through the real API, so the seeded data obeys the same rules as typed data.
 */

export const SEED_PASSWORD = 'ijira-demo-pass1';
export const SEED_SPACE = 'PTB';

/**
 * The team's custom fields from spec WI-03 (P-15: field names stay as the spec has them; option values are placeholders).
 * PLACEHOLDERS: every option below is a made-up stand-in, apart from the Cycle 1 to 3 choices and Work Category's Quality,
 * Development and Support. The real option lists are loaded later by an admin (P-23, P-25). Nothing here is team process.
 */
const PLACEHOLDER_NOTE = 'Placeholder options: the real list is loaded later by an admin.';
const COUNT = (name: string) => ({ name, type: 'number', scope: 'qa' as const });
export const TEAM_FIELDS = [
  { name: 'Delivery Unit', type: 'select', options: ['Unit A', 'Unit B'], description: PLACEHOLDER_NOTE, scope: 'all' as const },
  { name: 'Customer', type: 'select', options: ['Customer 1', 'Customer 2', 'Customer 3'], description: PLACEHOLDER_NOTE, scope: 'all' as const },
  { name: 'Customer (Single)', type: 'select', options: ['Customer 1', 'Customer 2', 'Customer 3'], description: PLACEHOLDER_NOTE, scope: 'all' as const },
  { name: 'Work Category', type: 'select', options: ['Quality', 'Development', 'Support'], description: PLACEHOLDER_NOTE, scope: 'all' as const },
  { name: 'AI Usage (Dev)', type: 'text', scope: 'all' as const },
  { name: 'Number of Cycles', type: 'select', options: ['Cycle 1', 'Cycle 2', 'Cycle 3'], scope: 'qa' as const },
  COUNT('Cycle 1 Pass Test Case Count'),
  COUNT('Cycle 2 Pass Test Case Count'),
  COUNT('Cycle 3 Pass Test Case Count'),
  COUNT('Cycle 1 Fail Test Case Count'),
  COUNT('Cycle 2 Fail Test Case Count'),
  COUNT('Cycle 3 Fail Test Case Count'),
  COUNT('Total Number of Test Cases'),
  { name: 'Severity', type: 'select', options: ['Critical', 'Major', 'Minor', 'Trivial'], description: PLACEHOLDER_NOTE, scope: 'bugs' as const },
];
export const SEED_OTHER_SPACE = 'FIN';

type Person = { username: string; name: string; zone: string; admin?: boolean; capacity?: number };
const PEOPLE: Person[] = [
  { username: 'asha.rao', name: 'Asha Rao', zone: 'Asia/Kolkata', admin: true },
  { username: 'priya.nair', name: 'Priya Nair', zone: 'Asia/Kolkata' },
  { username: 'ravi.menon', name: 'Ravi Menon', zone: 'Asia/Kolkata' },
  { username: 'meera.iyer', name: 'Meera Iyer', zone: 'Asia/Kolkata' },
  { username: 'kabir.shah', name: 'Kabir Shah', zone: 'Europe/London' },
  { username: 'lena.fischer', name: 'Lena Fischer', zone: 'Europe/Berlin' },
  { username: 'tomas.berg', name: 'Tomas Berg', zone: 'Europe/Stockholm' },
  { username: 'nadia.haddad', name: 'Nadia Haddad', zone: 'Europe/London' },
  { username: 'omar.farouk', name: 'Omar Farouk', zone: 'Africa/Cairo' },
  { username: 'grace.liu', name: 'Grace Liu', zone: 'Asia/Singapore' },
  { username: 'sam.okafor', name: 'Sam Okafor', zone: 'Africa/Lagos' },
  { username: 'ines.costa', name: 'Ines Costa', zone: 'Europe/Lisbon' },
];

const VERBS = ['Add', 'Fix', 'Update', 'Review', 'Improve', 'Document', 'Refactor', 'Test', 'Monitor', 'Simplify'];
const THINGS = [
  'login timeout', 'invoice export', 'dashboard filters', 'password reset email', 'audit trail page', 'user import', 'search ranking',
  'report scheduling', 'notification settings', 'profile photo upload', 'session expiry notice', 'bulk status change', 'API rate limit',
  'file preview', 'time zone display', 'mobile menu', 'cache warm-up', 'role assignment screen', 'usage chart', 'help centre links',
  'address form', 'payment retry', 'tax rounding', 'onboarding checklist', 'webhook retries', 'data retention job', 'language switcher',
  'keyboard shortcuts', 'empty state copy', 'error banner', 'CSV encoding', 'sign-in throttling', 'release notes page', 'backup check',
];
const title = (i: number) => `${VERBS[i % VERBS.length]} ${THINGS[(i * 7 + Math.floor(i / VERBS.length)) % THINGS.length]}`;
const TEMPLATE = '<p>Description</p><p></p><h3>Expected outcome</h3><p></p>';
/**
 * Monday of the working week that holds today (the coming week on a weekend), so the demo's active sprint is always
 * running when it is seeded. weekDay(0, 0) is that Monday, weekDay(-1, 4) the Friday before it.
 */
export function weekDay(weeks: number, dayOfWeek: number, now: Date = new Date()): string {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const dow = new Date(today).getUTCDay();
  const toMonday = dow === 0 ? 1 : dow === 6 ? 2 : 1 - dow;
  return new Date(today + (toMonday + weeks * 7 + dayOfWeek) * 86_400_000).toISOString().slice(0, 10);
}
/** Story points in a Fibonacci-like spread; some work is left unestimated on purpose, so "n work items have no story points" has something to show. */
const POINTS = [1, 2, 3, 5, 8, 3, 2, 5, 1, 13];
const points = (i: number, skipEvery = 9, skipAt = 7) => (i % skipEvery === skipAt ? {} : { storyPoints: POINTS[i % POINTS.length] });
export type SprintWindows = { closed: [string, string]; active: [string, string]; hotfix: [string, string]; future: [string, string] };

/**
 * Where each demo sprint sits, so the active sprint has days behind it whatever day the seed runs. Tuesday to Friday it is
 * this working week, Monday to Friday, as the sprint presets would make it. On a Monday (nothing has happened yet that week)
 * or a weekend it is the seven days from the last Wednesday that has already passed two days, to the following Tuesday:
 * Monday is then in its fifth day with Wednesday to Friday behind it, and a weekend has Wednesday to Friday behind it
 * with the sprint ending next Tuesday. The other sprints keep their places around it.
 */
export function sprintWindows(now: Date = new Date()): SprintWindows {
  const dow = now.getDay();
  if (dow >= 2 && dow <= 5) {
    return { closed: [weekDay(-1, 0, now), weekDay(-1, 4, now)], active: [weekDay(0, 0, now), weekDay(0, 4, now)], hotfix: [weekDay(0, 1, now), weekDay(1, 0, now)], future: [weekDay(1, 0, now), weekDay(1, 4, now)] };
  }
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const day = (n: number) => new Date(today + n * 86_400_000).toISOString().slice(0, 10);
  // Days back to the Wednesday that began this stretch: Monday 5, Saturday 3, Sunday 4.
  const back = dow === 1 ? 5 : dow === 6 ? 3 : 4;
  const start = -back;
  return { closed: [day(start - 7), day(start - 1)], active: [day(start), day(start + 6)], hotfix: [day(start + 1), day(start + 7)], future: [day(start + 7), day(start + 13)] };
}

const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);

export type SeedSummary = { users: number; spaces: string[]; items: number; sprints: string[]; password: string; admin: string };

export async function seedPhase1(db: Database, baseUrl: string, log: (m: string) => void = () => undefined): Promise<SeedSummary> {
  if (await db.selectFrom('spaces').select('id').where('key', '=', SEED_SPACE).executeTakeFirst()) {
    throw new Error(`The space ${SEED_SPACE} already exists, so this database looks seeded. Run "npm run migrate:reset" first to start clean.`);
  }
  if (await db.selectFrom('users').select('id').where('username', 'in', PEOPLE.map((p) => p.username)).executeTakeFirst()) {
    throw new Error('Some seed people already exist. Run "npm run migrate:reset" first to start clean.');
  }

  // ---------- People (P-15). Created straight in the database so the demo password works without a forced change. ----------
  const hash = await hashPassword(SEED_PASSWORD);
  const ids = new Map<string, number>();
  for (const p of PEOPLE) {
    const row = await db
      .insertInto('users')
      .values({ username: p.username, name: p.name, email: `${p.username}@example.test`, password_hash: hash, site_role: p.admin ? 'admin' : 'user', time_zone: p.zone })
      .returning('id')
      .executeTakeFirstOrThrow();
    ids.set(p.username, row.id);
  }
  const id = (u: string) => ids.get(u)!;
  const apis = new Map<string, SeedApi>();
  const as = async (u: string) => {
    if (!apis.has(u)) apis.set(u, await new SeedApi(baseUrl, id(u), u).signIn(SEED_PASSWORD));
    return apis.get(u)!;
  };
  const asha = await as('asha.rao');
  const priya = await as('priya.nair');
  log(`${PEOPLE.length} people`);

  // ---------- Spaces ----------
  await asha.post('/spaces', { template: 'scrum', name: 'Patient Tracking Board', key: SEED_SPACE, leadId: id('priya.nair'), category: 'Engineering', description: 'Fictional product team for the demo.' });
  const roles = Object.fromEntries((await asha.get(`/spaces/${SEED_SPACE}/roles`)).items.map((r: { name: string; id: number }) => [r.name, r.id]));
  const addMembers = (space: string, role: string, users: string[]) => asha.post(`/spaces/${space}/members`, { userIds: users.map(id), roleId: roles_for(space)[role] });
  const roleCache = new Map<string, Record<string, number>>([[SEED_SPACE, roles]]);
  function roles_for(space: string) {
    return roleCache.get(space)!;
  }
  await addMembers(SEED_SPACE, 'Member', ['ravi.menon', 'meera.iyer', 'kabir.shah', 'lena.fischer', 'tomas.berg', 'nadia.haddad', 'omar.farouk', 'sam.okafor']);
  await addMembers(SEED_SPACE, 'Viewer', ['grace.liu']);
  // The site admin is a member of PTB too, so she can be mentioned, assigned and notified in the demo.
  await addMembers(SEED_SPACE, 'Administrator', ['asha.rao']);

  // ---------- User groups (U-GRP, P-13) ----------
  const qaGroup = (await asha.post('/groups', { name: 'QA team' })).id;
  await asha.post(`/groups/${qaGroup}/members`, { userIds: ['tomas.berg', 'nadia.haddad'].map(id) });
  const devGroup = (await asha.post('/groups', { name: 'Developers' })).id;
  await asha.post(`/groups/${devGroup}/members`, { userIds: ['ravi.menon', 'meera.iyer', 'kabir.shah', 'lena.fischer'].map(id) });

  // A second space for permission isolation: Priya and the others are not in it (P-14).
  await asha.post('/spaces', { template: 'kanban', name: 'Finance Operations', key: SEED_OTHER_SPACE, leadId: id('ines.costa'), category: 'Finance' });
  roleCache.set(SEED_OTHER_SPACE, Object.fromEntries((await asha.get(`/spaces/${SEED_OTHER_SPACE}/roles`)).items.map((r: { name: string; id: number }) => [r.name, r.id])));
  const ines = await as('ines.costa');

  // ---------- Work types, components, versions ----------
  const types = () => asha.get(`/spaces/${SEED_SPACE}/work-types`).then((r) => Object.fromEntries(r.items.map((t: { name: string; id: number }) => [t.name, t.id])) as Record<string, number>);
  for (const t of [
    { name: 'Dev Task', icon: 'code', color: 'devTask' },
    { name: 'UAT-Bug', icon: 'bug-play', color: 'uatBug' },
    { name: 'PROD-Bug', icon: 'siren', color: 'prodBug' },
  ]) await asha.post(`/spaces/${SEED_SPACE}/work-types`, { ...t, descriptionTemplate: TEMPLATE });
  let T = await types();
  for (const name of ['Story', 'Task', 'Bug']) await asha.patch(`/spaces/${SEED_SPACE}/work-types/${T[name]}`, { descriptionTemplate: TEMPLATE });
  T = await types();
  const comp: Record<string, number> = {};
  for (const name of ['Web portal', 'API', 'Reporting']) comp[name] = (await asha.post(`/spaces/${SEED_SPACE}/components`, { name })).id;
  const v23 = (await asha.post(`/spaces/${SEED_SPACE}/versions`, { name: '2.3', releaseDate: iso(-14) })).id;
  const v24 = (await asha.post(`/spaces/${SEED_SPACE}/versions`, { name: '2.4', releaseDate: iso(21) })).id;
  const prio = Object.fromEntries((await asha.get(`/spaces/${SEED_SPACE}/priorities`)).items.map((p: { name: string; id: number }) => [p.name, p.id])) as Record<string, number>;
  log('space, work types, components, versions');

  // ---------- Boards: the first is the Scrum board; a Kanban board with a different filter (P-03, SP-04) ----------
  const space = await asha.get(`/spaces/${SEED_SPACE}`);
  const scrumBoard = space.boards[0].id as number;
  await priya.patch(`/boards/${scrumBoard}`, { name: 'PTB Scrum board' });
  const kanban = await priya.post(`/spaces/${SEED_SPACE}/boards`, { type: 'kanban', name: 'Quick requests', filterQuery: 'labels = quick-request ORDER BY Rank ASC' });
  const crew = ['ravi.menon', 'meera.iyer', 'kabir.shah', 'lena.fischer'];
  const testers = ['tomas.berg', 'nadia.haddad'];

  // ---------- Item helpers ----------
  let n = 0;
  const made: { key: string; by: string; type: string }[] = [];
  const make = async (by: string, type: string, extra: Record<string, unknown> = {}) => {
    const api = await as(by);
    const item = await api.post(`/spaces/${SEED_SPACE}/work-items`, {
      workTypeId: T[type],
      summary: type === 'Sub-task' ? `Sub-task: ${title(n)}` : title(n),
      description: `<p>${title(n)} for the demo.</p><h3>Expected outcome</h3><p>It works as described.</p>`,
      ...extra,
    });
    n++;
    made.push({ key: item.key, by, type });
    return item as { key: string; id: number };
  };
  const move = async (by: string, key: string, to: string) => {
    const api = await as(by);
    const list = (await api.get(`/work-items/${key}/transitions`)).items as { transitionId: number; toStatusName: string }[];
    await api.post(`/work-items/${key}/transitions`, { transitionId: list.find((t) => t.toStatusName === to)!.transitionId });
  };
  const pick = <X>(list: X[], i: number) => list[i % list.length];
  const estimates = ['2h', '4h', '1d', '1d 4h', '3h', '6h', '2d'];

  // ---------- Epic with 27 children, 21 done (U-WIV: "21 of 27 done") ----------
  const epic = await make('priya.nair', 'Epic', { summary: 'Customer portal revamp', labels: ['portal'], priorityId: prio.High });
  const epicKids: { key: string; owner: string }[] = [];
  for (let i = 0; i < 27; i++) {
    const owner = pick(crew, i);
    const type = i % 5 === 4 ? 'Bug' : 'Story';
    const kid = await make(owner, type, { parentKey: epic.key, assigneeId: id(owner), originalEstimate: pick(estimates, i), ...points(i, 8, 5), componentIds: [comp['Web portal']], priorityId: i % 4 === 0 ? prio.High : prio.Medium });
    epicKids.push({ key: kid.key, owner });
  }

  const windows = sprintWindows();
  // ---------- Sprints: 1 closed, 1 active (87 items), 1 parallel active, 1 future ----------
  const mkSprint = (name: string) => priya.post(`/boards/${scrumBoard}/sprints`, { name });
  const s2 = await mkSprint('PTB Sprint 2');
  const s3 = await mkSprint('PTB Sprint 3');
  const hot = await mkSprint('PTB Hotfix sprint');
  const s4 = await mkSprint('PTB Sprint 4');
  const plan = (sprintId: number | null, keys: string[]) => (keys.length ? priya.post(`/boards/${scrumBoard}/sprint-items`, { keys, sprintId }) : undefined);

  // Sprint 2, closed: 14 finished epic children, and two that roll over.
  const done14 = epicKids.slice(0, 14);
  const rollover = epicKids.slice(14, 16);
  await plan(s2.id, [...done14, ...rollover].map((k) => k.key));
  await priya.post(`/sprints/${s2.id}/start`, { startDate: windows.closed[0], endDate: windows.closed[1], goal: 'Portal sign-up and billing pages' });
  for (const k of done14) {
    await move(k.owner, k.key, 'In Progress');
    await move(k.owner, k.key, 'Done');
  }
  await move(rollover[0].owner, rollover[0].key, 'In Progress');
  await priya.post(`/sprints/${s2.id}/complete`, { destination: { type: 'sprint', sprintId: s3.id } });
  log('sprint 2 closed');

  // Sprint 3, active, this working week: 60 items and 27 sub-tasks make 87.
  const done7 = epicKids.slice(16, 23);
  const doing3 = epicKids.slice(23, 26);
  const todo1 = epicKids.slice(26);
  const s3Keys: string[] = [...done7, ...doing3, ...todo1].map((k) => k.key);
  const s3Items: { key: string; owner: string; type: string }[] = [];
  for (let i = 0; i < 47; i++) {
    const owner = pick([...crew, ...testers], i);
    const type = pick(['Story', 'Task', 'Bug', 'Task', 'Dev Task', 'Story'], i);
    const extra: Record<string, unknown> = { assigneeId: id(owner), priorityId: pick([prio.Medium, prio.High, prio.Low, prio.Highest], i), componentIds: [comp[pick(['Web portal', 'API', 'Reporting'], i)]] };
    // Incomplete tickets on purpose: no estimate, no description, no due date.
    if (i % 9 !== 4) extra.originalEstimate = pick(estimates, i);
    Object.assign(extra, points(i));
    if (i % 6 === 2) extra.description = null;
    if (i % 3 === 0) extra.dueDate = iso((i % 4) - 1 + (i % 7));
    if (i === 3) extra.labels = ['cost-savings'];
    if (i === 8) extra.labels = ['cost-savings', 'portal'];
    const it = await make(owner, type, extra);
    s3Items.push({ key: it.key, owner, type });
    s3Keys.push(it.key);
  }
  // The card states that matter: overdue, due today, on time, flagged.
  await (await as(s3Items[0].owner)).patch(`/work-items/${s3Items[0].key}`, { dueDate: iso(-2) });
  await (await as(s3Items[1].owner)).patch(`/work-items/${s3Items[1].key}`, { dueDate: iso(0) });
  await (await as(s3Items[2].owner)).patch(`/work-items/${s3Items[2].key}`, { dueDate: iso(5) });
  await (await as(s3Items[5].owner)).patch(`/work-items/${s3Items[5].key}`, { flagged: true });
  // Estimates revised once work was under way: they show in the burndown as the estimate changing.
  for (const i of [10, 11, 12, 14]) await (await as(s3Items[i].owner)).patch(`/work-items/${s3Items[i].key}`, { originalEstimate: '6h' });
  await plan(s3.id, s3Keys);
  // 27 sub-tasks under 12 parents of the sprint.
  const parents = [...done7, ...doing3, ...s3Items.slice(0, 8)].slice(0, 12);
  const subtasks: { key: string; owner: string; parentKey: string }[] = [];
  for (let i = 0; i < 27; i++) {
    const parent = parents[i % parents.length];
    const owner = 'owner' in parent ? parent.owner : crew[i % crew.length];
    const sub = await make(owner, 'Sub-task', { parentKey: parent.key, assigneeId: id(owner), originalEstimate: pick(['1h', '2h', '30m', '3h'], i) });
    subtasks.push({ key: sub.key, owner, parentKey: parent.key });
  }
  await priya.post(`/sprints/${s3.id}/start`, { startDate: windows.active[0], endDate: windows.active[1], goal: 'Finish the portal revamp and clear review feedback' });
  // Statuses spread across the three defaults.
  for (const k of done7) {
    await move(k.owner, k.key, 'In Progress');
    await move(k.owner, k.key, 'Done');
  }
  for (const k of [...doing3, rollover[0]]) await move(k.owner, k.key, 'In Progress').catch(() => undefined);
  for (const [i, it] of s3Items.entries()) {
    if (i % 4 === 0) await move(it.owner, it.key, 'In Progress');
    if (i % 4 === 1) {
      await move(it.owner, it.key, 'In Progress');
      await move(it.owner, it.key, 'Done');
    }
  }
  // A sub-task is open until it is in the last column, and a sprint cannot complete with an open sub-task under a Done parent
  // (P-09, P-19). So sub-tasks of Done parents are Done; the rest keep a mix, which gives the Complete sprint dialog real open items.
  const doneParents = new Set([...done7.map((k) => k.key), ...s3Items.filter((_, i) => i % 4 === 1).map((k) => k.key)]);
  for (const [i, sub] of subtasks.entries()) {
    if (doneParents.has(sub.parentKey)) {
      await move(sub.owner, sub.key, 'In Progress');
      await move(sub.owner, sub.key, 'Done');
      continue;
    }
    if (i % 3 === 0) await move(sub.owner, sub.key, 'In Progress');
    if (i % 3 === 1) {
      await move(sub.owner, sub.key, 'In Progress');
      await move(sub.owner, sub.key, 'Done');
    }
  }
  log('sprint 3 active');

  // A parallel active sprint of urgent fixes, running across the same days (SC-09).
  const hotItems: string[] = [];
  for (const [i, type] of ['PROD-Bug', 'PROD-Bug', 'UAT-Bug', 'UAT-Bug', 'Bug'].entries()) {
    const owner = pick(crew, i);
    const it = await make(testers[i % 2], type, { assigneeId: id(owner), priorityId: prio.Highest, originalEstimate: pick(['2h', '4h'], i), ...points(i, 5, 3), dueDate: iso(i - 1) });
    hotItems.push(it.key);
  }
  await plan(hot.id, hotItems);
  await priya.post(`/sprints/${hot.id}/start`, { startDate: windows.hotfix[0], endDate: windows.hotfix[1], goal: 'Production fixes before the 2.4 cut' });
  await move('ravi.menon', hotItems[0], 'In Progress');
  // Scenario 3: a bug found in UAT, linked to the story it tests.
  await (await as(testers[0])).post(`/work-items/${hotItems[2]}/links`, { wording: 'relates_to', targetKey: done7[0].key });
  await (await as(testers[0])).post(`/work-items/${hotItems[3]}/links`, { wording: 'is_blocked_by', targetKey: doing3[0].key });

  // A future sprint with dated work.
  const futureKeys: string[] = [];
  for (let i = 0; i < 6; i++) {
    const owner = pick(crew, i + 1);
    futureKeys.push((await make(owner, pick(['Story', 'Task'], i), { assigneeId: id(owner), originalEstimate: pick(estimates, i + 2), ...points(i, 6, 4), dueDate: iso(10 + i) })).key);
  }
  await plan(s4.id, futureKeys);
  await priya.patch(`/sprints/${s4.id}`, { startDate: windows.future[0], endDate: windows.future[1] });

  // ---------- Backlog: undated, blocked or low priority; a due date alone brings nothing in (D-04) ----------
  const backlogKeys: string[] = [];
  for (let i = 0; i < 16; i++) {
    const by = pick(['priya.nair', ...crew], i);
    const extra: Record<string, unknown> = { priorityId: pick([prio.Low, prio.Lowest, prio.Medium], i) };
    if (i % 4 === 0) extra.labels = ['blocked'];
    if (i % 5 === 1) extra.dueDate = iso(30 + i);
    const it = await make(by, pick(['Story', 'Task', 'Bug', 'Dev Task'], i), extra);
    backlogKeys.push(it.key);
  }
  for (const k of backlogKeys.filter((_, i) => i % 4 === 0)) await (await as('priya.nair')).patch(`/work-items/${k}`, { flagged: true });

  // ---------- Kanban: quick requests, grouped by assignee ----------
  const quick: { key: string; owner: string }[] = [];
  for (let i = 0; i < 12; i++) {
    const owner = pick([...crew, 'omar.farouk'], i);
    const it = await make(pick(['priya.nair', 'omar.farouk'], i), 'Task', { summary: `Quick request: ${title(i + 30)}`, labels: ['quick-request'], assigneeId: id(owner), priorityId: prio.Medium, originalEstimate: pick(['1h', '2h', '30m'], i) });
    quick.push({ key: it.key, owner });
  }
  for (const [i, q] of quick.entries()) {
    if (i % 3 === 1) await move(q.owner, q.key, 'In Progress');
    if (i % 3 === 2) {
      await move(q.owner, q.key, 'In Progress');
      await move(q.owner, q.key, 'Done');
    }
  }
  log('kanban quick requests');

  // The Quick requests board: In Progress holds 4 of its 5 allowed, so the WIP limit is close (WF-10).
  const kb = await priya.get(`/boards/${kanban.id}/data`);
  await priya.put(`/boards/${kanban.id}/columns`, {
    columns: kb.columns.map((c: { id: number; name: string; statuses: { id: number }[] }) => ({ id: c.id, name: c.name, statusIds: c.statuses.map((x) => x.id), ...(c.name === 'In Progress' ? { maxItems: 5 } : {}) })),
  });
  log('kanban WIP limit');

  // ---------- Releases: 2.3 shipped with a few finished stories; 2.4 is planned ----------
  for (const k of done14.slice(0, 5)) await (await as(k.owner)).patch(`/work-items/${k.key}`, { fixVersionIds: [v23] });
  await priya.patch(`/spaces/${SEED_SPACE}/versions/${v23}`, { status: 'released' });
  for (const k of futureKeys.slice(0, 3)) await priya.patch(`/work-items/${k}`, { fixVersionIds: [v24] });

  // ---------- Conversations, watchers, work logs ----------
  const talk = [...done7, ...doing3].slice(0, 8);
  for (const [i, k] of talk.entries()) {
    const author = pick([...testers, 'omar.farouk', 'priya.nair'], i);
    const mention = pick(crew, i);
    await (await as(author)).post(`/work-items/${k.key}/comments`, {
      body: `<p>Checked this on staging. <span data-user-id="${id(mention)}">@${PEOPLE.find((p) => p.username === mention)!.name}</span> can you look at the edge case?</p>`,
      mentionedUserIds: [id(mention)],
    });
    await (await as(mention)).post(`/work-items/${k.key}/comments`, { body: '<p>On it, will update today.</p>' });
  }
  await (await as('grace.liu')).post(`/work-items/${epic.key}/watchers`, {});
  await (await as('omar.farouk')).post(`/work-items/${talk[0].key}/watchers`, {});

  // Daily work logs; one over its estimate, and some people with gaps (no entries on some days).
  const logTargets = [...done7, ...doing3, ...s3Items.slice(0, 6)];
  const when = (daysAgo: number, hour: number) => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - daysAgo);
    d.setUTCHours(hour, 0, 0, 0);
    return d.toISOString();
  };
  let logged = 0;
  for (const [i, t] of logTargets.entries()) {
    const owner = 'owner' in t ? t.owner : crew[i % crew.length];
    // Meera skips two days, Kabir logs only some: the gaps a timesheet should show.
    for (const daysAgo of [1, 2, 3, 4, 5]) {
      if (owner === 'meera.iyer' && (daysAgo === 2 || daysAgo === 3)) continue;
      if (owner === 'kabir.shah' && daysAgo % 2 === 0) continue;
      if ((i + daysAgo) % 3 === 0) continue;
      await (await as(owner)).post(`/work-items/${t.key}/worklogs`, { timeSpent: pick(['2h 30m', '1h', '3h', '45m', '1h 30m'], i + daysAgo), startedAt: when(daysAgo, 9), description: '<p>Worked on this.</p>' });
      logged++;
    }
  }
  // Over the estimate: a 1h task with 3h logged.
  const over = await make('ravi.menon', 'Task', { summary: 'Hotfix: session expiry notice', assigneeId: id('ravi.menon'), originalEstimate: '1h' });
  await (await as('ravi.menon')).post(`/work-items/${over.key}/worklogs`, { timeSpent: '3h', startedAt: when(1, 13), description: '<p>Took longer than planned.</p>' });
  log(`${logged + 1} work logs`);

  // ---------- Custom fields (WI-03): the team's set, filled in, with test cycle counts on QA work ----------
  const typeIds = await types();
  const scopes = { all: [] as number[], qa: ['Story', 'Task', 'Bug', 'UAT-Bug', 'PROD-Bug'].map((n) => typeIds[n]), bugs: ['Bug', 'UAT-Bug', 'PROD-Bug'].map((n) => typeIds[n]) };
  const fields: Record<string, { id: number; options: Record<string, number> }> = {};
  for (const f of TEAM_FIELDS) {
    const created = await asha.post('/custom-fields', { name: f.name, type: f.type, description: (f as { description?: string }).description, options: (f as { options?: string[] }).options });
    await asha.post(`/custom-fields/${created.id}/contexts`, { spaceKey: SEED_SPACE, workTypeIds: scopes[f.scope] });
    fields[f.name] = { id: created.id, options: Object.fromEntries((created.options as { id: number; name: string }[]).map((o) => [o.name, o.id])) };
  }
  const pickOpt = (field: string, i: number) => Object.values(fields[field].options)[i % Object.values(fields[field].options).length];
  let filled = 0;
  for (const [i, m] of made.entries()) {
    if (['Epic', 'Sub-task'].includes(m.type)) continue;
    const values: Record<string, unknown> = {
      [fields['Delivery Unit'].id]: pickOpt('Delivery Unit', i),
      [fields['Customer'].id]: pickOpt('Customer', i + 1),
      [fields['Work Category'].id]: pickOpt('Work Category', m.type.includes('Bug') ? 0 : i),
    };
    if (i % 3 === 0) values[fields['Customer (Single)'].id] = pickOpt('Customer (Single)', i);
    if (m.type === 'Dev Task') values[fields['AI Usage (Dev)'].id] = i % 2 === 0 ? 'Used for test data only' : 'Not used';
    if (['Story', 'Task', 'Bug', 'UAT-Bug', 'PROD-Bug'].includes(m.type) && (testers.includes(m.by) || m.type.includes('Bug'))) {
      // Test cycles: the pass and fail counts per cycle, and their total.
      const cycles = (i % 3) + 1;
      let total = 0;
      for (let c = 1; c <= cycles; c++) {
        const pass = 8 + ((i + c) % 9);
        const fail = (i + c) % 4;
        values[fields[`Cycle ${c} Pass Test Case Count`].id] = pass;
        values[fields[`Cycle ${c} Fail Test Case Count`].id] = fail;
        total += pass + fail;
      }
      values[fields['Number of Cycles'].id] = pickOpt('Number of Cycles', cycles - 1);
      values[fields['Total Number of Test Cases'].id] = total;
    }
    if (m.type.includes('Bug')) values[fields['Severity'].id] = pickOpt('Severity', i);
    await (await as(m.by === 'sam.okafor' ? 'priya.nair' : m.by)).patch(`/work-items/${m.key}`, { customFields: values });
    filled++;
  }
  log(`${TEAM_FIELDS.length} custom fields, ${filled} work items filled in`);

  // ---------- Finance Operations: a few items nobody else may see ----------
  for (let i = 0; i < 5; i++) {
    const types2 = (await ines.get(`/spaces/${SEED_OTHER_SPACE}/work-types`)).items as { name: string; id: number }[];
    await ines.post(`/spaces/${SEED_OTHER_SPACE}/work-items`, { workTypeId: types2.find((t) => t.name === 'Task')!.id, summary: pick(['Reconcile October invoices', 'Update vendor list', 'Review expense policy', 'Close month-end ledger', 'Archive Q3 receipts'], i) });
  }

  // ---------- A person who has left: history stays, the account is deactivated (US-02) ----------
  const sam = await as('sam.okafor');
  const samItem = await make('sam.okafor', 'Task', { summary: 'Draft the migration notes', assigneeId: id('sam.okafor'), labels: ['docs'] });
  await sam.post(`/work-items/${samItem.key}/comments`, { body: '<p>Draft is in the shared folder.</p>' });
  await move('sam.okafor', samItem.key, 'In Progress');
  await move('sam.okafor', samItem.key, 'Done');
  await asha.post(`/users/${id('sam.okafor')}/deactivate`);

  // ---------- Saved filters: private, shared with the space, with a group, starred ----------
  const myOpen = await priya.post('/filters', { name: 'My open work', query: 'assignee = currentUser() AND status != Done ORDER BY priority DESC' });
  await priya.post('/filters', { name: 'Open bugs', query: `space = ${SEED_SPACE} AND type IN (Bug, UAT-Bug, PROD-Bug) AND status != Done ORDER BY priority DESC`, sharing: { level: 'space', spaceKey: SEED_SPACE } });
  const qaQueue = await priya.post('/filters', { name: 'QA queue', query: `space = ${SEED_SPACE} AND status = "In Progress" AND type IN (Story, Task)`, sharing: { level: 'group', groupId: qaGroup } });
  await priya.post('/filters', { name: 'Reopened work', query: `space = ${SEED_SPACE} AND status CHANGED FROM Done`, sharing: { level: 'everyone' } });
  const bulkable = await priya.post('/filters', { name: 'Backlog to tidy up (bulk edit)', query: `space = ${SEED_SPACE} AND status = "To Do" AND sprint IS EMPTY ORDER BY rank`, sharing: { level: 'space', spaceKey: SEED_SPACE } });
  for (const f of [myOpen, qaQueue, bulkable]) await priya.put(`/me/stars/filter/${f.id}`, {});
  await asha.post('/filters', { name: 'Everything updated this week', query: 'updated >= startOfWeek() ORDER BY updated DESC' });
  log('groups and saved filters');

  // ---------- Dashboards (RP-04): a default one for the leads, one shared with the space, one with a group ----------
  const dash = async (who: SeedApi, body: Record<string, unknown>, gadgets: Record<string, unknown>[], extra: { default?: boolean; share?: Record<string, unknown> } = {}) => {
    const d = await who.post('/dashboards', body);
    for (const g of gadgets) await who.post(`/dashboards/${d.id}/gadgets`, g);
    if (extra.share) await who.put(`/dashboards/${d.id}/sharing`, extra.share);
    if (extra.default) await who.put(`/dashboards/${d.id}/default`, { isDefault: true });
    return d;
  };
  await dash(priya, { name: 'Sprint overview', description: 'How the sprint is going', layout: 'two_equal' }, [
    { type: 'sprint_burndown', settings: { boardId: scrumBoard } },
    { type: 'assigned_to_me' },
    { type: 'created_vs_resolved', settings: { source: { type: 'board', id: scrumBoard }, days: 30, groupBy: 'week' } },
    { type: 'pie_chart', settings: { source: { type: 'board', id: scrumBoard }, by: 'status' } },
    { type: 'recent_activity', settings: { rows: 10 } },
  ], { default: true, share: { level: 'space', spaceKey: SEED_SPACE } });
  await dash(priya, { name: 'Quality watch', description: 'For the QA team', layout: 'two_wide_left' }, [
    { type: 'filter_results', title: 'QA queue', settings: { filterId: qaQueue.id, rows: 10, columns: ['status', 'assignee', 'priority'] } },
    { type: 'pie_chart', title: 'Work by assignee', settings: { source: { type: 'board', id: scrumBoard }, by: 'assignee' } },
    { type: 'created_vs_resolved', title: 'Kanban requests', settings: { source: { type: 'board', id: kanban.id }, days: 30, cumulative: true } },
  ], { share: { level: 'group', groupId: qaGroup } });
  await dash(asha, { name: 'Everything at a glance', layout: 'three' }, [
    { type: 'pie_chart', settings: { source: { type: 'board', id: scrumBoard }, by: 'priority' } },
    { type: 'recent_activity', settings: { rows: 15 } },
    { type: 'assigned_to_me', settings: { rows: 5 } },
  ], { default: true });
  const ravi = await as('ravi.menon');
  const raviOpen = await ravi.post('/filters', { name: 'My open work (Ravi)', query: 'assignee = currentUser() AND status != Done ORDER BY updated DESC' });
  await dash(ravi, { name: 'My day', layout: 'one' }, [{ type: 'assigned_to_me', settings: { rows: 15 } }, { type: 'filter_results', settings: { filterId: raviOpen.id } }], { default: true });
  log('dashboards');

  // ---------- Attachments on three items ----------
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  await (await as(done7[0].owner)).upload(`/work-items/${done7[0].key}/attachments`, 'screenshot.png', png, 'image/png');
  await (await as(testers[0])).upload(`/work-items/${doing3[0].key}/attachments`, 'test-notes.txt', Buffer.from('Cycle 1: all 14 cases ran. Two failures logged against the checkout form.\n'), 'text/plain');
  await (await as('priya.nair')).upload(`/work-items/${epic.key}/attachments`, 'portal-wireframe.png', png, 'image/png');

  // ---------- Notifications for the two people who demo (NT-01): mentions, an assignment, watched activity ----------
  const demoTalk = [...done7, ...doing3].slice(0, 3);
  for (const [i, k] of demoTalk.entries()) {
    const author = pick(testers, i);
    await (await as(author)).post(`/work-items/${k.key}/comments`, {
      body: `<p>Heads up <span data-user-id="${id('priya.nair')}">@Priya Nair</span> and <span data-user-id="${id('asha.rao')}">@Asha Rao</span>: this needs your sign-off before the release.</p>`,
      mentionedUserIds: [id('priya.nair'), id('asha.rao')],
    });
  }
  await asha.post(`/work-items/${epic.key}/watchers`, {});
  await (await as('ravi.menon')).post(`/work-items/${epic.key}/comments`, { body: '<p>Epic scope is unchanged; the two rolled-over stories are on track.</p>' });
  const forPriya = (await (await as('priya.nair')).get(`/search?q=${encodeURIComponent('Quick request')}`)).items?.[0];
  if (forPriya) await (await as('ravi.menon')).patch(`/work-items/${forPriya.key}`, { assigneeId: id('priya.nair') });
  log('attachments and notifications');

  // Spread what the API just recorded over the weeks it belongs to, so reports have a shape (BE-16).
  const spread = await spreadHistory(db);
  log(`history spread over ${spread.sprints} sprints and ${spread.items} items`);

  // Everyone starts with a few notifications read, so the bell is not empty or overwhelming.
  const items = await db.selectFrom('work_items').select((eb) => eb.fn.countAll<number>().as('n')).executeTakeFirstOrThrow();
  return { users: PEOPLE.length, spaces: [SEED_SPACE, SEED_OTHER_SPACE], items: Number(items.n), sprints: ['PTB Sprint 2 (closed)', 'PTB Sprint 3 (active)', 'PTB Hotfix sprint (active)', 'PTB Sprint 4 (future)'], password: SEED_PASSWORD, admin: 'asha.rao' };
}
