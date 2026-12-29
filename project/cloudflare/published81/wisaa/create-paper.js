(function() {
"use strict";
var AR = "٠١٢٣٤٥٦٧٨٩";

// Spelling exercises contain missing letters, not mathematical subscripts.
function literalGap30(q, text) {
  return q.type === 'missing_letter' || (q.type === 'fill_blank' &&
    /(?:[a-z]_{1,8}[a-z]|\b_{1,8}[a-z]{2,}|[a-z]{2,}_{1,8}\b)/i.test(text) &&
    !/[=+×÷^∑]|\$|\\\(/.test(text));
}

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
  fill: ["أكمل الفراغ", "أكمل الفراغات التالية:", "Fill in the Blanks", "Complete the blanks:"],
  written: ["الأسئلة المقالية والإجابة القصيرة", "أجب في الفراغ المخصص لكل سؤال:", "Short Answer & Written", "Answer in the space provided for each question:"],
  short: ["الإجابة القصيرة", "اكتب الإجابة في المكان المخصص:", "Short Answer", "Write your answer in the space provided:"],
  numeric: ["الإجابة العددية", "أوجد القيمة المطلوبة، وراعِ الوحدة المذكورة:", "Numeric Response", "Find the required value and follow the stated unit:"],
  essay: ["التفسير والكتابة", "وضّح إجابتك في المساحة المخصصة:", "Extended Response", "Explain your answer in the space provided:"],
  listening: ["فهم المسموع", "استمع إلى المقطع الذي يشغّله المعلم ثم أجب:", "Listening Comprehension", "Listen to the teacher’s audio and answer:"]
};

function r2(n) { return Math.round(Number(n) * 100) / 100; }
function toEnDigits(s) {
  return String(s == null ? "" : s).replace(/[٠-٩]/g, function(d) { return String(AR.indexOf(d)); });
}
function marksWord(v, isLtr) {
  return isLtr ? (v === 1 ? "Mark" : "Marks") : (v === 1 ? "درجة" : v === 2 ? "درجتان" : v >= 3 && v <= 10 && Math.floor(v) === v ? "درجات" : "درجة");
}
function marksLabel(v, mode, isLtr) {
  if (!isLtr && v === 1) return "درجة واحدة";
  if (!isLtr && v === 2) return "درجتان";
  return digits(v, mode) + " " + marksWord(v, isLtr);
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
  if (ar > 0) {
    // Exclude embedded technical codes/identifiers (e.g. [WISAA_...], AUTH-SCH-2026-QA, E5-30-A)
    // so Arabic prose containing codes stays an RTL paragraph and never reverses equations.
    var prose = t
      .replace(/\[[^\[\]\u0600-\u06FF]{1,180}\]/g, " ")
      .replace(/\b[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+\b/g, " ")
      .replace(/\b[A-Za-z][A-Za-z0-9]{0,11}-[A-Za-z0-9_-]*\d[A-Za-z0-9_-]*\b/g, " ");
    lat = (prose.match(/[A-Za-z]/g) || []).length;
  }
  return lat >= 6 && lat > ar * 1.4;
}
function isEnglishSheet(sheet) {
  if (!sheet) return false;
  if (sheet.language === "ar") return false;
  if (sheet.language === "en") return true;
  var sub = String(sheet.subjectLabel || sheet.subject || "").toLowerCase();
  if (/english|step|انجليز|إنجليز/.test(sub)) return true;
  var items = Array.isArray(sheet.items) ? sheet.items : [];
  var sample = items.slice(0, 5).map(function(q) { return String(q && q.stem || ""); }).join(" ");
  return isMostlyLatin(sample);
}
function hasMatrix(s) {
  return /\[\s*\[[^\]]+\]\s*(?:,\s*\[[^\]]+\]\s*)+\]/.test(String(s || ""));
}
function optionLayoutKind(opts, landscape, largeText) {
  var raw = Array.isArray(opts) ? opts : [];
  var arr = raw.map(optText);
  if (!arr.length) return "2col";
  if (landscape) {
    var hasImg = raw.some(function(o) { return o && typeof o === "object" && (o.media && (o.media.src || o.media.svg) || o.img); });
    if (arr.some(function(s) { return hasMatrix(s) || s.length > (largeText ? 44 : 58); })) return "1col";
    if (!hasImg && arr.length <= 4 && arr.every(function(s) { return s.trim().length <= (largeText ? 16 : 22); })) return "4col";
    if (!hasImg && arr.length === 5 && arr.every(function(s) { return s.trim().length <= (largeText ? 10 : 14); })) return "5col";
    return "2col";
  }
  if (arr.some(function(s) { return hasMatrix(s) || s.length > 38; })) return "1col";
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
  "\\b[A-Za-z][A-Za-z0-9]{0,11}-[A-Za-z0-9_-]*\\d[A-Za-z0-9_-]*\\b",
  "\\b[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+\\b",
  "(?<![A-Za-z0-9_-])[A-Z]{1,2}[1-9][0-9]{0,3}(?::[A-Z]{1,2}[1-9][0-9]{0,3})?(?![A-Za-z0-9_-])"
].join("|") + ")", "g");
var BIDI_WRAP_RE = /(?<![A-Za-z0-9_₀₁₂₃₄₅₆₇₈₉⁰¹²³⁴⁵⁶⁷⁸⁹])\([^()\u0600-\u06FF]{1,180}\)|(?<!\[)\[[^\[\]\u0600-\u06FF]{1,180}\](?!\])|\b[A-Za-z][A-Za-z0-9]{0,11}-[A-Za-z0-9_-]*\d[A-Za-z0-9_-]*\b|\b[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+\b/g;
function shouldIsolateBidiWrap(tok) {
  if (!tok || !/[A-Za-z]/.test(tok)) return false;
  if (tok.charAt(0) === "(" && /[×÷^₀₁₂₃₄₅₆₇₈₉⁰¹²³⁴⁵⁶⁷⁸⁹]|(?<![A-Za-z0-9])\//.test(tok)) return false;
  return true;
}
function appendBidiText(parent, text, ltrPara) {
  var s = String(text == null ? "" : text);
  if (!s) return;
  if (ltrPara || !/[A-Za-z]/.test(s)) {
    parent.appendChild(document.createTextNode(s));
    return;
  }
  BIDI_WRAP_RE.lastIndex = 0;
  var last = 0, m, hit = false;
  while ((m = BIDI_WRAP_RE.exec(s)) !== null) {
    if (!shouldIsolateBidiWrap(m[0])) continue;
    hit = true;
    if (m.index > last) parent.appendChild(document.createTextNode(s.slice(last, m.index)));
    var bdi = el("bdi", "w-ltr-inline", m[0]);
    bdi.setAttribute("dir", "ltr");
    parent.appendChild(bdi);
    last = m.index + m[0].length;
  }
  if (!hit) { parent.appendChild(document.createTextNode(s)); return; }
  if (last < s.length) parent.appendChild(document.createTextNode(s.slice(last)));
}
function elBidi(tag, cls, text, ltrPara) {
  var n = el(tag, cls);
  if (text !== void 0 && text !== null) appendBidiText(n, text, ltrPara);
  return n;
}
var INTERNAL_ID_STRIP_RE = /(?:^|\s*[·|—-]\s*)(?:معرّف النسخة\s*:\s*)?(?:cv_asm|rj|asm|ver|op|exam)_[A-Za-z0-9_-]+|(?:معرّف النسخة\s*:\s*)?\b(?:cv_asm|rj|asm|ver|op|exam)_[A-Za-z0-9_-]+\b/g;
function stripInternalIds(s) {
  return String(s == null ? "" : s).replace(INTERNAL_ID_STRIP_RE, "").replace(/^[\s·|—-]+|[\s·|—-]+$/g, "").replace(/\s{2,}/g, " ").trim();
}
function digits(v, mode) {
  var s = String(v);
  if (/^[0-9٠-٩.٫ ×÷+−⁻⁺=⁰¹²³⁴⁵⁶⁷⁸⁹-]+$/u.test(s)) {
    s=s.replace(/([0-9٠-٩])([⁺⁻]?[⁰¹²³⁴⁵⁶⁷⁸⁹]{1,4})(?![⁰¹²³⁴⁵⁶⁷⁸⁹])/gu,function(_,n,e){return n+"^"+e.normalize("NFKC");});
    if(mode==="ar" && s.includes("^"))return s.replace(/(\d)\.(\d)/g,"$1٫$2").replace(/\d/g,function(d){return AR[d];});
  }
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
function normalizeExamText(value) {
  return String(value == null ? "" : value)
    .replace(/((?:[\u0621-\u063A\u0641-\u064A][\u064B-\u065F\u0670]*){2,})(?=[0-9٠-٩۰-۹])/g, "$1 ")
    .replace(/([0-9٠-٩۰-۹])(?=(?:[\u0621-\u063A\u0641-\u064A][\u064B-\u065F\u0670]*){2,})/g, "$1 ");
}
function canonicalAnswerText(value) {
  return normalizeExamText(value).normalize("NFKC")
    .replace(/[٠-٩]/g, function(d) { return String(AR.indexOf(d)); })
    .replace(/[۰-۹]/g, function(d) { return String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)); })
    .replace(/٫/g, ".").replace(/[\u061C\u200E\u200F\u2066-\u2069]/g, "")
    .replace(/\s+/g, " ").trim();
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
  return t === "true_false" ? "tf" : t === "reading_comprehension" ? "reading" : MAP_TYPES.indexOf(t) >= 0 ? "match" : SEQ_TYPES.indexOf(t) >= 0 ? "order" : OPTION_TYPES.indexOf(t) >= 0 ? "mcq" : t === "fill_blank" ? "fill" : "written";
}
function resolveItemPoints(items, explicitTotal) {
  // Match Word's itemPts / resolvePrintMarks. Authored weights are fixed.
  // A parent weight is authoritative when subquestions lack individual marks.
  function weight(q) {
    if (q && (q.type === "reading_comprehension" || q.type === "listening") && Array.isArray(q.subQuestions) && q.subQuestions.length) {
      var nested = q.subQuestions.map(weight);
      if (nested.every(function(v) { return v > 0; })) return r2(nested.reduce(function(a,b) { return a+b; },0));
    }
    var value = Number(q && (q.points ?? q.marks));
    return Number.isFinite(value) && value > 0 ? r2(value) : 0;
  }
  var raw = items.map(weight);
  var known = r2(raw.reduce(function(a,b) { return a+b; },0));
  var gaps = raw.filter(function(v) { return !v; }).length;
  // Preview a fully specified draft at its true total. The wizard blocks
  // export of conflicting explicit totals until the teacher resolves them.
  if (!gaps) return {pts:raw,total:known};
  var total = Number.isFinite(Number(explicitTotal)) && Number(explicitTotal) > 0 ? r2(explicitTotal) : r2(known+gaps);
  var available = r2(total-known);
  if (available < gaps/100) throw new Error("راجع مجموع الدرجات قبل الطباعة. لا تكفي الدرجة المتبقية للأسئلة غير الموزعة.");
  var fill = pointsFor(gaps,available), next = 0;
  return {pts:raw.map(function(mark) { return mark || fill[next++]; }),total:total};
}
function groupExamSections(items, totalMarks, mode, isLtr, itemPts) {
  var gs = [];
  var nm = numMode(mode, !!isLtr);
  var pts = Array.isArray(itemPts) && itemPts.length === items.length ? itemPts : pointsFor(items.length, totalMarks);
  items.forEach(function(q, idx) {
    var f = q && q.type === "short_answer" ? "short" : q && q.type === "numeric" ? "numeric" : q && q.type === "listening" ? "listening" : q && LONG_TYPES.indexOf(q.type) >= 0 ? "essay" : qFamily(q), sid = q && q.sectionId ? String(q.sectionId).trim() : "", l = gs[gs.length - 1];
    if (l && (sid ? l.sectionId === sid : (!l.sectionId && l.family === f))) {
      l.items.push({ q: q, idx: idx, pts: pts[idx] });
    } else {
      gs.push({
        family: f,
        sectionId: sid,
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
    var itemLabelAr = g.items.length === 1 ? "فقرة واحدة" : g.items.length === 2 ? "فقرتان" : digits(g.items.length, numMode(mode, false)) + " " + itemsWordAr(g.items.length);
    var markLabelAr = marksLabel(m, numMode(mode, false), false);
    var breakdownAr = uniform && g.items.length > 1
      ? itemLabelAr + " × " + digits(firstW, numMode(mode, false)) + " = " + markLabelAr
      : itemLabelAr + " — " + markLabelAr;
    var breakdownEn = uniform && g.items.length > 1
      ? digits(g.items.length, numMode(mode, true)) + " items × " + digits(firstW, numMode(mode, true)) + " = " + digits(m, numMode(mode, true)) + " " + marksWord(m, true)
      : digits(g.items.length, numMode(mode, true)) + " item" + (g.items.length === 1 ? "" : "s") + " — " + digits(m, numMode(mode, true)) + " " + marksWord(m, true);
    var mt = SEC_META[g.family] || SEC_META.written;
    return {
      family: g.family,
      sectionId: g.sectionId,
      items: g.items,
      secIdx: gi,
      ordAr: SEC_ORD_AR[gi] || digits(gi + 1, nm),
      titleAr: g.customTitle || mt[0],
      instAr: g.customInst || mt[1],
      titleEn: g.customTitle || mt[2],
      instEn: g.customInst || mt[3],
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
  var hdr = o.hdr || o.header || "saudi";
  var isSaudi = hdr === "saudi" || o.template === "saudi" || o.tpl === "saudi";
  var b = function(v, d) { return v === void 0 || v === null || v === "" ? d : isBoolTrue(v); };
  var min = isSaudi && b(o.ministry, false);
  var s = function(v, d) { return v !== void 0 ? String(v).trim() : d || ""; };
  var rawLogo = typeof o.logoDataUrl === "string" ? o.logoDataUrl.trim() : "";
  var logoDataUrl = isSaudi && rawLogo.length <= 22e4 && SAFE_LOGO_RE.test(rawLogo) ? rawLogo : "";
  var legacyDetailed = (o.clicheTemplate || o.mirror) === "detailed";
  var layout = ["school", "compact", "administrative", "yamal", "yamal_alt", "academic", "bilingual", "worksheet", "collection"].indexOf(o.headerLayout) >= 0
    ? o.headerLayout : o.headerLayout != null ? "school" : (hdr === "full" ? "academic" : hdr === "simple" ? "compact" : legacyDetailed ? "school" : "compact");
  var legacyScore = b(o.sigTable, tpl === "exam");
  var scoreMode = ["none", "total", "sections", "review", "administrative", "questions"].indexOf(o.scoreTableMode) >= 0
    ? o.scoreTableMode : o.scoreTableMode != null ? "none" : (legacyScore ? (legacyDetailed ? "sections" : "total") : "none");
  var mirror = ["sections", "review", "administrative", "questions"].indexOf(scoreMode) >= 0 ? "detailed" : "compact";
  var g = resolveGenderLabels(o.studentGender, o.staffGender);
  return {
    isSaudi: isSaudi,
    ministry: min,
    border: b(o.border, isSaudi),
    sigTable: isSaudi && scoreMode !== "none",
    headerLayout: layout,
    scoreTableMode: scoreMode,
    questionLayout: o.questionLayout === "table" || o.questionLayout === "open" ? o.questionLayout : tpl === "worksheet" || tpl === "booklet" ? "open" : "table",
    coverMode: o.coverMode === "separate" ? "separate" : "inline",
    headerLanguage: o.headerLanguage === "en" ? "en" : "ar",
    closingSignatures: o.closingSignatures === true,
    basmala: isSaudi ? b(o.basmala, true) : false,
    mirror: mirror,
    gender: g,
    logoDataUrl: logoDataUrl,
    gov1: min ? s(o.gov1, S_GOV1) : "",
    gov2: min ? s(o.gov2, S_GOV2) : "",
    eduDir: isSaudi ? s(o.eduDir) : "",
    eduOffice: isSaudi ? s(o.eduOffice) : "",
    courseSection: isSaudi ? s(o.courseSection).slice(0,60) : "",
    keySignatures: isSaudi && o.keySignatures === true,
    setterLabel: o.staffGender === "female" ? "معدّة الأسئلة" : o.staffGender === "male" ? "معدّ الأسئلة" : "إعداد الأسئلة",
    school: s(o.schoolName || o.school),
    teacher: s(o.teacher),
    principal: isSaudi ? s(o.principal) : "",
    term: isSaudi ? s(o.term, sheet.termLabel || "") : "",
    curriculumEdition: s(o.curriculumEdition, sheet.curriculumEdition || ""),
    year: isSaudi ? s(o.year, "") : "",
    round: isSaudi ? s(o.round, "") : "",
    day: isSaudi ? s(o.day) : "",
    period: isSaudi ? s(o.period) : "",
    duration: isSaudi ? s(o.duration) : "",
    date: s(o.date),
    subject: s(o.subject) || sheet.subjectLabel || "—",
    grade: s(o.grade) || sheet.gradeLabel || "—"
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
function shortDocumentId(value) {
  var id = String(value || "");
  if (/^exam_[a-z0-9_-]+$/i.test(id)) return "W-" + id.slice(5, 9).toUpperCase() + "-" + id.slice(5).slice(-8).toUpperCase();
  if (/^legacy_([a-f0-9]{6,16})$/i.test(id)) return "W-" + id.slice(7, 15).toUpperCase();
  return id.length > 22 ? id.slice(0, 7) + "…" + id.slice(-8) : id;
}
function administrativeScoreRows(cfg, individual) {
  var sections = Array.isArray(cfg.sections) ? cfg.sections : [];
  if (!individual) return (sections.length ? sections : [{marks: cfg.total, titleAr: "الأسئلة", titleEn: "Questions"}]).map(function(sec, idx) {
    return {number: String(idx + 1), titleAr: sec.titleAr || "الأسئلة", titleEn: sec.titleEn || "Questions", marks: sec.marks, id: sec.sectionId || "section-" + (idx + 1)};
  });
  var rows = [];
  sections.forEach(function(sec) {
    (sec.items || []).forEach(function(entry) {
      var q = entry.q || {}, num = entry.idx + 1;
      if ((q.type === "reading_comprehension" || q.type === "listening") && Array.isArray(q.subQuestions) && q.subQuestions.length) {
        q.subQuestions.forEach(function(sub, idx) {
          rows.push({number: num + "." + (idx + 1), titleAr: "الفقرة", titleEn: "Item", marks: Number(sub.points) > 0 ? r2(sub.points) : 1, id: sub.id || q.id + ":" + (idx + 1)});
        });
      } else rows.push({number: String(num), titleAr: "الفقرة", titleEn: "Item", marks: entry.pts, id: q.id || "item-" + num});
    });
  });
  return rows;
}
function buildAdministrativeMirror(ctx, cfg, label, nm) {
  var individual = ctx.scoreTableMode === "questions", en = ctx.headerLanguage === "en";
  var rows = administrativeScoreRows(cfg, individual);
  var table = el("table", "cp-cliche-mirror cp-admin-mirror"), head = el("thead"), tr = el("tr"), body = el("tbody");
  table.setAttribute("aria-label", label(individual ? "مرآة رصد الفقرات" : "مرآة التصحيح والمراجعة", individual ? "Item grading record" : "Grading and review record"));
  table.setAttribute("data-score-table-mode", ctx.scoreTableMode);
  [label(individual ? "الفقرة والدرجة المخصصة" : "القسم والدرجة المخصصة", individual ? "Item / Max marks" : "Section / Max marks"), label("الدرجة رقمًا", "Earned marks"), label("الدرجة كتابةً", "Marks in words"), label(ctx.gender.graderShortAr, "Grader"), label("التوقيع", "Signature"), label(ctx.gender.staffGender === "female" ? "اسم المراجعة" : ctx.gender.staffGender === "male" ? "اسم المراجع" : "اسم المراجع/ة", "Reviewer"), label("التوقيع", "Signature")].forEach(function(t) { var th = el("th", "", t); th.setAttribute("scope", "col"); tr.appendChild(th); });
  head.appendChild(tr); table.appendChild(head);
  rows.forEach(function(item) {
    var row = el("tr", "cp-admin-row"); row.setAttribute("data-score-ref", item.id); row.setAttribute("data-max-points", String(item.marks));
    var title = el("th", "cp-admin-question"); title.setAttribute("scope", "row");
    var itemNumber = item.number.split(".").map(function(part) { return digits(part, nm); }).join(".");
    title.appendChild(el("span", "cp-admin-section-name", itemNumber + (individual ? "" : ". " + (en ? item.titleEn : item.titleAr))));
    title.appendChild(el("span", "cp-admin-max", " (" + digits(item.marks, nm) + ")"));
    row.appendChild(title);
    for (var i = 0; i < 6; i++) row.appendChild(el("td", "cp-admin-write", ""));
    body.appendChild(row);
  });
  var sum = el("tr", "cp-admin-total"), sumTitle = el("th", "", label("المجموع", "Total") + " (" + digits(cfg.total, nm) + ")"); sumTitle.setAttribute("scope", "row");
  sum.appendChild(sumTitle); sum.setAttribute("data-max-points", String(cfg.total));
  for (var k = 0; k < 6; k++) sum.appendChild(el("td", "cp-admin-write", ""));
  body.appendChild(sum); table.appendChild(body);
  var review = el("div", "cp-mirror-review");
  [["جمعه", "Totalled by"], ["راجعه", "Reviewed by"], ["دققه", "Audited by"]].forEach(function(role) {
    var cell = el("div", "cp-mirror-role"); cell.appendChild(el("strong", "", label(role[0], role[1])));
    [["الاسم", "Name"], ["التوقيع", "Signature"]].forEach(function(pair) {var line = el("div", "cp-sh-fill-line"); line.appendChild(el("span", "", label(pair[0], pair[1]) + ":")); line.appendChild(el("i", "cp-dot-fill")); cell.appendChild(line);});
    review.appendChild(cell);
  });
  return {table: table, review: review};
}
function buildReviewMirror(ctx, cfg, label, nm) {
  var suffix = ctx.gender.staffGender === "female" ? "ة" : ctx.gender.staffGender === "male" ? "" : "/ة";
  var roles = [["المصحح" + suffix,"Grader"],["التوقيع","Signature"],["المراجع" + suffix,"Reviewer"],["التوقيع","Signature"],["المدقق" + suffix,"Auditor"],["التوقيع","Signature"]];
  var table = el("table", "cp-review-mirror"), body = el("tbody");
  table.setAttribute("aria-label", label("تدقيق مختصر ورصد الدرجة النهائية", "Review and final mark record"));
  table.setAttribute("data-score-table-mode", "review");
  roles.forEach(function(role, idx) {
    var row = el("tr"), name = el("th", "cp-review-role", label(role[0], role[1]));
    name.setAttribute("scope", "row"); row.appendChild(name); row.appendChild(el("td", "cp-review-write", ""));
    if (idx === 0 || idx === 3) {
      var total = el("td", "cp-review-total"); total.setAttribute("rowspan", "3");
      total.appendChild(el("div", "cp-review-total-label", idx === 0 ? label("الدرجة النهائية رقمًا", "Final mark in figures") : label("الدرجة النهائية كتابةً", "Final mark in words")));
      var value = el("div", "cp-review-total-value");
      if (idx === 0) value.appendChild(mkScoreFrac(cfg.total, nm));
      else value.appendChild(el("span", "cp-ss-fill"));
      total.appendChild(value); row.appendChild(total);
    }
    body.appendChild(row);
  });
  table.appendChild(body); return table;
}
function buildSaudiCliche(ctx, cfg) {
  var en = ctx.headerLanguage === "en", bi = ctx.headerLayout === "bilingual", mode = cfg.mode, nm = numMode(mode, en);
  var label = function(ar, eng) { return bi ? ar + " / " + eng : en ? eng : ar; };
  var national = ctx.headerLayout === "yamal" || ctx.headerLayout === "yamal_alt";
  var referenceGrid = ctx.headerLayout === "school" || ctx.headerLayout === "administrative";
  var schoolGrid = referenceGrid || ctx.headerLayout === "yamal_alt";
  var detailedMirror = ctx.scoreTableMode === "administrative" || ctx.scoreTableMode === "questions";
  var wrap = el("div", "cp-saudi-cliche cp-header-v9 cp-header-v10 cp-layout-" + ctx.headerLayout + (schoolGrid ? " cp-school-masthead" : "") + (detailedMirror || ctx.scoreTableMode === "review" ? " cp-header-splittable" : ""));
  wrap.setAttribute("dir", en ? "ltr" : "rtl");
  wrap.setAttribute("data-score-table-mode", ctx.scoreTableMode);
  var top = el("header", "cp-cliche-t1"), org = el("div", "cp-sh-col cp-sh-org");
  var mid = el("div", "cp-sh-col cp-sh-m"), meta = el("div", "cp-sh-col cp-sh-meta-col");
  // Physical identity order stays school/right, logo/center, metadata/left.
  top.setAttribute("dir", "rtl"); org.setAttribute("dir", en ? "ltr" : "rtl"); meta.setAttribute("dir", en ? "ltr" : "rtl");
  [ctx.gov1, ctx.gov2].forEach(function(t) { if (t) org.appendChild(elBidi("div", "cp-sh-gov", digits(t, mode), en)); });
  [ctx.eduDir, ctx.eduOffice].forEach(function(t) { if (t) org.appendChild(elBidi("div", "cp-sh-line", digits(t, mode), en)); });
  var schoolLabel = ctx.headerLayout === "academic" ? label("الجهة", "Institution") + ": " : label("المدرسة", "School") + ": ";
  if (ctx.school) org.appendChild(elBidi("div", "cp-sh-line", schoolLabel + digits(ctx.school, mode), en));
  else {
    var school = el("div", "cp-sh-line cp-sh-fill-line");
    school.appendChild(el("span", "", schoolLabel)); school.appendChild(el("i", "cp-dot-fill")); org.appendChild(school);
  }
  if (ctx.courseSection) org.appendChild(elBidi("div","cp-sh-line",label("القسم","Department")+": "+digits(ctx.courseSection,mode), en));
  if (ctx.basmala) {
    var basmala = el("div", "cp-sh-basmala" + (national ? " cp-yamal-basmala" : ""), "بسم الله الرحمن الرحيم"); basmala.setAttribute("dir", "rtl");
    if (national) wrap.appendChild(basmala); else mid.appendChild(basmala);
  }
  if (national) {
    var nationalMark = el("img", "cp-yamal-mark");
    nationalMark.src = "/assets/wisaa-visuals/yamal-mark.png";
    nationalMark.alt = "يا مال العز";
    mid.appendChild(nationalMark);
  }
  if (ctx.logoDataUrl) {
    var logo = el("img", "cp-sh-logo"); logo.src = ctx.logoDataUrl; logo.alt = label("شعار الجهة", "Organization logo");
    if (national) org.insertBefore(logo, org.children[0] || null);
    else mid.appendChild(logo);
  }
  // Keep the centre reserved for the basmala and identity mark. Subject is
  // metadata and belongs beside grade, time and the live page count.
  if (!ctx.basmala && !ctx.logoDataUrl && !national) mid.setAttribute("aria-hidden", "true");
  var displayYear = en ? String(ctx.year || "").replace(/([0-9٠-٩۰-۹])\s*ه(?:ـ|\u200c|\u200d)*\s*$/u, "$1 AH") : ctx.year;
  var rows = [[label("المادة", "Subject"), en ? (EN_SUBJ[ctx.subject] || ctx.subject) : ctx.subject],
    [label("الصف", "Grade"), en ? (EN_GRADE[ctx.grade] || ctx.grade) : ctx.grade]];
  if (referenceGrid) rows.push([label("الفصل", "Term"),en ? (EN_TERM[ctx.term] || ctx.term) : ctx.term],[label("العام الدراسي", "Academic year"),displayYear]);
  rows.push([label("الزمن", "Time"),ctx.duration]);
  [[label("اليوم", "Day"),ctx.day],[label("التاريخ", "Date"),ctx.date]].forEach(function(row){if(row[1])rows.push(row);});
  if (referenceGrid) {
    var table = el("table","cp-reference-masthead"), cols = el("colgroup"), body = el("tbody"); table.setAttribute("dir","rtl");
    [36,28,12,24].forEach(function(width){var col=el("col");col.style.width=width+"%";cols.appendChild(col);}); table.appendChild(cols);
    rows.forEach(function(row,index){
      var tr=el("tr");
      if (!index) {var orgCell=el("td","cp-reference-org"),midCell=el("td","cp-reference-mark");orgCell.setAttribute("rowspan",String(rows.length));midCell.setAttribute("rowspan",String(rows.length));orgCell.appendChild(org);midCell.appendChild(mid);tr.appendChild(orgCell);tr.appendChild(midCell);}
      var lab=el("th","cp-reference-label",row[0]),val=elBidi("td","cp-reference-value",digits(row[1] || "........................",mode), en);lab.setAttribute("scope","row");val.setAttribute("dir","auto");tr.appendChild(lab);tr.appendChild(val);body.appendChild(tr);
    });
    table.appendChild(body);top.appendChild(table);
  } else {
    rows.forEach(function(row) {if(!row[1] || row[1] === "—")return;var kv=el("div","cp-sh-kv");kv.appendChild(el("b","",row[0]+":"));var val=elBidi("span","",digits(row[1],mode), en);val.setAttribute("dir","auto");kv.appendChild(val);meta.appendChild(kv);});
    top.appendChild(org);top.appendChild(mid);top.appendChild(meta);
  }
  var pageRow=el("div","cp-sh-kv cp-reference-pages");pageRow.appendChild(el("b","",(cfg.pageCountScope === "bundle" ? label("صفحات الحزمة","Bundle pages") : cfg.pageCountScope === "resource" ? label("صفحات المورد","Resource pages") : label("الصفحات","Pages"))+":"));
  var pageVal=el("span","",digits(cfg.pages,nm));pageVal.setAttribute("data-pages-val","1");pageRow.appendChild(pageVal);
  if (!referenceGrid) meta.appendChild(pageRow);
  var title = el("div", referenceGrid ? "cp-sh-titleband cp-reference-title" : "cp-sh-titleband");
  var titleText = elBidi("h2", "cp-title", digits(cfg.title || (en ? "Assessment" : "ورقة أسئلة"), mode), en); titleText.setAttribute("dir", "auto"); title.appendChild(titleText);
  var context = el("div", "cp-sh-context");
  // Translate only a known numeric Hijri suffix for the English header;
  // preserve the stored year and every Arabic header exactly as supplied.
  var displayYear = en ? String(ctx.year || "").replace(/([0-9٠-٩۰-۹])\s*ه(?:ـ|\u200c|\u200d)*\s*$/u, "$1 AH") : ctx.year;
  var contextItems = [!referenceGrid && ctx.term ? (bi ? label("الفصل", "Term") + ": " : "") + (en ? (EN_TERM[ctx.term] || ctx.term) : ctx.term) : "", !referenceGrid && displayYear ? label("العام الدراسي", "Academic year") + " " + displayYear : "", ctx.curriculumEdition ? label("مرجع المنهج", "Curriculum reference") + ": " + ctx.curriculumEdition : "", ctx.round ? (bi ? label("الدور", "Session") + ": " : "") + (en ? (EN_ROUND[ctx.round] || ctx.round) : ctx.round) : "", ctx.period ? label("الفترة", "Period") + " " + (en ? (EN_PERIOD[ctx.period] || ctx.period) : ctx.period) : "", cfg.formBadge || ""];
  contextItems.filter(Boolean).forEach(function(t, idx) {
    if (idx) { var separator = el("span", "cp-sh-context-separator", "·"); separator.setAttribute("aria-hidden", "true"); context.appendChild(separator); }
    var part = elBidi("span", "", digits(t, mode), en); part.setAttribute("dir", "auto"); context.appendChild(part);
  });
  if (context.children.length) title.appendChild(context);
  if (cfg.isKey) title.appendChild(el("div", "cp-sh-subtag cp-header-key-label", en ? "Answer key — teacher copy" : "نموذج الإجابة — للمعلم فقط"));
  else if (cfg.tplTag) title.appendChild(el("div", "cp-sh-subtag", cfg.tplTag));
  if (cfg.simulationOnly) {
    var simTag = el("div", "cp-sh-subtag cp-sim-badge", en ? "Practice simulation — no official attribution" : "محاكاة تدريبية — بلا إسناد رسمي");
    simTag.setAttribute("data-simulation-only", "1");
    title.appendChild(simTag);
  }
  if (referenceGrid) title.appendChild(pageRow);
  if (ctx.headerLayout === "worksheet" || ctx.headerLayout === "collection") { wrap.appendChild(title); wrap.appendChild(top); }
  else { wrap.appendChild(top); wrap.appendChild(title); }
  if ((!cfg.isKey || cfg.inPlaceKey) && cfg.showStudent) {
    var withScore = ctx.scoreTableMode === "total";
    var student = el("div", "cp-cliche-t2" + (withScore ? " cp-cliche-t2--compact" : ""));
    [label(ctx.gender.studentLabelAr.replace(/\s*[:：]$/, ""), "Student name") + ":", label((schoolGrid || national) && ctx.coverMode !== "separate" ? "الشعبة" : "الفصل / الشعبة", "Class") + ":", label("رقم الجلوس", "Seat no.") + ":"].forEach(function(text) {
      var cell = el("div", "cp-ss-cell"); cell.appendChild(el("b", "", text)); cell.appendChild(el("span", "cp-ss-fill")); student.appendChild(cell);
    });
    if (withScore) { var score = el("div", "cp-ss-cell cp-ss-score"); score.appendChild(el("b", "", label("الدرجة", "Score") + ":")); score.appendChild(mkScoreFrac(cfg.total, nm)); student.appendChild(score); }
    wrap.appendChild(student);
  }
  if ((!cfg.isKey || cfg.inPlaceKey) && ctx.scoreTableMode === "total" && !cfg.showStudent) {
    var total = el("div", "cp-header-total", label("المجموع", "Total marks") + ": " + digits(cfg.total,nm)); wrap.appendChild(total);
  }
  if ((!cfg.isKey || cfg.inPlaceKey) && ctx.scoreTableMode === "sections") {
    var secs = Array.isArray(cfg.sections) && cfg.sections.length ? cfg.sections : [{marks:cfg.total,titleAr:"الأسئلة",titleEn:"Questions"}];
    var table = el("table", "cp-cliche-mirror cp-score-v9"), head = el("thead"), hr = el("tr"), body = el("tbody");
    [label("القسم", "Section"), label("الدرجة المخصصة", "Allocated marks"), label("الدرجة المستحقة", "Earned marks")].forEach(function(t) { hr.appendChild(el("th", "", t)); }); head.appendChild(hr); table.appendChild(head);
    secs.forEach(function(sec, idx) {
      var row = el("tr"); row.appendChild(el("td", "", digits(idx + 1, nm) + ". " + (en ? (sec.titleEn || sec.titleAr || "Questions") : (sec.titleAr || sec.titleEn || "الأسئلة"))));
      row.appendChild(el("td", "", digits(sec.marks, nm))); row.appendChild(el("td", "cp-score-earned", "")); body.appendChild(row);
    });
    var sum = el("tr", "cp-sig-tot"); sum.appendChild(el("td", "", label("المجموع", "Total"))); sum.appendChild(el("td", "", digits(cfg.total, nm))); sum.appendChild(el("td", "", "")); body.appendChild(sum); table.appendChild(body); wrap.appendChild(table);
    var sigs = el("div", "cp-header-review");
    (en ? ["Total in words:", "Grader:", "Reviewer:"] : ["المجموع كتابةً:", ctx.gender.graderShortAr + ":", ctx.gender.reviewerCompactAr + ":"]).forEach(function(label) { var line = el("div", "cp-sh-fill-line"); line.appendChild(el("span", "", label)); line.appendChild(el("i", "cp-dot-fill")); sigs.appendChild(line); }); wrap.appendChild(sigs);
  }
  if ((!cfg.isKey || cfg.inPlaceKey) && detailedMirror) {
    var admin = buildAdministrativeMirror(ctx, cfg, label, nm); wrap.appendChild(admin.table); wrap.appendChild(admin.review);
  }
  if ((!cfg.isKey || cfg.inPlaceKey) && ctx.scoreTableMode === "review") {
    var review=buildReviewMirror(ctx,cfg,label,nm);
    if(ctx.headerLayout === "school" && ctx.coverMode !== "separate") wrap.insertBefore(review,title);
    else wrap.appendChild(review);
  }
  return wrap;
}
function appendSaudiHeader(target, paper, ctx, cfg) {
  var header = buildSaudiCliche(ctx,cfg);
  paper.setAttribute("data-header-layout",ctx.headerLayout); paper.setAttribute("data-header-language",ctx.headerLanguage);
  paper.setAttribute("data-cover-mode",ctx.coverMode); paper.setAttribute("data-document-code",shortDocumentId(cfg.documentId));
  paper.setAttribute("data-form-label",cfg.formBadge || "");
  paper.setAttribute("data-continuation-title",String(cfg.title || "ورقة أسئلة").slice(0,90));
  paper.setAttribute("data-continuation-subject",ctx.subject || "");
  paper.setAttribute("data-key-copy",cfg.isKey || cfg.inPlaceKey ? "1" : "0");
  if (ctx.coverMode === "separate" && (!cfg.isKey || cfg.inPlaceKey)) {
    var cover=el("section","cp-cover" + (ctx.scoreTableMode === "administrative" || ctx.scoreTableMode === "questions" || ctx.scoreTableMode === "review" ? " cp-cover--splittable" : ""));cover.appendChild(header);
    var guide=el("div","cp-cover-guide");
    guide.appendChild(el("p","",ctx.headerLanguage==="en"?"Before you begin: check the page count and keep this cover with your answers.":ctx.gender.studentGender==="girls"?"قبل البدء: تحققي من اكتمال الصفحات، وأبقي الغلاف مع إجاباتك.":"قبل البدء: تحقق من اكتمال الصفحات، وأبقِ الغلاف مع إجاباتك."));
    guide.appendChild(el("p","",(ctx.headerLanguage==="en"?"Questions: ":"عدد الفقرات: ")+digits(cfg.count,cfg.mode)+(ctx.headerLanguage==="en"?" · Total marks: ":" · المجموع: ")+digits(cfg.total,cfg.mode)));cover.appendChild(guide);
    var code=el("p","cp-cover-code",ctx.headerLanguage==="en"?"Document: ":"رمز الورقة: ");var cd=el("bdi","",shortDocumentId(cfg.documentId));cd.setAttribute("dir","ltr");cd.title=cfg.documentId || "";code.appendChild(cd);cover.appendChild(code);
    var adminMirror = header.querySelector(".cp-admin-mirror") || header.querySelector(".cp-review-mirror");
    if (adminMirror) { header.insertBefore(guide, adminMirror); header.insertBefore(code, adminMirror); }
    target.appendChild(cover);
    var br=el("div","cp-cover-break");br.setAttribute("aria-hidden","true");target.appendChild(br);
  } else target.appendChild(header);
}
function estimateSaudiPages(items, sections, cfg) {
  var isLand = cfg.orientation === "landscape";
  var mm = (cfg.sigTable ? (cfg.mirror === "detailed" ? (isLand ? 58 : 86) + Math.max(0, sections.length - 1) * 7 : (isLand ? 46 : 74) + (sections.length > 1 ? 8 : 0)) : (isLand ? 38 : 52)) + Math.max(0, sections.length - 1) * (isLand ? 12 : 16) + (isLand ? 16 : 24);
  items.forEach(function(q) {
    if (q.passage) mm += 14 + Math.ceil(String(q.passage).length / (isLand ? 124 : 86)) * 5.6;
    var t = String(q && q.type || "mcq");
    if (t === "true_false") { mm += isLand ? 11 : 14; return; }
    mm += (isLand ? 7 : 9) + Math.floor(String(q && q.stem || "").length / (isLand ? 110 : 75)) * 4.5 + (q && q.media && q.media.src ? (isLand ? 38 : 46) : 0);
    var opts = Array.isArray(q && q.options) ? q.options : [];
    if (OPTION_TYPES.indexOf(t) >= 0 && opts.length) {
      var lay = optionLayoutKind(opts, isLand, cfg.textSize === "large");
      mm += lay === "4col" || lay === "5col" ? (isLand ? 9 : 11) : lay === "2col" ? (isLand ? 14 : 20) : opts.reduce(function(s, o) {
        return s + 8 + Math.floor(optText(o).length / (isLand ? 110 : 75)) * 4.5;
      }, 2);
      if (cfg.tpl === "worksheet") mm += 18;
      else if (cfg.tpl === "booklet") mm += 26;
    } else {
      mm += isLand ? 26 : 38;
    }
  });
  return Math.max(1, Math.ceil(mm / (isLand ? 175 : 250)));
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
  tbl.appendChild(th); tbl.appendChild(tb);
  // In the compact layout Chromium can fragment the decorative 0.6 mm
  // tfoot onto its own page. Keep the frame and all content in the body.
  if (!/(^|\s)cp-paper--compact(\s|$)/.test(paper.className)) tbl.appendChild(tf);
  paper.appendChild(tbl);
  return cell;
}
function buildSaudiClosing(ctx, isLtr, isKey, inPlaceKey) {
  var wrap = el("div", "cp-closing"), sigs = el("div", "cp-closing-sigs");
  wrap.setAttribute("dir", isLtr ? "ltr" : "rtl");
  if (!isKey) wrap.appendChild(el("div", "cp-closing-banner", isLtr ? "End of Questions — Best Wishes for Your Success" : ctx.gender.closingBannerAr));
  var pairs = isLtr
    ? [["Subject Teacher: ", ctx.teacher, "Signature: ........................"], [isKey ? "Reviewer / Principal: " : "School Principal: ", ctx.principal, "Signature / Stamp: ........................"]]
    : [[ctx.gender.teacherLabelAr, ctx.teacher, "التوقيع: ........................"], [isKey ? ctx.gender.reviewerPrincipalAr : ctx.gender.principalLabelAr, ctx.principal, "التوقيع / الختم: ........................"]];
  var signedKey = (isKey || inPlaceKey) && ctx.keySignatures;
  if (signedKey) pairs[0][0] = (isLtr ? "Prepared by" : ctx.setterLabel) + ": ";
  pairs.forEach(function(s) {
    var d = el("div");
    d.appendChild(el("strong", "", s[0]));
    appendBidiText(d, s[1] || "........................", isLtr);
    d.appendChild(document.createElement("br"));
    d.appendChild(el("span", "", s[2]));
    sigs.appendChild(d);
  });
  if (ctx.closingSignatures || signedKey) wrap.appendChild(sigs);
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
    if (m.index > last) appendSignedFallbackText(parent, str.slice(last, m.index));
    var wrap = el("bdi", "w-math w-fexpr");
    wrap.setAttribute("dir", "ltr");
    var frac = el("span", "w-frac");
    frac.appendChild(el("span", "w-num", m[1]));
    frac.appendChild(el("span", "w-den", m[2]));
    wrap.appendChild(frac);
    parent.appendChild(wrap);
    last = m.index + m[0].length;
  }
  if (!hit) { appendSignedFallbackText(parent, str); return; }
  if (last < str.length) appendSignedFallbackText(parent, str.slice(last));
}
function appendSignedFallbackText(parent, str) {
  if (!str || !/[−-]/.test(str)) { parent.appendChild(document.createTextNode(str)); return; }
  var re = /(?<![\p{L}\p{N}_./^٫])[−-][0-9٠-٩]{1,10}(?:[.٫][0-9٠-٩]{1,6})?[%٪°]?(?![\p{L}\p{N}_/^٫]|\.\d)/gu;
  var last = 0, m, hit = false;
  while ((m = re.exec(str)) !== null) {
    hit = true;
    if (m.index > last) parent.appendChild(document.createTextNode(str.slice(last, m.index)));
    var b = el("bdi", "w-math", m[0]);
    b.setAttribute("dir", "ltr");
    parent.appendChild(b);
    last = m.index + m[0].length;
  }
  if (!hit) { parent.appendChild(document.createTextNode(str)); return; }
  if (last < str.length) parent.appendChild(document.createTextNode(str.slice(last)));
}
function appendMathPlain(parent, str, ltrPara) {
  if (!str) return;
  if (!ltrPara && /[(\[]/.test(str) && /[A-Za-z]/.test(str) && !hasMatrix(str)) {
    var wrapRe = /(?<![A-Za-z0-9_₀₁₂₃₄₅₆₇₈₉⁰¹²³⁴⁵⁶⁷⁸⁹])\([^()\u0600-\u06FF]{1,180}\)|(?<!\[)\[[^\[\]\u0600-\u06FF]{1,180}\](?!\])/g;
    var wCursor = 0, wm;
    while ((wm = wrapRe.exec(str)) !== null) {
      if (!shouldIsolateBidiWrap(wm[0])) continue;
      if (wCursor < wm.index) appendMathPlain(parent, str.slice(wCursor, wm.index), ltrPara);
      var wbdi = el("bdi", "w-ltr-inline", wm[0]);
      wbdi.setAttribute("dir", "ltr");
      parent.appendChild(wbdi);
      wCursor = wm.index + wm[0].length;
    }
    if (wCursor) {
      if (wCursor < str.length) appendMathPlain(parent, str.slice(wCursor), ltrPara);
      return;
    }
  }
  if (!ltrPara && !hasMatrix(str) && !/\^|https?:/i.test(str) && /[×÷+−]|\s-\s/.test(str)) {
    var cursor=0;
    for (var calculation of str.matchAll(/(?<![\p{L}\p{N}_./^٫])(?:[(][ \t]{0,3})?[±−-]?[0-9٠-٩]{1,10}(?:[.٫][0-9٠-٩]{1,6})?[%٪°]?(?:[)]?[ \t]{0,4}[×÷+−=-][ \t]{0,4}(?:[(][ \t]{0,3})?[±−-]?[0-9٠-٩]{1,10}(?:[.٫][0-9٠-٩]{1,6})?[%٪°]?){1,10}[)]?(?![\p{L}\p{N}_/^٫]|\.\d)/gu)) {
      var rawCalc=calculation[0], calcIdx=calculation.index;
      // Avoid stealing the trailing operand of an Arabic-word formula like "المحيط ÷ 4 = 36 ÷ 4 = 9"
      if (/[\u0621-\u064A][ \t]*[×÷+−][ \t]*$/.test(str.slice(0, calcIdx))) {
        var leadEq = /^[0-9٠-٩]{1,10}(?:[.٫][0-9٠-٩]{1,6})?[ \t]*=[ \t]*/.exec(rawCalc);
        if (leadEq && /[×÷+−]|\s-\s/.test(rawCalc.slice(leadEq[0].length))) {
          calcIdx += leadEq[0].length;
          rawCalc = rawCalc.slice(leadEq[0].length);
        }
      }
      if(!/[×÷+−]|\s-\s/.test(rawCalc) || rawCalc.split("(").length!==rawCalc.split(")").length)continue;
      if(cursor<calcIdx)appendMathPlain(parent,str.slice(cursor,calcIdx),ltrPara);
      var row=el("bdi","w-math cp-arithmetic");row.setAttribute("dir","ltr");
      for(var piece of rawCalc.matchAll(/(?:^|(?<=[×÷+−=(\s]))[±−-][0-9٠-٩]+(?:[.٫][0-9٠-٩]+)?[%٪°]?|[0-9٠-٩]+(?:[.٫][0-9٠-٩]+)?[%٪°]?|[^0-9٠-٩]/gu)) {
        var partNode=el("span","",piece[0]);partNode.setAttribute("dir","ltr");row.appendChild(partNode);
      }
      parent.appendChild(row);cursor=calcIdx+rawCalc.length;
    }
    if(cursor){appendMathPlain(parent,str.slice(cursor),ltrPara);return;}
  }
  if (str.includes("^") && !/https?:|[A-Za-zμµ_]|[\[\]]|^\s*=/i.test(str)) {
    var from=0;
    for (var power of str.matchAll(/(?<![\p{L}\p{N}_./^٫])([0-9٠-٩]{1,12}(?:[.٫][0-9٠-٩]{1,9})?(?:\^[-−+]?[0-9٠-٩]{1,4})?(?:[ \t]{0,6}[×÷+−=-][ \t]{0,6}[0-9٠-٩]{1,12}(?:[.٫][0-9٠-٩]{1,9})?(?:\^[-−+]?[0-9٠-٩]{1,4})?){0,12})(?![\p{L}\p{N}_/^٫]|\.\d)/gu)) {
      if (!power[0].includes("^")) continue;
      if (from<power.index) appendMathPlain(parent,str.slice(from,power.index),ltrPara);
      var expression=el("bdi","w-math cp-power");expression.setAttribute("dir","ltr");
      // Arabic-Indic numbers can otherwise reorder around a superscript.
      // Isolate the operands and operators separately inside the LTR row.
      for (var part of power[0].matchAll(/([0-9٠-٩]+(?:[.٫][0-9٠-٩]+)?)(?:\^([-−+]?[0-9٠-٩]+))?|[ \t×÷+−=-]+/g)) {
        var token=el("span","",part[1] || part[0]);
        if(part[2]) token.appendChild(el("sup","",part[2].replace("-","−")));
        expression.appendChild(token);
      }
      parent.appendChild(expression);
      from=power.index+power[0].length;
    }
    if (from) {appendMathPlain(parent,str.slice(from),ltrPara);return;}
  }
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
  var str = normalizeExamText(text);
  // Keep numeric lists in the author's sequence. Localize only the separator
  // followed by whitespace, never a decimal comma, code token or coordinate.
  if (!ltrPara && /[ء-ي]/.test(str) && !/[()[\]]/.test(str)) str = str.replace(/([٠-٩]),(?=\s+[٠-٩])/g,"$1،");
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
  if (Number.isInteger(q.correctIndex) && q.correctIndex>=0 && q.correctIndex<opts.length) {
    if (Number.isInteger(q.key) && q.key!==q.correctIndex) throw new Error("مفتاح السؤال لا يطابق ترتيب بدائله الحالي.");
    if (rawKey==null || rawKey==="") return [q.correctIndex];
  }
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
  if (q.correctIndex===0 || q.correctIndex===1) return q.correctIndex===0;
  if (q.key === 0 || q.correct === 0) return true;
  if (q.key === 1 || q.correct === 1) return false;
  return null;
}
function formatRubric(rubric, mode, isLtr) {
  if (!Array.isArray(rubric) || !rubric.length) return "";
  var nm = numMode(mode, !!isLtr);
  var parts = rubric.map(function(r) {
    if (typeof r === "string") return r.trim();
    var name = String((r && (r.criterion || r.name || r.title || r.descriptor || r.label)) || (isLtr ? "Criterion" : "معيار")).trim();
    var weight = r && (r.max != null ? r.max : r.points);
    var mx = weight != null && weight !== "" ? " (" + digits(String(weight), nm) + ")" : "";
    return name + mx;
  });
  return (isLtr ? "Rubric: " : "سلّم التقدير: ") + parts.join(isLtr ? ", " : "، ");
}
// Print images retain their actual artwork. Captions are explicit public text;
// accessibility descriptions never become visible captions or answer substitutes.
function checkedPrintSvg(raw) {
  var svg = String(raw || "").trim().replace(/^<\?xml[^?]*\?>\s*/i, "");
  if (!svg || svg.length > 300000 || !/^<svg(?:\s|>)/i.test(svg) || !/<\/svg>\s*$/i.test(svg)
      || /<!DOCTYPE|<!ENTITY|<\?|<\/?(?:[A-Za-z]+:)?(?:script|foreignObject|iframe|object|embed|audio|video|animate|set)\b|\bon[a-z]+\s*=|javascript:|@import/i.test(svg)) throw new Error("الرسم المتجهي غير صالح للطباعة.");
  var refs = svg.match(/(?:href|src)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi) || [];
  if (refs.some(function(ref) { return !/^\s*#[A-Za-z0-9_.:-]+\s*$/.test(ref.replace(/^[^=]*=\s*/, "").replace(/^["']|["']$/g, "")); })) throw new Error("لا يسمح الرسم المتجهي بروابط خارجية.");
  var paints = svg.match(/url\([^)]*\)/gi) || [];
  if (paints.some(function(ref) { return !/^\s*#[A-Za-z0-9_.:-]+\s*$/.test(ref.slice(ref.indexOf("(") + 1, -1).trim().replace(/^["']|["']$/g, "")); })) throw new Error("لا يسمح الرسم المتجهي بمراجع خارجية.");
  return svg;
}
function svgPrintData(svg) {
  var bytes = new TextEncoder().encode(checkedPrintSvg(svg)), chunks = [];
  for (var at = 0; at < bytes.length; at += 8192) chunks.push(String.fromCharCode.apply(null, bytes.subarray(at, at + 8192)));
  return "data:image/svg+xml;base64," + btoa(chunks.join(""));
}
function printMedia(item) {
  if (!item || typeof item !== "object") return null;
  var media = item.media && typeof item.media === "object" ? item.media : {};
  if (/^(audio|video)$/i.test(media.type || "")) return null;
  var src = String(media.src || item.img || "").trim(), svg = media.svg || item.svg || "";
  if (svg) src = svgPrintData(svg);
  if (!src) { if (media.type === "image") throw new Error("الصورة المطلوبة غير مرفقة؛ أرفق الصورة الفعلية قبل الطباعة."); return null; }
  var local = /^\/(?!\/)[A-Za-z0-9/_-]+(?:\.[A-Za-z0-9_-]+)*\.(?:svg|png|jpe?g)$/i.test(src) && src.indexOf("..") < 0 && src.length <= 320;
  if (src.length > 1400000 || !(local || /^data:image\/(?:png|jpeg|svg\+xml);base64,[A-Za-z0-9+/=\r\n]+$/i.test(src))) throw new Error("الصورة غير مدعومة؛ استخدم PNG أو JPEG أو SVG مرفقة أو محلية.");
  if (/^data:image\/svg\+xml;base64,/i.test(src) && !svg) {
    try { var data = atob(src.slice(src.indexOf(",") + 1)); svg = new TextDecoder("utf-8", {fatal:true}).decode(Uint8Array.from(data,function(c){return c.charCodeAt(0);})); src = svgPrintData(svg); }
    catch (error) { throw new Error("تعذّرت قراءة الرسم المتجهي؛ أعد إرفاقه."); }
  }
  return {src:src,svg:svg,local:local,media:media,caption:String(media.caption == null ? item.caption || "" : media.caption).trim()};
}
function appendPrintImage(target, item, isLtr, bounds) {
  var prepared = printMedia(item); if (!prepared) return;
  var media = prepared.media, limits = bounds || {maxW:media.compact ? 44 : 86,maxH:media.compact ? 25 : 48,limitW:180,limitH:220}, maxW = Math.min(limits.limitW || limits.maxW, Number(media.maxW) > 0 ? Number(media.maxW) : limits.maxW), maxH = Math.min(limits.limitH || limits.maxH, Number(media.maxH) > 0 ? Number(media.maxH) : limits.maxH);
  var fig = el("figure", "cp-fig"), img = document.createElement("img");
  img.className = "cp-figure"; img.setAttribute("data-required-image", "1"); img.src = prepared.src;
  img.alt = String(media.alt || item.alt || (isLtr ? "Illustration" : "شكل توضيحي"));
  img.style.maxWidth = maxW + "mm"; img.style.maxHeight = maxH + "mm"; img.style.width = maxW + "mm"; img.style.height = "auto"; img.style.objectFit = "contain";
  fig.appendChild(img);
  if (prepared.caption) {
    var figCap = el("figcaption", "cp-fig-cap");
    appendMathNodes(figCap, prepared.caption, isLtr);
    fig.appendChild(figCap);
  }
  target.appendChild(fig);
}
async function prepareWordMedia(sheets) {
  var output = JSON.parse(JSON.stringify(Array.isArray(sheets) ? sheets : [])), queue = [], cache = new Map();
  function walk(item) {
    if (!item || typeof item !== "object") return;
    if (printMedia(item)) queue.push(item);
    ["subQuestions","options","items","targets","categories","matchLeft","matchRight"].forEach(function(field) { (Array.isArray(item[field]) ? item[field] : []).forEach(walk); });
  }
  output.forEach(function(sheet) { (sheet.items || sheet.questions || []).forEach(walk); });
  if (queue.length > 240) throw new Error("عدد الصور في الحزمة يتجاوز حد التصدير؛ قسّمها إلى ملفات أصغر.");
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  async function rasterSvg(prepared) {
    var svg = prepared.svg;
    if (!svg) {
      var response = await fetch(prepared.src, {credentials:"same-origin"});
      if (!response.ok) throw new Error("لم تُحمّل صورة السؤال: " + prepared.src);
      if (Number(response.headers.get("content-length") || 0) > 300000) throw new Error("ملف الرسم أكبر من حد الطباعة.");
      svg = checkedPrintSvg(await response.text());
    }
    svg = checkedPrintSvg(svg);
    var image = new Image(), timer;
    await new Promise(function(resolve,reject) {
      timer = setTimeout(function(){reject(new Error("انتهت مهلة تجهيز الرسم للطباعة."));},15000);
      image.onload = function(){clearTimeout(timer);resolve();};
      image.onerror = function(){clearTimeout(timer);reject(new Error("تعذّر تجهيز الرسم للطباعة."));};
      image.src = svgPrintData(svg);
    });
    var width = image.naturalWidth, height = image.naturalHeight;
    if (!(width > 0 && height > 0)) throw new Error("أبعاد الرسم غير صالحة للطباعة.");
    var scale = Math.min(2, 1600 / Math.max(width,height));
    var canvas = document.createElement("canvas"); canvas.width = Math.max(1,Math.round(width*scale)); canvas.height = Math.max(1,Math.round(height*scale));
    var context = canvas.getContext("2d"); if (!context) throw new Error("تعذّر تجهيز صورة Word في هذا المتصفح.");
    context.drawImage(image,0,0,canvas.width,canvas.height); var png = canvas.toDataURL("image/png");
    if (png.length > 1400000) { canvas.width = Math.max(1,Math.round(canvas.width*.6)); canvas.height = Math.max(1,Math.round(canvas.height*.6)); context.drawImage(image,0,0,canvas.width,canvas.height); png = canvas.toDataURL("image/png"); }
    if (png.length > 1400000) throw new Error("صورة الرسم أكبر من حد Word؛ قلّل تعقيدها أو حجمها.");
    return {svg:svg,png:png};
  }
  async function prepare(item) {
    var prepared = printMedia(item);
    if (!prepared || !(prepared.svg || /\.svg$/i.test(prepared.src))) return;
    var identity = prepared.svg || prepared.src;
    if (!cache.has(identity)) cache.set(identity,rasterSvg(prepared));
    var asset = await cache.get(identity);
    item.media = Object.assign({},prepared.media,{type:"image",svg:asset.svg,fallbackSrc:asset.png});
    delete item.media.src; delete item.img; delete item.svg;
  }
  for (var at = 0; at < queue.length; at += 4) await Promise.all(queue.slice(at,at+4).map(prepare));
  return output;
}

function namedPaperItems(items) {
  return (Array.isArray(items) ? items : []).map(function(item, index) {
    return item && typeof item === "object" ? {id: String(item.id == null ? index : item.id), text: String(item.text ?? item.label ?? item.value ?? ""), media:item.media, img:item.img, svg:item.svg, caption:item.caption} : {id: String(item), text: String(item)};
  });
}
function keyText(q, mode, isLtr) {
  if (q && (q.type === "fill_blank" || q.type === "short_answer") && Array.isArray(q.answerKey) && q.answerKey.length) {
    q = Object.assign({}, q, {answerKey: q.answerKey[0], acceptedAnswers: q.answerKey.slice(1).concat(q.acceptedAnswers || [])});
  }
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
      return "(" + (lets[i] || String(i + 1)) + ") " + digits(optText(opts[i]), mode || "ar");
    }).join(isLtr ? ", " : "، ");
  }
  var k = q && q.answerKey;
  if ((k == null || typeof k === "string" && !k.trim()) && q && typeof q.modelAnswer === "string") k = q.modelAnswer;
  if (q && (q.type === "reading_comprehension" || q.type === "listening") && Array.isArray(q.subQuestions) && q.subQuestions.length) {
    return q.subQuestions.map(function(sq, si) {
      var tag = (isLtr ? String.fromCharCode(97 + si) : LETTERS_AR[si] || digits(si + 1, mode || "ar")) + ") ";
      var mark = Number(sq.points) > 0 ? " (" + (isLtr ? digits(sq.points, mode || "ar") + " marks" : marksLabel(Number(sq.points), mode || "ar", false)) + ")" : "";
      return tag + keyText(sq, mode, isLtr) + mark;
    }).join(" · ");
  }
  var rubStr = formatRubric(q && q.rubric, mode, isLtr);
  if (k === null || k === void 0 || k === "") {
    if (rubStr) return rubStr;
    return LONG_TYPES.indexOf(q && q.type) >= 0 ? (isLtr ? "Graded by rubric" : "يُصحَّح بسلّم تقدير") : "—";
  }
  if (Array.isArray(k)) {
    var sequence = namedPaperItems(q.items && q.items.length ? q.items : opts);
    return k.map(function(value) {var found = sequence.find(function(item) {return item.id === String(value);});return found ? found.text : String(value);}).join(isLtr ? " → " : " ← ");
  }
  if (typeof k === "object") {
    var leftItems = namedPaperItems(q.items || q.matchLeft), rightItems = namedPaperItems(q.targets || q.categories || q.matchRight);
    return Object.keys(k).map(function(a) {
      var left = leftItems.find(function(item) {return item.id === a;}), right = rightItems.find(function(item) {return item.id === String(k[a]);});
      return (left ? left.text : a) + (isLtr ? " → " : " ← ") + (right ? right.text : k[a]);
    }).join(isLtr ? ", " : "، ");
  }
  var base = digits(String(k), mode || "ar");
  var unit = String(q && q.unit || "").trim();
  if (q && q.type === "numeric" && unit && !base.replace(/\s+/g, "").endsWith(unit.replace(/\s+/g, ""))) base += " " + unit;
  var seenAnswers = new Set([canonicalAnswerText(base)]);
  var accepted = Array.isArray(q && q.acceptedAnswers) ? q.acceptedAnswers.map(function(value) {
    var answer = digits(normalizeExamText(value), mode || "ar");
    if (q.type === "numeric" && unit && !answer.replace(/\s+/g, "").endsWith(unit.replace(/\s+/g, ""))) answer += " " + unit;
    return answer;
  }).filter(function(answer) {
    var token = canonicalAnswerText(answer);
    if (!token || seenAnswers.has(token)) return false;
    seenAnswers.add(token); return true;
  }) : [];
  if (accepted.length) base += " (" + (isLtr ? "Also: " : "أو: ") + accepted.join(isLtr ? ", " : "، ") + ")";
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
    ? "تنبيه توازن مفاتيح الإجابة (K05): " + parts.join("، و") + ". يُنصح بمراجعة توزيع البدائل يدويًا (لم يُعدَّل أي مفتاح تلقائيًا)."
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
  var cents = Math.round((Number(total) || n) * 100);
  var each = Math.floor(cents/n), remainder = cents % n;
  var arr = [];
  for (var i = 0; i < n; i++) arr.push((each + (i < remainder ? 1 : 0))/100);
  return arr;
}
function answerLineCount(q, fallback) {
  var count = Number(q && (q.answerLines ?? q.lines));
  return Number.isInteger(count) && count >= 1 && count <= 24 ? count : fallback;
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
  f.appendChild(elBidi("span", "cp-field-v", value || "", false));
  return f;
}
function isOmrEligible(q) {
  if (!q || typeof q !== "object") return false;
  var t = String(q.type || "mcq");
  if (["mcq","missing_letter","harakat_practice"].indexOf(t) < 0) return false;
  return Array.isArray(q.options) && q.options.length >= 2;
}
function buildOmrStrip(items, formLabel, isLtr, mode, inPlaceKey) {
  var lets = isLtr ? LETTERS_EN : LETTERS_AR;
  var nm = numMode(mode, isLtr);
  var eligible = [];
  var excludedCount = 0;
  items.forEach(function(q, idx) {
    if (!isOmrEligible(q)) { excludedCount += 1; return; }
    if (q.options.length > 4) throw new Error("شريط الإجابة المدمج يدعم أربعة بدائل فقط؛ السؤال " + (idx+1) + " يتجاوز السعة. عطّل الشريط أو راجع البدائل.");
    eligible.push({q:q,idx:idx,optCount:q.options.length});
  });
  if (eligible.length > 60) throw new Error("شريط الإجابة المدمج يدعم ٦٠ فقرة كحد أقصى؛ صدّر ورقة الماسح بصورة مستقلة.");
  var cols = 4;
  var aside = el("aside", "cp-omr-strip" + (cols > 4 ? " cp-omr-strip--wide" : ""));
  aside.setAttribute("aria-label", isLtr ? "Integrated Answer Strip" : "ورقة تظليل مدمجة");
  aside.appendChild(el("div", "cp-omr-h", (isLtr ? "Answer Strip" : "ورقة التظليل") + (formLabel ? " · " + formLabel : "")));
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
      var tr = el("tr");
      tr.appendChild(el("td", "cp-omr-n", digits(entry.idx + 1, nm)));
      var correctIdx = inPlaceKey ? keyIndexes(entry.q) : [];
      for (var k = 0; k < cols; k++) {
        var td = el("td");
        if (k < entry.optCount) {
          var isCor = correctIdx.indexOf(k) >= 0;
          td.appendChild(el("span", "cp-omr-b" + (isCor ? " cp-omr-b--correct" : ""), lets[k] || String(k + 1)));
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
  var notes = [];
  if (excludedCount > 0) {
    notes.push(isLtr
      ? digits(excludedCount, nm) + " non-strip item(s) excluded."
      : "استُبعد " + digits(excludedCount, nm) + " فقرة غير مناسبة للشريط.");
  }
  notes.push(isLtr ? "For manual review. Export the calibrated scanner sheet separately." : "للمراجعة اليدوية؛ ورقة الماسح المعايرة تُصدّر بصورة مستقلة.");
  if (notes.length) aside.appendChild(el("p", "cp-omr-note", notes.join(" ")));
  return aside;
}
// Matching uses the same visible columns for standalone questions and
// reading/listening children; the source key stays untouched.
function renderMatchingColumns(q, mode, qLtr, inPlace) {
  var lets = qLtr ? LETTERS_EN : LETTERS_AR;
  var opts = Array.isArray(q.options) ? q.options : [];
    var k = q.answerKey && typeof q.answerKey === "object" && !Array.isArray(q.answerKey) ? q.answerKey : null;
    var left = namedPaperItems(Array.isArray(q.items) && q.items.length ? q.items : Array.isArray(q.matchLeft) ? q.matchLeft : k ? Object.keys(k) : opts.map(optText));
    var fixedTargets = Array.isArray(q.targets) ? q.targets : Array.isArray(q.categories) ? q.categories : q.matchRight;
    var right = namedPaperItems(Array.isArray(fixedTargets) ? fixedTargets : k ? Object.keys(k).map(function(a) { return String(k[a]); }) : []);
    if (!Array.isArray(fixedTargets) && right.length > 1) right = detShuffle(right, (q.id || "") + "|" + (q.stem || ""));
    var table = el("div", "cp-match");
    var colA = el("ol", "cp-match-col");
    left.forEach(function(a, j) {
      var li = el("li");
      li.appendChild(el("b", "", digits(j + 1, numMode(mode, qLtr)) + ") "));
      appendMathNodes(li, digits(a.text, mode), qLtr || isMostlyLatin(a.text));
      appendPrintImage(li,a,qLtr,{maxW:45,maxH:28,limitW:70,limitH:55});
      var linked = k && (k[a.id] != null ? k[a.id] : k[a.text]);
      if (inPlace && linked != null) {
        var rIdx = right.findIndex(function(item) {return item.id === String(linked) || item.text.trim() === String(linked).trim();});
        var tag = rIdx >= 0 ? (lets[rIdx] || digits(rIdx + 1, numMode(mode, qLtr))) : String(linked);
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
      li.appendChild(el("b", "", (lets[j] || digits(j + 1, numMode(mode, qLtr))) + ") "));
      appendMathNodes(li, digits(b.text, mode), qLtr || isMostlyLatin(b.text));
      appendPrintImage(li,b,qLtr,{maxW:45,maxH:28,limitW:70,limitH:55});
      colB.appendChild(li);
    });
    [colA, colB].forEach(function(col, idx) {
      var group = el("div", "cp-match-column");
      var heading = qLtr ? "Column (" + (idx ? "B" : "A") + ")" : "العمود (" + (idx ? "ب" : "أ") + ")";
      group.appendChild(el("div", "cp-match-heading", heading));
      col.setAttribute("aria-label", heading); group.appendChild(col); table.appendChild(group);
    });
    return table;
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
  box.setAttribute("data-question-type", q.type || "mcq");
  var head = el("div", "cp-q-head");
  head.appendChild(el("span", "cp-q-num", digits(i + 1, numMode(mode, qLtr))));
  var stem = el("p", "cp-q-stem");
  if (literalGap30(q, q.stem || "")) stem.textContent = digits(q.stem || "", mode);
  else appendMathNodes(stem, digits(q.stem || "", mode), qLtr);
  head.appendChild(stem);
  if (o.showPoints && o.points && o.points[i] !== void 0) head.appendChild(el("span", "cp-q-pts", "(" + digits(o.points[i], numMode(mode, qLtr)) + ")"));
  box.appendChild(head);
  var opts = Array.isArray(q.options) ? q.options : [];
  var t = q.type || "mcq";
  var appendPassageAndMedia = function(targetBox, sourceQuestion, sourceLtr) {
    var mediaSource = sourceQuestion || q;
    var mediaIsLtr = sourceLtr === undefined ? qLtr : sourceLtr;
    if (mediaSource.passage) {
      var pLtr = mediaIsLtr || isMostlyLatin(mediaSource.passage);
      var bq = el("blockquote", "cp-passage");
      if (pLtr) bq.setAttribute("dir", "ltr");
      String(mediaSource.passage).split(/\r?\n+/).forEach(function(para) {
        if (para.trim()) {
          var pp = el("p", "cp-passage-p");
          appendMathNodes(pp, digits(normalizeExamText(para.trim()), mode), pLtr);
          bq.appendChild(pp);
        }
      });
      targetBox.appendChild(bq);
    }
    appendPrintImage(targetBox, mediaSource, mediaIsLtr);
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
  if ((t === "reading_comprehension" || t === "listening") && Array.isArray(q.subQuestions) && q.subQuestions.length) {
    var subOl = el("ol", "cp-subqs");
    q.subQuestions.forEach(function(sq, si) {
      var sli = el("li", "cp-subq");
      var sqLtr = qLtr || isMostlyLatin(sq.stem || "");
      sli.setAttribute("dir", sqLtr ? "ltr" : "rtl");
      if (sqLtr) sli.classList.add("cp-ltr");
      var sqP = el("p", "cp-subq-stem");
      sqP.appendChild(el("b", "", (sqLtr ? String.fromCharCode(97 + si) : LETTERS_AR[si] || digits(si + 1, numMode(mode, sqLtr))) + ") "));
      if (literalGap30(sq, sq.stem || "")) sqP.textContent = digits(sq.stem || "", mode);
      else appendMathNodes(sqP, digits(sq.stem || "", mode), sqLtr);
      sli.appendChild(sqP);
      appendPassageAndMedia(sli, sq, sqLtr);
      var sOpts = Array.isArray(sq.options) ? sq.options : [];
      if (MAP_TYPES.indexOf(sq.type) >= 0) {
        sli.appendChild(renderMatchingColumns(sq, mode, sqLtr, inPlace));
      } else if (sOpts.length) {
        var sLay = optionLayoutKind(sOpts, o.orientation === "landscape", o.textSize === "large");
        var sGrid = el("ol", "cp-opts cp-opts--" + sLay + (sLay === "2col" ? " cp-opts--row" : ""));
        var sCor = inPlace ? keyIndexes(sq) : [];
        sOpts.forEach(function(sx, sj) {
          var oli = el("li", "cp-opt" + (sCor.indexOf(sj) >= 0 ? " cp-opt--correct" : ""));
          oli.appendChild(el("span", "cp-opt-l", (sqLtr ? LETTERS_EN : LETTERS_AR)[sj] || digits(sj + 1, numMode(mode, sqLtr))));
          var sSp = el("span", "cp-opt-t");
          var subOptionLtr = sqLtr || isMostlyLatin(optText(sx));
          sSp.setAttribute("dir", subOptionLtr ? "ltr" : "rtl");
          appendMathNodes(sSp, digits(optText(sx), mode), subOptionLtr);
          oli.appendChild(sSp);
          appendPrintImage(oli,sx,sqLtr,{maxW:34,maxH:25,limitW:40,limitH:60});
          sGrid.appendChild(oli);
        });
        sli.appendChild(sGrid);
      } else {
        sli.appendChild(lines(answerLineCount(sq, 2), "cp-lines--short", inPlace ? keyText(sq, mode, sqLtr) : ""));
      }
      subOl.appendChild(sli);
    });
    box.appendChild(subOl);
    return box;
  }
  if (OPTION_TYPES.indexOf(t) >= 0 && opts.length) {
    var lay = optionLayoutKind(opts, o.orientation === "landscape", o.textSize === "large");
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
      appendPrintImage(li,x,qLtr,{maxW:34,maxH:25,limitW:40,limitH:60});
      grid.appendChild(li);
    });
    box.appendChild(grid);
    if (o.template === "worksheet") box.appendChild(lines(2, "cp-lines--work"));
    else if (o.template === "booklet") box.appendChild(lines(3, "cp-lines--work"));
  } else if (MAP_TYPES.indexOf(t) >= 0) {
    box.appendChild(renderMatchingColumns(q, mode, qLtr, inPlace));
  } else if (SEQ_TYPES.indexOf(t) >= 0) {
    var src = Array.isArray(q.items) && q.items.length ? namedPaperItems(q.items) : opts.length ? namedPaperItems(opts) : Array.isArray(q.answerKey) ? namedPaperItems(q.answerKey.slice().reverse()) : [];
    var chips = el("div", "cp-chips");
    src.forEach(function(w) {
      var ch = el("span", "cp-chip");
      appendMathNodes(ch, digits(w.text, mode), qLtr || isMostlyLatin(w.text));
      appendPrintImage(ch,w,qLtr,{maxW:34,maxH:25,limitW:40,limitH:60});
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
    if (q.unit && !inPlace) numBox.appendChild(el("span", "", q.unit));
    box.appendChild(numBox);
    var numericLines = answerLineCount(q, 1);
    if (numericLines > 1) box.appendChild(lines(numericLines - 1, "cp-lines--short", ""));
  } else if (t === "fill_blank") {
    box.appendChild(lines(answerLineCount(q, 1), "cp-lines--short", inPlace ? keyText(q, mode, qLtr) : ""));
  } else if (o.isSaudi) {
    box.classList.add("cp-q--written");
    box.appendChild(lines(answerLineCount(q, LONG_TYPES.indexOf(t) >= 0 ? 5 : t === "short_answer" ? 3 : 2), "cp-lines--saudi", inPlace ? keyText(q, mode, qLtr) : ""));
  } else if (LONG_TYPES.indexOf(t) >= 0) {
    box.appendChild(lines(answerLineCount(q, 5), "", inPlace ? keyText(q, mode, qLtr) : ""));
  } else if (t === "true_false") {
    var tf = el("div", "cp-tf");
    var tfAns = inPlace ? resolveTfBool(q) : null;
    tf.appendChild(el("span", "cp-tf-b" + (tfAns === true ? " cp-ans-inplace" : ""), qLtr ? (tfAns === true ? "( ✓ ) True" : "(   ) True") : (tfAns === true ? "( ✓ ) صواب" : "(   ) صواب")));
    tf.appendChild(el("span", "cp-tf-b" + (tfAns === false ? " cp-ans-inplace" : ""), qLtr ? (tfAns === false ? "( ✗ ) False" : "(   ) False") : (tfAns === false ? "( ✗ ) خطأ" : "(   ) خطأ")));
    box.appendChild(tf);
  } else {
    box.appendChild(lines(answerLineCount(q, t === "short_answer" ? 3 : 2), "cp-lines--short", inPlace ? keyText(q, mode, qLtr) : ""));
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
  var host = String(rawHost || "").trim().toLowerCase();
  if (!host || AUDIO_LOCAL_HOST_RE.test(host)) return true;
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
function collectAuthorizedAudioClips(items, opts, sheet, isKey) {
  var o = opts || {};
  var sh = sheet || {};
  if (o.audioAuthorized === false || sh.audioAuthorized === false) return [];
  var pubOrig = o.publicOrigin || sh.publicOrigin || (typeof location !== "undefined" && location.origin ? location.origin : "");
  var sheetAuth = isBoolTrue(o.audioAuthorized) || isBoolTrue(o.audioSheetAuthorized) || isBoolTrue(sh.audioAuthorized);
  var out = [], seen = {};
  var pushClip = function(rawUrl, label, itemAuth) {
    if (!isKey && !sheetAuth && !itemAuth) return;
    var safe = resolveSafePublicAudioUrl(rawUrl, pubOrig);
    if (!safe || seen[safe]) return;
    seen[safe] = true;
    out.push({ url: safe, label: stripInternalIds(String(label || "").trim()).slice(0, 120) });
  };
  if (o.audioUrl) pushClip(o.audioUrl, o.audioLabel || o.audioTitle || "", sheetAuth);
  if (sh.audioUrl) pushClip(sh.audioUrl, sh.audioLabel || sh.audioTitle || "", sheetAuth);
  if (sh.audio && typeof sh.audio === "object" && sh.audio.url && sh.audio.authorized !== false) {
    pushClip(sh.audio.url, sh.audio.label || sh.audio.title || "", sheetAuth || isBoolTrue(sh.audio.authorized));
  }
  (Array.isArray(items) ? items : []).forEach(function(q) {
    if (!q || typeof q !== "object") return;
    if (q.audio && q.audio.authorized === false) return;
    var u = q.audioUrl || (q.audio && q.audio.url) || "";
    if (!u) return;
    var lbl = q.audioLabel || (q.audio && (q.audio.label || q.audio.title)) || "";
    var iAuth = isBoolTrue(q.audioAuthorized) || isBoolTrue(q.audio && q.audio.authorized);
    pushClip(u, lbl, iAuth);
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
    try {
      qrWrap.appendChild(buildQrSvgEl(clip.url, 84, isLtr ? "Scan to Listen" : "امسح للاستماع"));
    } catch (qrErr) {
      qrWrap.setAttribute("data-qr-rejected", "oversized");
      qrWrap.appendChild(el("p", "cp-audio-qr-note", isLtr ? "Audio URL exceeds QR capacity (106 bytes) — use the full link instead." : "الرابط الصوتي أطول من سعة رمز QR (١٠٦ بايت) — لم يُولَّد رمز مبتور؛ استخدم الرابط المباشر."));
    }
    box.appendChild(info);
    box.appendChild(qrWrap);
    frag.appendChild(box);
  });
  return frag;
}
function bloomLabelLevel(raw) {
  if (raw) {
    if (/^(remember|recall|knowledge|dok1|1|تذكر|التذكر|معرفة|المعرفة|حفظ)$/.test(raw)) return "remember";
    if (/^(understand|comprehen|explain|dok2|2|فهم|الفهم|استيعاب|الاستيعاب)/.test(raw)) return "understand";
    if (/^(apply|application|use|solve|calculate|dok3|3|تطبيق|التطبيق)/.test(raw)) return "apply";
    if (/^(analy|evaluat|creat|synth|hots|higher|dok4|4|تحليل|التحليل|تقويم|تركيب|استدلال|عليا)/.test(raw)) return "analyze";
  }
  return "";
}
function hasExplicitBloomLevel(q) {
  var raw = String((q && (q.bloom || q.bloomLevel || q.cognitiveLevel || q.cognitive_level || q.cognitive)) || "").trim().toLowerCase();
  // A DOK value is not an explicit Bloom classification, even when supplied
  // through a legacy cognitive-level field. Keep the existing level mapping.
  return !!raw && !/^dok/.test(raw) && !!bloomLabelLevel(raw);
}
function normalizeBloomLevel(q) {
  var raw = String((q && (q.bloom || q.bloomLevel || q.cognitiveLevel || q.cognitive_level || q.cognitive || q.dok)) || "").trim().toLowerCase();
  var declared = bloomLabelLevel(raw);
  if (declared) return declared;
  var t = String((q && q.type) || "").toLowerCase();
  var stem = String((q && (q.stem || q.q)) || "");
  var diff = String((q && q.difficulty) || "").toLowerCase();
  if (LONG_TYPES.indexOf(t) >= 0 || t === "classification" || t === "reading_comprehension" || diff === "hard"
    || /قارن|استنتج|حلّل|حلل|برهن|علّل|علل|ناقش|قيّم|أثبت|analyze|compare|evaluate|justify|infer/i.test(stem)) return "analyze";
  if (t === "numeric" || t === "short_answer" || SEQ_TYPES.indexOf(t) >= 0
    || /احسب|أوجد|حلّ|حل المعادلة|طبّق|ناتج|مساحة|حجم|وزن|calculate|solve|compute|apply|find the value/i.test(stem)) return "apply";
  if (t === "true_false" || t === "tf" || t === "fill_blank" || MAP_TYPES.indexOf(t) >= 0 || diff === "medium"
    || /فسّر|فسر|لماذا|اشرح|ما المقصود|يُعبّر|explain|describe|why|interpret|meaning/i.test(stem)) return "understand";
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
  var byTopic = {}, order = [], estimatedBloomCount = 0;
  var totals = { remember: 0, understand: 0, apply: 0, analyze: 0, count: 0, weightPct: 0, points: 0 };
  list.forEach(function(q, idx) {
    // Numeric unit is a measurement suffix (for example metres), not a
    // curriculum unit. Explicit unit/skill metadata takes precedence; retain
    // the legacy unit fallback only for non-numeric questions.
    var rawTopic = q && (q.unitAr || q.unitTitle || q.topic || q.skillLabel || q.skill || q.skillId || q.s || q.sectionTitle || (q.type !== "numeric" ? q.unit : ""));
    var topic = stripInternalIds(String(rawTopic || "").trim()) || (isLtr ? "General" : "عام");
    if (!byTopic[topic]) {
      byTopic[topic] = { topic: topic, remember: 0, understand: 0, apply: 0, analyze: 0, count: 0, weightPct: 0, points: 0 };
      order.push(topic);
    }
    var lvl = normalizeBloomLevel(q);
    if (!hasExplicitBloomLevel(q)) estimatedBloomCount += 1;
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
  return { rows: rows, totals: totals, bloomPct: bloomPct, bloomSource: { explicitCount: list.length - estimatedBloomCount, estimatedCount: estimatedBloomCount } };
}
function buildSpecTableEl(items, opts, isLtr, mode, isInPlace) {
  var spec = computeSpecTable(items, opts && opts.total, isLtr);
  if (!spec.rows.length) return null;
  var nm = numMode(mode, isLtr);
  var fmtPct = function(v) { return digits(String(v), nm) + (isLtr ? "%" : "٪"); };
  var wrap = el("section", "cp-spec-wrap" + (isInPlace ? " cp-spec-wrap--inplace" : ""));
  wrap.setAttribute("dir", isLtr ? "ltr" : "rtl");
  wrap.setAttribute("data-spec-table", "1");
  var estimatedBloom = spec.bloomSource.estimatedCount;
  wrap.appendChild(el("h3", "cp-spec-title", estimatedBloom
    ? (isLtr ? "Preliminary Table of Specifications (Teacher Copy Only)" : "جدول مواصفات مبدئي (نسخة المعلم فقط)")
    : (isLtr ? "Table of Specifications (Teacher Copy Only)" : "جدول المواصفات (نسخة المعلم فقط)")));
  var tbl = el("table", "cp-spec-table");
  var thead = el("thead"), hr = el("tr");
  (isLtr
    ? ["Unit / Skill", "Remember", "Understand", "Apply", "Analyze", "Items", "Weight %", "Marks"]
    : ["الوحدة / المهارة", "تذكر", "فهم", "تطبيق", "تحليل", "الفقرات", "الوزن ٪", "الدرجة"]
  ).forEach(function(h) { hr.appendChild(el("th", "", h)); });
  thead.appendChild(hr); tbl.appendChild(thead);
  var tbody = el("tbody");
  spec.rows.forEach(function(r) {
    var tr = el("tr");
    tr.appendChild(el("td", "cp-spec-topic", digits(r.topic, mode)));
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
  if (estimatedBloom) wrap.appendChild(el("p", "cp-spec-summary cp-spec-note", isLtr
    ? ("Bloom classification is estimated for " + digits(estimatedBloom, nm) + " of " + digits(spec.totals.count, nm) + " items from question data without an explicit Bloom level. Review these classifications before using the table.")
    : ("تصنيف بلوم تقديري في " + digits(estimatedBloom, nm) + " من " + digits(spec.totals.count, nm) + " فقرة، استُنتج من بيانات السؤال لغياب تصنيف بلوم صريح؛ يُرجى مراجعته قبل الاعتماد.")));
  return wrap;
}
function buildEmbeddedOmrStripEl(items, formLabel, isLtr, mode, inPlaceKey) {
  var lets = isLtr ? LETTERS_EN : LETTERS_AR;
  var nm = numMode(mode, isLtr);
  var eligible = [], excludedNos = [];
  (Array.isArray(items) ? items : []).forEach(function(q,idx){
    if (!isOmrEligible(q)) {excludedNos.push(idx+1);return;}
    if (q.options.length > 4) throw new Error("شريط الإجابة المدمج يدعم أربعة بدائل فقط؛ السؤال " + (idx+1) + " يتجاوز السعة. عطّل الشريط أو راجع البدائل.");
    eligible.push({q:q,qNo:idx+1,optCount:q.options.length});
  });
  if (eligible.length > 60) throw new Error("شريط الإجابة المدمج يدعم ٦٠ فقرة كحد أقصى؛ صدّر ورقة الماسح بصورة مستقلة.");
  var cols=4,groups=eligible.length >= 25 ? 4 : eligible.length >= 13 ? 3 : eligible.length >= 6 ? 2 : 1;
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
  var fCode = formLabel ? cleanFormLabel(formLabel, isLtr) : (isLtr ? "Form (A)" : "النموذج (أ)");
  meta.appendChild(el("span", "cp-omr-form-pill", fCode));
  head.appendChild(meta);
  sec.appendChild(head);
  sec.appendChild(el("p", "cp-omr-bottom-inst", isLtr ? "Shade one bubble completely per question using a dark pencil or pen." : "ظلّل الدائرة المقابلة لإجابتك تظليلًا كاملًا بالقلم الرصاص أو الأسود."));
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
        var tr = el("tr");
        tr.appendChild(el("td", "cp-omr-n", digits(entry.qNo, nm)));
        var corIdx = inPlaceKey ? keyIndexes(entry.q) : [];
        for (var k = 0; k < cols; k++) {
          var td = el("td");
          if (k < entry.optCount) {
            var isCor = corIdx.indexOf(k) >= 0;
            td.appendChild(el("span", "cp-omr-cb" + (isCor ? " cp-omr-b--correct" : ""), lets[k] || String(k + 1)));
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
  if (excludedNos.length) {
    sec.appendChild(el("p", "cp-omr-bottom-note", isLtr
      ? ("Written / non-objective items graded manually: Q" + excludedNos.map(function(n) { return digits(n, nm); }).join(", "))
      : ("الأسئلة المقالية / غير الموضوعية تُصحَّح يدويًا: س" + excludedNos.map(function(n) { return digits(n, nm); }).join("، "))));
  }
  sec.appendChild(el("p","cp-omr-bottom-note",isLtr ? "For manual review. Export the calibrated scanner sheet separately." : "للمراجعة اليدوية؛ ورقة الماسح المعايرة تُصدّر بصورة مستقلة."));
  return sec;
}
function renderSheetInternal(sheet, opts, inPlaceKey) {
  var o = opts || {};
  var mode = normMode(o.digits);
  var items = Array.isArray(sheet.items) ? sheet.items : [];
  var isLtr = o.language === "ar" ? false : o.language === "en" ? true : isEnglishSheet(sheet);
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
  var formBadge = saudiFormText(sheet.formLabel, ctx.headerLanguage === "en", o);
  var tplTag = tpl === "worksheet" ? (isLtr ? "Worksheet" : "ورقة عمل") : tpl === "booklet" ? (isLtr ? "Practice Booklet" : "كتيّب تدريبي") : "";
  var ptInfo = resolveItemPoints(items, o.total);
  var total = ptInfo.total;
  var pts = ptInfo.pts;
  var sections = groupExamSections(items, total, mode, isLtr, pts);
  var orientation = o.orientation === "landscape" ? "landscape" : "portrait";
  var pages = ctx.isSaudi ? estimateSaudiPages(items, sections, { sigTable: ctx.sigTable, mirror: ctx.mirror, tpl: tpl, orientation: orientation, textSize: o.textSize }) : Math.max(1, Math.ceil(items.length / 8));
  if (ctx.coverMode === "separate" && ctx.isSaudi) pages += 1;
  var paperCls = "cp-paper cp-paper--" + tpl
    + (o.color === "bw" || inkSaver ? " cp-paper--bw" : "")
    + (inkSaver ? " cp-ink-saver" : "")
    + (ctx.isSaudi ? " cp-paper--saudi cp-header-engine-v9 cp-layout-" + ctx.headerLayout + " cp-paper--" + (ctx.headerLayout === "compact" ? "compact" : "detailed") + (isLtr ? " cp-paper--saudi-en" : "") + (pages > 1 ? " cp-paper--saudi-multi" : "") : "")
    + (pages > 1 ? " cp-paper--multi" : "")
    + " cp-turnover--" + turnMarker.style
    + (ctx.border ? " cp-paper--border" : "")
    + (inPlaceKey ? " cp-paper--inplace-key" : "");
  var paper = el("article", paperCls);
  paper.style.setProperty("--cp-accent", inkSaver ? "#000000" : (COLORS[o.color] || COLORS.teal));
  var cleanTitle = stripInternalIds(sheet.title || (isLtr ? "Exam Sheet" : "ورقة أسئلة"));
  paper.setAttribute("data-digits-mode", nm);
  paper.setAttribute("data-is-ltr", isLtr ? "1" : "0");
  paper.setAttribute("data-cliche-template", ctx.mirror);
  paper.setAttribute("data-question-layout", ctx.questionLayout);
  paper.setAttribute("data-header-repeat", "first-page");
  paper.setAttribute("data-page-footer", "numbers-only");
  paper.setAttribute("data-ink-saver", inkSaver ? "1" : "0");
  paper.setAttribute("data-turnover-style", turnMarker.style);
  paper.setAttribute("data-turnover-text", turnMarker.text);
  paper.setAttribute("data-cont-header", cleanTitle);
  paper.setAttribute("data-exam-font", ["sans", "majalla", "traditional", "arial", "naskh"].indexOf(o.font) >= 0 ? o.font : "majalla");
  paper.setAttribute("data-text-size", o.textSize === "large" ? "large" : "normal");
  paper.setAttribute("data-orientation", orientation);
  if (ctx.border) {
    var frame = el("div", "cp-page-frame");
    frame.setAttribute("aria-hidden", "true");
    paper.appendChild(frame);
  }
  var target = mountTarget(paper, ctx.border);
  var simOnly = isBoolTrue(o.simulationOnly) || isBoolTrue(sheet.simulationOnly);
  if (simOnly) paper.setAttribute("data-simulation-only", "1");
  if (ctx.isSaudi) {
    appendSaudiHeader(target, paper, ctx, {
      pageCountScope:o.pageCountScope, documentId: sheet.modelId || o.modelId || "",
      title: cleanTitle,
      formBadge: formBadge,
      tplTag: tplTag,
      simulationOnly: simOnly,
      isKey: !!inPlaceKey,
      inPlaceKey: !!inPlaceKey,
      isLtr: isLtr,
      showStudent: studentOn,
      sections: sections,
      count: items.length,
      pages: pages,
      total: total,
      mode: mode
    });
  } else {
    var head = el("header", "cp-head");
    if (inPlaceKey) {
      var hBadge = el("div", "cp-inplace-badge", isLtr ? "Answer Key — Teacher Copy" : "للمعلّم فقط — نموذج الإجابة");
      head.appendChild(hBadge);
    }
    if (simOnly) {
      var hSim = el("div", "cp-sh-subtag cp-sim-badge", isLtr ? "Practice simulation — no official attribution" : "محاكاة تدريبية — بلا إسناد رسمي");
      hSim.setAttribute("data-simulation-only", "1");
      head.appendChild(hSim);
    }
    if (o.header === "full" || o.hdr === "full") {
      var grid = el("div", "cp-head-grid");
      var r = el("div", "cp-head-col");
      r.appendChild(elBidi("strong", "cp-head-k", o.schoolName || o.school || (isLtr ? "School / Organization: .................." : "المدرسة / الجهة: .................."), isLtr));
      r.appendChild(elBidi("span", "", sheet.termLabel || (isLtr ? "Academic Term: .................." : "الفصل الدراسي: .................."), isLtr));
      r.appendChild(buildMonoBrandEl());
      var m = el("div", "cp-head-col cp-head-mid");
      m.appendChild(elBidi("h2", "cp-title", cleanTitle, isLtr));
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
      tWrap.appendChild(elBidi("h2", "cp-title", cleanTitle, isLtr));
      var meta = [tplTag, sheet.subjectLabel, sheet.gradeLabel, sheet.termLabel].filter(Boolean).join(" · ");
      if (meta) tWrap.appendChild(elBidi("p", "cp-meta", meta, isLtr));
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
  var sheetAudioClips = collectAuthorizedAudioClips(items, o, sheet, !!inPlaceKey);
  if (sheetAudioClips.length) {
    var sheetAudioEl = buildAudioQrBoxEl(sheetAudioClips, isLtr);
    if (sheetAudioEl) target.appendChild(sheetAudioEl);
  }
  var bodyContent;
  if (ctx.isSaudi) {
    bodyContent = el("div", "cp-saudi-body");
    sections.forEach(function(sec) {
      var ban = el("div", "cp-sec-banner");
      if (isLtr) ban.setAttribute("dir", "ltr");
      var r1 = el("div", "cp-sec-r1");
      r1.appendChild(el("strong", "", isLtr ? "Section " + digits(sec.secIdx + 1, nm) + ": " + sec.titleEn : "القسم " + sec.ordAr + " : " + sec.titleAr));
      var earnSp = el("span", "cp-sec-earned");
      earnSp.appendChild(el("span", "cp-sec-earn-lbl", isLtr ? "Score" : "الدرجة"));
      r1.appendChild(earnSp);
      var uniform = sec.uniformWeight !== null && sec.items.length > 1;
      if (uniform) r1.classList.add("cp-sec-r1--weighted");
      r1.appendChild(el("span", "cp-sec-max" + (uniform ? " cp-sec-breakdown" : ""), uniform ? (isLtr ? sec.weightBreakdownEn : sec.weightBreakdownAr) : marksLabel(sec.marks, nm, isLtr)));
      ban.appendChild(r1);
      var r2Row = el("div", "cp-sec-r2");
      r2Row.appendChild(el("span", "cp-sec-inst", isLtr ? sec.instEn : sec.instAr));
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
          showPoints: gradesOn && sec.uniformWeight === null,
          isLtr: isLtr,
          template: tpl,
          isSaudi: true,
          inPlaceKey: !!inPlaceKey,
          orientation: orientation,
          textSize: o.textSize === "large" ? "large" : "normal"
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
        inPlaceKey: !!inPlaceKey,
        orientation: orientation,
        textSize: o.textSize === "large" ? "large" : "normal"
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
    var closingEl = buildSaudiClosing(ctx, isLtr, false, inPlaceKey);
    if (inPlaceKey) closingEl.appendChild(el("p", "cp-key-note", isLtr ? "Answer key — teacher copy" : "نموذج الإجابة — للمعلم فقط"));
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
  appendDocumentIdentity(paper, target, sheet, o, isLtr);
  return paper;
}
function appendDocumentIdentity(paper, target, sheet, opts, isLtr) {
  var modelId = String(sheet.modelId || opts.modelId || "").slice(0, 100);
  if (!modelId) return;
  paper.setAttribute("data-model-id", modelId);
  var identity = el("p", "cp-foot cp-document-id");
  identity.appendChild(document.createTextNode(isLtr ? "Document: " : "رمز الورقة: "));
  var code = el("bdi", "", shortDocumentId(modelId));
  code.title = /^legacy_/i.test(modelId) ? shortDocumentId(modelId) : modelId;
  code.setAttribute("dir", "ltr");
  identity.appendChild(code);
  if (sheet.formLabel) identity.appendChild(document.createTextNode(" · " + sheet.formLabel));
  target.appendChild(identity);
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
  var isLtr = o.language === "ar" ? false : o.language === "en" ? true : isEnglishSheet(sheet);
  var nm = numMode(mode, isLtr);
  var tpl = o.template || o.tpl || sheet.template || "exam";
  if (tpl !== "worksheet" && tpl !== "booklet") tpl = "exam";
  var ctx = resolveSaudiCtx(sheet, o, tpl);
  var showExplain = o.showExplain !== void 0 ? Boolean(o.showExplain) : Boolean(o.explain);
  var inkSaver = isBoolTrue(o.inkSaver);
  var turnMarker = resolveTurnOverMarker(o.turnOverStyle, isLtr);
  var cleanForm = cleanFormLabel(sheet.formLabel, isLtr);
  var formBadge = saudiFormText(sheet.formLabel, ctx.headerLanguage === "en", o);
  var paperCls = "cp-paper cp-paper--key"
    + (o.color === "bw" || inkSaver ? " cp-paper--bw" : "")
    + (inkSaver ? " cp-ink-saver" : "")
    + (ctx.isSaudi ? " cp-paper--saudi cp-header-engine-v9 cp-layout-" + ctx.headerLayout + " cp-paper--" + (ctx.headerLayout === "compact" ? "compact" : "detailed") + (isLtr ? " cp-paper--saudi-en" : "") : "")
    + " cp-turnover--" + turnMarker.style
    + (ctx.border ? " cp-paper--border" : "");
  var paper = el("article", paperCls);
  paper.style.setProperty("--cp-accent", inkSaver ? "#000000" : (COLORS[o.color] || COLORS.teal));
  paper.setAttribute("data-digits-mode", nm);
  paper.setAttribute("data-is-ltr", isLtr ? "1" : "0");
  paper.setAttribute("data-cliche-template", ctx.mirror);
  paper.setAttribute("data-question-layout", ctx.questionLayout);
  paper.setAttribute("data-header-repeat", "first-page");
  paper.setAttribute("data-page-footer", "numbers-only");
  paper.setAttribute("data-ink-saver", inkSaver ? "1" : "0");
  paper.setAttribute("data-turnover-style", turnMarker.style);
  paper.setAttribute("data-turnover-text", turnMarker.text);
  paper.setAttribute("data-exam-font", ["sans", "majalla", "traditional", "arial", "naskh"].indexOf(o.font) >= 0 ? o.font : "majalla");
  paper.setAttribute("data-text-size", o.textSize === "large" ? "large" : "normal");
  paper.setAttribute("data-orientation", o.orientation === "landscape" ? "landscape" : "portrait");
  if (ctx.border) {
    var frame = el("div", "cp-page-frame");
    frame.setAttribute("aria-hidden", "true");
    paper.appendChild(frame);
  }
  var target = mountTarget(paper, ctx.border);
  var cleanKeyTitle = stripInternalIds(sheet.title || (isLtr ? "Exam Sheet" : "ورقة أسئلة"));
  var keyPoints = resolveItemPoints(items, o.total);
  var total = keyPoints.total;
  var bias = checkKeyDistributionBias(items);
  var keyAudioClips = collectAuthorizedAudioClips(items, o, sheet, true);
  var keySimOnly = isBoolTrue(o.simulationOnly) || isBoolTrue(sheet.simulationOnly);
  if (keySimOnly) paper.setAttribute("data-simulation-only", "1");
  if (ctx.isSaudi) {
    appendSaudiHeader(target, paper, ctx, { documentId: sheet.modelId || o.modelId || "", pageCountScope:o.pageCountScope, title: cleanKeyTitle, formBadge: formBadge, tplTag: "", simulationOnly: keySimOnly, isKey: true, inPlaceKey: false, isLtr: isLtr, showStudent: false, sections: [], count: items.length, pages: 1, total: total, mode: mode });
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
      var typeCode = q.type === "reading_comprehension" || q.type === "listening" ? (isLtr ? "Comp" : "فهم")
        : MAP_TYPES.indexOf(q.type) >= 0 ? (isLtr ? "Match" : "مزاوجة")
        : LONG_TYPES.indexOf(q.type) >= 0 || Array.isArray(q.rubric) && q.rubric.length ? (isLtr ? "Rubric" : "مقالي")
        : SEQ_TYPES.indexOf(q.type) >= 0 ? (isLtr ? "Order" : "ترتيب") : "";
      var shortAns = typeCode || (q.type === "true_false"
        ? (resolveTfBool(q) === true ? (isLtr ? "T" : "✓") : resolveTfBool(q) === false ? (isLtr ? "F" : "✗") : "—")
        : (kis.length ? kis.map(function(k) { return lets[k] || String(k + 1); }).join(isLtr ? "," : "،") : keyText(q, mode, isLtr).slice(0, 14)));
      strip.appendChild(el("span", "", (isLtr ? "Q" : "س") + digits(i + 1, nm) + ": " + shortAns));
    });
    target.appendChild(strip);
    target.appendChild(el("p","cp-key-total",(isLtr ? "Total marks: " : "الدرجة الكلية: ") + digits(total,nm)));
    var ktbl = el("table", "cp-key-table");
    if (isLtr) ktbl.setAttribute("dir", "ltr");
    var kth = el("thead"), khr = el("tr");
    khr.appendChild(el("th", "cp-kt-n", isLtr ? "Q." : "السؤال"));
    khr.appendChild(el("th", "", isLtr ? "Correct Answer" : "الإجابة الصحيحة"));
    khr.appendChild(el("th", "cp-kt-n", isLtr ? "Marks" : "الدرجة"));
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
      tr.appendChild(el("td", "cp-kt-n", digits(keyPoints.pts[i], nm)));
      if (showExplain) {
        var tdEx = el("td");
        if (q.explanation) {
          var exLtr = isLtr || isMostlyLatin(q.explanation);
          if (exLtr) tdEx.setAttribute("dir", "ltr");
          appendMathNodes(tdEx, digits(q.explanation, mode), exLtr);
        } else tdEx.textContent = "—";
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
    if (ctx.closingSignatures || ctx.keySignatures) target.appendChild(buildSaudiClosing(ctx, isLtr, true));

    appendDocumentIdentity(paper, target, sheet, o, isLtr);
    return paper;
  }
  var head = el("header", "cp-head");
  if (keySimOnly) {
    var kSim = el("div", "cp-sh-subtag cp-sim-badge", isLtr ? "Practice simulation — no official attribution" : "محاكاة تدريبية — بلا إسناد رسمي");
    kSim.setAttribute("data-simulation-only", "1");
    head.appendChild(kSim);
  }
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
      var exPlainLtr = isLtr || isMostlyLatin(q.explanation);
      if (exPlainLtr) ex.setAttribute("dir", "ltr");
      appendMathNodes(ex, digits(q.explanation, mode), exPlainLtr);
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
  appendDocumentIdentity(paper, paper, sheet, o, isLtr);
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
  var str = String(text == null ? "" : text);
  var raw = typeof TextEncoder !== "undefined"
    ? new TextEncoder().encode(str)
    : (function(s) {
        var bytes = [];
        for (var z = 0; z < s.length; z++) {
          var cp = s.codePointAt(z);
          if (cp > 0xFFFF) z++;
          if (cp < 0x80) bytes.push(cp);
          else if (cp < 0x800) bytes.push(0xC0 | (cp >> 6), 0x80 | (cp & 0x3F));
          else if (cp < 0x10000) bytes.push(0xE0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3F), 0x80 | (cp & 0x3F));
          else bytes.push(0xF0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3F), 0x80 | ((cp >> 6) & 0x3F), 0x80 | (cp & 0x3F));
        }
        return new Uint8Array(bytes);
      })(str);
  var spec = null;
  for (var si = 0; si < QR_VERSIONS_M.length; si++) { if (raw.length + 2 <= QR_VERSIONS_M[si][2]) { spec = QR_VERSIONS_M[si]; break; } }
  if (!spec || !raw.length) throw new RangeError("QR payload must contain 1–106 UTF-8 bytes");
  var size = spec[1], totalData = spec[2], ecPerBlock = spec[3], numBlocks = spec[4], alignCenters = spec[5];
  var payload = raw;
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
  var q = encodeQrMatrix(text || "https://wisaa.sa");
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
  var studentOnly = p.audience === "student";
  var o = opts || {};
  var mode = normMode(o.digits);
  var nm = numMode(mode, false);
  var portfolioFont = ["sans", "majalla", "traditional", "arial", "naskh"].indexOf(o.font) >= 0 ? o.font : "naskh";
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
  cover.setAttribute("data-exam-font", portfolioFont);
  var coverTop = el("div", "cp-sp-cover-top");
  coverTop.appendChild(buildMonoBrandEl());
  var rawLogo = typeof p.logoDataUrl === "string" ? p.logoDataUrl.trim() : "";
  if (rawLogo && rawLogo.length <= 22e4 && SAFE_LOGO_RE.test(rawLogo)) {
    var logoImg = document.createElement("img");
    logoImg.className = "cp-sh-logo";
    logoImg.setAttribute("data-required-image", "1");
    logoImg.src = rawLogo;
    logoImg.alt = "";
    coverTop.appendChild(logoImg);
  }
  cover.appendChild(coverTop);
  cover.appendChild(el("div", "cp-sp-kicker", studentOnly ? "نسخة الطالب" : "حقيبة المدرسة"));
  cover.appendChild(elBidi("h1", "cp-sp-title", String(p.title || "حقيبة الاختبارات والتدريب المدرسية"), false));
  cover.appendChild(elBidi("p", "cp-sp-school", String(p.schoolName || "المدرسة: ........................................"), false));
  var metaBits = [p.eduDir, p.term, p.year ? ("العام الدراسي " + digits(p.year, mode)) : ""].filter(Boolean);
  if (metaBits.length) cover.appendChild(elBidi("p", "cp-sp-meta", metaBits.join(" · "), false));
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
  cover.appendChild(el("div", "cp-sp-safe-note", studentOnly ? "افتح الفهرس للوصول إلى بطاقة الاختبار وتعليمات الدخول." : "نسخة مدرسية دون مفاتيح الإجابة."));
  cover.appendChild(el("footer", "cp-foot", "أُعدّت عبر منصة وِساع — حقيبة المدرسة للاستخدام المدرسي الداخلي"));
  wrap.appendChild(cover);

  // Page 2: Clickable Table of Contents
  var toc = el("section", "cp-paper cp-sp-toc cp-page-break");
  toc.setAttribute("data-exam-font", portfolioFont);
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
  var invStuA = el("a", "cp-sp-toc-link", "بطاقة دخول الطالب أو ولي الأمر");
  invStuA.setAttribute("href", "#sp-card-student");
  invStuLi.appendChild(invStuA);
  tocList.appendChild(invStuLi);
  if (!studentOnly) {
  var invColLi = el("li", "cp-sp-toc-item");
  var invColA = el("a", "cp-sp-toc-link", "بطاقة دعوة الزميل / المعلم (مستقلة وقابلة للإلغاء)");
  invColA.setAttribute("href", "#sp-card-colleague");
  invColLi.appendChild(invColA);
  tocList.appendChild(invColLi);
  }
  toc.appendChild(tocList);
  toc.appendChild(el("footer", "cp-foot", "فهرس تفاعلي قابل للنقر في نسخة PDF — منصة وِساع"));
  wrap.appendChild(toc);

  // Grade / Subject Exam Index Sections (STRICTLY excluding answer keys!)
  sections.forEach(function(sec, idx) {
    var secEl = el("section", "cp-paper cp-sp-sec cp-page-break");
    secEl.setAttribute("data-exam-font", portfolioFont);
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

  // Invitation cards only use an actual supplied resource URL. Unsaved or
  // blocked invitations remain status cards, never generic destination QRs.
  var invPage = el("section", "cp-paper cp-sp-invites");
  invPage.setAttribute("data-exam-font", portfolioFont);
  var invHead = el("div", "cp-sp-sec-head");
  invHead.appendChild(el("h2", "cp-sp-h2", studentOnly ? "بطاقة دخول الطالب" : "بطاقات وصول الطلاب والزملاء"));
  var invBack = el("a", "cp-sp-back", "العودة للفهرس");
  invBack.setAttribute("href", "#sp-toc");
  invHead.appendChild(invBack);
  invPage.appendChild(invHead);

  var inviteUrl = function(value, blocked) {
    var url = String(value || "").trim();
    if (blocked || !SAFE_LINK_RE.test(url) || url.indexOf("//") === 0) return "";
    try {
      var parsed = new URL(url, "https://wisaa.sa");
      if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.pathname === "/" || (parsed.hostname === "wisaa.sa" && /^\/(?:s\/student|t\/colleague)\/?$/.test(parsed.pathname))) return "";
      return parsed.href;
    } catch (e) { return ""; }
  };
  var stuUrl = inviteUrl(p.studentInviteUrl || p.studentUrl, p.studentQrBlockedReason);
  var colUrl = studentOnly ? "" : inviteUrl(p.colleagueInviteUrl || p.teacherUrl, p.colleagueQrBlockedReason);

  if (stuUrl && stuUrl === colUrl) {
    invPage.appendChild(el("p", "cp-bias-warn", "تنبيه أمني: رابط دعوة الطالب ورابط دعوة الزميل متطابقان — يُنصح بتوليد رابط مستقل لكل فئة."));
  }

  var cardsGrid = el("div", "cp-sp-cards" + (studentOnly ? " cp-sp-cards--student" : ""));
  var mkInviteCard = function(cfg) {
    var card = el("article", "cp-sp-card " + cfg.cls);
    card.id = cfg.id;
    card.appendChild(el("span", "cp-sp-card-tag", cfg.tag));
    card.appendChild(el("h3", "cp-sp-card-h", cfg.title));
    if (!cfg.url) {
      card.classList.add("cp-sp-card--pending");
      card.appendChild(el("p", "cp-sp-card-desc", cfg.pending));
      if (cfg.blocked && !studentOnly) card.appendChild(el("p", "cp-sp-invite-status", "لم يُعتمد الرابط لهذه البطاقة."));
      return card;
    }
    card.appendChild(el("p", "cp-sp-card-desc", cfg.desc));
    var qrWrap = el("div", "cp-sp-qr");
    try {
      qrWrap.appendChild(buildQrSvgEl(cfg.url, 132, cfg.qrAlt));
    } catch (qrErr) {
      qrWrap.setAttribute("data-qr-rejected", "oversized");
      qrWrap.appendChild(el("p", "cp-sp-invite-status", "الرابط أطول من سعة رمز QR (١٠٦ بايت) — لم يُولَّد رمز مبتور؛ استخدم الرابط المباشر أدناه."));
    }
    card.appendChild(qrWrap);
    var urlLine = el("p", "cp-sp-url w-ltr-iso");
    urlLine.setAttribute("dir", "ltr");
    var link = el("a", "", cfg.url);
    link.setAttribute("href", cfg.url);
    urlLine.appendChild(link);
    card.appendChild(urlLine);
    if (cfg.code) {
      var cLine = el("p", "cp-sp-code-line");
      cLine.appendChild(el("span", "", "رمز الدعوة: "));
      var bCode = el("strong", "cp-sp-code w-ltr-iso", cfg.code);
      bCode.setAttribute("dir", "ltr");
      cLine.appendChild(bCode);
      card.appendChild(cLine);
    }
    return card;
  };
  cardsGrid.appendChild(mkInviteCard({
    id: "sp-card-student",
    cls: "cp-sp-card--student",
    tag: "دعوة الطلاب وأولياء الأمور",
    title: "بطاقة دخول الطالب إلى اختبارات وتدريبات المدرسة",
    desc: "امسح رمز QR لفتح رابط دخول الطلاب المرفق بهذه الحقيبة.",
    pending: studentOnly ? "رابط الاختبار غير متاح في هذه النسخة. اطلب من معلمك بطاقة دخول محدّثة." : "احفظ الاختبار لإنشاء رابط دخول الطلاب ورمز QR الخاص به.",
    blocked: p.studentQrBlockedReason,
    url: stuUrl,
    code: String(p.studentCode || ""),
    qrAlt: "رمز QR لدعوة الطالب"
  }));
  if (!studentOnly) cardsGrid.appendChild(mkInviteCard({
    id: "sp-card-colleague",
    cls: "cp-sp-card--colleague",
    tag: "دعوة المعلمين والزملاء",
    title: "بطاقة انضمام الزميل إلى مساحة المدرسة",
    desc: "امسح رمز QR لفتح رابط مشاركة الزملاء المرفق بهذه الحقيبة.",
    pending: "احفظ الاختبار لإنشاء رابط مشاركة الزملاء ورمز QR الخاص به.",
    blocked: p.colleagueQrBlockedReason,
    url: colUrl,
    code: String(p.colleagueCode || ""),
    qrAlt: "رمز QR لدعوة الزميل"
  }));
  invPage.appendChild(cardsGrid);
  invPage.appendChild(el("footer", "cp-foot", "بطاقات وصول — منصة وِساع"));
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
  out.push(" * للمعلم فقط. يتضمن مفاتيح الإجابة. استخدم مشروعًا خاصًا وراجع المسودة في Drive.");
  out.push(" */");
  out.push("function createWisaaGoogleForm() {");
  out.push("  var form = FormApp.create(" + JSON.stringify(title) + ", false);");
  out.push("  if (!form.supportsAdvancedResponderPermissions()) throw new Error('تعذّر فحص حالة النشر.');");
  out.push("  form.setPublished(false);");
  out.push("  form.setAcceptingResponses(false);");
  out.push("  if (form.isPublished() !== false || form.isAcceptingResponses() !== false) throw new Error('تعذّر إثبات إغلاق المسودة.');");
  out.push("  form.setIsQuiz(true);");
  out.push("  form.setShuffleQuestions(false);");
  out.push("  form.setDescription(" + JSON.stringify(desc) + ");");
  out.push("  var skipped = [];");
  out.push("");

  var emitItem = function(q, idx, itemPts, varPfx) {
    var t = String((q && q.type) || "mcq");
    var stem = String((q && q.stem) || ("Question " + (idx + 1)));
    var pInt = Number(itemPts);
    if (!Number.isInteger(pInt) || pInt < 0) throw new Error(isLtr
      ? "Google Forms needs whole-number points. Keep fractional marks in Word/PDF, or explicitly redistribute marks before exporting."
      : "يتطلب Google Forms درجات صحيحة؛ احتفظ بالدرجات الكسرية في Word/PDF أو أعد توزيعها صراحةً قبل التصدير.");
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
      var helpParts = [];
      if (q.unit) helpParts.push((isLtr ? "Unit: " : "الوحدة: ") + q.unit);
      out.push("  var " + v + " = form.addTextItem();");
      out.push("  " + v + ".setTitle(" + JSON.stringify(stem) + ").setPoints(" + pInt + ").setRequired(true);");
      if (helpParts.length) out.push("  " + v + ".setHelpText(" + JSON.stringify(helpParts.join(" | ")) + ");");
      out.push("  // Teacher action: review and grade this text response privately in Google Forms.");
      return;
    }
    if (LONG_TYPES.indexOf(t) >= 0) {
      out.push("  var " + v + " = form.addParagraphTextItem();");
      out.push("  " + v + ".setTitle(" + JSON.stringify(stem) + ").setPoints(" + pInt + ").setRequired(true);");
      out.push("  // Teacher action: use the private answer key and rubric to grade this response.");
      return;
    }
    out.push("  skipped.push(" + JSON.stringify(v) + ");");
  };

  items.forEach(function(q, idx) { emitItem(q, idx, pts[idx], "q"); });
  out.push("");
  out.push("  if (form.isPublished() !== false || form.isAcceptingResponses() !== false) throw new Error('تعذّر إثبات إغلاق المسودة.');");
  out.push("  Logger.log('راجع مسودة الاختبار غير المنشورة في Drive.');");
  out.push("  if (skipped.length) Logger.log('Skipped unsupported items: ' + skipped.join(' | '));");
  out.push("  return { unpublished: true, acceptingResponses: false, skipped: skipped };");
  out.push("}");
  return out.join("\n");
}

window.WisaaPaper = {
  prepareWordMedia: prepareWordMedia,
  resolveHeaderOptions: function(o, sheet) { return resolveSaudiCtx(sheet || {}, o || {}, (o || {}).template || "exam"); },
  render: render,
  renderKey: renderKey,
  renderInPlaceKey: renderInPlaceKey,
  checkKeyDistributionBias: checkKeyDistributionBias,
  computeSpecTable: computeSpecTable,
  resolveTurnOverMarker: resolveTurnOverMarker,
  resolveSafePublicAudioUrl: resolveSafePublicAudioUrl,
  encodeQrMatrix: encodeQrMatrix,
  renderSchoolPortfolio: renderSchoolPortfolio,
  buildGoogleFormsAppsScript: buildGoogleFormsAppsScript,
  keyText: keyText,
  keyIndexes: keyIndexes,
  normalizeExamText: normalizeExamText,
  canonicalAnswerText: canonicalAnswerText,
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
