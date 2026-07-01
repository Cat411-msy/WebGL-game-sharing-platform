import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import db from '../../src/utils/db';
import { generateToken } from '../../src/utils/jwt';
import { resetDatabase } from '../setup/database';

const enabled = process.env.RUN_MYSQL_INTEGRATION === '1';
const suite = enabled ? describe : describe.skip;
const uploadPath = fs.mkdtempSync(path.join(os.tmpdir(), 'play-sessions-'));

suite('server-enforced play sessions', () => {
  beforeEach(resetDatabase);
  afterAll(async () => {
    await resetDatabase();
    await db.close();
    fs.rmSync(uploadPath, { recursive: true, force: true });
  });

  const setup = async () => {
    const [user]: any = await db.pool.query(
      `INSERT INTO users (student_id, password, name, role)
       VALUES ('play-student', 'hash', 'Play Student', 'student')`
    );
    const [game]: any = await db.pool.query(
      `INSERT INTO games
       (title, category, description, play_instructions, author_id, author_display_name, status, entry_url)
       VALUES ('Play Game', 'Puzzle', 'Description', 'WASD 移动，完成目标即可通关。', ?, 'Play Student', 'published', '/games/play/index.html')`,
      [user.insertId]
    );
    return {
      userId: user.insertId,
      gameId: game.insertId,
      token: generateToken({ userId: user.insertId, tokenVersion: 0 }),
      app: createApp({ uploadPath, corsOrigins: ['http://127.0.0.1:5173'] }),
    };
  };

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  it('rejects rating without a play session using a stable code', async () => {
    // GIVEN: A published game and student with no session
    const { app, gameId, token } = await setup();

    // WHEN: The student submits a rating directly
    const response = await request(app)
      .post('/api/ratings')
      .set(auth(token))
      .send({ game_id: gameId, score: 5, comment: 'Great', rater_name: 'Student' });

    // THEN: The server rejects the bypass
    expect(response.status).toBe(403);
    expect(response.body.code).toBe('PLAY_SESSION_REQUIRED');
  });

  it('does not accept client duration or completion events before sixty seconds', async () => {
    // GIVEN: A newly started session
    const { app, gameId, token } = await setup();
    const started = await request(app)
      .post(`/api/games/${gameId}/play-sessions`)
      .set(auth(token))
      .send();

    // WHEN: A forged duration and early completion event are submitted
    const forgedHeartbeat = await request(app)
      .post(`/api/play-sessions/${started.body.id}/heartbeat`)
      .set(auth(token))
      .send({ totalSeconds: 9999, seconds: 9999 });
    const heartbeat = await request(app)
      .post(`/api/play-sessions/${started.body.id}/heartbeat`)
      .set(auth(token))
      .send();
    const completed = await request(app)
      .post(`/api/play-sessions/${started.body.id}/complete-event`)
      .set(auth(token))
      .send();

    // THEN: No forged time is trusted and completion remains locked
    expect(started.status).toBe(201);
    expect(forgedHeartbeat.status).toBe(400);
    expect(heartbeat.status).toBe(200);
    expect(heartbeat.body.activeSeconds).toBeLessThanOrEqual(15);
    expect(completed.status).toBe(409);
    expect(completed.body.code).toBe('PLAY_SESSION_INCOMPLETE');
  });

  it('unlocks rating after sixty server-derived active seconds and prevents duplicates', async () => {
    // GIVEN: A session with four server-observed 15-second heartbeat intervals
    const { app, gameId, token } = await setup();
    const started = await request(app)
      .post(`/api/games/${gameId}/play-sessions`)
      .set(auth(token))
      .send();

    for (let index = 0; index < 4; index += 1) {
      await db.pool.query(
        `UPDATE play_sessions
         SET last_heartbeat_at = DATE_SUB(CURRENT_TIMESTAMP, INTERVAL 15 SECOND)
         WHERE id = ?`,
        [started.body.id]
      );
      const heartbeat = await request(app)
        .post(`/api/play-sessions/${started.body.id}/heartbeat`)
        .set(auth(token))
        .send();
      expect(heartbeat.status).toBe(200);
    }

    // WHEN: The student completes the legacy path and rates
    const completed = await request(app)
      .post(`/api/play-sessions/${started.body.id}/complete-legacy`)
      .set(auth(token))
      .send();
    const firstRating = await request(app)
      .post('/api/ratings')
      .set(auth(token))
      .send({ game_id: gameId, score: 5, comment: 'Great', rater_name: 'Student' });
    const duplicate = await request(app)
      .post('/api/ratings')
      .set(auth(token))
      .send({ game_id: gameId, score: 4, comment: 'Again', rater_name: 'Student' });

    // THEN: Completion and one rating succeed; the duplicate has a stable code
    expect(completed.status).toBe(200);
    expect(completed.body.status).toBe('completed');
    expect(firstRating.status).toBe(201);
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.code).toBe('RATING_ALREADY_EXISTS');
  });

  it('keeps rating eligibility when a later session is still active', async () => {
    // GIVEN: A previously completed session and a newer active session
    const { app, gameId, userId, token } = await setup();
    await db.pool.query(
      `INSERT INTO play_sessions
       (id, user_id, game_id, status, active_seconds, started_at, last_heartbeat_at, completed_at, completion_source)
       VALUES ('completed-session', ?, ?, 'completed', 60, DATE_SUB(NOW(), INTERVAL 2 MINUTE),
               DATE_SUB(NOW(), INTERVAL 1 MINUTE), DATE_SUB(NOW(), INTERVAL 1 MINUTE), 'legacy_confirm')`,
      [userId, gameId]
    );
    await db.pool.query(
      `INSERT INTO play_sessions
       (id, user_id, game_id, status, active_seconds, started_at, last_heartbeat_at)
       VALUES ('active-session', ?, ?, 'active', 5, NOW(), NOW())`,
      [userId, gameId]
    );

    // WHEN: The student submits a rating
    const response = await request(app)
      .post('/api/ratings')
      .set(auth(token))
      .send({ game_id: gameId, score: 5, comment: 'Eligible', rater_name: 'Student' });

    // THEN: Any completed session preserves eligibility
    expect(response.status).toBe(201);
  });
});
