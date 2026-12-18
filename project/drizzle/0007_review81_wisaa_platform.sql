-- Add Wisa platform reports, evidence, entities and AI workflow tables to the private review namespace.
-- Wisa'a platform tables. D1 is the only source of truth (no in-memory fallback).
-- scope_id is 'school:<nafs_schools.id>' or 'personal:<classroom_teachers.id>'.
CREATE TABLE IF NOT EXISTS review81_wisaa_reports (
 id TEXT PRIMARY KEY NOT NULL,
 scope_id TEXT NOT NULL,
 owner_id TEXT NOT NULL,
 family TEXT NOT NULL,
 title TEXT NOT NULL CHECK(length(title)<=200),
 document_identity TEXT NOT NULL,
 template_origin TEXT NOT NULL,
 official_source_ref TEXT,
 content_status TEXT NOT NULL CHECK(content_status IN ('incomplete','draft','reviewed')),
 approval_status TEXT NOT NULL CHECK(approval_status IN ('not_submitted','in_review','returned','approved_internal','finalized_personal','archived')),
 version INTEGER NOT NULL CHECK(version>=1),
 approved_version INTEGER,
 impact_flagged INTEGER NOT NULL DEFAULT 0 CHECK(impact_flagged IN (0,1)),
 payload_json TEXT NOT NULL CHECK(length(payload_json)<=200000),
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_reports_scope_idx ON review81_wisaa_reports(scope_id, updated_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_report_versions (
 report_id TEXT NOT NULL,
 version INTEGER NOT NULL,
 scope_id TEXT NOT NULL,
 snapshot_json TEXT NOT NULL,
 approved_by TEXT NOT NULL,
 approved_at INTEGER NOT NULL,
 PRIMARY KEY(report_id, version)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_report_events (
 id TEXT PRIMARY KEY NOT NULL,
 report_id TEXT NOT NULL,
 scope_id TEXT NOT NULL,
 actor_id TEXT NOT NULL,
 action TEXT NOT NULL,
 from_status TEXT,
 to_status TEXT,
 version INTEGER NOT NULL,
 reason TEXT,
 at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_report_events_idx ON review81_wisaa_report_events(report_id, at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_evidence (
 id TEXT PRIMARY KEY NOT NULL,
 report_id TEXT NOT NULL,
 scope_id TEXT NOT NULL,
 proof_type TEXT NOT NULL CHECK(proof_type IN ('plan','execution','impact')),
 title TEXT NOT NULL CHECK(length(title)<=200),
 description TEXT,
 occurred_on TEXT,
 source_url TEXT,
 uploaded_by TEXT NOT NULL,
 created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_evidence_report_idx ON review81_wisaa_evidence(report_id, scope_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_operations (
 scope_id TEXT NOT NULL,
 operation_id TEXT NOT NULL,
 owner_id TEXT NOT NULL,
 kind TEXT NOT NULL,
 input_hash TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('running','partial','completed','failed')),
 provider TEXT NOT NULL,
 result_json TEXT,
 last_error TEXT,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 PRIMARY KEY(scope_id, operation_id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_entities (
 id TEXT PRIMARY KEY NOT NULL,
 scope_id TEXT NOT NULL,
 owner_id TEXT NOT NULL,
 operation_id TEXT,
 entity_type TEXT NOT NULL CHECK(entity_type IN ('support_activity','enrichment_version','exit_ticket','report_draft','lesson_pack','plan')),
 title TEXT NOT NULL CHECK(length(title)<=200),
 status TEXT NOT NULL CHECK(status IN ('draft','reviewed','archived')),
 generation TEXT NOT NULL CHECK(generation IN ('ai','template','manual')),
 payload_json TEXT NOT NULL CHECK(length(payload_json)<=60000),
 source_json TEXT,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS review81_wisaa_entities_operation_step ON review81_wisaa_entities(scope_id, operation_id, entity_type) WHERE operation_id IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_entities_scope_idx ON review81_wisaa_entities(scope_id, entity_type, updated_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_quota (
 scope_id TEXT NOT NULL,
 day TEXT NOT NULL,
 kind TEXT NOT NULL,
 used INTEGER NOT NULL CHECK(used>=0),
 PRIMARY KEY(scope_id, day, kind)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_live_sessions (
 id TEXT PRIMARY KEY NOT NULL,
 scope_id TEXT NOT NULL,
 owner_id TEXT NOT NULL,
 title TEXT NOT NULL,
 join_code TEXT NOT NULL UNIQUE,
 display_code TEXT NOT NULL UNIQUE,
 display_expires_at INTEGER NOT NULL,
 questions_json TEXT NOT NULL,
 current_index INTEGER NOT NULL DEFAULT 0,
 state TEXT NOT NULL CHECK(state IN ('lobby','live','ended')),
 revision INTEGER NOT NULL DEFAULT 1,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_live_participants (
 id TEXT PRIMARY KEY NOT NULL,
 session_id TEXT NOT NULL,
 display_name TEXT NOT NULL CHECK(length(display_name)<=60),
 token_hash TEXT NOT NULL UNIQUE,
 joined_at INTEGER NOT NULL,
 last_seen_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_live_participants_session ON review81_wisaa_live_participants(session_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_live_answers (
 session_id TEXT NOT NULL,
 participant_id TEXT NOT NULL,
 question_index INTEGER NOT NULL,
 answer INTEGER NOT NULL,
 is_correct INTEGER NOT NULL CHECK(is_correct IN (0,1)),
 answered_at INTEGER NOT NULL,
 PRIMARY KEY(session_id, participant_id, question_index)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_learners (
 id TEXT PRIMARY KEY NOT NULL,
 token_hash TEXT NOT NULL UNIQUE,
 claimed_by TEXT,
 created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_attempts (
 id TEXT PRIMARY KEY NOT NULL,
 learner_id TEXT NOT NULL,
 client_attempt_id TEXT NOT NULL,
 item_id TEXT NOT NULL,
 item_version TEXT NOT NULL,
 mode TEXT NOT NULL CHECK(mode IN ('practice','review','restricted')),
 assisted INTEGER NOT NULL CHECK(assisted IN (0,1)),
 response_json TEXT NOT NULL,
 earned REAL,
 max_points REAL NOT NULL,
 status TEXT NOT NULL,
 policy_version TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 UNIQUE(learner_id, client_attempt_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_attempts_learner ON review81_wisaa_attempts(learner_id, created_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_reviews (
 learner_id TEXT NOT NULL,
 item_id TEXT NOT NULL,
 skill_id TEXT,
 state TEXT NOT NULL CHECK(state IN ('needs_review','succeeded_with_help','independent')),
 due_at INTEGER NOT NULL,
 step INTEGER NOT NULL DEFAULT 0,
 note TEXT,
 last_attempt_id TEXT,
 history_json TEXT NOT NULL,
 updated_at INTEGER NOT NULL,
 PRIMARY KEY(learner_id, item_id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_restricted_sessions (
 learner_id TEXT NOT NULL,
 assessment_id TEXT NOT NULL,
 item_ids_json TEXT NOT NULL,
 ends_at INTEGER NOT NULL,
 submitted_at INTEGER,
 PRIMARY KEY(learner_id, assessment_id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_imports (
 id TEXT PRIMARY KEY NOT NULL,
 scope_id TEXT NOT NULL,
 owner_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('noor','forms_results','roster')),
 file_sha256 TEXT NOT NULL,
 mapping_json TEXT NOT NULL,
 summary_json TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 UNIQUE(scope_id, kind, file_sha256)
);
