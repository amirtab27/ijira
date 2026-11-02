import { Inject, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { ApiError } from '../common/api-error';
import { DATABASE, Database } from '../db/database.module';
import { SpaceAccess } from '../spaces/space-access.service';
import { SUMMARY_COLUMNS, toSummary } from '../users/users.service';
import { WatcherListDto } from './collaboration.dto';
import { ItemGate } from './item-gate.service';

/** U-WAT, P-36. The creator and commenters join on their own; the assignee does not. Anyone can stop. */
@Injectable()
export class WatchersService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly gate: ItemGate,
    private readonly access: SpaceAccess,
  ) {}

  async list(key: string, user: AuthUser): Promise<WatcherListDto> {
    const { item } = await this.gate.open(key, user);
    return this.read(item.id, user.id);
  }

  /** Watching yourself needs only to see the item; adding another person needs Edit work items. */
  async add(key: string, userId: number | undefined, user: AuthUser): Promise<WatcherListDto> {
    const { item, context } = await this.gate.open(key, user);
    const target = userId ?? user.id;
    if (target !== user.id) {
      this.access.require(context, 'edit_items');
      this.access.requireWritable(context);
      const person = await this.db.selectFrom('users').select(['id', 'site_role']).where('id', '=', target).where('active', '=', true).where('deleted_at', 'is', null).executeTakeFirst();
      const member = person
        ? await this.db.selectFrom('space_members as m').innerJoin('space_permissions as p', (j) => j.onRef('p.space_id', '=', 'm.space_id').onRef('p.role_id', '=', 'm.role_id')).select('m.user_id').where('m.space_id', '=', item.space_id).where('m.user_id', '=', target).where('p.permission', '=', 'browse_space').executeTakeFirst()
        : undefined;
      if (!person || (!member && person.site_role !== 'admin')) throw ApiError.validation([{ field: 'userId', message: 'Choose an active person who can see this space.' }]);
    }
    await this.db.insertInto('watchers').values({ work_item_id: item.id, user_id: target }).onConflict((oc) => oc.doNothing()).execute();
    return this.read(item.id, user.id);
  }

  async remove(key: string, targetId: number, user: AuthUser): Promise<void> {
    const { item, context } = await this.gate.open(key, user);
    if (targetId !== user.id) {
      this.access.require(context, 'edit_items');
      this.access.requireWritable(context);
    }
    await this.db.deleteFrom('watchers').where('work_item_id', '=', item.id).where('user_id', '=', targetId).execute();
  }

  private async read(itemId: number, callerId: number): Promise<WatcherListDto> {
    const rows = await this.db.selectFrom('watchers as w').innerJoin('users as u', 'u.id', 'w.user_id').select(SUMMARY_COLUMNS.map((c) => `u.${c}` as 'u.id')).where('w.work_item_id', '=', itemId).where('u.deleted_at', 'is', null).orderBy('u.name').execute();
    const items = rows.map((r) => toSummary(r as unknown as Parameters<typeof toSummary>[0]));
    return { items, count: items.length, watching: items.some((i) => i.id === callerId) };
  }
}
