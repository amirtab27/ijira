import SwaggerParser from '@apidevtools/swagger-parser';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { buildOpenApi, CHANGELOG_PATH, contractHash, OPENAPI_PATH, toYaml } from '../src/openapi/document';

describe('OpenAPI contract', () => {
  let app: INestApplication;
  let yaml: string;

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(module.createNestApplication({ logger: false }));
    yaml = toYaml(buildOpenApi(app));
  });
  afterAll(() => app.close());

  it('is valid OpenAPI 3.1', async () => {
    const parsed = (await SwaggerParser.validate(OPENAPI_PATH)) as { openapi: string };
    expect(parsed.openapi).toBe('3.1.0');
  });

  it('has the committed file in step with the code', () => {
    expect(readFileSync(OPENAPI_PATH, 'utf8')).toBe(yaml);
  });

  it('has a changelog entry for the current contract', () => {
    expect(readFileSync(CHANGELOG_PATH, 'utf8')).toContain(`Contract: ${contractHash(yaml)}`);
  });

  it('has public operations open and the rest behind the session cookie', () => {
    const doc = buildOpenApi(app);
    expect(doc.paths['/api/v1/settings/public'].get?.security).toEqual([]);
    expect(doc.paths['/api/v1/settings/product-name'].put?.security ?? doc.security).toEqual([{ session: [] }]);
  });

  it('removes the 3.0 nullable keyword', () => {
    expect(yaml).not.toContain('nullable:');
    expect(buildOpenApi(app).components?.schemas?.PageInfoDto).toMatchObject({
      properties: { nextCursor: { type: ['string', 'null'] } },
    });
  });
});
