// Provider attempts are bounded independently from the 6/40 daily successful
// output allowance retained by the recovered public81 AI implementation.
// Uses the existing classroom_limits schema; stores no prompts or model output.
export const AI_ATTEMPT_POLICY = Object.freeze({ personalPerMinute: 10, sharedPerMinute: 40 });

export async function nafsRecoverAIReservations(db, now) {
  // New reservations share the unpredictable job lease ID. A completed cache
  // entry is never refunded; only abandoned working leases are recoverable.
  await db.batch([
    db.prepare("DELETE FROM classroom_ai_calls WHERE id IN (SELECT lease FROM classroom_ai_jobs WHERE state='working' AND expires_at<=?)").bind(now),
    db.prepare("DELETE FROM classroom_ai_jobs WHERE state='working' AND expires_at<=?").bind(now),
  ]);
}

export async function nafsAdmitAIProviderAttempt(db, teacherId, now, fail) {
  if (!/^[a-f0-9]{32}$/.test(teacherId) || !Number.isFinite(now)) {
    return fail(403, 'ai_identity_required');
  }
  const minute = Math.floor(now / 60000);
  const prefix = `ai-provider-attempt-v1|${minute}|`;
  const personalPrefix = `${prefix}${teacherId}|`;
  const key = personalPrefix + crypto.randomUUID();
  const expires = (minute + 2) * 60;
  // One atomic INSERT checks both budgets. D1 executes statements in batch
  // transactionally, so concurrent admissions cannot overshoot either limit.
  const results = await db.batch([
    db.prepare("DELETE FROM classroom_limits WHERE key LIKE 'ai-provider-attempt-v1|%' AND expires_at<?")
      .bind(Math.floor(now / 1000)),
    db.prepare('INSERT INTO classroom_limits(key,count,expires_at) SELECT ?,1,? WHERE (SELECT COUNT(*) FROM classroom_limits WHERE key>=? AND key<?)<? AND (SELECT COUNT(*) FROM classroom_limits WHERE key>=? AND key<?)<?')
      .bind(key, expires, personalPrefix, personalPrefix + '~', AI_ATTEMPT_POLICY.personalPerMinute, prefix, prefix + '~', AI_ATTEMPT_POLICY.sharedPerMinute),
  ]);
  if (Number(results[1]?.meta?.changes) !== 1) return fail(429, 'ai_attempt_limit');
}
