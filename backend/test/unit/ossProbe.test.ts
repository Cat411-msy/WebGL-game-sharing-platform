import { describe, expect, it } from 'vitest';
import { buildOssProbeKey } from '../../src/domain/ossProbe';

describe('OSS deployment probe key', () => {
  it('stays inside the role-authorized game-zips prefix', () => {
    const key = buildOssProbeKey('probe-id', 1719050000000);

    expect(key).toBe('game-zips/probes/1719050000000-probe-id/source.zip');
  });
});
