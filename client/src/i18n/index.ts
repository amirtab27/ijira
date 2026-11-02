import en from './en-US.json';

type Plural = { one: string; other: string };
type Keys<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string | Plural ? `${P}${K}` : Keys<T[K], `${P}${K}.`>;
}[keyof T & string];

/** Every string key in the resource file, as a dotted path. */
export type StringKey = Keys<typeof en>;
export type StringVars = Record<string, string | number>;

export const LOCALE = 'en-US';
const pluralRules = new Intl.PluralRules(LOCALE);

/** Looks up a string. A `count` variable selects the plural form of a plural entry. */
export function t(key: StringKey, vars: StringVars = {}): string {
  let node: unknown = en;
  for (const part of key.split('.')) node = (node as Record<string, unknown>)[part];
  const template =
    typeof node === 'string'
      ? node
      : (node as Plural)[pluralRules.select(Number(vars.count ?? 0)) === 'one' ? 'one' : 'other'];
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match,
  );
}
