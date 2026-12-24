// Unified Arabic/Saudi Search Engine for Wisa'a (وِساع).
// Pure ESM (Cloudflare Workers + Node 22+, zero node:* imports).
// Lazily builds compact in-memory indexes at runtime (0 duplicated catalog JSON in worker.js).
// Supports: full Arabic & Eastern/Persian digit normalization, short-stem-guarded prefix stripping,
// Saudi grade/subject/term/tool synonym expansion, Damerau-Levenshtein typo tolerance + "didYouMean",
// full catalog question-stem search, 22-tool command search, initiatives, and WordLab topics.

import {
  MODELS, STAGES, GRADES, SUBJECTS, EXAM_TYPES, EXAM_TYPE_AR, EXAM_TYPE_FULL_AR, TERM_AR,
  fullItem, modelSummary, sourceLabelFor, normAr,
} from './catalog-lib.mjs';
import {
  DEFAULT_SEMESTER_INDEX, ACTIVE_EDITION, SEMESTER_AR,
  OFFLOADED_V8_EDITION, hasOffloaded1447hPack, isOffloadedEditionActive,
  semesterInfo, semesterMatch, semesterMatchLabel,
} from './catalog-semester.mjs';
import {FLAGSHIP_INITIATIVES} from './initiatives-data.mjs';
import {WORD_TOPICS} from './wordlab-words.mjs';

