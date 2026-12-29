import {isPracticeScope} from './curriculum-scope-v19.mjs';
import {annualCentralItems} from './central-supplements.mjs';
import {reviewedFields} from './editorial-v21.mjs';
import {distributeProportionalPoints} from './question-plan.mjs';
// Wisa'a catalog data layer: unified index over the Nafes catalog (catalog-data.mjs) AND the
// expanded 12-grade / Masarat / Finals / Central / Qiyas / STEP / License bank (catalog-expanded.mjs),
// Saudi grade/subject/exam-type structure, Arabic-normalized search, key-free public projections and a
// deterministic (seeded) multi-form shuffle shared by the printable sheet, Word export and answer key.
// Answer keys (`c`) never leave this module except via answerFor() (single-item check) and keyFor() (teacher export).
import {CATALOG_UNITS, CATALOG_MODELS, CATALOG_ITEMS, CATALOG_PASSAGES} from './catalog-data.mjs';
import {loadExpandedCatalog} from './catalog-expanded.mjs';
import {
  OFFLOADED_PACK_DESCRIPTORS, buildOffloadedCatalogMetadata, offloadedPackKeyForId,
  readVerifiedBankPack, readVerifiedBankPacks,
} from './catalog-pack-loader.mjs';
import {WisaaError} from './wisaa-http.mjs';
import {
  DEFAULT_SEMESTER_INDEX, ACTIVE_EDITION, SEMESTER_PROVEN, SEMESTER_UNKNOWN, SEMESTER_STALE,
  SEMESTER_UNKNOWN_TAG, SEMESTER_STALE_TAG, SEMESTER_AR, PERIOD_AR,
  buildSemesterIndex, semesterInfo, semesterMatch, semesterMatchLabel, migrateModel, revertModel,
  OFFLOADED_V8_EDITION, OFFLOADED_V8_ASSET_PREFIX, OFFLOADED_V8_KEYS, OFFLOADED_V8_SET,
  hasOffloaded1447hPack, isOffloadedEditionActive,
} from './catalog-semester.mjs';

const EXP = loadExpandedCatalog();
const NAFES_MODELS_NORM = CATALOG_MODELS.map(m => ({...m, examType: m.examType || 'nafes', durationMin: m.durationMin || Math.max(15, (m.count || 10) * 2)}));
const RAW_ALL_MODELS = [...NAFES_MODELS_NORM, ...EXP.models];
const EMBEDDED_MODELS = RAW_ALL_MODELS.map(m => migrateModel(m, DEFAULT_SEMESTER_INDEX));
const OFFLOADED_METADATA = buildOffloadedCatalogMetadata();
const OFFLOADED_MODELS = OFFLOADED_METADATA.models.map(m => migrateModel(m, DEFAULT_SEMESTER_INDEX));
const ALL_MODELS = [...EMBEDDED_MODELS, ...OFFLOADED_MODELS];
const ALL_UNITS = [...CATALOG_UNITS, ...EXP.units, ...OFFLOADED_METADATA.units];
const OFFLOADED_ITEMS = new Map();
export {
  ACTIVE_EDITION, SEMESTER_PROVEN, SEMESTER_UNKNOWN, SEMESTER_STALE, SEMESTER_UNKNOWN_TAG, SEMESTER_STALE_TAG,
  SEMESTER_AR, PERIOD_AR, DEFAULT_SEMESTER_INDEX, buildSemesterIndex, semesterInfo, semesterMatch, semesterMatchLabel,
  migrateModel, revertModel,
  OFFLOADED_V8_EDITION, OFFLOADED_V8_ASSET_PREFIX, OFFLOADED_V8_KEYS, OFFLOADED_V8_SET,
  hasOffloaded1447hPack, isOffloadedEditionActive,
};

export const STAGES = [
  {id: 'primary', ar: 'ابتدائي', full: 'المرحلة الابتدائية', tone: 'emerald', icon: 'star'},
  {id: 'middle', ar: 'متوسط', full: 'المرحلة المتوسطة', tone: 'sky', icon: 'book'},
  {id: 'secondary', ar: 'ثانوي', full: 'المرحلة الثانوية', tone: 'amber', icon: 'award'},
];
export const GRADES = [
  {id: 'p1', stage: 'primary', n: 1, ar: 'الأول ابتدائي'}, {id: 'p2', stage: 'primary', n: 2, ar: 'الثاني ابتدائي'},
  {id: 'p3', stage: 'primary', n: 3, ar: 'الثالث ابتدائي'}, {id: 'p4', stage: 'primary', n: 4, ar: 'الرابع ابتدائي'},
  {id: 'p5', stage: 'primary', n: 5, ar: 'الخامس ابتدائي'}, {id: 'p6', stage: 'primary', n: 6, ar: 'السادس ابتدائي'},
  {id: 'm1', stage: 'middle', n: 1, ar: 'الأول متوسط'}, {id: 'm2', stage: 'middle', n: 2, ar: 'الثاني متوسط'},
  {id: 'm3', stage: 'middle', n: 3, ar: 'الثالث متوسط'},
  {id: 's1', stage: 'secondary', n: 1, ar: 'الأول ثانوي'}, {id: 's2', stage: 'secondary', n: 2, ar: 'الثاني ثانوي'},
  {id: 's3', stage: 'secondary', n: 3, ar: 'الثالث ثانوي'},
];
// Full Saudi general-ed + Masarat + Qiyas/National subject definitions.
// `stages` controls which stage grade pages display the subject slot.
export const SUBJECTS = [
  {id: 'reading', ar: 'لغتي — القراءة', short: 'لغتي', icon: 'bookOpen', tone: 'teal', sub: 'reading', stages: ['primary', 'middle', 'secondary']},
  {id: 'math', ar: 'الرياضيات', short: 'الرياضيات', icon: 'calc', tone: 'sky', sub: 'math', stages: ['primary', 'middle', 'secondary']},
  {id: 'science', ar: 'العلوم', short: 'العلوم', icon: 'spark', tone: 'emerald', sub: 'science', stages: ['primary', 'middle']},
  {id: 'physics', ar: 'الفيزياء', short: 'الفيزياء', icon: 'zap', tone: 'sky', sub: 'science', stages: ['secondary']},
  {id: 'chemistry', ar: 'الكيمياء', short: 'الكيمياء', icon: 'spark', tone: 'indigo', sub: 'science', stages: ['secondary']},
  {id: 'biology', ar: 'الأحياء', short: 'الأحياء', icon: 'book', tone: 'emerald', sub: 'science', stages: ['secondary']},
  {id: 'english', ar: 'اللغة الإنجليزية', short: 'الإنجليزية', icon: 'abc', tone: 'indigo', sub: 'english', stages: ['primary', 'middle', 'secondary']},
  {id: 'islamic', ar: 'الدراسات الإسلامية', short: 'الإسلامية', icon: 'moon', tone: 'amber', sub: 'other', stages: ['primary', 'middle', 'secondary']},
  {id: 'social', ar: 'الدراسات الاجتماعية والوطنية', short: 'الاجتماعية', icon: 'globe', tone: 'rose', sub: 'other', stages: ['primary', 'middle']},
  {id: 'digital', ar: 'المهارات والتقنية الرقمية', short: 'الرقمية', icon: 'grid', tone: 'sky', sub: 'other', stages: ['primary', 'middle', 'secondary']},
  {id: 'critical', ar: 'التفكير الناقد', short: 'التفكير الناقد', icon: 'target', tone: 'indigo', sub: 'other', stages: ['middle', 'secondary']},
  {id: 'business', ar: 'إدارة الأعمال والقانون', short: 'الأعمال والقانون', icon: 'briefcase', tone: 'amber', sub: 'other', stages: ['secondary']},
  {id: 'qudrat_quant', ar: 'القدرات — القسم الكمي', short: 'قدرات كمي', icon: 'calc', tone: 'sky', sub: 'math', stages: []},
  {id: 'qudrat_verbal', ar: 'القدرات — القسم اللفظي', short: 'قدرات لفظي', icon: 'bookOpen', tone: 'teal', sub: 'reading', stages: []},
  {id: 'tahsili_sci', ar: 'التحصيلي العلمي', short: 'تحصيلي علمي', icon: 'spark', tone: 'emerald', sub: 'science', stages: []},
  {id: 'tahsili_lit', ar: 'التحصيلي الأدبي', short: 'تحصيلي أدبي', icon: 'book', tone: 'amber', sub: 'reading', stages: []},
  {id: 'step_en', ar: 'كفايات الإنجليزية (STEP)', short: 'STEP', icon: 'abc', tone: 'indigo', sub: 'english', stages: []},
  {id: 'pedagogy', ar: 'التربوي العام (الرخصة)', short: 'الرخصة المهنية', icon: 'award', tone: 'rose', sub: 'other', stages: []},
  {id: 'mawhiba_logic', ar: 'المرونة العقلية وموهبة', short: 'موهبة', icon: 'star', tone: 'amber', sub: 'other', stages: []},
];
export const EXAM_TYPES = [
  {id: 'final', ar: 'نهائي', full: 'اختبار نهائي'},
  {id: 'midterm', ar: 'فتري', full: 'اختبار فتري / منتصف الفصل'},
  {id: 'central', ar: 'مركزي', full: 'نموذج تدريبي مركزي'},
  {id: 'diagnostic', ar: 'تشخيصي', full: 'اختبار تشخيصي / فاقد'},
  {id: 'quiz', ar: 'قصير', full: 'اختبار قصير'},
  {id: 'unit', ar: 'وحدة', full: 'اختبار وحدة'},
  {id: 'nafes', ar: 'نافس', full: 'تدريب نافس'},
  {id: 'qudrat', ar: 'قدرات', full: 'القدرات العامة'},
  {id: 'tahsili', ar: 'تحصيلي', full: 'التحصيلي'},
  {id: 'step', ar: 'STEP', full: 'كفايات الإنجليزية STEP'},
  {id: 'license', ar: 'رخصة مهنية', full: 'الرخصة المهنية — التربوي العام'},
  {id: 'mawhiba', ar: 'موهبة', full: 'مقياس موهبة'},
];
export const EXAM_TYPE_AR = Object.fromEntries(EXAM_TYPES.map(x => [x.id, x.ar]));
export const EXAM_TYPE_FULL_AR = Object.fromEntries(EXAM_TYPES.map(x => [x.id, x.full]));
export const TERM_AR = {1: 'الفترة الأولى', 2: 'الفترة الثانية', 3: 'الفترة الثالثة'};
export const SOURCE_AR = 'من بنك نافس داخل وِساع';
export const WISAA_ORIGINAL_SOURCE_AR = 'من بنك وِساع التدريبي الأصلي';
export function sourceLabelFor(m) {
  if (!m) return WISAA_ORIGINAL_SOURCE_AR;
  if (m.community) return COMMUNITY_SOURCE_AR;
  return m.source === 'wisaa_original_bank' ? WISAA_ORIGINAL_SOURCE_AR : SOURCE_AR;
}

export const gradeById = id => GRADES.find(g => g.id === id) || null;
export const stageById = id => STAGES.find(s => s.id === id) || null;
export const subjectById = id => SUBJECTS.find(s => s.id === id) || null;
export const UNITS = ALL_UNITS;
export const MODELS = ALL_MODELS;
export const TOTAL_MODELS = ALL_MODELS.length;
export const TOTAL_ITEMS = Object.keys(CATALOG_ITEMS).length + Object.keys(EXP.items).length
  + OFFLOADED_PACK_DESCRIPTORS.reduce((sum, pack) => sum + pack.s1Items + pack.s2Items, 0);
const MODEL_BY_ID = new Map(ALL_MODELS.map(m => [m.id, m]));
export const modelById = id => MODEL_BY_ID.get(String(id || '')) || null;
export const unitById = id => ALL_UNITS.find(u => u.id === id) || null;

export function modelsWhere({stage, gradeId, subject, unitId, term, track, examType, examTypes, source, semester, edition, includeOffloaded = true} = {}) {
  return ALL_MODELS.filter(m => (!stage || m.stage === stage)
    && (includeOffloaded || !m.offloadedV8)
    && (gradeId === undefined || gradeId === '' ? true : m.gradeId === gradeId)
    && (!subject || m.subject === subject)
    && (!unitId || m.unitId === unitId || (m.offloadedV8 && m.items.some(id => fullItem(id, m)?.unitId === unitId)))
    && (!term || m.term === Number(term))
    && (!track || m.track === track)
    && (!examType || m.examType === examType)
    && (!examTypes || examTypes.includes(m.examType))
    && (!source || m.source === source)
    && (!semester || (m.semesterStatus === SEMESTER_PROVEN && m.semester === Number(semester)))
    && (!edition || String(m.semesterEdition || '') === String(edition)));
}
/** Public metadata only; full items/keys never appear in the list projection. */
export function listModels(filters = {}) { return modelsWhere(filters).map(modelSummary); }
export function unitsFor(gradeId, subject) {
  return ALL_UNITS.filter(u => u.gradeId === gradeId && u.subject === subject);
}
export function gradesWithModels(stage) {
  return GRADES.filter(g => g.stage === stage).map(g => ({...g, count: modelsWhere({gradeId: g.id}).length}));
}

// ---------- Arabic normalization & search ----------
export function normAr(s) {
  return String(s || '').toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/[ىئئی]/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ک/g, 'ك')
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}
const STOP = new Set(['اختبار', 'اختبارات', 'نموذج', 'نماذج', 'تدريب', 'في', 'من', 'على', 'عن', 'الصف', 'صف', 'مادة', 'ماده', 'و', 'اسئله', 'سؤال'].map(normAr));
const stripAl = t => (t.length > 4 && t.startsWith('ال') ? t.slice(2) : t);
function haystack(m) {
  return normAr([
    m.title, m.unitAr, m.gradeAr, m.subjectAr, TERM_AR[m.term], EXAM_TYPE_AR[m.examType], EXAM_TYPE_FULL_AR[m.examType],
    ...(m.skills || []),
    m.subject === 'reading' ? 'لغتي العربية قراءة كفايات' : '',
    m.track === 'qudrat' ? 'قدرات قياس كمي لفظي' : '',
    m.track === 'tahsili' ? 'تحصيلي قياس علمي ادبي' : '',
    m.track === 'step' ? 'ستيب step قياس انجليزي' : '',
    m.track === 'professional-license' ? 'رخصة مهنية تربوي عام معلمين قياس' : '',
    m.track === 'central-exams' ? 'مركزي مركزية وزارة' : '',
    m.track === 'mawhiba' ? 'موهبة موهوبين استدلال' : '',
    m.track === 'foundational' ? 'فاقد تأسيس تاسيسي' : '',
  ].join(' '));
}
const HAY = new Map(ALL_MODELS.map(m => [m.id, haystack(m)]));
export function searchModels(q, limit = 20) {
  const tokens = normAr(q).split(' ').filter(t => t && !STOP.has(t)).map(stripAl).filter(t => t.length > 1);
  if (!tokens.length) return [];
  const scored = [];
  for (const m of ALL_MODELS) {
    const h = HAY.get(m.id);
    let hits = 0;
    for (const t of tokens) if (h.includes(t)) hits += 1;
    if (hits) scored.push({m, hits, title: normAr(m.title).includes(tokens[0]) ? 1 : 0});
  }
  const all = scored.filter(s => s.hits === tokens.length);
  const pool = all.length ? all : scored;
  return pool.sort((a, b) => b.hits - a.hits || b.title - a.title || a.m.id.localeCompare(b.m.id)).slice(0, limit).map(s => s.m);
}

// Best-effort mapping of free-text grade/subject (community items) onto the catalog structure.
export function gradeFromText(text) {
  const t = normAr(text);
  if (!t) return null;
  const ord = [['اول', 1], ['ثاني', 2], ['ثالث', 3], ['رابع', 4], ['خامس', 5], ['سادس', 6]];
  const stage = /متوسط/.test(t) ? 'm' : /ثانوي/.test(t) ? 's' : /ابتدايي/.test(t) ? 'p' : null;
  for (const [w, n] of ord) if (t.includes(w) && stage) { const id = stage + n; if (gradeById(id)) return id; }
  return null;
}
export function subjectFromText(text) {
  const t = normAr(text);
  if (!t) return null;
  if (/فيزياء/.test(t)) return 'physics';
  if (/كيمياء/.test(t)) return 'chemistry';
  if (/احياء|بييه/.test(t)) return 'biology';
  if (/رياضيات/.test(t)) return 'math';
  if (/علوم/.test(t)) return 'science';
  if (/انجليزي|english|step/.test(t)) return 'english';
  if (/لغتي|عربي|قراءه|كفايات|ادب/.test(t)) return 'reading';
  if (/اسلامي|قران|فقه|توحيد|حديث|تفسير/.test(t)) return 'islamic';
  if (/اجتماعي|وطنيه|تاريخ|جغرافيا/.test(t)) return 'social';
  if (/رقميه|حاسب|برمجه|بيانات|سيبراني|ذكاء/.test(t)) return 'digital';
  if (/ناقد/.test(t)) return 'critical';
  if (/اعمال|قانون|اقتصاد|ماليه|اداره/.test(t)) return 'business';
  return null;
}

