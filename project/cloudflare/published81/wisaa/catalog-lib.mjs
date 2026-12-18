// Wisa'a catalog data layer: unified index over the Nafes catalog (catalog-data.mjs) AND the
// expanded 12-grade / Masarat / Finals / Central / Qiyas / STEP / License bank (catalog-expanded.mjs),
// Saudi grade/subject/exam-type structure, Arabic-normalized search, key-free public projections and a
// deterministic (seeded) multi-form shuffle shared by the printable sheet, Word export and answer key.
// Answer keys (`c`) never leave this module except via answerFor() (single-item check) and keyFor() (teacher export).
import {CATALOG_UNITS, CATALOG_MODELS, CATALOG_ITEMS, CATALOG_PASSAGES} from './catalog-data.mjs';
import {loadExpandedCatalog} from './catalog-expanded.mjs';

const EXP = loadExpandedCatalog();
const NAFES_MODELS_NORM = CATALOG_MODELS.map(m => ({...m, examType: m.examType || 'nafes', durationMin: m.durationMin || Math.max(15, (m.count || 10) * 2)}));
const ALL_MODELS = [...NAFES_MODELS_NORM, ...EXP.models];
const ALL_UNITS = [...CATALOG_UNITS, ...EXP.units];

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
    unitId: m.unitId, unitAr: m.unitAr, term: m.term, termAr: TERM_AR[m.term] || '', skills: m.skills || [], count: m.count,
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
