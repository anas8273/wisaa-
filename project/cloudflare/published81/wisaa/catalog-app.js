(function() {
"use strict";
const page = document.body.dataset.wisaaPage || "";
const $ = (id) => document.getElementById(id);
const AR = (n) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);
const el = (tag, cls, text) => {
const n = document.createElement(tag);
if (cls) n.className = cls;
if (text !== void 0 && text !== null) n.textContent = text;
return n;
};
const nM = (n) => n === 0 ? "لا نماذج" : n === 1 ? "نموذج واحد" : n === 2 ? "نموذجان" : n % 100 >= 3 && n % 100 <= 10 ? AR(n) + " نماذج" : AR(n) + " نموذجًا";
const nQ = (n) => {
const x = Number(n) || 0, r = x % 100;
if (x === 0) return "٠ أسئلة";
if (x === 1) return "سؤال واحد";
if (x === 2) return "سؤالان";
if (r >= 3 && r <= 10) return AR(x) + " أسئلة";
if (r >= 11 && r <= 99) return AR(x) + " سؤالًا";
return AR(x) + " سؤال";
};
const norm = (s) => String(s || "").toLowerCase().replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "").replace(/[أإآٱ]/g, "ا").replace(/[ىئئی]/g, "ي").replace(/ة/g, "ه").replace(/ؤ/g, "و").replace(/ک/g, "ك").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
const SYN_TOKEN = { "1": "اول ابتدايي", "2": "ثاني ابتدايي", "3": "ثالث ابتدايي", "4": "رابع ابتدايي", "5": "خامس ابتدايي", "6": "سادس ابتدايي", "7": "اول متوسط", "8": "ثاني متوسط", "9": "ثالث متوسط", "10": "اول ثانوي", "11": "ثاني ثانوي", "12": "ثالث ثانوي", "انقليزي": "انجليزي", "انكليزي": "انجليزي", "انقليزيه": "انجليزي", "انجليزيه": "انجليزي", "رياضايت": "رياضيات", "ف1": "اولي", "ف2": "ثانيه" };
const ORD_DIGIT = { "1": "اول", "2": "ثاني", "3": "ثالث", "4": "رابع", "5": "خامس", "6": "سادس" };
const PURE_STOP = new Set(["في", "من", "الي", "علي", "عن", "مع", "او", "و", "هل", "ما", "هذا", "هذه", "الصف", "صف", "ماده", "اسيله", "سوال", "الاسيله"]);
const SOFT_STOP = new Set(["اختبار", "اختبارات", "نموذج", "نماذج", "تدريب", "تدريبات", "ورقه", "اوراق"]);
const stripArPrefix = (t) => {
if (t.length >= 6 && /^(?:وال|بال|فال|كال)/.test(t)) return t.slice(3);
if (t.length >= 5 && t.startsWith("لل")) return t.slice(2);
if (t.length >= 4 && t.startsWith("ال")) return t.slice(2);
return t;
};
const matchTokensIn = (hay, rawQ) => {
const q = norm(rawQ);
if (!q) return true;
const rawToks = q.split(" ").filter(Boolean);
const nonPure = rawToks.filter((t) => !PURE_STOP.has(t));
const specific = nonPure.filter((t) => !SOFT_STOP.has(t));
const chosen = specific.length ? specific : (nonPure.length ? nonPure : rawToks);
const hasStageTok = chosen.some((rawT) => /^(?:متوسط|متوسطه|ثانوي|ثانويه|ابتدايي|ابتداييه)$/.test(stripArPrefix(rawT)));
const toks = [];
for (const rawT of chosen) {
const st = stripArPrefix(rawT);
const mapped = (hasStageTok && ORD_DIGIT[rawT]) || SYN_TOKEN[rawT] || SYN_TOKEN[st] || rawT;
for (const part of mapped.split(" ")) if (part) toks.push(part);
}
const hayN = norm(hay);
const hayArr = hayN.split(" ").filter(Boolean);
const words = new Set(hayArr);
const stems = new Set(hayArr.map(stripArPrefix));
return toks.every((t) => {
const stem = stripArPrefix(t);
if (words.has(t) || words.has(stem) || stems.has(stem) || stems.has(t)) return true;
if (stem.length <= 3) return false;
return hayN.includes(stem) || hayN.includes(t);
});
};
const LS = {
get(k, d) {
try {
const v = JSON.parse(localStorage.getItem(k) || "null");
return v === null ? d : v;
} catch (e) {
return d;
}
},
set(k, v) {
try {
localStorage.setItem(k, JSON.stringify(v));
} catch (e) {
}
}
};
const LIB_KEY = "wisaa_library_v1";
const SAVED_KEY = "wisaa_saved_v1";
function ensureLib() {
const lib = LS.get(LIB_KEY, {});
if (!lib.guest) {
lib.guest = "زائر-" + String(Math.floor(1e3 + Math.random() * 9e3));
}
lib.tests = Number(lib.tests) || 0;
lib.best = Number(lib.best) || 0;
lib.xp = Number(lib.xp) || 0;
lib.streak = Number(lib.streak) || 0;
if (!Array.isArray(lib.history)) lib.history = [];
LS.set(LIB_KEY, lib);
return lib;
}
const fmtDate = (ts) => {
try {
return new Date(ts).toLocaleDateString("ar", { year: "numeric", month: "long", day: "numeric" });
} catch (e) {
return "";
}
};
const SUB_CLASS = { math: "math", reading: "reading", science: "science", english: "english" };
const KIND_AR = { form: "نموذج", collection: "تجميعة", lesson: "درس" };
const SCOPE_KEY = "wisaa_scope";
function selectedSchool() {
try {
return localStorage.getItem(SCOPE_KEY) || "";
} catch (e) {
return "";
}
}
async function getJson(url, opts) {
const headers = { Accept: "application/json" };
if (opts && opts.scoped) {
const sel = selectedSchool();
if (sel) headers["X-Wisaa-School"] = sel;
}
try {
const r = await fetch(url, { credentials: "same-origin", headers });
return { ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) };
} catch (e) {
return { ok: false, status: 0, data: {} };
}
}
async function me() {
if (typeof window !== "undefined" && window.__WISAA_SESSION_PROMISE__) {
const d = await window.__WISAA_SESSION_PROMISE__;
return d && d.signedIn ? d : null;
}
const p = getJson("/api/wisaa/catalog/session").then((r) => (r.ok && r.data ? r.data : null));
if (typeof window !== "undefined") window.__WISAA_SESSION_PROMISE__ = p;
const d = await p;
return d && d.signedIn ? d : null;
}
const loginHref = () => "/wisaa/login?next=" + encodeURIComponent(location.pathname + location.search);
function fillSignInBox(box, text) {
box.hidden = false;
box.className = "wc-alert wc-alert--warn";
const span = el("span", "", text + " ");
const a = el("a", "wc-signin-link", "سجّل الدخول كمعلم");
a.href = loginHref();
span.append(a);
box.replaceChildren(span);
return box;
}
function signInBox(text) {
return fillSignInBox(el("div"), text);
}
function setMsg(box, tone, text, link) {
box.hidden = false;
box.className = "wc-alert" + (tone ? " wc-alert--" + tone : "");
const span = el("span", "", text);
if (link) {
const a = el("a", "", link[1]);
a.href = link[0];
span.append(" ", a);
}
box.replaceChildren(span);
}
let csrfCache;
async function csrfToken() {
if (csrfCache) return csrfCache;
try {
const r = await fetch("/api/classroom/me", { credentials: "same-origin", headers: { Accept: "application/json" } });
const tok = r.ok ? (await r.json().catch(() => ({}))).csrf || null : null;
if (tok) csrfCache = tok;
return tok;
} catch (e) {
return null;
}
}
async function copyToLibrary(id, btn, msgEl, retried) {
if (btn.disabled && !retried) return;
btn.disabled = true;
setMsg(msgEl, "", "جارٍ النسخ إلى مكتبتك…");
try {
const t = await me();
if (!t) {
fillSignInBox(msgEl, "النسخ إلى مكتبتك يحتاج حساب معلم.");
return;
}
const csrf = await csrfToken();
const headers = { "Content-Type": "application/json", Accept: "application/json" };
if (csrf) headers["X-CSRF-Token"] = csrf;
const sel = selectedSchool();
if (sel) headers["X-Wisaa-School"] = sel;
const r = await fetch("/api/wisaa/library/" + encodeURIComponent(id) + "/copy", { method: "POST", credentials: "same-origin", headers, body: "{}" });
const d = await r.json().catch(() => ({}));
if (r.status === 403 && !retried && sel && d.error === "school_access_required") {
try {
localStorage.removeItem(SCOPE_KEY);
} catch (e) {
}
return await copyToLibrary(id, btn, msgEl, true);
}
if (r.status === 403 && !retried && d.error === "csrf_rejected") {
csrfCache = void 0;
return await copyToLibrary(id, btn, msgEl, true);
}
if (r.status === 401) {
csrfCache = void 0;
fillSignInBox(msgEl, "النسخ إلى مكتبتك يحتاج حساب معلم.");
} else if (r.ok) {
setMsg(msgEl, "ok", "نُسخ إلى مكتبتك كنسخة خاصة مستقلة ✓", ["/wisaa/teacher-tools#lib-card", "افتح مكتبتي والتجميعات"]);
btn.textContent = "نُسخ ✓";
} else setMsg(msgEl, "warn", d.messageAr || "تعذّر النسخ. أعد تحميل الصفحة ثم حاول مرة أخرى.");
} catch (e) {
setMsg(msgEl, "warn", "تعذّر الاتصال. تحقق من الشبكة ثم أعد المحاولة.");
} finally {
if (!retried) btn.disabled = false;
}
}
async function download(url, msgEl, fallbackName, triggerBtn) {
if (triggerBtn && triggerBtn.disabled) return false;
if (triggerBtn) triggerBtn.disabled = true;
msgEl.hidden = false;
msgEl.className = "wc-alert";
msgEl.replaceChildren(el("span", "", "جارٍ تجهيز الملف…"));
try {
const r = await fetch(url, { credentials: "same-origin" });
if (r.status === 401 || r.status === 403) {
const d = await r.json().catch(() => ({}));
fillSignInBox(msgEl, d.messageAr || d.message || "هذا الملف متاح للمعلم بعد تسجيل الدخول فقط.");
return false;
}
if (!r.ok) {
const d = await r.json().catch(() => ({}));
msgEl.className = "wc-alert wc-alert--warn";
msgEl.replaceChildren(el("span", "", d.messageAr || "تعذّر تجهيز الملف. حاول مرة أخرى."));
return false;
}
const blob = await r.blob();
const cd = r.headers.get("Content-Disposition") || "";
const name = (/filename="([^"]+)"/.exec(cd) || [])[1] || fallbackName;
const a = el("a");
a.href = URL.createObjectURL(blob);
a.download = name;
document.body.append(a);
a.click();
setTimeout(() => {
URL.revokeObjectURL(a.href);
a.remove();
}, 1500);
msgEl.className = "wc-alert wc-alert--ok";
msgEl.replaceChildren(el("span", "", "تم تنزيل الملف: " + name));
return true;
} catch (e) {
msgEl.className = "wc-alert wc-alert--warn";
msgEl.replaceChildren(el("span", "", "تعذّر الاتصال. تحقق من الشبكة ثم أعد المحاولة."));
return false;
} finally {
if (triggerBtn) triggerBtn.disabled = false;
}
}
const clipS = (s, n) => {
const t = String(s || "").replace(/\s+/g, " ").trim();
return t.length > n ? t.slice(0, n - 1) + "…" : t;
};
function isEnStr(s) {
const t = String(s || "");
const lat = (t.match(/[A-Za-z]/g) || []).length;
const ar = (t.match(/[\u0600-\u06FF]/g) || []).length;
return lat > ar * 2 && lat > 6;
}
function paperThumb(stem, meta) {
const info = meta || {};
const ltr = isEnStr(stem || info.title || info.subject) || /إنجليز|انجليز|STEP|english/i.test(String(info.subject || "") + " " + String(info.title || ""));
const p = el("div", "wisaa-mthumb-paper wc-mini wc-a4-mini");
p.setAttribute("aria-hidden", "true");
const hdr = el("div", "wc-mini-hdr");
hdr.append(
el("span", "wc-mini-gov", clipS(info.examType || (ltr ? "Exam Sheet" : "ورقة اختبار"), 16)),
el("span", "wc-mini-pill", clipS(info.subject || (ltr ? "Practice" : "تدريبي"), 16)),
el("span", "wc-mini-grd", clipS(info.grade || (ltr ? "A4" : "ورقة A4"), 16))
);
const q = el("div", "wc-mini-q");
if (ltr) q.dir = "ltr";
q.append(el("span", "wc-mini-qn", ltr ? "1" : "١"), el("b", "wc-mini-stem", clipS(stem || info.title || (ltr ? "Ready A4 exam model" : "نموذج اختبار جاهز للطباعة والحل"), 74)));
const metaStrip = el("div", "wc-mini-meta-strip");
const chips = [
info.count ? nQ(info.count) : "",
info.pages ? nPages(info.pages) : "",
info.unit ? clipS(info.unit, 20) : (ltr ? "Printable A4" : "جاهز للطباعة والحل")
].filter(Boolean);
chips.slice(0, 3).forEach((c) => metaStrip.append(el("span", "wc-mini-chip", c)));
p.append(hdr, q, metaStrip);
return p;
}
const nPages = (n) => n === 1 ? "صفحة واحدة" : n === 2 ? "صفحتان" : n <= 10 ? AR(n) + " صفحات" : AR(n) + " صفحة";
function savedCard(s) {
const a = el("a", "wisaa-mcard wc-mcard wisaa-sub-" + (SUB_CLASS[s.subject] || "other"));
a.href = "/wisaa/model/" + encodeURIComponent(s.id);
const th = el("div", "wisaa-mthumb");
th.append(el("span", "wisaa-mbadge wisaa-mbadge--count", nQ(Number(s.count) || 0)), paperThumb("", { title: s.title, subject: s.subjectAr, grade: s.grade }));
if (Number(s.count) > 0) th.append(el("span", "wisaa-mbadge wc-mbadge-pages", nPages(Math.ceil(Number(s.count) / 8))));
const body = el("div", "wisaa-mbody");
body.append(el("strong", "", s.title));
const tags = el("div", "wisaa-mtags");
[s.grade, s.subjectAr].filter(Boolean).forEach((t) => tags.append(el("span", "", t)));
body.append(tags, el("span", "wisaa-mmeta", "حُفظ في " + fmtDate(s.at)));
a.append(th, body);
return a;
}
function communityCard(it) {
const card = el("article", "wisaa-mcard wc-mcard wc-ccard wisaa-sub-" + (SUB_CLASS[it.subjectId] || "other"));
card.dataset.id = it.id;
const a = el("a", "wc-ccard-link");
a.href = it.href || "/wisaa/community";
const th = el("div", "wisaa-mthumb");
const shown = Number(it.questionCount) || 0;
th.append(el("span", "wisaa-mbadge wisaa-mbadge--count", shown ? nQ(shown) : it.childCount ? AR(it.childCount) + " عناصر" : KIND_AR[it.kind] || "مورد"));
if (it.createdAt && Date.now() - it.createdAt < 7 * 864e5) th.append(el("span", "wisaa-mbadge wisaa-mbadge--tag", "جديد"));
th.append(paperThumb(it.firstStem || "", { title: it.title, subject: it.subject, grade: it.grade, unit: it.playableCount ? "أسئلة متاحة للتدريب" : "مورد في المكتبة" }), el("span", "wc-ccard-kind", KIND_AR[it.kind] || "مورد"));
if (it.playableCount) th.append(el("span", "wisaa-mbadge wc-mbadge-pages", nPages(Math.ceil(it.playableCount / 8))));
const body = el("div", "wisaa-mbody");
body.append(el("strong", "", it.title));
const tags = el("div", "wisaa-mtags");
[it.grade, it.subject].filter(Boolean).forEach((t) => tags.append(el("span", "", t)));
body.append(tags);
body.append(el("span", "wisaa-mmeta", nQ(shown) + " في الأصل · " + nQ(Number(it.playableCount) || 0) + " متاحة للتدريب"));
if (it.description) body.append(el("span", "wisaa-mmeta", it.description));
const meta = el("span", "wisaa-mmeta");
meta.append("نشره معلم في مجتمع وِساع · نُسخ ", el("b", "", AR(it.copies || 0)), " " + ((it.copies || 0) === 1 ? "مرة" : "مرات") + (it.createdAt ? " · " + fmtDate(it.createdAt) : ""));
body.append(meta);
a.append(th, body);
a.title = it.href ? (it.playableCount ? "افتح التفاصيل وأسئلة التدريب المتاحة" : "افتح تفاصيل المورد وحالة أسئلته") : "افتح تجميعات المجتمع";
const foot = el("div", "wc-ccard-actions");
const btn = el("button", "wisaa-btn wisaa-btn-secondary wc-copy-btn", "انسخ إلى مكتبتي");
btn.type = "button";
btn.dataset.lib = it.id;
btn.setAttribute("aria-label", "انسخ «" + it.title + "» إلى مكتبتي");
const msg = el("div", "wc-alert wc-ccard-msg");
msg.setAttribute("role", "status");
msg.hidden = true;
btn.addEventListener("click", () => copyToLibrary(it.id, btn, msg));
foot.append(btn);
card.append(a, foot, msg);
return card;
}
const setPressed = (group, btn) => group.querySelectorAll("button").forEach((b) => {
const on = b === btn;
b.setAttribute("aria-pressed", String(on));
b.classList.toggle("is-on", on);
});
const EXAM_TYPE_LABELS = { final: "اختبار نهائي", midterm: "اختبار فتري", quiz: "اختبار قصير", central: "اختبار مركزي", worksheet: "ورقة عمل", diagnostic: "تشخيصي", nafes: "تدريب نافس", qudrat: "قدرات", tahsili: "تحصيلي", step: "ستيب", license: "رخصة مهنية", mawhiba: "موهبة" };
// Use the same assembler endpoint as the authoring wizard. General search or
// model counts cannot establish availability for an explicit semester/edition.
function catalogBankAvailabilityView(payload, requestedCount) {
const count = payload && payload.availableCount;
const requested = Number(requestedCount);
if (typeof count !== "number" || !Number.isInteger(count) || count < 0 || !Number.isInteger(requested) || requested < 4 || requested > 60 || payload.ok === false) return null;
const deficit = Math.max(0, requested - count);
return {availableCount: count, requestedCount: requested, deficit, status: count === 0 ? "unavailable" : deficit ? "partial" : "available"};
}
if ($("wc-scope-check")) {
const panel = $("wc-scope-check");
const summary = $("wc-scope-summary");
const detail = $("wc-scope-detail");
const retry = $("wc-scope-retry");
const create = $("wc-scope-create");
let request = null;
try { request = JSON.parse(panel.getAttribute("data-bank-request") || "null"); } catch {}
async function checkCatalogScopeAvailability() {
if (!request || !summary || !detail) return;
panel.dataset.state = "pending";
panel.setAttribute("aria-busy", "true");
if (retry) { retry.hidden = true; retry.disabled = true; }
summary.textContent = "جارٍ فحص بنك الاختيار المتعدد…";
detail.textContent = "نراجع الصف والمادة والفصل والطبعة في نفس خدمة تجميع المنشئ.";
const controller = new AbortController();
const timeout = setTimeout(() => controller.abort(), 12000);
try {
const response = await fetch("/api/wisaa/builder/assemble", {method: "POST", credentials: "same-origin", headers: {Accept: "application/json", "Content-Type": "application/json"}, body: JSON.stringify(request), signal: controller.signal});
if (!response.ok) throw new Error("availability_request_failed");
const result = catalogBankAvailabilityView(await response.json(), Number(panel.dataset.requestedCount));
if (!result) throw new Error("availability_invalid_response");
panel.dataset.state = result.status;
summary.textContent = "المتاح من أسئلة الاختيار المتعدد: " + nQ(result.availableCount) + " · المطلوب: " + nQ(result.requestedCount) + " · النقص: " + nQ(result.deficit);
detail.textContent = result.deficit
  ? "هذه نتيجة نطاقك المختار فقط. أكمل النقص من مرجعك أو استورد أسئلتك في المعالج وراجعها؛ لن نوسّع الفصل أو الطبعة تلقائيًا."
  : "يكفي عدد أسئلة الاختيار المتعدد لهذا الطلب. توزيع أنواع أخرى أو تضييق الوحدة قد يغيّر التوفر؛ راجع الخطة ومفاتيح الإجابة قبل الاستخدام.";
if (create) create.textContent = result.deficit ? "افتح المعالج لإكمال النقص" : "افتح المعالج وراجع الأسئلة";
} catch {
panel.dataset.state = "error";
summary.textContent = "لم يكتمل فحص التوفر";
detail.textContent = "تعذر الحصول على نتيجة البنك الآن. العدد غير معلوم؛ أعد المحاولة أو افتح المعالج بالنطاق نفسه.";
if (retry) retry.hidden = false;
} finally {
clearTimeout(timeout);
panel.removeAttribute("aria-busy");
if (retry) retry.disabled = false;
}
}
if (retry) retry.addEventListener("click", checkCatalogScopeAvailability);
if (request) checkCatalogScopeAvailability();
}

