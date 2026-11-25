import { Inject, Injectable } from '@nestjs/common';
import type { Selectable } from 'kysely';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { ApiError } from '../common/api-error';
import { DATABASE, Database } from '../db/database.module';
import type { WorkItems } from '../db/types';
import { CustomFieldsService } from '../custom-fields/custom-fields.service';
import { SpaceAccess, SpaceContext } from '../spaces/space-access.service';
import { moveItems } from '../workflows/status-moves';
import { checkParent, FieldChange, findItem, hierarchyError, initialStatus, isAssignableMember, ItemRow, join, nextRank, recordHistory, takeNumber } from './item-support';
import { ItemViewService } from './item-view.service';
import { CloneWorkItemDto, ConvertWorkItemDto, DeleteImpactDto, MoveWorkItemDto, WorkItemDto } from './work-items.dto';

type TargetType = { id: number; name: string; level: number; workflow_id: number };

/** Clone, move, convert, archive, restore and delete: the item "…" menu (U-MNU). */
@Injectable()
export class ItemActionsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly access: SpaceAccess,
    private readonly views: ItemViewService,
    private readonly custom: CustomFieldsService,
  ) {}

  private async locate(rawKey: string, user: AuthUser): Promise<{ item: ItemRow; context: SpaceContext }> {
    const found = await findItem(this.db, rawKey);
    if (!found) throw ApiError.notFound();
    return { item: found.item, context: await this.access.forId(found.item.space_id, user) };
  }

  private requireLive(item: ItemRow): void {
    if (item.archived_at !== null) throw ApiError.conflict('ITEM_ARCHIVED', 'This work item is archived. Restore it first.');
  }

  // ---------- Archive, restore, delete (P-43) ----------

  async archive(rawKey: string, user: AuthUser): Promise<WorkItemDto> {
    const { item, context } = await this.locate(rawKey, user);
    this.access.require(context, 'delete_items');
    this.access.requireWritable(context);
    await this.db.transaction().execute(async (trx) => {
      const locked = (await findItem(trx, item.key, true))!.item;
      this.requireLive(locked);
      await trx.updateTable('work_items').set({ archived_at: new Date(), archived_by: user.id }).where('id', '=', item.id).execute();
      await recordHistory(trx, item.id, user.id, [{ field: 'archived', old: 'false', new: 'true' }]);
      await this.audit.record({ actorId: user.id, action: 'work_item.archive', entity: 'work_item', entityId: item.id, detail: { key: item.key } }, trx);
    });
    return this.views.view(item.id, user, context);
  }

  async restore(rawKey: string, user: AuthUser): Promise<WorkItemDto> {
    const { item, context } = await this.locate(rawKey, user);
    this.access.require(context, 'delete_items');
    this.access.requireWritable(context);
    if (item.archived_at === null) throw ApiError.conflict('ITEM_NOT_ARCHIVED', 'This work item is not archived.');
    await this.db.transaction().execute(async (trx) => {
      await trx.updateTable('work_items').set({ archived_at: null, archived_by: null }).where('id', '=', item.id).execute();
      await recordHistory(trx, item.id, user.id, [{ field: 'archived', old: 'true', new: 'false' }]);
      await this.audit.record({ actorId: user.id, action: 'work_item.restore', entity: 'work_item', entityId: item.id, detail: { key: item.key } }, trx);
    });
    return this.views.view(item.id, user, context);
  }

  async deleteImpact(rawKey: string, user: AuthUser): Promise<DeleteImpactDto> {
    const { item, context } = await this.locate(rawKey, user);
    this.access.require(context, 'delete_items');
    return this.impact(this.db, item);
  }

  private async impact(db: Database, item: ItemRow): Promise<DeleteImpactDto> {
    const count = async (level: number) =>
      Number(
        (
          await db
            .selectFrom('work_items as c')
            .innerJoin('work_types as t', 't.id', 'c.type_id')
            .select((eb) => eb.fn.countAll().as('n'))
            .where('c.parent_id', '=', item.id)
            .where('c.deleted_at', 'is', null)
            .where('t.level', '=', level)
            .executeTakeFirstOrThrow()
        ).n,
      );
    return { subtasks: item.level === 0 ? await count(-1) : 0, children: item.level === 1 ? await count(0) : 0 };
  }

  /** The item and its sub-tasks go; an epic's children stay and lose their parent. The key is never reused (WI-02). */
  async remove(rawKey: string, user: AuthUser): Promise<void> {
    const { item, context } = await this.locate(rawKey, user);
    this.access.require(context, 'delete_items');
    this.access.requireWritable(context);
    await this.db.transaction().execute(async (trx) => {
      const locked = await findItem(trx, item.key, true);
      if (!locked) return;
      const now = new Date();
      const subtasks = await trx
        .updateTable('work_items')
        .set({ deleted_at: now })
        .where('parent_id', '=', item.id)
        .where('deleted_at', 'is', null)
        .where('type_id', 'in', (eb) => eb.selectFrom('work_types').select('id').where('level', '=', -1))
        .returning('id')
        .execute();
      if (item.level === 1) {
        const orphans = await trx.updateTable('work_items').set({ parent_id: null }).where('parent_id', '=', item.id).where('deleted_at', 'is', null).returning('id').execute();
        for (const o of orphans) await recordHistory(trx, o.id, user.id, [{ field: 'parent', old: item.key, new: null, oldRefs: [item.id], newRefs: null }]);
      }
      await trx.updateTable('work_items').set({ deleted_at: now }).where('id', '=', item.id).execute();
      await this.audit.record({ actorId: user.id, action: 'work_item.delete', entity: 'work_item', entityId: item.id, detail: { key: item.key, subtasks: subtasks.length } }, trx);
    });
  }

  // ---------- Clone ----------

  async clone(rawKey: string, dto: CloneWorkItemDto, user: AuthUser): Promise<WorkItemDto> {
    const { item, context } = await this.locate(rawKey, user);
    this.access.require(context, 'create_items');
    this.access.requireWritable(context);
    this.requireLive(item);
    if (item.level === -1 && dto.includeSubtasks) {
      throw ApiError.validation([{ field: 'includeSubtasks', message: 'A sub-task has no sub-tasks to include.' }]);
    }

    const id = await this.db.transaction().execute(async (trx) => {
      const source = await trx.selectFrom('work_items').selectAll().where('id', '=', item.id).executeTakeFirstOrThrow();
      const summary = (dto.summary ?? `CLONE - ${source.summary}`).slice(0, 255);
      const copy = await this.copyItem(trx, source, summary, source.parent_id, user.id);
      await trx.insertInto('item_links').values({ source_id: copy, target_id: source.id, type: 'clones', created_by: user.id }).execute();

      if (dto.includeSubtasks) {
        const subtasks = await trx
          .selectFrom('work_items as c')
          .innerJoin('work_types as t', 't.id', 'c.type_id')
          .selectAll('c')
          .where('c.parent_id', '=', source.id)
          .where('c.deleted_at', 'is', null)
          .where('c.archived_at', 'is', null)
          .where('t.level', '=', -1)
          .orderBy('c.rank')
          .execute();
        for (const sub of subtasks) {
          const subCopy = await this.copyItem(trx, sub, sub.summary, copy, user.id);
          await trx.insertInto('item_links').values({ source_id: subCopy, target_id: sub.id, type: 'clones', created_by: user.id }).execute();
        }
      }
      if (dto.includeLinks) {
        const links = await trx.selectFrom('item_links').selectAll().where((eb) => eb.or([eb('source_id', '=', source.id), eb('target_id', '=', source.id)])).where('type', '!=', 'clones').execute();
        const others = links.length
          ? links.map((l) => ({ source_id: l.source_id === source.id ? copy : l.source_id, target_id: l.target_id === source.id ? copy : l.target_id, type: l.type, created_by: user.id }))
          : [];
        if (others.length) await trx.insertInto('item_links').values(others).onConflict((oc) => oc.doNothing()).execute();
      }
      await this.audit.record({ actorId: user.id, action: 'work_item.clone', entity: 'work_item', entityId: copy, detail: { from: source.key } }, trx);
      return copy;
    });
    return this.views.view(id, user, context);
  }

  /** A new item with the original's content. Status restarts at the workflow's initial one; time and resolution do not carry over. */
  private async copyItem(trx: Database, source: Selectable<WorkItems>, summary: string, parentId: number | null, actorId: number): Promise<number> {
    const type = await trx.selectFrom('work_types').select(['id', 'workflow_id']).where('id', '=', source.type_id).where('deleted_at', 'is', null).executeTakeFirst();
    if (!type) throw ApiError.conflict('WORK_TYPE_GONE', 'This work type was removed. Convert the item before cloning it.');
    const initial = await initialStatus(trx, type.workflow_id);
    const taken = await takeNumber(trx, source.space_id);
    const rank = await nextRank(trx, source.space_id);
    const row = await trx
      .insertInto('work_items')
      .values({
        space_id: source.space_id,
        number: taken.number,
        key: taken.key,
        type_id: source.type_id,
        parent_id: parentId,
        summary,
        description: source.description,
        status_id: initial.id,
        priority_id: source.priority_id,
        assignee_id: source.assignee_id !== null && (await isAssignableMember(trx, source.space_id, source.assignee_id)) ? source.assignee_id : null,
        reporter_id: actorId,
        due_date: source.due_date,
        start_date: source.start_date,
        story_points: source.story_points,
        original_estimate_min: source.original_estimate_min,
        rank,
        labels: source.labels,
        flagged: false,
        created_by: actorId,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await trx.insertInto('item_components').columns(['work_item_id', 'component_id']).expression((eb) => eb.selectFrom('item_components').select([eb.val(row.id).as('work_item_id'), 'component_id']).where('work_item_id', '=', source.id)).execute();
    await trx.insertInto('item_versions').columns(['work_item_id', 'version_id', 'kind']).expression((eb) => eb.selectFrom('item_versions').select([eb.val(row.id).as('work_item_id'), 'version_id', 'kind']).where('work_item_id', '=', source.id)).execute();
    await this.custom.copyValues(trx, source.id, row.id);
    await trx.insertInto('watchers').values({ work_item_id: row.id, user_id: actorId }).onConflict((oc) => oc.doNothing()).execute();
    if (initial.is_final) await moveItems(trx, [row.id], initial, null);
    await recordHistory(trx, row.id, actorId, [{ field: 'created', old: null, new: taken.key }]);
    return row.id;
  }

  private loadFull(db: Database, id: number) {
    return db.selectFrom('work_items').selectAll().where('id', '=', id).executeTakeFirstOrThrow();
  }

  // ---------- Move ----------

  async move(rawKey: string, dto: MoveWorkItemDto, user: AuthUser): Promise<WorkItemDto> {
    const { item, context } = await this.locate(rawKey, user);
    this.access.require(context, 'delete_items');
    this.access.requireWritable(context);
    const target = await this.access.forKey(dto.spaceKey.toUpperCase(), user);
    this.access.require(target, 'create_items');
    this.access.requireWritable(target);
    this.requireLive(item);
    if (item.level === -1) throw ApiError.conflict('MOVE_PARENT_INSTEAD', 'Move the parent work item; its sub-tasks move with it.');

    await this.db.transaction().execute(async (trx) => {
      const locked = (await findItem(trx, item.key, true))!.item;
      this.requireLive(locked);
      const type = await this.targetType(trx, target.space.id, dto.workTypeId, item.level, 'workTypeId');
      const same = target.space.id === item.space_id;
      if (same && type.id === item.type_id) throw ApiError.validation([{ field: 'workTypeId', message: 'Choose a different space or work type.' }]);

      const changes: FieldChange[] = [];
      const row = await this.loadFull(trx, item.id);
      const oldType = await trx.selectFrom('work_types').select('name').where('id', '=', item.type_id).executeTakeFirstOrThrow();
      const status = await this.statusFor(trx, item.status_id, type, dto.statusId);
      const set: Record<string, unknown> = { type_id: type.id };
      if (type.id !== item.type_id) changes.push({ field: 'work_type', old: oldType.name, new: type.name });

      if (!same) {
        const taken = await takeNumber(trx, target.space.id);
        Object.assign(set, { space_id: target.space.id, number: taken.number, key: taken.key, rank: await nextRank(trx, target.space.id) });
        await trx.insertInto('old_keys').values({ key: item.key, work_item_id: item.id }).onConflict((oc) => oc.doNothing()).execute();
        changes.push({ field: 'key', old: item.key, new: taken.key });
        // Priorities, components and versions belong to a space. Priorities map by name; the rest cannot follow.
        const mapped = await this.mapPriority(trx, row.priority_id, target.space.id);
        set.priority_id = mapped.id;
        if (row.priority_id !== mapped.id) changes.push({ field: 'priority', old: mapped.oldName, new: mapped.name });
        changes.push(...(await this.dropSpaceRefs(trx, item.id)));
        if (row.assignee_id !== null && !(await isAssignableMember(trx, target.space.id, row.assignee_id))) {
          set.assignee_id = null;
          changes.push({ field: 'assignee', old: String(row.assignee_id), new: null });
        }
        if (row.parent_id !== null) {
          const parent = await trx.selectFrom('work_items').select('key').where('id', '=', row.parent_id).executeTakeFirst();
          set.parent_id = null;
          changes.push({ field: 'parent', old: parent?.key ?? null, new: null, oldRefs: [row.parent_id], newRefs: null });
        }
        if (item.level === 1) {
          const orphans = await trx.updateTable('work_items').set({ parent_id: null }).where('parent_id', '=', item.id).where('deleted_at', 'is', null).returning('id').execute();
          for (const o of orphans) await recordHistory(trx, o.id, user.id, [{ field: 'parent', old: item.key, new: null, oldRefs: [item.id], newRefs: null }]);
        }
      }
      await trx.updateTable('work_items').set(set).where('id', '=', item.id).execute();
      // Values of custom fields that do not apply to the new space or type are dropped, and history says so (WI-03).
      changes.push(...(await this.custom.pruneUncovered(trx, item.id, target.space.id, type.id)));
      await recordHistory(trx, item.id, user.id, changes);
      if (status.id !== item.status_id) await moveItems(trx, [item.id], status, user.id);

      // Sub-tasks go along, each with a key of its own.
      if (!same && item.level === 0) await this.moveSubtasks(trx, item, target.space.id, user.id);
      await this.audit.record({ actorId: user.id, action: 'work_item.move', entity: 'work_item', entityId: item.id, detail: { from: item.key, space: target.space.key, workTypeId: type.id } }, trx);
    });
    return this.views.view(item.id, user, target);
  }

  private async moveSubtasks(trx: Database, parent: ItemRow, targetSpaceId: number, actorId: number): Promise<void> {
    const subtasks = await trx
      .selectFrom('work_items as c')
      .innerJoin('work_types as t', 't.id', 'c.type_id')
      .select(['c.id', 'c.key', 'c.status_id', 'c.priority_id', 't.name as type_name'])
      .where('c.parent_id', '=', parent.id)
      .where('c.deleted_at', 'is', null)
      .where('t.level', '=', -1)
      .orderBy('c.rank')
      .execute();
    if (subtasks.length === 0) return;
    const types = await trx.selectFrom('work_types').select(['id', 'name', 'level', 'workflow_id']).where('space_id', '=', targetSpaceId).where('level', '=', -1).where('deleted_at', 'is', null).orderBy('id').execute();
    if (types.length === 0) throw ApiError.conflict('NO_SUBTASK_TYPE', 'The target space has no Sub-task work type.');
    for (const sub of subtasks) {
      const type = types.find((t) => t.name.toLowerCase() === sub.type_name.toLowerCase()) ?? types[0];
      const taken = await takeNumber(trx, targetSpaceId);
      const priority = await this.mapPriority(trx, sub.priority_id, targetSpaceId);
      await trx.insertInto('old_keys').values({ key: sub.key, work_item_id: sub.id }).onConflict((oc) => oc.doNothing()).execute();
      await trx.updateTable('work_items').set({ space_id: targetSpaceId, number: taken.number, key: taken.key, type_id: type.id, priority_id: priority.id, rank: await nextRank(trx, targetSpaceId) }).where('id', '=', sub.id).execute();
      const changes: FieldChange[] = [{ field: 'key', old: sub.key, new: taken.key }];
      if (type.name !== sub.type_name) changes.push({ field: 'work_type', old: sub.type_name, new: type.name });
      changes.push(...(await this.dropSpaceRefs(trx, sub.id)));
      await recordHistory(trx, sub.id, actorId, changes);
      const status = await this.statusFor(trx, sub.status_id, type, undefined, true);
      if (status.id !== sub.status_id) await moveItems(trx, [sub.id], status, actorId);
    }
  }

  private async mapPriority(db: Database, priorityId: number | null, spaceId: number): Promise<{ id: number | null; name: string | null; oldName: string | null }> {
    const old = priorityId ? await db.selectFrom('priorities').select('name').where('id', '=', priorityId).executeTakeFirst() : undefined;
    const oldName = old?.name ?? null;
    if (!oldName) return { id: null, name: null, oldName };
    const same = await db.selectFrom('priorities').select(['id', 'name']).where('space_id', '=', spaceId).where('deleted_at', 'is', null).where((eb) => eb(eb.fn('lower', ['name']), '=', oldName.toLowerCase())).executeTakeFirst();
    if (same) return { id: same.id, name: same.name, oldName };
    const space = await db.selectFrom('spaces as s').leftJoin('priorities as p', 'p.id', 's.default_priority_id').select(['p.id', 'p.name']).where('s.id', '=', spaceId).executeTakeFirst();
    return { id: space?.id ?? null, name: space?.name ?? null, oldName };
  }

  private async dropSpaceRefs(db: Database, itemId: number): Promise<FieldChange[]> {
    const changes: FieldChange[] = [];
    const components = await db.deleteFrom('item_components').where('work_item_id', '=', itemId).returning('component_id').execute();
    if (components.length) {
      const names = await db.selectFrom('components').select('name').where('id', 'in', components.map((c) => c.component_id)).orderBy('name').execute();
      changes.push({ field: 'components', old: join(names.map((n) => n.name)), new: null });
    }
    for (const [kind, field] of [['fix', 'fix_versions'], ['affects', 'affects_versions']] as const) {
      const removed = await db.deleteFrom('item_versions').where('work_item_id', '=', itemId).where('kind', '=', kind).returning('version_id').execute();
      if (removed.length) {
        const names = await db.selectFrom('versions').select('name').where('id', 'in', removed.map((v) => v.version_id)).orderBy('name').execute();
        changes.push({ field, old: join(names.map((n) => n.name)), new: null });
      }
    }
    return changes;
  }

  // ---------- Convert ----------

  async convert(rawKey: string, dto: ConvertWorkItemDto, user: AuthUser): Promise<WorkItemDto> {
    const { item, context } = await this.locate(rawKey, user);
    this.access.require(context, 'edit_items');
    this.access.requireWritable(context);
    this.requireLive(item);
    if (item.level === 1) throw hierarchyError('workTypeId', 'Epics cannot be converted.');

    await this.db.transaction().execute(async (trx) => {
      const locked = (await findItem(trx, item.key, true))!.item;
      this.requireLive(locked);
      const toSubtask = item.level === 0;
      const type = await this.targetType(trx, item.space_id, dto.workTypeId, toSubtask ? -1 : 0, 'workTypeId');
      const changes: FieldChange[] = [];
      const row = await this.loadFull(trx, item.id);
      const oldType = await trx.selectFrom('work_types').select('name').where('id', '=', item.type_id).executeTakeFirstOrThrow();

      let parentId: number | null = null;
      if (toSubtask) {
        const children = await this.impact(trx, item);
        if (children.subtasks > 0) throw ApiError.conflict('HAS_SUBTASKS', 'This work item has sub-tasks. Move or delete them first.');
        parentId = await checkParent(trx, item.space_id, -1, dto.parentKey, item.id);
      }
      const status = await this.statusFor(trx, item.status_id, type, dto.statusId);
      changes.push({ field: 'work_type', old: oldType.name, new: type.name });
      if (row.parent_id !== parentId) {
        const keys = new Map((await trx.selectFrom('work_items').select(['id', 'key']).where('id', 'in', [row.parent_id, parentId].filter((i): i is number => i !== null)).execute()).map((k) => [k.id, k.key]));
        changes.push({ field: 'parent', old: row.parent_id ? (keys.get(row.parent_id) ?? null) : null, new: parentId ? (keys.get(parentId) ?? null) : null, oldRefs: row.parent_id ? [row.parent_id] : null, newRefs: parentId ? [parentId] : null });
      }
      await trx.updateTable('work_items').set({ type_id: type.id, parent_id: parentId }).where('id', '=', item.id).execute();
      changes.push(...(await this.custom.pruneUncovered(trx, item.id, item.space_id, type.id)));
      await recordHistory(trx, item.id, user.id, changes);
      if (status.id !== item.status_id) await moveItems(trx, [item.id], status, user.id);
      await this.audit.record({ actorId: user.id, action: 'work_item.convert', entity: 'work_item', entityId: item.id, detail: { key: item.key, to: type.name } }, trx);
    });
    return this.views.view(item.id, user, context);
  }

  // ---------- Shared by move and convert ----------

  private async targetType(db: Database, spaceId: number, typeId: number, level: number, field: string): Promise<TargetType> {
    const type = await db.selectFrom('work_types').select(['id', 'name', 'level', 'workflow_id']).where('id', '=', typeId).where('space_id', '=', spaceId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!type) throw ApiError.validation([{ field, message: 'Choose a work type of that space.' }]);
    if (type.level !== level) {
      throw hierarchyError(field, level === 1 ? 'Choose an epic type.' : level === 0 ? 'Choose a standard work type.' : 'Choose a sub-task type.');
    }
    return type;
  }

  /**
   * The status the item holds under the new type's workflow: unchanged if that workflow has it, else the one the caller
   * names (409 STATUS_REQUIRED without it). `fallbackToInitial` is for sub-tasks moved along with a parent.
   */
  private async statusFor(db: Database, currentId: number, type: TargetType, chosen: number | undefined, fallbackToInitial = false) {
    const inWorkflow = async (id: number) =>
      db
        .selectFrom('workflow_statuses as ws')
        .innerJoin('statuses as s', 's.id', 'ws.status_id')
        .select(['s.id', 's.name', 's.is_final'])
        .where('ws.workflow_id', '=', type.workflow_id)
        .where('ws.status_id', '=', id)
        .executeTakeFirst();
    const current = await inWorkflow(currentId);
    if (current) return current;
    if (chosen !== undefined) {
      const picked = await inWorkflow(chosen);
      if (!picked) throw ApiError.validation([{ field: 'statusId', message: 'Choose a status of the new work type\'s workflow.' }]);
      return picked;
    }
    if (fallbackToInitial) return initialStatus(db, type.workflow_id);
    throw ApiError.conflict('STATUS_REQUIRED', 'The new work type\'s workflow does not have this item\'s status. Choose a status for it.');
  }
}
