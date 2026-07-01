import { type NextFunction, type Request, type Response } from 'express';
import db from '../utils/db';
import { verifyToken } from '../utils/jwt';
import {
  evaluateAuthSession,
  type AuthSessionDecision,
  type SessionUserRow,
} from '../services/authSession';

type AuthenticatedUser = Extract<AuthSessionDecision, { ok: true }>['user'];

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

const findSessionUser = (userId: number): Promise<SessionUserRow | null> =>
  new Promise((resolve, reject) => {
    db.get(
      `SELECT id, student_id, name, role, status, token_version, must_change_password
       FROM users WHERE id = ?`,
      [userId],
      (error, row: SessionUserRow | undefined) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(row ?? null);
      }
    );
  });

export const authMiddleware = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const claims = verifyToken(authHeader.substring(7));
  if (!claims) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  try {
    const row = await findSessionUser(claims.userId);
    const decision = evaluateAuthSession(claims, row);
    if (!decision.ok) {
      return res.status(401).json({
        error: 'Session is no longer valid',
        code: decision.reason,
      });
    }

    req.user = decision.user;
    next();
  } catch {
    return res.status(500).json({ error: 'Authentication service unavailable' });
  }
};

export const teacherMiddleware = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.user || !['teacher', 'superadmin'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Teacher access required' });
  }
  next();
};

export const studentMiddleware = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.user || req.user.role !== 'student') {
    return res.status(403).json({ error: 'Student access required' });
  }
  next();
};

export const superadminMiddleware = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.user || req.user.role !== 'superadmin') {
    return res.status(403).json({ error: 'Superadmin access required' });
  }
  next();
};
