-- Scoped immutable images of an assessment.
CREATE TABLE IF NOT EXISTS review81_wisaa_assessment_media (
 assessment_id TEXT NOT NULL REFERENCES review81_wisaa_saved_assessments(id) ON DELETE CASCADE,
 scope_id TEXT NOT NULL,
 owner_id TEXT NOT NULL,
 digest TEXT NOT NULL CHECK(length(digest)=64),
 src TEXT NOT NULL CHECK(length(src)<=1048576),
 PRIMARY KEY(assessment_id,digest)
);
