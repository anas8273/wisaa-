import {packAssessment,readAssessment,rekeyStorage} from './assessment-images.mjs';
export {readAssessment};
// Persistent 25-Type Question Bank, Multi-Form Saved Assessments, Deterministic Grading
// Submissions, and Connected Analytics -> Intervention Plan + Locked Computed Report Engine.
// Pure ESM (Cloudflare Workers + Node 22+, zero node: imports).

import { WisaaError, newId, randomToken, sha256Hex, readCookie } from './wisaa-http.mjs';
import {
  WISAA_TRACKS,
  QUESTION_TYPES,
  validateQuestionRecord,
  buildMultiFormAssessment,
} from './content-engine.mjs';
import { gradeResponse, summarizeRekeyImpact } from './grading-engine.mjs';
import { readNoorSnapshot, noorReviewIssues, resolveNoorThresholds, analyzeCohortScores, analyzePrePostMatched, analyzeItemsAndSkills, normalizeArabicName, normalizeArabicDigits, parseRawScoreValue } from './analytics-engine.mjs';
import { buildArabicDocx, buildExamSheetDocx, buildExamKeyDocx, normalizeSaudiPrintOpts, fetchLocalSvgAssets, DOCX_MIME } from './docx-export.mjs';
import {fetchExamPrintAssets, examPrintFontStatus} from './exam-print-assets.mjs';
import { WISAA_MONO_PRINT_SVG, isEnglishModel } from './doc-math-qr.mjs';
import { buildZip } from './zip.mjs';
import { fitReportPayloadJson, prepareReportCreation, reportCreationStatements, getReport, prepareLinkedPlanReportUpdate, inspectReportSources } from './wisaa-reports.mjs';
import { requireScopedActor, operationIdentity, inputFingerprint, readCompletedOperation, commitGuardedOperation, entityRevision, revisionSql } from './wisaa-data-integrity.mjs';
import {compareExamVariants} from './authored-equivalence.mjs';
import {evaluateAssessmentReadiness} from './wisaa-question-validator.mjs';

const VALID_TRACK_IDS = new Set(WISAA_TRACKS.map(t => t.id));
const TRACK_BY_ID = new Map(WISAA_TRACKS.map(t => [t.id, t]));
const KNOWN_QTYPE_IDS = new Set(QUESTION_TYPES.map(t => t.id));
const SHARE_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // 31 unambiguous chars
const VALID_ASSESSMENT_STATUSES = new Set(['draft', 'assigned', 'closed']);
const VALID_REVIEW_STATUSES = new Set(['draft', 'pending_review', 'reviewed', 'approved', 'draft_needs_sme', 'deprecated']);

export const INTERVENTION_SOURCE_TYPES = Object.freeze({
  noor_import: 'استيراد نتائج من نظام نور',
  forms_import: 'استيراد نتائج Microsoft Forms',
  assessment: 'اختبار محفوظ في وِساع',
  nafes_card: 'بطاقة تشخيص نافس',
});

const round2 = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const safeNow = now => (Number.isFinite(Number(now)) && Number(now) > 0 ? Math.trunc(Number(now)) : Date.now());
const isPlainObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const LATE_GRACE_MS = 15000;
const SESSION_ACCESS_SECONDS = 7 * 24 * 60 * 60;
const ensuredV6Dbs = new WeakSet();

async function ensureV6Tables(db) {
  if (!db || ensuredV6Dbs.has(db)) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS wisaa_exam_recovery (assessment_id TEXT NOT NULL,student_key TEXT NOT NULL,code_hash TEXT NOT NULL UNIQUE,issued_by TEXT NOT NULL,reason TEXT NOT NULL,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL,consumed_at INTEGER,redeemed_token_hash TEXT,PRIMARY KEY(assessment_id,student_key))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS wisaa_exam_recovery_attempts (assessment_id TEXT NOT NULL,requester_hash TEXT NOT NULL,window_start INTEGER NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(assessment_id,requester_hash,window_start))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS wisaa_exam_access (assessment_id TEXT NOT NULL, student_key TEXT NOT NULL, token_hash TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, PRIMARY KEY(assessment_id, student_key), UNIQUE(assessment_id, token_hash))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS wisaa_exam_sessions (assessment_id TEXT NOT NULL, student_key TEXT NOT NULL, student_name TEXT NOT NULL, student_ref TEXT, form_code TEXT NOT NULL, started_at INTEGER NOT NULL, ends_at INTEGER NOT NULL, extra_minutes INTEGER NOT NULL DEFAULT 0, submitted_at INTEGER, last_draft_json TEXT, late_payload_json TEXT, PRIMARY KEY(assessment_id, student_key))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS wisaa_render_jobs (render_job_id TEXT PRIMARY KEY, scope_id TEXT NOT NULL, content_version_id TEXT NOT NULL, template TEXT NOT NULL, format TEXT NOT NULL, beneficiary TEXT NOT NULL, lang TEXT NOT NULL, settings_json TEXT NOT NULL, sha256 TEXT, created_at INTEGER NOT NULL)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS wisaa_external_result_links (school_scope TEXT NOT NULL, channel TEXT NOT NULL, external_form_id TEXT NOT NULL, response_id TEXT NOT NULL, content_version_id TEXT NOT NULL, student_id TEXT NOT NULL, submission_id TEXT NOT NULL, source_updated_at INTEGER NOT NULL, payload_hash TEXT NOT NULL, PRIMARY KEY(school_scope, channel, external_form_id, response_id))`),
    db.prepare(`CREATE TABLE IF NOT EXISTS wisaa_bank_question_media (question_id TEXT NOT NULL, scope_id TEXT NOT NULL, owner_id TEXT NOT NULL, digest TEXT NOT NULL CHECK(length(digest)=64), src TEXT NOT NULL CHECK(length(src)<=1048576), PRIMARY KEY(question_id, digest))`),
  ]);
  ensuredV6Dbs.add(db);
}

async function deriveStudentKey(studentRef, studentName, clientToken = '') {
  const rawRef = studentRef ? normalizeArabicDigits(String(studentRef)).trim().toLowerCase() : '';
  if (rawRef) return `ref:${rawRef}`;
  const normName = normalizeArabicName(studentName);
  const tok = clip(clientToken, 120);
  const h = await sha256Hex(`${normName}|${tok}`);
  return `stu:${h.slice(0, 32)}`;
}

const examCookieName = code => '__Secure-wisaa_exam_' + clip(code, 40).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
export function readAssessmentSessionToken(request, code) {
  return readCookie(request, examCookieName(code));
}
export function assessmentSessionCookie(code, token) {
  if (!token) return `${examCookieName(code)}=; Path=/api/wisaa/assessments/join; Secure; HttpOnly; SameSite=Lax; Max-Age=0`;
  return `${examCookieName(code)}=${token}; Path=/api/wisaa/assessments/join; Secure; HttpOnly; SameSite=Lax; Max-Age=${SESSION_ACCESS_SECONDS}`;
}
function allowsSessionlessPractice(policy) {
  return policy.sessionMode === 'practice' && policy.allowSessionlessPractice === true && !policy.restricted && Number(policy.durationMinutes) === 0;
}
async function requireExamSession(db, row, token, body = {}, now = Date.now()) {
  await ensureV6Tables(db);
  if (!/^[a-f0-9]{64}$/.test(String(token || ''))) throw new WisaaError(401, 'student_session_required', 'ابدأ جلسة الاختبار من هذا المتصفح أولًا؛ الاسم أو الرقم وحدهما لا يتيحان استعادة الإجابات.');
  const access = await db.prepare('SELECT student_key FROM wisaa_exam_access WHERE assessment_id=? AND token_hash=? AND expires_at>?')
    .bind(row.id, await sha256Hex(token), now).first();
  if (!access) throw new WisaaError(403, 'student_session_invalid', 'اعتماد جلسة الطالب غير صالح لهذا الاختبار؛ ارجع إلى المتصفح الذي بدأت منه أو تواصل مع المعلم.');
  const sess = await db.prepare('SELECT * FROM wisaa_exam_sessions WHERE assessment_id=? AND student_key=?').bind(row.id, access.student_key).first();
  if (!sess) throw new WisaaError(409, 'session_not_found', 'لم تكتمل جلسة الاختبار؛ أعد فتحها من هذا المتصفح.');
  if ((body.studentKey && String(body.studentKey) !== sess.student_key)
      || (body.studentRef && normalizeArabicDigits(String(body.studentRef)).trim().toLowerCase() !== normalizeArabicDigits(String(sess.student_ref || '')).trim().toLowerCase())
      || ((body.studentName || body.name) && normalizeArabicName(body.studentName || body.name) !== normalizeArabicName(sess.student_name))) {
    throw new WisaaError(403, 'student_session_mismatch', 'بيانات الطلب لا تطابق جلسة الطالب؛ لم تُحفظ إجابات ولم يتغير الوقت.');
  }
  return sess;
}

function safeJsonParse(str, fallback = null) {
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

function rowToBankQuestion(row) {
  if (!row) return null;
  const payload = safeJsonParse(row.payload_json, {}) || {};
  return {
    ...payload,
    id: row.id,
    scopeId: row.scope_id,
    ownerId: row.owner_id,
    trackId: row.track_id,
    qtype: row.qtype,
    type: payload.type || row.qtype,
    subject: row.subject ?? payload.subject ?? null,
    grade: row.grade ?? payload.grade ?? null,
    skillId: row.skill_id ?? payload.skillId ?? null,
    difficulty: row.difficulty ?? payload.difficulty ?? null,
    sourceType: row.source_type ?? payload.sourceType ?? 'teacher_authored',
    reviewStatus: row.review_status ?? payload.reviewStatus ?? 'draft',
    version: Number(row.version) || 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function bankMediaSlots(obj) {
  const out = [];
  const collect = n => {
    if (!isPlainObject(n)) return;
    if (isPlainObject(n.media) && typeof n.media.src === 'string') out.push([n.media, 'src']);
    if (isPlainObject(n.media) && typeof n.media.fallbackSrc === 'string') out.push([n.media, 'fallbackSrc']);
    if (typeof n.img === 'string') out.push([n, 'img']);
    for (const k of ['options', 'items', 'targets', 'subQuestions']) {
      if (Array.isArray(n[k])) n[k].forEach(collect);
    }
  };
  collect(obj);
  return out;
}
async function packBankPayload(payload) {
  const raw = JSON.stringify(payload);
  if (raw.length > 262144) throw new WisaaError(413, 'question_payload_too_large', 'حجم بيانات السؤال يتجاوز الحد المسموح (256 كيلوبايت).');
  if (raw.length <= 60000) return {json: raw, media: new Map()};
  const copy = JSON.parse(raw), media = new Map(), refs = [];
  for (const [i, [parent, key]] of bankMediaSlots(copy).entries()) {
    const src = parent[key];
    if (!/^data:image\/(?:png|jpeg|webp);base64,/i.test(src)) continue;
    const digest = await sha256Hex(src);
    media.set(digest, src);
    refs.push([i, digest]);
    parent[key] = '';
  }
  if (refs.length) copy._mediaSlots = refs;
  const packed = JSON.stringify(copy);
  if (packed.length > 60000) throw new WisaaError(413, 'question_payload_too_large', 'حجم نص السؤال دون الصور يتجاوز الحد المسموح (60 كيلوبايت).');
  return {json: packed, media};
}
async function hydrateBankQuestion(db, q) {
  if (!q || !Array.isArray(q._mediaSlots) || !q._mediaSlots.length) return q;
  await ensureV6Tables(db);
  const {results = []} = await db.prepare('SELECT digest, src FROM wisaa_bank_question_media WHERE question_id=? AND scope_id=? AND owner_id=?')
    .bind(q.id, q.scopeId, q.ownerId).all();
  const byDigest = new Map(results.map(r => [r.digest, r.src]));
  const slots = bankMediaSlots(q);
  for (const [i, digest] of q._mediaSlots) {
    if (slots[i] && byDigest.has(digest)) slots[i][0][slots[i][1]] = byDigest.get(digest);
  }
  delete q._mediaSlots;
  return q;
}

/**
 * Validates any of the 25 Wisa'a question types via validateQuestionRecord() and persists
 * the question in `wisaa_bank_questions` scoped strictly to `actor.scopeId`.
 */
export async function saveBankQuestion(db, actor, body, now = Date.now()) {
  if (!isPlainObject(body)) {
    throw new WisaaError(400, 'invalid_question', 'بيانات السؤال غير صالحة.');
  }
  const ts = safeNow(now);
  const rawType = clip(body.type || body.qtype, 60);
  const rawTrackId = clip(body.trackId || body.track_id || 'general-ed', 60) || 'general-ed';
  if (!VALID_TRACK_IDS.has(rawTrackId)) {
    throw new WisaaError(422, 'unknown_track', `المسار غير معروف: ${rawTrackId}`);
  }

  const candidate = {
    ...body,
    type: rawType,
    trackId: rawTrackId,
    skillId: body.skillId ?? body.skill_id ?? null,
    sourceType: body.sourceType ?? body.source_type ?? 'teacher_authored',
    reviewStatus: body.reviewStatus ?? body.review_status ?? undefined,
  };

  const check = validateQuestionRecord(candidate);
  if (!check.valid) {
    throw new WisaaError(
      422,
      'invalid_question',
      `تعذر حفظ السؤال لعدم استيفاء شروط نوعه: ${check.errors.join('، ')}`,
      { errors: check.errors, warnings: check.warnings }
    );
  }

  const norm = check.normalized;
  const reviewStatus = VALID_REVIEW_STATUSES.has(norm.reviewStatus) ? norm.reviewStatus : 'draft';
  const difficulty = norm.difficulty ?? null;

  // Preserve safe optional structural fields used by specific question types (e.g. image_labeling, color_quantity, rewrite).
  const payload = {
    ...norm,
    trackId: rawTrackId,
    difficulty,
    reviewStatus,
    ...(Array.isArray(body.labelBank) ? { labelBank: body.labelBank.map(v => clip(v, 120)).slice(0, 40) } : {}),
    ...(Array.isArray(body.cells) ? { cells: body.cells.map(v => clip(v, 40)).slice(0, 100) } : {}),
    ...(typeof body.modelAnswer === 'string' ? { modelAnswer: clip(body.modelAnswer, 4000) } : {}),
    ...(body.shuffleOptions === false ? { shuffleOptions: false } : {}),
  };

  let existing = null;
  if (typeof body.id === 'string' && body.id.trim()) {
    existing = await db.prepare('SELECT id, owner_id, version, review_status, created_at FROM wisaa_bank_questions WHERE id=? AND scope_id=?')
      .bind(body.id.trim(), actor.scopeId).first();
  }

  const id = existing ? existing.id : newId('bq');
  const version = existing ? (Number(existing.version) || 1) + 1 : 1;
  if (existing && existing.owner_id !== actor.teacherId) {
    throw new WisaaError(403, 'not_question_owner', 'لا تملك صلاحية تعديل سؤال أنشأه معلم آخر.');
  }
  if (existing && existing.review_status === 'deprecated') {
    throw new WisaaError(409, 'question_deprecated', 'هذا الإصدار من السؤال مؤرشف وموقوف (deprecated) ولا يمكن تعديله أو إعادته؛ عدّل الإصدار الأحدث.');
  }

  payload.id = id;
  payload.version = String(version);

  const {json: payloadJson, media: bankMedia} = await packBankPayload(payload);

  const subject = norm.subject ? clip(norm.subject, 80) : null;
  const grade = norm.grade ? clip(norm.grade, 80) : null;
  const skillId = norm.skillId ? clip(norm.skillId, 120) : null;

  const writeStmt = existing
    ? db.prepare(
        `UPDATE wisaa_bank_questions
         SET track_id=?, qtype=?, subject=?, grade=?, skill_id=?, difficulty=?, source_type=?, review_status=?, version=?, payload_json=?, updated_at=?
         WHERE id=? AND scope_id=?`
      ).bind(rawTrackId, norm.type, subject, grade, skillId, difficulty, norm.sourceType, reviewStatus, version, payloadJson, ts, id, actor.scopeId)
    : db.prepare(
        `INSERT INTO wisaa_bank_questions
         (id, scope_id, owner_id, track_id, qtype, subject, grade, skill_id, difficulty, source_type, review_status, version, payload_json, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
      ).bind(id, actor.scopeId, actor.teacherId, rawTrackId, norm.type, subject, grade, skillId, difficulty, norm.sourceType, reviewStatus, version, payloadJson, ts, ts);

  if (bankMedia.size) {
    await ensureV6Tables(db);
    await db.batch([
      writeStmt,
      db.prepare('DELETE FROM wisaa_bank_question_media WHERE question_id=? AND scope_id=? AND owner_id=?').bind(id, actor.scopeId, actor.teacherId),
      ...Array.from(bankMedia, ([digest, src]) =>
        db.prepare('INSERT INTO wisaa_bank_question_media (question_id, scope_id, owner_id, digest, src) VALUES (?,?,?,?,?)')
          .bind(id, actor.scopeId, actor.teacherId, digest, src)),
    ]);
  } else {
    await writeStmt.run();
  }

  const saved = await db.prepare('SELECT * FROM wisaa_bank_questions WHERE id=? AND scope_id=?').bind(id, actor.scopeId).first();
  return {
    ...(await hydrateBankQuestion(db, rowToBankQuestion(saved))),
    warnings: check.warnings,
    updated: Boolean(existing),
  };
}

/**
 * Lists saved bank questions scoped to `actor.scopeId` with optional track/type/skill filters.
 */
export async function listBankQuestions(db, actor, { trackId, qtype, type, skillId, subject, grade, difficulty, includeDeprecated, limit = 100 } = {}) {
  const where = ['scope_id=?','owner_id=?'];
  const values = [actor.scopeId,actor.teacherId];
  if (includeDeprecated !== '1' && includeDeprecated !== true) {
    where.push("review_status!='deprecated'");
  }

  const effTrack = clip(trackId, 60);
  if (effTrack) {
    where.push('track_id=?');
    values.push(effTrack);
  }
  const effType = clip(qtype || type, 60);
  if (effType) {
    if (!KNOWN_QTYPE_IDS.has(effType)) return [];
    where.push('qtype=?');
    values.push(effType);
  }
  const effSkill = clip(skillId, 120);
  if (effSkill) {
    where.push('skill_id=?');
    values.push(effSkill);
  }
  const effSubject = clip(subject, 80);
  if (effSubject) {
    where.push('subject=?');
    values.push(effSubject);
  }
  const effGrade = clip(grade, 80);
  if (effGrade) {
    where.push('grade=?');
    values.push(effGrade);
  }
  const effDiff = clip(difficulty, 30);
  if (effDiff) {
    where.push('difficulty=?');
    values.push(effDiff);
  }

  const cap = Math.max(1, Math.min(200, Number(limit) || 100));
  values.push(cap);
  const { results } = await db.prepare(
    `SELECT * FROM wisaa_bank_questions WHERE ${where.join(' AND ')} ORDER BY updated_at DESC LIMIT ?`
  ).bind(...values).all();

  return Promise.all((results || []).map(r => hydrateBankQuestion(db, rowToBankQuestion(r))));
}

function makeShareCode() {
  const hex = randomToken(8); // 16 hex chars -> 8 bytes
  let code = '';
  for (let i = 0; i < 8; i++) {
    const byte = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    code += SHARE_CODE_ALPHABET[byte % SHARE_CODE_ALPHABET.length];
  }
  return code;
}

async function uniqueShareCode(db) {
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = makeShareCode();
    const hit = await db.prepare('SELECT 1 FROM wisaa_saved_assessments WHERE share_code=?').bind(code).first();
    if (!hit) return code;
  }
  throw new WisaaError(503, 'share_code_busy', 'تعذر توليد رمز مشاركة فريد؛ أعد المحاولة.');
}

export async function loadBankQuestionsByIds(db, scopeId, ids, strict = false, ownerId) {
  const cleanIds = [...new Set(ids.map(v => String(v || '').trim()).filter(Boolean))].slice(0, 200);
  if (!cleanIds.length) return { found: [], missing: [] };
  const byId = new Map();
  const chunkSize = 50;
  for (let i = 0; i < cleanIds.length; i += chunkSize) {
    const batch = cleanIds.slice(i, i + chunkSize);
    const placeholders = batch.map(() => '?').join(',');
    const { results } = await db.prepare(
      `SELECT * FROM wisaa_bank_questions WHERE scope_id=? AND id IN (${placeholders})`
    ).bind(scopeId, ...batch).all();
    for (const row of results || []) {
      if (ownerId !== undefined && row.owner_id !== ownerId) continue;
      if (strict && !isPlainObject(safeJsonParse(row.payload_json))) {
        throw new WisaaError(422,'bank_question_unreadable','تعذّرت قراءة سؤال محفوظ. راجع أسئلة البنك قبل إسناد الاختبار.');
      }
      byId.set(row.id, await hydrateBankQuestion(db, rowToBankQuestion(row)));
    }
  }
  const found = [];
  const missing = [];
  for (const id of cleanIds) {
    if (byId.has(id)) found.push(byId.get(id));
    else missing.push(id);
  }
  return { found, missing };
}

function enrichFormItemWithFrozenQuestion(formItem, src) {
  if (!src) return formItem;
  return {
    // Frozen structural metadata needed for student rendering & deterministic grading
    skillId: src.skillId ?? null,
    skills: Array.isArray(src.skills) && src.skills.length ? [...src.skills] : (src.skillId ? [src.skillId] : []),
    difficulty: src.difficulty ?? null,
    subject: src.subject || null,
    grade: src.grade || null,
    explanation: src.explanation || '',
    media: src.media ?? null,
    passage: src.passage ?? null,
    audio: src.audio ?? null,
    subQuestions: Array.isArray(src.subQuestions) ? src.subQuestions : null,
    nodes: src.nodes ?? null,
    startNode: src.startNode ?? null,
    items: Array.isArray(src.items) ? src.items : null,
    targets: Array.isArray(src.targets) ? src.targets : null,
    acceptedAnswers: Array.isArray(src.acceptedAnswers) ? src.acceptedAnswers : null,
    tolerance: src.tolerance ?? null,
    unit: src.unit ?? null,
    rubric: Array.isArray(src.rubric) ? src.rubric : null,
    letter: src.letter ?? null,
    strokeHint: src.strokeHint ?? null,
    ...(Array.isArray(src.labelBank) ? { labelBank: src.labelBank } : {}),
    ...(Array.isArray(src.cells) ? { cells: src.cells } : {}),
    ...(typeof src.modelAnswer === 'string' ? { modelAnswer: src.modelAnswer } : {}),
    // Authoritative multi-form slot, shuffled options, and fixed-ID answer key always take precedence
    ...formItem,
  };
}

async function buildAuthoredAssessmentForms(body, primaryPool, blueprint, trackId) {
  const rawForms = body.authoredForms, labels = ['أ', 'ب', 'ج', 'د'];
  const invalid = (code, message, extra = {}) => { throw new WisaaError(422, code, message, extra); };
  if (!Array.isArray(rawForms) || !rawForms.length || rawForms.length > 4 || (body.formCount != null && Number(body.formCount) !== rawForms.length)) invalid('invalid_authored_forms', 'حدّد من نموذج مؤلف واحد إلى أربعة، مع عدد نماذج مطابق.');
  const identityRecord = question => {
    const content = {...question, options:[...(question.options || [])].sort((a, b) => String(a.id).localeCompare(String(b.id))), answerKey:['mcq','missing_letter','harakat_practice'].includes(question.type) ? question.correctOptionId ?? question.answerKey : question.answerKey};
    if (question.type === 'multi_select' && Array.isArray(content.answerKey)) content.answerKey = [...content.answerKey].map(String).sort();
    for (const key of ['humanExpertVerified','reviewStatus','reviewWarnings','needsHumanReview','correctIndex','correctIndices','correctOptionId','correctOptionIds','correctOptionText','correctSlotLetter','c','key','correct']) delete content[key];
    if (Array.isArray(content.subQuestions)) content.subQuestions = content.subQuestions.map(identityRecord);
    return content;
  };
  const identity = question => inputFingerprint(identityRecord(question));
  const primaryIds = primaryPool.map(question => question.id);
  const primaryHashes = new Map(await Promise.all(primaryPool.map(async question => [question.id, await identity(question)])));
  const sharedIds = new Map(), questions = [], forms = [];
  let expectedCount = 0, expectedPoints = 0;
  for (let index = 0; index < rawForms.length; index++) {
    const form = rawForms[index];
    if (!isPlainObject(form) || form.formCode !== labels[index] || !Array.isArray(form.questions) || !form.questions.length || form.questions.length > 200 || (index === 0 ? form.kind !== 'primary' : !['independent_variant','shuffled_copy'].includes(form.kind))) invalid('invalid_authored_form', 'بيانات النموذج المؤلف أو رمزه أو عدد أسئلته غير صالحة.', {formIndex:index + 1});
    const items = [], seen = new Set();
    for (const raw of form.questions) {
      if (!isPlainObject(raw) || typeof raw.id !== 'string' || !raw.id.trim() || raw.id.length > 120 || seen.has(raw.id)) invalid('authored_form_question_identity', 'يحتاج كل سؤال إلى معرّف ثابت وفريد داخل النموذج.', {formIndex:index + 1});
      seen.add(raw.id);
      const check = validateQuestionRecord({...raw, trackId:raw.trackId || trackId});
      if (!check.valid) invalid('invalid_authored_question', 'يتضمن النموذج المؤلف سؤالًا غير صالح.', {formIndex:index + 1, questionId:raw.id, errors:check.errors});
      // Client metadata never certifies expert approval or form equivalence.
      const question = {...check.normalized, humanExpertVerified:false, reviewStatus:'draft'};
      const hash = await identity(question);
      if (sharedIds.has(question.id) && sharedIds.get(question.id) !== hash) invalid('authored_form_id_conflict', 'استُخدم معرّف السؤال نفسه لمحتوى مختلف بين النماذج.', {questionId:question.id});
      sharedIds.set(question.id, hash);
      if (index === 0 && primaryHashes.get(question.id) !== hash) invalid('authored_primary_mismatch', 'يجب أن يطابق النموذج الأول أسئلة الاختبار الأساسية.');
      items.push(question);
    }
    if (index === 0 && (items.length !== primaryIds.length || items.some((question, slot) => question.id !== primaryIds[slot]))) invalid('authored_primary_mismatch', 'يجب أن يطابق النموذج الأول ترتيب ومعرّفات الأسئلة الأساسية.');
    const total = round2(items.reduce((sum, question) => sum + question.points, 0));
    if (index === 0) { expectedCount = items.length; expectedPoints = total; }
    else if (items.length !== expectedCount || Math.abs(total - expectedPoints) >= .005) invalid('authored_form_totals_mismatch', 'يجب أن تتساوى أعداد الأسئلة ومجاميع الدرجات بين النماذج المؤلفة.', {formIndex:index + 1, expectedCount, expectedPoints, actualCount:items.length, actualPoints:total});
    const readiness = evaluateAssessmentReadiness(items, {...body, ...body.blueprint, teacherApproved:false});
    if (readiness.hasCriticalErrors) invalid('invalid_authored_form_content', 'يتضمن النموذج المؤلف خطأً حرجًا؛ صحّحه قبل حفظ نموذج بديل.', {formIndex:index + 1, criticalErrors:readiness.criticalErrors});
    const built = buildMultiFormAssessment({id:blueprint.id, title:blueprint.title, version:blueprint.version, durationMinutes:blueprint.durationMinutes, seed:blueprint.seed, totalQuestions:items.length, shuffleOptions:false, bubbleSheetCapacity:blueprint.bubbleSheetCapacity}, items, 1);
    const result = built.forms[0], formCode = `FORM-${labels[index]}`;
    if (built.gaps.length || result.items.length !== items.length) invalid('authored_form_gap', 'تعذر حفظ جميع أسئلة النموذج المؤلف دون استبدال أو تكرار.');
    forms.push({...result, formCode, formId:`${blueprint.id}_${formCode}_v${blueprint.version}`, labelAr:`النموذج (${labels[index]})`, kind:form.kind, humanEquivalenceVerified:false, statisticalEquivalenceClaim:false, equivalenceBasis:'teacher_authored_unverified', equivalenceNoteAr:'أسئلة مؤلفة محفوظة لكل نموذج؛ لا يُدّعى التكافؤ الإحصائي أو اعتماد مختص دون دليل مستقل.', answerKeyReview:readiness.answerKeyReview});
    if (form.kind === 'independent_variant') {
      // Compare only the authoritative question arrays. Ignore client-supplied
      // sections, duplicate items and assertions of prior equivalence.
      const checked = compareExamVariants(rawForms[0].questions, {kind:form.kind, questions:form.questions}, body);
      forms[index].equivalenceNoteAr = checked.equivalenceScopeAr;
      forms[index].declaredBlueprintMatched = checked.equivalent;
    }
    questions.push(...items);
  }
  const requestedPoints = body.totalPoints ?? body.blueprint?.totalPoints;
  if (requestedPoints != null && (!Number.isFinite(Number(requestedPoints)) || Math.abs(Number(requestedPoints) - expectedPoints) >= .005)) invalid('points_sum_mismatch', 'مجموع درجات النماذج المؤلفة لا يطابق المجموع المطلوب.');
  const requestedCount = blueprint.totalQuestions ?? blueprint.questionPlan?.requestedCount ?? body.requestedCount;
  if (requestedCount != null && Number(requestedCount) !== expectedCount) invalid('authored_form_count_mismatch', 'عدد أسئلة النماذج المؤلفة لا يطابق العدد المطلوب.');
  return {forms, gaps:[], questions};
}

/**
 * Builds a multi-form (default 4 forms A-D) assessment using buildMultiFormAssessment()
 * from saved bank questionIds and/or inline validated questions, persists to `wisaa_saved_assessments`
 * with a unique 8-char share_code, fixed question/option IDs, and grading policy version.
 * Reports exact bank gaps without silent padding.
 */
export async function createSavedAssessment(db, actor, body, now = Date.now(), checkedBank = null) {
  if (!isPlainObject(body)) {
    throw new WisaaError(400, 'invalid_request', 'بيانات الاختبار غير صالحة.');
  }
  // Bind an editor's in-flight request to the session it began in.
  const {expectedScopeId,expectedOwnerId,...content}=body;
  if (('expectedScopeId' in body || 'expectedOwnerId' in body) &&
      (!actor?.teacherId || !actor?.scopeId || expectedScopeId!==actor.scopeId || expectedOwnerId!==actor.teacherId)) {
    throw new WisaaError(409,'assessment_context_changed','تغيّر الحساب أو المدرسة. لم يُحفظ الاختبار. راجع المسودة في حسابك.');
  }
  const ts = safeNow(now);
  const title = clip(body.title || body.blueprint?.title, 200) || 'اختبار متعدد النماذج';
  const trackId = clip(body.trackId || body.track_id || 'general-ed', 60) || 'general-ed';
  if (!VALID_TRACK_IDS.has(trackId)) {
    throw new WisaaError(422, 'unknown_track', `المسار غير معروف: ${trackId}`);
  }
  const status = VALID_ASSESSMENT_STATUSES.has(body.status) ? body.status : 'draft';
  const formCount = Math.max(1, Math.min(12, Number(body.formCount ?? 4) || 4));

  const pool = [];
  const seenIds = new Set();
  let missingQuestionIds = [];

  if (Array.isArray(body.questionIds) && body.questionIds.length) {
    // The assignment route supplies its already verified, scope-bound snapshot.
    // Never read this value from the client request body.
    const loaded = checkedBank ?? await loadBankQuestionsByIds(db, actor.scopeId, body.questionIds, status === 'assigned', actor.teacherId);
    missingQuestionIds = loaded.missing;
    const deprecatedIds = loaded.found.filter(q => q.reviewStatus === 'deprecated').map(q => q.id);
    if (deprecatedIds.length) {
      throw new WisaaError(
        422,
        'deprecated_question_blocked',
        `لا يمكن إسناد أسئلة ملغاة/محدّثة (${deprecatedIds.join('، ')}) إلى اختبار جديد؛ استخدم الإصدار الأحدث من السؤال.`,
        { deprecatedIds }
      );
    }
    for (const q of loaded.found) {
      if (!seenIds.has(q.id)) {
        seenIds.add(q.id);
        pool.push(q);
      }
    }
  }

  if (Array.isArray(body.questions) && body.questions.length) {
    const invalidQuestions = [];
    body.questions.slice(0, 200).forEach((raw, idx) => {
      const check = validateQuestionRecord({ ...raw, type: raw?.type || raw?.qtype, trackId: raw?.trackId || trackId });
      if (!check.valid) {
        invalidQuestions.push({ index: idx + 1, errors: check.errors });
        return;
      }
      const norm = {
        ...check.normalized,
        ...(Array.isArray(raw.labelBank) ? { labelBank: raw.labelBank } : {}),
        ...(Array.isArray(raw.cells) ? { cells: raw.cells } : {}),
        ...(typeof raw.modelAnswer === 'string' ? { modelAnswer: raw.modelAnswer } : {}),
        ...(raw.shuffleOptions === false ? { shuffleOptions: false } : {}),
      };
      if (!seenIds.has(norm.id)) {
        seenIds.add(norm.id);
        pool.push(norm);
      }
    });
    if (invalidQuestions.length) {
      throw new WisaaError(
        422,
        'invalid_questions',
        `يوجد ${invalidQuestions.length} سؤال غير صالح؛ صحّح الأسئلة قبل بناء الاختبار.`,
        { invalidQuestions }
      );
    }
  }

  // If neither questionIds nor inline questions were supplied, allow loading the actor's bank for a blueprint.
  if (!pool.length && !(Array.isArray(body.questionIds) && body.questionIds.length) && Array.isArray(body.blueprint?.skills) && body.blueprint.skills.length) {
    const bankItems = await listBankQuestions(db, actor, { trackId: body.blueprint.trackId || trackId, limit: 200 });
    for (const q of bankItems) {
      if (!seenIds.has(q.id)) {
        seenIds.add(q.id);
        pool.push(q);
      }
    }
  }

  if (!pool.length) {
    throw new WisaaError(
      422,
      'question_pool_required',
      'لا توجد أسئلة متاحة لبناء الاختبار؛ أضف أسئلة صالحة من البنك أو مباشرة دون ملء وهمي.',
      { missingQuestionIds }
    );
  }

  if (body.questions?.length>200) throw new WisaaError(422,'too_many_questions','الحد ٢٠٠ سؤال. لم يُحفظ جزء من الاختبار.');
  const key=body.operationKey;
  if (key!==undefined && (typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key))) throw new WisaaError(422,'invalid_operation_key','راجع رقم طلب الإسناد.');
  const assessmentId = key ? 'asm_'+(await sha256Hex(JSON.stringify([actor.scopeId,actor.teacherId,key]))).slice(0,32) : newId('asm');
  // The operation id is scoped, and cannot be reused for a changed payload.
  const requestHash=key?await sha256Hex(JSON.stringify([content,pool])):null;
  const previous=async()=>{
    const row=await db.prepare('SELECT * FROM wisaa_saved_assessments WHERE id=? AND scope_id=? AND owner_id=?').bind(assessmentId,actor.scopeId,actor.teacherId).first();
    if(!row)return null;
    const policy=JSON.parse(row.policy_json);
    if(policy.requestHash!==requestHash||row.version!==1||row.status!==status||
       (row.status==='assigned'&&!shareLifecycleFields(row,policy,ts).shareActive))
      throw new WisaaError(409,'assessment_request_conflict','تغيّر الاختبار أو انتهت صلاحيته. افتح النسخة المحفوظة قبل الإسناد مجددًا.');
    const stored=await readAssessment(db,row);
    return {...stored,id:assessmentId,scopeId:row.scope_id,ownerId:row.owner_id,trackId:row.track_id,
      shareCode:row.share_code,status:row.status,policy,questionCount:stored.forms[0].questionCount,
      createdAt:row.created_at,updatedAt:row.updated_at,replayed:true};
  };
  if(key){const done=await previous();if(done)return done;}

  const shareCode = await uniqueShareCode(db);
  const trackMeta = TRACK_BY_ID.get(trackId);
  const rawPolicy = isPlainObject(body.policy) ? body.policy : {};
  const gradingPolicyVersion = clip(rawPolicy.policyVersion || rawPolicy.gradingPolicyVersion || body.gradingPolicyVersion, 60) || 'wisaa-grading-v1.1';
  const rawDuration = rawPolicy.durationMinutes ?? body.durationMinutes ?? body.blueprint?.durationMinutes ?? rawPolicy.duration ?? body.duration ?? 30;
  const sessionlessPractice = rawPolicy.sessionMode === 'practice' && rawPolicy.allowSessionlessPractice === true && Number(rawDuration) === 0 && !(rawPolicy.restricted ?? body.restricted);
  const durationMinutes = sessionlessPractice ? 0 : Math.max(1, Math.min(300, Number(rawDuration) || 30));
  const rawMaxExtra = rawPolicy.maxExtraMinutes ?? body.maxExtraMinutes;
  const allowExtraMinutes = Boolean(rawPolicy.allowExtraMinutes ?? body.allowExtraMinutes ?? (Number(rawMaxExtra || 0) > 0));
  const maxExtraMinutes = allowExtraMinutes ? Math.max(0, Math.min(60, Math.trunc(Number(rawMaxExtra ?? 60) || 60))) : 0;
  const rawScoringMode = rawPolicy.scoringMode ?? body.scoringMode;

  const rawExpires = body.expiresAt ?? rawPolicy.expiresAt;
  const parsedExpires = rawExpires !== undefined && rawExpires !== null && rawExpires !== '' ? Number(rawExpires) : NaN;
  const expiresAt = Number.isFinite(parsedExpires) && parsedExpires > 0 ? Math.trunc(parsedExpires) : null;

  const practiceOnly=[body.questions,pool,...(body.authoredForms||[]).map(f=>f.questions)].some(qs=>Array.isArray(qs) && qs.length && evaluateAssessmentReadiness(qs,{}).practiceOnly);
  if(status==='assigned' && practiceOnly)throw new WisaaError(422,'practice_only','هذه مادة تدريبية قيد التحقق.');
  const policy = {
    ...(practiceOnly?{practiceOnly:true}:{}),
    gradingPolicyVersion,
    restricted: Boolean(rawPolicy.restricted ?? body.restricted ?? false),
    includeKey: (rawPolicy.includeKey ?? body.includeKey) !== false,
    revealKeyAfterSubmit: Boolean(rawPolicy.revealKeyAfterSubmit ?? false),
    revealScoreOnSubmit: rawPolicy.revealScoreOnSubmit !== false,
    durationMinutes,
    sessionMode: sessionlessPractice ? 'practice' : 'timed',
    allowSessionlessPractice: sessionlessPractice,
    allowExtraMinutes,
    maxExtraMinutes,
    shuffleOptions: body.blueprint?.shuffleOptions !== false && rawPolicy.shuffleOptions !== false,
    ...(expiresAt ? { expiresAt } : {}),
    ...(rawPolicy.allowRepeats !== undefined || body.allowRepeats !== undefined ? { allowRepeats: Boolean(rawPolicy.allowRepeats ?? body.allowRepeats) } : {}),
    ...(rawPolicy.latePolicy || body.latePolicy ? { latePolicy: clip(rawPolicy.latePolicy || body.latePolicy, 60) } : {}),
    ...(rawScoringMode === 'exact' || rawScoringMode === 'partial' ? { scoringMode: rawScoringMode } : {}),
    ...(rawPolicy.partialCredit !== undefined ? { partialCredit: Boolean(rawPolicy.partialCredit) } : {}),
    ...(rawPolicy.adjacentPairCredit !== undefined ? { adjacentPairCredit: Boolean(rawPolicy.adjacentPairCredit) } : {}),
    ...(rawPolicy.numericTolerance !== undefined && Number.isFinite(Number(rawPolicy.numericTolerance)) ? { numericTolerance: Number(rawPolicy.numericTolerance) } : {}),
    ...(rawPolicy.requireUnit !== undefined ? { requireUnit: Boolean(rawPolicy.requireUnit) } : {}),
    trackPolicy: trackMeta?.policy || null,
  };

  const requestedTotal = Number(body.blueprint?.totalQuestions)
    || (Array.isArray(body.questionIds) && body.questionIds.length && !(Array.isArray(body.questions) && body.questions.length)
      ? body.questionIds.length
      : pool.length);

  const blueprint = {
    ...(isPlainObject(body.blueprint) ? body.blueprint : {}),
    id: assessmentId,
    title,
    version: '1',
    durationMinutes,
    shuffleOptions: policy.shuffleOptions,
    seed: Number.isFinite(Number(body.blueprint?.seed)) ? Number(body.blueprint.seed) : (ts % 2147483647),
    ...(Array.isArray(body.blueprint?.skills) && body.blueprint.skills.length
      ? { skills: body.blueprint.skills }
      : { totalQuestions: requestedTotal }),
  };

  const built = body.authoredForms !== undefined
    ? await buildAuthoredAssessmentForms(body, pool, blueprint, trackId)
    : buildMultiFormAssessment(blueprint, pool, formCount);
  const poolById = new Map((built.questions || pool).map(q => [q.id, q]));

  const enrichedForms = built.forms.map(form => {
    const items = form.items.map(item => {
      const src = poolById.get(item.questionId);
      const enriched = enrichFormItemWithFrozenQuestion(item, src);
      const rawPts = src?.points ?? item.points ?? 1;
      enriched.points = Number.isFinite(Number(rawPts)) && Number(rawPts) > 0 ? round2(Number(rawPts)) : 1;
      return enriched;
    });
    const totalPoints = computeFormMaxPoints({ items }) ?? round2(items.reduce((s, it) => s + Number(it.points ?? 1), 0));
    return { ...form, items, totalPoints };
  });

  const rawExpectedTotal = body.expectedTotalPoints ?? body.blueprint?.expectedTotalPoints ?? rawPolicy.expectedTotalPoints;
  if (rawExpectedTotal !== undefined && rawExpectedTotal !== null && rawExpectedTotal !== '') {
    const expectedTotal = round2(Number(rawExpectedTotal));
    if (!Number.isFinite(expectedTotal) || expectedTotal <= 0) {
      throw new WisaaError(422, 'invalid_expected_total_points', 'مجموع الدرجات المتوقع غير صالح.');
    }
    const actualSum = round2(enrichedForms[0]?.totalPoints ?? computeFormMaxPoints(enrichedForms[0]) ?? 0);
    const diff = round2(actualSum - expectedTotal);
    if (Math.abs(diff) >= 0.005) {
      throw new WisaaError(
        422,
        'points_sum_mismatch',
        `مجموع درجات الأسئلة الفعلي (${actualSum}) لا يطابق المجموع المتوقع (${expectedTotal}) بفارق (${diff}).`,
        { actualSum, expectedTotal, diff }
      );
    }
  }

  const gaps = [...built.gaps];
  if (missingQuestionIds.length) {
    gaps.push({
      skillId: 'missing_bank_ids',
      requested: missingQuestionIds.length,
      available: 0,
      shortfall: missingQuestionIds.length,
      missingQuestionIds,
      messageAr: `تعذر العثور على ${missingQuestionIds.length} سؤالًا مطلوبًا في بنك هذه المساحة (${missingQuestionIds.join('، ')}).`,
    });
  }

  const storedFormsPayload = {
    assessmentId,
    version: 1,
    title,
    durationMinutes,
    totalPoints: enrichedForms[0]?.totalPoints ?? 0,
    formCount: enrichedForms.length,
    hasGaps: gaps.length > 0,
    gaps,
    missingQuestionIds,
    forms: enrichedForms,
  };

  if (body.teacherApproved === true) policy.sourceReview = {
    kind:'teacher_self_review', reviewerId:actor.teacherId, reviewedAt:ts,
    formsHash:await sha256Hex(JSON.stringify(storedFormsPayload.forms)),
  };

  if(key)policy.requestHash=requestHash;
  const {json:formsJson,assets}=await packAssessment(storedFormsPayload);
  if(assets.size)policy.imageMapHash=await sha256Hex(JSON.stringify(JSON.parse(formsJson).imageSlots));
  const policyJson = JSON.stringify(policy);
  if (formsJson.length > 400000) {
    throw new WisaaError(413, 'assessment_too_large', 'حجم نماذج الاختبار يتجاوز الحد المسموح للحفظ (400 كيلوبايت).');
  }

  const insertExam=db.prepare(
    `INSERT INTO wisaa_saved_assessments
     (id, scope_id, owner_id, title, track_id, share_code, policy_json, forms_json, version, status, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,1,?,?,?)`
  ).bind(
    assessmentId, actor.scopeId, actor.teacherId, title, trackId, shareCode, policyJson, formsJson, status, ts, ts
  );
  try {
    if(assets.size)await db.batch([insertExam,...Array.from(assets,([digest,src])=>
      db.prepare('INSERT INTO wisaa_assessment_media(assessment_id,scope_id,owner_id,digest,src) VALUES(?,?,?,?,?)')
        .bind(assessmentId,actor.scopeId,actor.teacherId,digest,src))]);
    else await insertExam.run();
  }catch(error){
    if(key){const done=await previous();if(done)return done;}
    throw error;
  }

  return {
    id: assessmentId,
    scopeId: actor.scopeId,
    ownerId: actor.teacherId,
    title,
    trackId,
    shareCode,
    status,
    version: 1,
    policy,
    durationMinutes,
    totalPoints: enrichedForms[0]?.totalPoints ?? 0,
    formCount: enrichedForms.length,
    questionCount: enrichedForms[0]?.questionCount || 0,
    hasGaps: gaps.length > 0,
    gaps,
    missingQuestionIds,
    forms: enrichedForms,
    createdAt: ts,
    updatedAt: ts,
  };
}

/**
 * Lists saved assessments in `actor.scopeId`.
 */
const buildGradingPolicy = policy => ({
  policyVersion: policy.gradingPolicyVersion || 'wisaa-grading-v1.1',
  ...(policy.scoringMode ? { scoringMode: policy.scoringMode } : {}),
  ...(policy.partialCredit !== undefined ? { partialCredit: policy.partialCredit } : {}),
  ...(policy.adjacentPairCredit !== undefined ? { adjacentPairCredit: policy.adjacentPairCredit } : {}),
  ...(policy.numericTolerance !== undefined ? { numericTolerance: policy.numericTolerance } : {}),
  ...(policy.requireUnit !== undefined ? { requireUnit: policy.requireUnit } : {}),
});
const shareLifecycleFields = (row, policy, tsNow) => {
  const exp = policy.expiresAt != null && Number(policy.expiresAt) > 0 ? Number(policy.expiresAt) : null;
  const rev = policy.revokedAt != null && Number(policy.revokedAt) > 0 ? Number(policy.revokedAt) : null;
  return { expiresAt: exp, revokedAt: rev, shareActive: row.status === 'assigned' && !(rev && tsNow >= rev) && (!exp || tsNow <= exp) };
};

export async function listSavedAssessments(db, actor, { trackId, status, limit = 100, now = Date.now() } = {}) {
  const tsNow = safeNow(now);
  const where = ['scope_id=?'];
  const values = [actor.scopeId];
  where.push('owner_id=?');
  values.push(actor.teacherId);
  const effTrack = clip(trackId, 60);
  if (effTrack) {
    where.push('track_id=?');
    values.push(effTrack);
  }
  if (status && VALID_ASSESSMENT_STATUSES.has(status)) {
    where.push('status=?');
    values.push(status);
  }
  const cap = Math.max(1, Math.min(200, Number(limit) || 100));
  values.push(cap);

  const { results } = await db.prepare(
    `SELECT * FROM wisaa_saved_assessments WHERE ${where.join(' AND ')} ORDER BY updated_at DESC LIMIT ?`
  ).bind(...values).all();

  return (results || []).map(row => {
    const policy = safeJsonParse(row.policy_json, {}) || {};
    const formsData = safeJsonParse(row.forms_json, {}) || {};
    const forms = Array.isArray(formsData.forms) ? formsData.forms : [];
    return {
      id: row.id,
      scopeId: row.scope_id,
      ownerId: row.owner_id,
      title: row.title,
      trackId: row.track_id,
      shareCode: row.share_code,
      status: row.status,
      ...shareLifecycleFields(row, policy, tsNow),
      version: Number(row.version) || 1,
      policy,
      durationMinutes: Number(policy.durationMinutes ?? formsData.durationMinutes ?? 30),
      totalPoints: forms[0]?.totalPoints ?? computeFormMaxPoints(forms[0]) ?? 0,
      formCount: forms.length,
      questionCount: forms[0]?.questionCount || 0,
      hasGaps: Boolean(formsData.hasGaps),
      gaps: Array.isArray(formsData.gaps) ? formsData.gaps : [],
      formsSummary: forms.map(f => ({
        formId: f.formId,
        formCode: f.formCode,
        labelAr: f.labelAr,
        questionCount: f.questionCount,
        totalPoints: f.totalPoints,
        bubbleSheetSlots: f.bubbleSheetSlots,
      })),
      questionsPreview: (() => {
        const f0 = forms[0] || {};
        const f0Items = Array.isArray(f0.items) ? f0.items : (Array.isArray(f0.questions) ? f0.questions : []);
        const keyMap = new Map((Array.isArray(f0.answerKey) ? f0.answerKey : []).map(k => [String(k?.questionId || ''), k]));
        return f0Items.slice(0, 60).map((q, qi) => {
          const qid = String(q?.questionId || q?.id || '');
          const ak = keyMap.get(qid);
          const rawKey = q?.answerKey ?? q?.correctOptionId ?? ak?.answerKey ?? ak?.correctOptionId ?? '';
          return {
            id: qid,
            index: qi + 1,
            type: String(q?.type || q?.qtype || 'mcq'),
            stem: String(q?.stem || q?.q || '').trim().slice(0, 120),
            answerKey: rawKey != null ? String(rawKey) : '',
            options: Array.isArray(q?.options) ? q.options.slice(0, 6).map((o, oi) => ({
              id: typeof o === 'object' && o ? String(o.id || ('opt_' + (oi + 1))) : String(o),
              text: typeof o === 'object' && o ? String(o.text || o.label || o.id || '').slice(0, 80) : String(o).slice(0, 80),
            })) : [],
          };
        }).filter(q => q.id);
      })(),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  });
}

/**
 * Strict allowlist projection for student delivery: strips answerKey, correctOptionId(s),
 * correctOptionText, correctSlotLetter, acceptedAnswers, explanation, modelAnswer, and
 * branching node outcomes so keys can NEVER leak to students.
 */
function studentMedia(media) {
  if (!isPlainObject(media)) return null;
  const out = {};
  for (const key of ['type', 'src', 'svg', 'alt', 'caption', 'fallbackSrc']) {
    if (typeof media[key] === 'string') out[key] = media[key];
  }
  for (const key of ['width', 'height', 'maxW', 'maxH']) {
    if (typeof media[key] === 'number' && Number.isFinite(media[key])) out[key] = media[key];
  }
  if (media.compact === true) out.compact = true;
  return Object.keys(out).length ? out : null;
}
const studentEntry = (entry, index) => {
  if (typeof entry === 'string') return entry;
  const media = studentMedia(entry?.media);
  return {id: String(entry?.id ?? `opt_${index + 1}`), ...(entry?.text != null ? {text: String(entry.text)} : {}), ...(entry?.label != null ? {label: String(entry.label)} : {}), ...(media ? {media} : {})};
};

export function stripQuestionForStudent(item) {
  const out = {
    slot: item.slot ?? null,
    bubbleSlot: item.bubbleSlot ?? null,
    questionId: item.questionId || item.id,
    questionVersion: String(item.questionVersion || item.version || '1.0'),
    type: item.type,
    stem: String(item.stem || ''),
    points: round2(Number(item.points ?? 1)),
    optionBased: Boolean(item.optionBased),
  };
  if (item.skillId) out.skillId = String(item.skillId);
  const media = studentMedia(item.media);
  if (media) out.media = media;
  if (typeof item.passage === 'string') out.passage = item.passage;
  else if (isPlainObject(item.passage)) out.passage = Object.fromEntries(['title', 'text', 'body'].filter(key => typeof item.passage[key] === 'string').map(key => [key, item.passage[key]]));
  if (item.audio && isPlainObject(item.audio)) {
    const rawUrl = typeof item.audio.url === 'string' ? item.audio.url.trim() : '';
    const hasAudioUrl = Boolean(rawUrl);
    const rawMax = item.audio.maxReplays;
    const mr = (rawMax !== undefined && rawMax !== null && rawMax !== '') ? Number(rawMax) : NaN;
    const maxReplays = Number.isFinite(mr) ? Math.min(5, Math.max(1, Math.round(mr))) : 2;
    out.audio = {
      ...(hasAudioUrl ? { url: rawUrl } : {}),
      ...(!hasAudioUrl && item.audio.ttsText ? { ttsText: String(item.audio.ttsText) } : {}),
      ...(item.audio.lang ? { lang: String(item.audio.lang) } : {}),
      ...(item.audio.note ? { note: String(item.audio.note) } : {}),
      maxReplays,
    };
  }
  if (Array.isArray(item.options) && item.options.length) {
    out.options = item.options.map((o, idx) => (typeof o === 'string'
      ? { id: `opt_${idx + 1}`, text: o }
      : { ...studentEntry(o, idx), text: String(o.text ?? '') }));
  }
  for (const field of ['items', 'targets', 'categories', 'matchLeft', 'matchRight']) {
    if (Array.isArray(item[field])) out[field] = item[field].map(studentEntry);
  }
  if (Array.isArray(item.labelBank)) out.labelBank = item.labelBank.map(String);
  if (Array.isArray(item.cells)) out.cells = item.cells.map(String);
  if (item.unit) out.unit = String(item.unit);
  if (item.letter) out.letter = String(item.letter);
  if (item.strokeHint) out.strokeHint = String(item.strokeHint);
  if (Array.isArray(item.subQuestions)) {
    out.subQuestions = item.subQuestions.map(sq => ({...stripQuestionForStudent({...sq, type: sq.type || 'mcq'}), id: String(sq.id)}));
  }
  if (isPlainObject(item.nodes)) {
    out.startNode = item.startNode || 'start';
    out.nodes = Object.fromEntries(
      Object.entries(item.nodes).map(([k, n]) => [k, {
        text: String(n?.text || ''),
        ...(Array.isArray(n?.choices) ? { choices: n.choices.map(c => ({ label: String(c.label ?? ''), next: String(c.next ?? '') })) } : {}),
        ...(n?.terminal ? { terminal: true } : {}),
      }])
    );
  }
  return out;
}

function stripFormForStudent(form) {
  return {
    formId: form.formId,
    formCode: form.formCode,
    labelAr: form.labelAr,
    version: form.version,
    totalPoints: round2(Number(form.totalPoints ?? computeFormMaxPoints(form) ?? 0)),
    questionCount: form.questionCount,
    items: (Array.isArray(form.items) ? form.items : []).map(stripQuestionForStudent),
  };
}

/**
 * Fetches an assessment by its 8-char share code and strips ALL answer keys, explanations,
 * model answers, and branching outcomes for student delivery.
 */
function assertAssessmentShareOpen(row, policy, ts) {
  if (row.status === 'draft') {
    throw new WisaaError(404, 'assessment_not_published', 'هذا الاختبار ما زال مسودة ولم يُسند للطلاب بعد.');
  }
  if (policy && policy.revokedAt !== null && policy.revokedAt !== undefined && Number(policy.revokedAt) > 0 && ts >= Number(policy.revokedAt)) {
    throw new WisaaError(410, 'share_link_revoked', 'أُلغي رابط ومشاركة هذا الاختبار ولم يعد متاحًا للطلاب.');
  }
  if (policy && policy.expiresAt !== null && policy.expiresAt !== undefined && Number(policy.expiresAt) > 0 && ts > Number(policy.expiresAt)) {
    throw new WisaaError(410, 'share_link_expired', 'انتهت صلاحية رابط هذا الاختبار ولم يعد يستقبل محاولات جديدة.');
  }
  if (row.status !== 'assigned') {
    throw new WisaaError(409, 'assessment_closed', 'أُغلق هذا الاختبار ولم يعد يستقبل إجابات جديدة.');
  }
}

const publicStudentPolicy = (policy, durationMinutes) => ({
  gradingPolicyVersion: policy.gradingPolicyVersion || 'wisaa-grading-v1.1',
  restricted: Boolean(policy.restricted),
  durationMinutes,
  sessionMode: allowsSessionlessPractice(policy) ? 'practice' : 'timed',
  allowExtraMinutes: Boolean(policy.allowExtraMinutes),
  maxExtraMinutes: Number(policy.maxExtraMinutes || 0),
  revealKeyAfterSubmit: Boolean(!policy.restricted && policy.revealKeyAfterSubmit),
  revealScoreOnSubmit: Boolean(!policy.restricted && policy.revealScoreOnSubmit !== false),
});

export async function getAssessmentByShareCode(db, shareCode, { formCode, now = Date.now(), sessionToken = '' } = {}) {
  const cleanCode = clip(shareCode, 32).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!cleanCode) {
    throw new WisaaError(400, 'share_code_required', 'أدخل رمز الاختبار.');
  }
  const row = await db.prepare('SELECT * FROM wisaa_saved_assessments WHERE share_code=?').bind(cleanCode).first();
  if (!row) {
    throw new WisaaError(404, 'assessment_not_found', 'رمز الاختبار غير صحيح أو غير موجود.');
  }
  const policy = safeJsonParse(row.policy_json, {}) || {};
  assertAssessmentShareOpen(row, policy, safeNow(now));
  if (!allowsSessionlessPractice(policy)) {
    const sess = await requireExamSession(db, row, sessionToken, {}, safeNow(now));
    formCode = sess.form_code;
  }

  const formsData = await readAssessment(db,row);
  const forms = (Array.isArray(formsData.forms) ? formsData.forms : []).map(stripFormForStudent);

  let selectedForm = forms[0] || null;
  if (formCode) {
    const wanted = clip(formCode, 60);
    const match = forms.find(f => f.formCode === wanted || f.formId === wanted);
    if (!match) {
      throw new WisaaError(404, 'form_not_found', 'النموذج المطلوب غير موجود في هذا الاختبار.');
    }
    selectedForm = match;
  }

  const durationMinutes = Number(policy.durationMinutes ?? formsData.durationMinutes ?? 30);
  return {
    id: row.id,
    title: row.title,
    trackId: row.track_id,
    shareCode: row.share_code,
    version: Number(row.version) || 1,
    status: row.status,
    durationMinutes,
    totalPoints: selectedForm?.totalPoints ?? 0,
    policy: publicStudentPolicy(policy, durationMinutes),
    formCount: forms.length,
    selectedForm,
  };
}

async function loadAssignedAssessmentByCode(db, shareCode, now = Date.now()) {
  const cleanCode = clip(shareCode, 32).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!cleanCode) throw new WisaaError(400, 'share_code_required', 'أدخل رمز الاختبار.');
  const row = await db.prepare('SELECT * FROM wisaa_saved_assessments WHERE share_code=?').bind(cleanCode).first();
  if (!row) throw new WisaaError(404, 'assessment_not_found', 'رمز الاختبار غير صحيح أو غير موجود.');
  const policy = safeJsonParse(row.policy_json, {}) || {};
  assertAssessmentShareOpen(row, policy, safeNow(now));
  return row;
}

async function findSessionSubmissionRow(db, row, studentKey, sess, studentRef, studentName) {
  const exact = await db.prepare(
    `SELECT * FROM wisaa_assessment_submissions
     WHERE assessment_id=? AND scope_id=? AND json_extract(answers_json, '$.studentKey')=?
     ORDER BY submitted_at DESC, id DESC LIMIT 1`
  ).bind(row.id, row.scope_id, studentKey).first();
  if (exact) return exact;
  // Identity-scoped legacy fallback ONLY for rows without studentKey matching BOTH timestamp AND student identity
  const effRef = studentRef || sess?.student_ref || null;
  const effName = studentName || sess?.student_name || '';
  if (sess?.submitted_at && (effRef || effName)) {
    return effRef
      ? await db.prepare(
          `SELECT * FROM wisaa_assessment_submissions
           WHERE assessment_id=? AND scope_id=? AND submitted_at=?
             AND json_extract(answers_json, '$.studentKey') IS NULL
             AND LOWER(TRIM(COALESCE(student_ref,'')))=LOWER(TRIM(?))
           ORDER BY id DESC LIMIT 1`
        ).bind(row.id, row.scope_id, Number(sess.submitted_at), effRef).first()
      : await db.prepare(
          `SELECT * FROM wisaa_assessment_submissions
           WHERE assessment_id=? AND scope_id=? AND submitted_at=?
             AND json_extract(answers_json, '$.studentKey') IS NULL
             AND LOWER(TRIM(student_name))=LOWER(TRIM(?))
           ORDER BY id DESC LIMIT 1`
        ).bind(row.id, row.scope_id, Number(sess.submitted_at), effName).first();
  }
  return null;
}

/**
 * Server-authoritative exam session start/resume:
 * - Deterministically derives studentKey and assigns formCode via hash (never always index 0).
 * - Locks started_at and ends_at = started_at + (durationMinutes + extraMinutes) * 60000 on first call.
 * - Reloading returns the exact same formCode, startedAt, endsAt, serverNow, and lastDraft.
 */
export async function startAssessmentSession(db, shareCode, body, now = Date.now(), {sessionToken = ''} = {}) {
  if (!isPlainObject(body)) throw new WisaaError(400, 'invalid_request', 'بيانات بدء الاختبار غير صالحة.');
  const tsNow = safeNow(now);
  const row = await loadAssignedAssessmentByCode(db, shareCode, tsNow);
  await ensureV6Tables(db);

  if (body.resume === true) {
    try {
      const sess = await requireExamSession(db, row, sessionToken, {}, tsNow);
      return sessionStartView(db, row, sess, sessionToken, tsNow, true);
    } catch (err) {
      if (body.probe === true && err instanceof WisaaError && (err.status === 401 || err.status === 403 || err.status === 409)) {
        return {active: false, shareCode: row.share_code, title: row.title};
      }
      throw err;
    }
  }
  const studentName = clip(body.studentName || body.name, 120);
  if (studentName.length < 2) throw new WisaaError(400, 'student_name_required', 'اكتب اسم الطالب قبل بدء الاختبار.');
  const studentRef = body.studentRef ? clip(body.studentRef, 120) : null;
  const policy = safeJsonParse(row.policy_json, {}) || {};
  const formsData = await readAssessment(db,row);
  const forms = Array.isArray(formsData.forms) ? formsData.forms : [];
  if (!forms.length) throw new WisaaError(422, 'assessment_has_no_forms', 'الاختبار لا يحتوي على نماذج صالحة.');

  let extraMinutes = 0;
  if (body.extraMinutes !== undefined && body.extraMinutes !== null && body.extraMinutes !== '') {
    const parsedExtra = Number(body.extraMinutes);
    if (!Number.isFinite(parsedExtra) || parsedExtra < 0 || parsedExtra > 60 || Math.trunc(parsedExtra) !== parsedExtra) {
      throw new WisaaError(422, 'invalid_extra_minutes', 'الوقت الإضافي يجب أن يكون عددًا صحيحًا بين 0 و 60 دقيقة.');
    }
    if (parsedExtra > 0) {
      const cap = policy.allowExtraMinutes ? Math.min(60, Math.max(0, Number(policy.maxExtraMinutes ?? 60) || 60)) : 0;
      if (!policy.allowExtraMinutes || parsedExtra > cap) {
        throw new WisaaError(403, 'extra_minutes_not_permitted', 'سياسة الاختبار لا تسمح بهذا الوقت الإضافي.');
      }
      extraMinutes = parsedExtra;
    }
  }

  const ts = safeNow(now);
  const durationMinutes = Math.max(1, Math.min(300, Number(policy.durationMinutes ?? formsData.durationMinutes ?? 30) || 30));
  // The reference identifies the attempt; only the separate server-issued
  // credential authorizes access. A user-controlled clientToken cannot reset an
  // existing or restricted attempt, but distinguishes two same-name learners on
  // an unrestricted open-link exam when no studentRef is provided.
  const rawClientToken = typeof body.clientToken === 'string' && /^[A-Za-z0-9_-]{12,120}$/.test(body.clientToken.trim()) ? body.clientToken.trim() : '';
  const newSessionClientToken = (!studentRef && !policy.restricted && rawClientToken) ? rawClientToken : '';
  let studentKey = await deriveStudentKey(studentRef, studentName, newSessionClientToken);
  // A teacher-recovered legacy attempt may predate the current key derivation.
  // A matching, valid credential selects its existing key; identity text alone never does.
  if (sessionToken) {
    try { studentKey = (await requireExamSession(db,row,sessionToken,body,ts)).student_key; }
    catch (error) { if (!(error instanceof WisaaError) || ![401,403].includes(error.status)) throw error; }
  }
  const formHashHex = await sha256Hex(`${row.id}|${studentKey}`);
  const assignedForm = forms[parseInt(formHashHex.slice(0, 8), 16) % forms.length] || forms[0];
  const endsAt = ts + (durationMinutes + extraMinutes) * 60000;

  const existing = await db.prepare('SELECT * FROM wisaa_exam_sessions WHERE assessment_id=? AND student_key=?').bind(row.id, studentKey).first();
  let token = sessionToken;
  let reloaded = false;
  if (existing) {
    await requireExamSession(db, row, token, {...body, studentKey}, ts);
    reloaded = true;
  } else {
    token = randomToken(32);
    const tokenHash = await sha256Hex(token);
    await db.batch([
      db.prepare('INSERT INTO wisaa_exam_access (assessment_id,student_key,token_hash,created_at,expires_at) VALUES (?,?,?,?,?) ON CONFLICT(assessment_id,student_key) DO NOTHING')
        .bind(row.id, studentKey, tokenHash, ts, ts + SESSION_ACCESS_SECONDS * 1000),
      db.prepare(
    `INSERT INTO wisaa_exam_sessions
     (assessment_id, student_key, student_name, student_ref, form_code, started_at, ends_at, extra_minutes, submitted_at, last_draft_json, late_payload_json)
     SELECT ?,?,?,?,?,?,?,?,NULL,NULL,NULL
     WHERE EXISTS (SELECT 1 FROM wisaa_exam_access WHERE assessment_id=? AND student_key=? AND token_hash=?)
     ON CONFLICT(assessment_id, student_key) DO NOTHING`
      ).bind(row.id, studentKey, studentName, studentRef, assignedForm.formCode, ts, endsAt, extraMinutes, row.id, studentKey, tokenHash),
    ]);
    await requireExamSession(db, row, token, {...body, studentKey}, ts);
  }

  const sess = await db.prepare(
    'SELECT * FROM wisaa_exam_sessions WHERE assessment_id=? AND student_key=?'
  ).bind(row.id, studentKey).first();
  return sessionStartView(db,row,sess,token,ts,reloaded);
}

async function sessionStartView(db,row,sess,token,ts,reloaded) {
  const formsData=await readAssessment(db,row), policy=safeJsonParse(row.policy_json,{})||{};
  const forms=Array.isArray(formsData.forms)?formsData.forms:[];
  const durationMinutes=Math.max(1,Math.min(300,Number(policy.durationMinutes??formsData.durationMinutes??30)||30));
  const studentKey=sess.student_key, studentRef=sess.student_ref, studentName=sess.student_name;
  const resolvedForm = forms.find(f => f.formCode === sess.form_code) || forms[0];
  const sessEndsAt = Number(sess.ends_at);
  const lastDraft = safeJsonParse(sess.last_draft_json, null);
  let submittedReceipt = null;
  if (sess.submitted_at && (policy.restricted || policy.allowRepeats !== true)) {
    const prevRow = await findSessionSubmissionRow(db, row, studentKey, sess, studentRef, studentName);
    if (prevRow) {
      submittedReceipt = buildSubmissionReceipt(prevRow, { row, policy, forms, formsData, replayed: true, session: sess, serverNow: ts });
    }
  }

  return {
    assessmentId: row.id,
    _sessionToken: token, // server transport only; removed before the JSON response
    title: row.title,
    trackId: row.track_id,
    shareCode: row.share_code,
    version: Number(row.version) || 1,
    studentKey,
    studentName: sess.student_name,
    studentRef: sess.student_ref,
    formCode: sess.form_code,
    formId: resolvedForm?.formId || null,
    durationMinutes,
    extraMinutes: Number(sess.extra_minutes || 0),
    startedAt: Number(sess.started_at),
    endsAt: sessEndsAt,
    serverNow: ts,
    remainingMs: Math.max(0, sessEndsAt - ts),
    expired: ts > sessEndsAt,
    submittedAt: sess.submitted_at ? Number(sess.submitted_at) : null,
    ...(submittedReceipt ? { submittedReceipt } : {}),
    lastDraft,
    draftVersion: Number(lastDraft?.draftVersion || 0),
    offlineResumable: true,
    paperCacheVersion: Number(row.version) || 1,
    reloaded,
    formCount: forms.length,
    policy: publicStudentPolicy(policy, durationMinutes),
    selectedForm: stripFormForStudent(resolvedForm),
  };
}

export async function listRecoverableAssessmentSessions(db,actor,assessmentId) {
  const row=await requireOwnedAssessment(db,actor,assessmentId);
  if(row.owner_id!==actor.teacherId) throw new WisaaError(403,'private_sessions','إدارة محاولات الطلاب متاحة لمالك الاختبار فقط.');
  await ensureV6Tables(db);
  const {results=[]}=await db.prepare("SELECT student_key,student_name,student_ref,form_code,started_at,ends_at,submitted_at FROM wisaa_exam_sessions WHERE assessment_id=? AND student_key NOT LIKE 'csub:%' AND student_key NOT LIKE 'rst:%' ORDER BY started_at DESC LIMIT 300").bind(row.id).all();
  return {assessmentId:row.id,shareCode:row.share_code,sessions:results.map(s=>({studentKey:s.student_key,studentName:s.student_name,studentRef:s.student_ref,formCode:s.form_code,startedAt:s.started_at,endsAt:s.ends_at,submittedAt:s.submitted_at}))};
}
export async function issueAssessmentSessionRecovery(db,actor,assessmentId,body,now=Date.now()) {
  const row=await requireOwnedAssessment(db,actor,assessmentId);
  if(row.owner_id!==actor.teacherId) throw new WisaaError(403,'private_sessions','إدارة محاولات الطلاب متاحة لمالك الاختبار فقط.');
  await ensureV6Tables(db);
  const studentKey=clip(body?.studentKey,240),reason=clip(body?.reason,500),ts=safeNow(now);
  await loadAssignedAssessmentByCode(db,row.share_code,ts);
  if(reason.length<8 || body?.identityVerified!==true) throw new WisaaError(422,'recovery_verification_required','تحقق من هوية صاحب المحاولة واكتب سبب الاسترداد (٨ أحرف على الأقل).');
  const sess=await db.prepare('SELECT * FROM wisaa_exam_sessions WHERE assessment_id=? AND student_key=?').bind(row.id,studentKey).first();
  if(!sess || /^(?:csub|rst):/i.test(studentKey)) throw new WisaaError(404,'session_not_found','المحاولة المحددة غير موجودة في هذا الاختبار.');
  const previous=await db.prepare('SELECT created_at FROM wisaa_exam_recovery WHERE assessment_id=? AND student_key=?').bind(row.id,studentKey).first();
  if(previous && ts-Number(previous.created_at)<30000) throw new WisaaError(429,'recovery_issue_rate_limited','انتظر ٣٠ ثانية قبل استبدال رمز هذه المحاولة.');
  const code=randomToken(16),hash=await sha256Hex(code),expiresAt=ts+15*60000;
  const audit={assessmentId:row.id,studentKey,reason,issuedBy:actor.teacherId,issuedAt:ts,expiresAt,previousCredentialInvalidated:true};
  await db.batch([
    db.prepare('INSERT INTO wisaa_exam_recovery (assessment_id,student_key,code_hash,issued_by,reason,created_at,expires_at,consumed_at,redeemed_token_hash) VALUES (?,?,?,?,?,?,?,NULL,NULL) ON CONFLICT(assessment_id,student_key) DO UPDATE SET code_hash=excluded.code_hash,issued_by=excluded.issued_by,reason=excluded.reason,created_at=excluded.created_at,expires_at=excluded.expires_at,consumed_at=NULL,redeemed_token_hash=NULL').bind(row.id,studentKey,hash,actor.teacherId,reason,ts,expiresAt),
    db.prepare('DELETE FROM wisaa_exam_access WHERE assessment_id=? AND student_key=?').bind(row.id,studentKey),
    db.prepare("INSERT INTO wisaa_operations (scope_id,operation_id,owner_id,kind,input_hash,status,provider,result_json,last_error,created_at,updated_at) VALUES (?,?,?,'exam_session_recovery',?,'completed','teacher_verified',?,NULL,?,?)").bind(actor.scopeId,newId('recover'),actor.teacherId,await sha256Hex(JSON.stringify(audit)),JSON.stringify(audit),ts,ts)
  ]);
  return {assessmentId:row.id,studentKey,recoveryCode:code,expiresAt,singleUse:true,shareCode:row.share_code,studentName:sess.student_name,formCode:sess.form_code,endsAt:sess.ends_at,submittedAt:sess.submitted_at,messageAr:'أُبطل اعتماد المتصفح السابق. أعطِ الرمز لصاحب المحاولة بعد التحقق منه؛ صالح لمرة واحدة خلال ١٥ دقيقة، ولا يمنح وقتًا أو محاولة جديدة.'};
}
export async function redeemAssessmentSessionRecovery(db,shareCode,body,now=Date.now(),{requesterHash='local'}={}) {
  const ts=safeNow(now),row=await loadAssignedAssessmentByCode(db,shareCode,ts);await ensureV6Tables(db);
  const windowStart=Math.floor(ts/(15*60000))*15*60000;
  await db.prepare('INSERT INTO wisaa_exam_recovery_attempts (assessment_id,requester_hash,window_start,attempts) VALUES (?,?,?,1) ON CONFLICT(assessment_id,requester_hash,window_start) DO UPDATE SET attempts=attempts+1').bind(row.id,clip(requesterHash,80),windowStart).run();
  const rate=await db.prepare('SELECT attempts FROM wisaa_exam_recovery_attempts WHERE assessment_id=? AND requester_hash=? AND window_start=?').bind(row.id,clip(requesterHash,80),windowStart).first();
  if(Number(rate?.attempts)>60) throw new WisaaError(429,'recovery_rate_limited','تكررت محاولات الاسترداد؛ انتظر انتهاء نافذة ١٥ دقيقة.');
  await db.prepare('DELETE FROM wisaa_exam_recovery_attempts WHERE assessment_id=? AND window_start<?').bind(row.id,windowStart-15*60000).run();
  const code=String(body?.recoveryCode||'').trim().toLowerCase();
  if(!/^[a-f0-9]{32}$/.test(code)) throw new WisaaError(403,'recovery_code_invalid','رمز الاسترداد غير صالح أو منتهٍ أو مستخدم. اطلب رمزًا جديدًا من المعلم.');
  const codeHash=await sha256Hex(code);
  const rec=await db.prepare('SELECT student_key FROM wisaa_exam_recovery WHERE assessment_id=? AND code_hash=? AND consumed_at IS NULL AND expires_at>?').bind(row.id,codeHash,ts).first();
  if(!rec) throw new WisaaError(403,'recovery_code_invalid','رمز الاسترداد غير صالح أو منتهٍ أو مستخدم. اطلب رمزًا جديدًا من المعلم.');
  const sess=await db.prepare('SELECT * FROM wisaa_exam_sessions WHERE assessment_id=? AND student_key=?').bind(row.id,rec.student_key).first();
  if(!sess) throw new WisaaError(409,'session_not_found','المحاولة الأصلية غير متاحة للاسترداد.');
  const token=randomToken(32),tokenHash=await sha256Hex(token);
  await db.batch([
    db.prepare('UPDATE wisaa_exam_recovery SET consumed_at=?,redeemed_token_hash=? WHERE assessment_id=? AND code_hash=? AND consumed_at IS NULL AND expires_at>?').bind(ts,tokenHash,row.id,codeHash,ts),
    db.prepare('INSERT INTO wisaa_exam_access (assessment_id,student_key,token_hash,created_at,expires_at) SELECT assessment_id,student_key,?,?,? FROM wisaa_exam_recovery WHERE assessment_id=? AND code_hash=? AND consumed_at=? AND redeemed_token_hash=? ON CONFLICT(assessment_id,student_key) DO UPDATE SET token_hash=excluded.token_hash,created_at=excluded.created_at,expires_at=excluded.expires_at').bind(tokenHash,ts,ts+SESSION_ACCESS_SECONDS*1000,row.id,codeHash,ts,tokenHash)
  ]);
  await requireExamSession(db,row,token,{studentKey:rec.student_key},ts);
  return {...await sessionStartView(db,row,sess,token,ts,true),recovered:true};
}

/**
 * Saves confirmed partial answers for an active server exam session before the deadline (+15s grace).
 * Past deadline, preserves last_draft_json untouched and records the late payload separately.
 */
export async function saveAssessmentDraft(db, shareCode, body, now = Date.now(), {sessionToken = ''} = {}) {
  if (!isPlainObject(body)) throw new WisaaError(400, 'invalid_request', 'بيانات حفظ المسودة غير صالحة.');
  const ts = safeNow(now);
  const row = await loadAssignedAssessmentByCode(db, shareCode, ts);
  await ensureV6Tables(db);

  const sess = await requireExamSession(db, row, sessionToken, body, ts);
  const studentKey = sess.student_key;
  if (sess.submitted_at) throw new WisaaError(409, 'session_already_submitted', 'سُلّمت هذه الجلسة بالفعل ولا يمكن تعديل مسودتها.');

  const sessEndsAt = Number(sess.ends_at);
  const prevDraft = safeJsonParse(sess.last_draft_json, null);
  const prevVersion = Number(prevDraft?.draftVersion || 0);
  const deviceId = body.deviceId ? clip(body.deviceId, 80) : (body.clientToken ? clip(body.clientToken, 80) : null);
  const expVer = body.expectedDraftVersion !== undefined && body.expectedDraftVersion !== null && body.expectedDraftVersion !== ''
    ? Number(body.expectedDraftVersion)
    : null;
  if (expVer !== null && (!Number.isSafeInteger(expVer) || expVer < 0)) throw new WisaaError(400,'invalid_draft_version','إصدار المسودة غير صالح.');
  const incomingAnswers = body.answers ?? body.responses ?? {};
  const draftKey = clip(body.clientAttemptKey || body.clientDraftKey || '', 100) || null;
  const canon = v => JSON.stringify(v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : (v ?? {}));
  const conflict = draft => ({
    saved:false, conflict:true, lateDraft:false, studentKey, formCode:sess.form_code,
    serverDraft:draft || {answers:{}}, serverDraftVersion:Number(draft?.draftVersion || 0),
    serverSavedAt:Number(draft?.savedAt || 0), serverNow:ts, endsAt:sessEndsAt,
    remainingMs:Math.max(0,sessEndsAt-ts),
    messageAr:'توجد إجابات أحدث في نافذة أو جهاز آخر. اختر النسخة المطلوبة قبل متابعة الحفظ أو التسليم.',
  });
  // Duplicating a tab also duplicates sessionStorage.deviceId. Even an
  // explicit replacement must refer to the version the student reviewed.
  // An exact idempotent retry of the already committed draft (dropped reply) replays safely.
  if (expVer !== null && expVer !== prevVersion) {
    if (prevDraft && ((draftKey && prevDraft.clientAttemptKey === draftKey) || canon(prevDraft.answers) === canon(incomingAnswers))) {
      return {
        saved:true, replayed:true, conflict:false, lateDraft:false, studentKey, formCode:sess.form_code,
        draftVersion:prevVersion, serverDraftVersion:prevVersion, savedAt:Number(prevDraft.savedAt || ts),
        serverNow:ts, endsAt:sessEndsAt, remainingMs:Math.max(0,sessEndsAt-ts),
      };
    }
    return conflict(prevDraft);
  }

  const nextVersion = prevVersion + 1;
  const draftPayload = { savedAt: ts, draftVersion: nextVersion, ...(deviceId ? { deviceId } : {}), ...(draftKey ? { clientAttemptKey: draftKey } : {}), answers: incomingAnswers };
  const serialized = JSON.stringify(draftPayload);
  if (serialized.length > 90000) throw new WisaaError(413, 'draft_too_large', 'حجم المسودة يتجاوز الحد المسموح.');

  // Check identity, assessment availability and the exact previous draft in
  // the write statement as well as on entry. Recovery can rotate access while
  // a phone's save is in flight. The same protection applies to late payloads.
  const late = ts > sessEndsAt + LATE_GRACE_MS;
  const saved = await db.prepare(
    `UPDATE wisaa_exam_sessions SET ${late ? 'late_payload_json' : 'last_draft_json'}=?
     WHERE assessment_id=? AND student_key=? AND submitted_at IS NULL AND last_draft_json IS ?
       AND EXISTS (SELECT 1 FROM wisaa_exam_access WHERE assessment_id=? AND student_key=? AND token_hash=? AND expires_at>?)
       AND EXISTS (SELECT 1 FROM wisaa_saved_assessments WHERE id=? AND scope_id=? AND share_code=?
                   AND status='assigned' AND policy_json IS ? AND version IS ?)`
  ).bind(serialized,row.id,studentKey,sess.last_draft_json ?? null,
    row.id,studentKey,await sha256Hex(sessionToken),ts,
    row.id,row.scope_id,row.share_code,row.policy_json,row.version).run();
  if (!saved.meta?.changes) {
    const current = await loadAssignedAssessmentByCode(db,row.share_code,ts);
    if (current.id !== row.id || current.policy_json !== row.policy_json || current.version !== row.version) {
      throw new WisaaError(409,'assessment_changed','تغيرت إعدادات الاختبار. أعد فتحه قبل متابعة الحفظ.');
    }
    const latest=await requireExamSession(db,row,sessionToken,body,ts);
    if (latest.submitted_at) throw new WisaaError(409,'session_already_submitted','سُلّمت هذه الجلسة بالفعل ولا يمكن تعديل مسودتها.');
    return conflict(safeJsonParse(latest.last_draft_json,null));
  }
  if (late) {
    return {
      saved: false,
      lateDraft: true,
      acceptedForScoring: false,
      studentKey,
      formCode: sess.form_code,
      draftVersion: prevVersion,
      serverNow: ts,
      endsAt: sessEndsAt,
      remainingMs: 0,
      messageAr: 'انتهى وقت الاختبار؛ بقيت آخر مسودة معتمدة قبل المهلة دون تعديل وحُفظ الإرسال المتأخر للمراجعة.',
    };
  }

  return {
    saved: true,
    conflict: false,
    lateDraft: false,
    studentKey,
    formCode: sess.form_code,
    draftVersion: nextVersion,
    savedAt: ts,
    serverNow: ts,
    endsAt: sessEndsAt,
    remainingMs: Math.max(0, sessEndsAt - ts),
  };
}

function normalizeMultiSelectResponse(item, response) {
  if (item.type !== 'multi_select' || !Array.isArray(item.options) || !item.options.length) return response;
  const list = Array.isArray(response) ? response : (response !== undefined && response !== null && response !== '' ? [response] : []);
  if (!list.length) return response;
  const idSet = new Set(item.options.map(o => String(o.id)));
  const byText = new Map(item.options.map(o => [String(o.text ?? '').trim(), String(o.id)]));
  return list.map(val => {
    const s = String(val).trim();
    if (idSet.has(s)) return s;
    return s ? (byText.get(s) || s) : '';
  });
}

function scoreFormItems(formItems, answerMap, gradingPolicy) {
  let autoEarned = 0;
  let autoMaxPoints = 0;
  let autoItemCount = 0;
  let pendingManualCount = 0;
  let pendingManualMaxPoints = 0;
  let totalMaxPoints = 0;
  const internalItems = [];

  for (const item of formItems) {
    const rawResp = answerMap[String(item.questionId)];
    if (item?.identity === true || item?.ungraded === true || (Number(item?.points) === 0 && ['short_answer', 'identity'].includes(item?.type))) {
      internalItems.push({
        slot: item.slot,
        questionId: item.questionId,
        questionVersion: item.questionVersion || '1.0',
        skillId: null,
        type: item.type || 'short_answer',
        gradingMode: 'identity',
        status: 'identity_ungraded',
        earnedPoints: 0,
        provisionalEarnedPoints: 0,
        maxPoints: 0,
        isCorrect: null,
        response: rawResp ?? null,
      });
      continue;
    }
    const normResp = normalizeMultiSelectResponse(item, rawResp);
    const graded = gradeResponse(item, normResp, gradingPolicy);

    totalMaxPoints += Number(graded.maxPoints || 0);

    let normalizedItemStatus = graded.status;
    let normalizedItemEarned = graded.earnedPoints;
    let normalizedItemCorrect = graded.isCorrect;
    let normalizedSubResults = null;

    if (graded.gradingMode === 'composite' && Array.isArray(graded.subResults) && graded.subResults.length) {
      let compPending = 0;
      let compAutoEarned = 0;
      normalizedSubResults = graded.subResults.map(sr => {
        if (isPendingManualItem(sr)) {
          pendingManualCount += 1;
          compPending += 1;
          pendingManualMaxPoints += Number(sr.maxPoints || 0);
          return {
            subQuestionId: sr.subQuestionId,
            type: sr.type,
            gradingMode: sr.gradingMode,
            status: sr.status,
            earnedPoints: null,
            maxPoints: round2(Number(sr.maxPoints || 0)),
            isCorrect: null,
          };
        }
        autoItemCount += 1;
        const pts = round2(Number(sr.earnedPoints || 0));
        autoEarned += pts;
        compAutoEarned += pts;
        autoMaxPoints += Number(sr.maxPoints || 0);
        return {
          subQuestionId: sr.subQuestionId,
          type: sr.type,
          gradingMode: sr.gradingMode,
          status: sr.status,
          earnedPoints: pts,
          maxPoints: round2(Number(sr.maxPoints || 0)),
          isCorrect: sr.isCorrect,
        };
      });
      if (compPending > 0) {
        normalizedItemStatus = 'partially_pending_manual';
        normalizedItemEarned = null;
        normalizedItemCorrect = null;
      } else {
        normalizedItemEarned = round2(compAutoEarned);
      }
    } else if (isPendingManualItem(graded)) {
      pendingManualCount += 1;
      pendingManualMaxPoints += Number(graded.maxPoints || 0);
      normalizedItemEarned = null;
      normalizedItemCorrect = null;
    } else {
      autoItemCount += 1;
      autoEarned += Number(graded.earnedPoints || 0);
      autoMaxPoints += Number(graded.maxPoints || 0);
    }

    internalItems.push({
      slot: item.slot,
      questionId: item.questionId,
      questionVersion: item.questionVersion || '1.0',
      skillId: item.skillId || null,
      type: item.type,
      gradingMode: graded.gradingMode,
      status: normalizedItemStatus,
      earnedPoints: normalizedItemEarned === null ? null : round2(Number(normalizedItemEarned)),
      provisionalEarnedPoints: graded.provisionalEarnedPoints !== undefined && graded.provisionalEarnedPoints !== null ? round2(Number(graded.provisionalEarnedPoints)) : null,
      maxPoints: round2(Number(graded.maxPoints || 0)),
      isCorrect: normalizedItemCorrect,
      response: rawResp ?? null,
      ...(normalizedSubResults ? { subResults: normalizedSubResults } : {}),
      ...(graded.noteAr ? { noteAr: graded.noteAr } : {}),
    });
  }

  autoEarned = round2(autoEarned);
  autoMaxPoints = round2(autoMaxPoints);
  pendingManualMaxPoints = round2(pendingManualMaxPoints);
  totalMaxPoints = round2(totalMaxPoints);

  return {autoEarned,autoMaxPoints,autoItemCount,pendingManualCount,pendingManualMaxPoints,totalMaxPoints,internalItems};
}

function extractAnswersMap(rawAnswers, formItems) {
  const byQid = new Map();
  const bySlot = new Map();
  if (Array.isArray(rawAnswers)) {
    for (const entry of rawAnswers) {
      if (!isPlainObject(entry)) continue;
      const val = entry.response !== undefined ? entry.response : entry.answer;
      if (entry.questionId) byQid.set(String(entry.questionId), val);
      if (entry.slot !== undefined && entry.slot !== null) bySlot.set(String(entry.slot), val);
    }
  } else if (isPlainObject(rawAnswers)) {
    for (const [k, v] of Object.entries(rawAnswers)) {
      byQid.set(String(k), v);
      bySlot.set(String(k), v);
    }
  }
  const resolved = {};
  for (const item of formItems) {
    const qid = String(item.questionId);
    const slotKey = String(item.slot);
    if (byQid.has(qid)) resolved[qid] = byQid.get(qid);
    else if (bySlot.has(slotKey)) resolved[qid] = bySlot.get(slotKey);
    else resolved[qid] = null;
  }
  return resolved;
}

function buildSubmissionReceipt(subRow, { row, policy, forms, formsData, replayed = false, session = null, serverNow = null } = {}) {
  const mp = safeJsonParse(subRow.answers_json, {}) || {};
  const mSum = isPlainObject(mp.summary) ? mp.summary : {};
  const mItems = Array.isArray(mp.items) ? mp.items : [];
  const restricted = Boolean(policy.restricted);
  const allowRevealKey = !restricted && policy.revealKeyAfterSubmit === true;
  const hideScore = restricted || policy.revealScoreOnSubmit === false;
  const mForm = forms.find(f => f.formCode === subRow.form_code || f.formId === mp.formId) || forms[0];
  const byQid = new Map((Array.isArray(mForm?.items) ? mForm.items : []).map(it => [String(it.questionId), it]));
  const mPending = Number(subRow.pending_manual ?? mSum.pendingManualCount ?? 0);
  const mAutoEarned = round2(Number(mSum.autoGradedPoints ?? subRow.earned ?? 0));
  const mManualEarned = round2(Number(mSum.manualGradedPoints ?? 0));
  const mTotalEarned = round2(mAutoEarned + mManualEarned);
  const mAutoMax = round2(Number(mSum.autoGradedMaxPoints ?? 0));
  const mTotalMax = round2(Number(subRow.max_points ?? mSum.totalMaxPoints ?? 0));
  const mFinal = mPending > 0 ? null : mTotalEarned;
  const durationMinutes = Number(policy.durationMinutes ?? formsData?.durationMinutes ?? 30);
  const lateSubmission = Boolean(mp.lateSubmission);
  const latePolicy = lateSubmission ? (mp.latePolicy || 'confirmed_before_deadline_saved_late_for_review') : null;

  const pendingManualItems = [];
  for (const it of mItems) {
    if (Array.isArray(it.subResults) && it.subResults.length) {
      for (const sr of it.subResults) {
        if (isPendingManualItem(sr)) {
          pendingManualItems.push({ slot: it.slot, questionId: it.questionId, subQuestionId: sr.subQuestionId, type: sr.type, maxPoints: sr.maxPoints, status: sr.status });
        }
      }
    } else if (isPendingManualItem(it)) {
      pendingManualItems.push({ slot: it.slot, questionId: it.questionId, type: it.type, maxPoints: it.maxPoints, status: it.status });
    }
  }

  return {
    ...(replayed ? { replayed: true } : {}),
    submissionId: subRow.id,
    assessmentId: row.id,
    shareCode: row.share_code,
    formId: mp.formId || mForm?.formId || null,
    formCode: subRow.form_code,
    studentName: subRow.student_name,
    studentRef: subRow.student_ref,
    submittedAt: Number(subRow.submitted_at),
    durationMinutes,
    policyVersion: mp.gradingPolicyVersion || policy.gradingPolicyVersion || 'wisaa-grading-v1.1',
    restricted,
    keyHidden: !allowRevealKey,
    status: mPending > 0 ? 'partially_graded_pending_manual' : 'graded',
    scoreStatus: mPending > 0 ? 'pending_manual' : 'final',
    certificateEligible: mPending === 0,
    lateSubmission,
    latePolicy,
    ...(lateSubmission ? { usedConfirmedDraft: Boolean(mp.usedConfirmedDraft), latePayloadSaved: Boolean(mp.latePayloadSaved) } : {}),
    ...(session ? {
      session: {
        studentKey: session.student_key,
        formCode: session.form_code,
        startedAt: Number(session.started_at),
        endsAt: Number(session.ends_at),
        extraMinutes: Number(session.extra_minutes || 0),
        ...(serverNow ? { serverNow } : {}),
      },
    } : {}),
    autoGradedPoints: hideScore ? null : mAutoEarned,
    autoGradedMaxPoints: mAutoMax,
    autoItemCount: Number(mSum.autoItemCount ?? 0),
    pendingManualCount: mPending,
    pendingManualMaxPoints: round2(Number(mSum.pendingManualMaxPoints ?? 0)),
    pendingManualItems,
    earned: hideScore ? null : mFinal,
    finalEarned: hideScore ? null : mFinal,
    provisionalEarned: hideScore ? null : mTotalEarned,
    maxPoints: mTotalMax,
    percent: (!hideScore && mPending === 0 && mTotalMax > 0) ? round2((mTotalEarned / mTotalMax) * 100) : null,
    autoPercent: (!hideScore && mAutoMax > 0) ? round2((mAutoEarned / mAutoMax) * 100) : null,
    items: mItems.map(it => {
      const orig = byQid.get(String(it.questionId));
      const out = {
        slot: it.slot,
        questionId: it.questionId,
        type: it.type,
        gradingMode: it.gradingMode,
        status: it.status,
        maxPoints: it.maxPoints,
        earnedPoints: hideScore ? null : it.earnedPoints,
        isCorrect: hideScore ? null : it.isCorrect,
      };
      if (it.provisionalEarnedPoints !== null && it.provisionalEarnedPoints !== undefined) {
        out.provisionalEarnedPoints = hideScore ? null : it.provisionalEarnedPoints;
      }
      if (Array.isArray(it.subResults)) {
        out.subResults = it.subResults.map(sr => ({
          subQuestionId: sr.subQuestionId,
          type: sr.type,
          gradingMode: sr.gradingMode,
          status: sr.status,
          maxPoints: sr.maxPoints,
          earnedPoints: hideScore ? null : sr.earnedPoints,
          isCorrect: hideScore ? null : sr.isCorrect,
        }));
      }
      if (it.noteAr) out.noteAr = it.noteAr;
      if (allowRevealKey && orig) {
        out.answerKey = orig.answerKey ?? null;
        if (orig.correctOptionText) out.correctOptionText = orig.correctOptionText;
        if (orig.explanation) out.explanation = orig.explanation;
      }
      return out;
    }),
    noteAr: replayed
      ? 'تم استلام تسليمك السابق بنجاح دون تكرار المحاولة.'
      : (lateSubmission
        ? 'وصل التسليم بعد انتهاء الوقت المحدد؛ اعتُمدت آخر إجابات مؤكدة قبل المهلة وحُفظ التسليم المتأخر للمعلم للمراجعة.'
        : (restricted
          ? 'سُجّلت إجاباتك وفق سياسة الاختبار المقيد؛ مفاتيح الإجابة والتعليل محجوبة.'
          : hideScore ? 'تم استلام إجاباتك. لا تُعرض الدرجات عند التسليم.'
          : (mPending > 0
            ? `تم تصحيح ${Number(mSum.autoItemCount ?? 0)} بندًا آليًا (${mAutoEarned} من ${mAutoMax})، ويوجد ${mPending} بندًا بانتظار التصحيح اليدوي للمعلم (${round2(Number(mSum.pendingManualMaxPoints ?? 0))} درجة).`
            : 'تم تسليم الاختبار وتصحيحه آليًا بالكامل.'))),
  };
}

/**
 * Deterministically grades a student assessment submission via gradeResponse(), persists it
 * to `wisaa_assessment_submissions` separating auto-graded points from `pending_manual` items,
 * enforces server exam sessions & late policy, and returns a policy-compliant student result.
 */
export async function submitAssessmentAttempt(db, assessmentIdOrCode, body, now = Date.now(), {shareCodeOnly = false, sessionToken = ''} = {}) {
  if (!isPlainObject(body)) {
    throw new WisaaError(400, 'invalid_submission', 'بيانات التسليم غير صالحة.');
  }
  const key = clip(assessmentIdOrCode, 80);
  if (!key) {
    throw new WisaaError(400, 'assessment_id_required', 'معرّف الاختبار أو رمز المشاركة مطلوب.');
  }
  const row = shareCodeOnly
    ? await db.prepare('SELECT * FROM wisaa_saved_assessments WHERE share_code=?').bind(key.toUpperCase()).first()
    : await db.prepare('SELECT * FROM wisaa_saved_assessments WHERE id=? OR share_code=?').bind(key, key.toUpperCase()).first();
  if (!row) {
    throw new WisaaError(404, 'assessment_not_found', 'الاختبار غير موجود.');
  }
  const ts = safeNow(now);
  const policy = safeJsonParse(row.policy_json, {}) || {};
  assertAssessmentShareOpen(row, policy, ts);

  let studentName = clip(body.studentName || body.name, 120);
  if (studentName.length < 2) {
    throw new WisaaError(400, 'student_name_required', 'اكتب اسم الطالب قبل تسليم الاختبار.');
  }
  let studentRef = body.studentRef ? clip(body.studentRef, 120) : null;
  const rawClientSubId = typeof body.clientSubmissionId === 'string' && body.clientSubmissionId.trim()
    ? body.clientSubmissionId.trim()
    : (typeof body.clientAttemptId === 'string' ? body.clientAttemptId.trim() : '');
  const clientSubmissionId = /^[A-Za-z0-9_-]{8,80}$/.test(rawClientSubId) ? rawClientSubId : null;

  const formsData = await readAssessment(db,row);
  const forms = Array.isArray(formsData.forms) ? formsData.forms : [];

  await ensureV6Tables(db);
  const practice = allowsSessionlessPractice(policy);
  const sess = practice && !sessionToken ? null : await requireExamSession(db, row, sessionToken, body, ts);
  const studentKey = sess?.student_key || await deriveStudentKey(studentRef, studentName);
  if (sess) { studentName = sess.student_name; studentRef = sess.student_ref; }

  const singleAttempt = policy.restricted || policy.allowRepeats !== true;
  const requestPredicate = `assessment_id=? AND scope_id=? AND json_extract(answers_json, '$.clientSubmissionId')=?
    AND (json_extract(answers_json, '$.receiptOwner')=? OR
      (json_extract(answers_json, '$.receiptOwner') IS NULL AND student_name=? AND student_ref IS ?))`;
  const receiptOwner = clientSubmissionId
    ? await sha256Hex(JSON.stringify([studentKey,normalizeArabicName(studentName),normalizeArabicDigits(studentRef || '').toLowerCase()]))
    : null;
  const requestBindings = [row.id,row.scope_id,clientSubmissionId,receiptOwner,studentName,studentRef];
  const findClientSubMatch = async () => {
    if (!clientSubmissionId) return null;
    return db.prepare(
      `SELECT * FROM wisaa_assessment_submissions WHERE ${requestPredicate} ORDER BY submitted_at DESC, id DESC LIMIT 1`
    ).bind(...requestBindings).first();
  };
  const matchedRow = await findClientSubMatch();
  if (matchedRow) return buildSubmissionReceipt(matchedRow, { row, policy, forms, formsData, replayed: true, session: sess, serverNow: ts });

  // 2. Idempotent double-submit when server session already committed submitted_at (unless repeats allowed)
  if (sess && sess.submitted_at && singleAttempt) {
    const prevRow = await findSessionSubmissionRow(db, row, studentKey, sess, studentRef, studentName);
    if (prevRow) {
      return buildSubmissionReceipt(prevRow, { row, policy, forms, formsData, replayed: true, session: sess, serverNow: ts });
    }
  }

  if (policy.restricted) {
    const dup = studentRef
      ? await db.prepare('SELECT id FROM wisaa_assessment_submissions WHERE assessment_id=? AND student_ref=? LIMIT 1').bind(row.id, studentRef).first()
      : await db.prepare('SELECT id FROM wisaa_assessment_submissions WHERE assessment_id=? AND LOWER(TRIM(student_name))=LOWER(TRIM(?)) LIMIT 1').bind(row.id, studentName).first();
    if (dup) {
      throw new WisaaError(409, 'already_submitted', 'سُجّل تسليم لهذا الطالب بالفعل في هذا الاختبار المقيد.');
    }
  }
  if (!forms.length) {
    throw new WisaaError(422, 'assessment_has_no_forms', 'الاختبار لا يحتوي على نماذج صالحة للتصحيح.');
  }

  const requestedForm = sess?.form_code || clip(body.formCode || body.formId, 80);
  const form = requestedForm
    ? forms.find(f => f.formCode === requestedForm || f.formId === requestedForm)
    : forms[0];
  if (!form) {
    throw new WisaaError(400, 'invalid_form_code', `رمز النموذج (${requestedForm}) غير مطابق لهذا الاختبار.`);
  }

  const gradingPolicy = buildGradingPolicy(policy);
  const policyVersion = gradingPolicy.policyVersion;

  const incomingAnswers = body.answers ?? body.responses ?? {};
  const isLate = Boolean(sess && ts > Number(sess.ends_at) + LATE_GRACE_MS);
  const latePolicy = isLate ? (policy.latePolicy || 'confirmed_before_deadline_saved_late_for_review') : null;
  let scoringRawAnswers = incomingAnswers;
  let usedConfirmedDraft = false;
  let latePayloadJson = null;

  if (isLate) {
    const savedDraft = safeJsonParse(sess.last_draft_json, null);
    if (savedDraft && (isPlainObject(savedDraft.answers) || Array.isArray(savedDraft.answers))) {
      scoringRawAnswers = savedDraft.answers;
      usedConfirmedDraft = true;
    } else {
      scoringRawAnswers = {};
      usedConfirmedDraft = false;
    }
    const rawLate = JSON.stringify({
      submittedAt: ts,
      endsAt: Number(sess.ends_at),
      delayMs: ts - Number(sess.ends_at),
      answers: incomingAnswers,
    });
    latePayloadJson = rawLate.length <= 90000 ? rawLate : JSON.stringify({ submittedAt: ts, endsAt: Number(sess.ends_at), truncated: true });
  }

  const formItems = Array.isArray(form.items) ? form.items : [];
  const answerMap = extractAnswersMap(scoringRawAnswers, formItems);

  const {autoEarned,autoMaxPoints,autoItemCount,pendingManualCount,pendingManualMaxPoints,totalMaxPoints,internalItems} =
    scoreFormItems(formItems,answerMap,gradingPolicy);

  const submissionId = newId('sub');
  const finalEarned = pendingManualCount > 0 ? null : autoEarned;
  const dbEarned = autoMaxPoints > 0 ? autoEarned : null;

  const persistedPayload = {
    ...(clientSubmissionId ? { clientSubmissionId,receiptOwner } : {}),
    ...(sess ? { studentKey } : {}),
    assessmentVersion: Number(row.version) || 1,
    contentVersionId: computeAssessmentContentVersionId(formsData),
    submissionKind: 'digital',
    attendanceStatus: pendingManualCount > 0 ? 'grading' : 'graded',
    gradingPolicyVersion: policyVersion,
    formId: form.formId,
    formCode: form.formCode,
    ...(isLate ? { lateSubmission: true, latePolicy, usedConfirmedDraft, latePayloadSaved: Boolean(latePayloadJson) } : {}),
    responses: answerMap,
    summary: {
      autoGradedPoints: autoEarned,
      autoGradedMaxPoints: autoMaxPoints,
      autoItemCount,
      pendingManualCount,
      pendingManualMaxPoints,
      totalMaxPoints,
      finalEarned,
    },
    items: internalItems,
  };

  const answersJson = JSON.stringify(persistedPayload);
  if (answersJson.length > 100000) {
    throw new WisaaError(413, 'submission_too_large', 'حجم إجابات التسليم يتجاوز الحد المسموح (100 كيلوبايت).');
  }

  const staleDraft = () => new WisaaError(409, 'draft_version_conflict', 'توجد إجابات أحدث. راجع النسخة المحفوظة قبل تسليم الاختبار.');
  if (sess && body.expectedDraftVersion != null && Number(body.expectedDraftVersion) !== Number(safeJsonParse(sess.last_draft_json,null)?.draftVersion || 0)) throw staleDraft();

  // A single D1 batch owns both the score and the session marker. If the
  // database commits but its acknowledgment never arrives, there is no
  // compensating unlock that could accidentally authorize a second attempt.
  const guards = [`EXISTS (SELECT 1 FROM wisaa_saved_assessments
    WHERE id=? AND scope_id=? AND status='assigned' AND share_code=? AND policy_json IS ? AND version IS ?)`];
  const bindings = [row.id, row.scope_id, row.share_code, row.policy_json, row.version];
  if (sess) {
    guards.push(`EXISTS (SELECT 1 FROM wisaa_exam_sessions s
      JOIN wisaa_exam_access a ON a.assessment_id=s.assessment_id AND a.student_key=s.student_key
      WHERE s.assessment_id=? AND s.student_key=? AND s.form_code=? AND s.last_draft_json IS ?
        AND a.token_hash=? AND a.expires_at>? ${singleAttempt ? 'AND s.submitted_at IS NULL' : ''})`);
    bindings.push(row.id,studentKey,sess.form_code,sess.last_draft_json ?? null,await sha256Hex(sessionToken),ts);
  }
  if (clientSubmissionId && !(sess && singleAttempt)) {
    // The request identifier is scoped to this learner. Other learners may
    // independently generate the same value without displacing this receipt.
    guards.push(`NOT EXISTS (SELECT 1 FROM wisaa_assessment_submissions WHERE ${requestPredicate})`);
    bindings.push(...requestBindings);
  }
  const statements = [db.prepare(
    `INSERT INTO wisaa_assessment_submissions
     (id, assessment_id, scope_id, student_name, student_ref, form_code, answers_json, earned, max_points, pending_manual, submitted_at)
     SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ${guards.join(' AND ')}`
  ).bind(submissionId,row.id,row.scope_id,studentName,studentRef,form.formCode,answersJson,dbEarned,totalMaxPoints,pendingManualCount,ts,...bindings)];
  if (sess) {
    statements.push(db.prepare(
      `UPDATE wisaa_exam_sessions SET submitted_at=?,late_payload_json=COALESCE(?,late_payload_json)
       WHERE assessment_id=? AND student_key=? AND EXISTS
       (SELECT 1 FROM wisaa_assessment_submissions WHERE id=? AND assessment_id=? AND scope_id=?)`
    ).bind(ts,latePayloadJson,row.id,studentKey,submissionId,row.id,row.scope_id));
  }
  const [inserted] = await db.batch(statements);
  if (!inserted.meta?.changes) {
    const current = await loadAssignedAssessmentByCode(db, row.share_code, ts);
    if (current.id !== row.id || current.policy_json !== row.policy_json || current.version !== row.version) {
      throw new WisaaError(409,'assessment_changed','تغيرت إعدادات الاختبار. أعد فتحه قبل متابعة التسليم.');
    }
    const latest = sess ? await requireExamSession(db,row,sessionToken,body,ts) : null;
    const persisted = latest?.submitted_at && singleAttempt
      ? await findSessionSubmissionRow(db,row,studentKey,latest,studentRef,studentName)
      : await findClientSubMatch();
    if (persisted) {
      return buildSubmissionReceipt(persisted, {row,policy,forms,formsData,replayed:true,session:latest,serverNow:ts});
    }
    throw staleDraft();
  }

  const syntheticRow = {
    id: submissionId,
    assessment_id: row.id,
    scope_id: row.scope_id,
    student_name: studentName,
    student_ref: studentRef,
    form_code: form.formCode,
    answers_json: answersJson,
    earned: dbEarned,
    max_points: totalMaxPoints,
    pending_manual: pendingManualCount,
    submitted_at: ts,
  };
  return buildSubmissionReceipt(syntheticRow, { row, policy, forms, formsData, replayed: false, session: sess, serverNow: ts });
}

function isPendingManualItem(item) {
  if (!item) return false;
  if (item.status === 'graded_manual') return false;
  if (item.gradingMode === 'manual') return true;
  return item.earnedPoints === null
    || item.earnedPoints === undefined
    || item.status === 'pending_manual_rubric'
    || item.status === 'pending_teacher_check'
    || item.status === 'unsupported_type';
}

function isManuallyGradableItem(item) {
  return item?.gradingMode === 'manual'
    || item?.status === 'pending_manual_rubric'
    || item?.status === 'pending_teacher_check'
    || item?.status === 'graded_manual'
    || item?.status === 'unsupported_type';
}

function computeFormMaxPoints(form) {
  if (!form || !Array.isArray(form.items) || !form.items.length) return null;
  let sum = 0;
  for (const it of form.items) {
    if (it?.identity === true || it?.ungraded === true) continue;
    if (Array.isArray(it.subQuestions) && it.subQuestions.length) {
      for (const sq of it.subQuestions) sum += Number(sq?.points ?? 1);
    } else {
      sum += Number(it?.points ?? 1);
    }
  }
  return sum > 0 ? round2(sum) : null;
}

function recalculateSubmissionSummary(items) {
  let autoEarned = 0;
  let autoMax = 0;
  let autoItemCount = 0;
  let manualGradedEarned = 0;
  let manualGradedMax = 0;
  let pendingManualCount = 0;
  let pendingManualMax = 0;
  let totalMax = 0;

  for (const item of items) {
    if (item?.gradingMode === 'identity' || item?.status === 'identity_ungraded') continue;
    if (Array.isArray(item.subResults) && item.subResults.length) {
      let subAutoEarned = 0;
      let subManualEarned = 0;
      let subMax = 0;
      let subPending = 0;
      for (const sr of item.subResults) {
        const sMax = Number(sr.maxPoints || 0);
        subMax += sMax;
        totalMax += sMax;
        if (isPendingManualItem(sr)) {
          pendingManualCount += 1;
          pendingManualMax += sMax;
          subPending += 1;
        } else if (sr.status === 'graded_manual') {
          const pts = Number(sr.earnedPoints || 0);
          manualGradedEarned += pts;
          manualGradedMax += sMax;
          subManualEarned += pts;
        } else {
          const pts = Number(sr.earnedPoints || 0);
          autoItemCount += 1;
          autoEarned += pts;
          autoMax += sMax;
          subAutoEarned += pts;
        }
      }
      const subEarned = round2(subAutoEarned + subManualEarned);
      item.maxPoints = round2(subMax);
      if (subPending > 0) {
        item.status = 'partially_pending_manual';
        item.earnedPoints = null;
        item.provisionalEarnedPoints = subEarned;
        item.isCorrect = null;
      } else {
        item.status = item.subResults.some(sr => sr.status === 'graded_manual') ? 'graded_composite_with_manual' : 'graded';
        item.earnedPoints = subEarned;
        item.provisionalEarnedPoints = subEarned;
        item.isCorrect = subMax > 0 ? subEarned >= subMax : true;
      }
      continue;
    }

    const iMax = Number(item.maxPoints || 0);
    totalMax += iMax;
    if (isPendingManualItem(item)) {
      pendingManualCount += 1;
      pendingManualMax += iMax;
    } else if (item.status === 'graded_manual') {
      manualGradedEarned += Number(item.earnedPoints || 0);
      manualGradedMax += iMax;
    } else {
      autoItemCount += 1;
      autoEarned += Number(item.earnedPoints || 0);
      autoMax += iMax;
    }
  }

  autoEarned = round2(autoEarned);
  autoMax = round2(autoMax);
  manualGradedEarned = round2(manualGradedEarned);
  manualGradedMax = round2(manualGradedMax);
  pendingManualMax = round2(pendingManualMax);
  totalMax = round2(totalMax);
  const totalEarned = round2(autoEarned + manualGradedEarned);
  const finalEarned = pendingManualCount === 0 ? totalEarned : null;
  const dbEarned = (autoMax + manualGradedMax) > 0 ? totalEarned : null;

  return {
    summary: {
      autoGradedPoints: autoEarned,
      autoGradedMaxPoints: autoMax,
      autoItemCount,
      manualGradedPoints: manualGradedEarned,
      manualGradedMaxPoints: manualGradedMax,
      pendingManualCount,
      pendingManualMaxPoints: pendingManualMax,
      totalMaxPoints: totalMax,
      finalEarned,
    },
    pendingManualCount,
    totalEarned,
    finalEarned,
    dbEarned,
    totalMax,
  };
}

async function requireOwnedAssessment(db, actor, assessmentId, {aggregateOnly=false}={}) {
  requireScopedActor(actor);
  const id = clip(assessmentId, 80);
  if (!id) throw new WisaaError(400, 'assessment_id_required', 'معرّف الاختبار مطلوب.');
  const row = await db.prepare('SELECT * FROM wisaa_saved_assessments WHERE id=? AND scope_id=?')
    .bind(id, actor.scopeId).first();
  if (!row || (row.owner_id !== actor.teacherId && !(aggregateOnly && actor.schoolId && actor.role==='director'))) {
    throw new WisaaError(404, 'assessment_not_found', 'الاختبار غير موجود في مساحتك.');
  }
  return row;
}

function buildQuestionMetaLookup(formsData) {
  const byFormAndQid = new Map();
  const byQid = new Map();
  for (const form of (Array.isArray(formsData?.forms) ? formsData.forms : [])) {
    for (const it of (Array.isArray(form.items) ? form.items : [])) {
      const meta = {
        stem: it.stem || '',
        rubric: Array.isArray(it.rubric) ? it.rubric : null,
        skillId: it.skillId || null,
        subQuestions: Array.isArray(it.subQuestions)
          ? Object.fromEntries(it.subQuestions.map(sq => [String(sq.id), { stem: sq.stem || '', rubric: sq.rubric || null }]))
          : null,
      };
      byFormAndQid.set(`${form.formCode}:${it.questionId}`, meta);
      if (!byQid.has(String(it.questionId))) byQid.set(String(it.questionId), meta);
    }
  }
  return (formCode, questionId) => byFormAndQid.get(`${formCode}:${questionId}`) || byQid.get(String(questionId)) || null;
}

/**
 * Lists submissions for an owned (or school-director) saved assessment, enriches manual items
 * with stems/rubrics for teacher grading, and computes cohort metrics & support/excellence groups
 * ready for the Connected Analytics -> Intervention Plan & Report engine.
 * Ungraded manual submissions are marked 'grading' and NEVER coerced to 0.
 */
export async function listAssessmentSubmissions(db, actor, assessmentId, { limit, cursor, now = Date.now() } = {}) {
  requireScopedActor(actor);
  const tsNow = safeNow(now);
  const sourceRevision = await entityRevision(db, actor.scopeId, 'assessment', String(assessmentId));
  const row = await requireOwnedAssessment(db, actor, assessmentId, {aggregateOnly:true});
  const formsData = await readAssessment(db,row);
  const policy = safeJsonParse(row.policy_json, {}) || {};
  const lookupMeta = buildQuestionMetaLookup(formsData);

  // Keyset pagination loop (LIMIT 500 batches up to 5000) — never silently truncates at 200!
  const rows = [];
  let lastSubAt = null;
  let lastId = '';
  for (let page = 0; page < 10; page++) {
    const subRes = lastSubAt === null
      ? await db.prepare(
          `SELECT * FROM wisaa_assessment_submissions
           WHERE assessment_id=? AND scope_id=?
           ORDER BY submitted_at DESC, id DESC
           LIMIT 500`
        ).bind(row.id, actor.scopeId).all()
      : await db.prepare(
          `SELECT * FROM wisaa_assessment_submissions
           WHERE assessment_id=? AND scope_id=?
             AND (submitted_at < ? OR (submitted_at = ? AND id < ?))
           ORDER BY submitted_at DESC, id DESC
           LIMIT 500`
        ).bind(row.id, actor.scopeId, lastSubAt, lastSubAt, lastId).all();
    const chunk = subRes.results || [];
    if (!chunk.length) break;
    rows.push(...chunk);
    const tail = chunk[chunk.length - 1];
    lastSubAt = Number(tail.submitted_at);
    lastId = String(tail.id);
    if (chunk.length < 500) break;
  }
  if (rows.length === 5000) {
    const beyond = await db.prepare('SELECT COUNT(*) AS n FROM wisaa_assessment_submissions WHERE assessment_id=? AND scope_id=?').bind(row.id, actor.scopeId).first();
    if (Number(beyond?.n || 0) > rows.length) throw new WisaaError(413, 'assessment_cohort_too_large', 'يتجاوز الفوج 5000 تسليم؛ قسّم القراءة أو الفوج قبل إنشاء التقرير. لم تُعرض لقطة جزئية على أنها مكتملة.');
  }

  const allSubmissions = [];
  const cohortRecords = [];
  const supportStudents = [];
  const averageStudents = [];
  const excellenceStudents = [];
  const nonGradedStudents = [];
  const missedSkillMap = new Map();
  const itemResponses = [];
  let pendingManualSubmissionsCount = 0;
  let absentCount = 0;
  let unrecordedCount = 0;
  let exemptCount = 0;
  let gradedSubmissionsCount = 0;

  for (const r of rows) {
    const payload = safeJsonParse(r.answers_json, {}) || {};
    const items = Array.isArray(payload.items) ? payload.items : [];
    const summary = isPlainObject(payload.summary) ? payload.summary : {};
    const submissionKind = typeof payload.submissionKind === 'string' ? payload.submissionKind : 'digital';
    const attStatus = ['absent', 'unrecorded', 'exempt'].includes(payload.attendanceStatus) ? payload.attendanceStatus : null;
    const isNonGradedRoster = attStatus !== null;
    const pendingManualCount = isNonGradedRoster ? 0 : Number(r.pending_manual ?? summary.pendingManualCount ?? 0);
    const maxPoints = Number(r.max_points ?? summary.totalMaxPoints ?? 0);
    const provisionalEarned = (!isNonGradedRoster && r.earned !== null && r.earned !== undefined)
      ? Number(r.earned)
      : (!isNonGradedRoster && summary.autoGradedPoints !== undefined && summary.autoGradedPoints !== null ? Number(summary.autoGradedPoints) : null);
    const finalEarned = (!isNonGradedRoster && pendingManualCount === 0 && provisionalEarned !== null && Number.isFinite(provisionalEarned))
      ? provisionalEarned
      : null;
    const percent = (finalEarned !== null && maxPoints > 0) ? round2((finalEarned / maxPoints) * 100) : null;

    const enrichedItems = items.map(it => {
      const meta = lookupMeta(r.form_code, it.questionId);
      const subResults = Array.isArray(it.subResults)
        ? it.subResults.map(sr => ({
            ...sr,
            stem: meta?.subQuestions?.[String(sr.subQuestionId)]?.stem || null,
            rubric: meta?.subQuestions?.[String(sr.subQuestionId)]?.rubric || null,
            needsManualGrade: isPendingManualItem(sr),
          }))
        : undefined;
      return {
        ...it,
        stem: meta?.stem || null,
        rubric: meta?.rubric || null,
        needsManualGrade: subResults
          ? subResults.some(sr => sr.needsManualGrade)
          : isPendingManualItem(it),
        ...(subResults ? { subResults } : {}),
      };
    });

    const missedItems = enrichedItems.filter(
      it => it.isCorrect === false || (it.earnedPoints !== null && it.earnedPoints !== undefined && it.maxPoints > 0 && (it.earnedPoints / it.maxPoints) < 0.6)
    );
    const weaknessSkills = [...new Set(
      missedItems.map(it => it.skillId).filter(Boolean)
    )];

    const subStatus = isNonGradedRoster
      ? attStatus
      : (pendingManualCount > 0 ? 'partially_graded_pending_manual' : 'graded');

    allSubmissions.push({
      id: r.id,
      assessmentId: r.assessment_id,
      studentName: r.student_name,
      studentRef: r.student_ref,
      formCode: r.form_code,
      submissionKind,
      attendanceStatus: attStatus || (pendingManualCount > 0 ? 'grading' : 'graded'),
      status: subStatus,
      scoreStatus: isNonGradedRoster ? attStatus : (pendingManualCount > 0 ? 'pending_manual' : 'final'),
      certificateEligible: !isNonGradedRoster && pendingManualCount === 0,
      lateSubmission: Boolean(payload.lateSubmission),
      latePolicy: payload.latePolicy || null,
      earned: finalEarned,
      finalEarned,
      provisionalEarned: provisionalEarned !== null && Number.isFinite(provisionalEarned) ? round2(provisionalEarned) : null,
      maxPoints: round2(maxPoints),
      percent,
      pendingManualCount,
      submittedAt: Number(r.submitted_at),
      summary,
      items: enrichedItems,
      auditTrail: Array.isArray(payload.auditTrail) ? payload.auditTrail : [],
      weaknessSkills,
      ...(payload.omrOperationId ? { omrOperationId: payload.omrOperationId } : {}),
      ...(payload.note ? { note: payload.note } : {}),
    });

    const studentCohortId = r.student_ref ? `ref:${String(r.student_ref).trim().toLowerCase()}` : r.id;

    if (isNonGradedRoster) {
      if (attStatus === 'absent') absentCount += 1;
      else if (attStatus === 'unrecorded') unrecordedCount += 1;
      else if (attStatus === 'exempt') exemptCount += 1;
      cohortRecords.push({
        studentId: studentCohortId,
        name: r.student_name,
        score: attStatus,
        maxScore: maxPoints || null,
      });
      nonGradedStudents.push({
        name: r.student_name,
        studentRef: r.student_ref || null,
        status: attStatus,
        maxScore: maxPoints > 0 ? round2(maxPoints) : null,
        note: payload.note || null,
      });
    } else if (pendingManualCount > 0) {
      pendingManualSubmissionsCount += 1;
      cohortRecords.push({
        studentId: studentCohortId,
        name: r.student_name,
        score: 'grading',
        maxScore: maxPoints || null,
      });
      nonGradedStudents.push({
        name: r.student_name,
        studentRef: r.student_ref || null,
        status: 'grading',
        maxScore: maxPoints > 0 ? round2(maxPoints) : null,
      });
    } else if (finalEarned !== null) {
      gradedSubmissionsCount += 1;
      cohortRecords.push({
        studentId: studentCohortId,
        name: r.student_name,
        score: finalEarned,
        maxScore: maxPoints || null,
      });
      const scoresByItem = {};
      const answersByItem = {};
      for (const it of enrichedItems) {
        if (!it?.questionId) continue;
        if (it.earnedPoints !== null && it.earnedPoints !== undefined) scoresByItem[String(it.questionId)] = Number(it.earnedPoints);
        if (it.response !== undefined) answersByItem[String(it.questionId)] = it.response;
      }
      if (Object.keys(scoresByItem).length) itemResponses.push({ scores: scoresByItem, answers: answersByItem });
      const snap = {
        name: r.student_name,
        studentRef: r.student_ref || null,
        score: finalEarned,
        maxScore: maxPoints > 0 ? round2(maxPoints) : null,
        percent,
        weaknessSkills,
      };
      if (percent !== null && (finalEarned / maxPoints) * 100 < 60) {
        supportStudents.push(snap);
      } else if (percent !== null && (finalEarned / maxPoints) * 100 >= 85) {
        excellenceStudents.push({
          name: r.student_name,
          studentRef: r.student_ref || null,
          score: finalEarned,
          maxScore: maxPoints > 0 ? round2(maxPoints) : null,
          percent,
        });
      } else {
        averageStudents.push(snap);
      }
      for (const it of missedItems) {
        const sk = it.skillId;
        if (!sk) continue;
        if (!missedSkillMap.has(sk)) {
          missedSkillMap.set(sk, { skillId: sk, missedCount: 0, studentsByKey: new Map(), questionIds: new Set() });
        }
        const bkt = missedSkillMap.get(sk);
        bkt.missedCount += 1;
        bkt.studentsByKey.set(r.id, {
          name: r.student_name,
          studentRef: r.student_ref || null,
          score: finalEarned,
          maxScore: maxPoints > 0 ? round2(maxPoints) : null,
          percent,
        });
        if (it.questionId) bkt.questionIds.add(String(it.questionId));
      }
    }
  }

  const missedSkillsSummary = [...missedSkillMap.values()]
    .map(b => ({
      skillId: b.skillId,
      missedCount: b.missedCount,
      affectedStudentCount: b.studentsByKey.size,
      affectedStudents: [...b.studentsByKey.values()],
      sampleQuestionIds: [...b.questionIds].slice(0, 6),
    }))
    .sort((a, b) => (b.affectedStudentCount - a.affectedStudentCount) || (b.missedCount - a.missedCount));

  const firstFormItems = Array.isArray(formsData.forms?.[0]?.items) ? formsData.forms[0].items : [];
  const itemDefs = firstFormItems.map(it => {
    const maxP = Array.isArray(it.subQuestions) && it.subQuestions.length
      ? round2(it.subQuestions.reduce((s, sq) => s + Number(sq?.points ?? 1), 0))
      : round2(Number(it.points ?? 1));
    return {
      id: String(it.questionId),
      version: it.questionVersion || '1',
      scoringType: (it.type === 'multi_select' || maxP !== 1 || Array.isArray(it.subQuestions)) ? 'partial' : 'binary',
      maxPoints: maxP,
      skills: Array.isArray(it.skills) && it.skills.length ? it.skills : (it.skillId ? [it.skillId] : []),
    };
  });
  const itemAnalysis = itemDefs.length && itemResponses.length
    ? analyzeItemsAndSkills(itemDefs, itemResponses)
    : { allowed: false, itemStats: [], skillStats: [] };

  const defaultMax = computeFormMaxPoints(formsData.forms?.[0])
    || (allSubmissions.length && allSubmissions[0].maxPoints > 0 ? allSubmissions[0].maxPoints : null);
  const cohortSummary = cohortRecords.length
    ? analyzeCohortScores(cohortRecords, {
        maxScore: defaultMax,
        passThreshold: defaultMax ? defaultMax / 2 : null,
        masteryThreshold: defaultMax ? defaultMax * 0.85 : null,
        unit: 'attempt',
      })
    : {
        counts: { enrolled: 0, graded: 0, absent: 0, exempt: 0, unrecorded: 0, grading: 0, incomplete: 0, missing: 0, needsReview: 0 },
        stats: {
          maxScore: defaultMax, mean: null, median: null, min: null, max: null,
          equalWeightPercentMean: null, totalPointsRatioPercent: null, totalEarned: 0, totalPossible: 0,
          passRatePercent: null, masteryRatePercent: null,
        },
      };

  const totalCount = allSubmissions.length;
  let pagedSubmissions = allSubmissions;
  let nextCursor = null;
  let hasMore = false;
  const pageLimit = limit !== undefined && limit !== null && String(limit).trim() !== ''
    ? Math.max(1, Math.min(500, Math.trunc(Number(limit)) || 50))
    : null;
  if (pageLimit !== null) {
    let startIdx = 0;
    const cleanCursor = cursor ? String(cursor).trim() : '';
    if (cleanCursor) {
      const idx = allSubmissions.findIndex(s => s.id === cleanCursor);
      startIdx = idx >= 0 ? idx + 1 : totalCount;
    }
    const endIdx = Math.min(totalCount, startIdx + pageLimit);
    pagedSubmissions = allSubmissions.slice(startIdx, endIdx);
    hasMore = endIdx < totalCount;
    nextCursor = hasMore && pagedSubmissions.length ? pagedSubmissions[pagedSubmissions.length - 1].id : null;
  }

  const partialSampleWarningAr = (pendingManualSubmissionsCount > 0 && gradedSubmissionsCount > 0)
    ? `تنبيه عينة جزئية: التقرير/المتوسط الحالي مبني على ${gradedSubmissionsCount} تسليمًا مصححًا فقط من أصل ${totalCount} سجلًا (${pendingManualSubmissionsCount} قيد التصحيح اليدوي${absentCount ? `، ${absentCount} غائب` : ''}) — ولا تمثل هذه النتيجة الصف كاملًا بعد.`
    : null;

  if (sourceRevision !== await entityRevision(db, actor.scopeId, 'assessment', row.id)) {
    throw new WisaaError(409, 'source_changed', 'تغيّرت نتائج الاختبار أثناء القراءة؛ حدّث النتائج قبل إنشاء الخطة والتقرير.');
  }
  if (row.owner_id!==actor.teacherId) {
    // No roster, audit log, session, chart series or intervention action crosses
    // the owner boundary. Repeat submissions are not additional learners.
    const size=new Set(cohortRecords.filter(r=>typeof r.score==='number').map(r=>r.studentId)).size;
    const suppressed=size<5;
    return {aggregateOnly:true,suppressed,assessment:{id:row.id},submissions:[],
      cohortSummary:suppressed?null:{counts:{graded:gradedSubmissionsCount},stats:{equalWeightPercentMean:cohortSummary.stats.equalWeightPercentMean}},
      noteAr:suppressed?'حُجبت نتائج المجموعة الصغيرة لحماية خصوصية الطلاب.':'يتاح ملخص المجموعة فقط. كشف الطلاب محفوظ لدى مالك الاختبار.'};
  }
  const sourceVersion = `assessment:${row.id}:${Number(row.version) || 1}:${sourceRevision}`;

  return {
    assessment: {
      id: row.id,
      title: row.title,
      trackId: row.track_id,
      shareCode: row.share_code,
      status: row.status,
      ...shareLifecycleFields(row, policy, tsNow),
      version: Number(row.version) || 1,
      restricted: Boolean(policy.restricted),
      durationMinutes: Number(policy.durationMinutes ?? formsData.durationMinutes ?? 30),
      maxPoints: defaultMax,
      formCount: Array.isArray(formsData.forms) ? formsData.forms.length : 0,
      formsMeta: (Array.isArray(formsData.forms) ? formsData.forms : []).map((f, idx) => ({
        index: idx,
        formCode: f.formCode,
        formId: f.formId,
        itemCount: Array.isArray(f.items) ? f.items.length : 0,
      })),
      rekeyHistory: Array.isArray(policy.rekeyHistory) ? policy.rekeyHistory : [],
    },
    totalCount,
    totalSubmissions: totalCount,
    nextCursor,
    hasMore,
    gradedSubmissionsCount,
    pendingManualSubmissionsCount,
    absentCount,
    unrecordedCount,
    exemptCount,
    partialSampleWarningAr,
    cohortSummary,
    itemAnalysis,
    supportStudents,
    averageStudents,
    excellenceStudents,
    nonGradedStudents,
    missedSkillsSummary,
    interventionPayload: {
      sourceType: 'assessment',
      sourceRef: `assessment:${row.id}`,
      expectedSourceVersion: sourceVersion,
      sourceVersion,
      title: row.title,
      cohortSummary: { ...cohortSummary, partialSampleWarningAr },
      supportStudents,
      averageStudents,
      excellenceStudents,
      nonGradedStudents,
    },
    submissions: pagedSubmissions,
    noteAr: partialSampleWarningAr
      || (pendingManualSubmissionsCount > 0
        ? `يوجد ${pendingManualSubmissionsCount} تسليمًا يتضمن بنودًا بانتظار التصحيح اليدوي؛ فُصلت عن المتوسطات ولم تُحتسب صفرًا.`
        : (totalCount ? 'جميع التسليمات المرصودة جاهزة لبناء الخطة العلاجية والتقرير المرتبط مع فصل الغياب وغير المرصود.' : 'لا توجد تسليمات طلاب بعد لهذا الاختبار.')),
  };
}

function csvSafeCell(v) {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export function formatAssessmentSubmissionsCsv(subData) {
  if (subData?.aggregateOnly) throw new WisaaError(403,'private_roster','تصدير كشف الطلاب متاح لمالك الاختبار فقط.');
  const headers = ['معرف التسليم', 'اسم الطالب', 'معرف الطالب', 'النموذج', 'حالة الدرجة', 'الدرجة النهائية', 'الدرجة الأولية', 'الدرجة العظمى', 'النسبة %', 'متأخر', 'وقت التسليم'];
  const nonGraded = new Set(['absent', 'unrecorded', 'exempt']);
  const rows = (subData?.submissions || []).map(s => {
    const ng = nonGraded.has(s.scoreStatus) || nonGraded.has(s.status);
    return [
      s.id, s.studentName, s.studentRef || '', s.formCode, s.scoreStatus || s.status,
      ng ? '' : (s.finalEarned ?? ''), ng ? '' : (s.provisionalEarned ?? ''), s.maxPoints ?? '', ng ? '' : (s.percent ?? ''),
      s.lateSubmission ? 'نعم' : 'لا', s.submittedAt ? new Date(s.submittedAt).toISOString() : '',
    ];
  });
  return '\uFEFF' + [headers, ...rows].map(r => r.map(csvSafeCell).join(',')).join('\r\n');
}

/**
 * Records either a verified Paper/OMR submission OR an explicit roster attendance status
 * (`absent` | `unrecorded` | `exempt`) directly into `wisaa_assessment_submissions` for an owned
 * saved assessment, unifying digital + paper + attendance inside one honest cohort & reporting flow.
 */
export async function recordPaperOrRosterSubmission(db, actor, assessmentId, body, now = Date.now()) {
  if (!isPlainObject(body)) {
    throw new WisaaError(400, 'invalid_request', 'بيانات تسجيل الورقة أو حالة الطالب غير صالحة.');
  }
  const ts = safeNow(now);
  const row = await requireOwnedAssessment(db, actor, assessmentId);
  const studentName = clip(body.studentName || body.name, 120);
  if (studentName.length < 2) {
    throw new WisaaError(400, 'student_name_required', 'اسم الطالب مطلوب (حرفان على الأقل).');
  }
  const studentRef = body.studentRef ? clip(body.studentRef, 120) : null;
  const formsData = await readAssessment(db,row);
  const forms = Array.isArray(formsData.forms) ? formsData.forms : [];
  const requestedForm = clip(body.formCode || body.formId, 80);
  const form = requestedForm
    ? (forms.find(f => f.formCode === requestedForm || f.formId === requestedForm) || forms[0])
    : forms[0];
  const formCode = form?.formCode || requestedForm || 'FORM-أ';
  const defaultMax = computeFormMaxPoints(form) || 10;

  const rawAtt = clip(body.attendanceStatus, 30);
  const isRosterStatus = body.submissionKind === 'roster_status' || ['absent', 'unrecorded', 'exempt'].includes(rawAtt);

  let submissionId = newId('sub');
  let dbEarned = null;
  let totalMaxPoints = defaultMax;
  let pendingManualCount = 0;
  let persistedPayload;

  if (isRosterStatus) {
    if (!['absent', 'unrecorded', 'exempt'].includes(rawAtt)) {
      throw new WisaaError(400, 'invalid_attendance_status', 'حالة الكشف يجب أن تكون absent أو unrecorded أو exempt.');
    }
    const explicitMax = Number(body.maxPoints ?? body.maxScore);
    totalMaxPoints = Number.isFinite(explicitMax) && explicitMax > 0 ? round2(explicitMax) : defaultMax;
    persistedPayload = {
      submissionKind: 'roster_status',
      attendanceStatus: rawAtt,
      formId: form?.formId || null,
      formCode,
      note: clip(body.note, 300) || null,
      recordedBy: actor.teacherId,
      recordedAt: ts,
      summary: {
        autoGradedPoints: null,
        autoGradedMaxPoints: 0,
        autoItemCount: 0,
        pendingManualCount: 0,
        pendingManualMaxPoints: 0,
        totalMaxPoints,
        finalEarned: null,
      },
      items: [],
    };
  } else {
    // Paper / OMR submission: block unverified ambiguous/pending_teacher_review sheets unless teacher explicitly confirms verification.
    const unresolvedReview = Array.isArray(body.needsReview) && body.needsReview.length > 0;
    if ((body.status === 'pending_teacher_review' || unresolvedReview) && body.teacherVerified !== true) {
      throw new WisaaError(
        422,
        'omr_review_required',
        'الورقة تحتوي على علامات غامضة أو رقم طالب غير مقروء؛ راجع الورقة وأكّد اعتمادك (teacherVerified: true) قبل تسجيلها في كشف الاختبار.',
        { needsReview: body.needsReview || [] }
      );
    }

    const policy = safeJsonParse(row.policy_json, {}) || {};
    const formItems = Array.isArray(form?.items) ? form.items : [];
    const hasAnswers = body.answers !== undefined || body.responses !== undefined;

    if (hasAnswers && formItems.length) {
      const gradingPolicy = buildGradingPolicy(policy);
      const policyVersion = gradingPolicy.policyVersion;
      const answerMap = extractAnswersMap(body.answers ?? body.responses ?? {}, formItems);
      let autoEarned = 0, autoMaxPoints = 0, autoItemCount = 0, pendingManualMaxPoints = 0;
      totalMaxPoints = 0;
      const items = [];
      for (const item of formItems) {
        const rawResp = answerMap[String(item.questionId)];
        const graded = gradeResponse(item, normalizeMultiSelectResponse(item, rawResp), gradingPolicy);
        const pend = isPendingManualItem(graded), mp = Number(graded.maxPoints || 0);
        totalMaxPoints += mp;
        if (pend) { pendingManualCount += 1; pendingManualMaxPoints += mp; }
        else { autoItemCount += 1; autoEarned += Number(graded.earnedPoints || 0); autoMaxPoints += mp; }
        items.push({
          slot: item.slot, questionId: item.questionId, questionVersion: item.questionVersion || '1.0',
          skillId: item.skillId || null, type: item.type, gradingMode: graded.gradingMode, status: graded.status,
          earnedPoints: pend ? null : graded.earnedPoints, maxPoints: graded.maxPoints,
          isCorrect: pend ? null : graded.isCorrect, response: rawResp ?? null,
        });
      }
      autoEarned = round2(autoEarned);
      autoMaxPoints = round2(autoMaxPoints);
      totalMaxPoints = round2(totalMaxPoints);
      dbEarned = autoMaxPoints > 0 ? autoEarned : null;
      persistedPayload = {
        submissionKind: 'paper_omr',
        attendanceStatus: pendingManualCount > 0 ? 'grading' : 'graded',
        gradingPolicyVersion: policyVersion,
        formId: form?.formId || null,
        formCode,
        omrOperationId: body.omrOperationId ? clip(body.omrOperationId, 80) : null,
        sheetFingerprint: body.sheetFingerprint ? clip(body.sheetFingerprint, 120) : null,
        teacherVerified: body.teacherVerified === true,
        verifiedBy: actor.teacherId,
        verifiedAt: ts,
        note: clip(body.note, 300) || null,
        responses: answerMap,
        summary: {
          autoGradedPoints: autoEarned,
          autoGradedMaxPoints: autoMaxPoints,
          autoItemCount,
          pendingManualCount,
          pendingManualMaxPoints: round2(pendingManualMaxPoints),
          totalMaxPoints,
          finalEarned: pendingManualCount > 0 ? null : autoEarned,
        },
        items,
      };
    } else {
      const rawScore = body.earned ?? body.score;
      const numScore = (typeof rawScore === 'number' || (typeof rawScore === 'string' && rawScore.trim() !== '')) ? Number(rawScore) : NaN;
      const rawMax = body.maxPoints ?? body.maxScore ?? defaultMax;
      const numMax = Number(rawMax);
      if (!Number.isFinite(numScore) || numScore < 0 || !Number.isFinite(numMax) || numMax <= 0 || numScore > numMax) {
        throw new WisaaError(422, 'invalid_paper_score', 'درجة الورقة أو الدرجة العظمى غير صالحة (يجب أن تكون بين 0 والدرجة العظمى).');
      }
      dbEarned = round2(numScore);
      totalMaxPoints = round2(numMax);
      const weaknessSkills = Array.isArray(body.weaknessSkills)
        ? body.weaknessSkills.slice(0, 15).map(s => clip(s, 120)).filter(Boolean)
        : [];
      const syntheticMissedItems = weaknessSkills.map((sk, idx) => ({
        slot: idx + 1,
        questionId: `paper_skill_${idx + 1}`,
        skillId: sk,
        type: 'paper_omr',
        gradingMode: 'auto',
        status: 'graded_paper',
        earnedPoints: 0,
        maxPoints: 1,
        isCorrect: false,
      }));
      persistedPayload = {
        submissionKind: 'paper_omr',
        attendanceStatus: 'graded',
        formId: form?.formId || null,
        formCode,
        omrOperationId: body.omrOperationId ? clip(body.omrOperationId, 80) : null,
        sheetFingerprint: body.sheetFingerprint ? clip(body.sheetFingerprint, 120) : null,
        teacherVerified: body.teacherVerified === true,
        verifiedBy: actor.teacherId,
        verifiedAt: ts,
        note: clip(body.note, 300) || null,
        summary: {
          autoGradedPoints: dbEarned,
          autoGradedMaxPoints: totalMaxPoints,
          autoItemCount: 1,
          pendingManualCount: 0,
          pendingManualMaxPoints: 0,
          totalMaxPoints,
          finalEarned: dbEarned,
        },
        items: syntheticMissedItems,
      };
    }
  }

  const answersJson = JSON.stringify(persistedPayload);
  if (answersJson.length > 100000) {
    throw new WisaaError(413, 'submission_too_large', 'حجم سجل الورقة يتجاوز الحد المسموح (100 كيلوبايت).');
  }

  const fmtPaperSub = (subId, name, ref, fc, kind, att, st, earned, maxP, pend, subAt) => ({
    id: subId, assessmentId: row.id, studentName: name, studentRef: ref, formCode: fc,
    submissionKind: kind, attendanceStatus: att, status: st, earned, maxPoints: maxP,
    percent: (earned !== null && maxP > 0) ? round2((earned / maxP) * 100) : null,
    pendingManualCount: pend, submittedAt: subAt,
  });
  if (body.replaceExisting !== true) {
    const qSub = (cond, val) => db.prepare(`SELECT * FROM wisaa_assessment_submissions WHERE assessment_id=? AND scope_id=? AND ${cond} LIMIT 1`).bind(row.id, actor.scopeId, val).first();
    let dupRow = null;
    if (!isRosterStatus && persistedPayload.sheetFingerprint) dupRow = await qSub("json_extract(answers_json, '$.sheetFingerprint')=?", persistedPayload.sheetFingerprint);
    if (!dupRow && !isRosterStatus && persistedPayload.omrOperationId) dupRow = await qSub("json_extract(answers_json, '$.omrOperationId')=?", persistedPayload.omrOperationId);
    if (!dupRow && isRosterStatus) {
      dupRow = studentRef ? await qSub('LOWER(TRIM(COALESCE(student_ref,"")))=LOWER(TRIM(?))', studentRef) : await qSub('LOWER(TRIM(student_name))=LOWER(TRIM(?))', studentName);
      if (dupRow && (safeJsonParse(dupRow.answers_json, {}) || {}).attendanceStatus !== rawAtt) {
        throw new WisaaError(409, 'duplicate_student_record', `يوجد سجل سابق للطالب (${studentName}) بحالة مختلفة.`);
      }
    }
    if (dupRow) {
      const dp = safeJsonParse(dupRow.answers_json, {}) || {}, dAtt = ['absent', 'unrecorded', 'exempt'].includes(dp.attendanceStatus) ? dp.attendanceStatus : null;
      const dPending = Number(dupRow.pending_manual || 0), dMax = round2(Number(dupRow.max_points || totalMaxPoints));
      const dEarned = (!dAtt && dPending === 0 && dupRow.earned != null) ? round2(Number(dupRow.earned)) : null;
      return { duplicate: true, idempotentDuplicate: true, impactedReportIds: [], submission: fmtPaperSub(dupRow.id, dupRow.student_name, dupRow.student_ref, dupRow.form_code, dp.submissionKind || persistedPayload.submissionKind, dp.attendanceStatus || persistedPayload.attendanceStatus, dAtt || (dPending > 0 ? 'partially_graded_pending_manual' : 'graded'), dEarned, dMax, dPending, Number(dupRow.submitted_at)) };
    }
  }

  const insertSub = () => db.prepare('INSERT INTO wisaa_assessment_submissions (id, assessment_id, scope_id, student_name, student_ref, form_code, answers_json, earned, max_points, pending_manual, submitted_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)').bind(submissionId, row.id, actor.scopeId, studentName, studentRef, formCode, answersJson, dbEarned, totalMaxPoints, pendingManualCount, ts).run();
  if (body.replaceExisting === true) {
    const existing = studentRef
      ? await db.prepare('SELECT id FROM wisaa_assessment_submissions WHERE assessment_id=? AND scope_id=? AND LOWER(TRIM(COALESCE(student_ref,"")))=LOWER(TRIM(?)) LIMIT 1').bind(row.id, actor.scopeId, studentRef).first()
      : await db.prepare('SELECT id FROM wisaa_assessment_submissions WHERE assessment_id=? AND scope_id=? AND LOWER(TRIM(student_name))=LOWER(TRIM(?)) LIMIT 1').bind(row.id, actor.scopeId, studentName).first();
    if (existing) {
      submissionId = existing.id;
      await db.prepare('UPDATE wisaa_assessment_submissions SET student_name=?, student_ref=?, form_code=?, answers_json=?, earned=?, max_points=?, pending_manual=?, submitted_at=? WHERE id=? AND assessment_id=? AND scope_id=?').bind(studentName, studentRef, formCode, answersJson, dbEarned, totalMaxPoints, pendingManualCount, ts, submissionId, row.id, actor.scopeId).run();
    } else await insertSub();
  } else await insertSub();

  const impactedReportIds = await flagImpactedReportsForAssessment(
    db, actor, row.id, `تسجيل نتيجة ورقية/حالة حضور للطالب (${studentName})`, ts
  );

  return {
    impactedReportIds,
    submission: fmtPaperSub(submissionId, studentName, studentRef, formCode, persistedPayload.submissionKind, persistedPayload.attendanceStatus, isRosterStatus ? rawAtt : (pendingManualCount > 0 ? 'partially_graded_pending_manual' : 'graded'), (!isRosterStatus && pendingManualCount === 0) ? dbEarned : null, totalMaxPoints, pendingManualCount, ts),
  };
}

/**
 * Flags all reports in `actor.scopeId` whose computed section references `assessment:<id>`
 * WITHOUT mutating any immutable approved snapshot in `wisaa_report_versions`.
 */
async function flagImpactedReportsForAssessment(db, actor, assessmentId, reason, ts) {
  const ref = `assessment:${assessmentId}`;
  const { results } = await db.prepare(
    'SELECT id, approval_status, version, payload_json FROM wisaa_reports WHERE scope_id=? AND instr(payload_json, ?) > 0'
  ).bind(actor.scopeId, ref).all();

  const impactedIds = [];
  for (const r of (results || [])) {
    const p = safeJsonParse(r.payload_json, {}) || {};
    const matches = Array.isArray(p.sections) && p.sections.some(s => s && s.sourceRef === ref);
    if (!matches) continue;
    await db.prepare('UPDATE wisaa_reports SET impact_flagged=1, updated_at=? WHERE id=? AND scope_id=?')
      .bind(ts, r.id, actor.scopeId).run();
    await db.prepare(
      'INSERT INTO wisaa_report_events (id, report_id, scope_id, actor_id, action, from_status, to_status, version, reason, at) VALUES (?,?,?,?,?,?,?,?,?,?)'
    ).bind(newId('evt'), r.id, actor.scopeId, actor.teacherId, 'source_changed', r.approval_status, r.approval_status, r.version, clip(reason, 400), ts).run();
    impactedIds.push(r.id);
  }
  return impactedIds;
}

/**
 * Applies teacher manual rubric grading to one or more pending/manual items on a student
 * submission, records a mandatory audit trail (grader, timestamp, previous/new points, reason),
 * recalculates final totals & pending_manual count, and persists to D1.
 */
export async function gradeAssessmentSubmissionManual(db, actor, assessmentId, submissionId, body, now = Date.now()) {
  if (!isPlainObject(body)) {
    throw new WisaaError(400, 'invalid_request', 'بيانات التصحيح اليدوي غير صالحة.');
  }
  const row = await requireOwnedAssessment(db, actor, assessmentId);
  const subId = clip(submissionId, 80);
  if (!subId) throw new WisaaError(400, 'submission_id_required', 'معرّف التسليم مطلوب.');

  const subRow = await db.prepare(
    'SELECT * FROM wisaa_assessment_submissions WHERE id=? AND assessment_id=? AND scope_id=?'
  ).bind(subId, row.id, actor.scopeId).first();
  if (!subRow) {
    throw new WisaaError(404, 'submission_not_found', 'التسليم غير موجود لهذا الاختبار.');
  }

  const rawEntries = Array.isArray(body.itemScores)
    ? body.itemScores
    : (body.questionId ? [body] : []);
  if (!rawEntries.length || rawEntries.length > 50) {
    throw new WisaaError(400, 'rubric_scores_required', 'أرسل درجة بند يدوي واحد على الأقل (بحد أقصى 50 بندًا).');
  }

  const payload = safeJsonParse(subRow.answers_json, {}) || {};
  const items = Array.isArray(payload.items) ? payload.items : [];
  if (!Array.isArray(payload.auditTrail)) payload.auditTrail = [];
  const ts = safeNow(now);

  for (const entry of rawEntries) {
    if (!isPlainObject(entry)) {
      throw new WisaaError(400, 'invalid_rubric_entry', 'بند التصحيح اليدوي غير صالح.');
    }
    const qid = clip(entry.questionId, 120);
    if (!qid) throw new WisaaError(400, 'question_id_required', 'معرّف السؤال مطلوب للتصحيح اليدوي.');
    const reason = clip(entry.reason ?? body.reason, 400);
    if (reason.length < 3) {
      throw new WisaaError(400, 'rubric_reason_required', 'اكتب تعليل/سبب التقدير اليدوي (3 أحرف على الأقل) لحفظ سجل التدقيق.');
    }
    let rawPts = entry.earnedPoints ?? entry.points ?? entry.newScore;
    if (rawPts === undefined && Array.isArray(entry.rubricScores) && entry.rubricScores.length) {
      let sumR = 0;
      for (const rc of entry.rubricScores) {
        const re = Number(rc?.earned);
        const rm = Number(rc?.max);
        if (!isPlainObject(rc) || rc.earned === null || rc.earned === '' || typeof rc.earned === 'boolean' || !Number.isFinite(re) || !Number.isFinite(rm) || rm < 0 || re < 0 || re > rm) {
          throw new WisaaError(422, 'invalid_rubric_score', 'درجة أحد معايير سلم التقدير خارج النطاق الصالح.');
        }
        sumR += re;
      }
      rawPts = round2(sumR);
    }
    const validRawPts = (typeof rawPts === 'number' && Number.isFinite(rawPts))
      || (typeof rawPts === 'string' && rawPts.trim() !== '' && Number.isFinite(Number(rawPts.trim())));
    if (!validRawPts) {
      throw new WisaaError(422, 'invalid_rubric_score', 'أدخل درجة رقمية صالحة.');
    }
    const pts = typeof rawPts === 'number' ? rawPts : Number(rawPts.trim());
    if (pts < 0) {
      throw new WisaaError(422, 'invalid_rubric_score', 'الدرجة اليدوية يجب أن تكون رقمًا غير سالب.');
    }

    const item = items.find(it => String(it.questionId) === qid);
    if (!item) {
      throw new WisaaError(404, 'item_not_found', `السؤال (${qid}) غير موجود في هذا التسليم.`);
    }

    const subQid = entry.subQuestionId ? clip(entry.subQuestionId, 120) : '';
    let target = item;
    if (subQid) {
      if (!Array.isArray(item.subResults)) throw new WisaaError(404, 'sub_question_not_found', `السؤال (${qid}) لا يحتوي على بنود فرعية.`);
      target = item.subResults.find(s => String(s.subQuestionId) === subQid);
      if (!target) throw new WisaaError(404, 'sub_question_not_found', `البند الفرعي (${subQid}) غير موجود.`);
    } else if (Array.isArray(item.subResults) && item.subResults.length) {
      throw new WisaaError(400, 'sub_question_id_required', 'حدّد معرّف البند الفرعي (subQuestionId) للسؤال المركّب.');
    }
    if (!isManuallyGradableItem(target)) throw new WisaaError(422, 'item_is_auto_graded', 'هذا البند مصحح آليًا ولا يقبل التصحيح اليدوي.');
    const maxPts = Number(target.maxPoints || 0);
    if (pts > maxPts) throw new WisaaError(422, 'invalid_rubric_score', `الدرجة (${pts}) تتجاوز الدرجة العظمى (${maxPts}).`);
    const prev = target.earnedPoints ?? null;
    target.earnedPoints = round2(pts);
    target.status = 'graded_manual';
    target.isCorrect = maxPts > 0 ? target.earnedPoints >= maxPts : true;
    target.gradedBy = actor.teacherId;
    target.gradedAt = ts;
    target.gradingReason = reason;
    const auditEntry = {
      by: actor.teacherId, actorId: actor.teacherId, byName: actor.name || '',
      at: ts, timestamp: ts, questionId: qid, ...(subQid ? { subQuestionId: subQid } : {}),
      previousPoints: prev, oldScore: prev, earnedPoints: target.earnedPoints, newScore: target.earnedPoints, maxPoints: maxPts, reason,
    };
    (target.auditTrail ||= []).push(auditEntry);
    payload.auditTrail.push(auditEntry);
  }

  const recalc = recalculateSubmissionSummary(items);
  payload.items = items;
  payload.summary = recalc.summary;
  payload.attendanceStatus = recalc.pendingManualCount > 0 ? 'grading' : 'graded';

  const answersJson = JSON.stringify(payload);
  if (answersJson.length > 100000) {
    throw new WisaaError(413, 'submission_too_large', 'حجم سجل التسليم يتجاوز الحد المسموح (100 كيلوبايت).');
  }

  // Concurrent graders can both start from the same snapshot. Never replace
  // another committed score or audit entry with a copy based on that snapshot.
  const saved = await db.prepare(
    `UPDATE wisaa_assessment_submissions
     SET answers_json=?, earned=?, pending_manual=?
     WHERE id=? AND assessment_id=? AND scope_id=?
       AND answers_json IS ? AND earned IS ? AND pending_manual IS ? AND max_points IS ?`
  ).bind(answersJson, recalc.dbEarned, recalc.pendingManualCount, subRow.id, row.id, actor.scopeId,
    subRow.answers_json, subRow.earned, subRow.pending_manual, subRow.max_points).run();
  if (!saved.meta?.changes) {
    throw new WisaaError(409, 'grading_conflict', 'تغيّر تصحيح هذا التسليم أثناء الحفظ. حدّث الصفحة وراجع الدرجة الأخيرة ثم أعد حفظ تقديرك.');
  }

  const impactedReportIds = await flagImpactedReportsForAssessment(
    db, actor, row.id, `تحديث تصحيح يدوي للتسليم (${subRow.id})`, ts
  );

  const percent = (recalc.finalEarned !== null && recalc.totalMax > 0)
    ? round2((recalc.finalEarned / recalc.totalMax) * 100)
    : null;

  return {
    impactedReportIds,
    submission: {
      id: subRow.id,
      assessmentId: row.id,
      studentName: subRow.student_name,
      studentRef: subRow.student_ref,
      formCode: subRow.form_code,
      status: recalc.pendingManualCount > 0 ? 'partially_graded_pending_manual' : 'graded',
      scoreStatus: recalc.pendingManualCount > 0 ? 'pending_manual' : 'final',
      certificateEligible: recalc.pendingManualCount === 0,
      earned: recalc.finalEarned,
      finalEarned: recalc.finalEarned,
      provisionalEarned: recalc.totalEarned,
      maxPoints: recalc.totalMax,
      percent,
      pendingManualCount: recalc.pendingManualCount,
      summary: recalc.summary,
      items,
      auditTrail: payload.auditTrail,
    },
  };
}

function finiteOrNull(v) {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isFinite(n) ? round2(n) : null;
}

function extractDeterministicMetrics(cohortSummary, supportCount, excellenceCount, { averageCount = 0, allGraded = [] } = {}) {
  const cs = isPlainObject(cohortSummary) ? cohortSummary : {};
  const counts = isPlainObject(cs.counts) ? cs.counts : {};
  const stats = isPlainObject(cs.stats) ? cs.stats : {};

  const enrolled = finiteOrNull(cs.enrolled ?? counts.enrolled);
  const graded = finiteOrNull(cs.graded ?? counts.graded);
  const absent = finiteOrNull(cs.absent ?? counts.absent) ?? 0;
  const exempt = finiteOrNull(cs.exempt ?? counts.exempt) ?? 0;
  const unrecorded = finiteOrNull(cs.unrecorded ?? counts.unrecorded) ?? 0;
  const grading = finiteOrNull(cs.grading ?? counts.grading) ?? 0;
  const needsReview = finiteOrNull(cs.needsReview ?? counts.needsReview) ?? 0;
  const maxScore = finiteOrNull(cs.maxScore ?? cs.confirmedMaxScore ?? stats.maxScore);
  const mean = finiteOrNull(cs.mean ?? stats.mean);
  const median = finiteOrNull(cs.median ?? stats.median);
  const min = finiteOrNull(cs.min ?? stats.min);
  const max = finiteOrNull(cs.max ?? stats.max);

  // Derive dual-metric fallbacks from per-student score/maxScore snapshots when cohortSummary omitted them.
  const validWithMax = (Array.isArray(allGraded) ? allGraded : []).filter(
    s => s && s.score !== null && s.score !== undefined && s.maxScore !== null && s.maxScore !== undefined && Number(s.maxScore) > 0
  );
  const derivedEarned = validWithMax.length ? round2(validWithMax.reduce((a, s) => a + Number(s.score), 0)) : null;
  const derivedPossible = validWithMax.length ? round2(validWithMax.reduce((a, s) => a + Number(s.maxScore), 0)) : null;
  const derivedEqualWeight = validWithMax.length
    ? round2(validWithMax.reduce((a, s) => a + (Number(s.score) / Number(s.maxScore)) * 100, 0) / validWithMax.length)
    : null;
  const derivedPooled = derivedPossible && derivedPossible > 0
    ? round2((derivedEarned / derivedPossible) * 100)
    : null;

  const equalWeightPercentMean = finiteOrNull(
    cs.equalWeightPercentMean
    ?? stats.equalWeightPercentMean
    ?? derivedEqualWeight
  );
  const totalEarned = finiteOrNull(cs.totalEarned ?? stats.totalEarned ?? derivedEarned);
  const totalPossible = finiteOrNull(cs.totalPossible ?? stats.totalPossible ?? derivedPossible);
  const totalPointsRatioPercent = finiteOrNull(
    cs.totalPointsRatioPercent
    ?? stats.totalPointsRatioPercent
    ?? (totalEarned !== null && totalPossible !== null && totalPossible > 0 ? (totalEarned / totalPossible) * 100 : derivedPooled)
  );
  const meanPercent = finiteOrNull(
    cs.meanPercent
    ?? equalWeightPercentMean
    ?? stats.selectedAggregatePercent
    ?? (mean !== null && maxScore !== null && maxScore > 0 ? (mean / maxScore) * 100 : null)
  );
  const passRatePercent = finiteOrNull(cs.passRatePercent ?? stats.passRatePercent);
  const masteryRatePercent = finiteOrNull(cs.masteryRatePercent ?? stats.masteryRatePercent);

  return {
    enrolled,
    graded,
    absent,
    exempt,
    unrecorded,
    grading,
    needsReview,
    maxScore,
    mean,
    median,
    min,
    max,
    meanPercent,
    equalWeightPercentMean: equalWeightPercentMean ?? meanPercent,
    totalPointsRatioPercent,
    totalEarned,
    totalPossible,
    passRatePercent,
    masteryRatePercent,
    supportCount,
    averageCount,
    excellenceCount,
  };
}

function sanitizeStudentSnapshotList(list, { defaultGroup = null, includeSkills = false } = {}) {
  if (!Array.isArray(list)) return [];
  if (list.length > 5000) throw new WisaaError(413, 'student_snapshot_limit', 'يتجاوز الفوج 5000 سجل؛ قسّمه قبل الحفظ. لم تُحذف سجلات.');
  return list.map(s => {
    const name = clip(s?.name, 120);
    if (!name) return null;
    const score = finiteOrNull(s?.score);
    const maxScore = finiteOrNull(s?.maxScore ?? s?.maxPoints);
    const percent = finiteOrNull(
      s?.percent ?? (score !== null && maxScore !== null && maxScore > 0 ? (score / maxScore) * 100 : null)
    );
    const studentRef = s?.studentRef ? clip(s.studentRef, 120) : null;
    const weaknessSkills = includeSkills && Array.isArray(s?.weaknessSkills)
      ? [...new Set(s.weaknessSkills.map(sk => clip(sk, 120)).filter(Boolean))].slice(0, 20)
      : [];
    return {
      name,
      ...(studentRef ? { studentRef } : {}),
      ...(s?.identitySource ? {identitySource: s.identitySource} : {}),
      score,
      ...(maxScore !== null ? { maxScore } : {}),
      ...(percent !== null ? { percent } : {}),
      ...(defaultGroup ? { group: defaultGroup } : {}),
      ...(includeSkills ? { weaknessSkills } : {}),
    };
  }).filter(Boolean);
}

function sanitizeSupportStudents(list) {
  return sanitizeStudentSnapshotList(list, { includeSkills: true });
}

function sanitizeAverageStudents(list) {
  return sanitizeStudentSnapshotList(list, { includeSkills: true });
}

function sanitizeExcellenceStudents(list) {
  return sanitizeStudentSnapshotList(list, { includeSkills: false });
}

function sanitizeNonGradedStudents(list) {
  if (!Array.isArray(list)) return [];
  if (list.length > 5000) throw new WisaaError(413, 'student_snapshot_limit', 'يتجاوز الفوج 5000 سجل؛ قسّمه قبل الحفظ. لم تُحذف سجلات.');
  const validStatuses = new Set(['absent', 'unrecorded', 'exempt', 'grading', 'incomplete', 'needsReview']);
  return list.map(s => {
    const name = clip(s?.name, 120);
    if (!name) return null;
    const status = validStatuses.has(String(s?.status || '')) ? String(s.status) : 'unrecorded';
    const studentRef = s?.studentRef ? clip(s.studentRef, 120) : null;
    const maxScore = finiteOrNull(s?.maxScore ?? s?.maxPoints);
    return {
      name,
      ...(studentRef ? { studentRef } : {}),
      status,
      ...(maxScore !== null ? { maxScore } : {}),
      ...(s?.note ? { note: clip(s.note, 200) } : {}),
    };
  }).filter(Boolean);
}

function formatStudentScoreLabel(st) {
  if (!st) return '';
  if (st.score !== null && st.score !== undefined) {
    const scorePart = st.maxScore ? `${st.score} من ${st.maxScore}` : String(st.score);
    const pctPart = st.percent !== null && st.percent !== undefined ? ` — ${st.percent}%` : '';
    return `${st.name} (${scorePart}${pctPart})`;
  }
  return st.name;
}

function buildStudentTraceTable(studentSnapshots) {
  const list = Array.isArray(studentSnapshots) ? studentSnapshots : [];
  if (!list.length) return null;
  const statusArMap = {
    support: 'دعم علاجي',
    average: 'متوسط (متابعة)',
    excellence: 'تميز وإثراء',
    absent: 'غائب (دون احتساب صفر)',
    unrecorded: 'لم يُرصد بعد',
    exempt: 'معفى',
    grading: 'قيد التصحيح اليدوي',
    incomplete: 'غير مكتمل',
    needsReview: 'بانتظار المراجعة',
  };
  return {
    caption: 'سجل نتائج الطلاب المفصل (مقفل من مصدر البيانات)',
    headers: ['الطالب', 'المعرّف', 'الدرجة', 'النسبة المئوية', 'الحالة / التصنيف', 'المهارات المستهدفة'],
    rows: list.map(st => {
      const isGraded = st.status === 'graded' || (!st.status && st.score !== null && st.score !== undefined);
      const scoreText = isGraded && st.score !== null && st.score !== undefined
        ? (st.maxScore ? `${st.score} من ${st.maxScore}` : String(st.score))
        : '—';
      const pctText = isGraded && st.percent !== null && st.percent !== undefined ? `${st.percent}%` : '—';
      const groupOrStatus = isGraded ? (statusArMap[st.group] || 'مصحح') : (statusArMap[st.status] || st.status || '—');
      const skillsText = Array.isArray(st.weaknessSkills) && st.weaknessSkills.length ? st.weaknessSkills.slice(0, 4).join('، ') : '—';
      return [st.name, st.studentRef || '—', scoreText, pctText, groupOrStatus, skillsText];
    }),
  };
}

function buildInterventionMatrixTable(remedialActivities, { assignedTo, dueDate, horizonWeeks }) {
  const list = Array.isArray(remedialActivities) ? remedialActivities : [];
  if (!list.length) return null;
  const ownerLabel = clip(assignedTo, 120) || 'المعلم المسؤول';
  const dateLabel = dueDate || `بعد ${horizonWeeks || 2} أسبوع`;
  return {
    caption: 'مصفوفة التدخل العلاجي والمتابعة (الشاهد ← الإجراء ← المسؤول ← موعد إعادة القياس)',
    headers: ['الشاهد / المهارة المستهدفة', 'الإجراء العلاجي', 'المسؤول', 'موعد إعادة القياس'],
    rows: list.slice(0, 20).map(act => [
      clip(act?.skill, 120) || 'مهارة مستهدفة',
      clip(act?.title, 160) || 'نشاط دعم علاجي',
      ownerLabel,
      dateLabel,
    ]),
  };
}

function buildRemedialActivities(skills, { subject, grade }) {
  const ctxLabel = [subject, grade].filter(Boolean).join(' — ');
  if (skills.length) {
    return skills.slice(0, 12).map((skill, idx) => ({
      id: `act_rem_${idx + 1}`,
      skill,
      title: `نشاط علاجي موجّه: ${skill}`,
      objective: `تمكين الطالب من إتقان مهارة «${skill}» عبر مثال محلول ثم تطبيق موجه ثم مسألة مستقلة.`,
      estimatedMinutes: 15,
      steps: [
        `مراجعة المفهوم الأساسي في مهارة «${skill}» بمثال مبسّط خطوة بخطوة.`,
        `حل تدريب موجّه مع تلميح واحد لتصحيح الخطأ الشائع.`,
        `إنجاز تدريب مستقل بلا مساعدة لقياس التمكن الفعلي.`,
      ],
      practicePrompts: [
        `تدريب (1 — موجّه): طبّق خطوات مهارة «${skill}» على مثال تأسيسي موضحًا خطوات الحل.`,
        `تدريب (2 — مستقل): حل مسألة جديدة على مهارة «${skill}» دون الرجوع إلى المثال، ثم تحقّق من معقولية إجابتك.`,
      ],
      teacherNote: ctxLabel ? `مخصص لنطاق (${ctxLabel}) — قابل للتعديل قبل الطباعة.` : 'قابل للتعديل قبل الطباعة.',
    }));
  }
  return [
    {
      id: 'act_rem_1',
      skill: 'مراجعة أساسية حسب تشخيص المعلم',
      title: 'نشاط دعم علاجي متدرج (بانتظار تحديد المهارات التفصيلية)',
      objective: 'مراجعة المفاهيم الأساسية التي ظهرت فيها فجوات أداء وفق رصد المعلم.',
      estimatedMinutes: 20,
      steps: [
        'تحديد أكثر خطأين شائعين لاحظهما المعلم في أوراق الطلاب.',
        'تقديم مثال محلول وتفكيك خطوات الحل أمام مجموعة الدعم.',
        'تطبيق تمرينين متدرجين (موجّه ثم مستقل) مع متابعة فردية.',
      ],
      practicePrompts: [
        'تدريب (1 — موجّه): اكتب الخطوة الأولى للحل وناقشها مع المعلم قبل الإكمال.',
        'تدريب (2 — مستقل): أعد الحل على موقف مشابه بمفردك مع توضيح خطواتك.',
      ],
      teacherNote: 'المصدر لم يتضمن تفصيل مهارات لكل بند؛ حدّد المهارة الدقيقة قبل التوزيع على الطلاب.',
    },
  ];
}

function buildEnrichmentActivities(skills, { subject, grade }) {
  const focus = skills.length ? `توظيف مهارات (${skills.slice(0, 3).join('، ')})` : 'تعميق الفهم ونقل الأثر';
  const ctxLabel = [subject, grade].filter(Boolean).join(' — ');
  return [
    {
      id: 'act_enr_1',
      title: 'نشاط إثرائي: تطبيق في موقف غير مألوف',
      objective: `${focus} في مسألة مفتوحة تتطلب تبرير الطريقة ومقارنة أكثر من حل.`,
      estimatedMinutes: 20,
      steps: [
        'قراءة الموقف التطبيقي وتحديد المعطيات والمطلوب بدقة.',
        'ابتكار طريقتين للحل والمقارنة بينهما من حيث الكفاءة والدقة.',
        'صياغة سؤال تحدٍ قصير يختبر فهم الزملاء مع تبرير خطوات الحل.',
      ],
      challengePrompts: [
        'تحدٍ (1): اقترح موقفًا حياتيًا يتطلب توظيف المهارة وحلّه بطريقتين مختلفتين.',
        'تحدٍ (2): اكتشف خطأً مقصودًا في حل زميل افتراضي واشرح لماذا وقع الخطأ وكيف يُصحّح.',
      ],
      teacherNote: ctxLabel ? `نشاط إثرائي لمجموعة التميز (${ctxLabel}).` : 'نشاط إثرائي لمجموعة التميز.',
    },
  ];
}

function interventionSettings(body) {
  const keys = ['title', 'planTitle', 'reportTitle', 'subject', 'grade', 'className', 'assignedTo', 'dueDate', 'horizonWeeks', 'supportCutoffPct', 'excellenceCutoffPct', 'focusSkill', 'focusSkills', 'remedialActivities', 'templateOrigin', 'documentIdentity'];
  return Object.fromEntries(keys.filter(key => body[key] !== undefined).map(key => [key, body[key]]));
}

async function loadInterventionSource(db, actor, {sourceType, sourceRef}, now) {
  requireScopedActor(actor);
  if (sourceType === 'assessment' || sourceType === 'nafes_card') {
    const match = /^assessment:([A-Za-z0-9_-]{1,80})$/.exec(String(sourceRef || ''));
    if (!match) throw new WisaaError(422, 'assessment_source_required', 'اختر اختبارًا محفوظًا من مساحتك لربط الخطة بنتائجه.');
    const id = match[1];
    const data = await listAssessmentSubmissions(db, actor, id, {now});
    if (data.aggregateOnly) throw new WisaaError(404,'assessment_not_found','لا يمكن ربط خطة إلا بنتائج اختبار تملكه.');
    if (!data.gradedSubmissionsCount) throw new WisaaError(422, 'graded_source_required', 'لا توجد درجات نهائية في المصدر؛ أكمل التصحيح وحدّث النتائج قبل إنشاء الحزمة.');
    const rev = Number(data.interventionPayload.sourceVersion.split(':').at(-1));
    const assignment = await db.prepare(`SELECT a.term_id,t.year_id,t.term_label,t.status FROM wisaa_term_assignments a
      JOIN wisaa_academic_terms t ON t.scope_id=a.scope_id AND t.term_id=a.term_id
      WHERE a.scope_id=? AND a.entity_type='assessment' AND a.entity_id=?`).bind(actor.scopeId, id).first();
    return {
      payload: {...data.interventionPayload, sourceType, verifiedSource: {kind: 'assessment', id, version: data.interventionPayload.sourceVersion}, ...(assignment ? {academicTerm: {termId: assignment.term_id, yearId: assignment.year_id, label: assignment.term_label, status: assignment.status}} : {})},
      guard: {
        sql: `EXISTS (SELECT 1 FROM wisaa_saved_assessments WHERE id=? AND scope_id=? AND owner_id=? AND version=?) AND ${revisionSql}`,
        bindings: [id, actor.scopeId, actor.teacherId, data.assessment.version, actor.scopeId, 'assessment', id, rev],
      },
    };
  }
  if (!['noor_import', 'forms_import'].includes(sourceType)) throw new WisaaError(422, 'persisted_source_required', 'احفظ المصدر في مساحتك أولًا ثم حدّث التحليل قبل إنشاء حزمة مرتبطة.');
  const id = String(sourceRef || '').replace(/^import:/, '');
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) throw new WisaaError(422, 'persisted_source_required', 'مرجع الاستيراد المحفوظ مطلوب؛ أعد حفظ الملف وحدّث التحليل.');
  const revision = await entityRevision(db, actor.scopeId, 'import', id);
  const row = await db.prepare('SELECT * FROM wisaa_imports WHERE id=? AND scope_id=?').bind(id, actor.scopeId).first();
  if (!row || row.owner_id !== actor.teacherId) throw new WisaaError(404, 'import_source_not_found', 'الاستيراد غير موجود أو غير مملوك لك في هذه المساحة.');
  const expectedKind = sourceType === 'noor_import' ? 'noor' : 'forms_results';
  if (row.kind !== expectedKind) throw new WisaaError(422, 'source_kind_mismatch', 'نوع المرجع المحفوظ لا يطابق نوع التحليل.');
  const stored = safeJsonParse(row.summary_json,null);
  const summary = sourceType==='noor_import' ? readNoorSnapshot(stored) : stored, mapping = safeJsonParse(row.mapping_json, {}) || {};
  if (!summary) throw new WisaaError(422, 'source_snapshot_incomplete', 'لقطة الاستيراد ناقصة؛ أعد استيراد الملف وحفظه قبل إنشاء الحزمة.');
  const maxScore = Number(mapping.maxScore || summary.maxScore || 0);
  if (!Number.isFinite(maxScore) || maxScore <= 0) throw new WisaaError(422, 'source_max_score_required', 'أكّد الدرجة العظمى ثم احفظ الاستيراد من جديد قبل إنشاء الحزمة.');
  let raw = [];
  if (sourceType === 'noor_import') raw = Array.isArray(summary.students) ? summary.students : [];
  else {
    raw = Array.isArray(summary.matched) ? summary.matched : (summary.analysis?.gradedItems || []);
    raw = raw.concat((summary.notSubmitted || []).map(s => ({...s, score: 'unrecorded'})));
    const expectedCount = Number(summary.analysis?.counts?.enrolled ?? (Number(summary.matchedCount || 0) + Number(summary.notSubmittedCount || 0)));
    if (expectedCount > raw.length) throw new WisaaError(422, 'source_snapshot_incomplete', 'الاستيراد القديم لا يحفظ أسماء جميع حالات الغياب والمراجعة؛ أعد استيراد الملف لحفظ سجل كامل قبل إنشاء التقرير.');
  }
  if (!raw.length) throw new WisaaError(422, 'source_snapshot_incomplete', 'لا توجد سجلات طلاب محفوظة في هذا الاستيراد.');
  if (raw.length > 5000) throw new WisaaError(413, 'student_snapshot_limit', 'يتجاوز الفوج 5000 سجل؛ قسّمه قبل الحفظ. لم تُحذف سجلات.');
  const records = raw.map((s, index) => ({studentId: String(s.studentId || s.studentRef || s.externalId || s.id || `import-row-${index + 1}`), identitySource: s.identitySource || (s.studentId || s.studentRef || s.externalId || s.id ? 'explicit' : 'row'), name: clip(s.name, 120) || `سجل ${index + 1}`, score: s.score, maxScore: Number(s.maxScore) > 0 ? Number(s.maxScore) : maxScore}));
  const thr = resolveNoorThresholds(maxScore, mapping);
  const cohortSummary = analyzeCohortScores(records, {maxScore, passThreshold: thr.passThreshold, masteryThreshold: maxScore * (thr.excellenceCutoffPct / 100)});
  if (cohortSummary.duplicateStudents.length) throw new WisaaError(422, 'source_duplicates_unresolved', 'توجد معرفات طلاب مكررة في المصدر؛ راجع المطابقة قبل إنشاء التقرير.');
  if (sourceType==='noor_import' && noorReviewIssues(cohortSummary).length) throw new WisaaError(422,'noor_review_required','راجع الصفوف غير الصالحة في الكشف وأعد حفظه.');
  const graded = cohortSummary.gradedItems.map(s => ({name: s.name, studentRef: s.studentId, identitySource: s.identitySource, score: s.score, maxScore: s.maxScore, percent: s.percent}));
  if (!graded.length) throw new WisaaError(422, 'graded_source_required', 'لا توجد درجات صالحة ونهائية في الاستيراد المحفوظ.');
  const nonGradedStudents = records.flatMap(s => {
    const parsed = parseRawScoreValue(s.score, s.maxScore);
    return parsed.kind === 'score' && !parsed.needsReview ? [] : [{name: s.name, studentRef: s.studentId, maxScore: s.maxScore, status: parsed.needsReview ? 'needsReview' : parsed.status}];
  });
  if (revision !== await entityRevision(db, actor.scopeId, 'import', id)) throw new WisaaError(409, 'source_changed', 'تغيّر الاستيراد أثناء القراءة؛ حدّث التحليل قبل إنشاء الحزمة.');
  const sourceVersion = `import:${id}:${revision}`;
  return {
    payload: {sourceType, sourceRef: id, sourceVersion, expectedSourceVersion: sourceVersion, title: INTERVENTION_SOURCE_TYPES[sourceType], cohortSummary,
      supportCutoffPct: thr.supportCutoffPct, excellenceCutoffPct: thr.excellenceCutoffPct,
      supportStudents: graded.filter(s => s.percent < thr.supportCutoffPct), averageStudents: graded.filter(s => s.percent >= thr.supportCutoffPct && s.percent < thr.excellenceCutoffPct), excellenceStudents: graded.filter(s => s.percent >= thr.excellenceCutoffPct), nonGradedStudents,
      verifiedSource: {kind: expectedKind, id, version: sourceVersion, fileSha256: row.file_sha256}},
    guard: {sql: `EXISTS (SELECT 1 FROM wisaa_imports WHERE id=? AND scope_id=? AND owner_id=? AND kind=?) AND ${revisionSql}`,
      bindings: [id, actor.scopeId, actor.teacherId, expectedKind, actor.scopeId, 'import', id, revision]},
  };
}

/** Public, owned source preview. Include this as interventionPayload after a saved import. */
export async function getInterventionSourceSnapshot(db, actor, body, now = Date.now()) {
  return (await loadInterventionSource(db, actor, body || {}, safeNow(now))).payload;
}

async function readConnectedBundle(db, actor, saved, operationId, replayed = false) {
  const row = await requireOwnedPlan(db, actor, saved.planId);
  const report = await getReport(db, actor, saved.reportId);
  return {plan: {id: row.id, version: Number(row.revision), scopeId: row.scope_id, ownerId: row.owner_id, entityType: 'plan', title: row.title, status: row.status, generation: row.generation,
    payload: safeJsonParse(row.payload_json, {}), source: safeJsonParse(row.source_json, {}), createdAt: row.created_at, updatedAt: row.updated_at},
    report, linkedIds: {planId: row.id, reportId: report.id}, operation: {operationId, state: 'completed', replayed}, sourceVersion: saved.sourceVersion};
}

/**
 * Connected Analytics -> Action Engine:
 * Consumes a real source snapshot (`noor_import | forms_import | assessment | nafes_card`)
 * and persists TWO linked D1 entities:
 *  (a) Remedial/Enrichment Plan entity in `wisaa_entities` (`entity_type: 'plan'`), AND
 *  (b) Saved Report in `wisaa_reports` via `createReport()` whose FIRST section is
 *      `computed: true` (locked against manual number tampering) with exact deterministic metrics.
 */
export async function generateConnectedInterventionBundle(db, actor, body, now = Date.now()) {
  if (!isPlainObject(body)) {
    throw new WisaaError(400, 'invalid_request', 'بيانات لقطة التحليل غير صالحة.');
  }
  requireScopedActor(actor);
  const ts = safeNow(now);
  const sourceType = clip(body.sourceType, 40);
  if (!Object.hasOwn(INTERVENTION_SOURCE_TYPES, sourceType)) {
    throw new WisaaError(
      400,
      'invalid_source_type',
      `نوع مصدر البيانات غير مدعوم؛ الأنواع المعتمدة: ${Object.keys(INTERVENTION_SOURCE_TYPES).join('، ')}.`
    );
  }
  const sourceRef = clip(body.sourceRef, 200);
  if (!sourceRef) {
    throw new WisaaError(400, 'source_ref_required', 'مرجع لقطة مصدر البيانات (sourceRef) مطلوب لربط الخطة والتقرير ببيانات حقيقية.');
  }

  const clientOperationId = body.operationId;
  const operationId = operationIdentity(actor, 'connected_intervention', clientOperationId);
  const expectedSourceVersion = clip(body.expectedSourceVersion, 240);
  if (!expectedSourceVersion) throw new WisaaError(422, 'source_version_required', 'حدّث نتائج المصدر أولًا لتثبيت إصدارها قبل إنشاء الحزمة.');
  const settings = interventionSettings(body);
  const inputHash = await inputFingerprint({sourceType, sourceRef, expectedSourceVersion, settings});
  const existing = await readCompletedOperation(db, actor, operationId, 'connected_intervention', inputHash);
  if (existing) return readConnectedBundle(db, actor, existing, clientOperationId, true);
  const source = await loadInterventionSource(db, actor, {sourceType, sourceRef}, ts);
  if (source.payload.sourceVersion !== expectedSourceVersion) throw new WisaaError(409, 'source_changed', 'تغيّرت درجات المصدر أو نسخته؛ حدّث النتائج وراجعها قبل إنشاء الخطة والتقرير.', {currentSourceVersion: source.payload.sourceVersion});
  // Grades, membership, absences and computed totals come only from the owned
  // saved source. A client snapshot is never a source of locked report numbers.
  body = {...source.payload, ...settings};
  const supportLimit = Math.max(1, Math.min(99, Number(body.supportCutoffPct || 60) || 60));
  const excellenceLimit = Math.max(supportLimit, Math.min(100, Number(body.excellenceCutoffPct || 85) || 85));
  const sourceGraded = [...source.payload.supportStudents, ...source.payload.averageStudents, ...source.payload.excellenceStudents];
  body.supportStudents = sourceGraded.filter(s => s.percent !== null && s.percent < supportLimit);
  body.excellenceStudents = sourceGraded.filter(s => s.percent !== null && s.percent >= excellenceLimit);
  body.averageStudents = sourceGraded.filter(s => s.percent === null || (s.percent >= supportLimit && s.percent < excellenceLimit));

  const cohortSummary = isPlainObject(body.cohortSummary) ? body.cohortSummary : null;
  const supportStudents = sanitizeSupportStudents(body.supportStudents);
  const averageStudents = sanitizeAverageStudents(body.averageStudents);
  const excellenceStudents = sanitizeExcellenceStudents(body.excellenceStudents);
  const nonGradedStudents = sanitizeNonGradedStudents(body.nonGradedStudents);

  if (!cohortSummary && !supportStudents.length && !averageStudents.length && !excellenceStudents.length) {
    throw new WisaaError(
      422,
      'source_snapshot_required',
      'يلزم تمرير لقطة بيانات حقيقية (cohortSummary أو مجموعات طلاب) قبل إنشاء الخطة والتقرير.'
    );
  }

  const baseTitle = clip(body.title, 150) || INTERVENTION_SOURCE_TYPES[sourceType];
  const subject = clip(body.subject, 80) || null;
  const grade = clip(body.grade, 80) || null;
  const className = clip(body.className, 80) || null;
  const assignedTo = clip(body.assignedTo, 120) || clip(actor?.name, 120) || 'المعلم المسؤول';
  const dueDate = typeof body.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dueDate.trim())
    ? body.dueDate.trim()
    : null;
  const horizonWeeks = Math.max(1, Math.min(16, Number(body.horizonWeeks || 2) || 2));
  const supportCutoffPct = Math.max(1, Math.min(99, Number(body.supportCutoffPct || 60) || 60));
  const excellenceCutoffPct = Math.max(supportCutoffPct, Math.min(100, Number(body.excellenceCutoffPct || 85) || 85));

  const allGraded = [
    ...supportStudents.map(s => ({ ...s, group: 'support', status: 'graded' })),
    ...averageStudents.map(s => ({ ...s, group: 'average', status: 'graded' })),
    ...excellenceStudents.map(s => ({ ...s, group: 'excellence', status: 'graded' })),
  ];
  const studentSnapshots = [
    ...allGraded,
    ...nonGradedStudents.map(s => ({ ...s, score: null, percent: null, group: null })),
  ];

  const metrics = extractDeterministicMetrics(cohortSummary, supportStudents.length, excellenceStudents.length, {
    averageCount: averageStudents.length,
    allGraded,
  });
  const skillFrequency = new Map();
  const explicitFocusSkills = [
    ...(typeof body.focusSkill === 'string' && body.focusSkill.trim() ? [clip(body.focusSkill, 120)] : []),
    ...(Array.isArray(body.focusSkills) ? body.focusSkills.slice(0, 12).map(sk => clip(sk, 120)).filter(Boolean) : []),
  ];
  for (const sk of explicitFocusSkills) {
    skillFrequency.set(sk, 0);
  }
  for (const st of [...supportStudents, ...averageStudents]) {
    for (const sk of (st.weaknessSkills || [])) {
      skillFrequency.set(sk, (skillFrequency.get(sk) || 0) + 1);
    }
  }
  const prioritizedSkills = [...skillFrequency.entries()]
    .sort((a, b) => {
      const aFocus = explicitFocusSkills.includes(a[0]) ? 1 : 0;
      const bFocus = explicitFocusSkills.includes(b[0]) ? 1 : 0;
      return (bFocus - aFocus) || (b[1] - a[1]);
    })
    .map(([skill, count]) => ({ skill, studentCount: count }));
  const skillNames = prioritizedSkills.map(s => s.skill);

  const dataBoundaryNoteAr = explicitFocusSkills.length
    ? 'تضم الأولويات مهارات اختارها المعلم؛ عدد الطلاب لكل مهارة يعكس شواهد أخطائها في المصدر فقط، ولا تُستنتج مهارة ضعف من الدرجة الكلية وحدها.'
    : skillNames.length
    ? `استُخرجت ${skillNames.length} مهارة ضعف من بيانات المصدر المرفقة؛ لا تُعمم النتائج خارج هذا الفوج.`
    : 'تقتصر هذه اللقطة على المجاميع المتاحة دون تفصيل مهارات؛ لا يجوز استنتاج ضعف مهارة محددة من المجموع الكلي وحده.';

  const planId = newId('ent');
  const planTitle = clip(body.planTitle || `خطة علاجية وإثرائية — ${baseTitle}`, 200);
  const reportTitle = clip(body.reportTitle || `تقرير التحليل والتدخل — ${baseTitle}`, 200);

  const remedialActivities = Array.isArray(body.remedialActivities) && body.remedialActivities.length
    ? body.remedialActivities.slice(0, 15).map((a, i) => ({
        id: clip(a?.id, 40) || `act_rem_${i + 1}`,
        skill: clip(a?.skill, 120) || skillNames[i] || 'مهارة مستهدفة',
        title: clip(a?.title, 160) || `نشاط علاجي موجّه ${i + 1}`,
        objective: clip(a?.objective, 300) || `تمكين الطالب من إتقان المهارة المستهدفة بخطوات عملية متدرجة.`,
        estimatedMinutes: Math.max(5, Math.min(120, Number(a?.estimatedMinutes) || 15)),
        steps: Array.isArray(a?.steps) && a.steps.length ? a.steps.slice(0, 8).map(s => clip(s, 300)).filter(Boolean) : ['مثال محلول', 'تدريب موجّه', 'تدريب مستقل'],
        practicePrompts: Array.isArray(a?.practicePrompts) ? a.practicePrompts.slice(0, 8).map(s => clip(s, 400)).filter(Boolean) : [],
        teacherNote: clip(a?.teacherNote, 240) || 'نشاط معدّل من المعلم.',
      }))
    : buildRemedialActivities(skillNames, { subject, grade });
  const enrichmentActivities = buildEnrichmentActivities(skillNames, { subject, grade });

  const planPayload = {
    planId,
    title: planTitle,
    sourceType,
    sourceTypeAr: INTERVENTION_SOURCE_TYPES[sourceType],
    sourceRef,
    sourceVersion: expectedSourceVersion,
    verifiedSource: source.payload.verifiedSource,
    ...(source.payload.academicTerm ? {academicTerm: source.payload.academicTerm} : {}),
    subject,
    grade,
    className,
    assignedTo,
    ...(dueDate ? { dueDate } : {}),
    ...(explicitFocusSkills.length ? { focusSkills: explicitFocusSkills } : {}),
    baseline: {
      recordedDate: new Date(ts).toISOString().slice(0, 10),
      sourceType,
      sourceRef,
      sourceVersion: expectedSourceVersion,
      metrics,
      prioritizedSkills,
      studentSnapshots,
      dataBoundaryNoteAr,
    },
    targetCriteria: {
      horizonWeeks,
      ...(dueDate ? { dueDate } : {}),
      supportCutoffPct,
      excellenceCutoffPct,
      supportTargetAr: `معالجة فجوات مجموعة الدعم (${supportStudents.length} طالبًا) ورفع الأداء المستقل في المهارات المستهدفة خلال ${horizonWeeks} أسبوع${dueDate ? ` (موعد إعادة القياس: ${dueDate})` : ''}.`,
      excellenceTargetAr: `تقديم مهام تطبيق وتبرير متقدمة لمجموعة التميز (${excellenceStudents.length} طالبًا) مع الحفاظ على الإتقان.`,
    },
    groups: {
      support: supportStudents,
      average: averageStudents,
      excellence: excellenceStudents,
      nonGraded: nonGradedStudents,
    },
    activities: {
      remedial: remedialActivities,
      enrichment: enrichmentActivities,
    },
    remeasurementCheck: {
      scheduledAfterWeeks: horizonWeeks,
      ...(dueDate ? { scheduledDate: dueDate } : {}),
      methodAr: 'قياس بعدي مستقل (دون تلميحات) باستخدام أسئلة مكافئة للمهارات المستهدفة على الفوج المشترك نفسه.',
      metricAr: 'فرق النقاط المئوية (Δ نقطة مئوية) للطلاب المشتركين بين القياسين القبلي والبعدي مع فصل الغائبين.',
      checklist: [
        'تنفيذ الأنشطة العلاجية والإثرائية وتوثيق الحضور الفعلي.',
        dueDate ? `تطبيق إعادة قياس مستقلة في الموعد المحدد (${dueDate}).` : 'تطبيق بطاقة خروج / إعادة قياس مستقلة بعد انتهاء فترة التدخل.',
        'مقارنة النتائج القبلية والبعدية للفوج المشترك وتحديث حالة التقرير.',
      ],
    },
  };

  // Pre-verify plan size (leaving room for linkedReportId) before persisting either entity
  const prelimSize = JSON.stringify({ ...planPayload, linkedReportId: 'rep_' + '0'.repeat(32) }).length;
  if (prelimSize > 60000) {
    throw new WisaaError(413, 'plan_payload_too_large', 'حجم بيانات الخطة يتجاوز الحد المسموح (60 كيلوبايت)؛ قسّم الدفعة حسب الفصل.');
  }

  const partialSampleLine = (metrics.grading > 0 && metrics.graded !== null && metrics.graded > 0 && metrics.enrolled !== null)
    ? `تنبيه عينة جزئية: هذا التقرير مبني على ${metrics.graded} تسليمًا مصححًا من أصل ${metrics.enrolled} (${metrics.grading} قيد التصحيح اليدوي) ولا يمثل الصف كاملًا بعد.`
    : (cohortSummary?.partialSampleWarningAr ? clip(cohortSummary.partialSampleWarningAr, 400) : null);

  const metricLines = formatCohortMetricsLines(metrics, {
    sourceLabel: INTERVENTION_SOURCE_TYPES[sourceType], sourceRef, partialLine: partialSampleLine,
    scopeParts: [subject, grade, className].filter(Boolean), supportCutoffPct, excellenceCutoffPct,
    avgCount: averageStudents.length, prioritizedSkills, dataBoundaryNoteAr,
  });

  const planSummaryLines = [
    `عنوان الخطة: ${planTitle}`,
    `المسؤول عن التنفيذ: ${assignedTo}`,
    dueDate ? `موعد إعادة القياس المجدول: ${dueDate} (خلال ${horizonWeeks} أسبوع).` : `مدة التدخل المستهدفة: ${horizonWeeks} أسبوع.`,
    `عدد أنشطة الدعم العلاجي: ${remedialActivities.length} | عدد أنشطة الإثراء: ${enrichmentActivities.length}.`,
    supportStudents.length
      ? `طلاب مجموعة الدعم (${supportStudents.length}): ${supportStudents.slice(0, 25).map(formatStudentScoreLabel).join('، ')}${supportStudents.length > 25 ? ' ...' : ''}`
      : 'طلاب مجموعة الدعم: لا يوجد طلاب مسجلون في هذه المجموعة ضمن اللقطة الحالية.',
    ...(averageStudents.length
      ? [`طلاب المجموعة المتوسطة (${averageStudents.length}): ${averageStudents.slice(0, 25).map(formatStudentScoreLabel).join('، ')}${averageStudents.length > 25 ? ' ...' : ''}`]
      : []),
    excellenceStudents.length
      ? `طلاب مجموعة التميز (${excellenceStudents.length}): ${excellenceStudents.slice(0, 25).map(formatStudentScoreLabel).join('، ')}${excellenceStudents.length > 25 ? ' ...' : ''}`
      : 'طلاب مجموعة التميز: لا يوجد طلاب مسجلون في هذه المجموعة ضمن اللقطة الحالية.',
  ];

  const factsSummary = formatCohortFactsText(
    `تم إنشاء التقرير والخطة المرتبطة استنادًا إلى لقطة «${INTERVENTION_SOURCE_TYPES[sourceType]}» بالمرجع (${sourceRef}).`,
    metrics, supportStudents.length, averageStudents.length, excellenceStudents.length
  );

  const computedTables = [
    buildStudentTraceTable(studentSnapshots),
    buildInterventionMatrixTable(remedialActivities, { assignedTo, dueDate, horizonWeeks }),
  ].filter(Boolean);

  // Prepare without writing. Only the guarded transaction below may persist
  // the report, create event, plan, operation identity and optional term link.
  const preparedReport = prepareReportCreation(
    actor,
    {
      family: 'improvement_plan',
      title: reportTitle,
      templateOrigin: body.templateOrigin || 'platform',
      documentIdentity: body.documentIdentity,
      proofType: 'plan',
      facts: factsSummary,
      computedTables,
      sections: [
        {
          id: 'cohort_metrics',
          heading: 'مؤشرات الفوج المحسوبة من المصدر (مقفلة ضد التعديل اليدوي)',
          body: metricLines.join('\n'),
          computed: true,
          sourceRef,
          sourceVersion: expectedSourceVersion,
          sourceType,
        },
        {
          id: 'linked_plan_summary',
          heading: 'ملخص الخطة العلاجية والإثرائية المرتبطة',
          body: planSummaryLines.join('\n'),
          computed: false,
          sourceRef: `plan:${planId}`,
          sourceVersion: `plan:${planId}:${source.payload.academicTerm?.status === 'open' ? 2 : 1}`,
        },
        {
          id: 'remeasurement_check',
          heading: 'آلية التحقق وإعادة القياس البعدي',
          body: [
            `طريقة القياس البعدي: ${planPayload.remeasurementCheck.methodAr}`,
            ...(dueDate ? [`موعد إعادة القياس المجدول: ${dueDate}`] : []),
            `مؤشر المقارنة: ${planPayload.remeasurementCheck.metricAr}`,
            ...planPayload.remeasurementCheck.checklist.map((step, i) => `${i + 1}. ${step}`),
          ].join('\n'),
          computed: false,
          sourceRef: `plan:${planId}`,
          sourceVersion: `plan:${planId}:${source.payload.academicTerm?.status === 'open' ? 2 : 1}`,
        },
      ],
    },
    ts,
    { allowComputed: true }
  );
  const report = preparedReport.report;

  // (a) Persist linked Remedial/Enrichment Plan in `wisaa_entities` (`entity_type: 'plan'`)
  planPayload.linkedReportId = report.id;
  const sourceMeta = {
    sourceType,
    sourceRef,
    sourceVersion: expectedSourceVersion,
    verifiedSource: source.payload.verifiedSource,
    linkedReportId: report.id,
    generatedAt: ts,
  };

  const result = {planId, reportId: report.id, sourceVersion: expectedSourceVersion, transactionOwner: newId('bundle')};
  const committed = await commitGuardedOperation(db, actor, {
    operationId, kind: 'connected_intervention', inputHash, guardSql: source.guard.sql, guardBindings: source.guard.bindings,
    now: ts, result,
    staleCode: 'source_changed', staleMessage: 'تغيّرت نتائج المصدر قبل الحفظ؛ حدّث النتائج وراجعها قبل إنشاء الحزمة.',
    statements: guard => [
      ...reportCreationStatements(db, actor, preparedReport, guard),
      db.prepare(`INSERT INTO wisaa_entities (id,scope_id,owner_id,operation_id,entity_type,title,status,generation,payload_json,source_json,created_at,updated_at)
        SELECT ?,?,?,?,'plan',?,'draft','template',?,?,?,? WHERE ${guard.sql}`)
        .bind(planId, actor.scopeId, actor.teacherId, operationId, planTitle, JSON.stringify(planPayload), JSON.stringify(sourceMeta), ts, ts, ...guard.bindings),
      ...(source.payload.academicTerm?.status === 'open' ? [db.prepare(`INSERT INTO wisaa_term_assignments (scope_id,entity_type,entity_id,term_id,version,assigned_by,created_at,updated_at)
        SELECT ?,'plan',?,?,1,?,?,? WHERE ${guard.sql}`)
        .bind(actor.scopeId, planId, source.payload.academicTerm.termId, actor.teacherId, ts, ts, ...guard.bindings)] : []),
    ],
  });
  return readConnectedBundle(db, actor, committed.result, clientOperationId, committed.replayed);
}

function formatCohortMetricsLines(metrics, { sourceLabel, sourceRef, partialLine, scopeParts = [], supportCutoffPct = 60, excellenceCutoffPct = 85, avgCount = 0, prioritizedSkills = [], dataBoundaryNoteAr = '' }) {
  const hasDualDiff = metrics.equalWeightPercentMean !== null && metrics.totalPointsRatioPercent !== null && Math.abs(metrics.equalWeightPercentMean - metrics.totalPointsRatioPercent) >= 0.01;
  return [
    `مصدر اللقطة: ${sourceLabel} (${sourceRef})`,
    ...(partialLine ? [partialLine] : []),
    ...(scopeParts.length ? [`النطاق: ${scopeParts.join(' | ')}`] : []),
    ...(metrics.enrolled !== null ? [`إجمالي المسجلين: ${metrics.enrolled}`] : []),
    ...(metrics.graded !== null ? [`المرصودون (المصححون): ${metrics.graded}`] : []),
    `الغائبون (دون احتساب صفر): ${metrics.absent} | المعفون: ${metrics.exempt} | لم يُرصد: ${metrics.unrecorded} | قيد التصحيح اليدوي: ${metrics.grading} | بانتظار المراجعة: ${metrics.needsReview}`,
    ...(metrics.mean !== null ? [`المتوسط الحسابي للدرجات: ${metrics.mean}${metrics.maxScore !== null ? ` من ${metrics.maxScore}` : ''}`] : []),
    ...(metrics.median !== null ? [`الوسيط: ${metrics.median}`] : []),
    ...(metrics.min !== null && metrics.max !== null ? [`المدى (أدنى / أعلى): ${metrics.min} — ${metrics.max}`] : []),
    ...(metrics.equalWeightPercentMean !== null ? [`متوسط النسب المئوية (متساوي الوزن بين الطلاب): ${metrics.equalWeightPercentMean}%`] : []),
    ...(metrics.totalPointsRatioPercent !== null ? [`نسبة مجموع النقاط إلى مجموع الدرجة العظمى (المجمّع): ${metrics.totalPointsRatioPercent}%${metrics.totalEarned !== null && metrics.totalPossible !== null && metrics.totalPossible > 0 ? ` (${metrics.totalEarned} من ${metrics.totalPossible})` : ''}`] : []),
    ...(hasDualDiff ? [`توضيح الفارق بين المتوسطين: المتوسط متساوي الوزن (${metrics.equalWeightPercentMean}%) يمنح كل طالب وزنًا متساويًا، بينما النسبة المجمّعة (${metrics.totalPointsRatioPercent}% = ${metrics.totalEarned} من ${metrics.totalPossible}) تعكس مجموع النقاط المكتسبة إلى مجموع النقاط الممكنة.`] : []),
    ...(metrics.passRatePercent !== null ? [`نسبة النجاح: ${metrics.passRatePercent}%`] : []),
    ...(metrics.masteryRatePercent !== null ? [`نسبة الإتقان: ${metrics.masteryRatePercent}%`] : []),
    `مجموعة الدعم العلاجي (أقل من ${supportCutoffPct}%): ${metrics.supportCount} طالبًا`,
    ...(avgCount ? [`المجموعة المتوسطة (بين ${supportCutoffPct}% و ${excellenceCutoffPct}%): ${avgCount} طالبًا`] : []),
    `مجموعة التميز والإثراء (${excellenceCutoffPct}% فأكثر): ${metrics.excellenceCount} طالبًا`,
    ...(prioritizedSkills.length ? [`المهارات الأكثر احتياجًا للدعم: ${prioritizedSkills.map(s => `${s.skill} (${s.studentCount})`).join('، ')}`] : []),
    ...(dataBoundaryNoteAr ? [`تنبيه حدود البيانات: ${dataBoundaryNoteAr}`] : []),
  ];
}
function formatCohortFactsText(prefix, metrics, supCount, avgCount, excCount) {
  return [
    prefix,
    metrics.graded !== null ? `عدد المرصودين: ${metrics.graded}.` : null,
    metrics.equalWeightPercentMean !== null ? `متوسط النسب (متساوي الوزن): ${metrics.equalWeightPercentMean}%.` : (metrics.mean !== null ? `المتوسط: ${metrics.mean}.` : null),
    metrics.totalPointsRatioPercent !== null ? `النسبة المجمّعة للنقاط: ${metrics.totalPointsRatioPercent}%${metrics.totalEarned !== null && metrics.totalPossible ? ` (${metrics.totalEarned} من ${metrics.totalPossible})` : ''}.` : null,
    `مجموعة الدعم: ${supCount}، المتوسطة: ${avgCount}، التميز: ${excCount}.`,
  ].filter(Boolean).join(' ');
}

/**
 * Generates an editable Arabic RTL `.docx` student practice workbook from a remedial plan.
 * Strictly strips ALL answer keys, explanations, model answers, and peer score tables so
 * student pages never leak answers or confidential classmate results.
 */
export function buildRemedialWorkbookDocx(planPayload, { schoolName = '', issuedAt } = {}) {
  const plan = isPlainObject(planPayload) ? planPayload : {};
  const cleanSchool = clip(schoolName, 120);
  const title = clip(plan.title ? `كراسة التدريب العلاجي — ${plan.title}` : 'كراسة التدريب العلاجي للطالب', 200);
  const metaBits = [
    cleanSchool ? `المدرسة: ${cleanSchool}` : null,
    plan.subject ? `المادة: ${clip(plan.subject, 60)}` : null,
    plan.grade ? `الصف: ${clip(plan.grade, 60)}` : null,
    plan.dueDate ? `موعد إعادة القياس: ${clip(plan.dueDate, 20)}` : null,
    'نسخة الطالب (خالٍ من مفاتيح الإجابة)',
  ].filter(Boolean);

  const remedialList = Array.isArray(plan.activities?.remedial)
    ? plan.activities.remedial
    : (Array.isArray(plan.activities) ? plan.activities : []);
  const enrichmentList = Array.isArray(plan.activities?.enrichment) ? plan.activities.enrichment : [];
  const skills = Array.isArray(plan.baseline?.prioritizedSkills)
    ? plan.baseline.prioritizedSkills.map(s => (typeof s === 'string' ? s : s?.skill)).filter(Boolean)
    : remedialList.map(a => a?.skill).filter(Boolean);

  const sections = [
    {
      heading: 'بيانات الطالب وإرشادات الكراسة',
      body: [
        'اسم الطالب: ........................................................    الفصل: ........................    التاريخ: .... / .... / ........',
        'إرشادات الحل:',
        '1. اقرأ الهدف وخطوات كل نشاط بهدوء قبل البدء.',
        '2. نفّذ التدريب الموجّه أولًا، ثم أجب عن التدريب المستقل بمفردك دون مساعدة.',
        '3. اكتب خطوات حلك بوضوح في المساحات المخصصة لمراجعتها مع المعلم.',
      ].join('\n'),
    },
  ];

  if (skills.length) {
    sections.push({
      heading: 'المهارات المستهدفة في هذه الكراسة',
      body: skills.slice(0, 15).map((sk, i) => `${i + 1}. ${clip(sk, 160)}`).join('\n'),
    });
  }

  const effectiveRemedial = remedialList.length
    ? remedialList.slice(0, 20)
    : [{
      skill: 'تدريب علاجي عام',
      title: 'نشاط تدريب ومراجعة',
      objective: 'تعزيز الفهم وحل مسائل متدرجة بثقة.',
      steps: ['اقرأ المثال مع معلمك', 'طبّق الحل بخطوات منظمة'],
      practicePrompts: ['أجب عن التمرين المحدد من المعلم مع توضيح خطوات الحل.'],
    }];

  const OPTION_AR = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];

  effectiveRemedial.forEach((act, idx) => {
    const lines = [];
    if (act?.skill) lines.push(`المهارة المستهدفة: ${clip(act.skill, 160)}`);
    if (act?.objective) lines.push(`الهدف: ${clip(act.objective, 300)}`);
    if (act?.estimatedMinutes) lines.push(`الزمن المقترح: ${Number(act.estimatedMinutes)} دقيقة`);
    if (Array.isArray(act?.steps) && act.steps.length) {
      lines.push('خطوات التدريب:');
      act.steps.slice(0, 8).forEach((st, si) => lines.push(`  - الخطوة ${si + 1}: ${clip(st, 300)}`));
    }
    if (Array.isArray(act?.practicePrompts) && act.practicePrompts.length) {
      lines.push('التمارين التطبيقية:');
      act.practicePrompts.slice(0, 10).forEach((prompt, pi) => {
        lines.push(`${pi + 1}) ${clip(prompt, 500)}`);
        lines.push('الحل: ............................................................................................................');
        lines.push('.....................................................................................................................');
      });
    }
    // If structured practice questions are attached, strictly strip ALL answer keys before rendering!
    if (Array.isArray(act?.questions) && act.questions.length) {
      lines.push('أسئلة تدريبية:');
      act.questions.slice(0, 15).forEach((rawQ, qi) => {
        const safeQ = stripQuestionForStudent({ ...rawQ, slot: qi + 1 });
        if (safeQ.passage) lines.push(`النص: ${clip(safeQ.passage, 1500)}`);
        lines.push(`${qi + 1}. ${clip(safeQ.stem, 500)}`);
        if (Array.isArray(safeQ.options) && safeQ.options.length) {
          safeQ.options.forEach((opt, oi) => {
            lines.push(`   ${OPTION_AR[oi] || (oi + 1)}) ${clip(opt.text, 240)}`);
          });
        } else {
          lines.push('   الإجابة: ................................................................................................');
        }
      });
    }
    sections.push({
      heading: clip(act?.title || `النشاط العلاجي (${idx + 1})`, 160),
      body: lines.join('\n'),
      pageBreakBefore: idx > 0,
    });
  });

  if (enrichmentList.length) {
    const enrLines = [];
    enrichmentList.slice(0, 5).forEach((act, idx) => {
      enrLines.push(`${idx + 1}. ${clip(act?.title || 'تحدٍ إثرائي', 160)}`);
      if (act?.objective) enrLines.push(`   الهدف: ${clip(act.objective, 300)}`);
      const prompts = Array.isArray(act?.challengePrompts) ? act.challengePrompts : [];
      prompts.slice(0, 5).forEach((p, pi) => {
        enrLines.push(`   (${pi + 1}) ${clip(p, 400)}`);
        enrLines.push('   مساحة التفكير والحل: ..................................................................................');
      });
    });
    sections.push({
      heading: 'تحدٍ إثرائي اختياري',
      body: enrLines.join('\n'),
      pageBreakBefore: true,
    });
  }

  sections.push({
    heading: 'بطاقة التحقق المستقل بعد إتمام التدريب',
    body: [
      'بعد الانتهاء من التدريبات السابقة، أجيب عن سؤال التحقق المستقل الذي يحدده المعلم دون مساعدة:',
      'إجابة التحقق المستقل: ............................................................................................',
      '.....................................................................................................................',
    ].join('\n'),
  });

  const trackingRows = effectiveRemedial.map((act, idx) => [
    clip(act?.title || act?.skill || `نشاط ${idx + 1}`, 120),
    '☐ نعم   ☐ جزئيًا',
    '☐ نعم   ☐ لا',
    '',
  ]);

  return buildArabicDocx({
    title,
    subtitle: metaBits.join(' | '),
    documentIdentity: cleanSchool ? `${cleanSchool} — عبر منصة وِساع` : 'هوية منصة وِساع',
    templateOrigin: 'مصمم للمنصة',
    contentStatus: 'مسودة',
    approvalStatus: 'لم يقدم',
    docVersion: 'v1.0',
    issuedAt: issuedAt || new Date().toISOString().slice(0, 10),
    brandLogoSvg: WISAA_MONO_PRINT_SVG,
    sections,
    tables: [
      {
        caption: 'بطاقة متابعة إنجاز الطالب وتوجيه المعلم',
        headers: ['النشاط / المهارة', 'أنجزته بمفردي', 'أحتاج مراجعة إضافية', 'ملاحظة المعلم وتوقيعه'],
        rows: trackingRows,
      },
    ],
    footerNote: 'كراسة تدريب للطالب — أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي',
  });
}

export { DOCX_MIME };

/**
 * R22 + R32 + R40: Recomputes an assessment-linked report's locked `cohort_metrics` section
 * fresh from live D1 submissions, creating a new draft version (`version + 1`) for re-review
 * while keeping every previously approved snapshot in `wisaa_report_versions` immutable.
 */
export async function refreshAssessmentReportMetrics(db, actor, reportId, assessmentId, now = Date.now(), { expectedVersion } = {}) {
  requireScopedActor(actor);
  const ts = safeNow(now);
  const repRow = await db.prepare('SELECT * FROM wisaa_reports WHERE id=? AND scope_id=?')
    .bind(String(reportId), actor.scopeId).first();
  if (!repRow || repRow.owner_id !== actor.teacherId) {
    throw new WisaaError(404, 'report_not_found', 'التقرير غير موجود في مساحتك.');
  }
  if (['in_review', 'archived'].includes(repRow.approval_status)) {
    throw new WisaaError(409, 'report_locked', 'لا يمكن تحديث تقرير قيد المراجعة أو مؤرشف.');
  }
  if (expectedVersion !== undefined && expectedVersion !== null && Number(expectedVersion) !== Number(repRow.version)) {
    throw new WisaaError(409, 'stale_version', 'تغيّر إصدار التقرير؛ حدّث الصفحة قبل إعادة حساب المؤشرات.', { currentVersion: repRow.version });
  }

  const subData = await listAssessmentSubmissions(db, actor, assessmentId);
  if (subData.aggregateOnly) throw new WisaaError(404,'assessment_not_found','الاختبار غير موجود في مساحتك.');
  const allGraded = [
    ...subData.supportStudents.map(s => ({ ...s, group: 'support', status: 'graded' })),
    ...(subData.averageStudents || []).map(s => ({ ...s, group: 'average', status: 'graded' })),
    ...subData.excellenceStudents.map(s => ({ ...s, group: 'excellence', status: 'graded' })),
  ];
  const freshSnapshots = [
    ...allGraded,
    ...(subData.nonGradedStudents || []).map(s => ({ ...s, score: null, percent: null, group: null })),
  ];
  const metrics = extractDeterministicMetrics(
    subData.cohortSummary,
    subData.supportStudents.length,
    subData.excellenceStudents.length,
    { averageCount: (subData.averageStudents || []).length, allGraded }
  );
  const ref = `assessment:${subData.assessment.id}`;
  const rawPayload = safeJsonParse(repRow.payload_json, {}) || {};
  const sections = Array.isArray(rawPayload.sections) ? rawPayload.sections.map(s => ({ ...s })) : [];
  const idx = sections.findIndex(s => s && s.computed === true && s.sourceRef === ref);
  if (idx < 0) {
    throw new WisaaError(422, 'report_not_linked_to_assessment', 'هذا التقرير لا يرتبط بقسم محسوب لهذا الاختبار.');
  }

  let partialLine = null;
  if (metrics.grading > 0 && metrics.enrolled !== null) {
    partialLine = (metrics.graded !== null && metrics.graded > 0)
      ? `تنبيه عينة جزئية: هذا التقرير مبني على ${metrics.graded} تسليمًا مصححًا من أصل ${metrics.enrolled} (${metrics.grading} قيد التصحيح اليدوي) ولا يمثل الصف كاملًا بعد.`
      : `تنبيه: لا توجد تسليمات مصححة بالكامل بعد؛ جميع التسليمات المعلّقة (${metrics.grading} من ${metrics.enrolled}) قيد التصحيح اليدوي.`;
  }
  const freshLines = formatCohortMetricsLines(metrics, { sourceLabel: INTERVENTION_SOURCE_TYPES.assessment, sourceRef: ref, partialLine, avgCount: metrics.averageCount });

  const prevHistory = Array.isArray(rawPayload.revisionHistory) ? rawPayload.revisionHistory.slice(-14) : [];
  prevHistory.push({
    version: repRow.version,
    at: repRow.updated_at,
    by: rawPayload.lastEditedBy || repRow.owner_id,
    title: repRow.title,
    facts: rawPayload.facts || '',
    sections: rawPayload.sections || [],
  });
  sections[idx] = { ...sections[idx], body: freshLines.join('\n'), sourceVersion: subData.interventionPayload.sourceVersion };
  const freshTraceTable = buildStudentTraceTable(freshSnapshots);
  const existingTables = Array.isArray(rawPayload.computedTables) ? rawPayload.computedTables : [];
  const otherTables = existingTables.filter(t => t && t.caption !== 'سجل نتائج الطلاب المفصل (مقفل من مصدر البيانات)');
  const nextComputedTables = freshTraceTable ? [freshTraceTable, ...otherTables] : otherTables;
  const refreshedFacts = typeof rawPayload.facts === 'string'
    && (rawPayload.facts.startsWith('تم إنشاء التقرير والخطة المرتبطة') || rawPayload.facts.startsWith('حُدّثت مؤشرات هذا التقرير تلقائيًا'))
    ? formatCohortFactsText(`حُدّثت مؤشرات هذا التقرير تلقائيًا من لقطة «${INTERVENTION_SOURCE_TYPES.assessment}» بالمرجع (${ref}).`, metrics, metrics.supportCount, metrics.averageCount, metrics.excellenceCount)
    : (rawPayload.facts || '');
  const nextPayload = {
    ...rawPayload,
    facts: refreshedFacts,
    sections,
    ...(nextComputedTables.length ? { computedTables: nextComputedTables } : {}),
    lastEditedBy: actor.teacherId,
    revisionHistory: prevHistory,
  };
  const otherSources = await inspectReportSources(db, actor, sections.filter((_, index) => index !== idx));
  const nextPayloadJson = fitReportPayloadJson(nextPayload);
  const nextStatus = ['approved_internal', 'finalized_personal'].includes(repRow.approval_status) ? 'not_submitted' : repRow.approval_status;
  const nextContentStatus = String(nextPayload.facts || '').trim().length >= 10 ? 'draft' : 'incomplete';

  const batch = await db.batch([
    db.prepare(`UPDATE wisaa_reports SET payload_json=?, content_status=?, approval_status=?, impact_flagged=?, version=version+1, updated_at=?
      WHERE id=? AND scope_id=? AND version=? AND approval_status=? AND payload_json=? AND impact_flagged=? AND owner_id=?
      AND EXISTS (SELECT 1 FROM wisaa_saved_assessments WHERE id=? AND scope_id=? AND owner_id=?)
      AND ${revisionSql} AND (${otherSources.guard.sql})`)
      .bind(nextPayloadJson, nextContentStatus, nextStatus, otherSources.stale ? 1 : 0, ts, repRow.id, actor.scopeId, repRow.version,
        repRow.approval_status, repRow.payload_json, repRow.impact_flagged, repRow.owner_id,
        subData.assessment.id, actor.scopeId, actor.teacherId,
        actor.scopeId, 'assessment', subData.assessment.id, Number(subData.interventionPayload.sourceVersion.split(':').at(-1)), ...otherSources.guard.bindings),
    db.prepare(`INSERT INTO wisaa_report_events (id,report_id,scope_id,actor_id,action,from_status,to_status,version,reason,at)
      SELECT ?,?,?,?,'source_refreshed',?,?,?,?,? WHERE changes()=1`)
      .bind(newId('evt'), repRow.id, actor.scopeId, actor.teacherId, repRow.approval_status, nextStatus, repRow.version + 1, `إعادة حساب مؤشرات الاختبار (${subData.assessment.id}) — نسخة تصحيح`, ts),
  ]);
  const upd = batch[0];
  if (!Number(upd.meta?.changes || 0)) {
    throw new WisaaError(409, 'stale_version', 'تغيّر المصدر أو التقرير أثناء إعادة حساب المؤشرات؛ حدّث الصفحة وأعد المحاولة.');
  }
  return {
    reportId: repRow.id,
    previousVersion: repRow.version,
    version: repRow.version + 1,
    approvedVersionPreserved: repRow.approved_version,
    contentStatus: nextContentStatus,
    approvalStatus: nextStatus,
    impactFlagged: otherSources.stale,
    metrics,
  };
}

/**
 * R40: Creates a new version (`version + 1`) of a bank question, deprecates the old version
 * (blocking it from new assessments), and lists all saved assessments referencing the old version.
 */
export async function versionBankQuestion(db, actor, questionId, body, now = Date.now()) {
  const ts = safeNow(now);
  const oldRow = await db.prepare('SELECT * FROM wisaa_bank_questions WHERE id=? AND scope_id=?')
    .bind(String(questionId), actor.scopeId).first();
  if (!oldRow || oldRow.owner_id !== actor.teacherId) {
    throw new WisaaError(404, 'question_not_found', 'السؤال غير موجود في بنكك.');
  }
  if (oldRow.review_status === 'deprecated') {
    throw new WisaaError(409, 'question_already_deprecated', 'هذا الإصدار من السؤال مؤرشف وموقوف بالفعل؛ أنشئ إصدارًا جديدًا من أحدث نسخة نشطة.');
  }
  const oldQ = rowToBankQuestion(oldRow);
  const patch = isPlainObject(body) ? body : {};
  const merged = {
    ...oldQ,
    ...patch,
    id: newId('bq'),
    version: String((Number(oldRow.version) || 1) + 1),
    reviewStatus: VALID_REVIEW_STATUSES.has(body?.reviewStatus) && body.reviewStatus !== 'deprecated' ? body.reviewStatus : 'draft',
  };
  // Persisted records contain normalized key aliases. A new key replaces inherited
  // aliases; aliases explicitly supplied together must still agree under validation.
  const keyFields = ['answerKey', 'correctOptionId', 'correctIndex', 'key', 'correct', 'c'];
  const replacesKey = keyFields.some(key => Object.hasOwn(patch, key));
  if (replacesKey || Object.hasOwn(patch, 'options')) {
    for (const key of keyFields) {
      if (!Object.hasOwn(patch, key) && (replacesKey || key !== 'answerKey')) delete merged[key];
    }
  }
  const check = validateQuestionRecord(merged);
  if (!check.valid) {
    throw new WisaaError(422, 'invalid_question', `الإصدار الجديد غير صالح: ${check.errors.join(', ')}`);
  }
  const newPayload = {
    ...check.normalized,
    previousVersionId: oldRow.id,
    changeReason: clip(body?.reason, 300) || 'تحديث إصدار السؤال',
  };
  const newPayloadJson = JSON.stringify(newPayload);
  if (newPayloadJson.length > 60000) {
    throw new WisaaError(413, 'question_payload_too_large', 'حجم بيانات الإصدار الجديد يتجاوز الحد المسموح (60 كيلوبايت).');
  }
  const newVer = (Number(oldRow.version) || 1) + 1;

  // D1 batch is one transaction: a failed insert leaves the old version active.
  // The conditional insert and deprecation also allow only one concurrent winner.
  const versionResult = await db.batch([db.prepare(
    `INSERT INTO wisaa_bank_questions
     (id, scope_id, owner_id, track_id, qtype, subject, grade, skill_id, difficulty, source_type, review_status, version, payload_json, created_at, updated_at)
     SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS
     (SELECT 1 FROM wisaa_bank_questions WHERE id=? AND scope_id=? AND review_status!='deprecated')`
  ).bind(
    newPayload.id, actor.scopeId, actor.teacherId, newPayload.trackId, newPayload.type,
    newPayload.subject, newPayload.grade, newPayload.skillId, newPayload.difficulty,
    newPayload.sourceType, newPayload.reviewStatus, newVer, newPayloadJson, ts, ts, oldRow.id, actor.scopeId
  ), db.prepare(
    "UPDATE wisaa_bank_questions SET review_status='deprecated', updated_at=? WHERE id=? AND scope_id=? AND review_status!='deprecated' AND EXISTS (SELECT 1 FROM wisaa_bank_questions WHERE id=? AND scope_id=?)"
  ).bind(ts, oldRow.id, actor.scopeId, newPayload.id, actor.scopeId)]);
  if (versionResult.some(result => Number(result.meta?.changes || 0) !== 1)) {
    throw new WisaaError(409, 'question_already_deprecated', 'أُوقف هذا الإصدار بالتوازي؛ حدّث القائمة.');
  }

  const refWhere = ['scope_id=?', 'instr(forms_json, ?) > 0'];
  const refBinds = [actor.scopeId, oldRow.id];
  refWhere.push('owner_id=?');
  refBinds.push(actor.teacherId);
  const refRows = await db.prepare(
    `SELECT id, title, version, status FROM wisaa_saved_assessments WHERE ${refWhere.join(' AND ')} LIMIT 100`
  ).bind(...refBinds).all();

  return {
    deprecatedId: oldRow.id,
    question: { ...newPayload, version: newVer, scopeId: actor.scopeId, ownerId: actor.teacherId },
    referencingAssessments: (refRows.results || []).map(a => ({ id: a.id, title: a.title, version: a.version, status: a.status })),
  };
}

const REKEY_DISALLOWED_MANUAL_TYPES = new Set(['essay', 'guided_writing', 'rewrite', 'letter_tracing']);

const KEY_SNAPSHOT_FIELDS = ['answerKey', 'acceptedAnswers', 'correctOptionId', 'correctOptionIds', 'correctOptionText', 'correctSlotLetter', 'correctIndex', 'correctIndices', 'c', 'key', 'correct'];
const snapKeyObj = o => (o ? Object.fromEntries(KEY_SNAPSHOT_FIELDS.map(k => [k, Array.isArray(o[k]) ? [...o[k]] : (o[k] ?? null)])) : null);
const restoreKeyObj = (d, s) => { if (d && s) for (const k of KEY_SNAPSHOT_FIELDS) { if (s[k] != null) d[k] = Array.isArray(s[k]) ? [...s[k]] : s[k]; else delete d[k]; } };
function syncRekeyOptionAliases(item) {
  if (!Array.isArray(item?.options) || !item.options.length) return;
  const keys = Array.isArray(item.answerKey) ? item.answerKey : [item.answerKey];
  const indices = keys.map(key => item.options.findIndex(option => String(option.id) === String(key))).filter(index => index >= 0);
  const single = item.type !== 'multi_select' && indices.length === 1;
  item.correctIndices = indices;
  item.correctIndex = single ? indices[0] : null;
  item.correctOptionId = single ? item.options[indices[0]].id : null;
  for (const alias of ['c', 'key', 'correct']) if (Object.hasOwn(item, alias)) item[alias] = item.correctIndex;
}
function mutateSubForRekey(sRow, payload, items, subItem, nextFields, auditEntry) {
  Object.assign(subItem, nextFields);
  const recalc = recalculateSubmissionSummary(items);
  (payload.auditTrail ||= []).push({ ...auditEntry, ...(auditEntry.type === 'rekey' ? { newEarned: recalc.dbEarned } : {}) });
  if (payload.auditTrail.length > 80) payload.auditTrail = payload.auditTrail.slice(-80);
  payload.items = items; payload.summary = recalc.summary;
  const answersJson = JSON.stringify(payload);
  if (answersJson.length > 100000) throw new WisaaError(413, 'submission_payload_too_large', 'تجاوز سجل التسليم الحد المسموح.');
  return { id: sRow.id, beforeJson: sRow.answers_json, answersJson, earned: recalc.dbEarned, pendingManual: recalc.pendingManualCount };
}
async function persistRekeyBatch(db, actor, row, formsJson, policyJson, nextVer, updates, flagMsg, evType, evPayload, ts, operation, submissionCount) {
  const rowId = row.id;
  const rollback = operation.kind === 'assessment_rekey_rollback';
  const auditField = rollback ? 'rollbackId' : 'rekeyId';
  const auditId = operation.result[auditField];
  // A key, all affected marks and the undo record form one D1 transaction.
  // The guard checks the assessment and roster read during grading. Each
  // dependent update also checks the exact submission snapshot it graded.
  const commit = await commitGuardedOperation(db, actor, {
    ...operation, now: ts,
    guardSql: `EXISTS (SELECT 1 FROM wisaa_saved_assessments
                  WHERE id=? AND scope_id=? AND version IS ? AND forms_json IS ? AND policy_json IS ?)
               AND (SELECT COUNT(*) FROM wisaa_assessment_submissions WHERE assessment_id=? AND scope_id=?)=?`,
    guardBindings: [rowId,actor.scopeId,row.version,row.forms_json,row.policy_json,rowId,actor.scopeId,submissionCount],
    staleCode: 'stale_rekey_preview',
    staleMessage: 'تغيّر الاختبار أو تسليماته أثناء التصحيح. أعد المعاينة قبل الحفظ.',
    statements: owned => [
      db.prepare(`UPDATE wisaa_operations SET provider='wisaa-rekey-v1'
                  WHERE scope_id=? AND operation_id=? AND ${owned.sql}`)
        .bind(actor.scopeId,operation.operationId,...owned.bindings),
      db.prepare(`UPDATE wisaa_saved_assessments SET forms_json=?,policy_json=?,version=?,updated_at=?
                  WHERE id=? AND scope_id=? AND ${owned.sql}`)
        .bind(formsJson,policyJson,nextVer,ts,rowId,actor.scopeId,...owned.bindings),
      ...updates.map(u => db.prepare(`UPDATE wisaa_assessment_submissions SET answers_json=?,earned=?,pending_manual=?
                  WHERE id=? AND assessment_id=? AND scope_id=? AND answers_json IS ? AND ${owned.sql}`)
        .bind(u.answersJson,u.earned,u.pendingManual,u.id,rowId,actor.scopeId,u.beforeJson,...owned.bindings)),
    ],
    // Any skipped row invalidates the transaction, including a teacher's
    // concurrent manual grade or a submission removed during the preview.
    completionGuard: {
      sql: `EXISTS (SELECT 1 FROM wisaa_saved_assessments WHERE id=? AND scope_id=? AND version=?)
          AND (SELECT COUNT(*) FROM wisaa_assessment_submissions WHERE assessment_id=? AND scope_id=?
               AND id IN (SELECT value FROM json_each(?))
               AND json_extract(answers_json,'$.auditTrail[#-1].${auditField}')=?)=?`,
      bindings: [rowId,actor.scopeId,nextVer,rowId,actor.scopeId,JSON.stringify(updates.map(u=>u.id)),auditId,updates.length],
    },
  });
  if (rollback && commit.result.rollbackId !== auditId) {
    throw new WisaaError(409, 'rekey_already_rolled_back', 'تم استرجاع هذه العملية مسبقًا.');
  }
  const impactedReportIds = await flagImpactedReportsForAssessment(db, actor, rowId, flagMsg, ts);
  if (actor.schoolId) {
    try { await db.prepare('INSERT INTO wisaa_school_events (id, scope_id, school_id, actor_id, event_type, term_label, payload_json, created_at) VALUES (?,?,?,?,?,NULL,?,?)').bind(newId('sev'), actor.scopeId, actor.schoolId, actor.teacherId, evType, JSON.stringify({ assessmentId: rowId, ...evPayload, impactedReportIds }), ts).run(); } catch {}
  }
  return impactedReportIds;
}

export async function rekeyAssessmentQuestion(db, actor, assessmentId, body, now = Date.now()) {
  if (!isPlainObject(body)) throw new WisaaError(400, 'invalid_request', 'بيانات تعديل المفتاح غير صالحة.');
  const ts = safeNow(now), row = await requireOwnedAssessment(db, actor, assessmentId);
  const qid = clip(body.questionId, 120), reason = clip(body.reason, 400);
  const isPreview = body.preview === true || body.dryRun === true || String(body.mode || '').trim().toLowerCase() === 'preview';
  const policyMode = body.policy === 'keep_historical' ? 'keep_historical' : 'regrade_all';
  if (!qid) throw new WisaaError(400, 'question_id_required', 'معرّف السؤال مطلوب.');
  if (!isPreview && reason.length < 5) throw new WisaaError(400, 'rekey_reason_required', 'اكتب سبب تصحيح المفتاح (5 أحرف على الأقل) لسجل التدقيق.');
  if (body.newAnswerKey === undefined || body.newAnswerKey === null || body.newAnswerKey === '') throw new WisaaError(400, 'new_answer_key_required', 'حدّد مفتاح الإجابة المصحّح.');

  const formsData = await readAssessment(db,row), forms = Array.isArray(formsData.forms) ? formsData.forms : [];
  const policy = safeJsonParse(row.policy_json, {}) || {}, OPTION_LETTERS_AR = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي'];
  let matchedCount = 0, previousKey = null;
  const beforeFormKeys = [];
  for (const form of forms) {
    for (const item of (Array.isArray(form.items) ? form.items : [])) {
      if (String(item.questionId) !== qid) continue;
      if (REKEY_DISALLOWED_MANUAL_TYPES.has(item.type) || item.gradingMode === 'manual') throw new WisaaError(422, 'rekey_manual_not_supported', 'لا يُستخدم تصحيح المفتاح الآلي للأسئلة اليدوية.');
      if (Array.isArray(item.subQuestions) && item.subQuestions.length > 0) throw new WisaaError(422, 'rekey_composite_not_supported', 'إعادة ضبط المفتاح غير مدعومة على السؤال المركّب.');
      if (matchedCount === 0) previousKey = item.answerKey ?? null;
      matchedCount += 1;
      const akEntry = Array.isArray(form.answerKey) ? form.answerKey.find(k => String(k.questionId) === qid) : null;
      beforeFormKeys.push({ formCode: form.formCode || '', formId: form.formId || '', item: snapKeyObj(item), answerKey: snapKeyObj(akEntry) });
      if (item.type === 'multi_select' && Array.isArray(item.options) && item.options.length) {
        const resolved = [], seenOpt = new Set();
        for (const entry of (Array.isArray(body.newAnswerKey) ? body.newAnswerKey : [body.newAnswerKey])) {
          const target = item.options.find(o => String(o.id) === String(entry) || String(o.text).trim() === String(entry).trim());
          if (!target) throw new WisaaError(422, 'invalid_new_answer_key', 'أحد الخيارات في المفتاح الجديد غير موجود في السؤال.');
          if (!seenOpt.has(target.id)) { seenOpt.add(target.id); resolved.push(target); }
        }
        if (!resolved.length) throw new WisaaError(422, 'invalid_new_answer_key', 'حدّد خيارًا صحيحًا واحدًا على الأقل.');
        item.answerKey = resolved.map(o => o.id); item.correctOptionIds = [...item.answerKey]; item.correctOptionText = resolved.map(o => o.text);
        item.correctSlotLetter = resolved.map(o => OPTION_LETTERS_AR[item.options.indexOf(o)] || String(item.options.indexOf(o) + 1)).join('، ');
      } else if (Array.isArray(item.options) && item.options.length) {
        const target = item.options.find(o => String(o.id) === String(body.newAnswerKey) || String(o.text).trim() === String(body.newAnswerKey).trim());
        if (!target) throw new WisaaError(422, 'invalid_new_answer_key', 'المفتاح الجديد لا يطابق أي خيار متاح في السؤال.');
        const idx = item.options.indexOf(target);
        item.answerKey = target.id; item.correctOptionId = target.id; item.correctOptionIds = [target.id]; item.correctOptionText = [target.text];
        item.correctSlotLetter = OPTION_LETTERS_AR[idx] || String(idx + 1);
      } else {
        item.answerKey = body.newAnswerKey;
        if (['short_answer', 'fill_blank', 'image_completion'].includes(item.type) || Array.isArray(item.acceptedAnswers)) {
          const acc = (Array.isArray(body.newAcceptedAnswers) ? body.newAcceptedAnswers : (Array.isArray(body.newAnswerKey) ? body.newAnswerKey : [body.newAnswerKey])).map(v => clip(v, 300)).filter(Boolean);
          if (acc.length) item.acceptedAnswers = acc;
        }
      }
      syncRekeyOptionAliases(item);
      if (akEntry) Object.assign(akEntry, snapKeyObj(item), { correctSlotLetter: item.correctSlotLetter ?? item.answerKey });
    }
  }
  if (!matchedCount) throw new WisaaError(404, 'question_not_in_assessment', `السؤال (${qid}) غير موجود في هذا الاختبار.`);

  const currentVersion = Number(row.version) || 1, nextVersion = currentVersion + 1;
  const gradingPolicy = buildGradingPolicy(policy);

  const rekeyId = isPreview ? null : newId('rky');
  const affectedSubmissions = [], beforeSubmissions = [], pendingUpdates = [];
  let evaluatedCount = 0, submissionCount = 0, lastSubId = '';
  for (let page = 0; page < 20; page++) {
    const chunk = (await db.prepare('SELECT * FROM wisaa_assessment_submissions WHERE assessment_id=? AND scope_id=? AND id>? ORDER BY id ASC LIMIT 500').bind(row.id, actor.scopeId, lastSubId).all()).results || [];
    if (!chunk.length) break;
    submissionCount += chunk.length;
    lastSubId = chunk[chunk.length - 1].id;
    for (const sRow of chunk) {
      const payload = safeJsonParse(sRow.answers_json, {}) || {};
      if (['absent', 'unrecorded', 'exempt'].includes(payload.attendanceStatus)) continue;
      const items = Array.isArray(payload.items) ? payload.items : [];
      const form = forms.find(f => f.formCode === sRow.form_code || f.formId === payload.formId) || forms[0];
      const formItem = form?.items?.find(it => String(it.questionId) === qid), subItem = items.find(it => String(it.questionId) === qid);
      if (!formItem || !subItem || subItem.status === 'graded_manual' || isManuallyGradableItem(subItem)) continue;
      evaluatedCount += 1;
      const prevItemEarned = subItem.earnedPoints, prevItemStatus = subItem.status, prevItemIsCorrect = subItem.isCorrect;
      const prevTotal = sRow.earned != null ? Number(sRow.earned) : null;
      const regraded = gradeResponse(formItem, normalizeMultiSelectResponse(formItem, subItem.response ?? payload.responses?.[qid] ?? null), gradingPolicy);
      const newItemEarned = isPendingManualItem(regraded) ? null : regraded.earnedPoints;
      if (prevItemEarned === newItemEarned) continue;
      const delta = (prevItemEarned !== null && newItemEarned !== null) ? round2(Number(newItemEarned) - Number(prevItemEarned)) : 0;
      let newTotal = (prevTotal !== null && prevItemEarned !== null && newItemEarned !== null) ? round2(prevTotal - Number(prevItemEarned) + Number(newItemEarned)) : prevTotal;
      if (!isPreview && policyMode === 'regrade_all') {
        const upd = mutateSubForRekey(sRow, payload, items, subItem, { earnedPoints: newItemEarned, status: regraded.status, isCorrect: newItemEarned === null ? null : regraded.isCorrect }, { type: 'rekey', rekeyId, by: actor.teacherId, at: ts, questionId: qid, previousPoints: prevItemEarned, earnedPoints: newItemEarned, previousEarned: prevTotal, delta, reason });
        newTotal = upd.earned;
        pendingUpdates.push(upd);
      }
      beforeSubmissions.push({ id: sRow.id, prevItemEarned, prevItemStatus, prevItemIsCorrect, prevEarned: prevTotal, newItemEarned, delta });
      affectedSubmissions.push({ submissionId: sRow.id, studentName: sRow.student_name, previousEarned: prevTotal, recomputedEarned: newTotal, previousItemEarned: prevItemEarned, recomputedItemEarned: newItemEarned, delta, applied: !isPreview && policyMode === 'regrade_all' });
    }
    if (chunk.length < 500) break;
  }

  const impact = summarizeRekeyImpact(evaluatedCount, affectedSubmissions);
  const previewHash = 'rk_' + (await sha256Hex(JSON.stringify([row.id, currentVersion, qid, body.newAnswerKey, policyMode, impact.totalSubmissions, impact.affectedCount, impact.increasedCount, impact.decreasedCount, impact.netDelta]))).slice(0, 24);
  if (isPreview) {
    return {
      preview: true, committed: false, assessmentId: row.id, assessmentVersion: currentVersion, questionId: qid,
      previousKey, newAnswerKey: body.newAnswerKey, policy: policyMode, previewHash, ...impact, affectedSubmissions,
      noteAr: `معاينة الأثر (دون تعديل): متأثر ${impact.affectedCount}/${impact.totalSubmissions} (+${impact.increasedCount}/-${impact.decreasedCount}، غير متأثر ${impact.unaffectedCount}، صافي ${impact.netDelta}).`,
    };
  }
  const expectedHash = clip(body.previewHash || body.expectedPreviewHash, 64);
  if (expectedHash && expectedHash !== previewHash) throw new WisaaError(409, 'stale_rekey_preview', 'تغيّرت البيانات بعد المعاينة؛ أعد معاينة الأثر قبل الاعتماد.', { currentPreviewHash: previewHash, impact });

  const rekeyEntry = { rekeyId, version: nextVersion, previousVersion: currentVersion, questionId: qid, previousKey, newAnswerKey: body.newAnswerKey, policy: policyMode, reason, by: actor.teacherId, at: ts, ...impact, rolledBack: false };
  policy.rekeyHistory = [...(Array.isArray(policy.rekeyHistory) ? policy.rekeyHistory : []), rekeyEntry].slice(-25);
  const formsJson = await rekeyStorage(row,formsData), policyJson = JSON.stringify(policy);
  if (formsJson.length > 400000 || policyJson.length > 100000) throw new WisaaError(413, 'assessment_payload_too_large', 'تجاوزت بيانات الاختبار الحد التخزيني المسموح.');

  const auditTimestamp = new Date(ts).toISOString();
  const auditRecord = { rekeyId, assessmentId: row.id, questionId: qid, previousKey, newAnswerKey: body.newAnswerKey, policy: policyMode, reason, actorId: actor.teacherId, at: ts, timestamp: auditTimestamp, previewHash, impact, beforeFormKeys, beforeSubmissions, afterSubmissions: affectedSubmissions.map(s => ({ submissionId: s.submissionId, previousEarned: s.previousEarned, recomputedEarned: s.recomputedEarned, delta: s.delta })) };
  const operation = {operationId:rekeyId, kind:'assessment_rekey_audit', inputHash:previewHash, result:auditRecord};
  const impactedReportIds = await persistRekeyBatch(db, actor, row, formsJson, policyJson, nextVersion, pendingUpdates, `تصحيح مفتاح (${qid})`, 'assessment_rekey', rekeyEntry, ts, operation, submissionCount);

  const newContentVersionId = computeAssessmentContentVersionId(formsData);
  let smeAccreditationInvalidated = false;
  try {
    const smeOpId = `sme_asm:${row.id}`;
    const prevAcc = safeJsonParse((await db.prepare('SELECT result_json FROM wisaa_operations WHERE scope_id=? AND operation_id=? AND kind=?').bind(actor.scopeId, smeOpId, 'sme_assessment_accreditation').first())?.result_json, null);
    if (prevAcc && (prevAcc.accreditationValid === true || prevAcc.decision === 'approved')) {
      await db.prepare('UPDATE wisaa_operations SET result_json=?, updated_at=? WHERE scope_id=? AND operation_id=?')
        .bind(JSON.stringify({ ...prevAcc, accreditationValid: false, status: 'invalidated_needs_rereview', invalidatedOnEdit: true, invalidatedAt: auditTimestamp, invalidatedAtMs: ts, invalidationReason: 'rekey_edit', currentContentVersionId: newContentVersionId }), ts, actor.scopeId, smeOpId).run();
      smeAccreditationInvalidated = true;
    }
  } catch {}

  return {
    preview: false, committed: true, rekeyId, rollbackSupported: true, assessmentId: row.id, assessmentVersion: nextVersion,
    contentVersionId: newContentVersionId, smeAccreditationInvalidated, policy: policyMode, questionId: qid,
    previousKey, newAnswerKey: body.newAnswerKey, previewHash, ...impact, affectedSubmissions, impactedReportIds,
    auditLogEntry: { rekeyId, actorId: actor.teacherId, at: ts, timestamp: auditTimestamp, reason, previousKey, newAnswerKey: body.newAnswerKey, impact },
    noteAr: `حُدّث المفتاح (${impact.affectedCount} متأثر).`,
  };
}

export async function rollbackAssessmentRekey(db, actor, assessmentId, body = {}, now = Date.now()) {
  if (body != null && !isPlainObject(body)) throw new WisaaError(400, 'invalid_request', 'بيانات الاسترجاع غير صالحة.');
  const ts = safeNow(now), row = await requireOwnedAssessment(db, actor, assessmentId);
  const formsData = await readAssessment(db,row), forms = Array.isArray(formsData.forms) ? formsData.forms : [];
  const policy = safeJsonParse(row.policy_json, {}) || {}, history = Array.isArray(policy.rekeyHistory) ? policy.rekeyHistory : [];
  const reason = clip(body?.reason, 400) || 'استرجاع المفتاح';
  const targetRekeyId = clip(body?.rekeyId, 80) || ([...history].reverse().find(h => h?.rekeyId && !h.rolledBack)?.rekeyId || '');
  if (!targetRekeyId) throw new WisaaError(404, 'rekey_audit_not_found', 'لا توجد عملية قابلة للاسترجاع.');

  const audit = safeJsonParse((await db.prepare("SELECT result_json FROM wisaa_operations WHERE scope_id=? AND operation_id=? AND kind='assessment_rekey_audit'").bind(actor.scopeId, targetRekeyId).first())?.result_json, null);
  if (!audit || audit.assessmentId !== row.id) throw new WisaaError(404, 'rekey_audit_not_found', 'سجل التدقيق غير موجود.');
  const rollbackOpId = `rkb:${targetRekeyId}`;
  if (history.some(h => h?.rekeyId === targetRekeyId && h?.rolledBack) || await db.prepare("SELECT operation_id FROM wisaa_operations WHERE scope_id=? AND operation_id=? AND kind='assessment_rekey_rollback'").bind(actor.scopeId, rollbackOpId).first()) {
    throw new WisaaError(409, 'rekey_already_rolled_back', 'تم استرجاع هذه العملية مسبقًا.');
  }
  const tIdx = history.findIndex(h => h?.rekeyId === targetRekeyId);
  const newerActive = history.find((h, idx) => h?.rekeyId && h.rekeyId !== targetRekeyId && !h.rolledBack && String(h.questionId) === String(audit.questionId) && (tIdx < 0 || idx > tIdx || Number(h.at || 0) > Number(audit.at || 0)));
  if (newerActive) {
    throw new WisaaError(409, 'rekey_superseded_rollback_blocked', 'يوجد تصحيح مفتاح أحدث لهذا السؤال؛ استرجع الأحدث أولًا بالترتيب العكسي.', { latestRekeyId: newerActive.rekeyId, questionId: audit.questionId });
  }

  for (const snap of (Array.isArray(audit.beforeFormKeys) ? audit.beforeFormKeys : [])) {
    const form = forms.find(f => (snap.formCode && f.formCode === snap.formCode) || (snap.formId && f.formId === snap.formId)) || forms[0];
    if (!form) continue;
    const restoredItem = (Array.isArray(form.items) ? form.items : []).find(it => String(it.questionId) === String(audit.questionId));
    restoreKeyObj(restoredItem, snap.item);
    syncRekeyOptionAliases(restoredItem);
    const restoredKey = (Array.isArray(form.answerKey) ? form.answerKey : []).find(k => String(k.questionId) === String(audit.questionId));
    restoreKeyObj(restoredKey, snap.answerKey);
    if (restoredItem && restoredKey) Object.assign(restoredKey, snapKeyObj(restoredItem));
  }

  const submissionCount = (await db.prepare('SELECT COUNT(*) AS n FROM wisaa_assessment_submissions WHERE assessment_id=? AND scope_id=?').bind(row.id,actor.scopeId).first()).n;
  const rollbackId = newId('rkb'), pendingRestores = [], restoredSubmissions = [];
  if (audit.policy === 'regrade_all') {
    for (const bs of (Array.isArray(audit.beforeSubmissions) ? audit.beforeSubmissions : [])) {
      const sRow = await db.prepare('SELECT * FROM wisaa_assessment_submissions WHERE id=? AND assessment_id=? AND scope_id=?').bind(bs.id, row.id, actor.scopeId).first();
      if (!sRow) continue;
      const payload = safeJsonParse(sRow.answers_json, {}) || {}, items = Array.isArray(payload.items) ? payload.items : [];
      const subItem = items.find(it => String(it.questionId) === String(audit.questionId));
      if (!subItem) continue;
      const beforeRb = sRow.earned != null ? Number(sRow.earned) : null;
      const upd = mutateSubForRekey(sRow, payload, items, subItem, { earnedPoints: bs.prevItemEarned, status: bs.prevItemStatus, isCorrect: bs.prevItemIsCorrect }, { type: 'rekey_rollback', rollbackId, rekeyId: targetRekeyId, by: actor.teacherId, at: ts, questionId: audit.questionId, previousPoints: bs.newItemEarned, earnedPoints: bs.prevItemEarned, previousEarned: beforeRb, restoredEarned: bs.prevEarned, reason });
      pendingRestores.push(upd);
      restoredSubmissions.push({ submissionId: sRow.id, studentName: sRow.student_name, beforeRollbackEarned: beforeRb, restoredEarned: upd.earned });
    }
  }

  const rbTimestamp = new Date(ts).toISOString();
  const rbRecord = { rollbackId, rekeyId: targetRekeyId, assessmentId: row.id, questionId: audit.questionId, restoredKey: audit.previousKey, restoredCount: pendingRestores.length, unaffectedCount: audit.impact?.unaffectedCount ?? 0, reason, actorId: actor.teacherId, at: ts, timestamp: rbTimestamp, restoredSubmissions };
  const operation = {operationId:rollbackOpId, kind:'assessment_rekey_rollback', inputHash:targetRekeyId, result:rbRecord};
  const nextVersion = (Number(row.version) || 1) + 1;
  policy.rekeyHistory = history.map(h => (h?.rekeyId === targetRekeyId ? { ...h, rolledBack: true, rollbackId, rolledBackAt: ts, rolledBackBy: actor.teacherId } : h));
  const impactedReportIds = await persistRekeyBatch(db, actor, row, await rekeyStorage(row,formsData), JSON.stringify(policy), nextVersion, pendingRestores, `استرجاع مفتاح (${audit.questionId})`, 'assessment_rekey_rollback', { rollbackId, rekeyId: targetRekeyId, restoredCount: pendingRestores.length }, ts, operation, submissionCount);

  return {
    rolledBack: true, rollbackId, rekeyId: targetRekeyId, assessmentId: row.id, assessmentVersion: nextVersion,
    questionId: audit.questionId, restoredKey: audit.previousKey, restoredCount: pendingRestores.length,
    unaffectedCount: audit.impact?.unaffectedCount ?? 0, restoredSubmissions, impactedReportIds,
    auditLogEntry: { rollbackId, rekeyId: targetRekeyId, actorId: actor.teacherId, at: ts, timestamp: rbTimestamp, reason, restoredKey: audit.previousKey, restoredCount: pendingRestores.length },
    noteAr: `استُرجع المفتاح و${pendingRestores.length} تسليمًا.`,
  };
}

export async function getAssessmentRekeyHistory(db, actor, assessmentId) {
  const row = await requireOwnedAssessment(db, actor, assessmentId);
  const policy = safeJsonParse(row.policy_json, {}) || {};
  const { results } = await db.prepare("SELECT operation_id, kind, result_json, created_at FROM wisaa_operations WHERE scope_id=? AND kind IN ('assessment_rekey_audit','assessment_rekey_rollback') ORDER BY created_at ASC LIMIT 100").bind(actor.scopeId).all();
  const auditLogs = (results || []).map(r => { const p = safeJsonParse(r.result_json, null); return p && p.assessmentId === row.id ? { operationId: r.operation_id, kind: r.kind, createdAt: Number(r.created_at), ...p } : null; }).filter(Boolean);
  return { assessmentId: row.id, assessmentVersion: Number(row.version) || 1, rekeyHistory: Array.isArray(policy.rekeyHistory) ? policy.rekeyHistory : [], auditLogs };
}

/**
 * R27: Lists saved remedial/enrichment plans (`entity_type = 'plan'`) in `actor.scopeId`
 * with strict horizontal teacher isolation (non-directors see only their own plans).
 */
export async function listRemedialPlans(db, actor) {
  requireScopedActor(actor);
  const where = ["scope_id=?", "entity_type='plan'"];
  const values = [actor.scopeId];
  where.push('owner_id=?');
  values.push(actor.teacherId);
  const { results } = await db.prepare(
    `SELECT *,COALESCE((SELECT revision FROM wisaa_entity_revisions r WHERE r.scope_id=wisaa_entities.scope_id AND r.entity_type='plan' AND r.entity_id=wisaa_entities.id),0) AS revision FROM wisaa_entities WHERE ${where.join(' AND ')} ORDER BY updated_at DESC LIMIT 100`
  ).bind(...values).all();
  return (results || []).map(r => ({
    id: r.id,
    version: Number(r.revision),
    scopeId: r.scope_id,
    ownerId: r.owner_id,
    title: r.title,
    status: r.status,
    payload: safeJsonParse(r.payload_json, {}) || {},
    source: safeJsonParse(r.source_json, {}) || {},
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));
}

async function requireOwnedPlan(db, actor, planId, allowDirectorUpdate=false) {
  requireScopedActor(actor);
  const row = await db.prepare("SELECT *,COALESCE((SELECT revision FROM wisaa_entity_revisions r WHERE r.scope_id=wisaa_entities.scope_id AND r.entity_type='plan' AND r.entity_id=wisaa_entities.id),0) AS revision FROM wisaa_entities WHERE id=? AND scope_id=? AND entity_type='plan'")
    .bind(String(planId), actor.scopeId).first();
  if (!row || (row.owner_id !== actor.teacherId && !(allowDirectorUpdate && actor.schoolId && actor.role==='director'))) {
    throw new WisaaError(404, 'plan_not_found', 'الخطة العلاجية غير موجودة في مساحتك.');
  }
  return row;
}

const PLAN_LIFECYCLE_STATUSES = new Set(['draft', 'active', 'remeasured', 'completed', 'archived']);

async function preparePlanMutation(db, actor, planId, body, kind) {
  const row = await requireOwnedPlan(db, actor, planId, kind==='plan_update');
  const operationId = operationIdentity(actor, kind, body.operationId);
  if (!Number.isSafeInteger(body.expectedVersion) || body.expectedVersion < 0) throw new WisaaError(422, 'plan_version_required', 'حدّث الخطة لتثبيت إصدارها قبل الحفظ؛ احتفظ بالمسودة ثم أعد المحاولة.');
  const inputHash = await inputFingerprint({...body, planId: row.id, operationId: undefined});
  const prior = await readCompletedOperation(db, actor, operationId, kind, inputHash);
  if (prior) return {row, prior: {...prior.response, operation: {operationId: body.operationId, state: 'completed', replayed: true}}};
  if (Number(row.revision) !== body.expectedVersion) throw new WisaaError(409, 'plan_changed', 'حُفظ تعديل آخر للخطة؛ احتفظ بمسودتك وحدّث الخطة قبل إعادة الحفظ.', {currentVersion: Number(row.revision), preserveDraft: true});
  const payload = safeJsonParse(row.payload_json, {}) || {};
  if (row.status === 'archived' || payload.planStatus === 'archived') throw new WisaaError(409, 'plan_archived', 'الخطة مؤرشفة؛ لا يمكن تعديلها أو إعادة قياسها قبل استرجاع أرشفتها بالطريقة المصرح بها.');
  return {row, payload, operationId, inputHash, kind};
}

async function commitPlanMutation(db, actor, prepared, body, payload, title, status, response, ts, extraGuard = {sql: '1', bindings: []}) {
  const {row, operationId, inputHash, kind} = prepared;
  const serialized = JSON.stringify(payload), version = Number(row.revision) + 1;
  if (serialized.length > 60000) throw new WisaaError(413, 'plan_payload_too_large', 'حجم الخطة يتجاوز الحد المسموح؛ لم تُحذف سجلات ولم يُحفظ جزء منها.');
  const linked = await prepareLinkedPlanReportUpdate(db, actor, row, payload, version, ts);
  const reportGuard = linked?.guard || {sql: '1', bindings: []};
  const result = {transactionOwner: newId('planop'), response: {...response, version, ...(linked ? {linkedReport: linked.summary} : {})}};
  const committed = await commitGuardedOperation(db, actor, {
    operationId, kind, inputHash, now: ts, result,
    guardSql: `EXISTS (SELECT 1 FROM wisaa_entities WHERE id=? AND scope_id=? AND entity_type='plan' AND (owner_id=? OR ?='director') AND payload_json=? AND status=?) AND ${revisionSql} AND (${reportGuard.sql}) AND (${extraGuard.sql})`,
    guardBindings: [row.id, actor.scopeId, actor.teacherId, actor.role || '', row.payload_json, row.status, actor.scopeId, 'plan', row.id, Number(row.revision), ...reportGuard.bindings, ...extraGuard.bindings],
    staleCode: 'plan_changed', staleMessage: 'تغيّرت الخطة أو تقريرها أو نتائج المصدر أثناء الحفظ؛ احتفظ بالمسودة وحدّث البيانات قبل إعادة المحاولة.',
    completionGuard: {sql: `EXISTS (SELECT 1 FROM wisaa_entities WHERE id=? AND scope_id=? AND payload_json=? AND title=? AND status=?) AND ${revisionSql}`,
      bindings: [row.id, actor.scopeId, serialized, title, status, actor.scopeId, 'plan', row.id, version]},
    statements: guard => [
      db.prepare(`UPDATE wisaa_entities SET title=?,status=?,payload_json=?,updated_at=? WHERE id=? AND scope_id=? AND ${guard.sql}`).bind(title, status, serialized, ts, row.id, actor.scopeId, ...guard.bindings),
      ...(linked?.statements(guard) || []),
    ],
  });
  return {...committed.result.response, operation: {operationId: body.operationId, state: 'completed', replayed: committed.replayed}};
}

/**
 * R27: Updates plan assignment (owner, due date, lifecycle status, activities) and logs
 * execution evidence entries before independent remeasurement.
 */
export async function updateRemedialPlan(db, actor, planId, body, now = Date.now()) {
  if (!isPlainObject(body)) throw new WisaaError(400, 'invalid_request', 'بيانات تحديث الخطة غير صالحة.');
  const ts = safeNow(now);
  const prepared = await preparePlanMutation(db, actor, planId, body, 'plan_update');
  // Directors may append their own follow-up. They cannot rewrite the plan.
  if (prepared.row.owner_id!==actor.teacherId && (!isPlainObject(body.executionEntry) ||
      Object.keys(body).some(k=>!['operationId','expectedVersion','executionEntry'].includes(k))))
    throw new WisaaError(403, 'plan_owner_required', 'تعديل محتوى الخطة وحالتها متاح لصاحبها فقط.');
  const responseForActor = result => prepared.row.owner_id===actor.teacherId ? result :
    {id:prepared.row.id,version:result.version,status:result.status,operation:result.operation};
  if (prepared.prior) return responseForActor(prepared.prior);
  const {row, payload} = prepared;

  let nextTitle = row.title;
  if (typeof body.title === 'string' && clip(body.title, 200).length >= 2) {
    nextTitle = clip(body.title, 200);
    payload.title = nextTitle;
  }
  if (typeof body.assignedTo === 'string') payload.assignedTo = clip(body.assignedTo, 120);
  if (typeof body.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dueDate.trim())) {
    payload.dueDate = body.dueDate.trim();
    if (isPlainObject(payload.remeasurementCheck)) payload.remeasurementCheck.scheduledDate = payload.dueDate;
  }
  if (typeof body.planStatus === 'string' && PLAN_LIFECYCLE_STATUSES.has(body.planStatus)) {
    if (body.planStatus === 'remeasured' && !payload.remeasurementResult?.matchedCount) throw new WisaaError(422, 'remeasurement_required', 'لا يمكن وسم الخطة بقياس بعدي دون نتيجة مطابقة محفوظة.');
    payload.planStatus = body.planStatus;
  }
  if (Array.isArray(body.remedialActivities)) {
    if (body.remedialActivities.length > 15) throw new WisaaError(413, 'plan_activities_limit', 'الحد الأقصى 15 نشاطًا؛ لم تُحذف أنشطة من الطلب.');
    payload.activities = {
      ...(isPlainObject(payload.activities) ? payload.activities : {}),
      remedial: body.remedialActivities.slice(0, 15).map((a, i) => ({
        id: clip(a?.id, 40) || `act_rem_${i + 1}`,
        skill: clip(a?.skill, 120) || 'مهارة مستهدفة',
        title: clip(a?.title, 160) || `نشاط علاجي ${i + 1}`,
        objective: clip(a?.objective, 300),
        estimatedMinutes: Math.max(5, Math.min(120, Number(a?.estimatedMinutes) || 15)),
        steps: Array.isArray(a?.steps) ? a.steps.slice(0, 8).map(s => clip(s, 300)) : [],
        practicePrompts: Array.isArray(a?.practicePrompts) ? a.practicePrompts.slice(0, 8).map(s => clip(s, 400)) : [],
      })),
    };
  }
  if (isPlainObject(body.executionEntry)) {
    const note = clip(body.executionEntry.note, 500);
    if (note.length < 3) throw new WisaaError(400, 'execution_note_required', 'اكتب وصف تنفيذ النشاط (3 أحرف على الأقل).');
    if (!Array.isArray(payload.executionLog)) payload.executionLog = [];
    payload.executionLog.push({
      id: newId('exl'),
      date: /^\d{4}-\d{2}-\d{2}$/.test(String(body.executionEntry.date || '')) ? body.executionEntry.date : new Date(ts).toISOString().slice(0, 10),
      note,
      attendedCount: Number.isFinite(Number(body.executionEntry.attendedCount)) ? Math.max(0, Math.trunc(Number(body.executionEntry.attendedCount))) : null,
      evidenceRef: body.executionEntry.evidenceRef ? clip(body.executionEntry.evidenceRef, 300) : null,
      recordedBy: actor.teacherId,
      recordedAt: ts,
    });
    if (!payload.planStatus || payload.planStatus === 'draft') payload.planStatus = 'active';
  }

  const entityStatus = payload.planStatus === 'archived' ? 'archived' : (payload.planStatus === 'completed' || payload.planStatus === 'remeasured' ? 'reviewed' : row.status);
  return responseForActor(await commitPlanMutation(db, actor, prepared, body, payload, nextTitle, entityStatus, {id: row.id, title: nextTitle, status: entityStatus, payload, updatedAt: ts}, ts));
}

/**
 * R27: Runs independent Pre/Post matched-cohort remeasurement on a saved remedial plan
 * (accepting explicit `postRecords` or a `postAssessmentId`), separating absentees and
 * non-matched students, and persists exact Δ percentage points to D1.
 */
export async function remeasureRemedialPlan(db, actor, planId, body, now = Date.now()) {
  if (!isPlainObject(body)) throw new WisaaError(400, 'invalid_request', 'بيانات إعادة القياس غير صالحة.');
  const ts = safeNow(now);
  const prepared = await preparePlanMutation(db, actor, planId, body, 'plan_remeasure');
  if (prepared.prior) return prepared.prior;
  const {row, payload} = prepared;
  for (const field of ['preRecords', 'postRecords']) if (body[field] !== undefined) {
    if (!Array.isArray(body[field]) || body[field].some(record => !isPlainObject(record))) throw new WisaaError(422, 'invalid_remeasurement_rows', 'كل صف في القياس يجب أن يكون سجل طالب صالحًا؛ لم تُحذف صفوف غير صالحة.', {field});
    if (body[field].length > 2000) throw new WisaaError(413, 'remeasurement_rows_too_large', 'الحد الأقصى 2000 صف لكل قياس؛ قسّم الدفعة قبل الحفظ. لم يُحذف أي صف.', {field, received: body[field].length, limit: 2000});
  }
  if (body.postAssessmentId && body.postRecords?.length) throw new WisaaError(422, 'ambiguous_post_source', 'اختر مصدرًا واحدًا للقياس البعدي: اختبارًا محفوظًا أو صفوفًا مباشرة.');

  const normalizeRecMax = (raw, fallback) => {
    if (raw === null || raw === undefined || raw === '') return fallback;
    if (typeof raw === 'boolean' || typeof raw === 'object' || !Number.isFinite(Number(raw)) || Number(raw) <= 0) throw new WisaaError(422, 'invalid_remeasurement_max_score', 'الدرجة العظمى في القياس يجب أن تكون رقمًا موجبًا؛ لم يُستخدم بديل مفترض.');
    return Number(raw);
  };

  // Build baseline preRecords strictly preserving studentRef/studentId first (no blind name overwrite!)
  const baselineMax = normalizeRecMax(body.preMaxScore, normalizeRecMax(payload.baseline?.metrics?.maxScore, null));
  let preRecords = [];
  if (Array.isArray(body.preRecords) && body.preRecords.length) {
    preRecords = body.preRecords.map(r => ({
      ...r,
      studentRef: r.studentRef ?? null,
      studentId: r.studentId ?? r.studentRef ?? null,
      maxScore: normalizeRecMax(r.maxScore, baselineMax),
    }));
  } else {
    const groupList = Array.isArray(payload.baseline?.studentSnapshots) && payload.baseline.studentSnapshots.length
      ? payload.baseline.studentSnapshots
      : [
          ...(Array.isArray(payload.groups?.support) ? payload.groups.support : []),
          ...(Array.isArray(payload.groups?.average) ? payload.groups.average : []),
          ...(Array.isArray(payload.groups?.excellence) ? payload.groups.excellence : []),
        ];
    for (const st of groupList) {
      if ((st?.studentRef || st?.name) && st.score !== null && st.score !== undefined && st.score !== '' && typeof st.score !== 'boolean' && Number.isFinite(Number(st.score))) {
        preRecords.push({
          studentRef: st.studentRef || null,
          studentId: st.studentRef || st.studentId || null,
          identitySource: st.identitySource,
          name: st.name || '',
          score: Number(st.score),
          maxScore: normalizeRecMax(st.maxScore, baselineMax),
        });
      }
    }
  }
  if (!preRecords.length) {
    throw new WisaaError(422, 'baseline_scores_required', 'لا توجد درجات قبلية فردية في الخطة للمقارنة؛ مرّر preRecords أو اربطها باختبار قبلي.');
  }

  let postRecords = [];
  const postMax = normalizeRecMax(body.postMaxScore, baselineMax);
  let postSourceGuard = {sql: '1', bindings: []};
  if (body.postAssessmentId) {
    const postSubData = await listAssessmentSubmissions(db, actor, body.postAssessmentId);
    if(postSubData.aggregateOnly)throw new WisaaError(404,'assessment_not_found','الاختبار غير موجود في مساحتك.');
    postSourceGuard = {sql: revisionSql, bindings: [actor.scopeId, 'assessment', body.postAssessmentId, Number(postSubData.interventionPayload.sourceVersion.split(':').at(-1))]};
    for (const s of postSubData.submissions) {
      const scoreVal = ['absent', 'unrecorded', 'exempt'].includes(s.status)
        ? s.status
        : (s.pendingManualCount > 0 ? 'grading' : s.earned);
      postRecords.push({
        studentRef: s.studentRef || null,
        studentId: s.studentRef || null,
        name: s.studentName,
        score: scoreVal,
        maxScore: s.maxPoints || postMax,
      });
    }
  } else if (Array.isArray(body.postRecords) && body.postRecords.length) {
    postRecords = body.postRecords.map(r => ({
      ...r,
      studentRef: r.studentRef ?? null,
      studentId: r.studentId ?? r.studentRef ?? null,
      maxScore: normalizeRecMax(r.maxScore, postMax),
    }));
  }
  if (!postRecords.length) {
    throw new WisaaError(422, 'post_records_required', 'أرسل نتائج القياس البعدي المستقل (postRecords أو postAssessmentId).');
  }
  if (preRecords.length > 2000 || postRecords.length > 2000) throw new WisaaError(413, 'remeasurement_rows_too_large', 'يتجاوز المصدر المحفوظ 2000 صف؛ قسّمه قبل حفظ إعادة القياس. لم تُحذف سجلات.', {preRows: preRecords.length, postRows: postRecords.length, limit: 2000});

  const comparison = analyzePrePostMatched(preRecords, postRecords, {
    preMaxScore: baselineMax,
    postMaxScore: postMax,
  });
  if (!comparison.matchedCount) throw new WisaaError(422, 'no_matched_students', 'لا توجد درجات صالحة لطلاب مشتركين بين القياسين؛ راجع المعرفات والأسماء المكررة والحالات قبل حفظ نتيجة الأثر.', {comparison});

  payload.remeasurementResult = {
    recordedAt: ts,
    postAssessmentId: body.postAssessmentId ? clip(body.postAssessmentId, 80) : null,
    ...comparison,
  };
  payload.planStatus = 'remeasured';

  return commitPlanMutation(db, actor, prepared, body, payload, row.title, 'reviewed', {
    planId: row.id,
    planStatus: 'remeasured',
    remeasurement: payload.remeasurementResult,
  }, ts, postSourceGuard);
}

export async function refreshPlanReportMetrics(db, actor, reportId, planId, body, now = Date.now()) {
  requireScopedActor(actor);
  if (!isPlainObject(body)) throw new WisaaError(400, 'invalid_request', 'بيانات تحديث التقرير غير صالحة.');
  const row = await requireOwnedPlan(db, actor, planId), payload = safeJsonParse(row.payload_json, {}) || {};
  const report = await getReport(db, actor, reportId);
  if (payload.linkedReportId !== report.id) throw new WisaaError(422, 'report_not_linked_to_plan', 'الخطة لا ترتبط بهذا التقرير.');
  const operationId = operationIdentity(actor, 'plan_report_refresh', body.operationId);
  const inputHash = await inputFingerprint({...body, reportId, planId: row.id, operationId: undefined});
  const prior = await readCompletedOperation(db, actor, operationId, 'plan_report_refresh', inputHash);
  if (prior) return {...prior.response, operation: {operationId: body.operationId, state: 'completed', replayed: true}};
  if (!Number.isSafeInteger(body.expectedVersion) || body.expectedVersion < 1) throw new WisaaError(422, 'report_version_required', 'حدّث التقرير قبل إعادة حساب قسم المتابعة.');
  if (body.expectedPlanVersion !== undefined && body.expectedPlanVersion !== Number(row.revision)) throw new WisaaError(409, 'plan_changed', 'تغيّر إصدار الخطة؛ حدّثها قبل مراجعة التقرير.');
  const ts = safeNow(now);
  const prepared = await prepareLinkedPlanReportUpdate(db, actor, row, payload, Number(row.revision), ts, {forceRefresh: true, expectedReportVersion: body.expectedVersion});
  const response = {reportId: report.id, previousVersion: report.version, version: prepared.summary.version, approvedVersionPreserved: report.approvedVersion, linkedReport: prepared.summary};
  const committed = await commitGuardedOperation(db, actor, {
    operationId, kind: 'plan_report_refresh', inputHash, now: ts, result: {response, transactionOwner: newId('prr')},
    guardSql: `${revisionSql} AND (${prepared.guard.sql})`, guardBindings: [actor.scopeId, 'plan', row.id, Number(row.revision), ...prepared.guard.bindings],
    staleCode: 'stale_version', staleMessage: 'تغيّر التقرير أو الخطة أثناء التحديث؛ حدّث البيانات قبل إعادة المحاولة.',
    completionGuard: {sql: 'EXISTS (SELECT 1 FROM wisaa_reports WHERE id=? AND scope_id=? AND version=?)', bindings: [report.id, actor.scopeId, prepared.summary.version]},
    statements: guard => prepared.statements(guard),
  });
  return {...committed.result.response, operation: {operationId: body.operationId, state: 'completed', replayed: committed.replayed}};
}

export async function refreshImportReportMetrics(db, actor, reportId, sourceType, sourceRef, body, now = Date.now()) {
  requireScopedActor(actor);
  if (!isPlainObject(body) || !['noor_import', 'forms_import'].includes(sourceType)) throw new WisaaError(400, 'invalid_request', 'نوع مصدر تحديث التقرير غير صالح.');
  const report = await getReport(db, actor, reportId);
  const operationId = operationIdentity(actor, 'import_report_refresh', body.operationId);
  const inputHash = await inputFingerprint({...body, reportId, sourceType, sourceRef, operationId: undefined});
  const prior = await readCompletedOperation(db, actor, operationId, 'import_report_refresh', inputHash);
  if (prior) return {...prior.response, operation: {operationId: body.operationId, state: 'completed', replayed: true}};
  if (!Number.isSafeInteger(body.expectedVersion) || body.expectedVersion !== report.version) throw new WisaaError(409, 'stale_version', 'حدّث التقرير لمراجعة أحدث إصدار قبل إعادة حساب مؤشرات الاستيراد.', {currentVersion: report.version});
  if (['in_review', 'archived'].includes(report.approvalStatus)) throw new WisaaError(409, 'report_locked', 'أعد التقرير من المراجعة أولًا؛ لا يُعدّل التقرير المؤرشف تلقائيًا.');
  const ts = safeNow(now), source = await loadInterventionSource(db, actor, {sourceType, sourceRef}, ts), data = source.payload;
  const rawRow = await db.prepare('SELECT * FROM wisaa_reports WHERE id=? AND scope_id=?').bind(report.id, actor.scopeId).first();
  if (Number(rawRow.version) !== report.version || rawRow.approval_status !== report.approvalStatus) throw new WisaaError(409, 'stale_version', 'تغيّر التقرير أثناء قراءة المصدر؛ حدّث الصفحة.');
  const raw = safeJsonParse(rawRow.payload_json, {}) || {}, sections = (raw.sections || []).map(section => ({...section}));
  const index = sections.findIndex(section => section.computed && [data.sourceRef, `import:${data.sourceRef}`].includes(section.sourceRef));
  if (index < 0) throw new WisaaError(422, 'report_not_linked_to_import', 'لا يوجد قسم محسوب مرتبط بهذا الاستيراد في التقرير.');
  const allGraded = [...data.supportStudents.map(s => ({...s, group: 'support', status: 'graded'})), ...data.averageStudents.map(s => ({...s, group: 'average', status: 'graded'})), ...data.excellenceStudents.map(s => ({...s, group: 'excellence', status: 'graded'}))];
  const snapshots = [...allGraded, ...data.nonGradedStudents.map(s => ({...s, score: null, percent: null, group: null}))];
  const metrics = extractDeterministicMetrics(data.cohortSummary, data.supportStudents.length, data.excellenceStudents.length, {averageCount: data.averageStudents.length, allGraded});
  sections[index] = {...sections[index], sourceType, sourceVersion: data.sourceVersion,
    body: [...formatCohortMetricsLines(metrics, {sourceLabel: INTERVENTION_SOURCE_TYPES[sourceType], sourceRef: data.sourceRef, avgCount: data.averageStudents.length}),
      'هذه أحدث لقطة لنتائج المصدر. تبقى درجات القياس القبلي المحفوظة في الخطة سجلًا تاريخيًا مستقلًا؛ تحديث التقرير لا يبدّلها ولا يغيّر نتيجة قياس بعدي محفوظة.'].join('\n')};
  const otherSources = await inspectReportSources(db, actor, sections.filter((_, i) => i !== index));
  const stillStale = otherSources.stale;
  const history = Array.isArray(raw.revisionHistory) ? raw.revisionHistory.slice(-14) : [];
  history.push({version: report.version, at: report.updatedAt, by: report.lastEditedBy, title: report.title, facts: report.facts, sections: report.sections});
  const trace = buildStudentTraceTable(snapshots), otherTables = (raw.computedTables || []).filter(table => table.caption !== 'سجل نتائج الطلاب المفصل (مقفل من مصدر البيانات)');
  const facts = /^(?:تم إنشاء التقرير والخطة المرتبطة|حُدّثت مؤشرات هذا التقرير تلقائيًا)/.test(raw.facts || '')
    ? formatCohortFactsText(`حُدّثت مؤشرات هذا التقرير تلقائيًا من لقطة «${INTERVENTION_SOURCE_TYPES[sourceType]}» بالمرجع (${data.sourceRef}).`, metrics, metrics.supportCount, metrics.averageCount, metrics.excellenceCount) : raw.facts;
  const payloadJson = fitReportPayloadJson({...raw, facts, sections, computedTables: trace ? [trace, ...otherTables] : otherTables, lastEditedBy: actor.teacherId, revisionHistory: history});
  const nextStatus = ['approved_internal', 'finalized_personal'].includes(report.approvalStatus) ? 'not_submitted' : report.approvalStatus;
  const response = {reportId: report.id, previousVersion: report.version, version: report.version + 1, approvedVersionPreserved: report.approvedVersion, approvalStatus: nextStatus, sourceVersion: data.sourceVersion, impactFlagged: stillStale, metrics};
  const committed = await commitGuardedOperation(db, actor, {
    operationId, kind: 'import_report_refresh', inputHash, now: ts, result: {response, transactionOwner: newId('irr')},
    guardSql: `(${source.guard.sql}) AND EXISTS (SELECT 1 FROM wisaa_reports WHERE id=? AND scope_id=? AND version=? AND approval_status=? AND payload_json=? AND impact_flagged=?) AND (${otherSources.guard.sql})`,
    guardBindings: [...source.guard.bindings, report.id, actor.scopeId, report.version, report.approvalStatus, rawRow.payload_json, rawRow.impact_flagged, ...otherSources.guard.bindings],
    staleCode: 'stale_version', staleMessage: 'تغيّر المصدر أو التقرير أثناء إعادة الحساب؛ حدّث الصفحة وأعد المحاولة.',
    completionGuard: {sql: 'EXISTS (SELECT 1 FROM wisaa_reports WHERE id=? AND scope_id=? AND version=? AND payload_json=?)', bindings: [report.id, actor.scopeId, response.version, payloadJson]},
    statements: guard => [
      db.prepare(`UPDATE wisaa_reports SET payload_json=?,content_status='draft',approval_status=?,impact_flagged=?,version=version+1,updated_at=? WHERE id=? AND scope_id=? AND ${guard.sql}`)
        .bind(payloadJson, nextStatus, stillStale ? 1 : 0, ts, report.id, actor.scopeId, ...guard.bindings),
      db.prepare(`INSERT INTO wisaa_report_events (id,report_id,scope_id,actor_id,action,from_status,to_status,version,reason,at)
        SELECT ?,?,?,?,'source_refreshed',?,?,?,?,? WHERE ${guard.sql}`).bind(newId('evt'), report.id, actor.scopeId, actor.teacherId, report.approvalStatus, nextStatus, response.version, `تحديث مؤشرات ${data.sourceRef} مع حفظ النسخ المعتمدة والقياس القبلي التاريخي للخطة.`, ts, ...guard.bindings),
    ],
  });
  return {...committed.result.response, operation: {operationId: body.operationId, state: 'completed', replayed: committed.replayed}};
}

const VARIANT_AR_LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];
const VARIANT_LATIN_MAP = { a: 0, b: 1, c: 2, d: 3, 'أ': 0, 'ا': 0, 'ب': 1, 'ج': 2, 'د': 3 };

export function resolveAssessmentVariant(forms, requested) {
  if (!Array.isArray(forms) || !forms.length) return null;
  if (requested === undefined || requested === null || String(requested).trim() === '') return { form: forms[0], index: 0 };
  const raw = String(requested).trim();
  const byExact = forms.findIndex(f => f.formCode === raw || f.formId === raw);
  if (byExact >= 0) return { form: forms[byExact], index: byExact };
  const stripped = raw.replace(/^FORM[-_\s]*/i, '').trim().toLowerCase();
  if (/^\d+$/.test(stripped)) {
    const idx = Number(stripped);
    if (idx >= 0 && idx < forms.length) return { form: forms[idx], index: idx };
  }
  if (Object.hasOwn(VARIANT_LATIN_MAP, stripped) && VARIANT_LATIN_MAP[stripped] < forms.length) {
    const idx = VARIANT_LATIN_MAP[stripped];
    return { form: forms[idx], index: idx };
  }
  const bySuffix = forms.findIndex(f => String(f.formCode || '').replace(/^FORM[-_\s]*/i, '').trim().toLowerCase() === stripped);
  if (bySuffix >= 0) return { form: forms[bySuffix], index: bySuffix };
  return null;
}

function formatAnswerKeyDisplay(item, ak) {
  if (ak?.correctSlotLetter && Array.isArray(ak.correctOptionText) && ak.correctOptionText.length) {
    return `${ak.correctSlotLetter} (${ak.correctOptionText.join('، ')})`;
  }
  if (ak?.correctSlotLetter) return String(ak.correctSlotLetter);
  if (item?.correctSlotLetter && Array.isArray(item.correctOptionText) && item.correctOptionText.length) {
    return `${item.correctSlotLetter} (${item.correctOptionText.join('، ')})`;
  }
  if (Array.isArray(item?.acceptedAnswers) && item.acceptedAnswers.length) {
    return item.acceptedAnswers.join(' / ');
  }
  const val = ak?.answerKey ?? item?.answerKey;
  if (val === null || val === undefined || val === '') return 'تصحيح يدوي وفق سلم التقدير';
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

/**
 * UX-A: Pairs a specific student assessment variant (أ/ب/ج/د) directly with its exact matching
 * teacher answer key (verified by shared `formCode` + `formId` + `version`) before download.
 * Supports `part`: `'meta'` (JSON pairing preview), `'student'` (key-free student DOCX),
 * `'key'` (matching teacher key DOCX), or `'zip'` (paired student + key + pairing manifest).
 */
export async function buildAssessmentVariantPack(db, actor, assessmentId, { form, part = 'meta', schoolName = '', includeExplain = true, includeKey, printOpts = {}, request = null, env = null } = {}) {
  const row = await requireOwnedAssessment(db, actor, assessmentId);
  const formsData = await readAssessment(db,row);
  const policy = safeJsonParse(row.policy_json, {}) || {};
  const wantKey = includeKey !== undefined ? Boolean(includeKey) : (policy.includeKey !== false);
  if (!wantKey && part === 'key') {
    throw new WisaaError(422, 'key_excluded_by_request', 'تم تعطيل إرفاق نموذج الإجابة في هذا الطلب (includeKey: false).');
  }
  const forms = Array.isArray(formsData.forms) ? formsData.forms : [];
  if (!forms.length) {
    throw new WisaaError(422, 'assessment_has_no_forms', 'الاختبار لا يحتوي على نماذج محفوظة.');
  }

  const version = Number(row.version) || 1;
  const cleanSchool = clip(schoolName, 120);
  const resolved = resolveAssessmentVariant(forms, form);
  if (!resolved) {
    throw new WisaaError(404, 'variant_not_found', `النموذج المطلوب (${clip(form, 40)}) غير موجود في هذا الاختبار.`);
  }
  const { form: targetForm, index: variantIndex } = resolved;
  const formItems = Array.isArray(targetForm.items) ? targetForm.items : [];
  const keyList = Array.isArray(targetForm.answerKey) ? targetForm.answerKey : [];
  const keyByQid = new Map(keyList.map(k => [String(k.questionId), k]));
  const maxPoints = computeFormMaxPoints(targetForm);
  const variantLetter = VARIANT_AR_LETTERS[variantIndex] || String(variantIndex + 1);
  const variantSlug = `form-${['a', 'b', 'c', 'd', 'e', 'f'][variantIndex] || (variantIndex + 1)}`;

  const keySummary = formItems.map((it, idx) => {
    const ak = keyByQid.get(String(it.questionId)) || null;
    return {
      slot: it.slot ?? (idx + 1),
      questionId: it.questionId,
      type: it.type,
      points: round2(Number(it.points ?? 1)),
      skillId: it.skillId || null,
      displayKey: formatAnswerKeyDisplay(it, ak),
      explanation: includeExplain && it.explanation ? clip(it.explanation, 500) : null,
    };
  });

  const meta = {
    assessmentId: row.id,
    title: row.title,
    version,
    variantIndex,
    variantLetter,
    formCode: targetForm.formCode,
    formId: targetForm.formId,
    questionCount: formItems.length,
    maxPoints,
    includeKey: wantKey,
    teacherKeyExcluded: !wantKey,
    pairedVerified: true,
    variants: forms.map((f, idx) => ({
      index: idx,
      letter: VARIANT_AR_LETTERS[idx] || String(idx + 1),
      formCode: f.formCode,
      formId: f.formId,
      questionCount: Array.isArray(f.items) ? f.items.length : 0,
      maxPoints: computeFormMaxPoints(f),
    })),
    keySummary: wantKey ? keySummary : [],
  };

  if (part === 'meta') return { meta };

  const issuedAt = new Date(Number(row.updated_at || Date.now())).toISOString().slice(0, 10);
  const asmDuration = Number(policy.durationMinutes || formsData.durationMinutes || 0);
  const fontChoice = request && env && (!printOpts.font || printOpts.font === 'default')
    ? (await examPrintFontStatus(request,env)).portableDefault : printOpts.font;
  const resolvedPrint = normalizeSaudiPrintOpts({
    ...(printOpts || {}),font:fontChoice,
    hdr: printOpts?.hdr || 'saudi',
    schoolName: cleanSchool || printOpts?.schoolName || '',
    explain: includeExplain,
    total: maxPoints,
  }, { defaultHdr: 'saudi', duration: asmDuration > 0 ? `${asmDuration} دقيقة` : '٤٥ دقيقة' });

  const studentQuestions = formItems.map(rawIt => {
    const safeIt = stripQuestionForStudent(rawIt);
    return {
      ...safeIt,
      q: clip(safeIt.stem, 800),
      o: Array.isArray(safeIt.options) ? safeIt.options.map(opt => clip(opt.text, 300)) : [],
      passage: safeIt.passage ? clip(safeIt.passage, 2000) : '',
    };
  });
  const keyQuestions = formItems.map((it, idx) => {
    const ak = keyByQid.get(String(it.questionId)) || null;
    const sum = keySummary[idx];
    return {
      ...it,
      q: clip(it.stem, 800),
      o: Array.isArray(it.options) ? it.options.map(opt => clip(opt.text, 300)) : [],
      answerKey: ak?.answerKey ?? ak?.correctOptionText ?? sum?.displayKey ?? it.answerKey,
      e: includeExplain ? (sum?.explanation || '') : '',
      s: it.skillId || '',
    };
  });

  const explicitLtr = printOpts?.isLtr;
  const isLtr = resolvedPrint.isLtr !== undefined
    ? Boolean(resolvedPrint.isLtr)
    : (explicitLtr !== undefined && explicitLtr !== null && explicitLtr !== '')
      ? (explicitLtr === true || explicitLtr === '1' || explicitLtr === 1 || explicitLtr === 'true')
      : isEnglishModel({
          id: row.id,
          subject: resolvedPrint.subject || row.subject || '',
          title: row.title || '',
          questions: studentQuestions,
        });
  const svgByPath = request && env
    ? await fetchLocalSvgAssets([{ questions: studentQuestions }], request, env)
    : null;
  const printAssets = request && env ? await fetchExamPrintAssets(resolvedPrint, request, env) : {};

  const buildStudentBytes = () => buildExamSheetDocx({
    ...printAssets,
    title: row.title,
    metaLine: [cleanSchool || null, `الإصدار v${version}`].filter(Boolean).join(' · '),
    modelId: targetForm.formId,
    forms: [{ label: variantLetter, questions: studentQuestions }],
    opts: { ...resolvedPrint, isLtr, variant: variantIndex },
    svgByPath,
    footerNote: `ورقة الطالب — نموذج ${targetForm.formCode} — أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي`,
    brandLogoSvg: WISAA_MONO_PRINT_SVG,
  });

  const buildKeyBytes = () => buildExamKeyDocx({
    ...printAssets,
    title: row.title,
    metaLine: [cleanSchool || null, `نموذج ${targetForm.formCode}`, `الإصدار v${version}`].filter(Boolean).join(' · '),
    modelId: targetForm.formId,
    forms: [{ label: variantLetter, questions: keyQuestions }],
    opts: { ...resolvedPrint, isLtr, explain: includeExplain, variant: variantIndex },
    svgByPath,
    footerNote: `نموذج إجابة خاص بالمعلم — نموذج ${targetForm.formCode} — أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي`,
    brandLogoSvg: WISAA_MONO_PRINT_SVG,
  });

  if (part === 'student') {
    return {
      bytes: buildStudentBytes(),
      mime: DOCX_MIME,
      filename: `wisaa-${row.id.slice(-8)}-${variantSlug}-student.docx`,
      meta,
    };
  }
  if (part === 'key') {
    return {
      bytes: buildKeyBytes(),
      mime: DOCX_MIME,
      filename: `wisaa-${row.id.slice(-8)}-${variantSlug}-key.docx`,
      meta,
    };
  }
  if (part === 'zip') {
    const studentName = `01-student-${variantSlug}.docx`;
    const keyName = wantKey ? `02-teacher-key-${variantSlug}.docx` : null;
    const manifest = {
      schema: 'wisaa.variant_pairing.v1',
      assessmentId: row.id,
      title: row.title,
      version,
      formCode: targetForm.formCode,
      formId: targetForm.formId,
      questionCount: formItems.length,
      maxPoints,
      includeKey: wantKey,
      containsAnswerKeys: wantKey,
      pairedVerified: true,
      studentFile: studentName,
      keyFile: keyName,
      keySummary: wantKey ? keySummary : [],
    };
    const zipItems = [{ name: studentName, content: buildStudentBytes() }];
    if (wantKey && keyName) zipItems.push({ name: keyName, content: buildKeyBytes() });
    zipItems.push({ name: 'variant-pairing-manifest.json', content: new TextEncoder().encode(JSON.stringify(manifest, null, 2)) });
    const zipBytes = buildZip(zipItems);
    return {
      bytes: zipBytes,
      mime: 'application/zip',
      filename: `wisaa-${row.id.slice(-8)}-${variantSlug}-paired-pack.zip`,
      meta,
    };
  }
  throw new WisaaError(400, 'invalid_variant_part', 'قيمة part يجب أن تكون meta أو student أو key أو zip.');
}

/**
 * Extracts launch-ready live session MCQ / True-False questions from a saved assessment
 * owned by `actor` (enforcing full scope + owner isolation via `requireOwnedAssessment`).
 */
export async function extractAssessmentLivePayload(db, actor, assessmentId, { title = '', maxQuestions = 20 } = {}) {
  const row = await requireOwnedAssessment(db, actor, assessmentId);
  const formsData = await readAssessment(db,row);
  const forms = Array.isArray(formsData.forms) ? formsData.forms : [];
  if (!forms.length) {
    throw new WisaaError(422, 'assessment_has_no_forms', 'الاختبار لا يحتوي على نماذج محفوظة.');
  }
  const targetForm = forms[0];
  const formItems = Array.isArray(targetForm.items) ? targetForm.items : [];
  const keyList = Array.isArray(targetForm.answerKey) ? targetForm.answerKey : [];
  const keyByQid = new Map(keyList.map(k => [String(k.questionId), k]));
  const letterMap = { 'أ': 0, 'ا': 0, 'إ': 0, 'آ': 0, a: 0, 'ب': 1, b: 1, 'ج': 2, c: 2, 'د': 3, d: 3, 'هـ': 4, 'ه': 4, e: 4, 'و': 5, f: 5 };
  const cap = Math.max(1, Math.min(30, Number(maxQuestions) || 20));
  const questions = [];

  for (const it of formItems) {
    if (questions.length >= cap) break;
    const ak = keyByQid.get(String(it.questionId)) || null;
    let rawOpts = Array.isArray(it.options) && it.options.length >= 2 ? it.options.slice(0, 6) : null;
    if (!rawOpts && String(it.type || '') === 'true_false') {
      rawOpts = [{ id: 'true', text: 'صواب' }, { id: 'false', text: 'خطأ' }];
    }
    if (!rawOpts) continue;

    const opts = rawOpts.map(o => clip(typeof o === 'object' ? (o.text ?? o.label ?? '') : String(o), 200)).filter(Boolean);
    if (opts.length < 2) continue;

    let ansIdx = -1;
    const slotLtr = String(ak?.correctSlotLetter || it?.correctSlotLetter || '').trim().toLowerCase();
    if (slotLtr && Object.prototype.hasOwnProperty.call(letterMap, slotLtr) && letterMap[slotLtr] < opts.length) {
      ansIdx = letterMap[slotLtr];
    }
    if (ansIdx < 0) {
      const optTexts = Array.isArray(ak?.correctOptionText) ? ak.correctOptionText : Array.isArray(it?.correctOptionText) ? it.correctOptionText : [];
      for (const ct of optTexts) {
        const hit = opts.findIndex(o => o.trim() === String(ct || '').trim());
        if (hit >= 0) { ansIdx = hit; break; }
      }
    }
    if (ansIdx < 0) {
      const rawKey = ak?.answerKey ?? it?.answerKey;
      const ks = String(rawKey ?? '').trim();
      if (ks) {
        const byId = rawOpts.findIndex(o => typeof o === 'object' && String(o.id || '').trim() === ks);
        if (byId >= 0) ansIdx = byId;
        else {
          const byText = opts.findIndex(o => o.trim() === ks);
          if (byText >= 0) ansIdx = byText;
          else {
            const kLow = ks.replace(/^[\(\[]+|[\)\]\.\-:\s]+$/g, '').toLowerCase();
            if (Object.prototype.hasOwnProperty.call(letterMap, kLow) && letterMap[kLow] < opts.length) ansIdx = letterMap[kLow];
            else if (String(it.type || '') === 'true_false') {
              ansIdx = /^(false|f|0|خطأ|خاطئة|لا)$/i.test(kLow) ? 1 : 0;
            }
          }
        }
      }
    }
    if (ansIdx < 0 || ansIdx >= opts.length) continue;
    questions.push({
      stem: clip(it.stem || '', 400),
      options: opts,
      answer: ansIdx,
    });
  }

  if (!questions.length) {
    throw new WisaaError(422, 'assessment_no_mcq', 'لا توجد أسئلة خيارات متعددة أو صواب وخطأ جاهزة للإطلاق الحي في هذا الاختبار.');
  }
  return {
    title: clip(title || row.title || 'جلسة صفية حية', 120),
    questions,
  };
}

/**
 * Records a render/export job in `wisaa_render_jobs` with a distinct `renderJobId`
 * pointing to an immutable `contentVersionId` (rendering/format never mutates content).
 */
export async function recordRenderJob(db, actor, body, now = Date.now()) {
  if (!isPlainObject(body)) throw new WisaaError(400, 'invalid_request', 'بيانات مهمة التصدير غير صالحة.');
  await ensureV6Tables(db);
  const contentVersionId = clip(body.contentVersionId || body.assessmentId, 120);
  if (!contentVersionId) throw new WisaaError(400, 'content_version_id_required', 'معرّف إصدار المحتوى (contentVersionId) مطلوب.');
  const template = clip(body.template, 60) || 'official';
  const format = clip(body.format, 30) || 'docx';
  const beneficiary = clip(body.beneficiary, 40) || 'student';
  const lang = clip(body.lang, 16) || 'ar';
  const settings = isPlainObject(body.settings) ? body.settings : {};
  const settingsJson = JSON.stringify({ownerId:actor.teacherId,settings});
  if (settingsJson.length > 32000) throw new WisaaError(413, 'settings_too_large', 'حجم إعدادات التصدير يتجاوز الحد المسموح.');
  const sha256 = body.sha256 ? clip(body.sha256, 128) : null;
  const renderJobId = newId('rj');
  const ts = safeNow(now);

  await db.prepare(
    `INSERT INTO wisaa_render_jobs
     (render_job_id, scope_id, content_version_id, template, format, beneficiary, lang, settings_json, sha256, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`
  ).bind(renderJobId, actor.scopeId, contentVersionId, template, format, beneficiary, lang, settingsJson, sha256, ts).run();

  return {
    renderJobId,
    scopeId: actor.scopeId,
    contentVersionId,
    template,
    format,
    beneficiary,
    lang,
    settings,
    sha256,
    createdAt: ts,
  };
}

export async function listRenderJobs(db, actor, { contentVersionId, limit = 50 } = {}) {
  await ensureV6Tables(db);
  const where = ['scope_id=?',"json_extract(settings_json,'$.ownerId')=?"];
  const vals = [actor.scopeId,actor.teacherId];
  const cv = clip(contentVersionId, 120);
  if (cv) { where.push('content_version_id=?'); vals.push(cv); }
  const cap = Math.max(1, Math.min(200, Math.trunc(Number(limit)) || 50));
  vals.push(cap);
  const { results } = await db.prepare(
    `SELECT * FROM wisaa_render_jobs WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT ?`
  ).bind(...vals).all();
  return (results || []).map(r => ({
    renderJobId: r.render_job_id,
    scopeId: r.scope_id,
    contentVersionId: r.content_version_id,
    template: r.template,
    format: r.format,
    beneficiary: r.beneficiary,
    lang: r.lang,
    settings: safeJsonParse(r.settings_json, {})?.settings || {},
    sha256: r.sha256,
    createdAt: Number(r.created_at),
  }));
}

/**
 * Composite-key external result ingestion (`schoolScope + channel + externalFormId + responseId + contentVersionId + studentId`):
 * - Missing `responseId` (or `studentId`) -> `needsHumanMatching: true` (never guessed/inserted)
 * - Identical replay (same payloadHash) -> `noop_identical_replay` (0 duplicates)
 * - Older/stale import (`sourceUpdatedAt <= existing.source_updated_at`) -> `ignored_stale_older_import` (never overwrites newer score)
 * - Newer update (`sourceUpdatedAt > existing.source_updated_at`) -> `updated_audited_revision` (in-place update + audit trail)
 */
// External item responses use immutable question/option IDs. A position in one
// shuffle is not evidence about a different form. An imported total carries no
// skill attribution and cannot overrule a pending manual grade.
function evaluateExternalAnswers(assessment, input, requestedCode) {
  if (!assessment) return null;
  const forms=safeJsonParse(assessment.forms_json,{})?.forms || [];
  const code=clip(requestedCode,60);
  const form=code ? forms.find(f=>f.formCode===code || f.formId===code) : (forms.length===1 ? forms[0] : null);
  const answers=input.answers ?? input.responses;
  const supplied=answers!==undefined && answers!==null;
  if ((code || supplied) && !form) throw new WisaaError(422,'external_form_required','حدّد النموذج الصحيح للاستجابة قبل ربطها بالاختبار.');
  const policy=buildGradingPolicy(safeJsonParse(assessment.policy_json,{}) || {});
  if (!supplied) {
    const pending = ['grading','pending','pending_manual'].includes(input.attendanceStatus || input.status || input.scoreStatus) ||
      Number(input.pendingManualCount)>0 || input.gradingComplete===false || input.pendingManual===true;
    const hasManual = (form ? [form] : forms).some(f=>f.items.some(it=>gradeResponse(it,null,policy).gradingMode==='manual'));
    if (!pending && !hasManual) return null;
    if (!form || !hasManual) throw new WisaaError(422,'external_grading_pending','لم يكتمل التصحيح. حدّد النموذج واستورد إجابات الأسئلة قبل اعتماد النتيجة.');
  }
  if (supplied && !isPlainObject(answers) && !Array.isArray(answers)) throw new WisaaError(422,'external_answers_invalid','مطلوب معرّف السؤال والإجابة لكل بند.');
  const byId=new Map(form.items.map(it=>[String(it.questionId),it]));
  const active=Object.create(null);
  const entries=Array.isArray(answers) ? answers : Object.entries(answers || {}).map(([questionId,response])=>({questionId,response}));
  for (const entry of entries) {
    const id=String(entry?.questionId ?? '');
    const item=byId.get(id);
    if (!item || Object.hasOwn(active,id)) throw new WisaaError(422,'external_unknown_question','معرّف سؤال مكرر أو غير موجود في نسخة النموذج.');
    if (entry.questionVersion!=null && String(entry.questionVersion)!==String(item.questionVersion || '1.0')) {
      throw new WisaaError(422,'external_question_version','إصدار السؤال لا يطابق نسخة النموذج.');
    }
    const value=entry.response ?? entry.answer ?? null;
    if (Array.isArray(item.options) && item.options.length && value!=null && value!=='') {
      const choices=Array.isArray(value) ? value : [value];
      const ids=new Set(item.options.map(o=>String(o.id)));
      if ((Array.isArray(value) && item.type!=='multi_select') || new Set(choices.map(String)).size!==choices.length ||
        choices.some(v=>!['string','number'].includes(typeof v) || !ids.has(String(v)))) {
        throw new WisaaError(422,'external_unknown_choice','معرّف البديل لا يتبع السؤال المحدد.');
      }
    }
    active[id]=value;
  }
  if (supplied && form.items.some(it=>!Object.hasOwn(active,String(it.questionId)))) {
    throw new WisaaError(422,'external_incomplete_answers','أكمل ربط جميع الأسئلة. عيّن قيمة فارغة صراحةً للسؤال المتروك.');
  }
  const scored=scoreFormItems(form.items,active,policy);
  const pending=scored.pendingManualCount;
  return {formCode:form.formCode,formId:form.formId,assessmentVersion:Number(assessment.version)||1,
    responses:active,items:scored.internalItems,attendanceStatus:pending?'grading':'graded',
    summary:{autoGradedPoints:scored.autoEarned,autoGradedMaxPoints:scored.autoMaxPoints,autoItemCount:scored.autoItemCount,
      pendingManualCount:pending,pendingManualMaxPoints:scored.pendingManualMaxPoints,totalMaxPoints:scored.totalMaxPoints,
      finalEarned:pending?null:scored.autoEarned}};
}

export async function ingestExternalResults(db, actor, body, now = Date.now()) {
  if (!isPlainObject(body)) throw new WisaaError(400, 'invalid_request', 'بيانات استيراد النتائج الخارجية غير صالحة.');
  await ensureV6Tables(db);
  const ts = safeNow(now);
  const schoolScope = actor.scopeId;
  if (Array.isArray(body.rows) && body.rows.length>500) throw new WisaaError(413,'external_too_many_rows','قسّم النتائج إلى دفعات من ٥٠٠ صف كحد أقصى. لم تُسجّل أي نتيجة.');
  const rowsInput = Array.isArray(body.rows) ? body.rows : [body];
  if (!rowsInput.length) throw new WisaaError(400, 'rows_required', 'أرسل سجل نتيجة خارجي واحدًا على الأقل.');

  const assessmentCache = new Map();
  const loadAsm = async asmId => {
    const clean = clip(asmId, 80);
    if (!clean) return null;
    if (!assessmentCache.has(clean)) assessmentCache.set(clean, await requireOwnedAssessment(db, actor, clean));
    return assessmentCache.get(clean);
  };

  const results = [];
  const needsHumanMatching = [];
  const counts = { inserted: 0, noop: 0, updated: 0, staleIgnored: 0, needsHumanMatching: 0 };

  for (let i = 0; i < rowsInput.length; i++) {
    const item = rowsInput[i];
    if (!isPlainObject(item)) {
      const rec = { index: i, status: 'needs_human_matching', needsHumanMatching: true, reason: 'invalid_row' };
      results.push(rec); needsHumanMatching.push(rec); counts.needsHumanMatching++;
      continue;
    }
    const channel = clip(item.channel || body.channel, 40);
    const externalFormId = clip(item.externalFormId || body.externalFormId, 120);
    const responseId = clip(item.responseId, 120);
    const studentId = clip(item.studentId || item.studentRef, 120);
    const studentName = clip(item.studentName || item.name || studentId, 120) || 'طالب خارجي';
    const asmId = clip(item.assessmentId || body.assessmentId, 80);
    const asmRow = asmId ? await loadAsm(asmId) : null;
    const explicitContentVer = clip(item.contentVersionId || body.contentVersionId, 120);
    const contentVersionId = explicitContentVer || (asmRow ? `${asmRow.id}:v${Number(asmRow.version) || 1}` : '');

    if (!channel || !externalFormId) {
      throw new WisaaError(400, 'external_channel_and_form_required', 'القناة الخارجية ومعرّف النموذج الخارجي (channel, externalFormId) مطلوبان.');
    }
    if (!responseId) {
      const rec = {
        index: i, status: 'needs_human_matching', needsHumanMatching: true, reason: 'missing_response_id',
        studentId: studentId || null, studentName,
        messageAr: 'ينقص السجل معرّف الاستجابة الخارجي (responseId)؛ أُحيل للمطابقة البشرية ولم يُسجل تلقائيًا.',
      };
      results.push(rec); needsHumanMatching.push(rec); counts.needsHumanMatching++;
      continue;
    }
    if (!studentId) {
      const rec = {
        index: i, status: 'needs_human_matching', needsHumanMatching: true, reason: 'missing_student_id',
        responseId, studentName,
        messageAr: 'ينقص السجل معرّف الطالب (studentId)؛ أُحيل للمطابقة البشرية ولم يُسجل تلقائيًا.',
      };
      results.push(rec); needsHumanMatching.push(rec); counts.needsHumanMatching++;
      continue;
    }
    if (!contentVersionId) {
      throw new WisaaError(400, 'content_version_id_required', 'معرّف إصدار المحتوى (contentVersionId) مطلوب.');
    }
    if (asmRow && explicitContentVer) {
      const currentVerTag = `${asmRow.id}:v${Number(asmRow.version) || 1}`;
      const currentHashTag = computeAssessmentContentVersionId(await readAssessment(db,asmRow));
      if (explicitContentVer !== currentVerTag && explicitContentVer !== currentHashTag) {
        const rec = {
          index: i, status: 'rejected_version_mismatch', needsHumanMatching: true, reason: 'assessment_version_mismatch',
          responseId, studentId, studentName, incomingContentVersionId: explicitContentVer, expectedContentVersionId: currentVerTag,
          messageAr: `رد يعود لإصدار مختلف (${explicitContentVer}) ولا يطابق الإصدار الحالي للاختبار (${currentVerTag})؛ مُنع إسناده تلقائيًا.`,
        };
        results.push(rec); needsHumanMatching.push(rec); counts.needsHumanMatching++;
        continue;
      }
    }

    const rawScore = item.score ?? item.earned;
    const rawStr = rawScore !== undefined && rawScore !== null ? normalizeArabicDigits(String(rawScore).trim()).replace(/٫/g, '.') : '';
    const fracMatch = /^([+-]?\d+(?:\.\d+)?)\s*\/\s*([+-]?\d+(?:\.\d+)?)$/.exec(rawStr);
    const explicitMaxRaw = item.maxPoints ?? item.maxScore ?? body.maxPoints;
    let score = fracMatch
      ? Number(fracMatch[1])
      : (rawStr !== '' ? Number(rawStr) : null);
    const fracMax = fracMatch ? Number(fracMatch[2]) : null;
    if (fracMatch && (!Number.isFinite(fracMax) || fracMax <= 0)) {
      throw new WisaaError(422, 'invalid_external_max_points', `مقام الدرجة الكسرية (${fracMatch[2]}) غير صالح؛ يجب أن يكون أكبر من الصفر.`);
    }
    const hasExplicitMax = explicitMaxRaw !== undefined && explicitMaxRaw !== null && String(explicitMaxRaw).trim() !== '';
    const explicitMaxNum = hasExplicitMax ? Number(normalizeArabicDigits(explicitMaxRaw)) : null;
    if (hasExplicitMax && (!Number.isFinite(explicitMaxNum) || explicitMaxNum <= 0)) {
      throw new WisaaError(422, 'invalid_external_max_points', `الدرجة العظمى (${explicitMaxRaw}) غير صالحة؛ يجب أن تكون أكبر من الصفر.`);
    }
    if (fracMax !== null && explicitMaxNum !== null && fracMax !== explicitMaxNum) {
      throw new WisaaError(422, 'external_max_points_mismatch', `مقام الدرجة الكسرية (${fracMax}) لا يطابق الدرجة العظمى المتوقعة (${explicitMaxNum}).`);
    }
    let maxPoints = fracMax !== null ? fracMax : (explicitMaxNum !== null ? explicitMaxNum : 10);
    if (score !== null && (!Number.isFinite(score) || score < 0 || score > maxPoints)) {
      throw new WisaaError(422, 'invalid_external_score', `الدرجة (${rawScore}) خارج النطاق (0..${maxPoints}).`);
    }

    const graded=evaluateExternalAnswers(asmRow,item,item.formCode || body.formCode);
    const pending=graded?.summary.pendingManualCount || 0;
    if (graded) {
      if ((hasExplicitMax || fracMax!==null) && maxPoints!==graded.summary.totalMaxPoints)
        throw new WisaaError(422,'external_model_max_mismatch','الدرجة العظمى تختلف عن نسخة النموذج.');
      if (!pending && score!==null && score!==graded.summary.finalEarned)
        throw new WisaaError(422,'external_score_mismatch','المجموع الوارد لا يطابق تصحيح إجابات النموذج.');
      maxPoints=graded.summary.totalMaxPoints;
      score=graded.summary.autoGradedMaxPoints>0?graded.summary.autoGradedPoints:null;
    }
    const sourcePayload = graded || {formCode:clip(item.formCode,60) || 'EXT',items:[],
      attendanceStatus:score===null?'unrecorded':'graded',summary:{
        autoGradedPoints:score,autoGradedMaxPoints:maxPoints,autoItemCount:score===null?0:1,
        pendingManualCount:0,pendingManualMaxPoints:0,totalMaxPoints:maxPoints,finalEarned:score,
      }};
    const rawUpd = item.sourceUpdatedAt ?? item.updatedAt ?? body.sourceUpdatedAt;
    const parsedUpd = typeof rawUpd === 'number' ? rawUpd : (typeof rawUpd === 'string' && rawUpd.trim() ? (Number.isFinite(Number(rawUpd)) ? Number(rawUpd) : Date.parse(rawUpd)) : ts);
    const sourceUpdatedAt = Number.isFinite(parsedUpd) && parsedUpd > 0 ? Math.trunc(parsedUpd) : ts;

    const payloadHash = await sha256Hex(JSON.stringify({
      contentVersionId,
      studentId: normalizeArabicDigits(studentId).trim().toLowerCase(),
      score,
      maxPoints,
      answers: item.answers ?? item.responses ?? null,
      ...(graded ? {formCode:graded.formCode,pending} : {}),
      attendanceStatus: item.attendanceStatus ?? null,
    }));
    const compositeKey = `${schoolScope}|${channel}|${externalFormId}|${responseId}|${contentVersionId}|${studentId}`;

    const existing = await db.prepare(
      `SELECT * FROM wisaa_external_result_links
       WHERE school_scope=? AND channel=? AND external_form_id=? AND response_id=?`
    ).bind(schoolScope, channel, externalFormId, responseId).first();

    if (existing) {
      if (existing.content_version_id!==contentVersionId || existing.student_id!==studentId)
        throw new WisaaError(409,'external_identity_conflict','الاستجابة مرتبطة بطالب أو إصدار آخر. راجع المطابقة قبل الحفظ.');
      if (existing.payload_hash === payloadHash) {
        counts.noop++;
        results.push({
          index: i, status: 'noop_identical_replay', action: 'noop', replayed: true,
          submissionId: existing.submission_id, sourceUpdatedAt: Number(existing.source_updated_at),
          compositeKey, needsHumanMatching: false,
        });
        continue;
      }
      if (sourceUpdatedAt <= Number(existing.source_updated_at)) {
        counts.staleIgnored++;
        results.push({
          index: i, status: 'ignored_stale_older_import', action: 'ignored_stale', staleIgnored: true, overwritten: false,
          submissionId: existing.submission_id,
          existingSourceUpdatedAt: Number(existing.source_updated_at),
          incomingSourceUpdatedAt: sourceUpdatedAt,
          compositeKey, needsHumanMatching: false,
          messageAr: 'تجاهل الاستيراد الأقدم؛ لا تكتب نسخة أقدم فوق درجة أحدث.',
        });
        continue;
      }

      // Newer update -> audited revision in place
      let auditEntry = {
        type: 'external_revision',
        actorId: actor.teacherId,
        by: actor.teacherId,
        timestamp: ts,
        at: ts,
        channel,
        externalFormId,
        responseId,
        contentVersionId,
        oldScore: null,
        newScore: score,
        previousSourceUpdatedAt: Number(existing.source_updated_at),
        sourceUpdatedAt,
        reason: clip(item.reason || body.reason, 300) || 'تحديث نتيجة خارجية أحدث',
      };

      if (asmRow) {
        const subRow = await db.prepare(
          'SELECT * FROM wisaa_assessment_submissions WHERE id=? AND assessment_id=? AND scope_id=?'
        ).bind(existing.submission_id, asmRow.id, schoolScope).first();
        if (subRow) {
          const prevPayload = safeJsonParse(subRow.answers_json, {}) || {};
          auditEntry.oldScore = subRow.earned !== null && subRow.earned !== undefined ? Number(subRow.earned) : null;
          if (!Array.isArray(prevPayload.auditTrail)) prevPayload.auditTrail = [];
          prevPayload.auditTrail.push(auditEntry);
          prevPayload.externalSource = { channel, externalFormId, responseId, contentVersionId, sourceUpdatedAt, payloadHash };
          if (prevPayload.items?.length && !graded) throw new WisaaError(409,'external_items_missing','لا يمكن استبدال إجابات محفوظة بمجموع فقط.');
          if (prevPayload.items?.some(i=>i.status==='graded_manual')) throw new WisaaError(409,'external_has_manual_grade','هناك تصحيح بشري محفوظ. راجعه قبل إعادة الاستيراد.');
          Object.assign(prevPayload,sourcePayload);
          await db.prepare(
            `UPDATE wisaa_assessment_submissions SET student_name=?, student_ref=?, answers_json=?, earned=?, max_points=?, pending_manual=?, form_code=?, submitted_at=?
             WHERE id=? AND assessment_id=? AND scope_id=?`
          ).bind(studentName, studentId, JSON.stringify(prevPayload), score, maxPoints, pending, sourcePayload.formCode, sourceUpdatedAt, subRow.id, asmRow.id, schoolScope).run();
          await flagImpactedReportsForAssessment(db, actor, asmRow.id, `تحديث نتيجة خارجية (${channel}:${responseId})`, ts);
        }
      }

      await db.prepare(
        `UPDATE wisaa_external_result_links
         SET content_version_id=?, student_id=?, source_updated_at=?, payload_hash=?
         WHERE school_scope=? AND channel=? AND external_form_id=? AND response_id=?`
      ).bind(contentVersionId, studentId, sourceUpdatedAt, payloadHash, schoolScope, channel, externalFormId, responseId).run();

      counts.updated++;
      results.push({
        index: i, status: 'updated_audited_revision', action: 'updated', revised: true,
        submissionId: existing.submission_id, previousSourceUpdatedAt: Number(existing.source_updated_at),
        sourceUpdatedAt, auditEntry, compositeKey, needsHumanMatching: false,
      });
      continue;
    }

    // Fresh insert
    const submissionId = newId(asmRow ? 'sub' : 'extsub');
    const insert=[];
    if (asmRow) {
      const persistedPayload = {
        submissionKind: `external_${channel}`,
        externalSource: {channel,externalFormId,responseId,contentVersionId,sourceUpdatedAt,payloadHash},
        ...sourcePayload,
        auditTrail: [{
          type: 'external_ingest',
          actorId: actor.teacherId,
          by: actor.teacherId,
          timestamp: ts,
          at: ts,
          oldScore: null,
          newScore: score,
          reason: 'استيراد نتيجة خارجية',
        }],
      };
      insert.push(db.prepare(
        `INSERT INTO wisaa_assessment_submissions
         (id, assessment_id, scope_id, student_name, student_ref, form_code, answers_json, earned, max_points, pending_manual, submitted_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`
      ).bind(submissionId, asmRow.id, schoolScope, studentName, studentId, persistedPayload.formCode, JSON.stringify(persistedPayload), score, maxPoints, pending, sourceUpdatedAt));
    }

    insert.push(db.prepare(
      `INSERT INTO wisaa_external_result_links
       (school_scope, channel, external_form_id, response_id, content_version_id, student_id, submission_id, source_updated_at, payload_hash)
       VALUES (?,?,?,?,?,?,?,?,?)`
    ).bind(schoolScope, channel, externalFormId, responseId, contentVersionId, studentId, submissionId, sourceUpdatedAt, payloadHash));
    await db.batch(insert);

    counts.inserted++;
    results.push({
      index: i, status: 'inserted', action: 'inserted', replayed: false,
      submissionId, sourceUpdatedAt, compositeKey, needsHumanMatching: false,
    });
  }

  return {
    schoolScope,
    counts,
    needsHumanMatchingCount: needsHumanMatching.length,
    needsHumanMatching,
    results,
  };
}

// ---------- Human SME Assessment Accreditation with Automatic Edit Invalidation ----------
const SME_ROLES = new Set([
  'curriculum_specialist', 'subject_supervisor', 'senior_teacher', 'department_head',
  'director', 'owner', 'teacher', 'sme_reviewer',
]);
const SME_DECISIONS = new Set(['approved', 'needs_revision', 'rejected']);
const SME_CHECK_KEYS = ['scientificAccuracy', 'curriculumAlignment', 'languageIntegrity', 'distractorQuality'];

export function computeAssessmentContentVersionId(formsData) {
  const forms = Array.isArray(formsData?.forms) ? formsData.forms : (Array.isArray(formsData) ? formsData : []);
  const canon = JSON.stringify(forms.map(f => ({
    c: String(f?.formCode || f?.label || ''),
    items: (Array.isArray(f?.items) ? f.items : (Array.isArray(f?.questions) ? f.questions : [])).map(it => ({
      id: String(it?.questionId || it?.id || ''),
      t: String(it?.type || 'mcq'),
      s: String(it?.stem ?? it?.q ?? '').trim(),
      o: Array.isArray(it?.options) ? it.options.map(o => (typeof o === 'object' ? String(o?.text ?? '') : String(o ?? ''))) : [],
      k: it?.answerKey ?? null,
      p: Number(it?.points ?? 1),
      r: Array.isArray(it?.rubric) ? it.rubric : null,
    })),
  })));
  let h1 = 0x811c9dc5, h2 = 0x9e3779b9;
  for (let i = 0; i < canon.length; i++) {
    const ch = canon.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  return `cv_asm_${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}_${canon.length.toString(36)}`;
}

export async function getAssessmentAccreditation(db, actor, assessmentId) {
  const row = await requireOwnedAssessment(db, actor, assessmentId);
  const formsData = await readAssessment(db,row);
  const currentContentVersionId = computeAssessmentContentVersionId(formsData);
  const op = await db.prepare(
    'SELECT result_json, updated_at FROM wisaa_operations WHERE scope_id=? AND operation_id=? AND kind=?'
  ).bind(actor.scopeId, `sme_asm:${row.id}`, 'sme_assessment_accreditation').first();
  const rec = safeJsonParse(op?.result_json, null);
  if (!rec) {
    return {
      assessmentId: row.id,
      assessmentVersion: Number(row.version) || 1,
      currentContentVersionId,
      accredited: false,
      status: 'pending_human_review',
      invalidatedOnEdit: false,
      record: null,
      honestNoticeAr: 'لم يُعتمد هذا الاختبار بشريًا بعد؛ يلزم مراجعة واعتماد مختص بشري بتوقيع الدور والتاريخ والإصدار.',
    };
  }
  const versionMismatch = Boolean(rec.contentVersionId && rec.contentVersionId !== currentContentVersionId);
  const invalidatedOnEdit = Boolean(rec.invalidatedOnEdit || versionMismatch);
  const accredited = rec.decision === 'approved' && !invalidatedOnEdit;
  return {
    assessmentId: row.id,
    assessmentVersion: Number(row.version) || 1,
    currentContentVersionId,
    accreditedContentVersionId: rec.contentVersionId || null,
    accredited,
    status: invalidatedOnEdit ? 'invalidated_needs_rereview' : rec.decision,
    invalidatedOnEdit,
    ...(invalidatedOnEdit ? {
      invalidationReason: rec.invalidationReason || 'content_modified_since_review',
      invalidationReasonAr: rec.invalidationReasonAr || 'تغيّر محتوى الاختبار بعد الاعتماد؛ أُلغي الاعتماد تلقائيًا حتى إعادة المراجعة البشرية.',
    } : {}),
    record: {...rec, accreditationValid: accredited, invalidatedOnEdit},
  };
}

export async function accreditSavedAssessment(db, actor, assessmentId, body, now = Date.now()) {
  if (!isPlainObject(body)) throw new WisaaError(400, 'invalid_request', 'بيانات الاعتماد غير صالحة.');
  const ts = safeNow(now);
  const row = await requireOwnedAssessment(db, actor, assessmentId);
  const decision = clip(body.decision, 32).toLowerCase();
  if (!SME_DECISIONS.has(decision)) {
    throw new WisaaError(422, 'invalid_decision', 'قرار التحكيم يجب أن يكون: approved أو needs_revision أو rejected.');
  }
  const reviewerRole = clip(body.reviewerRole || actor.role || 'sme_reviewer', 40).toLowerCase();
  if (!SME_ROLES.has(reviewerRole)) {
    throw new WisaaError(422, 'invalid_reviewer_role', 'دور المحكّم البشري غير معتمد.');
  }
  const rawChecklist = isPlainObject(body.checklist) ? body.checklist : {};
  const checklist = {};
  let checkedCount = 0;
  for (const k of SME_CHECK_KEYS) {
    checklist[k] = rawChecklist[k] === true;
    if (checklist[k]) checkedCount += 1;
  }
  if (decision === 'approved' && checkedCount !== SME_CHECK_KEYS.length) {
    throw new WisaaError(422, 'checklist_incomplete', 'يلزم استيفاء جميع معايير التحكيم الأربعة (٤/٤) قبل منح الاعتماد البشري.');
  }
  const note = clip(body.note, 1000);
  if ((decision === 'needs_revision' || decision === 'rejected') && note.length < 10) {
    throw new WisaaError(422, 'note_too_short', 'اكتب سبب القرار أو التعديلات المطلوبة (١٠ أحرف على الأقل).');
  }
  const formsData = await readAssessment(db,row);
  const contentVersionId = computeAssessmentContentVersionId(formsData);
  const reviewedAt = new Date(ts).toISOString();
  const reviewerName = clip(actor.name, 100) || `محكّم ${clip(actor.teacherId, 16)}`;
  const reviewerSpecialty = clip(body.reviewerSpecialty || body.specialty, 120) || 'مختص مناهج / معلم محكّم';
  const signatureHash = await sha256Hex(JSON.stringify({
    v: 1, assessmentId: row.id, contentVersionId, decision, reviewerId: actor.teacherId, reviewerRole, reviewedAt, checklist, note,
  }));

  const record = {
    assessmentId: row.id,
    assessmentVersion: Number(row.version) || 1,
    contentVersionId,
    decision,
    accreditationValid: decision === 'approved',
    invalidatedOnEdit: false,
    reviewerId: actor.teacherId,
    reviewerName,
    reviewerRole,
    reviewerSpecialty,
    reviewedAt,
    reviewedAtMs: ts,
    checklist,
    checkedCount,
    note,
    signatureHash,
  };
  const json = JSON.stringify(record);
  const opId = `sme_asm:${row.id}`;
  const auditId = `sme_asm_aud:${row.id}:${ts}:${newId('a').slice(-6)}`;
  await db.batch([
    db.prepare(
      `INSERT INTO wisaa_operations (scope_id, operation_id, owner_id, kind, input_hash, status, provider, result_json, last_error, created_at, updated_at)
       VALUES (?,?,?,'sme_assessment_accreditation',?,'completed','human_sme_v1',?,NULL,?,?)
       ON CONFLICT(scope_id, operation_id) DO UPDATE SET owner_id=excluded.owner_id, input_hash=excluded.input_hash, result_json=excluded.result_json, updated_at=excluded.updated_at`
    ).bind(actor.scopeId, opId, actor.teacherId, signatureHash, json, ts, ts),
    db.prepare(
      `INSERT INTO wisaa_operations (scope_id, operation_id, owner_id, kind, input_hash, status, provider, result_json, last_error, created_at, updated_at)
       VALUES (?,?,?,'sme_assessment_accreditation_audit',?,'completed','human_sme_v1',?,NULL,?,?)`
    ).bind(actor.scopeId, auditId, actor.teacherId, signatureHash, json, ts, ts),
  ]);
  return {
    ok: true,
    accredited: decision === 'approved',
    contentVersionId,
    record,
    messageAr: decision === 'approved'
      ? 'تم تسجيل الاعتماد البشري المرتبط بإصدار المحتوى الحالي؛ وأي تعديل لاحق سيلغي الاعتماد تلقائيًا حتى إعادة المراجعة.'
      : 'تم توثيق قرار المراجعة البشرية في سجل التدقيق.',
  };
}

// ---------- Stage 6 SHARE-01 / SHARE-02: Student Share URL Guard, Revocation/Expiry & Bundle Index ----------
const QR_FORBIDDEN_PARAM_RE = /(?:^|[?&#/])(answerkey|answer_key|correctoption|correct_option|correctindex|withkey|with_key|keyonly|key_only|teacherkey|teacher_key|showkey|show_key|includekey|include_key|modelanswer|model_answer|solution|rubric|email|phone|mobile|nationalid|national_id|studentname|student_name|studentid|student_id|csrf|session|secret|password|token|key|part=key)(?:[=&/]|$)/i;
const LOCAL_OR_PRIVATE_HOST_RE = /^(?:localhost|.*\.localhost|0\.0\.0\.0|127\.\d{1,3}\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|169\.254\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|.*\.local|.*\.internal|.*\.test)$/i;
const TEACHER_ONLY_PATH_RE = /^\/(?:wisaa\/(?:studio|admin|reports|grading|school|tools|analytics)|api\/wisaa\/(?:assessments\/[^/]+\/(?:submissions|rekey|variant-pack)|reports|forms))/i;

function safeDecodeSharePart(v) {
  let out = String(v ?? '');
  for (let i = 0; i < 2; i++) {
    try {
      const dec = decodeURIComponent(out);
      if (dec === out) break;
      out = dec;
    } catch { break; }
  }
  return out;
}

function isPrivateOrLocalHostname(rawHost) {
  const host = String(rawHost || '').trim().toLowerCase();
  if (!host) return true;
  if (LOCAL_OR_PRIVATE_HOST_RE.test(host)) return true;
  const h = host.replace(/^\[|\]$/g, '');
  if (h === '::1' || h === '::' || /^(?:0+:){1,7}0*1?$/.test(h)) return true;
  if (/^fe[89ab][0-9a-f]:/.test(h) || /^f[cd][0-9a-f]{2}:/.test(h)) return true;
  if (h.startsWith('::ffff:')) {
    const tail = h.slice(7);
    if (LOCAL_OR_PRIVATE_HOST_RE.test(tail)) return true;
    const hexPair = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(tail);
    if (hexPair) {
      const hi = parseInt(hexPair[1], 16);
      const a = (hi >>> 8) & 0xff, b = hi & 0xff;
      if (a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return true;
    }
  }
  return false;
}

export function validateShareUrlForStudents(rawUrl, {
  audience = 'student',
  requireSavedCode = true,
  savedStatus = 'assigned',
  assessmentId = null,
  revokedAt = null,
  expiresAt = null,
  now = Date.now(),
} = {}) {
  const s = String(rawUrl ?? '').trim();
  const ts = safeNow(now);
  if (!s || s.length > 2000 || /^\s*(?:javascript|data|vbscript|file|blob):/i.test(s)) {
    return { allowed: false, code: 'invalid_url', isLocalPreview: false, messageAr: 'الرابط غير صالح للمشاركة.' };
  }
  if (QR_FORBIDDEN_PARAM_RE.test(s) || QR_FORBIDDEN_PARAM_RE.test(safeDecodeSharePart(s))) {
    return { allowed: false, code: 'forbidden_key_or_pii_in_qr', isLocalPreview: false, messageAr: 'مُنع إنشاء QR أو رابط يحتوي على مفاتيح إجابة أو بيانات شخصية.' };
  }
  let u;
  try { u = new URL(s); } catch {
    return { allowed: false, code: 'invalid_url', isLocalPreview: false, messageAr: 'صيغة الرابط غير صالحة.' };
  }
  if (u.username || u.password) {
    return { allowed: false, code: 'forbidden_key_or_pii_in_qr', isLocalPreview: false, messageAr: 'يُمنع تضمين بيانات دخول في رابط المشاركة.' };
  }
  const decodedHash = safeDecodeSharePart(u.hash || '');
  if (decodedHash && (QR_FORBIDDEN_PARAM_RE.test(decodedHash) || /@/.test(decodedHash))) {
    return { allowed: false, code: 'forbidden_key_or_pii_in_qr', isLocalPreview: false, messageAr: 'يُمنع تضمين مفاتيح إجابة أو بيانات شخصية في جزء الرابط (#).' };
  }
  for (const [k, v] of u.searchParams.entries()) {
    const dk = safeDecodeSharePart(k), dv = safeDecodeSharePart(v);
    if (QR_FORBIDDEN_PARAM_RE.test(`${dk}=${dv}`) || /@/.test(dv)) {
      return { allowed: false, code: 'forbidden_key_or_pii_in_qr', isLocalPreview: false, messageAr: 'يُمنع تضمين بريد إلكتروني أو بيانات شخصية أو مفاتيح في رمز QR.' };
    }
  }
  if ((audience === 'student' || audience === 'colleague') && TEACHER_ONLY_PATH_RE.test(u.pathname)) {
    return { allowed: false, code: 'teacher_link_in_student_channel', isLocalPreview: false, messageAr: 'رابط المعلم أو الإدارة مفصول تمامًا ولا يُشارك في قناة الطالب أو الزميل.' };
  }
  if (audience === 'student') {
    if (requireSavedCode && (!assessmentId && savedStatus !== 'assigned')) {
      return { allowed: false, code: 'unsaved_exam_blocked', isLocalPreview: false, messageAr: 'احفظ نسخة اختبار صالحة ومسندة أولًا قبل إظهار رمز QR أو رابط الطالب.' };
    }
    if (savedStatus && savedStatus !== 'assigned') {
      return { allowed: false, code: savedStatus === 'draft' ? 'unsaved_exam_blocked' : 'share_link_closed', isLocalPreview: false, messageAr: savedStatus === 'draft' ? 'الاختبار ما زال مسودة؛ أسنده للطلاب أولًا.' : 'أُغلق هذا الاختبار ولا يمكن مشاركة رابطه للطلاب.' };
    }
    if (revokedAt !== null && revokedAt !== undefined && Number(revokedAt) > 0 && ts >= Number(revokedAt)) {
      return { allowed: false, code: 'share_link_revoked', isLocalPreview: false, messageAr: 'أُلغي رابط هذا الاختبار ولم يعد قابلًا للمشاركة.' };
    }
    if (expiresAt !== null && expiresAt !== undefined && Number(expiresAt) > 0 && ts > Number(expiresAt)) {
      return { allowed: false, code: 'share_link_expired', isLocalPreview: false, messageAr: 'انتهت صلاحية رابط هذا الاختبار.' };
    }
    const isExamPath = /^\/wisaa\/exam\/?$/i.test(u.pathname);
    const code = (u.searchParams.get('code') || '').trim();
    if (isExamPath && requireSavedCode && !/^[A-Za-z0-9]{6,16}$/.test(code)) {
      return { allowed: false, code: 'missing_saved_share_code', isLocalPreview: false, messageAr: 'لا يوجد رمز اختبار محفوظ صالح في الرابط؛ احفظ الاختبار أولًا قبل إظهار QR.' };
    }
    if (!isExamPath && !/^\/wisaa\/live\/join\/?$/i.test(u.pathname)) {
      return { allowed: false, code: 'invalid_student_destination', isLocalPreview: false, messageAr: 'رابط الطالب محصور بمسار الاختبار أو الانضمام الحي فقط.' };
    }
  } else if (audience === 'colleague') {
    if (/^\/wisaa\/exam(?:\/|$)/i.test(u.pathname)) {
      return { allowed: false, code: 'student_link_in_colleague_channel', isLocalPreview: false, messageAr: 'رابط الزميل (قالب نظيف) مفصول عن رابط دخول الطالب.' };
    }
  }
  const isLocal = isPrivateOrLocalHostname(u.hostname) || u.protocol !== 'https:';
  if (isLocal) {
    return {
      allowed: false,
      code: 'local_or_unreachable_origin',
      isLocalPreview: true,
      url: u.toString(),
      messageAr: 'معاينة محلية / خاصة فقط (عنوان محلي أو غير آمن HTTPS غير قابل للوصول من أجهزة الطلاب) — أُوقف إنشاء QR ونسخ رابط الطلاب؛ انشر على نطاق HTTPS مأذون أولًا دون إنشاء نفق عام.',
    };
  }
  return { allowed: true, code: 'ok', isLocalPreview: false, url: u.toString(), audience };
}

/**
 * Updates an owned saved assessment's sharing lifecycle: revoke, close, assign/publish,
 * set/clear expiration (`expiresAt`), or rotate `share_code` (invalidating the old link immediately).
 */
export async function updateAssessmentShareState(db, actor, assessmentId, body, now = Date.now()) {
  if (!isPlainObject(body)) throw new WisaaError(400, 'invalid_request', 'بيانات تحديث حالة المشاركة غير صالحة.');
  const row = await requireOwnedAssessment(db, actor, assessmentId);
  const ts = safeNow(now);
  const policy = safeJsonParse(row.policy_json, {}) || {};
  const action = clip(body.action, 32).toLowerCase();
  let nextStatus = row.status;
  let nextCode = row.share_code;

  if (action === 'revoke') {
    nextStatus = 'closed';
    policy.revokedAt = ts;
    policy.revokeReason = clip(body.reason, 240) || 'إلغاء المشاركة من المعلم';
  } else if (action === 'close') {
    nextStatus = 'closed';
  } else if (action === 'assign' || action === 'publish') {
    nextStatus = 'assigned';
    delete policy.revokedAt;
    delete policy.revokeReason;
  } else if (action === 'rotate_code') {
    nextCode = await uniqueShareCode(db);
  } else if (body.status && VALID_ASSESSMENT_STATUSES.has(body.status)) {
    nextStatus = body.status;
    if (nextStatus === 'assigned') delete policy.revokedAt;
  }

  if (nextStatus==='assigned'&&policy.practiceOnly) throw new WisaaError(422,'practice_only','المادة التدريبية غير معتمدة للإسناد.');
  if (body.rotateShareCode === true && nextCode === row.share_code) {
    nextCode = await uniqueShareCode(db);
  }
  if (body.expiresAt !== undefined) {
    if (body.expiresAt === null || body.expiresAt === '') {
      delete policy.expiresAt;
    } else {
      const exp = Number(body.expiresAt);
      if (!Number.isFinite(exp) || exp <= 0) throw new WisaaError(422, 'invalid_expires_at', 'تاريخ انتهاء صلاحية الرابط غير صالح.');
      policy.expiresAt = Math.trunc(exp);
    }
  }

  await db.prepare(
    'UPDATE wisaa_saved_assessments SET status=?, share_code=?, policy_json=?, updated_at=? WHERE id=? AND scope_id=?'
  ).bind(nextStatus, nextCode, JSON.stringify(policy), ts, row.id, actor.scopeId).run();

  return {
    id: row.id,
    status: nextStatus,
    shareCode: nextCode,
    previousShareCode: nextCode !== row.share_code ? row.share_code : null,
    expiresAt: policy.expiresAt ?? null,
    revokedAt: policy.revokedAt ?? null,
    shareActive: nextStatus === 'assigned' && !policy.revokedAt && (!policy.expiresAt || ts <= Number(policy.expiresAt)),
    updatedAt: ts,
  };
}

/**
 * SHARE-02: Builds a privacy-verified share bundle index (invitation, poster metadata,
 * validated student/colleague links, student Word/PDF references, form codes, zero keys/PII).
 */
export function buildShareBundleIndex(assessment, { origin = '', now = Date.now() } = {}) {
  if (!isPlainObject(assessment)) throw new WisaaError(400, 'invalid_assessment', 'بيانات الاختبار مطلوبة لبناء فهرس حزمة المشاركة.');
  const ts = safeNow(now);
  const title = clip(assessment.title, 200) || 'اختبار وِساع';
  const shareCode = clip(assessment.shareCode, 32);
  const forms = Array.isArray(assessment.forms) ? assessment.forms : (Array.isArray(assessment.formsSummary) ? assessment.formsSummary : []);
  const cleanOrigin = String(origin || '').replace(/\/+$/, '');
  const rawStudentUrl = shareCode && cleanOrigin ? `${cleanOrigin}/wisaa/exam?code=${encodeURIComponent(shareCode)}` : '';
  const rawColleagueUrl = cleanOrigin ? `${cleanOrigin}/wisaa/create?prompt=${encodeURIComponent(title)}` : '';
  const studentCheck = rawStudentUrl
    ? validateShareUrlForStudents(rawStudentUrl, {
        audience: 'student',
        requireSavedCode: true,
        savedStatus: assessment.status || 'draft',
        assessmentId: assessment.id || null,
        revokedAt: assessment.revokedAt ?? assessment.policy?.revokedAt ?? null,
        expiresAt: assessment.expiresAt ?? assessment.policy?.expiresAt ?? null,
        now: ts,
      })
    : { allowed: false, code: 'unsaved_exam_blocked', isLocalPreview: false, messageAr: 'احفظ وأسند الاختبار أولًا قبل توليد رابط الطالب.' };
  const colleagueCheck = rawColleagueUrl
    ? validateShareUrlForStudents(rawColleagueUrl, { audience: 'colleague', requireSavedCode: false, now: ts })
    : { allowed: false, code: 'invalid_url', isLocalPreview: false, messageAr: 'يلزم نطاق HTTPS صالح لمشاركة رابط القالب.' };

  const slug = ['a', 'b', 'c', 'd', 'e', 'f'];
  const indexEntries = forms.map((f, i) => ({
    index: i + 1,
    formCode: f.formCode || `FORM-${i + 1}`,
    formId: f.formId || null,
    questionCount: Number(f.questionCount ?? (Array.isArray(f.items) ? f.items.length : 0)),
    totalPoints: f.totalPoints ?? null,
    studentDocxRef: `01-student-form-${slug[i] || (i + 1)}.docx`,
    studentPdfRef: `01-student-form-${slug[i] || (i + 1)}.pdf`,
    teacherKeyExcludedFromStudentBundle: true,
  }));

  const inviteTextAr = studentCheck.allowed
    ? `دعوة دخول الاختبار الإلكتروني للطلاب\n${title}\nالمدة: ${assessment.durationMinutes || 30} دقيقة\nرمز الدخول: ${shareCode}\nالرابط: ${studentCheck.url}\n(محمي: لا يتضمن مفاتيح إجابة أو بيانات شخصية)`
    : null;

  return Object.freeze({
    schemaVersion: 'wisaa-share-bundle-index-v1',
    assessmentId: assessment.id || null,
    version: Number(assessment.version) || 1,
    title,
    status: assessment.status || 'draft',
    generatedAt: new Date(ts).toISOString(),
    containsAnswerKeys: false,
    containsPii: false,
    channels: Object.freeze({
      student: Object.freeze({
        audience: 'student',
        allowed: studentCheck.allowed,
        code: studentCheck.code,
        isLocalPreview: Boolean(studentCheck.isLocalPreview),
        shareCode: studentCheck.allowed ? shareCode : null,
        url: studentCheck.allowed ? studentCheck.url : null,
        qrPayload: studentCheck.allowed ? studentCheck.url : null,
        inviteTextAr,
        posterFormats: studentCheck.allowed ? ['9:16', '1:1'] : [],
        warningAr: studentCheck.allowed ? null : studentCheck.messageAr,
      }),
      colleague: Object.freeze({
        audience: 'colleague',
        allowed: colleagueCheck.allowed,
        code: colleagueCheck.code,
        url: colleagueCheck.allowed ? colleagueCheck.url : null,
        qrPayload: colleagueCheck.allowed ? colleagueCheck.url : null,
        cleanTemplateNoticeAr: 'قالب نظيف للزملاء بدون بيانات المدرسة أو أسماء الطلاب أو مفاتيح الإجابة.',
      }),
    }),
    index: Object.freeze(indexEntries),
    teacherKeyPolicyAr: 'مفاتيح الإجابة للمعلم مفصولة تمامًا ومستبعدة من حزمة المشاركة وبطاقات الطلاب.',
  });
}
