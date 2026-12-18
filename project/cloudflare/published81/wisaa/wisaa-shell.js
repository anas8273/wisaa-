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
  const FOCUSABLE_SEL = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
  const focusablesIn = root => Array.from(root.querySelectorAll(FOCUSABLE_SEL)).filter(n => !n.hidden && n.offsetParent !== null);

  // ---------- Drawer ----------
  const drawer = $('wisaa-drawer'), backdrop = $('wisaa-drawer-backdrop'), drawerBtn = $('wisaa-drawer-btn');
  const drawerAccountBar = $('wisaa-drawer-account-bar');
  let lastFocus = null;
  function syncDrawerAuthState() {
    if (!drawer || !drawerAccountBar) return;
    const signedIn = Boolean(drawerAccountBar.querySelector('.wisaa-acct-user'));
    const hydrated = signedIn || Boolean(drawerAccountBar.querySelector('.wisaa-acct-guest'));
    drawer.classList.toggle('is-signed-in', signedIn);
    const acctNav = drawer.querySelector('.wisaa-drawer-account-nav');
    if (acctNav) acctNav.hidden = hydrated;
  }
  if (drawerAccountBar && typeof MutationObserver === 'function') {
    new MutationObserver(syncDrawerAuthState).observe(drawerAccountBar, {childList: true, subtree: true});
    syncDrawerAuthState();
  }
  function openDrawer() {
    if (!drawer) return;
    syncDrawerAuthState();
    lastFocus = document.activeElement;
    drawer.hidden = false; if (backdrop) backdrop.hidden = false;
    drawerBtn?.setAttribute('aria-expanded', 'true');
    drawer.querySelector('a, button')?.focus();
  }
  function closeDrawer() {
    if (!drawer || drawer.hidden) return;
    drawer.hidden = true; if (backdrop) backdrop.hidden = true;
    drawerBtn?.setAttribute('aria-expanded', 'false');
    lastFocus?.focus?.();
  }
  drawerBtn?.addEventListener('click', openDrawer);
  document.querySelectorAll('[data-open-drawer]').forEach(b => b.addEventListener('click', openDrawer));
  $('wisaa-drawer-close')?.addEventListener('click', closeDrawer);
  backdrop?.addEventListener('click', closeDrawer);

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
    {id: 'create', title: 'إنشاء اختبار جديد', sub: 'معالج الورقة السعودية بـ ٢٥ نوع سؤال و٤ نماذج', href: '/wisaa/create', badge: 'إنشاء', kw: 'انشاء اختبار نموذج ورقة عمل واجب a4 word'},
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

  function setSelected(idx) {
    if (!selectableItems.length) { selectedIdx = -1; return; }
    const next = ((idx % selectableItems.length) + selectableItems.length) % selectableItems.length;
    selectedIdx = next;
    selectableItems.forEach((node, i) => {
      const on = i === next;
      node.classList.toggle('is-selected', on);
      node.setAttribute('aria-selected', on ? 'true' : 'false');
      if (on) node.scrollIntoView({block: 'nearest'});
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
    setSelected(0);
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
    lastFocus = document.activeElement;
    dlg.hidden = false;
    const curVal = (input?.value || '').replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '').trim();
    if (!curVal || (curVal.length < 2 && !/^[1-9\u0661-\u0669\u06F1-\u06F9]$/.test(curVal))) renderIdlePalette();
    input?.focus();
    setTimeout(() => { if (!dlg.hidden) { input?.focus(); input?.select?.(); } }, 30);
  }
  function closeSearch() {
    if (!dlg || dlg.hidden) return;
    dlg.hidden = true;
    lastFocus?.focus?.();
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
      nodes.push(buildItemRow('إنشاء اختبار جديد', 'معالج الورقة السعودية بـ ٢٥ نوع سؤال', 'إنشاء', {href: '/wisaa/create'}));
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
    if (e.key === 'Tab') {
      const panel = dlg.querySelector('.wisaa-search-panel') || dlg;
      const list = focusablesIn(panel);
      if (!list.length) return;
      const first = list[0], last = list[list.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === first || !panel.contains(document.activeElement)) {
          e.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last || !panel.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
    }
  });

  document.addEventListener('keydown', e => {
    if (document.querySelector('.wui-backdrop')) return;
    if (e.key === 'Escape') { closeSearch(); closeDrawer(); return; }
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
  initOfflinePill();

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
  registerWisaaSw();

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
