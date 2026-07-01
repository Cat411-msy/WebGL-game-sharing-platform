import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { createRequestContextMiddleware } from '../../src/middleware/requestContext';
import { InMemoryMetrics } from '../../src/observability/metrics';
import { createMetricsRouter } from '../../src/routes/metrics';

describe('metrics api', () => {
  it('returns the current in-memory operational metrics as JSON', async () => {
    const metrics = new InMemoryMetrics();
    metrics.setQueueDepths({
      queued: 3,
      running: 1,
      retryWait: 2,
      dead: 0,
    });
    metrics.recordProcessing({ success: false, durationMs: 40 });

    const app = express();
    app.use(createRequestContextMiddleware({
      metrics,
      logger: { info: () => undefined, warn: () => undefined, error: () => undefined },
      generateRequestId: () => 'metrics-request',
    }));
    app.get('/api/games/:id', (_req, res) => res.status(200).json({ ok: true }));
    app.use('/metrics', createMetricsRouter(metrics));

    await request(app).get('/api/games/7');
    const response = await request(app).get('/metrics');

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.queueDepth).toEqual({
      queued: 3,
      running: 1,
      retryWait: 2,
      dead: 0,
      total: 6,
    });
    expect(response.body.processing).toMatchObject({
      total: 1,
      failures: 1,
      failureRate: 1,
    });
    expect(response.body.api.requests).toContainEqual({
      method: 'GET',
      route: '/api/games/:id',
      statusCode: 200,
      count: 1,
    });
  });
});
