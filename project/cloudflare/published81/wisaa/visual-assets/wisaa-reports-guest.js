// Guest-first starter templates & local preview for /wisaa/reports (0 B in worker.js; strict CSP: zero innerHTML).
(() => {
  'use strict';
  const STARTERS = {
    activity: {
      family: 'classroom_practice',
      title: 'تقرير تنفيذ نشاط تعلم نشط في الصف',
      facts: 'نُفّذ النشاط الصفي بمشاركة ٢٦ طالبًا ضمن مجموعات تعاونية لمدة ٣٥ دقيقة، واستُخدمت بطاقة خروج قصيرة لقياس الفهم المباشر، وأظهرت المتابعة تحسّنًا ملحوظًا في التفاعل وحل التطبيقات.',
    },
    initiative: {
      family: 'programs_initiatives',
      title: 'تقرير تنفيذ مبادرة القراءة الصباحية ١٤٤٨ هـ',
      facts: 'نُفّذت المبادرة خلال الطابور الصباحي وحصة النشاط بمشاركة ٢٨ طالبًا، مع توثيق سجل القراءة الأسبوعي ومشاركة أولياء الأمور بملخص أسبوعي هادئ.',
    },
    results: {
      family: 'learning_outcomes',
      title: 'تقرير تحليل نتائج الاختبار الفتري وخطة الدعم',
      facts: 'رُصدت درجات الحاضرين مع عزل الغائبين عن المتوسط، وحُدّدت المهارات الأساسية التي تحتاج دعمًا علاجيًا، وأُعدّت حزمة تدريبية قصيرة للمجموعة المستهدفة مع موعد قياس بعدي مستقل.',
    },
    evidence: {
      family: 'evidence_portfolio',
      title: 'شاهد أداء وظيفي — توظيف التقويم التكويني',
      facts: 'توثيق تفعيل التقويم التكويني والتغذية الراجعة الفورية في الحصص الصفية، مع حفظ نماذج الأسئلة وبطاقات الخروج ضمن ملف الشواهد المنظّم للمعلم.',
    },
  };

  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') node.className = String(v);
        else if (k === 'text') node.textContent = String(v);
        else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, String(v));
      }
    }
    for (const c of children.flat()) {
      if (c === null || c === undefined || c === false) continue;
      node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    }
    return node;
  }

  function init() {
    const compose = document.getElementById('rep-compose-card');
    if (!compose) return;
    const titleEl = document.getElementById('rep-title');
    const familyEl = document.getElementById('rep-family');
    const identityEl = document.getElementById('rep-identity');
    const factsEl = document.getElementById('rep-facts');
    const previewBtn = document.getElementById('rep-guest-preview-btn');
    const previewOut = document.getElementById('rep-guest-preview-out');

    function renderPreview() {
      if (!previewOut) return;
      const title = String(titleEl?.value || '').trim() || 'مسودة تقرير نشاط مدرسي';
      const school = String(identityEl?.value || '').trim() || 'اسم المدرسة (اختياري — يُكتب عند التخصيص)';
      const famLabel = familyEl?.selectedOptions?.[0]?.textContent?.trim() || 'تقرير مدرسي';
      const facts = String(factsEl?.value || '').trim() || 'أدخل الوقائع المنفذة والأثر الملحوظ لعرضها في المعاينة.';
      const dateLabel = new Date().toLocaleDateString('ar-SA', {year: 'numeric', month: 'long', day: 'numeric'});
      previewOut.replaceChildren(
        el('article', {class: 'wc-paper wc-guest-report-preview', dir: 'rtl', 'aria-label': 'معاينة التقرير'},
          el('header', {class: 'wc-paper-head'},
            el('div', {},
              el('strong', {text: school}),
              el('div', {class: 'wisaa-muted', text: famLabel + ' · ' + dateLabel})
            ),
            el('span', {class: 'wisaa-badge wisaa-badge--teal', text: 'معاينة محلية (وضع الضيف)'})
          ),
          el('h3', {text: title}),
          el('p', {text: facts}),
          el('p', {class: 'wisaa-muted'}, 'معاينة محلية على جهازك فقط (وضع الضيف). لحفظ الإصدارات وقفل المؤشرات واعتماد مدير المدرسة، سجّل دخولك كمعلم.'),
          el('div', {class: 'wisaa-actions-row'},
            el('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', onclick: () => window.print()}, 'طباعة / حفظ PDF'),
            el('a', {href: '/wisaa/login?next=%2Fwisaa%2Freports', class: 'wisaa-btn wisaa-btn-ghost'}, 'دخول المعلم للحفظ والاعتماد')
          )
        )
      );
      previewOut.hidden = false;
      previewOut.scrollIntoView({block: 'nearest'});
    }

    compose.querySelectorAll('[data-rep-starter]').forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-rep-starter');
        const tpl = STARTERS[key];
        if (!tpl) return;
        compose.querySelectorAll('[data-rep-starter]').forEach(b => {
          const on = b === btn;
          b.classList.toggle('is-on', on);
          b.setAttribute('aria-pressed', String(on));
        });
        if (familyEl) familyEl.value = tpl.family;
        if (titleEl) titleEl.value = tpl.title;
        if (factsEl) factsEl.value = tpl.facts;
        renderPreview();
      });
    });

    if (previewBtn) previewBtn.addEventListener('click', renderPreview);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