if (page === "catalog-browse" && $("wc-browse-stage-pills")) {
let browseCard = function(it) {
const subKey = /رياضيات|قدرات/.test(it.subjectAr || "") ? "math" : /لغتي|قراءة|لفظي/.test(it.subjectAr || "") ? "reading" : /علوم|فيزياء|كيمياء|أحياء|تحصيلي/.test(it.subjectAr || "") ? "science" : /إنجليز|STEP/i.test(it.subjectAr || "") ? "english" : "other";
const a = el("a", "wisaa-mcard wc-mcard wisaa-sub-" + subKey);
a.href = it.href || "/wisaa/model/" + encodeURIComponent(it.id);
const th = el("div", "wisaa-mthumb");
const cnt = Number(it.count) || 0;
const pages = cnt > 0 ? Math.max(1, Math.ceil(cnt / 8)) : 1;
const examTypeAr = it.examTypeAr || EXAM_TYPE_LABELS[it.examType] || (it.term === 1 ? "الفصل الأول" : it.term === 2 ? "الفصل الثاني" : "نموذج جاهز");
th.append(
el("span", "wisaa-mbadge wisaa-mbadge--count", cnt ? nQ(cnt) : "نموذج"),
el("span", "wisaa-mbadge wisaa-mbadge--tag", examTypeAr),
paperThumb(it.firstStem || it.title, { title: it.title, subject: it.subjectAr, grade: it.gradeAr, count: cnt, pages, unit: it.unitAr, examType: examTypeAr })
);
if (cnt > 0) th.append(el("span", "wisaa-mbadge wc-mbadge-pages", nPages(pages)));
const body = el("div", "wisaa-mbody");
body.append(el("strong", "", it.title));
const tags = el("div", "wisaa-mtags");
[it.gradeAr, it.subjectAr, examTypeAr, it.unitAr].filter((v, i, arr) => v && arr.indexOf(v) === i).slice(0, 4).forEach((t) => tags.append(el("span", "", t)));
body.append(tags);
const metaParts = [cnt ? nQ(cnt) : "", cnt ? nPages(pages) : "", it.gradeAr].filter(Boolean);
if (metaParts.length) body.append(el("span", "wisaa-mmeta", metaParts.join(" · ")));
a.append(th, body);
return a;
}, hideLive = function() {
reqId += 1;
browseSearchStage = "all";
if (liveWrap) liveWrap.hidden = true;
if (liveGrid) liveGrid.replaceChildren();
};
const pillsWrap = $("wc-browse-stage-pills");
const stageWrap = $("wc-browse-stages");
const gradeWrap = $("wc-browse-grade-pills");
const panelsWrap = $("wc-browse-panels");
const qIn = $("wc-browse-q"), clearBtn = $("wc-browse-clear");
const liveWrap = $("wc-browse-live"), liveCount = $("wc-browse-live-count"), liveGrid = $("wc-browse-live-grid");
const STAGE_LABELS = { primary: "الابتدائية", middle: "المتوسطة", secondary: "الثانوية", qiyas: "قياس وتأسيس" };
const validStages = new Set([...pillsWrap.querySelectorAll("button[data-bfilter]")].map((b) => b.dataset.bfilter).filter(Boolean));
let activeStage = pillsWrap.querySelector("button[data-bfilter].is-active")?.dataset.bfilter || "primary";
let browseSearchStage = "all", browseOffset = 0, browseLastTotal = 0;
let timer = 0, reqId = 0;
function activateBrowseStage(key, focusBtn) {
const safeKey = validStages.has(key) ? key : (activeStage || "primary");
activeStage = safeKey;
const btns = [...pillsWrap.querySelectorAll("button[data-bfilter]")];
let activeBtn = null;
btns.forEach((btn) => {
const on = btn.dataset.bfilter === safeKey;
btn.classList.toggle("is-active", on);
btn.classList.toggle("is-on", on);
btn.setAttribute("aria-pressed", String(on));
btn.setAttribute("aria-selected", String(on));
btn.tabIndex = on ? 0 : -1;
if (on) activeBtn = btn;
});
if (panelsWrap) {
panelsWrap.querySelectorAll("[data-wb-panel]").forEach((p) => {
const on = p.dataset.wbPanel === safeKey;
p.hidden = !on;
p.classList.toggle("is-active", on);
});
}
if (stageWrap) stageWrap.querySelectorAll("[data-stage-card]").forEach((c) => {
c.hidden = c.dataset.stageCard !== safeKey;
});
if (gradeWrap) gradeWrap.querySelectorAll("[data-bstage]").forEach((p) => {
p.hidden = p.dataset.bstage !== safeKey;
});
if (focusBtn && activeBtn) activeBtn.focus();
if (liveWrap && !liveWrap.hidden && qIn && qIn.value.trim()) {
browseSearchStage = safeKey;
runBrowseSearch(false);
}
}
pillsWrap.addEventListener("click", (e) => {
const b = e.target.closest("button[data-bfilter]");
if (!b) return;
activateBrowseStage(b.dataset.bfilter, false);
});
pillsWrap.addEventListener("keydown", (e) => {
const btns = [...pillsWrap.querySelectorAll("button[data-bfilter]")];
const idx = btns.indexOf(e.target.closest("button[data-bfilter]"));
if (idx < 0 || !btns.length) return;
let next = -1;
if (e.key === "ArrowLeft") next = (idx + 1) % btns.length;
else if (e.key === "ArrowRight") next = (idx - 1 + btns.length) % btns.length;
else if (e.key === "Home") next = 0;
else if (e.key === "End") next = btns.length - 1;
if (next >= 0) {
e.preventDefault();
activateBrowseStage(btns[next].dataset.bfilter, true);
}
});
async function runBrowseSearch(append = false) {
const q = (qIn && qIn.value || "").replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, "").trim();
if (clearBtn) clearBtn.hidden = !q;
const isGradeDigit = /^[1-9\u0661-\u0669\u06F1-\u06F9]$/.test(q);
if (!q || (q.length < 2 && !isGradeDigit)) {
hideLive();
return;
}
if (!append) browseOffset = 0;
const my = ++reqId;
if (liveWrap) liveWrap.hidden = false;
if (!append && liveCount) liveCount.textContent = "جارٍ البحث في النماذج…";
const params = new URLSearchParams({ q, limit: "12", offset: String(browseOffset) });
if (browseSearchStage && browseSearchStage !== "all") params.set("stage", browseSearchStage);
const r = await getJson("/api/wisaa/catalog/search?" + params.toString());
if (my !== reqId) return;
if (!r.ok) {
if (liveCount) liveCount.textContent = "تعذّر إتمام البحث حاليًا — تحقق من الاتصال.";
if (liveGrid && !append) {
const errBox = el("div", "wisaa-empty-state");
errBox.setAttribute("role", "alert");
errBox.append(el("p", "wisaa-muted", "لم نتمكن من تحميل نتائج البحث. أعد المحاولة بعد قليل."));
const retryBtn = el("button", "wisaa-btn wisaa-btn-secondary", "إعادة المحاولة");
retryBtn.type = "button";
retryBtn.addEventListener("click", () => runBrowseSearch(append));
errBox.append(retryBtn);
liveGrid.replaceChildren(errBox);
}
return;
}
const items = r.ok && r.data && Array.isArray(r.data.results) ? r.data.results : [];
const total = Number(r.data?.total ?? items.length);
const dym = r.data?.didYouMean || null;
browseLastTotal = total;
if (liveWrap) liveWrap.hidden = false;
if (!append && liveGrid) liveGrid.replaceChildren();
const existingCards = liveGrid ? liveGrid.querySelectorAll(".wc-mcard").length : 0;
const newShown = existingCards + items.length;
if (liveCount) {
liveCount.replaceChildren();
const incomplete = Boolean(r.data?.totalIsLowerBound);
const summaryTxt = total ? ("نتائج البحث عن «" + q + "»: معروض " + AR(newShown) + " من " + nM(total) + (incomplete ? " على الأقل" : "")) : (incomplete ? "لم تظهر مطابقات في الجزء الذي اكتمل البحث فيه." : "لا نتائج مطابقة لـ «" + q + "»");
liveCount.append(document.createTextNode(summaryTxt));
if (incomplete) {
const communityParams = new URLSearchParams({q, sort: "new"});
if (browseSearchStage !== "all") communityParams.set("stage", browseSearchStage);
const continuation = el("a", "wc-share-link", r.data?.communityAvailable === false ? "تعذّر تحميل المجتمع؛ أعد البحث فيه" : "استكمل البحث في تجميعات المجتمع");
continuation.href = "/wisaa/community?" + communityParams.toString();
liveCount.append(" · ", continuation);
}
if (browseSearchStage !== "all") {
const scopeBtn = el("button", "wisaa-chip", "نطاق البحث: " + (STAGE_LABELS[browseSearchStage] || browseSearchStage) + " · العودة لجميع المراحل ×");
scopeBtn.type = "button";
scopeBtn.addEventListener("click", () => { browseSearchStage = "all"; runBrowseSearch(false); });
liveCount.append(" ", scopeBtn);
}
if (dym) {
const dymBtn = el("button", "wisaa-chip wisaa-chip--accent", "هل تقصد: " + dym + "؟");
dymBtn.type = "button";
dymBtn.addEventListener("click", () => { if (qIn) { qIn.value = dym; runBrowseSearch(false); } });
liveCount.append(" ", dymBtn);
}
}
if (liveGrid) {
const oldMore = liveGrid.parentElement?.querySelector(".wc-browse-more-row");
if (oldMore) oldMore.remove();
if (items.length) {
for (const it of items) liveGrid.append(browseCard(it));
browseOffset = newShown;
if (r.data?.hasMore || newShown < total) {
const moreRow = el("div", "wc-more-row wc-browse-more-row");
const moreBtn = el("button", "wisaa-btn wisaa-btn-secondary", "عرض المزيد (" + AR(Math.max(0, total - newShown)) + " متبقية)");
moreBtn.type = "button";
moreBtn.addEventListener("click", () => runBrowseSearch(true));
moreRow.append(moreBtn);
liveGrid.after(moreRow);
}
} else if (!append) {
const empty = el("div", "wisaa-empty-state");
empty.append(el("p", "wisaa-muted", r.data?.totalIsLowerBound ? "البحث في المجتمع لم يكتمل. افتح رابط المجتمع أعلاه لمتابعة النتائج." : "لا توجد نماذج مطابقة لهذا البحث في النطاق المختار."));
const acts = el("div", "wisaa-actions-row");
const createA = el("a", "wisaa-btn wisaa-btn-primary", "أنشئ اختبارًا بهذا الوصف");
createA.href = "/wisaa/create?prompt=" + encodeURIComponent(q);
acts.append(createA);
const sourceA = el("a", "wisaa-btn wisaa-btn-secondary", "أضف مرجعًا في مصادري");
sourceA.href = "/wisaa/sources";
acts.append(sourceA);
if (browseSearchStage !== "all") {
const allBtn = el("button", "wisaa-btn wisaa-btn-secondary", "ابحث في جميع المراحل");
allBtn.type = "button";
allBtn.addEventListener("click", () => { browseSearchStage = "all"; runBrowseSearch(false); });
acts.append(allBtn);
}
empty.append(acts);
liveGrid.replaceChildren(empty);
}
}
}
if (qIn) {
qIn.addEventListener("input", () => {
clearTimeout(timer);
if (liveWrap && liveWrap.hidden) browseSearchStage = "all";
timer = setTimeout(() => runBrowseSearch(false), 180);
});
$("wc-browse-form")?.addEventListener("submit", (e) => {
e.preventDefault();
clearTimeout(timer);
if (liveWrap && liveWrap.hidden) browseSearchStage = "all";
runBrowseSearch(false);
});
}
if (clearBtn) clearBtn.addEventListener("click", () => {
if (qIn) {
qIn.value = "";
qIn.focus();
}
clearBtn.hidden = true;
hideLive();
});
$("wc-browse-live-close")?.addEventListener("click", () => {
hideLive();
});
}
if (page === "catalog-unit") {
let apply = function() {
const q = norm(st.q);
let n = 0;
for (const c of cards) {
const kinds = (c.dataset.kinds || "").split(",").filter(Boolean);
const ok = matchTokensIn(c.dataset.text || "", st.q) && (!st.term || Number(c.dataset.term) === st.term) && (st.unit === "all" || c.dataset.unit === st.unit) && (st.kind === "all" || kinds.includes(st.kind));
c.hidden = !ok;
if (ok) n++;
}
$("wc-unit-empty").hidden = n > 0;
const label = st.unit === "all" ? "كل الوحدات" : unitSel.options[unitSel.selectedIndex].textContent;
$("wc-unit-label").textContent = label;
$("wc-count-line").textContent = st.unit === "all" ? "معروض: " + AR(n) + " · إجمالي المادة: " + AR(totalAll) : "نماذج الوحدة: " + AR(n) + " · إجمالي المادة: " + AR(totalAll);
const u = new URL(location.href);
u.searchParams.set("u", st.unit);
if (st.term) u.searchParams.set("t", String(st.term));
else u.searchParams.delete("t");
if (st.kind !== "all") u.searchParams.set("k", st.kind);
else u.searchParams.delete("k");
history.replaceState(null, "", u.pathname + u.search);
};
const grid = $("wc-unit-grid"), panel = $("wc-filter-panel"), btn = $("wc-filter-toggle");
const cards = [...grid.querySelectorAll(".wc-mcard")];
const totalAll = Number(grid.dataset.total) || cards.length;
const url = new URL(location.href);
const st = { q: "", term: Number(url.searchParams.get("t")) || 0, unit: url.searchParams.get("u") || "all", kind: url.searchParams.get("k") || "all" };
const unitSel = $("wc-f-unit"), kindSel = $("wc-f-kind");
if (![...unitSel.options].some((o) => o.value === st.unit)) st.unit = "all";
if (kindSel && [...kindSel.options].some((o) => o.value === st.kind)) kindSel.value = st.kind;
else st.kind = "all";
btn.addEventListener("click", () => {
panel.hidden = !panel.hidden;
btn.setAttribute("aria-expanded", String(!panel.hidden));
if (!panel.hidden) $("wc-f-q").focus();
});
$("wc-f-q").addEventListener("input", (e) => {
st.q = e.target.value;
apply();
});
$("wc-f-term").addEventListener("click", (e) => {
const b = e.target.closest("button");
if (!b) return;
st.term = Number(b.dataset.term) || 0;
setPressed($("wc-f-term"), b);
apply();
});
unitSel.addEventListener("change", () => {
st.unit = unitSel.value;
apply();
});
if (kindSel) kindSel.addEventListener("change", () => {
st.kind = kindSel.value;
apply();
});
if (st.kind !== "all") apply();
$("wc-f-reset").addEventListener("click", () => {
st.q = "";
st.term = 0;
st.unit = "all";
st.kind = "all";
$("wc-f-q").value = "";
unitSel.value = "all";
if (kindSel) kindSel.value = "all";
setPressed($("wc-f-term"), $("wc-f-term").querySelector('[data-term="0"]'));
apply();
});
}
if (page === "catalog-teachers") {
const gradeCtrl = $("wc-t-grade"), subjCtrl = $("wc-t-subject"), etypeCtrl = $("wc-t-etype"), resetBtn = $("wc-t-reset");
const isSel = (node) => node && node.tagName === "SELECT";
let render = function(resetPaging, focusGroup) {
if (resetPaging !== false) shown = {};
const base = items.filter(matchQ);
const bySubjType = base.filter((it) => (st.subject === "all" || it.subject === st.subject) && (st.etype === "all" || it.etype === st.etype));
document.querySelectorAll("[data-stage-count]").forEach((s) => {
const k = s.dataset.stageCount;
s.textContent = AR(bySubjType.filter((it) => k === "all" || it.stage === k).length);
});
const byStageGrade = base.filter((it) => (st.stage === "all" || it.stage === st.stage) && (st.grade === "all" || it.grade === st.grade));
if (isSel(etypeCtrl)) {
[...etypeCtrl.options].forEach((opt) => {
if (opt.value === "all") return;
const k = opt.value;
const n = byStageGrade.filter((it) => (st.subject === "all" || it.subject === st.subject) && it.etype === k).length;
opt.textContent = (opt.dataset.label || k) + " (" + AR(n) + ")";
opt.hidden = n === 0 && st.etype !== k;
opt.disabled = opt.hidden;
});
} else {
document.querySelectorAll("[data-etype-count]").forEach((s) => {
const k = s.dataset.etypeCount;
const n = byStageGrade.filter((it) => (st.subject === "all" || it.subject === st.subject) && it.etype === k).length;
s.textContent = AR(n);
s.parentElement.hidden = n === 0 && st.etype !== k;
});
}
const byStageGradeType = byStageGrade.filter((it) => st.etype === "all" || it.etype === st.etype);
if (isSel(subjCtrl)) {
[...subjCtrl.options].forEach((opt) => {
if (opt.value === "all") return;
const k = opt.value;
const n = byStageGradeType.filter((it) => it.subject === k).length;
opt.textContent = (opt.dataset.label || k) + " (" + AR(n) + ")";
opt.hidden = n === 0 && st.subject !== k;
opt.disabled = opt.hidden;
});
} else {
document.querySelectorAll("[data-subject-count]").forEach((s) => {
const k = s.dataset.subjectCount;
const n = byStageGradeType.filter((it) => it.subject === k).length;
s.textContent = AR(n);
s.parentElement.hidden = n === 0 && st.subject !== k;
});
}
if (isSel(gradeCtrl)) {
[...gradeCtrl.options].forEach((opt) => {
if (opt.value === "all") return;
const n = bySubjType.filter((it) => it.grade === opt.value).length;
const hide = st.stage !== "all" && opt.dataset.gstage !== st.stage || n === 0 && st.grade !== opt.value;
opt.hidden = hide;
opt.disabled = hide;
});
} else if (gradeCtrl) {
gradeCtrl.querySelectorAll("[data-gstage]").forEach((b) => {
const n = bySubjType.filter((it) => it.grade === b.dataset.grade).length;
b.hidden = st.stage !== "all" && b.dataset.gstage !== st.stage || n === 0 && st.grade !== b.dataset.grade;
b.dataset.count = String(n);
});
}
if (resetBtn) resetBtn.hidden = !(st.q || st.stage !== "all" || st.grade !== "all" || st.subject !== "all" || st.etype !== "all");
let list = byStageGradeType.filter((it) => st.subject === "all" || it.subject === st.subject);
if (st.sort === "count") list = list.toSorted((a, b) => b.count - a.count || a.order - b.order);
else if (st.sort === "solved") list = list.toSorted((a, b) => (attempts[b.id] || 0) - (attempts[a.id] || 0) || a.order - b.order);
else list = list.toSorted((a, b) => b.date - a.date || (a.src === "wisaa" ? -1 : a.src === "nafes" ? 0 : -2) - (b.src === "wisaa" ? -1 : b.src === "nafes" ? 0 : -2) || a.order - b.order);
$("wc-t-count").textContent = nM(list.length);
$("wc-t-empty").hidden = list.length > 0;
$("wc-t-sort-note").hidden = st.sort !== "solved";
const groups = [];
if (st.sort === "new") {
const now = Date.now(), day = 864e5;
const bucket = (it) => it.src === "wisaa" ? "من بنك وِساع التدريبي الأصلي (جميع الصفوف وقياس)" : it.src === "nafes" ? "من بنك نافس داخل وِساع" : now - it.date < day ? "مشاركات المعلمين — اليوم" : now - it.date < 7 * day ? "مشاركات المعلمين — هذا الأسبوع" : "مشاركات المعلمين";
for (const it of list) {
const b = bucket(it);
let g = groups.find((x) => x.name === b);
if (!g) {
g = { name: b, list: [] };
groups.push(g);
}
g.list.push(it);
}
} else groups.push({ name: "", list });
const nodes = [];
let focusEl = null;
for (const g of groups) {
if (g.name) {
const h = el("h2", "wc-group-h", g.name + " ");
h.append(el("span", "", AR(g.list.length)));
nodes.push(h);
}
const grid = el("div", "wisaa-mcard-grid");
const key = g.name || "_";
const lim = shown[key] || PAGE;
g.list.slice(0, lim).forEach((it, i) => {
grid.append(it.el);
if (focusGroup === key && i === lim - PAGE) focusEl = it.el;
});
nodes.push(grid);
if (g.list.length > lim) {
const rest = g.list.length - lim;
const wrap = el("div", "wc-more-row");
const more = el("button", "wisaa-btn wisaa-btn-secondary wc-more", "عرض المزيد");
more.type = "button";
more.dataset.group = key;
more.setAttribute("aria-label", "عرض " + AR(Math.min(PAGE, rest)) + " نماذج أخرى" + (g.name ? " في «" + g.name + "»" : ""));
more.addEventListener("click", () => {
shown[key] = lim + PAGE;
render(false, key);
});
wrap.append(more, el("small", "wisaa-muted", "معروض " + AR(lim) + " من " + AR(g.list.length)));
nodes.push(wrap);
}
}
groupsEl.replaceChildren(...nodes);
if (communitySearchLink) {
const params = new URLSearchParams({q: st.q});
for (const key of ["stage", "grade", "subject"]) if (st[key] !== "all") params.set(key, st[key]);
communitySearchLink.href = "/wisaa/community?" + params.toString();
}
if (focusEl) {
const f = focusEl.matches("a") ? focusEl : focusEl.querySelector("a");
if (f) f.focus({ preventScroll: false });
}
};
const pool = $("wc-t-pool"), groupsEl = $("wc-t-groups");
const communitySearchLink = pool.dataset.noCommunity ? null : el("a", "wc-share-link", "افتح البحث الكامل في المجتمع");
const items = [...pool.querySelectorAll(".wc-mcard")].map((c, i) => ({
el: c,
src: c.dataset.src || "nafes",
id: c.dataset.id,
stage: c.dataset.stage,
grade: c.dataset.grade,
subject: c.dataset.subject,
etype: c.dataset.examType || "nafes",
count: Number(c.dataset.count) || 0,
text: c.dataset.text,
date: 0,
order: i
}));
const st = { q: "", stage: "all", etype: "all", grade: "all", subject: "all", sort: "new" };
const attempts = {};
for (const h of ensureLib().history) attempts[h.modelId] = (attempts[h.modelId] || 0) + 1;
const matchQ = (it) => matchTokensIn(it.text || "", st.q);
const PAGE = 48;
let shown = {};
$("wc-t-q").addEventListener("input", (e) => {
st.q = e.target.value;
render();
});
$("wc-t-stage").addEventListener("click", (e) => {
const b = e.target.closest("button");
if (!b) return;
st.stage = b.dataset.stage;
st.grade = "all";
setPressed($("wc-t-stage"), b);
if (isSel(gradeCtrl)) gradeCtrl.value = "all";
else if (gradeCtrl) setPressed(gradeCtrl, gradeCtrl.querySelector('[data-grade="all"]'));
render();
});
if (etypeCtrl) {
if (isSel(etypeCtrl)) etypeCtrl.addEventListener("change", () => { st.etype = etypeCtrl.value || "all"; render(); });
else etypeCtrl.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; st.etype = b.dataset.etype; setPressed(etypeCtrl, b); render(); });
}
if (gradeCtrl) {
if (isSel(gradeCtrl)) gradeCtrl.addEventListener("change", () => { st.grade = gradeCtrl.value || "all"; render(); });
else gradeCtrl.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; st.grade = b.dataset.grade; setPressed(gradeCtrl, b); render(); });
}
if (subjCtrl) {
if (isSel(subjCtrl)) subjCtrl.addEventListener("change", () => { st.subject = subjCtrl.value || "all"; render(); });
else subjCtrl.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; st.subject = b.dataset.subject; setPressed(subjCtrl, b); render(); });
}
if (resetBtn) {
resetBtn.addEventListener("click", () => {
st.q = ""; st.stage = "all"; st.grade = "all"; st.subject = "all"; st.etype = "all";
$("wc-t-q").value = "";
setPressed($("wc-t-stage"), $("wc-t-stage").querySelector('[data-stage="all"]'));
if (isSel(gradeCtrl)) gradeCtrl.value = "all";
if (isSel(subjCtrl)) subjCtrl.value = "all";
if (isSel(etypeCtrl)) etypeCtrl.value = "all";
render();
});
}
$("wc-t-sort").addEventListener("click", (e) => {
const b = e.target.closest("button");
if (!b) return;
st.sort = b.dataset.sort;
setPressed($("wc-t-sort"), b);
render();
});
render();
if (!pool.dataset.noCommunity) {
const panel = el("div", "wc-community-pager"), note = el("p", "wisaa-muted"), more = el("button", "wisaa-btn wisaa-btn-secondary", "تحميل المزيد من المجتمع");
more.type = "button";
note.setAttribute("role", "status");
panel.append(note, communitySearchLink, more);
groupsEl.after(panel);
let cursor = "";
async function loadCommunity() {
more.disabled = true;
note.textContent = "جارٍ تحميل مشاركات المجتمع…";
const params = new URLSearchParams({kind: "form", limit: "24"});
if (cursor) params.set("cursor", cursor);
const r = await getJson("/api/wisaa/catalog/community?" + params.toString());
more.disabled = false;
if (!r.ok || !r.data?.available) { note.textContent = "تعذّر تحميل مشاركات المجتمع. نتائج البنك ما زالت متاحة."; more.hidden = false; more.textContent = "أعد تحميل المجتمع"; return; }
const seen = new Set(items.map(it => it.id));
for (const it of r.data.items || []) if (!seen.has(it.id)) items.push({el: communityCard(it), src: "community", etype: "community", id: it.id, stage: it.stage || "", grade: it.gradeId || "", subject: it.subjectId || "", count: it.playableCount || 0, text: norm([it.title, it.subject, it.grade, it.description].join(" ")), date: it.updatedAt || 1, order: -1000 + items.length});
cursor = r.data.nextCursor || "";
more.hidden = !r.data.hasMore;
more.textContent = "تحميل المزيد من المجتمع";
note.textContent = "الفلاتر هنا تشمل عناصر المجتمع المحمّلة: " + AR(items.filter(it => it.src === "community").length) + ". للبحث في النصوص وبقية التجميعات افتح المجتمع.";
render(false);
}
more.addEventListener("click", loadCommunity);
loadCommunity();
}
}
if (page === "catalog-model") {
const box = $("wc-model");
const id = box.dataset.model;
const saveBtn = $("wc-save");
const isSaved = () => LS.get(SAVED_KEY, []).some((s) => s.id === id);
const paint = () => {
const on = isSaved();
saveBtn.setAttribute("aria-pressed", String(on));
saveBtn.querySelector("span").textContent = on ? "محفوظ" : "احفظ";
};
paint();
saveBtn.addEventListener("click", () => {
let list = LS.get(SAVED_KEY, []);
if (isSaved()) list = list.filter((s) => s.id !== id);
else {
list.unshift({ id, title: box.dataset.title, grade: box.dataset.grade, subjectAr: box.dataset.subject, subject: (box.className.match(/wisaa-sub-(\w+)/) || [])[1] || "other", count: Number(box.dataset.count) || 0, at: Date.now() });
list = list.slice(0, 40);
}
LS.set(SAVED_KEY, list);
paint();
});
const shareBtn = $("wc-share-btn"), share = $("wc-share");
const shareInput = $("wc-share-url");
const playUrl = location.origin + (shareInput.dataset.path || "/wisaa/model/" + encodeURIComponent(id) + "/play");
const shareText = box.dataset.title + " — " + playUrl;
$("wc-share-wa").href = "https://wa.me/?text=" + encodeURIComponent(shareText);
const nativeBtn = $("wc-share-native");
if (navigator.share) {
nativeBtn.hidden = false;
nativeBtn.addEventListener("click", () => {
navigator.share({ title: box.dataset.title, text: box.dataset.title, url: playUrl }).catch(() => {
});
});
}
let qrDone = false;
shareBtn.addEventListener("click", () => {
share.hidden = !share.hidden;
shareBtn.setAttribute("aria-expanded", String(!share.hidden));
shareInput.value = playUrl;
if (!share.hidden) {
share.scrollIntoView({ behavior: "smooth", block: "nearest" });
if (!qrDone) {
qrDone = true;
drawQr($("wc-qr"), playUrl);
}
}
});
$("wc-copy").addEventListener("click", async () => {
const input = shareInput;
if (!input.value) input.value = playUrl;
let ok = false;
try {
await navigator.clipboard.writeText(input.value);
ok = true;
} catch (e) {
input.select();
try {
ok = document.execCommand("copy");
} catch (e2) {
ok = false;
}
}
$("wc-copy-msg").textContent = ok ? "تم نسخ الرابط ✓" : "انسخ الرابط يدويًا من الحقل.";
});
const formsBtn = $("wc-forms-btn");
if (formsBtn) formsBtn.addEventListener("click", () => {
const partial = $("wc-partial-model"), message = $("wc-forms-msg");
if (partial && !partial.checked) { message.hidden = false; message.textContent = "افتح الأصل كاملًا أو وافق على تجهيز الأسئلة المتاحة فقط في بطاقة نطاق النسخة."; partial.focus(); return; }
download("/api/wisaa/catalog/model/" + encodeURIComponent(id) + "/forms.zip" + (partial ? "?allowPartial=1" : ""), message, "wisaa-forms.zip", formsBtn);
});
const copyLib = $("wc-copy-lib");
if (copyLib) copyLib.addEventListener("click", () => copyToLibrary(copyLib.dataset.lib, copyLib, $("wc-copy-lib-msg")));
const fsBtn = $("wc-prev-fs"), wrap = $("wc-paper-wrap");
if (fsBtn && wrap) {
const paintFs = (on) => {
fsBtn.setAttribute("aria-pressed", String(on));
fsBtn.querySelector("span").textContent = on ? "خروج من ملء الشاشة" : "ملء الشاشة";
};
fsBtn.addEventListener("click", async () => {
if (document.fullscreenElement) {
try {
await document.exitFullscreen();
} catch (e) {
}
return;
}
if (wrap.classList.contains("is-fs")) {
wrap.classList.remove("is-fs");
paintFs(false);
return;
}
if (wrap.requestFullscreen) {
try {
await wrap.requestFullscreen();
return;
} catch (e) {
}
}
wrap.classList.add("is-fs");
paintFs(true);
});
document.addEventListener("fullscreenchange", () => paintFs(document.fullscreenElement === wrap));
document.addEventListener("keydown", (e) => {
if (e.key === "Escape" && wrap.classList.contains("is-fs")) {
wrap.classList.remove("is-fs");
paintFs(false);
}
});
}
const repBtn = $("wc-report-btn"), repForm = $("wc-report-form"), repText = $("wc-report-text"), repMsg = $("wc-report-msg"), repSend = $("wc-report-send");
const paintLen = () => {
const n = repText.value.trim().length;
$("wc-report-len").textContent = AR(n) + " / ١٠٠٠" + (n < 10 ? " — ١٠ أحرف على الأقل" : "");
};
repBtn.addEventListener("click", () => {
repForm.hidden = !repForm.hidden;
repBtn.setAttribute("aria-expanded", String(!repForm.hidden));
if (!repForm.hidden) repText.focus();
});
repText.addEventListener("input", paintLen);
repForm.addEventListener("submit", async (e) => {
e.preventDefault();
const text = repText.value.trim();
if (text.length < 10 || text.length > 1e3) {
setMsg(repMsg, "warn", "اكتب وصفًا بين ١٠ و١٠٠٠ حرف ليتمكن المراجع من إصلاح الخطأ.");
repText.focus();
return;
}
repSend.disabled = true;
setMsg(repMsg, "", "جارٍ إرسال البلاغ…");
try {
const r = await fetch("/api/wisaa/catalog/report", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ modelId: id, itemNo: Number($("wc-report-item").value) || 0, text }) });
const d = await r.json().catch(() => ({}));
if (r.ok) {
setMsg(repMsg, "ok", d.reused ? "وصلنا هذا البلاغ من قبل، شكرًا لك ✓" : "شكرًا! وصل بلاغك وسيراجعه فريق المحتوى ✓");
repText.value = "";
paintLen();
} else setMsg(repMsg, "warn", d.messageAr || "تعذّر إرسال البلاغ. استخدم رابط البريد أدناه.");
} catch (err) {
setMsg(repMsg, "warn", "تعذّر الاتصال. استخدم رابط البريد أدناه لإرسال البلاغ.");
} finally {
repSend.disabled = false;
}
});
}
function loadQrLib() {
if (typeof window.qrcode === "function") return Promise.resolve(window.qrcode);
return new Promise((resolve, reject) => {
const s = document.createElement("script");
s.src = "/vendor/qrcode.js?v=2.0.4";
s.async = true;
s.onload = () => typeof window.qrcode === "function" ? resolve(window.qrcode) : reject(new Error("qr"));
s.onerror = () => reject(new Error("qr"));
document.head.append(s);
});
}
async function drawQr(host, text) {
host.replaceChildren(el("span", "", "جارٍ إنشاء الرمز…"));
try {
const qrcode = await loadQrLib();
const qr = qrcode(0, "M");
qr.addData(text, "Byte");
qr.make();
const n = qr.getModuleCount(), q = 2, size = n + q * 2;
const NS = "http://www.w3.org/2000/svg";
const s = document.createElementNS(NS, "svg");
s.setAttribute("viewBox", "0 0 " + size + " " + size);
s.setAttribute("shape-rendering", "crispEdges");
s.setAttribute("aria-hidden", "true");
const bg = document.createElementNS(NS, "rect");
bg.setAttribute("width", String(size));
bg.setAttribute("height", String(size));
bg.setAttribute("fill", "#fff");
s.append(bg);
let d = "";
for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += "M" + (c + q) + " " + (r + q) + "h1v1h-1z";
const p = document.createElementNS(NS, "path");
p.setAttribute("d", d);
p.setAttribute("fill", "#0A1628");
s.append(p);
host.replaceChildren(s);
} catch (e) {
host.replaceChildren(el("span", "", "تعذّر إنشاء رمز QR؛ استخدم الرابط المنسوخ."));
}
}
const SAFE_LOGO_RE = /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/;
const LOGO_STORE_KEY = "wisaa_saudi_logo_v1";
function readStoredLogo() {
let raw = "";
try {
raw = sessionStorage.getItem(LOGO_STORE_KEY) || "";
} catch (e) {
raw = "";
}
if (!raw) {
try {
raw = localStorage.getItem(LOGO_STORE_KEY) || "";
} catch (e) {
raw = "";
}
}
return raw && raw.length <= 22e4 && SAFE_LOGO_RE.test(raw) ? raw : "";
}
function saveStoredLogo(url) {
const clean = url && url.length <= 22e4 && SAFE_LOGO_RE.test(url) ? url : "";
try {
if (clean) sessionStorage.setItem(LOGO_STORE_KEY, clean);
else sessionStorage.removeItem(LOGO_STORE_KEY);
} catch (e) {
}
try {
if (clean) localStorage.setItem(LOGO_STORE_KEY, clean);
else localStorage.removeItem(LOGO_STORE_KEY);
} catch (e) {
}
}
function resizeLogoFile(file, cb) {
if (!file || !/^image\/(?:png|jpeg|webp)$/i.test(file.type || "")) {
cb(null, "اختر صورة PNG أو JPG فقط.");
return;
}
const reader = new FileReader();
reader.onerror = () => cb(null, "تعذّر قراءة ملف الشعار.");
reader.onload = () => {
const img = new Image();
img.onerror = () => cb(null, "ملف الصورة غير صالح.");
img.onload = () => {
const sc = Math.min(1, 220 / (img.naturalWidth || 1), 150 / (img.naturalHeight || 1));
const w = Math.max(1, Math.round((img.naturalWidth || 1) * sc));
const h = Math.max(1, Math.round((img.naturalHeight || 1) * sc));
const c = document.createElement("canvas");
c.width = w;
c.height = h;
const g = c.getContext("2d");
g.clearRect(0, 0, w, h);
g.drawImage(img, 0, 0, w, h);
let out = c.toDataURL("image/png");
if (out.length > 21e4) out = c.toDataURL("image/jpeg", 0.85);
if (out.length > 22e4 || !SAFE_LOGO_RE.test(out)) {
cb(null, "حجم الشعار كبير جدًا؛ اختر صورة أبسط.");
return;
}
cb(out, "");
};
img.src = String(reader.result || "");
};
reader.readAsDataURL(file);
}
if (page === "catalog-sheet") {
const logo = readStoredLogo();
if (logo) {
document.querySelectorAll(".sh-sh-logo-slot").forEach((slot) => {
if (slot.querySelector("img")) return;
const im = document.createElement("img");
im.className = "sh-sh-logo";
im.src = logo;
im.alt = "";
slot.hidden = false;
slot.replaceChildren(im);
});
}
}
if (page === "catalog-print") {
let syncColorUi = function(col) {
if (!COLORS[col]) return;
st.color = col;
root.querySelectorAll(".wc-sw").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.color === col)));
const cn = $("wc-color-name");
if (cn) cn.textContent = COLOR_AR[col];
}, syncLogoUi = function(msgText) {
const th = $("wc-logo-thumb"), rm = $("wc-logo-rm"), mg = $("wc-logo-msg");
if (th) {
th.hidden = !st.logoDataUrl;
if (st.logoDataUrl) {
const im = el("img", "wc-logo-thumb");
im.src = st.logoDataUrl;
im.alt = "معاينة الشعار";
th.replaceChildren(im);
} else th.textContent = "";
}
if (rm) rm.hidden = !st.logoDataUrl;
if (mg && msgText !== void 0) mg.textContent = msgText;
}, syncSaudiUi = function() {
const hf = $("wc-hdr-fields"), sf = $("wc-saudi-fields"), mw = $("wc-mirror-wrap");
if (hf) hf.hidden = st.hdr === "simple";
if (sf) sf.hidden = st.hdr !== "saudi";
if (mw) mw.hidden = !st.sigTable;
["border", "basmala", "sigTable", "ministry"].forEach((k) => {
const inp = root.querySelector('.wc-toggle input[data-opt="' + k + '"]');
if (inp) inp.checked = !!st[k];
});
const mg = root.querySelector('.wisaa-seg[data-opt="mirror"]');
const mb = mg && mg.querySelector('[data-v="' + st.mirror + '"]');
if (mb) setPressed(mg, mb);
syncLogoUi();
}, hash32 = function(str) {
let h = 2166136261 >>> 0;
for (let i = 0; i < str.length; i++) {
h ^= str.charCodeAt(i);
h = Math.imul(h, 16777619) >>> 0;
}
return h >>> 0;
}, rng32 = function(seed) {
let a = seed >>> 0;
return () => {
a = a + 1831565813 >>> 0;
let t = a;
t = Math.imul(t ^ t >>> 15, t | 1);
t ^= t + Math.imul(t ^ t >>> 7, t | 61);
return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
}, shuffleArr = function(arr, r) {
const a = arr.slice();
for (let i = a.length - 1; i > 0; i--) {
const j = Math.floor(r() * (i + 1));
const tmp = a[i];
a[i] = a[j];
a[j] = tmp;
}
return a;
}, buildPreviewItems = function(m, selIds, formIdx) {
const byId = /* @__PURE__ */ Object.create(null);
m.items.forEach((it) => {
byId[it.id] = it;
});
const ids = selIds.filter((x) => byId[x]);
const blocks = [];
for (const x of ids) {
const it = byId[x];
const last = blocks[blocks.length - 1];
if (it.p && last && last.p === it.p) last.ids.push(x);
else blocks.push({ p: it.p || null, ids: [x] });
}
const r = rng32(hash32(m.id + "#form" + formIdx));
const order = formIdx === 0 ? blocks : shuffleArr(blocks, r);
const out = [];
for (const b of order) {
const bIds = formIdx === 0 ? b.ids : shuffleArr(b.ids, r);
for (const x of bIds) {
const it = byId[x];
const idx = it.o.map((_, k) => k);
const perm = formIdx === 0 || it.o.some((o) => FIXED_ORDER.test(o)) ? idx : shuffleArr(idx, r);
out.push({ ...it, o: perm.map((k) => it.o[k]) });
}
}
return out;
}, appendMathText = function(parent, text, ltrPara) {
if (window.WisaaMath && window.WisaaMath.appendMathNodes) {
window.WisaaMath.appendMathNodes(parent, text, ltrPara);
} else if (text != null && text !== "") {
const s = String(text);
if (ltrPara) { parent.append(document.createTextNode(s)); return; }
const re = /[±−-]?(?:[0-9\u0660-\u0669]+(?:[.٫][0-9\u0660-\u0669]+)?)(?:\s*[+−\-–×÷=<>≤≥]\s*[±−-]?(?:[0-9\u0660-\u0669]+(?:[.٫][0-9\u0660-\u0669]+)?))+/g;
let last = 0, m;
while ((m = re.exec(s)) !== null) {
if (m.index > last) parent.append(document.createTextNode(s.slice(last, m.index)));
const b = el("bdi", "w-math", m[0]);
b.dir = "ltr";
parent.append(b);
last = m.index + m[0].length;
}
if (last < s.length) parent.append(document.createTextNode(s.slice(last)));
}
}, pairCodeEl = function(modelId, formLabel) {
const wrap = el("span", "");
const b = el("bdi", "sh-pair-code", modelId);
b.dir = "ltr";
wrap.append(b, document.createTextNode(" (" + formLabel + ")"));
return wrap;
}, isLatinText = function(s) {
const t = String(s || "");
const ar = (t.match(/[\u0600-\u06FF]/g) || []).length;
const lat = (t.match(/[A-Za-z]/g) || []).length;
return lat >= 6 && lat > ar * 1.4;
}, syncVariantUi = function() {
const wrap = $("wc-variant-wrap");
if (!wrap) return;
wrap.hidden = st.forms <= 1;
if (st.forms <= 1) st.variant = "all";
else if (st.variant !== "all" && Number(st.variant) >= st.forms) st.variant = "all";
const g = wrap.querySelector('.wisaa-seg[data-opt="variant"]');
if (!g) return;
g.querySelectorAll("button").forEach((b) => {
const v = b.dataset.v;
b.hidden = v !== "all" && Number(v) >= st.forms;
const on = v === String(st.variant);
b.setAttribute("aria-pressed", String(on));
b.classList.toggle("is-on", on);
});
}, paintRosterCount = function() {
$("wc-roster-count").textContent = st.names.length ? AR(st.names.length) + " " + (st.names.length > 10 ? "اسمًا" : st.names.length > 2 ? "أسماء" : st.names.length === 2 ? "اسمان" : "اسم") + " — نسخة لكل طالب" + (st.forms > 1 && st.variant === "all" ? " (توزيع بالتناوب على النماذج)" : "") + (rosterExtra > 0 ? " · تجاهلنا " + AR(rosterExtra) + " بعد الحد (٦٠)" : "") : "بدون أسماء — نسخة واحدة لكل نموذج";
}, qs = function() {
const sel = selected();
const p = new URLSearchParams();
if ($("wc-partial-print")?.checked) p.set("allowPartial", "1");
if (sel.length !== allIds.length) p.set("sel", sel.map((x) => allIds.indexOf(x)).join(","));
p.set("forms", String(st.forms));
p.set("hdr", st.hdr);
if (st.forms > 1 && st.variant !== "all") p.set("variant", String(st.variant));
if (st.tpl !== "exam") p.set("tpl", st.tpl);
if (st.omr) p.set("omr", "1");
if (st.hdr === "full") {
if (st.school) p.set("schoolName", st.school);
if (st.teacher) p.set("teacher", st.teacher);
} else if (st.hdr === "saudi") {
p.set("border", st.border ? "1" : "0");
p.set("sigTable", st.sigTable ? "1" : "0");
p.set("ministry", st.ministry ? "1" : "0");
p.set("basmala", st.basmala ? "1" : "0");
if (st.sigTable) p.set("mirror", st.mirror);
if (st.ministry) ["gov1", "gov2"].forEach((k) => {
if (st[k] !== DEF[k]) p.set(k, st[k]);
});
["term", "year", "round", "duration"].forEach((k) => {
if (st[k] !== DEF[k]) p.set(k, st[k]);
});
const defPer = st.tpl === "exam" ? DEF.period : "";
if (st.period !== defPer) p.set("period", st.period);
[["schoolName", st.school], ["eduDir", st.eduDir], ["eduOffice", st.eduOffice], ["teacher", st.teacher], ["principal", st.principal], ["day", st.day], ["date", st.date], ["subject", st.subject], ["grade", st.grade]].forEach(([k, v]) => {
if (v) p.set(k, v);
});
}
if (st.title && st.title !== root.dataset.title) p.set("title", st.title);
p.set("digits", st.digits);
p.set("font", ["sans", "naskh", "majalla", "traditional", "arial"].includes(st.font) ? st.font : "sans");
p.set("color", st.color);
p.set("grades", st.grades ? "1" : "0");
p.set("explain", st.explain ? "1" : "0");
p.set("student", st.student ? "1" : "0");
if (st.total) p.set("total", String(st.total));
if (st.names.length) p.set("names", st.names.join("\n"));
return p.toString();
}, omrLinks = function(n) {
const host = $("wc-omr-links");
const first = $("wc-exp-omr");
const href = (label) => "/api/wisaa/omr/print?questions=" + Math.max(1, n) + "&form=" + encodeURIComponent(label) + (st.forms > 1 ? "&formId=" + encodeURIComponent(id + "-" + label) : "") + "&title=" + encodeURIComponent(docTitle()) + (st.school && (st.hdr === "full" || st.hdr === "saudi") ? "&schoolName=" + encodeURIComponent(st.school) : "");
const activeForms = st.forms > 1 && st.variant !== "all" ? [LET[Number(st.variant)] || LET[0]] : LET.slice(0, st.forms);
first.href = href(activeForms[0]);
first.querySelector("strong").textContent = st.forms > 1 ? "ورقة التظليل (OMR) — النموذج (" + activeForms[0] + ")" : "ورقة التظليل (OMR)";
host.querySelectorAll(".wc-exp-omr-extra").forEach((x) => x.remove());
for (let f = 1; f < activeForms.length; f++) {
const a = el("a", "wc-exp wc-exp-omr-extra");
a.href = href(activeForms[f]);
a.target = "_blank";
a.rel = "noopener";
a.dataset.form = activeForms[f];
const ic = first.querySelector("svg");
if (ic) a.append(ic.cloneNode(true));
const s = el("span");
s.append(el("strong", "", "ورقة التظليل (OMR) — النموذج (" + activeForms[f] + ")"), el("small", "", "ورقة مستقلة برمز النموذج"));
a.append(s);
if (n === 0) {
a.setAttribute("aria-disabled", "true");
a.style.opacity = ".5";
}
host.append(a);
}
}, preview = function() {
syncVariantUi();
const host = $("wc-prev");
const isSaudi = st.hdr === "saudi";
host.dataset.examFont = ["sans", "naskh", "majalla", "traditional", "arial"].includes(st.font) ? st.font : "sans";
host.style.setProperty("--pc", COLORS[st.color]);
host.classList.toggle("is-bw", st.color === "bw");
host.classList.toggle("is-saudi", isSaudi);
host.classList.toggle("is-border", isSaudi && st.border);
const sel = selected();
const n = sel.length;
$("wc-sel-count").textContent = "اختر الأسئلة التي تريد تضمينها (" + AR(n) + " من " + AR(allIds.length) + ")";
$("wc-sel-all").textContent = n === allIds.length ? "إلغاء الكل" : "تحديد الكل";
let points = [], scoreError = "";
try {
if ((st.total !== 0 || $("wc-total-custom").value.trim()) && (!Number.isFinite(st.total) || st.total <= 0 || st.total > 200)) throw new RangeError("المجموع المخصص يجب أن يكون موجبًا وحتى ٢٠٠.");
if (model && pointsForPrint) {
const items = new Map(model.items.map(it => [it.id,it]));
points = pointsForPrint(sel.map(id => items.get(id)?.points ?? 1), st.total || null);
}
} catch (error) { scoreError = error.message; }
const total = points.reduce((sum,p) => sum + Math.round(p*100),0)/100;
$("wc-total-note").textContent = scoreError || (st.total ? "أعيد توزيع الدرجات بنفس نسب الأوزان الأصلية، بدقة جزء من مئة ومجموع مضبوط." : "محفوظة درجات الأسئلة الأصلية؛ يتغير المجموع عند تحديد الأسئلة.");
const activeIdx = st.forms > 1 && st.variant !== "all" ? Math.max(0, Math.min(st.forms - 1, Number(st.variant) || 0)) : 0;
const activeLabel = LET[activeIdx] || LET[0];
const tplAr = st.tpl === "worksheet" ? "ورقة عمل · " : st.tpl === "booklet" ? "كتيّب تدريبي · " : "";
$("wc-prev-info").textContent = tplAr + (st.forms > 1 ? st.variant !== "all" ? "النموذج (" + activeLabel + ") مطابق لمفتاحه · " : "النموذج (أ) من " + AR(st.forms) + " نماذج مختلفة الترتيب · " : "") + nQ(n) + " · الدرجة " + AR(total) + (st.omr ? " · مع تظليل مدمج" : "") + (st.names.length ? " · نسخة لكل طالب (" + AR(st.names.length) + ")" : "");
const mSum = $("wc-mobile-sum");
if (mSum) mSum.textContent = nQ(n) + " · " + AR(total) + " " + marksWord(total, false) + " · ورقة طالب + مفتاح";
const partialChoice = $("wc-partial-print");
const disabled = n === 0 || !model || !pointsForPrint || !!scoreError || !!(partialChoice && !partialChoice.checked);
["wc-exp-pdf", "wc-exp-docx", "wc-exp-omr", "wc-exp-keypdf", "wc-exp-key", "wc-exp-forms"].forEach((k) => {
const b = $(k);
b.setAttribute("aria-disabled", String(disabled));
b.style.opacity = disabled ? ".5" : "";
});
const q = qs();
$("wc-exp-pdf").href = "/wisaa/model/" + enc + "/sheet?" + q;
$("wc-exp-docx").href = "/api/wisaa/catalog/model/" + enc + "/sheet.docx?" + q;
$("wc-exp-keypdf").href = "/wisaa/model/" + enc + "/key?" + q;
paintRosterCount();
omrLinks(n);
if (!model || !pointsForPrint) return;
if (scoreError) { host.replaceChildren(el("p", "wisaa-muted", scoreError)); return; }
const marks = new Map(sel.map((id,i) => [id,points[i]]));
if (!n) {
host.replaceChildren(el("p", "wisaa-muted", "اختر سؤالًا واحدًا على الأقل لتظهر المعاينة."));
return;
}
const nodes = [];
const isEn = model.subject === "english" || model.subject === "step" || model.subject === "step_en" || /(?:^|-)english(?:-|$)|(?:^|-)step(?:-|$)/i.test(id) || isLatinText(model.items.slice(0, 4).map((x) => x.q).join(" "));
const optLet = isEn ? LET_EN : LET_AR;
const useEn = st.digits === "en" || isEn && st.digits !== "ar";
const fNum = (v) => useEn ? toEnDig(String(v)) : AR(String(v).replace(".", "٫"));
const mkScoreFrac = (v) => {
const s = el("span", "pv-m-score");
s.append(el("span", "pv-m-blank"), el("span", "", "/"), el("b", "", fNum(v)));
return s;
};
const mkGrades = () => {
const t = el("table"), r1 = el("tr"), r2 = el("tr");
["عدد الأسئلة", "درجة السؤال", "الدرجة الكلية", "درجة الطالب"].forEach((h) => r1.append(el("th", "", h)));
[num(n), points.every(p => p === points[0]) ? num(points[0]) : "متفاوتة حسب السؤال", num(total), ""].forEach((v) => r2.append(el("td", "", v)));
t.append(r1, r2);
return t;
};
if (isSaudi) {
const cliche = el("div", "pv-saudi-cliche");
cliche.dir = isEn ? "ltr" : "rtl";
const t1 = el("div", "pv-cliche-t1");
const colOrg = el("div", "pv-sh-col pv-sh-org");
const g1 = st.ministry && st.gov1 ? isEn && st.gov1 === DEF.gov1 ? "Kingdom of Saudi Arabia" : D(st.gov1) : "";
const g2 = st.ministry && st.gov2 ? D(st.gov2) : "";
if (g1) colOrg.append(el("div", "pv-sh-gov", g1));
if (g2) colOrg.append(el("div", "pv-sh-gov", g2));
const mkDotLine = (lbl, val) => {
if (val) return el("div", "pv-sh-line", lbl ? lbl + " " + val : val);
const row = el("div", "pv-sh-line pv-sh-fill-line");
row.append(el("span", "", lbl), el("span", "pv-dot-fill"));
return row;
};
colOrg.append(mkDotLine(isEn ? "Education Directorate:" : "إدارة التعليم بمنطقة", st.eduDir ? (isEn ? st.eduDir : D(st.eduDir)) : ""));
if (st.eduOffice) colOrg.append(el("div", "pv-sh-line", isEn ? st.eduOffice : D(st.eduOffice)));
colOrg.append(mkDotLine(isEn ? "School:" : "المدرسة:", st.school ? (isEn ? st.school : D(st.school)) : ""));
const colMid = el("div", "pv-sh-col pv-sh-m");
if (!isEn && st.basmala) colMid.append(el("div", "pv-sh-basmala", "بسم الله الرحمن الرحيم"));
if (st.logoDataUrl) {
const lg = document.createElement("img");
lg.className = "pv-sh-logo";
lg.src = st.logoDataUrl;
lg.alt = "";
colMid.append(lg);
}
colMid.append(el("h3", "", isEn ? docTitle() : D(docTitle())));
if (tplAr) colMid.append(el("span", "pv-sh-subtag", isEn ? st.tpl === "worksheet" ? "Worksheet" : "Practice Booklet" : tplAr.replace(/\s*·\s*$/, "")));
const enT = EN_TERM[st.term] || st.term, enR = EN_ROUND[st.round] || st.round, enY = toEnDig(st.year).replace(/هـ/g, "H").trim();
const termLine = isEn ? enT + (enR ? " (" + enR + ")" : "") + (enY ? " — " + enY : "") : D(st.term) + (st.round ? " (" + D(st.round) + ")" : "");
if (termLine) colMid.append(el("div", "pv-sh-meta", termLine));
if (!isEn && st.year) colMid.append(el("div", "pv-sh-meta", "العام الدراسي " + D(st.year)));
if (st.forms > 1) colMid.append(el("div", "pv-sh-form", isEn ? "(Form " + (EN_FORM[activeLabel] || activeLabel) + ")" : "(النموذج " + activeLabel + ")"));
const colMeta = el("div", "pv-sh-col pv-sh-meta-col");
const subV = st.subject || root.dataset.subject, grdV = st.grade || root.dataset.grade;
const perV = st.period ? isEn ? EN_PERIOD[st.period] || st.period : D(st.period) : "";
const durV = isEn ? toEnDig(st.duration || DEF.duration).replace(/دقائق|دقيقة/g, "min").replace(/ساعات|ساعة/g, "hr").trim() : D(st.duration || DEF.duration);
const estP = Math.max(1, Math.ceil(n / 8));
const kvRows = isEn ? [["Subject:", EN_SUBJ[subV] || subV], ["Grade:", EN_GRADE[grdV] || grdV], ["Day:", st.day || "............"], ["Date:", st.date || "    /    / 1448 H", 1], perV ? ["Period:", perV] : null, ["Time:", durV], ["Pages:", fNum(estP)]] : [["المادة :", D(subV)], ["الصف :", D(grdV)], ["اليوم :", st.day ? D(st.day) : "................"], ["التاريخ :", st.date ? D(st.date) : useEn ? "    /    / 1448 H" : "    /    / ١٤٤٨ هـ", 1], perV ? ["الفترة :", perV] : null, ["الزمن :", durV], ["عدد الصفحات :", fNum(estP)]];
kvRows.filter(Boolean).forEach(([k, v, nw]) => {
const d = el("div", "pv-sh-kv" + (nw ? " pv-sh-date-kv" : ""));
d.append(el("b", "", k), el("span", "", v));
colMeta.append(d);
});
t1.append(colOrg, colMid, colMeta);
cliche.append(t1);
if (st.student || st.names.length) {
const t2 = el("div", "pv-cliche-t2");
const sCells = isEn ? [["Student Name:", st.names[0] || ""], ["Class:", ""], ["Seat No.:", ""]] : [["اسم الطالب / الطالبة :", st.names[0] || ""], ["الصف / الفصل :", ""], ["رقم الجلوس :", ""]];
sCells.forEach(([k, v]) => {
const c = el("div", "pv-ss-cell"), f = el("span", "pv-ss-fill");
if (v) f.append(el("strong", "pv-name", v));
c.append(el("b", "", k), f);
t2.append(c);
});
cliche.append(t2);
}
if (st.sigTable) {
const mtbl = el("table", "pv-cliche-mirror pv-mirror--" + st.mirror);
const cg = document.createElement("colgroup");
const thead = document.createElement("thead"), tbody = document.createElement("tbody");
if (st.mirror === "detailed") {
["10%", "13%", "17%", "20%", "20%", "20%"].forEach((w) => {
const c = document.createElement("col");
c.style.width = w;
cg.append(c);
});
const h = isEn ? ["Q", "Mark", "Digits", "Words", "Grader Name & Sig.", "Reviewer Name & Sig.", "Auditor Name & Sig.", "Q1", "Total"] : ["السؤال", "الدرجة", "رقماً", "كتابةً", "اسم المصحح وتوقيعه", "اسم المراجع وتوقيعه", "اسم المدقق وتوقيعه", "س" + fNum(1), "المجموع"];
const r1 = el("tr"), r2 = el("tr");
const th0 = el("th", "", h[0]);
th0.rowSpan = 2;
const th1 = el("th", "", h[1]);
th1.colSpan = 2;
const th4 = el("th", "", h[4]);
th4.rowSpan = 2;
const th5 = el("th", "", h[5]);
th5.rowSpan = 2;
const th6 = el("th", "", h[6]);
th6.rowSpan = 2;
r1.append(th0, th1, th4, th5, th6);
r2.append(el("th", "", h[2]), el("th", "", h[3]));
thead.append(r1, r2);
const br = el("tr"), b0 = el("td");
b0.append(el("b", "", h[7]));
const b1 = el("td");
b1.append(mkScoreFrac(total));
br.append(b0, b1, el("td"), el("td"), el("td"), el("td"));
const trT = el("tr", "pv-sig-tot"), t0 = el("td");
t0.append(el("b", "", h[8]));
const t1c = el("td");
t1c.append(mkScoreFrac(total));
trT.append(t0, t1c, el("td"), el("td"), el("td"), el("td"));
tbody.append(br, trT);
} else {
["16%", "21%", "21%", "21%", "21%"].forEach((w) => {
const c = document.createElement("col");
c.style.width = w;
cg.append(c);
});
const h = isEn ? ["Mark (Digits)", "Mark (Words)", "Grader Name & Sig.", "Reviewer Name & Sig.", "Auditor Name & Sig."] : ["الدرجة رقماً", "الدرجة كتابةً", "اسم المصحح وتوقيعه", "اسم المراجع وتوقيعه", "اسم المدقق وتوقيعه"];
const hr = el("tr");
h.forEach((x) => hr.append(el("th", "", x)));
thead.append(hr);
const wr = el("tr", "pv-mirror-write"), w0 = el("td");
w0.append(mkScoreFrac(total));
wr.append(w0, el("td"), el("td"), el("td"), el("td"));
tbody.append(wr);
}
mtbl.append(cg, thead, tbody);
cliche.append(mtbl);
}
nodes.push(cliche);
const ban = el("div", "pv-sec-banner"), br1 = el("div", "pv-sec-r1");
if (isEn) ban.dir = "ltr";
const earnedCell = el("span", "pv-sec-earned");
earnedCell.append(el("span", "pv-sec-earn-lbl", isEn ? "Score" : "الدرجة"));
br1.append(el("strong", "", isEn ? "Question 1: Multiple Choice" : "السؤال الأول : الاختيار من متعدد"), earnedCell, el("span", "pv-sec-max", fNum(total) + " " + marksWord(total, isEn)));
ban.append(br1, el("div", "pv-sec-r2", isEn ? "Choose the correct answer for each of the following:" : "اختر الإجابة الصحيحة لكل فقرة مما يلي:"));
nodes.push(ban);
} else {
const head = el("div", "pv-head");
if (st.hdr === "full") {
const f = el("div", "pv-full");
f.append(el("span", "", "المدرسة: " + (st.school || "........................")), el("span", "", "المعلم/ة: " + (st.teacher || "....................")), el("span", "", "المادة: " + root.dataset.subject), el("span", "", "الصف: " + root.dataset.grade));
head.append(f);
}
const subP = el("p", "", (tplAr || "") + root.dataset.grade + " · " + root.dataset.subject + " · " + model.unitAr + " · عدد الأسئلة: " + num(n));
if (st.forms > 1) subP.append(document.createTextNode(" · رمز المطابقة: "), pairCodeEl(id, activeLabel));
head.append(el("h3", "", D(docTitle()) + (st.forms > 1 ? " — النموذج (" + activeLabel + ")" : "")), subP);
nodes.push(head);
if (st.student || st.names.length) {
const s = el("div", "pv-student");
const nm = el("span", "", "اسم الطالب/ة: ");
if (st.names.length) nm.append(el("strong", "pv-name", st.names[0]));
else nm.append("..............................");
s.append(nm, el("span", "", "الفصل: ......"), el("span", "", "التاريخ: ..../..../......"));
nodes.push(s);
}
if (st.grades && st.tpl === "exam") nodes.push(mkGrades());
}
const orderedItems = buildPreviewItems(model, sel, activeIdx);
const ol = el("ol");
if (isEn) ol.dir = "ltr";
let lastP = null, i = 0;
for (const it of orderedItems) {
if (it.p && it.p !== lastP && model.passages[it.p]) {
const ps = model.passages[it.p];
const li2 = el("li", "pv-pass");
if (isEn || isLatinText(ps.text || ps.title)) li2.dir = "ltr";
li2.append(el("strong", "", D(ps.title)), el("p", "", D(ps.text)));
ol.append(li2);
}
lastP = it.p || null;
const qLtr = isEn || isLatinText(it.q);
const li = el("li", "pv-q");
if (qLtr) li.dir = "ltr";
const p = el("p");
const qSpan = el("span");
appendMathText(qSpan, D(it.q), qLtr);
p.append(el("span", "pv-n", isEn && st.digits !== "ar" ? String(++i) : num(++i)), qSpan, el("small", "", " (" + fNum(marks.get(it.id)) + " " + marksWord(marks.get(it.id),isEn) + ")"));
li.append(p);
if (it.img) {
const im = el("img");
im.src = it.img;
im.alt = it.alt || "";
li.append(im);
}
const opts = el("div", "pv-opts");
it.o.forEach((o, k) => {
const s = el("span");
const oText = el("span");
const oStr = D(o);
const oLtr = qLtr || isLatinText(oStr);
if (oLtr) oText.dir = "ltr";
appendMathText(oText, oStr, oLtr);
s.append(el("b", "", optLet[k] || String(k + 1)), oText);
opts.append(s);
});
li.append(opts);
ol.append(li);
}
const src = root.dataset.source || "";
nodes.push(ol);
if (isSaudi) {
const cl = el("div", "pv-closing");
cl.dir = isEn ? "ltr" : "rtl";
cl.append(el("div", "pv-closing-ban", isEn ? "End of Questions — Best Wishes for Your Success" : "انتهت الأسئلة — مع تمنياتنا لكم بالتوفيق والنجاح"));
const sigs = el("div", "pv-closing-sigs");
sigs.append(
el("div", "", (isEn ? "Subject Teacher: " : "معلم/ة المادة: ") + (st.teacher || "..................")),
el("div", "", (isEn ? "School Principal: " : "مدير/ة المدرسة: ") + (st.principal || ".................."))
);
cl.append(sigs);
nodes.push(cl);
}
const foot = el("div", "pv-foot");
const footText = model.community && !isSaudi ? (src || "نموذج من معلم — مكتبة المجتمع") + " — للاستخدام المدرسي الداخلي" : "أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي";
foot.append(document.createTextNode(footText));
if (isSaudi && st.forms > 1) foot.append(document.createTextNode(" · "), pairCodeEl(id, activeLabel));
nodes.push(foot);
host.replaceChildren(...nodes);
};
const root = $("wc-print");
$("wc-partial-print")?.addEventListener("change", () => preview());
const id = root.dataset.model;
const enc = encodeURIComponent(id);
const picks = [...root.querySelectorAll(".wc-qpick input[type=checkbox]")];
const allIds = picks.map((p) => p.value);
const S_TERMS = { 1: "الفصل الدراسي الأول", 2: "الفصل الدراسي الثاني" };
const DEF = { gov1: "المملكة العربية السعودية", gov2: "", year: "١٤٤٨ هـ", round: "الدور الأول", period: "الأولى", term: S_TERMS[Number(root.dataset.term) >= 2 ? 2 : 1], duration: AR(Number(root.dataset.duration) || 45) + " دقيقة" };
const EN_FORM = { "أ": "A", "ب": "B", "ج": "C", "د": "D", "هـ": "E", "و": "F" };
const EN_TERM = { "الفصل الدراسي الأول": "First Term", "الفصل الدراسي الثاني": "Second Term" };
const EN_ROUND = { "الدور الأول": "First Session", "الدور الثاني": "Second Session" };
const EN_PERIOD = { "الأولى": "1st", "الثانية": "2nd", "الثالثة": "3rd" };
const EN_SUBJ = { "اللغة الإنجليزية": "English Language", "كفايات الإنجليزية (STEP)": "English (STEP)" };
const EN_GRADE = { "اختبار كفايات STEP": "STEP Proficiency" };
const toEnDig = (s) => String(s || "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
const marksWord = (v, en) => en ? v === 1 ? "Mark" : "Marks" : v === 1 ? "درجة" : v === 2 ? "درجتان" : v >= 3 && v <= 10 && Math.floor(v) === v ? "درجات" : "درجة";
const st = { hdr: "saudi", border: true, sigTable: true, ministry: false, basmala: true, mirror: "compact", logoDataUrl: readStoredLogo(), ...DEF, eduDir: "", eduOffice: "", school: "", teacher: "", principal: "", day: "", date: "", subject: "", grade: "", title: "", names: [], digits: "auto", font: "sans", color: "bw", grades: true, explain: true, student: true, omr: false, tpl: "exam", forms: 1, variant: "all", total: 0 };
let colorTouched = false;
const COLORS = { teal: "#1D4ED8", sky: "#0A1628", indigo: "#1E40AF", violet: "#5B21B6", rose: "#9F1239", amber: "#B45309", emerald: "#059669", bw: "#111111" };
const COLOR_AR = { teal: "أزرق وِساع", sky: "كحلي أكاديمي", indigo: "ليلي عميق", violet: "أرجواني هادئ", rose: "عنابي مدرسي", amber: "عنبري تراثي", emerald: "أخضر زمردي", bw: "أبيض وأسود — رسمي كلاسيكي" };
const LET_AR = ["أ", "ب", "ج", "د", "هـ", "و"];
const LET_EN = ["A", "B", "C", "D", "E", "F"];
const LET = LET_AR;
const FIXED_ORDER = /ما سبق|كلاهما|لا شيء مما|جميع الإجابات|كل ما ذكر/;
let model = null, pointsForPrint = null;
const pointsModuleUrl = new URL(document.currentScript?.src || "/wisaa/catalog-app.js", location.href);
pointsModuleUrl.pathname = "/wisaa/question-plan.mjs";
let rosterExtra = 0;
(function hydrateFromQuery() {
const sp = new URLSearchParams(location.search);
if (![...sp.keys()].length) return;
const rawSel = sp.get("sel");
if (rawSel !== null && rawSel !== "") {
const idxSet = new Set(rawSel.split(",").map((x) => Number(x)).filter((n) => Number.isInteger(n) && n >= 0 && n < picks.length));
if (idxSet.size) picks.forEach((p, i) => {
p.checked = idxSet.has(i);
});
}
const f = Number(sp.get("forms"));
if (Number.isInteger(f) && f >= 1 && f <= 4) {
st.forms = f;
const g = root.querySelector('.wisaa-seg[data-opt="forms"]');
const b = g && g.querySelector('[data-v="' + f + '"]');
if (b) setPressed(g, b);
}
const vRaw = sp.get("variant");
if (vRaw !== null && vRaw !== "" && vRaw !== "all") {
const vi = Number(vRaw);
if (Number.isInteger(vi) && vi >= 0 && vi < st.forms) st.variant = String(vi);
}
const tpl = sp.get("tpl");
if (tpl === "worksheet" || tpl === "booklet" || tpl === "exam") {
st.tpl = tpl;
const g = root.querySelector('.wisaa-seg[data-opt="tpl"]');
const b = g && g.querySelector('[data-v="' + tpl + '"]');
if (b) setPressed(g, b);
}
const hdrQ = sp.get("hdr") || (tpl === "saudi" ? "saudi" : "");
if (hdrQ === "simple" || hdrQ === "full" || hdrQ === "saudi") {
st.hdr = hdrQ;
const g = root.querySelector('.wisaa-seg[data-opt="hdr"]');
const b = g && g.querySelector('[data-v="' + hdrQ + '"]');
if (b) setPressed(g, b);
if (hdrQ !== "saudi") {
st.border = false; st.sigTable = false; st.ministry = false;
if (!sp.has("color")) syncColorUi("teal");
}
}
if (st.hdr === "saudi") {
st.border = sp.has("border") ? sp.get("border") === "1" : true;
st.sigTable = sp.has("sigTable") ? sp.get("sigTable") === "1" : st.tpl === "exam";
st.ministry = sp.has("ministry") ? sp.get("ministry") === "1" : false;
st.basmala = sp.has("basmala") ? sp.get("basmala") === "1" : true;
st.mirror = sp.get("mirror") === "detailed" ? "detailed" : "compact";
if (!sp.has("color")) syncColorUi("bw");
}
const TEXT_CAPS = { title: 120, school: 80, teacher: 60, eduDir: 80, eduOffice: 80, principal: 60, gov1: 60, gov2: 60, term: 40, year: 24, round: 30, day: 30, period: 24, duration: 30, date: 30, subject: 60, grade: 60 };
for (const k of Object.keys(TEXT_CAPS)) {
const hasK = k === "school" ? sp.has("schoolName") || sp.has("school") : sp.has(k);
if (!hasK) continue;
const rawV = k === "school" ? sp.get("schoolName") || sp.get("school") || "" : sp.get(k) || "";
const v = rawV.trim().slice(0, TEXT_CAPS[k]);
st[k] = v;
const inp = root.querySelector('input.wisaa-input[data-opt="' + k + '"]');
if (inp) inp.value = v;
}
syncSaudiUi();
const dig = sp.get("digits");
if (dig === "auto" || dig === "ar" || dig === "en") {
st.digits = dig;
const g = root.querySelector('.wisaa-seg[data-opt="digits"]');
const b = g && g.querySelector('[data-v="' + dig + '"]');
if (b) setPressed(g, b);
}
const font = sp.get("font");
st.font = ["sans", "naskh", "majalla", "traditional", "arial"].includes(font) ? font : "sans";
const fontGroup = root.querySelector('.wisaa-seg[data-opt="font"]');
const fontButton = fontGroup && fontGroup.querySelector('[data-v="' + st.font + '"]');
if (fontButton) setPressed(fontGroup, fontButton);
const col = sp.get("color");
if (col && COLORS[col]) {
colorTouched = true;
syncColorUi(col);
}
for (const k of ["grades", "explain", "student", "omr"]) {
if (sp.has(k)) {
st[k] = sp.get(k) === "1";
const inp = root.querySelector('.wc-toggle input[data-opt="' + k + '"]');
if (inp) inp.checked = st[k];
}
}
const tot = Number(sp.get("total"));
if (sp.has("total")) {
st.total = tot;
const preset = $("wc-total").querySelector('[data-total="' + tot + '"]');
if (preset) setPressed($("wc-total"), preset);
else {
$("wc-total").querySelectorAll("button").forEach((b) => {
b.setAttribute("aria-pressed", "false");
b.classList.remove("is-on");
});
$("wc-total-custom").value = String(tot);
}
}
})();
const selected = () => picks.filter((p) => p.checked).map((p) => p.value);
const D = (s) => st.digits === "ar" ? String(s).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]) : st.digits === "en" ? String(s).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))) : String(s);
const num = (n) => st.digits === "en" ? String(n) : AR(n);
const docTitle = () => st.title || root.dataset.title;
picks.forEach((p) => p.addEventListener("change", preview));
$("wc-sel-all").addEventListener("click", () => {
const all = selected().length !== allIds.length;
picks.forEach((p) => {
p.checked = all;
});
preview();
});
root.querySelectorAll(".wisaa-seg[data-opt]").forEach((g) => g.addEventListener("click", (e) => {
const b = e.target.closest("button");
if (!b) return;
setPressed(g, b);
const k = g.dataset.opt;
st[k] = k === "forms" ? Number(b.dataset.v) : b.dataset.v;
if (k === "hdr") {
if (st.hdr === "saudi") {
st.border = true;
st.sigTable = st.tpl === "exam";
st.ministry = false;
st.basmala = true;
if (!colorTouched) syncColorUi("bw");
} else {
st.border = false;
st.sigTable = false;
st.ministry = false;
if (!colorTouched) syncColorUi("teal");
}
syncSaudiUi();
} else if (k === "tpl" && st.hdr === "saudi") {
st.sigTable = st.tpl === "exam";
syncSaudiUi();
}
preview();
}));
root.querySelectorAll("input.wisaa-input[data-opt]").forEach((i) => i.addEventListener("input", () => {
st[i.dataset.opt] = i.value.trim();
preview();
}));
root.querySelectorAll(".wc-toggle input[data-opt]").forEach((i) => i.addEventListener("change", () => {
st[i.dataset.opt] = i.checked;
if (i.dataset.opt === "sigTable") syncSaudiUi();
preview();
}));
const logoFile = $("wc-logo-file"), logoRm = $("wc-logo-rm");
if (logoFile) logoFile.addEventListener("change", () => {
const f = logoFile.files && logoFile.files[0];
if (!f) return;
resizeLogoFile(f, (dataUrl, err) => {
if (err) {
syncLogoUi(err);
return;
}
st.logoDataUrl = dataUrl;
saveStoredLogo(dataUrl);
syncLogoUi("تم تحميل الشعار (محليًا على جهازك فقط).");
preview();
});
});
if (logoRm) logoRm.addEventListener("click", () => {
st.logoDataUrl = "";
saveStoredLogo("");
if (logoFile) logoFile.value = "";
syncLogoUi("تمت إزالة الشعار — الكليشة خالية من أي شعار.");
preview();
});
root.querySelector(".wc-swatches").addEventListener("click", (e) => {
const b = e.target.closest("button");
if (!b) return;
colorTouched = true;
syncColorUi(b.dataset.color);
preview();
});
$("wc-total").addEventListener("click", (e) => {
const b = e.target.closest("button");
if (!b) return;
setPressed($("wc-total"), b);
st.total = Number(b.dataset.total) || 0;
$("wc-total-custom").value = "";
preview();
});
$("wc-total-custom").addEventListener("input", (e) => {
const raw = e.target.value.trim();
if (!raw) {
st.total = 0;
const def = $("wc-total").querySelector('[data-total="0"]');
if (def) setPressed($("wc-total"), def);
preview();
return;
}
st.total = Number(raw);
$("wc-total").querySelectorAll("button").forEach((b) => {
b.setAttribute("aria-pressed", "false");
b.classList.remove("is-on");
});
preview();
});
root.querySelector(".wc-exports").addEventListener("click", (e) => {
const a = e.target.closest(".wc-exp");
if (a && a.getAttribute("aria-disabled") === "true") {
e.preventDefault();
e.stopImmediatePropagation();
}
}, true);
const roster = $("wc-roster");
roster.addEventListener("input", () => {
const lines = roster.value.split(/\r?\n|،|,/).map((s) => s.replace(/\s+/g, " ").trim().slice(0, 60)).filter(Boolean);
st.names = lines.slice(0, 60);
rosterExtra = lines.length - st.names.length;
preview();
});
const expKeyBtn = $("wc-exp-key");
const expFormsBtn = $("wc-exp-forms");
expKeyBtn.addEventListener("click", () => download("/api/wisaa/catalog/model/" + enc + "/key.docx?" + qs(), $("wc-exp-msg"), "wisaa-answer-key.docx", expKeyBtn));
expFormsBtn.addEventListener("click", () => download("/api/wisaa/catalog/model/" + enc + "/forms.zip?" + qs(), $("wc-exp-msg"), "wisaa-forms.zip", expFormsBtn));
syncSaudiUi();
preview();
Promise.all([getJson("/api/wisaa/catalog/model/" + enc), import(pointsModuleUrl.href)]).then(([r,engine]) => {
if (!r.ok || !r.data.model) throw new Error("preview_unavailable");
model = r.data.model;
pointsForPrint = engine.distributeProportionalPoints;
preview();
}).catch(() => $("wc-prev").replaceChildren(el("p", "wisaa-muted", "تعذّر تحميل معاينة الدرجات. حدّث الصفحة قبل التصدير.")));
}
if (page === "catalog-library") {
const lib = ensureLib();
const gInit = $("wc-guest");
if (gInit && !gInit.dataset.wisaaSignedIn) gInit.textContent = "جارٍ التحقق من الحساب…";
const set = (k, v) => {
const b = document.querySelector('[data-stat="' + k + '"]');
if (b) b.textContent = v;
};
const completedHistory = lib.history.some(h => h && (h.complete === true || h.complete === undefined && typeof h.pct === "number"));
const hasStats = (Number(lib.tests) || 0) > 0 || completedHistory || (Number(lib.xp) || 0) > 0 || (Number(lib.streak) || 0) > 0;
const statsWrap = document.querySelector(".wc-stat-tiles");
if (statsWrap) statsWrap.dataset.emptyStats = hasStats ? "0" : "1";
set("tests", (Number(lib.tests) || 0) > 0 ? AR(lib.tests) : "لا اختبارات");
set("best", completedHistory ? AR(lib.best) + " ٪" : "بلا تقييم");
set("xp", (Number(lib.xp) || 0) > 0 ? AR(lib.xp) : "بلا نقاط");
set("streak", (Number(lib.streak) || 0) > 0 ? AR(lib.streak) + " يوم" : "لم يبدأ");
const pageH1 = document.querySelector(".wisaa-banner h1, .wc-page-head h1, main h1");
if (pageH1 && /سجل التدريب|المكتبة/.test(pageH1.textContent || "")) pageH1.textContent = "اختباراتي وسجلّي";
const teacherSec = $("wc-lib-teacher");
if (teacherSec) {
teacherSec.hidden = false;
teacherSec.dataset.libSurface = "personal";
}
const hist = $("wc-lib-history");
const list = lib.history.slice(0, 50);
$("wc-lib-empty").hidden = list.length > 0;
$("wc-lib-clear").hidden = !list.length;
hist.replaceChildren(...list.map((h) => {
const a = el("a", "wisaa-list-card");
a.href = "/wisaa/model/" + encodeURIComponent(h.modelId);
const weighted = typeof h.earnedPoints === "number" && typeof h.maxPoints === "number";
const partial = weighted && h.complete === false;
const shownPct = partial ? h.answeredPct : h.pct;
const tile = el("span", "wisaa-num-tile", AR(weighted ? h.earnedPoints : h.score));
tile.title = weighted ? "النقاط المكتسبة" : "الإجابات الصحيحة";
const txt = el("span");
const scoreText = weighted ? AR(h.earnedPoints) + " من " + AR(partial ? h.answeredPoints : h.maxPoints) + " نقطة" + (partial ? " · غير مكتمل (" + AR(h.answered) + " من " + AR(h.total) + " سؤال)" : " · مكتمل") : AR(h.score) + " من " + AR(h.total) + " صحيح";
txt.append(el("strong", "", h.title || h.modelId), el("small", "", fmtDate(h.at) + " · " + scoreText + " · " + AR(Math.floor((h.timeSec || 0) / 60)) + ":" + AR(String((h.timeSec || 0) % 60).padStart(2, "0")) + " دقيقة"));
const sc = el("span", "wc-hist-score wstu-pct" + (!partial && shownPct !== null && shownPct < 50 ? " is-low" : ""), shownPct === null ? "—" : AR(shownPct) + " ٪" + (partial ? " من المجاب" : ""));
sc.dir = "rtl";
a.append(tile, txt, sc);
return a;
}));
function fallbackConfirm(msg) {
return new Promise((resolve) => {
const dlg = document.createElement("dialog");
dlg.className = "wui-modal";
dlg.dir = "rtl";
const body = el("div", "wui-modal-body");
body.append(el("p", "wui-modal-msg", msg));
const acts = el("div", "wui-modal-actions");
const okB = el("button", "wisaa-btn wui-btn-danger", "مسح السجل");
okB.type = "button";
const noB = el("button", "wisaa-btn wisaa-btn-secondary", "إلغاء");
noB.type = "button";
const done = (v) => { dlg.remove(); resolve(v); };
okB.addEventListener("click", () => done(true));
noB.addEventListener("click", () => done(false));
dlg.addEventListener("cancel", (e) => { e.preventDefault(); done(false); });
acts.append(okB, noB);
dlg.append(body, acts);
document.body.append(dlg);
if (typeof dlg.showModal === "function") dlg.showModal();
else dlg.setAttribute("open", "");
noB.focus();
});
}
$("wc-lib-clear").addEventListener("click", async () => {
const ui = window.WisaaUI;
const msg = "هل تريد مسح سجل الاختبارات المحفوظ على هذا الجهاز؟ لا يمكن التراجع عن هذه الخطوة.";
const ok = ui && typeof ui.confirm === "function" ? await ui.confirm(msg, { title: "مسح سجل الاختبارات", okLabel: "مسح السجل", cancelLabel: "إلغاء", danger: true }) : await fallbackConfirm(msg);
if (!ok) return;
const l = ensureLib();
l.history = [];
l.tests = 0;
l.best = 0;
l.xp = 0;
l.streak = 0;
l.lastDay = "";
LS.set(LIB_KEY, l);
if (ui && typeof ui.toast === "function") ui.toast("تم مسح سجل الاختبارات من هذا الجهاز.", "ok");
setTimeout(() => location.reload(), 220);
});
me().then((t) => {
const gEl = $("wc-guest");
const teacherSec = $("wc-lib-teacher");
if (teacherSec) teacherSec.hidden = false;
if (t) {
if (gEl) {
gEl.dataset.wisaaSignedIn = "1";
gEl.textContent = t.name ? "المعلم: " + t.name : "حساب معلم مسجّل";
}
} else if (gEl && !gEl.dataset.wisaaSignedIn) {
gEl.textContent = "وضع الزائر · حفظ محلي على هذا الجهاز";
}
});
}
if (page === "catalog-my") {
const tabs = $("wc-my-tabs");
let mineLoaded = false;
let mineItems = [], mineSeq = 0, mineScope = '';
tabs.addEventListener("click", (e) => {
const b = e.target.closest("button");
if (!b) return;
setPressed(tabs, b);
tabs.querySelectorAll("button").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
$("wc-my-saved").hidden = b.dataset.tab !== "saved";
$("wc-my-mine").hidden = b.dataset.tab !== "mine";
if (b.dataset.tab === "mine" && !mineLoaded) {
mineLoaded = true;
loadMine();
}
});
const saved = LS.get(SAVED_KEY, []);
$("wc-my-saved-grid").replaceChildren(...saved.map(savedCard));
$("wc-my-saved-empty").hidden = saved.length > 0;
async function loadMine(retried, cursor = '') {
const body = $("wc-my-mine-body");
const seq = ++mineSeq;
const t = await me();
if (!t) {
body.replaceChildren(signInBox("مشاركاتك محفوظة في حساب المعلم."));
return;
}
const scope = String(t.teacherId || '') + ':' + selectedSchool();
if (scope !== mineScope) cursor = '';
const params = new URLSearchParams({mine:'1'});
if (cursor) params.set('cursor',cursor);
const r = await getJson("/api/wisaa/library?" + params.toString(), { scoped: true });
if (seq !== mineSeq) return;
if (r.status === 403 && selectedSchool() && !retried) {
try {
localStorage.removeItem(SCOPE_KEY);
} catch (e) {
}
return loadMine(true);
}
if (!r.ok) {
if (cursor) { if (window.WisaaUI) window.WisaaUI.toast('تعذّر تحميل المزيد. حاول مرة أخرى.','error'); return; }
body.replaceChildren(el('p','wisaa-muted','تعذّر تحميل مشاركاتك. أعد فتح القسم للمحاولة مجددًا.')); mineLoaded=false;return;
}
mineScope = scope;
const unique = new Map((cursor ? mineItems : []).map(item=>[item.id,item]));
(r.data && r.data.items || []).filter((it) => !t.teacherId || it.ownerId === t.teacherId).forEach(item=>unique.set(item.id,item));
const items = mineItems = [...unique.values()];
if (!items.length) {
const empty = el("div", "wisaa-empty");
empty.append(el("strong", "", "لم تشارك أي نموذج بعد"), el("p", "", "احفظ نموذجك في «اختباراتي» ثم انشره للمدرسة أو المجتمع."));
const a = el("a", "wisaa-btn wisaa-btn-primary", "افتح اختباراتي");
a.href = "/wisaa/teacher-tools#lib-card";
empty.append(a);
body.replaceChildren(empty);
return;
}
const VIS = { private: "خاص", school: "المدرسة", community: "المجتمع" };
const REV = { draft: "مسودة", pending_review: "بانتظار المراجعة", published: "منشور", flagged: "مُبلّغ عنه" };
const wrap = el("div", "wisaa-list-cards");
items.forEach((it) => {
const a = el("a", "wisaa-list-card");
a.href = it.visibility === "community" && it.reviewStatus === "published" && (it.kind === "form" || it.kind === "collection") ? "/wisaa/model/" + encodeURIComponent(it.id) : "/wisaa/teacher-tools#lib-card";
const txt = el("span");
txt.append(el("strong", "", it.title), el("small", "", (KIND_AR[it.kind] || it.kind) + " · " + (VIS[it.visibility] || it.visibility) + " · " + (REV[it.reviewStatus] || it.reviewStatus) + " · " + fmtDate(it.updatedAt)));
a.append(el("span", "wisaa-num-tile", KIND_AR[it.kind] ? KIND_AR[it.kind].slice(0, 1) : "•"), txt);
wrap.append(a);
});
const more = r.data.hasMore && r.data.nextCursor ? el('button','wisaa-btn wisaa-btn-secondary','تحميل المزيد من مشاركاتي') : null;
if (more) { more.type='button';more.addEventListener('click',async()=>{more.disabled=true;try {await loadMine(false,r.data.nextCursor);}finally{more.disabled=false;}}); }
body.replaceChildren(wrap,...(more?[more]:[]));
}
}
if (page === "student-space" && $("wc-student-cockpit")) {
const cockpitEl = $("wc-student-cockpit");
const lib = LS.get(LIB_KEY, {}) || {};
const cat = LS.get("wisaa_catalog_v1", {}) || {};
const wl = LS.get("wisaa_wordlab_v1", {}) || {};
const learnLast = LS.get("wisaa_learn_last", null);
const recentPages = LS.get("wisaa_recent_pages", []);
const dayIso = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
let wlStreak = 0;
if (Array.isArray(wl.days) && wl.days.length) {
const setD = new Set(wl.days);
const now = new Date();
let cursor = setD.has(dayIso(now)) ? now : new Date(now.getTime() - 864e5);
while (setD.has(dayIso(cursor))) {
wlStreak++;
cursor = new Date(cursor.getTime() - 864e5);
}
}
const tests = (Number(lib.tests) || 0) + (Number(cat.tests) || 0);
const best = Math.max(Number(lib.best) || 0, Number(cat.best) || 0);
const xp = (Number(lib.xp) || 0) + (Number(cat.xp) || 0) + (Number(wl.xp) || 0);
const streak = Math.max(Number(lib.streak) || 0, Number(cat.streak) || 0, wlStreak);
const wordsDone = (Array.isArray(wl.words) ? wl.words.length : 0) + (Number(wl.roundsCompleted) || 0);
const hasProgress = tests > 0 || xp > 0 || wordsDone > 0 || streak > 0;
const level = Math.floor(xp / 100) + 1;
const inLevel = xp % 100;
const rem = 100 - inLevel;
const ringPct = hasProgress ? Math.max(10, inLevel) : 8;
const arc = $("wstu-ring-arc");
if (arc) arc.setAttribute("stroke-dashoffset", (226.2 * (1 - ringPct / 100)).toFixed(1));
const ringEl = $("wstu-ring");
if (ringEl) ringEl.setAttribute("aria-label", hasProgress ? "المستوى " + AR(level) + " — " + AR(xp) + " نقطة خبرة" : "المستوى ١ — بداية الرحلة");
const setTxt = (id, v) => { const n = $(id); if (n) n.textContent = v; };
const freshPills = $("wstu-fresh-pills");
const statsGrid = $("wstu-stats-grid");
cockpitEl.classList.toggle("is-fresh", !hasProgress);
if (freshPills) freshPills.hidden = hasProgress;
if (statsGrid) statsGrid.hidden = !hasProgress;
setTxt("wstu-lvl", AR(level));
const sp = $("wstu-streak-pill");
if (hasProgress) {
setTxt("wstu-cockpit-h", "لوحة إتقانك اليومية");
setTxt("wstu-xp", AR(xp) + " نقطة خبرة");
setTxt("wstu-xp-next", "متبقي " + AR(rem) + " للمستوى " + AR(level + 1));
setTxt("wstu-streak", AR(streak));
setTxt("wstu-streak-lbl", streak === 1 ? "يوم متتالي" : streak === 2 ? "يومان متتاليان" : streak >= 3 && streak <= 10 ? "أيام متتالية" : "يومًا متتاليًا");
if (sp) sp.classList.toggle("is-hot", streak > 0);
setTxt("wstu-tests", AR(tests));
const bestEl = $("wstu-best");
if (bestEl) {
bestEl.dir = "rtl";
bestEl.textContent = tests > 0 ? AR(best) + " ٪" : "—";
}
setTxt("wstu-words", AR(wordsDone));
} else {
setTxt("wstu-cockpit-h", "ابدأ أول تحدٍّ اليوم — ٣ دقائق");
setTxt("wstu-xp", "خطوتك الأولى");
setTxt("wstu-xp-next", "كل إجابة صحيحة تمنحك +١٠ نقاط خبرة");
setTxt("wstu-streak", "جديد");
setTxt("wstu-streak-lbl", "ابدأ سلسلتك");
if (sp) sp.classList.remove("is-hot");
}
const cands = [];
const hist0 = Array.isArray(lib.history) ? lib.history.find((x) => x && typeof x.modelId === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(x.modelId)) : null;
if (hist0) cands.push({ href: "/wisaa/model/" + encodeURIComponent(hist0.modelId) + "/play", sub: clipS(hist0.title || hist0.modelId, 46) + (Number.isFinite(hist0.pct) ? " · " + AR(Math.round(hist0.pct)) + " ٪" : ""), at: Number(hist0.at) || 1 });
if (learnLast && learnLast.itemId) cands.push({ href: "/wisaa/learn", sub: "التدريب اليومي ودفتر الأخطاء", at: Number(learnLast.at) || 1 });
const STUDENT_RESUME_RE = /^\/wisaa\/(?:learn|exam|browse|model|category|language-lab|wordlab|initiatives|initiative|live\/join|library|summary|summaries)(?:[/?#]|$)/;
if (Array.isArray(recentPages)) {
const rp = recentPages.find((p) => p && typeof p.href === "string" && STUDENT_RESUME_RE.test(p.href));
if (rp) {
const cleanTitle = String(rp.title || "آخر صفحة زرتها").replace(/مكتبتي/g, "اختباراتي");
cands.push({ href: rp.href, sub: clipS(cleanTitle, 46), at: Number(rp.at) || 1 });
}
}
cands.sort((a, b) => b.at - a.at);
if (cands.length) {
const btn = $("wstu-resume-btn");
if (btn) {
btn.href = cands[0].href;
btn.classList.add("is-resume");
}
setTxt("wstu-resume-title", "استأنف آخر نشاط");
setTxt("wstu-resume-sub", cands[0].sub);
}
if (learnLast && learnLast.itemId) setTxt("wstu-due-text", "المراجعة المتباعدة · تابع دفتر أخطائك");
getJson("/api/wisaa/learn/queue?probe=1").then((r) => {
if (!r.ok || !r.data || r.data.active === false || !Array.isArray(r.data.notebook)) return;
const due = r.data.notebook.filter((n) => n && n.due).length;
const dueLink = $("wstu-due-link");
if (due > 0) {
setTxt("wstu-due-text", "مراجعة مستحقة الآن (" + AR(due) + ") · راجع في التدريب اليومي");
if (dueLink) dueLink.classList.add("is-due");
} else if (r.data.notebook.length > 0) {
setTxt("wstu-due-text", "دفتر المراجعة (" + AR(r.data.notebook.length) + ") · لا مراجعات متأخرة اليوم");
}
});
}
if (page === "hub") {
document.querySelectorAll(".wh-launch-txt strong, .wh-flow-step small, .wh-step small, .wh-steps small, main small").forEach((node) => {
const t = node.textContent || "";
if (t.includes("صحّح OMR")) node.textContent = t.replace("صحّح OMR", "صحّح ورقة التظليل (OMR)");
else if (t.trim() === "OMR وجلسة صفية") node.textContent = "ورقة التظليل (OMR) وجلسة صفية";
});
const headerSec = document.querySelector(".wh-header");
if (headerSec && !$("wh-prompt-studio")) {
const STARTER_CHIPS = [
"نهائي إنجليزي خامس",
"رياضيات سادس",
"اختبار قصير لغتي",
"مركزي علوم ثالث متوسط"
];
const readActiveDraft = () => {
// The hub has no verified actor/school at this point. Restoration and its
// private title are handled by /wisaa/create after the account probe.
return null;
};
const studio = el("div", "wh-prompt-studio");
studio.id = "wh-prompt-studio";
const activeDraft = readActiveDraft();
let resumeBanner = null;
if (activeDraft) {
resumeBanner = el("div", "wh-resume-banner");
resumeBanner.id = "wh-resume-banner";
resumeBanner.setAttribute("role", "region");
resumeBanner.setAttribute("aria-label", "استئناف المسودة المحفوظة");
const rbCopy = el("div", "wh-rb-copy");
rbCopy.append(
el("strong", "", "لديك مسودة محفوظة: " + (activeDraft.title || "اختبار قيد الإعداد")),
el("small", "", activeDraft.count ? ("المحفوظة على جهازك: " + nQ(activeDraft.count)) : "جاهزة للاستكمال من حيث توقفت")
);
const rbActs = el("div", "wh-rb-acts");
const rbOpen = el("a", "wisaa-btn wisaa-btn-primary wh-rb-btn", "أكمل مسودتك");
rbOpen.href = "/wisaa/create";
const rbClear = el("button", "wisaa-btn wisaa-btn-ghost wh-rb-new", "بدء اختبار جديد");
rbClear.type = "button";
rbClear.addEventListener("click", () => {
try { localStorage.removeItem("wisaa_create_v1"); sessionStorage.removeItem("wisaa_create_v1"); } catch (e) {}
resumeBanner.remove();
const inpEl = document.getElementById("wh-prompt-input");
if (inpEl) inpEl.focus();
});
rbActs.append(rbOpen, rbClear);
resumeBanner.append(rbCopy, rbActs);
}
const headRow = el("div", "wh-ps-head");
const lbl = el("label", "wh-ps-label", "وش اختبارك اليوم؟");
lbl.htmlFor = "wh-prompt-input";
const links = el("div", "wh-ps-links");
const typesLink = el("a", "wh-ps-pill wh-ps-pill--types", "تحديد الأنواع والأعداد");
typesLink.href = "/wisaa/create?mode=types";
const studentLink = el("a", "wh-ps-pill wh-ps-pill--student", "دخول طالب");
studentLink.href = "/wisaa/exam";
links.append(typesLink, studentLink);
headRow.append(lbl, links);

const form = el("form", "wh-ps-form");
form.id = "wh-prompt-form";
form.setAttribute("novalidate", "");
const input = el("input", "wh-ps-input");
input.id = "wh-prompt-input";
input.type = "search";
input.name = "prompt";
input.dir = "rtl";
input.autocomplete = "off";
input.placeholder = "مثال: نهائي إنجليزي خامس ف١ من ٢٠ سؤالًا";
input.setAttribute("aria-label", "اكتب وصف اختبارك المطلوب بالعربية");
const submitBtn = el("button", "wisaa-btn wisaa-btn-primary wh-ps-submit", "جهّز مسودتي");
submitBtn.id = "wh-prompt-submit";
submitBtn.type = "submit";
form.append(input, submitBtn);

const chipsRow = el("div", "wh-ps-chips");
chipsRow.setAttribute("role", "group");
chipsRow.setAttribute("aria-label", "أمثلة جاهزة للبدء السريع");
STARTER_CHIPS.forEach((chipText) => {
const chipBtn = el("button", "wh-ps-chip", chipText);
chipBtn.type = "button";
chipBtn.addEventListener("click", () => {
input.value = chipText;
input.focus();
schedulePromptPreview(chipText);
});
chipsRow.append(chipBtn);
});

const previewBox = el("div", "wh-ps-preview");
previewBox.id = "wh-prompt-preview";
previewBox.hidden = true;
previewBox.setAttribute("aria-live", "polite");

studio.append(headRow, form, chipsRow, previewBox);
const headerTop = headerSec.querySelector(".wh-header-top");
if (headerTop && headerTop.nextSibling) {
if (resumeBanner) headerSec.insertBefore(resumeBanner, headerTop.nextSibling);
headerSec.insertBefore(studio, headerTop.nextSibling);
if (resumeBanner) headerSec.insertBefore(resumeBanner, studio);
} else {
if (resumeBanner) headerSec.append(resumeBanner);
headerSec.append(studio);
}

let psTimer = 0;
let psReq = 0;
const SUBJ_AR_MAP = { math: "الرياضيات", reading: "لغتي", science: "العلوم", english: "اللغة الإنجليزية", islamic: "الدراسات الإسلامية", social: "الدراسات الاجتماعية", digital: "المهارات الرقمية", physics: "الفيزياء", chemistry: "الكيمياء", biology: "الأحياء", business: "إدارة الأعمال", critical: "التفكير الناقد", art: "التربية الفنية", step_en: "كفايات STEP" };
const GRADE_AR_MAP = { p1: "أول ابتدائي", p2: "ثاني ابتدائي", p3: "ثالث ابتدائي", p4: "رابع ابتدائي", p5: "خامس ابتدائي", p6: "سادس ابتدائي", m1: "أول متوسط", m2: "ثاني متوسط", m3: "ثالث متوسط", s1: "أول ثانوي", s2: "ثاني ثانوي", s3: "ثالث ثانوي" };
const normPromptAr = (raw) => String(raw || "")
  .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
  .replace(/[أإآٱ]/g, "ا")
  .replace(/ة/g, "ه")
  .replace(/[ىئئی]/g, "ي")
  .replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) & 15))
  .replace(/٫/g, ".")
  .replace(/\s+/g, " ")
  .trim();
const parseArWordNum = (phrase) => {
  const s = normPromptAr(phrase);
  if (!s) return null;
  if (/^\d+(?:\.\d+)?$/.test(s)) return Number(s);
  const ones = { واحد: 1, واحده: 1, اثنان: 2, اثنين: 2, ثنتين: 2, ثلاث: 3, ثلاثه: 3, اربع: 4, اربعه: 4, خمس: 5, خمسه: 5, ست: 6, سته: 6, سبع: 7, سبعه: 7, ثمان: 8, ثماني: 8, ثمانيه: 8, تسع: 9, تسعه: 9, عشر: 10, عشره: 10 };
  const teens = { "احد عشر": 11, "احدي عشره": 11, "اثنا عشر": 12, "اثني عشر": 12, "ثلاثه عشر": 13, "ثلاث عشره": 13, "اربعه عشر": 14, "اربع عشره": 14, "خمسه عشر": 15, "خمس عشره": 15, "خمستعش": 15, "سته عشر": 16, "ست عشره": 16, "سبعه عشر": 17, "سبع عشره": 17, "ثمانيه عشر": 18, "ثماني عشره": 18, "تسعه عشر": 19, "تسع عشره": 19 };
  const tens = { عشرون: 20, عشرين: 20, ثلاثون: 30, ثلاثين: 30, اربعون: 40, اربعين: 40, خمسون: 50, خمسين: 50, ستون: 60, ستين: 60, سبعون: 70, سبعين: 70, ثمانون: 80, ثمانين: 80, تسعون: 90, تسعين: 90, ميه: 100, مئه: 100, مايه: 100 };
  if (teens[s] != null) return teens[s];
  if (tens[s] != null) return tens[s];
  if (ones[s] != null) return ones[s];
  const comp = /^(\S+)\s+و\s*(\S+)$/.exec(s);
  if (comp && ones[comp[1]] != null && tens[comp[2]] != null) return ones[comp[1]] + tens[comp[2]];
  return null;
};
const enrichClientIntent = (rawQuery, data) => {
  const srv = data && data.intent && typeof data.intent === "object" ? data.intent : {};
  const hasServerV7Parser = Boolean(
    data && (
      Object.prototype.hasOwnProperty.call(srv, "edition")
      || Object.prototype.hasOwnProperty.call(data, "requestedEdition")
      || Object.prototype.hasOwnProperty.call(data, "editionMismatch")
    )
  );
  const qn = normPromptAr(rawQuery);
  const out = {
    grade: srv.grade || null,
    subject: srv.subject || null,
    semester: srv.semester === 1 || srv.semester === 2 ? srv.semester : null,
    edition: srv.edition ? String(srv.edition).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))) : (data && data.requestedEdition ? String(data.requestedEdition) : null),
    questionCount: Number(srv.questionCount) > 0 ? Number(srv.questionCount) : null,
    totalPoints: Number(srv.totalPoints) > 0 ? Number(srv.totalPoints) : null,
    variants: Number(srv.variants) > 0 ? Math.min(4, Number(srv.variants)) : null,
    includeKey: typeof srv.includeKey === "boolean" ? srv.includeKey : null,
    examType: srv.examType || null,
    conflict: srv.conflict && typeof srv.conflict === "object" ? srv.conflict : null,
    editionMismatch: Boolean(data && data.editionMismatch),
  };
  if (out.conflict && out.conflict.field === "includeKey") out.includeKey = null;
  // When authoritative server V7 parser (Role 2) responded, NEVER overwrite or clear server intent/conflict.
  if (hasServerV7Parser) return out;
  if (!out.edition) {
    const edM = /(?:طبعه|منهج|نسخه)\s*(144[6-9]|202[4-9])|(144[6-9])\s*ه/.exec(qn);
    if (edM) out.edition = edM[1] || edM[2];
  }
  if (out.edition && out.edition !== "1447") out.editionMismatch = true;
  if (!out.totalPoints) {
    const pAttached = /(?:^|\s)(?:ب|من|علي|درجته|مجموعه)\s*(\d+(?:\.\d+)?)\s*(?:درجه|درجات|نقطه|نقاط)(?=\s|$|[،,])/.exec(qn)
      || /(?:^|\s)ب(\d+(?:\.\d+)?)\s*(?:درجه|درجات|نقطه|نقاط)(?=\s|$|[،,])/.exec(qn);
    if (pAttached && Number(pAttached[1]) > 0) out.totalPoints = Number(pAttached[1]);
    else {
      const pWord = /(?:^|\s)(?:و)?((?:احد|احدي|اثنا|اثني|ثلاثه?|اربعه?|خمسه?|سته?|سبعه?|ثماني?ه?|تسعه?)\s+(?:عشره?|و(?:عشر|ثلاث|اربع|خمس|ست|سبع|ثمان|تسع)(?:ون|ين))|(?:عشر|ثلاث|اربع|خمس|ست|سبع|ثمان|تسع)(?:ون|ين)|م[يئ]ه|خمسه?|عشره?)\s*(?:درجه|درجات|نقطه|نقاط)(?=\s|$|[،,])/.exec(qn);
      const pv = pWord ? parseArWordNum(pWord[1]) : null;
      if (pv) out.totalPoints = pv;
    }
  }
  if (!out.questionCount) {
    const qWord = /(?:^|\s)(?:من\s+)?((?:احد|احدي|اثنا|اثني|ثلاثه?|اربعه?|خمسه?|سته?|سبعه?|ثماني?ه?|تسعه?)\s+(?:عشره?|و(?:عشر|ثلاث|اربع|خمس|ست|سبع|ثمان|تسع)(?:ون|ين))|(?:عشر|ثلاث|اربع|خمس|ست|سبع|ثمان|تسع)(?:ون|ين)|خمستعش|عشره?|خمسه?)\s*(?:سوالا?|اسيله|فقره|فقرات)(?=\s|$|[،,])/.exec(qn);
    const qv = qWord ? parseArWordNum(qWord[1]) : null;
    if (qv) out.questionCount = qv;
  }
  if (!(out.conflict && out.conflict.field === "includeKey")) {
    const negKeyRe = /(?:^|\s)(?:و)?(?:بدون|بلا|دون|من\s*غير|لا\s*تحط|ما\s*ابي)\s*(?:ال)?(?:نموذج\s*(?:ال)?(?:اجابه|حل)|حل|مفتاح|اجابه|اجابات)(?=\s|$|[،,])|(?:^|\s)وبدونه(?=\s|$|[،,])/;
    const hasNegKey = negKeyRe.test(qn);
    const qWithoutNegKey = qn.replace(new RegExp(negKeyRe.source, "g"), " ");
    const hasPosKey = /(?:^|\s)(?:مع\s*(?:ال)?(?:نموذج\s*(?:ال)?(?:اجابه|حل)|حل|مفتاح|اجابه)|بنموذج\s*(?:ال)?(?:اجابه|حل)|شامل\s*(?:ال)?حل|بالمفتاح|بالحل)(?=\s|$|[،,])/.test(qWithoutNegKey);
    if (hasNegKey && hasPosKey) {
      out.includeKey = null;
      if (!out.conflict) out.conflict = { field: "includeKey", values: [true, false], messageAr: "تعارض في مفتاح الإجابة: مع الحل وبدونه", questionAr: "هل تريد مفتاح إجابة منفصلًا للمعلم أم بدون مفتاح؟" };
    } else if (hasNegKey && !hasPosKey && !out.conflict) {
      out.includeKey = false;
    } else if (hasPosKey && out.includeKey === null && !out.conflict) {
      out.includeKey = true;
    }
  }
  if (!out.conflict) {
    const subjHits = [];
    [
      ["science", /(?:^|\s)(?:ال)?علوم(?=\s|$|[،,])/],
      ["math", /(?:^|\s)(?:ال)?(?:رياضيات|حساب)(?=\s|$|[،,])/],
      ["english", /(?:^|\s)(?:ال)?(?:ان[جقك]ليزيه?|english)(?=\s|$|[،,])/],
      ["reading", /(?:^|\s)(?:لغتي|(?:ال)?عربيه?|قراءه)(?=\s|$|[،,])/],
      ["islamic", /(?:^|\s)(?:ال)?(?:اسلاميه?|فقه|توحيد|حديث)(?=\s|$|[،,])/],
      ["physics", /(?:^|\s)(?:ال)?فيزياء?(?=\s|$|[،,])/],
      ["chemistry", /(?:^|\s)(?:ال)?كيمياء?(?=\s|$|[،,])/],
      ["biology", /(?:^|\s)(?:ال)?احياء?(?=\s|$|[،,])/],
    ].forEach(([sid, re]) => { if (re.test(qn)) subjHits.push(sid); });
    if (subjHits.length > 1) {
      out.subject = null;
      out.conflict = {
        field: "subject",
        values: subjHits.slice(0, 2),
        messageAr: "تم رصد أكثر من مادة في الطلب",
        questionAr: "أي مادة تقصد: " + (SUBJ_AR_MAP[subjHits[0]] || subjHits[0]) + " أم " + (SUBJ_AR_MAP[subjHits[1]] || subjHits[1]) + "؟",
      };
    }
  }
  return out;
};
const formatIntentSummary = (intent, filters) => {
if (!intent || typeof intent !== "object") return "";
const f = filters && typeof filters === "object" ? filters : {};
const parts = [];
if (intent.examType) parts.push(EXAM_TYPE_LABELS[intent.examType] || intent.examType);
const subjLbl = SUBJ_AR_MAP[String(intent.subject || "").toLowerCase()] || (!intent.conflict || intent.conflict.field !== "subject" ? f.subject : "") || "";
if (subjLbl) parts.push(String(subjLbl));
const gradeLbl = GRADE_AR_MAP[String(intent.grade || "").toLowerCase()] || f.grade || "";
if (gradeLbl) parts.push(String(gradeLbl));
if (intent.semester) parts.push("الفصل " + AR(intent.semester));
if (intent.edition) parts.push("طبعة المنهج " + AR(intent.edition) + "هـ");
if (intent.totalPoints) parts.push("من " + AR(intent.totalPoints) + " درجة");
if (intent.questionCount) parts.push(nQ(intent.questionCount));
if (intent.includeKey === false) parts.push("بدون مفتاح");
else if (intent.includeKey === true) parts.push("مفتاح منفصل للمعلم");
return parts.join(" | ");
};

