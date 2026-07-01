import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  cleanupOwnedResources,
  deleteExactKey,
  dedupeOwnedResources,
  resolveOwnedLocalPath,
} from '../../src/services/gameDeletion';

describe('game deletion resource boundaries', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('deduplicates only database-owned OSS keys and prefixes', () => {
    expect(dedupeOwnedResources({
      zipOssKey: 'uploads/source.zip',
      uploadSessions: [
        { upload_oss_key: 'uploads/source.zip', target_oss_prefix: 'games/9/' },
        { upload_oss_key: 'uploads/second.zip', target_oss_prefix: 'games/9/' },
      ],
    })).toEqual({
      exactKeys: ['uploads/source.zip', 'uploads/second.zip'],
      prefixes: ['games/9/'],
    });
  });

  it('resolves local covers only inside the upload root', () => {
    expect(resolveOwnedLocalPath('D:/uploads', '/images/cover.png')).toBe('D:\\uploads\\images\\cover.png');
    expect(resolveOwnedLocalPath('D:/uploads', '/../secret.txt')).toBeNull();
    expect(resolveOwnedLocalPath('D:/uploads', 'https://cdn.example/cover.png')).toBeNull();
  });

  it('treats a forbidden delete as complete only when the object is confirmed absent', async () => {
    const client = {
      delete: async () => {
        throw Object.assign(new Error('Access denied'), { status: 403, code: 'AccessDenied' });
      },
      head: async () => {
        throw Object.assign(new Error('Object not exists'), { status: 404, code: 'NoSuchKey' });
      },
    };

    await expect(deleteExactKey(client as never, 'game-zips/2026/8/source.zip')).resolves.toBeUndefined();
  });

  it('skips OSS cleanup quickly when OSS configuration is missing', async () => {
    delete process.env.ALIYUN_OSS_REGION;
    delete process.env.ALIYUN_OSS_BUCKET;
    delete process.env.ALIYUN_OSS_PLAY_BASE_URL;
    delete process.env.ALIYUN_OSS_STS_ROLE_ARN;
    delete process.env.ALIYUN_ACCESS_KEY_ID;
    delete process.env.ALIYUN_ACCESS_KEY_SECRET;

    await expect(cleanupOwnedResources({
      exactKeys: ['game-zips/2026/8/source.zip'],
      prefixes: ['webgl-games/2026/8/session/'],
    })).resolves.toMatchObject({
      exactObjectCount: 0,
      prefixObjectCount: 0,
      prefixCount: 1,
      skippedOssCleanup: true,
      error: expect.stringContaining('OSS configuration missing'),
    });
  });
});

