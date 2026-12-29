// Wisa'a app-shell site pages:
//   /wisaa/tools   — «أدوات المعلم» hub
//   /wisaa/pro     — «وِساع برو» executive 3-tier comparison (verified limits, no invented prices)
//   /wisaa/about   — «عن وِساع»
//   /wisaa/privacy — «سياسة الخصوصية» (clean Saudi PDPL-aligned policy)
//   /wisaa/terms   — «شروط الاستخدام»
//   /wisaa/contact — «تواصل معنا» (real WISAA_CONTACT channels + 6 mailto: topic chips)
//   /wisaa/login   — «حسابي» (full-viewport 50/50 split-screen teacher sign-in)
//   renderNotFoundPage — friendly Arabic 404 inside the app shell
// Pure ESM, safe for Cloudflare Worker SSR. Every dynamic value is escaped with esc().
import {appLayout, brandLockup, esc, svg, ico, breadcrumbs, banner, AR_DIGITS, WISAA_CONTACT, TOOLS_NAV} from './wisaa-shell.mjs';
import {QUESTION_TYPES} from './content-engine.mjs';
import {DIRECT_GENERATION_TYPES, AUTHORING_EDITOR_TYPES} from './question-plan.mjs';
import {OMR_MAX_QUESTIONS} from './omr-sheet.mjs';
import {MODELS as CATALOG_MODELS} from './catalog-lib.mjs';

const N = n => esc(AR_DIGITS(n));
const arCount = (n, s1, s2, s3_10, s11) => (n === 1 ? s1 : n === 2 ? s2 : (n % 100 >= 3 && n % 100 <= 10) ? `${AR_DIGITS(n)} ${s3_10}` : `${AR_DIGITS(n)} ${s11}`);

// Real default limits matching cloudflare/published81/wisaa/wisaa-entitlements.mjs (tierLimits).
// Keeping exact verified defaults here without inventing prices or unimplemented quotas.
const REAL_TIER_LIMITS = Object.freeze({
  free: Object.freeze({aiDailyLimit: 3, maxCertBatch: 30, canSchoolApprove: false}),
  teacher: Object.freeze({aiDailyLimit: 20, maxCertBatch: 200, canSchoolApprove: false}),
  school: Object.freeze({aiDailyLimit: 60, maxCertBatch: 500, canSchoolApprove: true}),
  expired: Object.freeze({aiDailyLimit: 0, maxCertBatch: 30, canSchoolApprove: false}),
});

const POLICY_DATE_AR = 'آخر تحديث: ديسمبر ٢٠٢٦';

const STYLES = ['/wisaa/site-pages.css'];
const SCRIPTS = ['/wisaa/site-client.js'];

const SUBNAV_ITEMS = [
  {href: '/wisaa/about', label: 'عن وِساع', icon: 'info', activeCls: ''},
  {href: '/wisaa/privacy', label: 'الخصوصية', icon: 'shield', activeCls: 'is-active--emerald'},
  {href: '/wisaa/terms', label: 'الشروط', icon: 'doc', activeCls: 'is-active--ochre'},
  {href: '/wisaa/contact', label: 'تواصل معنا', icon: 'mail', activeCls: 'is-active--emerald'},
];

function infoSubnav(currentHref) {
  return `<nav class="sp-subnav" aria-label="صفحات التعريف والسياسات">${SUBNAV_ITEMS.map(item => {
    const active = item.href === currentHref;
    const cls = `sp-subnav-link${active ? ' is-active' + (item.activeCls ? ' ' + item.activeCls : '') : ''}`;
    return `<a class="${cls}" href="${esc(item.href)}"${active ? ' aria-current="page"' : ''}>${svg(item.icon, 18)}<span>${esc(item.label)}</span></a>`;
  }).join('')}</nav>`;
}

function waContactHref(messageAr) {
  const base = WISAA_CONTACT.whatsapp[0]?.href || 'https://wa.me/966533234429';
  return `${base}?text=${encodeURIComponent(messageAr)}`;
}

// ============================================================================
// 1. /wisaa/tools — «أدوات المعلم»
// ============================================================================
const CORE_TOOL_META = {
  '/wisaa/blueprint': {
    tone: 'teal',
    desc: 'احسب جدول المواصفات السعودي بدقة وفق عدد الحصص ومستويات بلوم (تذكر، فهم، تطبيق، تحليل وتقويم)، وصدّره Word و PDF أو جمّع منه اختبارًا فورًا.',
    tags: ['جدول المواصفات', 'توزيع بلوم الدقيق', 'تصدير Word و PDF'],
    cta: 'افتح جدول المواصفات',
  },
  '/wisaa/builder': {
    tone: 'emerald',
    desc: 'جمّع اختبارك المخصّص من بنك وِساع عبر الصفوف الـ ١٢ والمسارات حتى ٤ نماذج مرتّبة مع ورقة التظليل (OMR) وWord ومفتاح الإجابة ورابط طلاب.',
    tags: ['تجميع من البنك', 'حتى ٤ نماذج وتظليل', 'ربط بجدول المواصفات'],
    cta: 'افتح مُجمّع الاختبارات',
  },
  '/wisaa/initiatives': {
    tone: 'amber',
    desc: 'مبادرات تفاعلية بالصوت المسموع والقرارات التفرّعية والأثر البصري المباشر مع مهمة نقل مستقلة وحفظ الاستكمال وتوليد تقرير شواهد فوري دون اختبار.',
    tags: ['سرد صوتي + ترجمة', 'قرارات وأثر بصري', 'تقرير بلا اختبار'],
    cta: 'افتح المبادرات التفاعلية',
  },
  '/wisaa/review': {
    tone: 'teal',
    desc: 'افحص أسئلة بنك وِساع عبر الصفوف الـ ١٢ ومسارات قياس وفق ٤ معايير تحكيم تخصصية، وسجّل قرارات اعتماد بشري موقّعة مع سجل تدقيق وشهادة اعتماد قابلة للتصدير.',
    tags: ['تحكيم بشري موثّق', '٤ معايير جودة', 'تصدير JSON و CSV و A4'],
    cta: 'افتح بوابة التحكيم البشري',
  },
  '/wisaa/studio': {
    tone: 'teal',
    desc: `ابدأ بتوليد ${AR_DIGITS(DIRECT_GENERATION_TYPES.length)} أنواع أو بالمحرر المنظّم لـ ${AR_DIGITS(AUTHORING_EDITOR_TYPES.length)} أنواع، واستورد بنى أخرى حسب دعمها. راجع الأسئلة ثم أنشئ ترتيبات الورقة وصدّر Word أو احفظها.`,
    tags: [`${AR_DIGITS(DIRECT_GENERATION_TYPES.length)} أنواع للتوليد`, 'Word (.docx)', 'نماذج متعددة'],
    cta: 'افتح الاستوديو',
  },
  '/wisaa/grading': {
    tone: 'amber',
    desc: `صحّح أوراق التظليل (OMR) بالتصوير حتى ${AR_DIGITS(OMR_MAX_QUESTIONS)} سؤالًا مع دمج المقالي، وأدر الجلسات الصفية وكشف المدرسة.`,
    tags: ['تصحيح بالكاميرا', 'حتى ٦٠ سؤالًا', 'قرار المعلم أولًا'],
    cta: 'افتح التصحيح',
  },
  '/wisaa/analytics': {
    tone: 'emerald',
    desc: 'حلّل كشوف «نور» وملفات نتائج Microsoft Forms دون تحويل الغائب إلى صفر، وابنِ خططًا علاجية وإعادة قياس بعدي وشهادات جماعية.',
    tags: ['نور و Forms', 'خطط علاجية', 'شهادات'],
    cta: 'افتح التحليل',
  },
  '/wisaa/reports': {
    tone: 'teal',
    desc: 'أعدّ تقارير الأنشطة والخطط والمبادرات مع توثيق الشواهد (خطة، تنفيذ، أثر)، وسير مراجعة واعتماد داخلي داخل المدرسة.',
    tags: ['شواهد موثّقة', 'نسخ وإصدارات', 'اعتماد داخلي'],
    cta: 'افتح التقارير',
  },
  '/wisaa/teacher-tools': {
    tone: 'emerald',
    desc: 'تحضير الدروس، كشف المتابعة والحضور، توثيق وقائع السلوك والإحالات منفصلة، روابط الأسرة، ملف إنجاز المعلم، ومكتبة النماذج المشتركة.',
    tags: ['تحضير وحضور', 'سلوك وإحالات', 'مكتبة النماذج'],
    cta: 'افتح السجلات',
  },
  '/wisaa/school': {
    tone: 'amber',
    desc: 'إدارة مساحة المدرسة، أدوار المعلمين والمدير، دورة العام الدراسي، ومراجعة التقارير والخطط لاعتمادها داخليًا.',
    tags: ['عضويات المدرسة', 'اعتماد داخلي', 'تدوير العام'],
    cta: 'افتح بوابة المدرسة',
  },
  '/wisaa/sources': {
    tone: 'teal',
    desc: 'احفظ النصوص التي يحق لك استخدامها، وراجع كل إصدار، ثم اختر مقتطفًا موثّقًا لبناء أسئلة اختبارك.',
    tags: ['مراجعك الخاصة', 'إصدارات ومراجعة', 'مقتطفات موثّقة'],
    cta: 'افتح مراجعي',
  },
  '/wisaa/admin': {
    tone: 'amber',
    desc: 'لوحة حوكمة المنصة: إحصاءات النشر، مراجعة محتوى المجتمع قبل النشر، وضوابط بوابة التحكيم البشري.',
    tags: ['مراجعة المجتمع', 'إشراف المنصة', 'تدقيق وصلاحيات'],
    cta: 'افتح لوحة الإدارة',
  },
  '/wisaa/learn': {
    tone: 'emerald',
    desc: 'التدريب التفاعلي المستقل للطلاب مع دفتر الأخطاء والمراجعة المتباعدة، بالإضافة إلى مدرب الكتابة متعدد المراحل (عربي وإنجليزي).',
    tags: ['مراجعة متباعدة', 'مدرب الكتابة', 'دون حساب'],
    cta: 'افتح التدريب',
  },
  '/wisaa/family': {
    tone: 'teal',
    desc: 'مساحة متابعة ولي الأمر لعرض تقدم ابنه وحده وخطوة دعم منزلية واحدة، دون كشف درجات الزملاء أو الملاحظات الصفية الخاصة.',
    tags: ['رمز مؤقت FAM', 'خصوصية الطالب وحده', 'تفضيلات التنبيه'],
    cta: 'افتح بوابة الأسرة',
  },
};

