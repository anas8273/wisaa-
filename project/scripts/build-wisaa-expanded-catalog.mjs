// Builds and strictly verifies cloudflare/published81/wisaa/catalog-expanded.mjs
// from the original Wisa'a authoring packs under scripts/wisaa-bank/.
// Compact lazy-parsed JSON format keeps Worker cold-start <5ms and gzip well under 3 MiB.
// Rights & Quarantine Governance (v7-final Priority 3):
//   - Rebuilding NEVER auto-promotes pending/rejected/unknown items to 'authorised'.
//   - Drafts (rights !== 'authorised', reviewStatus pending/rejected, status review_only/draft,
//     productionEnabled === false, draft === true) are strictly quarantined from the public catalog
//     and student retrieval path EVEN IF their reference ID is registered.
//   - Verbose pedagogical & review metadata omitted from the compact bundle (bloom, bloomAr,
//     evidence, optionIds, correctOptionId, answerKey, reviewFingerprint, reviewSha256,
//     reviewStatus, humanExpertVerified, rights) is preserved in a linked sidecar ledger keyed
//     by question ID (outside the Worker bundle — ZERO bytes added to worker.js).
//   - Supports isolated local draft-space idempotent imports (--draft-import <path> --draft-space <dir> --dry-run).
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {PRIMARY_MODELS} from './wisaa-bank/pack-primary.mjs';
import {MIDDLE_SECONDARY_MODELS} from './wisaa-bank/pack-middle-secondary.mjs';
import {QIYAS_NATIONAL_MODELS, QIYAS_NATIONAL_PASSAGES} from './wisaa-bank/pack-qiyas-national.mjs';
import {PAIRED_FORM_A_MAP, PAIRED_VARIANTS_B_MODELS} from './wisaa-bank/pack-paired-variants-b.mjs';
import {SEMESTER_VERIFIED_V7_MODELS} from './wisaa-bank/pack-semester-verified-v7.mjs';
import {CATALOG_ITEMS} from '../cloudflare/published81/wisaa/catalog-data.mjs';
import {
  CURRICULUM_REFERENCES,
  validateMapEntry,
  isQuarantinedDraft,
  canonicalReviewPayload,
  computeItemReviewFingerprint,
  isReviewRecordValidForItem,
} from '../cloudflare/published81/wisaa/catalog-semester.mjs';
import {compareExamVariants} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';

const root = path.resolve(import.meta.dirname, '..');
export const DEFAULT_OUT_PATH = path.join(root, 'cloudflare/published81/wisaa/catalog-expanded.mjs');
export const DEFAULT_SIDECAR_PATH = path.join(root, 'dist/catalog-metadata-sidecar.json');

const GRADE_META = {
  p1: {stage: 'primary', ar: 'الأول ابتدائي'},
  p2: {stage: 'primary', ar: 'الثاني ابتدائي'},
  p3: {stage: 'primary', ar: 'الثالث ابتدائي'},
  p4: {stage: 'primary', ar: 'الرابع ابتدائي'},
  p5: {stage: 'primary', ar: 'الخامس ابتدائي'},
  p6: {stage: 'primary', ar: 'السادس ابتدائي'},
  m1: {stage: 'middle', ar: 'الأول متوسط'},
  m2: {stage: 'middle', ar: 'الثاني متوسط'},
  m3: {stage: 'middle', ar: 'الثالث متوسط'},
  s1: {stage: 'secondary', ar: 'الأول ثانوي'},
  s2: {stage: 'secondary', ar: 'الثاني ثانوي'},
  s3: {stage: 'secondary', ar: 'الثالث ثانوي'},
};

const SUBJECT_AR = {
  reading: 'لغتي',
  math: 'الرياضيات',
  science: 'العلوم',
  english: 'اللغة الإنجليزية',
  islamic: 'الدراسات الإسلامية',
  social: 'الدراسات الاجتماعية',
  digital: 'المهارات الرقمية',
  critical: 'التفكير الناقد',
  physics: 'الفيزياء',
  chemistry: 'الكيمياء',
  biology: 'الأحياء',
  business: 'إدارة الأعمال والقانون',
  qudrat_quant: 'القدرات — القسم الكمي',
  qudrat_verbal: 'القدرات — القسم اللفظي',
  tahsili_sci: 'التحصيلي العلمي',
  tahsili_lit: 'التحصيلي الأدبي',
  step_en: 'كفايات الإنجليزية (STEP)',
  pedagogy: 'التربوي العام (الرخصة المهنية)',
  mawhiba_logic: 'المرونة العقلية والاستدلال',
};

const TRACK_GRADE_AR = {
  qudrat: 'المرحلة الثانوية — قدرات',
  tahsili: 'المرحلة الثانوية — تحصيلي',
  step: 'اختبار كفايات STEP',
  'professional-license': 'المعلمون — التربوي العام',
  mawhiba: 'الطلبة الموهوبون',
  foundational: 'تأسيس ومعالجة الفاقد',
};

const VALID_TRACKS = new Set(['general-ed', 'central-exams', 'qudrat', 'tahsili', 'step', 'professional-license', 'mawhiba', 'foundational']);
const VALID_EXAM_TYPES = new Set(['diagnostic', 'quiz', 'unit', 'midterm', 'final', 'central', 'qudrat', 'tahsili', 'step', 'license', 'mawhiba']);

export const normStem = s => String(s || '').toLowerCase()
  .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/[ىئئی]/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ک/g, 'ك')
  .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
  .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

const txt = v => (typeof v === 'string' ? v.trim() : '');

export function sha256Hex(str) {
  return createHash('sha256').update(String(str), 'utf8').digest('hex');
}

function resolveReferenceObj(ref, extraReferences = null) {
  if (!ref) return null;
  if (typeof ref === 'object') return ref;
  const key = txt(ref);
  if (!key) return null;
  if (CURRICULUM_REFERENCES[key]) return CURRICULUM_REFERENCES[key];
  if (extraReferences && Object.hasOwn(extraReferences, key)) return extraReferences[key];
  return null;
}

function resolvePreservedRights(it, m, batchMeta, refObj) {
  for (const src of [it?.curriculumMeta, it, m?.curriculumMeta, m, batchMeta]) {
    if (!src || typeof src !== 'object') continue;
    if (Object.hasOwn(src, 'rights') && src.rights !== undefined) {
      return txt(src.rights).toLowerCase() || 'unknown';
    }
    if (Object.hasOwn(src, 'rightsStatus') && src.rightsStatus !== undefined) {
      return txt(src.rightsStatus).toLowerCase() || 'unknown';
    }
  }
  if (refObj && typeof refObj === 'object' && Object.hasOwn(refObj, 'rights') && refObj.rights !== undefined) {
    return txt(refObj.rights).toLowerCase() || 'unknown';
  }
  return 'unverified_legacy';
}

function resolvePreservedReviewStatus(it, m, batchMeta) {
  for (const src of [it, it?.curriculumMeta, m, m?.curriculumMeta, batchMeta]) {
    if (!src || typeof src !== 'object') continue;
    if (Object.hasOwn(src, 'reviewStatus') && src.reviewStatus !== undefined) {
      return txt(src.reviewStatus).toLowerCase() || 'pending';
    }
  }
  if (batchMeta && Object.hasOwn(batchMeta, 'status') && batchMeta.status !== undefined) {
    return txt(batchMeta.status).toLowerCase() || 'pending';
  }
  return 'unreviewed_legacy';
}

