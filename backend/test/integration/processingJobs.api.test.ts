import { randomUUID } from 'crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createProcessingJobRepository } from '../../src/repositories/processingJobRepository';
import db from '../../src/utils/db';
import { resetDatabase } from '../setup/database';

const enabled = process.env.RUN_MYSQL_INTEGRATION === '1';
const suite = enabled ? describe : describe.skip;
const repository = createProcessingJobRepository(db.pool);

const insertJob = async (
  status: 'queued' | 'running' | 'retry_wait' = 'queued',
  options: {
    attemptCount?: number;
    availableAt?: Date;
    leaseExpiresAt?: Date | null;
    leaseToken?: string | null;
  } = {}
) => {
  const suffix = randomUUID();
  const [userResult]: any = await db.pool.query(
    `INSERT INTO users (student_id, password, name, role)
     VALUES (?, 'hash', 'Queue Test', 'teacher')`,
    [`queue-${suffix}`]
  );
  const [gameResult]: any = await db.pool.query(
    `INSERT INTO games (title, category, author_id, status)
     VALUES ('Queue Game', 'test', ?, 'processing')`,
    [userResult.insertId]
  );
  const uploadSessionId = randomUUID();
  await db.pool.query(
    `INSERT INTO upload_sessions (
       id, game_id, user_id, client_request_id, request_fingerprint,
       object_year, oss_region, oss_bucket, upload_oss_key,
       target_oss_prefix, original_filename, declared_size,
       credential_expires_at, session_expires_at
     ) VALUES (?, ?, ?, ?, ?, 2026, 'oss-cn-hangzhou', 'bucket', ?, ?, 'build.zip',
       100, DATE_ADD(NOW(), INTERVAL 1 HOUR), DATE_ADD(NOW(), INTERVAL 2 HOUR))`,
    [
      uploadSessionId,
      gameResult.insertId,
      userResult.insertId,
      `request-${suffix}`,
      suffix.replaceAll('-', ''),
      `game-zips/2026/${gameResult.insertId}/${uploadSessionId}/source.zip`,
      `webgl-games/2026/${gameResult.insertId}/${uploadSessionId}`,
    ]
  );
  const [jobResult]: any = await db.pool.query(
    `INSERT INTO processing_jobs (
       upload_session_id, game_id, status, attempt_count, available_at,
       lease_owner, lease_token, lease_expires_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      uploadSessionId,
      gameResult.insertId,
      status,
      options.attemptCount ?? 0,
      options.availableAt ?? new Date(Date.now() - 1000),
      status === 'running' ? 'old-worker' : null,
      options.leaseToken ?? (status === 'running' ? randomUUID() : null),
      options.leaseExpiresAt ?? null,
    ]
  );
  return Number(jobResult.insertId);
};

suite('processing_jobs persistent queue repository', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await resetDatabase();
    await db.close();
  });

  it('lets concurrent workers claim different rows without waiting on each other', async () => {
    // GIVEN: Two available jobs
    const firstId = await insertJob();
    const secondId = await insertJob();

    // WHEN: Two workers claim concurrently
    const [first, second] = await Promise.all([
      repository.claimNext('worker-a'),
      repository.claimNext('worker-b'),
    ]);

    // THEN: Each worker owns a distinct 120 second lease
    expect(new Set([first?.id, second?.id])).toEqual(new Set([firstId, secondId]));
    expect(first?.leaseToken).not.toBe(second?.leaseToken);
    const [rows]: any = await db.pool.query(
      `SELECT status, attempt_count,
              TIMESTAMPDIFF(SECOND, heartbeat_at, lease_expires_at) AS lease_seconds
       FROM processing_jobs ORDER BY id`
    );
    expect(rows).toHaveLength(2);
    expect(rows.map((row: any) => row.status)).toEqual(['running', 'running']);
    expect(rows.map((row: any) => row.attempt_count)).toEqual([1, 1]);
    for (const row of rows) {
      expect(Number(row.lease_seconds)).toBe(120);
    }
  });

  it('recovers an expired running job after restart but not an active lease', async () => {
    // GIVEN: One expired running lease and one active running lease
    const expiredId = await insertJob('running', {
      attemptCount: 1,
      leaseExpiresAt: new Date(Date.now() - 1000),
    });
    await insertJob('running', {
      attemptCount: 1,
      leaseExpiresAt: new Date(Date.now() + 60_000),
    });

    // WHEN: A replacement worker claims work
    const claimed = await repository.claimNext('replacement-worker');

    // THEN: Only the expired job is recovered with a new attempt
    expect(claimed).toMatchObject({
      id: expiredId,
      status: 'running',
      attemptCount: 2,
      leaseOwner: 'replacement-worker',
    });
    expect(await repository.claimNext('another-worker')).toBeNull();
  });

  it('rejects stale lease writes after a job is reclaimed', async () => {
    // GIVEN: A job whose original lease expired and was reclaimed
    const staleToken = randomUUID();
    const jobId = await insertJob('running', {
      attemptCount: 1,
      leaseToken: staleToken,
      leaseExpiresAt: new Date(Date.now() - 1000),
    });
    const claimed = await repository.claimNext('replacement-worker');

    // WHEN: The old worker and current worker both try to write
    const staleHeartbeat = await repository.heartbeat(jobId, staleToken, 90);
    const staleSuccess = await repository.markSucceeded(jobId, staleToken);
    const currentHeartbeat = await repository.heartbeat(jobId, claimed!.leaseToken, 60);

    // THEN: Only the current lease token is accepted
    expect(staleHeartbeat).toBe(false);
    expect(staleSuccess).toBe(false);
    expect(currentHeartbeat).toBe(true);
    const [rows]: any = await db.pool.query(
      'SELECT status, progress, lease_token FROM processing_jobs WHERE id = ?',
      [jobId]
    );
    expect(rows[0]).toMatchObject({
      status: 'running',
      progress: 60,
      lease_token: claimed!.leaseToken,
    });
  });

  it('persists a 10 second delay after the first failure', async () => {
    // GIVEN: A job on its first leased attempt
    const leaseToken = randomUUID();
    const jobId = await insertJob('running', {
      attemptCount: 1,
      leaseToken,
      leaseExpiresAt: new Date(Date.now() + 60_000),
    });

    // WHEN: The first attempt fails
    const failed = await repository.markFailed(jobId, leaseToken, 'E1', 'first');

    // THEN: The job waits 10 seconds before retry
    expect(failed).toBe(true);
    const [rows]: any = await db.pool.query(
      `SELECT status, TIMESTAMPDIFF(SECOND, updated_at, available_at) AS delay_seconds
       FROM processing_jobs WHERE id = ?`,
      [jobId]
    );
    expect(rows[0].status).toBe('retry_wait');
    expect(Number(rows[0].delay_seconds)).toBe(10);
  });

  it('persists a 20 second delay after the second failure', async () => {
    // GIVEN: A job on its second leased attempt
    const leaseToken = randomUUID();
    const jobId = await insertJob('running', {
      attemptCount: 2,
      leaseToken,
      leaseExpiresAt: new Date(Date.now() + 60_000),
    });

    // WHEN: The second attempt fails
    const failed = await repository.markFailed(jobId, leaseToken, 'E2', 'second');

    // THEN: The job waits 20 seconds before retry
    expect(failed).toBe(true);
    const [rows]: any = await db.pool.query(
      `SELECT status, TIMESTAMPDIFF(SECOND, updated_at, available_at) AS delay_seconds
       FROM processing_jobs WHERE id = ?`,
      [jobId]
    );
    expect(rows[0].status).toBe('retry_wait');
    expect(Number(rows[0].delay_seconds)).toBe(20);
  });

  it('marks the third failure dead', async () => {
    // GIVEN: A job on its third leased attempt
    const leaseToken = randomUUID();
    const jobId = await insertJob('running', {
      attemptCount: 3,
      leaseToken,
      leaseExpiresAt: new Date(Date.now() + 60_000),
    });

    // WHEN: The third attempt fails
    const failed = await repository.markFailed(jobId, leaseToken, 'E3', 'third');

    // THEN: The job is terminal and its lease is cleared
    expect(failed).toBe(true);
    const [rows]: any = await db.pool.query(
      `SELECT status, attempt_count, lease_token, finished_at, last_error_code
       FROM processing_jobs WHERE id = ?`,
      [jobId]
    );
    expect(rows[0]).toMatchObject({
      status: 'dead',
      attempt_count: 3,
      lease_token: null,
      last_error_code: 'E3',
    });
    expect(rows[0].finished_at).not.toBeNull();
  });

  it('persists success and prevents any later lease write', async () => {
    // GIVEN: A claimed job
    const jobId = await insertJob('retry_wait', {
      attemptCount: 1,
      availableAt: new Date(Date.now() - 1000),
    });
    const claimed = await repository.claimNext('worker-a');

    // WHEN: The current lease completes and then writes again
    const completed = await repository.markSucceeded(jobId, claimed!.leaseToken);
    const lateHeartbeat = await repository.heartbeat(jobId, claimed!.leaseToken, 100);

    // THEN: Success is terminal and clears the lease
    expect(completed).toBe(true);
    expect(lateHeartbeat).toBe(false);
    const [rows]: any = await db.pool.query(
      `SELECT status, progress, lease_owner, lease_token, lease_expires_at, finished_at
       FROM processing_jobs WHERE id = ?`,
      [jobId]
    );
    expect(rows[0]).toMatchObject({
      status: 'succeeded',
      progress: 100,
      lease_owner: null,
      lease_token: null,
      lease_expires_at: null,
    });
    expect(rows[0].finished_at).not.toBeNull();
  });
});
