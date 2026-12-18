-- Add teacher-authored question stimuli and equations to the private review namespace.
CREATE TABLE IF NOT EXISTS review81_classroom_teacher_question_stimuli (
 question_id TEXT PRIMARY KEY REFERENCES review81_classroom_teacher_questions(id) ON DELETE CASCADE,
 stimulus_json TEXT CHECK(stimulus_json IS NULL OR json_valid(stimulus_json)),
 equation TEXT NOT NULL DEFAULT '',
 CHECK(stimulus_json IS NOT NULL OR length(equation)>0)
);
