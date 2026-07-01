import { describe, expect, it } from 'vitest';
import {
  HEARTBEAT_MAX_SECONDS,
  LEGACY_COMPLETION_SECONDS,
  acceptHeartbeatSeconds,
  canCompleteLegacy,
} from '../../src/domain/playSessionPolicy';

describe('play session policy', () => {
  it('caps a heartbeat to the server-approved interval', () => {
    expect(acceptHeartbeatSeconds(60)).toBe(HEARTBEAT_MAX_SECONDS);
    expect(acceptHeartbeatSeconds(5)).toBe(5);
    expect(acceptHeartbeatSeconds(-1)).toBe(0);
  });

  it('requires sixty active seconds for legacy completion', () => {
    expect(canCompleteLegacy(LEGACY_COMPLETION_SECONDS - 1)).toBe(false);
    expect(canCompleteLegacy(LEGACY_COMPLETION_SECONDS)).toBe(true);
  });
});
