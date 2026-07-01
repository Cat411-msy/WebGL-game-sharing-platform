import os from 'os';
import path from 'path';
import fs from 'fs';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createApp } from '../../src/app';
import db from '../../src/utils/db';

const tempDirs: string[] = [];

const createTempUploadPath = () => {
  const basePath = fs.mkdtempSync(path.join(os.tmpdir(), 'game-review-health-'));
  fs.mkdirSync(path.join(basePath, 'images'), { recursive: true });
  tempDirs.push(basePath);
  return basePath;
};

afterEach(() => {
  while (tempDirs.length > 0) {
    const tempDir = tempDirs.pop();
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  }
  vi.restoreAllMocks();
});

describe('health api', () => {
  it('/health/live returns live without calling readinessCheck', async () => {
    const readinessCheck = vi.fn();
    const app = createApp({
      uploadPath: createTempUploadPath(),
      readinessCheck,
    });

    const response = await request(app).get('/health/live');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'live' });
    expect(readinessCheck).not.toHaveBeenCalled();
  });

  it('/health/ready returns ready when readiness succeeds', async () => {
    const readinessCheck = vi.fn().mockResolvedValue(undefined);
    const app = createApp({
      uploadPath: createTempUploadPath(),
      readinessCheck,
    });

    const response = await request(app).get('/health/ready');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ready' });
    expect(readinessCheck).toHaveBeenCalledTimes(1);
  });

  it('/health/ready returns not_ready when readiness fails', async () => {
    const readinessCheck = vi.fn().mockRejectedValue(new Error('database down'));
    const app = createApp({
      uploadPath: createTempUploadPath(),
      readinessCheck,
    });

    const response = await request(app).get('/health/ready');

    expect(response.status).toBe(503);
    expect(response.body).toEqual({
      status: 'not_ready',
      dependencies: {
        database: 'down',
      },
    });
    expect(readinessCheck).toHaveBeenCalledTimes(1);
  });

  it('uses db.checkReady by default and calls it only for /health/ready', async () => {
    const readinessCheckSpy = vi.spyOn(db, 'checkReady').mockResolvedValue(undefined);
    const app = createApp({
      uploadPath: createTempUploadPath(),
    });

    expect(readinessCheckSpy).not.toHaveBeenCalled();

    const liveResponse = await request(app).get('/health/live');

    expect(liveResponse.status).toBe(200);
    expect(liveResponse.body).toEqual({ status: 'live' });
    expect(readinessCheckSpy).not.toHaveBeenCalled();

    const readyResponse = await request(app).get('/health/ready');

    expect(readyResponse.status).toBe(200);
    expect(readyResponse.body).toEqual({ status: 'ready' });
    expect(readinessCheckSpy).toHaveBeenCalledTimes(1);
  });
});