let homeSummaryState = null;
const buildHomeCreateHref = (rawPrompt) => {
  const qsOut = new URLSearchParams();
  const q = String(rawPrompt || "").trim();
  if (q) qsOut.set("prompt", q);
  if (homeSummaryState) {
    if (homeSummaryState.grade) qsOut.set("grade", homeSummaryState.grade);
    if (homeSummaryState.subject) qsOut.set("subject", homeSummaryState.subject);
    if (homeSummaryState.semester) qsOut.set("semester", String(homeSummaryState.semester));
    if (homeSummaryState.edition) qsOut.set("edition", String(homeSummaryState.edition));
    if (homeSummaryState.questionCount > 0) qsOut.set("count", String(homeSummaryState.questionCount));
    if (homeSummaryState.totalPoints > 0) qsOut.set("points", String(homeSummaryState.totalPoints));
    if (homeSummaryState.forms > 0) qsOut.set("forms", String(homeSummaryState.forms));
    if (homeSummaryState.includeKey === false) qsOut.set("includeKey", "0");
    else if (homeSummaryState.includeKey === true) qsOut.set("includeKey", "1");
    qsOut.set("fresh", "1");
  }
  const s = qsOut.toString();
  return s ? ("/wisaa/create?" + s) : "/wisaa/create";
};

