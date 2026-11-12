import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(process.cwd(), 'src/shell/Shell.module.css'), 'utf8');
const rule = (selector: string) => new RegExp(`${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? '';

describe('shell layout: wide content scrolls in its own region, never the page', () => {
  it('the frame column cannot grow with content, and the body, main and top bar can shrink', () => {
    expect(rule('.frame')).toMatch(/grid-template-columns:\s*minmax\(0,\s*1fr\)/);
    expect(rule('.frame')).toMatch(/overflow:\s*hidden/);
    expect(rule('.body')).toMatch(/min-width:\s*0/);
    expect(rule('.main')).toMatch(/min-width:\s*0/);
    expect(rule('.main')).toMatch(/overflow:\s*auto/);
    expect(rule('.topBar')).toMatch(/min-width:\s*0/);
  });

  it('the board region scrolls horizontally by itself', () => {
    const board = readFileSync(resolve(process.cwd(), 'src/pages/board/board.module.css'), 'utf8');
    expect(/\.board\s*\{[^}]*overflow-x:\s*auto/.test(board)).toBe(true);
  });
});
