// SSR HTML renderers for:
//   - /wisaa/blueprint — «مُنشئ جدول المواصفات السعودي» (Saudi MOE Table of Specifications Builder)
//   - /wisaa/builder   — «مُجمّع الاختبارات الذكي من البنك» (Smart Bank Exam Assembler)
// Pure ESM for Cloudflare Workers. Strict CSP: external deferred scripts only, no inline handlers.
// Every dynamic string is escaped with esc().
import {appLayout, breadcrumbs, esc, svg, AR_DIGITS} from './wisaa-shell.mjs';
import {STAGES, GRADES, SUBJECTS} from './catalog-lib.mjs';

const SCHOOL_SUBJECTS = SUBJECTS.filter(s => Array.isArray(s.stages) && s.stages.length > 0);

const EXAM_TYPE_OPTIONS = [
  ['final', 'اختبار نهائي'],
  ['midterm', 'اختبار فتري'],
  ['central', 'اختبار مركزي'],
  ['unit', 'اختبار وحدة / قصير'],
];

function optionList(items, selectedId, getLabel = x => x.ar) {
  return items.map(item => {
    const id = Array.isArray(item) ? item[0] : item.id;
    const label = Array.isArray(item) ? item[1] : getLabel(item);
    const sel = id === selectedId ? ' selected' : '';
    return `<option value="${esc(id)}"${sel}>${esc(label)}</option>`;
  }).join('');
}

function gradeOptions(selectedGrade) {
  return STAGES.map(st => {
    const groupGrades = GRADES.filter(g => g.stage === st.id);
    const opts = groupGrades.map(g =>
      `<option value="${esc(g.id)}" data-stage="${esc(g.stage)}"${g.id === selectedGrade ? ' selected' : ''}>${esc(g.ar)}</option>`
    ).join('');
    return `<optgroup label="${esc(st.full)}">${opts}</optgroup>`;
  }).join('');
}

