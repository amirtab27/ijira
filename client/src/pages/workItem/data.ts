import { useQuery } from '@tanstack/react-query';
import { api, unwrap, type ApiSchemas } from '../../api/client';

export type WorkItem = ApiSchemas['WorkItemDto'];
export type UserSummary = ApiSchemas['UserSummaryDto'];

export const itemKey = (key: string) => ['item', key.toUpperCase()] as const;

export function useWorkItem(key: string) {
  return useQuery({
    queryKey: itemKey(key),
    queryFn: () => unwrap(api.GET('/api/v1/work-items/{key}', { params: { path: { key } } })),
    retry: false,
    refetchInterval: 5000, // N-LIVE until push events arrive
  });
}

/** Priorities, components and versions of a space, for pickers. */
export function useSpaceMeta(spaceKey: string | undefined) {
  const enabled = Boolean(spaceKey);
  const key = spaceKey ?? '';
  const priorities = useQuery({ queryKey: ['space', key, 'priorities'], enabled, retry: false, queryFn: () => unwrap(api.GET('/api/v1/spaces/{key}/priorities', { params: { path: { key } } })) });
  const components = useQuery({ queryKey: ['space', key, 'components'], enabled, retry: false, queryFn: () => unwrap(api.GET('/api/v1/spaces/{key}/components', { params: { path: { key } } })) });
  const versions = useQuery({ queryKey: ['space', key, 'versions'], enabled, retry: false, queryFn: () => unwrap(api.GET('/api/v1/spaces/{key}/versions', { params: { path: { key } } })) });
  const workTypes = useQuery({ queryKey: ['space', key, 'work-types'], enabled, retry: false, queryFn: () => unwrap(api.GET('/api/v1/spaces/{key}/work-types', { params: { path: { key } } })) });
  return { priorities: priorities.data?.items ?? [], components: components.data?.items ?? [], versions: versions.data?.items ?? [], workTypes: workTypes.data?.items ?? [] };
}

export const itemUrl = (key: string) => `/browse/${key}`;
