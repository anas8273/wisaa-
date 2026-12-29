-- Add scoped exam credentials and durable generation operations.
-- Additive ownership credentials and durable content-generation operation results.
-- Existing exam sessions are retained; sessions without a credential cannot be
-- reclaimed using a name/reference. They need an explicit teacher recovery flow.
CREATE TABLE IF NOT EXISTS review81_wisaa_exam_access (
 assessment_id TEXT NOT NULL,
 student_key TEXT NOT NULL,
 token_hash TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,
 PRIMARY KEY(assessment_id, student_key),
 UNIQUE(assessment_id, token_hash)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_content_operations (
 scope_id TEXT NOT NULL,
 operation_id TEXT NOT NULL,
 input_hash TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('running','completed','failed')),
 result_json TEXT,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 PRIMARY KEY(scope_id, operation_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_content_operations_updated_idx ON review81_wisaa_content_operations(updated_at);
