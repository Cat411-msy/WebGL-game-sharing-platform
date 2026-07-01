import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import db from '../../src/utils/db';
import { resetDatabase } from '../setup/database';

const enabled = process.env.RUN_MYSQL_INTEGRATION === '1';
const suite = enabled ? describe : describe.skip;
const uploadPath = fs.mkdtempSync(path.join(os.tmpdir(), 'game-review-public-'));

suite('public identity privacy', () => {
  beforeEach(resetDatabase);
  afterAll(async () => {
    await resetDatabase();
    await db.close();
    fs.rmSync(uploadPath, { recursive: true, force: true });
  });

  it('does not return student numbers or internal author ids', async () => {
    const [user]: any = await db.pool.query(
      `INSERT INTO users (student_id, password, name, role)
       VALUES ('20260001', 'hash', 'Private Student', 'student')`
    );
    const [game]: any = await db.pool.query(
      `INSERT INTO games (title, category, author_id, author_display_name, status)
       VALUES ('Public Game', 'test', ?, 'Display Author', 'published')`,
      [user.insertId]
    );
    const app = createApp({ uploadPath, corsOrigins: ['http://127.0.0.1:5173'] });

    const list = await request(app).get('/api/games');
    const detail = await request(app).get(`/api/games/${game.insertId}`);

    expect(JSON.stringify(list.body)).not.toContain('20260001');
    expect(JSON.stringify(detail.body)).not.toContain('20260001');
    expect(list.body[0]).not.toHaveProperty('author_id');
    expect(detail.body).not.toHaveProperty('author_id');
    expect(detail.body).not.toHaveProperty('author_student_id');
  });
});
