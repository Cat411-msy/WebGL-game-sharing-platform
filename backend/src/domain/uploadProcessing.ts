import { createHash } from 'crypto';

export type ProcessingJobStatus = 'queued' | 'running' | 'retry_wait' | 'succeeded' | 'dead';

export const buildUploadObjectKeys = (gameId: number, uploadSessionId: string, now = new Date()) => {
  const objectYear = now.getFullYear();
  const base = `${objectYear}/${gameId}/${uploadSessionId}`;
  return {
    objectYear,
    sourceKey: `game-zips/${base}/source.zip`,
    verifiedKey: `game-zips/${base}/verified.zip`,
    targetPrefix: `webgl-games/${base}`,
  };
};

export const buildRequestFingerprint = (fileName: string, fileSize: number) =>
  createHash('sha256')
    .update(`${fileName.trim().toLowerCase()}\n${fileSize}`)
    .digest('hex');

const permanentErrorCodes = new Set([
  'ZIP_PATH_TRAVERSAL',
  'ZIP_INVALID_STRUCTURE',
  'ZIP_FILE_COUNT_LIMIT',
  'ZIP_EXTRACTED_SIZE_LIMIT',
]);

export const isPermanentProcessingError = (code: string) => permanentErrorCodes.has(code);

export const getFailureTransition = (attemptCount: number, permanent: boolean) => {
  if (permanent || attemptCount >= 3) {
    return { status: 'dead' as const, delaySeconds: null };
  }
  return {
    status: 'retry_wait' as const,
    delaySeconds: attemptCount === 1 ? 10 : 20,
  };
};

const transitions: Record<ProcessingJobStatus, ReadonlySet<ProcessingJobStatus>> = {
  queued: new Set(['running']),
  running: new Set(['retry_wait', 'succeeded', 'dead']),
  retry_wait: new Set(['running']),
  succeeded: new Set(),
  dead: new Set(),
};

export const isValidJobTransition = (from: ProcessingJobStatus, to: ProcessingJobStatus) =>
  transitions[from].has(to);