const runPromptPreview = async (rawVal, overrideState = null) => {
const q = String(rawVal || "").replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, "").trim();
if (q.length < 2 && !overrideState) {
psReq += 1;
homeSummaryState = null;
previewBox.hidden = true;
previewBox.replaceChildren();
return;
}
const my = ++psReq;
previewBox.hidden = false;
if (!overrideState) previewBox.replaceChildren(el("p", "wh-ps-preview-empty", "جارٍ تحليل الطلب وفحص المتاح الموثّق…"));
let queryForSearch = q;
if (overrideState) {
  const parts = [];
  if (overrideState.subject && SUBJ_AR_MAP[overrideState.subject]) parts.push(SUBJ_AR_MAP[overrideState.subject]);
  if (overrideState.grade && GRADE_AR_MAP[overrideState.grade]) parts.push(GRADE_AR_MAP[overrideState.grade]);
  if (overrideState.semester) parts.push("ف" + overrideState.semester);
  if (overrideState.edition) parts.push("طبعة " + overrideState.edition);
  if (overrideState.questionCount) parts.push(overrideState.questionCount + " سؤال");
  if (overrideState.totalPoints) parts.push("بـ" + overrideState.totalPoints + " درجة");
  if (overrideState.includeKey === false) parts.push("بدون مفتاح");
  else if (overrideState.includeKey === true) parts.push("مع مفتاح منفصل");
  if (parts.length) queryForSearch = parts.join(" ");
}
const res = await getJson("/api/wisaa/search?q=" + encodeURIComponent(queryForSearch) + "&limit=4");
if (my !== psReq) return;
if (!res.ok) {
previewBox.replaceChildren();
const row = el("div", "wh-ps-retry-row");
row.append(el("span", "wh-ps-preview-empty", "تعذّر الاتصال بخدمة البحث — يمكنك المتابعة في معالج الإنشاء دون فقد عملك أو إعادة المحاولة."));
const retryBtn = el("button", "wisaa-btn wisaa-btn-secondary", "إعادة المحاولة");
retryBtn.type = "button";
retryBtn.addEventListener("click", () => runPromptPreview(q, overrideState));
row.append(retryBtn);
previewBox.append(row);
previewBox.hidden = false;
return;
}
const data = res.ok && res.data ? res.data : {};
const models = Array.isArray(data.models) ? data.models.slice(0, 4) : (Array.isArray(data.results) ? data.results.filter((x) => x && x.href && x.href.includes("/wisaa/model/")).slice(0, 4) : []);
const effIntent = overrideState ? Object.assign({}, enrichClientIntent(queryForSearch, data), overrideState, { conflict: null }) : enrichClientIntent(q, data);
homeSummaryState = {
  grade: effIntent.grade || "",
  subject: effIntent.subject || "",
  semester: effIntent.semester || 0,
  edition: effIntent.edition || "",
  questionCount: Number(effIntent.questionCount || 0) || 20,
  totalPoints: Number(effIntent.totalPoints || 0) || Number(effIntent.questionCount || 0) || 20,
  forms: Number(effIntent.variants || (overrideState && overrideState.forms) || 2),
  includeKey: effIntent.includeKey !== null ? effIntent.includeKey : true,
  examType: effIntent.examType || "",
  conflict: effIntent.conflict || null,
};
const intentLine = formatIntentSummary(effIntent, data.filters);
const reqCount = Number(overrideState ? overrideState.questionCount : (effIntent.questionCount || data.requestedCount || 0));
const availItems = Number(data.availableScopedItems != null ? data.availableScopedItems : models.reduce((mx, m) => Math.max(mx, Number(m.count || 0)), 0));
const deficit = reqCount > 0 ? Math.max(0, Number(data.countDeficit != null && !overrideState ? data.countDeficit : (reqCount - availItems))) : 0;
const semUnverified = Boolean(data.semesterUnverified);
const edMismatch = Boolean(effIntent.editionMismatch || (homeSummaryState.edition && homeSummaryState.edition !== "1447"));
const outputLabel = (effIntent.examType === "worksheet") ? "ورقة عمل A4 + Word" : "اختبار A4 + Word + رابط طالب";
previewBox.replaceChildren();
const topBar = el("div", "wh-ps-preview-head");
const headLabel = el("span", "wh-ps-preview-title", models.length ? "نماذج مطابقة في النطاق (" + AR(data.matchedCount || models.length) + ")" : "جاهز للإنشاء المخصّص");
topBar.append(headLabel);
if (intentLine) topBar.append(el("span", "wh-ps-intent-pill", intentLine));
previewBox.append(topBar);

