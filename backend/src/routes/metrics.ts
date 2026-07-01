import { Router } from 'express';

import {
  metrics as defaultMetrics,
  type InMemoryMetrics,
} from '../observability/metrics';

export const createMetricsRouter = (metrics: InMemoryMetrics = defaultMetrics) => {
  const router = Router();

  router.get('/', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json(metrics.getSnapshot());
  });

  return router;
};

export default createMetricsRouter;
