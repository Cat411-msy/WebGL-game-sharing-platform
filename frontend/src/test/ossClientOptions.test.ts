import { describe, expect, it, vi } from 'vitest';
import { buildBrowserOssClientOptions } from '../utils/ossClientOptions';

describe('browser OSS client options', () => {
  it('forces HTTPS for direct multipart uploads', () => {
    const refreshSTSToken = vi.fn();
    const options = buildBrowserOssClientOptions(
      {
        uploadSessionId: 'session-1',
        region: 'oss-cn-hangzhou',
        bucket: 'game-review-test',
        objectKey: 'game-zips/2026/9/source.zip',
        maxSize: 1024,
        expiresAt: '2026-06-21T00:00:00.000Z',
        credentials: {
          accessKeyId: 'temporary-id',
          accessKeySecret: 'temporary-secret',
          securityToken: 'temporary-token',
        },
      },
      refreshSTSToken
    );

    expect(options).toMatchObject({
      region: 'oss-cn-hangzhou',
      bucket: 'game-review-test',
      secure: true,
      refreshSTSToken,
      refreshSTSTokenInterval: 300000,
    });
  });
});
