import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/auth/password';
import type { Database } from '../src/db/database.module';
import { migrate } from '../src/db/migrator';
import { createPool } from '../src/db/pool';

/**
 * P-12: response-time targets at 100,000 work items. Slow to build, so it runs only with PERF=1:
 *   PERF=1 npx vitest run test/perf.test.ts
 */
const name = `ijira_perf_${process.pid}_test`;
const baseUrl = new URL(process.env.DATABASE_URL as string);
const original = process.env.DATABASE_URL;
const ITEMS = Number(process.env.PERF_ITEMS ?? 100_000);

async function admin(sql: string) {
  const url = new URL(baseUrl);
  url.pathname = '/postgres';
  const client = new Client({ connectionString: url.href });
  await client.connect();
  await client.query(sql);
  await client.end();
}

describe.skipIf(!process.env.PERF)(`response times at ${ITEMS} work items (P-12)`, () => {
  let app: INestApplication;
  let db: Database;
  let agent: ReturnType<typeof request.agent>;
  let spaceKey = '';
  let boardId = 0;
  const timings: Record<string, number> = {};

  beforeAll(async () => {
    await admin(`CREATE DATABASE "${name}"`);
    const scratch = new URL(baseUrl);
    scratch.pathname = `/${name}`;
    const pool = createPool(scratch.href);
    await migrate(pool);
    await pool.end();
    process.env.DATABASE_URL = scratch.href;
    const { AppModule } = await import('../src/app.module');
    const { configureApp } = await import('../src/app.setup');
    const { DATABASE } = await import('../src/db/database.module');
    app = configureApp((await Test.createTestingModule({ imports: [AppModule] }).compile()).createNestApplication({ logger: false }));
    await app.init();
    db = app.get(DATABASE);
    await db.insertInto('users').values({ username: 'perf', name: 'Perf Admin', email: 'perf@example.test', password_hash: await hashPassword('perf-password-1'), site_role: 'admin' }).execute();
    agent = request.agent(app.getHttpServer());
    await agent.post('/api/v1/auth/sign-in').send({ identifier: 'perf', password: 'perf-password-1' }).expect(200);
    spaceKey = 'PERF';
    await agent.post('/api/v1/spaces').send({ template: 'scrum', name: 'Perf', key: spaceKey }).expect(201);
    boardId = (await agent.get(`/api/v1/spaces/${spaceKey}`)).body.boards[0].id;

    // Bulk-load work items in SQL: 100,000 rows in a few seconds, spread over statuses, people and words.
    await db.executeQuery({
      sql: `
      INSERT INTO work_items (space_id, number, key, type_id, summary, description, status_id, priority_id, assignee_id, reporter_id, due_date, rank, labels, resolved_at, resolution_id)
      SELECT s.id, g, $1 || '-' || g, t.id,
             (ARRAY['Fix','Add','Update','Review','Improve'])[1 + g % 5] || ' ' || (ARRAY['login timeout','invoice export','dashboard filters','audit trail','search ranking','report scheduling'])[1 + g % 6] || ' ' || g,
             '<p>' || (ARRAY['alpha','bravo','charlie','delta','echo'])[1 + g % 5] || ' details for item ' || g || '</p>',
             st.id, p.id, u.id, u.id, CASE WHEN g % 3 = 0 THEN current_date + (g % 30) END,
             lpad(to_hex(g), 8, '0') || 'i', CASE WHEN g % 50 = 0 THEN ARRAY['quick-request'] ELSE '{}'::text[] END,
             CASE WHEN st.category = 'done' THEN now() - make_interval(days => g % 20) END,
             CASE WHEN st.category = 'done' THEN (SELECT id FROM resolutions ORDER BY position LIMIT 1) END
      FROM generate_series(1, $2::int) g
      JOIN spaces s ON s.key = $1
      JOIN work_types t ON t.space_id = s.id AND t.name = 'Task'
      JOIN LATERAL (SELECT id, category FROM statuses ORDER BY id OFFSET (g % 3) LIMIT 1) st ON true
      JOIN LATERAL (SELECT id FROM priorities WHERE space_id = s.id ORDER BY id OFFSET (g % 5) LIMIT 1) p ON true
      JOIN LATERAL (SELECT id FROM users LIMIT 1) u ON true`,
      parameters: [spaceKey, ITEMS],
      query: { kind: 'RawNode' } as never,
      queryId: { queryId: 'perf-load' } as never,
    } as never);
    // History for the reports: items spread over 60 days of creation, and each finished item's move to Done (BE-16).
    await db.executeQuery({
      sql: `UPDATE work_items SET created_at = now() - make_interval(days => 60 - (id % 60)) WHERE space_id = (SELECT id FROM spaces WHERE key = $1)`,
      parameters: [spaceKey], query: { kind: 'RawNode' } as never, queryId: { queryId: 'perf-created' } as never,
    } as never);
    await db.executeQuery({
      sql: `INSERT INTO history (work_item_id, user_id, field, old_value, new_value, old_refs, new_refs, changed_at)
            SELECT i.id, i.reporter_id, 'status', 'To Do', s.name, ARRAY[(SELECT id FROM statuses WHERE name = 'To Do')], ARRAY[s.id], i.resolved_at
            FROM work_items i JOIN statuses s ON s.id = i.status_id WHERE i.space_id = (SELECT id FROM spaces WHERE key = $1) AND i.resolved_at IS NOT NULL`,
      parameters: [spaceKey], query: { kind: 'RawNode' } as never, queryId: { queryId: 'perf-history' } as never,
    } as never);
    await db.executeQuery({ sql: 'ANALYZE history', parameters: [], query: { kind: 'RawNode' } as never, queryId: { queryId: 'perf-analyze-h' } as never } as never);
    await db.updateTable('spaces').set({ next_number: ITEMS + 1 }).where('key', '=', spaceKey).execute();
    await db.executeQuery({ sql: 'ANALYZE work_items', parameters: [], query: { kind: 'RawNode' } as never, queryId: { queryId: 'perf-analyze' } as never } as never);
  }, 600_000);

  afterAll(async () => {
    await app?.close();
    process.env.DATABASE_URL = original;
    await admin(`DROP DATABASE "${name}" WITH (FORCE)`);
    console.log('Timings (ms) at', ITEMS, 'work items:', JSON.stringify(timings, null, 1));
  });

  async function timed(label: string, call: () => Promise<{ status: number }>, limitMs: number) {
    const started = performance.now();
    const res = await call();
    const ms = Math.round(performance.now() - started);
    timings[label] = ms;
    expect(res.status).toBe(200);
    expect(ms, `${label} took ${ms} ms`).toBeLessThan(limitMs);
  }

  it('answers global search within a second (SE-01, N-PERF)', async () => {
    await timed('search: summary word', () => agent.get('/api/v1/search').query({ q: 'invoice' }), 1000);
    await timed('search: description word', () => agent.get('/api/v1/search').query({ q: 'charlie' }), 1000);
    await timed('search: key jump', () => agent.get('/api/v1/search').query({ q: `${spaceKey}-77777` }), 1000);
    await timed('search: partial summary', () => agent.get('/api/v1/search').query({ q: 'rch ran' }), 1000);
    await timed('search: person', () => agent.get('/api/v1/search').query({ q: 'perf' }), 1000);
  });

  it('serves the reports quickly (BE-16, N-PERF)', async () => {
    const r = (path: string, query: Record<string, string> = {}) => () => agent.get(`/api/v1/boards/${boardId}/reports${path}`).query(query);
    await timed('report: summary', r(''), 2000);
    await timed('report: cumulative flow 60 days', r('/cumulative-flow', { days: '60' }), 2000);
    await timed('report: created vs resolved 60 days', r('/created-vs-resolved', { days: '60' }), 2000);
    await timed('report: average age 60 days', r('/average-age', { days: '60' }), 2000);
    await timed('report: control chart 60 days', r('/control-chart', { days: '60' }), 2000);
    await timed('report: time tracking', r('/time-tracking', { days: '60' }), 2000);
    await timed('report: workload', r('/workload'), 2000);
    await timed('report: pie by status', r('/pie-chart', { by: 'status' }), 2000);
    await timed('report: pie by assignee', r('/pie-chart', { by: 'assignee' }), 2000);
  });

  it('runs query-language searches quickly (SE-03)', async () => {
    const post = (query: string) => () => agent.post('/api/v1/work-items/search').send({ query, limit: 50 });
    await timed('iql: status and assignee', post('status = "In Progress" AND assignee = currentUser() ORDER BY updated DESC'), 2000);
    await timed('iql: text contains', post('summary ~ "invoice export" ORDER BY created DESC'), 2000);
    await timed('iql: description contains', post('description ~ charlie'), 2000);
    await timed('iql: due date range, sorted', post('due >= startOfDay() AND due <= endOfWeek("+2w") ORDER BY due ASC'), 2000);
    await timed('iql: labels, OR, NOT', post('(labels = quick-request OR priority = Highest) AND NOT status = Done ORDER BY priority DESC'), 2000);
    await timed('iql: everything, page 2000', () => agent.post('/api/v1/work-items/search').send({ query: 'ORDER BY rank ASC', limit: 50, offset: 2000 }), 2000);
  });

  it('serves the board, backlog, Summary and For you quickly', async () => {
    await timed('board data', () => agent.get(`/api/v1/boards/${boardId}/data`), 2000);
    await timed('planning (sprints and first backlog page)', () => agent.get(`/api/v1/boards/${boardId}/planning`), 2000);
    await timed('summary', () => agent.get(`/api/v1/spaces/${spaceKey}/summary`), 2000);
    await timed('activity', () => agent.get(`/api/v1/spaces/${spaceKey}/activity`).query({ limit: 10 }), 2000);
    await timed('for you: assigned', () => agent.get('/api/v1/for-you/assigned'), 2000);
    await timed('item view', () => agent.get(`/api/v1/work-items/${spaceKey}-50000`), 1000);
  });
});