function validateMapWithRefs(cm, extraReferences = null) {
  if (!cm || typeof cm !== 'object') return {ok: false, errors: ['missing_curriculum_meta']};
  const refObj = typeof cm.reference === 'string'
    ? (CURRICULUM_REFERENCES[cm.reference] || (extraReferences && Object.hasOwn(extraReferences, cm.reference) ? extraReferences[cm.reference] : null))
    : cm.reference;
  const probe = typeof cm.reference === 'string' && !CURRICULUM_REFERENCES[cm.reference] && refObj
    ? {...cm, reference: refObj}
    : cm;
  return validateMapEntry(probe);
}

/** Strict anti-fabrication guard for humanExpertVerified. */
export function auditHumanExpertClaim(obj, ctx, errors, {item = null, model = null} = {}) {
  if (!obj || typeof obj !== 'object') return false;
  if (obj.humanExpertVerified !== true) return false;
  const rec = obj.reviewRecord || obj.humanReviewRecord || null;
  if (isQuarantinedDraft(obj) || isQuarantinedDraft(model)) {
    errors.push(`${ctx}: fake_human_expert_verified (quarantined draft cannot be humanExpertVerified=true)`);
    return false;
  }
  if (!rec || rec.invalidated === true || rec.humanExpertVerified !== true || !txt(rec.reviewerId)) {
    errors.push(`${ctx}: fake_human_expert_verified (missing or invalidated signed human reviewer record)`);
    return false;
  }
  const check = isReviewRecordValidForItem(item || obj, rec, model);
  if (!check.valid) {
    errors.push(`${ctx}: fake_human_expert_verified (${check.reason})`);
    return false;
  }
  return true;
}

/** Validates optionIds, correctOptionId, and answerKey consistency when present on an item. */
export function auditOptionBinding(it, o, c, ictx, errors) {
  let optionIds = Array.from({length: o.length}, (_, i) => `opt_${i + 1}`);
  if (Object.hasOwn(it || {}, 'optionIds') && it.optionIds !== undefined) {
    if (!Array.isArray(it.optionIds) || it.optionIds.length !== o.length) {
      errors.push(`${ictx}: optionIds length mismatch`);
    } else {
      const cleaned = it.optionIds.map(x => txt(String(x ?? '')));
      if (cleaned.some(x => !x) || new Set(cleaned).size !== o.length) {
        errors.push(`${ictx}: invalid or duplicate optionIds`);
      } else {
        optionIds = cleaned;
      }
    }
  }
  const expectedCorrectOptionId = Number.isInteger(c) && c >= 0 && c < optionIds.length ? optionIds[c] : '';
  const expectedAnswerKey = Number.isInteger(c) && c >= 0 && c < o.length ? o[c] : '';
  if (Object.hasOwn(it || {}, 'correctOptionId') && it.correctOptionId !== undefined) {
    if (txt(String(it.correctOptionId)) !== expectedCorrectOptionId) {
      errors.push(`${ictx}: correctOptionId "${it.correctOptionId}" does not match c=${c} (${expectedCorrectOptionId})`);
    }
  }
  if (Object.hasOwn(it || {}, 'answerKey') && it.answerKey !== undefined) {
    if (txt(String(it.answerKey)) !== expectedAnswerKey) {
      errors.push(`${ictx}: answerKey "${it.answerKey}" does not match o[${c}] ("${expectedAnswerKey}")`);
    }
  }
  return {optionIds, correctOptionId: expectedCorrectOptionId, answerKey: expectedAnswerKey};
}

const ALLOWED_REVIEW_SET = new Set(['approved', 'authorised', 'published']);
const ALLOWED_STATUS_SET = new Set(['authorised', 'approved', 'published', 'active', 'proven', 'verified']);
const ALLOWED_RIGHTS_STATUS_SET = new Set(['authorised', 'original_authored_1447h']);

function collectQuarantineReasons(obj, prefix, reasons) {
  if (!obj || typeof obj !== 'object') return;
  const before = reasons.size;
  if (obj.productionEnabled === false) reasons.add(`${prefix}_production_disabled`);
  if (obj.draft === true) reasons.add(`${prefix}_draft`);
  if (Object.hasOwn(obj, 'status') && obj.status !== undefined) {
    const st = txt(obj.status).toLowerCase();
    if (!ALLOWED_STATUS_SET.has(st)) reasons.add(`${prefix}_status:${st || 'empty'}`);
  }
  if (Object.hasOwn(obj, 'reviewStatus') && obj.reviewStatus !== undefined) {
    const rs = txt(obj.reviewStatus).toLowerCase();
    if (!ALLOWED_REVIEW_SET.has(rs)) reasons.add(`${prefix}_review:${rs || 'empty'}`);
  }
  if (Object.hasOwn(obj, 'rightsStatus') && obj.rightsStatus !== undefined) {
    const br = txt(obj.rightsStatus).toLowerCase();
    if (!ALLOWED_RIGHTS_STATUS_SET.has(br)) reasons.add(`${prefix}_rights_status:${br || 'empty'}`);
  }
  if (Object.hasOwn(obj, 'rights') && obj.rights !== undefined) {
    const r = txt(obj.rights).toLowerCase();
    if (r !== 'authorised') reasons.add(`${prefix}_rights:${r || 'empty'}`);
  }
  if (obj.curriculumMeta && typeof obj.curriculumMeta === 'object' && isQuarantinedDraft(obj.curriculumMeta)) {
    const cmBefore = reasons.size;
    collectQuarantineReasons(obj.curriculumMeta, `${prefix}_cm`, reasons);
    if (reasons.size === cmBefore) reasons.add(`${prefix}_cm_quarantined`);
  }
  // Invariant: assessModelQuarantine can NEVER disagree with isQuarantinedDraft (even on falsy markers like '' or null).
  if (isQuarantinedDraft(obj) && reasons.size === before) {
    reasons.add(`${prefix}_quarantined`);
  }
}

/** Classifies whether a model (with its items and optional batch metadata) MUST be quarantined from public catalog. */
export function assessModelQuarantine(m, {batchMeta = null, extraReferences = null} = {}) {
  const reasons = new Set();
  if (batchMeta) collectQuarantineReasons(batchMeta, 'batch', reasons);
  if (m) collectQuarantineReasons(m, 'model', reasons);
  if (m?.curriculumMeta) {
    const mv = validateMapWithRefs({...m.curriculumMeta, _inline: true}, extraReferences);
    if (!mv.ok && mv.errors.some(er => er === 'rights' || er === 'review_status' || er === 'status_quarantined' || er === 'not_production_enabled' || er === 'draft_quarantined')) {
      for (const er of mv.errors) reasons.add(`model_cm_${er}`);
    }
  }
  for (const it of (m?.items || [])) {
    collectQuarantineReasons(it, 'item', reasons);
    if (it?.curriculumMeta) {
      const iv = validateMapWithRefs({...it.curriculumMeta, _inline: true}, extraReferences);
      if (!iv.ok && iv.errors.some(er => er === 'rights' || er === 'review_status' || er === 'status_quarantined' || er === 'not_production_enabled' || er === 'draft_quarantined')) {
        for (const er of iv.errors) reasons.add(`item_cm_${er}`);
      }
    }
  }
  return {quarantined: reasons.size > 0, reasons: [...reasons]};
}

