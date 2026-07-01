import { manifestPath, runId } from './environment';

const { recordManifestEntry } = require('../../cleanup/run-manifest.cjs');

export type ManifestEntries = Partial<{
  userIds: Array<number | string>;
  gameIds: Array<number | string>;
  uploadSessionIds: string[];
  processingJobIds: Array<number | string>;
  ratingIds: Array<number | string>;
  ossObjectKeys: string[];
}>;

export const recordResources = (entries: ManifestEntries) =>
  recordManifestEntry(manifestPath, runId, entries);
