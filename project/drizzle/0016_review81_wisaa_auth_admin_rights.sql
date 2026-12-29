-- Add multi-channel auth, reviewer delegations, admin governance, archive rights, and library media tables.
-- Wisa'a Wave 2A additive migration: multi-channel auth, verified identity linking,
-- single-use account recovery, scoped expiring reviewer delegations, platform admin
-- governance (feature flags, user blocks, redacted audit logs), archive rights overlay,
-- and separated library media storage (W05).
CREATE TABLE IF NOT EXISTS review81_wisaa_auth_credentials (
 teacher_id TEXT PRIMARY KEY NOT NULL,
 username_norm TEXT UNIQUE,
 email_norm TEXT UNIQUE,
 password_salt TEXT NOT NULL,
 password_hash TEXT NOT NULL,
 password_algo TEXT NOT NULL DEFAULT 'pbkdf2_sha256_100k',
 failed_attempts INTEGER NOT NULL DEFAULT 0 CHECK(failed_attempts>=0),
 locked_until INTEGER,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_auth_identities (
 id TEXT PRIMARY KEY NOT NULL,
 teacher_id TEXT NOT NULL,
 provider TEXT NOT NULL CHECK(provider IN ('google','password','apple','microsoft','sso')),
 provider_sub TEXT NOT NULL,
 email_norm TEXT,
 verified_at INTEGER NOT NULL,
 linked_at INTEGER NOT NULL,
 UNIQUE(provider, provider_sub)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_auth_identities_teacher_idx ON review81_wisaa_auth_identities(teacher_id, provider);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_account_recovery_tokens (
 token_hash TEXT PRIMARY KEY NOT NULL,
 teacher_id TEXT NOT NULL,
 purpose TEXT NOT NULL CHECK(purpose IN ('password_reset','account_recovery','link_verify')),
 challenge_meta TEXT,
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,
 consumed_at INTEGER,
 requester_hash TEXT
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_recovery_teacher_idx ON review81_wisaa_account_recovery_tokens(teacher_id, purpose, expires_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_review_delegations (
 id TEXT PRIMARY KEY NOT NULL,
 assessment_id TEXT NOT NULL,
 scope_id TEXT NOT NULL,
 owner_id TEXT NOT NULL,
 delegate_teacher_id TEXT NOT NULL,
 token_hash TEXT NOT NULL UNIQUE,
 role TEXT NOT NULL DEFAULT 'sme_reviewer',
 expires_at INTEGER NOT NULL,
 revoked_at INTEGER,
 decision_json TEXT,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_delegations_asm_idx ON review81_wisaa_review_delegations(assessment_id, scope_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_delegations_delegate_idx ON review81_wisaa_review_delegations(delegate_teacher_id, expires_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_feature_flags (
 flag_key TEXT PRIMARY KEY NOT NULL,
 enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
 config_json TEXT NOT NULL DEFAULT '{}' CHECK(length(config_json)<=16000),
 updated_by TEXT,
 updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_user_blocks (
 teacher_id TEXT PRIMARY KEY NOT NULL,
 reason TEXT NOT NULL CHECK(length(reason)<=500),
 blocked_by TEXT NOT NULL,
 blocked_at INTEGER NOT NULL,
 unblocked_at INTEGER
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_admin_audit_logs (
 id TEXT PRIMARY KEY NOT NULL,
 actor_id TEXT NOT NULL,
 action TEXT NOT NULL,
 target_type TEXT NOT NULL,
 target_id TEXT,
 summary_ar TEXT NOT NULL CHECK(length(summary_ar)<=400),
 meta_json TEXT NOT NULL DEFAULT '{}' CHECK(length(meta_json)<=16000),
 trace_id TEXT NOT NULL,
 created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_admin_audit_idx ON review81_wisaa_admin_audit_logs(created_at DESC, action);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_archive_rights (
 id TEXT PRIMARY KEY NOT NULL,
 resource_id TEXT,
 url_hash TEXT,
 content_hash TEXT,
 denied_json TEXT NOT NULL DEFAULT '[]' CHECK(length(denied_json)<=2000),
 revoked INTEGER NOT NULL DEFAULT 0 CHECK(revoked IN (0,1)),
 reason TEXT NOT NULL DEFAULT '' CHECK(length(reason)<=400),
 actor_id TEXT NOT NULL,
 updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_archive_rights_res_idx ON review81_wisaa_archive_rights(resource_id, updated_at DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_library_media (
 item_id TEXT NOT NULL,
 scope_id TEXT NOT NULL,
 owner_id TEXT NOT NULL,
 digest TEXT NOT NULL CHECK(length(digest)=64),
 src TEXT NOT NULL CHECK(length(src)<=1048576),
 PRIMARY KEY(item_id, digest)
);
