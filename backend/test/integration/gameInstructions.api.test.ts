import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import db from '../../src/utils/db';
import { generateToken } from '../../src/utils/jwt';
import { resetDatabase } from '../setup/database';

const enabled = process.env.RUN_MYSQL_INTEGRATION === '1';
const suite = enabled ? describe : describe.skip;
const uploadPath = fs.mkdtempSync(path.join(os.tmpdir(), 'game-instructions-'));

suite('game play instructions', () => {
  beforeEach(resetDatabase);
  afterAll(async () => {
    await resetDatabase();
    await db.close();
    fs.rmSync(uploadPath, { recursive: true, force: true });
  });

  const createStudent = async () => {
    const [result]: any = await db.pool.query(
      `INSERT INTO users (student_id, password, name, role)
       VALUES ('student-instructions', 'hash', 'Student', 'student')`
    );
    return {
      id: result.insertId,
      token: generateToken({ userId: result.insertId, tokenVersion: 0 }),
    };
  };

  it('requires 10 to 2000 trimmed characters when creating a game', async () => {
    // GIVEN: An authenticated student
    const student = await createStudent();
    const app = createApp({ uploadPath, corsOrigins: ['http://127.0.0.1:5173'] });

    // WHEN: Creating a game with short instructions
    const response = await request(app)
      .post('/api/games')
      .set('Authorization', `Bearer ${student.token}`)
      .field('title', 'Short instructions')
      .field('category', 'Puzzle')
      .field('author_display_name', 'Student')
      .field('play_instructions', '太短');

    // THEN: Validation rejects the request
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('persists and returns multiline instructions as plain text', async () => {
    // GIVEN: Valid multiline instructions
    const student = await createStudent();
    const instructions = 'WASD：移动角色\n鼠标左键：消除箱子\n清空全部箱子即可通关';
    const app = createApp({ uploadPath, corsOrigins: ['http://127.0.0.1:5173'] });

    // WHEN: Creating and publishing the game record
    const created = await request(app)
      .post('/api/games')
      .set('Authorization', `Bearer ${student.token}`)
      .field('title', 'Instruction game')
      .field('category', 'Puzzle')
      .field('author_display_name', 'Student')
      .field('description', 'A game description')
      .field('play_instructions', instructions);
    await db.pool.query(
      `UPDATE games SET status = 'published', entry_url = '/games/test/index.html' WHERE id = ?`,
      [created.body.id]
    );

    const detail = await request(app).get(`/api/games/${created.body.id}`);

    // THEN: The exact text and newlines are returned
    expect(created.status).toBe(201);
    expect(created.body.play_instructions).toBe(instructions);
    expect(detail.status).toBe(200);
    expect(detail.body.play_instructions).toBe(instructions);
  });
});
