// Wisa'a curriculum-scope metadata (BANK-03): strict separation of semester vs period vs legacy term.
// - `semester` (الفصل الدراسي 1|2) is ONLY set from a validated, authorised curriculum-map entry
//   that proves edition, lesson, learning outcome, and reference. It is NEVER inferred from legacy
//   `term`, a period number, or words such as «نهائي», and NEVER randomly filled.
// - Items/models without validated proof carry explicit `semesterStatus: 'unknown'` and tag `semester:unknown`.
// - Edition changes invalidate stale entries (`semesterStatus: 'stale'`, `semester: null`).
// - Migration is additive and strictly reversible (`revertModel(migrateModel(m))` == `m`).
export const SEMESTER_PROVEN = 'proven';
export const SEMESTER_UNKNOWN = 'unknown';
export const SEMESTER_STALE = 'stale';
export const SEMESTER_UNKNOWN_TAG = 'semester:unknown';
export const SEMESTER_STALE_TAG = 'semester:stale';
export const SEMESTER_AR = Object.freeze({1: 'الفصل الدراسي الأول', 2: 'الفصل الدراسي الثاني'});
export const PERIOD_AR = Object.freeze({1: 'الفترة الأولى', 2: 'الفترة الثانية', 3: 'الفترة الثالثة'});
export const MIGRATION_ID = 'v7-semester-1';
// Current Saudi MoE 2-semester curriculum edition (1447H). Pass `{activeEdition}` to test curriculum/edition drift.
export const ACTIVE_EDITION = '1447';

// Compact V8 static-asset offloaded 1447H 2-semester bank manifest (0 question bytes in worker.js).
// Covers all 69 remaining legacy final combos + 12 additional taught Saudi combos (81 offloaded + 3 embedded = 84 combos × 2 semesters = 168 proven 20/20 pools; s3-islamic stays honestly unrepresented).
export const OFFLOADED_V8_EDITION = '1447';
export const OFFLOADED_V8_ASSET_PREFIX = '/wisaa-bank/v8-1447h/';
export const OFFLOADED_V8_KEYS = Object.freeze((
  'p1-reading,p1-math,p1-islamic,p1-science,p1-english,' +
  'p2-reading,p2-math,p2-science,p2-english,p2-islamic,' +
  'p3-islamic,p3-english,p3-math,p3-reading,p3-science,' +
  'p4-reading,p4-math,p4-science,p4-islamic,p4-social,p4-english,p4-digital,' +
  'p5-reading,p5-math,p5-islamic,p5-social,p5-digital,' +
  'p6-reading,p6-science,p6-islamic,p6-social,p6-english,p6-digital,p6-math,' +
  'm1-reading,m1-math,m1-science,m1-islamic,m1-social,m1-english,m1-digital,' +
  'm2-reading,m2-math,m2-science,m2-islamic,m2-social,m2-english,m2-digital,' +
  'm3-reading,m3-science,m3-islamic,m3-social,m3-english,m3-digital,m3-critical,' +
  's1-math,s1-physics,s1-chemistry,s1-biology,s1-reading,s1-english,s1-islamic,s1-digital,s1-critical,' +
  's2-math,s2-physics,s2-chemistry,s2-biology,s2-reading,s2-english,s2-digital,s2-business,s2-islamic,' +
  's3-math,s3-physics,s3-chemistry,s3-biology,s3-english,s3-digital,s3-business,s3-reading'
).split(','));
export const OFFLOADED_V8_SET = new Set(OFFLOADED_V8_KEYS);
export function hasOffloaded1447hPack(gradeId, subjectId) {
  if (!gradeId || !subjectId) return false;
  return OFFLOADED_V8_SET.has(`${String(gradeId).toLowerCase()}-${String(subjectId).toLowerCase()}`);
}
export function isOffloadedEditionActive(activeEdition = ACTIVE_EDITION) {
  return !activeEdition || String(activeEdition).trim() === OFFLOADED_V8_EDITION;
}