// Inline single-choice conflict clarification card (T06 includeKey, T07 subject, T08 semester, T09 grade)
if (effIntent.conflict && effIntent.conflict.field) {
  const cf = effIntent.conflict;
  const cfBox = el("div", "wh-intent-conflict");
  cfBox.id = "wh-intent-conflict";
  cfBox.dataset.conflictField = String(cf.field || "");
  cfBox.setAttribute("role", "alert");
  cfBox.append(el("strong", "wh-ic-title", cf.questionAr || cf.messageAr || "يوجد تعارض في الطلب — اختر المقصود:"));
  const cfActs = el("div", "wh-ic-acts");
  const vals = Array.isArray(cf.values) ? cf.values : [];
  const labelChoice = (field, val) => {
    if (field === "includeKey") return val === true ? "مفتاح منفصل للمعلم (ورقة الطالب بلا حل)" : "بدون مفتاح إجابة";
    if (field === "subject") return SUBJ_AR_MAP[val] || String(val);
    if (field === "grade") return GRADE_AR_MAP[val] || String(val);
    if (field === "semester") return Number(val) === 2 ? "الفصل الدراسي الثاني (ف٢)" : "الفصل الدراسي الأول (ف١)";
    return String(val);
  };
  vals.forEach((v) => {
    const cb = el("button", "wisaa-btn wisaa-btn-secondary wh-ic-choice", labelChoice(cf.field, v));
    cb.type = "button";
    cb.dataset.conflictField = cf.field;
    cb.dataset.conflictValue = String(v);
    cb.addEventListener("click", () => {
      const nextSt = Object.assign({}, homeSummaryState, { conflict: null });
      if (cf.field === "includeKey") nextSt.includeKey = v === true || v === "true";
      else if (cf.field === "subject") nextSt.subject = String(v);
      else if (cf.field === "grade") nextSt.grade = String(v);
      else if (cf.field === "semester") nextSt.semester = Number(v) === 2 ? 2 : 1;
      else if (cf.field === "edition") nextSt.edition = String(v);
      runPromptPreview(q, nextSt);
    });
    cfActs.append(cb);
  });
  cfBox.append(cfActs);
  previewBox.append(cfBox);
}

