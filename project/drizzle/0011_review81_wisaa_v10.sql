-- Add library versions and shares, permitted learning snapshots, and student session recovery.
-- Additive library revision history and revocable teacher-copy links.
-- No student records, scores, or submissions are stored in these tables.
CREATE TABLE IF NOT EXISTS review81_wisaa_library_versions (
 item_id TEXT NOT NULL,
 version INTEGER NOT NULL CHECK(version >= 1),
 scope_id TEXT NOT NULL,
 owner_id TEXT NOT NULL,
 snapshot_json TEXT NOT NULL CHECK(length(snapshot_json) <= 220000),
 change_reason TEXT NOT NULL CHECK(length(change_reason) <= 500),
 created_at INTEGER NOT NULL,
 PRIMARY KEY(item_id, version)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_library_versions_scope_idx ON review81_wisaa_library_versions(scope_id, item_id, version);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_library_shares (
 id TEXT PRIMARY KEY NOT NULL,
 item_id TEXT NOT NULL,
 item_version INTEGER NOT NULL CHECK(item_version >= 1),
 scope_id TEXT NOT NULL,
 owner_id TEXT NOT NULL,
 token_hash TEXT NOT NULL UNIQUE,
 expires_at INTEGER NOT NULL,
 revoked_at INTEGER,
 created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_library_shares_owner_idx ON review81_wisaa_library_shares(scope_id, owner_id, item_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_library_shares_expiry_idx ON review81_wisaa_library_shares(expires_at, revoked_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_library_exam_type_idx ON review81_wisaa_library_items(visibility, review_status, json_extract(CASE WHEN json_valid(payload_json) THEN payload_json ELSE '{}' END, '$.examType'), updated_at);
--> statement-breakpoint
-- Immutable, learner-scoped snapshots of permitted published practice questions.
-- The source version stays with every attempt. No school assessment records are written.
CREATE TABLE IF NOT EXISTS review81_wisaa_learning_sources (
  id TEXT NOT NULL,
  learner_id TEXT NOT NULL,
  source_kind TEXT NOT NULL CHECK(source_kind IN ('catalog','community')),
  source_id TEXT NOT NULL,
  source_item_id TEXT NOT NULL,
  source_version TEXT NOT NULL,
  question_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(learner_id, id),
  UNIQUE(learner_id, source_kind, source_id, source_item_id, source_version)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_learning_sources_learner ON review81_wisaa_learning_sources(learner_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_learners_account ON review81_wisaa_learners(claimed_by, created_at);
--> statement-breakpoint
-- Single-use, teacher-issued recovery only. Never identify ownership by a name.
-- Does not reset attempts, submitted answers, assigned forms, or examination time.
CREATE TABLE IF NOT EXISTS review81_wisaa_exam_recovery (
 assessment_id TEXT NOT NULL,
 student_key TEXT NOT NULL,
 code_hash TEXT NOT NULL UNIQUE,
 issued_by TEXT NOT NULL,
 reason TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,
 consumed_at INTEGER,
 redeemed_token_hash TEXT,
 PRIMARY KEY(assessment_id,student_key)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_exam_recovery_attempts (
 assessment_id TEXT NOT NULL,
 requester_hash TEXT NOT NULL,
 window_start INTEGER NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(assessment_id,requester_hash,window_start)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_exam_recovery_expiry_idx ON review81_wisaa_exam_recovery(expires_at);
