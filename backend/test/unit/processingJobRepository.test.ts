import { describe, expect, it, vi } from 'vitest';
import { createProcessingJobRepository } from '../../src/repositories/processingJobRepository';

const selectedRow = {
  id: 41,
  upload_session_id: '00000000-0000-4000-8000-000000000041',
  game_id: 9,
  status: 'queued',
  attempt_count: 0,
  max_attempts: 3,
  available_at: new Date('2026-06-21T10:00:00Z'),
  lease_owner: null,
  lease_token: null,
  lease_expires_at: null,
  heartbeat_at: null,
  progress: 0,
  last_error_code: null,
  last_error_message: null,
  started_at: null,
  finished_at: null,
  created_at: new Date('2026-06-21T10:00:00Z'),
  updated_at: new Date('2026-06-21T10:00:00Z'),
};

const createTransactionDatabase = (queryResults: unknown[]) => {
  const query = vi.fn();
  for (const result of queryResults) {
    query.mockResolvedValueOnce(result);
  }
  const connection = {
    beginTransaction: vi.fn().mockResolvedValue(undefined),
    commit: vi.fn().mockResolvedValue(undefined),
    rollback: vi.fn().mockResolvedValue(undefined),
    release: vi.fn(),
    query,
  };
  return {
    database: {
      query: vi.fn(),
      getConnection: vi.fn().mockResolvedValue(connection),
    },
    connection,
  };
};

describe('processing job repository', () => {
  it('claims an available job with SKIP LOCKED and a 120 second lease', async () => {
    const { database, connection } = createTransactionDatabase([
      [[selectedRow]],
      [{ affectedRows: 1 }],
    ]);
    const repository = createProcessingJobRepository(database);

    const claimed = await repository.claimNext('worker-a');

    expect(connection.beginTransaction).toHaveBeenCalledOnce();
    expect(connection.query.mock.calls[0][0]).toContain('FOR UPDATE SKIP LOCKED');
    expect(connection.query.mock.calls[0][0]).toContain("status IN ('queued', 'retry_wait')");
    expect(connection.query.mock.calls[0][0]).toContain("status = 'running'");
    expect(connection.query.mock.calls[1][0]).toContain('DATE_ADD(NOW(), INTERVAL 120 SECOND)');
    expect(connection.query.mock.calls[1][1]).toEqual([
      'worker-a',
      expect.stringMatching(/^[0-9a-f-]{36}$/),
      41,
    ]);
    expect(claimed).toMatchObject({
      id: 41,
      status: 'running',
      attemptCount: 1,
      leaseOwner: 'worker-a',
      leaseToken: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
    expect(connection.commit).toHaveBeenCalledOnce();
    expect(connection.release).toHaveBeenCalledOnce();
  });

  it('returns null and commits when no job is claimable', async () => {
    const { database, connection } = createTransactionDatabase([[[]]]);
    const repository = createProcessingJobRepository(database);

    const claimed = await repository.claimNext('worker-a');

    expect(claimed).toBeNull();
    expect(connection.commit).toHaveBeenCalledOnce();
    expect(connection.query).toHaveBeenCalledOnce();
  });

  it('rolls back and releases the connection when claiming fails', async () => {
    const { database, connection } = createTransactionDatabase([]);
    connection.query.mockRejectedValueOnce(new Error('select failed'));
    const repository = createProcessingJobRepository(database);

    await expect(repository.claimNext('worker-a')).rejects.toThrow('select failed');

    expect(connection.rollback).toHaveBeenCalledOnce();
    expect(connection.release).toHaveBeenCalledOnce();
  });

  it('guards heartbeat and completion writes with the lease token', async () => {
    const query = vi.fn()
      .mockResolvedValueOnce([{ affectedRows: 1 }])
      .mockResolvedValueOnce([{ affectedRows: 0 }]);
    const repository = createProcessingJobRepository({ query } as any);

    const heartbeatAccepted = await repository.heartbeat(41, 'lease-a', 55);
    const completionAccepted = await repository.markSucceeded(41, 'stale-lease');

    expect(heartbeatAccepted).toBe(true);
    expect(query.mock.calls[0][0]).toContain('lease_token = ?');
    expect(query.mock.calls[0][0]).toContain('DATE_ADD(NOW(), INTERVAL 120 SECOND)');
    expect(query.mock.calls[0][1]).toEqual([55, 41, 'lease-a']);
    expect(completionAccepted).toBe(false);
    expect(query.mock.calls[1][0]).toContain("status = 'running'");
    expect(query.mock.calls[1][0]).toContain('lease_token = ?');
  });

  it('uses 10/20 second retry delays and makes the third failure dead', async () => {
    const query = vi.fn().mockResolvedValue([{ affectedRows: 1 }]);
    const repository = createProcessingJobRepository({ query } as any);

    const accepted = await repository.markFailed(
      41,
      'lease-a',
      'EXTRACT_FAILED',
      'bad archive'
    );

    expect(accepted).toBe(true);
    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain("THEN 'dead'");
    expect(sql).toContain("ELSE 'retry_wait'");
    expect(sql).toContain('INTERVAL 10 SECOND');
    expect(sql).toContain('INTERVAL 20 SECOND');
    expect(sql).toContain('attempt_count >= max_attempts');
    expect(sql).toContain('lease_token = ?');
    expect(params).toEqual([
      false,
      false,
      'EXTRACT_FAILED',
      'bad archive',
      false,
      41,
      'lease-a',
    ]);
  });

  it('makes permanent ZIP failures dead on the first attempt', async () => {
    const query = vi.fn().mockResolvedValue([{ affectedRows: 1 }]);
    const repository = createProcessingJobRepository({ query } as any);

    await repository.markFailed(
      41,
      'lease-a',
      'ZIP_PATH_TRAVERSAL',
      'unsafe archive',
      true
    );

    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain('WHEN ? = TRUE THEN');
    expect(params).toEqual([
      true,
      true,
      'ZIP_PATH_TRAVERSAL',
      'unsafe archive',
      true,
      41,
      'lease-a',
    ]);
  });
});
