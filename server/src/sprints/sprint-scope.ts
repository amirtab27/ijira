import { RawBuilder, sql } from 'kysely';

/**
 * Sprint membership, as SQL over a work_items row aliased `i`. A-06: sub-tasks inherit their parent's sprint and epics
 * are never placed, so only level-0 items have rows of their own and sub-tasks are found through their parent.
 */
export function inSprint(sprintId: number): RawBuilder<boolean> {
  return sql<boolean>`(
    EXISTS (SELECT 1 FROM sprint_items si WHERE si.sprint_id = ${sprintId}::int AND si.work_item_id = i.id AND si.removed_at IS NULL)
    OR EXISTS (SELECT 1 FROM sprint_items si WHERE si.sprint_id = ${sprintId}::int AND si.work_item_id = i.parent_id AND si.removed_at IS NULL
               AND EXISTS (SELECT 1 FROM work_types pt WHERE pt.id = i.type_id AND pt.level = -1)))`;
}

/** In a future or active sprint, directly or through its parent. */
export function inOpenSprint(): RawBuilder<boolean> {
  return sql<boolean>`EXISTS (
    SELECT 1 FROM sprint_items si JOIN sprints sp ON sp.id = si.sprint_id
    WHERE si.removed_at IS NULL AND sp.deleted_at IS NULL AND sp.state IN ('future', 'active')
      AND (si.work_item_id = i.id OR (si.work_item_id = i.parent_id AND EXISTS (SELECT 1 FROM work_types pt WHERE pt.id = i.type_id AND pt.level = -1))))`;
}

/** Finished in a closed sprint: still a member of it, and still in the board's last column. */
export function finishedInClosedSprint(lastStatusIds: number[]): RawBuilder<boolean> {
  return sql<boolean>`(i.status_id = ANY(${lastStatusIds}::int[]) AND EXISTS (
    SELECT 1 FROM sprint_items si JOIN sprints sp ON sp.id = si.sprint_id
    WHERE si.work_item_id = i.id AND si.removed_at IS NULL AND sp.state = 'closed' AND sp.deleted_at IS NULL))`;
}

/** Sprints a board shows: its own and the ones shared with it. */
export function visibleToBoard(boardId: number): RawBuilder<boolean> {
  return sql<boolean>`(sp.board_id = ${boardId}::int OR EXISTS (SELECT 1 FROM sprint_boards sb WHERE sb.sprint_id = sp.id AND sb.board_id = ${boardId}::int))`;
}

/**
 * P-49. The end of an n-week sprint: the last working day on or before the last day of the n-th week, which runs seven days
 * from the start. Dates are plain YYYY-MM-DD, so no time zone can move them.
 */
export function sprintEnd(start: string, weeks: number, workingDays: number[], nonWorking: string[]): string {
  const day = (iso: string, plus: number) => {
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + plus);
    return d.toISOString().slice(0, 10);
  };
  const isoWeekday = (iso: string) => ((new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
  let candidate = day(start, weeks * 7 - 1);
  for (let i = 0; i < 14; i++) {
    if (workingDays.includes(isoWeekday(candidate)) && !nonWorking.includes(candidate)) return candidate;
    candidate = day(candidate, -1);
  }
  return day(start, weeks * 7 - 1);
}

/** In an active sprint that a board shows, directly or through its parent. */
export function inActiveSprintOf(boardId: number): RawBuilder<boolean> {
  return sql<boolean>`EXISTS (
    SELECT 1 FROM sprint_items si JOIN sprints sp ON sp.id = si.sprint_id
    WHERE si.removed_at IS NULL AND sp.deleted_at IS NULL AND sp.state = 'active'
      AND (sp.board_id = ${boardId}::int OR EXISTS (SELECT 1 FROM sprint_boards sb WHERE sb.sprint_id = sp.id AND sb.board_id = ${boardId}::int))
      AND (si.work_item_id = i.id OR (si.work_item_id = i.parent_id AND EXISTS (SELECT 1 FROM work_types pt WHERE pt.id = i.type_id AND pt.level = -1))))`;
}
