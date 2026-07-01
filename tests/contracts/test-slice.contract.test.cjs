const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..', '..');
const read = (relativePath) =>
  fs.readFileSync(path.join(root, relativePath), 'utf8');

test('Playwright suite exposes explicit environment gates and required journeys', () => {
  const config = read('playwright.config.ts');
  const journey = read('tests/e2e/classroom.journey.spec.ts');
  const failures = read('tests/e2e/resilience.spec.ts');

  assert.match(config, /E2E_BASE_URL/);
  assert.match(config, /globalTeardown/);
  for (const marker of [
    '@registration',
    '@oss-direct',
    '@publish',
    '@iframe',
    '@rating',
    '@superadmin',
  ]) {
    assert.match(journey, new RegExp(marker));
  }
  for (const marker of [
    '@sts-refresh',
    '@offline',
    '@invalid-zip',
    '@cdn-failure',
    '@session-redirect',
  ]) {
    assert.match(failures, new RegExp(marker));
  }
  assert.match(journey + failures, /test\.skip\([^)]*,\s*[^)]/);
});

test('k6 classroom scenario encodes the specified capacity and thresholds', () => {
  const source = read('tests/load/k6/classroom-100.js');

  assert.match(source, /target:\s*100/);
  assert.match(source, /duration:\s*['"]10m['"]/);
  assert.match(source, /RATING_COUNT/);
  assert.match(source, /UPLOAD_SESSION_COUNT/);
  assert.match(source, /rate<0\.01/);
  assert.match(source, /p\(95\)<500/);
  assert.match(source, /p\(99\)<1000/);
  assert.match(source, /rate>0\.99/);
});

test('operator documentation covers lifecycle, deployment, and failure handling', () => {
  const deployment = read('docs/DEPLOYMENT_CHECKLIST.md');
  const failure = read('docs/FAILURE_RUNBOOK.md');
  const oss = read('docs/OSS_CDN_LIFECYCLE_CHECKLIST.md');

  assert.match(deployment, /Playwright/i);
  assert.match(deployment, /k6/i);
  assert.match(failure, /STS/i);
  assert.match(failure, /CDN/i);
  assert.match(failure, /ZIP/i);
  assert.match(oss, /Lifecycle/i);
  assert.match(oss, /game-zips\//);
  assert.match(oss, /webgl-games\//);
});

test('production route verification uses the v2 upload session and a caller-supplied ZIP', () => {
  const source = read('scripts/route1_e2e.cjs');

  assert.match(source, /E2E_WEBGL_ZIP/);
  assert.match(source, /clientRequestId/);
  assert.match(source, /uploadSessionId:\s*session\.body\.uploadSessionId/);
});
