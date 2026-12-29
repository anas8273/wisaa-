// Feature: Saudi Table of Specifications Builder (/wisaa/blueprint) & Smart Bank Exam Assembler (/wisaa/builder).
// Pure ESM for Cloudflare Workers (zero node:* imports). Strict key isolation: public endpoints
// (/facets, /assemble, /sheet.docx) NEVER expose answer keys (`c`, `answerKey`, `correctIndex`, `e`).
// Answer key Word export (/key.docx) and saving a student-link assessment (/save-assessment) are strictly teacher-auth gated.
import blueprintCss from './blueprint.css?raw';
import blueprintJs from './blueprint-client.js?raw';
import builderJs from './builder-client.js?raw';
import {
  STAGES, GRADES, SUBJECTS, MODELS, UNITS as CATALOG_UNITS, gradeById, subjectById, fullItem, passageById, itemKind, normImgUrl, FORM_LABELS,
  DEFAULT_SEMESTER_INDEX, ACTIVE_EDITION, SEMESTER_PROVEN, semesterInfo, semesterMatch,
  preloadCatalogScope, preloadOffloadedPacksForIds,
} from './catalog-lib.mjs';
import {
  buildArabicDocx as fallbackBuildArabicDocx, buildExamSheetDocx, buildExamKeyDocx, normalizeSaudiPrintOpts, fetchLocalSvgAssets, DOCX_MIME,
} from './docx-export.mjs';
import {WISAA_MONO_PRINT_SVG, isEnglishQuestions} from './doc-math-qr.mjs';
import {renderBlueprintPage, renderBuilderPage} from './blueprint-pages.mjs';
import {fetchExamPrintAssets} from './exam-print-assets.mjs';

const CSS = 'text/css; charset=utf-8';
const JS = 'application/javascript; charset=utf-8';

export const assets = {
  '/wisaa/blueprint.css': {type: CSS, body: blueprintCss},
  '/wisaa/blueprint-client.js': {type: JS, body: blueprintJs},
  '/wisaa/builder-client.js': {type: JS, body: builderJs},
};

export function staticAsset(path) {
  return Object.hasOwn(assets, path) ? assets[path] : null;
}

export const EXAM_TYPES = Object.freeze([
  {id: 'final', ar: 'اختبار نهائي'},
  {id: 'midterm', ar: 'اختبار فتري'},
  {id: 'central', ar: 'اختبار مركزي'},
  {id: 'unit', ar: 'اختبار وحدة / قصير'},
]);

const EXAM_TYPE_MAP = new Map(EXAM_TYPES.map(t => [t.id, t.ar]));
const BLOOM_KEYS = ['remember', 'understand', 'apply', 'analyze'];
const BLOOM_LABELS = Object.freeze({
  remember: 'تذكر',
  understand: 'فهم',
  apply: 'تطبيق',
  analyze: 'تحليل وتقويم',
});
const LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];
const FIXED_ORDER = /ما سبق|كلاهما|لا شيء مما|جميع الإجابات|كل ما ذكر/;
const BLUEPRINT_FOOTER_AR = 'جدول مواصفات مُعدّ عبر وِساع — يُراجَع وفق دليل توزيع الدرجات المعتمد في مدرستك';

const AR = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
const clip = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const fmtNum = n => {
  const num = Number(n);
  if (!Number.isFinite(num)) return '٠';
  const s = Number.isInteger(num) ? String(num) : String(Math.round(num * 100) / 100).replace(/\.0+$/, '');
  return AR(s).replace('.', '٫');
};

