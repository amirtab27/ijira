import { HistoryFilter, IqlError, Node, Operator, OrderItem, Pos, Query, Value } from './ast';

type Token = { kind: 'word' | 'string' | 'punct'; text: string; pos: Pos };

const PUNCT = new Set(['(', ')', ',']);

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let line = 1;
  let column = 1;
  let i = 0;
  const next = () => {
    if (source[i] === '\n') {
      line++;
      column = 1;
    } else column++;
    i++;
  };
  while (i < source.length) {
    const ch = source[i];
    if (/\s/.test(ch)) {
      next();
      continue;
    }
    const pos = { line, column };
    if (ch === '"' || ch === "'") {
      next();
      let text = '';
      while (i < source.length && source[i] !== ch) {
        if (source[i] === '\\' && i + 1 < source.length) next();
        text += source[i];
        next();
      }
      if (i >= source.length) throw IqlError.at(pos, 'the quote is never closed.');
      next();
      tokens.push({ kind: 'string', text, pos });
    } else if (PUNCT.has(ch)) {
      tokens.push({ kind: 'punct', text: ch, pos });
      next();
    } else if ('=!~<>'.includes(ch)) {
      let text = ch;
      next();
      if (source[i] === '=' && (ch === '!' || ch === '<' || ch === '>')) {
        text += '=';
        next();
      } else if (source[i] === '~' && ch === '!') {
        text += '~';
        next();
      }
      if (text === '!') throw IqlError.at(pos, 'expected != or !~ here.');
      tokens.push({ kind: 'punct', text, pos });
    } else {
      let text = '';
      while (i < source.length && !/[\s(),"'=!~<>]/.test(source[i])) {
        text += source[i];
        next();
      }
      tokens.push({ kind: 'word', text, pos });
    }
  }
  return tokens;
}

const OPERATORS = new Set(['=', '!=', '~', '!~', '>', '>=', '<', '<=']);

