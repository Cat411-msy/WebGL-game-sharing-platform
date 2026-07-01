import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

import {
  createRequestContextMiddleware,
  getRequestId,
} from '../../src/middleware/requestContext';
import { InMemoryMetrics } from '../../src/observability/metrics';

describe('request context middleware', () => {
  it('accepts or generates a request id and exposes it during the request', async () => {
    const app = express();
    app.use(createRequestContextMiddleware({
      generateRequestId: () => 'generated-id',
      logger: { info: () => undefined, warn: () => undefined, error: () => undefined },
    }));
    app.get('/context', (req, res) => {
      res.json({
        requestId: req.requestId,
        asyncRequestId: getRequestId(),
      });
    });

    const supplied = await request(app)
      .get('/context')
      .set('X-Request-Id', 'caller-id');
    const generated = await request(app).get('/context');

    expect(supplied.headers['x-request-id']).toBe('caller-id');
    expect(supplied.body).toEqual({
      requestId: 'caller-id',
      asyncRequestId: 'caller-id',
    });
    expect(generated.headers['x-request-id']).toBe('generated-id');
    expect(generated.body).toEqual({
      requestId: 'generated-id',
      asyncRequestId: 'generated-id',
    });
  });

  it('records and logs the completed request using its template route', async () => {
    const metrics = new InMemoryMetrics();
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const times = [100, 125];
    const app = express();
    app.use(createRequestContextMiddleware({
      metrics,
      logger,
      generateRequestId: () => 'request-2',
      now: () => times.shift() ?? 125,
    }));
    const router = express.Router();
    router.get('/:id', (_req, res) => res.status(201).json({ ok: true }));
    app.use('/games', router);

    await request(app).get('/games/42');

    expect(metrics.getSnapshot().api.requests).toContainEqual({
      method: 'GET',
      route: '/games/:id',
      statusCode: 201,
      count: 1,
    });
    expect(logger.info).toHaveBeenCalledWith('http_request_completed', {
      requestId: 'request-2',
      method: 'GET',
      route: '/games/:id',
      statusCode: 201,
      durationMs: 25,
    });
  });
});
