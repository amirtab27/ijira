import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { ApiError } from '../common/api-error';
import { DATABASE, Database } from '../db/database.module';
import { SUMMARY_COLUMNS, toSummary } from '../users/users.service';
import { ItemGate } from './item-gate.service';
import { recordHistory } from './item-support';
import { CreatePageLinkDto, PageLinkDto, PageLinkListDto, UpdatePageLinkDto } from './page-links.dto';

const duplicate = () => new ApiError(409, 'LINK_EXISTS', 'That page is already linked.', [{ field: 'url', message: 'That page is already linked.' }]);

/** IN-03: web pages linked from a work item. */
@Injectable()
export class PageLinksService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly gate: ItemGate,
    private readonly audit: AuditService,
  ) {}

  private host(url: string): string {
    try {
      return new URL(url).host;
    } catch {
      return url;
    }
  }

  /** Same page, whatever the case of the host or a trailing slash. */
  private canonical(url: string): string {
    try {
      const u = new URL(url);
      return `${u.protocol}//${u.host.toLowerCase()}${u.pathname.replace(/\/+$/, '')}${u.search}${u.hash}`;
    } catch {
      return url;
    }
  }

  private async toDtos(rows: { id: number; url: string; title: string | null; created_by: number | null; created_at: Date }[]): Promise<PageLinkDto[]> {
    const ids = [...new Set(rows.flatMap((r) => (r.created_by ? [r.created_by] : [])))];
    const people = new Map((ids.length ? await this.db.selectFrom('users').select(SUMMARY_COLUMNS).where('id', 'in', ids).execute() : []).map((u) => [u.id, toSummary(u)]));
    return rows.map((r) => ({ id: r.id, url: r.url, title: r.title || this.host(r.url), rawTitle: r.title, addedBy: r.created_by ? (people.get(r.created_by) ?? null) : null, createdAt: r.created_at.toISOString() }));
  }

  async list(key: string, user: AuthUser): Promise<PageLinkListDto> {
    const { item } = await this.gate.open(key, user);
    const rows = await this.db.selectFrom('item_page_links').select(['id', 'url', 'title', 'created_by', 'created_at']).where('work_item_id', '=', item.id).where('deleted_at', 'is', null).orderBy('id').execute();
    return { items: await this.toDtos(rows) };
  }

  private async assertNew(db: Database, itemId: number, url: string, exceptId: number | null): Promise<void> {
    const rows = await db.selectFrom('item_page_links').select(['id', 'url']).where('work_item_id', '=', itemId).where('deleted_at', 'is', null).execute();
    if (rows.some((r) => r.id !== exceptId && this.canonical(r.url) === this.canonical(url))) throw duplicate();
  }

  async create(key: string, dto: CreatePageLinkDto, user: AuthUser): Promise<PageLinkDto> {
    const { item } = await this.gate.open(key, user, 'edit_items', true);
    const id = await this.db.transaction().execute(async (trx) => {
      await trx.selectFrom('work_items').select('id').where('id', '=', item.id).forUpdate().executeTakeFirstOrThrow();
      await this.assertNew(trx, item.id, dto.url, null);
      const row = await trx.insertInto('item_page_links').values({ work_item_id: item.id, url: dto.url, title: dto.title?.trim() || null, created_by: user.id }).returning('id').executeTakeFirstOrThrow();
      await recordHistory(trx, item.id, user.id, [{ field: 'page_link', old: null, new: dto.url }]);
      await this.audit.record({ actorId: user.id, action: 'page_link.create', entity: 'work_item', entityId: item.id, detail: { linkId: row.id, url: dto.url } }, trx);
      return row.id;
    });
    return (await this.toDtos(await this.db.selectFrom('item_page_links').select(['id', 'url', 'title', 'created_by', 'created_at']).where('id', '=', id).execute()))[0];
  }

  private async locate(id: number) {
    const row = await this.db
      .selectFrom('item_page_links as l')
      .innerJoin('work_items as i', 'i.id', 'l.work_item_id')
      .select(['l.id', 'l.url', 'l.title', 'i.key as itemKey', 'i.id as itemId'])
      .where('l.id', '=', id)
      .where('l.deleted_at', 'is', null)
      .where('i.deleted_at', 'is', null)
      .executeTakeFirst();
    if (!row) throw ApiError.notFound();
    return row;
  }

  async update(id: number, dto: UpdatePageLinkDto, user: AuthUser): Promise<PageLinkDto> {
    const found = await this.locate(id);
    await this.gate.open(found.itemKey, user, 'edit_items', true);
    await this.db.transaction().execute(async (trx) => {
      const set: Record<string, unknown> = {};
      if (dto.url !== undefined && dto.url !== found.url) {
        await this.assertNew(trx, found.itemId, dto.url, id);
        set.url = dto.url;
      }
      if (dto.title !== undefined) set.title = dto.title?.trim() || null;
      if (Object.keys(set).length === 0) return;
      await trx.updateTable('item_page_links').set(set).where('id', '=', id).execute();
      if (set.url) await recordHistory(trx, found.itemId, user.id, [{ field: 'page_link', old: found.url, new: String(set.url) }]);
      await this.audit.record({ actorId: user.id, action: 'page_link.update', entity: 'work_item', entityId: found.itemId, detail: { linkId: id, fields: Object.keys(set) } }, trx);
    });
    return (await this.toDtos(await this.db.selectFrom('item_page_links').select(['id', 'url', 'title', 'created_by', 'created_at']).where('id', '=', id).execute()))[0];
  }

  async remove(id: number, user: AuthUser): Promise<void> {
    const found = await this.locate(id);
    await this.gate.open(found.itemKey, user, 'edit_items', true);
    await this.db.transaction().execute(async (trx) => {
      await trx.updateTable('item_page_links').set({ deleted_at: sql`now()` }).where('id', '=', id).execute();
      await recordHistory(trx, found.itemId, user.id, [{ field: 'page_link', old: found.url, new: null }]);
      await this.audit.record({ actorId: user.id, action: 'page_link.delete', entity: 'work_item', entityId: found.itemId, detail: { linkId: id } }, trx);
    });
  }
}
