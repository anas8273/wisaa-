// Wisa'a (وِساع) workspaces. Every result area is filled from a real API response;
// no canned outputs. Signed-in context (teacher, school, role) comes from /api/wisaa/me.
import {appLayout, breadcrumbs} from './wisaa-shell.mjs';
import {QUESTION_TYPES} from './content-engine.mjs';
import {REPORT_FAMILIES} from './wisaa-reports.mjs';
import {TOTAL_MODELS} from './catalog-lib.mjs';
const MODELS_COUNT_AR = String(TOTAL_MODELS).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);

const FAMILY_AR = {
  learning_outcomes: 'نتائج التعلّم', improvement_plan: 'التحسين والخطط', national_exams: 'الاختبارات الوطنية والتقويم',
  classroom_practice: 'الممارسات الصفية', professional_growth: 'النمو المهني', programs_initiatives: 'البرامج والمبادرات',
  school_admin: 'الإدارة المدرسية', evidence_portfolio: 'الشواهد والإنجاز', student_followup: 'متابعة الطالب', certificates: 'التقدير والشهادات',
};

const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const SVG_PATHS = {
  spark: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z"/>',
  camera: '<path d="M4 8h3l2-2h6l2 2h3a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z"/><circle cx="12" cy="14" r="3.5"/>',
  chart: '<path d="M4 19h16"/><path d="M7 15v-4"/><path d="M12 15V7"/><path d="M17 15v-6"/>',
  doc: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6"/><path d="M9 17h4"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 5.5v16"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18"/><path d="M12 3a14 14 0 0 0 0 18"/>',
  users: '<circle cx="9" cy="8" r="3"/><path d="M3 19a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 19a5 5 0 0 1 5-4"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>',
  layers: '<path d="M12 3l9 4.5-9 4.5-9-4.5L12 3z"/><path d="M3 12l9 4.5 9-4.5"/><path d="M3 16.5L12 21l9-4.5"/>',
  clipboard: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M9 11h6"/><path d="M9 15h4"/>',
  sound: '<path d="M11 5L6 9H3v6h3l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 6a8.5 8.5 0 0 1 0 12"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M3 12h18"/>',
  radio: '<circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M8.5 8.5a5 5 0 0 0 0 7"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M5.5 5.5a9.2 9.2 0 0 0 0 13"/><path d="M18.5 5.5a9.2 9.2 0 0 1 0 13"/>',
  award: '<circle cx="12" cy="9" r="5"/><path d="M9 14l-1 7 4-2 4 2-1-7"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
};
function ico(name, tone = 'teal', size = '') {
  const path = SVG_PATHS[name] || SVG_PATHS.spark;
  const cls = `wisaa-ico wisaa-ico--${tone}${size ? ' wisaa-ico--' + size : ''}`;
  return `<span class="${cls}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${path}</svg></span>`;
}
function pageHead(iconName, tone, title, subtitle, trail = null, backHref = '') {
  const crumbs = trail ? breadcrumbs(trail, backHref) : '';
  return `${crumbs}<section class="wisaa-page-head">${ico(iconName, tone)}<div><h1>${esc(title)}</h1><p class="wisaa-muted">${esc(subtitle)}</p></div></section>`;
}
function cardHead(iconName, tone, title) {
  return `<div class="wisaa-card-head">${ico(iconName, tone, 'sm')}<h2>${esc(title)}</h2></div>`;
}
function renderTabs(groupId, ariaLabel, tabs) {
  const buttons = tabs.map((t, i) => `<button type="button" class="ws-tab-btn${i === 0 ? ' is-active' : ''}" role="tab" aria-selected="${i === 0 ? 'true' : 'false'}" tabindex="${i === 0 ? '0' : '-1'}" data-tab-target="${esc(t.id)}">${esc(t.label)}</button>`).join('');
  const panels = tabs.map((t, i) => `<div class="ws-tab-panel${i === 0 ? ' is-active' : ''}" role="tabpanel" data-tab-id="${esc(t.id)}" aria-hidden="${i === 0 ? 'false' : 'true'}">${t.html}</div>`).join('');
  return `<div class="ws-tabs-wrap" data-ws-tabs="${esc(groupId)}"><div class="ws-tabs-bar" role="tablist" aria-label="${esc(ariaLabel)}">${buttons}</div>${panels}</div>`;
}
function renderDropzone({id, accept = '', capture = '', title, subtitle, ariaLabel, icon = 'doc', extraClass = ''}) {
  const path = SVG_PATHS[icon] || SVG_PATHS.doc;
  const cls = `ws-dropzone${extraClass ? ' ' + extraClass : ''}`;
  return `<div class="${cls}" data-ws-dropzone>
   <span class="ws-dropzone-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${path}</svg></span>
   <strong>${esc(title)}</strong>
   <small data-dz-filename data-dz-default="${esc(subtitle)}">${esc(subtitle)}</small>
   <input id="${esc(id)}" type="file"${accept ? ` accept="${esc(accept)}"` : ''}${capture ? ` capture="${esc(capture)}"` : ''} aria-label="${esc(ariaLabel || title)}">
  </div>`;
}

const TOOL_PAGES = new Set(['/wisaa/studio', '/wisaa/grading', '/wisaa/analytics', '/wisaa/reports', '/wisaa/teacher-tools', '/wisaa/school', '/wisaa/admin']);
function layout(active, title, body, {context = 'teacher', page = '', styles = [], scripts = [], description = '', canonicalPath = '', focus = false, mainClass = ''} = {}) {
  const act = TOOL_PAGES.has(active) ? [active, '/wisaa/tools'] : active;
  const canon = canonicalPath || (typeof active === 'string' ? active : '');
  return appLayout({active: act, title, description, canonicalPath: canon, body, page, context, styles, scripts, focus, mainClass});
}

const SAMPLE_STUDIO_PASTE = `1. ما حل المعادلة 2س + 3 = 11؟
أ) 3
ب) 4
ج) 5
د) 7
الإجابة: 4
الشرح: نطرح 3 من الطرفين فيصبح 2س = 8 ثم نقسم على 2.

2. ما قيمة 3 × (4 + 2)؟
أ) 14
ب) 18
ج) 24
د) 9
الإجابة: 18
الشرح: نبدأ بما داخل القوسين ثم نضرب.`;

const SAMPLE_NOOR_PASTE = `م\tاسم الطالب\tالدرجة
1\tأحمد علي\t٤
2\tسارة محمد\t٨
3\tخالد فهد\t١٢
4\tنورة سعد\t١٦
5\tعمر حسن\t٢٠
6\tفهد ناصر\tغائب
7\tريم سالم\tلم يرصد
\tالمجموع\t٦٠`;

const SAMPLE_SCHEDULE = `الأحد | الحصة 1 (07:30) | رياضيات | ثالث متوسط أ
الأحد | الحصة 2 (08:20) | رياضيات | ثالث متوسط ب
الأحد | الفسحة (09:10) | استراحة |
الاثنين | الحصة 1 (07:30) | رياضيات | ثالث متوسط أ`;

const SAMPLE_WRITING_DRAFT = 'القراءة اليومية تساعد الطالب على تنمية المفردات وتحسين الفهم في جميع المواد. مثلًا، يكتسب القارئ أساليب تعبير جديدة لأنه يطالع نصوصًا متنوعة، لذلك يرتفع مستواه الدراسي بوضوح.';
const SAMPLE_LIVE_QS = 'ما ناتج 1/2 + 1/4؟ | 2/6 | 3/4 | 1/8 | 2\nأي كسر يساوي 0.5؟ | 1/3 | 2/4 | 3/5 | 2';

