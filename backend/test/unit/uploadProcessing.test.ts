import { describe, expect, it } from 'vitest';
import {
  buildRequestFingerprint, buildUploadObjectKeys, getFailureTransition,
  isPermanentProcessingError, isValidJobTransition,
} from '../../src/domain/uploadProcessing';

describe('upload processing domain', () => {
  it('builds immutable object paths with the current year and session id', () => {
    expect(buildUploadObjectKeys(9, 'session-123', new Date('2027-01-01T00:00:00Z'))).toEqual({
      objectYear: 2027,
      sourceKey: 'game-zips/2027/9/session-123/source.zip',
      verifiedKey: 'game-zips/2027/9/session-123/verified.zip',
      targetPrefix: 'webgl-games/2027/9/session-123',
    });
  });

  it('creates a stable fingerprint from normalized file metadata', () => {
    expect(buildRequestFingerprint(' GAME.ZIP ', 123)).toBe(buildRequestFingerprint('game.zip', 123));
    expect(buildRequestFingerprint('game.zip', 123)).not.toBe(buildRequestFingerprint('game.zip', 124));
  });

  it('uses 10s and 20s retry delays before marking the third failure dead', () => {
    expect(getFailureTransition(1, false)).toEqual({ status: 'retry_wait', delaySeconds: 10 });
    expect(getFailureTransition(2, false)).toEqual({ status: 'retry_wait', delaySeconds: 20 });
    expect(getFailureTransition(3, false)).toEqual({ status: 'dead', delaySeconds: null });
  });

  it('does not retry permanent ZIP validation errors', () => {
    for (const code of ['ZIP_PATH_TRAVERSAL', 'ZIP_INVALID_STRUCTURE', 'ZIP_FILE_COUNT_LIMIT', 'ZIP_EXTRACTED_SIZE_LIMIT']) {
      expect(isPermanentProcessingError(code)).toBe(true);
      expect(getFailureTransition(1, true).status).toBe('dead');
    }
  });

  it('permits only declared processing job transitions', () => {
    expect(isValidJobTransition('queued', 'running')).toBe(true);
    expect(isValidJobTransition('running', 'retry_wait')).toBe(true);
    expect(isValidJobTransition('retry_wait', 'running')).toBe(true);
    expect(isValidJobTransition('succeeded', 'running')).toBe(false);
    expect(isValidJobTransition('dead', 'queued')).toBe(false);
  });
});
