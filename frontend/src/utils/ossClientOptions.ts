import { UploadSession } from '../types';

export type RefreshOssCredentials = () => Promise<{
  accessKeyId: string;
  accessKeySecret: string;
  stsToken: string;
}>;

export const buildBrowserOssClientOptions = (
  session: UploadSession,
  refreshSTSToken: RefreshOssCredentials
) => ({
  region: session.region,
  bucket: session.bucket,
  secure: true,
  accessKeyId: session.credentials.accessKeyId,
  accessKeySecret: session.credentials.accessKeySecret,
  stsToken: session.credentials.securityToken,
  refreshSTSToken,
  refreshSTSTokenInterval: 300000,
});
