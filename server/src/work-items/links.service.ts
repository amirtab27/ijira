import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { ApiError } from '../common/api-error';
import { DATABASE, Database } from '../db/database.module';
import { canSeeSpace, SpaceAccess } from '../spaces/space-access.service';
import { SUMMARY_COLUMNS, toSummary } from '../users/users.service';
import { CreateLinkDto, ItemLinkDto, ItemLinkListDto, LINK_WORDINGS, LinkWording } from './collaboration.dto';
import { ItemGate } from './item-gate.service';
import { findItem, recordHistory } from './item-support';

/** Stored once as source -> target with the forward type; the other end reads it in the inverse wording. */
const FORWARD: Record<LinkWording, { type: 'blocks' | 'relates' | 'duplicates' | 'clones'; forward: boolean }> = {
  blocks: { type: 'blocks', forward: true },
  is_blocked_by: { type: 'blocks', forward: false },
  relates_to: { type: 'relates', forward: true },
  duplicates: { type: 'duplicates', forward: true },
  is_duplicated_by: { type: 'duplicates', forward: false },
  clones: { type: 'clones', forward: true },
  is_cloned_by: { type: 'clones', forward: false },
};
const TEXT: Record<LinkWording, string> = {
  blocks: 'blocks',
  is_blocked_by: 'is blocked by',
  relates_to: 'relates to',
  duplicates: 'duplicates',
  is_duplicated_by: 'is duplicated by',
  clones: 'clones',
  is_cloned_by: 'is cloned by',
};

function wordingFrom(type: string, thisIsSource: boolean): LinkWording {
  switch (type) {
    case 'blocks': return thisIsSource ? 'blocks' : 'is_blocked_by';
    case 'duplicates': return thisIsSource ? 'duplicates' : 'is_duplicated_by';
    case 'clones': return thisIsSource ? 'clones' : 'is_cloned_by';
    default: return 'relates_to';
  }
}

