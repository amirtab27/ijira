import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { ApiError, FieldError } from '../common/api-error';
import { nameMustBeFree } from '../common/db-errors';
import { decodeCursor, encodeCursor, PageQueryDto } from '../common/pagination';
import { DATABASE, Database } from '../db/database.module';
import { canSeeSpace } from '../spaces/space-access.service';
import { SUMMARY_COLUMNS, toSummary } from '../users/users.service';
import { moveItems } from './status-moves';
import {
  BoardColumnsDto,
  Category,
  ConditionsDto,
  CopyWorkflowDto,
  CreateWorkflowDto,
  DefinitionDto,
  MigrationImpactDto,
  PostFunctionsDto,
  PublishWorkflowDto,
  RequiredMappingDto,
  SaveDraftDto,
  SetWorkTypeWorkflowDto,
  StatusMappingDto,
  TransitionInputDto,
  UpdateWorkflowDto,
  ValidatorsDto,
  WorkflowDefinitionDto,
  WorkflowDto,
  WorkflowListDto,
  WorkflowSummaryDto,
} from './workflows.dto';

const NAME_INDEX = 'workflows_name_uniq';
type StoredDraft = { statuses: WorkflowDefinitionDto['statuses']; transitions: TransitionInputDto[] };

const locked = () => ApiError.conflict('WORKFLOW_LOCKED', 'The default workflow is locked, as new spaces use it. Copy it to make changes.');

/**
 * WF-03 to WF-06. Workflows are site-wide and edited by site admins; space admins choose which one each work type uses
 * (provisional rule, workflow-admin.md section 6). Edits go to one shared server-side draft until published.
 */
