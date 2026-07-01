import ExcelJS from 'exceljs';

export type RatingDetailRow = {
  studentName: string;
  studentId: string;
  gameTitle: string;
  creativityScore: number | null;
  visualScore: number | null;
  experienceScore: number | null;
  overallScore: number;
  comment: string;
  ratedAt: string | Date;
};

export type GameRankingInput = {
  gameTitle: string;
  teamName: string;
  overallScore: number;
  ratingCount: number;
};

export type GameRankingRow = GameRankingInput & { rank: number };

const compareChinese = (left: string, right: string) => left.localeCompare(right, 'zh-CN');

export const sortRatingDetails = (rows: RatingDetailRow[]) => [...rows].sort((left, right) =>
  compareChinese(left.studentName, right.studentName) ||
  left.studentId.localeCompare(right.studentId) ||
  new Date(left.ratedAt).getTime() - new Date(right.ratedAt).getTime() ||
  compareChinese(left.gameTitle, right.gameTitle)
);

export const sortGameRankings = (rows: GameRankingInput[]): GameRankingRow[] =>
  [...rows]
    .sort((left, right) =>
      right.overallScore - left.overallScore ||
      right.ratingCount - left.ratingCount ||
      compareChinese(left.gameTitle, right.gameTitle)
    )
    .map((row, index) => ({ ...row, rank: index + 1 }));

const styleSheet = (sheet: ExcelJS.Worksheet, widths: number[]) => {
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: widths.length } };
  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } };
  sheet.getRow(1).alignment = { vertical: 'middle', horizontal: 'center' };
  sheet.getRow(1).height = 24;
  widths.forEach((width, index) => { sheet.getColumn(index + 1).width = width; });
};

export const buildRatingWorkbook = async (
  details: RatingDetailRow[],
  rankings: GameRankingInput[]
): Promise<Buffer> => {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = '游戏互评平台';

  const detailSheet = workbook.addWorksheet('学生评分明细');
  detailSheet.addRow(['学生姓名', '学号', '游戏名称', '玩法创意', '画面表现', '操作体验', '综合评分', '评语', '评分时间']);
  for (const row of sortRatingDetails(details)) {
    detailSheet.addRow([
      row.studentName, row.studentId, row.gameTitle,
      row.creativityScore, row.visualScore, row.experienceScore,
      row.overallScore, row.comment, new Date(row.ratedAt),
    ]);
  }
  styleSheet(detailSheet, [14, 16, 24, 12, 12, 12, 12, 42, 22]);
  detailSheet.getColumn(2).numFmt = '@';
  detailSheet.getColumn(7).numFmt = '0.00';
  detailSheet.getColumn(8).alignment = { vertical: 'top', wrapText: true };
  detailSheet.getColumn(9).numFmt = 'yyyy-mm-dd hh:mm:ss';

  const rankingSheet = workbook.addWorksheet('游戏评分排名');
  rankingSheet.addRow(['排名', '游戏名称', '团队名', '综合评分', '评价数']);
  for (const row of sortGameRankings(rankings)) {
    rankingSheet.addRow([row.rank, row.gameTitle, row.teamName, row.overallScore, row.ratingCount]);
  }
  styleSheet(rankingSheet, [10, 28, 24, 14, 12]);
  rankingSheet.getColumn(4).numFmt = '0.00';

  const data = await workbook.xlsx.writeBuffer();
  return Buffer.from(data);
};
