-- Production (unprefixed) D1 migration generated from cloudflare/published81/family-schema.sql
-- Additive family access schema. No student names, email addresses, or invitation secrets are retained here.
CREATE TABLE IF NOT EXISTS classroom_family_links (
 id TEXT PRIMARY KEY,
 student_id TEXT NOT NULL REFERENCES classroom_students(id),
 teacher_id TEXT NOT NULL REFERENCES classroom_teachers(id),
 recipient_hash TEXT NOT NULL,
 invitation_hash TEXT NOT NULL UNIQUE,
 guardian_id TEXT REFERENCES classroom_teachers(id),
 confirmed_at INTEGER NOT NULL,
 invite_expires_at INTEGER NOT NULL,
 claimed_at INTEGER,
 access_expires_at INTEGER,
 revoked_at INTEGER
);

CREATE INDEX IF NOT EXISTS classroom_family_link_teacher ON classroom_family_links(teacher_id,student_id,confirmed_at);

CREATE INDEX IF NOT EXISTS classroom_family_link_guardian ON classroom_family_links(guardian_id,claimed_at,id);

CREATE TABLE IF NOT EXISTS classroom_family_preferences (
 guardian_id TEXT PRIMARY KEY REFERENCES classroom_teachers(id),
 due_alerts INTEGER NOT NULL CHECK(due_alerts IN (0,1))
);
