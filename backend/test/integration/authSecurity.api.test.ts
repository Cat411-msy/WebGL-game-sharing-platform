import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';

const tempDirs: string[] = [];
const createTestApp = () => {
  const uploadPath = fs.mkdtempSync(path.join(os.tmpdir(), 'game-review-auth-security-'));
  tempDirs.push(uploadPath);
  return createApp({
    uploadPath,
    readinessCheck: async () => undefined,
    corsOrigins: ['http://127.0.0.1:5173'],
  });
};

afterEach(() => {
  for (const tempDir of tempDirs.splice(0)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

describe('auth request security', () => {
  it('uses a deterministic Zod validation response', async () => {
    const response = await request(createTestApp())
      .post('/api/auth/register')
      .send({
        student_id: '',
        password: 'short',
        name: '',
        role: 'superadmin',
      });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.fields).toEqual(expect.arrayContaining([
      expect.objectContaining({ path: 'student_id' }),
      expect.objectContaining({ path: 'password' }),
      expect.objectContaining({ path: 'name' }),
    ]));
  });

  it('rate limits repeated login attempts', async () => {
    const app = createTestApp();
    let response: request.Response | undefined;
    for (let attempt = 0; attempt < 21; attempt += 1) {
      response = await request(app)
        .post('/api/auth/login')
        .send({ student_id: '', password: '' });
    }

    expect(response?.status).toBe(429);
    expect(response?.body.error.code).toBe('RATE_LIMITED');
  });
});
