/* Progressive enhancement. Every destination comes from the current catalogue. */
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const make = (tag, cls, label) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (label) el.textContent = label;
    return el;
  };
  const main = byId('wisaa-main');
  if (!main || main.dataset.catalogUi) return;
  if (byId('wc-browse-q') && byId('wc-browse-panels') && byId('catalog-coverage')) {
    const bar = main.querySelector('.wc-browse-bar');
    const panels = byId('wc-browse-panels');
    const copy = main.querySelector('.wc-resource-copy');
    const shortcuts = main.querySelector('.wc-resource-shortcuts');
    const cover = byId('catalog-coverage');
    if (!bar || !shortcuts || !copy) return;
    main.dataset.catalogUi = 'browse';
    byId('wc-resource-title').textContent = 'مكتبة النماذج';
    copy.querySelector('.wh-section-eyebrow')?.remove();
    copy.querySelector('p').textContent = 'اختر الصف والمادة، أو ابحث باسم الدرس أو المهارة.';
    const proof = copy.querySelector('a[href="#catalog-coverage"]');
    if (proof) {
      proof.textContent = 'تغطية المواد والطبعات';
      proof.addEventListener('click', () => { cover.open = true; });
      copy.querySelector('.wc-resource-meta')?.append(proof);
    }
    panels.after(shortcuts);
    const finals = main.querySelector('.wb-hubs-strip a[href="/wisaa/category/finals"]');
    if (shortcuts.querySelector('a[href="/wisaa/category/finals"]')) finals?.remove();
    byId('wc-browse-q').placeholder = 'مثال: كسور سادس ابتدائي';
    bar.querySelector('.wc-search-heading label').textContent = 'بحث في المكتبة';
    bar.querySelector('.wc-search-heading span').textContent = 'النتائج أثناء الكتابة';
    byId('wc-browse-hint').classList.add('wisaa-sr-only');
    // Build a direct grade / subject path from the SSR coverage matrix. Keep
    // the original grade links, stage keyboard handling and live search intact.
    const rows = new Map();
    for (const link of cover.querySelectorAll('tbody th a[href^="/wisaa/browse/grade/"]')) {
      const path = link.getAttribute('href');
      const grade = path.slice(0, path.lastIndexOf('/'));
      const label = link.textContent.split(' / ').slice(1).join(' / ').trim();
      if (!label) continue;
      if (!rows.has(grade)) rows.set(grade, new Map());
      rows.get(grade).set(path, {label, available: /^[٠-٩0-9]/.test(link.closest('tr').cells[1].textContent.trim())});
    }
    if (!rows.size) return;
    const quick = make('form', 'cu-quick');
    quick.setAttribute('aria-label','عرض نماذج الصف والمادة');
    const field = (name, text) => {
      const wrap = make('label','cu-field',text);
      const select = make('select','wisaa-input');
      select.id = name;
      wrap.append(select);
      quick.append(wrap);
      return select;
    };
    const grade = field('cu-grade','الصف الدراسي');
    const subject = field('cu-subject','المادة');
    grade.required = true;
    grade.append(new Option('اختر الصف',''));
    panels.querySelectorAll('.wb-grade-card[href^="/wisaa/browse/grade/"]').forEach(a => {
      grade.append(new Option(a.querySelector('strong').textContent,a.getAttribute('href')));
    });
    const go = make('button','cu-go','عرض النماذج');
    go.type = 'submit';
    quick.append(go);
    function updateAction() {
      go.disabled = !grade.value;
      const item = rows.get(grade.value)?.get(subject.value);
      go.textContent = item && !item.available ? 'فتح المادة وإضافة مرجع' : 'عرض النماذج';
    }
    function syncGrade() {
      const old = subject.value;
      subject.replaceChildren(new Option(grade.value ? 'كل المواد' : 'اختر الصف أولًا',''));
      const subjects = rows.get(grade.value);
      subject.disabled = !subjects?.size;
      subjects?.forEach(({label,available},path) => {
        subject.append(new Option(label + (available ? '' : ' · لا نماذج'),path));
      });
      if (subjects?.has(old)) subject.value = old;
      updateAction();
    }
    grade.addEventListener('change', syncGrade);
    subject.addEventListener('change', updateAction);
    window.addEventListener('pageshow', syncGrade);
    quick.addEventListener('submit', e => {
      e.preventDefault();
      if (!grade.value) return grade.reportValidity();
      const item = rows.get(grade.value)?.has(subject.value);
      location.assign(item ? subject.value : grade.value);
    });
    syncGrade();
    bar.prepend(quick);
    main.querySelector('.wb-switcher-wrap')?.before(make('h2','cu-heading','تصفّح حسب المرحلة'));
  } else if (byId('lib-card') && byId('lib-search') && byId('lib-out')) {
    const card = byId('lib-card');
    const search = byId('lib-search');
    const first = card.querySelector('.wisaa-form-grid');
    const output = byId('lib-out');
    const status = byId('lib-editor-status');
    if (!first || !status || !byId('lib-list-btn')) return;
    main.dataset.catalogUi = 'tools';
    const intro = card.querySelector(':scope > .wisaa-muted');
    if (intro && intro !== status) intro.textContent = 'اختر «أضف للتجميعة» من مواردك، ثم رتّبها واحفظ النسخة. روابط الطلاب منفصلة عن نسخة المعلم.';
    const area = make('div','cu-resources');
    const toolbar = make('div','cu-lookup');
    const heading = make('h3','','مواردي المحفوظة');
    const hint = make('p','cu-resource-hint','تظهر موارد حساب المعلم هنا بعد تسجيل الدخول. يمكنك تصفّح النماذج أولًا.');
    const browse = make('a','cu-jump','تصفّح مكتبة النماذج');
    browse.href='/wisaa/browse';
    hint.append(browse);
    area.append(heading,toolbar,output,hint);
    toolbar.append(search,byId('lib-list-btn'));
    const jump = make('button','cu-jump','اختيار موارد من مكتبتي');
    jump.type = 'button';
    jump.setAttribute('aria-controls','lib-search');
    jump.addEventListener('click', () => {
      search.focus({preventScroll:true});
      area.scrollIntoView({block:'start'});
    });
    const block = card.querySelector(':scope > .wisaa-subcard');
    if (block) {
      block.querySelector('p').textContent = 'حزمة PDF وWord تشمل غلافًا وفهرسًا وروابط لكل مورد. تبقى مفاتيح المعلم في نسخة خاصة.';
      status.after(jump);
    }
    const editor = make('div','cu-editor');
    const layout = make('div','cu-work');
    let el = status;
    while (el) {
      const next = el.nextElementSibling;
      editor.append(el);
      el = next;
    }
    layout.append(editor,area);
    card.append(layout);
    const resume = make('button','cu-jump','العودة إلى التجميعة');
    resume.type = 'button';
    resume.addEventListener('click',() => {
      const target = byId('lib-components') || status;
      target.tabIndex = -1;
      target.focus({preventScroll:true});
      target.scrollIntoView({block:'center'});
    });
    area.append(resume);
    if (byId('lib-components')) {
      function toggleReturn() {
        resume.hidden = !card.querySelector('[data-lib-child-index]');
        const empty = byId('lib-components').querySelector(':scope > p.wisaa-muted');
        if (empty?.textContent.includes('المكتبة أدناه')) empty.textContent = 'لم تضف موارد بعد. اختر من «مواردي المحفوظة».';
      }
      new MutationObserver(toggleReturn).observe(byId('lib-components'),{childList:true});
      toggleReturn();
    }
  }
})();