export function renderWisaaStudioPage() {
  const types = QUESTION_TYPES.map(t => `<li><strong>${esc(t.nameAr)}</strong> <span class="wisaa-muted">(${esc(t.group)} · ${t.supportsFormsExport ? 'يُصدَّر إلى Forms' : 'للتطبيق المباشر والطباعة'})</span></li>`).join('');
  return layout('/wisaa/studio', 'المحتوى والاختبارات', `
${pageHead('spark', 'teal', 'استوديو الاختبارات والنماذج المتعددة', 'اختر نوع النشاط، الصق أسئلتك أو رد أي أداة ذكاء، راجعها، ثم ابنِ حتى ٤ نماذج متكافئة بترويسة اختبار مدرسي سعودي وصدّرها إلى Word أو Forms أو رابط طالب.', [['/wisaa/home', 'الرئيسية'], ['/wisaa/tools', 'أدوات المعلم'], [null, 'استوديو الاختبارات']], '/wisaa/tools')}

<div class="wisaa-stepper" aria-label="خطوات البناء">
 <span class="wisaa-step-pill is-active"><b>١</b> الإعداد والأسئلة</span>
 <span class="wisaa-step-pill"><b>٢</b> النماذج والتصدير والبنك</span>
 <span class="wisaa-step-pill"><b>٣</b> التسليمات والتصحيح والتدخل</span>
</div>

<div class="wisaa-mode-grid" role="group" aria-label="ماذا تريد أن تنشئ اليوم؟">
 <button type="button" class="wisaa-mode-card is-selected" data-studio-mode="exam" aria-pressed="true">
  ${ico('clipboard', 'soft-teal', 'sm')}
  <strong>اختبار متعدد النماذج</strong>
  <span>حتى ٤ نماذج متكافئة + Word بالترويسة السعودية + ورقة OMR ورابط طالب.</span>
 </button>
 <button type="button" class="wisaa-mode-card" data-studio-mode="worksheet" aria-pressed="false">
  ${ico('doc', 'soft-sky', 'sm')}
  <strong>ورقة عمل أو واجب</strong>
  <span>أسئلة مختارة على درس محدد للطباعة أو الحل التفاعلي.</span>
 </button>
 <button type="button" class="wisaa-mode-card" data-studio-mode="paste" aria-pressed="false">
  ${ico('spark', 'soft-amber', 'sm')}
  <strong>من موجّه أو رد ذكاء</strong>
  <span>انسخ موجّهًا جاهزًا لأي أداة ذكاء والصق الرد للفحص الفوري.</span>
 </button>
 <button type="button" class="wisaa-mode-card" data-studio-mode="remedial" aria-pressed="false">
  ${ico('target', 'soft-rose', 'sm')}
  <strong>تسليمات وخطة علاجية</strong>
  <span>اعرض اختبارك المحفوظ وصحّح المقالي وابنِ الحزمة المتصلة.</span>
 </button>
</div>

<div class="wisaa-split-2">
 <section class="wisaa-card" id="studio-step-1">
  ${cardHead('clipboard', 'teal', '١. الأسئلة والمصدر')}
  <div class="wisaa-form-grid">
   <label>الصف والمادة<input id="studio-grade-subject" class="wisaa-input" placeholder="مثال: ثالث متوسط — الرياضيات" data-sample="ثالث متوسط — الرياضيات"></label>
   <label>الموضوع<input id="studio-topic" class="wisaa-input" placeholder="مثال: المعادلات الخطية" data-sample="المعادلات الخطية"></label>
   <label>العدد<input id="studio-count" type="number" min="1" max="60" class="wisaa-input" value="5"></label>
  </div>
  <div class="wisaa-actions-row">
   <button type="button" id="studio-gen-prompt-btn" class="wisaa-btn wisaa-btn-ghost">موجّه قابل للنسخ لأداة ذكاء خارجية</button>
   <button type="button" class="wisaa-btn wisaa-btn-ghost" data-fill-sample="studio-step-1">تعبئة مثال جاهز</button>
  </div>
  <textarea id="studio-prompt-out" class="wisaa-textarea" rows="3" readonly aria-label="الموجّه" placeholder="اضغط الزر أعلاه لتوليد موجّه جاهز للنسخ…"></textarea>
  <label>الصق الأسئلة أو الرد (JSON أو ترقيم: 1. السؤال / أ) خيار / الإجابة:)
   <textarea id="studio-paste-in" class="wisaa-textarea" rows="7" placeholder="1. ما حل المعادلة 2س + 3 = 11؟&#10;أ) 3   ب) 4   ج) 5   د) 7&#10;الإجابة: 4" data-sample="${esc(SAMPLE_STUDIO_PASTE)}"></textarea></label>
  <div class="wisaa-actions-row">
   <button type="button" id="studio-parse-btn" class="wisaa-btn wisaa-btn-primary">افحص الأسئلة</button>
  </div>
  <div id="studio-parse-out" class="wisaa-preview-box" dir="auto" aria-live="polite"></div>
 </section>
 <section class="wisaa-card" id="studio-step-2">
  ${cardHead('layers', 'sky', '٢. النماذج والتصدير والبنك')}
  <div class="wisaa-form-grid">
   <label>عدد النماذج (حتى ٤)<input id="studio-form-count" type="number" min="1" max="4" value="4" class="wisaa-input"></label>
   <label>المدة (دقيقة)<input id="studio-duration" type="number" min="5" max="240" value="30" class="wisaa-input"></label>
   <label>ترويسة Word<select id="studio-hdr-mode" class="wisaa-input"><option value="saudi" selected>ترويسة اختبار مدرسي سعودي (١٤٤٨ هـ)</option><option value="full">ترويسة مدرسية</option><option value="simple">مبسطة</option></select></label>
   <label>اسم المدرسة (اختياري للطباعة)<input id="studio-school-name" class="wisaa-input" placeholder="مثال: متوسطة الملك عبدالعزيز"></label>
  </div>
  <label class="wisaa-check"><input type="checkbox" id="studio-restricted"> اختبار مقيد (يمنع إعادة التسليم ويحجب المفاتيح والدرجة الفورية عن الطالب)</label>
  <div class="wisaa-actions-row">
   <button type="button" id="studio-save-asm-btn" class="wisaa-btn wisaa-btn-primary" disabled>احفظ كاختبار برابط طلاب</button>
   <button type="button" id="studio-build-forms-btn" class="wisaa-btn wisaa-btn-secondary" disabled>ابنِ النماذج</button>
   <button type="button" id="studio-save-bank-btn" class="wisaa-btn wisaa-btn-ghost" disabled>احفظ في البنك الدائم</button>
  </div>
  <div class="wisaa-actions-row">
   <button type="button" id="studio-export-docx-btn" class="wisaa-btn wisaa-btn-ghost" disabled>Word بالترويسة السعودية (.docx)</button>
   <button type="button" id="studio-forms-export-btn" class="wisaa-btn wisaa-btn-ghost" disabled>حزمة Microsoft Forms</button>
   <a id="studio-sheet-link" class="wisaa-btn wisaa-btn-ghost" href="/api/wisaa/omr/print?questions=20" target="_blank" rel="noopener">ورقة إجابة OMR للطباعة</a>
  </div>
  <div id="studio-forms-out" class="wisaa-preview-box" dir="auto" aria-live="polite"><p class="wisaa-muted">افحص الأسئلة أولًا؛ لا تُبنى نماذج من بنك فارغ.</p></div>
  <div id="studio-saved-out" class="wisaa-preview-box wisaa-mt" aria-live="polite"></div>
  <div class="wisaa-actions-row wisaa-mt">
   <button type="button" id="studio-load-bank-btn" class="wisaa-btn wisaa-btn-secondary">اعرض بنكي الدائم</button>
   <button type="button" id="studio-load-asm-btn" class="wisaa-btn wisaa-btn-secondary">اختباراتي المحفوظة</button>
  </div>
  <details class="wisaa-details"><summary>قوالب Microsoft Forms الموثقة (رابط تكرار رسمي فقط)</summary>
   <div class="wisaa-form-grid wisaa-mt">
    <label>عنوان القالب<input id="forms-tpl-title" class="wisaa-input" placeholder="مثال: اختبار المعادلات الخطية"></label>
    <label>رابط التكرار (forms.office.com)<input id="forms-tpl-url" class="wisaa-input" placeholder="https://forms.office.com/Pages/ShareFormPage.aspx?..."></label>
    <label>الظهور<select id="forms-tpl-vis" class="wisaa-input"><option value="private">خاص بي</option><option value="school">المدرسة</option><option value="community">المجتمع</option></select></label>
   </div>
   <div class="wisaa-actions-row"><button type="button" id="forms-tpl-save-btn" class="wisaa-btn wisaa-btn-secondary">احفظ القالب</button><button type="button" id="forms-tpl-list-btn" class="wisaa-btn wisaa-btn-ghost">اعرض القوالب</button></div>
   <div id="forms-tpl-out" class="wisaa-preview-box" aria-live="polite"></div>
  </details>
  <details class="wisaa-details"><summary>أنواع الأسئلة المدعومة (٢٥ نوعًا) وتوافقها مع Forms</summary><ul class="wisaa-list-compact">${types}</ul></details>
 </section>
</div>
<section class="wisaa-card wisaa-mt" id="studio-submissions-section" hidden>
 ${cardHead('target', 'emerald', '٣. تسليمات الطلاب، التصحيح اليدوي بسجل تدقيق، والتدخل العلاجي المتصل')}
 <p class="wisaa-muted">البنود المقالية والإنشائية تُفصل عن الدرجات الآلية ولا تتحول إلى صفر، ويبني زر التدخل المتصل خطة علاجية وكراسة طالب Word ومسودة تقرير بمؤشرات مقفلة من التسليمات الفعلية.</p>
 <div id="studio-submissions-out" aria-live="polite"></div>
 <div id="studio-intervention-out" class="wisaa-preview-box wisaa-mt" aria-live="polite"></div>
</section>`, {
    page: 'studio',
    description: 'استوديو بناء الاختبارات متعددة النماذج في وِساع: فحص الأسئلة، إنشاء حتى ٤ نماذج متكافئة، تصدير Word وMicrosoft Forms، ومشاركة رمز وQR للطلاب.',
    scripts: ['/assets/wisaa-visuals/wisaa-charts.js', '/vendor/qrcode.js?v=2.0.4'],
  });
}

export function renderWisaaExamPage() {
  return layout('/wisaa/exam', 'دخول اختبار وِساع', `
${pageHead('clipboard', 'teal', 'اختبار الطالب عبر رمز المشاركة', 'أدخل رمز الاختبار الذي شاركه معلمك واسمك لبدء الحل بهدوء. الأسئلة المقالية تُحفظ لتصحيح المعلم دون احتسابها صفرًا.', [['/wisaa/student', 'مساحة الطالب'], [null, 'اختبار برمز']], '/wisaa/student')}
<section class="wisaa-card wisaa-narrow" id="exam-join-card">
 ${cardHead('spark', 'teal', 'بيانات الدخول للاختبار')}
 <div class="wisaa-form-grid">
  <label>رمز الاختبار (٨ أحرف/أرقام)<input id="exam-code" class="wisaa-input wisaa-code-input" maxlength="16" autocomplete="off" placeholder="AB3D5F7H"></label>
  <label>اسم الطالب<input id="exam-student-name" class="wisaa-input" maxlength="120" autocomplete="name" placeholder="اكتب اسمك الكامل"></label>
 </div>
 <label>معرّف الطالب أو رقمه (اختياري)<input id="exam-student-ref" class="wisaa-input" maxlength="80" placeholder="مثال: STU-3A-14"></label>
 <div class="wisaa-actions-row">
  <button type="button" id="exam-load-btn" class="wisaa-btn wisaa-btn-primary">فتح الاختبار</button>
 </div>
 <div id="exam-status" class="wisaa-preview-box" aria-live="polite"></div>
</section>
<section class="wisaa-card wisaa-mt" id="exam-paper" hidden>
 <div class="wisaa-exam-head">
  <div>
   <h2 id="exam-title"></h2>
   <div class="wisaa-chips-row">
    <span id="exam-form-badge" class="wisaa-badge"></span>
    <span id="exam-count-badge" class="wisaa-badge"></span>
   </div>
  </div>
  <div id="exam-timer" class="wisaa-exam-timer" aria-live="polite"></div>
 </div>
 <div id="exam-restricted-note" class="wisaa-alert-warn" hidden>هذا اختبار مقيد: يُسمح بتسليم واحد فقط، وتُحجب المفاتيح والتعليلات والدرجات الفورية حتى اعتماد المعلم.</div>
 <div id="exam-progress-wrap" class="wexam-progress-bar" aria-live="polite" hidden></div>
 <nav id="exam-jump-rail" class="wexam-jump-rail" aria-label="الانتقال السريع بين الأسئلة" hidden></nav>
 <div id="exam-questions" class="wisaa-stack wisaa-mt" dir="auto"></div>
 <div class="wisaa-actions-row wisaa-mt">
  <button type="button" id="exam-submit-btn" class="wisaa-btn wisaa-btn-primary">تسليم الإجابات</button>
 </div>
 <div id="exam-result" class="wisaa-preview-box" aria-live="polite"></div>
</section>`, {
    page: 'exam',
    context: 'learner',
    description: 'بوابة دخول الطالب لحل اختبارات وِساع عبر رمز المشاركة مع حفظ تلقائي للمسودة، شريط تقدم مباشر، وتنقل سريع بين الأسئلة.',
  });
}