const SPECIALIST_TOOLS = [
  {
    href: '/wisaa/grading',
    icon: 'grid',
    tone: 'amber',
    title: 'أوراق التظليل (OMR) والطباعة',
    desc: `اطبع ورقة إجابة منظمة بزوايا قراءة أربع حتى ${AR_DIGITS(OMR_MAX_QUESTIONS)} سؤالًا لكل نموذج مع خانات للأسئلة المقالية، ثم صوّرها لتظهر الدرجة وتُراجَع المواضع الملتبسة.`,
    tags: ['SVG جاهز للطباعة', `حتى ${AR_DIGITS(OMR_MAX_QUESTIONS)} سؤالًا`, 'مقالي + موضوعي'],
    cta: 'ابدأ تصحيح أوراق التظليل',
    extra: {href: '/api/wisaa/omr/sheet.svg?questions=20&form=%D8%A3&written=1', label: 'معاينة ورقة (٢٠ سؤالًا)', ext: true},
  },
  {
    href: '/wisaa/live/host',
    icon: 'radio',
    tone: 'teal',
    title: 'الجلسات الصفية المباشرة',
    desc: 'أطلق جلسة تفاعلية داخل الصف بثلاث واجهات منفصلة: لوحة المعلم، شاشة العرض للسبورة برمز مؤقت، ودخول الطلاب برمز الجلسة أو ببطاقات الكاميرا.',
    tags: ['لوحة المعلم', 'شاشة عرض', 'بطاقات كاميرا'],
    cta: 'أطلق جلسة مباشرة',
    extra: {href: '/wisaa/live/join', label: 'شاشة دخول الطالب', ext: false},
  },
  {
    href: '/wisaa/analytics',
    icon: 'award',
    tone: 'emerald',
    title: 'الشهادات الفردية والجماعية',
    desc: `أصدر شهادات التفوق والتقدير دفعة واحدة (حتى ${AR_DIGITS(REAL_TIER_LIMITS.free.maxCertBatch)} في المجاني و${AR_DIGITS(REAL_TIER_LIMITS.teacher.maxCertBatch)} للمعلم و${AR_DIGITS(REAL_TIER_LIMITS.school.maxCertBatch)} للمدرسة) بصيغة Word وحزمة HTML للطباعة.`,
    tags: ['Word موحّد', 'حزمة ZIP + HTML', 'طباعة / PDF'],
    cta: 'إصدار الشهادات',
  },
  {
    href: '/wisaa/studio',
    icon: 'layers',
    tone: 'teal',
    title: 'جسر Microsoft Forms',
    desc: 'صدّر حزمة أسئلة جاهزة لبناء نماذج Forms واحفظ روابط التكرار لمشاركتها في المدرسة، ثم طابق ملف نتائج Excel (.xlsx) بكشف الفصل بدقة.',
    tags: ['قوالب Forms', 'تصدير حزمة', 'مطابقة Excel'],
    cta: 'قوالب وتصدير Forms',
    extra: {href: '/wisaa/analytics', label: 'مطابقة نتائج Excel', ext: false},
  },
  {
    href: '/wisaa/analytics',
    icon: 'target',
    tone: 'emerald',
    title: 'الخطط العلاجية وكراسة الطالب',
    desc: 'حوّل نتائج التحليل مباشرة إلى حزمة متصلة: خطة علاجية حسب المهارات المتعثرة، وكراسة طالب Word للطباعة، ومسودة تقرير مع إعادة قياس بعدي.',
    tags: ['كراسة Word', 'إعادة قياس بعدي', 'توثيق التنفيذ'],
    cta: 'بناء خطة علاجية',
  },
  {
    href: '/wisaa/language-lab',
    icon: 'abc',
    tone: 'amber',
    title: 'مختبر الكلمات واللغة الإنجليزية',
    desc: 'جولات تدريب تفاعلية قصيرة للحروف والأصوات والمفردات الإنجليزية من المتصفح مباشرة، مناسبة للحصة الصفية أو التدريب المنزلي.',
    tags: ['حروف وأصوات', 'مفردات', 'يعمل من المتصفح'],
    cta: 'افتح مختبر الكلمات',
    extra: {href: '/wisaa/exam', label: 'دخول اختبار برمز', ext: false},
  },
];

export function renderToolsHubPage() {
  const coreCards = TOOLS_NAV.map(([href, label, icon]) => {
    const m = CORE_TOOL_META[href] || {tone: 'teal', desc: '', tags: [], cta: 'افتح الأداة'};
    return `<article class="sp-tool-card" data-spotlight>
  <div class="sp-tool-head">${ico(icon, m.tone, 'sm')}<h3>${esc(label)}</h3></div>
  <p>${esc(m.desc)}</p>
  <div class="sp-tool-tags">${m.tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>
  <div class="sp-tool-foot"><a class="sp-tool-open" href="${esc(href)}">${esc(m.cta)} ←</a></div>
</article>`;
  }).join('\n');

  const specCards = SPECIALIST_TOOLS.map(item => `<article class="sp-tool-card" data-spotlight>
  <div class="sp-tool-head">${ico(item.icon, item.tone, 'sm')}<h3>${esc(item.title)}</h3></div>
  <p>${esc(item.desc)}</p>
  <div class="sp-tool-tags">${item.tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>
  <div class="sp-tool-foot">
   <a class="sp-tool-open" href="${esc(item.href)}">${esc(item.cta)} ←</a>
   ${item.extra ? `<a class="sp-tool-sublink" href="${esc(item.extra.href)}"${item.extra.ext ? ' target="_blank" rel="noopener"' : ''}>${esc(item.extra.label)}</a>` : ''}
  </div>
</article>`).join('\n');

  const quickItems = [
    ['/wisaa/create', 'spark', 'teal', 'أنشئ نموذجًا جديدًا', 'موجّه جاهز ومعاينة و Word'],
    ['/wisaa/grading', 'camera', 'amber', 'صحّح ورقة التظليل', 'تصوير الورقة وقراءة الدرجة'],
    ['/wisaa/live/host', 'radio', 'teal', 'جلسة صفية مباشرة', 'رمز دخول وشاشة للسبورة'],
    ['/wisaa/analytics', 'chart', 'emerald', 'حلّل النتائج وابنِ خطة', 'كشف نور و Forms والشهادات'],
  ];

  const totalCount = TOOLS_NAV.length + SPECIALIST_TOOLS.length;
  const body = `
${breadcrumbs([['/wisaa/home', 'الرئيسية'], [null, 'أدوات المعلم']], '/wisaa/home')}
${banner({
    icon: 'briefcase',
    title: 'أدوات المعلم والمدرسة',
    sub: 'كل أدوات إعداد الاختبارات، والتصحيح بالتظليل، والجلسات الصفية، والتحليل، والشهادات، والتقارير في مكان واحد.',
    count: `${AR_DIGITS(totalCount)} أداة ومسار`,
    tone: 'teal',
  })}

<section aria-labelledby="tools-quick-h">
 <div class="wisaa-sec-h"><h2 id="tools-quick-h">ابدأ سريعًا</h2><span class="wisaa-count">اختصارات الحصة</span></div>
 <div class="sp-quick-row">${quickItems.map(([href, icon, tone, title, sub]) => `
  <a class="sp-quick-card" href="${esc(href)}">
   ${ico(icon, tone, 'sm')}
   <span><strong>${esc(title)}</strong><small>${esc(sub)}</small></span>
  </a>`).join('')}
 </div>
</section>

<section aria-labelledby="tools-core-h">
 <div class="wisaa-sec-h"><h2 id="tools-core-h">مساحات العمل الأساسية</h2><span class="wisaa-count">${esc(arCount(TOOLS_NAV.length, 'مساحة واحدة', 'مساحتان', 'مساحات', 'مساحة'))}</span></div>
 <div class="sp-tools-grid">${coreCards}</div>
</section>

<section aria-labelledby="tools-spec-h">
 <div class="wisaa-sec-h"><h2 id="tools-spec-h">أدوات متخصصة ومسارات مباشرة</h2><span class="wisaa-count">${esc(arCount(SPECIALIST_TOOLS.length, 'أداة واحدة', 'أداتان', 'أدوات', 'أداة'))}</span></div>
 <div class="sp-tools-grid">${specCards}</div>
</section>`;

  return appLayout({
    active: '/wisaa/tools',
    title: 'أدوات المعلم',
    description: 'دليل أدوات المعلم والمدرسة في وِساع: جدول المواصفات، مُجمّع الاختبارات، تصحيح أوراق التظليل (OMR)، الجلسات الصفية، تحليل كشوف نور، والخطط العلاجية.',
    body,
    page: 'tools-hub',
    context: 'teacher',
    styles: STYLES,
    scripts: SCRIPTS,
  });
}

