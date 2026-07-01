import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getMock } = vi.hoisted(() => ({ getMock: vi.fn() }));
vi.mock('../../src/utils/db', () => ({
  default: { get: getMock },
}));

import { authMiddleware, teacherMiddleware } from '../../src/middleware/auth';
import { generateToken } from '../../src/utils/jwt';

const runAuth = async (row: Record<string, unknown> | null, tokenVersion = 2) => {
  getMock.mockImplementation((_sql, _params, callback) => callback(null, row));
  const token = generateToken({ userId: 11, tokenVersion });
  const req: any = { headers: { authorization: `Bearer ${token}` } };
  const response: any = {
    statusCode: 200,
    body: undefined,
    status: vi.fn((statusCode: number) => {
      response.statusCode = statusCode;
      return response;
    }),
    json: vi.fn((body: unknown) => {
      response.body = body;
      return response;
    }),
  };
  const next = vi.fn();

  await authMiddleware(req, response, next);
  return { req, response, next };
};

describe('database-backed authentication middleware', () => {
  beforeEach(() => vi.clearAllMocks());

  it('hydrates current role and password-change state from the database', async () => {
    const result = await runAuth({
      id: 11,
      student_id: 'T001',
      name: 'Teacher',
      role: 'teacher',
      status: 'active',
      token_version: 2,
      must_change_password: 1,
    });

    expect(result.next).toHaveBeenCalledTimes(1);
    expect(result.req.user).toMatchObject({
      userId: 11,
      role: 'teacher',
      mustChangePassword: true,
    });
    teacherMiddleware(result.req, result.response, result.next);
    expect(result.next).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['disabled account', { status: 'disabled', token_version: 2 }],
    ['revoked token', { status: 'active', token_version: 3 }],
  ])('rejects a %s immediately', async (_description, overrides) => {
    const result = await runAuth({
      id: 11,
      student_id: 'S001',
      name: 'Student',
      role: 'student',
      must_change_password: 0,
      ...overrides,
    });

    expect(result.response.statusCode).toBe(401);
    expect(result.next).not.toHaveBeenCalled();
  });

  it('allows a superadmin through teacher-level routes', async () => {
    const result = await runAuth({
      id: 11,
      student_id: 'A001',
      name: 'Admin',
      role: 'superadmin',
      status: 'active',
      token_version: 2,
      must_change_password: 0,
    });

    teacherMiddleware(result.req, result.response, result.next);
    expect(result.next).toHaveBeenCalledTimes(2);
  });
});
