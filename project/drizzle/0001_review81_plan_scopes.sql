-- Add plan, school and family tables to the private review namespace.
CREATE TABLE IF NOT EXISTS review81_classroom_plans (
  scope_type TEXT NOT NULL CHECK (scope_type IN ('school','family')),
  scope_id TEXT NOT NULL,
  starts_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK (expires_at > starts_at),
  seats INTEGER NOT NULL CHECK (seats BETWEEN 1 AND 200),
  revision INTEGER NOT NULL CHECK (revision >= 1),
  cancel_at INTEGER,
  PRIMARY KEY (scope_type, scope_id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_classroom_plan_events (
  id TEXT PRIMARY KEY NOT NULL,
  actor_id TEXT NOT NULL REFERENCES review81_classroom_teachers(id),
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
--> statement-breakpoint
-- Additive family access schema. No student names, email addresses, or invitation secrets are retained here.
CREATE TABLE IF NOT EXISTS review81_classroom_family_links (
 id TEXT PRIMARY KEY,
 student_id TEXT NOT NULL REFERENCES review81_classroom_students(id),
 teacher_id TEXT NOT NULL REFERENCES review81_classroom_teachers(id),
 recipient_hash TEXT NOT NULL,
 invitation_hash TEXT NOT NULL UNIQUE,
 guardian_id TEXT REFERENCES review81_classroom_teachers(id),
 confirmed_at INTEGER NOT NULL,
 invite_expires_at INTEGER NOT NULL,
 claimed_at INTEGER,
 access_expires_at INTEGER,
 revoked_at INTEGER
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_classroom_family_link_teacher ON review81_classroom_family_links(teacher_id,student_id,confirmed_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_classroom_family_link_guardian ON review81_classroom_family_links(guardian_id,claimed_at,id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_classroom_family_preferences (
 guardian_id TEXT PRIMARY KEY REFERENCES review81_classroom_teachers(id),
 due_alerts INTEGER NOT NULL CHECK(due_alerts IN (0,1))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_nafs_school_assessment_period ON review81_nafs_school_assignments(school_id, created_at DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_nafs_school_tasks (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL REFERENCES review81_nafs_schools(id),
  assignee_id TEXT NOT NULL REFERENCES review81_classroom_teachers(id),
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
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_nafs_school_tasks_due ON review81_nafs_school_tasks(school_id, due_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_nafs_school_events_history ON review81_nafs_school_audit(school_id, created_at DESC);
