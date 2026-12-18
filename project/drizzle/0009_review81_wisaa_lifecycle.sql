-- Add Wisa phase-4 family links and school institutional lifecycle events tables to the private review namespace.
-- Wisa'a Phase-4 additive lifecycle schema (Migration 0014 / Review 0009).
-- Covers: R29 family digest links & notification preferences, and R45/R40 school institutional
-- lifecycle events (term rollover, director handover, member revocation, assessment rekey).
CREATE TABLE IF NOT EXISTS review81_wisaa_family_links (
 id TEXT PRIMARY KEY NOT NULL,
 scope_id TEXT NOT NULL,
 teacher_id TEXT NOT NULL,
 student_name TEXT NOT NULL CHECK(length(student_name)<=120),
 student_ref TEXT,
 code_hash TEXT NOT NULL UNIQUE,
 guardian_token_hash TEXT UNIQUE,
 prefs_json TEXT NOT NULL DEFAULT '{}' CHECK(length(prefs_json)<=4000),
 relationship_confirmed INTEGER NOT NULL CHECK(relationship_confirmed=1),
 expires_at INTEGER NOT NULL,
 claimed_at INTEGER,
 revoked_at INTEGER,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_family_links_scope_idx ON review81_wisaa_family_links(scope_id, teacher_id, updated_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_school_events (
 id TEXT PRIMARY KEY NOT NULL,
 scope_id TEXT NOT NULL,
 school_id TEXT NOT NULL,
 actor_id TEXT NOT NULL,
 event_type TEXT NOT NULL CHECK(event_type IN ('term_rollover','director_handover','member_revoked','assessment_rekey')),
 term_label TEXT,
 payload_json TEXT NOT NULL CHECK(length(payload_json)<=100000),
 created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_school_events_idx ON review81_wisaa_school_events(school_id, created_at);
