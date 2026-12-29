// Feature: Human SME Review & Sign-Off Workbench (/wisaa/review).
// Pure ESM for Cloudflare Workers (zero node:* imports).
// Absolute integrity: humanApprovedItems starts at 0 until a real authenticated human
// reviewer submits a signed decision via POST /api/wisaa/review/decision.
// Strict key isolation: public /summary NEVER returns answer keys (c), explanations (e),
// stems, or options. /queue and /export.json require signed-in teacher auth (401 for guests).
// /decision requires strict teacher write auth via helpers.teacher(true) (Origin + CSRF + session).
import reviewCss from './review.css?raw';
import reviewJs from './review-client.js?raw';
import {
  MODELS, GRADES, SUBJECTS, EXAM_TYPE_AR, TERM_AR, DEFAULT_SEMESTER_INDEX, semesterInfo,
  fullItem, passageById, itemKind, normImgUrl, sourceLabelFor, normAr,
  OFFLOADED_V8_KEYS, preloadAllOffloadedPacks, getCachedOffloadedModels,
} from './catalog-lib.mjs';
import {matchesMultiTokenArabic} from './wisaa-search-engine.mjs';
import {sha256Hex} from './wisaa-http.mjs';
import {renderReviewPage} from './review-pages.mjs';

const CSS = 'text/css; charset=utf-8';
const JS = 'application/javascript; charset=utf-8';
const NO_STORE = {'Cache-Control': 'no-store'};

export const SME_SCOPE_ID = 'sme_reviews';
export const SME_REVIEW_KIND = 'sme_item_review';
export const SME_AUDIT_KIND = 'sme_item_review_audit';
export const SME_PROVIDER = 'human_sme_v1';

export const ALLOWED_DECISIONS = Object.freeze(['approved', 'needs_revision', 'rejected']);
export const ALLOWED_STATUS_FILTERS = Object.freeze(['all', 'pending', 'approved', 'needs_revision', 'rejected', 'invalidated_needs_rereview']);
export const ALLOWED_REVIEWER_ROLES = Object.freeze([
  'curriculum_specialist', 'subject_supervisor', 'senior_teacher', 'department_head',
  'director', 'owner', 'teacher', 'sme_reviewer',
]);
export const MIN_REVISION_NOTE_LEN = 10;