describe('deleteGameCompletely cleanup failure recovery', () => {
  const originalCleanupTimeout = process.env.GAME_DELETION_CLEANUP_TIMEOUT_MS;
  const originalOssOperationTimeout = process.env.GAME_DELETION_OSS_OPERATION_TIMEOUT_MS;

  afterEach(() => {
    process.env.GAME_DELETION_CLEANUP_TIMEOUT_MS = originalCleanupTimeout;
    process.env.GAME_DELETION_OSS_OPERATION_TIMEOUT_MS = originalOssOperationTimeout;
    vi.useRealTimers();
    vi.resetModules();
    vi.clearAllMocks();
    vi.doUnmock('../../src/utils/db');
    vi.doUnmock('../../src/utils/ossClient');
  });

  it('restores the game to offline when owned resource cleanup fails', async () => {
    vi.resetModules();
    const connection = {
      beginTransaction: vi.fn(),
      query: vi.fn()
        .mockResolvedValueOnce([[{
          id: 99,
          status: 'published',
          icon_path: null,
          zip_oss_key: 'game-zips/99/source.zip',
        }]])
        .mockResolvedValueOnce([[]])
        .mockResolvedValue([{}]),
      commit: vi.fn(),
      rollback: vi.fn(),
      release: vi.fn(),
    };
    const poolQuery = vi.fn().mockResolvedValue([{}]);
    vi.doMock('../../src/utils/db', () => ({
      default: {
        pool: {
          getConnection: vi.fn().mockResolvedValue(connection),
          query: poolQuery,
        },
      },
    }));
    vi.doMock('../../src/utils/ossClient', () => ({
      assertOssConfigured: vi.fn(),
      createOssClient: () => ({
        delete: vi.fn().mockRejectedValue(Object.assign(new Error('Access denied'), {
          status: 403,
          code: 'AccessDenied',
        })),
        head: vi.fn().mockResolvedValue({}),
      }),
    }));

    const { deleteGameCompletely } = await import('../../src/services/gameDeletion');

    await expect(deleteGameCompletely(99, { userId: 1, role: 'teacher' })).rejects.toMatchObject({
      code: 'CLEANUP_FAILED',
    });
    expect(poolQuery).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE games SET status = ?'),
      ['offline', 99]
    );
    expect(poolQuery.mock.calls[0][0]).toContain("status = 'deleting'");
  });

  it('restores the game to offline when owned resource cleanup hangs', async () => {
    vi.useFakeTimers();
    vi.resetModules();
    process.env.GAME_DELETION_CLEANUP_TIMEOUT_MS = '25';
    const connection = {
      beginTransaction: vi.fn(),
      query: vi.fn()
        .mockResolvedValueOnce([[{
          id: 100,
          status: 'published',
          icon_path: null,
          zip_oss_key: 'game-zips/100/source.zip',
        }]])
        .mockResolvedValueOnce([[]])
        .mockResolvedValue([{}]),
      commit: vi.fn(),
      rollback: vi.fn(),
      release: vi.fn(),
    };
    const poolQuery = vi.fn().mockResolvedValue([{}]);
    vi.doMock('../../src/utils/db', () => ({
      default: {
        pool: {
          getConnection: vi.fn().mockResolvedValue(connection),
          query: poolQuery,
        },
      },
    }));
    vi.doMock('../../src/utils/ossClient', () => ({
      assertOssConfigured: vi.fn(),
      createOssClient: () => ({
        delete: vi.fn(() => new Promise(() => {})),
        head: vi.fn(),
      }),
    }));

    const { deleteGameCompletely } = await import('../../src/services/gameDeletion');
    const deletion = deleteGameCompletely(100, { userId: 1, role: 'teacher' });
    const expectation = expect(deletion).rejects.toMatchObject({ code: 'CLEANUP_FAILED' });
    await vi.advanceTimersByTimeAsync(25);

    await expectation;
    expect(poolQuery).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE games SET status = ?'),
      ['offline', 100]
    );
  });

  it('removes the database record when cleanup failure mode allows record removal', async () => {
    vi.useFakeTimers();
    vi.resetModules();
    process.env.GAME_DELETION_OSS_OPERATION_TIMEOUT_MS = '25';
    const deleteConnection = {
      beginTransaction: vi.fn(),
      query: vi.fn()
        .mockResolvedValueOnce([[{
          id: 101,
          status: 'offline',
          icon_path: null,
          zip_oss_key: 'game-zips/101/source.zip',
        }]])
        .mockResolvedValueOnce([[]])
        .mockResolvedValue([{}]),
      commit: vi.fn(),
      rollback: vi.fn(),
      release: vi.fn(),
    };
    const finalConnection = {
      beginTransaction: vi.fn(),
      query: vi.fn()
        .mockResolvedValueOnce([{}])
        .mockResolvedValueOnce([{ affectedRows: 1 }])
        .mockResolvedValueOnce([{}]),
      commit: vi.fn(),
      rollback: vi.fn(),
      release: vi.fn(),
    };
    const getConnection = vi.fn()
      .mockResolvedValueOnce(deleteConnection)
      .mockResolvedValueOnce(finalConnection);
    vi.doMock('../../src/utils/db', () => ({
      default: {
        pool: {
          getConnection,
          query: vi.fn(),
        },
      },
    }));
    vi.doMock('../../src/utils/ossClient', () => ({
      assertOssConfigured: vi.fn(),
      createOssClient: () => ({
        delete: vi.fn(() => new Promise(() => {})),
        head: vi.fn(),
      }),
    }));

    const { deleteGameCompletely } = await import('../../src/services/gameDeletion');
    const deletion = deleteGameCompletely(
      101,
      { userId: 1, role: 'teacher' },
      { cleanupFailureMode: 'remove-record' }
    );
    await vi.advanceTimersByTimeAsync(25);

    await expect(deletion).resolves.toMatchObject({
      id: 101,
      cleanup: {
        failed: true,
        error: expect.stringContaining('OSS delete timed out'),
      },
    });
    expect(finalConnection.query).toHaveBeenCalledWith(
      expect.stringContaining('DELETE FROM games'),
      [101]
    );
  });
});

describe('clearDeletingGames', () => {
  afterEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.doUnmock('../../src/utils/db');
    vi.doUnmock('../../src/utils/ossClient');
  });

  it('deletes every game already stuck in deleting status', async () => {
    vi.resetModules();
    const makeDeleteConnection = (id: number) => ({
      beginTransaction: vi.fn(),
      query: vi.fn()
        .mockResolvedValueOnce([[{
          id,
          status: 'deleting',
          icon_path: null,
          zip_oss_key: null,
        }]])
        .mockResolvedValueOnce([[]])
        .mockResolvedValue([{}]),
      commit: vi.fn(),
      rollback: vi.fn(),
      release: vi.fn(),
    });
    const makeFinalConnection = () => ({
      beginTransaction: vi.fn(),
      query: vi.fn()
        .mockResolvedValueOnce([{}])
        .mockResolvedValueOnce([{ affectedRows: 1 }])
        .mockResolvedValueOnce([{}]),
      commit: vi.fn(),
      rollback: vi.fn(),
      release: vi.fn(),
    });
    const poolQuery = vi.fn().mockResolvedValueOnce([[{ id: 213 }, { id: 218 }]]);
    const getConnection = vi.fn()
      .mockResolvedValueOnce(makeDeleteConnection(213))
      .mockResolvedValueOnce(makeFinalConnection())
      .mockResolvedValueOnce(makeDeleteConnection(218))
      .mockResolvedValueOnce(makeFinalConnection());
    vi.doMock('../../src/utils/db', () => ({
      default: {
        pool: {
          getConnection,
          query: poolQuery,
        },
      },
    }));

    const { clearDeletingGames } = await import('../../src/services/gameDeletion');

    const result = await clearDeletingGames({ userId: 1, role: 'teacher' });

    expect(result.deleted.map((item: { id: number }) => item.id)).toEqual([213, 218]);
    expect(result.failed).toEqual([]);
  });
});
