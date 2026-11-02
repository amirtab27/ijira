// Fictional data (P-15) shaped like the JIP seed, for development and tests until BE-7 and BE-5.
import { PAGE_SIZE, type ForYouItem, type ForYouList, type ForYouSource, type StarredData } from './source';

const people = {
  asha: { id: '2', name: 'Asha Rao' },
  ben: { id: '3', name: 'Ben Okafor' },
  chen: { id: '4', name: 'Chen Li' },
};

const day = (offset: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const SUMMARIES = [
  'Sign-in page rejects emails with capitals', 'Export the sprint report to CSV', 'Profile time zone list is unsorted',
  'Board column header overlaps the WIP limit', 'Add cost-savings label to UAT tickets', 'Timesheet totals skip weekends',
  'Search returns archived items', 'Clone keeps the old sprint', 'Attachment preview for PNG files', 'Mention list misses new users',
];

function makeItem(i: number): ForYouItem {
  const types = [['Story', 'story'], ['Bug', 'bug'], ['Task', 'task'], ['UAT-Bug', 'uatBug'], ['Sub-task', 'subTask']] as const;
  const statuses = [['To Do', 'todo', false], ['In Progress', 'inProgress', false], ['Done', 'done', true]] as const;
  const priorities = [['High', 'high'], ['Medium', 'medium'], ['Low', 'low'], ['Highest', 'highest']] as const;
  const [typeName, typeIcon] = types[i % types.length];
  const [statusName, statusCategory, statusFinal] = statuses[i % 2];
  const [priorityName, priorityIcon] = priorities[i % priorities.length];
  const assignees = [people.asha, people.ben, null, people.chen];
  return {
    key: `PTB-${60 - i}`,
    typeName, typeIcon,
    summary: SUMMARIES[i % SUMMARIES.length],
    spaceName: i % 3 === 0 ? 'Requests' : 'Platform Team Board',
    statusName, statusCategory, statusFinal,
    priorityName, priorityIcon,
    assignee: assignees[i % assignees.length],
    // Overdue, due today, on time, undated, as the seed's cards (PLAN.md section 7).
    dueDate: [day(-3), day(0), day(5), null][i % 4],
    viewedAt: ago(i * 37 + 3),
    updatedAt: ago(i * 53 + 10),
  };
}

const ALL = Array.from({ length: 32 }, (_, i) => makeItem(i));
const doneOne: ForYouItem = { ...makeItem(40), key: 'PTB-12', statusName: 'Done', statusCategory: 'done', statusFinal: true, dueDate: day(-10) };

const lists: Record<ForYouList, ForYouItem[]> = {
  // P-34: no final statuses in Assigned to me; soonest due first, undated last.
  assigned: [...ALL].filter((x) => !x.statusFinal).sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999')),
  recent: [doneOne, ...ALL.slice(0, 12)],
  watching: [doneOne, ...ALL.slice(5, 9)],
};

let starred: StarredData = {
  boards: [{ id: '1', name: 'PTB board', spaceKey: 'PTB', spaceName: 'Platform Team Board' }, { id: '2', name: 'Quick requests', spaceKey: 'REQ', spaceName: 'Requests' }],
  spaces: [{ key: 'PTB', name: 'Platform Team Board' }],
};

const wait = (ms = 250) => new Promise((r) => { setTimeout(r, ms); });

export function createMockSource(delay = 250): ForYouSource {
  return {
    async list(list, cursor) {
      await wait(delay);
      const start = cursor ? Number(cursor) : 0;
      const items = lists[list].slice(start, start + PAGE_SIZE);
      const end = start + items.length;
      return { items, nextCursor: end < lists[list].length ? String(end) : null };
    },
    async starred() {
      await wait(delay);
      return starred;
    },
    async setStar(target, on) {
      await wait(delay);
      if (on) return;
      starred = target.kind === 'board'
        ? { ...starred, boards: starred.boards.filter((b) => b.id !== target.id) }
        : { ...starred, spaces: starred.spaces.filter((s) => s.key !== target.key) };
    },
  };
}
