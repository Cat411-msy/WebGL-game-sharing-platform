import { Router } from 'express';
import {
  createTeacher,
  getAuditLogs,
  listTeachers,
  resetUserPassword,
  updateUserStatus,
} from '../controllers/adminUserController';
import {
  authMiddleware,
  superadminMiddleware,
  teacherMiddleware,
} from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import {
  createTeacherSchema,
  resetPasswordSchema,
  updateUserStatusSchema,
} from '../schemas/adminUsers';

const router = Router();

router.use(authMiddleware);
router.get('/teachers', superadminMiddleware, listTeachers);
router.post(
  '/teachers',
  superadminMiddleware,
  validateBody(createTeacherSchema),
  createTeacher
);
router.patch(
  '/users/:id/status',
  teacherMiddleware,
  validateBody(updateUserStatusSchema),
  updateUserStatus
);
router.post(
  '/users/:id/reset-password',
  teacherMiddleware,
  validateBody(resetPasswordSchema),
  resetUserPassword
);
router.get('/audit-logs', superadminMiddleware, getAuditLogs);

export default router;