// Authorised public Saudi MoE 1447H 2-semester curriculum TOC references (metadata only — never copied exam leaks).
export const CURRICULUM_REFERENCES = Object.freeze({
  'moe-1447-p5-science': Object.freeze({
    id: 'moe-1447-p5-science',
    titleAr: 'كتاب العلوم — الصف الخامس الابتدائي (فهرس الوحدات والدروس — نظام الفصلين ١٤٤٧هـ)',
    issuer: 'دليل الخطط الدراسية المطورة — المنهج السعودي (١٤٤٧هـ)',
    edition: '1447',
    retrievedAt: '2026-12-22',
    rights: 'authorised',
  }),
  'moe-1447-p5-english': Object.freeze({
    id: 'moe-1447-p5-english',
    titleAr: 'كتاب اللغة الإنجليزية Top Goal 2 — الصف الخامس الابتدائي (فهرس الوحدات — نظام الفصلين ١٤٤٧هـ)',
    issuer: 'دليل الخطط الدراسية المطورة — المنهج السعودي (١٤٤٧هـ)',
    edition: '1447',
    retrievedAt: '2026-12-22',
    rights: 'authorised',
  }),
  'moe-1447-m3-math': Object.freeze({
    id: 'moe-1447-m3-math',
    titleAr: 'كتاب الرياضيات — الصف الثالث المتوسط (فهرس الفصول والدروس — نظام الفصلين ١٤٤٧هـ)',
    issuer: 'دليل الخطط الدراسية المطورة — المنهج السعودي (١٤٤٧هـ)',
    edition: '1447',
    retrievedAt: '2026-12-22',
    rights: 'authorised',
  }),
});

// Optional external curriculum-map entries (kept empty by default; verified models carry validated `curriculumMeta`
// checked through the exact same `validateMapEntry` gate — legacy models carry none and resolve to `semester:unknown`).
export const CURRICULUM_MAP = Object.freeze([]);

const txt = v => (typeof v === 'string' ? v.trim() : '');
const ALLOWED_REVIEW = new Set(['approved', 'authorised', 'published']);
const ALLOWED_STATUS = new Set(['authorised', 'approved', 'published', 'active', 'proven', 'verified']);
const ALLOWED_RIGHTS_STATUS = new Set(['authorised', 'original_authored_1447h']);

/** Returns true if an entry, model, item, or batch carries any explicit draft/pending/rejected quarantine marker. */
export function isQuarantinedDraft(obj) {
  if (!obj || typeof obj !== 'object') return false;
  if (obj.productionEnabled === false || obj.draft === true) return true;
  if (Object.hasOwn(obj, 'status') && obj.status !== undefined && !ALLOWED_STATUS.has(txt(obj.status).toLowerCase())) return true;
  if (Object.hasOwn(obj, 'reviewStatus') && obj.reviewStatus !== undefined && !ALLOWED_REVIEW.has(txt(obj.reviewStatus).toLowerCase())) return true;
  if (Object.hasOwn(obj, 'rightsStatus') && obj.rightsStatus !== undefined && !ALLOWED_RIGHTS_STATUS.has(txt(obj.rightsStatus).toLowerCase())) return true;
  if (Object.hasOwn(obj, 'rights') && obj.rights !== undefined && txt(obj.rights).toLowerCase() !== 'authorised') return true;
  if (obj.curriculumMeta && typeof obj.curriculumMeta === 'object' && isQuarantinedDraft(obj.curriculumMeta)) return true;
  return false;
}

