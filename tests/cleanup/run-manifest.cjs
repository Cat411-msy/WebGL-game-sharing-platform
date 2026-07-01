const fs = require('node:fs');
const path = require('node:path');

const resourceNames = [
  'userIds',
  'gameIds',
  'uploadSessionIds',
  'processingJobIds',
  'ratingIds',
  'ossObjectKeys',
];

const createEmptyManifest = (runId) => {
  if (!runId || !String(runId).trim()) {
    throw new Error('runId is required');
  }
  return {
    version: 1,
    runId: String(runId).trim(),
    createdAt: new Date().toISOString(),
    resources: Object.fromEntries(resourceNames.map((name) => [name, []])),
  };
};

const isExactOssKey = (value) =>
  typeof value === 'string' &&
  value.length > 0 &&
  !value.endsWith('/') &&
  !/[*?[\]]/.test(value);

const validateManifest = (manifest) => {
  if (!manifest || manifest.version !== 1 || !manifest.runId) {
    throw new Error('invalid run manifest');
  }
  if (!manifest.resources || resourceNames.some((name) => !Array.isArray(manifest.resources[name]))) {
    throw new Error('invalid manifest resources');
  }
  if (!manifest.resources.ossObjectKeys.every(isExactOssKey)) {
    throw new Error('cleanup requires an exact OSS object key for every object');
  }
  return manifest;
};

const loadManifest = (manifestPath) =>
  validateManifest(JSON.parse(fs.readFileSync(manifestPath, 'utf8')));

const normalizeValues = (name, values) => {
  if (name.endsWith('Ids') && name !== 'uploadSessionIds') {
    return values
      .map(Number)
      .filter((value) => Number.isSafeInteger(value) && value > 0);
  }
  return values
    .map((value) => String(value).trim())
    .filter(Boolean);
};

const recordManifestEntry = (manifestPath, runId, entries) => {
  const manifest = fs.existsSync(manifestPath)
    ? loadManifest(manifestPath)
    : createEmptyManifest(runId);
  if (manifest.runId !== runId) {
    throw new Error(`manifest runId mismatch: ${manifest.runId} != ${runId}`);
  }

  for (const name of resourceNames) {
    const incoming = normalizeValues(name, entries[name] || []);
    manifest.resources[name] = [...new Set([...manifest.resources[name], ...incoming])];
  }
  validateManifest(manifest);
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  const temporaryPath = `${manifestPath}.tmp`;
  fs.writeFileSync(temporaryPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  fs.renameSync(temporaryPath, manifestPath);
  return manifest;
};

module.exports = {
  createEmptyManifest,
  loadManifest,
  recordManifestEntry,
  validateManifest,
};
