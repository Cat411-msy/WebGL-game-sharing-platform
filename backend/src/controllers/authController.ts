import { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import db from '../utils/db';
import { generateToken } from '../utils/jwt';
import { getPublicRegistrationRole } from './authPolicy';
import dotenv from 'dotenv';

dotenv.config();

export const login = (req: Request, res: Response) => {
  const { student_id, password } = req.body;

  if (!student_id || !password) {
    return res.status(400).json({ error: '学号和密码不能为空' });
  }

  db.get('SELECT * FROM users WHERE student_id = ?', [student_id], (err, row: any) => {
    if (err) {
      return res.status(500).json({ error: '数据库查询失败' });
    }

    if (!row) {
      return res.status(401).json({ error: '学号或密码错误' });
    }

    if (row.status !== 'active') {
      return res.status(403).json({
        error: {
          code: 'ACCOUNT_DISABLED',
          message: 'Account is disabled',
        },
      });
    }

    bcrypt.compare(password, row.password, (bcryptErr, result) => {
      if (bcryptErr) {
        return res.status(500).json({ error: '密码验证失败' });
      }

      if (!result) {
        return res.status(401).json({ error: '学号或密码错误' });
      }

      const token = generateToken({
        userId: row.id,
        tokenVersion: row.token_version || 0,
        studentId: row.student_id,
        role: row.role,
      });
      db.run('UPDATE users SET last_login_at = CURRENT_TIMESTAMP WHERE id = ?', [row.id]);

      res.json({
        token,
        role: row.role,
        userId: row.id,
        studentId: row.student_id,
        name: row.name,
        mustChangePassword: Boolean(row.must_change_password),
      });
    });
  });
};

export const getMe = (req: any, res: Response) => {
  const user = req.user;
  
  if (!user) {
    return res.status(401).json({ error: '未授权' });
  }

  db.get('SELECT id, student_id, name, role, must_change_password FROM users WHERE id = ?', [user.userId], (err, row: any) => {
    if (err) {
      return res.status(500).json({ error: '数据库查询失败' });
    }

    if (!row) {
      return res.status(404).json({ error: '用户不存在' });
    }

    res.json({
      id: row.id,
      studentId: row.student_id,
      name: row.name,
      role: row.role,
      mustChangePassword: Boolean(row.must_change_password),
    });
  });
};

export const register = (req: Request, res: Response) => {
  const { student_id, password, name } = req.body;
  const role = getPublicRegistrationRole(req.body?.role);

  if (!student_id || !password || !name) {
    return res.status(400).json({ error: '学号、密码和姓名不能为空' });
  }

  bcrypt.hash(password, parseInt(process.env.BCRYPT_ROUNDS || '10'), (err, hash) => {
    if (err) {
      return res.status(500).json({ error: '密码加密失败' });
    }

    db.run(
      'INSERT INTO users (student_id, password, name, role) VALUES (?, ?, ?, ?)',
      [student_id, hash, name, role],
      function (this: { lastID: number }, insertErr) {
        if (insertErr) {
          if (insertErr.message.includes('UNIQUE constraint failed') || insertErr.message.includes('Duplicate entry')) {
            return res.status(400).json({ error: '该学号已注册' });
          }
          return res.status(500).json({ error: '用户注册失败' });
        }

        const token = generateToken({
          userId: this.lastID,
          tokenVersion: 0,
          studentId: student_id,
          role,
        });

        res.status(201).json({
          message: '注册成功',
          token,
          role,
          userId: this.lastID,
          studentId: student_id,
          name,
          mustChangePassword: false,
        });
      }
    );
  });
};

export const changePassword = async (req: any, res: Response) => {
  const userId = req.user?.userId;
  const { currentPassword, newPassword } = req.body;
  const connection = await db.pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows]: any = await connection.query(
      'SELECT password, token_version FROM users WHERE id = ? FOR UPDATE',
      [userId]
    );
    if (!rows[0]) {
      await connection.rollback();
      return res.status(404).json({ error: 'User not found' });
    }
    if (!(await bcrypt.compare(currentPassword, rows[0].password))) {
      await connection.rollback();
      return res.status(400).json({
        error: { code: 'CURRENT_PASSWORD_INVALID', message: 'Current password is incorrect' },
      });
    }
    const passwordHash = await bcrypt.hash(
      newPassword,
      Number(process.env.BCRYPT_ROUNDS || 10)
    );
    const tokenVersion = Number(rows[0].token_version) + 1;
    await connection.query(
      `UPDATE users SET password = ?, must_change_password = FALSE,
       token_version = ?, password_changed_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [passwordHash, tokenVersion, userId]
    );
    await connection.commit();
    return res.json({
      message: 'Password changed',
      mustChangePassword: false,
      token: generateToken({ userId, tokenVersion }),
    });
  } catch {
    await connection.rollback();
    return res.status(500).json({ error: 'Failed to change password' });
  } finally {
    connection.release();
  }
};
