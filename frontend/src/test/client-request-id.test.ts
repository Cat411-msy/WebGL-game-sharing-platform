import { afterEach, describe, expect, it, vi } from 'vitest';
import { createClientRequestId } from '../utils/clientRequestId';

describe('createClientRequestId', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses randomUUID when the browser provides it', () => {
    expect(createClientRequestId({ randomUUID: () => 'native-id' })).toBe('native-id');
  });

  it('creates a bounded id when randomUUID is unavailable on HTTP', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1750867200000);
    vi.spyOn(Math, 'random').mockReturnValue(0.123456789);

    const id = createClientRequestId({});

    expect(id).toMatch(/^upload-1750867200000-[a-z0-9]+$/);
    expect(id.length).toBeLessThanOrEqual(100);
  });
});
