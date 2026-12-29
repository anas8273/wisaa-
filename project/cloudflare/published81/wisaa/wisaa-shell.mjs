// Wisa'a (وِساع) shared app shell: unified architectural command header, 6-workspace collapsible sidebar,
// decluttered mobile drawer, command palette dialog, mobile bottom nav, and quiet utility footer.
// Pure ESM, safe for Cloudflare Worker SSR.
import {WISAA_BRAND, WISAA_FAVICON_DATA_URI, renderWisaaBrandSvg} from './brand-assets.mjs';

export const ASSET_VER = '20261229e';
export const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
export const AR_DIGITS = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);

function withVer(href) {
  const s = String(href || '');
  if (!s || /[?&]v=/.test(s)) return s;
  if (!s.startsWith('/wisaa/') && !s.startsWith('/assets/')) return s;
  return `${s}${s.includes('?') ? '&' : '?'}v=${ASSET_VER}`;
}

// Verified platform contact channels. No invented contacts.
export const WISAA_CONTACT = Object.freeze({
  email: 'upgrade.sa.academic@gmail.com',
  whatsapp: [{label: '053 323 4429', href: 'https://wa.me/966533234429'}, {label: '054 759 7535', href: 'https://wa.me/966547597535'}],
  telegram: 'https://t.me/upgrade_sa_academic',
});

