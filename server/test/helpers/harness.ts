import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { AttemptLimiter } from '../../src/auth/attempt-limiter';
import { hashPassword } from '../../src/auth/password';
import { DATABASE, Database } from '../../src/db/database.module';

export const PASSWORD = 'harness-password-1';
export type Agent = ReturnType<typeof request.agent>;

/** A real app with real sessions, and helpers to make people and sign them in. */
export async function createHarness() {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app: INestApplication = configureApp(module.createNestApplication({ logger: false }));
  await app.init();
  const db: Database = app.get(DATABASE);
  const hash = await hashPassword(PASSWORD);
  const prefix = `h${Date.now().toString(36)}`;
  let n = 0;

  async function person(siteRole: 'admin' | 'user' = 'user', name?: string): Promise<{ id: number; username: string; agent: Agent }> {
    const username = `${prefix}${++n}`;
    const row = await db
      .insertInto('users')
      .values({ username, name: name ?? `Person ${n}`, email: `${username}@example.test`, password_hash: hash, site_role: siteRole })
      .returning('id')
      .executeTakeFirstOrThrow();
    app.get(AttemptLimiter).reset();
    const agent = request.agent(app.getHttpServer());
    await agent.post('/api/v1/auth/sign-in').send({ identifier: username, password: PASSWORD }).expect(200);
    return { id: row.id, username, agent };
  }

  let itemNumber = 0;
  /** Work items arrive with BE-4; until then tests insert them directly. */
  async function item(spaceKey: string, typeName: string, statusName: string, extra: Record<string, unknown> = {}): Promise<{ id: number; key: string }> {
    const space = await db.selectFrom('spaces').select('id').where('key', '=', spaceKey).executeTakeFirstOrThrow();
    const type = await db.selectFrom('work_types').select('id').where('space_id', '=', space.id).where('name', '=', typeName).where('deleted_at', 'is', null).executeTakeFirstOrThrow();
    const status = await db.selectFrom('statuses').select(['id', 'is_final']).where('name', '=', statusName).where('deleted_at', 'is', null).executeTakeFirstOrThrow();
    const number = 1000 + ++itemNumber;
    const key = `${spaceKey}-${number}`;
    const done = status.is_final ? await db.selectFrom('resolutions').select('id').orderBy('position').executeTakeFirstOrThrow() : null;
    const row = await db
      .insertInto('work_items')
      .values({
        space_id: space.id,
        number,
        key,
        type_id: type.id,
        status_id: status.id,
        summary: `Item ${number}`,
        rank: `a${number}`,
        resolution_id: done?.id ?? null,
        resolved_at: done ? new Date() : null,
        ...extra,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return { id: row.id, key };
  }

  let keyCounter = 0;
  const letters = (n: number, width: number) => Array.from({ length: width }, (_, i) => String.fromCharCode(65 + (Math.floor(n / 26 ** i) % 26))).reverse().join('');
  // Each harness draws its own random prefix, so two test files running in one suite cannot hand out the same key.
  const salt = letters(Math.floor(Math.random() * 26 ** 4), 4);
  /** Two to ten uppercase letters, unique per run: Z, four random letters per harness, four for the counter. */
  function spaceKey(): string {
    return `Z${salt}${letters(++keyCounter, 4)}`;
  }

  /**
   * P-93: the default Administrator role no longer deletes work items or edits other people's work logs. Most suites test those features, not the
   * default grants, so they give the Administrator role of their test space the two permissions back. The default grants are tested in spaces.test.ts.
   */
  async function legacyAdministrator(siteAdmin: Agent, spaceKeyValue: string): Promise<void> {
    const scheme = (await siteAdmin.get(`/api/v1/spaces/${spaceKeyValue}/permissions`).expect(200)).body as { roles: { id: number; name: string }[]; grants: { permission: string; roleIds: number[] }[] };
    const administrator = scheme.roles.find((r) => r.name === 'Administrator')!;
    const grants = scheme.grants.map((g) => (['delete_items', 'edit_all_worklogs'].includes(g.permission) ? { ...g, roleIds: [...new Set([...g.roleIds, administrator.id])] } : g));
    await siteAdmin.put(`/api/v1/spaces/${spaceKeyValue}/permissions`).send({ grants }).expect(200);
  }

  return { app, db, person, item, spaceKey, legacyAdministrator, http: () => request(app.getHttpServer()) };
}
