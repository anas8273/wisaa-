-- Production (unprefixed) D1 migration generated from cloudflare/published81/public82-content.sql
-- Public82 content quality tables only. Apply separately after approval. No production rows are changed.
CREATE TABLE IF NOT EXISTS `nafs_content_issues` (
	`id` text PRIMARY KEY NOT NULL,
	`question_id` text NOT NULL,
	`category` text NOT NULL,
	`detail` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`created_at` integer NOT NULL
);

CREATE INDEX IF NOT EXISTS `nafs_content_issues_status` ON `nafs_content_issues` (`status`,`created_at`);
CREATE TABLE IF NOT EXISTS `nafs_content_review_events` (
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
	FOREIGN KEY (`question_id`) REFERENCES `nafs_content_reviews`(`question_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`actor_id`) REFERENCES `classroom_teachers`(`id`) ON UPDATE no action ON DELETE no action
);

CREATE UNIQUE INDEX IF NOT EXISTS `nafs_content_review_revision` ON `nafs_content_review_events` (`question_id`,`revision`);
CREATE TABLE IF NOT EXISTS `nafs_content_reviews` (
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
	FOREIGN KEY (`updated_by`) REFERENCES `classroom_teachers`(`id`) ON UPDATE no action ON DELETE no action
);

CREATE TRIGGER IF NOT EXISTS nafs_content_new_assignment_guard
BEFORE INSERT ON classroom_assignments
WHEN EXISTS (
 SELECT 1 FROM json_each(NEW.snapshot,'$.questions') AS question
 JOIN nafs_content_reviews AS review ON review.question_id IN (
  json_extract(question.value,'$.id'),
  json_extract(question.value,'$.baseQuestionId'),
  json_extract(question.value,'$.referenceQuestionId')
 )
 WHERE review.withdrawn=1
)
BEGIN
 SELECT RAISE(ABORT,'content_withdrawn');
END;