export function renderWisaaGradingPage() {
  const omrPanel = `<section class="wisaa-card" id="omr-card">
  ${cardHead('camera', 'teal', 'تصحيح ورقة الإجابة (OMR) بالكاميرا ودفعة الفصل')}
  <p class="wisaa-muted">ابدأ بالتصوير المباشر بكاميرا الجوال أو ارفع صورة الورقة المطبوعة بزواياها الأربع. المواضع الملتبسة تُعرض للحسم الفوري بنقرة واحدة ولا تتحول إلى صفر أبدًا.</p>
  <div class="wisaa-actions-row wisaa-mt">
   <button type="button" id="omr-cam-btn" class="wisaa-btn wisaa-btn-primary">تصوير مباشر بالكاميرا (OMR)</button>
   <a id="omr-print-link" href="/api/wisaa/omr/print?questions=20&amp;written=1&amp;form=%D8%A3&amp;perPage=1" class="wisaa-btn wisaa-btn-secondary" target="_blank" rel="noopener">طباعة ورقة الإجابة A4</a>
   <button type="button" id="omr-preview-toggle" class="wisaa-btn wisaa-btn-ghost" aria-expanded="false" aria-controls="omr-sheet-preview">معاينة الورقة</button>
   <button type="button" class="wisaa-btn wisaa-btn-ghost" data-fill-sample="omr-card">تعبئة مثال مفتاح</button>
  </div>
  <div class="wisaa-form-grid wisaa-mt">
   <label>عدد الأسئلة<input id="omr-count" type="number" min="1" max="60" value="20" class="wisaa-input"></label>
   <label>نموذج الورقة للمطابقة<select id="omr-form-code" class="wisaa-input" aria-label="رمز النموذج المراد تصحيحه"><option value="أ">النموذج أ (FORM-أ)</option><option value="ب">النموذج ب (FORM-ب)</option><option value="ج">النموذج ج (FORM-ج)</option><option value="د">النموذج د (FORM-د)</option></select></label>
   <label>تنسيق الطباعة<select id="omr-per-page" class="wisaa-input" aria-label="عدد أوراق OMR في الصفحة"><option value="1">١ ورقة بالصفحة (A4 قياسي للمسح الضوئي)</option><option value="2">٢ ورقة بالصفحة (توفير ورق — أفقي)</option></select></label>
   <label>مفتاح النموذج<input id="omr-key" class="wisaa-input" placeholder="مثال: أبجدأبجدأبجدأبجدأبجد" data-sample="أبجدأبجدأبجدأبجدأبجد" inputmode="text"></label>
   ${renderDropzone({
     id: 'omr-file',
     accept: 'image/*',
     capture: 'environment',
     icon: 'camera',
     title: 'اسحب صورة ورقة الإجابة (PNG / JPG) هنا أو اخترها من جهازك',
     subtitle: 'تأكّد من ظهور علامات الزوايا الأربع بالكامل في الإطار',
     ariaLabel: 'صورة ورقة الإجابة OMR',
     extraClass: 'wisaa-field-full',
   })}
  </div>
  <div id="omr-sheet-preview" class="wisaa-subcard wisaa-mt" hidden></div>
  <label class="wisaa-check"><input type="checkbox" id="omr-persist"> احفظ النتيجة في مساحتي (يتطلب تسجيل الدخول)</label>
  <div class="wisaa-actions-row wisaa-mt">
   <button type="button" id="omr-read-btn" class="wisaa-btn wisaa-btn-secondary">اقرأ الصورة المرفوعة</button>
  </div>
  <div id="omr-out" class="wisaa-preview-box" aria-live="polite"></div>
  <div id="omr-resolve-box" class="wisaa-mt" aria-live="polite"></div>
  <div id="omr-batch-box" class="wisaa-mt" aria-live="polite"></div>
 </section>`;

  const livePanel = `<section class="wisaa-card" id="grading-live-card">
  ${cardHead('radio', 'teal', 'الجلسات الصفية الحية وبطاقات الكاميرا')}
  <p class="wisaa-muted">ثلاث واجهات متكاملة للدرس التفاعلي: لوحة تحكم المعلم بإطلاق فوري من بنك ${MODELS_COUNT_AR} نموذجًا، وشاشة عرض صافية للسبورة دون أسماء طلاب، وأجهزة الطلاب برمز دخول — أو بطاقات كاميرا صفية بلا أجهزة.</p>
  <div class="wisaa-card-grid-3 wisaa-mt">
   <a href="/wisaa/live/host" class="wisaa-list-card">${ico('radio', 'soft-teal', 'sm')}<div><strong>لوحة المعلم (إطلاق فوري)</strong><small>أنشئ جلسة أو أطلق نموذجًا من البنك وتابع الإجابات لحظيًا.</small></div></a>
   <a href="/wisaa/live/display" class="wisaa-list-card">${ico('chart', 'soft-emerald', 'sm')}<div><strong>شاشة السبورة الصفية</strong><small>عرض داكن عالي التباين مع QR وتوزيع الإجابات بلا أسماء.</small></div></a>
   <a href="/wisaa/live/join" class="wisaa-list-card">${ico('users', 'soft-amber', 'sm')}<div><strong>دخول الطالب برمز</strong><small>انضمام سريع بـ ٦ أرقام وبطاقات إجابة متمايزة الأشكال.</small></div></a>
  </div>
  <div class="wisaa-actions-row wisaa-mt">
   <a href="/wisaa/live/host" class="wisaa-btn wisaa-btn-primary">ابدأ جلسة (معلم)</a>
   <a href="/wisaa/live/join" class="wisaa-btn wisaa-btn-secondary">دخول طالب</a>
   <a href="/wisaa/live/display" class="wisaa-btn wisaa-btn-ghost">شاشة العرض</a>
   <label class="wisaa-inline-field" aria-label="عدد بطاقات الطلاب"><span class="wisaa-muted">عدد البطاقات:</span><input id="cards-count-input" type="number" min="1" max="60" value="20" class="wisaa-input wisaa-input--compact"></label>
   <a id="cards-print-link" href="/api/wisaa/live/cards.print?count=20" class="wisaa-btn wisaa-btn-ghost" target="_blank" rel="noopener">طباعة بطاقات الكاميرا (A4)</a>
  </div>
 </section>`;

  const rosterPanel = `<section class="wisaa-card" id="grading-roster-card">
  ${cardHead('users', 'teal', 'تحديث كشف المدرسة ومقارنة الفروق (Excel)')}
  <p class="wisaa-muted">ارفع ملف Excel لكشف طلاب المدرسة. تُعرض الفروق بدقة (إضافة، نقل فصل، دون تغيير، يحتاج مراجعة) قبل الاعتماد؛ غياب طالب من ملف جزئي لا يحذفه أبدًا.</p>
  ${renderDropzone({
    id: 'roster-file',
    accept: '.xlsx',
    icon: 'users',
    title: 'اسحب ملف كشف المدرسة (.xlsx) هنا أو اختره من جهازك',
    subtitle: 'معاينة آمنة للفروق قبل الحفظ دون حذف أي سجل سابق',
    ariaLabel: 'ملف كشف الطلاب Excel',
  })}
  <div class="wisaa-actions-row wisaa-mt">
   <button type="button" id="roster-preview-btn" class="wisaa-btn wisaa-btn-primary">معاينة الفرق</button>
   <button type="button" id="roster-commit-btn" class="wisaa-btn wisaa-btn-secondary" disabled>اعتماد التحديث</button>
  </div>
  <div id="roster-out" class="wisaa-preview-box" aria-live="polite"></div>
 </section>`;

  return layout('/wisaa/grading', 'التصحيح والجلسات', `
${pageHead('camera', 'teal', 'التصحيح بالكاميرا والجلسات الصفية', 'صحّح أوراق الإجابة OMR بالكاميرا والدفعة، أدر جلسة صفية حية للسبورة، أو حدّث كشف المدرسة بمقارنة آمنة للفروق.', [['/wisaa/home', 'الرئيسية'], ['/wisaa/tools', 'أدوات المعلم'], [null, 'التصحيح والجلسات']], '/wisaa/tools')}
${renderTabs('grading', 'مساحات التصحيح والجلسات', [
  {id: 'omr', label: 'تصحيح OMR بالكاميرا والدفعة', html: omrPanel},
  {id: 'live', label: 'الجلسات الصفية الحية', html: livePanel},
  {id: 'roster', label: 'تحديث كشف المدرسة ومقارنة الفروق', html: rosterPanel},
])}`, {
    page: 'grading',
    description: 'استوديو التصحيح الضوئي (OMR) بالكاميرا المباشرة وحسم المواضع الملتبسة ودفعة الفصل، مع إدارة الجلسات الصفية الحية وتحديث كشوف الطلاب.',
    scripts: ['/assets/wisaa-visuals/wisaa-omr-studio.js'],
  });
}

export function renderWisaaAnalyticsPage() {
  const noorPanel = `<section class="wisaa-card" id="noor-card">
  ${cardHead('chart', 'teal', 'كشف «نور» وتحليل الإتقان الفوري')}
  <div class="wisaa-actions-row">
   <button type="button" id="noor-try-sample-btn" class="wisaa-btn wisaa-btn-primary">جرّب ببيانات فصل افتراضي</button>
   <span class="wisaa-muted">يعزل الغائبين ومن لم تُرصد درجاتهم تلقائيًا عن المتوسط ونسبة النجاح.</span>
  </div>
  <div class="wisaa-form-grid wisaa-mt">
   ${renderDropzone({
     id: 'noor-file',
     accept: '.xlsx',
     icon: 'doc',
     title: 'اسحب ملف كشف «نور» (.xlsx) هنا أو اختره من جهازك',
     subtitle: 'يدعم تصدير نظام نور بصيغة Excel — مع عزل كامل لحالات الغائب ولم يُرصد',
     ariaLabel: 'ملف كشف نور Excel',
     extraClass: 'wisaa-field-full',
   })}
   <label class="wisaa-field-full">الدرجة العظمى (مطلوبة لحساب النسب المئوية)<input id="noor-max" type="number" min="1" class="wisaa-input" placeholder="مثال: 20"></label>
  </div>
  <label class="wisaa-check"><input type="checkbox" id="noor-persist"> احفظ الاستيراد في مساحتي لمقارنة الاستيراد التالي</label>
  <div class="wisaa-actions-row wisaa-mt">
   <button type="button" id="noor-file-btn" class="wisaa-btn wisaa-btn-primary">حلّل الملف</button>
  </div>
  <details class="wisaa-details"><summary>أو الصق جدول الدرجات مباشرة</summary>
   <textarea id="noor-paste-input" class="wisaa-textarea" rows="6" placeholder="م&#9;اسم الطالب&#9;الدرجة&#10;1&#9;أحمد علي&#9;18&#10;2&#9;سالم فهد&#9;غائب" data-sample="${esc(SAMPLE_NOOR_PASTE)}"></textarea>
   <div class="wisaa-actions-row">
    <button type="button" id="noor-analyze-btn" class="wisaa-btn wisaa-btn-secondary">حلّل النص</button>
    <button type="button" class="wisaa-btn wisaa-btn-ghost" data-fill-sample="noor-card">تعبئة مثال كشف</button>
   </div>
  </details>
  <div id="noor-sample-preview" class="wchart-preview-sample wisaa-mt" aria-live="polite"></div>
  <div id="noor-output" class="wisaa-preview-box" aria-live="polite"></div>
  <div class="wisaa-actions-row wisaa-mt">
   <button type="button" id="analytics-connect-btn" class="wisaa-btn wisaa-btn-secondary" disabled>بناء الحزمة المتصلة (خطة علاجية + كراسة طالب Word + مسودة تقرير)</button>
  </div>
  <div id="analytics-connect-out" class="wisaa-preview-box" aria-live="polite"></div>
 </section>`;

  const formsPanel = `<section class="wisaa-card" id="forms-card">
  ${cardHead('layers', 'teal', 'مطابقة نتائج Microsoft Forms مع كشف الفصل')}
  <p class="wisaa-muted">من Forms: اختر «فتح النتائج في Excel» ثم ارفع الملف مع كشف الفصل (اسم في كل سطر، ويمكن إضافة البريد بعد فاصلة) لفرز المطابق والمتكرر ومن لم يسلّم دون احتساب صفر.</p>
  <div class="wisaa-form-grid">
   ${renderDropzone({
     id: 'forms-file',
     accept: '.xlsx',
     icon: 'layers',
     title: 'اسحب ملف نتائج Microsoft Forms (.xlsx) هنا أو اختره',
     subtitle: 'يُطابَق بدقة مع كشف الفصل أدناه لفرز مجموعة التفوق والدعم العلاجي',
     ariaLabel: 'ملف نتائج Microsoft Forms Excel',
     extraClass: 'wisaa-field-full',
   })}
   <label class="wisaa-field-full">الدرجة العظمى<input id="forms-max" type="number" min="1" class="wisaa-input" placeholder="مثال: 20"></label>
  </div>
  <label>كشف الفصل (اسم في كل سطر)<textarea id="forms-roster" class="wisaa-textarea" rows="5" placeholder="أحمد علي, ahmad@school.example&#10;نورة القحطاني, noura@school.example"></textarea></label>
  <div class="wisaa-actions-row wisaa-mt">
   <button type="button" id="forms-match-btn" class="wisaa-btn wisaa-btn-primary">طابق النتائج بالكشف</button>
  </div>
  <div id="forms-out" class="wisaa-preview-box" aria-live="polite"></div>
 </section>`;

  const plansPanel = `<section class="wisaa-card" id="plans-card">
  ${cardHead('target', 'emerald', 'الخطط العلاجية المحفوظة وإعادة القياس البعدي (Δ)')}
  <p class="wisaa-muted">تابع تنفيذ خططك العلاجية، سجّل شواهد التنفيذ، نزّل كراسة الطالب Word (خالية من المفاتيح)، وأجرِ إعادة قياس بعدي مستقل لحساب فرق النقاط المئوية (Δ) مع عزل الغائبين.</p>
  <div class="wisaa-actions-row">
   <button type="button" id="plans-refresh-btn" class="wisaa-btn wisaa-btn-primary">عرض خططي العلاجية المحفوظة</button>
  </div>
  <div id="plans-list-out" class="wisaa-stack wisaa-mt" aria-live="polite"></div>
 </section>`;

  const certsPanel = `<section class="wisaa-card" id="cert-card">
  ${cardHead('award', 'sapphire-gold', 'استوديو الشهادات الجماعية والفردية (٤ ثيمات للطباعة وWord)')}
  <div class="wisaa-split-2">
   <div class="wisaa-stack">
    <div class="wcert-themes" role="radiogroup" aria-label="تصميم الشهادة">
     <button type="button" class="wcert-theme-btn is-active" data-cert-theme="sapphire" role="radio" aria-checked="true"><span class="wcert-swatch wcert-swatch--sapphire" aria-hidden="true"></span><span>ياقوتي ملكي</span></button>
     <button type="button" class="wcert-theme-btn" data-cert-theme="heritage" role="radio" aria-checked="false"><span class="wcert-swatch wcert-swatch--heritage" aria-hidden="true"></span><span>تراثي سعودي</span></button>
     <button type="button" class="wcert-theme-btn" data-cert-theme="navy" role="radio" aria-checked="false"><span class="wcert-swatch wcert-swatch--navy" aria-hidden="true"></span><span>كحلي أكاديمي</span></button>
     <button type="button" class="wcert-theme-btn" data-cert-theme="mono" role="radio" aria-checked="false"><span class="wcert-swatch wcert-swatch--mono" aria-hidden="true"></span><span>أحادي للطباعة</span></button>
    </div>
    <div class="wisaa-form-grid">
     <label>اسم المدرسة<input id="cert-school" class="wisaa-input" placeholder="مثال: ابتدائية الملك فهد" data-sample="مدرسة الأفق النموذجية"></label>
     <label>العنوان<input id="cert-title" class="wisaa-input" placeholder="مثال: شهادة شكر وتفوق" data-sample="شهادة تفوق"></label>
     <label>سبب الاستحقاق<input id="cert-criterion" class="wisaa-input" placeholder="مثال: التميّز في اختبار الفترة الأولى" data-sample="الحصول على ٩٠٪ فأعلى في اختبار الفترة"></label>
     <label>التوقيع (نص فقط)<input id="cert-signer" class="wisaa-input" placeholder="مثال: مدير المدرسة" data-sample="مدير المدرسة"></label>
     <label>تاريخ الإصدار (اختياري — ميلادي أو هجري)<input id="cert-date" class="wisaa-input" placeholder="مثال: ١٥ رمضان ١٤٤٨ هـ (أو تاريخ اليوم تلقائيًا)"></label>
    </div>
    <label class="wisaa-check"><input type="checkbox" id="cert-include-crest"> تضمين شعار «وِساع» الأحادي أعلى الشهادة (اختياري)</label>
    <div class="wcert-names-head"><label for="cert-names">الأسماء (اسم في كل سطر؛ أضف «،ط» للطالبة)</label><span id="cert-count-pill" class="wcert-count-pill" aria-live="polite"></span></div>
    <textarea id="cert-names" class="wisaa-textarea" rows="5" placeholder="سالم العتيبي&#10;نورة القحطاني،ط" data-sample="سالم العتيبي&#10;نورة القحطاني،ط"></textarea>
    <div class="wisaa-actions-row">
     <button type="button" id="cert-preview-btn" class="wisaa-btn wisaa-btn-primary">معاينة الشهادات</button>
     <button type="button" id="cert-bundle-btn" class="wisaa-btn wisaa-btn-secondary">تنزيل الحزمة (Word + HTML)</button>
     <button type="button" id="cert-docx-btn" class="wisaa-btn wisaa-btn-ghost">ملف Word موحّد (.docx)</button>
     <button type="button" id="cert-print-btn" class="wisaa-btn wisaa-btn-ghost">طباعة / PDF</button>
    </div>
    <div class="wisaa-actions-row">
     <button type="button" id="cert-from-excellence" class="wisaa-btn wisaa-btn-ghost" disabled>تعبئة المتفوقين من التحليل</button>
     <button type="button" class="wisaa-btn wisaa-btn-ghost" data-fill-sample="cert-card">تعبئة مثال شهادات</button>
    </div>
   </div>
   <div class="wisaa-stack">
    <div class="wisaa-card-head">${ico('award', 'soft-sapphire-gold', 'sm')}<h3>معاينة الشهادة الحية</h3></div>
    <div id="cert-out" class="wisaa-preview-box" aria-live="polite"><p class="wisaa-muted">اختر أحد الثيمات الأربعة وأدخل الأسماء ثم اضغط «معاينة الشهادات» لعرض البطاقة بحجمها الكامل دون قص.</p></div>
   </div>
  </div>
 </section>`;

  return layout('/wisaa/analytics', 'النتائج والشهادات', `
${pageHead('chart', 'teal', 'النتائج والخطط العلاجية والشهادات', 'استورد كشوف الدرجات فورًا لتحليل الإتقان وإصدار الخطط العلاجية والشهادات مع عزل كامل للغائبين.', [['/wisaa/home', 'الرئيسية'], ['/wisaa/tools', 'أدوات المعلم'], [null, 'النتائج والخطط']], '/wisaa/tools')}
<div class="wc-mastery-legend" aria-label="دليل مستويات الإتقان">
 <span class="wc-mleg-pill"><i class="wc-mleg-dot wc-mleg-dot--ok" aria-hidden="true"></i> إتقان وتفوق (٨٥٪ فأعلى)</span>
 <span class="wc-mleg-pill"><i class="wc-mleg-dot wc-mleg-dot--mid" aria-hidden="true"></i> ممارسة وتثبيت (٦٠٪ – ٨٤٪)</span>
 <span class="wc-mleg-pill"><i class="wc-mleg-dot wc-mleg-dot--low" aria-hidden="true"></i> دعم علاجي (أقل من ٦٠٪)</span>
 <span class="wc-mleg-pill"><i class="wc-mleg-dot wc-mleg-dot--abs" aria-hidden="true"></i> غائب / لم يُرصد (معزول عن المتوسط)</span>
</div>
${renderTabs('analytics', 'أدوات النتائج والخطط والشهادات', [
  {id: 'noor', label: 'كشف «نور» وتحليل الإتقان', html: noorPanel},
  {id: 'forms', label: 'مطابقة Microsoft Forms', html: formsPanel},
  {id: 'plans', label: 'الخطط العلاجية والقياس البعدي (Δ)', html: plansPanel},
  {id: 'certs', label: 'استوديو الشهادات (٤ ثيمات)', html: certsPanel},
])}`, {
    page: 'analytics',
    styles: ['/wisaa/catalog.css'],
    scripts: ['/assets/wisaa-visuals/wisaa-charts.js'],
    description: 'تحليل نتائج نور وMicrosoft Forms برسوم إحصائية فورية، بناء الخطط العلاجية وإعادة القياس البعدي (Δ)، وإصدار شهادات التقدير بأربعة تصاميم جاهزة للطباعة.',
  });
}

