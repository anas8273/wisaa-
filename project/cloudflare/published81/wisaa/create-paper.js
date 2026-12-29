(function() {
"use strict";
var AR = "٠١٢٣٤٥٦٧٨٩";
var LETTERS_AR = ["أ", "ب", "ج", "د", "هـ", "و", "ز", "ح", "ط", "ي"];
var LETTERS_EN = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"];
var COLORS = {
  teal: "#1D4ED8",
  sky: "#0284C7",
  indigo: "#0A1628",
  violet: "#6D28D9",
  rose: "#B91C1C",
  amber: "#B45309",
  emerald: "#047857",
  bw: "#111111"
};
var OPTION_TYPES = ["mcq", "true_false", "multi_select", "missing_letter", "harakat_practice"];
var MAP_TYPES = ["matching", "word_image_match", "image_labeling", "classification"];
var SEQ_TYPES = ["word_order", "sentence_order", "image_sequence"];
var LONG_TYPES = ["essay", "guided_writing", "rewrite"];
var SAFE_IMG_RE = /^(?:\/[A-Za-z0-9/_.-]+|data:image\/(?:png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+|https:\/\/[^\s"'<>]+)$/i;
var SAFE_LOGO_RE = /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/;
var SAFE_LINK_RE = /^(?:https:\/\/[^\s"'<>]+|\/[A-Za-z0-9/_?.=&%#-]*)$/i;
var AUDIO_LOCAL_HOST_RE = /^(?:localhost|.*\.localhost|0\.0\.0\.0|127\.\d{1,3}\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|169\.254\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}|.*\.local|.*\.internal|.*\.test|.*\.invalid|.*\.example)$/i;
var AUDIO_FORBIDDEN_RE = /(?:^|[?&#/])(transcript|script|audio_text|ttstext|tts_text|answerkey|answer_key|correctoption|correct_option|correctindex|withkey|with_key|keyonly|key_only|teacherkey|teacher_key|modelanswer|model_answer|solution|rubric|email|phone|password|secret|token|csrf|session)(?:[=&/]|$)/i;
var BLOOM_KEYS = ["remember", "understand", "apply", "analyze"];
var S_GOV1 = "المملكة العربية السعودية", S_GOV2 = "";
var AR_EN_FORM = { "أ": "A", "ب": "B", "ج": "C", "د": "D", "هـ": "E", "و": "F" };
var EN_AR_FORM = { A: "أ", B: "ب", C: "ج", D: "د", E: "هـ", F: "و" };
var EN_TERM = { "الفصل الدراسي الأول": "First Term", "الفصل الأول": "First Term", "الفصل الدراسي الثاني": "Second Term", "الفصل الثاني": "Second Term" };
var EN_ROUND = { "الدور الأول": "First Session", "الدور الثاني": "Second Session" };
var EN_PERIOD = { "الأولى": "1st", "الثانية": "2nd", "الثالثة": "3rd" };
var EN_SUBJ = { "اللغة الإنجليزية": "English Language", "كفايات الإنجليزية (STEP)": "English (STEP)" };
var EN_GRADE = { "اختبار كفايات STEP": "STEP Proficiency" };
var LETTER_IDX = { "أ": 0, "ا": 0, "إ": 0, "آ": 0, "a": 0, "ب": 1, "b": 1, "ج": 2, "c": 2, "د": 3, "d": 3, "هـ": 4, "ه": 4, "e": 4, "و": 5, "f": 5 };
var MARK_PATHS = [
  ["M21.2 21.8C12.7 21.8 6.4 28.1 6.4 36.2C6.4 44.0 12.2 49.8 19.6 50.2C14.8 48.0 12.1 42.9 12.4 36.8C12.8 30.8 16.9 27.1 22.0 27.3C27.2 27.5 30.5 31.6 29.8 37.2C29.4 40.3 27.9 43.2 25.5 45.6C31.7 42.6 35.6 38.4 35.6 33.4C35.6 26.6 29.4 21.8 21.2 21.8Z", "#000000", "evenodd"],
  ["M7.6 43.4C10.9 50.9 18.8 54.6 26.8 51.4C31.0 49.7 34.0 46.1 37.5 42.9C42.9 38.0 48.8 36.1 56.1 36.0L59.4 28.8C49.5 28.6 41.8 31.5 34.8 37.6C30.4 41.4 27.5 45.4 22.7 47.0C16.7 49.0 11.4 47.3 7.6 43.4Z", "#000000", ""],
  ["M25.6 54.4C31.8 49.0 37.6 44.3 44.2 42.1C47.7 41.0 51.3 40.5 55.2 40.3L52.3 46.8C47.8 47.0 44.2 47.6 40.5 48.9C35.6 50.6 31.2 52.8 25.6 54.4Z", "#374151", ""],
  ["M43.6 9.8C44.3 15.0 46.9 17.6 52.1 18.3C46.9 19.0 44.3 21.6 43.6 26.8C42.9 21.6 40.3 19.0 35.1 18.3C40.3 17.6 42.9 15.0 43.6 9.8Z", "#000000", ""]
];
var SEC_ORD_AR = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن", "التاسع", "العاشر"];
var SEC_META = {
  mcq: ["الاختيار من متعدد", "اختر الإجابة الصحيحة لكل فقرة مما يلي:", "Multiple Choice", "Choose the correct answer for each of the following:"],
  tf: ["الصواب والخطأ", "ضع علامة (✓) أمام العبارة الصحيحة وعلامة (✗) أمام العبارة الخاطئة:", "True or False", "Write (✓) for True or (✗) for False:"],
  reading: ["فهم المقروء", "اقرأ النص التالي ثم أجب عن الأسئلة:", "Reading Comprehension", "Read the passage and answer:"],
  match: ["المزاوجة", "زاوج بين العمود (أ) وما يناسبه من العمود (ب):", "Matching", "Match each item in Column (A) with Column (B):"],
  order: ["الترتيب", "رتّب العناصر التالية بالترتيب الصحيح:", "Ordering", "Put the following items in the correct order:"],
  written: ["الأسئلة المقالية والقصيرة", "أجب في الفراغ المخصص لكل سؤال:", "Short Answer & Written", "Answer in the space provided for each question:"]
};

function r2(n) { return Math.round(Number(n) * 100) / 100; }
function toEnDigits(s) {
  return String(s == null ? "" : s).replace(/[٠-٩]/g, function(d) { return String(AR.indexOf(d)); });
}
function marksWord(v, isLtr) {
  return isLtr ? (v === 1 ? "Mark" : "Marks") : (v === 1 ? "درجة" : v === 2 ? "درجتان" : v >= 3 && v <= 10 && Math.floor(v) === v ? "درجات" : "درجة");
}
function itemsWordAr(n) {
  return n === 1 ? "فقرة" : n === 2 ? "فقرتان" : n >= 3 && n <= 10 ? "فقرات" : "فقرة";
}
function saudiFormText(raw, isLtr, opts) {
  if (!raw) return "";
  var s = String(raw).trim();
  var m = /(?:FORM[-\s]*|النموذج\s*\(?|نموذج\s*\(?)\s*([أبجدهـوA-Fa-f0-9]+)\)?$/i.exec(s);
  var code = m ? m[1].trim() : s;
  var o = opts || {};
  if (o.showFormBadge === false) return "";
  if (!o.showFormBadge && (Number(o.forms) || 1) <= 1 && /^(?:أ|ا|A|1)$/i.test(code)) return "";
  if (isLtr) return "(Form " + (AR_EN_FORM[code] || code.toUpperCase()) + ")";
  return "(النموذج " + (EN_AR_FORM[code.toUpperCase()] || code) + ")";
}
function isMostlyLatin(s) {
  var t = String(s || "");
  var ar = (t.match(/[\u0600-\u06FF]/g) || []).length;
  var lat = (t.match(/[A-Za-z]/g) || []).length;
  if (ar === 0 && lat >= 1) return true;
  return lat >= 6 && lat > ar * 1.4;
}
function isEnglishSheet(sheet) {
  if (!sheet) return false;
  var sub = String(sheet.subjectLabel || sheet.subject || "").toLowerCase();
  if (/english|step|انجليز|إنجليز/.test(sub)) return true;
  var items = Array.isArray(sheet.items) ? sheet.items : [];
  var sample = items.slice(0, 5).map(function(q) { return String(q && q.stem || ""); }).join(" ");
  return isMostlyLatin(sample);
}
function hasMatrix(s) {
  return /\[\s*\[[^\]]+\]\s*(?:,\s*\[[^\]]+\]\s*)+\]/.test(String(s || ""));
}
function optionLayoutKind(opts) {
  var arr = (Array.isArray(opts) ? opts : []).map(optText);
  if (!arr.length) return "2col";
  if (arr.some(function(s) { return hasMatrix(s) || s.length > 38; })) return "1col";
  if (arr.length === 3 && arr.every(function(s) { return s.trim().length <= 24; })) return "3col";
  if (arr.length === 2) return "2col";
  if (arr.length <= 4 && arr.every(function(s) { return s.trim().length <= 12; })) return "4col";
  return "2col";
}
function detShuffle(list, seedStr) {
  var out = list.slice();
  if (out.length <= 1) return out;
  var h = 2166136261 >>> 0;
  var s = String(seedStr || "wisaa");
  for (var k = 0; k < s.length; k++) h = Math.imul(h ^ s.charCodeAt(k), 16777619) >>> 0;
  for (var i = out.length - 1; i > 0; i--) {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
    var j = h % (i + 1);
    var tmp = out[i]; out[i] = out[j]; out[j] = tmp;
  }
  if (out.length > 1 && out.every(function(v, idx) { return v === list[idx]; })) {
    out = out.slice(1).concat(out.slice(0, 1));
  }
  return out;
}
function cleanFormLabel(raw, isLtr) {
  if (!raw) return "";
  var s = String(raw).trim();
  var m = /^FORM[-\s]*(.+)$/i.exec(s);
  if (m) return isLtr ? "Form (" + m[1].trim() + ")" : "النموذج (" + m[1].trim() + ")";
  return s;
}
var SCI_SUB_MAP = { "₀": "0", "₁": "1", "₂": "2", "₃": "3", "₄": "4", "₅": "5", "₆": "6", "₇": "7", "₈": "8", "₉": "9", "₊": "+", "₋": "−" };
var SCI_SUP_MAP = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9", "⁺": "+", "⁻": "−" };
var _SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻", _SUB = "₀₁₂₃₄₅₆₇₈₉₊₋", _SS = _SUP + _SUB;
var _ANY_SUP = "(?:[" + _SUP + "]+|\\^[±−-]?[0-9]+)";
var _SI = "(?:kg·m\\/s(?:[²³]|\\^[23])?|m\\/s(?:[²³]|\\^[23])?|km\\/h|kJ\\/mol|J\\/mol|g\\/mol|mol\\/L|kg\\/m(?:³|\\^3)|m·s" + _ANY_SUP + "|°[CF]|mol|kg|mg|km|cm|mm|mL|Hz|kPa|Pa|eV|kJ|m|g|s|N|J|W|V|A|L|K|Ω)";
var _CST = "(?:\\((?:aq|s|l|g)\\))?";
var _CSP = "(?:[0-9]{1,3})?(?:[" + _SS + "]{1,6})?[A-Z][a-z]?(?:[" + _SS + "]{1,4})?(?:(?:[A-Z][a-z]?|\\([A-Za-z" + _SS + "]{1,12}\\))(?:[" + _SS + "]{1,4})?){0,8}" + _CST;
var _CRXN = _CSP + "(?:\\s*\\+\\s*" + _CSP + "){0,4}\\s*[→⇌↔⇄]\\s*" + _CSP + "(?:\\s*\\+\\s*" + _CSP + "){0,4}";
var _CSPEC = "(?:[" + _SS + "]{1,6}[A-Z][a-z]?|[0-9]{1,3}[A-Z][a-z]?(?:[" + _SS + "]{1,4})?(?:(?:[A-Z][a-z]?|\\([A-Za-z" + _SS + "]{1,12}\\))(?:[" + _SS + "]{1,4})?){0,6}|[A-Z][a-z]?\\([A-Za-z" + _SS + "]{1,12}\\)[" + _SS + "]{1,4}|[A-Z][a-z]?(?:[" + _SS + "]{1,4})(?:(?:[A-Z][a-z]?|\\([A-Za-z" + _SS + "]{1,12}\\))(?:[" + _SS + "]{1,4})?){0,6}|(?:[A-Z][a-z]?){1,6}[" + _SS + "]{1,4}(?:(?:[A-Z][a-z]?|\\([A-Za-z" + _SS + "]{1,12}\\))(?:[" + _SS + "]{1,4})?){0,4})" + _CST;
var _EXCEL = "(?:=[A-Za-z]{2,16}(?:\\([A-Za-z0-9_:$.,;+\\-*\\/\\s=<>!\"']{1,48}\\))?|[A-Za-z]{2,16}\\([A-Za-z]{1,3}[0-9]{1,4}:[A-Za-z]{1,3}[0-9]{1,4}\\))";
var _SASSIGN = "Δ?[A-Za-zμµ](?:_[A-Za-z0-9]{1,2})?[" + _SUP + "]?\\s*[=≈∝]\\s*[±−-]?[0-9]+(?:\\.[0-9]+)?(?:\\/[A-Za-z0-9" + _SUP + "]+|\\s*[×·]\\s*10" + _ANY_SUP + ")?(?:\\s*,\\s*Δ?[A-Za-zμµ](?:_[A-Za-z0-9]{1,2})?[" + _SUP + "]?\\s*[=≈∝]\\s*[±−-]?[0-9]+(?:\\.[0-9]+)?){0,4}(?:\\s*" + _SI + ")?(?![A-Za-z0-9_\\/])";
var _SNOT = "(?:[±−-]?[0-9]+(?:\\.[0-9]+)?\\s*[×·]\\s*)?10" + _ANY_SUP + "(?:\\s*" + _SI + ")?(?![A-Za-z0-9_])";
var _SCARET = "[A-Za-zμµ](?:_[A-Za-z0-9]{1,2})?\\^[±−-]?[0-9]+(?:\\s*[×·÷\\/+−\\-=≈]\\s*(?:[A-Za-zμµ](?:_[A-Za-z0-9]{1,2})?" + _ANY_SUP + "?|[0-9]+(?:\\.[0-9]+)?" + _ANY_SUP + "?)){0,6}(?![A-Za-z0-9_])";
var _SQTY = "[±−-]?[0-9]+(?:\\.[0-9]+)?\\s*" + _SI + "(?![A-Za-z0-9_])";
var _SUNIT = "(?:kg·m\\/s(?:[²³]|\\^[23])?|m\\/s(?:[²³]|\\^[23])?|km\\/h|kJ\\/mol|J\\/mol|g\\/mol|mol\\/L|kg\\/m(?:³|\\^3)|m·s" + _ANY_SUP + ")(?![A-Za-z0-9_])";
var _SVAREQ = "Δ?[A-Za-zμµ]_[A-Za-z0-9]{1,2}[" + _SUP + "]?(?:\\s*[=≈∝+−\\-×÷·\\/]\\s*(?:Δ?[A-Za-zμµ](?:_[A-Za-z0-9]{1,2})?[" + _SUP + "]?|[0-9]+(?:\\.[0-9]+)?(?:\\s*" + _SI + ")?|\\([^()]{1,24}\\))){1,6}(?![A-Za-z0-9_])";
var SCI_KEEP_RE = /[A-Za-zμµΔ→⇌↔⇄^₀₁₂₃₄₅₆₇₈₉₊₋⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]/;
var SCI_SPAN_RE = new RegExp("(?:" + [
  "https?:\\/\\/[^\\s<>()\\[\\]\"'،؛]+",
  "[A-Za-z]:\\\\[^\\s<>()\"'،؛]+",
  "[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+",
  _EXCEL, _CRXN, _SVAREQ, _SASSIGN, _SNOT, _SCARET, _SQTY, _SUNIT, _CSPEC,
  "\\b[A-Z]{1,2}[1-9][0-9]{0,3}(?::[A-Z]{1,2}[1-9][0-9]{0,3})?\\b",
  "\\b[A-Za-z]{2,12}-[A-Za-z0-9_-]*\\d[A-Za-z0-9_-]*\\b"
].join("|") + ")", "g");
var INTERNAL_ID_STRIP_RE = /(?:^|\s*[·|—–-]\s*)(?:معرّف النسخة\s*:\s*)?(?:(?:cv_asm|rj|asm|ver|op)_[A-Za-z0-9_-]+|ws-[A-Za-z0-9_-]+)|(?:معرّف النسخة\s*:\s*)?\b(?:(?:cv_asm|rj|asm|ver|op)_[A-Za-z0-9_-]+|ws-[A-Za-z0-9_-]+)\b/gi;
var DEV_TOKEN_STRIP_RE = /\(\s*(?:عينة|نموذج)\s*V\d+\s*\)|\(\s*K0\d\s*\)|(?:^|\s*[—–\-|·]\s*)(?:وضع\s+توفير\s+الحبر|توفير\s+الحبر|Ink-?Saver|(?:عينة|نموذج)\s*V\d+|نموذج\s+الكليشة\s+السعودية(?:\s+المفصلة)?|\bK0[1-9]\b|\bV[6-9]\b)|\bK0[1-9]\b|\bV[6-9]\b|نموذج\s+الكليشة\s+السعودية(?:\s+المفصلة)?|وضع\s+توفير\s+الحبر|توفير\s+الحبر|Ink-?Saver/gi;
function stripInternalIds(s) {
  return String(s == null ? "" : s)
    .replace(INTERNAL_ID_STRIP_RE, "")
    .replace(DEV_TOKEN_STRIP_RE, "")
    .replace(/\(\s*\)/g, "")
    .replace(/^[\s·|—–-]+|[\s·|—–-]+$/g, "")
    .replace(/\s*[—–-]\s*[—–-]\s*/g, " — ")
    .replace(/\s{2,}/g, " ")
    .trim();
}
function stripConflictingYearTag(s, examYear) {
  var txt = String(s == null ? "" : s).trim();
  if (!txt) return "";
  var ey = toEnDigits(examYear || "").replace(/[^\d]/g, "");
  // Remove embedded textbook edition tags like "(5th Primary, 1447H)" or "طبعة 1447هـ" when they conflict with examYear
  if (ey) {
    txt = txt.replace(/\(([^()]*?),\s*(14[45]\d|١٤[٤٥][٠-٩])\s*[Hhهـ]*\)/g, function(m, prefix, yr) {
      return toEnDigits(yr) !== ey ? "(" + prefix.trim() + ")" : m;
    });
  }
  return txt.replace(/\s{2,}/g, " ").trim();
}
function digits(v, mode) {
  var s = String(v);
  if (mode === "auto") return s;
  if (mode === "en") {
    return s.replace(/[٠-٩]/g, function(d) { return String(AR.indexOf(d)); }).replace(/٫/g, ".");
  }
  var toAr = function(t) {
    return t.replace(/(\d)\.(\d)/g, "$1٫$2").replace(/\d/g, function(d) { return AR[d]; });
  };
  if (!SCI_KEEP_RE.test(s)) return toAr(s);
  var out = "", last = 0, m;
  SCI_SPAN_RE.lastIndex = 0;
  while ((m = SCI_SPAN_RE.exec(s)) !== null) {
    if (m.index > last) out += toAr(s.slice(last, m.index));
    out += m[0];
    last = m.index + m[0].length;
  }
  if (last < s.length) out += toAr(s.slice(last));
  return out;
}
function numMode(mode, isLtr) {
  if (mode === "en") return "en";
  if (mode === "ar") return "ar";
  return isLtr ? "en" : "ar";
}
function normMode(mode) {
  return mode === "en" || mode === "auto" ? mode : "ar";
}
function el(tag, cls, text) {
  var n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== void 0 && text !== null) n.textContent = String(text);
  return n;
}
function optText(o) {
  return o && typeof o === "object" ? String(o.text == null ? "" : o.text) : String(o == null ? "" : o);
}
function optId(o, i) {
  return o && typeof o === "object" && o.id ? o.id : "opt_" + (i + 1);
}
function qFamily(q) {
  var t = String(q && q.type || "mcq");
  return t === "true_false" ? "tf" : t === "reading_comprehension" ? "reading" : MAP_TYPES.indexOf(t) >= 0 ? "match" : SEQ_TYPES.indexOf(t) >= 0 ? "order" : OPTION_TYPES.indexOf(t) >= 0 ? "mcq" : "written";
}
function resolveItemPoints(items, explicitTotal) {
  var hasExplicit = items.some(function(q) { return q && Number.isFinite(Number(q.points)) && Number(q.points) > 0; });
  if (hasExplicit) {
    var raw = items.map(function(q) {
      if (q && q.type === "reading_comprehension" && Array.isArray(q.subQuestions) && q.subQuestions.length) {
        var sqHas = q.subQuestions.some(function(sq) { return Number.isFinite(Number(sq && sq.points)) && Number(sq.points) > 0; });
        if (sqHas) return r2(q.subQuestions.reduce(function(s, sq) { return s + (Number(sq && sq.points) > 0 ? Number(sq.points) : 1); }, 0));
      }
      return q && Number.isFinite(Number(q.points)) && Number(q.points) > 0 ? r2(Number(q.points)) : 1;
    });
    var sum = r2(raw.reduce(function(a, b) { return a + b; }, 0));
    var exp = Number(explicitTotal);
    if (!Number.isFinite(exp) || exp <= 0 || Math.abs(exp - sum) < 0.01) {
      return { pts: raw, total: sum };
    }
    var scale = exp / (sum || 1);
    var scaled = raw.map(function(p) { return r2(p * scale); });
    return { pts: scaled, total: r2(exp) };
  }
  var tot = Number.isFinite(Number(explicitTotal)) && Number(explicitTotal) > 0 ? r2(Number(explicitTotal)) : items.length;
  return { pts: pointsFor(items.length, tot), total: tot };
}
function groupExamSections(items, totalMarks, mode, isLtr, itemPts) {
  var gs = [];
  var nm = numMode(mode, !!isLtr);
  var pts = Array.isArray(itemPts) && itemPts.length === items.length ? itemPts : pointsFor(items.length, totalMarks);
  items.forEach(function(q, idx) {
    var f = qFamily(q), sid = q && q.sectionId ? String(q.sectionId).trim() : "", l = gs[gs.length - 1];
    if (l && (sid ? l.sectionId === sid : (!l.sectionId && l.family === f))) {
      l.items.push({ q: q, idx: idx, pts: pts[idx] });
      if (!l.wordBank && Array.isArray(q && q.sectionWordBank) && q.sectionWordBank.length) l.wordBank = q.sectionWordBank;
      if (!l.sectionKind && q && q.sectionKind) l.sectionKind = String(q.sectionKind).trim();
    } else {
      gs.push({
        family: f,
        sectionId: sid,
        sectionKind: q && q.sectionKind ? String(q.sectionKind).trim() : "",
        pageBreakBefore: Boolean(q && q.pageBreakBefore),
        customTitle: q && q.sectionTitle ? String(q.sectionTitle).trim() : "",
        customInst: q && q.sectionInstructions ? String(q.sectionInstructions).trim() : "",
        wordBank: Array.isArray(q && q.sectionWordBank) && q.sectionWordBank.length ? q.sectionWordBank : null,
        items: [{ q: q, idx: idx, pts: pts[idx] }]
      });
    }
  });
  return gs.map(function(g, gi) {
    var m = r2(g.items.reduce(function(s, it) { return s + (Number(it.pts) || 0); }, 0));
    var firstW = g.items.length ? g.items[0].pts : 0;
    var uniform = g.items.length > 0 && g.items.every(function(it) { return Math.abs((Number(it.pts) || 0) - firstW) < 0.001; });
    var breakdownAr = uniform && g.items.length > 1
      ? digits(g.items.length, numMode(mode, false)) + " " + itemsWordAr(g.items.length) + " × " + digits(firstW, numMode(mode, false)) + " = " + digits(m, numMode(mode, false)) + " " + marksWord(m, false)
      : digits(g.items.length, numMode(mode, false)) + " " + itemsWordAr(g.items.length) + " — " + digits(m, numMode(mode, false)) + " " + marksWord(m, false);
    var breakdownEn = uniform && g.items.length > 1
      ? digits(g.items.length, numMode(mode, true)) + " items × " + digits(firstW, numMode(mode, true)) + " = " + digits(m, numMode(mode, true)) + " " + marksWord(m, true)
      : digits(g.items.length, numMode(mode, true)) + " item" + (g.items.length === 1 ? "" : "s") + " — " + digits(m, numMode(mode, true)) + " " + marksWord(m, true);
    var mt = SEC_META[g.family] || SEC_META.written;
    return {
      family: g.family,
      sectionId: g.sectionId,
      sectionKind: g.sectionKind,
      pageBreakBefore: g.pageBreakBefore,
      items: g.items,
      secIdx: gi,
      ordAr: SEC_ORD_AR[gi] || digits(gi + 1, nm),
      titleAr: stripInternalIds(g.customTitle) || mt[0],
      instAr: stripInternalIds(g.customInst) || mt[1],
      titleEn: stripInternalIds(g.customTitle) || mt[2],
      instEn: stripInternalIds(g.customInst) || mt[3],
      wordBank: g.wordBank,
      marks: m,
      uniformWeight: uniform ? firstW : null,
      weightBreakdownAr: breakdownAr,
      weightBreakdownEn: breakdownEn
    };
  });
}
function appendMarkPaths(parent) {
  var NS = "http://www.w3.org/2000/svg";
  MARK_PATHS.forEach(function(pair) {
    var p = document.createElementNS(NS, "path");
    p.setAttribute("d", pair[0]);
    p.setAttribute("fill", pair[1]);
    if (pair[2]) { p.setAttribute("fill-rule", pair[2]); p.setAttribute("clip-rule", pair[2]); }
    parent.appendChild(p);
  });
}
function resolveGenderLabels(studentGender, staffGender) {
  var sg = studentGender === "boys" || studentGender === "girls" ? studentGender : "neutral";
  var st = staffGender === "male" || staffGender === "female" ? staffGender : "neutral";
  return {
    studentGender: sg,
    staffGender: st,
    studentLabelAr: sg === "boys" ? "اسم الطالب :" : sg === "girls" ? "اسم الطالبة :" : "اسم الطالب / الطالبة :",
    studentShortAr: sg === "boys" ? "اسم الطالب" : sg === "girls" ? "اسم الطالبة" : "اسم الطالب/ة",
    closingBannerAr: sg === "girls" ? "انتهت الأسئلة — مع تمنياتنا لكنّ بالتوفيق والنجاح" : "انتهت الأسئلة — مع تمنياتنا لكم بالتوفيق والنجاح",
    teacherLabelAr: st === "male" ? "معلم المادة: " : st === "female" ? "معلمة المادة: " : "معلم/ة المادة: ",
    teacherShortAr: st === "male" ? "المعلم" : st === "female" ? "المعلمة" : "المعلم/ة",
    principalLabelAr: st === "male" ? "مدير المدرسة: " : st === "female" ? "مديرة المدرسة: " : "مدير/ة المدرسة: ",
    coordinatorLabelAr: st === "male" ? "المنسق التربوي: " : st === "female" ? "المنسقة التربوية: " : "المنسق/ة التربوي: ",
    reviewerPrincipalAr: st === "male" ? "المراجع / مدير المدرسة: " : st === "female" ? "المراجعة / مديرة المدرسة: " : "المراجع/ة / مدير/ة المدرسة: ",
    graderShortAr: st === "male" ? "اسم المصحح" : st === "female" ? "اسم المصححة" : "اسم المصحح/ة",
    graderSigAr: st === "male" ? "اسم المصحح وتوقيعه" : st === "female" ? "اسم المصححة وتوقيعها" : "اسم المصحح/ة والتوقيع",
    reviewerSigAr: st === "male" ? "اسم المراجع وتوقيعه" : st === "female" ? "اسم المراجعة وتوقيعها" : "اسم المراجع/ة والتوقيع",
    auditorSigAr: st === "male" ? "اسم المدقق وتوقيعه" : st === "female" ? "اسم المدققة وتوقيعها" : "اسم المدقق/ة والتوقيع",
    graderCompactAr: st === "male" ? "المصحح وتوقيعه" : st === "female" ? "المصححة وتوقيعها" : "المصحح/ة والتوقيع",
    reviewerCompactAr: st === "male" ? "المراجع وتوقيعه" : st === "female" ? "المراجعة وتوقيعها" : "المراجع/ة والتوقيع",
    auditorCompactAr: st === "male" ? "المدقق وتوقيعه" : st === "female" ? "المدققة وتوقيعها" : "المدقق/ة والتوقيع"
  };
}
function resolveSaudiCtx(sheet, o, tpl) {
  var hdr = o.header || o.hdr || "saudi";
  var isSaudi = hdr === "saudi" || o.template === "saudi" || o.tpl === "saudi";
  var min = isSaudi && o.ministry === true;
  var s = function(v, d) { return v !== void 0 && v !== null ? String(v).trim() : d || ""; };
  var rawLogo = typeof o.logoDataUrl === "string" ? o.logoDataUrl.trim() : "";
  var logoDataUrl = isSaudi && rawLogo.length <= 22e4 && SAFE_LOGO_RE.test(rawLogo) ? rawLogo : "";
  var tplChoice = o.clicheTemplate || o.mirror || "compact";
  var mirror = tplChoice === "detailed" ? "detailed" : "compact";
  var g = resolveGenderLabels(o.studentGender, o.staffGender);
  // Independent exam academic year (strictly decoupled from textbook curriculum edition)
  var examYear = isSaudi ? (s(o.examYear) || s(o.year) || "١٤٤٨ هـ") : "";
  return {
    isSaudi: isSaudi,
    ministry: min,
    border: isSaudi ? o.border !== false : Boolean(o.border),
    sigTable: isSaudi ? (o.sigTable !== void 0 ? Boolean(o.sigTable) : tpl === "exam") : false,
    basmala: isSaudi ? (o.basmala !== void 0 ? Boolean(o.basmala) : true) : false,
    mirror: mirror,
    gender: g,
    logoDataUrl: logoDataUrl,
    gov1: min ? stripInternalIds(s(o.gov1, S_GOV1)) : "",
    gov2: min ? stripInternalIds(s(o.gov2, S_GOV2)) : "",
    eduDir: isSaudi ? stripInternalIds(s(o.eduDir)) : "",
    eduOffice: isSaudi ? stripInternalIds(s(o.eduOffice)) : "",
    school: stripInternalIds(s(o.schoolName || o.school)),
    teacher: stripInternalIds(s(o.teacher)),
    principal: isSaudi ? stripInternalIds(s(o.principal)) : "",
    term: isSaudi ? s(o.term, sheet.termLabel || "الفصل الدراسي الأول") : "",
    examYear: examYear,
    year: examYear,
    round: isSaudi ? s(o.round, "الدور الأول") : "",
    day: isSaudi ? s(o.day) : "",
    period: isSaudi ? (o.period !== void 0 ? s(o.period) : tpl === "exam" ? "الأولى" : "") : "",
    duration: isSaudi ? s(o.duration) || "٤٥ دقيقة" : "",
    date: s(o.date),
    subject: stripInternalIds(s(o.subject) || sheet.subjectLabel || "—"),
    grade: stripConflictingYearTag(stripInternalIds(s(o.grade) || sheet.gradeLabel || "—"), examYear)
  };
}
function mkScoreFrac(val, nm) {
  var sp = el("span", "cp-m-score w-ltr-iso");
  sp.setAttribute("dir", "ltr");
  sp.appendChild(el("span", "cp-m-blank"));
  sp.appendChild(el("span", "", "/"));
  sp.appendChild(el("b", "", digits(val, nm)));
  return sp;
}
function buildSaudiCliche(ctx, cfg) {
  var isLtr = !!cfg.isLtr, mode = cfg.mode, nm = numMode(mode, isLtr);
  var isDetailed = ctx.mirror === "detailed";
  var wrap = el("div", "cp-saudi-cliche" + (isDetailed ? " cp-saudi-cliche--detailed" : " cp-saudi-cliche--compact"));
  wrap.setAttribute("dir", isLtr ? "ltr" : "rtl");
  if (cfg.inPlaceKey) {
    var badge = el("div", "cp-inplace-badge", isLtr ? "Answer Key — Teacher Copy" : "للمعلّم فقط — نموذج الإجابة");
    badge.setAttribute("role", "status");
    wrap.appendChild(badge);
  }
  var t1 = el("header", "cp-cliche-t1" + (isDetailed ? " cp-cliche-t1--detailed" : " cp-cliche-t1--compact"));
  var org = el("div", "cp-sh-col cp-sh-org"), mid = el("div", "cp-sh-col cp-sh-m"), meta = el("div", "cp-sh-col cp-sh-meta-col");
  var g1 = ctx.gov1 ? (isLtr && ctx.gov1 === S_GOV1 ? "Kingdom of Saudi Arabia" : digits(ctx.gov1, mode)) : "";
  var g2 = ctx.gov2 ? digits(ctx.gov2, mode) : "";
  if (g1) org.appendChild(el("div", "cp-sh-gov", g1));
  if (g2) org.appendChild(el("div", "cp-sh-gov", g2));
  if (ctx.eduDir) {
    org.appendChild(el("div", "cp-sh-line", isLtr ? ctx.eduDir : digits(ctx.eduDir, mode)));
  } else {
    var dirRow = el("div", "cp-sh-line cp-sh-fill-line");
    dirRow.appendChild(el("span", "", isLtr ? "Education Directorate:" : "إدارة التعليم:"));
    dirRow.appendChild(el("i", "cp-dot-fill"));
    org.appendChild(dirRow);
  }
  if (ctx.eduOffice) org.appendChild(el("div", "cp-sh-line", isLtr ? ctx.eduOffice : digits(ctx.eduOffice, mode)));
  if (ctx.school) {
    org.appendChild(el("div", "cp-sh-line", isLtr ? "School: " + ctx.school : "المدرسة: " + digits(ctx.school, mode)));
  } else {
    var schRow = el("div", "cp-sh-line cp-sh-fill-line");
    schRow.appendChild(el("span", "", isLtr ? "School:" : "المدرسة:"));
    schRow.appendChild(el("i", "cp-dot-fill"));
    org.appendChild(schRow);
  }
  if (!isLtr && ctx.basmala) mid.appendChild(el("div", "cp-sh-basmala", "بسم الله الرحمن الرحيم"));
  if (ctx.logoDataUrl) {
    var lg = document.createElement("img");
    lg.className = "cp-sh-logo";
    lg.src = ctx.logoDataUrl;
    lg.alt = "";
    mid.appendChild(lg);
  }
  mid.appendChild(el("h2", "cp-title", isLtr ? cfg.title || "Exam Sheet" : digits(cfg.title || "ورقة أسئلة", mode)));
  if (cfg.isKey && !cfg.inPlaceKey) mid.appendChild(el("div", "cp-sh-subtag", isLtr ? "Answer Key — Teacher Copy" : "نموذج الإجابة"));
  else if (cfg.tplTag) mid.appendChild(el("div", "cp-sh-subtag", cfg.tplTag));
  var enT = EN_TERM[ctx.term] || ctx.term, enR = EN_ROUND[ctx.round] || ctx.round, enY = toEnDigits(ctx.year).replace(/هـ/g, "H").trim();
  var termLine = isLtr ? enT + (enR ? " (" + enR + ")" : "") + (enY ? " — " + enY : "") : digits(ctx.term, mode) + (ctx.round ? " (" + digits(ctx.round, mode) + ")" : "");
  if (termLine) mid.appendChild(el("div", "cp-sh-meta", termLine));
  if (!isLtr && ctx.year) mid.appendChild(el("div", "cp-sh-meta", "العام الدراسي " + digits(ctx.year, mode)));
  if (cfg.formBadge) mid.appendChild(el("div", "cp-sh-form", cfg.formBadge));
  var enP = ctx.period ? EN_PERIOD[ctx.period] || ctx.period : "";
  var enDur = toEnDigits(ctx.duration).replace(/دقائق|دقيقة/g, "min").replace(/ساعات|ساعة/g, "hr").trim();
  var kvList = isLtr
    ? [["Subject:", EN_SUBJ[ctx.subject] || ctx.subject], ["Grade:", EN_GRADE[ctx.grade] || ctx.grade], ["Day:", ctx.day || "............"], ["Date:", ctx.date || "\u00a0\u00a0\u00a0\u00a0/\u00a0\u00a0\u00a0\u00a0/ 1448 H", 1], enP ? ["Period:", enP] : null, ["Time:", enDur], [cfg.isKey && !cfg.inPlaceKey ? "Questions:" : "Pages:", digits(cfg.isKey && !cfg.inPlaceKey ? cfg.count : cfg.pages, nm), 0, !(cfg.isKey && !cfg.inPlaceKey)]]
    : [["المادة :", digits(ctx.subject, mode)], ["الصف :", digits(ctx.grade, mode)], ["اليوم :", ctx.day ? digits(ctx.day, mode) : "................"], ["التاريخ :", ctx.date ? digits(ctx.date, mode) : (nm === "en" ? "\u00a0\u00a0\u00a0\u00a0/\u00a0\u00a0\u00a0\u00a0/ 1448 H" : "\u00a0\u00a0\u00a0\u00a0/\u00a0\u00a0\u00a0\u00a0/ ١٤٤٨ هـ"), 1], ctx.period ? ["الفترة :", digits(ctx.period, mode)] : null, ["الزمن :", digits(ctx.duration, mode)], [cfg.isKey && !cfg.inPlaceKey ? "عدد الأسئلة :" : "عدد الصفحات :", digits(cfg.isKey && !cfg.inPlaceKey ? cfg.count : cfg.pages, nm), 0, !(cfg.isKey && !cfg.inPlaceKey)]];
  kvList.forEach(function(row) {
    if (!row) return;
    var d = el("div", "cp-sh-kv" + (row[2] ? " cp-sh-date-kv" : ""));
    d.appendChild(el("b", "", row[0]));
    var valSp = el("span", "", row[1]);
    if (row[3]) valSp.setAttribute("data-pages-val", "1");
    d.appendChild(valSp);
    meta.appendChild(d);
  });
  t1.appendChild(org);
  t1.appendChild(mid);
  t1.appendChild(meta);
  wrap.appendChild(t1);
  if ((!cfg.isKey || cfg.inPlaceKey) && cfg.showStudent) {
    var showInlineScore = !isDetailed && !ctx.sigTable;
    var t2 = el("div", "cp-cliche-t2" + (showInlineScore ? " cp-cliche-t2--compact" : ""));
    var studentCols = isLtr
      ? ["Student Name:", "Class:", "Seat No.:"]
      : [ctx.gender.studentLabelAr, "الصف / الفصل :", "رقم الجلوس :"];
    studentCols.forEach(function(lbl) {
      var cell = el("div", "cp-ss-cell");
      cell.appendChild(el("b", "", lbl));
      cell.appendChild(el("span", "cp-ss-fill"));
      t2.appendChild(cell);
    });
    if (showInlineScore) {
      var scoreCell = el("div", "cp-ss-cell cp-ss-score");
      scoreCell.appendChild(el("b", "", isLtr ? "Score:" : "الدرجة :"));
      scoreCell.appendChild(mkScoreFrac(cfg.total, nm));
      t2.appendChild(scoreCell);
    }
    wrap.appendChild(t2);
  }
  if ((!cfg.isKey || cfg.inPlaceKey) && ctx.sigTable) {
    var secs = Array.isArray(cfg.sections) && cfg.sections.length ? cfg.sections : [{ marks: cfg.total, ordAr: "الأول", secIdx: 0 }];
    if (isDetailed) {
      var dtbl = el("table", "cp-cliche-mirror cp-mirror--detailed"), dcg = el("colgroup"), dth = el("thead"), dtb = el("tbody");
      // 5A/5AK exact column ratios: [56.8, 17.3, 46.9, 21.5, 21.5, 21.5]mm in logical RTL/LTR order -> [21.5, 21.5, 21.5, 46.9, 17.3, 56.8]mm visually in RTL!
      ["30.6%", "9.3%", "25.3%", "11.6%", "11.6%", "11.6%"].forEach(function(w) {
        var c = el("col");
        c.style.width = w;
        dcg.appendChild(c);
      });
      var dh = isLtr
        ? ["Question", "Mark", "Digits", "Words", "Grader & Sig.", "Reviewer & Sig.", "Auditor & Sig.", "Total"]
        : ["السؤال", "الدرجة", "رقماً", "كتابةً", ctx.gender.graderCompactAr, ctx.gender.reviewerCompactAr, ctx.gender.auditorCompactAr, "المجموع"];
      var hr1 = el("tr"), hr2 = el("tr");
      var thQ = el("th", "", dh[0]); thQ.rowSpan = 2;
      var thM = el("th", "", dh[1]); thM.colSpan = 2;
      var thS1 = el("th", "", dh[4]); thS1.rowSpan = 2;
      var thS2 = el("th", "", dh[5]); thS2.rowSpan = 2;
      var thS3 = el("th", "", dh[6]); thS3.rowSpan = 2;
      hr1.appendChild(thQ); hr1.appendChild(thM); hr1.appendChild(thS1); hr1.appendChild(thS2); hr1.appendChild(thS3);
      hr2.appendChild(el("th", "", dh[2]));
      hr2.appendChild(el("th", "", dh[3]));
      dth.appendChild(hr1); dth.appendChild(hr2);
      secs.forEach(function(sec, idx) {
        var tr = el("tr"), tdL = el("td"), tdN = el("td");
        var secLbl = isLtr ? ("Q" + digits(idx + 1, nm) + ": " + (sec.titleEn || "")) : ("س" + digits(idx + 1, nm) + ": " + (sec.titleAr || ""));
        tdL.appendChild(el("b", "", secLbl));
        tdN.appendChild(mkScoreFrac(sec.marks, nm));
        tr.appendChild(tdL); tr.appendChild(tdN); tr.appendChild(el("td", "", ""));
        if (idx === 0) {
          for (var s = 0; s < 3; s++) {
            var tds = el("td", "cp-m-sig");
            tds.rowSpan = secs.length;
            tr.appendChild(tds);
          }
        }
        dtb.appendChild(tr);
      });
      var trTot = el("tr", "cp-sig-tot"), tdTL = el("td"), tdTN = el("td");
      tdTL.appendChild(el("b", "", dh[7]));
      tdTN.appendChild(mkScoreFrac(cfg.total, nm));
      trTot.appendChild(tdTL); trTot.appendChild(tdTN);
      for (var k = 0; k < 4; k++) trTot.appendChild(el("td", "", ""));
      dtb.appendChild(trTot);
      dtbl.appendChild(dcg); dtbl.appendChild(dth); dtbl.appendChild(dtb);
      wrap.appendChild(dtbl);
    } else {
      if (secs.length > 1) {
        var strip = el("div", "cp-mirror-strip");
        secs.forEach(function(sec, idx) {
          var c = el("div", "cp-ms-cell");
          c.appendChild(el("b", "", (isLtr ? "Q" : "س") + digits(idx + 1, nm) + (isLtr ? ":" : " :")));
          c.appendChild(mkScoreFrac(sec.marks, nm));
          strip.appendChild(c);
        });
        var tc = el("div", "cp-ms-cell cp-ms-tot");
        tc.appendChild(el("b", "", isLtr ? "Total:" : "المجموع :"));
        tc.appendChild(mkScoreFrac(cfg.total, nm));
        strip.appendChild(tc);
        wrap.appendChild(strip);
      }
      var ctbl = el("table", "cp-cliche-mirror cp-mirror--compact"), ccg = el("colgroup"), cth = el("thead"), ctb = el("tbody");
      ["14%", "18%", "22%", "22%", "24%"].forEach(function(w) {
        var c = el("col");
        c.style.width = w;
        ccg.appendChild(c);
      });
      var ch = isLtr
        ? ["Mark (Digits)", "Mark (Words)", "Grader Name & Sig.", "Reviewer Name & Sig.", "Auditor Name & Sig."]
        : ["الدرجة رقماً", "الدرجة كتابةً", ctx.gender.graderSigAr, ctx.gender.reviewerSigAr, ctx.gender.auditorSigAr];
      var chr = el("tr");
      ch.forEach(function(t) { chr.appendChild(el("th", "", t)); });
      cth.appendChild(chr);
      var cwr = el("tr", "cp-mirror-write"), cw0 = el("td");
      cw0.appendChild(mkScoreFrac(cfg.total, nm));
      cwr.appendChild(cw0);
      for (var j = 0; j < 4; j++) cwr.appendChild(el("td", "", ""));
      ctb.appendChild(cwr);
      ctbl.appendChild(ccg); ctbl.appendChild(cth); ctbl.appendChild(ctb);
      wrap.appendChild(ctbl);
    }
  }
  return wrap;
}
function buildDetailedCoverPage(ctx, cfg) {
  var isLtr = !!cfg.isLtr, mode = cfg.mode, nm = numMode(mode, false);
  var nmDisp = numMode(mode, isLtr);
  var cover = el("section", "cp-cover-page" + (cfg.inPlaceKey ? " cp-cover-page--key" : ""));
  cover.setAttribute("dir", "rtl");
  cover.setAttribute("data-cover-page", "1");
  var secs = Array.isArray(cfg.sections) && cfg.sections.length ? cfg.sections : [{ marks: cfg.total, ordAr: "الأول", titleAr: "الأسئلة", titleEn: "Questions", secIdx: 0 }];
  var formCodeClean = cfg.formCode || (isLtr ? "A" : "أ");
  var showFormInBanner = Boolean(cfg.formBadge || (cfg.showFormOnCover !== false && formCodeClean));

  // Band 1: 3-col Official Klisha Table (44.5% | 19.4% | 36.1% in RTL: Right=School/Dir, Center=Logo/Basmala, Left=Subject/Grade/Time/Pages)
  var kTbl = el("table", "cp-cov-klisha");
  var kCg = el("colgroup");
  ["44.5%", "19.4%", "36.1%"].forEach(function(w) { var c = el("col"); c.style.width = w; kCg.appendChild(c); });
  kTbl.appendChild(kCg);
  var kTb = el("tbody"), kTr = el("tr");

  // Right Cell (School / Directorate — NO hardcoded ministry default!)
  var tdOrg = el("td", "cp-cov-cell cp-cov-org");
  if (ctx.gov1) tdOrg.appendChild(el("div", "cp-cov-gov", digits(ctx.gov1, mode)));
  if (ctx.gov2) tdOrg.appendChild(el("div", "cp-cov-gov", digits(ctx.gov2, mode)));
  if (ctx.eduDir) {
    tdOrg.appendChild(el("div", "cp-cov-org-line", digits(ctx.eduDir, mode)));
  } else {
    var dRow = el("div", "cp-cov-org-fill");
    dRow.appendChild(el("span", "", "إدارة التعليم :"));
    dRow.appendChild(el("i", "cp-dot-fill"));
    tdOrg.appendChild(dRow);
  }
  if (ctx.eduOffice) tdOrg.appendChild(el("div", "cp-cov-org-line", digits(ctx.eduOffice, mode)));
  if (ctx.school) {
    tdOrg.appendChild(el("div", "cp-cov-org-line cp-cov-school-name", digits(ctx.school, mode)));
  } else {
    var sRow = el("div", "cp-cov-org-fill");
    sRow.appendChild(el("span", "", "المدرسة :"));
    sRow.appendChild(el("i", "cp-dot-fill"));
    tdOrg.appendChild(sRow);
  }

  // Center Cell (Optional Basmala + Authorized uploaded school logo ONLY when explicitly uploaded!)
  var tdMid = el("td", "cp-cov-cell cp-cov-mid");
  if (ctx.basmala) tdMid.appendChild(el("div", "cp-cov-basmala", "بسم الله الرحمن الرحيم"));
  if (ctx.logoDataUrl) {
    var lg = document.createElement("img");
    lg.className = "cp-cov-logo";
    lg.src = ctx.logoDataUrl;
    lg.alt = "";
    tdMid.appendChild(lg);
  }

  // Left Cell (Subject / Grade / Duration / Pages)
  var tdMeta = el("td", "cp-cov-cell cp-cov-meta");
  var subjAr = ctx.subject || "—";
  var gradeAr = ctx.grade || "—";
  var durAr = digits(ctx.duration || "٤٥ دقيقة", mode);
  tdMeta.appendChild(el("div", "cp-cov-meta-line", "المادة : " + digits(subjAr, mode)));
  tdMeta.appendChild(el("div", "cp-cov-meta-line", digits(gradeAr.indexOf("الصف") === 0 ? gradeAr : ("الصف " + gradeAr), mode)));
  tdMeta.appendChild(el("div", "cp-cov-meta-line", "الزمن : " + durAr));
  var pgLine = el("div", "cp-cov-meta-line");
  pgLine.appendChild(document.createTextNode("عدد الصفحات : "));
  var pgVal = el("span", "", digits(cfg.pages, nmDisp));
  pgVal.setAttribute("data-pages-val", "1");
  pgLine.appendChild(pgVal);
  tdMeta.appendChild(pgLine);

  kTr.appendChild(tdOrg);
  kTr.appendChild(tdMid);
  kTr.appendChild(tdMeta);
  kTb.appendChild(kTr);
  kTbl.appendChild(kTb);
  cover.appendChild(kTbl);

  // Band 2: 2-Row Shaded #E7EDEF Title Banner + Independent Exam Academic Year (NEVER two conflicting years!)
  var bTbl = el("table", "cp-cov-banner");
  var bTb = el("tbody");
  var bTr1 = el("tr", "cp-cov-banner-r1"), bTd1 = el("td");
  var bannerTitle = stripConflictingYearTag(stripInternalIds(cfg.title || ("الاختبار النهائي لمادة " + subjAr)), ctx.examYear);
  if (cfg.inPlaceKey) {
    var keyPrefix = bannerTitle.indexOf("نموذج إجابة") >= 0 ? "" : "نموذج إجابة ";
    var formTail = showFormInBanner ? (" — النموذج " + formCodeClean) : "";
    var hiSpan = el("span", "cp-key-banner-hi", digits(keyPrefix + bannerTitle + formTail, mode));
    bTd1.appendChild(hiSpan);
  } else {
    var formTailS = showFormInBanner ? (" — النموذج " + formCodeClean) : "";
    bTd1.appendChild(el("strong", "", digits(bannerTitle + formTailS, mode)));
  }
  bTr1.appendChild(bTd1);
  var bTr2 = el("tr", "cp-cov-banner-r2"), bTd2 = el("td");
  var semYearLine = [
    ctx.term ? digits(ctx.term, mode) : "",
    ctx.examYear ? ("للعام الدراسي " + digits(ctx.examYear, mode)) : "",
    ctx.round ? digits(ctx.round, mode) : ""
  ].filter(Boolean).join("  —  ");
  bTd2.textContent = semYearLine;
  bTr2.appendChild(bTd2);
  bTb.appendChild(bTr1);
  bTb.appendChild(bTr2);
  bTbl.appendChild(bTb);
  cover.appendChild(bTbl);

  // Band 3: Gender-Adaptive Instructions Box (auto page count & total marks)
  var instrBox = el("div", "cp-cov-instr");
  var sg = ctx.gender.studentGender;
  var greet = sg === "girls" ? "عزيزتي الطالبة،" : sg === "boys" ? "عزيزي الطالب،" : "عزيزي الطالب / عزيزتي الطالبة،";
  var l1 = sg === "girls" ? "استعيني بالله، ثم أجيبي عن جميع الأسئلة." : sg === "boys" ? "استعن بالله، ثم أجب عن جميع الأسئلة." : "استعن بالله، ثم أجب عن جميع الأسئلة.";
  var l2 = sg === "girls" ? "اكتبي اسمك الرباعي ورقم جلوسك في المكان المخصص، وتأكدي من اكتمال صفحات الاختبار (" : sg === "boys" ? "اكتب اسمك الرباعي ورقم جلوسك في المكان المخصص، وتأكد من اكتمال صفحات الاختبار (" : "اكتب اسمك الرباعي ورقم جلوسك في المكان المخصص، وتأكد من اكتمال صفحات الاختبار (";
  var l3 = sg === "girls" ? "استخدمي القلم الأزرق فقط، وراجعي إجاباتك قبل التسليم. الدرجة الكلية: " : sg === "boys" ? "استخدم القلم الأزرق فقط، وراجع إجاباتك قبل التسليم. الدرجة الكلية: " : "استخدم القلم الأزرق فقط، وراجع إجاباتك قبل التسليم. الدرجة الكلية: ";
  instrBox.appendChild(el("p", "cp-cov-instr-greet", greet));
  instrBox.appendChild(el("p", "", l1));
  var pPages = el("p");
  pPages.appendChild(document.createTextNode(l2));
  var pVal = el("span", "", digits(cfg.pages, nmDisp));
  pVal.setAttribute("data-pages-val", "1");
  pPages.appendChild(pVal);
  pPages.appendChild(document.createTextNode(" صفحات)."));
  instrBox.appendChild(pPages);
  instrBox.appendChild(el("p", "", l3 + digits(cfg.total, nmDisp) + " " + marksWord(cfg.total, false) + "."));
  cover.appendChild(instrBox);

  // Band 4: 3-Row Student Metadata Table
  var stTbl = el("table", "cp-cov-student");
  var stCg = el("colgroup");
  ["24%", "14%", "32%", "30%"].forEach(function(w) { var c = el("col"); c.style.width = w; stCg.appendChild(c); });
  stTbl.appendChild(stCg);
  var stTb = el("tbody");
  // Row 1: Student Full Name
  var stR1 = el("tr");
  var stuFullLbl = sg === "girls" ? "اسم الطالبة رباعيًا" : sg === "boys" ? "اسم الطالب رباعيًا" : "اسم الطالب / الطالبة رباعيًا";
  stR1.appendChild(el("th", "cp-cov-st-lbl", stuFullLbl));
  var stNameTd = el("td", "cp-cov-st-val");
  stNameTd.colSpan = 3;
  stR1.appendChild(stNameTd);
  stTb.appendChild(stR1);
  // Row 2: Seat No. | Grade | Subject
  var stR2 = el("tr");
  var tdSeat = el("td", "cp-cov-st-cell");
  tdSeat.colSpan = 2;
  tdSeat.appendChild(el("b", "", "رقم الجلوس : "));
  tdSeat.appendChild(el("span", "cp-cov-dots", "................"));
  var tdGr = el("td", "cp-cov-st-cell cp-cov-st-center", digits(gradeAr.indexOf("الصف") === 0 ? gradeAr : ("الصف " + gradeAr), mode));
  var tdSub = el("td", "cp-cov-st-cell cp-cov-st-center", "المادة : " + digits(subjAr, mode));
  stR2.appendChild(tdSeat); stR2.appendChild(tdGr); stR2.appendChild(tdSub);
  stTb.appendChild(stR2);
  // Row 3: Day | Date (using independent examYear!)
  var stR3 = el("tr");
  var tdDay = el("td", "cp-cov-st-cell");
  tdDay.colSpan = 2;
  tdDay.appendChild(el("b", "", "اليوم : "));
  tdDay.appendChild(el("span", "", ctx.day ? digits(ctx.day, mode) : "...................."));
  var tdDate = el("td", "cp-cov-st-cell");
  tdDate.colSpan = 2;
  tdDate.appendChild(el("b", "", "التاريخ : "));
  var yrClean = digits(ctx.examYear || "١٤٤٨ هـ", mode);
  tdDate.appendChild(el("span", "", ctx.date ? digits(ctx.date, mode) : ("........ / ........ / " + yrClean)));
  stR3.appendChild(tdDay); stR3.appendChild(tdDate);
  stTb.appendChild(stR3);
  stTbl.appendChild(stTb);
  cover.appendChild(stTbl);

  // Band 5: Full-Height 6-Col Detailed Grading Table (ZERO default earned score!)
  var gTbl = el("table", "cp-cov-grade cp-cliche-mirror cp-mirror--detailed" + (secs.length >= 6 ? " cp-cov-grade--dense" : ""));
  gTbl.style.setProperty("--cov-sec-cnt", String(Math.max(1, secs.length)));
  var gCg = el("colgroup");
  ["30.6%", "9.3%", "25.3%", "11.6%", "11.6%", "11.6%"].forEach(function(w) { var c = el("col"); c.style.width = w; gCg.appendChild(c); });
  gTbl.appendChild(gCg);
  var gTh = el("thead"), gHr = el("tr");
  [
    "السؤال",
    "الدرجة رقمًا",
    "الدرجة كتابةً",
    ctx.gender.graderCompactAr,
    ctx.gender.reviewerCompactAr,
    ctx.gender.auditorCompactAr
  ].forEach(function(lbl) { gHr.appendChild(el("th", "", lbl)); });
  gTh.appendChild(gHr);
  gTbl.appendChild(gTh);

  var gTb = el("tbody");
  secs.forEach(function(sec, idx) {
    var tr = el("tr", "cp-cov-grade-row");
    var tdQ = el("td", "cp-cov-grade-q");
    var secName = isLtr ? (sec.titleEn || ("Question " + (idx + 1))) : ("س" + digits(idx + 1, nm) + ": " + (sec.titleAr || ""));
    tdQ.appendChild(el("div", "cp-cov-grade-qname", secName));
    tdQ.appendChild(el("div", "cp-cov-grade-qmax", "(" + digits(sec.marks, nmDisp) + ")"));
    // Earned score cell is ALWAYS empty (ZERO default earned score!)
    var tdNum = el("td", "cp-cov-grade-num", "");
    var tdWords = el("td", "cp-cov-grade-words");
    tdWords.appendChild(el("span", "cp-cov-faqat", "فقط"));
    tr.appendChild(tdQ);
    tr.appendChild(tdNum);
    tr.appendChild(tdWords);
    if (idx === 0) {
      for (var s = 0; s < 3; s++) {
        var tdSig = el("td", "cp-cov-grade-sig");
        tdSig.rowSpan = secs.length;
        tr.appendChild(tdSig);
      }
    }
    gTb.appendChild(tr);
  });
  var trTot = el("tr", "cp-sig-tot cp-cov-grade-tot");
  trTot.appendChild(el("td", "cp-cov-grade-tot-lbl", "المجموع"));
  var tdTotNum = el("td", "cp-cov-grade-tot-num");
  var fracBox = el("div", "cp-cov-tot-frac");
  fracBox.appendChild(el("span", "cp-cov-tot-top", ""));
  fracBox.appendChild(el("span", "cp-cov-tot-bot", digits(cfg.total, nmDisp)));
  tdTotNum.appendChild(fracBox);
  trTot.appendChild(tdTotNum);
  var tdTotWords = el("td", "cp-cov-grade-words");
  tdTotWords.appendChild(el("span", "cp-cov-faqat", "فقط"));
  trTot.appendChild(tdTotWords);
  for (var k = 0; k < 3; k++) trTot.appendChild(el("td", "", ""));
  gTb.appendChild(trTot);
  gTbl.appendChild(gTb);
  cover.appendChild(gTbl);

  // Band 6: Cover Signatures + Clean Cover Footer (Arabic RTL cover always uses Arabic staff labels!)
  var sigs = el("div", "cp-cov-sigs");
  var sigTeacher = el("div", "cp-cov-sig-item");
  sigTeacher.appendChild(el("strong", "", ctx.gender.teacherLabelAr));
  sigTeacher.appendChild(el("span", "", ctx.teacher || "........................"));
  var sigPrincipal = el("div", "cp-cov-sig-item");
  sigPrincipal.appendChild(el("strong", "", ctx.gender.principalLabelAr));
  sigPrincipal.appendChild(el("span", "", ctx.principal || "........................"));
  sigs.appendChild(sigTeacher);
  sigs.appendChild(sigPrincipal);
  cover.appendChild(sigs);

  var covFoot = el("div", "cp-cov-foot");
  var formLabelFoot = cfg.inPlaceKey ? ("نموذج الإجابة " + formCodeClean) : ("النموذج " + formCodeClean);
  var footParts = [
    digits(gradeAr.indexOf("الصف") === 0 ? gradeAr : ("الصف " + gradeAr), mode),
    formLabelFoot
  ].filter(Boolean).join("  /  ");
  covFoot.appendChild(document.createTextNode(footParts + "  /  الصفحة " + digits(1, nmDisp) + " من "));
  var covFootTot = el("span", "", digits(cfg.pages, nmDisp));
  covFootTot.setAttribute("data-pages-val", "1");
  covFoot.appendChild(covFootTot);
  cover.appendChild(covFoot);

  return cover;
}
function estimateSaudiPages(items, sections, cfg) {
  var isDetailed = cfg && cfg.mirror === "detailed";
  var bodyMm = Math.max(0, sections.length) * 14 + 24;
  if (!isDetailed) {
    bodyMm += (cfg.sigTable ? (70 + (sections.length > 1 ? 8 : 0)) : 48);
  }
  sections.forEach(function(sec) {
    var sk = detectRichSectionKind(sec);
    if (sk === "picture_match") {
      bodyMm += 18 + Math.ceil(sec.items.length / 5) * 46;
      return;
    }
    if (sk === "orthography") {
      bodyMm += 14 + Math.ceil(sec.items.length / 5) * 52;
      return;
    }
    if (sk === "picture_tf") {
      bodyMm += 12 + sec.items.length * 16.5;
      return;
    }
    if (sk === "guided_composition") {
      bodyMm += 24 + sec.items.length * 16;
      return;
    }
    sec.items.forEach(function(entry) {
      var q = entry.q;
      if (q.passage) bodyMm += 14 + Math.ceil(String(q.passage).length / 86) * 5.6;
      var t = String(q && q.type || "mcq");
      if (t === "true_false") { bodyMm += 14; return; }
      bodyMm += 9 + Math.floor(String(q && q.stem || "").length / 75) * 4.5 + (q && q.media && (q.media.src || q.media.svg) ? 42 : 0);
      var opts = Array.isArray(q && q.options) ? q.options : [];
      if (OPTION_TYPES.indexOf(t) >= 0 && opts.length) {
        var lay = optionLayoutKind(opts);
        bodyMm += lay === "4col" ? 11 : lay === "3col" ? 12 : lay === "2col" ? 17 : opts.reduce(function(s, o) {
          return s + 9 + Math.floor(optText(o).length / 75) * 4.5;
        }, 2);
        if (cfg.tpl === "worksheet") bodyMm += 18;
        else if (cfg.tpl === "booklet") bodyMm += 26;
      } else {
        bodyMm += 36;
      }
    });
  });
  var explicitBreaks = sections.reduce(function(cnt, s, si) { return cnt + (si > 0 && s.pageBreakBefore ? 1 : 0); }, 0);
  var bodyPages = Math.max(1, explicitBreaks + 1, Math.ceil(bodyMm / 254));
  return isDetailed ? (1 + bodyPages) : bodyPages;
}
function estimatePages(sheet, opts) {
  var o = opts || {};
  var items = Array.isArray(sheet && sheet.items) ? sheet.items : [];
  var isLtr = isEnglishSheet(sheet || {});
  var mode = normMode(o.digits);
  var tpl = o.template || o.tpl || (sheet && sheet.template) || "exam";
  if (tpl !== "worksheet" && tpl !== "booklet") tpl = "exam";
  var ctx = resolveSaudiCtx(sheet || {}, o, tpl);
  var ptInfo = resolveItemPoints(items, o.total);
  var sections = groupExamSections(items, ptInfo.total, mode, isLtr, ptInfo.pts);
  if (!ctx.isSaudi) return Math.max(1, Math.ceil(items.length / 8));
  return estimateSaudiPages(items, sections, { sigTable: ctx.sigTable, mirror: ctx.mirror, tpl: tpl });
}
function createSafeMediaImgEl(media, fallbackAlt, cls) {
  if (!media || typeof media !== "object") return null;
  var src = typeof media.src === "string" ? media.src.trim() : "";
  var alt = String(media.alt || fallbackAlt || "Illustration");
  if (src && SAFE_IMG_RE.test(src) && src.indexOf("..") < 0 && src.indexOf("//") !== 0) {
    var img = document.createElement("img");
    img.className = cls || "cp-figure";
    img.src = src;
    img.alt = alt;
    return img;
  }
  if (media.svg && String(media.svg).indexOf("<svg") >= 0 && !/<script|<foreignObject|javascript:|on[a-z]+\s*=/i.test(String(media.svg))) {
    var sImg = document.createElement("img");
    sImg.className = cls || "cp-figure";
    try {
      var svgBytes = typeof TextEncoder !== "undefined" ? new TextEncoder().encode(String(media.svg)) : null;
      var b64 = "";
      if (svgBytes) { for (var bi = 0; bi < svgBytes.length; bi++) b64 += String.fromCharCode(svgBytes[bi]); b64 = btoa(b64); }
      if (b64) {
        sImg.src = "data:image/svg+xml;base64," + b64;
        sImg.alt = alt;
        return sImg;
      }
    } catch (e) { /* ignore */ }
  }
  return null;
}
function detectRichSectionKind(sec, cfg) {
  if (!sec || !Array.isArray(sec.items) || !sec.items.length) return "standard";
  var explicit = String(sec.sectionKind || "").trim().toLowerCase();
  if (explicit === "guided_composition" || explicit === "picture_tf" || explicit === "picture_match" || explicit === "orthography" || explicit === "framed_mcq") return explicit;
  if (explicit === "vocabulary_grid" || explicit === "vocabulary") return "picture_match";
  var qs = sec.items.map(function(e) { return e.q; });
  var hasAnyMedia = qs.some(function(q) { return q && ((q.media && (q.media.src || q.media.svg)) || q.img); });
  if (Array.isArray(sec.wordBank) && sec.wordBank.length && qs.every(function(q) { var t = String(q && q.type || ""); return t === "fill_blank" || t === "guided_composition" || t === "short_answer"; })) {
    return "guided_composition";
  }
  if (hasAnyMedia && qs.every(function(q) { return String(q && q.type || "") === "true_false"; })) {
    return "picture_tf";
  }
  if (hasAnyMedia && qs.every(function(q) { var t = String(q && q.type || ""); return t === "word_image_match" || t === "picture_match" || t === "image_labeling"; })) {
    return "picture_match";
  }
  if (hasAnyMedia && qs.every(function(q) { return String(q && q.type || "") === "missing_letter"; })) {
    return "orthography";
  }
  if (cfg && cfg.mirror === "detailed" && !cfg.hasDecorate && sec.family === "mcq" && !hasAnyMedia
    && qs.every(function(q) {
      var opts = Array.isArray(q && q.options) ? q.options : [];
      return q && String(q.type || "mcq") === "mcq" && !q.passage && !Array.isArray(q.subQuestions) && opts.length >= 2 && opts.length <= 4;
    })) {
    return "framed_mcq";
  }
  return "standard";
}
function buildFramedSectionBox(sec, cfg, bodyNode, extraCls) {
  var isLtr = !!cfg.isLtr, mode = cfg.mode, nm = numMode(mode, isLtr);
  var keepTogether = sec.items && sec.items.length <= 10;
  var box = el("section", "cp-sec-box" + (extraCls ? " " + extraCls : "") + (keepTogether ? " cp-sec-box--keep" : "") + (sec.pageBreakBefore ? " cp-sec-break-before" : ""));
  if (isLtr) box.setAttribute("dir", "ltr");
  var ban = el("div", "cp-sec-banner cp-sec-banner--framed");
  var r1 = el("div", "cp-sec-r1");
  var roman = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
  var titleTxt = isLtr
    ? (/^(?:[IVX]+\.|Q\d|Question)/i.test(sec.titleEn) ? sec.titleEn : ((roman[sec.secIdx] || String(sec.secIdx + 1)) + ". " + sec.titleEn))
    : ("السؤال " + sec.ordAr + " : " + sec.titleAr);
  r1.appendChild(el("strong", "cp-sec-title-accent", titleTxt));
  var scoreBox = el("span", "cp-sec-score-box w-ltr-iso");
  scoreBox.setAttribute("dir", "ltr");
  scoreBox.appendChild(el("span", "cp-sec-score-blank", "___"));
  scoreBox.appendChild(el("span", "", " / " + digits(sec.marks, nm)));
  r1.appendChild(scoreBox);
  ban.appendChild(r1);
  var instTxt = isLtr ? sec.instEn : sec.instAr;
  if (instTxt) {
    var linesArr = String(instTxt).split(/\r?\n/);
    var r2 = el("div", "cp-sec-r2" + (linesArr.length > 1 ? " cp-sec-r2--multi" : ""));
    var instSp = el("span", "cp-sec-inst");
    linesArr.forEach(function(ln, li) {
      if (li > 0) instSp.appendChild(document.createElement("br"));
      instSp.appendChild(document.createTextNode(ln.trim()));
    });
    r2.appendChild(instSp);
    ban.appendChild(r2);
  }
  box.appendChild(ban);
  if (bodyNode) box.appendChild(bodyNode);
  return box;
}
function renderFramedMcqSection(sec, cfg) {
  var isLtr = !!cfg.isLtr, mode = cfg.mode, inPlace = !!cfg.inPlaceKey;
  var tbl = el("div", "cp-framed-mcq-list");
  sec.items.forEach(function(entry, localIdx) {
    var q = entry.q;
    var qLtr = isLtr || isMostlyLatin(q.stem || "");
    var nm = numMode(mode, qLtr);
    var lets = qLtr ? LETTERS_EN : LETTERS_AR;
    var item = el("div", "cp-q cp-fm-item" + (qLtr ? " cp-ltr" : ""));
    if (qLtr) item.setAttribute("dir", "ltr");
    item.setAttribute("data-qid", q.id || String(entry.idx));
    var stemRow = el("div", "cp-fm-stem");
    stemRow.appendChild(el("strong", "cp-fm-num", digits(localIdx + 1, nm) + ") "));
    var stemSpan = el("span", "cp-q-stem");
    appendMathNodes(stemSpan, digits(q.stem || "", mode), qLtr);
    stemRow.appendChild(stemSpan);
    item.appendChild(stemRow);
    var opts = Array.isArray(q.options) ? q.options : [];
    var lay = opts.length === 2 ? "2col" : opts.length === 3 ? "3col" : optionLayoutKind(opts);
    var optRow = el("div", "cp-fm-opts cp-opts--" + lay);
    var corIdx = inPlace ? keyIndexes(q) : [];
    opts.forEach(function(opt, j) {
      var isCor = corIdx.indexOf(j) >= 0;
      var cell = el("div", "cp-fm-opt" + (isCor ? " cp-opt--correct" : ""));
      cell.appendChild(el("span", "cp-fm-let", lets[j] || digits(j + 1, nm)));
      var tSp = el("span", "cp-fm-txt" + (isCor ? " cp-ans-inplace" : ""));
      appendMathNodes(tSp, digits(optText(opt), mode), qLtr || isMostlyLatin(optText(opt)));
      cell.appendChild(tSp);
      optRow.appendChild(cell);
    });
    item.appendChild(optRow);
    tbl.appendChild(item);
  });
  var denseCls = sec.items.length >= 6 ? "cp-sec-box--framed-mcq cp-sec-box--framed-mcq-dense" : "cp-sec-box--framed-mcq";
  return buildFramedSectionBox(sec, cfg, tbl, denseCls);
}
function renderGuidedCompositionSection(sec, cfg) {
  var isLtr = !!cfg.isLtr, mode = cfg.mode, inPlace = !!cfg.inPlaceKey;
  var body = el("div", "cp-guided-comp");
  if (Array.isArray(sec.wordBank) && sec.wordBank.length) {
    var wb = el("div", "cp-gc-wordbank");
    sec.wordBank.forEach(function(word, wi) {
      if (wi > 0) wb.appendChild(el("span", "cp-gc-sep", "  –  "));
      wb.appendChild(el("strong", "cp-gc-word", digits(String(word), mode)));
    });
    body.appendChild(wb);
  }
  var list = el("div", "cp-gc-rows");
  sec.items.forEach(function(entry, localIdx) {
    var q = entry.q;
    var qLtr = isLtr || isMostlyLatin(q.stem || "");
    var nm = numMode(mode, qLtr);
    var row = el("div", "cp-q cp-gc-row" + (qLtr ? " cp-ltr" : ""));
    if (qLtr) row.setAttribute("dir", "ltr");
    row.setAttribute("data-qid", q.id || String(entry.idx));
    row.appendChild(el("strong", "cp-gc-num", digits(localIdx + 1, nm) + ") "));
    var textWrap = el("span", "cp-gc-text");
    var rawStem = digits(q.stem || "", mode);
    var ans = String(q.answerKey == null ? "" : q.answerKey).trim();
    var blankRe = /_{3,}|\.{4,}/;
    if (inPlace && ans && blankRe.test(rawStem)) {
      var parts = rawStem.split(/(_{3,}|\.{4,})/);
      var filledOnce = false;
      parts.forEach(function(pt) {
        if (!filledOnce && blankRe.test(pt)) {
          filledOnce = true;
          textWrap.appendChild(el("span", "cp-ans-inplace", digits(ans, mode)));
        } else if (pt) {
          appendMathNodes(textWrap, pt, qLtr);
        }
      });
    } else if (inPlace && ans) {
      appendMathNodes(textWrap, rawStem + " ", qLtr);
      textWrap.appendChild(el("span", "cp-ans-inplace", digits(ans, mode)));
    } else if (blankRe.test(rawStem)) {
      var bParts = rawStem.split(/(_{3,}|\.{4,})/);
      bParts.forEach(function(pt) {
        if (blankRe.test(pt)) textWrap.appendChild(el("span", "cp-gc-blank"));
        else if (pt) appendMathNodes(textWrap, pt, qLtr);
      });
    } else {
      appendMathNodes(textWrap, rawStem + " ", qLtr);
      textWrap.appendChild(el("span", "cp-gc-blank"));
    }
    row.appendChild(textWrap);
    list.appendChild(row);
  });
  body.appendChild(list);
  return buildFramedSectionBox(sec, cfg, body, "cp-sec-box--guided-comp");
}
function renderPictureTfSection(sec, cfg) {
  var isLtr = !!cfg.isLtr, mode = cfg.mode, inPlace = !!cfg.inPlaceKey;
  var tbl = el("table", "cp-pic-tf-tbl");
  var cg = el("colgroup");
  ["5%", "51%", "18%", "13%", "13%"].forEach(function(w) { var c = el("col"); c.style.width = w; cg.appendChild(c); });
  tbl.appendChild(cg);
  var tb = el("tbody");
  sec.items.forEach(function(entry, localIdx) {
    var q = entry.q;
    var qLtr = isLtr || isMostlyLatin(q.stem || "");
    var nm = numMode(mode, qLtr);
    var tr = el("tr", "cp-q cp-pic-tf-row");
    tr.setAttribute("data-qid", q.id || String(entry.idx));
    tr.appendChild(el("td", "cp-ptf-num", digits(localIdx + 1, nm)));
    var tdSent = el("td", "cp-ptf-sent");
    if (qLtr) tdSent.setAttribute("dir", "ltr");
    appendMathNodes(tdSent, digits(q.stem || "", mode), qLtr);
    tr.appendChild(tdSent);
    var tdPic = el("td", "cp-ptf-pic");
    var mObj = q.media || (q.img ? { src: q.img, alt: q.alt || "" } : null);
    var imgEl = createSafeMediaImgEl(mObj, qLtr ? "Picture" : "صورة", "cp-ptf-img");
    if (imgEl) tdPic.appendChild(imgEl);
    else if (mObj && mObj.alt) tdPic.appendChild(el("span", "cp-media-note", mObj.alt));
    tr.appendChild(tdPic);
    var tfVal = inPlace ? resolveTfBool(q) : null;
    var tdT = el("td", "cp-ptf-tf");
    var spT = el("span", tfVal === true ? "cp-ans-inplace" : "", qLtr ? "True" : "صواب");
    tdT.appendChild(spT);
    var tdF = el("td", "cp-ptf-tf");
    var spF = el("span", tfVal === false ? "cp-ans-inplace" : "", qLtr ? "False" : "خطأ");
    tdF.appendChild(spF);
    tr.appendChild(tdT);
    tr.appendChild(tdF);
    tb.appendChild(tr);
  });
  tbl.appendChild(tb);
  return buildFramedSectionBox(sec, cfg, tbl, "cp-sec-box--pic-tf");
}
function renderPictureMatchSection(sec, cfg) {
  var isLtr = !!cfg.isLtr, mode = cfg.mode, inPlace = !!cfg.inPlaceKey, nm = numMode(mode, isLtr);
  var body = el("div", "cp-vocab-wrap");
  // Build authoritative numbered word bank (dynamic shuffle-safe lookup!)
  var bank = Array.isArray(sec.wordBank) && sec.wordBank.length
    ? sec.wordBank.map(function(w) { return String(w == null ? "" : w).trim(); }).filter(Boolean)
    : sec.items.map(function(e) { return String((e.q && (e.q.answerWord || e.q.answerKey || e.q.stem)) || "").trim(); }).filter(Boolean);
  if (bank.length) {
    var wb = el("div", "cp-vocab-bank");
    var perLine = bank.length > 5 ? Math.ceil(bank.length / 2) : bank.length;
    for (var li = 0; li < bank.length; li += perLine) {
      var lineDiv = el("div", "cp-vocab-bank-line");
      bank.slice(li, li + perLine).forEach(function(w, offset) {
        var num = li + offset + 1;
        var sp = el("span", "cp-vocab-word");
        sp.appendChild(el("strong", "", digits(num, nm) + ". " + digits(w, mode)));
        lineDiv.appendChild(sp);
      });
      wb.appendChild(lineDiv);
    }
    body.appendChild(wb);
  }
  // 2x5 (or 5-per-row) crisp picture-word grid
  var grid = el("div", "cp-vocab-grid");
  sec.items.forEach(function(entry, localIdx) {
    var q = entry.q;
    var cell = el("div", "cp-q cp-vocab-cell");
    cell.setAttribute("data-qid", q.id || String(entry.idx));
    var picBox = el("div", "cp-vocab-pic");
    var mObj = q.media || (q.img ? { src: q.img, alt: q.alt || "" } : null);
    var imgEl = createSafeMediaImgEl(mObj, q.stem || "Picture", "cp-vocab-img");
    if (imgEl) picBox.appendChild(imgEl);
    else if (mObj && mObj.alt) picBox.appendChild(el("span", "cp-media-note", mObj.alt));
    cell.appendChild(picBox);

    var ansRow = el("div", "cp-vocab-ans");
    ansRow.appendChild(el("strong", "", digits(localIdx + 1, nm) + ") "));
    // Dynamic shuffle-safe lookup: resolve target word's CURRENT 1-based position in bank!
    var resolvedNum = "";
    if (inPlace) {
      var targetWord = String(q.answerWord || q.answerKey || "").trim().toLowerCase();
      var foundIdx = -1;
      if (targetWord && bank.length) {
        for (var bi = 0; bi < bank.length; bi++) {
          if (bank[bi].toLowerCase() === targetWord) { foundIdx = bi; break; }
        }
      }
      if (foundIdx >= 0) resolvedNum = digits(foundIdx + 1, nm);
      else if (q.answerKey != null && String(q.answerKey).trim() !== "") resolvedNum = digits(String(q.answerKey).trim(), nm);
    }
    ansRow.appendChild(document.createTextNode("( "));
    if (inPlace && resolvedNum) {
      ansRow.appendChild(el("span", "cp-ans-inplace cp-vocab-key-num", resolvedNum));
    } else {
      ansRow.appendChild(el("span", "cp-vocab-blank", "\u00a0\u00a0\u00a0"));
    }
    ansRow.appendChild(document.createTextNode(" )"));
    cell.appendChild(ansRow);
    grid.appendChild(cell);
  });
  body.appendChild(grid);
  return buildFramedSectionBox(sec, cfg, body, "cp-sec-box--vocab");
}
function renderOrthographySection(sec, cfg) {
  var isLtr = !!cfg.isLtr, mode = cfg.mode, inPlace = !!cfg.inPlaceKey, nm = numMode(mode, isLtr);
  var grid = el("div", "cp-ortho-grid");
  sec.items.forEach(function(entry, localIdx) {
    var q = entry.q;
    var cell = el("div", "cp-q cp-ortho-cell");
    cell.setAttribute("data-qid", q.id || String(entry.idx));
    var picBox = el("div", "cp-ortho-pic");
    var mObj = q.media || (q.img ? { src: q.img, alt: q.alt || "" } : null);
    var imgEl = createSafeMediaImgEl(mObj, q.stem || "Word", "cp-ortho-img");
    if (imgEl) picBox.appendChild(imgEl);
    else if (mObj && mObj.alt) picBox.appendChild(el("span", "cp-media-note", mObj.alt));
    cell.appendChild(picBox);

    var wordRow = el("div", "cp-ortho-word");
    wordRow.appendChild(el("strong", "", digits(localIdx + 1, nm) + ") " + digits(q.stem || "", mode)));
    cell.appendChild(wordRow);

    var optsRow = el("div", "cp-ortho-opts");
    var opts = Array.isArray(q.options) ? q.options : [];
    // Dynamic shuffle-safe lookup via keyIndexes(q)
    var corIdx = inPlace ? keyIndexes(q) : [];
    opts.forEach(function(opt, oi) {
      if (oi > 0) optsRow.appendChild(el("span", "cp-ortho-slash", "  /  "));
      var isCor = corIdx.indexOf(oi) >= 0;
      optsRow.appendChild(el("span", "cp-ortho-let" + (isCor ? " cp-ans-inplace" : ""), optText(opt)));
    });
    cell.appendChild(optsRow);
    grid.appendChild(cell);
  });
  return buildFramedSectionBox(sec, cfg, grid, "cp-sec-box--ortho");
}
function mountTarget(paper, border) {
  if (!border) return paper;
  var tbl = el("table", "cp-frame-tbl"), th = el("thead"), tb = el("tbody"), tf = el("tfoot");
  var mkSp = function() {
    var tr = el("tr"), td = el("td", "cp-frame-sp");
    td.appendChild(el("div", "cp-frame-gap"));
    tr.appendChild(td);
    return tr;
  };
  th.appendChild(mkSp());
  tf.appendChild(mkSp());
  var trb = el("tr"), cell = el("td", "cp-frame-cell");
  trb.appendChild(cell);
  tb.appendChild(trb);
  tbl.appendChild(th); tbl.appendChild(tb); tbl.appendChild(tf);
  paper.appendChild(tbl);
  return cell;
}
function buildSaudiClosing(ctx, isLtr, isKey) {
  var wrap = el("div", "cp-closing"), sigs = el("div", "cp-closing-sigs");
  wrap.setAttribute("dir", isLtr ? "ltr" : "rtl");
  if (!isKey) wrap.appendChild(el("div", "cp-closing-banner", isLtr ? "End of Questions — Best Wishes for Your Success" : ctx.gender.closingBannerAr));
  var pairs = isLtr
    ? [["Subject Teacher: ", ctx.teacher, "Signature: ........................"], [isKey ? "Reviewer / Principal: " : "School Principal: ", ctx.principal, "Signature / Stamp: ........................"]]
    : [[ctx.gender.teacherLabelAr, ctx.teacher, "التوقيع: ........................"], [isKey ? ctx.gender.reviewerPrincipalAr : ctx.gender.principalLabelAr, ctx.principal, "التوقيع / الختم: ........................"]];
  pairs.forEach(function(s) {
    var d = el("div");
    d.appendChild(el("strong", "", s[0]));
    d.appendChild(document.createTextNode(s[1] || "........................"));
    d.appendChild(document.createElement("br"));
    d.appendChild(el("span", "", s[2]));
    sigs.appendChild(d);
  });
  wrap.appendChild(sigs);
  return wrap;
}
function buildMonoBrandEl() {
  var NS = "http://www.w3.org/2000/svg";
  var wrap = el("div", "cp-brand");
  wrap.setAttribute("aria-hidden", "true");
  var svg = document.createElementNS(NS, "svg");
  svg.setAttribute("width", "132");
  svg.setAttribute("height", "40");
  svg.setAttribute("viewBox", "0 0 132 40");
  svg.setAttribute("fill", "none");
  svg.setAttribute("direction", "ltr");
  var g = document.createElementNS(NS, "g");
  g.setAttribute("transform", "translate(88 1) scale(0.61)");
  appendMarkPaths(g);
  svg.appendChild(g);
  var t = document.createElementNS(NS, "text");
  t.setAttribute("x", "80");
  t.setAttribute("y", "27.5");
  t.setAttribute("text-anchor", "end");
  t.setAttribute("direction", "ltr");
  t.setAttribute("fill", "#000000");
  t.setAttribute("font-size", "25");
  t.setAttribute("font-weight", "700");
  t.textContent = "وِساع";
  svg.appendChild(t);
  wrap.appendChild(svg);
  return wrap;
}
function appendSciInnerDom(target, val) {
  var s = String(val == null ? "" : val);
  if (s.charAt(0) === "=") {
    target.appendChild(document.createTextNode(s));
    return;
  }
  var re = /([₀₁₂₃₄₅₆₇₈₉₊₋]+)|([⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+)|\^([±−-]?[0-9]+)|(?<![A-Za-z0-9_])([A-Za-zμµ])_([A-Za-z0-9]{1,2})(?![A-Za-z0-9_])/g;
  var last = 0, m;
  while ((m = re.exec(s)) !== null) {
    if (m.index > last) target.appendChild(document.createTextNode(s.slice(last, m.index)));
    if (m[1]) {
      var subTxt = "";
      for (var i = 0; i < m[1].length; i++) subTxt += SCI_SUB_MAP[m[1][i]] || m[1][i];
      target.appendChild(el("sub", "", subTxt));
    } else if (m[2]) {
      var supTxt = "";
      for (var j = 0; j < m[2].length; j++) supTxt += SCI_SUP_MAP[m[2][j]] || m[2][j];
      target.appendChild(el("sup", "", supTxt));
    } else if (m[3]) {
      target.appendChild(el("sup", "", m[3].replace(/-/g, "−")));
    } else if (m[4] && m[5]) {
      target.appendChild(document.createTextNode(m[4]));
      target.appendChild(el("sub", "", m[5]));
    }
    last = m.index + m[0].length;
  }
  if (last < s.length) target.appendChild(document.createTextNode(s.slice(last)));
}
function appendFallbackFractionNodes(parent, str) {
  var re = /([0-9٠-٩]+)\s*\/\s*([0-9٠-٩]+)/g;
  var last = 0, m, hit = false;
  while ((m = re.exec(str)) !== null) {
    hit = true;
    if (m.index > last) parent.appendChild(document.createTextNode(str.slice(last, m.index)));
    var wrap = el("bdi", "w-math w-fexpr");
    wrap.setAttribute("dir", "ltr");
    var frac = el("span", "w-frac");
    frac.appendChild(el("span", "w-num", m[1]));
    frac.appendChild(el("span", "w-den", m[2]));
    wrap.appendChild(frac);
    parent.appendChild(wrap);
    last = m.index + m[0].length;
  }
  if (!hit) { parent.appendChild(document.createTextNode(str)); return; }
  if (last < str.length) parent.appendChild(document.createTextNode(str.slice(last)));
}
function appendMathPlain(parent, str, ltrPara) {
  if (!str) return;
  if (ltrPara && !/\[\s*\[/.test(str)) {
    if (/[₀₁₂₃₄₅₆₇₈₉₊₋⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]|\^[±−-]?[0-9]+|(?<![A-Za-z0-9_])[A-Za-zμµ]_[A-Za-z0-9]{1,2}(?![A-Za-z0-9_])/.test(str)) {
      var lbdi = document.createElement("bdi");
      lbdi.className = "w-math w-sci";
      lbdi.setAttribute("dir", "ltr");
      appendSciInnerDom(lbdi, str);
      parent.appendChild(lbdi);
      return;
    }
    if (typeof window !== "undefined" && window.WisaaMath && window.WisaaMath.appendMathNodes) {
      window.WisaaMath.appendMathNodes(parent, str, true);
    } else {
      appendFallbackFractionNodes(parent, str);
    }
    return;
  }
  if (!ltrPara && SCI_KEEP_RE.test(str)) {
    SCI_SPAN_RE.lastIndex = 0;
    var lastS = 0, sm, hitS = false;
    while ((sm = SCI_SPAN_RE.exec(str)) !== null) {
      hitS = true;
      if (sm.index > lastS) {
        var pre = str.slice(lastS, sm.index);
        if (typeof window !== "undefined" && window.WisaaMath && window.WisaaMath.appendMathNodes) window.WisaaMath.appendMathNodes(parent, pre, false);
        else appendFallbackFractionNodes(parent, pre);
      }
      var sbdi = document.createElement("bdi");
      sbdi.className = "w-math w-sci";
      sbdi.setAttribute("dir", "ltr");
      appendSciInnerDom(sbdi, sm[0]);
      parent.appendChild(sbdi);
      lastS = sm.index + sm[0].length;
    }
    if (hitS) {
      if (lastS < str.length) {
        var tail = str.slice(lastS);
        if (typeof window !== "undefined" && window.WisaaMath && window.WisaaMath.appendMathNodes) window.WisaaMath.appendMathNodes(parent, tail, false);
        else appendFallbackFractionNodes(parent, tail);
      }
      return;
    }
  }
  if (typeof window !== "undefined" && window.WisaaMath && window.WisaaMath.appendMathNodes) {
    window.WisaaMath.appendMathNodes(parent, str, ltrPara);
  } else {
    appendFallbackFractionNodes(parent, str);
  }
}
function appendMathNodes(parent, text, ltrPara) {
  var str = text == null ? "" : String(text);
  if (!str) return;
  if (/<u>[^<]{1,80}<\/u>/.test(str)) {
    var parts = str.split(/(<u>[^<]{1,80}<\/u>)/g);
    for (var pi = 0; pi < parts.length; pi++) {
      var part = parts[pi];
      if (!part) continue;
      if (part.slice(0, 3) === "<u>" && part.slice(-4) === "</u>") {
        var uEl = document.createElement("u");
        appendMathNodes(uEl, part.slice(3, -4), ltrPara);
        parent.appendChild(uEl);
      } else {
        appendMathNodes(parent, part, ltrPara);
      }
    }
    return;
  }
  if (!ltrPara && /[□☐■◻▢]/.test(str)) {
    var boxRe = /[0-9٠-٩]+(?:[.,٫]?[□☐■◻▢]+[0-9٠-٩.,٫]*|[.,٫][0-9٠-٩]*[□☐■◻▢]+[0-9٠-٩]*)|[□☐■◻▢]+[.,٫]?[0-9٠-٩]+/g;
    var last = 0, m, hit = false;
    while ((m = boxRe.exec(str))) {
      hit = true;
      if (m.index > last) appendMathNodes(parent, str.slice(last, m.index), false);
      var bdi = document.createElement("bdi");
      bdi.className = "w-ltr-iso";
      bdi.setAttribute("dir", "ltr");
      bdi.textContent = m[0];
      parent.appendChild(bdi);
      last = m.index + m[0].length;
    }
    if (hit) {
      if (last < str.length) appendMathNodes(parent, str.slice(last), false);
      return;
    }
  }
  appendMathPlain(parent, str, ltrPara);
}
function keyIndexes(q) {
  var opts = Array.isArray(q && q.options) ? q.options : [];
  if (!opts.length) {
    if (q && q.type === "true_false") {
      var tfv = resolveTfBool(q);
      if (tfv === true) return [0];
      if (tfv === false) return [1];
    }
    return [];
  }
  var rawKey = q.answerKey;
  if ((rawKey === null || rawKey === void 0 || rawKey === "") && typeof q.key === "number" && q.key >= 0 && q.key < opts.length) {
    return [q.key];
  }
  if ((rawKey === null || rawKey === void 0 || rawKey === "") && typeof q.correct === "number" && q.correct >= 0 && q.correct < opts.length) {
    return [q.correct];
  }
  if (rawKey === null || rawKey === void 0 || rawKey === "") return [];
  var keys = Array.isArray(rawKey) ? rawKey : [rawKey];
  var out = [];
  keys.forEach(function(k) {
    if (typeof k === "number" && k >= 0 && k < opts.length) {
      if (out.indexOf(k) < 0) out.push(k);
      return;
    }
    var ks = String(k).trim();
    var hit = -1;
    opts.forEach(function(o, i) {
      if (hit < 0 && (optId(o, i) === ks || optText(o).trim() === ks)) hit = i;
    });
    if (hit < 0) {
      var c = ks.replace(/^[\(\[]+|[\)\]\.\-:\s]+$/g, "").toLowerCase();
      if (Object.prototype.hasOwnProperty.call(LETTER_IDX, c) && LETTER_IDX[c] < opts.length) hit = LETTER_IDX[c];
    }
    if (hit >= 0 && out.indexOf(hit) < 0) out.push(hit);
  });
  return out;
}
function resolveTfBool(q) {
  if (!q) return null;
  var ak = q.answerKey;
  if (ak === true) return true;
  if (ak === false) return false;
  var s = String(ak == null ? "" : ak).trim().toLowerCase();
  if (s === "true" || s === "1" || s === "t" || s === "صواب" || s === "صح" || s === "✓") return true;
  if (s === "false" || s === "0" || s === "f" || s === "خطأ" || s === "✗") return false;
  var opts = Array.isArray(q.options) ? q.options : [];
  if (opts.length >= 2) {
    if (optId(opts[0], 0) === String(ak) || optText(opts[0]).trim().toLowerCase() === s) return true;
    if (optId(opts[1], 1) === String(ak) || optText(opts[1]).trim().toLowerCase() === s) return false;
  }
  if (q.key === 0 || q.correct === 0) return true;
  if (q.key === 1 || q.correct === 1) return false;
  return null;
}
function formatRubric(rubric, mode, isLtr) {
  if (!Array.isArray(rubric) || !rubric.length) return "";
  var nm = numMode(mode, !!isLtr);
  var parts = rubric.map(function(r) {
    var name = String((r && (r.criterion || r.name || r.label)) || (isLtr ? "Criterion" : "معيار")).trim();
    var mx = r && r.max != null && r.max !== "" ? " (" + digits(r.max, nm) + ")" : "";
    return name + mx;
  });
  return (isLtr ? "Rubric: " : "سلّم التقدير: ") + parts.join(isLtr ? ", " : "، ");
}
function keyText(q, mode, isLtr) {
  var lets = isLtr ? LETTERS_EN : LETTERS_AR;
  var opts = Array.isArray(q && q.options) ? q.options : [];
  if (q && q.type === "true_false") {
    var tfb = resolveTfBool(q);
    if (tfb === true) return isLtr ? "True (✓)" : "صواب (✓)";
    if (tfb === false) return isLtr ? "False (✗)" : "خطأ (✗)";
  }
  var idx = keyIndexes(q);
  if (idx.length && opts.length) {
    return idx.map(function(i) {
      return "(" + (lets[i] || String(i + 1)) + ") " + optText(opts[i]);
    }).join(isLtr ? ", " : "، ");
  }
  var k = q && q.answerKey;
  if (q && q.type === "reading_comprehension" && Array.isArray(q.subQuestions) && q.subQuestions.length) {
    return q.subQuestions.map(function(sq, si) {
      var tag = (isLtr ? String.fromCharCode(97 + si) : LETTERS_AR[si] || digits(si + 1, mode || "ar")) + ") ";
      return tag + keyText(sq, mode, isLtr);
    }).join(" · ");
  }
  var rubStr = formatRubric(q && q.rubric, mode, isLtr);
  if (k === null || k === void 0 || k === "") {
    if (rubStr) return rubStr;
    return LONG_TYPES.indexOf(q && q.type) >= 0 ? (isLtr ? "Graded by rubric" : "يُصحَّح بسلّم تقدير") : "—";
  }
  if (Array.isArray(k)) return k.map(String).join(isLtr ? " → " : " ← ");
  if (typeof k === "object") return Object.keys(k).map(function(a) {
    return a + (isLtr ? " → " : " ← ") + k[a];
  }).join(isLtr ? ", " : "، ");
  var base = digits(String(k), mode || "ar");
  return rubStr ? base + " · " + rubStr : base;
}
function checkKeyDistributionBias(items) {
  var list = Array.isArray(items) ? items : [];
  var isLtr = isEnglishSheet({ items: list });
  var lets = isLtr ? LETTERS_EN : LETTERS_AR;
  var counts = {};
  var totalChecked = 0, maxCount = 0, maxIdx = -1;
  var curRun = 0, prevIdx = -1, maxRun = 0;
  list.forEach(function(q) {
    if (!q || typeof q !== "object") return;
    var t = String(q.type || "mcq");
    if (t === "true_false") return;
    var opts = Array.isArray(q.options) ? q.options : [];
    if (opts.length < 2) return;
    var kis = keyIndexes(q);
    if (kis.length !== 1) return;
    var ki = kis[0];
    totalChecked += 1;
    counts[ki] = (counts[ki] || 0) + 1;
    if (counts[ki] > maxCount) { maxCount = counts[ki]; maxIdx = ki; }
    if (ki === prevIdx) { curRun += 1; } else { curRun = 1; prevIdx = ki; }
    if (curRun > maxRun) maxRun = curRun;
  });
  var maxRatio = totalChecked > 0 ? Math.round((maxCount / totalChecked) * 1000) / 1000 : 0;
  var maxLetter = maxIdx >= 0 ? (lets[maxIdx] || String(maxIdx + 1)) : null;
  var ratioFlag = (totalChecked >= 4 && maxRatio >= 0.75) || (totalChecked >= 8 && maxCount >= 6);
  var runFlag = maxRun >= 5;
  var flagged = ratioFlag || runFlag;
  var parts = [];
  if (ratioFlag) {
    parts.push("تكرّر المفتاح (" + maxLetter + ") في " + maxCount + " من أصل " + totalChecked + " سؤالًا (" + Math.round(maxRatio * 100) + "٪)");
  }
  if (runFlag) {
    parts.push("تتابع " + maxRun + " إجابات متطابقة متتالية");
  }
  var warningAr = flagged
    ? "تنبيه توازن مفاتيح الإجابة: " + parts.join("، و") + ". يُنصح بمراجعة توزيع البدائل يدويًا (لم يُعدَّل أي مفتاح تلقائيًا)."
    : "";
  return {
    flagged: flagged,
    totalChecked: totalChecked,
    maxLetter: maxLetter,
    maxCount: maxCount,
    maxRatio: maxRatio,
    maxRun: maxRun,
    warningAr: warningAr
  };
}
function pointsFor(n, total) {
  if (!n) return [];
  var each = Math.round((Number(total) || n) / n * 100) / 100;
  var arr = [];
  for (var i = 0; i < n; i++) arr.push(each);
  return arr;
}
function lines(count, cls, inPlaceAnswer) {
  var w = el("div", "cp-lines" + (cls ? " " + cls : ""));
  for (var i = 0; i < count; i++) {
    var ln = el("span", "cp-line");
    if (i === 0 && inPlaceAnswer) {
      ln.classList.add("cp-line--filled");
      ln.appendChild(el("span", "cp-ans-inplace", inPlaceAnswer));
    }
    w.appendChild(ln);
  }
  return w;
}
function field(label, value) {
  var f = el("div", "cp-field");
  f.appendChild(el("span", "cp-field-l", label + ":"));
  f.appendChild(el("span", "cp-field-v", value || ""));
  return f;
}
function isOmrEligible(q) {
  if (!q || typeof q !== "object") return false;
  var t = String(q.type || "mcq");
  if (t === "true_false") return true;
  if (OPTION_TYPES.indexOf(t) < 0) return false;
  return Array.isArray(q.options) && q.options.length >= 2;
}
function buildOmrStrip(items, formLabel, isLtr, mode, inPlaceKey) {
  var lets = isLtr ? LETTERS_EN : LETTERS_AR;
  var tfLets = isLtr ? ["T", "F"] : ["ص", "خ"];
  var nm = numMode(mode, isLtr);
  var eligible = [];
  var excludedItems = [];
  var maxOpts = 0;
  var hasTf = false;
  var cappedOver6 = false;
  items.forEach(function(q, idx) {
    if (!isOmrEligible(q)) {
      excludedItems.push({ qNo: idx + 1, pts: q && Number(q.points) > 0 ? q.points : null });
      return;
    }
    var isTf = q.type === "true_false";
    if (isTf) hasTf = true;
    var rawCount = isTf ? 2 : q.options.length;
    if (rawCount > 6) cappedOver6 = true;
    var cnt = Math.max(2, Math.min(6, rawCount));
    if (cnt > maxOpts) maxOpts = cnt;
    eligible.push({ q: q, idx: idx, optCount: cnt, isTf: isTf });
  });
  var cols = eligible.length ? Math.max(2, Math.min(6, maxOpts)) : 4;
  var aside = el("aside", "cp-omr-strip" + (cols > 4 ? " cp-omr-strip--wide" : ""));
  aside.setAttribute("aria-label", isLtr ? "Integrated Answer Strip" : "ورقة تظليل مدمجة");
  aside.appendChild(el("div", "cp-omr-h", (isLtr ? "Answer Strip" : "ورقة التظليل") + (formLabel ? " · " + formLabel : "")));
  if (hasTf) {
    aside.appendChild(el("p", "cp-omr-tf-legend", isLtr
      ? "True/False: T = True (✓), F = False (✗)"
      : "الصح والخطأ: ص = صواب (✓)، خ = خطأ (✗)"));
  }
  if (eligible.length) {
    var tbl = el("table", "cp-omr-tbl");
    var thead = el("thead");
    var hr = el("tr");
    hr.appendChild(el("th", "", isLtr ? "#" : "س"));
    for (var c = 0; c < cols; c++) hr.appendChild(el("th", "", lets[c] || String(c + 1)));
    thead.appendChild(hr);
    tbl.appendChild(thead);
    var tbody = el("tbody");
    eligible.forEach(function(entry) {
      var tr = el("tr", entry.isTf ? "cp-omr-tf-row" : "");
      tr.appendChild(el("td", "cp-omr-n", digits(entry.idx + 1, nm) + (entry.isTf ? (isLtr ? " T/F" : " ص/خ") : "")));
      var correctIdx = inPlaceKey ? keyIndexes(entry.q) : [];
      for (var k = 0; k < cols; k++) {
        var td = el("td");
        if (k < entry.optCount) {
          var isCor = correctIdx.indexOf(k) >= 0;
          var bubLbl = entry.isTf ? tfLets[k] : (lets[k] || String(k + 1));
          td.appendChild(el("span", "cp-omr-b" + (entry.isTf ? " cp-omr-b--tf" : "") + (isCor ? " cp-omr-b--correct" : ""), bubLbl));
        }
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    });
    tbl.appendChild(tbody);
    aside.appendChild(tbl);
  } else {
    aside.appendChild(el("p", "cp-omr-note", isLtr ? "No objective bubble items." : "لا توجد فقرات موضوعية للتظليل."));
  }
  if (excludedItems.length) {
    var manBox = el("div", "cp-omr-manual");
    manBox.appendChild(el("div", "cp-omr-manual-h", isLtr ? "Manual Grading (Essay / Written)" : "تصحيح يدوي (مقالي — خارج التظليل)"));
    var mList = el("div", "cp-omr-manual-rows");
    excludedItems.forEach(function(ex) {
      var row = el("span", "cp-omr-manual-row", (isLtr ? "Q" : "س") + digits(ex.qNo, nm) + ": ___" + (ex.pts ? ("/" + digits(ex.pts, nm)) : ""));
      mList.appendChild(row);
    });
    manBox.appendChild(mList);
    aside.appendChild(manBox);
  }
  var notes = [];
  if (cols > 4) {
    notes.push(isLtr
      ? "Supports " + cols + " options (A–" + lets[cols - 1] + ")."
      : "تغطي " + digits(cols, nm) + " بدائل (" + lets[0] + "–" + lets[cols - 1] + ").");
  }
  if (cappedOver6) {
    notes.push(isLtr ? "Options beyond 6 capped at F." : "الخيارات الزائدة عن ٦ محصورة عند (و).");
  }
  if (notes.length) aside.appendChild(el("p", "cp-omr-note", notes.join(" ")));
  return aside;
}
function renderQuestion(q, i, o) {
  var mode = o.digits;
  var isLtr = !!o.isLtr;
  var inPlace = !!o.inPlaceKey;
  var qLtr = isLtr || isMostlyLatin(q.stem || "");
  var lets = qLtr ? LETTERS_EN : LETTERS_AR;
  var box = el("li", "cp-q" + (qLtr ? " cp-ltr" : ""));
  if (qLtr) box.setAttribute("dir", "ltr");
  box.setAttribute("data-qid", q.id || String(i));
  var head = el("div", "cp-q-head");
  head.appendChild(el("span", "cp-q-num", digits(i + 1, numMode(mode, qLtr))));
  var stem = el("p", "cp-q-stem");
  appendMathNodes(stem, digits(q.stem || "", mode), qLtr);
  head.appendChild(stem);
  if (o.showPoints && o.points && o.points[i] !== void 0) head.appendChild(el("span", "cp-q-pts", "(" + digits(o.points[i], numMode(mode, qLtr)) + ")"));
  box.appendChild(head);
  var opts = Array.isArray(q.options) ? q.options : [];
  var t = q.type || "mcq";
  var appendPassageAndMedia = function(targetBox) {
    if (q.passage) {
      var pLtr = qLtr || isMostlyLatin(q.passage);
      var bq = el("blockquote", "cp-passage");
      if (pLtr) bq.setAttribute("dir", "ltr");
      String(q.passage).split(/\r?\n+/).forEach(function(para) {
        if (para.trim()) bq.appendChild(el("p", "cp-passage-p", para.trim()));
      });
      targetBox.appendChild(bq);
    }
    if (q.media && q.media.src && SAFE_IMG_RE.test(String(q.media.src).trim())) {
      var fig = el("figure", "cp-fig");
      var img = document.createElement("img");
      img.className = "cp-figure";
      img.src = String(q.media.src).trim();
      img.alt = String(q.media.alt || (qLtr ? "Illustration" : "شكل توضيحي"));
      fig.appendChild(img);
      if (q.media.alt) fig.appendChild(el("figcaption", "cp-fig-cap", q.media.alt));
      targetBox.appendChild(fig);
    } else if (q.media && q.media.svg && String(q.media.svg).indexOf("<svg") >= 0 && !/<script|<foreignObject|javascript:|on[a-z]+\s*=/i.test(String(q.media.svg))) {
      var sFig = el("figure", "cp-fig");
      var sImg = document.createElement("img");
      sImg.className = "cp-figure";
      try {
        var svgBytes = typeof TextEncoder !== "undefined" ? new TextEncoder().encode(String(q.media.svg)) : null;
        var b64 = "";
        if (svgBytes) { for (var bi = 0; bi < svgBytes.length; bi++) b64 += String.fromCharCode(svgBytes[bi]); b64 = btoa(b64); }
        if (b64) sImg.src = "data:image/svg+xml;base64," + b64;
      } catch (e) { /* ignore */ }
      sImg.alt = String(q.media.alt || (qLtr ? "Picture clue" : "شكل توضيحي"));
      if (sImg.src) { sFig.appendChild(sImg); targetBox.appendChild(sFig); }
    } else if (q.media && q.media.alt) {
      targetBox.appendChild(el("p", "cp-media-note", (qLtr ? "[Figure: " : "[شكل: ") + q.media.alt + "]"));
    }
  };
  if (o.isSaudi && t === "true_false") {
    box.classList.add("cp-q--tf");
    box.textContent = "";
    appendPassageAndMedia(box);
    var tfRow = el("div", "cp-tf-row");
    tfRow.appendChild(el("span", "cp-q-num", digits(i + 1, numMode(mode, qLtr))));
    var tfStem = el("p", "cp-q-stem");
    appendMathNodes(tfStem, digits(q.stem || "", mode), qLtr);
    if (o.showPoints && o.points && o.points[i] !== void 0) tfStem.appendChild(el("span", "cp-q-pts", " (" + digits(o.points[i], numMode(mode, qLtr)) + ")"));
    tfRow.appendChild(tfStem);
    var tfVal = inPlace ? resolveTfBool(q) : null;
    var lblT = opts.length === 2 ? digits(optText(opts[0]), mode) : (qLtr ? "True" : "صواب");
    var lblF = opts.length === 2 ? digits(optText(opts[1]), mode) : (qLtr ? "False" : "خطأ");
    var tfOptT = el("span", "cp-tf-opt" + (tfVal === true ? " cp-tf-opt--correct" : ""), (tfVal === true ? "( ✓ ) " : "(   ) ") + lblT);
    var tfOptF = el("span", "cp-tf-opt" + (tfVal === false ? " cp-tf-opt--correct" : ""), (tfVal === false ? "( ✓ ) " : "(   ) ") + lblF);
    tfRow.appendChild(tfOptT);
    tfRow.appendChild(tfOptF);
    box.appendChild(tfRow);
    return box;
  }
  appendPassageAndMedia(box);
  if (t === "reading_comprehension" && Array.isArray(q.subQuestions) && q.subQuestions.length) {
    var subOl = el("ol", "cp-subqs");
    q.subQuestions.forEach(function(sq, si) {
      var sli = el("li", "cp-subq");
      var sqLtr = qLtr || isMostlyLatin(sq.stem || "");
      var sqP = el("p", "cp-subq-stem");
      sqP.appendChild(el("b", "", (sqLtr ? String.fromCharCode(97 + si) : LETTERS_AR[si] || digits(si + 1, numMode(mode, sqLtr))) + ") "));
      appendMathNodes(sqP, digits(sq.stem || "", mode), sqLtr);
      sli.appendChild(sqP);
      var sOpts = Array.isArray(sq.options) ? sq.options : [];
      if (sOpts.length) {
        var sLay = optionLayoutKind(sOpts);
        var sGrid = el("ol", "cp-opts cp-opts--" + sLay + (sLay === "2col" ? " cp-opts--row" : ""));
        var sCor = inPlace ? keyIndexes(sq) : [];
        sOpts.forEach(function(sx, sj) {
          var oli = el("li", "cp-opt" + (sCor.indexOf(sj) >= 0 ? " cp-opt--correct" : ""));
          oli.appendChild(el("span", "cp-opt-l", (sqLtr ? LETTERS_EN : LETTERS_AR)[sj] || digits(sj + 1, numMode(mode, sqLtr))));
          var sSp = el("span", "cp-opt-t");
          appendMathNodes(sSp, digits(optText(sx), mode), sqLtr || isMostlyLatin(optText(sx)));
          oli.appendChild(sSp);
          sGrid.appendChild(oli);
        });
        sli.appendChild(sGrid);
      } else {
        sli.appendChild(lines(2, "cp-lines--short", inPlace ? keyText(sq, mode, sqLtr) : ""));
      }
      subOl.appendChild(sli);
    });
    box.appendChild(subOl);
    return box;
  }
  if (OPTION_TYPES.indexOf(t) >= 0 && opts.length) {
    var lay = optionLayoutKind(opts);
    var cls = "cp-opts cp-opts--" + lay + (lay === "2col" ? " cp-opts--row" : "");
    var grid = el("ol", cls);
    var corIdx = inPlace ? keyIndexes(q) : [];
    opts.forEach(function(x, j) {
      var li = el("li", "cp-opt" + (corIdx.indexOf(j) >= 0 ? " cp-opt--correct" : ""));
      li.appendChild(el("span", "cp-opt-l", lets[j] || digits(j + 1, numMode(mode, qLtr))));
      var txt = digits(optText(x), mode);
      var oLtr = qLtr || isMostlyLatin(txt);
      var sp = el("span", "cp-opt-t");
      if (oLtr) sp.setAttribute("dir", "ltr");
      appendMathNodes(sp, txt, oLtr);
      li.appendChild(sp);
      grid.appendChild(li);
    });
    box.appendChild(grid);
    if (o.template === "worksheet") box.appendChild(lines(2, "cp-lines--work"));
    else if (o.template === "booklet") box.appendChild(lines(3, "cp-lines--work"));
  } else if (MAP_TYPES.indexOf(t) >= 0) {
    var k = q.answerKey && typeof q.answerKey === "object" && !Array.isArray(q.answerKey) ? q.answerKey : null;
    var left = Array.isArray(q.matchLeft) ? q.matchLeft.slice() : k ? Object.keys(k) : opts.map(optText);
    var right = Array.isArray(q.matchRight) ? q.matchRight.slice() : k ? Object.keys(k).map(function(a) { return String(k[a]); }) : [];
    if (!Array.isArray(q.matchRight) && right.length > 1) right = detShuffle(right, (q.id || "") + "|" + (q.stem || ""));
    var table = el("div", "cp-match");
    var colA = el("ol", "cp-match-col");
    left.forEach(function(a, j) {
      var li = el("li");
      li.appendChild(el("b", "", digits(j + 1, numMode(mode, qLtr)) + ") "));
      appendMathNodes(li, digits(a, mode), qLtr || isMostlyLatin(a));
      if (inPlace && k && k[a] != null) {
        var rIdx = right.indexOf(String(k[a]));
        var tag = rIdx >= 0 ? (lets[rIdx] || String(rIdx + 1)) : String(k[a]);
        li.appendChild(document.createTextNode("  ("));
        li.appendChild(el("span", "cp-ans-inplace", tag));
        li.appendChild(document.createTextNode(")"));
      } else {
        li.appendChild(document.createTextNode("  ( ___ )"));
      }
      colA.appendChild(li);
    });
    var colB = el("ol", "cp-match-col");
    right.forEach(function(b, j) {
      var li = el("li");
      li.appendChild(el("b", "", (lets[j] || j + 1) + ") "));
      appendMathNodes(li, digits(b, mode), qLtr || isMostlyLatin(b));
      colB.appendChild(li);
    });
    table.appendChild(colA); table.appendChild(colB);
    box.appendChild(table);
  } else if (SEQ_TYPES.indexOf(t) >= 0) {
    var src = opts.length ? opts.map(optText) : Array.isArray(q.answerKey) ? detShuffle(q.answerKey.map(String), (q.id || "") + "|" + (q.stem || "")) : [];
    var chips = el("div", "cp-chips");
    src.forEach(function(w) {
      var ch = el("span", "cp-chip");
      appendMathNodes(ch, digits(w, mode), qLtr || isMostlyLatin(w));
      chips.appendChild(ch);
    });
    box.appendChild(chips);
    box.appendChild(lines(2, "", inPlace ? keyText(q, mode, qLtr) : ""));
  } else if (t === "numeric") {
    var numBox = el("div", "cp-ans-box");
    numBox.appendChild(el("span", "", qLtr ? "Answer:" : "الإجابة:"));
    var lineSp = el("span", "cp-ans-box-line");
    if (inPlace) lineSp.appendChild(el("span", "cp-ans-inplace", keyText(q, mode, qLtr)));
    numBox.appendChild(lineSp);
    if (q.unit) numBox.appendChild(el("span", "", q.unit));
    box.appendChild(numBox);
  } else if (t === "fill_blank") {
    box.appendChild(lines(1, "cp-lines--short", inPlace ? keyText(q, mode, qLtr) : ""));
  } else if (o.isSaudi) {
    box.classList.add("cp-q--written");
    box.appendChild(lines(LONG_TYPES.indexOf(t) >= 0 ? 5 : t === "short_answer" ? 3 : 2, "cp-lines--saudi", inPlace ? keyText(q, mode, qLtr) : ""));
  } else if (LONG_TYPES.indexOf(t) >= 0) {
    box.appendChild(lines(5, "", inPlace ? keyText(q, mode, qLtr) : ""));
  } else if (t === "true_false") {
    var tf = el("div", "cp-tf");
    var tfAns = inPlace ? resolveTfBool(q) : null;
    tf.appendChild(el("span", "cp-tf-b" + (tfAns === true ? " cp-ans-inplace" : ""), qLtr ? (tfAns === true ? "( ✓ ) True" : "(   ) True") : (tfAns === true ? "( ✓ ) صواب" : "(   ) صواب")));
    tf.appendChild(el("span", "cp-tf-b" + (tfAns === false ? " cp-ans-inplace" : ""), qLtr ? (tfAns === false ? "( ✗ ) False" : "(   ) False") : (tfAns === false ? "( ✗ ) خطأ" : "(   ) خطأ")));
    box.appendChild(tf);
  } else {
    box.appendChild(lines(t === "short_answer" ? 3 : 2, "cp-lines--short", inPlace ? keyText(q, mode, qLtr) : ""));
  }
  return box;
}
function isBoolTrue(v) {
  return v === true || v === "1" || v === 1 || v === "true";
}
function normalizeTurnOverStyle(v) {
  if (v === false) return "none";
  var raw = String(v == null ? "" : v).trim();
  var s = raw.toLowerCase();
  if (s === "auto" || s === "ar_arrow" || s === "ar_flip" || s === "en_turnover" || s === "none") return s;
  if (s === "off" || s === "false" || s === "بدون") return "none";
  if (s === "flip" || raw.indexOf("اقلب") >= 0) return "ar_flip";
  if (s === "arrow" || raw.indexOf("يتبع") >= 0) return "ar_arrow";
  if (s === "en" || s.indexOf("turn over") >= 0 || s.indexOf("turnover") >= 0) return "en_turnover";
  return "auto";
}
function resolveTurnOverMarker(style, isLtr) {
  var st = normalizeTurnOverStyle(style);
  if (st === "none") return { style: "none", text: "", isLtr: !!isLtr };
  if (st === "ar_arrow") return { style: "ar_arrow", text: "يتبع ←", isLtr: false };
  if (st === "ar_flip") return { style: "ar_flip", text: "اقلب الصفحة ←", isLtr: false };
  if (st === "en_turnover") return { style: "en_turnover", text: "Turn over →", isLtr: true };
  return isLtr
    ? { style: "en_turnover", text: "Turn over →", isLtr: true }
    : { style: "ar_arrow", text: "يتبع ←", isLtr: false };
}
function isPrivateOrLocalAudioHost(rawHost) {
  var host = String(rawHost || "").trim().toLowerCase().replace(/\.+$/, "");
  if (!host || host.indexOf("..") >= 0 || AUDIO_LOCAL_HOST_RE.test(host)) return true;
  var h = host.replace(/^\[|\]$/g, "");
  if (h === "::1" || h === "::" || /^(?:0+:){1,7}0*1?$/.test(h) || /^fe[89ab][0-9a-f]:/.test(h) || /^f[cd][0-9a-f]{2}:/.test(h)) return true;
  if (h.indexOf("::ffff:") === 0) {
    var tail = h.slice(7);
    if (AUDIO_LOCAL_HOST_RE.test(tail)) return true;
    var hm = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(tail);
    if (hm) {
      var hi = parseInt(hm[1], 16), a = (hi >>> 8) & 255, b = hi & 255;
      if (a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return true;
    }
  }
  return host.indexOf(".") < 0;
}
function resolveSafePublicAudioUrl(rawUrl, publicOrigin) {
  var s = String(rawUrl == null ? "" : rawUrl).trim();
  if (!s || s.length > 512 || s.indexOf("//") === 0 || /^\s*(?:javascript|data|vbscript|file|blob):/i.test(s)) return "";
  if (s.charAt(0) === "/") {
    var orig = String(publicOrigin || (typeof location !== "undefined" && location.origin ? location.origin : "")).trim();
    if (!orig || !/^https:\/\//i.test(orig)) return "";
    try { s = new URL(s, orig).toString(); } catch (e) { return ""; }
  }
  var u;
  try { u = new URL(s); } catch (e) { return ""; }
  if (u.protocol !== "https:" || u.username || u.password || isPrivateOrLocalAudioHost(u.hostname)) return "";
  var dec = s;
  try { dec = decodeURIComponent(s); } catch (e) { /* keep raw */ }
  if (AUDIO_FORBIDDEN_RE.test(s) || AUDIO_FORBIDDEN_RE.test(dec) || /@/.test((u.search || "") + (u.hash || ""))) return "";
  return u.toString();
}
function inferClipLang(rawLang, rawUrl, label) {
  var rl = String(rawLang || "").trim().toLowerCase();
  if (/^ar\b|^ar[-_]|arabic|عربي/.test(rl)) return "ar";
  if (/^en\b|^en[-_]|english|إنجليز|انجليز/.test(rl)) return "en";
  var u = String(rawUrl || "").toLowerCase();
  if (/exam-listen-09-water|\/ar\/|[?&]lang=ar\b/.test(u)) return "ar";
  if (/\/en\/|[?&]lang=en\b/.test(u)) return "en";
  var lb = String(label || "");
  if (/[\u0600-\u06FF]/.test(lb) && !/[A-Za-z]{4,}/.test(lb)) return "ar";
  return "";
}
function collectAuthorizedAudioClips(items, opts, sheet, isKey, isLtr) {
  var o = opts || {};
  var sh = sheet || {};
  if (o.audioAuthorized === false || sh.audioAuthorized === false) return [];
  var expectedLang = isLtr ? "en" : "ar";
  var pubOrig = o.publicOrigin || sh.publicOrigin || (typeof location !== "undefined" && location.origin ? location.origin : "");
  var sheetAuth = isBoolTrue(o.audioAuthorized) || isBoolTrue(o.audioSheetAuthorized) || isBoolTrue(sh.audioAuthorized);
  var out = [], seen = {};
  var pushClip = function(rawUrl, label, itemAuth, rawLang) {
    if (!isKey && !sheetAuth && !itemAuth) return;
    var safe = resolveSafePublicAudioUrl(rawUrl, pubOrig);
    if (!safe || seen[safe]) return;
    var cLang = inferClipLang(rawLang, safe, label);
    if (cLang && cLang !== expectedLang) return;
    seen[safe] = true;
    out.push({ url: safe, label: stripInternalIds(String(label || "").trim()).slice(0, 120), lang: cLang || expectedLang });
  };
  if (o.audioUrl) pushClip(o.audioUrl, o.audioLabel || o.audioTitle || "", sheetAuth, o.audioLang || "");
  if (sh.audioUrl) pushClip(sh.audioUrl, sh.audioLabel || sh.audioTitle || "", sheetAuth, sh.audioLang || "");
  if (sh.audio && typeof sh.audio === "object" && sh.audio.url && sh.audio.authorized !== false) {
    pushClip(sh.audio.url, sh.audio.label || sh.audio.title || "", sheetAuth || isBoolTrue(sh.audio.authorized), sh.audio.lang || sh.audio.audioLang || "");
  }
  (Array.isArray(items) ? items : []).forEach(function(q) {
    if (!q || typeof q !== "object") return;
    if (q.audio && q.audio.authorized === false) return;
    var u = q.audioUrl || (q.audio && q.audio.url) || "";
    if (!u) return;
    var lbl = q.audioLabel || (q.audio && (q.audio.label || q.audio.title)) || "";
    var iAuth = isBoolTrue(q.audioAuthorized) || isBoolTrue(q.audio && q.audio.authorized);
    var qLang = q.audioLang || (q.audio && (q.audio.lang || q.audio.audioLang)) || "";
    pushClip(u, lbl, iAuth, qLang);
  });
  return out.slice(0, 3);
}
function buildAudioQrBoxEl(clips, isLtr) {
  if (!Array.isArray(clips) || !clips.length) return null;
  var frag = document.createDocumentFragment();
  clips.forEach(function(clip, idx) {
    var box = el("aside", "cp-audio-qr");
    box.setAttribute("dir", isLtr ? "ltr" : "rtl");
    box.setAttribute("data-audio-qr", "1");
    box.setAttribute("aria-label", isLtr ? "Scan to Listen" : "امسح للاستماع");
    var info = el("div", "cp-audio-qr-info");
    info.appendChild(el("p", "cp-audio-qr-head", isLtr ? "Scan to Listen — Authorized Audio" : "امسح للاستماع — مقطع صوتي مأذون"));
    var clipLbl = clip.label || (isLtr ? ("Listening Clip " + (idx + 1)) : ("المقطع الصوتي للاستماع (" + digits(idx + 1, "ar") + ")"));
    info.appendChild(el("p", "cp-audio-qr-label", clipLbl));
    var urlP = el("p", "cp-audio-qr-url w-ltr-iso", clip.url);
    urlP.setAttribute("dir", "ltr");
    info.appendChild(urlP);
    info.appendChild(el("p", "cp-audio-qr-note", isLtr ? "Audio stream only — zero transcript or answer keys encoded." : "رابط صوتي فقط — خالٍ تمامًا من النص المسموع أو مفتاح الإجابة."));
    var qrWrap = el("div", "cp-audio-qr-code");
    qrWrap.appendChild(buildQrSvgEl(clip.url, 84, isLtr ? "Scan to Listen" : "امسح للاستماع"));
    box.appendChild(info);
    box.appendChild(qrWrap);
    frag.appendChild(box);
  });
  return frag;
}
function normalizeBloomLevel(q) {
  var raw = String((q && (q.bloom || q.bloomLevel || q.cognitiveLevel || q.cognitive_level || q.cognitive || q.dok)) || "").trim().toLowerCase();
  if (raw) {
    if (/^(?:remember|recall|knowledge|dok1|1|(?:ال)?(?:تذكّ?ر|معرفة|حفظ))$/.test(raw)) return "remember";
    if (/^(?:understand|comprehen|explain|dok2|2|(?:ال)?(?:فهم|استيعاب))/.test(raw)) return "understand";
    if (/^(?:appl(?:y|ication)|use|solve|calculate|dok3|3|(?:ال)?تطبيق)/.test(raw)) return "apply";
    if (/^(?:analy|evaluat|creat|synth|hots|higher|dok4|4|(?:ال)?(?:تحليل|تقويم|تركيب|استدلال)|عليا)/.test(raw)) return "analyze";
  }
  var t = String((q && q.type) || "").toLowerCase();
  var stem = String((q && (q.stem || q.q)) || "");
  var diff = String((q && q.difficulty) || "").toLowerCase();
  if (LONG_TYPES.indexOf(t) >= 0 || t === "classification" || t === "reading_comprehension" || diff === "hard"
    || /قارن|استنتج|حلّ?ل|برهن|علّ?ل|ناقش|قيّ?م|أثبت|analy|compare|evaluat|justify|infer/i.test(stem)) return "analyze";
  if (t === "numeric" || t === "short_answer" || SEQ_TYPES.indexOf(t) >= 0 || t === "order"
    || /احسب|أوجد|حلّ|حل المعادلة|طبّ?ق|ناتج|مساحة|حجم|وزن|calc|solve|compute|apply|find the value/i.test(stem)) return "apply";
  if (t === "true_false" || t === "tf" || t === "fill_blank" || MAP_TYPES.indexOf(t) >= 0 || t === "match" || diff === "medium"
    || /فسّ?ر|لماذا|اشرح|ما المقصود|يُ?عبّ?ر|explain|describe|why|interpret|meaning/i.test(stem)) return "understand";
  return "remember";
}
function hamiltonTenthsPct(values) {
  var total = values.reduce(function(a, b) { return a + b; }, 0);
  if (!(total > 0)) return values.map(function() { return 0; });
  var raw = values.map(function(v) { return (v / total) * 1000; });
  var floors = raw.map(Math.floor);
  var rem = 1000 - floors.reduce(function(a, b) { return a + b; }, 0);
  raw.map(function(v, i) { return [v - floors[i], i]; }).sort(function(a, b) { return b[0] - a[0]; }).forEach(function(pair) {
    if (rem > 0) { floors[pair[1]] += 1; rem -= 1; }
  });
  return floors.map(function(x) { return x / 10; });
}
function computeSpecTable(items, explicitTotal, isLtr) {
  var list = Array.isArray(items) ? items : [];
  var ptInfo = resolveItemPoints(list, explicitTotal);
  var pts = ptInfo.pts.slice();
  if (pts.length && Math.abs(r2(pts.reduce(function(a, b) { return a + b; }, 0)) - ptInfo.total) >= 0.005) {
    var diff = r2(ptInfo.total - pts.reduce(function(a, b) { return a + b; }, 0));
    pts[pts.length - 1] = r2(Math.max(0, pts[pts.length - 1] + diff));
  }
  var byTopic = {}, order = [];
  var totals = { remember: 0, understand: 0, apply: 0, analyze: 0, count: 0, weightPct: 0, points: 0 };
  list.forEach(function(q, idx) {
    var rawTopic = q && (q.lessonAr || q.lessonTitle || q.lesson || q.unitAr || q.unitTitle || q.topic || q.unit || q.skillLabel || q.skill || q.skillId || q.s || q.sectionTitle);
    var topic = stripInternalIds(String(rawTopic || "").trim()) || (isLtr ? "General" : "عام");
    if (!byTopic[topic]) {
      byTopic[topic] = { topic: topic, remember: 0, understand: 0, apply: 0, analyze: 0, count: 0, weightPct: 0, points: 0 };
      order.push(topic);
    }
    var lvl = normalizeBloomLevel(q);
    var p = Number(pts[idx]) || 0;
    byTopic[topic][lvl] += 1;
    byTopic[topic].count += 1;
    byTopic[topic].points = r2(byTopic[topic].points + p);
    totals[lvl] += 1;
    totals.count += 1;
    totals.points = r2(totals.points + p);
  });
  var rows = order.map(function(k) { return byTopic[k]; });
  var wPcts = hamiltonTenthsPct(rows.map(function(r) { return r.points > 0 ? r.points : r.count; }));
  rows.forEach(function(r, i) { r.weightPct = wPcts[i]; });
  totals.weightPct = rows.length ? 100 : 0;
  var bPcts = hamiltonTenthsPct(BLOOM_KEYS.map(function(k) { return totals[k]; }));
  var bloomPct = { remember: bPcts[0], understand: bPcts[1], apply: bPcts[2], analyze: bPcts[3] };
  return { rows: rows, totals: totals, bloomPct: bloomPct };
}
function buildSpecTableEl(items, opts, isLtr, mode, isInPlace) {
  var spec = computeSpecTable(items, opts && opts.total, isLtr);
  if (!spec.rows.length) return null;
  var nm = numMode(mode, isLtr);
  var fmtPct = function(v) { return digits(String(v), nm) + (isLtr ? "%" : "٪"); };
  var wrap = el("section", "cp-spec-wrap" + (isInPlace ? " cp-spec-wrap--inplace" : ""));
  wrap.setAttribute("dir", isLtr ? "ltr" : "rtl");
  wrap.setAttribute("data-spec-table", "1");
  wrap.appendChild(el("h3", "cp-spec-title", isLtr ? "Table of Specifications (Auto-Computed — Teacher Copy Only)" : "جدول المواصفات الوزاري (تلقائي — نسخة المعلم فقط)"));
  var tbl = el("table", "cp-spec-table");
  var thead = el("thead"), hr = el("tr");
  (isLtr
    ? ["Unit / Skill", "Remember", "Understand", "Apply", "Analyze", "Items", "Weight %", "Marks"]
    : ["الوحدة / المهارة", "تذكر", "فهم", "تطبيق", "تحليل", "الفقرات", "الوزن ٪", "الدرجة"]
  ).forEach(function(h) { hr.appendChild(el("th", "", h)); });
  thead.appendChild(hr); tbl.appendChild(thead);
  var topicQNos = {};
  (Array.isArray(items) ? items : []).forEach(function(q, idx) {
    var rawT = q && (q.lessonAr || q.lessonTitle || q.lesson || q.unitAr || q.unitTitle || q.topic || q.unit || q.skillLabel || q.skill || q.skillId || q.s || q.sectionTitle);
    var k = stripInternalIds(String(rawT || "").trim()) || (isLtr ? "General" : "عام");
    if (!topicQNos[k]) topicQNos[k] = [];
    topicQNos[k].push(idx + 1);
  });
  var tbody = el("tbody");
  spec.rows.forEach(function(r) {
    var tr = el("tr");
    var tdTopic = el("td", "cp-spec-topic");
    tdTopic.appendChild(document.createTextNode(digits(r.topic, mode)));
    var qns = topicQNos[r.topic];
    if (qns && qns.length) {
      tdTopic.appendChild(el("span", "cp-spec-qnos", " (" + (isLtr ? "Q" : "س") + qns.map(function(n) { return digits(n, nm); }).join(isLtr ? ", " : "، ") + ")"));
    }
    tr.appendChild(tdTopic);
    tr.appendChild(el("td", "", digits(r.remember, nm)));
    tr.appendChild(el("td", "", digits(r.understand, nm)));
    tr.appendChild(el("td", "", digits(r.apply, nm)));
    tr.appendChild(el("td", "", digits(r.analyze, nm)));
    tr.appendChild(el("td", "", digits(r.count, nm)));
    tr.appendChild(el("td", "", fmtPct(r.weightPct)));
    tr.appendChild(el("td", "", digits(r.points, nm)));
    tbody.appendChild(tr);
  });
  tbl.appendChild(tbody);
  var tfoot = el("tfoot"), fr = el("tr");
  fr.appendChild(el("td", "cp-spec-topic", isLtr ? "Total" : "المجموع الكلي"));
  fr.appendChild(el("td", "", digits(spec.totals.remember, nm)));
  fr.appendChild(el("td", "", digits(spec.totals.understand, nm)));
  fr.appendChild(el("td", "", digits(spec.totals.apply, nm)));
  fr.appendChild(el("td", "", digits(spec.totals.analyze, nm)));
  fr.appendChild(el("td", "", digits(spec.totals.count, nm)));
  fr.appendChild(el("td", "", fmtPct(spec.totals.weightPct)));
  fr.appendChild(el("td", "", digits(spec.totals.points, nm)));
  tfoot.appendChild(fr); tbl.appendChild(tfoot);
  wrap.appendChild(tbl);
  var bSummary = isLtr
    ? ("Bloom Cognitive Mix: Remember " + fmtPct(spec.bloomPct.remember) + " · Understand " + fmtPct(spec.bloomPct.understand) + " · Apply " + fmtPct(spec.bloomPct.apply) + " · Analyze " + fmtPct(spec.bloomPct.analyze))
    : ("توزيع مستويات بلوم: تذكر " + fmtPct(spec.bloomPct.remember) + " · فهم " + fmtPct(spec.bloomPct.understand) + " · تطبيق " + fmtPct(spec.bloomPct.apply) + " · تحليل " + fmtPct(spec.bloomPct.analyze));
  wrap.appendChild(el("p", "cp-spec-summary", bSummary));
  return wrap;
}
function buildEmbeddedOmrStripEl(items, formLabel, isLtr, mode, inPlaceKey) {
  var lets = isLtr ? LETTERS_EN : LETTERS_AR;
  var tfLets = isLtr ? ["T", "F"] : ["ص", "خ"];
  var nm = numMode(mode, isLtr);
  var eligible = [], excludedItems = [], maxOpts = 0, hasTf = false;
  (Array.isArray(items) ? items : []).forEach(function(q, idx) {
    if (!isOmrEligible(q)) { excludedItems.push({ qNo: idx + 1, pts: q && Number(q.points) > 0 ? q.points : null }); return; }
    var isTf = q.type === "true_false";
    if (isTf) hasTf = true;
    var rawCnt = isTf ? 2 : q.options.length;
    var cnt = Math.max(2, Math.min(6, rawCnt));
    if (cnt > maxOpts) maxOpts = cnt;
    eligible.push({ q: q, qNo: idx + 1, optCount: cnt, isTf: isTf });
  });
  var cols = eligible.length ? Math.max(4, Math.min(6, maxOpts)) : 4;
  var groups = cols > 4 ? (eligible.length > 8 ? 2 : 1) : (eligible.length >= 25 ? 4 : eligible.length >= 13 ? 3 : eligible.length >= 6 ? 2 : 1);
  var sec = el("section", "cp-omr-bottom");
  sec.setAttribute("dir", isLtr ? "ltr" : "rtl");
  sec.setAttribute("data-embedded-omr", "1");
  sec.setAttribute("aria-label", isLtr ? "Embedded Compact OMR Bubble Strip" : "ورقة التظليل المدمجة OMR");
  var head = el("div", "cp-omr-bottom-head");
  head.appendChild(el("span", "cp-omr-bottom-title", isLtr ? "Compact OMR Answer Strip" : "ورقة التظليل المدمجة (OMR)"));
  var meta = el("div", "cp-omr-bottom-meta");
  var seat = el("span", "cp-omr-seat");
  seat.appendChild(el("span", "", isLtr ? "Seat No.:" : "رقم الجلوس:"));
  for (var sb = 0; sb < 5; sb++) seat.appendChild(el("span", "cp-omr-seat-box"));
  meta.appendChild(seat);
  var fCode = formLabel ? cleanFormLabel(formLabel, isLtr) : (isLtr ? "A" : "أ");
  var fPill = /Form|النموذج/i.test(fCode) ? fCode : (isLtr ? "Form (" + fCode + ")" : "النموذج (" + fCode + ")");
  meta.appendChild(el("span", "cp-omr-form-pill", fPill));
  head.appendChild(meta);
  sec.appendChild(head);
  var instLine = isLtr
    ? ("Shade one bubble completely per question." + (hasTf ? " · True/False: T = True (✓), F = False (✗)." : ""))
    : ("ظلّل الدائرة المقابلة لإجابتك تظليلًا كاملًا بالقلم الرصاص أو الأسود." + (hasTf ? " · الصح والخطأ: ص = صواب (✓)، خ = خطأ (✗)." : ""));
  sec.appendChild(el("p", "cp-omr-bottom-inst", instLine));
  if (eligible.length) {
    var grid = el("div", "cp-omr-bottom-grid cp-omr-bottom-grid--" + groups);
    var perCol = Math.ceil(eligible.length / groups);
    for (var g = 0; g < groups; g++) {
      var slice = eligible.slice(g * perCol, (g + 1) * perCol);
      if (!slice.length) continue;
      var tbl = el("table", "cp-omr-bottom-tbl");
      var thead = el("thead"), hr = el("tr");
      hr.appendChild(el("th", "", isLtr ? "#" : "س"));
      for (var c = 0; c < cols; c++) hr.appendChild(el("th", "", lets[c] || String(c + 1)));
      thead.appendChild(hr); tbl.appendChild(thead);
      var tbody = el("tbody");
      slice.forEach(function(entry) {
        var tr = el("tr", entry.isTf ? "cp-omr-tf-row" : "");
        tr.appendChild(el("td", "cp-omr-n", digits(entry.qNo, nm) + (entry.isTf ? (isLtr ? " (T/F)" : " (ص/خ)") : "")));
        var corIdx = inPlaceKey ? keyIndexes(entry.q) : [];
        for (var k = 0; k < cols; k++) {
          var td = el("td");
          if (k < entry.optCount) {
            var isCor = corIdx.indexOf(k) >= 0;
            var bubLbl = entry.isTf ? tfLets[k] : (lets[k] || String(k + 1));
            td.appendChild(el("span", "cp-omr-cb" + (entry.isTf ? " cp-omr-cb--tf" : "") + (isCor ? " cp-omr-b--correct" : ""), bubLbl));
          }
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      });
      tbl.appendChild(tbody);
      grid.appendChild(tbl);
    }
    sec.appendChild(grid);
  } else {
    sec.appendChild(el("p", "cp-omr-bottom-note", isLtr ? "No objective bubble items in this sheet." : "لا توجد فقرات موضوعية للتظليل في هذه الورقة."));
  }
  if (excludedItems.length) {
    var manWrap = el("div", "cp-omr-bottom-manual");
    manWrap.appendChild(el("strong", "", isLtr ? "Manual Grading (Essay / Written — Excluded from OMR): " : "الأسئلة المقالية / الكتابية (تُصحَّح يدويًا — خارج التظليل): "));
    excludedItems.forEach(function(ex, ei) {
      if (ei > 0) manWrap.appendChild(document.createTextNode("  ·  "));
      manWrap.appendChild(el("span", "cp-omr-manual-pill", (isLtr ? "Q" : "س") + digits(ex.qNo, nm) + ": [ ___" + (ex.pts ? (" / " + digits(ex.pts, nm)) : "") + " ]"));
    });
    sec.appendChild(manWrap);
  }
  return sec;
}
function renderSheetInternal(sheet, opts, inPlaceKey) {
  var o = opts || {};
  var mode = normMode(o.digits);
  var items = Array.isArray(sheet.items) ? sheet.items : [];
  var isLtr = isEnglishSheet(sheet);
  var nm = numMode(mode, isLtr);
  var inkSaver = isBoolTrue(o.inkSaver);
  var turnMarker = resolveTurnOverMarker(o.turnOverStyle, isLtr);
  var embedOmr = isBoolTrue(o.embeddedOmrStrip) || isBoolTrue(sheet.embeddedOmrStrip);
  var tpl = o.template || o.tpl || sheet.template || "exam";
  if (tpl !== "worksheet" && tpl !== "booklet") tpl = "exam";
  var ctx = resolveSaudiCtx(sheet, o, tpl);
  var gradesOn = o.gradeTable !== void 0 ? Boolean(o.gradeTable) : o.grades !== void 0 ? Boolean(o.grades) : true;
  var studentOn = o.studentInfo !== void 0 ? o.studentInfo !== false : o.student !== false;
  var cleanForm = cleanFormLabel(sheet.formLabel, isLtr);
  var formBadge = saudiFormText(sheet.formLabel, isLtr, o);
  var tplTag = tpl === "worksheet" ? (isLtr ? "Worksheet" : "ورقة عمل") : tpl === "booklet" ? (isLtr ? "Practice Booklet" : "كتيّب تدريبي") : "";
  var ptInfo = resolveItemPoints(items, o.total);
  var total = ptInfo.total;
  var pts = ptInfo.pts;
  var sections = groupExamSections(items, total, mode, isLtr, pts);
  var pages = ctx.isSaudi ? estimateSaudiPages(items, sections, { sigTable: ctx.sigTable, mirror: ctx.mirror, tpl: tpl }) : Math.max(1, Math.ceil(items.length / 8));
  var paperCls = "cp-paper cp-paper--" + tpl
    + (o.color === "bw" || inkSaver ? " cp-paper--bw" : "")
    + (inkSaver ? " cp-ink-saver" : "")
    + (ctx.isSaudi ? " cp-paper--saudi cp-paper--" + ctx.mirror + (isLtr ? " cp-paper--saudi-en" : "") + (pages > 1 ? " cp-paper--saudi-multi" : "") : "")
    + (pages > 1 ? " cp-paper--multi" : "")
    + " cp-turnover--" + turnMarker.style
    + (ctx.border ? " cp-paper--border" : "")
    + (inPlaceKey ? " cp-paper--inplace-key" : "");
  var paper = el("article", paperCls);
  paper.style.setProperty("--cp-accent", inkSaver ? "#000000" : (COLORS[o.color] || COLORS.teal));
  var cleanTitle = stripConflictingYearTag(stripInternalIds(sheet.title || (isLtr ? "Exam Sheet" : "ورقة أسئلة")), ctx.examYear);
  var rawFormMatch = /(?:FORM[-\s]*|النموذج\s*\(?|نموذج\s*\(?)\s*([أبجدهـوA-Fa-f0-9]+)\)?$/i.exec(String(sheet.formLabel || "").trim());
  var formCodeClean = rawFormMatch ? rawFormMatch[1].trim() : (isLtr ? "A" : "أ");
  if (isLtr && AR_EN_FORM[formCodeClean]) formCodeClean = AR_EN_FORM[formCodeClean];
  if (!isLtr && EN_AR_FORM[formCodeClean.toUpperCase()]) formCodeClean = EN_AR_FORM[formCodeClean.toUpperCase()];
  paper.setAttribute("data-digits-mode", nm);
  paper.setAttribute("data-is-ltr", isLtr ? "1" : "0");
  paper.setAttribute("data-cliche-template", ctx.mirror);
  paper.setAttribute("data-ink-saver", inkSaver ? "1" : "0");
  paper.setAttribute("data-turnover-style", turnMarker.style);
  paper.setAttribute("data-turnover-text", turnMarker.text);
  paper.setAttribute("data-turnover-ltr", turnMarker.isLtr ? "1" : "0");
  paper.setAttribute("data-cont-header", isLtr ? ("Continued: " + cleanTitle) : ("تابع اختبار: " + cleanTitle));
  if (o.font && (o.font === "majalla" || o.font === "traditional" || o.font === "arial")) paper.setAttribute("data-exam-font", o.font);
  if (ctx.border) {
    var frame = el("div", "cp-page-frame");
    frame.setAttribute("aria-hidden", "true");
    paper.appendChild(frame);
  }
  if (ctx.isSaudi && ctx.mirror === "detailed") {
    var detFoot = el("div", "cp-det-fixed-foot");
    detFoot.setAttribute("dir", "rtl");
    var gradeFootAr = ctx.grade ? (ctx.grade.indexOf("الصف") === 0 ? ctx.grade : ("الصف " + ctx.grade)) : "";
    var formFootLbl = inPlaceKey ? ("نموذج الإجابة " + formCodeClean) : ("النموذج " + formCodeClean);
    detFoot.textContent = [digits(gradeFootAr, mode), formFootLbl].filter(Boolean).join("  /  ");
    paper.appendChild(detFoot);
  }
  var target = mountTarget(paper, ctx.border);
  if (ctx.isSaudi) {
    if (ctx.mirror === "detailed") {
      target.appendChild(buildDetailedCoverPage(ctx, {
        title: cleanTitle,
        formBadge: formBadge,
        formCode: formCodeClean,
        showFormOnCover: o.showFormBadge !== false,
        tplTag: tplTag,
        isKey: !!inPlaceKey,
        inPlaceKey: !!inPlaceKey,
        isLtr: isLtr,
        showStudent: studentOn,
        sections: sections,
        count: items.length,
        pages: pages,
        total: total,
        mode: mode
      }));
    } else {
      target.appendChild(buildSaudiCliche(ctx, {
        title: cleanTitle,
        formBadge: formBadge,
        tplTag: tplTag,
        isKey: !!inPlaceKey,
        inPlaceKey: !!inPlaceKey,
        isLtr: isLtr,
        showStudent: studentOn,
        sections: sections,
        count: items.length,
        pages: pages,
        total: total,
        mode: mode
      }));
    }
  } else {
    var head = el("header", "cp-head");
    if (inPlaceKey) {
      var hBadge = el("div", "cp-inplace-badge", isLtr ? "Answer Key — Teacher Copy" : "للمعلّم فقط — نموذج الإجابة");
      head.appendChild(hBadge);
    }
    if (o.header === "full" || o.hdr === "full") {
      var grid = el("div", "cp-head-grid");
      var r = el("div", "cp-head-col");
      r.appendChild(el("strong", "cp-head-k", o.schoolName || o.school || (isLtr ? "School / Organization: .................." : "المدرسة / الجهة: ..................")));
      r.appendChild(el("span", "", sheet.termLabel || (isLtr ? "Academic Term: .................." : "الفصل الدراسي: ..................")));
      r.appendChild(buildMonoBrandEl());
      var m = el("div", "cp-head-col cp-head-mid");
      m.appendChild(el("h2", "cp-title", cleanTitle));
      if (cleanForm) m.appendChild(el("span", "cp-form", cleanForm));
      var l = el("div", "cp-head-col");
      l.appendChild(field(isLtr ? "Subject" : "المادة", o.subject || sheet.subjectLabel || ""));
      l.appendChild(field(isLtr ? "Grade" : "الصف", o.grade || sheet.gradeLabel || ""));
      l.appendChild(field(isLtr ? "Teacher" : ctx.gender.teacherShortAr, o.teacher || ""));
      l.appendChild(field(isLtr ? "Date" : "التاريخ", o.date ? digits(o.date, mode) : ""));
      grid.appendChild(r); grid.appendChild(m); grid.appendChild(l);
      head.appendChild(grid);
    } else {
      var topRow = el("div", "cp-head-top");
      var tWrap = el("div", "cp-head-title");
      tWrap.appendChild(el("h2", "cp-title", cleanTitle));
      var meta = [tplTag, sheet.subjectLabel, sheet.gradeLabel, sheet.termLabel].filter(Boolean).join(" · ");
      if (meta) tWrap.appendChild(el("p", "cp-meta", meta));
      if (cleanForm) tWrap.appendChild(el("span", "cp-form", cleanForm));
      topRow.appendChild(tWrap);
      topRow.appendChild(buildMonoBrandEl());
      head.appendChild(topRow);
    }
    target.appendChild(head);
  }
  if (studentOn && !ctx.isSaudi) {
    var st = el("div", "cp-student");
    if (isLtr) st.setAttribute("dir", "ltr");
    st.appendChild(field(isLtr ? "Student Name" : ctx.gender.studentShortAr, ""));
    st.appendChild(field(isLtr ? "Class" : "الفصل", ""));
    target.appendChild(st);
  }
  if (!ctx.isSaudi && gradesOn && tpl === "exam") {
    var tb = el("table", "cp-grade");
    var tr1 = el("tr"), tr2 = el("tr");
    (isLtr
      ? [["Total Marks", digits(total, numMode(mode, true))], ["Earned", ""], ["Grader", ""], ["Signature", ""]]
      : [["الدرجة الكلية", digits(total, numMode(mode, false))], ["الدرجة المستحقة", ""], [ctx.gender.graderShortAr, ""], ["التوقيع", ""]]).forEach(function(c) {
      tr1.appendChild(el("th", "", c[0]));
      tr2.appendChild(el("td", "", c[1]));
    });
    tb.appendChild(tr1); tb.appendChild(tr2);
    target.appendChild(tb);
  }
  var sheetAudioClips = collectAuthorizedAudioClips(items, o, sheet, !!inPlaceKey, isLtr);
  if (sheetAudioClips.length) {
    var sheetAudioEl = buildAudioQrBoxEl(sheetAudioClips, isLtr);
    if (sheetAudioEl) target.appendChild(sheetAudioEl);
  }
  var bodyContent;
  if (ctx.isSaudi) {
    bodyContent = el("div", "cp-saudi-body");
    var secCfg = { isLtr: isLtr, mode: mode, inPlaceKey: !!inPlaceKey, tpl: tpl, mirror: ctx.mirror, hasDecorate: typeof o.decorate === "function" };
    sections.forEach(function(sec) {
      var richKind = detectRichSectionKind(sec, secCfg);
      if (richKind === "guided_composition") {
        bodyContent.appendChild(renderGuidedCompositionSection(sec, secCfg));
        return;
      }
      if (richKind === "picture_tf") {
        bodyContent.appendChild(renderPictureTfSection(sec, secCfg));
        return;
      }
      if (richKind === "picture_match") {
        bodyContent.appendChild(renderPictureMatchSection(sec, secCfg));
        return;
      }
      if (richKind === "orthography") {
        bodyContent.appendChild(renderOrthographySection(sec, secCfg));
        return;
      }
      if (richKind === "framed_mcq") {
        bodyContent.appendChild(renderFramedMcqSection(sec, secCfg));
        return;
      }
      var ban = el("div", "cp-sec-banner" + (sec.pageBreakBefore ? " cp-sec-break-before" : ""));
      if (isLtr) ban.setAttribute("dir", "ltr");
      var r1 = el("div", "cp-sec-r1");
      r1.appendChild(el("strong", "", isLtr ? "Question " + digits(sec.secIdx + 1, nm) + ": " + sec.titleEn : "السؤال " + sec.ordAr + " : " + sec.titleAr));
      var earnSp = el("span", "cp-sec-earned");
      earnSp.appendChild(el("span", "cp-sec-earn-lbl", isLtr ? "Score" : "الدرجة"));
      r1.appendChild(earnSp);
      r1.appendChild(el("span", "cp-sec-max", digits(sec.marks, nm) + " " + marksWord(sec.marks, isLtr)));
      ban.appendChild(r1);
      var r2Row = el("div", "cp-sec-r2");
      r2Row.appendChild(el("span", "cp-sec-inst", isLtr ? sec.instEn : sec.instAr));
      r2Row.appendChild(el("span", "cp-sec-breakdown", isLtr ? sec.weightBreakdownEn : sec.weightBreakdownAr));
      ban.appendChild(r2Row);
      if (Array.isArray(sec.wordBank) && sec.wordBank.length) {
        var wb = el("div", "cp-word-bank");
        wb.appendChild(el("strong", "", isLtr ? "Word Bank: " : "بنك الكلمات: "));
        wb.appendChild(document.createTextNode(sec.wordBank.join("   ·   ")));
        ban.appendChild(wb);
      }
      bodyContent.appendChild(ban);
      var ol = el("ol", "cp-qs" + (isLtr ? " cp-ltr" : ""));
      if (isLtr) ol.setAttribute("dir", "ltr");
      sec.items.forEach(function(entry) {
        var node = renderQuestion(entry.q, entry.idx, {
          digits: mode,
          points: pts,
          showPoints: false,
          isLtr: isLtr,
          template: tpl,
          isSaudi: true,
          inPlaceKey: !!inPlaceKey
        });
        if (typeof o.decorate === "function") o.decorate(node, entry.q, entry.idx);
        ol.appendChild(node);
      });
      bodyContent.appendChild(ol);
    });
  } else {
    var instrText = tpl === "worksheet"
      ? (isLtr ? "Show your working clearly in the space provided below each item:" : "اقرأ كل سؤال بعناية واستخدم المساحة المخصصة للحل والتفكير:")
      : tpl === "booklet"
        ? (isLtr ? "Practice Booklet — Complete each exercise step by step:" : "كتيّب تدريبي — أجب عن الأنشطة التالية بالخطوات ثم راجع بطاقة التحقق الذاتي:")
        : (isLtr ? "Directions: Answer the following questions carefully:" : "أجب عن الأسئلة التالية:");
    var instr = el("p", "cp-instr", instrText);
    if (isLtr) instr.setAttribute("dir", "ltr");
    target.appendChild(instr);
    bodyContent = el("ol", "cp-qs" + (isLtr ? " cp-ltr" : ""));
    if (isLtr) bodyContent.setAttribute("dir", "ltr");
    items.forEach(function(q, i) {
      var node = renderQuestion(q, i, {
        digits: mode,
        points: pts,
        showPoints: !!(gradesOn && tpl === "exam"),
        isLtr: isLtr,
        template: tpl,
        isSaudi: false,
        inPlaceKey: !!inPlaceKey
      });
      if (typeof o.decorate === "function") o.decorate(node, q, i);
      bodyContent.appendChild(node);
    });
  }
  if (!embedOmr && (o.omr || sheet.omr)) {
    var cols = el("div", "cp-body-cols cp-body-cols--omr");
    cols.appendChild(bodyContent);
    cols.appendChild(buildOmrStrip(items, cleanForm, isLtr, mode, !!inPlaceKey));
    target.appendChild(cols);
  } else {
    target.appendChild(bodyContent);
  }
  if (embedOmr && items.length) {
    target.appendChild(buildEmbeddedOmrStripEl(items, sheet.formLabel, isLtr, mode, !!inPlaceKey));
  }
  if (tpl === "booklet") {
    var chk = el("table", "cp-grade cp-booklet-check");
    var cr1 = el("tr"), cr2 = el("tr");
    (isLtr ? ["Self-Check", "Solved Alone", "Needs Review", "Teacher Note"] : ["بطاقة التحقق الذاتي", "أنجزته بمفردي", "أحتاج مراجعة", "ملاحظة " + ctx.gender.teacherShortAr]).forEach(function(h) {
      cr1.appendChild(el("th", "", h));
    });
    (isLtr ? ["Mastery Level", "☐ Yes · ☐ Partially", "☐ Yes · ☐ No", ""] : ["مستوى الإتقان", "☐ نعم · ☐ جزئيًا", "☐ نعم · ☐ لا", ""]).forEach(function(v) {
      cr2.appendChild(el("td", "", v));
    });
    chk.appendChild(cr1); chk.appendChild(cr2);
    target.appendChild(chk);
  }
  if (!items.length) target.appendChild(el("p", "cp-empty", isLtr ? "No questions selected for printing." : "لا توجد أسئلة مختارة للطباعة."));
  if (ctx.isSaudi) {
    var closingEl;
    if (ctx.mirror === "detailed") {
      closingEl = el("div", "cp-closing cp-closing--detailed-plain");
      closingEl.setAttribute("dir", "rtl");
      var sgEnd = ctx.gender.studentGender;
      closingEl.appendChild(el("div", "cp-closing-plain-end", sgEnd === "girls" ? "انتهت الأسئلة، بالتوفيق لكِ" : "انتهت الأسئلة، بالتوفيق لك"));
      if (ctx.teacher) {
        closingEl.appendChild(el("div", "cp-closing-plain-teacher", (isLtr ? "Teacher: " : ctx.gender.teacherLabelAr) + ctx.teacher));
      }
    } else {
      closingEl = buildSaudiClosing(ctx, isLtr, false);
      closingEl.appendChild(el("footer", "cp-foot", inPlaceKey
        ? (isLtr ? "Answer Key — Teacher Copy · Prepared via Wisaa Platform — For Internal School Use" : "نموذج إجابة خاص بالمعلم — أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي")
        : (isLtr ? "Prepared via Wisaa Platform — For Internal School Use" : "أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي")));
    }
    target.appendChild(closingEl);
  } else {
    target.appendChild(el("footer", "cp-foot", inPlaceKey
      ? (isLtr ? "Answer Key — Teacher Copy · Prepared via Wisaa Platform" : "مفتاح إجابة خاص بالمعلم — أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي")
      : (isLtr ? "End of Questions · Prepared via Wisaa Platform — For Internal School Use" : "انتهت الأسئلة — بالتوفيق · أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي")));
  }
  if (inPlaceKey && isBoolTrue(o.includeSpecTable)) {
    var inPlaceSpec = buildSpecTableEl(items, o, isLtr, mode, true);
    if (inPlaceSpec) target.appendChild(inPlaceSpec);
  }
  return paper;
}
function render(sheet, opts) {
  return renderSheetInternal(sheet, opts, false);
}
function renderInPlaceKey(sheet, opts) {
  return renderSheetInternal(sheet, opts, true);
}
function renderKey(sheet, opts) {
  var o = opts || {};
  if (o.keyStyle === "inplace") return renderInPlaceKey(sheet, o);
  var mode = normMode(o.digits);
  var items = Array.isArray(sheet.items) ? sheet.items : [];
  var isLtr = isEnglishSheet(sheet);
  var nm = numMode(mode, isLtr);
  var tpl = o.template || o.tpl || sheet.template || "exam";
  if (tpl !== "worksheet" && tpl !== "booklet") tpl = "exam";
  var ctx = resolveSaudiCtx(sheet, o, tpl);
  var showExplain = o.showExplain !== void 0 ? Boolean(o.showExplain) : Boolean(o.explain);
  var inkSaver = isBoolTrue(o.inkSaver);
  var turnMarker = resolveTurnOverMarker(o.turnOverStyle, isLtr);
  var cleanForm = cleanFormLabel(sheet.formLabel, isLtr);
  var formBadge = saudiFormText(sheet.formLabel, isLtr, o);
  var paperCls = "cp-paper cp-paper--key"
    + (o.color === "bw" || inkSaver ? " cp-paper--bw" : "")
    + (inkSaver ? " cp-ink-saver" : "")
    + (ctx.isSaudi ? " cp-paper--saudi cp-paper--" + ctx.mirror + (isLtr ? " cp-paper--saudi-en" : "") : "")
    + " cp-turnover--" + turnMarker.style
    + (ctx.border ? " cp-paper--border" : "");
  var paper = el("article", paperCls);
  paper.style.setProperty("--cp-accent", inkSaver ? "#000000" : (COLORS[o.color] || COLORS.teal));
  paper.setAttribute("data-digits-mode", nm);
  paper.setAttribute("data-is-ltr", isLtr ? "1" : "0");
  paper.setAttribute("data-cliche-template", ctx.mirror);
  paper.setAttribute("data-ink-saver", inkSaver ? "1" : "0");
  paper.setAttribute("data-turnover-style", turnMarker.style);
  paper.setAttribute("data-turnover-text", turnMarker.text);
  paper.setAttribute("data-turnover-ltr", turnMarker.isLtr ? "1" : "0");
  if (o.font && (o.font === "majalla" || o.font === "traditional" || o.font === "arial")) paper.setAttribute("data-exam-font", o.font);
  if (ctx.border) {
    var frame = el("div", "cp-page-frame");
    frame.setAttribute("aria-hidden", "true");
    paper.appendChild(frame);
  }
  if (ctx.isSaudi && ctx.mirror === "detailed") {
    var detFoot = el("div", "cp-det-fixed-foot");
    detFoot.setAttribute("dir", "rtl");
    var gradeFootAr = ctx.grade ? (ctx.grade.indexOf("الصف") === 0 ? ctx.grade : ("الصف " + ctx.grade)) : "";
    var formFootLbl = inPlaceKey ? ("نموذج الإجابة " + formCodeClean) : ("النموذج " + formCodeClean);
    detFoot.textContent = [digits(gradeFootAr, mode), formFootLbl].filter(Boolean).join("  /  ");
    paper.appendChild(detFoot);
  }
  var target = mountTarget(paper, ctx.border);
  var cleanKeyTitle = stripConflictingYearTag(stripInternalIds(sheet.title || (isLtr ? "Exam Sheet" : "ورقة أسئلة")), ctx.examYear);
  var total = resolveItemPoints(items, o.total).total;
  var bias = checkKeyDistributionBias(items);
  var keyAudioClips = collectAuthorizedAudioClips(items, o, sheet, true, isLtr);
  if (ctx.isSaudi) {
    target.appendChild(buildSaudiCliche(ctx, { title: cleanKeyTitle, formBadge: formBadge, tplTag: "", isKey: true, inPlaceKey: false, isLtr: isLtr, showStudent: false, sections: [], count: items.length, pages: 1, total: total, mode: mode }));
    if (keyAudioClips.length) {
      var kAudEl = buildAudioQrBoxEl(keyAudioClips, isLtr);
      if (kAudEl) target.appendChild(kAudEl);
    }
    if (bias.flagged) target.appendChild(el("p", "cp-bias-warn", bias.warningAr));
    var strip = el("div", "cp-key-strip");
    if (isLtr) strip.setAttribute("dir", "ltr");
    var lets = isLtr ? LETTERS_EN : LETTERS_AR;
    items.forEach(function(q, i) {
      var kis = keyIndexes(q);
      var shortAns = q.type === "true_false"
        ? (resolveTfBool(q) === true ? (isLtr ? "T" : "✓") : resolveTfBool(q) === false ? (isLtr ? "F" : "✗") : "—")
        : (kis.length ? kis.map(function(k) { return lets[k] || String(k + 1); }).join(isLtr ? "," : "،") : keyText(q, mode, isLtr).slice(0, 14));
      strip.appendChild(el("span", "", digits(i + 1, nm) + "-" + shortAns));
    });
    target.appendChild(strip);
    var ktbl = el("table", "cp-key-table");
    if (isLtr) ktbl.setAttribute("dir", "ltr");
    var kth = el("thead"), khr = el("tr");
    khr.appendChild(el("th", "", isLtr ? "Q." : "السؤال"));
    khr.appendChild(el("th", "", isLtr ? "Correct Answer" : "الإجابة الصحيحة"));
    if (showExplain) khr.appendChild(el("th", "", isLtr ? "Explanation" : "الشرح"));
    kth.appendChild(khr); ktbl.appendChild(kth);
    var ktb = el("tbody");
    items.forEach(function(q, i) {
      var tr = el("tr");
      tr.appendChild(el("td", "cp-kt-n", digits(i + 1, nm)));
      var tdAns = el("td");
      var kt = keyText(q, mode, isLtr);
      if (isLtr || isMostlyLatin(kt)) tdAns.setAttribute("dir", "ltr");
      appendMathNodes(tdAns, kt, isLtr || isMostlyLatin(kt));
      tr.appendChild(tdAns);
      if (showExplain) {
        var tdEx = el("td");
        if (q.explanation) appendMathNodes(tdEx, q.explanation, isMostlyLatin(q.explanation));
        else tdEx.textContent = "—";
        tr.appendChild(tdEx);
      }
      ktb.appendChild(tr);
    });
    ktbl.appendChild(ktb);
    target.appendChild(ktbl);
    if (isBoolTrue(o.includeSpecTable)) {
      var saudiSpec = buildSpecTableEl(items, o, isLtr, mode, false);
      if (saudiSpec) target.appendChild(saudiSpec);
    }
    target.appendChild(buildSaudiClosing(ctx, isLtr, true));
    target.appendChild(el("footer", "cp-foot", isLtr ? "Answer Key — Teacher Copy · Prepared via Wisaa Platform" : "نموذج إجابة خاص بالمعلم — أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي"));
    return paper;
  }
  var head = el("header", "cp-head");
  var topRow = el("div", "cp-head-top");
  var tWrap = el("div", "cp-head-title");
  tWrap.appendChild(el("h2", "cp-title", (isLtr ? "Answer Key — " : "مفتاح الإجابة — ") + cleanKeyTitle));
  if (cleanForm) tWrap.appendChild(el("span", "cp-form", cleanForm));
  topRow.appendChild(tWrap);
  topRow.appendChild(buildMonoBrandEl());
  head.appendChild(topRow);
  paper.appendChild(head);
  if (keyAudioClips.length) {
    var kAudPlain = buildAudioQrBoxEl(keyAudioClips, isLtr);
    if (kAudPlain) paper.appendChild(kAudPlain);
  }
  if (bias.flagged) paper.appendChild(el("p", "cp-bias-warn", bias.warningAr));
  var list = el("ol", "cp-key");
  if (isLtr) list.setAttribute("dir", "ltr");
  items.forEach(function(q, i) {
    var li = el("li", "cp-key-row");
    li.appendChild(el("span", "cp-q-num", digits(i + 1, nm)));
    var body = el("div");
    var kt = keyText(q, mode, isLtr);
    var strong = el("strong");
    appendMathNodes(strong, kt, isLtr || isMostlyLatin(kt));
    body.appendChild(strong);
    if (showExplain && q.explanation) {
      var ex = el("p", "cp-key-ex");
      appendMathNodes(ex, q.explanation, isMostlyLatin(q.explanation));
      body.appendChild(ex);
    }
    li.appendChild(body);
    list.appendChild(li);
  });
  paper.appendChild(list);
  if (isBoolTrue(o.includeSpecTable)) {
    var plainSpec = buildSpecTableEl(items, o, isLtr, mode, false);
    if (plainSpec) paper.appendChild(plainSpec);
  }
  paper.appendChild(el("footer", "cp-foot", isLtr ? "Answer Key — Teacher Copy · Prepared via Wisaa Platform" : "مفتاح إجابة خاص بالمعلم — أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي"));
  return paper;
}

// ============================================================================
// Pure-JS ISO/IEC 18004 QR Code SVG DOM Builder (Byte Mode, ECC M, v1-6)
// Zero external dependencies, pure DOM SVG nodes, crisp vector QR for print/PDF.
// ============================================================================
var QR_EXP = new Uint8Array(512), QR_LOG = new Uint8Array(256);
(function() {
  var x = 1;
  for (var i = 0; i < 255; i++) {
    QR_EXP[i] = x; QR_LOG[x] = i;
    x <<= 1; if (x & 0x100) x ^= 0x11d;
  }
  for (var j = 255; j < 512; j++) QR_EXP[j] = QR_EXP[j - 255];
})();
function qrGfMul(a, b) { return a === 0 || b === 0 ? 0 : QR_EXP[QR_LOG[a] + QR_LOG[b]]; }
function qrRsEncode(data, ecCount) {
  var poly = [1];
  for (var i = 0; i < ecCount; i++) {
    var next = new Array(poly.length + 1).fill(0), f = QR_EXP[i];
    for (var j = 0; j < poly.length; j++) { next[j] ^= poly[j]; next[j + 1] ^= qrGfMul(poly[j], f); }
    poly = next;
  }
  var rem = new Uint8Array(ecCount);
  for (var d = 0; d < data.length; d++) {
    var fac = data[d] ^ rem[0];
    rem.copyWithin(0, 1); rem[ecCount - 1] = 0;
    if (fac !== 0) for (var k = 0; k < ecCount; k++) rem[k] ^= qrGfMul(poly[k + 1], fac);
  }
  return rem;
}
var QR_VERSIONS_M = [
  [1, 21, 16, 10, 1, []],
  [2, 25, 28, 16, 1, [6, 18]],
  [3, 29, 44, 26, 1, [6, 22]],
  [4, 33, 64, 18, 2, [6, 26]],
  [5, 37, 86, 24, 2, [6, 30]],
  [6, 41, 108, 16, 4, [6, 34]]
];
var QR_FORMAT_M = [0x5412, 0x5125, 0x5E7C, 0x5B4B, 0x45F9, 0x40CE, 0x4F97, 0x4AA0];
function encodeQrMatrix(text) {
  var raw = typeof TextEncoder !== "undefined"
    ? new TextEncoder().encode(String(text || "").slice(0, 104))
    : (function(str) { var a = new Uint8Array(str.length); for (var z = 0; z < str.length; z++) a[z] = str.charCodeAt(z) & 255; return a; })(String(text || "").slice(0, 104));
  var spec = QR_VERSIONS_M[QR_VERSIONS_M.length - 1];
  for (var si = 0; si < QR_VERSIONS_M.length; si++) { if (raw.length + 2 <= QR_VERSIONS_M[si][2]) { spec = QR_VERSIONS_M[si]; break; } }
  var size = spec[1], totalData = spec[2], ecPerBlock = spec[3], numBlocks = spec[4], alignCenters = spec[5];
  var payload = raw.subarray(0, Math.min(raw.length, totalData - 2));
  var bits = [];
  var pushBits = function(val, len) { for (var b = len - 1; b >= 0; b--) bits.push((val >> b) & 1); };
  pushBits(4, 4); pushBits(payload.length, 8);
  for (var pi = 0; pi < payload.length; pi++) pushBits(payload[pi], 8);
  var maxBits = totalData * 8;
  for (var t = 0; t < 4 && bits.length < maxBits; t++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);
  var dataBytes = new Uint8Array(totalData);
  for (var bi = 0; bi < bits.length / 8; bi++) {
    var v = 0; for (var k = 0; k < 8; k++) v = (v << 1) | bits[bi * 8 + k];
    dataBytes[bi] = v;
  }
  var padIdx = bits.length / 8, padToggle = 0;
  while (padIdx < totalData) dataBytes[padIdx++] = padToggle++ % 2 === 0 ? 0xEC : 0x11;
  var blockLen = totalData / numBlocks, dataBlocks = [], ecBlocks = [];
  for (var b = 0; b < numBlocks; b++) {
    var blk = dataBytes.subarray(b * blockLen, (b + 1) * blockLen);
    dataBlocks.push(blk); ecBlocks.push(qrRsEncode(blk, ecPerBlock));
  }
  var codewords = [];
  for (var ci = 0; ci < blockLen; ci++) for (var db = 0; db < numBlocks; db++) codewords.push(dataBlocks[db][ci]);
  for (var ei = 0; ei < ecPerBlock; ei++) for (var eb = 0; eb < numBlocks; eb++) codewords.push(ecBlocks[eb][ei]);
  var mod = new Uint8Array(size * size), isFunc = new Uint8Array(size * size);
  var setFunc = function(r, c, dark) {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    mod[r * size + c] = dark ? 1 : 0; isFunc[r * size + c] = 1;
  };
  var drawFinder = function(r0, c0) {
    for (var dr = -1; dr <= 7; dr++) for (var dc = -1; dc <= 7; dc++) {
      var inO = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
      setFunc(r0 + dr, c0 + dc, inO && (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)));
    }
  };
  drawFinder(0, 0); drawFinder(0, size - 7); drawFinder(size - 7, 0);
  for (var ti = 8; ti < size - 8; ti++) { setFunc(6, ti, ti % 2 === 0); setFunc(ti, 6, ti % 2 === 0); }
  for (var ai = 0; ai < alignCenters.length; ai++) for (var aj = 0; aj < alignCenters.length; aj++) {
    var ar = alignCenters[ai], ac = alignCenters[aj];
    if ((ar === 6 && ac === 6) || (ar === 6 && ac === size - 7) || (ar === size - 7 && ac === 6)) continue;
    for (var dr = -2; dr <= 2; dr++) for (var dc = -2; dc <= 2; dc++) setFunc(ar + dr, ac + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
  }
  setFunc(size - 8, 8, 1);
  for (var fi = 0; fi <= 8; fi++) if (fi !== 6) { setFunc(8, fi, 0); setFunc(fi, 8, 0); }
  for (var fj = 0; fj < 8; fj++) { setFunc(8, size - 1 - fj, 0); if (fj < 7) setFunc(size - 1 - fj, 8, 0); }
  var bitIdx = 0, totalBits = codewords.length * 8;
  for (var right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    var upward = ((right + 1) & 2) === 0;
    for (var vert = 0; vert < size; vert++) {
      var r = upward ? (size - 1 - vert) : vert;
      for (var step = 0; step < 2; step++) {
        var c = right - step;
        if (isFunc[r * size + c]) continue;
        var bit = 0;
        if (bitIdx < totalBits) { bit = (codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1; bitIdx++; }
        mod[r * size + c] = bit;
      }
    }
  }
  var maskCond = function(k, r, c) {
    if (k === 0) return (r + c) % 2 === 0;
    if (k === 1) return r % 2 === 0;
    if (k === 2) return c % 3 === 0;
    if (k === 3) return (r + c) % 3 === 0;
    if (k === 4) return (((r >> 1) + Math.floor(c / 3)) % 2) === 0;
    if (k === 5) return ((r * c) % 2 + (r * c) % 3) === 0;
    if (k === 6) return (((r * c) % 2 + (r * c) % 3) % 2) === 0;
    return (((r + c) % 2 + (r * c) % 3) % 2) === 0;
  };
  var best = null, bestScore = Infinity;
  for (var mk = 0; mk < 8; mk++) {
    var g = mod.slice();
    for (var gr = 0; gr < size; gr++) for (var gc = 0; gc < size; gc++) if (!isFunc[gr * size + gc] && maskCond(mk, gr, gc)) g[gr * size + gc] ^= 1;
    var fmt = QR_FORMAT_M[mk];
    var fb = function(pos) { return (fmt >> pos) & 1; };
    for (var m0 = 0; m0 <= 5; m0++) g[8 * size + m0] = fb(14 - m0);
    g[8 * size + 7] = fb(8); g[8 * size + 8] = fb(7); g[7 * size + 8] = fb(6);
    for (var m1 = 0; m1 <= 5; m1++) g[(5 - m1) * size + 8] = fb(5 - m1);
    for (var m2 = 0; m2 < 8; m2++) g[8 * size + (size - 8 + m2)] = fb(7 - m2);
    for (var m3 = 0; m3 < 7; m3++) g[(size - 1 - m3) * size + 8] = fb(14 - m3);
    var p = 0, dark = 0;
    for (var pr = 0; pr < size; pr++) {
      var runR = 1;
      for (var pc = 1; pc < size; pc++) {
        if (g[pr * size + pc] === g[pr * size + pc - 1]) runR++;
        else { if (runR >= 5) p += 3 + (runR - 5); runR = 1; }
      }
      if (runR >= 5) p += 3 + (runR - 5);
    }
    for (var pc2 = 0; pc2 < size; pc2++) {
      var runC = 1;
      for (var pr2 = 1; pr2 < size; pr2++) {
        if (g[pr2 * size + pc2] === g[(pr2 - 1) * size + pc2]) runC++;
        else { if (runC >= 5) p += 3 + (runC - 5); runC = 1; }
      }
      if (runC >= 5) p += 3 + (runC - 5);
    }
    for (var br = 0; br < size - 1; br++) for (var bc = 0; bc < size - 1; bc++) {
      var bv = g[br * size + bc];
      if (bv === g[br * size + bc + 1] && bv === g[(br + 1) * size + bc] && bv === g[(br + 1) * size + bc + 1]) p += 3;
    }
    for (var gi = 0; gi < g.length; gi++) dark += g[gi];
    p += Math.floor(Math.abs((dark * 100) / g.length - 50) / 5) * 10;
    if (p < bestScore) { bestScore = p; best = g; }
  }
  return { size: size, modules: best };
}
function buildQrSvgEl(text, px, alt) {
  var NS = "http://www.w3.org/2000/svg";
  var cleanTxt = String(text || "").trim();
  var q = encodeQrMatrix(cleanTxt || "/");
  var quiet = 4, full = q.size + quiet * 2;
  var svg = document.createElementNS(NS, "svg");
  svg.setAttribute("xmlns", NS);
  svg.setAttribute("width", String(px || 120));
  svg.setAttribute("height", String(px || 120));
  svg.setAttribute("viewBox", "0 0 " + full + " " + full);
  svg.setAttribute("shape-rendering", "crispEdges");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", String(alt || "رمز QR"));
  var bg = document.createElementNS(NS, "rect");
  bg.setAttribute("width", String(full));
  bg.setAttribute("height", String(full));
  bg.setAttribute("fill", "#ffffff");
  svg.appendChild(bg);
  var d = [];
  for (var r = 0; r < q.size; r++) for (var c = 0; c < q.size; c++) {
    if (q.modules[r * q.size + c]) d.push("M" + (c + quiet) + "," + (r + quiet) + "h1v1h-1z");
  }
  var path = document.createElementNS(NS, "path");
  path.setAttribute("d", d.join(""));
  path.setAttribute("fill", "#000000");
  svg.appendChild(path);
  return svg;
}

// ============================================================================
// School Portfolio (حقيبة المدرسة) — A4 Print/PDF DOM (strictly NO answer keys!)
// ============================================================================
function renderSchoolPortfolio(pack, opts) {
  var p = pack || {};
  var o = opts || {};
  var mode = normMode(o.digits);
  var nm = numMode(mode, false);
  var wrap = el("div", "cp-portfolio");
  wrap.setAttribute("dir", "rtl");
  wrap.setAttribute("data-no-answer-keys", "1");

  // Normalize sections (explicit pack.sections OR auto-grouped from pack.exams)
  var sections = [];
  if (Array.isArray(p.sections) && p.sections.length) {
    sections = p.sections.map(function(sec, idx) {
      return {
        id: "sp-sec-" + (idx + 1),
        title: String(sec.title || ((sec.grade || "") + (sec.subject ? " — " + sec.subject : "")) || ("القسم " + digits(idx + 1, nm))),
        grade: String(sec.grade || ""),
        subject: String(sec.subject || ""),
        exams: Array.isArray(sec.exams) ? sec.exams : []
      };
    });
  } else if (Array.isArray(p.exams) && p.exams.length) {
    var byKey = {};
    var order = [];
    p.exams.forEach(function(ex) {
      var gr = String(ex && (ex.gradeLabel || ex.grade) || "عام");
      var sb = String(ex && (ex.subjectLabel || ex.subject) || "متنوع");
      var k = gr + " — " + sb;
      if (!byKey[k]) { byKey[k] = { title: k, grade: gr, subject: sb, exams: [] }; order.push(k); }
      byKey[k].exams.push(ex);
    });
    sections = order.map(function(k, idx) {
      return { id: "sp-sec-" + (idx + 1), title: byKey[k].title, grade: byKey[k].grade, subject: byKey[k].subject, exams: byKey[k].exams };
    });
  }
  var totalExams = sections.reduce(function(s, sec) { return s + sec.exams.length; }, 0);
  var totalItems = sections.reduce(function(s, sec) {
    return s + sec.exams.reduce(function(a, ex) {
      var cnt = Number(ex && ex.questionCount) || (Array.isArray(ex && ex.items) ? ex.items.length : 0);
      return a + cnt;
    }, 0);
  }, 0);

  // Page 1: Cover Page
  var cover = el("section", "cp-paper cp-sp-cover cp-page-break");
  var coverTop = el("div", "cp-sp-cover-top");
  coverTop.appendChild(buildMonoBrandEl());
  var rawLogo = typeof p.logoDataUrl === "string" ? p.logoDataUrl.trim() : "";
  if (rawLogo && rawLogo.length <= 22e4 && SAFE_LOGO_RE.test(rawLogo)) {
    var logoImg = document.createElement("img");
    logoImg.className = "cp-sh-logo";
    logoImg.src = rawLogo;
    logoImg.alt = "";
    coverTop.appendChild(logoImg);
  }
  cover.appendChild(coverTop);
  cover.appendChild(el("div", "cp-sp-kicker", "حقيبة المدرسة الموثّقة"));
  cover.appendChild(el("h1", "cp-sp-title", String(p.title || "حقيبة الاختبارات والتدريب المدرسية")));
  cover.appendChild(el("p", "cp-sp-school", String(p.schoolName || "المدرسة: ........................................")));
  var metaBits = [p.eduDir, p.term, p.year ? ("العام الدراسي " + digits(p.year, mode)) : ""].filter(Boolean);
  if (metaBits.length) cover.appendChild(el("p", "cp-sp-meta", metaBits.join(" · ")));
  var kpis = el("div", "cp-sp-kpis");
  [
    ["الأقسام / المواد", digits(sections.length, nm)],
    ["عدد الاختبارات", digits(totalExams, nm)],
    ["إجمالي الفقرات", digits(totalItems, nm)]
  ].forEach(function(pair) {
    var box = el("div", "cp-sp-kpi");
    box.appendChild(el("strong", "", pair[1]));
    box.appendChild(el("span", "", pair[0]));
    kpis.appendChild(box);
  });
  cover.appendChild(kpis);
  var g = resolveGenderLabels(p.studentGender || o.studentGender, p.staffGender || o.staffGender);
  var staffMeta = el("div", "cp-sp-staff");
  if (p.principal) staffMeta.appendChild(el("div", "", g.principalLabelAr + p.principal));
  if (p.coordinator) staffMeta.appendChild(el("div", "", g.coordinatorLabelAr + p.coordinator));
  if (staffMeta.childNodes.length) cover.appendChild(staffMeta);
  cover.appendChild(el("div", "cp-sp-safe-note", "نسخة حقيبة مدرسية عامة — خالية تمامًا من مفاتيح إجابة المعلم وسلالم التصحيح."));
  cover.appendChild(el("footer", "cp-foot", "أُعدّت عبر منصة وِساع — حقيبة المدرسة للاستخدام المدرسي الداخلي"));
  wrap.appendChild(cover);

  // Page 2: Clickable Table of Contents
  var toc = el("section", "cp-paper cp-sp-toc cp-page-break");
  toc.id = "sp-toc";
  toc.appendChild(el("h2", "cp-sp-h2", "فهرس حقيبة المدرسة"));
  var tocList = el("ol", "cp-sp-toc-list");
  sections.forEach(function(sec, idx) {
    var li = el("li", "cp-sp-toc-item");
    var a = el("a", "cp-sp-toc-link", digits(idx + 1, nm) + ". " + sec.title);
    a.setAttribute("href", "#" + sec.id);
    li.appendChild(a);
    li.appendChild(el("span", "cp-sp-toc-cnt", digits(sec.exams.length, nm) + " اختبار"));
    tocList.appendChild(li);
  });
  var invStuLi = el("li", "cp-sp-toc-item");
  var invStuA = el("a", "cp-sp-toc-link", "بطاقة دعوة الطالب / ولي الأمر (رمز QR مختصر)");
  invStuA.setAttribute("href", "#sp-card-student");
  invStuLi.appendChild(invStuA);
  tocList.appendChild(invStuLi);
  var invColLi = el("li", "cp-sp-toc-item");
  var invColA = el("a", "cp-sp-toc-link", "بطاقة دعوة الزميل / المعلم (مستقلة وقابلة للإلغاء)");
  invColA.setAttribute("href", "#sp-card-colleague");
  invColLi.appendChild(invColA);
  tocList.appendChild(invColLi);
  toc.appendChild(tocList);
  toc.appendChild(el("footer", "cp-foot", "فهرس تفاعلي قابل للنقر في نسخة PDF — منصة وِساع"));
  wrap.appendChild(toc);

  // Grade / Subject Exam Index Sections (STRICTLY excluding answer keys!)
  sections.forEach(function(sec, idx) {
    var secEl = el("section", "cp-paper cp-sp-sec cp-page-break");
    secEl.id = sec.id;
    var topBar = el("div", "cp-sp-sec-head");
    topBar.appendChild(el("h2", "cp-sp-h2", digits(idx + 1, nm) + ". " + sec.title));
    var backTop = el("a", "cp-sp-back", "العودة للفهرس");
    backTop.setAttribute("href", "#sp-toc");
    topBar.appendChild(backTop);
    secEl.appendChild(topBar);

    var tbl = el("table", "cp-sp-table");
    var th = el("thead"), hr = el("tr");
    ["#", "عنوان الاختبار", "الصف / المادة", "الأسئلة", "الزمن", "رمز الدخول"].forEach(function(h) {
      hr.appendChild(el("th", "", h));
    });
    th.appendChild(hr); tbl.appendChild(th);
    var tb = el("tbody");
    sec.exams.forEach(function(ex, ei) {
      var tr = el("tr");
      var qCnt = Number(ex && ex.questionCount) || (Array.isArray(ex && ex.items) ? ex.items.length : 0);
      tr.appendChild(el("td", "cp-kt-n", digits(ei + 1, nm)));
      tr.appendChild(el("td", "", String((ex && ex.title) || "اختبار")));
      tr.appendChild(el("td", "", [ex && (ex.gradeLabel || ex.grade || sec.grade), ex && (ex.subjectLabel || ex.subject || sec.subject)].filter(Boolean).join(" — ") || "—"));
      tr.appendChild(el("td", "cp-kt-n", digits(qCnt, nm)));
      tr.appendChild(el("td", "cp-kt-n", ex && ex.duration ? digits(ex.duration, mode) : "—"));
      var codeTd = el("td", "cp-kt-n");
      var codeVal = String((ex && (ex.shareCode || ex.code)) || "—");
      var codeSp = el("span", "cp-sp-code w-ltr-iso", codeVal);
      codeSp.setAttribute("dir", "ltr");
      codeTd.appendChild(codeSp);
      tr.appendChild(codeTd);
      tb.appendChild(tr);
    });
    tbl.appendChild(tb);
    secEl.appendChild(tbl);
    var backBot = el("a", "cp-sp-back cp-sp-back--bot", "العودة للفهرس");
    backBot.setAttribute("href", "#sp-toc");
    secEl.appendChild(backBot);
    secEl.appendChild(el("footer", "cp-foot", "حقيبة المدرسة (نسخة خالية من المفاتيح) — منصة وِساع"));
    wrap.appendChild(secEl);
  });

  // Final Page: Independent Student & Colleague Invitation Cards with crisp scannable ISO QR SVGs
  var invPage = el("section", "cp-paper cp-sp-invites");
  var invHead = el("div", "cp-sp-sec-head");
  invHead.appendChild(el("h2", "cp-sp-h2", "بطاقات الدعوة المستقلة (روابط مختصرة قابلة للإلغاء)"));
  var invBack = el("a", "cp-sp-back", "العودة للفهرس");
  invBack.setAttribute("href", "#sp-toc");
  invHead.appendChild(invBack);
  invPage.appendChild(invHead);

  var rawStuUrl = String(p.studentInviteUrl || p.studentUrl || "").trim();
  var rawColUrl = String(p.colleagueInviteUrl || p.teacherUrl || "").trim();
  var stuUrl = rawStuUrl && SAFE_LINK_RE.test(rawStuUrl) ? rawStuUrl : "";
  var colUrl = rawColUrl && SAFE_LINK_RE.test(rawColUrl) ? rawColUrl : "";

  if (stuUrl && colUrl && stuUrl === colUrl) {
    invPage.appendChild(el("p", "cp-bias-warn", "تنبيه أمني: رابط دعوة الطالب ورابط دعوة الزميل متطابقان — يُنصح بتوليد رابط مستقل لكل فئة."));
  }

  var cardsGrid = el("div", "cp-sp-cards");
  var mkInviteCard = function(cfg) {
    var card = el("article", "cp-sp-card " + cfg.cls);
    card.id = cfg.id;
    card.appendChild(el("span", "cp-sp-card-tag", cfg.tag));
    card.appendChild(el("h3", "cp-sp-card-h", cfg.title));
    card.appendChild(el("p", "cp-sp-card-desc", cfg.desc));
    if (cfg.url) {
      var qrWrap = el("div", "cp-sp-qr");
      qrWrap.appendChild(buildQrSvgEl(cfg.url, 132, cfg.qrAlt));
      card.appendChild(qrWrap);
      var urlLine = el("p", "cp-sp-url w-ltr-iso");
      urlLine.setAttribute("dir", "ltr");
      var link = el("a", "", cfg.url);
      link.setAttribute("href", cfg.url);
      urlLine.appendChild(link);
      card.appendChild(urlLine);
    } else {
      card.appendChild(el("p", "cp-sp-revoke", "لم يُولَّد رمز QR بعد — يتطلب نطاق HTTPS عامًا ومأذونًا وحفظ النسخة أولًا."));
    }
    if (cfg.code) {
      var cLine = el("p", "cp-sp-code-line");
      cLine.appendChild(el("span", "", "رمز الدعوة: "));
      var bCode = el("strong", "cp-sp-code w-ltr-iso", cfg.code);
      bCode.setAttribute("dir", "ltr");
      cLine.appendChild(bCode);
      card.appendChild(cLine);
    }
    card.appendChild(el("p", "cp-sp-revoke", cfg.revokeNote));
    return card;
  };
  cardsGrid.appendChild(mkInviteCard({
    id: "sp-card-student",
    cls: "cp-sp-card--student",
    tag: "دعوة الطلاب وأولياء الأمور",
    title: "بطاقة دخول الطالب إلى اختبارات وتدريبات المدرسة",
    desc: "امسح رمز QR للدخول مباشرة إلى اختبارات الطلاب دون كشف أي بيانات إدارية أو مفاتيح إجابة.",
    url: stuUrl,
    code: String(p.studentCode || ""),
    qrAlt: "رمز QR لدعوة الطالب",
    revokeNote: "رابط مختصر مخصص للطلاب فقط — قابل للإلغاء والتجديد فورًا من بوابة المدرسة."
  }));
  cardsGrid.appendChild(mkInviteCard({
    id: "sp-card-colleague",
    cls: "cp-sp-card--colleague",
    tag: "دعوة المعلمين والزملاء",
    title: "بطاقة انضمام الزميل إلى مساحة المدرسة",
    desc: "دعوة مستقلة للمعلمين ومنسّقي المواد للوصول إلى حقيبة المدرسة وبنك الأسئلة المدرسي.",
    url: colUrl,
    code: String(p.colleagueCode || ""),
    qrAlt: "رمز QR لدعوة الزميل",
    revokeNote: "رابط مختصر خاص بالزملاء فقط ومفصول تمامًا عن رابط الطلاب — قابل للإلغاء من قائد المدرسة."
  }));
  invPage.appendChild(cardsGrid);
  invPage.appendChild(el("footer", "cp-foot", "بطاقات دعوة مستقلة وقابلة للإلغاء — منصة وِساع"));
  wrap.appendChild(invPage);
  return wrap;
}

// ============================================================================
// Google Forms Apps Script (.gs) Quiz Builder — 0 B in worker.js
// ============================================================================
function buildGoogleFormsAppsScript(sheet, opts) {
  var s = sheet || {};
  var o = opts || {};
  var items = Array.isArray(s.items) ? s.items : [];
  var isLtr = isEnglishSheet(s);
  var title = String(s.title || o.title || (isLtr ? "Wisaa Quiz" : "اختبار وِساع"));
  var desc = [
    s.subjectLabel || o.subject || "",
    s.gradeLabel || o.grade || "",
    isLtr ? "Generated via Wisaa Platform (Google Apps Script)" : "أُنشئ عبر منصة وِساع (سكربت Google Apps Script)"
  ].filter(Boolean).join(" — ");
  var ptInfo = resolveItemPoints(items, o.total);
  var pts = ptInfo.pts;

  var out = [];
  out.push("/**");
  out.push(" * Wisaa -> Google Forms Quiz Builder (.gs)");
  out.push(" * Paste into https://script.google.com and run createWisaaGoogleForm().");
  out.push(" *");
  out.push(" * IMPORTANT NOTICE (Post-June 30, 2026 Google Forms API / Publish Policy):");
  out.push(" * Newly created forms via Apps Script / Google Forms API default to UNPUBLISHED");
  out.push(" * after June 30, 2026. After running this script, click 'Publish' in Google Forms UI");
  out.push(" * OR call Google Forms REST API v1 :setPublishSettings:");
  out.push(" *   setPublishSettings({ publishSettings: { publishState: { isPublished: true, isAcceptingResponses: true } } })");
  out.push(" */");
  out.push("function createWisaaGoogleForm() {");
  out.push("  var form = FormApp.create(" + JSON.stringify(title) + ");");
  out.push("  form.setIsQuiz(true);");
  out.push("  form.setCollectEmail(true);");
  out.push("  form.setDescription(" + JSON.stringify(desc) + ");");
  out.push("  form.setAcceptingResponses(true);");
  out.push("  // بعد 30 يونيو 2026 تبدأ النماذج الجديدة غير منشورة افتراضيًا:");
  out.push("  // form.setPublished(true); // فعّل هذا السطر بعد مراجعة النموذج ومفاتيح الأسئلة النصية");
  out.push("  var skipped = [];");
  out.push("  var roundedWarnings = [];");
  out.push("");

  var safeComment = function(val) {
    return String(val == null ? "" : val).replace(/[\r\n\u2028\u2029]+/g, " ").trim();
  };

  var emitItem = function(q, idx, itemPts, varPfx) {
    var t = String((q && q.type) || "mcq");
    var stem = String((q && q.stem) || ("Question " + (idx + 1)));
    var rawPts = Number(itemPts);
    var hasValidPts = Number.isFinite(rawPts) && rawPts > 0;
    var pInt = Math.max(0, Math.round(hasValidPts ? rawPts : 1));
    var isFractional = hasValidPts && Math.abs(rawPts - pInt) > 1e-6;
    var qOpts = Array.isArray(q && q.options) ? q.options : [];
    var v = varPfx + idx;

    if (t === "reading_comprehension") {
      out.push("  form.addSectionHeaderItem().setTitle(" + JSON.stringify(stem) + ").setHelpText(" + JSON.stringify(String(q.passage || "")) + ");");
      var subs = Array.isArray(q.subQuestions) ? q.subQuestions : [];
      subs.forEach(function(sq, si) {
        emitItem(sq, si, Number(sq && sq.points) || 1, v + "_sub");
      });
      return;
    }
    if (isFractional) {
      out.push("  // تنبيه للمعلم: Google Forms يقبل درجات صحيحة فقط؛ قُرّب وزن السؤال (" + safeComment(q.id || v) + ") من " + rawPts + " إلى " + pInt + ".");
      out.push("  roundedWarnings.push(" + JSON.stringify((q.id || v) + ": " + rawPts + " -> " + pInt) + ");");
    }
    if (t === "true_false") {
      var tfBool = resolveTfBool(q);
      var lblT = qOpts[0] ? optText(qOpts[0]) : (isLtr ? "True" : "صواب");
      var lblF = qOpts[1] ? optText(qOpts[1]) : (isLtr ? "False" : "خطأ");
      out.push("  var " + v + " = form.addMultipleChoiceItem();");
      out.push("  " + v + ".setTitle(" + JSON.stringify(stem) + ").setPoints(" + pInt + ").setRequired(true);");
      out.push("  " + v + ".setChoices([" + v + ".createChoice(" + JSON.stringify(lblT) + ", " + (tfBool === true) + "), " + v + ".createChoice(" + JSON.stringify(lblF) + ", " + (tfBool === false) + ")]);");
      return;
    }
    if (t === "multi_select" && qOpts.length) {
      var cIdx = keyIndexes(q);
      out.push("  var " + v + " = form.addCheckboxItem();");
      out.push("  " + v + ".setTitle(" + JSON.stringify(stem) + ").setPoints(" + pInt + ").setRequired(true);");
      var ch = qOpts.map(function(op, oi) {
        return v + ".createChoice(" + JSON.stringify(optText(op)) + ", " + (cIdx.indexOf(oi) >= 0) + ")";
      });
      out.push("  " + v + ".setChoices([" + ch.join(", ") + "]);");
      return;
    }
    if ((t === "mcq" || t === "harakat_practice" || t === "missing_letter") && qOpts.length) {
      var mIdx = keyIndexes(q);
      out.push("  var " + v + " = form.addMultipleChoiceItem();");
      out.push("  " + v + ".setTitle(" + JSON.stringify(stem) + ").setPoints(" + pInt + ").setRequired(true);");
      var mch = qOpts.map(function(op, oi) {
        return v + ".createChoice(" + JSON.stringify(optText(op)) + ", " + (mIdx.indexOf(oi) >= 0) + ")";
      });
      out.push("  " + v + ".setChoices([" + mch.join(", ") + "]);");
      return;
    }
    if (t === "short_answer" || t === "fill_blank" || t === "numeric" || t === "counting" || t === "missing_letter") {
      out.push("  var " + v + " = form.addTextItem();");
      out.push("  " + v + ".setTitle(" + JSON.stringify(stem) + ").setPoints(" + pInt + ").setRequired(true);");
      if (q.unit) out.push("  " + v + ".setHelpText(" + JSON.stringify((isLtr ? "Unit: " : "الوحدة: ") + q.unit) + ");");
      if (q.answerKey != null && q.answerKey !== "") {
        out.push("  // الإجابة النموذجية للمعلم فقط (أضفها يدويًا في مفتاح الإجابة داخل Google Forms): " + safeComment(q.answerKey));
      }
      return;
    }
    if (LONG_TYPES.indexOf(t) >= 0) {
      var rub = formatRubric(q.rubric, o.digits || "ar", isLtr);
      out.push("  var " + v + " = form.addParagraphTextItem();");
      out.push("  " + v + ".setTitle(" + JSON.stringify(stem) + ").setPoints(" + pInt + ").setRequired(true);");
      if (rub) out.push("  " + v + ".setHelpText(" + JSON.stringify(rub) + ");");
      return;
    }
    out.push("  // [SKIPPED unsupported type: " + t + "] " + JSON.stringify(stem));
    out.push("  skipped.push(" + JSON.stringify("[" + t + "] " + stem.slice(0, 80)) + ");");
  };

  items.forEach(function(q, idx) { emitItem(q, idx, pts[idx], "q"); });
  out.push("");
  out.push("  Logger.log('Edit URL: ' + form.getEditUrl());");
  out.push("  Logger.log('Published/Responder URL: ' + form.getPublishedUrl());");
  out.push("  Logger.log('Post-June 30, 2026 reminder: publish via UI, form.setPublished(true), or REST API setPublishSettings({ publishSettings: { publishState: { isPublished: true, isAcceptingResponses: true } } }).');");
  out.push("  if (roundedWarnings.length) Logger.log('Rounded fractional points (review manually): ' + roundedWarnings.join(' | '));");
  out.push("  if (skipped.length) Logger.log('Skipped unsupported items: ' + skipped.join(' | '));");
  out.push("  return { editUrl: form.getEditUrl(), publishedUrl: form.getPublishedUrl(), skipped: skipped, roundedWarnings: roundedWarnings };");
  out.push("}");
  return out.join("\n");
}

window.WisaaPaper = {
  render: render,
  renderKey: renderKey,
  renderInPlaceKey: renderInPlaceKey,
  estimatePages: estimatePages,
  checkKeyDistributionBias: checkKeyDistributionBias,
  computeSpecTable: computeSpecTable,
  resolveTurnOverMarker: resolveTurnOverMarker,
  resolveSafePublicAudioUrl: resolveSafePublicAudioUrl,
  renderSchoolPortfolio: renderSchoolPortfolio,
  buildGoogleFormsAppsScript: buildGoogleFormsAppsScript,
  keyText: keyText,
  keyIndexes: keyIndexes,
  digits: digits,
  numMode: numMode,
  appendMathNodes: appendMathNodes,
  LETTERS: LETTERS_AR,
  LETTERS_EN: LETTERS_EN,
  COLORS: COLORS,
  optText: optText,
  pointsFor: pointsFor,
  optionLayoutKind: optionLayoutKind
};
})();