@Injectable()
export class WorkflowsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  /** SP-02, P-22: what every work type of a new space starts on. */
  async defaultWorkflowId(db: Database = this.db): Promise<number> {
    const row = await db.selectFrom('workflows').select('id').where('is_template', '=', true).where('deleted_at', 'is', null).executeTakeFirstOrThrow();
    return row.id;
  }

  async list(query: PageQueryDto, user: AuthUser): Promise<WorkflowListDto> {
    let q = this.summaryQuery(user);
    if (query.cursor) {
      const position = decodeCursor<{ n?: unknown; id?: unknown } | null>(query.cursor);
      if (typeof position?.n !== 'string' || !Number.isInteger(position?.id)) throw ApiError.badRequest('INVALID_CURSOR', 'The cursor is not valid.');
      q = q.where(sql<boolean>`(lower(w.name), w.id) > (${position.n}::text, ${position.id}::int)`);
    }
    const rows = await q.orderBy(sql`lower(w.name)`).orderBy('w.id').limit(query.limit + 1).execute();
    const page = rows.slice(0, query.limit);
    const last = page[page.length - 1];
    return { items: page.map((r) => this.toSummary(r)), nextCursor: rows.length > query.limit ? encodeCursor({ n: last.name.toLowerCase(), id: last.id }) : null };
  }

  async get(id: number, user: AuthUser): Promise<WorkflowDto> {
    const row = await this.summaryQuery(user).where('w.id', '=', id).executeTakeFirst();
    if (!row) throw ApiError.notFound();
    const full = await this.db.selectFrom('workflows').select(['draft', 'draft_base_version', 'draft_updated_at', 'draft_updated_by']).where('id', '=', id).executeTakeFirstOrThrow();
    const uses = await this.db
      .selectFrom('work_types as t')
      .innerJoin('spaces as s', 's.id', 't.space_id')
      .select(['s.key', 's.name as space_name', 't.id', 't.name'])
      .where('t.workflow_id', '=', id)
      .where('t.deleted_at', 'is', null)
      .where('s.deleted_at', 'is', null)
      .where(canSeeSpace(sql.ref('s.id'), user))
      .orderBy('s.key')
      .orderBy('t.id')
      .execute();

    let draft: WorkflowDto['draft'] = null;
    if (full.draft) {
      const stored = full.draft as unknown as StoredDraft;
      const author = full.draft_updated_by
        ? await this.db.selectFrom('users').select(SUMMARY_COLUMNS).where('id', '=', full.draft_updated_by).executeTakeFirst()
        : undefined;
      draft = {
        ...(await this.describe(stored)),
        baseVersion: full.draft_base_version ?? 0,
        stale: (full.draft_base_version ?? 0) !== row.version,
        updatedAt: (full.draft_updated_at as Date).toISOString(),
        updatedBy: author ? toSummary(author) : null,
      };
    }
    return {
      ...this.toSummary(row),
      published: await this.published(this.db, id),
      draft,
      usedBy: uses.map((u) => ({ spaceKey: u.key, spaceName: u.space_name, workTypeId: u.id, workTypeName: u.name })),
      canEdit: user.siteRole === 'admin' && !row.is_template,
    };
  }

  /** Starts unpublished, with a draft holding the default start status alone (workflow-admin.md section 1). */
  async create(dto: CreateWorkflowDto, actorId: number): Promise<number> {
    return nameMustBeFree(NAME_INDEX, () =>
      this.db.transaction().execute(async (trx) => {
        const start = await trx
          .selectFrom('workflow_statuses')
          .select('status_id')
          .where('workflow_id', '=', await this.defaultWorkflowId(trx))
          .where('is_initial', '=', true)
          .executeTakeFirstOrThrow();
        const draft: StoredDraft = { statuses: [{ statusId: start.status_id, isInitial: true, layoutX: 80, layoutY: 80 }], transitions: [] };
        const row = await trx
          .insertInto('workflows')
          .values({
            name: dto.name,
            description: dto.description ?? null,
            created_by: actorId,
            draft: JSON.stringify(draft),
            draft_base_version: 0,
            draft_updated_at: sql`now()`,
            draft_updated_by: actorId,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        await this.audit.record({ actorId, action: 'workflow.create', entity: 'workflow', entityId: row.id, detail: { name: dto.name } }, trx);
        return row.id;
      }),
    );
  }

  /** Copies the published version, which is published at once in the copy. A never-published source gives its draft instead. */
  async copy(sourceId: number, dto: CopyWorkflowDto, actorId: number): Promise<number> {
    return nameMustBeFree(NAME_INDEX, () =>
      this.db.transaction().execute(async (trx) => {
        const source = await this.load(trx, sourceId);
        const published = source.version > 0;
        const row = await trx
          .insertInto('workflows')
          .values({
            name: dto.name,
            description: source.description,
            created_by: actorId,
            version: published ? 1 : 0,
            draft: published ? null : JSON.stringify(source.draft),
            draft_base_version: published ? null : 0,
            draft_updated_at: published ? null : sql`now()`,
            draft_updated_by: published ? null : actorId,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        if (published) {
          await sql`
            INSERT INTO workflow_statuses (workflow_id, status_id, position, is_initial, layout_x, layout_y)
            SELECT ${row.id}::int, status_id, position, is_initial, layout_x, layout_y FROM workflow_statuses WHERE workflow_id = ${sourceId}::int
          `.execute(trx);
          await sql`
            INSERT INTO workflow_transitions (workflow_id, from_status_id, to_status_id, name, conditions, validators, post_functions, created_by)
            SELECT ${row.id}::int, from_status_id, to_status_id, name, conditions, validators, post_functions, ${actorId}::int
            FROM workflow_transitions WHERE workflow_id = ${sourceId}::int ORDER BY id
          `.execute(trx);
        }
        await this.audit.record({ actorId, action: 'workflow.copy', entity: 'workflow', entityId: row.id, detail: { from: sourceId, name: dto.name } }, trx);
        return row.id;
      }),
    );
  }

  async update(id: number, dto: UpdateWorkflowDto, actorId: number): Promise<void> {
    await nameMustBeFree(NAME_INDEX, () =>
      this.db.transaction().execute(async (trx) => {
        const before = await this.loadEditable(trx, id);
        const set = { name: dto.name ?? before.name, description: dto.description === undefined ? before.description : dto.description };
        await trx.updateTable('workflows').set(set).where('id', '=', id).execute();
        await this.audit.record({ actorId, action: 'workflow.update', entity: 'workflow', entityId: id, detail: { old: { name: before.name, description: before.description }, new: set } }, trx);
      }),
    );
  }

  /** Saves the shared draft. Lenient: a draft may lack a start or leave statuses unreachable; publishing checks those. */
  async saveDraft(id: number, dto: SaveDraftDto, actorId: number): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      const w = await this.loadEditable(trx, id);
      if (dto.baseVersion !== w.version) throw this.changed();
      await this.checkDefinition(trx, id, dto, false);
      const draft: StoredDraft = { statuses: dto.statuses, transitions: dto.transitions };
      await trx
        .updateTable('workflows')
        .set({ draft: JSON.stringify(draft), draft_base_version: dto.baseVersion, draft_updated_at: sql`now()`, draft_updated_by: actorId })
        .where('id', '=', id)
        .execute();
    });
  }

  async discardDraft(id: number, actorId: number): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      await this.loadEditable(trx, id);
      await trx.updateTable('workflows').set({ draft: null, draft_base_version: null, draft_updated_at: null, draft_updated_by: null }).where('id', '=', id).execute();
      await this.audit.record({ actorId, action: 'workflow.discard_draft', entity: 'workflow', entityId: id }, trx);
    });
  }

  /** What publishing the draft would need mapped. Changes nothing. */
  async draftImpact(id: number): Promise<MigrationImpactDto> {
    const w = await this.loadEditable(this.db, id);
    const draft = this.requireDraft(w);
    const required = await this.removedHolding(this.db, id, draft);
    return { requiredMappings: required, boards: await this.boards(this.db, required) };
  }

  /** WF-06: publishes the draft in one transaction, moving items out of removed statuses per the mappings. */
  async publish(id: number, dto: PublishWorkflowDto, actorId: number): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      // Transitions hold this row in share mode, so no item moves into a status while it is being removed.
      const w = await this.loadEditable(trx, id, true);
      const draft = this.requireDraft(w);
      if (w.draft_base_version !== w.version) throw this.changed();
      await this.checkDefinition(trx, id, draft, true);

      const required = await this.removedHolding(trx, id, draft);
      this.checkMappings(required, dto.mappings ?? [], new Set(draft.statuses.map((s) => s.statusId)));

      const keptIds = draft.transitions.map((t) => t.id).filter((t): t is number => t !== undefined);
      let removeOld = trx.deleteFrom('workflow_transitions').where('workflow_id', '=', id);
      if (keptIds.length) removeOld = removeOld.where('id', 'not in', keptIds);
      await removeOld.execute();
      await trx.deleteFrom('workflow_statuses').where('workflow_id', '=', id).execute();
      await trx
        .insertInto('workflow_statuses')
        .values(
          draft.statuses.map((s, position) => ({
            workflow_id: id,
            status_id: s.statusId,
            position,
            is_initial: !!s.isInitial,
            layout_x: s.layoutX ?? null,
            layout_y: s.layoutY ?? null,
          })),
        )
        .execute();
      for (const t of draft.transitions) {
        const values = {
          from_status_id: t.fromStatusId,
          to_status_id: t.toStatusId,
          name: t.name,
          conditions: JSON.stringify(t.conditions ?? {}),
          validators: JSON.stringify(t.validators ?? {}),
          post_functions: JSON.stringify(t.postFunctions ?? {}),
        };
        if (t.id !== undefined) await trx.updateTable('workflow_transitions').set(values).where('id', '=', t.id).execute();
        else await trx.insertInto('workflow_transitions').values({ ...values, workflow_id: id, created_by: actorId }).execute();
      }
      await trx
        .updateTable('workflows')
        .set({ version: w.version + 1, draft: null, draft_base_version: null, draft_updated_at: null, draft_updated_by: null })
        .where('id', '=', id)
        .execute();

      const migrated = await this.migrate(trx, dto.mappings ?? [], required, actorId);
      await this.audit.record(
        { actorId, action: 'workflow.publish', entity: 'workflow', entityId: id, detail: { version: w.version + 1, definition: draft, itemsMigrated: migrated } },
        trx,
      );
    });
  }

  async delete(id: number, actorId: number): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      await this.loadEditable(trx, id, true);
      const used = await trx.selectFrom('work_types').select('id').where('workflow_id', '=', id).where('deleted_at', 'is', null).limit(1).executeTakeFirst();
      if (used) throw ApiError.conflict('WORKFLOW_IN_USE', 'A work type uses this workflow. Give it another workflow first.');
      await trx.updateTable('workflows').set({ deleted_at: sql`now()` }).where('id', '=', id).execute();
      await this.audit.record({ actorId, action: 'workflow.delete', entity: 'workflow', entityId: id }, trx);
    });
  }

  /** What giving this work type that workflow would need mapped. */
  async schemeImpact(spaceId: number, workTypeId: number, workflowId: number): Promise<MigrationImpactDto> {
    const type = await this.loadWorkType(this.db, spaceId, workTypeId);
    await this.assignable(this.db, workflowId, false, spaceId);
    const required = type.workflow_id === workflowId ? [] : await this.outsideHolding(this.db, type.id, workflowId);
    return { requiredMappings: required, boards: await this.boards(this.db, required) };
  }

  /** WF-06: the space's scheme, one work type at a time. */
  async setWorkTypeWorkflow(spaceId: number, workTypeId: number, dto: SetWorkTypeWorkflowDto, actorId: number): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      const type = await this.loadWorkType(trx, spaceId, workTypeId, true);
      if (type.workflow_id === dto.workflowId) return;
      await this.assignable(trx, dto.workflowId, true, spaceId);
      const target = await trx.selectFrom('workflow_statuses').select('status_id').where('workflow_id', '=', dto.workflowId).execute();
      const required = await this.outsideHolding(trx, type.id, dto.workflowId);
      this.checkMappings(required, dto.mappings ?? [], new Set(target.map((t) => t.status_id)));
      await trx.updateTable('work_types').set({ workflow_id: dto.workflowId }).where('id', '=', type.id).execute();
      const migrated = await this.migrate(trx, dto.mappings ?? [], required, actorId);
      await this.audit.record(
        { actorId, action: 'work_type.workflow_change', entity: 'work_type', entityId: type.id, detail: { old: type.workflow_id, new: dto.workflowId, itemsMigrated: migrated } },
        trx,
      );
    });
  }

  /** Moves every item of one work type to another in the same space, mapping statuses the target's workflow lacks. */
  async retype(trx: Database, fromTypeId: number, toTypeId: number, mappings: { fromStatusId: number; toStatusId: number; itemCount: number }[], actorId: number): Promise<void> {
    const target = await trx.selectFrom('work_types').select(['workflow_id', 'name']).where('id', '=', toTypeId).executeTakeFirstOrThrow();
    const source = await trx.selectFrom('work_types').select('name').where('id', '=', fromTypeId).executeTakeFirstOrThrow();
    await trx.selectFrom('workflows').select('id').where('id', '=', target.workflow_id).forShare().executeTakeFirstOrThrow();
    const statuses = await trx.selectFrom('workflow_statuses').select('status_id').where('workflow_id', '=', target.workflow_id).execute();
    const required = await this.outsideHolding(trx, fromTypeId, target.workflow_id);
    this.checkMappings(required, mappings.map((m) => ({ ...m, workTypeId: fromTypeId })), new Set(statuses.map((s) => s.status_id)));
    await this.migrate(trx, mappings.map((m) => ({ ...m, workTypeId: fromTypeId })), required, actorId);
    const moved = await trx.updateTable('work_items').set({ type_id: toTypeId }).where('type_id', '=', fromTypeId).returning('id').execute();
    if (moved.length) {
      await trx.insertInto('history').values(moved.map((m) => ({ work_item_id: m.id, user_id: actorId, field: 'work_type', old_value: source.name, new_value: target.name }))).execute();
    }
  }

  private changed() {
    return ApiError.conflict('WORKFLOW_CHANGED', 'This workflow changed. Reload to see the latest.');
  }

  private summaryQuery(user: AuthUser) {
    const visible = canSeeSpace(sql.ref('t.space_id'), user);
    return this.db
      .selectFrom('workflows as w')
      .select([
        'w.id',
        'w.name',
        'w.description',
        'w.is_template',
        'w.version',
        'w.updated_at',
        sql<string | null>`(SELECT key FROM spaces WHERE id = w.owner_space_id)`.as('owner_space_key'),
        sql<boolean>`w.draft IS NOT NULL`.as('has_draft'),
        sql<number>`(SELECT count(*)::int FROM workflow_statuses ws WHERE ws.workflow_id = w.id)`.as('status_count'),
        sql<number>`(SELECT count(DISTINCT t.space_id)::int FROM work_types t JOIN spaces sp ON sp.id = t.space_id
          WHERE t.workflow_id = w.id AND t.deleted_at IS NULL AND sp.deleted_at IS NULL AND ${visible})`.as('space_count'),
        sql<number>`(SELECT count(*)::int FROM work_types t JOIN spaces sp ON sp.id = t.space_id
          WHERE t.workflow_id = w.id AND t.deleted_at IS NULL AND sp.deleted_at IS NULL AND ${visible})`.as('type_count'),
      ])
      .where('w.deleted_at', 'is', null);
  }

  private toSummary(r: {
    id: number;
    name: string;
    description: string | null;
    is_template: boolean;
    version: number;
    updated_at: unknown;
    owner_space_key: string | null;
    has_draft: boolean;
    status_count: number;
    space_count: number;
    type_count: number;
  }): WorkflowSummaryDto {
    return {
      id: r.id,
      name: r.name,
      description: r.description,
      isTemplate: r.is_template,
      ownerSpaceKey: r.owner_space_key,
      version: r.version,
      hasDraft: r.has_draft,
      statusCount: r.status_count,
      spaceCount: r.space_count,
      workTypeCount: r.type_count,
      updatedAt: (r.updated_at as Date).toISOString(),
    };
  }

  private async published(db: Database, id: number): Promise<DefinitionDto> {
    const statuses = await db
      .selectFrom('workflow_statuses as ws')
      .innerJoin('statuses as s', 's.id', 'ws.status_id')
      .select(['s.id', 's.name', 's.category', 's.is_final', 'ws.is_initial', 'ws.layout_x', 'ws.layout_y'])
      .where('ws.workflow_id', '=', id)
      .orderBy('ws.position')
      .execute();
    const transitions = await db.selectFrom('workflow_transitions').selectAll().where('workflow_id', '=', id).orderBy('id').execute();
    return {
      statuses: statuses.map((s) => ({
        id: s.id,
        name: s.name,
        category: s.category as Category,
        isFinal: s.is_final,
        isInitial: s.is_initial,
        layoutX: s.layout_x,
        layoutY: s.layout_y,
      })),
      transitions: transitions.map((t) => ({
        id: t.id,
        fromStatusId: t.from_status_id,
        toStatusId: t.to_status_id,
        name: t.name,
        conditions: t.conditions as ConditionsDto,
        validators: t.validators as ValidatorsDto,
        postFunctions: t.post_functions as PostFunctionsDto,
      })),
    };
  }

  /** A draft as stored, with each status's current name, category and flag. */
  private async describe(draft: StoredDraft): Promise<DefinitionDto> {
    const ids = draft.statuses.map((s) => s.statusId);
    const known = ids.length ? await this.db.selectFrom('statuses').select(['id', 'name', 'category', 'is_final']).where('id', 'in', ids).execute() : [];
    const byId = new Map(known.map((s) => [s.id, s]));
    return {
      statuses: draft.statuses
        .filter((s) => byId.has(s.statusId))
        .map((s) => {
          const st = byId.get(s.statusId)!;
          return { id: st.id, name: st.name, category: st.category as Category, isFinal: st.is_final, isInitial: !!s.isInitial, layoutX: s.layoutX ?? null, layoutY: s.layoutY ?? null };
        }),
      transitions: draft.transitions.map((t) => ({
        id: t.id ?? null,
        fromStatusId: t.fromStatusId,
        toStatusId: t.toStatusId,
        name: t.name,
        conditions: t.conditions ?? {},
        validators: t.validators ?? {},
        postFunctions: t.postFunctions ?? {},
      })),
    };
  }

  private async load(db: Database, id: number, lock = false) {
    let q = db.selectFrom('workflows').selectAll().where('id', '=', id).where('deleted_at', 'is', null);
    if (lock) q = q.forUpdate();
    const w = await q.executeTakeFirst();
    if (!w) throw ApiError.notFound();
    return w;
  }

  private async loadEditable(db: Database, id: number, lock = false) {
    const w = await this.load(db, id, lock);
    if (w.is_template) throw locked();
    return w;
  }

  private requireDraft(w: { draft: unknown }): StoredDraft {
    if (!w.draft) throw ApiError.conflict('NO_DRAFT', 'There are no changes to publish.');
    return w.draft as StoredDraft;
  }

  /** Shape and references always; a start status and reachability only when publishing (workflow-admin.md section 5). */
  private async checkDefinition(db: Database, workflowId: number, def: StoredDraft, publishing: boolean): Promise<void> {
    const errors: FieldError[] = [];
    const ids = def.statuses.map((s) => s.statusId);
    const inWorkflow = new Set(ids);
    if (inWorkflow.size !== ids.length) errors.push({ field: 'statuses', message: 'A status can appear only once.' });
    const initial = def.statuses.filter((s) => s.isInitial);
    if (initial.length > 1) errors.push({ field: 'statuses', message: 'Only one status can be the start.' });

    const known = ids.length ? await db.selectFrom('statuses').select(['id', 'name', 'is_final']).where('id', 'in', ids).where('deleted_at', 'is', null).execute() : [];
    const statusById = new Map(known.map((s) => [s.id, s]));
    def.statuses.forEach((s, i) => {
      if (!statusById.has(s.statusId)) errors.push({ field: `statuses.${i}.statusId`, message: 'That status does not exist.' });
    });

    const ownTransitions = new Set((await db.selectFrom('workflow_transitions').select('id').where('workflow_id', '=', workflowId).execute()).map((t) => t.id));
    const resolutions = new Set((await db.selectFrom('resolutions').select('id').where('deleted_at', 'is', null).execute()).map((r) => r.id));
    const seenIds = new Set<number>();
    def.transitions.forEach((t, i) => {
      const at = `transitions.${i}`;
      if (t.id !== undefined) {
        if (!ownTransitions.has(t.id) || seenIds.has(t.id)) errors.push({ field: `${at}.id`, message: 'That transition is not in this workflow.' });
        seenIds.add(t.id);
      }
      if (t.fromStatusId !== null && !inWorkflow.has(t.fromStatusId)) errors.push({ field: `${at}.fromStatusId`, message: 'That status is not in this workflow.' });
      if (!inWorkflow.has(t.toStatusId)) errors.push({ field: `${at}.toStatusId`, message: 'That status is not in this workflow.' });
      if (t.fromStatusId === t.toStatusId) errors.push({ field: at, message: 'A transition must go to a different status.' });
      const post = t.postFunctions;
      if (post?.assignToReporter && post.clearAssignee) errors.push({ field: `${at}.postFunctions`, message: 'A transition cannot both assign to the reporter and clear the assignee.' });
      if (post?.setResolutionId != null) {
        if (!resolutions.has(post.setResolutionId)) errors.push({ field: `${at}.postFunctions.setResolutionId`, message: 'That resolution does not exist.' });
        const target = statusById.get(t.toStatusId);
        // P-21: refused when the target isn't final. Once published, a rule whose target later loses the flag is kept and does nothing.
        if (target && !target.is_final) errors.push({ field: `${at}.postFunctions.setResolutionId`, message: `Available only when moving to a final status. ${target.name} isn't final.` });
      }
    });

    if (publishing && errors.length === 0) {
      if (def.statuses.length === 0 || initial.length !== 1) {
        errors.push({ field: 'statuses', message: 'Set a start status.' });
      } else {
        const reached = new Set([initial[0].statusId]);
        for (let grew = true; grew; ) {
          grew = false;
          for (const t of def.transitions) {
            if (!reached.has(t.toStatusId) && (t.fromStatusId === null || reached.has(t.fromStatusId))) {
              reached.add(t.toStatusId);
              grew = true;
            }
          }
        }
        def.statuses.forEach((s, i) => {
          if (!reached.has(s.statusId)) errors.push({ field: `statuses.${i}`, message: `${statusById.get(s.statusId)?.name} can't be reached.` });
        });
      }
    }
    if (errors.length) throw new ApiError(HttpStatus.BAD_REQUEST, 'WORKFLOW_INVALID', 'The workflow has problems to fix.', errors);
  }

  private async loadWorkType(db: Database, spaceId: number, id: number, lock = false) {
    let q = db.selectFrom('work_types').select(['id', 'workflow_id']).where('id', '=', id).where('space_id', '=', spaceId).where('deleted_at', 'is', null);
    if (lock) q = q.forUpdate();
    const type = await q.executeTakeFirst();
    if (!type) throw ApiError.notFound();
    return type;
  }

  private async assignable(db: Database, workflowId: number, lock = false, spaceId?: number): Promise<void> {
    let q = db.selectFrom('workflows').select(['version', 'owner_space_id']).where('id', '=', workflowId).where('deleted_at', 'is', null);
    if (lock) q = q.forShare();
    const w = await q.executeTakeFirst();
    // A workflow a space owns (made when a board column added a status) is for that space only.
    if (!w || w.version === 0 || (w.owner_space_id !== null && w.owner_space_id !== spaceId)) {
      throw new ApiError(HttpStatus.BAD_REQUEST, 'WORKFLOW_NOT_AVAILABLE', 'Choose a published workflow.', [{ field: 'workflowId', message: 'Choose a published workflow.' }]);
    }
  }

  private holdingQuery(db: Database) {
    return db
      .selectFrom('work_items as i')
      .innerJoin('work_types as t', 't.id', 'i.type_id')
      .innerJoin('spaces as sp', 'sp.id', 't.space_id')
      .innerJoin('statuses as s', 's.id', 'i.status_id')
      .select(['s.id as status_id', 's.name as status_name', 's.is_final', 't.id as type_id', 't.name as type_name', 'sp.key', (eb) => eb.fn.countAll<number>().as('n')])
      .groupBy(['s.id', 's.name', 's.is_final', 't.id', 't.name', 'sp.key'])
      .orderBy('sp.key')
      .orderBy('s.id')
      .orderBy('t.id');
  }

  private toRequired(rows: { status_id: number; status_name: string; is_final: boolean; type_id: number; type_name: string; key: string; n: number }[]): RequiredMappingDto[] {
    return rows.map((r) => ({
      statusId: r.status_id,
      statusName: r.status_name,
      statusIsFinal: r.is_final,
      workTypeId: r.type_id,
      workTypeName: r.type_name,
      spaceKey: r.key,
      itemCount: Number(r.n),
    }));
  }

  /** Counts every item row, archived and deleted too: restoring one must not bring back a status its workflow has lost. */
  private async removedHolding(db: Database, workflowId: number, draft: StoredDraft): Promise<RequiredMappingDto[]> {
    const current = await db.selectFrom('workflow_statuses').select('status_id').where('workflow_id', '=', workflowId).execute();
    const kept = new Set(draft.statuses.map((s) => s.statusId));
    const removed = current.map((r) => r.status_id).filter((s) => !kept.has(s));
    if (removed.length === 0) return [];
    return this.toRequired(await this.holdingQuery(db).where('t.workflow_id', '=', workflowId).where('i.status_id', 'in', removed).execute());
  }

  private async outsideHolding(db: Database, workTypeId: number, workflowId: number): Promise<RequiredMappingDto[]> {
    return this.toRequired(
      await this.holdingQuery(db)
        .where('t.id', '=', workTypeId)
        .where('i.status_id', 'not in', (eb) => eb.selectFrom('workflow_statuses').select('status_id').where('workflow_id', '=', workflowId))
        .execute(),
    );
  }

  private async boards(db: Database, required: RequiredMappingDto[]): Promise<BoardColumnsDto[]> {
    const keys = [...new Set(required.map((r) => r.spaceKey))];
    if (keys.length === 0) return [];
    const rows = await db
      .selectFrom('boards as b')
      .innerJoin('spaces as s', 's.id', 'b.space_id')
      .select([
        's.key',
        'b.id',
        'b.name',
        sql<number[]>`coalesce((SELECT array_agg(DISTINCT x) FROM board_columns c, unnest(c.status_ids) x WHERE c.board_id = b.id), '{}')`.as('status_ids'),
      ])
      .where('s.key', 'in', keys)
      .where('b.deleted_at', 'is', null)
      .orderBy('s.key')
      .orderBy('b.id')
      .execute();
    return rows.map((r) => ({ spaceKey: r.key, boardId: r.id, boardName: r.name, statusIds: r.status_ids }));
  }

  /** Each row needs a mapping into the new workflow, made against the count the person saw. */
  private checkMappings(required: RequiredMappingDto[], mappings: StatusMappingDto[], allowedTargets: Set<number>): void {
    const errors: FieldError[] = [];
    mappings.forEach((m, i) => {
      if (!allowedTargets.has(m.toStatusId)) errors.push({ field: `mappings.${i}.toStatusId`, message: 'Items can only be mapped to a status in the new workflow.' });
    });
    if (errors.length) throw ApiError.validation(errors);

    const find = (r: RequiredMappingDto) => mappings.find((m) => m.fromStatusId === r.statusId && m.workTypeId === r.workTypeId);
    const missing = required.filter((r) => !find(r));
    if (missing.length) {
      throw new ApiError(
        HttpStatus.CONFLICT,
        'MIGRATION_REQUIRED',
        'Some work items are in statuses that won\'t exist. Choose where each group goes.',
        missing.map((r) => ({ field: `mappings.${r.statusId}.${r.workTypeId}`, message: `${r.itemCount} ${r.workTypeName} items in ${r.statusName} (${r.spaceKey}).` })),
      );
    }
    if (required.some((r) => find(r)!.itemCount !== r.itemCount) || mappings.length !== required.length) {
      throw ApiError.conflict('MIGRATION_COUNTS_CHANGED', 'Work items changed. Check the new counts.');
    }
  }

  /** A mapping is not a transition: rules don't run, only the resolution rule (migration-mapping.md). */
  private async migrate(trx: Database, mappings: StatusMappingDto[], required: RequiredMappingDto[], actorId: number): Promise<number> {
    let total = 0;
    for (const need of required) {
      const mapping = mappings.find((m) => m.fromStatusId === need.statusId && m.workTypeId === need.workTypeId)!;
      const to = await trx.selectFrom('statuses').select(['id', 'name', 'is_final']).where('id', '=', mapping.toStatusId).executeTakeFirstOrThrow();
      const ids = (await trx.selectFrom('work_items').select('id').where('type_id', '=', need.workTypeId).where('status_id', '=', need.statusId).execute()).map((r) => r.id);
      await moveItems(trx, ids, to, actorId);
      total += ids.length;
    }
    return total;
  }
}
