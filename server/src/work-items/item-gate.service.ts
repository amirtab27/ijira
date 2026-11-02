import { Inject, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { ApiError } from '../common/api-error';
import { DATABASE, Database } from '../db/database.module';
import type { Permission } from '../spaces/permissions';
import { SpaceAccess, SpaceContext } from '../spaces/space-access.service';
import { findItem, ItemRow } from './item-support';

/** Finds the item behind a key and checks the caller may do what the route does with it. */
@Injectable()
export class ItemGate {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly access: SpaceAccess,
  ) {}

  /** Reading needs only Browse space. Writing also needs `permission`, a writable space and an item that is not archived (P-43). */
  async open(rawKey: string, user: AuthUser, permission?: Permission, writes = false): Promise<{ item: ItemRow; context: SpaceContext }> {
    const found = await findItem(this.db, rawKey);
    if (!found) throw ApiError.notFound();
    const context = await this.access.forId(found.item.space_id, user);
    if (permission) this.access.require(context, permission);
    if (writes) {
      this.access.requireWritable(context);
      if (found.item.archived_at !== null) throw ApiError.conflict('ITEM_ARCHIVED', 'This work item is archived. Restore it to change it.');
    }
    return { item: found.item, context };
  }
}
