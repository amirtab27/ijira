import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { AuthUser } from '../auth/auth.types';
import { PageInfoDto, decodeCursor, encodeCursor } from '../common/pagination';
import { DATABASE, Database } from '../db/database.module';
import { CustomFieldsService } from '../custom-fields/custom-fields.service';
import type { SpaceContext } from '../spaces/space-access.service';
import { SUMMARY_COLUMNS, toSummary } from '../users/users.service';
import type { UserSummaryDto } from '../users/users.dto';
import {
  ChildItemDto,
  ChildListDto,
  HistoryEntryDto,
  HistoryListDto,
  HistoryQueryDto,
  ItemPermissionsDto,
  ItemProgressDto,
  ItemStatusDto,
  ItemWorkTypeDto,
  WorkItemDto,
} from './work-items.dto';
import type { PageQueryDto } from '../common/pagination';

const iso = (d: unknown) => (d ? (d as Date).toISOString() : null);

export function permissionsOf(context: SpaceContext): ItemPermissionsDto {
  const has = (p: Parameters<Set<string>['has']>[0]) => context.permissions.has(p as never);
  const writable = !context.space.archived;
  return {
    edit: writable && has('edit_items'),
    assign: writable && has('assign_items'),
    transition: writable && has('transition_items'),
    delete: writable && has('delete_items'),
    create: writable && has('create_items'),
    comment: writable && has('manage_own_comments'),
    administer: writable && has('administer_space'),
  };
}

const TYPE_COLUMNS = ['t.id as type_id', 't.name as type_name', 't.icon as type_icon', 't.color as type_color', 't.level as type_level'] as const;
type TypeColumns = { type_id: number; type_name: string; type_icon: string; type_color: string; type_level: number };
const typeDto = (r: TypeColumns): ItemWorkTypeDto => ({ id: r.type_id, name: r.type_name, icon: r.type_icon, color: r.type_color, level: r.type_level });

const STATUS_COLUMNS = ['s.id as status_id', 's.name as status_name', 's.category as status_category', 's.is_final as status_final'] as const;
type StatusColumns = { status_id: number; status_name: string; status_category: string; status_final: boolean };
const statusDto = (r: StatusColumns): ItemStatusDto => ({ id: r.status_id, name: r.status_name, category: r.status_category as ItemStatusDto['category'], isFinal: r.status_final });

