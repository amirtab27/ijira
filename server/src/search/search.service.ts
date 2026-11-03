import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { AuthUser } from '../auth/auth.types';
import { decodeCursor, encodeCursor } from '../common/pagination';
import { DATABASE, Database } from '../db/database.module';
import { FiltersService } from '../filters/filters.service';
import { compileIql } from '../iql/compile';
import { IqlService } from '../iql/iql.service';
import { canSeeSpace, SpaceAccess } from '../spaces/space-access.service';
import { initialsOf, SUMMARY_COLUMNS, toSummary } from '../users/users.service';
import type { UserSummaryDto } from '../users/users.dto';
import { findItem } from '../work-items/item-support';
import {
  ActivityListDto,
  ActivityQueryDto,
  ForYouItemDto,
  ForYouListDto,
  ForYouQueryDto,
  ItemHitDto,
  QuerySearchDto,
  QuerySearchResultDto,
  RecentBoardListDto,
  SearchResultDto,
  SpaceSummaryDto,
} from './search.dto';

const KEY_LIKE = /^[a-z]{2,10}-\d{1,9}$/i;
const like = (text: string) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;
const iso = (d: unknown) => (d as Date).toISOString();

type ItemRow = {
  key: string; summary: string; due_date: string | null; assignee_id: number | null; updated_at: Date; viewed_at?: Date | null;
  space_key: string; space_name: string;
  type_id: number; type_name: string; type_icon: string; type_color: string; type_level: number;
  status_id: number; status_name: string; status_category: string; status_final: boolean;
  priority_id: number | null; priority_name: string | null; priority_icon: string | null;
};

