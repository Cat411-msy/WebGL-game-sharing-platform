import bcrypt from 'bcrypt';
import db from '../utils/db';

export interface BootstrapSuperadminInput {
  studentId: string;
  name: string;
  password: string;
  bcryptRounds?: number;
}

export const bootstrapSuperadmin = async (
  input: BootstrapSuperadminInput
) => {
  if (!input.studentId.trim() || !input.name.trim() || input.password.length < 6) {
    throw new Error('Superadmin id, name, and a password of at least 6 characters are required');
  }

  const connection = await db.pool.getConnection();
  try {
    await connection.beginTransaction();
    const [countRows]: any = await connection.query(
      `SELECT COUNT(*) AS count FROM users WHERE role = 'superadmin' FOR UPDATE`
    );
    if (Number(countRows[0].count) > 0) {
      throw new Error('A superadmin already exists');
    }

    const passwordHash = await bcrypt.hash(
      input.password,
      input.bcryptRounds ?? Number(process.env.BCRYPT_ROUNDS || 12)
    );
    const [result]: any = await connection.query(
      `INSERT INTO users
         (student_id, password, name, role, status, must_change_password)
       VALUES (?, ?, ?, 'superadmin', 'active', TRUE)`,
      [input.studentId.trim(), passwordHash, input.name.trim()]
    );
    await connection.query(
      `INSERT INTO audit_logs
         (actor_role, action, target_type, target_id, success, metadata)
       VALUES ('system', 'superadmin.bootstrap', 'user', ?, TRUE, JSON_OBJECT())`,
      [String(result.insertId)]
    );
    await connection.commit();
    return {
      id: Number(result.insertId),
      studentId: input.studentId.trim(),
      name: input.name.trim(),
      role: 'superadmin' as const,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
};

const run = async () => {
  const studentId = process.env.SUPERADMIN_ID || '';
  const name = process.env.SUPERADMIN_NAME || '';
  const password = process.env.SUPERADMIN_PASSWORD || '';
  const user = await bootstrapSuperadmin({ studentId, name, password });
  console.log(`Created initial superadmin ${user.studentId} (id=${user.id})`);
  await db.close();
};

if (require.main === module) {
  run().catch(async (error) => {
    console.error(error instanceof Error ? error.message : 'Failed to create superadmin');
    await db.close();
    process.exit(1);
  });
}
