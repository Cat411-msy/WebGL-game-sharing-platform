import db from '../../src/utils/db';

const tables = ['processing_jobs', 'play_sessions', 'audit_logs', 'ratings', 'user_interests', 'preheat_stats', 'upload_sessions', 'games', 'users'];

export const resetDatabase = async () => {
  const connection = await db.pool.getConnection();
  let shouldDestroy = false;
  let foreignKeyChecksDisabled = false;

  try {
    const [rows] = await connection.query('SELECT DATABASE() AS database_name');
    const currentDatabase = (rows as Array<{ database_name?: string | null }>)[0]?.database_name ?? null;

    if (currentDatabase !== 'game_review_test') {
      throw new Error(
        `Refusing to reset database "${currentDatabase ?? 'null'}"; expected "game_review_test".`
      );
    }

    await connection.query('SET FOREIGN_KEY_CHECKS = 0');
    foreignKeyChecksDisabled = true;

    try {
      for (const table of tables) {
        await connection.query(`TRUNCATE TABLE \`${table}\``);
      }
    } finally {
      if (foreignKeyChecksDisabled) {
        try {
          await connection.query('SET FOREIGN_KEY_CHECKS = 1');
          foreignKeyChecksDisabled = false;
        } catch (error) {
          shouldDestroy = true;
          throw error;
        }
      }
    }
  } finally {
    if (shouldDestroy || foreignKeyChecksDisabled) {
      connection.destroy();
    } else {
      connection.release();
    }
  }
};

