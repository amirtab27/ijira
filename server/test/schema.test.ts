import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPool } from '../src/db/pool';

/** Pins the outcome of the PLAN.md section 5.3 review. */
describe('baseline schema', () => {
  let pool: Pool;
  let columns: Set<string>;
  let tables: Set<string>;

  beforeAll(async () => {
    pool = createPool();
    const { rows } = await pool.query(
      `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'`,
    );
    columns = new Set(rows.map((r) => `${r.table_name}.${r.column_name}`));
    tables = new Set(rows.map((r) => r.table_name));
  });
  afterAll(() => pool.end());

  it('has every table section 5.3 asked for', () => {
    for (const t of ['user_groups', 'user_group_members', 'notifications', 'item_page_links', 'user_preferences', 'board_admins', 'sprint_boards', 'work_type_fields', 'resolutions']) {
      expect(tables, t).toContain(t);
    }
  });

  it('has every column section 5.3 asked for', () => {
    for (const c of ['statuses.is_final', 'saved_filters.share_group_id', 'boards.swimlane_config', 'boards.card_colors', 'boards.card_layout', 'boards.working_days', 'boards.non_working_dates', 'boards.estimation_field_id', 'work_items.archived_at', 'work_items.resolution_id', 'priorities.icon']) {
      expect(columns, c).toContain(c);
    }
  });

  it('puts board type on the board, not the space (P-03)', () => {
    expect(columns).not.toContain('spaces.type');
    expect(columns).toContain('boards.type');
  });

  it('seeds exactly the three default statuses, only Done final, with final off by default (P-21, P-22, P-23)', async () => {
    const seeded = await pool.query(`SELECT name, category, is_final FROM statuses WHERE created_by IS NULL ORDER BY id`);
    expect(seeded.rows).toEqual([
      { name: 'To Do', category: 'todo', is_final: false },
      { name: 'In Progress', category: 'in_progress', is_final: false },
      { name: 'Done', category: 'done', is_final: true },
    ]);
    const def = await pool.query(`SELECT column_default FROM information_schema.columns WHERE table_name = 'statuses' AND column_name = 'is_final'`);
    expect(def.rows[0].column_default).toBe('false');
    const template = await pool.query(
      `SELECT t.from_status_id, s.name FROM workflow_transitions t JOIN workflows w ON w.id = t.workflow_id JOIN statuses s ON s.id = t.to_status_id WHERE w.is_template ORDER BY t.id`,
    );
    // Any to any (P-22): one allow-all transition into each status.
    expect(template.rows).toEqual([
      { from_status_id: null, name: 'To Do' },
      { from_status_id: null, name: 'In Progress' },
      { from_status_id: null, name: 'Done' },
    ]);
  });

  it('allows the numeric custom estimation statistic only with a field (SC-20)', async () => {
    const user = await pool.query(`INSERT INTO spaces (key, name) VALUES ('SCHEMA', 'Schema test') RETURNING id`);
    await expect(
      pool.query(`INSERT INTO boards (space_id, name, type, filter_query, estimation_statistic) VALUES ($1, 'b', 'scrum', '', 'custom_field')`, [user.rows[0].id]),
    ).rejects.toThrow('check constraint');
    await pool.query('DELETE FROM spaces WHERE id = $1', [user.rows[0].id]);
  });

  it('treats usernames and emails as case-insensitive', async () => {
    await pool.query(`INSERT INTO users (username, name, email) VALUES ('Casey', 'C', 'casey@example.test')`);
    await expect(pool.query(`INSERT INTO users (username, name, email) VALUES ('casey', 'C', 'other@example.test')`)).rejects.toThrow('users_username_uniq');
    await expect(pool.query(`INSERT INTO users (username, name, email) VALUES ('other', 'C', 'CASEY@example.test')`)).rejects.toThrow('users_email_uniq');
    await pool.query(`DELETE FROM users WHERE username = 'Casey'`);
  });

  it('keeps updated_at current, and date-only values free of any zone (N-TZ)', async () => {
    const { rows } = await pool.query(
      `INSERT INTO spaces (key, name, updated_at) VALUES ('STAMP', 'Stamp', now() - interval '1 day') RETURNING id, updated_at`,
    );
    const updated = await pool.query(`UPDATE spaces SET name = 'New' WHERE id = $1 RETURNING updated_at`, [rows[0].id]);
    expect(updated.rows[0].updated_at.getTime()).toBeGreaterThan(rows[0].updated_at.getTime());
    await pool.query('DELETE FROM spaces WHERE id = $1', [rows[0].id]);

    const date = await pool.query(`SELECT '2026-11-01'::date AS d`);
    expect(date.rows[0].d).toBe('2026-11-01');
  });
});
