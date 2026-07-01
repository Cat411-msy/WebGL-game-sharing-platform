import { describe, expect, it, vi } from 'vitest';

import {
  REDACTED_VALUE,
  createJsonLogger,
  redactSensitive,
} from '../../src/observability/logger';

describe('structured observability logger', () => {
  it('recursively redacts sensitive fields without mutating the input', () => {
    const input = {
      password: 'plain-text',
      profile: {
        jwt: 'signed-token',
        accessKeySecret: 'cloud-secret',
        credentials: [
          {
            sts_token: 'temporary-token',
            Authorization: 'Bearer token',
          },
        ],
      },
      safe: 'visible',
    };

    expect(redactSensitive(input)).toEqual({
      password: REDACTED_VALUE,
      profile: {
        jwt: REDACTED_VALUE,
        accessKeySecret: REDACTED_VALUE,
        credentials: [
          {
            sts_token: REDACTED_VALUE,
            Authorization: REDACTED_VALUE,
          },
        ],
      },
      safe: 'visible',
    });
    expect(input.profile.jwt).toBe('signed-token');
  });

  it('writes one JSON object with standard fields and redacted metadata', () => {
    const write = vi.fn();
    const logger = createJsonLogger({
      now: () => new Date('2026-06-21T08:09:10.000Z'),
      write,
    });

    logger.info('request completed', {
      requestId: 'request-1',
      nested: { password: 'secret' },
    });

    expect(write).toHaveBeenCalledTimes(1);
    const line = write.mock.calls[0][0];
    expect(line.endsWith('\n')).toBe(true);
    expect(JSON.parse(line)).toEqual({
      timestamp: '2026-06-21T08:09:10.000Z',
      level: 'info',
      message: 'request completed',
      requestId: 'request-1',
      nested: { password: REDACTED_VALUE },
    });
  });

  it('replaces circular references instead of failing the log call', () => {
    const metadata: Record<string, unknown> = { password: 'secret' };
    metadata.self = metadata;

    expect(redactSensitive(metadata)).toEqual({
      password: REDACTED_VALUE,
      self: '[Circular]',
    });
  });
});