// ============================================================================
// 2. /wisaa/pro — «وِساع برو» (Executive 3-Tier Architectural Comparison)
// ============================================================================
export function renderProPage() {
  const L = REAL_TIER_LIMITS;
  const check = text => `<li>${svg('check', 15)}<span>${esc(text)}</span></li>`;
  const yes = label => `<span class="sp-yes">${svg('check', 15)} ${esc(label)}</span>`;
  const no = '<span class="sp-no">—</span>';

  const waTeacher = waContactHref('مرحبًا، أرغب بالاستفسار عن تفعيل باقة المعلم في منصة وِساع.');
  const waSchool = waContactHref('مرحبًا، أرغب بالاستفسار عن تنسيق باقة المدرسة في منصة وِساع.');

  const body = `
${breadcrumbs([['/wisaa/home', 'الرئيسية'], [null, 'الباقات']], '/wisaa/home')}

<header class="sp-pro-ed-head" aria-labelledby="pro-h1">
 <div class="sp-pro-ed-top">
  <div class="sp-pro-ed-copy">
   <span class="sp-pro-kicker">الباقات والحدود التشغيلية · وِساع</span>
   <h1 class="sp-pro-h1" id="pro-h1">باقات وِساع للمعلم والمدرسة</h1>
   <p>حدود تشغيلية واضحة مطابقة لما يطبّقه النظام فعليًا — مع بقاء جميع اختباراتك وتقاريرك وخططك المحفوظة متاحة للقراءة والتصدير دائمًا.</p>
  </div>
  <div id="sp-entitlement-box" class="sp-ent-status" hidden aria-live="polite"></div>
 </div>
</header>

<section aria-label="الباقات الثلاث">
 <div class="sp-plans-3">
  <article class="sp-tier sp-tier--free">
   <div class="sp-tier-top">
    <span class="sp-tier-idx">٠١ — للأفراد والبدء الفوري</span>
    <h2>المجاني الآن</h2>
    <p class="sp-tier-sub">متاح مباشرة دون بطاقة أو اشتراك للاستخدام اليومي الأساسي.</p>
   </div>
   <div class="sp-tier-meta">
    <strong>متاح مجانًا</strong>
    <small>تفعيل فوري عند فتح المساحة</small>
   </div>
   <div class="sp-tier-limits">
    <div><b>${N(L.free.aiDailyLimit)}</b><span>مساعد / يوم</span></div>
    <div><b>${N(L.free.maxCertBatch)}</b><span>شهادة / دفعة</span></div>
   </div>
   <ul class="sp-plan-list">
    ${check(`إنشاء الاختبارات وتصدير Word و PDF؛ ${AR_DIGITS(DIRECT_GENERATION_TYPES.length)} أنواع في التوليد المباشر`)}
    ${check(`ورقة التظليل (OMR) حتى ${AR_DIGITS(OMR_MAX_QUESTIONS)} سؤالًا`)}
    ${check(`${AR_DIGITS(CATALOG_MODELS.length)} نموذجًا في المنهج ومسارات قياس`)}
    ${check('قراءة وتصدير أعمالك المحفوظة دائمًا')}
   </ul>
   <a class="wisaa-btn-secondary sp-plan-cta" href="/wisaa/create">ابدأ الآن مجانًا</a>
  </article>

  <article class="sp-tier sp-tier--featured">
   <div class="sp-tier-top">
    <div class="sp-tier-head-row">
     <span class="sp-tier-idx">٠٢ — مساحة المعلم الشخصية</span>
     <span class="sp-tier-tag sp-tier-tag--emerald">الأكثر ملاءمة للمعلم</span>
    </div>
    <h2>باقة المعلم</h2>
    <p class="sp-tier-sub">سعة موسّعة للمعلم والمعلمة في مساحتك الشخصية المستقلة.</p>
   </div>
   <div class="sp-tier-meta">
    <strong>تفعيل مباشر بالتواصل</strong>
    <small>سعة يومية وشهادات موسّعة لمساحتك الشخصية</small>
   </div>
   <div class="sp-tier-limits">
    <div><b>${N(L.teacher.aiDailyLimit)}</b><span>مساعد / يوم</span></div>
    <div><b>${N(L.teacher.maxCertBatch)}</b><span>شهادة / دفعة</span></div>
   </div>
   <ul class="sp-plan-list">
    ${check('كامل أدوات المواصفات وWord وأوراق التظليل والتحليل')}
    ${check('يُحفظ اشتراكك الفردي مستقلًا دون تعارض مع المدرسة')}
    ${check('استمرار مساحتك الشخصية حتى لو انتهت باقة المدرسة')}
    ${check('عدم حذف أي عمل مع بقاء التصدير متاحًا دائمًا')}
   </ul>
   <a class="wisaa-btn-primary sp-plan-cta" id="sp-teacher-cta" href="${esc(waTeacher)}" target="_blank" rel="noopener">طلب تفعيل باقة المعلم</a>
  </article>

  <article class="sp-tier sp-tier--school">
   <div class="sp-tier-top">
    <div class="sp-tier-head-row">
     <span class="sp-tier-idx">٠٣ — للإدارة والهيئة التعليمية</span>
     <span class="sp-tier-tag sp-tier-tag--ochre">للمدارس والمجمّعات</span>
    </div>
    <h2>باقة المدرسة</h2>
    <p class="sp-tier-sub">مساحة مدرسية مشتركة لعضويات المعلمين واعتماد التقارير.</p>
   </div>
   <div class="sp-tier-meta">
    <strong>حسب عدد المقاعد بالتنسيق</strong>
    <small>تفعيل مدرسي مباشر مع قائد المدرسة أو المنسق</small>
   </div>
   <div class="sp-tier-limits">
    <div><b>${N(L.school.aiDailyLimit)}</b><span>مساعد / يوم</span></div>
    <div><b>${N(L.school.maxCertBatch)}</b><span>شهادة / دفعة</span></div>
   </div>
   <ul class="sp-plan-list">
    ${check('مراجعة تقارير المعلمين واعتمادها داخليًا من المدير')}
    ${check('إدارة عضويات المدرسة والأدوار وتدوير الفصل')}
    ${check('سجل نسخ ثابتة للتقارير المعتمدة وشواهد الأداء')}
    ${check('بقاء اشتراك المعلم الفردي محفوظًا في مساحته')}
   </ul>
   <a class="wisaa-btn-secondary sp-plan-cta" href="${esc(waSchool)}" target="_blank" rel="noopener">تنسيق باقة المدرسة</a>
  </article>
 </div>
</section>

<section class="sp-table-card" aria-labelledby="pro-cmp-h">
 <div class="sp-doc-head">${ico('layers', 'soft-teal', 'sm')}<h2 id="pro-cmp-h">مقارنة الحدود التشغيلية الفعلية</h2></div>
 <p class="wisaa-muted">جميع الأرقام التالية مُطبّقة برمجيًا داخل المنصة وتنطبق مباشرة على الحسابات المفعّلة.</p>
 <div class="sp-table-wrap" tabindex="0" role="region" aria-label="جدول مقارنة الباقات">
  <table class="sp-table">
   <thead>
    <tr>
     <th scope="col">الميزة أو الحد التشغيلي</th>
     <th scope="col">المجاني</th>
     <th scope="col">باقة المعلم</th>
     <th scope="col">باقة المدرسة</th>
    </tr>
   </thead>
   <tbody>
    <tr>
     <td>حصة مسار المساعد الذكي اليومية</td>
     <td data-label="المجاني">${N(L.free.aiDailyLimit)} عمليات / يوم</td>
     <td data-label="باقة المعلم">${N(L.teacher.aiDailyLimit)} عملية / يوم</td>
     <td data-label="باقة المدرسة">${N(L.school.aiDailyLimit)} عملية / يوم</td>
    </tr>
    <tr>
     <td>الحد الأقصى للشهادات في الدفعة الواحدة</td>
     <td data-label="المجاني">${N(L.free.maxCertBatch)} شهادة</td>
     <td data-label="باقة المعلم">${N(L.teacher.maxCertBatch)} شهادة</td>
     <td data-label="باقة المدرسة">${N(L.school.maxCertBatch)} شهادة</td>
    </tr>
    <tr>
     <td>مراجعة التقارير واعتمادها داخليًا من مدير المدرسة</td>
     <td data-label="المجاني">${no}</td>
     <td data-label="باقة المعلم">${no}</td>
     <td data-label="باقة المدرسة">${yes('متاح')}</td>
    </tr>
    <tr>
     <td>مساحة مدرسة مشتركة وإدارة مقاعد المعلمين</td>
     <td data-label="المجاني">${no}</td>
     <td data-label="باقة المعلم">${no}</td>
     <td data-label="باقة المدرسة">${yes('متاح')}</td>
    </tr>
    <tr>
     <td>إنشاء الاختبارات (${N(DIRECT_GENERATION_TYPES.length)} أنواع للتوليد و${N(AUTHORING_EDITOR_TYPES.length)} في المحرر المنظّم) وترتيبات الورقة (أ، ب، ج، د)</td>
     <td data-label="المجاني">${yes('متاح')}</td>
     <td data-label="باقة المعلم">${yes('متاح')}</td>
     <td data-label="باقة المدرسة">${yes('متاح')}</td>
    </tr>
    <tr>
     <td>تصدير Word (.docx) والطباعة وأوراق التظليل (OMR) (حتى ${N(OMR_MAX_QUESTIONS)} سؤالًا)</td>
     <td data-label="المجاني">${yes('متاح')}</td>
     <td data-label="باقة المعلم">${yes('متاح')}</td>
     <td data-label="باقة المدرسة">${yes('متاح')}</td>
    </tr>
    <tr>
     <td>تحليل كشوف نور ونتائج Forms والخطط العلاجية</td>
     <td data-label="المجاني">${yes('متاح')}</td>
     <td data-label="باقة المعلم">${yes('متاح')}</td>
     <td data-label="باقة المدرسة">${yes('متاح')}</td>
    </tr>
    <tr>
     <td>قراءة وتصدير أعمالك السابقة بعد انتهاء الاشتراك</td>
     <td data-label="المجاني">${yes('دائمًا')}</td>
     <td data-label="باقة المعلم">${yes('دائمًا')}</td>
     <td data-label="باقة المدرسة">${yes('دائمًا')}</td>
    </tr>
   </tbody>
  </table>
 </div>
</section>

<section class="sp-doc-card sp-faq-card" aria-labelledby="pro-policy-h">
 <div class="sp-doc-head">${ico('shield', 'soft-teal', 'sm')}<h2 id="pro-policy-h">الأسئلة الشائعة وضمان استمرارية الأعمال</h2></div>
 <div class="sp-faq-list">
  <details class="sp-faq-item">
   <summary><span>آلية التفعيل وحالة بوابة الدفع الإلكتروني</span>${svg('chevron', 16)}</summary>
   <div class="sp-faq-body">
    <p>الباقة المجانية مفعّلة تلقائيًا لجميع المستخدمين فور فتح المنصة. <strong>بوابة الدفع الإلكتروني غير مفعّلة</strong> في هذه البيئة الحالية؛ ويتم تنسيق وتفعيل اشتراك المعلم أو المدرسة بالتواصل المباشر عبر <a href="/wisaa/contact">صفحة التواصل</a> أو واتساب حتى إعلان التسعير الرسمي عند التفعيل.</p>
   </div>
  </details>
  <details class="sp-faq-item">
   <summary><span>ضمان بقاء أعمالك المحفوظة بعد انتهاء الاشتراك</span>${svg('chevron', 16)}</summary>
   <div class="sp-faq-body">
    <p>لا يُحذف أي نموذج أو اختبار أو تقرير أو خطة علاجية بعد انتهاء الاشتراك. تتوقف حصة المساعد الذكي اليومية (${N(L.expired.aiDailyLimit)} عمليات) ويعود حد دفعة الشهادات إلى ${N(L.expired.maxCertBatch)} شهادة، وتبقى القراءة والتصدير متاحين دائمًا.</p>
   </div>
  </details>
  <details class="sp-faq-item">
   <summary><span>كيف تعمل باقة المدرسة مع اشتراك المعلم الفردي؟</span>${svg('chevron', 16)}</summary>
   <div class="sp-faq-body">
    <p>لا يوجد أي تعارض بين المساحتين: عند العمل داخل نطاق مدرسة ذات باقة فعّالة تُطبَّق حدود باقة المدرسة في ذلك النطاق، بينما يظل اشتراك المعلم الفردي محفوظًا وفعّالًا في مساحته الشخصية ويستمر به تلقائيًا إذا انتهت باقة المدرسة.</p>
   </div>
  </details>
 </div>
</section>`;

  return appLayout({
    active: '/wisaa/pro',
    title: 'وِساع برو',
    description: 'مقارنة باقات وِساع المجانية والمعلم والمدرسة بالحدود التشغيلية الفعلية للشهادات والمساعد الذكي وحوكمة المدرسة دون حذف الأعمال.',
    body,
    page: 'site-pro',
    context: 'teacher',
    styles: STYLES,
    scripts: SCRIPTS,
  });
}

