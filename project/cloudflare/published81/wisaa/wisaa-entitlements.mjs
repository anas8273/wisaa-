// Wisa'a (وِساع) Plan & Access Entitlements Resolver.
// Pure ESM (no node: imports; runs in Cloudflare Workers and Node 22+).
// Reads existing kernel D1 tables:
//   - `classroom_plans` (scope_type, scope_id, starts_at, expires_at, seats, revision, cancel_at)
//   - `classroom_access` (email, expires_at, granted_by, updated_at)
// Guarantees:
//   - Cleanly resolves school-vs-personal overlap without losing personal access.
//   - Expired plans NEVER delete or block reading/exporting existing user work
//     (`readAndExportExistingAlwaysAllowed: true` unconditionally).
import {WisaaError} from './wisaa-http.mjs';

function normTimestamp(now) {
  const n = Number(now);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : Date.now();
}

function positiveInt(raw, fallback) {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : fallback;
}

function effectivePlanEnd(row) {
  if (!row) return null;
  const exp = Number(row.expires_at);
  if (!Number.isFinite(exp)) return null;
  const cancel = row.cancel_at === null || row.cancel_at === undefined ? null : Number(row.cancel_at);
  return cancel !== null && Number.isFinite(cancel) ? Math.min(exp, cancel) : exp;
}

function tierLimits(tier, env = {}) {
  if (tier === 'school') {
    return {
      aiDailyLimit: positiveInt(env?.WISAA_AI_LIMIT_SCHOOL, 60),
      maxCertBatch: positiveInt(env?.WISAA_CERT_LIMIT_SCHOOL, 500),
      canSchoolApprove: true,
    };
  }
  if (tier === 'teacher') {
    return {
      aiDailyLimit: positiveInt(env?.WISAA_AI_LIMIT_TEACHER ?? env?.WISAA_AI_DAILY_LIMIT, 20),
      maxCertBatch: positiveInt(env?.WISAA_CERT_LIMIT_TEACHER, 200),
      canSchoolApprove: false,
    };
  }
  if (tier === 'expired') {
    return {
      aiDailyLimit: positiveInt(env?.WISAA_AI_LIMIT_EXPIRED, 0),
      maxCertBatch: positiveInt(env?.WISAA_CERT_LIMIT_EXPIRED, 30),
      canSchoolApprove: false,
    };
  }
  // free
  return {
    aiDailyLimit: positiveInt(env?.WISAA_AI_LIMIT_FREE, 3),
    maxCertBatch: positiveInt(env?.WISAA_CERT_LIMIT_FREE, 30),
    canSchoolApprove: false,
  };
}

async function readSchoolPlan(db, schoolId, now) {
  if (!schoolId) {
    return {exists: false, active: false, expired: false, expiresAt: null, cancelAt: null, seats: 0};
  }
  const row = await db.prepare(
    `SELECT scope_type, scope_id, starts_at, expires_at, seats, revision, cancel_at
     FROM classroom_plans
     WHERE scope_type='school' AND scope_id=?`
  ).bind(String(schoolId)).first();

  if (!row) {
    return {exists: false, active: false, expired: false, expiresAt: null, cancelAt: null, seats: 0};
  }
  const end = effectivePlanEnd(row);
  const startsAt = Number(row.starts_at);
  const active = Number.isFinite(startsAt) && startsAt <= now && end !== null && end > now;
  const expired = end !== null && end <= now;
  return {
    exists: true,
    active,
    expired,
    expiresAt: end,
    cancelAt: row.cancel_at ?? null,
    seats: Number(row.seats || 0),
  };
}

async function readPersonalAccess(db, actor, now) {
  const teacherId = actor?.teacherId ? String(actor.teacherId).trim() : '';
  const email = actor?.email ? String(actor.email).trim().toLowerCase() : '';
  const boundKey = teacherId ? 'teacher:' + teacherId : '';

  const candidates = [];

  // Kernel `classroom_access` stores either account-bound `'teacher:' || teacherId` or email grants.
  if (boundKey || email) {
    const clauses = [];
    const vals = [];
    if (boundKey) {
      clauses.push('email=?');
      vals.push(boundKey);
    }
    if (email) {
      clauses.push('LOWER(email)=?');
      vals.push(email);
    }
    const {results} = await db.prepare(
      `SELECT email, expires_at, granted_by, updated_at
       FROM classroom_access
       WHERE ${clauses.join(' OR ')}`
    ).bind(...vals).all();
    for (const r of results || []) {
      const exp = Number(r.expires_at);
      // Sentinel expires_at <= 0 denotes free/no-prior-grant mode (not an expired subscription).
      if (Number.isFinite(exp) && exp > 0) {
        candidates.push({active: exp > now, expired: exp <= now, expiresAt: exp});
      }
    }
  }

  // Also check if a personal/teacher plan row exists in `classroom_plans` (forward-compatible).
  if (teacherId) {
    const planRow = await db.prepare(
      `SELECT scope_type, scope_id, starts_at, expires_at, seats, revision, cancel_at
       FROM classroom_plans
       WHERE scope_type IN ('personal','teacher') AND scope_id=?`
    ).bind(teacherId).first();
    if (planRow) {
      const end = effectivePlanEnd(planRow);
      const startsAt = Number(planRow.starts_at);
      if (end !== null) {
        candidates.push({
          active: Number.isFinite(startsAt) && startsAt <= now && end > now,
          expired: end <= now,
          expiresAt: end,
        });
      }
    }
  }

  if (!candidates.length) {
    return {exists: false, active: false, expired: false, expiresAt: null};
  }

  const activeCandidates = candidates.filter(c => c.active).sort((a, b) => b.expiresAt - a.expiresAt);
  if (activeCandidates.length) {
    return {exists: true, active: true, expired: false, expiresAt: activeCandidates[0].expiresAt};
  }
  const expiredCandidates = candidates.filter(c => c.expired).sort((a, b) => b.expiresAt - a.expiresAt);
  if (expiredCandidates.length) {
    return {exists: true, active: false, expired: true, expiresAt: expiredCandidates[0].expiresAt};
  }
  return {exists: true, active: false, expired: false, expiresAt: candidates[0].expiresAt};
}

