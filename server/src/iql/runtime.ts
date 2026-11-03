import { DEFAULT_TIME, TimeSettings } from '../common/duration';

export type CustomFieldType = 'text' | 'paragraph' | 'number' | 'date' | 'datetime' | 'select' | 'multiselect' | 'checkbox' | 'user' | 'url' | 'labels';
export type CustomFieldDef = { id: number; name: string; type: CustomFieldType };

/**
 * What the compiler needs besides the query: the site time settings (so "1d" reads as the admin set it) and the custom field
 * catalog (so a new field is queryable without a release). Services refresh it when either changes; compiling stays synchronous.
 */
export const iqlRuntime: { time: TimeSettings; customFields: CustomFieldDef[] } = { time: { ...DEFAULT_TIME }, customFields: [] };
