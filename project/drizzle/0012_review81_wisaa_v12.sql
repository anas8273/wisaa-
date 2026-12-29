-- Add version-pinned student resource bundles and teacher-reviewed source references.
-- Additive capability snapshots for multi-resource student bundles.
-- Teacher-copy links in 0017 remain a separate audience and API.
CREATE TABLE IF NOT EXISTS review81_wisaa_library_bundles (
 id TEXT PRIMARY KEY NOT NULL,
 item_id TEXT NOT NULL,
 item_version INTEGER NOT NULL CHECK(item_version >= 1),
 scope_id TEXT NOT NULL,
 owner_id TEXT NOT NULL,
 token_hash TEXT NOT NULL UNIQUE,
 manifest_json TEXT NOT NULL CHECK(length(manifest_json) <= 400000),
 expires_at INTEGER NOT NULL,
 revoked_at INTEGER,
 created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_library_bundles_owner_idx ON review81_wisaa_library_bundles(scope_id,owner_id,item_id,created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_library_bundles_expiry_idx ON review81_wisaa_library_bundles(expires_at,revoked_at);
--> statement-breakpoint
-- Teacher-owned, versioned text references. No remote fetching or model training.
CREATE TABLE IF NOT EXISTS review81_wisaa_sources (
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
CREATE INDEX IF NOT EXISTS review81_wisaa_sources_owner_idx ON review81_wisaa_sources(scope_id,owner_id,updated_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_source_versions (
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
CREATE TABLE IF NOT EXISTS review81_wisaa_source_reviews (
 source_id TEXT NOT NULL,
 version INTEGER NOT NULL,
 reviewer_id TEXT NOT NULL,
 review_note TEXT NOT NULL,
 reviewed_at INTEGER NOT NULL,
 PRIMARY KEY(source_id,version)
);
