// Wisa'a app-shell behaviour: drawer, Linear/Notion-grade command palette (Ctrl+K),
// keyboard shortcuts modal (?), PWA SW registration, offline pill, and shared Math/BiDi formatter.
// DOM-only rendering (textContent / createElement / createElementNS).
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  };
  const safeHref = v => (/^\/(?!\/)/.test(String(v || '')) ? String(v) : '#');
  const arNum = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
  const nQAr = n => {
    const x = Number(n) || 0, r = x % 100;
    return x === 0 ? '٠ أسئلة' : x === 1 ? 'سؤال واحد' : x === 2 ? 'سؤالان'
      : r >= 3 && r <= 10 ? arNum(x) + ' أسئلة' : r >= 11 ? arNum(x) + ' سؤالًا' : arNum(x) + ' سؤال';
  };
  const FOCUSABLE_SEL = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';
  const focusablesIn = root => Array.from(root.querySelectorAll(FOCUSABLE_SEL)).filter(n => !n.hidden && n.offsetParent !== null && !n.closest('details:not([open]) > :not(summary)'));

  const inertSaved = new Map();
  let inertOwner = null;
  function setOverlayInert(target, open, extraKeep) {
    if (!target) return;
    if (open) {
      if (inertOwner && inertOwner !== target) setOverlayInert(inertOwner, false);
      inertOwner = target;
      for (const child of Array.from(document.body.children)) {
        if (child === target || child === extraKeep || child.contains(target)) continue;
        if (/^(SCRIPT|STYLE|LINK)$/i.test(child.tagName) || child.id === 'wui-toast-stack' || child.id === 'wisaa-live-status' || child.id === 'wisaa-live-alert') continue;
        if (!inertSaved.has(child)) inertSaved.set(child, child.inert);
        child.inert = true;
      }
      document.body.classList.add('wisaa-overlay-lock');
    } else if (inertOwner === target) {
      inertSaved.forEach((was, node) => { try { node.inert = was; } catch {} });
      inertSaved.clear();
      inertOwner = null;
      document.body.classList.remove('wisaa-overlay-lock');
    }
  }
  function trapTab(container, e) {
    if (e.key !== 'Tab') return;
    const list = focusablesIn(container);
    if (!list.length) { e.preventDefault(); container.focus?.(); return; }
    const first = list[0], last = list[list.length - 1];
    if (e.shiftKey) {
      if (document.activeElement === first || !container.contains(document.activeElement)) { e.preventDefault(); last.focus(); }
    } else if (document.activeElement === last || !container.contains(document.activeElement)) {
      e.preventDefault(); first.focus();
    }
  }
  function isRealFocusTarget(el) {
    return Boolean(el && el !== document.body && el !== document.documentElement && el.isConnected && typeof el.focus === 'function');
  }

  // Global Arabic ARIA live announcer for save/error status updates
  window.WisaaAnnounce = function (msg, assertive) {
    const node = $(assertive ? 'wisaa-live-alert' : 'wisaa-live-status');
    const text = String(msg || '').trim();
    if (!node || !text) return;
    node.textContent = '';
    requestAnimationFrame(() => { node.textContent = text; });
  };
  document.querySelector('.wisaa-skip-link')?.addEventListener('click', () => {
    const main = $('wisaa-main');
    if (main) { main.setAttribute('tabindex', '-1'); main.focus({preventScroll: true}); }
  });

  // ---------- Drawer (role="dialog", inert backdrop, focus trap & restoration) ----------
  const drawer = $('wisaa-drawer'), backdrop = $('wisaa-drawer-backdrop'), drawerBtn = $('wisaa-drawer-btn');
  const drawerTriggers = Array.from(document.querySelectorAll('#wisaa-drawer-btn, [data-open-drawer]'));
  const drawerAccountBar = $('wisaa-drawer-account-bar');
  const sidebarAccountBar = $('wisaa-account-bar');
  let lastFocus = null;
  let ownerChecked = false;
  function revealOwnerLinks(isOwner) {
    document.querySelectorAll('[data-owner-only]').forEach(a => { a.hidden = !isOwner; });
  }
  function checkOwnerOnce() {
    if (ownerChecked || !document.querySelector('[data-owner-only]')) return;
    ownerChecked = true;
    fetch('/api/wisaa/me?probe=1', {credentials: 'same-origin'})
      .then(r => (r.ok ? r.json() : null))
      .then(d => { revealOwnerLinks(Boolean(d && (d.platformAdmin || d.isOwner || d.isPlatformAdmin || d.role === 'platform_admin'))); })
      .catch(() => {});
  }
  function syncDrawerAuthState() {
    const signedIn = Boolean(drawerAccountBar?.querySelector('.wisaa-acct-user') || sidebarAccountBar?.querySelector('.wisaa-acct-user'));
    if (signedIn) checkOwnerOnce();
    else revealOwnerLinks(false);
    if (!drawer || !drawerAccountBar) return;
    const hydrated = signedIn || Boolean(drawerAccountBar.querySelector('.wisaa-acct-guest'));
    drawer.classList.toggle('is-signed-in', signedIn);
    const acctNav = drawer.querySelector('.wisaa-drawer-account-nav');
    if (acctNav) acctNav.hidden = hydrated;
  }
  if (typeof MutationObserver === 'function') {
    const obs = new MutationObserver(syncDrawerAuthState);
    if (drawerAccountBar) obs.observe(drawerAccountBar, {childList: true, subtree: true});
    if (sidebarAccountBar) obs.observe(sidebarAccountBar, {childList: true, subtree: true});
    syncDrawerAuthState();
  }
  function afterPaint(fn) {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(fn, 0));
    else setTimeout(fn, 0);
  }
  function openDrawer(triggerEl) {
    if (!drawer) return;
    lastFocus = isRealFocusTarget(triggerEl) ? triggerEl : (isRealFocusTarget(document.activeElement) ? document.activeElement : drawerBtn);
    drawer.hidden = false; if (backdrop) backdrop.hidden = false;
    drawerTriggers.forEach(b => b.setAttribute('aria-expanded', 'true'));
    afterPaint(() => {
      if (drawer.hidden) return;
      syncDrawerAuthState();
      setOverlayInert(drawer, true, backdrop);
      const first = $('wisaa-drawer-close') || drawer.querySelector('a[href], button:not([disabled])') || drawer;
      first.focus({preventScroll: true});
    });
  }
  function closeDrawer() {
    if (!drawer || drawer.hidden) return;
    drawer.hidden = true; if (backdrop) backdrop.hidden = true;
    drawerTriggers.forEach(b => b.setAttribute('aria-expanded', 'false'));
    afterPaint(() => {
      if (!drawer.hidden) return;
      setOverlayInert(drawer, false);
      const target = isRealFocusTarget(lastFocus) ? lastFocus : drawerBtn;
      target?.focus?.({preventScroll: true});
    });
  }
  drawerTriggers.forEach(b => b.addEventListener('click', e => openDrawer(e.currentTarget)));
  $('wisaa-drawer-close')?.addEventListener('click', closeDrawer);
  backdrop?.addEventListener('click', closeDrawer);
  drawer?.addEventListener('keydown', e => { if (!drawer.hidden) trapTab(drawer, e); });
  document.addEventListener('focusin', e => {
    if (drawer && !drawer.hidden && !drawer.contains(e.target)) (focusablesIn(drawer)[0] || drawer).focus({preventScroll: true});
  });

  // ---------- Progressive Shell Clarity: Explicit Labels, Unified Library IA & WCAG Announcements ----------
  function enhanceShellClarity() {
    // 1. Give Account CTA & AI Assistant explicit visible Arabic labels without causing header wrap
    const acctBtn = document.querySelector('.wisaa-account-btn');
    if (acctBtn && !acctBtn.querySelector('.wisaa-acct-lbl')) {
      const signed = Boolean(document.querySelector('.wisaa-acct-user'));
      const label = el('span', 'wisaa-acct-lbl');
      if (signed) {
        label.textContent = 'حسابي';
      } else {
        label.append(document.createTextNode('دخول'), el('span', 'wisaa-acct-full', ' المعلم'));
      }
      acctBtn.append(label);
      acctBtn.setAttribute('aria-label', signed ? 'حسابي' : 'دخول المعلم');
    }
    const aiFab = $('wisaa-ai-fab');
    if (aiFab) {
      let sp = aiFab.querySelector('span');
      if (!sp) {
        sp = el('span', 'wisaa-ai-lbl', 'المساعد');
        aiFab.append(sp);
      } else if (!sp.textContent.trim() || sp.textContent.trim().length > 14) {
        sp.textContent = 'المساعد';
      }
      sp.classList.add('wisaa-ai-lbl');
      aiFab.setAttribute('aria-label', 'مساعد وِساع');
    }
    // 2. Unify library labels with zero duplicate sidebar items:
    //    /wisaa/browse -> «مكتبة النماذج» | /wisaa/library & /wisaa/my -> «اختباراتي» | /wisaa/teacher-tools#lib-card (sidebar/drawer) -> «مساحة المعلم»
    const rewriteLinkLabel = (a, nextText) => {
      const span = a.querySelector('span:not(.wisaa-badge):not(.wisaa-pill-count)') || Array.from(a.childNodes).find(n => n.nodeType === 3 && n.textContent.trim());
      if (span) {
        if (span.nodeType === 3) span.textContent = ' ' + nextText;
        else span.textContent = nextText;
      }
    };
    document.querySelectorAll('.wisaa-app-top a, .wisaa-sidebar a, .wisaa-drawer a, .wisaa-bnav a, .wisaa-cmd-nav a').forEach(a => {
      const href = a.getAttribute('href') || '';
      const txt = (a.textContent || '').replace(/\s+/g, ' ').trim();
      const inSidebarOrDrawer = Boolean(a.closest('.wisaa-sidebar, .wisaa-drawer'));
      if (href === '/wisaa/browse' && /المكتبة|مكتبة المنهج|المناهج وقياس|تصفّح/.test(txt)) {
        rewriteLinkLabel(a, 'مكتبة النماذج');
      } else if (href === '/wisaa/teacher-tools#lib-card' && inSidebarOrDrawer) {
        rewriteLinkLabel(a, 'مساحة المعلم');
      } else if ((href === '/wisaa/library' || href === '/wisaa/my' || href === '/wisaa/teacher-tools#lib-card') && /المكتبة|مكتبتي|مكتبة المعلم|سجل التدريب|أعمالي/.test(txt)) {
        rewriteLinkLabel(a, 'اختباراتي');
      } else if (href === '/wisaa/archive' && /مكتبتي والتجميعات|الأرشيف/.test(txt)) {
        rewriteLinkLabel(a, 'التجميعات والملخصات');
      }
    });
    if (location.pathname === '/wisaa/library' || location.pathname === '/wisaa/my') {
      const h1 = document.querySelector('main h1');
      if (h1 && /مكتبتي/.test(h1.textContent || '')) {
        h1.textContent = h1.textContent.replace(/مكتبتي/g, 'اختباراتي');
      }
      document.querySelectorAll('.wisaa-crumb').forEach(c => {
        if (/مكتبتي/.test(c.textContent || '')) c.textContent = 'اختباراتي';
      });
    }
    // 3. Ensure every student/workspace tab has an accessible Arabic label
    document.querySelectorAll('[role="tablist"] [role="tab"]').forEach((tab, idx) => {
      const lbl = (tab.textContent || '').trim();
      if (!lbl && !tab.getAttribute('aria-label')) {
        const fallback = tab.dataset.tabTarget === 'qiyas' ? 'قياس والقدرات' : tab.dataset.tabTarget === 'lab' ? 'مختبر الكلمات' : 'مسار ' + (idx + 1);
        tab.setAttribute('aria-label', fallback);
        tab.append(el('span', '', fallback));
      }
    });
    // 4. Announce theme changes into #wisaa-live-status (WCAG 2.2 AA status message)
    if (typeof MutationObserver === 'function' && !document.documentElement.dataset.wisaaThemeObs) {
      document.documentElement.dataset.wisaaThemeObs = '1';
      let lastTheme = document.documentElement.getAttribute('data-theme') || '';
      const themeObs = new MutationObserver(() => {
        const nextTheme = document.documentElement.getAttribute('data-theme') || '';
        if (nextTheme && nextTheme !== lastTheme) {
          lastTheme = nextTheme;
          window.WisaaAnnounce?.(nextTheme === 'dark' ? 'تم تفعيل المظهر الداكن' : 'تم تفعيل المظهر الفاتح');
        }
      });
      themeObs.observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']});
    }
    // 5. Family quick-review picker (Blind Card E: 0-code instant review link builder)
    const famGrade = $('fam-quick-grade'), famSubj = $('fam-quick-subj'), famGo = $('fam-quick-go');
    if (famGrade && famSubj && famGo) {
      const syncFamHref = () => {
        const gRaw = String(famGrade.value || '6');
        const sRaw = String(famSubj.value || 'رياضيات');
        const g = encodeURIComponent(gRaw);
        const s = encodeURIComponent(sRaw);
        if (gRaw === '6') {
          const unitKey = sRaw === 'علوم' ? 'six-1' : (sRaw === 'لغتي' || sRaw === 'قراءة' ? 'six-2' : 'six-0');
          famGo.href = '/wisaa/archive#mode=practice&grade=6&term=0&unit=' + unitKey + '&subject=' + s;
        } else {
          famGo.href = '/wisaa/archive#mode=practice&grade=' + g + '&subject=' + s;
        }
      };
      famGrade.addEventListener('change', syncFamHref);
      famSubj.addEventListener('change', syncFamHref);
      syncFamHref();
    }
  }
  enhanceShellClarity();

  // ---------- Recently Visited Pages (shared key: wisaa_recent_pages, max 5) ----------
  const RECENT_KEY = 'wisaa_recent_pages';
  function readRecentPages() {
    try {
      const raw = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      if (!Array.isArray(raw)) return [];
      return raw
        .map(it => ({
          href: safeHref(it?.href || it?.path || ''),
          title: String(it?.title || '').trim(),
          at: Number(it?.at || 0),
        }))
        .filter(it => it.href.startsWith('/wisaa/') && it.title)
        .slice(0, 5);
    } catch { return []; }
  }
  function recordCurrentPage() {
    try {
      const path = location.pathname;
      const pageKey = document.body?.dataset?.wisaaPage || '';
      if (!path.startsWith('/wisaa/') || path === '/wisaa/login' || path === '/wisaa/create/print' || pageKey === 'not-found') return;
      const cleanTitle = String(document.title || '').replace(/\s*[—–-]\s*وِساع\s*$/, '').trim();
      if (!cleanTitle) return;
      const list = readRecentPages().filter(it => it.href !== path);
      list.unshift({href: path, title: cleanTitle, at: Date.now()});
      localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 5)));
    } catch {}
  }
  recordCurrentPage();

  // ---------- Display Preferences Helper (for Command Palette Quick Actions) ----------
  function saveReadingPrefs() {
    const doc = document.documentElement;
    try {
      localStorage.setItem('wisaa_reading', JSON.stringify({
        size: doc.getAttribute('data-reading-size'),
        spacing: doc.getAttribute('data-reading-spacing'),
        calm: doc.getAttribute('data-reading-calm'),
      }));
    } catch {}
  }
  function toggleReadingCalm() {
    const doc = document.documentElement;
    const on = !doc.hasAttribute('data-reading-calm');
    if (on) doc.setAttribute('data-reading-calm', 'true');
    else doc.removeAttribute('data-reading-calm');
    saveReadingPrefs();
    window.WisaaUI?.toast(on ? 'تم تفعيل العرض الهادئ' : 'تم إيقاف العرض الهادئ', 'info');
  }
  function toggleReadingLargeFont() {
    const doc = document.documentElement;
    const on = doc.getAttribute('data-reading-size') !== 'lg';
    if (on) doc.setAttribute('data-reading-size', 'lg');
    else doc.removeAttribute('data-reading-size');
    saveReadingPrefs();
    window.WisaaUI?.toast(on ? 'تم تفعيل الخط الكبير' : 'تمت العودة إلى الخط القياسي', 'info');
  }

  // ---------- Keyboard Shortcuts Modal (?) ----------
  const isMac = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');
  function openShortcutsModal() {
    const shortcuts = [
      [isMac ? '⌘K' : 'Ctrl+K', 'فتح البحث السريع ولوحة الأوامر'],
      ['/', 'فتح البحث السريع مباشرة'],
      ['↑ / ↓', 'التنقل بين نتائج البحث والأوامر'],
      ['Enter', 'فتح النتيجة أو تنفيذ الأمر المحدد'],
      ['Esc', 'إغلاق النوافذ والقوائم الجانبية'],
      ['?', 'عرض دليل اختصارات لوحة المفاتيح'],
      ['١ – ٤', 'اختيار الإجابة (أ – د) أثناء التدريب'],
      ['F / H', 'تمييز السؤال أو إظهار التلميح في التدريب'],
      ['→ / ←', 'الانتقال للسؤال السابق أو التالي'],
    ];
    const grid = el('div', 'wcmd-shortcuts-grid');
    for (const [keyText, descText] of shortcuts) {
      const row = el('div', 'wcmd-shortcut-row');
      const kbd = el('kbd', 'wisaa-kbd wcmd-shortcut-kbd', keyText);
      kbd.dir = 'ltr';
      const desc = el('span', 'wcmd-shortcut-desc', descText);
      row.append(desc, kbd);
      grid.append(row);
    }
    if (window.WisaaUI?.alert) {
      window.WisaaUI.alert('تنقّل بسرعة عبر أدوات ومسارات وِساع باستخدام لوحة المفاتيح:', {
        title: 'اختصارات لوحة المفاتيح',
        okLabel: 'إغلاق',
        wide: true,
        content: grid,
      });
    }
  }

  // ---------- Linear/Notion-Grade Command Palette ----------
  const dlg = $('wisaa-gsearch'), input = $('wisaa-gsearch-input'), results = $('wisaa-gsearch-results');
  const normCmd = s => String(s || '').toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/[ىئئی]/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ک/g, 'ك')
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

  const QUICK_ACTIONS = [
    {id: 'create', title: 'إنشاء اختبار جديد', sub: 'معالج الورقة السعودية: توليد ٤ أنواع ومحرر منظّم و٤ ترتيبات', href: '/wisaa/create', badge: 'إنشاء', kw: 'انشاء اختبار نموذج ورقة عمل واجب a4 word'},
    {id: 'browse-lib', title: 'مكتبة النماذج', sub: 'نماذج عامة مراجعة حسب الصف والمادة ومسارات قياس ونافس', href: '/wisaa/browse', badge: 'مكتبة النماذج', kw: 'مكتبة النماذج نماذج جاهزة منهج صفوف مواد تصفح'},
    {id: 'my-exams', title: 'اختباراتي', sub: 'مسوداتك واختباراتك المحفوظة وتجميعاتك الشخصية', href: '/wisaa/teacher-tools#lib-card', badge: 'اختباراتي', kw: 'اختباراتي مكتبتي اعمالي المحفوظة مسوداتي'},
    {id: 'archive', title: 'التجميعات والملخصات', sub: 'أرشيف الاختبارات المركزية والملخصات الدراسية والتدريب', href: '/wisaa/archive', badge: 'تجميعات', kw: 'تجميعات ارشيف ملخصات مركزي نافس فترية نهائية'},
    {id: 'blueprint', title: 'جدول المواصفات', sub: 'حساب الأوزان النسبية وتوزيع بلوم وتصدير Word و PDF', href: '/wisaa/blueprint', badge: 'تخطيط', kw: 'جدول المواصفات بلوم اوزان حصص'},
    {id: 'live', title: 'جلسة صفية حية', sub: 'إطلاق جلسة تفاعلية للطلاب وشاشة عرض السبورة', href: '/wisaa/live/host', badge: 'مباشر', kw: 'جلسة صفية حية مباشرة سبورة بطاقات'},
    {id: 'grading', title: 'تصحيح OMR', sub: 'تصوير أوراق التظليل حتى ٦٠ خانة ودمج المقالي', href: '/wisaa/grading', badge: 'تصحيح', kw: 'تصحيح تظليل omr كاميرا ورقة اجابة'},
    {id: 'analytics', title: 'تحليل كشف نور والخطط والشهادات', sub: 'تحليل نور وForms وبناء الخطط العلاجية وإصدار الشهادات', href: '/wisaa/analytics', badge: 'تحليل', kw: 'نور كشف نور خطة علاجية دعم شهادات شهادة تكريم شكر تقدير'},
    {id: 'nafes', title: 'مسار نافس التدريبي', sub: 'تدريبات نافس في الرياضيات والعلوم والقراءة', href: '/wisaa/category/nafes', badge: 'نافس', kw: 'نافس تدريبات نافس وطنية ثالث سادس ثالث متوسط'},
    {id: 'qiyas', title: 'اختبارات قياس والقدرات والتحصيلي', sub: 'القدرات الكمي واللفظي والتحصيلي وSTEP والرخصة المهنية', href: '/wisaa/category/qiyas', badge: 'قياس', kw: 'قياس قدرات تحصيلي step ستيب رخصة مهنية موهبة'},
    {id: 'school', title: 'القيادة المدرسية وحزمة تميّز', sub: 'لوحة نافس للمدرسة وتصدير حزمة شواهد تميّز Word', href: '/wisaa/school', badge: 'مدرسة', kw: 'تميز تقويم ذاتي مدرسة مدير حوكمة شواهد'},
    {id: 'reports', title: 'التقارير والشواهد الموثّقة', sub: 'إعداد تقارير الأنشطة والمبادرات والاعتماد المدرسي', href: '/wisaa/reports', badge: 'تقرير', kw: 'تقرير تقارير شواهد توثيق اعتماد'},
    {id: 'initiatives', title: 'المبادرات التفاعلية', sub: 'لغز المخطوطة الضائعة ومحاكاة ترشيد المياه بالصوت', href: '/wisaa/initiatives', badge: 'مبادرة', kw: 'مبادرة مبادرات تفاعلية لغز مخطوطة مياه ترشيد'},
    {id: 'wordlab', title: 'مختبر الكلمات الإنجليزية', sub: 'الحروف والأصوات والبطاقات التفاعلية و١٦ وحدة', href: '/wisaa/language-lab', badge: 'مختبر', kw: 'مختبر الكلمات انجليزي انقليزي english حروف اصوات مفردات'},
    {id: 'student', title: 'مساحة الطالب', sub: 'التدريب التفاعلي ومختبر الكلمات ومسارات قياس ونافس', href: '/wisaa/student', badge: 'طالب', kw: 'مساحة الطالب تدريب يومي نافس قياس'},
    {
      id: 'theme', title: 'تبديل المظهر الفاتح / الداكن', sub: 'التبديل الفوري بين المظهر الفاتح والداكن والتلقائي',
      badge: 'مظهر', kw: 'تبديل الفاتح الداكن المظهر theme dark light',
      action() {
        window.WisaaTheme?.cycle?.();
        const mode = window.WisaaTheme?.mode?.();
        const lbl = window.WisaaTheme?.labels?.[mode] || '';
        if (lbl) window.WisaaUI?.toast('المظهر الحالي: ' + lbl, 'info');
      },
    },
    {id: 'calm', title: 'عرض هادئ', sub: 'تقليل الحركة وتخفيف التباين البصري لقراءة مريحة', badge: 'قراءة', kw: 'عرض هادئ قراءة مريحة calm', action: toggleReadingCalm},
    {id: 'large-font', title: 'خط كبير', sub: 'تكبير حجم الخط في جميع صفحات القراءة والأسئلة', badge: 'قراءة', kw: 'خط كبير تكبير الخط font', action: toggleReadingLargeFont},
    {id: 'shortcuts', title: 'اختصارات لوحة المفاتيح', sub: 'عرض جميع اختصارات التنقل والبحث والتدريب', badge: '?', kw: 'اختصارات لوحة المفاتيح مساعدة shortcuts', action: openShortcutsModal},
  ];

  let seq = 0, timer = null, selectableItems = [], selectedIdx = -1, lastQueried = '';

  function setSelected(idx, skipScroll) {
    if (!selectableItems.length) { selectedIdx = -1; return; }
    const next = ((idx % selectableItems.length) + selectableItems.length) % selectableItems.length;
    selectedIdx = next;
    selectableItems.forEach((node, i) => {
      const on = i === next;
      node.classList.toggle('is-selected', on);
      node.setAttribute('aria-selected', on ? 'true' : 'false');
      if (on && !skipScroll) node.scrollIntoView({block: 'nearest'});
    });
  }

  function registerSelectable(node, onActivate) {
    const idx = selectableItems.length;
    selectableItems.push(node);
    node.setAttribute('role', 'option');
    node.setAttribute('aria-selected', 'false');
    node.addEventListener('pointerenter', () => setSelected(idx));
    if (onActivate) {
      node.addEventListener('click', e => {
        e.preventDefault();
        closeSearch();
        onActivate();
      });
    } else {
      node.addEventListener('click', () => closeSearch());
    }
    return node;
  }

  function buildItemRow(titleText, subText, badgeText, opts = {}) {
    const isBtn = typeof opts.action === 'function';
    const node = el(isBtn ? 'button' : 'a', 'wisaa-gsearch-item wcmd-item');
    if (isBtn) node.type = 'button';
    else node.href = safeHref(opts.href);
    const box = el('span', 'wcmd-item-main');
    box.append(el('strong', '', titleText));
    if (subText) box.append(el('small', '', subText));
    node.append(box);
    if (badgeText) node.append(el('span', 'wcmd-badge', badgeText));
    return registerSelectable(node, isBtn ? opts.action : null);
  }

  function renderIdlePalette() {
    if (!results) return;
    lastQueried = '';
    selectableItems = [];
    selectedIdx = -1;
    const nodes = [];

    const recent = readRecentPages().filter(it => it.href !== location.pathname);
    if (recent.length) {
      nodes.push(el('p', 'wisaa-gsearch-group wcmd-group', 'تمت زيارتها مؤخرًا'));
      for (const r of recent) {
        nodes.push(buildItemRow(r.title, r.href, 'مؤخرًا', {href: r.href}));
      }
    }

    nodes.push(el('p', 'wisaa-gsearch-group wcmd-group', 'إجراءات سريعة'));
    for (const act of QUICK_ACTIONS) {
      nodes.push(buildItemRow(act.title, act.sub, act.badge, {href: act.href, action: act.action}));
    }

    results.replaceChildren(...nodes);
    setSelected(0, true);
  }

  function renderLoadingShimmer() {
    if (!results) return;
    selectableItems = [];
    selectedIdx = -1;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < 3; i++) {
      const sk = el('div', 'wcmd-shimmer');
      sk.setAttribute('aria-hidden', 'true');
      frag.append(sk);
    }
    results.replaceChildren(frag);
  }

  function openSearch() {
    if (!dlg) return;
    lastFocus = isRealFocusTarget(document.activeElement) ? document.activeElement : $('wisaa-search-btn');
    dlg.hidden = false;
    afterPaint(() => {
      if (dlg.hidden) return;
      input?.focus({preventScroll: true});
      setOverlayInert(dlg, true);
      const curVal = (input?.value || '').replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '').trim();
      if (!curVal || (curVal.length < 2 && !/^[1-9\u0661-\u0669\u06F1-\u06F9]$/.test(curVal))) renderIdlePalette();
      input?.select?.();
    });
  }
  function closeSearch() {
    if (!dlg || dlg.hidden) return;
    dlg.hidden = true;
    afterPaint(() => {
      if (!dlg.hidden) return;
      setOverlayInert(dlg, false);
      const target = isRealFocusTarget(lastFocus) ? lastFocus : $('wisaa-search-btn');
      target?.focus?.({preventScroll: true});
    });
  }
  $('wisaa-search-btn')?.addEventListener('click', openSearch);
  $('wisaa-gsearch-close')?.addEventListener('click', closeSearch);
  dlg?.addEventListener('click', e => { if (e.target === dlg) closeSearch(); });
  document.querySelectorAll('[data-gsearch]').forEach(c => c.addEventListener('click', () => {
    if (!input) return;
    input.value = c.dataset.gsearch || '';
    input.focus();
    run();
  }));
  document.querySelectorAll('[data-open-search]').forEach(c => c.addEventListener('click', openSearch));

  async function run() {
    const q = (input?.value || '').replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '').trim();
    const my = ++seq;
    if (!results) return;
    const isGradeDigit = /^[1-9\u0661-\u0669\u06F1-\u06F9]$/.test(q);
    if (!q || (q.length < 2 && !isGradeDigit)) { renderIdlePalette(); return; }
    renderLoadingShimmer();

    const [models, tools] = await Promise.all([
      fetch('/api/wisaa/catalog/search?q=' + encodeURIComponent(q), {credentials: 'same-origin'}).then(r => (r.ok ? r.json() : {results: []})).catch(() => ({results: []})),
      fetch('/api/wisaa/search', {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({query: q})}).then(r => (r.ok ? r.json() : {results: []})).catch(() => ({results: []})),
    ]);
    if (my !== seq) return;

    selectableItems = [];
    selectedIdx = -1;
    const nodes = [];
    const qNorm = normCmd(q);
    const qTokens = qNorm.split(' ').filter(Boolean);

    const dym = models.didYouMean || tools.didYouMean || null;
    if (dym) {
      const sugBtn = el('button', 'wisaa-chip wisaa-chip--accent', 'هل تقصد: ' + dym + '؟');
      sugBtn.type = 'button';
      sugBtn.addEventListener('click', () => { if (input) { input.value = dym; run(); } });
      const sugRow = el('div', 'wisaa-gsearch-try');
      sugRow.append(sugBtn);
      nodes.push(sugRow);
    }

    const matchedActions = QUICK_ACTIONS.filter(a => {
      const hay = normCmd(a.title + ' ' + a.sub + ' ' + a.kw);
      return qTokens.length && qTokens.every(t => hay.includes(t));
    }).slice(0, 4);
    if (matchedActions.length) {
      nodes.push(el('p', 'wisaa-gsearch-group wcmd-group', 'إجراءات سريعة'));
      for (const act of matchedActions) {
        nodes.push(buildItemRow(act.title, act.sub, act.badge, {href: act.href, action: act.action}));
      }
    }

    const mList = (models.results || []).slice(0, 8);
    if (mList.length) {
      const totalM = Number(models.total || mList.length);
      nodes.push(el('p', 'wisaa-gsearch-group wcmd-group', 'النماذج (' + arNum(totalM) + ')'));
      for (const m of mList) {
        const meta = [m.gradeAr, m.subjectAr, m.count ? nQAr(m.count) : ''].filter(Boolean).join(' · ');
        nodes.push(buildItemRow(m.title, meta, 'نموذج', {href: m.href}));
      }
    }

    const tList = (tools.results || []).slice(0, 5);
    if (tList.length) {
      nodes.push(el('p', 'wisaa-gsearch-group wcmd-group', 'الأدوات والمسارات'));
      for (const t of tList) {
        nodes.push(buildItemRow(t.title, t.sourceAr || '', 'أداة', {href: t.href}));
      }
    }

    const initList = (tools.initiatives || []).slice(0, 3);
    if (initList.length) {
      nodes.push(el('p', 'wisaa-gsearch-group wcmd-group', 'المبادرات التفاعلية'));
      for (const it of initList) {
        nodes.push(buildItemRow(it.title, [it.subjectAr, it.gradeAr].filter(Boolean).join(' · '), 'مبادرة', {href: it.href}));
      }
    }

    const wtList = (tools.wordTopics || []).slice(0, 3);
    if (wtList.length) {
      nodes.push(el('p', 'wisaa-gsearch-group wcmd-group', 'مختبر الكلمات'));
      for (const wt of wtList) {
        nodes.push(buildItemRow((wt.emoji ? wt.emoji + ' ' : '') + wt.title, 'مختبر الكلمات الإنجليزية', 'كلمات', {href: wt.href}));
      }
    }

    if (!nodes.length) {
      nodes.push(el('p', 'wisaa-muted', 'لا توجد نتائج مطابقة لـ «' + q + '». جرّب كلمة أخرى أو ابدأ نموذجًا جديدًا:'));
      nodes.push(buildItemRow('إنشاء اختبار جديد', 'معالج الورقة السعودية ومراجعة الأسئلة والتنسيق', 'إنشاء', {href: '/wisaa/create'}));
      nodes.push(buildItemRow('تصفّح المنهج السعودي', 'استعرض الصفوف الـ ١٢ ومسارات قياس ونافس', 'تصفح', {href: '/wisaa/browse'}));
    }
    lastQueried = q;
    results.replaceChildren(...nodes);
    if (selectableItems.length) setSelected(0);
  }

  function activateSelected() {
    const item = selectableItems[selectedIdx];
    if (!item) return false;
    item.click();
    return true;
  }

  input?.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 200); });
  $('wisaa-gsearch-form')?.addEventListener('submit', e => {
    e.preventDefault();
    const q = (input?.value || '').trim();
    if (q !== lastQueried) { clearTimeout(timer); run(); return; }
    if (!activateSelected()) run();
  });

  // Focus Trap & Arrow-Key Navigation inside Command Palette
  dlg?.addEventListener('keydown', e => {
    if (dlg.hidden) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelected(selectedIdx + 1);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelected(selectedIdx <= 0 ? selectableItems.length - 1 : selectedIdx - 1);
      return;
    }
    if (e.key === 'Enter' && document.activeElement === input) {
      const q = (input?.value || '').trim();
      if (q !== lastQueried) {
        e.preventDefault();
        clearTimeout(timer);
        run();
        return;
      }
      if (selectableItems.length && selectedIdx >= 0) {
        e.preventDefault();
        activateSelected();
        return;
      }
    }
    if (e.key === 'Tab') trapTab(dlg.querySelector('.wisaa-search-panel') || dlg, e);
  });

  document.addEventListener('keydown', e => {
    if (document.querySelector('.wui-backdrop')) return;
    if (e.key === 'Escape') {
      closeSearch();
      closeDrawer();
      const aiD = $('wisaa-ai-drawer'), aiF = $('wisaa-ai-fab');
      if (aiD && !aiD.hidden) {
        aiD.hidden = true;
        aiF?.setAttribute('aria-expanded', 'false');
        if (aiF && !aiF.hidden) aiF.focus({preventScroll: true});
      }
      return;
    }
    const activeEl = document.activeElement;
    const isField = /input|textarea|select/i.test(activeEl?.tagName || '') || Boolean(activeEl?.isContentEditable);
    const isCmdK = e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey);
    if (dlg && ((e.key === '/' && !isField) || isCmdK)) {
      e.preventDefault();
      if (dlg.hidden) openSearch(); else input?.focus();
      return;
    }
    if (e.key === '?' && !isField && !e.ctrlKey && !e.metaKey && !e.altKey && (!dlg || dlg.hidden)) {
      e.preventDefault();
      openShortcutsModal();
    }
  });

  // ---------- PWA Service Worker Registration & Offline Indicator Pill ----------
  function initOfflinePill() {
    let wasOffline = false;
    function syncOnlineState() {
      const offline = navigator.onLine === false;
      let pill = $('wui-offline-pill');
      if (offline) {
        wasOffline = true;
        if (!pill) {
          pill = el('div', 'wui-offline-pill');
          pill.id = 'wui-offline-pill';
          pill.setAttribute('dir', 'rtl');
          pill.setAttribute('role', 'status');
          pill.setAttribute('aria-live', 'polite');
          const dot = el('span', 'wui-offline-dot');
          dot.setAttribute('aria-hidden', 'true');
          pill.append(dot, el('span', '', 'أنت غير متصل — مسوداتك محفوظة محليًا'));
          (document.body || document.documentElement).append(pill);
        }
        pill.hidden = false;
      } else {
        if (pill) pill.remove();
        if (wasOffline) {
          wasOffline = false;
          window.WisaaUI?.toast('عاد الاتصال بالإنترنت', 'ok');
        }
      }
    }
    window.addEventListener('offline', syncOnlineState);
    window.addEventListener('online', syncOnlineState);
    if (navigator.onLine === false) syncOnlineState();
  }
  function registerWisaaSw() {
    if (!('serviceWorker' in navigator)) return;
    if (document.querySelector('[data-private-review]')) return;
    if (String(location.search || '').includes('nosw=1')) return;
    if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;
    const doReg = () => {
      navigator.serviceWorker.register('/wisaa/sw.js', {scope: '/wisaa/'}).catch(() => {});
    };
    if (document.readyState === 'complete') doReg();
    else window.addEventListener('load', doReg, {once: true});
  }
  function activateDeferredCss() {
    document.querySelectorAll('link[data-wisaa-async-css]').forEach(link => {
      if (link.media !== 'all') link.media = 'all';
    });
  }
  function prewarmOverlays() {
    if (drawer) drawer.classList.add('is-prewarmed');
    if (backdrop) backdrop.classList.add('is-prewarmed');
    if (dlg) dlg.classList.add('is-prewarmed');
  }
  window.WisaaActivateDeferredCss = activateDeferredCss;
  const deferIdle = typeof requestIdleCallback === 'function' ? fn => requestIdleCallback(fn, {timeout: 1500}) : fn => setTimeout(fn, 0);
  deferIdle(activateDeferredCss);
  deferIdle(initOfflinePill);
  deferIdle(registerWisaaSw);
  if (document.readyState === 'complete') deferIdle(prewarmOverlays);
  else window.addEventListener('load', () => deferIdle(prewarmOverlays), {once: true});

  // ---------- Shared pure-DOM Math/BiDi formatter (single regex source injected from doc-math-qr.mjs) ----------
  const MS = window.__WISAA_MATH_SPEC__ || {};
  const HAS_FRAC_RE = MS.hf ? new RegExp(MS.hf) : /$^/;
  const AR_ALG_OP_PRE = MS.op ? new RegExp(MS.op) : /$^/;
  const AR_ALG_VAR_PRE = MS.vp ? new RegExp(MS.vp) : /$^/;
  const AR_ALG_POST = MS.po ? new RegExp(MS.po) : /$^/;
  const AR_INDIC_RUN_RE = MS.ar ? new RegExp(MS.ar, 'g') : /[\u0660-\u0669]+/g;
  const MATH_RE = MS.m ? new RegExp(MS.m, 'g') : null;
  const FRAC_PARTS_RE = MS.f ? new RegExp(MS.f, 'g') : null;
  function hasMatrix(s) {
    return /\[\s*\[[^\]]+\]\s*(?:,\s*\[[^\]]+\]\s*)+\]/.test(String(s || ''));
  }
  function hasTallMath(s) {
    const t = String(s || '');
    return hasMatrix(t) || HAS_FRAC_RE.test(t);
  }
  function appendMathInner(target, text) {
    const str = String(text ?? '');
    if (!/[\u0660-\u0669]/.test(str)) { target.append(document.createTextNode(str)); return; }
    AR_INDIC_RUN_RE.lastIndex = 0;
    let last = 0, m;
    while ((m = AR_INDIC_RUN_RE.exec(str)) !== null) {
      if (m.index > last) target.append(document.createTextNode(str.slice(last, m.index)));
      const an = el('span', 'w-an', m[0]); an.dir = 'ltr'; target.append(an);
      last = m.index + m[0].length;
    }
    if (last < str.length) target.append(document.createTextNode(str.slice(last)));
  }
  function appendFractionExpr(parent, expr) {
    const wrap = el('bdi', 'w-math w-fexpr w-math-expr');
    wrap.dir = 'ltr';
    if (!FRAC_PARTS_RE) { appendMathInner(wrap, expr); parent.append(wrap); return; }
    FRAC_PARTS_RE.lastIndex = 0;
    let last = 0, m;
    while ((m = FRAC_PARTS_RE.exec(expr)) !== null) {
      if (m.index > last) { const op = el('span', 'w-op'); appendMathInner(op, expr.slice(last, m.index)); wrap.append(op); }
      const frac = el('span', 'w-frac'), num = el('span', 'w-num'), den = el('span', 'w-den');
      appendMathInner(num, (m[1] ?? m[3] ?? m[5] ?? m[7]).trim());
      appendMathInner(den, (m[2] ?? m[4] ?? m[6] ?? m[8]).trim());
      frac.append(num, den);
      wrap.append(frac);
      last = m.index + m[0].length;
    }
    if (last < expr.length) { const op = el('span', 'w-op'); appendMathInner(op, expr.slice(last)); wrap.append(op); }
    parent.append(wrap);
  }
  function appendMathNodes(parent, text, ltrPara) {
    const s = String(text ?? '');
    if (!s) return;
    if (!MATH_RE || (ltrPara && !hasTallMath(s))) { parent.append(document.createTextNode(s)); return; }
    MATH_RE.lastIndex = 0;
    let last = 0, m;
    while ((m = MATH_RE.exec(s)) !== null) {
      let raw = m[0];
      const pre = s.slice(0, m.index);
      if (!m[1] && !m[2] && !m[3] && !m[5] && !m[6]) {
        if (AR_ALG_OP_PRE.test(pre)) continue;
        if (AR_ALG_VAR_PRE.test(pre) && /^[±−\-<>≤≥]/.test(raw)) continue;
        if (!m[4] && AR_ALG_POST.test(s.slice(m.index + raw.length))) continue;
      }
      if (m.index > last) parent.append(document.createTextNode(s.slice(last, m.index)));
      let trailing = '';
      if (!m[1] && !m[2] && !m[3] && raw.endsWith('.') && !raw.endsWith('..')) { raw = raw.slice(0, -1); trailing = '.'; }
      if (m[1] || m[2]) {
        const u = el('span', 'w-ltr', raw); u.dir = 'ltr'; parent.append(u);
      } else if (m[3]) {
        const idx = raw.indexOf('['), lhs = raw.slice(0, idx).trim();
        const mm = /^\[\s*(\[[^\[\]]+\](?:\s*,\s*\[[^\[\]]+\])+)\s*\]$/.exec(raw.slice(idx).trim());
        const rows = [];
        if (mm) { const rRe = /\[([^\[\]]+)\]/g; let rm; while ((rm = rRe.exec(mm[1])) !== null) rows.push(rm[1].split(',').map(c => c.trim())); }
        if (rows.length >= 2 && rows[0].length >= 2) {
          const mw = el('bdi', 'w-math w-mat-wrap'); mw.dir = 'ltr';
          if (lhs) mw.append(el('span', 'w-mat-lhs', lhs + ' '));
          const mat = el('span', 'w-mat'), grid = el('span', 'w-mat-grid');
          grid.style.setProperty('--mc', String(rows[0].length));
          rows.forEach(r => r.forEach(c => { const mc = el('span', 'w-mat-c'); appendMathInner(mc, c); grid.append(mc); }));
          mat.append(grid); mw.append(mat); parent.append(mw);
        } else { const mf = el('bdi', 'w-math'); mf.dir = 'ltr'; appendMathInner(mf, raw); parent.append(mf); }
      } else if (m[5] || (HAS_FRAC_RE.test(raw) && !/https?:/.test(raw))) {
        appendFractionExpr(parent, raw);
      } else {
        const ms = el('bdi', 'w-math'); ms.dir = 'ltr'; appendMathInner(ms, raw); parent.append(ms);
      }
      if (trailing) parent.append(document.createTextNode(trailing));
      last = m.index + m[0].length;
    }
    if (last < s.length) parent.append(document.createTextNode(s.slice(last)));
  }
  window.WisaaMath = { appendMathNodes, hasTallMath, hasMatrix };
})();