/** Builds a rich linked sidecar entry keyed by question ID so zero pedagogical/review metadata is lost in compact builds. */
export function buildItemSidecarRecord(it, {
  id,
  model,
  batchMeta = null,
  extraReferences = null,
  publicAdmitted = false,
  quarantined = false,
  quarantineReasons = [],
  optionBinding = null,
  humanExpertVerified = false,
} = {}) {
  const cm = it?.curriculumMeta || model?.curriculumMeta || null;
  const refId = typeof cm?.reference === 'string' ? cm.reference : txt(cm?.reference?.id);
  const refObj = resolveReferenceObj(cm?.reference, extraReferences);
  const rights = resolvePreservedRights(it, model, batchMeta, refObj);
  const reviewStatus = resolvePreservedReviewStatus(it, model, batchMeta);
  const reviewFingerprint = computeItemReviewFingerprint(it, model);
  const reviewSha256 = sha256Hex(canonicalReviewPayload(it, model));
  const o = Array.isArray(it?.o) ? it.o.map(x => String(x ?? '').trim()) : [];
  const c = Number(it?.c);
  const ob = optionBinding || {
    optionIds: Array.isArray(it?.optionIds) ? it.optionIds.map(String) : Array.from({length: o.length}, (_, i) => `opt_${i + 1}`),
    correctOptionId: txt(it?.correctOptionId) || (Number.isInteger(c) && c >= 0 && c < o.length ? `opt_${c + 1}` : ''),
    answerKey: it?.answerKey !== undefined ? String(it.answerKey).trim() : (Number.isInteger(c) && c >= 0 && c < o.length ? o[c] : ''),
  };
  const evidence = {
    ...(it?.evidence && typeof it.evidence === 'object' ? it.evidence : (txt(it?.evidence) ? {noteAr: txt(it.evidence)} : {})),
    ...(refObj ? {
      referenceId: refId || txt(refObj.id) || null,
      titleAr: txt(refObj.titleAr) || null,
      issuer: txt(refObj.issuer) || null,
      edition: txt(String(refObj.edition ?? '')) || null,
      retrievedAt: txt(refObj.retrievedAt) || null,
      referenceRights: Object.hasOwn(refObj, 'rights') ? txt(refObj.rights).toLowerCase() : null,
      ...(refObj.url ? {url: refObj.url} : {}),
      ...(Array.isArray(refObj.supportingUrls) ? {supportingUrls: refObj.supportingUrls} : {}),
      ...(refObj.evidenceAr ? {evidenceAr: refObj.evidenceAr} : {}),
      ...(refObj.evidenceType ? {evidenceType: refObj.evidenceType} : {}),
      ...(refObj.officialAccess ? {officialAccess: refObj.officialAccess} : {}),
      ...(Object.hasOwn(refObj, 'officialCopyCheckedByExpert') ? {officialCopyCheckedByExpert: Boolean(refObj.officialCopyCheckedByExpert)} : {}),
    } : {}),
  };
  return {
    id,
    modelId: model?.id || null,
    batchId: batchMeta?.batchId || null,
    publicAdmitted: Boolean(publicAdmitted),
    quarantined: Boolean(quarantined),
    quarantineReasons: [...quarantineReasons],
    rights,
    reviewStatus,
    humanExpertVerified: Boolean(humanExpertVerified),
    isOfficialExam: false,
    bloom: txt(it?.bloom) || null,
    bloomAr: txt(it?.bloomAr) || null,
    blueprintBloom: txt(it?.blueprintBloom) || null,
    points: Number.isFinite(Number(it?.points)) ? Number(it.points) : 1,
    optionIds: ob.optionIds,
    correctOptionId: ob.correctOptionId,
    answerKey: ob.answerKey,
    c: Number.isInteger(c) ? c : null,
    evidence: Object.keys(evidence).length ? evidence : null,
    curriculumMeta: cm ? {
      gradeId: cm.gradeId || model?.gradeId || '',
      subject: cm.subject || model?.subject || '',
      semester: cm.semester ?? null,
      edition: cm.edition ? String(cm.edition) : null,
      reference: refId || null,
      lessonAr: txt(cm.lessonAr) || null,
      outcomeAr: txt(cm.outcomeAr) || null,
      rights,
    } : null,
    reviewFingerprint,
    reviewSha256,
  };
}

function getDefaultBaseModels() {
  return [...PRIMARY_MODELS, ...MIDDLE_SECONDARY_MODELS, ...QIYAS_NATIONAL_MODELS, ...PAIRED_VARIANTS_B_MODELS, ...SEMESTER_VERIFIED_V7_MODELS];
}

function collectExistingPublicStems(baseModels = getDefaultBaseModels()) {
  const stems = new Map();
  for (const [id, it] of Object.entries(CATALOG_ITEMS)) {
    if (it?.q) stems.set(normStem(it.q), `nafes:${id}`);
  }
  for (const m of baseModels) {
    for (let idx = 0; idx < (m.items || []).length; idx++) {
      const q = String(m.items[idx]?.q || '').trim();
      if (q) stems.set(`${m.subject}|${normStem(q)}`, `${m.id}[${idx}]`);
    }
  }
  return stems;
}

/**
 * Imports a draft batch (JSON file path or object, e.g., B01/Wisaa-V7-B01.json) into an isolated
 * local draft-space directory. Strictly idempotent across repeated imports, NEVER modifies
 * the public catalog, NEVER auto-promotes rights or humanExpertVerified, and invalidates any
 * stored prior review record when item content/options/key/reference/edition/semester changes.
 */
