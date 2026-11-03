import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api, unwrap } from '../../api/client';
import { DEFAULT_TIME_SETTINGS } from '../../lib/format';

/**
 * The site's hours per day and days per week (TT-01). Durations everywhere read and show "1d" and
 * "1w" by them, so the formatters' shared defaults are updated in place when they load.
 */
export function useTimeSettings(enabled = true) {
  const query = useQuery({ queryKey: ['settings', 'time-tracking'], queryFn: () => unwrap(api.GET('/api/v1/settings/time-tracking')), staleTime: 5 * 60_000, retry: false, enabled });
  useEffect(() => {
    if (query.data) Object.assign(DEFAULT_TIME_SETTINGS, { hoursPerDay: query.data.hoursPerDay, daysPerWeek: query.data.daysPerWeek });
  }, [query.data]);
  return query;
}
