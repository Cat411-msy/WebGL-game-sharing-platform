import fs from 'fs';
import os from 'os';
import path from 'path';
import express from 'express';
import multer from 'multer';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type Request, type Response } from 'express';

import { createApp } from '../../src/app';
import { errorHandler } from '../../src/middleware/errorHandler';

const tempDirs: string[] = [];

const createTempUploadPath = () => {
  const basePath = fs.mkdtempSync(path.join(os.tmpdir(), 'game-review-errors-'));
  tempDirs.push(basePath);
  return basePath;
};

afterEach(() => {
  vi.restoreAllMocks();
  while (tempDirs.length > 0) {
    const tempDir = tempDirs.pop();
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  }
});

describe('error responses', () => {
  it('delegates to next when headers were already sent', () => {
    const error = new Error('boom');
    const req = {} as Request;
    const status = vi.fn();
    const json = vi.fn();
    const next = vi.fn();
    const res = {
      headersSent: true,
      status,
      json,
    } as unknown as Response;

    errorHandler(error, req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(error);
    expect(status).not.toHaveBeenCalled();
    expect(json).not.toHaveBeenCalled();
  });

  it('returns a deterministic JSON 404 for unknown routes', async () => {
    const app = createApp({
      uploadPath: createTempUploadPath(),
      readinessCheck: async () => undefined,
    });

    const response = await request(app).get('/api/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'Route not found',
      },
    });
  });

  it('returns a deterministic JSON 500 for unexpected errors', async () => {
    const writeSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const app = express();

    app.get('/boom', (_req, _res, next) => {
      next(new Error('boom'));
    });
    app.use(errorHandler);

    const response = await request(app).get('/boom');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error',
      },
    });
    const log = JSON.parse(String(writeSpy.mock.calls[0][0]));
    expect(log).toMatchObject({
      level: 'error',
      message: 'unhandled_request_error',
      error: { name: 'Error', message: 'boom' },
    });
  });

  it('returns a deterministic JSON 413 for oversized cover uploads', async () => {
    const app = express();

    app.get('/cover-too-large', (_req, _res, next) => {
      next(new multer.MulterError('LIMIT_FILE_SIZE'));
    });
    app.use(errorHandler);

    const response = await request(app).get('/cover-too-large');

    expect(response.status).toBe(413);
    expect(response.body).toEqual({
      error: {
        code: 'IMAGE_TOO_LARGE',
        message: '封面图片不能超过 20MB',
      },
    });
  });

  it('falls back for non-Error unexpected values', async () => {
    const writeSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const app = express();

    app.get('/boom', (_req, _res, next) => {
      next('boom');
    });
    app.use(errorHandler);

    const response = await request(app).get('/boom');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Internal server error',
      },
    });
    const log = JSON.parse(String(writeSpy.mock.calls[0][0]));
    expect(log).toMatchObject({
      level: 'error',
      message: 'unhandled_request_error',
      error: { name: 'UnknownError', message: 'Unknown error' },
    });
  });
});
