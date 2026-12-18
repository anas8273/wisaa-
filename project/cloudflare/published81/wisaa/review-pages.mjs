// SSR HTML renderer for /wisaa/review — «بوابة التحكيم البشري واعتماد الأسئلة (للمختصين والمعلمين)».
// Pure ESM for Cloudflare Workers (zero node:* imports).
// Strict CSP: external deferred script only (/wisaa/review-client.js), zero inline scripts or on*= handlers.
// Every dynamic string is escaped with esc(). Zero answer keys or item content in SSR HTML.
import {appLayout, breadcrumbs, banner, esc, svg, AR_DIGITS} from './wisaa-shell.mjs';

const fmtInt = n => {
  const num = Math.max(0, Math.round(Number(n) || 0));
  return AR_DIGITS(num.toLocaleString('en-US')).replace(/,/g, '٬');
};

const fmtPct = n => {
  const num = Number(n);
  if (!Number.isFinite(num) || num <= 0) return '٠٪';
  const s = Number.isInteger(num) ? String(num) : String(Math.round(num * 10) / 10);
  return AR_DIGITS(s).replace('.', '٫') + '٪';
};

const SPECIALTY_PRESETS = [
  'مشرف تربوي',
  'مختص قياس وتقويم',
  'معلم رياضيات',
  'معلم لغة عربية',
  'معلم علوم / فيزياء / كيمياء',
  'معلم لغة إنجليزية',
  'مختص مناهج وطرق تدريس',
];

function renderTrackCard(tk) {
  const total = Number(tk.totalItems) || 0;
  const approved = Number(tk.approved) || 0;
  const rev = Number(tk.needsRevision) || 0;
  const rej = Number(tk.rejected) || 0;
  const pctApp = total > 0 ? Math.min(100, Math.round((approved / total) * 1000) / 10) : 0;
  const pctRev = total > 0 ? Math.min(100 - pctApp, Math.round((rev / total) * 1000) / 10) : 0;
  const pctRej = total > 0 ? Math.min(100 - pctApp - pctRev, Math.round((rej / total) * 1000) / 10) : 0;

  return `<article class="rv-track-card rv-track-card--${esc(tk.tone || 'teal')}" data-rv-track="${esc(tk.id)}">
    <div class="rv-track-top">
      <strong class="rv-track-name">${esc(tk.ar)}</strong>
      <span class="rv-track-models">${fmtInt(tk.modelCount)} نموذج</span>
    </div>
    <div class="rv-track-stats">
      <span class="rv-track-approved">${fmtInt(approved)} معتمد من ${fmtInt(total)} سؤال</span>
      <span class="rv-track-pct">${fmtPct(tk.approvalPct)}</span>
    </div>
    <div class="rv-bar" role="progressbar" aria-label="نسبة الاعتماد البشري لمسار ${esc(tk.ar)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${esc(Math.round(pctApp))}">
      <span class="rv-bar-seg rv-bar-seg--ok" style="inline-size:${esc(pctApp)}%"></span>
      <span class="rv-bar-seg rv-bar-seg--rev" style="inline-size:${esc(pctRev)}%"></span>
      <span class="rv-bar-seg rv-bar-seg--rej" style="inline-size:${esc(pctRej)}%"></span>
    </div>
    <div class="rv-track-foot">
      <span>بانتظار التحكيم: ${fmtInt(tk.pending)}</span>
      <span>تعديل: ${fmtInt(rev)} — رفض: ${fmtInt(rej)}</span>
    </div>
  </article>`;
}

function renderRubricPreview(rubricCriteria) {
  return rubricCriteria.map((c, idx) => `<div class="rv-rubric-preview-item">
    <span class="rv-rubric-num" aria-hidden="true">${AR_DIGITS(idx + 1)}</span>
    <div>
      <strong>${esc(c.titleAr)}</strong>
      <p>${esc(c.descAr)}</p>
    </div>
  </div>`).join('');
}

