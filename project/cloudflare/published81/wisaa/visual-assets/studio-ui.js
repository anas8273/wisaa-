/* Wisaa creation studio. All state, validation, preview and export stay in create-wizard. */
(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const app = el('cw-app');
  const stage = el('cw-stage');
  const brand = app?.querySelector('.cw-workspace-brand');
  if (!app || !stage || !brand || app.hasAttribute('data-studio-ui')) return;
  app.setAttribute('data-studio-ui', '1');
  const shapes = {
    bank: 'M3 7l9-4 9 4-9 4z M3 12l9 4 9-4 M3 17l9 4 9-4',
    book: 'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
    help: 'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0 M9 9a3 3 0 1 1 4.5 2.6Q12 12.5 12 14 M12 17v.2',
    paper: 'M5 3h10l4 4v14H5z M14 3v5h5 M8 12h8 M8 16h6',
    back: 'M5 12h14m-6-6 6 6-6 6',
    close: 'M6 6l12 12M6 18 18 6',
    english: 'M3 18 8 5l5 13 M5 13h6 M20 11v7 M20 14.5a3 3.5 0 1 1-6 0 3 3.5 0 1 1 6 0',
    math: 'M4 7h6M7 4v6M14 7h6M5 14l5 5M5 19l5-5M14 15h6M14 19h6',
    arabic: 'M4 5h16v12H9l-5 4zM8 9h8M11 13h5',
    science: 'M9 3h6M10 3v6L4 19q-.7 2 1.5 2h13q2.2 0 1.5-2L14 9V3M8 14h8M11 17h.1M14 18h.1'
  };
  function icon(name) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    const path = document.createElementNS(ns, 'path');
    for (const [attr, val] of Object.entries({viewBox:'0 0 24 24',width:19,height:19,fill:'none',stroke:'currentColor','stroke-linecap':'round','stroke-linejoin':'round','stroke-width':1.75,'aria-hidden':true,focusable:false})) svg.setAttribute(attr,val);
    path.setAttribute('d', shapes[name]);
    svg.append(path);
    return svg;
  }
  function make(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  }
  function action(text, name, fn) {
    const button = make('button', 'su-action');
    button.type = 'button';
    button.append(icon(name), make('span','',text));
    button.addEventListener('click', fn);
    return button;
  }
  function reveal(node, block = 'center') {
    if (!node) return;
    for (let parent=node.parentElement; parent && parent!==app; parent=parent.parentElement) {
      if (parent.tagName === 'DETAILS') parent.open = true;
    }
    if (!node.matches('a,button,textarea,input,select,summary,[tabindex]')) node.tabIndex = -1;
    node.focus({preventScroll:true});
    node.scrollIntoView({block,behavior:'instant'});
  }
  function help() {
    const phase = app.dataset.phase;
    const dialog = make('dialog','su-help');
    dialog.setAttribute('aria-labelledby','su-help-title');
    const title = make('h2','',phase==='3'?'المعاينة والتصدير':phase==='2'?'مراجعة الأسئلة':'إعداد الاختبار');
    title.id='su-help-title';
    const close = action('إغلاق','close',()=>dialog.close());
    const top = make('div','su-help-head');
    top.append(title, close);
    dialog.append(top);
    const tips = phase==='3' ? [
      ['كيف أغيّر اسم المدرسة؟','اختر «تحرير البيانات» في بطاقة الهوية، أو عدّل الاسم مباشرة فوق معاينة الورقة.'],
      ['كيف أتأكد من الإجابات؟','بدّل بين ورقة الطالب ونموذج الإجابة في المعاينة، ثم راجع النسخة التي تريد تصديرها.'],
      ['أي صيغة أختار؟','استخدم Word للتعديل وPDF للطباعة، أو صدّر إلى Microsoft Forms وGoogle Forms أو اختبار وِساع الإلكتروني.']
    ] : phase==='2' ? [
      ['كيف أراجع اختبارًا طويلًا؟','فعّل عرض سؤال واحد في كل مرة، ثم استخدم «السابق» و«التالي» أو اختر رقم السؤال.'],
      ['كيف أصحّح سؤالًا؟','افتح تحرير السؤال، وراجع نصّه وخياراته ومفتاحه والدرجة المخصّصة له.'],
      ['لماذا لا أستطيع التصدير؟','راجع التنبيهات ومجموع الدرجات، ثم اضغط «اعتماد هذه النسخة والمتابعة للتصدير» للانتقال فورًا.']
    ] : [
      ['كيف أبدأ؟','اكتب المادة والصف والفصل وعدد الأسئلة، ثم راجع ملخص الطلب. يمكنك أيضًا اختيار مثال وتعديل بياناته.'],
      ['هل أستطيع استخدام أسئلتي؟','من شاشة البداية اختر «أدخل أسئلتي». ولإنشاء مسودة من فقرة اختر «نص الدرس» والصق النص.'],
      ['كيف أعدّل اختيارًا سابقًا؟','اضغط اسم الاختيار أعلى الصفحة أو استخدم زر الرجوع. راجع أثر أي تعديل في الأسئلة قبل اعتماد الورقة.']
    ];
    for (const [q,a] of tips) dialog.append(make('h3','',q),make('p','',a));
    const target = phase==='3' ? stage.querySelector('.cw-print-prev') : phase==='2' ? el('cw-approval') : el('cw-quick-prompt-in');
    if (target) dialog.append(action(phase==='3'?'معاينة الورقة':phase==='2'?'قائمة المراجعة':'كتابة الطلب',phase==='3'?'paper':'back',()=>{dialog.close();reveal(target,phase==='3'?'start':'center');}));
    dialog.addEventListener('close',()=>dialog.remove(), {once:true});
    app.append(dialog);
    dialog.showModal();
  }
  const shortcuts = make('div','su-shortcuts');
  // On a phone the two panels stack. Keep a reversible jump in the sticky
  // header and land directly on the paper, clear of the measured header.
  const phoneLayout = window.matchMedia('(max-width:999px)');
  let inPaper = false;
  let frame = 0;
  const chrome = app.querySelector('.cw-chrome-top');
  function jumpToPanel(target) {
    if (!target) return;
    target.tabIndex = -1;
    target.focus({preventScroll:true});
    const top = getComputedStyle(chrome).position === 'sticky' ? chrome.getBoundingClientRect().bottom : 0;
    window.scrollTo({top: window.scrollY + target.getBoundingClientRect().top - top - 12, behavior:'instant'});
  }
  function syncPanel() {
    frame=0;
    const paper = stage.querySelector('.cw-print-prev');
    const showing = !!paper && paper.getBoundingClientRect().top < innerHeight * .55;
    if (inPaper === showing) return;
    inPaper = showing;
    preview.replaceChildren(icon(inPaper?'back':'paper'),make('span','',inPaper?'التصدير':'معاينة A4'));
  }
  function onScroll() {
    if (frame || !phoneLayout.matches || app.dataset.phase!=='3') return;
    frame = requestAnimationFrame(syncPanel);
  }
  const preview = action('معاينة A4','paper',()=>{
    jumpToPanel(stage.querySelector(inPaper ? '.cw-output-start' : '.cw-print-prev .cw-paper-scroll'));
    syncPanel();
  });
  window.addEventListener('scroll',onScroll,{passive:true});
  window.addEventListener('resize',onScroll);
  preview.classList.add('su-paper-jump');
  shortcuts.append(preview);
  if (typeof HTMLDialogElement !== 'undefined' && HTMLDialogElement.prototype.showModal) {
    const how = action('مساعدة','help',help);
    how.setAttribute('aria-haspopup','dialog');
    shortcuts.append(how);
  }
  brand.append(shortcuts);

  function setup(card) {
    if (!card || card.dataset.studioReady) return;
    card.dataset.studioReady='1';
    const field = el('cw-quick-prompt-in');
    if (field) field.enterKeyHint='go';
    // Keep the dedicated Forms flow first when the user entered from its deep link.
    const forms = stage.querySelector(':scope > details.cw-f29:not([open])');
    if (forms) stage.append(forms);
    const methods = card.querySelector('.cw-start-secondary');
    if (methods && el('cw-fast-bank') && el('cw-fast-ai')) {
      methods.setAttribute('role','group');
      methods.setAttribute('aria-label','طرق إعداد الاختبار');
      const bank = action('بنك الأسئلة','bank',()=>{
        el('cw-start-alternatives').open=true;
        el('cw-fast-bank').click();
      });
      const source = action('نص الدرس','book',()=>{
        el('cw-start-alternatives').open=true;
        const trigger=el('cw-fast-ai');
        if (trigger.getAttribute('aria-expanded')!=='true') trigger.click();
        reveal(el('cw-quick-topic'));
      });
      source.setAttribute('aria-controls','cw-quick-ai-drawer');
      bank.classList.add('cw-btn');
      source.classList.add('cw-btn');
      methods.prepend(bank,source);
    }
    for (const chip of card.querySelectorAll('.cw-prompt-chips button')) {
      const text=chip.textContent.trim();
      const type = /إنجليزي/.test(text)?'english':/رياضيات/.test(text)?'math':/لغتي/.test(text)?'arabic':/علوم/.test(text)?'science':null;
      const split=text.indexOf(' ف١ ');
      if (!type || split<1) continue;
      chip.setAttribute('aria-label',text);
      chip.dataset.subjectIcon=type;
      const mark=make('span','su-subject');
      mark.append(icon(type));
      const copy=make('span','su-example');
      copy.append(make('strong','',text.slice(0,split)),make('span','',text.slice(split)));
      chip.replaceChildren(mark,copy);
    }
  }
  function refresh() {
    if (app.dataset.phase==='1' && app.dataset.step==='kind') setup(stage.querySelector('.cw-prompt-bar-card'));
    if (app.dataset.phase==='3') onScroll();
  }
  function compactTitle() {
    const heading = el('cw-title');
    if (heading && app.dataset.phase==='1' && app.dataset.step==='kind' && heading.textContent==='ماذا تريد أن تنشئ؟') {
      heading.textContent='إنشاء اختبار';
    }
  }
  window.addEventListener('wisaa:create-state',compactTitle);
  compactTitle();
  // The wizard replaces the contents of the stage, but never the stage itself.
  new MutationObserver(refresh).observe(stage,{childList:true});
  refresh();
})();
