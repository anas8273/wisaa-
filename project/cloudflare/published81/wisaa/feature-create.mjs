// Feature: create wizard (/wisaa/create) — guided 3-phase sheet builder (setup → questions → print)
// plus a same-origin print view (/wisaa/create/print). Pure ESM for Cloudflare Workers (no node: imports).
// The browser builds every dynamic node with createElement/textContent; SSR escapes every value with esc().
import {appLayout, esc, svg, ASSET_VER} from './wisaa-shell.mjs';
import {WISAA_FAVICON_DATA_URI} from './brand-assets.mjs';
import {UNITS as CATALOG_UNITS, MODELS as CATALOG_MODELS, FORM_LABELS} from './catalog-lib.mjs';
import {QUESTION_TYPES, WISAA_TRACKS} from './content-engine.mjs';
import {buildExamSheetDocx, buildExamKeyDocx, normalizeSaudiPrintOpts, fetchLocalSvgAssets, DOCX_MIME} from './docx-export.mjs';
import {WISAA_MONO_PRINT_SVG, isEnglishQuestions} from './doc-math-qr.mjs';
import wizardCss from './create-wizard.css?raw';
import wizardJs from './create-wizard.js?raw';
import paperJs from './create-paper.js?raw';
import printCss from './create-print.css?raw';
import printJs from './create-print.js?raw';

const JS = 'application/javascript; charset=utf-8';
const CSS = 'text/css; charset=utf-8';
export const assets = {
  '/wisaa/create-wizard.css': {type: CSS, body: wizardCss},
  '/wisaa/create-wizard.js': {type: JS, body: wizardJs},
  '/wisaa/create-paper.js': {type: JS, body: paperJs},
  '/wisaa/create-print.css': {type: CSS, body: printCss},
  '/wisaa/create-print.js': {type: JS, body: printJs},
};