// Editable Pre-Generation Intent Summary Card (Parity with /wisaa/create)
const sumCard = el("div", "wh-intent-summary");
sumCard.id = "wh-intent-summary-card";
sumCard.setAttribute("role", "region");
sumCard.setAttribute("aria-label", "ملخص الطلب القابل للتعديل قبل الإنشاء");
const sumHead = el("div", "wh-is-head");
sumHead.append(
  el("strong", "", "ملخص ما فهمته المنصة (قابل للتعديل قبل الإنشاء)"),
  el("span", "wh-is-iso-note", "نسخة الطالب خالية تمامًا من مفتاح الإجابة دائمًا")
);
const sumGrid = el("div", "wh-is-grid");
const mkField = (labelText, control) => {
  const wrap = el("label", "wh-is-field");
  wrap.append(el("span", "wh-is-lbl", labelText), control);
  return wrap;
};
const mkSel = (id, opts, val, onChg) => {
  const s = el("select", "wisaa-select wh-is-ctrl");
  s.id = id;
  opts.forEach(([v, t]) => {
    const o = document.createElement("option");
    o.value = v;
    o.textContent = t;
    if (String(v) === String(val)) o.selected = true;
    s.append(o);
  });
  s.addEventListener("change", () => onChg(s.value));
  return s;
};
const triggerEditRefresh = () => {
  if (footLink) footLink.href = buildHomeCreateHref(q);
  runPromptPreview(q, Object.assign({}, homeSummaryState, { conflict: null }));
};
const gradeOpts = [["", "اختر الصف"]].concat(Object.entries(GRADE_AR_MAP));
const subjOpts = [["", "اختر المادة"]].concat(Object.entries(SUBJ_AR_MAP).filter(([k]) => k !== "step_en"));
const semOpts = [["0", "غير محدد"], ["1", "الفصل الأول (ف١)"], ["2", "الفصل الثاني (ف٢)"]];
const edOpts = [["", "طبعة ١٤٤٧ هـ (افتراضي الموثّق)"], ["1447", "طبعة ١٤٤٧ هـ (موثّق)"], ["1448", "طبعة ١٤٤٨ هـ"]];
const formsOpts = [["1", "نموذج واحد (أ)"], ["2", "نموذجان (أ، ب)"], ["4", "٤ نماذج (أ–د)"]];
const keyOpts = [["1", "مفتاح منفصل للمعلم"], ["0", "بدون مفتاح إجابة"]];

