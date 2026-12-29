// Wisa'a public landing (/wisaa). Pure ESM, Cloudflare Worker SSR.
import {esc, svg, AR_DIGITS, WISAA_CONTACT, ASSET_VER} from './wisaa-shell.mjs';
import {WISAA_BRAND, WISAA_FAVICON_DATA_URI, renderWisaaBrandSvg} from './brand-assets.mjs';
import {QUESTION_TYPES} from './content-engine.mjs';
import {DIRECT_GENERATION_TYPES, AUTHORING_EDITOR_TYPES} from './question-plan.mjs';
import {OMR_MAX_QUESTIONS} from './omr-sheet.mjs';
import {MODELS as CATALOG_MODELS} from './catalog-lib.mjs';
import {renderStartExperience} from './start-experience.mjs';

const VISUALS_BASE = '/assets/wisaa-visuals';

export const SITE_FACTS = Object.freeze({
  questionTypes: QUESTION_TYPES.length,
  directGenerationTypes: DIRECT_GENERATION_TYPES.length,
  authoringEditorTypes: AUTHORING_EDITOR_TYPES.length,
  omrMax: OMR_MAX_QUESTIONS,
  formsDefault: 4,
  catalogModels: CATALOG_MODELS.length,
});

const N = n => esc(AR_DIGITS(n));

