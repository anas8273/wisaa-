-- New empty owner-private review database. Schema only; no production rows or secrets.
-- Preserved metadata SHA256: 38648c02080d6294f041af42a35c46d43f48be78a83b392d215554293e01b33a
CREATE TABLE review81_classroom_access (email TEXT PRIMARY KEY, expires_at INTEGER NOT NULL, granted_by TEXT NOT NULL, updated_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE review81_classroom_access_events (id TEXT PRIMARY KEY, email TEXT NOT NULL, actor_id TEXT NOT NULL REFERENCES review81_classroom_teachers(id), previous_expires_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE review81_classroom_activity_completions (
 student_id TEXT NOT NULL REFERENCES review81_classroom_students(id), activity_id TEXT NOT NULL, mode TEXT NOT NULL,
 assisted INTEGER NOT NULL, completed_at INTEGER NOT NULL, PRIMARY KEY(student_id,activity_id)
);
--> statement-breakpoint
CREATE TABLE review81_classroom_ai_calls (id TEXT PRIMARY KEY, teacher_id TEXT NOT NULL REFERENCES review81_classroom_teachers(id), day TEXT NOT NULL, created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE review81_classroom_ai_jobs (cache_key TEXT PRIMARY KEY, teacher_id TEXT NOT NULL REFERENCES review81_classroom_teachers(id), lease TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('working','complete')), response_json TEXT, expires_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE review81_classroom_assignment_entry (assignment_id TEXT PRIMARY KEY REFERENCES review81_classroom_assignments(id) ON DELETE CASCADE, join_mode TEXT NOT NULL CHECK(join_mode IN ('name','code')));
--> statement-breakpoint
CREATE TABLE review81_classroom_assignment_requests (teacher_id TEXT NOT NULL, request_id TEXT NOT NULL, assignment_id TEXT NOT NULL UNIQUE REFERENCES review81_classroom_assignments(id) ON DELETE CASCADE, PRIMARY KEY (teacher_id, request_id));
--> statement-breakpoint
CREATE TABLE review81_classroom_assignments (
 id TEXT PRIMARY KEY, teacher_id TEXT NOT NULL REFERENCES review81_classroom_teachers(id), share_code TEXT NOT NULL UNIQUE,
 title TEXT NOT NULL, class_name TEXT NOT NULL, grade TEXT NOT NULL, subject TEXT NOT NULL, kind TEXT NOT NULL,
 snapshot TEXT NOT NULL, due_at INTEGER, closed INTEGER NOT NULL DEFAULT 0, archived INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE review81_classroom_followups (child_assignment_id TEXT PRIMARY KEY REFERENCES review81_classroom_assignments(id),source_assignment_id TEXT NOT NULL REFERENCES review81_classroom_assignments(id),teacher_id TEXT NOT NULL REFERENCES review81_classroom_teachers(id),scope_student_id TEXT REFERENCES review81_classroom_students(id),stage TEXT NOT NULL CHECK(stage IN ('support','check')),selected_skills TEXT NOT NULL,mapping_json TEXT NOT NULL,created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE review81_classroom_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE review81_classroom_oauth (state_hash TEXT PRIMARY KEY, browser_hash TEXT NOT NULL, nonce TEXT NOT NULL, verifier TEXT NOT NULL, expires_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE review81_classroom_practice_evidence (student_id TEXT PRIMARY KEY REFERENCES review81_classroom_students(id),opened_at INTEGER NOT NULL,completed_at INTEGER);
--> statement-breakpoint
CREATE TABLE review81_classroom_report_shares (
 id TEXT PRIMARY KEY, assignment_id TEXT NOT NULL REFERENCES review81_classroom_assignments(id),
 teacher_id TEXT NOT NULL REFERENCES review81_classroom_teachers(id), token_hash TEXT NOT NULL UNIQUE,
 student_id TEXT REFERENCES review81_classroom_students(id), include_name INTEGER NOT NULL DEFAULT 0,
 snapshot TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, revoked_at INTEGER
);
--> statement-breakpoint
CREATE TABLE review81_classroom_sessions (token_hash TEXT PRIMARY KEY, teacher_id TEXT NOT NULL REFERENCES review81_classroom_teachers(id), csrf TEXT NOT NULL, expires_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE review81_classroom_student_sessions (token_hash TEXT PRIMARY KEY, student_id TEXT NOT NULL REFERENCES review81_classroom_students(id), csrf TEXT NOT NULL, expires_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE review81_classroom_students (
 id TEXT PRIMARY KEY, assignment_id TEXT NOT NULL REFERENCES review81_classroom_assignments(id), name TEXT NOT NULL,
 code_hash TEXT NOT NULL, UNIQUE(assignment_id,code_hash)
);
--> statement-breakpoint
CREATE TABLE review81_classroom_submissions (
 student_id TEXT PRIMARY KEY REFERENCES review81_classroom_students(id), answers TEXT NOT NULL, score INTEGER NOT NULL,
 total INTEGER NOT NULL, assisted INTEGER NOT NULL, submitted_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE review81_classroom_subscription_requests (teacher_id TEXT PRIMARY KEY REFERENCES review81_classroom_teachers(id), requested_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE review81_classroom_teachers (
 id TEXT PRIMARY KEY, google_sub TEXT NOT NULL UNIQUE, email TEXT NOT NULL,
 name TEXT NOT NULL DEFAULT '', school TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE review81_classroom_trial_tests (teacher_id TEXT PRIMARY KEY REFERENCES review81_classroom_teachers(id), assignment_id TEXT NOT NULL UNIQUE REFERENCES review81_classroom_assignments(id), created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE review81_nafs_school_assignments(assignment_id TEXT PRIMARY KEY REFERENCES review81_classroom_assignments(id),school_id TEXT NOT NULL REFERENCES review81_nafs_schools(id),shared_by TEXT NOT NULL REFERENCES review81_classroom_teachers(id),created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE review81_nafs_school_audit(id TEXT PRIMARY KEY,school_id TEXT NOT NULL REFERENCES review81_nafs_schools(id),actor_id TEXT NOT NULL,action TEXT NOT NULL,target_id TEXT,created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE review81_nafs_school_invites(id TEXT PRIMARY KEY,school_id TEXT NOT NULL REFERENCES review81_nafs_schools(id),email TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('principal','teacher')),created_by TEXT NOT NULL,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,accepted_at INTEGER,accepted_by TEXT,acceptance_nonce TEXT,revoked_at INTEGER);
--> statement-breakpoint
CREATE TABLE review81_nafs_school_members(teacher_id TEXT PRIMARY KEY REFERENCES review81_classroom_teachers(id),school_id TEXT NOT NULL REFERENCES review81_nafs_schools(id),role TEXT NOT NULL CHECK(role IN ('principal','teacher')),active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),consented_at INTEGER NOT NULL,auto_share INTEGER NOT NULL DEFAULT 1 CHECK(auto_share IN (0,1)));
--> statement-breakpoint
CREATE TABLE review81_nafs_schools(id TEXT PRIMARY KEY,name TEXT NOT NULL,created_by TEXT NOT NULL,created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE review81_nafs_site_presence(visitor_key TEXT PRIMARY KEY,last_seen INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE review81_nafs_stats_aggregate(name TEXT PRIMARY KEY,value INTEGER NOT NULL CHECK(value>=0));
--> statement-breakpoint
CREATE TABLE `review81_site_operation_keys` (
	`event_key` text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
CREATE TABLE `review81_site_operation_limits` (
	`bucket_key` text PRIMARY KEY NOT NULL,
	`count` integer DEFAULT 0 NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `review81_site_operation_totals` (
	`kind` text PRIMARY KEY NOT NULL,
	`total` integer DEFAULT 0 NOT NULL,
	`started_at` integer,
	`updated_at` integer
);
--> statement-breakpoint
CREATE TABLE `review81_site_users` (
	`user_key` text PRIMARY KEY NOT NULL,
	`first_seen_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `review81_site_visitors` (
	`visitor_key` text PRIMARY KEY NOT NULL,
	`first_seen_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX review81_classroom_access_events_email ON review81_classroom_access_events(email,created_at);
--> statement-breakpoint
CREATE INDEX review81_classroom_ai_calls_day ON review81_classroom_ai_calls(day,teacher_id);
--> statement-breakpoint
CREATE INDEX review81_classroom_assignments_owner ON review81_classroom_assignments(teacher_id,created_at);
--> statement-breakpoint
CREATE INDEX review81_classroom_followups_source ON review81_classroom_followups(source_assignment_id,teacher_id,created_at);
--> statement-breakpoint
CREATE INDEX review81_classroom_limits_expiry ON review81_classroom_limits(expires_at);
--> statement-breakpoint
CREATE INDEX review81_classroom_oauth_expiry ON review81_classroom_oauth(expires_at);
--> statement-breakpoint
CREATE INDEX review81_classroom_report_shares_assignment ON review81_classroom_report_shares(assignment_id,created_at);
--> statement-breakpoint
CREATE INDEX review81_classroom_sessions_expiry ON review81_classroom_sessions(expires_at);
--> statement-breakpoint
CREATE INDEX review81_classroom_student_sessions_expiry ON review81_classroom_student_sessions(expires_at);
--> statement-breakpoint
CREATE INDEX review81_classroom_student_sessions_student ON review81_classroom_student_sessions(student_id);
--> statement-breakpoint
CREATE INDEX review81_classroom_teachers_email ON review81_classroom_teachers(email,created_at);
--> statement-breakpoint
CREATE INDEX nafs_assignments_school ON review81_nafs_school_assignments(school_id,assignment_id);
--> statement-breakpoint
CREATE INDEX nafs_invites_email ON review81_nafs_school_invites(email,expires_at);
--> statement-breakpoint
CREATE INDEX nafs_members_school ON review81_nafs_school_members(school_id,active,role);
--> statement-breakpoint
CREATE INDEX review81_nafs_school_assignments_owner ON review81_nafs_school_assignments(shared_by,school_id);
--> statement-breakpoint
CREATE INDEX review81_nafs_school_invites_issuer ON review81_nafs_school_invites(school_id,created_by,revoked_at);
--> statement-breakpoint
CREATE INDEX review81_nafs_site_presence_seen ON review81_nafs_site_presence(last_seen);
--> statement-breakpoint
CREATE INDEX `review81_site_operation_limits_expiry` ON `review81_site_operation_limits` (`expires_at`);
--> statement-breakpoint
CREATE INDEX `review81_site_users_first_seen` ON `review81_site_users` (`first_seen_at`);
--> statement-breakpoint
CREATE INDEX `review81_site_visitors_first_seen` ON `review81_site_visitors` (`first_seen_at`);
--> statement-breakpoint
CREATE TRIGGER review81_nafs_stats_teachers_delete AFTER DELETE ON review81_classroom_teachers BEGIN UPDATE review81_nafs_stats_aggregate SET value=MAX(0,value-1) WHERE name='teachers'; END;
--> statement-breakpoint
CREATE TRIGGER review81_nafs_stats_teachers_insert AFTER INSERT ON review81_classroom_teachers BEGIN UPDATE review81_nafs_stats_aggregate SET value=value+1 WHERE name='teachers'; END;
--> statement-breakpoint
CREATE TRIGGER review81_nafs_stats_visitors_delete AFTER DELETE ON review81_site_visitors BEGIN UPDATE review81_nafs_stats_aggregate SET value=MAX(0,value-1) WHERE name='visitors'; END;
--> statement-breakpoint
CREATE TRIGGER review81_nafs_stats_visitors_insert AFTER INSERT ON review81_site_visitors BEGIN UPDATE review81_nafs_stats_aggregate SET value=value+1 WHERE name='visitors'; END;
--> statement-breakpoint
-- Public82 content quality tables only. Apply separately after approval. No production rows are changed.
CREATE TABLE IF NOT EXISTS `review81_nafs_content_issues` (
	`id` text PRIMARY KEY NOT NULL,
	`question_id` text NOT NULL,
	`category` text NOT NULL,
	`detail` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `review81_nafs_content_issues_status` ON `review81_nafs_content_issues` (`status`,`created_at`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `review81_nafs_content_review_events` (
	`id` text PRIMARY KEY NOT NULL,
	`question_id` text NOT NULL,
	`revision` integer NOT NULL,
	`status` text NOT NULL,
	`proposal` text NOT NULL,
	`notes` text NOT NULL,
	`subject_reviewer` text NOT NULL,
	`language_reviewer` text NOT NULL,
	`subject_reviewed_at` integer,
	`language_reviewed_at` integer,
	`withdrawn` integer NOT NULL,
	`actor_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`question_id`) REFERENCES `review81_nafs_content_reviews`(`question_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`actor_id`) REFERENCES `review81_classroom_teachers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `review81_nafs_content_review_revision` ON `review81_nafs_content_review_events` (`question_id`,`revision`);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `review81_nafs_content_reviews` (
	`question_id` text PRIMARY KEY NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`proposal` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`subject_reviewer` text DEFAULT '' NOT NULL,
	`language_reviewer` text DEFAULT '' NOT NULL,
	`subject_reviewed_at` integer,
	`language_reviewed_at` integer,
	`withdrawn` integer DEFAULT 0 NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`updated_by` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`updated_by`) REFERENCES `review81_classroom_teachers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS review81_nafs_content_new_assignment_guard
BEFORE INSERT ON review81_classroom_assignments
WHEN EXISTS (
 SELECT 1 FROM json_each(NEW.snapshot,'$.questions') AS question
 JOIN review81_nafs_content_reviews AS review ON review.question_id=json_extract(question.value,'$.id')
 WHERE review.withdrawn=1
)
BEGIN
 SELECT RAISE(ABORT,'content_withdrawn');
END;
--> statement-breakpoint
CREATE TABLE review81_native_accounts (
 user_key TEXT PRIMARY KEY NOT NULL, teacher_id TEXT UNIQUE NOT NULL,
 email TEXT NOT NULL, display_name TEXT NOT NULL DEFAULT '',
 role TEXT NOT NULL DEFAULT 'reviewer' CHECK(role IN ('owner','reviewer')),
 secret TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL,
 FOREIGN KEY(teacher_id) REFERENCES review81_classroom_teachers(id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX review81_native_single_owner ON review81_native_accounts(role) WHERE role='owner';
--> statement-breakpoint
CREATE TABLE review81_native_student_owners (
 student_id TEXT PRIMARY KEY NOT NULL, user_key TEXT NOT NULL, claimed_at INTEGER NOT NULL,
 FOREIGN KEY(student_id) REFERENCES review81_classroom_students(id),
 FOREIGN KEY(user_key) REFERENCES review81_native_accounts(user_key)
);
--> statement-breakpoint
CREATE INDEX review81_native_student_owner_user ON review81_native_student_owners(user_key);