const cntIn = el("input", "wisaa-input wh-is-ctrl");
cntIn.id = "wh-ed-count"; cntIn.type = "number"; cntIn.min = "4"; cntIn.max = "60";
cntIn.value = String(homeSummaryState.questionCount);
cntIn.addEventListener("change", () => {
  const n = Math.max(4, Math.min(60, Math.round(Number(cntIn.value) || 20)));
  homeSummaryState.questionCount = n;
  triggerEditRefresh();
});
const ptsIn = el("input", "wisaa-input wh-is-ctrl");
ptsIn.id = "wh-ed-points"; ptsIn.type = "number"; ptsIn.min = "1"; ptsIn.max = "200"; ptsIn.step = "0.5";
ptsIn.value = String(homeSummaryState.totalPoints);
ptsIn.addEventListener("change", () => {
  const n = Math.max(1, Math.min(200, Math.round((Number(ptsIn.value) || 20) * 100) / 100));
  homeSummaryState.totalPoints = n;
  if (footLink) footLink.href = buildHomeCreateHref(q);
});

sumGrid.append(
  mkField("الصف", mkSel("wh-ed-grade", gradeOpts, homeSummaryState.grade, (v) => { homeSummaryState.grade = v; triggerEditRefresh(); })),
  mkField("المادة", mkSel("wh-ed-subject", subjOpts, homeSummaryState.subject, (v) => { homeSummaryState.subject = v; triggerEditRefresh(); })),
  mkField("الفصل الدراسي", mkSel("wh-ed-semester", semOpts, String(homeSummaryState.semester || 0), (v) => { homeSummaryState.semester = Number(v) || 0; triggerEditRefresh(); })),
  mkField("طبعة المنهج (غير سنة التقويم)", mkSel("wh-ed-edition", edOpts, homeSummaryState.edition, (v) => { homeSummaryState.edition = v; triggerEditRefresh(); })),
  mkField("عدد الأسئلة", cntIn),
  mkField("الدرجة الكلية", ptsIn),
  mkField("النماذج (أ/ب)", mkSel("wh-ed-forms", formsOpts, String(homeSummaryState.forms || 2), (v) => { homeSummaryState.forms = Number(v) || 1; if (footLink) footLink.href = buildHomeCreateHref(q); })),
  mkField("تفضيل المفتاح (للمعلم)", mkSel("wh-ed-key", keyOpts, homeSummaryState.includeKey === false ? "0" : "1", (v) => { homeSummaryState.includeKey = v === "1"; if (footLink) footLink.href = buildHomeCreateHref(q); }))
);
sumCard.append(sumHead, sumGrid);
if (edMismatch) {
  const edWarn = el("p", "wh-is-ed-warn", "تنبيه طبعة المنهج: طلبت طبعة " + AR(homeSummaryState.edition) + "هـ، بينما المحتوى الموثّق حاليًا لطبعة ١٤٤٧هـ (لا تُخلط الطبعات تلقائيًا).");
  edWarn.setAttribute("role", "status");
  sumCard.append(edWarn);
}
previewBox.append(sumCard);

