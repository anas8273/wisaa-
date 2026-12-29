// Wisa'a Family Portal & Guardian Digest Service (R29).
// Pure ESM (Cloudflare Workers + Node 22+, zero node: imports).
// Enforces strict child-only data boundaries: guardians see ONLY their linked child's
// learning progress & ONE actionable home support step — NEVER peer scores, class rankings,
// or private teacher behavior/referral notes.

import { WisaaError, newId, randomToken, sha256Hex, readCookie, cookieHeader } from './wisaa-http.mjs';
import { normalizeArabicName } from './analytics-engine.mjs';

export const GUARDIAN_COOKIE = '__Host-wisaa_guardian';
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ALLOWED_FREQ = new Set(['weekly', 'important_only', 'paused']);
const DAY_MS = 86_400_000;

const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const firstName = name => String(name || '').trim().split(/\s+/)[0] || 'الطالب';
const safeJson = (s, fb = {}) => { try { return JSON.parse(s); } catch { return fb; } };

const TIME_HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function generatePairingCode() {
  // Rejection sampling avoids modulo bias across the 31-char alphabet (31 * 8 = 248)
  const chars = [];
  while (chars.length < 8) {
    const buf = crypto.getRandomValues(new Uint8Array(16));
    for (const b of buf) {
      if (b < 248 && chars.length < 8) chars.push(CODE_ALPHABET[b % CODE_ALPHABET.length]);
    }
  }
  return `FAM-${chars.join('')}`;
}

function normalizePrefs(raw, base = null) {
  const prev = base && typeof base === 'object' ? base : {};
  const src = raw && typeof raw === 'object' ? raw : {};
  const hasFreq = Object.hasOwn(src, 'frequency') && ALLOWED_FREQ.has(src.frequency);
  const baseFreq = ALLOWED_FREQ.has(prev.frequency) ? prev.frequency : 'weekly';
  const frequency = hasFreq ? src.frequency : baseFreq;
  const quietStart = Object.hasOwn(src, 'quietStart') && TIME_HHMM_RE.test(String(src.quietStart || ''))
    ? String(src.quietStart)
    : (TIME_HHMM_RE.test(String(prev.quietStart || '')) ? String(prev.quietStart) : '21:00');
  const quietEnd = Object.hasOwn(src, 'quietEnd') && TIME_HHMM_RE.test(String(src.quietEnd || ''))
    ? String(src.quietEnd)
    : (TIME_HHMM_RE.test(String(prev.quietEnd || '')) ? String(prev.quietEnd) : '07:00');
  const paused = frequency === 'paused' || (Object.hasOwn(src, 'paused') ? src.paused === true : (!hasFreq && prev.paused === true));
  return { frequency: paused ? 'paused' : frequency, quietStart, quietEnd, paused };
}

export async function createFamilyLink(db, actor, body, now = Date.now()) {
  if (!body || typeof body !== 'object') throw new WisaaError(400, 'invalid_request', 'بيانات ربط ولي الأمر غير صالحة.');
  if (body.relationshipConfirmed !== true) {
    throw new WisaaError(400, 'relationship_confirmation_required', 'يلزم تأكيد صفة ولي الأمر قبل إصدار رمز المتابعة.');
  }
  const studentName = clip(body.studentName, 120);
  if (studentName.length < 2) {
    throw new WisaaError(400, 'student_name_required', 'أدخل اسم الطالب لربط ولي أمره.');
  }
  const studentRef = body.studentRef ? clip(body.studentRef, 80) : null;
  const days = Math.max(1, Math.min(30, Number(body.expiresDays || 14) || 14));
  const id = newId('fam');
  const code = generatePairingCode();
  const codeHash = await sha256Hex(code);
  const prefs = normalizePrefs(body.preferences);
  const storedPrefs = (actor.role === 'director' && actor.schoolId) ? { ...prefs, schoolWide: true } : prefs;
  const expiresAt = now + days * DAY_MS;

  await db.prepare(
    `INSERT INTO wisaa_family_links
     (id, scope_id, teacher_id, student_name, student_ref, code_hash, guardian_token_hash, prefs_json, relationship_confirmed, expires_at, claimed_at, revoked_at, created_at, updated_at)
     VALUES (?,?,?,?,?,?,NULL,?,1,?,NULL,NULL,?,?)`
  ).bind(id, actor.scopeId, actor.teacherId, studentName, studentRef, codeHash, JSON.stringify(storedPrefs), expiresAt, now, now).run();

  return {
    link: {
      id,
      studentFirstName: firstName(studentName),
      studentRef,
      state: 'pending',
      expiresAt,
      preferences: prefs,
    },
    pairingCode: code,
    shareUrl: `/wisaa/family?code=${encodeURIComponent(code)}`,
    noticeAr: 'شارك هذا الرمز مع ولي الأمر فقط. يعرض الموجز تقدم هذا الطالب وحده دون درجات زملائه أو الملاحظات الصفية الخاصة.',
  };
}

