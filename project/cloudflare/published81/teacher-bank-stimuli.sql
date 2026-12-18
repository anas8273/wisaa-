CREATE TABLE IF NOT EXISTS classroom_teacher_question_stimuli (
 question_id TEXT PRIMARY KEY REFERENCES classroom_teacher_questions(id) ON DELETE CASCADE,
 stimulus_json TEXT CHECK(stimulus_json IS NULL OR json_valid(stimulus_json)),
 equation TEXT NOT NULL DEFAULT '',
 CHECK(stimulus_json IS NOT NULL OR length(equation)>0)
);
