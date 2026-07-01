import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

describe('game status migrations', () => {
  it('never narrows the enum so deleting rows remain restart-safe', () => {
    const source = fs.readFileSync(path.resolve(__dirname, '../../src/utils/initDb.ts'), 'utf8');
    const statusMigrations = source.match(/ALTER TABLE games MODIFY status ENUM\([^)]*\)/g) || [];

    expect(statusMigrations.length).toBeGreaterThan(0);
    expect(statusMigrations.every((statement) => statement.includes("'deleting'"))).toBe(true);
  });
});