// Self-contained stroke icons (24x24, currentColor). Zero external icon CDN.
export const ICONS = {
  menu: '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  bookOpen: '<path d="M2 5h7a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H2z"/><path d="M22 5h-7a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h8z"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>',
  zap: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  users: '<circle cx="9" cy="8" r="3"/><path d="M3 19a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 19a5 5 0 0 1 5-4"/>',
  library: '<path d="M4 4h4v16H4z"/><path d="M10 4h4v16h-4z"/><path d="M16.5 4.5l3.5 1-4 15-3.5-1z"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18"/><path d="M12 3a14 14 0 0 0 0 18"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M3 12h18"/>',
  abc: '<path d="M3 17l3-10 3 10"/><path d="M4 14h4"/><path d="M12 7v10h3a2.5 2.5 0 0 0 0-5h-3"/><path d="M12 12h2.5a2.5 2.5 0 0 0 0-5H12"/><path d="M22 9a3 3 0 1 0 0 6"/>',
  spark: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z"/>',
  moon: '<path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z"/>',
  text: '<path d="M4 7V5h16v2"/><path d="M12 5v14"/><path d="M9 19h6"/>',
  x: '<path d="M6 6l12 12"/><path d="M18 6L6 18"/>',
  chevron: '<path d="M15 6l-6 6 6 6"/>',
  camera: '<path d="M4 8h3l2-2h6l2 2h3a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z"/><circle cx="12" cy="14" r="3.5"/>',
  chart: '<path d="M4 19h16"/><path d="M7 15v-4"/><path d="M12 15V7"/><path d="M17 15v-6"/>',
  doc: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6"/><path d="M9 17h4"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 5.5v16"/>',
  layers: '<path d="M12 3l9 4.5-9 4.5-9-4.5L12 3z"/><path d="M3 12l9 4.5 9-4.5"/><path d="M3 16.5L12 21l9-4.5"/>',
  clipboard: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M9 11h6"/><path d="M9 15h4"/>',
  sound: '<path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 6a8.5 8.5 0 0 1 0 12"/>',
  radio: '<circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M8.5 8.5a5 5 0 0 0 0 7"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M5.5 5.5a9.2 9.2 0 0 0 0 13"/><path d="M18.5 5.5a9.2 9.2 0 0 1 0 13"/>',
  award: '<circle cx="12" cy="9" r="5"/><path d="M9 14l-1 7 4-2 4 2-1-7"/>',
  print: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4"/><path d="M15.4 6.5l-6.8 4"/>',
  play: '<path d="M7 4l13 8-13 8z"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
  calc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8"/><path d="M8 11h2"/><path d="M12 11h2"/><path d="M16 11h0"/><path d="M8 15h2"/><path d="M12 15h2"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  phone: '<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6"/><path d="M12 7.5v.5"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>',
  qr: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3z"/><path d="M20 14v7"/><path d="M14 20h3"/>',
};
export function svg(name, size = 22) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.spark}</svg>`;
}
// Colored rounded-square icon tile. tone: teal|sky|amber|emerald|indigo|rose|soft-teal|soft-sky|soft-amber|soft-rose|soft-indigo|soft-emerald
export function ico(name, tone = 'teal', size = '') {
  return `<span class="wisaa-ico wisaa-ico--${tone}${size ? ' wisaa-ico--' + size : ''}" aria-hidden="true">${svg(name, size === 'sm' ? 20 : 24)}</span>`;
}

// Primary app navigation exports (preserved for tools hub & compatibility).
export const APP_NAV = [
  ['/wisaa/home', 'الرئيسية', 'home'],
  ['/wisaa/browse', 'مكتبة النماذج', 'bookOpen'],
  ['/wisaa/category/qiyas', 'اختبارات قياس', 'target'],
  ['/wisaa/category/nafes', 'تدريب نافس', 'zap'],
  ['/wisaa/teachers', 'نماذج المعلمين', 'users'],
  ['/wisaa/library', 'مكتبتي', 'library'],
  ['/wisaa/tools', 'أدوات المعلم', 'briefcase'],
  ['/wisaa/language-lab', 'مختبر الكلمات', 'abc'],
];

// Primary teacher workspaces (desktop sidebar & mobile drawer top section).
const SIDEBAR_PRIMARY = [
  ['/wisaa/home', 'الرئيسية', 'home'],
  ['/wisaa/create', 'أنشئ اختبارًا', 'spark'],
  ['/wisaa/browse', 'مكتبة النماذج', 'bookOpen'],
  ['/wisaa/archive', 'تجميعات الاختبارات', 'layers'],
  ['/wisaa/teacher-tools#lib-card', 'مساحة المعلم', 'library'],
  ['/wisaa/analytics', 'النتائج والشهادات', 'chart'],
  ['/wisaa/student', 'تدرّب وتعلّم', 'book'],
  ['/wisaa/school', 'إدارة المدرسة', 'shield'],
];

// Sleek collapsible secondary drawers (<details class="wisaa-nav-group">) for deep tools.
const SIDEBAR_GROUPS = [
  {
    label: 'الإعداد والتصحيح',
    items: [
      ['/wisaa/blueprint', 'جدول المواصفات', 'grid'],
      ['/wisaa/builder', 'مُجمّع الاختبارات', 'layers'],
      ['/wisaa/live/host', 'الجلسة الحية', 'radio'],
      ['/wisaa/grading', 'التصحيح OMR', 'camera'],
    ],
  },
  {
    label: 'المكتبة والإثراء',
    items: [
      ['/wisaa/library', 'اختباراتي', 'library'],
      ['/wisaa/teachers', 'نماذج المعلمين', 'users'],
      ['/wisaa/language-lab', 'مختبر الكلمات', 'abc'],
      ['/wisaa/initiatives', 'المبادرات التفاعلية', 'spark'],
    ],
  },
  {
    label: 'التقارير والمنصة',
    items: [
      ['/wisaa/reports', 'التقارير والشواهد', 'doc'],
      ['/wisaa/tools', 'كل الأدوات', 'briefcase'],
      ['/wisaa/pro', 'الباقات', 'star'],
    ],
  },
];

// Dedicated Learner Sidebar (isolated & clean: primary items + collapsed exam/live group).
const STUDENT_PRIMARY_NAV = [
  ['/wisaa/student', 'مساحة الطالب', 'book'],
  ['/wisaa/learn', 'التدريب اليومي', 'play'],
  ['/wisaa/library', 'مكتبتي', 'library'],
  ['/wisaa/browse', 'مكتبة النماذج', 'bookOpen'],
  ['/wisaa/archive', 'التجميعات والملخصات', 'layers'],
  ['/wisaa/category/qiyas', 'قياس', 'target'],
  ['/wisaa/language-lab', 'مختبر الكلمات', 'abc'],
  ['/wisaa/initiatives', 'المبادرات', 'spark'],
  ['/wisaa/family', 'بوابة الأسرة', 'users'],
];
const STUDENT_SECONDARY_GROUPS = [
  {
    label: 'الاختبارات والجلسات',
    items: [
      ['/wisaa/exam', 'دخول اختبار برمز', 'clipboard'],
      ['/wisaa/live/join', 'انضم لجلسة حية', 'radio'],
    ],
  },
];

export const TOOLS_NAV = [
  ['/wisaa/blueprint', 'مُنشئ جدول المواصفات', 'grid'],
  ['/wisaa/builder', 'مُجمّع الاختبارات الذكي', 'layers'],
  ['/wisaa/initiatives', 'المبادرات التفاعلية', 'spark'],
  ['/wisaa/review', 'بوابة التحكيم البشري', 'shield'],
  ['/wisaa/studio', 'استوديو الاختبارات', 'spark'],
  ['/wisaa/grading', 'التصحيح والجلسات', 'camera'],
  ['/wisaa/analytics', 'النتائج والخطط', 'chart'],
  ['/wisaa/reports', 'التقارير والشواهد', 'doc'],
  ['/wisaa/teacher-tools', 'سجلات المعلم والمكتبة', 'briefcase'],
  ['/wisaa/sources', 'مراجعي المعتمدة', 'bookOpen'],
  ['/wisaa/school', 'القيادة المدرسية والحوكمة', 'shield'],
  ['/wisaa/admin', 'إدارة المنصة والتحكيم', 'award'],
];
export const MORE_NAV = [
  ['/wisaa/student', 'مساحة الطالب', 'book'],
  ['/wisaa/learn', 'التدريب ومدرب الكتابة', 'bookOpen'],
  ['/wisaa/exam', 'دخول اختبار برمز', 'clipboard'],
  ['/wisaa/family', 'بوابة متابعة الأسرة', 'users'],
  ['/wisaa/category/finals', 'الاختبارات النهائية والفترية', 'clipboard'],
  ['/wisaa/category/central', 'النماذج المركزية والتأسيس', 'award'],
  ['/wisaa/community', 'تجميعات مجتمع وِساع', 'globe'],
  ['/wisaa/my', 'نماذجي', 'layers'],
  ['/wisaa/pro', 'وِساع برو', 'star'],
  ['/wisaa/about', 'عن وِساع', 'info'],
  ['/wisaa/privacy', 'الخصوصية والشروط', 'shield'],
  ['/wisaa/contact', 'تواصل معنا', 'mail'],
  ['/', 'مسار نافس الأصلي', 'zap'],
];
// Account entry fallback for no-JS drawer rendering.
export const ACCOUNT_NAV = ['/wisaa/login', 'حسابي', 'user'];

const DRAWER_SECONDARY_ITEMS = SIDEBAR_GROUPS.flatMap(g => g.items);
const DRAWER_EXTRA_LINKS = [
  ['/wisaa/family', 'بوابة الأسرة', 'users'],
  ['/wisaa/about', 'عن وِساع', 'info'],
  ['/wisaa/privacy', 'الخصوصية', 'shield'],
  ['/wisaa/terms', 'الشروط', 'doc'],
  ['/wisaa/contact', 'تواصل معنا', 'mail'],
  ['/', 'مسار نافس الأصلي', 'zap'],
];

const isOn = (href, active) => (Array.isArray(active) ? active.includes(href) : href === active);

// Resolves at most ONE exact active href for the sidebar/drawer.
function resolveSidebarActive(allItems, active) {
  const all = new Set(allItems.map(it => it[0]));
  const list = Array.isArray(active) ? active : [active || ''];
  if (list[0] === '/wisaa/teacher-tools' && all.has('/wisaa/teacher-tools#lib-card')) return '/wisaa/teacher-tools#lib-card';
  const matches = list.filter(h => all.has(h));
  const specific = matches.find(h => h !== '/wisaa/tools' && h !== '/wisaa/home');
  if (specific) return specific;
  if (matches[0]) return matches[0];
  const first = list[0] || '';
  if (/^\/wisaa\/category\//.test(first) && all.has('/wisaa/browse')) return '/wisaa/browse';
  return first;
}

function navLink([href, label, icon], active, cls) {
  const on = isOn(href, active);
  return `<a href="${href}" class="${cls}${on ? ' is-active' : ''}"${on ? ' aria-current="page"' : ''}>${svg(icon, 18)}<span>${esc(label)}</span></a>`;
}

// Unified clean unboxed brand lockup: sculptural calligraphic mark + «وِساع» wordmark.
export function brandLockup(href = '/wisaa/home', uid = 'hd', extraCls = '') {
  const cls = extraCls ? `wisaa-brand-link ${extraCls}` : 'wisaa-brand-link';
  return `<a href="${esc(href)}" class="${cls}" aria-label="${esc(WISAA_BRAND.nameAr)}"><span class="wisaa-brand-mark" aria-hidden="true">${renderWisaaBrandSvg('mark-32', uid)}</span><span class="wisaa-brand-name">${esc(WISAA_BRAND.nameAr)}</span></a>`;
}

// Whisper-quiet 1-line utility footer for ALL inner app workspaces (replaces 340px marketing footer).
function utilityFooter() {
  return `<footer class="wisaa-app-foot" aria-label="روابط مساعدة">
 <div class="wisaa-app-foot-in">
  <span class="wisaa-app-foot-brand">${esc(WISAA_BRAND.nameAr)}</span>
  <span class="wisaa-app-foot-sep" aria-hidden="true">·</span>
  <a href="/wisaa/contact">المساعدة</a>
  <span class="wisaa-app-foot-sep" aria-hidden="true">·</span>
  <a href="/wisaa/privacy">الخصوصية</a>
  <span class="wisaa-app-foot-sep" aria-hidden="true">·</span>
  <a href="/wisaa/terms">الشروط</a>
 </div>
