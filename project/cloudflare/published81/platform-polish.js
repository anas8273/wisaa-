(() => {
  'use strict';
  if (typeof window === 'undefined' || window.NafsPlatformPolish) return;
  window.NafsPlatformPolish = { version: '2026.11.23-v8.0' };
  if (typeof document === 'undefined') return;

  const GRADES = { g3: 'الثالث الابتدائي', g6: 'السادس الابتدائي', g9: 'الثالث المتوسط' };
  const SHORT_GRADES = { g3: '٣ ابتدائي', g6: '٦ ابتدائي', g9: '٣ متوسط' };
  const SUBJECTS = { math: 'الرياضيات', reading: 'القراءة', science: 'العلوم' };
  const OPTION_LETTERS = ['أ', 'ب', 'ج', 'د'];
  const THEME_KEY = 'nafs-theme-v1';
  const arNum = n => Number(n || 0).toLocaleString('ar-SA');
  const svgNS = 'http://www.w3.org/2000/svg';

  (function applySavedThemeEarly() {
    try {
      const stored = localStorage.getItem(THEME_KEY);
      if (stored === 'dark' || stored === 'light') {
        document.documentElement.dataset.theme = stored;
      }
    } catch { /* storage unavailable */ }
  })();

  function makeSvg(paths, viewBox = '0 0 24 24') {
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', viewBox);
    svg.setAttribute('aria-hidden', 'true');
    for (const d of paths) {
      const p = document.createElementNS(svgNS, 'path');
      p.setAttribute('d', d);
      svg.append(p);
    }
    return svg;
  }

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  const BIDI_TOKEN_RE = /([RMS][369]-\d{2}|\d+(?:-\d+){2,}|https?:\/\/\S+|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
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

  const ICONS = {
    check: ['M5 12l4 4L19 6'],
    star: ['M12 2.8l2.8 5.8 6.4.9-4.6 4.5 1.1 6.3L12 17.3l-5.7 3 1.1-6.3-4.6-4.5 6.4-.9Z'],
    spark: ['M12 2l2.5 6.5L21 11l-6.5 2.5L12 20l-2.5-6.5L3 11l6.5-2.5Z'],
    bulb: ['M9 18h6', 'M10 22h4', 'M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2Z'],
    book: ['M12 5c-4-3-8-2-10-1v15c4-2 7-1 10 1 3-2 6-3 10-1V4c-4-2-7-1-10 1v15'],
    test: ['M9 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2h-3', 'M9 2h6v4H9z', 'M8 13l2 2 5-5'],
    chart: ['M4 3v18h17', 'M8 16v-4', 'M13 16V8', 'M18 16V5'],
    game: ['M6 7h12a3 3 0 0 1 3 3l1 7a3 3 0 0 1-5 2l-3-3h-4l-3 3a3 3 0 0 1-5-2l1-7a3 3 0 0 1 3-3Z', 'M6 10v5', 'M3.5 12.5h5'],
    play: ['M4 4h16v16H4z', 'M10 8l6 4-6 4Z'],
    print: ['M6 8V3h12v5', 'M6 18H4a2 2 0 0 1-2-2v-5a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v5a2 2 0 0 1-2 2h-2', 'M6 14h12v7H6z'],
    calendar: ['M3 5h18v16H3z', 'M16 3v4', 'M8 3v4', 'M3 11h18'],
    school: ['M3 10l9-6 9 6', 'M5 10v9h14v-9', 'M9 19v-5h6v5'],
    file: ['M14 2H5a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9Z', 'M14 2v7h7'],
    help: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z', 'M9.5 9a2.5 2.5 0 0 1 5 0c0 2-2.5 2-2.5 4', 'M12 17h.01'],
    clock: ['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Z', 'M12 7v5l3 2'],
    monitor: ['M3 5h18v12H3z', 'M8 21h8', 'M12 17v4'],
    student: ['M12 3L2 8l10 5 10-5-10-5Z', 'M6 10.5v5.5c0 1.8 2.7 3.2 6 3.2s6-1.4 6-3.2v-5.5'],
    family: ['M16 11a3 3 0 1 0-6 0', 'M6 20v-1a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v1', 'M19 8a2.5 2.5 0 1 0-2-4'],
    arrow: ['M19 12H5', 'M12 19l-7-7 7-7'],
    play2: ['M6 4l14 8-14 8V4z'],
    moon: ['M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z'],
    sun: ['M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z', 'M12 2v2', 'M12 20v2', 'M4.9 4.9l1.4 1.4', 'M17.7 17.7l1.4 1.4', 'M2 12h2', 'M20 12h2', 'M4.9 19.1l1.4-1.4', 'M17.7 6.3l1.4-1.4'],
  };

  const LIVE_SAMPLES = {
    math: {
      label: 'الرياضيات',
      items: [
        {
          skill: 'الهندسة والقياس · ٦ ابتدائي',
          question: 'مستطيل طوله ٨ سم وعرضه ٥ سم، فكم تبلغ مساحته؟',
          options: [
            { text: '١٣ سم²', right: false, why: '١٣ ناتج جمع الطول والعرض (٨ + ٥)، بينما المساحة تُحسب بضرب الطول في العرض.' },
            { text: '٤٠ سم²', right: true, why: 'إجابة صحيحة! مساحة المستطيل = الطول × العرض = ٨ × ٥ = ٤٠ سم².' },
            { text: '٢٦ سم²', right: false, why: '٢٦ سم هو محيط المستطيل ٢ × (٨ + ٥) بوحدة الطول الخطية، وليس مساحته.' },
            { text: '٢٠ سم²', right: false, why: '٢٠ سم² هي نصف المساحة المطلوبة (تناسب مثلثًا لا مستطيلًا كاملًا).' },
          ],
        },
        {
          skill: 'الكسور والنسب · ٦ ابتدائي',
          question: 'إذا قرأ خالد ثلاثة أرباع كتاب يتكوّن من ٤٠ صفحة، فكم صفحة قرأ؟',
          options: [
            { text: '٣٠ صفحة', right: true, why: 'إجابة صحيحة! رُبع ٤٠ يساوي ١٠ صفحات، وثلاثة أرباعها = ٣ × ١٠ = ٣٠ صفحة.' },
            { text: '٢٠ صفحة', right: false, why: '٢٠ صفحة تمثّل نصف الكتاب فقط، بينما المطلوب ثلاثة أرباعه.' },
            { text: '١٠ صفحات', right: false, why: '١٠ صفحات هي مقدار الرُبع الواحد، أي الصفحات المتبقية لا المقروءة.' },
            { text: '٣٦ صفحة', right: false, why: '٣٦ صفحة تزيد على ثلاثة أرباع الكتاب لأن ٣ × ١٠ = ٣٠ صفحة.' },
          ],
        },
      ],
    },
    reading: {
      label: 'القراءة',
      items: [
        {
          skill: 'الفهم القرائي · الاستنتاج · ٦ ابتدائي',
          question: '«تُعدّ القراءة مفتاح المعرفة وبوابة التفكير الناقد» — ما العلاقة بين القراءة والتفكير الناقد؟',
          options: [
            { text: 'القراءة تنمّي التفكير الناقد وتفتح مجالاته', right: true, why: 'إجابة صحيحة! شبّهت العبارة القراءة بالبوابة التي تقود القارئ إلى التفكير الناقد.' },
            { text: 'التفكير الناقد يغني عن القراءة', right: false, why: 'العبارة جعلت القراءة مدخلًا أساسيًا للتفكير الناقد لا بديلًا يُستغنى عنه.' },
            { text: 'لا توجد علاقة بين المفهومين', right: false, why: 'العبارة ربطت بينهما مباشرة بعلاقة تمكين وتنمية واضحة.' },
            { text: 'القراءة تعيق التفكير الناقد', right: false, why: 'العبارة تؤكد الدور الإيجابي للقراءة بوصفها بوابة للتفكير الناقد لا عائقًا له.' },
          ],
        },
        {
          skill: 'تحديد الفكرة الرئيسة · ٦ ابتدائي',
          question: '«يُساعد تدوين الملاحظات أثناء المذاكرة على تثبيت المعلومات وتسهيل مراجعتها قبل الاختبار» — ما الفكرة الرئيسة؟',
          options: [
            { text: 'أهمية تدوين الملاحظات في تعزيز الاستيعاب والمراجعة', right: true, why: 'إجابة صحيحة! الفكرة الرئيسة تجمع بين التثبيت وتسهيل المراجعة بفضل تدوين الملاحظات.' },
            { text: 'الاختبارات تتطلب حفظ الكتب كاملة', right: false, why: 'لم يرد في النص ذكر لحفظ الكتب، بل ركّز على مهارة تدوين الملاحظات.' },
            { text: 'المذاكرة الجماعية أفضل من الفردية', right: false, why: 'النص لم يقارن بين المذاكرة الجماعية والفردية.' },
            { text: 'المراجعة قبل الاختبار غير ضرورية', right: false, why: 'النص أوضح أن تدوين الملاحظات يسهّل المراجعة قبل الاختبار ولا يلغيها.' },
          ],
        },
      ],
    },
    science: {
      label: 'العلوم',
      items: [
        {
          skill: 'علوم الحياة · ٦ ابتدائي',
          question: 'أيُّ الأجزاء التالية في الخلية النباتية مسؤول عن صنع الغذاء بعملية البناء الضوئي؟',
          options: [
            { text: 'النواة', right: false, why: 'النواة تنظّم أنشطة الخلية وتحمل المادة الوراثية، لكنها لا تقوم بالبناء الضوئي.' },
            { text: 'البلاستيدات الخضراء', right: true, why: 'إجابة صحيحة! تحتوي البلاستيدات الخضراء على الكلوروفيل الذي يمتص الضوء لصنع الغذاء.' },
            { text: 'الجدار الخلوي', right: false, why: 'الجدار الخلوي يمنح الخلية النباتية الدعامة والحماية والشكل الثابت، ولا يصنع الغذاء.' },
            { text: 'الفجوة العصارية', right: false, why: 'الفجوة العصارية تخزّن الماء والغذاء والفضلات، وليست موقع البناء الضوئي.' },
          ],
        },
        {
          skill: 'المادة والتفاعلات · ٣ متوسط',
          question: 'أيُّ التغيّرات الآتية يُعدّ تغيّرًا كيميائيًا ينتج عنه مادة جديدة بخصائص مختلفة؟',
          options: [
            { text: 'ذوبان الملح في الماء', right: false, why: 'ذوبان الملح تغيّر فيزيائي يمكن عكسه بالتبخير دون تكوين مادة جديدة.' },
            { text: 'تجمّد الماء السائل إلى جليد', right: false, why: 'التجمّد تحوّل في حالة المادة فقط مع بقاء تركيب الماء كما هو.' },
            { text: 'احتراق قطعة من الخشب', right: true, why: 'إجابة صحيحة! الاحتراق تفاعل كيميائي يحوّل الخشب إلى رماد وغازات جديدة.' },
            { text: 'تقطيع ورقة إلى أجزاء صغيرة', right: false, why: 'تقطيع الورقة يغيّر شكلها وحجمها فقط دون تغيير تركيبها الكيميائي.' },
          ],
        },
      ],
    },
  };

  let cockpitSyncSubject = null;

  function riyadhDayKey(ms) {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Riyadh',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date(ms));
    } catch {
      return new Date(ms).toISOString().slice(0, 10);
    }
  }

  function readLearnerStats() {
    let answered = 0, correct = 0, sessions = 0;
    const activeDays = new Set();
    try {
      const storageKey = window.nafsSession?.storageKey?.('nafs-learning-v2') || 'nafs-learning-v2:guest';
      const raw = JSON.parse(localStorage.getItem(storageKey) || 'null');
      if (raw && raw.version === 2) {
        if (raw.answers && typeof raw.answers === 'object') {
          for (const entry of Object.values(raw.answers)) {
            const rows = Array.isArray(entry)
              ? entry.filter(row => row && typeof row === 'object')
              : (entry && typeof entry === 'object' ? [entry] : []);
            if (!rows.length) continue;
            answered++;
            const last = rows[rows.length - 1];
            if (last.correct === true && last.assisted !== true) correct++;
            for (const row of rows) {
              if (Number.isFinite(row.time) && row.time > 0) activeDays.add(riyadhDayKey(row.time));
            }
          }
        }
        if (Array.isArray(raw.sessions)) {
          sessions = raw.sessions.length;
          for (const s of raw.sessions) {
            if (Number.isFinite(s?.time) && s.time > 0) activeDays.add(riyadhDayKey(s.time));
          }
        }
      }
    } catch { /* storage unavailable */ }
    let streak = 0;
    if (activeDays.size > 0) {
      const todayKey = riyadhDayKey(Date.now());
      const todayMs = Date.parse(todayKey + 'T12:00:00Z');
      const prevKey = riyadhDayKey(todayMs - 86400000);
      let cursor = activeDays.has(todayKey) ? todayMs
        : activeDays.has(prevKey) ? todayMs - 86400000 : null;
      while (cursor !== null && activeDays.has(riyadhDayKey(cursor))) { streak++; cursor -= 86400000; }
    }
    const accuracy = answered > 0 ? Math.round((correct / answered) * 100) : 0;
    const level = answered === 0 ? 'جاهز للانطلاق'
      : accuracy >= 80 && sessions >= 2 ? 'مستوى متقدّم'
        : accuracy >= 55 ? 'في مسار التقدّم' : 'بداية موفّقة';
    return { answered, correct, sessions, streak, readiness: accuracy, level };
  }

  /* ---------- 1. Live Interactive Question Simulator Cockpit ---------- */
  function buildHeroCockpit() {
    const stage = el('div', 'nx-hero-art');
    const cockpit = el('section', 'nx-cockpit');
    cockpit.setAttribute('aria-label', 'جرّب سؤال نافس تفاعلي الآن');

    const bar = el('div', 'nx-cockpit-bar');
    const badge = el('span', 'nx-cockpit-badge');
    const badgeDot = el('i');
    badgeDot.setAttribute('aria-hidden', 'true');
    badge.append(badgeDot, document.createTextNode('محاكي نافس التفاعلي'));

    const subjBar = el('div', 'nx-cockpit-subjects');
    subjBar.setAttribute('role', 'group');
    subjBar.setAttribute('aria-label', 'اختر مادة السؤال التجريبي');

    const meta = el('div', 'nx-cockpit-meta');
    const skillTag = el('span', 'nx-cockpit-skill');
    const counter = el('span', 'nx-cockpit-count');
    meta.append(skillTag, counter);

    const qEl = el('p', 'nx-cockpit-q');
    const optsWrap = el('div', 'nx-cockpit-opts');
    const whyEl = el('div', 'nx-cockpit-why');
    whyEl.setAttribute('role', 'status');
    whyEl.setAttribute('aria-live', 'polite');

    const foot = el('div', 'nx-cockpit-foot');
    const meter = el('div', 'nx-cockpit-meter');
    const meterTop = el('div', 'nx-cockpit-meter-top');
    const meterLabel = el('span', '', 'جاهزية المهارة الفورية');
    const meterVal = el('b', '', 'جاهز للتجربة');
    meterTop.append(meterLabel, meterVal);
    const track = el('div', 'nx-cockpit-track');
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-label', 'جاهزية المهارة الفورية');
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', '100');
    track.setAttribute('aria-valuenow', '0');
    const trackFill = el('i');
    trackFill.setAttribute('aria-hidden', 'true');
    trackFill.style.width = '24%';
    track.append(trackFill);
    meter.append(meterTop, track);

    const nextBtn = el('button', 'nx-cockpit-next', 'سؤال آخر ↻');
    nextBtn.type = 'button';
    foot.append(meter, nextBtn);

    let activeSubj = 'math';
    let qIndex = 0;
    const answeredMap = new Map();
    const subjBtns = [];
    let currentOptBtns = [];

    function updateMeter() {
      const tried = answeredMap.size;
      if (tried === 0) {
        meterVal.textContent = 'جرّب الحل الآن';
        trackFill.style.width = '24%';
        track.setAttribute('aria-valuenow', '0');
        return;
      }
      let rightCount = 0;
      for (const rec of answeredMap.values()) {
        if (rec.right) rightCount++;
      }
      const pct = Math.round((rightCount / tried) * 100);
      meterVal.textContent = `${arNum(pct)}٪ · ${arNum(rightCount)} من ${arNum(tried)}`;
      trackFill.style.width = `${Math.max(18, pct)}%`;
      track.setAttribute('aria-valuenow', String(pct));
    }

    function applyChoiceUI(item, chosenIdx) {
      currentOptBtns.forEach((btn, optIdx) => {
        const opt = item.options[optIdx];
        btn.classList.remove('is-right', 'is-wrong');
        btn.querySelector('.nx-opt-state')?.remove();
        let stateText = '';
        if (chosenIdx !== null) {
          if (optIdx === chosenIdx) {
            btn.classList.add(opt.right ? 'is-right' : 'is-wrong');
            stateText = opt.right ? '✓ صحيح' : '✕ راجع الشرح';
          } else if (opt.right) {
            btn.classList.add('is-right');
            stateText = '✓ الصحيح';
          }
        }
        btn.setAttribute('aria-pressed', String(chosenIdx === optIdx));
        if (stateText) btn.append(el('span', 'nx-opt-state', stateText));
      });

      whyEl.className = 'nx-cockpit-why';
      if (chosenIdx === null) {
        whyEl.textContent = 'اضغط على الإجابة الصحيحة لترى التفسير الفوري لكل خيار ومؤشر جاهزيتك.';
      } else {
        const picked = item.options[chosenIdx];
        whyEl.classList.add(picked.right ? 'is-right' : 'is-wrong');
        whyEl.textContent = picked.why;
      }
    }

    function render(subj, idx = 0) {
      const bank = LIVE_SAMPLES[subj] || LIVE_SAMPLES.math;
      activeSubj = Object.hasOwn(LIVE_SAMPLES, subj) ? subj : 'math';
      qIndex = ((idx % bank.items.length) + bank.items.length) % bank.items.length;
      const item = bank.items[qIndex];
      const qKey = `${activeSubj}:${qIndex}`;
      const existing = answeredMap.get(qKey);

      for (const b of subjBtns) {
        b.setAttribute('aria-pressed', String(b.dataset.subj === activeSubj));
      }
      skillTag.textContent = item.skill;
      counter.textContent = `سؤال ${arNum(qIndex + 1)} من ${arNum(bank.items.length)}`;
      qEl.textContent = item.question;

      optsWrap.replaceChildren();
      currentOptBtns = item.options.map((opt, optIdx) => {
        const btn = el('button', 'nx-cockpit-opt');
        btn.type = 'button';
        btn.setAttribute('aria-pressed', 'false');
        const keyBadge = el('span', 'nx-opt-key', OPTION_LETTERS[optIdx] || '•');
        const txt = el('span', '', opt.text);
        btn.append(keyBadge, txt);
        btn.addEventListener('click', () => {
          if (!answeredMap.has(qKey)) {
            answeredMap.set(qKey, { chosenIdx: optIdx, right: Boolean(opt.right) });
            updateMeter();
          }
          applyChoiceUI(item, optIdx);
        });
        optsWrap.append(btn);
        return btn;
      });

      applyChoiceUI(item, existing ? existing.chosenIdx : null);
    }

    for (const [key, spec] of Object.entries(LIVE_SAMPLES)) {
      const b = el('button', 'nx-cockpit-subj', spec.label);
      b.type = 'button';
      b.dataset.subj = key;
      b.setAttribute('aria-pressed', String(key === 'math'));
      b.addEventListener('click', () => render(key, 0));
      subjBtns.push(b);
      subjBar.append(b);
    }

    nextBtn.addEventListener('click', () => {
      const bank = LIVE_SAMPLES[activeSubj];
      if (qIndex + 1 < bank.items.length) {
        render(activeSubj, qIndex + 1);
      } else {
        const keys = Object.keys(LIVE_SAMPLES);
        const nextKey = keys[(keys.indexOf(activeSubj) + 1) % keys.length];
        render(nextKey, 0);
      }
    });

    cockpitSyncSubject = subj => {
      if (Object.hasOwn(LIVE_SAMPLES, subj) && subj !== activeSubj) {
        render(subj, 0);
      }
    };

    bar.append(badge, subjBar);
    cockpit.append(bar, meta, qEl, optsWrap, whyEl, foot);
    stage.append(cockpit);
    updateMeter();
    render('math', 0);
    return stage;
  }

  /* ---------- 2. Tactile Visual Pill Pickers Synced 2-Way With <select> ---------- */
  function mountPillPickers() {
    const form = document.getElementById('nafs-quick-form');
    if (!form || form.dataset.nxPillsMounted) return;
    const selects = [
      document.getElementById('nafs-quick-grade'),
      document.getElementById('nafs-quick-subject'),
      document.getElementById('nafs-quick-count'),
    ].filter(Boolean);
    if (!selects.length) return;
    form.dataset.nxPillsMounted = 'v8';

    const bindings = [];
    for (const select of selects) {
      const label = select.closest('label');
      if (!label) continue;
      const kind = select.id === 'nafs-quick-grade' ? 'grade'
        : select.id === 'nafs-quick-subject' ? 'subject' : 'count';
      select.classList.add('nx-sr-select');
      select.tabIndex = -1;
      select.setAttribute('aria-hidden', 'true');
      if (!label.id) label.id = `nx-pill-label-${kind}`;

      const group = el('div', 'nx-pill-group');
      group.setAttribute('role', 'group');
      group.dataset.pillKind = kind;
      group.setAttribute('aria-labelledby', label.id);

      const buttons = [];
      for (const opt of [...select.options]) {
        const pillText = select.id === 'nafs-quick-grade' && SHORT_GRADES[opt.value]
          ? SHORT_GRADES[opt.value]
          : opt.textContent.trim();
        const btn = el('button', 'nx-pill', pillText);
        btn.type = 'button';
        btn.dataset.optValue = opt.value;
        btn.addEventListener('click', () => {
          if (btn.disabled) return;
          if (select.value !== opt.value) {
            select.value = opt.value;
            select.dispatchEvent(new Event('change', { bubbles: true }));
          }
          if (select.id === 'nafs-quick-grade' && opt.value === 'g3') {
            const subj = document.getElementById('nafs-quick-subject');
            if (subj && subj.value === 'science') {
              subj.value = 'math';
              subj.dispatchEvent(new Event('change', { bubbles: true }));
            }
          }
          if (select.id === 'nafs-quick-subject' && cockpitSyncSubject) {
            cockpitSyncSubject(opt.value);
          }
          syncAll();
          requestAnimationFrame(syncAll);
        });
        buttons.push(btn);
        group.append(btn);
      }
      label.after(group);
      bindings.push({ select, label, group, buttons });
    }

    function syncAll() {
      const gradeVal = document.getElementById('nafs-quick-grade')?.value;
      for (const { select, label, group, buttons } of bindings) {
        group.hidden = Boolean(label.hidden);
        for (const btn of buttons) {
          const val = btn.dataset.optValue;
          const opt = [...select.options].find(o => o.value === val);
          const isG3Science = select.id === 'nafs-quick-subject' && gradeVal === 'g3' && val === 'science';
          const disabled = Boolean(opt?.disabled || isG3Science);
          btn.disabled = disabled;
          btn.setAttribute('aria-pressed', String(!disabled && select.value === val));
          if (isG3Science) btn.title = 'العلوم غير متاحة للصف الثالث الابتدائي';
          else btn.removeAttribute('title');
        }
      }
    }

    form.addEventListener('change', ev => {
      syncAll();
      if (ev.target?.id === 'nafs-quick-subject' && cockpitSyncSubject) {
        cockpitSyncSubject(ev.target.value);
      }
    });
    const subjSelect = document.getElementById('nafs-quick-subject');
    if (subjSelect) {
      new MutationObserver(syncAll).observe(subjSelect, { attributes: true, subtree: true, childList: true });
    }
    for (const { label } of bindings) {
      new MutationObserver(syncAll).observe(label, { attributes: true, attributeFilter: ['hidden'] });
    }
    for (const evt of ['hashchange', 'nafs-navigation', 'nafs-learning-hydrated']) {
      window.addEventListener(evt, () => requestAnimationFrame(syncAll));
    }
    syncAll();
  }

  /* ---------- 3. Flagship Obsidian-Emerald Hero Enhancement ---------- */
  function enhanceHero() {
    const hero = document.querySelector('#easy-home .nafs-start-hero');
    if (!hero || hero.querySelector('.nx-hero-art')) return;
    const copy = hero.querySelector('.nafs-start-copy');

    const title = document.getElementById('nafs-start-title');
    if (title && !title.querySelector('span, .nx-grad')) {
      const text = title.textContent.trim();
      const cut = text.indexOf(' ');
      if (cut > 0) {
        title.replaceChildren(document.createTextNode(text.slice(0, cut + 1)), el('span', 'nx-grad', text.slice(cut + 1)));
      }
    }

    // Role-first switcher: the student form stays primary; other roles get one clear panel each.
    const form = document.getElementById('nafs-quick-form');
    if (form && !hero.querySelector('.nx-hero-rolebar')) {
      form.setAttribute('role', 'tabpanel');
      form.setAttribute('aria-labelledby', 'nafs-role-tab-student');
      const roleBar = el('div', 'nx-hero-rolebar');
      roleBar.setAttribute('role', 'tablist');
      roleBar.setAttribute('aria-label', 'اختر دورك للبدء المباشر');

      const rolePanel = el('div', 'nx-hero-role-panel');
      rolePanel.id = 'nafsRoleExplorerPanel';
      rolePanel.setAttribute('role', 'tabpanel');
      rolePanel.hidden = true;

      const roleDefs = [
        { id: 'student', label: 'طالب', sub: 'ابدأ التدريب' },
        { id: 'teacher', label: 'معلم', sub: 'اختبارات وتحليل فجوات' },
        { id: 'school', label: 'إدارة مدرسية', sub: 'بطاقة نافس والخطط' },
        { id: 'parent', label: 'ولي أمر', sub: 'متابعة الابن' },
      ];

      const roleCards = {
        teacher: {
          title: 'أدوات المعلم والمعلمة',
          desc: 'جهّز اختبار A4 بمفتاح إجابة منفصل، أو أرسل رابطًا ورمز QR لطلابك وتابع تحليل المهارات والخطط العلاجية من لوحة المعلم.',
          links: [
            ['إنشاء اختبار A4 الآن', '/create-test', true],
            ['لوحة المعلم والتكليفات', '/classroom', false],
            ['مكتبة المعلم والنماذج', '#library', false],
            ['بنك المعلم', '/teacher-bank', false],
          ],
        },
        school: {
          title: 'أدوات الإدارة المدرسية ومنسق نافس',
          desc: 'حلّل بطاقة نافس الرسمية، وحوّل الأولويات إلى خطة تدخل لأسبوعين، ثم وثّقها في ملف نافس المدرسي (١٤ قسمًا).',
          links: [
            ['تحليل بطاقة نافس وخطة الأسبوعين', '/school-plan#card-review', true],
            ['ملف نافس المدرسي (١٤ قسمًا)', '/school-readiness#school-portfolio', false],
            ['مؤشر جاهزية المدرسة', '/school-readiness', false],
          ],
        },
        parent: {
          title: 'متابعة ولي الأمر',
          desc: 'افتح رابط الدعوة المرسل من المعلم لمتابعة تكليفات ابنك، أو تدرّب معه مجانًا على مهارة واحدة في كل مرة.',
          links: [
            ['فتح بوابة متابعة الأسرة', '/family', true],
            ['تدرّب مع ابنك على مهارة', '#improvement', false],
            ['النماذج الرسمية لنافس', '/learning-sources', false],
          ],
        },
      };

      const roleBtns = [];
      const setHeroRole = id => {
        for (const b of roleBtns) {
          const on = b.dataset.heroRole === id;
          b.setAttribute('aria-selected', String(on));
          b.tabIndex = on ? 0 : -1;
        }
        rolePanel.setAttribute('aria-labelledby', 'nafs-role-tab-' + id);
        if (id === 'student') {
          form.hidden = false;
          rolePanel.hidden = true;
        } else {
          form.hidden = true;
          rolePanel.hidden = false;
          const spec = roleCards[id];
          rolePanel.replaceChildren(el('h3', '', spec.title), el('p', '', spec.desc));
          const acts = el('div', 'nx-hero-role-actions');
          for (const [label, href, primary] of spec.links) {
            const a = el('a', primary ? 'nx-role-cta is-primary' : 'nx-role-cta', label);
            a.href = href;
            acts.append(a);
          }
          rolePanel.append(acts);
        }
      };

      roleDefs.forEach((r, idx) => {
        const b = el('button', 'nx-hero-role-btn');
        b.type = 'button';
        b.id = 'nafs-role-tab-' + r.id;
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-controls', r.id === 'student' ? 'nafs-quick-form' : 'nafsRoleExplorerPanel');
        b.dataset.heroRole = r.id;
        b.setAttribute('aria-selected', String(idx === 0));
        b.append(el('strong', '', r.label), el('small', '', r.sub));
        b.onclick = () => setHeroRole(r.id);
        b.addEventListener('keydown', ev => {
          if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(ev.key)) return;
          ev.preventDefault();
          const dir = ev.key === 'ArrowLeft' ? 1 : -1;
          const next = ev.key === 'Home' ? 0 : ev.key === 'End' ? roleDefs.length - 1 : (idx + dir + roleDefs.length) % roleDefs.length;
          setHeroRole(roleDefs[next].id);
          roleBtns[next].focus();
        });
        roleBtns.push(b);
        roleBar.append(b);
      });

      if (copy) copy.append(roleBar); else form.before(roleBar);
      form.before(rolePanel);
      setHeroRole('student');
    }

    // Mount Live Interactive Question Cockpit in end column
    const stage = buildHeroCockpit();
    if (copy) copy.after(stage); else hero.prepend(stage);

    // Mount Tactile Visual Pill Pickers synced 2-way with #nafs-quick-form
    mountPillPickers();

    // The role switcher already reaches teacher/school/family tools; drop the duplicate shortcut row.
    const foot = el('div', 'nx-hero-foot');
    hero.querySelector('.review-home-paths')?.remove();
    const trust = el('ul', 'nx-trust');
    trust.setAttribute('aria-label', 'مزايا سريعة');
    for (const t of ['الصفوف ٣ و٦ و٩', 'شرح فوري للحل وتعليل الخيارات المراجعة', 'طباعة A4 مجانية']) {
      const li = el('li');
      li.append(makeSvg(ICONS.check), document.createTextNode(t));
      trust.append(li);
    }
    foot.append(trust);
    hero.append(foot);
  }

  function syncThemeUI(mode) {
    const isDark = mode === 'dark';
    document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', isDark ? '#0c1f27' : '#ffffff');

    // Keep header brand emblem razor-sharp in both themes (nafs-light has dark text)
    for (const img of document.querySelectorAll('.site-header .brand > img, .nafs-shell-brand img, .easy-top .easy-brand img, header.site img')) {
      const src = img.getAttribute('src') || '';
      if (isDark && /nafs-light\.svg/i.test(src)) img.src = '/brand/nafs-symbol.svg';
      else if (!isDark && /nafs-symbol\.svg/i.test(src)) img.src = '/brand/nafs-light.svg';
    }

    for (const btn of document.querySelectorAll('.nafs-theme-toggle')) {
      btn.setAttribute('aria-pressed', String(isDark));
      btn.setAttribute('aria-label', 'الوضع الداكن');
      btn.title = isDark ? 'إيقاف الوضع الداكن' : 'تفعيل الوضع الداكن';
      btn.replaceChildren(
        makeSvg(isDark ? ICONS.sun : ICONS.moon),
        el('span', '', isDark ? 'فاتح' : 'داكن'),
      );
    }
  }

  function initTheme() {
    let saved = 'light';
    try {
      const stored = localStorage.getItem(THEME_KEY);
      if (stored === 'dark' || stored === 'light') saved = stored;
    } catch { /* storage unavailable */ }

    function setTheme(next) {
      const mode = next === 'dark' ? 'dark' : 'light';
      try { localStorage.setItem(THEME_KEY, mode); } catch { /* ignore */ }
      document.documentElement.classList.add('nafs-theme-switching');
      syncThemeUI(mode);
      void document.documentElement.offsetHeight;
      requestAnimationFrame(() => document.documentElement.classList.remove('nafs-theme-switching'));
    }

    window.NafsPlatformPolish.setTheme = setTheme;
    window.NafsPlatformPolish.getTheme = () => document.documentElement.dataset.theme || 'light';

    const siteActions = document.querySelector('.site-actions');
    const hosts = [
      siteActions,
      !siteActions ? document.querySelector('header.site-header') : null,
      document.querySelector('.nafs-shell-header-inner'),
      document.querySelector('header.top nav'),
      document.querySelector('header.site .site-nav'),
      document.querySelector('.easy-top'),
    ].filter(Boolean);

    for (const host of hosts) {
      if (host.querySelector('.nafs-theme-toggle')) continue;
      const btn = el('button', 'nafs-theme-toggle');
      btn.type = 'button';
      if (!document.getElementById('nafsThemeToggle')) btn.id = 'nafsThemeToggle';
      btn.addEventListener('click', () => {
        const cur = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
        setTheme(cur === 'dark' ? 'light' : 'dark');
      });
      if (host.classList.contains('site-actions')) {
        host.prepend(btn);
      } else {
        let util = host.querySelector('.nafs-header-utilities');
        if (!util) {
          util = el('div', 'nafs-header-utilities');
          host.append(util);
        }
        util.append(btn);
      }
    }

    syncThemeUI(saved);
    window.addEventListener('storage', ev => {
      if (ev.key === THEME_KEY && (ev.newValue === 'dark' || ev.newValue === 'light')) {
        syncThemeUI(ev.newValue);
      }
    });
  }

  function enhanceFooterLogo() {
    const img = document.querySelector('.platform-footer .footer-nafs img');
    if (img && /nafs-light\.svg(?:[?#].*)?$/i.test(img.getAttribute('src') || '')) {
      img.src = '/brand/nafs-symbol.svg';
    }
  }

  function mountNavLinks() {
    const teacherDropdown = document.querySelector('#nav .teacher-dropdown');
    if (teacherDropdown && !teacherDropdown.querySelector('a[href="/suggestions"]')) {
      const link = document.createElement('a');
      link.href = '/suggestions';
      link.textContent = 'اقتراحات التطوير';
      teacherDropdown.append(link);
    }
    const policyNav = document.querySelector('.footer-policy nav');
    if (policyNav && !policyNav.querySelector('a[href="/suggestions"]')) {
      const link = document.createElement('a');
      link.href = '/suggestions';
      link.textContent = 'اقتراحات التطوير';
      policyNav.append(link);
    }
    const classroomNav = document.querySelector('.nafs-shell-nav, header.top nav');
    if (classroomNav && !classroomNav.querySelector('a[href="/suggestions"]') && location.pathname.startsWith('/classroom')) {
      const link = document.createElement('a');
      link.href = '/suggestions';
      link.textContent = 'اقتراحات التطوير';
      const logoutBtn = classroomNav.querySelector('#logout');
      if (logoutBtn) logoutBtn.before(link); else classroomNav.append(link);
    }
  }

  function bindHeaderScroll() {
    const headers = document.querySelectorAll('.site-header, .nafs-shell-header');
    if (!headers.length) return;
    let last = null;
    const sync = () => {
      const scrolled = window.scrollY > 12;
      if (scrolled === last) return;
      last = scrolled;
      for (const h of headers) h.setAttribute('data-scrolled', String(scrolled));
    };
    window.addEventListener('scroll', sync, { passive: true });
    sync();
  }

  function currentSelection() {
    const gradeEl = document.getElementById('nafs-quick-grade');
    const subjectEl = document.getElementById('nafs-quick-subject');
    const grade = gradeEl?.value && Object.hasOwn(GRADES, gradeEl.value) ? gradeEl.value : 'g6';
    let subject = subjectEl?.value && Object.hasOwn(SUBJECTS, subjectEl.value) ? subjectEl.value : 'math';
    if (grade === 'g3' && subject === 'science') subject = 'math';
    return { grade, subject };
  }

  function sectionHead(kicker, before, accent, desc, id) {
    const head = el('div', 'nx-section-head');
    const h = el('h2');
    if (id) h.id = id;
    h.append(document.createTextNode(before + ' '), el('span', '', accent));
    head.append(el('span', 'nx-kicker', kicker), h);
    if (desc) head.append(el('p', '', desc));
    return head;
  }

  /* ---------- 4. Symmetrical 6-Card Micro-UI Bento Showcase ---------- */
  function buildMiniPaper() {
    const stage = el('div', 'nx-mini-stage');
    stage.setAttribute('aria-hidden', 'true');
    const paper = el('div', 'nx-mini-paper');
    const head = el('div', 'nx-mp-head');
    head.append(el('span'), el('b', 'nx-mp-badge', 'PDF · A4'));
    const bubbles = el('div', 'nx-mp-bubbles');
    for (const [ch, fill] of [['أ', false], ['ب', true], ['ج', false], ['د', false]]) {
      bubbles.append(el('i', fill ? 'is-fill' : '', ch));
    }
    bubbles.append(el('span', 'nx-mp-key', '✓ مفتاح إجابة'));
    paper.append(head, el('div', 'nx-mp-line'), el('div', 'nx-mp-line short'), bubbles);
    stage.append(paper);
    return stage;
  }

  function buildMiniAnalytics() {
    const stage = el('div', 'nx-mini-stage');
    stage.setAttribute('aria-hidden', 'true');
    const wrap = el('div', 'nx-mini-analytics');
    const bars = el('div', 'nx-ma-bars');
    for (const [label, h, gap] of [['م١', '88%', false], ['م٢', '46%', true], ['م٣', '78%', false], ['م٤', '52%', true], ['م٥', '92%', false]]) {
      const col = el('div', 'nx-ma-bar' + (gap ? ' is-gap' : ''));
      const fill = el('i');
      fill.style.height = h;
      col.append(fill, el('span', '', label));
      bars.append(col);
    }
    const pills = el('div', 'nx-ma-pills');
    pills.append(el('span', '', 'رابط + QR للطلاب'), el('span', '', 'خطة علاجية تلقائية'));
    wrap.append(bars, pills);
    stage.append(wrap);
    return stage;
  }

  function buildMiniProgress() {
    const stage = el('div', 'nx-mini-stage');
    stage.setAttribute('aria-hidden', 'true');
    const wrap = el('div', 'nx-mini-progress');
    for (const [name, pct, width] of [['الكسور والأعداد', '٩٢٪', '92%'], ['فهم المقروء', '٨٥٪', '85%'], ['المساحة والمحيط', '٧٤٪', '74%']]) {
      const row = el('div', 'nx-mpr-row');
      const top = el('div', 'nx-mpr-top');
      top.append(el('span', '', name), el('b', '', pct));
      const track = el('div', 'nx-mpr-track');
      const fill = el('i');
      fill.style.width = width;
      track.append(fill);
      row.append(top, track);
      wrap.append(row);
    }
    stage.append(wrap);
    return stage;
  }

  function buildMiniGame() {
    const stage = el('div', 'nx-mini-stage');
    stage.setAttribute('aria-hidden', 'true');
    const wrap = el('div', 'nx-mini-game');
    const p1 = el('div', 'nx-mg-pair is-match');
    p1.append(el('div', 'nx-mg-card', '٣ × ٤'), el('span', 'nx-mg-dot', '✓'), el('div', 'nx-mg-card', '١٢'));
    const p2 = el('div', 'nx-mg-pair');
    p2.append(el('div', 'nx-mg-card', '٢٤ ÷ ٦'), el('span', 'nx-mg-dot is-idle', '؟'), el('div', 'nx-mg-card', '٤'));
    wrap.append(p1, p2);
    stage.append(wrap);
    return stage;
  }

  function buildMiniVideo() {
    const stage = el('div', 'nx-mini-stage');
    stage.setAttribute('aria-hidden', 'true');
    const player = el('div', 'nx-mini-video');
    const center = el('div', 'nx-mv-center');
    const play = el('span', 'nx-mv-play', '▶');
    const meta = el('div', 'nx-mv-meta');
    meta.append(el('strong', '', 'مفهوم الكسور المتكافئة'), el('small', '', 'شرح مرئي · ٠٣:٤٥'));
    center.append(play, meta);
    const bar = el('div', 'nx-mv-bar');
    bar.append(el('i'));
    player.append(center, bar);
    stage.append(player);
    return stage;
  }

  function buildMiniAI() {
    const stage = el('div', 'nx-mini-stage');
    stage.setAttribute('aria-hidden', 'true');
    const wrap = el('div', 'nx-mini-ai');
    wrap.append(
      el('div', 'nx-ai-msg is-user', 'كيف أفرّق بين المحيط والمساحة؟'),
      el('div', 'nx-ai-msg is-bot', 'المحيط إطار الشكل الخارجي، والمساحة هي الوحدات داخله.'),
    );
    stage.append(wrap);
    return stage;
  }

  function buildMiniPortfolio() {
    const stage = el('div', 'nx-mini-stage');
    stage.setAttribute('aria-hidden', 'true');
    const paper = el('div', 'nx-mini-paper');
    const head = el('div', 'nx-mp-head');
    head.append(el('span'), el('b', 'nx-mp-badge', '١٤ قسمًا · A4'));
    const pills = el('div', 'nx-ma-pills');
    pills.append(el('span', '', 'تشكيل اللجنة'), el('span', '', 'تحليل الفجوات'), el('span', '', 'شواهد موحّدة'));
    paper.append(head, el('div', 'nx-mp-line'), el('div', 'nx-mp-line short'), pills);
    stage.append(paper);
    return stage;
  }

  function buildFeatureBento() {
    const section = el('section', 'nx-features nx-sub-value');
    section.setAttribute('aria-labelledby', 'nx-features-title');
    section.append(sectionHead('منظومة تعليمية مترابطة', 'من فهم المهارة إلى', 'قياس الأثر المدرسي', 'أربع ركائز متكاملة تربط تدرّب الطالب بعمل المعلم وملف نافس المدرسي دون تكرار أو تشتيت.', 'nx-features-title'));

    const grid = el('div', 'nx-bento nx-bento-pillars');

    const pillars = [
      { tone: 'mint', icon: ICONS.student, title: 'المهارات والمختبرات التفاعلية للطالب', desc: 'تعلّم كل مهارة بمثال محلول، وتطبيق عملي في المختبرات التفاعلية، وشرح فوري لسبب صحة الإجابة وخطأ المشتتات.', href: '#improvement', visual: buildMiniGame },
      { tone: 'amber', icon: ICONS.print, title: 'منشئ أوراق الاختبار ومكتبة النماذج A4', desc: 'صمّم ورقة طالب جاهزة للطباعة A4 مع ورقة تظليل جانبية ومفتاح إجابة منفصل، أو افتح ٧٧ موردًا موحّدًا.', href: '/create-test', visual: buildMiniPaper },
      { tone: 'mint', icon: ICONS.monitor, title: 'لوحة المعلم: روابط QR وتحليل الفجوات', desc: 'أرسل تكليفات إلكترونية برموز QR، وتابع رصد الدرجات وتصنيف المهارات الأضعف، وأنشئ أوراقًا علاجية وإثرائية.', href: '/classroom', visual: buildMiniAnalytics },
      { tone: 'sky', icon: ICONS.school, title: 'قيادة المدرسة: ملف نافس (١٤ قسمًا) وخطة الأسبوعين', desc: 'حلّل بطاقة نافس الرسمية PDF، وحوّل الأولويات إلى خطة تدخل لأسبوعين تترحّل مباشرة إلى ملف نافس المدرسي المطبوع.', href: '/school-readiness#school-portfolio', visual: buildMiniPortfolio },
    ];
    for (const t of pillars) {
      const a = el('a', 'nx-tile is-wide');
      a.href = t.href;
      a.dataset.tone = t.tone;
      const head = el('div', 'nx-tile-head');
      const ico = el('span', 'nx-tile-ico');
      ico.append(makeSvg(t.icon));
      const go = el('span', 'nx-tile-go', '←');
      go.setAttribute('aria-hidden', 'true');
      head.append(ico, go);
      const body = el('div', 'nx-wide-body');
      const copy = el('div', 'nx-tile-copy');
      copy.append(el('h3', '', t.title), el('p', '', t.desc));
      body.append(copy, t.visual());
      a.append(head, body);
      grid.append(a);
    }

    section.append(grid);
    return section;
  }

  /* ---------- 5. Clean Geometric 4-Role Workspace Explorer ---------- */
  function buildStepCards(cards) {
    const grid = el('div', 'nafs-journey-grid');
    cards.forEach((spec, idx) => {
      const card = el('article', 'nafs-journey-card');
      const top = el('div', 'nafs-journey-card-top');
      top.append(el('span', 'nafs-step-num', arNum(idx + 1)));
      const iconWrap = el('span', 'nafs-journey-card-icon');
      iconWrap.append(makeSvg(spec.icon));
      top.append(iconWrap);
      card.append(top, el('h3', '', spec.title), el('p', '', spec.desc));
      const link = el('a', 'nafs-journey-link', spec.cta);
      link.href = spec.href;
      link.append(makeSvg(ICONS.arrow));
      card.append(link);
      grid.append(card);
    });
    return grid;
  }

  let studentPanelAbort = null;
  function buildStudentPanel(stats) {
    if (studentPanelAbort) { studentPanelAbort.abort(); studentPanelAbort = null; }
    studentPanelAbort = typeof AbortController === 'function' ? new AbortController() : null;
    const hubGrid = el('div', 'nafs-hub-grid nafs-panel-enter');
    const readinessCard = el('section', 'nafs-readiness-card');
    readinessCard.setAttribute('aria-label', 'مؤشر دقة إجاباتك في التدريب');

    const ringWrap = el('div', 'nafs-ring-wrap');
    const ringSvg = document.createElementNS(svgNS, 'svg');
    ringSvg.setAttribute('class', 'nafs-ring-svg');
    ringSvg.setAttribute('width', '130');
    ringSvg.setAttribute('height', '130');
    ringSvg.setAttribute('viewBox', '0 0 132 132');
    ringSvg.setAttribute('aria-hidden', 'true');
    const defs = document.createElementNS(svgNS, 'defs');
    const grad = document.createElementNS(svgNS, 'linearGradient');
    grad.id = 'nafsRingGrad';
    grad.setAttribute('x1', '0'); grad.setAttribute('y1', '0'); grad.setAttribute('x2', '1'); grad.setAttribute('y2', '1');
    for (const [offset, color] of [['0', '#52b5c3'], ['.55', '#4db27b'], ['1', '#f5a053']]) {
      const stop = document.createElementNS(svgNS, 'stop');
      stop.setAttribute('offset', offset);
      stop.setAttribute('stop-color', color);
      grad.append(stop);
    }
    defs.append(grad);
    const radius = 54;
    const circumference = 2 * Math.PI * radius;
    const bgCircle = document.createElementNS(svgNS, 'circle');
    const fillCircle = document.createElementNS(svgNS, 'circle');
    for (const c of [bgCircle, fillCircle]) {
      c.setAttribute('cx', '66'); c.setAttribute('cy', '66'); c.setAttribute('r', String(radius));
    }
    bgCircle.setAttribute('class', 'nafs-ring-bg');
    fillCircle.setAttribute('class', 'nafs-ring-fill');
    fillCircle.setAttribute('stroke-dasharray', String(circumference));
    const displayPct = stats.answered > 0 ? Math.max(6, stats.readiness) : 28;
    const target = circumference * (1 - displayPct / 100);
    fillCircle.setAttribute('stroke-dashoffset', String(target));
    ringSvg.append(defs, bgCircle, fillCircle);

    const ringCenter = el('div', 'nafs-ring-center');
    ringCenter.append(
      el('strong', '', stats.answered > 0 ? `${arNum(stats.readiness)}٪` : 'ابدأ'),
      el('small', '', stats.answered > 0 ? 'دقة الإجابات' : 'سجلّك هنا'),
    );
    ringWrap.append(ringSvg, ringCenter);

    const rBody = el('div', 'nafs-readiness-body');
    const pills = el('div', 'nafs-pill-row');
    pills.append(
      el('span', 'nafs-streak-pill', stats.streak > 0 ? `أيام تدريب متتالية: ${arNum(stats.streak)}` : 'ابدأ أول يوم تدريب'),
      el('span', 'nafs-level-pill', stats.level),
    );
    const rTitle = el('h3', '', stats.answered > 0 ? 'تقدّمك محفوظ ومستعد للجولة التالية' : 'خطوتك الأولى نحو إتقان مهارات نافس');
    const rDesc = el('p', '', stats.answered > 0
      ? 'كل سؤال تحلّه مع قراءة تفسير الإجابة يرفع جاهزيتك ويكشف المهارات التي تحتاج مراجعة مركّزة.'
      : 'ابدأ بتحدٍّ قصير، وتابع تقدمك في المهارات تلقائيًا على هذا الجهاز دون الحاجة لتسجيل حساب.');
    const miniStats = el('div', 'nafs-mini-stats');
    const s1 = el('span'); s1.append('أسئلة محلولة: ', el('strong', '', arNum(stats.answered)));
    const s2 = el('span'); s2.append('جولات مكتملة: ', el('strong', '', arNum(stats.sessions)));
    miniStats.append(s1, s2);
    rBody.append(pills, rTitle, rDesc, miniStats);
    readinessCard.append(ringWrap, rBody);

    const challengeCard = el('section', 'nafs-challenge-card');
    challengeCard.setAttribute('aria-label', 'التحدي اليومي السريع');
    const cBadge = el('span', 'nafs-challenge-badge', 'تحدي اليوم التفاعلي');
    const cTitle = el('h3', '', 'تدرّب بذكاء في جولة قصيرة');
    const cDesc = el('p', '', '');
    const updateChallengeText = () => {
      const sel = currentSelection();
      cDesc.textContent = `جولة مخصّصة لمسار ${GRADES[sel.grade]} — ${SUBJECTS[sel.subject]} مع شرح فوري لسبب كل إجابة.`;
    };
    updateChallengeText();
    const cActions = el('div', 'nafs-challenge-actions');
    const startChallenge = el('button', 'nafs-challenge-btn', 'ابدأ تحدي اليوم (٥ أسئلة)');
    startChallenge.type = 'button';
    startChallenge.id = 'nafsDailyChallengeBtn';
    startChallenge.prepend(makeSvg(ICONS.play2));
    startChallenge.addEventListener('click', async () => {
      const sel = currentSelection();
      if (typeof window.nafsLearning?.whenReady === 'function') {
        try { await window.nafsLearning.whenReady(); } catch {}
      }
      window.nafsLearning?.setSelection?.(sel.grade, sel.subject);
      if (typeof window.nafsLearning?.startQuick === 'function') {
        window.nafsLearning.startQuick();
        return;
      }
      const targetHash = '#practice';
      if (window.nafsUI?.navigate) window.nafsUI.navigate(targetHash, { refresh: true });
      else location.hash = targetHash;
    });
    const sourcesLink = el('a', 'nafs-challenge-secondary', 'نماذج الهيئة الرسمية');
    sourcesLink.href = '/learning-sources';
    cActions.append(startChallenge, sourcesLink);
    challengeCard.append(cBadge, cTitle, cDesc, cActions);
    hubGrid.append(readinessCard, challengeCard);

    const quickForm = document.getElementById('nafs-quick-form');
    if (quickForm) {
      if (studentPanelAbort) quickForm.addEventListener('change', updateChallengeText, { signal: studentPanelAbort.signal });
      else quickForm.addEventListener('change', updateChallengeText);
    }
    return hubGrid;
  }

  function buildSuggestBanner() {
    const suggestBanner = el('section', 'nafs-suggest-banner');
    suggestBanner.id = 'nafs-suggestions-banner';
    suggestBanner.setAttribute('aria-labelledby', 'nafs-suggest-title');
    const sCopy = el('div', 'nafs-suggest-copy');
    const sIcon = el('span', 'nafs-suggest-icon');
    sIcon.append(makeSvg(ICONS.bulb));
    const sText = el('div');
    const sTitle = el('h2', '', 'لديك فكرة تجعل نافس أفضل؟');
    sTitle.id = 'nafs-suggest-title';
    sText.append(sTitle, el('p', '', 'أرسل اقتراحك أو صوّت على الميزات القادمة في خارطة التطوير.'));
    sCopy.append(sIcon, sText);
    const sBtn = el('a', 'nafs-suggest-cta', 'شارك اقتراحك');
    sBtn.href = '/suggestions';
    sBtn.append(makeSvg(ICONS.arrow));
    suggestBanner.append(sCopy, sBtn);
    return suggestBanner;
  }

  function buildHowItWorks(stats) {
    const section = el('section', 'nafs-role-explorer nafs-how-it-works');
    section.setAttribute('aria-labelledby', 'nafs-how-title');
    const head = el('div', 'nafs-role-explorer-head');
    head.append(sectionHead('رحلة تعلّم واحدة بلا تشتيت', 'كيف تتدرّب', 'في نافس؟', 'ليست بنك أسئلة فقط: كل مهارة تبدأ بشرح ومثال محلول، ثم تطبيق تفاعلي، ثم قياس مستقل يوضّح ما أتقنته وما تحتاج مراجعته.', 'nafs-how-title'));
    section.append(head, buildStepCards([
      { title: 'اختر صفّك ومادتك', desc: 'الثالث أو السادس الابتدائي أو الثالث المتوسط، في القراءة أو الرياضيات أو العلوم وفق إطار نافس ٢٠٢٦.', cta: 'اختر من الأعلى', href: '#home', icon: ICONS.student },
      { title: 'تعلّم المهارة', desc: 'مثال محلول وتدريب موجّه بتلميحات، وتفسير لسبب صحة كل إجابة وخطأ كل خيار.', cta: 'المهارات والدروس', href: '#improvement', icon: ICONS.book },
      { title: 'طبّق في نشاط تفاعلي', desc: 'مختبرات وأنشطة قصيرة (مطابقة، ترتيب، اكتشف الخطأ، الدليل من النص) تثبّت الفهم.', cta: 'المختبرات والألعاب', href: '#games', icon: ICONS.game },
      { title: 'قِس تقدّمك', desc: 'محاكي اختبار نافس الموقّت يقيس عدة مهارات، و«تقدّمي» يوضّح ما يحتاج مراجعة مركّزة.', cta: 'محاكي الاختبار', href: '#practice', icon: ICONS.chart },
    ]), buildStudentPanel(stats));
    return section;
  }

  function mountHomeHub() {
    const home = document.getElementById('easy-home');
    if (!home || document.getElementById('nafs-interactive-hub')) return;
    const wrapper = el('div', 'nafs-hub-section');
    wrapper.id = 'nafs-interactive-hub';
    wrapper.append(buildHowItWorks(readLearnerStats()), buildFeatureBento(), buildSuggestBanner());
    home.append(wrapper);
  }

  const LAB_LABELS = {
    number: 'مختبر الأعداد',
    evidence: 'الدليل من النص',
    error: 'اكتشف الخطأ',
    order: 'ترتيب الخطوات',
    match: 'المطابقة الذكية',
    cards: 'بطاقات المراجعة',
    boxes: 'صناديق الأسئلة',
  };
  const RICH_MODES = ['number', 'evidence', 'error', 'order', 'match', 'cards', 'boxes'];

  function enhanceLearningViews() {
    const area = document.getElementById('learningArea');
    if (!area || area.hidden) return;
    const hash = location.hash || '#home';

    for (const link of document.querySelectorAll('#nav a[data-view="improvement"]')) {
      const isImp = hash.startsWith('#improvement');
      link.classList.toggle('active', isImp);
      if (isImp) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }

    if (hash.startsWith('#improvement')) {
      const h1 = area.querySelector('.learn-heading h1');
      const eyebrow = area.querySelector('.learn-heading .eyebrow');
      const lead = area.querySelector('.learn-heading p');
      const isOverview = /^#improvement(?:\/(?:g3|g6|g9)\/(?:math|reading|science))?$/.test(hash);

      if (isOverview) {
        const needFilterActive = area.querySelector('[data-improve-filter="need"][aria-pressed="true"]');
        if (h1 && (h1.textContent.trim() === 'خطة التحسين' || h1.dataset.nafsPolished)) {
          h1.dataset.nafsPolished = '1';
          h1.textContent = needFilterActive ? 'المهارات التي تحتاج مراجعة' : 'المهارات والتدريب المركّز';
        }
        if (eyebrow && !eyebrow.dataset.nafsPolished) {
          eyebrow.dataset.nafsPolished = '1';
          eyebrow.textContent = 'إتقان المهارات خطوة بخطوة (شرح • مختبر تفاعلي • قياس مستقل)';
        }
        if (lead && !lead.dataset.nafsPolished) {
          lead.dataset.nafsPolished = '1';
          lead.textContent = 'اختر أي مهارة لتبدأ بمثال محلول وتدريب سريع، ثم طبّق في مختبر تفاعلي وأعد القياس بأسئلة بديلة جديدة.';
        }
        const initialFilterBtn = area.querySelector('[data-improve-filter="initial"]');
        if (initialFilterBtn && initialFilterBtn.textContent.trim() === 'لم تُقَس بعد') {
          initialFilterBtn.textContent = 'جاهزة للبدء';
        }
        for (const badge of area.querySelectorAll('.improve-card.initial .improve-status')) {
          if (badge.textContent.trim() === 'لم تُقَس بعد') badge.textContent = 'جاهزة للبدء';
        }
        for (const card of area.querySelectorAll('.improve-card')) {
          const cta = card.querySelector('a[data-improvement-route]');
          if (!cta) continue;
          const desired = card.classList.contains('initial')
            ? 'ابدأ الدرس والتدريب'
            : card.classList.contains('extend')
              ? 'افتح الإثراء والمراجعة'
              : 'افتح خطة التحسين والمراجعة';
          const textNode = [...cta.childNodes].find(n => n.nodeType === 3 && n.data.trim());
          if (textNode && textNode.data.trim() !== desired) textNode.data = desired + ' ';
        }
        const guideCurrent = document.querySelector('#nafsJourneyGuide strong');
        if (guideCurrent && guideCurrent.textContent.trim() === 'اختر مهارة') {
          const guideP = document.querySelector('#nafsJourneyGuide p');
          if (guideP && guideP.textContent.includes('افتح خطتها')) {
            guideP.textContent = 'ابحث عن المهارة التي تريدها، ثم افتح درسها للمثال المحلول والمختبر والتحقق المستقل.';
          }
        }
        const summary = area.querySelector('.improve-summary');
        if (summary && !summary.querySelector('.nafs-mastery-map')) {
          const allCards = area.querySelectorAll('.improve-card');
          let mastered = 0, needsWork = 0, ready = 0;
          for (const c of allCards) {
            if (c.classList.contains('extend')) mastered++;
            else if (c.classList.contains('initial')) ready++;
            else needsWork++;
          }
          const map = el('div', 'nafs-mastery-map');
          map.setAttribute('aria-label', 'مؤشرات مهارات المسار');
          const b1 = el('span', 'nafs-mastery-pill is-mastered');
          b1.append(el('strong', '', arNum(mastered)), document.createTextNode(' مهارة مرشحة للإثراء'));
          const b2 = el('span', 'nafs-mastery-pill is-review');
          b2.append(el('strong', '', arNum(needsWork)), document.createTextNode(' مهارة للمراجعة أو التثبيت'));
          const b3 = el('span', 'nafs-mastery-pill is-ready');
          b3.append(el('strong', '', arNum(ready)), document.createTextNode(' مهارة جاهزة للبدء'));
          map.append(b1, b2, b3);
          summary.prepend(map);
        }
      } else {
        const crumbLink = area.querySelector('.improve-breadcrumb a');
        if (crumbLink && crumbLink.textContent.trim() === 'خطة التحسين') {
          crumbLink.textContent = 'المهارات والدروس';
        }
        const steps = area.querySelectorAll('.improve-steps .improve-step');
        const step1H2 = steps[0]?.querySelector('h2')?.textContent.trim() || '';
        const eyebrowText = (eyebrow?.textContent || '').trim();
        const isInitialSkill = step1H2 === 'حدد نقطة البداية' || eyebrowText === 'لم تُقَس بعد' || eyebrowText.includes('جاهزة للبدء');
        const isMasteredSkill = eyebrowText.includes('متقن') || eyebrowText.includes('توسّع');
        if (eyebrow && isInitialSkill && eyebrowText === 'لم تُقَس بعد') {
          eyebrow.textContent = 'درس وتدريب المهارة · جاهزة للبدء';
        }
        const toolsSummary = area.querySelector('.journey-heading-tools > summary');
        if (toolsSummary && isInitialSkill && toolsSummary.textContent.trim() === 'الورقة والخطة والطباعة') {
          toolsSummary.textContent = 'ورقة المهارة والطباعة';
        }
        const printBtn = area.querySelector('[data-improve-print]');
        if (printBtn && isInitialSkill) {
          const printText = [...printBtn.childNodes].find(n => n.nodeType === 3 && n.data.trim());
          if (printText && printText.data.includes('طباعة الخطة')) printText.data = 'طباعة ملخص المهارة';
        }
        const guideStrong = document.querySelector('#nafsJourneyGuide strong');
        if (guideStrong && guideStrong.textContent.includes('خطة المهارة')) {
          const replacementPrefix = isInitialSkill ? 'درس المهارة' : isMasteredSkill ? 'إثراء المهارة' : 'خطة تحسين المهارة';
          guideStrong.textContent = guideStrong.textContent.replace('خطة المهارة', replacementPrefix);
        }
        const step2 = steps[1];
        if (step2 && !step2.hasAttribute('data-skill-labs-checked')) {
          const parts = hash.match(/^#improvement\/(g3|g6|g9)\/(math|reading|science)\/([\w-]+)$/);
          const allUnits = window.nafsActivities?.units?.() || [];
          const bank = window.nafsLearning?.context?.()?.bank;
          if (parts && allUnits.length && bank?.questions) {
            const [, g, s, qId] = parts;
            const anchor = window.nafsLearning.questionById(qId);
            const skill = anchor?.skillId || anchor?.skill;
            if (skill) step2.setAttribute('data-skill-labs-checked', '');
            const matchingIds = new Set(bank.questions.filter(q => skill && q.grade === g && q.subject === s &&
              (q.skillId || q.skill) === skill).map(q => q.id));
            const exactUnit = allUnits.find(u => u.grade === g && u.subject === s && u.questionIds?.length &&
              u.questionIds.every(id => matchingIds.has(id)) && (u.matchIds || []).every(id => matchingIds.has(id)) &&
              u.modes?.some(mode => RICH_MODES.includes(mode)));
            if (exactUnit) {
              const richModes = exactUnit.modes.filter(m => RICH_MODES.includes(m));
              const labsBar = el('div', 'nafs-skill-labs');
              labsBar.append(el('small', 'nafs-skill-labs-label', 'قوالب تفاعلية لهذه المهارة:'));
              const pills = el('div', 'nafs-skill-labs-pills');
              for (const m of richModes.slice(0, 4)) {
                const a = el('a', 'nafs-lab-pill', LAB_LABELS[m] || m);
                a.href = `#activity/${exactUnit.id}/${m}`;
                pills.append(a);
              }
              labsBar.append(pills);
              step2.append(labsBar);
            }
          }
        }
      }
    }

    if (hash.startsWith('#practice') && area.querySelector('.mode-grid')) {
      const h1 = area.querySelector('.learn-heading h1');
      const eyebrow = area.querySelector('.learn-heading .eyebrow');
      if (h1 && !h1.dataset.nafsPolished) {
        h1.dataset.nafsPolished = '1';
        h1.textContent = 'محاكي الاختبار والتشخيص';
      }
      if (eyebrow && !eyebrow.dataset.nafsPolished) {
        eyebrow.dataset.nafsPolished = '1';
        eyebrow.textContent = 'قياس المستوى ومحاكاة الاختبار الوطني ٢٠٢٦';
      }
      const badgeSpecs = {
        diagnostic: 'استكشاف أولي • ٨ أسئلة متنوعة',
        practice: 'تدريب موجّه • تلميح وشرح فوري',
        test: 'اختبار ذاتي • التصحيح بعد الإنهاء',
        sectioned: 'محاكي نافس ٢٠٢٦ • أقسام متتابعة ومؤقت',
        timed: 'تدريب بزمن • إدارة الوقت',
        review: 'تثبيت الفهم • مراجعة أخطائك السابقة',
      };
      for (const card of area.querySelectorAll('.mode-card[data-mode]')) {
        if (card.querySelector('.nafs-mode-badge')) continue;
        const m = card.dataset.mode;
        if (badgeSpecs[m]) {
          const b = el('span', 'nafs-mode-badge mode-' + m, badgeSpecs[m]);
          card.prepend(b);
        }
      }
    }

    if (hash.startsWith('#games')) {
      const h1 = area.querySelector('.learn-heading h1, h1');
      if (h1 && h1.textContent.trim() === 'الأنشطة والألعاب') {
        h1.textContent = 'المختبرات والألعاب التفاعلية';
      }
      const lead = area.querySelector('.learn-heading p');
      if (lead && !lead.dataset.nafsPolished) {
        lead.dataset.nafsPolished = '1';
        lead.textContent = 'تحديات بصرية وأنشطة تطبيقية سريعة (مختبر الأعداد، اكتشف الخطأ، الدليل من النص، ترتيب الخطوات) لتثبيت الفهم بعيدًا عن نمط الاختبار التقليدي.';
      }
    }
    const guideLink = document.querySelector('#nafsJourneyGuide a[data-journey-guide-link]');
    if (guideLink && guideLink.textContent.includes('خطط المهارات')) {
      const tn = [...guideLink.childNodes].find(n => n.nodeType === 3 && n.data.trim());
      if (tn) tn.data = 'المهارات والدروس ';
    }
  }

  function observeLearningArea() {
    const area = document.getElementById('learningArea');
    if (!area) return;
    let queued = false;
    const schedule = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        enhanceLearningViews();
      });
    };
    new MutationObserver(schedule).observe(area, { childList: true, subtree: true });
    for (const evt of ['hashchange', 'nafs-navigation', 'nafs-learning-hydrated', 'nafs-activities-ready']) {
      window.addEventListener(evt, schedule);
    }
    schedule();
  }

  function bindMobileDockGuard() {
    const dockPractice = document.querySelector('.mobile-dock [data-mobile-view="practice"]');
    if (!dockPractice || dockPractice.dataset.nafsDockGuarded) return;
    dockPractice.dataset.nafsDockGuarded = '1';
    dockPractice.addEventListener('click', (event) => {
      if (!String(location.hash || '').startsWith('#practice')) return;
      const area = document.getElementById('learningArea');
      if (area && !area.querySelector('.mode-grid') && area.querySelector('[data-action="pause"], .question-card, .practice-shell, .options-list')) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }, true);
  }

  function relocateHeaderSearchButton() {
    const sync = () => {
      for (const header of document.querySelectorAll('.nafs-shell-header-inner')) {
        const btn = header.querySelector('.nafs-shell-nav .journey-search-trigger');
        if (!btn) continue;
        let util = header.querySelector('.nafs-header-utilities');
        if (!util) {
          util = el('div', 'nafs-header-utilities');
          header.append(util);
        }
        btn.textContent = 'ابحث';
        btn.setAttribute('aria-label', 'بحث في المنصة');
        util.prepend(btn);
      }
    };
    sync();
    requestAnimationFrame(sync);
    setTimeout(sync, 180);
  }

  function isStudentExamActive() {
    if (/^\/classroom(?:\.html)?\/?$/.test(location.pathname) && /^#(?:join|student|report\/)/.test(location.hash)) return true;
    if ((location.pathname === '/' || location.pathname === '/index.html') && location.hash.startsWith('#practice')) {
      const ctx = window.nafsLearning?.context?.();
      const mode = ctx?.active?.mode || '';
      if (['test', 'diagnostic', 'sectioned'].includes(mode)) return true;
      const area = document.getElementById('learningArea');
      if (area && !area.hidden && area.querySelector('.question-card') && !area.querySelector('.mode-grid')) {
        const badge = area.querySelector('.session-header')?.textContent || '';
        if (badge.includes('اختبار') || badge.includes('استكشاف') || badge.includes('محاكي')) return true;
      }
    }
    return false;
  }

  function shouldHideSmartFab() {
    if (isStudentExamActive()) return true;
    const path = location.pathname;
    const hash = location.hash || '';
    const isMobile = typeof window.innerWidth === 'number' && window.innerWidth <= 900;
    if (path === '/' || path === '/index.html') {
      if (/^#(?:games|activity|coach)\b/.test(hash)) return true;
      const gamesArea = document.getElementById('easy-games');
      if (gamesArea && !gamesArea.hidden && gamesArea.offsetParent !== null) return true;
      const area = document.getElementById('learningArea');
      if (isMobile && area && !area.hidden && area.querySelector('.question-card, .session-header')) return true;
    }
    if (isMobile && (path === '/app' || path === '/app.html' || path === '/family' || path === '/family/')) return true;
    return false;
  }

  function mountSmartAssistantWidget() {
    if (document.getElementById('nafsSmartAssistantFab')) return;
    if (['/terms', '/terms.html', '/classroom-privacy', '/classroom-privacy.html'].includes(location.pathname)) return;

    const fab = el('button', 'nafs-smart-fab');
    fab.type = 'button';
    fab.id = 'nafsSmartAssistantFab';
    fab.setAttribute('aria-haspopup', 'dialog');
    fab.setAttribute('aria-controls', 'nafsSmartAssistantDialog');
    fab.setAttribute('aria-label', 'المساعد الذكي للإرشاد والشرح');
    const ico = el('span', 'nafs-smart-fab-ico');
    ico.append(makeSvg(ICONS.spark));
    const lbl = el('span', 'nafs-smart-fab-label', 'المساعد الذكي');
    fab.append(ico, lbl);

    const dialog = document.createElement('dialog');
    dialog.id = 'nafsSmartAssistantDialog';
    dialog.className = 'nafs-assistant-dialog';
    dialog.dir = 'rtl';
    dialog.lang = 'ar';
    dialog.setAttribute('aria-labelledby', 'nafsSmartAssistantTitle');

    const head = el('div', 'nafs-assistant-head');
    const titleWrap = el('div');
    const title = el('h2', '', 'المساعد الذكي المرافق');
    title.id = 'nafsSmartAssistantTitle';
    const contextBadge = el('small', 'nafs-assistant-ctx', '');
    titleWrap.append(title, contextBadge);
    const closeBtn = el('button', 'nafs-assistant-close', 'إغلاق');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'إغلاق المساعد الذكي');
    head.append(titleWrap, closeBtn);

    const quickRow = el('div', 'nafs-assistant-chips');
    const quickPrompts = [
      ['كيف أبدأ التدريب؟', 'guide-student'],
      ['اشرح مهارة الكسور', 'الكسور'],
      ['تحليل بطاقة نافس PDF', 'guide-card'],
      ['أوراق اختبار A4', 'guide-paper'],
    ];

    const form = el('form', 'nafs-assistant-form');
    const input = document.createElement('input');
    input.type = 'search';
    input.id = 'nafsSmartAssistantInput';
    input.maxLength = 140;
    input.autocomplete = 'off';
    input.placeholder = 'اكتب مهارة أو سؤالًا أو مهمة (مثال: القيمة المنزلية، خطة أسبوعين)…';
    input.setAttribute('aria-label', 'ابحث في المساعد الذكي عن مهارة أو سؤال أو مهمة');
    const submitBtn = el('button', 'nafs-assistant-send', 'اعرض الإرشاد');
    submitBtn.type = 'submit';
    form.append(input, submitBtn);

    const answerBox = el('div', 'nafs-assistant-results');
    answerBox.setAttribute('role', 'region');
    answerBox.setAttribute('aria-live', 'polite');

    const footNote = el('p', 'nafs-assistant-foot', 'يعتمد المساعد على الشروحات والتلميحات التربوية المراجعة في بنك نافس، ولا يكشف الإجابات أثناء الاختبار الفعلي.');

    dialog.append(head, quickRow, form, answerBox, footNote);
    document.body.append(fab, dialog);

    let cachedCat = null;
    async function ensureCatalog() {
      if (cachedCat) return cachedCat;
      if (window.NafsJourneySearch) {
        try {
          const r = await fetch('/journey-catalog.json', { cache: 'default' });
          if (r.ok) cachedCat = window.NafsJourneySearch.buildCatalog(await r.json());
        } catch {}
      }
      return cachedCat;
    }

    function describeContext() {
      const sel = currentSelection();
      const p = location.pathname;
      if (p.startsWith('/classroom')) return 'موضعك الحالي: لوحة المعلم والتكليفات';
      if (p.startsWith('/school-plan')) return 'موضعك الحالي: تحليل بطاقة نافس وخطة الأسبوعين';
      if (p.startsWith('/school-readiness')) return 'موضعك الحالي: جاهزية المدرسة وملف نافس (١٤ قسمًا)';
      if (p.startsWith('/create-test')) return 'موضعك الحالي: منشئ أوراق الاختبار A4';
      return `المسار المختار: ${GRADES[sel.grade]} · ${SUBJECTS[sel.subject]}`;
    }

    const GUIDES = {
      'guide-student': {
        heading: 'خطوات التدريب الذكي للطالب في نافس',
        body: '١) اختر الصف والمادة من الرئيسية. ٢) افتح «المهارات والدروس» لقراءة المثال المحلول والتلميح. ٣) طبّق في مختبر تفاعلي، ثم قِس مستواك في «محاكي الاختبار».',
        links: [['افتح المهارات والدروس', '/#improvement'], ['افتح محاكي الاختبار', '/#practice'], ['شرح سؤال بالمساعد الكامل', '/#coach']],
      },
      'guide-card': {
        heading: 'تحليل بطاقة نافس الرسمية وبناء خطة أسبوعين',
        body: 'انتقل إلى أداة تحليل البطاقة لرفع ملف PDF الصادر من منصة «تميّز» داخل متصفحك، راجع المجالات المستخرجة، ثم انقل الأولويات بضغطة واحدة إلى خطة تدخل لأسبوعين أو ملف نافس المدرسي (١٤ قسمًا).',
        links: [['تحليل بطاقة نافس PDF', '/school-plan#card-review'], ['ملف نافس المدرسي (١٤ قسمًا)', '/school-readiness#school-portfolio']],
      },
      'guide-paper': {
        heading: 'تجهيز أوراق اختبار A4 ومفاتيح الإجابة',
        body: 'من صفحة «إنشاء اختبار» اختر الصف والمادة وعدد الأسئلة، ثم نزّل ورقة الطالب A4 مع ورقة التظليل الجانبية، ونزّل مفتاح الإجابة والشرح التفصيلي في ملف مستقل للمعلم.',
        links: [['إنشاء اختبار A4 الآن', '/create-test'], ['مكتبة النماذج الموحّدة (٧٧ موردًا)', '/#library']],
      },
    };

    function bindAssistantNavLink(a, external = false) {
      a.addEventListener('click', (ev) => {
        if (!external) {
          const u = new URL(a.href, location.href);
          if (u.origin === location.origin && u.pathname === location.pathname && u.hash && window.nafsUI?.navigate) {
            ev.preventDefault();
            dialog.close();
            window.nafsUI.navigate(u.hash, { refresh: true });
            return;
          }
        }
        dialog.close();
      });
    }

    async function runQuery(rawQuery) {
      const q = String(rawQuery || '').trim();
      answerBox.replaceChildren();
      if (isStudentExamActive()) {
        const warn = el('div', 'nafs-assistant-card');
        warn.append(
          el('strong', '', 'أنت الآن داخل جولة قياس نشطة'),
          el('p', '', 'حفاظًا على مصداقية القياس، يتوقف عرض الشروحات أثناء الاختبار، وستظهر لك التغذية الراجعة التفصيلية فور تسليم الجولة.'),
        );
        answerBox.append(warn);
        return;
      }
      if (GUIDES[q]) {
        const g = GUIDES[q];
        const card = el('div', 'nafs-assistant-card');
        card.append(el('strong', '', g.heading), el('p', '', g.body));
        const actions = el('div', 'nafs-assistant-links');
        for (const [label, href] of g.links) {
          const a = el('a', '', label + ' ←');
          a.href = href;
          bindAssistantNavLink(a);
          actions.append(a);
        }
        card.append(actions);
        answerBox.append(card);
        return;
      }

      if (!q) {
        runQuery('guide-student');
        return;
      }

      const loadingEl = el('p', 'nafs-assistant-status', 'جارٍ البحث في المهارات والشروحات المراجعة…');
      answerBox.append(loadingEl);

      // Check in-memory question bank for direct hint/explanation if loaded on `/`
      const bankQuestions = window.nafsLearning?.context?.()?.bank?.questions || [];
      const norm = window.NafsJourneySearch?.normalize || (s => s.toLowerCase().trim());
      const needle = norm(q);
      const words = needle.split(/\s+/).filter(Boolean);
      const matchedBank = bankQuestions.filter(item => !item.reassessment && words.every(w => norm([item.skill, item.question, item.group].join(' ')).includes(w))).slice(0, 2);

      const cat = await ensureCatalog();
      const sel = currentSelection();
      const catMatches = cat && window.NafsJourneySearch
        ? window.NafsJourneySearch.search(cat, { query: q, kind: 'all', grade: 'all', subject: 'all', context: sel }).slice(0, 5)
        : [];

      answerBox.replaceChildren();

      if (matchedBank.length) {
        const first = matchedBank[0];
        const explainCard = el('div', 'nafs-assistant-card is-highlight');
        explainCard.append(
          appendBidiText(el('span', 'nafs-assistant-tag'), 'إرشاد تربوي مراجع · ' + (first.skill || '')),
          appendBidiText(el('strong'), first.question || first.skill || ''),
          appendBidiText(el('p'), first.hint ? '💡 فكرة الحل: ' + first.hint : (first.explanation || 'افتح درس المهارة لمشاهدة المثال المحلول خطوة بخطوة.')),
        );
        const coachLink = el('a', 'nafs-assistant-coach-link', 'افتح الشرح التفصيلي الكامل في المساعد الذكي ←');
        coachLink.href = '/#coach';
        bindAssistantNavLink(coachLink);
        explainCard.append(coachLink);
        answerBox.append(explainCard);
      }

      if (catMatches.length) {
        const listWrap = el('div', 'nafs-assistant-list');
        for (const row of catMatches) {
          const item = el('a', 'nafs-assistant-item');
          item.href = row.href;
          if (row.external) { item.target = '_blank'; item.rel = 'noopener noreferrer'; }
          item.append(
            appendBidiText(el('strong'), row.title),
            appendBidiText(el('small'), row.detail),
          );
          bindAssistantNavLink(item, Boolean(row.external));
          listWrap.append(item);
        }
        answerBox.append(listWrap);
      } else if (!matchedBank.length) {
        const empty = el('div', 'nafs-assistant-card');
        empty.append(
          el('strong', '', 'لم نعثر على تطابق حرفي لعبارتك'),
          el('p', '', 'جرّب اسم المهارة مثل «الكسور» أو «القيمة المنزلية» أو «الفهم القرائي»، أو انتقل إلى محرك الشرح المفصّل.'),
        );
        const links = el('div', 'nafs-assistant-links');
        for (const [lblTxt, hr] of [['المهارات والدروس', '/#improvement'], ['المساعد التفصيلي للأسئلة', '/#coach'], ['إنشاء اختبار A4', '/create-test']]) {
          const a = el('a', '', lblTxt + ' ←');
          a.href = hr;
          bindAssistantNavLink(a);
          links.append(a);
        }
        empty.append(links);
        answerBox.append(empty);
      }
    }

    for (const [label, code] of quickPrompts) {
      const chip = el('button', 'nafs-assistant-chip', label);
      chip.type = 'button';
      chip.addEventListener('click', () => {
        if (!code.startsWith('guide-')) input.value = code;
        else input.value = '';
        void runQuery(code);
      });
      quickRow.append(chip);
    }

    form.addEventListener('submit', (ev) => {
      ev.preventDefault();
      void runQuery(input.value);
    });

    let lastTrigger = null;
    fab.addEventListener('click', () => {
      if (isStudentExamActive() || document.querySelector('dialog[open]:not(#nafsSmartAssistantDialog)')) return;
      lastTrigger = document.activeElement;
      contextBadge.textContent = describeContext();
      if (!dialog.open) dialog.showModal();
      if (!answerBox.childElementCount) void runQuery('guide-student');
      input.focus();
    });
    closeBtn.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => {
      if (lastTrigger?.isConnected) lastTrigger.focus({ preventScroll: true });
    });

    const syncVisibility = () => {
      const hide = shouldHideSmartFab();
      if (fab.hidden !== hide) fab.hidden = hide;
      if (hide && dialog.open) dialog.close();
    };
    for (const evt of ['hashchange', 'popstate', 'resize', 'nafs-navigation', 'nafs-learning-hydrated']) {
      window.addEventListener(evt, syncVisibility, { passive: true });
    }
    const mainRoot = document.getElementById('main') || document.body;
    if (mainRoot && typeof MutationObserver === 'function') {
      let pendingSync = false;
      const isRelevantMutation = records => {
        const gamesArea = document.getElementById('easy-games');
        const learningArea = document.getElementById('learningArea');
        return records.some(r => {
          if (r.target === fab || r.target === dialog || fab.contains(r.target) || dialog.contains(r.target)) return false;
          if (r.type === 'childList') {
            if (learningArea && (learningArea.contains(r.target) || r.target.contains(learningArea))) return true;
            if (gamesArea && (gamesArea.contains(r.target) || r.target.contains(gamesArea))) return true;
            for (const n of [...r.addedNodes, ...r.removedNodes]) {
              if (n.nodeType === 1 && (n.id === 'easy-games' || n.id === 'learningArea' || n.querySelector?.('#easy-games, #learningArea, .question-card, .session-header, .mode-grid'))) return true;
            }
            return false;
          }
          if (r.type === 'attributes') {
            if (r.attributeName === 'hidden') return true;
            if (gamesArea && (r.target === gamesArea || r.target.contains(gamesArea))) return true;
            if (learningArea && (r.target === learningArea || r.target.contains(learningArea))) return true;
          }
          return false;
        });
      };
      new MutationObserver(records => {
        if (pendingSync || !isRelevantMutation(records)) return;
        pendingSync = true;
        requestAnimationFrame(() => { pendingSync = false; syncVisibility(); });
      }).observe(mainRoot, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class', 'style'] });
    }
    syncVisibility();
  }

  function bindAdminTableNavigation() {
    if (!/^\/admin(?:\.html)?\/?$/.test(location.pathname)) return;
    const workspace = document.getElementById('workspace');
    if (!workspace) return;
    let headingNumber = 0;
    const sync = () => {
      for (const region of workspace.querySelectorAll('.table-wrap')) {
        if (!region.querySelector('table')) continue;
        region.setAttribute('role', 'region');
        region.setAttribute('tabindex', '0');
        const heading = (region.closest('section,.panel') || workspace).querySelector('h1,h2,h3');
        if (heading) {
          if (!heading.id) {
            let id;
            do { id = 'nafs-admin-table-heading-' + (++headingNumber); }
            while (document.getElementById(id));
            heading.id = id;
          }
          region.setAttribute('aria-labelledby', heading.id);
        } else region.setAttribute('aria-label', 'جدول بيانات الإدارة');
      }
    };
    new MutationObserver(sync).observe(workspace, {childList: true, subtree: true});
    sync();
  }

  function init() {
    initTheme();
    enhanceHero();
    enhanceFooterLogo();
    mountNavLinks();
    relocateHeaderSearchButton();
    mountHomeHub();
    mountSmartAssistantWidget();
    bindHeaderScroll();
    bindMobileDockGuard();
    observeLearningArea();
    bindAdminTableNavigation();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
