import fs from 'fs';
import os from 'os';
import path from 'path';
import bcrypt from 'bcrypt';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { generateToken } from '../../src/utils/jwt';
import db from '../../src/utils/db';
import { resetDatabase } from '../setup/database';

const enabled = process.env.RUN_MYSQL_INTEGRATION === '1';
const suite = enabled ? describe : describe.skip;
const uploadPath = fs.mkdtempSync(path.join(os.tmpdir(), 'game-review-admin-users-'));

const insertUser = async (
  studentId: string,
  role: 'student' | 'teacher' | 'superadmin'
) => {
  const password = await bcrypt.hash('Password123!', 4);
  const [result]: any = await db.pool.query(
    `INSERT INTO users
       (student_id, password, name, role, status, token_version)
     VALUES (?, ?, ?, ?, 'active', 0)`,
    [studentId, password, studentId, role]
  );
  return Number(result.insertId);
};

const tokenFor = (userId: number) => generateToken({ userId, tokenVersion: 0 });

suite('superadmin teacher management', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await resetDatabase();
    await db.close();
    fs.rmSync(uploadPath, { recursive: true, force: true });
  });

  it('allows only a superadmin to create a teacher and writes an audit log', async () => {
    const superadminId = await insertUser('admin-1', 'superadmin');
    const studentId = await insertUser('student-1', 'student');
    const app = createApp({ uploadPath, corsOrigins: ['http://127.0.0.1:5173'] });
    const payload = {
      student_id: 'teacher-1',
      name: 'Teacher One',
      password: 'Temporary123!',
    };

    const forbidden = await request(app)
      .post('/api/admin/teachers')
      .set('Authorization', `Bearer ${tokenFor(studentId)}`)
      .send(payload);
    const created = await request(app)
      .post('/api/admin/teachers')
      .set('Authorization', `Bearer ${tokenFor(superadminId)}`)
      .send(payload);

    expect(forbidden.status).toBe(403);
    expect(created.status).toBe(201);
    expect(created.body.user).toMatchObject({
      studentId: 'teacher-1',
      role: 'teacher',
      mustChangePassword: true,
    });
    const [logs]: any = await db.pool.query(
      `SELECT action, actor_user_id, target_id, success
       FROM audit_logs WHERE action = 'teacher.create'`
    );
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      actor_user_id: superadminId,
      success: 1,
    });
  });

  it('disables a teacher, increments token version, and can reset the password', async () => {
    const superadminId = await insertUser('admin-1', 'superadmin');
    const teacherId = await insertUser('teacher-1', 'teacher');
    const app = createApp({ uploadPath, corsOrigins: ['http://127.0.0.1:5173'] });
    const authorization = `Bearer ${tokenFor(superadminId)}`;

    const disabled = await request(app)
      .patch(`/api/admin/users/${teacherId}/status`)
      .set('Authorization', authorization)
      .send({ status: 'disabled' });
    expect(disabled.status).toBe(200);

    const reset = await request(app)
      .post(`/api/admin/users/${teacherId}/reset-password`)
      .set('Authorization', authorization)
      .send({ temporaryPassword: 'NewTemporary123!' });
    expect(reset.status).toBe(200);

    const [rows]: any = await db.pool.query(
      `SELECT status, token_version, must_change_password
       FROM users WHERE id = ?`,
      [teacherId]
    );
    expect(rows[0]).toMatchObject({
      status: 'disabled',
      token_version: 2,
      must_change_password: 1,
    });
  });

  it('returns paginated audit logs to a superadmin only', async () => {
    const superadminId = await insertUser('admin-1', 'superadmin');
    const teacherId = await insertUser('teacher-1', 'teacher');
    await db.pool.query(
      `INSERT INTO audit_logs
       (actor_user_id, actor_role, action, target_type, target_id, success, metadata)
       VALUES (?, 'superadmin', 'teacher.create', 'user', ?, TRUE, JSON_OBJECT('safe', TRUE))`,
      [superadminId, String(teacherId)]
    );
    const app = createApp({ uploadPath, corsOrigins: ['http://127.0.0.1:5173'] });

    const response = await request(app)
      .get('/api/admin/audit-logs?limit=20')
      .set('Authorization', `Bearer ${tokenFor(superadminId)}`);

    expect(response.status).toBe(200);
    expect(response.body.logs).toHaveLength(1);
    expect(response.body.logs[0]).not.toHaveProperty('password');
  });
});