export async function listTeacherFamilyLinks(db, actor, now = Date.now()) {
  const where = ['scope_id=?'];
  const values = [actor.scopeId];
  if (actor.role !== 'director') {
    where.push('teacher_id=?');
    values.push(actor.teacherId);
  }
  const { results } = await db.prepare(
    `SELECT id, student_name, student_ref, prefs_json, expires_at, claimed_at, revoked_at, created_at
     FROM wisaa_family_links WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT 100`
  ).bind(...values).all();

  return (results || []).map(r => ({
    id: r.id,
    studentFirstName: firstName(r.student_name),
    studentRef: r.student_ref,
    state: r.revoked_at ? 'revoked' : (Number(r.expires_at) <= now ? 'expired' : (r.claimed_at ? 'linked' : 'pending')),
    expiresAt: r.expires_at,
    claimedAt: r.claimed_at,
    revokedAt: r.revoked_at,
    preferences: normalizePrefs(safeJson(r.prefs_json, {})),
  }));
}

export async function claimFamilyLink(db, body, now = Date.now()) {
  const rawCode = clip(body?.code, 32).toUpperCase().replace(/\s+/g, '');
  if (!/^FAM-[A-Z0-9]{8}$/.test(rawCode)) {
    throw new WisaaError(400, 'invalid_pairing_code', 'رمز متابعة ولي الأمر غير صالح (الصيغة: FAM-XXXXXXXX).');
  }
  const codeHash = await sha256Hex(rawCode);
  const row = await db.prepare('SELECT * FROM wisaa_family_links WHERE code_hash=?').bind(codeHash).first();
  if (!row || row.revoked_at !== null || row.expires_at <= now) {
    throw new WisaaError(404, 'family_link_unavailable', 'الرمز غير موجود أو منتهي الصلاحية أو مُلغى.');
  }
  if (row.claimed_at !== null) {
    throw new WisaaError(409, 'family_link_already_claimed', 'استُخدم هذا الرمز مسبقًا؛ اطلب من المعلم إصدار رمز جديد عند الحاجة.');
  }

  const token = randomToken(32);
  const tokenHash = await sha256Hex(token);
  const accessExpires = now + 30 * DAY_MS;
  const upd = await db.prepare(
    `UPDATE wisaa_family_links
     SET guardian_token_hash=?, claimed_at=?, expires_at=?, updated_at=?
     WHERE id=? AND claimed_at IS NULL AND revoked_at IS NULL AND expires_at>?`
  ).bind(tokenHash, now, accessExpires, now, row.id, now).run();
  if (!upd.meta?.changes) {
    throw new WisaaError(409, 'family_link_already_claimed', 'تعذر تفعيل الرمز؛ ربما استُخدم للتو.');
  }

  return {
    linkId: row.id,
    studentFirstName: firstName(row.student_name),
    expiresAt: accessExpires,
    setCookie: cookieHeader(GUARDIAN_COOKIE, token, 30 * 86400),
  };
}

async function resolveGuardianLink(db, request, now) {
  const token = readCookie(request, GUARDIAN_COOKIE);
  if (!/^[a-f0-9]{64}$/.test(token)) {
    throw new WisaaError(401, 'guardian_session_required', 'أدخل رمز متابعة ولي الأمر أولًا.');
  }
  const tokenHash = await sha256Hex(token);
  const row = await db.prepare('SELECT * FROM wisaa_family_links WHERE guardian_token_hash=?').bind(tokenHash).first();
  if (!row || row.revoked_at !== null || row.expires_at <= now) {
    throw new WisaaError(401, 'guardian_session_expired', 'انتهت صلاحية الربط أو أُلغي؛ تواصل مع المعلم.');
  }
  return row;
}

/**
 * Returns a strict child-only Arabic digest for the linked guardian.
 * Queries ONLY the linked student's own submissions and remedial focus skills inside `row.scope_id`.
 * Strictly omits classmate scores, rankings, and all `wisaa_teacher_records` (behavior/referrals).
 */
