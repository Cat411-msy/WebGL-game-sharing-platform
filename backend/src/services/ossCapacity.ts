import { createOssClient } from '../utils/ossClient';

export const ONE_GAME_BYTES = 1024 ** 3;

export const estimateRemainingGames = (input: { quotaBytes: number | null; usedBytes: number }) => {
  if (input.quotaBytes == null) return null;
  return Math.max(0, Math.floor((input.quotaBytes - input.usedBytes) / ONE_GAME_BYTES));
};

export const collectOssUsage = async () => {
  const client = createOssClient();
  let marker: string | undefined;
  let objectCount = 0;
  let usedBytes = 0;
  do {
    const result: any = await client.list({ marker, 'max-keys': 1000 }, {});
    for (const object of result.objects || []) {
      objectCount += 1;
      usedBytes += Number(object.size || 0);
    }
    marker = result.isTruncated ? result.nextMarker : undefined;
  } while (marker);
  return { objectCount, usedBytes };
};
