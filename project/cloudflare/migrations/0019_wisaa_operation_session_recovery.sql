-- Single-use, teacher-issued recovery only. Never identify ownership by a name.
-- Does not reset attempts, submitted answers, assigned forms, or examination time.
CREATE TABLE IF NOT EXISTS wisaa_exam_recovery (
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
CREATE TABLE IF NOT EXISTS wisaa_exam_recovery_attempts (
 assessment_id TEXT NOT NULL,
 requester_hash TEXT NOT NULL,
 window_start INTEGER NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(assessment_id,requester_hash,window_start)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS wisaa_exam_recovery_expiry_idx ON wisaa_exam_recovery(expires_at);
