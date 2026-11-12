import { describe, expect, it } from 'vitest';
import { ANY, EMPTY_BASIC, buildQuery, parseBasic } from './basic';

const NOW = new Date('2026-11-10T12:00:00Z');

describe('Basic criteria and their query form', () => {
  it('builds relative and custom date criteria', () => {
    expect(buildQuery({ ...EMPTY_BASIC, created: { mode: '7', from: null, to: null } }, NOW)).toBe('created >= "2026-11-03" ORDER BY updated DESC');
    expect(buildQuery({ ...EMPTY_BASIC, updated: { mode: '30', from: null, to: null } }, NOW)).toBe('updated >= "2026-10-11" ORDER BY updated DESC');
    expect(buildQuery({ ...EMPTY_BASIC, due: { mode: 'custom', from: '2026-12-01', to: '2026-12-31' } }, NOW)).toBe('due >= "2026-12-01" AND due <= "2026-12-31" ORDER BY updated DESC');
    expect(buildQuery({ ...EMPTY_BASIC, due: ANY }, NOW)).toBe('ORDER BY updated DESC');
  });

  it('reads a query back into the controls, including extras and a custom date range', () => {
    const parsed = parseBasic('text ~ "login" AND status IN ("To Do", "Done") AND reporter = "Asha Rao" AND labels = ui AND created >= "2026-11-01" AND created <= "2026-11-05" ORDER BY updated DESC');
    expect(parsed).toMatchObject({ text: 'login', statuses: ['To Do', 'Done'], reporters: ['Asha Rao'], labels: ['ui'], created: { mode: 'custom', from: '2026-11-01', to: '2026-11-05' } });
    expect(parseBasic('assignee = currentUser() OR assignee IS EMPTY')).toBeNull();
    expect(parseBasic('(assignee = currentUser() OR assignee IS EMPTY)')?.assignees).toEqual(['Current user', 'Unassigned']);
  });

  it('refuses what the controls cannot show', () => {
    expect(parseBasic('status = Done OR priority = High')).toBeNull();
    expect(parseBasic('summary ~ "x" AND status = Done')).toBeNull();
    expect(parseBasic('status != Done')).toBeNull();
    expect(parseBasic('')).toMatchObject({ statuses: [] });
  });
});
