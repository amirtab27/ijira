// Repository rules that a reviewer would otherwise have to check by eye.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '..');
const CLIENT = join(SRC, '..');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}
const uiFiles = (ext: RegExp) =>
  walk(SRC).filter((f) => ext.test(f) && !/\.generated\.|\.test\.|[/\\]test[/\\]/.test(f));

const TEXT_ATTRS = new Set(['aria-label', 'title', 'placeholder', 'alt', 'label', 'content', 'header', 'description']);

/** Literal user-facing text in JSX: text children and string values of text attributes. */
function hardCodedStrings(file: string): string[] {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node) && /[A-Za-z]/.test(node.text)) found.push(node.text.trim());
    if (ts.isJsxAttribute(node) && TEXT_ATTRS.has(node.name.getText())) {
      const init = node.initializer;
      const value = init && ts.isJsxExpression(init) ? init.expression : init;
      if (value && ts.isStringLiteralLike(value) && /[A-Za-z]/.test(value.text)) found.push(value.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe('N-I18N', () => {
  it('has no hard-coded strings in components', () => {
    const files = uiFiles(/\.tsx$/).filter((f) => !/[/\\]dev[/\\]/.test(f));
    const offenders = files.flatMap((f) => hardCodedStrings(f).map((s) => `${relative(SRC, f)}: "${s}"`));
    expect(offenders).toEqual([]);
  });
});

describe('U-TOK', () => {
  it('uses no raw colours in styles or components', () => {
    const raw = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i;
    const offenders = uiFiles(/\.(css|tsx)$/).flatMap((f) =>
      readFileSync(f, 'utf8').split('\n').flatMap((line, i) => (raw.test(line) ? [`${relative(SRC, f)}:${i + 1}`] : [])),
    );
    expect(offenders).toEqual([]);
  });
  it('only references CSS variables that exist', () => {
    const defined = new Set(
      [...readFileSync(join(SRC, 'styles/tokens.generated.css'), 'utf8').matchAll(/--([\w-]+):/g)].map((m) => m[1]),
    );
    const offenders = uiFiles(/\.(css|tsx)$/).flatMap((f) =>
      [...readFileSync(f, 'utf8').matchAll(/var\(--([\w-]+)/g)]
        .map((m) => m[1])
        .filter((name) => !defined.has(name) && !name.startsWith('radix-') && !name.endsWith('-'))
        .map((name) => `${relative(SRC, f)}: --${name}`),
    );
    expect(offenders).toEqual([]);
  });
});

describe('BR-03', () => {
  it('depends on no Atlassian package', () => {
    const pkg = JSON.parse(readFileSync(join(CLIENT, 'package.json'), 'utf8'));
    const names = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    expect(names.filter((n) => /atlaskit|atlassian|atlas-/i.test(n))).toEqual([]);
  });
  it('uses no brand font and no Atlassian references in the UI', () => {
    const offenders = uiFiles(/\.(css|tsx|ts|json)$/).filter((f) =>
      /atlassian|atlaskit|charlie sans|jira software/i.test(readFileSync(f, 'utf8')),
    );
    expect(offenders).toEqual([]);
  });
});
