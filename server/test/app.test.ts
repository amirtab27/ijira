import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { AuditService } from '../src/audit/audit.service';
import type { AuthUser } from '../src/auth/auth.types';
import { SessionResolver } from '../src/auth/session-resolver';
import { DATABASE, Database } from '../src/db/database.module';
import { buildOpenApi } from '../src/openapi/document';

const ERROR_KEYS = ['code', 'fieldErrors', 'message'];

describe('API', () => {
  let app: INestApplication;
  let db: Database;
  let adminId: number;
  let signedIn: AuthUser | null = null;

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SessionResolver)
      .useValue({ resolve: async () => signedIn })
      .compile();
    app = configureApp(module.createNestApplication({ logger: false }));
    await app.init();
    db = app.get(DATABASE);
    const admin = await db
      .insertInto('users')
      .values({ username: 'audit-admin', name: 'Audit Admin', email: 'audit-admin@example.test', site_role: 'admin' })
      .returning('id')
      .executeTakeFirstOrThrow();
    adminId = admin.id;
  });

  afterAll(() => app.close());

  beforeEach(() => {
    signedIn = null;
  });

  const http = () => request(app.getHttpServer());
  const asAdmin = () => (signedIn = { id: adminId, siteRole: 'admin' });

  it('reports health', async () => {
    const res = await http().get('/api/v1/health').expect(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  describe('error format', () => {
    it('renders an unknown route as the shared shape', async () => {
      const res = await http().get('/api/v1/nope').expect(404);
      expect(Object.keys(res.body).sort()).toEqual(ERROR_KEYS);
      expect(res.body.code).toBe('NOT_FOUND');
    });

    it('renders malformed JSON as the shared shape', async () => {
      asAdmin();
      const res = await http()
        .put('/api/v1/settings/product-name')
        .set('Content-Type', 'application/json')
        .send('{oops')
        .expect(400);
      expect(Object.keys(res.body).sort()).toEqual(ERROR_KEYS);
      expect(res.body.code).toBe('BAD_REQUEST');
      expect(res.body.message).not.toContain('oops');
    });

    it('reports validation failures per field', async () => {
      asAdmin();
      const res = await http().put('/api/v1/settings/product-name').send({ productName: ' ', extra: 1 }).expect(400);
      expect(res.body.code).toBe('VALIDATION_FAILED');
      const fields = res.body.fieldErrors.map((e: { field: string }) => e.field).sort();
      expect(fields).toEqual(['extra', 'productName']);
    });

    it('hides the detail of an unexpected failure', async () => {
      asAdmin();
      const service = app.get(AuditService);
      const original = service.record;
      service.record = async () => {
        throw new Error('secret connection string');
      };
      try {
        const res = await http().put('/api/v1/settings/product-name').send({ productName: 'Broken' }).expect(500);
        expect(res.body).toEqual({ code: 'INTERNAL_ERROR', message: 'Something went wrong.', fieldErrors: [] });
      } finally {
        service.record = original;
      }
      // The change and its audit row share a transaction, so the failed audit left the name alone.
      expect((await http().get('/api/v1/settings/public')).body.productName).not.toBe('Broken');
    });
  });

  describe('auth guard', () => {
    it('refuses signed-out callers on every operation not marked public', async () => {
      const paths = buildOpenApi(app).paths;
      let protectedCount = 0;
      for (const [path, item] of Object.entries(paths)) {
        for (const [method, op] of Object.entries(item as Record<string, { security?: unknown[] }>)) {
          if (op.security?.length === 0) continue;
          protectedCount++;
          const res = await (http() as unknown as Record<string, (p: string) => request.Test>)[method](path);
          expect(res.status, `${method} ${path}`).toBe(401);
          expect(res.body.code).toBe('UNAUTHENTICATED');
        }
      }
      expect(protectedCount).toBeGreaterThan(0);
    });

    it('refuses a non-admin on a site admin route with 403', async () => {
      signedIn = { id: adminId, siteRole: 'user' };
      const res = await http().put('/api/v1/settings/product-name').send({ productName: 'Nope' }).expect(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });
  });

  describe('product name and audit log', () => {
    it('starts as iJIRA, readable without signing in', async () => {
      const res = await http().get('/api/v1/settings/public').expect(200);
      expect(res.body).toMatchObject({ productName: 'iJIRA' });
    });

    it('changes in one place and leaves an audit row', async () => {
      asAdmin();
      await http().put('/api/v1/settings/product-name').send({ productName: '  Renamed  ' }).expect(200);
      expect((await http().get('/api/v1/settings/public')).body.productName).toBe('Renamed');

      const row = await db
        .selectFrom('audit_log')
        .selectAll()
        .where('entity_id', '=', 'product_name')
        .orderBy('id', 'desc')
        .executeTakeFirstOrThrow();
      expect(row).toMatchObject({
        actor_id: adminId,
        action: 'setting.update',
        entity: 'site_setting',
        detail: { old: 'iJIRA', new: 'Renamed' },
      });
      expect(row.created_at).toBeInstanceOf(Date);

      await http().put('/api/v1/settings/product-name').send({ productName: 'iJIRA' }).expect(200);
    });
  });
});
