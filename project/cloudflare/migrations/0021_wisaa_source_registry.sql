-- Teacher-owned, versioned text references. No remote fetching or model training.
CREATE TABLE IF NOT EXISTS wisaa_sources (
 id TEXT PRIMARY KEY NOT NULL,
 scope_id TEXT NOT NULL,
 owner_id TEXT NOT NULL,
 current_version INTEGER NOT NULL CHECK(current_version >= 1),
 status TEXT NOT NULL CHECK(status IN ('pending','approved','revoked')),
 revoked_at INTEGER,
 revoke_reason TEXT,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS wisaa_sources_owner_idx ON wisaa_sources(scope_id,owner_id,updated_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS wisaa_source_versions (
 source_id TEXT NOT NULL,
 version INTEGER NOT NULL CHECK(version >= 1),
 title TEXT NOT NULL,
 kind TEXT NOT NULL,
 source_url TEXT NOT NULL DEFAULT '',
 published_on TEXT NOT NULL DEFAULT '',
 rights_kind TEXT NOT NULL,
 rights_note TEXT NOT NULL,
 grant_expires_at INTEGER,
 text_body TEXT NOT NULL CHECK(length(text_body) <= 40000),
 text_hash TEXT NOT NULL,
 snapshot_hash TEXT NOT NULL,
 chunks_json TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 PRIMARY KEY(source_id,version)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS wisaa_source_reviews (
 source_id TEXT NOT NULL,
 version INTEGER NOT NULL,
 reviewer_id TEXT NOT NULL,
 review_note TEXT NOT NULL,
 reviewed_at INTEGER NOT NULL,
 PRIMARY KEY(source_id,version)
);
