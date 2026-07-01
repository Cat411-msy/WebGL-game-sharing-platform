import { describe, expect, it } from 'vitest';
import { canCommitProcessingResult } from '../../src/utils/webglProcessor';

describe('WebGL processing session isolation', () => {
  it('allows only the current upload session to publish paths', () => {
    expect(canCommitProcessingResult('session-new', 'session-new')).toBe(true);
    expect(canCommitProcessingResult('session-new', 'session-old')).toBe(false);
    expect(canCommitProcessingResult(null, 'session-old')).toBe(false);
  });
});
