import { Inject, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { ApiError } from '../common/api-error';
import { sanitizeRichText } from '../common/sanitize';
import { decodeCursor, encodeCursor } from '../common/pagination';
import { DATABASE, Database } from '../db/database.module';
import { NotificationsService } from '../notifications/notifications.service';
import { SpaceAccess } from '../spaces/space-access.service';
import type { UserSummaryDto } from '../users/users.dto';
import { SUMMARY_COLUMNS, toSummary } from '../users/users.service';
import { CommentDto, CommentListDto, CommentListQueryDto, CreateCommentDto, UpdateCommentDto } from './collaboration.dto';
import { ItemGate } from './item-gate.service';

/** Plain text of rich text, for notification excerpts. */
export function plainText(html: string, max = 300): string {
  const text = html
    .replace(/<\/(p|div|li|h[1-6]|br)>|<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

@Injectable()
export class CommentsService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly gate: ItemGate,
    private readonly access: SpaceAccess,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(key: string, query: CommentListQueryDto, user: AuthUser): Promise<CommentListDto> {
    const { item, context } = await this.gate.open(key, user);
    const desc = query.order === 'desc';
    let q = this.db.selectFrom('comments').selectAll().where('work_item_id', '=', item.id).where('deleted_at', 'is', null);
    if (query.cursor) q = q.where('id', desc ? '<' : '>', decodeCursor<{ id: number }>(query.cursor).id);
    const rows = await q.orderBy('id', desc ? 'desc' : 'asc').limit(query.limit + 1).execute();
    const page = rows.slice(0, query.limit);
    const dtos = await this.toDtos(page, user, context.permissions.has('delete_items') && !context.space.archived, context.permissions.has('manage_own_comments') && !context.space.archived && item.archived_at === null);
    const last = page[page.length - 1];
    return { items: dtos, nextCursor: rows.length > query.limit ? encodeCursor({ id: last.id }) : null };
  }

  async create(key: string, dto: CreateCommentDto, user: AuthUser): Promise<CommentDto> {
    const { item, context } = await this.gate.open(key, user, 'manage_own_comments', true);
    const body = this.cleanBody(dto.body);
    const mentioned = await this.mentionable(this.db, item.space_id, dto.mentionedUserIds ?? []);

    const id = await this.db.transaction().execute(async (trx) => {
      const row = await trx.insertInto('comments').values({ work_item_id: item.id, user_id: user.id, body }).returning('id').executeTakeFirstOrThrow();
      if (mentioned.length) await trx.insertInto('comment_mentions').values(mentioned.map((user_id) => ({ comment_id: row.id, user_id }))).execute();
      // P-36: anyone who comments watches, before the event is sent, so the actor is excluded from it by the usual rule.
      await trx.insertInto('watchers').values({ work_item_id: item.id, user_id: user.id }).onConflict((oc) => oc.doNothing()).execute();
      const excerpt = plainText(body);
      await this.notifications.itemEvent(trx, {
        workItemId: item.id,
        actorId: user.id,
        direct: { userIds: mentioned, event: 'mentioned' },
        watching: { event: 'commented' },
        detail: { commentId: row.id, excerpt },
      });
      await this.audit.record({ actorId: user.id, action: 'comment.create', entity: 'work_item', entityId: item.id, detail: { commentId: row.id } }, trx);
      return row.id;
    });
    return (await this.load(id, user, context.permissions.has('delete_items'), true))!;
  }

  async update(id: number, dto: UpdateCommentDto, user: AuthUser): Promise<CommentDto> {
    const comment = await this.locate(id);
    const { item, context } = await this.gate.open(comment.itemKey, user, 'manage_own_comments', true);
    if (comment.user_id !== user.id) throw ApiError.forbidden('You can only edit your own comments.');
    const body = dto.body === undefined ? undefined : this.cleanBody(dto.body);
    const mentions = dto.mentionedUserIds === undefined ? undefined : await this.mentionable(this.db, item.space_id, dto.mentionedUserIds);

    await this.db.transaction().execute(async (trx) => {
      const before = (await trx.selectFrom('comment_mentions').select('user_id').where('comment_id', '=', id).execute()).map((m) => m.user_id);
      if (body !== undefined && body !== comment.body) await trx.updateTable('comments').set({ body, edited: true }).where('id', '=', id).execute();
      if (mentions !== undefined) {
        await trx.deleteFrom('comment_mentions').where('comment_id', '=', id).execute();
        if (mentions.length) await trx.insertInto('comment_mentions').values(mentions.map((user_id) => ({ comment_id: id, user_id }))).execute();
        const fresh = mentions.filter((m) => !before.includes(m));
        if (fresh.length) {
          await this.notifications.itemEvent(trx, { workItemId: item.id, actorId: user.id, direct: { userIds: fresh, event: 'mentioned' }, detail: { commentId: id, excerpt: plainText(body ?? comment.body) } });
        }
      }
      await this.audit.record({ actorId: user.id, action: 'comment.update', entity: 'work_item', entityId: item.id, detail: { commentId: id } }, trx);
    });
    return (await this.load(id, user, context.permissions.has('delete_items'), true))!;
  }

  /** The author, or whoever may delete work items: the site admin (A-10, P-93). */
  async remove(id: number, user: AuthUser): Promise<void> {
    const comment = await this.locate(id);
    const { item, context } = await this.gate.open(comment.itemKey, user, undefined, true);
    const own = comment.user_id === user.id && context.permissions.has('manage_own_comments');
    if (!own && !context.permissions.has('delete_items')) throw ApiError.forbidden();
    await this.db.transaction().execute(async (trx) => {
      await trx.updateTable('comments').set({ deleted_at: new Date() }).where('id', '=', id).execute();
      await this.audit.record({ actorId: user.id, action: 'comment.delete', entity: 'work_item', entityId: item.id, detail: { commentId: id, author: comment.user_id } }, trx);
    });
  }

  private cleanBody(raw: string): string {
    const body = sanitizeRichText(raw);
    if (!plainText(body, 100000) && !/<img\b/i.test(body)) {
      throw ApiError.validation([{ field: 'body', message: 'Write a comment first.' }]);
    }
    return body;
  }

  private async locate(id: number) {
    const row = await this.db
      .selectFrom('comments as c')
      .innerJoin('work_items as i', 'i.id', 'c.work_item_id')
      .select(['c.id', 'c.user_id', 'c.body', 'i.key as itemKey'])
      .where('c.id', '=', id)
      .where('c.deleted_at', 'is', null)
      .where('i.deleted_at', 'is', null)
      .executeTakeFirst();
    if (!row) throw ApiError.notFound();
    return row;
  }

  /** Active people who can browse the space; anyone else named is a client error, not a silent drop. */
  async mentionable(db: Database, spaceId: number, ids: number[]): Promise<number[]> {
    const wanted = [...new Set(ids)];
    if (wanted.length === 0) return [];
    const ok = await db
      .selectFrom('users as u')
      .select('u.id')
      .where('u.id', 'in', wanted)
      .where('u.active', '=', true)
      .where('u.deleted_at', 'is', null)
      .where((eb) =>
        eb.or([
          eb('u.site_role', '=', 'admin'),
          eb('u.id', 'in', eb.selectFrom('space_members as m').innerJoin('space_permissions as p', (j) => j.onRef('p.space_id', '=', 'm.space_id').onRef('p.role_id', '=', 'm.role_id')).select('m.user_id').where('m.space_id', '=', spaceId).where('p.permission', '=', 'browse_space')),
        ]),
      )
      .execute();
    if (ok.length !== wanted.length) throw ApiError.validation([{ field: 'mentionedUserIds', message: 'Mention active people who can see this space.' }]);
    return wanted;
  }

  private async load(id: number, user: AuthUser, admin: boolean, canComment: boolean): Promise<CommentDto | undefined> {
    const row = await this.db.selectFrom('comments').selectAll().where('id', '=', id).executeTakeFirst();
    return row ? (await this.toDtos([row], user, admin, canComment))[0] : undefined;
  }

  private async toDtos(rows: { id: number; user_id: number; body: string; edited: boolean; created_at: unknown; updated_at: unknown }[], user: AuthUser, admin: boolean, canComment: boolean): Promise<CommentDto[]> {
    if (rows.length === 0) return [];
    const mentions = await this.db.selectFrom('comment_mentions').select(['comment_id', 'user_id']).where('comment_id', 'in', rows.map((r) => r.id)).execute();
    const ids = [...new Set([...rows.map((r) => r.user_id), ...mentions.map((m) => m.user_id)])];
    const people = new Map<number, UserSummaryDto>((await this.db.selectFrom('users').select(SUMMARY_COLUMNS).where('id', 'in', ids).execute()).map((u) => [u.id, toSummary(u)]));
    return rows.map((r) => ({
      id: r.id,
      body: r.body,
      author: people.get(r.user_id) ?? null,
      mentions: mentions.filter((m) => m.comment_id === r.id).flatMap((m) => people.get(m.user_id) ?? []),
      edited: r.edited,
      canEdit: canComment && r.user_id === user.id,
      canDelete: (canComment && r.user_id === user.id) || admin,
      createdAt: (r.created_at as Date).toISOString(),
      updatedAt: (r.updated_at as Date).toISOString(),
    }));
  }
}
