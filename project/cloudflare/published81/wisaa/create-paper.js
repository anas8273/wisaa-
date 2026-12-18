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
emerald: "#059669",
bw: "#111111"
};
var OPTION_TYPES = ["mcq", "true_false", "multi_select", "missing_letter", "harakat_practice"];
var MAP_TYPES = ["matching", "word_image_match", "image_labeling", "classification"];
var SEQ_TYPES = ["word_order", "sentence_order", "image_sequence"];
var LONG_TYPES = ["essay", "guided_writing", "rewrite"];
var SAFE_IMG_RE = /^(?:\/[A-Za-z0-9/_.-]+|data:image\/(?:png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+|https:\/\/[^\s"'<>]+)$/i;
var SAFE_LOGO_RE = /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/;
var S_GOV1 = "المملكة العربية السعودية", S_GOV2 = "";
var AR_EN_FORM = { "أ": "A", "ب": "B", "ج": "C", "د": "D", "هـ": "E", "و": "F" };
var EN_AR_FORM = { A: "أ", B: "ب", C: "ج", D: "د", E: "هـ", F: "و" };
var EN_TERM = { "الفصل الدراسي الأول": "First Term", "الفصل الأول": "First Term", "الفصل الدراسي الثاني": "Second Term", "الفصل الثاني": "Second Term" };
var EN_ROUND = { "الدور الأول": "First Session", "الدور الثاني": "Second Session" };
var EN_PERIOD = { "الأولى": "1st", "الثانية": "2nd", "الثالثة": "3rd" };
var EN_SUBJ = { "اللغة الإنجليزية": "English Language", "كفايات الإنجليزية (STEP)": "English (STEP)" };
var EN_GRADE = { "اختبار كفايات STEP": "STEP Proficiency" };
function toEnDigits(s) {
return String(s == null ? "" : s).replace(/[٠-٩]/g, function(d) {
return String(AR.indexOf(d));
});
}
function marksWord(v, isLtr) {
return isLtr ? v === 1 ? "Mark" : "Marks" : v === 1 ? "درجة" : v === 2 ? "درجتان" : v >= 3 && v <= 10 && Math.floor(v) === v ? "درجات" : "درجة";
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
return lat >= 6 && lat > ar * 1.4;
}
function isEnglishSheet(sheet) {
if (!sheet) return false;
var sub = String(sheet.subjectLabel || sheet.subject || "").toLowerCase();
if (/english|step|انجليز|إنجليز/.test(sub)) return true;
var items = Array.isArray(sheet.items) ? sheet.items : [];
var sample = items.slice(0, 5).map(function(q) {
return String(q && q.stem || "");
}).join(" ");
return isMostlyLatin(sample);
}
function hasMatrix(s) {
return /\[\s*\[[^\]]+\]\s*(?:,\s*\[[^\]]+\]\s*)+\]/.test(String(s || ""));
}
function optionLayoutKind(opts) {
var arr = opts.map(optText);
if (!arr.length) return "2col";
if (arr.some(function(s) {
return hasMatrix(s) || s.length > 38;
})) return "1col";
if (arr.length <= 4 && arr.every(function(s) {
return s.trim().length <= 12;
})) return "4col";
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
function digits(v, mode) {
var s = String(v);
if (mode === "auto") return s;
return mode === "en" ? s.replace(/[٠-٩]/g, function(d) {
return String(AR.indexOf(d));
}) : s.replace(/(\d)\.(\d)/g, "$1٫$2").replace(/\d/g, function(d) {
return AR[d];
});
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
function qFamily(q) {
var t = String(q && q.type || "mcq");
return t === "true_false" ? "tf" : t === "reading_comprehension" ? "reading" : MAP_TYPES.indexOf(t) >= 0 ? "match" : SEQ_TYPES.indexOf(t) >= 0 ? "order" : OPTION_TYPES.indexOf(t) >= 0 ? "mcq" : "written";
}
function groupExamSections(items, totalMarks, mode) {
var gs = [];
items.forEach(function(q, idx) {
var f = qFamily(q), l = gs[gs.length - 1];
if (l && l.family === f) l.items.push({ q, idx });
else gs.push({ family: f, items: [{ q, idx }] });
});
var tot = Number(totalMarks) || items.length || 0, intM = Math.floor(tot) === tot && tot >= gs.length && gs.length > 0, used = 0;
return gs.map(function(g, gi) {
var m = gi === gs.length - 1 ? Math.max(0, Math.round((tot - used) * 100) / 100) : intM ? Math.max(1, Math.min(tot - used - (gs.length - 1 - gi), Math.round(tot * g.items.length / items.length))) : Math.round(tot * g.items.length / items.length * 100) / 100;
used = Math.round((used + m) * 100) / 100;
var mt = SEC_META[g.family] || SEC_META.written;
return { family: g.family, items: g.items, secIdx: gi, ordAr: SEC_ORD_AR[gi] || digits(gi + 1, numMode(mode, false)), titleAr: mt[0], instAr: mt[1], titleEn: mt[2], instEn: mt[3], marks: m };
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
function resolveSaudiCtx(sheet, o, tpl) {
var hdr = o.header || o.hdr || "saudi", isSaudi = hdr === "saudi" || o.template === "saudi" || o.tpl === "saudi", min = isSaudi && o.ministry === true;
var s = function(v, d) {
return v !== void 0 ? String(v).trim() : d || "";
};
var rawLogo = typeof o.logoDataUrl === "string" ? o.logoDataUrl.trim() : "";
var logoDataUrl = isSaudi && rawLogo.length <= 22e4 && SAFE_LOGO_RE.test(rawLogo) ? rawLogo : "";
return {
isSaudi,
ministry: min,
border: isSaudi ? o.border !== false : Boolean(o.border),
sigTable: isSaudi ? o.sigTable !== void 0 ? Boolean(o.sigTable) : tpl === "exam" : false,
basmala: isSaudi ? o.basmala !== void 0 ? Boolean(o.basmala) : true : false,
mirror: o.mirror === "detailed" ? "detailed" : "compact",
logoDataUrl,
gov1: min ? s(o.gov1, S_GOV1) : "",
gov2: min ? s(o.gov2, S_GOV2) : "",
eduDir: isSaudi ? s(o.eduDir) : "",
eduOffice: isSaudi ? s(o.eduOffice) : "",
school: s(o.schoolName || o.school),
teacher: s(o.teacher),
principal: isSaudi ? s(o.principal) : "",
term: isSaudi ? s(o.term, sheet.termLabel || "الفصل الدراسي الأول") : "",
year: isSaudi ? s(o.year, "١٤٤٨ هـ") : "",
round: isSaudi ? s(o.round, "الدور الأول") : "",
day: isSaudi ? s(o.day) : "",
period: isSaudi ? o.period !== void 0 ? s(o.period) : tpl === "exam" ? "الأولى" : "" : "",
duration: isSaudi ? s(o.duration) || "٤٥ دقيقة" : "",
date: s(o.date),
subject: s(o.subject) || sheet.subjectLabel || "—",
grade: s(o.grade) || sheet.gradeLabel || "—"
};
}
function mkScoreFrac(val, nm) {
var sp = el("span", "cp-m-score");
sp.appendChild(el("span", "cp-m-blank"));
sp.appendChild(el("span", "", "/"));
sp.appendChild(el("b", "", digits(val, nm)));
return sp;
}
function buildSaudiCliche(ctx, cfg) {
var isLtr = !!cfg.isLtr, mode = cfg.mode, nm = numMode(mode, isLtr);
var wrap = el("div", "cp-saudi-cliche");
wrap.setAttribute("dir", isLtr ? "ltr" : "rtl");
var t1 = el("header", "cp-cliche-t1");
var org = el("div", "cp-sh-col cp-sh-org"), mid = el("div", "cp-sh-col cp-sh-m"), meta = el("div", "cp-sh-col cp-sh-meta-col");
var g1 = ctx.gov1 ? isLtr && ctx.gov1 === S_GOV1 ? "Kingdom of Saudi Arabia" : digits(ctx.gov1, mode) : "";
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
if (cfg.isKey) mid.appendChild(el("div", "cp-sh-subtag", isLtr ? "Answer Key — Teacher Copy" : "نموذج الإجابة"));
else if (cfg.tplTag) mid.appendChild(el("div", "cp-sh-subtag", cfg.tplTag));
var enT = EN_TERM[ctx.term] || ctx.term, enR = EN_ROUND[ctx.round] || ctx.round, enY = toEnDigits(ctx.year).replace(/هـ/g, "H").trim();
var termLine = isLtr ? enT + (enR ? " (" + enR + ")" : "") + (enY ? " — " + enY : "") : digits(ctx.term, mode) + (ctx.round ? " (" + digits(ctx.round, mode) + ")" : "");
if (termLine) mid.appendChild(el("div", "cp-sh-meta", termLine));
if (!isLtr && ctx.year) mid.appendChild(el("div", "cp-sh-meta", "العام الدراسي " + digits(ctx.year, mode)));
if (cfg.formBadge) mid.appendChild(el("div", "cp-sh-form", cfg.formBadge));
var enP = ctx.period ? EN_PERIOD[ctx.period] || ctx.period : "";
var enDur = toEnDigits(ctx.duration).replace(/دقائق|دقيقة/g, "min").replace(/ساعات|ساعة/g, "hr").trim();
var kvList = isLtr ? [["Subject:", EN_SUBJ[ctx.subject] || ctx.subject], ["Grade:", EN_GRADE[ctx.grade] || ctx.grade], ["Day:", ctx.day || "............"], ["Date:", ctx.date || "    /    / 1448 H", 1], enP ? ["Period:", enP] : null, ["Time:", enDur], [cfg.isKey ? "Questions:" : "Pages:", digits(cfg.isKey ? cfg.count : cfg.pages, nm)]] : [["المادة :", digits(ctx.subject, mode)], ["الصف :", digits(ctx.grade, mode)], ["اليوم :", ctx.day ? digits(ctx.day, mode) : "................"], ["التاريخ :", ctx.date ? digits(ctx.date, mode) : nm === "en" ? "    /    / 1448 H" : "    /    / ١٤٤٨ هـ", 1], ctx.period ? ["الفترة :", digits(ctx.period, mode)] : null, ["الزمن :", digits(ctx.duration, mode)], [cfg.isKey ? "عدد الأسئلة :" : "عدد الصفحات :", digits(cfg.isKey ? cfg.count : cfg.pages, nm)]];
kvList.forEach(function(row) {
if (!row) return;
var d = el("div", "cp-sh-kv" + (row[2] ? " cp-sh-date-kv" : ""));
d.appendChild(el("b", "", row[0]));
d.appendChild(el("span", "", row[1]));
meta.appendChild(d);
});
t1.appendChild(org);
t1.appendChild(mid);
t1.appendChild(meta);
wrap.appendChild(t1);
if (!cfg.isKey && cfg.showStudent) {
var t2 = el("div", "cp-cliche-t2");
(isLtr ? ["Student Name:", "Class:", "Seat No.:"] : ["اسم الطالب / الطالبة :", "الصف / الفصل :", "رقم الجلوس :"]).forEach(function(lbl) {
var cell = el("div", "cp-ss-cell");
cell.appendChild(el("b", "", lbl));
cell.appendChild(el("span", "cp-ss-fill"));
t2.appendChild(cell);
});
wrap.appendChild(t2);
}
if (!cfg.isKey && ctx.sigTable) {
var secs = Array.isArray(cfg.sections) && cfg.sections.length ? cfg.sections : [{ marks: cfg.total }];
if (ctx.mirror === "detailed") {
var dtbl = el("table", "cp-cliche-mirror cp-mirror--detailed"), dcg = el("colgroup"), dth = el("thead"), dtb = el("tbody");
["10%", "13%", "17%", "20%", "20%", "20%"].forEach(function(w) {
var c = el("col");
c.style.width = w;
dcg.appendChild(c);
});
var dh = isLtr ? ["Q", "Mark", "Digits", "Words", "Grader Name & Sig.", "Reviewer Name & Sig.", "Auditor Name & Sig.", "Total"] : ["السؤال", "الدرجة", "رقماً", "كتابةً", "اسم المصحح وتوقيعه", "اسم المراجع وتوقيعه", "اسم المدقق وتوقيعه", "المجموع"];
var hr1 = el("tr"), hr2 = el("tr");
var thQ = el("th", "", dh[0]);
thQ.rowSpan = 2;
var thM = el("th", "", dh[1]);
thM.colSpan = 2;
var thS1 = el("th", "", dh[4]);
thS1.rowSpan = 2;
var thS2 = el("th", "", dh[5]);
thS2.rowSpan = 2;
var thS3 = el("th", "", dh[6]);
thS3.rowSpan = 2;
hr1.appendChild(thQ);
hr1.appendChild(thM);
hr1.appendChild(thS1);
hr1.appendChild(thS2);
hr1.appendChild(thS3);
hr2.appendChild(el("th", "", dh[2]));
hr2.appendChild(el("th", "", dh[3]));
dth.appendChild(hr1);
dth.appendChild(hr2);
secs.forEach(function(sec, idx) {
var tr = el("tr"), tdL = el("td"), tdN = el("td");
tdL.appendChild(el("b", "", (isLtr ? "Q" : "س") + digits(idx + 1, nm)));
tdN.appendChild(mkScoreFrac(sec.marks, nm));
tr.appendChild(tdL);
tr.appendChild(tdN);
tr.appendChild(el("td", "", ""));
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
trTot.appendChild(tdTL);
trTot.appendChild(tdTN);
for (var k = 0; k < 4; k++) trTot.appendChild(el("td", "", ""));
dtb.appendChild(trTot);
dtbl.appendChild(dcg);
dtbl.appendChild(dth);
dtbl.appendChild(dtb);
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
["16%", "21%", "21%", "21%", "21%"].forEach(function(w) {
var c = el("col");
c.style.width = w;
ccg.appendChild(c);
});
var ch = isLtr ? ["Mark (Digits)", "Mark (Words)", "Grader Name & Sig.", "Reviewer Name & Sig.", "Auditor Name & Sig."] : ["الدرجة رقماً", "الدرجة كتابةً", "اسم المصحح وتوقيعه", "اسم المراجع وتوقيعه", "اسم المدقق وتوقيعه"];
var chr = el("tr");
ch.forEach(function(t) {
chr.appendChild(el("th", "", t));
});
cth.appendChild(chr);
var cwr = el("tr", "cp-mirror-write"), cw0 = el("td");
cw0.appendChild(mkScoreFrac(cfg.total, nm));
cwr.appendChild(cw0);
for (var j = 0; j < 4; j++) cwr.appendChild(el("td", "", ""));
ctb.appendChild(cwr);
ctbl.appendChild(ccg);
ctbl.appendChild(cth);
ctbl.appendChild(ctb);
wrap.appendChild(ctbl);
}
}
return wrap;
}
function estimateSaudiPages(items, sections, cfg) {
var mm = (cfg.sigTable ? cfg.mirror === "detailed" ? 86 + Math.max(0, sections.length - 1) * 7 : 74 + (sections.length > 1 ? 8 : 0) : 58) + Math.max(0, sections.length - 1) * 16 + 26;
items.forEach(function(q) {
if (q.passage) mm += 14 + Math.ceil(String(q.passage).length / 86) * 5.6;
var t = String(q && q.type || "mcq");
if (t === "true_false") {
mm += 14;
return;
}
mm += 9 + Math.floor(String(q && q.stem || "").length / 75) * 4.5 + (q && q.media && q.media.src ? 46 : 0);
var opts = Array.isArray(q && q.options) ? q.options : [];
if (OPTION_TYPES.indexOf(t) >= 0 && opts.length) {
var lay = optionLayoutKind(opts);
mm += lay === "4col" ? 11 : lay === "2col" ? 20 : opts.reduce(function(s, o) {
return s + 9 + Math.floor(optText(o).length / 75) * 4.5;
}, 2);
if (cfg.tpl === "worksheet") mm += 18;
else if (cfg.tpl === "booklet") mm += 26;
} else {
mm += 38;
}
});
return Math.max(1, Math.ceil(mm / 250));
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
tbl.appendChild(th);
tbl.appendChild(tb);
tbl.appendChild(tf);
paper.appendChild(tbl);
return cell;
}
function buildSaudiClosing(ctx, isLtr, isKey) {
var wrap = el("div", "cp-closing"), sigs = el("div", "cp-closing-sigs");
wrap.setAttribute("dir", isLtr ? "ltr" : "rtl");
if (!isKey) wrap.appendChild(el("div", "cp-closing-banner", isLtr ? "End of Questions — Best Wishes for Your Success" : "انتهت الأسئلة — مع تمنياتنا لكم بالتوفيق والنجاح"));
var pairs = isLtr ? [["Subject Teacher: ", ctx.teacher, "Signature: ........................"], [isKey ? "Reviewer / Principal: " : "School Principal: ", ctx.principal, "Signature / Stamp: ........................"]] : [["معلم/ة المادة: ", ctx.teacher, "التوقيع: ........................"], [isKey ? "المراجع / مدير/ة المدرسة: " : "مدير/ة المدرسة: ", ctx.principal, "التوقيع / الختم: ........................"]];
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
function appendMathNodes(parent, text, ltrPara) {
  if (window.WisaaMath && window.WisaaMath.appendMathNodes) {
    window.WisaaMath.appendMathNodes(parent, text, ltrPara);
  } else if (text != null && text !== "") {
    parent.appendChild(document.createTextNode(String(text)));
  }
}
function keyIndexes(q) {
var opts = Array.isArray(q.options) ? q.options : [];
if (!opts.length || q.answerKey === null || q.answerKey === void 0 || q.answerKey === "") return [];
var keys = Array.isArray(q.answerKey) ? q.answerKey : [q.answerKey];
var out = [];
keys.forEach(function(k) {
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
function keyText(q, mode, isLtr) {
var lets = isLtr ? LETTERS_EN : LETTERS_AR;
var idx = keyIndexes(q);
if (idx.length) return idx.map(function(i) {
return "(" + lets[i] + ") " + optText(q.options[i]);
}).join(isLtr ? ", " : "، ");
var k = q.answerKey;
if (q.type === "reading_comprehension" && Array.isArray(q.subQuestions) && q.subQuestions.length) {
return q.subQuestions.map(function(sq, si) {
var tag = (isLtr ? String.fromCharCode(97 + si) : LETTERS_AR[si] || digits(si + 1, mode || "ar")) + ") ";
return tag + keyText(sq, mode, isLtr);
}).join(" · ");
}
if (k === null || k === void 0 || k === "") return LONG_TYPES.indexOf(q.type) >= 0 ? "يُصحَّح بسلّم تقدير" : "—";
if (Array.isArray(k)) return k.map(String).join(" ← ");
if (typeof k === "object") return Object.keys(k).map(function(a) {
return a + " ← " + k[a];
}).join("، ");
return digits(String(k), mode || "ar");
}
function pointsFor(n, total) {
if (!n) return [];
var each = Math.round((Number(total) || n) / n * 100) / 100;
var arr = [];
for (var i = 0; i < n; i++) arr.push(each);
return arr;
}
function lines(count, cls) {
var w = el("div", "cp-lines" + (cls ? " " + cls : ""));
for (var i = 0; i < count; i++) w.appendChild(el("span", "cp-line"));
return w;
}
function field(label, value) {
var f = el("div", "cp-field");
f.appendChild(el("span", "cp-field-l", label + ":"));
f.appendChild(el("span", "cp-field-v", value || ""));
return f;
}
function buildOmrStrip(items, formLabel, isLtr, mode) {
var lets = isLtr ? LETTERS_EN : LETTERS_AR;
var aside = el("aside", "cp-omr-strip");
aside.setAttribute("aria-label", "ورقة تظليل مدمجة");
aside.appendChild(el("div", "cp-omr-h", (isLtr ? "Answer Strip" : "ورقة التظليل") + (formLabel ? " · " + formLabel : "")));
var tbl = el("table", "cp-omr-tbl");
var thead = el("thead");
var hr = el("tr");
hr.appendChild(el("th", "", isLtr ? "#" : "س"));
for (var c = 0; c < 4; c++) hr.appendChild(el("th", "", lets[c]));
thead.appendChild(hr);
tbl.appendChild(thead);
var tbody = el("tbody");
items.forEach(function(_, idx) {
var tr = el("tr");
tr.appendChild(el("td", "cp-omr-n", digits(idx + 1, numMode(mode, isLtr))));
for (var k = 0; k < 4; k++) {
var td = el("td");
td.appendChild(el("span", "cp-omr-b", lets[k]));
tr.appendChild(td);
}
tbody.appendChild(tr);
});
tbl.appendChild(tbody);
aside.appendChild(tbl);
return aside;
}
function renderQuestion(q, i, o) {
var mode = o.digits;
var isLtr = !!o.isLtr;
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
var tfCell = el("span", "cp-tf-cell");
tfCell.appendChild(el("span", "cp-tf-box"));
tfRow.appendChild(tfCell);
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
sOpts.forEach(function(sx, sj) {
var oli = el("li", "cp-opt");
oli.appendChild(el("span", "cp-opt-l", (sqLtr ? LETTERS_EN : LETTERS_AR)[sj] || digits(sj + 1, numMode(mode, sqLtr))));
var sSp = el("span", "cp-opt-t");
appendMathNodes(sSp, digits(optText(sx), mode), sqLtr || isMostlyLatin(optText(sx)));
oli.appendChild(sSp);
sGrid.appendChild(oli);
});
sli.appendChild(sGrid);
} else {
sli.appendChild(lines(2, "cp-lines--short"));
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
opts.forEach(function(x, j) {
var li = el("li", "cp-opt");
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
var right = Array.isArray(q.matchRight) ? q.matchRight.slice() : k ? Object.keys(k).map(function(a) {
return String(k[a]);
}) : [];
if (!Array.isArray(q.matchRight) && right.length > 1) right = detShuffle(right, (q.id || "") + "|" + (q.stem || ""));
var table = el("div", "cp-match");
var colA = el("ol", "cp-match-col");
left.forEach(function(a, j) {
var li = el("li");
li.appendChild(el("b", "", digits(j + 1, numMode(mode, qLtr)) + ") "));
appendMathNodes(li, digits(a, mode), qLtr || isMostlyLatin(a));
li.appendChild(document.createTextNode("  ( ___ )"));
colA.appendChild(li);
});
var colB = el("ol", "cp-match-col");
right.forEach(function(b, j) {
var li = el("li");
li.appendChild(el("b", "", (lets[j] || j + 1) + ") "));
appendMathNodes(li, digits(b, mode), qLtr || isMostlyLatin(b));
colB.appendChild(li);
});
table.appendChild(colA);
table.appendChild(colB);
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
box.appendChild(lines(2));
} else if (t === "numeric") {
var numBox = el("div", "cp-ans-box");
numBox.appendChild(el("span", "", qLtr ? "Answer:" : "الإجابة:"));
numBox.appendChild(el("span", "cp-ans-box-line"));
if (q.unit) numBox.appendChild(el("span", "", q.unit));
box.appendChild(numBox);
} else if (t === "fill_blank") {
box.appendChild(lines(1, "cp-lines--short"));
} else if (o.isSaudi) {
box.classList.add("cp-q--written");
box.appendChild(lines(LONG_TYPES.indexOf(t) >= 0 ? 5 : t === "short_answer" ? 3 : 2, "cp-lines--saudi"));
} else if (LONG_TYPES.indexOf(t) >= 0) {
box.appendChild(lines(5));
} else if (t === "true_false") {
var tf = el("div", "cp-tf");
tf.appendChild(el("span", "cp-tf-b", qLtr ? "(   ) True" : "(   ) صواب"));
tf.appendChild(el("span", "cp-tf-b", qLtr ? "(   ) False" : "(   ) خطأ"));
box.appendChild(tf);
} else {
box.appendChild(lines(t === "short_answer" ? 3 : 2, "cp-lines--short"));
}
return box;
}
function render(sheet, opts) {
var o = opts || {};
var mode = normMode(o.digits);
o.digits = mode;
var items = Array.isArray(sheet.items) ? sheet.items : [];
var isLtr = isEnglishSheet(sheet);
var tpl = o.template || o.tpl || sheet.template || "exam";
if (tpl !== "worksheet" && tpl !== "booklet") tpl = "exam";
var ctx = resolveSaudiCtx(sheet, o, tpl);
var gradesOn = o.gradeTable !== void 0 ? Boolean(o.gradeTable) : o.grades !== void 0 ? Boolean(o.grades) : true;
var studentOn = o.studentInfo !== void 0 ? o.studentInfo !== false : o.student !== false;
var cleanForm = cleanFormLabel(sheet.formLabel, isLtr);
var formBadge = saudiFormText(sheet.formLabel, isLtr, o);
var tplTag = tpl === "worksheet" ? isLtr ? "Worksheet" : "ورقة عمل" : tpl === "booklet" ? isLtr ? "Practice Booklet" : "كتيّب تدريبي" : "";
var total = Number(o.total) || items.length;
var sections = groupExamSections(items, total, mode, isLtr);
var pages = ctx.isSaudi ? estimateSaudiPages(items, sections, { sigTable: ctx.sigTable, mirror: ctx.mirror, tpl }) : Math.max(1, Math.ceil(items.length / 8));
var paperCls = "cp-paper cp-paper--" + tpl + (o.color === "bw" ? " cp-paper--bw" : "") + (ctx.isSaudi ? " cp-paper--saudi" + (isLtr ? " cp-paper--saudi-en" : "") + (pages > 1 ? " cp-paper--saudi-multi" : "") : "") + (ctx.border ? " cp-paper--border" : "");
var paper = el("article", paperCls);
paper.style.setProperty("--cp-accent", COLORS[o.color] || COLORS.teal);
if (o.font && (o.font === "majalla" || o.font === "traditional" || o.font === "arial")) paper.setAttribute("data-exam-font", o.font);
if (ctx.border) {
var frame = el("div", "cp-page-frame");
frame.setAttribute("aria-hidden", "true");
paper.appendChild(frame);
}
var target = mountTarget(paper, ctx.border);
if (ctx.isSaudi) {
target.appendChild(buildSaudiCliche(ctx, { title: sheet.title || "ورقة أسئلة", formBadge, tplTag, isKey: false, isLtr, showStudent: studentOn, sections, count: items.length, pages, total, mode }));
} else {
var head = el("header", "cp-head");
if (o.header === "full" || o.hdr === "full") {
var grid = el("div", "cp-head-grid");
var r = el("div", "cp-head-col");
r.appendChild(el("strong", "cp-head-k", o.schoolName || o.school || (isLtr ? "School / Organization: .................." : "المدرسة / الجهة: ..................")));
r.appendChild(el("span", "", sheet.termLabel || (isLtr ? "Academic Term: .................." : "الفصل الدراسي: ..................")));
r.appendChild(buildMonoBrandEl());
var m = el("div", "cp-head-col cp-head-mid");
m.appendChild(el("h2", "cp-title", sheet.title || (isLtr ? "Exam Sheet" : "ورقة أسئلة")));
if (cleanForm) m.appendChild(el("span", "cp-form", cleanForm));
var l = el("div", "cp-head-col");
l.appendChild(field(isLtr ? "Subject" : "المادة", o.subject || sheet.subjectLabel || ""));
l.appendChild(field(isLtr ? "Grade" : "الصف", o.grade || sheet.gradeLabel || ""));
l.appendChild(field(isLtr ? "Teacher" : "المعلم/ة", o.teacher || ""));
l.appendChild(field(isLtr ? "Date" : "التاريخ", o.date ? digits(o.date, mode) : ""));
grid.appendChild(r);
grid.appendChild(m);
grid.appendChild(l);
head.appendChild(grid);
} else {
var topRow = el("div", "cp-head-top");
var tWrap = el("div", "cp-head-title");
tWrap.appendChild(el("h2", "cp-title", sheet.title || "ورقة أسئلة"));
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
st.appendChild(field(isLtr ? "Student Name" : "اسم الطالب/ة", ""));
st.appendChild(field(isLtr ? "Class" : "الفصل", ""));
target.appendChild(st);
}
var pts = pointsFor(items.length, total);
if (!ctx.isSaudi && gradesOn && tpl === "exam") {
var tb = el("table", "cp-grade");
var tr1 = el("tr");
var tr2 = el("tr");
(isLtr ? [["Total Marks", digits(total, numMode(mode, true))], ["Earned", ""], ["Grader", ""], ["Signature", ""]] : [["الدرجة الكلية", digits(total, numMode(mode, false))], ["الدرجة المستحقة", ""], ["اسم المصحح", ""], ["التوقيع", ""]]).forEach(function(c) {
tr1.appendChild(el("th", "", c[0]));
tr2.appendChild(el("td", "", c[1]));
});
tb.appendChild(tr1);
tb.appendChild(tr2);
target.appendChild(tb);
}
var bodyContent;
if (ctx.isSaudi) {
bodyContent = el("div", "cp-saudi-body");
var nm = numMode(mode, isLtr);
sections.forEach(function(sec) {
var ban = el("div", "cp-sec-banner");
if (isLtr) ban.setAttribute("dir", "ltr");
var r1 = el("div", "cp-sec-r1");
r1.appendChild(el("strong", "", isLtr ? "Question " + digits(sec.secIdx + 1, nm) + ": " + sec.titleEn : "السؤال " + sec.ordAr + " : " + sec.titleAr));
var earnSp = el("span", "cp-sec-earned");
earnSp.appendChild(el("span", "cp-sec-earn-lbl", isLtr ? "Score" : "الدرجة"));
r1.appendChild(earnSp);
r1.appendChild(el("span", "cp-sec-max", digits(sec.marks, nm) + " " + marksWord(sec.marks, isLtr)));
ban.appendChild(r1);
ban.appendChild(el("div", "cp-sec-r2", isLtr ? sec.instEn : sec.instAr));
bodyContent.appendChild(ban);
var ol = el("ol", "cp-qs" + (isLtr ? " cp-ltr" : ""));
if (isLtr) ol.setAttribute("dir", "ltr");
sec.items.forEach(function(entry) {
var node = renderQuestion(entry.q, entry.idx, { digits: mode, points: pts, showPoints: false, isLtr, template: tpl, isSaudi: true });
if (typeof o.decorate === "function") o.decorate(node, entry.q, entry.idx);
ol.appendChild(node);
});
bodyContent.appendChild(ol);
});
} else {
var instrText = tpl === "worksheet" ? isLtr ? "Show your working clearly in the space provided below each item:" : "اقرأ كل سؤال بعناية واستخدم المساحة المخصصة للحل والتفكير:" : tpl === "booklet" ? isLtr ? "Practice Booklet — Complete each exercise step by step:" : "كتيّب تدريبي — أجب عن الأنشطة التالية بالخطوات ثم راجع بطاقة التحقق الذاتي:" : isLtr ? "Directions: Answer the following questions carefully:" : "أجب عن الأسئلة التالية:";
var instr = el("p", "cp-instr", instrText);
if (isLtr) instr.setAttribute("dir", "ltr");
target.appendChild(instr);
bodyContent = el("ol", "cp-qs" + (isLtr ? " cp-ltr" : ""));
if (isLtr) bodyContent.setAttribute("dir", "ltr");
items.forEach(function(q, i) {
var node = renderQuestion(q, i, { digits: mode, points: pts, showPoints: !!(gradesOn && tpl === "exam"), isLtr, template: tpl, isSaudi: false });
if (typeof o.decorate === "function") o.decorate(node, q, i);
bodyContent.appendChild(node);
});
}
if (o.omr || sheet.omr) {
var cols = el("div", "cp-body-cols cp-body-cols--omr");
cols.appendChild(bodyContent);
cols.appendChild(buildOmrStrip(items, cleanForm, isLtr, mode));
target.appendChild(cols);
} else {
target.appendChild(bodyContent);
}
if (tpl === "booklet") {
var chk = el("table", "cp-grade cp-booklet-check");
var cr1 = el("tr");
var cr2 = el("tr");
(isLtr ? ["Self-Check", "Solved Alone", "Needs Review", "Teacher Note"] : ["بطاقة التحقق الذاتي", "أنجزته بمفردي", "أحتاج مراجعة", "ملاحظة المعلم"]).forEach(function(h) {
cr1.appendChild(el("th", "", h));
});
(isLtr ? ["Mastery Level", "☐ Yes · ☐ Partially", "☐ Yes · ☐ No", ""] : ["مستوى الإتقان", "☐ نعم · ☐ جزئيًا", "☐ نعم · ☐ لا", ""]).forEach(function(v) {
cr2.appendChild(el("td", "", v));
});
chk.appendChild(cr1);
chk.appendChild(cr2);
target.appendChild(chk);
}
if (!items.length) target.appendChild(el("p", "cp-empty", "لا توجد أسئلة مختارة للطباعة."));
if (ctx.isSaudi) {
target.appendChild(buildSaudiClosing(ctx, isLtr, false));
target.appendChild(el("footer", "cp-foot", isLtr ? "Prepared via Wisaa Platform — For Internal School Use" : "أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي"));
} else {
target.appendChild(el("footer", "cp-foot", isLtr ? "End of Questions · Prepared via Wisaa Platform — For Internal School Use" : "انتهت الأسئلة — بالتوفيق · أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي"));
}
return paper;
}
function renderKey(sheet, opts) {
var o = opts || {};
var mode = normMode(o.digits);
var items = Array.isArray(sheet.items) ? sheet.items : [];
var isLtr = isEnglishSheet(sheet);
var tpl = o.template || o.tpl || sheet.template || "exam";
if (tpl !== "worksheet" && tpl !== "booklet") tpl = "exam";
var ctx = resolveSaudiCtx(sheet, o, tpl);
var showExplain = o.showExplain !== void 0 ? Boolean(o.showExplain) : Boolean(o.explain);
var cleanForm = cleanFormLabel(sheet.formLabel, isLtr);
var formBadge = saudiFormText(sheet.formLabel, isLtr, o);
var paperCls = "cp-paper cp-paper--key" + (o.color === "bw" ? " cp-paper--bw" : "") + (ctx.isSaudi ? " cp-paper--saudi" + (isLtr ? " cp-paper--saudi-en" : "") : "") + (ctx.border ? " cp-paper--border" : "");
var paper = el("article", paperCls);
paper.style.setProperty("--cp-accent", COLORS[o.color] || COLORS.teal);
if (o.font && (o.font === "majalla" || o.font === "traditional" || o.font === "arial")) paper.setAttribute("data-exam-font", o.font);
if (ctx.border) {
var frame = el("div", "cp-page-frame");
frame.setAttribute("aria-hidden", "true");
paper.appendChild(frame);
}
var target = mountTarget(paper, ctx.border);
var total = Number(o.total) || items.length;
if (ctx.isSaudi) {
target.appendChild(buildSaudiCliche(ctx, { title: sheet.title || "ورقة أسئلة", formBadge, tplTag: "", isKey: true, isLtr, showStudent: false, sections: [], count: items.length, pages: 1, total, mode }));
var strip = el("div", "cp-key-strip");
if (isLtr) strip.setAttribute("dir", "ltr");
var lets = isLtr ? LETTERS_EN : LETTERS_AR;
items.forEach(function(q, i) {
var kis = keyIndexes(q);
var shortAns = kis.length ? kis.map(function(k) {
return lets[k] || String(k + 1);
}).join("،") : keyText(q, mode, isLtr).slice(0, 14);
strip.appendChild(el("span", "", digits(i + 1, numMode(mode, isLtr)) + "-" + shortAns));
});
target.appendChild(strip);
var ktbl = el("table", "cp-key-table");
var kth = el("thead");
var khr = el("tr");
khr.appendChild(el("th", "", isLtr ? "Q." : "السؤال"));
khr.appendChild(el("th", "", isLtr ? "Correct Answer" : "الإجابة الصحيحة"));
if (showExplain) khr.appendChild(el("th", "", isLtr ? "Explanation" : "الشرح"));
kth.appendChild(khr);
ktbl.appendChild(kth);
var ktb = el("tbody");
items.forEach(function(q, i) {
var tr = el("tr");
tr.appendChild(el("td", "cp-kt-n", digits(i + 1, numMode(mode, isLtr))));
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
target.appendChild(buildSaudiClosing(ctx, isLtr, true));
target.appendChild(el("footer", "cp-foot", "نموذج إجابة خاص بالمعلم — أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي"));
return paper;
}
var head = el("header", "cp-head");
var topRow = el("div", "cp-head-top");
var tWrap = el("div", "cp-head-title");
tWrap.appendChild(el("h2", "cp-title", "مفتاح الإجابة — " + (sheet.title || "")));
if (cleanForm) tWrap.appendChild(el("span", "cp-form", cleanForm));
topRow.appendChild(tWrap);
topRow.appendChild(buildMonoBrandEl());
head.appendChild(topRow);
paper.appendChild(head);
var list = el("ol", "cp-key");
items.forEach(function(q, i) {
var li = el("li", "cp-key-row");
li.appendChild(el("span", "cp-q-num", digits(i + 1, numMode(mode, isLtr))));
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
paper.appendChild(el("footer", "cp-foot", "مفتاح إجابة خاص بالمعلم — أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي"));
return paper;
}
window.WisaaPaper = { render, renderKey, keyText, keyIndexes, digits, numMode, appendMathNodes, LETTERS: LETTERS_AR, COLORS, optText, pointsFor };
})();
