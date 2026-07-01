CREATE DATABASE IF NOT EXISTS game_review
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_unicode_ci;

CREATE USER IF NOT EXISTS 'game_review'@'localhost'
  IDENTIFIED BY 'game_review_password_change_me';

CREATE USER IF NOT EXISTS 'game_review'@'%'
  IDENTIFIED BY 'game_review_password_change_me';

GRANT ALL PRIVILEGES ON game_review.* TO 'game_review'@'localhost';
GRANT ALL PRIVILEGES ON game_review.* TO 'game_review'@'%';
FLUSH PRIVILEGES;
