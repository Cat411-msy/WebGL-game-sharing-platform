import fs from 'node:fs';
import { manifestPath } from './support/environment';

const { cleanupRun } = require('../cleanup/cleanup-run.cjs');

export default async function globalTeardown() {
  if (!fs.existsSync(manifestPath)) return;
  if (process.env.E2E_KEEP_DATA === '1') {
    console.warn(`E2E_KEEP_DATA=1; manifest retained at ${manifestPath}`);
    return;
  }
  if (process.env.E2E_CLEANUP_ENABLED !== '1') {
    throw new Error(
      `E2E data exists at ${manifestPath}; set E2E_CLEANUP_ENABLED=1 with isolated DB/OSS credentials or E2E_KEEP_DATA=1`
    );
  }
  await cleanupRun(manifestPath);
}
