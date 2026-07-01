type CompletionStatus = 'issued' | 'verified' | 'enqueued';

export interface CompletionSession {
  id: string;
  status: CompletionStatus;
  uploadObjectKey: string;
  declaredSize: number;
  sessionExpiresAt: Date;
}

export interface HeadObjectResult {
  size: number;
  etag?: string;
  crc64?: string;
}

export class UploadCompletionError extends Error {
  constructor(
    public readonly code:
      | 'OBJECT_NOT_FOUND'
      | 'SIZE_MISMATCH'
      | 'SESSION_EXPIRED',
    message: string
  ) {
    super(message);
    this.name = 'UploadCompletionError';
  }
}

const normalizeEtag = (etag?: string) => etag?.replace(/^"|"$/g, '');

export const verifyUploadCompletion = async (input: {
  session: CompletionSession;
  now: Date;
  headObject: (objectKey: string) => Promise<HeadObjectResult>;
}) => {
  if (input.session.status === 'verified' || input.session.status === 'enqueued') {
    return { kind: 'already_verified' as const };
  }
  if (input.session.sessionExpiresAt.getTime() <= input.now.getTime()) {
    throw new UploadCompletionError('SESSION_EXPIRED', 'Upload session has expired');
  }

  let object: HeadObjectResult;
  try {
    object = await input.headObject(input.session.uploadObjectKey);
  } catch (error: any) {
    if (error?.status === 404 || error?.statusCode === 404 || error?.code === 'NoSuchKey') {
      throw new UploadCompletionError('OBJECT_NOT_FOUND', 'Uploaded object does not exist');
    }
    throw error;
  }

  if (Number(object.size) !== Number(input.session.declaredSize)) {
    throw new UploadCompletionError(
      'SIZE_MISMATCH',
      'Uploaded object size does not match the declared size'
    );
  }

  return {
    kind: 'verified' as const,
    actualSize: Number(object.size),
    etag: normalizeEtag(object.etag),
    crc64: object.crc64,
  };
};