export async function importDraftBatchToSpace(batchOrPath, draftSpaceDir, {extraReferences = null} = {}) {
  if (!draftSpaceDir) throw new Error('draftSpaceDir is required for isolated draft import');
  let batch;
  let sourcePath = null;
  let sourceSha256 = null;
  if (typeof batchOrPath === 'string') {
    sourcePath = path.resolve(batchOrPath);
    const rawBytes = await fs.readFile(sourcePath, 'utf8');
    sourceSha256 = sha256Hex(rawBytes);
    batch = JSON.parse(rawBytes);
  } else if (batchOrPath && typeof batchOrPath === 'object') {
    batch = batchOrPath;
    sourceSha256 = sha256Hex(JSON.stringify(batch));
  } else {
    throw new Error('batchOrPath must be a JSON file path or draft batch object');
  }

  await fs.mkdir(draftSpaceDir, {recursive: true});
  const draftStorePath = path.join(draftSpaceDir, 'draft-store.json');
  const draftSidecarPath = path.join(draftSpaceDir, 'draft-sidecar.json');

  let store;
  try {
    store = JSON.parse(await fs.readFile(draftStorePath, 'utf8'));
  } catch {
    store = {
      schemaVersion: 'wisaa.draft-space.1',
      publicCatalogAdditions: 0,
      batches: {},
      references: {},
      models: {},
      items: {},
      reviews: {},
      sidecar: {items: {}, models: {}},
    };
  }

  const batchMeta = {
    schemaVersion: batch.schemaVersion || null,
    batchId: batch.batchId || 'draft-batch',
    status: batch.status ?? 'review_only',
    productionEnabled: batch.productionEnabled === true ? true : false,
    rightsStatus: batch.rightsStatus ?? 'pending',
    humanExpertVerifiedCount: 0,
    sourceSha256,
  };
  const batchRefs = {...(store.references || {}), ...(batch.references || {}), ...(extraReferences || {})};
  const publicStems = collectExistingPublicStems();
  const storeStemIndex = new Map();
  for (const [eid, eItem] of Object.entries(store.items || {})) {
    const sk = `${eItem.subject}|${normStem(eItem.q)}`;
    storeStemIndex.set(sk, eid);
  }

  const errors = [];
  let addedModels = 0, duplicateModelsSkipped = 0, updatedModels = 0;
  let addedItems = 0, duplicateItemsSkipped = 0, updatedItems = 0, invalidatedReviews = 0;

  for (const m of (Array.isArray(batch.models) ? batch.models : [])) {
    const ctx = `draft model ${m?.id || '?'}`;
    if (!m || typeof m.id !== 'string' || !/^ws-[a-z0-9-]{3,80}$/.test(m.id)) {
      errors.push(`${ctx}: invalid id`); continue;
    }
    auditHumanExpertClaim(m, ctx, errors, {model: m});
    const qCheck = assessModelQuarantine(m, {batchMeta, extraReferences: batchRefs});
    if (!qCheck.quarantined) {
      // Force-quarantine anything entering the draft-space importer; draft-space NEVER admits to public catalog.
      qCheck.quarantined = true;
      qCheck.reasons.push('draft_space_isolation');
    }

    const existingModel = store.models[m.id];
    let modelItemsChanged = false;
    const modelItemIds = [];
    const seenInModel = new Set();

    (m.items || []).forEach((it, idx) => {
      const iid = txt(it?.id) || `${m.id}-q${idx + 1}`;
      const ictx = `${ctx}[${idx}] (${iid})`;
      if (seenInModel.has(iid)) {
        errors.push(`${ictx}: duplicate item id inside model`);
        return;
      }
      seenInModel.add(iid);
      const q = String(it?.q || '').trim();
      const o = Array.isArray(it?.o) ? it.o.map(x => String(x ?? '').trim()) : [];
      const c = Number(it?.c);
      const e = String(it?.e || '').trim();
      const s = String(it?.s || '').trim();

      if (q.length < 6) errors.push(`${ictx}: stem too short`);
      if (o.length !== 4 || o.some(x => !x)) errors.push(`${ictx}: must have 4 non-empty options`);
      if (new Set(o).size !== 4) errors.push(`${ictx}: duplicate options`);
      if (!Number.isInteger(c) || c < 0 || c > 3) errors.push(`${ictx}: invalid c=${c}`);
      if (e.length < 6) errors.push(`${ictx}: explanation too short`);
      if (!s) errors.push(`${ictx}: missing skill`);
      if (/mveed/i.test([q, ...o, e, s, String(it?.h || ''), m.title].join(' '))) {
        errors.push(`${ictx}: forbidden competitor reference`);
      }

      const ob = auditOptionBinding(it, o, c, ictx, errors);
      const itemHumanVerified = auditHumanExpertClaim(it, ictx, errors, {item: it, model: m});

      const nq = normStem(q);
      const skey = `${m.subject}|${nq}`;
      if (publicStems.has(nq)) errors.push(`${ictx}: duplicates public Nafes item ${publicStems.get(nq)}`);
      if (publicStems.has(skey)) errors.push(`${ictx}: duplicates public expanded item ${publicStems.get(skey)}`);
      const existingByStem = storeStemIndex.get(skey);
      if (existingByStem && existingByStem !== iid) {
        errors.push(`${ictx}: duplicate stem with draft item ${existingByStem}`);
      }

      const sidecarRec = buildItemSidecarRecord(it, {
        id: iid,
        model: m,
        batchMeta,
        extraReferences: batchRefs,
        publicAdmitted: false,
        quarantined: true,
        quarantineReasons: qCheck.reasons,
        optionBinding: ob,
        humanExpertVerified: itemHumanVerified,
      });

      const prev = store.items[iid];
      if (prev && prev.reviewSha256 === sidecarRec.reviewSha256) {
        duplicateItemsSkipped += 1;
      } else if (prev) {
        updatedItems += 1;
        modelItemsChanged = true;
        const priorRev = store.reviews?.[iid];
        if (priorRev && priorRev.reviewFingerprint && priorRev.reviewFingerprint !== sidecarRec.reviewFingerprint) {
          invalidatedReviews += 1;
          store.reviews[iid] = {
            ...priorRev,
            invalidated: true,
            invalidationReason: 'fingerprint_mismatch_content_changed',
            previousFingerprint: priorRev.reviewFingerprint,
            previousSha256: priorRev.reviewSha256 || null,
            reviewFingerprint: null,
            fingerprint: null,
            reviewSha256: null,
            currentFingerprint: sidecarRec.reviewFingerprint,
            decision: 'invalidated',
            reviewStatus: 'pending',
            humanExpertVerified: false,
          };
          sidecarRec.reviewStatus = 'pending';
          sidecarRec.humanExpertVerified = false;
        }
        store.items[iid] = {
          ...it,
          id: iid,
          modelId: m.id,
          subject: m.subject,
          gradeId: m.gradeId,
          rights: sidecarRec.rights,
          reviewStatus: sidecarRec.reviewStatus,
          humanExpertVerified: false,
          reviewFingerprint: sidecarRec.reviewFingerprint,
          reviewSha256: sidecarRec.reviewSha256,
        };
        store.sidecar.items[iid] = sidecarRec;
        storeStemIndex.set(skey, iid);
      } else {
        addedItems += 1;
        modelItemsChanged = true;
        store.items[iid] = {
          ...it,
          id: iid,
          modelId: m.id,
          subject: m.subject,
          gradeId: m.gradeId,
          rights: sidecarRec.rights,
          reviewStatus: sidecarRec.reviewStatus,
          humanExpertVerified: false,
          reviewFingerprint: sidecarRec.reviewFingerprint,
          reviewSha256: sidecarRec.reviewSha256,
        };
        store.sidecar.items[iid] = sidecarRec;
        storeStemIndex.set(skey, iid);
      }
      modelItemIds.push(iid);
    });

    if (existingModel && !modelItemsChanged) {
      duplicateModelsSkipped += 1;
    } else {
      if (existingModel) updatedModels += 1;
      else addedModels += 1;
      store.models[m.id] = {
        ...m,
        batchId: batchMeta.batchId,
        productionEnabled: false,
        status: batchMeta.status || 'review_only',
        rights: resolvePreservedRights(null, m, batchMeta, resolveReferenceObj(m.curriculumMeta?.reference, batchRefs)),
        reviewStatus: resolvePreservedReviewStatus(null, m, batchMeta),
        humanExpertVerified: false,
        quarantined: true,
        quarantineReasons: qCheck.reasons,
        items: modelItemIds.map(id => store.items[id]),
      };
      store.sidecar.models[m.id] = {
        id: m.id,
        batchId: batchMeta.batchId,
        publicAdmitted: false,
        quarantined: true,
        quarantineReasons: qCheck.reasons,
        rights: store.models[m.id].rights,
        reviewStatus: store.models[m.id].reviewStatus,
        humanExpertVerified: false,
        proposedPairId: m.proposedPairId || null,
        variantCode: m.variantCode || null,
        coverageRow: m.coverageRow ?? null,
        itemIds: modelItemIds,
      };
    }
  }

  store.batches[batchMeta.batchId] = {
    ...batchMeta,
    sourcePath,
    importCount: (store.batches[batchMeta.batchId]?.importCount || 0) + 1,
    lastImportedAt: new Date().toISOString(),
  };
  store.references = batchRefs;
  store.publicCatalogAdditions = 0;

  if (errors.length === 0) {
    await fs.writeFile(draftStorePath, JSON.stringify(store, null, 2) + '\n', 'utf8');
    await fs.writeFile(draftSidecarPath, JSON.stringify({
      schemaVersion: 'wisaa.sidecar.1',
      generatedAt: new Date().toISOString(),
      publicCatalogAdditions: 0,
      summary: {
        draftModels: Object.keys(store.models).length,
        draftItems: Object.keys(store.items).length,
        humanExpertVerifiedCount: 0,
      },
      references: store.references,
      models: store.sidecar.models,
      items: store.sidecar.items,
    }, null, 2) + '\n', 'utf8');
  }

  return {
    ok: errors.length === 0,
    batchId: batchMeta.batchId,
    sourceSha256,
    addedModels,
    updatedModels,
    duplicateModelsSkipped,
    addedItems,
    updatedItems,
    duplicateItemsSkipped,
    invalidatedReviews,
    totalDraftModels: Object.keys(store.models).length,
    totalDraftItems: Object.keys(store.items).length,
    publicCatalogAdditions: 0,
    errors,
    draftStorePath,
    draftSidecarPath,
  };
}

