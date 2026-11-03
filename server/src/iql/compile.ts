import { RawBuilder, sql } from 'kysely';
import { IqlError, Node, Query } from './ast';
import { compileCondition, Ctx, findField, FieldDef, sortExpression } from './fields';
import { parseIql } from './parser';

export type Compiled = { condition: RawBuilder<boolean>; order: RawBuilder<unknown>[]; query: Query };

/** Walks the tree once: unknown fields, operators and functions are reported with their position. */
export function compileNode(node: Node, ctx: Ctx): RawBuilder<boolean> {
  switch (node.type) {
    case 'and': return sql<boolean>`(${compileNode(node.left, ctx)} AND ${compileNode(node.right, ctx)})`;
    case 'or': return sql<boolean>`(${compileNode(node.left, ctx)} OR ${compileNode(node.right, ctx)})`;
    case 'not': return sql<boolean>`NOT (${compileNode(node.expr, ctx)})`;
    default: return compileCondition(node, findField(node.field, node.fieldPos), ctx);
  }
}

export function orderBy(query: Query): RawBuilder<unknown>[] {
  return query.order.map((o) => {
    const def: FieldDef = findField(o.field, o.pos);
    if (!def.sortable) throw IqlError.at(o.pos, `You can't sort by ${def.name}.`);
    return sql`${sortExpression(def)} ${sql.raw(o.dir === 'desc' ? 'DESC' : 'ASC')} NULLS LAST`;
  });
}

/** Query text to SQL. Never interpolates text: every value is a bound parameter, so a query cannot inject SQL (SE-03). */
export function compileIql(source: string | Query, ctx: Ctx): Compiled {
  const query = typeof source === 'string' ? parseIql(source) : source;
  const condition = query.where ? compileNode(query.where, ctx) : sql<boolean>`true`;
  return { condition, order: orderBy(query), query };
}

/** The values a query names for each field, for checking that they exist (positions kept). */
export function conditions(node: Node | null): Extract<Node, { type: 'cond' }>[] {
  if (!node) return [];
  if (node.type === 'cond') return [node];
  if (node.type === 'not') return conditions(node.expr);
  return [...conditions(node.left), ...conditions(node.right)];
}
