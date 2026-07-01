import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import db from '../../src/utils/db';
import { resetDatabase } from '../setup/database';
import { bootstrapSuperadmin } from '../../src/cli/createSuperadmin';

const enabled = process.env.RUN_MYSQL_INTEGRATION === '1';
const suite = enabled ? describe : describe.skip;

suite('one-time superadmin bootstrap', () => {
  beforeEach(resetDatabase);
  afterAll(async () => {
    await resetDatabase();
    await db.close();
  });

  it('creates only the first superadmin and forces a password change', async () => {
    const created = await bootstrapSuperadmin({
      studentId: 'root-admin',
      name: 'Root Admin',
      password: 'TemporaryRoot123!',
      bcryptRounds: 4,
    });

    expect(created).toMatchObject({
      studentId: 'root-admin',
      role: 'superadmin',
    });
    await expect(bootstrapSuperadmin({
      studentId: 'root-admin-2',
      name: 'Second Root',
      password: 'TemporaryRoot456!',
      bcryptRounds: 4,
    })).rejects.toThrow(/already exists/i);

    const [rows]: any = await db.pool.query(
      `SELECT role, must_change_password FROM users WHERE id = ?`,
      [created.id]
    );
    expect(rows[0]).toMatchObject({
      role: 'superadmin',
      must_change_password: 1,
    });
  });
});
