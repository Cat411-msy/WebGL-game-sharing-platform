import { describe, expect, it, vi } from 'vitest';
import { verifyUploadCompletion } from '../../src/services/uploadCompletion';

const session = {
  id: 'session-1',
  status: 'issued' as const,
  uploadObjectKey: 'game-zips/2026/9/session-1/source.zip',
  declaredSize: 100,
  sessionExpiresAt: new Date('2026-06-21T13:00:00Z'),
};

describe('verifyUploadCompletion', () => {
  it('uses the immutable object key from the upload session', async () => {
    const headObject = vi.fn().mockResolvedValue({
      size: 100,
      etag: '"abc"',
      crc64: '123',
    });

    const result = await verifyUploadCompletion({
      session,
      now: new Date('2026-06-21T12:00:00Z'),
      headObject,
    });

    expect(headObject).toHaveBeenCalledWith(session.uploadObjectKey);
    expect(result).toEqual({
      kind: 'verified',
      actualSize: 100,
      etag: 'abc',
      crc64: '123',
    });
  });

  it('rejects a missing OSS object', async () => {
    const headObject = vi.fn().mockRejectedValue({ status: 404 });

    await expect(verifyUploadCompletion({
      session,
      now: new Date('2026-06-21T12:00:00Z'),
      headObject,
    })).rejects.toMatchObject({ code: 'OBJECT_NOT_FOUND' });
  });

  it('rejects a real size that differs from the declared size', async () => {
    const headObject = vi.fn().mockResolvedValue({
      size: 99,
      etag: 'abc',
    });

    await expect(verifyUploadCompletion({
      session,
      now: new Date('2026-06-21T12:00:00Z'),
      headObject,
    })).rejects.toMatchObject({ code: 'SIZE_MISMATCH' });
  });

  it('is idempotent after verification and does not call OSS again', async () => {
    const headObject = vi.fn();
    const result = await verifyUploadCompletion({
      session: { ...session, status: 'verified' },
      now: new Date('2026-06-21T12:00:00Z'),
      headObject,
    });

    expect(result).toEqual({ kind: 'already_verified' });
    expect(headObject).not.toHaveBeenCalled();
  });
});