export function renderWisaaReportsPage() {
  const families = REPORT_FAMILIES.map(f => `<option value="${f}">${esc(FAMILY_AR[f])}</option>`).join('');
  const dzIco = `<span class="wc-dz-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${SVG_PATHS.doc}</svg></span>`;
  return layout('/wisaa/reports', 'التقارير والشواهد', `
${pageHead('doc', 'indigo', 'استوديو التقارير والشواهد', 'أعدّ تقارير الأنشطة والمبادرات والاختبارات بمرونة كاملة مع قفل الأرقام المحسوبة ضد التعديل اليدوي وسجل إصدارات واعتماد مدير المدرسة.', [['/wisaa/home', 'الرئيسية'], ['/wisaa/tools', 'أدوات المعلم'], [null, 'التقارير والشواهد']], '/wisaa/tools')}
<div class="wc-reports-workspace">
 <div class="wc-reports-main">
  <section class="wisaa-card">
   ${cardHead('clipboard', 'sky', 'تقاريري المحفوظة')}
   <div class="wisaa-form-grid"><label>بحث<input id="rep-search" class="wisaa-input" placeholder="ابحث بعنوان التقرير"></label><label>الحالة<select id="rep-filter" class="wisaa-input"><option value="">الكل</option><option value="not_submitted">لم يقدم</option><option value="in_review">قيد المراجعة</option><option value="returned">أعيد للتعديل</option><option value="approved_internal">معتمد داخليًا</option><option value="finalized_personal">منتهٍ بصفة شخصية</option><option value="archived">مؤرشف</option></select></label></div>
   <div id="rep-list" class="wisaa-stack wisaa-mt" aria-live="polite"></div>
  </section>
  <section class="wisaa-card">
   ${cardHead('layers', 'teal', 'التقرير المفتوح والمراجعة')}
   <div id="rep-detail" class="wisaa-preview-box"><p class="wisaa-muted">اختر تقريرًا من القائمة أعلاه لفتحه أو تحرير أقسامه أو اعتماده، أو أنشئ مسودة جديدة من اللوحة المجاورة.</p></div>
  </section>
 </div>
 <section class="wisaa-card wc-reports-compose" id="rep-compose-card">
  ${cardHead('doc', 'indigo', 'إنشاء تقرير جديد')}
  <div class="wisaa-form-grid">
   <label class="wisaa-field-full">طريقة البدء<select id="rep-entry-mode" class="wisaa-input"><option value="prompt">من وصف نشاط أو مبادرة (بدون اختبار)</option><option value="template">من قالب مدرسي أو معتمد</option><option value="data">من بيانات أو نتائج صفية</option><option value="upload">من نموذج Word (.docx) أو نص مرفوع</option></select></label>
   <label>التصنيف<select id="rep-family" class="wisaa-input">${families}</select></label>
   <label>عنوان التقرير<input id="rep-title" class="wisaa-input" placeholder="مثال: تقرير تنفيذ مبادرة القراءة الصباحية" data-sample="تقرير تنفيذ مبادرة القراءة الصباحية"></label>
   <label>هوية المستند<input id="rep-identity" class="wisaa-input" placeholder="اسم المدرسة كما يظهر في الترويسة"></label>
   <label>مصدر القالب<select id="rep-origin" class="wisaa-input"><option value="platform">مصمم للمنصة</option><option value="school">مقدم من المدرسة</option><option value="official">رسمي موثق (يتطلب مرجعًا)</option></select></label>
   <label>مرجع القالب الرسمي<input id="rep-official-ref" class="wisaa-input" placeholder="الجهة، رقم النموذج، الإصدار والتاريخ"></label>
  </div>
  <details class="wisaa-details" id="rep-upload-box"><summary>استيراد هيكل نموذج من ملف Word (.docx) أو نص جاهز</summary>
   <div class="wisaa-form-grid wisaa-mt">
    <div class="wc-dropzone">
     <div class="wc-dz-head">${dzIco}<div><strong>اختر ملف Word (.docx) لاستخراج أقسامه</strong><small>يُستخرج هيكل العناوين والفقرات محليًا لتعبئته بوقائعك</small></div></div>
     <label class="wc-dz-pick"><span class="wisaa-sr-only">ملف Word (.docx)</span><input id="rep-upload-file" type="file" accept=".docx" class="wc-dz-input"></label>
    </div>
   </div>
   <label>أو الصق عناوين وفقرات النموذج<textarea id="rep-upload-text" class="wisaa-textarea" rows="3" placeholder="تقرير زيارة صفية&#10;1. أهداف الزيارة:&#10;2. الملاحظات الصفية:"></textarea></label>
   <button type="button" id="rep-parse-upload-btn" class="wisaa-btn wisaa-btn-secondary">استخرج هيكل النموذج</button>
   <div id="rep-upload-out" class="wisaa-preview-box" aria-live="polite"></div>
  </details>
  <label>الوقائع المسجلة<textarea id="rep-facts" class="wisaa-textarea" rows="4" placeholder="ما الذي نُفذ؟ متى؟ مع من؟ ما الملاحظات والأثر الملحوظ؟" data-sample="نُفذت مبادرة القراءة الصباحية بحضور 28 طالبًا مع توثيق بطاقات المتابعة الأسبوعية."></textarea></label>
  <div class="wisaa-actions-row">
   <button type="button" id="rep-save-btn" class="wisaa-btn wisaa-btn-primary">حفظ المسودة</button>
   <button type="button" class="wisaa-btn wisaa-btn-ghost" data-fill-sample="rep-compose-card">تعبئة مثال</button>
  </div>
 </section>
</div>`, {
    page: 'reports',
    styles: ['/wisaa/catalog.css'],
    description: 'استوديو إعداد التقارير والشواهد المدرسية في وِساع مع قفل المؤشرات المحسوبة، سجل الإصدارات، واعتماد مدير المدرسة وتصدير Word وPDF.',
  });
}