/** Validates one curriculum-semester proof entry; explicit pending/rejected/draft markers ALWAYS fail even with an allowlisted reference. */
export function validateMapEntry(e) {
  const errors = [];
  if (!e || typeof e !== 'object') return {ok: false, errors: ['not_object']};
  if (e.inferredFromPeriod || e.inferredFromTerm || e.inferredFromFinal) errors.push('inferred_semester_forbidden');
  if (e.productionEnabled === false) errors.push('not_production_enabled');
  if (e.draft === true) errors.push('draft_quarantined');
  if (Object.hasOwn(e, 'status') && e.status !== undefined && !ALLOWED_STATUS.has(txt(e.status).toLowerCase())) errors.push('status_quarantined');
  if (Object.hasOwn(e, 'reviewStatus') && e.reviewStatus !== undefined && !ALLOWED_REVIEW.has(txt(e.reviewStatus).toLowerCase())) errors.push('review_status');
  const shared = Array.isArray(e.sharedSemesters) && e.sharedSemesters.length >= 2
    && e.sharedSemesters.every(x => x === 1 || x === 2);
  if (shared) {
    if (!txt(e.sharedScopeEvidence)) errors.push('shared_scope_evidence_required');
  } else if (e.semester !== 1 && e.semester !== 2) {
    errors.push('semester');
  }
  const ed = txt(String(e.edition ?? ''));
  if (!/^(?:14\d\d|20\d\d)$/.test(ed)) errors.push('edition');
  if (!txt(e.lessonAr)) errors.push('lesson');
  if (!txt(e.outcomeAr)) errors.push('outcome');
  const ref = typeof e.reference === 'string' ? CURRICULUM_REFERENCES[e.reference] : e.reference;
  if (!ref || !txt(ref.titleAr) || !txt(ref.issuer) || !txt(ref.retrievedAt)) errors.push('reference');
  if (ref && ref.edition && ed && txt(String(ref.edition)) !== ed) errors.push('edition_reference_mismatch');
  // Distinguish legacy omitted `rights` (allowed ONLY when reference itself is explicitly authorised)
  // vs explicit non-'authorised' rights (pending/rejected/leaked/empty -> ALWAYS fails, overriding allowlisted reference).
  const hasRights = Object.hasOwn(e, 'rights') && e.rights !== undefined;
  const hasRightsStatus = Object.hasOwn(e, 'rightsStatus') && e.rightsStatus !== undefined;
  const refHasRights = Boolean(ref && typeof ref === 'object' && Object.hasOwn(ref, 'rights') && ref.rights !== undefined);
  const itemRights = hasRights ? txt(e.rights).toLowerCase() : null;
  const batchRights = hasRightsStatus ? txt(e.rightsStatus).toLowerCase() : null;
  const refRights = refHasRights ? txt(ref.rights).toLowerCase() : null;
  if ((hasRights && itemRights !== 'authorised')
    || (hasRightsStatus && !ALLOWED_RIGHTS_STATUS.has(batchRights))
    || (refHasRights && refRights !== 'authorised')
    || (!hasRights && refRights !== 'authorised')) {
    errors.push('rights');
  }
  if (!txt(e.gradeId) || !txt(e.subject)) errors.push('scope');
  if (!txt(e.modelId) && !(Array.isArray(e.itemIds) && e.itemIds.length) && !e._inline) errors.push('target');
  return {ok: !errors.length, errors};
}

function normalizeRecord(e, activeEdition) {
  const ref = typeof e.reference === 'string' ? CURRICULUM_REFERENCES[e.reference] : e.reference;
  const edition = String(e.edition).trim();
  const stale = Boolean(activeEdition) && edition !== String(activeEdition);
  const shared = Array.isArray(e.sharedSemesters) && e.sharedSemesters.length >= 2;
  const resolvedRights = (Object.hasOwn(e, 'rights') && e.rights !== undefined)
    ? txt(e.rights).toLowerCase()
    : txt(ref?.rights).toLowerCase();
  return Object.freeze({
    gradeId: e.gradeId,
    subject: e.subject,
    semester: shared ? null : e.semester,
    sharedSemesters: shared ? Object.freeze([...new Set(e.sharedSemesters)].sort()) : null,
    sharedScopeEvidence: shared ? txt(e.sharedScopeEvidence) : null,
    edition,
    lessonAr: txt(e.lessonAr),
    outcomeAr: txt(e.outcomeAr),
    reference: Object.freeze({titleAr: txt(ref.titleAr), issuer: txt(ref.issuer), retrievedAt: txt(ref.retrievedAt)}),
    rights: resolvedRights,
    stale,
  });
}

