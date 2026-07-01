import fs from 'fs';
import os from 'os';
import path from 'path';
import { hostname } from 'os';
import { RowDataPacket } from 'mysql2';
import db from './db';
import {
  createOssClient,
  getContentEncoding,
  getContentType,
  MAX_WEBGL_EXTRACTED_SIZE,
  MAX_WEBGL_FILE_COUNT,
  objectUrl,
} from './ossClient';
import {
  isSafeZipPath,
  normalizeZipPath,
  safeTempName,
  stripRootPrefix,
  toPosixObjectPath,
  validateWebGLZipEntries,
  ZipEntryInfo,
} from './webglZip';
import { createProcessingJobRepository, ProcessingJob } from '../repositories/processingJobRepository';
import { isPermanentProcessingError } from '../domain/uploadProcessing';
import { metrics } from '../observability/metrics';

// unzipper has no bundled TypeScript declarations in this project.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const unzipper = require('unzipper');

interface WorkerUploadRow extends RowDataPacket {
  game_id: number;
  upload_session_id: string;
  upload_oss_key: string;
  target_oss_prefix: string;
  current_upload_session_id: string | null;
}

class ProcessingFailure extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = 'ProcessingFailure';
  }
}

const tempRoot = process.env.WEBGL_TEMP_PATH || path.join(os.tmpdir(), 'webgl-processing');
const concurrency = Math.max(1, Number(process.env.WEBGL_PROCESS_CONCURRENCY || 1));
const workerOwner = `${hostname()}-${process.pid}`;
const repository = createProcessingJobRepository(db.pool);
let stopping = false;
let workerStarted = false;

const refreshQueueMetrics = async () => {
  const [rows]: any = await db.pool.query(
    `SELECT status, COUNT(*) AS count FROM processing_jobs GROUP BY status`
  );
  const counts = Object.fromEntries(rows.map((row: any) => [row.status, Number(row.count)]));
  metrics.setQueueDepths({
    queued: counts.queued ?? 0,
    running: counts.running ?? 0,
    retryWait: counts.retry_wait ?? 0,
    dead: counts.dead ?? 0,
  });
};

export const canCommitProcessingResult = (
  currentUploadSessionId: string | null,
  jobUploadSessionId: string
) => currentUploadSessionId === jobUploadSessionId;

const sleep = (milliseconds: number) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

const ensureTempRoot = () => {
  if (!fs.existsSync(tempRoot)) {
    fs.mkdirSync(tempRoot, { recursive: true });
  }
};

const cleanupFile = (filePath: string) => {
  if (fs.existsSync(filePath)) {
    fs.rmSync(filePath, { force: true });
  }
};

const getWorkerUpload = async (
  uploadSessionId: string
): Promise<WorkerUploadRow | null> => {
  const [rows] = await db.pool.query<WorkerUploadRow[]>(
    `SELECT us.game_id, us.id AS upload_session_id, us.upload_oss_key,
            us.target_oss_prefix, g.current_upload_session_id
     FROM upload_sessions us
     JOIN games g ON g.id = us.game_id
     WHERE us.id = ?`,
    [uploadSessionId]
  );
  return rows[0] ?? null;
};

const updateCurrentGame = async (
  gameId: number,
  uploadSessionId: string,
  fields: {
    status?: string;
    progress?: number;
    errorMessage?: string | null;
    playBaseUrl?: string;
    entryUrl?: string;
  }
) => {
  const assignments: string[] = [];
  const values: unknown[] = [];
  if (fields.status !== undefined) {
    assignments.push('status = ?');
    values.push(fields.status);
  }
  if (fields.progress !== undefined) {
    assignments.push('processing_progress = ?');
    values.push(fields.progress);
  }
  if (fields.errorMessage !== undefined) {
    assignments.push('error_message = ?');
    values.push(fields.errorMessage);
  }
  if (fields.playBaseUrl !== undefined) {
    assignments.push('webgl_path = ?', 'play_base_url = ?');
    values.push(fields.playBaseUrl, fields.playBaseUrl);
  }
  if (fields.entryUrl !== undefined) {
    assignments.push('entry_url = ?');
    values.push(fields.entryUrl);
  }
  assignments.push('updated_at = CURRENT_TIMESTAMP');
  values.push(gameId, uploadSessionId);

  const [result]: any = await db.pool.query(
    `UPDATE games SET ${assignments.join(', ')}
     WHERE id = ? AND current_upload_session_id = ?`,
    values
  );
  return Number(result.affectedRows) === 1;
};

const validationErrorCode = (
  entries: ZipEntryInfo[],
  validation: ReturnType<typeof validateWebGLZipEntries>
) => {
  if (entries.some((entry) => !isSafeZipPath(entry.path))) return 'ZIP_PATH_TRAVERSAL';
  if (validation.fileCount > MAX_WEBGL_FILE_COUNT) return 'ZIP_FILE_COUNT_LIMIT';
  if (validation.totalSize > MAX_WEBGL_EXTRACTED_SIZE) return 'ZIP_EXTRACTED_SIZE_LIMIT';
  return 'ZIP_INVALID_STRUCTURE';
};