export function renderWisaaTeacherToolsPage() {
  const recordsLibPanel = `<div class="wisaa-split-2">
 <section class="wisaa-card" id="tr-card">
  ${cardHead('briefcase', 'emerald', 'سجلات المعلم وملف شواهد الأداء الوظيفي')}
  <p class="wisaa-muted">اكتمال ملف الشواهد أداة تنظيمية للمعلم ولا يُعد تقييمًا وظيفيًا رسميًا. السلوك اليومي منفصل عن الإحالة الرسمية، ويُمنع أي تشخيص طبي أو نفسي.</p>
  <div class="wisaa-form-grid">
   <label>نوع السجل<select id="tr-type" class="wisaa-input">
    <option value="performance_evidence">شاهد أداء وظيفي (QR)</option>
    <option value="lesson_prep">تحضير درس</option>
    <option value="followup">متابعة يومية</option>
    <option value="attendance">كشف حضور صريح</option>
    <option value="behavior_incident">ملاحظة سلوكية صفية</option>
    <option value="behavior_referral">إحالة سلوكية للموجه</option>
   </select></label>
   <label>العنوان<input id="tr-title" class="wisaa-input" placeholder="مثال: تفعيل استراتيجية التعلم النشط في الرياضيات" data-sample="تفعيل استراتيجية التعلم النشط في الرياضيات"></label>
   <label>الفصل<input id="tr-class" class="wisaa-input" placeholder="مثال: ثالث متوسط أ" data-sample="ثالث متوسط أ"></label>
   <label>التاريخ<input id="tr-date" type="date" class="wisaa-input"></label>
   <label>رابط الشاهد (https:// فقط — اختياري)<input id="tr-qr" class="wisaa-input" placeholder="https://example.edu.sa/evidence/1"></label>
   <label>معرّف الواقعة المرجعية (للإحالة السلوكية)<input id="tr-incident-id" class="wisaa-input" placeholder="تُملأ عند الإحالة من واقعة مسجّلة"></label>
  </div>
  <label>كشف الحضور الصريح (سطر لكل طالب: الاسم | حاضر أو غائب أو متأخر أو بعذر — مطلوب عند اختيار الحضور)
   <textarea id="tr-attendance-lines" class="wisaa-textarea" rows="2" placeholder="أحمد علي | حاضر&#10;سالم فهد | غائب"></textarea></label>
  <label>الوصف / الوقائع / الأثر الملحوظ<textarea id="tr-desc" class="wisaa-textarea" rows="3" placeholder="صف النشاط المنفذ والأثر الملحوظ على الطلاب…" data-sample="تنفيذ نشاط مجموعات متمايزة مع بطاقة خروج مستقلة أظهرت تحسنًا في حل المعادلات."></textarea></label>
  <div class="wisaa-actions-row">
   <button type="button" id="tr-save-btn" class="wisaa-btn wisaa-btn-primary">حفظ السجل</button>
   <button type="button" class="wisaa-btn wisaa-btn-ghost" data-fill-sample="tr-card">تعبئة مثال</button>
   <button type="button" id="tr-list-btn" class="wisaa-btn wisaa-btn-ghost">تحديث السجلات</button>
   <a id="tr-portfolio-docx" class="wisaa-btn wisaa-btn-secondary" href="/api/wisaa/teacher/portfolio.docx">تصدير ملف الأداء (Word)</a>
  </div>
  <div id="tr-out" class="wisaa-preview-box wisaa-mt" aria-live="polite"></div>
 </section>
 <section class="wisaa-card" id="lib-card">
  ${cardHead('users', 'teal', 'المكتبة المجتمعية والنسخ المستقل')}
  <p class="wisaa-muted">المشاركة للمدرسة أو المجتمع تجرّد المحتوى تلقائيًا من أي بيانات طلاب أو درجات. عند النسخ تنشأ نسخة مستقلة في مساحتك دون تعديل الأصل.</p>
  <div class="wisaa-form-grid">
   <label>عنوان المورد<input id="lib-title" class="wisaa-input" placeholder="مثال: حقيبة أنشطة المعادلات الخطية" data-sample="حقيبة أنشطة المعادلات الخطية"></label>
   <label>النوع<select id="lib-kind" class="wisaa-input"><option value="form">نموذج</option><option value="collection">حقيبة / مجموعة</option><option value="lesson">درس</option></select></label>
   <label>المادة<input id="lib-subject" class="wisaa-input" placeholder="مثال: الرياضيات" data-sample="الرياضيات"></label>
   <label>الصف<input id="lib-grade" class="wisaa-input" placeholder="مثال: ثالث متوسط" data-sample="ثالث متوسط"></label>
  </div>
  <label>وصف المورد (خالٍ من بيانات الطلاب)<textarea id="lib-desc" class="wisaa-textarea" rows="2" placeholder="وصف مختصر لأهداف المورد ومكوناته…" data-sample="أنشطة متدرجة وبطاقات خروج لمهارات المعادلات الخطية."></textarea></label>
  <div class="wisaa-actions-row">
   <button type="button" id="lib-create-btn" class="wisaa-btn wisaa-btn-primary">حفظ في مكتبتي</button>
   <button type="button" class="wisaa-btn wisaa-btn-ghost" data-fill-sample="lib-card">تعبئة مثال</button>
   <input id="lib-search" class="wisaa-input" placeholder="ابحث في المكتبة والمجموعات" aria-label="بحث في المكتبة">
   <button type="button" id="lib-list-btn" class="wisaa-btn wisaa-btn-ghost">تحديث</button>
  </div>
  <div id="lib-out" class="wisaa-stack wisaa-mt" aria-live="polite"></div>
 </section>
</div>`;

  const familyDiffPanel = `<div class="wisaa-split-2">
 <section class="wisaa-card" id="tt-family-card">
  ${cardHead('users', 'teal', 'إصدار رموز متابعة ولي الأمر')}
  <p class="wisaa-muted">أصدر رمز متابعة مؤقتًا لولي أمر طالب محدد ليطّلع على موجز ابنه وخطوة دعم منزلية من بوابة الأسرة دون أي بيانات لزملائه.</p>
  <div class="wisaa-form-grid">
   <label>اسم الطالب<input id="tt-fam-student-name" class="wisaa-input" placeholder="مثال: سالم العتيبي"></label>
   <label>معرّف الطالب (اختياري)<input id="tt-fam-student-ref" class="wisaa-input" placeholder="مثال: STU-3A-14"></label>
  </div>
  <label class="wisaa-check"><input type="checkbox" id="tt-fam-confirm-rel"> أؤكد التحقق من صفة ولي الأمر قبل مشاركة رمز المتابعة</label>
  <div class="wisaa-actions-row">
   <button type="button" id="tt-fam-create-btn" class="wisaa-btn wisaa-btn-primary">إصدار رمز لولي الأمر</button>
   <button type="button" id="tt-fam-list-btn" class="wisaa-btn wisaa-btn-ghost">الرموز الصادرة</button>
  </div>
  <div id="tt-fam-out" class="wisaa-preview-box wisaa-mt" aria-live="polite"></div>
 </section>
 <section class="wisaa-card" id="tt-diff-card">
  ${cardHead('layers', 'amber', 'إعداد أنشطة متمايزة لثلاثة مستويات (دعم / ممارسة / إثراء)')}
  <p class="wisaa-muted">ولّد ثلاث نسخ متوازنة تحافظ على الهدف التعليمي والمفردات الأساسية نفسها وتراعي الفروق الفردية داخل الفصل.</p>
  <div class="wisaa-form-grid">
   <label>الهدف التعليمي<input id="tt-diff-objective" class="wisaa-input" placeholder="مثال: حل المعادلات الخطية ذات الخطوتين" data-sample="حل المعادلات الخطية ذات الخطوتين"></label>
   <label>المفردات الأساسية<input id="tt-diff-vocab" class="wisaa-input" placeholder="معادلة، متغير، حل" data-sample="معادلة، متغير، حل"></label>
  </div>
  <label>نص المسألة أو النشاط<textarea id="tt-diff-stem" class="wisaa-textarea" rows="2" placeholder="اكتب المسألة الأساسية التي تريد بناء النسخ الثلاث حولها…" data-sample="أوجد قيمة س في المعادلة 2س + 3 = 11 مع التحقق من صحة الحل."></textarea></label>
  <div class="wisaa-actions-row">
   <button type="button" id="tt-diff-build-btn" class="wisaa-btn wisaa-btn-secondary">قارن النسخ الثلاث جنبًا إلى جنب</button>
   <button type="button" class="wisaa-btn wisaa-btn-ghost" data-fill-sample="tt-diff-card">تعبئة مثال</button>
  </div>
  <div id="tt-diff-out" class="wisaa-preview-box wisaa-mt" aria-live="polite"></div>
 </section>
</div>`;

  const scheduleSchoolPanel = `<div class="wisaa-stack">
 <div class="wisaa-split-2">
  <section class="wisaa-card" id="tt-sched-card">
   ${cardHead('clipboard', 'teal', 'جدول مدرستي (لصق)')}
   <label>الصق صفوف الجدول: اليوم | الحصة (الوقت) | المادة | الفصل<textarea id="tt-schedule-input" class="wisaa-textarea" rows="5" placeholder="الأحد | الحصة 1 (07:30) | رياضيات | ثالث متوسط أ" data-sample="${esc(SAMPLE_SCHEDULE)}"></textarea></label>
   <label>فصولي الحالية (فاصلة بين كل فصل)<input id="tt-existing" class="wisaa-input" placeholder="مثال: ثالث متوسط أ" data-sample="ثالث متوسط أ"></label>
   <div class="wisaa-actions-row">
    <button type="button" id="tt-parse-schedule-btn" class="wisaa-btn wisaa-btn-primary">حلّل الجدول</button>
    <button type="button" class="wisaa-btn wisaa-btn-ghost" data-fill-sample="tt-sched-card">تعبئة مثال</button>
   </div>
   <div id="tt-schedule-out" class="wisaa-preview-box" aria-live="polite"></div>
  </section>
  <section class="wisaa-card">
   ${cardHead('spark', 'amber', 'مسودات المساعد المحفوظة')}
   <p class="wisaa-muted">نشاط الدعم والإثراء وبطاقات الخروج والخطط العلاجية المحفوظة في مساحتك.</p>
   <button type="button" id="tt-entities-btn" class="wisaa-btn wisaa-btn-secondary">اعرض مسوداتي</button>
   <div id="tt-entities-out" class="wisaa-preview-box" aria-live="polite"></div>
  </section>
 </div>
 <section class="wisaa-card">
  ${cardHead('shield', 'teal', 'إدارة الدورة السنوية للمدرسة وتسليم الإدارة (للمدير)')}
  <p class="wisaa-muted">أرشفة نهاية الفصل دون حذف أي تقرير أو تسليم تاريخي، تسليم إدارة المدرسة ذريًا لعضو نشط، وإلغاء عضوية المعلمين المنقولين فورًا.</p>
  <div class="wisaa-actions-row">
   <button type="button" id="school-lifecycle-load-btn" class="wisaa-btn wisaa-btn-secondary">عرض حالة المدرسة والعضويات</button>
   <a href="/wisaa/school" class="wisaa-btn wisaa-btn-ghost">فتح لوحة القيادة المدرسية ←</a>
  </div>
  <div id="school-lifecycle-out" class="wisaa-preview-box wisaa-mt" aria-live="polite"></div>
 </section>
</div>`;

  return layout('/wisaa/teacher-tools', 'أدوات المعلم والمكتبة', `
${pageHead('briefcase', 'emerald', 'أدوات المعلم والمكتبة المجتمعية', 'سجلات المعلم اليومية وملف شواهد الأداء الوظيفي بشواهد QR، المكتبة المجتمعية، إصدار رموز متابعة الأسرة، وتمايز الأنشطة الصفية.', [['/wisaa/home', 'الرئيسية'], ['/wisaa/tools', 'أدوات المعلم'], [null, 'سجلات المعلم']], '/wisaa/tools')}
${renderTabs('teacher-tools', 'أقسام أدوات المعلم', [
  {id: 'records', label: 'سجل الأداء والمكتبة', html: recordsLibPanel},
  {id: 'family-diff', label: 'رموز الأسرة والتمايز', html: familyDiffPanel},
  {id: 'schedule-school', label: 'الجدول والمساعد والمدرسة', html: scheduleSchoolPanel},
])}`, {
    page: 'tools',
    scripts: ['/vendor/qrcode.js?v=2.0.4'],
    description: 'سجلات المعلم اليومية وملف شواهد الأداء الوظيفي بشواهد QR، المكتبة المجتمعية للنسخ المستقل، إصدار رموز الأسرة، وتمايز الأنشطة الصفية.',
  });
}