/** Builds a lookup index from map entries; invalid entries are rejected and edition drift marks entries stale. */
export function buildSemesterIndex(map = CURRICULUM_MAP, {activeEdition = ACTIVE_EDITION} = {}) {
  const byKey = new Map(), rejected = [];
  for (const [i, e] of (Array.isArray(map) ? map : []).entries()) {
    const v = validateMapEntry(e);
    if (!v.ok) { rejected.push({index: i, errors: v.errors}); continue; }
    const rec = normalizeRecord(e, activeEdition);
    const keys = e.modelId ? ['m:' + e.modelId] : e.itemIds.map(id => 'i:' + id);
    for (const k of keys) {
      const prev = byKey.get(k);
      if (prev && prev !== 'conflict' && prev.semester !== rec.semester) {
        byKey.set(k, 'conflict');
        rejected.push({index: i, errors: ['conflict']});
      } else if (!prev) {
        byKey.set(k, rec);
      }
    }
  }
  return {byKey, rejected, activeEdition: activeEdition ? String(activeEdition) : null};
}
export const DEFAULT_SEMESTER_INDEX = buildSemesterIndex();

const UNKNOWN_INFO = Object.freeze({
  semester: null,
  sharedSemesters: null,
  sharedScopeEvidence: null,
  status: SEMESTER_UNKNOWN,
  tag: SEMESTER_UNKNOWN_TAG,
  edition: null,
  lessonAr: null,
  outcomeAr: null,
  reference: null,
});

function resolveRecord(rec, model) {
  if (!rec || rec === 'conflict' || rec.gradeId !== model.gradeId || rec.subject !== model.subject) return UNKNOWN_INFO;
  if (rec.stale) {
    return Object.freeze({
      ...UNKNOWN_INFO,
      status: SEMESTER_STALE,
      tag: SEMESTER_STALE_TAG,
      staleSemester: rec.semester,
      staleSharedSemesters: rec.sharedSemesters,
      edition: rec.edition,
      lessonAr: rec.lessonAr,
      outcomeAr: rec.outcomeAr,
      reference: rec.reference,
    });
  }
  return Object.freeze({
    semester: rec.semester,
    sharedSemesters: rec.sharedSemesters,
    sharedScopeEvidence: rec.sharedScopeEvidence,
    status: SEMESTER_PROVEN,
    tag: rec.sharedSemesters ? 'semester:shared' : 'semester:' + rec.semester,
    edition: rec.edition,
    lessonAr: rec.lessonAr,
    outcomeAr: rec.outcomeAr,
    reference: rec.reference,
  });
}

function inlineEntryFrom(obj, model) {
  const cm = obj?.curriculumMeta;
  if (!cm || typeof cm !== 'object') return null;
  const out = {
    ...cm,
    gradeId: cm.gradeId || model?.gradeId,
    subject: cm.subject || model?.subject,
    _inline: true,
  };
  for (const src of [model, obj]) {
    if (!src || typeof src !== 'object') continue;
    if (src.productionEnabled === false) out.productionEnabled = false;
    if (src.draft === true) out.draft = true;
    if (Object.hasOwn(src, 'status') && src.status !== undefined && !ALLOWED_STATUS.has(txt(src.status).toLowerCase())) out.status = src.status;
    if (Object.hasOwn(src, 'reviewStatus') && src.reviewStatus !== undefined && !ALLOWED_REVIEW.has(txt(src.reviewStatus).toLowerCase())) out.reviewStatus = src.reviewStatus;
    if (Object.hasOwn(src, 'rightsStatus') && src.rightsStatus !== undefined && !ALLOWED_RIGHTS_STATUS.has(txt(src.rightsStatus).toLowerCase())) out.rightsStatus = src.rightsStatus;
    if (Object.hasOwn(src, 'rights') && src.rights !== undefined && txt(src.rights).toLowerCase() !== 'authorised') out.rights = src.rights;
  }
  return out;
}

