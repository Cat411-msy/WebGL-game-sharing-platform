import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { generateToken, verifyToken } from '../../src/utils/jwt';

describe('JWT sessions', () => {
  it('includes token version and expires after eight hours', () => {
    const token = generateToken({
      userId: 9,
      tokenVersion: 2,
    });
    const decoded = jwt.decode(token) as jwt.JwtPayload;

    expect(decoded.userId).toBe(9);
    expect(decoded.tokenVersion).toBe(2);
    expect((decoded.exp ?? 0) - (decoded.iat ?? 0)).toBe(8 * 60 * 60);
    expect(verifyToken(token)).toMatchObject({
      userId: 9,
      tokenVersion: 2,
    });
  });
});
