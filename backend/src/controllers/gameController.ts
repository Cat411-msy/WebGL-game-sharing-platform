import { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import db from '../utils/db';
import {
  assertOssConfigured,
  createOssClient,
  createStsClient,
  getOssConfig,
  MAX_WEBGL_ZIP_SIZE,
} from '../utils/ossClient';
import { createUploadSessionRepository } from '../repositories/uploadSessionRepository';
import { issueUploadSession, UploadSessionError } from '../services/uploadSessionService';
import {
  UploadCompletionError,
  verifyUploadCompletion,
} from '../services/uploadCompletion';
import dotenv from 'dotenv';
import { clearDeletingGames, deleteGameCompletely, GameDeletionError } from '../services/gameDeletion';

dotenv.config();

const uploadPath = process.env.UPLOAD_PATH || './public/games';
const dailyUploadSessionLimit = Number(process.env.UPLOAD_DAILY_SESSION_LIMIT || 3);

export const createGame = (req: any, res: Response) => {
  const { title, category, description, play_instructions, author_display_name } = req.body;
  const authorId = req.user?.userId;
  const authorDisplayName = String(author_display_name || '').trim();

  if (!title || !category) {
    return res.status(400).json({ error: '标题和分类不能为空' });
  }

  if (!authorDisplayName) {
    return res.status(400).json({ error: '作者名不能为空' });
  }

  let iconPath = '';
  if (req.file) {
    iconPath = `/images/${req.file.filename}`;
    fs.renameSync(req.file.path, path.join(uploadPath, 'images', req.file.filename));
  }

  db.run(
    'INSERT INTO games (title, category, icon_path, description, play_instructions, author_display_name, status, author_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [title, category, iconPath, description || '', play_instructions, authorDisplayName, 'draft', authorId],
    function (this: { lastID: number }, err) {
      if (err) {
        return res.status(500).json({ error: '创建游戏失败' });
      }

      const gameId = this.lastID;

      db.run(
        'INSERT INTO preheat_stats (game_id, click_count, interest_count) VALUES (?, ?, ?)',
        [gameId, 0, 0],
        (statsErr) => {
          if (statsErr) {
            return res.status(500).json({ error: '创建统计记录失败' });
          }

          res.status(201).json({
            id: gameId,
            title,
            category,
            icon_path: iconPath,
            description,
            play_instructions,
            author_display_name: authorDisplayName,
            status: 'draft',
            author_id: authorId,
          });
        }
      );
    }
  );
};

export const updateGame = (req: any, res: Response) => {
  const { id } = req.params;
  const { title, category, description, play_instructions, author_display_name } = req.body;
  const userId = req.user?.userId;

  db.get('SELECT * FROM games WHERE id = ?', [id], (err, game: any) => {
    if (err) {
      return res.status(500).json({ error: '查询游戏失败' });
    }

    if (!game) {
      return res.status(404).json({ error: '游戏不存在' });
    }

    if (game.author_id !== userId && !['teacher', 'superadmin'].includes(req.user?.role)) {
      return res.status(403).json({ error: '无权限修改此游戏' });
    }

    let updateFields: string[] = [];
    let updateValues: any[] = [];

    if (title) {
      updateFields.push('title = ?');
      updateValues.push(title);
    }
    if (category) {
      updateFields.push('category = ?');
      updateValues.push(category);
    }
    if (description !== undefined) {
      updateFields.push('description = ?');
      updateValues.push(description);
    }
    if (play_instructions !== undefined) {
      updateFields.push('play_instructions = ?');
      updateValues.push(play_instructions);
    }
    if (author_display_name !== undefined) {
      updateFields.push('author_display_name = ?');
      updateValues.push(String(author_display_name).trim());
    }

    if (req.file) {
      const iconPath = `/images/${req.file.filename}`;
      fs.renameSync(req.file.path, path.join(uploadPath, 'images', req.file.filename));
      updateFields.push('icon_path = ?');
      updateValues.push(iconPath);
    }

    if (updateFields.length === 0) {
      return res.status(400).json({ error: '没有提供更新字段' });
    }

    updateValues.push(id);

    db.run(
      `UPDATE games SET ${updateFields.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      updateValues,
      (updateErr) => {
        if (updateErr) {
          return res.status(500).json({ error: '更新游戏失败' });
        }

        res.json({ message: '更新成功' });
      }
    );
  });
};

export const adminUpdateGame = async (req: any, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: '无效的游戏 ID' });
  const { title, category, description, play_instructions, author_display_name } = req.body;
  const connection = await db.pool.getConnection();
  let newIconPath: string | undefined;
  try {
    await connection.beginTransaction();
    const [rows]: any = await connection.query(
      `SELECT icon_path FROM games WHERE id = ? AND status = 'published' FOR UPDATE`,
      [id]
    );
    if (!rows[0]) {
      await connection.rollback();
      return res.status(409).json({ error: '只有已发布游戏可以编辑' });
    }
    if (req.file) {
      newIconPath = `/images/${req.file.filename}`;
      await fs.promises.rename(req.file.path, path.join(uploadPath, 'images', req.file.filename));
    }
    await connection.query(
      `UPDATE games SET title = ?, category = ?, description = ?, play_instructions = ?,
         author_display_name = ?, icon_path = COALESCE(?, icon_path), updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND status = 'published'`,
      [title, category, description, play_instructions, String(author_display_name).trim(), newIconPath || null, id]
    );
    await connection.commit();
    const oldIcon = rows[0].icon_path as string | null;
    if (newIconPath && oldIcon?.startsWith('/images/')) {
      await fs.promises.rm(path.join(uploadPath, oldIcon.replace(/^\/+/, '')), { force: true });
    }
    return res.json({ message: '游戏信息更新成功', id });
  } catch {
    await connection.rollback();
    return res.status(500).json({ error: '更新游戏失败' });
  } finally {
    connection.release();
  }
};

export const offlineGame = async (req: any, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: '无效的游戏 ID' });
  try {
    const [result]: any = await db.pool.query(
      `UPDATE games SET status = 'offline', updated_at = CURRENT_TIMESTAMP
       WHERE id = ? AND status = 'published'`,
      [id]
    );
    if (result.affectedRows !== 1) return res.status(409).json({ error: '只有已发布游戏可以下架' });
    return res.json({ message: '游戏已下架', id, status: 'offline' });
  } catch {
    return res.status(500).json({ error: '下架游戏失败' });
  }
};

export const deleteAdminGame = async (req: any, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: '无效的游戏 ID' });
  try {
    const result = await deleteGameCompletely(id, {
      userId: req.user.userId,
      role: req.user.role,
    }, { cleanupFailureMode: 'remove-record' });
    return res.json({ message: '游戏及全部关联数据已删除', ...result });
  } catch (error) {
    if (error instanceof GameDeletionError) {
      const status = error.code === 'NOT_FOUND' ? 404 : error.code === 'DELETE_CONFLICT' ? 409 : 500;
      return res.status(status).json({ error: error.message, code: error.code });
    }
    return res.status(500).json({ error: '删除游戏失败' });
  }
};

export const clearDeletingAdminGames = async (req: any, res: Response) => {
  try {
    const result = await clearDeletingGames({
      userId: req.user.userId,
      role: req.user.role,
    });
    return res.json({ message: '删除中的游戏条目已清理', ...result });
  } catch {
    return res.status(500).json({ error: '清理删除中的游戏失败' });
  }
};

export const createUploadSession = async (req: any, res: Response) => {
  const { id } = req.params;
  const { fileName = 'source.zip', fileSize = 0, clientRequestId } = req.body;
  const userId = req.user?.userId;

  if (req.user?.role !== 'student') return res.status(403).json({ error: 'Only students can upload game files' });
  if (!clientRequestId || String(clientRequestId).length > 100) return res.status(400).json({ error: 'clientRequestId is required' });
  if (!String(fileName).toLowerCase().endsWith('.zip')) return res.status(400).json({ error: 'Only Unity WebGL ZIP files are supported' });
  if (Number(fileSize) <= 0 || Number(fileSize) > MAX_WEBGL_ZIP_SIZE) return res.status(400).json({ error: 'ZIP size is outside the allowed range' });

  try {
    assertOssConfigured();
    const [rows]: any = await db.pool.query('SELECT id, author_id FROM games WHERE id = ?', [id]);
    const game = rows[0];
    if (!game) return res.status(404).json({ error: 'Game not found' });
    if (game.author_id !== userId) return res.status(403).json({ error: 'You can only upload your own game' });

    const config = getOssConfig();
    const repository = createUploadSessionRepository(db.pool);
    const session = await issueUploadSession({
      gameId: Number(id), userId, clientRequestId: String(clientRequestId),
      filename: String(fileName), declaredSize: Number(fileSize), now: new Date(),
    }, {
      repository, config, createId: randomUUID, dailySessionLimit: dailyUploadSessionLimit,
      issueCredentials: async (objectKey, sessionId) => {
        const policy = { Version: '1', Statement: [{
          Effect: 'Allow',
          Action: ['oss:PutObject', 'oss:InitiateMultipartUpload', 'oss:UploadPart', 'oss:CompleteMultipartUpload', 'oss:AbortMultipartUpload'],
          Resource: [`acs:oss:*:*:${config.bucket}/${objectKey}`],
        }] };
        const result = await createStsClient().assumeRole(config.stsRoleArn, JSON.stringify(policy), 3600, `upload-${sessionId}`);
        return {
          accessKeyId: result.credentials.AccessKeyId,
          accessKeySecret: result.credentials.AccessKeySecret,
          securityToken: result.credentials.SecurityToken,
          expiresAt: new Date(result.credentials.Expiration),
        };
      },
    });

    await db.pool.query(`UPDATE games SET status = 'uploading', current_upload_session_id = ?, zip_oss_key = ?, file_size = ?, processing_progress = 0, error_message = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [session.uploadSessionId, session.objectKey, session.declaredSize, id]);
    return res.json({
      uploadSessionId: session.uploadSessionId, region: session.region, bucket: session.bucket,
      objectKey: session.objectKey, maxSize: MAX_WEBGL_ZIP_SIZE, expiresAt: session.expiresAt,
      sessionExpiresAt: session.sessionExpiresAt, credentials: {
        accessKeyId: session.credentials.accessKeyId,
        accessKeySecret: session.credentials.accessKeySecret,
        securityToken: session.credentials.securityToken,
      },
    });
  } catch (err) {
    if (err instanceof UploadSessionError) {
      const status = err.code === 'UPLOAD_DAILY_LIMIT' ? 429 : 409;
      return res.status(status).json({ error: err.message, code: err.code });
    }
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create upload session' });
  }
};

export const completeUpload = async (req: any, res: Response) => {
  const { id } = req.params;
  const { uploadSessionId } = req.body;
  const userId = req.user?.userId;
  if (req.user?.role !== 'student') return res.status(403).json({ error: 'Only students can complete uploads' });
  if (!uploadSessionId) return res.status(400).json({ error: 'uploadSessionId is required' });

  const connection = await db.pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows]: any = await connection.query(`SELECT us.*, g.author_id, g.current_upload_session_id FROM upload_sessions us JOIN games g ON g.id = us.game_id WHERE us.id = ? AND us.game_id = ? FOR UPDATE`, [uploadSessionId, id]);
    const session = rows[0];
    if (!session) { await connection.rollback(); return res.status(404).json({ error: 'Upload session not found' }); }
    if (session.user_id !== userId || session.author_id !== userId) { await connection.rollback(); return res.status(403).json({ error: 'Upload session does not belong to this user' }); }
    if (session.current_upload_session_id !== uploadSessionId) { await connection.rollback(); return res.status(409).json({ error: 'Upload session has been superseded' }); }

    const verification = await verifyUploadCompletion({
      session: { id: session.id, status: session.status, uploadObjectKey: session.upload_oss_key, declaredSize: Number(session.declared_size), sessionExpiresAt: new Date(session.session_expires_at) },
      now: new Date(),
      headObject: async (objectKey) => {
        const result: any = await createOssClient().head(objectKey);
        const headers = result?.res?.headers ?? result?.meta ?? {};
        return { size: Number(headers['content-length'] ?? headers.contentLength), etag: headers.etag, crc64: headers['x-oss-hash-crc64ecma'] };
      },
    });

    if (verification.kind === 'verified') {
      await connection.query(`UPDATE upload_sessions SET status = 'enqueued', actual_size = ?, object_etag = ?, object_crc64 = ?, verified_at = CURRENT_TIMESTAMP, enqueued_at = CURRENT_TIMESTAMP WHERE id = ?`, [verification.actualSize, verification.etag ?? null, verification.crc64 ?? null, uploadSessionId]);
      await connection.query(`INSERT INTO processing_jobs (upload_session_id, game_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE upload_session_id = VALUES(upload_session_id)`, [uploadSessionId, id]);
      await connection.query(`UPDATE games SET status = 'processing', file_size = ?, processing_progress = 0, error_message = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [verification.actualSize, id]);
    }
    await connection.commit();
    return res.json({ message: 'Upload verified and queued for processing', status: 'processing', uploadSessionId, idempotent: verification.kind === 'already_verified' });
  } catch (err) {
    await connection.rollback();
    if (err instanceof UploadCompletionError) return res.status(err.code === 'OBJECT_NOT_FOUND' ? 404 : 409).json({ error: err.message, code: err.code });
    return res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to complete upload' });
  } finally {
    connection.release();
  }
};
export const getProcessingStatus = async (req: any, res: Response) => {
  const { id } = req.params;
  const userId = req.user?.userId;

  try {
    const [rows]: any = await db.pool.query(
      `SELECT id, author_id, status, processing_progress, error_message, webgl_path, play_base_url, entry_url
       FROM games WHERE id = ?`,
      [id]
    );
    const game = rows[0];
    if (!game) {
      return res.status(404).json({ error: '游戏不存在' });
    }

    if (game.author_id !== userId && !['teacher', 'superadmin'].includes(req.user?.role)) {
      return res.status(403).json({ error: '无权查看此游戏处理状态' });
    }

    res.json({
      id: game.id,
      status: game.status,
      progress: game.processing_progress || 0,
      error_message: game.error_message,
      webgl_path: game.webgl_path,
      play_base_url: game.play_base_url,
      entry_url: game.entry_url,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : '查询处理状态失败';
    res.status(500).json({ error: message });
  }
};

export const getAdminGames = async (req: any, res: Response) => {
  try {
    const [rows]: any = await db.pool.query(
      `SELECT g.id, g.title, g.category, g.icon_path, g.description, g.play_instructions, g.status,
              g.webgl_path, g.zip_oss_key, g.play_base_url, g.entry_url,
              g.file_size, g.processing_progress, g.error_message,
              g.author_id, g.created_at, g.updated_at, g.online_at,
              g.author_display_name,
              COALESCE(g.author_display_name, u.name) as author_name, u.student_id as author_student_id,
              COALESCE(s.click_count, 0) as click_count,
              COALESCE(s.interest_count, 0) as interest_count,
              COALESCE(r.average_score, 0) as average_score,
              COALESCE(r.rating_count, 0) as rating_count
       FROM games g
       LEFT JOIN users u ON g.author_id = u.id
       LEFT JOIN preheat_stats s ON g.id = s.game_id
       LEFT JOIN (
         SELECT game_id, AVG(score) as average_score, COUNT(id) as rating_count
         FROM ratings
         GROUP BY game_id
       ) r ON g.id = r.game_id
       ORDER BY FIELD(g.status, 'failed', 'processing', 'uploading', 'preheat', 'published', 'draft', 'offline'),
                g.updated_at DESC`
    );

    res.json(rows);
  } catch (err) {
    const message = err instanceof Error ? err.message : '查询管理游戏列表失败';
    res.status(500).json({ error: message });
  }
};

export const batchPublishGames = async (req: any, res: Response) => {
  const rawGameIds = Array.isArray(req.body?.gameIds) ? req.body.gameIds : [];
  const gameIds: number[] = Array.from(
    new Set(rawGameIds.map((id: unknown) => Number(id)).filter((id: number): id is number => Number.isInteger(id) && id > 0))
  );

  if (gameIds.length === 0) {
    return res.status(400).json({ error: '请提供要发布的游戏 ID 列表' });
  }

  const placeholders = gameIds.map(() => '?').join(',');
  const published: Array<{ id: number; status: string }> = [];
  const failed: Array<{ id: number; error: string }> = [];

  try {
    const [rows]: any = await db.pool.query(`SELECT id, status, webgl_path, entry_url FROM games WHERE id IN (${placeholders})`, gameIds);
    const gamesById = new Map(rows.map((game: any) => [Number(game.id), game]));

    for (const gameId of gameIds) {
      const game: any = gamesById.get(gameId);
      if (!game) {
        failed.push({ id: gameId, error: '游戏不存在' });
        continue;
      }

      if (game.status !== 'preheat') {
        failed.push({ id: gameId, error: '只有预热状态的游戏可以发布' });
        continue;
      }

      if (!game.webgl_path && !game.entry_url) {
        failed.push({ id: gameId, error: 'WebGL 文件尚未处理完成' });
        continue;
      }

      await db.pool.query(
        'UPDATE games SET status = ?, online_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
        ['published', gameId]
      );
      published.push({ id: gameId, status: 'published' });
    }

    res.json({ published, failed });
  } catch (err) {
    const message = err instanceof Error ? err.message : '批量发布失败';
    res.status(500).json({ error: message, published, failed });
  }
};

export const publishGame = (req: any, res: Response) => {
  const { id } = req.params;
  const userId = req.user?.userId;

  db.get('SELECT * FROM games WHERE id = ?', [id], (err, game: any) => {
    if (err) {
      return res.status(500).json({ error: '查询游戏失败' });
    }

    if (!game) {
      return res.status(404).json({ error: '游戏不存在' });
    }

    if (game.author_id !== userId && !['teacher', 'superadmin'].includes(req.user?.role)) {
      return res.status(403).json({ error: '无权限发布此游戏' });
    }

    if (game.status !== 'preheat') {
      return res.status(400).json({ error: '游戏必须完成预热后才能发布' });
    }

    if (!game.webgl_path && !game.entry_url) {
      return res.status(400).json({ error: '请先上传并处理 WebGL 文件' });
    }

    db.run(
      'UPDATE games SET status = ?, online_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      ['published', id],
      (updateErr) => {
        if (updateErr) {
          return res.status(500).json({ error: '发布失败' });
        }

        res.json({ message: '发布成功', status: 'published' });
      }
    );
  });
};

export const getPreheatGames = (req: Request, res: Response) => {
  db.all(
    `SELECT g.id, g.title, g.category, g.icon_path, g.description, g.play_instructions, g.status,
            g.author_display_name, COALESCE(g.author_display_name, u.name) as author_name,
            g.webgl_path, g.play_base_url, g.entry_url, g.processing_progress, g.error_message,
            s.click_count, s.interest_count 
     FROM games g 
     LEFT JOIN users u ON g.author_id = u.id
     LEFT JOIN preheat_stats s ON g.id = s.game_id 
     WHERE g.status = 'preheat'`,
    (err, rows: any[]) => {
      if (err) {
        return res.status(500).json({ error: '查询失败' });
      }

      res.json(rows);
    }
  );
};

export const getGamePreview = (req: Request, res: Response) => {
  const { id } = req.params;

  db.get(
    `SELECT g.id, g.title, g.category, g.icon_path, g.description, g.play_instructions, g.status,
            g.author_display_name, COALESCE(g.author_display_name, u.name) as author_name,
            g.webgl_path, g.play_base_url, g.entry_url, g.processing_progress, g.error_message,
            s.click_count, s.interest_count 
     FROM games g 
     LEFT JOIN users u ON g.author_id = u.id
     LEFT JOIN preheat_stats s ON g.id = s.game_id 
     WHERE g.id = ? AND g.status = 'preheat'`,
    [id],
    (err, game: any) => {
      if (err) {
        return res.status(500).json({ error: '查询失败' });
      }

      if (!game) {
        return res.status(404).json({ error: '游戏不存在或已上线' });
      }

      db.run(
        'UPDATE preheat_stats SET click_count = click_count + 1, updated_at = CURRENT_TIMESTAMP WHERE game_id = ?',
        [id],
        (updateErr) => {
          if (updateErr) {
            console.error('更新点击量失败:', updateErr);
          }
        }
      );

      res.json(game);
    }
  );
};

export const getPreviewGame = getGamePreview;

export const toggleInterest = (req: any, res: Response) => {
  const { id } = req.params;
  const userId = req.user?.userId;

  db.get('SELECT * FROM games WHERE id = ? AND status = ?', [id, 'preheat'], (err, game) => {
    if (err) {
      return res.status(500).json({ error: '查询游戏失败' });
    }

    if (!game) {
      return res.status(404).json({ error: '游戏不存在或已上线' });
    }

    db.get(
      'SELECT * FROM user_interests WHERE game_id = ? AND user_id = ?',
      [id, userId],
      (interestErr, existing) => {
        if (interestErr) {
          return res.status(500).json({ error: '查询兴趣记录失败' });
        }

        if (existing) {
          db.run(
            'DELETE FROM user_interests WHERE game_id = ? AND user_id = ?',
            [id, userId],
            (deleteErr) => {
              if (deleteErr) {
                return res.status(500).json({ error: '取消兴趣失败' });
              }

              db.run(
                'UPDATE preheat_stats SET interest_count = interest_count - 1 WHERE game_id = ?',
                [id],
                () => {}
              );

              res.json({ message: '已取消感兴趣', interested: false });
            }
          );
        } else {
          db.run(
            'INSERT INTO user_interests (game_id, user_id) VALUES (?, ?)',
            [id, userId],
            (insertErr) => {
              if (insertErr) {
                return res.status(500).json({ error: '添加兴趣失败' });
              }

              db.run(
                'UPDATE preheat_stats SET interest_count = interest_count + 1 WHERE game_id = ?',
                [id],
                () => {}
              );

              res.json({ message: '已添加感兴趣', interested: true });
            }
          );
        }
      }
    );
  });
};

export const getPublishedGames = (req: Request, res: Response) => {
  db.all(
    `SELECT g.id, g.title, g.category, g.icon_path, g.description, g.play_instructions, g.webgl_path,
            g.author_display_name, COALESCE(g.author_display_name, u.name) as author_name,
            g.play_base_url, g.entry_url, g.processing_progress, g.error_message, g.online_at,
            COALESCE(AVG(r.score), 0) as average_score,
            COUNT(r.id) as rating_count
     FROM games g
     LEFT JOIN users u ON g.author_id = u.id
     LEFT JOIN ratings r ON g.id = r.game_id
     WHERE g.status = 'published'
     GROUP BY g.id`,
    (err, rows: any[]) => {
      if (err) {
        return res.status(500).json({ error: '查询失败' });
      }

      res.json(rows);
    }
  );
};

export const getGameDetail = (req: Request, res: Response) => {
  const { id } = req.params;

  db.get(
    `SELECT g.id, g.title, g.category, g.icon_path, g.description, g.play_instructions, g.webgl_path,
            g.play_base_url, g.entry_url, g.processing_progress, g.error_message,
            g.status, g.online_at, g.author_display_name,
            COALESCE(g.author_display_name, u.name) as author_name,
            COALESCE(AVG(r.score), 0) as average_score,
            COUNT(r.id) as rating_count
     FROM games g
     LEFT JOIN users u ON g.author_id = u.id
     LEFT JOIN ratings r ON g.id = r.game_id
     WHERE g.id = ? AND g.status = 'published'
     GROUP BY g.id`,
    [id],
    (err, game: any) => {
      if (err) {
        return res.status(500).json({ error: '查询失败' });
      }

      if (!game) {
        return res.status(404).json({ error: '游戏不存在或未上线' });
      }

      res.json(game);
    }
  );
};