/**
 * Builds and validates the expanded catalog + linked metadata sidecar ledger.
 * Strictly quarantines any draft / pending / rejected / productionEnabled:false models & items
 * so they NEVER enter public catalog models/items, NEVER inflate coverage, and NEVER auto-promote.
 */
export async function buildExpandedCatalog({
  baseModels = getDefaultBaseModels(),
  extraModels = [],
  draftBatches = [],
  draftSpaceDir = null,
  extraReferences = null,
  passages = QIYAS_NATIONAL_PASSAGES || {},
  writeFiles = false,
  dryRun = false,
  outPath = DEFAULT_OUT_PATH,
  sidecarPath = DEFAULT_SIDECAR_PATH,
} = {}) {
  const mergedReferences = {...CURRICULUM_REFERENCES, ...(extraReferences || {})};
  const candidateEntries = [];

  for (const m of baseModels) candidateEntries.push({model: m, batchMeta: null, fromDraftSource: false});
  for (const m of extraModels) candidateEntries.push({model: m, batchMeta: null, fromDraftSource: false});

  for (const b of draftBatches) {
    const batch = typeof b === 'string' ? JSON.parse(await fs.readFile(b, 'utf8')) : b;
    if (!batch || typeof batch !== 'object') continue;
    if (batch.references) Object.assign(mergedReferences, batch.references);
    const batchMeta = {
      batchId: batch.batchId || 'draft-batch',
      status: batch.status ?? 'review_only',
      productionEnabled: batch.productionEnabled === true ? true : false,
      rightsStatus: batch.rightsStatus ?? 'pending',
    };
    for (const m of (batch.models || [])) {
      candidateEntries.push({model: m, batchMeta, fromDraftSource: true});
    }
  }

  if (draftSpaceDir) {
    const storePath = path.join(draftSpaceDir, 'draft-store.json');
    try {
      const store = JSON.parse(await fs.readFile(storePath, 'utf8'));
      if (store.references) Object.assign(mergedReferences, store.references);
      for (const m of Object.values(store.models || {})) {
        const bm = store.batches?.[m.batchId] || {batchId: m.batchId || 'draft-space', status: 'review_only', productionEnabled: false, rightsStatus: 'pending'};
        candidateEntries.push({model: m, batchMeta: bm, fromDraftSource: true});
      }
    } catch {
      // Empty/missing draft space is valid when no drafts have been imported yet.
    }
  }

  const seenModelIds = new Set();
  const seenStems = new Map();
  const seenKeySigs = new Map();
  const unitMap = new Map();
  const units = [];
  const models = [];
  // Compact items dictionary: id -> [q, o, c, e, s, h, p?, cm?]
  // where cm (when present) is [semester, edition, refId, lessonAr, outcomeAr, rights]
  const items = {};

  const quarantinedModels = [];
  const quarantinedItems = {};
  const sidecarModels = {};
  const sidecarItems = {};

  const errors = [];
  const trackCounts = {};
  const trackSkills = {};
  const gradeCounts = {};
  const examTypeCounts = {};

  // Seed normalized Nafes catalog stems so expanded models never duplicate Nafes items either.
  const nafesStems = new Map();
  for (const [id, it] of Object.entries(CATALOG_ITEMS)) {
    if (it?.q) nafesStems.set(normStem(it.q), id);
  }

  for (const entry of candidateEntries) {
    const m = entry.model;
    const batchMeta = entry.batchMeta;
    const ctx = `model ${m?.id || '?'}`;
    if (!m || typeof m.id !== 'string' || !/^ws-[a-z0-9-]{3,80}$/.test(m.id)) {
      errors.push(`${ctx}: invalid id`); continue;
    }

    const qAssessment = assessModelQuarantine(m, {batchMeta, extraReferences: mergedReferences});
    const mustQuarantine = entry.fromDraftSource || qAssessment.quarantined;
    if (mustQuarantine) {
      const reasons = qAssessment.reasons.length ? qAssessment.reasons : ['draft_source_quarantined'];
      auditHumanExpertClaim(m, ctx, errors, {model: m});
      const qItemIds = [];
      (m.items || []).forEach((it, idx) => {
        const iid = txt(it?.id) || `${m.id}-q${idx + 1}`;
        const ictx = `${ctx}[${idx}]`;
        const o = Array.isArray(it?.o) ? it.o.map(x => String(x ?? '').trim()) : [];
        const c = Number(it?.c);
        const ob = auditOptionBinding(it, o, c, ictx, errors);
        const hv = auditHumanExpertClaim(it, ictx, errors, {item: it, model: m});
        const rec = buildItemSidecarRecord(it, {
          id: iid,
          model: m,
          batchMeta,
          extraReferences: mergedReferences,
          publicAdmitted: false,
          quarantined: true,
          quarantineReasons: reasons,
          optionBinding: ob,
          humanExpertVerified: hv,
        });
        quarantinedItems[iid] = rec;
        sidecarItems[iid] = rec;
        qItemIds.push(iid);
      });
      const refObj = resolveReferenceObj(m.curriculumMeta?.reference, mergedReferences);
      const qModRec = {
        id: m.id,
        batchId: batchMeta?.batchId || null,
        gradeId: m.gradeId || '',
        subject: m.subject || '',
        publicAdmitted: false,
        quarantined: true,
        quarantineReasons: reasons,
        rights: resolvePreservedRights(null, m, batchMeta, refObj),
        reviewStatus: resolvePreservedReviewStatus(null, m, batchMeta),
        humanExpertVerified: false,
        itemIds: qItemIds,
        count: qItemIds.length,
      };
      quarantinedModels.push(qModRec);
      sidecarModels[m.id] = qModRec;
      continue;
    }

    if (seenModelIds.has(m.id)) { errors.push(`${ctx}: duplicate id`); continue; }
    seenModelIds.add(m.id);

    if (!VALID_TRACKS.has(m.track)) errors.push(`${ctx}: invalid track "${m.track}"`);
    if (!VALID_EXAM_TYPES.has(m.examType)) errors.push(`${ctx}: invalid examType "${m.examType}"`);
    if (!SUBJECT_AR[m.subject]) errors.push(`${ctx}: unknown subject "${m.subject}"`);
    if (m.gradeId && !GRADE_META[m.gradeId]) errors.push(`${ctx}: unknown gradeId "${m.gradeId}"`);
    if (!Array.isArray(m.items) || m.items.length < 8) errors.push(`${ctx}: needs >= 8 items, got ${m.items?.length || 0}`);
    const modelHumanVerified = auditHumanExpertClaim(m, ctx, errors, {model: m});

    const gm = m.gradeId ? GRADE_META[m.gradeId] : null;
    const stage = gm ? gm.stage : (m.stage || 'secondary');
    const gradeAr = gm ? gm.ar : (TRACK_GRADE_AR[m.track] || 'مسار وطني');
    const subjectAr = (m.subject === 'reading' && m.gradeId && m.gradeId.startsWith('s'))
      ? 'الكفايات اللغوية'
      : (m.subject === 'digital' && m.gradeId && m.gradeId.startsWith('s'))
        ? 'التقنية الرقمية'
        : SUBJECT_AR[m.subject];

    const unitKey = `${m.gradeId || m.track}|${m.subject}|${m.unitAr}`;
    let unitId = unitMap.get(unitKey);
    if (!unitId) {
      unitId = `wsu-${units.length + 1}`;
      unitMap.set(unitKey, unitId);
      units.push({id: unitId, gradeId: m.gradeId || '', track: m.track, subject: m.subject, title: String(m.unitAr || m.title).trim()});
    }

    const itemIds = [];
    const modelSkills = new Set();
    const trackSkSet = (trackSkills[m.track] ||= new Set());

    (m.items || []).forEach((it, idx) => {
      const ictx = `${ctx}[${idx}]`;
      const q = String(it?.q || '').trim();
      const o = Array.isArray(it?.o) ? it.o.map(x => String(x ?? '').trim()) : [];
      const c = Number(it?.c);
      const e = String(it?.e || '').trim();
      const s = String(it?.s || '').trim();
      const h = String(it?.h || '').trim();
      const p = it?.p ? String(it.p).trim() : '';

      if (q.length < 6) errors.push(`${ictx}: stem too short`);
      if (o.length !== 4 || o.some(x => !x)) errors.push(`${ictx}: must have 4 non-empty options`);
      if (new Set(o).size !== 4) errors.push(`${ictx}: duplicate options ${JSON.stringify(o)}`);
      if (!Number.isInteger(c) || c < 0 || c > 3) errors.push(`${ictx}: invalid c=${c}`);
      if (e.length < 6) errors.push(`${ictx}: explanation too short`);
      if (!s) errors.push(`${ictx}: missing skill`);
      if (p && !passages[p]) errors.push(`${ictx}: missing passage "${p}"`);
      if (/mveed/i.test([q, ...o, e, s, h, m.title].join(' '))) errors.push(`${ictx}: forbidden competitor reference`);

      const ob = auditOptionBinding(it, o, c, ictx, errors);
      const itemHumanVerified = auditHumanExpertClaim(it, ictx, errors, {item: it, model: m});

      const skey = `${m.subject}|${normStem(q)}`;
      if (seenStems.has(skey)) errors.push(`${ictx}: duplicate stem with ${seenStems.get(skey)}: "${q.slice(0, 60)}"`);
      else seenStems.set(skey, ictx);
      if (nafesStems.has(normStem(q))) errors.push(`${ictx}: duplicates Nafes item ${nafesStems.get(normStem(q))}: "${q.slice(0, 60)}"`);

      let compactCm = null;
      if (it?.curriculumMeta) {
        const vcm = validateMapWithRefs({...it.curriculumMeta, _inline: true}, mergedReferences);
        if (!vcm.ok) errors.push(`${ictx}: invalid curriculumMeta (${vcm.errors.join(',')})`);
        else {
          const refObj = resolveReferenceObj(it.curriculumMeta.reference, mergedReferences);
          const itemRights = resolvePreservedRights(it, m, null, refObj);
          compactCm = [
            it.curriculumMeta.semester,
            String(it.curriculumMeta.edition),
            String(it.curriculumMeta.reference),
            it.curriculumMeta.lessonAr,
            it.curriculumMeta.outcomeAr,
            itemRights,
          ];
        }
      }

      const iid = `${m.id}-q${idx + 1}`;
      itemIds.push(iid);
      modelSkills.add(s);
      trackSkSet.add(s);
      const tuple = [q, o, c, e, s, h];
      if (p || compactCm) tuple.push(p || '');
      if (compactCm) tuple.push(compactCm);
      items[iid] = tuple;

      sidecarItems[iid] = buildItemSidecarRecord(it, {
        id: iid,
        model: m,
        batchMeta: null,
        extraReferences: mergedReferences,
        publicAdmitted: true,
        quarantined: false,
        quarantineReasons: [],
        optionBinding: ob,
        humanExpertVerified: itemHumanVerified,
      });
    });

    // KEY-01 build-time guardrails across ALL public models:
    // zero cyclic/periodic patterns (from any start index), zero runs >= 3, zero dominant-letter skew >= 50%,
    // distinct key vectors across all finals, and zero extreme option-length giveaways on finals.
    const keys = (m.items || []).map(x => Number(x.c));
    if (keys.length >= 5) {
      const cycFwd = keys.every((e, k, a) => e === (a[0] + k) % 4);
      const cycBwd = keys.every((e, k, a) => e === ((a[0] - k) % 4 + 4) % 4);
      const periodic = [1, 2, 3, 4].some(p => keys.length >= Math.max(5, p + 2) && keys.every((e, k, a) => e === a[k % p]));
      if (cycFwd || cycBwd || periodic) {
        errors.push(`${ctx}: cyclic/periodic answer key sequence detected (${keys.join('')})`);
      }
      let bestRun = 1;
      let curRun = 1;
      for (let k = 1; k < keys.length; k++) {
        curRun = keys[k] === keys[k - 1] ? curRun + 1 : 1;
        if (curRun > bestRun) bestRun = curRun;
      }
      if (bestRun >= 3) errors.push(`${ctx}: answer-key run length ${bestRun} >= 3 (${keys.join('')})`);
      const keyCounts = [0, 0, 0, 0];
      keys.forEach(k => { if (k >= 0 && k < 4) keyCounts[k]++; });
      if (Math.max(...keyCounts) / keys.length >= 0.5) {
        errors.push(`${ctx}: dominant-letter skew (${keyCounts.join('/')})`);
      }
    }
    if (m.examType === 'final') {
      const keySig = keys.join(',');
      if (seenKeySigs.has(keySig)) errors.push(`${ctx}: duplicates final answer-key template of ${seenKeySigs.get(keySig)}`);
      else seenKeySigs.set(keySig, m.id);
      let longestCnt = 0;
      for (const it of (m.items || [])) {
        const lens = (it.o || []).map(x => String(x || '').trim().length);
        const cl = lens[it.c] || 0;
        const mx = Math.max(...lens);
        const avgO = lens.filter((_, j) => j !== it.c).reduce((a, b) => a + b, 0) / Math.max(1, lens.length - 1);
        if (cl === mx && lens.filter(x => x === mx).length === 1) longestCnt++;
        if (avgO > 0 && cl >= avgO * 1.6 && cl >= 20) {
          errors.push(`${ctx}: extreme option-length cue (${cl} vs avg ${avgO.toFixed(1)}) on "${String(it.o[it.c]).slice(0, 40)}"`);
        }
      }
      if ((m.items || []).length >= 5 && longestCnt / m.items.length >= 0.6) {
        errors.push(`${ctx}: strictly-longest correct answer skew (${longestCnt}/${m.items.length})`);
      }
    }
    let modelCm = null;
    if (m.curriculumMeta) {
      const mv = validateMapWithRefs({...m.curriculumMeta, _inline: true}, mergedReferences);
      if (!mv.ok) errors.push(`${ctx}: invalid model curriculumMeta (${mv.errors.join(',')})`);
      else {
        const mRefObj = resolveReferenceObj(m.curriculumMeta.reference, mergedReferences);
        const mRights = resolvePreservedRights(null, m, null, mRefObj);
        modelCm = [
          m.curriculumMeta.semester,
          String(m.curriculumMeta.edition),
          String(m.curriculumMeta.reference),
          m.curriculumMeta.lessonAr,
          m.curriculumMeta.outcomeAr,
          mRights,
        ];
      }
    }

    const pairMeta = PAIRED_FORM_A_MAP[m.id] || null;
    const verifiedVariantPairId = m.verifiedVariantPairId || pairMeta?.pairId || '';
    const variantCode = m.variantCode || pairMeta?.variantCode || '';
    const secondaryTrack = m.secondaryTrack || pairMeta?.secondaryTrack || '';

    const modOut = {
      id: m.id,
      title: String(m.title).trim(),
      track: m.track,
      examType: m.examType,
      source: 'wisaa_original_bank',
      stage,
      gradeId: m.gradeId || '',
      gradeAr,
      subject: m.subject,
      subjectAr,
      unitId,
      unitAr: String(m.unitAr || m.title).trim(),
      term: [1, 2, 3].includes(Number(m.term)) ? Number(m.term) : 1,
      durationMin: Number(m.durationMin) || Math.max(15, itemIds.length * 2),
      skills: [...modelSkills],
      items: itemIds,
      count: itemIds.length,
      humanExpertVerified: modelHumanVerified,
      ...(verifiedVariantPairId ? {verifiedVariantPairId, variantCode} : {}),
      ...(secondaryTrack ? {secondaryTrack} : {}),
      ...(modelCm ? {cm: modelCm} : {}),
    };
    models.push(modOut);
    sidecarModels[m.id] = {
      id: m.id,
      batchId: null,
      gradeId: m.gradeId || '',
      subject: m.subject || '',
      publicAdmitted: true,
      quarantined: false,
      quarantineReasons: [],
      rights: modelCm ? modelCm[5] : 'unverified_legacy',
      reviewStatus: resolvePreservedReviewStatus(null, m, null),
      humanExpertVerified: modelHumanVerified,
      itemIds,
      count: itemIds.length,
    };

    trackCounts[m.track] = (trackCounts[m.track] || 0) + itemIds.length;
    gradeCounts[m.gradeId || m.track] = (gradeCounts[m.gradeId || m.track] || 0) + 1;
    examTypeCounts[m.examType] = (examTypeCounts[m.examType] || 0) + 1;
  }

  // Verify every declared A/B independent variant pair with compareExamVariants + rejected weight-swap check.
  const pairGroups = new Map();
  for (const m of models) {
    if (!m.verifiedVariantPairId) continue;
    const arr = pairGroups.get(m.verifiedVariantPairId) || [];
    arr.push(m);
    pairGroups.set(m.verifiedVariantPairId, arr);
  }
  const verifiedPairsSummary = [];
  for (const [pairId, grp] of pairGroups.entries()) {
    const mA = grp.find(x => x.variantCode === 'A');
    const mB = grp.find(x => x.variantCode === 'B');
    if (!mA || !mB) { errors.push(`pair ${pairId}: missing Form A or Form B`); continue; }
    const toForm = (mod, code) => ({
      formCode: code,
      questions: mod.items.map((iid, idx) => {
        const t = items[iid];
        return {id: iid, type: 'mcq', stem: t[0], options: t[1], correctIndex: t[2], answerKey: t[1][t[2]], skillId: t[4], difficulty: 'medium', points: 1, sectionId: 'sec_1', slot: idx + 1, ...(t[6] ? {passageId: t[6]} : {})};
      }),
    });
    const fA = toForm(mA, 'أ');
    const fB = toForm(mB, 'ب');
    const cmp = compareExamVariants(fA, fB);
    if (!cmp.equivalent || cmp.verdict !== 'approved_blueprint_equivalent' || cmp.overlapCount !== 0) {
      errors.push(`pair ${pairId}: failed equivalence (${cmp.verdict}, overlap=${cmp.overlapCount}, mismatched=${JSON.stringify(cmp.mismatchedSlots.slice(0, 3))})`);
    }
    const fBSwap = {
      formCode: 'ب',
      questions: fB.questions.map((q, idx) => idx === 0 ? {...q, points: 1.5} : idx === 1 ? {...q, points: 0.5} : q),
    };
    const swapCmp = compareExamVariants(fA, fBSwap);
    if (swapCmp.equivalent || swapCmp.verdict !== 'rejected_item_weight_mismatch') {
      errors.push(`pair ${pairId}: weight-swap negative check did not reject (${swapCmp.verdict})`);
    }
    verifiedPairsSummary.push({pairId, formA: mA.id, formB: mB.id, itemsPerForm: mA.count, overlapCount: cmp.overlapCount, verdict: cmp.verdict, weightSwapVerdict: swapCmp.verdict});
  }

  const payload = {
    generatedAt: new Date().toISOString().slice(0, 10),
    units,
    models,
    items,
    passages,
  };

  const jsonStr = JSON.stringify(payload);
  // IMPORTANT: expandCm reads explicit c[5] and NEVER hardcodes/auto-promotes rights to 'authorised'.
  const code = `// Auto-generated by scripts/build-wisaa-expanded-catalog.mjs — DO NOT EDIT BY HAND.
// Original Wisa'a practice models across all 12 Saudi grades, Masarat, Finals, Central, Qiyas, STEP & License.
// Lazy JSON.parse keeps Cloudflare Worker cold-start fast (<5ms) and compact in bundle size.
const RAW = ${JSON.stringify(jsonStr)};
let cache = null;
export function loadExpandedCatalog() {
  if (cache) return cache;
  const d = JSON.parse(RAW);
  const expandCm = (c, gradeId, subject) => c ? {gradeId, subject, semester: c[0], edition: c[1], reference: c[2], lessonAr: c[3], outcomeAr: c[4], rights: c[5] ?? 'unknown'} : null;
  const modelsOut = d.models.map(m => {
    if (!m.cm) return m;
    const {cm, ...rest} = m;
    return {...rest, curriculumMeta: expandCm(cm, m.gradeId, m.subject)};
  });
  const modelByItem = new Map();
  for (const m of modelsOut) for (const iid of m.items) modelByItem.set(iid, m);
  const itemsObj = Object.create(null);
  for (const [id, t] of Object.entries(d.items)) {
    const it = {q: t[0], o: t[1], c: t[2], e: t[3], s: t[4], h: t[5] || ''};
    if (t[6]) it.p = t[6];
    if (t[7]) {
      const m = modelByItem.get(id);
      it.curriculumMeta = expandCm(t[7], m?.gradeId || '', m?.subject || '');
    }
    itemsObj[id] = it;
  }
  cache = {generatedAt: d.generatedAt, units: d.units, models: modelsOut, items: itemsObj, passages: d.passages};
  return cache;
}
`;

  const sidecar = {
    schemaVersion: 'wisaa.catalog-sidecar.1',
    generatedAt: new Date().toISOString(),
    workerBundleBytesAdded: 0,
    summary: {
      publicModels: models.length,
      publicItems: Object.keys(items).length,
      quarantinedModels: quarantinedModels.length,
      quarantinedItems: Object.keys(quarantinedItems).length,
      humanExpertVerifiedModels: models.filter(m => m.humanExpertVerified === true).length,
      humanExpertVerifiedItems: Object.values(sidecarItems).filter(x => x.humanExpertVerified === true).length,
      autoPromotedCount: 0,
    },
    references: mergedReferences,
    models: sidecarModels,
    items: sidecarItems,
  };

  if (errors.length === 0 && writeFiles && !dryRun) {
    await fs.mkdir(path.dirname(outPath), {recursive: true});
    await fs.writeFile(outPath, code, 'utf8');
    if (sidecarPath) {
      await fs.mkdir(path.dirname(sidecarPath), {recursive: true});
      await fs.writeFile(sidecarPath, JSON.stringify(sidecar, null, 2) + '\n', 'utf8');
    }
  }

  const rawBytes = Buffer.byteLength(code, 'utf8');
  const gzBytes = zlib.gzipSync(Buffer.from(code, 'utf8')).length;
  const trackSummary = {};
  for (const k of Object.keys(trackCounts)) {
    trackSummary[k] = {items: trackCounts[k], skills: trackSkills[k].size};
  }

  return {
    ok: errors.length === 0,
    errors,
    dryRun: Boolean(dryRun),
    wroteFiles: Boolean(errors.length === 0 && writeFiles && !dryRun),
    outPath: path.relative(root, outPath),
    sidecarPath: sidecarPath ? path.relative(root, sidecarPath) : null,
    models: models.length,
    units: units.length,
    items: Object.keys(items).length,
    passages: Object.keys(passages).length,
    quarantinedModelsCount: quarantinedModels.length,
    quarantinedItemsCount: Object.keys(quarantinedItems).length,
    quarantinedModels,
    quarantinedItems,
    rawKB: Math.round(rawBytes / 1024),
    gzipKB: Math.round(gzBytes / 1024),
    trackSummary,
    gradeCounts,
    examTypeCounts,
    verifiedVariantPairs: verifiedPairsSummary.length,
    verifiedPairsSummary,
    payload,
    code,
    sidecar,
  };
}

