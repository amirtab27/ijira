import type { SelectOption } from '../components';

/** IANA zone names the browser knows, with UTC always present. */
export function timeZoneNames(): string[] {
  const supported = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf;
  const names = supported ? supported('timeZone') : [];
  return names.includes('UTC') ? names : ['UTC', ...names];
}

export const timeZoneOptions = (current?: string): SelectOption[] => {
  const names = timeZoneNames();
  if (current && !names.includes(current)) names.unshift(current);
  return names.map((name) => ({ value: name, label: name.replace(/_/g, ' ') }));
};

export const browserTimeZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