</footer>`;
}

// Rich Obsidian marketing footer — used ONLY on public info/legal pages (/about, /privacy, /terms, /contact).
function publicMarketingFooter() {
  const c = WISAA_CONTACT;
  return `<footer class="wisaa-footer wisaa-footer--obsidian">
 <div class="wisaa-container">
  <div class="wisaa-footer-grid">
   <div>
    <div class="wisaa-footer-brand">${brandLockup('/wisaa', 'ft', 'wisaa-footer-brand-link')}</div>
    <p class="wisaa-footer-about">منصة تقويم عربية متصلة للمعلم والطالب والمدرسة: من جدول المواصفات والورقة السعودية إلى التصحيح والخطة العلاجية والتقرير الموثّق.</p>
   </div>
   <div><h3>المنصة</h3><ul>
    <li><a href="/wisaa/create">أنشئ نموذجك</a></li><li><a href="/wisaa/browse">المناهج وقياس</a></li><li><a href="/wisaa/teachers">نماذج المعلمين</a></li><li><a href="/wisaa/pro">الباقات</a></li><li><a href="/wisaa/language-lab">مختبر الكلمات</a></li>
   </ul></div>
   <div><h3>روابط</h3><ul>
    <li><a href="/wisaa/tools">أدوات المعلم</a></li><li><a href="/wisaa/about">عن وِساع</a></li><li><a href="/wisaa/privacy">سياسة الخصوصية</a></li><li><a href="/wisaa/terms">شروط الاستخدام</a></li><li><a href="/">مسار نافس</a></li>
   </ul></div>
   <div><h3>تواصل معنا</h3><ul>
    ${c.whatsapp.map(w => `<li><a href="${w.href}" target="_blank" rel="noopener">واتساب <span dir="ltr">${esc(w.label)}</span></a></li>`).join('')}
    <li><a href="mailto:${esc(c.email)}"><span dir="ltr">${esc(c.email)}</span></a></li>
    <li><a href="/wisaa/contact">كل قنوات التواصل</a></li>
   </ul></div>
  </div>
  <div class="wisaa-footer-bottom"><span>© ٢٠٢٦ وِساع — نافس مسار داخل المنصة.</span><span>منصة تعليمية مستقلة؛ لا تمثل جهة حكومية.</span></div>
 </div>