/** Canonical Arabic + Latin + Arabic/Persian digit normalizer shared across all search surfaces. */
export function normArSearch(input, keepDot = false) {
  return String(input ?? '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/[ىئئی]/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ک/g, 'ك')
    .replace(/[٠-٩۰-۹]/g, ch => String(ch.charCodeAt(0) & 15))
    .replace(keepDot ? /٫/g : /[^\p{L}\p{N}\s]/gu, keepDot ? '.' : ' ')
    .replace(keepDot ? /[^\p{L}\p{N}.\s]/gu : /\s+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const normSet = s => new Set(s.split(' ').map(normArSearch));
const PROTECTED_PROCLITIC_WORDS = normSet('وساع ورقه ورق وطني وطنيه وحده وحدات وزن وزنيه وقت واجب ولي وسائل وسيله واضحه واسعه وقود وصول فيزياء فيزيا فتره فصل فقه فهم فاقد فرز فوري فعاليه فوائد فضاء فكره فقره فقرات لغتي لغه لفظي لغز لوحه لماذا كيمياء كيميا كلمات كلمه كسر كسور كفايات كتاب كتابه كاميرا كمي كشف كواكب كهرباء كهربائي كائنات كتله كثافه كبيره كثيره كامله كيفيه بيئه بوابه بنك بلوم بطاقه بطاقات باقات برمجه بيانات بروتين برامج برهان بدايه بسيطه بذور بناء بياني');
const PROCLITIC_BLOCKED_REST = normSet('ماذا هذا هذه الذي التي سائل عاليه روتين');

/** Prefix stripping with strict short-stem guards (keeps "النص" separate from "النصفي", "المد" from "المدى"). */
export function stemArToken(rawTok) {
  const t = normArSearch(rawTok);
  if (!t || t.length <= 3 || /^\d+$/.test(t)) return t;
  if (/^[وبفك]ال/.test(t) && t.length >= 6) return t.slice(3);
  if (t.startsWith('لل') && t.length >= 5) return t.slice(2);
  if (t.startsWith('ال') && t.length >= 4) return t.slice(2);
  return t;
}

const PURE_STOPWORDS = normSet('في من الي علي عن مع او و هل ما هذا هذه الصف صف ماده اسئله سؤال الاسئله');
const SOFT_GENERIC_STOP = normSet('اختبار اختبارات نموذج نماذج تدريب تدريبات');

/** Tokenizes query keeping single-digit grades (1..9, 10..12) and meaningful tokens. */
export function tokenizeSearch(q, {dropGeneric = true} = {}) {
  const raw = normArSearch(q).split(' ').filter(Boolean);
  const filtered = raw.filter(t => !PURE_STOPWORDS.has(t));
  const specific = dropGeneric ? filtered.filter(t => !SOFT_GENERIC_STOP.has(t)) : filtered;
  return [...new Set((specific.length ? specific : filtered).filter(t => /^\d+$/.test(t) || t.length >= 2 || t === 'e'))];
}
const toPairs = s => tokenizeSearch(s, {dropGeneric: true}).map(tok => ({tok, stem: stemArToken(tok)}));

/** Damerau-Levenshtein distance with early cutoff (maxDist = 1 or 2). */
export function damerauDistance(a, b, maxDist = 2) {
  if (a === b) return 0;
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  if (!la || !lb) return la || lb;
  let pp = null, p = Array.from({length: lb + 1}, (_, j) => j), c = new Array(lb + 1);
  for (let i = 1; i <= la; i++) {
    c[0] = i;
    let rowMin = i, ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      const cb = b.charCodeAt(j - 1);
      let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (ca === cb ? 0 : 1));
      if (i > 1 && j > 1 && pp && ca === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === cb) v = Math.min(v, pp[j - 2] + 1);
      if ((c[j] = v) < rowMin) rowMin = v;
    }
    if (rowMin > maxDist) return maxDist + 1;
    pp = p; p = c; c = new Array(lb + 1);
  }
  return p[lb];
}

// ---------- Saudi Grade / Subject / Term / ExamType / Tool Intent Extraction ----------
const rx = (p, f = '') => new RegExp('(?:^|\\s)و?' + p.replace(/#/g, '(?:ال)?') + '(?=\\s|$)', f);
const pats = s => s.split(';').map(x => { const i = x.indexOf(':'); return [x.slice(0, i), rx(x.slice(i + 1), 'g')]; });
const hasRe = (s, re) => s.search(re) >= 0;

const ORD_RE = ['', 'اولي?', 'ثانيه?', 'ثالثه?', 'رابعه?', 'خامسه?', 'سادسه?'];
const STG_RE = {primary: ['ابتداييه?', 'ب'], middle: ['متوسطه?', 'م'], secondary: ['ثانويه?', 'ث']};
const GRADE_PATTERNS = GRADES.map((g, i) => {
  const ord = `#${ORD_RE[g.n]}`, [st, abbr] = STG_RE[g.stage];
  const bare = g.stage === 'primary' && g.n >= 4 ? `|${ord}` : '';
  return {id: g.id, label: g.ar, stage: g.stage, re: rx(`(?:(?:${ord}|${g.n})\\s*#${st}${bare}|${g.n}\\s*${abbr}|#صف\\s*${i + 1})`)};
});
const NUM_GRADE_MAP = Object.fromEntries(GRADES.map((g, i) => [String(i + 1), {id: g.id, label: g.ar, stage: g.stage}]));

const SUBJ_LBL = {reading: 'لغتي / القراءة', social: 'الدراسات الاجتماعية', digital: 'المهارات الرقمية'};
const SUBJECT_PATTERNS = pats(
  'physics:#فيزياء?;chemistry:#كيمياء?;biology:(?:#احياء?|علم\\s*البييه);math:#(?:رياضيات|رياضايت|حساب);science:#علوم;' +
  'english:(?:#ان[جقك]ليزيه?|english|e|step|ستيب);reading:(?:لغتي|#(?:قراءه|عربيه?|كفايات(?!\\s*(?:#لغه\\s*)?#ان[جقك]ليزيه?)));' +
  'islamic:#(?:اسلاميه?|فقه|توحيد|حديث|تفسير|قران);social:#(?:اجتماعي(?:ات|ه)|وطنيه|تاريخ|جغرافيا);' +
  'digital:#(?:رقميه|حاسب|تقنيه);critical:(?:#تفكير\\s*)?#ناقد;business:(?:اداره\\s*#اعمال|#(?:قانون|اقتصاد))'
).map(([id, re]) => ({id, label: SUBJ_LBL[id] || SUBJECTS.find(s => s.id === id)?.ar || id, re}));

const TRACK_PATS = pats('general:#مسار\\s*#عام;health_life:(?:#مسار\\s*)?#صحه\\s*و#حياه;engineering_cs:(?:#مسار\\s*)?علوم\\s*#حاسب(?:\\s*و#هندسه)?;business:#مسار\\s*(?:اداره\\s*)?#اعمال;sharia:#مسار\\s*#شرعي');
const EXAM_TYPE_PATS = pats('nafes:نافس;qudrat:#(?:قدرات|كمي|لفظي);tahsili:#تحصيلي;step:(?:step|ستيب);license:#(?:رخصه|مهنيه|تربوي);mawhiba:#(?:موهبه|موهوبين);final:#(?:نهايي|ختامي)ه?;central:#مركزيه?;diagnostic:#(?:تشخيصيه?|فاقد|تاسيسي?|قبلي);midterm:(?:#(?:فتريه?|نصفي)|(?:منتصف|نصف)\\s*#فصل);quiz:#قصيره?;unit:(?:اختبار|نموذج)\\s*#وحده');
const ROUND_PATS = pats('first_round:#دور\\s*#(?:اول|1);second_round:#دور\\s*#(?:ثاني?|2);makeup:#(?:بديل|غايب|غايبين);improvement:#تحسين');
const DELIVERY_PATS = pats('listening:#استماع;oral:#(?:شفهي|شفوي|تلاوه);practical:#(?:عملي|مختبر);electronic:#(?:الكتروني|فورمز|forms);paper:#ورقيه?');
const KIND_PATS = 'مواصفات:مواصفات|بلوم;شهادات:شهاده|شهادات|تكريم|شكر\\s*وتقدير;خطة:خطه|خطط|علاجيه?;ورقة عمل:ورقه\\s*عمل|اوراق\\s*عمل|واجب;تصحيح:omr|تظليل|تصحيح\\s*الي|كاميرا;حوكمة:تميز|تقويم\\s*ذاتي|قياده\\s*مدرسيه|حوكمه;مبادرة:مبادره|مبادرات|لغز|مخطوطه|ترشيد|مياه;تقرير:تقرير|تقارير|شاهد|شواهد|اداء\\s*وظيفي;جلسة:جلسه|جلسات|مباشره?|حيه|سبوره;تحليل:نور|كشف|forms|فورمز|تحليل;مختبر:مختبر|كلمات|اصوات|حروف|نطق'
  .split(';').map(x => { const i = x.indexOf(':'); return [x.slice(0, i), new RegExp(x.slice(i + 1))]; });

const U_P = 'درجه|درجات|نقطه|نقاط', U_Q = 'سوالا?|اسيله|فقره|فقرات|بند|بنود', U_V = 'نماذج|نموذج|نسخه?', U_T = 'دقيقه|دقايق|ساعه', U_S = 'فصل|فتره|دور|وحده|ترم', NUM = '(\\d+(?:\\.\\d+)?)';
const RE_SEM = rx('(?:(?:#فصل(?:\\s*#دراسي)?|#ترم)\\s*#(اولي?|ثاني?ه?|ثالثه?|[123])|ف\\s*([123]))', 'g');
const RE_PER = rx('#فتره\\s*#(اولي?|ثانيه?|ثالثه?|[123])', 'g');
const RE_ED = rx('(?:(?:#(?:طبعه|منهج|نسخه|اصدار)|ل?#(?:عام|سنه))\\s*(14\\d\\d|20\\d\\d)(?:\\s*[هم])?|(14[45]\\d)\\s*ه|(144[5-9]|145\\d))', 'g');
const RE_PRE_NUM = rx(`(?:من|#(?:${U_S}|نموذج|نسخه))\\s*\\d+`, 'g');
const K_ANS = 'اجاب(?:ه|ات)', K_ACT = '(?:ارفاق|تضمين|اضافه|وضع|اظهار)', K_N = 'ب?(?:دون|غير)|بلا';
const K_MOD = `(?:نموذج|مفتاح|دليل)\\s+#(?:${K_ANS}|حل(?:ول)?|تصحيح)`;
const K_ROOT = `${K_MOD}|مفتاح|مفاتيح|حل(?:ول)?|${K_ANS}(?:\\s+#نموذجيه)?`;
const K_V = '(?:ا?ب(?:ي|غي)|اريد|تحط|تضع|تضيف?|ترفق|تدرج|تظهر|فيه?|معه?)';
const K_NO_CHEM = '(?!\\s+(?:ال|حمض|قاعد|ملح|سكر|مايي|مشبع|مخفف|غير))';
const RE_NO_KEY = rx(`(?:(?:(?:من\\s+)?(?:${K_N})(?:\\s+(?:شامل|مرفق))?|عدم|(?:لا\\s+|ما\\s*)${K_V}(?:\\s+لي)?|(?:مو|مش)(?:\\s+مع)?|لا(?!\\s+حل\\s+له))(?:\\s+${K_ACT})?\\s+(?:ال|لل|بال)?(?:${K_ROOT})|(?:غير|مو|مش|ليست?)\\s+محلوله?)`, 'g');
const RE_NO_KEY_PRO = rx('(?:او\\s+)?(?:بدونه?ا?|من\\s+دونه?ا?)');
const RE_KEY = rx(`(?:(?:معه?ا?|شامل|مرفق(?:\\s+معه?ا?)?|متضمن|اضف|ارفق|حط)(?:\\s+${K_ACT})?\\s+(?:ال|لل|بال)?(?:${K_ROOT})|بال(?:${K_ROOT})|ب?#${K_MOD}|(?:اختبار|نموذج|نسخه|ورقه(?:\\s+عمل)?|اسيله)\\s+محلوله?${K_NO_CHEM})`, 'g');
const RE_FILLER = rx('(?:ابي|ابغي|اريد|اعد|جهز|لي)', 'g');

const RE_Q1 = rx(`(?:ب?${NUM}\\s*(?:${U_Q})|ب?(?:عدد|مجموع)\\s*#(?:اسيله|فقرات|بنود)\\s*${NUM})`, 'g');
const RE_P1 = rx(`ب?${NUM}\\s*(?:${U_P})(?:\\s*ونصف?)?`, 'g');
const RE_P2 = rx(`(?:(?:من(?:\\s*اصل)?|علي[ها]?|ب?#(?:درج(?:ه|تها?|ات)|مجموعه?ا?|اجمالي|قيمه)(?:\\s*#(?:كليه|نهاييه|اختبار|درجات|نقاط))?)\\s+|ب\\s*)${NUM}(?!\\s*(?:${U_Q}|${U_V}|${U_T}|${U_S}|الي|حتي|[بمثه]))`, 'g');
const RE_V1 = rx(`ب?${NUM}\\s*(?:${U_V})`, 'g'), RE_TIME = rx(`ب?${NUM}\\s*(?:${U_T})`, 'g');
const NUM_RES = [RE_SEM, RE_ED, RE_Q1, RE_P1, RE_P2, RE_V1, RE_TIME, RE_PRE_NUM];

const AR_U = {واحد: 1, احد: 1, احدي: 1, ثلاث: 3, اربع: 4, خمس: 5, ست: 6, سبع: 7, ثمان: 8, ثماني: 8, تسع: 9};
const AR_TA = {حد: 1, هد: 1, حدا: 1, ثن: 2, ثلث: 3, ثل: 3, س: 6, ثمن: 8};
function arWordsToDigits(s) {
  const n = w => w.replace('تلات', 'ثلاث').replace(/^ت(?=[لمن])/, 'ث').replace(/ه$/, '');
  const u = w => (/^(?:ا?ثن|ا?[ثت]نت)[يا]ن$|^اثنت?[يا]$/.test(w) ? 2 : AR_U[n(w)] || 0);
  const tv = w => (/[يو]ن$/.test(w) ? (k => (k === 'عشر' ? 20 : AR_U[k] >= 3 ? AR_U[k] * 10 : 0))(n(w.slice(0, -2))) : 0);
  const p1 = (a, i, w) => {
    let h = /^ما?يت[يا]ن$/.test(w) ? 200 : 0, j = i + 1, m, v;
    if (!h && (m = /^(.*?)ما?يه$/.exec(w))) h = !m[1] ? 100 : (v = u(m[1])) >= 3 ? v * 100 : 0;
    else if (!h && /^ما?يه$/.test(a[j] || '') && (v = u(w)) >= 3) { h = v * 100; j++; }
    if (h) return (m = a[j]?.startsWith('و') ? p1(a, j, a[j].slice(1)) : 0) && m.v < 100 ? {v: h + m.v, e: m.e} : {v: h, e: j};
    if ((m = /^(.+?)(?:[تط]?(?:عش|اشر)|طش)$/.exec(w)) && (v = u(m[1]) || AR_TA[n(m[1].replace(/^ا/, ''))])) return {v: 10 + v, e: j};
    if ((v = tv(w))) return {v, e: j};
    if (n(w) === 'عشر') return {v: 10, e: j};
    if (!(v = u(w))) return null;
    if (a[j] && n(a[j]) === 'عشر') return {v: 10 + v, e: j + 1};
    if (a[j]?.startsWith('و') && (m = tv(a[j].slice(1)))) return {v: v + m, e: j + 1};
    return /^(?:احدي?|اثنت?[يا])$/.test(w) ? null : {v, e: j};
  };
  const a = s ? s.replace(/(^|\s)و\s+/g, '$1و').split(' ') : [], o = [];
  for (let i = 0; i < a.length; ) {
    let t = a[i], r = p1(a, i, t), p = '';
    if (!r && (t[0] === 'و' || t[0] === 'ب')) { p = t.startsWith('وب') ? 'وب' : t[0]; r = p1(a, i, t.slice(p.length)); }
    if (r) { o.push(p + r.v); i = r.e; } else { o.push(t); i++; }
  }
  return o.join(' ')
    .replace(/(^|\s)(و?ب?)(?:(سوال|نموذج)|(فقر|درج|نقط|نسخ)ت)[يا]ن(?=\s|$)/g, (_, a1, b, m, f) => a1 + b + '2 ' + (m || f + 'ه'))
    .replace(/(^|\s)(و?ب?)(سوال|فقره|درجه|نقطه|نموذج|نسخه)\s+1(?=\s|$)/g, '$1$21 $3')
    .replace(/(\d+)\s+ونصف?(?=\s|$)/g, (_, d) => +d + 0.5);
}

const firstMatch = (s, re) => ((re.lastIndex = 0), re.exec(s));
const semIndexFor = ed => (ed ? {byKey: DEFAULT_SEMESTER_INDEX.byKey, activeEdition: String(ed)} : DEFAULT_SEMESTER_INDEX);
const normEdVal = v => (v == null || v === '' ? null : normArSearch(v).replace(/\D/g, '') || String(v).trim());

const SEM_AR = {1: 'الفصل الأول', 2: 'الفصل الثاني', 3: 'الفصل الثالث'};
const ROUND_AR = {first_round: 'الدور الأول', second_round: 'دور ثانٍ', makeup: 'بديل', improvement: 'تحسين'};
const TOOL_BOOST = {nafes: 'nafes', central: 'central', final: 'finals', midterm: 'finals', diagnostic: 'finals', quiz: 'finals', unit: 'finals', qudrat: 'qiyas', tahsili: 'qiyas', step: 'qiyas', license: 'qiyas', mawhiba: 'qiyas'};
const STAGE_GRADE_IGNORE = normSet('ابتدائي ابتدائيه متوسط متوسطه ثانوي ثانويه مسارات اول اولي ثاني ثانيه ثالث ثالثه رابع رابعه خامس خامسه سادس سادسه ف1 ف2 ف3 فتره فصل 1ب 2ب 3ب 4ب 5ب 6ب 1م 2م 3م 1ث 2ث 3ث');

const parseOrd123 = t => (/^(?:1|اول|اولي)$/.test(t) ? 1 : /^(?:2|ثان|ثاني|ثانيه)$/.test(t) ? 2 : /^(?:3|ثالث|ثالثه)$/.test(t) ? 3 : null);
const shortSubj = id => (id === 'english' ? 'إنجليزي' : (SUBJECTS.find(s => s.id === id)?.short || '').replace(/^ال/, ''));
const shortGrade = id => {
  const g = GRADES.find(x => x.id === id);
  return !g ? '' : ['p4', 'p5', 'p6'].includes(id) ? g.ar.replace(/^ال| ابتدائي$/g, '') : g.ar.replace(/^ال/, '');
};

function parseIntentCore(rawQuery) {
  const norm = normArSearch(rawQuery), numNorm = normArSearch(rawQuery, true);
  const tokens = tokenizeSearch(rawQuery, {dropGeneric: false});

  let track = null, normNoTrack = norm;
  for (const [id, re] of TRACK_PATS) {
    if (hasRe(normNoTrack, re)) { if (!track) track = id; normNoTrack = normNoTrack.replace(re, ' '); }
  }
  const uniqM = (re, fn) => [...new Set([...norm.matchAll(re)].map(fn).filter(Boolean))];
  const editions = uniqM(RE_ED, m => m[1] || m[2] || m[3]), edition = editions.length === 1 ? editions[0] : null;
  const semesters = uniqM(RE_SEM, m => parseOrd123(m[1] || m[2])), periods = uniqM(RE_PER, m => parseOrd123(m[1]));
  const examRounds = ROUND_PATS.filter(([, re]) => hasRe(norm, re)).map(([id]) => id);
  const deliveryModes = DELIVERY_PATS.filter(([, re]) => hasRe(norm, re)).map(([id]) => id);

  const numStr = arWordsToDigits(numNorm);
  const p1 = firstMatch(numStr, RE_P1), p2 = !p1 ? firstMatch(numStr, RE_P2) : null;
  const rawPts = p1 ? (+p1[1] + (/ونصف?$/.test(p1[0]) ? 0.5 : 0)) : p2 ? +p2[1] : null;
  const totalPoints = rawPts > 0 && rawPts <= 1000 ? rawPts : null;
  const qm = firstMatch(numStr, RE_Q1), rawQ = qm ? +(qm[1] || qm[2]) : null;
  const questionCount = Number.isInteger(rawQ) && rawQ > 0 && rawQ <= 500 ? rawQ : null;
  const vm = firstMatch(numStr, RE_V1), rawV = vm ? +vm[1] : null;
  const variants = Number.isInteger(rawV) && rawV > 0 && rawV <= 20 ? rawV : null;

  // Negation MUST be matched and masked BEFORE checking affirmative key patterns (prevents T04/T05 self-match).
  const wantNoKey = hasRe(norm, RE_NO_KEY);
  const normNoNegKey = wantNoKey ? norm.replace(RE_NO_KEY, ' ') : norm;
  const wantKey = hasRe(normNoNegKey, RE_KEY);
  const wantNoKeyPro = wantKey && hasRe(normNoNegKey, RE_NO_KEY_PRO);
  const includeKeyConflict = wantKey && (wantNoKey || wantNoKeyPro);
  const includeKey = includeKeyConflict ? null : wantKey ? true : wantNoKey ? false : null;

  const matchedGrades = [];
  let gradeId = null, gradeLabel = null, stageId = null, stageLabel = null;
  for (const gp of GRADE_PATTERNS) {
    if (gp.re.test(norm)) {
      if (!gradeId) ({id: gradeId, label: gradeLabel, stage: stageId} = gp);
      if (!matchedGrades.includes(gp.id)) matchedGrades.push(gp.id);
    }
  }
  if (!gradeId) {
    let clean = norm;
    for (const re of NUM_RES) clean = clean.replace(re, ' ');
    const hit = NUM_GRADE_MAP[clean.split(' ').find(t => Object.hasOwn(NUM_GRADE_MAP, t))];
    if (hit) { ({id: gradeId, label: gradeLabel, stage: stageId} = hit); matchedGrades.push(hit.id); }
  }
  if (!stageId) {
    stageId = rx('#ابتداييه?').test(norm) ? 'primary' : rx('#متوسطه?').test(norm) ? 'middle' : rx('(?:#ثانويه?|#مسارات)').test(norm) ? 'secondary' : null;
    if (stageId) stageLabel = STAGES.find(s => s.id === stageId)?.full || null;
  }

  const subjHits = SUBJECT_PATTERNS.map(sp => [sp, normNoTrack.search(sp.re)]).filter(x => x[1] >= 0).sort((a, b) => a[1] - b[1]);
  const matchedSubjects = subjHits.map(x => x[0].id);
  const spHit = matchedSubjects.length === 1 ? subjHits[0][0] : null;
  const subjectId = spHit?.id ?? null, subjectLabel = spHit?.label ?? null;

  const matchedExamTypes = EXAM_TYPE_PATS.filter(([, re]) => hasRe(norm, re)).map(([id]) => id);
  const examType = matchedExamTypes[0] ?? null, semester = semesters[0] ?? null, period = periods[0] ?? null;
  const examRound = examRounds[0] ?? null, deliveryMode = deliveryModes[0] ?? null, term = period;
  const termLabel = period ? (TERM_AR[period] || null) : examType === 'final' ? 'نهائي' : examType === 'central' ? 'مركزي' : null;
  const kind = KIND_PATS.find(([, re]) => re.test(norm))?.[0] ?? ((examType || examRound || deliveryMode || /اختبار/.test(norm)) ? 'اختبار' : null);

  return {
    norm, tokens, gradeId, gradeLabel, stageId, stageLabel, subjectId, subjectLabel,
    examType, term, termLabel, kind, semester, period, examRound, deliveryMode,
    questionCount, totalPoints, variants, includeKey, edition, track,
    _t: {editions, semesters, periods, examRounds, matchedGrades, matchedSubjects, matchedExamTypes, includeKeyConflict},
  };
}

export function extractSearchIntent(rawQuery) {
  const {_t, ...intent} = parseIntentCore(rawQuery);
  return intent;
}

export function parseTeacherIntent(query, opts = {}) {
  const c = parseIntentCore(query), m = c._t;
  const res = opts?.restored || opts?.preferences || opts?.prefs || {}, sug = opts?.suggested || {}, sources = {}, out = {};
  const blk = k => (k === 'subject' && m.matchedSubjects.length > 1) || (k === 'includeKey' && m.includeKeyConflict) || (k === 'edition' && m.editions.length > 1);
  const pick = (k, v) => {
    if (v != null && v !== '') { sources[k] = 'explicit'; return v; }
    if (blk(k)) return null;
    const rv = res[k] ?? opts[k];
    if (rv != null && rv !== '') { sources[k] = 'restored'; return rv; }
    if (sug[k] != null && sug[k] !== '') { sources[k] = 'suggested'; return sug[k]; }
    return null;
  };
  for (const k of 'grade subject semester period examType examRound deliveryMode totalPoints questionCount variants includeKey track edition'.split(' ')) {
    out[k] = pick(k, k === 'grade' ? c.gradeId : k === 'subject' ? c.subjectId : c[k]);
  }
  out.edition = normEdVal(out.edition);
  if (sources.grade === 'explicit' && out.grade !== 's2' && out.grade !== 's3' && sources.track && sources.track !== 'explicit') { out.track = null; delete sources.track; }
  const gObj = out.grade ? GRADES.find(x => x.id === out.grade) : null, sObj = out.subject ? SUBJECTS.find(x => x.id === out.subject) : null;
  const sgBad = Boolean(gObj && sObj?.stages.length && !sObj.stages.includes(gObj.stage));
  if (sgBad && (sources.subject === 'explicit') !== (sources.grade === 'explicit')) {
    const drop = sources.subject === 'explicit' ? 'grade' : 'subject';
    out[drop] = null; delete sources[drop];
  }
  const {grade, subject, semester, examType, track, edition} = out;
  const c2 = (field, values, a, b) => ({field, values, messageAr: `تعارض: ${a} / ${b}`, questionAr: `هل المطلوب ${a} أم ${b}؟`});
  let conflict = null;
  const cLbl = (map, v) => (typeof map === 'function' ? map(v) : map[v]);
  for (const [f, arr, map] of [
    ['semester', m.semesters, SEM_AR], ['period', m.periods, TERM_AR],
    ['examRound', m.examRounds, ROUND_AR], ['examType', m.matchedExamTypes, EXAM_TYPE_AR],
    ['includeKey', m.includeKeyConflict ? [true, false] : [], v => (v ? 'مع الحل' : 'بدونه')],
    ['subject', m.matchedSubjects, shortSubj], ['grade', m.matchedGrades, shortGrade],
    ['edition', m.editions, v => `طبعة ${v}هـ`],
  ]) if (arr.length > 1) { conflict = c2(f, arr, cLbl(map, arr[0]), cLbl(map, arr[1])); break; }
  if (!conflict && grade && subject && sgBad) conflict = c2('subject_grade', [subject, grade], gObj.ar, sObj.short);

  const isQiyas = TOOL_BOOST[examType] === 'qiyas';
  const unknown = [
    [!grade && !isQiyas, 'grade'], [!subject && examType !== 'license' && examType !== 'mawhiba', 'subject'],
    [(grade === 's2' || grade === 's3') && !track, 'track'], [!semester && !isQiyas && examType !== 'nafes', 'semester'],
    [!edition, 'edition'],
  ].filter(x => x[0]).map(x => x[1]);

  return {...out, sources, unknown, conflict, next: conflict ? 'resolve_conflict' : unknown[0] ? 'resolve_' + unknown[0] : 'ready'};
}

function stripDirectivePhrases(q) {
  let s = arWordsToDigits(normArSearch(q, true)).replace(/\./g, ' ');
  for (const re of [RE_NO_KEY, RE_KEY, ...NUM_RES, RE_FILLER, ...TRACK_PATS.map(x => x[1]), ...ROUND_PATS.map(x => x[1]), ...DELIVERY_PATS.map(x => x[1])]) s = s.replace(re, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

function applyTypoCorrection(q, pairs, idx, hasDirectHit) {
  const cleanSet = new Set(tokenizeSearch(stripDirectivePhrases(q), {dropGeneric: true}));
  const corrections = [];
  for (const tp of pairs) {
    if (/^\d+$/.test(tp.tok) || !cleanSet.has(tp.tok) || hasDirectHit(tp)) continue;
    const sug = suggestTokenCorrection(tp.tok, idx);
    if (sug) corrections.push({from: tp.tok, toDisplay: sug.display});
  }
  if (!corrections.length) return {didYouMean: null, effQuery: q, pairs};
  const correctedStr = q.split(/\s+/).map(w => corrections.find(c => c.from === normArSearch(w))?.toDisplay || w).join(' ');
  if (normArSearch(correctedStr) === normArSearch(q)) return {didYouMean: null, effQuery: q, pairs};
  return {didYouMean: correctedStr, effQuery: correctedStr, pairs: toPairs(correctedStr)};
}

const AR_DIG = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);

function buildHonestNotices(effIntent, models, {requestedCount = null, poolModels = null, edition = null, includeOffloaded = true} = {}) {
  const notices = [], hasModels = models.length > 0;
  const reqSem = effIntent.semester === 1 || effIntent.semester === 2 ? effIntent.semester : null;
  const reqEdition = normEdVal(edition ?? effIntent.edition), semIdx = semIndexFor(reqEdition);
  const semInfo = m => semesterInfo(m, null, semIdx);
  const reqCount = Number(requestedCount || effIntent.questionCount) || null;
  const allScoped = Array.isArray(poolModels) ? poolModels : models;

  const hasOffloadedCombo = Boolean(
    includeOffloaded !== false
    && effIntent.gradeId && effIntent.subjectId
    && (!effIntent.examType || effIntent.examType === 'final')
    && hasOffloaded1447hPack(effIntent.gradeId, effIntent.subjectId)
    && isOffloadedEditionActive(reqEdition || ACTIVE_EDITION)
  );
  const provenSemModels = reqSem ? allScoped.filter(m => semesterMatch(semInfo(m), reqSem) === 'match') : [];
  const embeddedSemVerified = Boolean(reqSem && provenSemModels.length && hasModels && models.every(m => semesterMatch(semInfo(m), reqSem) === 'match'));
  const semesterVerified = Boolean(reqSem && (embeddedSemVerified || hasOffloadedCombo));
  const semesterUnverified = Boolean(reqSem && !semesterVerified);
  const semMatchLbl = semesterVerified
    ? (embeddedSemVerified
      ? semesterMatchLabel(semInfo(provenSemModels[0]), reqSem)
      : `مطابق لـ${SEMESTER_AR[reqSem]} (طبعة ${OFFLOADED_V8_EDITION}هـ)`)
    : null;
  const editionMismatch = Boolean(reqEdition && (reqEdition !== DEFAULT_SEMESTER_INDEX.activeEdition || allScoped.some(m => semInfo(m).status === 'stale')));

  if (editionMismatch) {
    notices.push(`طبعة ${AR_DIG(reqEdition)}هـ غير موثّقة حاليًا (الموثّق ${AR_DIG(DEFAULT_SEMESTER_INDEX.activeEdition)}هـ).`);
  }
  if (semesterUnverified) {
    const scope = [shortSubj(effIntent.subjectId), shortGrade(effIntent.gradeId)].filter(Boolean).join(' ');
    const lead = hasModels ? (scope ? `وجدنا نموذج ${scope}.` : 'وجدنا نموذجًا متاحًا.') : 'لم نجد نموذجًا مطابقًا للفصل.';
    notices.push(`${lead} لم نتحقق من مطابقته ل${SEM_AR[reqSem].slice(1)} (وسم semester:unknown). اختر وحدات الكتاب لنجهّز مسودة، أو اعرض النموذج المتاح للمراجعة.`);
  }

  // BANK-05: Never present a 9-question model as a full match for a 20-question request.
  const countPool = reqSem ? provenSemModels : allScoped;
  const seenStems = new Set();
  for (const m of countPool) {
    for (const id of (m.items || [])) {
      const it = fullItem(id, m);
      if (it?.q) seenStems.add(`${it.p || ''}|${normAr(it.q)}`);
    }
  }
  const offloadedItemsAvail = hasOffloadedCombo ? (reqSem ? 20 : 40) : 0;
  const availableScopedItems = Math.max(seenStems.size, offloadedItemsAvail);
  const bestSingleModelCount = Math.max(
    countPool.reduce((mx, m) => Math.max(mx, Number(m.count) || 0), 0),
    hasOffloadedCombo ? 10 : 0,
  );
  const singleModelFullMatch = reqCount ? bestSingleModelCount >= reqCount : null;
  const poolCountSufficient = reqCount ? availableScopedItems >= reqCount : null;
  const countDeficit = reqCount ? Math.max(0, reqCount - availableScopedItems) : 0;
  let countNoticeAr = null;
  if (reqCount) {
    if (!poolCountSufficient) {
      const avail = reqSem && !provenSemModels.length && !hasOffloadedCombo ? 0 : availableScopedItems;
      if (avail > 0 && bestSingleModelCount > 0 && avail > bestSingleModelCount) {
        countNoticeAr = `أكبر نموذج مفرد يضم ${AR_DIG(bestSingleModelCount)} أسئلة، وإجمالي المتاح المجمّع في النطاق ${AR_DIG(avail)} سؤالًا من أصل ${AR_DIG(reqCount)} المطلوبة (العجز ${AR_DIG(countDeficit)} سؤالًا) — لا يُعدّ أي نموذج جزئي مطابقة كاملة.`;
      } else if (avail > 0) {
        countNoticeAr = `النموذج المتاح يضم ${AR_DIG(avail)} أسئلة فقط من أصل ${AR_DIG(reqCount)} المطلوبة (العجز ${AR_DIG(countDeficit)} سؤالًا) ولا يُعدّ مطابقة كاملة. يمكنك الموافقة على تعديل القيود أو طلب إكمال مدقّق مأذون.`;
      } else {
        countNoticeAr = `لا توجد أسئلة موثّقة كافية لطلب ${AR_DIG(reqCount)} سؤالًا في هذا النطاق (العجز ${AR_DIG(countDeficit)} سؤالًا). يمكنك تعديل القيود أو طلب إكمال مدقّق بموافقة المعلم.`;
      }
      notices.push(countNoticeAr);
    } else if (!singleModelFullMatch) {
      countNoticeAr = `لا يوجد نموذج مفرد يضم ${AR_DIG(reqCount)} سؤالًا (أكبر نموذج مفرد ${AR_DIG(bestSingleModelCount)})، لكن يمكن تجميع ${AR_DIG(reqCount)} سؤالًا موثّقًا من النماذج المتاحة في النطاق نفسه.`;
    }
  }

  const listeningAudioMissing = Boolean(effIntent.deliveryMode === 'listening' && (!hasModels || models.some(m => !m.hasVerifiedAudio)));
  if (listeningAudioMissing) notices.push('تنبيه: النماذج المعروضة مكتوبة دون مقاطع صوتية محكّمة للاستماع.');
  const roundUnverified = Boolean(effIntent.examRound && effIntent.examRound !== 'first_round' && (!hasModels || models.some(m => m.examRound !== effIntent.examRound)));
  if (roundUnverified) notices.push(`تنبيه: النماذج المعروضة تدريبية وليست مُحقّقة كاختبار «${ROUND_AR[effIntent.examRound]}».`);

  // A warning never counts as coverage success!
  const coverageSufficient = Boolean((hasModels || hasOffloadedCombo) && !semesterUnverified && !editionMismatch && (!reqCount || poolCountSufficient) && !listeningAudioMissing && !roundUnverified);
  const teacherActionOptions = [];
  if (countDeficit > 0 || semesterUnverified || editionMismatch) {
    teacherActionOptions.push(
      {action: 'adjust_constraints', requiresTeacherApproval: true, labelAr: 'تعديل قيود العدد أو الفصل أو الوحدات بموافقة المعلم'},
      {action: 'authorised_verified_completion', requiresTeacherApproval: true, deficit: countDeficit, labelAr: 'طلب إكمال مدقّق ومأذون للنقص قبل الاعتماد'},
    );
    if (hasModels) {
      teacherActionOptions.push({action: 'review_partial_model', requiresTeacherApproval: true, labelAr: 'معاينة النماذج الجزئية المتاحة للمراجعة فقط'});
    }
  }

  return {
    semesterVerified,
    semesterUnverified,
    semesterMatchLabel: semMatchLbl,
    requestedEdition: reqEdition,
    editionMismatch,
    requestedCount: reqCount,
    bestSingleModelCount,
    availableScopedItems,
    singleModelFullMatch,
    poolCountSufficient,
    countDeficit,
    countNoticeAr,
    coverageSufficient,
    ...(hasOffloadedCombo ? {offloadedPackAvailable: true, offloadedPackKey: `${effIntent.gradeId}-${effIntent.subjectId}`} : {}),
    ...(teacherActionOptions.length ? {teacherActionOptions} : {}),
    listeningAudioMissing,
    roundUnverified,
    noticeAr: notices.length ? notices.join(' ') : null,
  };
}

// ---------- Complete 22-Tool Directory for Unified Search ----------
export const WISAA_TOOLS_CATALOG = Object.freeze([
  ['nafes', 'مسار نافس التدريبي داخل وِساع (الثالث والسادس الابتدائي والثالث المتوسط)', 'اختبار', 'الرياضيات', 'تدريب نافس داخل وِساع', 'category/nafes', 'تدريبات وطنية رياضيات علوم قراءة', {examType: 'nafes'}],
  ['create', 'معالج إنشاء الاختبارات وأوراق العمل السعودية (٢٥ نوع سؤال · ٤ نماذج)', 'ورقة عمل', '', 'الإنشاء والتصميم@', 'create', 'اختبار ورقة واجب A4 Word ترويسة', ],
  ['browse', 'تصفّح المنهج السعودي عبر الصفوف الـ ١٢ والمسارات الثانوية', 'اختبار', '', 'تصفح المنهج@', 'browse', 'ابتدائي متوسط ثانوي مسارات نماذج بنك'],
  ['qiyas', 'اختبارات قياس: القدرات العامة، التحصيلي، STEP، الرخصة المهنية، وموهبة', 'اختبار', '', 'مسار قياس@', 'category/qiyas', 'كمي لفظي علمي ادبي ستيب رخصة'],
  ['finals', 'الاختبارات النهائية والفترية والتشخيصية عبر الصفوف الـ ١٢', 'اختبار', '', 'بنك وِساع التدريبي الأصلي', 'category/finals', 'نهائي فتري نصفي ف1 ف2 الفترة الأولى الثانية تشخيصي فاقد', {term: 'نهائي'}],
  ['central', 'النماذج المركزية واختبارات التأسيس والفاقد التعليمي', 'اختبار', '', 'النماذج المركزية@', 'category/central', 'مركزي فاقد تشخيصي', {term: 'مركزي'}],
  ['blueprint', 'مُنشئ جدول المواصفات السعودي (توزيع الأوزان النسبية وبلوم وتصدير Word)', 'مواصفات', '', 'أدوات المعلم — جدول المواصفات', 'blueprint', 'مواصفات اوزان حصص تذكر فهم تطبيق تحليل'],
  ['builder', 'مُجمّع الاختبارات الذكي من بنك وِساع (تجميع حسب الوحدات · ٤ نماذج + OMR)', 'اختبار', '', 'أدوات المعلم — مُجمّع الاختبارات', 'builder', 'مجمع وحدات ذكي'],
  ['studio', 'استوديو الاختبارات وبناء ٤ نماذج متكافئة وتصدير Word وMicrosoft Forms', 'ورقة عمل', '', 'استوديو الاختبارات', 'studio', 'لصق اسئلة فورمز ورقة عمل واجب'],
  ['grading', 'التصحيح بالتظليل OMR بالكاميرا (حتى ٦٠ خانة) ودمج الأسئلة المقالية', 'تصحيح', '', 'التصحيح والجلسات@', 'grading', 'ورقة اجابة مسح قراءة الي مقالي'],
  ['analytics', 'تحليل كشف «نور» وForms وبناء الخطط العلاجية وكراسات الدعم والشهادات', 'خطة', '', 'النتائج والخطط العلاجية', 'analytics', 'نتائج خطة علاجية علاجي فاقد كراسة طالب'],
  ['certs', 'استوديو شهادات الشكر والتفوّق (٤ ثيمات ملكية وتصدير PDF وWord وZIP)', 'شهادات', '', 'النتائج والشهادات@', 'analytics', 'شهادة تقدير تفوق تكريم طلاب طالبات'],
  ['live', 'الجلسات الصفية الحية وشاشة السبورة وبطاقات الإجابة بالكاميرا', 'جلسة', '', 'الجلسات الصفية الحية', 'live/host', 'مباشرة رمز دخول تفاعلي'],
  ['reports', 'استوديو التقارير والشواهد الموثّقة والاعتماد المدرسي الداخلي', 'تقرير', '', 'استوديو التقارير والشواهد', 'reports', 'شاهد مبادرة نشاط اعتماد توثيق'],
  ['school', 'لوحة القيادة المدرسية وحزمة شواهد التقويم الذاتي «تميّز» وجاهزية «نافس»', 'حوكمة', '', 'القيادة المدرسية والحوكمة', 'school', 'تميز مدرسة مدير ترحيل فصلي'],
  ['initiatives', 'المبادرات التفاعلية بالصوت والأثر البصري (لغز المخطوطة + ترشيد المياه)', 'مبادرة', 'لغتي / القراءة', 'المبادرات التفاعلية@', 'initiatives', 'الضائعة صوت قصص'],
  ['wordlab', 'مختبر الكلمات واللغة الإنجليزية: الحروف والأصوات و١٦ وحدة منهجية', 'مختبر', 'اللغة الإنجليزية', 'مختبر الكلمات (محتوى أصلي)', 'language-lab', 'انجليزي انقليزي english مفردات نطق بطاقات'],
  ['teacher-tools', 'سجلات المعلم وملف شواهد الأداء الوظيفي ومحلّل جدول مدرستي', 'تقرير', '', 'سجلات المعلم', 'teacher-tools', 'انجاز تحضير حضور سلوك'],
  ['teachers', 'نماذج المعلمين ومشاركات مجتمع وِساع التعليمية', 'اختبار', '', 'مجتمع المعلمين@', 'teachers', 'نسخ'],
  ['library', 'مكتبتي الشخصية والمدرسية والنماذج المحفوظة وسجل الإنجاز', 'اختبار', '', 'مكتبتي@', 'library', 'محفوظاتي تدريب مفضلة'],
  ['student', 'مساحة الطالب للتدريب اليومي والاختبارات والكتابة الإبداعية', 'اختبار', '', 'مساحة الطالب@', 'student', 'مدرب كتابة نقاط xp'],
  ['family', 'بوابة متابعة الأسرة وولي الأمر (ملخص الإتقان والخطط العلاجية)', 'تقرير', '', 'بوابة الأسرة@', 'family', 'ابناء واتساب'],
].map(([id, title, kind, s, src, h, kw, ex]) => ({id, title, kind, subject: s || null, ...ex, sourceAr: src.replace('@', ' — وِساع'), href: '/wisaa/' + h, kw})));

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
      const n = normArSearch(p), st = stemArToken(n), d = p.replace(/[^\p{L}\p{N}]/gu, '');
      if (n.length >= 3 && !/^\d+$/.test(n) && !PURE_STOPWORDS.has(n) && !vocab.has(n)) vocab.set(n, d);
      if (st.length >= 3 && !vocab.has(st)) vocab.set(st, d);
    }
  };

  // Seed core Saudi curriculum terms into vocab first for high-precision "didYouMean"
  for (const s of SUBJECTS) addVocab(s.ar + ' ' + s.short);
  for (const g of GRADES) addVocab(g.ar);
  for (const st of STAGES) addVocab(st.full + ' ' + st.ar);
  for (const et of EXAM_TYPES) addVocab(et.full + ' ' + et.ar);
  for (const t of WISAA_TOOLS_CATALOG) addVocab(t.title + ' ' + t.kw);

  const toSets = (txt, minLen = 1) => {
    const n = normArSearch(txt), w = new Set(n.split(' ').filter(x => x.length >= minLen));
    return [n, w, new Set([...w].map(stemArToken))];
  };
  const TRK_KW = {qudrat: 'قدرات قياس كمي لفظي', tahsili: 'تحصيلي قياس علمي ادبي', step: 'ستيب step قياس انجليزي', 'professional-license': 'رخصة مهنية تربوي عام معلمين قياس', 'central-exams': 'مركزي مركزية', mawhiba: 'موهبة موهوبين استدلال', foundational: 'فاقد تأسيس تاسيسي تشخيصي'};
  const SUBJ_KW = {reading: 'لغتي العربية قراءة كفايات', english: 'انجليزي انقليزي english مفردات'};

  const modelEntries = MODELS.map(m => {
    const titleNorm = normArSearch(m.title), unitNorm = normArSearch(m.unitAr);
    const [metaNorm, metaWords, metaStems] = toSets([
      m.title, m.unitAr, m.gradeAr, m.subjectAr, TERM_AR[m.term], EXAM_TYPE_AR[m.examType], EXAM_TYPE_FULL_AR[m.examType],
      ...(m.skills || []), SUBJ_KW[m.subject], (m.track === 'nafes' || m.examType === 'nafes') ? 'نافس تدريب نافس' : TRK_KW[m.track],
    ].filter(Boolean).join(' '));
    const stemParts = [];
    for (const itemId of (m.items || [])) {
      const it = fullItem(itemId, m);
      if (it?.q) stemParts.push(it.q);
      if (it?.s) stemParts.push(it.s);
    }
    const [stemsNorm, stemWords, stemStems] = toSets(stemParts.join(' '), 2);
    addVocab(m.title); addVocab(m.unitAr);
    for (const sk of (m.skills || [])) addVocab(sk);
    return {m, titleNorm, unitNorm, metaNorm, metaWords, metaStems, stemsNorm, stemWords, stemStems};
  });

  const toolEntries = WISAA_TOOLS_CATALOG.map(t => {
    const [hayNorm, words, stems] = toSets([t.title, t.kind, t.subject, t.term, t.sourceAr, t.kw].filter(Boolean).join(' '));
    return {t, titleNorm: normArSearch(t.title), hayNorm, words, stems};
  });

  const initiativeEntries = FLAGSHIP_INITIATIVES.map(it => {
    const [coreNorm, coreWords, coreStems] = toSets([it.titleAr, it.subtitleAr, it.subjectAr, it.skillAr, 'مبادره مبادرات تفاعليه'].filter(Boolean).join(' '));
    addVocab(it.titleAr);
    return {item: {id: it.id, slug: it.slug, title: it.titleAr, subtitle: it.subtitleAr, subjectAr: it.subjectAr, gradeAr: it.gradeAr, href: '/wisaa/initiative/' + encodeURIComponent(it.slug)}, coreNorm, coreWords, coreStems};
  });

  const wordTopicEntries = WORD_TOPICS.map(wt => {
    const [hayNorm, words, stems] = toSets([wt.ar, wt.id, 'مختبر الكلمات مفردات انجليزي انقليزي'].join(' '));
    return {item: {id: wt.id, title: wt.ar, emoji: wt.emoji, href: '/wisaa/language-lab/words?topic=' + encodeURIComponent(wt.id)}, hayNorm, words, stems};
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
 * Unified model search over all catalog models (+ question stems).
 * Supports filters (stage, grade, subject, examType), pagination (offset/limit),
 * semester-proof ranking, honest requested-count deficit reporting, and typo tolerance.
 */
export function unifiedSearchModels(rawQuery, {stage = '', grade = '', subject = '', examType = '', edition = '', requestedCount = null, limit = 20, offset = 0, includeOffloaded = true} = {}) {
  const idx = buildIndex();
  const q = String(rawQuery || '').trim();
  const intent = extractSearchIntent(q);

  const clean = v => (v && v !== 'all' ? v : '');
  const effStage = clean(stage), effGrade = clean(grade), effSubject = clean(subject), effExamType = clean(examType);

  const baseEntries = idx.modelEntries.filter(({m}) =>
    (!effStage || (effStage === 'qiyas' ? !m.gradeId : m.stage === effStage))
    && (!effGrade || m.gradeId === effGrade) && (!effSubject || m.subject === effSubject) && (!effExamType || m.examType === effExamType)
  );

  if (!q) {
    const total = baseEntries.length, slice = baseEntries.slice(offset, offset + limit).map(e => e.m);
    return {query: q, total, offset, limit, hasMore: offset + slice.length < total, didYouMean: null, intent, models: slice};
  }

  const typo = applyTypoCorrection(q, toPairs(q), idx, tp => baseEntries.some(e =>
    tokenMatchesEntry(tp.tok, tp.stem, e.metaNorm, e.metaWords, e.metaStems)
    || tokenMatchesEntry(tp.tok, tp.stem, e.stemsNorm, e.stemWords, e.stemStems)
  ));
  const {didYouMean, effQuery, pairs: searchPairs} = typo;
  const effIntent = didYouMean ? extractSearchIntent(effQuery) : intent;

  // Strip pure directive/semester/round/points tokens when structured curriculum intent is present
  const hasCatalogAnchor = Boolean(effIntent.gradeId || effIntent.stageId || effIntent.subjectId || effIntent.examType);
  const basePairs = hasCatalogAnchor ? toPairs(stripDirectivePhrases(effQuery)) : searchPairs;
  const contentPairs = basePairs.filter(({tok}) => {
    if (effIntent.gradeId && Object.hasOwn(NUM_GRADE_MAP, tok)) return false;
    if (effIntent.term && /^(?:1|2|3)$/.test(tok)) return false;
    return true;
  });

  const SUBJ_EQ = {english: 'step_en', math: 'qudrat_quant', reading: 'qudrat_verbal'};
  const ET_TRK = {license: 'professional-license', central: 'central-exams', diagnostic: 'foundational'};
  const matchesSubjectIntent = (m, s) => m.subject === s || m.subject === SUBJ_EQ[s];
  const matchesExamTypeIntent = (m, t) => m.examType === t || m.track === t || m.track === ET_TRK[t];

  const reqEdition = normEdVal(edition || effIntent.edition);
  const semIdx = semIndexFor(reqEdition);

  const scored = [];
  for (const e of baseEntries) {
    const m = e.m;
    let score = 0, matchedCount = 0, metaMatchedCount = 0, hasIntentHit = false;
    if (effIntent.gradeId) {
      if (m.gradeId === effIntent.gradeId) { score += 28; hasIntentHit = true; }
      else score += (effIntent.stageId && m.stage === effIntent.stageId) ? 4 : -10;
    } else if (effIntent.stageId && m.stage === effIntent.stageId) { score += 16; hasIntentHit = true; }
    if (effIntent.subjectId) {
      if (matchesSubjectIntent(m, effIntent.subjectId)) { score += 26; hasIntentHit = true; } else score -= 8;
    }
    if (effIntent.examType) {
      if (matchesExamTypeIntent(m, effIntent.examType)) { score += 24; hasIntentHit = true; } else score -= 6;
    }
    if (effIntent.term && m.term === effIntent.term) { score += 12; hasIntentHit = true; }
    const sm = effIntent.semester ? semesterMatch(semesterInfo(m, null, semIdx), effIntent.semester) : '';
    if (sm === 'match') { score += 26; hasIntentHit = true; }
    else if (sm === 'mismatch') score -= 40;
    if (effIntent.examRound && !effIntent.examType && m.examType === 'final') score += 6;

    for (const {tok, stem} of contentPairs) {
      if (tokenMatchesEntry(tok, stem, e.metaNorm, e.metaWords, e.metaStems)) {
        matchedCount += 1; metaMatchedCount += 1; score += 10;
        if (e.titleNorm.includes(stem) || e.titleNorm.includes(tok)) score += 6;
        else if (e.unitNorm.includes(stem) || e.unitNorm.includes(tok)) score += 4;
      } else if (tokenMatchesEntry(tok, stem, e.stemsNorm, e.stemWords, e.stemStems)) {
        matchedCount += 1; score += 6;
      }
    }
    if (score > 0 && (matchedCount > 0 || hasIntentHit)) {
      const allContentMatched = contentPairs.length > 0 && matchedCount === contentPairs.length;
      if (allContentMatched) score += 14;
      scored.push({m, sm, score, matchedCount, metaMatchedCount, allContentMatched, hasIntentHit});
    }
  }

  // Prefer models matching ALL requested structured constraints (and exclude proven wrong-semester models)
  const strict = scored.filter(s =>
    (!effIntent.gradeId || s.m.gradeId === effIntent.gradeId)
    && (!effIntent.stageId || effIntent.gradeId || s.m.stage === effIntent.stageId)
    && (!effIntent.subjectId || matchesSubjectIntent(s.m, effIntent.subjectId))
    && (!effIntent.examType || matchesExamTypeIntent(s.m, effIntent.examType))
    && (!effIntent.term || s.m.term === effIntent.term)
    && s.sm !== 'mismatch'
  );
  // If proven models exist for the requested semester, surface ONLY proven models ahead of unverified legacy models
  const provenStrict = effIntent.semester ? strict.filter(s => s.sm === 'match') : [];
  const hasHardConstraint = Boolean(effIntent.gradeId || effIntent.stageId || effIntent.term);
  let pool = provenStrict.length ? provenStrict : (strict.length ? strict : (hasHardConstraint ? [] : scored));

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
  const effReqCount = Number(requestedCount || effIntent.questionCount) || null;
  const honest = buildHonestNotices(effIntent, models, {requestedCount: effReqCount, poolModels: pool.map(s => s.m), edition: reqEdition, includeOffloaded});
  return {
    query: q,
    total,
    offset,
    limit,
    hasMore: offset + models.length < total,
    didYouMean,
    intent: effIntent,
    models,
    ...honest,
  };
}

/** Unified search over models (ranked first for exam/curriculum queries), 22 tools, initiatives & WordLab topics. */
export function unifiedSearchHub(rawQuery, opts = {}) {
  const idx = buildIndex();
  const q = String(rawQuery ?? '').trim().slice(0, 200);
  const intent = extractSearchIntent(q);
  const typo = applyTypoCorrection(q, toPairs(q), idx, tp =>
    idx.toolEntries.some(e => tokenMatchesEntry(tp.tok, tp.stem, e.hayNorm, e.words, e.stems))
    || idx.modelEntries.some(e => tokenMatchesEntry(tp.tok, tp.stem, e.metaNorm, e.metaWords, e.metaStems))
  );
  const {didYouMean, effQuery, pairs} = typo;
  const effIntent = didYouMean ? extractSearchIntent(effQuery) : intent;

  const parsedIntent = parseTeacherIntent(effQuery, opts);
  const reqCount = parsedIntent.questionCount || null;
  const reqEdition = parsedIntent.edition || null;
  const semIdx = semIndexFor(reqEdition);
  const includeOffloaded = opts?.includeOffloaded !== false;
  const modelSearch = q ? unifiedSearchModels(effQuery, {limit: 8, requestedCount: reqCount, edition: reqEdition, includeOffloaded}) : {models: [], total: 0, ...buildHonestNotices(effIntent, [], {requestedCount: reqCount, edition: reqEdition, includeOffloaded})};
  const {models: msModels, query: _q, total: _t, offset: _o, limit: _l, hasMore: _h, didYouMean: _d, intent: _i, ...honest} = modelSearch;
  const hubModels = msModels.map(m => {
    const info = semesterInfo(m, null, semIdx);
    const sm = effIntent.semester ? semesterMatch(info, effIntent.semester) : 'not_requested';
    const matchesReqCount = reqCount ? Number(m.count || 0) >= reqCount : null;
    const mDeficit = reqCount ? Math.max(0, reqCount - Number(m.count || 0)) : 0;
    return {
      ...modelSummary(m), kind: 'نموذج', resultType: 'model', sourceAr: sourceLabelFor(m),
      ...(effIntent.semester && sm !== 'match' ? {semesterUnverified: true} : {}),
      ...(effIntent.semester && sm === 'match' ? {semesterVerified: true, semesterMatchLabel: semesterMatchLabel(info, effIntent.semester)} : {}),
      ...(reqCount ? {requestedCount: reqCount, matchesRequestedCount: matchesReqCount, countDeficit: mDeficit} : {}),
      ...(honest.listeningAudioMissing ? {listeningAudioMissing: true} : {}),
      ...(honest.roundUnverified ? {roundUnverified: true} : {}),
    };
  });

  const filters = {
    kind: effIntent.kind,
    subject: effIntent.subjectLabel,
    grade: effIntent.gradeLabel || effIntent.stageLabel,
    term: effIntent.termLabel,
  };

  const boostTool = TOOL_BOOST[effIntent.examType] || (effIntent.examRound ? 'finals' : '');
  const tools = idx.toolEntries.map(e => {
    const item = e.t;
    let score = 0;
    if (boostTool && item.id === boostTool) score += 55;
    if (boostTool && boostTool !== 'nafes' && item.id === 'nafes') score -= 30;
    if (effIntent.kind && item.kind === effIntent.kind) score += 18;
    if (effIntent.subjectLabel && item.subject === effIntent.subjectLabel) score += 16;
    if ((effIntent.gradeId || effIntent.stageId) && item.id === 'browse') score += 10;
    if (effIntent.termLabel && item.term === effIntent.termLabel) score += 12;
    for (const {tok, stem} of pairs) {
      if (tokenMatchesEntry(tok, stem, e.hayNorm, e.words, e.stems)) {
        score += e.titleNorm.includes(stem) || e.titleNorm.includes(tok) ? 12 : 7;
      }
    }
    return {...item, resultType: 'tool', score};
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 8);

  const prioritizeModels = hubModels.length > 0
    && (!effIntent.kind || effIntent.kind === 'اختبار' || effIntent.kind === 'ورقة عمل' || Boolean(effIntent.gradeId || effIntent.stageId || effIntent.subjectId || effIntent.examType));
  const directPrompt = honest.offloadedPackAvailable && !hubModels.length && effIntent.gradeId && effIntent.subjectId
    ? `اختبار نهائي ${effIntent.subjectLabel || effIntent.subjectId} ${effIntent.gradeLabel || effIntent.gradeId}${effIntent.semester ? ' ' + (effIntent.semester === 1 ? 'الفصل الدراسي الأول' : 'الفصل الدراسي الثاني') : ''} من ٢٠ سؤال`
    : '';
  const v8DirectCard = directPrompt ? [{
    id: `v8-pack-${honest.offloadedPackKey}-s${effIntent.semester || 1}`,
    title: `الاختبار النهائي — ${effIntent.subjectLabel || effIntent.subjectId} (${effIntent.gradeLabel || effIntent.gradeId}${effIntent.semester ? ' — ' + (effIntent.semester === 1 ? 'الفصل الدراسي الأول' : 'الفصل الدراسي الثاني') : ''} · ١٤٤٧هـ)`,
    sourceAr: `حزمة بنك وِساع ١٤٤٧هـ الموثّقة · ${honest.availableScopedItems || 20} سؤالًا (نموذج أ + ب)`,
    href: `/wisaa/create?prompt=${encodeURIComponent(directPrompt)}&kind=final&count=20`,
    kind: 'نموذج',
    resultType: 'tool',
    semesterVerified: Boolean(honest.semesterVerified),
    availableScopedItems: honest.availableScopedItems || 20,
  }] : [];
  const results = prioritizeModels ? [...hubModels.slice(0, 6), ...tools.slice(0, 6)] : [...v8DirectCard, ...tools];

  const cleanHubToks = new Set(tokenizeSearch(stripDirectivePhrases(effQuery), {dropGeneric: true}));
  const initContentPairs = pairs.filter(({tok, stem}) =>
    !/^\d+$/.test(tok) && cleanHubToks.has(tok) && !STAGE_GRADE_IGNORE.has(tok) && !STAGE_GRADE_IGNORE.has(stem)
  );
  const matchedInitiatives = initContentPairs.length
    ? idx.initiativeEntries.filter(it => initContentPairs.every(({tok, stem}) => tokenMatchesEntry(tok, stem, it.coreNorm, it.coreWords, it.coreStems)))
    : [];
  const initiatives = (matchedInitiatives.length ? matchedInitiatives : (effIntent.kind === 'مبادرة' ? idx.initiativeEntries : []))
    .slice(0, 4).map(x => x.item);

  const wordTopics = idx.wordTopicEntries
    .filter(wt => pairs.some(({tok, stem}) => tokenMatchesEntry(tok, stem, wt.hayNorm, wt.words, wt.stems)))
    .slice(0, 4).map(x => x.item);

  return {
    query: q,
    filters,
    intent: parsedIntent,
    didYouMean: didYouMean || modelSearch.didYouMean || null,
    matchedCount: results.length,
    models: hubModels,
    tools,
    results,
    initiatives,
    wordTopics,
    ...honest,
    noMatchSuggestionAr: results.length || initiatives.length || wordTopics.length
      ? null
      : 'لا يوجد تطابق مباشر بهذا الوصف. جرّب تعديل الكلمات، أو تصفّح المنهج، أو ابدأ نموذجًا جديدًا من «أنشئ نموذجك».',
    contentNoticeAr: honest.noticeAr || (filters.term || effIntent.semester || effIntent.examType === 'final' || effIntent.examType === 'central'
      ? 'النماذج الفصلية والنهائية والمركزية في وِساع نماذج تدريبية أصلية مراجَعة داخليًا — ليست اختبارات رسمية من وزارة التعليم.'
      : null),
  };
}

const EN_SYN = ['انجليزي', 'انجليزيه', 'english', 'step', 'ستيب'];
const AR_SYN = ['عربي', 'عربيه', 'لغتي', 'قراءه', 'كفايات'];
const MULTI_SYN_ALTS = {
  انقليزي: EN_SYN, انكليزي: EN_SYN, انقليزيه: EN_SYN, انجليزيه: EN_SYN, انجليزي: EN_SYN,
  english: EN_SYN, رياضايت: ['رياضيات'], عربي: AR_SYN, عربيه: AR_SYN,
  ستيب: ['ستيب', 'step'], step: ['step', 'ستيب'],
  فيزيا: ['فيزياء', 'فيزيا'], كيميا: ['كيمياء', 'كيميا'], احيا: ['احياء', 'احيا'],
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
      const ord = normArSearch(NUM_GRADE_MAP[tok].label).replace(/^ال/, '').replace(/ ابتدايي$/, '');
      return matchPhrase((tok <= '3' && tok.length === 1 && !hasStageTok) ? ord + ' ابتدايي' : ord);
    }
    return false;
  });
}