// ---------- Key-free projections ----------
export function itemKind(it) {
  if (it.p) return 'reading';
  if (it.img) return 'figure';
  return ['true_false', 'missing_letter', 'harakat_practice'].includes(it.type) ? it.type : 'mcq';
}
export const KIND_AR = {mcq: 'اختيار من متعدد', true_false: 'صواب وخطأ', missing_letter: 'الحرف الناقص', harakat_practice: 'تدريب الحركات', reading: 'فهم مقروء (نص مشترك)', figure: 'اختيار من متعدد بشكل/رسم'};
export function learnerView(m) {
  // Keep historical semester metadata on the old bank. Mixed review sets are not finals.
  if(/^ws-s2-islamic-final-s[12]-[ab]$/.test(m?.id)){
    const topic=m.id.includes('-s1-')?'التوحيد وفقه المعاملات':'القدر والأسرة والأطعمة والأيمان والقضاء';
    return {...m,title:'مراجعة متنوعة — '+topic+' · نموذج '+(m.id.endsWith('-a')?'أ':'ب'),unitAr:'تدريب متنوع • راجع توزيع مدرستك',mixedReview:true};
  }
  const extra=m?.curriculumMeta?.reference?.id?.startsWith('practice-ws-');
  const annual=/^ws-(s1-(?:biology|critical)-final-s2|s3-(?:biology-final-s[12]|digital-final-s2|reading-final-s1))-/.test(m?.id);
  if(!extra&&!annual)return m;
  const title=m.title.startsWith('الاختبار النهائي')?
    'تدريب إضافي — '+m.subjectAr+' · نموذج '+(m.id.endsWith('-a')?'أ':'ب'):m.title;
  return {...m,title,
    practiceOnly:true,unitAr:'راجع توزيع المقرر مع المعلّم',semesterStatus:SEMESTER_UNKNOWN,
    semesterTag:SEMESTER_UNKNOWN_TAG,semester:null,period:null};
}
export function modelSummary(m) {
  m=learnerView(m);
  // Keep historical IDs and exam type for old attempts, but never
  // present supplementary packs as verified final exams.
  const practice=m.practiceOnly;
  return {
    id: m.id, title: m.title, track: m.track || 'nafes', examType: m.examType || 'nafes', examTypeAr: m.mixedReview?'مراجعة متنوعة':practice ? 'تدريب إضافي' : EXAM_TYPE_AR[m.examType || 'nafes'] || '',
    durationMin: m.durationMin || Math.max(15, (m.count || 10) * 2), source: m.source || 'nafes_training_bank',
    gradeId: m.gradeId, gradeAr: m.gradeAr, stage: m.stage, subject: m.subject, subjectAr: m.subjectAr,
    unitId: m.unitId, unitAr: m.unitAr, term: practice?null:m.term, termAr: practice?'':TERM_AR[m.term] || '', ...(practice?{practiceOnly:true}:{}),
    semester: m.semester ?? null, semesterStatus: m.semesterStatus || SEMESTER_UNKNOWN,
    semesterTag: m.semesterTag || SEMESTER_UNKNOWN_TAG, semesterEdition: m.semesterEdition || null,
    period: m.period ?? null, legacyTerm: m.legacyTerm ?? (Number(m.term) || null),
    legacyTermMeaning: m.legacyTermMeaning || 'period_unverified',
    humanExpertVerified: m.humanExpertVerified === true, isOfficialExam: false,
    skills: m.skills || [], count: m.count,
    ...(m.offloadedV8 ? {bankCourseKey:m.bankCourseKey, sourceVersion:m.sourceVersion,
      rightsStatus:m.rightsStatus, sourceReviewState:m.sourceReviewState, contentLoaded:m.contentLoaded === true,
      needsHumanSmeSignoff:true, questionTypes:['mcq']} : {}),
    href: '/wisaa/model/' + encodeURIComponent(m.id),
  };
}
/** Actual published catalog inventory. Missing cells mean no indexed model, never full curriculum coverage. */
export function catalogCoverage(models = MODELS) {
  const rows = [];
  const itemCount = m => m.offloadedV8 ? m.items.length : m.items.filter(id => Boolean(fullItem(id, m))).length;
  const proofCounts = selected => [1, 2].map(semester => ({semester, edition: ACTIVE_EDITION,
    questionCount: selected.reduce((n, m) => n + m.items.filter(id => {
      const item = fullItem(id, m);
      if (!item && !m.offloadedV8) return false;
      const proof = semesterInfo(m, id, DEFAULT_SEMESTER_INDEX, item);
      return proof.status === SEMESTER_PROVEN && String(proof.edition) === String(ACTIVE_EDITION) && semesterMatch(proof, semester) === 'match';
    }).length, 0)})).filter(row => row.questionCount > 0);
  const summarize = (grade, subject, selected) => ({
    gradeId:grade?.id || '', gradeAr:grade?.ar || 'مسار تدريبي', stage:grade?.stage || 'tracks',
    subject:subject.id, subjectAr:subject.ar, modelCount:selected.length,
    questionCount:selected.reduce((sum,m) => sum + itemCount(m), 0),
    semesters:[...new Set(selected.filter(m => m.semesterStatus === SEMESTER_PROVEN && m.semester).map(m => m.semester))].sort(),
    semesterCoverage:proofCounts(selected),
    unknownSemesterCount:selected.filter(m => m.semesterStatus !== SEMESTER_PROVEN || !m.semester).length,
    editions:[...new Set(selected.map(m => m.semesterEdition || m.edition).filter(Boolean))].sort(),
    skills:[...new Set(selected.flatMap(m => m.skills || []))].sort(),
    humanReviewedCount:selected.filter(m => m.humanExpertVerified === true).length,
    examTypes:[...new Set(selected.map(m => m.examType || 'nafes'))].sort(),
  });
  for (const grade of GRADES) for (const subject of SUBJECTS.filter(s => s.stages.includes(grade.stage))) rows.push(summarize(grade, subject, models.filter(m => m.gradeId === grade.id && m.subject === subject.id)));
  for (const subject of SUBJECTS.filter(s => !s.stages.length)) rows.push(summarize(null, subject, models.filter(m => !m.gradeId && m.subject === subject.id)));
  return {modelCount:models.length, questionCount:models.reduce((n,m) => n + itemCount(m),0), rows,
    embeddedModelCount:models.filter(m => !m.offloadedV8).length,
    offloadedModelCount:models.filter(m => m.offloadedV8).length,
    offloadedQuestionCount:models.filter(m => m.offloadedV8).reduce((n,m) => n + m.items.length, 0),
    loadedOffloadedQuestionCount:models.filter(m => m.offloadedV8 && m.contentLoaded).reduce((n,m) => n + m.items.length, 0),
    provenCurriculumQuestionCount:proofCounts(models).reduce((n,row) => n + row.questionCount, 0),
    humanReviewedModelCount:models.filter(m => m.humanExpertVerified === true).length,
    missingCells:rows.filter(r => !r.modelCount).length, completeCurriculumCoverage:false, futureExamPrediction:false};
}
// Item / passage lookup that works for Nafes bank (CATALOG_ITEMS), expanded bank (EXP.items),
// and community models built by libModel() (private per-model maps that never leave the server).
export function itemOf(m, id) {
  if (m && m.itemsMap) return Object.hasOwn(m.itemsMap, id) ? m.itemsMap[id] : null;
  return CATALOG_ITEMS[id] || EXP.items[id] || OFFLOADED_ITEMS.get(id) || null;
}
export function passageById(id, m) {
  if (m && m.passagesMap) return Object.hasOwn(m.passagesMap, id) ? m.passagesMap[id] : null;
  return CATALOG_PASSAGES[id] || EXP.passages[id] || null;
}
export function modelStats(m) {
  if (m.offloadedV8 && !m.contentLoaded) return {kinds:{mcq:m.count}, skills:{}, count:m.count, metadataOnly:true};
  const kinds = {};
  const skills = {};
  let count = 0;
  for (const id of m.items) {
    const it = itemOf(m, id);
    if (!it) continue;
    count += 1;
    const k = itemKind(it);
    kinds[k] = (kinds[k] || 0) + 1;
    if (it.s) skills[it.s] = (skills[it.s] || 0) + 1;
  }
  return {kinds, skills, count};
}
export const normImgUrl = u => String(u || '').replace(/^\/assets\/(figures\/[a-z0-9-]+\.svg)$/i, '/$1');
export function catalogPointUnits(q) {
  const n = q?.points == null && q?.marks == null ? 1 : Number(q.points ?? q.marks);
  const units = Math.round(n * 100);
  return Number.isFinite(n) && n > 0 && n <= 1000 && Math.abs(units - n * 100) < 1e-7 ? units : null;
}
export function publicItems(m) {
  return m.items.filter(id => itemOf(m, id)).map(id => {
    const it = itemOf(m, id);
    const out = {id, q: it.q, o: it.o.slice(), s: it.s || '', kind: itemKind(it), points: catalogPointUnits(it) / 100};
    if (it.h) out.h = it.h;
    if (it.p) out.p = it.p;
    if (it.img) { out.img = normImgUrl(it.img); out.alt = it.alt || ''; }
    return out;
  });
}
export function passagesFor(items, m) {
  const out = {};
  for (const it of items) {
    const ps = it.p ? passageById(it.p, m) : null;
    if (ps) out[it.p] = {title: ps.title, text: ps.text};
  }
  return out;
}
export function publicModel(m) {
  const items = publicItems(m);
  const out = {...modelSummary(m), items, passages: passagesFor(items, m), sourceAr: sourceLabelFor(m)};
  if (m.community) { out.community = true; out.skipped = m.skipped || 0; out.totalQuestions = m.totalQuestions; out.questionTypes = m.questionTypes; out.unavailableReasons = m.unavailableReasons; out.unresolvedResources = m.unresolvedResources; out.learningAvailable = m.learningPermission?.ok === true; }
  return out;
}
export function answerFor(m, itemId) {
  if (!m || !m.items.includes(itemId)) return null;
  const it = itemOf(m, itemId);
  if (!it) return null;
  return {c: it.c, e: it.e || ''};
}
export function fullItem(id, m) { return itemOf(m, id); }
export const firstStem = m => { for (const id of m.items) { const it = itemOf(m, id); if (it) return it.q; } return ''; };
/** Estimated printed A4 pages (8 questions per page, the same split as the model-page preview). */
export const pageEstimate = n => Math.max(1, Math.ceil((Number(n) || 0) / 8));
export const nPages = n => (n === 1 ? 'صفحة واحدة' : n === 2 ? 'صفحتان' : n <= 10 ? `${String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d])} صفحات` : `${String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d])} صفحة`);

// ---------- Community (teacher-shared) models ----------
export const COMMUNITY_SOURCE_AR = 'نشره معلم في مجتمع وِساع';
export const LIB_ID_RE = /^lib_[a-f0-9]{32}$/;
const cl = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const KEY_LETTERS = new Map([['أ', 0], ['ا', 0], ['إ', 0], ['a', 0], ['ب', 1], ['b', 1], ['ج', 2], ['c', 2], ['د', 3], ['d', 3], ['هـ', 4], ['ه', 4], ['e', 4], ['و', 5], ['f', 5]]);
function optionText(o) {
  if (typeof o === 'string' || typeof o === 'number') return cl(o, 300);
  if (o && typeof o === 'object') return cl(o.text ?? o.label ?? '', 300);
  return '';
}
// Resolves a single-answer key (option id, option text, letter, or 0-based `correct`) to an index; -1 when ambiguous/missing.
function keyIndex(q, opts, texts) {
  const keys = Array.isArray(q.answerKey) ? q.answerKey : q.answerKey !== undefined && q.answerKey !== null && q.answerKey !== '' ? [q.answerKey] : [];
  const hits = new Set();
  for (const k of keys) {
    const ids = opts.map((o, i) => (o && typeof o === 'object' ? o.id || `opt_${i + 1}` : `opt_${i + 1}`) === k ? i : -1).filter(i => i >= 0);
    if (ids.length > 1) return -1;
    let idx = ids.length ? ids[0] : -1;
    if (idx < 0) { const matches = texts.map((v, i) => v === cl(k, 300) ? i : -1).filter(i => i >= 0); if (matches.length > 1) return -1; if (matches.length) idx = matches[0]; }
    if (idx < 0 && q.type === 'true_false') {
      const tf = v => /^(?:true|صواب|صح|صحيح)$/i.test(String(v).trim()) ? true : /^(?:false|خطأ|خطا|خاطئ)$/i.test(String(v).trim()) ? false : null;
      const value = typeof k === 'boolean' ? k : tf(k);
      const matches = value === null ? [] : texts.map((v, i) => tf(v) === value ? i : -1).filter(i => i >= 0);
      if (matches.length === 1) idx = matches[0];
    }
    if (idx < 0 && typeof k === 'string') { const l = KEY_LETTERS.get(k.trim().replace(/^[([]+|[)\].\-:\s]+$/g, '').toLowerCase()); if (l !== undefined && l < texts.length) idx = l; }
    if (idx < 0) return -1;
    hits.add(idx);
  }
  if (Number.isInteger(q.correct) && q.correct >= 0 && q.correct < texts.length) hits.add(q.correct);
  return hits.size === 1 ? [...hits][0] : -1;
}
function safeImg(q) {
  const src = String(q?.media?.src || q?.media?.url || q?.image || '');
  return !src.split('/').some(p => p === '.' || p === '..') && /^\/(?!\/)[A-Za-z0-9/_.\-]{1,200}\.(?:svg|png|jpe?g|webp|gif)$/i.test(src) ? src : '';
}
const COMMUNITY_CHOICE_TYPES = new Set(['mcq', 'true_false', 'missing_letter', 'harakat_practice']);
export const COMMUNITY_TYPE_AR = {mcq: 'اختيار من متعدد', true_false: 'صواب وخطأ', missing_letter: 'الحرف الناقص', harakat_practice: 'تدريب الحركات', multi_select: 'اختيار متعدد الإجابات', short_answer: 'إجابة قصيرة', essay: 'مقالي', reading_comprehension: 'فهم مقروء', listening: 'استماع'};
function convertQuestion(q, id, pid) {
  if (!q || typeof q !== 'object') return null;
  const type = q.type || 'mcq';
  if (!COMMUNITY_CHOICE_TYPES.has(type)) return null;
  const opts = Array.isArray(q.options) ? q.options : [];
  const texts = opts.map(optionText);
  if (texts.length < 2 || texts.length > 6 || texts.some(t => !t)) return null;
  const stem = cl(q.stem ?? q.q ?? q.question, 1000);
  if (stem.length < 2) return null;
  if ((q.media?.src || q.media?.url || q.image) && !safeImg(q)) return null;
  const c = keyIndex(q, opts, texts), pointUnits = catalogPointUnits(q);
  if (c < 0 || pointUnits === null) return null;
  const it = {points: pointUnits / 100, q: stem, o: texts, c, type, e: cl(q.explanation, 600), s: cl(q.skillId || (Array.isArray(q.skills) ? q.skills[0] : '') || '', 80)};
  const h = cl(q.hint, 300); if (h) it.h = h;
  if (pid) it.p = pid;
  const img = safeImg(q); if (img) { it.img = img; it.alt = cl(q.media?.alt || q.alt || '', 200); }
  return it;
}
/**
 * Adapts a published community library row (+ its sanitized payload) to the catalog model shape.
 * Only single-answer option questions (including reading sub-questions) become items;
 * everything else is counted in `skipped` and listed honestly. Keys stay in the private itemsMap.
 */
export function libModel(row, payload, gradeId, subjectId) {
  const itemsMap = Object.create(null), passagesMap = Object.create(null), items = [];
  const questionTypes = Object.create(null), unavailableReasons = {unsupported: 0, invalid: 0};
  const active = new WeakSet();
  let skipped = 0, total = 0, unresolvedResources = 0;
  const walk = (node, path, depth = 0, pid = null, context = '', question = false, picture = null) => {
    if (depth > 16) { unresolvedResources += 1; return; }
    if (!node || typeof node !== 'object' || Array.isArray(node)) {
      if (question) { total += 1; skipped += 1; unavailableReasons.invalid += 1; }
      else if (node !== null && node !== undefined) unresolvedResources += 1;
      return;
    }
    if (active.has(node)) { unresolvedResources += 1; return; }
    active.add(node);
    const groups = [];
    if (Array.isArray(node.subQuestions) && node.subQuestions.length) groups.push(['', node.subQuestions, true]);
    if (Array.isArray(node.questions)) groups.push(['q', node.questions, true]);
    else if (Array.isArray(node.items)) groups.push(['q', node.items, false]);
    if (Array.isArray(node.sections)) groups.push(['s', node.sections, false]);
    if (Array.isArray(node.children)) groups.push(['c', node.children, false]);
    const embedded = node.payload && typeof node.payload === 'object' && !Array.isArray(node.payload);
    if (groups.length || embedded) {
      let passage = pid;
      const text = cl(node.passage, 200_000);
      if (text) { passage = 'p' + path; passagesMap[passage] = {title: cl(node.stem || node.title || 'نص قرائي', 200), text}; }
      const src = safeImg(node), rawImage = node.media?.src || node.media?.url || node.image;
      const imageConflict = (rawImage && !src) || (picture && src && picture.src !== src);
      const sharedImage = src ? {src, alt: cl(node.media?.alt || node.alt || '', 200)} : picture;
      const blocked = context || (node.type === 'listening' ? 'listening' : imageConflict ? 'invalid' : node.type === 'reading_comprehension' && !text && !pid ? 'reading_comprehension' : '');
      for (const [key, list, isQuestion] of groups) list.forEach((child, i) => walk(child, path + (path ? '-' : '') + key + (i + 1), depth + 1, passage, blocked, isQuestion, sharedImage));
      if (embedded) walk(node.payload, path + '-p', depth + 1, passage, blocked, false, sharedImage);
    } else if (question || node.stem !== undefined || node.q !== undefined || node.question !== undefined || Array.isArray(node.options) || (node.type && !['collection', 'form', 'lesson', 'section', 'reference', 'resource'].includes(node.type))) {
      total += 1;
      const type = cl(node.type || 'mcq', 60), id = path || 'q1';
      questionTypes[type] = (questionTypes[type] || 0) + 1;
      let it = context ? null : convertQuestion(node, id, pid);
      if (it && picture) {
        if (it.img && it.img !== picture.src) it = null;
        else { it.img = picture.src; it.alt = it.alt || picture.alt; }
      }
      if (it) { itemsMap[id] = it; items.push(id); }
      else { skipped += 1; unavailableReasons[context !== 'invalid' && (context || !COMMUNITY_CHOICE_TYPES.has(type)) ? 'unsupported' : 'invalid'] += 1; }
    } else if (path) unresolvedResources += 1;
    active.delete(node);
  };
  walk(payload || {}, '');
  const g = gradeId ? gradeById(gradeId) : null;
  const skills = [...new Set(items.map(id => itemsMap[id].s).filter(Boolean))];
  return {
    id: row.id, title: cl(row.title, 200) || 'نموذج معلم', track: 'community', source: 'community', community: true,
    stage: g ? g.stage : '', gradeId: g ? g.id : '', gradeAr: cl(row.grade, 100) || (g ? g.ar : 'صف غير محدد'),
    subject: subjectId || 'other', subjectAr: cl(row.subject, 100) || 'مادة غير محددة', unitId: '', unitAr: 'نموذج معلم', term: 0,
    examType: ({periodic:'midterm',professional_license:'license'}[payload?.examType] || cl(payload?.examType, 40)) || 'general',
    skills, items, count: items.length, itemsMap, passagesMap, skipped, totalQuestions: total, questionTypes, unavailableReasons, unresolvedResources, kind: row.kind,
    description: typeof payload?.description === 'string' ? cl(payload.description, 400) : '', rightsNote: cl(row.rights_note, 200),
    createdAt: Number(row.created_at) || null, updatedAt: Number(row.updated_at) || null, copies: Number(row.copies || 0),
  };
}