/**
 * Resolves proven semester proof for a model or item.
 * Precedence: explicit index item entry -> explicit index model entry -> validated inline item curriculumMeta -> validated inline model curriculumMeta.
 * Quarantined drafts or anything missing, invalid, conflicted, or mismatched in scope returns UNKNOWN_INFO (`semester:unknown`).
 */
export function semesterInfo(model, itemId = null, index = DEFAULT_SEMESTER_INDEX, itemObj = null) {
  if (!model || isQuarantinedDraft(model) || isQuarantinedDraft(itemObj)) return UNKNOWN_INFO;
  const activeEd = index && Object.hasOwn(index, 'activeEdition') ? index.activeEdition : ACTIVE_EDITION;
  if (index?.byKey?.size) {
    const idxRec = (itemId && index.byKey.get('i:' + itemId)) || index.byKey.get('m:' + model.id);
    if (idxRec) return resolveRecord(idxRec, model);
  }
  for (const cand of [inlineEntryFrom(itemObj, model), inlineEntryFrom(model, model)]) {
    if (!cand) continue;
    const v = validateMapEntry(cand);
    if (!v.ok) return UNKNOWN_INFO;
    return resolveRecord(normalizeRecord(cand, activeEd), model);
  }
  return UNKNOWN_INFO;
}

/** 'not_requested' | 'match' | 'mismatch' | 'unknown' | 'stale' — ONLY proven entries match or mismatch. */
export function semesterMatch(info, requested) {
  const r = Number(requested);
  if (r !== 1 && r !== 2) return 'not_requested';
  if (!info || info.status === SEMESTER_UNKNOWN) return 'unknown';
  if (info.status === SEMESTER_STALE) return 'stale';
  if (info.status !== SEMESTER_PROVEN) return 'unknown';
  if (Array.isArray(info.sharedSemesters)) return info.sharedSemesters.includes(r) ? 'match' : 'mismatch';
  return info.semester === r ? 'match' : 'mismatch';
}

/** Returns «مطابق للفصل ...» ONLY when semester proof is proven, edition is active, and matches requested semester. */
export function semesterMatchLabel(info, requested) {
  if (semesterMatch(info, requested) !== 'match') return null;
  const r = Number(requested);
  const ed = info.edition ? ` (طبعة ${info.edition}هـ)` : '';
  return `مطابق لـ${SEMESTER_AR[r]}${ed}`;
}

const ADDED_KEYS = [
  'semester', 'semesterStatus', 'semesterTag', 'semesterEdition', 'semesterRef',
  'period', 'legacyTerm', 'legacyTermMeaning', 'scopeMigration',
];

/** Additive reversible migration: sets explicit semester/unknown/legacyTerm fields; NEVER derives semester from term or examType. */
export function migrateModel(m, index = DEFAULT_SEMESTER_INDEX) {
  if (!m || typeof m !== 'object' || m.scopeMigration === MIGRATION_ID) return m;
  if (ADDED_KEYS.some(k => Object.hasOwn(m, k))) return m;
  const info = semesterInfo(m, null, index);
  const t = Number(m.term);
  return {
    ...m,
    semester: info.semester,
    semesterStatus: info.status,
    semesterTag: info.tag,
    semesterEdition: info.edition,
    semesterRef: info.reference ? {edition: info.edition, lessonAr: info.lessonAr, outcomeAr: info.outcomeAr, reference: info.reference} : null,
    period: null,
    legacyTerm: t >= 1 && t <= 3 ? t : null,
    legacyTermMeaning: 'period_unverified',
    scopeMigration: MIGRATION_ID,
  };
}

