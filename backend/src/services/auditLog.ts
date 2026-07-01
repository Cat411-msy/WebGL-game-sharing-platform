import { type PoolConnection } from 'mysql2/promise';
import { type Role } from '../domain/accessPolicy';

export interface AuditEntry {
  actorUserId: number;
  actorRole: Role;
  action: string;
  targetType: string;
  targetId?: string;
  success?: boolean;
  metadata?: Record<string, unknown>;
}

export const writeAuditLog = async (
  connection: PoolConnection,
  entry: AuditEntry
) => {
  await connection.query(
    `INSERT INTO audit_logs
       (actor_user_id, actor_role, action, target_type, target_id, success, metadata)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      entry.actorUserId,
      entry.actorRole,
      entry.action,
      entry.targetType,
      entry.targetId ?? null,
      entry.success ?? true,
      JSON.stringify(entry.metadata ?? {}),
    ]
  );
};