// ---------- Deterministic multi-form shuffle ----------
function hash32(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function shuffle(arr, r) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const OPTION_LETTERS_AR = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];
const OPTION_LETTERS_EN = ['A', 'B', 'C', 'D', 'E', 'F'];
const OPT_LETTER_MAP = new Map([
  ['أ', 0], ['ا', 0], ['إ', 0], ['آ', 0], ['a', 0],
  ['ب', 1], ['b', 1], ['ج', 2], ['c', 2], ['د', 3], ['d', 3],
  ['هـ', 4], ['ه', 4], ['e', 4], ['و', 5], ['f', 5],
]);
const normOpt = t => String(t ?? '').trim()
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/[أإآ]/g, 'ا')
  .replace(/ى/g, 'ي')
  .replace(/ة/g, 'ه')
  .replace(/\s+/g, ' ');
const TAIL_ANCHOR_RE = /(?:جميع|كل)\s+ما\s+(?:سبق|ذكر)|لا\s+شيء\s+مما\s+(?:سبق|ذكر)|(?:جميع|كل)\s+(?:الاجابات|الخيارات)(?:\s+صحيحه)?|غير\s+ذلك|كلاهما\s+صحيح|all\s+of\s+the\s+above|none\s+of\s+the\s+above|all\s+(?:choices|answers)\s+are\s+correct|both\s+of\s+the\s+above/i;
const POS_REF_OPT_RE = /(?:^|[\s(])(?:ا|ب|ج|د)\s*و\s*(?:ا|ب|ج|د)(?:$|[\s)،.])|both\s+[a-d]\s+and\s+[a-d]|(?:options?|choices?)\s+[a-d]\s+and\s+[a-d]|(?:الخياران|الاجابتان)\s+(?:الاول|الاولي|الثاني|السابقان|السابقتان)|(?:الاول|الثاني)\s+و(?:الثاني|الثالث)(?:\s+معا)?|^(?:كلاهما(?:\s+معا)?|الاثنان\s+معا|both(?:\s+of\s+the\s+above)?)$/i;
const LABEL_BIND_OPT_RE = /^(?:(?:الشكل|الرسم|الجزء|الموضع|الخطوه|المنطقه|النقطه|figure|part|step|point)\s*[\(\[]?[ابجده1-6A-F][\)\]]?|[\(\[]?[ابجدهA-F][\)\]]?)$/i;
const LABEL_BIND_STEM_RE = /(?:الشكل|الرسم|الصوره|المخطط|الجدول|النص).*(?:المشار\s+اليه|الرمز|الحرف|الرقم|الموضع)|(?:labeled|marked|indicated)\s+(?:by|with|as)/i;
const ORDERED_SCALES = [
  ['الاول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس'],
  ['اول', 'ثاني', 'ثالث', 'رابع', 'خامس', 'سادس'],
  ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'],
  ['ابدا', 'نادرا', 'احيانا', 'غالبا', 'دايما'],
  ['never', 'rarely', 'sometimes', 'often', 'always'],
  ['الاحد', 'الاثنين', 'الثلاثاء', 'الاربعاء', 'الخميس', 'الجمعه', 'السبت'],
  ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'],
  ['الشتاء', 'الربيع', 'الصيف', 'الخريف'],
  ['winter', 'spring', 'summer', 'autumn'],
  ['winter', 'spring', 'summer', 'fall'],
];
export const FORM_LABELS = ['أ', 'ب', 'ج', 'د'];

function parseNumericOptionParts(text) {
  const raw = String(text ?? '').trim()
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[−–—]/g, '-')
    .replace(/\u066C/g, '')
    .replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1')
    .replace(/٫/g, '.');
  const m = /^(.*?)([+-]?\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)?)(.*)$/.exec(raw);
  if (!m) return null;
  if (/\d/.test(m[1]) || /\d/.test(m[3])) return null;
  const prefix = normOpt(m[1]).toLowerCase();
  const suffix = normOpt(m[3]).toLowerCase();
  if (prefix.length > 12 || suffix.length > 24) return null;
  const numStr = m[2].trim();
  let val;
  if (numStr.includes('/')) {
    const [a, b] = numStr.split('/').map(Number);
    if (!Number.isFinite(a) || !Number.isFinite(b) || b === 0) return null;
    val = a / b;
  } else {
    val = Number(numStr);
  }
  return Number.isFinite(val) ? {val, prefix, suffix} : null;
}

function isOrderedScale(texts) {
  if (texts.length < 3) return false;
  const norms = texts.map(t => normAr(t));
  for (const sc of ORDERED_SCALES) {
    const idxs = norms.map(n => sc.indexOf(n));
    if (idxs.every(i => i >= 0)) {
      const asc = idxs.every((v, k) => k === 0 || idxs[k - 1] < v);
      const desc = idxs.every((v, k) => k === 0 || idxs[k - 1] > v);
      if (asc || desc) return true;
    }
  }
  return false;
}

export function stableOptionId(itemId, origIndex) {
  return `opt_${Number(origIndex) + 1}`;
}

export function normalizeQuestionOptions(q) {
  const raw = Array.isArray(q?.options) ? q.options : (Array.isArray(q?.o) ? q.o : []);
  const seen = new Set();
  return raw.map((opt, idx) => {
    const isObj = opt && typeof opt === 'object';
    const baseId = String((isObj ? opt.id : '') || stableOptionId(q?.id || '', idx)).trim() || stableOptionId(q?.id || '', idx);
    const id = seen.has(baseId) ? `${baseId}_${idx + 1}` : baseId;
    seen.add(id);
    const text = isObj ? String(opt.text ?? opt.label ?? '').trim() : String(opt ?? '').trim();
    const origIndex = isObj && Number.isInteger(opt.origIndex) ? opt.origIndex : idx;
    return {id, text, origIndex};
  });
}

export function resolveAnswerByOptionId(q, options = null, {isEnglish = false} = {}) {
  const opts = Array.isArray(options) ? options : normalizeQuestionOptions(q);
  const letters = isEnglish ? OPTION_LETTERS_EN : OPTION_LETTERS_AR;
  if (!opts.length) {
    return {correctOptionId: null, correctOptionIds: [], correctIndex: -1, correctIndices: [], correctTexts: [], correctLetter: null};
  }
  const hitIndices = [];
  const addIdx = idx => { if (Number.isInteger(idx) && idx >= 0 && idx < opts.length && !hitIndices.includes(idx)) hitIndices.push(idx); };
  const matchToken = tok => {
    if (tok === undefined || tok === null || tok === '') return -1;
    const s = String(tok).trim();
    let idx = opts.findIndex(o => o.id === s);
    if (idx >= 0) return idx;
    idx = opts.findIndex(o => o.text === s);
    if (idx >= 0) return idx;
    const low = normAr(s);
    idx = opts.findIndex(o => normAr(o.text) === low);
    if (idx >= 0) return idx;
    const cleaned = s.replace(/^[([]+|[)\].\-:\s]+$/g, '').toLowerCase();
    if (OPT_LETTER_MAP.has(cleaned)) {
      const li = OPT_LETTER_MAP.get(cleaned);
      if (li < opts.length) return li;
    }
    return -1;
  };
  if (Array.isArray(q?.correctOptionIds) && q.correctOptionIds.length) {
    for (const cid of q.correctOptionIds) addIdx(opts.findIndex(o => o.id === String(cid)));
  }
  if (!hitIndices.length && q?.correctOptionId) {
    addIdx(opts.findIndex(o => o.id === String(q.correctOptionId)));
  }
  if (!hitIndices.length && Array.isArray(q?.answerKey)) {
    for (const k of q.answerKey) addIdx(matchToken(k));
  } else if (!hitIndices.length && q?.answerKey !== undefined && q?.answerKey !== null && q?.answerKey !== '') {
    addIdx(matchToken(q.answerKey));
  }
  if (!hitIndices.length) {
    const rawIdx = Number.isInteger(q?.correctIndex) ? q.correctIndex : (Number.isInteger(q?.correct) ? q.correct : (Number.isInteger(q?.c) ? q.c : -1));
    if (rawIdx >= 0 && rawIdx < opts.length) addIdx(rawIdx);
  }
  hitIndices.sort((a, b) => a - b);
  const single = hitIndices.length === 1 && q?.type !== 'multi_select';
  return {
    correctOptionId: single ? opts[hitIndices[0]].id : null,
    correctOptionIds: hitIndices.map(i => opts[i].id),
    correctIndex: single ? hitIndices[0] : -1,
    correctIndices: hitIndices,
    correctTexts: hitIndices.map(i => opts[i].text),
    correctLetter: single ? (letters[hitIndices[0]] || String(hitIndices[0] + 1)) : (hitIndices.length ? hitIndices.map(i => letters[i] || String(i + 1)) : null),
  };
}

/**
 * Classifies whether a question's options can be shuffled, must pin tail anchors ("جميع ما سبق"),
 * or must remain strictly fixed (logical/numeric sequences, positional references, image/passage bindings, T/F).
 */
export function classifyOptionShufflability(q, options = null) {
  const opts = Array.isArray(options) ? options : normalizeQuestionOptions(q);
  const texts = opts.map(o => o.text);
  const normTexts = texts.map(normOpt);
  const stemNorm = normOpt(q?.stem ?? q?.q ?? '');
  if (q?.shuffleOptions === false || q?.lockOptionOrder === true) {
    return {mode: 'fixed_all', reason: 'explicit_lock', pinnedTailCount: 0};
  }
  if (q?.type === 'true_false' || texts.length <= 2) {
    return {mode: 'fixed_all', reason: 'binary_or_true_false', pinnedTailCount: 0};
  }
  if (normTexts.some(t => POS_REF_OPT_RE.test(t))) {
    return {mode: 'fixed_all', reason: 'positional_option_reference', pinnedTailCount: 0};
  }
  if ((q?.media || q?.img || q?.passage || q?.p || LABEL_BIND_STEM_RE.test(stemNorm)) && normTexts.every(t => LABEL_BIND_OPT_RE.test(t))) {
    return {mode: 'fixed_all', reason: 'image_or_passage_label_binding', pinnedTailCount: 0};
  }
  const numParts = texts.map(parseNumericOptionParts);
  if (numParts.length >= 3 && numParts.every(p => p !== null)) {
    const p0 = numParts[0];
    const sameAffix = numParts.every(p => p.prefix === p0.prefix && p.suffix === p0.suffix);
    if (sameAffix) {
      const vals = numParts.map(p => p.val);
      const asc = vals.every((v, i) => i === 0 || vals[i - 1] < v);
      const desc = vals.every((v, i) => i === 0 || vals[i - 1] > v);
      if (asc || desc) return {mode: 'fixed_all', reason: 'numeric_logical_sequence', pinnedTailCount: 0};
    }
  }
  if (isOrderedScale(texts)) {
    return {mode: 'fixed_all', reason: 'logical_sequence', pinnedTailCount: 0};
  }
  const anchorFlags = normTexts.map(t => TAIL_ANCHOR_RE.test(t));
  if (anchorFlags.some(Boolean)) {
    let tailCount = 0;
    for (let i = anchorFlags.length - 1; i >= 0 && anchorFlags[i]; i--) tailCount++;
    const nonTailAnchor = anchorFlags.slice(0, anchorFlags.length - tailCount).some(Boolean);
    if (!nonTailAnchor && tailCount >= 1 && texts.length - tailCount >= 2) {
      return {mode: 'pin_tail', reason: 'tail_anchor_preserved', pinnedTailCount: tailCount};
    }
    return {mode: 'fixed_all', reason: 'anchor_non_tail_fixed', pinnedTailCount: 0};
  }
  return {mode: 'shuffle_all', reason: 'shuffleable', pinnedTailCount: 0};
}

/**
 * Independently shuffles a vocabulary word bank so it NEVER mirrors the answer order
 * and distributes distractor words into interior slots (not clustered at the end).
 */
export function shuffleWordBankIndependent(wordBank, answerOrder = [], seedStr = 'wb-v7') {
  const bank = [...new Set((Array.isArray(wordBank) ? wordBank : []).map(w => String(w || '').trim()).filter(Boolean))];
  if (bank.length <= 2) return bank;
  const answers = (Array.isArray(answerOrder) ? answerOrder : []).map(w => String(w || '').trim().toLowerCase());
  const ansSet = new Set(answers);
  const distractors = bank.filter(w => !ansSet.has(w.toLowerCase()));
  const countMatches = arr => answers.reduce((acc, a, i) => acc + (i < arr.length && arr[i].toLowerCase() === a ? 1 : 0), 0);
  const countAdjSeq = arr => {
    let adj = 0;
    for (let i = 0; i < arr.length - 1; i++) {
      const a = answers.indexOf(arr[i].toLowerCase());
      const b = answers.indexOf(arr[i + 1].toLowerCase());
      if (a >= 0 && b === a + 1) adj++;
    }
    return adj;
  };
  const distractorsClusteredAtEnd = arr => {
    if (!distractors.length) return false;
    const tail = arr.slice(Math.max(0, arr.length - distractors.length)).map(w => w.toLowerCase());
    return distractors.every(d => tail.includes(d.toLowerCase()));
  };
  let best = null;
  let bestScore = Infinity;
  for (let attempt = 0; attempt < 250; attempt++) {
    const cand = shuffle(bank, rng(hash32(`${seedStr}#${attempt}`)));
    const m = countMatches(cand);
    const adj = countAdjSeq(cand);
    const tailBad = distractorsClusteredAtEnd(cand) ? 10 : 0;
    const score = m * 100 + tailBad + adj * 5;
    if (score < bestScore) { bestScore = score; best = cand; }
    if (score === 0) return cand;
  }
  return best || bank;
}

/**
 * Builds printable forms from selected item ids. Form 1 keeps the original order; forms 2..4 shuffle
 * passage blocks/questions and shuffleable options (guarding tail anchors, logical/numeric sequences,
 * positional references, and image/passage label bindings) with a reproducible seed derived from model/version.
 */
export function buildForms(m, selectedIds, formCount = 1, {withKeys = false, version = '1.0', seed = '', totalPoints = null} = {}) {
  const ids = selectedIds.filter(id => m.items.includes(id) && itemOf(m, id));
  const allocated = distributeProportionalPoints(ids.map(id => catalogPointUnits(itemOf(m,id)) / 100), totalPoints);
  const marks = new Map(ids.map((id,i) => [id,allocated[i]]));
  const n = Math.max(1, Math.min(4, Number(formCount) || 1));
  const blocks = [];
  for (const id of ids) {
    const it = itemOf(m, id);
    const last = blocks[blocks.length - 1];
    if (it.p && last && last.p === it.p) last.ids.push(id); else blocks.push({p: it.p || null, ids: [id]});
  }
  const forms = [];
  for (let f = 0; f < n; f++) {
    const seedKey = `${m.id}#form${f}${version && version !== '1.0' ? '#v' + version : ''}${seed ? '#' + seed : ''}`;
    const r = rng(hash32(seedKey));
    const order = f === 0 ? blocks : shuffle(blocks, r);
    const questions = [];
    for (const b of order) {
      const bIds = f === 0 ? b.ids : shuffle(b.ids, r);
      for (const id of bIds) {
        const it = itemOf(m, id);
        const idx = it.o.map((_, i) => i);
        const normOpts = it.o.map((text, oi) => ({id: stableOptionId(id, oi), text: String(text), origIndex: oi}));
        const guard = classifyOptionShufflability({id, stem: it.q, p: it.p, img: it.img}, normOpts);
        let perm = idx;
        if (f > 0) {
          if (guard.mode === 'shuffle_all') perm = shuffle(idx, r);
          else if (guard.mode === 'pin_tail') {
            const cut = idx.length - guard.pinnedTailCount;
            perm = [...shuffle(idx.slice(0, cut), r), ...idx.slice(cut)];
          }
        }
        const q = {
          id, q: it.q, o: perm.map(i => it.o[i]), order: perm, points: marks.get(id),
          optionIds: perm.map(i => stableOptionId(id, i)),
          shuffleGuard: guard.reason, s: it.s || '',
        };
        if (it.p) q.p = it.p;
        if (it.img) { q.img = normImgUrl(it.img); q.alt = it.alt || ''; }
        if (withKeys) {
          const ci = perm.indexOf(it.c);
          q.key = ci;
          q.correctOptionId = stableOptionId(id, it.c);
          q.correctSlotLetter = OPTION_LETTERS_AR[ci] || String(ci + 1);
          q.e = it.e || '';
        }
        questions.push(q);
      }
    }
    forms.push({
      label: FORM_LABELS[f],
      kind: f === 0 ? 'primary' : 'shuffled_copy',
      independentVariant: f === 0,
      formVersion: String(version || '1.0'),
      questions,
    });
  }
  return forms;
}

// ---------- Stage 3 KEY-02 / KEY-03 / KEY-04 / KEY-05 Canonical Engine ----------
function deepCloneSafe(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}
function deepFreeze(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  Object.freeze(obj);
  for (const val of Object.values(obj)) deepFreeze(val);
  return obj;
}
function hexHash64(str) {
  const a = hash32(str).toString(16).padStart(8, '0');
  const b = hash32(str + '|wisaa_k3_v7').toString(16).padStart(8, '0');
  return a + b;
}

