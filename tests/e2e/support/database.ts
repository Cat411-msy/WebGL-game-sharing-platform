const mysql = require('../../../backend/node_modules/mysql2/promise');

const connectionOptions = () => ({
  host: process.env.MYSQL_HOST,
  port: Number(process.env.MYSQL_PORT),
  user: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASSWORD,
  database: process.env.MYSQL_DATABASE,
});

async function withConnection<T>(work: (connection: any) => Promise<T>): Promise<T> {
  const connection = await mysql.createConnection(connectionOptions());
  try {
    return await work(connection);
  } finally {
    await connection.end();
  }
}

export const findProcessingJobIds = (uploadSessionId: string) =>
  withConnection(async (connection) => {
    const [rows] = await connection.query(
      'SELECT id FROM processing_jobs WHERE upload_session_id = ?',
      [uploadSessionId]
    );
    return rows.map((row: { id: number }) => Number(row.id));
  });

export const findRatingIds = (userId: number, gameId: number) =>
  withConnection(async (connection) => {
    const [rows] = await connection.query(
      'SELECT id FROM ratings WHERE user_id = ? AND game_id = ?',
      [userId, gameId]
    );
    return rows.map((row: { id: number }) => Number(row.id));
  });

export const restoreGameToPreheat = (gameId: number) =>
  withConnection(async (connection) => {
    await connection.query(
      `UPDATE games
       SET status = 'preheat', online_at = NULL, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [gameId]
    );
  });