const processClaimedJob = async (job: ProcessingJob) => {
  const upload = await getWorkerUpload(job.uploadSessionId);
  if (!upload) {
    throw new ProcessingFailure('UPLOAD_SESSION_NOT_FOUND', 'Upload session does not exist');
  }
  if (!canCommitProcessingResult(upload.current_upload_session_id, job.uploadSessionId)) {
    await repository.markSucceeded(job.id, job.leaseToken!);
    return;
  }

  ensureTempRoot();
  const tempZipPath = path.join(
    tempRoot,
    `${job.id}-${Date.now()}-${safeTempName(path.basename(upload.upload_oss_key))}`
  );
  const heartbeat = setInterval(() => {
    void repository.heartbeat(job.id, job.leaseToken!);
  }, 30_000);

  try {
    const oss = createOssClient();
    await updateCurrentGame(job.gameId, job.uploadSessionId, {
      status: 'processing',
      progress: 5,
      errorMessage: null,
    });
    await repository.heartbeat(job.id, job.leaseToken!, 5);
    await oss.get(upload.upload_oss_key, tempZipPath);
    await repository.heartbeat(job.id, job.leaseToken!, 15);

    const directory = await unzipper.Open.file(tempZipPath);
    const entries: ZipEntryInfo[] = directory.files.map((entry: any) => ({
      path: entry.path,
      isDirectory: entry.type === 'Directory',
      uncompressedSize: Number(entry.uncompressedSize || 0),
    }));
    const validation = validateWebGLZipEntries(
      entries,
      MAX_WEBGL_EXTRACTED_SIZE,
      MAX_WEBGL_FILE_COUNT
    );
    if (!validation.ok) {
      throw new ProcessingFailure(
        validationErrorCode(entries, validation),
        validation.error || 'WebGL ZIP validation failed'
      );
    }

    let uploaded = 0;
    const files = directory.files.filter((entry: any) => entry.type !== 'Directory');
    for (const entry of files) {
      const normalized = normalizeZipPath(entry.path);
      if (
        validation.rootPrefix &&
        !normalized.startsWith(`${validation.rootPrefix}/`)
      ) {
        continue;
      }
      const relativePath = stripRootPrefix(entry.path, validation.rootPrefix);
      if (!relativePath || relativePath.endsWith('/')) continue;

      const objectKey = toPosixObjectPath(upload.target_oss_prefix, relativePath);
      const headers: Record<string, string> = {
        'Content-Type': getContentType(objectKey),
        'Cache-Control': relativePath === 'index.html'
          ? 'no-cache'
          : 'public, max-age=31536000, immutable',
      };
      const encoding = getContentEncoding(objectKey);
      if (encoding) headers['Content-Encoding'] = encoding;
      await oss.putStream(objectKey, entry.stream(), { headers } as any);

      uploaded += 1;
      const progress = 25 + Math.floor((uploaded / Math.max(files.length, 1)) * 70);
      const accepted = await repository.heartbeat(job.id, job.leaseToken!, progress);
      if (!accepted) {
        throw new ProcessingFailure('LEASE_LOST', 'Processing lease was lost');
      }
      await updateCurrentGame(job.gameId, job.uploadSessionId, { progress });
    }

    const playBaseUrl = objectUrl(upload.target_oss_prefix);
    const committed = await updateCurrentGame(job.gameId, job.uploadSessionId, {
      status: 'preheat',
      progress: 100,
      errorMessage: null,
      playBaseUrl,
      entryUrl: `${playBaseUrl}/index.html`,
    });
    if (!committed) {
      throw new ProcessingFailure('SESSION_SUPERSEDED', 'A newer upload session replaced this job');
    }
    await repository.markSucceeded(job.id, job.leaseToken!);
  } finally {
    clearInterval(heartbeat);
    cleanupFile(tempZipPath);
  }
};

const workerLoop = async (index: number) => {
  const owner = `${workerOwner}-${index}`;
  while (!stopping) {
    const job = await repository.claimNext(owner);
    if (!job) {
      await refreshQueueMetrics();
      await sleep(1_000);
      continue;
    }
    const startedAt = Date.now();
    try {
      await processClaimedJob(job);
      metrics.recordProcessing({
        success: true,
        durationMs: Date.now() - startedAt,
        retryCount: Math.max(0, job.attemptCount - 1),
      });
    } catch (error) {
      const code = error instanceof ProcessingFailure ? error.code : 'PROCESSING_FAILED';
      const message = error instanceof Error ? error.message : 'WebGL processing failed';
      const permanent = isPermanentProcessingError(code);
      await repository.markFailed(job.id, job.leaseToken!, code, message, permanent);
      metrics.recordProcessing({
        success: false,
        durationMs: Date.now() - startedAt,
        retryCount: Math.max(0, job.attemptCount - 1),
      });
      if (permanent || job.attemptCount >= job.maxAttempts) {
        await updateCurrentGame(job.gameId, job.uploadSessionId, {
          status: 'failed',
          progress: 0,
          errorMessage: message,
        });
      }
    } finally {
      await refreshQueueMetrics();
    }
  }
};

export const startWebGLProcessingWorker = () => {
  if (workerStarted) return;
  workerStarted = true;
  stopping = false;
  for (let index = 0; index < concurrency; index += 1) {
    void workerLoop(index).catch((error) => {
      console.error('WebGL worker loop failed', {
        name: error instanceof Error ? error.name : 'UnknownError',
        message: error instanceof Error ? error.message : 'Unknown error',
      });
    });
  }
};

export const stopWebGLProcessingWorker = () => {
  stopping = true;
  workerStarted = false;
};
