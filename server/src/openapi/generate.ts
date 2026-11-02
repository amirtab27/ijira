import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative } from 'node:path';
import { AppModule } from '../app.module';
import { configureApp } from '../app.setup';
import { buildOpenApi, CHANGELOG_PATH, contractHash, OPENAPI_PATH, toYaml } from './document';

function changelogHasEntry(hash: string): boolean {
  return existsSync(CHANGELOG_PATH) && readFileSync(CHANGELOG_PATH, 'utf8').includes(`Contract: ${hash}`);
}

async function main() {
  const check = process.argv.includes('--check');
  const app = configureApp(await NestFactory.create(AppModule, { logger: false }));
  const yaml = toYaml(buildOpenApi(app));
  await app.close();

  const hash = contractHash(yaml);
  const shown = relative(process.cwd(), OPENAPI_PATH);
  if (check) {
    const current = existsSync(OPENAPI_PATH) ? readFileSync(OPENAPI_PATH, 'utf8') : '';
    if (current !== yaml) throw new Error(`${shown} is out of date. Run: npm run openapi`);
  } else {
    mkdirSync(dirname(OPENAPI_PATH), { recursive: true });
    writeFileSync(OPENAPI_PATH, yaml);
    console.log(`Wrote ${shown} (contract ${hash})`);
  }
  if (!changelogHasEntry(hash)) {
    const message = `docs/api/CHANGELOG.md has no entry for this contract. Add one with the line "Contract: ${hash}".`;
    if (check) throw new Error(message);
    console.warn(message);
  } else if (check) {
    console.log(`OpenAPI file and changelog are current (contract ${hash})`);
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
