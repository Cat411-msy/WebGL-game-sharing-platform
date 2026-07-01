import fs from 'fs';
import path from 'path';
import AdmZip from 'adm-zip';

const MAX_FILE_SIZE = 200 * 1024 * 1024;

const MIME_TYPES: Record<string, string> = {
  '.wasm': 'application/wasm',
  '.data': 'application/octet-stream',
  '.unityweb': 'application/octet-stream',
  '.json': 'application/json',
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
};

export interface ExtractResult {
  success: boolean;
  error?: string;
  webglPath?: string;
}

export const sanitizeFileName = (fileName: string): string => {
  const dangerousPatterns = [
    /\.\./g,
    /[\\/]/g,
    /:\//g,
    /^[a-zA-Z]:/g,
  ];
  
  let sanitized = fileName;
  for (const pattern of dangerousPatterns) {
    sanitized = sanitized.replace(pattern, '');
  }
  
  return sanitized;
};

export const validateZipEntry = (entryPath: string): boolean => {
  const sanitized = sanitizeFileName(entryPath);
  
  if (!sanitized || sanitized.startsWith('/') || sanitized.startsWith('\\')) {
    return false;
  }
  
  const dangerousPaths = [
    '/etc/',
    '/var/',
    '/usr/',
    '/home/',
    'C:\\',
    'D:\\',
    '..\\',
    '../',
  ];
  
  const lowerPath = sanitized.toLowerCase();
  for (const dangerous of dangerousPaths) {
    if (lowerPath.includes(dangerous)) {
      return false;
    }
  }
  
  return true;
};

export const extractWebGLZip = async (
  zipFilePath: string,
  gameId: number,
  basePath: string
): Promise<ExtractResult> => {
  try {
    const stats = fs.statSync(zipFilePath);
    if (stats.size > MAX_FILE_SIZE) {
      return {
        success: false,
        error: `文件大小超过限制（最大 ${MAX_FILE_SIZE / 1024 / 1024}MB）`,
      };
    }

    const gameDir = path.join(basePath, gameId.toString());

    if (fs.existsSync(gameDir)) {
      fs.rmSync(gameDir, { recursive: true, force: true });
    }

    fs.mkdirSync(gameDir, { recursive: true });

    const zip = new AdmZip(zipFilePath);
    const entries = zip.getEntries();

    for (const entry of entries) {
      if (!entry.isDirectory) {
        if (!validateZipEntry(entry.entryName)) {
          fs.rmSync(gameDir, { recursive: true, force: true });
          return {
            success: false,
            error: '检测到恶意文件路径',
          };
        }
      }
    }

    zip.extractAllTo(gameDir, true);

    const indexPath = path.join(gameDir, 'index.html');
    if (!fs.existsSync(indexPath)) {
      fs.rmSync(gameDir, { recursive: true, force: true });
      return {
        success: false,
        error: '解压后的文件不包含 index.html，请确保上传的是有效的 Unity WebGL 构建包',
      };
    }

    const buildDir = path.join(gameDir, 'Build');
    const templateDataDir = path.join(gameDir, 'TemplateData');
    
    if (!fs.existsSync(buildDir)) {
      console.warn(`警告：Build 目录不存在 - 游戏可能无法正常运行`);
    }
    if (!fs.existsSync(templateDataDir)) {
      console.warn(`警告：TemplateData 目录不存在 - 游戏可能无法正常运行`);
    }

    fs.unlinkSync(zipFilePath);

    const webglPath = `/games/${gameId}`;
    
    return {
      success: true,
      webglPath,
    };
  } catch (err) {
    console.error('解压文件失败:', err);
    return {
      success: false,
      error: err instanceof Error ? err.message : '解压文件失败',
    };
  }
};

export const getMimeType = (filePath: string): string => {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_TYPES[ext] || 'application/octet-stream';
};

export const isUnityWebGLFile = (filePath: string): boolean => {
  const ext = path.extname(filePath).toLowerCase();
  return ['.wasm', '.data', '.unityweb', '.json', '.html', '.js', '.css', '.png', '.jpg', '.jpeg', '.gif', '.svg'].includes(ext);
};

export const validateGameDirectory = (gameDir: string): { valid: boolean; missingFiles: string[] } => {
  const requiredFiles = ['index.html'];
  const missingFiles: string[] = [];

  for (const file of requiredFiles) {
    if (!fs.existsSync(path.join(gameDir, file))) {
      missingFiles.push(file);
    }
  }

  return {
    valid: missingFiles.length === 0,
    missingFiles,
  };
};