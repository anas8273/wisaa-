// Wisa'a Human SME Review & Sign-Off Workbench client (/wisaa/review).
// Strict DOM construction (createElement and textContent only).
// Zero 4xx on guest page loads: probes only always-200 /api/wisaa/review/summary
// and /api/wisaa/catalog/session. Never requests /queue, /export.json, or /api/classroom/me for guests.
(function () {
  'use strict';
  if (document.body.dataset.wisaaPage !== 'review') return;

  const $ = id => document.getElementById(id);
  const AR = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
  const LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];
  const SCOPE_KEY = 'wisaa_scope';
  const SPECIALTY_KEY = 'wisaa_sme_specialty_v1';
  const ROLE_KEY = 'wisaa_sme_role_v8';
  const SIGNER_NAME_KEY = 'wisaa_sme_signer_name_v8';
  const RUBRIC_KEYS = ['scientificAccuracy', 'curriculumAlignment', 'languageIntegrity', 'distractorQuality'];
  const MIN_NOTE_LEN = 10;
  const REVIEWER_ROLES = [
    {value: 'curriculum_specialist', label: 'مختص مناهج وتقويم'},
    {value: 'subject_supervisor', label: 'مشرف مادة تربوي'},
    {value: 'senior_teacher', label: 'معلم خبير / أول'},
    {value: 'department_head', label: 'رئيس قسم / شعبة'},
    {value: 'director', label: 'قائد مدرسة'},
    {value: 'sme_reviewer', label: 'محكّم تربوي معتمد'},
  ];
  const RATING_LABELS = ['١ — يحتاج مراجعة شاملة', '٢ — مقبول بتعديل', '٣ — جيد', '٤ — جيد جدًا', '٥ — ممتاز'];

  const STATUS_META = {
    pending: {label: 'بانتظار التحكيم', tone: 'pending'},
    approved: {label: 'معتمد بشريًا ✓', tone: 'approved'},
    needs_revision: {label: 'يحتاج تعديل ✎', tone: 'revision'},
    rejected: {label: 'مرفوض ✕', tone: 'rejected'},
  };

  const KIND_AR = {
    mcq: 'اختيار من متعدد',
    reading: 'فهم مقروء (نص مشترك)',
    figure: 'اختيار من متعدد بشكل/رسم',
  };

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function fmtInt(n) {
    const num = Math.max(0, Math.round(Number(n) || 0));
    return AR(num.toLocaleString('en-US')).replace(/,/g, '٬');
  }

  function fmtPct(n) {
    const num = Number(n);
    if (!Number.isFinite(num) || num <= 0) return '٠٪';
    const s = Number.isInteger(num) ? String(num) : String(Math.round(num * 10) / 10);
    return AR(s).replace('.', '٫') + '٪';
  }

  function fmtDateTime(ts) {
    const num = Number(ts);
    if (!Number.isFinite(num) || num <= 0) return '—';
    try {
      return new Intl.DateTimeFormat('ar-SA', {
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit',
      }).format(new Date(num));
    } catch {
      return new Date(num).toISOString().slice(0, 16).replace('T', ' ');
    }
  }

  function safeLocalImg(src) {
    const s = String(src || '');
    return /^\/(?!\/)[A-Za-z0-9/_.\-]{1,200}\.(?:svg|png|jpe?g|webp|gif)$/i.test(s) ? s : '';
  }

  function selectedSchool() {
    try { return localStorage.getItem(SCOPE_KEY) || ''; } catch { return ''; }
  }

  function readSavedSpecialty() {
    try { return String(localStorage.getItem(SPECIALTY_KEY) || '').trim().slice(0, 120); } catch { return ''; }
  }

  function writeSavedSpecialty(val) {
    try {
      const clean = String(val || '').trim().slice(0, 120);
      if (clean) localStorage.setItem(SPECIALTY_KEY, clean);
      else localStorage.removeItem(SPECIALTY_KEY);
    } catch {}
  }

  function readSavedRole() {
    try {
      const v = String(localStorage.getItem(ROLE_KEY) || '').trim();
      return REVIEWER_ROLES.some(r => r.value === v) ? v : 'curriculum_specialist';
    } catch { return 'curriculum_specialist'; }
  }

  function writeSavedRole(val) {
    try {
      if (REVIEWER_ROLES.some(r => r.value === val)) localStorage.setItem(ROLE_KEY, val);
    } catch {}
  }

  function readSavedSignerName() {
    try { return String(localStorage.getItem(SIGNER_NAME_KEY) || '').trim().slice(0, 100); } catch { return ''; }
  }

  function writeSavedSignerName(val) {
    try {
      const clean = String(val || '').trim().slice(0, 100);
      if (clean) localStorage.setItem(SIGNER_NAME_KEY, clean);
      else localStorage.removeItem(SIGNER_NAME_KEY);
    } catch {}
  }

  function provenItemSemester(it) {
    if (!it || typeof it !== 'object') return null;
    const status = String(it.semesterStatus || it.curriculumMeta?.semesterStatus || '').trim().toLowerCase();
    const isProven = status === 'proven' || status === 'verified' || it.semesterVerified === true || it.curriculumMeta?.semesterVerified === true;
    // Strictly require explicit proven/verified 1447H semester metadata; NEVER infer from legacy term/period, unverified semester, or title/ID text.
    if (!isProven) return null;
    const rawSem = it.semester ?? it.curriculumMeta?.semester ?? null;
    if (rawSem === 1 || rawSem === '1') return '1';
    if (rawSem === 2 || rawSem === '2') return '2';
    return null;
  }

  function itemMatchesSemester(it, sem) {
    const want = String(sem || '').trim();
    if (!want) return true;
    const proven = provenItemSemester(it);
    if (want === 'unknown' || want === '0') return proven === null;
    if (want === '1' || want === '2') return proven === want;
    return false;
  }

  function setStatus(box, tone, text) {
    if (!box) return;
    if (!text) {
      box.hidden = true;
      box.replaceChildren();
      return;
    }
    box.hidden = false;
    box.className = 'rv-alert' + (tone ? ' rv-alert--' + tone : '');
    box.replaceChildren(el('span', '', text));
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2500);
  }

  function csvCell(val) {
    let s = String(val ?? '').replace(/\r?\n/g, ' ').trim();
    if (/^[\t\r\n]|^\s*[=+\-@]/.test(s)) s = "'" + s;
    if (/[",]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  // DOM References
  const appEl = $('rv-app');
  const kpiModelsEl = $('rv-kpi-models');
  const kpiTotalEl = $('rv-kpi-total');
  const kpiApprovedEl = $('rv-kpi-approved');
  const kpiApprovedPctEl = $('rv-kpi-approved-pct');
  const kpiFlaggedEl = $('rv-kpi-flagged');
  const kpiFlaggedSubEl = $('rv-kpi-flagged-sub');
  const kpiPendingEl = $('rv-kpi-pending');
  const dbPillEl = $('rv-db-pill');
  const honestNoticeEl = $('rv-honest-notice');
  const tracksGridEl = $('rv-tracks-grid');

  const guestGateEl = $('rv-guest-gate');
  const workbenchEl = $('rv-workbench');

  const reviewerNameEl = $('rv-reviewer-name');
  const reviewerMetaEl = $('rv-reviewer-meta');
  const specialtyInputEl = $('rv-specialty-input');
  const specialtySaveBtn = $('rv-specialty-save');
  const exportJsonBtn = $('rv-export-json-btn');
  const exportCsvBtn = $('rv-export-csv-btn');
  const printCertBtn = $('rv-print-cert-btn');
  const exportStatusEl = $('rv-export-status');

  const trackSelect = $('rv-f-track');
  const gradeSelect = $('rv-f-grade');
  const subjectSelect = $('rv-f-subject');
  const modelSelect = $('rv-f-model');
  const statusSelect = $('rv-f-status');
  const searchInput = $('rv-f-search');
  const resetFiltersBtn = $('rv-f-reset');
  const queueCountPill = $('rv-queue-count-pill');

  const queueListEl = $('rv-queue-list');
  const pageInfoEl = $('rv-page-info');
  const prevPageBtn = $('rv-prev-page');
  const nextPageBtn = $('rv-next-page');

  const prevItemBtn = $('rv-prev-item');
  const nextItemBtn = $('rv-next-item');
  const inspectBadgesEl = $('rv-inspect-badges');
  const inspectEmptyEl = $('rv-inspect-empty');
  const inspectBodyEl = $('rv-inspect-body');
  const provenanceBoxEl = $('rv-provenance-box');
  const passageBoxEl = $('rv-passage-box');
  const passageTitleEl = $('rv-passage-title');
  const passageTextEl = $('rv-passage-text');
  const figureBoxEl = $('rv-figure-box');
  const figureSlotEl = $('rv-figure-slot');
  const figureCapEl = $('rv-figure-cap');
  const audioBoxEl = $('rv-audio-box');
  const stemTextEl = $('rv-stem-text');
  const optionsListEl = $('rv-options-list');
  const skillPillEl = $('rv-skill-pill');
  const explainTextEl = $('rv-explain-text');
  const hintLineEl = $('rv-hint-line');
  const currentRecordEl = $('rv-current-record');

  const rubricCheckboxes = Object.fromEntries(RUBRIC_KEYS.map(k => [k, $('rv-chk-' + k)]));
  const checkAllBtn = $('rv-check-all-btn');
  const noteInputEl = $('rv-note-input');
  const noteCountEl = $('rv-note-count');
  const approveBtn = $('rv-btn-approve');
  const revisionBtn = $('rv-btn-revision');
  const rejectBtn = $('rv-btn-reject');
  const autoNextCheckbox = $('rv-auto-next');
  const decisionStatusEl = $('rv-decision-status');
  const auditTbodyEl = $('rv-audit-tbody');
  const auditCountPillEl = $('rv-audit-count-pill');

  // State
  let isSignedIn = false;
  let csrfToken = null;
  let reviewer = null;
  let summaryData = null;
  let allModels = [];
  let queueItems = [];
  let auditTrail = [];
  let pagination = {totalMatched: 0, limit: 25, offset: 0, hasMore: false};
  let activeIndex = -1;
  let isSaving = false;
  let searchTimer = null;
  let rawQueueItems = [];
  let selectedItemIds = new Set();
  let selectedRating = 0;

  // V8 Enhanced Controls (pure DOM injected without modifying SSR review-pages.mjs)
  let honestProgValEl = null;
  let honestProgPctEl = null;
  let honestProgBarEl = null;
  let honestProgSegOk = null;
  let honestProgSegRev = null;
  let honestProgSegRej = null;
  let honestProgFootEl = null;
  let semesterSelect = null;
  let signerNameInputEl = null;
  let roleSelectEl = null;
  let ratingBtns = [];
  let batchBarEl = null;
  let batchSelectAllBtn = null;
  let batchCountPillEl = null;
  let batchOpenBtn = null;

  function mountV8Enhancements() {
    // 1. Live Honest Progress Bar ("معتمد من مختص بشري: X من Y") under KPI grid
    const summarySec = document.querySelector('.rv-summary-section');
    const kpiGrid = summarySec && summarySec.querySelector('.rv-kpi-grid');
    if (summarySec && kpiGrid && !$('rv-honest-progress-card')) {
      const card = el('div', 'rv-card rv-honest-progress-card');
      card.id = 'rv-honest-progress-card';
      card.setAttribute('aria-label', 'شريط تقدم الاعتماد البشري الصادق');

      const top = el('div', 'rv-hp-top');
      const titleGroup = el('div', 'rv-hp-titles');
      honestProgValEl = el('strong', 'rv-hp-headline', 'معتمد من مختص بشري: ٠ من ٠');
      honestProgValEl.id = 'rv-honest-progress-text';
      const extBadge = el('span', 'rv-meta-pill rv-hp-ext-pill', 'EXT-03 · اعتماد بشري فعلي (بلا اعتماد آلي)');
      titleGroup.append(honestProgValEl, extBadge);
      honestProgPctEl = el('span', 'rv-hp-pct', '٠٪');
      honestProgPctEl.id = 'rv-honest-progress-pct';
      top.append(titleGroup, honestProgPctEl);

      honestProgBarEl = el('div', 'rv-bar rv-bar--lg');
      honestProgBarEl.setAttribute('role', 'progressbar');
      honestProgBarEl.setAttribute('aria-label', 'نسبة الأسئلة المعتمدة من مختص بشري');
      honestProgBarEl.setAttribute('aria-valuemin', '0');
      honestProgBarEl.setAttribute('aria-valuemax', '100');
      honestProgBarEl.setAttribute('aria-valuenow', '0');
      honestProgSegOk = el('span', 'rv-bar-seg rv-bar-seg--ok');
      honestProgSegRev = el('span', 'rv-bar-seg rv-bar-seg--rev');
      honestProgSegRej = el('span', 'rv-bar-seg rv-bar-seg--rej');
      honestProgBarEl.append(honestProgSegOk, honestProgSegRev, honestProgSegRej);

      honestProgFootEl = el('div', 'rv-hp-foot');
      honestProgFootEl.id = 'rv-honest-progress-foot';
      card.append(top, honestProgBarEl, honestProgFootEl);
      kpiGrid.insertAdjacentElement('afterend', card);
    }

    // 2. Proven 1447H Semester Filter inside .rv-filters-grid
    const filtersGrid = document.querySelector('.rv-filters-grid');
    if (filtersGrid && !$('rv-f-semester')) {
      const field = el('div', 'rv-field');
      const lbl = el('label', 'wisaa-label', 'الفصل الدراسي الموثّق (طبعة ١٤٤٧ هـ)');
      lbl.htmlFor = 'rv-f-semester';
      semesterSelect = el('select', 'wisaa-select');
      semesterSelect.id = 'rv-f-semester';
      [
        ['', 'جميع الفصول (١٤٤٧ هـ)'],
        ['1', 'الفصل الدراسي الأول (موثّق ١٤٤٧ هـ)'],
        ['2', 'الفصل الدراسي الثاني (موثّق ١٤٤٧ هـ)'],
        ['unknown', 'غير موثّق الفصل / مسارات عامة'],
      ].forEach(([v, txt]) => {
        const opt = document.createElement('option');
        opt.value = v;
        opt.textContent = txt;
        semesterSelect.append(opt);
      });
      field.append(lbl, semesterSelect);
      const subjectField = subjectSelect && subjectSelect.closest('.rv-field');
      if (subjectField) subjectField.insertAdjacentElement('afterend', field);
      else filtersGrid.append(field);
    }

    // 3. Specialist Identity (Name + Role) inside .rv-specialty-row
    const specRow = document.querySelector('.rv-specialty-row');
    if (specRow && !$('rv-sme-identity-grid')) {
      const idGrid = el('div', 'rv-sme-identity-grid');
      idGrid.id = 'rv-sme-identity-grid';

      const nameField = el('div', 'rv-field');
      const nameLbl = el('label', 'wisaa-label', 'اسم المختص المحكّم (للشهادة والتوثيق)');
      nameLbl.htmlFor = 'rv-signer-name-input';
      signerNameInputEl = el('input', 'wisaa-input');
      signerNameInputEl.id = 'rv-signer-name-input';
      signerNameInputEl.type = 'text';
      signerNameInputEl.maxLength = 100;
      signerNameInputEl.placeholder = 'مثال: أ. خالد العتيبي';
      signerNameInputEl.value = readSavedSignerName();
      nameField.append(nameLbl, signerNameInputEl);

      const roleField = el('div', 'rv-field');
      const roleLbl = el('label', 'wisaa-label', 'الدور التربوي المعتمد');
      roleLbl.htmlFor = 'rv-role-select';
      roleSelectEl = el('select', 'wisaa-select');
      roleSelectEl.id = 'rv-role-select';
      REVIEWER_ROLES.forEach(r => {
        const opt = document.createElement('option');
        opt.value = r.value;
        opt.textContent = r.label;
        roleSelectEl.append(opt);
      });
      roleSelectEl.value = readSavedRole();
      roleField.append(roleLbl, roleSelectEl);

      idGrid.append(nameField, roleField);
      specRow.prepend(idGrid);
    }

    // 4. Question Quality Rating (1..5) inside #rv-rubric-form
    const rubricForm = $('rv-rubric-form');
    const noteField = noteInputEl && noteInputEl.closest('.rv-field');
    if (rubricForm && noteField && !$('rv-rating-group')) {
      const rateWrap = el('div', 'rv-field rv-rating-field');
      rateWrap.append(el('span', 'wisaa-label', 'تقييم جودة السؤال التربوي (١ إلى ٥ — اختياري)'));
      const grp = el('div', 'rv-rating-group');
      grp.id = 'rv-rating-group';
      grp.setAttribute('role', 'group');
      grp.setAttribute('aria-label', 'تقييم جودة السؤال من ١ إلى ٥');
      ratingBtns = [1, 2, 3, 4, 5].map(score => {
        const b = el('button', 'rv-rating-btn', AR(score) + ' ★');
        b.type = 'button';
        b.dataset.rating = String(score);
        b.title = RATING_LABELS[score - 1];
        b.setAttribute('aria-pressed', 'false');
        b.addEventListener('click', () => {
          selectedRating = selectedRating === score ? 0 : score;
          syncRatingUi();
        });
        grp.append(b);
        return b;
      });
      rateWrap.append(grp);
      noteField.insertAdjacentElement('beforebegin', rateWrap);
    }

    // 5. Batch Sign-Off Toolbar inside .rv-queue-card
    const queueCard = queueListEl && queueListEl.closest('.rv-queue-card');
    if (queueCard && queueListEl && !$('rv-batch-bar')) {
      batchBarEl = el('div', 'rv-batch-bar');
      batchBarEl.id = 'rv-batch-bar';
      batchBarEl.setAttribute('aria-label', 'أدوات الاعتماد الدفعي للأسئلة المحددة');

      batchSelectAllBtn = el('button', 'wisaa-btn wisaa-btn--ghost rv-btn-sm rv-batch-sel-btn', 'تحديد الكل');
      batchSelectAllBtn.type = 'button';
      batchSelectAllBtn.id = 'rv-batch-select-all';

      batchCountPillEl = el('span', 'rv-meta-pill rv-batch-count', 'محدّد: ٠');
      batchCountPillEl.id = 'rv-batch-count';

      batchOpenBtn = el('button', 'wisaa-btn rv-btn-approve rv-btn-sm rv-batch-go-btn', 'اعتماد دفعي ✓');
      batchOpenBtn.type = 'button';
      batchOpenBtn.id = 'rv-batch-open-btn';
      batchOpenBtn.disabled = true;

      batchBarEl.append(batchSelectAllBtn, batchCountPillEl, batchOpenBtn);
      queueListEl.insertAdjacentElement('beforebegin', batchBarEl);
    }
  }

  function syncRatingUi() {
    ratingBtns.forEach(b => {
      const on = Number(b.dataset.rating) === selectedRating;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  function syncBatchBarUi() {
    const visibleIds = queueItems.map(it => it.itemId);
    const selectedVisible = visibleIds.filter(id => selectedItemIds.has(id));
    if (batchCountPillEl) batchCountPillEl.textContent = 'محدّد: ' + fmtInt(selectedVisible.length);
    if (batchOpenBtn) batchOpenBtn.disabled = selectedVisible.length === 0 || isSaving;
    if (batchSelectAllBtn) {
      const allSel = visibleIds.length > 0 && selectedVisible.length === visibleIds.length;
      batchSelectAllBtn.textContent = allSel ? 'إلغاء التحديد' : 'تحديد الكل';
      batchSelectAllBtn.disabled = visibleIds.length === 0;
    }
  }

  // ---------- Session & CSRF Helpers (Zero guest 401s) ----------
  async function checkSession() {
    try {
      const r = await fetch('/api/wisaa/catalog/session', {
        credentials: 'same-origin',
        headers: {Accept: 'application/json'},
      });
      if (!r.ok) return null;
      const d = await r.json().catch(() => null);
      return d && d.signedIn ? d : null;
    } catch {
      return null;
    }
  }

  async function fetchCsrf(force = false) {
    if (csrfToken && !force) return csrfToken;
    try {
      const r = await fetch('/api/classroom/me', {
        credentials: 'same-origin',
        headers: {Accept: 'application/json'},
      });
      if (!r.ok) return null;
      const d = await r.json().catch(() => null);
      csrfToken = d && d.csrf ? d.csrf : null;
      return csrfToken;
    } catch {
      return null;
    }
  }

  // ---------- Render Live Summary KPIs & Track Progress Bars ----------
  function renderSummary(data) {
    if (!data || !data.ok) return;
    summaryData = data;
    const totalModels = Number(data.totalModels) || 0;
    const totalItems = Number(data.totalItems) || 0;
    const approved = Number(data.humanApprovedItems ?? data.approved) || 0;
    const needsRevision = Number(data.needsRevision) || 0;
    const rejected = Number(data.rejected) || 0;
    const pending = Number(data.pending ?? Math.max(0, totalItems - approved - needsRevision - rejected)) || 0;
    const flagged = needsRevision + rejected;

    if (kpiModelsEl) {
      kpiModelsEl.textContent = fmtInt(totalModels);
      kpiModelsEl.dataset.value = String(totalModels);
    }
    if (kpiTotalEl) {
      kpiTotalEl.textContent = fmtInt(totalItems);
      kpiTotalEl.dataset.value = String(totalItems);
    }
    if (kpiApprovedEl) {
      kpiApprovedEl.textContent = fmtInt(approved);
      kpiApprovedEl.dataset.value = String(approved);
    }
    if (kpiApprovedPctEl) {
      kpiApprovedPctEl.textContent = 'النسبة الفعلية: ' + fmtPct(data.approvalPct);
    }
    if (kpiFlaggedEl) {
      kpiFlaggedEl.textContent = fmtInt(flagged);
      kpiFlaggedEl.dataset.value = String(flagged);
    }
    if (kpiFlaggedSubEl) {
      kpiFlaggedSubEl.textContent = 'تعديل: ' + fmtInt(needsRevision) + ' — رفض: ' + fmtInt(rejected);
    }
    if (kpiPendingEl) {
      kpiPendingEl.textContent = fmtInt(pending);
      kpiPendingEl.dataset.value = String(pending);
    }
    if (dbPillEl) {
      dbPillEl.textContent = data.dbAvailable ? 'متصل بسجل التحكيم الحي' : 'قراءة حيّة بدون سجل محفوظ بعد';
    }
    if (honestNoticeEl && data.honestNoticeAr) {
      honestNoticeEl.textContent = data.honestNoticeAr;
    }

    if (honestProgValEl) {
      honestProgValEl.textContent = 'معتمد من مختص بشري: ' + fmtInt(approved) + ' من ' + fmtInt(totalItems);
      honestProgValEl.dataset.approved = String(approved);
      honestProgValEl.dataset.total = String(totalItems);
    }
    if (honestProgPctEl) {
      honestProgPctEl.textContent = fmtPct(data.approvalPct);
    }
    if (honestProgBarEl) {
      const pctApp = totalItems > 0 ? Math.min(100, Math.round((approved / totalItems) * 1000) / 10) : 0;
      const pctRev = totalItems > 0 ? Math.min(100 - pctApp, Math.round((needsRevision / totalItems) * 1000) / 10) : 0;
      const pctRej = totalItems > 0 ? Math.min(100 - pctApp - pctRev, Math.round((rejected / totalItems) * 1000) / 10) : 0;
      honestProgBarEl.setAttribute('aria-valuenow', String(Math.round(pctApp)));
      if (honestProgSegOk) honestProgSegOk.style.inlineSize = pctApp + '%';
      if (honestProgSegRev) honestProgSegRev.style.inlineSize = pctRev + '%';
      if (honestProgSegRej) honestProgSegRej.style.inlineSize = pctRej + '%';
    }
    if (honestProgFootEl) {
      honestProgFootEl.replaceChildren(
        el('span', '', 'معتمد بشريًا: ' + fmtInt(approved)),
        el('span', '', 'بانتظار التحكيم: ' + fmtInt(pending)),
        el('span', '', 'تعديل: ' + fmtInt(needsRevision) + ' · رفض: ' + fmtInt(rejected))
      );
    }

    if (data.facets && Array.isArray(data.facets.models)) {
      allModels = data.facets.models;
    }

    if (tracksGridEl && Array.isArray(data.tracks)) {
      const frag = document.createDocumentFragment();
      data.tracks.forEach(tk => {
        const total = Number(tk.totalItems) || 0;
        const app = Number(tk.approved) || 0;
        const rev = Number(tk.needsRevision) || 0;
        const rej = Number(tk.rejected) || 0;
        const pctApp = total > 0 ? Math.min(100, Math.round((app / total) * 1000) / 10) : 0;
        const pctRev = total > 0 ? Math.min(100 - pctApp, Math.round((rev / total) * 1000) / 10) : 0;
        const pctRej = total > 0 ? Math.min(100 - pctApp - pctRev, Math.round((rej / total) * 1000) / 10) : 0;

        const card = el('article', 'rv-track-card rv-track-card--' + (tk.tone || 'teal') + (isSignedIn ? ' is-clickable' : ''));
        card.dataset.rvTrack = tk.id;
        if (isSignedIn && trackSelect && trackSelect.value === tk.id) {
          card.classList.add('is-selected');
        }

        const top = el('div', 'rv-track-top');
        top.append(el('strong', 'rv-track-name', tk.ar), el('span', 'rv-track-models', fmtInt(tk.modelCount) + ' نموذج'));

        const stats = el('div', 'rv-track-stats');
        stats.append(
          el('span', 'rv-track-approved', fmtInt(app) + ' معتمد من ' + fmtInt(total) + ' سؤال'),
          el('span', 'rv-track-pct', fmtPct(tk.approvalPct))
        );

        const bar = el('div', 'rv-bar');
        bar.setAttribute('role', 'progressbar');
        bar.setAttribute('aria-label', 'نسبة الاعتماد البشري لمسار ' + tk.ar);
        bar.setAttribute('aria-valuemin', '0');
        bar.setAttribute('aria-valuemax', '100');
        bar.setAttribute('aria-valuenow', String(Math.round(pctApp)));
        const segOk = el('span', 'rv-bar-seg rv-bar-seg--ok');
        segOk.style.inlineSize = pctApp + '%';
        const segRev = el('span', 'rv-bar-seg rv-bar-seg--rev');
        segRev.style.inlineSize = pctRev + '%';
        const segRej = el('span', 'rv-bar-seg rv-bar-seg--rej');
        segRej.style.inlineSize = pctRej + '%';
        bar.append(segOk, segRev, segRej);

        const foot = el('div', 'rv-track-foot');
        foot.append(
          el('span', '', 'بانتظار التحكيم: ' + fmtInt(tk.pending)),
          el('span', '', 'تعديل: ' + fmtInt(rev) + ' — رفض: ' + fmtInt(rej))
        );

        card.append(top, stats, bar, foot);
        if (isSignedIn) {
          card.tabIndex = 0;
          card.setAttribute('role', 'button');
          const pickTrack = () => {
            if (!trackSelect) return;
            trackSelect.value = trackSelect.value === tk.id ? '' : tk.id;
            syncModelSelectOptions();
            loadQueue(0);
            workbenchEl?.scrollIntoView({behavior: 'smooth', block: 'start'});
          };
          card.addEventListener('click', pickTrack);
          card.addEventListener('keydown', e => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pickTrack(); }
          });
        }
        frag.append(card);
      });
      tracksGridEl.replaceChildren(frag);
    }
  }

  async function refreshSummary() {
    try {
      const r = await fetch('/api/wisaa/review/summary', {
        credentials: 'same-origin',
        headers: {Accept: 'application/json'},
      });
      if (!r.ok) return null;
      const d = await r.json().catch(() => null);
      if (d && d.ok) renderSummary(d);
      return d;
    } catch {
      return null;
    }
  }

  // ---------- Cascading Model Select ----------
  function syncModelSelectOptions() {
    if (!modelSelect) return;
    const tk = trackSelect?.value || '';
    const gr = gradeSelect?.value || '';
    const sb = subjectSelect?.value || '';
    const prevVal = modelSelect.value;

    const list = allModels.length
      ? allModels
      : Array.from(modelSelect.options).slice(1).map(o => ({
          id: o.value,
          title: o.textContent.replace(/\s*\([^)]*\)\s*$/, ''),
          track: o.dataset.track || '',
          gradeId: o.dataset.grade === 'general' ? '' : (o.dataset.grade || ''),
          subject: o.dataset.subject || '',
          count: 0,
        }));

    const matched = list.filter(m =>
      (!tk || m.track === tk) &&
      (!gr || (gr === 'general' ? !m.gradeId : m.gradeId === gr)) &&
      (!sb || m.subject === sb)
    );

    const frag = document.createDocumentFragment();
    frag.append(el('option', '', 'جميع النماذج (' + fmtInt(matched.length) + ')'));
    frag.firstChild.value = '';
    let prevStillValid = false;
    matched.forEach(m => {
      const opt = document.createElement('option');
      opt.value = m.id;
      opt.dataset.track = m.track || '';
      opt.dataset.grade = m.gradeId || 'general';
      opt.dataset.subject = m.subject || '';
      opt.textContent = m.count ? (m.title + ' (' + fmtInt(m.count) + ')') : m.title;
      if (m.id === prevVal) prevStillValid = true;
      frag.append(opt);
    });
    modelSelect.replaceChildren(frag);
    modelSelect.value = prevStillValid ? prevVal : '';
  }

  // ---------- Filter Query Builder ----------
  function buildFilterParams(extra = {}) {
    const qs = new URLSearchParams();
    if (trackSelect?.value) qs.set('track', trackSelect.value);
    if (gradeSelect?.value) qs.set('grade', gradeSelect.value);
    if (subjectSelect?.value) qs.set('subject', subjectSelect.value);
    if (modelSelect?.value) qs.set('modelId', modelSelect.value);
    if (semesterSelect?.value) qs.set('semester', semesterSelect.value);
    if (statusSelect?.value && statusSelect.value !== 'all') qs.set('status', statusSelect.value);
    const q = String(searchInput?.value || '').trim();
    if (q) qs.set('q', q);
    Object.entries(extra).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
    return qs;
  }

  // ---------- Load Authenticated Queue ----------
  let queueReqSeq = 0;
  function applySemesterFilterAndPaint(keepItemId = null) {
    const semVal = semesterSelect ? semesterSelect.value : '';
    queueItems = semVal
      ? rawQueueItems.filter(it => itemMatchesSemester(it, semVal))
      : rawQueueItems.slice();

    const validIds = new Set(queueItems.map(it => it.itemId));
    selectedItemIds.forEach(id => { if (!validIds.has(id)) selectedItemIds.delete(id); });

    if (queueCountPill) {
      if (semVal) {
        const semLbl = semVal === '1' ? 'ف١ موثّق — ١٤٤٧ هـ' : semVal === '2' ? 'ف٢ موثّق — ١٤٤٧ هـ' : 'غير موثّق الفصل';
        queueCountPill.textContent = queueItems.length
          ? ('عرض ' + fmtInt(queueItems.length) + ' سؤال (' + semLbl + ')')
          : ('٠ سؤال مطابق في ' + semLbl);
      } else {
        const start = pagination.totalMatched ? pagination.offset + 1 : 0;
        const end = pagination.offset + queueItems.length;
        queueCountPill.textContent = pagination.totalMatched
          ? ('عرض ' + fmtInt(start) + '–' + fmtInt(end) + ' من ' + fmtInt(pagination.totalMatched) + ' سؤال')
          : '٠ سؤال مطابق للفلاتر';
      }
    }

    let nextActive = queueItems.length ? 0 : -1;
    if (keepItemId) {
      const found = queueItems.findIndex(it => it.itemId === keepItemId);
      if (found >= 0) nextActive = found;
    }
    activeIndex = nextActive;

    syncBatchBarUi();
    renderQueueList();
    renderActiveItem();
    renderAuditTrail();
  }

  async function loadQueue(offset = 0, keepItemId = null) {
    if (!isSignedIn) return;
    const mySeq = ++queueReqSeq;
    if (queueCountPill) queueCountPill.textContent = 'جارٍ تحميل قائمة التحكيم…';
    const semActive = Boolean(semesterSelect && semesterSelect.value);
    const qs = buildFilterParams({limit: semActive ? 50 : 25, offset: Math.max(0, offset)});
    const headers = {Accept: 'application/json'};
    if (selectedSchool()) headers['X-Wisaa-School'] = selectedSchool();

    let res;
    try {
      res = await fetch('/api/wisaa/review/queue?' + qs.toString(), {
        credentials: 'same-origin',
        headers,
      });
    } catch {
      if (mySeq !== queueReqSeq) return;
      if (queueCountPill) queueCountPill.textContent = 'تعذر الاتصال بالخادم';
      setStatus(decisionStatusEl, 'warn', 'تعذر الاتصال بالخادم لتحميل قائمة التحكيم. تحقق من الشبكة وأعد المحاولة.');
      return;
    }
    if (mySeq !== queueReqSeq) return;

    if (res.status === 401) {
      isSignedIn = false;
      if (workbenchEl) workbenchEl.hidden = true;
      if (guestGateEl) guestGateEl.hidden = false;
      return;
    }

    const data = await res.json().catch(() => null);
    if (mySeq !== queueReqSeq) return;
    if (!res.ok || !data || !data.ok) {
      if (queueCountPill) queueCountPill.textContent = 'تعذر تحميل القائمة';
      setStatus(decisionStatusEl, 'warn', (data && data.messageAr) || 'حدث خطأ أثناء تحميل قائمة التحكيم.');
      return;
    }

    reviewer = data.reviewer || reviewer;
    updateReviewerHeader();
    if (data.summary) renderSummary(data.summary);

    rawQueueItems = Array.isArray(data.items) ? data.items : [];
    auditTrail = Array.isArray(data.auditTrail) ? data.auditTrail : [];
    pagination = data.pagination || {totalMatched: rawQueueItems.length, limit: semActive ? 50 : 25, offset: 0, hasMore: false};

    if (pageInfoEl) {
      const pageNum = Math.floor(pagination.offset / pagination.limit) + 1;
      const totalPages = Math.max(1, Math.ceil(pagination.totalMatched / pagination.limit));
      pageInfoEl.textContent = 'صفحة ' + fmtInt(pageNum) + ' / ' + fmtInt(totalPages);
    }
    if (prevPageBtn) prevPageBtn.disabled = pagination.offset <= 0;
    if (nextPageBtn) nextPageBtn.disabled = !pagination.hasMore;

    applySemesterFilterAndPaint(keepItemId);
  }

  function updateReviewerHeader() {
    if (!reviewer) return;
    const savedDisplay = readSavedSignerName();
    if (signerNameInputEl && !signerNameInputEl.value && (savedDisplay || reviewer.name)) {
      signerNameInputEl.value = savedDisplay || reviewer.name || '';
    }
    if (reviewerNameEl) {
      reviewerNameEl.textContent = savedDisplay || reviewer.name || reviewer.email || reviewer.teacherId || 'المحكّم المسجّل';
    }
    if (reviewerMetaEl) {
      const roleObj = REVIEWER_ROLES.find(r => r.value === (roleSelectEl?.value || readSavedRole()));
      const parts = [
        roleObj ? roleObj.label : '',
        reviewer.email || '',
        reviewer.schoolId ? ('نطاق المدرسة (' + reviewer.schoolId.slice(0, 8) + ')') : 'مساحة شخصية موثّقة',
        'تُختم قراراتك تلقائيًا باسمك وتوقيتك',
      ].filter(Boolean);
      reviewerMetaEl.textContent = parts.join(' · ');
    }
  }

  // ---------- Render Queue List ----------
  function renderQueueList() {
    if (!queueListEl) return;
    if (!queueItems.length) {
      const empty = el('div', 'rv-queue-empty');
      empty.append(
        el('strong', '', 'لا توجد أسئلة مطابقة للفلاتر الحالية'),
        el('p', '', 'عدّل المسار أو الحالة أو أعد ضبط الفلاتر لعرض الأسئلة المتاحة.')
      );
      queueListEl.replaceChildren(empty);
      return;
    }

    const frag = document.createDocumentFragment();
    queueItems.forEach((it, idx) => {
      const st = STATUS_META[it.status] || STATUS_META.pending;
      const row = el('div', 'rv-q-row' + (selectedItemIds.has(it.itemId) ? ' is-checked' : ''));

      const chkWrap = el('label', 'rv-q-check-wrap');
      chkWrap.title = 'تحديد للاعتماد الدفعي';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.className = 'rv-q-check';
      chk.checked = selectedItemIds.has(it.itemId);
      chk.setAttribute('aria-label', 'تحديد السؤال ' + it.itemId + ' للاعتماد الدفعي');
      chk.addEventListener('change', () => {
        if (chk.checked) selectedItemIds.add(it.itemId);
        else selectedItemIds.delete(it.itemId);
        row.classList.toggle('is-checked', chk.checked);
        syncBatchBarUi();
      });
      chkWrap.append(chk);

      const btn = el('button', 'rv-q-item' + (idx === activeIndex ? ' is-active' : ''));
      btn.type = 'button';
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', idx === activeIndex ? 'true' : 'false');
      btn.dataset.itemId = it.itemId;

      const semCode = provenItemSemester(it);
      const semTag = semCode === '1' ? 'ف١ موثّق' : semCode === '2' ? 'ف٢ موثّق' : '';

      const top = el('div', 'rv-q-item-top');
      top.append(
        el('span', 'rv-q-num', '#' + fmtInt(pagination.offset + idx + 1) + (semTag ? ' · ' + semTag : '')),
        el('span', 'rv-status-pill rv-status-pill--' + st.tone, st.label)
      );

      const stem = el('span', 'rv-q-stem', it.q.length > 96 ? it.q.slice(0, 96) + '…' : it.q);
      stem.setAttribute('dir', 'auto');

      const meta = el('span', 'rv-q-meta', [it.trackShortAr || it.trackAr, it.subjectAr, it.itemId].filter(Boolean).join(' · '));

      btn.append(top, stem, meta);
      btn.addEventListener('click', () => {
        activeIndex = idx;
        renderQueueList();
        renderActiveItem();
        setStatus(decisionStatusEl, '', '');
      });
      row.append(chkWrap, btn);
      frag.append(row);
    });
    queueListEl.replaceChildren(frag);
    syncBatchBarUi();
  }

  // ---------- Render Active Question Inspection Card ----------
  function syncNoteCounter() {
    if (!noteInputEl || !noteCountEl) return;
    const len = noteInputEl.value.trim().length;
    noteCountEl.textContent = fmtInt(len) + ' حرف' + (len < MIN_NOTE_LEN ? ' (يلزم ١٠ أحرف على الأقل للتعديل أو الرفض)' : ' ✓');
    noteCountEl.className = 'rv-note-count' + (len >= MIN_NOTE_LEN ? ' is-ready' : '');
  }

  function syncCheckCardsVisual() {
    RUBRIC_KEYS.forEach(k => {
      const cb = rubricCheckboxes[k];
      if (!cb) return;
      const label = cb.closest('.rv-check-card');
      if (label) label.classList.toggle('is-checked', cb.checked);
    });
  }

  function renderActiveItem() {
    if (prevItemBtn) prevItemBtn.disabled = activeIndex <= 0;
    if (nextItemBtn) nextItemBtn.disabled = activeIndex < 0 || activeIndex >= queueItems.length - 1;

    if (activeIndex < 0 || !queueItems[activeIndex]) {
      if (inspectEmptyEl) inspectEmptyEl.hidden = false;
      if (inspectBodyEl) inspectBodyEl.hidden = true;
      if (inspectBadgesEl) inspectBadgesEl.replaceChildren();
      return;
    }

    const it = queueItems[activeIndex];
    const st = STATUS_META[it.status] || STATUS_META.pending;

    if (inspectEmptyEl) inspectEmptyEl.hidden = true;
    if (inspectBodyEl) inspectBodyEl.hidden = false;

    // Header badges
    if (inspectBadgesEl) {
      const idBadge = el('code', 'rv-id-code', it.itemId);
      idBadge.setAttribute('dir', 'ltr');
      const statusBadge = el('span', 'rv-status-pill rv-status-pill--' + st.tone, st.label);
      const revBadge = it.historyCount > 0
        ? el('span', 'rv-meta-pill', 'سجل القرارات: ' + fmtInt(it.historyCount))
        : null;
      const modelLink = el('a', 'rv-model-link', 'فتح النموذج ↗');
      modelLink.href = '/wisaa/model/' + encodeURIComponent(it.modelId);
      modelLink.target = '_blank';
      modelLink.rel = 'noopener';
      inspectBadgesEl.replaceChildren(...[statusBadge, idBadge, revBadge, modelLink].filter(Boolean));
    }

    // Provenance metadata chips
    if (provenanceBoxEl) {
      const chips = [
        ['المسار', it.trackAr],
        ['النموذج', it.modelTitle],
        ['الصف', it.gradeAr],
        ['المادة', it.subjectAr],
        it.unitAr ? ['الوحدة', it.unitAr] : null,
        ['النوع', KIND_AR[it.kind] || it.kind],
        ['مصدر البنك', it.sourceAr],
      ].filter(Boolean);
      const frag = document.createDocumentFragment();
      chips.forEach(([k, v]) => {
        const box = el('div', 'rv-prov-chip');
        box.append(el('span', 'rv-prov-k', k), el('strong', 'rv-prov-v', v));
        frag.append(box);
      });
      provenanceBoxEl.replaceChildren(frag);
    }

    // Shared Passage
    if (passageBoxEl) {
      if (it.passage && it.passage.text) {
        passageBoxEl.hidden = false;
        if (passageTitleEl) passageTitleEl.textContent = it.passage.title || 'نص القراءة المرتبط';
        if (passageTextEl) passageTextEl.textContent = it.passage.text;
      } else {
        passageBoxEl.hidden = true;
      }
    }

    // Figure Image (created on demand so SSR never has an empty <img>)
    if (figureBoxEl && figureSlotEl) {
      const safeSrc = safeLocalImg(it.img);
      if (safeSrc) {
        const img = document.createElement('img');
        img.id = 'rv-figure-img';
        img.src = safeSrc;
        img.alt = it.alt || 'شكل توضيحي للسؤال';
        figureSlotEl.replaceChildren(img);
        figureBoxEl.hidden = false;
        if (figureCapEl) figureCapEl.textContent = it.alt || 'شكل توضيحي مرتبط بالسؤال';
      } else {
        figureBoxEl.hidden = true;
        figureSlotEl.replaceChildren();
      }
    }

    // Audio clip metadata (if listening item)
    if (audioBoxEl) {
      if (it.audioClipId) {
        audioBoxEl.hidden = false;
        audioBoxEl.replaceChildren(
          el('strong', '', 'مادة استماع مرتبطة: '),
          el('code', 'rv-id-code', it.audioClipId)
        );
      } else {
        audioBoxEl.hidden = true;
        audioBoxEl.replaceChildren();
      }
    }

    // Stem
    if (stemTextEl) stemTextEl.textContent = it.q;

    // Options with highlighted correct answer `c`
    if (optionsListEl) {
      const frag = document.createDocumentFragment();
      (it.o || []).forEach((optText, oi) => {
        const isCorrect = oi === Number(it.c);
        const li = el('li', 'rv-opt-row' + (isCorrect ? ' is-correct' : ''));
        const letter = el('span', 'rv-opt-letter', LETTERS[oi] || AR(oi + 1));
        const txt = el('span', 'rv-opt-text', optText);
        txt.setAttribute('dir', 'auto');
        li.append(letter, txt);
        if (isCorrect) {
          li.append(el('span', 'rv-correct-tag', 'الإجابة الصحيحة ✓'));
        }
        frag.append(li);
      });
      optionsListEl.replaceChildren(frag);
    }

    // Explanation, Skill & Hint
    if (skillPillEl) {
      skillPillEl.textContent = it.s ? ('المهارة: ' + it.s) : 'مهارة عامة';
    }
    if (explainTextEl) {
      explainTextEl.textContent = it.e || 'لا يوجد شرح مسجّل لهذا السؤال في البنك — يُنصح بفحصه بدقة أو طلب تعديل لإضافة تفسير.';
    }
    if (hintLineEl) {
      if (it.h) {
        hintLineEl.hidden = false;
        hintLineEl.textContent = 'تلميح الطالب: ' + it.h;
      } else {
        hintLineEl.hidden = true;
        hintLineEl.textContent = '';
      }
    }

    // Existing signed human review record
    if (currentRecordEl) {
      if (it.review) {
        currentRecordEl.hidden = false;
        const r = it.review;
        const rSt = STATUS_META[r.decision] || STATUS_META.pending;
        const head = el('div', 'rv-cur-head');
        head.append(
          el('strong', '', 'آخر قرار تحكيم بشري موقّع لهذا السؤال'),
          el('span', 'rv-status-pill rv-status-pill--' + rSt.tone, rSt.label)
        );
        const grid = el('div', 'rv-cur-grid');
        grid.append(
          el('span', '', 'المحكّم: ' + (r.reviewerName || '—')),
          el('span', '', 'التخصص: ' + (r.reviewerSpecialty || '—')),
          el('span', '', 'التوقيت: ' + fmtDateTime(r.decidedAt)),
          el('span', '', 'المعايير المستوفاة: ' + fmtInt(r.checkedCount ?? RUBRIC_KEYS.filter(k => r.checklist?.[k]).length) + ' / ٤'),
          el('span', '', 'رقم المراجعة: ' + fmtInt(r.revisionCount || 1))
        );
        const hashLine = el('div', 'rv-cur-hash');
        hashLine.append(el('span', '', 'بصمة التحقق (SHA-256): '), el('code', 'rv-id-code', String(r.signatureHash || '').slice(0, 20) + '…'));
        const nodes = [head, grid];
        if (r.note) nodes.push(el('p', 'rv-cur-note', 'الملاحظة الموثّقة: ' + r.note));
        nodes.push(hashLine);
        currentRecordEl.replaceChildren(...nodes);
      } else {
        currentRecordEl.hidden = true;
        currentRecordEl.replaceChildren();
      }
    }

    // Sync rubric form with existing review or clean defaults
    RUBRIC_KEYS.forEach(k => {
      const cb = rubricCheckboxes[k];
      if (cb) cb.checked = Boolean(it.review?.checklist?.[k] === true);
    });
    syncCheckCardsVisual();
    if (noteInputEl) noteInputEl.value = it.review?.note || '';
    const rMatch = /\[تقييم:\s*([١-٥1-5])\/[٥5]\]/.exec(String(it.review?.note || ''));
    selectedRating = rMatch ? Number(rMatch[1].replace(/[١-٥]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))) : 0;
    syncRatingUi();
    syncNoteCounter();
  }

  // ---------- Render Audit Trail Table ----------
  function renderAuditTrail() {
    if (!auditTbodyEl) return;
    if (auditCountPillEl) {
      auditCountPillEl.textContent = fmtInt(auditTrail.length) + ' قرار مسجّل';
    }
    if (!auditTrail.length) {
      const tr = el('tr');
      const td = el('td', 'rv-table-empty', 'لا توجد قرارات تحكيم بشري مسجّلة حتى الآن — ابدأ بفحص أول سؤال وتوقيع قرارك أعلاه ليظهر فورًا في سجل التدقيق.');
      td.colSpan = 8;
      tr.append(td);
      auditTbodyEl.replaceChildren(tr);
      return;
    }

    const frag = document.createDocumentFragment();
    auditTrail.forEach(ev => {
      const st = STATUS_META[ev.decision] || STATUS_META.pending;
      const tr = el('tr');

      const tdTime = el('td', 'rv-td-nowrap', fmtDateTime(ev.decidedAt));
      const tdId = el('td');
      const code = el('code', 'rv-id-code', ev.itemId);
      code.setAttribute('dir', 'ltr');
      tdId.append(code);

      const tdModel = el('td');
      tdModel.append(
        el('strong', 'rv-td-model', ev.modelTitle || ev.modelId),
        el('span', 'rv-td-sub', ev.trackAr || ev.track || '')
      );

      const tdDec = el('td');
      tdDec.append(el('span', 'rv-status-pill rv-status-pill--' + st.tone, st.label));

      const cnt = Number.isFinite(Number(ev.checkedCount))
        ? Number(ev.checkedCount)
        : RUBRIC_KEYS.filter(k => ev.checklist?.[k]).length;
      const tdChk = el('td', 'rv-td-nowrap', fmtInt(cnt) + ' / ٤');

      const tdRev = el('td');
      tdRev.append(
        el('strong', 'rv-td-model', ev.reviewerName || '—'),
        el('span', 'rv-td-sub', ev.reviewerSpecialty || '—')
      );

      const tdNote = el('td', 'rv-td-note', ev.note || '—');

      const tdHash = el('td');
      const hCode = el('code', 'rv-id-code', String(ev.signatureHash || '').slice(0, 12));
      hCode.setAttribute('dir', 'ltr');
      tdHash.append(hCode);

      tr.append(tdTime, tdId, tdModel, tdDec, tdChk, tdRev, tdNote, tdHash);
      frag.append(tr);
    });
    auditTbodyEl.replaceChildren(frag);
  }

  // ---------- Submit Signed SME Decision ----------
  async function submitDecision(decision) {
    if (isSaving || activeIndex < 0 || !queueItems[activeIndex]) return;
    const item = queueItems[activeIndex];

    const checklist = {};
    let checkedCount = 0;
    RUBRIC_KEYS.forEach(k => {
      const v = Boolean(rubricCheckboxes[k]?.checked);
      checklist[k] = v;
      if (v) checkedCount += 1;
    });
    const rawNote = String(noteInputEl?.value || '').trim();
    const cleanedNote = rawNote.replace(/\s*\[تقييم:\s*[١-٥1-5]\/[٥5]\]\s*/g, ' ').trim();
    const note = selectedRating > 0
      ? (cleanedNote ? (cleanedNote + ' [تقييم: ' + AR(selectedRating) + '/٥]') : ('[تقييم: ' + AR(selectedRating) + '/٥]'))
      : cleanedNote;
    const specialty = String(specialtyInputEl?.value || '').trim() || readSavedSpecialty() || 'مختص / معلم محكّم';
    const reviewerRole = (roleSelectEl && roleSelectEl.value) || readSavedRole();
    const signerName = String(signerNameInputEl?.value || '').trim();
    if (signerName) writeSavedSignerName(signerName);
    writeSavedRole(reviewerRole);

    if (decision === 'approved' && checkedCount !== RUBRIC_KEYS.length) {
      setStatus(decisionStatusEl, 'warn', 'يلزم التحقق من جميع معايير الجودة الأربعة (٤ من ٤) وتحديدها قبل منح الاعتماد البشري.');
      return;
    }
    if ((decision === 'needs_revision' || decision === 'rejected') && cleanedNote.length < MIN_NOTE_LEN) {
      setStatus(decisionStatusEl, 'warn', decision === 'rejected'
        ? 'يلزم كتابة سبب الرفض بوضوح (١٠ أحرف على الأقل).'
        : 'يلزم كتابة ملاحظة التعديل المطلوب بوضوح (١٠ أحرف على الأقل).');
      noteInputEl?.focus();
      return;
    }

    writeSavedSpecialty(specialty);
    isSaving = true;
    [approveBtn, revisionBtn, rejectBtn].forEach(b => { if (b) b.disabled = true; });
    syncBatchBarUi();
    setStatus(decisionStatusEl, '', 'جارٍ توقيع القرار وحفظه في سجل التدقيق…');

    const payload = {
      itemId: item.itemId,
      decision,
      checklist,
      note,
      reviewerSpecialty: specialty,
      reviewerRole,
    };
    if (selectedRating >= 1 && selectedRating <= 5) {
      payload.qualityRating = selectedRating;
    }
    if (signerName) {
      payload.reviewerDisplayName = signerName;
    }

    const sendPost = async (forceCsrf = false) => {
      const tok = await fetchCsrf(forceCsrf);
      const headers = {'Content-Type': 'application/json', Accept: 'application/json'};
      if (tok) headers['X-CSRF-Token'] = tok;
      if (selectedSchool()) headers['X-Wisaa-School'] = selectedSchool();
      return fetch('/api/wisaa/review/decision', {
        method: 'POST',
        credentials: 'same-origin',
        headers,
        body: JSON.stringify(payload),
      });
    };

    try {
      let res = await sendPost(false);
      let data = await res.json().catch(() => null);
      if (res.status === 403 && data?.error === 'csrf_rejected') {
        res = await sendPost(true);
        data = await res.json().catch(() => null);
      }

      if (!res.ok || !data || !data.ok) {
        setStatus(decisionStatusEl, 'warn', (data && data.messageAr) || 'تعذر حفظ قرار التحكيم. تحقق من الصلاحيات وأعد المحاولة.');
        return;
      }

      // Update local state immediately with authoritative server response
      item.status = data.record.decision;
      item.review = data.record;
      item.historyCount = (Number(item.historyCount) || 0) + 1;
      if (data.auditEntry) {
        auditTrail = [data.auditEntry, ...auditTrail].slice(0, 60);
      }
      if (data.summary) {
        renderSummary(data.summary);
      }

      const sigShort = String(data.record.signatureHash || '').slice(0, 12);
      const okMsg = (data.messageAr || 'تم حفظ القرار بنجاح.') + (sigShort ? (' · بصمة التحقق: ' + sigShort) : '');

      renderQueueList();
      renderAuditTrail();

      if (autoNextCheckbox?.checked && activeIndex + 1 < queueItems.length) {
        activeIndex += 1;
        renderQueueList();
        renderActiveItem();
      } else {
        renderActiveItem();
      }
      setStatus(decisionStatusEl, 'ok', okMsg);
    } catch {
      setStatus(decisionStatusEl, 'warn', 'تعذر الاتصال بالخادم؛ لم يُحفظ القرار. تحقق من الاتصال وأعد المحاولة.');
    } finally {
      isSaving = false;
      [approveBtn, revisionBtn, rejectBtn].forEach(b => { if (b) b.disabled = false; });
      syncBatchBarUi();
    }
  }

  // ---------- Batch Human SME Sign-Off Dialog ----------
  function openBatchSignOffDialog() {
    const chosenItems = queueItems.filter(it => selectedItemIds.has(it.itemId));
    if (!chosenItems.length || isSaving) return;
    const existing = $('rv-batch-dialog');
    if (existing) existing.remove();
    const opener = document.activeElement;

    const dlg = document.createElement('dialog');
    dlg.id = 'rv-batch-dialog';
    dlg.className = 'rv-batch-dialog';
    dlg.setAttribute('aria-labelledby', 'rv-batch-dlg-title');

    const head = el('div', 'rv-batch-dlg-head');
    const title = el('h2', '', 'اعتماد دفعي من مختص بشري (' + fmtInt(chosenItems.length) + ' أسئلة)');
    title.id = 'rv-batch-dlg-title';
    const closeBtn = el('button', 'wisaa-btn wisaa-btn--ghost rv-btn-sm', 'إغلاق');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', () => dlg.close('cancel'));
    head.append(title, closeBtn);

    const intro = el('p', 'rv-hint', 'يُوقّع كل سؤال بسجل مستقل وبصمة SHA-256 باسم المحكّم المسجّل وتخصصه بعد التحقق البشري الفعلي من المعايير الأربعة (EXT-03).');

    const chips = el('div', 'rv-batch-id-list');
    chosenItems.slice(0, 12).forEach(it => {
      const c = el('code', 'rv-id-code', it.itemId);
      c.setAttribute('dir', 'ltr');
      chips.append(c);
    });
    if (chosenItems.length > 12) {
      chips.append(el('span', 'rv-meta-pill', '+ ' + fmtInt(chosenItems.length - 12) + ' أخرى'));
    }

    const bNameField = el('div', 'rv-field');
    const bNameLbl = el('label', 'wisaa-label', 'الاسم المهني للمحكّم');
    bNameLbl.htmlFor = 'rv-batch-name';
    const bNameInp = el('input', 'wisaa-input');
    bNameInp.id = 'rv-batch-name';
    bNameInp.type = 'text';
    bNameInp.maxLength = 100;
    bNameInp.value = String(signerNameInputEl?.value || reviewer?.name || '').trim();
    bNameField.append(bNameLbl, bNameInp);

    const bSpecField = el('div', 'rv-field');
    const bSpecLbl = el('label', 'wisaa-label', 'التخصص التربوي (مطلوب)');
    bSpecLbl.htmlFor = 'rv-batch-specialty';
    const bSpecInp = el('input', 'wisaa-input');
    bSpecInp.id = 'rv-batch-specialty';
    bSpecInp.type = 'text';
    bSpecInp.maxLength = 120;
    bSpecInp.placeholder = 'مثال: مشرف رياضيات / مختص مناهج';
    bSpecInp.value = String(specialtyInputEl?.value || readSavedSpecialty() || '').trim();
    bSpecField.append(bSpecLbl, bSpecInp);

    const bRoleField = el('div', 'rv-field');
    const bRoleLbl = el('label', 'wisaa-label', 'الدور التربوي');
    bRoleLbl.htmlFor = 'rv-batch-role';
    const bRoleSel = el('select', 'wisaa-select');
    bRoleSel.id = 'rv-batch-role';
    REVIEWER_ROLES.forEach(r => {
      const opt = document.createElement('option');
      opt.value = r.value;
      opt.textContent = r.label;
      bRoleSel.append(opt);
    });
    bRoleSel.value = (roleSelectEl && roleSelectEl.value) || readSavedRole();
    bRoleField.append(bRoleLbl, bRoleSel);

    const bRateField = el('div', 'rv-field');
    const bRateLbl = el('label', 'wisaa-label', 'تقييم الجودة للدفعة');
    bRateLbl.htmlFor = 'rv-batch-rating';
    const bRateSel = el('select', 'wisaa-select');
    bRateSel.id = 'rv-batch-rating';
    [5, 4, 3].forEach(sc => {
      const opt = document.createElement('option');
      opt.value = String(sc);
      opt.textContent = RATING_LABELS[sc - 1];
      bRateSel.append(opt);
    });
    bRateField.append(bRateLbl, bRateSel);

    const formGrid = el('div', 'rv-batch-grid');
    formGrid.append(bNameField, bSpecField, bRoleField, bRateField);

    const bNoteField = el('div', 'rv-field');
    const bNoteLbl = el('label', 'wisaa-label', 'ملاحظة الاعتماد البشري (اختياري)');
    bNoteLbl.htmlFor = 'rv-batch-note';
    const bNoteTa = el('textarea', 'wisaa-textarea');
    bNoteTa.id = 'rv-batch-note';
    bNoteTa.rows = 2;
    bNoteTa.maxLength = 800;
    bNoteTa.placeholder = 'مثال: تمت مراجعة الصياغة العلمية واللغوية وتوازن المشتتات ومواءمة ١٤٤٧ هـ.';
    bNoteField.append(bNoteLbl, bNoteTa);

    const attestLabel = el('label', 'rv-check-card rv-batch-attest');
    const attestChk = document.createElement('input');
    attestChk.type = 'checkbox';
    attestChk.id = 'rv-batch-attest-all';
    attestChk.className = 'rv-check-input';
    const attestBody = el('span', 'rv-check-body');
    attestBody.append(
      el('strong', 'rv-check-title', 'إقرار استيفاء المعايير الأربعة (٤ من ٤)'),
      el('span', 'rv-check-desc', 'أُقر بصفتي محكّمًا بشريًا بمراجعة جميع الأسئلة المحددة واستيفائها للدقة العلمية، المواءمة لنواتج التعلم، سلامة اللغة، وجودة المشتتات.')
    );
    attestLabel.append(attestChk, attestBody);

    const dlgStatus = el('div', 'rv-alert');
    dlgStatus.id = 'rv-batch-status';
    dlgStatus.hidden = true;
    dlgStatus.setAttribute('aria-live', 'polite');

    const confirmBtn = el('button', 'wisaa-btn rv-btn-approve', 'توقيع واعتماد ' + fmtInt(chosenItems.length) + ' أسئلة ✓');
    confirmBtn.type = 'button';
    confirmBtn.id = 'rv-batch-confirm-btn';
    confirmBtn.disabled = true;

    const cancelBtn = el('button', 'wisaa-btn wisaa-btn--ghost', 'إلغاء');
    cancelBtn.type = 'button';
    cancelBtn.addEventListener('click', () => dlg.close('cancel'));

    const syncConfirm = () => {
      attestLabel.classList.toggle('is-checked', attestChk.checked);
      confirmBtn.disabled = !attestChk.checked || !bSpecInp.value.trim();
    };
    attestChk.addEventListener('change', syncConfirm);
    bSpecInp.addEventListener('input', syncConfirm);

    confirmBtn.addEventListener('click', async () => {
      const spec = bSpecInp.value.trim();
      if (!attestChk.checked || !spec) {
        setStatus(dlgStatus, 'warn', 'يلزم كتابة التخصص وتحديد إقرار المعايير الأربعة أولًا.');
        return;
      }
      if (specialtyInputEl) specialtyInputEl.value = spec;
      writeSavedSpecialty(spec);
      if (bNameInp.value.trim()) {
        if (signerNameInputEl) signerNameInputEl.value = bNameInp.value.trim();
        writeSavedSignerName(bNameInp.value.trim());
      }
      if (roleSelectEl) roleSelectEl.value = bRoleSel.value;
      writeSavedRole(bRoleSel.value);
      updateReviewerHeader();

      isSaving = true;
      confirmBtn.disabled = true;
      cancelBtn.disabled = true;
      syncBatchBarUi();

      const checklist = {
        scientificAccuracy: true,
        curriculumAlignment: true,
        languageIntegrity: true,
        distractorQuality: true,
      };
      const baseNote = bNoteTa.value.trim();
      const rateTag = '[تقييم: ' + AR(bRateSel.value || '5') + '/٥]';
      const note = baseNote ? (baseNote + ' ' + rateTag) : ('اعتماد دفعي بعد الفحص البشري ' + rateTag);

      let okCount = 0;
      let failMsg = '';
      let latestSummary = null;

      try {
        for (let i = 0; i < chosenItems.length; i++) {
          const it = chosenItems[i];
          setStatus(dlgStatus, '', 'جارٍ توقيع السؤال ' + fmtInt(i + 1) + ' من ' + fmtInt(chosenItems.length) + '…');
          const sendOne = async (forceCsrf = false) => {
            const tok = await fetchCsrf(forceCsrf);
            const headers = {'Content-Type': 'application/json', Accept: 'application/json'};
            if (tok) headers['X-CSRF-Token'] = tok;
            if (selectedSchool()) headers['X-Wisaa-School'] = selectedSchool();
            return fetch('/api/wisaa/review/decision', {
              method: 'POST',
              credentials: 'same-origin',
              headers,
              body: JSON.stringify({
                itemId: it.itemId,
                decision: 'approved',
                checklist,
                note,
                reviewerSpecialty: spec,
                reviewerRole: bRoleSel.value,
              }),
            });
          };
          let res = await sendOne(false);
          let data = await res.json().catch(() => null);
          if (res.status === 403 && data?.error === 'csrf_rejected') {
            res = await sendOne(true);
            data = await res.json().catch(() => null);
          }
          if (!res.ok || !data || !data.ok) {
            failMsg = (data && data.messageAr) || ('تعذر حفظ السؤال ' + it.itemId);
            if (res.status === 401 || res.status === 403) break;
            continue;
          }
          okCount += 1;
          it.status = data.record.decision;
          it.review = data.record;
          it.historyCount = (Number(it.historyCount) || 0) + 1;
          selectedItemIds.delete(it.itemId);
          if (data.auditEntry) auditTrail = [data.auditEntry, ...auditTrail].slice(0, 60);
          if (data.summary) latestSummary = data.summary;
        }
      } finally {
        isSaving = false;
        cancelBtn.disabled = false;
        if (latestSummary) renderSummary(latestSummary);
        renderQueueList();
        renderActiveItem();
        renderAuditTrail();
        syncBatchBarUi();
      }

      if (okCount > 0 && !failMsg) {
        dlg.close('done');
        setStatus(decisionStatusEl, 'ok', 'تم توقيع الاعتماد البشري الدفعي بنجاح لـ ' + fmtInt(okCount) + ' أسئلة وتحديث سجل التدقيق.');
      } else if (okCount > 0) {
        setStatus(dlgStatus, 'warn', 'تم اعتماد ' + fmtInt(okCount) + ' من ' + fmtInt(chosenItems.length) + '، وتعذّر الباقي: ' + failMsg);
        confirmBtn.disabled = false;
      } else {
        setStatus(dlgStatus, 'warn', failMsg || 'تعذر تنفيذ الاعتماد الدفعي.');
        confirmBtn.disabled = false;
      }
    });

    const acts = el('div', 'rv-batch-actions');
    acts.append(confirmBtn, cancelBtn);
    const panel = el('div', 'rv-batch-panel');
    panel.append(head, intro, chips, formGrid, bNoteField, attestLabel, dlgStatus, acts);
    dlg.append(panel);
    document.body.append(dlg);
    dlg.addEventListener('close', () => {
      dlg.remove();
      if (opener && opener.isConnected && typeof opener.focus === 'function') {
        try { opener.focus(); } catch {}
      }
    }, {once: true});
    dlg.showModal();
    syncConfirm();
  }

  // ---------- Exports: Signed JSON, CSV, and Printable Arabic A4 Certificate ----------
  async function fetchLedger() {
    const qs = buildFilterParams();
    const headers = {Accept: 'application/json'};
    if (selectedSchool()) headers['X-Wisaa-School'] = selectedSchool();
    const res = await fetch('/api/wisaa/review/export.json' + (qs.toString() ? '?' + qs.toString() : ''), {
      credentials: 'same-origin',
      headers,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      throw new Error((err && err.messageAr) || 'تعذر تحميل سجل الاعتماد البشري.');
    }
    return res.json();
  }

  async function handleExportJson() {
    setStatus(exportStatusEl, '', 'جارٍ تجهيز ملف السجل الموقّع JSON…');
    try {
      const ledger = await fetchLedger();
      const blob = new Blob([JSON.stringify(ledger, null, 2)], {type: 'application/json; charset=utf-8'});
      downloadBlob(blob, 'wisaa-sme-certification-ledger.json');
      setStatus(exportStatusEl, 'ok', 'تم تنزيل سجل الاعتماد البشري (JSON) — عدد القرارات الموقّعة: ' + fmtInt(ledger.decisionsCount || 0) + '.');
    } catch (e) {
      setStatus(exportStatusEl, 'warn', e.message || 'تعذر تصدير السجل.');
    }
  }

  async function handleExportCsv() {
    setStatus(exportStatusEl, '', 'جارٍ تجهيز جدول السجل CSV…');
    try {
      const ledger = await fetchLedger();
      const rows = Array.isArray(ledger.decisions) ? ledger.decisions : [];
      const header = [
        'معرف السؤال', 'النموذج', 'المسار', 'القرار',
        'الدقة العلمية', 'المواءمة للنواتج', 'سلامة اللغة', 'جودة المشتتات',
        'الملاحظات', 'اسم المحكم', 'التخصص', 'التوقيت UTC', 'رقم المراجعة', 'بصمة التحقق SHA-256',
      ];
      const lines = [header.map(csvCell).join(',')];
      rows.forEach(r => {
        const st = STATUS_META[r.decision]?.label || r.decision;
        lines.push([
          r.itemId,
          r.modelTitle || r.modelId,
          r.trackAr || r.track,
          st,
          r.checklist?.scientificAccuracy ? 'نعم' : 'لا',
          r.checklist?.curriculumAlignment ? 'نعم' : 'لا',
          r.checklist?.languageIntegrity ? 'نعم' : 'لا',
          r.checklist?.distractorQuality ? 'نعم' : 'لا',
          r.note || '',
          r.reviewerName || '',
          r.reviewerSpecialty || '',
          r.decidedAtIso || '',
          r.revisionCount || 1,
          r.signatureHash || '',
        ].map(csvCell).join(','));
      });
      const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {type: 'text/csv; charset=utf-8'});
      downloadBlob(blob, 'wisaa-sme-certification-ledger.csv');
      setStatus(exportStatusEl, 'ok', 'تم تنزيل جدول التحكيم (CSV) بترميز UTF-8 متوافق مع Excel — ' + fmtInt(rows.length) + ' صفًا.');
    } catch (e) {
      setStatus(exportStatusEl, 'warn', e.message || 'تعذر تصدير ملف CSV.');
    }
  }

  async function handlePrintCertificate() {
    setStatus(exportStatusEl, '', 'جارٍ إعداد شهادة التحكيم البشري A4 للطباعة…');
    try {
      const ledger = await fetchLedger();
      const s = ledger.summary || summaryData || {};
      const decisions = Array.isArray(ledger.decisions) ? ledger.decisions : [];

      const printDateEl = $('rv-print-date');
      const printScopeEl = $('rv-print-scope');
      const printMetaEl = $('rv-print-meta');
      const printTbodyEl = $('rv-print-tbody');
      const printSignerEl = $('rv-print-signer');
      const printSignerSpecEl = $('rv-print-signer-spec');

      if (printDateEl) printDateEl.textContent = 'تاريخ الإصدار: ' + fmtDateTime(Date.now());
      if (printScopeEl) {
        const scopeParts = [];
        if (trackSelect?.value) scopeParts.push('المسار: ' + trackSelect.selectedOptions[0]?.textContent);
        if (modelSelect?.value) scopeParts.push('النموذج: ' + modelSelect.selectedOptions[0]?.textContent);
        if (statusSelect?.value && statusSelect.value !== 'all') scopeParts.push('الحالة: ' + statusSelect.selectedOptions[0]?.textContent);
        printScopeEl.textContent = 'نطاق الشهادة: ' + (scopeParts.length ? scopeParts.join(' · ') : 'جميع المسارات والنماذج');
      }
      if (printMetaEl) {
        const kpis = [
          ['إجمالي الأسئلة', fmtInt(s.totalItems)],
          ['معتمد بشريًا ✓', fmtInt(s.humanApprovedItems ?? s.approved)],
          ['يحتاج تعديل', fmtInt(s.needsRevision)],
          ['مرفوض', fmtInt(s.rejected)],
          ['بانتظار التحكيم', fmtInt(s.pending)],
          ['القرارات في هذه الشهادة', fmtInt(decisions.length)],
        ];
        const frag = document.createDocumentFragment();
        kpis.forEach(([k, v]) => {
          const box = el('div', 'rv-print-kpi');
          box.append(el('span', '', k), el('strong', '', v));
          frag.append(box);
        });
        printMetaEl.replaceChildren(frag);
      }
      if (printTbodyEl) {
        if (!decisions.length) {
          const tr = el('tr');
          const td = el('td', '', 'لا توجد قرارات تحكيم بشري موقّعة ضمن هذا النطاق حتى تاريخ إصدار الشهادة (الاعتماد البشري = ٠).');
          td.colSpan = 9;
          tr.append(td);
          printTbodyEl.replaceChildren(tr);
        } else {
          const frag = document.createDocumentFragment();
          decisions.forEach((r, i) => {
            const tr = el('tr');
            const st = STATUS_META[r.decision]?.label || r.decision;
            const cnt = Number.isFinite(Number(r.checkedCount))
              ? Number(r.checkedCount)
              : RUBRIC_KEYS.filter(k => r.checklist?.[k]).length;
            tr.append(
              el('td', '', fmtInt(i + 1)),
              el('td', '', r.itemId),
              el('td', '', (r.trackAr || r.track || '') + ' — ' + (r.modelTitle || r.modelId || '')),
              el('td', '', st),
              el('td', '', fmtInt(cnt) + '/٤'),
              el('td', '', (r.reviewerName || '—') + ' (' + (r.reviewerSpecialty || '—') + ')'),
              el('td', '', String(r.decidedAtIso || '').slice(0, 19).replace('T', ' ')),
              el('td', '', r.note || '—'),
              el('td', '', String(r.signatureHash || '').slice(0, 10))
            );
            frag.append(tr);
          });
          printTbodyEl.replaceChildren(frag);
        }
      }
      if (printSignerEl) {
        printSignerEl.textContent = String(signerNameInputEl?.value || '').trim() || readSavedSignerName() || reviewer?.name || reviewer?.email || '—';
      }
      if (printSignerSpecEl) {
        const roleObj = REVIEWER_ROLES.find(r => r.value === (roleSelectEl?.value || readSavedRole()));
        const sSpec = String(specialtyInputEl?.value || '').trim() || readSavedSpecialty();
        const sRole = roleObj ? roleObj.label : '';
        printSignerSpecEl.textContent = (sRole && sSpec && !sSpec.includes(sRole))
          ? (sRole + ' — ' + sSpec)
          : (sSpec || sRole || 'مختص / معلم محكّم');
      }

      setStatus(exportStatusEl, 'ok', 'تم تجهيز شهادة الاعتماد A4 — افتح نافذة الطباعة لحفظها بصيغة PDF.');
      window.print();
    } catch (e) {
      setStatus(exportStatusEl, 'warn', e.message || 'تعذر تجهيز شهادة الطباعة.');
    }
  }

  // ---------- Event Wiring ----------
  function bindEvents() {
    if (specialtySaveBtn) {
      specialtySaveBtn.addEventListener('click', () => {
        const val = String(specialtyInputEl?.value || '').trim();
        writeSavedSpecialty(val);
        if (signerNameInputEl) writeSavedSignerName(signerNameInputEl.value);
        if (roleSelectEl) writeSavedRole(roleSelectEl.value);
        updateReviewerHeader();
        setStatus(exportStatusEl, 'ok', val
          ? ('تم حفظ بيانات المحكّم والتخصص «' + val + '» وستُختم تلقائيًا في كل قرار تحكيم.')
          : 'تم حفظ بيانات المحكّم وسيُستخدم الوصف الافتراضي «مختص / معلم محكّم».');
      });
    }

    roleSelectEl?.addEventListener('change', () => {
      writeSavedRole(roleSelectEl.value);
      updateReviewerHeader();
    });
    signerNameInputEl?.addEventListener('input', () => {
      writeSavedSignerName(signerNameInputEl.value);
      updateReviewerHeader();
    });

    semesterSelect?.addEventListener('change', () => {
      loadQueue(0);
    });

    batchSelectAllBtn?.addEventListener('click', () => {
      const visibleIds = queueItems.map(it => it.itemId);
      const allSelected = visibleIds.length > 0 && visibleIds.every(id => selectedItemIds.has(id));
      if (allSelected) visibleIds.forEach(id => selectedItemIds.delete(id));
      else visibleIds.forEach(id => selectedItemIds.add(id));
      renderQueueList();
    });
    batchOpenBtn?.addEventListener('click', openBatchSignOffDialog);

    document.querySelectorAll('[data-specialty-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.specialtyPreset || '';
        if (specialtyInputEl) specialtyInputEl.value = preset;
        writeSavedSpecialty(preset);
        setStatus(exportStatusEl, 'ok', 'تم اختيار الصفة المهنية: «' + preset + '».');
      });
    });

    [trackSelect, gradeSelect, subjectSelect].forEach(sel => {
      sel?.addEventListener('change', () => {
        syncModelSelectOptions();
        loadQueue(0);
      });
    });
    modelSelect?.addEventListener('change', () => loadQueue(0));
    statusSelect?.addEventListener('change', () => loadQueue(0));

    searchInput?.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => loadQueue(0), 260);
    });

    resetFiltersBtn?.addEventListener('click', () => {
      if (trackSelect) trackSelect.value = '';
      if (gradeSelect) gradeSelect.value = '';
      if (subjectSelect) subjectSelect.value = '';
      if (modelSelect) modelSelect.value = '';
      if (semesterSelect) semesterSelect.value = '';
      if (statusSelect) statusSelect.value = 'all';
      if (searchInput) searchInput.value = '';
      syncModelSelectOptions();
      loadQueue(0);
    });

    prevPageBtn?.addEventListener('click', () => {
      if (pagination.offset > 0) loadQueue(Math.max(0, pagination.offset - pagination.limit));
    });
    nextPageBtn?.addEventListener('click', () => {
      if (pagination.hasMore) loadQueue(pagination.offset + pagination.limit);
    });

    prevItemBtn?.addEventListener('click', () => {
      if (activeIndex > 0) {
        activeIndex -= 1;
        renderQueueList();
        renderActiveItem();
        setStatus(decisionStatusEl, '', '');
      }
    });
    nextItemBtn?.addEventListener('click', () => {
      if (activeIndex >= 0 && activeIndex + 1 < queueItems.length) {
        activeIndex += 1;
        renderQueueList();
        renderActiveItem();
        setStatus(decisionStatusEl, '', '');
      }
    });

    RUBRIC_KEYS.forEach(k => {
      rubricCheckboxes[k]?.addEventListener('change', syncCheckCardsVisual);
    });

    checkAllBtn?.addEventListener('click', () => {
      const allOn = RUBRIC_KEYS.every(k => rubricCheckboxes[k]?.checked);
      RUBRIC_KEYS.forEach(k => {
        if (rubricCheckboxes[k]) rubricCheckboxes[k].checked = !allOn;
      });
      syncCheckCardsVisual();
    });

    noteInputEl?.addEventListener('input', syncNoteCounter);
    approveBtn?.addEventListener('click', () => submitDecision('approved'));
    revisionBtn?.addEventListener('click', () => submitDecision('needs_revision'));
    rejectBtn?.addEventListener('click', () => submitDecision('rejected'));

    exportJsonBtn?.addEventListener('click', handleExportJson);
    exportCsvBtn?.addEventListener('click', handleExportCsv);
    printCertBtn?.addEventListener('click', handlePrintCertificate);
  }

  // ---------- Bootstrap ----------
  async function init() {
    mountV8Enhancements();
    bindEvents();
    const savedSpec = readSavedSpecialty();
    if (specialtyInputEl && savedSpec) specialtyInputEl.value = savedSpec;

    // Run public always-200 calls in parallel (zero 4xx on guest loads)
    const [summary, sess] = await Promise.all([refreshSummary(), checkSession()]);

    if (sess && sess.signedIn) {
      isSignedIn = true;
      reviewer = {
        teacherId: sess.teacherId || '',
        name: sess.name || '',
        email: '',
      };
      updateReviewerHeader();
      if (guestGateEl) guestGateEl.hidden = true;
      if (workbenchEl) workbenchEl.hidden = false;
      if (summary) renderSummary(summary);
      syncModelSelectOptions();

      // Apply any URL-seeded model selection after cascading options
      const initModel = appEl?.dataset.initModel || '';
      if (initModel && modelSelect && Array.from(modelSelect.options).some(o => o.value === initModel)) {
        modelSelect.value = initModel;
      }

      await fetchCsrf();
      await loadQueue(0);
    } else {
      isSignedIn = false;
      if (guestGateEl) guestGateEl.hidden = false;
      if (workbenchEl) workbenchEl.hidden = true;
    }
  }

  init();
})();
