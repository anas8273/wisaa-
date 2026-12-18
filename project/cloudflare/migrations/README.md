# Production D1 Migrations & Rollback Runbook (`upgrade-nafes.top`)

## Apply Order (Requires Explicit Owner Approval + D1 Time Travel Bookmark First)
1. Read the active deployment and traffic weights, verify the custom domain and D1 binding, and record that environment's Time Travel bookmark immediately before the approved change. The dated observations in the [release record](../../docs/nafes-audit/REFERENCE-20261126-AR.md) identify the version observed during review.
2. Apply `0001_content_review.sql` through `0011_school_portfolio.sql` in exact numerical order (`0001`–`0008`, `0010`, and `0011` are idempotent `IF NOT EXISTS` DDL; `0009` is safely re-runnable DML migrating legacy email grants to `'teacher:' || teacher_id`).
3. Verify production Worker environment flags before switching traffic:
   - `CLASSROOM_ORIGIN=https://upgrade-nafes.top`
   - `CLASSROOM_ADMIN_EMAIL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
   - `CLASSROOM_ENABLED=1`, `CLASSROOM_PLANS_ENABLED`, `CLASSROOM_SCHOOL_ENABLED`, `CLASSROOM_FAMILY_ENABLED`, `CLASSROOM_TEACHER_BANK_ENABLED`, `CLASSROOM_ACTIVATION_ENABLED`

## Rehearse recovery locally

Run `node scripts/check-migration-rehearsal.mjs` from the project directory. It applies the numbered SQL files to the pinned base schema, exercises synthetic account and manual grants, replays the migrations, checks foreign keys, verifies the legacy rollback and reopens the pre-migration SQLite snapshot. Cloudflare D1 recovery needs a separately verified bookmark for the target database.

## Emergency Rollback to Release 86
1. Rehearse on an isolated copy. Before reverting to Release 86, apply `rollback/rollback-activation-account-binding.sql` as one batch. Verify `SELECT count(*) FROM classroom_access WHERE email GLOB 'teacher:*'` returns zero. A positive count identifies grants requiring reconciliation (ambiguous email, missing teacher or conflicting records). Preserve those rows, resolve ownership in the isolated rehearsal and keep the account-aware Worker active until the legacy representation is verified.
2. Roll back Cloudflare Worker to the saved Version ID.
3. Only if rolling back content-review tables, run `rollback/rollback-content-trigger.sql` FIRST (dropping `nafs_content_reviews` while the trigger exists breaks `POST /api/classroom/assignments`).
