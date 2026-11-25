import { sql } from 'kysely';
import { ApiError } from '../common/api-error';
import type { Database } from '../db/database.module';
import { rankBetween } from '../common/rank';

/** oldRefs and newRefs name the rows behind old and new (status, versions, parent), so reports can replay history after renames (BE-16). */
export type FieldChange = { field: string; old: string | null; new: string | null; oldRefs?: number[] | null; newRefs?: number[] | null };

export type ItemRow = {
  id: number;
  key: string;
  number: number;
  space_id: number;
  type_id: number;
  parent_id: number | null;
  status_id: number;
  summary: string;
  assignee_id: number | null;
  reporter_id: number | null;
  archived_at: unknown;
  level: number;
  workflow_id: number;
};

/** Keys are upper case; a lower-case URL still finds the item. */
export function normaliseKey(key: string): string {
  return key.trim().toUpperCase();
}

/** The live item behind a key, or the one an old key now points to (WI-02). Null when neither exists. */
export async function findItem(db: Database, rawKey: string, lock = false): Promise<{ item: ItemRow; movedFrom: string | null } | null> {
  const key = normaliseKey(rawKey);
  const load = async (where: 'key' | 'old') => {
    let q = db
      .selectFrom('work_items as i')
      .innerJoin('work_types as t', 't.id', 'i.type_id')
      .select(['i.id', 'i.key', 'i.number', 'i.space_id', 'i.type_id', 'i.parent_id', 'i.status_id', 'i.summary', 'i.assignee_id', 'i.reporter_id', 'i.archived_at', 't.level', 't.workflow_id'])
      .where('i.deleted_at', 'is', null);
    q = where === 'key' ? q.where('i.key', '=', key) : q.where('i.id', '=', (eb) => eb.selectFrom('old_keys').select('work_item_id').where('key', '=', key));
    if (lock) q = q.forUpdate('i');
    return q.executeTakeFirst();
  };
  const direct = await load('key');
  if (direct) return { item: direct, movedFrom: null };
  const moved = await load('old');
  return moved ? { item: moved, movedFrom: key } : null;
}

export async function recordHistory(db: Database, itemId: number, actorId: number | null, changes: FieldChange[]): Promise<void> {
  if (changes.length === 0) return;
  await db
    .insertInto('history')
    .values(changes.map((c) => ({ work_item_id: itemId, user_id: actorId, field: c.field, old_value: c.old, new_value: c.new, old_refs: c.oldRefs ?? null, new_refs: c.newRefs ?? null })))
    .execute();
}

/** The rank that puts a new item after every other item of the space. The caller holds the space row, so this can't race. */
export async function nextRank(db: Database, spaceId: number): Promise<string> {
  const last = await db.selectFrom('work_items').select('rank').where('space_id', '=', spaceId).orderBy('rank', 'desc').limit(1).executeTakeFirst();
  return rankBetween(last?.rank ?? '', '');
}

/** Takes the next number of a space (WI-02). Numbers are never handed out twice, so deleted keys are never reused. */
export async function takeNumber(db: Database, spaceId: number): Promise<{ number: number; key: string }> {
  const row = await db
    .updateTable('spaces')
    .set({ next_number: sql<number>`next_number + 1` })
    .where('id', '=', spaceId)
    .returning(['key', sql<number>`next_number - 1`.as('number')])
    .executeTakeFirstOrThrow();
  return { number: row.number, key: `${row.key}-${row.number}` };
}

export function hierarchyError(field: string, message: string): ApiError {
  return new ApiError(400, 'INVALID_HIERARCHY', message, [{ field, message }]);
}

/**
 * WI-01. An epic has no parent; a standard item has none or an epic; a sub-task has a standard item, always.
 * Returns the parent's id, or null for none.
 */
export async function checkParent(db: Database, spaceId: number, level: number, parentKey: string | null | undefined, itemId: number | null): Promise<number | null> {
  if (level === 1) {
    if (parentKey) throw hierarchyError('parentKey', 'An epic cannot have a parent.');
    return null;
  }
  if (!parentKey) {
    if (level === -1) throw hierarchyError('parentKey', 'A sub-task needs a parent.');
    return null;
  }
  const found = await findItem(db, parentKey);
  if (!found || found.item.space_id !== spaceId || found.item.archived_at !== null) {
    throw ApiError.validation([{ field: 'parentKey', message: 'Choose a work item of this space that is not archived.' }]);
  }
  if (itemId !== null && found.item.id === itemId) throw hierarchyError('parentKey', 'A work item cannot be its own parent.');
  const wanted = level === 0 ? 1 : 0;
  if (found.item.level !== wanted) {
    throw hierarchyError('parentKey', level === 0 ? 'A parent can only be an epic.' : 'A sub-task needs a standard work item as its parent, not an epic or another sub-task.');
  }
  return found.item.id;
}

/** Status of a type's workflow to start in. */
export async function initialStatus(db: Database, workflowId: number) {
  return db
    .selectFrom('workflow_statuses as ws')
    .innerJoin('statuses as s', 's.id', 'ws.status_id')
    .select(['s.id', 's.name', 's.is_final'])
    .where('ws.workflow_id', '=', workflowId)
    .where('ws.is_initial', '=', true)
    .executeTakeFirstOrThrow();
}

/** Sets the labels as a sorted, de-duplicated list so that comparing two lists means comparing their text. */
export function cleanLabels(labels: string[]): string[] {
  return [...new Set(labels)].sort((a, b) => a.localeCompare(b));
}

export function join(values: string[]): string | null {
  return values.length ? values.join(', ') : null;
}

/** PO: an assignee is an active person who has a role in the space. A site admin without a role must be added first. */
export async function isAssignableMember(db: Database, spaceId: number, userId: number): Promise<boolean> {
  const row = await db
    .selectFrom('space_members as m')
    .innerJoin('users as u', 'u.id', 'm.user_id')
    .select('m.user_id')
    .where('m.space_id', '=', spaceId)
    .where('m.user_id', '=', userId)
    .where('u.active', '=', true)
    .where('u.deleted_at', 'is', null)
    .executeTakeFirst();
  return row !== undefined;
}
