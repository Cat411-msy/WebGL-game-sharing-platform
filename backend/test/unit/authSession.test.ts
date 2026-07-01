import { describe, expect, it } from 'vitest';
import { evaluateAuthSession } from '../../src/services/authSession';

const claims = {
  userId: 7,
  tokenVersion: 3,
};

describe('evaluateAuthSession', () => {
  it('accepts an active user whose token version matches', () => {
    expect(evaluateAuthSession(claims, {
      id: 7,
      student_id: '20260007',
      name: 'Student',
      role: 'student',
      status: 'active',
      token_version: 3,
      must_change_password: 0,
    })).toEqual({
      ok: true,
      user: {
        userId: 7,
        studentId: '20260007',
        name: 'Student',
        role: 'student',
        mustChangePassword: false,
        tokenVersion: 3,
      },
    });
  });

  it.each([
    ['a disabled user', { status: 'disabled', token_version: 3 }, 'USER_DISABLED'],
    ['an old token version', { status: 'active', token_version: 4 }, 'TOKEN_REVOKED'],
    ['a deleted user', null, 'USER_NOT_FOUND'],
  ])('rejects %s', (_description, overrides, reason) => {
    const user = overrides === null ? null : {
      id: 7,
      student_id: '20260007',
      name: 'Teacher',
      role: 'teacher',
      must_change_password: 1,
      ...overrides,
    };
    expect(evaluateAuthSession(claims, user as any)).toEqual({
      ok: false,
      reason,
    });
  });
});
