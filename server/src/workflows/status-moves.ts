import { sql } from 'kysely';
import type { Database } from '../db/database.module';

export type TargetStatus = { id: number; name: string; is_final: boolean };

async function defaultResolutionId(trx: Database): Promise<number> {
  const row = await trx.selectFrom('resolutions').select('id').where('deleted_at', 'is', null).orderBy('position').limit(1).executeTakeFirstOrThrow();
  return row.id;
}

/**
 * The one place a status change touches resolution (P-07, P-21): entering a final status sets it, leaving clears it,
 * and moving between final statuses keeps the first resolved time. Transitions and migrations both come through here.
 * `resolutionId` replaces the resolution when the target is final; otherwise a final-to-final move keeps what it had.
 */
export async function moveItems(
  trx: Database,
  itemIds: number[],
  to: TargetStatus,
  actorId: number | null,
  resolutionId: number | null = null,
): Promise<void> {
  if (itemIds.length === 0) return;
  const fallback = await defaultResolutionId(trx);
  const { rows } = await sql<{ id: number; old_status: number; old_resolution: number | null; new_resolution: number | null }>`
    WITH old AS (
      SELECT id, status_id, resolution_id FROM work_items WHERE id = ANY(${itemIds}::int[]) FOR UPDATE
    )
    UPDATE work_items w SET
      status_id = ${to.id}::int,
      resolution_id = CASE WHEN ${to.is_final}::boolean THEN coalesce(${resolutionId}::int, w.resolution_id, ${fallback}::int) END,
      resolved_at = CASE WHEN ${to.is_final}::boolean THEN coalesce(w.resolved_at, now()) END
    FROM old WHERE w.id = old.id
    RETURNING w.id, old.status_id AS old_status, old.resolution_id AS old_resolution, w.resolution_id AS new_resolution
  `.execute(trx);

  // Status first, then resolution, so each item's history reads in the order things happened.
  const moved = rows.filter((r) => r.old_status !== to.id);
  if (moved.length) {
    await sql`
      INSERT INTO history (work_item_id, user_id, field, old_value, new_value, old_refs, new_refs)
      SELECT m.id, ${actorId}::int, 'status', s.name, ${to.name}::text, ARRAY[s.id], ARRAY[${to.id}::int]
      FROM unnest(${moved.map((r) => r.id)}::int[], ${moved.map((r) => r.old_status)}::int[]) AS m(id, old_status)
      JOIN statuses s ON s.id = m.old_status
      ORDER BY m.id
    `.execute(trx);
  }
  const resolved = rows.filter((r) => r.old_resolution !== r.new_resolution);
  if (resolved.length) {
    await sql`
      INSERT INTO history (work_item_id, user_id, field, old_value, new_value)
      SELECT m.id, ${actorId}::int, 'resolution', o.name, n.name
      FROM unnest(${resolved.map((r) => r.id)}::int[], ${resolved.map((r) => r.old_resolution)}::int[], ${resolved.map((r) => r.new_resolution)}::int[]) AS m(id, old_resolution, new_resolution)
      LEFT JOIN resolutions o ON o.id = m.old_resolution
      LEFT JOIN resolutions n ON n.id = m.new_resolution
      ORDER BY m.id
    `.execute(trx);
  }
}

/** P-24: a change to a status's final flag applies at once to the items in it, dated now, with history. Returns how many changed. */
export async function recalculateFinal(trx: Database, statusId: number, nowFinal: boolean, actorId: number): Promise<number> {
  const fallback = await defaultResolutionId(trx);
  const { rows } = await sql<{ changed: number }>`
    WITH changed AS (
      SELECT id, resolution_id FROM work_items
      WHERE status_id = ${statusId}::int AND (CASE WHEN ${nowFinal}::boolean THEN resolution_id IS NULL ELSE resolution_id IS NOT NULL OR resolved_at IS NOT NULL END)
      FOR UPDATE
    ), updated AS (
      UPDATE work_items w SET
        resolution_id = CASE WHEN ${nowFinal}::boolean THEN ${fallback}::int END,
        resolved_at = CASE WHEN ${nowFinal}::boolean THEN now() END
      FROM changed c WHERE w.id = c.id
      RETURNING w.id, c.resolution_id AS old_resolution, w.resolution_id AS new_resolution
    ), logged AS (
      INSERT INTO history (work_item_id, user_id, field, old_value, new_value)
      SELECT u.id, ${actorId}::int, 'resolution', o.name, n.name
      FROM updated u
      LEFT JOIN resolutions o ON o.id = u.old_resolution
      LEFT JOIN resolutions n ON n.id = u.new_resolution
      WHERE u.old_resolution IS DISTINCT FROM u.new_resolution
      RETURNING 1
    )
    SELECT count(*)::int AS changed FROM updated
  `.execute(trx);
  return rows[0].changed;
}
