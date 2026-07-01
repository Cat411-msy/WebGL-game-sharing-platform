import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { changePassword, login, getMe, register } from '../controllers/authController';
import { authMiddleware } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { changePasswordSchema, loginSchema, registerSchema } from '../schemas/auth';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many authentication attempts',
    },
  }),
});

router.post('/login', authLimiter, validateBody(loginSchema), login);
router.post('/register', authLimiter, validateBody(registerSchema), register);
router.post('/change-password', authMiddleware, validateBody(changePasswordSchema), changePassword);
router.get('/me', authMiddleware, getMe);

export default router;
