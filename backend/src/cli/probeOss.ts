import OSS from 'ali-oss';
import { randomUUID } from 'crypto';
import {
  assertOssConfigured,
  createOssClient,
  createStsClient,
  getOssConfig,
} from '../utils/ossClient';
import { buildOssProbeKey } from '../domain/ossProbe';

const run = async () => {
  assertOssConfigured();
  const config = getOssConfig();
  const objectKey = buildOssProbeKey(randomUUID());
  const policy = {
    Version: '1',
    Statement: [{
      Effect: 'Allow',
      Action: ['oss:PutObject'],
      Resource: [`acs:oss:*:*:${config.bucket}/${objectKey}`],
    }],
  };
  const assumed: any = await createStsClient().assumeRole(
    config.stsRoleArn,
    JSON.stringify(policy),
    900,
    `deploy-probe-${Date.now()}`
  );
  console.log('OSS_PROBE_STAGE=sts_assume_ok');
  const uploadClient = new OSS({
    region: config.region,
    bucket: config.bucket,
    accessKeyId: assumed.credentials.AccessKeyId,
    accessKeySecret: assumed.credentials.AccessKeySecret,
    stsToken: assumed.credentials.SecurityToken,
  });
  const backendClient = createOssClient();

  try {
    await uploadClient.put(objectKey, Buffer.from('game-review deployment probe', 'utf8'));
    console.log('OSS_PROBE_STAGE=sts_put_ok');
    const head: any = await backendClient.head(objectKey);
    console.log('OSS_PROBE_STAGE=backend_head_ok');
    const size = Number(head?.res?.headers?.['content-length'] || 0);
    if (size <= 0) throw new Error('OSS HeadObject returned an invalid content length');
  } finally {
    await backendClient.delete(objectKey);
    console.log('OSS_PROBE_STAGE=backend_delete_ok');
  }
  console.log('OSS_PROBE_OK');
};

run().catch((error) => {
  console.error('OSS_PROBE_FAILED', error instanceof Error ? error.message : String(error));
  process.exit(1);
});
