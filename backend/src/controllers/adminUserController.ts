import bcrypt from 'bcrypt';
import { type Response } from 'express';
import db from '../utils/db';
import {
  decideUserDisable,
  type Role,
} from '../domain/accessPolicy';
import { type AuthenticatedRequest } from '../middleware/auth';
import { writeAuditLog } from '../services/auditLog';

const duplicateUser = (error: unknown) =>
  error instanceof Error && /Duplicate entry/i.test(error.message);

export const listTeachers = async (_req: AuthenticatedRequest, res: Response) => {
  const [rows]: any = await db.pool.query(
    `SELECT id, student_id AS studentId, name, role, status,
            must_change_password AS mustChangePassword
     FROM users
     WHERE role = 'teacher'
     ORDER BY created_at DESC, id DESC`
  );

  return res.json({
    teachers: rows.map((row: any) => ({
      ...row,
      mustChangePassword: Boolean(row.mustChangePassword),
    })),
  });
};

export const createTeacher = async (req: AuthenticatedRequest, res: Response) => {
  const actor = req.user!;
  const { student_id: studentId, name, password } = req.body;
  const passwordHash = await bcrypt.hash(
    password,
    Number(process.env.BCRYPT_ROUNDS || 10)
  );
  const connection = await db.pool.getConnection();

  try {
    await connection.beginTransaction();
    const [result]: any = await connection.query(
      `INSERT INTO users
         (student_id, password, name, role, status, must_change_password, created_by)
       VALUES (?, ?, ?, 'teacher', 'active', TRUE, ?)`,
      [studentId, passwordHash, name, actor.userId]
    );
    const teacherId = Number(result.insertId);
    await writeAuditLog(connection, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'teacher.create',
      targetType: 'user',
      targetId: String(teacherId),
      metadata: { studentId },
    });
    await connection.commit();

    return res.status(201).json({
      user: {
        id: teacherId,
        studentId,
        name,
        role: 'teacher',
        status: 'active',
        mustChangePassword: true,
      },
    });
  } catch (error) {
    await connection.rollback();
    if (duplicateUser(error)) {
      return res.status(409).json({ error: 'User identifier already exists' });
    }
    return res.status(500).json({ error: 'Failed to create teacher' });
  } finally {
    connection.release();
  }
};

export const updateUserStatus = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  const actor = req.user!;
  const targetId = Number(req.params.id);
  const { status } = req.body;
  const connection = await db.pool.getConnection();

  try {
    await connection.beginTransaction();
    const [targetRows]: any = await connection.query(
      `SELECT id, role, status FROM users WHERE id = ? FOR UPDATE`,
      [targetId]
    );
    const target = targetRows[0] as
      | { id: number; role: Role; status: 'active' | 'disabled' }
      | undefined;
    if (!target) {
      await connection.rollback();
      return res.status(404).json({ error: 'User not found' });
    }

    const [countRows]: any = await connection.query(
      `SELECT COUNT(*) AS count
       FROM users WHERE role = 'superadmin' AND status = 'active'`
    );
    const decision = decideUserDisable({
      actorId: actor.userId,
      targetId,
      actorRole: actor.role,
      targetRole: target.role,
      activeSuperadminCount: Number(countRows[0].count),
    });
    if (!decision.allowed) {
      await connection.rollback();
      return res.status(403).json({ error: decision.reason });
    }

    await connection.query(
      `UPDATE users
       SET status = ?,
           token_version = token_version + 1,
           disabled_at = IF(? = 'disabled', CURRENT_TIMESTAMP, NULL),
           disabled_by = IF(? = 'disabled', ?, NULL)
       WHERE id = ?`,
      [status, status, status, actor.userId, targetId]
    );
    await writeAuditLog(connection, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'user.status.update',
      targetType: 'user',
      targetId: String(targetId),
      metadata: { status, targetRole: target.role },
    });
    await connection.commit();
    return res.json({ id: targetId, status });
  } catch {
    await connection.rollback();
    return res.status(500).json({ error: 'Failed to update user status' });
  } finally {
    connection.release();
  }
};

export const resetUserPassword = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  const actor = req.user!;
  const targetId = Number(req.params.id);
  const passwordHash = await bcrypt.hash(
    req.body.temporaryPassword,
    Number(process.env.BCRYPT_ROUNDS || 10)
  );
  const connection = await db.pool.getConnection();

  try {
    await connection.beginTransaction();
    const [targetRows]: any = await connection.query(
      `SELECT id, role FROM users WHERE id = ? FOR UPDATE`,
      [targetId]
    );
    const target = targetRows[0] as { id: number; role: Role } | undefined;
    if (!target) {
      await connection.rollback();
      return res.status(404).json({ error: 'User not found' });
    }
    if (
      target.role === 'superadmin' ||
      (actor.role !== 'superadmin' && target.role !== 'student')
    ) {
      await connection.rollback();
      return res.status(403).json({ error: 'FORBIDDEN' });
    }

    await connection.query(
      `UPDATE users
       SET password = ?, must_change_password = TRUE,
           token_version = token_version + 1,
           password_changed_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [passwordHash, targetId]
    );
    await writeAuditLog(connection, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'user.password.reset',
      targetType: 'user',
      targetId: String(targetId),
      metadata: { targetRole: target.role },
    });
    await connection.commit();
    return res.json({ id: targetId, mustChangePassword: true });
  } catch {
    await connection.rollback();
    return res.status(500).json({ error: 'Failed to reset password' });
  } finally {
    connection.release();
  }
};

export const getAuditLogs = async (
  req: AuthenticatedRequest,
  res: Response
) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
  const offset = Math.max(Number(req.query.offset) || 0, 0);
  const [rows]: any = await db.pool.query(
    `SELECT id, actor_user_id AS actorUserId, actor_role AS actorRole,
            action, target_type AS targetType, target_id AS targetId,
            success, metadata, created_at AS createdAt
     FROM audit_logs
     ORDER BY id DESC
     LIMIT ? OFFSET ?`,
    [limit, offset]
  );
  return res.json({ logs: rows, limit, offset });
};
