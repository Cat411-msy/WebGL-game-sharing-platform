import { Router } from 'express';
import {
  completeEvent,
  completeLegacy,
  heartbeat,
} from '../controllers/playSessionController';
import { authMiddleware, studentMiddleware } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { emptyPlaySessionBodySchema } from '../schemas/playSessions';

const router = Router();

router.post('/:id/heartbeat', authMiddleware, studentMiddleware, validateBody(emptyPlaySessionBodySchema), heartbeat);
router.post('/:id/complete-event', authMiddleware, studentMiddleware, validateBody(emptyPlaySessionBodySchema), completeEvent);
router.post('/:id/complete-legacy', authMiddleware, studentMiddleware, validateBody(emptyPlaySessionBodySchema), completeLegacy);

export default router;
