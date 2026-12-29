-- Additive capability snapshots for multi-resource student bundles.
-- Teacher-copy links in 0017 remain a separate audience and API.
CREATE TABLE IF NOT EXISTS wisaa_library_bundles (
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
CREATE INDEX IF NOT EXISTS wisaa_library_bundles_owner_idx ON wisaa_library_bundles(scope_id,owner_id,item_id,created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS wisaa_library_bundles_expiry_idx ON wisaa_library_bundles(expires_at,revoked_at);
