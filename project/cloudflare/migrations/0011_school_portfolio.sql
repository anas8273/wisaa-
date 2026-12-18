-- Migration 0011: School Portfolio Sections (nafs_school_portfolio)
-- Stores director-authored school portfolio sections with optimistic concurrency revisioning.
CREATE TABLE IF NOT EXISTS nafs_school_portfolio (
 school_id TEXT NOT NULL REFERENCES nafs_schools(id) ON DELETE CASCADE,
 section_key TEXT NOT NULL,
 section_text TEXT NOT NULL CHECK(length(section_text)<=2000),
 revision INTEGER NOT NULL CHECK(revision>=1),
 PRIMARY KEY(school_id,section_key)
);
