-- Add the teacher-owned question bank to the private review namespace.
CREATE TABLE IF NOT EXISTS review81_classroom_teacher_questions (
 id TEXT PRIMARY KEY,
 teacher_id TEXT NOT NULL REFERENCES review81_classroom_teachers(id),
 grade TEXT NOT NULL CHECK(grade IN ('g3','g6','g9')),
 subject TEXT NOT NULL CHECK(subject IN ('math','reading','science')),
 question TEXT NOT NULL,
 options_json TEXT NOT NULL CHECK(json_valid(options_json) AND json_array_length(options_json)=4),
 correct INTEGER NOT NULL CHECK(correct BETWEEN 0 AND 3),
 explanation TEXT NOT NULL,
 skill TEXT NOT NULL,
 group_name TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0),
 archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0,1)),
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 CHECK(grade<>'g3' OR subject<>'science')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_classroom_teacher_questions_path
 ON review81_classroom_teacher_questions(teacher_id,grade,subject,archived,updated_at DESC,id);
