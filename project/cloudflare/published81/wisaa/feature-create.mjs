// Feature: create wizard (/wisaa/create) — guided 3-phase sheet builder (setup → questions → print)
// plus a same-origin print view (/wisaa/create/print). Pure ESM for Cloudflare Workers (no node: imports).
// The browser builds every dynamic node with createElement/textContent; SSR escapes every value with esc().
import {appLayout, esc, svg, ASSET_VER, brandLockup} from './wisaa-shell.mjs';
import {WISAA_FAVICON_DATA_URI} from './brand-assets.mjs';
import {UNITS as CATALOG_UNITS, MODELS as CATALOG_MODELS, FORM_LABELS} from './catalog-lib.mjs';
import {QUESTION_TYPES, WISAA_TRACKS} from './content-engine.mjs';
import {resolveMatchingColumns} from './question-plan.mjs';
import {buildArabicDocx, buildExamSheetDocx, buildExamKeyDocx, normalizeSaudiPrintOpts, normalizeExamText, canonicalAnswerText, fetchLocalSvgAssets, DOCX_MIME} from './docx-export.mjs';
import {buildZip} from './zip.mjs';
import {WISAA_MONO_PRINT_SVG, isEnglishQuestions} from './doc-math-qr.mjs';
import {fetchExamPrintAssets} from './exam-print-assets.mjs';
import {WisaaError as PrintContractError} from './wisaa-http.mjs';
import {projectPrintMedia, MAX_PRINT_SUBQUESTIONS, embeddedOmrContract} from './exam-media-contract.mjs';
import {validateQuestionItem, evaluateAssessmentReadiness} from './wisaa-question-validator.mjs';
import wizardCss from './create-wizard.css?raw';
import wizardJs from './create-wizard.js?raw';
import paperJs from './create-paper.js?raw';
import printCss from './create-print.css?raw';
import printJs from './create-print.js?raw';
import questionPlanJs from './question-plan.mjs?raw';
import referenceImportJs from './reference-import.mjs?raw';
import referenceOcrJs from './reference-ocr.mjs?raw';
import referenceMediaJs from './reference-media.mjs?raw';
import googleDraftJs from './google-draft.mjs?raw';
import zipReaderJs from './zip.mjs?raw';

const JS = 'application/javascript; charset=utf-8';
const CSS = 'text/css; charset=utf-8';
const JSON_CT = 'application/json; charset=utf-8';
export const assets = {
  '/wisaa/create-wizard.css': {type: CSS, body: wizardCss},
  '/wisaa/create-wizard.js': {type: JS, body: wizardJs},
  '/wisaa/create-paper.js': {type: JS, body: paperJs},
  '/wisaa/create-print.css': {type: CSS, body: printCss},
  '/wisaa/create-print.js': {type: JS, body: printJs},
  '/wisaa/question-plan.mjs': {type: JS, body: questionPlanJs},
  '/wisaa/reference-import.mjs': {type: JS, body: referenceImportJs},
  '/wisaa/reference-ocr.mjs': {type: JS, body: referenceOcrJs},
  '/wisaa/reference-media.mjs': {type: JS, body: referenceMediaJs},
  '/wisaa/google-draft.mjs': {type: JS, body: googleDraftJs},
  '/wisaa/zip.mjs': {type: JS, body: zipReaderJs},
};

