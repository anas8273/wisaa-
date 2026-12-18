(() => {
  'use strict';

  const THEME_KEY = 'nafs-theme-v1';
  const GRADES = { g3: 'الثالث الابتدائي', g6: 'السادس الابتدائي', g9: 'الثالث المتوسط' };
  const SUBJECTS = { math: 'الرياضيات', reading: 'القراءة', science: 'العلوم' };
  const arNum = n => Number(n || 0).toLocaleString('ar-SA');
  const formatQuestionCount = n => {
    const c = Number(n || 0);
    if (c === 1) return 'سؤال واحد';
    if (c === 2) return 'سؤالان';
    if (c >= 3 && c <= 10) return arNum(c) + ' أسئلة';
    return arNum(c) + ' سؤالًا';
  };

  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const BIDI_TOKEN_RE = /([RMS][369]-\d{2}|\d+(?:-\d+){2,})/g;
  function appendBidiText(node, text) {
    const str = String(text ?? '');
    let last = 0;
    for (const m of str.matchAll(BIDI_TOKEN_RE)) {
      if (m.index > last) node.append(document.createTextNode(str.slice(last, m.index)));
      const bdi = document.createElement('bdi');
      bdi.dir = 'ltr';
      bdi.textContent = m[0];
      node.append(bdi);
      last = m.index + m[0].length;
    }
    if (last < str.length) node.append(document.createTextNode(str.slice(last)));
    return node;
  }
  function appendArrowCta(link, label) {
    const arrow = el('span', '', '←');
    arrow.setAttribute('aria-hidden', 'true');
    link.append(document.createTextNode(label + ' '), arrow);
    return link;
  }
  /* ---------- Theme ---------- */
  function applyTheme(mode) {
    const isDark = mode === 'dark';
    document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', isDark ? '#08151c' : '#ffffff');
    try { localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light'); } catch {}
  }
  try {
    const savedTheme = localStorage.getItem(THEME_KEY);
    if (savedTheme === 'dark' || savedTheme === 'light') applyTheme(savedTheme);
  } catch {}

  document.getElementById('v2-theme-btn')?.addEventListener('click', () => {
    applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  });

  /* ---------- Confetti Micro-Animation ---------- */
  function burstConfetti() {
    const host = document.getElementById('v2-confetti');
    if (!host || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const colors = ['#52b5c3', '#4db27b', '#f5a053', '#136d78'];
    for (let i = 0; i < 18; i++) {
      const p = document.createElement('i');
      const angle = (Math.PI * 2 * i) / 18;
      const dist = 80 + Math.random() * 140;
      p.style.left = (42 + Math.random() * 16) + '%';
      p.style.background = colors[i % colors.length];
      p.style.setProperty('--dx', Math.round(Math.cos(angle) * dist) + 'px');
      p.style.setProperty('--dy', Math.round(Math.sin(angle) * dist - 40) + 'px');
      host.append(p);
      setTimeout(() => p.remove(), 950);
    }
  }

  /* ---------- Canonical journey metadata ---------- */
  let cachedQuestions = null;
  let catalogPromise = null;
  async function loadQuestions() {
    if (cachedQuestions) return cachedQuestions;
    if (!catalogPromise) {
      // The journey catalog includes every bank extension and excludes withdrawn
      // questions. This tour needs metadata only, never answer keys.
      catalogPromise = (async () => {
        const response = await fetch('/journey-catalog.json', { cache: 'no-store' });
        if (!response.ok) throw new Error('catalog_unavailable');
        const data = await response.json();
        if (!Array.isArray(data?.questions) || !data.questions.length) throw new Error('catalog_invalid');
        cachedQuestions = data.questions;
        return cachedQuestions;
      })().finally(() => { catalogPromise = null; });
    }
    return catalogPromise;
  }

  /* ---------- App State ---------- */
  const state = {
    workspace: 'student',
    grade: 'g6',
    subject: 'math',
    packetGenerated: false,
  };

  const canvas = document.getElementById('v2-canvas');
  const heading = document.getElementById('v2-heading');

  const WORKSPACE_TITLES = {
    student: 'جولة أدوات الطالب (المسار الموحّد)',
    teacher: 'استوديو المعلم الموحّد',
    school: 'مركز قيادة المدرسة وملف نافس',
    family: 'بوابة متابعة الأسرة',
  };

  function setWorkspace(ws) {
    studentRenderVersion++;
    state.workspace = WORKSPACE_TITLES[ws] ? ws : 'student';
    if (heading) heading.textContent = WORKSPACE_TITLES[state.workspace];
    for (const btn of document.querySelectorAll('[data-workspace]')) {
      const active = btn.dataset.workspace === state.workspace;
      btn.classList.toggle('is-active', active);
      if (active) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    }
    if (location.hash !== '#' + state.workspace) {
      history.replaceState(null, '', '#' + state.workspace);
    }
    render();
  }

  /* =========================================================================
   * 1. STUDENT UNIFIED HANDOFF (Single Canonical Student Journey on /)
   * ========================================================================= */
  let studentRenderVersion = 0;
  async function renderStudent() {
    const version = ++studentRenderVersion;
    const loading = el('p', 'v2-loading', 'جارٍ تحميل خريطة المهارات…');
    loading.setAttribute('role', 'status');
    canvas.replaceChildren(loading);
    let allQ;
    try {
      allQ = await loadQuestions();
    } catch {
      if (version !== studentRenderVersion || state.workspace !== 'student') return;
      const message = el('section', 'v2-card');
      message.setAttribute('role', 'alert');
      message.append(el('h2', '', 'تعذّر تحميل خريطة المهارات'), el('p', '', 'تحقق من الاتصال ثم أعد المحاولة.'));
      const retry = el('button', 'v2-btn v2-btn-primary', 'إعادة المحاولة');
      retry.type = 'button';
      retry.onclick = () => void renderStudent();
      const direct = el('a', 'v2-btn', 'افتح المهارات والدروس');
      direct.href = '/#improvement/' + state.grade + '/' + state.subject;
      message.append(retry, direct);
      canvas.replaceChildren(message);
      return;
    }
    if (version !== studentRenderVersion || state.workspace !== 'student') return;
    if (state.grade === 'g3' && state.subject === 'science') state.subject = 'math';

    const filtered = allQ.filter(q => q.grade === state.grade && q.subject === state.subject && !q.reassessment);
    const bySkill = new Map();
    for (const q of filtered) {
      const sk = q.skillId || q.skill || 'مهارات عامة';
      if (!bySkill.has(sk)) bySkill.set(sk, []);
      bySkill.get(sk).push(q);
    }
    const skills = [...bySkill.entries()];

    const hero = el('section', 'v2-hero-card');
    const hLeft = el('div');
    hLeft.append(
      el('span', 'v2-kicker', 'مسار تعلّم موحّد للطالب · ' + formatQuestionCount(filtered.length)),
      el('h2', '', 'استعرض خريطة المهارات وانتقل مباشرة إلى الدرس والتدريب'),
      el('p', '', 'ابدأ الدرس والتدريب في المسار الرئيسي، وراجع محاولاتك من «تقدّمي»: مثال محلول، نشاط تفاعلي، شرح المشتتات، وإعادة قياس مستقلة.'),
    );
    const hActions = el('div', 'v2-pills');
    const quickBtn = el('a', 'v2-btn v2-btn-primary', 'افتح المهارات والدروس (' + GRADES[state.grade] + ')');
    quickBtn.href = '/#improvement/' + state.grade + '/' + state.subject;
    const simBtn = el('a', 'v2-btn v2-btn-amber', 'افتح محاكي اختبار نافس الموحّد');
    simBtn.href = '/#practice';
    hActions.append(quickBtn, simBtn);
    hero.append(hLeft, hActions);

    const filterCard = el('section', 'v2-card');
    filterCard.style.display = 'grid';
    filterCard.style.gap = '12px';
    const gRow = el('div', 'v2-pills');
    gRow.setAttribute('role', 'group');
    gRow.setAttribute('aria-label', 'اختيار الصف الدراسي');
    for (const [k, label] of Object.entries(GRADES)) {
      const b = el('button', 'v2-pill', label);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(state.grade === k));
      b.onclick = () => { state.grade = k; if (k === 'g3' && state.subject === 'science') state.subject = 'math'; renderStudent(); };
      gRow.append(b);
    }
    const sRow = el('div', 'v2-pills');
    sRow.setAttribute('role', 'group');
    sRow.setAttribute('aria-label', 'اختيار المادة الدراسية');
    for (const [k, label] of Object.entries(SUBJECTS)) {
      const b = el('button', 'v2-pill', label);
      b.type = 'button';
      const disabled = state.grade === 'g3' && k === 'science';
      b.disabled = disabled;
      b.setAttribute('aria-pressed', String(!disabled && state.subject === k));
      if (disabled) b.title = 'العلوم غير متاحة للصف الثالث الابتدائي وفق إطار نافس ٢٠٢٦';
      b.onclick = () => { if (!disabled) { state.subject = k; renderStudent(); } };
      sRow.append(b);
    }
    filterCard.append(gRow, sRow);

    const pathWrap = el('section');
    const pathHead = el('h3', '', 'خريطة مهارات المسار (' + arNum(skills.length) + ' مهارة متصلة بالمسار الرئيسي)');
    pathHead.style.margin = '0 0 12px';
    const grid = el('div', 'v2-path-grid');
    skills.forEach(([, qs], idx) => {
      const skillName = qs[0]?.skill || 'مهارات عامة';
      const anchorId = qs[0]?.baseQuestionId || qs[0]?.referenceQuestionId || qs[0]?.id || '';
      const targetHref = anchorId
        ? `/#improvement/${state.grade}/${state.subject}/${anchorId}`
        : `/#improvement/${state.grade}/${state.subject}`;
      const card = el('a', 'v2-skill-node');
      card.href = targetHref;
      card.style.textDecoration = 'none';
      const top = el('div', 'v2-skill-top');
      top.append(
        el('span', 'v2-skill-step', arNum(idx + 1)),
        el('span', 'v2-skill-badge', formatQuestionCount(qs.length)),
      );
      const h3 = el('h3');
      appendBidiText(h3, skillName);
      card.append(top, h3, el('span', '', 'افتح درس المهارة'));
      grid.append(card);
    });
    pathWrap.append(pathHead, grid);

    canvas.replaceChildren(hero, filterCard, pathWrap);
  }

  /* =========================================================================
   * 2. TEACHER SAAS STUDIO (Interactive Demo Sandbox + 1-Click Packet)
   * ========================================================================= */
  function renderTeacher() {
    const hero = el('section', 'v2-hero-card');
    const hLeft = el('div');
    hLeft.append(
      el('span', 'v2-kicker', 'استوديو المعلم الموحّد · مثال توضيحي افتراضي (ليس بيانات فصل فعلية)'),
      el('h2', '', 'من الاختبار إلى الخطة العلاجية في ضغطة واحدة'),
      el('p', '', 'معاينة توضيحية ببيانات افتراضية تشرح كيف يحوّل استوديو المعلم نتائج الفصل إلى ٣ مستويات وحزمة أوراق علاجية وإثرائية. بيانات طلابك الحقيقية تُدار في لوحة المعلم.'),
    );
    const hActions = el('div', 'v2-pills');
    const openCreate = el('a', 'v2-btn v2-btn-primary', 'إنشاء اختبار A4 الآن');
    openCreate.href = '/create-test';
    const openClass = el('a', 'v2-btn', 'دخول لوحة المعلم');
    openClass.href = '/classroom';
    hActions.append(openCreate, openClass);
    hero.append(hLeft, hActions);

    const kpis = el('section', 'v2-kpi-row');
    const kpiData = [
      ['نموذج توضيحي افتراضي', '٢٨ طالبًا', 'مثال افتراضي · ليس بيانات حقيقية'],
      ['مثال متوسط إتقان', '٦٨٪', 'محاكاة توضيحية لتصنيف المهارات'],
      ['بنك الأسئلة', 'البنك الموحّد', 'خريطة المهارات متصلة بالفهرس الحالي'],
      ['الموارد الجاهزة A4', 'مكتبة النماذج', 'اطّلع على الموارد المتاحة في المكتبة'],
    ];
    for (const [label, val, sub] of kpiData) {
      const k = el('div', 'v2-kpi');
      k.append(el('small', '', label), el('strong', '', val), el('span', '', sub));
      kpis.append(k);
    }

    const sandbox = el('section', 'v2-card');
    sandbox.style.display = 'grid';
    sandbox.style.gap = '16px';
    const sbHead = el('div', 'v2-arena-head');
    sbHead.append(
      el('h3', '', 'التوزيع التلقائي للطلاب حسب الإتقان (معاينة تفاعلية لمزايا باقة المعلم)'),
    );
    const genBtn = el('button', 'v2-btn v2-btn-amber', state.packetGenerated ? 'إعادة عرض المثال التوضيحي' : 'اعرض مثال حزمة تدخل (بيانات افتراضية)');
    genBtn.type = 'button';
    genBtn.onclick = () => {
      state.packetGenerated = true;
      burstConfetti();
      renderTeacher();
    };
    sbHead.append(genBtn);

    const tiers = el('div', 'v2-split');
    const tierSpecs = [
      ['المتعثرون (< ٥٥٪)', '٧ طلاب', 'is-red', 'مهارة الفجوة: الكسور المتكافئة والمقارنة — يُقترح ورقة علاجية بـ ٥ أسئلة متدرجة وشرح المشتتات.'],
      ['المتوسطون (٥٥٪ – ٧٩٪)', '١٣ طالبًا', 'is-amber', 'يحتاجون تثبيت مهارة المساحة والمحيط عبر جولة تدريب موجّه لمدة ١٠ دقائق.'],
      ['المتقنون (≥ ٨٠٪)', '٨ طلاب', 'is-green', 'جاهزون لنشاط إثرائي مركّب ومسائل استدلالية متعددة الخطوات.'],
    ];
    for (const [title, count, cls, desc] of tierSpecs) {
      const col = el('div', 'v2-tier-col');
      const h = el('h4');
      h.append(document.createTextNode(title), el('span', 'v2-chip ' + cls, count));
      col.append(h, el('p', '', desc));
      tiers.append(col);
    }
    sandbox.append(sbHead, tiers);

    if (state.packetGenerated) {
      const pkt = el('div', 'v2-packet-preview');
      pkt.append(el('h4', '', 'مثال توضيحي للحزمة — لم يُنشأ تكليف أو ملف ولم تُرسل رسالة'));
      const summaryText = [
        '١) المجموعة العلاجية (٧ طلاب): ورقة «الكسور المتكافئة» — ٥ أسئلة متدرجة مع مراجعة سبب خطأ كل خيار (١٥ دقيقة).',
        '٢) المجموعة الإثرائية (٨ طلاب): مهمة استدلالية مركّبة في الكسور والنسب متعددة الخطوات.',
        '٣) رسالة جاهزة لولي الأمر: «السلام عليكم ولي أمر الطالب الكريم، أتمّ ابنكم تدريب الرياضيات لهذا الأسبوع؛ نوصي بتخصيص ١٠ دقائق لمراجعة مهارة الكسور عبر منصة نافس.»',
      ].join('\n');
      pkt.append(el('pre', '', summaryText));
      const pActions = el('div', 'v2-pills');
      const openPlan = el('a', 'v2-btn v2-btn-primary v2-btn-sm', 'إعداد خطة أسبوعين فعلية');
      openPlan.href = '/school-plan';
      const subCta = el('a', 'v2-btn v2-btn-sm', 'فتح لوحة المعلم الفعلية');
      subCta.href = '/classroom';
      pActions.append(openPlan, subCta);
      pkt.append(pActions);
      sandbox.append(pkt);
    }

    const tools = el('section', 'v2-pipeline');
    const toolItems = [
      ['١', 'منشئ الاختبارات A4', 'جهّز ورقة اختبار وورقة تظليل ومفتاح إجابة خلال دقيقة.', '/create-test', 'افتح المنشئ'],
      ['٢', 'مكتبة المعلم الموحّدة', '٧٧ موردًا (تدريب، اختبارات، نماذج مدرسية) بتنسيق A4 موحّد.', '/#library', 'افتح المكتبة'],
      ['٣', 'بنك المعلم', 'أضف أسئلتك وجداولك ومعادلاتك الخاصة لتكليفات طلابك.', '/teacher-bank', 'افتح البنك'],
      ['٤', 'التكليفات ورموز QR', 'أنشئ رابطًا ورمز QR للطلاب مع رصد تلقائي للنتائج.', '/classroom', 'افتح لوحة المعلم'],
    ];
    for (const [num, title, desc, href, cta] of toolItems) {
      const c = el('article', 'v2-stage-card');
      c.append(el('span', 'v2-stage-num', num), el('h3', '', title), el('p', '', desc));
      const a = appendArrowCta(el('a', 'v2-btn v2-btn-sm'), cta);
      a.href = href;
      c.append(a);
      tools.append(c);
    }

    canvas.replaceChildren(hero, kpis, sandbox, tools);
  }

  /* =========================================================================
   * 3. SCHOOL COMMAND CENTER (4-Stage Connected Pipeline)
   * ========================================================================= */
  function renderSchool() {
    const hero = el('section', 'v2-hero-card');
    const hLeft = el('div');
    hLeft.append(
      el('span', 'v2-kicker', 'مركز قيادة المدرسة · دورة عمل مترابطة'),
      el('h2', '', 'من بطاقة نافس الرسمية إلى ملف الـ ١٤ قسمًا المطبوع'),
      el('p', '', 'أربع مراحل متصلة في مسار واحد: حلّل بطاقة الأداء الرسمية، تابع فجوات الصفوف، اصنع خطة أسبوعين، ورحّلها مباشرة إلى ملف نافس المدرسي الموحّد A4.'),
    );
    const hActions = el('div', 'v2-pills');
    const pfBtn = el('a', 'v2-btn v2-btn-primary', 'افتح ملف نافس المدرسي (١٤ قسمًا)');
    pfBtn.href = '/school-readiness#school-portfolio';
    const cardBtn = el('a', 'v2-btn v2-btn-amber', 'حلّل بطاقة نافس الرسمية PDF');
    cardBtn.href = '/school-plan#card-review';
    hActions.append(pfBtn, cardBtn);
    hero.append(hLeft, hActions);

    const kpis = el('section', 'v2-kpi-row');
    for (const [label, val, sub] of [
      ['أقسام ملف نافس الموثّقة', '١٤ قسمًا', 'جاهز للتحرير والطباعة A4'],
      ['قياس الأثر الصفي', 'قبل ← بعد', 'من التسليمات الفعلية للمدرسة'],
      ['حماية خصوصية الطلاب', '≥ ٥ طلاب', 'حجب تلقائي لأي عينة أصغر'],
      ['توافق الإطار الوطني', '٢٠٢٦', 'صفوف ٣ و٦ و٩ بدقة كاملة'],
    ]) {
      const k = el('div', 'v2-kpi');
      k.append(el('small', '', label), el('strong', '', val), el('span', '', sub));
      kpis.append(k);
    }

    const pipeline = el('section', 'v2-pipeline');
    for (const [num, title, desc, href, cta] of [
      ['١', 'تحليل بطاقة نافس الرسمية', 'ارفع بطاقة المدرسة PDF من منصة تميّز لاستخراج المؤشرات وتحديد أولويات التحسين.', '/school-plan#card-review', 'ابدأ التحليل'],
      ['٢', 'مؤشر الجاهزية والمهام', 'وزّع مهام التحسين على معلمي المدرسة وتابع الأثر الرقمي قبل وبعد التنفيذ.', '/school-readiness', 'افتح الجاهزية'],
      ['٣', 'خطة التدخل لأسبوعين', 'حوّل أي مهارة إلى خطة علاجية أو إثرائية بجدول جلسات واضح مع الطباعة وتصدير A4 HTML وCSV وTXT.', '/school-plan', 'جهّز الخطة'],
      ['٤', 'ملف نافس المدرسي (١٤ قسمًا)', 'استورد خطة الأسبوعين مباشرة، حرّر الأقسام الـ ١٤، واطبع الكتاب المدرسي الكامل A4.', '/school-readiness#school-portfolio', 'افتح الملف'],
    ]) {
      const c = el('article', 'v2-stage-card');
      c.append(el('span', 'v2-stage-num', num), el('h3', '', title), el('p', '', desc));
      const a = appendArrowCta(el('a', 'v2-btn v2-btn-primary v2-btn-sm'), cta);
      a.href = href;
      c.append(a);
      pipeline.append(c);
    }

    canvas.replaceChildren(hero, kpis, pipeline);
  }

  /* =========================================================================
   * 4. FAMILY PORTAL & SUPPORT HUB
   * ========================================================================= */
  function renderFamily() {
    const hero = el('section', 'v2-hero-card');
    const hLeft = el('div');
    hLeft.append(
      el('span', 'v2-kicker', 'بوابة متابعة الأسرة · خصوصية كاملة للطالب'),
      el('h2', '', 'متابعة منزلية هادئة لتكليفات الطالب ومهاراته'),
      el('p', '', 'افتح رابط الدعوة المرسل من المعلم لمتابعة تسليمات آخر ٧ أيام والمهارات التي تحتاج مراجعة منزلية ميسّرة.'),
    );
    const hActions = el('div', 'v2-pills');
    const subA = el('a', 'v2-btn v2-btn-primary', 'فتح بوابة متابعة الأسرة');
    subA.href = '/family';
    const actA = el('a', 'v2-btn', 'المصادر والنماذج الرسمية');
    actA.href = '/learning-sources';
    hActions.append(subA, actA);
    hero.append(hLeft, hActions);

    const grid = el('section', 'v2-split');
    const famCard = el('article', 'v2-card');
    famCard.style.display = 'grid';
    famCard.style.gap = '12px';
    famCard.append(
      el('span', 'v2-kicker', 'معاينة بوابة ولي الأمر'),
      el('h3', '', 'ماذا يرى ولي الأمر في بوابة الأسرة؟'),
      el('p', '', 'ملخص أسبوعي هادئ لآخر ٧ أيام: عدد التكليفات المسلّمة، المهارات المتقنة، والمهارة المقترحة للمراجعة المنزلية (١٠ دقائق يوميًا) دون كشف بيانات أي طالب آخر.'),
    );
    const famBtn = appendArrowCta(el('a', 'v2-btn v2-btn-primary'), 'افتح بوابة متابعة الأسرة');
    famBtn.href = '/family';
    famCard.append(famBtn);

    const waCard = el('article', 'v2-card');
    waCard.style.display = 'grid';
    waCard.style.gap = '12px';
    waCard.append(
      el('span', 'v2-kicker', 'الدعم والقنوات الرسمية'),
      el('h3', '', 'التواصل مع فريق منصة الترقية الإلكترونية'),
      el('p', '', 'للاستفسارات التربوية والفنية أو تفعيل حسابات المدارس والمعلمين، تواصل معنا مباشرة عبر البريد الرسمي أو تيليجرام المنصة.'),
    );
    const waBtn = el('a', 'v2-btn v2-btn-amber', 'مراسلة الدعم الرسمي عبر البريد');
    waBtn.href = 'mailto:upgrade.sa.academic@gmail.com';
    waCard.append(waBtn);

    grid.append(famCard, waCard);
    canvas.replaceChildren(hero, grid);
  }

  function render() {
    if (state.workspace === 'student') void renderStudent();
    else if (state.workspace === 'teacher') renderTeacher();
    else if (state.workspace === 'school') renderSchool();
    else renderFamily();
  }

  for (const btn of document.querySelectorAll('[data-workspace]')) {
    btn.addEventListener('click', () => setWorkspace(btn.dataset.workspace));
  }

  window.addEventListener('hashchange', () => {
    const nextHash = (location.hash || '').replace(/^#/, '');
    if (WORKSPACE_TITLES[nextHash] && nextHash !== state.workspace) {
      setWorkspace(nextHash);
    }
  });

  const initialHash = (location.hash || '').replace(/^#/, '');
  setWorkspace(WORKSPACE_TITLES[initialHash] ? initialHash : 'student');
})();
