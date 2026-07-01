import { AsyncLocalStorage } from 'async_hooks';
import { randomUUID } from 'crypto';
import { type Request, type RequestHandler } from 'express';

import {
  logger as defaultLogger,
  type JsonLogger,
} from '../observability/logger';
import {
  metrics as defaultMetrics,
  type InMemoryMetrics,
} from '../observability/metrics';

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
    }
  }
}

export interface RequestContext {
  requestId: string;
}

export interface RequestContextMiddlewareOptions {
  metrics?: InMemoryMetrics;
  logger?: JsonLogger;
  generateRequestId?: () => string;
  now?: () => number;
}

const requestContextStorage = new AsyncLocalStorage<RequestContext>();

const suppliedRequestId = (req: Request) => {
  const header = req.headers['x-request-id'];
  const value = Array.isArray(header) ? header[0] : header;
  return value?.trim() || undefined;
};

const templateRoute = (req: Request) => {
  const routePath = req.route?.path;
  if (typeof routePath === 'string') {
    return `${req.baseUrl || ''}${routePath}` || '/';
  }

  return req.path || 'unknown';
};

export const getRequestContext = () => requestContextStorage.getStore();
export const getRequestId = () => getRequestContext()?.requestId;

export const createRequestContextMiddleware = (
  options: RequestContextMiddlewareOptions = {}
): RequestHandler => {
  const metrics = options.metrics ?? defaultMetrics;
  const logger = options.logger ?? defaultLogger;
  const generateRequestId = options.generateRequestId ?? randomUUID;
  const now = options.now ?? Date.now;

  return (req, res, next) => {
    const requestId = suppliedRequestId(req) ?? generateRequestId();
    const startedAt = now();

    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    res.once('finish', () => {
      const durationMs = nonNegativeDuration(now() - startedAt);
      const fields = {
        requestId,
        method: req.method,
        route: templateRoute(req),
        statusCode: res.statusCode,
        durationMs,
      };

      metrics.recordApiRequest(fields);
      logger.info('http_request_completed', fields);
    });

    requestContextStorage.run({ requestId }, next);
  };
};

const nonNegativeDuration = (durationMs: number) =>
  Number.isFinite(durationMs) ? Math.max(0, durationMs) : 0;

export const requestContextMiddleware = createRequestContextMiddleware();

export default requestContextMiddleware;
