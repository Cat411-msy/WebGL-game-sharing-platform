import { describe, expect, it } from 'vitest';
import { normalizeRosterRows } from '../../src/services/rosterSync';

describe('normalizeRosterRows', () => {
  it('preserves twelve-digit student ids and trims names', () => {
    expect(normalizeRosterRows([[122752023048, ' 茅声烨 ']])).toEqual([
      { studentId: '122752023048', name: '茅声烨' },
    ]);
  });

  it('rejects duplicate student ids', () => {
    expect(() => normalizeRosterRows([['1', '甲'], ['1', '乙']]))
      .toThrow('名单存在重复学号: 1');
  });

  it('reports the spreadsheet row when data is incomplete', () => {
    expect(() => normalizeRosterRows([['1', '']]))
      .toThrow('名单第 2 行缺少学号或姓名');
  });
});
