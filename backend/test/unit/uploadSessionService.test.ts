import { describe, expect, it, vi } from 'vitest';
import { issueUploadSession } from '../../src/services/uploadSessionService';

const input = {
  gameId: 9,
  userId: 3,
  clientRequestId: 'request-1',
  filename: 'build.zip',
  declaredSize: 100,
  now: new Date('2026-06-21T12:00:00Z'),
};

describe('issueUploadSession', () => {
  it('creates immutable versioned object keys and returns the session id', async () => {
    const repository = {
      findByClientRequest: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue(undefined),
    };
    const issueCredentials = vi.fn().mockResolvedValue({
      accessKeyId: 'id',
      accessKeySecret: 'secret',
      securityToken: 'token',
      expiresAt: new Date('2026-06-21T13:00:00Z'),
    });

    const result = await issueUploadSession(input, {
      repository,
      config: { region: 'oss-cn-hangzhou', bucket: 'bucket' },
      createId: () => 'session-1',
      issueCredentials,
    });

    expect(repository.create).toHaveBeenCalledWith(expect.objectContaining({
      id: 'session-1',
      uploadObjectKey: 'game-zips/2026/9/session-1/source.zip',
      targetObjectPrefix: 'webgl-games/2026/9/session-1',
    }));
    expect(issueCredentials).toHaveBeenCalledWith(
      'game-zips/2026/9/session-1/source.zip',
      'session-1'
    );
    expect(result).toMatchObject({
      uploadSessionId: 'session-1',
      objectKey: 'game-zips/2026/9/session-1/source.zip',
    });
  });

  it('returns the same session for the same request fingerprint', async () => {
    const existing = {
      id: 'session-1',
      requestFingerprint: expect.anything(),
      uploadObjectKey: 'game-zips/2026/9/session-1/source.zip',
      ossRegion: 'oss-cn-hangzhou',
      ossBucket: 'bucket',
      declaredSize: 100,
      sessionExpiresAt: new Date('2026-06-21T14:00:00Z'),
    };
    const repository = {
      findByClientRequest: vi.fn(),
      create: vi.fn(),
    };
    const issueCredentials = vi.fn().mockResolvedValue({
      accessKeyId: 'id',
      accessKeySecret: 'secret',
      securityToken: 'token',
      expiresAt: new Date('2026-06-21T13:00:00Z'),
    });

    const first = await issueUploadSession(input, {
      repository: {
        ...repository,
        findByClientRequest: vi.fn().mockResolvedValue(null),
      },
      config: { region: 'oss-cn-hangzhou', bucket: 'bucket' },
      createId: () => 'session-1',
      issueCredentials,
    });
    repository.findByClientRequest.mockResolvedValue({
      ...existing,
      requestFingerprint: first.requestFingerprint,
    });
    repository.create.mockClear();

    const result = await issueUploadSession(input, {
      repository,
      config: { region: 'oss-cn-hangzhou', bucket: 'bucket' },
      createId: () => 'should-not-be-used',
      issueCredentials,
    });

    expect(repository.create).not.toHaveBeenCalled();
    expect(result.uploadSessionId).toBe('session-1');
  });

  it('rejects reusing a request id with different file metadata', async () => {
    const repository = {
      findByClientRequest: vi.fn().mockResolvedValue({
        id: 'session-1',
        requestFingerprint: 'different',
      }),
      create: vi.fn(),
    };

    await expect(issueUploadSession(input, {
      repository: repository as any,
      config: { region: 'oss-cn-hangzhou', bucket: 'bucket' },
      createId: () => 'session-2',
      issueCredentials: vi.fn(),
    })).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
  });

  it('rejects creating a new session after the user reaches the daily upload limit', async () => {
    const repository = {
      findByClientRequest: vi.fn().mockResolvedValue(null),
      create: vi.fn(),
      countCreatedSinceByUser: vi.fn().mockResolvedValue(3),
    };

    await expect(issueUploadSession(input, {
      repository,
      config: { region: 'oss-cn-hangzhou', bucket: 'bucket' },
      createId: () => 'session-2',
      dailySessionLimit: 3,
      issueCredentials: vi.fn(),
    })).rejects.toMatchObject({ code: 'UPLOAD_DAILY_LIMIT' });
    expect(repository.create).not.toHaveBeenCalled();
  });
});
