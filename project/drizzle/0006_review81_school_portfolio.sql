-- Add director-authored school portfolio sections to the private review namespace.
CREATE TABLE IF NOT EXISTS review81_nafs_school_portfolio (
 school_id TEXT NOT NULL REFERENCES review81_nafs_schools(id) ON DELETE CASCADE,
 section_key TEXT NOT NULL,
 section_text TEXT NOT NULL CHECK(length(section_text)<=2000),
 revision INTEGER NOT NULL CHECK(revision>=1),
 PRIMARY KEY(school_id,section_key)
);
