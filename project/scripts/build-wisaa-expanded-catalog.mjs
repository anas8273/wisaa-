// Builds and strictly verifies cloudflare/published81/wisaa/catalog-expanded.mjs
// from the 3 original Wisa'a authoring packs under scripts/wisaa-bank/.
// Compact lazy-parsed JSON format keeps Worker cold-start <5ms and gzip well under 3 MiB.
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import {PRIMARY_MODELS} from './wisaa-bank/pack-primary.mjs';
import {MIDDLE_SECONDARY_MODELS} from './wisaa-bank/pack-middle-secondary.mjs';
import {QIYAS_NATIONAL_MODELS, QIYAS_NATIONAL_PASSAGES} from './wisaa-bank/pack-qiyas-national.mjs';
import {PAIRED_FORM_A_MAP, PAIRED_VARIANTS_B_MODELS} from './wisaa-bank/pack-paired-variants-b.mjs';
import {SEMESTER_VERIFIED_V7_MODELS} from './wisaa-bank/pack-semester-verified-v7.mjs';
import {CATALOG_ITEMS} from '../cloudflare/published81/wisaa/catalog-data.mjs';
import {validateMapEntry} from '../cloudflare/published81/wisaa/catalog-semester.mjs';
import {compareExamVariants} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';

const root = path.resolve(import.meta.dirname, '..');
const outPath = path.join(root, 'cloudflare/published81/wisaa/catalog-expanded.mjs');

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

const rawModels = [...PRIMARY_MODELS, ...MIDDLE_SECONDARY_MODELS, ...QIYAS_NATIONAL_MODELS, ...PAIRED_VARIANTS_B_MODELS, ...SEMESTER_VERIFIED_V7_MODELS];
const passages = QIYAS_NATIONAL_PASSAGES || {};

const seenModelIds = new Set();
const seenStems = new Map();
const seenKeySigs = new Map();
const unitMap = new Map();
const units = [];
const models = [];
// Compact items dictionary: id -> [q, o, c, e, s, h, p?, cm?]
// where cm (when present) is [semester, edition, refId, lessonAr, outcomeAr]
const items = {};

const errors = [];
const trackCounts = {};
const trackSkills = {};
const gradeCounts = {};
const examTypeCounts = {};

const normStem = s => String(s || '').toLowerCase()
  .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/[ىئئی]/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ک/g, 'ك')
  .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
  .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

// Seed normalized Nafes catalog stems so expanded models never duplicate Nafes items either.
const nafesStems = new Map();
for (const [id, it] of Object.entries(CATALOG_ITEMS)) {
  if (it?.q) nafesStems.set(normStem(it.q), id);
}

