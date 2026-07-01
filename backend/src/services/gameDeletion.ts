import fs from 'fs/promises';
import path from 'path';
import db from '../utils/db';
import { assertOssConfigured, createOssClient } from '../utils/ossClient';
import { writeAuditLog } from './auditLog';
import { type Role } from '../domain/accessPolicy';

type UploadResourceRow = { upload_oss_key: string | null; target_oss_prefix: string | null };
type DeletionOptions = { cleanupFailureMode?: 'restore-offline' | 'remove-record' };
type ResourceCleanupResult = {
  localIconRemoved: boolean;
  exactObjectCount: number;
  prefixObjectCount: number;
  prefixCount: number;
  skippedOssCleanup?: boolean;
  failed?: boolean;
  error?: string;
};

const cleanupTimeoutMs = Number(process.env.GAME_DELETION_CLEANUP_TIMEOUT_MS || 30_000);
const ossOperationTimeoutMs = Number(process.env.GAME_DELETION_OSS_OPERATION_TIMEOUT_MS || 5_000);

const withOperationTimeout = async <T>(
  operation: Promise<T>,
  timeoutMs: number,
  message: string
): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
};

export const dedupeOwnedResources = (input: {
  zipOssKey?: string | null;
  uploadSessions: UploadResourceRow[];
}) => ({
  exactKeys: [...new Set([
    input.zipOssKey,
    ...input.uploadSessions.map((row) => row.upload_oss_key),
  ].filter((value): value is string => Boolean(value?.trim())))],
  prefixes: [...new Set(input.uploadSessions
    .map((row) => row.target_oss_prefix)
    .filter((value): value is string => Boolean(value?.trim())))],
});

export const resolveOwnedLocalPath = (uploadRoot: string, iconPath?: string | null) => {
  if (!iconPath || /^https?:\/\//i.test(iconPath)) return null;
  const root = path.resolve(uploadRoot);
  const candidate = path.resolve(root, `.${iconPath.startsWith('/') ? iconPath : `/${iconPath}`}`);
  return candidate.startsWith(`${root}${path.sep}`) ? candidate : null;
};

const deletePrefix = async (client: ReturnType<typeof createOssClient>, prefix: string) => {
  let marker: string | undefined;
  let deletedCount = 0;
  do {
    const result: any = await withOperationTimeout(
      client.list({ prefix, marker, 'max-keys': 1000 }, {}),
      ossOperationTimeoutMs,
      `OSS list timed out for prefix ${prefix}`
    );
    const keys = (result.objects || []).map((item: { name: string }) => item.name);
    if (keys.length) {
      await withOperationTimeout(
        client.deleteMulti(keys, { quiet: true }),
        ossOperationTimeoutMs,
        `OSS deleteMulti timed out for prefix ${prefix}`
      );
      deletedCount += keys.length;
    }
    marker = result.isTruncated ? result.nextMarker : undefined;
  } while (marker);
  return deletedCount;
};

const isMissingObjectError = (error: any) =>
  error?.status === 404 || error?.code === 'NoSuchKey';

const isOssOperationTimeout = (error: any) =>
  error instanceof Error && error.message.startsWith('OSS ');

export const deleteExactKey = async (
  client: Pick<ReturnType<typeof createOssClient>, 'delete' | 'head'>,
  key: string
) => {
  try {
    await withOperationTimeout(
      client.delete(key),
      ossOperationTimeoutMs,
      `OSS delete timed out for key ${key}`
    );
  } catch (deleteError: any) {
    if (isMissingObjectError(deleteError)) return;
    if (isOssOperationTimeout(deleteError)) throw deleteError;

    try {
      await withOperationTimeout(
        client.head(key),
        ossOperationTimeoutMs,
        `OSS head timed out for key ${key}`
      );
    } catch (headError: any) {
      if (isMissingObjectError(headError)) return;
    }

    throw deleteError;
  }
};

export const cleanupOwnedResources = async (resources: {
  iconPath?: string | null;
  exactKeys: string[];
  prefixes: string[];
}): Promise<ResourceCleanupResult> => {
  const uploadRoot = process.env.UPLOAD_PATH || './public/games';
  const localIcon = resolveOwnedLocalPath(uploadRoot, resources.iconPath);
  let localIconRemoved = false;
  if (localIcon) await fs.rm(localIcon, { force: true });
  localIconRemoved = Boolean(localIcon);
  if (!resources.exactKeys.length && !resources.prefixes.length) {
    return {
      localIconRemoved,
      exactObjectCount: 0,
      prefixObjectCount: 0,
      prefixCount: 0,
    };
  }

  try {
    assertOssConfigured();
  } catch (error) {
    return {
      localIconRemoved,
      exactObjectCount: 0,
      prefixObjectCount: 0,
      prefixCount: resources.prefixes.length,
      skippedOssCleanup: true,
      error: error instanceof Error ? error.message : 'OSS configuration missing',
    };
  }

  const client = createOssClient();
  for (const key of resources.exactKeys) {
    await deleteExactKey(client, key);
  }
  let prefixObjectCount = 0;
  for (const prefix of resources.prefixes) prefixObjectCount += await deletePrefix(client, prefix);
  return {
    localIconRemoved,
    exactObjectCount: resources.exactKeys.length,
    prefixObjectCount,
    prefixCount: resources.prefixes.length,
  };
};

type CleanupResult = ResourceCleanupResult;

const withTimeout = async <T>(operation: Promise<T>, timeoutMs: number, message: string): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
};

