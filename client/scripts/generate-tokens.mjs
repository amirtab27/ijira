#!/usr/bin/env node
// Converts docs/design/tokens.json into CSS variables and a few TS constants.
// Usage: node scripts/generate-tokens.mjs [--check]. --check fails if the output is stale.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = (p) => fileURLToPath(new URL(p, import.meta.url));
const SOURCE = path('../../docs/design/tokens.json');
const CSS_OUT = path('../src/styles/tokens.generated.css');
const TS_OUT = path('../src/styles/tokens.generated.ts');

const kebab = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
const tokens = JSON.parse(readFileSync(SOURCE, 'utf8'));
const lines = [];
let avatarPaletteSize = 0;

function walk(node, trail) {
  if (node && typeof node === 'object' && '$value' in node) {
    const name = trail.map(kebab).join('-');
    const value = node.$value;
    if (Array.isArray(value)) {
      value.forEach((v, i) => lines.push(`  --${name}-${i}: ${v};`));
      if (name === 'color-avatar-palette') avatarPaletteSize = value.length;
    } else if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) lines.push(`  --${name}-${kebab(k)}: ${v};`);
    } else {
      lines.push(`  --${name}: ${value};`);
    }
    return;
  }
  for (const [key, child] of Object.entries(node)) {
    if (!key.startsWith('$')) walk(child, [...trail, key]);
  }
}
walk(tokens, []);

if (avatarPaletteSize === 0) throw new Error('tokens.json has no color.avatar.palette');

const banner = 'Generated from docs/design/tokens.json by scripts/generate-tokens.mjs. Do not edit.';
const css = `/* ${banner} */\n:root {\n${lines.join('\n')}\n}\n`;
const ts = `// ${banner}\nexport const AVATAR_PALETTE_SIZE = ${avatarPaletteSize};\n`;

if (process.argv.includes('--check')) {
  const stale = [[CSS_OUT, css], [TS_OUT, ts]].filter(([file, want]) => {
    try { return readFileSync(file, 'utf8') !== want; } catch { return true; }
  });
  if (stale.length) {
    console.error(`Stale: ${stale.map(([f]) => f).join(', ')}. Run: npm run gen:tokens -w client`);
    process.exit(1);
  }
  console.log('Tokens are up to date.');
} else {
  writeFileSync(CSS_OUT, css);
  writeFileSync(TS_OUT, ts);
  console.log(`Wrote ${lines.length} CSS variables to ${CSS_OUT}`);
}