@Injectable()
export class SearchService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly access: SpaceAccess,
    private readonly iql: IqlService,
    private readonly filters: FiltersService,
  ) {}

  private itemBase(user: AuthUser) {
    return this.db
      .selectFrom('work_items as i')
      .innerJoin('spaces as sp', 'sp.id', 'i.space_id')
      .innerJoin('work_types as t', 't.id', 'i.type_id')
      .innerJoin('statuses as s', 's.id', 'i.status_id')
      .leftJoin('priorities as p', 'p.id', 'i.priority_id')
      .where('i.deleted_at', 'is', null)
      .where('i.archived_at', 'is', null)
      .where('sp.deleted_at', 'is', null)
      .where(canSeeSpace(sql.ref('i.space_id'), user));
  }

  private columns() {
    return [
      'i.key', 'i.summary', 'i.due_date', 'i.assignee_id', 'i.updated_at', 'sp.key as space_key', 'sp.name as space_name',
      't.id as type_id', 't.name as type_name', 't.icon as type_icon', 't.color as type_color', 't.level as type_level',
      's.id as status_id', 's.name as status_name', 's.category as status_category', 's.is_final as status_final',
      'p.id as priority_id', 'p.name as priority_name', 'p.icon as priority_icon',
    ] as const;
  }

  private hit(r: ItemRow): ItemHitDto {
    return {
      key: r.key,
      summary: r.summary,
      spaceKey: r.space_key,
      spaceName: r.space_name,
      workType: { id: r.type_id, name: r.type_name, icon: r.type_icon, color: r.type_color, level: r.type_level },
      status: { id: r.status_id, name: r.status_name, category: r.status_category as 'todo', isFinal: r.status_final },
    };
  }

  // ---------- Global search (SE-01, P-14, P-45) ----------

  async search(q: string, user: AuthUser): Promise<SearchResultDto> {
    const text = q.trim();
    if (!text) return { keyJump: null, items: [], spaces: [], boards: [], people: [] };
    const pattern = like(text);

    // Key jump: PTB-60 in any case, or a key the item used to have. A key the caller cannot see gives nothing.
    let keyJump: ItemHitDto | null = null;
    if (KEY_LIKE.test(text)) {
      const found = await findItem(this.db, text);
      if (found) {
        const row = await this.itemBase(user).select(this.columns()).where('i.id', '=', found.item.id).executeTakeFirst();
        if (row) keyJump = this.hit(row as ItemRow);
      }
    }

    const rows = await this.itemBase(user)
      .leftJoin('recent_items as r', (j) => j.onRef('r.work_item_id', '=', 'i.id').on('r.user_id', '=', user.id))
      .select(this.columns())
      .select(sql<number>`CASE WHEN i.search @@ websearch_to_tsquery('english', ${text}) THEN ts_rank(i.search, websearch_to_tsquery('english', ${text})) ELSE 0 END`.as('rank'))
      .where((eb) =>
        eb.or([
          eb('i.key', 'ilike', `${text.replace(/[\\%_]/g, '\\$&')}%`),
          eb('i.summary', 'ilike', pattern),
          sql<boolean>`i.search @@ websearch_to_tsquery('english', ${text})`,
          sql<boolean>`regexp_replace(coalesce(i.description, ''), '<[^>]+>', ' ', 'g') ILIKE ${pattern}`,
        ]),
      )
      .orderBy(sql`r.viewed_at DESC NULLS LAST`)
      .orderBy(sql`rank DESC`)
      .orderBy(sql`(i.key ILIKE ${text})`, 'desc')
      .orderBy('i.updated_at', 'desc')
      .limit(7)
      .execute();
    const items = rows.filter((r) => r.key !== keyJump?.key).slice(0, 6).map((r) => this.hit(r as ItemRow));

    const spaces = await this.db
      .selectFrom('spaces as s')
      .select(['s.id', 's.key', 's.name', 's.icon'])
      .where('s.deleted_at', 'is', null)
      .where('s.archived_at', 'is', null)
      .where(canSeeSpace(sql.ref('s.id'), user))
      .where((eb) => eb.or([eb('s.name', 'ilike', pattern), eb('s.key', 'ilike', pattern)]))
      .orderBy(sql`lower(s.name)`)
      .limit(3)
      .execute();

    const boards = await this.db
      .selectFrom('boards as b')
      .innerJoin('spaces as s', 's.id', 'b.space_id')
      .select(['b.id', 'b.name', 'b.type', 's.key', 's.name as space_name'])
      .where('b.deleted_at', 'is', null)
      .where('s.deleted_at', 'is', null)
      .where('s.archived_at', 'is', null)
      .where(canSeeSpace(sql.ref('s.id'), user))
      .where('b.name', 'ilike', pattern)
      .orderBy(sql`lower(b.name)`)
      .limit(3)
      .execute();

    const people = await this.db
      .selectFrom('users')
      .select(['id', 'name', 'email', 'time_zone', 'avatar'])
      .where('active', '=', true)
      .where('deleted_at', 'is', null)
      .where((eb) => eb.or([eb('name', 'ilike', pattern), eb('username', 'ilike', pattern), eb('email', 'ilike', pattern)]))
      .orderBy(sql`lower(name)`)
      .limit(3)
      .execute();

    return {
      keyJump,
      items,
      spaces: spaces.map((s) => ({ id: s.id, key: s.key, name: s.name, icon: s.icon })),
      boards: boards.map((b) => ({ id: b.id, name: b.name, type: b.type as 'kanban', spaceKey: b.key, spaceName: b.space_name })),
      people: people.map((p) => ({ id: p.id, displayName: p.name, email: p.email!, timeZone: p.time_zone, avatarUrl: p.avatar, initials: initialsOf(p.name) })),
    };
  }

  async recentBoards(user: AuthUser): Promise<RecentBoardListDto> {
    const rows = await this.db
      .selectFrom('recent_boards as r')
      .innerJoin('boards as b', 'b.id', 'r.board_id')
      .innerJoin('spaces as s', 's.id', 'b.space_id')
      .select(['b.id', 'b.name', 'b.type', 's.key', 's.name as space_name', 'r.viewed_at'])
      .where('r.user_id', '=', user.id)
      .where('b.deleted_at', 'is', null)
      .where('s.deleted_at', 'is', null)
      .where(canSeeSpace(sql.ref('s.id'), user))
      .orderBy('r.viewed_at', 'desc')
      .limit(20)
      .execute();
    return { items: rows.map((r) => ({ id: r.id, name: r.name, type: r.type as 'kanban', spaceKey: r.key, spaceName: r.space_name, viewedAt: iso(r.viewed_at) })) };
  }

  // ---------- Query search (SE-02, SE-03) ----------

  /**
   * Runs query text or a saved filter with the caller's own permissions: archived and deleted items and spaces they cannot
   * see are always out, however the query is written (P-14). BE-14 adds columns, inline edit and export on top.
   */
  async query(dto: QuerySearchDto, user: AuthUser): Promise<QuerySearchResultDto> {
    const text = dto.filterId != null ? (await this.filters.visible(dto.filterId, user)).query : (dto.query ?? '');
    await this.iql.assertValid(text, user);
    const { condition, order } = compileIql(text, { uid: user.id });
    const total = Number((await this.itemBase(user).where(condition).select(sql<number>`count(*)`.as('n')).executeTakeFirstOrThrow()).n);
    let q = this.itemBase(user).where(condition).select(this.columns()).select('i.id as item_id');
    for (const o of order.length ? order : [sql`i.updated_at DESC`]) q = q.orderBy(o);
    const rows = await q.orderBy('i.id', 'desc').limit(dto.limit).offset(dto.offset).execute();
    return { total, items: await this.forYou(rows as unknown as ItemRow[]), query: text };
  }

  // ---------- For you (NV-03, P-34) ----------

  private async forYou(rows: ItemRow[]): Promise<ForYouItemDto[]> {
    const ids = [...new Set(rows.flatMap((r) => (r.assignee_id ? [r.assignee_id] : [])))];
    const people = new Map<number, UserSummaryDto>((ids.length ? await this.db.selectFrom('users').select(SUMMARY_COLUMNS).where('id', 'in', ids).execute() : []).map((u) => [u.id, toSummary(u)]));
    return rows.map((r) => ({
      ...this.hit(r),
      priority: r.priority_id ? { id: r.priority_id, name: r.priority_name!, icon: r.priority_icon! } : null,
      assignee: r.assignee_id ? (people.get(r.assignee_id) ?? null) : null,
      dueDate: r.due_date,
      updatedAt: iso(r.updated_at),
      viewedAt: r.viewed_at ? iso(r.viewed_at) : null,
    }));
  }

  /** Assigned to the caller and not in a final status (P-34): due date soonest first, undated last, then latest update. */
  async assigned(query: ForYouQueryDto, user: AuthUser): Promise<ForYouListDto> {
    let q = this.itemBase(user).select(this.columns()).where('i.assignee_id', '=', user.id).where('s.is_final', '=', false);
    if (query.cursor) {
      const c = decodeCursor<{ due: string | null; at: string; id: number }>(query.cursor);
      q = q.where(sql<boolean>`(i.due_date IS NULL, i.due_date, -extract(epoch FROM i.updated_at), i.id) > (${c.due === null}::boolean, ${c.due}::date, -extract(epoch FROM ${c.at}::timestamptz), ${c.id}::int)`);
    }
    const rows = (await q.select('i.id as item_id').orderBy(sql`i.due_date IS NULL`).orderBy('i.due_date').orderBy('i.updated_at', 'desc').orderBy('i.id').limit(query.limit + 1).execute()) as (ItemRow & { item_id: number })[];
    const page = rows.slice(0, query.limit);
    const last = page[page.length - 1];
    return { items: await this.forYou(page), nextCursor: rows.length > query.limit && last ? encodeCursor({ due: last.due_date, at: iso(last.updated_at), id: last.item_id }) : null };
  }

  async watching(query: ForYouQueryDto, user: AuthUser): Promise<ForYouListDto> {
    let q = this.itemBase(user).select(this.columns()).where('i.id', 'in', (eb) => eb.selectFrom('watchers').select('work_item_id').where('user_id', '=', user.id));
    if (query.cursor) {
      const c = decodeCursor<{ at: string; id: number }>(query.cursor);
      q = q.where(sql<boolean>`(i.updated_at, i.id) < (${c.at}::timestamptz, ${c.id}::int)`);
    }
    const rows = (await q.select('i.id as item_id').orderBy('i.updated_at', 'desc').orderBy('i.id', 'desc').limit(query.limit + 1).execute()) as (ItemRow & { item_id: number })[];
    const page = rows.slice(0, query.limit);
    const last = page[page.length - 1];
    return { items: await this.forYou(page), nextCursor: rows.length > query.limit && last ? encodeCursor({ at: iso(last.updated_at), id: last.item_id }) : null };
  }

  async recent(user: AuthUser): Promise<ForYouListDto> {
    const rows = await this.itemBase(user)
      .innerJoin('recent_items as r', (j) => j.onRef('r.work_item_id', '=', 'i.id').on('r.user_id', '=', user.id))
      .select(this.columns())
      .select('r.viewed_at')
      .orderBy('r.viewed_at', 'desc')
      .limit(50)
      .execute();
    return { items: await this.forYou(rows as ItemRow[]), nextCursor: null };
  }

  // ---------- Space summary (U-SUM, P-20, P-48) ----------

  async summary(spaceKey: string, user: AuthUser): Promise<SpaceSummaryDto> {
    const { space } = await this.access.browse(spaceKey, user);
    const tz = (await this.db.selectFrom('users').select('time_zone').where('id', '=', user.id).executeTakeFirstOrThrow()).time_zone;
    const live = () => this.db.selectFrom('work_items as i').innerJoin('statuses as s', 's.id', 'i.status_id').where('i.space_id', '=', space.id).where('i.deleted_at', 'is', null).where('i.archived_at', 'is', null);
    const n = sql<number>`count(*)::int`.as('n');

    const tiles = await live()
      .select([
        n,
        sql<number>`(count(*) FILTER (WHERE s.is_final AND i.resolved_at >= now() - interval '7 days'))::int`.as('completed'),
        sql<number>`(count(*) FILTER (WHERE i.updated_at >= now() - interval '7 days'))::int`.as('updated'),
        sql<number>`(count(*) FILTER (WHERE i.created_at >= now() - interval '7 days'))::int`.as('created'),
        sql<number>`(count(*) FILTER (WHERE NOT s.is_final AND i.due_date BETWEEN (now() AT TIME ZONE ${tz})::date AND (now() AT TIME ZONE ${tz})::date + 6))::int`.as('due'),
      ])
      .executeTakeFirstOrThrow();

    const statuses = await live()
      .select(['s.id', 's.name', 's.category', 's.is_final', n])
      .groupBy(['s.id', 's.name', 's.category', 's.is_final'])
      .orderBy(sql`CASE s.category WHEN 'todo' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END`)
      .orderBy('n', 'desc')
      .orderBy('s.id')
      .execute();

    const priorityCounts = await live().select(['i.priority_id', n]).groupBy('i.priority_id').execute();
    const usedPriorities = priorityCounts.flatMap((p) => (p.priority_id ? [p.priority_id] : []));
    const priorities = await this.db
      .selectFrom('priorities')
      .select(['id', 'name', 'icon'])
      .where('space_id', '=', space.id)
      .where((eb) => (usedPriorities.length ? eb.or([eb('deleted_at', 'is', null), eb('id', 'in', usedPriorities)]) : eb('deleted_at', 'is', null)))
      .orderBy('position')
      .execute();
    const countOf = (id: number | null) => priorityCounts.find((p) => p.priority_id === id)?.n ?? 0;

    const types = await live().innerJoin('work_types as t', 't.id', 'i.type_id').select(['t.id', 't.name', 't.icon', 't.color', 't.level', n]).groupBy(['t.id', 't.name', 't.icon', 't.color', 't.level']).orderBy('n', 'desc').orderBy('t.id').execute();

    const open = await live().where('s.is_final', '=', false).select(['i.assignee_id', n]).groupBy('i.assignee_id').execute();
    const assigned = open.filter((o) => o.assignee_id !== null).sort((a, b) => b.n - a.n || a.assignee_id! - b.assignee_id!);
    const top = assigned.slice(0, 10);
    const rest = assigned.slice(10);
    const people = new Map<number, UserSummaryDto>((top.length ? await this.db.selectFrom('users').select(SUMMARY_COLUMNS).where('id', 'in', top.map((t) => t.assignee_id!)).execute() : []).map((u) => [u.id, toSummary(u)]));
    const unassigned = open.find((o) => o.assignee_id === null);

    return {
      total: tiles.n,
      tiles: { completed: tiles.completed, updated: tiles.updated, created: tiles.created, dueSoon: tiles.due },
      statuses: statuses.map((s) => ({ status: { id: s.id, name: s.name, category: s.category as 'todo', isFinal: s.is_final }, count: s.n })),
      priorities: [
        ...priorities.map((p) => ({ priority: { id: p.id, name: p.name, icon: p.icon }, count: countOf(p.id) })),
        ...(countOf(null) ? [{ priority: null, count: countOf(null) }] : []),
      ],
      workTypes: types.map((t) => ({ workType: { id: t.id, name: t.name, icon: t.icon, color: t.color, level: t.level }, count: t.n })),
      workload: [...top.map((t) => ({ assignee: people.get(t.assignee_id!) ?? null, count: t.n })), ...(unassigned ? [{ assignee: null, count: unassigned.n }] : [])],
      otherPeople: rest.length,
      otherCount: rest.reduce((a, r) => a + r.n, 0),
    };
  }

  /** Latest changes in the space: creations, field changes and comments, newest first. */
  async activity(spaceKey: string, query: ActivityQueryDto, user: AuthUser): Promise<ActivityListDto> {
    const { space } = await this.access.browse(spaceKey, user);
    const cursor = query.cursor ? decodeCursor<{ at: string; kind: string; id: number }>(query.cursor) : null;
    const where = cursor ? sql`WHERE (e.at, e.sort_kind, e.id) < (${cursor.at}::timestamptz, ${cursor.kind}::text, ${cursor.id}::int)` : sql``;
    const { rows } = await sql<{ kind: string; sort_kind: string; id: number; at: Date; user_id: number | null; field: string | null; new_value: string | null; key: string; summary: string }>`
      SELECT e.* FROM (
        SELECT CASE WHEN h.field = 'created' THEN 'created' ELSE 'changed' END AS kind, 'h' AS sort_kind, h.id, h.changed_at AS at, h.user_id,
               h.field, h.new_value, i.key, i.summary
        FROM history h JOIN work_items i ON i.id = h.work_item_id
        WHERE i.space_id = ${space.id}::int AND i.deleted_at IS NULL AND i.archived_at IS NULL
        UNION ALL
        SELECT 'commented', 'c', c.id, c.created_at, c.user_id, NULL, NULL, i.key, i.summary
        FROM comments c JOIN work_items i ON i.id = c.work_item_id
        WHERE i.space_id = ${space.id}::int AND i.deleted_at IS NULL AND i.archived_at IS NULL AND c.deleted_at IS NULL
      ) e ${where}
      ORDER BY e.at DESC, e.sort_kind DESC, e.id DESC
      LIMIT ${query.limit + 1}
    `.execute(this.db);
    const page = rows.slice(0, query.limit);
    const ids = [...new Set(page.flatMap((r) => (r.user_id ? [r.user_id] : [])))];
    const people = new Map<number, UserSummaryDto>((ids.length ? await this.db.selectFrom('users').select(SUMMARY_COLUMNS).where('id', 'in', ids).execute() : []).map((u) => [u.id, toSummary(u)]));
    const last = page[page.length - 1];
    return {
      items: page.map((r) => ({
        kind: r.kind as 'created',
        actor: r.user_id ? (people.get(r.user_id) ?? null) : null,
        itemKey: r.key,
        itemSummary: r.summary,
        field: r.kind === 'changed' ? r.field : null,
        newValue: r.kind === 'changed' && ['status', 'priority', 'resolution'].includes(r.field ?? '') ? r.new_value : null,
        at: iso(r.at),
      })),
      nextCursor: rows.length > query.limit && last ? encodeCursor({ at: iso(last.at), kind: last.sort_kind, id: last.id }) : null,
    };
  }
}
