-- Add public suggestions and voting tables to the private review namespace.
CREATE TABLE IF NOT EXISTS review81_nafs_site_suggestions (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  detail TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('student','teacher','school','uiux','content','print')),
  role TEXT NOT NULL CHECK(role IN ('student','teacher','principal','parent','visitor')),
  author_label TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'reviewing' CHECK(status IN ('reviewing','planned','in_progress','shipped','archived')),
  admin_reply TEXT NOT NULL DEFAULT '',
  votes_count INTEGER NOT NULL DEFAULT 1,
  voter_hash TEXT NOT NULL,
  request_id TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_nafs_site_suggestions_board ON review81_nafs_site_suggestions (status, votes_count DESC, created_at DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_nafs_site_suggestions_category ON review81_nafs_site_suggestions (category, created_at DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_nafs_site_suggestion_votes (
  suggestion_id TEXT NOT NULL,
  voter_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (suggestion_id, voter_hash),
  FOREIGN KEY (suggestion_id) REFERENCES review81_nafs_site_suggestions(id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_nafs_site_suggestion_votes_voter ON review81_nafs_site_suggestion_votes (voter_hash);
