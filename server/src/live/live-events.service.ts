import { Inject, Injectable, MessageEvent } from '@nestjs/common';
import { Observable, Subject, bufferTime, filter, interval, map, merge } from 'rxjs';
import { DATABASE, Database } from '../db/database.module';
import { findItem } from '../work-items/item-support';

export type SpaceChange = { spaceId: number; itemKeys: string[]; boardIds: number[]; kinds?: string[] };

/**
 * N-LIVE. A change to anything in a space tells that space's open pages to reload what they show. Single process, which
 * is right for one server; a second server would need a shared bus (note for hosting, P-11).
 */
@Injectable()
export class LiveEvents {
  private readonly changes = new Subject<SpaceChange>();

  constructor(@Inject(DATABASE) private readonly db: Database) {}

  emit(change: SpaceChange): void {
    this.changes.next(change);
  }

  /** Changes in one space, gathered over half a second so a burst of edits is one message. */
  changesIn(spaceId: number, windowMs = 400): Observable<SpaceChange> {
    return this.changes.pipe(
      filter((c) => c.spaceId === spaceId),
      bufferTime(windowMs),
      filter((batch) => batch.length > 0),
      map((batch) => ({
        spaceId,
        itemKeys: [...new Set(batch.flatMap((c) => c.itemKeys))],
        boardIds: [...new Set(batch.flatMap((c) => c.boardIds))],
      })),
    );
  }

  /** The server-sent event stream of a space. A heartbeat keeps proxies from closing a quiet connection. */
  stream(spaceId: number, windowMs = 400, heartbeatMs = 25_000): Observable<MessageEvent> {
    const changes = this.changesIn(spaceId, windowMs).pipe(map((c): MessageEvent => ({ type: 'changed', data: { itemKeys: c.itemKeys, boardIds: c.boardIds, at: new Date().toISOString() } })));
    const beats = interval(heartbeatMs).pipe(map((): MessageEvent => ({ type: 'heartbeat', data: {} })));
    return merge(changes, beats);
  }

  /** Works out which space a successful write touched, from the route and the response. */
  async fromRequest(route: string, params: Record<string, string>, responseBody: unknown): Promise<void> {
    try {
      const itemKeys = new Set<string>();
      const boardIds = new Set<number>();
      let spaceId: number | null = null;
      const bodyKey = (responseBody as { key?: unknown } | undefined)?.key;
      if (typeof bodyKey === 'string') itemKeys.add(bodyKey);

      if (route.includes('/spaces/:spaceKey/') || route.includes('/spaces/:key')) {
        const key = (params.spaceKey ?? params.key ?? '').toUpperCase();
        spaceId = (await this.db.selectFrom('spaces').select('id').where('key', '=', key).executeTakeFirst())?.id ?? null;
      } else if (route.includes('/work-items/:key')) {
        const found = await findItem(this.db, params.key);
        if (found) {
          spaceId = found.item.space_id;
          itemKeys.add(found.item.key);
        }
        itemKeys.add(params.key.toUpperCase());
      } else if (route.includes('/boards/:id')) {
        const b = await this.db.selectFrom('boards').select('space_id').where('id', '=', Number(params.id)).executeTakeFirst();
        spaceId = b?.space_id ?? null;
        boardIds.add(Number(params.id));
      } else if (route.includes('/sprints/:id')) {
        spaceId = (await this.db.selectFrom('sprints as sp').innerJoin('boards as b', 'b.id', 'sp.board_id').select('b.space_id').where('sp.id', '=', Number(params.id)).executeTakeFirst())?.space_id ?? null;
        const b = await this.db.selectFrom('sprints').select('board_id').where('id', '=', Number(params.id)).executeTakeFirst();
        if (b) boardIds.add(b.board_id);
      } else if (route.includes('/worklogs/:id')) {
        spaceId = (await this.db.selectFrom('worklogs as w').innerJoin('work_items as i', 'i.id', 'w.work_item_id').select('i.space_id').where('w.id', '=', Number(params.id)).executeTakeFirst())?.space_id ?? null;
      } else if (route.includes('/page-links/:id')) {
        spaceId = (await this.db.selectFrom('item_page_links as l').innerJoin('work_items as i', 'i.id', 'l.work_item_id').select('i.space_id').where('l.id', '=', Number(params.id)).executeTakeFirst())?.space_id ?? null;
      } else if (route.includes('/comments/:id')) {
        spaceId = (await this.db.selectFrom('comments as c').innerJoin('work_items as i', 'i.id', 'c.work_item_id').select(['i.space_id', 'i.key']).where('c.id', '=', Number(params.id)).executeTakeFirst())?.space_id ?? null;
      } else if (route.includes('/attachments/:id')) {
        spaceId = (await this.db.selectFrom('attachments as a').innerJoin('work_items as i', 'i.id', 'a.work_item_id').select('i.space_id').where('a.id', '=', Number(params.id)).executeTakeFirst())?.space_id ?? null;
      }
      if (spaceId !== null) this.emit({ spaceId, itemKeys: [...itemKeys], boardIds: [...boardIds] });
    } catch {
      // A failed lookup must never fail the request that already succeeded.
    }
  }
}
