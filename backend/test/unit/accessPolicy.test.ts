import { describe, expect, it } from 'vitest';
import {
  canCreateGame, canManageUser, canPublishGame, canRateGame,
  decideUserDisable, getPublicRegistrationRole,
} from '../../src/domain/accessPolicy';

describe('classroom RBAC policy', () => {
  it('restricts student product actions', () => {
    expect(canCreateGame('student')).toBe(true);
    expect(canCreateGame('teacher')).toBe(false);
    expect(canRateGame('student')).toBe(true);
    expect(canRateGame('superadmin')).toBe(false);
  });

  it('allows teacher and superadmin to publish', () => {
    expect(canPublishGame('student')).toBe(false);
    expect(canPublishGame('teacher')).toBe(true);
    expect(canPublishGame('superadmin')).toBe(true);
  });

  it('limits which roles administrators can manage', () => {
    expect(canManageUser('teacher', 'student')).toBe(true);
    expect(canManageUser('teacher', 'teacher')).toBe(false);
    expect(canManageUser('superadmin', 'teacher')).toBe(true);
    expect(canManageUser('superadmin', 'superadmin')).toBe(false);
  });

  it('prevents self-disable and disabling the last active superadmin', () => {
    expect(decideUserDisable({ actorId: 1, targetId: 1, actorRole: 'superadmin', targetRole: 'superadmin', activeSuperadminCount: 2 }).allowed).toBe(false);
    expect(decideUserDisable({ actorId: 1, targetId: 2, actorRole: 'superadmin', targetRole: 'superadmin', activeSuperadminCount: 1 }).allowed).toBe(false);
  });

  it('public registration always creates a student', () => {
    expect(getPublicRegistrationRole('superadmin')).toBe('student');
  });
});
