import { describe, expect, it } from 'vitest';
import { buildOssClientOptions } from '../../src/utils/ossClient';

describe('buildOssClientOptions', () => {
  it('uses the internal endpoint for server-side OSS traffic when configured', () => {
    const options = buildOssClientOptions({
      region: 'oss-cn-hangzhou',
      bucket: 'example-webgl-bucket',
      playBaseUrl: 'https://play.example.com',
      stsRoleArn: 'acs:ram::123:role/upload',
      accessKeyId: 'key',
      accessKeySecret: 'secret',
      internalEndpoint: 'https://example-webgl-bucket.oss-cn-hangzhou-internal.aliyuncs.com',
    });

    expect(options).toMatchObject({
      region: 'oss-cn-hangzhou',
      bucket: 'example-webgl-bucket',
      endpoint: 'https://example-webgl-bucket.oss-cn-hangzhou-internal.aliyuncs.com',
      accessKeyId: 'key',
      accessKeySecret: 'secret',
    });
  });

  it('omits endpoint when no internal endpoint is configured', () => {
    const options = buildOssClientOptions({
      region: 'oss-cn-hangzhou',
      bucket: 'example-webgl-bucket',
      playBaseUrl: 'https://play.example.com',
      stsRoleArn: 'acs:ram::123:role/upload',
      accessKeyId: 'key',
      accessKeySecret: 'secret',
      internalEndpoint: '',
    });

    expect(options).not.toHaveProperty('endpoint');
  });
});
