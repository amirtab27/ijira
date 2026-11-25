import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { ApiError, FieldError } from '../common/api-error';
import { sanitizeRichText } from '../common/sanitize';
import { parseDuration } from '../common/duration';
import type { PageQueryDto } from '../common/pagination';
import { DATABASE, Database } from '../db/database.module';
import { CustomFieldsService } from '../custom-fields/custom-fields.service';
import { SettingsService } from '../settings/settings.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SpaceAccess } from '../spaces/space-access.service';
import { StandardField } from '../spaces/permissions';
import { moveItems } from '../workflows/status-moves';
import {
  checkParent,
  cleanLabels,
  FieldChange,
  findItem,
  initialStatus,
  isAssignableMember,
  join,
  nextRank,
  recordHistory,
  takeNumber,
} from './item-support';
import { CommentsService, plainText } from './comments.service';
import { ItemViewService } from './item-view.service';
import { ChildListDto, CreateWorkItemDto, HistoryListDto, HistoryQueryDto, ItemFieldsDto, UpdateWorkItemDto, WorkItemDto } from './work-items.dto';

type Refs = { componentIds: number[]; fixVersionIds: number[]; affectsVersionIds: number[] };

/** Standard fields a work type can require (U-SET Fields page) and whether a value is present. */
type Presence = Partial<Record<StandardField, boolean>>;

