import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { ApiError, FieldError } from '../common/api-error';
import { DATABASE, Database } from '../db/database.module';
import { LiveEvents } from '../live/live-events.service';
import { SearchService } from '../search/search.service';
import { SpaceAccess, SpaceContext } from '../spaces/space-access.service';
import { SprintsService } from '../sprints/sprints.service';
import { ItemActionsService } from '../work-items/item-actions.service';
import { findItem, isAssignableMember, ItemRow } from '../work-items/item-support';
import { WorkItemsService } from '../work-items/work-items.service';
import { TransitionsService } from '../workflows/transitions.service';
import { BULK_OPERATIONS, BulkItemResultDto, BulkJobDto, BulkPreviewDto, BulkRequestDto, BulkResultItemDto, MAX_BULK } from './bulk.dto';

type Check = { ok: true; apply: () => Promise<void> } | { ok: false; reason: string };
type Target = { key: string; item: ItemRow | null };

const skip = (reason: string): Check => ({ ok: false, reason });
const iso = (d: unknown) => (d as Date).toISOString();

/** WI-11, P-56: status, assignee, sprint, labels, priority and delete, for up to 1,000 work items, checked item by item. */
@Injectable()
export class BulkService implements OnModuleInit {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly access: SpaceAccess,
    private readonly audit: AuditService,
    private readonly items: WorkItemsService,
    private readonly actions: ItemActionsService,
    private readonly transitions: TransitionsService,
    private readonly sprints: SprintsService,
    private readonly search: SearchService,
    private readonly live: LiveEvents,
  ) {}

  async onModuleInit() {
    try {
      // A job cannot survive a restart, so none may stay "running" for ever.
      await this.db.updateTable('bulk_jobs').set({ status: 'failed', error: 'The server restarted before this finished.', finished_at: new Date() }).where('status', '=', 'running').execute();
    } catch {
      // No database while the OpenAPI document is generated.
    }
  }

  // ---------- Selection ----------

  private validate(dto: BulkRequestDto): void {
    const errors: FieldError[] = [];
    const byKeys = dto.keys !== undefined;
    const byQuery = dto.query !== undefined || dto.filterId !== undefined;
    if (byKeys === byQuery) errors.push({ field: 'keys', message: 'Give either keys or a query or filterId.' });
    switch (dto.operation) {
      case 'status': if (dto.statusId === undefined) errors.push({ field: 'statusId', message: 'Choose a status.' }); break;
      case 'assignee': if (dto.assigneeId === undefined) errors.push({ field: 'assigneeId', message: 'Choose a person, or null for Unassigned.' }); break;
      case 'sprint': if (dto.sprintId === undefined) errors.push({ field: 'sprintId', message: 'Choose a sprint, or null for the backlog.' }); break;
      case 'labels':
        if (!dto.labelMode) errors.push({ field: 'labelMode', message: 'Choose add, replace or remove.' });
        if (!dto.labels) errors.push({ field: 'labels', message: 'Give the labels.' });
        break;
      case 'priority': if (dto.priorityId === undefined) errors.push({ field: 'priorityId', message: 'Choose a priority.' }); break;
    }
    if (errors.length) throw ApiError.validation(errors);
  }

  private async resolve(dto: BulkRequestDto, user: AuthUser): Promise<Target[]> {
    let keys: string[];
    if (dto.keys !== undefined) keys = [...new Set(dto.keys.map((k) => k.toUpperCase()))];
    else keys = await this.search.keysFor(dto.query ?? '', dto.filterId, user, MAX_BULK + 1);
    if (keys.length === 0) throw ApiError.validation([{ field: 'keys', message: 'Select at least one work item.' }]);
    if (keys.length > MAX_BULK) throw new ApiError(400, 'BULK_TOO_MANY', 'Bulk change handles up to 1,000 work items. Narrow the search.', [{ field: 'keys', message: 'Bulk change handles up to 1,000 work items. Narrow the search.' }]);
    const targets: Target[] = [];
    for (const key of keys) targets.push({ key, item: (await findItem(this.db, key))?.item ?? null });
    return targets;
  }

  // ---------- Checking one item ----------

  private async check(dto: BulkRequestDto, t: Target, user: AuthUser, contexts: Map<number, SpaceContext | null>): Promise<Check> {
    const item = t.item;
    if (!item) return skip('Not found, or you do not have access.');
    if (!contexts.has(item.space_id)) contexts.set(item.space_id, await this.access.forId(item.space_id, user).catch(() => null));
    const ctx = contexts.get(item.space_id);
    if (!ctx) return skip('Not found, or you do not have access.');
    if (ctx.space.archived) return skip('The space is archived.');
    if (item.archived_at !== null && dto.operation !== 'delete') return skip('The work item is archived.');
    const can = (p: Parameters<SpaceContext['permissions']['has']>[0]) => ctx.permissions.has(p);

    switch (dto.operation) {
      case 'status': {
        if (!can('transition_items')) return skip('No permission to move work items.');
        if (item.status_id === dto.statusId) return skip('Already in that status.');
        const option = (await this.transitions.available(item.key, user)).find((o) => o.toStatusId === dto.statusId);
        if (!option) return skip('Transition not allowed.');
        if (option.requiresComment) return skip('This move needs a comment.');
        if (option.missingFields.length) return skip(`A required field is missing: ${option.missingFields.join(', ')}.`);
        return { ok: true, apply: async () => void (await this.transitions.execute(item.key, { transitionId: option.transitionId }, user)) };
      }
      case 'assignee': {
        if (!can('assign_items')) return skip('No permission to assign work items.');
        if (item.assignee_id === (dto.assigneeId ?? null)) return skip('Already assigned that way.');
        if (dto.assigneeId != null && !(await isAssignableMember(this.db, item.space_id, dto.assigneeId))) {
          const person = await this.db.selectFrom('users').select('name').where('id', '=', dto.assigneeId).executeTakeFirst();
          return skip(`${person?.name ?? 'This person'} isn't a member of ${ctx.space.key}.`);
        }
        return { ok: true, apply: async () => void (await this.items.update(item.key, { assigneeId: dto.assigneeId ?? null }, user)) };
      }
      case 'labels': {
        if (!can('edit_items')) return skip('No permission to edit.');
        const row = await this.db.selectFrom('work_items').select('labels').where('id', '=', item.id).executeTakeFirstOrThrow();
        const given = dto.labels ?? [];
        const next = dto.labelMode === 'replace' ? given : dto.labelMode === 'add' ? [...row.labels, ...given] : row.labels.filter((l) => !given.includes(l));
        const clean = [...new Set(next)].sort((a, b) => a.localeCompare(b));
        if (clean.join('\n') === [...row.labels].sort((a, b) => a.localeCompare(b)).join('\n')) return skip('No change.');
        return { ok: true, apply: async () => void (await this.items.update(item.key, { labels: clean }, user)) };
      }
      case 'priority': {
        if (!can('edit_items')) return skip('No permission to edit.');
        const p = await this.db.selectFrom('priorities').select('space_id').where('id', '=', dto.priorityId!).where('deleted_at', 'is', null).executeTakeFirst();
        if (!p || p.space_id !== item.space_id) return skip("That priority isn't in this work item's space.");
        const row = await this.db.selectFrom('work_items').select('priority_id').where('id', '=', item.id).executeTakeFirstOrThrow();
        if (row.priority_id === dto.priorityId) return skip('Already that priority.');
        return { ok: true, apply: async () => void (await this.items.update(item.key, { priorityId: dto.priorityId }, user)) };
      }
      case 'delete': {
        if (!can('delete_items')) return skip('No permission to delete.');
        return { ok: true, apply: () => this.actions.remove(item.key, user) };
      }
      case 'sprint': {
        if (!can('manage_sprints')) return skip('No permission to manage sprints.');
        if (item.level === -1) return skip('A sub-task goes with its parent.');
        if (item.level === 1) return skip('Epics are not placed in sprints.');
        const current = await this.db
          .selectFrom('sprint_items as si')
          .innerJoin('sprints as sp', 'sp.id', 'si.sprint_id')
          .innerJoin('boards as b', 'b.id', 'sp.board_id')
          .select(['sp.id', 'sp.board_id', 'b.space_id'])
          .where('si.work_item_id', '=', item.id)
          .where('si.removed_at', 'is', null)
          .where('sp.deleted_at', 'is', null)
          .where('sp.state', 'in', ['future', 'active'])
          .executeTakeFirst();
        if (dto.sprintId == null) {
          if (!current) return skip('Already in the backlog.');
          if (current.space_id !== item.space_id) return skip("Not in this sprint's space.");
          return { ok: true, apply: async () => void (await this.sprints.moveItems(current.board_id, { keys: [item.key], sprintId: null }, user)) };
        }
        const target = await this.db.selectFrom('sprints as sp').innerJoin('boards as b', 'b.id', 'sp.board_id').select(['sp.id', 'sp.state', 'sp.board_id', 'b.space_id']).where('sp.id', '=', dto.sprintId).where('sp.deleted_at', 'is', null).where('b.deleted_at', 'is', null).executeTakeFirst();
        if (!target) return skip('That sprint does not exist.');
        if (target.state === 'closed') return skip('That sprint is completed.');
        if (target.space_id !== item.space_id) return skip("Not in this sprint's space.");
        if (current?.id === target.id) return skip('Already in this sprint.');
        return { ok: true, apply: async () => void (await this.sprints.moveItems(target.board_id, { keys: [item.key], sprintId: target.id }, user)) };
      }
    }
  }

  // ---------- Preview (step 3, "Confirm") ----------

  async preview(dto: BulkRequestDto, user: AuthUser): Promise<BulkPreviewDto> {
    this.validate(dto);
    const targets = await this.resolve(dto, user);
    const contexts = new Map<number, SpaceContext | null>();
    const changes: BulkItemResultDto[] = [];
    const skipped: BulkItemResultDto[] = [];
    for (const t of targets) {
      const c = await this.check(dto, t, user, contexts);
      const entry = { key: t.key, summary: t.item?.summary ?? '', outcome: c.ok ? ('change' as const) : ('skip' as const), reason: c.ok ? null : c.reason };
      (c.ok ? changes : skipped).push(entry);
    }
    return { total: targets.length, willChange: changes.length, willSkip: skipped.length, items: [...changes, ...skipped] };
  }

  // ---------- Running ----------

  async start(dto: BulkRequestDto, user: AuthUser): Promise<BulkJobDto> {
    this.validate(dto);
    const running = await this.db.selectFrom('bulk_jobs').select('id').where('user_id', '=', user.id).where('status', '=', 'running').executeTakeFirst();
    if (running) throw ApiError.conflict('BULK_BUSY', 'A bulk change of yours is still running. Wait for it to finish.');
    const targets = await this.resolve(dto, user);
    const row = await this.db
      .insertInto('bulk_jobs')
      .values({ user_id: user.id, operation: dto.operation, params: JSON.stringify({ ...dto, keys: undefined, query: undefined }), total: targets.length })
      .returning('id')
      .executeTakeFirstOrThrow();
    // Runs after the response, so the dialog can show progress and may be closed.
    setImmediate(() => void this.run(row.id, dto, targets, user));
    return this.get(row.id, user);
  }

  private async run(jobId: number, dto: BulkRequestDto, targets: Target[], user: AuthUser): Promise<void> {
    const results: BulkResultItemDto[] = [];
    const contexts = new Map<number, SpaceContext | null>();
    const spaces = new Set<number>();
    const touched: string[] = [];
    let changed = 0;
    let skipped = 0;
    let failed = 0;
    try {
      for (const [i, t] of targets.entries()) {
        const summary = t.item?.summary ?? '';
        try {
          // Checked again at the moment of change: the item, or the person's rights, may have moved on since the preview.
          const c = await this.check(dto, t, user, contexts);
          if (!c.ok) {
            skipped++;
            results.push({ key: t.key, summary, outcome: 'skipped', reason: c.reason });
          } else {
            await c.apply();
            changed++;
            results.push({ key: t.key, summary, outcome: 'changed', reason: null });
            touched.push(t.key);
            if (t.item) spaces.add(t.item.space_id);
          }
        } catch (e) {
          const reason = e instanceof ApiError ? e.message : 'Something went wrong.';
          if (e instanceof ApiError && (e.getStatus() === 403 || e.getStatus() === 409)) {
            skipped++;
            results.push({ key: t.key, summary, outcome: 'skipped', reason });
          } else {
            failed++;
            results.push({ key: t.key, summary, outcome: 'failed', reason });
          }
        }
        if ((i + 1) % 10 === 0 || i === targets.length - 1) await this.db.updateTable('bulk_jobs').set({ done: i + 1, changed, skipped, failed }).where('id', '=', jobId).execute();
      }
      await this.db.updateTable('bulk_jobs').set({ status: 'done', done: targets.length, changed, skipped, failed, results: JSON.stringify(results), finished_at: new Date() }).where('id', '=', jobId).execute();
      await this.audit.record({ actorId: user.id, action: 'bulk.edit', entity: 'bulk_job', entityId: jobId, detail: { operation: dto.operation, total: targets.length, changed, skipped, failed } });
      for (const spaceId of spaces) this.live.emit({ spaceId, itemKeys: touched, boardIds: [] });
    } catch (e) {
      await this.db.updateTable('bulk_jobs').set({ status: 'failed', error: e instanceof Error ? e.message : 'Failed', done: results.length, changed, skipped, failed, results: JSON.stringify(results), finished_at: new Date() }).where('id', '=', jobId).execute().catch(() => undefined);
    }
  }

  async get(id: number, user: AuthUser): Promise<BulkJobDto> {
    const row = await this.db.selectFrom('bulk_jobs').selectAll().where('id', '=', id).where('user_id', '=', user.id).executeTakeFirst();
    if (!row) throw ApiError.notFound();
    return {
      id: row.id,
      operation: row.operation as (typeof BULK_OPERATIONS)[number],
      status: row.status as 'running',
      total: row.total,
      done: row.done,
      changed: row.changed,
      skipped: row.skipped,
      failed: row.failed,
      results: (row.results as BulkResultItemDto[] | null) ?? [],
      error: row.error,
      createdAt: iso(row.created_at),
      finishedAt: row.finished_at ? iso(row.finished_at) : null,
    };
  }
}