</footer>`;
}

function searchDialog() {
  return `<div class="wisaa-search-dialog" id="wisaa-gsearch" role="dialog" aria-modal="true" aria-label="بحث" hidden>
 <div class="wisaa-search-panel">
  <form class="wisaa-gsearch-form" id="wisaa-gsearch-form" role="search">
   ${svg('search', 20)}
   <label class="wisaa-sr-only" for="wisaa-gsearch-input">ابحث عن نموذج أو أداة</label>
   <input id="wisaa-gsearch-input" type="search" autocomplete="off" placeholder="ابحث عن نموذج أو أداة: الكسور، نافس، تقرير، القدرات…">
   <button type="button" class="wisaa-icon-btn" id="wisaa-gsearch-close" aria-label="إغلاق">${svg('x', 18)}</button>
  </form>
  <div class="wisaa-gsearch-try"><span>جرّب:</span>
   <button type="button" class="wisaa-chip" data-gsearch="الكسور">الكسور</button>
   <button type="button" class="wisaa-chip" data-gsearch="نافس">نافس</button>
   <button type="button" class="wisaa-chip" data-gsearch="القراءة">القراءة</button>
   <button type="button" class="wisaa-chip" data-gsearch="تقرير">تقرير</button>
  </div>
  <div id="wisaa-gsearch-results" class="wisaa-gsearch-results" aria-live="polite"></div>
 </div>
</div>`;
}

function drawer(active, context = 'teacher') {
  const isLearner = context === 'learner' || context === 'family';
  if (isLearner) {
    const allStudent = [...STUDENT_PRIMARY_NAV, ...STUDENT_SECONDARY_GROUPS.flatMap(g => g.items)];
    const act = resolveSidebarActive(allStudent, active);
    const secItems = STUDENT_SECONDARY_GROUPS[0].items;
    const secOpen = secItems.some(([href]) => href === act);
    return `<div class="wisaa-drawer-backdrop" id="wisaa-drawer-backdrop" hidden></div>
<aside class="wisaa-drawer" id="wisaa-drawer" role="dialog" aria-modal="true" tabindex="-1" aria-label="قائمة الطالب" hidden>
 <div class="wisaa-drawer-head">${brandLockup('/wisaa/student', 'dr')}<button type="button" class="wisaa-icon-btn" id="wisaa-drawer-close" aria-label="إغلاق القائمة">${svg('x', 18)}</button></div>
 <a href="/wisaa/learn" class="wisaa-btn-primary wisaa-drawer-cta">${svg('play', 18)} ابدأ التدريب الآن</a>
 <p class="wisaa-drawer-label">مساحتي</p>
 <nav class="wisaa-drawer-nav" aria-label="روابط الطالب">${STUDENT_PRIMARY_NAV.map(n => navLink(n, act, 'wisaa-drawer-link')).join('')}</nav>
 <details class="wisaa-drawer-more"${secOpen ? ' open' : ''}><summary>الاختبارات والجلسات</summary>
  <nav class="wisaa-drawer-nav" aria-label="الاختبارات والجلسات">${secItems.map(n => navLink(n, act, 'wisaa-drawer-link')).join('')}</nav>
 </details>
 <p class="wisaa-drawer-label">تبديل البوابة</p>
 <nav class="wisaa-drawer-nav" aria-label="تبديل البوابة">${navLink(['/wisaa/home', 'بوابة المعلم والمدرسة', 'briefcase'], act, 'wisaa-drawer-link')}${navLink(ACCOUNT_NAV, act, 'wisaa-drawer-link wisaa-drawer-account')}</nav>
</aside>`;
  }

  const allTeacher = [ACCOUNT_NAV, ...SIDEBAR_PRIMARY, ...DRAWER_SECONDARY_ITEMS, ...DRAWER_EXTRA_LINKS];
  const act = resolveSidebarActive(allTeacher, active);
  const toolsOpen = DRAWER_SECONDARY_ITEMS.some(([href]) => href === act);
  const moreOpen = DRAWER_EXTRA_LINKS.some(([href]) => href === act);
  return `<div class="wisaa-drawer-backdrop" id="wisaa-drawer-backdrop" hidden></div>
<aside class="wisaa-drawer" id="wisaa-drawer" role="dialog" aria-modal="true" tabindex="-1" aria-label="القائمة" hidden>
 <div class="wisaa-drawer-head">${brandLockup('/wisaa/home', 'dr')}<button type="button" class="wisaa-icon-btn" id="wisaa-drawer-close" aria-label="إغلاق القائمة">${svg('x', 18)}</button></div>
 <a href="/wisaa/create" class="wisaa-btn-primary wisaa-drawer-cta">${svg('spark', 18)} أنشئ نموذجك</a>
 <div class="wisaa-account-bar wisaa-drawer-account-bar" id="wisaa-drawer-account-bar" aria-live="polite"></div>
 <nav class="wisaa-drawer-nav wisaa-drawer-account-nav" aria-label="الحساب">${navLink(ACCOUNT_NAV, act, 'wisaa-drawer-link wisaa-drawer-account')}</nav>
 <p class="wisaa-drawer-label">مساحات العمل</p>
 <nav class="wisaa-drawer-nav" aria-label="مساحات العمل">${SIDEBAR_PRIMARY.map(n => navLink(n, act, 'wisaa-drawer-link')).join('')}<a href="/wisaa/admin" class="wisaa-drawer-link wisaa-owner-link${isOn('/wisaa/admin', act) ? ' is-active' : ''}" data-owner-only hidden>${svg('award', 18)}<span>لوحة الإدارة</span></a></nav>
 <details class="wisaa-drawer-more"${toolsOpen ? ' open' : ''}><summary>أدوات ومسارات متقدمة</summary>
  <nav class="wisaa-drawer-nav" aria-label="أدوات ومسارات متقدمة">${DRAWER_SECONDARY_ITEMS.map(n => navLink(n, act, 'wisaa-drawer-link')).join('')}</nav>
 </details>
 <details class="wisaa-drawer-more"${moreOpen ? ' open' : ''}><summary>المزيد</summary>
  <nav class="wisaa-drawer-nav" aria-label="روابط إضافية">${DRAWER_EXTRA_LINKS.map(n => navLink(n, act, 'wisaa-drawer-link')).join('')}</nav>
 </details>