export async function getGuardianDigest(db, request, now = Date.now()) {
  const link = await resolveGuardianLink(db, request, now);
  const targetNorm = normalizeArabicName(link.student_name);
  const targetRef = link.student_ref ? String(link.student_ref).trim().toLowerCase() : null;

  // Scope strictly to the issuing teacher inside the exact same scope so peer teachers'
  // classes never collide or crowd out the linked student's submissions.
  // When the link was issued by a school director (schoolWide=true inside school scope),
  // read the linked student's submissions across the school scope while keeping strict
  // student_ref + normalized name matching and homonym refusal.
  const rawPrefs = safeJson(link.prefs_json, {});
  if (rawPrefs?.shareKind === 'learner_progress') {
    const lrnId = String(link.student_ref || '').trim();
    let att = [], rev = [];
    if (lrnId) {
      try {
        att = (await db.prepare("SELECT item_id,mode,earned,max_points,created_at FROM wisaa_attempts WHERE learner_id=? AND mode<>'restricted' ORDER BY created_at DESC LIMIT 40").bind(lrnId).all()).results || [];
        rev = (await db.prepare('SELECT skill_id,state FROM wisaa_reviews WHERE learner_id=? ORDER BY updated_at DESC LIMIT 20').bind(lrnId).all()).results || [];
      } catch {}
    }
    const snap = rawPrefs.progressSnapshot && typeof rawPrefs.progressSnapshot === 'object' ? rawPrefs.progressSnapshot : {}, sa = Array.isArray(snap.activities) ? snap.activities.slice(0, 12) : [];
    const iso = t => new Date(Number(t || link.updated_at)).toISOString().slice(0, 10);
    const recentItems = [
      ...sa.map(a => ({title: clip(a.title || a.subject || 'نشاط ملخص', 120), submittedOn: iso(a.at), statusAr: 'نشاط ملخص', attendanceStatus: 'graded', percent: Number.isFinite(Number(a.pct)) ? Math.max(0, Math.min(100, Math.round(Number(a.pct)))) : null})),
      ...att.slice(0, 10).map(r => ({title: 'تدريب (' + clip(r.item_id, 40) + ')', submittedOn: iso(r.created_at), statusAr: r.mode === 'reassessment' ? 'إعادة قياس' : 'تدريب ذاتي', attendanceStatus: 'graded', percent: Number(r.max_points) > 0 && r.earned != null ? Math.round((Number(r.earned) / Number(r.max_points)) * 100) : null})),
    ].slice(0, 12);
    const completedActivitiesCount = sa.length + new Set(att.map(r => r.item_id)).size;
    const focus = rev.find(r => r.state !== 'independent')?.skill_id || (Array.isArray(snap.reviewSkills) ? clip(snap.reviewSkills[0], 80) : null), first = firstName(link.student_name);
    return {
      linkId: link.id, shareKind: 'learner_progress', studentFirstName: first, completedActivitiesCount,
      lastPosition: snap.lastPosition ? {title: clip(snap.lastPosition.title, 120), at: Number(snap.lastPosition.at || 0)} : null,
      summaryAr: completedActivitiesCount ? `أتمّ «${first}» ${completedActivitiesCount} نشاطًا في مسار الملخصات والتعلّم.` : `لا توجد أنشطة مكتملة بعد.`,
      recentItems,
      homeActionStepAr: focus ? `راجع مع «${first}» مثالًا في «${focus}» ثم سؤالًا موازيًا.` : `شجّع «${first}» على متابعة نشاط قصير من آخر موضع.`,
      preferences: normalizePrefs(rawPrefs), expiresAt: link.expires_at,
      dataBoundaryNoticeAr: 'يعرض تقدم الطالب فقط حتى إلغاء الإذن، دون بيانات زملاء أو مفاتيح.',
    };
  }
  const isDirectorSchoolLink = Boolean(rawPrefs?.schoolWide) && String(link.scope_id || '').startsWith('school:');
  const where = isDirectorSchoolLink ? ['s.scope_id=?'] : ['s.scope_id=?', 'a.owner_id=?'];
  const binds = isDirectorSchoolLink ? [link.scope_id] : [link.scope_id, link.teacher_id];
  if (targetRef) {
    where.push("LOWER(TRIM(COALESCE(s.student_ref,'')))=?");
    binds.push(targetRef);
  }
  const subRows = await db.prepare(
    `SELECT s.id, s.assessment_id, s.student_name, s.student_ref, s.answers_json, s.earned, s.max_points, s.pending_manual, s.submitted_at,
            a.title AS assessment_title, a.policy_json
     FROM wisaa_assessment_submissions s
     JOIN wisaa_saved_assessments a ON a.id = s.assessment_id
     WHERE ${where.join(' AND ')}
     ORDER BY s.submitted_at DESC
     LIMIT 500`
  ).bind(...binds).all();

  // Strict child-only matching:
  // - When `student_ref` is bound on the link, BOTH normalized `student_ref` AND normalized `student_name`
  //   must match (never match on `student_ref` alone — prevents class-label leaks; never fall back to name-only).
  // - When `student_ref` is omitted, match exact normalized name, and if multiple distinct non-empty
  //   `student_ref` identifiers exist under the same name, refuse merging them to prevent cross-student leaks.
  const nameMatched = (subRows.results || []).filter(r => normalizeArabicName(r.student_name) === targetNorm);
  let childSubs;
  let ambiguityNoticeAr = null;
  if (targetRef) {
    childSubs = nameMatched.filter(r => r.student_ref && String(r.student_ref).trim().toLowerCase() === targetRef);
  } else {
    const distinctRefs = new Set(nameMatched.map(r => (r.student_ref ? String(r.student_ref).trim().toLowerCase() : '__blank__')));
    if (distinctRefs.size > 1) {
      childSubs = [];
      ambiguityNoticeAr = 'وُجد أكثر من طالب بالاسم نفسه بمعرّفات مختلفة؛ تواصل مع المعلم لإصدار رمز مرتبط بالمعرّف الفريد للطالب حفاظًا على الخصوصية.';
    } else {
      childSubs = nameMatched;
    }
  }

  const weaknessCounts = new Map();
  let gradedCount = 0;
  let pendingCount = 0;
  let absentCount = 0;
  let unrecordedCount = 0;
  let restrictedHiddenCount = 0;
  let pctSum = 0;

  const recentItems = childSubs.slice(0, 10).map(r => {
    const policy = safeJson(r.policy_json, {});
    const payload = safeJson(r.answers_json, {});
    const attStatus = typeof payload.attendanceStatus === 'string' ? payload.attendanceStatus : null;
    const isNonGradedRoster = attStatus === 'absent' || attStatus === 'unrecorded' || attStatus === 'exempt';
    const isPending = !isNonGradedRoster && Number(r.pending_manual || 0) > 0;
    const hideScore = !isNonGradedRoster && (Boolean(policy.restricted) || policy.revealScoreOnSubmit === false);
    const maxPts = Number(r.max_points || 0);
    const earned = (!isNonGradedRoster && !isPending && !hideScore && r.earned !== null && r.earned !== undefined) ? Number(r.earned) : null;
    const percent = (!isNonGradedRoster && !hideScore && earned !== null && maxPts > 0) ? Math.round((earned / maxPts) * 100) : null;

    if (attStatus === 'absent') {
      absentCount += 1;
    } else if (attStatus === 'unrecorded') {
      unrecordedCount += 1;
    } else if (isPending) {
      pendingCount += 1;
    } else if (hideScore) {
      restrictedHiddenCount += 1;
    } else if (percent !== null) {
      gradedCount += 1;
      pctSum += percent;
      for (const it of (Array.isArray(payload.items) ? payload.items : [])) {
        if (it.isCorrect === false && it.skillId) {
          weaknessCounts.set(it.skillId, (weaknessCounts.get(it.skillId) || 0) + 1);
        }
      }
    }

    const statusAr = attStatus === 'absent'
      ? 'غائب عن التقويم (لا تُحتسب درجة صفر)'
      : attStatus === 'unrecorded'
        ? 'لم يُرصد بعد'
        : attStatus === 'exempt'
          ? 'معفى من التقويم'
          : isPending
            ? 'قيد تصحيح المعلم (الدرجة النهائية لم تُعتمد بعد)'
            : (hideScore ? 'مُسلَّم (الدرجة محجوبة وفق سياسة الاختبار المقيد)' : 'مكتمل ومصحح');

    return {
      title: r.assessment_title,
      submittedOn: new Date(Number(r.submitted_at)).toISOString().slice(0, 10),
      statusAr,
      attendanceStatus: attStatus || (isPending ? 'grading' : 'graded'),
      percent: (isNonGradedRoster || isPending || hideScore) ? null : percent,
    };
  });

  const avgPct = gradedCount > 0 ? Math.round(pctSum / gradedCount) : null;
  const topWeakSkill = [...weaknessCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;

  let summaryAr;
  if (ambiguityNoticeAr) {
    summaryAr = ambiguityNoticeAr;
  } else if (!recentItems.length) {
    summaryAr = `لا توجد اختبارات مسلّمة مسجّلة لـ«${firstName(link.student_name)}» في هذه المساحة حتى الآن.`;
  } else if (avgPct === null) {
    if (absentCount > 0 && pendingCount === 0 && restrictedHiddenCount === 0) {
      summaryAr = `سُجّل غياب «${firstName(link.student_name)}» في ${absentCount} تقويم دون احتساب درجة صفر؛ تواصل مع المعلم لتحديد موعد إعادة التقييم عند الحاجة.`;
    } else if (unrecordedCount > 0 && pendingCount === 0 && restrictedHiddenCount === 0) {
      summaryAr = `توجد ${unrecordedCount} أنشطة تقويمية لـ«${firstName(link.student_name)}» لم تُرصد نتائجها بعد.`;
    } else {
      summaryAr = restrictedHiddenCount > 0 && pendingCount === 0
        ? `أتمّ «${firstName(link.student_name)}» ${recentItems.length} نشاطًا تقويميًا مقيدًا، والدرجات محجوبة وفق سياسة الاختبار حتى إعلان المعلم.`
        : `أتمّ «${firstName(link.student_name)}» ${recentItems.length} نشاطًا تقويميًا، وجميعها بانتظار إتمام تصحيح المعلم أو الإعلان الرسمي حاليًا.`;
    }
  } else {
    const extraBits = [
      pendingCount ? `${pendingCount} قيد تصحيح المعلم` : null,
      absentCount ? `${absentCount} غياب دون صفر` : null,
    ].filter(Boolean);
    summaryAr = `أتمّ «${firstName(link.student_name)}» ${gradedCount} تقويمًا مصححًا بمتوسط ${avgPct}%${extraBits.length ? ` (إضافة إلى ${extraBits.join(' و')})` : ''}.`;
  }

  const homeActionStepAr = topWeakSkill
    ? `خطوة منزلية مقترحة (10 دقائق): راجع مع «${firstName(link.student_name)}» مثالين هادئين في مهارة «${topWeakSkill}» واطلب منه شرح خطوات الحل بصوته دون استعجال.`
    : (avgPct !== null && avgPct >= 85
      ? `خطوة منزلية مقترحة (10 دقائق): عزّز ثقة «${firstName(link.student_name)}» وشجّعه على شرح فكرة درس اليوم لك أو حل سؤال تحدٍ واحد في مسار التعلّم.`
      : `خطوة منزلية مقترحة (10 دقائق): خصّص عشر دقائق هادئة لقراءة مسألة واحدة يوميًا ومناقشة خطوات فهم المطلوب قبل الحل.`);

  return {
    linkId: link.id,
    studentFirstName: firstName(link.student_name),
    summaryAr,
    recentItems,
    homeActionStepAr,
    preferences: normalizePrefs(safeJson(link.prefs_json, {})),
    expiresAt: link.expires_at,
    dataBoundaryNoticeAr: 'يعرض هذا الموجز بيانات هذا الطالب فقط دون درجات زملائه أو ترتيب الصف أو الملاحظات السلوكية الخاصة بالمعلم.',
  };
}

export async function updateGuardianPreferences(db, request, body, now = Date.now()) {
  const link = await resolveGuardianLink(db, request, now);
  const existing = safeJson(link.prefs_json, {});
  const prefs = normalizePrefs(body, existing);
  const stored = existing?.schoolWide === true ? { ...prefs, schoolWide: true } : prefs;
  await db.prepare('UPDATE wisaa_family_links SET prefs_json=?, updated_at=? WHERE id=?')
    .bind(JSON.stringify(stored), now, link.id).run();
  return { linkId: link.id, preferences: prefs };
}

export async function revokeFamilyLink(db, { actor = null, request = null } = {}, linkId, now = Date.now()) {
  if (actor && linkId) {
    const row = await db.prepare('SELECT id, teacher_id, scope_id FROM wisaa_family_links WHERE id=? AND scope_id=?')
      .bind(String(linkId), actor.scopeId).first();
    if (!row || (row.teacher_id !== actor.teacherId && actor.role !== 'director')) {
      throw new WisaaError(404, 'family_link_not_found', 'رابط المتابعة غير موجود في مساحتك.');
    }
    await db.prepare('UPDATE wisaa_family_links SET revoked_at=?, updated_at=? WHERE id=?').bind(now, now, row.id).run();
    return { revoked: true, linkId: row.id, setCookie: null };
  }
  if (request) {
    const link = await resolveGuardianLink(db, request, now);
    await db.prepare('UPDATE wisaa_family_links SET revoked_at=?, updated_at=? WHERE id=?').bind(now, now, link.id).run();
    return { revoked: true, linkId: link.id, setCookie: cookieHeader(GUARDIAN_COOKIE, '', 0) };
  }
  throw new WisaaError(401, 'unauthorized', 'يلزم تسجيل الدخول أو جلسة ولي أمر نشطة.');
}

function sanitizeProgressSnapshot(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const activities = Array.isArray(src.activities) ? src.activities.slice(0, 20).map(a => ({
    key: clip(a?.key, 80), title: clip(a?.title || a?.subject || 'نشاط ملخص', 120),
    pct: Number.isFinite(Number(a?.pct)) ? Math.max(0, Math.min(100, Math.round(Number(a.pct)))) : null,
    at: Number.isFinite(Number(a?.at)) ? Math.trunc(Number(a.at)) : null,
  })) : [];
  const reviewSkills = Array.isArray(src.reviewSkills) ? src.reviewSkills.slice(0, 10).map(s => clip(s, 80)).filter(Boolean) : [];
  const lastPosition = src.lastPosition && typeof src.lastPosition === 'object'
    ? { key: clip(src.lastPosition.key, 80), title: clip(src.lastPosition.title, 120), at: Number.isFinite(Number(src.lastPosition.at)) ? Math.trunc(Number(src.lastPosition.at)) : null }
    : null;
  return { activities, reviewSkills, lastPosition };
}

export async function createLearnerProgressShare(db, lrn, body = {}, now = Date.now()) {
  if (!lrn?.id) throw new WisaaError(401, 'learner_session_required', 'ابدأ جلسة تعلم أولًا قبل مشاركة التقدم.');
  if (body?.consentConfirmed === false) throw new WisaaError(422, 'consent_required', 'المشاركة مع ولي الأمر اختيارية وتتطلب موافقة صريحة.');
  const displayName = clip(body?.displayName || body?.studentName || 'الطالب', 80) || 'الطالب';
  const days = Math.max(1, Math.min(30, Number(body?.expiresDays || 14) || 14));
  const id = newId('fam'), code = generatePairingCode(), codeHash = await sha256Hex(code), expiresAt = now + days * DAY_MS;
  const prefs = { ...normalizePrefs(body?.preferences), shareKind: 'learner_progress', progressSnapshot: sanitizeProgressSnapshot(body?.progress) };
  await db.prepare(
    `INSERT INTO wisaa_family_links
     (id, scope_id, teacher_id, student_name, student_ref, code_hash, guardian_token_hash, prefs_json, relationship_confirmed, expires_at, claimed_at, revoked_at, created_at, updated_at)
     VALUES (?,?,?,?,?,?,NULL,?,1,?,NULL,NULL,?,?)`
  ).bind(id, 'learner:' + lrn.id, lrn.id, displayName, lrn.id, codeHash, JSON.stringify(prefs), expiresAt, now, now).run();
  return {
    linkId: id, shareCode: code, shareUrl: `/wisaa/family?code=${encodeURIComponent(code)}`,
    expiresAt, revocable: true, shareKind: 'learner_progress',
    noticeAr: 'مشاركة اختيارية تعرض ملخص تقدم الطالب فقط لولي الأمر حتى إلغاء الإذن، دون أي بيانات زملاء أو مفاتيح إجابة.',
  };
}

export async function revokeLearnerProgressShare(db, lrn, linkId, now = Date.now()) {
  if (!lrn?.id) throw new WisaaError(401, 'learner_session_required', 'يلزم جلسة تعلم نشطة لإلغاء المشاركة.');
  const res = await db.prepare('UPDATE wisaa_family_links SET revoked_at=?, updated_at=? WHERE id=? AND scope_id=? AND student_ref=?')
    .bind(now, now, String(linkId || ''), 'learner:' + lrn.id, lrn.id).run();
  if (!res.meta?.changes) throw new WisaaError(404, 'family_link_not_found', 'رابط مشاركة التقدم غير موجود.');
  return { revoked: true, linkId: String(linkId), revokedAt: now };
}

