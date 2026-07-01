import { beforeEach, describe, expect, it, vi } from 'vitest';

const { allMock } = vi.hoisted(() => ({ allMock: vi.fn() }));

vi.mock('../../src/utils/db', () => ({
  default: {
    all: allMock,
  },
}));

import ExcelJS from 'exceljs';
import { exportRatings, getGameRatings } from '../../src/controllers/ratingController';

const createResponse = () => {
  const headers = new Map<string, string>();
  const response: any = {
    body: undefined,
    setHeader: vi.fn((name: string, value: string) => headers.set(name, value)),
    send: vi.fn((body: unknown) => {
      response.body = body;
      return response;
    }),
    json: vi.fn((body: unknown) => {
      response.body = body;
      return response;
    }),
    status: vi.fn(() => response),
  };
  return { response, headers };
};

describe('rating privacy boundaries', () => {
  beforeEach(() => vi.resetAllMocks());

  it('exports a two-sheet workbook without interpreting comments as formulas', async () => {
    allMock
      .mockImplementationOnce((_query, _params, callback) => callback(null, [{
        game_title: 'Game', creativity_score: 5, visual_score: 5, experience_score: 5,
        score: 5, comment: '=HYPERLINK("https://evil.example")',
        created_at: '2026-06-21T10:00:00.000Z', user_name: '+SUM(1,1)', user_student_id: '@student',
      }]))
      .mockImplementationOnce((_query, _params, callback) => callback(null, [{
        game_title: 'Game', team_name: 'Team', average_score: 5, rating_count: 1,
      }]));
    const { response } = createResponse();

    await exportRatings({ query: {} } as any, response);
    await vi.waitFor(() => expect(response.send).toHaveBeenCalled());

    expect(response.setHeader).toHaveBeenCalledWith(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(response.body);
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(['学生评分明细', '游戏评分排名']);
    expect(workbook.getWorksheet('学生评分明细')?.getRow(2).getCell(8).value)
      .toBe('=HYPERLINK("https://evil.example")');
  });

  it('anonymizes public rating authors and does not expose student numbers or internal ids', () => {
    allMock.mockImplementation((_query, _params, callback) => callback(null, [{
      id: 55,
      user_id: 12,
      score: 4,
      creativity_score: 4,
      visual_score: 3,
      experience_score: 5,
      comment: 'nice',
      created_at: '2026-06-21T10:00:00.000Z',
      user_name: 'Display Name',
      user_student_id: '20260001',
    }]));
    const { response } = createResponse();

    getGameRatings({ params: { gameId: '9' } } as any, response);

    expect(response.body).toEqual([{
      score: 4,
      creativity_score: 4,
      visual_score: 3,
      experience_score: 5,
      comment: 'nice',
      created_at: '2026-06-21T10:00:00.000Z',
      user_name: '匿名用户',
    }]);
    expect(JSON.stringify(response.body)).not.toContain('20260001');
    expect(JSON.stringify(response.body)).not.toContain('Display Name');
  });
});