</aside>`;
}

function aiAssistantDrawer(context, page = '') {
  if (context !== 'teacher') {
    if (page === 'learn') {
      return `<button type="button" class="wisaa-ai-fab" id="wisaa-ai-fab" hidden aria-hidden="true"></button>
<aside class="wisaa-ai-drawer" id="wisaa-ai-drawer" role="dialog" aria-modal="true" tabindex="-1" hidden aria-label="تلميح السؤال">
 <div class="wisaa-ai-drawer-head"><strong>تلميح التدريب</strong><button type="button" class="wisaa-btn wisaa-btn-ghost" id="wisaa-ai-close" aria-label="إغلاق">×</button></div>
 <div class="wisaa-ai-drawer-body" id="wisaa-ai-output" aria-live="polite"></div>
</aside>`;
    }
    return `<button type="button" class="wisaa-ai-fab" id="wisaa-ai-fab" hidden aria-hidden="true"></button>`;
  }
  return `<aside class="wisaa-ai-drawer" id="wisaa-ai-drawer" role="dialog" aria-modal="true" tabindex="-1" hidden aria-label="المساعد">
 <div class="wisaa-ai-drawer-head"><strong>تجهيز مسودات حصة</strong><button type="button" class="wisaa-btn wisaa-btn-ghost" id="wisaa-ai-close" aria-label="إغلاق">×</button></div>
 <div class="wisaa-ai-drawer-body" id="wisaa-ai-output" aria-live="polite"></div>
 <form class="wisaa-ai-form" id="wisaa-ai-form">
  <label>الطلب<input id="wisaa-ai-input" class="wisaa-input" required minlength="5" placeholder="مثال: جهّز نشاط دعم، نسخة إثراء، بطاقة خروج، ومسودة تقرير" data-sample="جهز لهذه المجموعة نشاط دعم، ونسخة إثراء، وبطاقة خروج، ومسودة تقرير"></label>
  <label>المهارة<input id="wisaa-ai-skill" class="wisaa-input" placeholder="مثال: جمع الكسور غير المتشابهة"></label>
  <label>ملاحظات حول مستوى الطلاب (اختياري)<textarea id="wisaa-ai-evidence" class="wisaa-textarea" rows="2" placeholder="أبرز الأخطاء الشائعة أو نتائج المجموعة…"></textarea></label>
  <div class="wisaa-actions-row">
   <button type="submit" class="wisaa-btn wisaa-btn-primary">إنشاء وحفظ المسودات</button>
   <button type="button" class="wisaa-btn wisaa-btn-ghost" data-fill-sample="wisaa-ai-form">تعبئة مثال</button>
  </div>
 </form>
</aside>`;
}

function resolvePageMeta(title, active, context, description, canonicalPath) {
  const fullTitle = title ? `${title} — ${WISAA_BRAND.nameAr}` : WISAA_BRAND.nameAr;
  const cleanDesc = String(description || '').trim();
  const isLearner = context === 'learner' || context === 'family';
  const metaDesc = cleanDesc || (title
    ? (isLearner
      ? `${title} — مساحة تدريب وتعلّم تفاعلي في منصة ${WISAA_BRAND.nameAr} للمنهج السعودي ومسارات قياس ونافس.`
      : `${title} — ${WISAA_BRAND.taglineAr}: إعداد الاختبارات السعودية، تصحيح OMR، الجلسات الحية، وتحليل النتائج والخطط العلاجية.`)
    : WISAA_BRAND.taglineAr);
  let canonical = String(canonicalPath || '').trim();
  if (!canonical) {
    if (typeof active === 'string' && active.startsWith('/')) canonical = active;
    else if (Array.isArray(active) && typeof active[0] === 'string' && active[0].startsWith('/')) canonical = active[0];
  }
  if (canonical && !canonical.startsWith('/')) canonical = '';
  return {fullTitle, metaDesc, canonical};
}

function sidebar(active, context = 'teacher') {
  const isLearner = context === 'learner' || context === 'family';
  const primaryItems = isLearner ? STUDENT_PRIMARY_NAV : SIDEBAR_PRIMARY;
  const groups = isLearner ? STUDENT_SECONDARY_GROUPS : SIDEBAR_GROUPS;
  const allItems = [...primaryItems, ...groups.flatMap(g => g.items)];
  const singleActive = resolveSidebarActive(allItems, active);

  const ownerNav = isLearner ? '' : `<a href="/wisaa/admin" class="wisaa-sb-link wisaa-sb-link--primary wisaa-owner-link${isOn('/wisaa/admin', active) ? ' is-active' : ''}" data-owner-only hidden>${svg('award', 18)}<span>لوحة الإدارة</span></a>`;
  const primaryHtml = `<div class="wisaa-nav-primary">${primaryItems.map(n => navLink(n, singleActive, 'wisaa-sb-link wisaa-sb-link--primary')).join('')}${ownerNav}</div>`;
  const groupsHtml = groups.map(grp => {
    const hasActive = grp.items.some(([href]) => href === singleActive);
    return `<details class="wisaa-nav-group"${hasActive ? ' open' : ''}>
   <summary class="wisaa-nav-group-sum"><span>${esc(grp.label)}</span>${svg('chevron', 14)}</summary>
   <div class="wisaa-sb-list">${grp.items.map(n => navLink(n, singleActive, 'wisaa-sb-link wisaa-sb-link--sub')).join('')}</div>
  </details>`;
  }).join('');

  const homeHref = isLearner ? '/wisaa/student' : '/wisaa/home';
  const ctaHtml = isLearner
    ? `<a href="/wisaa/learn" class="wisaa-btn-primary wisaa-sb-create">${svg('play', 15)}<span>ابدأ التدريب الآن</span></a>`
    : `<a href="/wisaa/create" class="wisaa-btn-primary wisaa-sb-create">${svg('plus', 15)}<span>أنشئ اختبارًا جديدًا</span></a>`;
  const footerHtml = isLearner
    ? `<a href="/wisaa/home" class="wisaa-sb-switch">${svg('briefcase', 15)}<span>بوابة المعلم والمدرسة</span></a><div class="wisaa-account-bar" id="wisaa-account-bar" hidden aria-hidden="true"></div>`
    : `<div class="wisaa-account-bar" id="wisaa-account-bar" aria-live="polite"></div>`;
  return `<aside class="wisaa-sidebar${isLearner ? ' wisaa-sidebar--learner' : ''}" id="wisaa-sidebar" aria-label="${isLearner ? 'مساحة الطالب في وِساع' : 'مساحة عمل وِساع'}">
 <div class="wisaa-sb-head">
  ${brandLockup(homeHref, 'sb', 'wisaa-sb-brand')}
  ${ctaHtml}
 </div>
 <nav class="wisaa-sb-nav" aria-label="أقسام مساحة العمل">${primaryHtml}${groupsHtml}</nav>
 <div class="wisaa-sb-footer">${footerHtml}</div>
