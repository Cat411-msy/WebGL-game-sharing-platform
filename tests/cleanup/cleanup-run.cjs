const path = require('node:path');
const { createRequire } = require('node:module');
const { loadManifest } = require('./run-manifest.cjs');

const root = path.resolve(__dirname, '..', '..');
const backendRequire = createRequire(path.join(root, 'backend', 'package.json'));

const placeholders = (values) => values.map(() => '?').join(',');
const deleteByIds = async (connection, table, ids) => {
  if (ids.length === 0) return;
  await connection.query(`DELETE FROM \`${table}\` WHERE id IN (${placeholders(ids)})`, ids);
};

const cleanupOss = async (keys) => {
  if (keys.length === 0) return;
  const required = [
    'ALIYUN_OSS_REGION',
    'ALIYUN_OSS_BUCKET',
    'ALIYUN_ACCESS_KEY_ID',
    'ALIYUN_ACCESS_KEY_SECRET',
  ];
  const missing = required.filter((name) => !process.env[name]);
  if (missing.length > 0) {
    throw new Error(`cannot clean OSS; missing ${missing.join(', ')}`);
  }
  const OSS = backendRequire('ali-oss');
  const client = new OSS({
    region: process.env.ALIYUN_OSS_REGION,
    bucket: process.env.ALIYUN_OSS_BUCKET,
    accessKeyId: process.env.ALIYUN_ACCESS_KEY_ID,
    accessKeySecret: process.env.ALIYUN_ACCESS_KEY_SECRET,
    secure: true,
  });
  for (const key of keys) {
    await client.delete(key);
    try {
      await client.head(key);
      throw new Error(`OSS object still exists after cleanup: ${key}`);
    } catch (error) {
      if (!/NoSuchKey|404|not exist/i.test(String(error?.code || error?.message || error))) {
        throw error;
      }
    }
  }
};

const cleanupDatabase = async (resources) => {
  const required = ['MYSQL_HOST', 'MYSQL_PORT', 'MYSQL_USER', 'MYSQL_PASSWORD', 'MYSQL_DATABASE'];
  const missing = required.filter((name) => !process.env[name]);
  if (missing.length > 0) {
    throw new Error(`cannot clean database; missing ${missing.join(', ')}`);
  }
  const mysql = backendRequire('mysql2/promise');
  const connection = await mysql.createConnection({
    host: process.env.MYSQL_HOST,
    port: Number(process.env.MYSQL_PORT),
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE,
  });
  try {
    await connection.beginTransaction();
    await deleteByIds(connection, 'ratings', resources.ratingIds);
    await deleteByIds(connection, 'processing_jobs', resources.processingJobIds);
    if (resources.userIds.length > 0) {
      const [auditRows] = await connection.query(
        `SELECT id FROM audit_logs
         WHERE actor_user_id IN (${placeholders(resources.userIds)})
            OR (target_type = 'user' AND target_id IN (${placeholders(resources.userIds)}))`,
        [...resources.userIds, ...resources.userIds.map(String)]
      );
      await deleteByIds(connection, 'audit_logs', auditRows.map((row) => Number(row.id)));
    }
    if (resources.gameIds.length > 0) {
      await connection.query(
        `UPDATE games SET current_upload_session_id = NULL WHERE id IN (${placeholders(resources.gameIds)})`,
        resources.gameIds
      );
      await deleteByIds(connection, 'games', resources.gameIds);
    }
    if (resources.uploadSessionIds.length > 0) {
      await connection.query(
        `DELETE FROM upload_sessions WHERE id IN (${placeholders(resources.uploadSessionIds)})`,
        resources.uploadSessionIds
      );
    }
    await deleteByIds(connection, 'users', resources.userIds);
    await connection.commit();

    for (const [table, ids] of [
      ['ratings', resources.ratingIds],
      ['processing_jobs', resources.processingJobIds],
      ['upload_sessions', resources.uploadSessionIds],
      ['games', resources.gameIds],
      ['users', resources.userIds],
    ]) {
      if (ids.length === 0) continue;
      const [rows] = await connection.query(
        `SELECT id FROM \`${table}\` WHERE id IN (${placeholders(ids)})`,
        ids
      );
      if (rows.length > 0) throw new Error(`${table} cleanup verification failed`);
    }
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    await connection.end();
  }
};

const cleanupRun = async (manifestPath, options = {}) => {
  const manifest = loadManifest(manifestPath);
  if (options.dryRun) return manifest;
  await cleanupOss(manifest.resources.ossObjectKeys);
  await cleanupDatabase(manifest.resources);
  return manifest;
};

if (require.main === module) {
  const manifestPath = process.argv[2];
  if (!manifestPath) {
    console.error('usage: node tests/cleanup/cleanup-run.cjs <manifest.json> [--dry-run]');
    process.exit(2);
  }
  cleanupRun(path.resolve(manifestPath), { dryRun: process.argv.includes('--dry-run') })
    .then((manifest) => console.log(`cleanup verified for ${manifest.runId}`))
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exit(1);
    });
}

module.exports = { cleanupRun };
