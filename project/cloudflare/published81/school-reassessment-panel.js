function mountSchoolReassessments(report, api, query, grades, subjects, options = {}) {
  const endpoint = options.endpoint ?? '/api/school';
  const node = (tag, label, className) => {
    const element = document.createElement(tag);
    if (label) element.textContent = label;
    if (className) element.className = className;
    return element;
  };
  const number = new Intl.NumberFormat('ar-SA', { maximumFractionDigits: 1 });
  const date = new Intl.DateTimeFormat('ar-SA-u-ca-gregory', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'Asia/Riyadh' });
  const format = value => value == null ? '—' : number.format(value);
  const percent = value => value == null ? '—' : format(value) + '٪';
  const points = value => value == null ? '—' : format(value) + ' نقطة مئوية';
  const scope = pair => [grades[pair.grade], subjects[pair.subject], date.format(pair.createdAt)].join(' · ');
  const section = node('section', '', 'school-panel no-print');
  const actions = node('div', '', 'school-actions');
  const notice = node('p', '', 'muted');
  const detail = node('div');
  notice.setAttribute('role', 'status');
  section.append(node('h2', 'مقارنة إعادة القياس'),
    node('p', 'تظهر المقارنة بعد مشاركة القياسين ووجود خمسة سجلات بأسماء مختلفة سلّمت كليهما. تُطبّق الفترة على تاريخ إنشاء إعادة القياس.', 'scope-note'),
    actions, notice, detail);
  report.append(section);
  let version = 0;

  function button(label, run) {
    const control = node('button', label);
    control.type = 'button';
    control.addEventListener('click', event => {
      event.stopPropagation();
      void run();
    });
    return control;
  }

  async function request(params, waiting, onSuccess, onError) {
    const current = ++version;
    detail.replaceChildren();
    notice.textContent = waiting;
    try {
      const result = await api('/reassessments' + query(params));
      if (section.isConnected && version === current) onSuccess(result);
    } catch (error) {
      if (section.isConnected && version === current) {
        notice.textContent = error.code === 'comparison_not_available'
          ? 'لم تعد المقارنة متاحة في هذا النطاق. حدّث القائمة للتحقق من المشاركة.' : error.message;
        onError?.();
      }
    }
  }

  function show(value) {
    notice.textContent = '';
    const title = node('h3', 'نتيجة المقارنة');
    title.tabIndex = -1;
    detail.append(title, node('p', scope(value)), node('p', 'القياس الأول: ' + date.format(value.baselineCreatedAt)));
    const context = 'سجلات سلّمت القياسين: ' + format(value.matchedCount) + ' · بانتظار إعادة القياس: ' + format(value.pendingCount);
    detail.append(node('p', context), node('p',
      'متوسط نسب المهارات المتساوية في الوزن: ' + percent(value.beforePercent) + ' ← ' + percent(value.afterPercent) + ' · ' + points(value.delta)),
      node('p', value.independentCheck
        ? 'أسئلة إعادة القياس مختلفة ضمن التكليفات المرتبطة. الفرق وصفي ولا يثبت تكافؤ الصعوبة أو أثر التدريس.'
        : 'الفرق وصفي. لم يُتحقق من استقلال الأسئلة ضمن سلسلة التكليفات.', 'scope-note'));
    if (value.skills.length) {
      const wrap = node('div', '', 'school-table-wrap');
      const table = node('table');
      const headings = table.createTHead().insertRow();
      for (const label of ['المهارة', 'القياس الأول', 'إعادة القياس', 'الفرق']) {
        const cell = node('th', label);
        cell.scope = 'col';
        headings.append(cell);
      }
      const body = table.createTBody();
      const rate = (score, total, ratio) => total ? format(score) + ' من ' + format(total) + ' · ' + percent(ratio) : '—';
      for (const skill of value.skills) {
        const row = body.insertRow();
        for (const text of [skill.name,
          rate(skill.beforeCorrect, skill.beforeOpportunities, skill.beforePercent),
          rate(skill.afterCorrect, skill.afterOpportunities, skill.afterPercent), points(skill.delta)]) row.insertCell().textContent = text;
      }
      wrap.append(table);
      detail.append(wrap);
    }
    const download = node('a', 'تنزيل مقارنة القياسين CSV');
    download.href = endpoint + '/reassessments' + query({ followup: value.id, format: 'csv' });
    detail.append(download);
    title.focus();
  }

  function load(page = 1) {
    actions.replaceChildren(button('تحديث قائمة المقارنات', () => load()));
    setPortfolioPairs([], 'جارٍ تحميل الأزواج المتاحة…');
    return request({ page }, 'جارٍ تحميل المقارنات…', list => {
      notice.textContent = list.comparisons.length
        ? 'اختر إعادة قياس لعرض النتيجة.' : 'لا توجد أزواج قياس مشترَكة في هذا النطاق.';
      if (list.comparisons.length) {
        const picker = node('select');
        picker.setAttribute('aria-label', 'اختر إعادة القياس');
        const placeholder = node('option', 'اختر إعادة القياس');
        placeholder.value = '';
        placeholder.disabled = true;
        placeholder.selected = true;
        picker.append(placeholder);
        for (const pair of list.comparisons) {
          const option = node('option', scope(pair));
          option.value = pair.id;
          picker.append(option);
        }
        picker.addEventListener('change', () => {
          void request({ followup: picker.value }, 'جارٍ مطابقة نتائج القياسين…', show);
        });
        actions.append(picker);
      }
      if (page > 1) actions.append(button('المقارنات السابقة', () => load(page - 1)));
      if (list.hasMore) actions.append(button('مقارنات أخرى', () => load(page + 1)));
      setPortfolioPairs(list.comparisons, 'لا توجد أزواج مؤهلة في هذه الصفحة ضمن التصفية الحالية.');
    }, () => setPortfolioPairs([], 'تعذّر تحميل الأزواج. حدّث قائمة المقارنات للمحاولة مجددًا.'));
  }

  function mountPortfolio() {
    const title = 'المحفظة الأسبوعية لمنسق المدرسة';
    const method = 'المتوسط يحسب نسب المهارات المشتركة بأوزان متساوية للسجلات التي سلّمت القياسين. الفرق وصفي ولا يثبت تكافؤ الصعوبة أو أثر التدريس.';
    const schoolName = options.schoolName ?? report.querySelector('.school-head h1')?.textContent ?? '';
    const filterForm = options.filterForm ?? report.parentElement.querySelector('#school-filters');
    const appliedQuery = query();
    const applied = new URLSearchParams(appliedQuery);
    const from = applied.get('from');
    const to = applied.get('to');
    const period = [from && 'من ' + from, to && 'إلى ' + to].filter(Boolean).join(' ') ||
      (applied.get('days') ? 'آخر ' + format(Number(applied.get('days'))) + ' يومًا' : 'كل التواريخ');
    const grade = grades[applied.get('grade')] || 'كل الصفوف';
    const subject = subjects[applied.get('subject')] || 'كل المواد';
    const portfolio = node('section', '', 'school-panel no-print');
    portfolio.id = 'school-weekly-portfolio';
    const status = node('p', 'اعرض المقارنات المشترَكة أعلاه لاختيار أزواج المحفظة.', 'muted');
    status.id = 'school-weekly-portfolio-status';
    status.setAttribute('role', 'status');
    const editor = node('div');
    const pairFields = node('div', '', 'school-fields');
    const followupFields = node('div', '', 'school-fields');
    const output = node('div');
    const generateButton = button('إنشاء المحفظة', generate);
    generateButton.id = 'school-weekly-portfolio-generate';
    generateButton.className = 'primary';
    const generateActions = node('div', '', 'school-actions');
    generateActions.append(generateButton);
    editor.hidden = true;
    editor.append(pairFields, node('h3', 'متابعة الأسبوع (اختيارية)'), followupFields,
      node('p', 'تبقى الاختيارات في هذه الصفحة فقط وتظهر في التصدير. تُمسح عند تحديث القائمة أو تغيير التصفية.', 'scope-note'),
      generateActions);
    portfolio.append(node('h2', title),
      node('p', 'اختر حتى ثلاثة أزواج من صفحة المقارنات الحالية. لتحديد أسبوع، اضبط تاريخي البداية والنهاية في تصفية المدرسة.'),
      node('p', 'تاريخ إنشاء إعادة القياس · ' + [period, grade, subject].join(' · '), 'scope-note'),
      editor, status, output);
    report.append(portfolio);

    let visible = new Map();
    let listMessage = status.textContent;
    let revision = 0;
    const pairPickers = Array.from({ length: 3 }, (_, index) => {
      const picker = select(pairFields, 'زوج القياس ' + number.format(index + 1), 'اختر زوجًا', updateSelection);
      picker.id = 'school-weekly-portfolio-pair-' + (index + 1);
      return picker;
    });
    const followup = [
      ['الدور المسؤول', ['منسق المدرسة', 'معلم المادة', 'فريق التحسين المدرسي']],
      ['قرار المتابعة', ['مواصلة التدخل', 'تعديل التدخل', 'جدولة إعادة قياس', 'مراجعة أسئلة القياس']],
      ['مرجع الدليل', ['ملخص إعادة القياس', 'سجل تنفيذ التدخل', 'محضر متابعة الفريق']],
    ].map(([label, choices]) => {
      const picker = select(followupFields, label, 'اختياري', updateSelection);
      for (const choice of choices) picker.add(new Option(choice, choice));
      return { label, picker };
    });
    const dueLabel = node('label', 'موعد متابعة القرار');
    const dueDate = node('input');
    dueDate.type = 'date';
    dueDate.addEventListener('change', updateSelection);
    dueLabel.append(dueDate);
    followupFields.append(dueLabel);
    followup.push({ label: 'موعد متابعة القرار', picker: dueDate });
    let unapplied = filtersEdited();
    filterForm?.addEventListener('input', onFilterEdit);
    filterForm?.addEventListener('change', onFilterEdit);

    function select(container, labelText, placeholder, onChange) {
      const label = node('label', labelText);
      const picker = node('select');
      picker.add(new Option(placeholder, ''));
      picker.addEventListener('change', onChange);
      label.append(picker);
      container.append(label);
      return picker;
    }

    function filtersEdited() {
      return [...(filterForm?.elements ?? [])].some(control =>
        control.name && control.value !== (applied.get(control.name) ?? ''));
    }

    function current(token) {
      return portfolio.isConnected && token === revision && query() === appliedQuery && !filtersEdited();
    }

    function onFilterEdit() {
      const edited = filtersEdited();
      if (edited === unapplied) return;
      unapplied = edited;
      resetEditor();
    }

    function resetEditor() {
      revision++;
      output.replaceChildren();
      for (const picker of pairPickers) {
        picker.options.length = 1;
        picker.value = '';
        for (const pair of visible.values()) picker.add(new Option(scope(pair), pair.id));
      }
      for (const { picker } of followup) picker.value = '';
      editor.hidden = unapplied || !visible.size;
      generateButton.disabled = true;
      status.textContent = unapplied ? 'اعرض نتائج المدرسة لتطبيق التصفية الجديدة قبل إنشاء المحفظة.'
        : visible.size ? 'اختر أزواج القياس التي تريد إدراجها.' : listMessage;
    }

    function selectedPairs() {
      return [...new Set(pairPickers.map(picker => picker.value))].filter(id => visible.has(id));
    }

    function updateSelection() {
      revision++;
      output.replaceChildren();
      const selected = selectedPairs();
      for (const picker of pairPickers) {
        for (const option of picker.options) option.disabled = option.value !== picker.value && selected.includes(option.value);
      }
      generateButton.disabled = !selected.length;
      status.textContent = selected.length ? 'المقارنات المختارة: ' + format(selected.length) : 'اختر أزواج القياس التي تريد إدراجها.';
    }

    async function readPair(id) {
      // The detail route reapplies the dashboard filters and server-side sharing and access checks.
      const value = await api('/reassessments' + query({ followup: id }));
      if (value?.id !== id) throw Error('unexpected_comparison');
      const { grade, subject, baselineCreatedAt, createdAt, matchedCount, pendingCount,
        beforePercent, afterPercent, delta, independentCheck } = value;
      const skillCounts = value.skills.map(skill => [skill.name, skill.group, skill.beforeCorrect,
        skill.beforeOpportunities, skill.afterCorrect, skill.afterOpportunities]);
      return { id, grade, subject, baselineCreatedAt, createdAt, matchedCount, pendingCount,
        beforePercent, afterPercent, delta, independentCheck, skillCounts };
    }

    async function generate() {
      const ids = selectedPairs();
      if (!ids.length || !current(revision)) return;
      const token = ++revision;
      output.replaceChildren();
      generateButton.disabled = true;
      status.textContent = 'جارٍ التحقق من الأزواج المختارة وتحميل نتائجها…';
      const results = await Promise.allSettled(ids.map(readPair));
      if (!current(token)) return;
      generateButton.disabled = false;
      const pairs = results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
      if (!pairs.length) {
        status.textContent = 'تعذّر إدراج أي مقارنة. أعد المحاولة أو حدّث القائمة للتحقق من الأزواج المتاحة.';
        return;
      }
      const missing = ids.length - pairs.length;
      const coverage = 'المقارنات المدرجة: ' + format(pairs.length) + ' من ' + format(ids.length)
        + (missing ? ' · تعذّر إدراج ' + format(missing) + ' بسبب تغيّر الإتاحة أو تعذّر التحميل.' : '');
      status.textContent = coverage;
      showPortfolio(token, pairs, coverage, followup.map(({ picker }) => picker.value));
    }

    async function verifyPortfolio(token, pairs) {
      if (!current(token)) return false;
      const fresh = await Promise.allSettled(pairs.map(pair => readPair(pair.id)));
      if (!current(token)) return false;
      let message;
      if (fresh.some(result => result.status === 'rejected')) {
        message = 'تعذّر التحقق من أحد الأزواج قبل التصدير. أعد إنشاء المحفظة للتحقق من الأزواج المتاحة.';
      } else if (fresh.some((result, index) => JSON.stringify(result.value) !== JSON.stringify(pairs[index]))) {
        message = 'تغيّرت نتائج أحد الأزواج. أعد إنشاء المحفظة قبل التصدير.';
      }
      if (!message) return true;
      revision++;
      output.replaceChildren();
      status.textContent = message;
      generateButton.focus();
      return false;
    }

    function showPortfolio(token, pairs, coverage, notes) {
      const generated = date.format(Date.now());
      const evidenceLinks = pairs.map(pair => new URL(endpoint + '/reassessments' + query({
        followup: pair.id, format: 'csv',
      }), location.origin).href);
      const article = node('article', '', 'school-report');
      article.id = 'school-weekly-portfolio-result';
      article.lang = 'ar';
      article.dir = 'rtl';
      const heading = node('header', '', 'school-head');
      heading.append(node('h2', title), node('p', schoolName + ' · نافس'));
      article.append(heading, node('p', 'الفترة حسب تاريخ إنشاء إعادة القياس · ' + [period, grade, subject].join(' · ')),
        node('p', 'أُعدّت في ' + generated + ' بتوقيت الرياض · ' + coverage));
      const independence = pair => pair.independentCheck ? 'تم التحقق من اختلاف الأسئلة' : 'لم يُتحقق من اختلاف الأسئلة';
      pairs.forEach((pair, index) => {
        const card = node('section');
        card.setAttribute('data-pdf-keep', '');
        const evidence = node('a', 'دليل المهارات للمقارنة ' + format(index + 1) + ' (CSV)');
        evidence.href = evidenceLinks[index];
        evidence.dataset.portfolioEvidence = '';
        card.append(node('h3', 'المقارنة ' + format(index + 1) + ' · ' + grades[pair.grade] + ' · ' + subjects[pair.subject]),
          node('p', 'القياس الأول: ' + date.format(pair.baselineCreatedAt) + ' · إعادة القياس: ' + date.format(pair.createdAt)),
          node('p', 'سجلات سلّمت القياسين: ' + format(pair.matchedCount) + ' · بانتظار إعادة القياس: ' + format(pair.pendingCount)),
          node('p', 'متوسط القياس الأول: ' + percent(pair.beforePercent) + ' · متوسط إعادة القياس: ' + percent(pair.afterPercent)
            + ' · الفرق: ' + points(pair.delta)), node('p', independence(pair), 'scope-note'), evidence);
        article.append(card);
      });
      if (notes.some(Boolean)) {
        const summary = node('section');
        summary.setAttribute('data-pdf-keep', '');
        summary.append(node('h3', 'متابعة الأسبوع'));
        notes.forEach((value, index) => {
          if (value) summary.append(node('p', followup[index].label + ': ' + value));
        });
        article.append(summary);
      }
      article.append(node('p', method, 'school-print-note'));

      const exportActions = node('div', '', 'school-actions');
      const exportStatus = node('p', '', 'muted');
      exportStatus.setAttribute('role', 'status');
      let exporting = false;
      const runExport = async action => {
        if (!current(token) || exporting) return;
        exporting = true;
        exportStatus.textContent = 'جارٍ إعادة التحقق من الأزواج وتجهيز التصدير…';
        try {
          await action();
          if (current(token)) exportStatus.textContent = '';
        } catch {
          if (current(token)) exportStatus.textContent = 'تعذّر تصدير المحفظة. أعد المحاولة.';
        } finally {
          exporting = false;
        }
      };
      const print = button('طباعة المحفظة A4', () => runExport(() => window.NafsExport.print({
        html: article.outerHTML, title, styles: ['/easy-school.css'], current: () => current(token),
        authorize: () => verifyPortfolio(token, pairs),
      })));
      print.id = 'school-weekly-portfolio-print';
      const csv = button('تنزيل المحفظة CSV', () => runExport(async () => {
        const { exportPlanCsv } = await import('/school-plan-model.js');
        if (!await verifyPortfolio(token, pairs)) return;
        const rows = [
          ['المدرسة', 'وقت إعداد المحفظة (الرياض)', 'من تاريخ', 'إلى تاريخ', 'تصفية الصف', 'تصفية المادة', 'تغطية المحفظة',
            'الصف', 'المادة', 'القياس الأول (الرياض)', 'إعادة القياس (الرياض)', 'سلّموا القياسين', 'بانتظار إعادة القياس',
            'متوسط القياس الأول ٪', 'متوسط إعادة القياس ٪', 'الفرق بالنقاط المئوية', 'اختلاف الأسئلة',
            ...followup.map(({ label }) => label), 'رابط دليل المهارات CSV', 'ملاحظة تفسيرية'],
          ...pairs.map((pair, index) => [schoolName, generated, from, to, grade, subject, coverage, grades[pair.grade], subjects[pair.subject],
            date.format(pair.baselineCreatedAt), date.format(pair.createdAt), pair.matchedCount, pair.pendingCount,
            pair.beforePercent, pair.afterPercent, pair.delta, independence(pair), ...notes, evidenceLinks[index], method]),
        ];
        const link = node('a');
        const url = URL.createObjectURL(new Blob([exportPlanCsv(rows)], { type: 'text/csv;charset=utf-8' }));
        link.href = url;
        link.download = 'محفظة-نافس-الأسبوعية.csv';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }));
      csv.id = 'school-weekly-portfolio-csv';
      exportActions.append(print, csv);
      output.append(article, exportActions, exportStatus);
    }

    return (pairs, message) => {
      visible = new Map(pairs.map(pair => [pair.id, pair]));
      listMessage = message;
      resetEditor();
    };
  }

  const setPortfolioPairs = mountPortfolio();
  actions.append(button('عرض المقارنات المشترَكة', () => load()));
}