</aside>`;
}

/**
 * Full app-shell page.
 * @param {object} o
 * @param {string|string[]} o.active  active nav href(s)
 * @param {string} o.title   document title
 * @param {string} o.body    main HTML
 * @param {string} [o.page]  data-wisaa-page key used by wisaa-client.js
 * @param {string} [o.context] teacher|learner|family|bare
 * @param {string[]} [o.styles]  extra stylesheet hrefs (same-origin)
 * @param {string[]} [o.scripts] extra deferred script srcs (same-origin)
 * @param {boolean} [o.focus] focused full-screen layout (wizard/play): hides sidebar, header, footer & bottom nav
 * @param {boolean} [o.noSidebar] hide desktop sidebar & mobile bottom nav
 * @param {boolean} [o.noTopbar] hide top utility header, drawer & search dialog
 * @param {boolean} [o.noFooter] hide footer completely
 * @param {boolean} [o.publicFooter] render rich Obsidian marketing footer (public info/legal pages only)
 * @param {string} [o.mainClass] extra class on <main>
 * @param {string} [o.description] tailored per-route Arabic meta description
 * @param {string} [o.canonicalPath] explicit canonical path (defaults cleanly from active route)
 */
export function appLayout({
  active = '',
  title = '',
  body = '',
  page = '',
  context = 'teacher',
  styles = [],
  deferredStyles = [],
  scripts = [],
  lowPriorityScripts = [],
  postPaintScripts = [],
  focus = false,
  noSidebar = false,
  noTopbar = false,
  noFooter = false,
  publicFooter = false,
  mainClass = '',
  description = '',
  canonicalPath = '',
} = {}) {
  const isLearner = context === 'learner' || context === 'family';
  const homeHref = isLearner ? '/wisaa/student' : '/wisaa/home';
  const hideSidebar = Boolean(focus || noSidebar);
  const hideTopbar = Boolean(focus || noTopbar);
  const hideFooter = Boolean(focus || noFooter);
  const hideBnav = Boolean(focus || noSidebar || noTopbar);
  const isBareViewport = Boolean(noSidebar && noTopbar && noFooter);
  const {fullTitle, metaDesc, canonical} = resolvePageMeta(title, active, context, description, canonicalPath);

  const bodyCls = [
    'wisaa-body',
    'wisaa-app',
    focus ? 'wisaa-focus' : (hideSidebar ? 'wisaa-no-sidebar' : 'wisaa-has-sidebar'),
    isBareViewport ? 'wisaa-bare-viewport' : '',
  ].filter(Boolean).join(' ');

  const mainCls = [
    isBareViewport ? '' : 'wisaa-container',
    'wisaa-main',
    mainClass ? esc(mainClass) : '',
  ].filter(Boolean).join(' ');

  const footerHtml = hideFooter ? '' : (publicFooter ? publicMarketingFooter() : utilityFooter());

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(metaDesc)}">
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:description" content="${esc(metaDesc)}">
<meta property="og:type" content="website">
<meta property="og:locale" content="ar_SA">
<meta property="og:site_name" content="${esc(WISAA_BRAND.nameAr)}">
<meta property="og:image" content="/assets/wisaa-visuals/wisaa-og-card.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(fullTitle)}">
<meta name="twitter:description" content="${esc(metaDesc)}">
<meta name="twitter:image" content="/assets/wisaa-visuals/wisaa-og-card.png">
${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ''}
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#1D4ED8">
<link rel="manifest" href="/assets/wisaa-visuals/wisaa-manifest.webmanifest">
<link rel="apple-touch-icon" href="/assets/wisaa-visuals/wisaa-icon-192.png?v=${ASSET_VER}">
<script src="/assets/wisaa-visuals/wisaa-theme-boot.js?v=${ASSET_VER}"></script>
<link rel="icon" type="image/svg+xml" href="${WISAA_FAVICON_DATA_URI}">
<link rel="stylesheet" href="/wisaa/wisaa-ui.css?v=${ASSET_VER}">
${page === 'create-wizard' ? '' : `<link rel="stylesheet" href="/wisaa/wisaa-app.css?v=${ASSET_VER}">`}
${styles.map(s => `<link rel="stylesheet" href="${esc(withVer(s))}">`).join('\n')}
<link rel="stylesheet" href="/assets/wisaa-visuals/wisaa-motion.css?v=${ASSET_VER}">
${deferredStyles.map(s => `<link rel="stylesheet" href="${esc(withVer(s))}" media="print" data-wisaa-async-css>`).join('\n')}
${page==='catalog-browse'||canonicalPath==='/wisaa/teacher-tools'?`<link rel="stylesheet" href="/assets/wisaa-visuals/catalog-ui.css?v=${ASSET_VER}">`:''}
</head>
<body class="${bodyCls}" data-wisaa-page="${esc(page)}" data-wisaa-context="${esc(context)}">
<a class="wisaa-skip-link" href="#wisaa-main">انتقل إلى المحتوى</a>
${hideTopbar ? '' : `<header class="wisaa-header wisaa-app-top">
 <div class="wisaa-container wisaa-header-inner">
  <button type="button" class="wisaa-icon-btn wisaa-drawer-toggle" id="wisaa-drawer-btn" aria-label="القائمة" aria-controls="wisaa-drawer" aria-expanded="false">${svg('menu', 19)}</button>
  ${brandLockup(homeHref, 'hd')}
  ${page==='hub'?'<nav class="ws-links" aria-label="أقسام وِساع"><a href="#roles">حسب دورك</a><a href="#explore">تصفّح النماذج</a><a href="/wisaa/teacher-tools#lib-card">مكتبتي</a><a href="/wisaa/student">بوابة الطالب</a></nav>':''}
  <div class="wisaa-top-ctx" aria-label="الموقع الحالي"><span class="wisaa-top-ctx-dot" aria-hidden="true"></span><span class="wisaa-top-ctx-root">${isLearner && title !== 'مساحة الطالب' ? 'مساحة الطالب' : 'وِساع'}</span><span class="wisaa-top-ctx-sep" aria-hidden="true">/</span><strong class="wisaa-top-ctx-cur">${esc(title || 'مساحة العمل')}</strong></div>
  <span class="wisaa-top-spacer"></span>
  <div class="wisaa-header-tools">
   <button type="button" class="wisaa-cmd-search" id="wisaa-search-btn" aria-label="بحث" aria-controls="wisaa-gsearch">${svg('search', 15)}<span class="wisaa-cmd-search-lbl">ابحث عن نموذج أو أداة…</span><kbd class="wisaa-kbd" id="wisaa-search-kbd" dir="ltr">Ctrl+K</kbd></button>
   ${context === 'teacher' ? `<button type="button" class="wisaa-ai-fab wisaa-ai-docked" id="wisaa-ai-fab" aria-label="مساعد وِساع" aria-controls="wisaa-ai-drawer" aria-expanded="false">${svg('spark', 14)}<span class="wisaa-ai-lbl">المساعد</span></button>` : ''}
   <button type="button" class="wisaa-icon-btn" id="wisaa-reading-toggle" aria-label="قراءة مريحة" aria-expanded="false" aria-controls="wisaa-reading-bar">${svg('text', 17)}</button>
   <button type="button" class="wisaa-icon-btn" id="wisaa-theme-toggle" aria-label="المظهر">${svg('moon', 17)}</button>
   ${isLearner ? `<a href="/wisaa/library" class="wisaa-icon-btn wisaa-account-btn" aria-label="اختباراتي وسجلي">${svg('library', 17)}<span class="wisaa-acct-lbl">اختباراتي</span></a>` : `<a href="/wisaa/login" class="wisaa-icon-btn wisaa-account-btn" aria-label="دخول المعلم">${svg('user', 17)}<span class="wisaa-acct-lbl">دخول<span class="wisaa-acct-full"> المعلم</span></span></a>`}
  </div>
 </div>
 <div class="wisaa-reading-bar" id="wisaa-reading-bar" hidden>
  <div class="wisaa-container wisaa-reading-bar-inner">
   <span>تفضيلات العرض:</span>
   <button type="button" class="wisaa-chip" data-read-opt="size-md">خط قياسي</button>
   <button type="button" class="wisaa-chip" data-read-opt="size-lg">خط كبير</button>
   <button type="button" class="wisaa-chip" data-read-opt="spacing">تباعد مريح</button>
   <button type="button" class="wisaa-chip" data-read-opt="calm">عرض هادئ</button>
   <span class="wisaa-theme-opts" role="group" aria-label="المظهر"><span>المظهر:</span><button type="button" class="wisaa-chip" data-theme-opt="auto" aria-pressed="true">تلقائي</button><button type="button" class="wisaa-chip" data-theme-opt="light" aria-pressed="false">فاتح</button><button type="button" class="wisaa-chip" data-theme-opt="dark" aria-pressed="false">داكن</button></span>
  </div>
 </div>
