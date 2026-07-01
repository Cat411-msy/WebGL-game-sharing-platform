export type Role = 'student' | 'teacher' | 'superadmin';

export const canCreateGame = (role: Role) => role === 'student';
export const canUploadGame = canCreateGame;
export const canRateGame = (role: Role) => role === 'student';
export const canPublishGame = (role: Role) => role === 'teacher' || role === 'superadmin';
export const canViewStudentIdentity = canPublishGame;
export const canExportRatings = canPublishGame;

export const canManageUser = (actorRole: Role, targetRole: Role) => {
  if (actorRole === 'teacher') return targetRole === 'student';
  if (actorRole === 'superadmin') return targetRole === 'student' || targetRole === 'teacher';
  return false;
};

export interface DisableDecisionInput {
  actorId: number;
  targetId: number;
  actorRole: Role;
  targetRole: Role;
  activeSuperadminCount: number;
}

export interface PolicyDecision {
  allowed: boolean;
  reason?: 'FORBIDDEN' | 'SELF_DISABLE' | 'LAST_ACTIVE_SUPERADMIN';
}

export const decideUserDisable = (input: DisableDecisionInput): PolicyDecision => {
  if (input.actorId === input.targetId) return { allowed: false, reason: 'SELF_DISABLE' };
  if (input.targetRole === 'superadmin') {
    if (input.actorRole !== 'superadmin') return { allowed: false, reason: 'FORBIDDEN' };
    if (input.activeSuperadminCount <= 1) return { allowed: false, reason: 'LAST_ACTIVE_SUPERADMIN' };
    return { allowed: true };
  }
  return canManageUser(input.actorRole, input.targetRole)
    ? { allowed: true }
    : { allowed: false, reason: 'FORBIDDEN' };
};

export const getPublicRegistrationRole = (_requestedRole?: unknown): Role => 'student';
