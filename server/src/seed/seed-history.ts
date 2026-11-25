import type { Database } from '../db/database.module';

/**
 * Demo history (BE-16). The seed builds its data through the API, so everything happened within a few minutes and
 * every report would draw a single dot. This spreads that history over the sprints and weeks it belongs to, so the
 * charts have a shape: sprint start and completion moments, when items were added and finished, when they were
 * created. It only moves timestamps; every status, estimate and membership is exactly what the API recorded.
 * Deterministic: the same seed always gives the same picture.
 */
const frac = (n: number) => ((Math.imul(n + 17, 2654435761) >>> 0) % 1000) / 1000;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export async function spreadHistory(db: Database, now: Date = new Date()): Promise<{ items: number; sprints: number }> {
  const t = now.getTime();
  const done = new Set<number>();
  const rowsOf = (itemId: number) =>
    db.selectFrom('history').select(['id', 'field', 'new_value']).where('work_item_id', '=', itemId).where('field', 'in', ['status', 'original_estimate', 'story_points']).orderBy('id').execute();
  const finalNames = new Set((await db.selectFrom('statuses').select('name').where('is_final', '=', true).execute()).map((s) => s.name));

  /** Lay an item's recorded changes over [from, to], in order, never before `from`. */
  async function lay(itemId: number, from: number, to: number) {
    const rows = await rowsOf(itemId);
    let lastFinal: number | null = null;
    for (const [j, r] of rows.entries()) {
      const at = Math.min(to, from + (to - from) * (0.05 + 0.85 * ((j + 1) / (rows.length + 1)) + 0.04 * frac(itemId + j)));
      await db.updateTable('history').set({ changed_at: new Date(at) }).where('id', '=', r.id).execute();
      if (r.field === 'status' && r.new_value && finalNames.has(r.new_value)) lastFinal = at;
      else if (r.field === 'status') lastFinal = null;
    }
    await db.updateTable('work_items').set({ resolved_at: lastFinal === null ? null : new Date(lastFinal) }).where('id', '=', itemId).where('resolved_at', 'is not', null).execute();
    return rows.length;
  }

  const sprints = await db
    .selectFrom('sprints')
    .select(['id', 'state', 'start_date', 'end_date'])
    .where('state', 'in', ['active', 'closed'])
    .where('deleted_at', 'is', null)
    .orderBy('start_date')
    .execute();
  // Closed sprints first: an item that rolled over keeps the story of the sprint it finished in.
  sprints.sort((a, b) => (a.state === b.state ? 0 : a.state === 'closed' ? -1 : 1));

  let touched = 0;
  for (const sprint of sprints) {
    const startDay = sprint.start_date as unknown as string;
    const start = Math.min(Date.parse(`${startDay}T09:00:00Z`), t - 2 * HOUR);
    const end = sprint.state === 'closed' ? Math.min(Date.parse(`${sprint.end_date as unknown as string}T17:00:00Z`), t - HOUR) : t;
    const span = Math.max(end - start, HOUR);
    await db.updateTable('sprints').set({ started_at: new Date(start), completed_at: sprint.state === 'closed' ? new Date(end) : null }).where('id', '=', sprint.id).execute();

    const members = await db.selectFrom('sprint_items').select(['id', 'work_item_id', 'removed_at']).where('sprint_id', '=', sprint.id).orderBy('id').execute();
    const parents = members.map((m) => m.work_item_id);
    const subs = parents.length ? await db.selectFrom('work_items').select(['id', 'parent_id']).where('parent_id', 'in', parents).where('deleted_at', 'is', null).execute() : [];

    for (const [i, m] of members.entries()) {
      // Most work was committed at the start; about one item in eleven joined partway, which shows as a scope change.
      const joinedLate = sprint.state === 'active' && i % 11 === 7;
      const addedAt = joinedLate ? start + span * 0.35 : start - 30 * 60_000;
      await db.updateTable('sprint_items').set({ added_at: new Date(addedAt), removed_at: m.removed_at ? new Date(end) : null }).where('id', '=', m.id).execute();
      if (!done.has(m.work_item_id)) {
        done.add(m.work_item_id);
        const created = addedAt - (1 + 18 * frac(m.work_item_id)) * DAY;
        await db.updateTable('work_items').set({ created_at: new Date(created) }).where('id', '=', m.work_item_id).execute();
        await lay(m.work_item_id, joinedLate ? addedAt : start, end);
        touched++;
      }
    }
    for (const s of subs) {
      if (done.has(s.id)) continue;
      done.add(s.id);
      const parent = members.find((m) => m.work_item_id === s.parent_id);
      const from = start + (parent ? 0 : 0);
      await db.updateTable('work_items').set({ created_at: new Date(start - DAY * (0.5 + frac(s.id))) }).where('id', '=', s.id).execute();
      await lay(s.id, from, end);
      touched++;
    }
  }

  // Everything else (the backlog, the Kanban requests, the second space): created over the last four weeks, worked on since.
  const rest = await db.selectFrom('work_items').select(['id', 'created_at']).where('deleted_at', 'is', null).orderBy('id').execute();
  for (const r of rest) {
    if (done.has(r.id)) continue;
    const created = t - (2 + 26 * frac(r.id)) * DAY;
    await db.updateTable('work_items').set({ created_at: new Date(created) }).where('id', '=', r.id).execute();
    await lay(r.id, created, t - HOUR);
    touched++;
  }
  return { items: touched, sprints: sprints.length };
}