</header>`}
<main id="wisaa-main" class="${mainCls}" tabindex="-1">${body}</main>
<div id="wisaa-live-status" class="wisaa-sr-only" role="status" aria-live="polite" aria-atomic="true"></div>
<div id="wisaa-live-alert" class="wisaa-sr-only" role="alert" aria-live="assertive" aria-atomic="true"></div>
${footerHtml}
${hideSidebar ? '' : sidebar(active, context)}
${hideTopbar ? '' : `${drawer(active, context)}\n${searchDialog()}`}
${hideBnav ? '' : isLearner ? `<nav class="wisaa-bnav" aria-label="التنقل السفلي">
 <a href="/wisaa/student" class="wisaa-bnav-item${isOn('/wisaa/student', active) ? ' is-active' : ''}"><i>${svg('book', 20)}</i><span>الطالب</span></a>
 <a href="/wisaa/browse" class="wisaa-bnav-item${isOn('/wisaa/browse', active) ? ' is-active' : ''}"><i>${svg('bookOpen', 20)}</i><span>المكتبة</span></a>
 <a href="/wisaa/learn" class="wisaa-bnav-item wisaa-bnav-fab"><i>${svg('play', 20)}</i><span>تدرّب</span></a>
 <button type="button" class="wisaa-bnav-item" data-open-drawer aria-controls="wisaa-drawer" aria-expanded="false"><i>${svg('menu', 20)}</i><span>القائمة</span></button>
