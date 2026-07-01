import { type Role } from '../domain/accessPolicy';

export interface SessionClaims {
  userId: number;
  tokenVersion: number;
}

export interface SessionUserRow {
  id: number;
  student_id: string;
  name: string;
  role: Role;
  status: 'active' | 'disabled';
  token_version: number;
  must_change_password: number | boolean;
}

export type AuthSessionDecision =
  | {
      ok: true;
      user: {
        userId: number;
        studentId: string;
        name: string;
        role: Role;
        mustChangePassword: boolean;
        tokenVersion: number;
      };
    }
  | {
      ok: false;
      reason: 'USER_NOT_FOUND' | 'USER_DISABLED' | 'TOKEN_REVOKED';
    };

export const evaluateAuthSession = (
  claims: SessionClaims,
  row: SessionUserRow | null
): AuthSessionDecision => {
  if (!row) {
    return { ok: false, reason: 'USER_NOT_FOUND' };
  }
  if (row.status !== 'active') {
    return { ok: false, reason: 'USER_DISABLED' };
  }
  if (row.token_version !== claims.tokenVersion) {
    return { ok: false, reason: 'TOKEN_REVOKED' };
  }

  return {
    ok: true,
    user: {
      userId: row.id,
      studentId: row.student_id,
      name: row.name,
      role: row.role,
      mustChangePassword: Boolean(row.must_change_password),
      tokenVersion: row.token_version,
    },
  };
};
