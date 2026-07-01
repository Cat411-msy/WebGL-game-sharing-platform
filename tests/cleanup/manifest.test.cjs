const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const {
  createEmptyManifest,
  loadManifest,
  recordManifestEntry,
  validateManifest,
} = require('./run-manifest.cjs');

test('creates a versioned run manifest with exact resource arrays', () => {
  const manifest = createEmptyManifest('e2e-20260621-abc123');

  assert.deepEqual(manifest, {
    version: 1,
    runId: 'e2e-20260621-abc123',
    createdAt: manifest.createdAt,
    resources: {
      userIds: [],
      gameIds: [],
      uploadSessionIds: [],
      processingJobIds: [],
      ratingIds: [],
      ossObjectKeys: [],
    },
  });
  assert.match(manifest.createdAt, /^\d{4}-\d{2}-\d{2}T/);
});

test('records only normalized unique identifiers and exact OSS keys', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'manifest-test-'));
  const manifestPath = path.join(directory, 'run.json');

  recordManifestEntry(manifestPath, 'run-1', {
    userIds: [7, '7', 8],
    gameIds: [11],
    uploadSessionIds: ['  session-a  ', 'session-a'],
    processingJobIds: [21],
    ratingIds: [31],
    ossObjectKeys: [
      'game-zips/2026/11/session-a/source.zip',
      'game-zips/2026/11/session-a/source.zip',
    ],
  });

  const manifest = loadManifest(manifestPath);
  assert.deepEqual(manifest.resources.userIds, [7, 8]);
  assert.deepEqual(manifest.resources.uploadSessionIds, ['session-a']);
  assert.deepEqual(manifest.resources.ossObjectKeys, [
    'game-zips/2026/11/session-a/source.zip',
  ]);
});

test('rejects wildcard-like or prefix-only OSS cleanup targets', () => {
  const manifest = createEmptyManifest('run-2');
  manifest.resources.ossObjectKeys.push('game-zips/2026/11/*');

  assert.throws(
    () => validateManifest(manifest),
    /exact OSS object key/
  );
});

test('rejects malformed manifests instead of broadening cleanup scope', () => {
  assert.throws(
    () => validateManifest({ version: 1, runId: 'run-3', resources: {} }),
    /manifest resources/
  );
});