// ============================================================================
// 3. /wisaa/about — «عن وِساع»
// ============================================================================
export function renderAboutPage() {
  const caps = [
    {
      icon: 'spark',
      tone: 'soft-teal',
      title: 'إعداد الاختبارات والتحرير حسب نوع السؤال',
      desc: `التوليد المباشر يدعم ${AR_DIGITS(DIRECT_GENERATION_TYPES.length)} أنواع، والمحرر المنظّم يتيح ${AR_DIGITS(AUTHORING_EDITOR_TYPES.length)} أنواع. يسجل تعريف المحتوى ${AR_DIGITS(QUESTION_TYPES.length)} نوعًا تختلف إمكانات استيرادها وطباعتها وتصحيحها؛ تُراجع الأسئلة ومفاتيحها قبل تصدير Word أو المشاركة.`,
    },
    {
      icon: 'camera',
      tone: 'soft-amber',
      title: 'التصحيح بالتظليل (OMR) والجلسات',
      desc: `أوراق تظليل حتى ${AR_DIGITS(OMR_MAX_QUESTIONS)} سؤالًا تُقرأ بتصويرها مع إبقاء المواضع الملتبسة لقرار المعلم، إضافة إلى جلسات صفية مباشرة وبطاقات كاميرا.`,
    },
    {
      icon: 'chart',
      tone: 'soft-emerald',
      title: 'التحليل والخطط العلاجية والتقارير',
      desc: 'استيراد كشوف نور ونتائج Forms دون تحويل الغائب إلى صفر، وتوليد خطة علاجية وكراسة طالب Word، واستوديو تقارير وشواهد باعتماد مدرسي داخلي.',
    },
    {
      icon: 'bookOpen',
      tone: 'soft-teal',
      title: 'التدريب التفاعلي ومختبر الكلمات',
      desc: `${AR_DIGITS(CATALOG_MODELS.length)} نموذجًا جاهزًا في المنهج ومسار «نافس»، مع مراجعة متباعدة ومدرب كتابة ومختبر كلمات يعمل مباشرة من المتصفح دون تثبيت.`,
    },
  ];

  const body = `
${breadcrumbs([['/wisaa/home', 'الرئيسية'], [null, 'عن وِساع']], '/wisaa/home')}
${banner({
    icon: 'info',
    title: 'عن وِساع',
    sub: 'منصة تقويم وتعلّم سعودية موحّدة للمعلم والطالب والمدرسة — بهوية ورقية معمارية هادئة ودقة طباعة عربية.',
    tone: 'teal',
  })}
${infoSubnav('/wisaa/about')}

<div class="sp-stack">
 <section class="sp-doc-card" aria-labelledby="about-mission-h">
  <div class="sp-doc-head">${ico('target', 'soft-teal', 'sm')}<h2 id="about-mission-h">رسالتنا وهوية المنصة</h2></div>
  <p>صُممت منصة <strong>«وِساع»</strong> لتخفيف العبء التشغيلي المتكرر عن المعلم وقائد المدرسة دون أن تحل محل القرار التربوي للمعلم. تجمع المنصة حلقة التقويم كاملة في مساحة عربية واحدة: جدول المواصفات، وصياغة الورقة السعودية، والتدريب التفاعلي، والتصحيح بالتظليل والتصوير، وتحليل النتائج، والخطط العلاجية، وتوثيق التقارير والشواهد.</p>
  <p>تتبنّى وِساع هوية بصرية مستلهمة من الورق المعماري السعودي والزمرد المعدني العميق، تعمل من اليمين إلى اليسار (RTL) على الحاسوب والجوال، مع عناية دقيقة بوضوح الخط العربي وتباين القراءة في المظهرين الفاتح والداكن وجودة الطباعة على ورق A4.</p>
 </section>

 <section aria-labelledby="about-caps-h">
  <div class="wisaa-sec-h"><h2 id="about-caps-h">ماذا تقدّم المنصة؟</h2><span class="wisaa-count">٤ ركائز مترابطة</span></div>
  <div class="sp-cap-grid">${caps.map(c => `
   <article class="sp-cap-card">
    ${ico(c.icon, c.tone, 'sm')}
    <h3>${esc(c.title)}</h3>
    <p>${esc(c.desc)}</p>
   </article>`).join('')}
  </div>
 </section>

 <div class="sp-split-2">
  <section class="sp-doc-card" aria-labelledby="about-privacy-h">
   <div class="sp-doc-head">${ico('shield', 'soft-emerald', 'sm')}<h2 id="about-privacy-h">الخصوصية أولًا</h2></div>
   <p>بُنيت وِساع بعزل واضح بين المساحة الشخصية للمعلم ونطاق المدرسة، وبملفات وخطوط محلية بالكامل دون متعقبات إعلانية أو شبكات خطوط خارجية.</p>
   <p>في بوابة الأسرة يرى ولي الأمر تقدم ابنه وحده دون درجات زملائه أو الملاحظات الصفية الخاصة، وعلى الأجهزة المشتركة تُحفظ المسودات معزولة لكل حساب. راجع التفاصيل في <a href="/wisaa/privacy">سياسة الخصوصية</a>.</p>
  </section>

  <section class="sp-doc-card" aria-labelledby="about-indep-h">
   <div class="sp-doc-head">${ico('flag', 'soft-amber', 'sm')}<h2 id="about-indep-h">جهة تعليمية مستقلة</h2></div>
   <p><strong>وِساع</strong> منصة تعليمية مستقلة، وليست جهة حكومية، ولا تمثل وزارة التعليم ولا هيئة تقويم التعليم والتدريب ولا ترتبط بهما رسميًا.</p>
   <p>كما لا تُغني المنصة عن الأنظمة الرسمية مثل «نور» أو «مدرستي»، ولا تمثل القوالب أو التقارير المُنشأة عبرها اعتمادًا رسميًا من أي جهة حكومية.</p>
  </section>
 </div>

 <section class="sp-doc-card" aria-labelledby="about-credits-h">
  <div class="sp-doc-head">${ico('award', 'soft-teal', 'sm')}<h2 id="about-credits-h">الاعتمادات والخطوط والتراخيص</h2></div>
  <ul class="sp-doc-list">
   <li><strong>الخط العربي (IBM Plex Sans Arabic):</strong> تعتمد المنصة على أوزان خط <em>IBM Plex Sans Arabic</em> المضمّنة محليًا، وهو مرخّص بموجب <strong>رخصة الخطوط المفتوحة SIL Open Font License (OFL) Version 1.1</strong>، لوضوح القراءة العربية واتساق الأرقام في الشاشة والطباعة.</li>
   <li><strong>الهوية والرسوم المتجهة المضمّنة:</strong> شعار وِساع الخطي وأيقونات الواجهة وأوراق التظليل (OMR) رسوم SVG متجهة مضمّنة محليًا بالكامل دون تحميل موارد من أطراف خارجية.</li>
  </ul>
 </section>
</div>`;

  return appLayout({
    active: '/wisaa/about',
    title: 'عن وِساع',
    description: 'رسالة منصة وِساع التعليمية المستقلة وركائزها الأربع: إعداد الاختبارات، التصحيح بالتظليل، الخطط العلاجية، والتدريب التفاعلي ومختبر الكلمات.',
    body,
    page: 'site-about',
    context: 'bare',
    publicFooter: true,
    styles: STYLES,
    scripts: SCRIPTS,
  });
}

