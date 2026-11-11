export type Pos = { line: number; column: number };

/** Thrown for anything wrong with query text, always with the place it went wrong (SE-03). */
export class IqlError extends Error {
  constructor(
    readonly line: number,
    readonly column: number,
    detail: string,
  ) {
    super(`Line ${line}, column ${column}: ${detail}`);
  }
  static at(pos: Pos, detail: string): IqlError {
    return new IqlError(pos.line, pos.column, detail);
  }
}

export type Value =
  | { kind: 'word'; text: string; pos: Pos }
  | { kind: 'string'; text: string; pos: Pos }
  | { kind: 'func'; name: string; args: string[]; pos: Pos };

export type Operator = '=' | '!=' | '~' | '!~' | '>' | '>=' | '<' | '<=' | 'in' | 'not in' | 'is empty' | 'is not empty' | 'was' | 'was not' | 'was in' | 'was not in' | 'changed';

/** The words that narrow WAS and CHANGED (SE-03): who, when, and for CHANGED the old and new value. */
export type HistoryFilter = { from?: Value[]; to?: Value[]; by?: Value[]; after?: Value; before?: Value; on?: Value; during?: [Value, Value] };

export type Condition = { type: 'cond'; field: string; fieldPos: Pos; op: Operator; opPos: Pos; values: Value[]; history?: HistoryFilter };
export type Node = Condition | { type: 'and' | 'or'; left: Node; right: Node } | { type: 'not'; expr: Node };
export type OrderItem = { field: string; pos: Pos; dir: 'asc' | 'desc' };
export type Query = { where: Node | null; order: OrderItem[] };
