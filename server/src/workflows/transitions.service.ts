import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { ApiError, FieldError } from '../common/api-error';
import { DATABASE, Database } from '../db/database.module';
import { NotificationsService } from '../notifications/notifications.service';
import { SpaceAccess, SpaceContext } from '../spaces/space-access.service';
import { isAssignableMember } from '../work-items/item-support';
import { moveItems } from './status-moves';
import {
  AvailableTransitionDto,
  Category,
  ConditionsDto,
  ExecuteTransitionDto,
  PostFunctionsDto,
  RequirableField,
  TransitionResultDto,
  ValidatorsDto,
} from './workflows.dto';

type Item = {
  id: number;
  key: string;
  space_id: number;
  status_id: number;
  assignee_id: number | null;
  reporter_id: number | null;
  archived_at: unknown;
  workflow_id: number;
};

type Option = {
  id: number;
  fromAny: boolean;
  toStatusId: number;
  toStatusName: string;
  category: string;
  isFinal: boolean;
  name: string;
  conditions: ConditionsDto;
  validators: ValidatorsDto;
  postFunctions: PostFunctionsDto;
};

const SCALAR_COLUMNS = {
  description: 'description',
  assignee: 'assignee_id',
  priority: 'priority_id',
  due_date: 'due_date',
  start_date: 'start_date',
  story_points: 'story_points',
  original_estimate: 'original_estimate_min',
} as const;

