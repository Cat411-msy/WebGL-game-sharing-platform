import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

const database = process.env.MYSQL_DATABASE || 'game_review';

const createConnection = async () => {
  return mysql.createConnection({
    host: process.env.MYSQL_HOST || 'localhost',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || 'game_review',
    password: process.env.MYSQL_PASSWORD || 'game_review_password',
    multipleStatements: true,
    charset: 'utf8mb4',
    timezone: '+08:00',
  });
};

const schema = [
  `CREATE DATABASE IF NOT EXISTS \`${database}\`
     DEFAULT CHARACTER SET utf8mb4
     DEFAULT COLLATE utf8mb4_unicode_ci`,
  `USE \`${database}\``,
  `CREATE TABLE IF NOT EXISTS users (
      id INT PRIMARY KEY AUTO_INCREMENT,
      student_id VARCHAR(64) UNIQUE NOT NULL,
      password VARCHAR(255) NOT NULL,
      name VARCHAR(100) NOT NULL,
      role ENUM('student', 'teacher') NOT NULL DEFAULT 'student',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS games (
      id INT PRIMARY KEY AUTO_INCREMENT,
      title VARCHAR(255) NOT NULL,
      category VARCHAR(100) NOT NULL,
      icon_path VARCHAR(500),
      description TEXT,
      play_instructions TEXT NULL,
      author_display_name VARCHAR(100),
      status ENUM('draft', 'uploading', 'processing', 'preheat', 'published', 'failed', 'offline') NOT NULL DEFAULT 'draft',
      webgl_path VARCHAR(500),
      zip_oss_key VARCHAR(700),
      play_base_url VARCHAR(700),
      entry_url VARCHAR(700),
      file_size BIGINT,
      processing_progress INT DEFAULT 0,
      error_message TEXT,
      author_id INT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      online_at DATETIME,
      INDEX idx_games_status (status),
      INDEX idx_games_author (author_id),
      CONSTRAINT fk_games_author FOREIGN KEY (author_id) REFERENCES users(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS preheat_stats (
      id INT PRIMARY KEY AUTO_INCREMENT,
      game_id INT UNIQUE NOT NULL,
      click_count INT DEFAULT 0,
      interest_count INT DEFAULT 0,
      share_count INT DEFAULT 0,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_preheat_stats_game FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS ratings (
      id INT PRIMARY KEY AUTO_INCREMENT,
      game_id INT NOT NULL,
      user_id INT NOT NULL,
      rater_name VARCHAR(100),
      score INT NOT NULL,
      comment TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_rating_game_user (game_id, user_id),
      INDEX idx_ratings_game (game_id),
      CONSTRAINT chk_rating_score CHECK (score BETWEEN 1 AND 5),
      CONSTRAINT fk_ratings_game FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE,
      CONSTRAINT fk_ratings_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS user_interests (
      id INT PRIMARY KEY AUTO_INCREMENT,
      game_id INT NOT NULL,
      user_id INT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_interest_game_user (game_id, user_id),
      CONSTRAINT fk_interests_game FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE,
      CONSTRAINT fk_interests_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

const migrations = [
  `ALTER TABLE users MODIFY role ENUM('student', 'teacher', 'superadmin') NOT NULL DEFAULT 'student'`,
  `ALTER TABLE users ADD COLUMN status ENUM('active', 'disabled') NOT NULL DEFAULT 'active'`,
  `ALTER TABLE users ADD COLUMN must_change_password BOOLEAN NOT NULL DEFAULT FALSE`,
  `ALTER TABLE users ADD COLUMN token_version INT NOT NULL DEFAULT 0`,
  `ALTER TABLE users ADD COLUMN password_changed_at DATETIME NULL`,
  `ALTER TABLE users ADD COLUMN last_login_at DATETIME NULL`,
  `ALTER TABLE users ADD COLUMN disabled_at DATETIME NULL`,
  `ALTER TABLE users ADD COLUMN disabled_by INT NULL`,
  `ALTER TABLE users ADD COLUMN created_by INT NULL`,
  `CREATE TABLE IF NOT EXISTS audit_logs (
      id BIGINT PRIMARY KEY AUTO_INCREMENT,
      request_id VARCHAR(64),
      actor_user_id INT NULL,
      actor_role VARCHAR(32),
      action VARCHAR(100) NOT NULL,
      target_type VARCHAR(64) NOT NULL,
      target_id VARCHAR(64),
      success BOOLEAN NOT NULL DEFAULT TRUE,
      ip_address_hash CHAR(64),
      user_agent VARCHAR(500),
      metadata JSON,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_audit_actor_created (actor_user_id, created_at),
      INDEX idx_audit_action_created (action, created_at),
      CONSTRAINT fk_audit_actor FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS upload_sessions (
      id CHAR(36) PRIMARY KEY,
      game_id INT NOT NULL,
      user_id INT NOT NULL,
      client_request_id VARCHAR(100) NOT NULL,
      request_fingerprint CHAR(64) NOT NULL,
      status ENUM('issued', 'verified', 'enqueued', 'expired', 'superseded', 'rejected') NOT NULL DEFAULT 'issued',
      object_year SMALLINT NOT NULL,
      oss_region VARCHAR(100) NOT NULL,
      oss_bucket VARCHAR(255) NOT NULL,
      upload_oss_key VARCHAR(700) NOT NULL,
      verified_oss_key VARCHAR(700),
      target_oss_prefix VARCHAR(700) NOT NULL,
      original_filename VARCHAR(255) NOT NULL,
      declared_size BIGINT NOT NULL,
      actual_size BIGINT NULL,
      object_etag VARCHAR(255) NULL,
      object_crc64 VARCHAR(100) NULL,
      credential_expires_at DATETIME NOT NULL,
      session_expires_at DATETIME NOT NULL,
      verified_at DATETIME NULL,
      enqueued_at DATETIME NULL,
      rejected_reason VARCHAR(255) NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_upload_game_request (game_id, client_request_id),
      UNIQUE KEY uniq_upload_oss_key (upload_oss_key),
      INDEX idx_upload_user_created (user_id, created_at),
      INDEX idx_upload_status_expires (status, session_expires_at),
      CONSTRAINT fk_upload_game FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE,
      CONSTRAINT fk_upload_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `ALTER TABLE games ADD COLUMN current_upload_session_id CHAR(36) NULL`,
  `ALTER TABLE games ADD INDEX idx_games_current_upload_session (current_upload_session_id)`,
  `ALTER TABLE games ADD CONSTRAINT fk_games_current_upload_session FOREIGN KEY (current_upload_session_id) REFERENCES upload_sessions(id) ON DELETE SET NULL`,
  `CREATE TABLE IF NOT EXISTS processing_jobs (
      id BIGINT PRIMARY KEY AUTO_INCREMENT,
      upload_session_id CHAR(36) NOT NULL,
      game_id INT NOT NULL,
      status ENUM('queued', 'running', 'retry_wait', 'succeeded', 'dead') NOT NULL DEFAULT 'queued',
      attempt_count INT NOT NULL DEFAULT 0,
      max_attempts INT NOT NULL DEFAULT 3,
      available_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      lease_owner VARCHAR(100) NULL,
      lease_token CHAR(36) NULL,
      lease_expires_at DATETIME NULL,
      heartbeat_at DATETIME NULL,
      progress INT NOT NULL DEFAULT 0,
      last_error_code VARCHAR(100) NULL,
      last_error_message VARCHAR(1000) NULL,
      started_at DATETIME NULL,
      finished_at DATETIME NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_processing_upload_session (upload_session_id),
      INDEX idx_processing_claim (status, available_at, lease_expires_at),
      INDEX idx_processing_game (game_id),
      CONSTRAINT fk_processing_upload_session FOREIGN KEY (upload_session_id) REFERENCES upload_sessions(id) ON DELETE CASCADE,
      CONSTRAINT fk_processing_game FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `ALTER TABLE games MODIFY status ENUM('draft', 'uploading', 'processing', 'preheat', 'published', 'failed', 'offline', 'deleting') NOT NULL DEFAULT 'draft'`,
  `ALTER TABLE games ADD COLUMN zip_oss_key VARCHAR(700)`,
  `ALTER TABLE games ADD COLUMN play_base_url VARCHAR(700)`,
  `ALTER TABLE games ADD COLUMN entry_url VARCHAR(700)`,
  `ALTER TABLE games ADD COLUMN file_size BIGINT`,
  `ALTER TABLE games ADD COLUMN processing_progress INT DEFAULT 0`,
  `ALTER TABLE games ADD COLUMN error_message TEXT`,
  `ALTER TABLE games ADD COLUMN author_display_name VARCHAR(100)`,
  `ALTER TABLE games ADD COLUMN play_instructions TEXT NULL`,
  `UPDATE games
   SET play_instructions = COALESCE(NULLIF(description, ''), '作者暂未填写操作玩法')
   WHERE play_instructions IS NULL`,
  `CREATE TABLE IF NOT EXISTS play_sessions (
      id CHAR(36) PRIMARY KEY,
      user_id INT NOT NULL,
      game_id INT NOT NULL,
      status ENUM('active', 'completed', 'expired') NOT NULL DEFAULT 'active',
      active_seconds INT NOT NULL DEFAULT 0,
      started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_heartbeat_at DATETIME NULL,
      completed_at DATETIME NULL,
      completion_source ENUM('game_event', 'legacy_confirm') NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_play_user_game_status (user_id, game_id, status, updated_at),
      INDEX idx_play_heartbeat (last_heartbeat_at),
      CONSTRAINT fk_play_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT fk_play_game FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `ALTER TABLE ratings ADD COLUMN rater_name VARCHAR(100)`,
  `ALTER TABLE ratings ADD COLUMN creativity_score TINYINT NULL`,
  `ALTER TABLE ratings ADD COLUMN visual_score TINYINT NULL`,
  `ALTER TABLE ratings ADD COLUMN experience_score TINYINT NULL`,
  `ALTER TABLE ratings MODIFY score DECIMAL(3,2) NOT NULL`,
  `ALTER TABLE games MODIFY status ENUM('draft', 'uploading', 'processing', 'preheat', 'published', 'failed', 'offline', 'deleting') NOT NULL DEFAULT 'draft'`,
];

const createTables = async () => {
  const connection = await createConnection();
  try {
    for (const statement of schema) {
      await connection.query(statement);
    }
    for (const statement of migrations) {
      try {
        await connection.query(statement);
      } catch (err: any) {
        const ignorableCodes = new Set(['ER_DUP_FIELDNAME', 'ER_DUP_KEYNAME', 'ER_FK_DUP_NAME']);
        if (!ignorableCodes.has(err?.code)) {
          throw err;
        }
      }
    }
    console.log('MySQL数据库和数据表初始化完成');
  } finally {
    await connection.end();
  }
};

createTables().catch((err) => {
  console.error('初始化MySQL数据库失败:', err.message);
  process.exit(1);
});
