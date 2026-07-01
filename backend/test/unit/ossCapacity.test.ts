import { describe, expect, it } from 'vitest';
import { ONE_GAME_BYTES, estimateRemainingGames } from '../../src/services/ossCapacity';

describe('OSS capacity estimate', () => {
  it('uses a conservative one GiB per game and rounds down', () => {
    expect(estimateRemainingGames({ quotaBytes: 10 * ONE_GAME_BYTES, usedBytes: 3.2 * ONE_GAME_BYTES })).toBe(6);
  });

  it('does not invent a remaining count without a storage quota', () => {
    expect(estimateRemainingGames({ quotaBytes: null, usedBytes: 3.2 * ONE_GAME_BYTES })).toBeNull();
  });
});