/** WF-04. Moves are named by their target status, because allow-all moves (WF-05) have no transition row. */
@Injectable()
export class TransitionsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly access: SpaceAccess,
    private readonly notifications: NotificationsService,
  ) {}

  async available(key: string, user: AuthUser): Promise<AvailableTransitionDto[]> {
    const item = await this.loadItem(this.db, key);
    const context = await this.access.forId(item.space_id, user);
    if (!context.permissions.has('transition_items') || context.space.archived || item.archived_at !== null) return [];

    const options = await this.options(this.db, item);
    const visible = options.filter((o) => this.conditionFailure(o.conditions, item, user, context) === null);
    const result: AvailableTransitionDto[] = [];
    for (const o of visible) {
      result.push({
        transitionId: o.id,
        fromAny: o.fromAny,
        toStatusId: o.toStatusId,
        toStatusName: o.toStatusName,
        toCategory: o.category as Category,
        toFinal: o.isFinal,
        name: o.name,
        resolutionFixed: o.isFinal && o.postFunctions.setResolutionId != null,
        requiresComment: !!o.validators.requireComment,
        missingFields: await this.missingFields(this.db, item.id, o.validators.requiredFields ?? []),
      });
    }
    return result;
  }

  async execute(key: string, dto: ExecuteTransitionDto, user: AuthUser): Promise<TransitionResultDto> {
    const located = await this.loadItem(this.db, key);
    const context = await this.access.forId(located.space_id, user);
    this.access.require(context, 'transition_items');
    this.access.requireWritable(context);

    return this.db.transaction().execute(async (trx) => {
      const item = await this.loadItem(trx, key, true);
      if (item.archived_at !== null) throw ApiError.conflict('ITEM_ARCHIVED', 'This work item is archived. Restore it to move it.');
      // Publishing a workflow takes this row exclusively, so the target can't be removed mid-move.
      await trx.selectFrom('workflows').select('id').where('id', '=', item.workflow_id).forShare().executeTakeFirstOrThrow();

      const option = (await this.options(trx, item)).find((o) => o.id === dto.transitionId);
      if (!option) throw ApiError.conflict('TRANSITION_NOT_ALLOWED', 'That transition is not available from where this work item is.');

      const failure = this.conditionFailure(option.conditions, item, user, context);
      if (failure) throw new ApiError(HttpStatus.FORBIDDEN, 'TRANSITION_CONDITION_FAILED', failure);

      await this.checkValidators(trx, item.id, option.validators, dto);

      const resolutionId = await this.chooseResolution(trx, option, dto);
      const to = { id: option.toStatusId, name: option.toStatusName, is_final: option.isFinal };
      await moveItems(trx, [item.id], to, user.id, resolutionId);
      await this.runAssigneePostFunctions(trx, item, option.postFunctions, user.id);

      const comment = dto.comment?.trim();
      if (comment) {
        await trx.insertInto('comments').values({ work_item_id: item.id, user_id: user.id, body: comment }).execute();
        // P-36: whoever comments watches, whether the comment came with a move or on its own.
        await trx.insertInto('watchers').values({ work_item_id: item.id, user_id: user.id }).onConflict((oc) => oc.doNothing()).execute();
      }
      await this.notifications.itemEvent(trx, { workItemId: item.id, actorId: user.id, watching: { event: 'status_changed' }, detail: { status: option.toStatusName } });

      await this.audit.record(
        { actorId: user.id, action: 'work_item.transition', entity: 'work_item', entityId: item.id, detail: { from: item.status_id, to: option.toStatusId } },
        trx,
      );
      const after = await trx
        .selectFrom('work_items')
        .select(['key', 'status_id', 'resolution_id', 'resolved_at', 'assignee_id'])
        .where('id', '=', item.id)
        .executeTakeFirstOrThrow();
      return {
        key: after.key,
        statusId: after.status_id,
        resolutionId: after.resolution_id,
        resolvedAt: after.resolved_at ? (after.resolved_at as Date).toISOString() : null,
        assigneeId: after.assignee_id,
      };
    });
  }

  private async loadItem(db: Database, key: string, lock = false): Promise<Item> {
    let q = db
      .selectFrom('work_items as i')
      .innerJoin('work_types as t', 't.id', 'i.type_id')
      .select(['i.id', 'i.key', 'i.space_id', 'i.status_id', 'i.assignee_id', 'i.reporter_id', 'i.archived_at', 't.workflow_id'])
      .where('i.key', '=', key)
      .where('i.deleted_at', 'is', null);
    if (lock) q = q.forUpdate('i');
    const item = await q.executeTakeFirst();
    if (!item) throw ApiError.notFound();
    return item;
  }

  /** Transitions out of the current status, then allow-all ones (WF-05), never back into the status the item is in. */
  private async options(db: Database, item: Item): Promise<Option[]> {
    const here = await db.selectFrom('workflow_statuses').select('status_id').where('workflow_id', '=', item.workflow_id).where('status_id', '=', item.status_id).executeTakeFirst();
    if (!here) return [];
    const rows = await db
      .selectFrom('workflow_transitions as t')
      .innerJoin('statuses as s', 's.id', 't.to_status_id')
      .select(['t.id', 't.from_status_id', 's.id as status_id', 's.name as status_name', 's.category', 's.is_final', 't.name', 't.conditions', 't.validators', 't.post_functions'])
      .where('t.workflow_id', '=', item.workflow_id)
      .where((eb) => eb.or([eb('t.from_status_id', '=', item.status_id), eb('t.from_status_id', 'is', null)]))
      .where('t.to_status_id', '!=', item.status_id)
      .orderBy(sql`t.from_status_id IS NULL`)
      .orderBy('t.id')
      .execute();
    return rows.map((t) => ({
      id: t.id,
      fromAny: t.from_status_id === null,
      toStatusId: t.status_id,
      toStatusName: t.status_name,
      category: t.category,
      isFinal: t.is_final,
      name: t.name,
      conditions: t.conditions as ConditionsDto,
      validators: t.validators as ValidatorsDto,
      postFunctions: t.post_functions as PostFunctionsDto,
    }));
  }

  /** All conditions on a transition must hold. They bind site admins too: they are the team's process, not access control. */
  private conditionFailure(conditions: ConditionsDto, item: Item, user: AuthUser, context: SpaceContext): string | null {
    if (conditions.roles?.length && !(context.roleName && conditions.roles.includes(context.roleName))) {
      return `Only these roles can make this move: ${conditions.roles.join(', ')}.`;
    }
    if (conditions.assigneeOnly && item.assignee_id !== user.id) return 'Only the assignee can make this move.';
    return null;
  }

  private async checkValidators(trx: Database, itemId: number, validators: ValidatorsDto, dto: ExecuteTransitionDto): Promise<void> {
    const errors: FieldError[] = [];
    if (validators.requireComment && !dto.comment?.trim()) errors.push({ field: 'comment', message: 'This move needs a comment.' });
    for (const field of await this.missingFields(trx, itemId, validators.requiredFields ?? [])) {
      errors.push({ field, message: 'This move needs a value for this field.' });
    }
    if (errors.length) throw new ApiError(HttpStatus.BAD_REQUEST, 'TRANSITION_VALIDATION_FAILED', 'This move needs more information.', errors);
  }

  private async missingFields(db: Database, itemId: number, required: RequirableField[]): Promise<RequirableField[]> {
    if (required.length === 0) return [];
    const row = await db.selectFrom('work_items').selectAll().where('id', '=', itemId).executeTakeFirstOrThrow();
    const missing: RequirableField[] = [];
    for (const field of required) {
      if (field === 'labels') {
        if (row.labels.length === 0) missing.push(field);
      } else if (field === 'components') {
        const found = await db.selectFrom('item_components').select('component_id').where('work_item_id', '=', itemId).limit(1).executeTakeFirst();
        if (!found) missing.push(field);
      } else if (field === 'fix_versions' || field === 'affects_versions') {
        const kind = field === 'fix_versions' ? 'fix' : 'affects';
        const found = await db.selectFrom('item_versions').select('version_id').where('work_item_id', '=', itemId).where('kind', '=', kind).limit(1).executeTakeFirst();
        if (!found) missing.push(field);
      } else {
        const value = row[SCALAR_COLUMNS[field]];
        if (value === null || value === '') missing.push(field);
      }
    }
    return missing;
  }

  /** A post-function fixes the answer; otherwise the person may choose (A-09). A status no longer final ignores both (P-21). */
  private async chooseResolution(trx: Database, option: Option, dto: ExecuteTransitionDto): Promise<number | null> {
    if (dto.resolutionId !== undefined && !option.isFinal) {
      throw ApiError.validation([{ field: 'resolutionId', message: 'Only a move into a final status can set a resolution.' }]);
    }
    if (!option.isFinal) return null;
    if (option.postFunctions.setResolutionId != null) return option.postFunctions.setResolutionId;
    if (dto.resolutionId === undefined) return null;
    const known = await trx.selectFrom('resolutions').select('id').where('id', '=', dto.resolutionId).where('deleted_at', 'is', null).executeTakeFirst();
    if (!known) throw ApiError.validation([{ field: 'resolutionId', message: 'That resolution does not exist.' }]);
    return known.id;
  }

  private async runAssigneePostFunctions(trx: Database, item: Item, post: PostFunctionsDto, actorId: number): Promise<void> {
    let next = item.assignee_id;
    if (post.clearAssignee) next = null;
    if (post.assignToReporter && item.reporter_id !== null) {
      // US-02: a deactivated person can't be assigned work, so the assignee stays as it was.
      // The assignee must also have a role in the space.
      if (await isAssignableMember(trx, item.space_id, item.reporter_id)) next = item.reporter_id;
    }
    if (next === item.assignee_id) return;
    await trx.updateTable('work_items').set({ assignee_id: next }).where('id', '=', item.id).execute();
    // User fields keep the id, so a later anonymisation shows "Former user" here too (P-38).
    await trx
      .insertInto('history')
      .values({ work_item_id: item.id, user_id: actorId, field: 'assignee', old_value: item.assignee_id === null ? null : String(item.assignee_id), new_value: next === null ? null : String(next) })
      .execute();
  }
}