@Injectable()
export class LinksService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly gate: ItemGate,
    private readonly access: SpaceAccess,
    private readonly audit: AuditService,
  ) {}

  async list(key: string, user: AuthUser): Promise<ItemLinkListDto> {
    const { item } = await this.gate.open(key, user);
    const rows = await this.db
      .selectFrom('item_links as l')
      .innerJoin('work_items as o', (j) => j.on(sql<boolean>`o.id = CASE WHEN l.source_id = ${item.id}::int THEN l.target_id ELSE l.source_id END`))
      .innerJoin('work_types as t', 't.id', 'o.type_id')
      .innerJoin('statuses as s', 's.id', 'o.status_id')
      .leftJoin('priorities as p', 'p.id', 'o.priority_id')
      .select([
        'l.id', 'l.type', 'l.source_id', 'o.key', 'o.summary', 'o.assignee_id',
        't.id as type_id', 't.name as type_name', 't.icon as type_icon', 't.color as type_color', 't.level as type_level',
        's.id as status_id', 's.name as status_name', 's.category as status_category', 's.is_final as status_final',
        'p.id as priority_id', 'p.name as priority_name', 'p.icon as priority_icon',
      ])
      .where((eb) => eb.or([eb('l.source_id', '=', item.id), eb('l.target_id', '=', item.id)]))
      .where('o.deleted_at', 'is', null)
      .where(canSeeSpace(sql.ref('o.space_id'), user))
      .execute();
    const ids = [...new Set(rows.flatMap((r) => (r.assignee_id ? [r.assignee_id] : [])))];
    const people = new Map((ids.length ? await this.db.selectFrom('users').select(SUMMARY_COLUMNS).where('id', 'in', ids).execute() : []).map((u) => [u.id, toSummary(u)]));
    const items: ItemLinkDto[] = rows
      .map((r) => ({
        id: r.id,
        wording: wordingFrom(r.type, r.source_id === item.id),
        item: {
          key: r.key,
          summary: r.summary,
          workType: { id: r.type_id, name: r.type_name, icon: r.type_icon, color: r.type_color, level: r.type_level },
          status: { id: r.status_id, name: r.status_name, category: r.status_category as 'todo', isFinal: r.status_final },
          priority: r.priority_id ? { id: r.priority_id, name: r.priority_name!, icon: r.priority_icon! } : null,
          assignee: r.assignee_id ? (people.get(r.assignee_id) ?? null) : null,
        },
      }))
      .sort((a, b) => LINK_WORDINGS.indexOf(a.wording) - LINK_WORDINGS.indexOf(b.wording) || a.item.key.localeCompare(b.item.key, undefined, { numeric: true }));
    return { items };
  }

  async create(key: string, dto: CreateLinkDto, user: AuthUser): Promise<ItemLinkListDto> {
    const { item } = await this.gate.open(key, user, 'edit_items', true);
    const target = await findItem(this.db, dto.targetKey);
    // A target the caller cannot see does not exist for them.
    if (!target || target.item.archived_at !== null) throw ApiError.validation([{ field: 'targetKey', message: 'Choose a work item you can see that is not archived.' }]);
    await this.access.forId(target.item.space_id, user).catch(() => {
      throw ApiError.validation([{ field: 'targetKey', message: 'Choose a work item you can see that is not archived.' }]);
    });
    if (target.item.id === item.id) throw ApiError.validation([{ field: 'targetKey', message: 'A work item cannot link to itself.' }]);

    const { type, forward } = FORWARD[dto.wording];
    const [source, destination] = forward ? [item, target.item] : [target.item, item];
    await this.db.transaction().execute(async (trx) => {
      const exists = await trx
        .selectFrom('item_links')
        .select('id')
        .where('type', '=', type)
        .where((eb) => eb.or([eb.and([eb('source_id', '=', source.id), eb('target_id', '=', destination.id)]), ...(type === 'relates' ? [eb.and([eb('source_id', '=', destination.id), eb('target_id', '=', source.id)])] : [])]))
        .executeTakeFirst();
      if (exists) throw ApiError.conflict('LINK_EXISTS', 'These work items are already linked this way.');
      await trx.insertInto('item_links').values({ source_id: source.id, target_id: destination.id, type, created_by: user.id }).execute();
      // Both items show the link, so both record it.
      await recordHistory(trx, item.id, user.id, [{ field: 'link', old: null, new: `${TEXT[dto.wording]} ${target.item.key}` }]);
      await recordHistory(trx, target.item.id, user.id, [{ field: 'link', old: null, new: `${TEXT[wordingFrom(type, source.id === target.item.id)]} ${item.key}` }]);
      await this.audit.record({ actorId: user.id, action: 'item_link.create', entity: 'work_item', entityId: item.id, detail: { type, source: source.key, target: destination.key } }, trx);
    });
    return this.list(key, user);
  }

  async remove(key: string, linkId: number, user: AuthUser): Promise<void> {
    const { item } = await this.gate.open(key, user, 'edit_items', true);
    await this.db.transaction().execute(async (trx) => {
      const link = await trx.selectFrom('item_links').selectAll().where('id', '=', linkId).where((eb) => eb.or([eb('source_id', '=', item.id), eb('target_id', '=', item.id)])).executeTakeFirst();
      if (!link) throw ApiError.notFound();
      const otherId = link.source_id === item.id ? link.target_id : link.source_id;
      const other = await trx.selectFrom('work_items').select('key').where('id', '=', otherId).executeTakeFirstOrThrow();
      await trx.deleteFrom('item_links').where('id', '=', linkId).execute();
      await recordHistory(trx, item.id, user.id, [{ field: 'link', old: `${TEXT[wordingFrom(link.type, link.source_id === item.id)]} ${other.key}`, new: null }]);
      await recordHistory(trx, otherId, user.id, [{ field: 'link', old: `${TEXT[wordingFrom(link.type, link.source_id === otherId)]} ${item.key}`, new: null }]);
      await this.audit.record({ actorId: user.id, action: 'item_link.delete', entity: 'work_item', entityId: item.id, detail: { linkId, other: other.key } }, trx);
    });
  }
}
