-- Production (unprefixed) D1 migration for teacher-authored question stimuli & equations
-- Source: cloudflare/published81/teacher-bank-stimuli.sql (Codex 561ab19 / c946480)
CREATE TABLE IF NOT EXISTS classroom_teacher_question_stimuli (
  question_id TEXT PRIMARY KEY REFERENCES classroom_teacher_questions(id) ON DELETE CASCADE,
  stimulus_json TEXT CHECK (stimulus_json IS NULL OR (json_valid(stimulus_json) AND length(stimulus_json) <= 16000)),
  equation TEXT NOT NULL DEFAULT '' CHECK (length(equation) <= 160)
);