// UX-03 Honest Availability, Deficit & Output Strip before user action
const honestyBox = el("div", "wh-ps-honesty " + (deficit > 0 || semUnverified || edMismatch ? "wh-ps-honesty--warn" : "wh-ps-honesty--ok"));
if (deficit > 0 || semUnverified || edMismatch) honestyBox.setAttribute("role", "alert");
const metricsLine = [];
if (reqCount > 0) metricsLine.push("المطلوب: " + AR(reqCount) + " سؤالًا");
if (availItems > 0 || reqCount > 0) metricsLine.push("المتاح الموثّق: " + AR(availItems));
if (reqCount > 0) metricsLine.push(deficit > 0 ? ("العجز: " + AR(deficit) + " سؤالًا") : "العجز: ٠ (مكتمل)");
metricsLine.push("المخرج: " + outputLabel);
honestyBox.append(el("strong", "wh-ps-honesty-kpi", metricsLine.join(" | ")));
if (data.countNoticeAr) {
honestyBox.append(el("p", "wh-ps-honesty-note", String(data.countNoticeAr)));
} else if (Array.isArray(data.notices) && data.notices.length) {
honestyBox.append(el("p", "wh-ps-honesty-note", String(data.notices[0])));
}
previewBox.append(honestyBox);

if (models.length) {
const listEl = el("div", "wh-ps-preview-grid");
models.forEach((m) => {
const item = el("a", "wh-ps-model-row");
item.href = m.href || ("/wisaa/model/" + encodeURIComponent(m.id));
const titleEl = el("strong", "", m.title || "نموذج جاهز");
const mCnt = Number(m.count || 0);
const subBits = [m.gradeAr, m.subjectAr, mCnt ? nQ(mCnt) : "", mCnt ? nPages(Math.max(1, Math.ceil(mCnt / 8))) : ""].filter(Boolean);
const metaEl = el("small", "", subBits.join(" | "));
item.append(titleEl, metaEl);
if (reqCount > 0 && mCnt > 0) {
const isShort = mCnt < reqCount;
item.append(el("span", "wh-ps-model-badge " + (isShort ? "is-partial" : "is-full"),
isShort ? ("نموذج مفرد: " + AR(mCnt) + " من " + AR(reqCount) + " (يُجمّع مع بقية النطاق)") : ("مطابق للعدد (" + AR(mCnt) + ")")));
}
listEl.append(item);
});
previewBox.append(listEl);
} else {
previewBox.append(el("p", "wh-ps-preview-empty", "اضغط «جهّز مسودتي» لنبني لك مسودة اختبار منظّمة فورًا وفق ملخصك."));
}
const footLink = el("a", "wh-ps-open-create", deficit > 0 ? "افتح المسودة ومعالجة العجز في المعالج ←" : "افتح المسودة في معالج الإنشاء ←");
footLink.id = "wh-open-create-summary";
footLink.href = buildHomeCreateHref(q);
previewBox.append(footLink);
previewBox.hidden = false;
};

const schedulePromptPreview = (val) => {
clearTimeout(psTimer);
psTimer = setTimeout(() => runPromptPreview(val), 220);
};

input.addEventListener("input", () => schedulePromptPreview(input.value));
form.addEventListener("submit", (e) => {
e.preventDefault();
const q = String(input.value || "").trim();
location.href = buildHomeCreateHref(q);
});
}
}
if (page === "catalog-community") {
const initial = new URLSearchParams(location.search);
let list = [], sort = initial.get("sort") === "new" ? "new" : "copies", cursor = "", seq = 0, retry = false;
const grid = $("wc-c-grid"), input = $("wc-c-q"), status = $("wc-c-status"), more = $("wc-c-more"), empty = $("wc-c-empty");
input.value = (initial.get("q") || "").slice(0, 120);
setPressed($("wc-c-sort"), $("wc-c-sort").querySelector('[data-sort="' + sort + '"]'));
if (["stage", "grade", "subject"].some(key => initial.get(key))) {
const scope = el("p", "wisaa-muted", "البحث مقيّد بمرشحات الصفحة السابقة. ");
const clearScope = el("button", "wisaa-btn wisaa-btn-ghost", "أزل قيود المرحلة والصف والمادة");
clearScope.type = "button";
clearScope.addEventListener("click", () => { for (const key of ["stage", "grade", "subject"]) initial.delete(key); scope.remove(); load(true); });
scope.append(clearScope);
$("wc-c-search").after(scope);
}
async function load(reset = false) {
const requestId = ++seq;
if (reset) { cursor = ""; list = []; grid.replaceChildren(); }
empty.hidden = true;
more.disabled = true;
status.textContent = "جارٍ البحث في الموارد المنشورة…";
const params = new URLSearchParams({q: input.value.trim(), sort, limit: "24"});
for (const key of ["stage", "grade", "subject"]) if (initial.get(key)) params.set(key, initial.get(key));
if (cursor) params.set("cursor", cursor);
const r = await getJson("/api/wisaa/catalog/community?" + params.toString());
if (requestId !== seq) return;
more.disabled = false;
retry = !r.ok || !r.data?.available;
if (retry) {
status.textContent = r.data?.messageAr || "تعذّر تحميل المجتمع. لم تُحذف نتائجك؛ أعد المحاولة.";
$("wc-c-count").textContent = "المعروض: " + AR(list.length) + " موردًا";
more.hidden = false; more.textContent = "إعادة المحاولة";
return;
}
const unique = new Map(list.map(it => [it.id, it]));
for (const it of r.data.items || []) unique.set(it.id, it);
list = [...unique.values()];
grid.replaceChildren(...list.map(communityCard));
cursor = r.data.nextCursor || "";
more.hidden = !r.data.hasMore;
more.textContent = r.data.scanLimited ? "استكمل البحث في الموارد التالية" : "تحميل المزيد";
status.textContent = r.data.scanLimited ? "اكتمل فحص دفعة محدودة. قد توجد نتائج أقدم؛ تابع البحث بالزر أدناه." : r.data.hasMore ? "توجد موارد إضافية. الترتيب مطبق على المجتمع كله." : "اكتمل عرض النتائج المطابقة.";
$("wc-c-count").textContent = "المعروض: " + AR(list.length) + " موردًا" + (r.data.hasMore ? " — المزيد متاح" : "");
empty.hidden = list.length > 0 || r.data.hasMore;
if (!empty.hidden) {
empty.querySelector("strong").textContent = input.value.trim() ? "لا موارد منشورة تطابق البحث" : "لا تجميعات منشورة بعد";
empty.querySelector("p").textContent = input.value.trim() ? "جرّب اسم المادة أو كلمات أقل، أو أزل نطاق البحث المحدد." : "انشر موردك من «اختباراتي» ليظهر هنا بعد المراجعة.";
}
}
$("wc-c-sort").addEventListener("click", (e) => {
const b = e.target.closest("button");
if (!b) return;
sort = b.dataset.sort;
setPressed($("wc-c-sort"), b);
load(true);
});
$("wc-c-search").addEventListener("submit", e => { e.preventDefault(); load(true); });
more.addEventListener("click", () => load(retry && !list.length && !cursor));
load(true);
}
})();