// ============================================================================
// 1. /wisaa/blueprint — «مُنشئ جدول المواصفات السعودي»
// ============================================================================
export function renderBlueprintPage(url) {
  const sp = url?.searchParams;
  const initGrade = GRADES.some(g => g.id === sp?.get('grade')) ? sp.get('grade') : 'm3';
  const initStage = GRADES.find(g => g.id === initGrade)?.stage || 'middle';
  const initSubject = SCHOOL_SUBJECTS.some(s => s.id === sp?.get('subject')) ? sp.get('subject') : 'math';
  const initExamType = EXAM_TYPE_OPTIONS.some(([id]) => id === sp?.get('examType')) ? sp.get('examType') : 'final';

  const body = `
<div class="bp-page bp-page--blueprint" id="bp-app">
  <div class="bp-no-print">
    ${breadcrumbs([['/wisaa/home', 'الرئيسية'], ['/wisaa/tools', 'أدوات المعلم'], [null, 'جدول المواصفات']], '/wisaa/tools')}
    <header class="bp-tool-head">
      <div class="bp-tool-id">
        <span class="bp-tool-ico bp-tool-ico--teal" aria-hidden="true">${svg('calc', 20)}</span>
        <div>
          <h1>مُنشئ جدول المواصفات السعودي</h1>
          <p>توزيع متوازن للوحدات ومستويات بلوم بدقة ١٠٠٪ · طباعة A4 وتصدير Word والتجميع المباشر من البنك</p>
        </div>
      </div>
      <div class="bp-tool-actions">
        <span class="bp-tool-pill">${svg('check', 14)}<span>دقة الأوزان ١٠٠٪</span></span>
        <a class="wisaa-btn wisaa-btn--secondary bp-btn-sm" href="/wisaa/builder">${svg('layers', 15)}<span>مُجمّع الاختبارات</span></a>
      </div>
    </header>
  </div>

  <noscript>
    <div class="bp-alert bp-alert--warn">تحتاج هذه الأداة إلى تفعيل JavaScript في المتصفح لحساب جدول المواصفات وتصديره.</div>
  </noscript>

  <div class="bp-workspace">
    <!-- Controls Column -->
    <section class="bp-controls bp-no-print" aria-label="إعدادات جدول المواصفات">
      <div class="bp-card">
        <div class="bp-card-head">
          <h2>${svg('clipboard', 20)}<span>بيانات الاختبار</span></h2>
          <button type="button" class="wisaa-btn wisaa-btn--ghost bp-btn-sm" id="bp-reset-btn">إعادة ضبط</button>
        </div>

        <div class="bp-grid-2 bp-select-grid">
          <div class="bp-field">
            <label class="wisaa-label" for="bp-stage">المرحلة الدراسية</label>
            <select id="bp-stage" class="wisaa-select">${optionList(STAGES, initStage, s => s.full)}</select>
          </div>
          <div class="bp-field">
            <label class="wisaa-label" for="bp-grade">الصف الدراسي</label>
            <select id="bp-grade" class="wisaa-select">${gradeOptions(initGrade)}</select>
          </div>
          <div class="bp-field">
            <label class="wisaa-label" for="bp-subject">المادة الدراسية</label>
            <select id="bp-subject" class="wisaa-select">${optionList(SCHOOL_SUBJECTS, initSubject)}</select>
          </div>
          <div class="bp-field">
            <label class="wisaa-label" for="bp-exam-type">نوع الاختبار</label>
            <select id="bp-exam-type" class="wisaa-select">${optionList(EXAM_TYPE_OPTIONS, initExamType)}</select>
          </div>
        </div>

        <div class="bp-field">
          <label class="wisaa-label" for="bp-title">عنوان الاختبار / الجدول</label>
          <input id="bp-title" type="text" class="wisaa-input" maxlength="140" value="" placeholder="يُملأ تلقائيًا من بيانات الاختبار أو اكتب عنوانك الخاص">
        </div>

        <div class="bp-grid-2">
          <div class="bp-field">
            <label class="wisaa-label" for="bp-school">اسم المدرسة (اختياري)</label>
            <input id="bp-school" type="text" class="wisaa-input" maxlength="100" placeholder="مثال: متوسطة الملك عبدالعزيز">
          </div>
          <div class="bp-field">
            <label class="wisaa-label" for="bp-teacher">اسم المعلم/ة (اختياري)</label>
            <input id="bp-teacher" type="text" class="wisaa-input" maxlength="80" placeholder="مثال: أ. سارة العتيبي">
          </div>
        </div>

        <div class="bp-grid-2">
          <div class="bp-field">
            <label class="wisaa-label" for="bp-total-q">إجمالي عدد الأسئلة (${AR_DIGITS(5)}–${AR_DIGITS(60)})</label>
            <input id="bp-total-q" type="number" class="wisaa-input" min="5" max="60" step="1" value="20">
          </div>
          <div class="bp-field">
            <label class="wisaa-label" for="bp-total-marks">الدرجة الكلية (${AR_DIGITS(5)}–${AR_DIGITS(100)})</label>
            <input id="bp-total-marks" type="number" class="wisaa-input" min="5" max="100" step="0.5" value="20">
          </div>
        </div>
      </div>

      <div class="bp-card">
        <div class="bp-card-head"><h2>${svg('layers', 20)}<span>تنوع الأسئلة</span></h2></div>
        <label class="wisaa-label" for="bp-type-plan">توزيع الأنواع</label>
        <select id="bp-type-plan" class="wisaa-input"><option value="balanced">متوازن: اختيار وصواب وفراغ وإجابة قصيرة</option><option value="diagnostic">تشخيصي: مساحة أكبر للإجابة القصيرة</option><option value="worksheet">تدريبي: فراغات وإجابات قصيرة أكثر</option><option value="custom">أحدد عدد كل نوع</option><option value="mcq">اختيار من متعدد فقط</option></select>
        <div id="bp-type-quotas" class="bp-grid-2" hidden>
          ${[['mcq','اختيار من متعدد',8],['true_false','صواب وخطأ',4],['fill_blank','أكمل الفراغ',4],['short_answer','إجابة قصيرة',4]].map(([id,label,count])=>`<div class="bp-field"><label class="wisaa-label" for="bp-quota-${id}">${label}</label><input id="bp-quota-${id}" type="number" class="wisaa-input" min="0" max="60" step="1" value="${count}"></div>`).join('')}
        </div>
        <p id="bp-type-summary" class="bp-hint" role="status"></p>
        <p class="bp-hint">هذه توزيعات قابلة للتعديل، وليست مواصفة وزارية. راجع ملاءمة نوع السؤال للمادة والهدف.</p>
      </div>

      <!-- Bloom Cognitive Weights -->
      <div class="bp-card">
        <div class="bp-card-head">
          <h2>${svg('target', 20)}<span>أوزان المستويات المعرفية (بلوم)</span></h2>
          <span class="bp-sum-badge bp-sum-badge--ok" id="bp-bloom-sum" aria-live="polite">المجموع: ١٠٠٪</span>
        </div>

        <div class="bp-presets" role="group" aria-label="قوالب توزيع بلوم الجاهزة">
          <button type="button" class="bp-preset-btn is-active" data-preset="30,30,25,15">توزيع متوازن ٣٠/٣٠/٢٥/١٥</button>
          <button type="button" class="bp-preset-btn" data-preset="20,35,30,15">تركيز فهم وتطبيق ٢٠/٣٥/٣٠/١٥</button>
          <button type="button" class="bp-preset-btn" data-preset="15,25,30,30">مهارات عليا ١٥/٢٥/٣٠/٣٠</button>
        </div>

        <div class="bp-bloom-grid">
          <div class="bp-field">
            <label class="wisaa-label" for="bp-bloom-remember">تذكر (٪)</label>
            <input id="bp-bloom-remember" type="number" class="wisaa-input bp-bloom-input" min="0" max="100" step="1" value="30">
          </div>
          <div class="bp-field">
            <label class="wisaa-label" for="bp-bloom-understand">فهم (٪)</label>
            <input id="bp-bloom-understand" type="number" class="wisaa-input bp-bloom-input" min="0" max="100" step="1" value="30">
          </div>
          <div class="bp-field">
            <label class="wisaa-label" for="bp-bloom-apply">تطبيق (٪)</label>
            <input id="bp-bloom-apply" type="number" class="wisaa-input bp-bloom-input" min="0" max="100" step="1" value="25">
          </div>
          <div class="bp-field">
            <label class="wisaa-label" for="bp-bloom-analyze">تحليل وتقويم (٪)</label>
            <input id="bp-bloom-analyze" type="number" class="wisaa-input bp-bloom-input" min="0" max="100" step="1" value="15">
          </div>
        </div>
        <div id="bp-bloom-warn" class="bp-alert bp-alert--warn" hidden role="alert"></div>
      </div>

      <!-- Units & Lesson Periods -->
      <div class="bp-card">
        <div class="bp-card-head">
          <h2>${svg('layers', 20)}<span>الوحدات الدراسية وعدد الحصص</span></h2>
          <button type="button" class="wisaa-btn wisaa-btn--secondary bp-btn-sm" id="bp-load-units">${svg('bookOpen', 16)}<span>تحميل وحدات المادة من وِساع</span></button>
        </div>
        <div id="bp-units-status" class="bp-alert" hidden aria-live="polite"></div>

        <div class="bp-units-head" aria-hidden="true">
          <span>عنوان الوحدة / الموضوع</span>
          <span>الحصص</span>
          <span></span>
        </div>
        <div id="bp-units-list" class="bp-units-list"></div>

        <div class="bp-units-foot">
          <button type="button" class="wisaa-btn wisaa-btn--secondary bp-btn-sm" id="bp-add-unit">${svg('plus', 16)}<span>إضافة وحدة جديدة</span></button>
          <span class="bp-hint" id="bp-units-hint">تُحسب الأوزان النسبية تلقائيًا من نسبة حصص كل وحدة.</span>
        </div>
      </div>
    </section>

    <!-- Live Printable A4 Preview + Actions Column -->
    <section class="bp-preview-col" aria-label="معاينة جدول المواصفات والتصدير">
      <div class="bp-action-card bp-no-print">
        <div class="bp-action-row">
          <button type="button" class="wisaa-btn wisaa-btn--primary" id="bp-print-btn">${svg('print', 18)}<span>طباعة / حفظ PDF (A4)</span></button>
          <button type="button" class="wisaa-btn wisaa-btn--secondary" id="bp-docx-btn">${svg('doc', 18)}<span>تنزيل ملف Word (.docx)</span></button>
          <a class="wisaa-btn wisaa-btn--secondary bp-handoff-btn" id="bp-to-builder-link" href="/wisaa/builder?grade=${esc(initGrade)}&amp;subject=${esc(initSubject)}&amp;total=20">${svg('layers', 18)}<span>جمّع اختبارًا مطابقًا من البنك</span></a>
          <button type="button" class="wisaa-btn wisaa-btn--ghost" id="bp-ai-prompt-btn">${svg('spark', 18)}<span>أنشئ بالذكاء وفق الجدول</span></button>
        </div>
        <div id="bp-export-status" class="bp-alert" hidden aria-live="polite"></div>
      </div>

      <!-- AI Prompt Drawer Card (toggled when user clicks «أنشئ بالذكاء وفق الجدول») -->
      <div class="bp-card bp-ai-card bp-no-print" id="bp-ai-card" hidden>
        <div class="bp-card-head">
          <h2>${svg('spark', 18)}<span>موجّه الذكاء الاصطناعي وفق جدول المواصفات</span></h2>
          <button type="button" class="wisaa-btn wisaa-btn--ghost bp-btn-sm" id="bp-ai-close-btn">إخفاء</button>
        </div>
        <p class="bp-hint">انسخ هذا الموجّه لإعداد مسودة تستهدف جدولك. تُقارن الأعداد والوسوم بعد التوليد، وتبقى صحة التصنيف والمحتوى بحاجة إلى مراجعة المعلم.</p>
        <label class="wisaa-sr-only" for="bp-ai-textarea">نص موجه الذكاء الاصطناعي</label>
        <textarea id="bp-ai-textarea" class="wisaa-textarea bp-ai-textarea" rows="8" readonly></textarea>
        <div class="bp-action-row">
          <button type="button" class="wisaa-btn wisaa-btn--primary bp-btn-sm" id="bp-ai-generate-btn">${svg('spark', 16)}<span>توليد الأسئلة فورًا بالذكاء</span></button>
          <button type="button" class="wisaa-btn wisaa-btn--secondary bp-btn-sm" id="bp-ai-copy-btn">${svg('clipboard', 16)}<span>نسخ الموجّه</span></button>
          <a class="wisaa-btn wisaa-btn--ghost bp-btn-sm" href="/wisaa/create">افتح معالج الإنشاء</a>
          <a class="wisaa-btn wisaa-btn--ghost bp-btn-sm" href="/wisaa/studio">افتح الاستوديو</a>
        </div>
        <div id="bp-ai-gen-out" class="bp-ai-gen-out" aria-live="polite" hidden></div>
      </div>

      <!-- Live A4 Printable Sheet -->
      <article class="bp-a4-sheet" id="bp-sheet" aria-label="معاينة جدول المواصفات للطباعة">
        <header class="bp-a4-head">
          <div class="bp-a4-brand">
            <span class="bp-a4-pill">جدول المواصفات</span>
            <span class="bp-a4-date" id="bp-pv-date"></span>
          </div>
          <h2 class="bp-a4-title" id="bp-pv-title">جدول مواصفات اختبار نهائي — الرياضيات — الثالث متوسط</h2>
          <p class="bp-a4-meta" id="bp-pv-meta">المرحلة المتوسطة · الثالث متوسط · الرياضيات · اختبار نهائي</p>
          <p class="bp-a4-org" id="bp-pv-org" hidden></p>
        </header>

        <div class="bp-kpi-row" id="bp-pv-kpis" aria-label="ملخص جدول المواصفات"></div>

        <div class="bp-table-wrap">
          <table class="bp-spec-table" aria-label="جدول المواصفات التفصيلي">
            <thead>
              <tr>
                <th scope="col">الوحدة الدراسية</th>
                <th scope="col">الحصص</th>
                <th scope="col">الوزن النسبي ٪</th>
                <th scope="col">تذكر<span class="bp-th-sub" id="bp-th-rem">٣٠٪</span></th>
                <th scope="col">فهم<span class="bp-th-sub" id="bp-th-und">٣٠٪</span></th>
                <th scope="col">تطبيق<span class="bp-th-sub" id="bp-th-app">٢٥٪</span></th>
                <th scope="col">تحليل وتقويم<span class="bp-th-sub" id="bp-th-ana">١٥٪</span></th>
                <th scope="col">مجموع الأسئلة</th>
                <th scope="col">الدرجة</th>
              </tr>
            </thead>
            <tbody id="bp-pv-tbody"></tbody>
            <tfoot id="bp-pv-tfoot"></tfoot>
          </table>
        </div>

        <div class="bp-bars-box" id="bp-pv-bars-wrap">
          <h3>التوزيع النسبي لأوزان الوحدات</h3>
          <div id="bp-pv-bars" class="bp-bars-list"></div>
        </div>

        <footer class="bp-a4-footer">
          <p>جدول مواصفات مُعدّ عبر وِساع — يُراجَع وفق دليل توزيع الدرجات المعتمد في مدرستك</p>
        </footer>
      </article>
    </section>
  </div>
</div>`;

  return appLayout({
    active: ['/wisaa/blueprint', '/wisaa/tools'],
    title: 'مُنشئ جدول المواصفات',
    page: 'blueprint',
    styles: ['/wisaa/blueprint.css'],
    scripts: ['/wisaa/blueprint-client.js'],
    body,
  });
}

