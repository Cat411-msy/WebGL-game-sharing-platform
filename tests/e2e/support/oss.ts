const OSS = require('../../../backend/node_modules/ali-oss');

export async function listExactOssKeys(prefixes: string[]) {
  const client = new OSS({
    region: process.env.ALIYUN_OSS_REGION,
    bucket: process.env.ALIYUN_OSS_BUCKET,
    accessKeyId: process.env.ALIYUN_ACCESS_KEY_ID,
    accessKeySecret: process.env.ALIYUN_ACCESS_KEY_SECRET,
    secure: true,
  });
  const keys: string[] = [];
  for (const prefix of prefixes) {
    let marker: string | undefined;
    do {
      const result = await client.list({ prefix, marker, 'max-keys': 1000 });
      keys.push(...(result.objects || []).map((object: { name: string }) => object.name));
      marker = result.nextMarker || undefined;
    } while (marker);
  }
  return [...new Set(keys)];
}
