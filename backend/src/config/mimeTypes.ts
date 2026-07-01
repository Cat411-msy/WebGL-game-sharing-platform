import path from 'path';
import type { Response } from 'express';

export const legacyWebGLMimeTypes: Record<string, string> = {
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

export const setLegacyWebGLHeaders = (res: Response, filePath: string) => {
  const ext = path.extname(filePath);
  const contentType = legacyWebGLMimeTypes[ext];

  if (contentType) {
    res.setHeader('Content-Type', contentType);
  }

  res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
};
