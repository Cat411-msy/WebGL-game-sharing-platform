import { randomUUID } from 'crypto';
import { Response } from 'express';
import {
  acceptHeartbeatSeconds,
  canCompleteLegacy,
  LEGACY_COMPLETION_SECONDS,
  PLAY_SESSION_STALE_SECONDS,
} from '../domain/playSessionPolicy';
import db from '../utils/db';

type PlaySessionRow = {
  id: string;
  user_id: number;
  game_id: number;
  status: 'active' | 'completed' | 'expired';
  active_seconds: number;
  completion_source: 'game_event' | 'legacy_confirm' | null;
  game_status: string;
  elapsed_seconds?: number;
};

const serialize = (row: PlaySessionRow) => ({
  id: row.id,
  status: row.status,
  activeSeconds: Number(row.active_seconds || 0),
  requiredSeconds: LEGACY_COMPLETION_SECONDS,
  canCompleteLegacy: row.status === 'active' && canCompleteLegacy(Number(row.active_seconds || 0)),
  completionSource: row.completion_source || undefined,
});

const findOwnedSession = async (id: string, userId: number) => {
  const [rows]: any = await db.pool.query(
    `SELECT ps.*, g.status AS game_status,
            TIMESTAMPDIFF(SECOND, COALESCE(ps.last_heartbeat_at, ps.started_at), CURRENT_TIMESTAMP) AS elapsed_seconds
     FROM play_sessions ps
     JOIN games g ON g.id = ps.game_id
     WHERE ps.id = ? AND ps.user_id = ?`,
    [id, userId]
  );
  return rows[0] as PlaySessionRow | undefined;
};

const expireIfStale = async (session?: PlaySessionRow) => {
  if (
    session?.status === 'active'
    && Number(session.elapsed_seconds || 0) > PLAY_SESSION_STALE_SECONDS
  ) {
    await db.pool.query(
      `UPDATE play_sessions SET status = 'expired', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [session.id]
    );
    session.status = 'expired';
  }
  return session;
};

const sendSessionError = (res: Response, session?: PlaySessionRow) => {
  if (!session) {
    res.status(404).json({ error: '试玩会话不存在' });
    return true;
  }
  if (session.game_status !== 'published') {
    res.status(409).json({ error: '游戏未发布', code: 'GAME_NOT_PUBLISHED' });
    return true;
  }
  if (session.status === 'expired') {
    res.status(410).json({ error: '试玩会话已过期', code: 'PLAY_SESSION_EXPIRED' });
    return true;
  }
  return false;
};

export const startPlaySession = async (req: any, res: Response) => {
  const gameId = Number(req.params.id);
  const userId = req.user?.userId;
  const [games]: any = await db.pool.query('SELECT id, status FROM games WHERE id = ?', [gameId]);
  const game = games[0];
  if (!game) return res.status(404).json({ error: '游戏不存在' });
  if (game.status !== 'published') {
    return res.status(409).json({ error: '游戏未发布', code: 'GAME_NOT_PUBLISHED' });
  }

  await db.pool.query(
    `UPDATE play_sessions
     SET status = 'expired', updated_at = CURRENT_TIMESTAMP
     WHERE user_id = ? AND game_id = ? AND status = 'active'
       AND TIMESTAMPDIFF(SECOND, COALESCE(last_heartbeat_at, started_at), CURRENT_TIMESTAMP) > ?`,
    [userId, gameId, PLAY_SESSION_STALE_SECONDS]
  );
  const [activeRows]: any = await db.pool.query(
    `SELECT * FROM play_sessions
     WHERE user_id = ? AND game_id = ? AND status = 'active'
     ORDER BY updated_at DESC LIMIT 1`,
    [userId, gameId]
  );
  if (activeRows[0]) return res.status(200).json(serialize(activeRows[0]));

  const id = randomUUID();
  await db.pool.query(
    `INSERT INTO play_sessions
     (id, user_id, game_id, status, active_seconds, started_at, last_heartbeat_at)
     VALUES (?, ?, ?, 'active', 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
    [id, userId, gameId]
  );
  const session = await findOwnedSession(id, userId);
  return res.status(201).json(serialize(session!));
};

export const heartbeat = async (req: any, res: Response) => {
  const session = await expireIfStale(await findOwnedSession(req.params.id, req.user?.userId));
  if (sendSessionError(res, session)) return;
  if (session!.status === 'completed') return res.json(serialize(session!));

  const accepted = acceptHeartbeatSeconds(Number(session!.elapsed_seconds || 0));
  await db.pool.query(
    `UPDATE play_sessions
     SET active_seconds = active_seconds + ?, last_heartbeat_at = CURRENT_TIMESTAMP,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = ? AND status = 'active'`,
    [accepted, session!.id]
  );
  const updated = await findOwnedSession(session!.id, req.user?.userId);
  return res.json(serialize(updated!));
};

const complete = (source: 'game_event' | 'legacy_confirm') => async (req: any, res: Response) => {
  const session = await expireIfStale(await findOwnedSession(req.params.id, req.user?.userId));
  if (sendSessionError(res, session)) return;
  if (session!.status === 'completed') return res.json(serialize(session!));
  if (!canCompleteLegacy(Number(session!.active_seconds || 0))) {
    return res.status(409).json({
      error: '有效试玩时间不足 60 秒',
      code: 'PLAY_SESSION_INCOMPLETE',
      ...serialize(session!),
    });
  }
  await db.pool.query(
    `UPDATE play_sessions
     SET status = 'completed', completed_at = CURRENT_TIMESTAMP,
         completion_source = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ? AND status = 'active'`,
    [source, session!.id]
  );
  const updated = await findOwnedSession(session!.id, req.user?.userId);
  return res.json(serialize(updated!));
};

export const completeEvent = complete('game_event');
export const completeLegacy = complete('legacy_confirm');

export const getPlayStatus = async (req: any, res: Response) => {
  const [rows]: any = await db.pool.query(
    `SELECT ps.*, g.status AS game_status,
            TIMESTAMPDIFF(SECOND, COALESCE(ps.last_heartbeat_at, ps.started_at), CURRENT_TIMESTAMP) AS elapsed_seconds
     FROM play_sessions ps
     JOIN games g ON g.id = ps.game_id
     WHERE ps.user_id = ? AND ps.game_id = ?
     ORDER BY ps.updated_at DESC LIMIT 1`,
    [req.user?.userId, Number(req.params.id)]
  );
  if (!rows[0]) {
    return res.status(404).json({ error: '尚未开始试玩', code: 'PLAY_SESSION_REQUIRED' });
  }
  const session = await expireIfStale(rows[0]);
  if (sendSessionError(res, session)) return;
  return res.json(serialize(session!));
};