export function computeExamContentHash(exam) {
  const qs = Array.isArray(exam?.questions) ? exam.questions : (Array.isArray(exam?.items) ? exam.items : []);
  const canonical = qs.map((q, idx) => {
    const opts = normalizeQuestionOptions(q);
    const ans = resolveAnswerByOptionId(q, opts);
    return {
      id: String(q.id || q.questionId || `q_${idx + 1}`),
      type: String(q.type || 'mcq'),
      stem: String(q.stem ?? q.q ?? '').trim(),
      points: Number(q.points || 1),
      options: opts.map(o => [o.id, o.text]),
      key: ans.correctOptionIds.length ? ans.correctOptionIds : (q.answerKey ?? null),
      passageId: q.passageId || q.p || null,
      passage: q.passage ? String(q.passage).trim() : null,
      media: q.media?.svg ? hexHash64(q.media.svg) : (q.media?.src || q.img || null),
      wordBank: Array.isArray(q.sectionWordBank) ? q.sectionWordBank : null,
    };
  });
  return 'cv_' + hexHash64(JSON.stringify(canonical));
}

/**
 * Deterministic, reproducible seeded shuffle for any full exam form (Form C / multi-form / print / OMR / Word / PDF / Forms).
 * - Preserves section order, passage clusters, image/passage bindings, and non-shuffleable option anchors/sequences.
 * - Tracks every option by stable `optionId` so post-shuffle answer keys & grading stay 100% exact.
 * - Explicitly marks shuffled output as `kind: 'shuffled_copy'` and `independentVariant: false`.
 */
export function shuffleExamFormDeterministic(form, {
  examId = 'exam',
  formCode = 'C',
  version = '1.0',
  seed = 20261222,
  shuffleQuestions = true,
  shuffleOptions = true,
  isEnglish = false,
} = {}) {
  const baseQs = deepCloneSafe(Array.isArray(form?.questions) ? form.questions : (Array.isArray(form) ? form : []));
  const seedBase = `${examId}|${formCode}|v${version}|s${seed}`;
  const letters = isEnglish ? OPTION_LETTERS_EN : OPTION_LETTERS_AR;

  // Group strictly by section order (never shatter sections!)
  const secBuckets = [];
  const secMap = new Map();
  for (const q of baseQs) {
    const sk = String(q.sectionId || q.sectionTitle || 'sec_1');
    let b = secMap.get(sk);
    if (!b) { b = []; secMap.set(sk, b); secBuckets.push({sectionId: sk, items: b}); }
    b.push(q);
  }

  const orderedQs = [];
  for (let bi = 0; bi < secBuckets.length; bi++) {
    const items = secBuckets[bi].items;
    // Cluster shared-passage questions so passage items remain strictly consecutive
    const clusters = [];
    const pMap = new Map();
    for (const it of items) {
      const pid = String(it.passageId || it.p || (it.passage ? 'p:' + hexHash64(String(it.passage)) : ''));
      if (pid) {
        let g = pMap.get(pid);
        if (!g) { g = []; pMap.set(pid, g); clusters.push(g); }
        g.push(it);
      } else {
        clusters.push([it]);
      }
    }
    const rSec = rng(hash32(`${seedBase}|sec${bi}`));
    let orderedClusters = shuffleQuestions && clusters.length > 1 ? shuffle(clusters, rSec) : clusters;
    if (shuffleQuestions && clusters.length > 1 && orderedClusters.every((c, k) => c === clusters[k])) {
      orderedClusters = [...orderedClusters.slice(1), orderedClusters[0]];
    }
    const secOut = [];
    for (let gi = 0; gi < orderedClusters.length; gi++) {
      const grp = orderedClusters[gi];
      const orderedGrp = shuffleQuestions && grp.length > 1 ? shuffle(grp, rng(hash32(`${seedBase}|sec${bi}|grp${gi}`))) : grp;
      secOut.push(...orderedGrp);
    }
    // If section has a shared sectionWordBank (e.g., English Vocabulary Q26-35), shuffle it independently of shuffled answers!
    const rawBank = secOut.find(q => Array.isArray(q.sectionWordBank) && q.sectionWordBank.length)?.sectionWordBank;
    if (rawBank) {
      const newAnsOrder = secOut.map(q => String(q.answerKey || '').trim());
      const reorderedBank = shuffleWordBankIndependent(rawBank, newAnsOrder, `${seedBase}|wb${bi}`);
      for (const q of secOut) if (Array.isArray(q.sectionWordBank)) q.sectionWordBank = reorderedBank.slice();
    }
    orderedQs.push(...secOut);
  }

  let bubbleCounter = 0;
  const answerKeyMap = [];
  const finalQuestions = orderedQs.map((q, qi) => {
    const normOpts = normalizeQuestionOptions(q);
    const ansBefore = resolveAnswerByOptionId(q, normOpts, {isEnglish});
    const guard = classifyOptionShufflability(q, normOpts);
    let finalOpts = normOpts;
    if (shuffleOptions && normOpts.length >= 2) {
      const rOpt = rng(hash32(`${seedBase}|opt|${q.id || qi}`));
      if (guard.mode === 'shuffle_all') {
        finalOpts = shuffle(normOpts, rOpt);
        if (normOpts.length >= 3 && finalOpts.every((o, k) => o.id === normOpts[k].id)) {
          finalOpts = [...finalOpts.slice(1), finalOpts[0]];
        }
      } else if (guard.mode === 'pin_tail') {
        const cut = normOpts.length - guard.pinnedTailCount;
        const head = shuffle(normOpts.slice(0, cut), rOpt);
        finalOpts = [...head, ...normOpts.slice(cut)];
      }
    }
    const hasOptKey = normOpts.length >= 2 && ansBefore.correctOptionIds.length > 0;
    const newIndices = hasOptKey ? ansBefore.correctOptionIds.map(cid => finalOpts.findIndex(o => o.id === cid)).filter(i => i >= 0).sort((a, b) => a - b) : [];
    const single = hasOptKey && newIndices.length === 1 && q.type !== 'multi_select';
    const bubbleSlot = single && finalOpts.length <= letters.length ? ++bubbleCounter : null;
    const correctOptionId = single ? finalOpts[newIndices[0]].id : null;
    const correctOptionIds = hasOptKey ? newIndices.map(i => finalOpts[i].id) : [];
    const correctIndex = single ? newIndices[0] : (hasOptKey ? -1 : q.correctIndex);
    const correctSlotLetter = single ? (letters[newIndices[0]] || String(newIndices[0] + 1)) : (hasOptKey ? newIndices.map(i => letters[i] || String(i + 1)) : null);
    const preservedKeyFormat = single
      ? (String(q.answerKey) === correctOptionId ? correctOptionId : finalOpts[newIndices[0]].text)
      : (hasOptKey && Array.isArray(q.answerKey) ? correctOptionIds : q.answerKey);

    const outQ = {
      ...q,
      slot: qi + 1,
      bubbleSlot,
      ...(normOpts.length ? {
        options: finalOpts,
        optionIds: finalOpts.map(o => o.id),
        optionOrder: finalOpts.map(o => o.origIndex),
        shuffleGuard: guard.reason,
      } : {}),
      ...(hasOptKey ? {
        correctOptionId,
        correctOptionIds,
        correctIndex,
        correctSlotLetter,
        answerKey: preservedKeyFormat,
      } : {}),
    };
    answerKeyMap.push({
      slot: qi + 1,
      bubbleSlot,
      questionId: outQ.id || `q_${qi + 1}`,
      type: outQ.type || 'mcq',
      points: Number(outQ.points || 1),
      correctOptionId,
      correctOptionIds,
      correctIndex: single ? correctIndex : null,
      correctSlotLetter,
      answerKey: outQ.answerKey,
      optionIds: outQ.optionIds || [],
      shuffleGuard: outQ.shuffleGuard || 'non_option',
    });
    return outQ;
  });

  const totalPoints = Math.round(finalQuestions.reduce((s, q) => s + Number(q.points || 1), 0) * 100) / 100;
  return {
    formCode: String(formCode),
    kind: 'shuffled_copy',
    independentVariant: false,
    derivedFromFormCode: String(form?.formCode || (isEnglish ? 'A' : 'أ')),
    labelAr: isEnglish ? 'Shuffled Copy — Reordered Form (Not an Independent Form)' : 'نسخة خلط — ترتيب مختلف (ليست نموذجًا مستقلًا)',
    formVersion: String(version),
    shuffleSeed: seed,
    contentVersionId: computeExamContentHash({questions: finalQuestions}),
    totalPoints,
    questionCount: finalQuestions.length,
    bubbleSheetSlots: bubbleCounter,
    questions: finalQuestions,
    answerKeyMap,
  };
}

/**
 * Grades a student response against a shuffled or unshuffled question using stable optionId resolution.
 * Accepts optionId, displayed slot letter (أ/ب/ج/د or A/B/C/D), displayed 0-based index, or exact text.
 */
export function gradeByStableOptionId(question, response, {isEnglish = false} = {}) {
  const maxPoints = Number(question?.points || 1);
  if (response === undefined || response === null || response === '') {
    return {status: 'omitted', isCorrect: false, earnedPoints: 0, maxPoints, matchedOptionId: null};
  }
  const type = String(question?.type || 'mcq');
  const opts = normalizeQuestionOptions(question);
  if (opts.length >= 2 && ['mcq', 'true_false', 'multi_select', 'missing_letter', 'harakat_practice'].includes(type)) {
    const key = resolveAnswerByOptionId(question, opts, {isEnglish});
    const toOptId = val => {
      if (typeof val === 'number' && Number.isInteger(val) && val >= 0 && val < opts.length) return opts[val].id;
      const s = String(val ?? '').trim();
      const byId = opts.find(o => o.id === s);
      if (byId) return byId.id;
      const byText = opts.find(o => o.text === s || normAr(o.text) === normAr(s));
      if (byText) return byText.id;
      const cleaned = s.replace(/^[([]+|[)\].\-:\s]+$/g, '').toLowerCase();
      if (OPT_LETTER_MAP.has(cleaned)) {
        const li = OPT_LETTER_MAP.get(cleaned);
        if (li < opts.length) return opts[li].id;
      }
      return null;
    };
    if (type === 'multi_select') {
      const chosen = [...new Set((Array.isArray(response) ? response : [response]).map(toOptId).filter(Boolean))].sort();
      const expected = [...new Set(key.correctOptionIds)].sort();
      const ok = chosen.length === expected.length && chosen.every((id, i) => id === expected[i]);
      return {status: 'graded', isCorrect: ok, earnedPoints: ok ? maxPoints : 0, maxPoints, matchedOptionIds: chosen};
    }
    const chosenId = toOptId(response);
    const ok = Boolean(chosenId && chosenId === key.correctOptionId);
    return {status: 'graded', isCorrect: ok, earnedPoints: ok ? maxPoints : 0, maxPoints, matchedOptionId: chosenId, expectedOptionId: key.correctOptionId};
  }
  // Text / fill_blank / short_answer / word_order / sentence_order
  const respNorm = normAr(Array.isArray(response) ? response.join(' ') : response);
  const accepted = [question?.answerKey, ...(Array.isArray(question?.acceptedAnswers) ? question.acceptedAnswers : [])]
    .filter(v => v !== undefined && v !== null && String(Array.isArray(v) ? v.join(' ') : v).trim() !== '')
    .map(v => normAr(Array.isArray(v) ? v.join(' ') : v));
  const ok = accepted.includes(respNorm);
  return {status: 'graded', isCorrect: ok, earnedPoints: ok ? maxPoints : 0, maxPoints};
}

/**
 * Reconciles a question after teacher edits (reordering options, editing distractor text, or editing stem/key).
 * Moving the correct option NEVER breaks the key because it tracks stable `correctOptionId`.
 * Editing stem or correct-option text flags `needsKeyReview: true`.
 */
export function reconcileQuestionAfterEdit(question, patch = {}, {isEnglish = false} = {}) {
  const beforeOpts = normalizeQuestionOptions(question);
  const beforeKey = resolveAnswerByOptionId(question, beforeOpts, {isEnglish});
  const next = deepCloneSafe(question);
  const letters = isEnglish ? OPTION_LETTERS_EN : OPTION_LETTERS_AR;
  let needsKeyReview = Boolean(next.needsKeyReview);

  if (patch.stem !== undefined && String(patch.stem).trim() !== String(question.stem ?? question.q ?? '').trim()) {
    next.stem = String(patch.stem).trim();
    needsKeyReview = true;
  }
  if (Array.isArray(patch.options)) {
    const newOpts = normalizeQuestionOptions({id: next.id, options: patch.options});
    next.options = newOpts;
    next.optionIds = newOpts.map(o => o.id);
    const isMulti = next.type === 'multi_select' || beforeKey.correctOptionIds.length > 1;
    if (isMulti && beforeKey.correctOptionIds.length) {
      const surviving = [];
      for (const cid of beforeKey.correctOptionIds) {
        const beforeCorText = beforeOpts.find(o => o.id === cid)?.text;
        const ni = newOpts.findIndex(o => o.id === cid);
        if (ni >= 0) {
          surviving.push({id: cid, idx: ni, text: newOpts[ni].text});
          if (beforeCorText !== undefined && newOpts[ni].text !== beforeCorText) needsKeyReview = true;
        } else {
          needsKeyReview = true;
        }
      }
      surviving.sort((a, b) => a.idx - b.idx);
      next.correctOptionId = null;
      next.correctOptionIds = surviving.map(s => s.id);
      next.correctIndices = surviving.map(s => s.idx);
      next.correctIndex = -1;
      next.correctSlotLetter = surviving.map(s => letters[s.idx] || String(s.idx + 1));
      next.answerKey = surviving.map(s => s.id);
    } else if (beforeKey.correctOptionId) {
      const beforeCorText = beforeOpts.find(o => o.id === beforeKey.correctOptionId)?.text;
      const newIdx = newOpts.findIndex(o => o.id === beforeKey.correctOptionId);
      if (newIdx >= 0) {
        next.correctOptionId = beforeKey.correctOptionId;
        next.correctOptionIds = [beforeKey.correctOptionId];
        next.correctIndex = newIdx;
        next.correctSlotLetter = letters[newIdx] || String(newIdx + 1);
        next.answerKey = String(question.answerKey) === beforeKey.correctOptionId ? beforeKey.correctOptionId : newOpts[newIdx].text;
        if (beforeCorText !== undefined && newOpts[newIdx].text !== beforeCorText) needsKeyReview = true;
      } else {
        next.correctOptionId = null;
        next.correctOptionIds = [];
        next.correctIndex = -1;
        next.correctSlotLetter = '';
        next.answerKey = '';
        needsKeyReview = true;
      }
    }
  }
  if (patch.points !== undefined && Number(patch.points) > 0) next.points = Number(patch.points);
  if (patch.explanation !== undefined) next.explanation = String(patch.explanation);
  if (patch.skillId !== undefined) next.skillId = String(patch.skillId);
  const bumpV = v => String(v || '1.0').replace(/\.(\d+)$/, (_, n) => '.' + (Number(n) + 1));
  next.version = bumpV(next.version);
  next.needsKeyReview = needsKeyReview;
  return next;
}

/**
 * Freezes an immutable exam snapshot for a student attempt so future teacher edits
 * NEVER mutate an exam already delivered to or completed by a student.
 */
export function freezeExamSnapshotForAttempt(exam, attemptId, frozenAt = new Date().toISOString()) {
  const qs = deepCloneSafe(Array.isArray(exam?.questions) ? exam.questions : []);
  const cvId = computeExamContentHash({questions: qs});
  return deepFreeze({
    snapshotId: `snap_${hexHash64(`${attemptId}|${cvId}`)}`,
    attemptId: String(attemptId || 'att_1'),
    examId: String(exam?.id || 'exam'),
    contentVersion: String(exam?.contentVersion || exam?.version || '1.0'),
    contentVersionId: cvId,
    frozenAt,
    immutable: true,
    questions: qs,
  });
}

/**
 * Applies a content edit to a cloned exam document, bumps contentVersionId,
 * and cleanly invalidates prior SME accreditation WITHOUT mutating the input or frozen snapshots.
 */
export function invalidateAccreditationOnContentEdit(exam, editReason = 'content_modified_since_review', editFn = null, nowIso = new Date().toISOString()) {
  const beforeHash = computeExamContentHash(exam);
  const next = deepCloneSafe(exam);
  if (typeof editFn === 'function') editFn(next);
  const afterHash = computeExamContentHash(next);
  const changed = beforeHash !== afterHash;
  next.contentVersionId = afterHash;
  if (changed) {
    next.contentVersion = String(next.contentVersion || next.version || '1.0').replace(/\.(\d+)$/, (_, n) => '.' + (Number(n) + 1));
    next.version = next.contentVersion;
    if (next.smeAccreditation) {
      next.smeAccreditation = {
        ...next.smeAccreditation,
        valid: false,
        status: 'invalidated_needs_rereview',
        invalidatedAt: nowIso,
        invalidationReason: String(editReason),
        invalidatedFromContentVersionId: beforeHash,
        invalidationReasonAr: 'أُلغي الاعتماد السابق تلقائيًا لتعديل محتوى الاختبار دون المساس بنسخ الطلاب السابقة.',
      };
    }
  }
  return {changed, beforeContentVersionId: beforeHash, afterContentVersionId: afterHash, exam: next};
}

/**
 * Layout/template-only export record (RULE-B): changes font/template/margins and bumps exportRenderId
 * WITHOUT changing contentVersionId or invalidating SME accreditation.
 */
export function recordLayoutExportRender(exam, layoutPatch = {}, nowIso = new Date().toISOString()) {
  const next = deepCloneSafe(exam);
  const contentVersionId = computeExamContentHash(next);
  next.contentVersionId = contentVersionId;
  next.layout = {...(next.layout || {}), ...layoutPatch};
  next.exportRenderId = 'exp_' + hexHash64(`${contentVersionId}|${JSON.stringify(next.layout)}|${nowIso}`);
  return {contentVersionId, exportRenderId: next.exportRenderId, accreditationPreserved: Boolean(next.smeAccreditation?.valid), exam: next};
}

