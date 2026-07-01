import { describe, expect, it } from 'vitest';
import { validateWebGLZipBytes } from '../utils/webglZipPreflight';

const textEncoder = new TextEncoder();

const crc32 = (value: Uint8Array) => {
  let crc = 0xffffffff;
  for (const byte of value) {
    crc ^= byte;
    for (let index = 0; index < 8; index += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
};

const writeUInt16 = (target: number[], value: number) => {
  target.push(value & 0xff, (value >>> 8) & 0xff);
};

const writeUInt32 = (target: number[], value: number) => {
  target.push(value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff);
};

const createZip = (entries: Array<{ name: string; content?: string }>) => {
  const local: number[] = [];
  const central: number[] = [];
  const offsets: number[] = [];

  for (const entry of entries) {
    const name = textEncoder.encode(entry.name);
    const content = textEncoder.encode(entry.content || '');
    const checksum = crc32(content);
    offsets.push(local.length);

    writeUInt32(local, 0x04034b50);
    writeUInt16(local, 20);
    writeUInt16(local, 0);
    writeUInt16(local, 0);
    writeUInt16(local, 0);
    writeUInt16(local, 0);
    writeUInt32(local, checksum);
    writeUInt32(local, content.length);
    writeUInt32(local, content.length);
    writeUInt16(local, name.length);
    writeUInt16(local, 0);
    local.push(...name, ...content);
  }

  entries.forEach((entry, index) => {
    const name = textEncoder.encode(entry.name);
    const content = textEncoder.encode(entry.content || '');
    const checksum = crc32(content);
    writeUInt32(central, 0x02014b50);
    writeUInt16(central, 20);
    writeUInt16(central, 20);
    writeUInt16(central, 0);
    writeUInt16(central, 0);
    writeUInt16(central, 0);
    writeUInt16(central, 0);
    writeUInt32(central, checksum);
    writeUInt32(central, content.length);
    writeUInt32(central, content.length);
    writeUInt16(central, name.length);
    writeUInt16(central, 0);
    writeUInt16(central, 0);
    writeUInt16(central, 0);
    writeUInt16(central, 0);
    writeUInt32(central, 0);
    writeUInt32(central, offsets[index]);
    central.push(...name);
  });

  const output = [...local, ...central];
  const centralOffset = local.length;
  const centralSize = central.length;
  writeUInt32(output, 0x06054b50);
  writeUInt16(output, 0);
  writeUInt16(output, 0);
  writeUInt16(output, entries.length);
  writeUInt16(output, entries.length);
  writeUInt32(output, centralSize);
  writeUInt32(output, centralOffset);
  writeUInt16(output, 0);
  return new Uint8Array(output);
};

describe('validateWebGLZipBytes', () => {
  it('accepts Unity WebGL zips with explicit directory entries', () => {
    const zip = createZip([
      { name: 'index.html', content: '<html></html>' },
      { name: 'Build/' },
      { name: 'Build/game.loader.js', content: 'loader' },
      { name: 'TemplateData/' },
      { name: 'TemplateData/style.css', content: 'body{}' },
    ]);

    expect(validateWebGLZipBytes(zip)).toEqual({ ok: true });
  });

  it('accepts a single wrapper folder around the Unity export', () => {
    const zip = createZip([
      { name: 'StudentGame/index.html', content: '<html></html>' },
      { name: 'StudentGame/Build/game.loader.js', content: 'loader' },
      { name: 'StudentGame/TemplateData/style.css', content: 'body{}' },
    ]);

    expect(validateWebGLZipBytes(zip)).toEqual({ ok: true });
  });

  it('rejects paths that would escape during extraction', () => {
    const zip = createZip([
      { name: 'index.html', content: '<html></html>' },
      { name: '../Build/game.loader.js', content: 'loader' },
      { name: 'TemplateData/style.css', content: 'body{}' },
    ]);

    expect(validateWebGLZipBytes(zip)).toEqual({
      ok: false,
      error: 'ZIP 内包含不安全路径，请重新压缩 Unity WebGL 导出目录',
    });
  });

  it('rejects archives without Unity WebGL entry files', () => {
    const zip = createZip([{ name: 'readme.txt', content: 'not a game' }]);

    expect(validateWebGLZipBytes(zip)).toEqual({
      ok: false,
      error: 'ZIP 内未找到 Unity WebGL 的 index.html、Build 和 TemplateData，请压缩 WebGL 导出目录本身',
    });
  });
});
