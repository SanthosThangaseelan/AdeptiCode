-- Adaptive Learning Platform - Dynamic Scheduling Artifacts
-- Generated: 2025-11-19

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS user_schedule_snapshots (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  horizon ENUM('daily','weekly','roadmap') NOT NULL DEFAULT 'daily',
  plan_date DATE NULL,
  domain VARCHAR(100) NOT NULL DEFAULT 'web_development',
  programming_language VARCHAR(100) DEFAULT NULL,
  time_allocation JSON NULL,
  concept_focus JSON NULL,
  activities JSON NULL,
  mastery_snapshot JSON NULL,
  resources JSON NULL,
  payload JSON NOT NULL,
  generated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_snapshot (user_id, horizon, plan_date, domain, programming_language),
  KEY idx_user_horizon (user_id, horizon),
  KEY idx_domain (domain, programming_language)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS user_domain_roadmaps (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  domain VARCHAR(100) NOT NULL,
  programming_language VARCHAR(100) DEFAULT NULL,
  roadmap JSON NOT NULL,
  mastery_targets JSON NULL,
  time_allocations JSON NULL,
  notes TEXT NULL,
  generated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_domain_roadmap (user_id, domain, programming_language),
  KEY idx_domain (domain, programming_language)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET FOREIGN_KEY_CHECKS = 1;


