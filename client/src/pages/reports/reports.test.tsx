import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axeViolations } from '../../test/axe';
import { error, fakeApi, userFixture } from '../../test/fakeApi';
import { renderApp } from '../../test/renderApp';
import { fireEvent, render } from '@testing-library/react';
import { AgentsReport } from './AgentsReport';
import { ChartSurface } from './chart/ChartSurface';

afterEach(() => vi.unstubAllGlobals());
beforeEach(() => localStorage.clear());
const task = { id: 2, name: 'Task', icon: 'check', color: 'task', level: 0 };
const st = (id: number, name: string, category: string, isFinal = false) => ({ id, name, category, isFinal, itemCount: 0 });
const col = (id: number, name: string, category: string, isFinal: boolean) => ({ id, name, position: id, statuses: [st(id, name, category, isFinal)], minItems: null, maxItems: null, isLast: isFinal });
const boardDto = (type: 'scrum' | 'kanban', over: object = {}) => ({
  id: type === 'scrum' ? 1 : 3, name: type === 'scrum' ? 'PTB Scrum board' : 'Quick requests', type, spaceKey: 'PTB', filterQuery: '', columnMode: 'simplified', kanbanBacklog: false, doneHideDays: 14, savedFilter: null,
  columns: [col(1, 'To Do', 'todo', false), col(2, 'In Progress', 'in_progress', false), col(3, 'Done', 'done', true)], hiddenStatuses: [], canAdminister: true, canConfigure: true, updatedAt: '', ...over,
});
const meta = (unit = 'points', over: object = {}) => ({ boardId: 1, statistic: unit === 'points' ? 'story_points' : unit === 'minutes' ? 'original_estimate' : 'issue_count', unit, timeZone: 'UTC', generatedAt: '2026-11-10T00:00:00.000Z', warnings: [], ...over });
const sprint = { id: 5, name: 'Sprint 3', goal: 'Ship it', state: 'active', startDate: '2026-11-02', endDate: '2026-11-06', startedAt: '2026-11-02T08:00:00.000Z', completedAt: null };
const sprintDto = (id: number, name: string, state: string, over: object = {}) => ({ id, name, goal: null, state, startDate: '2026-11-02', endDate: '2026-11-06', position: id, completedAt: state === 'closed' ? '2026-11-06T17:00:00.000Z' : null, ownerBoard: { id: 1, name: 'b', spaceKey: 'PTB' }, sharedWith: [], itemCount: 3, canManage: true, canEdit: true, ...over });
const day = (date: string, over: object = {}) => ({ date, working: true, actual: true, scope: 20, completed: 4, remaining: 16, ideal: 16, addedEstimate: 0, removedEstimate: 0, remainingKeys: ['PTB-1', 'PTB-2'], completedKeys: ['PTB-3'], addedKeys: [], removedKeys: [], ...over });
const burn = (unit = 'points') => ({
  meta: meta(unit), sprint, committed: 18, committedKeys: ['PTB-1', 'PTB-2', 'PTB-3'],
  points: [day('2026-11-02', { scope: 18, completed: 0, remaining: 18, ideal: 18 }), day('2026-11-03', { addedEstimate: 2, addedKeys: ['PTB-9'] }), day('2026-11-04', { working: false, actual: false, scope: null, completed: null, remaining: null })],
});
const searchRow = (key: string) => ({ key, summary: `Item ${key}`, spaceKey: 'PTB', spaceName: 'Portal', workType: task, status: { id: 1, name: 'To Do', category: 'todo', isFinal: false }, priority: null, assignee: null, dueDate: null, updatedAt: '', viewedAt: null, custom: {}, reporter: null, resolution: null, createdAt: '', resolvedAt: null, startDate: null, labels: [], components: [], fixVersions: [], originalEstimateMinutes: null, remainingEstimateMinutes: null, timeSpentMinutes: 0, storyPoints: 3, flagged: false, parentKey: null, sprint: null, canEdit: false, canAssign: false, canTransition: false, canDelete: false });
type Routes = Record<string, (r: Request, b: unknown) => { status: number; body?: unknown }>;
const mock = (type: 'scrum' | 'kanban', extra: Routes = {}, boardOver: object = {}) => {
  const b = boardDto(type, boardOver);
  return fakeApi({
    'GET /api/v1/settings/public': () => ({ status: 200, body: { productName: 'iJIRA' } }),
    'GET /api/v1/me': () => ({ status: 200, body: { ...userFixture, passwordChangeRequired: null } }),
    'GET /api/v1/spaces': () => ({ status: 200, body: { nextCursor: null, items: [] } }),
    'GET /api/v1/spaces/PTB': () => ({ status: 200, body: { id: 1, key: 'PTB', name: 'Portal', boards: [{ id: b.id, name: b.name, type }] } }),
    'GET /api/v1/notifications/unread-counts': () => ({ status: 200, body: { direct: 0, watching: 0, total: 0 } }),
    [`GET /api/v1/boards/${b.id}`]: () => ({ status: 200, body: b }),
    [`GET /api/v1/boards/${b.id}/reports`]: () => ({ status: 200, body: { meta: meta('points'), boardType: type, reports: [], itemCount: 10, openCount: 4, doneCount: 6, completedSprintCount: 2, activeSprint: type === 'scrum' ? sprint : null } }),
    [`GET /api/v1/boards/${b.id}/sprints`]: () => ({ status: 200, body: { nextCursor: null, items: [sprintDto(5, 'Sprint 3', 'active'), sprintDto(4, 'Sprint 2', 'closed'), sprintDto(6, 'Sprint 4', 'future')] } }),
    'POST /api/v1/work-items/search': (_r, body) => ({ status: 200, body: { total: 2, query: '', items: ((body as { query: string }).query.match(/PTB-\d+/g) ?? []).map(searchRow) } }),
    ...extra,
  });
};

