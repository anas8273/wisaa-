-- Additive library revision history and revocable teacher-copy links.
-- No student records, scores, or submissions are stored in these tables.
CREATE TABLE IF NOT EXISTS wisaa_library_versions (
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
CREATE INDEX IF NOT EXISTS wisaa_library_versions_scope_idx ON wisaa_library_versions(scope_id, item_id, version);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS wisaa_library_shares (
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
CREATE INDEX IF NOT EXISTS wisaa_library_shares_owner_idx ON wisaa_library_shares(scope_id, owner_id, item_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS wisaa_library_shares_expiry_idx ON wisaa_library_shares(expires_at, revoked_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS wisaa_library_exam_type_idx ON wisaa_library_items(visibility, review_status, json_extract(CASE WHEN json_valid(payload_json) THEN payload_json ELSE '{}' END, '$.examType'), updated_at);