export function renderWisaaLearnPage() {
  return layout('/wisaa/learn', 'تعلّم وتدرّب', `
${pageHead('book', 'rose', 'تعلّم وتدرّب', 'يُحفظ تقدمك على هذا الجهاز وفي المنصة دون حساب. الإجابة بعد التلميح تُسجل «نجح بمساعدة»، والأداء المستقل يُحتسب عند المراجعة بعد موعدها.', [['/wisaa/student', 'مساحة الطالب'], [null, 'تعلّم وتدرّب']], '/wisaa/student')}
<div class="wisaa-split-2">
 <section class="wisaa-card wisaa-question-card">
  <div id="learn-next" class="wisaa-subcard" aria-live="polite"></div>
  <div id="learn-question" aria-live="polite">
   <div class="wisaa-learn-hero-box">
    <span class="wisaa-glass-tag">٢١ نوعًا تفاعليًا · مراجعة متباعدة</span>
    <h2>مسار التدريب التفاعلي المستقل</h2>
    <p>ابدأ جلسة تدريب مباشرة تغطي أنواع الأسئلة التفاعلية المتنوعة؛ أي خطأ ينتقل تلقائيًا إلى دفتر الأخطاء بموعد مراجعة، ويُفصل الحل المستقل عن الحل بعد تلميح.</p>
    <div class="wisaa-actions-row">
     <button type="button" id="learn-start-btn" class="wisaa-btn wisaa-btn-primary">ابدأ التدريب الآن</button>
     <a href="/wisaa/initiatives" class="wisaa-btn wisaa-btn-secondary">المبادرات التفاعلية بالصوت والأثر البصري</a>
     <a href="/wisaa/exam" class="wisaa-btn wisaa-btn-secondary">دخول اختبار برمز المعلم</a>
    </div>
   </div>
  </div>
  <div class="wisaa-actions-row"><button type="button" id="learn-hint-btn" class="wisaa-btn wisaa-btn-ghost" hidden>تلميح</button><button type="button" id="learn-submit-btn" class="wisaa-btn wisaa-btn-primary" hidden>تحقق</button><button type="button" id="learn-skip-btn" class="wisaa-btn wisaa-btn-ghost" hidden>التالي</button></div>
  <div id="learn-feedback" class="wisaa-preview-box" aria-live="polite"></div>
 </section>
 <section class="wisaa-card" id="learn-writing-card">
  ${cardHead('target', 'amber', 'دفتر الأخطاء والمراجعة المتباعدة')}
  <div id="learn-queue" class="wisaa-stack" aria-live="polite"><p class="wisaa-muted">لا توجد أخطاء مسجلة بعد.</p></div>
  <div class="wisaa-mt">${cardHead('doc', 'teal', 'مدرب الكتابة ذو الـ ٦ مراحل (عربي وإنجليزي)')}</div>
  <p class="wisaa-muted">يعرض ملاحظات محددة الموقع وفق معايير واضحة دون تغيير نصك أو منح درجة نهائية آلية.</p>
  <div class="wisaa-form-grid">
   <label>اللغة<select id="learn-writing-lang" class="wisaa-input"><option value="ar">العربية</option><option value="en">English</option></select></label>
   <label>عنوان المهمة<input id="learn-writing-title" class="wisaa-input" placeholder="مثال: أهمية القراءة اليومية للطالب" data-sample="أهمية القراءة اليومية للطالب"></label>
   <label>المرحلة الحالية<select id="learn-writing-stage" class="wisaa-input">
    <option value="understand">١. فهم المطلوب</option>
    <option value="outline">٢. بناء المخطط</option>
    <option value="draft">٣. كتابة المسودة</option>
    <option value="feedback">٤. ملاحظات وفق المعايير</option>
    <option value="revision">٥. التنقيح والمقارنة</option>
    <option value="submitted">٦. التسليم النهائي</option>
   </select></label>
  </div>
  <label>مسودتك<textarea id="learn-writing-draft" class="wisaa-textarea" rows="5" placeholder="اكتب فقرتك هنا لفحص البنية والربط وعلامات الترقيم…" data-sample="${esc(SAMPLE_WRITING_DRAFT)}"></textarea></label>
  <div class="wisaa-actions-row">
   <button type="button" id="learn-writing-check-btn" class="wisaa-btn wisaa-btn-secondary">افحص المسودة</button>
   <button type="button" id="learn-writing-save-btn" class="wisaa-btn wisaa-btn-primary">احفظ وانتقل للمرحلة التالية</button>
   <button type="button" id="learn-writing-list-btn" class="wisaa-btn wisaa-btn-ghost">مسوداتي المحفوظة</button>
   <button type="button" class="wisaa-btn wisaa-btn-ghost" data-fill-sample="learn-writing-card">تعبئة مثال</button>
  </div>
  <div id="learn-writing-output" class="wisaa-preview-box" aria-live="polite"></div>
  <details class="wisaa-details wisaa-mt" id="learn-diff-teacher-box" data-teacher-only hidden><summary>أداة المعلم: مقارنة التمايز الثلاثي (دعم / ممارسة / إثراء)</summary>
   <div class="wisaa-form-grid wisaa-mt">
    <label>الهدف التعليمي<input id="diff-objective" class="wisaa-input" placeholder="مثال: حل المعادلات الخطية ذات الخطوتين" data-sample="حل المعادلات الخطية ذات الخطوتين"></label>
    <label>المفردات الأساسية (بفاصلة)<input id="diff-vocab" class="wisaa-input" placeholder="معادلة، متغير، حل" data-sample="معادلة، متغير، حل"></label>
   </div>
   <label>نص المسألة أو النشاط<textarea id="diff-stem" class="wisaa-textarea" rows="2" placeholder="أوجد قيمة س في المعادلة 2س + 3 = 11 مع التحقق من صحة الحل." data-sample="أوجد قيمة س في المعادلة 2س + 3 = 11 مع التحقق من صحة الحل."></textarea></label>
   <div class="wisaa-actions-row">
    <button type="button" id="diff-build-btn" class="wisaa-btn wisaa-btn-secondary">قارن النسخ الثلاث جنبًا إلى جنب</button>
    <a href="/wisaa/teacher-tools#tt-diff-card" class="wisaa-btn wisaa-btn-ghost">افتحها في أدوات المعلم ←</a>
   </div>
   <div id="diff-out" class="wisaa-preview-box wisaa-mt" aria-live="polite"></div>
  </details>
 </section>
</div>`, {
    page: 'learn',
    context: 'learner',
    description: 'مساحة التدريب التفاعلي الذاتي للطلاب في وِساع مع دفتر الأخطاء، المراجعة المتباعدة، ومدرب الكتابة ذي الست مراحل بالعربية والإنجليزية.',
  });
}

export function renderWisaaFamilyPage() {
  return layout('/wisaa/family', 'بوابة متابعة الأسرة', `
${pageHead('users', 'teal', 'بوابة متابعة الأسرة — موجز الطالب وخطوة المنزل', 'مساحة خاصة بولي الأمر لعرض تقدم الطالب المرتبط وحده وخطوة دعم منزلية عملية دون درجات الزملاء أو ترتيب الصف أو الملاحظات السلوكية الخاصة.', [['/wisaa/student', 'مساحة الطالب'], [null, 'بوابة الأسرة']], '/wisaa/student')}
<section class="wisaa-card wisaa-narrow">
 ${cardHead('users', 'teal', 'دخول ولي الأمر برمز المتابعة')}
 <p class="wisaa-muted">أدخل رمز المتابعة الذي استلمته من معلم الطالب (يبدأ بـ FAM) للاطلاع على موجز التقدم وتخصيص إشعارات المتابعة.</p>
 <label>رمز متابعة ولي الأمر<input id="fam-code" class="wisaa-input wisaa-code-input" maxlength="20" placeholder="FAM-XXXXXXXX" autocomplete="off"></label>
 <div class="wisaa-actions-row">
  <button type="button" id="fam-claim-btn" class="wisaa-btn wisaa-btn-primary">تفعيل المتابعة</button>
  <button type="button" id="fam-refresh-btn" class="wisaa-btn wisaa-btn-ghost">تحديث الموجز</button>
 </div>
 <div id="fam-digest-out" class="wisaa-preview-box wisaa-mt" aria-live="polite"></div>
</section>
<section class="wisaa-card wisaa-narrow wisaa-mt" id="fam-sample-preview" aria-label="معاينة نموذج موجز ولي الأمر">
 <div class="wisaa-card-head">
  <div class="wisaa-actions-row">${ico('award', 'soft-emerald', 'sm')}<h2>معاينة نموذج موجز ولي الأمر</h2></div>
  <span class="wisaa-badge wisaa-badge--teal">نموذج توضيحي قبل إدخال الرمز</span>
 </div>
 <p class="wisaa-muted">هكذا يظهر موجز ابنك أسبوعيًا بعد تفعيل الرمز — بوضوح هادئ يركّز على التقدّم والخطوة المنزلية دون مقارنة بالزملاء.</p>
 <div class="wisaa-actions-row wisaa-mt" role="group" aria-label="سيناريو المعاينة">
  <button type="button" class="wisaa-chip is-on" data-fam-demo="mastery" aria-pressed="true">أسبوع إتقان وتفوق</button>
  <button type="button" class="wisaa-chip" data-fam-demo="support" aria-pressed="false">أسبوع دعم منزلي هادئ</button>
 </div>
 <div id="fam-sample-body" class="wisaa-subcard wisaa-mt">
  <div class="wstu-ring-wrap">
   <div class="wstu-ring" aria-hidden="true">
    <svg viewBox="0 0 88 88" width="88" height="88">
     <circle class="wstu-ring-track" cx="44" cy="44" r="36" fill="none" stroke-width="8"></circle>
     <circle class="wstu-ring-fill" id="fam-demo-arc" cx="44" cy="44" r="36" fill="none" stroke-width="8" stroke-dasharray="226.2" stroke-dashoffset="31.7"></circle>
    </svg>
    <div class="wstu-ring-val"><b id="fam-demo-pct">٨٦٪</b><small>إتقان</small></div>
   </div>
   <div class="wstu-level-info">
    <div class="wstu-level-top"><h3 id="fam-demo-title">موجز الطالب: عمر (نموذج)</h3><span class="wisaa-badge wisaa-badge--emerald" id="fam-demo-badge">تقدّم مستقر</span></div>
    <p class="wisaa-muted" id="fam-demo-summary">أكمل ٣ أنشطة هذا الأسبوع بإتقان في الكسور الاعتيادية والفهم القرائي.</p>
   </div>
  </div>
  <div class="wisaa-chips-row wisaa-mt" id="fam-demo-strengths">
   <span class="wsnap-chip wsnap-chip--ok">نقطة قوة: جمع الكسور المتشابهة</span>
   <span class="wsnap-chip wsnap-chip--ok">نقطة قوة: استنتاج الفكرة الرئيسة</span>
  </div>
  <div class="wisaa-alert-ok" id="fam-demo-tip">خطوة دعم منزلية هادئة (٥ دقائق): اطلب من ابنك شرح خطوة حل مسألة واحدة بصوت عالٍ لتعزيز الثقة والتثبيت.</div>
  <p class="wisaa-muted">حدود الخصوصية: يعرض الموجز بيانات ابنك وحده فقط دون ترتيب الصف أو درجات الزملاء أو الملاحظات السلوكية.</p>
  <div class="wisaa-actions-row wisaa-mt">
   <button type="button" id="fam-demo-print-btn" class="wisaa-btn wisaa-btn-secondary">طباعة / حفظ PDF</button>
   <button type="button" id="fam-demo-wa-btn" class="wisaa-btn wisaa-btn-ghost">نسخ ملخص واتساب لولي الأمر</button>
  </div>
 </div>
</section>
<section class="wisaa-card wisaa-narrow wisaa-mt" id="fam-teacher-card" data-teacher-only hidden>
 ${cardHead('briefcase', 'teal', 'إصدار وإدارة رموز متابعة الأسرة (للمعلم المسجّل)')}
 <p class="wisaa-muted">تظهر هذه البطاقة لك فقط لأنك مسجّل الدخول كمعلم، وتتوفر أيضًا ضمن <a href="/wisaa/teacher-tools#tt-family-card">أدوات المعلم</a>.</p>
 <div class="wisaa-form-grid">
  <label>اسم الطالب<input id="fam-student-name" class="wisaa-input" placeholder="مثال: سالم العتيبي"></label>
  <label>معرّف الطالب الفريد (موصى به لتفادي تشابه الأسماء)<input id="fam-student-ref" class="wisaa-input" placeholder="مثال: STU-3A-14"></label>
 </div>
 <label class="wisaa-check"><input type="checkbox" id="fam-confirm-rel"> أؤكد التحقق من صفة ولي الأمر قبل مشاركة رمز المتابعة</label>
 <div class="wisaa-actions-row">
  <button type="button" id="fam-create-link-btn" class="wisaa-btn wisaa-btn-secondary">إصدار رمز لولي الأمر</button>
  <button type="button" id="fam-list-links-btn" class="wisaa-btn wisaa-btn-ghost">الرموز الصادرة</button>
 </div>
 <div id="fam-teacher-out" class="wisaa-preview-box wisaa-mt" aria-live="polite"></div>
</section>`, {
    page: 'family',
    context: 'family',
    scripts: ['/vendor/qrcode.js?v=2.0.4'],
    description: 'بوابة متابعة الأسرة في وِساع: موجز تقدم الطالب المرتبط وخطوة دعم منزلية عملية عبر رمز متابعة خاص ورمز QR آمن دون أي بيانات للزملاء.',
  });
}