@Injectable()
export class WorkItemsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly access: SpaceAccess,
    private readonly views: ItemViewService,
    private readonly notifications: NotificationsService,
    private readonly comments: CommentsService,
    private readonly settings: SettingsService,
    private readonly custom: CustomFieldsService,
  ) {}

  // ---------- Reading ----------

  async get(rawKey: string, user: AuthUser): Promise<WorkItemDto> {
    const found = await findItem(this.db, rawKey);
    if (!found) throw ApiError.notFound();
    const context = await this.access.forId(found.item.space_id, user);
    await this.recordView(found.item.id, user.id);
    return this.views.view(found.item.id, user, context, found.movedFrom);
  }

  /** Recents (NV-03, SE-01): one row per person and item, trimmed to the latest 50. */
  private async recordView(itemId: number, userId: number): Promise<void> {
    await this.db
      .insertInto('recent_items')
      .values({ user_id: userId, work_item_id: itemId })
      .onConflict((oc) => oc.columns(['user_id', 'work_item_id']).doUpdateSet({ viewed_at: sql`now()` }))
      .execute();
    await this.db
      .deleteFrom('recent_items')
      .where('user_id', '=', userId)
      .where('work_item_id', 'not in', (eb) => eb.selectFrom('recent_items').select('work_item_id').where('user_id', '=', userId).orderBy('viewed_at', 'desc').limit(50))
      .execute();
  }

  async children(rawKey: string, query: PageQueryDto, user: AuthUser): Promise<ChildListDto> {
    const found = await findItem(this.db, rawKey);
    if (!found) throw ApiError.notFound();
    await this.access.forId(found.item.space_id, user);
    return this.views.children(found.item.id, query);
  }

  async history(rawKey: string, query: HistoryQueryDto, user: AuthUser): Promise<HistoryListDto> {
    const found = await findItem(this.db, rawKey);
    if (!found) throw ApiError.notFound();
    await this.access.forId(found.item.space_id, user);
    return this.views.history(found.item.id, query);
  }

  // ---------- Creating ----------

  async create(spaceKey: string, dto: CreateWorkItemDto, user: AuthUser): Promise<WorkItemDto> {
    const context = await this.access.forKey(spaceKey, user);
    this.access.require(context, 'create_items');
    this.access.requireWritable(context);
    if (dto.assigneeId != null) this.access.require(context, 'assign_items');
    const spaceId = context.space.id;

    const id = await this.db.transaction().execute(async (trx) => {
      const type = await trx
        .selectFrom('work_types')
        .select(['id', 'level', 'workflow_id'])
        .where('id', '=', dto.workTypeId)
        .where('space_id', '=', spaceId)
        .where('deleted_at', 'is', null)
        .executeTakeFirst();
      if (!type) throw ApiError.validation([{ field: 'workTypeId', message: 'Choose a work type of this space.' }]);

      const parentId = await checkParent(trx, spaceId, type.level, dto.parentKey, null);
      const space = await trx.selectFrom('spaces').select(['lead_id', 'default_assignee', 'default_priority_id']).where('id', '=', spaceId).executeTakeFirstOrThrow();
      const refs = this.refs(dto);
      await this.checkRefs(trx, spaceId, dto, refs);

      // Defaults: the creator reports; the priority is the space's; the assignee follows the component, then the space (SP-02).
      const assigneeId = dto.assigneeId !== undefined ? dto.assigneeId : await this.defaultAssignee(trx, spaceId, refs.componentIds, space);
      const reporterId = dto.reporterId !== undefined ? dto.reporterId : user.id;
      const priorityId = dto.priorityId !== undefined ? dto.priorityId : space.default_priority_id;
      const labels = cleanLabels(dto.labels ?? []);
      const description = dto.description?.trim() ? sanitizeRichText(dto.description) : null;
      const descriptionMentions = await this.comments.mentionable(trx, spaceId, dto.descriptionMentionedUserIds ?? []);
      const time = await this.settings.getTimeSettings(trx);
      const estimate = dto.originalEstimate == null ? null : parseDuration(dto.originalEstimate, time);
      // Nothing is logged yet, so remaining starts as the original unless the caller says otherwise (TT-03).
      const remaining = dto.remainingEstimate === undefined ? estimate : dto.remainingEstimate === null ? null : parseDuration(dto.remainingEstimate, time);
      if (type.level === 1 && (estimate !== null || remaining !== null)) {
        throw ApiError.validation([{ field: 'originalEstimate', message: 'Epics have no time estimate.' }]);
      }

      await this.checkRequired(trx, type.id, {
        description: !!description && !!plainText(description) || /<img\b/i.test(description ?? ''),
        priority: priorityId !== null,
        assignee: assigneeId !== null,
        reporter: reporterId !== null,
        parent: parentId !== null,
        labels: labels.length > 0,
        components: refs.componentIds.length > 0,
        fix_versions: refs.fixVersionIds.length > 0,
        affects_versions: refs.affectsVersionIds.length > 0,
        due_date: !!dto.dueDate,
        start_date: !!dto.startDate,
        story_points: dto.storyPoints != null,
        original_estimate: estimate !== null,
      });
      if (dto.startDate && dto.dueDate && dto.startDate > dto.dueDate) {
        throw ApiError.validation([{ field: 'dueDate', message: 'The due date must not be before the start date.' }]);
      }

      const customWrites = await this.custom.prepare(trx, { spaceId, typeId: type.id, input: dto.customFields, itemId: null });
      const initial = await initialStatus(trx, type.workflow_id);
      const taken = await takeNumber(trx, spaceId);
      const rank = await nextRank(trx, spaceId);
      const row = await trx
        .insertInto('work_items')
        .values({
          space_id: spaceId,
          number: taken.number,
          key: taken.key,
          type_id: type.id,
          parent_id: parentId,
          summary: dto.summary,
          description,
          status_id: initial.id,
          priority_id: priorityId,
          assignee_id: assigneeId,
          reporter_id: reporterId,
          due_date: dto.dueDate ?? null,
          start_date: dto.startDate ?? null,
          story_points: dto.storyPoints ?? null,
          original_estimate_min: estimate,
          remaining_estimate_min: remaining,
          rank,
          labels,
          created_by: user.id,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      await this.writeRefs(trx, row.id, refs);
      await this.custom.write(trx, row.id, customWrites);
      // P-36: the creator watches. The assignee does not, automatically.
      await trx.insertInto('watchers').values({ work_item_id: row.id, user_id: user.id }).onConflict((oc) => oc.doNothing()).execute();
      if (initial.is_final) await moveItems(trx, [row.id], initial, null);
      await recordHistory(trx, row.id, user.id, [{ field: 'created', old: null, new: taken.key }]);
      if (descriptionMentions.length) {
        await trx.insertInto('description_mentions').values(descriptionMentions.map((user_id) => ({ work_item_id: row.id, user_id }))).execute();
        await this.notifications.itemEvent(trx, { workItemId: row.id, actorId: user.id, direct: { userIds: descriptionMentions, event: 'mentioned' }, detail: { excerpt: plainText(description ?? '') } });
      }
      if (assigneeId !== null) await this.notifications.itemEvent(trx, { workItemId: row.id, actorId: user.id, direct: { userIds: [assigneeId], event: 'assigned' } });
      await this.audit.record({ actorId: user.id, action: 'work_item.create', entity: 'work_item', entityId: row.id, detail: { key: taken.key } }, trx);
      return row.id;
    });
    return this.views.view(id, user, context);
  }

  // ---------- Editing ----------

  async update(rawKey: string, dto: UpdateWorkItemDto, user: AuthUser): Promise<WorkItemDto> {
    const located = await findItem(this.db, rawKey);
    if (!located) throw ApiError.notFound();
    const context = await this.access.forId(located.item.space_id, user);
    this.access.require(context, 'edit_items');
    this.access.requireWritable(context);
    if (dto.assigneeId !== undefined) this.access.require(context, 'assign_items');
    const spaceId = context.space.id;

    await this.db.transaction().execute(async (trx) => {
      const found = await findItem(trx, located.item.key, true);
      if (!found) throw ApiError.notFound();
      const item = found.item;
      if (item.archived_at !== null) throw ApiError.conflict('ITEM_ARCHIVED', 'This work item is archived. Restore it to edit it.');
      const row = await trx.selectFrom('work_items').selectAll().where('id', '=', item.id).executeTakeFirstOrThrow();

      const refs = this.refs(dto);
      await this.checkRefs(trx, spaceId, dto, refs);
      const changes: FieldChange[] = [];
      const set: Record<string, unknown> = {};
      const clears: StandardField[] = [];

      const scalar = (field: string, column: string, before: unknown, after: unknown, show: (v: unknown) => string | null = (v) => (v === null || v === undefined ? null : String(v))) => {
        if (after === undefined || before === after) return;
        set[column] = after;
        changes.push({ field, old: show(before), new: show(after) });
      };

      scalar('summary', 'summary', row.summary, dto.summary);
      const nextDescription = dto.description === undefined ? row.description : dto.description?.trim() ? sanitizeRichText(dto.description) : null;
      if (dto.descriptionMentionedUserIds !== undefined) {
        const mentions = await this.comments.mentionable(trx, spaceId, dto.descriptionMentionedUserIds);
        const before = (await trx.selectFrom('description_mentions').select('user_id').where('work_item_id', '=', item.id).execute()).map((m) => m.user_id);
        await trx.deleteFrom('description_mentions').where('work_item_id', '=', item.id).execute();
        if (mentions.length) await trx.insertInto('description_mentions').values(mentions.map((user_id) => ({ work_item_id: item.id, user_id }))).execute();
        const fresh = mentions.filter((m) => !before.includes(m));
        if (fresh.length) await this.notifications.itemEvent(trx, { workItemId: item.id, actorId: user.id, direct: { userIds: fresh, event: 'mentioned' }, detail: { excerpt: plainText(nextDescription ?? '') } });
      }
      if (dto.description !== undefined && nextDescription !== row.description) {
        set.description = nextDescription;
        changes.push({ field: 'description', old: null, new: null });
        if (nextDescription === null) clears.push('description');
      }
      if (dto.assigneeId !== undefined && dto.assigneeId !== row.assignee_id) {
        scalar('assignee', 'assignee_id', row.assignee_id, dto.assigneeId);
        if (dto.assigneeId === null) clears.push('assignee');
      }
      if (dto.reporterId !== undefined && dto.reporterId !== row.reporter_id) {
        scalar('reporter', 'reporter_id', row.reporter_id, dto.reporterId);
        if (dto.reporterId === null) clears.push('reporter');
      }
      if (dto.priorityId !== undefined && dto.priorityId !== row.priority_id) {
        const names = await this.priorityNames(trx, [row.priority_id, dto.priorityId]);
        scalar('priority', 'priority_id', row.priority_id, dto.priorityId, (v) => (v === null ? null : (names.get(v as number) ?? null)));
        if (dto.priorityId === null) clears.push('priority');
      }
      if (dto.dueDate !== undefined) {
        scalar('due_date', 'due_date', row.due_date, dto.dueDate);
        if (dto.dueDate === null && row.due_date !== null) clears.push('due_date');
      }
      if (dto.startDate !== undefined) {
        scalar('start_date', 'start_date', row.start_date, dto.startDate);
        if (dto.startDate === null && row.start_date !== null) clears.push('start_date');
      }
      const startDate = dto.startDate !== undefined ? dto.startDate : row.start_date;
      const dueDate = dto.dueDate !== undefined ? dto.dueDate : row.due_date;
      if (startDate && dueDate && startDate > dueDate && (dto.startDate !== undefined || dto.dueDate !== undefined)) {
        throw ApiError.validation([{ field: 'dueDate', message: 'The due date must not be before the start date.' }]);
      }
      if (dto.storyPoints !== undefined) {
        const before = row.story_points === null ? null : Number(row.story_points);
        scalar('story_points', 'story_points', before, dto.storyPoints);
        if (dto.storyPoints === null && before !== null) clears.push('story_points');
      }
      if (dto.originalEstimate !== undefined || dto.remainingEstimate !== undefined) {
        if (item.level === 1 && (dto.originalEstimate != null || dto.remainingEstimate != null)) {
          throw ApiError.validation([{ field: dto.originalEstimate != null ? 'originalEstimate' : 'remainingEstimate', message: 'Epics have no time estimate.' }]);
        }
        const time = await this.settings.getTimeSettings(trx);
        const minutes = (v: string | null | undefined) => (v === undefined ? undefined : v === null ? null : parseDuration(v, time));
        const original = minutes(dto.originalEstimate);
        const asDuration = (v: unknown) => (v === null || v === undefined ? null : String(v));
        if (original !== undefined) {
          scalar('original_estimate', 'original_estimate_min', row.original_estimate_min, original, asDuration);
          if (original === null && row.original_estimate_min !== null) clears.push('original_estimate');
        }
        // TT-03: with nothing logged, a new original also becomes the remaining; once work is logged remaining is left alone.
        const remainingGiven = minutes(dto.remainingEstimate);
        const remaining = remainingGiven !== undefined ? remainingGiven : original !== undefined && row.time_spent_min === 0 ? original : undefined;
        if (remaining !== undefined) scalar('remaining_estimate', 'remaining_estimate_min', row.remaining_estimate_min, remaining, asDuration);
      }
      if (dto.flagged !== undefined && dto.flagged !== row.flagged) {
        set.flagged = dto.flagged;
        changes.push({ field: 'flagged', old: String(row.flagged), new: String(dto.flagged) });
      }
      if (dto.labels !== undefined) {
        const next = cleanLabels(dto.labels);
        if (join(next) !== join(row.labels)) {
          set.labels = next;
          changes.push({ field: 'labels', old: join(row.labels), new: join(next) });
          if (next.length === 0) clears.push('labels');
        }
      }
      if (dto.parentKey !== undefined) {
        const parentId = await checkParent(trx, spaceId, item.level, dto.parentKey, item.id);
        if (parentId !== row.parent_id) {
          const keys = await this.keysOf(trx, [row.parent_id, parentId]);
          set.parent_id = parentId;
          changes.push({ field: 'parent', old: row.parent_id ? (keys.get(row.parent_id) ?? null) : null, new: parentId ? (keys.get(parentId) ?? null) : null, oldRefs: row.parent_id ? [row.parent_id] : null, newRefs: parentId ? [parentId] : null });
          if (parentId === null) clears.push('parent');
        }
      }
      changes.push(...(await this.updateRefs(trx, item.id, dto, refs, clears)));
      if (dto.customFields) {
        const writes = await this.custom.prepare(trx, { spaceId, typeId: item.type_id, input: dto.customFields, itemId: item.id });
        changes.push(...(await this.custom.write(trx, item.id, writes)));
      }

      await this.checkRequiredCleared(trx, item.type_id, clears);
      if (Object.keys(set).length) await trx.updateTable('work_items').set(set).where('id', '=', item.id).execute();
      await recordHistory(trx, item.id, user.id, changes);
      await this.notifyChanges(trx, item.id, user.id, changes, dto.assigneeId ?? null);
      if (changes.length) {
        await this.audit.record({ actorId: user.id, action: 'work_item.update', entity: 'work_item', entityId: item.id, detail: { key: item.key, fields: changes.map((c) => c.field) } }, trx);
      }
    });
    const current = await findItem(this.db, located.item.key);
    return this.views.view(current!.item.id, user, context);
  }

  /** NT-01: assignment reaches the new assignee directly; watchers hear of the assignee change and of other edits. */
  private async notifyChanges(trx: Database, itemId: number, actorId: number, changes: FieldChange[], assigneeId: number | null): Promise<void> {
    if (changes.some((c) => c.field === 'assignee')) {
      await this.notifications.itemEvent(trx, {
        workItemId: itemId,
        actorId,
        direct: assigneeId === null ? undefined : { userIds: [assigneeId], event: 'assigned' },
        watching: { event: assigneeId === null ? 'unassigned' : 'assignee_changed' },
        detail: { assigneeId },
      });
    }
    const fields = changes.filter((c) => c.field !== 'assignee').map((c) => c.field);
    if (fields.length) await this.notifications.itemEvent(trx, { workItemId: itemId, actorId, watching: { event: 'updated' }, detail: { fields } });
  }

  // ---------- Shared pieces, also used by clone, move and convert ----------

  private refs(dto: ItemFieldsDto): Refs {
    const unique = (v?: number[]) => [...new Set(v ?? [])];
    return { componentIds: unique(dto.componentIds), fixVersionIds: unique(dto.fixVersionIds), affectsVersionIds: unique(dto.affectsVersionIds) };
  }

  private async checkRefs(db: Database, spaceId: number, dto: ItemFieldsDto, refs: Refs): Promise<void> {
    const errors: FieldError[] = [];
    if (dto.assigneeId != null && !(await isAssignableMember(db, spaceId, dto.assigneeId))) {
      errors.push({ field: 'assigneeId', message: 'Choose an active member of this space. Add the person to the space first.' });
    }
    for (const [field, id] of [['reporterId', dto.reporterId]] as const) {
      if (id == null) continue;
      const found = await db.selectFrom('users').select('id').where('id', '=', id).where('active', '=', true).where('deleted_at', 'is', null).executeTakeFirst();
      if (!found) errors.push({ field, message: 'Choose an active user.' });
    }
    if (dto.priorityId != null) {
      const found = await db.selectFrom('priorities').select('id').where('id', '=', dto.priorityId).where('space_id', '=', spaceId).where('deleted_at', 'is', null).executeTakeFirst();
      if (!found) errors.push({ field: 'priorityId', message: 'Choose a priority of this space.' });
    }
    if (refs.componentIds.length) {
      const found = await db.selectFrom('components').select('id').where('id', 'in', refs.componentIds).where('space_id', '=', spaceId).where('deleted_at', 'is', null).execute();
      if (found.length !== refs.componentIds.length) errors.push({ field: 'componentIds', message: 'Choose components of this space.' });
    }
    for (const [field, ids] of [['fixVersionIds', refs.fixVersionIds], ['affectsVersionIds', refs.affectsVersionIds]] as const) {
      if (!ids.length) continue;
      const found = await db.selectFrom('versions').select('id').where('id', 'in', ids).where('space_id', '=', spaceId).where('deleted_at', 'is', null).execute();
      if (found.length !== ids.length) errors.push({ field, message: 'Choose versions of this space.' });
    }
    if (errors.length) {
      const user = errors.some((e) => e.field === 'assigneeId' || e.field === 'reporterId');
      throw new ApiError(HttpStatus.BAD_REQUEST, user ? 'USER_NOT_ASSIGNABLE' : 'VALIDATION_FAILED', user ? 'Choose an active member of this space.' : 'The request has invalid fields.', errors);
    }
  }

  /** A component's lead takes the item if the component says so; otherwise the space's default (SP-02). */
  private async defaultAssignee(db: Database, spaceId: number, componentIds: number[], space: { lead_id: number | null; default_assignee: string }): Promise<number | null> {
    // A lead who has left the space cannot take work by default.
    const member = async (id: number | null) => (id !== null && (await isAssignableMember(db, spaceId, id)) ? id : null);
    const fallback = await member(space.default_assignee === 'lead' ? space.lead_id : null);
    if (componentIds.length === 0) return fallback;
    const components = await db.selectFrom('components').select(['id', 'lead_id', 'default_assignee']).where('id', 'in', componentIds).execute();
    for (const id of componentIds) {
      const c = components.find((x) => x.id === id)!;
      if (c.default_assignee === 'component_lead') {
        const lead = await member(c.lead_id);
        if (lead !== null) return lead;
      }
      if (c.default_assignee === 'unassigned') return null;
    }
    return fallback;
  }

  private async writeRefs(db: Database, itemId: number, refs: Refs): Promise<void> {
    if (refs.componentIds.length) await db.insertInto('item_components').values(refs.componentIds.map((component_id) => ({ work_item_id: itemId, component_id }))).execute();
    const versions = [...refs.fixVersionIds.map((version_id) => ({ work_item_id: itemId, version_id, kind: 'fix' })), ...refs.affectsVersionIds.map((version_id) => ({ work_item_id: itemId, version_id, kind: 'affects' }))];
    if (versions.length) await db.insertInto('item_versions').values(versions).execute();
  }

  private async updateRefs(db: Database, itemId: number, dto: ItemFieldsDto, refs: Refs, clears: StandardField[]): Promise<FieldChange[]> {
    const changes: FieldChange[] = [];
    if (dto.componentIds !== undefined) {
      const before = await db.selectFrom('item_components as ic').innerJoin('components as c', 'c.id', 'ic.component_id').select(['c.id', 'c.name']).where('ic.work_item_id', '=', itemId).execute();
      const same = before.length === refs.componentIds.length && before.every((b) => refs.componentIds.includes(b.id));
      if (!same) {
        const after = refs.componentIds.length ? await db.selectFrom('components').select(['id', 'name']).where('id', 'in', refs.componentIds).execute() : [];
        await db.deleteFrom('item_components').where('work_item_id', '=', itemId).execute();
        await this.writeRefs(db, itemId, { componentIds: refs.componentIds, fixVersionIds: [], affectsVersionIds: [] });
        changes.push({ field: 'components', old: join(sortedNames(before)), new: join(sortedNames(after)) });
        if (!after.length) clears.push('components');
      }
    }
    for (const [kind, field, ids, dtoIds] of [['fix', 'fix_versions', refs.fixVersionIds, dto.fixVersionIds], ['affects', 'affects_versions', refs.affectsVersionIds, dto.affectsVersionIds]] as const) {
      if (dtoIds === undefined) continue;
      const before = await db.selectFrom('item_versions as iv').innerJoin('versions as v', 'v.id', 'iv.version_id').select(['v.id', 'v.name']).where('iv.work_item_id', '=', itemId).where('iv.kind', '=', kind).execute();
      if (before.length === ids.length && before.every((b) => ids.includes(b.id))) continue;
      const after = ids.length ? await db.selectFrom('versions').select(['id', 'name']).where('id', 'in', ids).execute() : [];
      await db.deleteFrom('item_versions').where('work_item_id', '=', itemId).where('kind', '=', kind).execute();
      if (ids.length) await db.insertInto('item_versions').values(ids.map((version_id) => ({ work_item_id: itemId, version_id, kind }))).execute();
      changes.push({ field, old: join(sortedNames(before)), new: join(sortedNames(after)), oldRefs: before.map((b) => b.id), newRefs: after.map((a) => a.id) });
      if (!after.length) clears.push(field);
    }
    return changes;
  }

  private async priorityNames(db: Database, ids: (number | null)[]): Promise<Map<number, string>> {
    const wanted = ids.filter((i): i is number => i !== null);
    if (!wanted.length) return new Map();
    return new Map((await db.selectFrom('priorities').select(['id', 'name']).where('id', 'in', wanted).execute()).map((p) => [p.id, p.name]));
  }

  private async keysOf(db: Database, ids: (number | null)[]): Promise<Map<number, string>> {
    const wanted = ids.filter((i): i is number => i !== null);
    if (!wanted.length) return new Map();
    return new Map((await db.selectFrom('work_items').select(['id', 'key']).where('id', 'in', wanted).execute()).map((p) => [p.id, p.key]));
  }

  /** Fields the type's screen marks required (U-SET). A missing one fails the create. */
  private async requiredFields(db: Database, typeId: number): Promise<Set<string>> {
    const rows = await db.selectFrom('work_type_fields').select('standard_field').where('work_type_id', '=', typeId).where('required', '=', true).where('standard_field', 'is not', null).execute();
    return new Set(rows.map((r) => r.standard_field as string));
  }

  private async checkRequired(db: Database, typeId: number, present: Presence): Promise<void> {
    const required = await this.requiredFields(db, typeId);
    const errors: FieldError[] = [];
    for (const [field, ok] of Object.entries(present)) {
      if (required.has(field) && !ok) errors.push({ field: fieldName(field), message: 'This field is required.' });
    }
    if (errors.length) throw new ApiError(HttpStatus.BAD_REQUEST, 'REQUIRED_FIELD_MISSING', 'Some required fields have no value.', errors);
  }

  /** Editing may not empty a required field. A field that was already empty is left alone, so old items stay editable. */
  private async checkRequiredCleared(db: Database, typeId: number, cleared: StandardField[]): Promise<void> {
    if (!cleared.length) return;
    await this.checkRequired(db, typeId, Object.fromEntries(cleared.map((f) => [f, false])));
  }
}

function sortedNames(rows: { name: string }[]): string[] {
  return rows.map((r) => r.name).sort((a, b) => a.localeCompare(b));
}

const FIELD_NAMES: Record<string, string> = {
  priority: 'priorityId',
  assignee: 'assigneeId',
  reporter: 'reporterId',
  parent: 'parentKey',
  components: 'componentIds',
  fix_versions: 'fixVersionIds',
  affects_versions: 'affectsVersionIds',
  due_date: 'dueDate',
  start_date: 'startDate',
  story_points: 'storyPoints',
  original_estimate: 'originalEstimate',
};
function fieldName(field: string): string {
  return FIELD_NAMES[field] ?? field;
}