/**
 * Resolves effective Wisa'a entitlements for `actor` at timestamp `now`.
 *
 * Resolution precedence:
 *   1. Actor in school scope (`actor.schoolId`) with an active school plan -> `tier: 'school'`.
 *   2. School plan expired/absent OR personal scope, with active personal `classroom_access` -> `tier: 'teacher'`.
 *   3. No active plan/access, with an expired school or personal record -> `tier: 'expired'`.
 *   4. No plan/access record at all -> `tier: 'free'`.
 *
 * Existing user work is ALWAYS readable and exportable (`readAndExportExistingAlwaysAllowed: true`),
 * even when `tier === 'expired'`.
 */
export async function resolveEntitlements(db, actor, env = {}, now = Date.now()) {
  const ts = normTimestamp(now);

  if (!actor) {
    return {
      tier: 'free',
      active: false,
      ...tierLimits('free', env),
      readAndExportExistingAlwaysAllowed: true,
      overlapNoteAr: 'تصفّح مجاني؛ تبقى القراءة والتصدير متاحة دون حذف لأي عمل.',
      expiresAt: null,
    };
  }

  if (!db) {
    throw new WisaaError(503, 'storage_unavailable', 'قاعدة البيانات غير متاحة للتحقق من الاستحقاقات.');
  }

  const inSchool = Boolean(actor.schoolId);
  const [school, personal] = await Promise.all([
    inSchool ? readSchoolPlan(db, actor.schoolId, ts) : Promise.resolve({exists: false, active: false, expired: false, expiresAt: null, cancelAt: null, seats: 0}),
    readPersonalAccess(db, actor, ts),
  ]);

  let tier;
  let active;
  let expiresAt;
  let overlapNoteAr;

  if (inSchool && school.active) {
    tier = 'school';
    active = true;
    expiresAt = school.expiresAt;
    overlapNoteAr = personal.active
      ? 'تعمل ضمن مساحة مدرسة بباقة فعّالة؛ تُطبَّق حدود باقة المدرسة هنا ويبقى اشتراكك الفردي محفوظًا وفعّالًا في مساحتك الشخصية دون تعارض أو فقدان.'
      : 'الاستحقاق الفعّال من باقة المدرسة النشطة؛ تبقى جميع أعمالك متاحة للقراءة والتصدير دائمًا.';
  } else if (personal.active) {
    tier = 'teacher';
    active = true;
    expiresAt = personal.expiresAt;
    if (inSchool && school.expired) {
      overlapNoteAr = 'انتهت باقة المدرسة الحالية؛ يستمر عملك بحدود باقة المعلم الفردية النشطة، وتبقى جميع أعمالك وتقاريرك السابقة متاحة للقراءة والتصدير دون حذف.';
    } else if (inSchool) {
      overlapNoteAr = 'لا توجد باقة مدرسية نشطة حاليًا؛ تُطبَّق حدود اشتراكك الفردي الفعّال، مع بقاء جميع أعمالك السابقة متاحة للقراءة والتصدير.';
    } else {
      overlapNoteAr = 'الاستحقاق الفعّال من اشتراك المعلم الفردي في المساحة الشخصية.';
    }
  } else if ((inSchool && school.expired) || personal.expired) {
    tier = 'expired';
    active = false;
    if (inSchool && school.expired && personal.expired) {
      expiresAt = Math.max(school.expiresAt, personal.expiresAt);
      overlapNoteAr = 'انتهت باقة المدرسة واشتراكك الفردي؛ لا يُحذف أي عمل محفوظ وتبقى القراءة والتصدير لأعمالك السابقة متاحة دائمًا.';
    } else if (inSchool && school.expired) {
      expiresAt = school.expiresAt;
      overlapNoteAr = 'انتهت باقة المدرسة؛ لا يُحذف أي عمل محفوظ وتبقى القراءة والتصدير لأعمالك وتقاريرك السابقة متاحة دائمًا.';
    } else {
      expiresAt = personal.expiresAt;
      overlapNoteAr = 'انتهى اشتراكك الفردي؛ لا يُحذف أي عمل محفوظ وتبقى القراءة والتصدير لأعمالك السابقة متاحة دائمًا.';
    }
  } else {
    tier = 'free';
    active = false;
    expiresAt = null;
    overlapNoteAr = inSchool
      ? 'لا توجد باقة مفعّلة للمدرسة أو الحساب الفردي؛ تعمل بحدود الباقة المجانية وتبقى القراءة والتصدير لأعمالك السابقة متاحة دائمًا.'
      : 'تعمل حاليًا بحدود الباقة المجانية؛ تبقى القراءة والتصدير لأعمالك السابقة متاحة دائمًا.';
  }

  return {
    tier,
    active,
    ...tierLimits(tier, env),
    schoolPlanExpired: Boolean(inSchool && school.expired),
    readAndExportExistingAlwaysAllowed: true,
    overlapNoteAr,
    expiresAt,
  };
}
