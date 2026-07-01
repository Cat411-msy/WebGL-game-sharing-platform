export type WebGLZipPreflightResult = { ok: true } | { ok: false; error: string };

const textDecoder = new TextDecoder('utf-8');
const CENTRAL_DIRECTORY_SIGNATURE = 0x02014b50;
const MIN_EOCD_SIZE = 22;
const MAX_ZIP_COMMENT_SIZE = 0xffff;

const unsafePathError = 'ZIP 内包含不安全路径，请重新压缩 Unity WebGL 导出目录';
const missingUnityStructureError =
  'ZIP 内未找到 index.html，请压缩 WebGL 导出目录本身，确保根目录或唯一子目录下包含 index.html';
const unreadableZipError = 'ZIP 文件无法读取，请确认是完整的 .zip 文件';

const findEndOfCentralDirectory = (data: Uint8Array) => {
  const minOffset = Math.max(0, data.length - MIN_EOCD_SIZE - MAX_ZIP_COMMENT_SIZE);
  for (let offset = data.length - MIN_EOCD_SIZE; offset >= minOffset; offset -= 1) {
    if (
      data[offset] === 0x50 &&
      data[offset + 1] === 0x4b &&
      data[offset + 2] === 0x05 &&
      data[offset + 3] === 0x06
    ) {
      return offset;
    }
  }
  return -1;
};

const normalizeZipPath = (path: string) => {
  const normalized = path.replace(/\\/g, '/').replace(/^\/+/, '');
  const trimmed = normalized.endsWith('/') ? normalized.slice(0, -1) : normalized;
  if (
    !trimmed ||
    trimmed.includes('\0') ||
    /^[A-Za-z]:/.test(trimmed) ||
    trimmed.startsWith('../') ||
    trimmed.includes('/../') ||
    trimmed.endsWith('/..')
  ) {
    return null;
  }

  const segments = trimmed.split('/');
  if (segments.some((segment) => !segment || segment === '.' || segment === '..')) {
    return null;
  }
  return trimmed;
};

const collectZipEntryNames = (bytes: Uint8Array) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocdOffset = findEndOfCentralDirectory(bytes);
  if (eocdOffset < 0) {
    return null;
  }

  const entryCount = view.getUint16(eocdOffset + 10, true);
  const centralDirectorySize = view.getUint32(eocdOffset + 12, true);
  const centralDirectoryOffset = view.getUint32(eocdOffset + 16, true);
  if (centralDirectoryOffset + centralDirectorySize > bytes.length) {
    return null;
  }

  const names: string[] = [];
  let offset = centralDirectoryOffset;
  for (let index = 0; index < entryCount; index += 1) {
    if (offset + 46 > bytes.length || view.getUint32(offset, true) !== CENTRAL_DIRECTORY_SIGNATURE) {
      return null;
    }

    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const nameStart = offset + 46;
    const nameEnd = nameStart + nameLength;
    if (nameEnd > bytes.length) {
      return null;
    }

    names.push(textDecoder.decode(bytes.slice(nameStart, nameEnd)));
    offset = nameEnd + extraLength + commentLength;
  }
  return names;
};

/**
 * Mirrors backend detectWebGLRoot logic:
 * 1. Accept root with index.html + Build/ + TemplateData/ (standard Unity layout)
 * 2. Accept root-level index.html (generic WebGL / non-Unity exports)
 * 3. Accept exactly one wrapper directory containing index.html and all files
 */
const hasValidWebGLStructure = (paths: string[]) => {
  const files = new Set(paths.filter((p) => !p.endsWith('/')));
  const dirs = new Set<string>();
  for (const path of paths) {
    const segments = path.split('/');
    for (let i = 1; i <= segments.length; i++) {
      dirs.add(segments.slice(0, i).join('/'));
    }
  }

  const hasRequiredShape = (prefix: string) => {
    const root = prefix ? `${prefix}/` : '';
    return (
      files.has(`${root}index.html`) &&
      dirs.has(`${root}Build`) &&
      dirs.has(`${root}TemplateData`)
    );
  };

  // 1. Standard Unity layout at root or in a top-level directory
  if (hasRequiredShape('')) return true;

  const topLevelDirs = new Set<string>();
  for (const path of paths) {
    const firstSegment = path.split('/')[0];
    if (firstSegment) topLevelDirs.add(firstSegment);
  }
  for (const dir of topLevelDirs) {
    if (hasRequiredShape(dir)) return true;
  }

  // 2. Generic WebGL: root-level index.html
  if (files.has('index.html')) return true;

  // 3. Single wrapper directory with index.html containing all files
  const wrappedHtmlRoots = [...topLevelDirs].filter((dir) => files.has(`${dir}/index.html`));
  if (wrappedHtmlRoots.length === 1) {
    const root = wrappedHtmlRoots[0];
    const prefix = `${root}/`;
    if ([...files].every((file) => file.startsWith(prefix))) return true;
  }

  return false;
};

export const validateWebGLZipBytes = (bytes: Uint8Array): WebGLZipPreflightResult => {
  const entryNames = collectZipEntryNames(bytes);
  if (!entryNames) {
    return { ok: false, error: unreadableZipError };
  }

  const paths: string[] = [];
  for (const entryName of entryNames) {
    const safePath = normalizeZipPath(entryName);
    if (!safePath) {
      return { ok: false, error: unsafePathError };
    }
    paths.push(safePath);
  }

  if (!hasValidWebGLStructure(paths)) {
    return { ok: false, error: missingUnityStructureError };
  }
  return { ok: true };
};

export const validateWebGLZipFile = async (file: Blob): Promise<WebGLZipPreflightResult> => {
  const buffer = await file.arrayBuffer();
  return validateWebGLZipBytes(new Uint8Array(buffer));
};
