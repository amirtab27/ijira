import { useQuery } from '@tanstack/react-query';
import { api, unwrap, type ApiSchemas } from '../../api/client';
import type { Board } from '../board/data';

export type Meta = ApiSchemas['ReportMetaDto'];

export const reportSummaryKey = (boardId: number) => ['reports', boardId, 'summary'] as const;
export function useReportSummary(boardId: number) {
  return useQuery({ queryKey: reportSummaryKey(boardId), queryFn: () => unwrap(api.GET('/api/v1/boards/{id}/reports', { params: { path: { id: boardId } } })), retry: false });
}

/** Active sprints first (all of them, SC-09), then completed ones newest first. Future sprints aren't reported on. */
export function useReportSprints(boardId: number, enabled: boolean) {
  return useQuery({
    queryKey: ['reports', boardId, 'sprints'], enabled, retry: false,
    queryFn: async () => {
      const all: ApiSchemas['SprintDto'][] = [];
      let cursor: string | undefined;
      for (let i = 0; i < 5; i += 1) {
        const page = await unwrap(api.GET('/api/v1/boards/{id}/sprints', { params: { path: { id: boardId }, query: { limit: 50, cursor } } }));
        all.push(...page.items);
        cursor = page.nextCursor ?? undefined;
        if (!cursor) break;
      }
      const active = all.filter((s) => s.state === 'active').sort((a, b) => (a.endDate ?? '').localeCompare(b.endDate ?? ''));
      const closed = all.filter((s) => s.state === 'closed').sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''));
      return [...active, ...closed];
    },
  });
}

export function useSpaceVersions(spaceKey: string) {
  return useQuery({
    queryKey: ['reports', 'versions', spaceKey], retry: false,
    queryFn: async () => {
      const list = (await unwrap(api.GET('/api/v1/spaces/{key}/versions', { params: { path: { key: spaceKey } } }))).items;
      const unreleased = list.filter((v) => v.status === 'unreleased').sort((a, b) => (a.releaseDate ?? '9999').localeCompare(b.releaseDate ?? '9999'));
      const other = list.filter((v) => v.status !== 'unreleased').sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''));
      return [...unreleased, ...other];
    },
  });
}

export function useSpaceEpics(spaceKey: string) {
  return useQuery({
    queryKey: ['reports', 'epics', spaceKey], retry: false,
    queryFn: async () => (await unwrap(api.POST('/api/v1/work-items/search', { body: { query: `space = "${spaceKey}" AND type = Epic ORDER BY key ASC`, limit: 100, offset: 0 } }))).items,
  });
}

/** The last column holds a status that isn't final: reports don't count it as done (charts.md 1). */
export function nonFinalLastStatus(board: Board): string | null {
  const last = board.columns[board.columns.length - 1];
  if (!last) return null;
  const open = last.statuses.find((s) => !s.isFinal);
  return open ? open.name : null;
}
