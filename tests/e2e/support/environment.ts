import fs from 'node:fs';
import path from 'node:path';
import { test } from '@playwright/test';

export const runId =
  process.env.E2E_RUN_ID ||
  `e2e-${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}-${process.pid}`;

export const manifestPath = path.resolve(
  process.env.E2E_MANIFEST_PATH || `output/test-runs/${runId}.json`
);

export const enabled = (name: string) => process.env[name] === '1';

export const requireEnv = (names: string[], reason: string) => {
  const missing = names.filter((name) => !process.env[name]);
  test.skip(missing.length > 0, `${reason}; missing: ${missing.join(', ')}`);
};

export const requireFlag = (name: string, reason: string) => {
  test.skip(!enabled(name), `${reason}; set ${name}=1`);
};

export const requireFile = (filePath: string | undefined, reason: string) => {
  test.skip(!filePath || !fs.existsSync(path.resolve(filePath)), reason);
};

export const requireCleanupEnvironment = () => {
  test.skip(
    process.env.E2E_CLEANUP_ENABLED !== '1',
    'mutating E2E requires E2E_CLEANUP_ENABLED=1'
  );
  requireEnv(
    ['MYSQL_HOST', 'MYSQL_PORT', 'MYSQL_DATABASE', 'MYSQL_USER', 'MYSQL_PASSWORD'],
    'mutating E2E requires explicit isolated test database credentials'
  );
};