for (const m of rawModels) {
  const ctx = `model ${m?.id || '?'}`;
  if (!m || typeof m.id !== 'string' || !/^ws-[a-z0-9-]{3,80}$/.test(m.id)) {
    errors.push(`${ctx}: invalid id`); continue;
  }
  if (seenModelIds.has(m.id)) { errors.push(`${ctx}: duplicate id`); continue; }
  seenModelIds.add(m.id);

  if (!VALID_TRACKS.has(m.track)) errors.push(`${ctx}: invalid track "${m.track}"`);
  if (!VALID_EXAM_TYPES.has(m.examType)) errors.push(`${ctx}: invalid examType "${m.examType}"`);
  if (!SUBJECT_AR[m.subject]) errors.push(`${ctx}: unknown subject "${m.subject}"`);
  if (m.gradeId && !GRADE_META[m.gradeId]) errors.push(`${ctx}: unknown gradeId "${m.gradeId}"`);
  if (!Array.isArray(m.items) || m.items.length < 8) errors.push(`${ctx}: needs >= 8 items, got ${m.items?.length || 0}`);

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

    const skey = `${m.subject}|${normStem(q)}`;
    if (seenStems.has(skey)) errors.push(`${ictx}: duplicate stem with ${seenStems.get(skey)}: "${q.slice(0, 60)}"`);
    else seenStems.set(skey, ictx);
    if (nafesStems.has(normStem(q))) errors.push(`${ictx}: duplicates Nafes item ${nafesStems.get(normStem(q))}: "${q.slice(0, 60)}"`);

    let compactCm = null;
    if (it?.curriculumMeta) {
      const vcm = validateMapEntry({...it.curriculumMeta, _inline: true});
      if (!vcm.ok) errors.push(`${ictx}: invalid curriculumMeta (${vcm.errors.join(',')})`);
      else compactCm = [it.curriculumMeta.semester, String(it.curriculumMeta.edition), String(it.curriculumMeta.reference), it.curriculumMeta.lessonAr, it.curriculumMeta.outcomeAr];
    }

    const iid = `${m.id}-q${idx + 1}`;
    itemIds.push(iid);
    modelSkills.add(s);
    trackSkSet.add(s);
    const tuple = [q, o, c, e, s, h];
    if (p || compactCm) tuple.push(p || '');
    if (compactCm) tuple.push(compactCm);
    items[iid] = tuple;
  });

  // KEY-01 build-time guardrails across ALL 167 models (not only curriculumMeta models):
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
  if (m.curriculumMeta) {
    const mv = validateMapEntry({...m.curriculumMeta, _inline: true});
    if (!mv.ok) errors.push(`${ctx}: invalid model curriculumMeta (${mv.errors.join(',')})`);
  }

  const pairMeta = PAIRED_FORM_A_MAP[m.id] || null;
  const verifiedVariantPairId = m.verifiedVariantPairId || pairMeta?.pairId || '';
  const variantCode = m.variantCode || pairMeta?.variantCode || '';
  const secondaryTrack = m.secondaryTrack || pairMeta?.secondaryTrack || '';
  const modelCm = m.curriculumMeta
    ? [m.curriculumMeta.semester, String(m.curriculumMeta.edition), String(m.curriculumMeta.reference), m.curriculumMeta.lessonAr, m.curriculumMeta.outcomeAr]
    : null;
  models.push({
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
    humanExpertVerified: false,
    ...(verifiedVariantPairId ? {verifiedVariantPairId, variantCode} : {}),
    ...(secondaryTrack ? {secondaryTrack} : {}),
    ...(modelCm ? {cm: modelCm} : {}),
  });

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

if (errors.length) {
  console.error(`CATALOG EXPANSION VALIDATION FAILED (${errors.length} errors):`);
  console.error(errors.slice(0, 40).join('\n'));
  process.exit(1);
}

const payload = {
  generatedAt: new Date().toISOString().slice(0, 10),
  units,
  models,
  items,
  passages,
};

const jsonStr = JSON.stringify(payload);
const code = `// Auto-generated by scripts/build-wisaa-expanded-catalog.mjs — DO NOT EDIT BY HAND.
// Original Wisa'a practice models across all 12 Saudi grades, Masarat, Finals, Central, Qiyas, STEP & License.
// Lazy JSON.parse keeps Cloudflare Worker cold-start fast (<5ms) and compact in bundle size.
const RAW = ${JSON.stringify(jsonStr)};
let cache = null;
export function loadExpandedCatalog() {
  if (cache) return cache;
  const d = JSON.parse(RAW);
  const expandCm = (c, gradeId, subject) => c ? {gradeId, subject, semester: c[0], edition: c[1], reference: c[2], lessonAr: c[3], outcomeAr: c[4], rights: 'authorised'} : null;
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

await fs.writeFile(outPath, code, 'utf8');
const rawBytes = Buffer.byteLength(code, 'utf8');
const gzBytes = zlib.gzipSync(Buffer.from(code, 'utf8')).length;
const totalItems = Object.keys(items).length;
const trackSummary = {};
for (const k of Object.keys(trackCounts)) {
  trackSummary[k] = {items: trackCounts[k], skills: trackSkills[k].size};
}
console.log(JSON.stringify({
  ok: true,
  outPath: path.relative(root, outPath),
  models: models.length,
  units: units.length,
  items: totalItems,
  passages: Object.keys(passages).length,
  rawKB: Math.round(rawBytes / 1024),
  gzipKB: Math.round(gzBytes / 1024),
  trackSummary,
  gradeCounts,
  examTypeCounts,
  verifiedVariantPairs: verifiedPairsSummary.length,
  verifiedPairsSummary,
}, null, 2));
