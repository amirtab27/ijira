// Builds the API into e2e/.build, never into server/dist, so the backend dev's own build is left alone.
//
// QA_SERVER=head (default): the committed server, i.e. the delivered packages. Taken with `git archive`, read-only.
// QA_SERVER=worktree: the server and client as they stand on disk, including uncommitted work in progress.
import { execFileSync, execSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDir, target } from './paths.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../..');
const tsc = join(repo, 'node_modules/.bin/tsc');
const out = buildDir();

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

let commit = execFileSync('git', ['-C', repo, 'rev-parse', '--short', 'HEAD']).toString().trim();
let dirty = false;

if (target() === 'head') {
  // Produces <out>/server/{src,migrations,tsconfig*.json} and <out>/client, the committed frontend for the UI project.
  // Both resolve packages from the repo's root node_modules, as every dependency is hoisted there.
  execSync(`git -C "${repo}" archive HEAD server client | tar -x -C "${out}"`);
  execFileSync(tsc, ['-p', join(out, 'server/tsconfig.build.json')], { stdio: 'inherit' });
} else {
  dirty = execFileSync('git', ['-C', repo, 'status', '--porcelain', 'server']).toString().trim().length > 0;
  mkdirSync(join(out, 'server'), { recursive: true });
  execFileSync(tsc, ['-p', join(repo, 'server/tsconfig.build.json'), '--outDir', join(out, 'server/dist')], { stdio: 'inherit' });
  // The migrator finds migrations at dist/../migrations.
  symlinkSync(join(repo, 'server/migrations'), join(out, 'server/migrations'));
}

if (!existsSync(join(out, 'server/dist/main.js'))) throw new Error('Build produced no main.js');
writeFileSync(join(out, 'target.json'), JSON.stringify({ target: target(), commit, dirty, builtAt: new Date().toISOString() }, null, 2));
console.log(`Built server (${target()}, ${commit}${dirty ? ', with uncommitted changes' : ''}) into ${out}`);
