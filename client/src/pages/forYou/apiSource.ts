import { api, unwrap, type ApiSchemas } from '../../api/client';
import { PRIORITY_FOR_ICON } from '../spaces/shared';
import { PAGE_SIZE, type ForYouItem, type ForYouList, type ForYouPage, type ForYouSource } from './source';

type Row = ApiSchemas['ForYouItemDto'];

function toItem(r: Row): ForYouItem {
  return {
    key: r.key,
    typeName: r.workType.name,
    typeIcon: r.workType.color as ForYouItem['typeIcon'],
    summary: r.summary,
    spaceName: r.spaceName,
    statusName: r.status.name,
    statusCategory: (r.status.category === 'in_progress' ? 'inProgress' : r.status.category) as ForYouItem['statusCategory'],
    statusFinal: r.status.isFinal,
    priorityName: r.priority?.name ?? '',
    priorityIcon: (r.priority ? PRIORITY_FOR_ICON[r.priority.icon as keyof typeof PRIORITY_FOR_ICON] : 'medium') as ForYouItem['priorityIcon'],
    assignee: r.assignee ? { id: String(r.assignee.id), name: r.assignee.displayName, avatarUrl: r.assignee.avatarUrl, initials: r.assignee.initials, deactivated: !r.assignee.active } : null,
    dueDate: r.dueDate,
    viewedAt: r.viewedAt ?? undefined,
    updatedAt: r.updatedAt,
  };
}

/** The real For you source (BE-7 lists, BE-5 stars). */
export function createApiSource(): ForYouSource {
  const spaceIds = new Map<string, number>();
  return {
    async list(list: ForYouList, cursor: string | null): Promise<ForYouPage> {
      const query = { cursor: cursor ?? undefined, limit: PAGE_SIZE };
      const page = list === 'assigned'
        ? await unwrap(api.GET('/api/v1/for-you/assigned', { params: { query } }))
        : list === 'watching'
          ? await unwrap(api.GET('/api/v1/for-you/watching', { params: { query } }))
          : await unwrap(api.GET('/api/v1/for-you/recent'));
      return { items: page.items.map(toItem), nextCursor: page.nextCursor ?? null };
    },
    async starred() {
      const { items } = await unwrap(api.GET('/api/v1/me/stars'));
      for (const s of items) if (s.kind === 'space') spaceIds.set(s.name, s.id);
      return {
        boards: items.filter((s) => s.kind === 'board').map((s) => ({ id: String(s.id), name: s.name, spaceKey: s.spaceKey, spaceName: s.spaceName })).sort((a, b) => a.name.localeCompare(b.name)),
        spaces: items.filter((s) => s.kind === 'space').map((s) => { spaceIds.set(s.spaceKey, s.id); return { key: s.spaceKey, name: s.name }; }).sort((a, b) => a.name.localeCompare(b.name)),
      };
    },
    async setStar(target, starred) {
      const kind = target.kind;
      const id = target.kind === 'board' ? Number(target.id) : spaceIds.get(target.key);
      if (id === undefined) throw new Error('Unknown space');
      if (starred) await unwrap(api.PUT('/api/v1/me/stars/{kind}/{id}', { params: { path: { kind, id } } }));
      else await unwrap(api.DELETE('/api/v1/me/stars/{kind}/{id}', { params: { path: { kind, id } } }));
    },
  };
}
