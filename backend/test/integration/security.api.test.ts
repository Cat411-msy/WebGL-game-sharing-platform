import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';

const tempDirs: string[] = [];

const createTestApp = () => {
  const uploadPath = fs.mkdtempSync(path.join(os.tmpdir(), 'game-review-security-'));
  tempDirs.push(uploadPath);
  return createApp({
    uploadPath,
    readinessCheck: async () => undefined,
    corsOrigins: ['https://games.example.edu', 'https://games-test.example.edu'],
  });
};

afterEach(() => {
  for (const tempDir of tempDirs.splice(0)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

describe('HTTP security boundary', () => {
  it('sets security headers and permits only configured origins', async () => {
    const app = createTestApp();
    const allowed = await request(app)
      .get('/health/live')
      .set('Origin', 'https://games.example.edu');
    const denied = await request(app)
      .get('/health/live')
      .set('Origin', 'https://evil.example');

    expect(allowed.status).toBe(200);
    expect(allowed.headers['access-control-allow-origin']).toBe('https://games.example.edu');
    expect(allowed.headers['x-content-type-options']).toBe('nosniff');
    expect(allowed.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('CORS_ORIGIN_DENIED');
  });

  it('rejects JSON bodies larger than the configured API limit', async () => {
    const app = createTestApp();
    const response = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send({ padding: 'x'.repeat(70 * 1024) });

    expect(response.status).toBe(413);
  });
});
