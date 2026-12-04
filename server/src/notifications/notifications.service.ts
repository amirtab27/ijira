import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { AuthUser } from '../auth/auth.types';
import { ApiError } from '../common/api-error';
import { decodeCursor, encodeCursor } from '../common/pagination';
import { DATABASE, Database } from '../db/database.module';
import { EmailQueueService } from '../mail/email-queue.service';
import { canSeeSpace } from '../spaces/space-access.service';
import { SUMMARY_COLUMNS, toSummary } from '../users/users.service';
import type { UserSummaryDto } from '../users/users.dto';
import { ListNotificationsQueryDto, NotificationDto, NotificationEvent, NotificationListDto, UnreadCountsDto } from './notifications.dto';

export type ItemEvent = {
  workItemId: number;
  actorId: number;
  /** Aimed at these people: Direct. */
  direct?: { userIds: number[]; event: NotificationEvent };
  /** Watchers who are not already in `direct`: Watching. */
  watching?: { event: NotificationEvent };
  detail?: Record<string, unknown>;
};

/** NT-01, P-05. In-app only. Rows are made in the caller's transaction so they commit with the change. */
@Injectable()
export class NotificationsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly email: EmailQueueService,
  ) {}

  /**
   * Nobody is told about their own action, and nobody gets the same event on both tabs (notification-panel.md section 4).
   * Visibility is checked when reading, so a person who loses access stops seeing the row and the count (P-14).
   */
  async itemEvent(db: Database, e: ItemEvent): Promise<void> {
    const rows: { user_id: number; tab: string; event: string; actor_id: number; work_item_id: number; detail: string | null }[] = [];
    const detail = e.detail ? JSON.stringify(e.detail) : null;
    const told = new Set<number>([e.actorId]);
    for (const userId of new Set(e.direct?.userIds ?? [])) {
      if (told.has(userId)) continue;
      told.add(userId);
      rows.push({ user_id: userId, tab: 'direct', event: e.direct!.event, actor_id: e.actorId, work_item_id: e.workItemId, detail });
    }
    if (e.watching) {
      const watchers = await db.selectFrom('watchers as w').innerJoin('users as u', 'u.id', 'w.user_id').select('w.user_id').where('w.work_item_id', '=', e.workItemId).where('u.active', '=', true).execute();
      for (const { user_id } of watchers) {
        if (told.has(user_id)) continue;
        told.add(user_id);
        rows.push({ user_id, tab: 'watching', event: e.watching.event, actor_id: e.actorId, work_item_id: e.workItemId, detail });
      }
    }
    if (rows.length) await db.insertInto('notifications').values(rows).execute();
    // The same recipients may also be emailed, for the events that send mail (BE-18); the queue applies its own rules.
    if (e.direct && rows.length) await this.email.raise(db, { userIds: rows.filter((r) => r.tab === 'direct').map((r) => r.user_id), actorId: e.actorId, event: e.direct.event, workItemId: e.workItemId, detail: e.detail });
  }

  private visible(user: AuthUser) {
    return sql<boolean>`(n.work_item_id IS NULL OR EXISTS (
      SELECT 1 FROM work_items wi WHERE wi.id = n.work_item_id AND wi.deleted_at IS NULL AND ${canSeeSpace(sql.ref('wi.space_id'), user)}))`;
  }

  async counts(user: AuthUser): Promise<UnreadCountsDto> {
    const row = await this.db
      .selectFrom('notifications as n')
      .select([
        sql<number>`(count(*) FILTER (WHERE n.tab = 'direct'))::int`.as('direct'),
        sql<number>`(count(*) FILTER (WHERE n.tab = 'watching'))::int`.as('watching'),
      ])
      .where('n.user_id', '=', user.id)
      .where('n.read_at', 'is', null)
      .where(this.visible(user))
      .executeTakeFirstOrThrow();
    return { direct: row.direct, watching: row.watching, total: row.direct + row.watching };
  }

  async list(query: ListNotificationsQueryDto, user: AuthUser): Promise<NotificationListDto> {
    let q = this.db
      .selectFrom('notifications as n')
      .leftJoin('work_items as wi', 'wi.id', 'n.work_item_id')
      .leftJoin('work_types as t', 't.id', 'wi.type_id')
      .select(['n.id', 'n.tab', 'n.event', 'n.actor_id', 'n.detail', 'n.read_at', 'n.created_at', 'wi.key', 'wi.summary', 't.icon as type_icon', 't.color as type_color', 't.name as type_name'])
      .where('n.user_id', '=', user.id)
      .where('n.tab', '=', query.tab)
      .where(this.visible(user));
    if (query.unreadOnly) q = q.where('n.read_at', 'is', null);
    if (query.cursor) q = q.where('n.id', '<', decodeCursor<{ id: number }>(query.cursor).id);
    const rows = await q.orderBy('n.id', 'desc').limit(query.limit + 1).execute();
    const page = rows.slice(0, query.limit);

    const detailOf = (r: (typeof page)[number]) => (r.detail ?? {}) as { excerpt?: string; commentId?: number; status?: string; assigneeId?: number | null; fields?: string[]; minutes?: number };
    const ids = [...page.map((r) => r.actor_id), ...page.map((r) => detailOf(r).assigneeId ?? null)].filter((i): i is number => typeof i === 'number');
    const people = new Map<number, UserSummaryDto>();
    if (ids.length) for (const u of await this.db.selectFrom('users').select(SUMMARY_COLUMNS).where('id', 'in', [...new Set(ids)]).execute()) people.set(u.id, toSummary(u));

    const items: NotificationDto[] = page.map((r) => {
      const d = detailOf(r);
      return {
        id: r.id,
        tab: r.tab as NotificationDto['tab'],
        event: r.event as NotificationEvent,
        actor: r.actor_id ? (people.get(r.actor_id) ?? null) : null,
        workItem: r.key ? { key: r.key, summary: r.summary!, workType: { name: r.type_name!, icon: r.type_icon!, color: r.type_color! } } : null,
        excerpt: d.excerpt ?? null,
        commentId: d.commentId ?? null,
        status: d.status ?? null,
        assignee: d.assigneeId ? (people.get(d.assigneeId) ?? null) : null,
        fields: d.fields ?? [],
        minutes: d.minutes ?? null,
        read: r.read_at !== null,
        createdAt: (r.created_at as Date).toISOString(),
      };
    });
    const last = page[page.length - 1];
    return { items, nextCursor: rows.length > query.limit ? encodeCursor({ id: last.id }) : null };
  }

  async markRead(id: number, user: AuthUser): Promise<void> {
    const done = await this.db
      .updateTable('notifications')
      .set({ read_at: sql`coalesce(read_at, now())` })
      .where('id', '=', id)
      .where('user_id', '=', user.id)
      .returning('id')
      .executeTakeFirst();
    if (!done) throw ApiError.notFound();
  }

  async markAllRead(user: AuthUser): Promise<void> {
    await this.db.updateTable('notifications').set({ read_at: sql`now()` }).where('user_id', '=', user.id).where('read_at', 'is', null).execute();
  }
}
