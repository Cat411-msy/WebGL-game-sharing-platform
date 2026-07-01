import path from 'path';

export interface ZipEntryInfo {
  path: string;
  isDirectory: boolean;
  uncompressedSize: number;
}

export interface ZipValidationResult {
  ok: boolean;
  rootPrefix: string;
  error?: string;
  totalSize: number;
  fileCount: number;
}

export const normalizeZipPath = (entryPath: string): string => entryPath.replace(/\\/g, '/').replace(/^\/+/, '');

export const isSafeZipPath = (entryPath: string): boolean => {
  const normalized = normalizeZipPath(entryPath);
  if (!normalized || normalized.startsWith('/') || normalized.includes('\0')) return false;
  if (/^[a-zA-Z]:/.test(normalized)) return false;

  const pathForSegments = normalized.replace(/\/+$/, '');
  if (!pathForSegments) return false;

  const segments = pathForSegments.split('/');
  return segments.every((segment) => segment !== '..' && segment !== '');
};

const trimTrailingSlash = (value: string): string => value.replace(/\/+$/, '');

export const detectWebGLRoot = (entries: ZipEntryInfo[]): string | null => {
  const files = new Set(entries.filter((entry) => !entry.isDirectory).map((entry) => normalizeZipPath(entry.path)));
  const dirs = new Set(
    entries
      .map((entry) => normalizeZipPath(entry.path))
      .flatMap((entryPath) => {
        const parts = trimTrailingSlash(entryPath).split('/');
        const result: string[] = [];
        for (let index = 1; index <= parts.length; index += 1) {
          result.push(parts.slice(0, index).join('/'));
        }
        return result;
      })
  );

  const hasRequiredShape = (prefix: string) => {
    const root = prefix ? `${prefix}/` : '';
    return files.has(`${root}index.html`) && dirs.has(`${root}Build`) && dirs.has(`${root}TemplateData`);
  };

  if (hasRequiredShape('')) return '';

  const topLevelDirs = new Set(
    entries
      .map((entry) => normalizeZipPath(entry.path).split('/')[0])
      .filter(Boolean)
  );

  for (const dir of topLevelDirs) {
    if (hasRequiredShape(dir)) return dir;
  }

  // Generic HTML/WebGL exports do not have Unity's Build/TemplateData layout.
  // Keep root selection deterministic: accept a root index, or exactly one
  // wrapper directory containing every file in the archive.
  if (files.has('index.html')) return '';

  const wrappedHtmlRoots = [...topLevelDirs].filter((dir) => files.has(`${dir}/index.html`));
  if (wrappedHtmlRoots.length === 1) {
    const [root] = wrappedHtmlRoots;
    const prefix = `${root}/`;
    if ([...files].every((file) => file.startsWith(prefix))) return root;
  }

  return null;
};

export const validateWebGLZipEntries = (
  entries: ZipEntryInfo[],
  maxExtractedSize: number,
  maxFileCount: number
): ZipValidationResult => {
  let totalSize = 0;
  let fileCount = 0;

  for (const entry of entries) {
    if (!isSafeZipPath(entry.path)) {
      return { ok: false, rootPrefix: '', error: 'ZIP 内包含不安全路径', totalSize, fileCount };
    }

    if (!entry.isDirectory) {
      fileCount += 1;
      totalSize += entry.uncompressedSize || 0;
      if (fileCount > maxFileCount) {
        return { ok: false, rootPrefix: '', error: `ZIP 文件数量超过限制（最多 ${maxFileCount} 个）`, totalSize, fileCount };
      }
      if (totalSize > maxExtractedSize) {
        return { ok: false, rootPrefix: '', error: 'ZIP 解压后体积超过限制', totalSize, fileCount };
      }
    }
  }

  const rootPrefix = detectWebGLRoot(entries);
  if (rootPrefix === null) {
    return {
      ok: false,
      rootPrefix: '',
      error: 'WebGL 包结构不正确，必须包含 index.html、Build/、TemplateData/',
      totalSize,
      fileCount,
    };
  }

  return { ok: true, rootPrefix, totalSize, fileCount };
};

export const stripRootPrefix = (entryPath: string, rootPrefix: string): string => {
  const normalized = normalizeZipPath(entryPath);
  if (!rootPrefix) return normalized;
  const prefix = `${rootPrefix.replace(/\/+$/, '')}/`;
  return normalized.startsWith(prefix) ? normalized.slice(prefix.length) : normalized;
};

export const toPosixObjectPath = (...parts: string[]): string => parts.join('/').replace(/\/+/g, '/');

export const safeTempName = (value: string): string => path.basename(value).replace(/[^a-zA-Z0-9._-]/g, '_');
