-- Add durable forms idempotency jobs, persistent OAuth grant revocations, and zero-PII growth aggregates.
-- Wave 2 Durable Forms Idempotency Ledger, Persistent OAuth Grant Revocations & Zero-PII Growth Funnel (F01..F07, G06)
CREATE TABLE IF NOT EXISTS review81_wisaa_forms_jobs (
  scope_id TEXT NOT NULL,
  teacher_id TEXT NOT NULL,
  exam_id TEXT NOT NULL,
  revision_hash TEXT NOT NULL,
  channel TEXT NOT NULL,
  intent TEXT NOT NULL,
  status TEXT NOT NULL,
  provider_form_id TEXT,
  edit_url TEXT,
  duplicate_url TEXT,
  respondent_url TEXT,
  progress_json TEXT,
  receipt_json TEXT,
  last_error TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (scope_id, teacher_id, exam_id, revision_hash, channel, intent)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_wisaa_forms_jobs_owner
  ON review81_wisaa_forms_jobs (scope_id, teacher_id, updated_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_wisaa_forms_jobs_provider
  ON review81_wisaa_forms_jobs (scope_id, teacher_id, provider_form_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_forms_revoked_grants (
  token_hash TEXT PRIMARY KEY,
  revoked_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_growth_aggregates (
  day_key TEXT NOT NULL,
  milestone TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day_key, milestone)
);