export class GameDeletionError extends Error {
  constructor(public code: 'NOT_FOUND' | 'CLEANUP_FAILED' | 'DELETE_CONFLICT', message: string) {
    super(message);
  }
}

const restoreAfterCleanupFailure = async (gameId: number) => {
  await db.pool.query(
    `UPDATE games SET status = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ? AND status = 'deleting'`,
    ['offline', gameId]
  );
};

export const deleteGameCompletely = async (
  gameId: number,
  actor: { userId: number; role: Role },
  options: DeletionOptions = {}
) => {
  const connection = await db.pool.getConnection();
  let resources: { iconPath?: string | null; exactKeys: string[]; prefixes: string[] };
  let originalStatus = '';
  try {
    await connection.beginTransaction();
    const [games]: any = await connection.query(
      'SELECT id, status, icon_path, zip_oss_key FROM games WHERE id = ? FOR UPDATE',
      [gameId]
    );
    const game = games[0];
    if (!game) throw new GameDeletionError('NOT_FOUND', '游戏不存在');
    originalStatus = game.status;
    const [sessions]: any = await connection.query(
      'SELECT upload_oss_key, target_oss_prefix FROM upload_sessions WHERE game_id = ?',
      [gameId]
    );
    const owned = dedupeOwnedResources({ zipOssKey: game.zip_oss_key, uploadSessions: sessions });
    resources = { iconPath: game.icon_path, ...owned };
    await connection.query(
      `UPDATE games SET status = 'deleting', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [gameId]
    );
    await connection.query(
      `UPDATE upload_sessions SET status = 'superseded', updated_at = CURRENT_TIMESTAMP
       WHERE game_id = ? AND status <> 'superseded'`,
      [gameId]
    );
    await connection.query(
      `UPDATE processing_jobs SET status = 'dead', lease_owner = NULL, lease_token = NULL,
         lease_expires_at = NULL, last_error_code = 'GAME_DELETED',
         last_error_message = 'Game deletion requested', updated_at = CURRENT_TIMESTAMP
       WHERE game_id = ? AND status <> 'dead'`,
      [gameId]
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    connection.release();
    throw error;
  }
  connection.release();

  let cleanupResult: CleanupResult & { failed?: boolean; error?: string };
  try {
    cleanupResult = await withTimeout(
      cleanupOwnedResources(resources!),
      cleanupTimeoutMs,
      `Game cleanup timed out after ${cleanupTimeoutMs}ms`
    );
  } catch (error) {
    if (options.cleanupFailureMode === 'remove-record') {
      cleanupResult = {
        localIconRemoved: false,
        exactObjectCount: resources!.exactKeys.length,
        prefixObjectCount: 0,
        prefixCount: resources!.prefixes.length,
        failed: true,
        error: error instanceof Error ? error.message : 'cleanup failed',
      };
    } else {
      await restoreAfterCleanupFailure(gameId);
    throw new GameDeletionError('CLEANUP_FAILED', '文件或 OSS 清理失败，游戏已下架，可稍后重试');
    }
  }

  const finalConnection = await db.pool.getConnection();
  try {
    await finalConnection.beginTransaction();
    await finalConnection.query('UPDATE games SET current_upload_session_id = NULL WHERE id = ?', [gameId]);
    const [result]: any = await finalConnection.query(
      `DELETE FROM games WHERE id = ? AND status = 'deleting'`,
      [gameId]
    );
    if (result.affectedRows !== 1) {
      throw new GameDeletionError('DELETE_CONFLICT', '游戏状态已变化，未完成最终删除');
    }
    await writeAuditLog(finalConnection, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'game.delete',
      targetType: 'game',
      targetId: String(gameId),
      metadata: { originalStatus, cleanup: cleanupResult },
    });
    await finalConnection.commit();
    return { id: gameId, cleanup: cleanupResult };
  } catch (error) {
    await finalConnection.rollback();
    throw error;
  } finally {
    finalConnection.release();
  }
};

export const clearDeletingGames = async (actor: { userId: number; role: Role }) => {
  const [rows]: any = await db.pool.query(
    `SELECT id FROM games WHERE status = 'deleting' ORDER BY updated_at ASC, id ASC`
  );
  const deleted: Array<{ id: number; cleanup: CleanupResult & { failed?: boolean; error?: string } }> = [];
  const failed: Array<{ id: number; error: string; code?: string }> = [];

  for (const row of rows) {
    const id = Number(row.id);
    try {
      const result = await deleteGameCompletely(id, actor, { cleanupFailureMode: 'remove-record' });
      deleted.push(result);
    } catch (error) {
      failed.push({
        id,
        error: error instanceof Error ? error.message : 'delete failed',
        code: error instanceof GameDeletionError ? error.code : undefined,
      });
    }
  }

  return { deleted, failed };
};