// ============================================================================
// 2. /wisaa/builder — «مُجمّع الاختبارات الذكي من البنك»
// ============================================================================
export function renderBuilderPage(url) {
  const sp = url?.searchParams;
  const initGrade = GRADES.some(g => g.id === sp?.get('grade')) ? sp.get('grade') : 'm3';
  const initStage = GRADES.find(g => g.id === initGrade)?.stage || 'middle';
  const initSubject = SCHOOL_SUBJECTS.some(s => s.id === sp?.get('subject')) ? sp.get('subject') : 'math';
  const initExamType = EXAM_TYPE_OPTIONS.some(([id]) => id === sp?.get('examType')) ? sp.get('examType') : 'final';
  const rawTotal = Number(sp?.get('total'));
  const initTotal = Number.isFinite(rawTotal) && rawTotal >= 1 && rawTotal <= 60 ? Math.round(rawTotal) : 20;
  const rawMarks = Number(sp?.get('marks'));
  const initMarks = Number.isFinite(rawMarks) && rawMarks >= 1 && rawMarks <= 200 ? Math.round(rawMarks * 100) / 100 : initTotal;
  const initTitle = String(sp?.get('title') || '').trim().slice(0, 140);

  const body = `
<div class="bp-page bp-page--builder" id="bld-app">
  <div class="bp-no-print">
    ${breadcrumbs([['/wisaa/home', 'الرئيسية'], ['/wisaa/tools', 'أدوات المعلم'], [null, 'مُجمّع الاختبارات']], '/wisaa/tools')}
    <header class="bp-tool-head">
      <div class="bp-tool-id">
        <span class="bp-tool-ico bp-tool-ico--indigo" aria-hidden="true">${svg('layers', 20)}</span>
        <div>
          <h1>مُجمّع الاختبارات الذكي من البنك</h1>
          <p>تجميع متوازن حسب الوحدات · حتى ٤ نماذج (أ–د) · Word و OMR ومفتاح للمعلم أو رابط طلاب</p>
        </div>
      </div>
      <div class="bp-tool-actions">
        <span class="bp-tool-pill">${svg('shield', 14)}<span>معاينة بدون مفاتيح</span></span>
        <a class="wisaa-btn wisaa-btn--secondary bp-btn-sm" href="/wisaa/blueprint">${svg('calc', 15)}<span>جدول المواصفات</span></a>
      </div>
    </header>
  </div>

  <noscript>
    <div class="bp-alert bp-alert--warn">تحتاج هذه الأداة إلى تفعيل JavaScript في المتصفح لتجميع الأسئلة وتصديرها.</div>
  </noscript>

  <div id="bld-handoff-banner" class="bp-alert bp-alert--ok" hidden aria-live="polite"></div>

  <div class="bp-workspace bld-workspace">
    <!-- Filter & Assembly Controls -->
    <section class="bp-controls" aria-label="فلاتر وإعدادات تجميع الاختبار">
      <div class="bp-card">
        <div class="bp-card-head">
          <h2>${svg('filter', 20)}<span>نطاق الاختبار والوحدات</span></h2>
        </div>

        <div class="bp-grid-2 bp-select-grid">
          <div class="bp-field">
            <label class="wisaa-label" for="bld-stage">المرحلة</label>
            <select id="bld-stage" class="wisaa-select">${optionList(STAGES, initStage, s => s.full)}</select>
          </div>
          <div class="bp-field">
            <label class="wisaa-label" for="bld-grade">الصف الدراسي</label>
            <select id="bld-grade" class="wisaa-select">${gradeOptions(initGrade)}</select>
          </div>
          <div class="bp-field">
            <label class="wisaa-label" for="bld-subject">المادة الدراسية</label>
            <select id="bld-subject" class="wisaa-select">${optionList(SCHOOL_SUBJECTS, initSubject)}</select>
          </div>
          <div class="bp-field">
            <label class="wisaa-label" for="bld-exam-type">نوع الاختبار</label>
            <select id="bld-exam-type" class="wisaa-select">${optionList(EXAM_TYPE_OPTIONS, initExamType)}</select>
          </div>
        </div>

        <div class="bp-field">
          <label class="wisaa-label" for="bld-track">مصدر البنك</label>
          <select id="bld-track" class="wisaa-select">
            <option value="all">جميع الأسئلة المتاحة في البنك</option>
            <option value="general-ed">بنك التعليم العام (فترية ونهائية وتشخيصية)</option>
            <option value="central-exams">بنك الاختبارات المركزية</option>
            <option value="nafes">بنك نافس التدريبي داخل وِساع</option>
          </select>
        </div>

        <div class="bld-units-section">
          <div class="bld-units-head">
            <span class="wisaa-label">الوحدات المتاحة في البنك</span>
            <div class="bld-units-btns">
              <button type="button" class="bp-link-btn" id="bld-units-all">تحديد الكل</button>
              <span aria-hidden="true">·</span>
              <button type="button" class="bp-link-btn" id="bld-units-none">إلغاء الكل</button>
            </div>
          </div>
          <div id="bld-units-list" class="bld-units-list" aria-live="polite">
            <p class="bp-hint">جارٍ تحميل وحدات البنك…</p>
          </div>
        </div>

        <div class="bld-quick-wrap" id="bld-quick-wrap" hidden>
          <span class="bp-hint">نطاقات متوفرة الآن في البنك:</span>
          <div id="bld-quick-chips" class="bld-quick-chips"></div>
        </div>
      </div>

      <div class="bp-card">
        <div class="bp-card-head">
          <h2>${svg('clipboard', 20)}<span>مواصفات الورقة والترويسة</span></h2>
        </div>

        <div class="bp-grid-3">
          <div class="bp-field">
            <label class="wisaa-label" for="bld-count">عدد الأسئلة (${AR_DIGITS(5)}–${AR_DIGITS(60)})</label>
            <input id="bld-count" type="number" class="wisaa-input" min="1" max="60" step="1" value="${esc(initTotal)}">
          </div>
          <div class="bp-field">
            <label class="wisaa-label" for="bld-forms">عدد النماذج (${AR_DIGITS(1)}–${AR_DIGITS(4)})</label>
            <select id="bld-forms" class="wisaa-select">
              <option value="1" selected>نموذج واحد (أ)</option>
              <option value="2">نموذجان (أ، ب)</option>
              <option value="3">٣ نماذج (أ، ب، ج)</option>
              <option value="4">٤ نماذج (أ، ب، ج، د)</option>
            </select>
          </div>
          <div class="bp-field">
            <label class="wisaa-label" for="bld-marks">الدرجة الكلية</label>
            <input id="bld-marks" type="number" class="wisaa-input" min="1" max="200" step="0.5" value="${esc(initMarks)}">
          </div>
        </div>

        <div class="bp-grid-2 bp-select-grid">
          <div class="bp-field">
            <label class="wisaa-label" for="bld-hdr">نمط الترويسة (Word و PDF)</label>
            <select id="bld-hdr" class="wisaa-select">
              <option value="saudi" selected>ترويسة اختبار مدرسي سعودي (١٤٤٨ هـ)</option>
              <option value="full">ترويسة مدرسية كاملة</option>
              <option value="simple">ترويسة مبسطة</option>
            </select>
          </div>
          <div class="bp-field">
            <label class="wisaa-label" for="bld-term">الفصل الدراسي</label>
            <select id="bld-term" class="wisaa-select">
              <option value="الفصل الدراسي الأول" selected>الفصل الدراسي الأول</option>
              <option value="الفصل الدراسي الثاني">الفصل الدراسي الثاني</option>
            </select>
          </div>
        </div>

        <div class="bp-field">
          <label class="wisaa-label" for="bld-title">عنوان الاختبار</label>
          <input id="bld-title" type="text" class="wisaa-input" maxlength="140" value="${esc(initTitle)}" placeholder="يُملأ تلقائيًا أو اكتب عنوانك الخاص">
        </div>

        <div class="bp-grid-2">
          <div class="bp-field">
            <label class="wisaa-label" for="bld-school">اسم المدرسة (اختياري)</label>
            <input id="bld-school" type="text" class="wisaa-input" maxlength="100" placeholder="يظهر في ترويسة Word و OMR">
          </div>
          <div class="bp-field">
            <label class="wisaa-label" for="bld-teacher">اسم المعلم/ة (اختياري)</label>
            <input id="bld-teacher" type="text" class="wisaa-input" maxlength="80" placeholder="يظهر في ترويسة Word">
          </div>
        </div>

        <div class="bp-action-row">
          <button type="button" class="wisaa-btn wisaa-btn--primary bld-grow-btn" id="bld-assemble-btn">${svg('zap', 18)}<span>تجميع الأسئلة الآن</span></button>
          <button type="button" class="wisaa-btn wisaa-btn--secondary" id="bld-reshuffle-btn" disabled>${svg('spark', 17)}<span>إعادة خلط</span></button>
        </div>

        <p class="bp-hint bld-bank-note" id="bld-bank-note"></p>
      </div>
    </section>

    <!-- Preview & Connected Exports Column -->
    <section class="bp-preview-col" aria-label="معاينة الاختبار المُجمّع والتصدير">
      <div class="bp-action-card" id="bld-export-bar" hidden>
        <div class="bp-card-head">
          <h2>${svg('doc', 19)}<span>تصدير الاختبار ومشاركته</span></h2>
          <span class="bp-key-shield" title="لا تظهر مفاتيح الإجابة في المعاينة العامة أو ورقة الأسئلة">${svg('shield', 15)}<span>معاينة بدون مفاتيح إجابة</span></span>
        </div>

        <div class="bp-action-row">
          <button type="button" class="wisaa-btn wisaa-btn--primary" id="bld-sheet-docx-btn">${svg('doc', 18)}<span>تنزيل ورقة الأسئلة Word (.docx)</span></button>
          <button type="button" class="wisaa-btn wisaa-btn--secondary" id="bld-print-btn">${svg('print', 18)}<span>طباعة / PDF (A4)</span></button>
          <button type="button" class="wisaa-btn wisaa-btn--secondary" id="bld-key-docx-btn">${svg('shield', 18)}<span>تنزيل مفتاح الإجابة Word (.docx)</span></button>
          <button type="button" class="wisaa-btn wisaa-btn--secondary" id="bld-save-asm-btn">${svg('share', 18)}<span>حفظ كاختبار برابط طلاب</span></button>
        </div>

        <div class="bld-omr-row" id="bld-omr-wrap">
          <span class="bld-omr-label">${svg('grid', 16)}<span>ورقة التظليل OMR (.svg):</span></span>
          <div id="bld-omr-links" class="bld-omr-links"></div>
        </div>

        <div id="bld-action-status" class="bp-alert" hidden aria-live="polite"></div>
      </div>

      <div id="bld-gap-box" class="bp-alert bp-alert--warn" hidden role="status"></div>

      <div class="bp-card" id="bld-summary-card" hidden>
        <div class="bp-kpi-row" id="bld-kpis"></div>
        <div class="bld-skills-wrap" id="bld-skills-wrap" hidden>
          <h3>توزيع المهارات في الاختبار المُجمّع</h3>
          <div id="bld-skills-bar" class="bld-pills"></div>
        </div>
      </div>

      <div id="bld-questions-host" class="bld-questions-host" aria-live="polite">
        <div class="bld-empty-state bld-empty-canvas">
          <div class="bld-mini-sheet" aria-hidden="true">
            <div class="bld-ms-head">
              <span>ورقة اختبار A4</span>
              <b>نموذج (أ)</b>
              <span>١٤٤٨ هـ</span>
            </div>
            <div class="bld-ms-bar">
              <span>السؤال الأول: الاختيار من متعدد</span>
              <b>٢٠ درجة</b>
            </div>
            <div class="bld-ms-q">
              <i>١</i><span>تُجمع الأسئلة تلقائيًا حسب الوحدات والمهارات المختارة</span>
            </div>
            <div class="bld-ms-opts"><span><b>أ</b>···</span><span><b>ب</b>···</span><span><b>ج</b>···</span><span><b>د</b>···</span></div>
            <div class="bld-ms-q">
              <i>٢</i><span>مع الحفاظ على ترابط نصوص الفهم المقروء والأشكال</span>
            </div>
            <div class="bld-ms-foot">Word (.docx) · OMR (.svg) · حتى ٤ نماذج</div>
          </div>
          <div class="bld-ready-copy">
            <span class="bp-a4-pill">جاهز للتجميع الفوري</span>
            <strong>صمّم اختبارك المتوازن من البنك في ٣ خطوات</strong>
            <ol class="bld-ready-steps">
              <li><span>١</span><div><b>حدّد الصف والمادة والوحدات</b><small>تظهر أمام كل وحدة أعداد الأسئلة المتاحة حاليًا في البنك.</small></div></li>
              <li><span>٢</span><div><b>اضبط عدد الأسئلة والنماذج (أ–د)</b><small>تُخلط النماذج بترتيب متكافئ مع حماية نصوص القراءة.</small></div></li>
              <li><span>٣</span><div><b>اضغط «تجميع الأسئلة الآن» وصدّر</b><small>نزّل ورقة Word و OMR ومفتاح المعلم أو احفظ رابطًا للطلاب.</small></div></li>
            </ol>
          </div>
        </div>
      </div>
    </section>
  </div>
</div>`;

  return appLayout({
    active: ['/wisaa/builder', '/wisaa/tools'],
    title: 'مُجمّع الاختبارات الذكي',
    page: 'builder',
    styles: ['/wisaa/blueprint.css'],
    scripts: ['/wisaa/builder-client.js'],
    body,
  });
}
