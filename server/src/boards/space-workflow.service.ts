import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/audit.service';
import { ApiError } from '../common/api-error';
import type { Database } from '../db/database.module';

export type NewStatusCategory = 'todo' | 'in_progress' | 'done';

/**
 * Board columns create statuses (PO). A status must be in the workflows of the space's work types to be usable, and shared
 * workflows are off limits to board administrators (P-41, P-42). So the first time a space needs a status added, each
 * workflow its work types use is copied into a workflow owned by the space and the work types switch to the copy. The copy has
 * the same statuses and transitions, so nothing changes for items or people; only then is the new status added, with a move
 * from any status into it (and, if a workflow is not any-to-any, moves out of it). Later additions edit the space's own copy.
 */
@Injectable()
export class SpaceWorkflowService {
  constructor(private readonly audit: AuditService) {}

  /**
   * The status a new column gets: an existing one of that name (case-insensitive) unless another column of the layout already
   * holds it (409), otherwise a new one (final flag off). Then makes sure every workflow of the space has it.
   */
  async statusForColumn(
    trx: Database,
    space: { id: number; key: string },
    name: string,
    category: NewStatusCategory,
    usedElsewhere: Set<number>,
    field: string,
    actorId: number,
  ): Promise<number> {
    const existing = await trx.selectFrom('statuses').select('id').where('deleted_at', 'is', null).where(sql<boolean>`lower(name) = lower(${name})`).executeTakeFirst();
    let statusId: number;
    if (existing) {
      if (usedElsewhere.has(existing.id)) {
        throw new ApiError(409, 'STATUS_NAME_TAKEN', 'A status with this name is already used on this board.', [{ field, message: 'A status with this name is already used on this board.' }]);
      }
      statusId = existing.id;
    } else {
      const row = await trx
        .insertInto('statuses')
        .values({ name, category, is_final: false, created_by: actorId })
        .returning(['id', 'name', 'category', 'is_final'])
        .executeTakeFirstOrThrow()
        .catch((e: { code?: string }) => {
          // Someone created the same name a moment ago: treat it like any name already in use.
          if (e.code === '23505') throw new ApiError(409, 'STATUS_NAME_TAKEN', 'A status with this name already exists. Try again.', [{ field, message: 'A status with this name already exists. Try again.' }]);
          throw e;
        });
      await this.audit.record({ actorId, action: 'status.create', entity: 'status', entityId: row.id, detail: { ...row, via: 'board column', space: space.key } }, trx);
      statusId = row.id;
    }
    await this.ensureInSpaceWorkflows(trx, space, statusId, name, actorId);
    return statusId;
  }

  private async ensureInSpaceWorkflows(trx: Database, space: { id: number; key: string }, statusId: number, statusName: string, actorId: number): Promise<void> {
    const used = await trx.selectFrom('work_types').select('workflow_id').distinct().where('space_id', '=', space.id).where('deleted_at', 'is', null).execute();
    for (const { workflow_id: sourceId } of used) {
      const has = await trx.selectFrom('workflow_statuses').select('status_id').where('workflow_id', '=', sourceId).where('status_id', '=', statusId).executeTakeFirst();
      if (has) continue;
      const source = await trx.selectFrom('workflows').select(['id', 'name', 'owner_space_id', 'description']).where('id', '=', sourceId).forUpdate().executeTakeFirstOrThrow();
      let targetId = sourceId;
      if (source.owner_space_id !== space.id) targetId = await this.copyForSpace(trx, space, source, actorId);
      await this.addStatus(trx, targetId, statusId, statusName, actorId);
    }
  }

  private async copyForSpace(trx: Database, space: { id: number; key: string }, source: { id: number; name: string; description: string | null }, actorId: number): Promise<number> {
    // The name is unique across workflows, ignoring case; number it if the first choice is taken.
    let name = `${space.key} workflow`;
    for (let n = 2; await trx.selectFrom('workflows').select('id').where('deleted_at', 'is', null).where(sql<boolean>`lower(name) = lower(${name})`).executeTakeFirst(); n++) name = `${space.key} workflow ${n}`;
    const row = await trx
      .insertInto('workflows')
      .values({ name, description: `Copy of ${source.name}, made for ${space.key} when a board column added a status.`, created_by: actorId, version: 1, owner_space_id: space.id, is_template: false })
      .returning('id')
      .executeTakeFirstOrThrow();
    await sql`
      INSERT INTO workflow_statuses (workflow_id, status_id, position, is_initial, layout_x, layout_y)
      SELECT ${row.id}::int, status_id, position, is_initial, layout_x, layout_y FROM workflow_statuses WHERE workflow_id = ${source.id}::int`.execute(trx);
    await sql`
      INSERT INTO workflow_transitions (workflow_id, from_status_id, to_status_id, name, conditions, validators, post_functions, created_by)
      SELECT ${row.id}::int, from_status_id, to_status_id, name, conditions, validators, post_functions, ${actorId}::int
      FROM workflow_transitions WHERE workflow_id = ${source.id}::int ORDER BY id`.execute(trx);
    // Only this space's types move; statuses are identical, so no item or migration is touched.
    const moved = await trx.updateTable('work_types').set({ workflow_id: row.id }).where('space_id', '=', space.id).where('workflow_id', '=', source.id).where('deleted_at', 'is', null).returning('id').execute();
    await this.audit.record({ actorId, action: 'workflow.copy', entity: 'workflow', entityId: row.id, detail: { from: source.id, name, space: space.key, reason: 'board column', workTypes: moved.map((m) => m.id) } }, trx);
    return row.id;
  }

  private async addStatus(trx: Database, workflowId: number, statusId: number, statusName: string, actorId: number): Promise<void> {
    const last = await trx.selectFrom('workflow_statuses').select(sql<number>`coalesce(max(position), -1)`.as('p')).where('workflow_id', '=', workflowId).executeTakeFirstOrThrow();
    const position = last.p + 1;
    await trx.insertInto('workflow_statuses').values({ workflow_id: workflowId, status_id: statusId, position, is_initial: false, layout_x: 80 + 240 * position, layout_y: 80 }).execute();
    // A move from any status into the new one, named like it, as the default workflow has for every status (WF-05).
    await trx.insertInto('workflow_transitions').values({ workflow_id: workflowId, from_status_id: null, to_status_id: statusId, name: statusName, created_by: actorId }).execute();
    // In a workflow that is not any-to-any, give the new status a way out to each status nothing else reaches.
    await sql`
      INSERT INTO workflow_transitions (workflow_id, from_status_id, to_status_id, name, created_by)
      SELECT ${workflowId}::int, ${statusId}::int, s.id, s.name, ${actorId}::int
      FROM workflow_statuses ws JOIN statuses s ON s.id = ws.status_id
      WHERE ws.workflow_id = ${workflowId}::int AND ws.status_id <> ${statusId}::int
        AND NOT EXISTS (SELECT 1 FROM workflow_transitions t WHERE t.workflow_id = ${workflowId}::int AND t.to_status_id = ws.status_id AND t.from_status_id IS NULL)`.execute(trx);
    await trx.updateTable('workflows').set({ version: sql<number>`version + 1` }).where('id', '=', workflowId).execute();
    await this.audit.record({ actorId, action: 'workflow.status_add', entity: 'workflow', entityId: workflowId, detail: { statusId, reason: 'board column' } }, trx);
  }
}