export function siteLayout({
  title = '',
  body = '',
  page = 'landing',
  context = 'bare',
  description = WISAA_BRAND.taglineAr,
  canonicalPath = '/wisaa',
} = {}) {
  const canonical = canonicalPath && canonicalPath.startsWith('/') ? canonicalPath : '';
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:locale" content="ar_SA">
<meta property="og:site_name" content="${esc(WISAA_BRAND.nameAr)}">
<meta property="og:image" content="${VISUALS_BASE}/wisaa-og-card.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${VISUALS_BASE}/wisaa-og-card.png">
${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ''}
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#1D4ED8">
<link rel="manifest" href="${VISUALS_BASE}/wisaa-manifest.webmanifest">
<link rel="apple-touch-icon" href="${VISUALS_BASE}/wisaa-icon-192.png?v=${ASSET_VER}">
<link rel="preload" as="font" type="font/woff2" href="/fonts/arabic-400.woff2" crossorigin>
<link rel="preload" as="font" type="font/woff2" href="/fonts/arabic-700.woff2" crossorigin>
<link rel="preload" as="image" type="image/webp" href="${VISUALS_BASE}/daylight-ribbon.webp?v=${ASSET_VER}" media="(min-width: 761px)" fetchpriority="high">
<script src="${VISUALS_BASE}/wisaa-theme-boot.js?v=${ASSET_VER}"></script>
<link rel="icon" type="image/svg+xml" href="${WISAA_FAVICON_DATA_URI}">
<link rel="stylesheet" href="/wisaa/wisaa-ui.css?v=${ASSET_VER}">
<link rel="stylesheet" href="/wisaa/wisaa-app.css?v=${ASSET_VER}">
<link rel="stylesheet" href="/wisaa/site-landing.css?v=${ASSET_VER}">
<link rel="stylesheet" href="${VISUALS_BASE}/wisaa-v51-island.css?v=${ASSET_VER}">
</head>
<body class="wisaa-body wisaa-app ws-site" data-wisaa-page="${esc(page)}" data-wisaa-context="${esc(context)}" itemscope itemtype="https://schema.org/WebApplication">
<meta itemprop="name" content="${esc(WISAA_BRAND.nameAr)}">
<meta itemprop="applicationCategory" content="EducationalApplication">
<meta itemprop="operatingSystem" content="Web">
<meta itemprop="inLanguage" content="ar">
<div data-wisaa-v51-island data-asset-ver="${ASSET_VER}">
 <div class="wisaa-v51-root ws-v51-ssr-shell" dir="rtl">
  <a class="ws-skip-link" href="#ws-main">انتقل إلى المحتوى</a>
  ${ssrV51Hero()}
  <main id="ws-main" class="ws-v51-ssr-below">${body}</main>
  ${siteFooter()}
 </div>
</div>
<script src="${VISUALS_BASE}/wisaa-ui-kit.js?v=${ASSET_VER}" defer></script>
<script src="/wisaa/wisaa-client.js?v=${ASSET_VER}" defer></script>
<script src="/wisaa/site-client.js?v=${ASSET_VER}" defer></script>
<script src="${VISUALS_BASE}/wisaa-motion.js?v=${ASSET_VER}" defer></script>
</body></html>`;
}

function ssrV51Hero() {
  return `<section id="ws-hero" class="ws-v51-ssr-hero" aria-labelledby="ws-v51-h1">
 <div aria-hidden="true" class="ws-v51-ssr-art">
  <picture>
   <source media="(min-width: 761px)" srcset="${VISUALS_BASE}/daylight-ribbon.webp?v=${ASSET_VER}" type="image/webp">
   <img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" alt="" decoding="async" fetchpriority="high" class="ws-v51-ssr-ribbon">
  </picture>
 </div>
 <header class="ws-v51-ssr-header">
  <div class="ws-v51-ssr-bar">
   ${brandLink('lph')}
   <nav aria-label="أقسام منصة وِساع" class="ws-v51-ssr-nav">
    <a href="/wisaa/create">الاختبارات</a>
    <a href="/wisaa/analytics">تحليل النتائج</a>
    <a href="/wisaa/archive">التجميعات</a>
    <a href="/wisaa/learn">ملخصات الطلاب</a>
    <a href="/wisaa/reports">التقارير</a>
   </nav>
   <div class="ws-v51-ssr-tools">
    <button type="button" class="ws-icon-btn" id="wisaa-theme-toggle" aria-label="تبديل المظهر">${svg('moon', 17)}</button>
    <a class="ws-v51-ssr-login" href="/wisaa/login">دخول</a>
    <a class="ws-v51-ssr-cta" href="/wisaa/create">أنشئ اختبارًا</a>
   </div>
  </div>
 </header>
 <div class="ws-v51-ssr-center">
  <div class="ws-v51-ssr-eyebrow">${svg('spark', 15)}<span>منهج سعودي · بنك ١٤٤٧ وتدريب ١٤٤٨ وبناء من مرجعك</span></div>
  <h1 id="ws-v51-h1">صمّم اختبارك السعودي<br><span>بذكاء وإخراج عالمي</span></h1>
  <p class="ws-v51-ssr-lead">من صورة ورقة أو وصف قصير إلى أوراق <bdi dir="ltr">A4</bdi> و<bdi dir="ltr">Word</bdi> بأربع صور مرتّبة ومفتاح معلم مستقل، تصحيح <bdi dir="ltr">OMR</bdi> بالكاميرا، وتحليل نتائج نور وإصدار الشهادات.</p>
  <form class="ws-v51-ssr-jewel" action="/wisaa/create">
   <div class="ws-v51-ssr-jtabs" aria-hidden="true">
    <span class="is-on">توليد اختبار</span><span>تحليل كشف نور</span><span>تجميعات QR</span><span>ملخصات الطلاب</span>
   </div>
   <div class="ws-v51-ssr-jbox">
    <label class="wisaa-sr-only" for="ws-v51-ssr-brief">وصف الاختبار المطلوب</label>
    <input id="ws-v51-ssr-brief" data-wisaa-v51-brief name="brief" type="text" placeholder="مثال: اختبار رياضيات للصف السادس الابتدائي — الفصل الثاني، ١٠ أسئلة في الكسور">
    <div class="ws-v51-ssr-jfoot">
     <div class="ws-v51-ssr-jlinks">
      <a href="/wisaa/create#upload">${svg('camera', 16)}<span>رفع صورة أو ملف</span></a>
      <a class="is-student" href="/wisaa/exam">${svg('target', 16)}<span>رمز الطالب</span></a>
     </div>
     <button type="submit">${svg('spark', 16)}<span>أنشئ الآن</span></button>
    </div>
   </div>
   <div class="ws-v51-ssr-jtrust">
    <span>بلا إعلانات للمعلم والطالب · تراجع الأسئلة والدرجات قبل التصدير دائمًا</span>
    <a href="/wisaa/family">ولي أمر؟ تابع ابنك برمز</a>
   </div>
  </form>
 </div>
</section>`;
}

function brandLink(uid = 'lph') {
  return `<a class="wisaa-brand-link ws-brand" href="/wisaa" aria-label="وِساع — الصفحة الرئيسية"><span class="ws-brand-mark" aria-hidden="true">${renderWisaaBrandSvg('mark-32', uid)}</span><span class="ws-brand-wordmark">وِساع</span></a>`;
}

const ANCHORS = [
  ['roles', 'أدوات وِساع'],
  ['ws-header-demo', 'جرّب الترويسة'],
  ['explore', 'المكتبة'],
  ['contact', 'تواصل معنا'],
];

function siteHeader() {
  return `<header class="wisaa-header ws-header" id="ws-header">
 <div class="ws-wrap wisaa-header-inner ws-header-in">
  <div class="ws-pill-bar">
   ${brandLink('lph')}
   <nav class="wisaa-nav ws-nav" id="ws-menu" aria-label="أقسام الصفحة">${ANCHORS.map(([id, label]) => `<a href="#${id}">${esc(label)}</a>`).join('')}<a class="ws-nav-login" href="/wisaa/login">حسابي / دخول</a></nav>
   <div class="wisaa-header-tools ws-header-tools">
    <button type="button" class="ws-icon-btn" id="wisaa-theme-toggle" aria-label="تبديل المظهر">${svg('moon', 17)}</button>
    <a class="ws-login-link" href="/wisaa/login">دخول</a>
    <a class="wisaa-btn-primary ws-cta-pill" href="/wisaa/create">أنشئ اختبارًا</a>
    <button type="button" class="ws-icon-btn ws-menu-btn" id="ws-menu-btn" aria-label="القائمة" aria-expanded="false" aria-controls="ws-menu">${svg('menu', 18)}</button>
   </div>
  </div>
 </div>
</header>`;
}

function frac(num, den) {
  return `<span class="w-frac"><span class="w-num">${num}</span><span class="w-den">${den}</span></span>`;
}

function heroAndPlayground() {
  const f = SITE_FACTS;
  const omrKey = [0, 2, 1, 3, 0, 1, 2, 0];
  const omrRows = omrKey.map((mark, idx) => {
    const isAmbig = idx === 5;
    const bubs = ['أ', 'ب', 'ج', 'د'].map((letter, bi) => {
      const cls = bi === mark ? (isAmbig ? 'ws-omr-bub is-ambig' : 'ws-omr-bub is-filled') : 'ws-omr-bub';
      return `<button type="button" class="${cls}" data-omr-row="${idx}" data-omr-col="${bi}" aria-label="السؤال ${AR_DIGITS(idx + 1)} خيار ${letter}" aria-pressed="${bi === mark ? 'true' : 'false'}">${letter}</button>`;
    }).join('');
    return `<div class="ws-omr-row${isAmbig ? ' is-ambig-row' : ''}" data-omr-row-el="${idx}">
     <span class="ws-omr-num">${AR_DIGITS(idx + 1)}</span>
     <div class="ws-omr-bubs">${bubs}</div>
     <span class="ws-omr-state${isAmbig ? ' is-ambig' : ' is-ok'}" data-omr-state="${idx}">${isAmbig ? 'تظليل ضعيف — انقر للحسم' : '✓'}</span>
    </div>`;
  }).join('');

  const sbInitial = [
    ['أ', 15, 63, 'emerald'],
    ['ب', 5, 21, 'ochre'],
    ['ج', 3, 12, 'slate'],
    ['د', 1, 4, 'crimson'],
  ];

  const bpUnits = [
    ['العمليات على الكسور', 7, 35, 7],
    ['المعادلات والنسب', 8, 40, 8],
    ['الهندسة والقياس', 5, 25, 5],
  ];

  return `<section class="ws-hero" id="top" aria-labelledby="ws-hero-title">
 <div class="ws-hero-grid-bg" aria-hidden="true"></div>
 <div class="ws-wrap">
  <div class="ws-hero-head">
   <p class="ws-hero-eyebrow"><span class="ws-eyebrow-dot" aria-hidden="true"></span>منصة التقويم المدرسي السعودي · ١٤٤٨ هـ</p>
   <h1 class="ws-hero-h1" id="ws-hero-title">اختباراتك السعودية،<br><span class="ws-hero-accent">من الإعداد إلى المتابعة</span></h1>
   <p class="ws-hero-lead">صمّم أوراق A4 و Word بـ ٤ ترتيبات للأسئلة، راجع تصحيح OMR بالكاميرا، وحلّل النتائج لإعداد خطط الدعم وتقارير الشواهد.</p>
   <div class="ws-hero-ctas">
    <a class="wisaa-btn-primary ws-btn-primary" href="/wisaa/create">${svg('plus', 17)}<span>للمعلم والمدرسة</span></a>
    <a class="ws-btn-secondary" href="/wisaa/student"><span class="ws-cta-live-dot" aria-hidden="true"></span><span>للطالب وولي الأمر</span></a>
   </div>
  </div>

  <!-- SIGNATURE SHOWSTOPPER: Sweeping 5-Card Interactive 3D Perspective Fan (Brilliant × Stripe) -->
  <p class="ws-demo-note">عرض تفاعلي ببيانات افتراضية للتجربة؛ تظهر بيانات فصلك بعد إدخالها في مساحة العمل.</p>
  <div class="ws-fan-stage" data-hero-fan data-demo="true" aria-label="بطاقات محاكاة للتجربة التفاعلية الخمس لمنصة وِساع">
   <div class="ws-fan-aura" aria-hidden="true"></div>
   <div class="ws-fan-arc">
    <!-- Card 1: Saudi A4 Exam Sheet -->
    <button type="button" class="ws-fan-card ws-fan-card--1 is-selected" data-fan-card="paper" aria-label="جرّب ورقة الاختبار A4 والنماذج الأربعة">
     <div class="ws-fan-hd">
      <strong>ورقة A4</strong>
      <span class="ws-fan-pill ws-fan-pill--blue">٤ نماذج</span>
     </div>
     <div class="ws-fan-paper" aria-hidden="true">
      <div class="ws-fp-top"><span></span><span></span></div>
      <div class="ws-fp-line ws-fp-line--lg"></div>
      <div class="ws-fp-line"></div>
      <div class="ws-fp-opts"><span>أ</span><span class="is-ok">ب</span><span>ج</span><span>د</span></div>
      <div class="ws-fp-opts"><span>أ</span><span>ب</span><span class="is-blue">ج</span><span>د</span></div>
     </div>
     <span class="ws-fan-foot">انقر للتجربة ←</span>
    </button>

    <!-- Card 2: OMR Optical Laser Scan -->
    <button type="button" class="ws-fan-card ws-fan-card--2" data-fan-card="omr" aria-label="جرّب تصحيح OMR بالكاميرا">
     <div class="ws-fan-hd">
      <strong>تصحيح OMR</strong>
      <span class="ws-fan-pill ws-fan-pill--emerald">قرار المعلم</span>
     </div>
     <div class="ws-fan-omr" aria-hidden="true">
      <div class="ws-fo-laser"></div>
      <div class="ws-fo-row"><i class="is-on"></i><i></i><i></i><i></i></div>
      <div class="ws-fo-row"><i></i><i></i><i class="is-on"></i><i></i></div>
      <div class="ws-fo-row"><i></i><i class="is-hit"></i><i></i><i></i></div>
      <div class="ws-fo-row"><i></i><i></i><i></i><i class="is-on"></i></div>
     </div>
     <span class="ws-fan-foot">اسحب واحسم الدائرة ←</span>
    </button>

    <!-- Card 3 (CENTER JEWEL): Live Mastery Analytics Curve -->
    <button type="button" class="ws-fan-card ws-fan-card--3 ws-fan-card--center" data-fan-card="analytics" aria-label="جرّب تحليل الإتقان الفوري">
     <div class="ws-fan-hd">
      <strong>تحليل الإتقان</strong>
      <span class="ws-fan-pill ws-fan-pill--emerald">عينة افتراضية</span>
     </div>
     <div class="ws-fan-kpi"><b>٨٢٪</b><small>متوسط درجات العينة</small></div>
     <svg class="ws-fan-chart" viewBox="0 0 180 62" fill="none" aria-hidden="true">
      <defs>
       <linearGradient id="wsFanLine" x1="0" y1="32" x2="180" y2="12" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#1D4ED8"/><stop offset="1" stop-color="#10B981"/></linearGradient>
       <linearGradient id="wsFanArea" x1="90" y1="6" x2="90" y2="62" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#10B981" stop-opacity="0.24"/><stop offset="1" stop-color="#1D4ED8" stop-opacity="0"/></linearGradient>
      </defs>
      <path d="M6 50 C 30 34, 48 44, 72 30 C 98 16, 118 32, 144 18 C 156 12, 166 10, 174 8 L 174 60 L 6 60 Z" fill="url(#wsFanArea)"/>
      <path d="M6 50 C 30 34, 48 44, 72 30 C 98 16, 118 32, 144 18 C 156 12, 166 10, 174 8" stroke="url(#wsFanLine)" stroke-width="3" stroke-linecap="round"/>
      <circle cx="72" cy="30" r="3.5" fill="#1D4ED8"/>
      <circle cx="174" cy="8" r="4.5" fill="#10B981"/>
     </svg>
     <div class="ws-fan-bars" aria-hidden="true">
      <span class="ws-fb-bar ws-fb-bar--em"></span>
      <span class="ws-fb-bar ws-fb-bar--bl"></span>
      <span class="ws-fb-bar ws-fb-bar--gd"></span>
     </div>
    </button>

    <!-- Card 4: Saudi Excellence Certificate (Wisaa Gold-Sapphire Crest — ZERO Govt Emblem) -->
    <button type="button" class="ws-fan-card ws-fan-card--4" data-fan-card="certs" aria-label="جرّب استوديو شهادات التفوّق">
     <div class="ws-fan-hd">
      <strong>شهادة تفوّق</strong>
      <span class="ws-fan-pill ws-fan-pill--gold">٤ ثيمات</span>
     </div>
     <div class="ws-fan-cert" aria-hidden="true">
      <div class="ws-fc-frame">
       <span class="ws-fc-seal">★</span>
       <div class="ws-fc-line ws-fc-line--t"></div>
       <div class="ws-fc-line"></div>
       <div class="ws-fc-line ws-fc-line--s"></div>
      </div>
     </div>
     <span class="ws-fan-foot">اكتب اسمك فورًا ←</span>
    </button>

    <!-- Card 5: Interactive Nafes Challenge -->
    <button type="button" class="ws-fan-card ws-fan-card--5" data-fan-card="nafes" aria-label="جرّب تحدّي نافس التفاعلي">
     <div class="ws-fan-hd">
      <strong>تحدّي نافس</strong>
      <span class="ws-fan-pill ws-fan-pill--emerald">+٥٠ XP</span>
     </div>
     <div class="ws-fan-nafes" aria-hidden="true">
      <div class="ws-fn-math"><span class="ws-fn-grid"><i></i><i></i><i></i><i></i></span><bdi dir="ltr">1/2 × 1/3</bdi></div>
      <div class="ws-fn-btns"><span class="ws-fn-ok">✓</span><span class="ws-fn-no">×</span></div>
     </div>
     <span class="ws-fan-foot">اختبر مهارتك الآن ←</span>
    </button>
   </div>

   <!-- Smart Live Exploration Retention Meter (٠ من ٥ -> ٥ من ٥) -->
   <div class="ws-explore-meter" data-explore-meter aria-live="polite">
    <span class="ws-em-label">جولة استكشاف وِساع:</span>
    <strong class="ws-em-count" data-em-count>١ من ٥</strong>
    <div class="ws-em-dots" aria-hidden="true">
     <span class="ws-em-dot is-done" data-em-dot="paper" title="ورقة A4"></span>
     <span class="ws-em-dot" data-em-dot="omr" title="تصحيح OMR"></span>
     <span class="ws-em-dot" data-em-dot="analytics" title="تحليل الإتقان"></span>
     <span class="ws-em-dot" data-em-dot="certs" title="شهادة تفوّق"></span>
     <span class="ws-em-dot" data-em-dot="nafes" title="تحدّي نافس"></span>
    </div>
    <span class="ws-em-msg" data-em-msg>انقر أي بطاقة فوق لتجربتها حيّة فورًا</span>
   </div>
  </div>

  <div class="ws-play-stage" id="playground" data-wisaa-playground aria-label="ساحة تجربة حيّة تفاعلية لمنصة وِساع">
   <div class="ws-play-chrome">
    <div class="ws-play-tabs" role="tablist" aria-label="أوضاع التجربة التفاعلية">
     <span class="ws-play-indicator" aria-hidden="true"></span>
     <button type="button" class="ws-play-tab is-active" role="tab" aria-selected="true" data-play-tab="paper" aria-controls="ws-panel-paper"><span>٠١</span>ورقة الاختبار A4</button>
     <button type="button" class="ws-play-tab" role="tab" aria-selected="false" data-play-tab="omr" aria-controls="ws-panel-omr"><span>٠٢</span>OMR والسبورة</button>
     <button type="button" class="ws-play-tab" role="tab" aria-selected="false" data-play-tab="analytics" aria-controls="ws-panel-analytics"><span>٠٣</span>تحليل الإتقان</button>
     <button type="button" class="ws-play-tab" role="tab" aria-selected="false" data-play-tab="certs" aria-controls="ws-panel-certs"><span>٠٤</span>الشهادات</button>
     <button type="button" class="ws-play-tab" role="tab" aria-selected="false" data-play-tab="blueprint" aria-controls="ws-panel-blueprint"><span>٠٥</span>جدول المواصفات</button>
    </div>
    <span class="ws-play-hint">جرّب التفاعل مباشرة — دون تسجيل</span>
   </div>

   <div class="ws-play-body">
    <!-- TAB 1 (DEFAULT): Live Interactive Saudi A4 Exam Sheet -->
    <div class="ws-play-panel is-active" id="ws-panel-paper" role="tabpanel" data-play-panel="paper">
     <div class="ws-play-toolbar">
      <label class="ws-school-field" for="ws-school-input">
       <span>اسم المدرسة</span>
       <input id="ws-school-input" type="text" value="ابتدائية الأفق النموذجية" maxlength="44" autocomplete="off" placeholder="اكتب اسم مدرستك هنا…">
      </label>
      <div class="ws-form-switcher" role="group" aria-label="اختر نموذج الاختبار">
       <span class="ws-switcher-lbl">النماذج الأربعة:</span>
       <button type="button" class="ws-pill-btn is-on" data-paper-form="0" aria-pressed="true">أ</button>
       <button type="button" class="ws-pill-btn" data-paper-form="1" aria-pressed="false">ب</button>
       <button type="button" class="ws-pill-btn" data-paper-form="2" aria-pressed="false">ج</button>
       <button type="button" class="ws-pill-btn" data-paper-form="3" aria-pressed="false">د</button>
      </div>
     </div>

     <div class="ws-paper-desk">
      <article class="ws-paper-sheet" aria-label="ورقة اختبار سعودية A4 حيّة">
       <header class="ws-paper-cliche">
        <div class="ws-cliche-col">
         <b>المملكة العربية السعودية</b>
         <span>إدارة التعليم</span>
         <span class="ws-cliche-school" data-school-live>ابتدائية الأفق النموذجية</span>
        </div>
        <div class="ws-cliche-mid">
         <span class="ws-form-badge" data-paper-form-badge>النموذج أ</span>
         <small>اختبار الفترة · ١٤٤٨ هـ</small>
        </div>
        <div class="ws-cliche-left">
         <b>المادة: الرياضيات</b>
         <span>الصف: السادس الابتدائي</span>
         <span>الدرجة: ٢٠ / ٢٠</span>
        </div>
       </header>
       <div class="ws-paper-student-bar">
        <span>اسم الطالب: .....................................</span>
        <span>الفصل: ........</span>
        <span>انقر على أي إجابة لتجربة التصحيح الفوري</span>
       </div>
       <div class="ws-paper-qs" data-paper-qs>
        <div class="ws-paper-q" data-paper-q="0">
         <div class="ws-paper-q-head">
          <span class="ws-paper-q-num">س١</span>
          <p class="ws-paper-q-stem">أوجد ناتج <bdi dir="ltr" class="w-math w-fexpr">${frac('١', '٢')}<span class="w-op"> + </span>${frac('٣', '٤')}</bdi> في أبسط صورة:</p>
         </div>
         <div class="ws-paper-opts">
          <button type="button" class="ws-paper-opt" data-q-idx="0" data-opt-orig="0"><span class="ws-opt-k">أ</span><bdi dir="ltr" class="w-math">${frac('٥', '٤')}</bdi></button>
          <button type="button" class="ws-paper-opt" data-q-idx="0" data-opt-orig="1"><span class="ws-opt-k">ب</span><bdi dir="ltr" class="w-math">${frac('٤', '٦')}</bdi></button>
          <button type="button" class="ws-paper-opt" data-q-idx="0" data-opt-orig="2"><span class="ws-opt-k">ج</span><bdi dir="ltr" class="w-math">${frac('٣', '٨')}</bdi></button>
          <button type="button" class="ws-paper-opt" data-q-idx="0" data-opt-orig="3"><span class="ws-opt-k">د</span><bdi dir="ltr" class="w-math">١</bdi></button>
         </div>
         <div class="ws-paper-fb" data-q-fb="0" aria-live="polite"></div>
        </div>
        <div class="ws-paper-q" data-paper-q="1">
         <div class="ws-paper-q-head">
          <span class="ws-paper-q-num">س٢</span>
          <p class="ws-paper-q-stem">ما قيمة س التي تحقق المعادلة <span class="w-math" dir="rtl">٢س + ٣ = ١١</span> ؟</p>
         </div>
         <div class="ws-paper-opts">
          <button type="button" class="ws-paper-opt" data-q-idx="1" data-opt-orig="0"><span class="ws-opt-k">أ</span><span>٣</span></button>
          <button type="button" class="ws-paper-opt" data-q-idx="1" data-opt-orig="1"><span class="ws-opt-k">ب</span><span>٤</span></button>
          <button type="button" class="ws-paper-opt" data-q-idx="1" data-opt-orig="2"><span class="ws-opt-k">ج</span><span>٥</span></button>
          <button type="button" class="ws-paper-opt" data-q-idx="1" data-opt-orig="3"><span class="ws-opt-k">د</span><span>٧</span></button>
         </div>
         <div class="ws-paper-fb" data-q-fb="1" aria-live="polite"></div>
        </div>
       </div>
       <footer class="ws-paper-foot">
        <span data-paper-key-line>مفتاح المعلم (النموذج أ): س١ أ · س٢ ب — يتغيّر تلقائيًا مع كل نموذج</span>
        <a href="/wisaa/create">افتح معالج الورقة وصدّر Word / PDF ←</a>
       </footer>
      </article>
     </div>
    </div>

    <!-- TAB 2: Interactive OMR Click-to-Resolve + Dark Obsidian Live Smartboard -->
    <div class="ws-play-panel" id="ws-panel-omr" role="tabpanel" data-play-panel="omr" hidden>
     <div class="ws-omr-split">
      <div class="ws-omr-card">
       <div class="ws-omr-head">
        <div>
         <strong>تصحيح OMR بالكاميرا (حتى ٦٠ خانة)</strong>
         <small data-omr-status>س٦: تظليل ضعيف — انقر على أي دائرة للحسم</small>
        </div>
        <div class="ws-omr-score-box">
         <strong class="ws-omr-score" data-omr-score>٧/٨ (٨٨٪)</strong>
         <button type="button" class="ws-mini-reset" data-omr-reset>إعادة</button>
        </div>
       </div>
       <div class="ws-omr-sheet" data-omr-sheet>${omrRows}</div>
       <div class="ws-panel-foot-inline">
        <span>المواضع الملتبسة لا تُصفّر تلقائيًا — القرار بيد المعلم.</span>
        <a href="/wisaa/grading">استوديو OMR ←</a>
       </div>
      </div>

      <div class="ws-live-card" aria-label="معاينة السبورة الصفية الحية">
       <div class="ws-live-head">
        <span class="ws-live-tag">السبورة الصفية الحيّة · بلا أسماء طلاب</span>
        <strong class="ws-live-total" data-sb-total>٢٤ تصويتًا</strong>
       </div>
       <p class="ws-live-q">س١: ما ناتج <bdi dir="ltr" class="w-math">1/2 + 3/4</bdi> في أبسط صورة؟ <small>انقر لتصويت طالب مباشر</small></p>
       <div class="ws-live-rows" data-sb-rows>
        ${sbInitial.map(([letter, cnt, pct, tone], i) => `
        <button type="button" class="ws-sb-row" data-sb-opt="${i}" aria-label="تصويت للخيار ${letter}">
         <span class="ws-sb-letter">${letter}</span>
         <span class="ws-live-track"><span class="ws-live-bar ws-live-bar--${tone}" data-sb-bar="${i}" style="inline-size:${pct}%"></span></span>
         <span class="ws-sb-meta"><b data-sb-pct="${i}">${AR_DIGITS(pct)}٪</b><small data-sb-cnt="${i}">${AR_DIGITS(cnt)}</small></span>
        </button>`).join('')}
       </div>
       <div class="ws-live-foot">
        <span>انضمام فوري برمز QR · تُحفظ الإجابات تلقائيًا في التحليل</span>
        <a href="/wisaa/live/host">أطلق جلسة حيّة ←</a>
       </div>
      </div>
     </div>
    </div>

    <!-- TAB 3 (NEW): Live Class Mastery Threshold & Dynamic SVG Spline Curve -->
    <div class="ws-play-panel" id="ws-panel-analytics" role="tabpanel" data-play-panel="analytics" data-demo="true" data-an-scores="[98,96,94,93,92,91,90,89,88,87,86,86,85,85,85,82,80,78,75,72,68,58,54,48,null,null]" hidden>
     <div class="ws-play-toolbar">
      <div class="ws-bp-head-copy">
       <strong>محاكاة حساب الإتقان من درجات افتراضية</strong>
       <small data-an-sub>٢٤ درجة افتراضية وغائبان. تغيير الحد يغيّر التصنيف فقط، ولا يغيّر الدرجات أو يدل على نمو التعلّم.</small>
      </div>
      <label class="ws-an-slider-wrap" for="ws-an-threshold">
       <span>حد الإتقان: <strong data-an-thresh-lbl>٨٥٪</strong></span>
       <input id="ws-an-threshold" type="range" min="70" max="95" step="5" value="85">
      </label>
     </div>
     <div class="ws-an-grid">
      <div class="ws-an-chart-card">
       <div class="ws-an-kpis">
        <div><small>المتقنون من الحاضرين</small><strong data-an-pct>٦٣٪</strong><small data-an-denominator>١٥ من ٢٤</small></div>
        <div><small>متوسط الدرجات</small><strong class="is-em" data-an-average>٨٢٪</strong></div>
        <div><small>الغائبون خارج المقام</small><strong data-an-absent>٢</strong></div>
       </div>
       <svg class="ws-an-svg" viewBox="0 0 420 130" fill="none" aria-label="توزيع درجات العينة الافتراضية بترتيب تصاعدي، وليس تطورًا زمنيًا">
        <defs>
         <linearGradient id="wsAnStroke" x1="0" y1="60" x2="420" y2="20" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#1D4ED8"/><stop offset="1" stop-color="#10B981"/></linearGradient>
         <linearGradient id="wsAnFill" x1="210" y1="10" x2="210" y2="128" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#10B981" stop-opacity="0.22"/><stop offset="1" stop-color="#1D4ED8" stop-opacity="0"/></linearGradient>
        </defs>
        <line x1="12" y1="35.6" x2="408" y2="35.6" stroke="currentColor" stroke-opacity="0.14" stroke-dasharray="4 4" data-an-thresh-line/>
        <path d="M16.00 74.08 L32.87 67.84 L49.74 63.68 L66.61 53.28 L83.48 49.12 L100.35 46.00 L117.22 42.88 L134.09 40.80 L150.96 38.72 L167.83 35.60 L184.70 35.60 L201.57 35.60 L218.43 34.56 L235.30 34.56 L252.17 33.52 L269.04 32.48 L285.91 31.44 L302.78 30.40 L319.65 29.36 L336.52 28.32 L353.39 27.28 L370.26 26.24 L387.13 24.16 L404.00 22.08 L 404 124 L 16 124 Z" fill="url(#wsAnFill)" data-an-area/>
        <path d="M16.00 74.08 L32.87 67.84 L49.74 63.68 L66.61 53.28 L83.48 49.12 L100.35 46.00 L117.22 42.88 L134.09 40.80 L150.96 38.72 L167.83 35.60 L184.70 35.60 L201.57 35.60 L218.43 34.56 L235.30 34.56 L252.17 33.52 L269.04 32.48 L285.91 31.44 L302.78 30.40 L319.65 29.36 L336.52 28.32 L353.39 27.28 L370.26 26.24 L387.13 24.16 L404.00 22.08" stroke="url(#wsAnStroke)" stroke-width="3.5" stroke-linecap="round" data-an-path/>
        <circle cx="404" cy="22.08" r="6" fill="#10B981" data-an-dot/>
       </svg>
      </div>
      <div class="ws-an-groups">
       <div class="ws-an-bar-row"><div><span>عند حد الإتقان أو أعلى</span><strong data-an-g1>١٥ طالبًا</strong></div><div class="ws-an-track"><span class="ws-an-fill is-em" data-an-b1 style="inline-size:63%"></span></div></div>
       <div class="ws-an-bar-row"><div><span>من ٦٠٪ إلى ما دون حد الإتقان</span><strong data-an-g2>٦ طلاب</strong></div><div class="ws-an-track"><span class="ws-an-fill is-bl" data-an-b2 style="inline-size:25%"></span></div></div>
       <div class="ws-an-bar-row"><div><span>أقل من ٦٠٪</span><strong data-an-g3>٣ طلاب</strong></div><div class="ws-an-track"><span class="ws-an-fill is-gd" data-an-b3 style="inline-size:12%"></span></div></div>
       <div class="ws-panel-foot-inline">
        <span>الدرجات مرتبة تصاعديًا؛ لا قياس قبلي أو بعدي في هذه العينة. استورد كشفك لحساب نتائج فعلية.</span>
        <a href="/wisaa/analytics">افتح استوديو التحليل الكامل ←</a>
       </div>
      </div>
     </div>
    </div>

    <!-- TAB 4: Live 4-Theme Certificate Studio -->
    <div class="ws-play-panel" id="ws-panel-certs" role="tabpanel" data-play-panel="certs" hidden>
     <div class="ws-play-toolbar">
      <label class="ws-school-field" for="ws-cert-name-input">
       <span>اسم الطالب / الطالبة</span>
       <input id="ws-cert-name-input" type="text" value="سارة العتيبي" maxlength="40" autocomplete="off" placeholder="اكتب اسمًا لمعاينة الشهادة…">
      </label>
      <div class="ws-cert-themes" role="group" aria-label="اختر تصميم الشهادة">
       <button type="button" class="ws-pill-btn is-on" data-cert-theme="royal" aria-pressed="true">ياقوتي ملكي</button>
       <button type="button" class="ws-pill-btn" data-cert-theme="heritage" aria-pressed="false">تراثي سعودي</button>
       <button type="button" class="ws-pill-btn" data-cert-theme="academic" aria-pressed="false">كحلي أكاديمي</button>
       <button type="button" class="ws-pill-btn" data-cert-theme="mono" aria-pressed="false">أحادي للطباعة</button>
      </div>
     </div>
     <div class="ws-cert-stage">
      <div class="ws-cert-mini" data-cert-frame data-theme-variant="royal">
       <div class="ws-cert-inner">
        <div class="ws-cert-top">
         <span class="ws-cert-school" data-school-live>ابتدائية الأفق النموذجية</span>
         <span class="ws-cert-year">١٤٤٨ هـ</span>
        </div>
        <p class="ws-cert-kicker">شهادة شكر وتفوّق</p>
        <p class="ws-cert-intro">تُمنح هذه الشهادة للطالبة المتميّزة</p>
        <strong class="ws-cert-recipient" data-cert-recipient>سارة العتيبي</strong>
        <p class="ws-cert-body">تقديرًا لتفوّقها في إتقان مهارات مادة الرياضيات وتحقيق نسبة <strong>٩٨٪</strong> في تقويم الفترة الأولى، متمنين لها دوام التوفيق والتميز.</p>
        <div class="ws-cert-bottom">
         <span>معلم المادة: ......................</span>
         <span class="ws-cert-seal" data-cert-theme-label>تصميم: ياقوتي ملكي</span>
         <span>مدير المدرسة: ......................</span>
        </div>
       </div>
      </div>
     </div>
     <div class="ws-panel-foot-inline">
      <span>إصدار دفعة شهادات جماعية من كشف «نور» حتى ٥٠٠ شهادة بضغطة واحدة.</span>
      <a href="/wisaa/analytics">افتح استوديو الشهادات الكامل ←</a>
     </div>
    </div>

    <!-- TAB 4: Live Interactive Blueprint Matrix with +/- Steppers -->
    <div class="ws-play-panel" id="ws-panel-blueprint" role="tabpanel" data-play-panel="blueprint" hidden>
     <div class="ws-play-toolbar">
      <div class="ws-bp-head-copy">
       <strong>مصفوفة جدول المواصفات وتوزيع بلوم</strong>
       <small data-bp-summary>٢٠ حصة · ٢٠ سؤالًا · تُعاد موازنة الأوزان تلقائيًا مع كل تعديل</small>
      </div>
      <div class="ws-form-switcher" role="group" aria-label="إجمالي أسئلة الاختبار">
       <span class="ws-switcher-lbl">الأسئلة:</span>
       <button type="button" class="ws-pill-btn is-on" data-bp-total="20" aria-pressed="true">٢٠</button>
       <button type="button" class="ws-pill-btn" data-bp-total="30" aria-pressed="false">٣٠</button>
       <button type="button" class="ws-pill-btn" data-bp-total="40" aria-pressed="false">٤٠</button>
      </div>
     </div>

     <div class="ws-bp-rows" data-bp-rows>
      ${bpUnits.map(([title, lessons, weight, qCount], idx) => `
      <div class="ws-bp-row" data-bp-row="${idx}">
       <div class="ws-bp-unit">
        <strong>${esc(title)}</strong>
        <small>الوزن النسبي: <b data-bp-weight="${idx}">${AR_DIGITS(weight)}٪</b></small>
       </div>
       <div class="ws-bp-stepper" role="group" aria-label="عدد حصص ${esc(title)}">
        <button type="button" class="ws-bp-step" data-bp-unit="${idx}" data-bp-dir="-1" aria-label="إنقاص حصص ${esc(title)}">−</button>
        <output class="ws-bp-val" data-bp-lessons="${idx}">${AR_DIGITS(lessons)}</output>
        <button type="button" class="ws-bp-step" data-bp-unit="${idx}" data-bp-dir="1" aria-label="زيادة حصص ${esc(title)}">+</button>
        <span class="ws-bp-unit-lbl">حصة</span>
       </div>
       <div class="ws-bp-qbox">
        <strong data-bp-qs="${idx}">${AR_DIGITS(qCount)}</strong>
        <span>أسئلة</span>
       </div>
      </div>`).join('')}
     </div>

     <div class="ws-bp-bloom" data-bp-bloom>
      <div class="ws-bp-bloom-col">
       <div class="ws-bp-bloom-hd"><span>تذكر</span><b data-bp-bloom-pct="0">٢٥٪ · ٥</b></div>
       <div class="ws-bp-track"><span class="ws-bp-fill" data-bp-bloom-bar="0" style="inline-size:25%"></span></div>
      </div>
      <div class="ws-bp-bloom-col">
       <div class="ws-bp-bloom-hd"><span>فهم</span><b data-bp-bloom-pct="1">٣٠٪ · ٦</b></div>
       <div class="ws-bp-track"><span class="ws-bp-fill" data-bp-bloom-bar="1" style="inline-size:30%"></span></div>
      </div>
      <div class="ws-bp-bloom-col">
       <div class="ws-bp-bloom-hd"><span>تطبيق</span><b data-bp-bloom-pct="2">٣٠٪ · ٦</b></div>
       <div class="ws-bp-track"><span class="ws-bp-fill" data-bp-bloom-bar="2" style="inline-size:30%"></span></div>
      </div>
      <div class="ws-bp-bloom-col">
       <div class="ws-bp-bloom-hd"><span>تحليل</span><b data-bp-bloom-pct="3">١٥٪ · ٣</b></div>
       <div class="ws-bp-track"><span class="ws-bp-fill ws-bp-fill--ochre" data-bp-bloom-bar="3" style="inline-size:15%"></span></div>
      </div>
     </div>

     <div class="ws-panel-foot-inline">
      <span>يرتبط الجدول مباشرة بمُجمّع الاختبارات وتصدير Word و PDF.</span>
      <a href="/wisaa/blueprint">افتح جدول المواصفات الكامل ←</a>
     </div>
    </div>
   </div>
  </div>

  <!-- BAND 1: Borderless Architectural Metric Rail (E2E-09b: dynamic ٢٥ & TOTAL_MODELS) -->
  <div class="ws-stats" aria-label="أرقام فعلية من المنصة">
   <div class="ws-stat-col"><b>${N(f.directGenerationTypes)}</b><span>أنواع في التوليد المباشر · ${N(f.authoringEditorTypes)} في المحرر المنظّم</span></div>
   <div class="ws-stat-col"><b>${N(f.catalogModels)}</b><span>نموذجًا في الفهرس؛ التوفر يختلف بحسب الفصل والطبعة</span></div>
   <div class="ws-stat-col"><b>${N(f.omrMax)}</b><span>خانة في ورقة التظليل OMR بالكاميرا</span></div>
   <div class="ws-stat-col"><b>${N(f.formsDefault)}</b><span>نماذج مرتّبة للاختبار الواحد (أ، ب، ج، د)</span></div>
  </div>
  <p class="ws-capability-note">يتضمن تعريف المحتوى ${N(f.questionTypes)} نوعًا؛ تختلف إمكانات التحرير والتصحيح والتصدير لكل نوع. <a href="/wisaa/studio#question-capabilities">اطّلع على دعم الأنواع والقنوات</a> · <a href="/wisaa/browse#catalog-coverage">راجع تغطية الفصل والطبعة وحالة المراجعة</a>.</p>
 </div>
</section>`;
}

function obsidianShowcaseBand() {
  const steps = [
    ['٠١', 'صياغة الورقة', 'ترويسة مدرسية سعودية، مرآة درجات، كسور رياضية منضبطة، و٤ نماذج بمفاتيح مستقلة بصيغة Word و A4.', '/wisaa/create', 'معالج الورقة'],
    ['٠٢', 'التصحيح والسبورة', 'مسح OMR بالكاميرا حتى ٦٠ خانة مع عزل المواضع الملتبسة، وجلسات صفية حيّة برمز QR بلا أسماء طلاب.', '/wisaa/grading', 'استوديو التصحيح'],
    ['٠٣', 'التحليل وخطة الدعم Δ', 'قراءة كشف «نور» وForms دون تحويل الغائب إلى صفر، وبناء خطة علاجية وكراسة طالب وإعادة قياس بعدي.', '/wisaa/analytics', 'التحليل والخطط'],
    ['٠٤', 'التقرير المقفل والشهادات', 'تقرير شواهد بأقسام رقمية غير قابلة للتعديل اليدوي، ودفعات شهادات بـ ٤ ثيمات مع اعتماد قائد المدرسة.', '/wisaa/reports', 'التقارير والشواهد'],
  ];

  return `<section class="ws-obsidian-band" id="showcase" data-obs-showcase aria-labelledby="ws-obs-h">
 <div class="ws-wrap">
  <header class="ws-obs-head">
   <p class="ws-obs-kicker">دورة التقويم المغلقة</p>
   <h2 class="ws-obs-h2" id="ws-obs-h">أربع محطات للعمل: إعداد، تصحيح، تحليل، وتوثيق</h2>
   <p class="ws-obs-sub">ابدأ بالورقة، ثم اربط النتائج أو استوردها للتحليل. راجع الأسئلة والتصحيح وخطة الدعم قبل اعتماد التقرير في المدرسة.</p>
  </header>

  <div class="ws-obs-grid">
   <div class="ws-obs-steps" role="tablist" aria-label="مراحل الدورة التقويمية">
    ${steps.map(([num, title, desc, href, linkLabel], idx) => `
    <button type="button" class="ws-obs-step${idx === 0 ? ' is-active' : ''}" role="tab" aria-selected="${idx === 0 ? 'true' : 'false'}" data-obs-step="${idx}" aria-controls="ws-obs-scene-${idx}">
     <span class="ws-obs-num">${num}</span>
     <span class="ws-obs-copy">
      <strong>${esc(title)}</strong>
      <span class="ws-obs-desc">${esc(desc)}</span>
     </span>
    </button>`).join('')}
   </div>

   <div class="ws-obs-stage">
    <!-- Scene 0: Paper & 4 Forms -->
    <div class="ws-obs-scene is-active" id="ws-obs-scene-0" role="tabpanel" data-obs-scene="0">
     <div class="ws-scene-bar"><span>٠١ · صياغة الورقة و٤ نماذج</span><span class="ws-scene-chip">Word (.docx) · A4 PDF</span></div>
     <div class="ws-scene-paper-art">
      <div class="ws-mock-sheet">
       <div class="ws-mock-cliche"><span>المملكة العربية السعودية</span><b>النموذج أ</b><span>الرياضيات · سادس</span></div>
       <div class="ws-mock-line is-w85"></div>
       <div class="ws-mock-opts"><i>أ</i><i class="is-key">ب</i><i>ج</i><i>د</i></div>
       <div class="ws-mock-line is-w70"></div>
       <div class="ws-mock-opts"><i class="is-key">أ</i><i>ب</i><i>ج</i><i>د</i></div>
      </div>
      <div class="ws-mock-forms">
       <span class="is-on">أ</span><span>ب</span><span>ج</span><span>د</span>
      </div>
     </div>
     <div class="ws-scene-foot"><span>توزيع متوازن من جدول المواصفات + مفتاح مستقل لكل نموذج</span><a href="/wisaa/create">افتح معالج الورقة ←</a></div>
    </div>

    <!-- Scene 1: OMR & Smartboard -->
    <div class="ws-obs-scene" id="ws-obs-scene-1" role="tabpanel" data-obs-scene="1" hidden>
     <div class="ws-scene-bar"><span>٠٢ · كاميرا OMR والسبورة الحيّة</span><span class="ws-scene-chip">٦٠ خانة · QR فوري</span></div>
     <div class="ws-scene-omr-art">
      <div class="ws-mock-scan">
       <span class="ws-scan-corner is-tr"></span><span class="ws-scan-corner is-tl"></span>
       <span class="ws-scan-corner is-br"></span><span class="ws-scan-corner is-bl"></span>
       <div class="ws-scan-row"><b>٠١</b><i class="is-hit">أ</i><i>ب</i><i>ج</i><i>د</i></div>
       <div class="ws-scan-row"><b>٠٢</b><i>أ</i><i>ب</i><i class="is-hit">ج</i><i>د</i></div>
       <div class="ws-scan-row"><b>٠٣</b><i>أ</i><i class="is-warn">ب</i><i>ج</i><i>د</i></div>
       <div class="ws-scan-badge">حسم المعلم ← لا تصفير تلقائي</div>
      </div>
      <div class="ws-mock-hud">
       <div class="ws-mock-hud-row"><span>أ</span><div><i style="inline-size:68%"></i></div><b>٦٨٪</b></div>
       <div class="ws-mock-hud-row"><span>ب</span><div><i class="is-ochre" style="inline-size:18%"></i></div><b>١٨٪</b></div>
       <div class="ws-mock-hud-row"><span>ج</span><div><i class="is-slate" style="inline-size:9%"></i></div><b>٩٪</b></div>
       <div class="ws-mock-hud-row"><span>د</span><div><i class="is-crimson" style="inline-size:5%"></i></div><b>٥٪</b></div>
      </div>
     </div>
     <div class="ws-scene-foot"><span>شاشة عرض صفي نقية دون أسماء طلاب + رصد آلي فوري</span><a href="/wisaa/grading">افتح التصحيح والسبورة ←</a></div>
    </div>

    <!-- Scene 2: Pre/Post Growth Δ & Remedial Plan -->
    <div class="ws-obs-scene" id="ws-obs-scene-2" role="tabpanel" data-obs-scene="2" hidden>
     <div class="ws-scene-bar"><span>٠٣ · مثال توضيحي لمقارنة قياسين</span><span class="ws-scene-chip">بيانات افتراضية · فرق +٢٦ نقطة</span></div>
     <div class="ws-scene-delta-art">
      <svg class="ws-delta-svg" viewBox="0 0 360 156" fill="none" role="img" aria-label="مثال افتراضي لقياسين: ٥٨٪ و٨٤٪؛ فرق حسابي وليس أثرًا مثبتًا للمنصة">
       <line x1="24" y1="132" x2="336" y2="132" stroke="rgba(255,255,255,0.14)" stroke-width="1"/>
       <line x1="24" y1="84" x2="336" y2="84" stroke="rgba(255,255,255,0.08)" stroke-dasharray="4 4"/>
       <line x1="24" y1="36" x2="336" y2="36" stroke="rgba(255,255,255,0.08)" stroke-dasharray="4 4"/>
       <path d="M44 102 C110 98, 148 74, 198 56 C248 40, 286 34, 316 28 L316 132 L44 132 Z" fill="rgba(52,211,153,0.14)"/>
       <path d="M44 102 C110 98, 148 74, 198 56 C248 40, 286 34, 316 28" stroke="#34D399" stroke-width="3" stroke-linecap="round"/>
       <circle cx="44" cy="102" r="5.5" fill="#F59E0B" stroke="#060B18" stroke-width="2"/>
       <circle cx="316" cy="28" r="6" fill="#34D399" stroke="#060B18" stroke-width="2"/>
      </svg>
      <div class="ws-delta-kpis">
       <div><span>القياس القبلي</span><b>٥٨٪</b></div>
       <div><span>قياس بعدي افتراضي</span><b class="is-jade">٨٤٪</b></div>
       <div><span>الفرق الحسابي</span><b class="is-brass">+٢٦ نقطة</b></div>
      </div>
      <div class="ws-delta-tiers">
       <span>مجموعة الدعم: ٥ طلاب</span>
       <span>التعزيز: ٦ طلاب</span>
       <span>الغائب مفصول بدقة</span>
      </div>
     </div>
     <div class="ws-scene-foot"><span>كراسة طالب Word تلقائية ومهمة إعادة قياس بعدي مستقل</span><a href="/wisaa/analytics">افتح التحليل والخطط ←</a></div>
    </div>

    <!-- Scene 3: Locked Evidence Report & Certificates -->
    <div class="ws-obs-scene" id="ws-obs-scene-3" role="tabpanel" data-obs-scene="3" hidden>
     <div class="ws-scene-bar"><span>٠٤ · التقرير المقفل والاعتماد الداخلي</span><span class="ws-scene-chip">سجل نسخ ثابت</span></div>
     <div class="ws-scene-report-art">
      <div class="ws-mock-report">
       <div class="ws-mock-rep-hd"><strong>مثال لتقرير الشواهد</strong><span>محاكاة غير معتمدة</span></div>
       <div class="ws-mock-rep-lock">
        <span class="ws-lock-pill">قسم رقمي مقفل</span>
        <span>مثال افتراضي: ٨٤٪ في القياس الثاني · فرق +٢٦ نقطة · ٢٤ حاضرًا · ١ غائب</span>
       </div>
       <div class="ws-mock-rep-row"><span>ملف الشواهد (خطة · تنفيذ · أثر)</span><b>٣ / ٣ مكتمل</b></div>
       <div class="ws-mock-rep-row"><span>شهادات التميز المرفقة</span><b>١٤ شهادة · ٤ ثيمات</b></div>
      </div>
     </div>
     <div class="ws-scene-foot"><span>اعتماد داخلي لقائد المدرسة دون تعديل يدوي على الأرقام</span><a href="/wisaa/reports">افتح التقارير والشواهد ←</a></div>
    </div>
   </div>
  </div>
 </div>
</section>`;
}

function samplesAndAlignmentBand() {
  const samples = [
    ['٠١', 'doc', 'ورقة اختبار A4 / Word', 'ترويسة مدرسية سعودية، كسور سليمة الاتجاه، و٤ نماذج مرتّبة بمفاتيحها.', '/wisaa/create', 'افتح معالج الورقة'],
    ['٠٢', 'camera', 'ورقة تظليل OMR (٦٠ خانة)', 'تصحيح بالكاميرا مع قائمة حسم المواضع الملتبسة ودمج المقالي.', '/wisaa/grading', 'عاين استوديو OMR'],
    ['٠٣', 'chart', 'تحليل كشف «نور» والشهادات', 'استيراد فوري مع فصل الغائب وبناء خطط علاجية ودفعة شهادات.', '/wisaa/analytics', 'جرّب ببيانات فصل'],
    ['٠٤', 'spark', 'تقرير شواهد المبادرات', 'مبادرات قصصية صوتية بقرارات متفرعة وتقرير أثر معتمد بلا اختبار.', '/wisaa/initiatives', 'استكشف المبادرات'],
  ];

  return `<section class="ws-samples-band" id="samples" aria-labelledby="ws-samples-h">
 <div class="ws-wrap">
  <header class="ws-sec-head">
   <span class="ws-sec-num">عيّنات حيّة</span>
   <h2 class="ws-sec-h2" id="ws-samples-h">اختبر مخرجات وِساع الحقيقية فورًا — دون انتظار</h2>
   <p class="ws-sec-sub">للمشرف، قائد المدرسة، والمعلم: افتح أي مخرج مباشر وشاهد دقة التنسيق العربي قبل تسجيل أي حساب.</p>
  </header>

  <div class="ws-samples-grid">
   ${samples.map(([num, iconName, title, desc, href, cta]) => `
   <a class="ws-sample-card" href="${href}">
    <div class="ws-sample-top">
     <span class="ws-sample-ico" aria-hidden="true">${svg(iconName, 19)}</span>
     <span class="ws-sample-num">${num}</span>
    </div>
    <h3>${esc(title)}</h3>
    <p>${esc(desc)}</p>
    <span class="ws-sample-cta">${esc(cta)} ←</span>
   </a>`).join('')}
  </div>

  <div class="ws-align-strip" role="region" aria-label="المواءمة مع معايير التقويم المدرسي">
   <div class="ws-align-lead">
    <strong>مواءمة تربوية مع متطلبات المدرسة السعودية</strong>
    <span>بنية تقويم وشواهد مصمّمة لتدعم مستهدفات التحصيل والجودة المدرسية.</span>
   </div>
   <div class="ws-align-items">
    <span class="ws-align-item"><b>«نافس»</b>تدريب وتحليل مهارات القراءة والرياضيات والعلوم</span>
    <span class="ws-align-item"><b>«تميز»</b>توثيق منظم للخطط العلاجية وقياس الأثر البعدي</span>
    <span class="ws-align-item"><b>خصوصية</b>تخزين منضبط وفصل صريح لبيانات المدرسة</span>
   </div>
  </div>
 </div>
</section>`;
}

function bentoAndNafesBand() {
  const f = SITE_FACTS;
  return `<section class="ws-bento-band" id="explore" aria-labelledby="ws-bento-h">
 <div class="ws-wrap">
  <header class="ws-sec-head">
   <span class="ws-sec-num">مختبرات التعلّم</span>
   <h2 class="ws-sec-h2" id="ws-bento-h">من بنك المنهج السعودي إلى التحدّي التفاعلي الفوري</h2>
   <p class="ws-sec-sub">أدوات حيّة يختبرها الطالب والمعلم مباشرة: تدريب نافس، نطق صوتي للمفردات، محاكاة قياس بالوقت، ومبادرات قصصية.</p>
  </header>

  <div class="ws-bento">
   <!-- Card 1 (Wide 2-col): Live Playable 1-Question Nafes Micro-Challenge -->
   <article class="ws-bento-card ws-bento-card--wide ws-nafes-try" data-nafes-try aria-labelledby="ws-nafes-q-h">
    <div class="ws-bento-meta">
     <span class="ws-bento-tag ws-bento-tag--emerald">جرّب سؤال نافس تفاعلي الآن</span>
     <span class="ws-bento-subtag">رياضيات · سادس ابتدائي</span>
    </div>
    <h3 class="ws-nafes-stem" id="ws-nafes-q-h">خزّان ماء سعته ٦٠ لترًا، امتلأ ربعه بالماء ثم أُضيف إليه ١٥ لترًا. كم لترًا يلزم ليمتلئ بالكامل؟</h3>
    <div class="ws-nafes-opts" role="group" aria-label="خيارات سؤال نافس">
     <button type="button" class="ws-nafes-opt" data-nafes-opt="0"><span>أ</span>١٥ لترًا</button>
     <button type="button" class="ws-nafes-opt" data-nafes-opt="1"><span>ب</span>٣٠ لترًا</button>
     <button type="button" class="ws-nafes-opt" data-nafes-opt="2"><span>ج</span>٤٥ لترًا</button>
     <button type="button" class="ws-nafes-opt" data-nafes-opt="3"><span>د</span>٢٠ لترًا</button>
    </div>
    <div class="ws-nafes-fb" data-nafes-fb aria-live="polite">اختر إجابة لتجربة التغذية الراجعة الفورية وتحليل المهارة.</div>
    <div class="ws-bento-foot">
     <a href="/wisaa/category/nafes">أكمل مسار تدريب نافس ←</a>
     <a href="/wisaa/student">مساحة الطالب ←</a>
    </div>
   </article>

   <!-- Card 2 (1-col): Clickable WordLab Phonics Sound Tile -->
   <article class="ws-bento-card ws-wordlab-card">
    <div class="ws-bento-meta">
     <span class="ws-bento-tag ws-bento-tag--ochre">مختبر الكلمات والنطق</span>
     <span class="ws-bento-subtag">١٬٧٢٨ كلمة</span>
    </div>
    <h3>نطق فوري ومفردات المنهج</h3>
    <p>٢٦ حرفًا، ٤٤ صوتًا صوتيًا، و١٦ وحدة مع استوديو تسجيل بشري مدمج.</p>
    <button type="button" class="ws-wl-tile" data-wl-speak="horizon" aria-label="استمع إلى نطق كلمة Horizon">
     <span class="ws-wl-word">
      <b dir="ltr">Horizon</b>
      <small dir="ltr">/həˈraɪ.zən/ · الأفق</small>
     </span>
     <span class="ws-wl-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
    </button>
    <div class="ws-bento-foot">
     <a href="/wisaa/language-lab">افتح مختبر الكلمات ←</a>
    </div>
   </article>

   <!-- Card 3 (1-col): Qiyas & 12-Grade Curriculum Bank -->
   <article class="ws-bento-card ws-qiyas-card">
    <div class="ws-bento-meta">
     <span class="ws-bento-tag">المنهج وقياس</span>
     <span class="ws-bento-subtag">${N(f.catalogModels)} نموذجًا</span>
    </div>
    <h3>الصفوف الـ ١٢ ومسارات قياس</h3>
    <p>القدرات، التحصيلي، STEP بمقاطع الاستماع، والرخصة المهنية بمحاكاة زمنية.</p>
    <div class="ws-qiyas-badge" aria-hidden="true">
     <span class="ws-qiyas-timer">٤٥:٠٠</span>
     <span>القدرات · التحصيلي · STEP</span>
    </div>
    <div class="ws-bento-foot">
     <a href="/wisaa/browse">مكتبة المنهج ←</a>
     <a href="/wisaa/category/qiyas">مسارات قياس ←</a>
    </div>
   </article>

   <!-- Card 4 (Wide 2-col): Interactive Initiatives Storybook Mini-Demo -->
   <article class="ws-bento-card ws-bento-card--wide ws-init-card" data-init-demo>
    <div class="ws-init-copy">
     <div class="ws-bento-meta">
      <span class="ws-bento-tag ws-bento-tag--emerald">المبادرات التفاعلية</span>
      <span class="ws-bento-subtag">سرد صوتي + تقرير شواهد</span>
     </div>
     <h3>رحلات قصصية بأثر بصري فوري دون اختبار تقليدي</h3>
     <p>يتخذ الطالب قرارات متفرعة في مبادرات القراءة وترشيد المياه، فيرى الأثر مباشرة ويُصدر تقرير شواهد موثق.</p>
     <div class="ws-init-choices" role="group" aria-label="جرّب قرارًا في مبادرة ترشيد المياه">
      <button type="button" class="ws-init-choice is-on" data-init-pick="save" aria-pressed="true">إصلاح التسرب فورًا</button>
      <button type="button" class="ws-init-choice" data-init-pick="wait" aria-pressed="false">تأجيل الفحص أسبوعًا</button>
     </div>
     <div class="ws-bento-foot">
      <a href="/wisaa/initiatives">استكشف المبادرات التفاعلية ←</a>
     </div>
    </div>
    <div class="ws-init-visual" aria-live="polite">
     <svg class="ws-tank-svg" viewBox="0 0 120 124" width="112" height="116" fill="none" role="img" aria-label="مؤشر منسوب المياه في مبادرة ترشيد المياه">
      <rect x="20" y="12" width="80" height="96" rx="14" stroke="currentColor" stroke-width="2.2" opacity="0.28"/>
      <clipPath id="ws-tank-clip"><rect x="23" y="15" width="74" height="90" rx="11"/></clipPath>
      <rect class="ws-tank-water" data-tank-water x="23" y="34" width="74" height="71" fill="#1D4ED8" clip-path="url(#ws-tank-clip)"/>
      <line x1="28" y1="45" x2="40" y2="45" stroke="currentColor" stroke-width="1.5" opacity="0.3"/>
      <line x1="28" y1="68" x2="40" y2="68" stroke="currentColor" stroke-width="1.5" opacity="0.3"/>
      <line x1="28" y1="90" x2="40" y2="90" stroke="currentColor" stroke-width="1.5" opacity="0.3"/>
     </svg>
     <span class="ws-tank-caption" data-tank-caption>وفّرت ٤٢ لترًا يوميًا · الخزّان عند ٧٩٪</span>
    </div>
   </article>
  </div>
 </div>
</section>`;
}

function rolesAndClosingBand() {
  const roles = [
    ['٠١', 'للمعلم والمعلمة', 'إعداد، تصحيح، وتوثيق في مساحة واحدة', ['٤ أنواع للتوليد المباشر ومحرر منظّم و٤ ترتيبات للورقة', 'تصحيح OMR بالكاميرا وجلسات صفية حيّة برمز QR', 'تحليل «نور» وForms، خطط علاجية، وشهادات جماعية'], '/wisaa/home', 'افتح لوحة المعلم'],
    ['٠٢', 'للطالب والطالبة', 'تدريب فوري ومختبر نطق بلا تعقيد', ['تدرّب مباشرة دون تسجيل في المنهج وقياس ونافس', 'مختبر الكلمات الإنجليزي والمبادرات التفاعلية بالصوت', 'دخول الاختبارات بالرمز مع دفتر أخطاء ذكي وتقدّم يومي'], '/wisaa/student', 'ادخل مساحة الطالب'],
    ['٠٣', 'لقائد المدرسة', 'حوكمة مدرسية واعتماد تقارير الأثر', ['مساحة مدرسة معزولة لعضويات المعلمين والأدوار', 'مراجعة تقارير الشواهد واعتمادها داخليًا بسجل نسخ ثابت', 'متابعة مؤشرات الإتقان والخطط العلاجية وروابط الأسرة'], '/wisaa/school', 'بوابة إدارة المدرسة'],
  ];

  return `<section class="ws-roles-editorial" id="roles" aria-labelledby="ws-roles-h">
 <div class="ws-wrap">
  <header class="ws-sec-head">
   <span class="ws-sec-num">لكل دور</span>
   <h2 class="ws-sec-h2" id="ws-roles-h">مساحة منضبطة لكل عضو في المدرسة السعودية</h2>
   <p class="ws-sec-sub">فصل واضح بين مساحة المعلم ومساحة الطالب وبوابة قائد المدرسة — يدخل كل مستخدم مباشرة إلى أدواته.</p>
  </header>
  <div class="ws-roles-rail">
   ${roles.map(([num, title, sub, items, href, cta]) => `
   <article class="ws-role-col">
    <span class="ws-role-num">${num}</span>
    <h3>${esc(title)}</h3>
    <p class="ws-role-sub">${esc(sub)}</p>
    <ul class="ws-role-list">${items.map(it => `<li>${esc(it)}</li>`).join('')}</ul>
    <a class="ws-role-link" href="${href}">${esc(cta)} ←</a>
   </article>`).join('')}
  </div>
 </div>
</section>

<section class="ws-final-cta" aria-labelledby="ws-final-h">
 <div class="ws-wrap">
  <div class="ws-final-inner">
   <div class="ws-final-copy">
    <span class="ws-final-kicker">جاهز للبدء</span>
    <h2 id="ws-final-h">ابنِ أول اختبار سعودي موثّق خلال ٣ دقائق</h2>
    <p>ابدأ مجانًا دون بطاقة ائتمان — أنشئ ورقتك بـ ٤ نماذج، وصدّرها Word و A4 PDF فورًا.</p>
   </div>
   <div class="ws-final-actions">
    <a class="ws-final-primary" href="/wisaa/create">ابدأ بإنشاء اختبارك</a>
    <a class="ws-final-ghost" href="/wisaa/pro">استعرض الباقات للمدارس</a>
   </div>
  </div>
 </div>
</section>`;
}

function siteFooter() {
  const c = WISAA_CONTACT;
  return `<footer class="ws-footer" id="contact" aria-labelledby="ws-footer-h">
 <div class="ws-wrap">
  <h2 class="ws-sr" id="ws-footer-h">تواصل معنا وروابط المنصة</h2>
  <div class="ws-footer-grid">
   <div class="ws-footer-brand">
    ${brandLink('lpf')}
    <p>مساحة عربية لإنشاء الاختبارات ومراجعة أسئلتها وتنسيق أوراقها، مع نماذج للتدريب وأدوات للمعلم والطالب.</p>
    <p class="ws-footer-note">منصة تقويم تعليمية مستقلة — لا تمثل الهوية أو القوالب اعتمادًا رسميًا من جهة حكومية.</p>
   </div>
   <div><h3>المنصة</h3><ul>
    <li><a href="/wisaa/home">لوحة المعلم</a></li><li><a href="/wisaa/create">أنشئ اختبارك</a></li><li><a href="/wisaa/blueprint">جدول المواصفات</a></li><li><a href="/wisaa/browse">مكتبة المنهج</a></li><li><a href="/wisaa/student">مساحة الطالب</a></li><li><a href="/wisaa/language-lab">مختبر الكلمات</a></li>
   </ul></div>
   <div><h3>روابط</h3><ul>
    <li><a href="/wisaa/tools">أدوات المعلم</a></li><li><a href="/wisaa/school">إدارة المدرسة</a></li><li><a href="/wisaa/pro">الباقات</a></li><li><a href="/wisaa/about">عن وِساع</a></li><li><a href="/wisaa/privacy">الخصوصية</a></li><li><a href="/wisaa/terms">الشروط</a></li><li><a href="/">مسار نافس</a></li>
   </ul></div>
   <div><h3>تواصل معنا</h3><ul>
    ${c.whatsapp.map((w, i) => `<li><a href="${esc(w.href)}" target="_blank" rel="noopener">واتساب${i ? ' ٢' : ''}: <span dir="ltr">${esc(w.label)}</span></a></li>`).join('')}
    <li><a href="mailto:${esc(c.email)}"><span dir="ltr">${esc(c.email)}</span></a></li>
    <li><a href="${esc(c.telegram)}" target="_blank" rel="noopener">تيليجرام: <span dir="ltr">@${esc(c.telegram.split('/').pop())}</span></a></li>
    <li><a href="/wisaa/contact">كل قنوات التواصل ←</a></li>
   </ul></div>
  </div>
  <div class="ws-footer-bottom">
   <span>© ٢٠٢٦ وِساع — نافس مسار داخل المنصة.</span>
   <nav aria-label="روابط قانونية"><a href="/wisaa/privacy">الخصوصية</a><a href="/wisaa/terms">الشروط</a><a href="/wisaa/contact">تواصل معنا</a></nav>
  </div>
 </div>
</footer>`;
}

let cached = null;
export function renderLanding() {
  if (cached) return cached;
  cached = siteLayout({
    title: `${WISAA_BRAND.nameAr} — اختبارات تبدأ بفكرتك`,
    page: 'landing',
    context: 'bare',
    description: 'أنشئ اختبارك، راجع أسئلته، واختر ترويسته وتنسيقه. ابدأ من طلبك أو موادك، أو تصفح نماذج المكتبة والتدريب في وِساع.',
    body: renderStartExperience(),
  });
  return cached;
}
