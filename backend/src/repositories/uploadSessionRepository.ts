export type UploadSessionStatus =
  | 'issued'
  | 'verified'
  | 'enqueued'
  | 'expired'
  | 'superseded'
  | 'rejected';

export interface UploadSession {
  id: string;
  gameId: number;
  userId: number;
  clientRequestId: string;
  requestFingerprint: string;
  status: UploadSessionStatus;
  objectYear: number;
  ossRegion: string;
  ossBucket: string;
  uploadObjectKey: string;
  verifiedObjectKey: string | null;
  targetObjectPrefix: string;
  originalFilename: string;
  declaredSize: number;
  actualSize: number | null;
  objectEtag: string | null;
  credentialExpiresAt: Date;
  sessionExpiresAt: Date;
}

export interface NewUploadSession extends Omit<
  UploadSession,
  'status' | 'verifiedObjectKey' | 'actualSize' | 'objectEtag'
> {}

interface QueryExecutor {
  query(sql: string, params?: unknown[]): Promise<any>;
}

interface UploadSessionRow {
  id: string;
  game_id: number;
  user_id: number;
  client_request_id: string;
  request_fingerprint: string;
  status: UploadSessionStatus;
  object_year: number;
  oss_region: string;
  oss_bucket: string;
  upload_oss_key: string;
  verified_oss_key: string | null;
  target_oss_prefix: string;
  original_filename: string;
  declared_size: number;
  actual_size: number | null;
  object_etag: string | null;
  credential_expires_at: Date;
  session_expires_at: Date;
}

const selectColumns = `
  id, game_id, user_id, client_request_id, request_fingerprint, status,
  object_year, oss_region, oss_bucket, upload_oss_key, verified_oss_key,
  target_oss_prefix, original_filename, declared_size, actual_size,
  object_etag, credential_expires_at, session_expires_at`;

const mapRow = (row: UploadSessionRow): UploadSession => ({
  id: row.id,
  gameId: row.game_id,
  userId: row.user_id,
  clientRequestId: row.client_request_id,
  requestFingerprint: row.request_fingerprint,
  status: row.status,
  objectYear: row.object_year,
  ossRegion: row.oss_region,
  ossBucket: row.oss_bucket,
  uploadObjectKey: row.upload_oss_key,
  verifiedObjectKey: row.verified_oss_key,
  targetObjectPrefix: row.target_oss_prefix,
  originalFilename: row.original_filename,
  declaredSize: Number(row.declared_size),
  actualSize: row.actual_size === null ? null : Number(row.actual_size),
  objectEtag: row.object_etag,
  credentialExpiresAt: row.credential_expires_at,
  sessionExpiresAt: row.session_expires_at,
});

export const createUploadSessionRepository = (database: QueryExecutor) => ({
  async findById(id: string): Promise<UploadSession | null> {
    const [rows] = await database.query(
      `SELECT ${selectColumns} FROM upload_sessions WHERE id = ? LIMIT 1`,
      [id]
    );
    return rows[0] ? mapRow(rows[0]) : null;
  },

  async findByClientRequest(
    gameId: number,
    clientRequestId: string
  ): Promise<UploadSession | null> {
    const [rows] = await database.query(
      `SELECT ${selectColumns}
       FROM upload_sessions
       WHERE game_id = ? AND client_request_id = ?
       LIMIT 1`,
      [gameId, clientRequestId]
    );
    return rows[0] ? mapRow(rows[0]) : null;
  },

  async create(session: NewUploadSession): Promise<void> {
    await database.query(
      `INSERT INTO upload_sessions (
         id, game_id, user_id, client_request_id, request_fingerprint,
         object_year, oss_region, oss_bucket, upload_oss_key,
         target_oss_prefix, original_filename, declared_size,
         credential_expires_at, session_expires_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        session.id,
        session.gameId,
        session.userId,
        session.clientRequestId,
        session.requestFingerprint,
        session.objectYear,
        session.ossRegion,
        session.ossBucket,
        session.uploadObjectKey,
        session.targetObjectPrefix,
        session.originalFilename,
        session.declaredSize,
        session.credentialExpiresAt,
        session.sessionExpiresAt,
      ]
    );
  },

  async countCreatedSinceByUser(userId: number, since: Date): Promise<number> {
    const [rows] = await database.query(
      `SELECT COUNT(*) AS count
       FROM upload_sessions
       WHERE user_id = ? AND created_at >= ?`,
      [userId, since]
    );
    return Number(rows[0]?.count || 0);
  },
});