// ============================================================================
// 4. /wisaa/privacy — «سياسة الخصوصية» (Clean PDPL-Aligned Policy)
// ============================================================================
export function renderPrivacyPage() {
  const sections = [
    {
      title: 'نطاق السياسة والمرجعية التنظيمية',
      html: `<p>توضح هذه السياسة كيفية جمع البيانات واستخدامها وحمايتها في منصة <strong>«وِساع»</strong>، وهي مصاغة بما يتوافق مع مبادئ <strong>نظام حماية البيانات الشخصية في المملكة العربية السعودية (PDPL)</strong> ولوائحه التنفيذية، وفي مقدمتها الحد الأدنى من جمع البيانات، ووضوح الغرض، وأمان الحفظ، وتمكين صاحب البيانات من ممارسة حقوقه.</p>`,
    },
    {
      title: 'البيانات التي تجمعها المنصة وتخزّنها',
      html: `<p>تلتزم المنصة بجمع الحد الأدنى اللازم لتشغيل المسارات التعليمية والإدارية التي يختارها المستخدم فقط:</p>
<ul class="sp-doc-list">
 <li><strong>حساب المعلم ونطاق المدرسة والباقات:</strong> بيانات تعريف الحساب الأساسية، وعضويات المدرسة والأدوار المعتمدة (معلم أو مدير)، وحالة الباقة وحدود الاستخدام اليومية، وسجل أحداث دورة العام الدراسي.</li>
 <li><strong>الاختبارات والتقارير وسجلات المعلم:</strong> الاختبارات المحفوظة، وبنك الأسئلة، وقوالب Microsoft Forms، ومكتبة النماذج، والتقارير وإصداراتها وشواهدها وسجل مراجعتها الداخلي، وسجلات المعلم اليومية مثل التحضير والمتابعة والحضور ووقائع السلوك والإحالات، إضافةً إلى ملخصات الاستيراد وبصمة التحقق لمنع تكرار الملفات.</li>
 <li><strong>الطالب والتدريب التفاعلي والاختبارات والجلسات الحية:</strong> في مسارات التدريب المفتوح دون تسجيل دخول يُنشأ معرّف جلسة آمن ومشفّر لربط محاولات الطالب وجدول المراجعة المتباعدة وتقدّم مختبر الكلمات ومسودات الكتابة. وعند دخول الطالب إلى اختبار برمز أو جلسة صفية حية يُحفظ اسمه (ومعرّفه الاختياري إن أُدخل) وإجاباته ودرجته لصالح معلم الجلسة فقط.</li>
 <li><strong>بوابة متابعة الأسرة:</strong> عند إصدار المعلم رابط متابعة بعد تأكيد صفة ولي الأمر، يُحفظ اسم الطالب ورمز الاقتران المؤقت بصورة مشفّرة، وتُمنح جلسة محمية لولي الأمر مع تفضيلات الإشعارات وساعات الهدوء. ويعزل النظام البيانات بحيث يطّلع ولي الأمر على تقدّم ابنه وحده دون درجات زملائه أو الملاحظات الصفية الخاصة.</li>
</ul>`,
    },
    {
      title: 'التخزين المحلي على جهازك وحماية الأجهزة المشتركة',
      html: `<ul class="sp-doc-list">
 <li><strong>تفضيلات العرض والقراءة:</strong> تُحفظ إعدادات المظهر الفاتح والداكن وتفضيلات القراءة المريحة والنطاق المختار محليًا في متصفحك لتحسين التجربة ولا تُشارك مع أي طرف ثالث.</li>
 <li><strong>مسودات العمل دون اتصال:</strong> تُربط المسودات المحفوظة على الجهاز بحساب المعلم ونطاق عمله مع سجل لمنع التكرار عند المزامنة. وإذا سُجّل الدخول بحساب آخر على الجهاز نفسه، يرفض الخادم مزامنة مسودات الحساب السابق تلقائيًا لحماية الخصوصية، مع خيار واضح لمسح المسودات المحلية فورًا.</li>
</ul>`,
    },
    {
      title: 'التعامل مع أدوات الذكاء الاصطناعي',
      html: `<ul class="sp-doc-list">
 <li><strong>مسار «أنشئ نموذجك» (الموجّه القابل للنسخ):</strong> تُولّد المنصة نص الموجّه محليًا لتنسخه وتستخدمه بنفسك في الأداة التي تختارها، ولا ترسل المنصة بياناتك تلقائيًا إلى أي مزود خارجي في هذا المسار.</li>
 <li><strong>مسار «المساعد» داخل التطبيق:</strong> عند تفعيل مزود ذكاء في بيئة التشغيل، يُرسل نص الطلب التربوي والصف والمادة والمهارة وأي شواهد يرفقها المعلم داخل نطاق بيانات معزول مع ضوابط صارمة تمنع اختلاق أسماء أو درجات، وتُحفظ المسودات الناتجة لمراجعة المعلم. وعند عدم تهيئة مزود ذكاء تُنشأ قوالب منظمة محليًا دون إرسال لأي خدمة خارجية.</li>
 <li><strong>الحد الأدنى من البيانات:</strong> يُنصح المعلم دائمًا بعدم إدراج أرقام الهوية أو أرقام الجوال أو البيانات الشخصية الحساسة للطلاب داخل نصوص طلبات التوليد.</li>
</ul>`,
    },
    {
      title: 'أمان المنصة واستقلالية الموارد',
      html: `<p>تعمل منصة وِساع وفق سياسة أمان محتوى صارمة تقصر تحميل الموارد والخطوط والرسوم على نطاق المنصة ذاته، دون إعلانات أو شبكات خطوط خارجية أو برمجيات تتبع لطرف ثالث. كما تُعزل بيانات نطاق كل مدرسة عن المساحة الشخصية للمعلم وعن المدارس الأخرى، وتُشفَّر رموز جلسات المتعلمين وروابط متابعة الأسرة قبل حفظها.</p>`,
    },
    {
      title: 'الاحتفاظ بالبيانات وحقوق صاحب البيانات',
      html: `<ul class="sp-doc-list">
 <li><strong>استمرارية الأعمال بعد انتهاء الاشتراك:</strong> لا تحذف المنصة أعمالك المحفوظة تلقائيًا عند انتهاء الباقة، وتبقى إمكانية القراءة والتصدير متاحة دائمًا.</li>
 <li><strong>إلغاء ربط الأسرة:</strong> يملك المعلم أو مدير المدرسة صلاحية إلغاء رابط متابعة ولي الأمر في أي وقت لتنتهي صلاحيته فورًا.</li>
 <li><strong>الوصول والتصحيح والحذف:</strong> يمكنك طلب الاطلاع على بياناتك أو تصحيحها أو حذف حسابك أو بيانات محددة عبر <a href="/wisaa/contact">صفحة التواصل</a> أو بمراسلة البريد الإلكتروني <a href="mailto:${esc(WISAA_CONTACT.email)}" dir="ltr">${esc(WISAA_CONTACT.email)}</a>، مع توضيح البريد المرتبط بالحساب للتحقق من الهوية قبل التنفيذ.</li>
</ul>`,
    },
  ];

  const body = `
${breadcrumbs([['/wisaa/home', 'الرئيسية'], ['/wisaa/about', 'عن وِساع'], [null, 'سياسة الخصوصية']], '/wisaa/about')}

<section class="wisaa-banner wisaa-banner--emerald" aria-labelledby="privacy-h1">
 <span class="wisaa-banner-ico" aria-hidden="true">${svg('shield', 30)}</span>
 <div>
  <h1 id="privacy-h1">سياسة الخصوصية</h1>
  <p>التزامنا بحماية بيانات المعلمين والطلاب والمدارس وفق مبادئ نظام حماية البيانات الشخصية السعودي (PDPL).</p>
  <span class="sp-banner-meta">${esc(POLICY_DATE_AR)}</span>
 </div>
</section>
${infoSubnav('/wisaa/privacy')}

<div class="sp-stack">${sections.map((sec, idx) => `
 <section class="sp-doc-card" aria-labelledby="priv-sec-${idx + 1}">
  <div class="sp-doc-head"><span class="sp-doc-num" aria-hidden="true">${N(idx + 1)}</span><h2 id="priv-sec-${idx + 1}">${esc(sec.title)}</h2></div>
  ${sec.html}
 </section>`).join('')}
</div>`;

  return appLayout({
    active: '/wisaa/privacy',
    title: 'سياسة الخصوصية',
    description: 'سياسة الخصوصية وحماية البيانات الشخصية في منصة وِساع وفق مبادئ نظام PDPL السعودي وعزل نطاق المدرسة وحماية الأجهزة المشتركة.',
    body,
    page: 'site-privacy',
    context: 'bare',
    publicFooter: true,
    styles: STYLES,
    scripts: SCRIPTS,
  });
}

