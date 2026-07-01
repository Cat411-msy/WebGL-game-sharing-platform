import { afterAll, describe, expect, it } from 'vitest';
import db from '../../src/utils/db';

const enabled = process.env.RUN_MYSQL_INTEGRATION === '1';
const suite = enabled ? describe : describe.skip;

suite('classroom hardening schema', () => {
  afterAll(async () => {
    await db.close();
  });

  it('adds identity, upload, play-session, and processing contracts', async () => {
    const [userColumns] = await db.pool.query<Array<{ column_name: string; column_type: string }>>(
      `SELECT COLUMN_NAME AS column_name, COLUMN_TYPE AS column_type
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users'`
    );
    const userColumnNames = new Set(userColumns.map((row) => row.column_name));
    expect(userColumns.find((row) => row.column_name === 'role')?.column_type).toContain('superadmin');
    for (const column of [
      'status', 'must_change_password', 'token_version', 'password_changed_at',
      'last_login_at', 'disabled_at', 'disabled_by', 'created_by', 'updated_at',
    ]) {
      expect(userColumnNames.has(column), `missing users.${column}`).toBe(true);
    }

    const [tables] = await db.pool.query<Array<{ table_name: string }>>(
      `SELECT TABLE_NAME AS table_name
       FROM information_schema.TABLES
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME IN ('audit_logs', 'upload_sessions', 'processing_jobs', 'play_sessions')`
    );
    expect(new Set(tables.map((row) => row.table_name))).toEqual(
      new Set(['audit_logs', 'upload_sessions', 'processing_jobs', 'play_sessions'])
    );

    const [gameColumns] = await db.pool.query<Array<{ column_name: string }>>(
      `SELECT COLUMN_NAME AS column_name
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'games'`
    );
    expect(gameColumns.some((row) => row.column_name === 'current_upload_session_id')).toBe(true);
    expect(gameColumns.some((row) => row.column_name === 'play_instructions')).toBe(true);

    const [ratingColumns] = await db.pool.query<Array<{ column_name: string }>>(
      `SELECT COLUMN_NAME AS column_name
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ratings'`
    );
    const ratingColumnNames = new Set(ratingColumns.map((row) => row.column_name));
    for (const column of ['creativity_score', 'visual_score', 'experience_score']) {
      expect(ratingColumnNames.has(column), `missing ratings.${column}`).toBe(true);
    }

    const [statusRows] = await db.pool.query<Array<{ column_type: string }>>(
      `SELECT COLUMN_TYPE AS column_type
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'games' AND COLUMN_NAME = 'status'`
    );
    expect(statusRows[0]?.column_type).toContain('deleting');
  });
});


