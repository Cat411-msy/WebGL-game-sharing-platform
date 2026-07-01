import { describe, expect, it } from 'vitest';

import { InMemoryMetrics } from '../../src/observability/metrics';

describe('in-memory observability metrics', () => {
  it('reports queue depth by state and in total', () => {
    const metrics = new InMemoryMetrics();

    metrics.setQueueDepths({
      queued: 4,
      running: 2,
      retryWait: 1,
      dead: 3,
    });

    expect(metrics.getSnapshot().queueDepth).toEqual({
      queued: 4,
      running: 2,
      retryWait: 1,
      dead: 3,
      total: 10,
    });
  });

  it('reports processing failure rate, retries, and duration distribution', () => {
    const metrics = new InMemoryMetrics();

    metrics.recordProcessing({ success: true, durationMs: 10 });
    metrics.recordProcessing({ success: false, durationMs: 30, retryCount: 2 });
    metrics.recordProcessing({ success: true, durationMs: 20 });

    expect(metrics.getSnapshot().processing).toEqual({
      total: 3,
      failures: 1,
      failureRate: 1 / 3,
      retryCount: 2,
      durationMs: {
        count: 3,
        total: 60,
        average: 20,
        p50: 20,
        p95: 30,
        p99: 30,
        max: 30,
      },
    });
  });

  it('counts API requests by method, template route, and status', () => {
    const metrics = new InMemoryMetrics();

    metrics.recordApiRequest({
      method: 'GET',
      route: '/api/games/:id',
      statusCode: 200,
      durationMs: 8,
    });
    metrics.recordApiRequest({
      method: 'GET',
      route: '/api/games/:id',
      statusCode: 500,
      durationMs: 12,
    });

    expect(metrics.getSnapshot().api).toMatchObject({
      total: 2,
      errors: 1,
      errorRate: 0.5,
      requests: [
        {
          method: 'GET',
          route: '/api/games/:id',
          statusCode: 200,
          count: 1,
        },
        {
          method: 'GET',
          route: '/api/games/:id',
          statusCode: 500,
          count: 1,
        },
      ],
    });
  });
});
