import { randomUUID } from 'crypto';
import type { ResultSetHeader } from 'mysql2/promise';
import type { ProcessingJobStatus } from '../domain/uploadProcessing';

export interface ProcessingJob {
  id: number;
  uploadSessionId: string;
  gameId: number;
  status: ProcessingJobStatus;
  attemptCount: number;
  maxAttempts: number;
  availableAt: Date;
  leaseOwner: string | null;
  leaseToken: string | null;
  leaseExpiresAt: Date | null;
  heartbeatAt: Date | null;
  progress: number;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface ProcessingJobRow {
  id: number;
  upload_session_id: string;
  game_id: number;
  status: ProcessingJobStatus;
  attempt_count: number;
  max_attempts: number;
  available_at: Date;
  lease_owner: string | null;
  lease_token: string | null;
  lease_expires_at: Date | null;
  heartbeat_at: Date | null;
  progress: number;
  last_error_code: string | null;
  last_error_message: string | null;
  started_at: Date | null;
  finished_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface TransactionConnection {
  beginTransaction(): Promise<void>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
  release(): void;
  query(sql: string, params?: unknown[]): Promise<any>;
}

interface ProcessingJobDatabase {
  query(sql: string, params?: unknown[]): Promise<any>;
  getConnection(): Promise<TransactionConnection>;
}

const selectColumns = `
  id, upload_session_id, game_id, status, attempt_count, max_attempts,
  available_at, lease_owner, lease_token, lease_expires_at, heartbeat_at,
  progress, last_error_code, last_error_message, started_at, finished_at,
  created_at, updated_at`;

const mapRow = (row: ProcessingJobRow): ProcessingJob => ({
  id: Number(row.id),
  uploadSessionId: row.upload_session_id,
  gameId: Number(row.game_id),
  status: row.status,
  attemptCount: Number(row.attempt_count),
  maxAttempts: Number(row.max_attempts),
  availableAt: row.available_at,
  leaseOwner: row.lease_owner,
  leaseToken: row.lease_token,
  leaseExpiresAt: row.lease_expires_at,
  heartbeatAt: row.heartbeat_at,
  progress: Number(row.progress),
  lastErrorCode: row.last_error_code,
  lastErrorMessage: row.last_error_message,
  startedAt: row.started_at,
  finishedAt: row.finished_at,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const affected = (result: ResultSetHeader) => result.affectedRows === 1;

export const createProcessingJobRepository = (database: ProcessingJobDatabase) => ({
  async claimNext(leaseOwner: string): Promise<ProcessingJob | null> {
    const connection = await database.getConnection();
    try {
      await connection.beginTransaction();
      const [rows] = await connection.query(
        `SELECT ${selectColumns}
         FROM processing_jobs
         WHERE (
           status IN ('queued', 'retry_wait')
           AND available_at <= NOW()
         ) OR (
           status = 'running'
           AND lease_expires_at <= NOW()
         )
         ORDER BY id ASC
         LIMIT 1
         FOR UPDATE SKIP LOCKED`
      );
      const row = (rows as ProcessingJobRow[])[0];
      if (!row) {
        await connection.commit();
        return null;
      }

      const leaseToken = randomUUID();
      await connection.query(
        `UPDATE processing_jobs
         SET status = 'running',
             attempt_count = attempt_count + 1,
             lease_owner = ?,
             lease_token = ?,
             heartbeat_at = NOW(),
             lease_expires_at = DATE_ADD(NOW(), INTERVAL 120 SECOND),
             started_at = COALESCE(started_at, NOW()),
             finished_at = NULL
         WHERE id = ?`,
        [leaseOwner, leaseToken, row.id]
      );
      await connection.commit();

      const heartbeatAt = new Date();
      return {
        ...mapRow(row),
        status: 'running',
        attemptCount: Number(row.attempt_count) + 1,
        leaseOwner,
        leaseToken,
        heartbeatAt,
        leaseExpiresAt: new Date(heartbeatAt.getTime() + 120_000),
        startedAt: row.started_at ?? heartbeatAt,
        finishedAt: null,
      };
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  },

  async heartbeat(jobId: number, leaseToken: string, progress?: number): Promise<boolean> {
    const [result] = await database.query(
      `UPDATE processing_jobs
       SET heartbeat_at = NOW(),
           lease_expires_at = DATE_ADD(NOW(), INTERVAL 120 SECOND),
           progress = COALESCE(?, progress)
       WHERE id = ?
         AND status = 'running'
         AND lease_token = ?`,
      [progress ?? null, jobId, leaseToken]
    );
    return affected(result as ResultSetHeader);
  },

  async markSucceeded(jobId: number, leaseToken: string): Promise<boolean> {
    const [result] = await database.query(
      `UPDATE processing_jobs
       SET status = 'succeeded',
           progress = 100,
           lease_owner = NULL,
           lease_token = NULL,
           lease_expires_at = NULL,
           heartbeat_at = NOW(),
           finished_at = NOW()
       WHERE id = ?
         AND status = 'running'
         AND lease_token = ?`,
      [jobId, leaseToken]
    );
    return affected(result as ResultSetHeader);
  },

  async markFailed(
    jobId: number,
    leaseToken: string,
    errorCode: string,
    errorMessage: string,
    permanent = false
  ): Promise<boolean> {
    const [result] = await database.query(
      `UPDATE processing_jobs
       SET status = CASE
             WHEN ? = TRUE THEN 'dead'
             WHEN attempt_count >= max_attempts THEN 'dead'
             ELSE 'retry_wait'
           END,
           available_at = CASE
             WHEN ? = TRUE THEN NOW()
             WHEN attempt_count >= max_attempts THEN NOW()
             WHEN attempt_count = 1 THEN DATE_ADD(NOW(), INTERVAL 10 SECOND)
             ELSE DATE_ADD(NOW(), INTERVAL 20 SECOND)
           END,
           last_error_code = ?,
           last_error_message = ?,
           lease_owner = NULL,
           lease_token = NULL,
           lease_expires_at = NULL,
           heartbeat_at = NULL,
           finished_at = CASE
             WHEN ? = TRUE THEN NOW()
             WHEN attempt_count >= max_attempts THEN NOW()
             ELSE NULL
           END
       WHERE id = ?
         AND status = 'running'
         AND lease_token = ?`,
      [permanent, permanent, errorCode, errorMessage, permanent, jobId, leaseToken]
    );
    return affected(result as ResultSetHeader);
  },
});
