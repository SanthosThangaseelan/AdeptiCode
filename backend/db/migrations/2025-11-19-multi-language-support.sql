-- Adaptive Learning Platform - Multi-language/domain support
-- Generated: 2025-11-19

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

ALTER TABLE user_mastery
  DROP INDEX uniq_user_concept,
  ADD UNIQUE KEY uniq_user_concept_domain (user_id, domain, programming_language, concept),
  ADD KEY idx_domain_language (domain, programming_language);

ALTER TABLE user_mastery_history
  ADD KEY idx_domain_language (domain, programming_language);

ALTER TABLE user_schedule_snapshots
  ADD KEY idx_snapshot_scope (user_id, domain, programming_language);

ALTER TABLE user_domain_roadmaps
  ADD KEY idx_roadmap_scope (user_id, domain, programming_language);

CREATE TABLE IF NOT EXISTS user_learning_preferences (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  domain VARCHAR(100) NOT NULL,
  programming_language VARCHAR(100) NOT NULL,
  time_per_day INT UNSIGNED NOT NULL DEFAULT 90,
  availability JSON NULL,
  goals JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_user_domain_lang (user_id, domain, programming_language),
  KEY idx_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET FOREIGN_KEY_CHECKS = 1;