// Compact, answer-key-free curriculum data for the wizard: real Nafes units with their model and skill counts.
// Never includes CATALOG_ITEMS (which hold answer keys).
function buildWizardData() {
  const units = CATALOG_UNITS.map(u => {
    const models = CATALOG_MODELS.filter(m => m.unitId === u.id);
    const skills = [...new Set(models.flatMap(m => m.skills || []))];
    const terms = [...new Set(models.map(m => Number(m.term)).filter(Boolean))].sort();
    const track = models[0]?.track || '';
    return {id: u.id, gradeId: u.gradeId, subject: u.subject, title: u.title, models: models.length, skills, terms, track};
  }).filter(u => u.models > 0);
  const types = QUESTION_TYPES.map(t => ({id: t.id, nameAr: t.nameAr, group: t.group}));
  const tracks = WISAA_TRACKS.map(t => ({id: t.id, nameAr: t.nameAr}));
  return {units, types, tracks};
}
let DATA_JSON = null;
const dataJson = () => (DATA_JSON ??= JSON.stringify(buildWizardData()).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026'));

function wizardBody() {
  return `<div class="cw-app" id="cw-app" data-ready="0">
 <div class="cw-chrome-top">
  <header class="cw-top wz-top" id="cw-top">
   <div class="cw-top-row">
    <button type="button" class="cw-round cw-back-btn" id="cw-back" aria-label="رجوع"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>
    <div class="cw-top-mid">
     <ol class="cw-stepper" id="cw-stepper" aria-label="مراحل الإنشاء">
      <li data-phase="1"><span class="cw-dot">١</span><span class="cw-ph-name">النوع والمعلومات</span></li>
      <li class="cw-sep" aria-hidden="true"></li>
      <li data-phase="2"><span class="cw-dot">٢</span><span class="cw-ph-name">الأسئلة</span></li>
      <li class="cw-sep" aria-hidden="true"></li>
      <li data-phase="3"><span class="cw-dot">٣</span><span class="cw-ph-name">الطباعة</span></li>
     </ol>
     <div class="cw-title-row">
      <h1 class="cw-title" id="cw-title">أنشئ ورقتك</h1>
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
  <section class="cw-stage" id="cw-stage" aria-live="polite">
   <noscript><p class="cw-note">يحتاج معالج الإنشاء إلى تفعيل JavaScript في المتصفح.</p></noscript>
   <p class="cw-loading">جارٍ تجهيز المعالج…</p>
  </section>
  <aside class="cw-live-desk" id="cw-live-desk" aria-label="معاينة حية لورقة الاختبار السعودية">
   <div class="cw-desk-bar">
    <span class="cw-desk-label">معاينة حية للورقة (A4)</span>
    <span class="cw-desk-meta" id="cw-desk-meta">تتحدّث فوريًا مع كل اختيار</span>
   </div>
   <div class="cw-desk-paper" id="cw-desk-paper">
    <div class="cw-desk-cliche">
     <div><b>ترويسة المدرسة (اختياري)</b><span>إدارة التعليم · المدرسة</span><span>العام الدراسي ١٤٤٨ هـ</span></div>
     <div class="cw-desk-cliche-mid"><b id="cw-dp-kind">ورقة تقويم</b><span id="cw-dp-term">الفصل الدراسي الأول</span></div>
     <div class="cw-desk-cliche-left"><b id="cw-dp-subj">المادة: الرياضيات (مثال)</b><span id="cw-dp-grade">الصف: السادس الابتدائي</span><span id="cw-dp-total">الأسئلة: ١٠</span></div>
    </div>
    <div class="cw-desk-student">
     <span>اسم الطالب: ........................................</span>
     <span>الفصل: ..........</span>
     <span>الدرجة: ٢٠ / ٢٠</span>
    </div>
    <div class="cw-desk-units" id="cw-dp-units">اختر النوع والصف والمادة من لوحة الإعداد لتتشكّل بنية الورقة هنا مباشرة.</div>
    <div class="cw-desk-qs" id="cw-dp-qs"></div>
    <div class="cw-desk-foot"><span>أُعدّت عبر منصة وِساع — للاستخدام المدرسي الداخلي</span><span>٤ نماذج · OMR</span></div>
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
  <span class="cp-hint">اختر «حفظ بتنسيق PDF» من نافذة الطباعة لتحصل على ملف PDF.</span>
 </div>
 <div class="cp-toolbar-actions">
  <button type="button" id="cp-print" class="cp-btn">اطبع / احفظ PDF</button>
  <button type="button" id="cp-close" class="cp-btn cp-btn-ghost">إغلاق</button>
 </div>
</div>
<div id="cp-root" class="cp-root"><p class="cp-empty">لا توجد ورقة للطباعة. ارجع إلى <a href="/wisaa/create">معالج الإنشاء</a> وافتح المعاينة من مرحلة الطباعة.</p></div>`;
}

export function renderPage(path) {
  if (path === '/wisaa/create') {
    return appLayout({active: '/wisaa/create', title: 'أنشئ نموذجك', description: 'معالج إنشاء الاختبارات وأوراق العمل السعودية في وِساع بـ ٢٥ نوع سؤال ومعاينة A4 فورية وتصدير Word و PDF و ٤ نماذج بمفاتيح مستقلة.', body: wizardBody(), page: 'create-wizard', context: 'bare', focus: true,
      styles: ['/wisaa/create-wizard.css'], scripts: ['/wisaa/create-paper.js', '/wisaa/create-wizard.js'], mainClass: 'cw-main'});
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
</head>
<body class="cp-body">
${printBody()}
<script src="/wisaa/wisaa-shell.js?v=${ASSET_VER}" defer></script>
<script src="/wisaa/create-paper.js?v=${ASSET_VER}" defer></script>
<script src="/wisaa/create-print.js?v=${ASSET_VER}" defer></script>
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
  return (/\(([^()]{1,10})\)/.exec(s)?.[1] || /^FORM[-\s]*(.+)$/i.exec(s)?.[1] || s).trim().slice(0, 10);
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
  const out = raw.slice(0, 10).map(a => clip(a, 300)).filter(Boolean);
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

export function sanitizeCreateItem(q, includeKey) {
  if (!q || typeof q !== 'object') return null;
  const type = clip(q.type, 32) || 'mcq', stem = clipM(q.stem ?? q.q, 2000);
  if (!stem) return null;
  let options = (Array.isArray(q.options ?? q.o) ? (q.options ?? q.o) : []).slice(0, 12).map((o, i) =>
    o && typeof o === 'object' ? {id: clip(o.id, 32) || `opt_${i + 1}`, text: clip(o.text, 500)} : {id: `opt_${i + 1}`, text: clip(o, 500)}
  ).filter(o => o.text !== '');
  const clean = {id: clip(q.id, 64), type, q: stem, stem, options, o: options.map(x => x.text), s: clip(q.skillId || q.s || q.unit, 120)};
  const rawPts = Number(q.points ?? q.marks);
  if (Number.isFinite(rawPts) && rawPts > 0 && rawPts <= 100) clean.points = Math.round(rawPts * 100) / 100;
  if (q.unit) clean.unit = clip(q.unit, 40);
  if (q.passage) clean.passage = clipM(q.passage, 6000);
  const rawSrc = typeof (q.media?.src || q.img) === 'string' ? String(q.media?.src || q.img).trim() : '';
  const alt = clip(q.media?.alt || q.alt, 200);
  if (rawSrc && !rawSrc.includes('..') && /^\/(?!\/)[A-Za-z0-9/_.-]+\.(?:svg|png|jpe?g)$/i.test(rawSrc) && rawSrc.length <= 240) {
    clean.img = rawSrc;
    clean.alt = alt;
  } else if (rawSrc && rawSrc.length >= 32 && rawSrc.length <= 220000 && SAFE_MEDIA_DATA_RE.test(rawSrc)) {
    clean.media = {src: rawSrc, alt};
    clean.alt = alt;
  } else if (alt) {
    clean.alt = alt;
  }
  if (Array.isArray(q.subQuestions) && q.subQuestions.length) {
    clean.subQuestions = q.subQuestions.slice(0, 10).map((sq, si) => {
      if (!sq || typeof sq !== 'object') return null;
      const sqStem = clipM(sq.stem ?? sq.q, 1000);
      if (!sqStem) return null;
      const sqOpts = (Array.isArray(sq.options ?? sq.o) ? (sq.options ?? sq.o) : []).slice(0, 8).map((o, j) =>
        o && typeof o === 'object' ? {id: clip(o.id, 32) || `opt_${j + 1}`, text: clip(o.text, 400)} : {id: `opt_${j + 1}`, text: clip(o, 400)}
      ).filter(o => o.text !== '');
      const sqClean = {id: clip(sq.id, 64) || `sq_${si + 1}`, type: clip(sq.type, 32) || (sqOpts.length ? 'mcq' : 'short_answer'), stem: sqStem, options: sqOpts, o: sqOpts.map(x => x.text)};
      if (includeKey) {
        const sqIdx = Number.isInteger(sq.key) ? sq.key : (Number.isInteger(sq.correctIndex) ? sq.correctIndex : -1);
        if (sqIdx >= 0 && sqIdx < 12 && (!sqOpts.length || sqIdx < sqOpts.length)) {
          sqClean.key = sqIdx;
          sqClean.correctIndex = sqIdx;
        }
        if (sq.answerKey !== undefined && sq.answerKey !== null && sq.answerKey !== '') {
          sqClean.answerKey = typeof sq.answerKey === 'string' ? clip(sq.answerKey, 400) : sq.answerKey;
        }
        const sqExp = clipM(sq.explanation ?? sq.e, 1000);
        if (sqExp) { sqClean.explanation = sqExp; sqClean.e = sqExp; }
        const sqRub = sanitizeRubric(sq.rubric);
        if (sqRub) sqClean.rubric = sqRub;
        const sqAcc = sanitizeAcceptedAnswers(sq.acceptedAnswers);
        if (sqAcc) sqClean.acceptedAnswers = sqAcc;
      }
      return sqClean;
    }).filter(Boolean);
  }
  if (MATCH_T.has(type)) {
    const ak = q.answerKey && typeof q.answerKey === 'object' && !Array.isArray(q.answerKey) ? q.answerKey : null;
    const left = Array.isArray(q.matchLeft) ? q.matchLeft.slice(0, 16).map(x => clip(x, 300)).filter(Boolean) : (ak ? Object.keys(ak).slice(0, 16).map(x => clip(x, 300)) : []);
    let right = Array.isArray(q.matchRight) ? q.matchRight.slice(0, 16).map(x => clip(x, 300)).filter(Boolean) : (ak ? Object.keys(ak).slice(0, 16).map(k => clip(ak[k], 300)) : []);
    if (!Array.isArray(q.matchRight) && right.length > 1) right = right.slice(1).concat(right.slice(0, 1));
    clean.matchLeft = left; clean.matchRight = right;
  } else if (ORDER_T.has(type) && !options.length && Array.isArray(q.answerKey)) {
    options = q.answerKey.slice(0, 16).reverse().map((v, i) => ({id: `opt_${i + 1}`, text: clip(v, 300)})).filter(x => x.text);
    clean.options = options; clean.o = options.map(x => x.text);
  }
  if (includeKey) {
    const rawIdx = Number.isInteger(q.key) ? q.key : (Number.isInteger(q.correctIndex) ? q.correctIndex : -1);
    if (rawIdx >= 0 && rawIdx < 12 && (!options.length || rawIdx < options.length)) {
      clean.key = rawIdx;
      clean.correctIndex = rawIdx;
    }
    const ak = q.answerKey;
    if (ak !== undefined && ak !== null) {
      clean.answerKey = Array.isArray(ak) ? ak.slice(0, 16).map(x => clip(x, 300))
        : typeof ak === 'object' ? Object.fromEntries(Object.keys(ak).slice(0, 16).map(k => [clip(k, 200), clip(ak[k], 300)]))
          : typeof ak === 'boolean' ? ak : clip(ak, 500);
    }
    const exp = clipM(q.explanation ?? q.e, 1500);
    if (exp) { clean.explanation = exp; clean.e = exp; }
    const rubric = sanitizeRubric(q.rubric);
    if (rubric) clean.rubric = rubric;
    const acceptedAnswers = sanitizeAcceptedAnswers(q.acceptedAnswers);
    if (acceptedAnswers) clean.acceptedAnswers = acceptedAnswers;
  }
  return clean;
}

export async function handleApi(request, env, ctx, helpers) {
  const url = new URL(request.url), path = url.pathname.replace(/\/+$/, '');
  if ((path !== '/api/wisaa/create/sheet.docx' && path !== '/api/wisaa/create/key.docx') || request.method !== 'POST') return null;
  const {binaryRes, readJson, WisaaError} = helpers;
  const origin = request.headers.get('Origin');
  if (!origin || origin !== url.origin || request.headers.get('Sec-Fetch-Site') === 'cross-site') {
    throw new WisaaError(403, 'origin_rejected', 'رُفض الطلب لأن مصدره غير مطابق.');
  }
  const body = await readJson(request, 512 * 1024);
  if (!body || typeof body !== 'object') throw new WisaaError(400, 'invalid_payload', 'بيانات التصدير غير صالحة.');
  const isKey = path.endsWith('/key.docx');
  const rawSheets = Array.isArray(body.sheets) && body.sheets.length ? body.sheets : (Array.isArray(body.items) ? [{formLabel: body.formLabel || '', items: body.items}] : []);
  if (!rawSheets.length) throw new WisaaError(422, 'items_required', 'أضف سؤالًا واحدًا على الأقل قبل تصدير ملف Word.');
  if (rawSheets.length > 4) throw new WisaaError(422, 'too_many_forms', 'الحد الأقصى للنماذج في التصدير الواحد هو ٤ نماذج.');
  const forms = [];
  for (let i = 0; i < rawSheets.length; i++) {
    const rawItems = Array.isArray(rawSheets[i]?.items) ? rawSheets[i].items : [];
    if (rawItems.length > 80) throw new WisaaError(422, 'too_many_items', 'الحد الأقصى لعدد الأسئلة في النموذج الواحد هو ٨٠ سؤالًا.');
    const questions = rawItems.map(it => sanitizeCreateItem(it, isKey)).filter(Boolean);
    if (questions.length) forms.push({label: cleanFormCode(rawSheets[i]?.formLabel, i), questions});
  }
  if (!forms.length) throw new WisaaError(422, 'items_required', 'لا توجد أسئلة صالحة للتصدير.');

  const title = clip(body.title || rawSheets[0]?.title, 120) || 'ورقة أسئلة';
  const gradeLabel = clip(body.gradeLabel || rawSheets[0]?.gradeLabel, 60);
  const subjectLabel = clip(body.subjectLabel || rawSheets[0]?.subjectLabel, 60);
  const termLabel = clip(body.termLabel || rawSheets[0]?.termLabel, 40);
  const rawO = (body.opts && typeof body.opts === 'object') ? body.opts : body;
  const rawTot = Number(rawO.total);
  const names = Array.isArray(rawO.names) ? rawO.names.map(s => clip(s, 60)).filter(Boolean).slice(0, 60)
    : (typeof rawO.names === 'string' ? rawO.names.slice(0, 1500).split(/\r?\n|،|,/).map(s => clip(s, 60)).filter(Boolean).slice(0, 60) : []);
  const qs0 = forms[0].questions;
  const fallbackTot = qs0.every(q => q.points > 0) ? Math.round(qs0.reduce((s, q) => s + q.points, 0) * 100) / 100 : qs0.length;
  const opts = {
    ...normalizeSaudiPrintOpts({...rawO, logoDataUrl: rawO.logoDataUrl ?? body.logoDataUrl}, {subject: subjectLabel, grade: gradeLabel, term: termLabel || undefined}),
    total: Number.isFinite(rawTot) && rawTot >= 1 && rawTot <= 1000 ? Math.round(rawTot * 100) / 100 : fallbackTot,
    names,
  };
  const isLtr = /english|step|انجليز|إنجليز/i.test(opts.subject || subjectLabel) || isEnglishQuestions(forms[0].questions);
  const metaLine = [opts.grade || gradeLabel, opts.subject || subjectLabel, termLabel].filter(Boolean).join(' · ');
  const mime = helpers.DOCX || DOCX_MIME;
  if (isKey) {
    const missingKeyItems = [];
    for (const f of forms) {
      f.questions.forEach((q, qi) => {
        if (q.type === 'reading_comprehension' && Array.isArray(q.subQuestions) && q.subQuestions.length) {
          q.subQuestions.forEach((sq, si) => {
            if (!isObjectiveKeyResolved(sq)) {
              missingKeyItems.push({form: f.label, index: qi + 1, subIndex: si + 1, id: sq.id || q.id || '', type: sq.type});
            }
          });
        } else if (!isObjectiveKeyResolved(q)) {
          missingKeyItems.push({form: f.label, index: qi + 1, id: q.id || '', type: q.type});
        }
      });
    }
    if (missingKeyItems.length) {
      throw new WisaaError(
        422,
        'incomplete_answer_key',
        'لا يمكن تصدير مفتاح إجابة ناقص؛ أصلح مفاتيح الأسئلة المحددة أولًا.',
        {missingKeyItems}
      );
    }
    const svgByPath = opts.inPlaceKey ? await fetchLocalSvgAssets(forms, request, env) : null;
    return binaryRes(buildExamKeyDocx({
      title, metaLine, modelId: 'create', forms, opts: {...opts, isLtr}, svgByPath,
      contentStatus: 'مفتاح إجابة من إعداد المعلم — للمعلم فقط', templateOrigin: 'معالج الإنشاء في وِساع',
      approvalStatus: 'للاستخدام المدرسي الداخلي', footerNote: KEY_FOOT, brandLogoSvg: WISAA_MONO_PRINT_SVG,
    }), mime, 'wisaa-create-answer-key.docx');
  }
  const svgByPath = await fetchLocalSvgAssets(forms, request, env);
  return binaryRes(buildExamSheetDocx({
    title, metaLine, modelId: 'create', forms, opts: {...opts, isLtr}, svgByPath,
    footerNote: SHEET_FOOT, brandLogoSvg: WISAA_MONO_PRINT_SVG,
  }), mime, 'wisaa-create-sheet.docx');
}
