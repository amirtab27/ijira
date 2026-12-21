import { useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap, type ApiSchemas } from '../../api/client';

export type Board = ApiSchemas['BoardDto'];
export type BoardData = ApiSchemas['BoardDataDto'];
export type Card = ApiSchemas['BoardCardDto'];
export type Column = ApiSchemas['BoardDataColumnDto'];

export const boardUrl = (spaceKey: string, id: number) => `/spaces/${spaceKey}/boards/${id}`;

export function useBoard(id: number) {
  return useQuery({ queryKey: ['board', id], queryFn: () => unwrap(api.GET('/api/v1/boards/{id}', { params: { path: { id } } })), retry: false, enabled: Number.isFinite(id) });
}
export function useBoardData(id: number, enabled = true, sprintId?: number) {
  return useQuery({ queryKey: ['board', id, 'data', sprintId ?? null], queryFn: () => unwrap(api.GET('/api/v1/boards/{id}/data', { params: { path: { id }, query: sprintId ? { sprintId } : {} } })), retry: false, enabled: enabled && Number.isFinite(id) });
}

/** N-LIVE: reload when the space reports a change (debounced). No-op where EventSource is missing. */
export function useSpaceEvents(spaceKey: string | undefined): void {
  const queryClient = useQueryClient();
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => {
    if (!spaceKey || typeof EventSource === 'undefined') return undefined;
    const source = new EventSource(`/api/v1/spaces/${spaceKey}/events`);
    source.addEventListener('changed', () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: ['board'] });
        void queryClient.invalidateQueries({ queryKey: ['reports'] });
        void queryClient.invalidateQueries({ queryKey: ['space', spaceKey, 'summary-tab'] });
        void queryClient.invalidateQueries({ queryKey: ['space', spaceKey, 'activity'] });
        void queryClient.invalidateQueries({ queryKey: ['item'] });
        void queryClient.invalidateQueries({ queryKey: ['children'] });
      }, 300);
    });
    return () => { clearTimeout(timer.current); source.close(); };
  }, [spaceKey, queryClient]);
}
