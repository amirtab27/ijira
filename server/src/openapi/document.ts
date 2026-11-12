import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { dump } from 'js-yaml';
import { OPENAPI_PUBLIC_MARK } from '../auth/auth.decorators';
import { SESSION_COOKIE } from '../auth/session-resolver';
import { ErrorResponseDto } from '../common/error-response.dto';
import { PageInfoDto } from '../common/pagination';

export const OPENAPI_PATH = resolve(__dirname, '../../../docs/api/openapi.yaml');
export const CHANGELOG_PATH = resolve(__dirname, '../../../docs/api/CHANGELOG.md');

/** Bump the minor for additions and the major for breaking changes, with a CHANGELOG.md entry either way. */
export const API_VERSION = '0.16.0';

const DESCRIPTION = `Contract between backend and frontend. Generated from the NestJS decorators; do not edit by hand.

Conventions:
- Errors: every non-2xx response is ErrorResponseDto (code, message, fieldErrors).
- 401 means not signed in. 403 means signed in but not permitted. 404 also covers anything the caller may not know exists.
- Lists: cursor pagination. Query parameters cursor and limit (default 50, maximum 200); the response holds items and nextCursor (null on the last page).
- Timestamps: UTC ISO 8601, such as 2026-11-01T09:30:00.000Z.
- Date-only values: YYYY-MM-DD, with no zone.
- Durations: whole minutes. Where a person types the value, the request may carry the text form, such as 2w 4d 6h 45m.`;

/** @nestjs/swagger emits the OpenAPI 3.0 nullable keyword, which 3.1 removed. */
function toNullable31(node: unknown): void {
  if (Array.isArray(node)) return node.forEach(toNullable31);
  if (typeof node !== 'object' || node === null) return;
  const schema = node as Record<string, unknown>;
  if (schema.nullable === true) {
    delete schema.nullable;
    if (typeof schema.type === 'string') {
      schema.type = [schema.type, 'null'];
      if (Array.isArray(schema.enum)) schema.enum = [...schema.enum, null];
    } else {
      const copy = { ...schema };
      for (const key of Object.keys(schema)) delete schema[key];
      schema.anyOf = [copy, { type: 'null' }];
    }
  }
  Object.values(schema).forEach(toNullable31);
}

export function buildOpenApi(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setOpenAPIVersion('3.1.0')
    .setTitle('iJIRA API')
    .setDescription(DESCRIPTION)
    .setVersion(API_VERSION)
    .addCookieAuth(SESSION_COOKIE, { type: 'apiKey', in: 'cookie', name: SESSION_COOKIE }, 'session')
    .addSecurityRequirements('session')
    .build();
  const document = SwaggerModule.createDocument(app, config, { extraModels: [ErrorResponseDto, PageInfoDto] });

  for (const path of Object.values(document.paths)) {
    for (const operation of Object.values(path) as Record<string, unknown>[]) {
      if (operation?.[OPENAPI_PUBLIC_MARK]) {
        delete operation[OPENAPI_PUBLIC_MARK];
        operation.security = [];
      }
    }
  }
  toNullable31(document.components?.schemas);
  toNullable31(document.paths);
  return document;
}

export function toYaml(document: OpenAPIObject): string {
  return dump(document, { noRefs: true, lineWidth: 120 });
}

/** Ties a changelog entry to the exact contract it describes. */
export function contractHash(yaml: string): string {
  return createHash('sha256').update(yaml).digest('hex').slice(0, 16);
}
