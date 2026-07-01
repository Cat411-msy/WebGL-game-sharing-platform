import { Request, Response } from 'express';
import db from '../utils/db';
import { calculateOverallScore } from '../domain/ratings';
import { buildRatingWorkbook } from '../services/ratingWorkbook';

const PUBLIC_RATING_AUTHOR = '匿名用户';

export const submitRating = async (req: any, res: Response) => {
  const { game_id, creativity_score, visual_score, experience_score, comment } = req.body;
  const userId = req.user?.userId;
  const score = calculateOverallScore({
    creativity: creativity_score,
    visual: visual_score,
    experience: experience_score,
  });

  const connection = await db.pool.getConnection();
  try {
    await connection.beginTransaction();
    const [games]: any = await connection.query(
      'SELECT id, status FROM games WHERE id = ? FOR UPDATE',
      [game_id]
    );
    const game = games[0];
    if (!game) {
      await connection.rollback();
      return res.status(404).json({ error: '游戏不存在' });
    }
    if (game.status !== 'published') {
      await connection.rollback();
      return res.status(409).json({ error: '游戏未发布，无法评分', code: 'GAME_NOT_PUBLISHED' });
    }

    const [completedSessions]: any = await connection.query(
      `SELECT id FROM play_sessions
       WHERE user_id = ? AND game_id = ? AND status = 'completed'
       ORDER BY completed_at DESC LIMIT 1`,
      [userId, game_id]
    );
    let session: { status: string } | undefined;
    if (!completedSessions[0]) {
      const [sessions]: any = await connection.query(
        `SELECT status FROM play_sessions
         WHERE user_id = ? AND game_id = ?
         ORDER BY updated_at DESC LIMIT 1`,
        [userId, game_id]
      );
      session = sessions[0];
    }
    if (!completedSessions[0] && !session) {
      await connection.rollback();
      return res.status(403).json({ error: '请先完成试玩后再评分', code: 'PLAY_SESSION_REQUIRED' });
    }
    const sessionStatus = session?.status;
    if (!completedSessions[0] && sessionStatus === 'expired') {
      await connection.rollback();
      return res.status(410).json({ error: '试玩会话已过期', code: 'PLAY_SESSION_EXPIRED' });
    }
    if (!completedSessions[0] && sessionStatus !== 'completed') {
      await connection.rollback();
      return res.status(403).json({ error: '试玩尚未完成', code: 'PLAY_SESSION_INCOMPLETE' });
    }

    const [ratings]: any = await connection.query(
      'SELECT id FROM ratings WHERE game_id = ? AND user_id = ?',
      [game_id, userId]
    );
    if (ratings[0]) {
      await connection.rollback();
      return res.status(409).json({
        error: 'You have already rated this game',
        code: 'RATING_ALREADY_EXISTS',
      });
    }

    const [users]: any = await connection.query(
      'SELECT name FROM users WHERE id = ? AND status = \'active\'',
      [userId]
    );
    const raterName = String(users[0]?.name || '').trim();
    if (!raterName) {
      await connection.rollback();
      return res.status(403).json({ error: '评分账号不可用', code: 'RATER_UNAVAILABLE' });
    }

    await connection.query(
      `INSERT INTO ratings
         (game_id, user_id, rater_name, creativity_score, visual_score, experience_score, score, comment)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [game_id, userId, raterName, creativity_score, visual_score, experience_score, score, comment]
    );
    await connection.commit();
    return res.status(201).json({
      message: '评分成功',
      game_id,
      rater_name: raterName,
      creativity_score,
      visual_score,
      experience_score,
      score,
      comment,
    });
  } catch (error: any) {
    await connection.rollback();
    if (/Duplicate entry|UNIQUE constraint/i.test(error?.message || '')) {
      return res.status(409).json({
        error: 'You have already rated this game',
        code: 'RATING_ALREADY_EXISTS',
      });
    }
    return res.status(500).json({ error: '提交评分失败' });
  } finally {
    connection.release();
  }
};

export const getRatingSummary = (req: Request, res: Response) => {
  const { gameId } = req.params;
  db.get(
    `SELECT AVG(score) as avg_score, COUNT(id) as rating_count
     FROM ratings WHERE game_id = ?`,
    [gameId],
    (err, result: any) => {
      if (err) return res.status(500).json({ error: '查询评分统计失败' });
      return res.json({
        game_id: gameId,
        avg_score: result?.avg_score || 0,
        rating_count: result?.rating_count || 0,
      });
    }
  );
};

export const exportRatings = (req: Request, res: Response) => {
  const { gameId } = req.query;
  let query = `SELECT g.title AS game_title,
                      r.creativity_score, r.visual_score, r.experience_score,
                      r.score, r.comment, r.created_at,
                      COALESCE(NULLIF(r.rater_name, ''), u.name) as user_name,
                      u.student_id as user_student_id
               FROM ratings r
               JOIN users u ON r.user_id = u.id
               JOIN games g ON r.game_id = g.id`;
  const params: any[] = [];
  if (gameId) {
    query += ' WHERE r.game_id = ?';
    params.push(gameId);
  }
  query += ' ORDER BY u.name, u.student_id, r.created_at ASC, g.title';

  db.all(query, params, (err, rows: any[]) => {
    if (err) return res.status(500).json({ error: '查询评分失败' });
    db.all(
      `SELECT g.title AS game_title,
              COALESCE(NULLIF(g.author_display_name, ''), u.name) AS team_name,
              AVG(r.score) AS average_score, COUNT(r.id) AS rating_count
       FROM games g
       JOIN users u ON g.author_id = u.id
       JOIN ratings r ON r.game_id = g.id
       WHERE g.status <> 'deleting'
       GROUP BY g.id, g.title, g.author_display_name, u.name
       HAVING COUNT(r.id) > 0`,
      [],
      async (rankingErr, rankingRows: any[]) => {
        if (rankingErr) return res.status(500).json({ error: '查询游戏排名失败' });
        try {
          const workbook = await buildRatingWorkbook(
            rows.map((row) => ({
              studentName: row.user_name,
              studentId: row.user_student_id,
              gameTitle: row.game_title,
              creativityScore: row.creativity_score,
              visualScore: row.visual_score,
              experienceScore: row.experience_score,
              overallScore: Number(row.score),
              comment: row.comment || '',
              ratedAt: row.created_at,
            })),
            rankingRows.map((row) => ({
              gameTitle: row.game_title,
              teamName: row.team_name,
              overallScore: Number(row.average_score),
              ratingCount: Number(row.rating_count),
            }))
          );
          res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
          res.setHeader('Content-Disposition', 'attachment; filename="game-ratings.xlsx"');
          return res.send(workbook);
        } catch {
          return res.status(500).json({ error: '生成评分表格失败' });
        }
      }
    );
  });
};

export const getGameRatings = (req: Request, res: Response) => {
  const { gameId } = req.params;
  db.all(
    `SELECT r.score, r.creativity_score, r.visual_score, r.experience_score,
            r.comment, r.created_at
     FROM ratings r
     JOIN users u ON r.user_id = u.id
     WHERE r.game_id = ?
     ORDER BY r.created_at DESC`,
    [gameId],
    (err, rows: any[]) => {
      if (err) return res.status(500).json({ error: '查询评分失败' });
      return res.json(rows.map((row) => ({
        score: row.score,
        creativity_score: row.creativity_score,
        visual_score: row.visual_score,
        experience_score: row.experience_score,
        comment: row.comment,
        created_at: row.created_at,
        user_name: PUBLIC_RATING_AUTHOR,
      })));
    }
  );
};