// ============================================================================
// 5. /wisaa/terms — «شروط الاستخدام»
// ============================================================================
export function renderTermsPage() {
  const sections = [
    {
      title: 'نطاق الخدمة والتعريف',
      html: `<p>تنظم هذه الشروط استخدامك لمنصة <strong>«وِساع»</strong> عبر الويب، بما يشمل إنشاء الاختبارات، والتدريب التفاعلي، ومسار «نافس»، والتصحيح بالتظليل (OMR)، وتحليل النتائج والخطط العلاجية، واستوديو التقارير والشواهد، وسجلات المعلم، وبوابة الأسرة.</p>
<p>باستخدامك للمنصة فإنك توافق على هذه الشروط وتحديثاتها المعلنة في هذه الصفحة (${esc(POLICY_DATE_AR)}).</p>`,
    },
    {
      title: 'الاستخدام المقبول وحماية الحسابات',
      html: `<ul class="sp-doc-list">
 <li>تُستخدم المنصة للأغراض التعليمية والإدارية المدرسية المشروعة فقط.</li>
 <li>يُحظر رفع أو مشاركة محتوى غير مشروع أو مسيء أو منتهك لخصوصية الطلاب أو حقوق الآخرين، كما يُحظر تضمين بيانات طلاب شخصية داخل النماذج المنشورة في مكتبة المجتمع.</li>
 <li>يلتزم المستخدم بالحفاظ على سرية بيانات الدخول، وعدم محاولة الوصول غير المصرح به إلى حسابات أو نطاقات مدارس أخرى، ومسح المسودات المحلية عند استخدام أجهزة مشتركة.</li>
</ul>`,
    },
    {
      title: 'واجب مراجعة المعلم (القرار التربوي أولًا)',
      html: `<p>تقدّم المنصة أدوات مساعدة لتوفير الوقت، ولا تُغني عن الحكم المهني للمعلم أو الإدارة المدرسية:</p>
<ul class="sp-doc-list">
 <li><strong>الأسئلة والنماذج المولّدة بمساعدة الذكاء الاصطناعي:</strong> تُعد مسودات أولية يجب على المعلم مراجعتها علميًا ولغويًا ومطابقتها للمنهج قبل طباعتها أو تطبيقها.</li>
 <li><strong>التصحيح بالتظليل (OMR):</strong> تُقرأ الورقة آليًا وتُبرز المواضع الملتبسة أو الفارغة لمراجعة المعلم؛ ويبقى اعتماد الدرجة النهائية مسؤولية المعلم.</li>
 <li><strong>الخطط العلاجية والتقارير والشواهد:</strong> تُنشأ كمسودات قابلة للتعديل، ويلزم استكمال الوقائع الفعلية ومراجعتها قبل الاعتماد أو التصدير.</li>
</ul>`,
    },
    {
      title: 'الملكية الفكرية والمحتوى',
      html: `<ul class="sp-doc-list">
 <li><strong>محتوى المعلم والمدرسة:</strong> يحتفظ المعلم أو المدرسة بحقوق المحتوى والأسئلة والتقارير التي يؤلفونها، وتوفر المنصة تصديرها بصيغ مفتوحة وقابلة للتعديل مثل Word (.docx) و HTML.</li>
 <li><strong>برمجيات المنصة وهويتها:</strong> تبقى شيفرة المنصة وهوية «وِساع» وتصاميمها مملوكة للجهة المطورة.</li>
 <li><strong>التراخيص المفتوحة:</strong> يُستخدم خط IBM Plex Sans Arabic المضمّن محليًا وفق رخصة SIL Open Font License 1.1.</li>
</ul>`,
    },
    {
      title: 'استقلالية المنصة وعدم وجود اعتماد رسمي',
      html: `<p>منصة <strong>وِساع</strong> جهة مستقلة، ولا تمثل وزارة التعليم ولا هيئة تقويم التعليم والتدريب ولا ترتبط بهما رسميًا. ولا يُعد استخدام القوالب أو التقارير أو الشهادات أو مسار التدريب على نافس اعتمادًا رسميًا من أي جهة حكومية، ولا بديلًا عن الأنظمة الرسمية المعتمدة.</p>`,
    },
    {
      title: 'الباقات والاشتراكات',
      html: `<ul class="sp-doc-list">
 <li>تخضع الباقات المدفوعة لحدود الاستخدام المعلنة في صفحة <a href="/wisaa/pro">وِساع برو</a>، وتُعلن الأسعار وآليات الفوترة والإلغاء بوضوح عند تفعيل بوابة الدفع الإلكتروني.</li>
 <li>لا يؤدي انتهاء الاشتراك إلى حذف أعمالك المحفوظة أو منعك من قراءتها وتصديرها.</li>
</ul>`,
    },
    {
      title: 'التعديلات والتواصل',
      html: `<p>قد نحدّث هذه الشروط مع تطور مزايا المنصة، ويُشار دائمًا إلى تاريخ آخر تحديث في أعلى الصفحة. لأي استفسار أو ملاحظة تواصل معنا عبر <a href="/wisaa/contact">صفحة التواصل</a>.</p>`,
    },
  ];

  const body = `
${breadcrumbs([['/wisaa/home', 'الرئيسية'], ['/wisaa/about', 'عن وِساع'], [null, 'شروط الاستخدام']], '/wisaa/about')}

<section class="wisaa-banner wisaa-banner--amber" aria-labelledby="terms-h1">
 <span class="wisaa-banner-ico" aria-hidden="true">${svg('doc', 30)}</span>
 <div>
  <h1 id="terms-h1">شروط الاستخدام</h1>
  <p>القواعد المنظمة لاستخدام منصة وِساع، وواجب مراجعة المعلم، وحقوق المحتوى، واستقلالية المنصة.</p>
  <span class="sp-banner-meta">${esc(POLICY_DATE_AR)}</span>
 </div>
</section>
${infoSubnav('/wisaa/terms')}

<div class="sp-stack">${sections.map((sec, idx) => `
 <section class="sp-doc-card" aria-labelledby="terms-sec-${idx + 1}">
  <div class="sp-doc-head"><span class="sp-doc-num" aria-hidden="true">${N(idx + 1)}</span><h2 id="terms-sec-${idx + 1}">${esc(sec.title)}</h2></div>
  ${sec.html}
 </section>`).join('')}
</div>`;

  return appLayout({
    active: '/wisaa/terms',
    title: 'شروط الاستخدام',
    description: 'شروط استخدام منصة وِساع، وواجب مراجعة المعلم التربوية، وحقوق ملكية المحتوى، واستقلالية المنصة عن الجهات الحكومية.',
    body,
    page: 'site-terms',
    context: 'bare',
    publicFooter: true,
    styles: STYLES,
    scripts: SCRIPTS,
  });
}