/** Exact inverse of migrateModel — restores the original model object shape cleanly. */
export function revertModel(m) {
  if (!m || m.scopeMigration !== MIGRATION_ID) return m;
  const out = {...m};
  for (const k of ADDED_KEYS) delete out[k];
  return out;
}

function normOptTexts(it) {
  if (Array.isArray(it?.o)) return it.o.map(x => String(x ?? '').trim());
  if (Array.isArray(it?.options)) return it.options.map(x => (x && typeof x === 'object' ? String(x.text ?? x.label ?? '').trim() : String(x ?? '').trim()));
  return [];
}
function normOptIds(it, len) {
  if (Array.isArray(it?.optionIds) && it.optionIds.length) return it.optionIds.map(x => String(x ?? '').trim());
  if (Array.isArray(it?.options) && it.options.some(x => x && typeof x === 'object' && x.id)) {
    return it.options.map((x, i) => String((x && typeof x === 'object' && x.id) || `opt_${i + 1}`).trim());
  }
  return Array.from({length: len}, (_, i) => `opt_${i + 1}`);
}
function normRefForHash(ref) {
  if (!ref) return '';
  if (typeof ref === 'string') return ref.trim();
  if (typeof ref === 'object') {
    return JSON.stringify({id: txt(ref.id), titleAr: txt(ref.titleAr), issuer: txt(ref.issuer), edition: txt(String(ref.edition ?? '')), retrievedAt: txt(ref.retrievedAt)});
  }
  return String(ref);
}

/** Canonical review payload binding stem, options, key/optionId, hint/explanation, reference, edition, and semester. */
export function canonicalReviewPayload(item, model = null) {
  if (!item || typeof item !== 'object') return '{}';
  const o = normOptTexts(item);
  const optionIds = normOptIds(item, o.length);
  const c = Number.isInteger(item.c) ? item.c : (Number.isInteger(item.correctIndex) ? item.correctIndex : null);
  const icm = item.curriculumMeta || {};
  const mcm = model?.curriculumMeta || {};
  const answerKey = item.answerKey !== undefined && item.answerKey !== null
    ? String(item.answerKey).trim()
    : (c !== null && c >= 0 && c < o.length ? o[c] : '');
  const correctOptionId = txt(item.correctOptionId) || (c !== null && c >= 0 && c < optionIds.length ? optionIds[c] : '');
  return JSON.stringify({
    q: String(item.q ?? item.stem ?? '').trim(),
    o,
    optionIds,
    c,
    answerKey,
    correctOptionId,
    e: String(item.e ?? item.explanation ?? '').trim(),
    h: String(item.h ?? item.hint ?? '').trim(),
    s: String(item.s ?? item.skillId ?? '').trim(),
    reference: normRefForHash(icm.reference ?? item.reference ?? mcm.reference ?? model?.reference),
    edition: txt(String(icm.edition ?? item.edition ?? mcm.edition ?? model?.edition ?? '')),
    semester: icm.semester ?? item.semester ?? mcm.semester ?? model?.semester ?? null,
    sharedSemesters: Array.isArray(icm.sharedSemesters) ? [...icm.sharedSemesters].sort() : (Array.isArray(mcm.sharedSemesters) ? [...mcm.sharedSemesters].sort() : null),
    gradeId: txt(icm.gradeId ?? item.gradeId ?? mcm.gradeId ?? model?.gradeId ?? ''),
    subject: txt(icm.subject ?? item.subject ?? mcm.subject ?? model?.subject ?? ''),
    lessonAr: txt(icm.lessonAr ?? item.lessonAr ?? mcm.lessonAr ?? ''),
    outcomeAr: txt(icm.outcomeAr ?? item.outcomeAr ?? mcm.outcomeAr ?? ''),
  });
}

