import { describe, expect, it } from 'vitest';
import { validateWebGLZipEntries, type ZipEntryInfo } from '../../src/utils/webglZip';

const file = (path: string, uncompressedSize = 1): ZipEntryInfo => ({
  path,
  isDirectory: false,
  uncompressedSize,
});

const dir = (path: string): ZipEntryInfo => ({
  path,
  isDirectory: true,
  uncompressedSize: 0,
});

const validate = (entries: ZipEntryInfo[]) => validateWebGLZipEntries(entries, 1024 * 1024, 100);

describe('validateWebGLZipEntries', () => {
  it('accepts normal Unity directory entries with trailing slashes', () => {
    const result = validate([
      dir('Build/'),
      dir('TemplateData/'),
      file('index.html'),
      file('Build/game.wasm'),
      file('TemplateData/style.css'),
    ]);

    expect(result).toMatchObject({ ok: true, rootPrefix: '' });
  });

  it('accepts a generic HTML WebGL package with index.html at the ZIP root', () => {
    const result = validate([
      file('index.html'),
      file('game.js'),
      file('three.min.js'),
    ]);

    expect(result).toMatchObject({ ok: true, rootPrefix: '' });
  });

  it('accepts a generic HTML WebGL package inside one wrapper directory', () => {
    const result = validate([
      file('html-game/index.html'),
      file('html-game/assets/game.js'),
    ]);

    expect(result).toMatchObject({ ok: true, rootPrefix: 'html-game' });
  });

  it('rejects an archive containing multiple wrapped HTML games', () => {
    const result = validate([
      file('game-a/index.html'),
      file('game-a/game.js'),
      file('game-b/index.html'),
      file('game-b/game.js'),
    ]);

    expect(result.ok).toBe(false);
  });
});