/** Builds what the item view and the child table show. */
@Injectable()
export class ItemViewService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly custom: CustomFieldsService,
  ) {}

  async users(ids: (number | null)[], db: Database = this.db): Promise<Map<number, UserSummaryDto>> {
    const wanted = [...new Set(ids.filter((i): i is number => i !== null))];
    if (wanted.length === 0) return new Map();
    const rows = await db.selectFrom('users').select(SUMMARY_COLUMNS).where('id', 'in', wanted).execute();
    return new Map(rows.map((r) => [r.id, toSummary(r)]));
  }

  async view(id: number, user: AuthUser, context: SpaceContext, movedFrom: string | null = null, db: Database = this.db): Promise<WorkItemDto> {
    const r = await db
      .selectFrom('work_items as i')
      .innerJoin('work_types as t', 't.id', 'i.type_id')
      .innerJoin('statuses as s', 's.id', 'i.status_id')
      .innerJoin('spaces as sp', 'sp.id', 'i.space_id')
      .leftJoin('resolutions as r', 'r.id', 'i.resolution_id')
      .leftJoin('priorities as p', 'p.id', 'i.priority_id')
      .selectAll('i')
      .select([...TYPE_COLUMNS, ...STATUS_COLUMNS, 'sp.name as space_name', 'r.name as resolution_name', 'p.name as priority_name', 'p.icon as priority_icon'])
      .where('i.id', '=', id)
      .where('i.deleted_at', 'is', null)
      .executeTakeFirstOrThrow();

    const people = await this.users([r.assignee_id, r.reporter_id, r.archived_by, r.created_by], db);
    const person = (uid: number | null) => (uid === null ? null : (people.get(uid) ?? null));

    const parent = r.parent_id
      ? await db
          .selectFrom('work_items as i')
          .innerJoin('work_types as t', 't.id', 'i.type_id')
          .innerJoin('statuses as s', 's.id', 'i.status_id')
          .select(['i.key', 'i.summary', ...TYPE_COLUMNS, ...STATUS_COLUMNS])
          .where('i.id', '=', r.parent_id)
          .executeTakeFirst()
      : undefined;

    const components = await db
      .selectFrom('item_components as ic')
      .innerJoin('components as c', 'c.id', 'ic.component_id')
      .select(['c.id', 'c.name'])
      .where('ic.work_item_id', '=', id)
      .orderBy(sql`lower(c.name)`)
      .execute();
    const versions = await db
      .selectFrom('item_versions as iv')
      .innerJoin('versions as v', 'v.id', 'iv.version_id')
      .select(['v.id', 'v.name', 'iv.kind'])
      .where('iv.work_item_id', '=', id)
      .orderBy(sql`lower(v.name)`)
      .execute();

    const progress = await this.progress(db, id);
    const sprint = await db
      .selectFrom('sprint_items as si')
      .innerJoin('sprints as sp', 'sp.id', 'si.sprint_id')
      .select(['sp.id', 'sp.name', 'sp.state'])
      .where('si.work_item_id', '=', r.type_level === -1 && r.parent_id !== null ? r.parent_id : id)
      .where('si.removed_at', 'is', null)
      .where('sp.state', 'in', ['future', 'active'])
      .where('sp.deleted_at', 'is', null)
      .executeTakeFirst();
    const watching = await db.selectFrom('watchers').select(sql<number>`count(*)::int`.as('n')).select(sql<boolean>`bool_or(user_id = ${user.id}::int)`.as('mine')).where('work_item_id', '=', id).executeTakeFirstOrThrow();
    const permissions = permissionsOf(context);

    return {
      id: r.id,
      key: r.key,
      movedFrom,
      spaceKey: r.key.slice(0, r.key.lastIndexOf('-')),
      spaceName: r.space_name,
      summary: r.summary,
      description: r.description,
      workType: typeDto(r),
      status: statusDto(r),
      resolution: r.resolution_id && r.resolution_name ? { id: r.resolution_id, name: r.resolution_name } : null,
      priority: r.priority_id && r.priority_name ? { id: r.priority_id, name: r.priority_name, icon: r.priority_icon! } : null,
      assignee: person(r.assignee_id),
      reporter: person(r.reporter_id),
      parent: parent ? { key: parent.key, summary: parent.summary, workType: typeDto(parent), status: statusDto(parent) } : null,
      labels: r.labels,
      components,
      fixVersions: versions.filter((v) => v.kind === 'fix').map(({ id: vid, name }) => ({ id: vid, name })),
      affectsVersions: versions.filter((v) => v.kind === 'affects').map(({ id: vid, name }) => ({ id: vid, name })),
      dueDate: r.due_date,
      startDate: r.start_date,
      storyPoints: r.story_points === null ? null : Number(r.story_points),
      originalEstimateMinutes: r.original_estimate_min,
      remainingEstimateMinutes: r.remaining_estimate_min,
      timeSpentMinutes: r.time_spent_min,
      flagged: r.flagged,
      rank: r.rank,
      sprint: sprint ? { id: sprint.id, name: sprint.name, state: sprint.state as 'future' | 'active' } : null,
      rollup: progress.total > 0 && r.type_level !== 1 ? await this.rollup(db, id) : null,
      customFields: await this.custom.forItem(db, id, r.type_id),
      childProgress: progress,
      watcherCount: watching.n,
      watching: watching.mine ?? false,
      archived: r.archived_at !== null,
      archivedAt: iso(r.archived_at),
      archivedBy: person(r.archived_by),
      permissions: r.archived_at !== null ? { ...permissions, edit: false, assign: false, transition: false, create: permissions.create } : permissions,
      createdAt: iso(r.created_at)!,
      createdBy: person(r.created_by),
      updatedAt: iso(r.updated_at)!,
      resolvedAt: iso(r.resolved_at),
    };
  }

  private async rollup(db: Database, id: number) {
    const row = await db
      .selectFrom('work_items as c')
      .select([
        sql<number>`coalesce(sum(c.original_estimate_min), 0)::int`.as('o'),
        sql<number>`coalesce(sum(c.remaining_estimate_min), 0)::int`.as('r'),
        sql<number>`coalesce(sum(c.time_spent_min), 0)::int`.as('l'),
      ])
      .where((eb) => eb.or([eb('c.id', '=', id), eb('c.parent_id', '=', id)]))
      .where('c.deleted_at', 'is', null)
      .where('c.archived_at', 'is', null)
      .executeTakeFirstOrThrow();
    return { originalMinutes: row.o, remainingMinutes: row.r, loggedMinutes: row.l };
  }

  private async progress(db: Database, parentId: number): Promise<ItemProgressDto> {
    const row = await db
      .selectFrom('work_items as c')
      .innerJoin('statuses as s', 's.id', 'c.status_id')
      .select([sql<number>`count(*)::int`.as('total'), sql<number>`(count(*) FILTER (WHERE s.category = 'done'))::int`.as('done')])
      .where('c.parent_id', '=', parentId)
      .where('c.deleted_at', 'is', null)
      .where('c.archived_at', 'is', null)
      .executeTakeFirstOrThrow();
    return { total: row.total, done: row.done };
  }

  async children(parentId: number, query: PageQueryDto): Promise<ChildListDto> {
    let q = this.db
      .selectFrom('work_items as i')
      .innerJoin('work_types as t', 't.id', 'i.type_id')
      .innerJoin('statuses as s', 's.id', 'i.status_id')
      .leftJoin('priorities as p', 'p.id', 'i.priority_id')
      .select(['i.id', 'i.key', 'i.summary', 'i.rank', 'i.assignee_id', 'i.archived_at', ...TYPE_COLUMNS, ...STATUS_COLUMNS, 'p.id as priority_id', 'p.name as priority_name', 'p.icon as priority_icon'])
      .where('i.parent_id', '=', parentId)
      .where('i.deleted_at', 'is', null)
      .where('i.archived_at', 'is', null);
    if (query.cursor) {
      const { rank, id } = decodeCursor<{ rank: string; id: number }>(query.cursor);
      q = q.where(sql<boolean>`(i.rank, i.id) > (${rank}::text COLLATE "C", ${id}::int)`);
    }
    const rows = await q.orderBy('i.rank').orderBy('i.id').limit(query.limit + 1).execute();
    const page = rows.slice(0, query.limit);
    const people = await this.users(page.map((r) => r.assignee_id));
    const items: ChildItemDto[] = page.map((r) => ({
      id: r.id,
      key: r.key,
      summary: r.summary,
      workType: typeDto(r),
      status: statusDto(r),
      priority: r.priority_id ? { id: r.priority_id, name: r.priority_name!, icon: r.priority_icon! } : null,
      assignee: r.assignee_id ? (people.get(r.assignee_id) ?? null) : null,
      rank: r.rank,
      archived: false,
    }));
    const last = page[page.length - 1];
    const next: PageInfoDto = { nextCursor: rows.length > query.limit ? encodeCursor({ rank: last.rank, id: last.id }) : null };
    return { items, ...next, progress: await this.progress(this.db, parentId) };
  }

  async history(itemId: number, query: HistoryQueryDto): Promise<HistoryListDto> {
    const desc = query.order === 'desc';
    let q = this.db.selectFrom('history').selectAll().where('work_item_id', '=', itemId);
    if (query.cursor) {
      const { id } = decodeCursor<{ id: number }>(query.cursor);
      q = q.where('id', desc ? '<' : '>', id);
    }
    const rows = await q.orderBy('id', desc ? 'desc' : 'asc').limit(query.limit + 1).execute();
    const page = rows.slice(0, query.limit);

    // Users are stored by id, so a person who was anonymised later reads "Former user" here (P-38).
    const userFields = new Set(['assignee', 'reporter']);
    const ids = page.flatMap((r) => [r.user_id, ...(userFields.has(r.field) ? [r.old_value, r.new_value].map((v) => (v === null ? null : Number(v))) : [])]);
    const people = await this.users(ids);
    const names = [...new Set(page.filter((r) => r.field === 'status').flatMap((r) => [r.old_value, r.new_value]).filter((v): v is string => v !== null))];
    const categories = names.length
      ? new Map((await this.db.selectFrom('statuses').select(['name', 'category']).where('name', 'in', names).orderBy('deleted_at', 'desc').execute()).map((s) => [s.name, s.category]))
      : new Map<string, string>();

    const kindOf = (field: string): HistoryEntryDto['kind'] => {
      if (field === 'status' || field === 'resolution') return field;
      if (userFields.has(field)) return 'user';
      if (field === 'original_estimate' || field === 'remaining_estimate' || field === 'work_log') return 'duration';
      if (field === 'due_date' || field === 'start_date') return 'date';
      if (field === 'description') return 'rich_text';
      if (field === 'flagged' || field === 'archived') return 'boolean';
      if (field === 'created') return 'created';
      return 'text';
    };
    const shown = (field: string, value: string | null) => (value !== null && userFields.has(field) ? (people.get(Number(value))?.displayName ?? 'Former user') : value);

    const items: HistoryEntryDto[] = page.map((r) => {
      const kind = kindOf(r.field);
      return {
        id: r.id,
        field: r.field,
        kind,
        oldValue: shown(r.field, r.old_value),
        newValue: shown(r.field, r.new_value),
        oldCategory: kind === 'status' && r.old_value ? ((categories.get(r.old_value) as HistoryEntryDto['oldCategory']) ?? null) : null,
        newCategory: kind === 'status' && r.new_value ? ((categories.get(r.new_value) as HistoryEntryDto['newCategory']) ?? null) : null,
        actor: r.user_id ? (people.get(r.user_id) ?? null) : null,
        changedAt: iso(r.changed_at)!,
      };
    });
    const last = page[page.length - 1];
    return { items, nextCursor: rows.length > query.limit ? encodeCursor({ id: last.id }) : null };
  }
}