// ---------- Deterministic PRNG (FNV-1a + Mulberry32) ----------
function hash32(str) {
  let h = 2166136261 >>> 0;
  const s = String(str ?? '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleWith(arr, rand) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------- Exact Hamilton / Largest-Remainder Allocation ----------
export function hamiltonAllocate(weights, targetInt) {
  const n = weights.length;
  const tgt = Math.max(0, Math.round(Number(targetInt) || 0));
  const clean = weights.map(w => Math.max(0, Number(w) || 0));
  const sum = clean.reduce((a, b) => a + b, 0);
  if (!n || tgt <= 0 || sum <= 0) return new Array(n).fill(0);
  const exact = clean.map(w => (w / sum) * tgt);
  const floors = exact.map(v => Math.floor(v));
  let rem = tgt - floors.reduce((a, b) => a + b, 0);
  const order = exact
    .map((v, i) => ({i, frac: v - floors[i], w: clean[i]}))
    .sort((a, b) => (b.frac - a.frac) || (b.w - a.w) || (a.i - b.i));
  for (let k = 0; k < rem && k < order.length; k++) {
    floors[order[k].i] += 1;
  }
  return floors;
}

/**
 * Computes an exact Saudi Table of Specifications using 2D Hamilton / controlled largest-remainder
 * allocation so:
 *   - every row sum === unit question total,
 *   - every column sum === Bloom level question total,
 *   - grand total === exact totalQuestions,
 *   - displayed unit weights (tenths) sum to 100.0%,
 *   - unit marks (in 0.5 or 0.25 steps) sum to exact totalMarks.
 */
export function computeBlueprintTable({units = [], totalQuestions = 20, totalMarks = 20, bloom = {}} = {}) {
  const cleanUnits = (Array.isArray(units) ? units : [])
    .slice(0, 30)
    .map((u, idx) => ({
      id: clip(u?.id || u?.unitId, 120) || `custom_unit_${idx + 1}`,
      learningOutcomeId: clip(u?.learningOutcomeId, 120),
      title: clip(u?.title, 120) || `الوحدة ${AR(idx + 1)}`,
      periods: Math.max(0.5, Math.min(200, Number(u?.periods) || 0)),
    }))
    .filter(u => Number.isFinite(u.periods) && u.periods > 0);

  if (!cleanUnits.length) {
    return {ok: false, error: 'units_required', messageAr: 'أضف وحدة دراسية واحدة على الأقل مع عدد حصص موجب.'};
  }

  const totalQ = Math.max(5, Math.min(60, Math.round(Number(totalQuestions) || 20)));
  const rawMarks = Number(totalMarks);
  const marksClamped = Number.isFinite(rawMarks) ? Math.max(5, Math.min(100, rawMarks)) : 20;
  // Use 0.5-mark granularity if totalMarks is a half-integer, otherwise 0.25-mark granularity.
  const markUnitsPerOne = Math.abs(marksClamped * 2 - Math.round(marksClamped * 2)) < 1e-6 ? 2 : 4;
  const totalMarkSteps = Math.round(marksClamped * markUnitsPerOne);
  const exactTotalMarks = totalMarkSteps / markUnitsPerOne;

  const bloomVals = BLOOM_KEYS.map(k => {
    const v = Math.round(Number(bloom?.[k] ?? 0));
    return Number.isFinite(v) && v >= 0 && v <= 100 ? v : -1;
  });
  const bloomSum = bloomVals.reduce((a, b) => a + b, 0);
  if (bloomVals.some(v => v < 0) || bloomSum !== 100) {
    return {
      ok: false,
      error: 'invalid_bloom_weights',
      messageAr: 'يجب أن يكون مجموع أوزان المستويات المعرفية مساويًا لـ 100% بالضبط.',
      bloomSum,
    };
  }

  const periods = cleanUnits.map(u => u.periods);
  const totalPeriods = Math.round(periods.reduce((a, b) => a + b, 0) * 100) / 100;
  const weightTenths = hamiltonAllocate(periods, 1000);
  const rowTotals = hamiltonAllocate(periods, totalQ);
  const colTotals = hamiltonAllocate(bloomVals, totalQ);
  const markStepAlloc = hamiltonAllocate(periods, totalMarkSteps);

  // Initial row-wise Hamilton allocation guarantees every row sums to rowTotals[i].
  const matrix = rowTotals.map(rq => hamiltonAllocate(bloomVals, rq));
  const ideal = cleanUnits.map((_, i) =>
    bloomVals.map(bw => (periods[i] / totalPeriods) * (bw / 100) * totalQ));

  // Rebalance columns by moving 1 question within a single row from an over-allocated column
  // to an under-allocated column, choosing the row with minimum squared deviation from ideal.
  // Preserves all row sums and converges strictly to exact colTotals.
  const maxIter = totalQ * 4 + 16;
  for (let iter = 0; iter < maxIter; iter++) {
    const curCols = [0, 0, 0, 0];
    for (let i = 0; i < matrix.length; i++) {
      for (let j = 0; j < 4; j++) curCols[j] += matrix[i][j];
    }
    const overCols = [];
    const underCols = [];
    for (let j = 0; j < 4; j++) {
      if (curCols[j] > colTotals[j]) overCols.push(j);
      else if (curCols[j] < colTotals[j]) underCols.push(j);
    }
    if (!overCols.length || !underCols.length) break;

    let bestMove = null;
    for (const cOver of overCols) {
      for (const cUnder of underCols) {
        for (let r = 0; r < matrix.length; r++) {
          if (matrix[r][cOver] <= 0) continue;
          const score = (matrix[r][cOver] - ideal[r][cOver]) - (matrix[r][cUnder] - ideal[r][cUnder]);
          if (!bestMove || score > bestMove.score) {
            bestMove = {r, cOver, cUnder, score};
          }
        }
      }
    }
    if (!bestMove) break;
    matrix[bestMove.r][bestMove.cOver] -= 1;
    matrix[bestMove.r][bestMove.cUnder] += 1;
  }

  const rows = cleanUnits.map((u, i) => ({
    id: u.id,
    learningOutcomeId: u.learningOutcomeId,
    title: u.title,
    periods: u.periods,
    weightPct: weightTenths[i] / 10,
    remember: matrix[i][0],
    understand: matrix[i][1],
    apply: matrix[i][2],
    analyze: matrix[i][3],
    questions: rowTotals[i],
    marks: markStepAlloc[i] / markUnitsPerOne,
  }));

  const totals = {
    periods: totalPeriods,
    weightPct: 100,
    remember: colTotals[0],
    understand: colTotals[1],
    apply: colTotals[2],
    analyze: colTotals[3],
    questions: totalQ,
    marks: exactTotalMarks,
  };

  return {
    ok: true,
    totalQuestions: totalQ,
    totalMarks: exactTotalMarks,
    bloom: {
      remember: bloomVals[0],
      understand: bloomVals[1],
      apply: bloomVals[2],
      analyze: bloomVals[3],
    },
    rows,
    totals,
  };
}

// ---------- Lazy Memoized Catalog Index (Non-Reassessment, Zero Key Exposure) ----------
let CATALOG_INDEX = null;
let CATALOG_INDEX_VERSION = -1;

function isReassessmentRef(str) {
  return /reassess/i.test(String(str || ''));
}

function getCatalogIndex() {
  const version = MODELS.reduce((sum, model) => sum + (model.offloadedV8 && model.contentLoaded ? 1 : 0), 0);
  if (CATALOG_INDEX && CATALOG_INDEX_VERSION === version) return CATALOG_INDEX;
  CATALOG_INDEX_VERSION = version;
  FACETS_CACHE = null;
  const itemMeta = new Map();
  const unitItemSets = new Map();
  const unitModelCounts = new Map();
  const unitSkills = new Map();
  const unitTerms = new Map();
  const gradeItemSets = new Map();
  const gradeModelCounts = new Map();
  const subjectItemSets = new Map();
  const subjectModelCounts = new Map();
  const stageItemSets = new Map();
  const stageModelCounts = new Map();
  const eligibleModels = [];

  for (const m of MODELS) {
    if (!m || m.source === 'reassessment' || isReassessmentRef(m.id)) continue;
    const validIds = [];
    const modelUnits = new Set();
    for (const id of (Array.isArray(m.items) ? m.items : [])) {
      if (isReassessmentRef(id)) continue;
      const it = fullItem(id);
      const indexedOnly = !it && m.offloadedV8 && !m.contentLoaded;
      if (!indexedOnly && (!it || !it.q || !Array.isArray(it.o) || it.o.length < 2)) continue;
      const unitId = it?.unitId || m.unitId, unitAr = it?.unitAr || m.unitAr;
      modelUnits.add(unitId);
      validIds.push(id);
      if (!itemMeta.has(id)) {
        itemMeta.set(id, {
          id,
          modelId: m.id,
          unitId,
          unitAr,
          gradeId: m.gradeId,
          gradeAr: m.gradeAr,
          stage: m.stage,
          subject: m.subject,
          subjectAr: m.subjectAr,
          track: m.track || 'nafes',
          term: Number(m.term) || 1,
          ...(m.offloadedV8 ? {offloadedV8:true, bankCourseKey:m.bankCourseKey, sourceVersion:m.sourceVersion, rightsStatus:m.rightsStatus} : {}),
        });
      }
      if (!unitItemSets.has(unitId)) unitItemSets.set(unitId, new Set());
      unitItemSets.get(unitId).add(id);

      if (!gradeItemSets.has(m.gradeId)) gradeItemSets.set(m.gradeId, new Set());
      gradeItemSets.get(m.gradeId).add(id);

      if (!subjectItemSets.has(m.subject)) subjectItemSets.set(m.subject, new Set());
      subjectItemSets.get(m.subject).add(id);

      if (!stageItemSets.has(m.stage)) stageItemSets.set(m.stage, new Set());
      stageItemSets.get(m.stage).add(id);

      if (it?.s) {
        if (!unitSkills.has(unitId)) unitSkills.set(unitId, new Set());
        unitSkills.get(unitId).add(it.s);
      }
    }
    if (!validIds.length) continue;
    eligibleModels.push({...m, validIds});
    for (const unitId of modelUnits) unitModelCounts.set(unitId, (unitModelCounts.get(unitId) || 0) + 1);
    gradeModelCounts.set(m.gradeId, (gradeModelCounts.get(m.gradeId) || 0) + 1);
    subjectModelCounts.set(m.subject, (subjectModelCounts.get(m.subject) || 0) + 1);
    stageModelCounts.set(m.stage, (stageModelCounts.get(m.stage) || 0) + 1);
    if (m.term) {
      for (const unitId of modelUnits) {
        if (!unitTerms.has(unitId)) unitTerms.set(unitId, new Set());
        unitTerms.get(unitId).add(Number(m.term));
      }
    }
  }

  CATALOG_INDEX = {
    itemMeta,
    eligibleModels,
    unitItemSets,
    unitModelCounts,
    unitSkills,
    unitTerms,
    gradeItemSets,
    gradeModelCounts,
    subjectItemSets,
    subjectModelCounts,
    stageItemSets,
    stageModelCounts,
  };
  return CATALOG_INDEX;
}

let FACETS_CACHE = null;

export function buildBlueprintFacets() {
  const idx = getCatalogIndex();
  if (FACETS_CACHE) return FACETS_CACHE;
  const stages = STAGES.map(s => ({
    id: s.id,
    ar: s.ar,
    full: s.full,
    tone: s.tone,
    modelCount: idx.stageModelCounts.get(s.id) || 0,
    itemCount: idx.stageItemSets.get(s.id)?.size || 0,
  }));
  const grades = GRADES.map(g => ({
    id: g.id,
    stage: g.stage,
    n: g.n,
    ar: g.ar,
    modelCount: idx.gradeModelCounts.get(g.id) || 0,
    itemCount: idx.gradeItemSets.get(g.id)?.size || 0,
  }));
  const subjects = SUBJECTS.map(s => ({
    id: s.id,
    ar: s.ar,
    short: s.short,
    tone: s.tone,
    stages: Array.isArray(s.stages) ? s.stages : [],
    modelCount: idx.subjectModelCounts.get(s.id) || 0,
    itemCount: idx.subjectItemSets.get(s.id)?.size || 0,
  }));
  const units = CATALOG_UNITS.map(u => {
    const itemCount = idx.unitItemSets.get(u.id)?.size || 0;
    const modelCount = idx.unitModelCounts.get(u.id) || 0;
    const skillsCount = idx.unitSkills.get(u.id)?.size || 0;
    const terms = [...(idx.unitTerms.get(u.id) || [])].sort((a, b) => a - b);
    return {
      id: u.id,
      gradeId: u.gradeId,
      subject: u.subject,
      title: u.title,
      modelCount,
      itemCount,
      skillsCount,
      terms,
      ...(u.semester ? {semester:u.semester, edition:u.edition, bankCourseKey:u.bankCourseKey} : {}),
    };
  }).filter(u => u.itemCount > 0 && u.gradeId);

  const trackItemSets = new Map();
  for (const m of idx.eligibleModels) {
    const tk = m.track || 'nafes';
    if (!trackItemSets.has(tk)) trackItemSets.set(tk, new Set());
    const set = trackItemSets.get(tk);
    for (const id of m.validIds) set.add(id);
  }
  const totalModels = idx.eligibleModels.length;
  const totalItems = idx.itemMeta.size;
  const tracks = [
    {id: 'all', ar: 'جميع الأسئلة المتاحة في البنك', itemCount: totalItems},
    {id: 'general-ed', ar: 'بنك التعليم العام (فترية ونهائية وتشخيصية)', itemCount: trackItemSets.get('general-ed')?.size || 0},
    {id: 'central-exams', ar: 'بنك الاختبارات المركزية', itemCount: trackItemSets.get('central-exams')?.size || 0},
    {id: 'nafes', ar: 'بنك نافس التدريبي داخل وِساع', itemCount: trackItemSets.get('nafes')?.size || 0},
  ];

  FACETS_CACHE = {
    ok: true,
    stages,
    grades,
    subjects,
    tracks,
    examTypes: EXAM_TYPES,
    units,
    totalModels,
    totalItems,
    humanExpertApprovals:0,
    completeCurriculumCoverage:false,
    bankNoteAr: `يضم فهرس وِساع ${AR(totalModels)} نموذجًا و${AR(totalItems)} سؤالًا تدريبيًا. راجع توافق الصف والمادة والفصل والطبعة؛ هذه الأعداد لا تعني تغطية جميع دروس المناهج أو اعتماد مختص بشري.`,
  };
  return FACETS_CACHE;
}

function inferItemBloom(it) {
  if (!it) return 'understand';
  if (BLOOM_KEYS.includes(it.bloom)) return it.bloom;
  const txt = `${it.s || ''} ${it.q || ''}`;
  if (/تحليل|استنتاج|تقييم|مقارن|لماذا|تفسير|برهن|دليل|تبرير|نقد|استدلال|السبب والنتيجة|أفضل|الأدق|يُستنتج|أنسب|inference|analy|evaluat|compar|\bwhy\b/i.test(txt)) {
    return 'analyze';
  }
  if (/احسب|أوجد|حل\s|ناتج|قيمة|مساحة|محيط|حجم|معادل|متباين|احتمال|نسبة|تناسب|ميل|سرعة|قوة|شغل|طاقة|تيار|مقاوم|كتلة|مول|تطبيق|إحداث|زاوية|طول|calculate|solve|find the|apply/i.test(txt) || /[+\-×÷=<>≤≥√]/.test(it.q || '')) {
    return 'apply';
  }
  if (/تعريف|ما المقصود|يُسمى|يسمى|وحدة قياس|تذكر|مصطلح|أركان|شروط|مرادف|معنى كلمة|ضد كلمة|مضاد|استرجاع|اذكر|من هو|في أي عام|متى\s|ما اسم|define|recall|opposite|synonym/i.test(txt)) {
    return 'remember';
  }
  return 'understand';
}

function pickIdsByBloom(ids, count, bloomSpec) {
  if (count <= 0) return [];
  if (count >= ids.length || !bloomSpec) return ids.slice(0, count);
  const weights = BLOOM_KEYS.map(k => Math.max(0, Number(bloomSpec[k]) || 0));
  const totalW = weights.reduce((a, b) => a + b, 0);
  if (totalW <= 0) return ids.slice(0, count);

  const buckets = {remember: [], understand: [], apply: [], analyze: []};
  for (const id of ids) {
    buckets[inferItemBloom(fullItem(id))].push(id);
  }
  const targets = hamiltonAllocate(weights, count);
  const picked = [];
  const pickedSet = new Set();
  for (let bi = 0; bi < BLOOM_KEYS.length; bi++) {
    const k = BLOOM_KEYS[bi];
    const take = Math.min(buckets[k].length, targets[bi]);
    for (let j = 0; j < take; j++) {
      picked.push(buckets[k][j]);
      pickedSet.add(buckets[k][j]);
    }
  }
  if (picked.length < count) {
    // Fill remaining slots preferring higher-weighted Bloom buckets first, then deterministic pool order.
    const order = BLOOM_KEYS.map((k, bi) => ({k, w: weights[bi]})).sort((a, b) => b.w - a.w);
    for (const {k} of order) {
      for (const id of buckets[k]) {
        if (picked.length >= count) break;
        if (!pickedSet.has(id)) {
          picked.push(id);
          pickedSet.add(id);
        }
      }
      if (picked.length >= count) break;
    }
  }
  return picked;
}

// ---------- Deterministic Smart Bank Assembler (ZERO ANSWER KEYS) ----------
export function assembleBankItems(params = {}) {
  const idx = getCatalogIndex();
  const gradeId = clip(params.gradeId, 12).toLowerCase();
  const subject = clip(params.subjectId || params.subject, 24).toLowerCase();
  const track = clip(params.track, 24).toLowerCase() || 'all';
  const examType = clip(params.examType, 24).toLowerCase() || 'final';
  const stage = clip(params.stage, 24).toLowerCase();
  const semesterRequested = params.semester !== undefined && params.semester !== null && params.semester !== '' && Number(params.semester) !== 0;
  const semester = [1, 2].includes(Number(params.semester)) ? Number(params.semester) : 0;
  const invalidSemester = semesterRequested && !semester;
  // Legacy term denotes a period, never proof of a semester. A caller supplying
  // an explicit semester must supply period separately if both are intended.
  const rawPeriod = params.period ?? (semesterRequested ? 0 : params.term);
  const term = [1, 2, 3].includes(Number(rawPeriod)) ? Number(rawPeriod) : 0;
  const rawEdition = clip(params.edition || params.activeEdition, 24).replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  const edition = rawEdition || ACTIVE_EDITION;
  const proofIndex = {...DEFAULT_SEMESTER_INDEX, activeEdition: edition};
  const requireProof = semesterRequested || Boolean(rawEdition);
  const requestedCount = Math.max(1, Math.min(60, Math.round(Number(params.count) || 20)));
  const forms = Math.max(1, Math.min(4, Math.round(Number(params.forms) || 1)));

  const unitIds = Array.isArray(params.unitIds)
    ? [...new Set(params.unitIds.map(u => clip(u, 48)).filter(Boolean))].slice(0, 40)
    : [];
  const unitSet = unitIds.length ? new Set(unitIds) : null;

  const rawQuotas = Array.isArray(params.unitQuotas) ? params.unitQuotas : [];
  const quotaByKey = new Map();
  const marksByKey = new Map();
  const normKey = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  for (const q of rawQuotas.slice(0, 40)) {
    const cnt = Math.max(0, Math.min(60, Math.round(Number(q?.questions ?? q?.count ?? 0))));
    const mrk = Number(q?.marks);
    const validMrk = Number.isFinite(mrk) && mrk > 0 && mrk <= 1000 ? Math.round(mrk * 100) / 100 : 0;
    if (cnt <= 0 && !validMrk) continue;
    if (q?.unitId) {
      if (cnt > 0) quotaByKey.set('id:' + clip(q.unitId, 48), cnt);
      if (validMrk > 0) marksByKey.set('id:' + clip(q.unitId, 48), validMrk);
    }
    if (q?.title) {
      if (cnt > 0) quotaByKey.set('t:' + normKey(clip(q.title, 120)), cnt);
      if (validMrk > 0) marksByKey.set('t:' + normKey(clip(q.title, 120)), validMrk);
    }
  }
  const bloomSpec = params.bloom && typeof params.bloom === 'object' ? {
    remember: Math.max(0, Math.min(100, Math.round(Number(params.bloom.remember) || 0))),
    understand: Math.max(0, Math.min(100, Math.round(Number(params.bloom.understand) || 0))),
    apply: Math.max(0, Math.min(100, Math.round(Number(params.bloom.apply) || 0))),
    analyze: Math.max(0, Math.min(100, Math.round(Number(params.bloom.analyze) || 0))),
  } : null;

  const excludeIds = Array.isArray(params.excludeIds)
    ? new Set(params.excludeIds.map(id => clip(id, 120)).filter(Boolean).slice(0, 120))
    : new Set();

  const matchingModels = idx.eligibleModels.filter(m =>
    !invalidSemester &&
    (!gradeId || m.gradeId === gradeId) &&
    (!stage || gradeId || m.stage === stage) &&
    (!subject || m.subject === subject) &&
    (!track || track === 'all' || m.track === track) &&
    (!params.examType || params.examType === 'all' || m.examType === examType) &&
    (!m.offloadedV8 || !term) &&
    (!term || m.term === term) &&
    (!unitSet || unitSet.has(m.unitId) || m.validIds.some(id => unitSet.has(idx.itemMeta.get(id)?.unitId)))
  );

  // Deduplicate candidate items while grouping by unit for balanced coverage.
  const seen = new Set();
  const byUnit = new Map();
  const candidateMeta = new Map();
  const proofById = new Map();
  let unverifiedCandidatesCount = 0;
  for (const m of matchingModels) {
    for (const id of m.validIds) {
      if (seen.has(id) || excludeIds.has(id)) continue;
      const item = fullItem(id);
      if (!item) continue; // Metadata-only inventory is never an assembled question.
      const meta = idx.itemMeta.get(id);
      if (!meta) continue;
      if (unitSet && !unitSet.has(m.unitId) && !unitSet.has(meta.unitId)) continue;
      const info = semesterInfo(m, id, proofIndex, item);
      const proven = info.status === SEMESTER_PROVEN && String(info.edition) === String(edition);
      if (requireProof && (!proven || (semester && semesterMatch(info, semester) !== 'match'))) {
        if (!proven) unverifiedCandidatesCount++;
        continue;
      }
      seen.add(id);
      // A cold facets page can select the source's semester-wide unit. Preserve
      // that explicit quota while the loaded item still retains its fine unit.
      const aggregate = unitSet?.has(m.unitId) || quotaByKey.has('id:' + m.unitId) || quotaByKey.has('t:' + normKey(m.unitAr));
      const selectedUnitId = aggregate ? m.unitId : meta.unitId, selectedUnitAr = aggregate ? m.unitAr : meta.unitAr;
      const matchingMeta = {...meta, modelId: m.id, unitId:selectedUnitId, unitAr:selectedUnitAr,
        gradeId: m.gradeId, gradeAr: m.gradeAr, subject: m.subject, subjectAr: m.subjectAr, stage: m.stage};
      candidateMeta.set(id, matchingMeta);
      proofById.set(id, info);
      if (!byUnit.has(selectedUnitId)) byUnit.set(selectedUnitId, {unitId:selectedUnitId, unitAr:selectedUnitAr, ids:[]});
      byUnit.get(selectedUnitId).ids.push(id);
    }
  }

  const unitPools = [...byUnit.values()].filter(u => u.ids.length > 0);
  const availableCount = unitPools.reduce((sum, u) => sum + u.ids.length, 0);

  const seedInput = params.seed !== undefined && params.seed !== null && String(params.seed).trim() !== ''
    ? String(params.seed).trim().slice(0, 64)
    : `${gradeId}|${subject}|${track}|${examType}|${semester}|${edition}|${unitIds.join(',')}|${requestedCount}`;
  const numericSeed = hash32(seedInput);
  const rand = mulberry32(numericSeed);

  const gradeObj = gradeId ? gradeById(gradeId) : null;
  const subjObj = subject ? subjectById(subject) : null;
  const examTypeAr = EXAM_TYPE_MAP.get(examType) || 'اختبار';
  const defaultTitle = [examTypeAr, subjObj?.ar, gradeObj?.ar].filter(Boolean).join(' — ') || 'اختبار مُجمّع من بنك وِساع';
  const title = clip(params.title, 140) || defaultTitle;

  if (availableCount === 0) {
    const gapAr = invalidSemester ? 'الفصل المطلوب غير مدعوم؛ اختر فصلًا دراسيًا موثقًا دون تغيير النطاق تلقائيًا.' : requireProof
      ? `لا تتوفر أسئلة موثقة للفصل والطبعة والوحدات المطلوبة (العجز ${AR(requestedCount)}). لم يُوسّع النطاق؛ أضف مادة مرجعية أو غيّر الاختيار صراحة.` : gradeObj || subjObj
      ? `لا تتوفر أسئلة جاهزة في البنك حاليًا لـ ${[subjObj?.ar, gradeObj?.ar].filter(Boolean).join(' — ')} ضمن هذا المصدر. جرّب اختيار «جميع الأسئلة المتاحة في البنك» أو مادة أخرى للصف، أو أنشئ اختبارك المخصص عبر معالج الإنشاء.`
      : 'لا توجد أسئلة مطابقة للفلاتر المحددة؛ عدّل اختيار الصف أو المادة أو الوحدات.';
    return {
      ok: true,
      title,
      gradeId: gradeId || '',
      gradeAr: gradeObj?.ar || '',
      stage: stage || gradeObj?.stage || '',
      subject: subject || '',
      subjectAr: subjObj?.ar || '',
      examType,
      term,
      semester: semester || null,
      edition,
      scope: {gradeId, subject, semester: semester || null, edition, unitIds, period: term || null},
      coverageGapStatus: 'OPEN',
      coverageSufficient: false,
      semesterUnverified: requireProof,
      unverifiedCandidatesCount,
      matchedCount: 0,
      requestedCount,
      deficit: requestedCount,
      assembledCount: 0,
      availableCount: 0,
      forms,
      seed: numericSeed,
      gapAr,
      selectedIds: [],
      items: [],
      passages: {},
      skillsSummary: [],
      unitsSummary: [],
    };
  }

  const target = Math.min(requestedCount, availableCount);
  const shuffledPools = unitPools.map(u => ({...u, ids: shuffleWith(u.ids, rand)}));

  // Unit-balanced allocation: honor explicit Blueprint unit quotas when provided,
  // otherwise guarantee >= 1 item per selected unit and distribute remaining proportionally.
  const takeCounts = new Array(shuffledPools.length).fill(0);
  const hasExplicitQuotas = quotaByKey.size > 0 && shuffledPools.some(u =>
    quotaByKey.has('id:' + u.unitId) || quotaByKey.has('t:' + normKey(u.unitAr))
  );
  if (hasExplicitQuotas) {
    let used = 0;
    const rawTargets = shuffledPools.map(u =>
      quotaByKey.get('id:' + u.unitId) ?? quotaByKey.get('t:' + normKey(u.unitAr)) ?? 0
    );
    const unquotedIndices = [];
    for (let i = 0; i < rawTargets.length; i++) {
      if (rawTargets[i] === 0) unquotedIndices.push(i);
    }
    const sumRaw = rawTargets.reduce((a, b) => a + b, 0);
    if (unquotedIndices.length === 0) {
      const scaled = sumRaw > 0 && sumRaw !== target ? hamiltonAllocate(rawTargets, target) : rawTargets;
      for (let i = 0; i < shuffledPools.length; i++) {
        const want = Math.min(shuffledPools[i].ids.length, scaled[i], Math.max(0, target - used));
        takeCounts[i] = want;
        used += want;
      }
    } else {
      // Reserve fair slots for any additional units manually checked outside the Blueprint quotas.
      const minForUnquoted = target >= shuffledPools.length ? unquotedIndices.length : 0;
      const quotedBudget = Math.max(0, target - minForUnquoted);
      const scaledQuoted = sumRaw > quotedBudget && sumRaw > 0 ? hamiltonAllocate(rawTargets, quotedBudget) : rawTargets;
      for (let i = 0; i < shuffledPools.length; i++) {
        if (rawTargets[i] <= 0) continue;
        const want = Math.min(shuffledPools[i].ids.length, scaledQuoted[i], Math.max(0, quotedBudget - used));
        takeCounts[i] = want;
        used += want;
      }
      // First distribute remaining slots across the unquoted selected units.
      let remUnquoted = target - used;
      if (remUnquoted > 0) {
        const uCaps = unquotedIndices.map(idx => shuffledPools[idx].ids.length);
        const uAlloc = hamiltonAllocate(uCaps, remUnquoted);
        for (let k = 0; k < unquotedIndices.length; k++) {
          const ui = unquotedIndices[k];
          const want = Math.min(shuffledPools[ui].ids.length, uAlloc[k], Math.max(0, target - used));
          takeCounts[ui] = want;
          used += want;
        }
      }
    }
    const remAfterQuotas = target - used;
    if (remAfterQuotas > 0) {
      const spareCap = shuffledPools.map((u, i) => Math.max(0, u.ids.length - takeCounts[i]));
      const extra = hamiltonAllocate(spareCap, remAfterQuotas);
      for (let i = 0; i < shuffledPools.length; i++) {
        takeCounts[i] += Math.min(spareCap[i], extra[i]);
      }
    }
  } else {
    let remaining = target;
    if (remaining >= shuffledPools.length) {
      for (let i = 0; i < shuffledPools.length; i++) {
        takeCounts[i] = 1;
        remaining -= 1;
      }
      if (remaining > 0) {
        const spareCap = shuffledPools.map((u, i) => Math.max(0, u.ids.length - takeCounts[i]));
        const extra = hamiltonAllocate(spareCap, remaining);
        for (let i = 0; i < shuffledPools.length; i++) {
          takeCounts[i] += Math.min(spareCap[i], extra[i]);
        }
      }
    } else {
      const alloc = hamiltonAllocate(shuffledPools.map(u => u.ids.length), remaining);
      for (let i = 0; i < shuffledPools.length; i++) {
        takeCounts[i] = Math.min(shuffledPools[i].ids.length, alloc[i]);
      }
    }
  }

  // Top-up safety in case clamping left any slot unallocated.
  let chosenTotal = takeCounts.reduce((a, b) => a + b, 0);
  if (chosenTotal < target) {
    for (let i = 0; i < shuffledPools.length && chosenTotal < target; i++) {
      while (takeCounts[i] < shuffledPools[i].ids.length && chosenTotal < target) {
        takeCounts[i] += 1;
        chosenTotal += 1;
      }
    }
  }

  const pickedIds = [];
  for (let i = 0; i < shuffledPools.length; i++) {
    const unitPicked = bloomSpec
      ? pickIdsByBloom(shuffledPools[i].ids, takeCounts[i], bloomSpec)
      : shuffledPools[i].ids.slice(0, takeCounts[i]);
    for (const pid of unitPicked) pickedIds.push(pid);
  }

  // Group items sharing a passage consecutively so shared texts read cleanly.
  const orderedIds = groupPassageIds(pickedIds);

  // Strict allowlist projection — NEVER include `c`, `e`, `answerKey`, `correctIndex`, `key`, `explanation`.
  const items = [];
  const passages = {};
  const skillCounts = new Map();
  const unitCounts = new Map();
  const bloomSummary = {remember: 0, understand: 0, apply: 0, analyze: 0};

  for (const id of orderedIds) {
    const it = fullItem(id);
    const meta = candidateMeta.get(id);
    if (!it || !meta) continue;
    const bLvl = inferItemBloom(it);
    bloomSummary[bLvl] += 1;
    const pub = {
      id,
      q: it.q,
      o: it.o.slice(),
      s: it.s || '',
      bloom: bLvl,
      ...(it.difficulty ? {difficulty:it.difficulty} : {}),
      ...(it.lessonId ? {lessonId:it.lessonId, lessonAr:it.lessonAr || ''} : {}),
      ...(meta.offloadedV8 ? {humanExpertVerified:false, needsHumanSmeSignoff:true, bankCourseKey:meta.bankCourseKey, sourceVersion:meta.sourceVersion} : {}),
      kind: itemKind(it),
      unitId: meta.unitId,
      unitAr: meta.unitAr,
      modelId: meta.modelId,
      semester: proofById.get(id)?.semester ?? null,
      semesterStatus: proofById.get(id)?.status || 'unknown',
      edition: proofById.get(id)?.edition || null,
      curriculumRef: proofById.get(id)?.reference || null,
    };
    if (it.p) {
      pub.p = it.p;
      const ps = passageById(it.p);
      if (ps && !Object.hasOwn(passages, it.p)) {
        passages[it.p] = {title: ps.title, text: ps.text};
      }
    }
    if (it.img) {
      pub.img = normImgUrl(it.img);
      pub.alt = it.alt || '';
    }
    items.push(pub);

    if (it.s) skillCounts.set(it.s, (skillCounts.get(it.s) || 0) + 1);
    const uEntry = unitCounts.get(meta.unitId) || {unitId: meta.unitId, unitAr: meta.unitAr, count: 0};
    uEntry.count += 1;
    unitCounts.set(meta.unitId, uEntry);
  }

  if (marksByKey.size) {
    const byUnitItems = new Map();
    for (const it of items) {
      if (!byUnitItems.has(it.unitId)) byUnitItems.set(it.unitId, []);
      byUnitItems.get(it.unitId).push(it);
    }
    for (const [uId, list] of byUnitItems.entries()) {
      const targetM = marksByKey.get('id:' + uId) ?? marksByKey.get('t:' + normKey(list[0]?.unitAr)) ?? 0;
      if (targetM <= 0 || !list.length) continue;
      const steps = hamiltonAllocate(list.map(() => 1), Math.round(targetM * 100));
      list.forEach((it, idx) => { it.points = Math.round(steps[idx]) / 100; });
      const uEntry = unitCounts.get(uId);
      if (uEntry) { uEntry.targetMarks = targetM; uEntry.assignedMarks = Math.round(list.reduce((s, it) => s + (Number(it.points) || 0), 0) * 100) / 100; }
    }
  }

  const skillsSummary = [...skillCounts.entries()]
    .map(([skill, count]) => ({skill, count}))
    .sort((a, b) => b.count - a.count || a.skill.localeCompare(b.skill, 'ar'));

  const unitsSummary = [...unitCounts.values()]
    .sort((a, b) => b.count - a.count || a.unitAr.localeCompare(b.unitAr, 'ar'));

  const gapAr = availableCount < requestedCount
    ? `المتاح في البنك للنطاق المختار هو ${AR(availableCount)} سؤالًا فقط من أصل ${AR(requestedCount)} مطلوبًا (نقص ${AR(requestedCount - availableCount)}). لم يُضَف أي سؤال وهمي — يمكنك توسيع الوحدات أو إكمال النقص من معالج الإنشاء.`
    : null;

  const firstMeta = items.length ? candidateMeta.get(items[0].id) : null;
  const resolvedGradeId = gradeId || firstMeta?.gradeId || '';
  const resolvedGradeObj = resolvedGradeId ? gradeById(resolvedGradeId) : null;
  const resolvedSubject = subject || firstMeta?.subject || '';
  const resolvedSubjObj = resolvedSubject ? subjectById(resolvedSubject) : null;

  return {
    ok: true,
    title,
    gradeId: resolvedGradeId,
    gradeAr: resolvedGradeObj?.ar || firstMeta?.gradeAr || '',
    stage: stage || resolvedGradeObj?.stage || firstMeta?.stage || '',
    subject: resolvedSubject,
    subjectAr: resolvedSubjObj?.ar || firstMeta?.subjectAr || '',
    examType,
    term: term || firstMeta?.term || 0,
    semester: semester || null,
    edition,
    scope: {gradeId: resolvedGradeId, subject: resolvedSubject, semester: semester || null, edition, unitIds, period: term || null},
    coverageGapStatus: items.length < requestedCount ? 'PARTIAL' : (items.every(it => it.semesterStatus === SEMESTER_PROVEN && String(it.edition) === String(edition)) ? 'PROVEN_COMPLETE' : 'UNVERIFIED'),
    coverageSufficient: items.length === requestedCount && items.every(it => it.semesterStatus === SEMESTER_PROVEN && String(it.edition) === String(edition)),
    semesterUnverified: items.some(it => it.semesterStatus !== SEMESTER_PROVEN || String(it.edition) !== String(edition)),
    unverifiedCandidatesCount,
    matchedCount: items.length,
    requestedCount,
    deficit: Math.max(0, requestedCount - items.length),
    assembledCount: items.length,
    availableCount,
    forms,
    ...(forms > 1 ? {formsRelation: 'shuffled_copy', formsEquivalenceNoteAr: 'النماذج الإضافية هنا نسخ تبديل ترتيب للأسئلة والخيارات نفسها وليست تكافؤًا مقاسًا بأسئلة مستقلة.'} : {}),
    seed: numericSeed,
    gapAr,
    selectedIds: items.map(it => it.id),
    items,
    passages,
    skillsSummary,
    unitsSummary,
    bloomSummary,
    ...(hasExplicitQuotas ? {quotasApplied: true} : {}),
    ...(marksByKey.size ? {unitMarksApplied: true} : {}),
    ...(bloomSpec ? {bloomSpec} : {}),
  };
}

function groupPassageIds(ids) {
  const seen = new Set();
  const out = [];
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    const it = fullItem(id);
    if (it && it.p) {
      for (let j = i + 1; j < ids.length; j++) {
        const oid = ids[j];
        if (seen.has(oid)) continue;
        const oit = fullItem(oid);
        if (oit && oit.p === it.p) {
          seen.add(oid);
          out.push(oid);
        }
      }
    }
  }
  return out;
}

// ---------- Deterministic Multi-Form Builder for Assembled Catalog Items ----------
export function buildAssembledForms(rawItemIds, formCount = 1, seed = 0, {withKeys = false} = {}) {
  const idx = getCatalogIndex();
  const uniqueIds = [];
  const seen = new Set();
  for (const raw of (Array.isArray(rawItemIds) ? rawItemIds : [])) {
    const id = clip(raw, 120);
    if (!id || seen.has(id) || isReassessmentRef(id)) continue;
    const it = fullItem(id);
    const meta = idx.itemMeta.get(id);
    if (!it || !meta) continue;
    seen.add(id);
    uniqueIds.push(id);
    if (uniqueIds.length >= 60) break;
  }
  const groupedIds = groupPassageIds(uniqueIds);
  const n = Math.max(1, Math.min(4, Math.round(Number(formCount) || 1)));

  const blocks = [];
  for (const id of groupedIds) {
    const it = fullItem(id);
    const last = blocks[blocks.length - 1];
    if (it.p && last && last.p === it.p) last.ids.push(id);
    else blocks.push({p: it.p || null, ids: [id]});
  }

  const seedBase = `${String(seed ?? 0)}|${groupedIds.join(',')}`;
  const forms = [];
  for (let f = 0; f < n; f++) {
    const rand = mulberry32(hash32(seedBase + '#form' + f));
    const orderedBlocks = f === 0 ? blocks : shuffleWith(blocks, rand);
    const questions = [];
    for (const blk of orderedBlocks) {
      const blkIds = f === 0 ? blk.ids : shuffleWith(blk.ids, rand);
      for (const id of blkIds) {
        const it = fullItem(id);
        const meta = idx.itemMeta.get(id);
        const indices = it.o.map((_, i) => i);
        const perm = f === 0 || it.o.some(o => FIXED_ORDER.test(o)) ? indices : shuffleWith(indices, rand);
        const q = {
          id,
          q: it.q,
          o: perm.map(i => it.o[i]),
          s: it.s || '',
          unitAr: meta?.unitAr || '',
          gradeAr: meta?.gradeAr || '',
          subjectAr: meta?.subjectAr || '',
        };
        if (it.p) q.p = it.p;
        if (it.img) { q.img = normImgUrl(it.img); q.alt = it.alt || ''; }
        if (withKeys) {
          q.key = perm.indexOf(it.c);
          q.e = it.e || '';
        }
        questions.push(q);
      }
    }
    forms.push({label: FORM_LABELS[f], questions});
  }
  return {ids: groupedIds, forms};
}

// ---------- Same-Origin & Auth helpers (matches catalog-api.mjs) ----------
function sameOrigin(request, url, WisaaError) {
  const origin = request.headers.get('Origin');
  if (!origin || origin !== url.origin || request.headers.get('Sec-Fetch-Site') === 'cross-site') {
    throw new WisaaError(403, 'origin_rejected', 'رُفض الطلب لأن مصدره غير مطابق.');
  }
}

async function requireTeacherRead(helpers, what) {
  try {
    return await helpers.teacher(false);
  } catch (e) {
    if (e && e.status === 401) {
      throw new helpers.WisaaError(401, 'teacher_sign_in_required', `${what} متاح للمعلم بعد تسجيل الدخول فقط. سجّل الدخول ثم أعد المحاولة.`);
    }
    throw e;
  }
}

async function requireTeacherWrite(helpers, what) {
  try {
    return await helpers.teacher(true);
  } catch (e) {
    if (e && e.status === 401) {
      throw new helpers.WisaaError(401, 'teacher_sign_in_required', `${what} متاح للمعلم بعد تسجيل الدخول فقط. سجّل الدخول ثم أعد المحاولة.`);
    }
    throw e;
  }
}

// ---------- DOCX Builders ----------
function blueprintDocxBytes(body, helpers) {
  const computed = computeBlueprintTable({
    units: body.units,
    totalQuestions: body.totalQuestions,
    totalMarks: body.totalMarks,
    bloom: body.bloom,
  });
  if (!computed.ok) {
    throw new helpers.WisaaError(422, computed.error || 'invalid_blueprint', computed.messageAr || 'بيانات جدول المواصفات غير مكتملة.');
  }

  const title = clip(body.title, 140) || 'جدول المواصفات';
  const stageAr = clip(body.stageAr, 60);
  const gradeAr = clip(body.gradeAr, 60);
  const subjectAr = clip(body.subjectAr, 80);
  const examTypeAr = clip(body.examTypeAr, 60) || EXAM_TYPE_MAP.get(clip(body.examType, 24)) || 'اختبار نهائي';
  const school = clip(body.schoolName || body.school, 100);
  const teacher = clip(body.teacher, 80);

  const metaParts = [stageAr, gradeAr, subjectAr, examTypeAr].filter(Boolean);
  const subtitle = metaParts.join(' · ') || 'جدول المواصفات السعودي';

  const headerLines = [];
  if (school || teacher) {
    headerLines.push(`${school ? `المدرسة: ${school}` : ''}${school && teacher ? '    |    ' : ''}${teacher ? `المعلم/ة: ${teacher}` : ''}`);
  }
  headerLines.push(
    `عدد الوحدات: ${AR(computed.rows.length)}    |    مجموع الحصص: ${fmtNum(computed.totals.periods)}    |    مجموع الأسئلة: ${AR(computed.totalQuestions)}    |    الدرجة الكلية: ${fmtNum(computed.totalMarks)}`
  );
  headerLines.push(
    `أوزان المستويات المعرفية: ${BLOOM_KEYS.map(k => `${BLOOM_LABELS[k]} ${AR(computed.bloom[k])}٪`).join(' · ')}`
  );

  const tableRows = computed.rows.map(r => [
    r.title,
    fmtNum(r.periods),
    `${fmtNum(r.weightPct)}٪`,
    AR(r.remember),
    AR(r.understand),
    AR(r.apply),
    AR(r.analyze),
    AR(r.questions),
    fmtNum(r.marks),
  ]);
  tableRows.push([
    'المجموع الكلي',
    fmtNum(computed.totals.periods),
    '١٠٠٪',
    AR(computed.totals.remember),
    AR(computed.totals.understand),
    AR(computed.totals.apply),
    AR(computed.totals.analyze),
    AR(computed.totals.questions),
    fmtNum(computed.totals.marks),
  ]);

  const buildDocx = helpers.buildArabicDocx || fallbackBuildArabicDocx;
  return buildDocx({
    title,
    subtitle,
    orientation: 'landscape',
    showProvenance: false,
    brandLogoSvg: WISAA_MONO_PRINT_SVG,
    sections: [
      {heading: 'بيانات الاختبار والتوزيع العام', body: headerLines.join('\n')},
    ],
    tables: [
      {
        caption: 'جدول المواصفات (توزيع الأسئلة والدرجات حسب الوحدات والمستويات المعرفية)',
        headers: ['الوحدة الدراسية', 'الحصص', 'الوزن النسبي', BLOOM_LABELS.remember, BLOOM_LABELS.understand, BLOOM_LABELS.apply, BLOOM_LABELS.analyze, 'مجموع الأسئلة', 'الدرجة'],
        rows: tableRows,
        colWidths: [3.2, 0.85, 1.05, 0.85, 0.85, 0.85, 1.05, 1.05, 0.95],
        colAligns: ['right', 'center', 'center', 'center', 'center', 'center', 'center', 'center', 'center'],
        highlightLastRow: true,
        fontSize: 19,
        headerFontSize: 20,
      },
    ],
    footerNote: BLUEPRINT_FOOTER_AR,
  });
}

const BP_VARIANT_MAP = {0: 0, 1: 1, 2: 2, 3: 3, 'أ': 0, 'ب': 1, 'ج': 2, 'د': 3, a: 0, b: 1, c: 2, d: 3};
function parseBpVariant(raw, formCount) {
  if (raw === null || raw === undefined || raw === '' || raw === 'all') return null;
  const s = String(raw).trim().toLowerCase();
  if (Object.hasOwn(BP_VARIANT_MAP, s)) {
    const idx = BP_VARIANT_MAP[s];
    return idx >= 0 && idx < formCount ? idx : 0;
  }
  return null;
}

function extractBpPrintOpts(body, firstQ) {
  const o = (body.opts && typeof body.opts === 'object') ? {...body, ...body.opts} : body;
  return normalizeSaudiPrintOpts(o, {
    defaultHdr: 'saudi',
    subject: firstQ?.subjectAr || '',
    grade: firstQ?.gradeAr || '',
  });
}

function applyItemPointsToForms(forms, rawMap) {
  if (!rawMap || typeof rawMap !== 'object') return;
  for (const f of forms) for (const q of f.questions || []) {
    const p = Number(rawMap[q.id]);
    if (Number.isFinite(p) && p > 0 && p <= 1000) q.points = Math.round(p * 100) / 100;
  }
}

async function sheetDocxBytes(body, helpers, request, env) {
  const {ids, forms: allForms} = buildAssembledForms(body.itemIds, body.forms, body.seed, {withKeys: false});
  if (!ids.length) {
    throw new helpers.WisaaError(422, 'invalid_item_ids', 'اختر سؤالًا واحدًا على الأقل من بنك وِساع قبل التصدير.');
  }
  applyItemPointsToForms(allForms, body.itemPoints);
  const variant = parseBpVariant(body.variant, allForms.length);
  const forms = variant !== null ? [allForms[variant]] : allForms;
  const title = clip(body.title, 140) || 'اختبار مُجمّع من بنك وِساع';
  const subtitle = clip(body.subtitle, 160);
  const rawTotal = Number(body.totalMarks ?? body.total);
  const totalMarks = Number.isFinite(rawTotal) && rawTotal >= 1 && rawTotal <= 200 ? Math.round(rawTotal * 100) / 100 : ids.length;
  const firstQ = forms[0]?.questions[0];
  const metaLine = subtitle || [firstQ?.gradeAr, firstQ?.subjectAr].filter(Boolean).join(' · ') || 'بنك أسئلة وِساع';
  const bpOpts = extractBpPrintOpts(body, firstQ);
  const svgByPath = await fetchLocalSvgAssets(forms, request, env);
  const printAssets = await fetchExamPrintAssets(bpOpts, request, env);
  return buildExamSheetDocx({
    ...printAssets,
    title,
    metaLine,
    modelId: `asm-${String(body.seed || ids.length).slice(0, 12)}`,
    forms,
    opts: {
      ...bpOpts,
      total: totalMarks, variant,
      isLtr: isEnglishQuestions(forms[0]?.questions),
    },
    svgByPath,
    passageLookup: pid => passageById(pid),
    footerNote: 'ورقة أسئلة مُجمّعة — أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي',
    brandLogoSvg: WISAA_MONO_PRINT_SVG,
  });
}

async function keyDocxBytes(body, helpers, request, env) {
  const {ids, forms: allForms} = buildAssembledForms(body.itemIds, body.forms, body.seed, {withKeys: true});
  if (!ids.length) {
    throw new helpers.WisaaError(422, 'invalid_item_ids', 'اختر سؤالًا واحدًا على الأقل من بنك وِساع قبل تصدير مفتاح الإجابة.');
  }
  applyItemPointsToForms(allForms, body.itemPoints);
  const variant = parseBpVariant(body.variant, allForms.length);
  const forms = variant !== null ? [allForms[variant]] : allForms;
  const title = clip(body.title, 140) || 'اختبار مُجمّع من بنك وِساع';
  const subtitle = clip(body.subtitle, 160);
  const firstQ = forms[0]?.questions[0];
  const metaLine = subtitle || [firstQ?.gradeAr, firstQ?.subjectAr].filter(Boolean).join(' · ') || 'بنك أسئلة وِساع';
  const bpOpts = extractBpPrintOpts(body, firstQ);
  const rawTotal = Number(body.totalMarks ?? body.total);
  const totalMarks = Number.isFinite(rawTotal) && rawTotal >= 1 && rawTotal <= 200 ? Math.round(rawTotal * 100) / 100 : ids.length;
  const idx = getCatalogIndex();
  const trackSet = new Set(ids.map(id => idx.itemMeta.get(id)?.track || 'general-ed'));
  const originLabel = trackSet.size === 1 && trackSet.has('nafes')
    ? 'بنك نافس التدريبي داخل وِساع'
    : 'بنك وِساع التدريبي الأصلي (متعدد المسارات)';
  const svgByPath = await fetchLocalSvgAssets(forms, request, env);
  const printAssets = await fetchExamPrintAssets(bpOpts, request, env);
  return buildExamKeyDocx({
    ...printAssets,
    title,
    metaLine,
    modelId: `asm-${String(body.seed || ids.length).slice(0, 12)}`,
    forms,
    opts: {
      ...bpOpts,
      total: totalMarks, variant,
      isLtr: isEnglishQuestions(forms[0]?.questions),
    },
    svgByPath,
    contentStatus: 'مفتاح إجابة مُجمّع من بنك وِساع — يُراجَع قبل الاعتماد',
    templateOrigin: originLabel,
    approvalStatus: 'ليس اختبارًا رسميًا',
    footerNote: 'مفتاح إجابة خاص بالمعلم — أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي',
    brandLogoSvg: WISAA_MONO_PRINT_SVG,
  });
}

function resolveItemCurriculumFields(it, meta) {
  const cm = it?.curriculumMeta && typeof it.curriculumMeta === 'object' ? it.curriculumMeta : null;
  const lessonAr = clip(it?.lessonAr || cm?.lessonAr || meta?.lessonAr || '', 160);
  const lessonId = clip(it?.lessonId || cm?.lessonId || meta?.lessonId || (lessonAr ? 'lsn_' + hash32(lessonAr).toString(36) : ''), 80);
  const unitAr = clip(it?.unitAr || cm?.unitAr || meta?.unitAr || lessonAr || '', 160);
  const unitId = clip(it?.unitId || cm?.unitId || meta?.unitId || (unitAr ? 'unt_' + hash32(unitAr).toString(36) : ''), 80);
  const outcomeAr = clip(it?.outcomeAr || cm?.outcomeAr || meta?.outcomeAr || '', 240);
  return {lessonId, lessonAr, unitId, unitAr, outcomeAr};
}

export function buildTraceableBlueprintFromItems(rawItems, {groupBy = 'lesson', defaultPoints = 1} = {}) {
  const idx = getCatalogIndex();
  const list = Array.isArray(rawItems) ? rawItems : [];
  const itemTrace = [];
  const groups = new Map();
  const totals = {remember: 0, understand: 0, apply: 0, analyze: 0, questions: 0, marks: 0, weightPct: 100};
  for (let i = 0; i < list.length; i++) {
    const raw = list[i];
    const id = typeof raw === 'string' ? clip(raw, 120) : clip(raw?.id || raw?.questionId, 120);
    const catIt = id ? fullItem(id) : null;
    const catMeta = id ? idx.itemMeta.get(id) : null;
    const src = raw && typeof raw === 'object' ? raw : {};
    const mergedIt = catIt ? {...catIt, ...src} : src;
    const cf = resolveItemCurriculumFields(mergedIt, catMeta);
    const bLvl = inferItemBloom(mergedIt);
    const pts = Math.round(((Number(src.points) > 0 ? Number(src.points) : Number(defaultPoints) || 1) + Number.EPSILON) * 100) / 100;
    const grpUseLesson = groupBy === 'lesson' && cf.lessonAr;
    const gKey = grpUseLesson ? `l:${cf.lessonId || cf.lessonAr}` : `u:${cf.unitId || cf.unitAr || cf.lessonId || cf.lessonAr || 'unassigned'}`;
    const gTitle = grpUseLesson ? cf.lessonAr : (cf.unitAr || cf.lessonAr || 'غير مصنف');
    let g = groups.get(gKey);
    if (!g) {
      g = {unitId: cf.unitId || '', unitAr: cf.unitAr || '', lessonId: grpUseLesson ? cf.lessonId : '', lessonAr: grpUseLesson ? cf.lessonAr : '', title: gTitle, remember: 0, understand: 0, apply: 0, analyze: 0, questions: 0, marks: 0, itemIds: []};
      groups.set(gKey, g);
    }
    g[bLvl] += 1;
    g.questions += 1;
    g.marks = Math.round((g.marks + pts + Number.EPSILON) * 100) / 100;
    g.itemIds.push(id || `q_${i + 1}`);
    totals[bLvl] += 1;
    totals.questions += 1;
    totals.marks = Math.round((totals.marks + pts + Number.EPSILON) * 100) / 100;
    itemTrace.push({slot: i + 1, id: id || `q_${i + 1}`, lessonId: cf.lessonId, lessonAr: cf.lessonAr, unitId: cf.unitId, unitAr: cf.unitAr, skill: clip(mergedIt.s || mergedIt.skillId || '', 160), bloom: bLvl, points: pts});
  }
  const rows = [...groups.values()];
  const weightTenths = hamiltonAllocate(rows.map(r => r.marks), 1000);
  rows.forEach((r, i) => { r.weightPct = weightTenths[i] / 10; });
  return {
    ok: rows.length > 0, groupBy, rows, totals, itemTrace,
    marksSumExact: Math.abs(rows.reduce((s, r) => s + r.marks, 0) - totals.marks) < 1e-6,
    questionsSumExact: rows.reduce((s, r) => s + r.questions, 0) === totals.questions,
  };
}

// ---------- Page Router ----------
export function renderPage(path, url) {
  if (path === '/wisaa/blueprint') return renderBlueprintPage(url);
  if (path === '/wisaa/builder') return renderBuilderPage(url);
  return null;
}

// ---------- API Router ----------
export async function handleApi(request, env, ctx, helpers) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '');
  if (!path.startsWith('/api/wisaa/blueprint/') && !path.startsWith('/api/wisaa/builder/')) return null;

  const method = request.method;
  const {jsonRes, binaryRes, readJson, WisaaError} = helpers;
  const docxMime = helpers.DOCX || DOCX_MIME;

  if (path === '/api/wisaa/blueprint/facets' && method === 'GET') {
    await preloadCatalogScope(env, Object.fromEntries(url.searchParams));
    return jsonRes(buildBlueprintFacets(), 200, {'Cache-Control': 'no-store'});
  }

  if (path === '/api/wisaa/blueprint/export.docx' && method === 'POST') {
    sameOrigin(request, url, WisaaError);
    const body = await readJson(request, 32 * 1024);
    const bytes = await blueprintDocxBytes(body, helpers);
    return binaryRes(bytes, docxMime, 'wisaa-table-of-specs.docx');
  }

  if (path === '/api/wisaa/blueprint/traceable' && method === 'POST') {
    sameOrigin(request, url, WisaaError);
    const body = await readJson(request, 64 * 1024);
    const ids = (Array.isArray(body?.items) ? body.items : (Array.isArray(body?.itemIds) ? body.itemIds : []))
      .map(x => (typeof x === 'string' ? x : x?.id)).filter(Boolean);
    if (ids.length) await preloadOffloadedPacksForIds(env, ids);
    return jsonRes(buildTraceableBlueprintFromItems(body?.items || body?.itemIds || [], {
      groupBy: body?.groupBy === 'unit' ? 'unit' : 'lesson',
      defaultPoints: Number(body?.defaultPoints) || 1,
    }), 200, {'Cache-Control': 'no-store'});
  }

  if (path === '/api/wisaa/builder/assemble' && method === 'POST') {
    sameOrigin(request, url, WisaaError);
    const body = await readJson(request, 16 * 1024);
    await preloadCatalogScope(env, body);
    return jsonRes(assembleBankItems(body), 200, {'Cache-Control': 'no-store'});
  }

  if (path === '/api/wisaa/builder/sheet.docx' && method === 'POST') {
    sameOrigin(request, url, WisaaError);
    const body = await readJson(request, 320 * 1024);
    await preloadOffloadedPacksForIds(env, body.itemIds || []);
    const bytes = await sheetDocxBytes(body, helpers, request, env);
    return binaryRes(bytes, docxMime, 'wisaa-assembled-sheet.docx');
  }

  if (path === '/api/wisaa/builder/key.docx' && method === 'POST') {
    sameOrigin(request, url, WisaaError);
    await requireTeacherRead(helpers, 'مفتاح الإجابة');
    const body = await readJson(request, 320 * 1024);
    await preloadOffloadedPacksForIds(env, body.itemIds || []);
    const bytes = await keyDocxBytes(body, helpers, request, env);
    return binaryRes(bytes, docxMime, 'wisaa-assembled-answer-key.docx');
  }

  if (path === '/api/wisaa/builder/resolve-keys' && method === 'POST') {
    sameOrigin(request, url, WisaaError);
    await requireTeacherRead(helpers, 'مفاتيح الإجابات');
    const body = await readJson(request, 32 * 1024);
    const rawIds = Array.isArray(body?.itemIds) ? body.itemIds : [];
    await preloadOffloadedPacksForIds(env, rawIds.slice(0, 120));
    const idx = getCatalogIndex();
    const keys = {};
    const seen = new Set();
    for (const raw of rawIds) {
      const id = clip(raw, 120);
      if (!id || seen.has(id) || isReassessmentRef(id)) continue;
      seen.add(id);
      if (seen.size > 120) break;
      const it = fullItem(id);
      if (!it || !idx.itemMeta.has(id) || !Array.isArray(it.o)) continue;
      const ci = Number.isInteger(it.c) && it.c >= 0 && it.c < it.o.length ? it.c : -1;
      if (ci < 0) continue;
      keys[id] = {
        answerKey: 'opt_' + (ci + 1),
        answerText: String(it.o[ci]),
        correctIndex: ci,
        explanation: it.e || '',
        rubric: Array.isArray(it.rubric) ? it.rubric : null,
      };
    }
    return jsonRes({ok: true, keys}, 200, {'Cache-Control': 'no-store'});
  }

  if (path === '/api/wisaa/builder/save-assessment' && method === 'POST') {
    const actor = await requireTeacherWrite(helpers, 'حفظ الاختبار برابط طلاب');
    const body = await readJson(request, 32 * 1024);
    await preloadOffloadedPacksForIds(env, body.itemIds || []);
    const idx = getCatalogIndex();
    const {ids} = buildAssembledForms(body.itemIds, 1, body.seed, {withKeys: false});
    if (!ids.length) {
      throw new WisaaError(422, 'invalid_item_ids', 'اختر سؤالًا واحدًا على الأقل من بنك وِساع قبل الحفظ.');
    }
    const forms = Math.max(1, Math.min(4, Math.round(Number(body.forms) || 1)));
    const rawMarks = Number(body.totalMarks);
    const totalMarks = Number.isFinite(rawMarks) && rawMarks >= 1 && rawMarks <= 200 ? rawMarks : ids.length;
    const perItemPts = Math.max(0.25, Math.round((totalMarks / ids.length) * 100) / 100);
    const itemPtsMap = body.itemPoints && typeof body.itemPoints === 'object' ? body.itemPoints : {};
    const durationMinutes = Math.max(5, Math.min(240, Math.round(Number(body.durationMinutes) || 30)));
    const title = clip(body.title, 160) || 'اختبار مُجمّع من بنك وِساع';
    const gradeObj = body.gradeId ? gradeById(clip(body.gradeId, 12)) : null;
    const subjObj = body.subject ? subjectById(clip(body.subject, 24)) : null;

    // Server-side key resolution: keys never travel from client.
    const tracksFound = new Set();
    const questions = ids.map(id => {
      const it = fullItem(id);
      const meta = idx.itemMeta.get(id);
      const itemTrack = meta?.track || 'general-ed';
      tracksFound.add(itemTrack);
      const ps = it.p ? passageById(it.p) : null;
      const customPt = Number(itemPtsMap[id]);
      const pts = Number.isFinite(customPt) && customPt > 0 && customPt <= 1000 ? Math.round(customPt * 100) / 100 : perItemPts;
      return {
        id: 'cat_' + id.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 60),
        type: 'mcq',
        stem: it.q,
        options: it.o.map((text, oi) => ({id: 'opt_' + (oi + 1), text})),
        answerKey: 'opt_' + (it.c + 1),
        explanation: it.e || '',
        subject: meta?.subjectAr || subjObj?.ar || 'عام',
        grade: meta?.gradeAr || gradeObj?.ar || 'عام',
        trackId: itemTrack,
        skillId: it.s || meta?.unitAr || 'عام',
        skills: it.s ? [it.s] : [],
        points: pts,
        sourceType: 'reviewed_practice',
        sourceRef: 'catalog:' + id,
        reviewStatus: 'reviewed',
        ...(meta?.offloadedV8 ? {catalogItemId:id, modelId:meta.modelId, gradeId:meta.gradeId,
          humanExpertVerified:false, isOfficialExam:false, needsHumanSmeSignoff:true,
          bankCourseKey:meta.bankCourseKey, sourceVersion:meta.sourceVersion, rightsStatus:meta.rightsStatus,
          sourceReviewState:'internal_checks_only', unitId:it.unitId, lessonId:it.lessonId,
          difficulty:it.difficulty, bloom:it.bloom, semester:it.curriculumMeta?.semester,
          edition:it.curriculumMeta?.edition, curriculumRef:it.curriculumMeta?.reference} : {}),
        ...(ps ? {passage: (ps.title ? ps.title + '\n' : '') + ps.text} : {}),
        ...(it.img ? {media: {type: 'image', src: normImgUrl(it.img), alt: it.alt || 'شكل توضيحي'}} : {}),
        ...(it.o.some(o => FIXED_ORDER.test(o)) ? {shuffleOptions: false} : {}),
      };
    });
    const derivedTrackId = tracksFound.size === 1 ? [...tracksFound][0] : 'general-ed';

    if (!helpers.assessments || typeof helpers.assessments.createSavedAssessment !== 'function') {
      throw new WisaaError(503, 'assessments_unavailable', 'خدمة حفظ الاختبارات غير متوفرة في هذه البيئة حاليًا.');
    }

    const db = helpers.requireDb(env);
    const now = helpers.nowMs(request, env);
    const asm = await helpers.assessments.createSavedAssessment(db, actor, {
      title,
      trackId: derivedTrackId,
      status: 'assigned',
      formCount: forms,
      durationMinutes,
      blueprint: {
        title,
        totalQuestions: questions.length,
        durationMinutes,
        shuffleOptions: true,
        seed: Number.isFinite(Number(body.seed)) ? Number(body.seed) : (now % 2147483647),
      },
      questions,
    }, now);

    return jsonRes({
      ok: true,
      assessment: {
        id: asm.id,
        title: asm.title,
        shareCode: asm.shareCode,
        formCount: asm.formCount,
        questionCount: asm.questionCount,
        status: asm.status,
        examHref: '/wisaa/exam?code=' + encodeURIComponent(asm.shareCode),
      },
    }, 201, {'Cache-Control': 'no-store'});
  }

  return null;
}
