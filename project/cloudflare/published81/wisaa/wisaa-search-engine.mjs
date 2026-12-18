// Unified Arabic/Saudi Search Engine for Wisa'a (وِساع).
// Pure ESM (Cloudflare Workers + Node 22+, zero node:* imports).
// Lazily builds compact in-memory indexes at runtime (0 duplicated catalog JSON in worker.js).
// Supports: full Arabic & Eastern/Persian digit normalization, short-stem-guarded prefix stripping,
// Saudi grade/subject/term/tool synonym expansion, Damerau-Levenshtein typo tolerance + "didYouMean",
// full 3,086-question stem search, 22-tool command search, initiatives, and WordLab topics.

import {
  MODELS, STAGES, GRADES, SUBJECTS, EXAM_TYPES, EXAM_TYPE_AR, EXAM_TYPE_FULL_AR, TERM_AR,
  fullItem,
} from './catalog-lib.mjs';
import {FLAGSHIP_INITIATIVES} from './initiatives-data.mjs';
import {WORD_TOPICS} from './wordlab-words.mjs';

const AR_DIGITS_MAP = {'٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9', '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9'};

/** Canonical Arabic + Latin + Arabic/Persian digit normalizer shared across all search surfaces. */
export function normArSearch(input) {
  return String(input ?? '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/[ىئئی]/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ک/g, 'ك')
    .replace(/[٠-٩۰-۹]/g, ch => AR_DIGITS_MAP[ch] ?? ch)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const PROTECTED_PROCLITIC_WORDS = new Set([
  'وساع', 'ورقه', 'ورق', 'وطني', 'وطنيه', 'وحده', 'وحدات', 'وزن', 'وزنيه', 'وقت', 'واجب', 'ولي',
  'وسائل', 'وسيله', 'واضحه', 'واسعه', 'وقود', 'وصول',
  'فيزياء', 'فيزيا', 'فتره', 'فصل', 'فقه', 'فهم', 'فاقد', 'فرز', 'فوري',
  'فعاليه', 'فوائد', 'فضاء', 'فكره', 'فقره', 'فقرات',
  'لغتي', 'لغه', 'لفظي', 'لغز', 'لوحه', 'لماذا',
  'كيمياء', 'كيميا', 'كلمات', 'كلمه', 'كسر', 'كسور', 'كفايات', 'كتاب', 'كتابه', 'كاميرا', 'كمي', 'كشف',
  'كواكب', 'كهرباء', 'كهربائي', 'كائنات', 'كتله', 'كثافه', 'كبيره', 'كثيره', 'كامله', 'كيفيه',
  'بيئه', 'بوابه', 'بنك', 'بلوم', 'بطاقه', 'بطاقات', 'باقات', 'برمجه', 'بيانات',
  'بروتين', 'برامج', 'برهان', 'بدايه', 'بسيطه', 'بذور', 'بناء', 'بياني',
].map(normArSearch));

const PROCLITIC_BLOCKED_REST = new Set(['ماذا', 'هذا', 'هذه', 'الذي', 'التي', 'سائل', 'عاليه', 'روتين'].map(normArSearch));

/** Prefix stripping with strict short-stem guards (keeps "النص" separate from "النصفي", "المد" from "المدى"). */
export function stemArToken(rawTok) {
  const t = normArSearch(rawTok);
  if (!t || t.length <= 3 || /^\d+$/.test(t)) return t;
  if (t.startsWith('وال') && t.length >= 6) return t.slice(3);
  if (t.startsWith('بال') && t.length >= 6) return t.slice(3);
  if (t.startsWith('فال') && t.length >= 6) return t.slice(3);
  if (t.startsWith('كال') && t.length >= 6) return t.slice(3);
  if (t.startsWith('لل') && t.length >= 5) return t.slice(2);
  if (t.startsWith('ال') && t.length >= 4) return t.slice(2);
  return t;
}

const PURE_STOPWORDS = new Set([
  'في', 'من', 'الي', 'علي', 'عن', 'مع', 'او', 'و', 'هل', 'ما', 'هذا', 'هذه',
  'الصف', 'صف', 'ماده', 'اسئله', 'سؤال', 'الاسئله',
].map(normArSearch));

const SOFT_GENERIC_STOP = new Set([
  'اختبار', 'اختبارات', 'نموذج', 'نماذج', 'تدريب', 'تدريبات',
].map(normArSearch));

/** Tokenizes query keeping single-digit grades (1..9, 10..12) and meaningful tokens. */
export function tokenizeSearch(q, {dropGeneric = true} = {}) {
  const raw = normArSearch(q).split(' ').filter(Boolean);
  const filtered = raw.filter(t => !PURE_STOPWORDS.has(t));
  const specific = dropGeneric ? filtered.filter(t => !SOFT_GENERIC_STOP.has(t)) : filtered;
  const chosen = specific.length ? specific : filtered;
  const out = [];
  for (const t of chosen) {
    if (/^\d+$/.test(t) || t.length >= 2 || t === 'e') {
      if (!out.includes(t)) out.push(t);
    }
  }
  return out;
}

/** Damerau-Levenshtein distance with early cutoff (maxDist = 1 or 2). */
export function damerauDistance(a, b, maxDist = 2) {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  if (la === 0) return lb;
  if (lb === 0) return la;

  let prevPrev = null;
  let prev = new Array(lb + 1);
  let curr = new Array(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;

  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    let rowMin = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      const cb = b.charCodeAt(j - 1);
      const cost = ca === cb ? 0 : 1;
      let val = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost,
      );
      if (i > 1 && j > 1 && prevPrev && ca === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === cb) {
        val = Math.min(val, prevPrev[j - 2] + 1);
      }
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    prevPrev = prev;
    prev = curr;
    curr = new Array(lb + 1);
  }
  return prev[lb];
}

// ---------- Saudi Grade / Subject / Term / ExamType / Tool Intent Extraction ----------
const GRADE_PATTERNS = [
  {id: 'p1', label: 'الأول ابتدائي', stage: 'primary', re: /(?:^|\s)(?:(?:(?:ال)?اول(?:ي)?|1)\s*(?:ال)?ابتدايي(?:ه)?|1\s*ب|صف\s*1|الصف\s*1)(?:\s|$)/},
  {id: 'p2', label: 'الثاني ابتدائي', stage: 'primary', re: /(?:^|\s)(?:(?:(?:ال)?ثاني(?:ه)?|2)\s*(?:ال)?ابتدايي(?:ه)?|2\s*ب|صف\s*2|الصف\s*2)(?:\s|$)/},
  {id: 'p3', label: 'الثالث ابتدائي', stage: 'primary', re: /(?:^|\s)(?:(?:(?:ال)?ثالث(?:ه)?|3)\s*(?:ال)?ابتدايي(?:ه)?|3\s*ب|صف\s*3|الصف\s*3)(?:\s|$)/},
  {id: 'p4', label: 'الرابع ابتدائي', stage: 'primary', re: /(?:^|\s)(?:(?:(?:ال)?رابع(?:ه)?|4)\s*(?:ال)?ابتدايي(?:ه)?|(?:ال)?رابع(?:ه)?|4\s*ب|صف\s*4|الصف\s*4)(?:\s|$)/},
  {id: 'p5', label: 'الخامس ابتدائي', stage: 'primary', re: /(?:^|\s)(?:(?:(?:ال)?خامس(?:ه)?|5)\s*(?:ال)?ابتدايي(?:ه)?|(?:ال)?خامس(?:ه)?|5\s*ب|صف\s*5|الصف\s*5)(?:\s|$)/},
  {id: 'p6', label: 'السادس ابتدائي', stage: 'primary', re: /(?:^|\s)(?:(?:(?:ال)?سادس(?:ه)?|6)\s*(?:ال)?ابتدايي(?:ه)?|(?:ال)?سادس(?:ه)?|6\s*ب|صف\s*6|الصف\s*6)(?:\s|$)/},
  {id: 'm1', label: 'الأول متوسط', stage: 'middle', re: /(?:^|\s)(?:(?:(?:ال)?اول(?:ي)?|1)\s*(?:ال)?متوسط(?:ه)?|1\s*م|صف\s*7|الصف\s*7)(?:\s|$)/},
  {id: 'm2', label: 'الثاني متوسط', stage: 'middle', re: /(?:^|\s)(?:(?:(?:ال)?ثاني(?:ه)?|2)\s*(?:ال)?متوسط(?:ه)?|2\s*م|صف\s*8|الصف\s*8)(?:\s|$)/},
  {id: 'm3', label: 'الثالث متوسط', stage: 'middle', re: /(?:^|\s)(?:(?:(?:ال)?ثالث(?:ه)?|3)\s*(?:ال)?متوسط(?:ه)?|3\s*م|صف\s*9|الصف\s*9)(?:\s|$)/},
  {id: 's1', label: 'الأول ثانوي', stage: 'secondary', re: /(?:^|\s)(?:(?:(?:ال)?اول(?:ي)?|1)\s*(?:ال)?ثانوي(?:ه)?|1\s*ث|صف\s*10|الصف\s*10)(?:\s|$)/},
  {id: 's2', label: 'الثاني ثانوي', stage: 'secondary', re: /(?:^|\s)(?:(?:(?:ال)?ثاني(?:ه)?|2)\s*(?:ال)?ثانوي(?:ه)?|2\s*ث|صف\s*11|الصف\s*11)(?:\s|$)/},
  {id: 's3', label: 'الثالث ثانوي', stage: 'secondary', re: /(?:^|\s)(?:(?:(?:ال)?ثالث(?:ه)?|3)\s*(?:ال)?ثانوي(?:ه)?|3\s*ث|صف\s*12|الصف\s*12)(?:\s|$)/},
];

// Standalone numeric grade shorthand (e.g. "6", "رياضيات 6", "علوم 3", "9")
const NUM_GRADE_MAP = {
  '1': {id: 'p1', label: 'الأول ابتدائي', stage: 'primary'},
  '2': {id: 'p2', label: 'الثاني ابتدائي', stage: 'primary'},
  '3': {id: 'p3', label: 'الثالث ابتدائي', stage: 'primary'},
  '4': {id: 'p4', label: 'الرابع ابتدائي', stage: 'primary'},
  '5': {id: 'p5', label: 'الخامس ابتدائي', stage: 'primary'},
  '6': {id: 'p6', label: 'السادس ابتدائي', stage: 'primary'},
  '7': {id: 'm1', label: 'الأول متوسط', stage: 'middle'},
  '8': {id: 'm2', label: 'الثاني متوسط', stage: 'middle'},
  '9': {id: 'm3', label: 'الثالث متوسط', stage: 'middle'},
  '10': {id: 's1', label: 'الأول ثانوي', stage: 'secondary'},
  '11': {id: 's2', label: 'الثاني ثانوي', stage: 'secondary'},
  '12': {id: 's3', label: 'الثالث ثانوي', stage: 'secondary'},
};

const SUBJECT_PATTERNS = [
  {id: 'physics', label: 'الفيزياء', re: /(?:^|\s)(?:ال)?فيزيا(?:ء)?(?:\s|$)/},
  {id: 'chemistry', label: 'الكيمياء', re: /(?:^|\s)(?:ال)?كيميا(?:ء)?(?:\s|$)/},
  {id: 'biology', label: 'الأحياء', re: /(?:^|\s)(?:(?:ال)?احيا(?:ء)?|علم\s*البييه)(?:\s|$)/},
  {id: 'math', label: 'الرياضيات', re: /(?:^|\s)(?:ال)?(?:رياضيات|رياضايت|حساب)(?:\s|$)/},
  {id: 'science', label: 'العلوم', re: /(?:^|\s)(?:ال)?علوم(?:\s|$)/},
  {id: 'english', label: 'اللغة الإنجليزية', re: /(?:^|\s)(?:(?:ال)?(?:انجليزي|انقليزي|انكليزي|انجليزيه|انقليزيه)|english|e|step|ستيب)(?:\s|$)/},
  {id: 'reading', label: 'لغتي / القراءة', re: /(?:^|\s)(?:لغتي|(?:ال)?قراءه|(?:ال)?عربي|(?:ال)?عربيه|(?:ال)?كفايات)(?:\s|$)/},
  {id: 'islamic', label: 'الدراسات الإسلامية', re: /(?:^|\s)(?:(?:ال)?اسلامي(?:ه)?|(?:ال)?فقه|(?:ال)?توحيد|(?:ال)?حديث|(?:ال)?تفسير|(?:ال)?قران)(?:\s|$)/},
  {id: 'social', label: 'الدراسات الاجتماعية', re: /(?:^|\s)(?:(?:ال)?اجتماعيات|(?:ال)?اجتماعيه|(?:ال)?وطنيه|(?:ال)?تاريخ|(?:ال)?جغرافيا)(?:\s|$)/},
  {id: 'digital', label: 'المهارات الرقمية', re: /(?:^|\s)(?:(?:ال)?رقميه|(?:ال)?حاسب|(?:ال)?تقنيه)(?:\s|$)/},
  {id: 'critical', label: 'التفكير الناقد', re: /(?:^|\s)(?:(?:ال)?تفكير\s*(?:ال)?ناقد|(?:ال)?ناقد)(?:\s|$)/},
  {id: 'business', label: 'إدارة الأعمال والقانون', re: /(?:^|\s)(?:اداره\s*(?:ال)?اعمال|(?:ال)?قانون|(?:ال)?اقتصاد)(?:\s|$)/},
];

export function extractSearchIntent(rawQuery) {
  const norm = normArSearch(rawQuery);
  const tokens = tokenizeSearch(rawQuery, {dropGeneric: false});

  let gradeId = null;
  let gradeLabel = null;
  let stageId = null;
  let stageLabel = null;
  for (const gp of GRADE_PATTERNS) {
    if (gp.re.test(norm)) {
      gradeId = gp.id;
      gradeLabel = gp.label;
      stageId = gp.stage;
      break;
    }
  }
  if (!gradeId) {
    // Check standalone grade digit (only if not prefixed by ف1/ف2/ف3)
    const cleanForNum = norm.replace(/(?:^|\s)ف\s*[123](?:\s|$)/g, ' ');
    const numTok = cleanForNum.split(' ').find(t => Object.hasOwn(NUM_GRADE_MAP, t));
    if (numTok && !/(?:^|\s)(?:سوال|اسيله|دقيقه|درجه|نماذج|نموذج|فتره|فصل|وحده)\s*$/.test(cleanForNum.split(numTok)[0] || '')) {
      const hit = NUM_GRADE_MAP[numTok];
      gradeId = hit.id;
      gradeLabel = hit.label;
      stageId = hit.stage;
    }
  }
  if (!stageId) {
    if (/(?:^|\s)(?:ال)?ابتدايي(?:ه)?(?:\s|$)/.test(norm)) { stageId = 'primary'; stageLabel = 'المرحلة الابتدائية'; }
    else if (/(?:^|\s)(?:ال)?متوسط(?:ه)?(?:\s|$)/.test(norm)) { stageId = 'middle'; stageLabel = 'المرحلة المتوسطة'; }
    else if (/(?:^|\s)(?:(?:ال)?ثانوي(?:ه)?|(?:ال)?مسارات)(?:\s|$)/.test(norm)) { stageId = 'secondary'; stageLabel = 'المرحلة الثانوية'; }
  }

  let subjectId = null;
  let subjectLabel = null;
  for (const sp of SUBJECT_PATTERNS) {
    if (sp.re.test(norm)) {
      subjectId = sp.id;
      subjectLabel = sp.label;
      break;
    }
  }

  let examType = null;
  let term = null;
  let termLabel = null;
  if (/(?:^|\s)نافس(?:\s|$)/.test(norm)) { examType = 'nafes'; }
  else if (/(?:^|\s)(?:(?:ال)?قدرات|(?:ال)?كمي|(?:ال)?لفظي)(?:\s|$)/.test(norm)) { examType = 'qudrat'; }
  else if (/(?:^|\s)(?:ال)?تحصيلي(?:\s|$)/.test(norm)) { examType = 'tahsili'; }
  else if (/(?:^|\s)(?:step|ستيب)(?:\s|$)/.test(norm)) { examType = 'step'; }
  else if (/(?:^|\s)(?:(?:ال)?رخصه|(?:ال)?مهنيه|(?:ال)?تربوي)(?:\s|$)/.test(norm)) { examType = 'license'; }
  else if (/(?:^|\s)(?:(?:ال)?موهبه|(?:ال)?موهوبين)(?:\s|$)/.test(norm)) { examType = 'mawhiba'; }
  else if (/(?:^|\s)(?:ال)?نهايي(?:ه)?(?:\s|$)/.test(norm)) { examType = 'final'; termLabel = 'نهائي'; }
  else if (/(?:^|\s)(?:ال)?مركزي(?:ه)?(?:\s|$)/.test(norm)) { examType = 'central'; termLabel = 'مركزي'; }
  else if (/(?:^|\s)(?:(?:ال)?تشخيصي(?:ه)?|(?:ال)?فاقد|(?:ال)?تاسيس(?:ي)?)(?:\s|$)/.test(norm)) { examType = 'diagnostic'; }
  else if (/(?:^|\s)(?:(?:ال)?فتري(?:ه)?|(?:ال)?نصفي)(?:\s|$)/.test(norm)) { examType = 'midterm'; }

  if (/(?:^|\s)(?:(?:ال)?فتره\s*(?:ال)?اولي|(?:ال)?فصل\s*(?:ال)?اول|ف\s*1|ف1)(?:\s|$)/.test(norm)) { term = 1; termLabel = 'الفترة الأولى'; }
  else if (/(?:^|\s)(?:(?:ال)?فتره\s*(?:ال)?ثانيه|(?:ال)?فصل\s*(?:ال)?ثاني|ف\s*2|ف2)(?:\s|$)/.test(norm)) { term = 2; termLabel = 'الفترة الثانية'; }

  let kind = null;
  if (/جدول\s*(?:ال)?مواصفات|مواصفات|بلوم/.test(norm)) kind = 'مواصفات';
  else if (/شهاده|شهادات|تكريم|شكر\s*وتقدير/.test(norm)) kind = 'شهادات';
  else if (/خطه|خطط|علاجي|علاجيه|دعم\s*علاجي/.test(norm)) kind = 'خطة';
  else if (/ورقه\s*عمل|اوراق\s*عمل|واجب/.test(norm)) kind = 'ورقة عمل';
  else if (/omr|تظليل|تصحيح\s*الي|كاميرا/.test(norm)) kind = 'تصحيح';
  else if (/تميز|تقويم\s*ذاتي|قياده\s*مدرسيه|حوكمة|حوكمه/.test(norm)) kind = 'حوكمة';
  else if (/مبادره|مبادرات|لغز|مخطوطه|ترشيد|مياه/.test(norm)) kind = 'مبادرة';
  else if (/تقرير|تقارير|شاهد|شواهد|اداء\s*وظيفي/.test(norm)) kind = 'تقرير';
  else if (/جلسه|جلسات|مباشر|مباشره|حيه|سبوره/.test(norm)) kind = 'جلسة';
  else if (/نور|كشف|forms|فورمز|تحليل/.test(norm)) kind = 'تحليل';
  else if (/مختبر|كلمات|اصوات|حروف|نطق/.test(norm)) kind = 'مختبر';
  else if (/اختبار|نهايي|فتري|مركزي|قدرات|تحصيلي|رخصه|step|موهبه|نافس/.test(norm)) kind = 'اختبار';

  return {
    norm,
    tokens,
    gradeId,
    gradeLabel,
    stageId,
    stageLabel,
    subjectId,
    subjectLabel,
    examType,
    term,
    termLabel,
    kind,
  };
}

// ---------- Complete 22-Tool Directory for Unified Search ----------
export const WISAA_TOOLS_CATALOG = Object.freeze([
  {id: 'nafes', title: 'مسار نافس التدريبي داخل وِساع (الثالث والسادس الابتدائي والثالث المتوسط)', kind: 'اختبار', subject: 'الرياضيات', examType: 'nafes', sourceAr: 'تدريب نافس داخل وِساع', href: '/wisaa/category/nafes', kw: 'نافس تدريبات وطنية رياضيات علوم قراءة ثالث سادس ثالث متوسط'},
  {id: 'create', title: 'معالج إنشاء الاختبارات وأوراق العمل السعودية (٢٥ نوع سؤال · ٤ نماذج)', kind: 'ورقة عمل', subject: null, sourceAr: 'الإنشاء والتصميم — وِساع', href: '/wisaa/create', kw: 'انشاء اختبار ورقة عمل واجب A4 Word معالج ترويسة سعودية نماذج'},
  {id: 'browse', title: 'تصفّح المنهج السعودي عبر الصفوف الـ ١٢ والمسارات الثانوية', kind: 'اختبار', subject: null, sourceAr: 'تصفح المنهج — وِساع', href: '/wisaa/browse', kw: 'المنهج الصفوف ابتدائي متوسط ثانوي مسارات نماذج بنك'},
  {id: 'qiyas', title: 'اختبارات قياس: القدرات العامة، التحصيلي، STEP، الرخصة المهنية، وموهبة', kind: 'اختبار', subject: null, sourceAr: 'مسار قياس — وِساع', href: '/wisaa/category/qiyas', kw: 'قياس قدرات كمي لفظي تحصيلي علمي ادبي step ستيب رخصة مهنية موهبة'},
  {id: 'finals', title: 'الاختبارات النهائية والفترية والتشخيصية عبر الصفوف الـ ١٢', kind: 'اختبار', subject: null, term: 'نهائي', sourceAr: 'بنك وِساع التدريبي الأصلي', href: '/wisaa/category/finals', kw: 'نهائي فتري نصفي ف1 ف2 الفترة الأولى الفترة الثانية تشخيصي فاقد'},
  {id: 'central', title: 'النماذج المركزية واختبارات التأسيس والفاقد التعليمي', kind: 'اختبار', subject: null, term: 'مركزي', sourceAr: 'النماذج المركزية — وِساع', href: '/wisaa/category/central', kw: 'مركزي مركزية تأسيس فاقد تعليمي تشخيصي'},
  {id: 'blueprint', title: 'مُنشئ جدول المواصفات السعودي (توزيع الأوزان النسبية وبلوم وتصدير Word)', kind: 'مواصفات', subject: null, sourceAr: 'أدوات المعلم — جدول المواصفات', href: '/wisaa/blueprint', kw: 'جدول المواصفات مواصفات بلوم اوزان نسبية حصص تذكر فهم تطبيق تحليل'},
  {id: 'builder', title: 'مُجمّع الاختبارات الذكي من بنك وِساع (تجميع حسب الوحدات · ٤ نماذج + OMR)', kind: 'اختبار', subject: null, sourceAr: 'أدوات المعلم — مُجمّع الاختبارات', href: '/wisaa/builder', kw: 'مجمع اختبارات تجميع وحدات بنك ذكي نماذج omr'},
  {id: 'studio', title: 'استوديو الاختبارات وبناء ٤ نماذج متكافئة وتصدير Word وMicrosoft Forms', kind: 'ورقة عمل', subject: null, sourceAr: 'استوديو الاختبارات', href: '/wisaa/studio', kw: 'استوديو لصق اسئلة نماذج متكافئة forms فورمز ورقة عمل واجب'},
  {id: 'grading', title: 'التصحيح بالتظليل OMR بالكاميرا (حتى ٦٠ خانة) ودمج الأسئلة المقالية', kind: 'تصحيح', subject: null, sourceAr: 'التصحيح والجلسات — وِساع', href: '/wisaa/grading', kw: 'تصحيح omr تظليل كاميرا ورقة اجابة مسح قراءة الي مقالي'},
  {id: 'analytics', title: 'تحليل كشف «نور» وForms وبناء الخطط العلاجية وكراسات الدعم والشهادات', kind: 'خطة', subject: null, sourceAr: 'النتائج والخطط العلاجية', href: '/wisaa/analytics', kw: 'نور كشف نور forms تحليل نتائج خطة علاجية دعم علاجي فاقد كراسة طالب شهادات'},
  {id: 'certs', title: 'استوديو شهادات الشكر والتفوّق (٤ ثيمات ملكية وتصدير PDF وWord وZIP)', kind: 'شهادات', subject: null, sourceAr: 'النتائج والشهادات — وِساع', href: '/wisaa/analytics', kw: 'شهادات شهادة شكر تقدير تفوق تكريم طلاب طالبات pdf word zip'},
  {id: 'live', title: 'الجلسات الصفية الحية وشاشة السبورة وبطاقات الإجابة بالكاميرا', kind: 'جلسة', subject: null, sourceAr: 'الجلسات الصفية الحية', href: '/wisaa/live/host', kw: 'جلسة صفية حية مباشرة سبورة رمز دخول بطاقات كاميرا تفاعلي'},
  {id: 'reports', title: 'استوديو التقارير والشواهد الموثّقة والاعتماد المدرسي الداخلي', kind: 'تقرير', subject: null, sourceAr: 'استوديو التقارير والشواهد', href: '/wisaa/reports', kw: 'تقرير تقارير شواهد شاهد مبادرة نشاط اعتماد داخلي توثيق'},
  {id: 'school', title: 'لوحة القيادة المدرسية وحزمة شواهد التقويم الذاتي «تميّز» وجاهزية «نافس»', kind: 'حوكمة', subject: null, sourceAr: 'القيادة المدرسية والحوكمة', href: '/wisaa/school', kw: 'تميز تميّز تقويم ذاتي مدرسة مدير قيادة مدرسية حوكمة ترحيل فصلي نافس'},
  {id: 'initiatives', title: 'المبادرات التفاعلية بالصوت والأثر البصري (لغز المخطوطة + ترشيد المياه)', kind: 'مبادرة', subject: 'لغتي / القراءة', sourceAr: 'المبادرات التفاعلية — وِساع', href: '/wisaa/initiatives', kw: 'مبادرة مبادرات تفاعلية لغز المخطوطة الضائعة ترشيد المياه صوت قصص'},
  {id: 'wordlab', title: 'مختبر الكلمات واللغة الإنجليزية: الحروف والأصوات و١٦ وحدة منهجية', kind: 'مختبر', subject: 'اللغة الإنجليزية', sourceAr: 'مختبر الكلمات (محتوى أصلي)', href: '/wisaa/language-lab', kw: 'مختبر الكلمات انجليزي انقليزي english حروف اصوات مفردات نطق بطاقات'},
  {id: 'teacher-tools', title: 'سجلات المعلم وملف شواهد الأداء الوظيفي ومحلّل جدول مدرستي', kind: 'تقرير', subject: null, sourceAr: 'سجلات المعلم', href: '/wisaa/teacher-tools', kw: 'سجلات المعلم اداء وظيفي ملف انجاز تحضير جدول مدرستي حضور سلوك'},
  {id: 'teachers', title: 'نماذج المعلمين ومشاركات مجتمع وِساع التعليمية', kind: 'اختبار', subject: null, sourceAr: 'مجتمع المعلمين — وِساع', href: '/wisaa/teachers', kw: 'نماذج المعلمين مجتمع مشاركات معلمين نسخ'},
  {id: 'library', title: 'مكتبتي الشخصية والمدرسية والنماذج المحفوظة وسجل الإنجاز', kind: 'اختبار', subject: null, sourceAr: 'مكتبتي — وِساع', href: '/wisaa/library', kw: 'مكتبتي محفوظاتي سجل التدريب مفضلة'},
  {id: 'student', title: 'مساحة الطالب للتدريب اليومي والاختبارات والكتابة الإبداعية', kind: 'اختبار', subject: null, sourceAr: 'مساحة الطالب — وِساع', href: '/wisaa/student', kw: 'مساحة الطالب تدريب يومي مدرب كتابة نقاط xp'},
  {id: 'family', title: 'بوابة متابعة الأسرة وولي الأمر (ملخص الإتقان والخطط العلاجية)', kind: 'تقرير', subject: null, sourceAr: 'بوابة الأسرة — وِساع', href: '/wisaa/family', kw: 'اسرة ولي امر متابعة ابناء ملخص واتساب'},
]);

// ---------- Lazy In-Memory Runtime Search Index ----------
let INDEX = null;

function buildIndex() {
  if (INDEX) return INDEX;
  const vocab = new Map(); // normWord -> displayWord
  const addVocab = (rawText) => {
    const clean = String(rawText || '').trim();
    if (!clean) return;
    const rawParts = clean.split(/[\s،,·—\-/|()]+/).filter(Boolean);
    for (const p of rawParts) {
      const n = normArSearch(p);
      if (n.length >= 3 && !/^\d+$/.test(n) && !PURE_STOPWORDS.has(n) && !vocab.has(n)) {
        vocab.set(n, p.replace(/[^\p{L}\p{N}]/gu, ''));
      }
      const st = stemArToken(n);
      if (st.length >= 3 && !vocab.has(st)) {
        vocab.set(st, p.replace(/[^\p{L}\p{N}]/gu, ''));
      }
    }
  };

  // Seed core Saudi curriculum terms into vocab first for high-precision "didYouMean"
  for (const s of SUBJECTS) addVocab(s.ar + ' ' + s.short);
  for (const g of GRADES) addVocab(g.ar);
  for (const st of STAGES) addVocab(st.full + ' ' + st.ar);
  for (const et of EXAM_TYPES) addVocab(et.full + ' ' + et.ar);
  for (const t of WISAA_TOOLS_CATALOG) addVocab(t.title + ' ' + t.kw);

  const modelEntries = MODELS.map(m => {
    const titleNorm = normArSearch(m.title);
    const unitNorm = normArSearch(m.unitAr);
    const metaText = [
      m.title, m.unitAr, m.gradeAr, m.subjectAr, TERM_AR[m.term],
      EXAM_TYPE_AR[m.examType], EXAM_TYPE_FULL_AR[m.examType],
      ...(m.skills || []),
      m.subject === 'reading' ? 'لغتي العربية قراءة كفايات' : '',
      m.subject === 'english' ? 'انجليزي انقليزي english مفردات' : '',
      m.track === 'nafes' || m.examType === 'nafes' ? 'نافس تدريب نافس' : '',
      m.track === 'qudrat' ? 'قدرات قياس كمي لفظي' : '',
      m.track === 'tahsili' ? 'تحصيلي قياس علمي ادبي' : '',
      m.track === 'step' ? 'ستيب step قياس انجليزي' : '',
      m.track === 'professional-license' ? 'رخصة مهنية تربوي عام معلمين قياس' : '',
      m.track === 'central-exams' ? 'مركزي مركزية' : '',
      m.track === 'mawhiba' ? 'موهبة موهوبين استدلال' : '',
      m.track === 'foundational' ? 'فاقد تأسيس تاسيسي تشخيصي' : '',
    ].filter(Boolean).join(' ');
    const metaNorm = normArSearch(metaText);
    const metaWords = new Set(metaNorm.split(' ').filter(Boolean));
    const metaStems = new Set([...metaWords].map(stemArToken));

    // Index question stems (runtime only — zero extra bundle bytes!)
    const stemParts = [];
    for (const itemId of (m.items || [])) {
      const it = fullItem(itemId, m);
      if (it?.q) stemParts.push(it.q);
      if (it?.s) stemParts.push(it.s);
    }
    const stemsNorm = normArSearch(stemParts.join(' '));
    const stemWords = new Set(stemsNorm.split(' ').filter(w => w.length >= 2));
    const stemStems = new Set([...stemWords].map(stemArToken));

    addVocab(m.title);
    addVocab(m.unitAr);
    for (const sk of (m.skills || [])) addVocab(sk);

    return {
      m,
      titleNorm,
      unitNorm,
      metaNorm,
      metaWords,
      metaStems,
      stemsNorm,
      stemWords,
      stemStems,
    };
  });

  const toolEntries = WISAA_TOOLS_CATALOG.map(t => {
    const titleNorm = normArSearch(t.title);
    const hayNorm = normArSearch([t.title, t.kind, t.subject, t.term, t.sourceAr, t.kw].filter(Boolean).join(' '));
    const words = new Set(hayNorm.split(' ').filter(Boolean));
    const stems = new Set([...words].map(stemArToken));
    return {t, titleNorm, hayNorm, words, stems};
  });

  const initiativeEntries = FLAGSHIP_INITIATIVES.map(it => {
    const coreNorm = normArSearch([it.titleAr, it.subtitleAr, it.subjectAr, it.skillAr, 'مبادره مبادرات تفاعليه'].filter(Boolean).join(' '));
    const coreWords = new Set(coreNorm.split(' ').filter(Boolean));
    const coreStems = new Set([...coreWords].map(stemArToken));
    addVocab(it.titleAr);
    return {
      id: it.id,
      slug: it.slug,
      title: it.titleAr,
      subtitle: it.subtitleAr,
      subjectAr: it.subjectAr,
      gradeAr: it.gradeAr,
      href: '/wisaa/initiative/' + encodeURIComponent(it.slug),
      coreNorm,
      coreWords,
      coreStems,
    };
  });

  const wordTopicEntries = WORD_TOPICS.map(wt => {
    const hayNorm = normArSearch([wt.ar, wt.id, 'مختبر الكلمات مفردات انجليزي انقليزي'].join(' '));
    const words = new Set(hayNorm.split(' ').filter(Boolean));
    const stems = new Set([...words].map(stemArToken));
    return {
      id: wt.id,
      title: wt.ar,
      emoji: wt.emoji,
      href: '/wisaa/language-lab/words?topic=' + encodeURIComponent(wt.id),
      hayNorm,
      words,
      stems,
    };
  });

  INDEX = {vocab, vocabKeys: [...vocab.keys()], modelEntries, toolEntries, initiativeEntries, wordTopicEntries};
  return INDEX;
}

/** Short-stem-guarded token match against pre-tokenized word/stem sets + normalized string. */
function tokenMatchesEntry(tok, stem, hayNorm, wordsSet, stemsSet) {
  if (!tok) return false;
  if (wordsSet.has(tok) || stemsSet.has(stem)) return true;
  // Short-stem guard (len <= 3): require whole-word match only so "النص" != "النصفي" and "المد" != "المدى"
  if (stem.length <= 3) {
    return wordsSet.has(stem) || stemsSet.has(tok);
  }
  // Longer tokens (>= 4 chars): allow prefix/substring match inside normalized text
  if (hayNorm.includes(stem) || hayNorm.includes(tok)) return true;
  // Safe query-time-only single-letter proclitic fallback (whole-word ONLY — never substring)
  if (tok.length >= 5 && /^[وفبلك]/.test(tok) && !PROTECTED_PROCLITIC_WORDS.has(tok)) {
    const rest = tok.slice(1);
    if (rest.length >= 4 && !PROCLITIC_BLOCKED_REST.has(rest) && (wordsSet.has(rest) || stemsSet.has(rest))) return true;
  }
  return false;
}

/** Suggests a spelling correction if a token >= 4 chars has a close Damerau-Levenshtein neighbor in vocab. */
function suggestTokenCorrection(tok, idx) {
  if (!tok || tok.length < 4 || /^\d+$/.test(tok)) return null;
  const stem = stemArToken(tok);
  if (idx.vocab.has(tok) || idx.vocab.has(stem)) return null;
  const maxDist = tok.length >= 7 ? 2 : 1;
  let bestKey = null;
  let bestDist = maxDist + 1;
  for (const key of idx.vocabKeys) {
    if (Math.abs(key.length - tok.length) > maxDist && Math.abs(key.length - stem.length) > maxDist) continue;
    const d1 = damerauDistance(tok, key, maxDist);
    const d2 = stem !== tok ? damerauDistance(stem, key, maxDist) : d1;
    const d = Math.min(d1, d2);
    if (d > 0 && d < bestDist) {
      bestDist = d;
      bestKey = key;
      if (d === 1) break;
    }
  }
  return bestKey ? {norm: bestKey, display: idx.vocab.get(bestKey) || bestKey} : null;
}

/**
 * Unified model search over all 326 catalog models (+ 3,086 question stems).
 * Supports filters (stage, grade, subject, examType), pagination (offset/limit),
 * intent boosting, and typo tolerance with "didYouMean".
 */
export function unifiedSearchModels(rawQuery, {stage = '', grade = '', subject = '', examType = '', limit = 20, offset = 0} = {}) {
  const idx = buildIndex();
  const q = String(rawQuery || '').trim();
  const intent = extractSearchIntent(q);

  const effStage = stage && stage !== 'all' ? stage : '';
  const effGrade = grade && grade !== 'all' ? grade : '';
  const effSubject = subject && subject !== 'all' ? subject : '';
  const effExamType = examType && examType !== 'all' ? examType : '';

  const baseEntries = idx.modelEntries.filter(({m}) => {
    if (effStage && effStage !== 'qiyas' && m.stage !== effStage) return false;
    if (effStage === 'qiyas' && m.gradeId) return false;
    if (effGrade && m.gradeId !== effGrade) return false;
    if (effSubject && m.subject !== effSubject) return false;
    if (effExamType && m.examType !== effExamType) return false;
    return true;
  });

  if (!q) {
    const total = baseEntries.length;
    const slice = baseEntries.slice(offset, offset + limit).map(e => e.m);
    return {query: q, total, offset, limit, hasMore: offset + slice.length < total, didYouMean: null, intent, models: slice};
  }

  const tokens = tokenizeSearch(q, {dropGeneric: true});
  const tokenPairs = tokens.map(tok => ({tok, stem: stemArToken(tok)}));

  // Detect typo corrections for tokens that don't directly match any structured intent
  const corrections = [];
  let correctedParts = null;
  for (const tp of tokenPairs) {
    if (/^\d+$/.test(tp.tok)) continue;
    const anyDirect = baseEntries.some(e =>
      tokenMatchesEntry(tp.tok, tp.stem, e.metaNorm, e.metaWords, e.metaStems)
      || tokenMatchesEntry(tp.tok, tp.stem, e.stemsNorm, e.stemWords, e.stemStems)
    );
    if (!anyDirect) {
      const sug = suggestTokenCorrection(tp.tok, idx);
      if (sug) {
        corrections.push({from: tp.tok, toNorm: sug.norm, toDisplay: sug.display});
      }
    }
  }

  let effIntent = intent;
  let searchPairs = tokenPairs;
  let didYouMean = null;
  if (corrections.length) {
    correctedParts = q.split(/\s+/).map(rawWord => {
      const nw = normArSearch(rawWord);
      const c = corrections.find(x => x.from === nw);
      return c ? c.toDisplay : rawWord;
    });
    const correctedStr = correctedParts.join(' ');
    if (normArSearch(correctedStr) !== normArSearch(q)) {
      didYouMean = correctedStr;
      effIntent = extractSearchIntent(correctedStr);
      searchPairs = tokenizeSearch(correctedStr, {dropGeneric: true}).map(tok => ({tok, stem: stemArToken(tok)}));
    }
  }

  // Filter out pure intent tokens (grade digits like "6" or "ف1") from raw stem-token mismatch penalties
  const contentPairs = searchPairs.filter(({tok}) => {
    if (effIntent.gradeId && Object.hasOwn(NUM_GRADE_MAP, tok)) return false;
    if (effIntent.term && /^(?:ف1|ف2|1|2)$/.test(tok)) return false;
    return true;
  });

  const matchesSubjectIntent = (m, subjectId) => (
    m.subject === subjectId
    || (subjectId === 'english' && m.subject === 'step_en')
    || (subjectId === 'math' && m.subject === 'qudrat_quant')
    || (subjectId === 'reading' && m.subject === 'qudrat_verbal')
  );
  const matchesExamTypeIntent = (m, examType) => (
    m.examType === examType
    || m.track === examType
    || (examType === 'license' && m.track === 'professional-license')
    || (examType === 'central' && m.track === 'central-exams')
    || (examType === 'diagnostic' && m.track === 'foundational')
  );

  const scored = [];
  for (const e of baseEntries) {
    const m = e.m;
    let score = 0;
    let matchedCount = 0;
    let metaMatchedCount = 0;

    // Structured Saudi intent matches (exact & authoritative!)
    if (effIntent.gradeId) {
      if (m.gradeId === effIntent.gradeId) score += 28;
      else if (effIntent.stageId && m.stage === effIntent.stageId) score += 4;
      else score -= 10;
    } else if (effIntent.stageId) {
      if (m.stage === effIntent.stageId) score += 16;
    }
    if (effIntent.subjectId) {
      if (matchesSubjectIntent(m, effIntent.subjectId)) score += 26;
      else score -= 8;
    }
    if (effIntent.examType) {
      if (matchesExamTypeIntent(m, effIntent.examType)) score += 24;
      else score -= 6;
    }
    if (effIntent.term && m.term === effIntent.term) score += 12;

    // Token matches across title, unit, metadata, and 3,086 question stems
    for (const {tok, stem} of contentPairs) {
      if (tokenMatchesEntry(tok, stem, e.metaNorm, e.metaWords, e.metaStems)) {
        matchedCount += 1;
        metaMatchedCount += 1;
        score += 10;
        if (e.titleNorm.includes(stem) || e.titleNorm.includes(tok)) score += 6;
        else if (e.unitNorm.includes(stem) || e.unitNorm.includes(tok)) score += 4;
      } else if (tokenMatchesEntry(tok, stem, e.stemsNorm, e.stemWords, e.stemStems)) {
        matchedCount += 1;
        score += 6; // matched inside actual question stem text!
      }
    }

    const hasIntentHit = (effIntent.gradeId && m.gradeId === effIntent.gradeId)
      || (effIntent.stageId && !effIntent.gradeId && m.stage === effIntent.stageId)
      || (effIntent.subjectId && matchesSubjectIntent(m, effIntent.subjectId))
      || (effIntent.examType && matchesExamTypeIntent(m, effIntent.examType))
      || (effIntent.term && m.term === effIntent.term);

    if (score > 0 && (matchedCount > 0 || hasIntentHit)) {
      const allContentMatched = contentPairs.length > 0 && matchedCount === contentPairs.length;
      if (allContentMatched) score += 14;
      scored.push({m, score, matchedCount, metaMatchedCount, allContentMatched, hasIntentHit});
    }
  }

  // Prefer models matching ALL requested structured constraints (e.g. math + grade 6, term 1, qudrat + math)
  const strict = scored.filter(s =>
    (!effIntent.gradeId || s.m.gradeId === effIntent.gradeId)
    && (!effIntent.stageId || effIntent.gradeId || s.m.stage === effIntent.stageId)
    && (!effIntent.subjectId || matchesSubjectIntent(s.m, effIntent.subjectId))
    && (!effIntent.examType || matchesExamTypeIntent(s.m, effIntent.examType))
    && (!effIntent.term || s.m.term === effIntent.term)
  );
  const hasHardConstraint = Boolean(effIntent.gradeId || effIntent.stageId || effIntent.term);
  let pool = strict.length ? strict : (hasHardConstraint ? [] : scored);

  // Precision guard for multi-word free-text queries without structured catalog intent
  const hasStructuredIntent = Boolean(effIntent.gradeId || effIntent.stageId || effIntent.subjectId || effIntent.examType || effIntent.term);
  if (!hasStructuredIntent && contentPairs.length >= 2 && pool.length) {
    const fullMatches = pool.filter(s => s.allContentMatched);
    if (fullMatches.length) {
      pool = fullMatches;
    } else if (effIntent.kind && effIntent.kind !== 'اختبار' && effIntent.kind !== 'ورقة عمل') {
      // Non-exam tool queries (e.g. "خطة علاجية", "جدول المواصفات") must not return unrelated stem hits
      pool = [];
    } else {
      // Drop pure single-token question-stem noise when none of the tokens matched model metadata
      pool = pool.filter(s => s.metaMatchedCount > 0);
    }
  }

  pool.sort((a, b) => b.score - a.score || b.matchedCount - a.matchedCount || a.m.id.localeCompare(b.m.id));

  const total = pool.length;
  const models = pool.slice(offset, offset + limit).map(s => s.m);
  return {
    query: q,
    total,
    offset,
    limit,
    hasMore: offset + models.length < total,
    didYouMean,
    intent: effIntent,
    models,
  };
}

/** Unified search over all 22 Wisaa tools + initiatives + WordLab topics + Arabic intent filters. */
export function unifiedSearchHub(rawQuery) {
  const idx = buildIndex();
  const q = String(rawQuery ?? '').trim().slice(0, 200);
  const intent = extractSearchIntent(q);
  const tokens = tokenizeSearch(q, {dropGeneric: true});
  let pairs = tokens.map(tok => ({tok, stem: stemArToken(tok)}));

  // Typo tolerance on hub query too
  let didYouMean = null;
  let effIntent = intent;
  const corrections = [];
  for (const tp of pairs) {
    if (/^\d+$/.test(tp.tok)) continue;
    const anyHit = idx.toolEntries.some(e => tokenMatchesEntry(tp.tok, tp.stem, e.hayNorm, e.words, e.stems))
      || idx.modelEntries.some(e => tokenMatchesEntry(tp.tok, tp.stem, e.metaNorm, e.metaWords, e.metaStems));
    if (!anyHit) {
      const sug = suggestTokenCorrection(tp.tok, idx);
      if (sug) corrections.push({from: tp.tok, toDisplay: sug.display});
    }
  }
  if (corrections.length) {
    const correctedStr = q.split(/\s+/).map(rawWord => {
      const c = corrections.find(x => x.from === normArSearch(rawWord));
      return c ? c.toDisplay : rawWord;
    }).join(' ');
    if (normArSearch(correctedStr) !== normArSearch(q)) {
      didYouMean = correctedStr;
      effIntent = extractSearchIntent(correctedStr);
      pairs = tokenizeSearch(correctedStr, {dropGeneric: true}).map(tok => ({tok, stem: stemArToken(tok)}));
    }
  }

  const filters = {
    kind: effIntent.kind,
    subject: effIntent.subjectLabel,
    grade: effIntent.gradeLabel || effIntent.stageLabel,
    term: effIntent.termLabel,
  };

  const results = idx.toolEntries.map(e => {
    const item = e.t;
    let score = 0;
    if (effIntent.examType === 'nafes' && item.id === 'nafes') score += 40;
    if (effIntent.examType && ['qudrat', 'tahsili', 'step', 'license', 'mawhiba'].includes(effIntent.examType) && item.id === 'qiyas') score += 32;
    if (effIntent.kind && item.kind === effIntent.kind) score += 18;
    if (effIntent.subjectLabel && item.subject === effIntent.subjectLabel) score += 16;
    if ((effIntent.gradeId || effIntent.stageId) && item.id === 'browse') score += 10;
    if (effIntent.termLabel && item.term === effIntent.termLabel) score += 12;
    for (const {tok, stem} of pairs) {
      if (tokenMatchesEntry(tok, stem, e.hayNorm, e.words, e.stems)) {
        score += e.titleNorm.includes(stem) || e.titleNorm.includes(tok) ? 12 : 7;
      }
    }
    return {...item, score};
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 8);

  const STAGE_GRADE_IGNORE = new Set([
    'ابتدائي', 'ابتدائيه', 'متوسط', 'متوسطه', 'ثانوي', 'ثانويه', 'مسارات',
    'اول', 'اولي', 'ثاني', 'ثانيه', 'ثالث', 'ثالثه', 'رابع', 'رابعه', 'خامس', 'خامسه', 'سادس', 'سادسه',
    'ف1', 'ف2', 'فتره', 'فصل', '1ب', '2ب', '3ب', '4ب', '5ب', '6ب', '1م', '2م', '3م', '1ث', '2ث', '3ث',
  ].map(normArSearch));
  const initContentPairs = pairs.filter(({tok, stem}) =>
    !/^\d+$/.test(tok) && !STAGE_GRADE_IGNORE.has(tok) && !STAGE_GRADE_IGNORE.has(stem)
  );
  const matchedInitiatives = initContentPairs.length
    ? idx.initiativeEntries.filter(it => initContentPairs.every(({tok, stem}) => tokenMatchesEntry(tok, stem, it.coreNorm, it.coreWords, it.coreStems)))
    : [];
  const initiatives = (matchedInitiatives.length ? matchedInitiatives : (effIntent.kind === 'مبادرة' ? idx.initiativeEntries : []))
    .slice(0, 4)
    .map(({id, slug, title, subtitle, subjectAr, gradeAr, href}) => ({id, slug, title, subtitle, subjectAr, gradeAr, href}));

  const wordTopics = idx.wordTopicEntries
    .filter(wt => pairs.some(({tok, stem}) => tokenMatchesEntry(tok, stem, wt.hayNorm, wt.words, wt.stems)))
    .slice(0, 4)
    .map(({id, title, emoji, href}) => ({id, title, emoji, href}));

  return {
    query: q,
    filters,
    didYouMean,
    matchedCount: results.length,
    results,
    initiatives,
    wordTopics,
    noMatchSuggestionAr: results.length || initiatives.length || wordTopics.length
      ? null
      : 'لا يوجد تطابق مباشر بهذا الوصف. جرّب تعديل الكلمات، أو تصفّح المنهج، أو ابدأ نموذجًا جديدًا من «أنشئ نموذجك».',
    contentNoticeAr: filters.term || effIntent.examType === 'final' || effIntent.examType === 'central'
      ? 'النماذج الفصلية والنهائية والمركزية في وِساع نماذج تدريبية أصلية مراجَعة داخليًا — ليست اختبارات رسمية من وزارة التعليم.'
      : null,
  };
}

const MULTI_SYN_ALTS = {
  انقليزي: ['انجليزي', 'انجليزيه', 'english', 'step', 'ستيب'],
  انكليزي: ['انجليزي', 'انجليزيه', 'english', 'step', 'ستيب'],
  انقليزيه: ['انجليزي', 'انجليزيه', 'english', 'step', 'ستيب'],
  انجليزيه: ['انجليزي', 'انجليزيه', 'english', 'step', 'ستيب'],
  انجليزي: ['انجليزي', 'انجليزيه', 'english', 'step', 'ستيب'],
  english: ['english', 'انجليزي', 'انجليزيه', 'step'],
  رياضايت: ['رياضيات'],
  عربي: ['عربي', 'عربيه', 'لغتي', 'قراءه', 'كفايات'],
  عربيه: ['عربي', 'عربيه', 'لغتي', 'قراءه', 'كفايات'],
  ستيب: ['ستيب', 'step'],
  step: ['step', 'ستيب'],
  فيزيا: ['فيزياء', 'فيزيا'],
  كيميا: ['كيمياء', 'كيميا'],
  احيا: ['احياء', 'احيا'],
  ف1: ['ف1', 'فتره اولي', 'فصل اول', 'اولي'],
  ف2: ['ف2', 'فتره ثانيه', 'فصل ثاني', 'ثانيه'],
};

/** Multi-token Arabic normalized matcher for library, review queue, community items, etc. */
export function matchesMultiTokenArabic(haystackText, rawQuery) {
  const tokens = tokenizeSearch(rawQuery, {dropGeneric: true});
  if (!tokens.length) return true;
  const hayNorm = normArSearch(haystackText);
  if (!hayNorm) return false;
  const words = new Set(hayNorm.split(' ').filter(Boolean));
  const stems = new Set([...words].map(stemArToken));
  const hasStageTok = tokens.some(t => {
    const st = stemArToken(t);
    return /^(?:ابتدايي|ابتداييه|متوسط|متوسطه|ثانوي|ثانويه)$/.test(st);
  });
  const matchPhrase = phrase => phrase.split(' ').filter(Boolean).every(p => {
    const ps = stemArToken(p);
    return tokenMatchesEntry(p, ps, hayNorm, words, stems);
  });
  return tokens.every(tok => {
    const stem = stemArToken(tok);
    if (tokenMatchesEntry(tok, stem, hayNorm, words, stems)) return true;
    const alts = MULTI_SYN_ALTS[tok] || MULTI_SYN_ALTS[stem];
    if (alts && alts.some(matchPhrase)) return true;
    if (Object.hasOwn(NUM_GRADE_MAP, tok)) {
      const ordMap = {'1': 'اول', '2': 'ثاني', '3': 'ثالث', '4': 'رابع', '5': 'خامس', '6': 'سادس', '7': 'اول متوسط', '8': 'ثاني متوسط', '9': 'ثالث متوسط', '10': 'اول ثانوي', '11': 'ثاني ثانوي', '12': 'ثالث ثانوي'};
      const ord = ordMap[tok];
      if ((tok === '1' || tok === '2' || tok === '3') && !hasStageTok) {
        return matchPhrase(ord + ' ابتدايي');
      }
      return matchPhrase(ord);
    }
    return false;
  });
}
