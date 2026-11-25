import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap, type ApiSchemas } from '../../api/client';

export type Dashboard = ApiSchemas['DashboardDto'];
export type DashboardSummary = ApiSchemas['DashboardSummaryDto'];
export type Gadget = ApiSchemas['GadgetDto'];
export type Layout = ApiSchemas['DashboardLayout'];
export type GadgetType = ApiSchemas['GadgetType'];

export const LAYOUTS: Layout[] = ['two_equal', 'one', 'two_wide_left', 'two_wide_right', 'three'];
export const columnsOf = (layout: Layout): number => (layout === 'one' ? 1 : layout === 'three' ? 3 : 2);
/** Column widths as grid fractions (dashboards.md 3.3). */
export const TEMPLATE: Record<Layout, string> = { one: '1fr', two_equal: '1fr 1fr', two_wide_left: '2fr 1fr', two_wide_right: '1fr 2fr', three: '1fr 1fr 1fr' };

export const dashboardsKey = ['dashboards'] as const;

export function useDashboardList(scope: 'mine' | 'shared', search: string, enabled = true) {
  return useInfiniteQuery({
    queryKey: [...dashboardsKey, 'list', scope, search], enabled, initialPageParam: undefined as string | undefined, retry: false,
    queryFn: ({ pageParam }) => unwrap(api.GET('/api/v1/dashboards', { params: { query: { scope, sort: 'name', search: search || undefined, cursor: pageParam, limit: 25 } } })),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** The sidebar flyout's two lists, by last viewed (dashboards.md 1). */
export function useDashboardFlyout(enabled: boolean) {
  return useQuery({
    queryKey: [...dashboardsKey, 'flyout'], enabled, staleTime: 0, retry: false,
    queryFn: async () => {
      const [mine, shared] = await Promise.all([
        unwrap(api.GET('/api/v1/dashboards', { params: { query: { scope: 'mine', sort: 'recent', limit: 25 } } })),
        unwrap(api.GET('/api/v1/dashboards', { params: { query: { scope: 'shared', sort: 'recent', limit: 5 } } })),
      ]);
      const own = [...mine.items.filter((d) => d.isDefault), ...mine.items.filter((d) => !d.isDefault)].slice(0, 8);
      return { mine: own, shared: shared.items.slice(0, 5) };
    },
  });
}

export function useDashboard(id: number) {
  return useQuery({ queryKey: [...dashboardsKey, id], retry: false, enabled: Number.isFinite(id), queryFn: () => unwrap(api.GET('/api/v1/dashboards/{id}', { params: { path: { id } } })) });
}

/** The default dashboard For you shows. A missing endpoint or no default both mean none. */
export function useDefaultDashboard() {
  return useQuery({ queryKey: [...dashboardsKey, 'default'], retry: false, staleTime: 30_000, queryFn: async () => (await unwrap(api.GET('/api/v1/me/default-dashboard'))).dashboard ?? null });
}

export function useGadgetCatalogue(enabled: boolean) {
  return useQuery({ queryKey: [...dashboardsKey, 'catalogue'], enabled, retry: false, staleTime: 5 * 60_000, queryFn: () => unwrap(api.GET('/api/v1/gadgets')) });
}

export function useGadgetData(dashboardId: number, gadgetId: number, settingsKey: string, enabled = true) {
  return useQuery({
    queryKey: [...dashboardsKey, dashboardId, 'gadget', gadgetId, settingsKey], enabled, retry: false, refetchOnWindowFocus: false,
    queryFn: () => unwrap(api.GET('/api/v1/dashboards/{id}/gadgets/{gadgetId}/data', { params: { path: { id: dashboardId, gadgetId } } })),
  });
}

export function useInvalidateDashboards() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: dashboardsKey });
}