export function renderWisaaLiveHostPage() {
  return layout('/wisaa/live/host', 'لوحة الجلسة الصفية الحية', `
${pageHead('radio', 'teal', 'لوحة تحكم الجلسة الصفية الحية', `أطلق جلسة تفاعلية فورًا من أي نموذج في بنك وِساع (${MODELS_COUNT_AR} نموذجًا) أو من اختباراتك المحفوظة، أو اكتب أسئلتك المباشرة.`, [['/wisaa/home', 'الرئيسية'], ['/wisaa/grading', 'التصحيح والجلسات'], [null, 'لوحة الجلسة']], '/wisaa/grading')}
<div class="wisaa-split-2">
 <section class="wisaa-card" id="live-create-card">
  ${cardHead('spark', 'teal', 'إطلاق فوري من البنك أو إنشاء جلسة')}
  <div class="wisaa-subcard" id="live-picker-box">
   <strong>إطلاق بنقرة واحدة من بنك النماذج (${MODELS_COUNT_AR} نموذجًا)</strong>
   <div class="wisaa-form-grid wisaa-mt">
    <label>ابحث في البنك<input id="live-model-search" class="wisaa-input" placeholder="مثال: الكسور، ثالث متوسط، القدرات…"></label>
    <label>اختر النموذج<select id="live-model-select" class="wisaa-input"><option value="">جارٍ تحميل النماذج…</option></select></label>
   </div>
   <div class="wisaa-actions-row">
    <button type="button" id="live-launch-model-btn" class="wisaa-btn wisaa-btn-primary">أطلق النموذج كجلسة حية الآن</button>
   </div>
  </div>
  <div class="wisaa-divider"><strong>أو أنشئ جلسة بأسئلة مخصّصة</strong></div>
  <label>عنوان الجلسة<input id="live-title" class="wisaa-input" placeholder="مثال: مراجعة الكسور الاعتيادية" data-sample="مراجعة الكسور"></label>
  <label>الأسئلة (سطر لكل سؤال: نص السؤال | خيار ١ | خيار ٢ | ... | رقم الصحيح)<textarea id="live-questions" class="wisaa-textarea" rows="5" placeholder="ما ناتج 1/2 + 1/4؟ | 2/6 | 3/4 | 1/8 | 2" data-sample="${esc(SAMPLE_LIVE_QS)}"></textarea></label>
  <div class="wisaa-actions-row">
   <button type="button" id="live-create-btn" class="wisaa-btn wisaa-btn-secondary">أنشئ الجلسة</button>
   <button type="button" class="wisaa-btn wisaa-btn-ghost" data-fill-sample="live-create-card">تعبئة مثال</button>
  </div>
  <div class="wisaa-divider"><h2>جلساتك السابقة (استئناف فوري)</h2></div>
  <div id="live-sessions-list" class="wisaa-stack" aria-live="polite"><p class="wisaa-muted">سجّل الدخول لعرض جلساتك المحفوظة.</p></div>
 </section>
 <section class="wisaa-card">
  <div id="live-host-panel" aria-live="polite">
   ${cardHead('radio', 'sky', 'دليل تشغيل الجلسة الصفية')}
   <ol class="wisaa-steps">
    <li>اختر نموذجًا من البنك أو أنشئ جلسة لتحصل على رمز دخول للطلاب (٦ أرقام) ورمز مؤقت لشاشة العرض (خالية من أسماء الطلاب).</li>
    <li>اضغط «ابدأ» وتنقّل بين الأسئلة مع متابعة نسب الإجابات لحظيًا.</li>
    <li>يمكنك أيضًا جمع إجابات الفصل دون أجهزة طلاب عبر <a href="/api/wisaa/live/cards.print?count=20" target="_blank" rel="noopener">بطاقات الإجابة الصفية بالكاميرا (A4 — ٤ بطاقات بالصفحة)</a> ومسحها مباشرة هنا أثناء السؤال النشط.</li>
   </ol>
  </div>
  <div id="live-card-scan-panel" class="wisaa-subcard wisaa-mt" hidden>
   <h3>مسح بطاقات الإجابة الصفية بالكاميرا (للسؤال النشط)</h3>
   <p class="wisaa-muted">ارفع صورة أو عدة صور لبطاقات الإجابة المطبوعة من <a href="/api/wisaa/live/cards.print?count=20" target="_blank" rel="noopener">دفتر البطاقات (A4 للطباعة)</a> أو <a href="/api/wisaa/live/cards.svg?count=20" target="_blank" rel="noopener">ملف SVG</a>. البطاقات الملتبسة تُعزل للمراجعة ولا تُحتسب صفرًا.</p>
   <label>صور البطاقات (PNG/JPG)<input id="live-card-files" type="file" accept="image/*" multiple class="wisaa-input"></label>
   <button type="button" id="live-card-scan-btn" class="wisaa-btn wisaa-btn-secondary">قراءة البطاقات وتسجيلها</button>
   <div id="live-card-scan-out" class="wisaa-preview-box" aria-live="polite"></div>
  </div>
 </section>
</div>`, {
    page: 'live-host',
    scripts: ['/vendor/qrcode.js?v=2.0.4'],
    description: 'لوحة تحكم الجلسة الصفية الحية للمعلم في وِساع: إطلاق فوري من بنك النماذج، رموز QR للطلاب والسبورة، توزيع الإجابات الفوري، وبطاقات الكاميرا.',
  });
}

export function renderWisaaLiveJoinPage() {
  return layout('/wisaa/live/join', 'دخول الجلسة الصفية', `
${pageHead('radio', 'teal', 'دخول الجلسة الصفية الحية', 'أدخل رمز الجلسة الظاهر على سبورة الفصل واسمك لتشارك مباشرة مع معلمك.', [['/wisaa/student', 'مساحة الطالب'], [null, 'دخول جلسة صفية']], '/wisaa/student')}
<section class="wisaa-card wisaa-narrow">
 <div id="live-join-form-wrap">
  <label>رمز الدخول (٦ أرقام)<input id="live-join-code" class="wisaa-input wisaa-code-input" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="123456"></label>
  <label>اسمك<input id="live-join-name" class="wisaa-input" maxlength="60" autocomplete="name" placeholder="اكتب اسمك"></label>
  <button type="button" id="live-join-btn" class="wisaa-btn wisaa-btn-primary">ادخل الجلسة</button>
 </div>
 <div id="live-student-panel" aria-live="polite"></div>
</section>`, {
    page: 'live-join',
    context: 'learner',
    description: 'صفحة دخول الطالب إلى الجلسة الصفية الحية في وِساع برمز الدخول المكون من ٦ أرقام وبطاقات إجابة ملونة ومتمايزة الأشكال.',
  });
}

export function renderWisaaLiveDisplayPage() {
  return layout('/wisaa/live/display', 'شاشة العرض الصفية', `
<div class="wisaa-projector-shell">
 <header class="wisaa-projector-bar">
  <strong class="wisaa-projector-brand">وِساع · شاشة العرض الصفية</strong>
  <div class="wisaa-actions-row">
   <span class="wisaa-badge">عرض خالٍ من أسماء الطلاب</span>
   <span id="live-display-timer-pill" class="wisaa-badge" aria-live="off">مؤقت السؤال: ٤٥ ث</span>
   <button type="button" id="live-display-timer-btn" class="wisaa-btn wisaa-btn-ghost">تشغيل المؤقت</button>
   <button type="button" id="live-display-mute-btn" class="wisaa-btn wisaa-btn-ghost" aria-pressed="false">الصوت: مفعل</button>
   <button type="button" id="live-display-fs-btn" class="wisaa-btn wisaa-btn-ghost">ملء الشاشة</button>
   <a href="/wisaa/live/host" class="wisaa-btn wisaa-btn-ghost">لوحة المعلم</a>
  </div>
 </header>
 <section class="wisaa-projector-stage">
  <h1 class="wisaa-sr-only" id="live-display-h1">شاشة العرض الصفية</h1>
  <div id="live-display-pair" class="wisaa-card wisaa-narrow">
   ${cardHead('radio', 'teal', 'ربط شاشة السبورة')}
   <p class="wisaa-muted">أدخل رمز ربط الشاشة المؤقت الظاهر في لوحة المعلم لعرض السؤال والنتائج الإجمالية بوضوح عالٍ على السبورة.</p>
   <label>رمز ربط الشاشة<input id="live-display-code" class="wisaa-input wisaa-code-input" maxlength="8" autocomplete="off" placeholder="DSP-XXXX"></label>
   <button type="button" id="live-display-btn" class="wisaa-btn wisaa-btn-primary">اربط الشاشة</button>
  </div>
  <div id="live-display-panel" class="wisaa-display" aria-live="polite"></div>
 </section>
</div>`, {
    page: 'live-display',
    context: 'bare',
    focus: true,
    mainClass: 'wisaa-projector-main',
    scripts: ['/vendor/qrcode.js?v=2.0.4'],
    description: 'شاشة العرض الصفية الصافية لسبورة الفصل في وِساع: رمز QR لدخول الطلاب، عرض السؤال، وتوزيع الإجابات الفوري دون إظهار أسماء الطلاب.',
  });
}

