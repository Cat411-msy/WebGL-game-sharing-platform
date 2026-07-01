import { Router } from 'express';
import {
  createGame,
  updateGame,
  createUploadSession,
  completeUpload,
  getProcessingStatus,
  getAdminGames,
  batchPublishGames,
  publishGame,
  getPreheatGames,
  getPreviewGame,
  toggleInterest,
  getPublishedGames,
  getGameDetail,
  adminUpdateGame,
  offlineGame,
  deleteAdminGame,
  clearDeletingAdminGames,
} from '../controllers/gameController';
import { getPlayStatus, startPlaySession } from '../controllers/playSessionController';
import { authMiddleware, studentMiddleware, teacherMiddleware } from '../middleware/auth';
import { upload } from '../middleware/upload';
import { validateBody } from '../middleware/validate';
import {
  createGameSchema,
  publishBatchSchema,
  updateGameSchema,
  uploadCompleteSchema,
  uploadSessionSchema,
  adminUpdateGameSchema,
} from '../schemas/games';
import { emptyPlaySessionBodySchema } from '../schemas/playSessions';

const router = Router();

router.post('/', authMiddleware, upload.single('icon'), validateBody(createGameSchema), createGame);
router.put('/:id', authMiddleware, upload.single('icon'), validateBody(updateGameSchema), updateGame);
router.post('/:id/upload-session', authMiddleware, validateBody(uploadSessionSchema), createUploadSession);
router.post('/:id/upload-complete', authMiddleware, validateBody(uploadCompleteSchema), completeUpload);
router.get('/:id/processing-status', authMiddleware, getProcessingStatus);
router.get('/admin/all', authMiddleware, teacherMiddleware, getAdminGames);
router.put('/admin/:id', authMiddleware, teacherMiddleware, upload.single('icon'), validateBody(adminUpdateGameSchema), adminUpdateGame);
router.post('/admin/:id/offline', authMiddleware, teacherMiddleware, offlineGame);
router.delete('/admin/deleting', authMiddleware, teacherMiddleware, clearDeletingAdminGames);
router.delete('/admin/:id', authMiddleware, teacherMiddleware, deleteAdminGame);
router.post('/admin/publish-batch', authMiddleware, teacherMiddleware, validateBody(publishBatchSchema), batchPublishGames);
router.put('/:id/publish', authMiddleware, teacherMiddleware, publishGame);
router.get('/preheat', getPreheatGames);
router.get('/:id/preview', getPreviewGame);
router.post('/:id/interest', authMiddleware, toggleInterest);
router.post('/:id/play-sessions', authMiddleware, studentMiddleware, validateBody(emptyPlaySessionBodySchema), startPlaySession);
router.get('/:id/play-status', authMiddleware, studentMiddleware, getPlayStatus);
router.get('/', getPublishedGames);
router.get('/:id', getGameDetail);

export default router;
