import OSS from 'ali-oss';
import dotenv from 'dotenv';

dotenv.config();

export const MAX_WEBGL_ZIP_SIZE = Number(process.env.MAX_WEBGL_ZIP_SIZE || 4 * 1024 * 1024 * 1024);
export const MAX_WEBGL_EXTRACTED_SIZE = Number(process.env.MAX_WEBGL_EXTRACTED_SIZE || 8 * 1024 * 1024 * 1024);
export const MAX_WEBGL_FILE_COUNT = Number(process.env.MAX_WEBGL_FILE_COUNT || 20000);

export interface OssRuntimeConfig {
  region: string;
  bucket: string;
  playBaseUrl: string;
  stsRoleArn: string;
  accessKeyId: string;
  accessKeySecret: string;
  internalEndpoint: string;
}

export const getOssConfig = (): OssRuntimeConfig => {
  const config = {
    region: process.env.ALIYUN_OSS_REGION || '',
    bucket: process.env.ALIYUN_OSS_BUCKET || '',
    playBaseUrl: (process.env.ALIYUN_OSS_PLAY_BASE_URL || '').replace(/\/$/, ''),
    stsRoleArn: process.env.ALIYUN_OSS_STS_ROLE_ARN || '',
    accessKeyId: process.env.ALIYUN_ACCESS_KEY_ID || '',
    accessKeySecret: process.env.ALIYUN_ACCESS_KEY_SECRET || '',
    internalEndpoint: (process.env.ALIYUN_OSS_INTERNAL_ENDPOINT || '').replace(/\/$/, ''),
  };

  return config;
};

export const assertOssConfigured = () => {
  const config = getOssConfig();
  const required = {
    region: config.region,
    bucket: config.bucket,
    playBaseUrl: config.playBaseUrl,
    stsRoleArn: config.stsRoleArn,
    accessKeyId: config.accessKeyId,
    accessKeySecret: config.accessKeySecret,
  };
  const missing = Object.entries(required)
    .filter(([, value]) => !value)
    .map(([key]) => key);

  if (missing.length > 0) {
    throw new Error(`OSS configuration missing: ${missing.join(', ')}`);
  }
};

type ServerOssClientOptions = {
  region: string;
  bucket: string;
  accessKeyId: string;
  accessKeySecret: string;
  endpoint?: string;
};

export const buildOssClientOptions = (config: OssRuntimeConfig): ServerOssClientOptions => {
  const options: ServerOssClientOptions = {
    region: config.region,
    bucket: config.bucket,
    accessKeyId: config.accessKeyId,
    accessKeySecret: config.accessKeySecret,
  };
  if (config.internalEndpoint) options.endpoint = config.internalEndpoint;
  return options;
};

export const createOssClient = () => {
  const config = getOssConfig();
  return new OSS(buildOssClientOptions(config));
};

export const createStsClient = () => {
  const config = getOssConfig();
  return new OSS.STS({
    accessKeyId: config.accessKeyId,
    accessKeySecret: config.accessKeySecret,
  });
};

export const objectUrl = (objectKey: string) => {
  const config = getOssConfig();
  return `${config.playBaseUrl}/${objectKey.replace(/^\/+/, '')}`;
};

export const getContentType = (objectKey: string): string => {
  const lower = objectKey.toLowerCase();
  const withoutEncoding = lower.replace(/\.(gz|br)$/, '');
  if (withoutEncoding.endsWith('.html')) return 'text/html; charset=utf-8';
  if (withoutEncoding.endsWith('.js')) return 'application/javascript';
  if (withoutEncoding.endsWith('.wasm')) return 'application/wasm';
  if (withoutEncoding.endsWith('.data') || withoutEncoding.endsWith('.unityweb')) return 'application/octet-stream';
  if (withoutEncoding.endsWith('.json')) return 'application/json';
  if (withoutEncoding.endsWith('.css')) return 'text/css';
  if (withoutEncoding.endsWith('.png')) return 'image/png';
  if (withoutEncoding.endsWith('.jpg') || withoutEncoding.endsWith('.jpeg')) return 'image/jpeg';
  if (withoutEncoding.endsWith('.gif')) return 'image/gif';
  if (withoutEncoding.endsWith('.svg')) return 'image/svg+xml';
  if (withoutEncoding.endsWith('.ico')) return 'image/x-icon';
  return 'application/octet-stream';
};

export const getContentEncoding = (objectKey: string): string | undefined => {
  const lower = objectKey.toLowerCase();
  if (lower.endsWith('.gz')) return 'gzip';
  if (lower.endsWith('.br')) return 'br';
  return undefined;
};


