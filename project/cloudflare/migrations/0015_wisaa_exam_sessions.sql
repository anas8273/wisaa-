-- Wisa'a v6 additive schema (Migration 0015).
-- Covers: server-authoritative exam timer sessions, render jobs ledger,
-- and composite-key external result links.
CREATE TABLE IF NOT EXISTS wisaa_exam_sessions (
 assessment_id TEXT NOT NULL,
 student_key TEXT NOT NULL,
 student_name TEXT NOT NULL,
 student_ref TEXT,
 form_code TEXT NOT NULL,
 started_at INTEGER NOT NULL,
 ends_at INTEGER NOT NULL,
 extra_minutes INTEGER NOT NULL DEFAULT 0,
 submitted_at INTEGER,
 last_draft_json TEXT,
 late_payload_json TEXT,
 PRIMARY KEY(assessment_id, student_key)
);
CREATE INDEX IF NOT EXISTS wisaa_exam_sessions_asm_idx ON wisaa_exam_sessions(assessment_id, started_at);

CREATE TABLE IF NOT EXISTS wisaa_render_jobs (
 render_job_id TEXT PRIMARY KEY,
 scope_id TEXT NOT NULL,
 content_version_id TEXT NOT NULL,
 template TEXT NOT NULL,
 format TEXT NOT NULL,
 beneficiary TEXT NOT NULL,
 lang TEXT NOT NULL,
 settings_json TEXT NOT NULL,
 sha256 TEXT,
 created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS wisaa_render_jobs_scope_idx ON wisaa_render_jobs(scope_id, content_version_id, created_at);

CREATE TABLE IF NOT EXISTS wisaa_external_result_links (
 school_scope TEXT NOT NULL,
 channel TEXT NOT NULL,
 external_form_id TEXT NOT NULL,
 response_id TEXT NOT NULL,
 content_version_id TEXT NOT NULL,
 student_id TEXT NOT NULL,
 submission_id TEXT NOT NULL,
 source_updated_at INTEGER NOT NULL,
 payload_hash TEXT NOT NULL,
 PRIMARY KEY(school_scope, channel, external_form_id, response_id)
);
CREATE INDEX IF NOT EXISTS wisaa_ext_links_sub_idx ON wisaa_external_result_links(school_scope, submission_id);
