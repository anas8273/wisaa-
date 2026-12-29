// Wisa'a (وِساع) ZipGrade-Grade OMR Live Camera Viewfinder, Tap-to-Resolve Ambiguity Strip & Session Batch Queue.
// Served from /assets/wisaa-visuals/wisaa-omr-studio.js (0 B in worker.js).
// Strict CSP 'self': pure createElement / createElementNS / textContent — zero innerHTML.
(function () {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  const BATCH_KEY = 'wisaa_omr_batch_v1';
  const BUBBLE_CHOICES = ['أ', 'ب', 'ج', 'د', 'فارغ'];
  const ISSUE_AR = {
    blank_bubble: 'خانة فارغة',
    multiple_marks: 'تظليل متعدد',
    low_confidence: 'تظليل ضعيف',
    student_number_unclear: 'رقم الطالب غير واضح',
    invalid_written_mark: 'درجة كتابية خارج النطاق',
  };

  function arNum(val) {
    if (val === null || val === undefined || val === '') return '—';
    return String(val).replace(/\d/g, d => AR_DIGITS[Number(d)]);
  }

  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'href') node.setAttribute('href', /^\/(?!\/)/.test(String(v)) ? String(v) : '#');
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : String(v));
    }
    for (const c of children.flat()) {
      if (c !== null && c !== undefined && c !== false) {
        node.append(c instanceof Node ? c : document.createTextNode(String(c)));
      }
    }
    return node;
  }

  function svgEl(tag, attrs, ...children) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      node.setAttribute(k, String(v));
    }
    for (const c of children.flat()) {
      if (c !== null && c !== undefined && c !== false) {
        node.append(c instanceof Node ? c : document.createTextNode(String(c)));
      }
    }
    return node;
  }

  let activeBatchToast = null;
  let lastBatchToastAt = 0;
  let lastBatchToastMsg = '';

  function toast(msg, tone = 'info', opts = {}) {
    if (window.WisaaUI && typeof window.WisaaUI.toast === 'function') {
      return window.WisaaUI.toast(msg, tone, opts);
    }
    return null;
  }

  function batchToast(msg, tone = 'ok') {
    const now = Date.now();
    if (msg === lastBatchToastMsg && now - lastBatchToastAt < 450) return;
    lastBatchToastAt = now;
    lastBatchToastMsg = msg;
    try { activeBatchToast?.dismiss?.(); } catch {}
    activeBatchToast = toast(msg, tone, { duration: 2600 });
  }

  async function confirmAction(msg, title = 'تأكيد') {
    if (window.WisaaUI && typeof window.WisaaUI.confirm === 'function') {
      return Boolean(await window.WisaaUI.confirm(msg, { title }));
    }
    return true;
  }

  async function copyToClipboard(text, okMsg) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        toast(okMsg, 'ok');
        return true;
      }
    } catch {}
    try {
      const ta = el('textarea', { class: 'wisaa-sr-only', 'aria-hidden': 'true', tabindex: '-1' });
      ta.value = text;
      document.body.append(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) {
        toast(okMsg, 'ok');
        return true;
      }
    } catch {}
    toast('تعذّر النسخ التلقائي؛ حاول مرة أخرى.', 'warn');
    return false;
  }

  function toTarget(c) {
    return typeof c === 'string' ? document.getElementById(c) : c;
  }

  // ---------- Session Batch Queue ----------
  let memBatch = null;
  let batchMount = null;
  let storedBatch = true;
  const capacity = 120;
  window.addEventListener('wisaa:identity-cleared', () => {
    memBatch = [];
    batchMount?.replaceChildren();
  });

  function readBatch() {
    if (memBatch) return memBatch;
    try {
      const raw = JSON.parse(sessionStorage.getItem(BATCH_KEY) || '[]');
      memBatch = Array.isArray(raw) ? raw : [];
    } catch {
      memBatch = [];
    }
    return memBatch;
  }

  function writeBatch(list) {
    memBatch = Array.isArray(list) ? list.slice() : [];
    try {
      sessionStorage.setItem(BATCH_KEY, JSON.stringify(memBatch));
      storedBatch = true;
    } catch { storedBatch = false; }
    window.dispatchEvent(new Event('wisaa:omr-updated'));
    const target = batchMount || document.getElementById('omr-batch-box');
    if (target) renderBatchQueue(target);
  }

  function addSheetToBatch(entry) {
    const list = [...readBatch()];
    const id = entry.id || ('sheet_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6));
    const possible = Math.max(1, Number(entry.possible) || 1);
    const earned = Math.max(0, Number(entry.earned) || 0);
    const percent = Math.round((earned / possible) * 1000) / 10;
    const rec = {
      id,
      fingerprint: entry.fingerprint || '',
      resumeId: entry.resumeId || '',
      studentLabel: String(entry.studentLabel || '').trim() || ('طالب ' + (list.length + 1)),
      formCode: entry.formCode || 'أ',
      earned,
      possible,
      percent,
      resolvedCount: Number(entry.resolvedCount) || 0,
      at: Date.now(),
    };
    const existingIdx = rec.fingerprint ? list.findIndex(x => x.fingerprint && x.fingerprint === rec.fingerprint) : -1;
    if (existingIdx >= 0) {
      list[existingIdx] = { ...list[existingIdx], ...rec, id: list[existingIdx].id };
    } else {
      if (list.length >= capacity) {
        batchToast('بلغت الدفعة ١٢٠ ورقة. صدّرها وابدأ دفعة جديدة. لم تُحذف أوراق سابقة.', 'warn');
        return null;
      }
      list.push(rec);
    }
    writeBatch(list);
    batchToast(existingIdx >= 0
      ? 'حُدّثت درجة الورقة في دفعة الفصل (' + arNum(list.length) + ' ورقة).'
      : 'أُضيفت الورقة إلى دفعة الفصل (' + arNum(list.length) + ' ورقة).', 'ok');
    return rec;
  }

  function csvCell(v) {
    let s = String(v ?? '');
    if (/^[\t\r\n]|^\s*[=+\-@]/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function exportBatchCsv() {
    const list = readBatch();
    if (!list.length) return;
    const header = ['م', 'اسم الطالب', 'النموذج', 'الدرجة', 'العظمى', 'النسبة المئوية'];
    const rows = list.map((it, idx) => [
      idx + 1,
      it.studentLabel,
      it.formCode,
      it.earned,
      it.possible,
      it.percent + '%',
    ]);
    const csv = '\uFEFF' + [header, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = el('a', { download: 'wisaa-omr-batch-' + new Date().toISOString().slice(0, 10) + '.csv' });
    a.setAttribute('href', url);
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast('تم تصدير ملف CSV لدفعة الفصل (' + arNum(list.length) + ' ورقة).', 'ok');
  }

  async function copyBatchForAnalytics() {
    const list = readBatch();
    if (!list.length) return;
    const lines = ['م\tاسم الطالب\tالدرجة'];
    list.forEach((it, idx) => {
      lines.push((idx + 1) + '\t' + it.studentLabel.replace(/[\t\r\n]+/g, ' ') + '\t' + it.earned);
    });
    await copyToClipboard(lines.join('\n'), 'نُسخت درجات الدفعة بصيغة جاهزة للصق في صفحة التحليل.');
  }

  function renderBatchQueue(container) {
    const host = toTarget(container);
    if (!host) return null;
    batchMount = host;
    const list = readBatch();
    if (!list.length) {
      host.replaceChildren();
      return null;
    }

    const avgPct = Math.round((list.reduce((s, x) => s + Number(x.percent || 0), 0) / list.length) * 10) / 10;
    const maxPct = Math.max(...list.map(x => Number(x.percent || 0)));
    const minPct = Math.min(...list.map(x => Number(x.percent || 0)));
    const masteryCount = list.filter(x => Number(x.percent || 0) >= 85).length;
    const supportCount = list.filter(x => Number(x.percent || 0) < 60).length;

    const card = el('section', { class: 'womr-batch-card', 'aria-label': 'دفعة تصحيح الفصل الحالية' },
      el('div', { class: 'womr-batch-head' },
        el('div', {},
          el('h3', {}, 'دفعة الفصل الحالية (' + arNum(list.length) + ' ورقة)'),
          el('p', { class: 'wisaa-muted' }, 'المتوسط الجاري: ' + arNum(avgPct) + '٪ · الأعلى: ' + arNum(maxPct) + '٪ · الأدنى: ' + arNum(minPct) + '٪')
        ),
        el('div', { class: 'wisaa-chips-row' },
          el('span', { class: 'wisaa-badge wisaa-badge--emerald' }, 'متفوقون: ' + arNum(masteryCount)),
          el('span', { class: 'wisaa-badge wisaa-badge--amber' }, 'دعم علاجي: ' + arNum(supportCount))
        )
      ),
      el('div', { class: 'wisaa-table-wrap' },
        el('table', { class: 'wisaa-table' },
          el('thead', {},
            el('tr', {},
              el('th', {}, '#'),
              el('th', {}, 'اسم الطالب / الرقم'),
              el('th', {}, 'النموذج'),
              el('th', {}, 'الدرجة'),
              el('th', {}, 'النسبة'),
              el('th', {}, 'إجراء')
            )
          ),
          el('tbody', {},
            list.map((it, idx) => {
              const nameInp = el('input', {
                type: 'text',
                class: 'wisaa-input womr-batch-name',
                value: it.studentLabel,
                'aria-label': 'اسم الطالب للصف ' + (idx + 1),
                onchange: e => {
                  const next = readBatch().map(row => row.id === it.id ? { ...row, studentLabel: e.target.value.trim() || row.studentLabel } : row);
                  writeBatch(next);
                },
              });
              const tone = it.percent >= 85 ? 'wisaa-badge--emerald' : (it.percent < 60 ? 'wisaa-badge--amber' : 'wisaa-badge--teal');
              return el('tr', {},
                el('td', {}, arNum(idx + 1)),
                el('td', {}, nameInp),
                el('td', {}, el('span', { class: 'wisaa-badge' }, 'نموذج ' + it.formCode)),
                el('td', {}, el('bdi', {dir:'ltr'}, arNum(it.earned) + ' / ' + arNum(it.possible))),
                el('td', {}, el('span', { class: 'wisaa-badge ' + tone }, arNum(it.percent) + '٪')),
                el('td', {},
                  el('button', {
                    type: 'button',
                    class: 'wisaa-link-btn',
                    onclick: () => writeBatch(readBatch().filter(row => row.id !== it.id)),
                  }, 'حذف')
                )
              );
            })
          )
        )
      ),
      el('div', { class: 'wisaa-actions-row wisaa-mt' },
        el('button', { type: 'button', class: 'wisaa-btn wisaa-btn-primary', onclick: exportBatchCsv }, 'تصدير CSV (Excel)'),
        el('button', { type: 'button', class: 'wisaa-btn wisaa-btn-secondary', onclick: copyBatchForAnalytics }, 'نسخ للتحليل'),
        el('a', { class: 'wisaa-btn wisaa-btn-ghost', href: '/wisaa/analytics' }, 'فتح صفحة التحليل ←'),
        el('button', {
          type: 'button',
          class: 'wisaa-btn wisaa-btn-ghost',
          onclick: async () => {
            const ok = await confirmAction('مسح جميع أوراق دفعة الفصل الحالية من هذه الجلسة؟', 'مسح الدفعة');
            if (ok) {
              window.dispatchEvent(new Event('wisaa:omr-clear'));
              writeBatch([]);
              batchToast('تم مسح دفعة الجلسة.', 'info');
            }
          },
        }, 'مسح الدفعة')
      )
    );

    host.replaceChildren(card);
    return card;
  }

  // ---------- Live Camera Viewfinder Modal ----------
  function buildReticleSvg() {
    const svg = svgEl('svg', {
      viewBox: '0 0 360 480',
      class: 'womr-reticle',
      'aria-hidden': 'true',
      preserveAspectRatio: 'none',
    });
    const corners = [
      'M 22 68 L 22 22 L 68 22',
      'M 292 22 L 338 22 L 338 68',
      'M 22 412 L 22 458 L 68 458',
      'M 292 458 L 338 458 L 338 412',
    ];
    svg.append(svgEl('rect', {
      x: '22', y: '22', width: '316', height: '436', rx: '12',
      fill: 'none', stroke: 'rgba(29,78,216,0.48)', 'stroke-width': '1.5', 'stroke-dasharray': '8 6',
    }));
    corners.forEach((d, idx) => {
      svg.append(svgEl('path', {
        d,
        fill: 'none',
        stroke: idx % 2 === 0 ? '#1D4ED8' : '#34D399',
        'stroke-width': '5',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
      }));
    });
    svg.append(svgEl('line', {
      x1: '36', y1: '240', x2: '324', y2: '240',
      stroke: 'rgba(52,211,153,0.62)', 'stroke-width': '1.5', 'stroke-dasharray': '6 6',
    }));
    return svg;
  }

  async function openCameraModal({ onCapture, fallbackFileInputId = 'omr-file', returnFocusEl = null } = {}) {
    const prevFocus = returnFocusEl || document.activeElement;
    let stream = null;
    let closed = false;

    const statusEl = el('p', { class: 'wisaa-muted womr-cam-status', 'aria-live': 'polite' }, 'جارٍ تشغيل الكاميرا الخلفية…');
    const video = el('video', { class: 'womr-cam-video', playsinline: true, autoplay: true, muted: true });
    const stage = el('div', { class: 'womr-cam-stage' }, video, buildReticleSvg());
    const captureBtn = el('button', { type: 'button', class: 'wisaa-btn wisaa-btn-primary', disabled: true }, 'التقاط الصورة وقراءة الورقة');
    const fallbackBtn = el('button', {
      type: 'button',
      class: 'wisaa-btn wisaa-btn-secondary',
      onclick: () => {
        close();
        const fileInp = document.getElementById(fallbackFileInputId);
        if (fileInp) fileInp.click();
      },
    }, 'رفع صورة من الجهاز بدلاً من الكاميرا');
    const closeBtn = el('button', { type: 'button', class: 'wisaa-btn wisaa-btn-ghost', 'aria-label': 'إغلاق الكاميرا' }, 'إغلاق');

    const modal = el('div', { class: 'womr-cam-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'تصوير ورقة الإجابة بالكاميرا' },
      el('div', { class: 'womr-cam-panel' },
        el('div', { class: 'womr-cam-head' },
          el('strong', {}, 'تصوير مباشر لورقة الإجابة (OMR)'),
          closeBtn
        ),
        statusEl,
        stage,
        el('div', { class: 'wisaa-actions-row womr-cam-actions' }, captureBtn, fallbackBtn)
      )
    );

    function stopStream() {
      if (!stream) return;
      try {
        stream.getTracks().forEach(t => t.stop());
      } catch {}
      stream = null;
    }

    function onKey(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    }

    function close() {
      if (closed) return;
      closed = true;
      stopStream();
      document.removeEventListener('keydown', onKey);
      modal.remove();
      if (prevFocus && typeof prevFocus.focus === 'function') prevFocus.focus();
    }

    closeBtn.addEventListener('click', close);
    modal.addEventListener('click', e => { if (e.target === modal) close(); });
    document.addEventListener('keydown', onKey);

    captureBtn.addEventListener('click', async () => {
      if (!video.videoWidth || !video.videoHeight) return;
      captureBtn.disabled = true;
      statusEl.textContent = 'جارٍ التقاط الإطار وتجهيزه للقراءة…';
      try {
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise((res, rej) => canvas.toBlob(b => (b ? res(b) : rej(new Error('capture_failed'))), 'image/png'));
        close();
        if (typeof onCapture === 'function') onCapture(blob);
      } catch {
        statusEl.textContent = 'تعذّر التقاط الصورة؛ يمكنك رفع صورة من الجهاز.';
        captureBtn.disabled = false;
      }
    });

    document.body.append(modal);
    closeBtn.focus();

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      stage.hidden = true;
      statusEl.textContent = 'المتصفح أو الجهاز لا يدعم الكاميرا المباشرة في هذا الوضع. يمكنك اختيار صورة الورقة مباشرة من جهازك.';
      return;
    }

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      if (closed) {
        stopStream();
        return;
      }
      video.srcObject = stream;
      await video.play().catch(() => {});
      captureBtn.disabled = false;
      statusEl.textContent = 'ضع علامات الزوايا الأربع داخل إطار الزمرد الأخضر بثبات ثم اضغط التقاط.';
    } catch {
      stage.hidden = true;
      statusEl.textContent = 'تعذّر الوصول إلى الكاميرا (لم يُمنح الإذن أو لا توجد كاميرا متصلة). استخدم رفع الصورة من الجهاز أدناه.';
    }
  }

  // ---------- Tap-to-Resolve Ambiguity Strip ----------
  function renderAmbiguityResolver(container, scanData, answerKeyLetters = [], opts = {}) {
    const host = toTarget(container);
    if (!host) return null;

    const g = scanData && scanData.graded ? scanData.graded : null;
    if (!g || g.blockedReason) {
      host.replaceChildren();
      return null;
    }

    const needsReview = Array.isArray(g.needsReview) ? g.needsReview : [];
    const slotIssues = needsReview.filter(x => Number.isFinite(Number(x.slot)));
    const otherIssues = needsReview.filter(x => !Number.isFinite(Number(x.slot)));
    const gradedSlots = Array.isArray(g.gradedSlots) ? g.gradedSlots : [];

    const slotMetaBySlot = new Map(gradedSlots.map(s => [Number(s.slot), s]));
    const baseEarned = Number(g.objectiveEarned || 0) + Number(g.writtenEarned || 0);
    const totalPossible = Math.max(1, Number(g.totalPossible || g.objectivePossible || answerKeyLetters.length || 1));
    const resolutions = new Map();

    const defaultLabel = String(g.studentId || scanData?.read?.studentId || '').trim() || ('طالب ' + (readBatch().length + 1));
    const studentInp = el('input', {
      type: 'text',
      class: 'wisaa-input',
      value: defaultLabel,
      placeholder: 'اسم الطالب أو رقمه لدفعة الفصل',
      'aria-label': 'اسم الطالب أو رقمه',
    });

    const scoreSummaryEl = el('div', { class: 'womr-resolve-summary', 'aria-live': 'polite' });
    const addBatchBtn = el('button', {
      type: 'button',
      class: 'wisaa-btn wisaa-btn-primary',
    }, 'إضافة الورقة إلى دفعة الفصل');

    function computeState() {
      let extraEarned = 0;
      for (const [slot, choice] of resolutions.entries()) {
        const expected = String(answerKeyLetters[slot - 1] || '').trim();
        const pts = Number(slotMetaBySlot.get(slot)?.maxPoints ?? 1);
        if (choice && choice !== 'فارغ' && expected && choice === expected) {
          extraEarned += pts;
        }
      }
      const earned = Math.round((baseEarned + extraEarned) * 100) / 100;
      const pct = Math.round((earned / totalPossible) * 1000) / 10;
      const resolvedCount = resolutions.size;
      const remaining = Math.max(0, slotIssues.length - resolvedCount);
      return { earned, possible: totalPossible, percent: pct, resolvedCount, totalIssues: slotIssues.length, remaining };
    }

    function updateSummary() {
      const st = computeState();
      const tone = st.remaining === 0 ? 'wisaa-badge--emerald' : 'wisaa-badge--amber';
      const statusTxt = st.totalIssues === 0
        ? 'قراءة نظيفة دون التباس'
        : (st.remaining === 0
          ? 'تم حسم جميع المواضع (' + arNum(st.resolvedCount) + ' / ' + arNum(st.totalIssues) + ')'
          : 'تم حسم ' + arNum(st.resolvedCount) + ' من ' + arNum(st.totalIssues) + ' مواضع ملتبسة');

      scoreSummaryEl.replaceChildren(
        el('div', { class: 'womr-score-live' },
          el('strong', {}, 'الدرجة المباشرة: ' + arNum(st.earned) + ' / ' + arNum(st.possible) + ' (' + arNum(st.percent) + '٪)'),
          el('span', { class: 'wisaa-badge ' + tone }, statusTxt)
        )
      );
      if (typeof opts.onResolveUpdate === 'function') opts.onResolveUpdate(st);
    }

    const rowsWrap = slotIssues.length
      ? el('div', { class: 'womr-resolve-list' },
          slotIssues.map(issue => {
            const slot = Number(issue.slot);
            const expected = String(answerKeyLetters[slot - 1] || '').trim();
            const issueLabel = ISSUE_AR[issue.issue] || 'يحتاج مراجعة';
            const rowEl = el('div', { class: 'womr-resolve-row', 'data-slot': String(slot) });
            const pills = BUBBLE_CHOICES.map(ch => {
              const btn = el('button', {
                type: 'button',
                class: 'womr-bub-btn' + (ch === 'فارغ' ? ' womr-bub-btn--blank' : ''),
                'aria-pressed': 'false',
                onclick: () => {
                  resolutions.set(slot, ch);
                  pills.forEach(p => {
                    const active = p === btn;
                    p.classList.toggle('is-selected', active);
                    p.setAttribute('aria-pressed', String(active));
                  });
                  rowEl.classList.add('is-resolved');
                  updateSummary();
                },
              }, ch);
              return btn;
            });

            rowEl.append(
              el('div', { class: 'womr-resolve-info' },
                el('strong', {}, 'سؤال ' + arNum(slot)),
                el('span', { class: 'wisaa-badge wisaa-badge--amber' }, issueLabel),
                expected ? el('small', { class: 'wisaa-muted' }, 'المفتاح: ' + expected) : null
              ),
              el('div', { class: 'womr-resolve-pills', role: 'group', 'aria-label': 'اختيار إجابة السؤال ' + slot }, pills)
            );
            return rowEl;
          })
        )
      : null;

    addBatchBtn.addEventListener('click', () => {
      const st = computeState();
      addSheetToBatch({
        fingerprint: g.fingerprint || scanData.fingerprint || scanData.pageHash || '',
        resumeId: scanData.resumeId,
        studentLabel: studentInp.value,
        formCode: opts.formCode || 'أ',
        earned: st.earned,
        possible: st.possible,
        resolvedCount: st.resolvedCount,
      });
    });

    updateSummary();

    const wrap = el('section', { class: 'wisaa-subcard womr-resolve-panel', 'aria-label': 'حسم المواضع الملتبسة وإضافة الورقة للدفعة' },
      el('div', { class: 'womr-resolve-top' },
        el('h3', {}, slotIssues.length ? 'حسم سريع للمواضع الملتبسة بنقرة واحدة' : 'تأكيد وإضافة الورقة إلى دفعة الفصل'),
        scoreSummaryEl
      ),
      rowsWrap,
      otherIssues.length
        ? el('ul', { class: 'wisaa-list-compact' }, otherIssues.map(x => el('li', {}, (ISSUE_AR[x.issue] ? ISSUE_AR[x.issue] + ': ' : '') + (x.messageAr || ''))))
        : null,
      el('div', { class: 'wisaa-form-grid wisaa-mt' },
        el('label', {}, 'اسم الطالب أو رقمه في دفعة الفصل', studentInp),
        el('div', { class: 'wisaa-actions-row' }, addBatchBtn)
      )
    );

    host.replaceChildren(wrap);
    return wrap;
  }

  window.WisaaOmrStudio = Object.freeze({
    openCameraModal,
    batchProgress: () => ({storedBatch, capacity, count: readBatch().length, ids: readBatch().map(row => row.resumeId).filter(Boolean)}),
    renderAmbiguityResolver,
    renderBatchQueue,
    addSheetToBatch,
    exportBatchCsv,
    copyBatchForAnalytics,
  });

  function autoHydrateBatch() {
    const box = document.getElementById('omr-batch-box');
    if (box) renderBatchQueue(box);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoHydrateBatch, { once: true });
  } else {
    autoHydrateBatch();
  }
})();
