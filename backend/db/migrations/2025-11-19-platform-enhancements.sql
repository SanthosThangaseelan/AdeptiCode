-- Adaptive Learning Platform - Schema Enhancements
-- Generated: 2025-11-19

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS user_mastery (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  concept VARCHAR(255) NOT NULL,
  domain VARCHAR(100) NOT NULL DEFAULT 'web_development',
  programming_language VARCHAR(100) DEFAULT NULL,
  mastery_prob DECIMAL(5,4) NOT NULL DEFAULT 0.3000,
  stability_score DECIMAL(5,4) NOT NULL DEFAULT 0.5000,
  evidence_count INT UNSIGNED NOT NULL DEFAULT 0,
  last_evidence_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_user_concept (user_id, concept, programming_language)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS user_mastery_history (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  concept VARCHAR(255) NOT NULL,
  domain VARCHAR(100) NOT NULL DEFAULT 'web_development',
  programming_language VARCHAR(100) DEFAULT NULL,
  prior_prob DECIMAL(5,4) NOT NULL,
  posterior_prob DECIMAL(5,4) NOT NULL,
  evidence_correct TINYINT(1) NOT NULL DEFAULT 0,
  response_time_ms INT UNSIGNED DEFAULT NULL,
  hint_used TINYINT(1) NOT NULL DEFAULT 0,
  attempt_no INT UNSIGNED NOT NULL DEFAULT 1,
  params_json JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_user_concept (user_id, concept),
  KEY idx_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS knowledge_graph (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  domain VARCHAR(100) NOT NULL,
  concept VARCHAR(255) NOT NULL,
  programming_language VARCHAR(100) DEFAULT NULL,
  difficulty ENUM('Beginner','Intermediate','Advanced') NOT NULL DEFAULT 'Beginner',
  description TEXT,
  prerequisites JSON,
  next_concepts JSON,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_domain_concept (domain, programming_language, concept)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS knowledge_graph_edges (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  source_concept VARCHAR(255) NOT NULL,
  target_concept VARCHAR(255) NOT NULL,
  relation ENUM('prerequisite','related','followup') NOT NULL DEFAULT 'prerequisite',
  domain VARCHAR(100) NOT NULL,
  programming_language VARCHAR(100) DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_source (source_concept),
  KEY idx_target (target_concept)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS spaced_repetition_schedule (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  concept VARCHAR(255) NOT NULL,
  domain VARCHAR(100) NOT NULL DEFAULT 'web_development',
  programming_language VARCHAR(100) DEFAULT NULL,
  repetition_stage INT UNSIGNED NOT NULL DEFAULT 1,
  easiness_factor DECIMAL(4,2) NOT NULL DEFAULT 2.50,
  interval_days INT UNSIGNED NOT NULL DEFAULT 1,
  next_review_date DATE NOT NULL,
  last_reviewed_at DATETIME DEFAULT NULL,
  performance_rating TINYINT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_user_concept_review (user_id, concept, programming_language)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS gamification_stats (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  xp BIGINT UNSIGNED NOT NULL DEFAULT 0,
  level INT UNSIGNED NOT NULL DEFAULT 1,
  streak_days INT UNSIGNED NOT NULL DEFAULT 0,
  highest_streak INT UNSIGNED NOT NULL DEFAULT 0,
  badges JSON,
  last_activity_at DATETIME DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS daily_coding_challenges (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  challenge_date DATE NOT NULL,
  domain VARCHAR(100) NOT NULL,
  programming_language VARCHAR(100) NOT NULL,
  difficulty ENUM('Beginner','Intermediate','Advanced') NOT NULL,
  title VARCHAR(255) NOT NULL,
  prompt TEXT NOT NULL,
  starter_code MEDIUMTEXT,
  test_cases JSON,
  hidden_test_cases JSON,
  time_limit_ms INT UNSIGNED DEFAULT 2000,
  memory_limit_kb INT UNSIGNED DEFAULT 262144,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_challenge (challenge_date, domain, programming_language)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS user_coding_challenge_results (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  challenge_id BIGINT UNSIGNED NOT NULL,
  status ENUM('pending','attempted','passed','failed') NOT NULL DEFAULT 'pending',
  score DECIMAL(5,2) DEFAULT NULL,
  attempt_count INT UNSIGNED NOT NULL DEFAULT 0,
  best_submission_id BIGINT UNSIGNED DEFAULT NULL,
  last_attempt_at DATETIME DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_user_challenge (user_id, challenge_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS weekly_assessments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  week_start DATE NOT NULL,
  domain VARCHAR(100) NOT NULL,
  programming_language VARCHAR(100) DEFAULT NULL,
  question_set JSON,
  theory_score DECIMAL(5,2) DEFAULT NULL,
  coding_score DECIMAL(5,2) DEFAULT NULL,
  mastery_delta JSON,
  submitted_at DATETIME DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_user_week (user_id, week_start, domain)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS learning_journal (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  day DATE NOT NULL,
  domain VARCHAR(100) DEFAULT NULL,
  hard_thing TEXT,
  needs_practice TEXT,
  confidence INT UNSIGNED DEFAULT NULL,
  notes TEXT,
  pace_feedback ENUM('slow','balanced','fast') DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_user_day (user_id, day)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS at_risk_concepts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  concept VARCHAR(255) NOT NULL,
  domain VARCHAR(100) NOT NULL,
  programming_language VARCHAR(100) DEFAULT NULL,
  risk_reason ENUM('low_mastery','declining_trend','high_uncertainty','assessment_failures') NOT NULL,
  mastery_prob DECIMAL(5,4) DEFAULT NULL,
  triggered_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at DATETIME DEFAULT NULL,
  remediation_plan JSON,
  PRIMARY KEY (id),
  KEY idx_user_risk (user_id, risk_reason)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS events_challenges (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  slug VARCHAR(120) NOT NULL,
  title VARCHAR(255) NOT NULL,
  description TEXT,
  domain VARCHAR(100) DEFAULT NULL,
  programming_language VARCHAR(100) DEFAULT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  rewards JSON,
  metadata JSON,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_slug (slug)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS event_participants (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  event_id BIGINT UNSIGNED NOT NULL,
  user_id BIGINT UNSIGNED NOT NULL,
  progress JSON,
  points INT UNSIGNED NOT NULL DEFAULT 0,
  status ENUM('registered','in_progress','completed') NOT NULL DEFAULT 'registered',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_event_user (event_id, user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS offline_packs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  pack_type ENUM('daily','weekly','custom') NOT NULL,
  domain VARCHAR(100) DEFAULT NULL,
  programming_language VARCHAR(100) DEFAULT NULL,
  payload MEDIUMBLOB,
  metadata JSON,
  generated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME DEFAULT NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS voice_interactions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  language_code VARCHAR(10) NOT NULL,
  persona VARCHAR(50) DEFAULT NULL,
  input_transcript TEXT,
  tutor_response TEXT,
  audio_blob MEDIUMBLOB,
  interaction_metadata JSON,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_user_language (user_id, language_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS resource_recommendations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  concept VARCHAR(255) DEFAULT NULL,
  domain VARCHAR(100) DEFAULT NULL,
  programming_language VARCHAR(100) DEFAULT NULL,
  recommendation_type ENUM('note','video','article','practice','coding') NOT NULL,
  payload JSON NOT NULL,
  relevance_score DECIMAL(5,4) NOT NULL DEFAULT 0.5000,
  generated_for DATE DEFAULT NULL,
  consumed_at DATETIME DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_user_type (user_id, recommendation_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET FOREIGN_KEY_CHECKS = 1;

