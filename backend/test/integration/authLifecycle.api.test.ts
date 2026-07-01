import fs from 'fs';
import os from 'os';
import path from 'path';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import db from '../../src/utils/db';
import { resetDatabase } from '../setup/database';

const enabled = process.env.RUN_MYSQL_INTEGRATION === '1';
const suite = enabled ? describe : describe.skip;
const uploadPath = fs.mkdtempSync(path.join(os.tmpdir(), 'game-review-auth-life-'));

suite('authentication lifecycle', () => {
  beforeEach(resetDatabase);
  afterAll(async () => {
    await resetDatabase();
    await db.close();
    fs.rmSync(uploadPath, { recursive: true, force: true });
  });

  it('rejects login for a disabled account', async () => {
    const password = await bcrypt.hash('Password123!', 4);
    await db.pool.query(
      `INSERT INTO users
       (student_id, password, name, role, status)
       VALUES ('disabled-1', ?, 'Disabled', 'student', 'disabled')`,
      [password]
    );
    const response = await request(createApp({
      uploadPath,
      corsOrigins: ['http://127.0.0.1:5173'],
    })).post('/api/auth/login').send({
      student_id: 'disabled-1',
      password: 'Password123!',
    });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('ACCOUNT_DISABLED');
  });

  it('returns mustChangePassword and current identity after login', async () => {
    const password = await bcrypt.hash('Password123!', 4);
    await db.pool.query(
      `INSERT INTO users
       (student_id, password, name, role, status, must_change_password)
       VALUES ('teacher-1', ?, 'Teacher', 'teacher', 'active', TRUE)`,
      [password]
    );
    const app = createApp({
      uploadPath,
      corsOrigins: ['http://127.0.0.1:5173'],
    });
    const login = await request(app).post('/api/auth/login').send({
      student_id: 'teacher-1',
      password: 'Password123!',
    });
    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${login.body.token}`);

    expect(login.status).toBe(200);
    expect(login.body).toMatchObject({
      role: 'teacher',
      studentId: 'teacher-1',
      mustChangePassword: true,
    });
    expect(me.body).toMatchObject({
      role: 'teacher',
      studentId: 'teacher-1',
      mustChangePassword: true,
    });
  });

  it('changes a temporary password, revokes the old token, and returns a replacement token', async () => {
    const password = await bcrypt.hash('Password123!', 4);
    await db.pool.query(
      `INSERT INTO users
       (student_id, password, name, role, status, must_change_password)
       VALUES ('student-change', ?, 'Student', 'student', 'active', TRUE)`,
      [password]
    );
    const app = createApp({ uploadPath, corsOrigins: ['http://127.0.0.1:5173'] });
    const login = await request(app).post('/api/auth/login').send({
      student_id: 'student-change', password: 'Password123!',
    });

    const changed = await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${login.body.token}`)
      .send({ currentPassword: 'Password123!', newPassword: 'NewPassword123!' });

    expect(changed.status).toBe(200);
    expect(changed.body).toMatchObject({ mustChangePassword: false });
    expect(changed.body.token).toEqual(expect.any(String));
    expect((await request(app).get('/api/auth/me')
      .set('Authorization', `Bearer ${login.body.token}`)).status).toBe(401);
    expect((await request(app).get('/api/auth/me')
      .set('Authorization', `Bearer ${changed.body.token}`)).status).toBe(200);
  });
});
