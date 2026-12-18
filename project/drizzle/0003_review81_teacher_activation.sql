-- Add single-use teacher activation codes to the private review namespace.
CREATE TABLE IF NOT EXISTS review81_classroom_teacher_activation_codes (
 code_hash TEXT PRIMARY KEY NOT NULL CHECK(length(code_hash)=64),
 teacher_id TEXT NOT NULL REFERENCES review81_classroom_teachers(id),
 teacher_email TEXT NOT NULL,
 issued_by TEXT NOT NULL REFERENCES review81_classroom_teachers(id),
 access_days INTEGER NOT NULL CHECK(access_days BETWEEN 1 AND 366),
 issued_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL CHECK(expires_at>issued_at),
 redeemed_at INTEGER,
 revoked_at INTEGER,
 revoked_by TEXT REFERENCES review81_classroom_teachers(id),
 redeem_event_id TEXT UNIQUE,
 previous_access_until INTEGER,
 redeemed_access_until INTEGER,
 CHECK((revoked_at IS NULL AND revoked_by IS NULL) OR (revoked_at IS NOT NULL AND revoked_by IS NOT NULL)),
 CHECK((redeemed_at IS NULL AND redeem_event_id IS NULL AND previous_access_until IS NULL AND redeemed_access_until IS NULL)
  OR (redeemed_at IS NOT NULL AND redeem_event_id IS NOT NULL AND previous_access_until IS NOT NULL
      AND redeemed_access_until IS NOT NULL AND redeemed_access_until>redeemed_at AND revoked_at IS NULL))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_classroom_teacher_activation_target
 ON review81_classroom_teacher_activation_codes(teacher_id,expires_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS review81_classroom_teacher_activation_email
 ON review81_classroom_teacher_activation_codes(teacher_email,expires_at);
