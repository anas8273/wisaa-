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

/** Validates one curriculum-semester proof entry; rejects missing edition, missing reference, unverified rights, or inference flags. */
export function validateMapEntry(e) {
  const errors = [];
  if (!e || typeof e !== 'object') return {ok: false, errors: ['not_object']};
  if (e.inferredFromPeriod || e.inferredFromTerm || e.inferredFromFinal) errors.push('inferred_semester_forbidden');
  const shared = Array.isArray(e.sharedSemesters) && e.sharedSemesters.length >= 2
    && e.sharedSemesters.every(x => x === 1 || x === 2);
  if (shared) {
    if (!txt(e.sharedScopeEvidence)) errors.push('shared_scope_evidence_required');
  } else if (e.semester !== 1 && e.semester !== 2) {
    errors.push('semester');
  }
  if (!/^(?:14\d\d|20\d\d)$/.test(txt(String(e.edition ?? '')))) errors.push('edition');
  if (!txt(e.lessonAr)) errors.push('lesson');
  if (!txt(e.outcomeAr)) errors.push('outcome');
  const ref = typeof e.reference === 'string' ? CURRICULUM_REFERENCES[e.reference] : e.reference;
  if (!ref || !txt(ref.titleAr) || !txt(ref.issuer) || !txt(ref.retrievedAt)) errors.push('reference');
  if (e.rights !== 'authorised' && ref?.rights !== 'authorised') errors.push('rights');
  if (!txt(e.gradeId) || !txt(e.subject)) errors.push('scope');
  if (!txt(e.modelId) && !(Array.isArray(e.itemIds) && e.itemIds.length) && !e._inline) errors.push('target');
  return {ok: !errors.length, errors};
}

function normalizeRecord(e, activeEdition) {
  const ref = typeof e.reference === 'string' ? CURRICULUM_REFERENCES[e.reference] : e.reference;
  const edition = String(e.edition).trim();
  const stale = Boolean(activeEdition) && edition !== String(activeEdition);
  const shared = Array.isArray(e.sharedSemesters) && e.sharedSemesters.length >= 2;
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
    rights: 'authorised',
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
  return {
    ...cm,
    gradeId: cm.gradeId || model?.gradeId,
    subject: cm.subject || model?.subject,
    _inline: true,
  };
}

/**
 * Resolves proven semester proof for a model or item.
 * Precedence: explicit index item entry -> explicit index model entry -> validated inline item curriculumMeta -> validated inline model curriculumMeta.
 * Anything missing, invalid, conflicted, or mismatched in scope returns UNKNOWN_INFO (`semester:unknown`).
 */
export function semesterInfo(model, itemId = null, index = DEFAULT_SEMESTER_INDEX, itemObj = null) {
  if (!model) return UNKNOWN_INFO;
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