// Compact, answer-key-free curriculum data for the wizard: real Nafes units with their model and skill counts.
// Never includes CATALOG_ITEMS (which hold answer keys).
function buildWizardUnits() {
  return CATALOG_UNITS.map(u => {
    const models = CATALOG_MODELS.filter(m => m.unitId === u.id);
    const skills = [...new Set(models.flatMap(m => m.skills || []))];
    const terms = [...new Set(models.map(m => Number(m.term)).filter(Boolean))].sort();
    const track = models[0]?.track || '';
    return {id: u.id, gradeId: u.gradeId, subject: u.subject, title: u.title, models: models.length, skills, terms, track};
  }).filter(u => u.models > 0);
}
function buildWizardInlineData() {
  const types = QUESTION_TYPES.map(t => ({id: t.id, nameAr: t.nameAr, group: t.group}));
  const tracks = WISAA_TRACKS.map(t => ({id: t.id, nameAr: t.nameAr}));
  return {units: [], types, tracks, assetVersion: ASSET_VER, unitsUrl: `/wisaa/create-wizard-data.json?v=${ASSET_VER}`};
}
let DATA_JSON = null;
let UNITS_JSON = null;
const dataJson = () => (DATA_JSON ??= JSON.stringify(buildWizardInlineData()).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026'));
const unitsJson = () => (UNITS_JSON ??= JSON.stringify({units: buildWizardUnits(), assetVersion: ASSET_VER}));

function wizardBody() {
  return `<div class="cw-app" id="cw-app" data-ready="0">
 <div class="cw-chrome-top">
  <div class="cw-workspace-brand">${brandLockup('/wisaa/home', 'create-studio', 'cw-brand')}<span>مساحة إنشاء الاختبار</span><span class="cw-workspace-caption">اختياراتك أولًا، ثم مراجعة الأسئلة</span></div>
  <header class="cw-top wz-top" id="cw-top">
   <div class="cw-top-row">
    <button type="button" class="cw-round cw-back-btn" id="cw-back" aria-label="رجوع"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>
    <div class="cw-top-mid">
     <ol class="cw-stepper" id="cw-stepper" aria-label="مراحل الإنشاء">
      <li data-phase="1"><span class="cw-dot">١</span><span class="cw-ph-name">إعداد الاختبار</span></li>
      <li class="cw-sep" aria-hidden="true"></li>
      <li data-phase="2"><span class="cw-dot">٢</span><span class="cw-ph-name">مراجعة الأسئلة</span></li>
      <li class="cw-sep" aria-hidden="true"></li>
      <li data-phase="3"><span class="cw-dot">٣</span><span class="cw-ph-name">الإخراج</span></li>
     </ol>
     <div class="cw-title-row">
      <h1 class="cw-title" id="cw-title">أنشئ اختبارك</h1>
      <span class="cw-count" id="cw-count"></span>
     </div>
     <div class="cw-progress" aria-hidden="true"><span id="cw-progress-bar"></span></div>
    </div>
    <div class="cw-top-actions">
     <button type="button" class="cw-round" id="cw-reset" aria-label="ابدأ من جديد" title="ابدأ من جديد"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg></button>
     <button type="button" class="cw-round" id="wisaa-theme-toggle" aria-label="تبديل المظهر" title="تبديل المظهر">${svg('moon', 18)}</button>
     <a class="cw-round" id="cw-close" href="/wisaa/home" aria-label="إغلاق" title="إغلاق">${svg('x', 18)}</a>
    </div>
   </div>
  </header>
  <nav class="cw-pills" id="cw-pills" aria-label="اختياراتك السابقة" hidden></nav>
 </div>
 <div class="cw-studio-body" id="cw-studio-body">
  <p id="cw-step-status" class="cw-sr-only" role="status" aria-live="polite" aria-atomic="true"></p>
  <section class="cw-stage" id="cw-stage" aria-labelledby="cw-title">
   <noscript><p class="cw-note">يحتاج معالج الإنشاء إلى تفعيل JavaScript في المتصفح.</p></noscript>
   <div class="cw-view">
    <section class="cw-card cw-prompt-bar-card" aria-label="وصف الاختبار">
     <div class="cw-prompt-bar-head">
      <div class="cw-prompt-bar-titles">
       <h2 class="cw-prompt-bar-title">أنشئ اختبارك خلال دقائق</h2>
       <p class="cw-opt-sub">اكتب المادة والصف والفصل وعدد الأسئلة، أو اختر مصدرًا للبدء مع معاينة فورية لورقة A4 وتصدير Word وPDF وForms.</p>
      </div>
     </div>
     <form class="cw-prompt-form cw-ssr-shell" action="/wisaa/create">
      <textarea class="cw-input cw-prompt-input" rows="2" dir="rtl" aria-label="صف اختبارك المطلوب بالعربية" placeholder="مثال: لغتي رابع ف٢ ١٠ أسئلة"></textarea>
      <button type="submit" class="cw-btn cw-btn--main cw-prompt-submit">أنشئ المسودة</button>
     </form>
     <div class="cw-start-secondary cw-ssr-sources" role="group" aria-label="مصادر إنشاء الاختبار الأربعة">
      <a class="cw-btn cw-btn--sm" href="/wisaa/browse">من نموذج</a>
      <a class="cw-btn cw-btn--sm" href="/wisaa/create#upload">من ملف أو صورة</a>
      <a class="cw-btn cw-btn--sm" href="/wisaa/create#describe">بوصفك</a>
      <a class="cw-btn cw-btn--sm" href="/wisaa/create#manual">يدويًا</a>
     </div>
     <p class="cw-loading cw-sr-only" role="status">جارٍ تجهيز مساحة الإعداد…</p>
    </section>
   </div>
  </section>
  <aside class="cw-live-desk" id="cw-live-desk" aria-label="معاينة بنية الاختبار من اختياراتك">
   <div class="cw-desk-bar">
    <span class="cw-desk-label">${svg('doc', 16)} ورقتك تتشكّل هنا</span>
    <span class="cw-desk-meta" id="cw-desk-meta" role="status">بنية أولية · لم تُضف أسئلة بعد</span>
   </div>
   <div class="cw-desk-paper" id="cw-desk-paper">
    <div class="cw-desk-cliche">
     <div class="cw-desk-school"><b id="cw-dp-school">اسم المدرسة · اختياري</b><span id="cw-dp-edu">بيانات الجهة عند إضافتها</span><span id="cw-dp-year">العام الدراسي: لم يُحدد</span></div>
     <div class="cw-desk-cliche-mid"><span id="cw-dp-basmala">بسم الله الرحمن الرحيم</span><img id="cw-dp-logo" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='1' height='1'/%3E" width="1" height="1" alt="شعار الجهة المختار" hidden><span id="cw-dp-logo-placeholder">موضع الشعار</span></div>
     <div class="cw-desk-cliche-left"><b id="cw-dp-subj">المادة: لم تُحدد</b><span id="cw-dp-grade">الصف: لم يُحدد</span><span id="cw-dp-total">الأسئلة: لم تُحدد</span></div>
    </div>
    <div class="cw-desk-title-strip"><b id="cw-dp-kind">نوع الاختبار</b><span id="cw-dp-term">الفصل الدراسي: لم يُحدد</span><span id="cw-dp-period" hidden></span></div>
    <div class="cw-desk-student">
     <span>اسم الطالب: ........................................</span>
     <span>الفصل: ..........</span>
     <span>الدرجة: لم تُحدد</span>
    </div>
    <div class="cw-desk-units" id="cw-dp-units">تظهر هنا بيانات الاختبار التي تحددها، دون افتراض صف أو مادة.</div>
    <div class="cw-desk-qs" id="cw-dp-qs"></div>
    <div class="cw-desk-foot"><span>معاينة أثناء الإعداد · وِساع</span><span>راجع النسخة الكاملة قبل التصدير</span></div>
   </div>
  </aside>
 </div>
 <button type="button" class="cw-mobile-preview-btn" id="cw-mobile-preview-btn" aria-expanded="false" aria-controls="cw-live-desk"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg><span>معاينة الورقة A4</span></button>
 <footer class="cw-bottom" id="cw-bottom">
  <div class="cw-bottom-in">
   <span class="cw-summary" id="cw-summary" aria-live="polite"></span>
   <button type="button" class="cw-next wisaa-btn-primary" id="cw-next" disabled><span id="cw-next-label">التالي</span> ${svg('chevron', 18)}</button>
  </div>
 </footer>
</div>
<script type="application/json" id="cw-data">${dataJson()}</script>`;
}

function printBody() {
  return `<div class="cp-toolbar" id="cp-toolbar">
 <div class="cp-toolbar-info">
  <h1 class="cp-title">معاينة الطباعة</h1>
  <span class="cp-hint">احفظ PDF نصيًا من نافذة الطباعة بعد مراجعة صفحات A4. ويتاح PDF صوري عند الحاجة؛ نسخة Word قابلة للتحرير.</span>
 </div>
 <div class="cp-toolbar-actions">
  <button type="button" id="cp-native-text" class="cp-btn">حفظ PDF نصي / طباعة</button>
  <button type="button" id="cp-pdf" class="cp-btn cp-btn-ghost">تنزيل PDF صوري</button>
  <button type="button" id="cp-print" class="cp-btn cp-btn-ghost">طباعة مباشرة</button>
  <button type="button" id="cp-close" class="cp-btn cp-btn-ghost">إغلاق</button>
 </div>
 <p id="cp-pdf-status" class="cp-pdf-status" role="status" aria-live="polite"></p>
</div>
<div id="cp-root" class="cp-root"><p class="cp-empty">لا توجد ورقة للطباعة. ارجع إلى <a href="/wisaa/create">معالج الإنشاء</a> وافتح المعاينة من مرحلة الطباعة.</p></div>`;
}

export function renderPage(path, url, rc) {
  if (path === '/wisaa/create-wizard-data.json') {
    const body = unitsJson();
    const immutable = Boolean(url && url.searchParams && url.searchParams.has('v'));
    const headers = {
      ...(rc?.helpers?.SECURITY_HEADERS || {'X-Content-Type-Options': 'nosniff'}),
      'Content-Type': JSON_CT,
      'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
    };
    return new Response(rc?.request?.method === 'HEAD' ? null : body, {headers});
  }
  if (path === '/wisaa/create') {
    return appLayout({active: '/wisaa/create', title: 'أنشئ اختبارك', description: 'أنشئ اختبارًا بخطة أسئلة متنوعة قابلة للتعديل، وراجع الكليشة وصفحات A4، ثم صدّر Word وPDF ومفتاح الإجابة.', body: wizardBody(), page: 'create-wizard', context: 'bare', focus: true,
      styles: ['/wisaa/create-wizard.css', '/assets/wisaa-visuals/studio-ui.css'],
      deferredStyles: ['/wisaa/create-print.css', '/assets/wisaa-visuals/wisaa-create-pdf.css', '/assets/wisaa-visuals/wisaa-reference-media.css'],
      scripts: ['/wisaa/create-wizard.js', '/assets/wisaa-visuals/studio-ui.js'],
      postPaintScripts: ['/wisaa/create-paper.js', '/assets/wisaa-visuals/wisaa-exam-fonts.js', '/assets/wisaa-visuals/wisaa-create-pdf.js', '/assets/wisaa-visuals/wisaa-import-ui.js', '/assets/wisaa-visuals/wisaa-forms-ui.js', '/assets/wisaa-visuals/wisaa-draft-sync-ui.js'],
      mainClass: 'cw-main'});
  }
  if (path === '/wisaa/create/print') {
    return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc('طباعة الورقة — وِساع')}</title>
<meta name="description" content="معاينة وطباعة ورقة الاختبار السعودية A4 ومفتاح الإجابة من منصة وِساع.">
<meta name="robots" content="noindex">
<link rel="icon" type="image/svg+xml" href="${WISAA_FAVICON_DATA_URI}">
<link rel="preload" as="font" type="font/woff2" href="/fonts/arabic-400.woff2" crossorigin>
<link rel="preload" as="font" type="font/woff2" href="/fonts/arabic-700.woff2" crossorigin>
<link rel="stylesheet" href="/wisaa/create-print.css?v=${ASSET_VER}">
<link rel="stylesheet" href="/assets/wisaa-visuals/wisaa-create-pdf.css?v=${ASSET_VER}">
</head>
<body class="cp-body">
${printBody()}
<script src="/wisaa/wisaa-shell.js?v=${ASSET_VER}" defer></script>
<script src="/wisaa/create-paper.js?v=${ASSET_VER}" defer></script>
<script src="/assets/wisaa-visuals/wisaa-exam-fonts.js?v=${ASSET_VER}" defer></script>
<script src="/wisaa/create-print.js?v=${ASSET_VER}" defer></script>
<script src="/assets/wisaa-visuals/wisaa-create-pdf.js?v=${ASSET_VER}" defer></script>
</body></html>`;
  }
  return null;
}

const MATCH_T = new Set(['matching', 'word_image_match', 'image_labeling', 'classification', 'match']);
const ORDER_T = new Set(['word_order', 'sentence_order', 'image_sequence', 'order']);
const SHEET_FOOT = 'أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي';
const KEY_FOOT = 'مفتاح إجابة خاص بالمعلم — أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي';
const clip = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const clipM = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim().slice(0, n);

function cleanFormCode(raw, idx) {
  const s = clip(raw, 40);
  if (!s) return FORM_LABELS[idx] || String(idx + 1);
  return (/\(([^()]{1,10})\)/.exec(s)?.[1] || s).replace(/^FORM[-\s]*/i, '').trim().slice(0, 10) || FORM_LABELS[idx];
}

const SAFE_MEDIA_DATA_RE = /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=\r\n]+$/;
const OBJECTIVE_KEY_TYPES = new Set([
  'mcq', 'true_false', 'multi_select', 'numeric', 'fill_blank',
  'matching', 'classification', 'word_order', 'sentence_order',
  'missing_letter', 'word_image_match', 'counting', 'harakat_practice',
]);
const CREATE_LETTER_IDX = {'أ': 0, 'ا': 0, 'إ': 0, 'آ': 0, a: 0, 'ب': 1, b: 1, 'ج': 2, c: 2, 'د': 3, d: 3, 'هـ': 4, 'ه': 4, e: 4, 'و': 5, f: 5};
const CREATE_TF_SET = new Set(['true', 'false', '1', '0', 't', 'f', 'yes', 'no', 'صواب', 'صح', 'صحيح', 'صحيحة', 'صحيحه', 'خطأ', 'خطا', 'خاطئ', 'خاطئة', 'خاطئه', 'نعم', 'لا', '✓', '✗']);
const BLANK_KEY_RE = /^[؟?….\-—_/\s]+$/;

function sanitizeRubric(raw) {
  if (!Array.isArray(raw) || !raw.length) return null;
  const out = raw.slice(0, 12).map(r => {
    if (!r || typeof r !== 'object') return null;
    const criterion = clip(r.criterion ?? r.name ?? r.title, 200);
    const descriptor = clip(r.descriptor ?? r.description ?? r.notes, 300);
    const rawMax = Number(r.max ?? r.points ?? r.score);
    const max = Number.isFinite(rawMax) && rawMax >= 0 && rawMax <= 1000 ? Math.round(rawMax * 100) / 100 : 0;
    if (!criterion && !descriptor) return null;
    return {criterion, max, descriptor};
  }).filter(Boolean);
  return out.length ? out : null;
}

function sanitizeAcceptedAnswers(raw) {
  if (!Array.isArray(raw) || !raw.length) return null;
  const seen = new Set();
  const out = raw.slice(0, 10).map(a => normalizeExamText(clip(a, 300))).filter(a => {
    const token = canonicalAnswerText(a);
    if (!token || seen.has(token)) return false;
    seen.add(token); return true;
  });
  return out.length ? out : null;
}

function optionMatchesKey(opts, rawKey) {
  const ks = String(rawKey ?? '').trim();
  if (!ks || BLANK_KEY_RE.test(ks)) return false;
  if (opts.some((o, i) => (o.id || `opt_${i + 1}`) === ks || o.text.trim() === ks)) return true;
  const optM = /^opt_([1-9]\d?)$/i.exec(ks);
  if (optM && Number(optM[1]) <= opts.length) return true;
  const c = ks.replace(/^[\(\[\s]+|[\)\]\.\-:\s]+$/g, '').toLowerCase();
  return Object.hasOwn(CREATE_LETTER_IDX, c) && CREATE_LETTER_IDX[c] < opts.length;
}

function isObjectiveKeyResolved(q) {
  if (!OBJECTIVE_KEY_TYPES.has(q.type)) return true;
  const opts = Array.isArray(q.options) ? q.options : [];
  const validIdx = Number.isInteger(q.correctIndex) && q.correctIndex >= 0 && (!opts.length || q.correctIndex < opts.length);
  if (validIdx && ['mcq', 'true_false', 'missing_letter', 'harakat_practice'].includes(q.type)) return true;
  const ak = q.answerKey;
  if (ak === undefined || ak === null) return false;
  if (q.type === 'mcq') {
    if (typeof ak !== 'string') return false;
    return opts.length ? optionMatchesKey(opts, ak) : (ak.trim() !== '' && !BLANK_KEY_RE.test(ak));
  }
  if (q.type === 'true_false') {
    if (typeof ak === 'boolean') return true;
    if (typeof ak !== 'string') return false;
    const s = ak.trim().toLowerCase();
    return CREATE_TF_SET.has(s) || (opts.length > 0 && optionMatchesKey(opts, ak));
  }
  if (q.type === 'multi_select') {
    const list = Array.isArray(ak) ? ak : (typeof ak === 'string' && ak.trim() ? [ak] : []);
    return list.length > 0 && list.every(k => (opts.length ? optionMatchesKey(opts, k) : (String(k).trim() !== '' && !BLANK_KEY_RE.test(String(k)))));
  }
  if (q.type === 'matching' || q.type === 'classification' || q.type === 'word_image_match') {
    if (ak && typeof ak === 'object' && !Array.isArray(ak)) {
      const ks = Object.keys(ak);
      return ks.length > 0 && ks.some(k => String(ak[k] ?? '').trim() !== '' && !BLANK_KEY_RE.test(String(ak[k])));
    }
    return typeof ak === 'string' && ak.trim() !== '' && !BLANK_KEY_RE.test(ak);
  }
  if (q.type === 'word_order' || q.type === 'sentence_order') {
    if (Array.isArray(ak)) return ak.length > 0 && ak.every(x => String(x ?? '').trim() !== '' && !BLANK_KEY_RE.test(String(x)));
    return typeof ak === 'string' && ak.trim() !== '' && !BLANK_KEY_RE.test(ak);
  }
  if (q.type === 'numeric' || q.type === 'counting') {
    const s = String(ak).trim();
    return s !== '' && /[0-9٠-٩۰-۹]/.test(s);
  }
  if (Array.isArray(ak)) return ak.length > 0 && ak.every(x => String(x ?? '').trim() !== '' && !BLANK_KEY_RE.test(String(x)));
  return typeof ak === 'string' && ak.trim() !== '' && !BLANK_KEY_RE.test(ak);
}

export function sanitizeCreateItem(q, includeKey, depth = 0) {
  if (!q || typeof q !== 'object') return null;
  const type = clip(q.type, 32) || 'mcq', stem = normalizeExamText(clipM(q.stem ?? q.q, 2000));
  if (!stem) return null;
  if (depth > 2) throw new PrintContractError(422, 'nested_question_depth', 'عمق الفقرات المتداخلة غير مدعوم؛ افصل السؤال المركب الداخلي قبل التصدير.');
  const displayItem = (o, i, withId = true) => {
    const object = o && typeof o === 'object', media = object ? projectPrintMedia(o) : null;
    return {...(withId ? {id: object ? clip(o.id, 64) || `opt_${i + 1}` : `opt_${i + 1}`} : {}), text: clip(object ? (o.text ?? o.label ?? o.value) : o, 1000), ...(media ? {media} : {})};
  };
  const rawOptions = Array.isArray(q.options ?? q.o) ? (q.options ?? q.o) : [];
  if (rawOptions.length > 12) throw new PrintContractError(422, 'too_many_print_options', 'الحد الأقصى للطباعة اثنا عشر بديلًا للسؤال؛ لم تُحذف البدائل الزائدة.');
  let options = rawOptions.map((o, i) => displayItem(o, i)).filter(o => o.text !== '' || o.media);
  const clean = {id: clip(q.id, 64), type, q: stem, stem, options, o: options.map(x => x.text), s: clip(q.skillId || q.s, 120)};
  const rawPts = Number(q.points ?? q.marks);
  if (Number.isFinite(rawPts) && rawPts > 0 && rawPts <= 1000) clean.points = Math.round(rawPts * 100) / 100;
  const answerLines = Number(q.answerLines);
  if (Number.isInteger(answerLines) && answerLines >= 1 && answerLines <= 24) clean.answerLines = answerLines;
  if (q.sectionId) clean.sectionId = clip(q.sectionId, 80);
  if (q.sectionTitle) clean.sectionTitle = normalizeExamText(clip(q.sectionTitle, 200));
  if (q.sectionInstructions) clean.sectionInstructions = normalizeExamText(clipM(q.sectionInstructions, 2000));
  if (Array.isArray(q.sectionWordBank)) {
    if (q.sectionWordBank.length > 60) throw new PrintContractError(422, 'section_word_bank_limit', 'بنك الكلمات يتجاوز ستين كلمة؛ قسّم القسم قبل التصدير.');
    clean.sectionWordBank = q.sectionWordBank.map(word => normalizeExamText(clip(word && typeof word === 'object' ? word.text ?? word.label : word, 300))).filter(Boolean);
  }
  if (q.unit) clean.unit = clip(q.unit, 40);
  if (q.passage) {
    const passage = typeof q.passage === 'string' ? q.passage : q.passage.text || q.passage.body || '';
    if (passage.length > 12000) throw new PrintContractError(422,'print_passage_too_long','نص القراءة يتجاوز حد الطباعة؛ قسّمه قبل التصدير.');
    clean.passage = clipM(passage,12000);
  }
  const media = projectPrintMedia(q);
  if (media) clean.media = media;
  if (Array.isArray(q.subQuestions) && q.subQuestions.length) {
    if (q.subQuestions.length > MAX_PRINT_SUBQUESTIONS) throw new PrintContractError(422, 'too_many_subquestions', 'الحد الأقصى ثلاثون فقرة تابعة للسؤال؛ لم تُحذف أي فقرة.', {questionId: q.id || '', maximum: MAX_PRINT_SUBQUESTIONS});
    clean.subQuestions = q.subQuestions.map((sq, si) => {
      const child = sanitizeCreateItem(sq, includeKey, depth + 1);
      if (!child) throw new PrintContractError(422, 'invalid_print_subquestion', 'فقرة تابعة ناقصة؛ أكمل نصها قبل التصدير.', {questionId: q.id || '', subIndex: si + 1});
      return child;
    });
  }
  if (MATCH_T.has(type)) {
    const columns = resolveMatchingColumns(q);
    const leftRaw = Array.isArray(q.items) && q.items.length ? q.items : q.matchLeft || [];
    const rightRaw = Array.isArray(q.targets) ? q.targets : Array.isArray(q.categories) ? q.categories : q.matchRight || [];
    const projectColumn = (item, index, raw) => {
      const original = raw.find?.(value => value && typeof value === 'object' && String(value.id) === item.id) || raw[index];
      const image = original && typeof original === 'object' ? projectPrintMedia(original) : null;
      const label = image && original && typeof original === 'object' ? original.text ?? original.label ?? original.value ?? '' : item.text;
      return image ? {text: normalizeExamText(clip(label, 1000)), media: image} : normalizeExamText(clip(label, 1000));
    };
    clean.matchLeft = columns.left.map((item, index) => projectColumn(item, index, leftRaw));
    clean.matchRight = columns.right.map((item, index) => projectColumn(item, index, rightRaw));
    // Teacher keys retain semantic ids for matching; student output receives
    // labels only, so ids cannot reveal a relationship or replace its label.
    if (includeKey) {
      clean.items = columns.left.map((item, index) => ({id: clip(item.id, 200), ...displayItem(clean.matchLeft[index], index, false)}));
      clean.targets = columns.right.map((item, index) => ({id: clip(item.id, 300), ...displayItem(clean.matchRight[index], index, false)}));
    }
  } else if (ORDER_T.has(type) && Array.isArray(q.items) && q.items.length) {
    if(q.items.length>30) throw new PrintContractError(422,'print_sequence_limit','الحد الأقصى ثلاثون عنصرًا لسؤال الترتيب؛ لم تُحذف عناصر.');
    clean.items=q.items.map((item,index)=>displayItem(item,index,includeKey));
  } else if (ORDER_T.has(type) && !options.length && Array.isArray(q.answerKey)) {
    options = q.answerKey.slice().reverse().map((v, i) => ({id: `opt_${i + 1}`, text: clip(v, 300)})).filter(x => x.text);
    clean.options = options; clean.o = options.map(x => x.text);
  }
  if (includeKey) {
    if (Number.isInteger(q.key) && Number.isInteger(q.correctIndex) && q.key !== q.correctIndex) throw new PrintContractError(422, 'conflicting_answer_key', 'مفتاح الإجابة القديم لا يطابق ترتيب البدائل الحالي؛ راجع السؤال قبل التصدير.', {questionId: q.id || ''});
    const rawIdx = Number.isInteger(q.correctIndex) ? q.correctIndex : (Number.isInteger(q.key) ? q.key : -1);
    if (rawIdx >= 0 && rawIdx < 12 && (!options.length || rawIdx < options.length)) {
      clean.key = rawIdx;
      clean.correctIndex = rawIdx;
    }
    const ak = q.answerKey;
    if (ak !== undefined && ak !== null) {
      clean.answerKey = Array.isArray(ak) ? ak.map(x => clip(x, 300))
        : typeof ak === 'object' ? Object.fromEntries(Object.keys(ak).map(k => [clip(k, 200), clip(ak[k], 300)]))
          : typeof ak === 'boolean' ? ak : clip(ak, 500);
    }
    const exp = clipM(q.explanation ?? q.e, 1500);
    if (exp) { clean.explanation = exp; clean.e = exp; }
    const rubric = sanitizeRubric(q.rubric);
    if (rubric) clean.rubric = rubric;
    const acceptedAnswers = sanitizeAcceptedAnswers(q.acceptedAnswers);
    if (acceptedAnswers) clean.acceptedAnswers = acceptedAnswers;
    if (q.modelAnswer) clean.modelAnswer = normalizeExamText(clipM(q.modelAnswer, 2000));
  }
  return clean;
}

export function createExportIdentity(body, forms, title) {
  const supplied = String(body?.modelId || body?.opts?.modelId || '').trim();
  if (/^[A-Za-z0-9_-]{8,100}$/.test(supplied)) return supplied;
  // Legacy clients can still pair a paper and key using identical public
  // question content. New clients send a unique document id plus its revision.
  const publicQuestion = q => ({id: q.id, type: q.type, stem: q.stem, options: q.options, items: q.items, targets: q.targets, points: q.points, subQuestions: (q.subQuestions || []).map(publicQuestion)});
  const input = JSON.stringify({title, forms: forms.map(f => ({label: f.label, questions: f.questions.map(publicQuestion)}))});
  let value = 2166136261;
  for (let i = 0; i < input.length; i++) value = Math.imul(value ^ input.charCodeAt(i), 16777619) >>> 0;
  return 'WS-' + value.toString(36).toUpperCase().padStart(7, '0');
}

function hasPendingKeyReview(list) {
  return (Array.isArray(list) ? list : []).some(q => q && (q.needsKeyReview === true || hasPendingKeyReview(q.subQuestions)));
}

function hasAnyKeyData(list) {
  return (Array.isArray(list) ? list : []).some(q => q && (
    (q.answerKey != null && q.answerKey !== '') || q.correctOptionId || Number.isInteger(q.correctIndex) || hasAnyKeyData(q.subQuestions)
  ));
}

function assertCompleteKeys(forms, WisaaError) {
  const missingKeyItems = [];
  for (const f of forms) {
    f.questions.forEach((q, qi) => {
      if (['reading_comprehension','listening'].includes(q.type) && Array.isArray(q.subQuestions) && q.subQuestions.length) {
        q.subQuestions.forEach((sq, si) => {
          if (!isObjectiveKeyResolved(sq)) missingKeyItems.push({form: f.label, index: qi + 1, subIndex: si + 1, id: sq.id || q.id || '', type: sq.type});
        });
      } else if (!isObjectiveKeyResolved(q)) {
        missingKeyItems.push({form: f.label, index: qi + 1, id: q.id || '', type: q.type});
      }
    });
  }
  if (missingKeyItems.length) {
    throw new WisaaError(422, 'incomplete_answer_key', 'لا يمكن تصدير مفتاح إجابة ناقص؛ أصلح مفاتيح الأسئلة المحددة أولًا.', {missingKeyItems});
  }
}

export function validateCreatePoints(forms, total, WisaaError) {
  const effective = q => {
    if (['reading_comprehension','listening'].includes(q.type) && Array.isArray(q.subQuestions) && q.subQuestions.length) {
      const subs = q.subQuestions.map(effective);
      if (subs.every(n => n !== null)) return Math.round(subs.reduce((a, b) => a + b, 0) * 100) / 100;
    }
    return Number.isFinite(q.points) && q.points > 0 ? q.points : null;
  };
  for (const form of forms) {
    const weights = form.questions.map(effective);
    if (weights.every(n => n !== null)) {
      const actual = Math.round(weights.reduce((a, b) => a + b, 0) * 100) / 100;
      if (Math.abs(actual - total) > 0.005) throw new WisaaError(422, 'total_points_mismatch', 'مجموع درجات الأسئلة لا يطابق الترويسة؛ أعد توزيع الدرجات قبل تنزيل Word.', {form: form.label, expectedTotal: total, actualTotal: actual});
    }
  }
}

function buildSeasonEnvelopeDocx({title, metaLine, modelId, forms, opts, paperCount, examRoom, foot}) {
  const ar = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
  const qCount = forms[0]?.questions.length || 0;
  const rows = forms.map(f => [
    `النموذج (${f.label})`, ar(f.questions.length), ar(opts.total), ar(paperCount), examRoom || '—', '................',
  ]);
  const lines = [
    `رمز مطابقة النسخة: ${modelId}`,
    `المادة والصف: ${metaLine || '—'}${opts.school ? ` · المدرسة: ${opts.school}` : ''}`,
    `العام/الفصل/الدور: ${[opts.year, opts.term, opts.round, opts.period ? `الفترة ${opts.period}` : ''].filter(Boolean).join(' · ') || '—'}`,
    `التاريخ والزمن: ${[opts.day, opts.date, opts.duration].filter(Boolean).join(' · ') || '—'}`,
    `عدد النماذج: ${ar(forms.length)} (${forms.map(f => f.label).join('، ')}) · عدد الأسئلة لكل نموذج: ${ar(qCount)} · الدرجة الكلية: ${ar(opts.total)}`,
    ...(opts.simulationOnly ? ['تنبيه: محاكاة تدريبية غير رسمية — بلا إسناد لإدارة تعليم أو تعميم رسمي.'] : []),
  ];
  return buildArabicDocx({
    title: `غلاف مظروف الاختبار — ${title}`, subtitle: metaLine || 'حزمة موسم الاختبارات',
    orientation: 'portrait', showProvenance: false, brandLogoSvg: WISAA_MONO_PRINT_SVG,
    sections: [
      {heading: 'بيانات المظروف والنسخة الموحدة', body: lines.join('\n')},
      {heading: 'محضر فتح وإغلاق المظروف', body: 'اسم الملاحظ/ة: ............................   التوقيع: ................   وقت الفتح: ........\nرئيس/ة اللجنة: .............................   التوقيع: ................   عدد أوراق الإجابة المستلمة: ........'},
    ],
    tables: [{
      caption: 'محتويات المظروف (متزامنة مع معرّف النسخة)',
      headers: ['النموذج', 'الأسئلة', 'الدرجة', 'عدد النسخ', 'اللجنة / القاعة', 'توقيع الاستلام'],
      rows, colWidths: [1.2, 0.8, 0.8, 0.9, 1.3, 1.5],
      colAligns: ['center', 'center', 'center', 'center', 'center', 'center'], fontSize: 19, headerFontSize: 20,
    }],
    footerNote: foot,
  });
}

function buildSeasonRosterDocx({title, metaLine, modelId, forms, opts, examRoom, foot}) {
  const ar = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
  const qs = forms[0]?.questions || [];
  const showCols = Math.min(qs.length, 10);
  const qHeaders = Array.from({length: showCols}, (_, i) => `س${ar(i + 1)}${qs[i]?.points ? ` (${ar(qs[i].points)})` : ''}`);
  if (qs.length > showCols) qHeaders.push(`س${ar(showCols + 1)}–س${ar(qs.length)}`);
  const headers = ['م', 'اسم الطالب / الطالبة', 'الجلوس', 'النموذج', ...qHeaders, `المجموع (${ar(opts.total)})`, 'التدقيق'];
  const rows = Array.from({length: 25}, (_, i) => [ar(i + 1), '', '', '', ...qHeaders.map(() => ''), '', '']);
  const qW = qHeaders.length ? Math.max(0.42, Number((4.6 / qHeaders.length).toFixed(2))) : 0.6;
  return buildArabicDocx({
    title: `كشف رصد الدرجات الفارغ — ${title}`, subtitle: `${metaLine || 'لجنة الاختبار'} · النسخة: ${modelId}`,
    orientation: 'landscape', showProvenance: false, brandLogoSvg: WISAA_MONO_PRINT_SVG,
    sections: [{
      heading: 'بيانات الكشف',
      body: `رمز النسخة الموحد: ${modelId} · عدد الأسئلة: ${ar(qs.length)} · الدرجة الكلية: ${ar(opts.total)} · النماذج: ${forms.map(f => f.label).join('، ')}${examRoom ? ` · اللجنة: ${examRoom}` : ''}${opts.school ? ` · المدرسة: ${opts.school}` : ''}`,
    }],
    tables: [{
      caption: 'كشف رصد فارغ مرتبط برمز النسخة',
      headers, rows,
      colWidths: [0.4, 2.0, 0.75, 0.65, ...qHeaders.map(() => qW), 0.85, 0.85],
      colAligns: ['center', 'right', 'center', 'center', ...qHeaders.map(() => 'center'), 'center', 'center'],
      fontSize: 17, headerFontSize: 18,
    }],
    footerNote: foot,
  });
}

export async function handleApi(request, env, ctx, helpers) {
  const url = new URL(request.url), path = url.pathname.replace(/\/+$/, '');
  const isSheet = path === '/api/wisaa/create/sheet.docx';
  const isKey = path === '/api/wisaa/create/key.docx';
  const isSeasonPack = path === '/api/wisaa/create/season-pack.zip';
  if ((!isSheet && !isKey && !isSeasonPack) || request.method !== 'POST') return null;
  const {binaryRes, readJson, WisaaError} = helpers;
  const origin = request.headers.get('Origin');
  if (!origin || origin !== url.origin || request.headers.get('Sec-Fetch-Site') === 'cross-site') {
    throw new WisaaError(403, 'origin_rejected', 'رُفض الطلب لأن مصدره غير مطابق.');
  }
  const body = await readJson(request, 4 * 1024 * 1024);
  if (!body || typeof body !== 'object') throw new WisaaError(400, 'invalid_payload', 'بيانات التصدير غير صالحة.');
  const packMode = isSeasonPack ? (body.packMode === 'committee' ? 'committee' : 'student') : '';
  const needKeys = isKey || (isSeasonPack && packMode === 'committee');
  const fullSourceSheets = Array.isArray(body.sourceReviewSheets) && body.sourceReviewSheets.length ? body.sourceReviewSheets : null;
  const rawSheets = fullSourceSheets || (Array.isArray(body.sheets) && body.sheets.length ? body.sheets : (Array.isArray(body.items) ? [{formLabel: body.formLabel || '', items: body.items}] : []));
  if (!rawSheets.length) throw new WisaaError(422, 'items_required', 'أضف سؤالًا واحدًا على الأقل قبل تصدير ملف Word.');
  if (rawSheets.length > 4) throw new WisaaError(422, 'too_many_forms', 'الحد الأقصى للنماذج في التصدير الواحد هو ٤ نماذج.');
  const forms = [];
  for (let i = 0; i < rawSheets.length; i++) {
    const suppliedItems = Array.isArray(rawSheets[i]?.items) ? rawSheets[i].items : [];
    const rawItems = helpers.verifyExamSources ? await helpers.verifyExamSources(suppliedItems, {acknowledge:body.teacherApproved === true}) : suppliedItems;
    if (rawItems.length > 80) throw new WisaaError(422, 'too_many_items', 'الحد الأقصى لعدد الأسئلة في النموذج الواحد هو ٨٠ سؤالًا.');
    if (!rawItems.length) throw new WisaaError(422,'empty_print_form','أحد النماذج فارغ؛ أكمله أو احذفه قبل التصدير.',{formIndex:i+1});
    if (hasPendingKeyReview(rawItems)) throw new WisaaError(422, 'key_review_required', 'تغيّر نص أحد الأسئلة ويحتاج تحديث مفتاحه ومراجعته قبل تصدير ورقة الطالب أو المفتاح.', {formIndex: i + 1});
    const rawO = body.opts && typeof body.opts === 'object' ? body.opts : body;
    const spec = {subject:rawO.subject || body.subjectLabel || rawSheets[i]?.subjectLabel || '',grade:rawO.grade || body.gradeLabel || rawSheets[i]?.gradeLabel || '',language:rawO.language || (/english|step|انجليز|إنجليز/i.test(rawO.subject || body.subjectLabel || '') ? 'en' : 'ar'),passages:[...(Array.isArray(body.passages) ? body.passages : []),...(Array.isArray(rawSheets[i]?.passages) ? rawSheets[i].passages : [])]};
    const studentOnly = !needKeys && !fullSourceSheets && !hasAnyKeyData(rawItems);
    const itemRole = needKeys ? 'key' : 'student';
    const readiness = evaluateAssessmentReadiness(rawItems,{...spec,role:itemRole,printMixedEnglish:rawO.printMixedEnglish===true,studentOnly,teacherApproved:body.teacherApproved === true});
    if (readiness.practiceOnly) throw new WisaaError(422,'practice_only','هذه المادة متاحة للتدريب فقط. اختر أسئلة معتمدة للنطاق قبل إصدار الورقة أو المفتاح.');
    if (readiness.hasCriticalErrors) throw new WisaaError(422,'invalid_print_questions','أصلح الأسئلة المحددة قبل تصدير Word؛ لم تُحذف فقرات أو تُعدّل مفاتيحها تلقائيًا.',{formIndex:i+1,criticalErrors:readiness.criticalErrors});
    const applyResolvedPassages = (raw, normalized) => ({...raw,...(normalized?.passage ? {passage:normalized.passage} : {}),...(Array.isArray(raw.subQuestions) ? {subQuestions:raw.subQuestions.map((child,index)=>applyResolvedPassages(child,normalized?.subQuestions?.[index]))} : {})});
    const questions = rawItems.map((it,index) => {
      const checked = validateQuestionItem(it,{...spec,role:itemRole},{strict:false,studentOnly,role:itemRole});
      const question = sanitizeCreateItem(applyResolvedPassages(it,checked.normalized),needKeys);
      if (!question) throw new WisaaError(422,'invalid_print_question','أكمل السؤال قبل التصدير؛ لم يُسقط من الورقة.',{formIndex:i+1,itemIndex:index+1});
      return question;
    });
    forms.push({label: cleanFormCode(rawSheets[i]?.formLabel, i), questions});
  }
  if (!forms.length) throw new WisaaError(422, 'items_required', 'لا توجد أسئلة صالحة للتصدير.');

  const title = clip(body.title || rawSheets[0]?.title, 120) || 'ورقة أسئلة';
  const modelId = createExportIdentity(body, forms, title);
  const gradeLabel = clip(body.gradeLabel || rawSheets[0]?.gradeLabel, 60);
  const subjectLabel = clip(body.subjectLabel || rawSheets[0]?.subjectLabel, 60);
  const termLabel = clip(body.termLabel || rawSheets[0]?.termLabel, 40);
  const rawO = (body.opts && typeof body.opts === 'object') ? body.opts : body;
  const rawTot = Number(rawO.total);
  const names = Array.isArray(rawO.names) ? rawO.names.map(s => clip(s, 60)).filter(Boolean).slice(0, 60)
    : (typeof rawO.names === 'string' ? rawO.names.slice(0, 1500).split(/\r?\n|،|,/).map(s => clip(s, 60)).filter(Boolean).slice(0, 60) : []);
  const qs0 = forms[0].questions;
  const fallbackTot = qs0.every(q => q.points > 0) ? Math.round(qs0.reduce((s, q) => s + q.points, 0) * 100) / 100 : qs0.length;
  const simulationOnly = rawO.simulationOnly === true || body.simulationOnly === true;
  const opts = {
    ...normalizeSaudiPrintOpts({...rawO, logoDataUrl: rawO.logoDataUrl ?? body.logoDataUrl}, {subject: subjectLabel, grade: gradeLabel, term: termLabel || undefined}),
    total: Number.isFinite(rawTot) && rawTot >= 1 && rawTot <= 1000 ? Math.round(rawTot * 100) / 100 : fallbackTot,
    names,
    ...(simulationOnly ? {simulationOnly: true} : {}),
  };
  validateCreatePoints(forms, opts.total, WisaaError);
  if (opts.omr) for (const form of forms) embeddedOmrContract(form.questions);
  const isLtr = rawO.language === 'ar' ? false : rawO.language === 'en' ? true : /english|step|انجليز|إنجليز/i.test(opts.subject || subjectLabel) || isEnglishQuestions(forms[0].questions);
  const metaLine = [opts.grade || gradeLabel, opts.subject || subjectLabel, termLabel].filter(Boolean).join(' · ');
  const mime = helpers.DOCX || DOCX_MIME;
  const simPrefix = simulationOnly ? 'محاكاة تدريبية غير رسمية — بلا إسناد لإدارة تعليم أو تعميم رسمي — ' : '';
  const sheetFoot = simPrefix + SHEET_FOOT;
  const keyFoot = simPrefix + KEY_FOOT;

  if (isSeasonPack) {
    const svgByPath = await fetchLocalSvgAssets(forms, request, env);
    const printAssets = await fetchExamPrintAssets(opts, request, env);
    const enc = new TextEncoder();
    const files = [];
    if (packMode === 'student') {
      const studentForms = forms.map(f => ({label: f.label, questions: f.questions.map(q => sanitizeCreateItem(q, false)).filter(Boolean)}));
      for (const f of studentForms) {
        files.push({
          name: `student/Form-${f.label}-student.docx`,
          content: buildExamSheetDocx({title, metaLine, modelId, forms: [f], opts: {...opts, isLtr}, svgByPath, ...printAssets, footerNote: sheetFoot, brandLogoSvg: WISAA_MONO_PRINT_SVG}),
        });
      }
      files.push({
        name: 'student/manifest.json',
        content: enc.encode(JSON.stringify({schema: 'wisaa.season-pack.v1', audience: 'student', packVersionId: modelId, title, questionCount: studentForms[0].questions.length, totalPoints: opts.total, forms: studentForms.map(f => f.label), containsAnswerKeys: false, containsCommitteeData: false}, null, 2)),
      });
      return binaryRes(buildZip(files), 'application/zip', `wisaa-season-student-${modelId}.zip`);
    }
    assertCompleteKeys(forms, WisaaError);
    const paperCount = Math.max(1, Math.min(2000, Math.round(Number(body.paperCount) || 30)));
    const examRoom = clip(body.examRoom, 80);
    for (const f of forms) {
      files.push({
        name: `committee/Form-${f.label}-key.docx`,
        content: buildExamKeyDocx({title, metaLine, modelId, forms: [f], opts: {...opts, isLtr}, svgByPath, ...printAssets, contentStatus: 'مفتاح إجابة خاص بلجنة الاختبار — للمعلم فقط', templateOrigin: 'حزمة موسم الاختبارات — وِساع', approvalStatus: simulationOnly ? 'محاكاة تدريبية غير رسمية' : 'للاستخدام المدرسي الداخلي', footerNote: keyFoot, brandLogoSvg: WISAA_MONO_PRINT_SVG}),
      });
    }
    files.push({name: 'committee/envelope-cover.docx', content: buildSeasonEnvelopeDocx({title, metaLine, modelId, forms, opts, paperCount, examRoom, foot: keyFoot})});
    files.push({name: 'committee/blank-grading-roster.docx', content: buildSeasonRosterDocx({title, metaLine, modelId, forms, opts, examRoom, foot: keyFoot})});
    files.push({
      name: 'committee/manifest.json',
      content: enc.encode(JSON.stringify({schema: 'wisaa.season-pack.v1', audience: 'committee_only', packVersionId: modelId, title, questionCount: forms[0].questions.length, totalPoints: opts.total, paperCount, examRoom, forms: forms.map(f => ({label: f.label, questionCount: f.questions.length})), containsAnswerKeys: true, simulationOnly}, null, 2)),
    });
    return binaryRes(buildZip(files), 'application/zip', `wisaa-season-committee-${modelId}.zip`);
  }

  if (isKey) {
    assertCompleteKeys(forms, WisaaError);
    const svgByPath = await fetchLocalSvgAssets(forms, request, env);
    const printAssets = await fetchExamPrintAssets(opts, request, env);
    return binaryRes(buildExamKeyDocx({
      title, metaLine, modelId, forms, opts: {...opts, isLtr}, svgByPath, ...printAssets,
      contentStatus: 'مفتاح إجابة من إعداد المعلم — للمعلم فقط', templateOrigin: 'معالج الإنشاء في وِساع',
      approvalStatus: simulationOnly ? 'محاكاة تدريبية غير رسمية' : 'للاستخدام المدرسي الداخلي', footerNote: keyFoot, brandLogoSvg: WISAA_MONO_PRINT_SVG,
    }), mime, 'wisaa-create-answer-key.docx');
  }
  const svgByPath = await fetchLocalSvgAssets(forms, request, env);
  const printAssets = await fetchExamPrintAssets(opts, request, env);
  return binaryRes(buildExamSheetDocx({
    title, metaLine, modelId, forms, opts: {...opts, isLtr}, svgByPath, ...printAssets,
    footerNote: sheetFoot, brandLogoSvg: WISAA_MONO_PRINT_SVG,
  }), mime, 'wisaa-create-sheet.docx');
}