describe('Reports tab and home', () => {
  it.each(['scrum', 'kanban'] as const)('refreshes an open %s report when the space changes', async type => {
    const id = type === 'scrum' ? 1 : 3;
    let count = 4;
    const events = new EventTarget();
    vi.stubGlobal('EventSource', class {
      addEventListener = events.addEventListener.bind(events);
      close() {}
    });
    try {
      mock(type, {
        [`GET /api/v1/boards/${id}/reports`]: () => ({status:200, body:{
          meta:meta('points'), boardType:type, reports:[], itemCount:count, openCount:count,
          doneCount:0, completedSprintCount:0, activeSprint:null,
        }}),
      });
      renderApp(`/spaces/PTB/boards/${id}/reports`);
      const tile = (await screen.findByText('work items on this board')).previousElementSibling;
      expect(tile).toHaveTextContent('4');
      for (count of [5, 4]) {
        events.dispatchEvent(new Event('changed'));
        await waitFor(() => expect(tile).toHaveTextContent(String(count)), {timeout:2500});
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('groups Kanban completions by type and keeps exact cycle values in the table', async () => {
    const user = userEvent.setup();
    const row = { sprint:'No sprint', kind:'Task', assignee:'Grace', team:'Unit A', completed:true, cycle:1.234567, lead:3, days:{Doing:2} };
    render(<AgentsReport scrum={false} rows={[row, {...row,cycle:null}, {...row,completed:false}]} />);
    expect(screen.queryByRole('button',{name:'Sprint'})).toBeNull();
    expect(screen.getByText('2 work items')).toBeVisible();
    await user.click(screen.getAllByTitle('Show data table')[0]);
    expect(screen.getByRole('cell',{name:'1.234567'})).toBeVisible();
  });
  it('filters completed work and cycle times, combines exclusions and resets', async () => {
    const user = userEvent.setup();
    const row = { sprint:'No sprint', kind:'Task', assignee:'Asha', team:'Unit A', completed:true, cycle:2, lead:3, days:{Doing:2} };
    render(<AgentsReport rows={[row, {...row,sprint:'Sprint 3',assignee:'Priya',cycle:6}]} />);
    expect(screen.getByText('4 days')).toBeVisible();
    await user.click(screen.getByRole('button',{name:'Sprint'}));
    await user.type(screen.getByRole('textbox'),'3');
    await user.click(screen.getByLabelText('Sprint 3'));
    expect(screen.getByText('6 days')).toBeVisible();
    await user.selectOptions(screen.getByRole('combobox'),'!=');
    expect(screen.getByText('2 days')).toBeVisible();
    await user.click(screen.getByRole('button',{name:'Work item assignee'}));
    await user.click(screen.getByLabelText('Priya'));
    expect(screen.getByText('0 work items')).toBeVisible();
    await user.click(screen.getByRole('button',{name:'Reset to default'}));
    expect(screen.getByText('2 work items')).toBeVisible();
  });
  it('Scrum boards show the Reports tab, tiles that add up, and every report group', async () => {
    mock('scrum');
    renderApp('/spaces/PTB/boards/1/reports');
    expect(await screen.findByRole('link', { name: 'Reports' })).toHaveAttribute('href', '/spaces/PTB/boards/1/reports');
    expect(await screen.findByText('work items on this board')).toBeInTheDocument();
    expect(screen.getByText('done').previousElementSibling).toHaveTextContent('6');
    expect(screen.getByText('not done').previousElementSibling).toHaveTextContent('4');
    for (const group of ['Sprint reports', 'Epics and releases', 'Flow and delivery', 'Work and people']) expect(screen.getByRole('heading', { name: group })).toBeInTheDocument();
    expect(screen.getAllByRole('link').filter((l) => /\/reports\//.test(l.getAttribute('href') ?? ''))).toHaveLength(16); // 15 report cards and the active sprint tile
    expect(screen.getByRole('link', { name: /Burndown chart/ })).toHaveTextContent('Sprint 3');
    expect(await axeViolations()).toEqual([]);
  });

  it('Kanban boards show the general reports only, and a Scrum report URL goes back to the home', async () => {
    mock('kanban');
    renderApp('/spaces/PTB/boards/3/reports/burndown');
    expect(await screen.findByRole('heading', { name: 'Flow and delivery' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Work and people' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Sprint reports' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link').filter((l) => /\/reports\//.test(l.getAttribute('href') ?? ''))).toHaveLength(7);
  });

  it('a last column that is not final shows the information banner with Configure columns', async () => {
    mock('scrum', {}, { columns: [col(1, 'To Do', 'todo', false), col(3, 'Shipped', 'in_progress', false)] });
    renderApp('/spaces/PTB/boards/1/reports');
    expect(await screen.findByText("Shipped is in the last column but isn't final, so its work items aren't counted as done in reports.")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Configure columns' })).toBeInTheDocument();
  });
});

describe('Burndown', () => {
  const routes: Routes = { 'GET /api/v1/boards/1/reports/burndown': () => ({ status: 200, body: burn('minutes') }) };

  it('names the unit everywhere, marks scope changes, and has a data table with the same numbers', async () => {
    const user = userEvent.setup();
    mock('scrum', routes);
    renderApp('/spaces/PTB/boards/1/reports/burndown');
    expect(await screen.findByRole('heading', { name: 'Burndown chart: Sprint 3' })).toBeInTheDocument();
    expect(await screen.findByText('Remaining hours · 2 Nov – 6 Nov')).toBeInTheDocument();
    expect(screen.getByText('At the start').previousElementSibling).toHaveTextContent('0.3h (18m)');
    expect(screen.getByRole('heading', { name: /Scope changes/ })).toBeInTheDocument();
    expect(screen.getAllByText('Added to the sprint').length).toBeGreaterThan(0);
    expect(screen.queryByRole('table', { name: 'Burndown chart: Sprint 3' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show data table' }));
    const table = await screen.findByRole('table', { name: 'Burndown chart: Sprint 3' });
    expect(within(table).getByText('Non-working day')).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'Remaining (hours)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hide data table' })).toHaveAttribute('aria-expanded', 'true');
    expect(await axeViolations()).toEqual([]);
  });

  it('the chart is one keyboard stop: arrows move through the days and are spoken, Enter opens the items', async () => {
    const user = userEvent.setup();
    mock('scrum', { 'GET /api/v1/boards/1/reports/burndown': () => ({ status: 200, body: burn('points') }) });
    renderApp('/spaces/PTB/boards/1/reports/burndown');
    const chart = await screen.findByRole('group', { name: 'Burndown chart: Sprint 3' });
    expect(chart).toHaveAttribute('aria-roledescription', 'chart');
    expect(chart).toHaveAccessibleDescription(/Burndown for Sprint 3 in story points/);
    chart.focus();
    await user.keyboard('{ArrowRight}');
    const live = chart.querySelector('[aria-live="polite"]') as HTMLElement;
    expect(live).toHaveTextContent(/Mon 2 Nov\. Remaining 18 story points/);
    await user.keyboard('{ArrowRight}');
    expect(live).toHaveTextContent(/Tue 3 Nov\. Remaining 16 story points/);
    await user.keyboard('{Enter}');
    const panel = await screen.findByRole('dialog', { name: /Not done on Tue 3 Nov/ });
    expect(await within(panel).findByRole('link', { name: 'PTB-1' })).toHaveAttribute('href', '/browse/PTB-1');
    expect(within(panel).getByRole('button', { name: 'Open in search' })).toBeInTheDocument();
  });

  it('a stat tile opens the work items behind it, with the same count', async () => {
    const user = userEvent.setup();
    const { calls } = mock('scrum', { 'GET /api/v1/boards/1/reports/burndown': () => ({ status: 200, body: burn('points') }) });
    renderApp('/spaces/PTB/boards/1/reports/burndown');
    await user.click(await screen.findByRole('button', { name: /At the start/ }));
    const panel = await screen.findByRole('dialog', { name: 'At the start' });
    expect(within(panel).getByText(/3 work items/)).toBeInTheDocument();
    await waitFor(() => expect(calls.some((c) => c.path === '/api/v1/work-items/search' && /PTB-1.*PTB-2.*PTB-3/.test(String((c.body as { query: string }).query)))).toBe(true));
  });

  it('shows the empty state when the board has no sprint to report on', async () => {
    mock('scrum', { 'GET /api/v1/boards/1/sprints': () => ({ status: 200, body: { nextCursor: null, items: [sprintDto(6, 'Sprint 4', 'future')] } }) });
    renderApp('/spaces/PTB/boards/1/reports/burndown');
    expect(await screen.findByText('No sprints to report on')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Backlog' })).toBeInTheDocument();
  });

  it('a failed chart says so and offers Try again', async () => {
    mock('scrum', { 'GET /api/v1/boards/1/reports/burndown': () => error(500, 'SERVER_ERROR') });
    renderApp('/spaces/PTB/boards/1/reports/burndown');
    expect(await screen.findByText("Couldn't load this chart.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});

describe('other Scrum reports', () => {
  it('Burnup follows the same unit and lists the totals', async () => {
    mock('scrum', { 'GET /api/v1/boards/1/reports/burnup': () => ({ status: 200, body: burn('points') }) });
    renderApp('/spaces/PTB/boards/1/reports/burnup');
    expect(await screen.findByRole('heading', { name: 'Burnup chart: Sprint 3' })).toBeInTheDocument();
    expect((await screen.findByText('Scope now')).previousElementSibling).toHaveTextContent('20 story points');
    expect(screen.getByText('Left to do').previousElementSibling).toHaveTextContent('16 story points');
  });

  it('Sprint report lists completed, not completed and removed work in real tables, and passes axe', async () => {
    const total = (count: number, estimate: number) => ({ count, estimate });
    const item = (key: string, done: boolean, added = false) => ({ key, summary: `Item ${key}`, statusName: done ? 'Done' : 'To Do', done, estimateAtStart: 3, estimateAtEnd: 3, addedAfterStart: added });
    mock('scrum', { 'GET /api/v1/boards/1/reports/sprint-report': () => ({ status: 200, body: { meta: meta('points'), sprint, committed: total(3, 9), added: total(1, 3), completed: total(2, 6), notCompleted: total(1, 3), removed: total(0, 0), completedItems: [item('PTB-1', true), item('PTB-2', true, true)], notCompletedItems: [item('PTB-3', false)], removedItems: [] } }) });
    renderApp('/spaces/PTB/boards/1/reports/sprint-report');
    expect(await screen.findByRole('heading', { name: 'Completed work items (2)' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Work items not completed (1)' })).toBeInTheDocument();
    expect(screen.getByText('No work items were removed.')).toBeInTheDocument();
    expect(screen.getByText('Added after start')).toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);
  });

  it('Velocity shows an average and a table, and Completed sprints links to each sprint report', async () => {
    const user = userEvent.setup();
    mock('scrum', {
      'GET /api/v1/boards/1/reports/velocity': () => ({ status: 200, body: { meta: meta('points'), averageCompleted: 8, sprints: [{ sprintId: 4, name: 'Sprint 2', startDate: '2026-10-19', endDate: '2026-10-23', completedAt: '2026-10-23T17:00:00.000Z', committed: 10, completed: 8, committedKeys: ['PTB-1'], completedKeys: ['PTB-2'] }] } }),
      'GET /api/v1/boards/1/reports/completed-sprints': () => ({ status: 200, body: { meta: meta('points'), items: [{ ...sprintDto(4, 'Sprint 2', 'closed'), startedAt: '', committedCount: 4, completedCount: 3, notCompletedCount: 1, completedEstimate: 8 }] } }),
    });
    renderApp('/spaces/PTB/boards/1/reports/velocity');
    expect(await screen.findByText('Average completed')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show data table' }));
    expect(within(await screen.findByRole('table', { name: 'Velocity chart' })).getByText('Sprint 2')).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'All reports' }));
    await user.click(await screen.findByRole('link', { name: /Completed sprints/ }));
    expect(await screen.findByRole('link', { name: 'Sprint 2' })).toHaveAttribute('href', '/spaces/PTB/boards/1/reports/sprint-report?sprint=4');
  });

  it('Epic and release burndown show scope, done and remaining, and the release date', async () => {
    const pts = [{ date: '2026-11-02', actual: true, scope: 10, completed: 0, remaining: 10, addedEstimate: 0, removedEstimate: 0, remainingKeys: ['PTB-1'], completedKeys: [], addedKeys: [], removedKeys: [] }, { date: '2026-11-03', actual: true, scope: 10, completed: 4, remaining: 6, addedEstimate: 0, removedEstimate: 0, remainingKeys: ['PTB-1'], completedKeys: ['PTB-2'], addedKeys: [], removedKeys: [] }];
    mock('scrum', {
      'GET /api/v1/spaces/PTB/versions': () => ({ status: 200, body: { items: [{ id: 9, name: '2.4', description: null, status: 'unreleased', startDate: null, releaseDate: '2026-11-03', itemCount: 2 }] } }),
      'GET /api/v1/boards/1/reports/release-burndown': () => ({ status: 200, body: { meta: meta('points'), subject: { name: '2.4', key: null, versionId: 9, releaseDate: '2026-11-03' }, points: pts } }),
    });
    renderApp('/spaces/PTB/boards/1/reports/release-burndown');
    expect(await screen.findByRole('heading', { name: 'Release burndown: 2.4' })).toBeInTheDocument();
    expect((await screen.findByText('Remaining', { selector: '[class*=tileLabel]' })).previousElementSibling).toHaveTextContent('6 story points');
    expect(screen.getByText('Release date').previousElementSibling).toHaveTextContent('3 Nov 2026');
  });
});

describe('general reports', () => {
  it('Cumulative flow: bands per column, legend entries toggle a band, and the table has a Total', async () => {
    const user = userEvent.setup();
    mock('kanban', { 'GET /api/v1/boards/3/reports/cumulative-flow': () => ({ status: 200, body: { meta: meta('items'), columns: [{ id: 1, name: 'To Do' }, { id: 2, name: 'In Progress' }, { id: 3, name: 'Done' }], points: [{ date: '2026-11-02', counts: [5, 2, 1] }, { date: '2026-11-03', counts: [4, 3, 2] }] } }) });
    renderApp('/spaces/PTB/boards/3/reports/cumulative-flow');
    expect(await screen.findByRole('heading', { name: 'Cumulative flow diagram' })).toBeInTheDocument();
    expect(screen.getByText(/redraws earlier days/)).toBeInTheDocument();
    const legend = await screen.findByRole('list', { name: 'Legend' });
    const toggle = within(legend).getByRole('button', { name: 'In Progress' });
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(screen.getByRole('button', { name: 'Show data table' }));
    const table = await screen.findByRole('table', { name: 'Cumulative flow diagram' });
    expect(within(table).getByRole('columnheader', { name: 'Total' })).toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);
  });

  it('Cumulative flow: a band point opens that column on that day through the items endpoint, and a 404 says so', async () => {
    const user = userEvent.setup();
    let gone = false;
    const { calls } = mock('kanban', {
      'GET /api/v1/boards/3/reports/cumulative-flow': () => ({ status: 200, body: { meta: meta('items'), columns: [{ id: 1, name: 'To Do' }, { id: 2, name: 'In Progress' }, { id: 3, name: 'Done' }], points: [{ date: '2026-11-02', counts: [5, 2, 1] }, { date: '2026-11-03', counts: [4, 3, 2] }] } }),
      'GET /api/v1/boards/3/reports/cumulative-flow/items': (r) => (gone ? error(404, 'NOT_FOUND') : { status: 200, body: { date: new URL(r.url).searchParams.get('date'), columnId: Number(new URL(r.url).searchParams.get('columnId')), columnName: 'Done', count: 2, keys: ['PTB-1', 'PTB-2'], truncated: false } }),
    });
    renderApp('/spaces/PTB/boards/3/reports/cumulative-flow?table=1');
    const table = await screen.findByRole('table', { name: 'Cumulative flow diagram' });
    await user.click(within(table).getAllByRole('button', { name: '2, show the work items' })[0]);
    const panel = await screen.findByRole('dialog', { name: /on Mon 2 Nov/ });
    expect(await within(panel).findByRole('link', { name: 'PTB-1' })).toBeInTheDocument();
    expect(calls.find((c) => c.path.endsWith('/cumulative-flow/items'))).toBeTruthy();
    await user.keyboard('{Escape}');
    gone = true;
    await user.click(within(table).getAllByRole('button', { name: '3, show the work items' })[0]);
    expect(await screen.findByText(/isn't available any more/)).toBeInTheDocument();
  });

  it('Pie chart: a slice list that is also the legend, drill-through by keys, and the total row', async () => {
    const user = userEvent.setup();
    mock('kanban', { 'GET /api/v1/boards/3/reports/pie-chart': () => ({ status: 200, body: { meta: meta('items'), by: 'status', total: 5, segments: [{ keys: ['PTB-1', 'PTB-2', 'PTB-3'], truncated: false, label: 'To Do', count: 3, query: 'status = "To Do"' }, { keys: ['PTB-4', 'PTB-5'], truncated: false, label: 'Done', count: 2, query: null }] } }) });
    renderApp('/spaces/PTB/boards/3/reports/pie-chart');
    const entry = await screen.findByRole('button', { name: /^To Do\s?3 \(60%\)$/ });
    await user.click(entry);
    const panel = await screen.findByRole('dialog', { name: 'To Do' });
    expect(within(panel).getByText(/3 work items/)).toBeInTheDocument();
    expect(await within(panel).findByRole('link', { name: 'PTB-3' })).toBeInTheDocument();
  });

  it('Control chart: tiles in days, and a dot opens the work item', async () => {
    mock('kanban', { 'GET /api/v1/boards/3/reports/control-chart': () => ({ status: 200, body: { meta: meta('items'), truncated: false, meanCycleMinutes: 2880, medianCycleMinutes: 2880, stdDevCycleMinutes: 0, items: [{ key: 'PTB-7', summary: 'Seven', resolvedAt: '2026-11-05T10:00:00.000Z', leadMinutes: 4000, cycleMinutes: 2880 }] } }) });
    renderApp('/spaces/PTB/boards/3/reports/control-chart');
    expect((await screen.findByText('Median')).previousElementSibling).toHaveTextContent('2 days');
    const chart = await screen.findByRole('group', { name: 'Control chart' });
    chart.focus();
    await userEvent.setup().keyboard('{ArrowRight}');
    expect(chart.querySelector('[aria-live="polite"]')).toHaveTextContent(/PTB-7 Seven\. PTB-7 2 days/);
  });

  it('Created vs resolved, Average age, Workload and Time tracking render with the unit and table alternative', async () => {
    mock('kanban', {
      'GET /api/v1/boards/3/reports/created-vs-resolved': () => ({ status: 200, body: { meta: meta('items'), points: [{ date: '2026-11-02', created: 3, resolved: 1, unresolvedCreated: 2, createdKeys: ['PTB-1', 'PTB-2', 'PTB-3'], resolvedKeys: ['PTB-4'], truncated: false }] } }),
      'GET /api/v1/boards/3/reports/average-age': () => ({ status: 200, body: { meta: meta('items'), points: [{ date: '2026-11-02', averageDays: 4.5, openCount: 3 }] } }),
      'GET /api/v1/boards/3/reports/workload': () => ({ status: 200, body: { meta: meta('items'), rows: [{ keys: ['PTB-1', 'PTB-2'], truncated: false, userId: 7, name: 'Asha Rao', openCount: 2, remainingMinutes: 120, originalMinutes: 240, storyPoints: 5, unestimated: 0 }, { keys: ['PTB-3'], truncated: false, userId: null, name: 'Unassigned', openCount: 1, remainingMinutes: 0, originalMinutes: 0, storyPoints: 0, unestimated: 1 }] } }),
      'GET /api/v1/boards/3/reports/time-tracking': () => ({ status: 200, body: { meta: meta('items'), truncated: false, totalSpentInPeriodMinutes: 120, totalOriginalMinutes: 240, totalRemainingMinutes: 180, items: [{ key: 'PTB-1', summary: 'One', originalMinutes: 240, remainingMinutes: 180, spentMinutes: 120, spentInPeriodMinutes: 120, accuracy: 0.5 }] } }),
    });
    renderApp('/spaces/PTB/boards/3/reports/created-vs-resolved');
    expect(await screen.findByText('2 more created than resolved')).toBeInTheDocument();
    const nav = userEvent.setup();
    await nav.click(screen.getByRole('combobox', { name: 'Report' }));
    await nav.click(await screen.findByRole('option', { name: 'Average age' }));
    expect((await screen.findAllByText('4.5 days')).length).toBeGreaterThan(0);
    await nav.click(screen.getByRole('combobox', { name: 'Report' }));
    await nav.click(await screen.findByRole('option', { name: 'User workload' }));
    expect(await screen.findByText('People with open work')).toBeInTheDocument();
    expect((await screen.findByText('Unassigned work items')).previousElementSibling).toHaveTextContent('1');
    await nav.click(screen.getByRole('combobox', { name: 'Report' }));
    await nav.click(await screen.findByRole('option', { name: 'Time tracking report' }));
    expect(await screen.findByRole('table', { name: 'Time tracking report' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show data table' })).not.toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);
  });
});

describe('Gate 3 defects', () => {
  it('DEF-028: in a stacked chart a click opens the band under the pointer, not the first drillable one', () => {
    const onDrill = vi.fn();
    const target = (title: string) => ({ title, keys: ['PTB-1'], count: 1 });
    const columns = [{ key: 'd', title: 'Day', x: 100, rows: [
      { name: 'Done', color: 'x', value: '1', y: 300, drill: target('Done band') },
      { name: 'In Progress', color: 'x', value: '2', y: 200, drill: target('In Progress band') },
      { name: 'To Do', color: 'x', value: '3', y: 100, drill: target('To Do band') },
    ] }];
    const { container } = render(<ChartSurface labelledBy="t" summary="s" width={600} height={340} columns={columns} onDrill={onDrill} pick="band"><g /></ChartSurface>);
    const surface = container.querySelector('[aria-roledescription="chart"]') as HTMLElement;
    fireEvent.click(surface, { clientX: 100, clientY: 250 });
    expect(onDrill).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'In Progress band' }));
    fireEvent.click(surface, { clientX: 100, clientY: 150 });
    expect(onDrill).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'To Do band' }));
    fireEvent.click(surface, { clientX: 100, clientY: 320 });
    expect(onDrill).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Done band' }));
  });

  it('DEF-023: pie legend entries and tiles are named by their visible text', async () => {
    mock('kanban', { 'GET /api/v1/boards/3/reports/pie-chart': () => ({ status: 200, body: { meta: meta('items'), by: 'status', total: 5, segments: [{ keys: ['PTB-1', 'PTB-2', 'PTB-3'], truncated: false, label: 'To Do', count: 3, query: null }, { keys: ['PTB-4', 'PTB-5'], truncated: false, label: 'Done', count: 2, query: null }] } }) });
    renderApp('/spaces/PTB/boards/3/reports/pie-chart');
    const entry = await screen.findByRole('button', { name: /^To Do\s?3 \(60%\)$/ });
    expect(entry).toHaveTextContent('To Do');
    expect(await axeViolations()).toEqual([]);
  });

  const withPoints = (unestimated: { count: number; keys: string[] }, over: object = {}) => ({ meta: meta('points'), sprint, committed: 0, committedKeys: ['PTB-1', 'PTB-2'], unestimated, points: [day('2026-11-02', { scope: 0, completed: 0, remaining: 0, ideal: 0, remainingKeys: ['PTB-1', 'PTB-2'], completedKeys: [] })], ...over });
  const searchRoute = (subtasks: string[]) => (_r: Request, body: unknown) => {
    const query = String((body as { query: string }).query);
    const wanted = (query.match(/PTB-\d+/g) ?? []).filter((k) => !query.includes('Sub-task') || subtasks.includes(k));
    return { status: 200, body: { total: wanted.length, query: '', items: wanted.map(searchRow) } };
  };

  it('DEF-026: a sprint with work items and no story points shows the chart and a banner with Show them, not the empty state', async () => {
    const user = userEvent.setup();
    mock('scrum', {
      'GET /api/v1/boards/1/reports/burndown': () => ({ status: 200, body: withPoints({ count: 2, keys: ['PTB-1', 'PTB-2'] }) }),
      'POST /api/v1/work-items/search': searchRoute([]),
    });
    renderApp('/spaces/PTB/boards/1/reports/burndown');
    expect(await screen.findByText('2 work items have no story points and count as 0.')).toBeInTheDocument();
    expect(screen.queryByText('Nothing to burn down')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show them' }));
    const panel = await screen.findByRole('dialog', { name: 'Work items without story points' });
    expect(await within(panel).findByRole('link', { name: 'PTB-2' })).toBeInTheDocument();
  });

  it('DEF-026: sub-tasks have no story points of their own: they get their own note, and the count and list leave them out', async () => {
    const user = userEvent.setup();
    mock('scrum', {
      'GET /api/v1/boards/1/reports/burndown': () => ({ status: 200, body: { ...burn('points'), unestimated: { count: 2, keys: ['PTB-2', 'PTB-3'] } } }),
      'POST /api/v1/work-items/search': searchRoute(['PTB-3']),
    });
    renderApp('/spaces/PTB/boards/1/reports/burndown');
    expect(await screen.findByText('1 work item has no story points and counts as 0.')).toBeInTheDocument();
    expect(screen.getByText('1 sub-task has no story points of its own and counts as 0.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show them' }));
    const panel = await screen.findByRole('dialog', { name: 'Work items without story points' });
    expect(await within(panel).findByRole('link', { name: 'PTB-2' })).toBeInTheDocument();
    expect(within(panel).queryByRole('link', { name: 'PTB-3' })).not.toBeInTheDocument();
  });

  it('DEF-026: when only sub-tasks lack points there is no "Show them" banner, just the sub-task note', async () => {
    mock('scrum', {
      'GET /api/v1/boards/1/reports/burndown': () => ({ status: 200, body: { ...burn('points'), unestimated: { count: 1, keys: ['PTB-3'] } } }),
      'POST /api/v1/work-items/search': searchRoute(['PTB-3']),
    });
    renderApp('/spaces/PTB/boards/1/reports/burndown');
    expect(await screen.findByText('1 sub-task has no story points of its own and counts as 0.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show them' })).not.toBeInTheDocument();
  });

  it('DEF-024: added and removed on the same day are drawn side by side with their labels on different lines', async () => {
    const data2 = burn('points');
    data2.points[1] = day('2026-11-03', { addedEstimate: 2, removedEstimate: 1, addedKeys: ['PTB-9'], removedKeys: ['PTB-8'] });
    mock('scrum', { 'GET /api/v1/boards/1/reports/burndown': () => ({ status: 200, body: data2 }) });
    const { container } = renderApp('/spaces/PTB/boards/1/reports/burndown');
    await screen.findByRole('group', { name: 'Burndown chart: Sprint 3' });
    const label = (text: string) => [...container.querySelectorAll('svg text')].find((n) => n.textContent === text) as SVGTextElement;
    expect(label('+2').getAttribute('y')).not.toBe(label('−1').getAttribute('y'));
    expect(label('+2').getAttribute('x')).not.toBe(label('−1').getAttribute('x'));
  });

  it('DEF-025: epic burndown with no forecast leaves Forecast out of the tooltip and the spoken text', async () => {
    const user = userEvent.setup();
    const sp = (id: number, name: string) => ({ sprintId: id, name, state: 'closed', at: '2026-11-06T17:00:00.000Z', scope: 10, completed: 4, remaining: 6, addedEstimate: 0, doneEstimate: 4, addedKeys: [], doneKeys: [] });
    mock('scrum', {
      'POST /api/v1/work-items/search': () => ({ status: 200, body: { total: 1, query: '', items: [{ ...searchRow('PTB-1'), summary: 'Epic one' }] } }),
      'GET /api/v1/boards/1/reports/epic-burndown': () => ({ status: 200, body: { meta: meta('points'), subject: { name: 'Epic one', key: 'PTB-1', versionId: null, releaseDate: null }, points: [{ date: '2026-11-06', actual: true, scope: 10, completed: 4, remaining: 6, addedEstimate: 0, removedEstimate: 0, remainingKeys: ['PTB-1'], completedKeys: [], addedKeys: [], removedKeys: [] }], sprints: [sp(1, 'Sprint 1'), sp(2, 'Sprint 2')], forecast: { sprintsNeeded: null, averageDonePerSprint: null, sprintsUsed: 2, remainingColumns: [], date: null } } }),
    });
    renderApp('/spaces/PTB/boards/1/reports/epic-burndown');
    expect(await screen.findByText('Not enough history to forecast')).toBeInTheDocument();
    const chart = await screen.findByRole('group', { name: /Epic burndown/ });
    chart.focus();
    await user.keyboard('{ArrowRight}');
    const live = chart.querySelector('[aria-live="polite"]') as HTMLElement;
    expect(live).toHaveTextContent(/Sprint 1\. Done 4 story points\. Remaining 6 story points/);
    expect(live.textContent).not.toMatch(/Forecast/);
    expect(screen.queryByText('Forecast', { selector: '[class*=tooltipRow] span' })).not.toBeInTheDocument();
  });
});
