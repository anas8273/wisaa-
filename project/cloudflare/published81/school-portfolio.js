(() => {
  'use strict';
  const sections = [
    ['overview','التعريف بنافس','عرّف بفترة عمل المدرسة والمنسق المسؤول.','تجمع المدرسة في هذا الملف ما خططت له وما نفذته في القراءة والرياضيات والعلوم، مع فصل نتائج التدريب الصفي عن نتائج الاختبار الوطني.'],
    ['goals','أهداف المدرسة','حدّد هدفًا ومؤشرًا وموعدًا للمراجعة.','ابدأ من مهارة قابلة للملاحظة. حدّد أداء البداية، ثم الهدف ودليل التحقق في قياس مستقل.'],
    ['groups','الصفوف المستهدفة','أضف الفصول المشاركة دون أسماء الطلاب.','الثالث الابتدائي: القراءة والرياضيات فقط. السادس الابتدائي والثالث المتوسط: القراءة والرياضيات والعلوم (وفق إطار نافس ٢٠٢٦).'],
    ['skills','مهارات الاختبار','لخّص المهارات ذات الأولوية في المدرسة.','يرتبط هذا القسم بالمهارات المقاسة في المشاركات الصفية المؤهلة خلال آخر ٩٠ يومًا.'],
    ['guides','أدلة التطبيق','دوّن تعليمات التطبيق وتوزيع الوقت داخل المدرسة.','اضبط زمن التدريب، ووضّح متى يكون القياس دون مساعدة، ومتى يُستخدم الشرح في التدريب العلاجي.'],
    ['preparation','التهيئة والاستعداد','وثّق لقاءات التهيئة للمعلمين والطلاب والأسرة.','ركّز على فهم صياغة السؤال وإدارة الوقت والتعامل مع ورقة الإجابة دون قلق.'],
    ['mock','الاختبارات المحاكية','سجّل خطة النماذج المحاكية ومواعيدها.','تُنفذ المحاكاة بأسئلة متوازنة، ثم تُقرأ الفجوات على مستوى المهارة لا الدرجة الكلية فقط.'],
    ['answer','ورقة الإجابة','دوّن طريقة تدريب الطلاب على التظليل والمراجعة.','يتدرّب الطالب على مطابقة رقم السؤال مع الخيار، ومراجعة الأسئلة المؤجلة قبل التسليم.'],
    ['worksheets','أوراق العمل','حدّد كيف تُستخدم أوراق المهارات في الحصص.','تُختار الورقة للمهارة الأضعف، ويُراجع سبب خطأ الخيارات المشتتة مع الطلاب.'],
    ['procedure','إجراءات المدرسة','وثّق توزيع الأدوار بين المدير والمنسق والمعلمين.','يرتبط هذا القسم بمهام التحسين المسجّلة في لوحة جاهزية المدرسة ومواعيدها.'],
    ['remediation','الخطط العلاجية','سجّل التدخلات العلاجية للمهارات الأضعف.','يعرض هذا القسم قياس البداية والإجراء العلاجي لكل مهارة مستهدفة ومقارنة التحسن.'],
    ['enrichment','الخطط الإثرائية','دوّن أنشطة التعمق للطلاب المتقنين.','تُبنى المهام الإثرائية على التبرير والمقارنة وحل المسائل متعددة الخطوات في نفس المجال.'],
    ['evidence','شواهد التنفيذ والتحسن','لخّص شواهد الإنجاز وأثر التدخلات قبل وبعد.','تظهر هنا المهام المكتملة وشواهدها الرقمية المجمّعة ونسبة التحسن دون بيانات شخصية للطلاب.'],
    ['conclusion','الخاتمة والتوصيات','اكتب خلاصة الفصل الدراسي والتوصيات القادمة.','حدّد المهارات التي تحسّنت، والمهارات التي تستمر متابعتها في الخطة القادمة.'],
  ];
  const pathways = {
    overview: ['تحليل بطاقة نافس الرسمية واستخراج المؤشرات', '/school-plan#card-review'],
    skills: ['فتح مصادر نافس ونواتج التعلم', '/learning-sources'],
    mock: ['فتح منشئ النماذج المحاكية A4', '/create-test'],
    worksheets: ['فتح خطة التدخل لأسبوعين', '/school-plan'],
    remediation: ['إعداد خطة علاجية لأسبوعين', '/school-plan'],
    enrichment: ['إعداد خطة إثرائية أو تعميق لأسبوعين', '/school-plan'],
  };
  const number = new Intl.NumberFormat('ar-SA', { maximumFractionDigits: 1 });
  const fmt = value => number.format(Number(value) || 0);
  const pct = (correct, total) => total ? fmt(Math.round((correct * 1000) / total) / 10) + '٪' : '—';
  const grades = {g3:'الثالث الابتدائي', g6:'السادس الابتدائي', g9:'الثالث المتوسط'};
  const subjects = {math:'الرياضيات', science:'العلوم', reading:'القراءة'};
  const states = {planned:'مخططة', in_progress:'قيد التنفيذ', done:'مكتملة'};

  function node(doc, tag, value, cls) {
    const el = doc.createElement(tag);
    if (value !== undefined) el.textContent = value;
    if (cls) el.className = cls;
    return el;
  }

  const BIDI_TOKEN_RE = /(\b(?:[RMS][369]-\d{2}|\d+(?:-\d+){2,})\b)/g;
  function appendBidiText(doc, parent, value) {
    const str = String(value ?? '');
    let last = 0;
    for (const m of str.matchAll(BIDI_TOKEN_RE)) {
      if (m.index > last) parent.append(doc.createTextNode(str.slice(last, m.index)));
      const bdi = doc.createElement('bdi');
      bdi.dir = 'ltr';
      bdi.textContent = m[0];
      parent.append(bdi);
      last = m.index + m[0].length;
    }
    if (last < str.length) parent.append(doc.createTextNode(str.slice(last)));
    return parent;
  }

  function formatGrowthRow(t) {
    if (t.state !== 'done' || !Number.isInteger(t.evidenceOpportunities)) return null;
    const baseText = 'قبل ' + fmt(t.baselineCorrect) + '/' + fmt(t.baselineOpportunities) + ' (' + pct(t.baselineCorrect, t.baselineOpportunities) + ')';
    const evText = 'بعد ' + fmt(t.evidenceCorrect) + '/' + fmt(t.evidenceOpportunities) + ' (' + pct(t.evidenceCorrect, t.evidenceOpportunities) + ')';
    const g = t.growth;
    if (g?.smallSample || t.baselineOpportunities < 10 || t.evidenceOpportunities < 10) {
      return [grades[t.grade], subjects[t.subject], t.skill, baseText, evText, 'عينة صغيرة (< ١٠ فرص) — لا تُحسب نسبة تحسن'].join(' · ');
    }
    const delta = g && typeof g.deltaPoints === 'number'
      ? g.deltaPoints
      : Math.round((t.evidenceCorrect * 100) / t.evidenceOpportunities) - Math.round((t.baselineCorrect * 100) / t.baselineOpportunities);
    const sign = delta > 0 ? '+' + fmt(delta) : delta < 0 ? '−' + fmt(Math.abs(delta)) : '٠';
    const label = delta >= 3 ? 'تحسن' : delta <= -3 ? 'تراجع' : 'ثابت';
    return [grades[t.grade], subjects[t.subject], t.skill, baseText, evText, 'الأثر: ' + sign + ' نقطة مئوية (' + label + ') · ' + fmt(t.evidenceLearners) + ' طلاب'].join(' · ');
  }

  function sectionDataRows(key, report, tasks, growthSummary) {
    const rows = [];
    if (key === 'skills') {
      rows.push('مصدر الأرقام: الاختبارات الصفية المشاركة المؤهلة خلال آخر ٩٠ يومًا (تدريب صفي داخلي وليس نتيجة نافس الوطنية).' + (report?.limited ? ' بلغ التقرير حد أحدث ٤٠ مشاركة.' : ''));
      if (!report?.skills?.length) rows.push('لا توجد مهارات لها بيانات مؤهلة في هذه الفترة.');
      else for (const s of report.skills) rows.push([grades[s.grade], subjects[s.subject], s.skill, fmt(s.correct) + ' من ' + fmt(s.opportunities) + ' (' + pct(s.correct, s.opportunities) + ')'].join(' · '));
    }
    if (key === 'procedure') {
      if (!tasks?.length) rows.push('لم تُسجّل مهام تحسين بعد.');
      else for (const t of tasks) rows.push([t.skill, t.action, states[t.state], t.assignee || 'مسؤول غير محدد', new Date(t.dueAt).toLocaleDateString('ar-SA', {calendar:'gregory'})].join(' · '));
    }
    if (key === 'remediation') {
      if (!tasks?.length) rows.push('لم تُسجّل المدرسة تدخلًا مرتبطًا بنتيجة بعد.');
      else for (const t of tasks) {
        const growthLine = formatGrowthRow(t);
        rows.push(growthLine || [grades[t.grade], subjects[t.subject], t.skill, 'قياس البداية ' + fmt(t.baselineCorrect) + ' من ' + fmt(t.baselineOpportunities) + ' (' + pct(t.baselineCorrect, t.baselineOpportunities) + ')', 'الإجراء المسجّل: ' + t.action].join(' · '));
      }
    }
    if (key === 'enrichment') {
      const mastered = (report?.skills || []).filter(s => s.opportunities >= 10 && (s.correct * 100) / s.opportunities >= 80);
      const enrichTasks = (tasks || []).filter(t => /إثرا|اثرا|تعميق|متقدم/.test(String(t.action || '')));
      for (const s of mastered) {
        rows.push([grades[s.grade], subjects[s.subject], s.skill, 'أداء مرتفع مؤهل للإثراء: ' + fmt(s.correct) + ' من ' + fmt(s.opportunities) + ' (' + pct(s.correct, s.opportunities) + ')'].join(' · '));
      }
      for (const t of enrichTasks) {
        rows.push([grades[t.grade], subjects[t.subject], t.skill, 'مهمة إثرائية: ' + t.action, states[t.state]].join(' · '));
      }
      if (!rows.length) rows.push('لا توجد بعد مهارات مقاسة بنسبة ٨٠٪ فأعلى (مع ١٠ فرص على الأقل) أو مهام إثرائية مسجّلة؛ دوّن أنشطة التعمق والتبرير للمتقنين أدناه.');
    }
    if (key === 'evidence') {
      if (growthSummary && growthSummary.completedCount > 0) {
        rows.push('ملخص الأثر التدريبي الصفي: ' + fmt(growthSummary.improvedCount) + ' مهارة متحسنة · ' + fmt(growthSummary.steadyCount) + ' ثابتة · ' + fmt(growthSummary.declinedCount) + ' متراجعة' + (growthSummary.smallSampleCount ? ' · ' + fmt(growthSummary.smallSampleCount) + ' عينة صغيرة (< ١٠ فرص)' : '') + '.');
      }
      const done = (tasks || []).filter(t => t.state === 'done');
      if (!done.length) rows.push('لم يُسجّل شاهد إكمال لمهمة بعد.');
      else for (const t of done) rows.push(formatGrowthRow(t));
    }
    if (key === 'answer') {
      for (const subject of ['القراءة', 'الرياضيات', 'العلوم (سادس وثالث متوسط)']) {
        rows.push(subject + '   |   رقم السؤال ______   اختياري ______   تحققت من المراجعة ______');
      }
    }
    return rows;
  }

  function detailsList(doc, key, report, tasks, growthSummary) {
    const rows = sectionDataRows(key, report, tasks, growthSummary);
    const list = node(doc, 'ul', undefined, 'np-data-list');
    if (!rows.length) { list.hidden = true; return list; }
    for (const row of rows) list.append(appendBidiText(doc, node(doc, 'li'), row));
    return list;
  }

  function buildPortfolioBook({school, savedMap, report, tasks, growthSummary}) {
    const doc = document.implementation.createHTMLDocument('ملف نافس المدرسي · ' + (school?.name || 'المدرسة'));
    doc.documentElement.lang = 'ar';
    doc.documentElement.dir = 'rtl';
    const book = node(doc, 'div', undefined, 'np-book');

    // Cover + Index Page
    const cover = node(doc, 'section', undefined, 'np-page np-cover');
    cover.append(
      node(doc, 'span', 'ملف الإنجاز والشواهد المدرسي · إطار نافس ٢٠٢٦', 'np-cover-kicker'),
      node(doc, 'h1', 'ملف نافس المدرسي'),
      node(doc, 'p', school?.name || 'المدرسة', 'np-cover-school'),
      node(doc, 'p', 'وثيقة مدرسية مجمّعة للتخطيط والمتابعة وشواهد التحسن في القراءة والرياضيات والعلوم (دون بيانات شخصية للطلاب). الأرقام تمثل التدريب الصفي الداخلي ولا تمثل النتيجة الوطنية.', 'np-cover-note')
    );
    const tocTable = node(doc, 'table');
    const thead = node(doc, 'thead'), trHead = node(doc, 'tr');
    for (const h of ['القسم', 'عنوان القسم', 'حالة التوثيق']) trHead.append(node(doc, 'th', h));
    thead.append(trHead);
    const tbody = node(doc, 'tbody');
    sections.forEach(([key, title], idx) => {
      const tr = node(doc, 'tr');
      const hasText = Boolean(savedMap.get(key)?.text?.trim());
      tr.append(node(doc, 'td', fmt(idx + 1)), node(doc, 'td', title), node(doc, 'td', hasText ? 'موثّق ✓' : 'بيانات تلقائية / قيد التدوين'));
      tbody.append(tr);
    });
    tocTable.append(thead, tbody);
    cover.append(tocTable);
    book.append(cover);

    // 14 Sections
    sections.forEach(([key, title, , guide], idx) => {
      const page = node(doc, 'section', undefined, 'np-page');
      page.id = 'np-sec-' + key;
      const head = node(doc, 'div', undefined, 'np-sec-head');
      head.append(node(doc, 'h2', title), node(doc, 'span', 'القسم ' + fmt(idx + 1) + ' من ' + fmt(sections.length), 'np-sec-num'));
      page.append(head, node(doc, 'p', guide, 'np-guide'));
      const dataList = detailsList(doc, key, report, tasks, growthSummary);
      if (!dataList.hidden) page.append(dataList);
      const savedText = savedMap.get(key)?.text?.trim() || 'لم يُدوّن نص مدرسي في هذا القسم بعد.';
      page.append(appendBidiText(doc, node(doc, 'div', undefined, 'np-note'), savedText));
      book.append(page);
    });

    doc.body.append(book);
    return doc;
  }

  function downloadOfflineHtml(doc, schoolName) {
    const composedStyle=doc.getElementById('np-offline-style')?.content?.textContent;
    if(composedStyle){
      for(const space of doc.querySelectorAll('.np-office .np-approval-fields dd[data-approval-field]')){
        if(space.dataset.approvalField==='signature')continue;
        const text=doc.createElement(space.dataset.approvalField==='decision'?'textarea':'input');
        text.name=space.dataset.approvalField;text.dir='rtl';text.className='np-approval-entry';text.maxLength=text.localName==='textarea'?360:80;
        text.setAttribute('aria-label',space.previousElementSibling.textContent);space.append(text);
      }
      const style=doc.createElement('style');style.textContent=composedStyle;doc.head.append(style);
      const url=URL.createObjectURL(new Blob(['<!doctype html>\n'+doc.documentElement.outerHTML],{type:'text/html;charset=utf-8'}));
      const link=node(document,'a');link.href=url;link.download='ملف-نافس-'+(schoolName||'المدرسة').replace(/\s+/g,'-')+'.html';
      document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
      return;
    }
    const css = `
      body{margin:0;font-family:Tahoma,'Noto Sans Arabic',Arial,sans-serif;background:#eef3ef;color:#142f36;line-height:1.75}
      .np-book{padding:16px}.np-page{background:#fff;max-width:210mm;margin:0 auto 14px;padding:14mm 15mm;border:1px solid #c9dcd7;border-radius:8px;box-sizing:border-box}
      .np-cover{border-top:6px solid #155f67;text-align:center}.np-cover-kicker{display:inline-block;background:#e7f6f4;color:#0f6359;font-weight:700;padding:3px 12px;border-radius:999px}
      .np-sec-head{display:flex;justify-content:space-between;border-bottom:2px solid #155f67;padding-bottom:4px;margin-bottom:8px}.np-sec-head h2{margin:0;font-size:14pt}
      .np-note{background:#f2f8f6;border-inline-start:3px solid #197367;padding:8px 12px;border-radius:6px;white-space:pre-wrap;margin:8px 0}
      bdi[dir="ltr"]{unicode-bidi:isolate}
      table{width:100%;border-collapse:collapse;margin:8px 0;font-size:9.5pt}th,td{border:1px solid #b8c9cf;padding:5px 8px;text-align:right}th{background:#155f67;color:#fff}
      @page{size:A4;margin:12mm 14mm 16mm}@media print{body,.np-book{background:#fff;padding:0}.np-page{margin:0 0 8mm;box-shadow:none;break-inside:avoid}}
    `;
    const style = doc.createElement('style');
    style.textContent = css;
    doc.head.append(style);
    const html = '<!doctype html>\n' + doc.documentElement.outerHTML;
    const url = URL.createObjectURL(new Blob([html], {type:'text/html;charset=utf-8'}));
    const a = node(document, 'a');
    a.href = url;
    a.download = 'ملف-نافس-المدرسي-' + (schoolName || 'المدرسة').replace(/\s+/g, '-') + '.html';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function mount(root, school, request, retained) {
    const instance = {};
    root._nafesPortfolioInstance = instance;
    const make = (tag, value, cls) => node(document, tag, value, cls);
    const control = (label, fn, cls) => { const b = make('button', label, cls); b.type = 'button'; b.onclick = fn; return b; };
    root.id = 'school-portfolio';
    root.classList.add('portfolio', 'school-no-print');
    const heading = make('h2', 'ملف نافس المدرسي (١٤ قسمًا)');
    const status = make('p', 'اختر قسمًا لعرض محتواه وتوثيق عمل المدرسة.');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    const grid = make('div', undefined, 'pf-grid'), menu = make('nav'), editor = make('div', undefined, 'pf-editor');
    editor.id = 'pf-editor-panel';
    menu.setAttribute('aria-label', 'أقسام ملف نافس');
    const pickerLabel = make('label', 'قسم الملف', 'pf-picker'), picker = make('select');
    pickerLabel.append(picker);
    grid.append(menu, pickerLabel, editor);

    const validKeys = new Set(sections.map(s => s[0]));
    const requestedKey = (() => {
      try {
        const paramKey = new URLSearchParams(location.search).get('section');
        if (paramKey && validKeys.has(paramKey)) return paramKey;
        const hashMatch = String(location.hash || '').match(/^#school-portfolio:([a-z]+)$/);
        if (hashMatch && validKeys.has(hashMatch[1])) return hashMatch[1];
      } catch {}
      return null;
    })();
    let saved = new Map(), selected = requestedKey || retained?.selected || 'overview', drafts = new Map(retained?.drafts);
    let busy = false, loaded = false, hasImportNotice = false, report = {skills:[], cohorts:[]}, tasks = [], growthSummary = null, cleanupPrint;
    let builder;
    const options=make('fieldset',undefined,'pf-builder');
    options.append(make('legend','إعداد ملف نافس والقالب'));
    // Anonymous drafts remain the existing school notes tool. Protected teacher
    // answers and reference materials require the school account below.
    const composed=school?.id!=='local-preview';
    options.hidden=!composed;
    const revisions = new Map(retained?.revisions);
    const conflicts = new Map();

    const header = make('header', undefined, 'pf-head'), summary = make('div'), progress = make('p');
    const meter = make('progress');
    meter.max = sections.length;
    meter.value = 0;
    meter.setAttribute('aria-label', 'الأقسام ذات التدوين المدرسي');
    const nextSection = control('فتح قسم يحتاج إلى تدوين', () => {
      const next = sections.find(([key]) => !saved.get(key)?.text?.trim());
      if (!next) return;
      if (next[0] === selected) editor.querySelector('textarea')?.focus();
      else selectSection(next[0]);
    });
    summary.append(heading, progress, meter);
    header.append(summary, nextSection);

    async function printDocument(doc,current) {
      cleanupPrint?.();
      const frame = make('article', undefined, 'school-portfolio-print');
      frame.lang = 'ar';
      frame.dir = 'rtl';
      frame.setAttribute('aria-label', doc.title);
      const css=doc.getElementById('np-offline-style')?.content?.textContent;
      if(css){const style=make('style');style.textContent=css;frame.append(style);}
      frame.append(...Array.from(doc.body.children, child => document.importNode(child, true)));
      // Editor controls share section IDs with the detached book. Chromium
      // otherwise writes a PDF link to the hidden editor option and drops its destination.
      const destinations=new Map();
      for(const target of frame.querySelectorAll('[id]')){
        const id=target.id;target.id='nafes-printed-'+id;destinations.set(id,target.id);
      }
      for(const link of frame.querySelectorAll('a[href^="#"]')){
        const target=destinations.get(link.getAttribute('href').slice(1));
        if(target)link.setAttribute('href','#'+target);
      }
      const previousTitle = document.title;
      let cleared=false;
      function clear() {
        if(cleared)return;
        cleared=true;
        frame.remove();
        document.body.classList.remove('school-portfolio-printing');
        if (document.title === doc.title) document.title = previousTitle;
        window.removeEventListener('afterprint', clear);
        cleanupPrint = undefined;
      }
      cleanupPrint = clear;
      document.body.append(frame);
      try{
        if(css){
          const {waitForPortfolioResource}=await import('/portfolio-page-layout.js');
          const book=frame.querySelector('.np-book'),template=book.dataset.template;
          const fonts=template?['700 12pt NafesReferenceBody']:['400 12pt NafesOffice','700 12pt NafesOffice'];
          const sources=new Set(Array.from(frame.querySelectorAll('img[src]'),img=>img.src));
          if(template){
            for(const [url] of css.matchAll(/\/portfolio-art\/rt-[a-z0-9-]+\.webp/g)){
              if(url.includes('rt-'+template+'-')||url.includes('rt-word-'))sources.add(url);
            }
          }
          await waitForPortfolioResource(()=>Promise.all([
            ...fonts.map(font=>document.fonts.load(font,'المدرسة ١٢٣')),
            ...Array.from(sources,source=>{const image=new Image();image.src=source;return image.decode();}),
          ]),{current});
        }
        if(!current())throw Error('تغيّر الملف أثناء تجهيز الطباعة.');
        window.addEventListener('afterprint',clear);
        document.body.classList.add('school-portfolio-printing');
        document.title=doc.title;
        window.print();
      }catch(error){clear();throw error;}
    }

    async function deliver(mode) {
      if (busy || !loaded) return;
      if (drafts.size) { status.textContent = 'احفظ تعديلات الأقسام أو تراجع عنها قبل معاينة الملف أو طباعته.'; return; }
      setBusy(true);
      try {
        const data = await snapshot();
        if (!root.isConnected || root._nafesPortfolioInstance !== instance || drafts.size) return;
        apply(data);
        const current = () => root.isConnected && root._nafesPortfolioInstance === instance && !drafts.size;
        const doc = builder
          ? await builder.prepare({school,saved:data[0].sections,report,tasks,growthSummary,current},mode==='html'||mode==='pdf'&&data[0].nativePdf===true)
          : buildPortfolioBook({school, savedMap: saved, report, tasks, growthSummary});
        const publicationSchool=doc.querySelector('.np-blank-school')?'نموذج فارغ':school.name;
        if(!root.isConnected||root._nafesPortfolioInstance!==instance||drafts.size)return;
        if (mode === 'pdf') {
          if (typeof window.NafesPortfolioPdf?.download !== 'function') throw Error('تعذّر تحميل أداة ملف المدرسة PDF. حدّث الصفحة وأعد المحاولة.');
          const signature = rows => JSON.stringify([rows[0]?.sections, rows[1]?.skills, rows[1]?.cohorts, rows[2]?.tasks, rows[2]?.growthSummary]);
          const expected = signature(data);
          let requested = false;
          status.textContent = 'جارٍ تجهيز ملف المدرسة PDF…';
          const result = await window.NafesPortfolioPdf.download({
            html:doc.body.innerHTML, title:doc.title, schoolName:publicationSchool, paginated:!!builder, current,
            nativeDocument:data[0].nativePdf===true&&builder?doc:null,
            nativeRender:payload=>request('/portfolio?view=print',{method:'POST',data:payload.data,signal:payload.signal,responseType:'pdf'}),
            authorize:async () => {
              const latest = await snapshot();
              if (!current()) return false;
              if (signature(latest) !== expected) throw Error('تغيّرت بيانات المدرسة أثناء تجهيز الملف. أعد التنزيل للحصول على النسخة المحدّثة.');
              return true;
            },
            onProgress:({completed,total}) => {
              if (current()) status.textContent = total ? 'جارٍ تجهيز صفحات PDF: '+fmt(completed)+' من '+fmt(total) : 'جارٍ تجهيز ملف المدرسة PDF…';
            },
            onDeliveryState:({state}) => { if (current() && state === 'download-requested') requested = true; },
          });
          if (current()) status.textContent = result
            ? requested
              ? 'أُرسل طلب تنزيل ملف المدرسة PDF ('+fmt(result.pages)+' صفحات). إذا لم يظهر الملف استخدم زر تنزيل الملف.'
              : 'جُهّز ملف المدرسة PDF ('+fmt(result.pages)+' صفحات). استخدم زر تنزيل الملف لإكمال الطلب.'
            : 'لم يكتمل التنزيل أو تغيّرت الصفحة. أعد المحاولة.';
        } else if (mode === 'preview') {
          const dialog = make('dialog', undefined, 'pf-proof');
          dialog.setAttribute('aria-label', 'معاينة ملف نافس المدرسي');
          const toolbar = make('div', undefined, 'pf-proof-actions');
          const close = control('إغلاق المعاينة', () => dialog.close());
          const printFromPreview = control('طباعة الملف / حفظ PDF (A4)', async () => {
            dialog.close();setBusy(true);
            try{await printDocument(doc,current);}catch(error){if(current())status.textContent=error.message;}
            finally{if(current())setBusy(false);}
          }, 'pf-primary-download primary');
          toolbar.append(make('strong', 'معاينة ملف نافس المدرسي · ' + publicationSchool), make('div', undefined, 'pf-actions'));
          toolbar.lastChild.append(printFromPreview, close);
          dialog.append(toolbar, document.importNode(doc.body.firstElementChild, true));
          const css=doc.getElementById('np-offline-style')?.content?.textContent;
          if(css){const style=make('style');style.textContent=css;dialog.append(style);}
          root.append(dialog);
          dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
          dialog.addEventListener('close', () => { dialog.remove(); previewBtn.focus(); }, {once:true});
          dialog.showModal();
          status.textContent = 'فُتحت معاينة ملف نافس المدرسي.';
        } else if (mode === 'print') {
          await printDocument(doc,current);
          status.textContent = 'جُهّز الملف للطباعة A4. يمكنك اختيار «حفظ بتنسيق PDF» من نافذة الطباعة.';
        } else if (mode === 'html') {
          downloadOfflineHtml(doc, publicationSchool);
          status.textContent = 'تم تنزيل نسخة HTML كاملة للملف قابلة للفتح والطباعة دون اتصال.';
        }
      } catch (error) {
        if (root.isConnected) status.textContent = error.message;
      } finally {
        setBusy(false);
      }
    }

    const pdfBtn = control('تنزيل ملف المدرسة PDF', () => deliver('pdf'), 'pf-primary-download primary');
    const printBtn = control('طباعة سريعة وحفظ PDF (A4)', () => deliver('print'));
    const previewBtn = control('معاينة الملف الكامل', () => deliver('preview'));
    const offlineBtn = control('حفظ نسخة HTML دون اتصال', () => deliver('html'));
    const retryLoad = control('إعادة تحميل الملف', event => load(event.detail === 0));
    const actions = make('div', undefined, 'pf-output-actions');
    actions.append(pdfBtn, printBtn, previewBtn, offlineBtn);
    root.append(header, status, options, actions, grid);

    const buttons = new Map();
    function setBusy(value) {
      busy = value;
      root.setAttribute('aria-busy', String(value));
      printBtn.disabled = value || !loaded;
      pdfBtn.disabled = value || !loaded;
      previewBtn.disabled = value || !loaded;
      offlineBtn.disabled = value || !loaded;
      picker.disabled = value || !loaded;
      menu.inert = value;
      editor.inert = value && !retryLoad.isConnected;
      if (retryLoad.isConnected) retryLoad.setAttribute('aria-disabled', String(value));
      options.inert = value;
    }

    function updateMenu() {
      meter.value = [...saved.values()].filter(v => v.text?.trim()).length;
      progress.textContent = fmt(meter.value) + ' من ' + fmt(sections.length) + ' قسمًا لها تدوين مدرسي محفوظ';
      nextSection.hidden = meter.value === sections.length;
      for (const [key, title] of sections) {
        const b = buttons.get(key);
        b.textContent = title + (drafts.has(key) ? ' •' : saved.get(key)?.text?.trim() ? ' ✓' : '');
        picker.options.namedItem(key).textContent = b.textContent;
        if (key === selected) b.setAttribute('aria-current', 'true');
        else b.removeAttribute('aria-current');
      }
      picker.value = selected;
    }

    async function snapshot() {
      return Promise.all([request('/portfolio'), request('/report?days=90'), request('/tasks')]);
    }

    function apply(data) {
      saved = new Map((data[0]?.sections || []).map(s => [s.key, s]));
      report = data[1] || {skills:[], cohorts:[]};
      tasks = data[2]?.tasks || [];
      growthSummary = data[2]?.growthSummary || null;
      for (const key of drafts.keys()) {
        if ((saved.get(key)?.revision ?? 0) !== revisions.get(key)) conflicts.set(key, true);
      }
      loaded = true;
      render();
    }

    async function load(keyboardRetry = false) {
      if (busy) return;
      let focusAfterLoad;
      setBusy(true);
      try {
        if(composed&&!builder){
          status.textContent='جارٍ تجهيز خيارات ملف المدرسة…';
          const module=await import('/portfolio-builder.js').catch(()=>{
            throw Error('تعذّر تحميل خيارات ملف المدرسة. اختر «إعادة تحميل الملف» للمحاولة مجددًا.');
          });
          if(!root.isConnected||root._nafesPortfolioInstance!==instance)return;
          builder=module.createBuilder(options,sections,retained?.builder,status,request);
        }
        const [data]=await Promise.all([snapshot(),builder?.load()]);
        if (root.isConnected&&root._nafesPortfolioInstance===instance) {
          const restoreFocus = keyboardRetry && document.activeElement === retryLoad;
          hasImportNotice = false;
          apply(data);
          if (restoreFocus) focusAfterLoad = editor.querySelector('h3');
          if (!hasImportNotice) {
            const scopeNote = builder && data[0]?.nativePdf !== true
              ? ' يدعم تصدير المتصفح المباشر حتى ١٢٠ صفحة (حدّد الصف والمادة أو استخدم «طباعة سريعة وحفظ PDF (A4)»).'
              : '';
            status.textContent = builder
              ? 'حدّد الصف والمادة والقالب، ثم نزّل ملف نافس PDF بضغطة واحدة.' + scopeNote
              : 'مسودة تدوين محلية من ١٤ قسمًا. لتضمين القوالب والمواد التعليمية ومفتاح المعلم افتح حساب المدرسة.';
          }
        }
      } catch (error) {
        if (root.isConnected&&root._nafesPortfolioInstance===instance) {
          if (retryLoad.parentElement !== editor) editor.replaceChildren(retryLoad);
          status.textContent = error.message;
        }
      } finally {
        if (root.isConnected&&root._nafesPortfolioInstance===instance) {
          setBusy(false);
          focusAfterLoad?.focus();
        }
      }
    }

    function render() {
      updateMenu();
      editor.replaceChildren();
      const [key, title, hint, guide] = sections.find(s => s[0] === selected) || sections[0];
      const head = make('h3', title);
      head.tabIndex = -1;
      editor.append(head, make('p', guide), detailsList(document, key, report, tasks, growthSummary));
      if (pathways[key]) {
        const [label, url] = pathways[key];
        const a = make('a', label, 'pf-pathway-link');
        a.href = url;
        editor.append(a);
      }
      const label = make('label', 'تدوين المدرسة · بيانات مجمّعة دون أسماء الطلاب');
      const input = make('textarea');
      input.rows = 4;
      input.maxLength = 2000;
      input.placeholder = hint;
      input.value = drafts.get(key) ?? saved.get(key)?.text ?? '';
      label.append(input);
      input.oninput = () => {
        if (input.value === (saved.get(key)?.text ?? '')) {
          drafts.delete(key);
          revisions.delete(key);
        } else {
          if (!drafts.has(key)) revisions.set(key, saved.get(key)?.revision ?? 0);
          drafts.set(key, input.value);
        }
        updateMenu();
      };
      const clear = control('تراجع عن التعديل', () => {
        drafts.delete(key);
        revisions.delete(key);
        conflicts.delete(key);
        render();
        editor.querySelector('textarea')?.focus();
        status.textContent = 'استُعيد النص المحفوظ.';
      });
      const save = control('حفظ القسم', async () => {
        if (busy) return;
        setBusy(true);
        try {
          const expectedRev = revisions.has(key) ? revisions.get(key) : (saved.get(key)?.revision ?? 0);
          const row = await request('/portfolio', {method:'PUT', data:{key, text:input.value, revision:expectedRev}});
          if (!root.isConnected) return;
          saved.set(key, row);
          drafts.delete(key);
          revisions.delete(key);
          conflicts.delete(key);
          try {
            const tr = JSON.parse(localStorage.getItem('nafs-school-plan-transfer-v1') || 'null');
            if (tr && (!tr.section || tr.section === key)) localStorage.removeItem('nafs-school-plan-transfer-v1');
          } catch {}
          render();
          editor.querySelector('button.pf-primary-download')?.focus();
          const isLocal = school?.id === 'local-preview';
          status.textContent = isLocal
            ? 'حُفظ قسم «' + title + '» محليًا على هذا المتصفح (المسودة ' + fmt(row.revision) + ') — لم يُرفع إلى حساب مدرسة بعد.'
            : 'حُفظ قسم «' + title + '» في حساب المدرسة (المراجعة ' + fmt(row.revision) + ').';
        } catch (error) {
          if (error.status === 409) {
            try {
              const latest = await request('/portfolio');
              if (!root.isConnected) return;
              const row = latest.sections.find(s => s.key === key);
              if (row) saved.set(key, row);
              else saved.delete(key);
            } catch {}
            conflicts.set(key, true);
            render();
            editor.querySelector('.pf-conflict button')?.focus();
          }
          if (root.isConnected) status.textContent = error.message;
        } finally {
          setBusy(false);
        }
      }, 'pf-primary-download primary');
      const rowActions = make('div', undefined, 'pf-actions');
      rowActions.append(save, clear);
      if (key === 'remediation' || key === 'enrichment') {
        try {
          const transfer = JSON.parse(localStorage.getItem('nafs-school-plan-transfer-v1') || 'null');
          if (transfer?.text && (transfer.section === key || !transfer.section)) {
            const applyTransfer = auto => {
              const merged = (input.value.trim() ? input.value.trim() + '\n\n' : '') + transfer.text;
              input.value = merged.slice(0, 2000);
              if (auto) {
                drafts.set(key, input.value);
                revisions.set(key, saved.get(key)?.revision ?? 0);
                updateMenu();
                hasImportNotice = true;
                status.textContent = 'تم ترحيل خطة الأسبوعين تلقائيًا إلى قسم «' + title + '». راجع النص ثم اضغط «حفظ القسم».';
              } else {
                input.dispatchEvent(new Event('input'));
                status.textContent = 'تم استيراد خطة الأسبوعين إلى قسم «' + title + '». راجع النص ثم اضغط «حفظ القسم».';
              }
            };
            const importBtn = control('استيراد خطة الأسبوعين المحفوظة', () => applyTransfer(false));
            rowActions.append(importBtn);
            if (new URLSearchParams(location.search).get('from') === 'school-plan' && !drafts.has(key) && !input.value.includes(transfer.text.slice(0, 40))) {
              applyTransfer(true);
            }
          }
        } catch {}
      }
      if (conflicts.get(key)) {
        const box = make('div', undefined, 'pf-conflict');
        box.append(make('p', 'تغيّر هذا القسم في جلسة أخرى. مسودتك محفوظة محليًا؛ يمكنك استعراض النص الأحدث أو اعتماد مسودتك فوقه.'));
        const acceptServer = control('اعتماد النص المحفوظ الأحدث', () => {
          drafts.delete(key);
          revisions.delete(key);
          conflicts.delete(key);
          render();
          status.textContent = 'عُرض النص الأحدث المحفوظ في المدرسة.';
        });
        const overwriteServer = control('حفظ مسودتي فوق النص المحفوظ', () => {
          revisions.set(key, saved.get(key)?.revision ?? 0);
          conflicts.delete(key);
          save.click();
        });
        const cActions = make('div', undefined, 'pf-actions');
        cActions.append(acceptServer, overwriteServer);
        box.append(cActions);
        editor.append(box);
      }
      editor.append(label, rowActions);
    }

    function selectSection(key, focusHeading = true) {
      if (!validKeys.has(key)) return;
      selected = key;
      if (!loaded) return;
      render();
      if (focusHeading) {
        const h = editor.querySelector('h3');
        if (h) {
          h.focus({ preventScroll: true });
          editor.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }
    }

    for (const [key, title] of sections) {
      const b = control(title, () => selectSection(key));
      b.dataset.spSection = key;
      b.setAttribute('aria-controls', 'pf-editor-panel');
      buttons.set(key, b);
      menu.append(b);
      const option = make('option', title);
      option.value = key;
      option.id = key;
      picker.append(option);
    }
    picker.onchange = () => selectSection(picker.value, false);

    const beforeUnload = event => {
      if (drafts.size) { event.preventDefault(); event.returnValue = ''; }
    };
    window.addEventListener('beforeunload', beforeUnload);
    void load();

    return {
      dirty: () => {const settings=builder?.state();return drafts.size>0||!!settings?.attachments.length||!!settings?.schoolLogo;},
      draft: () => ({selected, builder:builder?.state(), drafts:[...drafts], revisions:[...revisions]}),
      dispose: () => {
        if (root._nafesPortfolioInstance === instance) root._nafesPortfolioInstance = undefined;
        cleanupPrint?.();
        window.removeEventListener('beforeunload', beforeUnload);
      },
    };
  }

  window.NafesSchoolPortfolio = {mount};
})();