// ============================================================================
// 6. /wisaa/contact — «تواصل معنا» (Real Verified Channels — Executive Layout)
// ============================================================================
const CONTACT_TOPICS = [
  {icon: 'star', label: 'استفسار عن باقات وِساع برو واشتراك المدرسة', subject: 'استفسار عن باقات وِساع برو واشتراك المدرسة'},
  {icon: 'spark', label: 'مساعدة في إنشاء الاختبار أو تصدير Word', subject: 'مساعدة في إنشاء الاختبار أو تصدير Word — وِساع'},
  {icon: 'camera', label: 'استفسار عن التصحيح بالتظليل (OMR) أو النتائج', subject: 'استفسار عن التصحيح بالتظليل (OMR) أو النتائج — وِساع'},
  {icon: 'flag', label: 'الإبلاغ عن مشكلة تقنية أو خطأ في سؤال', subject: 'بلاغ مشكلة تقنية أو ملاحظة على سؤال — وِساع'},
  {icon: 'shield', label: 'طلب خصوصية أو حذف بيانات', subject: 'طلب خصوصية أو حذف بيانات — وِساع'},
  {icon: 'users', label: 'اقتراح ميزة أو تنسيق تدريبي للمدرسة', subject: 'اقتراح ميزة أو تنسيق تدريبي — وِساع'},
];

export function renderContactPage() {
  const c = WISAA_CONTACT;
  const tgHandle = '@' + String(c.telegram || '').split('/').pop();

  const channels = [
    ...c.whatsapp.map((w, idx) => ({
      href: w.href,
      icon: 'phone',
      tone: 'emerald',
      small: idx === 0 ? 'واتساب (الرقم الرئيسي)' : 'واتساب (الرقم الثاني)',
      value: w.label,
      hint: 'تواصل مباشر للاستفسارات وتنسيق الباقات',
      ext: true,
    })),
    {
      href: `mailto:${c.email}`,
      icon: 'mail',
      tone: 'teal',
      small: 'البريد الإلكتروني الرسمي',
      value: c.email,
      hint: 'للمراسلات الرسمية وطلبات الخصوصية والدعم',
      ext: false,
    },
    {
      href: c.telegram,
      icon: 'share',
      tone: 'amber',
      small: 'قناة وتواصل تيليجرام',
      value: tgHandle,
      hint: 'تحديثات ومساعدة سريعة عبر تيليجرام',
      ext: true,
    },
  ];

  const topicChips = CONTACT_TOPICS.map(t => {
    const mailHref = `mailto:${c.email}?subject=${encodeURIComponent(t.subject)}`;
    return `<a class="sp-topic-chip" href="${esc(mailHref)}">${svg(t.icon, 17)}<span>${esc(t.label)}</span></a>`;
  }).join('\n');

  const checklist = [
    'اذكر اسم الصفحة أو الأداة التي كنت تستخدمها (مثل: أنشئ نموذجك، التصحيح بالتظليل، التحليل، التقارير).',
    'وضّح نوع الجهاز والمتصفح المستخدم (جوال أو حاسوب، كروم أو سفاري).',
    'أرفق وصفًا مختصرًا للخطوة التي سبقت المشكلة، وتجنّب إظهار بيانات شخصية للطلاب في لقطات الشاشة.',
    'لطلبات تفعيل باقة المعلم أو المدرسة: اذكر البريد الإلكتروني للحساب وعدد المقاعد المطلوب عند التنسيق للمدرسة.',
  ];

  const body = `
${breadcrumbs([['/wisaa/home', 'الرئيسية'], ['/wisaa/about', 'عن وِساع'], [null, 'تواصل معنا']], '/wisaa/about')}
${banner({
    icon: 'mail',
    title: 'تواصل معنا',
    sub: 'القنوات الرسمية المباشرة لفريق وِساع — للدعم التقني وتنسيق باقات المدارس وطلبات الخصوصية.',
    tone: 'teal',
  })}
${infoSubnav('/wisaa/contact')}

<div class="sp-stack">
 <section aria-labelledby="contact-channels-h">
  <div class="wisaa-sec-h"><h2 id="contact-channels-h">قنوات التواصل الرسمية</h2><span class="wisaa-count">${N(channels.length)} قنوات</span></div>
  <div class="sp-channels-grid">${channels.map(ch => `
   <a class="sp-channel-card" href="${esc(ch.href)}"${ch.ext ? ' target="_blank" rel="noopener"' : ''}>
    ${ico(ch.icon, ch.tone, 'sm')}
    <span class="sp-channel-meta">
     <small>${esc(ch.small)}</small>
     <strong dir="ltr">${esc(ch.value)}</strong>
     <span>${esc(ch.hint)}</span>
    </span>
    <span class="sp-chev" aria-hidden="true">${svg('chevron', 18)}</span>
   </a>`).join('')}
  </div>
 </section>

 <section class="sp-doc-card" aria-labelledby="contact-topics-h">
  <div class="sp-doc-head">${ico('mail', 'soft-teal', 'sm')}<h2 id="contact-topics-h">اختر موضوع رسالتك</h2></div>
  <p>اضغط على الموضوع الأقرب لرسالتك ليُفتح تطبيق البريد الإلكتروني لديك مع عنوان جاهز موجّه إلى <strong dir="ltr">${esc(c.email)}</strong>:</p>
  <div class="sp-topic-grid" role="list">${topicChips}</div>
  <div class="sp-copy-row">
   <button type="button" class="wisaa-btn-secondary" id="sp-copy-email" data-copy-value="${esc(c.email)}">نسخ البريد الإلكتروني</button>
   <span id="sp-copy-status" class="sp-copy-status" role="status" aria-live="polite"></span>
  </div>
 </section>

 <section class="sp-doc-card" aria-labelledby="contact-fast-h">
  <div class="sp-doc-head">${ico('check', 'soft-emerald', 'sm')}<h2 id="contact-fast-h">لنساعدك بسرعة</h2></div>
  <p>إضافة التفاصيل التالية في رسالتك تختصر وقت التشخيص والرد:</p>
  <ul class="sp-checklist">${checklist.map(item => `<li><span aria-hidden="true">${svg('check', 14)}</span>${esc(item)}</li>`).join('')}</ul>
 </section>
</div>`;

  return appLayout({
    active: '/wisaa/contact',
    title: 'تواصل معنا',
    description: 'قنوات التواصل الرسمية مع فريق وِساع عبر واتساب والبريد الإلكتروني وتيليجرام للاستفسار عن باقات المدارس والدعم التقني وطلبات الخصوصية.',
    body,
    page: 'site-contact',
    context: 'bare',
    publicFooter: true,
    styles: STYLES,
    scripts: SCRIPTS,
  });
}