export function renderWisaaSchoolPage() {
  const heatRows = [
    {grade: 'الصف الثالث الابتدائي', subject: 'الرياضيات', pct: 84, tone: 'is-high', label: 'متقدّم'},
    {grade: 'الصف الثالث الابتدائي', subject: 'القراءة', pct: 79, tone: 'is-mid', label: 'تثبيت'},
    {grade: 'الصف السادس الابتدائي', subject: 'الرياضيات', pct: 76, tone: 'is-mid', label: 'تثبيت'},
    {grade: 'الصف السادس الابتدائي', subject: 'القراءة', pct: 86, tone: 'is-high', label: 'متقدّم'},
    {grade: 'الصف السادس الابتدائي', subject: 'العلوم', pct: 72, tone: 'is-mid', label: 'دعم موجّه'},
    {grade: 'الصف الثالث المتوسط', subject: 'الرياضيات', pct: 68, tone: 'is-low', label: 'أولوية علاجية'},
    {grade: 'الصف الثالث المتوسط', subject: 'القراءة', pct: 81, tone: 'is-high', label: 'متقدّم'},
    {grade: 'الصف الثالث المتوسط', subject: 'العلوم', pct: 77, tone: 'is-mid', label: 'تثبيت'},
  ];
  const arD = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
  const heatHtml = heatRows.map(r => `<article class="wschool-heat-cell ${r.tone}">
   <div class="wisaa-card-head"><strong>${esc(r.grade)}</strong><span class="wisaa-badge">${esc(r.subject)}</span></div>
   <div class="wisaa-actions-row"><b class="wschool-kpi-val">${arD(r.pct)}٪</b><span class="wisaa-muted">${esc(r.label)}</span></div>
   <div class="wschool-tamayoz-meter" role="progressbar" aria-valuenow="${r.pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(r.grade + ' — ' + r.subject)}"><i style="inline-size:${r.pct}%"></i></div>
  </article>`).join('');

  const governancePanel = `<section class="wisaa-card">
  ${cardHead('layers', 'teal', 'حالة المدرسة والعضويات والترحيل الفصلي')}
  <p class="wisaa-muted">تحقّق من سجل العضويات النشطة، أرشفة نهاية الفصل دون فقدان أي تقرير أو تسليم تاريخي، وتسليم الإدارة المدرسية ذريًا لعضو نشط.</p>
  <div class="wisaa-actions-row">
   <button type="button" id="school-lifecycle-load-btn" class="wisaa-btn wisaa-btn-primary">تحديث حالة المدرسة والعضويات</button>
   <a href="/wisaa/reports" class="wisaa-btn wisaa-btn-secondary">مراجعة تقارير المعلمين ←</a>
  </div>
  <div id="school-lifecycle-out" class="wisaa-preview-box wisaa-mt" aria-live="polite"></div>
 </section>`;

  const portalsPanel = `<section class="wisaa-card">
  ${cardHead('doc', 'teal', 'بوابات الحوكمة والتقارير المدرسية')}
  <div class="wisaa-stack">
   <a href="/wisaa/reports" class="wisaa-list-card">${ico('doc', 'soft-teal', 'sm')}<div><strong>اعتماد التقارير والشواهد</strong><small>مراجعة التقارير المرفوعة والاعتماد بلقطة ثابتة غير قابلة للتعديل.</small></div></a>
   <a href="/wisaa/analytics" class="wisaa-list-card">${ico('chart', 'soft-emerald', 'sm')}<div><strong>النتائج والخطط العلاجية والشهادات</strong><small>متابعة أثر الخطط العلاجية وإصدار الشهادات الجماعية بباقة المدرسة.</small></div></a>
   <a href="/wisaa/pro" class="wisaa-list-card">${ico('award', 'soft-amber', 'sm')}<div><strong>حالة باقة المدرسة والاستحقاقات</strong><small>استعراض حدود الباقة النشطة وحالة المقاعد والاعتماد.</small></div></a>
  </div>
 </section>`;

  return layout('/wisaa/school', 'القيادة المدرسية والحوكمة', `
${pageHead('shield', 'teal', 'لوحة القيادة المدرسية · «نافس» و«تميز»', 'متابعة جاهزية «نافس» حسب الصف والمادة، إغلاق الخطط العلاجية (Δ)، تصدير حزمة شواهد التقويم الذاتي «تميز» بصيغة Word، وإدارة عضويات المدرسة والترحيل الفصلي.', [['/wisaa/home', 'الرئيسية'], ['/wisaa/tools', 'أدوات المعلم'], [null, 'القيادة المدرسية']], '/wisaa/tools')}
<div class="wisaa-actions-row">
 <span id="school-cockpit-mode-badge" class="wisaa-badge wisaa-badge--teal">خط أساس استرشادي للعرض التنفيذي — اختر مساحة مدرستك لعرض الأرقام الحية</span>
</div>
<section class="wschool-kpi-grid" id="school-kpi-grid" aria-label="مؤشرات القيادة المدرسية">
 <article class="wschool-kpi-card">
  <span class="wschool-kpi-label">جاهزية «نافس» · المعلمون النشطون</span>
  <strong class="wschool-kpi-val" id="school-kpi-teachers">١٢ معلمًا</strong>
  <span class="wschool-kpi-delta" id="school-kpi-teachers-sub">نموذج استرشادي — ١٨ اختبارًا محفوظًا</span>
 </article>
 <article class="wschool-kpi-card">
  <span class="wschool-kpi-label">إغلاق الخطط العلاجية (الأثر Δ)</span>
  <strong class="wschool-kpi-val" id="school-kpi-delta">+١٤.٢ نقطة</strong>
  <span class="wschool-kpi-delta" id="school-kpi-delta-sub">متوسط تحسن القياس البعدي المستقل</span>
 </article>
 <article class="wschool-kpi-card">
  <span class="wschool-kpi-label">التقارير والشواهد المعتمدة</span>
  <strong class="wschool-kpi-val" id="school-kpi-reports">٩ تقارير</strong>
  <span class="wschool-kpi-delta" id="school-kpi-reports-sub">لقطات معتمدة داخليًا — ٢٤ شاهدًا</span>
 </article>
 <article class="wschool-kpi-card">
  <span class="wschool-kpi-label">اكتمال حزمة «تميز» المؤسسية</span>
  <strong class="wschool-kpi-val" id="school-kpi-tamayoz">٨٢٪</strong>
  <span class="wschool-kpi-delta" id="school-kpi-tamayoz-sub">٤ مجالات تقويم ذاتي جاهزة للتصدير</span>
 </article>
</section>
<section class="wisaa-card" aria-label="خريطة إتقان نافس حسب الصف والمادة">
 <div class="wisaa-card-head">
  <div class="wisaa-actions-row">${ico('chart', 'soft-emerald', 'sm')}<h2>خريطة جاهزية «نافس» حسب الصف والمادة</h2></div>
  <span id="school-heat-badge" class="wisaa-badge wisaa-badge--teal">الصفوف ٣ و ٦ و ٩ (خط أساس استرشادي)</span>
 </div>
 <p class="wisaa-muted">رؤية تنفيذية سريعة لمستويات الإتقان في الرياضيات والقراءة والعلوم لتوجيه فرق الدعم العلاجي قبل الاختبارات الوطنية.</p>
 <div class="wschool-heat-grid" id="school-heat-grid">${heatHtml}</div>
</section>
<section class="wschool-tamayoz-card wisaa-mt" id="school-tamayoz-card" aria-label="تصدير حزمة شواهد تميز">
 <div class="wisaa-card-head">
  <div class="wisaa-actions-row">${ico('award', 'soft-amber', 'sm')}<h2>مُصدّر حزمة شواهد التقويم الذاتي «تميز» (Word .docx)</h2></div>
  <span id="school-tamayoz-pct-pill" class="wisaa-badge wisaa-badge--emerald">جاهزية الحزمة: ٨٢٪</span>
 </div>
 <p class="wisaa-muted">أنشئ بضغطة واحدة ملف Word عربيًا منسّقًا يجمع مؤشرات مجالات التقويم الذاتي الأربعة (نواتج التعلّم، التعليم والتعلّم، القيادة المدرسية، الشواهد) وسجل التقارير المعتمدة لمدرستك — خالٍ تمامًا من البيانات الشخصية للطلاب.</p>
 <div class="wschool-tamayoz-meter" role="progressbar" aria-valuenow="82" aria-valuemin="0" aria-valuemax="100" aria-label="نسبة اكتمال شواهد تميز"><i id="school-tamayoz-bar" style="inline-size:82%"></i></div>
 <div id="school-tamayoz-domains" class="wisaa-chips-row">
  <span class="wsnap-chip wsnap-chip--ok">نواتج التعلّم و«نافس»</span>
  <span class="wsnap-chip wsnap-chip--ok">التعليم والخطط العلاجية (Δ)</span>
  <span class="wsnap-chip wsnap-chip--mid">القيادة والحوكمة</span>
  <span class="wsnap-chip wsnap-chip--ok">سجل التقارير والشواهد</span>
 </div>
 <div class="wisaa-actions-row">
  <button type="button" id="school-tamayoz-export-btn" class="wisaa-btn wisaa-btn-primary">تصدير حزمة شواهد «تميز» (Word .docx)</button>
  <a href="/wisaa/reports" class="wisaa-btn wisaa-btn-secondary">اعتماد تقارير المعلمين</a>
 </div>
 <div id="school-tamayoz-msg" aria-live="polite"></div>
</section>
<div class="wisaa-mt">
${renderTabs('school', 'الحوكمة والترحيل الفصلي', [
  {id: 'governance', label: 'العضويات والترحيل الفصلي', html: governancePanel},
  {id: 'portals', label: 'بوابات الاعتماد والتقارير', html: portalsPanel},
])}
</div>`, {
    page: 'school',
    description: 'لوحة القيادة المدرسية في وِساع: جاهزية نافس حسب الصف والمادة، تصدير حزمة شواهد التقويم الذاتي تميز Word، أرشفة نهاية الفصل دون فقدان، وإدارة عضويات المعلمين.',
  });
}

export function renderWisaaAdminPage() {
  return layout('/wisaa/admin', 'إدارة المنصة والتحكيم', `
${pageHead('shield', 'amber', 'عمليات المنصة وبوابة التحكيم العلمي', 'لوحة مشرف المنصة لمتابعة مؤشرات التشغيل الخالية من البيانات الشخصية، مراجعة مشاركات المكتبة المجتمعية، وبوابة التحكيم البشري للأسئلة.', [['/wisaa/home', 'الرئيسية'], ['/wisaa/tools', 'أدوات المعلم'], [null, 'إدارة المنصة']], '/wisaa/tools')}
<div class="wisaa-split-2">
 <section class="wisaa-card">
  ${cardHead('shield', 'amber', 'مؤشرات التشغيل ومراجعة المجتمع')}
  <p class="wisaa-muted">يتطلب عرض هذه البيانات صلاحية مشرف المنصة المسجّل في إعدادات البيئة. لا تُعرض أي بيانات طلاب شخصية في لوحة الإدارة.</p>
  <div class="wisaa-actions-row">
   <button type="button" id="admin-overview-btn" class="wisaa-btn wisaa-btn-primary">تحديث نظرة التشغيل</button>
   <button type="button" id="admin-mod-btn" class="wisaa-btn wisaa-btn-secondary">قائمة مراجعة المكتبة</button>
  </div>
  <div id="admin-overview-out" class="wisaa-preview-box wisaa-mt" aria-live="polite"></div>
 </section>
 <section class="wisaa-card">
  ${cardHead('award', 'teal', 'التحكيم العلمي والصوت البشري')}
  <div class="wisaa-stack">
   <a href="/wisaa/review" class="wisaa-list-card">${ico('shield', 'soft-teal', 'sm')}<div><strong>بوابة التحكيم البشري للأسئلة</strong><small>مراجعة واعتماد بنود البنك بتوقيع بشري وسجل تدقيق قابل للتصدير.</small></div></a>
   <a href="/wisaa/language-lab" class="wisaa-list-card">${ico('sound', 'soft-sky', 'sm')}<div><strong>استوديو التسجيل البشري لمختبر الكلمات</strong><small>تسجيل وتصدير المقاطع الصوتية البشرية لمسار STEP ومختبر اللغة.</small></div></a>
   <a href="/wisaa/school" class="wisaa-list-card">${ico('layers', 'soft-indigo', 'sm')}<div><strong>القيادة المدرسية والحوكمة</strong><small>دورة المدارس والترحيل الفصلي واعتماد التقارير.</small></div></a>
  </div>
 </section>
</div>`, {
    page: 'admin',
    description: 'لوحة إدارة عمليات منصة وِساع وبوابة التحكيم العلمي: مؤشرات تشغيل خالية من البيانات الشخصية ومراجعة مشاركات المكتبة المجتمعية.',
  });
}
