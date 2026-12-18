-- Drop assignment insert trigger BEFORE dropping nafs_content_reviews to avoid breaking assignment creation.
DROP TRIGGER IF EXISTS nafs_content_new_assignment_guard;
