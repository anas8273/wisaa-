-- Immutable, learner-scoped snapshots of permitted published practice questions.
-- The source version stays with every attempt. No school assessment records are written.
CREATE TABLE IF NOT EXISTS wisaa_learning_sources (
  id TEXT NOT NULL,
  learner_id TEXT NOT NULL,
  source_kind TEXT NOT NULL CHECK(source_kind IN ('catalog','community')),
  source_id TEXT NOT NULL,
  source_item_id TEXT NOT NULL,
  source_version TEXT NOT NULL,
  question_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(learner_id, id),
  UNIQUE(learner_id, source_kind, source_id, source_item_id, source_version)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS wisaa_learning_sources_learner ON wisaa_learning_sources(learner_id, created_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS wisaa_learners_account ON wisaa_learners(claimed_by, created_at);
