// Single reusable header & footer shell for all standalone Nafes pages.
// Keeps brand logo, navigation, skip-link, accessibility landmarks, and footer
// consistent across /classroom, /admin, /suggestions, /learning-sources,
// /school-readiness, /school-plan, /teacher-bank, /activation, /admin/activation,
// /plans, /family, /subscribe, /create-test, /easy-help, /easy-school, /easy-reports,
// /classroom-privacy, and /terms.

const navIcons = {
  home: '<path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2h-4v-7H9v7H5a2 2 0 0 1-2-2z"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  test: '<path d="M9 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2h-3"/><rect x="9" y="2" width="6" height="4" rx="1"/><path d="m8 13 2 2 5-5m-7 8h8"/>',
  classroom: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  book: '<path d="M12 5c-4-3-8-2-10-1v15c4-2 7-1 10 1 3-2 6-3 10-1V4c-4-2-7-1-10 1v15"/>',
  chart: '<path d="M4 3v18h17M8 16v-4m5 4V8m5 8V5"/>',
  school: '<path d="M3 10l9-6 9 6"/><path d="M5 10v9h14v-9M9 19v-5h6v5"/>',
  spark: '<path d="m12 2 2.5 6.5L21 11l-6.5 2.5L12 20l-2.5-6.5L3 11l6.5-2.5Z"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4m-4 4v3"/>',
  family: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a5 5 0 0 1 10 0v2M17 7a2.5 2.5 0 0 1 0 5m1 3a4.5 4.5 0 0 1 3 4"/>',
};

function iconForHref(href) {
  if (href === '/') return navIcons.home;
  if (href.startsWith('/#improvement')) return navIcons.target;
  if (href.startsWith('/create-test')) return navIcons.test;
  if (href.startsWith('/classroom')) return navIcons.classroom;
  if (href.startsWith('/teacher-bank') || href.startsWith('/learning-sources')) return navIcons.book;
  if (href.startsWith('/school-plan') || href.startsWith('/easy-reports')) return navIcons.chart;
  if (href.startsWith('/school-readiness') || href.startsWith('/easy-school')) return navIcons.school;
  if (href.startsWith('/family')) return navIcons.family;
  if (href.startsWith('/admin') || href.startsWith('/plans') || href.startsWith('/activation')) return navIcons.lock;
  return navIcons.spark;
}

const publicNav = [
  ['/', 'الرئيسية'],
  ['/#improvement', 'المهارات والدروس'],
  ['/create-test', 'إنشاء اختبار'],
  ['/classroom', 'لوحة المعلم'],
  ['/school-readiness', 'ملف نافس والمدرسة'],
  ['/suggestions', 'اقتراحات التطوير'],
];

const teacherNav = [
  ['/', 'الرئيسية'],
  ['/classroom', 'لوحة المعلم'],
  ['/create-test', 'إنشاء اختبار'],
  ['/teacher-bank', 'بنك المعلم', 'teacherBank'],
  ['/school-plan#card-review', 'تحليل بطاقة نافس والخطة'],
  ['/school-readiness', 'ملف نافس والمدرسة', 'school'],
  ['/suggestions', 'اقتراحات التطوير'],
];

const adminNav = [
  ['/', 'الرئيسية'],
  ['/classroom', 'لوحة المعلم'],
  ['/admin', 'لوحة الإدارة'],
  ['/admin/activation', 'رموز الاشتراك'],
  ['/plans', 'باقات المدرسة والأسرة'],
  ['/suggestions', 'اقتراحات التطوير'],
];

const footerGroups = [
  {
    title: 'تعلّم وتدرّب',
    links: [
      ['/wisaa', 'منصة وِساع الشاملة (من Upgrade)'],
      ['/wisaa/studio', 'استوديو المحتوى والـ4 نماذج'],
      ['/wisaa/reports', 'استوديو التقارير والشواهد'],
      ['/wisaa/language-lab', 'مختبر اللغة الإنجليزية'],
      ['/', 'الرئيسية ومساحة التعلّم (نافس)'],
      ['/#improvement', 'المهارات والدروس'],
      ['/#games', 'المختبرات والألعاب'],
      ['/#practice', 'محاكي الاختبار'],
      ['/create-test', 'إنشاء اختبار وأوراق A4'],
      ['/learning-sources', 'المصادر والنماذج الرسمية'],
      ['/easy-help', 'دليل البداية والاستخدام'],
      ['/app', 'جولة تعريفية بأدوات نافس'],
    ],
  },
  {
    title: 'المعلم والمدرسة',
    links: [
      ['/classroom', 'لوحة المعلم والتقارير'],
      ['/#library', 'مكتبة المعلم والنماذج الموحّدة'],
      ['/school-readiness#school-portfolio', 'ملف نافس المدرسي (١٤ قسمًا)'],
      ['/school-readiness', 'مؤشر جاهزية المدرسة', 'school'],
      ['/school-plan#card-review', 'تحليل بطاقة نافس الرسمية'],
      ['/school-plan', 'خطة التدخل لأسبوعين'],
      ['/teacher-bank', 'بنك المعلم', 'teacherBank'],
      ['/activation', 'تفعيل الاشتراك', 'activation'],
    ],
  },
  {
    title: 'المنصة والسياسات',
    links: [
      ['/family', 'متابعة الأسرة', 'family'],
      ['/suggestions', 'اقتراحات التطوير'],
      ['/classroom-privacy', 'سياسة الخصوصية'],
      ['/terms', 'شروط الاستخدام'],
    ],
  },
];

