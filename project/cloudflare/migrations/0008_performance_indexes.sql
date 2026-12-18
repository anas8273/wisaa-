-- Hot-path D1 indexes identified in 2026-11-23 architecture audit (ARCH-06)
CREATE INDEX IF NOT EXISTS nafs_content_reviews_withdrawn_idx ON nafs_content_reviews(withdrawn);
CREATE INDEX IF NOT EXISTS classroom_sessions_teacher_idx ON classroom_sessions(teacher_id);
CREATE INDEX IF NOT EXISTS classroom_ai_jobs_expires_idx ON classroom_ai_jobs(expires_at);
CREATE INDEX IF NOT EXISTS classroom_ai_calls_created_idx ON classroom_ai_calls(created_at);
CREATE INDEX IF NOT EXISTS classroom_family_links_student_recipient_idx ON classroom_family_links(student_id, recipient_hash);
CREATE INDEX IF NOT EXISTS classroom_report_shares_teacher_state_idx ON classroom_report_shares(teacher_id, revoked_at, expires_at);
CREATE INDEX IF NOT EXISTS nafs_school_tasks_school_assignee_idx ON nafs_school_tasks(school_id, assignee_id);
CREATE INDEX IF NOT EXISTS nafs_content_issues_question_idx ON nafs_content_issues(question_id);
