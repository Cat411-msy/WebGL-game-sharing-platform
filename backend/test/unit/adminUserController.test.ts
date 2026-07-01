import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/utils/db', () => ({
  default: {
    pool: {
      query: vi.fn(),
    },
  },
}));

import db from '../../src/utils/db';
import { listTeachers } from '../../src/controllers/adminUserController';

describe('admin teacher listing', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns all teacher accounts with management-safe fields', async () => {
    vi.mocked(db.pool.query).mockResolvedValueOnce([[
      {
        id: 5,
        studentId: 'teacher',
        name: 'Teacher',
        role: 'teacher',
        status: 'active',
        mustChangePassword: 0,
      },
    ], []] as never);
    const res = { json: vi.fn() };

    await listTeachers({} as never, res as never);

    expect(db.pool.query).toHaveBeenCalledWith(expect.stringContaining("WHERE role = 'teacher'"));
    expect(res.json).toHaveBeenCalledWith({
      teachers: [{
        id: 5,
        studentId: 'teacher',
        name: 'Teacher',
        role: 'teacher',
        status: 'active',
        mustChangePassword: false,
      }],
    });
  });
});

