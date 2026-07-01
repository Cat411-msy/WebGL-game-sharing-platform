import { buildRequestFingerprint, buildUploadObjectKeys } from '../domain/uploadProcessing';
import {
  type NewUploadSession,
  type UploadSession,
} from '../repositories/uploadSessionRepository';

interface UploadSessionRepository {
  findByClientRequest(gameId: number, clientRequestId: string): Promise<UploadSession | null>;
  create(session: NewUploadSession): Promise<void>;
  countCreatedSinceByUser?(userId: number, since: Date): Promise<number>;
}

interface TemporaryCredentials {
  accessKeyId: string;
  accessKeySecret: string;
  securityToken: string;
  expiresAt: Date;
}

export class UploadSessionError extends Error {
  constructor(
    public readonly code: 'IDEMPOTENCY_CONFLICT' | 'UPLOAD_DAILY_LIMIT',
    message: string
  ) {
    super(message);
    this.name = 'UploadSessionError';
  }
}

export const issueUploadSession = async (
  input: {
    gameId: number;
    userId: number;
    clientRequestId: string;
    filename: string;
    declaredSize: number;
    now: Date;
  },
  dependencies: {
    repository: UploadSessionRepository;
    config: { region: string; bucket: string };
    createId: () => string;
    dailySessionLimit?: number;
    issueCredentials: (
      objectKey: string,
      sessionId: string
    ) => Promise<TemporaryCredentials>;
  }
) => {
  const requestFingerprint = buildRequestFingerprint(
    input.filename,
    input.declaredSize
  );
  const existing = await dependencies.repository.findByClientRequest(
    input.gameId,
    input.clientRequestId
  );
  if (existing && existing.requestFingerprint !== requestFingerprint) {
    throw new UploadSessionError(
      'IDEMPOTENCY_CONFLICT',
      'Client request id was already used for a different file'
    );
  }

  if (!existing && dependencies.dailySessionLimit && dependencies.dailySessionLimit > 0) {
    const since = new Date(input.now.getTime() - 24 * 60 * 60 * 1000);
    const count = await dependencies.repository.countCreatedSinceByUser?.(input.userId, since);
    if (count !== undefined && count >= dependencies.dailySessionLimit) {
      throw new UploadSessionError(
        'UPLOAD_DAILY_LIMIT',
        `Daily upload limit reached. Please ask your teacher before uploading again.`
      );
    }
  }

  const sessionId = existing?.id ?? dependencies.createId();
  const keys = existing
    ? {
        sourceKey: existing.uploadObjectKey,
        targetPrefix: existing.targetObjectPrefix,
        objectYear: new Date(existing.sessionExpiresAt).getUTCFullYear(),
      }
    : buildUploadObjectKeys(input.gameId, sessionId, input.now);
  const credentials = await dependencies.issueCredentials(
    keys.sourceKey,
    sessionId
  );
  const sessionExpiresAt = existing?.sessionExpiresAt
    ?? new Date(input.now.getTime() + 24 * 60 * 60 * 1000);

  if (!existing) {
    await dependencies.repository.create({
      id: sessionId,
      gameId: input.gameId,
      userId: input.userId,
      clientRequestId: input.clientRequestId,
      requestFingerprint,
      objectYear: keys.objectYear,
      ossRegion: dependencies.config.region,
      ossBucket: dependencies.config.bucket,
      uploadObjectKey: keys.sourceKey,
      targetObjectPrefix: keys.targetPrefix,
      originalFilename: input.filename,
      declaredSize: input.declaredSize,
      credentialExpiresAt: credentials.expiresAt,
      sessionExpiresAt,
    });
  }

  return {
    uploadSessionId: sessionId,
    requestFingerprint,
    region: existing?.ossRegion ?? dependencies.config.region,
    bucket: existing?.ossBucket ?? dependencies.config.bucket,
    objectKey: keys.sourceKey,
    declaredSize: existing?.declaredSize ?? input.declaredSize,
    expiresAt: credentials.expiresAt,
    sessionExpiresAt,
    credentials,
  };
};