const platformSocials = [
  [
    'https://sites.google.com/view/upgrade-ex',
    'الموقع الإلكتروني',
    'موقع منصة الترقية',
    '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  ],
  [
    'https://t.me/upgrade_sa_academic',
    'تيليجرام',
    'تيليجرام منصة الترقية',
    '<path d="m3 11 18-7-4 16-6-5-4 3 1-6Zm5 1 9-5-6 8"/>',
  ],
  [
    'https://instagram.com/upgrade.sa_academic',
    'إنستغرام',
    'إنستغرام منصة الترقية',
    '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".5"/>',
  ],
  [
    'https://tiktok.com/@upgrade.sa_academic',
    'تيك توك',
    'تيك توك منصة الترقية',
    '<path d="M14 3v12a5 5 0 1 1-4-4.9v3a2 2 0 1 0 1 1.9V3h3c.5 3 2 4.5 5 5v3c-2-.2-3.7-1-5-2.2"/>',
  ],
  [
    'https://youtube.com/@upgradingeducationplatform',
    'يوتيوب',
    'يوتيوب منصة الترقية',
    '<rect x="2" y="5" width="20" height="14" rx="4"/><path d="m10 9 6 3-6 3Z"/>',
  ],
  [
    'mailto:upgrade.sa.academic@gmail.com',
    'التواصل والدعم',
    'التواصل عبر البريد الإلكتروني',
    '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  ],
];

function navLinksFor(mode, activePath, extraLinks = [], flags) {
  const enabled = flags && typeof flags === 'object' ? flags : null;
  const base = mode === 'admin' ? adminNav : mode === 'teacher' ? teacherNav : publicNav;
  const seen = new Set();
  const merged = [...base, ...extraLinks].filter(([href, , flag]) => {
    if (enabled && flag && enabled[flag] === false) return false;
    if (seen.has(href)) return false;
    seen.add(href);
    return true;
  });
  return merged.map(([href, label]) => {
    const isCurrent = href === activePath || (activePath && !activePath.includes('#') && href.split('#')[0] === activePath);
    const current = isCurrent ? ' aria-current="page"' : '';
    const iconSvg = `<svg class="nafs-shell-nav-icon" viewBox="0 0 24 24" aria-hidden="true">${iconForHref(href)}</svg>`;
    return `<a href="${href}"${current}>${iconSvg}<span>${label}</span></a>`;
  }).join('');
}

export function renderShellPlatformCard() {
  const socials = platformSocials.map(([href, label, aria, svgBody]) => {
    const external = href.startsWith('http') ? ' target="_blank" rel="noopener noreferrer"' : '';
    return `<a href="${href}" aria-label="${aria}" title="${label}"${external}><svg viewBox="0 0 24 24" aria-hidden="true">${svgBody}</svg><span>${label}</span></a>`;
  }).join('');
  return `<div class="nafs-shell-footer-platform">`
    + `<a class="nafs-shell-upgrade-logo" href="https://sites.google.com/view/upgrade-ex" target="_blank" rel="noopener noreferrer" aria-label="زيارة موقع منصة الترقية الإلكترونية">`
    + `<img src="/brand/upgrade-original.png" alt="منصة الترقية الإلكترونية — Upgrade Academy" width="1790" height="878" loading="lazy" decoding="async">`
    + `</a>`
    + `<span class="nafs-shell-platform-label">منصة الترقية الإلكترونية</span>`
    + `<a class="nafs-shell-platform-title" href="https://sites.google.com/view/upgrade-ex" target="_blank" rel="noopener noreferrer">نرتقي بالتعلّم، معًا.</a>`
    + `<p>تابع الجديد، وتواصل معنا عبر حسابات المنصة.</p>`
    + `<div class="nafs-shell-socials" aria-label="حسابات منصة الترقية الإلكترونية">${socials}</div>`
    + `</div>`;
}

export function renderShellHeader({
  active = '',
  mode = 'public',
  skipTarget = '#main-content',
  navLabel = 'التنقل الرئيسي',
  extraLinks = [],
  flags,
  trailingHtml = '',
} = {}) {
  const target = typeof skipTarget === 'string' && skipTarget.trim()
    ? (skipTarget.trim().startsWith('#') ? skipTarget.trim() : `#${skipTarget.trim()}`)
    : '#main-content';
  return `<a class="nafs-skip-link" href="${target}">انتقل إلى المحتوى</a>`
    + `<header class="nafs-shell-header">`
    + `<div class="nafs-shell-header-inner">`
    + `<a class="nafs-shell-brand" href="/" aria-label="نافس · الرئيسية">`
    + `<img src="/brand/nafs-light.svg" alt="نافس" width="42" height="44">`
    + `<span><strong>تعلّم. تدرّب. تقدّم.</strong><small>من منصة الترقية الإلكترونية</small></span>`
    + `</a>`
    + `<nav class="nafs-shell-nav" aria-label="${navLabel}">${navLinksFor(mode, active, extraLinks, flags)}${trailingHtml || ''}</nav>`
    + `</div></header>`;
}

export function renderShellFooter({ flags, includePlatformCard = true } = {}) {
  const enabled = flags && typeof flags === 'object' ? flags : {};
  const cols = footerGroups.map(group => {
    const items = group.links
      .filter(([, , flag]) => !flag || enabled[flag] !== false)
      .map(([href, label]) => `<a href="${href}">${label}</a>`)
      .join('');
    return `<div class="nafs-shell-footer-col"><p class="nafs-shell-footer-col-title">${group.title}</p>${items}</div>`;
  }).join('');
  const platformCol = includePlatformCard !== false ? renderShellPlatformCard() : '';
  const gridClass = includePlatformCard !== false ? 'nafs-shell-footer-inner has-platform-card' : 'nafs-shell-footer-inner';
  return `<footer class="nafs-shell-footer" aria-label="دليل الموقع ومنصة الترقية">`
    + `<div class="nafs-shell-footer-card">`
    + `<div class="${gridClass}">`
    + `<div class="nafs-shell-footer-brand">`
    + `<b class="nafs-shell-footer-kicker" lang="en" dir="ltr">Upgrade Nafes</b>`
    + `<a class="nafs-shell-footer-logo" href="/" aria-label="منصة نافس — العودة للرئيسية">`
    + `<img src="/brand/nafs-symbol.svg" alt="نافس" width="44" height="44">`
    + `<div><strong>منصة نافس · الترقية الإلكترونية</strong><span>كل فكرة تفهمها، خطوة تتقدّم بها.</span></div>`
    + `</a>`
    + `<p class="nafs-shell-footer-desc">مساحة تعليمية متكاملة تجمع التدريب التفاعلي، وتفسير الإجابات، وبناء الاختبارات، وتقارير المهارات.</p>`
    + `<span class="nafs-shell-footer-pill"><i aria-hidden="true"></i>للثالث والسادس الابتدائي والثالث المتوسط</span>`
    + `</div>`
    + `<nav class="nafs-shell-footer-links" aria-label="روابط المنصة">${cols}</nav>`
    + platformCol
    + `</div>`
    + `<div class="nafs-shell-footer-policy">`
    + `<p><b><bdi lang="en" dir="ltr">Upgrade Nafes</bdi> — نافس</b> مساحة تعليمية من منصة الترقية الإلكترونية، تجمع التدريب والأنشطة والموارد لمساندة الطلاب والمعلمين. نماذج تدريبية مستقلة؛ النتائج مؤشرات تعليمية وليست اختبار نافس الرسمي.</p>`
    + `</div>`
    + `<div class="nafs-shell-footer-bottom">`
    + `<div class="nafs-shell-footer-bottom-inner">`
    + `<span>تصميم وتطوير <strong>منصة الترقية الإلكترونية</strong> · ٢٠٢٦</span>`
    + `<span>نافس · تعلّم. تدرّب. تقدّم.</span>`
    + `</div>`
    + `</div>`
    + `</div>`
    + `</footer>`;
}

export function withUnifiedShell(html, options = {}) {
  let out = html;
  if (!out.includes('/nafs-ui.css')) {
    out = out.replace('</head>', '  <link rel="stylesheet" href="/nafs-ui.css?v=12">\n</head>');
  }
  if (!out.includes('/review-platform-polish.js')) {
    out = out.replace('</head>', '  <script defer src="/review-platform-polish.js?v=12"></script>\n</head>');
  }
  if (options.header && !out.includes('class="nafs-shell-header"')) {
    out = out.replace(/<body([^>]*)>/i, `<body$1>\n${renderShellHeader(options.header)}`);
  }
  if (options.footer && !out.includes('class="nafs-shell-footer"')) {
    const footerOpts = typeof options.footer === 'object' ? options.footer : { flags: options.flags };
    out = out.replace(/<\/body>/i, `${renderShellFooter(footerOpts)}\n</body>`);
  }
  return out;
}