function renderRubricCheckboxes(rubricCriteria) {
  return rubricCriteria.map((c, idx) => `<label class="rv-check-card" for="rv-chk-${esc(c.key)}">
    <input type="checkbox" class="rv-check-input" id="rv-chk-${esc(c.key)}" name="rubric_${esc(c.key)}" data-rubric-key="${esc(c.key)}">
    <span class="rv-check-body">
      <strong class="rv-check-title">${AR_DIGITS(idx + 1)}. ${esc(c.titleAr)}</strong>
      <span class="rv-check-desc">${esc(c.descAr)}</span>
    </span>
  </label>`).join('');
}

export function renderReviewPage({url, summary, facets, rubricCriteria}) {
  const sp = url?.searchParams;
  const trackIds = new Set((facets?.tracks || []).map(t => t.id));
  const gradeIds = new Set((facets?.grades || []).map(g => g.id));
  const subjectIds = new Set((facets?.subjects || []).map(s => s.id));
  const modelIds = new Set((facets?.models || []).map(m => m.id));
  const validStatuses = new Set(['all', 'pending', 'approved', 'needs_revision', 'rejected']);

  const initTrack = trackIds.has(sp?.get('track')) ? sp.get('track') : '';
  const initGrade = gradeIds.has(sp?.get('grade')) ? sp.get('grade') : '';
  const initSubject = subjectIds.has(sp?.get('subject')) ? sp.get('subject') : '';
  const initModel = modelIds.has(sp?.get('modelId')) ? sp.get('modelId') : '';
  const initStatus = validStatuses.has(sp?.get('status')) ? sp.get('status') : 'all';

  const totalModels = Number(summary?.totalModels) || 0;
  const totalItems = Number(summary?.totalItems) || 0;
  const approved = Number(summary?.humanApprovedItems ?? summary?.approved) || 0;
  const needsRevision = Number(summary?.needsRevision) || 0;
  const rejected = Number(summary?.rejected) || 0;
  const pending = Number(summary?.pending ?? totalItems) || 0;
  const flagged = needsRevision + rejected;

  const loginNext = '/wisaa/review' + (sp && sp.toString() ? '?' + sp.toString() : '');
  const loginHref = '/wisaa/login?next=' + encodeURIComponent(loginNext);

  const trackOptions = (facets?.tracks || []).map(t =>
    `<option value="${esc(t.id)}"${t.id === initTrack ? ' selected' : ''}>${esc(t.ar)} (${fmtInt(t.totalItems)})</option>`
  ).join('');

  const gradeOptions = (facets?.grades || []).map(g =>
    `<option value="${esc(g.id)}"${g.id === initGrade ? ' selected' : ''}>${esc(g.ar)} (${fmtInt(g.itemCount)})</option>`
  ).join('');

  const subjectOptions = (facets?.subjects || []).map(s =>
    `<option value="${esc(s.id)}"${s.id === initSubject ? ' selected' : ''}>${esc(s.ar)} (${fmtInt(s.itemCount)})</option>`
  ).join('');

  const modelOptions = (facets?.models || []).map(m =>
    `<option value="${esc(m.id)}" data-track="${esc(m.track)}" data-grade="${esc(m.gradeId || 'general')}" data-subject="${esc(m.subject)}"${m.id === initModel ? ' selected' : ''}>${esc(m.title)} (${fmtInt(m.count)})</option>`
  ).join('');

  const body = `
<div class="rv-page" id="rv-app" data-init-track="${esc(initTrack)}" data-init-grade="${esc(initGrade)}" data-init-subject="${esc(initSubject)}" data-init-model="${esc(initModel)}" data-init-status="${esc(initStatus)}">
  <div class="rv-no-print">
    ${breadcrumbs([['/wisaa/home', 'الرئيسية'], ['/wisaa/tools', 'أدوات المعلم'], [null, 'بوابة التحكيم البشري']], '/wisaa/tools')}
    ${banner({
      icon: 'shield',
      title: 'بوابة التحكيم البشري واعتماد الأسئلة (للمختصين والمعلمين)',
      sub: 'منصة التوثيق والمراجعة التخصصية لبنك أسئلة وِساع: فحص علمي ولغوي وفق معايير الجودة الأربع وتوقيع سجل اعتماد بشري شفاف وموثّق.',
      count: `${fmtInt(totalModels)} نموذجًا · ${fmtInt(totalItems)} سؤالًا`,
      tone: 'deep',
    })}
  </div>

  <noscript>
    <div class="rv-alert rv-alert--warn rv-no-print">تحتاج أدوات التحكيم التفاعلي وتوقيع القرارات إلى تفعيل JavaScript في المتصفح.</div>
  </noscript>

  <!-- Honest Integrity Notice -->
  <section class="rv-integrity-bar rv-no-print" aria-label="بيان شفافية التحكيم البشري">
    <span class="rv-integrity-ico" aria-hidden="true">${svg('info', 20)}</span>
    <p id="rv-honest-notice">${esc(summary?.honestNoticeAr || 'تُحسب هذه الأرقام مباشرة من سجل قرارات المحكّمين البشريين الموقّعة في قاعدة البيانات؛ يبدأ رصيد الاعتماد البشري من (٠) ولا توجد أي اعتمادات آلية أو مُسبقة.')}</p>
  </section>

  <!-- Live Summary KPI Strip (Public, Zero Answer Keys) -->
  <section class="rv-summary-section rv-no-print" aria-label="مؤشرات التحكيم البشري المباشرة">
    <div class="rv-kpi-grid">
      <div class="rv-kpi-card">
        <span class="rv-kpi-label">إجمالي النماذج</span>
        <strong class="rv-kpi-val" id="rv-kpi-models" data-value="${esc(totalModels)}">${fmtInt(totalModels)}</strong>
        <span class="rv-kpi-sub">عبر ٩ مسارات تعليمية ووطنية</span>
      </div>
      <div class="rv-kpi-card">
        <span class="rv-kpi-label">إجمالي الأسئلة في البنك</span>
        <strong class="rv-kpi-val" id="rv-kpi-total" data-value="${esc(totalItems)}">${fmtInt(totalItems)}</strong>
        <span class="rv-kpi-sub">مراجعة داخلية أولية بدون اعتماد بشري مسبق</span>
      </div>
      <div class="rv-kpi-card rv-kpi-card--emerald">
        <span class="rv-kpi-label">معتمد بشريًا ✓</span>
        <strong class="rv-kpi-val" id="rv-kpi-approved" data-metric="humanApprovedItems" data-value="${esc(approved)}">${fmtInt(approved)}</strong>
        <span class="rv-kpi-sub" id="rv-kpi-approved-pct">النسبة الفعلية: ${fmtPct(summary?.approvalPct)}</span>
      </div>
      <div class="rv-kpi-card rv-kpi-card--amber">
        <span class="rv-kpi-label">يحتاج تعديل / مرفوض</span>
        <strong class="rv-kpi-val" id="rv-kpi-flagged" data-value="${esc(flagged)}">${fmtInt(flagged)}</strong>
        <span class="rv-kpi-sub" id="rv-kpi-flagged-sub">تعديل: ${fmtInt(needsRevision)} — رفض: ${fmtInt(rejected)}</span>
      </div>
      <div class="rv-kpi-card rv-kpi-card--sky">
        <span class="rv-kpi-label">بانتظار التحكيم البشري</span>
        <strong class="rv-kpi-val" id="rv-kpi-pending" data-value="${esc(pending)}">${fmtInt(pending)}</strong>
        <span class="rv-kpi-sub">جاهزة للفحص التخصصي</span>
      </div>
    </div>

    <div class="rv-card rv-tracks-panel">
      <div class="rv-card-head">
        <h2>${svg('chart', 20)}<span>تقدّم التحكيم البشري حسب المسار</span></h2>
        <span class="rv-meta-pill" id="rv-db-pill">${summary?.dbAvailable ? 'متصل بسجل التحكيم الحي' : 'قراءة حيّة بدون سجل محفوظ بعد'}</span>
      </div>
      <div class="rv-tracks-grid" id="rv-tracks-grid">
        ${(summary?.tracks || []).map(renderTrackCard).join('')}
      </div>
    </div>
  </section>

  <!-- Guest Sign-In Gate (Shown by default in SSR; hidden once signed-in session is verified) -->
  <section class="rv-guest-gate rv-no-print" id="rv-guest-gate" aria-label="دخول المختصين والمعلمين للتحكيم">
    <div class="rv-card rv-gate-card">
      <div class="rv-gate-head">
        <span class="rv-gate-badge" aria-hidden="true">${svg('shield', 28)}</span>
        <div>
          <h2>مفاتيح الإجابة وأدوات التحكيم والتوقيع محمية للمختصين والمعلمين</h2>
          <p>حفاظًا على سرية مفاتيح الإجابة والتفسيرات وضمان توثيق كل قرار باسم المختص المحكّم وبصمة تحقق رقمية، لا تُعرض نصوص الأسئلة ومفاتيحها للزوار. سجّل الدخول بحساب المعلم للوصول إلى قائمة التحكيم الكاملة.</p>
        </div>
      </div>
      <div class="rv-gate-actions">
        <a class="wisaa-btn wisaa-btn--primary" id="rv-login-cta" href="${esc(loginHref)}">${svg('user', 18)}<span>تسجيل الدخول لبدء التحكيم البشري</span></a>
        <a class="wisaa-btn wisaa-btn--secondary" href="/wisaa/category/qiyas">${svg('target', 18)}<span>تصفّح مسارات قياس والتدريب</span></a>
        <a class="wisaa-btn wisaa-btn--ghost" href="/wisaa/tools">العودة إلى أدوات المعلم</a>
      </div>
      <div class="rv-rubric-preview">
        <h3>معايير التحكيم التخصصي الأربعة المعتمدة في وِساع</h3>
        <div class="rv-rubric-preview-grid">
          ${renderRubricPreview(rubricCriteria || [])}
        </div>
      </div>
    </div>
  </section>

  <!-- Authenticated SME Workbench (Hidden in SSR for strict guest isolation; revealed by review-client.js) -->
  <section class="rv-workbench rv-no-print" id="rv-workbench" hidden aria-label="منضدة التحكيم البشري التخصصي">
    <!-- Reviewer Profile & Export Bar -->
    <div class="rv-card rv-profile-bar">
      <div class="rv-profile-top">
        <div class="rv-profile-id">
          <span class="rv-avatar" aria-hidden="true">${svg('user', 20)}</span>
          <div>
            <strong id="rv-reviewer-name">المحكّم المسجّل</strong>
            <span class="rv-profile-meta" id="rv-reviewer-meta">حساب موثّق — تُختم قراراتك تلقائيًا باسمك ووقتك</span>
          </div>
        </div>
        <div class="rv-export-actions">
          <button type="button" class="wisaa-btn wisaa-btn--secondary rv-btn-sm" id="rv-export-json-btn">${svg('doc', 16)}<span>تصدير السجل JSON</span></button>
          <button type="button" class="wisaa-btn wisaa-btn--secondary rv-btn-sm" id="rv-export-csv-btn">${svg('grid', 16)}<span>تصدير CSV</span></button>
          <button type="button" class="wisaa-btn wisaa-btn--primary rv-btn-sm" id="rv-print-cert-btn">${svg('print', 16)}<span>شهادة اعتماد A4</span></button>
        </div>
      </div>

      <div class="rv-specialty-row">
        <div class="rv-field rv-specialty-field">
          <label class="wisaa-label" for="rv-specialty-input">التخصص والصفة المهنية للمحكّم (تُوثَّق مع كل قرار موقّع)</label>
          <div class="rv-specialty-input-row">
            <input id="rv-specialty-input" type="text" class="wisaa-input" maxlength="120" placeholder="مثال: مشرف رياضيات / مختص قياس / معلم ثانوي">
            <button type="button" class="wisaa-btn wisaa-btn--secondary rv-btn-sm" id="rv-specialty-save">${svg('check', 16)}<span>حفظ الصفة</span></button>
          </div>
        </div>
        <div class="rv-preset-chips" role="group" aria-label="صفات تخصصية سريعة">
          ${SPECIALTY_PRESETS.map(p => `<button type="button" class="rv-preset-chip" data-specialty-preset="${esc(p)}">${esc(p)}</button>`).join('')}
        </div>
      </div>
      <div id="rv-export-status" class="rv-alert" hidden aria-live="polite"></div>
    </div>

    <!-- Filters Bar -->
    <div class="rv-card rv-filters-card" aria-label="تصفية قائمة التحكيم">
      <div class="rv-card-head">
        <h2>${svg('filter', 20)}<span>تصفية الأسئلة للتحكيم</span></h2>
        <div class="rv-filter-head-end">
          <span class="rv-meta-pill" id="rv-queue-count-pill">جارٍ التحميل…</span>
          <button type="button" class="wisaa-btn wisaa-btn--ghost rv-btn-sm" id="rv-f-reset">إعادة ضبط الفلاتر</button>
        </div>
      </div>

      <div class="rv-filters-grid">
        <div class="rv-field">
          <label class="wisaa-label" for="rv-f-track">المسار</label>
          <select id="rv-f-track" class="wisaa-select">
            <option value="">جميع المسارات (${fmtInt(totalItems)})</option>
            ${trackOptions}
          </select>
        </div>
        <div class="rv-field">
          <label class="wisaa-label" for="rv-f-grade">الصف / المرحلة</label>
          <select id="rv-f-grade" class="wisaa-select">
            <option value="">جميع الصفوف</option>
            ${gradeOptions}
          </select>
        </div>
        <div class="rv-field">
          <label class="wisaa-label" for="rv-f-subject">المادة / المجال</label>
          <select id="rv-f-subject" class="wisaa-select">
            <option value="">جميع المواد</option>
            ${subjectOptions}
          </select>
        </div>
        <div class="rv-field">
          <label class="wisaa-label" for="rv-f-model">النموذج</label>
          <select id="rv-f-model" class="wisaa-select">
            <option value="">جميع النماذج (${fmtInt(totalModels)})</option>
            ${modelOptions}
          </select>
        </div>
        <div class="rv-field">
          <label class="wisaa-label" for="rv-f-status">حالة التحكيم</label>
          <select id="rv-f-status" class="wisaa-select">
            <option value="all"${initStatus === 'all' ? ' selected' : ''}>جميع الحالات</option>
            <option value="pending"${initStatus === 'pending' ? ' selected' : ''}>قيد المراجعة</option>
            <option value="approved"${initStatus === 'approved' ? ' selected' : ''}>معتمد ✓</option>
            <option value="needs_revision"${initStatus === 'needs_revision' ? ' selected' : ''}>يحتاج تعديل ✎</option>
            <option value="rejected"${initStatus === 'rejected' ? ' selected' : ''}>مرفوض ✕</option>
          </select>
        </div>
        <div class="rv-field">
          <label class="wisaa-label" for="rv-f-search">بحث سريع</label>
          <input id="rv-f-search" type="search" class="wisaa-input" maxlength="100" placeholder="ابحث بنص السؤال أو المهارة أو المعرّف…">
        </div>
      </div>
    </div>

    <!-- Split Workspace: Queue List + Question Inspection & Rubric Sign-Off -->
    <div class="rv-split">
      <!-- Queue List Column -->
      <aside class="rv-queue-col" aria-label="قائمة الأسئلة المطابقة">
        <div class="rv-card rv-queue-card">
          <div class="rv-card-head">
            <h3>قائمة الفحص</h3>
            <span class="rv-page-info" id="rv-page-info">—</span>
          </div>
          <div class="rv-queue-list" id="rv-queue-list" role="listbox" aria-label="قائمة الأسئلة"></div>
          <div class="rv-pager">
            <button type="button" class="wisaa-btn wisaa-btn--secondary rv-btn-sm" id="rv-prev-page" disabled>الصفحة السابقة</button>
            <button type="button" class="wisaa-btn wisaa-btn--secondary rv-btn-sm" id="rv-next-page" disabled>الصفحة التالية</button>
          </div>
        </div>
      </aside>

      <!-- Inspection & Sign-Off Column -->
      <div class="rv-inspect-col">
        <article class="rv-card rv-inspect-card" id="rv-inspect-card" aria-label="بطاقة فحص السؤال واعتماده">
          <div class="rv-inspect-head">
            <div class="rv-inspect-nav">
              <button type="button" class="wisaa-btn wisaa-btn--ghost rv-btn-sm" id="rv-prev-item" disabled>→ السؤال السابق</button>
              <button type="button" class="wisaa-btn wisaa-btn--ghost rv-btn-sm" id="rv-next-item" disabled>السؤال التالي ←</button>
            </div>
            <div class="rv-inspect-badges" id="rv-inspect-badges"></div>
          </div>

          <div id="rv-inspect-empty" class="wisaa-empty">
            <strong>اختر سؤالًا من قائمة الفحص للبدء</strong>
            <p>سيظهر هنا نص السؤال الكامل، النص القرائي أو الشكل إن وُجد، الخيارات الأربعة مع تمييز مفتاح الإجابة والشرح، ومعايير التحكيم الأربعة.</p>
          </div>

          <div id="rv-inspect-body" class="rv-inspect-body" hidden>
            <!-- Provenance & Metadata -->
            <div class="rv-provenance-box" id="rv-provenance-box"></div>

            <!-- Optional Shared Passage -->
            <section class="rv-passage-box" id="rv-passage-box" hidden aria-label="النص القرائي المرتبط">
              <h3 id="rv-passage-title">نص القراءة</h3>
              <p id="rv-passage-text" dir="auto"></p>
            </section>

            <!-- Optional Figure Image -->
            <figure class="rv-figure-box" id="rv-figure-box" hidden>
              <div id="rv-figure-slot"></div>
              <figcaption id="rv-figure-cap"></figcaption>
            </figure>

            <!-- Optional Audio Clip Metadata -->
            <div class="rv-audio-box" id="rv-audio-box" hidden></div>

            <!-- Question Stem -->
            <div class="rv-stem-box">
              <span class="rv-section-tag">نص السؤال</span>
              <h3 class="rv-stem-text" id="rv-stem-text" dir="auto"></h3>
            </div>

            <!-- Options with Highlighted Correct Answer -->
            <div class="rv-options-wrap">
              <span class="rv-section-tag">الخيارات ومفتاح الإجابة الصحيحة</span>
              <ol class="rv-options-list" id="rv-options-list"></ol>
            </div>

            <!-- Explanation & Hint -->
            <div class="rv-explain-box" id="rv-explain-box">
              <div class="rv-explain-head">
                <strong>التفسير والشرح المعتمد في البنك</strong>
                <span class="rv-skill-pill" id="rv-skill-pill"></span>
              </div>
              <p id="rv-explain-text" dir="auto"></p>
              <p class="rv-hint-line" id="rv-hint-line" hidden></p>
            </div>

            <!-- Existing Human Review Record (if any) -->
            <div class="rv-current-record" id="rv-current-record" hidden></div>

            <!-- 4-Point Saudi SME Rubric Form -->
            <form class="rv-rubric-form" id="rv-rubric-form" novalidate>
              <div class="rv-rubric-head">
                <div>
                  <h3>قائمة التحقق التخصصي (٤ معايير إلزامية للاعتماد البشري)</h3>
                  <p class="rv-hint">يتطلب «اعتماد بشري ✓» استيفاء المعايير الأربعة كاملة. أما «يحتاج تعديل ✎» أو «رفض ✕» فيتطلبان كتابة ملاحظة أو سبب لا يقل عن ١٠ أحرف.</p>
                </div>
                <button type="button" class="wisaa-btn wisaa-btn--ghost rv-btn-sm" id="rv-check-all-btn">تحديد المعايير الأربعة</button>
              </div>

              <div class="rv-checks-grid">
                ${renderRubricCheckboxes(rubricCriteria || [])}
              </div>

              <div class="rv-field">
                <div class="rv-note-label-row">
                  <label class="wisaa-label" for="rv-note-input">ملاحظات المختص / سبب التعديل أو الرفض</label>
                  <span class="rv-note-count" id="rv-note-count">٠ حرف</span>
                </div>
                <textarea id="rv-note-input" class="wisaa-textarea rv-note-textarea" rows="3" maxlength="1000" placeholder="اكتب ملاحظتك العلمية أو اللغوية هنا (إلزامية بحد أدنى ١٠ أحرف عند اختيار يحتاج تعديل أو رفض)…"></textarea>
              </div>

              <div class="rv-decision-bar">
                <button type="button" class="wisaa-btn rv-btn-approve" id="rv-btn-approve" data-decision="approved">${svg('check', 18)}<span>اعتماد بشري ✓</span></button>
                <button type="button" class="wisaa-btn rv-btn-revision" id="rv-btn-revision" data-decision="needs_revision">${svg('flag', 18)}<span>يحتاج تعديل ✎</span></button>
                <button type="button" class="wisaa-btn rv-btn-reject" id="rv-btn-reject" data-decision="rejected">${svg('x', 18)}<span>رفض ✕</span></button>
                <label class="rv-auto-next">
                  <input type="checkbox" id="rv-auto-next" checked>
                  <span>الانتقال تلقائيًا للسؤال التالي بعد الحفظ</span>
                </label>
              </div>

              <div id="rv-decision-status" class="rv-alert" hidden aria-live="polite"></div>
            </form>
          </div>
        </article>
      </div>
    </div>

    <!-- Model-Level & Platform Audit Trail Table -->
    <section class="rv-card rv-audit-card" aria-label="سجل التدقيق التراكمي للقرارات الموقّعة">
      <div class="rv-card-head">
        <h2>${svg('clipboard', 20)}<span>سجل التدقيق التراكمي (Audit Trail)</span></h2>
        <span class="rv-meta-pill" id="rv-audit-count-pill">٠ قرار مسجّل</span>
      </div>
      <div class="rv-table-wrap">
        <table class="rv-audit-table">
          <thead>
            <tr>
              <th scope="col">التاريخ والوقت</th>
              <th scope="col">معرّف السؤال</th>
              <th scope="col">المسار / النموذج</th>
              <th scope="col">القرار</th>
              <th scope="col">المعايير</th>
              <th scope="col">المحكّم والتخصص</th>
              <th scope="col">الملاحظات</th>
              <th scope="col">بصمة التحقق</th>
            </tr>
          </thead>
          <tbody id="rv-audit-tbody">
            <tr>
              <td colspan="8" class="rv-table-empty">لا توجد قرارات تحكيم بشري مسجّلة حتى الآن.</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </section>

  <!-- Printable Arabic A4 SME Certification Ledger (Hidden on screen; shown cleanly in @media print) -->
  <article class="rv-print-cert" id="rv-print-cert" aria-label="شهادة وسجل التحكيم البشري للطباعة">
    <header class="rv-print-head">
      <div class="rv-print-brand">
        <span class="rv-print-badge">شهادة وسجل التحكيم البشري — وِساع</span>
        <span id="rv-print-date"></span>
      </div>
      <h2 class="rv-print-title">وثيقة توثيق قرارات التحكيم البشري واعتماد الأسئلة</h2>
      <p id="rv-print-scope">نطاق التقرير: جميع المسارات</p>
      <p class="rv-print-disclaimer">تُوثّق هذه الوثيقة قرارات التحكيم البشري المُسجّلة فعليًا عبر حسابات مختصين ومعلمين مسجّلي الدخول في منصة وِساع، ولا تمثّل اعتمادًا رسميًا من جهة حكومية.</p>
    </header>
    <div class="rv-print-meta" id="rv-print-meta"></div>
    <table class="rv-print-table">
      <thead>
        <tr>
          <th>#</th>
          <th>معرّف السؤال</th>
          <th>المسار / النموذج</th>
          <th>القرار</th>
          <th>المعايير</th>
          <th>المحكّم والتخصص</th>
          <th>الوقت (UTC)</th>
          <th>الملاحظة</th>
          <th>البصمة</th>
        </tr>
      </thead>
      <tbody id="rv-print-tbody"></tbody>
    </table>
    <footer class="rv-print-sign">
      <div><strong>اسم المحكّم / المختص:</strong> <span id="rv-print-signer">—</span></div>
      <div><strong>الصفة والتخصص:</strong> <span id="rv-print-signer-spec">—</span></div>
      <div><strong>التوقيع والختم:</strong> ___________________________</div>
    </footer>
  </article>
</div>`;

  return appLayout({
    active: ['/wisaa/review', '/wisaa/tools'],
    title: 'بوابة التحكيم البشري واعتماد الأسئلة',
    description: 'منصة التحكيم البشري التخصصي لبنك أسئلة وِساع وفق ٤ معايير جودة مع توثيق القرارات وسجل التدقيق وشهادة الاعتماد للطباعة.',
    page: 'review',
    styles: ['/wisaa/review.css'],
    scripts: ['/wisaa/review-client.js'],
    body,
  });
}
