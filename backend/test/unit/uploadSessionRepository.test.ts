import { describe, expect, it, vi } from 'vitest';
import { createUploadSessionRepository } from '../../src/repositories/uploadSessionRepository';

const databaseRow = {
  id: 'session-1',
  game_id: 9,
  user_id: 3,
  client_request_id: 'request-1',
  request_fingerprint: 'abc',
  status: 'issued',
  object_year: 2026,
  oss_region: 'oss-cn-hangzhou',
  oss_bucket: 'bucket',
  upload_oss_key: 'game-zips/2026/9/session-1/source.zip',
  verified_oss_key: null,
  target_oss_prefix: 'webgl-games/2026/9/session-1',
  original_filename: 'build.zip',
  declared_size: 100,
  actual_size: null,
  object_etag: null,
  credential_expires_at: new Date('2026-06-21T12:00:00Z'),
  session_expires_at: new Date('2026-06-21T13:00:00Z'),
};

describe('upload session repository', () => {
  it('maps a session selected by id without leaking snake_case', async () => {
    const query = vi.fn().mockResolvedValue([[databaseRow]]);
    const repository = createUploadSessionRepository({ query });

    const session = await repository.findById('session-1');

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('WHERE id = ?'),
      ['session-1']
    );
    expect(session).toMatchObject({
      id: 'session-1',
      gameId: 9,
      clientRequestId: 'request-1',
      uploadObjectKey: 'game-zips/2026/9/session-1/source.zip',
      declaredSize: 100,
    });
    expect(session).not.toHaveProperty('game_id');
  });

  it('finds the idempotency record by game and client request id', async () => {
    const query = vi.fn().mockResolvedValue([[databaseRow]]);
    const repository = createUploadSessionRepository({ query });

    await repository.findByClientRequest(9, 'request-1');

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('game_id = ? AND client_request_id = ?'),
      [9, 'request-1']
    );
  });

  it('creates a session with a parameterized insert', async () => {
    const query = vi.fn().mockResolvedValue([{ affectedRows: 1 }]);
    const repository = createUploadSessionRepository({ query });

    await repository.create({
      id: 'session-1',
      gameId: 9,
      userId: 3,
      clientRequestId: 'request-1',
      requestFingerprint: 'abc',
      objectYear: 2026,
      ossRegion: 'oss-cn-hangzhou',
      ossBucket: 'bucket',
      uploadObjectKey: 'game-zips/2026/9/session-1/source.zip',
      targetObjectPrefix: 'webgl-games/2026/9/session-1',
      originalFilename: 'build.zip',
      declaredSize: 100,
      credentialExpiresAt: new Date('2026-06-21T12:00:00Z'),
      sessionExpiresAt: new Date('2026-06-21T13:00:00Z'),
    });

    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain('INSERT INTO upload_sessions');
    expect(sql).toContain('VALUES (?, ?, ?, ?, ?,');
    expect(params).toEqual(expect.arrayContaining([
      'session-1',
      9,
      3,
      'request-1',
      'abc',
      'game-zips/2026/9/session-1/source.zip',
    ]));
  });
});
