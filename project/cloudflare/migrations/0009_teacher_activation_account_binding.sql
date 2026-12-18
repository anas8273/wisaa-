-- Production (unprefixed) D1 migration generated from cloudflare/published81/teacher-activation-account-migration.sql
-- Run as a single D1 batch before deploying account-bound activation.
-- Move only grants still backed by their redemption event. A later manual
-- edit, including revocation, deliberately remains a legacy email grant.
INSERT INTO classroom_access(email, expires_at, granted_by, updated_at)
SELECT 'teacher:'||code.teacher_id, grant.expires_at, grant.granted_by, grant.updated_at
FROM classroom_access grant
JOIN classroom_access_events event ON event.email=grant.email
 AND event.created_at=grant.updated_at AND event.expires_at=grant.expires_at
 AND event.actor_id=grant.granted_by
JOIN classroom_teacher_activation_codes code ON code.redeem_event_id=event.id
 AND code.teacher_email=grant.email AND code.redeemed_access_until=event.expires_at
WHERE event.note='teacher_activation_code'
ON CONFLICT(email) DO UPDATE SET expires_at=excluded.expires_at,
 granted_by=excluded.granted_by, updated_at=excluded.updated_at
WHERE excluded.updated_at>classroom_access.updated_at;

DELETE FROM classroom_access AS legacy
WHERE EXISTS (
 SELECT 1 FROM classroom_access_events event
 JOIN classroom_teacher_activation_codes code ON code.redeem_event_id=event.id
 JOIN classroom_access bound ON bound.email='teacher:'||code.teacher_id
 WHERE event.email=legacy.email AND event.created_at=legacy.updated_at
 AND event.expires_at=legacy.expires_at AND event.actor_id=legacy.granted_by
 AND code.teacher_email=legacy.email AND code.redeemed_access_until=event.expires_at
 AND event.note='teacher_activation_code' AND bound.updated_at>=legacy.updated_at
);