// ============================================================================
// 7. /wisaa/login — «حسابي» (Full-Viewport 50/50 Split-Screen Architectural Login)
// ============================================================================
export function renderLoginPage() {
  const loopSteps = [
    ['٠١', 'مواصفات', 'توزيع الحصص ومستويات بلوم بدقة'],
    ['٠٢', 'ورقة A4', 'حتى ٤ نماذج وWord ومفتاح إجابة'],
    ['٠٣', 'التصحيح بالتظليل', 'قراءة بالكاميرا حتى ٦٠ خانة'],
    ['٠٤', 'خطة علاجية', 'تحليل نور وتقرير شواهد موثّق'],
  ];
  const trustChips = [
    ['shield', 'PDPL محلي'],
    ['text', 'خط عربي مدمج'],
    ['globe', 'يعمل على أي متصفح'],
  ];

  const body = `
<div class="wlogin-split">
 <aside class="wlogin-showcase" aria-label="هوية منظومة وِساع">
  <div class="wlogin-showcase-in">
   <div class="wlogin-showcase-top">
    ${brandLockup('/wisaa', 'lg', 'wlogin-brand')}
    <span class="wlogin-edition">التقويم المدرسي السعودي</span>
   </div>
   <div class="wlogin-showcase-hero">
    <h2>منصة التقويم السعودي الموحّدة</h2>
    <p>حلقة تقويم متصلة للمعلم والمدرسة: تبدأ من جدول المواصفات والورقة السعودية وتنتهي بالتصحيح والخطة العلاجية وتقرير الشواهد.</p>
   </div>
   <div class="wlogin-loop" aria-label="دورة التقويم المغلقة في وِساع">
    ${loopSteps.map(([num, title, desc], idx) => `
    <div class="wlogin-loop-step">
     <span class="wlogin-loop-num" aria-hidden="true">${num}</span>
     <div class="wlogin-loop-txt"><strong>${esc(title)}</strong><small>${esc(desc)}</small></div>
     ${idx < loopSteps.length - 1 ? '<span class="wlogin-loop-arrow" aria-hidden="true">←</span>' : ''}
    </div>`).join('')}
   </div>
   <div class="wlogin-chips" role="list" aria-label="ضمانات المنصة">
    ${trustChips.map(([icon, label]) => `<span class="wlogin-chip" role="listitem">${svg(icon, 14)}<span>${esc(label)}</span></span>`).join('')}
   </div>
  </div>
 </aside>

 <section class="wlogin-panel" aria-labelledby="sp-login-h">
  <div class="wlogin-panel-top">
   <a class="wlogin-back" href="/wisaa">${svg('chevron', 16)}<span>العودة إلى وِساع</span></a>
   <button type="button" class="wisaa-icon-btn wlogin-theme-corner" id="wisaa-theme-toggle" aria-label="المظهر">${svg('moon', 18)}</button>
  </div>

  <div class="wlogin-panel-body">
   <div class="wlogin-card-head">
    <span class="wlogin-kicker">بوابة المعلم والمدرسة</span>
    <h1 id="sp-login-h">حسابي في وِساع</h1>
    <p class="wlogin-sub">سجّل الدخول لحفظ اختباراتك في مكتبتك السحابية، وإدارة التصحيح، والخطط العلاجية، والتقارير من أي جهاز.</p>
   </div>

   <div id="wisaa-login-state" class="sp-login-state" aria-live="polite">
    <p class="wisaa-login-lead">جارٍ التحقق من حالة الدخول…</p>
    <button type="button" class="wisaa-btn wisaa-btn-primary wisaa-login-google" id="wisaa-login-google">الدخول بحساب Google</button>
    <div class="wlogin-ssr-signed" hidden aria-hidden="true">
     <strong class="wisaa-login-name" id="wisaa-login-name">مرحبًا</strong>
     <button type="button" class="wisaa-btn wisaa-btn-ghost" id="wisaa-logout">تسجيل الخروج</button>
    </div>
   </div>
   <noscript><p class="wlogin-noscript">تحتاج هذه الصفحة إلى تفعيل JavaScript. يمكنك الدخول من <a href="/classroom">صفحة دخول المعلم</a>.</p></noscript>

   <div class="wlogin-student-box" aria-label="دخول الطالب السريع">
    <div class="wlogin-student-head">
     ${svg('book', 17)}
     <span>طالب أو ولي أمر؟ <strong>لا تحتاج حسابًا للتدريب</strong></span>
    </div>
    <div class="wlogin-student-links">
     <a class="wlogin-quick-link" href="/wisaa/student">مساحة الطالب ←</a>
     <a class="wlogin-quick-link" href="/wisaa/live/join">انضم لجلسة حية ←</a>
    </div>
   </div>
  </div>

  <nav class="wlogin-panel-foot" aria-label="روابط مساعدة">
   <a href="/wisaa/privacy">الخصوصية</a>
   <span aria-hidden="true">·</span>
   <a href="/wisaa/terms">الشروط</a>
   <span aria-hidden="true">·</span>
   <a href="/wisaa/contact">المساعدة</a>
  </nav>
 </section>
</div>`;

  return appLayout({
    active: '/wisaa/login',
    title: 'حسابي — دخول المعلم',
    description: 'تسجيل دخول المعلم والمعلمة إلى منصة وِساع لحفظ مكتبة الاختبارات، التصحيح بالتظليل، الجلسات الصفية، والتقارير المدرسية الموثّقة.',
    body,
    page: 'login',
    context: 'bare',
    noSidebar: true,
    noTopbar: true,
    noFooter: true,
    mainClass: 'wlogin-main',
    styles: STYLES,
    scripts: SCRIPTS,
  });
}

// ============================================================================
// 8. Friendly 404 for unknown /wisaa/* pages (served with HTTP 404 by wisaa-api.js)
// ============================================================================
export function renderNotFoundPage(path = '') {
  const links = [
    ['/wisaa/home', 'الرئيسية', 'home', 'soft-teal'],
    ['/wisaa/browse', 'المناهج وقياس', 'bookOpen', 'soft-emerald'],
    ['/wisaa/create', 'أنشئ نموذجك', 'spark', 'soft-amber'],
    ['/wisaa/tools', 'أدوات المعلم', 'briefcase', 'soft-teal'],
  ];
  const shown = String(path || '').slice(0, 120);
  const body = `
<section class="wisaa-card sp-404" aria-labelledby="sp-404-h">
 <span class="sp-404-code" aria-hidden="true">٤٠٤</span>
 <h1 id="sp-404-h">لم نجد هذه الصفحة</h1>
 <p class="wisaa-muted">ربما تغيّر الرابط أو كُتب بشكل غير صحيح${shown ? `: <bdi dir="ltr" class="sp-404-path">${esc(shown)}</bdi>` : ''}. جرّب البحث أو انتقل إلى أحد الأقسام التالية.</p>
 <div class="sp-404-actions"><button type="button" class="wisaa-btn wisaa-btn-primary" data-open-search>${svg('search', 18)} ابحث في وِساع</button><a class="wisaa-btn wisaa-btn-secondary" href="/wisaa/home">العودة إلى الرئيسية</a></div>
 <div class="wisaa-list-cards sp-404-links">${links.map(([href, label, icon, tone]) => `<a class="wisaa-list-card" href="${esc(href)}">${ico(icon, tone, 'sm')}<span><strong>${esc(label)}</strong></span></a>`).join('')}</div>
</section>`;
  return appLayout({
    active: '',
    title: 'الصفحة غير موجودة',
    description: 'الصفحة المطلوبة غير موجودة في منصة وِساع؛ استخدم البحث السريع أو انتقل إلى الرئيسية ومكتبة المنهج وأدوات المعلم.',
    body,
    page: 'not-found',
    context: 'bare',
    styles: STYLES,
    scripts: SCRIPTS,
  });
}
