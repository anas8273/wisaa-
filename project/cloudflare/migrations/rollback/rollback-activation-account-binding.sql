-- CRITICAL ROLLBACK PREREQUISITE BEFORE REVERTING WORKER TO RELEASE 86:
-- Release 86 queries classroom_access strictly by t.email, whereas account-bound activation
-- stores grants under email = 'teacher:' || teacher_id. Run this SQL BEFORE rolling back Worker.
INSERT INTO classroom_access(email, expires_at, granted_by, updated_at)
SELECT t.email, a.expires_at, a.granted_by, a.updated_at
FROM classroom_access a
JOIN classroom_teachers t ON a.email = 'teacher:' || t.id
WHERE trim(t.email) <> ''
  AND NOT EXISTS (
    SELECT 1 FROM classroom_teachers other
    WHERE other.id <> t.id AND lower(trim(other.email)) = lower(trim(t.email))
  )
  AND NOT EXISTS (
    SELECT 1 FROM classroom_access alias
    WHERE alias.email <> t.email AND lower(trim(alias.email)) = lower(trim(t.email))
  )
ON CONFLICT(email) DO UPDATE SET
  expires_at = excluded.expires_at,
  granted_by = excluded.granted_by,
  updated_at = excluded.updated_at
WHERE excluded.updated_at > classroom_access.updated_at;

-- Retire only a stable grant whose unambiguous legacy equivalent was restored,
-- or whose legacy record already represents a later administrative decision.
DELETE FROM classroom_access AS stable
WHERE stable.email GLOB 'teacher:*'
  AND EXISTS (
    SELECT 1 FROM classroom_teachers t
    JOIN classroom_access legacy ON legacy.email = t.email
    WHERE stable.email = 'teacher:' || t.id AND trim(t.email) <> ''
      AND NOT EXISTS (
        SELECT 1 FROM classroom_teachers other
        WHERE other.id <> t.id AND lower(trim(other.email)) = lower(trim(t.email))
      )
      AND NOT EXISTS (
        SELECT 1 FROM classroom_access alias
        WHERE alias.email <> t.email AND lower(trim(alias.email)) = lower(trim(t.email))
      )
      AND (legacy.updated_at > stable.updated_at OR
        (legacy.updated_at = stable.updated_at AND legacy.expires_at = stable.expires_at AND legacy.granted_by = stable.granted_by))
  );
