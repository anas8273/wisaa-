-- Production (unprefixed) D1 migration generated from cloudflare/published81/plans-schema.sql
CREATE TABLE IF NOT EXISTS classroom_plans (
  scope_type TEXT NOT NULL CHECK (scope_type IN ('school','family')),
  scope_id TEXT NOT NULL,
  starts_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK (expires_at > starts_at),
  seats INTEGER NOT NULL CHECK (seats BETWEEN 1 AND 200),
  revision INTEGER NOT NULL CHECK (revision >= 1),
  cancel_at INTEGER,
  PRIMARY KEY (scope_type, scope_id)
);

CREATE TABLE IF NOT EXISTS classroom_plan_events (
  id TEXT PRIMARY KEY NOT NULL,
  actor_id TEXT NOT NULL REFERENCES classroom_teachers(id),
  request_id TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  scope_type TEXT NOT NULL CHECK (scope_type IN ('school','family')),
  scope_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  starts_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  seats INTEGER NOT NULL,
  cancel_at INTEGER,
  created_at INTEGER NOT NULL,
  UNIQUE (actor_id, request_id),
  UNIQUE (scope_type, scope_id, revision)
);