// Pure deterministic content fingerprint for automatic invalidation whenever an item changes after review.
export function computeItemContentVersionId(it) {
  if (!it || typeof it !== 'object') return 'cv_item_empty';
  const canon = JSON.stringify({
    q: String(it.q ?? it.stem ?? '').trim(),
    o: Array.isArray(it.o) ? it.o.map(x => String(x ?? '').trim()) : (Array.isArray(it.options) ? it.options.map(x => String(typeof x === 'object' ? (x.text ?? '') : x).trim()) : []),
    c: Number.isInteger(it.c) ? it.c : (it.answerKey ?? null),
    e: String(it.e ?? it.explanation ?? '').trim(),
    s: String(it.s ?? it.skillId ?? '').trim(),
    h: String(it.h ?? it.hint ?? '').trim(),
    p: String(it.p ?? it.passageId ?? '').trim(),
    img: String(it.img ?? it.media?.src ?? '').trim(),
  });
  let h1 = 0x811c9dc5, h2 = 0x9e3779b9;
  for (let i = 0; i < canon.length; i++) {
    const ch = canon.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  return `cv_item_${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}_${canon.length.toString(36)}`;
}

export function evaluateSmeAccreditationState(item, reviewRec) {
  const currentContentVersionId = computeItemContentVersionId(item);
  if (!reviewRec) {
    return {
      status: 'pending',
      accreditationValid: false,
      invalidatedOnEdit: false,
      currentContentVersionId,
      accreditedContentVersionId: null,
      reviewedAt: null,
      reviewerRole: null,
    };
  }
  const hasVer = Boolean(reviewRec.contentVersionId);
  const invalidatedOnEdit = hasVer && reviewRec.contentVersionId !== currentContentVersionId;
  const accreditationValid = reviewRec.decision === 'approved' && !invalidatedOnEdit;
  return {
    status: invalidatedOnEdit ? 'invalidated_needs_rereview' : reviewRec.decision,
    accreditationValid,
    invalidatedOnEdit,
    currentContentVersionId,
    accreditedContentVersionId: reviewRec.contentVersionId || null,
    reviewedAt: reviewRec.reviewedAt || reviewRec.decidedAtIso || null,
    reviewerRole: reviewRec.reviewerRole || null,
    ...(invalidatedOnEdit ? {invalidationReason: 'content_modified_since_review', invalidationReasonAr: 'تغيّر محتوى السؤال بعد المراجعة؛ أُلغي الاعتماد البشري تلقائيًا حتى إعادة التحكيم.'} : {}),
  };
}

export const SME_RUBRIC_CRITERIA = Object.freeze([
  {
    key: 'scientificAccuracy',
    titleAr: 'الدقة العلمية والرياضية',
    descAr: 'صحة المعلومة العلمية والحسابات وتطابق الإجابة الصحيحة والشرح دون أي خطأ أو التباس.',
  },
  {
    key: 'curriculumAlignment',
    titleAr: 'المواءمة لنواتج التعلم',
    descAr: 'ارتباط السؤال بالمهارة والصف أو مجال الاختبار المستهدف ومناسبته للمرحلة الدراسية.',
  },
  {
    key: 'languageIntegrity',
    titleAr: 'سلامة اللغة والإملاء',
    descAr: 'وضوح الصياغة وسلامة الإملاء والنحو وخلو النص من الرموز الشاذة أو الركاكة.',
  },
  {
    key: 'distractorQuality',
    titleAr: 'جودة المشتتات وخلوّها من اللبس',
    descAr: 'منطقية البدائل وتوازنها وتفرّد الإجابة الصحيحة دون تلميح واضح أو ازدواجية.',
  },
]);

export const REVIEW_TRACKS = Object.freeze([
  {id: 'qudrat', ar: 'القدرات العامة (كمي ولفظي)', shortAr: 'القدرات العامة', tone: 'sky'},
  {id: 'tahsili', ar: 'التحصيلي العلمي والأدبي', shortAr: 'التحصيلي', tone: 'emerald'},
  {id: 'step', ar: 'كفايات الإنجليزية (STEP)', shortAr: 'STEP', tone: 'indigo'},
  {id: 'professional-license', ar: 'الرخصة المهنية — التربوي العام', shortAr: 'الرخصة المهنية', tone: 'rose'},
  {id: 'mawhiba', ar: 'مقياس موهبة للقدرات العقلية', shortAr: 'موهبة', tone: 'amber'},
  {id: 'general-ed', ar: 'التعليم العام (الصفوف الـ ١٢ والمسارات)', shortAr: 'التعليم العام', tone: 'teal'},
  {id: 'central-exams', ar: 'الاختبارات المركزية التدريبية', shortAr: 'الاختبارات المركزية', tone: 'sky'},
  {id: 'foundational', ar: 'التأسيس ومعالجة الفاقد', shortAr: 'التأسيس والفاقد', tone: 'amber'},
  {id: 'nafes', ar: 'تدريب نافس داخل وِساع', shortAr: 'تدريب نافس', tone: 'emerald'},
]);

const TRACK_META_MAP = new Map(REVIEW_TRACKS.map(t => [t.id, t]));

export const assets = {
  '/wisaa/review.css': {type: CSS, body: reviewCss},
  '/wisaa/review-client.js': {type: JS, body: reviewJs},
};

export function staticAsset(path) {
  return Object.hasOwn(assets, path) ? assets[path] : null;
}

const clip = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

function randomHex(byteLen = 8) {
  const bytes = crypto.getRandomValues(new Uint8Array(byteLen));
  return [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
}

function isAuthorizedSmeReviewer(actor, env = {}) {
  if (!actor) return false;
  if (actor.admin === true) return true;
  const email = String(actor.email || '').trim().toLowerCase();
  if (!email) return false;
  const adminList = String(env?.CLASSROOM_ADMIN_EMAIL || '').split(/[,\s]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
  if (adminList.includes(email)) return true;
  const smeList = String(env?.WISAA_SME_REVIEWERS || '').split(/[,\s]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
  if (smeList.includes(email)) return true;
  // Local QA fixture harness only (never enabled in real OAuth environments)
  if (env?.GOOGLE_CLIENT_ID === 'local-qa-only-no-google-client' && email === 'teacher-a@nafes-local.example.test') return true;
  return false;
}

function safeJsonParse(raw) {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const val = JSON.parse(raw);
    return val && typeof val === 'object' ? val : null;
  } catch {
    return null;
  }
}

// ---------- Memoized Catalog Index (embedded MODELS + hydrated V8 offloaded packs) ----------
let REVIEW_INDEX = null;
let REVIEW_INDEX_EXTRA = -1;
let OFFLOADED_INFLIGHT = null;

async function ensureReviewPacks(env) {
  if (getCachedOffloadedModels().length >= OFFLOADED_V8_KEYS.length * 4) return;
  if (!OFFLOADED_INFLIGHT) OFFLOADED_INFLIGHT = preloadAllOffloadedPacks(env).catch(() => []).finally(() => { OFFLOADED_INFLIGHT = null; });
  await OFFLOADED_INFLIGHT;
}

export function getReviewCatalogIndex() {
  const extra = getCachedOffloadedModels();
  if (REVIEW_INDEX && REVIEW_INDEX_EXTRA === extra.length) return REVIEW_INDEX;
  REVIEW_INDEX_EXTRA = extra.length;
  const itemMeta = new Map();
  const orderedItemIds = [];
  const modelsMeta = [];
  const trackOrder = REVIEW_TRACKS.map(t => t.id);
  const trackModelCounts = new Map(trackOrder.map(id => [id, 0]));
  const trackItemCounts = new Map(trackOrder.map(id => [id, 0]));
  const gradeCounts = new Map();
  const subjectCounts = new Map();
  let generalGradeItems = 0;

  for (const m of (extra.length ? [...MODELS, ...extra] : MODELS)) {
    if (!m || !Array.isArray(m.items)) continue;
    const track = m.track || 'nafes';
    if (!trackModelCounts.has(track)) {
      trackOrder.push(track);
      trackModelCounts.set(track, 0);
      trackItemCounts.set(track, 0);
    }
    const trackInfo = TRACK_META_MAP.get(track) || {id: track, ar: track, shortAr: track, tone: 'teal'};
    const validIds = [];
    for (let i = 0; i < m.items.length; i++) {
      const id = m.items[i];
      const it = fullItem(id);
      if (!it || !it.q || !Array.isArray(it.o) || it.o.length < 2) continue;
      validIds.push(id);
      if (itemMeta.has(id)) continue;
      const semInfo = semesterInfo(m, id, DEFAULT_SEMESTER_INDEX, it);
      const meta = {
        itemId: id,
        indexInModel: validIds.length,
        modelId: m.id,
        modelTitle: m.title || m.id,
        track,
        trackAr: trackInfo.ar,
        trackShortAr: trackInfo.shortAr,
        examType: m.examType || 'nafes',
        examTypeAr: EXAM_TYPE_AR[m.examType || 'nafes'] || '',
        term: m.term || 0,
        termAr: TERM_AR[m.term] || '',
        semester: semInfo.status === 'proven' ? semInfo.semester : null,
        semesterStatus: semInfo.status,
        semesterEdition: semInfo.edition || null,
        stage: m.stage || '',
        gradeId: m.gradeId || '',
        gradeAr: m.gradeAr || 'عام / متعدد المراحل',
        subject: m.subject || '',
        subjectAr: m.subjectAr || '',
        unitId: m.unitId || '',
        unitAr: m.unitAr || '',
        source: m.source || 'nafes_training_bank',
        sourceAr: sourceLabelFor(m),
      };
      itemMeta.set(id, meta);
      orderedItemIds.push(id);
      trackItemCounts.set(track, (trackItemCounts.get(track) || 0) + 1);
      if (meta.gradeId) gradeCounts.set(meta.gradeId, (gradeCounts.get(meta.gradeId) || 0) + 1);
      else generalGradeItems += 1;
      if (meta.subject) subjectCounts.set(meta.subject, (subjectCounts.get(meta.subject) || 0) + 1);
    }
    if (!validIds.length) continue;
    trackModelCounts.set(track, (trackModelCounts.get(track) || 0) + 1);
    modelsMeta.push({
      id: m.id,
      title: m.title || m.id,
      track,
      gradeId: m.gradeId || '',
      gradeAr: m.gradeAr || 'عام / متعدد المراحل',
      subject: m.subject || '',
      subjectAr: m.subjectAr || '',
      semester: m.semesterStatus === 'proven' ? m.semester : null,
      semesterStatus: m.semesterStatus || 'unknown',
      semesterEdition: m.semesterEdition || null,
      count: validIds.length,
    });
  }

  const grades = GRADES.map(g => ({
    id: g.id,
    stage: g.stage,
    ar: g.ar,
    itemCount: gradeCounts.get(g.id) || 0,
  })).filter(g => g.itemCount > 0);
  if (generalGradeItems > 0) {
    grades.push({id: 'general', stage: 'general', ar: 'مسارات قياس والتأسيس (بدون صف محدد)', itemCount: generalGradeItems});
  }

  const subjects = SUBJECTS.map(s => ({
    id: s.id,
    ar: s.ar,
    short: s.short,
    itemCount: subjectCounts.get(s.id) || 0,
  })).filter(s => s.itemCount > 0);

  REVIEW_INDEX = {
    itemMeta,
    orderedItemIds,
    modelsMeta,
    totalModels: modelsMeta.length,
    totalItems: orderedItemIds.length,
    trackOrder,
    trackModelCounts,
    trackItemCounts,
    grades,
    subjects,
  };
  return REVIEW_INDEX;
}

export function getReviewFacets() {
  const idx = getReviewCatalogIndex();
  return {
    tracks: idx.trackOrder.map(id => {
      const info = TRACK_META_MAP.get(id) || {id, ar: id, shortAr: id, tone: 'teal'};
      return {
        id,
        ar: info.ar,
        shortAr: info.shortAr,
        tone: info.tone,
        modelCount: idx.trackModelCounts.get(id) || 0,
        totalItems: idx.trackItemCounts.get(id) || 0,
      };
    }),
    grades: idx.grades,
    subjects: idx.subjects,
    models: idx.modelsMeta,
  };
}

// ---------- D1 Reads (Graceful fallback when D1 unavailable) ----------
export async function loadReviewStateFromDb(env) {
  const reviewsByItem = new Map();
  const auditRows = [];
  const historyCounts = new Map();

  if (!env?.DB || typeof env.DB.prepare !== 'function') {
    return {dbAvailable: false, reviewsByItem, auditRows, historyCounts};
  }

  try {
    const curRes = await env.DB.prepare(
      `SELECT operation_id, owner_id, input_hash, result_json, created_at, updated_at
       FROM wisaa_operations
       WHERE scope_id = ? AND kind = ?
       ORDER BY updated_at DESC`
    ).bind(SME_SCOPE_ID, SME_REVIEW_KIND).all();

    for (const row of (curRes?.results || [])) {
      const parsed = safeJsonParse(row.result_json);
      if (!parsed || !parsed.itemId || !ALLOWED_DECISIONS.includes(parsed.decision)) continue;
      const {reviewerEmail: _omitEmail, ...cleanParsed} = parsed;
      reviewsByItem.set(String(cleanParsed.itemId), {
        ...cleanParsed,
        signatureHash: cleanParsed.signatureHash || row.input_hash || '',
        createdAt: Number(row.created_at) || Number(cleanParsed.decidedAt) || 0,
        updatedAt: Number(row.updated_at) || Number(cleanParsed.decidedAt) || 0,
      });
    }

    const audRes = await env.DB.prepare(
      `SELECT operation_id, owner_id, input_hash, result_json, created_at
       FROM wisaa_operations
       WHERE scope_id = ? AND kind = ?
       ORDER BY created_at DESC`
    ).bind(SME_SCOPE_ID, SME_AUDIT_KIND).all();

    for (const row of (audRes?.results || [])) {
      const parsed = safeJsonParse(row.result_json);
      if (!parsed || !parsed.itemId || !ALLOWED_DECISIONS.includes(parsed.decision)) continue;
      const itemId = String(parsed.itemId);
      historyCounts.set(itemId, (historyCounts.get(itemId) || 0) + 1);
      auditRows.push({
        ...parsed,
        auditId: parsed.auditId || row.operation_id,
        signatureHash: parsed.signatureHash || row.input_hash || '',
        decidedAt: Number(parsed.decidedAt) || Number(row.created_at) || 0,
      });
    }

    return {dbAvailable: true, reviewsByItem, auditRows, historyCounts};
  } catch {
    return {dbAvailable: false, reviewsByItem: new Map(), auditRows: [], historyCounts: new Map()};
  }
}

// ---------- Pure Summary Computation (ZERO answer keys, ALWAYS honest 0 default) ----------
export function buildReviewSummary(reviewsByItem = new Map(), {dbAvailable = true, includeFacets = true, now = Date.now()} = {}) {
  const idx = getReviewCatalogIndex();
  const trackStats = new Map();
  for (const id of idx.trackOrder) {
    const info = TRACK_META_MAP.get(id) || {id, ar: id, shortAr: id, tone: 'teal'};
    trackStats.set(id, {
      id,
      ar: info.ar,
      shortAr: info.shortAr,
      tone: info.tone,
      modelCount: idx.trackModelCounts.get(id) || 0,
      totalItems: idx.trackItemCounts.get(id) || 0,
      approved: 0,
      needsRevision: 0,
      rejected: 0,
      pending: 0,
      approvalPct: 0,
    });
  }

  let approved = 0;
  let needsRevision = 0;
  let rejected = 0;
  let invalidated = 0;
  let latestDecisionAt = null;

  for (const [itemId, rec] of reviewsByItem.entries()) {
    const meta = idx.itemMeta.get(itemId);
    if (!meta || !rec) continue;
    const tk = trackStats.get(meta.track);
    const liveItem = fullItem(itemId);
    const evState = evaluateSmeAccreditationState(liveItem, rec);
    if (evState.invalidatedOnEdit) {
      invalidated += 1;
      if (tk) tk.invalidated = (tk.invalidated || 0) + 1;
    } else if (rec.decision === 'approved') {
      approved += 1;
      if (tk) tk.approved += 1;
    } else if (rec.decision === 'needs_revision') {
      needsRevision += 1;
      if (tk) tk.needsRevision += 1;
    } else if (rec.decision === 'rejected') {
      rejected += 1;
      if (tk) tk.rejected += 1;
    }
    const ts = Number(rec.decidedAt || rec.updatedAt || 0);
    if (ts > 0 && (latestDecisionAt === null || ts > latestDecisionAt)) {
      latestDecisionAt = ts;
    }
  }

  const totalItems = idx.totalItems;
  const reviewedItems = approved + needsRevision + rejected;
  const pending = Math.max(0, totalItems - reviewedItems);
  const pct = (part, whole) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);

  const tracks = [];
  for (const tk of trackStats.values()) {
    tk.invalidated = tk.invalidated || 0;
    tk.pending = Math.max(0, tk.totalItems - (tk.approved + tk.needsRevision + tk.rejected));
    tk.approvalPct = pct(tk.approved, tk.totalItems);
    tracks.push(tk);
  }

  const out = {
    ok: true,
    totalModels: idx.totalModels,
    totalItems,
    humanApprovedItems: approved,
    approved,
    needsRevision,
    rejected,
    invalidated,
    reviewedItems,
    pending,
    approvalPct: pct(approved, totalItems),
    reviewedPct: pct(reviewedItems, totalItems),
    dbAvailable: Boolean(dbAvailable),
    latestDecisionAt,
    generatedAt: new Date(now).toISOString(),
    invalidatesOnEdit: true,
    honestNoticeAr: 'تُحسب هذه الأرقام مباشرة من سجل قرارات المحكّمين البشريين الموقّعة في قاعدة البيانات؛ يبدأ رصيد الاعتماد البشري من (٠) ويُلغى الاعتماد تلقائيًا عند تعديل أي سؤال لحين إعادة التحكيم.',
    tracks,
  };
  if (includeFacets) {
    out.facets = {
      grades: idx.grades,
      subjects: idx.subjects,
      models: idx.modelsMeta,
    };
  }
  return out;
}

export async function computeReviewSummary(env, opts = {}) {
  await ensureReviewPacks(env);
  const state = await loadReviewStateFromDb(env);
  return buildReviewSummary(state.reviewsByItem, {
    dbAvailable: state.dbAvailable,
    includeFacets: opts.includeFacets !== false,
    now: opts.now || Date.now(),
  });
}

// ---------- Strict Decision Validation (Pure & Unit-Testable) ----------
export function validateReviewDecision(body, catalogIndex = getReviewCatalogIndex()) {
  if (!body || typeof body !== 'object') {
    return {ok: false, status: 400, code: 'invalid_payload', messageAr: 'بيانات القرار غير صالحة.'};
  }

  const itemId = clip(body.itemId, 140);
  if (!itemId) {
    return {ok: false, status: 400, code: 'item_id_required', messageAr: 'معرّف السؤال مطلوب.'};
  }

  const meta = catalogIndex.itemMeta.get(itemId);
  if (!meta) {
    return {ok: false, status: 404, code: 'item_not_found', messageAr: 'السؤال المطلوب غير موجود في بنك أسئلة وِساع.'};
  }

  const decision = clip(body.decision, 32).toLowerCase();
  if (!ALLOWED_DECISIONS.includes(decision)) {
    return {
      ok: false,
      status: 422,
      code: 'invalid_decision',
      messageAr: 'قرار التحكيم غير صالح؛ يجب اختيار: اعتماد بشري، أو يحتاج تعديل، أو رفض.',
    };
  }

  const rawChecklist = body.checklist && typeof body.checklist === 'object' ? body.checklist : {};
  const checklist = {};
  let checkedCount = 0;
  for (const c of SME_RUBRIC_CRITERIA) {
    const val = rawChecklist[c.key] === true;
    checklist[c.key] = val;
    if (val) checkedCount += 1;
  }

  if (decision === 'approved' && checkedCount !== SME_RUBRIC_CRITERIA.length) {
    return {
      ok: false,
      status: 422,
      code: 'checklist_incomplete',
      messageAr: 'يلزم استيفاء جميع معايير التحكيم الأربعة (٤ من ٤) قبل منح الاعتماد البشري.',
    };
  }

  const note = clip(body.note, 1000);
  if ((decision === 'needs_revision' || decision === 'rejected') && note.length < MIN_REVISION_NOTE_LEN) {
    return {
      ok: false,
      status: 422,
      code: 'note_too_short',
      messageAr: decision === 'rejected'
        ? 'يلزم كتابة سبب الرفض بوضوح (١٠ أحرف على الأقل).'
        : 'يلزم كتابة ملاحظة التعديل المطلوب بوضوح (١٠ أحرف على الأقل).',
    };
  }

  const reviewerSpecialty = clip(body.reviewerSpecialty || body.specialty, 120) || 'مختص / معلم محكّم';
  const rawRole = clip(body.reviewerRole, 40).toLowerCase();
  const reviewerRole = rawRole && ALLOWED_REVIEWER_ROLES.includes(rawRole) ? rawRole : null;
  if (rawRole && !reviewerRole) {
    return {
      ok: false,
      status: 422,
      code: 'invalid_reviewer_role',
      messageAr: 'دور المحكّم البشري غير معتمد؛ اختر دورًا صحيحًا (مختص مناهج، مشرف مادة، معلم خبير، رئيس قسم، أو قائد مدرسة).',
    };
  }

  return {
    ok: true,
    itemId,
    meta,
    decision,
    checklist,
    checkedCount,
    note,
    reviewerSpecialty,
    reviewerRole,
  };
}

// ---------- Auth helpers (matches feature-blueprint.mjs) ----------
async function requireTeacherRead(helpers, what) {
  try {
    return await helpers.teacher(false);
  } catch (e) {
    if (e && e.status === 401) {
      throw new helpers.WisaaError(401, 'teacher_sign_in_required', `${what} متاح للمختصين والمعلمين بعد تسجيل الدخول فقط. سجّل الدخول ثم أعد المحاولة.`);
    }
    throw e;
  }
}

async function requireTeacherWrite(helpers, what) {
  try {
    return await helpers.teacher(true);
  } catch (e) {
    if (e && e.status === 401) {
      throw new helpers.WisaaError(401, 'teacher_sign_in_required', `${what} متاح للمختصين والمعلمين بعد تسجيل الدخول فقط. سجّل الدخول ثم أعد المحاولة.`);
    }
    throw e;
  }
}

// ---------- Filter Helper for Queue & Export ----------
function matchesFilters(meta, status, filters) {
  if (filters.track && filters.track !== 'all' && meta.track !== filters.track) return false;
  if (filters.grade && filters.grade !== 'all') {
    if (filters.grade === 'general') {
      if (meta.gradeId !== '') return false;
    } else if (meta.gradeId !== filters.grade) {
      return false;
    }
  }
  if (filters.subject && filters.subject !== 'all' && meta.subject !== filters.subject) return false;
  if (filters.modelId && filters.modelId !== 'all' && meta.modelId !== filters.modelId) return false;
  if (filters.semester && filters.semester !== 'all') {
    const isProven = meta.semesterStatus === 'proven' || meta.semesterStatus === 'verified';
    const provenSem = isProven && (meta.semester === 1 || meta.semester === 2) ? String(meta.semester) : null;
    if (filters.semester === 'unknown') {
      if (provenSem !== null) return false;
    } else if (provenSem !== filters.semester) {
      return false;
    }
  }
  if (filters.status && filters.status !== 'all' && status !== filters.status) return false;
  return true;
}

function parseFilterParams(sp) {
  const rawStatus = clip(sp.get('status'), 24).toLowerCase() || 'all';
  const rawSem = clip(sp.get('semester'), 16).toLowerCase();
  const semester = (rawSem === '1' || rawSem === '2' || rawSem === 'unknown' || rawSem === '0') ? (rawSem === '0' ? 'unknown' : rawSem) : '';
  return {
    track: clip(sp.get('track'), 32).toLowerCase(),
    grade: clip(sp.get('grade'), 24).toLowerCase(),
    subject: clip(sp.get('subject'), 32).toLowerCase(),
    modelId: clip(sp.get('modelId'), 120),
    semester,
    status: ALLOWED_STATUS_FILTERS.includes(rawStatus) ? rawStatus : 'all',
    q: clip(sp.get('q'), 120),
  };
}

// ---------- Page Router ----------
export async function renderPage(path, url, {env} = {}) {
  if (path !== '/wisaa/review') return null;
  const summary = await computeReviewSummary(env, {includeFacets: false});
  const facets = getReviewFacets();
  return renderReviewPage({url, summary, facets, rubricCriteria: SME_RUBRIC_CRITERIA});
}

// ---------- API Router ----------
export async function handleApi(request, env, ctx, helpers) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  if (!path.startsWith('/api/wisaa/review/')) return null;

  const method = request.method;
  const {jsonRes, readJson, WisaaError} = helpers;

  // 1. PUBLIC, ALWAYS-200, ZERO ANSWER KEYS
  if (path === '/api/wisaa/review/summary' && method === 'GET') {
    const now = typeof helpers.nowMs === 'function' ? helpers.nowMs(request, env) : Date.now();
    const summary = await computeReviewSummary(env, {includeFacets: true, now});
    return jsonRes(summary, 200, NO_STORE);
  }

  // 2. STRICT TEACHER AUTH — FULL QUEUE WITH ANSWER KEYS (c) & EXPLANATIONS (e)
  if (path === '/api/wisaa/review/queue' && method === 'GET') {
    const actor = await requireTeacherRead(helpers, 'قائمة التحكيم ومفاتيح الإجابة');
    await ensureReviewPacks(env);
    const idx = getReviewCatalogIndex();
    const state = await loadReviewStateFromDb(env);
    const filters = parseFilterParams(url.searchParams);
    const limitParam = url.searchParams.get('limit');
    const offsetParam = url.searchParams.get('offset');
    const limitRaw = limitParam !== null && limitParam.trim() !== '' ? Number(limitParam) : NaN;
    const offsetRaw = offsetParam !== null && offsetParam.trim() !== '' ? Number(offsetParam) : NaN;
    const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(50, Math.round(limitRaw))) : 25;
    const offset = Number.isFinite(offsetRaw) ? Math.max(0, Math.round(offsetRaw)) : 0;
    const normQuery = filters.q ? normAr(filters.q) : '';
    const rawQueryLower = filters.q ? filters.q.toLowerCase() : '';

    const matchedIds = [];
    for (const itemId of idx.orderedItemIds) {
      const meta = idx.itemMeta.get(itemId);
      const rev = state.reviewsByItem.get(itemId) || null;
      const it = fullItem(itemId);
      const status = evaluateSmeAccreditationState(it, rev).status;
      if (!matchesFilters(meta, status, filters)) continue;
      if (normQuery) {
        const hayCombined = `${itemId} ${meta.modelId} ${meta.modelTitle} ${meta.gradeAr || ''} ${meta.subjectAr || ''} ${meta.termAr || ''} ${meta.examTypeAr || ''} ${meta.unitAr} ${it?.q || ''} ${it?.s || ''}`;
        if (!matchesMultiTokenArabic(hayCombined, filters.q) && !hayCombined.toLowerCase().includes(rawQueryLower)) continue;
      }
      matchedIds.push(itemId);
    }

    const totalMatched = matchedIds.length;
    const pageIds = matchedIds.slice(offset, offset + limit);
    const items = pageIds.map(itemId => {
      const meta = idx.itemMeta.get(itemId);
      const it = fullItem(itemId);
      const ps = it?.p ? passageById(it.p) : null;
      const rev = state.reviewsByItem.get(itemId) || null;
      const acc = evaluateSmeAccreditationState(it, rev);
      return {
        ...meta,
        kind: itemKind(it),
        q: it.q,
        o: it.o.slice(),
        c: it.c,
        e: it.e || '',
        h: it.h || '',
        s: it.s || '',
        p: it.p || null,
        passage: ps ? {id: it.p, title: ps.title || '', text: ps.text || ''} : null,
        img: it.img ? normImgUrl(it.img) : null,
        alt: it.alt || '',
        audioClipId: it.audioClipId || (it.p && /^step-listen-/i.test(it.p) ? it.p : null),
        contentVersionId: acc.currentContentVersionId,
        status: acc.status,
        accreditationValid: acc.accreditationValid,
        invalidatedOnEdit: acc.invalidatedOnEdit,
        review: rev,
        historyCount: state.historyCounts.get(itemId) || (rev ? (rev.revisionCount || 1) : 0),
      };
    });

    const filteredAudit = state.auditRows.filter(ev => {
      const meta = idx.itemMeta.get(ev.itemId);
      if (!meta) return false;
      if (filters.track && filters.track !== 'all' && meta.track !== filters.track) return false;
      if (filters.grade && filters.grade !== 'all') {
        if (filters.grade === 'general' ? meta.gradeId !== '' : meta.gradeId !== filters.grade) return false;
      }
      if (filters.subject && filters.subject !== 'all' && meta.subject !== filters.subject) return false;
      if (filters.modelId && filters.modelId !== 'all' && meta.modelId !== filters.modelId) return false;
      if (filters.semester && filters.semester !== 'all') {
        const isProven = meta.semesterStatus === 'proven' || meta.semesterStatus === 'verified';
        const provenSem = isProven && (meta.semester === 1 || meta.semester === 2) ? String(meta.semester) : null;
        if (filters.semester === 'unknown' ? provenSem !== null : provenSem !== filters.semester) return false;
      }
      return true;
    }).slice(0, 60);

    const now = typeof helpers.nowMs === 'function' ? helpers.nowMs(request, env) : Date.now();
    const summary = buildReviewSummary(state.reviewsByItem, {
      dbAvailable: state.dbAvailable,
      includeFacets: false,
      now,
    });

    return jsonRes({
      ok: true,
      reviewer: {
        teacherId: actor.teacherId,
        name: actor.name || '',
        email: actor.email || '',
        role: actor.role || 'owner',
        schoolId: actor.schoolId || null,
      },
      filters,
      pagination: {
        totalMatched,
        limit,
        offset,
        hasMore: offset + items.length < totalMatched,
      },
      items,
      auditTrail: filteredAudit,
      summary,
      rubricCriteria: SME_RUBRIC_CRITERIA,
    }, 200, NO_STORE);
  }

  // 3. STRICT SME REVIEWER / PLATFORM ADMIN WRITE AUTH (Origin + CSRF + Session + RBAC) — SIGNED DECISION
  if (path === '/api/wisaa/review/decision' && method === 'POST') {
    const actor = await requireTeacherWrite(helpers, 'تسجيل قرار التحكيم البشري');
    if (!isAuthorizedSmeReviewer(actor, env)) {
      throw new WisaaError(
        403,
        'sme_reviewer_required',
        'تسجيل قرارات التحكيم البشري للبنك العام مقصور على مشرف المنصة أو المحكّمين العلميين المعتمدين.'
      );
    }
    const body = await readJson(request, 16 * 1024);
    await ensureReviewPacks(env);
    const idx = getReviewCatalogIndex();
    const check = validateReviewDecision(body, idx);
    if (!check.ok) {
      throw new WisaaError(check.status, check.code, check.messageAr);
    }

    const db = helpers.requireDb(env);
    const now = typeof helpers.nowMs === 'function' ? helpers.nowMs(request, env) : Date.now();
    const decidedAtIso = new Date(now).toISOString();
    const itemOpId = 'item:' + check.itemId;
    const auditOpId = `audit:${now}:${randomHex(8)}`;

    const existingRow = await db.prepare(
      'SELECT result_json, created_at FROM wisaa_operations WHERE scope_id = ? AND operation_id = ?'
    ).bind(SME_SCOPE_ID, itemOpId).first();
    const prevRec = safeJsonParse(existingRow?.result_json);
    const revisionCount = (Number(prevRec?.revisionCount) || 0) + 1;
    const previousDecision = prevRec?.decision || 'pending';
    const firstReviewedAt = Number(existingRow?.created_at) || now;

    const reviewerName = clip(actor.name, 100) || ('محكّم ' + clip(actor.teacherId, 16));
    const reviewerRole = check.reviewerRole || actor.role || 'sme_reviewer';
    const liveItem = fullItem(check.itemId);
    const contentVersionId = computeItemContentVersionId(liveItem);
    const canonicalForHash = JSON.stringify({
      v: 2,
      itemId: check.itemId,
      modelId: check.meta.modelId,
      contentVersionId,
      decision: check.decision,
      checklist: check.checklist,
      note: check.note,
      reviewerId: actor.teacherId,
      reviewerName,
      reviewerRole,
      reviewerSpecialty: check.reviewerSpecialty,
      reviewedAt: decidedAtIso,
      decidedAt: now,
      revisionCount,
    });
    const signatureHash = await sha256Hex(canonicalForHash);

    const record = {
      itemId: check.itemId,
      modelId: check.meta.modelId,
      modelTitle: check.meta.modelTitle,
      contentVersionId,
      track: check.meta.track,
      trackAr: check.meta.trackAr,
      gradeId: check.meta.gradeId,
      gradeAr: check.meta.gradeAr,
      subject: check.meta.subject,
      subjectAr: check.meta.subjectAr,
      decision: check.decision,
      previousDecision,
      accreditationValid: check.decision === 'approved',
      checklist: check.checklist,
      checkedCount: check.checkedCount,
      note: check.note,
      reviewerId: actor.teacherId,
      reviewerName,
      reviewerSpecialty: check.reviewerSpecialty,
      reviewerRole,
      schoolId: actor.schoolId || null,
      reviewedAt: decidedAtIso,
      decidedAt: now,
      decidedAtIso,
      firstReviewedAt,
      revisionCount,
      auditId: auditOpId,
      signatureHash,
    };

    const auditEntry = {
      auditId: auditOpId,
      itemId: check.itemId,
      modelId: check.meta.modelId,
      modelTitle: check.meta.modelTitle,
      contentVersionId,
      track: check.meta.track,
      trackAr: check.meta.trackAr,
      decision: check.decision,
      previousDecision,
      checklist: check.checklist,
      checkedCount: check.checkedCount,
      note: check.note,
      reviewerId: actor.teacherId,
      reviewerName,
      reviewerRole,
      reviewerSpecialty: check.reviewerSpecialty,
      reviewedAt: decidedAtIso,
      decidedAt: now,
      decidedAtIso,
      revisionCount,
      signatureHash,
    };

    const recordJson = JSON.stringify(record);
    const auditJson = JSON.stringify(auditEntry);

    const upsertStmt = db.prepare(
      `INSERT INTO wisaa_operations
         (scope_id, operation_id, owner_id, kind, input_hash, status, provider, result_json, last_error, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'completed', ?, ?, NULL, ?, ?)
       ON CONFLICT(scope_id, operation_id) DO UPDATE SET
         owner_id = excluded.owner_id,
         input_hash = excluded.input_hash,
         status = 'completed',
         provider = excluded.provider,
         result_json = excluded.result_json,
         last_error = NULL,
         updated_at = excluded.updated_at`
    ).bind(
      SME_SCOPE_ID, itemOpId, actor.teacherId, SME_REVIEW_KIND,
      signatureHash, SME_PROVIDER, recordJson, firstReviewedAt, now
    );

    const auditStmt = db.prepare(
      `INSERT INTO wisaa_operations
         (scope_id, operation_id, owner_id, kind, input_hash, status, provider, result_json, last_error, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'completed', ?, ?, NULL, ?, ?)`
    ).bind(
      SME_SCOPE_ID, auditOpId, actor.teacherId, SME_AUDIT_KIND,
      signatureHash, SME_PROVIDER, auditJson, now, now
    );

    if (typeof db.batch === 'function') {
      await db.batch([upsertStmt, auditStmt]);
    } else {
      await upsertStmt.run();
      await auditStmt.run();
    }

    const summary = await computeReviewSummary(env, {includeFacets: false, now});

    return jsonRes({
      ok: true,
      record,
      auditEntry,
      summary,
      messageAr: check.decision === 'approved'
        ? 'تم تسجيل الاعتماد البشري وتوقيع السجل بنجاح.'
        : check.decision === 'needs_revision'
          ? 'تم حفظ حالة «يحتاج تعديل» مع ملاحظات المختص في سجل التدقيق.'
          : 'تم تسجيل قرار الرفض وتوثيق السبب في سجل التدقيق.',
    }, 200, NO_STORE);
  }

  // 4. STRICT TEACHER AUTH — SIGNED SME CERTIFICATION LEDGER JSON EXPORT
  if (path === '/api/wisaa/review/export.json' && method === 'GET') {
    const actor = await requireTeacherRead(helpers, 'تصدير سجل الاعتماد البشري');
    await ensureReviewPacks(env);
    const idx = getReviewCatalogIndex();
    const state = await loadReviewStateFromDb(env);
    const filters = parseFilterParams(url.searchParams);
    const now = typeof helpers.nowMs === 'function' ? helpers.nowMs(request, env) : Date.now();
    const summary = buildReviewSummary(state.reviewsByItem, {
      dbAvailable: state.dbAvailable,
      includeFacets: false,
      now,
    });

    const decisions = [];
    for (const [itemId, rec] of state.reviewsByItem.entries()) {
      const meta = idx.itemMeta.get(itemId);
      if (!meta) continue;
      if (!matchesFilters(meta, rec.decision, filters)) continue;
      decisions.push(rec);
    }
    decisions.sort((a, b) => (b.decidedAt || 0) - (a.decidedAt || 0));

    const auditTrail = state.auditRows.filter(ev => {
      const meta = idx.itemMeta.get(ev.itemId);
      if (!meta) return false;
      if (filters.track && filters.track !== 'all' && meta.track !== filters.track) return false;
      if (filters.grade && filters.grade !== 'all') {
        if (filters.grade === 'general' ? meta.gradeId !== '' : meta.gradeId !== filters.grade) return false;
      }
      if (filters.subject && filters.subject !== 'all' && meta.subject !== filters.subject) return false;
      if (filters.modelId && filters.modelId !== 'all' && meta.modelId !== filters.modelId) return false;
      if (filters.status && filters.status !== 'all' && ev.decision !== filters.status) return false;
      return true;
    });

    const ledger = {
      schema: 'wisaa.sme_certification_ledger.v1',
      exportedAt: new Date(now).toISOString(),
      exportedBy: {
        teacherId: actor.teacherId,
        name: actor.name || '',
        email: actor.email || '',
        role: actor.role || 'owner',
        schoolId: actor.schoolId || null,
      },
      integrityStatementAr: 'يُوثّق هذا السجل قرارات التحكيم البشري المُسجّلة فعليًا عبر حسابات مختصين ومعلمين مسجّلي الدخول في منصة وِساع. يبدأ رصيد الاعتماد البشري من (٠) ولا يحتوي أي اعتمادات آلية أو مُسبقة، ولا يمثل اعتمادًا رسميًا من جهة حكومية.',
      filters: {
        track: filters.track || 'all',
        grade: filters.grade || 'all',
        subject: filters.subject || 'all',
        modelId: filters.modelId || 'all',
        status: filters.status || 'all',
      },
      summary,
      rubricCriteria: SME_RUBRIC_CRITERIA,
      decisionsCount: decisions.length,
      auditTrailCount: auditTrail.length,
      decisions,
      auditTrail,
    };

    const body = JSON.stringify(ledger, null, 2);
    return new Response(body, {
      status: 200,
      headers: {
        ...helpers.SECURITY_HEADERS,
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': 'attachment; filename="wisaa-sme-certification-ledger.json"',
        'Cache-Control': 'no-store',
      },
    });
  }

  return null;
}
