import { RawBuilder, sql } from 'kysely';
import { compileIql, IqlError, parseIql, Query } from '../iql';

/**
 * Board filters are query-language text (BE-9 replaced the Phase 1 subset of PLAN 5.2; stored text needed no change).
 * This file keeps the names the board code already uses.
 */
export const FilterSyntaxError = IqlError;
export type FilterSyntaxError = IqlError;
export type ParsedFilter = Query;

/** The same text for every board without a filter of its own: all of the space's work items. */
export function allItemsFilter(spaceKey: string): string {
  return `space = ${spaceKey} ORDER BY Rank ASC`;
}

/** Syntax, fields, operators and functions; values are checked against the database when a filter is saved. */
export function parseBoardFilter(source: string, _spaceKey: string): ParsedFilter {
  const query = parseIql(source);
  compileIql(query, { uid: 0 });
  return query;
}

/** Every board is limited to its own space, however its filter is written (board-admin.md). SQL over a work_items row aliased `i`. */
export function filterCondition(parsed: ParsedFilter, spaceId: number, currentUserId: number): RawBuilder<boolean> {
  const { condition } = compileIql(parsed, { uid: currentUserId });
  return sql<boolean>`(i.space_id = ${spaceId}::int AND ${condition})`;
}
