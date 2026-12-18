// Wisa'a Saudi Table of Specifications Builder client (/wisaa/blueprint).
// Strict DOM construction (createElement and textContent only).
// Zero 4xx on guest page loads: only calls public GET /api/wisaa/blueprint/facets & POST /api/wisaa/blueprint/export.docx.
(function () {
  'use strict';
  if (document.body.dataset.wisaaPage !== 'blueprint') return;

  const $ = id => document.getElementById(id);
  const AR = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
  const fmtNum = n => {
    const num = Number(n);
    if (!Number.isFinite(num)) return '٠';
    const s = Number.isInteger(num) ? String(num) : String(Math.round(num * 100) / 100).replace(/\.0+$/, '');
    return AR(s).replace('.', '٫');
  };
  const nQAr = n => {
    const x = Math.round(Number(n) || 0), r = x % 100;
    if (x === 0) return '٠ أسئلة';
    if (x === 1) return 'سؤال واحد';
    if (x === 2) return 'سؤالان';
    if (r >= 3 && r <= 10) return AR(x) + ' أسئلة';
    if (r >= 11 && r <= 99) return AR(x) + ' سؤالًا';
    return AR(x) + ' سؤال';
  };
  const nMarkAr = n => {
    const num = Number(n) || 0;
    if (!Number.isInteger(num)) return fmtNum(num) + ' درجة';
    const r = num % 100;
    if (num === 0) return '٠ درجات';
    if (num === 1) return 'درجة واحدة';
    if (num === 2) return 'درجتان';
    if (r >= 3 && r <= 10) return AR(num) + ' درجات';
    return AR(num) + ' درجة';
  };
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  const DEFAULT_UNITS = [
    {title: 'الوحدة الأولى', periods: 6},
    {title: 'الوحدة الثانية', periods: 8},
    {title: 'الوحدة الثالثة', periods: 6},
    {title: 'الوحدة الرابعة', periods: 4},
  ];

  const BAR_TONES = ['teal', 'sky', 'indigo', 'emerald', 'amber', 'rose'];

  let units = DEFAULT_UNITS.map(u => ({...u}));
  let titleTouched = false;
  let facetsCache = null;

  const stageEl = $('bp-stage');
  const gradeEl = $('bp-grade');
  const subjectEl = $('bp-subject');
  const examTypeEl = $('bp-exam-type');
  const titleEl = $('bp-title');
  const schoolEl = $('bp-school');
  const teacherEl = $('bp-teacher');
  const totalQEl = $('bp-total-q');
  const totalMarksEl = $('bp-total-marks');

  const bloomEls = {
    remember: $('bp-bloom-remember'),
    understand: $('bp-bloom-understand'),
    apply: $('bp-bloom-apply'),
    analyze: $('bp-bloom-analyze'),
  };

  const bloomSumEl = $('bp-bloom-sum');
  const bloomWarnEl = $('bp-bloom-warn');
  const unitsListEl = $('bp-units-list');
  const unitsStatusEl = $('bp-units-status');
  const exportStatusEl = $('bp-export-status');
  const toBuilderLink = $('bp-to-builder-link');
  const docxBtn = $('bp-docx-btn');
  const printBtn = $('bp-print-btn');
  const aiPromptBtn = $('bp-ai-prompt-btn');
  const aiCardEl = $('bp-ai-card');
  const aiTextarea = $('bp-ai-textarea');

  // ---------- Exact 2D Hamilton / Largest-Remainder Allocation (mirrors server) ----------
  function hamiltonAllocate(weights, targetInt) {
    const n = weights.length;
    const tgt = Math.max(0, Math.round(Number(targetInt) || 0));
    const clean = weights.map(w => Math.max(0, Number(w) || 0));
    const sum = clean.reduce((a, b) => a + b, 0);
    if (!n || tgt <= 0 || sum <= 0) return new Array(n).fill(0);
    const exact = clean.map(w => (w / sum) * tgt);
    const floors = exact.map(v => Math.floor(v));
    const rem = tgt - floors.reduce((a, b) => a + b, 0);
    const order = exact
      .map((v, i) => ({i, frac: v - floors[i], w: clean[i]}))
      .sort((a, b) => (b.frac - a.frac) || (b.w - a.w) || (a.i - b.i));
    for (let k = 0; k < rem && k < order.length; k++) {
      floors[order[k].i] += 1;
    }
    return floors;
  }

  function computeTable() {
    const cleanUnits = units.map((u, i) => ({
      id: u.id || '',
      title: String(u.title || '').trim() || ('الوحدة ' + AR(i + 1)),
      periods: Math.max(0.5, Math.min(200, Number(u.periods) || 0)),
    })).filter(u => Number.isFinite(u.periods) && u.periods > 0);

    const totalQ = Math.max(5, Math.min(60, Math.round(Number(totalQEl.value) || 20)));
    const rawMarks = Number(totalMarksEl.value);
    const marksClamped = Number.isFinite(rawMarks) ? Math.max(5, Math.min(100, rawMarks)) : 20;
    const markUnitsPerOne = Math.abs(marksClamped * 2 - Math.round(marksClamped * 2)) < 1e-6 ? 2 : 4;
    const totalMarkSteps = Math.round(marksClamped * markUnitsPerOne);
    const exactTotalMarks = totalMarkSteps / markUnitsPerOne;

    const bloom = {
      remember: Math.max(0, Math.min(100, Math.round(Number(bloomEls.remember.value) || 0))),
      understand: Math.max(0, Math.min(100, Math.round(Number(bloomEls.understand.value) || 0))),
      apply: Math.max(0, Math.min(100, Math.round(Number(bloomEls.apply.value) || 0))),
      analyze: Math.max(0, Math.min(100, Math.round(Number(bloomEls.analyze.value) || 0))),
    };
    const bloomVals = [bloom.remember, bloom.understand, bloom.apply, bloom.analyze];
    const bloomSum = bloomVals.reduce((a, b) => a + b, 0);

    if (!cleanUnits.length || bloomSum !== 100) {
      return {ok: false, bloom, bloomSum, totalQ, totalMarks: exactTotalMarks, cleanUnits};
    }

    const periods = cleanUnits.map(u => u.periods);
    const totalPeriods = Math.round(periods.reduce((a, b) => a + b, 0) * 100) / 100;
    const weightTenths = hamiltonAllocate(periods, 1000);
    const rowTotals = hamiltonAllocate(periods, totalQ);
    const colTotals = hamiltonAllocate(bloomVals, totalQ);
    const markStepAlloc = hamiltonAllocate(periods, totalMarkSteps);

    const matrix = rowTotals.map(rq => hamiltonAllocate(bloomVals, rq));
    const ideal = cleanUnits.map((_, i) =>
      bloomVals.map(bw => (periods[i] / totalPeriods) * (bw / 100) * totalQ));

    const maxIter = totalQ * 4 + 16;
    for (let iter = 0; iter < maxIter; iter++) {
      const curCols = [0, 0, 0, 0];
      for (let i = 0; i < matrix.length; i++) {
        for (let j = 0; j < 4; j++) curCols[j] += matrix[i][j];
      }
      const overCols = [];
      const underCols = [];
      for (let j = 0; j < 4; j++) {
        if (curCols[j] > colTotals[j]) overCols.push(j);
        else if (curCols[j] < colTotals[j]) underCols.push(j);
      }
      if (!overCols.length || !underCols.length) break;

      let bestMove = null;
      for (let oi = 0; oi < overCols.length; oi++) {
        const cOver = overCols[oi];
        for (let ui = 0; ui < underCols.length; ui++) {
          const cUnder = underCols[ui];
          for (let r = 0; r < matrix.length; r++) {
            if (matrix[r][cOver] <= 0) continue;
            const score = (matrix[r][cOver] - ideal[r][cOver]) - (matrix[r][cUnder] - ideal[r][cUnder]);
            if (!bestMove || score > bestMove.score) {
              bestMove = {r, cOver, cUnder, score};
            }
          }
        }
      }
      if (!bestMove) break;
      matrix[bestMove.r][bestMove.cOver] -= 1;
      matrix[bestMove.r][bestMove.cUnder] += 1;
    }

    const rows = cleanUnits.map((u, i) => ({
      id: u.id || '',
      title: u.title,
      periods: u.periods,
      weightPct: weightTenths[i] / 10,
      remember: matrix[i][0],
      understand: matrix[i][1],
      apply: matrix[i][2],
      analyze: matrix[i][3],
      questions: rowTotals[i],
      marks: markStepAlloc[i] / markUnitsPerOne,
    }));

    return {
      ok: true,
      bloom,
      bloomSum,
      totalQ,
      totalMarks: exactTotalMarks,
      rows,
      totals: {
        periods: totalPeriods,
        weightPct: 100,
        remember: colTotals[0],
        understand: colTotals[1],
        apply: colTotals[2],
        analyze: colTotals[3],
        questions: totalQ,
        marks: exactTotalMarks,
      },
    };
  }

  function selectedOptionText(sel) {
    const opt = sel && sel.selectedOptions && sel.selectedOptions[0];
    return opt ? opt.textContent.trim() : '';
  }

  function autoTitle() {
    return 'جدول مواصفات ' + selectedOptionText(examTypeEl) + ' — ' + selectedOptionText(subjectEl) + ' — ' + selectedOptionText(gradeEl);
  }

  function setStatus(box, tone, text) {
    if (!box) return;
    if (!text) {
      box.hidden = true;
      box.replaceChildren();
      return;
    }
    box.hidden = false;
    box.className = 'bp-alert' + (tone ? ' bp-alert--' + tone : '');
    box.replaceChildren(el('span', '', text));
  }

  // ---------- Render editable unit inputs ----------
  function renderUnitsEditor() {
    const frag = document.createDocumentFragment();
    units.forEach((u, idx) => {
      const row = el('div', 'bp-unit-row');

      const titleInp = el('input', 'wisaa-input bp-unit-title');
      titleInp.type = 'text';
      titleInp.maxLength = 120;
      titleInp.value = u.title;
      titleInp.placeholder = 'عنوان الوحدة ' + AR(idx + 1);
      titleInp.setAttribute('aria-label', 'عنوان الوحدة رقم ' + AR(idx + 1));
      titleInp.addEventListener('input', () => {
        units[idx].title = titleInp.value;
        renderPreview();
      });

      const periodsInp = el('input', 'wisaa-input bp-unit-periods');
      periodsInp.type = 'number';
      periodsInp.min = '0.5';
      periodsInp.max = '200';
      periodsInp.step = '0.5';
      periodsInp.value = String(u.periods);
      periodsInp.setAttribute('aria-label', 'عدد حصص الوحدة رقم ' + AR(idx + 1));
      periodsInp.addEventListener('input', () => {
        units[idx].periods = Number(periodsInp.value) || 0;
        renderPreview();
      });

      const delBtn = el('button', 'bp-unit-del', '×');
      delBtn.type = 'button';
      delBtn.title = 'حذف الوحدة';
      delBtn.setAttribute('aria-label', 'حذف الوحدة ' + (u.title || AR(idx + 1)));
      delBtn.disabled = units.length <= 1;
      delBtn.addEventListener('click', () => {
        if (units.length <= 1) return;
        units.splice(idx, 1);
        renderUnitsEditor();
        renderPreview();
      });

      row.append(titleInp, periodsInp, delBtn);
      frag.append(row);
    });
    unitsListEl.replaceChildren(frag);
  }

  // ---------- Render Live A4 Preview & Sync Handoffs ----------
  function renderPreview() {
    const res = computeTable();
    const bloom = res.bloom;

    // Bloom sum indicator & presets state
    bloomSumEl.textContent = 'المجموع: ' + AR(res.bloomSum) + '٪';
    bloomSumEl.className = 'bp-sum-badge ' + (res.bloomSum === 100 ? 'bp-sum-badge--ok' : 'bp-sum-badge--bad');

    const sig = [bloom.remember, bloom.understand, bloom.apply, bloom.analyze].join(',');
    document.querySelectorAll('.bp-preset-btn').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.preset === sig);
    });

    if (res.bloomSum !== 100) {
      const diff = 100 - res.bloomSum;
      const hint = diff > 0
        ? 'مجموع الأوزان حاليًا ' + AR(res.bloomSum) + '٪ — أضف ' + AR(diff) + '٪ ليصبح المجموع ١٠٠٪ بالضبط.'
        : 'مجموع الأوزان حاليًا ' + AR(res.bloomSum) + '٪ — أنقص ' + AR(Math.abs(diff)) + '٪ ليصبح المجموع ١٠٠٪ بالضبط.';
      setStatus(bloomWarnEl, 'warn', hint);
      docxBtn.disabled = true;
      aiPromptBtn.disabled = true;
    } else {
      setStatus(bloomWarnEl, '', '');
      docxBtn.disabled = !res.ok;
      aiPromptBtn.disabled = !res.ok;
    }

    // Update header sub-labels for Bloom columns
    $('bp-th-rem').textContent = AR(bloom.remember) + '٪';
    $('bp-th-und').textContent = AR(bloom.understand) + '٪';
    $('bp-th-app').textContent = AR(bloom.apply) + '٪';
    $('bp-th-ana').textContent = AR(bloom.analyze) + '٪';

    // Sheet header metadata
    const curTitle = String(titleEl.value || '').trim() || autoTitle();
    $('bp-pv-title').textContent = curTitle;
    $('bp-pv-meta').textContent = [
      selectedOptionText(stageEl),
      selectedOptionText(gradeEl),
      selectedOptionText(subjectEl),
      selectedOptionText(examTypeEl),
    ].filter(Boolean).join(' · ');

    const school = String(schoolEl.value || '').trim();
    const teacher = String(teacherEl.value || '').trim();
    const orgEl = $('bp-pv-org');
    if (school || teacher) {
      orgEl.hidden = false;
      orgEl.textContent = [
        school ? 'المدرسة: ' + school : '',
        teacher ? 'المعلم/ة: ' + teacher : '',
      ].filter(Boolean).join('   |   ');
    } else {
      orgEl.hidden = true;
      orgEl.textContent = '';
    }

    // Update connected handoff link to /wisaa/builder (full total up to 60 + unit quotas + Bloom weights + marks)
    const builderTotal = Math.max(1, Math.min(60, res.totalQ));
    const qs = new URLSearchParams({
      grade: gradeEl.value,
      subject: subjectEl.value,
      total: String(builderTotal),
      marks: String(res.totalMarks),
      examType: examTypeEl.value,
      title: curTitle.replace(/^جدول مواصفات\s*/, ''),
      bloom: [bloom.remember, bloom.understand, bloom.apply, bloom.analyze].join(','),
    });
    if (res.ok && Array.isArray(res.rows) && res.rows.length) {
      const qSpecs = res.rows.filter(r => r.questions > 0).map(r => ({
        ...(r.id ? {unitId: r.id} : {}),
        title: r.title.slice(0, 80),
        periods: r.periods,
        questions: r.questions,
        marks: r.marks,
        remember: r.remember,
        understand: r.understand,
        apply: r.apply,
        analyze: r.analyze,
      }));
      const encoded = JSON.stringify(qSpecs);
      if (encoded.length <= 1400) qs.set('quotas', encoded);
      try {
        sessionStorage.setItem('wisaa_blueprint_handoff_v1', JSON.stringify({
          at: Date.now(),
          grade: gradeEl.value,
          subject: subjectEl.value,
          examType: examTypeEl.value,
          total: builderTotal,
          marks: res.totalMarks,
          bloom,
          school,
          teacher,
          quotas: qSpecs,
        }));
      } catch { /* ignore */ }
    }
    toBuilderLink.href = '/wisaa/builder?' + qs.toString();

    const tbody = $('bp-pv-tbody');
    const tfoot = $('bp-pv-tfoot');
    const kpis = $('bp-pv-kpis');
    const barsEl = $('bp-pv-bars');

    if (!res.ok) {
      const tr = el('tr');
      const td = el('td', 'bp-table-empty', res.bloomSum !== 100
        ? 'اضبط أوزان المستويات المعرفية ليكون مجموعها ١٠٠٪ لعرض توزيع الجدول.'
        : 'أضف وحدة دراسية واحدة على الأقل مع عدد حصص موجب.');
      td.colSpan = 9;
      tr.append(td);
      tbody.replaceChildren(tr);
      tfoot.replaceChildren();
      kpis.replaceChildren();
      barsEl.replaceChildren();
      return;
    }

    // KPI summary pills
    const perQ = Math.round((res.totalMarks / res.totalQ) * 100) / 100;
    const kpiData = [
      ['عدد الوحدات', AR(res.rows.length)],
      ['مجموع الحصص', fmtNum(res.totals.periods)],
      ['مجموع الأسئلة', AR(res.totals.questions)],
      ['الدرجة الكلية', fmtNum(res.totals.marks)],
      ['متوسط درجة السؤال', fmtNum(perQ)],
    ];
    kpis.replaceChildren(...kpiData.map(([label, val]) => {
      const pill = el('div', 'bp-kpi');
      pill.append(el('span', 'bp-kpi-label', label), el('strong', 'bp-kpi-val', val));
      return pill;
    }));

    // Table body rows
    const bodyFrag = document.createDocumentFragment();
    res.rows.forEach(r => {
      const tr = el('tr');
      const tdTitle = el('td', 'bp-td-title', r.title);
      tr.append(
        tdTitle,
        el('td', 'bp-td-num', fmtNum(r.periods)),
        el('td', 'bp-td-num bp-td-weight', fmtNum(r.weightPct) + '٪'),
        el('td', 'bp-td-num', AR(r.remember)),
        el('td', 'bp-td-num', AR(r.understand)),
        el('td', 'bp-td-num', AR(r.apply)),
        el('td', 'bp-td-num', AR(r.analyze)),
        el('td', 'bp-td-num bp-td-strong', AR(r.questions)),
        el('td', 'bp-td-num bp-td-strong', fmtNum(r.marks))
      );
      bodyFrag.append(tr);
    });
    tbody.replaceChildren(bodyFrag);

    // Table totals footer row
    const ftr = el('tr', 'bp-tr-total');
    ftr.append(
      el('th', 'bp-td-title', 'المجموع الكلي'),
      el('td', 'bp-td-num', fmtNum(res.totals.periods)),
      el('td', 'bp-td-num', '١٠٠٪'),
      el('td', 'bp-td-num', AR(res.totals.remember)),
      el('td', 'bp-td-num', AR(res.totals.understand)),
      el('td', 'bp-td-num', AR(res.totals.apply)),
      el('td', 'bp-td-num', AR(res.totals.analyze)),
      el('td', 'bp-td-num', AR(res.totals.questions)),
      el('td', 'bp-td-num', fmtNum(res.totals.marks))
    );
    tfoot.replaceChildren(ftr);

    // Visual horizontal bar breakdown of unit weights
    const barFrag = document.createDocumentFragment();
    res.rows.forEach((r, idx) => {
      const item = el('div', 'bp-bar-item');
      const head = el('div', 'bp-bar-head');
      head.append(
        el('span', 'bp-bar-name', r.title),
        el('span', 'bp-bar-meta', fmtNum(r.weightPct) + '٪ — ' + nQAr(r.questions) + ' — ' + nMarkAr(r.marks))
      );
      const track = el('div', 'bp-bar-track');
      const fill = el('div', 'bp-bar-fill bp-bar-fill--' + BAR_TONES[idx % BAR_TONES.length]);
      fill.style.inlineSize = Math.max(2, Math.min(100, r.weightPct)) + '%';
      track.append(fill);
      item.append(head, track);
      barFrag.append(item);
    });
    barsEl.replaceChildren(barFrag);

    if (!aiCardEl.hidden) {
      aiTextarea.value = buildAiPrompt(res);
    }
  }

  // ---------- Structured Arabic AI Prompt Builder ----------
  function buildAiPrompt(res) {
    const title = String(titleEl.value || '').trim() || autoTitle();
    const lines = [
      'أنت خبير قياس وتقويم تربوي للمنهج السعودي.',
      'أنشئ مسودة أسئلة أصلية للمراجعة المعلمية مطابقة تمامًا لجدول المواصفات التالي:',
      '- العنوان: ' + title,
      '- المرحلة والصف: ' + selectedOptionText(stageEl) + ' — ' + selectedOptionText(gradeEl),
      '- المادة ونوع الاختبار: ' + selectedOptionText(subjectEl) + ' (' + selectedOptionText(examTypeEl) + ')',
      '- إجمالي الأسئلة: ' + res.totalQ + ' سؤالًا | الدرجة الكلية: ' + res.totalMarks + ' درجة',
      '- أوزان بلوم: تذكر ' + res.bloom.remember + '% | فهم ' + res.bloom.understand + '% | تطبيق ' + res.bloom.apply + '% | تحليل وتقويم ' + res.bloom.analyze + '%',
      '',
      'التوزيع الدقيق للأسئلة حسب الوحدات والمستويات المعرفية:',
    ];
    res.rows.forEach((r, idx) => {
      lines.push(
        (idx + 1) + '. ' + r.title + ' (الوزن ' + r.weightPct + '% — المجموع: ' + r.questions + ' أسئلة — الدرجة: ' + r.marks + '): '
        + 'تذكر (' + r.remember + ')، فهم (' + r.understand + ')، تطبيق (' + r.apply + ')، تحليل وتقويم (' + r.analyze + ').'
      );
    });
    lines.push(
      '',
      'متطلبات الصياغة:',
      '- اكتب أسئلة اختيار من متعدد من ٤ بدائل (أ، ب، ج، د) بلغة عربية فصيحة خالية من الغموض.',
      '- اذكر بجانب كل سؤال اسم الوحدة والمستوى المعرفي (تذكر/فهم/تطبيق/تحليل وتقويم) والإجابة الصحيحة مع تعليل موجز للمعلم.',
      '- التزم بالعدد المحدد لكل خلية بدقة، ولا تنسخ أسئلة رسمية محمية.'
    );
    return lines.join('\n');
  }

  // ---------- Auto-load real Wisa'a units from GET /api/wisaa/blueprint/facets ----------
  async function loadWisaaUnits() {
    const btn = $('bp-load-units');
    btn.disabled = true;
    setStatus(unitsStatusEl, '', 'جارٍ تحميل وحدات المادة من بنك وِساع…');
    try {
      if (!facetsCache) {
        const r = await fetch('/api/wisaa/blueprint/facets', {credentials: 'same-origin', headers: {Accept: 'application/json'}});
        if (!r.ok) throw new Error('facets_failed');
        facetsCache = await r.json();
      }
      const gId = gradeEl.value;
      const sId = subjectEl.value;
      const matched = (facetsCache.units || []).filter(u => u.gradeId === gId && u.subject === sId);
      if (matched.length) {
        // Assign clean realistic period estimates (4..10) reflecting relative unit depth in the bank.
        const maxItems = Math.max(1, ...matched.map(u => u.itemCount || 1));
        units = matched.map(u => {
          const est = Math.max(3, Math.min(10, Math.round(3 + ((u.itemCount || 1) / maxItems) * 7)));
          return {id: u.id, title: u.title, periods: est};
        });
        renderUnitsEditor();
        renderPreview();
        const totalBankItems = matched.reduce((acc, u) => acc + (u.itemCount || 0), 0);
        setStatus(
          unitsStatusEl,
          'ok',
          'تم تحميل ' + AR(matched.length) + ' وحدات حقيقية من وِساع (' + AR(totalBankItems) + ' سؤالًا متاحًا في البنك). يمكنك تعديل عدد الحصص بما يوافق خطتك الدراسية.'
        );
      } else {
        // Honest guidance with clickable quick-load combinations from the real bank.
        unitsStatusEl.hidden = false;
        unitsStatusEl.className = 'bp-alert bp-alert--warn';
        const wrap = el('div', 'bp-status-col');
        wrap.append(el('span', '', 'لا توجد وحدات مسجّلة في بنك وِساع حاليًا لـ ' + selectedOptionText(subjectEl) + ' (' + selectedOptionText(gradeEl) + '). يمكنك تعديل الوحدات يدويًا هنا، أو تجربة نطاق متاح في البنك:'));
        const chips = el('div', 'bp-mini-chips');
        const pairs = new Map();
        (facetsCache.units || []).forEach(u => {
          const k = u.gradeId + '|' + u.subject;
          if (!pairs.has(k)) pairs.set(k, {gradeId: u.gradeId, subject: u.subject, count: 0});
          pairs.get(k).count += 1;
        });
        const gradeMap = new Map((facetsCache.grades || []).map(g => [g.id, g]));
        const subjMap = new Map((facetsCache.subjects || []).map(s => [s.id, s]));
        pairs.forEach(p => {
          const g = gradeMap.get(p.gradeId);
          const s = subjMap.get(p.subject);
          if (!g || !s) return;
          const b = el('button', 'bp-mini-chip', g.ar + ' · ' + s.short + ' (' + AR(p.count) + ')');
          b.type = 'button';
          b.addEventListener('click', () => {
            stageEl.value = g.stage;
            gradeEl.value = g.id;
            subjectEl.value = s.id;
            loadWisaaUnits();
          });
          chips.append(b);
        });
        wrap.append(chips);
        unitsStatusEl.replaceChildren(wrap);
      }
    } catch {
      setStatus(unitsStatusEl, 'warn', 'تعذر تحميل وحدات وِساع الآن. تحقق من الاتصال ثم أعد المحاولة.');
    } finally {
      btn.disabled = false;
    }
  }

  // ---------- Word (.docx) Export ----------
  async function downloadDocx() {
    const res = computeTable();
    if (!res.ok) {
      setStatus(exportStatusEl, 'warn', 'تأكد من تساوي مجموع أوزان بلوم مع ١٠٠٪ ووجود وحدة واحدة على الأقل قبل التصدير.');
      return;
    }
    docxBtn.disabled = true;
    setStatus(exportStatusEl, '', 'جارٍ إنشاء ملف Word (.docx)…');
    try {
      const payload = {
        title: String(titleEl.value || '').trim() || autoTitle(),
        stageAr: selectedOptionText(stageEl),
        gradeAr: selectedOptionText(gradeEl),
        subjectAr: selectedOptionText(subjectEl),
        examType: examTypeEl.value,
        examTypeAr: selectedOptionText(examTypeEl),
        school: String(schoolEl.value || '').trim(),
        teacher: String(teacherEl.value || '').trim(),
        totalQuestions: res.totalQ,
        totalMarks: res.totalMarks,
        bloom: res.bloom,
        units: units.map((u, i) => ({
          title: String(u.title || '').trim() || ('الوحدة ' + AR(i + 1)),
          periods: Math.max(0.5, Number(u.periods) || 0),
        })),
      };
      const r = await fetch('/api/wisaa/blueprint/export.docx', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(payload),
      });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        setStatus(exportStatusEl, 'warn', d.messageAr || 'تعذر إنشاء ملف Word. أعد المحاولة.');
        return;
      }
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const a = el('a');
      a.href = url;
      a.download = 'wisaa-table-of-specs.docx';
      document.body.append(a);
      a.click();
      setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
      setStatus(exportStatusEl, 'ok', 'تم تنزيل جدول المواصفات بصيغة Word (wisaa-table-of-specs.docx) بنجاح ✓');
    } catch {
      setStatus(exportStatusEl, 'warn', 'تعذر الاتصال بالخادم أثناء تنزيل ملف Word.');
    } finally {
      docxBtn.disabled = false;
    }
  }

  // ---------- Event Listeners ----------
  stageEl.addEventListener('change', () => {
    const st = stageEl.value;
    const curOpt = gradeEl.selectedOptions[0];
    if (!curOpt || curOpt.dataset.stage !== st) {
      const firstInStage = gradeEl.querySelector('option[data-stage="' + st + '"]');
      if (firstInStage) gradeEl.value = firstInStage.value;
    }
    renderPreview();
  });

  gradeEl.addEventListener('change', () => {
    const opt = gradeEl.selectedOptions[0];
    if (opt && opt.dataset.stage) stageEl.value = opt.dataset.stage;
    renderPreview();
  });

  subjectEl.addEventListener('change', () => {
    renderPreview();
  });

  examTypeEl.addEventListener('change', () => {
    renderPreview();
  });

  titleEl.addEventListener('input', () => {
    titleTouched = true;
    renderPreview();
  });

  [schoolEl, teacherEl, totalQEl, totalMarksEl, bloomEls.remember, bloomEls.understand, bloomEls.apply, bloomEls.analyze].forEach(inp => {
    inp.addEventListener('input', renderPreview);
  });

  document.querySelectorAll('.bp-preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const parts = String(btn.dataset.preset || '').split(',').map(Number);
      if (parts.length !== 4) return;
      bloomEls.remember.value = String(parts[0]);
      bloomEls.understand.value = String(parts[1]);
      bloomEls.apply.value = String(parts[2]);
      bloomEls.analyze.value = String(parts[3]);
      renderPreview();
    });
  });

  $('bp-add-unit').addEventListener('click', () => {
    if (units.length >= 30) {
      setStatus(unitsStatusEl, 'warn', 'الحد الأقصى للوحدات في جدول المواصفات هو ٣٠ وحدة.');
      return;
    }
    units.push({title: 'الوحدة ' + AR(units.length + 1), periods: 4});
    renderUnitsEditor();
    renderPreview();
  });

  $('bp-load-units').addEventListener('click', loadWisaaUnits);

  $('bp-reset-btn').addEventListener('click', () => {
    units = DEFAULT_UNITS.map(u => ({...u}));
    totalQEl.value = '20';
    totalMarksEl.value = '20';
    bloomEls.remember.value = '30';
    bloomEls.understand.value = '30';
    bloomEls.apply.value = '25';
    bloomEls.analyze.value = '15';
    schoolEl.value = '';
    teacherEl.value = '';
    titleTouched = false;
    titleEl.value = '';
    setStatus(unitsStatusEl, '', '');
    setStatus(exportStatusEl, '', '');
    renderUnitsEditor();
    renderPreview();
  });

  printBtn.addEventListener('click', () => {
    window.print();
  });

  docxBtn.addEventListener('click', downloadDocx);

  async function copyAiPrompt() {
    const res = computeTable();
    if (!res.ok) return;
    const text = buildAiPrompt(res);
    aiTextarea.value = text;
    aiCardEl.hidden = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        setStatus(exportStatusEl, 'ok', 'تم نسخ موجّه الذكاء الاصطناعي وفق جدول المواصفات ✓ يمكنك لصقه أو فتح معالج الإنشاء.');
      } else {
        setStatus(exportStatusEl, 'ok', 'تم تجهيز موجّه الذكاء الاصطناعي أدناه — انسخه يدويًا من المربع.');
      }
    } catch {
      setStatus(exportStatusEl, 'ok', 'تم تجهيز موجّه الذكاء الاصطناعي أدناه — انسخه يدويًا من المربع.');
    }
  }

  aiPromptBtn.addEventListener('click', copyAiPrompt);
  $('bp-ai-copy-btn').addEventListener('click', copyAiPrompt);
  $('bp-ai-close-btn').addEventListener('click', () => { aiCardEl.hidden = true; });
  const aiGenBtn = $('bp-ai-generate-btn');
  const aiGenOut = $('bp-ai-gen-out');
  aiGenBtn?.addEventListener('click', async () => {
    const res = computeTable();
    if (!res.ok || !aiGenOut) return;
    aiGenBtn.disabled = true;
    aiGenOut.hidden = false;
    aiGenOut.replaceChildren(el('p', 'bp-hint', 'جارٍ توليد أسئلة مطابقة لجدول المواصفات…'));
    try {
      const unitTopics = res.rows.map(x => x.title).filter(Boolean).join('، ');
      const r = await fetch('/api/wisaa/content/generate', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          grade: selectedOptionText(gradeEl),
          subject: selectedOptionText(subjectEl),
          topic: unitTopics || autoTitle(),
          count: Math.min(12, res.totalQ),
          types: ['mcq', 'true_false', 'short_answer'],
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !Array.isArray(d.questions) || !d.questions.length) {
        aiGenOut.replaceChildren(el('div', 'bp-alert bp-alert--warn', d.messageAr || 'تعذّر التوليد حاليًا؛ يمكنك نسخ الموجّه أو استخدام مُجمّع البنك.'));
        return;
      }
      const list = el('ol', 'bp-ai-qlist');
      d.questions.forEach(q => {
        const li = el('li', 'bp-ai-qitem');
        li.append(el('strong', '', q.stem || ''));
        if (Array.isArray(q.options) && q.options.length) {
          li.append(el('small', 'bp-hint', q.options.map(o => (typeof o === 'object' ? o.text : o)).join(' · ')));
        }
        list.append(li);
      });
      const openCreateBtn = el('button', 'wisaa-btn wisaa-btn--primary bp-btn-sm', 'نقل الأسئلة إلى معالج الإنشاء ←');
      openCreateBtn.type = 'button';
      openCreateBtn.addEventListener('click', () => {
        try {
          sessionStorage.setItem('wisaa_blueprint_generated_v1', JSON.stringify({
            title: String(titleEl.value || '').trim() || autoTitle(),
            stage: stageEl.value,
            stageLabel: selectedOptionText(stageEl),
            grade: gradeEl.value,
            gradeLabel: selectedOptionText(gradeEl),
            subject: subjectEl.value,
            subjectLabel: selectedOptionText(subjectEl),
            school: String(schoolEl.value || '').trim(),
            teacher: String(teacherEl.value || '').trim(),
            note: d.note || '',
            source: d.source || 'ai',
            questions: d.questions,
          }));
        } catch {}
        location.href = '/wisaa/create';
      });
      aiGenOut.replaceChildren(
        el('div', 'bp-alert bp-alert--ok', d.note || ('تم توليد ' + nQAr(d.questions.length) + ' وفق جدول المواصفات.')),
        list,
        openCreateBtn
      );
    } catch {
      aiGenOut.replaceChildren(el('div', 'bp-alert bp-alert--warn', 'تعذّر الاتصال بالخادم أثناء توليد الأسئلة.'));
    } finally {
      aiGenBtn.disabled = false;
    }
  });

  // Date stamp
  const dateEl = $('bp-pv-date');
  if (dateEl) {
    try {
      dateEl.textContent = new Date().toLocaleDateString('ar-SA', {year: 'numeric', month: 'long', day: 'numeric'});
    } catch {
      dateEl.textContent = new Date().toISOString().slice(0, 10);
    }
  }

  // Initial render (keep title input clean with placeholder; preview reflects computed title)
  renderUnitsEditor();
  renderPreview();
})();
