-- Add Wisa phase-2 library, teacher tools, assessments, Forms, language, writing and offline sync tables to the private review namespace.
-- Wisa'a Phase-2 additive schema (Migration 0013 / Review 0008).
-- Covers: community library & independent copies, full teacher tools (prep, attendance,
-- behavior incidents vs referrals, performance portfolio), persistent 25-type question bank,
-- saved multi-form assessments/assignments/submissions, Forms templates, Language Lab progress
-- & rounds, multi-stage Writing Coach drafts, and offline sync audit.
CREATE TABLE IF NOT EXISTS review81_wisaa_library_items (
 id TEXT PRIMARY KEY NOT NULL,
 scope_id TEXT NOT NULL,
 owner_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('form','collection','lesson')),
 visibility TEXT NOT NULL CHECK(visibility IN ('private','school','community')),
 review_status TEXT NOT NULL DEFAULT 'draft' CHECK(review_status IN ('draft','pending_review','published','flagged')),
 title TEXT NOT NULL CHECK(length(title)<=200),
 subject TEXT,
 grade TEXT,
 source_item_id TEXT,
 source_version INTEGER,
 version INTEGER NOT NULL DEFAULT 1 CHECK(version>=1),
 rights_note TEXT NOT NULL DEFAULT 'إعداد المعلم — خالٍ من بيانات الطلاب',
 payload_json TEXT NOT NULL CHECK(length(payload_json)<=200000),
 flags_count INTEGER NOT NULL DEFAULT 0,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_library_vis_idx ON review81_wisaa_library_items(visibility, review_status, updated_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_library_scope_idx ON review81_wisaa_library_items(scope_id, updated_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_teacher_records (
 id TEXT PRIMARY KEY NOT NULL,
 scope_id TEXT NOT NULL,
 owner_id TEXT NOT NULL,
 record_type TEXT NOT NULL CHECK(record_type IN ('lesson_prep','followup','attendance','behavior_incident','behavior_referral','performance_evidence')),
 title TEXT NOT NULL CHECK(length(title)<=200),
 class_name TEXT,
 student_ref TEXT,
 occurred_on TEXT,
 status TEXT NOT NULL DEFAULT 'active',
 qr_url TEXT,
 payload_json TEXT NOT NULL CHECK(length(payload_json)<=100000),
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_teacher_records_scope_idx ON review81_wisaa_teacher_records(scope_id, record_type, occurred_on);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_bank_questions (
 id TEXT PRIMARY KEY NOT NULL,
 scope_id TEXT NOT NULL,
 owner_id TEXT NOT NULL,
 track_id TEXT NOT NULL DEFAULT 'general-ed',
 qtype TEXT NOT NULL,
 subject TEXT,
 grade TEXT,
 skill_id TEXT,
 difficulty TEXT DEFAULT 'medium',
 source_type TEXT NOT NULL DEFAULT 'teacher_authored',
 review_status TEXT NOT NULL DEFAULT 'draft',
 version INTEGER NOT NULL DEFAULT 1,
 payload_json TEXT NOT NULL CHECK(length(payload_json)<=60000),
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_bank_scope_idx ON review81_wisaa_bank_questions(scope_id, track_id, qtype);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_saved_assessments (
 id TEXT PRIMARY KEY NOT NULL,
 scope_id TEXT NOT NULL,
 owner_id TEXT NOT NULL,
 title TEXT NOT NULL CHECK(length(title)<=200),
 track_id TEXT NOT NULL DEFAULT 'general-ed',
 share_code TEXT UNIQUE,
 policy_json TEXT NOT NULL,
 forms_json TEXT NOT NULL CHECK(length(forms_json)<=400000),
 version INTEGER NOT NULL DEFAULT 1,
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','assigned','closed')),
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_assessments_scope_idx ON review81_wisaa_saved_assessments(scope_id, updated_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_assessment_submissions (
 id TEXT PRIMARY KEY NOT NULL,
 assessment_id TEXT NOT NULL,
 scope_id TEXT NOT NULL,
 student_name TEXT NOT NULL CHECK(length(student_name)<=120),
 student_ref TEXT,
 form_code TEXT NOT NULL,
 answers_json TEXT NOT NULL CHECK(length(answers_json)<=100000),
 earned REAL,
 max_points REAL NOT NULL,
 pending_manual INTEGER NOT NULL DEFAULT 0,
 submitted_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_submissions_asm_idx ON review81_wisaa_assessment_submissions(assessment_id, scope_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_forms_templates (
 id TEXT PRIMARY KEY NOT NULL,
 scope_id TEXT NOT NULL,
 owner_id TEXT NOT NULL,
 title TEXT NOT NULL CHECK(length(title)<=200),
 subject TEXT,
 grade TEXT,
 duplicate_url TEXT NOT NULL,
 visibility TEXT NOT NULL DEFAULT 'school' CHECK(visibility IN ('private','school','community')),
 review_status TEXT NOT NULL DEFAULT 'draft' CHECK(review_status IN ('draft','pending_review','published','flagged')),
 question_map_json TEXT NOT NULL CHECK(length(question_map_json)<=120000),
 version INTEGER NOT NULL DEFAULT 1,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_forms_tpl_vis_idx ON review81_wisaa_forms_templates(visibility, review_status, updated_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_language_progress (
 learner_id TEXT NOT NULL,
 item_key TEXT NOT NULL,
 book_id TEXT,
 unit_id TEXT,
 viewed_at INTEGER,
 listened_at INTEGER,
 completed_at INTEGER,
 mastery_state TEXT NOT NULL DEFAULT 'viewed' CHECK(mastery_state IN ('viewed','listened','completed','independent_mastery')),
 score REAL,
 max_score REAL,
 updated_at INTEGER NOT NULL,
 PRIMARY KEY(learner_id, item_key)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_writing_drafts (
 id TEXT PRIMARY KEY NOT NULL,
 learner_id TEXT NOT NULL,
 lang TEXT NOT NULL CHECK(lang IN ('ar','en')),
 prompt_title TEXT NOT NULL CHECK(length(prompt_title)<=200),
 stage TEXT NOT NULL CHECK(stage IN ('understand','outline','draft','feedback','revision','submitted')),
 current_text TEXT NOT NULL CHECK(length(current_text)<=30000),
 revisions_json TEXT NOT NULL CHECK(length(revisions_json)<=150000),
 feedback_json TEXT,
 updated_at INTEGER NOT NULL,
 created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_writing_learner_idx ON review81_wisaa_writing_drafts(learner_id, updated_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_offline_sync (
 scope_id TEXT NOT NULL,
 owner_id TEXT NOT NULL,
 client_sync_id TEXT NOT NULL,
 kind TEXT NOT NULL,
 applied_at INTEGER NOT NULL,
 result_json TEXT NOT NULL,
 PRIMARY KEY(scope_id, owner_id, client_sync_id)
);
