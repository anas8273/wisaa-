-- Add explicit academic terms, reviewed assignments and source revision guards.
-- Explicit academic identity and revision guards for connected reports and term rollover.
-- Additive and replay-safe. Existing unclassified records stay unclassified.
CREATE TABLE IF NOT EXISTS review81_wisaa_academic_terms (
 scope_id TEXT NOT NULL,
 term_id TEXT NOT NULL,
 year_id TEXT NOT NULL,
 term_label TEXT NOT NULL,
 version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','archived')),
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 PRIMARY KEY(scope_id,term_id)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_term_assignments (
 scope_id TEXT NOT NULL,
 entity_type TEXT NOT NULL CHECK(entity_type IN ('assessment','plan','live')),
 entity_id TEXT NOT NULL,
 term_id TEXT NOT NULL,
 version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
 assigned_by TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 PRIMARY KEY(scope_id,entity_type,entity_id),
 FOREIGN KEY(scope_id,term_id) REFERENCES review81_wisaa_academic_terms(scope_id,term_id)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_wisaa_term_assignments_term_idx ON review81_wisaa_term_assignments(scope_id,term_id,entity_type,entity_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS review81_wisaa_entity_revisions (
 scope_id TEXT NOT NULL,
 entity_type TEXT NOT NULL CHECK(entity_type IN ('assessment','plan','live','import')),
 entity_id TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision >= 1),
 PRIMARY KEY(scope_id,entity_type,entity_id)
);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS review81_wisaa_saved_assessments_revision_insert AFTER INSERT ON review81_wisaa_saved_assessments
BEGIN
 INSERT INTO review81_wisaa_entity_revisions(scope_id,entity_type,entity_id,revision) VALUES(NEW.scope_id,'assessment',NEW.id,1) ON CONFLICT(scope_id,entity_type,entity_id) DO UPDATE SET revision=revision+1;
 UPDATE review81_wisaa_academic_terms SET version=version+1 WHERE scope_id=NEW.scope_id AND term_id IN (SELECT term_id FROM review81_wisaa_term_assignments WHERE scope_id=NEW.scope_id AND entity_type='assessment' AND entity_id=NEW.id);
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS review81_wisaa_saved_assessments_revision_update AFTER UPDATE ON review81_wisaa_saved_assessments
BEGIN
 INSERT INTO review81_wisaa_entity_revisions(scope_id,entity_type,entity_id,revision) VALUES(NEW.scope_id,'assessment',NEW.id,1) ON CONFLICT(scope_id,entity_type,entity_id) DO UPDATE SET revision=revision+1;
 UPDATE review81_wisaa_academic_terms SET version=version+1 WHERE scope_id=NEW.scope_id AND term_id IN (SELECT term_id FROM review81_wisaa_term_assignments WHERE scope_id=NEW.scope_id AND entity_type='assessment' AND entity_id=NEW.id);
 INSERT INTO review81_wisaa_entity_revisions(scope_id,entity_type,entity_id,revision) SELECT OLD.scope_id,'assessment',OLD.id,1 WHERE OLD.scope_id<>NEW.scope_id OR OLD.id<>NEW.id ON CONFLICT(scope_id,entity_type,entity_id) DO UPDATE SET revision=revision+1;
 UPDATE review81_wisaa_academic_terms SET version=version+1 WHERE scope_id=OLD.scope_id AND term_id IN (SELECT term_id FROM review81_wisaa_term_assignments WHERE scope_id=OLD.scope_id AND entity_type='assessment' AND entity_id=OLD.id) AND (OLD.scope_id<>NEW.scope_id OR OLD.id<>NEW.id);
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS review81_wisaa_saved_assessments_revision_delete AFTER DELETE ON review81_wisaa_saved_assessments
BEGIN
 INSERT INTO review81_wisaa_entity_revisions(scope_id,entity_type,entity_id,revision) VALUES(OLD.scope_id,'assessment',OLD.id,1) ON CONFLICT(scope_id,entity_type,entity_id) DO UPDATE SET revision=revision+1;
 UPDATE review81_wisaa_academic_terms SET version=version+1 WHERE scope_id=OLD.scope_id AND term_id IN (SELECT term_id FROM review81_wisaa_term_assignments WHERE scope_id=OLD.scope_id AND entity_type='assessment' AND entity_id=OLD.id);
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS review81_wisaa_assessment_submissions_revision_insert AFTER INSERT ON review81_wisaa_assessment_submissions
BEGIN
 INSERT INTO review81_wisaa_entity_revisions(scope_id,entity_type,entity_id,revision) VALUES(NEW.scope_id,'assessment',NEW.assessment_id,1) ON CONFLICT(scope_id,entity_type,entity_id) DO UPDATE SET revision=revision+1;
 UPDATE review81_wisaa_academic_terms SET version=version+1 WHERE scope_id=NEW.scope_id AND term_id IN (SELECT term_id FROM review81_wisaa_term_assignments WHERE scope_id=NEW.scope_id AND entity_type='assessment' AND entity_id=NEW.assessment_id);
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS review81_wisaa_assessment_submissions_revision_update AFTER UPDATE ON review81_wisaa_assessment_submissions
BEGIN
 INSERT INTO review81_wisaa_entity_revisions(scope_id,entity_type,entity_id,revision) VALUES(NEW.scope_id,'assessment',NEW.assessment_id,1) ON CONFLICT(scope_id,entity_type,entity_id) DO UPDATE SET revision=revision+1;
 UPDATE review81_wisaa_academic_terms SET version=version+1 WHERE scope_id=NEW.scope_id AND term_id IN (SELECT term_id FROM review81_wisaa_term_assignments WHERE scope_id=NEW.scope_id AND entity_type='assessment' AND entity_id=NEW.assessment_id);
 INSERT INTO review81_wisaa_entity_revisions(scope_id,entity_type,entity_id,revision) SELECT OLD.scope_id,'assessment',OLD.assessment_id,1 WHERE OLD.scope_id<>NEW.scope_id OR OLD.assessment_id<>NEW.assessment_id ON CONFLICT(scope_id,entity_type,entity_id) DO UPDATE SET revision=revision+1;
 UPDATE review81_wisaa_academic_terms SET version=version+1 WHERE scope_id=OLD.scope_id AND term_id IN (SELECT term_id FROM review81_wisaa_term_assignments WHERE scope_id=OLD.scope_id AND entity_type='assessment' AND entity_id=OLD.assessment_id) AND (OLD.scope_id<>NEW.scope_id OR OLD.assessment_id<>NEW.assessment_id);
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS review81_wisaa_assessment_submissions_revision_delete AFTER DELETE ON review81_wisaa_assessment_submissions
BEGIN
 INSERT INTO review81_wisaa_entity_revisions(scope_id,entity_type,entity_id,revision) VALUES(OLD.scope_id,'assessment',OLD.assessment_id,1) ON CONFLICT(scope_id,entity_type,entity_id) DO UPDATE SET revision=revision+1;
 UPDATE review81_wisaa_academic_terms SET version=version+1 WHERE scope_id=OLD.scope_id AND term_id IN (SELECT term_id FROM review81_wisaa_term_assignments WHERE scope_id=OLD.scope_id AND entity_type='assessment' AND entity_id=OLD.assessment_id);
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS review81_wisaa_entities_revision_insert AFTER INSERT ON review81_wisaa_entities WHEN NEW.entity_type='plan'
BEGIN
 INSERT INTO review81_wisaa_entity_revisions(scope_id,entity_type,entity_id,revision) VALUES(NEW.scope_id,'plan',NEW.id,1) ON CONFLICT(scope_id,entity_type,entity_id) DO UPDATE SET revision=revision+1;
 UPDATE review81_wisaa_academic_terms SET version=version+1 WHERE scope_id=NEW.scope_id AND term_id IN (SELECT term_id FROM review81_wisaa_term_assignments WHERE scope_id=NEW.scope_id AND entity_type='plan' AND entity_id=NEW.id);
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS review81_wisaa_entities_revision_update AFTER UPDATE ON review81_wisaa_entities WHEN NEW.entity_type='plan' OR OLD.entity_type='plan'
BEGIN
 INSERT INTO review81_wisaa_entity_revisions(scope_id,entity_type,entity_id,revision) VALUES(NEW.scope_id,'plan',NEW.id,1) ON CONFLICT(scope_id,entity_type,entity_id) DO UPDATE SET revision=revision+1;
 UPDATE review81_wisaa_academic_terms SET version=version+1 WHERE scope_id=NEW.scope_id AND term_id IN (SELECT term_id FROM review81_wisaa_term_assignments WHERE scope_id=NEW.scope_id AND entity_type='plan' AND entity_id=NEW.id);
 INSERT INTO review81_wisaa_entity_revisions(scope_id,entity_type,entity_id,revision) SELECT OLD.scope_id,'plan',OLD.id,1 WHERE OLD.scope_id<>NEW.scope_id OR OLD.id<>NEW.id ON CONFLICT(scope_id,entity_type,entity_id) DO UPDATE SET revision=revision+1;
 UPDATE review81_wisaa_academic_terms SET version=version+1 WHERE scope_id=OLD.scope_id AND term_id IN (SELECT term_id FROM review81_wisaa_term_assignments WHERE scope_id=OLD.scope_id AND entity_type='plan' AND entity_id=OLD.id) AND (OLD.scope_id<>NEW.scope_id OR OLD.id<>NEW.id);
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS review81_wisaa_entities_revision_delete AFTER DELETE ON review81_wisaa_entities WHEN OLD.entity_type='plan'
BEGIN
 INSERT INTO review81_wisaa_entity_revisions(scope_id,entity_type,entity_id,revision) VALUES(OLD.scope_id,'plan',OLD.id,1) ON CONFLICT(scope_id,entity_type,entity_id) DO UPDATE SET revision=revision+1;
 UPDATE review81_wisaa_academic_terms SET version=version+1 WHERE scope_id=OLD.scope_id AND term_id IN (SELECT term_id FROM review81_wisaa_term_assignments WHERE scope_id=OLD.scope_id AND entity_type='plan' AND entity_id=OLD.id);
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS review81_wisaa_live_sessions_revision_insert AFTER INSERT ON review81_wisaa_live_sessions
BEGIN
 INSERT INTO review81_wisaa_entity_revisions(scope_id,entity_type,entity_id,revision) VALUES(NEW.scope_id,'live',NEW.id,1) ON CONFLICT(scope_id,entity_type,entity_id) DO UPDATE SET revision=revision+1;
 UPDATE review81_wisaa_academic_terms SET version=version+1 WHERE scope_id=NEW.scope_id AND term_id IN (SELECT term_id FROM review81_wisaa_term_assignments WHERE scope_id=NEW.scope_id AND entity_type='live' AND entity_id=NEW.id);
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS review81_wisaa_live_sessions_revision_update AFTER UPDATE ON review81_wisaa_live_sessions
BEGIN
 INSERT INTO review81_wisaa_entity_revisions(scope_id,entity_type,entity_id,revision) VALUES(NEW.scope_id,'live',NEW.id,1) ON CONFLICT(scope_id,entity_type,entity_id) DO UPDATE SET revision=revision+1;
 UPDATE review81_wisaa_academic_terms SET version=version+1 WHERE scope_id=NEW.scope_id AND term_id IN (SELECT term_id FROM review81_wisaa_term_assignments WHERE scope_id=NEW.scope_id AND entity_type='live' AND entity_id=NEW.id);
 INSERT INTO review81_wisaa_entity_revisions(scope_id,entity_type,entity_id,revision) SELECT OLD.scope_id,'live',OLD.id,1 WHERE OLD.scope_id<>NEW.scope_id OR OLD.id<>NEW.id ON CONFLICT(scope_id,entity_type,entity_id) DO UPDATE SET revision=revision+1;
 UPDATE review81_wisaa_academic_terms SET version=version+1 WHERE scope_id=OLD.scope_id AND term_id IN (SELECT term_id FROM review81_wisaa_term_assignments WHERE scope_id=OLD.scope_id AND entity_type='live' AND entity_id=OLD.id) AND (OLD.scope_id<>NEW.scope_id OR OLD.id<>NEW.id);
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS review81_wisaa_live_sessions_revision_delete AFTER DELETE ON review81_wisaa_live_sessions
BEGIN
 INSERT INTO review81_wisaa_entity_revisions(scope_id,entity_type,entity_id,revision) VALUES(OLD.scope_id,'live',OLD.id,1) ON CONFLICT(scope_id,entity_type,entity_id) DO UPDATE SET revision=revision+1;
 UPDATE review81_wisaa_academic_terms SET version=version+1 WHERE scope_id=OLD.scope_id AND term_id IN (SELECT term_id FROM review81_wisaa_term_assignments WHERE scope_id=OLD.scope_id AND entity_type='live' AND entity_id=OLD.id);
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS review81_wisaa_imports_revision_insert AFTER INSERT ON review81_wisaa_imports
BEGIN
 INSERT INTO review81_wisaa_entity_revisions(scope_id,entity_type,entity_id,revision) VALUES(NEW.scope_id,'import',NEW.id,1) ON CONFLICT(scope_id,entity_type,entity_id) DO UPDATE SET revision=revision+1;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS review81_wisaa_imports_revision_update AFTER UPDATE ON review81_wisaa_imports
BEGIN
 INSERT INTO review81_wisaa_entity_revisions(scope_id,entity_type,entity_id,revision) VALUES(NEW.scope_id,'import',NEW.id,1) ON CONFLICT(scope_id,entity_type,entity_id) DO UPDATE SET revision=revision+1;
 INSERT INTO review81_wisaa_entity_revisions(scope_id,entity_type,entity_id,revision) SELECT OLD.scope_id,'import',OLD.id,1 WHERE OLD.scope_id<>NEW.scope_id OR OLD.id<>NEW.id ON CONFLICT(scope_id,entity_type,entity_id) DO UPDATE SET revision=revision+1;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS review81_wisaa_imports_revision_delete AFTER DELETE ON review81_wisaa_imports
BEGIN
 INSERT INTO review81_wisaa_entity_revisions(scope_id,entity_type,entity_id,revision) VALUES(OLD.scope_id,'import',OLD.id,1) ON CONFLICT(scope_id,entity_type,entity_id) DO UPDATE SET revision=revision+1;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS review81_wisaa_term_assignments_revision_insert AFTER INSERT ON review81_wisaa_term_assignments
BEGIN
 UPDATE review81_wisaa_academic_terms SET version=version+1 WHERE scope_id=NEW.scope_id AND term_id=NEW.term_id;
 INSERT INTO review81_wisaa_entity_revisions(scope_id,entity_type,entity_id,revision) VALUES(NEW.scope_id,NEW.entity_type,NEW.entity_id,1) ON CONFLICT(scope_id,entity_type,entity_id) DO UPDATE SET revision=revision+1;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS review81_wisaa_term_assignments_revision_update AFTER UPDATE ON review81_wisaa_term_assignments
BEGIN
 UPDATE review81_wisaa_academic_terms SET version=version+1 WHERE scope_id=OLD.scope_id AND term_id=OLD.term_id;
 INSERT INTO review81_wisaa_entity_revisions(scope_id,entity_type,entity_id,revision) VALUES(OLD.scope_id,OLD.entity_type,OLD.entity_id,1) ON CONFLICT(scope_id,entity_type,entity_id) DO UPDATE SET revision=revision+1;
 UPDATE review81_wisaa_academic_terms SET version=version+1 WHERE scope_id=NEW.scope_id AND term_id=NEW.term_id;
 INSERT INTO review81_wisaa_entity_revisions(scope_id,entity_type,entity_id,revision) VALUES(NEW.scope_id,NEW.entity_type,NEW.entity_id,1) ON CONFLICT(scope_id,entity_type,entity_id) DO UPDATE SET revision=revision+1;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS review81_wisaa_term_assignments_revision_delete AFTER DELETE ON review81_wisaa_term_assignments
BEGIN
 UPDATE review81_wisaa_academic_terms SET version=version+1 WHERE scope_id=OLD.scope_id AND term_id=OLD.term_id;
 INSERT INTO review81_wisaa_entity_revisions(scope_id,entity_type,entity_id,revision) VALUES(OLD.scope_id,OLD.entity_type,OLD.entity_id,1) ON CONFLICT(scope_id,entity_type,entity_id) DO UPDATE SET revision=revision+1;
END;
