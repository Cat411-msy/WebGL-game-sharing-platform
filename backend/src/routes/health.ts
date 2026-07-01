import { Router } from 'express';

export type ReadinessCheck = () => Promise<void>;

export const createHealthRouter = (readinessCheck: ReadinessCheck) => {
  const router = Router();

  router.get('/live', (_req, res) => {
    res.status(200).json({ status: 'live' });
  });

  router.get('/ready', async (_req, res) => {
    try {
      await readinessCheck();
      res.status(200).json({ status: 'ready' });
    } catch {
      res.status(503).json({
        status: 'not_ready',
        dependencies: {
          database: 'down',
        },
      });
    }
  });

  return router;
};

export default createHealthRouter;
