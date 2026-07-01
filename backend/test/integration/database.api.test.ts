import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import db from '../../src/utils/db';
import { resetDatabase } from '../setup/database';

const enabled = process.env.RUN_MYSQL_INTEGRATION === '1';
const suite = enabled ? describe : describe.skip;

suite('MySQL integration environment', () => {
  beforeAll(async () => {
    await db.checkReady();

    const [rows] = await db.pool.query<Array<{ database_name: string | null }>>(
      'SELECT DATABASE() AS database_name'
    );

    expect(rows[0]?.database_name).toBe('game_review_test');
    await resetDatabase();
  });

  afterAll(async () => {
    await resetDatabase();
    await db.close();
  });

  it('uses the isolated test database', async () => {
    const [rows] = await db.pool.query<Array<{ database_name: string }>>(
      'SELECT DATABASE() AS database_name'
    );

    expect(rows[0].database_name).toBe('game_review_test');
  });
});
