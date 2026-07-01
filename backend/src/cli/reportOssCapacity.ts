import { assertOssConfigured } from '../utils/ossClient';
import { collectOssUsage, estimateRemainingGames, ONE_GAME_BYTES } from '../services/ossCapacity';

const formatGiB = (bytes: number) => (bytes / ONE_GAME_BYTES).toFixed(2);

const run = async () => {
  assertOssConfigured();
  const usage = await collectOssUsage();
  const quota = process.env.OSS_STORAGE_QUOTA_BYTES
    ? Number(process.env.OSS_STORAGE_QUOTA_BYTES)
    : null;
  const remainingGames = estimateRemainingGames({ quotaBytes: quota, usedBytes: usage.usedBytes });
  console.log(`OSS objects: ${usage.objectCount}`);
  console.log(`OSS used: ${usage.usedBytes} bytes (${formatGiB(usage.usedBytes)} GiB)`);
  console.log('Estimate basis: 1 GiB per game');
  if (remainingGames == null) {
    console.log('Remaining games: unavailable because no fixed storage quota was provided');
  } else {
    console.log(`Remaining games (conservative): ${remainingGames}`);
  }
};

run().catch((error) => {
  console.error(error instanceof Error ? error.message : 'OSS capacity report failed');
  process.exitCode = 1;
});
