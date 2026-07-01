import mysql, { Pool, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

type QueryCallback<T> = (err: Error | null, result: T) => void;

const pool: Pool = mysql.createPool({
  host: process.env.MYSQL_HOST || 'localhost',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || 'game_review',
  password: process.env.MYSQL_PASSWORD || 'game_review_password',
  database: process.env.MYSQL_DATABASE || 'game_review',
  waitForConnections: true,
  connectionLimit: Number(process.env.MYSQL_CONNECTION_LIMIT || 10),
  queueLimit: 0,
  charset: 'utf8mb4',
  timezone: '+08:00',
});

const toArray = (params?: unknown[] | Function): unknown[] => {
  return Array.isArray(params) ? params : [];
};

const toCallback = <T>(
  params?: unknown[] | QueryCallback<T>,
  callback?: QueryCallback<T>
): QueryCallback<T> | undefined => {
  if (typeof params === 'function') {
    return params as QueryCallback<T>;
  }
  return callback;
};

const db = {
  pool,

  get<T = RowDataPacket>(
    sql: string,
    params?: unknown[] | QueryCallback<T>,
    callback?: QueryCallback<T>
  ) {
    const cb = toCallback(params, callback);
    pool
      .query<RowDataPacket[]>(sql, toArray(params))
      .then(([rows]) => cb?.(null, rows[0] as unknown as T))
      .catch((err) => cb?.(err, undefined as unknown as T));
  },

  all<T = RowDataPacket>(
    sql: string,
    params?: unknown[] | QueryCallback<T[]>,
    callback?: QueryCallback<T[]>
  ) {
    const cb = toCallback(params, callback);
    pool
      .query<RowDataPacket[]>(sql, toArray(params))
      .then(([rows]) => cb?.(null, rows as T[]))
      .catch((err) => cb?.(err, undefined as unknown as T[]));
  },

  run(
    sql: string,
    params?: unknown[] | QueryCallback<ResultSetHeader>,
    callback?: QueryCallback<ResultSetHeader>
  ) {
    const cb = toCallback(params, callback);
    pool
      .query<ResultSetHeader>(sql, toArray(params))
      .then(([result]) => {
        const context = {
          lastID: result.insertId,
          changes: result.affectedRows,
        };
        cb?.call(context, null, result);
      })
      .catch((err) => cb?.(err, undefined as unknown as ResultSetHeader));
  },

  async checkReady() {
    await pool.query('SELECT 1');
  },

  async close() {
    await pool.end();
  },
};

export default db;
