import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { AuthUser } from '../auth/auth.types';
import { ApiError } from '../common/api-error';
import { DATABASE, Database } from '../db/database.module';
import { filterVisible } from '../filters/filter-access';
import { canSeeSpace } from '../spaces/space-access.service';
import { SUMMARY_COLUMNS, toSummary } from '../users/users.service';
import { RecentItemListDto, RecentSpaceListDto, StarKind, StarListDto } from './personal.dto';

const RECENT_SPACES = 20;

/** Stars and recents (NV-03, SP-05, SE-01). Everything here is the caller's own and is filtered by what they can see (P-14). */
@Injectable()
export class PersonalService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  // ---------- Stars ----------

  async stars(user: AuthUser): Promise<StarListDto> {
    const spaces = await this.db
      .selectFrom('stars as st')
      .innerJoin('spaces as s', 's.id', 'st.target_id')
      .select(['s.id', 's.name', 's.key', 's.icon'])
      .where('st.user_id', '=', user.id)
      .where('st.kind', '=', 'space')
      .where('s.deleted_at', 'is', null)
      .where(canSeeSpace(sql.ref('s.id'), user))
      .execute();
    const boards = await this.db
      .selectFrom('stars as st')
      .innerJoin('boards as b', 'b.id', 'st.target_id')
      .innerJoin('spaces as s', 's.id', 'b.space_id')
      .select(['b.id', 'b.name', 'b.type', 's.name as space_name', 's.key', 's.icon'])
      .where('st.user_id', '=', user.id)
      .where('st.kind', '=', 'board')
      .where('b.deleted_at', 'is', null)
      .where('s.deleted_at', 'is', null)
      .where(canSeeSpace(sql.ref('s.id'), user))
      .execute();
    const filters = await this.db
      .selectFrom('saved_filters as f')
      .innerJoin('stars as st', (j) => j.onRef('st.target_id', '=', 'f.id').on('st.kind', '=', 'filter').on('st.user_id', '=', user.id))
      .select(['f.id', 'f.name'])
      .where(filterVisible(user))
      .orderBy(sql`lower(f.name)`)
      .execute();
    return {
      items: [
        ...spaces.map((s) => ({ kind: 'space' as const, id: s.id, name: s.name, spaceKey: s.key, spaceName: s.name, spaceIcon: s.icon, boardType: null })),
        ...boards.map((b) => ({ kind: 'board' as const, id: b.id, name: b.name, spaceKey: b.key, spaceName: b.space_name, spaceIcon: b.icon, boardType: b.type as 'scrum' | 'kanban' })),
        ...filters.map((f) => ({ kind: 'filter' as const, id: f.id, name: f.name, spaceKey: null, spaceName: null, spaceIcon: null, boardType: null })),
      ],
    };
  }

  async star(kind: StarKind, id: number, user: AuthUser, on: boolean): Promise<void> {
    if (on) {
      const target =
        kind === 'filter'
          ? await this.db.selectFrom('saved_filters as f').select('f.id').where('f.id', '=', id).where(filterVisible(user)).executeTakeFirst()
          : kind === 'space'
          ? await this.db.selectFrom('spaces as sp').select('sp.id').where('sp.id', '=', id).where('sp.deleted_at', 'is', null).where(canSeeSpace(sql.ref('sp.id'), user)).executeTakeFirst()
          : await this.db.selectFrom('boards as b').select('b.id').where('b.id', '=', id).where('b.deleted_at', 'is', null).where(canSeeSpace(sql.ref('b.space_id'), user)).executeTakeFirst();
      if (!target) throw ApiError.notFound();
      await this.db.insertInto('stars').values({ user_id: user.id, kind, target_id: id }).onConflict((oc) => oc.doNothing()).execute();
    } else {
      await this.db.deleteFrom('stars').where('user_id', '=', user.id).where('kind', '=', kind).where('target_id', '=', id).execute();
    }
  }

  // ---------- Recents ----------

  async recentItems(user: AuthUser, limit: number): Promise<RecentItemListDto> {
    const rows = await this.db
      .selectFrom('recent_items as r')
      .innerJoin('work_items as i', 'i.id', 'r.work_item_id')
      .innerJoin('spaces as s', 's.id', 'i.space_id')
      .innerJoin('work_types as t', 't.id', 'i.type_id')
      .innerJoin('statuses as st', 'st.id', 'i.status_id')
      .leftJoin('priorities as p', 'p.id', 'i.priority_id')
      .select([
        'i.key', 'i.summary', 'i.due_date', 'i.assignee_id', 'r.viewed_at', 's.key as space_key', 's.name as space_name',
        't.id as type_id', 't.name as type_name', 't.icon as type_icon', 't.color as type_color', 't.level as type_level',
        'st.id as status_id', 'st.name as status_name', 'st.category as status_category', 'st.is_final as status_final',
        'p.id as priority_id', 'p.name as priority_name', 'p.icon as priority_icon',
      ])
      .where('r.user_id', '=', user.id)
      .where('i.deleted_at', 'is', null)
      .where('i.archived_at', 'is', null)
      .where(canSeeSpace(sql.ref('i.space_id'), user))
      .orderBy('r.viewed_at', 'desc')
      .limit(limit)
      .execute();
    const ids = [...new Set(rows.flatMap((r) => (r.assignee_id ? [r.assignee_id] : [])))];
    const people = new Map((ids.length ? await this.db.selectFrom('users').select(SUMMARY_COLUMNS).where('id', 'in', ids).execute() : []).map((u) => [u.id, toSummary(u)]));
    return {
      items: rows.map((r) => ({
        key: r.key,
        summary: r.summary,
        spaceKey: r.space_key,
        spaceName: r.space_name,
        workType: { id: r.type_id, name: r.type_name, icon: r.type_icon, color: r.type_color, level: r.type_level },
        status: { id: r.status_id, name: r.status_name, category: r.status_category as 'todo', isFinal: r.status_final },
        priority: r.priority_id ? { id: r.priority_id, name: r.priority_name!, icon: r.priority_icon! } : null,
        assignee: r.assignee_id ? (people.get(r.assignee_id) ?? null) : null,
        dueDate: r.due_date,
        viewedAt: (r.viewed_at as Date).toISOString(),
      })),
    };
  }

  async recordSpaceView(userId: number, spaceId: number): Promise<void> {
    await this.db
      .insertInto('recent_spaces')
      .values({ user_id: userId, space_id: spaceId })
      .onConflict((oc) => oc.columns(['user_id', 'space_id']).doUpdateSet({ viewed_at: sql`now()` }))
      .execute();
    await this.db
      .deleteFrom('recent_spaces')
      .where('user_id', '=', userId)
      .where('space_id', 'not in', (eb) => eb.selectFrom('recent_spaces').select('space_id').where('user_id', '=', userId).orderBy('viewed_at', 'desc').limit(RECENT_SPACES))
      .execute();
  }

  async recentSpaces(user: AuthUser): Promise<RecentSpaceListDto> {
    const rows = await this.db
      .selectFrom('recent_spaces as r')
      .innerJoin('spaces as s', 's.id', 'r.space_id')
      .select(['s.id', 's.key', 's.name', 's.icon', 'r.viewed_at'])
      .where('r.user_id', '=', user.id)
      .where('s.deleted_at', 'is', null)
      .where(canSeeSpace(sql.ref('s.id'), user))
      .orderBy('r.viewed_at', 'desc')
      .execute();
    return { items: rows.map((r) => ({ id: r.id, key: r.key, name: r.name, icon: r.icon, viewedAt: (r.viewed_at as Date).toISOString() })) };
  }
}