/** Deterministic 128-bit fingerprint binding a review record to stem, options, key/optionId, reference, edition, and semester. */
export function computeItemReviewFingerprint(item, model = null) {
  const s = canonicalReviewPayload(item, model);
  let a = 0x811c9dc5, b = 0x9e3779b9, c = 0x85ebca6b, d = 0xc2b2ae35;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    a = Math.imul(a ^ ch, 0x01000193) >>> 0;
    b = Math.imul(b ^ (ch + i + 1), 0x85ebca6b) >>> 0;
    c = Math.imul(c ^ (ch ^ (i << 3)), 0xc2b2ae35) >>> 0;
    d = Math.imul(d ^ (ch + (i * 31)), 0x27d4eb2d) >>> 0;
  }
  const hx = n => n.toString(16).padStart(8, '0');
  return `rfp_${hx(a)}${hx(b)}${hx(c)}${hx(d)}_${s.length.toString(36)}`;
}

/** Async SHA-256 hex digest of canonicalReviewPayload via WebCrypto (pure ESM, Worker/Node/Browser safe). */
export async function computeItemReviewSha256(item, model = null) {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonicalReviewPayload(item, model)));
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
}

/** Validates whether a review record still binds to the exact item content/options/key/reference/edition/semester. */
export function isReviewRecordValidForItem(item, reviewRecord, model = null) {
  const currentFingerprint = computeItemReviewFingerprint(item, model);
  if (!reviewRecord || typeof reviewRecord !== 'object') {
    return {valid: false, reason: 'missing_review_record', currentFingerprint, recordedFingerprint: null};
  }
  const recorded = txt(reviewRecord.reviewFingerprint ?? reviewRecord.fingerprint ?? '') || null;
  if (reviewRecord.invalidated === true) {
    return {valid: false, reason: 'review_invalidated', currentFingerprint, recordedFingerprint: recorded};
  }
  if (!recorded) return {valid: false, reason: 'missing_fingerprint', currentFingerprint, recordedFingerprint: null};
  if (recorded !== currentFingerprint) {
    return {valid: false, reason: 'fingerprint_mismatch_content_changed', currentFingerprint, recordedFingerprint: recorded};
  }
  if (reviewRecord.productionEnabled === false || reviewRecord.draft === true) {
    return {valid: false, reason: 'review_not_approved', currentFingerprint, recordedFingerprint: recorded};
  }
  if ((Object.hasOwn(reviewRecord, 'rights') && reviewRecord.rights !== undefined && txt(reviewRecord.rights).toLowerCase() !== 'authorised')
    || (Object.hasOwn(reviewRecord, 'rightsStatus') && reviewRecord.rightsStatus !== undefined && !ALLOWED_RIGHTS_STATUS.has(txt(reviewRecord.rightsStatus).toLowerCase()))) {
    return {valid: false, reason: 'review_not_approved', currentFingerprint, recordedFingerprint: recorded};
  }
  // Check ALL explicitly present status fields so a stale `decision: 'approved'` can never mask `reviewStatus: 'pending'` or falsy status.
  let seenStatusField = false;
  for (const k of ['decision', 'reviewStatus', 'status']) {
    if (!Object.hasOwn(reviewRecord, k) || reviewRecord[k] === undefined) continue;
    seenStatusField = true;
    const val = txt(reviewRecord[k]).toLowerCase();
    if (!val || !ALLOWED_REVIEW.has(val)) {
      return {valid: false, reason: 'review_not_approved', currentFingerprint, recordedFingerprint: recorded};
    }
  }
  if (!seenStatusField) {
    return {valid: false, reason: 'review_not_approved', currentFingerprint, recordedFingerprint: recorded};
  }
  return {valid: true, reason: 'valid', currentFingerprint, recordedFingerprint: recorded};
}