export function parseIql(source: string): Query {
  const tokens = tokenize(source);
  const endPos: Pos = (() => {
    const lines = source.split('\n');
    return { line: lines.length, column: lines[lines.length - 1].length + 1 };
  })();
  let p = 0;
  const peek = () => tokens[p];
  const here = (t?: Token): Pos => t?.pos ?? endPos;
  const fail = (t: Token | undefined, detail: string): never => {
    throw IqlError.at(here(t), detail);
  };
  const isWord = (t: Token | undefined, w: string) => !!t && t.kind === 'word' && t.text.toLowerCase() === w;
  const isPunct = (t: Token | undefined, s: string) => !!t && t.kind === 'punct' && t.text === s;

  const value = (): Value => {
    const t = peek();
    if (!t || (t.kind === 'punct' && !isPunct(t, '('))) return fail(t, 'expected a value.');
    if (isPunct(t, '(')) return fail(t, 'expected a value.');
    p++;
    if (t.kind === 'string') return { kind: 'string', text: t.text, pos: t.pos };
    if (isPunct(peek(), '(') && peek()!.pos.line === t.pos.line && peek()!.pos.column === t.pos.column + t.text.length) {
      p++; // (
      const args: string[] = [];
      while (!isPunct(peek(), ')')) {
        const a = peek();
        if (!a || a.kind === 'punct') return fail(a, 'expected an argument or ).');
        args.push(a.text);
        p++;
        if (isPunct(peek(), ',')) p++;
        else if (!isPunct(peek(), ')')) return fail(peek(), 'expected a comma or ).');
      }
      p++; // )
      return { kind: 'func', name: t.text, args, pos: t.pos };
    }
    return { kind: 'word', text: t.text, pos: t.pos };
  };

  const condition = (): Node => {
    const f = peek();
    if (!f || f.kind === 'punct') return fail(f, 'expected a field name such as status, assignee or "Story Points".');
    p++;
    const o = peek();
    if (isWord(o, 'is')) {
      p++;
      let not = false;
      if (isWord(peek(), 'not')) {
        not = true;
        p++;
      }
      if (!isWord(peek(), 'empty') && !isWord(peek(), 'null')) return fail(peek(), 'expected EMPTY.');
      p++;
      return { type: 'cond', field: f.text, fieldPos: f.pos, op: not ? 'is not empty' : 'is empty', opPos: o!.pos, values: [] };
    }
    if (isWord(o, 'was') || isWord(o, 'changed')) {
      const was = isWord(o, 'was');
      p++;
      let op: Operator = 'changed';
      let values: Value[] = [];
      if (was) {
        const negate = isWord(peek(), 'not');
        if (negate) p++;
        if (isWord(peek(), 'in')) {
          p++;
          if (!isPunct(peek(), '(')) return fail(peek(), 'expected ( after IN.');
          p++;
          values = [value()];
          while (isPunct(peek(), ',')) {
            p++;
            values.push(value());
          }
          if (!isPunct(peek(), ')')) return fail(peek(), 'expected ) or a comma.');
          p++;
          op = negate ? 'was not in' : 'was in';
        } else {
          values = [value()];
          op = negate ? 'was not' : 'was';
        }
      }
      const history: HistoryFilter = {};
      for (;;) {
        const w = peek();
        const word = w?.kind === 'word' ? w.text.toLowerCase() : '';
        if (!['from', 'to', 'by', 'after', 'before', 'on', 'during'].includes(word)) break;
        if (was && (word === 'from' || word === 'to')) return fail(w, 'FROM and TO go with CHANGED. Use WAS value to ask what it used to be.');
        p++;
        if (word === 'during') {
          if (!isPunct(peek(), '(')) return fail(peek(), 'expected ( after DURING.');
          p++;
          const a = value();
          if (!isPunct(peek(), ',')) return fail(peek(), 'expected a comma between the two dates.');
          p++;
          const b = value();
          if (!isPunct(peek(), ')')) return fail(peek(), 'expected ).');
          p++;
          if (history.during) return fail(w, 'DURING can be used once.');
          history.during = [a, b];
        } else if (word === 'from' || word === 'to' || word === 'by') {
          const key = word as 'from' | 'to' | 'by';
          if (history[key]) return fail(w, `${word.toUpperCase()} can be used once.`);
          history[key] = [value()];
        } else {
          const key = word as 'after' | 'before' | 'on';
          if (history[key]) return fail(w, `${word.toUpperCase()} can be used once.`);
          history[key] = value();
        }
      }
      return { type: 'cond', field: f.text, fieldPos: f.pos, op, opPos: o!.pos, values, history };
    }
    if (o && o.kind === 'punct' && OPERATORS.has(o.text)) {
      p++;
      return { type: 'cond', field: f.text, fieldPos: f.pos, op: o.text as Operator, opPos: o.pos, values: [value()] };
    }
    if (isWord(o, 'in') || (isWord(o, 'not') && isWord(tokens[p + 1], 'in'))) {
      const negate = isWord(o, 'not');
      p += negate ? 2 : 1;
      // "assignee IN membersOf("QA")" and "sprint IN openSprints()" take a function without a list.
      if (!isPunct(peek(), '(')) {
        const single = value();
        if (single.kind !== 'func') return fail(tokens[p - 1], 'expected ( after IN.');
        return { type: 'cond', field: f.text, fieldPos: f.pos, op: negate ? 'not in' : 'in', opPos: o!.pos, values: [single] };
      }
      p++;
      const values = [value()];
      while (isPunct(peek(), ',')) {
        p++;
        values.push(value());
      }
      if (!isPunct(peek(), ')')) return fail(peek(), 'expected ) or a comma.');
      p++;
      return { type: 'cond', field: f.text, fieldPos: f.pos, op: negate ? 'not in' : 'in', opPos: o!.pos, values };
    }
    return fail(o, 'expected an operator such as =, !=, ~, IN or IS EMPTY.');
  };

  const unary = (): Node => {
    if (isWord(peek(), 'not')) {
      p++;
      return { type: 'not', expr: unary() };
    }
    if (isPunct(peek(), '(')) {
      p++;
      const inner = orExpr();
      if (!isPunct(peek(), ')')) return fail(peek(), 'expected ).');
      p++;
      return inner;
    }
    return condition();
  };
  const andExpr = (): Node => {
    let left = unary();
    while (isWord(peek(), 'and')) {
      p++;
      if (p >= tokens.length) return fail(undefined, 'expected a field after AND.');
      left = { type: 'and', left, right: unary() };
    }
    return left;
  };
  const orExpr = (): Node => {
    let left = andExpr();
    while (isWord(peek(), 'or')) {
      p++;
      if (p >= tokens.length) return fail(undefined, 'expected a field after OR.');
      left = { type: 'or', left, right: andExpr() };
    }
    return left;
  };

  let where: Node | null = null;
  if (p < tokens.length && !isWord(peek(), 'order')) where = orExpr();
  const order: OrderItem[] = [];
  if (p < tokens.length) {
    if (!isWord(peek(), 'order')) return fail(peek(), 'expected AND, OR or ORDER BY.');
    p++;
    if (!isWord(peek(), 'by')) return fail(peek(), 'expected BY.');
    p++;
    for (;;) {
      const f = peek();
      if (!f || f.kind === 'punct') return fail(f, 'expected a field to sort by.');
      p++;
      let dir: 'asc' | 'desc' = 'asc';
      if (isWord(peek(), 'asc') || isWord(peek(), 'desc')) dir = tokens[p++].text.toLowerCase() as 'asc' | 'desc';
      order.push({ field: f.text, pos: f.pos, dir });
      if (!isPunct(peek(), ',')) break;
      p++;
    }
    if (p < tokens.length) return fail(peek(), 'nothing may follow the ORDER BY list.');
  }
  return { where, order };
}
