import { describe, expect, test } from 'vitest';
import { getPublicRegistrationRole } from '../../src/controllers/authPolicy';

describe('getPublicRegistrationRole', () => {
  test.each([
    ['an omitted role', undefined],
    ['teacher', 'teacher'],
    ['superadmin', 'superadmin'],
  ])('returns student for %s', (_description, requestedRole) => {
    expect(getPublicRegistrationRole(requestedRole)).toBe('student');
  });
});
