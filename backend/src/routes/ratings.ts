import { Router } from 'express';
import {
  submitRating,
  getRatingSummary,
  exportRatings,
  getGameRatings,
} from '../controllers/ratingController';
import { authMiddleware, studentMiddleware, teacherMiddleware } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { submitRatingSchema } from '../schemas/ratings';

const router = Router();

router.post('/', authMiddleware, studentMiddleware, validateBody(submitRatingSchema), submitRating);
router.get('/summary/:gameId', getRatingSummary);
router.get('/export', authMiddleware, teacherMiddleware, exportRatings);
router.get('/:gameId', getGameRatings);

export default router;