function parseCliArgs(argv) {
  const opts = {
    dryRun: false,
    outPath: DEFAULT_OUT_PATH,
    sidecarPath: DEFAULT_SIDECAR_PATH,
    draftImport: null,
    draftSpace: null,
    repeat: 1,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--out' && argv[i + 1]) opts.outPath = path.resolve(argv[++i]);
    else if (a === '--sidecar-out' && argv[i + 1]) opts.sidecarPath = path.resolve(argv[++i]);
    else if (a === '--draft-import' && argv[i + 1]) opts.draftImport = path.resolve(argv[++i]);
    else if (a === '--draft-space' && argv[i + 1]) opts.draftSpace = path.resolve(argv[++i]);
    else if (a === '--repeat' && argv[i + 1]) opts.repeat = Math.max(1, Number(argv[++i]) || 1);
  }
  return opts;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const cli = parseCliArgs(process.argv.slice(2));
  if (cli.draftImport) {
    const draftSpaceDir = cli.draftSpace || path.join(root, 'dist', 'draft-space-local');
    const importRuns = [];
    for (let r = 0; r < cli.repeat; r++) {
      importRuns.push(await importDraftBatchToSpace(cli.draftImport, draftSpaceDir));
    }
    const buildRes = await buildExpandedCatalog({
      draftSpaceDir,
      writeFiles: false,
      dryRun: true,
      outPath: cli.outPath,
      sidecarPath: cli.sidecarPath,
    });
    const ok = importRuns.every(x => x.ok) && buildRes.ok;
    console.log(JSON.stringify({
      ok,
      mode: 'draft_import_dry_run',
      draftImport: cli.draftImport,
      draftSpaceDir,
      importRuns,
      catalogBuild: {
        ok: buildRes.ok,
        publicModels: buildRes.models,
        publicItems: buildRes.items,
        quarantinedModelsCount: buildRes.quarantinedModelsCount,
        quarantinedItemsCount: buildRes.quarantinedItemsCount,
        sidecarSummary: buildRes.sidecar.summary,
      },
    }, null, 2));
    if (!ok) process.exit(1);
  } else {
    const res = await buildExpandedCatalog({
      writeFiles: !cli.dryRun,
      dryRun: cli.dryRun,
      outPath: cli.outPath,
      sidecarPath: cli.sidecarPath,
    });
    if (!res.ok) {
      console.error(`CATALOG EXPANSION VALIDATION FAILED (${res.errors.length} errors):`);
      console.error(res.errors.slice(0, 40).join('\n'));
      process.exit(1);
    }
    console.log(JSON.stringify({
      ok: res.ok,
      dryRun: res.dryRun,
      wroteFiles: res.wroteFiles,
      outPath: res.outPath,
      sidecarPath: res.sidecarPath,
      models: res.models,
      units: res.units,
      items: res.items,
      passages: res.passages,
      quarantinedModelsCount: res.quarantinedModelsCount,
      quarantinedItemsCount: res.quarantinedItemsCount,
      rawKB: res.rawKB,
      gzipKB: res.gzipKB,
      trackSummary: res.trackSummary,
      gradeCounts: res.gradeCounts,
      examTypeCounts: res.examTypeCounts,
      verifiedVariantPairs: res.verifiedVariantPairs,
      verifiedPairsSummary: res.verifiedPairsSummary,
      sidecarSummary: res.sidecar.summary,
    }, null, 2));
  }
}
