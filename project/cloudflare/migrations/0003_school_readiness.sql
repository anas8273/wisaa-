-- Production (unprefixed) D1 migration generated from cloudflare/published81/school-readiness.sql
CREATE INDEX IF NOT EXISTS nafs_school_assessment_period ON nafs_school_assignments(school_id, created_at DESC);

CREATE TABLE IF NOT EXISTS nafs_school_tasks (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES nafs_schools(id),
  assignee_id TEXT NOT NULL REFERENCES classroom_teachers(id),
  grade TEXT NOT NULL,
  subject TEXT NOT NULL,
  domain TEXT NOT NULL,
  skill TEXT NOT NULL,
  baseline_correct INTEGER NOT NULL,
  baseline_opportunities INTEGER NOT NULL,
  baseline_days INTEGER NOT NULL CHECK(baseline_days IN (30,90,180)),
  action TEXT NOT NULL,
  due_at INTEGER NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('planned', 'in_progress', 'done')),
  evidence_correct INTEGER,
  evidence_opportunities INTEGER,
  evidence_learners INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS nafs_school_tasks_due ON nafs_school_tasks(school_id, due_at);

CREATE INDEX IF NOT EXISTS nafs_school_events_history ON nafs_school_audit(school_id, created_at DESC);
