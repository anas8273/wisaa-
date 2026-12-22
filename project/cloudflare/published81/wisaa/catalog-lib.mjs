// Wisa'a catalog data layer: unified index over the Nafes catalog (catalog-data.mjs) AND the
// expanded 12-grade / Masarat / Finals / Central / Qiyas / STEP / License bank (catalog-expanded.mjs),
// Saudi grade/subject/exam-type structure, Arabic-normalized search, key-free public projections and a
// deterministic (seeded) multi-form shuffle shared by the printable sheet, Word export and answer key.
// Answer keys (`c`) never leave this module except via answerFor() (single-item check) and keyFor() (teacher export).
import {CATALOG_UNITS, CATALOG_MODELS, CATALOG_ITEMS, CATALOG_PASSAGES} from './catalog-data.mjs';
import {loadExpandedCatalog} from './catalog-expanded.mjs';
import {
  DEFAULT_SEMESTER_INDEX, ACTIVE_EDITION, SEMESTER_PROVEN, SEMESTER_UNKNOWN, SEMESTER_STALE,
  SEMESTER_UNKNOWN_TAG, SEMESTER_STALE_TAG, SEMESTER_AR, PERIOD_AR,
  buildSemesterIndex, semesterInfo, semesterMatch, semesterMatchLabel, migrateModel, revertModel,
} from './catalog-semester.mjs';