</nav>` : `<nav class="wisaa-bnav" aria-label="التنقل السفلي">
 <a href="/wisaa/home" class="wisaa-bnav-item${isOn('/wisaa/home', active) ? ' is-active' : ''}"><i>${svg('home', 20)}</i><span>الرئيسية</span></a>
 <a href="/wisaa/browse" class="wisaa-bnav-item${isOn('/wisaa/browse', active) ? ' is-active' : ''}"><i>${svg('bookOpen', 20)}</i><span>المكتبة</span></a>
 <a href="/wisaa/create" class="wisaa-bnav-item wisaa-bnav-fab"><i>${svg('spark', 20)}</i><span>أنشئ</span></a>
 <button type="button" class="wisaa-bnav-item" data-open-drawer aria-controls="wisaa-drawer" aria-expanded="false"><i>${svg('menu', 20)}</i><span>القائمة</span></button>
</nav>`}
${aiAssistantDrawer(focus || hideTopbar ? 'bare' : context, page)}
${(() => {
  const clientSrc = `/wisaa/wisaa-client.js?v=${ASSET_VER}${page === 'create-wizard' || page === 'catalog-library' ? '&surface=author' : page === 'hub' ? '&surface=hub' : ''}`;
  const isFastBoot = page === 'hub' || page === 'catalog-library' || page === 'create-wizard';
  const deferredList = isFastBoot
    ? [
        `/assets/wisaa-visuals/wisaa-ui-kit.js?v=${ASSET_VER}`,
        clientSrc,
        `/assets/wisaa-visuals/wisaa-motion.js?v=${ASSET_VER}`,
        ...postPaintScripts.map(withVer),
      ]
    : postPaintScripts.map(withVer);
  const directCore = isFastBoot
    ? `<script src="/wisaa/wisaa-shell.js?v=${ASSET_VER}" defer fetchpriority="low"></script>`
    : `<script src="/assets/wisaa-visuals/wisaa-ui-kit.js?v=${ASSET_VER}" defer fetchpriority="low"></script>\n<script src="${esc(clientSrc)}" defer fetchpriority="low"></script>\n<script src="/wisaa/wisaa-shell.js?v=${ASSET_VER}" defer fetchpriority="low"></script>\n<script src="/assets/wisaa-visuals/wisaa-motion.js?v=${ASSET_VER}" defer fetchpriority="low"></script>`;
  const bootTag = deferredList.length
    ? `\n<script src="/assets/wisaa-visuals/wisaa-boot-defer.js?v=${ASSET_VER}" data-wisaa-scripts="${esc(deferredList.join(','))}" defer fetchpriority="low"></script>`
    : '';
  return directCore + '\n' + scripts.map(s => `<script src="${esc(withVer(s))}" defer fetchpriority="low"></script>`).join('\n')
    + (lowPriorityScripts.length ? '\n' + lowPriorityScripts.map(s => `<script src="${esc(withVer(s))}" defer fetchpriority="low"></script>`).join('\n') : '')
    + bootTag;
})()}
${page==='catalog-browse'||canonicalPath==='/wisaa/teacher-tools'?`<script src="/assets/wisaa-visuals/catalog-ui.js?v=${ASSET_VER}" defer fetchpriority="low"></script>`:''}
</body></html>`;
}

/** Shared breadcrumb pills: [[href,label],...,[null,currentLabel]] */
export function breadcrumbs(trail, backHref) {
  const parts = trail.map(([href, label], i) => {
    const last = i === trail.length - 1;
    const item = last || !href
      ? `<span class="wisaa-crumb is-current" aria-current="page">${esc(label)}</span>`
      : `<a class="wisaa-crumb" href="${esc(href)}">${esc(label)}</a>`;
    return `<span class="wisaa-crumb-unit">${i ? '<span class="wisaa-crumb-sep" aria-hidden="true">/</span>' : ''}${item}</span>`;
  }).join('');
  return `<nav class="wisaa-crumbs" data-crumbs-len="${trail.length}" aria-label="مسار التنقل">${backHref ? `<a class="wisaa-icon-btn wisaa-crumb-back" href="${esc(backHref)}" aria-label="رجوع">→</a>` : ''}${parts}</nav>`;
}

/** Colored banner header used on catalog pages (subject/category banners). */
export function banner({icon = 'bookOpen', title = '', sub = '', count = null, tone = 'teal'}) {
  return `<section class="wisaa-banner wisaa-banner--${tone}"><span class="wisaa-banner-ico" aria-hidden="true">${svg(icon, 30)}</span><div><h1>${esc(title)}</h1><p>${esc(sub)}${count !== null ? ` <span class="wisaa-banner-count">${esc(count)}</span>` : ''}</p></div></section>`;
}