/**
 * Comprehensive KEY-01 answer-key fairness & anti-cue analyzer.
 * Detects cyclic transitions from ANY start index (forward or backward), periodic-1..4 templates,
 * dominant-letter skew, runs >= 3, option-length bias & extreme outliers, and alt-text/SVG leaks.
 */
export function analyzeAnswerKeyPatterns(items = []) {
  const list = Array.isArray(items) ? items : [];
  const mcqKeys = [];
  let strictlyLongest = 0;
  let strictlyShortest = 0;
  let mcqLenTotal = 0;
  const lengthOutliers = [];
  const visualLeaks = [];

  list.forEach((it, idx) => {
    const opts = normalizeQuestionOptions(it);
    if (opts.length >= 3) {
      const key = resolveAnswerByOptionId(it, opts);
      if (key.correctIndex >= 0) {
        mcqKeys.push(key.correctIndex);
        mcqLenTotal++;
        const lens = opts.map(o => o.text.length);
        const cl = lens[key.correctIndex];
        const mx = Math.max(...lens);
        const mn = Math.min(...lens);
        const avgO = lens.filter((_, j) => j !== key.correctIndex).reduce((a, b) => a + b, 0) / Math.max(1, lens.length - 1);
        if (cl === mx && lens.filter(x => x === mx).length === 1) strictlyLongest++;
        if (cl === mn && lens.filter(x => x === mn).length === 1) strictlyShortest++;
        if (avgO > 0 && cl >= avgO * 1.6 && cl >= 20) {
          lengthOutliers.push({slot: idx + 1, id: it.id || `q_${idx + 1}`, ratio: Math.round((cl / avgO) * 100) / 100});
        }
      }
    }
    // Check visual/filename/alt/SVG comment/hidden-layer answer leak (KEY-03)
    const resolvedKey = opts.length >= 2 ? resolveAnswerByOptionId(it, opts) : {correctTexts: []};
    const ansText = String(resolvedKey.correctTexts[0] || it?.answerKey || '').trim();
    const mediaSrc = String(it?.media?.src || it?.img || '');
    const alt = String(it?.media?.alt || it?.alt || '');
    const svg = String(it?.media?.svg || '');
    if (ansText.length >= 3 && (alt || svg || mediaSrc)) {
      const esc = ansText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(?:^|[^\\p{L}\\p{N}])${esc}(?:$|[^\\p{L}\\p{N}])`, 'iu');
      if (alt && re.test(alt)) visualLeaks.push({slot: idx + 1, id: it.id, where: 'alt'});
      if (mediaSrc && !mediaSrc.startsWith('data:') && re.test(mediaSrc)) visualLeaks.push({slot: idx + 1, id: it.id, where: 'filename'});
      if (svg) {
        const comments = [...svg.matchAll(/<!--([\s\S]*?)-->/g)].map(m => m[1]).join(' ');
        if (comments && re.test(comments)) visualLeaks.push({slot: idx + 1, id: it.id, where: 'svg_comment'});
        const hiddenMeta = [
          ...[...svg.matchAll(/<(?:title|desc)[^>]*>([\s\S]*?)<\/(?:title|desc)>/gi)].map(m => m[1]),
          ...[...svg.matchAll(/data-(?:answer|key|solution)=["']([^"']+)["']/gi)].map(m => m[1]),
          ...[...svg.matchAll(/<[^>]+(?:display\s*=\s*["']none["']|visibility\s*=\s*["']hidden["']|opacity\s*=\s*["']0["'])[^>]*>([\s\S]*?)<\/[a-z]+>/gi)].map(m => m[1]),
        ].join(' ');
        if (hiddenMeta && re.test(hiddenMeta)) visualLeaks.push({slot: idx + 1, id: it.id, where: 'svg_hidden_layer'});
        const svgTexts = [...svg.matchAll(/<text[^>]*>([^<]+)<\/text>/gi)].map(m => m[1]).join(' ');
        if (svgTexts && re.test(svgTexts)) visualLeaks.push({slot: idx + 1, id: it.id, where: 'svg_text'});
      }
    }
  });

  const n = mcqKeys.length;
  const cyclicForward = n >= 5 && mcqKeys.every((e, k, a) => e === (a[0] + k) % 4);
  const cyclicBackward = n >= 5 && mcqKeys.every((e, k, a) => e === ((a[0] - k) % 4 + 4) % 4);
  let periodicPeriod = 0;
  for (let p = 1; p <= 4; p++) {
    if (n >= Math.max(5, p + 2) && mcqKeys.every((e, k, a) => e === a[k % p])) { periodicPeriod = p; break; }
  }
  let maxRun = n ? 1 : 0;
  for (let i = 1, cur = 1; i < n; i++) { cur = mcqKeys[i] === mcqKeys[i - 1] ? cur + 1 : 1; if (cur > maxRun) maxRun = cur; }
  const counts = [0, 0, 0, 0];
  mcqKeys.forEach(c => { if (c >= 0 && c < 4) counts[c]++; });
  const maxCount = Math.max(...counts);
  const dominantRatio = n ? Math.round((maxCount / n) * 1000) / 1000 : 0;
  const dominantSkew = n >= 5 && dominantRatio >= 0.5;
  const strictlyLongestRatio = mcqLenTotal ? Math.round((strictlyLongest / mcqLenTotal) * 1000) / 1000 : 0;
  const strictlyShortestRatio = mcqLenTotal ? Math.round((strictlyShortest / mcqLenTotal) * 1000) / 1000 : 0;
  const passed = !cyclicForward && !cyclicBackward && periodicPeriod === 0 && maxRun < 3 && !dominantSkew && lengthOutliers.length === 0 && visualLeaks.length === 0 && !(mcqLenTotal >= 5 && strictlyLongestRatio >= 0.6);

  return {
    passed,
    mcqCount: n,
    keyVector: mcqKeys.join(''),
    counts,
    cyclicForward,
    cyclicBackward,
    periodicPeriod,
    maxRun,
    dominantRatio,
    dominantSkew,
    strictlyLongestRatio,
    strictlyShortestRatio,
    lengthOutliers,
    visualLeaks,
  };
}

// ---------- Stage 3 KEY-04 Reuse, Surface-Swap & Accommodation Independence ----------
const COMMON_PERSON_NAMES = new Set([
  'احمد', 'محمد', 'خالد', 'سالم', 'سعد', 'فهد', 'عمر', 'علي', 'طارق', 'ماجد', 'يوسف', 'ناصر', 'فيصل', 'سلمان', 'تركي', 'بدر', 'راشد', 'سعيد', 'زياد', 'وليد', 'مازن', 'سامي',
  'ساره', 'نوره', 'هند', 'ريم', 'امل', 'هدي', 'ليان', 'سلمي', 'مني', 'عبير', 'فاطمه', 'مريم', 'دانه', 'لطيفه', 'نوف', 'نجار', 'بائع', 'تاجر', 'طالب', 'طالبه', 'معلم', 'معلمه',
  'ali', 'omar', 'khalid', 'tariq', 'sami', 'faisal', 'majid', 'sara', 'noura', 'huda', 'reem', 'mona', 'layan', 'salma', 'amal', 'hind', 'nadia', 'ahmad',
].map(normAr));
const DIAGNOSIS_LABEL_RE = /توحد|عسر\s*قراءة|إعاقة|تربية\s*خاصة|تشخيص\s*طبي|صعوبات\s*تعلم|اضطراب\s*نفس|\bADHD\b|\bDyslexia\b|\bAutism\b|\bSpecial\s*Ed\b/i;

function stemSkeleton(text) {
  return normAr(text)
    .replace(/\b\d+(?:\.\d+)?\b/g, '<N>')
    .split(' ')
    .filter(Boolean)
    .map(tok => (COMMON_PERSON_NAMES.has(tok) ? '<P>' : tok))
    .join(' ');
}
function tokenSet(text) {
  const collapsed = String(text ?? '').replace(/\((?:\s*[A-Za-z_]\s*){3,14}\)/g, m => ' ' + m.replace(/[^A-Za-z_]/g, '').toLowerCase() + ' ');
  return new Set(normAr(collapsed).split(' ').filter(t => t.length >= 2 && !BANK_STOP.has(t)));
}
function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

/**
 * Assesses overlap & independence between two assessments (KEY-04).
 * Catches exact ID reuse, normalized text reuse, semantic token overlap, surface name/number-only swaps,
 * shared passages/media, and prior student exposure; separates `impact_measurement` from `accommodation_same_session`.
 */
export function assessItemReuseAndIndependence(sourceItems = [], targetItems = [], {
  purpose = 'impact_measurement', // 'impact_measurement' | 'accommodation_same_session'
  sameAdministrationId = null,
  sourceAdministrationId = null,
  priorExposedItemIds = [],
  priorExposedStems = [],
} = {}) {
  const src = Array.isArray(sourceItems) ? sourceItems : [];
  const tgt = Array.isArray(targetItems) ? targetItems : [];
  const exposedIds = new Set((priorExposedItemIds || []).map(String));
  const exposedStems = new Set((priorExposedStems || []).map(s => normAr(s)).filter(Boolean));
  const overlaps = [];
  const priorExposureHits = [];
  const diagnosisLabelLeaks = [];

  for (let j = 0; j < tgt.length; j++) {
    const b = tgt[j];
    const bId = String(b?.id || b?.catalogItemId || `t_${j + 1}`);
    const bStem = String(b?.stem ?? b?.q ?? '');
    const bNorm = normAr(bStem);
    const bSkel = stemSkeleton(bStem);
    const bTok = tokenSet(bStem);
    if (DIAGNOSIS_LABEL_RE.test([bStem, b?.sectionTitle, b?.sectionInstructions].filter(Boolean).join(' '))) {
      diagnosisLabelLeaks.push({slot: j + 1, id: bId});
    }
    if (exposedIds.has(bId) || (bNorm && exposedStems.has(bNorm))) {
      priorExposureHits.push({slot: j + 1, id: bId, reason: 'prior_student_exposure'});
    }
    for (let i = 0; i < src.length; i++) {
      const a = src[i];
      const aId = String(a?.id || a?.catalogItemId || `s_${i + 1}`);
      const aStem = String(a?.stem ?? a?.q ?? '');
      const aNorm = normAr(aStem);
      const aSkel = stemSkeleton(aStem);
      const aTok = tokenSet(aStem);
      const aSvg = a?.media?.svg ? hexHash64(a.media.svg) : (a?.media?.src || a?.img || '');
      const bSvg = b?.media?.svg ? hexHash64(b.media.svg) : (b?.media?.src || b?.img || '');
      const distinctMedia = Boolean(aSvg && bSvg && aSvg !== bSvg);
      const aCmp = distinctMedia ? `${aStem} ${a?.answerKey || ''} ${(Array.isArray(a?.acceptedAnswers) ? a.acceptedAnswers.join(' ') : '')} ${normalizeQuestionOptions(a).map(o => o.text).join(' ')}` : aStem;
      const bCmp = distinctMedia ? `${bStem} ${b?.answerKey || ''} ${(Array.isArray(b?.acceptedAnswers) ? b.acceptedAnswers.join(' ') : '')} ${normalizeQuestionOptions(b).map(o => o.text).join(' ')}` : bStem;
      const aNormC = normAr(aCmp), bNormC = normAr(bCmp);
      const aSkelC = stemSkeleton(aCmp), bSkelC = stemSkeleton(bCmp);
      const aTokC = tokenSet(aCmp), bTokC = tokenSet(bCmp);
      const reasons = [];
      if (aId && aId === bId) reasons.push('exact_id');
      if (aNormC && aNormC === bNormC) reasons.push('normalized_text');
      else if (aSkelC && bSkelC && aSkelC.length >= 16) {
        const skelSim = jaccard(new Set(aSkelC.split(' ')), new Set(bSkelC.split(' ')));
        if (aSkelC === bSkelC || skelSim >= 0.72) reasons.push('surface_number_or_name_swap');
      }
      const semSim = jaccard(aTokC, bTokC);
      if (!reasons.includes('normalized_text') && semSim >= 0.65) reasons.push('semantic_token_overlap');
      if (a?.passageId && a.passageId === b?.passageId) reasons.push('shared_passage');
      if (aSvg && aSvg === bSvg) reasons.push('shared_media');
      if (reasons.length) {
        overlaps.push({sourceSlot: i + 1, targetSlot: j + 1, sourceId: aId, targetId: bId, similarity: Math.round(semSim * 1000) / 1000, reasons});
      }
    }
  }

  const uniqueTargetHits = new Set(overlaps.map(o => o.targetSlot)).size;
  const denominator = Math.min(src.length, tgt.length);
  const overlapRatio = denominator ? Math.round((uniqueTargetHits / denominator) * 1000) / 1000 : 0;

  if (purpose === 'accommodation_same_session') {
    const sameAdmin = Boolean(sameAdministrationId && sourceAdministrationId && sameAdministrationId === sourceAdministrationId);
    const legitimate = sameAdmin && priorExposureHits.length === 0 && diagnosisLabelLeaks.length === 0;
    return {
      purpose,
      reusePolicy: legitimate ? 'legitimate_same_session_accommodation' : 'rejected_accommodation_policy_violation',
      approved: legitimate,
      validForLongitudinalImpactMeasurement: false,
      sameAdministrationVerified: sameAdmin,
      overlapCount: uniqueTargetHits,
      overlapRatio,
      overlaps,
      priorExposureHits,
      diagnosisLabelLeaks,
      policyNoteAr: 'إعادة استخدام محتوى مكافئ في نسخة التكييف الميسّرة مشروعة فقط عند التطابق مع جلسة التطبيق نفسها ودون تعرض سابق أو أي وسم تشخيصي، ولا تصلح لقياس الأثر القبلي/البعدي.',
    };
  }

  const independent = uniqueTargetHits === 0 && priorExposureHits.length === 0 && diagnosisLabelLeaks.length === 0;
  return {
    purpose: 'impact_measurement',
    reusePolicy: independent ? 'independent_impact_measurement_verified' : 'rejected_reuse_corrupts_impact',
    approved: independent,
    independent,
    validForLongitudinalImpactMeasurement: independent,
    overlapCount: uniqueTargetHits,
    overlapRatio,
    overlaps,
    priorExposureHits,
    diagnosisLabelLeaks,
  };
}

/**
 * Deep KEY-05 A vs B equivalence auditor: compares every slot & skill across weight, difficulty,
 * estimated time, cognitive level, unit/section distribution, passages, images, overlap (incl. surface swaps),
 * and key-pattern independence. Explicitly rejects +0.5/-0.5 weight swaps despite equal total points.
 */
export function auditVariantPairDeep(formA, formB, {durationMinA = null, durationMinB = null, unitArA = '', unitArB = ''} = {}) {
  const A = Array.isArray(formA?.questions) ? formA.questions : (Array.isArray(formA) ? formA : []);
  const B = Array.isArray(formB?.questions) ? formB.questions : (Array.isArray(formB) ? formB : []);
  const reuse = assessItemReuseAndIndependence(A, B, {purpose: 'impact_measurement'});
  const keyA = analyzeAnswerKeyPatterns(A);
  const keyB = analyzeAnswerKeyPatterns(B);

  const slotComparison = [];
  const mismatchedSlots = [];
  const skillMapA = {};
  const skillMapB = {};
  const unitMapA = {};
  const unitMapB = {};
  const cogMapA = {};
  const cogMapB = {};
  let totalPointsA = 0, totalPointsB = 0, totalTimeA = 0, totalTimeB = 0;

  for (let i = 0; i < Math.max(A.length, B.length); i++) {
    const a = A[i];
    const b = B[i];
    const ptA = Number(a?.points || 1), ptB = Number(b?.points || 1);
    const tmA = Number(a?.estimatedMinutes || 2), tmB = Number(b?.estimatedMinutes || 2);
    const dfA = String(a?.difficulty || 'medium'), dfB = String(b?.difficulty || 'medium');
    const cgA = String(a?.cognitiveLevel || 'apply'), cgB = String(b?.cognitiveLevel || 'apply');
    const tpA = String(a?.type || 'mcq'), tpB = String(b?.type || 'mcq');
    const skA = String(a?.skillId || a?.s || ''), skB = String(b?.skillId || b?.s || '');
    const unA = String(a?.unitAr || a?.sectionId || 'sec_1'), unB = String(b?.unitAr || b?.sectionId || 'sec_1');
    const hasImgA = Boolean(a?.media?.svg || a?.media?.src || a?.img), hasImgB = Boolean(b?.media?.svg || b?.media?.src || b?.img);
    const hasPasA = Boolean(a?.passageId || a?.p || a?.passage), hasPasB = Boolean(b?.passageId || b?.p || b?.passage);

    if (a) { totalPointsA += ptA; totalTimeA += tmA; skillMapA[normAr(skA)] = (skillMapA[normAr(skA)] || 0) + ptA; unitMapA[unA] = (unitMapA[unA] || 0) + ptA; cogMapA[cgA] = (cogMapA[cgA] || 0) + 1; }
    if (b) { totalPointsB += ptB; totalTimeB += tmB; skillMapB[normAr(skB)] = (skillMapB[normAr(skB)] || 0) + ptB; unitMapB[unB] = (unitMapB[unB] || 0) + ptB; cogMapB[cgB] = (cogMapB[cgB] || 0) + 1; }

    const mismatches = [];
    if (!a || !b) mismatches.push('missing_slot');
    else {
      if (Math.abs(ptA - ptB) > 1e-6) mismatches.push('points_mismatch');
      if (normAr(skA) !== normAr(skB)) mismatches.push('skill_mismatch');
      if (dfA !== dfB) mismatches.push('difficulty_mismatch');
      if (tpA !== tpB) mismatches.push('type_mismatch');
      if (cgA !== cgB) mismatches.push('cognitive_level_mismatch');
      if (Math.abs(tmA - tmB) > 1e-6) mismatches.push('time_mismatch');
      if (unA !== unB) mismatches.push('unit_mismatch');
      if (hasImgA !== hasImgB) mismatches.push('media_presence_mismatch');
      if (hasPasA !== hasPasB) mismatches.push('passage_presence_mismatch');
    }
    if (mismatches.length) mismatchedSlots.push({slot: i + 1, mismatches, pointsA: ptA, pointsB: ptB, skillA: skA, skillB: skB});
    slotComparison.push({slot: i + 1, skillA: skA, skillB: skB, pointsA: ptA, pointsB: ptB, difficultyA: dfA, difficultyB: dfB, cognitiveA: cgA, cognitiveB: cgB, timeA: tmA, timeB: tmB, unitA: unA, unitB: unB, hasImgA, hasImgB, hasPasA, hasPasB, matched: mismatches.length === 0});
  }

  const durMismatch = durationMinA !== null && durationMinB !== null && Number(durationMinA) !== Number(durationMinB);
  const exactIdHits = reuse.overlaps.filter(o => o.reasons.includes('exact_id')).length;
  const isShuffledCopy = Math.min(A.length, B.length) > 0 && exactIdHits / Math.min(A.length, B.length) >= 0.8;
  const ptErr = mismatchedSlots.some(m => m.mismatches.includes('points_mismatch'));
  const sameKeyPattern = Boolean(keyA.mcqCount >= 4 && keyA.keyVector && keyA.keyVector === keyB.keyVector);
  const equivalent = Boolean(A.length > 0 && A.length === B.length && !mismatchedSlots.length && !durMismatch && reuse.overlapCount === 0 && !isShuffledCopy && !sameKeyPattern);

  const verdict = !A.length || !B.length ? 'rejected_empty_form'
    : isShuffledCopy ? 'rejected_shuffled_copy'
      : ptErr ? 'rejected_item_weight_mismatch'
        : reuse.overlapCount > 0 ? 'rejected_item_overlap'
          : sameKeyPattern ? 'rejected_identical_key_pattern'
            : (mismatchedSlots.length || durMismatch) ? 'rejected_blueprint_mismatch'
              : 'approved_blueprint_equivalent';

  const sameCountMap = (x, y) => {
    const kx = Object.keys(x).sort();
    const ky = Object.keys(y).sort();
    return kx.length === ky.length && kx.every((k, idx) => k === ky[idx] && Math.abs((x[k] || 0) - (y[k] || 0)) < 1e-6);
  };
  return {
    equivalent,
    verdict,
    variantRelation: isShuffledCopy ? 'shuffled_copy' : equivalent ? 'independent_blueprint_equivalent' : 'not_equivalent',
    equivalenceScopeAr: 'تكافؤ مخططي فقط (المهارة والوزن والصعوبة والمستوى المعرفي والزمن والوحدة والوسائط) — لا يُعدّ معايرة إحصائية قبل التطبيق الميداني',
    countA: A.length,
    countB: B.length,
    totalPointsA: Math.round(totalPointsA * 100) / 100,
    totalPointsB: Math.round(totalPointsB * 100) / 100,
    totalTimeA,
    totalTimeB,
    durationMismatch: durMismatch,
    unitArMatched: (!unitArA && !unitArB) || normAr(unitArA) === normAr(unitArB),
    overlapCount: reuse.overlapCount,
    overlapRatio: reuse.overlapRatio,
    overlaps: reuse.overlaps,
    mismatchedSlots,
    skillDistributionMatched: sameCountMap(skillMapA, skillMapB),
    unitDistributionMatched: sameCountMap(unitMapA, unitMapB),
    cognitiveDistributionMatched: sameCountMap(cogMapA, cogMapB),
    sameKeyPattern,
    keyFairnessA: keyA,
    keyFairnessB: keyB,
    slotComparison,
  };
}

// ---------- Strict Scoped Bank Assembly (BANK-02 / BANK-03 / BANK-05) ----------
const KNOWN_SUBJ_SET = new Set(SUBJECTS.map(s => s.id));
const KNOWN_ET_SET = new Set(EXAM_TYPES.map(t => t.id));
const BANK_STOP = new Set([
  'في', 'من', 'الي', 'علي', 'عن', 'مع', 'هذا', 'هذه', 'التي', 'الذي', 'اختبار', 'اختبارات', 'نموذج', 'نماذج', 'تدريب', 'سؤال', 'اسئله', 'ماده', 'الصف', 'صف',
  'the', 'is', 'are', 'in', 'on', 'of', 'to', 'at', 'by', 'for', 'and', 'or', 'complete', 'word', 'choose', 'picture', 'below',
].map(normAr));
const OPT_DEP_RE = /أيّ?\s*مما|ما\s*يلي|الآتي|التالي|الشكل|الرسم|النص|الفقرة|القطعة|الجدول|الصورة|المجاور|المقابل|أعلاه|أدناه|العبارات|الخيارات|which\s+of\s+the\s+following|according\s+to\s+the\s+(?:passage|text|figure|table)/i;
const AR_NUM = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
const clipS = (v, n) => String(v ?? '').trim().slice(0, n);

function parseOrd123(v) {
  if (v === undefined || v === null || v === '') return 0;
  const n = Number(v);
  if (n === 1 || n === 2 || n === 3) return n;
  const s = normAr(v);
  if (/^(?:1|اول|الاول|اولي|الاولي)$/.test(s) || /(?:فصل|فتره)\s*(?:ال)?اول/.test(s) || /(?:^|\s)ف\s*1(?:\s|$)/.test(s)) return 1;
  if (/^(?:2|ثاني|الثاني|ثانيه|الثانيه)$/.test(s) || /(?:فصل|فتره)\s*(?:ال)?ثان/.test(s) || /(?:^|\s)ف\s*2(?:\s|$)/.test(s)) return 2;
  if (/^(?:3|ثالث|الثالث|ثالثه|الثالثه)$/.test(s) || /(?:فصل|فتره)\s*(?:ال)?ثالث/.test(s) || /(?:^|\s)ف\s*3(?:\s|$)/.test(s)) return 3;
  return 0;
}

function inferSpecSubj(t) {
  if (!t) return '';
  if (/(?:^|\s)كمي(?:\s|$)/.test(t)) return 'qudrat_quant';
  if (/(?:^|\s)لفظي(?:\s|$)/.test(t)) return 'qudrat_verbal';
  if (/تحصيلي/.test(t) && /ادبي/.test(t)) return 'tahsili_lit';
  if (/تحصيلي/.test(t) && /علمي/.test(t)) return 'tahsili_sci';
  if (/(?:^|\s)(?:step|ستيب)(?:\s|$)/.test(t)) return 'step_en';
  if (/تربوي|رخصه/.test(t)) return 'pedagogy';
  if (/موهبه|مرونه/.test(t)) return 'mawhiba_logic';
  return '';
}

function inferGradeLoose(text) {
  const g = gradeFromText(text);
  if (g) return g;
  const t = normAr(text);
  if (!t) return '';
  if (/رابع/.test(t) && !/متوسط|ثانوي/.test(t)) return 'p4';
  if (/خامس/.test(t) && !/متوسط|ثانوي/.test(t)) return 'p5';
  if (/سادس/.test(t) && !/متوسط|ثانوي/.test(t)) return 'p6';
  const m = /(?:^|\s)([1-6])\s*(ب|م|ث)(?:\s|$)/.exec(t);
  if (m) {
    const id = (m[2] === 'ب' ? 'p' : m[2] === 'م' ? 'm' : 's') + m[1];
    if (gradeById(id)) return id;
  }
  return '';
}

function inferSubjLoose(text) {
  const t = normAr(text);
  return inferSpecSubj(t) || subjectFromText(t) || (/(?:^|\s)انقليزيه?(?:\s|$)|(?:^|\s)انكليزيه?(?:\s|$)/.test(t) ? 'english' : '');
}

function resolveExamType(raw, combinedNorm) {
  const r = clipS(raw, 32).toLowerCase();
  const check = s => {
    if (/نهايي|ختامي/.test(s)) return 'final';
    if (/مركزي/.test(s)) return 'central';
    if (/تشخيصي|فاقد|تاسيسي|قبلي/.test(s)) return 'diagnostic';
    if (/فتري|نصفي|شهريه?|منتصف\s*الفصل/.test(s)) return 'midterm';
    if (/قصير/.test(s)) return 'quiz';
    if (/وحده/.test(s)) return 'unit';
    if (/نافس/.test(s)) return 'nafes';
    if (/قدرات|كمي|لفظي/.test(s)) return 'qudrat';
    if (/تحصيلي/.test(s)) return 'tahsili';
    if (/step|ستيب/.test(s)) return 'step';
    if (/رخصه|مهنيه|تربوي/.test(s)) return 'license';
    if (/موهبه|موهوبين/.test(s)) return 'mawhiba';
    if (/دور\s*ثان|مكمل|second/.test(s)) return 'second_round';
    if (/(?:^|\s)استماع(?:\s|$)|listening/.test(s) && !/step|ستيب/.test(s)) return 'listening';
    return '';
  };
  if (r) return KNOWN_ET_SET.has(r) ? r : (check(normAr(r)) || r);
  return check(combinedNorm);
}

function subjMatches(mSubj, tSubj, tEt) {
  if (!tSubj || mSubj === tSubj) return true;
  if (tEt === 'step' && ((tSubj === 'english' && mSubj === 'step_en') || (tSubj === 'step_en' && mSubj === 'english'))) return true;
  if (tEt === 'qudrat' && ((tSubj === 'math' && mSubj === 'qudrat_quant') || (tSubj === 'qudrat_quant' && mSubj === 'math'))) return true;
  if (tEt === 'qudrat' && ((tSubj === 'reading' && mSubj === 'qudrat_verbal') || (tSubj === 'qudrat_verbal' && mSubj === 'reading'))) return true;
  return false;
}

function normBankTypes(rawTypes) {
  const valid = new Set(['mcq', 'true_false', 'short_answer', 'fill_blank']);
  const arr = Array.isArray(rawTypes) ? rawTypes : (typeof rawTypes === 'string' && rawTypes ? [rawTypes] : []);
  const out = [...new Set(arr.map(t => String(t || '').trim().toLowerCase()).filter(t => valid.has(t)))];
  return out.length ? out : ['mcq'];
}

function countUniqueCandidates(models) {
  const seen = new Set();
  for (const m of models) {
    for (const id of (m.items || [])) {
      const it = fullItem(id, m);
      if (!it && m.offloadedV8) { seen.add('indexed:' + id); continue; }
      if (it?.q && Array.isArray(it.o) && it.o.length >= 2 && Number.isInteger(it.c) && it.c >= 0 && it.c < it.o.length) {
        seen.add(`${it.p || ''}|${normAr(it.q)}`);
      }
    }
  }
  return seen.size;
}

/**
 * Strict, semester-honest catalog bank assembly (BANK-02 / BANK-03 / BANK-05).
 * - Never leaks grade, stage, subject, examType, track, or wrong question type.
 * - Never infers semester from `period`, legacy `term`, or `examType: 'final'`.
 * - When `semester` (1|2) is requested, ONLY items proven for that semester & active edition are returned
 *   by default; unproven legacy models are reported as `unverifiedCandidatesCount` with explicit teacher
 *   options (requiring `allowUnverifiedSemester: true` to inspect them manually).
 */
// The catalog and authoring wizard query the same public bank assembler. This
// helper validates the request and preserves its scope; it never invents an
// availability count from the number of catalog models.
export function catalogScopeRequest(params = {}) {
  const latin = value => String(value ?? '').trim().replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  const gradeId = String(params.gradeId || params.grade || '').trim();
  const subjectId = String(params.subjectId || params.subject || '').trim();
  const semesterRaw = latin(params.semester);
  const semester = /^[12]$/.test(semesterRaw) ? Number(semesterRaw) : null;
  const edition = latin(params.edition);
  const validEdition = /^(14\d{2}|20\d{2})$/.test(edition);
  const requested = Number(latin(params.count));
  const count = Number.isInteger(requested) && requested >= 4 && requested <= 60 ? requested : 20;
  const missing = [];
  if (!gradeById(gradeId)) missing.push('grade');
  if (!subjectById(subjectId)) missing.push('subject');
  if (!semester) missing.push('semester');
  if (!validEdition) missing.push('edition');
  const scope = {gradeId: gradeById(gradeId) ? gradeId : null, subject: subjectById(subjectId) ? subjectId : null, semester, edition: validEdition ? edition : null};
  const query = new URLSearchParams();
  if (scope.gradeId) query.set('grade', scope.gradeId);
  if (scope.subject) query.set('subject', scope.subject);
  if (scope.semester) query.set('semester', String(scope.semester));
  if (scope.edition) query.set('edition', scope.edition);
  query.set('count', String(count));
  const request = missing.length ? null : {gradeId, subject: subjectId, semester, edition, track: 'all', unitIds: [], count: Math.min(30, count), forms: 1, seed: '1'};
  return {status: missing.length ? 'needs_scope' : 'pending', missing, scope, requestedCount: count, request,
    createHref: '/wisaa/create?' + query.toString(), sourceHref: '/wisaa/sources'};
}

// Form B already has numbered 1447 lesson labels. Use the same internal
// chapter/lesson keys as Form A. Do not copy its difficulty, Bloom score,
// outcome or review verdict. A changed label, grade or reference fails closed.
function bankReviewFields(id, it) {
  if (!it) return {};
  const fields=reviewedFields(id,it.q,it);
  if (fields.lessonId || it.lessonId || it.unitId) return fields;
  const identity=/^ws-p5-science-final-s([12])-b-q(?:[1-9]|10)$/.exec(id);
  const meta=it.curriculumMeta;
  if (!identity || meta?.gradeId!=='p5' || meta.subject!=='science'
    || meta.semester!==Number(identity[1]) || meta.edition!=='1447'
    || meta.reference!=='moe-1447-p5-science' || meta.rights!=='authorised') return fields;
  const number=/^(الدرس ([٠-٩]{1,2})-[١٢]):\s+\S/.exec(meta.lessonAr);
  if (!number) return fields;
  const chapter=Number(normAr(number[2]));
  if (chapter<1 || chapter>12 || Math.ceil(chapter/6)!==meta.semester) return fields;
  const prefix='editorial-p5-science-final-s'+identity[1]+'-';
  return {...fields,lessonId:prefix+number[1],unitId:prefix+'u'+chapter.toString(36),
    annotationVersion:'v34-scope-only',sourceReviewState:'internal_checks_only',needsHumanSmeSignoff:true};
}
// Resolve the missing editorial keys on candidate copies only. The immutable
// source pool and its reference checks must retain the original question data.
export function withBankLessonScope(q) {
  if (!q || q.lessonId || q.unitId || q.gradeId!=='p5' || q.subject!=='science'
      || q.edition!=='1447' || q.semesterStatus!=='proven') return q;
  const anchored=q.type==='true_false' && q.sourceSha256 && q.lessonAnchorId
    && q.sourceVersion?.startsWith('tf-reserve-');
  const id=anchored ? q.lessonAnchorId : q.catalogItemId;
  const model=MODEL_BY_ID.get(anchored ? id.replace(/-q[0-9]+$/,'') : q.modelId);
  if (!model?.items.includes(id)) return q;
  const it=fullItem(id,model);
  if (!it || (!anchored && it.q!==q.stem) || it.curriculumMeta?.lessonAr!==q.lessonAr
      || it.curriculumMeta?.semester!==q.semester) return q;
  const fields=bankReviewFields(id,it);
  return fields.annotationVersion==='v34-scope-only' ? {...q,...fields} : q;
}
function bankUnitFor(id,it) {
  return it?.unitId || bankReviewFields(id,it).unitId;
}

export function collectCatalogBankResult(params = {}, opts = {}) {
  const {
    subject = '', grade = '', gradeId = '', subjectId = '', topic = '', count: rawCount = 5,
    types: rawTypes = ['mcq'], examType = '', term = 0, period = 0, semester = 0,
    unitId = '', unitIds = [], stage = '', track = '',
    allowUnverifiedSemester = false, includeUnverifiedSemester = false, edition = '', activeEdition = '',
  } = params;
  const count = Number.isFinite(Number(rawCount)) && Number(rawCount) >= 1 ? Math.min(30, Math.round(Number(rawCount))) : 5;
  const types = normBankTypes(rawTypes);
  const allowUnverified = Boolean(allowUnverifiedSemester || includeUnverifiedSemester || opts.allowUnverifiedSemester);
  const rawEd = clipS(opts.activeEdition ?? (activeEdition || edition), 24)
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  const effEdition = (/\b(14\d{2}|20\d{2})\b/.exec(rawEd)?.[1] || rawEd).slice(0, 16);
  const semIndex = opts.semesterIndex || (effEdition ? {byKey: DEFAULT_SEMESTER_INDEX.byKey, activeEdition: effEdition} : DEFAULT_SEMESTER_INDEX);
  const poolModels = Array.isArray(opts.models) ? opts.models : opts.includeOffloaded === false ? EMBEDDED_MODELS : ALL_MODELS;

  const combined = [subject, grade, topic].filter(Boolean).join(' ');
  const combinedNorm = normAr(combined);
  const topicNorm = normAr(topic);

  const rawStage = clipS(stage, 24).toLowerCase();
  const stageNorm = normAr(stage);
  let targetStage = ['primary', 'middle', 'secondary'].includes(rawStage) ? rawStage
    : (/ابتدايي/.test(stageNorm) ? 'primary' : /متوسط/.test(stageNorm) ? 'middle' : /ثانوي|مسارات/.test(stageNorm) ? 'secondary' : '');

  const rawGradeStr = clipS(gradeId || grade, 64);
  const rawGradeLow = rawGradeStr.toLowerCase();
  const isWildcardGrade = !rawGradeStr || /^(?:all|any|عام|الكل|جميع الصفوف|كل الصفوف)$/.test(rawGradeLow);
  let targetGradeId = '';
  let unrecognizedScope = false;
  if (!isWildcardGrade) {
    if (/^[pms][1-6]$/.test(rawGradeLow)) targetGradeId = rawGradeLow;
    else {
      const gi = inferGradeLoose(rawGradeStr);
      if (gi) targetGradeId = gi;
      else if (/ابتدايي/.test(normAr(rawGradeStr))) targetStage = targetStage || 'primary';
      else if (/متوسط/.test(normAr(rawGradeStr))) targetStage = targetStage || 'middle';
      else if (/ثانوي|مسارات/.test(normAr(rawGradeStr))) targetStage = targetStage || 'secondary';
      else unrecognizedScope = true;
    }
  } else {
    targetGradeId = inferGradeLoose(combined);
  }
  if (!targetStage && !targetGradeId) {
    if (/ابتدايي/.test(combinedNorm)) targetStage = 'primary';
    else if (/متوسط/.test(combinedNorm)) targetStage = 'middle';
    else if (/ثانوي|مسارات/.test(combinedNorm)) targetStage = 'secondary';
  }

  const rawSubjStr = clipS(subjectId || subject, 64);
  const rawSubjLow = rawSubjStr.toLowerCase();
  const isWildcardSubj = !rawSubjStr || /^(?:all|any|عام|الكل|جميع المواد)$/.test(rawSubjLow);
  let targetSubjectId = '';
  if (!isWildcardSubj) {
    if (KNOWN_SUBJ_SET.has(rawSubjLow)) targetSubjectId = rawSubjLow;
    else {
      targetSubjectId = inferSubjLoose(rawSubjStr);
      if (!targetSubjectId) unrecognizedScope = true;
    }
  } else {
    targetSubjectId = inferSubjLoose(combined);
  }

  const targetExamType = resolveExamType(examType, combinedNorm);
  const targetTrack = clipS(track, 24).toLowerCase();
  const targetUnitSet = new Set([
    ...(unitId ? [clipS(unitId, 64)] : []),
    ...(Array.isArray(unitIds) ? unitIds.map(u => clipS(u, 64)) : []),
  ].filter(Boolean));

  // Strict separation: explicitPeriod vs explicitSemester vs legacyTerm (NEVER infer semester from period, term, or "final"!)
  let explicitPeriod = parseOrd123(period);
  if (!explicitPeriod && /(?:^|\s)(?:ال)?فتره\s*(?:ال)?(?:اولي|ثانيه|ثالثه|1|2|3)(?:\s|$)/.test(topicNorm)) {
    explicitPeriod = parseOrd123(topicNorm);
  }
  const hasRawSemesterParam = semester !== undefined && semester !== null && semester !== '' && semester !== 0 && semester !== '0';
  const topicHasUnsupportedSem3 = /(?:^|\s)(?:(?:ال)?فصل(?:\s*(?:ال)?دراسي)?\s*(?:ال)?(?:ثالث|3)|ف\s*3)(?:\s|$)/.test(topicNorm);
  let explicitSemester = parseOrd123(semester);
  let unsupportedSemester = false;
  let invalidSemesterValue = null;
  if (hasRawSemesterParam && explicitSemester !== 1 && explicitSemester !== 2) {
    unsupportedSemester = true;
    invalidSemesterValue = String(semester).trim();
    explicitSemester = 0;
  } else if (!hasRawSemesterParam && topicHasUnsupportedSem3) {
    unsupportedSemester = true;
    invalidSemesterValue = '3';
    explicitSemester = 0;
  } else if (!explicitSemester && /(?:^|\s)(?:(?:ال)?فصل(?:\s*(?:ال)?دراسي)?\s*(?:ال)?(?:اول|ثاني|1|2)|ف\s*[12])(?:\s|$)/.test(topicNorm)) {
    const parsed = parseOrd123(topicNorm);
    if (parsed === 1 || parsed === 2) explicitSemester = parsed;
  }
  const legacyTerm = (!explicitPeriod && !explicitSemester && !unsupportedSemester) ? parseOrd123(term) : 0;

  const hasHardScope = Boolean(
    targetGradeId || targetSubjectId || targetExamType || targetStage
    || (targetTrack && targetTrack !== 'all') || targetUnitSet.size
    || explicitPeriod || explicitSemester || unsupportedSemester || legacyTerm || unrecognizedScope
  );

  const scope = {
    gradeId: targetGradeId || null,
    stage: targetStage || null,
    subject: targetSubjectId || null,
    examType: targetExamType || null,
    track: (targetTrack && targetTrack !== 'all') ? targetTrack : null,
    unitIds: [...targetUnitSet],
    period: explicitPeriod || null,
    semester: explicitSemester || null,
    ...(unsupportedSemester ? {requestedSemesterRaw: invalidSemesterValue} : {}),
    edition: semIndex.activeEdition || ACTIVE_EDITION,
    ...(legacyTerm ? {legacyTerm} : {}),
  };

  const makeTeacherOptions = (deficit, unverifiedCnt, staleCnt) => {
    const optsOut = [];
    if (unverifiedCnt > 0 && !allowUnverified && explicitSemester) {
      optsOut.push({
        action: 'review_unverified_candidates',
        requiresTeacherApproval: true,
        candidateCount: unverifiedCnt,
        labelAr: `معاينة ${AR_NUM(unverifiedCnt)} سؤالًا من نماذج غير موثّقة فصليًا للمراجعة اليدوية فقط (بموافقة المعلم)`,
      });
    }
    if (staleCnt > 0 && explicitSemester) {
      optsOut.push({
        action: 'update_curriculum_edition_mapping',
        requiresTeacherApproval: true,
        staleCount: staleCnt,
        labelAr: `تحديث ربط طبعة المنهج (${AR_NUM(staleCnt)} سؤالًا مرتبطًا بطبعة أقدم)`,
      });
    }
    if (deficit > 0) {
      optsOut.push({
        action: 'authorised_verified_completion',
        requiresTeacherApproval: true,
        deficit,
        labelAr: `إكمال النقص (${AR_NUM(deficit)} سؤالًا) بمرجع تختاره أو باستيراد أسئلتك، ثم مراجعتها قبل الاستخدام`,
        sourceHref: '/wisaa/sources',
        requiresContentReview: true,
      });
      optsOut.push({
        action: 'adjust_constraints',
        requiresTeacherApproval: true,
        labelAr: 'تعديل قيود العدد أو الفصل أو الوحدات بموافقة المعلم',
      });
    }
    return optsOut;
  };

  const emptyResult = (extra = {}) => {
    const unv = extra.unverifiedCandidatesCount || 0;
    const stl = extra.staleCandidatesCount || 0;
    const semUnv = Boolean(explicitSemester || unsupportedSemester || extra.semesterUnverified);
    const semSt = stl > 0 ? SEMESTER_STALE : SEMESTER_UNKNOWN;
    return {
      questions: [],
      matchedCount: 0,
      requestedCount: count,
      deficit: count,
      complete: false,
      isPartial: true,
      coverageSufficient: false,
      coverageGapStatus: 'OPEN',
      hasHardScope,
      excludedMissingPassage: 0,
      ...(legacyTerm ? {termInterpretedAs: 'period'} : {}),
      ...(semUnv ? {semesterUnverified: true} : {}),
      ...(unsupportedSemester ? {unsupportedSemester: true, invalidSemesterValue} : {}),
      semesterStatus: semSt,
      semesterTag: stl > 0 ? SEMESTER_STALE_TAG : SEMESTER_UNKNOWN_TAG,
      semesterMatchLabel: null,
      unverifiedCandidatesCount: unv,
      unverifiedCandidateModelIds: extra.unverifiedCandidateModelIds || [],
      staleCandidatesCount: stl,
      teacherOverrideApplied: null,
      teacherActionOptions: makeTeacherOptions(count, unv, stl),
      scope,
      ...extra,
    };
  };

  if (unrecognizedScope || unsupportedSemester) return emptyResult();

  const qTokens = combinedNorm.split(' ').filter(t => t && t.length >= 2 && !BANK_STOP.has(t)).map(stripAl);
  if (!qTokens.length && !hasHardScope) return emptyResult();
  const topicTokens = topicNorm.split(' ').filter(t => t.length >= 2 && !BANK_STOP.has(t)).map(stripAl);

  // HARD SCOPE FILTER — zero cross-grade, cross-subject, wrong-examType, or reassessment leaks
  let scopedModels = [];
  for (const m of poolModels) {
    if (!m || m.source === 'reassessment' || /reassess/i.test(String(m.id || ''))) continue;
    if (targetGradeId && m.gradeId !== targetGradeId) continue;
    if (targetStage && !targetGradeId && m.stage !== targetStage) continue;
    if (targetSubjectId && !subjMatches(m.subject, targetSubjectId, targetExamType)) continue;
    if (targetExamType && m.examType !== targetExamType) continue;
    if (targetTrack && targetTrack !== 'all' && m.track !== targetTrack) continue;
    if (m.offloadedV8 && (explicitPeriod || legacyTerm)) continue; // Pack semesters are not period declarations.
    if (m.offloadedV8 && !explicitSemester && !isOffloadedEditionActive(semIndex.activeEdition)) continue;
    if (targetUnitSet.size && !targetUnitSet.has(m.unitId)
      && !m.items.some(id => targetUnitSet.has(bankUnitFor(id,fullItem(id,m))))) continue;
    if (explicitPeriod && Number(m.term) !== explicitPeriod) continue;
    scopedModels.push(m);
  }

  let periodMismatch = false;
  let availablePeriods = [];
  if (legacyTerm && scopedModels.length) {
    const exactTermModels = scopedModels.filter(m => Number(m.term) === legacyTerm);
    if (exactTermModels.length) scopedModels = exactTermModels;
    else {
      periodMismatch = true;
      availablePeriods = [...new Set(scopedModels.map(m => Number(m.term)).filter(Boolean))].sort((a, b) => a - b);
    }
  }

  if (!scopedModels.length) return emptyResult();

  // Partition by proven semester when explicitSemester is requested
  let eligible = scopedModels;
  const provenModels = [];
  const unverifiedModels = [];
  const staleModels = [];
  if (explicitSemester) {
    for (const m of scopedModels) {
      const mInfo = semesterInfo(m, null, semIndex);
      const sm = semesterMatch(mInfo, explicitSemester);
      if (sm === 'match') provenModels.push(m);
      else if (sm === 'mismatch') continue; // strictly exclude models proven for the OTHER semester
      else if (sm === 'stale') {
        if (mInfo.staleSemester === explicitSemester || (Array.isArray(mInfo.staleSharedSemesters) && mInfo.staleSharedSemesters.includes(explicitSemester))) {
          staleModels.push(m);
        }
      } else unverifiedModels.push(m);
    }
    eligible = allowUnverified ? [...provenModels, ...unverifiedModels] : provenModels;
  }

  const unverifiedCandidatesCount = countUniqueCandidates(unverifiedModels);
  const unverifiedCandidateModelIds = unverifiedModels.map(m => m.id);
  const staleCandidatesCount = countUniqueCandidates(staleModels);

  if (!eligible.length) {
    return emptyResult({
      unverifiedCandidatesCount,
      unverifiedCandidateModelIds,
      staleCandidatesCount,
      ...(periodMismatch ? {periodMismatch: true, availablePeriods} : {}),
    });
  }

  // A search without a semester may surface a valid annual choice first.
  // Exclude blocked-term sets rather than silently mixing their questions
  // into that choice. If all scoped sets are blocked keep the training path.
  if (!explicitSemester && !explicitPeriod && !legacyTerm && targetExamType==='final'
    && targetGradeId && targetSubjectId) {
    const restricted = [1,2].filter(semester=>isPracticeScope({
      mode:'bank',gradeId:targetGradeId,subjectId:targetSubjectId,semester,
    }));
    if(restricted.length===1) {
      eligible=eligible.filter(m=>{
        const info=semesterInfo(m,null,semIndex);
        return info.status===SEMESTER_PROVEN && info.semester===3-restricted[0];
      });
      if(!eligible.length)return emptyResult();
    }
  }

  const scoredModels = [];
  for (const m of eligible) {
    const hay = normAr([m.title, m.subjectAr, m.gradeAr, m.unitAr, ...(m.skills || [])].join(' '));
    const unitNorm = normAr(m.unitAr);
    const mInfo = semesterInfo(m, null, semIndex);
    let sc = hasHardScope ? 10 : 0;
    if (explicitSemester && semesterMatch(mInfo, explicitSemester) === 'match') sc += 30;
    else if (!explicitSemester && mInfo.status === SEMESTER_PROVEN) sc += 4;
    if (legacyTerm && Number(m.term) === legacyTerm) sc += 6;
    if (topicNorm && unitNorm && (unitNorm.includes(topicNorm) || topicNorm.includes(unitNorm))) sc += 16;
    for (const tk of topicTokens) {
      if (unitNorm.includes(tk)) sc += 7;
      else if (hay.includes(tk)) sc += 4;
    }
    for (const tk of qTokens) if (hay.includes(tk)) sc += 1;
    if (sc > 0) scoredModels.push({m, sc});
  }
  scoredModels.sort((a, b) => b.sc - a.sc || a.m.id.localeCompare(b.m.id));

  const wantsMcq = types.includes('mcq');
  const wantsTf = types.includes('true_false');
  const wantsShort = types.includes('short_answer');
  const wantsFill = types.includes('fill_blank');

  const rawPicked = [];
  const seen = new Set();
  let excludedMissingPassage = 0;

  const tryTakeItem = (m, itemId) => {
    if (rawPicked.length >= count) return;
    const it = fullItem(itemId, m);
    if (!it || !it.q || !Array.isArray(it.o) || it.o.length < 2) return;
    if (targetUnitSet.size && !targetUnitSet.has(m.unitId) && !targetUnitSet.has(bankUnitFor(itemId,it))) return;
    if (!Number.isInteger(it.c) || it.c < 0 || it.c >= it.o.length) return;
    const iInfo = semesterInfo(m, itemId, semIndex, it);
    if (explicitSemester) {
      const im = semesterMatch(iInfo, explicitSemester);
      if (im === 'mismatch') return;
      if (im !== 'match' && !allowUnverified) return;
    }
    const canConvert = !m.offloadedV8 && !it.p && !it.img && !OPT_DEP_RE.test(it.q);
    if (!wantsMcq && !canConvert) return; // Never leak mcq when teacher excluded mcq
    if (types.length === 1 && wantsFill && String(it.o[it.c]).length > 40) return; // Scan further instead of dropping after pick
    const key = `${it.p || ''}|${normAr(it.q)}`;
    if (seen.has(key)) return;
    let ps = null;
    if (it.p) {
      ps = passageById(it.p, m);
      if (!ps || !String(ps.text || '').trim()) {
        excludedMissingPassage += 1;
        return;
      }
    }
    seen.add(key);
    rawPicked.push({m, itemId, it, ps, iInfo});
  };

  for (const {m} of scoredModels.slice(0, 30)) {
    const ids = Array.isArray(m.items) ? m.items : [];
    for (let idx = 0; idx < ids.length && rawPicked.length < count; idx++) {
      const itemId = ids[idx];
      const before = rawPicked.length;
      tryTakeItem(m, itemId);
      if (rawPicked.length > before) {
        const taken = rawPicked[rawPicked.length - 1];
        if (taken.it.p) {
          for (let j = idx + 1; j < ids.length && rawPicked.length < count; j++) {
            const sib = fullItem(ids[j], m);
            if (sib && sib.p === taken.it.p) tryTakeItem(m, ids[j]);
          }
        }
      }
    }
    if (rawPicked.length >= count) break;
  }

  // Keep shared-passage items strictly consecutive
  const grouped = [];
  const placed = new Set();
  for (let i = 0; i < rawPicked.length; i++) {
    if (placed.has(i)) continue;
    placed.add(i);
    grouped.push(rawPicked[i]);
    const pid = rawPicked[i].it.p;
    if (pid) {
      for (let j = i + 1; j < rawPicked.length; j++) {
        if (!placed.has(j) && rawPicked[j].it.p === pid) {
          placed.add(j);
          grouped.push(rawPicked[j]);
        }
      }
    }
  }

  const out = [];
  let hasUnverifiedItem = false;
  let hasStaleItem = false;
  let firstProvenInfo = null;

  for (let idx = 0; idx < grouped.length; idx++) {
    const {m, itemId, it, ps, iInfo} = grouped[idx];
    if (iInfo.status === SEMESTER_PROVEN) { if (!firstProvenInfo) firstProvenInfo = iInfo; }
    else if (iInfo.status === SEMESTER_STALE) hasStaleItem = true;
    else hasUnverifiedItem = true;

    const ansText = String(it.o[it.c]);
    const canConvert = !m.offloadedV8 && !it.p && !it.img && !OPT_DEP_RE.test(it.q);
    const targetType = canConvert ? types[out.length % types.length] : 'mcq';
    const baseMeta = {
      catalogItemId: itemId,
      modelId: m.id,
      gradeId: m.gradeId || '',
      subject: m.subject || '',
      examType: m.examType || '',
      term: Number(m.term) || 0,
      period: null,
      legacyTerm: m.legacyTerm ?? (Number(m.term) || null),
      semester: iInfo.semester,
      semesterStatus: iInfo.status,
      semesterTag: iInfo.tag,
      edition: iInfo.edition,
      lessonAr: iInfo.lessonAr,
      outcomeAr: iInfo.outcomeAr,
      curriculumRef: iInfo.reference,
      skillId: it.s || topic || m.unitAr || m.subjectAr,
      difficulty: it.difficulty || '',
      ...reviewedFields(itemId,it.q,it),
      ...(it.bloom ? {bloom:it.bloom} : {}),
      ...(it.bloomRationaleAr ? {bloomRationaleAr:it.bloomRationaleAr} : {}),
      ...(it.unitId ? {unitId:it.unitId, unitAr:it.unitAr || m.unitAr || ''} : {}),
      ...(it.lessonId ? {lessonId:it.lessonId} : {}),
      ...(m.offloadedV8 ? {bankCourseKey:m.bankCourseKey, sourceVersion:m.sourceVersion,
        rightsStatus:m.rightsStatus, sourceReviewState:m.sourceReviewState, needsHumanSmeSignoff:true,
        ...(it.revision ? {sourceItemRevision:it.revision} : {})} : {}),
      sourceType: 'catalog_bank',
      humanExpertVerified: m.humanExpertVerified === true,
      isOfficialExam: false,
      ...(ps ? {passageId: it.p, passageTitle: ps.title || '', passage: ps.text} : {}),
      ...(it.img ? {media: {type: 'image', src: normImgUrl(it.img), alt: it.alt || 'شكل توضيحي'}} : {}),
    };

    if (canConvert && targetType === 'fill_blank' && wantsFill && ansText.length <= 40) {
      out.push({
        id: `bank_q_${out.length + 1}_${itemId}`, type: 'fill_blank',
        stem: `أكمل الفراغ بالإجابة الدقيقة: ${it.q.replace(/[؟?]\s*$/, '')} = ____`,
        options: [], answerKey: ansText,
        explanation: it.e || `من بنك وِساع (${m.gradeAr} — ${m.subjectAr}).`,
        ...baseMeta,
      });
    } else if (canConvert && targetType === 'short_answer' && wantsShort) {
      out.push({
        id: `bank_q_${out.length + 1}_${itemId}`, type: 'short_answer',
        stem: it.q, options: [], answerKey: ansText,
        explanation: it.e || `من بنك وِساع (${m.gradeAr} — ${m.subjectAr}).`,
        ...baseMeta,
      });
    } else if (canConvert && targetType === 'true_false' && wantsTf && it.o.length >= 2) {
      const altAns = String(it.o[(it.c + 1) % it.o.length]);
      const isTrue = out.length % 2 === 0 || altAns === ansText;
      const shownAns = isTrue ? ansText : altAns;
      out.push({
        id: `bank_q_${out.length + 1}_${itemId}`, type: 'true_false',
        stem: `العبارة الآتية صحيحة: إجابة «${it.q.replace(/[؟?]\s*$/, '')}» هي «${shownAns}».`,
        options: [{id: 'opt_1', text: 'صواب'}, {id: 'opt_2', text: 'خطأ'}],
        answerKey: isTrue ? 'صواب' : 'خطأ', correctIndex: isTrue ? 0 : 1, correctOptionId: isTrue ? 'opt_1' : 'opt_2',
        explanation: it.e || `الإجابة الصحيحة هي: ${ansText}.`,
        ...baseMeta,
      });
    } else if (wantsMcq) {
      out.push({
        id: `bank_q_${out.length + 1}_${itemId}`, type: 'mcq',
        stem: it.q,
        options: it.o.slice(0, 6).map((text, oi) => ({id: `opt_${oi + 1}`, text: String(text)})),
        answerKey: ansText, correctIndex: it.c, correctOptionId: `opt_${it.c + 1}`,
        explanation: it.e || `سؤال موثّق من بنك وِساع (${m.gradeAr} — ${m.subjectAr}).`,
        ...baseMeta,
      });
    } else if (wantsShort && canConvert) {
      out.push({
        id: `bank_q_${out.length + 1}_${itemId}`, type: 'short_answer',
        stem: it.q, options: [], answerKey: ansText,
        explanation: it.e || `من بنك وِساع (${m.gradeAr} — ${m.subjectAr}).`,
        ...baseMeta,
      });
    }
  }

  // Supplement an unrestricted annual central simulation after choosing its
  // archived questions. Never present this pool as part of an archived paper.
  if (out.length && out.length < count && targetExamType==='central' && targetGradeId && targetSubjectId
    && !explicitSemester && !explicitPeriod && !legacyTerm && !targetUnitSet.size && !topicNorm
    && !rawEd && !opts.semesterIndex && !params.sourceText && !params.courseId && !params.lessonId
    && !params.lesson && !params.skillId && !params.skills?.length && !params.unit && !params.passages?.length
    && types.length===1 && wantsMcq && !Array.isArray(opts.models) && opts.includeOffloaded!==false
    && (!targetTrack || targetTrack==='all' || targetTrack==='central-exams')
    && (!targetStage || GRADES.some(g=>g.id===targetGradeId && g.stage===targetStage))) {
    const used=new Set(out.map(q=>normAr(q.stem)));
    for(const item of annualCentralItems(targetGradeId,targetSubjectId)) {
      if(out.length>=count)break;
      const k=normAr(item.stem);
      if(used.has(k))continue;
      used.add(k);
      out.push({...item,id:'bank_q_'+(out.length+1)+'_'+item.catalogItemId});
      hasUnverifiedItem=true;
    }
  }

  const allProven = out.length > 0 && !hasUnverifiedItem && !hasStaleItem;
  const semesterUnverified = Boolean(explicitSemester && !allProven);
  const semesterStatus = allProven ? SEMESTER_PROVEN : (hasStaleItem ? SEMESTER_STALE : SEMESTER_UNKNOWN);
  let semesterTag;
  if (allProven) {
    if (explicitSemester) {
      semesterTag = `semester:${explicitSemester}`;
    } else {
      const provenSems = [...new Set(out.map(q => q.semester).filter(s => s === 1 || s === 2))].sort();
      semesterTag = provenSems.length === 1 ? `semester:${provenSems[0]}` : 'semester:mixed';
    }
  } else {
    semesterTag = semesterStatus === SEMESTER_STALE ? SEMESTER_STALE_TAG : SEMESTER_UNKNOWN_TAG;
  }
  const matchLabel = explicitSemester && allProven ? semesterMatchLabel(firstProvenInfo, explicitSemester) : null;
  const deficit = Math.max(0, count - out.length);
  const complete = out.length >= count;
  const coverageSufficient = Boolean(complete && !semesterUnverified);
  const coverageGapStatus = coverageSufficient ? 'PROVEN_COMPLETE' : (out.length > 0 ? 'PARTIAL' : 'OPEN');

  return {
    questions: out,
    matchedCount: out.length,
    requestedCount: count,
    deficit,
    complete,
    isPartial: !complete,
    coverageSufficient,
    coverageGapStatus,
    hasHardScope,
    excludedMissingPassage,
    ...(legacyTerm ? {termInterpretedAs: 'period'} : {}),
    ...(periodMismatch ? {periodMismatch: true, availablePeriods} : {}),
    ...(semesterUnverified ? {semesterUnverified: true} : {}),
    semesterStatus,
    semesterTag,
    semesterMatchLabel: matchLabel,
    unverifiedCandidatesCount,
    unverifiedCandidateModelIds,
    staleCandidatesCount,
    teacherOverrideApplied: allowUnverified && hasUnverifiedItem ? 'allow_unverified_semester' : null,
    teacherActionOptions: makeTeacherOptions(deficit, unverifiedCandidatesCount, staleCandidatesCount),
    scope,
  };
}

export function collectCatalogBankQuestions(params, opts) {
  return collectCatalogBankResult(params, opts).questions;
}

// Register only after the entire private pack has passed its size, SHA-256,
// schema, identity and shared question-record checks. No raw pack bypass exists.
function registerVerifiedPack(pack) {
  const key = `${pack.gradeId}-${pack.subject}`;
  const models = [];
  for (const semester of ['1', '2']) {
    const pool = pack.semesters[semester];
    for (const rawModel of pool.models) {
      const model = MODEL_BY_ID.get(rawModel.id);
      if (!model?.offloadedV8 || model.bankCourseKey !== key) throw new WisaaError(503, 'catalog_pack_index_mismatch');
      if (!model.contentLoaded) {
        const skills = new Set();
        for (const raw of rawModel.items) {
          const curriculumMeta = Object.freeze({gradeId:pack.gradeId, subject:pack.subject, semester:Number(semester),
            edition:pack.edition, reference:model.curriculumMeta.reference, lessonAr:raw.lessonAr,
            outcomeAr:model.curriculumMeta.reference.id.startsWith('practice-ws-')?model.curriculumMeta.outcomeAr:raw.outcomeAr, rights:'authorised'});
          const s = key==='s2-business'&&raw.s?.includes('التدليس')?'عيوب الرضا في العقود':raw.s;
          OFFLOADED_ITEMS.set(raw.id, Object.freeze({...raw, s, points:1, humanExpertVerified:false,
            isOfficialExam:false, needsHumanSmeSignoff:true, bankCourseKey:key,
            rightsStatus:pack.rightsStatus, sourceVersion:model.sourceVersion, curriculumMeta}));
          if (s) skills.add(s);
        }
        model.skills = [...skills];
        model.contentLoaded = true;
        HAY.set(model.id, haystack(model));
      }
      models.push(model);
    }
    for (const unit of pool.units) {
      if (!ALL_UNITS.some(existing => existing.id === unit.unitId)) ALL_UNITS.push({
        id:unit.unitId, title:unit.unitAr, gradeId:pack.gradeId, subject:pack.subject, track:'general-ed',
        semester:Number(semester), edition:pack.edition, bankCourseKey:key,
        lessonIds:unit.lessonIds.slice(), aggregateUnitId:pool.unitId,
      });
    }
  }
  return {packKey:key, models, itemCount:models.reduce((sum, model) => sum + model.items.length, 0), humanExpertVerified:false};
}

/** Hydrate one known grade/subject pack; unsupported scopes do not perform I/O. */
export async function loadOffloadedSemesterPack(env, gradeId, subjectId) {
  const grade = String(gradeId || '').trim().toLowerCase(), subject = String(subjectId || '').trim().toLowerCase();
  if (!hasOffloaded1447hPack(grade, subject)) return null;
  return registerVerifiedPack(await readVerifiedBankPack(env, `${grade}-${subject}`));
}

/** Resolve both old and offloaded model IDs without replacing the community resolver. */
export async function ensureCatalogModel(env, id) {
  const model = modelById(id);
  if (!model) return null;
  if (model.offloadedV8) await loadOffloadedSemesterPack(env, model.gradeId, model.subject);
  return model;
}

export async function preloadOffloadedPacksForIds(env, ids = []) {
  if (!Array.isArray(ids) || ids.length > 2000) throw new WisaaError(400, 'catalog_pack_id_limit');
  const keys = ids.map(id => offloadedPackKeyForId(String(id || '').replace(/^bank_q_\d+_/, ''))).filter(Boolean);
  return (await readVerifiedBankPacks(env, keys)).map(registerVerifiedPack);
}

export async function preloadAllOffloadedPacks(env) {
  return (await readVerifiedBankPacks(env, OFFLOADED_V8_KEYS)).map(registerVerifiedPack);
}

export function getCachedOffloadedModels() { return OFFLOADED_MODELS.filter(model => model.contentLoaded); }

/** Reuse the existing scope resolver; never broaden an edition/period/type request. */
export async function preloadCatalogScope(env, params = {}, opts = {}) {
  if (opts.includeOffloaded === false || Array.isArray(opts.models)) return [];
  const probe = collectCatalogBankResult(params, {...opts, models:EMBEDDED_MODELS});
  const scope = probe.scope;
  if (probe.unsupportedSemester || !scope || !isOffloadedEditionActive(scope.edition)
    || scope.period || scope.legacyTerm || (scope.examType && scope.examType !== 'final')
    || (scope.track && scope.track !== 'general-ed')) return [];
  if (!scope.gradeId && !scope.subject && !scope.unitIds?.length) return [];
  const keys = OFFLOADED_PACK_DESCRIPTORS.filter(pack => (!scope.gradeId || pack.gradeId === scope.gradeId)
    && (!scope.stage || pack.stage === scope.stage) && (!scope.subject || pack.subject === scope.subject)
    && (!scope.unitIds?.length || scope.unitIds.some(unit => [1, 2].some(semester =>
      unit === `wsu-v8-${pack.key}-s${semester}` || unit.startsWith(`wsu-v8-${pack.key}-s${semester}-u`))))).map(pack => pack.key);
  return (await readVerifiedBankPacks(env, keys)).map(registerVerifiedPack);
}

export async function collectCatalogBankResultAsync(env, params = {}, opts = {}) {
  await preloadCatalogScope(env, params, opts);
  return collectCatalogBankResult(params, opts);
}

export function buildBankNote(res) {
  const parts = [];
  if (res.matchedCount === 0) {
    if (res.unsupportedSemester) {
      parts.push(`الفصل الدراسي المطلوب (${res.invalidSemesterValue || 'غير مدعوم'}) غير معتمد في خطة الفصلين الدراسية (١٤٤٧هـ) — لم يُستبدل بفصل آخر؛ اختر الفصل الدراسي الأول أو الثاني.`);
    } else if (res.scope?.semester && res.unverifiedCandidatesCount > 0) {
      parts.push(`لا تتوفر أسئلة مُثبَتة فصليًا لـ${SEMESTER_AR[res.scope.semester]} في هذا النطاق (العجز ${AR_NUM(res.deficit)} من أصل ${AR_NUM(res.requestedCount)}). تتوفر ${AR_NUM(res.unverifiedCandidatesCount)} أسئلة غير موثّقة فصليًا ولا تُعرض كمطابقة للفصل إلا بموافقة المعلم للمراجعة اليدوية.`);
    } else if (res.scope?.semester && res.staleCandidatesCount > 0) {
      parts.push(`الأسئلة المتوفرة (${AR_NUM(res.staleCandidatesCount)}) مرتبطة بطبعة منهج سابقة وتحتاج تحديثًا لطبعة ${res.scope.edition}هـ قبل اعتبارها مطابقة للفصل.`);
    } else {
      parts.push(`لم نجد أسئلة مطابقة لهذا النطاق في بنك وِساع (العجز ${AR_NUM(res.deficit)} من أصل ${AR_NUM(res.requestedCount)}) — لم يُستبدل النطاق بصف أو مادة أو نوع آخر.`);
    }
  } else if (res.deficit > 0) {
    parts.push(`المطابق من بنك وِساع ${AR_NUM(res.matchedCount)} من ${AR_NUM(res.requestedCount)}. المتبقي ${AR_NUM(res.deficit)}. المسودة غير مكتملة.`);
  } else if (res.semesterMatchLabel) {
    parts.push(`تم التجميع الدقيق لـ ${AR_NUM(res.matchedCount)} سؤالًا (${res.semesterMatchLabel}) من بنك وِساع التدريبي — راجعها ويمكنك التعديل فورًا.`);
  } else {
    parts.push(`تم التجميع الدقيق لـ ${AR_NUM(res.matchedCount)} سؤالًا مطابقًا من بنك وِساع — يمكنك مراجعة وتعديل أي سؤال فورًا.`);
  }
  const annual=(res.questions || []).filter(q=>q.sourceVersion==='annual-central-r17').length;
  if (annual) {
    parts.push('محاكاة تدريبية عامة، تضم '+AR_NUM(annual)+' من أسئلة وِساع التكميلية. لا تُنسب لجهة رسمية أو لفصل محدّد. راجعها قبل الاستخدام.');
  }
  if (res.semesterUnverified && res.matchedCount > 0) {
    parts.push('تنبيه: النماذج المعروضة غير موثّقة فصليًا (وسم semester:unknown؛ حقل term القديم يمثّل الفترة فقط) ويحتاج توافقها مع الفصل المحدد إلى مراجعة المعلم.');
  }
  if (res.periodMismatch && res.availablePeriods?.length) {
    parts.push(`ملاحظة: فُسّر term كفترة؛ النماذج المتوفرة في هذا النطاق مصنفة للفترة (${res.availablePeriods.map(AR_NUM).join('، ')}).`);
  }
  if (res.excludedMissingPassage > 0) {
    parts.push(`تم استبعاد ${AR_NUM(res.excludedMissingPassage)} سؤالًا لعدم توفر النص القرائي المرتبط به.`);
  }
  return parts.join(' ');
}

export function bankResponsePayload(bankRes) {
  return {
    ok: true,
    questions: bankRes.questions,
    source: 'catalog_bank',
    matchedCount: bankRes.matchedCount,
    requestedCount: bankRes.requestedCount,
    deficit: bankRes.deficit,
    complete: bankRes.complete,
    isPartial: bankRes.isPartial,
    coverageSufficient: bankRes.coverageSufficient,
    coverageGapStatus: bankRes.coverageGapStatus,
    ...(bankRes.excludedMissingPassage ? {excludedMissingPassage: bankRes.excludedMissingPassage} : {}),
    ...(bankRes.termInterpretedAs ? {termInterpretedAs: bankRes.termInterpretedAs} : {}),
    ...(bankRes.periodMismatch ? {periodMismatch: true, availablePeriods: bankRes.availablePeriods} : {}),
    ...(bankRes.semesterUnverified ? {semesterUnverified: true} : {}),
    ...(bankRes.unsupportedSemester ? {unsupportedSemester: true, invalidSemesterValue: bankRes.invalidSemesterValue} : {}),
    semesterStatus: bankRes.semesterStatus,
    semesterTag: bankRes.semesterTag,
    semesterMatchLabel: bankRes.semesterMatchLabel,
    unverifiedCandidatesCount: bankRes.unverifiedCandidatesCount || 0,
    ...(bankRes.unverifiedCandidateModelIds?.length ? {unverifiedCandidateModelIds: bankRes.unverifiedCandidateModelIds} : {}),
    ...(bankRes.staleCandidatesCount ? {staleCandidatesCount: bankRes.staleCandidatesCount} : {}),
    ...(bankRes.teacherOverrideApplied ? {teacherOverrideApplied: bankRes.teacherOverrideApplied} : {}),
    ...(bankRes.teacherActionOptions?.length ? {teacherActionOptions: bankRes.teacherActionOptions} : {}),
    scope: bankRes.scope,
    note: buildBankNote(bankRes),
  };
}

// Compare only fixed authored pairs. An exact count match is not proof of fairness.
export function compareFixedPair(models) {
  const a=models.find(m=>m.variantCode==='A'), b=models.find(m=>m.variantCode==='B');
  const review={requiresHumanReview:true,equivalenceApproved:false,tolerance:0,differences:[]};
  if(models.length!==2 || !a || !b || !a.verifiedVariantPairId || a.verifiedVariantPairId!==b.verifiedVariantPairId)
    return {...review,status:'invalid_pair'};
  let missing=false;
  for(const field of ['lessonId','difficulty','bloom']){
    const counts=new Map();
    for(const m of [a,b]){
      if(!m.items?.length)missing=true;
      for(const id of m.items||[]){
        const value=fullItem(id,m)?.[field];
        if(!value){missing=true;continue;}
        if(!counts.has(value))counts.set(value,{field,value,A:0,B:0});
        counts.get(value)[m.variantCode]++;
      }
    }
    for(const row of counts.values())if(row.A!==row.B)review.differences.push(row);
  }
  return {...review,status:missing?'insufficient_metadata':review.differences.length?'different':'exact_counts_only'};
}
