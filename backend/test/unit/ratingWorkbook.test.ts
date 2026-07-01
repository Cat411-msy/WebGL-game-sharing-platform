import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import {
  buildRatingWorkbook,
  sortRatingDetails,
  sortGameRankings,
} from '../../src/services/ratingWorkbook';

const details = [
  { studentName: '张三', studentId: '2', gameTitle: '游戏丙', creativityScore: 3, visualScore: 3, experienceScore: 3, overallScore: 3, comment: 'C', ratedAt: '2026-06-01T09:00:00Z' },
  { studentName: '茅声烨', studentId: '1', gameTitle: '游戏乙', creativityScore: 5, visualScore: 4, experienceScore: 4, overallScore: 4.33, comment: 'B', ratedAt: '2026-06-02T09:00:00Z' },
  { studentName: '茅声烨', studentId: '1', gameTitle: '游戏甲', creativityScore: 4, visualScore: 4, experienceScore: 4, overallScore: 4, comment: 'A', ratedAt: '2026-06-01T09:00:00Z' },
];

describe('rating workbook', () => {
  it('groups students and orders each student games by rating time ascending', () => {
    expect(sortRatingDetails(details).map((row) => `${row.studentName}:${row.gameTitle}`)).toEqual([
      '茅声烨:游戏甲', '茅声烨:游戏乙', '张三:游戏丙',
    ]);
  });

  it('ranks by score, then rating count, then game title', () => {
    const ranked = sortGameRankings([
      { gameTitle: '低分', teamName: 'C', overallScore: 4, ratingCount: 9 },
      { gameTitle: '高分少评', teamName: 'B', overallScore: 5, ratingCount: 2 },
      { gameTitle: '高分且多评', teamName: 'A', overallScore: 5, ratingCount: 8 },
    ]);
    expect(ranked.map((row) => [row.rank, row.gameTitle])).toEqual([
      [1, '高分且多评'], [2, '高分少评'], [3, '低分'],
    ]);
  });

  it('creates the two required worksheets', async () => {
    const buffer = await buildRatingWorkbook(details, [
      { gameTitle: '游戏甲', teamName: '第一队', overallScore: 4, ratingCount: 1 },
    ]);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(['学生评分明细', '游戏评分排名']);
    expect(workbook.getWorksheet('学生评分明细')?.getRow(2).getCell(1).value).toBe('茅声烨');
    expect(workbook.getWorksheet('游戏评分排名')?.getRow(2).getCell(1).value).toBe(1);
  });
});