const EXP = loadExpandedCatalog();
const NAFES_MODELS_NORM = CATALOG_MODELS.map(m => ({...m, examType: m.examType || 'nafes', durationMin: m.durationMin || Math.max(15, (m.count || 10) * 2)}));
const RAW_ALL_MODELS = [...NAFES_MODELS_NORM, ...EXP.models];
const ALL_MODELS = RAW_ALL_MODELS.map(m => migrateModel(m, DEFAULT_SEMESTER_INDEX));
const ALL_UNITS = [...CATALOG_UNITS, ...EXP.units];
export {
  ACTIVE_EDITION, SEMESTER_PROVEN, SEMESTER_UNKNOWN, SEMESTER_STALE, SEMESTER_UNKNOWN_TAG, SEMESTER_STALE_TAG,
  SEMESTER_AR, PERIOD_AR, DEFAULT_SEMESTER_INDEX, buildSemesterIndex, semesterInfo, semesterMatch, semesterMatchLabel,
  migrateModel, revertModel,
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
export const TOTAL_ITEMS = Object.keys(CATALOG_ITEMS).length + Object.keys(EXP.items).length;
const MODEL_BY_ID = new Map(ALL_MODELS.map(m => [m.id, m]));
export const modelById = id => MODEL_BY_ID.get(String(id || '')) || null;
export const unitById = id => ALL_UNITS.find(u => u.id === id) || null;

export function modelsWhere({stage, gradeId, subject, unitId, term, track, examType, examTypes, source} = {}) {
  return ALL_MODELS.filter(m => (!stage || m.stage === stage)
    && (gradeId === undefined || gradeId === '' ? true : m.gradeId === gradeId)
    && (!subject || m.subject === subject)
    && (!unitId || m.unitId === unitId)
    && (!term || m.term === Number(term))
    && (!track || m.track === track)
    && (!examType || m.examType === examType)
    && (!examTypes || examTypes.includes(m.examType))
    && (!source || m.source === source));
}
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
  return 'mcq';
}
export const KIND_AR = {mcq: 'اختيار من متعدد', reading: 'فهم مقروء (نص مشترك)', figure: 'اختيار من متعدد بشكل/رسم'};
export function modelSummary(m) {
  return {
    id: m.id, title: m.title, track: m.track || 'nafes', examType: m.examType || 'nafes', examTypeAr: EXAM_TYPE_AR[m.examType || 'nafes'] || '',
    durationMin: m.durationMin || Math.max(15, (m.count || 10) * 2), source: m.source || 'nafes_training_bank',
    gradeId: m.gradeId, gradeAr: m.gradeAr, stage: m.stage, subject: m.subject, subjectAr: m.subjectAr,
    unitId: m.unitId, unitAr: m.unitAr, term: m.term, termAr: TERM_AR[m.term] || '',
    semester: m.semester ?? null, semesterStatus: m.semesterStatus || SEMESTER_UNKNOWN,
    semesterTag: m.semesterTag || SEMESTER_UNKNOWN_TAG, semesterEdition: m.semesterEdition || null,
    period: m.period ?? null, legacyTerm: m.legacyTerm ?? (Number(m.term) || null),
    legacyTermMeaning: m.legacyTermMeaning || 'period_unverified',
    humanExpertVerified: m.humanExpertVerified === true, isOfficialExam: false,
    skills: m.skills || [], count: m.count,
    href: '/wisaa/model/' + encodeURIComponent(m.id),
  };
}
// Item / passage lookup that works for Nafes bank (CATALOG_ITEMS), expanded bank (EXP.items),
// and community models built by libModel() (private per-model maps that never leave the server).
export function itemOf(m, id) {
  if (m && m.itemsMap) return Object.hasOwn(m.itemsMap, id) ? m.itemsMap[id] : null;
  return CATALOG_ITEMS[id] || EXP.items[id] || null;
}
export function passageById(id, m) {
  if (m && m.passagesMap) return Object.hasOwn(m.passagesMap, id) ? m.passagesMap[id] : null;
  return CATALOG_PASSAGES[id] || EXP.passages[id] || null;
}
export function modelStats(m) {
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
export function publicItems(m) {
  return m.items.filter(id => itemOf(m, id)).map(id => {
    const it = itemOf(m, id);
    const out = {id, q: it.q, o: it.o.slice(), s: it.s || '', kind: itemKind(it)};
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
  if (m.community) { out.community = true; out.skipped = m.skipped || 0; }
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
    let idx = opts.findIndex((o, i) => o && typeof o === 'object' && (o.id || `opt_${i + 1}`) === k);
    if (idx < 0 && typeof k === 'string') idx = opts.findIndex((o, i) => (typeof o === 'string' || typeof o === 'number') && `opt_${i + 1}` === k);
    if (idx < 0) idx = texts.indexOf(cl(k, 300));
    if (idx < 0 && typeof k === 'string') { const l = KEY_LETTERS.get(k.trim().replace(/^[([]+|[)\].\-:\s]+$/g, '').toLowerCase()); if (l !== undefined && l < texts.length) idx = l; }
    if (idx >= 0) hits.add(idx);
  }
  if (!hits.size && Number.isInteger(q.correct) && q.correct >= 0 && q.correct < texts.length) hits.add(q.correct);
  return hits.size === 1 ? [...hits][0] : -1;
}
function safeImg(q) {
  const src = String(q?.media?.src || q?.media?.url || q?.image || '');
  return /^\/(?!\/)[A-Za-z0-9/_.\-]{1,200}\.(?:svg|png|jpe?g|webp|gif)$/i.test(src) ? src : '';
}
function convertQuestion(q, id, pid) {
  if (!q || typeof q !== 'object') return null;
  const type = q.type || 'mcq';
  if (!['mcq', 'true_false'].includes(type)) return null;
  const opts = Array.isArray(q.options) ? q.options : [];
  const texts = opts.map(optionText);
  if (texts.length < 2 || texts.length > 6 || texts.some(t => !t)) return null;
  const stem = cl(q.stem ?? q.q ?? q.question, 1000);
  if (stem.length < 2) return null;
  const c = keyIndex(q, opts, texts);
  if (c < 0) return null;
  const it = {q: stem, o: texts, c, e: cl(q.explanation, 600), s: cl(q.skillId || (Array.isArray(q.skills) ? q.skills[0] : '') || '', 80)};
  const h = cl(q.hint, 300); if (h) it.h = h;
  if (pid) it.p = pid;
  const img = safeImg(q); if (img) { it.img = img; it.alt = cl(q.media?.alt || q.alt || '', 200); }
  return it;
}
/**
 * Adapts a published community library row (+ its sanitized payload) to the catalog model shape.
 * Only single-answer option questions (mcq / true_false, incl. reading sub-questions) become items;
 * everything else is counted in `skipped` and listed honestly. Keys stay in the private itemsMap.
 */
export function libModel(row, payload, gradeId, subjectId) {
  const qs = Array.isArray(payload?.questions) ? payload.questions : Array.isArray(payload?.items) ? payload.items : [];
  const itemsMap = Object.create(null), passagesMap = Object.create(null), items = [];
  let skipped = 0, total = 0;
  qs.slice(0, 300).forEach((q, i) => {
    const subs = q && Array.isArray(q.subQuestions) && q.subQuestions.length ? q.subQuestions : null;
    if (subs && (q.passage || q.type === 'reading_comprehension')) {
      const pid = 'p' + (i + 1);
      const text = cl(q.passage, 6000);
      if (text) passagesMap[pid] = {title: cl(q.stem || q.title || 'نص قرائي', 200), text};
      subs.slice(0, 40).forEach((sq, j) => {
        total += 1;
        const id = 'q' + (i + 1) + '-' + (j + 1);
        const it = convertQuestion(sq, id, text ? pid : null);
        if (it) { itemsMap[id] = it; items.push(id); } else skipped += 1;
      });
      return;
    }
    total += 1;
    const id = 'q' + (i + 1);
    const it = convertQuestion(q, id, null);
    if (it) { itemsMap[id] = it; items.push(id); } else skipped += 1;
  });
  const g = gradeId ? gradeById(gradeId) : null;
  const skills = [...new Set(items.map(id => itemsMap[id].s).filter(Boolean))];
  return {
    id: row.id, title: cl(row.title, 200) || 'نموذج معلم', track: 'community', source: 'community', community: true,
    stage: g ? g.stage : '', gradeId: g ? g.id : '', gradeAr: cl(row.grade, 100) || (g ? g.ar : 'صف غير محدد'),
    subject: subjectId || 'other', subjectAr: cl(row.subject, 100) || 'مادة غير محددة', unitId: '', unitAr: 'نموذج معلم', term: 0,
    skills, items, count: items.length, itemsMap, passagesMap, skipped, totalQuestions: total, kind: row.kind,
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
const FIXED_ORDER = /ما سبق|كلاهما|لا شيء مما|جميع الإجابات|كل ما ذكر/;
export const FORM_LABELS = ['أ', 'ب', 'ج', 'د'];
/**
 * Builds printable forms from selected item ids. Form 1 keeps the original order; forms 2..4 shuffle
 * passage blocks/questions and options (except options that reference other options) with a seed
 * derived from the model id, so the sheet, Word file and answer key always agree.
 * Returns [{label, questions:[{id, q, o, order:[origIdx...], p, img, alt, s, key? }]}]
 */
export function buildForms(m, selectedIds, formCount = 1, {withKeys = false} = {}) {
  const ids = selectedIds.filter(id => m.items.includes(id) && itemOf(m, id));
  const n = Math.max(1, Math.min(4, Number(formCount) || 1));
  // passage blocks keep shared-text questions together
  const blocks = [];
  for (const id of ids) {
    const it = itemOf(m, id);
    const last = blocks[blocks.length - 1];
    if (it.p && last && last.p === it.p) last.ids.push(id); else blocks.push({p: it.p || null, ids: [id]});
  }
  const forms = [];
  for (let f = 0; f < n; f++) {
    const r = rng(hash32(m.id + '#form' + f));
    const order = f === 0 ? blocks : shuffle(blocks, r);
    const questions = [];
    for (const b of order) {
      const bIds = f === 0 ? b.ids : shuffle(b.ids, r);
      for (const id of bIds) {
        const it = itemOf(m, id);
        const idx = it.o.map((_, i) => i);
        const perm = f === 0 || it.o.some(o => FIXED_ORDER.test(o)) ? idx : shuffle(idx, r);
        const q = {id, q: it.q, o: perm.map(i => it.o[i]), order: perm, s: it.s || ''};
        if (it.p) q.p = it.p;
        if (it.img) { q.img = normImgUrl(it.img); q.alt = it.alt || ''; }
        if (withKeys) { q.key = perm.indexOf(it.c); q.e = it.e || ''; }
        questions.push(q);
      }
    }
    forms.push({label: FORM_LABELS[f], questions});
  }
  return forms;
}

// ---------- Strict Scoped Bank Assembly (BANK-02 / BANK-03 / BANK-05) ----------
const KNOWN_SUBJ_SET = new Set(SUBJECTS.map(s => s.id));
const KNOWN_ET_SET = new Set(EXAM_TYPES.map(t => t.id));
const BANK_STOP = new Set(['في', 'من', 'الي', 'علي', 'عن', 'مع', 'هذا', 'هذه', 'التي', 'الذي', 'اختبار', 'اختبارات', 'نموذج', 'نماذج', 'تدريب', 'سؤال', 'اسئله', 'ماده', 'الصف', 'صف'].map(normAr));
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
    if (/فتري|نصفي|منتصف\s*الفصل/.test(s)) return 'midterm';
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
  const effEdition = clipS(opts.activeEdition ?? (activeEdition || edition), 16);
  const semIndex = opts.semesterIndex || (effEdition ? {byKey: DEFAULT_SEMESTER_INDEX.byKey, activeEdition: effEdition} : DEFAULT_SEMESTER_INDEX);
  const poolModels = Array.isArray(opts.models) ? opts.models : ALL_MODELS;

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
        labelAr: `طلب إكمال مدقّق ومأذون للعجز (${AR_NUM(deficit)} سؤالًا) عبر التوليد الموثّق أو الاستيراد`,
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
    if (targetUnitSet.size && !targetUnitSet.has(m.unitId)) continue;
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
    if (!Number.isInteger(it.c) || it.c < 0 || it.c >= it.o.length) return;
    const iInfo = semesterInfo(m, itemId, semIndex, it);
    if (explicitSemester) {
      const im = semesterMatch(iInfo, explicitSemester);
      if (im === 'mismatch') return;
      if (im !== 'match' && !allowUnverified) return;
    }
    const canConvert = !it.p && !it.img && !OPT_DEP_RE.test(it.q);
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
    const canConvert = !it.p && !it.img && !OPT_DEP_RE.test(it.q);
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
      difficulty: 'medium',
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
        answerKey: isTrue ? 'صواب' : 'خطأ', correctIndex: isTrue ? 0 : 1,
        explanation: it.e || `الإجابة الصحيحة هي: ${ansText}.`,
        ...baseMeta,
      });
    } else if (wantsMcq) {
      out.push({
        id: `bank_q_${out.length + 1}_${itemId}`, type: 'mcq',
        stem: it.q,
        options: it.o.slice(0, 6).map((text, oi) => ({id: `opt_${oi + 1}`, text: String(text)})),
        answerKey: ansText, correctIndex: it.c,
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
    parts.push(`وجدنا ${AR_NUM(res.matchedCount)} أسئلة مطابقة من بنك وِساع — ينقصك ${AR_NUM(res.deficit)} سؤالًا لاستكمال الطلب (لا يُعدّ النموذج الجزئي مطابقة كاملة).`);
  } else if (res.semesterMatchLabel) {
    parts.push(`تم التجميع الدقيق لـ ${AR_NUM(res.matchedCount)} سؤالًا (${res.semesterMatchLabel}) من بنك وِساع التدريبي — راجعها ويمكنك التعديل فورًا.`);
  } else {
    parts.push(`تم التجميع الدقيق لـ ${AR_NUM(res.matchedCount)} سؤالًا مطابقًا من بنك وِساع — يمكنك مراجعة وتعديل أي سؤال فورًا.`);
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
