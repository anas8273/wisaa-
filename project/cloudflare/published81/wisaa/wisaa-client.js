// Wisa'a client. All dynamic content is built with DOM nodes + textContent (no innerHTML with data).
(function () {
  'use strict';
  const doc = document.documentElement;
  const $ = id => document.getElementById(id);
  const page = document.body.dataset.wisaaPage || '';

  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'href') el.setAttribute('href', safeHref(v));
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    return el;
  }
  function safeHref(v) { const s = String(v || ''); return /^\/(?!\/)/.test(s) || /^blob:/.test(s) ? s : '#'; }
  function show(target, ...nodes) { const el = typeof target === 'string' ? $(target) : target; if (!el) return; el.replaceChildren(...nodes.flat().filter(Boolean)); }
  function alertBox(text, kind = 'warn') { return h('div', {class: kind === 'ok' ? 'wisaa-alert-ok' : 'wisaa-alert-warn', role: kind === 'ok' ? 'status' : 'alert'}, text); }
  function busy(btn, on) { if (!btn) return; btn.disabled = on; btn.setAttribute('aria-busy', on ? 'true' : 'false'); }
  const arNum = v => (v === null || v === undefined || v === '' ? '—' : String(v).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]));
  const bdiCode = (code, cls = '') => h('bdi', {dir: 'ltr', class: cls || undefined}, String(code ?? ''));
  const SCHOOL_LABEL = m => (((m?.schoolName || m?.school_name || '').trim() || 'مساحة مدرسة') + ' (' + (m?.role === 'director' ? 'مدير' : 'معلم') + ')');
  const RECORD_TYPE_AR = {performance_evidence: 'شاهد أداء وظيفي', lesson_prep: 'تحضير درس', followup: 'متابعة يومية', attendance: 'كشف حضور', behavior_incident: 'ملاحظة سلوكية', behavior_referral: 'إحالة سلوكية'};
  const VISIBILITY_AR = {private: 'خاص بي', school: 'المدرسة', community: 'المجتمع'};
  const REVIEW_STATUS_AR = {draft: 'مسودة', pending_review: 'بانتظار المراجعة', pending: 'قيد المراجعة', published: 'منشور', approved: 'معتمد', reviewed: 'مُراجَع', flagged: 'مبلّغ عنه', deprecated: 'موقوف', rejected: 'مرفوض', draft_needs_sme: 'بانتظار التحكيم'};
  const SCHOOL_EVENT_AR = {term_rollover: 'أرشفة نهاية الفصل', term_rollover_restore: 'استرجاع حالة الفصل قبل الأرشفة', director_handover: 'تسليم إدارة المدرسة', member_revoked: 'إلغاء عضوية معلم'};
  const FAMILY_STATE_AR = {pending: 'بانتظار التفعيل', linked: 'مرتبط ونشط', claimed: 'مرتبط ونشط', expired: 'منتهي الصلاحية', revoked: 'ملغى'};
  const ASSESSMENT_STATUS_AR = {draft: 'مسودة', assigned: 'مُتاح للطلاب', closed: 'مغلق', archived: 'مؤرشف'};
  const QTYPE_AR = {
    mcq: 'اختيار من متعدد', true_false: 'صواب وخطأ', fill_blank: 'أكمل الفراغ', matching: 'التوصيل', classification: 'التصنيف',
    word_order: 'ترتيب الكلمات', reading_comprehension: 'الفهم القرائي', listening: 'الاستماع', essay: 'مقالي', guided_writing: 'تعبير موجّه',
    branching_story: 'قصة متفرعة', word_image_match: 'ربط كلمة بصورة', image_completion: 'إكمال بصورة', missing_letter: 'الحرف الناقص',
    image_labeling: 'تسمية الصورة', counting: 'العدّ', color_quantity: 'تلوين مقدار', image_sequence: 'تسلسل مصور', letter_tracing: 'تتبع الحروف',
    harakat_practice: 'التدريب على الحركات', sentence_order: 'ترتيب الجمل', rewrite: 'إعادة الكتابة', multi_select: 'متعدد الإجابات',
    numeric: 'إجابة عددية', short_answer: 'إجابة قصيرة',
  };
  const uiToast = (msg, tone = 'info') => { try { window.WisaaUI?.toast?.(msg, tone); } catch {} };
  function fallbackDialog(kind, message, defaultValue = '', title = '') {
    return new Promise(resolve => {
      const opener = document.activeElement;
      const dlg = h('dialog', {class: 'wui-modal', 'aria-label': title || 'تأكيد'});
      const inp = kind === 'prompt' ? h('input', {class: 'wisaa-input', value: String(defaultValue || '')}) : null;
      const done = val => {
        try { dlg.close(); } catch {}
        dlg.remove();
        if (opener && opener.isConnected && typeof opener.focus === 'function') { try { opener.focus(); } catch {} }
        resolve(val);
      };
      dlg.append(
        title ? h('h3', {}, title) : null,
        h('p', {}, message),
        inp,
        h('div', {class: 'wisaa-actions-row wisaa-mt'},
          h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-primary', onclick: () => done(kind === 'prompt' ? inp.value : true)}, 'موافق'),
          kind !== 'alert' ? h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: () => done(kind === 'prompt' ? null : false)}, 'إلغاء') : null)
      );
      dlg.addEventListener('cancel', e => { e.preventDefault(); done(kind === 'prompt' ? null : false); });
      document.body.append(dlg);
      if (typeof dlg.showModal === 'function') dlg.showModal();
      (inp || dlg.querySelector('button'))?.focus();
    });
  }
  const uiAlert = (msg, opts = {}) => (window.WisaaUI?.alert ? window.WisaaUI.alert(msg, opts) : fallbackDialog('alert', msg, '', opts.title || 'تنبيه'));
  const uiConfirm = (msg, opts = {}) => (window.WisaaUI?.confirm ? window.WisaaUI.confirm(msg, opts) : fallbackDialog('confirm', msg, '', opts.title || 'تأكيد'));
  const uiPrompt = (msg, defVal = '', opts = {}) => (window.WisaaUI?.prompt ? window.WisaaUI.prompt(msg, {defaultValue: defVal, ...opts}) : fallbackDialog('prompt', msg, defVal, opts.title || 'إدخال'));
  async function copyText(text, okMsg = 'تم النسخ إلى الحافظة.') {
    const val = String(text ?? '');
    try {
      if (window.isSecureContext && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(val);
        uiToast(okMsg, 'ok');
        return true;
      }
    } catch {}
    try {
      const ta = h('textarea', {
        readonly: true,
        'aria-hidden': 'true',
        tabindex: '-1',
        style: 'position:fixed;top:0;left:0;width:2px;height:2px;opacity:0;font-size:16px;',
      });
      ta.value = val;
      document.body.append(ta);
      ta.focus({preventScroll: true});
      ta.select();
      try { ta.setSelectionRange(0, val.length); } catch {}
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) { uiToast(okMsg, 'ok'); return true; }
    } catch {}
    uiToast('تعذّر النسخ التلقائي على هذا الجهاز؛ انسخ النص يدويًا من النافذة.', 'warn');
    try { await fallbackDialog('prompt', 'اضغط مطولًا للنسخ اليدوي:', val, 'نسخ يدوي'); } catch {}
    return false;
  }

  // Stage 6 SHARE-01/02: Shared QR & student-link privacy/origin validator (exposed on window.WisaaShareGuard)
  const QR_FORBIDDEN_RE = /(?:^|[?&#/])(answerkey|answer_key|correctoption|correct_option|correctindex|withkey|with_key|keyonly|key_only|teacherkey|teacher_key|showkey|show_key|includekey|include_key|modelanswer|model_answer|solution|rubric|email|phone|mobile|nationalid|national_id|studentname|student_name|studentid|student_id|csrf|session|secret|password|token|key|part=key)(?:[=&/]|$)/i;
  const LOCAL_HOST_RE = /^(?:localhost|.*\.localhost|0\.0\.0\.0|127\.\d{1,3}\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|169\.254\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|.*\.local|.*\.internal|.*\.test)$/i;
  const TEACHER_PATH_RE = /^\/(?:wisaa\/(?:studio|admin|reports|grading|school|tools|analytics)|api\/wisaa\/(?:assessments\/[^/]+\/(?:submissions|rekey|variant-pack)|reports|forms))/i;

  function safeDecodeSharePart(v) {
    let out = String(v ?? '');
    for (let i = 0; i < 2; i++) {
      try {
        const dec = decodeURIComponent(out);
        if (dec === out) break;
        out = dec;
      } catch { break; }
    }
    return out;
  }

  function isPrivateOrLocalHostname(rawHost) {
    const host = String(rawHost || '').trim().toLowerCase();
    if (!host) return true;
    if (LOCAL_HOST_RE.test(host)) return true;
    const h = host.replace(/^\[|\]$/g, '');
    if (h === '::1' || h === '::' || /^(?:0+:){1,7}0*1?$/.test(h)) return true;
    if (/^fe[89ab][0-9a-f]:/.test(h) || /^f[cd][0-9a-f]{2}:/.test(h)) return true;
    if (h.startsWith('::ffff:')) {
      const tail = h.slice(7);
      if (LOCAL_HOST_RE.test(tail)) return true;
      const hexPair = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(tail);
      if (hexPair) {
        const hi = parseInt(hexPair[1], 16);
        const a = (hi >>> 8) & 0xff, b = hi & 0xff;
        if (a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return true;
      }
    }
    return false;
  }

  function isLocalOrUnreachableOrigin(rawUrl) {
    try {
      const u = new URL(String(rawUrl || ''), location.origin);
      return isPrivateOrLocalHostname(u.hostname) || u.protocol !== 'https:';
    } catch { return true; }
  }
  function assertZeroKeysOrPiiInQr(rawUrl) {
    const s = String(rawUrl ?? '').trim();
    if (!s || s.length > 2000 || /^\s*(?:javascript|data|vbscript|file|blob):/i.test(s)) return {ok: false, code: 'invalid_url'};
    if (QR_FORBIDDEN_RE.test(s) || QR_FORBIDDEN_RE.test(safeDecodeSharePart(s))) return {ok: false, code: 'forbidden_key_or_pii_in_qr'};
    try {
      const u = new URL(s, location.origin);
      if (u.username || u.password) return {ok: false, code: 'forbidden_key_or_pii_in_qr'};
      const decHash = safeDecodeSharePart(u.hash || '');
      if (decHash && (QR_FORBIDDEN_RE.test(decHash) || /@/.test(decHash))) return {ok: false, code: 'forbidden_key_or_pii_in_qr'};
      for (const [k, v] of u.searchParams.entries()) {
        const dk = safeDecodeSharePart(k), dv = safeDecodeSharePart(v);
        if (QR_FORBIDDEN_RE.test(dk + '=' + dv) || /@/.test(dv)) return {ok: false, code: 'forbidden_key_or_pii_in_qr'};
      }
      return {ok: true, url: u.toString(), parsed: u};
    } catch { return {ok: false, code: 'invalid_url'}; }
  }
  function validateShareUrlForStudents(rawUrl, opts = {}) {
    const audience = opts.audience || 'student';
    const requireSavedCode = opts.requireSavedCode !== false;
    const savedStatus = opts.savedStatus ?? 'assigned';
    const sec = assertZeroKeysOrPiiInQr(rawUrl);
    if (!sec.ok) {
      return {allowed: false, code: sec.code, isLocalPreview: false, messageAr: 'مُنع إنشاء QR أو رابط يحتوي على مفاتيح إجابة أو بيانات شخصية.'};
    }
    const u = sec.parsed;
    if ((audience === 'student' || audience === 'colleague') && TEACHER_PATH_RE.test(u.pathname)) {
      return {allowed: false, code: 'teacher_link_in_student_channel', isLocalPreview: false, messageAr: 'رابط المعلم مفصول تمامًا ولا يُشارك عبر قناة الطالب أو الزميل.'};
    }
    if (audience === 'student') {
      if (opts.saved === false || (savedStatus && savedStatus !== 'assigned')) {
        return {allowed: false, code: 'unsaved_exam_blocked', isLocalPreview: false, messageAr: 'احفظ نسخة اختبار صالحة ومسندة أولًا قبل إظهار رمز QR أو رابط الطالب.'};
      }
      if (opts.revokedAt && Number(opts.revokedAt) > 0 && Date.now() >= Number(opts.revokedAt)) {
        return {allowed: false, code: 'share_link_revoked', isLocalPreview: false, messageAr: 'أُلغي رابط هذا الاختبار ولم يعد متاحًا للمشاركة.'};
      }
      if (opts.expiresAt && Number(opts.expiresAt) > 0 && Date.now() > Number(opts.expiresAt)) {
        return {allowed: false, code: 'share_link_expired', isLocalPreview: false, messageAr: 'انتهت صلاحية رابط هذا الاختبار.'};
      }
      const isExamPath = /^\/wisaa\/exam\/?$/i.test(u.pathname);
      const code = (u.searchParams.get('code') || '').trim();
      if (isExamPath && requireSavedCode && !/^[A-Za-z0-9]{6,16}$/.test(code)) {
        return {allowed: false, code: 'missing_saved_share_code', isLocalPreview: false, messageAr: 'لا يوجد رمز اختبار محفوظ صالح؛ احفظ الاختبار أولًا قبل إظهار QR.'};
      }
      if (!isExamPath && !/^\/wisaa\/live\/join\/?$/i.test(u.pathname)) {
        return {allowed: false, code: 'invalid_student_destination', isLocalPreview: false, messageAr: 'رابط الطالب محصور بمسار الاختبار أو الانضمام الحي فقط.'};
      }
    } else if (audience === 'colleague') {
      if (/^\/wisaa\/exam(?:\/|$)/i.test(u.pathname)) {
        return {allowed: false, code: 'student_link_in_colleague_channel', isLocalPreview: false, messageAr: 'رابط الزميل (قالب نظيف) مفصول عن رابط دخول الطالب.'};
      }
    }
    if (!opts.allowLocalOrigin && isLocalOrUnreachableOrigin(sec.url)) {
      return {
        allowed: false,
        code: 'local_or_unreachable_origin',
        isLocalPreview: true,
        url: sec.url,
        messageAr: 'معاينة محلية / خاصة فقط (localhost / عنوان تجريبي غير قابل للوصول من أجهزة الطلاب) — أُوقف إنشاء رمز QR ونسخ رابط الطالب؛ انشر على نطاق HTTPS مأذون أولًا دون إنشاء نفق عام.',
      };
    }
    return {allowed: true, code: 'ok', isLocalPreview: false, url: sec.url, audience};
  }
  window.WisaaShareGuard = Object.freeze({
    validateShareUrlForStudents,
    assertZeroKeysOrPiiInQr,
    isLocalOrUnreachableOrigin,
  });

  function loadQrLib() {
    if (typeof window.qrcode === 'function') return Promise.resolve(window.qrcode);
    return new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = '/vendor/qrcode.js?v=2.0.4'; s.async = true;
      s.onload = () => (typeof window.qrcode === 'function' ? res(window.qrcode) : rej(new Error('qr')));
      s.onerror = () => rej(new Error('qr'));
      document.head.append(s);
    });
  }
  async function drawQrSvg(host, text) {
    if (!host) return;
    const sec = assertZeroKeysOrPiiInQr(text);
    if (!sec.ok) {
      host.replaceChildren(h('span', {class: 'wisaa-muted', 'data-qr-blocked': sec.code}, 'أُوقف إنشاء رمز QR لحماية الخصوصية.'));
      return;
    }
    host.replaceChildren(h('span', {class: 'wisaa-muted'}, 'جارٍ إنشاء رمز QR…'));
    try {
      const qrFactory = await loadQrLib();
      const qr = qrFactory(0, 'M'); qr.addData(String(sec.url), 'Byte'); qr.make();
      const n = qr.getModuleCount(), q = 2, sz = n + q * 2, ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', '0 0 ' + sz + ' ' + sz); svg.setAttribute('shape-rendering', 'crispEdges'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'رمز الاستجابة السريعة QR');
      const bg = document.createElementNS(ns, 'rect'); bg.setAttribute('width', String(sz)); bg.setAttribute('height', String(sz)); bg.setAttribute('fill', '#ffffff'); svg.append(bg);
      let d = '';
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += 'M' + (c + q) + ' ' + (r + q) + 'h1v1h-1z';
      const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); p.setAttribute('fill', '#0A1628'); svg.append(p);
      host.replaceChildren(svg);
    } catch { host.replaceChildren(h('span', {class: 'wisaa-muted'}, 'استخدم الرابط أو الرمز أعلاه.')); }
  }
  function makeQrCard({label, url, code, codeClass = '', copyLabel = 'نسخ الرابط', studentExamShare = false, saved = true, status = 'assigned', revokedAt = null, expiresAt = null, allowLocalSessionQr = false}) {
    const isExamShare = studentExamShare || /\/wisaa\/exam\/?(?:$|\?)/i.test(String(url || ''));
    const sec = assertZeroKeysOrPiiInQr(url);
    if (!sec.ok) {
      return h('div', {class: 'wisaa-alert-warn', role: 'alert', 'data-qr-blocked': sec.code}, 'مُنع إنشاء رمز QR لاحتواء الرابط على بيانات محظورة.');
    }
    if (isExamShare) {
      const chk = validateShareUrlForStudents(url, {
        audience: 'student',
        requireSavedCode: true,
        saved,
        savedStatus: status,
        revokedAt,
        expiresAt,
        allowLocalOrigin: false,
      });
      if (!chk.allowed) {
        return h('div', {class: 'wlive-qr-card wlive-qr-card--blocked', 'data-qr-blocked': chk.code},
          h('div', {class: 'wlive-qr-meta'},
            alertBox(chk.messageAr, 'warn'),
            chk.isLocalPreview && code ? h('p', {class: 'wisaa-muted'}, 'رمز الاختبار للمعاينة المحلية فقط (هذا الجهاز): ', h('strong', {class: codeClass || 'wisaa-code'}, bdiCode(code))) : null));
      }
    }
    const qrBox = h('div', {class: 'wlive-qr-box'});
    drawQrSvg(qrBox, sec.url);
    const localNote = allowLocalSessionQr && isLocalOrUnreachableOrigin(sec.url)
      ? h('small', {class: 'wisaa-muted', 'data-local-preview-note': '1'}, 'معاينة محلية — للانضمام من أجهزة أخرى يلزم نطاق HTTPS مأذون.')
      : null;
    return h('div', {class: 'wlive-qr-card'},
      qrBox,
      h('div', {class: 'wlive-qr-meta'},
        h('span', {class: 'wisaa-muted'}, label),
        code ? h('strong', {class: codeClass || 'wisaa-code'}, bdiCode(code)) : null,
        localNote,
        h('div', {class: 'wisaa-actions-row'}, h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: () => copyText(sec.url, 'تم نسخ الرابط: ' + sec.url)}, copyLabel))));
  }
  const LIVE_TILES = [
    {cls: 'wlive-tile--a', letter: 'أ', shape: 'triangle'},
    {cls: 'wlive-tile--b', letter: 'ب', shape: 'diamond'},
    {cls: 'wlive-tile--c', letter: 'ج', shape: 'circle'},
    {cls: 'wlive-tile--d', letter: 'د', shape: 'square'},
  ];
  function liveShapeSvg(idx) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', '20'); svg.setAttribute('height', '20');
    svg.setAttribute('fill', 'currentColor'); svg.setAttribute('aria-hidden', 'true');
    const t = LIVE_TILES[idx % 4].shape;
    let node;
    if (t === 'triangle') { node = document.createElementNS(ns, 'polygon'); node.setAttribute('points', '12,3 22,20 2,20'); }
    else if (t === 'diamond') { node = document.createElementNS(ns, 'polygon'); node.setAttribute('points', '12,2 22,12 12,22 2,12'); }
    else if (t === 'circle') { node = document.createElementNS(ns, 'circle'); node.setAttribute('cx', '12'); node.setAttribute('cy', '12'); node.setAttribute('r', '8.5'); }
    else { node = document.createElementNS(ns, 'rect'); node.setAttribute('x', '4'); node.setAttribute('y', '4'); node.setAttribute('width', '16'); node.setAttribute('height', '16'); node.setAttribute('rx', '2.5'); }
    svg.append(node);
    return svg;
  }
  let audioCtx = null;
  function playLiveChime(muted, kind = 'next') {
    if (muted) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      const freqs = kind === 'end' ? [523.25, 659.25, 783.99] : [587.33, 880];
      freqs.forEach((f, idx) => {
        const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
        const t0 = audioCtx.currentTime + idx * 0.09;
        osc.type = 'sine'; osc.frequency.setValueAtTime(f, t0);
        gain.gain.setValueAtTime(0.0001, t0); gain.gain.exponentialRampToValueAtTime(0.08, t0 + 0.02); gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.24);
        osc.connect(gain); gain.connect(audioCtx.destination);
        osc.start(t0); osc.stop(t0 + 0.26);
      });
    } catch {}
  }
  function toggleFullscreen(target, btn) {
    try {
      if (!document.fullscreenElement) {
        (target || document.documentElement).requestFullscreen?.().then(() => { if (btn) btn.textContent = 'إنهاء ملء الشاشة'; }).catch(() => {});
      } else {
        document.exitFullscreen?.().then(() => { if (btn) btn.textContent = 'ملء الشاشة'; }).catch(() => {});
      }
    } catch {}
  }
  function valOrSample(id) {
    const el = $(id);
    if (!el) return '';
    const v = String(el.value || '');
    return v.trim() ? v : String(el.dataset.sample || '');
  }
  document.addEventListener('click', e => {
    const btn = e.target.closest?.('[data-fill-sample]');
    if (!btn) return;
    const tid = btn.dataset.fillSample;
    const scope = tid ? $(tid) : btn.closest('section, form');
    if (!scope) return;
    const fields = scope.matches('[data-sample]') ? [scope] : [...scope.querySelectorAll('[data-sample]')];
    for (const f of fields) {
      if (f.dataset.sample !== undefined) {
        f.value = f.dataset.sample;
        f.dispatchEvent(new Event('input', {bubbles: true}));
        f.dispatchEvent(new Event('change', {bubbles: true}));
      }
    }
  });
  // Custom accessible file dropzones (.ws-dropzone): drag highlight + live filename feedback
  document.querySelectorAll('[data-ws-dropzone]').forEach(dz => {
    const inp = dz.querySelector('input[type="file"]');
    const hint = dz.querySelector('[data-dz-filename]');
    if (!inp) return;
    const syncName = () => {
      if (!hint) return;
      const f = inp.files?.[0];
      hint.textContent = f ? ('الملف المختار: ' + f.name) : (hint.dataset.dzDefault || '');
    };
    inp.addEventListener('change', syncName);
    dz.addEventListener('dragenter', () => dz.classList.add('is-dragover'));
    dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('is-dragover'); });
    dz.addEventListener('dragleave', e => { if (!dz.contains(e.relatedTarget)) dz.classList.remove('is-dragover'); });
    dz.addEventListener('drop', () => dz.classList.remove('is-dragover'));
  });

  // Polish standalone raw "OMR" nav links to Arabic-first label without touching icons
  document.querySelectorAll('.wisaa-nav a, .wisaa-sidebar a, .wisaa-drawer a').forEach(a => {
    for (const cn of [...a.childNodes]) {
      if (cn.nodeType === 3 && cn.nodeValue && cn.nodeValue.includes('التصحيح OMR')) {
        cn.nodeValue = cn.nodeValue.replace('التصحيح OMR', 'التصحيح (OMR)');
      }
    }
  });
  // ---------- preferences ----------
  // Theme: 3 modes persisted in localStorage.wisaa_theme = 'auto' | 'light' | 'dark' (missing = auto).
  // The resolved theme is always written to <html data-theme> so every stylesheet keeps keying on light/dark.
  const THEME_LABEL = {auto: 'تلقائي حسب الجهاز', light: 'فاتح', dark: 'داكن'};
  const darkMq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
  function themeMode() { try { const v = localStorage.getItem('wisaa_theme'); return v === 'light' || v === 'dark' ? v : 'auto'; } catch { return 'auto'; } }
  function resolvedTheme(mode = themeMode()) { return mode === 'auto' ? (darkMq?.matches ? 'dark' : 'light') : mode; }
  let themeSwitchTimer = 0;
  function applyTheme(instant = false) {
    const mode = themeMode();
    const resolved = resolvedTheme(mode);
    const prev = doc.getAttribute('data-theme');
    const switching = Boolean(instant || (prev && prev !== resolved));
    if (switching) {
      doc.classList.add('wisaa-theme-switching');
      void doc.offsetWidth;
    }
    doc.setAttribute('data-theme', resolved);
    doc.setAttribute('data-theme-mode', mode);
    let metaScheme = document.querySelector('meta[name="color-scheme"]');
    if (!metaScheme && document.head) {
      metaScheme = document.createElement('meta');
      metaScheme.name = 'color-scheme';
      document.head.append(metaScheme);
    }
    if (metaScheme) metaScheme.setAttribute('content', mode === 'auto' ? 'light dark' : mode);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', resolved === 'dark' ? '#060B18' : '#1D4ED8');
    if (switching) {
      void doc.offsetWidth;
      clearTimeout(themeSwitchTimer);
      themeSwitchTimer = setTimeout(() => doc.classList.remove('wisaa-theme-switching'), 160);
    }
  }
  function setThemeMode(mode) {
    const m = mode === 'light' || mode === 'dark' ? mode : 'auto';
    try { if (m === 'auto') localStorage.removeItem('wisaa_theme'); else localStorage.setItem('wisaa_theme', m); } catch {}
    applyTheme(true); syncThemeBtn();
    document.dispatchEvent(new CustomEvent('wisaa:theme', {detail: {mode: m, theme: resolvedTheme(m)}}));
  }
  // Cycle so the first click always changes what the user sees: auto -> opposite of device -> the other explicit -> auto.
  function nextThemeMode() {
    const mode = themeMode();
    if (mode === 'auto') return resolvedTheme('auto') === 'dark' ? 'light' : 'dark';
    const startedDark = darkMq?.matches;
    if (mode === 'dark') return startedDark ? 'auto' : 'light';
    return startedDark ? 'dark' : 'auto';
  }
  window.WisaaTheme = {mode: themeMode, resolved: () => resolvedTheme(), set: setThemeMode, cycle: () => setThemeMode(nextThemeMode()), labels: THEME_LABEL};
  try { darkMq?.addEventListener('change', () => { if (themeMode() === 'auto') { applyTheme(); syncThemeBtn(); } }); } catch {}
  try { window.addEventListener('storage', e => { if (!e.key || e.key === 'wisaa_theme') { applyTheme(); syncThemeBtn(); } }); } catch {}
  applyTheme();
  try {
    const r = JSON.parse(localStorage.getItem('wisaa_reading') || '{}');
    if (r.size) doc.setAttribute('data-reading-size', r.size);
    if (r.spacing) doc.setAttribute('data-reading-spacing', 'relaxed');
    if (r.calm) doc.setAttribute('data-reading-calm', 'true');
  } catch {}
  function syncThemeBtn() {
    const mode = themeMode();
    document.querySelectorAll('[data-theme-opt]').forEach(c => c.setAttribute('aria-pressed', String(c.dataset.themeOpt === mode)));
    const btn = $('wisaa-theme-toggle');
    if (!btn) return;
    const next = nextThemeMode();
    const label = 'المظهر: ' + THEME_LABEL[mode] + ' — اضغط للتبديل إلى: ' + THEME_LABEL[next];
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
    btn.dataset.themeMode = mode;
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '19');
    svg.setAttribute('height', '19');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const path = d => { const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); svg.append(p); return p; };
    if (mode === 'light') { // sun = light mode is on
      const c = document.createElementNS(ns, 'circle');
      c.setAttribute('cx', '12'); c.setAttribute('cy', '12'); c.setAttribute('r', '4');
      svg.append(c);
      for (const d of ['M12 2v2', 'M12 20v2', 'M4.93 4.93l1.41 1.41', 'M17.66 17.66l1.41 1.41', 'M2 12h2', 'M20 12h2', 'M6.34 17.66l-1.41 1.41', 'M19.07 4.93l-1.41 1.41']) path(d);
    } else if (mode === 'dark') { // moon = dark mode is on
      path('M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z');
    } else { // half-filled circle = follows the device
      const c = document.createElementNS(ns, 'circle');
      c.setAttribute('cx', '12'); c.setAttribute('cy', '12'); c.setAttribute('r', '9');
      svg.append(c);
      path('M12 3a9 9 0 0 1 0 18z').setAttribute('fill', 'currentColor');
    }
    btn.replaceChildren(svg);
  }
  syncThemeBtn();
  $('wisaa-theme-toggle')?.addEventListener('click', () => setThemeMode(nextThemeMode()));
  document.querySelectorAll('[data-theme-opt]').forEach(c => c.addEventListener('click', () => setThemeMode(c.dataset.themeOpt)));
  const searchKbd = $('wisaa-search-kbd');
  if (searchKbd) searchKbd.textContent = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '') ? '⌘K' : 'Ctrl+K';
  const readBar = $('wisaa-reading-bar');
  $('wisaa-reading-toggle')?.addEventListener('click', e => { readBar.hidden = !readBar.hidden; e.currentTarget.setAttribute('aria-expanded', String(!readBar.hidden)); });
  readBar?.querySelectorAll('[data-read-opt]').forEach(btn => btn.addEventListener('click', () => {
    const o = btn.dataset.readOpt;
    if (o === 'size-md') doc.removeAttribute('data-reading-size');
    if (o === 'size-lg') doc.setAttribute('data-reading-size', 'lg');
    if (o === 'spacing') doc.hasAttribute('data-reading-spacing') ? doc.removeAttribute('data-reading-spacing') : doc.setAttribute('data-reading-spacing', 'relaxed');
    if (o === 'calm') doc.hasAttribute('data-reading-calm') ? doc.removeAttribute('data-reading-calm') : doc.setAttribute('data-reading-calm', 'true');
    try { localStorage.setItem('wisaa_reading', JSON.stringify({size: doc.getAttribute('data-reading-size'), spacing: doc.hasAttribute('data-reading-spacing'), calm: doc.hasAttribute('data-reading-calm')})); } catch {}
  }));

  // ---------- account, entitlements, offline queue & API ----------
  let csrf = null, me = null, accountReady = null;
  const scopeKey = 'wisaa_scope';
  const OFFLINE_PREFIX = 'wisaa_offline_queue_v1:';
  const TIER_AR = {free: 'باقة مجانية', teacher: 'باقة المعلم', school: 'باقة المدرسة', expired: 'اشتراك منتهٍ — القراءة والتصدير متاحان'};
  function selectedSchool() { try { return localStorage.getItem(scopeKey) || ''; } catch { return ''; } }
  function offlineKey(actor = me) { return actor ? `${OFFLINE_PREFIX}${actor.teacherId}:${actor.scopeId}` : ''; }
  function readOfflineQueue(actor = me) {
    const k = offlineKey(actor); if (!k) return [];
    try { const arr = JSON.parse(localStorage.getItem(k) || '[]'); return Array.isArray(arr) ? arr : []; } catch { return []; }
  }
  function writeOfflineQueue(items, actor = me) {
    const k = offlineKey(actor); if (!k) return;
    try { localStorage.setItem(k, JSON.stringify(items.slice(-25))); } catch {}
    renderAccount();
  }
  function enqueueOffline(kind, payload) {
    if (!me) return null;
    const list = readOfflineQueue();
    const entry = {
      clientSyncId: 'off_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8),
      scopeId: me.scopeId, ownerId: me.teacherId, kind, payload, state: 'saved_on_device', savedAt: Date.now(),
    };
    list.push(entry); writeOfflineQueue(list);
    return entry;
  }
  function clearAllOfflineDrafts() {
    try {
      for (const k of Object.keys(localStorage)) {
        if (k.startsWith(OFFLINE_PREFIX) || k === 'wisaa_learn_last' || k === 'wisaa_writing_versions') localStorage.removeItem(k);
      }
    } catch {}
    renderAccount();
  }
  async function syncOfflineNow() {
    if (!me) return;
    const list = readOfflineQueue(); if (!list.length) return;
    const pending = list.map(it => ({...it, state: 'pending_send'}));
    writeOfflineQueue(pending);
    const r = await api('/api/wisaa/offline/sync', {method: 'POST', body: {items: pending}});
    if (r.ok) {
      const done = new Set((r.data.results || []).map(x => x.clientSyncId));
      writeOfflineQueue(list.filter(it => !done.has(it.clientSyncId)));
      document.querySelectorAll('.wisaa-account-bar').forEach(bar => bar.append(h('span', {class: 'wisaa-badge wisaa-badge--emerald'}, 'أكد الخادم الحفظ (' + arNum(done.size) + ')')));
      uiToast('تمت مزامنة المسودات المحفوظة (' + arNum(done.size) + ').', 'ok');
    } else if (r.status === 403 && r.data?.error === 'offline_account_mismatch') {
      document.querySelectorAll('.wisaa-account-bar').forEach(bar => bar.append(alertBox(r.data.messageAr || 'مسودات محلية تعود لحساب آخر — امسحها قبل المزامنة.')));
    } else {
      writeOfflineQueue(list);
    }
  }
  // Sign-in link that brings the teacher back to the current Wisa'a page (canonicalized same-origin /wisaa paths only).
  function safeNext(v) {
    const s = String(v || '');
    if (!s || !s.startsWith('/') || s.startsWith('//') || /[\u0000-\u001f\\\s]/.test(s)) return '';
    try {
      const u = new URL(s, location.origin);
      if (u.origin !== location.origin || u.username || u.password) return '';
      if (u.pathname !== '/wisaa' && !u.pathname.startsWith('/wisaa/')) return '';
      if (/^\/wisaa\/login(?:\/|$)/.test(u.pathname)) return '';
      return u.pathname + u.search + u.hash;
    } catch {
      return '';
    }
  }
  function loginHref(next = location.pathname + location.search) { const n = safeNext(next); return '/wisaa/login' + (n ? '?next=' + encodeURIComponent(n) : ''); }
  const LOGIN_NEXT_KEY = 'wisaa_login_next_v1';
  function takeLoginNext() {
    try {
      const raw = JSON.parse(sessionStorage.getItem(LOGIN_NEXT_KEY) || 'null');
      sessionStorage.removeItem(LOGIN_NEXT_KEY);
      return raw && Date.now() - Number(raw.at) < 30 * 60 * 1000 ? safeNext(raw.next) : '';
    } catch { return ''; }
  }
  function riyadhDay(ms = Date.now()) {
    return new Date(Number(ms) + 10800000).toISOString().slice(0, 10);
  }
  const LAST_ACTOR_KEY = 'wisaa_last_actor_v1';
  function clearTransientTeacherState() {
    let previousOwner = '';
    try { previousOwner = sessionStorage.getItem(LAST_ACTOR_KEY) || ''; } catch {}
    const scopedKeys = previousOwner ? [
      'wisaa_create_v2:' + encodeURIComponent(previousOwner),
      'wisaa_create_undo_v2:' + encodeURIComponent(previousOwner),
    ] : [];
    const exactCleanupKeys = [
      LOGIN_NEXT_KEY,
      'wisaa_create_print_v1',
      'wisaa_create_v1',
      'wisaa_create_undo_v1',
      'wisaa_blueprint_generated_v1',
      'wisaa_blueprint_handoff_v1',
      'wisaa_omr_batch_v1',
      'wisaa_omr_pending_v1',
      'wisaa_recent_pages',
      'wisaa_saudi_logo_v1',
      'wisaa_library_v1',
      'wisaa_learn_last',
      'wisaa_learn_pending_v1',
      'wisaa:brief:v1',
      'wisaa_offline_queue_v1',
    ];
    const shouldPurgeKey = k => {
      if (k.startsWith('wisaa-forms28:') || k.startsWith('wisaa_offline_queue_v1:') || k.startsWith('wisaa_sme_') || k.startsWith('wisaa_exam_draft:') || k.startsWith('wisaa_exam_draft_v1:')) return true;
      if (/^wisaa_create(?:_undo)?_v2:/.test(k)) {
        // A teacher departure does not own the pre-login guest draft in this
        // tab. Keep its session ID, content and undo history together.
        if (/^wisaa_create(?:_undo)?_v2:guest%3A/i.test(k)) return false;
        const matchesOwner = scopedKeys.some(base => k === base || k.startsWith(base + ':'));
        if (!previousOwner || matchesOwner) {
          if (!scopedKeys.includes(k)) scopedKeys.push(k);
          return true;
        }
        return false;
      }
      return /^wisaa_.*(?:key|teacher|print|studio|review)/i.test(k);
    };
    try {
      for (const k of exactCleanupKeys) sessionStorage.removeItem(k);
      for (const k of Object.keys(sessionStorage)) {
        if (shouldPurgeKey(k)) sessionStorage.removeItem(k);
      }
    } catch {}
    try {
      for (const k of [...exactCleanupKeys, ...scopedKeys]) localStorage.removeItem(k);
      for (const k of Object.keys(localStorage)) {
        if (shouldPurgeKey(k)) localStorage.removeItem(k);
      }
      localStorage.setItem('wisaa_identity_epoch_v2', JSON.stringify({owner: previousOwner, at: Date.now()}));
    } catch {}
    window.dispatchEvent(new CustomEvent('wisaa:identity-cleared', {detail: {owner: previousOwner}}));
    document.querySelectorAll('[data-teacher-only]').forEach(el => { el.hidden = true; });
    document.querySelectorAll('[data-wisaa-key-panel], .wisaa-key-reveal').forEach(el => { el.replaceChildren(); el.hidden = true; });
    const gEl = $('wc-guest');
    if (gEl) delete gEl.dataset.wisaaSignedIn;
  }
  async function loadAccount(retried = false) {
    try {
      // Guests: one always-200 probe, shared across scripts so ordinary page loads never duplicate requests or fire 401s.
      let sess = null;
      if (!retried && window.__WISAA_SESSION_PROMISE__) {
        sess = await window.__WISAA_SESSION_PROMISE__;
      } else {
        const sp = fetch('/api/wisaa/catalog/session', {credentials: 'same-origin'}).then(r => (r.ok ? r.json() : null)).catch(() => null);
        if (!retried) window.__WISAA_SESSION_PROMISE__ = sp;
        sess = await sp;
      }
      if (!sess || !sess.signedIn) {
        me = null; csrf = null;
        try {
          if (sessionStorage.getItem(LAST_ACTOR_KEY)) {
            clearTransientTeacherState();
            sessionStorage.removeItem(LAST_ACTOR_KEY);
          }
        } catch {}
      } else {
        const r = await fetch('/api/classroom/me', {credentials: 'same-origin'});
        if (r.ok) csrf = (await r.json()).csrf;
        const sel = selectedSchool();
        const m = await fetch('/api/wisaa/me', {credentials: 'same-origin', headers: sel ? {'X-Wisaa-School': sel} : {}});
        if (m.status === 403 && sel && !retried) { try { localStorage.removeItem(scopeKey); } catch {} return loadAccount(true); }
        me = m.ok ? await m.json() : null;
        if (me) {
          const actorSig = String(me.teacherId || '') + ':' + String(me.scopeId || '');
          try {
            const prevSig = sessionStorage.getItem(LAST_ACTOR_KEY);
            if (prevSig && prevSig !== actorSig) clearTransientTeacherState();
            sessionStorage.setItem(LAST_ACTOR_KEY, actorSig);
          } catch {}
        }
      }
    } catch { me = null; }
    if (me) {
      const next = takeLoginNext();
      if (next && next !== location.pathname + location.search) { location.replace(next); return me; }
    }
    renderAccount();
    return me;
  }
  async function logoutNow(btn, fallbackOut) {
    busy(btn, true);
    if (!csrf) { try { const r = await fetch('/api/classroom/me', {credentials: 'same-origin'}); if (r.ok) csrf = (await r.json()).csrf; } catch {} }
    let ok = false;
    try {
      const r = await fetch('/api/classroom/logout', {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json', 'X-CSRF-Token': csrf || ''}, body: '{}'});
      ok = r.ok;
    } catch {}
    busy(btn, false);
    if (ok) {
      me = null; csrf = null;
      clearTransientTeacherState();
      try { sessionStorage.removeItem(LAST_ACTOR_KEY); localStorage.removeItem(scopeKey); } catch {}
      location.replace('/wisaa/login');
    } else if (fallbackOut) {
      show(fallbackOut, alertBox('تعذّر إكمال تسجيل الخروج. حدّث الصفحة ثم حاول مرة أخرى.'));
    }
  }
  function renderAccount() {
    const isStudentExam = page === 'exam';
    document.querySelectorAll('[data-teacher-only]').forEach(el => { el.hidden = isStudentExam || !me; });
    if (isStudentExam || !me) {
      document.querySelectorAll('[data-wisaa-key-panel], .wisaa-key-reveal').forEach(el => { el.replaceChildren(); el.hidden = true; });
    }
    const isLearnerPage = ['family', 'student', 'catalog-student', 'learn'].includes(page) || /^\/wisaa\/(?:family|student|learn)(?:\/|$)/.test(location.pathname);
    document.querySelectorAll('.wisaa-account-btn').forEach(a => {
      const lbl = a.querySelector('.wisaa-acct-lbl');
      if (me) {
        const shortName = String(me.name || 'حسابي').trim().split(/\s+/)[0].slice(0, 14) || 'حسابي';
        a.setAttribute('href', isLearnerPage ? '/wisaa/library' : '/wisaa/teacher-tools#lib-card');
        a.setAttribute('aria-label', 'اختباراتي — ' + (me.name || 'حسابي'));
        a.dataset.signedIn = '1';
        if (lbl) lbl.textContent = shortName;
      } else if (isLearnerPage) {
        a.setAttribute('href', '/wisaa/library');
        a.setAttribute('aria-label', 'سجلّي وإنجازي');
        delete a.dataset.signedIn;
        if (lbl) lbl.textContent = 'سجلّي';
      } else {
        a.setAttribute('href', loginHref());
        a.setAttribute('aria-label', 'دخول المعلم');
        delete a.dataset.signedIn;
      }
    });
    document.querySelectorAll('.wisaa-drawer-account').forEach(a => {
      a.setAttribute('href', me ? '/wisaa/login' : loginHref());
      const label = a.querySelector('span'); if (label) label.textContent = me ? 'حسابي — ' + String(me.name || '').slice(0, 40) : 'حسابي — دخول المعلم';
    });
    // H4-UX-05: Unify residual 'مكتبتي' labels on /library & /my -> 'اختباراتي'
    document.querySelectorAll('#wc-lib-teacher strong, a[href="/wisaa/teacher-tools#lib-card"]').forEach(node => {
      if (node.childNodes.length === 1 && node.firstChild.nodeType === 3 && /مكتبتي/.test(node.textContent || '')) {
        node.textContent = node.textContent.replace(/مكتبتي/g, 'اختباراتي');
      } else {
        node.childNodes.forEach(ch => {
          if (ch.nodeType === 3 && /مكتبتي/.test(ch.nodeValue || '')) ch.nodeValue = ch.nodeValue.replace(/مكتبتي/g, 'اختباراتي');
        });
      }
    });
    if (me) {
      const gEl = $('wc-guest');
      if (gEl) {
        gEl.dataset.wisaaSignedIn = '1';
        gEl.textContent = me.name ? 'المعلم: ' + me.name : 'حساب معلم مسجّل';
      }
      if (page === 'catalog-print' && me.name) {
        const tInp = document.querySelector('input[data-opt="teacher"]');
        if (tInp && !tInp.value.trim()) {
          tInp.value = me.name;
          tInp.dispatchEvent(new Event('input', {bubbles: true}));
        }
      }
    }
    const bars = [...document.querySelectorAll('.wisaa-account-bar')];
    if (!bars.length) return;
    const queued = me ? readOfflineQueue() : [];
    const ent = me?.entitlements;
    for (const bar of bars) {
      if (!me) {
        show(bar,
          h('div', {class: 'wisaa-acct-guest'},
            h('a', {href: loginHref(), class: 'wisaa-acct-signin'}, 'دخول المعلم'),
            h('span', {class: 'wisaa-acct-sub'}, 'التدريب متاح دون حساب')
          )
        );
        continue;
      }
      const select = h('select', {class: 'wisaa-input wisaa-scope-select', 'aria-label': 'المساحة'},
        h('option', {value: ''}, 'مساحتي الشخصية'),
        ...(me.memberships || []).map(x => h('option', {value: x.schoolId}, SCHOOL_LABEL(x))));
      select.value = me.schoolId || '';
      select.addEventListener('change', () => {
        clearTransientTeacherState();
        try { localStorage.setItem(scopeKey, select.value); } catch {}
        location.reload();
      });
      const tierBadge = ent ? h('span', {class: 'wisaa-badge ' + (ent.tier === 'expired' ? 'wisaa-badge--amber' : 'wisaa-badge--teal'), title: ent.overlapNoteAr || ''}, TIER_AR[ent.tier] || ent.tier) : null;
      const offlineUi = queued.length ? h('div', {class: 'wisaa-offline-bar'},
        h('span', {class: 'wisaa-badge wisaa-badge--amber'}, (queued.some(x => x.state === 'pending_send') ? 'بانتظار الإرسال' : 'حُفظ على الجهاز') + ' (' + arNum(queued.length) + ')'),
        h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: syncOfflineNow}, 'مزامنة'),
        h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: clearAllOfflineDrafts}, 'مسح')) : null;
      const switchLink = h('a', {href: '/wisaa/login', class: 'wisaa-btn wisaa-btn-ghost', onclick: () => clearTransientTeacherState()}, 'تبديل الحساب');
      const barLogout = h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost wisaa-bar-logout', ...(bar.id === 'wisaa-account-bar' ? {id: 'wisaa-bar-logout'} : {}), onclick: e => logoutNow(e.currentTarget)}, 'خروج');
      show(bar,
        h('div', {class: 'wisaa-acct-user'},
          h('div', {class: 'wisaa-acct-top'}, h('strong', {class: 'wisaa-acct-name'}, 'مرحبًا ' + (me.name || '')), tierBadge),
          select,
          offlineUi,
          h('div', {class: 'wisaa-acct-btns'}, switchLink, barLogout)
        )
      );
    }
  }
  window.addEventListener('online', () => {
    if (me && readOfflineQueue().length) syncOfflineNow();
    else uiToast('عاد الاتصال بالإنترنت.', 'ok');
  });
  window.addEventListener('offline', () => {
    uiToast('انقطع الاتصال — ستبقى تعديلاتك محفوظة محليًا حتى عودة الشبكة.', 'warn');
  });
  async function api(path, {method = 'GET', body, raw = false} = {}) {
    if (method !== 'GET' && !csrf && accountReady) await accountReady;
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (method !== 'GET' && csrf) headers['X-CSRF-Token'] = csrf;
    if (selectedSchool()) headers['X-Wisaa-School'] = selectedSchool();
    let res;
    const signal = path.startsWith('/api/wisaa/assessments/join/') && typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined;
    try { res = await fetch(path, {method, headers, signal, credentials: 'same-origin', body: body === undefined ? undefined : JSON.stringify(body)}); }
    catch { return {ok: false, status: 0, data: {messageAr: 'تعذر تأكيد نتيجة الطلب بسبب الاتصال. أعد المحاولة؛ العمليات المرتبطة تحتفظ بمعرّفها لمنع التكرار.'}}; }
    if (raw && res.ok) return {ok: true, status: res.status, blob: await res.blob()};
    const data = await res.json().catch(() => ({}));
    return {ok: res.ok, status: res.status, data};
  }
  function fail(r) { return alertBox((r.data && (r.data.messageAr || r.data.error)) || 'تعذر تنفيذ الطلب.'); }
  function download(blob, name) { const u = URL.createObjectURL(blob); const a = h('a', {href: u, download: name}); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 2000); }
  function csvCell(v) {
    let s = String(v ?? '');
    if (/^[\t\r\n]|^\s*[=+\-@]/.test(s)) s = "'" + s;
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function downloadCsv(filename, headers, rows) {
    const csv = '\uFEFF' + [headers, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n');
    download(new Blob([csv], {type: 'text/csv;charset=utf-8'}), filename);
    uiToast('تم تصدير ملف CSV. عدد الصفوف: ' + arNum(rows.length) + '.', 'ok');
  }
  function fileToBase64(file) { return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] || ''); fr.onerror = () => rej(fr.error); fr.readAsDataURL(file); }); }
  function opId() { const r = crypto.getRandomValues(new Uint8Array(12)); return 'op' + [...r].map(b => b.toString(16).padStart(2, '0')).join(''); }
  const durableOperationIds = new Map();
  function stableOperationValue(value) {
    if (Array.isArray(value)) return value.map(stableOperationValue);
    if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().filter(k => value[k] !== undefined).map(k => [k, stableOperationValue(value[k])]));
    return value;
  }
  async function operationIdFor(kind, body) {
    const raw = JSON.stringify(stableOperationValue(body));
    const fingerprint = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw)))].map(b => b.toString(16).padStart(2, '0')).join('');
    const bucket = 'wisaa-operation-ids-v1:' + String(me?.teacherId || '') + ':' + String(me?.scopeId || selectedSchool() || '');
    const key = kind + ':' + fingerprint;
    let stored = {};
    try { stored = JSON.parse(sessionStorage.getItem(bucket) || '{}'); } catch {}
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) stored = {};
    const existing = stored[key] || durableOperationIds.get(bucket + ':' + key);
    if (typeof existing === 'string' && /^op[0-9a-f]{24}$/.test(existing)) return existing;
    const id = opId();
    durableOperationIds.set(bucket + ':' + key, id);
    // Store only opaque operation identities and hashes, never the student's records.
    const entries = Object.entries(stored).filter(([, v]) => typeof v === 'string').slice(-49);
    try { sessionStorage.setItem(bucket, JSON.stringify(Object.fromEntries([...entries, [key, id]]))); } catch {}
    return id;
  }
  async function connectIntervention(input) {
    if (!input?.sourceRef || !input.expectedSourceVersion) return {ok: false, status: 422, data: {error: 'persisted_source_required', messageAr: 'احفظ التحليل أولًا ثم حدّث نتائجه قبل إنشاء الخطة والتقرير.'}};
    const fields = ['sourceType', 'sourceRef', 'expectedSourceVersion', 'title', 'planTitle', 'reportTitle', 'subject', 'grade', 'className', 'assignedTo', 'dueDate', 'horizonWeeks', 'supportCutoffPct', 'excellenceCutoffPct', 'focusSkill', 'focusSkills', 'remedialActivities', 'templateOrigin', 'documentIdentity'];
    const body = Object.fromEntries(fields.filter(key => input[key] !== undefined).map(key => [key, input[key]]));
    try { body.operationId = await operationIdFor('connected-intervention', body); }
    catch { return {ok: false, status: 0, data: {messageAr: 'تعذر تثبيت معرّف العملية. افتح الصفحة عبر اتصال آمن ثم أعد المحاولة.'}}; }
    return api('/api/wisaa/analytics/connect-intervention', {method: 'POST', body});
  }
  function interventionFailure(result, refresh) {
    const code = result?.data?.error || result?.data?.code;
    return [fail(result), code === 'source_changed' && refresh ? h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', onclick: refresh}, 'تحديث المصدر ومراجعة النتائج') : null];
  }
  function formatAnswerKeyValueAr(val, depth = 0) {
    if (val === null || val === undefined || val === '') return '';
    if (typeof val === 'boolean') return val ? 'صواب' : 'خطأ';
    if (typeof val === 'number') return arNum(val);
    if (typeof val === 'string') return val.trim();
    if (depth > 3) return 'مفتاح مركّب';
    if (Array.isArray(val)) {
      return val.map(v => {
        if (v && typeof v === 'object') {
          if ('left' in v && 'right' in v) return formatAnswerKeyValueAr(v.left, depth + 1) + ' ← ' + formatAnswerKeyValueAr(v.right, depth + 1);
          if ('item' in v && 'category' in v) return formatAnswerKeyValueAr(v.item, depth + 1) + ' (' + formatAnswerKeyValueAr(v.category, depth + 1) + ')';
          if ('prompt' in v && 'answer' in v) return formatAnswerKeyValueAr(v.prompt, depth + 1) + ': ' + formatAnswerKeyValueAr(v.answer, depth + 1);
          if ('id' in v && ('answer' in v || 'answerKey' in v)) return formatAnswerKeyValueAr(v.id, depth + 1) + ': ' + formatAnswerKeyValueAr(v.answer ?? v.answerKey, depth + 1);
          if ('text' in v) return String(v.text);
        }
        return formatAnswerKeyValueAr(v, depth + 1);
      }).filter(Boolean).join('، ');
    }
    if (typeof val === 'object') {
      if (Array.isArray(val.pairs)) return formatAnswerKeyValueAr(val.pairs, depth + 1);
      if (Array.isArray(val.answers)) return formatAnswerKeyValueAr(val.answers, depth + 1);
      if (val.categories && typeof val.categories === 'object') return formatAnswerKeyValueAr(val.categories, depth + 1);
      if (val.cells && typeof val.cells === 'object') return formatAnswerKeyValueAr(val.cells, depth + 1);
      if (val.subAnswers && typeof val.subAnswers === 'object') return formatAnswerKeyValueAr(val.subAnswers, depth + 1);
      if ('value' in val && Object.keys(val).length <= 3) {
        const unit = val.unit ? (' ' + String(val.unit)) : '';
        const tol = val.tolerance != null ? (' (±' + arNum(val.tolerance) + ')') : '';
        return formatAnswerKeyValueAr(val.value, depth + 1) + unit + tol;
      }
      const entries = Object.entries(val).filter(([, v]) => v !== null && v !== undefined && v !== '');
      if (!entries.length) return '';
      return entries.slice(0, 8).map(([k, v]) => k + ' ← ' + formatAnswerKeyValueAr(v, depth + 1)).join(' · ');
    }
    return String(val);
  }
  function formatQuestionKeyAr(q) {
    if (!q || typeof q !== 'object') return '—';
    const raw = formatAnswerKeyValueAr(q.answerKey);
    if (raw) {
      if (Array.isArray(q.options) && q.options.length && typeof q.answerKey === 'string') {
        const matched = q.options.find(o => o && (o.id === q.answerKey || o.text === q.answerKey));
        if (matched && matched.text) return String(matched.text);
      }
      return raw;
    }
    if (Array.isArray(q.subQuestions) && q.subQuestions.length) {
      const subParts = q.subQuestions.map((sq, idx) => arNum(idx + 1) + ') ' + formatQuestionKeyAr(sq)).filter(Boolean);
      if (subParts.length) return subParts.join(' · ');
    }
    if (Array.isArray(q.rubric) && q.rubric.length) {
      return 'سلّم تقدير (' + arNum(q.rubric.length) + ' معايير): ' + q.rubric.slice(0, 3).map(r => (r.criterion || r.label || r.title || 'معيار') + (r.maxPoints != null ? ' (' + arNum(r.maxPoints) + ')' : '')).join('، ');
    }
    if (q.rubric && typeof q.rubric === 'object') {
      const rubTxt = formatAnswerKeyValueAr(q.rubric);
      if (rubTxt) return 'سلّم تقدير: ' + rubTxt;
    }
    return 'يُصحّح يدويًا وفق معيار المعلم';
  }
  function keyLabel(k) { return typeof k.correctSlotLetter === 'string' ? k.correctSlotLetter : (k.correctOptionText || formatAnswerKeyValueAr(k.answerKey) || '—'); }
  function polishDeltaGaugeSvg(container) {
    const svg = container && container.querySelector ? container.querySelector('.wchart-delta-svg') : null;
    if (!svg) return;
    svg.setAttribute('viewBox', '0 0 444 92');
    svg.setAttribute('direction', 'ltr');
    const texts = svg.querySelectorAll('text');
    const rects = svg.querySelectorAll('rect');
    const trackX = 88, trackW = 248;
    for (let row = 0; row < 2; row++) {
      const bg = rects[row * 2], fg = rects[row * 2 + 1], lbl = texts[row * 2], val = texts[row * 2 + 1];
      if (bg && fg) {
        const oldW = Number(bg.getAttribute('width')) || 240;
        const fgW = Number(fg.getAttribute('width')) || 4;
        const ratio = Math.max(0, Math.min(1, fgW / oldW));
        bg.setAttribute('x', String(trackX)); bg.setAttribute('width', String(trackW));
        fg.setAttribute('x', String(trackX)); fg.setAttribute('width', Math.max(4, ratio * trackW).toFixed(1));
      }
      if (lbl) { lbl.setAttribute('x', String(trackX - 12)); lbl.setAttribute('text-anchor', 'end'); lbl.setAttribute('direction', 'ltr'); lbl.setAttribute('unicode-bidi', 'plaintext'); }
      if (val) { val.setAttribute('x', String(trackX + trackW + 14)); val.setAttribute('text-anchor', 'start'); val.setAttribute('direction', 'ltr'); val.setAttribute('unicode-bidi', 'plaintext'); }
    }
  }

  accountReady = loadAccount();

  // ---------- assistant drawer ----------
  const fab = $('wisaa-ai-fab'), drawer = $('wisaa-ai-drawer');
  if (fab && drawer) {
    if (!drawer.getAttribute('role')) drawer.setAttribute('role', 'dialog');
    if (!drawer.getAttribute('aria-modal')) drawer.setAttribute('aria-modal', 'true');
    if (!drawer.getAttribute('aria-label') && !drawer.getAttribute('aria-labelledby')) drawer.setAttribute('aria-label', 'المساعد الذكي');
    let lastAiFocus = null;
    const focusablesOf = el => [...el.querySelectorAll('a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter(n => !n.hidden && n.offsetParent !== null);
    const closeAiDrawer = () => {
      drawer.hidden = true;
      fab.setAttribute('aria-expanded', 'false');
      const target = (lastAiFocus && lastAiFocus.isConnected && !lastAiFocus.hidden) ? lastAiFocus : (!fab.hidden ? fab : null);
      target?.focus?.();
      lastAiFocus = null;
    };
    const openAiDrawer = () => {
      lastAiFocus = document.activeElement;
      drawer.hidden = false;
      fab.setAttribute('aria-expanded', 'true');
      if (document.body.dataset.wisaaContext === 'learner') learnerHelp();
      const first = focusablesOf(drawer)[0] || $('wisaa-ai-input') || $('wisaa-ai-close') || drawer;
      if (first === drawer && !drawer.hasAttribute('tabindex')) drawer.tabIndex = -1;
      first?.focus?.();
    };
    fab.addEventListener('click', () => {
      if (drawer.hidden) openAiDrawer();
      else closeAiDrawer();
    });
    $('wisaa-ai-close')?.addEventListener('click', closeAiDrawer);
    drawer.addEventListener('keydown', e => {
      if (drawer.hidden) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        closeAiDrawer();
      } else if (e.key === 'Tab') {
        const list = focusablesOf(drawer);
        if (!list.length) return;
        const first = list[0], last = list[list.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !drawer.hidden) { e.preventDefault(); closeAiDrawer(); }
    });
  }
  const aiForm = $('wisaa-ai-form');
  let pendingOp = null;
  aiForm?.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = aiForm.querySelector('button[type=submit]'); busy(btn, true);
    const body = {prompt: valOrSample('wisaa-ai-input'), skill: $('wisaa-ai-skill').value, evidence: $('wisaa-ai-evidence').value};
    const key = JSON.stringify(body);
    if (!pendingOp || pendingOp.key !== key) pendingOp = {key, id: opId()}; // same request after a lost reply reuses the id
    show('wisaa-ai-output', h('p', {class: 'wisaa-muted'}, 'جارٍ الإنشاء والحفظ… (معرّف العملية ' + pendingOp.id + ')'));
    let r;
    try {
      r = await api('/api/wisaa/assistant/workflow', {method: 'POST', body: {...body, operationId: pendingOp.id}});
    } finally {
      busy(btn, false);
    }
    if (!r.ok) { show('wisaa-ai-output', fail(r), r.status === 401 ? h('a', {href: loginHref()}, 'سجّل الدخول') : null); return; }
    const d = r.data;
    const notice = d.providerStatus === 'not_configured' ? alertBox('مزود الذكاء غير مهيأ في هذه البيئة؛ أُنشئت قوالب منظمة غير مولدة بالذكاء — حررها قبل الاستخدام.') : null;
    show('wisaa-ai-output', notice,
      h('p', {}, d.status === 'completed' ? 'حُفظت المسودات:' : 'اكتملت خطوات وتعثرت أخرى (' + (d.lastError || '') + '). أعد الإرسال لاستكمال المتبقي دون تكرار.'),
      h('ul', {}, d.steps.map(s => h('li', {}, s.state === 'saved' ? h('a', {href: s.editUrl}, s.title) : s.titleAr, ' — ', s.state === 'saved' ? (s.generation === 'ai' ? 'مسودة مولدة بالذكاء' : 'قالب') : 'لم تُنشأ بعد'))));
    if (d.status === 'completed') pendingOp = null;
  });

  // ---------- hub ----------
  if (page === 'hub') {
    const arNum = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
    const normHub = s => String(s || '').toLowerCase()
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/[ىئئی]/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ک/g, 'ك')
      .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .trim();
    const resEl = $('wisaa-search-results');
    const inpEl = $('wisaa-smart-search-input');
    const initialCuratedNodes = resEl ? [...resEl.childNodes].map(n => n.cloneNode(true)) : [];
    let searchSeq = 0, hubTimer = 0;
    const ignoredFilters = new Set();
    const restoreCurated = () => {
      searchSeq += 1;
      ignoredFilters.clear();
      show('wisaa-search-filters');
      if (resEl && initialCuratedNodes.length) resEl.replaceChildren(...initialCuratedNodes.map(n => n.cloneNode(true)));
    };
    const stripFilter = (rawQ, key, val) => {
      const words = String(rawQ || '').trim().split(/\s+/).filter(Boolean);
      const normWords = words.map(w => normHub(w));
      const stemWords = normWords.map(nw => (nw.startsWith('ال') && nw.length >= 4 ? nw.slice(2) : nw));
      const pats = new Set();
      const addP = p => { const n = normHub(p); if (n) { pats.add(n); if (n.startsWith('ال') && n.length >= 4) pats.add(n.slice(2)); } };
      if (key === 'grade') {
        ['سادس', 'سادسه', 'خامس', 'خامسه', 'رابع', 'رابعه', 'ثالث', 'ثالثه', 'ثاني', 'اول',
         'ابتدائي', 'ابتدائيه', 'متوسط', 'متوسطه', 'ثانوي', 'ثانويه', 'مسارات',
         '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12',
         '1ب', '2ب', '3ب', '4ب', '5ب', '6ب', '1م', '2م', '3م', '1ث', '2ث', '3ث'].forEach(addP);
      } else if (key === 'term') {
        ['ف1', 'ف2', 'فتره', 'اولي', 'ثانيه', 'فصل', 'نهائي', 'نهائيه', 'مركزي', 'مركزيه'].forEach(addP);
      } else if (key === 'subject') {
        String(val || '').split(/[\s/]+/).forEach(addP);
        ['انقليزي', 'انجليزي', 'انكليزي', 'انجليزيه', 'انقليزيه', 'english', 'e', 'رياضايت', 'رياضيات', 'لغتي', 'قراءه', 'عربي', 'عربيه', 'كفايات', 'علوم', 'فيزياء', 'فيزيا', 'كيمياء', 'كيميا', 'احياء', 'احيا', 'اسلامي', 'اسلاميه', 'فقه', 'توحيد', 'اجتماعيات', 'رقميه', 'حاسب'].forEach(addP);
      } else if (key === 'kind') {
        addP(val);
        ['خطه', 'خطط', 'علاجي', 'علاجيه', 'دعم', 'ورقه', 'اوراق', 'عمل', 'واجب', 'شهاده', 'شهادات', 'تكريم', 'شكر', 'تقدير', 'مواصفات', 'جدول', 'بلوم', 'omr', 'تظليل', 'تصحيح', 'كاميرا', 'تميز', 'حوكمة', 'حوكمه', 'مبادره', 'مبادرات', 'تقرير', 'تقارير', 'شواهد', 'شاهد', 'جلسه', 'جلسات', 'حيه', 'مباشر', 'مباشره', 'نور', 'forms', 'فورمز', 'تحليل', 'مختبر', 'كلمات', 'اختبار', 'اختبارات'].forEach(addP);
      }
      const kept = words.filter((w, i) => {
        const nw = normWords[i];
        const st = stemWords[i];
        const prevSt = i > 0 ? stemWords[i - 1] : '';
        if (key === 'grade' && (prevSt === 'فتره' || prevSt === 'فصل') && /^(?:اول|اولي|ثاني|ثانيه|1|2)$/.test(st)) {
          return true;
        }
        if (key === 'term' && prevSt === 'فصل' && /^(?:اول|ثاني|1|2)$/.test(st)) {
          return false;
        }
        return !pats.has(nw) && !pats.has(st);
      });
      return kept.join(' ').trim();
    };
    const run = async (explicitQ = null) => {
      const q = (explicitQ !== null ? String(explicitQ) : String(inpEl?.value || ''))
        .replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '').trim();
      if (!q) { restoreCurated(); return; }
      const my = ++searchSeq;
      const isSingleGradeDigit = /^[1-9\u0661-\u0669\u06F1-\u06F9]$/.test(q);
      const [r, cat] = await Promise.all([
        api('/api/wisaa/search', {method: 'POST', body: {query: q}}),
        (q.length >= 2 || isSingleGradeDigit) ? api('/api/wisaa/catalog/search?q=' + encodeURIComponent(q.slice(0, 120))) : Promise.resolve({ok: true, data: {results: [], total: 0}}),
      ]);
      if (my !== searchSeq) return;
      if (!r.ok) return show('wisaa-search-results', fail(r));
      const labels = {kind: 'النوع', subject: 'المادة', grade: 'الصف', term: 'الفترة'};
      const dym = r.data.didYouMean || cat.data?.didYouMean || null;
      const filterNodes = Object.entries(r.data.filters || {}).filter(([k, v]) => v && !ignoredFilters.has(k)).map(([k, v]) =>
        h('button', {type: 'button', class: 'wisaa-chip', title: 'إزالة الفلتر', onclick: ev => {
          const curVal = inpEl?.value || q;
          const nextQ = stripFilter(curVal, k, v);
          if (!nextQ) {
            if (inpEl) inpEl.value = '';
            restoreCurated();
          } else if (normHub(nextQ) === normHub(curVal)) {
            ignoredFilters.add(k);
            ev.currentTarget.remove();
          } else {
            ignoredFilters.add(k);
            if (inpEl) inpEl.value = nextQ;
            run(nextQ);
          }
        }}, labels[k] + ': ' + v + ' ×')
      );
      if (dym) {
        filterNodes.unshift(h('button', {type: 'button', class: 'wisaa-chip wisaa-chip--accent', onclick: () => {
          ignoredFilters.clear();
          if (inpEl) inpEl.value = dym;
          run(dym);
        }}, 'هل تقصد: ' + dym + '؟'));
      }
      filterNodes.push(h('button', {type: 'button', class: 'wisaa-chip', onclick: () => {
        if (inpEl) inpEl.value = '';
        restoreCurated();
        inpEl?.focus();
      }}, 'مسح البحث ×'));
      show('wisaa-search-filters', filterNodes, r.data.contentNoticeAr ? h('p', {class: 'wisaa-muted'}, r.data.contentNoticeAr) : null);

      const toolNodes = Array.isArray(r.data.results) && r.data.results.length ? [
        h('p', {class: 'wisaa-search-group'}, 'الأدوات والمسارات'),
        h('div', {class: 'wisaa-search-tools'}, r.data.results.map(x => h('article', {class: 'wisaa-card'}, h('h3', {}, x.title), h('p', {class: 'wisaa-muted'}, x.sourceAr), h('a', {class: 'wisaa-btn wisaa-btn-secondary', href: x.href}, 'افتح')))),
      ] : [];
      const nQAr = n => (n === 1 ? 'سؤال واحد' : n === 2 ? 'سؤالان' : n >= 3 && n <= 10 ? arNum(n) + ' أسئلة' : arNum(n) + ' سؤالًا');
      const allModels = !r.data.libraryRequest && cat.ok && Array.isArray(cat.data?.results) ? cat.data.results : [];
      const totalModels = Number(cat.data?.total || allModels.length);
      const models = allModels.slice(0, 6);
      const modelNodes = models.length ? [
        h('p', {class: 'wisaa-search-group'}, 'نماذج مطابقة من المنهج (' + arNum(models.length) + (totalModels > models.length ? ' من ' + arNum(totalModels) : '') + ')'),
        h('div', {class: 'wisaa-search-models'}, models.map(m => h('article', {class: 'wisaa-card wisaa-search-model'},
          h('h3', {}, m.title),
          h('p', {class: 'wisaa-muted'}, [m.gradeAr, m.subjectAr, m.unitAr, m.count ? nQAr(m.count) : ''].filter(Boolean).join(' · ')),
          h('div', {class: 'wisaa-actions-row'},
            h('a', {class: 'wisaa-btn wisaa-btn-primary', href: m.href + '/play'}, 'ابدأ التدريب'),
            h('a', {class: 'wisaa-btn wisaa-btn-secondary', href: m.href}, 'تفاصيل النموذج'))))),
      ] : [];
      const initList = Array.isArray(r.data.initiatives) ? r.data.initiatives : [];
      const initNodes = initList.length ? [
        h('p', {class: 'wisaa-search-group'}, 'المبادرات التفاعلية'),
        h('div', {class: 'wisaa-search-tools'}, initList.map(it => h('article', {class: 'wisaa-card'}, h('h3', {}, it.title), h('p', {class: 'wisaa-muted'}, it.subjectAr + ' · ' + it.gradeAr), h('a', {class: 'wisaa-btn wisaa-btn-secondary', href: it.href}, 'افتح المبادرة')))),
      ] : [];
      const wtList = Array.isArray(r.data.wordTopics) ? r.data.wordTopics : [];
      const wtNodes = wtList.length ? [
        h('p', {class: 'wisaa-search-group'}, 'مختبر الكلمات الإنجليزية'),
        h('div', {class: 'wisaa-search-tools'}, wtList.map(wt => h('article', {class: 'wisaa-card'},
          h('h3', {}, (wt.emoji ? wt.emoji + ' ' : '') + wt.title),
          h('p', {class: 'wisaa-muted'}, 'مختبر الكلمات الإنجليزية — بطاقات وتدريب'),
          h('a', {class: 'wisaa-btn wisaa-btn-secondary', href: wt.href}, 'افتح الموضوع')))),
      ] : [];
      const nodes = [...toolNodes, ...modelNodes, ...initNodes, ...wtNodes];
      if (!nodes.length) {
        show('wisaa-search-results', h('div', {class: 'wisaa-empty-state'},
          h('p', {class: 'wisaa-muted'}, r.data.noMatchSuggestionAr || 'لا توجد نتائج مطابقة لهذا البحث.'),
          h('div', {class: 'wisaa-actions-row'},
            r.data.libraryRequest ? h('a',{class:'wisaa-btn wisaa-btn-primary',href:r.data.libraryRequest.href},'ابحث في '+r.data.libraryRequest.label+' المكتبة') : h('a', {class: 'wisaa-btn wisaa-btn-primary', href: '/wisaa/create'}, 'أنشئ اختبارًا جديدًا'),
            r.data.libraryRequest ? null : h('a', {class: 'wisaa-btn wisaa-btn-secondary', href: '/wisaa/browse'}, 'تصفّح كل النماذج'))));
      } else {
        show('wisaa-search-results', nodes);
      }
    };
    const libraryLink=document.createElement('a');
    libraryLink.href='/wisaa/archive';
    libraryLink.textContent='البحث في التجميعات والملخصات ←';
    libraryLink.className='wisaa-btn wisaa-btn-secondary';
    function openArchive(e){
      const query=inpEl?.value.trim();
      if (!query || query.length>100 || e.ctrlKey || e.metaKey || e.shiftKey) return;
      try { sessionStorage.setItem('wisaa.archive.once',query) } catch { return }
      e.preventDefault();
      location.assign('/wisaa/archive#mode=exam&type=all&grade=0&term=0');
      return true;
    }
    libraryLink.addEventListener('click',openArchive);
    $('wisaa-smart-search-form')?.after(libraryLink);
    $('wisaa-smart-search-form')?.addEventListener('submit', e => {
      if(/مركزي|تجميع|ملخص|تشخيصي|فتري/.test(inpEl?.value||'') && openArchive(e))return;
      e.preventDefault();
      clearTimeout(hubTimer);
      ignoredFilters.clear();
      const val = (inpEl?.value || '').trim();
      if (!val) {
        const sample = inpEl?.dataset?.sample || '';
        if (sample && inpEl) { inpEl.value = sample; run(sample); }
        else restoreCurated();
        return;
      }
      run(val);
    });
    inpEl?.addEventListener('input', () => {
      clearTimeout(hubTimer);
      ignoredFilters.clear();
      const val = (inpEl.value || '').replace(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, '').trim();
      if (!val) { restoreCurated(); return; }
      hubTimer = setTimeout(() => run(val), 220);
    });
    // Preserve SSR curatedCards on initial page load — only search when user interacts!
    // «استأنف»: the learner's last /wisaa/learn session, otherwise the latest catalog attempt saved on this device.
    try {
      const el = $('wisaa-resume');
      const last = JSON.parse(localStorage.getItem('wisaa_learn_last') || 'null');
      const lib = JSON.parse(localStorage.getItem('wisaa_library_v1') || 'null');
      const recent = lib && Array.isArray(lib.history) ? lib.history.find(x => x && typeof x.modelId === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(x.modelId)) : null;
      if (el && last) { el.hidden = false; show(el, h('a', {href: '/wisaa/learn', class: 'wisaa-btn wisaa-btn-secondary'}, 'استأنف التدريب')); }
      else if (el && recent) {
        el.hidden = false;
        show(el, h('a', {href: '/wisaa/model/' + encodeURIComponent(recent.modelId) + '/play', class: 'wisaa-btn wisaa-btn-secondary'}, 'استأنف: ' + String(recent.title || 'آخر نموذج تدرّبت عليه').slice(0, 80)),
          Number.isFinite(recent.pct) ? h('span', {class: 'wisaa-muted'}, ' آخر نتيجة ' + arNum(Math.round(recent.pct)) + '٪') : null);
      }
    } catch {}
  }

  // ---------- account / sign-in (/wisaa/login) ----------
  if (page === 'login') {
    const box = $('wisaa-login-state');
    const next = safeNext(new URLSearchParams(location.search).get('next'));
    const NEXT_LABEL = [[/^\/wisaa\/create/, 'أنشئ نموذجك'], [/^\/wisaa\/studio/, 'استوديو الاختبارات'], [/^\/wisaa\/library/, 'مكتبتي'], [/^\/wisaa\/my/, 'نماذجي'], [/^\/wisaa\/grading/, 'التصحيح والجلسات'], [/^\/wisaa\/reports/, 'التقارير والشواهد'], [/^\/wisaa\/analytics/, 'النتائج والخطط'], [/^\/wisaa\/teacher-tools/, 'سجلات المعلم'], [/^\/wisaa\/home/, 'الرئيسية']];
    const nextLabel = n => (NEXT_LABEL.find(([re]) => re.test(n)) || [null, 'الصفحة التي كنت فيها'])[1];
    function guestView(msg) {
      const btn = h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-primary wisaa-login-google', id: 'wisaa-login-google'}, 'الدخول بحساب Google');
      const out = h('div', {id: 'wisaa-login-msg', 'aria-live': 'polite'});
      btn.addEventListener('click', async () => {
        busy(btn, true);
        show(out, h('p', {class: 'wisaa-muted'}, 'جارٍ فتح تسجيل الدخول باستخدام Google…'));
        try { sessionStorage.setItem(LOGIN_NEXT_KEY, JSON.stringify({next: next || '/wisaa/library', at: Date.now()})); } catch {}
        let res = null, data = {};
        try {
          res = await fetch('/api/classroom/auth/start', {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'}, body: '{}'});
          data = await res.clone().json().catch(async () => ({error: await res.text().catch(() => '')}));
        } catch { res = null; }
        let google = null;
        try { google = res && res.ok && typeof data.url === 'string' ? new URL(data.url) : null; } catch { google = null; }
        if (google && google.origin === 'https://accounts.google.com' && !google.username && !google.password && google.pathname === '/o/oauth2/v2/auth' && google.searchParams.get('redirect_uri') === location.origin + '/api/classroom/auth/callback') {
          location.assign(google.href);
          return;
        }
        busy(btn, false);
        const localQa = /local_qa_no_google_login_use_qa_teacher_page/.test(String(data.error || ''));
        show(out, alertBox(localQa
          ? 'هذه بيئة تحقق محلية لا تتصل بـ Google. استخدم بوابة الدخول التجريبي المحلية، ثم ارجع إلى هذه الصفحة.'
          : res && res.status === 429 ? 'محاولات كثيرة متتالية. انتظر قليلًا ثم أعد المحاولة.' : 'تعذّر بدء تسجيل الدخول الآن. جرّب صفحة دخول المعلم مباشرة.'),
        h('p', {}, localQa ? h('a', {href: '/qa-teacher.html'}, 'بوابة الدخول التجريبي المحلية') : h('a', {href: '/classroom'}, 'صفحة دخول المعلم')));
      });
      show(box,
        h('p', {class: 'wisaa-login-lead'}, 'سجّل الدخول بحساب Google لتحفظ نماذجك واختباراتك في مكتبتك، وتتابع التصحيح والتقارير من أي جهاز.'),
        next ? h('p', {class: 'wisaa-login-next'}, 'بعد الدخول نعيدك إلى: ', h('strong', {}, nextLabel(next))) : null,
        msg ? alertBox(msg) : null,
        btn, out,
        h('ul', {class: 'wisaa-login-notes'},
          h('li', {}, 'الدخول عبر بوابة دخول المعلم نفسها في المنصة؛ لا نطلب كلمة مرور ولا نحفظها.'),
          h('li', {}, 'بعد اختيار حسابك تفتح صفحة الفصل؛ عُد إلى وِساع وسننقلك تلقائيًا إلى الصفحة التي طلبتها خلال ٣٠ دقيقة.'),
          h('li', {}, 'الطلاب لا يحتاجون حسابًا: التدريب والحل متاحان دون تسجيل.')));
    }
    function signedInView() {
      const school = me.schoolId ? (me.memberships || []).find(x => x.schoolId === me.schoolId) : null;
      const scopeText = me.schoolId ? SCHOOL_LABEL(school || {role: me.role}) : 'مساحتي الشخصية';
      const ent = me.entitlements;
      const logout = h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', id: 'wisaa-logout'}, 'تسجيل الخروج');
      const out = h('div', {'aria-live': 'polite'});
      logout.addEventListener('click', () => logoutNow(logout, out));
      show(box,
        h('div', {class: 'wisaa-login-who'},
          h('strong', {class: 'wisaa-login-name', id: 'wisaa-login-name'}, 'مرحبًا ' + (me.name || 'بك')),
          h('span', {class: 'wisaa-badge wisaa-badge--teal'}, scopeText),
          me.admin ? h('span', {class: 'wisaa-badge wisaa-badge--amber', id: 'wisaa-admin-badge'}, 'مشرف المنصة') : null,
          ent ? h('span', {class: 'wisaa-badge ' + (ent.tier === 'expired' ? 'wisaa-badge--amber' : 'wisaa-badge--teal')}, TIER_AR[ent.tier] || ent.tier) : null),
        next ? h('a', {class: 'wisaa-btn wisaa-btn-primary', href: next}, 'تابع إلى: ' + nextLabel(next)) : null,
        h('div', {class: 'wisaa-login-links'},
          h('a', {class: 'wisaa-list-card', href: '/wisaa/teacher-tools#lib-card'}, h('span', {}, h('strong', {}, 'اختباراتي والتجميعات'), h('small', {}, 'محرر الموارد والإصدارات ونسخ الزملاء المحفوظة في حسابك'))),
          h('a', {class: 'wisaa-list-card', href: '/wisaa/studio'}, h('span', {}, h('strong', {}, 'استوديو الاختبارات'), h('small', {}, 'بناء النماذج المتعددة والتسليم'))),
          h('a', {class: 'wisaa-list-card', href: '/wisaa/create'}, h('span', {}, h('strong', {}, 'أنشئ نموذجك'), h('small', {}, 'معالج من ثلاث مراحل'))),
          h('a', {class: 'wisaa-list-card', href: '/wisaa/my'}, h('span', {}, h('strong', {}, 'نماذجي'), h('small', {}, 'ما أنشأته ونشرته'))),
          me.admin ? h('a', {class: 'wisaa-list-card', href: '/wisaa/teacher-tools'}, h('span', {}, h('strong', {}, 'إشراف المنصة والمكتبة'), h('small', {}, 'مراجعة محتوى المجتمع ومؤشرات التشغيل (دون بيانات طلاب)'))) : null,
          me.admin ? h('a', {class: 'wisaa-list-card', href: '/wisaa/review'}, h('span', {}, h('strong', {}, 'تحكيم ومراجعة المحتوى'), h('small', {}, 'الاعتماد البشري لبنك الأسئلة'))) : null),
        h('div', {class: 'wisaa-actions-row'}, logout), out);
    }
    show(box, h('p', {class: 'wisaa-muted'}, 'جارٍ التحقق من حالة الدخول…'));
    accountReady.then(() => (me ? signedInView() : guestView()));
  }

  // ---------- studio ----------
  let parsedItems = [], builtForms = null;
  if (page === 'studio') {
    const stepPills = [...document.querySelectorAll('.wisaa-stepper .wisaa-step-pill')];
    const setStudioStep = idx => stepPills.forEach((p, i) => p.classList.toggle('is-active', i <= idx));
    const modeCards = [...document.querySelectorAll('[data-studio-mode]')];
    modeCards.forEach(card => card.addEventListener('click', () => {
      modeCards.forEach(c => { const on = c === card; c.classList.toggle('is-selected', on); c.setAttribute('aria-pressed', String(on)); });
      const m = card.dataset.studioMode;
      if (m === 'exam') {
        if ($('studio-form-count')) $('studio-form-count').value = '4';
        setStudioStep(0);
        $('studio-topic')?.focus();
      } else if (m === 'worksheet') {
        if ($('studio-form-count')) $('studio-form-count').value = '1';
        setStudioStep(0);
        $('studio-topic')?.focus();
      } else if (m === 'paste') {
        setStudioStep(0);
        $('studio-gen-prompt-btn')?.click();
        $('studio-paste-in')?.focus();
      } else if (m === 'remedial') {
        setStudioStep(2);
        $('studio-load-asm-btn')?.click();
        $('studio-saved-out')?.scrollIntoView({behavior: 'smooth', block: 'center'});
      }
    }));
    $('studio-gen-prompt-btn').addEventListener('click', async () => {
      const r = await api('/api/wisaa/content/prompt', {method: 'POST', body: {grade: valOrSample('studio-grade-subject'), topic: valOrSample('studio-topic'), count: Number($('studio-count').value), types: ['mcq', 'true_false', 'numeric']}});
      $('studio-prompt-out').value = r.ok ? r.data.prompt : '';
    });
    $('studio-parse-btn').addEventListener('click', async () => {
      const r = await api('/api/wisaa/content/parse', {method: 'POST', body: {rawText: valOrSample('studio-paste-in')}});
      if (!r.ok) return show('studio-parse-out', fail(r));
      parsedItems = r.data.items || [];
      if (parsedItems.length) setStudioStep(1);
      $('studio-build-forms-btn').disabled = !parsedItems.length;
      if ($('studio-save-bank-btn')) $('studio-save-bank-btn').disabled = !parsedItems.length;
      if ($('studio-save-asm-btn')) $('studio-save-asm-btn').disabled = !parsedItems.length;
      if ($('studio-forms-export-btn')) $('studio-forms-export-btn').disabled = !parsedItems.length;
      show('studio-parse-out', h('p', {}, 'أسئلة صالحة للمراجعة: ' + parsedItems.length + ' (مسودات حتى تعتمدها).'),
        r.data.issues?.length ? alertBox('تحتاج تصحيحًا قبل الاستخدام: ' + r.data.issues.map(i => i.messageAr).join(' | ')) : null,
        h('ol', {}, parsedItems.map(q => h('li', {}, q.stem, h('span', {class: 'wisaa-muted'}, ' — المفتاح: ' + formatQuestionKeyAr(q))))));
    });
    $('studio-save-bank-btn')?.addEventListener('click', async e => {
      if (!parsedItems.length) return;
      const btn = e.currentTarget;
      busy(btn, true);
      let okCount = 0, lastErr = null;
      try {
        for (const q of parsedItems) {
          const r = await api('/api/wisaa/bank/questions', {method: 'POST', body: {...q, subject: valOrSample('studio-grade-subject')}});
          if (r.ok) okCount++; else lastErr = r;
        }
      } finally {
        busy(btn, false);
      }
      show('studio-saved-out', okCount ? alertBox('حُفظ ' + okCount + ' سؤالًا في بنكك الدائم.', 'ok') : fail(lastErr));
    });
    const normalizePool = list => list.map(q => Array.isArray(q.options) && q.options.length
      ? ({...q, answerKey: (q.options.find(o => o.text === String(q.answerKey)) || {}).id || q.answerKey})
      : q);
    async function loadAssessmentSubmissions(assessmentId) {
      const sec = $('studio-submissions-section');
      if (sec) sec.hidden = false;
      show('studio-submissions-out', h('p', {class: 'wisaa-muted'}, 'جارٍ تحميل التسليمات…'));
      show('studio-intervention-out');
      const r = await api('/api/wisaa/assessments/' + encodeURIComponent(assessmentId) + '/submissions');
      if (!r.ok) return show('studio-submissions-out', fail(r));
      const d = r.data;
      if(d.aggregateOnly) return show('studio-submissions-out',alertBox(d.noteAr),
        !d.suppressed && noorFinite(d.cohortSummary?.stats?.equalWeightPercentMean)
          ? h('p',{},'متوسط المجموعة '+arNum(d.cohortSummary.stats.equalWeightPercentMean)+'٪') : null);
      const recoveryBox = h('div',{class:'wisaa-subcard wisaa-mt'});
      const recoveryList = h('div',{class:'wisaa-stack', 'aria-live':'polite'});
      recoveryBox.append(h('strong',{},'استرداد محاولة طالب'),h('p',{class:'wisaa-muted'},'للمعلم المخوّل: تحقّق من صاحب المحاولة قبل إصدار رمز ينقل اعتمادها لجهاز آخر. يبقى الوقت والإجابات والنموذج كما هي.'),h('button',{type:'button',class:'wisaa-btn wisaa-btn-secondary',onclick:async ev=>{
        busy(ev.currentTarget,true);
        const sessions = await api('/api/wisaa/assessments/'+encodeURIComponent(assessmentId)+'/sessions');
        busy(ev.currentTarget,false);recoveryList.textContent='';
        if(!sessions.ok){recoveryList.append(fail(sessions));return;}
        if(!sessions.data.sessions?.length){recoveryList.append(h('p',{},'لا توجد محاولات بدأها الطلاب بعد.'));return;}
        sessions.data.sessions.forEach(session=>{
          const row=h('div',{class:'wisaa-subcard'}),reason=h('input',{class:'wisaa-input',maxlength:'500',placeholder:'سبب الاسترداد (٨ أحرف على الأقل)','aria-label':'سبب استرداد محاولة '+session.studentName});
          const verified=h('input',{type:'checkbox'}),out=h('div',{'aria-live':'polite'});
          row.append(h('strong',{},session.studentName+' — النموذج '+session.formCode+(session.submittedAt?' — مسلّمة':' — بدأت')),h('p',{},session.studentRef?'معرّف الطالب: '+session.studentRef:''),reason,h('label',{},verified,' تحققت من هوية صاحب هذه المحاولة'),h('button',{type:'button',class:'wisaa-btn wisaa-btn-secondary',onclick:async event=>{
            busy(event.currentTarget,true);
            const issued=await api('/api/wisaa/assessments/'+encodeURIComponent(assessmentId)+'/sessions/recover',{method:'POST',body:{studentKey:session.studentKey,reason:reason.value,identityVerified:verified.checked}});
            busy(event.currentTarget,false);out.textContent='';
            if(!issued.ok){out.append(fail(issued));return;}
            const code=h('input',{class:'wisaa-input wisaa-code-input',readonly:true,value:issued.data.recoveryCode,'aria-label':'رمز الاسترداد لمرة واحدة'});
            out.append(alertBox(issued.data.messageAr,'ok'),code,h('p',{class:'wisaa-muted'},'ينتهي الرمز: '+new Date(issued.data.expiresAt).toLocaleTimeString('ar-SA')));
            code.focus();code.select();
          }},'إبطال الاعتماد السابق وإصدار رمز'),out);
          recoveryList.append(row);
        });
      }},'عرض المحاولات للاسترداد'),recoveryList);
      const stats = d.cohortSummary?.stats || {};
      const counts = d.cohortSummary?.counts || {};
      const connectBtn = h('button', {
        type: 'button',
        class: 'wisaa-btn wisaa-btn-primary',
        disabled: !d.gradedSubmissionsCount,
        onclick: async ev => {
          const btn = ev.currentTarget;
          busy(btn, true);
          let cr;
          try {
            cr = await connectIntervention(d.interventionPayload);
          } finally {
            busy(btn, false);
          }
          if (!cr.ok) return show('studio-intervention-out', ...interventionFailure(cr, () => loadAssessmentSubmissions(assessmentId)));
          const b = cr.data;
          const qs = me?.schoolId ? '?school=' + encodeURIComponent(me.schoolId) : '';
          show('studio-intervention-out',
            alertBox(b.operation?.replayed ? 'هذه الحزمة محفوظة مسبقًا؛ أُعيد فتحها دون تكرار الخطة أو التقرير.' : 'أُنشئت الخطة العلاجية وكراسة الطالب ومسودة التقرير بمؤشرات مقفلة من نتائج هذا الاختبار.', 'ok'),
            h('div', {class: 'wisaa-actions-row'},
              h('a', {class: 'wisaa-btn wisaa-btn-secondary', href: '/api/wisaa/plans/' + encodeURIComponent(b.plan.id) + '/workbook.docx' + qs}, 'تنزيل كراسة الطالب (Word — خالية من المفاتيح)'),
              h('a', {class: 'wisaa-btn wisaa-btn-ghost', href: '/wisaa/reports?reportId=' + encodeURIComponent(b.report.id)}, 'افتح مسودة التقرير (' + b.report.id.slice(-6) + ')')));
        },
      }, 'بناء خطة علاجية وكراسة طالب Word وتقرير موثّق من نتائج هذا الاختبار');

      function manualGradeBox(sub, item, subRes = null) {
        const target = subRes || item;
        const maxPts = Number(target.maxPoints || 0);
        const isGradedManual = target.status === 'graded_manual' && target.earnedPoints !== null && target.earnedPoints !== undefined;
        const scoreIn = h('input', {type: 'number', min: '0', max: String(maxPts), step: '0.5', class: 'wisaa-input', value: isGradedManual ? String(target.earnedPoints) : '', placeholder: '0 — ' + maxPts, 'aria-label': 'الدرجة اليدوية'});
        const reasonIn = h('input', {type: 'text', class: 'wisaa-input', value: target.gradingReason || '', placeholder: 'تعليل الدرجة وفق المعيار (إلزامي للتدقيق)', 'aria-label': 'تعليل الدرجة اليدوية'});
        const msgBox = h('div', {'aria-live': 'polite'});
        const rawResp = subRes
          ? (item.response && typeof item.response === 'object' ? item.response[subRes.subQuestionId] : null)
          : item.response;
        const respText = (rawResp === null || rawResp === undefined || rawResp === '')
          ? ''
          : (typeof rawResp === 'string' ? rawResp : JSON.stringify(rawResp));
        const badgeText = isGradedManual
          ? ('مصحح يدويًا: ' + target.earnedPoints + ' / ' + maxPts)
          : (target.status === 'omitted' ? 'بانتظار التصحيح اليدوي (لم يكتب الطالب إجابة)' : 'بانتظار التصحيح اليدوي');
        return h('div', {class: 'wisaa-subcard'},
          h('strong', {}, (subRes ? ('بند فرعي ' + subRes.subQuestionId + ': ' + (subRes.stem || '')) : ('سؤال #' + item.slot + ': ' + (item.stem || item.questionId)))),
          ' ',
          h('span', {class: 'wisaa-badge ' + (isGradedManual ? 'wisaa-badge--emerald' : 'wisaa-badge--amber')}, badgeText),
          h('p', {}, 'إجابة الطالب: ', h('span', {class: 'wisaa-muted'}, respText || '— لا توجد إجابة مكتوبة —')),
          Array.isArray(target.rubric) && target.rubric.length ? h('p', {class: 'wisaa-muted'}, 'معيار التصحيح: ' + target.rubric.map(rb => rb.criterion + ' (' + rb.max + ')').join(' · ')) : null,
          h('div', {class: 'wisaa-form-grid'}, h('label', {}, 'الدرجة (من ' + maxPts + ')', scoreIn), h('label', {}, 'سبب/تعليل التقدير', reasonIn)),
          h('button', {
            type: 'button',
            class: 'wisaa-btn wisaa-btn-secondary',
            onclick: async ev => {
              const rawScore = scoreIn.value.trim();
              if (!rawScore) return show(msgBox, alertBox('أدخل الدرجة الرقمية أولًا قبل الاعتماد.'));
              const btn = ev.currentTarget;
              busy(btn, true);
              let gr;
              try {
                gr = await api('/api/wisaa/assessments/' + encodeURIComponent(assessmentId) + '/submissions/' + encodeURIComponent(sub.id) + '/grade', {
                  method: 'POST',
                  body: {itemScores: [{questionId: item.questionId, ...(subRes ? {subQuestionId: subRes.subQuestionId} : {}), earnedPoints: Number(rawScore), reason: reasonIn.value}]},
                });
              } finally {
                busy(btn, false);
              }
              if (!gr.ok) return show(msgBox, fail(gr));
              loadAssessmentSubmissions(assessmentId);
            },
          }, 'اعتماد الدرجة اليدوية'),
          msgBox);
      }

      function openSkillInterventionBuilder(skillEntry) {
        const defaultDue = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
        const titleInp = h('input', {class: 'wisaa-input', value: 'تدخل علاجي لمهارة: ' + skillEntry.skillId});
        const skillInp = h('input', {class: 'wisaa-input', value: skillEntry.skillId});
        const ownerInp = h('input', {class: 'wisaa-input', value: me?.name || 'المعلم المسؤول', placeholder: 'المسؤول عن التنفيذ'});
        const dueInp = h('input', {class: 'wisaa-input', type: 'date', value: defaultDue, 'aria-label': 'موعد إعادة القياس'});
        const stepsTa = h('textarea', {class: 'wisaa-textarea', rows: '3'}, [
          'مراجعة المفهوم الأساسي في مهارة «' + skillEntry.skillId + '» بمثال محلول.',
          'تطبيق تدريب موجّه مع تغذية راجعة فورية للطلاب المتأثرين.',
          'تطبيق بطاقة خروج مستقلة بلا تلميح في موعد إعادة القياس.',
        ].join('\n'));
        const saveBtn = h('button', {
          type: 'button',
          class: 'wisaa-btn wisaa-btn-primary',
          onclick: async ev => {
            const btn = ev.currentTarget;
            busy(btn, true);
            const focusSkill = skillInp.value.trim() || skillEntry.skillId;
            const steps = stepsTa.value.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
            let cr;
            try {
              cr = await connectIntervention({
                  ...d.interventionPayload,
                  title: titleInp.value.trim() || ('تدخل علاجي: ' + focusSkill),
                  planTitle: titleInp.value.trim() || ('خطة علاجية لمهارة: ' + focusSkill),
                  focusSkills: [focusSkill],
                  assignedTo: ownerInp.value.trim() || undefined,
                  dueDate: dueInp.value || undefined,
                  remedialActivities: [{
                    id: 'act_rem_focus_1',
                    skill: focusSkill,
                    title: 'نشاط علاجي موجّه: ' + focusSkill,
                    objective: 'رفع إتقان الطلاب المتأثرين (' + skillEntry.affectedStudentCount + ') في مهارة «' + focusSkill + '».',
                    estimatedMinutes: 20,
                    steps: steps.length ? steps : ['مثال محلول', 'تدريب موجّه', 'تحقق مستقل'],
                    practicePrompts: ['تدريب مستقل على مهارة «' + focusSkill + '» دون تلميح.'],
                  }],
              });
            } finally {
              busy(btn, false);
            }
            if (!cr.ok) return show('studio-intervention-out', ...interventionFailure(cr, () => loadAssessmentSubmissions(assessmentId)));
            const b = cr.data;
            const qs = me?.schoolId ? '?school=' + encodeURIComponent(me.schoolId) : '';
            show('studio-intervention-out',
              alertBox('أُنشئ التدخل العلاجي القابل للتعديل لمهارة «' + focusSkill + '»' + (dueInp.value ? (' بموعد إعادة قياس: ' + dueInp.value) : '') + '.', 'ok'),
              h('div', {class: 'wisaa-actions-row'},
                h('a', {class: 'wisaa-btn wisaa-btn-secondary', href: '/api/wisaa/plans/' + encodeURIComponent(b.plan.id) + '/workbook.docx' + qs}, 'تنزيل كراسة الطالب (Word — خالية من المفاتيح)'),
                h('a', {class: 'wisaa-btn wisaa-btn-ghost', href: '/wisaa/analytics'}, 'إدارة الخطط وإعادة القياس'),
                h('a', {class: 'wisaa-btn wisaa-btn-ghost', href: '/wisaa/reports?reportId=' + encodeURIComponent(b.report.id)}, 'افتح مسودة التقرير (' + b.report.id.slice(-6) + ')')));
          },
        }, 'إنشاء التدخل العلاجي وكراسة Word والتقرير الموثّق');
        show('studio-intervention-out',
          h('div', {class: 'wisaa-subcard', id: 'uxb-skill-intervention-drawer'},
            h('h3', {}, 'نقل المهارة المفقودة إلى تدخل علاجي قابل للتعديل'),
            h('p', {class: 'wisaa-muted'}, 'الطلاب المتأثرون (' + skillEntry.affectedStudentCount + '): ' + (skillEntry.affectedStudents || []).map(s => s.name + (s.score !== null && s.maxScore ? ' (' + s.score + '/' + s.maxScore + ')' : '')).join('، ')),
            h('div', {class: 'wisaa-form-grid'},
              h('label', {}, 'عنوان التدخل العلاجي', titleInp),
              h('label', {}, 'المهارة المستهدفة', skillInp),
              h('label', {}, 'المسؤول عن التنفيذ', ownerInp),
              h('label', {}, 'موعد إعادة القياس المستقلة', dueInp),
              h('label', {class: 'wisaa-field-full'}, 'خطوات التدخل القابلة للتعديل (سطر لكل خطوة)', stepsTa)),
            h('div', {class: 'wisaa-actions-row wisaa-mt'}, saveBtn)));
      }

      const paperNameIn = h('input', {class: 'wisaa-input', placeholder: 'اسم الطالب'});
      const paperRefIn = h('input', {class: 'wisaa-input', placeholder: 'معرّف الطالب (اختياري)'});
      const paperModeSel = h('select', {class: 'wisaa-input', 'aria-label': 'نوع التسجيل'},
        h('option', {value: 'absent'}, 'غائب (دون احتساب صفر)'),
        h('option', {value: 'unrecorded'}, 'لم يُرصد بعد'),
        h('option', {value: 'exempt'}, 'معفى'),
        h('option', {value: 'paper_omr'}, 'درجة ورقية / ورقة التظليل (OMR) معتمدة'));
      const paperScoreIn = h('input', {class: 'wisaa-input', type: 'number', min: '0', step: '0.5', placeholder: 'الدرجة الورقية (للورقي فقط)'});
      const paperMaxIn = h('input', {class: 'wisaa-input', type: 'number', min: '1', step: '0.5', value: String(d.assessment.maxPoints || 10), placeholder: 'الدرجة العظمى'});
      const paperMsg = h('div', {'aria-live': 'polite'});
      const paperRecorderBox = h('details', {class: 'wisaa-details wisaa-mt'},
        h('summary', {}, 'تسجيل غياب أو نتيجة ورقية (ورقة التظليل OMR) في كشف هذا الاختبار'),
        h('div', {class: 'wisaa-form-grid'},
          h('label', {}, 'اسم الطالب', paperNameIn),
          h('label', {}, 'المعرّف', paperRefIn),
          h('label', {}, 'الحالة / النوع', paperModeSel),
          h('label', {}, 'الدرجة (للورقي فقط)', paperScoreIn),
          h('label', {}, 'الدرجة العظمى', paperMaxIn)),
        h('button', {
          type: 'button',
          class: 'wisaa-btn wisaa-btn-secondary',
          onclick: async ev => {
            const btn = ev.currentTarget;
            busy(btn, true);
            const mode = paperModeSel.value;
            const payload = mode === 'paper_omr'
              ? {submissionKind: 'paper_omr', studentName: paperNameIn.value, studentRef: paperRefIn.value || undefined, score: Number(paperScoreIn.value), maxPoints: Number(paperMaxIn.value) || d.assessment.maxPoints || 10, teacherVerified: true}
              : {submissionKind: 'roster_status', attendanceStatus: mode, studentName: paperNameIn.value, studentRef: paperRefIn.value || undefined, maxPoints: Number(paperMaxIn.value) || d.assessment.maxPoints || 10};
            let pr;
            try {
              pr = await api('/api/wisaa/assessments/' + encodeURIComponent(assessmentId) + '/paper-submission', {method: 'POST', body: payload});
            } finally {
              busy(btn, false);
            }
            if (!pr.ok) return show(paperMsg, fail(pr));
            loadAssessmentSubmissions(assessmentId);
          },
        }, 'حفظ في كشف الاختبار'),
        paperMsg);

      const eqMeanStr = stats.equalWeightPercentMean !== null && stats.equalWeightPercentMean !== undefined ? (stats.equalWeightPercentMean + '%') : '—';
      const pooledStr = stats.totalPointsRatioPercent !== null && stats.totalPointsRatioPercent !== undefined
        ? (stats.totalPointsRatioPercent + '%' + (stats.totalPossible > 0 ? ' (' + stats.totalEarned + '/' + stats.totalPossible + ')' : ''))
        : '—';
      const studioChartHost = h('div', {class: 'wchart-mount wisaa-mt'});
      if (window.WisaaCharts && d.gradedSubmissionsCount > 0) {
        const subScores = (d.submissions || []).filter(x => noorFinite(x.percent)).map(x => Number(x.percent)).filter(v => v >= 0 && v <= 100);
        window.WisaaCharts.renderAnalyticsSuite(studioChartHost, {
          mastery: (d.excellenceStudents || []).length,
          practice: (d.averageStudents || []).length,
          support: (d.supportStudents || []).length,
          absent: (counts.absent ?? 0) + (counts.unrecorded ?? 0),
          scores: subScores,
          groups: {
            excellence: d.excellenceStudents || [],
            practice: d.averageStudents || [],
            support: d.supportStudents || [],
          },
        });
      }

      const csvSubsUrl = '/api/wisaa/assessments/' + encodeURIComponent(d.assessment.id) + '/submissions?format=csv' + (me?.schoolId ? '&school=' + encodeURIComponent(me.schoolId) : '');
      const csvSubsBtn = d.submissions.length
        ? h('a', {
            class: 'wisaa-btn wisaa-btn-ghost',
            href: csvSubsUrl,
            download: 'wisaa-exam-submissions-' + (d.assessment.shareCode || 'export') + '.csv',
          }, 'تصدير التسليمات CSV (Excel)')
        : null;

      show('studio-submissions-out',
        h('div', {class: 'wisaa-actions-row'},
          h('strong', {}, d.assessment.title + ' — رمز الطلاب: ', bdiCode(d.assessment.shareCode)),
          h('a', {class: 'wisaa-btn wisaa-btn-ghost', href: '/wisaa/exam?code=' + encodeURIComponent(d.assessment.shareCode)}, 'افتح صفحة اختبار الطالب'),
          csvSubsBtn),
        d.partialSampleWarningAr ? alertBox(d.partialSampleWarningAr) : h('p', {class: 'wisaa-muted'}, d.noteAr),
        studioChartHost.childElementCount ? studioChartHost : null,
        h('div', {class: 'wisaa-table-wrap'}, h('table', {class: 'wisaa-table'}, h('tbody', {},
          h('tr', {}, h('th', {}, 'إجمالي السجلات'), h('td', {}, String(d.totalSubmissions)), h('th', {}, 'مصححة / يدوي / غائب / لم يُرصد'), h('td', {}, d.gradedSubmissionsCount + ' / ' + d.pendingManualSubmissionsCount + ' / ' + (counts.absent ?? 0) + ' / ' + (counts.unrecorded ?? 0))),
          h('tr', {}, h('th', {}, 'متوسط النسب (متساوي الوزن)'), h('td', {}, eqMeanStr), h('th', {}, 'النسبة المجمّعة للنقاط'), h('td', {}, pooledStr)),
          h('tr', {}, h('th', {}, 'المتوسط الحسابي'), h('td', {}, String(stats.mean ?? '—')), h('th', {}, 'دعم / متوسط / تميز'), h('td', {}, d.supportStudents.length + ' / ' + (d.averageStudents?.length || 0) + ' / ' + d.excellenceStudents.length))))),
        Array.isArray(d.missedSkillsSummary) && d.missedSkillsSummary.length
          ? h('div', {class: 'wisaa-subcard wisaa-mt', id: 'studio-missed-skills-box'},
              h('strong', {}, 'المهارات المفقودة في نتائج الاختبار (نقل مباشر إلى تدخل علاجي):'),
              h('div', {class: 'wisaa-stack wisaa-mt'}, d.missedSkillsSummary.map(sk =>
                h('div', {class: 'wisaa-actions-row'},
                  h('span', {class: 'wisaa-badge wisaa-badge--amber'}, sk.skillId + ' (' + sk.affectedStudentCount + ' طالب · ' + sk.missedCount + ' خطأ)'),
                  h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', onclick: () => openSkillInterventionBuilder(sk)}, 'نقل المهارة لتدخل علاجي قابل للتعديل ←')))))
          : null,
        h('div', {class: 'wisaa-actions-row wisaa-mt'}, connectBtn),
        recoveryBox,
        paperRecorderBox,
        d.submissions.length ? h('div', {class: 'wisaa-stack wisaa-mt'}, d.submissions.map(sub => {
          const manualControls = [];
          for (const it of (sub.items || [])) {
            if (Array.isArray(it.subResults)) {
              for (const sr of it.subResults) {
                if (sr.needsManualGrade || sr.status === 'graded_manual' || sr.gradingMode === 'manual') manualControls.push(manualGradeBox(sub, it, sr));
              }
            } else if (it.needsManualGrade || it.status === 'graded_manual' || it.gradingMode === 'manual') {
              manualControls.push(manualGradeBox(sub, it, null));
            }
          }
          const isAtt = ['absent', 'unrecorded', 'exempt'].includes(sub.status);
          const attLabel = ({absent: 'غائب (دون احتساب صفر)', unrecorded: 'لم يُرصد بعد', exempt: 'معفى'})[sub.status] || sub.status;
          const badgeCls = isAtt ? 'wisaa-badge' : (sub.pendingManualCount > 0 ? 'wisaa-badge--amber' : 'wisaa-badge--emerald');
          const badgeContent = isAtt
            ? [attLabel]
            : (sub.pendingManualCount > 0
              ? ['آلي مؤقت: ', bdiCode(sub.provisionalEarned ?? 0, 'w-ltr-iso'), ' · بانتظار ' + arNum(sub.pendingManualCount) + ' يدوي']
              : ['الدرجة النهائية: ', bdiCode(sub.earned + ' / ' + sub.maxPoints, 'w-ltr-iso'), sub.percent !== null ? [' (', bdiCode(sub.percent + '%', 'w-ltr-iso'), ')'] : '']);
          return h('div', {class: 'wisaa-subcard'},
            h('strong', {}, sub.studentName),
            sub.studentRef ? h('span', {class: 'wisaa-muted'}, ' (', bdiCode(sub.studentRef, 'w-ltr-iso'), ')') : null,
            ' ',
            h('span', {class: 'wisaa-badge'}, sub.formCode),
            sub.submissionKind === 'paper_omr' ? h('span', {class: 'wisaa-badge wisaa-badge--teal'}, 'ورقي (ورقة التظليل)') : null,
            h('span', {class: 'wisaa-badge ' + badgeCls}, ...badgeContent),
            manualControls.length ? h('div', {class: 'wisaa-stack wisaa-mt'}, manualControls) : null,
            sub.auditTrail?.length ? h('p', {class: 'wisaa-muted'}, 'سجل التدقيق اليدوي (' + sub.auditTrail.length + '): ' + sub.auditTrail.map(a => (a.subQuestionId ? a.questionId + '/' + a.subQuestionId : a.questionId) + '→' + a.earnedPoints + ' (' + a.reason + ')').join(' | ')) : null);
        })) : h('p', {class: 'wisaa-muted'}, 'لا توجد تسليمات طلاب بعد لهذا الاختبار.'));
      sec?.scrollIntoView({behavior: 'smooth', block: 'nearest'});
    }
    function buildStudioShareKit(a) {
      const shareCode = String(a?.shareCode || '').trim();
      const isSavedActive = Boolean(a?.id && shareCode && a.status === 'assigned' && !a.revokedAt && (!a.expiresAt || Date.now() <= Number(a.expiresAt)));
      if (!isSavedActive) {
        return alertBox('أُخفيت أدوات المشاركة ورمز QR لأن هذا الاختبار غير محفوظ كإصدار نشط مسند للطلاب (مسودة أو مغلق أو ملغى أو منتهي الصلاحية).', 'warn');
      }
      const studentUrl = location.origin + '/wisaa/exam?code=' + encodeURIComponent(shareCode);
      const colleagueUrl = String(a.libraryShareUrl || '').trim();
      const stuCheck = validateShareUrlForStudents(studentUrl, {
        audience: 'student', requireSavedCode: true, saved: true, savedStatus: a.status, revokedAt: a.revokedAt, expiresAt: a.expiresAt,
      });
      const colCheck = colleagueUrl && /[?&]libraryShare=[A-Za-z0-9_-]{43}(?:&|$)/.test(colleagueUrl)
        ? validateShareUrlForStudents(colleagueUrl, {audience: 'colleague', requireSavedCode: false})
        : {allowed:false,url:'',messageAr:'لم تُصدر نسخة محتوى للزميل. احفظ المورد في المكتبة مع مصدره وإقرار حق المشاركة، ثم أنشئ رابط نسخة خاصًا بالمعلم.'};
      let audience = 'student';
      const inviteTa = h('textarea', {class: 'wisaa-textarea wisaa-share-invite-ta', rows: '5', 'aria-label': 'نص الدعوة القابل للمراجعة'});
      const autoFitInviteTa = () => {
        inviteTa.style.height = 'auto';
        inviteTa.style.height = Math.max(116, (inviteTa.scrollHeight || 0) + 6) + 'px';
      };
      inviteTa.addEventListener('input', autoFitInviteTa);
      const shareStatus = h('div', {'aria-live': 'polite'});
      const qrHost = h('div', {class: 'wisaa-mt'});
      const copyLinkBtn = h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', onclick: () => copyText(audience === 'student' ? stuCheck.url : colCheck.url, 'تم نسخ الرابط النظيف.')}, 'نسخ الرابط');
      const copyTextBtn = h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: () => copyText(inviteTa.value, 'تم نسخ نص الدعوة.')}, 'نسخ النص');
      const webShareBtn = h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: async () => {
        const chk = audience === 'student' ? stuCheck : colCheck;
        if (!chk.allowed) return show(shareStatus, alertBox(chk.messageAr, 'warn'));
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
          try {
            await navigator.share({title: a.title || 'اختبار وِساع', text: inviteTa.value, url: chk.url});
            show(shareStatus, alertBox('تم فتح نافذة مشاركة الجهاز بنجاح.', 'ok'));
          } catch (err) {
            show(shareStatus, alertBox(err?.name === 'AbortError' ? 'تم إلغاء المشاركة — لم يُرسَل أي شيء.' : 'تعذّرت المشاركة المباشرة؛ استخدم النسخ أو تنزيل الفهرس.', 'warn'));
          }
        } else {
          await copyText(inviteTa.value, 'المشاركة المباشرة غير مدعومة — تم نسخ النص والرابط.');
        }
      }}, 'مشاركة عبر الجهاز');
      const bundleBtn = h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: () => {
        const bundle = {
          schemaVersion: 'wisaa-share-bundle-index-v1',
          assessmentId: a.id,
          version: a.version || 1,
          title: a.title,
          containsAnswerKeys: false,
          containsPii: false,
          studentChannel: {allowed: stuCheck.allowed, code: stuCheck.code, shareCode: stuCheck.allowed ? shareCode : null, url: stuCheck.allowed ? stuCheck.url : null, warningAr: stuCheck.allowed ? null : stuCheck.messageAr},
          colleagueChannel: {allowed: colCheck.allowed, url: colCheck.allowed ? colCheck.url : null, noteAr: 'رابط نسخة للمعلم المخول يشمل المحتوى والمفتاح؛ الفهرس نفسه لا يتضمن المفاتيح أو بيانات الطلاب.'},
          forms: (a.formsSummary || a.forms || []).map((f, idx) => ({index: idx + 1, formCode: f.formCode, questionCount: f.questionCount, studentDocxRef: '01-student-form-' + (['a', 'b', 'c', 'd'][idx] || (idx + 1)) + '.docx'})),
        };
        download(new Blob([JSON.stringify(bundle, null, 2)], {type: 'application/json;charset=utf-8'}), 'wisaa-share-bundle-index.json');
        uiToast('تم تنزيل فهرس حزمة المشاركة (خالٍ من المفاتيح والبيانات الشخصية).', 'ok');
      }}, 'تنزيل فهرس الحزمة JSON');
      const syncAud = () => {
        const isStu = audience === 'student';
        const chk = isStu ? stuCheck : colCheck;
        copyLinkBtn.disabled = !chk.allowed;
        copyTextBtn.disabled = !chk.allowed;
        webShareBtn.disabled = !chk.allowed;
        inviteTa.value = chk.allowed
          ? (isStu
            ? ('دعوة دخول الاختبار الإلكتروني للطلاب\n' + a.title + '\nرمز الدخول: ' + shareCode + '\nالرابط: ' + chk.url + '\n(محمي: بدون مفاتيح إجابة)')
            : ('نسخة اختبار للمعلم المخول — تشمل المحتوى ومفتاح التصحيح\n' + a.title + '\nالرابط: ' + chk.url))
          : chk.messageAr;
        autoFitInviteTa();
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(autoFitInviteTa);
        show(qrHost, isStu
          ? makeQrCard({label: 'مشاركة الاختبار مع الطلاب عبر رمز QR', url: studentUrl, code: shareCode, copyLabel: 'نسخ رابط الطالب', studentExamShare: true, saved: true, status: a.status, revokedAt: a.revokedAt, expiresAt: a.expiresAt})
          : (colCheck.allowed ? makeQrCard({label: 'رابط نسخة خاصة للمعلم (QR)', url: colleagueUrl, copyLabel: 'نسخ رابط الزميل'}) : h('div',{},alertBox(colCheck.messageAr, 'warn'),h('a',{href:'/wisaa/teacher-tools#lib-card'},'فتح المكتبة وإصدار رابط نسخة'))));
      };
      const stuTab = h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', onclick: () => { audience = 'student'; syncAud(); }}, 'قناة الطالب (مفصولة)');
      const colTab = h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: () => { audience = 'colleague'; syncAud(); }}, 'نسخة الزميل');
      syncAud();
      return h('div', {class: 'wisaa-subcard wisaa-mt', 'data-share-kit': '1'},
        h('div', {class: 'wisaa-actions-row'}, stuTab, colTab, h('span', {class: 'wisaa-badge wisaa-badge--teal'}, 'رابط الطالب منفصل عن نسخة المعلم')),
        qrHost,
        h('label', {class: 'wisaa-mt'}, 'نص الدعوة والمشاركة (مراجعة قبل الإرسال — بلا إرسال تلقائي)', inviteTa),
        h('div', {class: 'wisaa-actions-row wisaa-mt'}, copyLinkBtn, copyTextBtn, webShareBtn, bundleBtn),
        shareStatus);
    }

    $('studio-save-asm-btn')?.addEventListener('click', async e => {
      if (!parsedItems.length) return;
      const btn = e.currentTarget;
      busy(btn, true);
      let r;
      try {
        r = await api('/api/wisaa/assessments', {method: 'POST', body: {title: valOrSample('studio-topic') || 'اختبار وِساع', questions: normalizePool(parsedItems), formCount: Number($('studio-form-count').value) || 4, durationMinutes: Number($('studio-duration').value) || 30, restricted: Boolean($('studio-restricted')?.checked), status: 'assigned'}});
      } finally {
        busy(btn, false);
      }
      if (!r.ok) return show('studio-saved-out', fail(r));
      const a = r.data.assessment;
      const isLocal = isLocalOrUnreachableOrigin(location.origin);
      show('studio-saved-out',
        alertBox('حُفظ الاختبار بـ ' + arNum(a.forms?.length || 4) + ' نماذج. رمز مشاركة الطلاب: ' + a.shareCode, 'ok'),
        buildStudioShareKit(a),
        h('div', {class: 'wisaa-actions-row'},
          h('a', {class: 'wisaa-btn wisaa-btn-secondary', href: '/wisaa/exam?code=' + encodeURIComponent(a.shareCode)}, (isLocal ? 'معاينة محلية لصفحة الطالب — هذا الجهاز فقط (' : 'افتح رابط اختبار الطالب ('), bdiCode(a.shareCode), ')'),
          h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: () => loadAssessmentSubmissions(a.id)}, 'عرض التسليمات والتصحيح اليدوي')));
    });
    function loadPaperLib() {
      if (window.WisaaPaper && typeof window.WisaaPaper.buildGoogleFormsAppsScript === 'function') return Promise.resolve(window.WisaaPaper);
      return new Promise((res, rej) => {
        const s = document.createElement('script'); s.src = '/wisaa/create-paper.js'; s.async = true;
        s.onload = () => (window.WisaaPaper ? res(window.WisaaPaper) : rej(new Error('paper')));
        s.onerror = () => rej(new Error('paper'));
        document.head.append(s);
      });
    }
    $('studio-forms-export-btn')?.addEventListener('click', async e => {
      if (!parsedItems.length) return;
      const btn = e.currentTarget;
      busy(btn, true);
      let r;
      try {
        r = await api('/api/wisaa/forms/export-package?format=json', {method: 'POST', body: {title: valOrSample('studio-topic'), subject: valOrSample('studio-grade-subject'), questions: parsedItems, preview: true, mode: 'preview', includeKey: true}});
      } finally {
        busy(btn, false);
      }
      if (!r.ok) return show('studio-saved-out', fail(r));
      const m = r.data.manifest;
      const approvalHash = r.data.approvalHash || r.data.approvalToken || m?.approvalHash || '';
      const questionsVersion = r.data.questionsVersion || m?.questionsVersion || '';
      const pi = m.pointsImpact || {};
      const cap = m.capabilitySummary;
      const kb = cap && cap.docxBytes ? Math.max(1, Math.round(cap.docxBytes / 1024)) : null;
      const needsChoice = Boolean(r.data.approvalRequired || m.teacherDecisionRequired || (m.counts?.excludedWithNotice || 0) > 0 || (m.counts?.convertedWithReview || 0) > 0);
      let chosenMode = needsChoice ? '' : 'full_direct';
      const formsErrBox = h('div', {'aria-live': 'polite'});

      const msBtn = h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', id: 'studio-forms-dl-zip', disabled: needsChoice, onclick: async () => {
        show(formsErrBox);
        const bodyOut = {title: valOrSample('studio-topic'), subject: valOrSample('studio-grade-subject'), questions: parsedItems, teacherChoice: chosenMode, includeKey: true};
        if (approvalHash) bodyOut.approvalHash = approvalHash;
        if (questionsVersion) bodyOut.questionsVersion = questionsVersion;
        const z = await api('/api/wisaa/forms/export-package?format=zip', {method: 'POST', raw: true, body: bodyOut});
        if (!z.ok) {
          show(formsErrBox, z.status === 409 ? alertBox('تغيّرت الأسئلة أو أثر الاستبعاد بعد المعاينة (409) — أعد فتح المعاينة لتجديد رمز الموافقة.', 'warn') : fail(z));
          return;
        }
        download(z.blob, m.partialExport ? 'wisaa-forms-partial-package.zip' : 'wisaa-forms-package.zip');
      }}, m.partialExport ? 'تنزيل حزمة Microsoft Forms (تصدير جزئي — Word + Manifest)' : 'تنزيل حزمة Microsoft Forms (Word + Manifest JSON)');

      const gsBtn = h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', id: 'studio-forms-dl-gs', disabled: needsChoice, onclick: async ev => {
        const gb = ev.currentTarget; busy(gb, true);
        try {
          const P = await loadPaperLib();
          const rawGsTitle = valOrSample('studio-topic') || 'اختبار وِساع';
          const gsTitle = m.partialExport ? (rawGsTitle + ' — [تصدير جزئي]') : rawGsTitle;
          const gs = P.buildGoogleFormsAppsScript({title: gsTitle, subjectLabel: valOrSample('studio-grade-subject'), items: parsedItems}, {});
          download(new Blob([gs], {type: 'text/plain;charset=utf-8'}), m.partialExport ? 'wisaa-google-forms-partial.gs' : 'wisaa-google-forms.gs');
          uiToast('نُزّل كود المعلم فقط. راجعه في مشروع Apps Script خاص، ثم شغّل createWisaaGoogleForm لإنشاء مسودة مغلقة. راجع البنود والدرجات ولا ترسل الكود للطلاب.', 'ok');
        } catch {
          uiToast('تعذّر تحميل مولّد سكربت Google Forms.', 'warn');
        } finally { busy(gb, false); }
      }}, m.partialExport ? 'تصدير سكربت Google Forms (.gs — تصدير جزئي)' : 'تصدير سكربت Google Forms (.gs)');

      const copyQsBtn = h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', disabled: needsChoice, onclick: () => {
        const lines = (m.questionMap || []).map(q => q.formsIndex + '. ' + q.formsHeader + (Array.isArray(q.options) && q.options.length ? '\n' + q.options.map((o, oi) => '   ' + (OPT_LETTERS[oi] || (oi + 1)) + ') ' + o.text).join('\n') : ''));
        copyText(lines.join('\n\n'), 'تم نسخ نص الأسئلة المنسق للحافظة.');
      }}, 'نسخ نص الأسئلة المنسق');

      const mapCsvBtn = (m.excludedWithNotice || []).length
        ? h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', id: 'studio-forms-dl-map', onclick: () => {
            const rows = (m.supplementaryMappingTable || []).map(x => [
              x.channel === 'supplementary_paper' ? 'ورقة مكملة' : 'Forms',
              x.channel === 'supplementary_paper' ? ('ورقي #' + x.paperIndex) : ('Forms #' + x.formsIndex),
              x.questionId || '', x.type || '', x.points ?? '', x.gradingNoteAr || '',
            ]);
            downloadCsv('wisaa-forms-supplementary-mapping.csv', ['القناة', 'الموضع', 'معرّف السؤال', 'النوع', 'الدرجة', 'البديل / ملاحظة التصحيح'], rows);
          }}, 'تنزيل جدول الربط للورقة المكملة (CSV)')
        : null;

      const wisaaAltBtn = h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-primary', onclick: () => {
        $('studio-save-asm-btn')?.click();
      }}, 'البديل الكامل: حفظ وإسناد اختبار وِساع الإلكتروني (' + arNum(pi.totalPoints) + ' درجة كاملة)');

      const syncChoice = val => {
        chosenMode = val;
        const allowDownload = val === 'proceed_partial_with_supplementary_paper' || val === 'proceed_partial_acknowledge_loss' || val === 'converted_review_acknowledged';
        msBtn.disabled = !allowDownload;
        gsBtn.disabled = !allowDownload;
        copyQsBtn.disabled = !allowDownload;
      };

      const choiceBox = needsChoice
        ? h('fieldset', {class: 'wisaa-subcard wisaa-mt', id: 'studio-forms-decision-gate'},
            h('legend', {}, m.partialExport
              ? 'قرار المعلم المطلوب قبل التصدير الجزئي (لا يُحذف أي بند أو تُرفع أوزان الباقي صمتًا):'
              : 'قرار المعلم المطلوب قبل التصدير (يوجد بنود محوَّلة تتطلب مراجعة بعد الاستيراد):'),
            h('div', {class: 'wisaa-stack'},
              h('label', {class: 'wisaa-check'}, h('input', {type: 'radio', name: 'forms-teacher-choice', value: 'use_wisaa_online_exam', onchange: () => syncChoice('use_wisaa_online_exam')}), 'استخدام اختبار وِساع الإلكتروني الكامل (يدعم الـ٢٥ نوعًا بـ ' + arNum(pi.totalPoints) + ' درجة دون فقد أو تحويل)'),
              m.partialExport
                ? h('label', {class: 'wisaa-check'}, h('input', {type: 'radio', name: 'forms-teacher-choice', value: 'proceed_partial_with_supplementary_paper', onchange: () => syncChoice('proceed_partial_with_supplementary_paper')}), 'تصدير جزئي إلى Forms (' + arNum(pi.exportedPoints) + ' درجة) مع ورقة مكملة وجدول ربط (' + arNum(pi.excludedPoints) + ' درجة) = ' + arNum(pi.totalPoints) + ' درجة')
                : null,
              m.partialExport
                ? h('label', {class: 'wisaa-check'}, h('input', {type: 'radio', name: 'forms-teacher-choice', value: 'proceed_partial_acknowledge_loss', onchange: () => syncChoice('proceed_partial_acknowledge_loss')}), 'متابعة التصدير الجزئي مع الإقرار الصريح باستبعاد ' + arNum(m.counts.excludedWithNotice) + ' سؤالًا (' + arNum(pi.excludedPoints) + ' درجة) دون تضخيم أوزان الأسئلة المتبقية')
                : h('label', {class: 'wisaa-check'}, h('input', {type: 'radio', name: 'forms-teacher-choice', value: 'converted_review_acknowledged', onchange: () => syncChoice('converted_review_acknowledged')}), 'متابعة التصدير الكامل مع الإقرار بمراجعة البنود المحوَّلة (' + arNum(m.counts.convertedWithReview) + ' سؤالًا بـ ' + arNum(pi.convertedPoints) + ' درجة) داخل Forms بعد الاستيراد')))
        : null;

      show('studio-saved-out',
        h('div', {class: 'wisaa-chips-row'},
          h('span', {class: 'wisaa-badge wisaa-badge--amber'}, 'حزمة جاهزة للاستيراد (ليست نموذجًا حيًا متحققًا منه — EXTERNAL/PENDING EXT-02)'),
          m.partialExport ? h('span', {class: 'wisaa-badge wisaa-badge--amber', 'data-partial-export': '1'}, 'تصدير جزئي') : h('span', {class: 'wisaa-badge wisaa-badge--emerald'}, m.exportLabelAr || 'تصدير كامل')),
        h('p', {class: 'wisaa-muted wisaa-mt'}, m.honestStatusAr || r.data.disclaimerAr),
        h('p', {}, 'مباشر: ' + arNum(m.counts.exportableDirect) + ' · تحويل بمراجعة: ' + arNum(m.counts.convertedWithReview) + ' · مستبعد بإشعار: ' + arNum(m.counts.excludedWithNotice)),
        h('p', {class: 'wisaa-muted'}, 'أثر الدرجات (بدون تضخيم آلي للباقي) — الأصلية: ' + arNum(pi.totalPoints) + ' · المتبقية المصدّرة: ' + arNum(pi.exportedPoints) + ' (منها محوّل بمراجعة: ' + arNum(pi.convertedPoints) + ') · المفقودة المستبعدة: ' + arNum(pi.excludedPoints) + (kb ? ' · حجم Word: ' + arNum(kb) + ' ك.ب (الحد 10 م.ب)' : '')),
        m.itemIds ? h('p', {class: 'wisaa-muted'}, 'معرّفات البنود — مباشر: [' + (m.itemIds.direct || []).join('، ') + '] | بمراجعة: [' + (m.itemIds.converted || []).join('، ') + '] | مستبعد: [' + (m.itemIds.excluded || []).join('، ') + ']') : null,
        (m.excludedWithNotice || []).length ? h('ul', {class: 'wisaa-list-compact'}, m.excludedWithNotice.map(ex => h('li', {}, ex.questionId + ' [' + ex.typeNameAr + ' · ' + arNum(ex.points) + ' درجة]: ' + (ex.equivalentAlternativeAr || ex.conversionNoteAr)))) : null,
        choiceBox,
        formsErrBox,
        h('div', {class: 'wisaa-actions-row wisaa-mt'}, wisaaAltBtn, msBtn, gsBtn, copyQsBtn, mapCsvBtn));
    });
    async function loadBankQuestions() {
      const r = await api('/api/wisaa/bank/questions');
      if (!r.ok) return show('studio-saved-out', fail(r));
      const list = r.data.questions || [];
      show('studio-saved-out', list.length ? h('div', {class: 'wisaa-stack'}, list.map(q => {
        const stem = q.stem || q.payload?.stem || q.id;
        const isDep = q.reviewStatus === 'deprecated';
        const vBtn = !isDep ? h('button', {type: 'button', class: 'wisaa-link-btn', onclick: async e => {
          const newStem = await uiPrompt('نص الإصدار الجديد للسؤال (يُوقَف الإصدار القديم تلقائيًا):', stem, {title: 'إصدار نسخة جديدة'});
          if (!newStem || !newStem.trim()) return;
          const reason = await uiPrompt('سبب التحديث لسجل التدقيق:', 'تحديث صياغة السؤال', {title: 'سبب التحديث'});
          if (reason === null) return;
          const btn = e.currentTarget;
          busy(btn, true);
          let vr;
          try {
            vr = await api('/api/wisaa/bank/questions/' + encodeURIComponent(q.id) + '/version', {method: 'POST', body: {stem: newStem.trim(), reason: reason.trim() || 'تحديث إصدار السؤال'}});
          } finally {
            busy(btn, false);
          }
          if (!vr.ok) return show('studio-saved-out', fail(vr));
          uiToast('تم إصدار النسخة الجديدة من السؤال.', 'ok');
          await loadBankQuestions();
        }}, 'إصدار نسخة جديدة') : null;
        const qtKey = q.qtype || q.type;
        return h('div', {class: 'wisaa-subcard'},
          h('strong', {}, '[' + (QTYPE_AR[qtKey] || qtKey) + '] ' + stem), ' ',
          h('span', {class: 'wisaa-badge'}, 'إصدار ' + arNum(q.version || 1) + (isDep ? ' · موقوف' : '')), ' ', vBtn);
      })) : h('p', {class: 'wisaa-muted'}, 'بنكك الدائم فارغ بعد.'));
    }
    $('studio-load-bank-btn')?.addEventListener('click', loadBankQuestions);
    $('studio-load-asm-btn')?.addEventListener('click', async () => {
      const r = await api('/api/wisaa/assessments');
      if (!r.ok) return show('studio-saved-out', fail(r));
      const list = r.data.assessments || [];
      show('studio-saved-out', list.length ? h('div', {class: 'wisaa-stack'}, list.map(a => {
        const qList = Array.isArray(a.questionsPreview) ? a.questionsPreview.filter(q => q && q.id) : [];
        const qIdInp = h('input', {class: 'wisaa-input', placeholder: 'معرّف السؤال المخصص (مثال: q1)', hidden: qList.length > 0});
        const keyInp = h('input', {class: 'wisaa-input', placeholder: 'المفتاح المصحّح (معرّف الخيار أو نصه)'});
        const optQuickRow = h('div', {class: 'wisaa-chips-row wisaa-mt', hidden: true});
        const qSel = qList.length ? h('select', {class: 'wisaa-input', 'aria-label': 'اختر السؤال من الاختبار', 'data-rekey-qselect': '1'},
          ...qList.map(q => h('option', {value: q.id}, 'س' + arNum(q.index) + ' — ' + (q.stem ? q.stem.slice(0, 60) : q.id) + ' (' + q.id + ')')),
          h('option', {value: '__custom__'}, 'إدخال معرّف مخصص…')) : null;
        function syncSelectedQuestion() {
          if (!qSel) return;
          const v = qSel.value;
          const isCustom = v === '__custom__';
          qIdInp.hidden = !isCustom;
          if (!isCustom) qIdInp.value = v;
          const meta = qList.find(q => q.id === v);
          optQuickRow.replaceChildren();
          if (meta && Array.isArray(meta.options) && meta.options.length) {
            optQuickRow.hidden = false;
            optQuickRow.append(h('span', {class: 'wisaa-muted'}, 'اختر المفتاح الجديد بسرعة:'));
            meta.options.forEach((opt, oi) => {
              const val = opt.text || opt.id;
              const isCur = meta.answerKey && (meta.answerKey === opt.id || meta.answerKey === opt.text);
              optQuickRow.append(h('button', {
                type: 'button',
                class: 'wisaa-btn wisaa-btn-ghost wisaa-btn-sm',
                onclick: () => { keyInp.value = val; keyInp.focus(); },
              }, ('أبجدهـو'[oi] || arNum(oi + 1)) + ') ' + opt.text + (isCur ? ' (الحالي)' : '')));
            });
          } else {
            optQuickRow.hidden = true;
          }
        }
        if (qSel) {
          qSel.addEventListener('change', syncSelectedQuestion);
          syncSelectedQuestion();
        }
        const polSel = h('select', {class: 'wisaa-input', 'aria-label': 'سياسة إعادة التصحيح'},
          h('option', {value: 'regrade_all'}, 'إعادة تصحيح التسليمات المتأثرة (مع حفظ الدرجات اليدوية)'),
          h('option', {value: 'keep_historical'}, 'حفظ الدرجات التاريخية وتحديث المفتاح للمستقبل فقط'));
        const rsnInp = h('input', {class: 'wisaa-input', placeholder: 'سبب تصحيح المفتاح (5 أحرف على الأقل)'});
        const rkPreviewBox = h('div', {'aria-live': 'polite'});
        const rkOut = h('div', {'aria-live': 'polite'});
        let pendingPreview = null;

        async function runRollback(rekeyId, btnEl) {
          if (btnEl) busy(btnEl, true);
          let rb;
          try {
            rb = await api('/api/wisaa/assessments/' + encodeURIComponent(a.id) + '/rekey/rollback', {
              method: 'POST',
              body: {rekeyId: rekeyId || undefined, reason: 'استرجاع المعلم لتعديل المفتاح'},
            });
          } finally {
            if (btnEl) busy(btnEl, false);
          }
          if (!rb.ok) {
            return show(rkOut, rb.status === 409 ? alertBox('تم استرجاع هذا التعديل سابقًا بالفعل — لا توجد تعديلات مكررة.', 'warn') : fail(rb));
          }
          const d = rb.data || {};
          if (btnEl) btnEl.disabled = true;
          show(rkOut, alertBox(
            'تم الاسترجاع بنجاح ✓ — أُعيدت درجات ' + arNum(d.restoredCount ?? 0) + ' طالبًا متأثرًا، وبقي ' + arNum(d.unaffectedCount ?? 0) + ' غير متأثر دون أي مساس (المفتاح المسترجع: ' + String(d.restoredKey ?? '—') + ' · الإصدار v' + arNum(d.assessmentVersion ?? a.version ?? 1) + ').',
            'ok'
          ));
        }

        function renderRekeyPreview(pv) {
          pendingPreview = pv;
          const net = Number(pv.netDelta ?? ((Number(pv.totalIncrease || 0)) - (Number(pv.totalDecrease || 0))));
          const netStr = (net > 0 ? '+' : '') + String(net);
          const rows = Array.isArray(pv.affectedSubmissions) ? pv.affectedSubmissions : [];
          show(rkPreviewBox,
            h('div', {class: 'wisaa-subcard wisaa-rekey-preview', 'data-rekey-preview-card': '1', role: 'region', 'aria-label': 'معاينة أثر تصحيح المفتاح قبل الاعتماد'},
              h('strong', {}, 'معاينة الأثر قبل الاعتماد (دون أي حفظ بعد — 0 تعديلات على الدرجات)'),
              h('div', {class: 'wisaa-chips-row wisaa-mt'},
                h('span', {class: 'wisaa-badge'}, 'إجمالي التسليمات: ' + arNum(pv.totalSubmissions ?? 0)),
                h('span', {class: 'wisaa-badge wisaa-badge--amber'}, 'المتأثرون: ' + arNum(pv.affectedCount ?? 0)),
                h('span', {class: 'wisaa-badge wisaa-badge--emerald'}, 'ارتفاع: ' + arNum(pv.increasedCount ?? 0) + ' (+' + arNum(pv.totalIncrease ?? 0) + ')'),
                h('span', {class: 'wisaa-badge wisaa-badge--amber'}, 'انخفاض: ' + arNum(pv.decreasedCount ?? 0) + ' (-' + arNum(pv.totalDecrease ?? 0) + ')'),
                h('span', {class: 'wisaa-badge wisaa-badge--teal'}, 'صافي الفرق: ', bdiCode(netStr, 'w-ltr-iso')),
                h('span', {class: 'wisaa-badge'}, 'غير المتأثرين: ' + arNum(pv.unaffectedCount ?? 0))),
              rows.length ? h('div', {class: 'wisaa-table-wrap wisaa-mt'},
                h('table', {class: 'wisaa-table'},
                  h('thead', {}, h('tr', {}, h('th', {}, 'الطالب'), h('th', {}, 'قبل'), h('th', {}, 'بعد'), h('th', {}, 'الفرق'))),
                  h('tbody', {}, rows.slice(0, 20).map(r => {
                    const dl = Number(r.delta ?? (Number(r.recomputedEarned || 0) - Number(r.previousEarned || 0)));
                    return h('tr', {},
                      h('td', {}, r.studentName || r.submissionId || '—'),
                      h('td', {}, arNum(r.previousEarned)),
                      h('td', {}, arNum(r.recomputedEarned)),
                      h('td', {}, bdiCode((dl > 0 ? '+' : '') + String(dl), 'w-ltr-iso')));
                  })))) : h('p', {class: 'wisaa-muted wisaa-mt'}, 'لا توجد درجات متأثرة بهذا التغيير.'),
              h('div', {class: 'wisaa-actions-row wisaa-mt'},
                h('button', {
                  type: 'button',
                  class: 'wisaa-btn wisaa-btn-primary',
                  'data-rekey-approve': '1',
                  onclick: async ev => {
                    const rsn = rsnInp.value.trim();
                    if (rsn.length < 5) {
                      show(rkOut, alertBox('اكتب سبب تصحيح المفتاح (٥ أحرف على الأقل) لحفظه في سجل التدقيق.', 'warn'));
                      rsnInp.focus();
                      return;
                    }
                    const btn = ev.currentTarget;
                    busy(btn, true);
                    let rr;
                    try {
                      rr = await api('/api/wisaa/assessments/' + encodeURIComponent(a.id) + '/rekey', {
                        method: 'POST',
                        body: {
                          questionId: qIdInp.value.trim(),
                          newAnswerKey: keyInp.value.trim(),
                          policy: polSel.value,
                          reason: rsn,
                          previewHash: pendingPreview?.previewHash || undefined,
                        },
                      });
                    } finally {
                      busy(btn, false);
                    }
                    if (!rr.ok) {
                      show(rkOut, rr.status === 409 ? alertBox('تغيّرت التسليمات بعد المعاينة (409) — أعد معاينة الأثر قبل الاعتماد.', 'warn') : fail(rr));
                      return;
                    }
                    pendingPreview = null;
                    show(rkPreviewBox);
                    const rd = rr.data || {};
                    const rbBtn = h('button', {
                      type: 'button',
                      class: 'wisaa-btn wisaa-btn-secondary',
                      'data-rekey-rollback': '1',
                      onclick: e2 => runRollback(rd.rekeyId, e2.currentTarget),
                    }, 'استرجاع التعديل (Rollback)');
                    show(rkOut,
                      alertBox((rd.noteAr || 'تم اعتماد تصحيح المفتاح وحفظ سجل التدقيق.') + (rd.rekeyId ? (' · معرّف التدقيق: ' + rd.rekeyId) : ''), 'ok'),
                      h('div', {class: 'wisaa-actions-row wisaa-mt'}, rbBtn));
                  },
                }, 'اعتماد تصحيح المفتاح وحفظ سجل التدقيق'),
                h('button', {
                  type: 'button',
                  class: 'wisaa-btn wisaa-btn-ghost',
                  'data-rekey-cancel': '1',
                  onclick: () => {
                    pendingPreview = null;
                    show(rkPreviewBox);
                    show(rkOut, alertBox('تم إلغاء تصحيح المفتاح — بقيت جميع الدرجات (' + arNum(pv.totalSubmissions ?? 0) + ') دون أي تغيير.', 'ok'));
                  },
                }, 'إلغاء (بدون حفظ)'))));
        }

        const rkBox = h('details', {class: 'wisaa-details'},
          h('summary', {}, 'تصحيح مفتاح سؤال (معاينة الأثر → اعتماد + تدقيق → استرجاع) (v' + (a.version || 1) + ')'),
          h('div', {class: 'wisaa-form-grid'},
            qSel ? h('label', {class: 'wisaa-field-full'}, 'اختر السؤال', qSel, qIdInp) : h('label', {}, 'معرّف السؤال', qIdInp),
            h('label', {class: 'wisaa-field-full'}, 'المفتاح المصحّح', keyInp, optQuickRow),
            h('label', {class: 'wisaa-field-full'}, 'سياسة الأثر', polSel),
            h('label', {class: 'wisaa-field-full'}, 'السبب (لسجل التدقيق)', rsnInp)),
          h('div', {class: 'wisaa-actions-row wisaa-mt'},
            h('button', {
              type: 'button',
              class: 'wisaa-btn wisaa-btn-secondary',
              'data-rekey-preview': '1',
              onclick: async e => {
                const btn = e.currentTarget;
                if (!qIdInp.value.trim() || !keyInp.value.trim()) {
                  return show(rkOut, alertBox('أدخل معرّف السؤال والمفتاح المصحّح أولًا لمعاينة الأثر.', 'warn'));
                }
                busy(btn, true);
                show(rkOut);
                let pr;
                try {
                  pr = await api('/api/wisaa/assessments/' + encodeURIComponent(a.id) + '/rekey/preview', {
                    method: 'POST',
                    body: {questionId: qIdInp.value.trim(), newAnswerKey: keyInp.value.trim(), policy: polSel.value},
                  });
                } finally {
                  busy(btn, false);
                }
                if (!pr.ok) return show(rkOut, fail(pr));
                renderRekeyPreview(pr.data || {});
              },
            }, 'معاينة الأثر قبل الاعتماد'),
            h('button', {
              type: 'button',
              class: 'wisaa-btn wisaa-btn-ghost',
              'data-rekey-history': '1',
              onclick: async e => {
                const btn = e.currentTarget;
                busy(btn, true);
                let hr;
                try {
                  hr = await api('/api/wisaa/assessments/' + encodeURIComponent(a.id) + '/rekey/history');
                } finally {
                  busy(btn, false);
                }
                if (!hr.ok) return show(rkOut, fail(hr));
                const hist = Array.isArray(hr.data?.rekeyHistory) ? hr.data.rekeyHistory : [];
                if (!hist.length) return show(rkOut, h('p', {class: 'wisaa-muted'}, 'لا توجد تعديلات مفاتيح مسجلة لهذا الاختبار بعد.'));
                show(rkOut, h('div', {class: 'wisaa-stack wisaa-mt'}, hist.slice().reverse().map(entry =>
                  h('div', {class: 'wisaa-subcard'},
                    h('strong', {}, 'السؤال ' + (entry.questionId || '—') + ' (v' + arNum(entry.version || 1) + ')'), ' ',
                    entry.rolledBack ? h('span', {class: 'wisaa-badge'}, 'تم الاسترجاع') : h('span', {class: 'wisaa-badge wisaa-badge--emerald'}, 'مطبّق'),
                    h('p', {class: 'wisaa-muted'}, 'السبب: ' + (entry.reason || '—')),
                    !entry.rolledBack && entry.rekeyId ? h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', 'data-rekey-rollback': '1', onclick: ev => runRollback(entry.rekeyId, ev.currentTarget)}, 'استرجاع هذا التعديل') : null))));
              },
            }, 'سجل تعديلات المفاتيح')),
          rkPreviewBox,
          rkOut);
        const varSel = h('select', {class: 'wisaa-input', 'aria-label': 'اختر النموذج للمطابقة'},
          h('option', {value: '0'}, 'النموذج أ'),
          h('option', {value: '1'}, 'النموذج ب'),
          h('option', {value: '2'}, 'النموذج ج'),
          h('option', {value: '3'}, 'النموذج د'));
        const varPreview = h('div', {class: 'wisaa-stack wisaa-mt'});
        const varPackBox = h('details', {class: 'wisaa-details'},
          h('summary', {}, 'مطابقة وتنزيل نموذج الطالب ومفتاحه المطابق (أ / ب / ج / د)'),
          h('div', {class: 'wisaa-actions-row'},
            varSel,
            h('button', {
              type: 'button',
              class: 'wisaa-btn wisaa-btn-secondary',
              onclick: async () => {
                const mr = await api('/api/wisaa/assessments/' + encodeURIComponent(a.id) + '/variant-pack?form=' + encodeURIComponent(varSel.value) + '&part=meta');
                if (!mr.ok) return show(varPreview, fail(mr));
                const m = mr.data;
                const scQs = me?.schoolId ? '&school=' + encodeURIComponent(me.schoolId) : '';
                const base = '/api/wisaa/assessments/' + encodeURIComponent(a.id) + '/variant-pack?form=' + encodeURIComponent(m.formCode);
                show(varPreview,
                  alertBox('مطابقة مؤكدة: ورقة الطالب لنموذج ' + m.formCode + ' مقترنة بمفتاحها المطابق (' + m.formId + ' · v' + m.version + ').', 'ok'),
                  h('p', {class: 'wisaa-muted'}, 'ملخص المفاتيح لهذا النموذج: ' + m.keySummary.map(k => k.slot + ':' + k.displayKey).join(' · ')),
                  h('div', {class: 'wisaa-actions-row'},
                    h('a', {class: 'wisaa-btn wisaa-btn-secondary', href: base + '&part=student' + scQs}, 'تنزيل ورقة الطالب فقط (' + m.formCode + ')'),
                    h('a', {class: 'wisaa-btn wisaa-btn-ghost', href: base + '&part=key' + scQs}, 'تنزيل المفتاح المطابق فقط (' + m.formCode + ')'),
                    h('a', {class: 'wisaa-btn wisaa-btn-primary', href: base + '&part=zip' + scQs}, 'تنزيل الحزمة المقترنة ZIP')));
              },
            }, 'تحقق من مطابقة النموذج والمفتاح')),
          varPreview);
        const isShareActive = Boolean(a.id && a.shareCode && a.status === 'assigned' && !a.revokedAt && (!a.expiresAt || Date.now() <= Number(a.expiresAt)));
        const qrSlot = h('div', {class: 'wisaa-mt'});
        const qrDetails = isShareActive
          ? h('details', {class: 'wisaa-details', ontoggle: ev => { if (ev.currentTarget.open && !qrSlot.childElementCount) qrSlot.append(buildStudioShareKit(a)); }},
              h('summary', {}, 'مشاركة الاختبار ورمز QR وفهرس الحزمة'),
              qrSlot)
          : h('p', {class: 'wisaa-muted', 'data-share-hidden': '1'}, 'أدوات المشاركة ورمز QR مخفية حتى حفظ وإسناد نسخة صالحة نشطة.');
        return h('div', {class: 'wisaa-subcard'},
          h('strong', {}, a.title), ' ', isShareActive ? h('span', {class: 'wisaa-badge'}, bdiCode(a.shareCode)) : null, ' ', h('span', {class: 'wisaa-muted'}, '(' + (ASSESSMENT_STATUS_AR[a.status] || a.status) + (a.policy?.restricted ? ' · مقيد' : '') + ')'),
          h('div', {class: 'wisaa-actions-row'},
            isShareActive ? h('a', {class: 'wisaa-btn wisaa-btn-ghost', href: '/wisaa/exam?code=' + encodeURIComponent(a.shareCode)}, isLocalOrUnreachableOrigin(location.origin) ? 'معاينة محلية للطالب' : 'رابط الطالب') : null,
            h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', onclick: () => loadAssessmentSubmissions(a.id)}, 'عرض التسليمات والتصحيح')),
          qrDetails,
          varPackBox,
          rkBox);
      })) : h('p', {class: 'wisaa-muted'}, 'لا توجد اختبارات محفوظة بعد.'));
    });
    const LINK_STATUS_AR = {verified: 'تحقّق منه المعلم', unverified: 'غير متحقق', expired: 'منتهي', auth_required: 'يتطلب دخولًا'};
    const FORMS_PROV_AR = {microsoft_forms: 'Microsoft Forms', google_forms: 'Google Forms'};
    (function enhanceFormsTplInputs() {
      const urlInp = $('forms-tpl-url');
      if (!urlInp || $('forms-tpl-provider')) return;
      urlInp.placeholder = 'رابط «المشاركة كقالب» في Microsoft، أو رابط Google المنتهي بـ /copy';
      const grid = urlInp.closest('.wisaa-form-grid');
      if (!grid) return;
      const provSel = h('select', {id: 'forms-tpl-provider', class: 'wisaa-input'},
        h('option', {value: 'auto'}, 'تلقائي (Microsoft / Google Forms)'),
        h('option', {value: 'microsoft_forms'}, 'Microsoft Forms'),
        h('option', {value: 'google_forms'}, 'Google Forms'));
      const respInp = h('input', {id: 'forms-tpl-resp-url', class: 'wisaa-input', placeholder: 'رابط استجابة الطلاب (اختياري — مستقل عن رابط التكرار)'});
      grid.append(h('label', {}, 'مزوّد النماذج', provSel), h('label', {class: 'wisaa-field-full'}, 'رابط الطلاب (اختياري)', respInp));
    })();
    async function loadFormsTemplatesList() {
      const r = await api('/api/wisaa/forms/templates');
      if (!r.ok) return show('forms-tpl-out', fail(r));
      const list = r.data.templates || [];
      if (!list.length) return show('forms-tpl-out', h('p', {class: 'wisaa-muted'}, 'لا توجد قوالب Forms محفوظة.'));
      show('forms-tpl-out', h('div', {class: 'wisaa-stack'}, list.map(t => {
        const verTxt = t.lastVerifiedAt ? new Date(t.lastVerifiedAt).toLocaleString('ar-SA') : 'لم يُتحقق بعد';
        const stTxt = LINK_STATUS_AR[t.linkStatus] || 'غير متحقق';
        const pvTxt = FORMS_PROV_AR[t.provider] || 'Microsoft Forms';
        const linkValid = t.templateLinkValid === true;
        const canEdit = Boolean(me && t.scopeId === me.scopeId && (t.ownerId === me.teacherId || (t.visibility !== 'private' && me.role === 'director')));
        return h('div', {class: 'wisaa-subcard'},
          h('strong', {}, t.title), ' ',
          h('span', {class: 'wisaa-badge'}, pvTxt), ' ',
          h('span', {class: 'wisaa-badge'}, VISIBILITY_AR[t.visibility] || t.visibility), ' ',
          h('span', {class: 'wisaa-badge'}, linkValid ? stTxt : 'يحتاج تصحيح رابط التكرار'),
          !linkValid ? h('p', {class: 'wisaa-alert wisaa-alert-warn'}, t.templateLinkIssue || 'رابط قديم يحتاج إلى تصحيح من مالك القالب.') : null,
          h('p', {class: 'wisaa-muted'}, 'آخر إقرار يدوي من المعلم: ' + verTxt + ' — لم يتحقق وساع آليًا من النموذج الخارجي.'),
          h('div', {class: 'wisaa-actions-row'},
            linkValid ? h('a', {class: 'wisaa-btn wisaa-btn-secondary', href: t.duplicateUrl, target: '_blank', rel: 'noopener noreferrer'}, 'جرّب النسخ') : null,
            t.respondentUrl ? h('a', {class: 'wisaa-btn wisaa-btn-ghost', href: t.respondentUrl, target: '_blank', rel: 'noopener noreferrer'}, 'رابط الطلاب') : null,
            !linkValid && canEdit ? h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', onclick: async ev => {
              const url = await uiPrompt('الصق رابط المشاركة كقالب في Microsoft أو رابط Google المنتهي بـ /copy. سيُحدّث القالب نفسه بحالة غير متحقق؛ تبقى أسئلته وملكيته محفوظة.', t.duplicateUrl || '', {title: 'تصحيح رابط التكرار'});
              if (url === null) return;
              if (!String(url).trim()) return uiToast('الصق رابط التكرار أولًا.', 'warn');
              const b = ev.currentTarget; busy(b, true);
              try {
                const fixed = await api('/api/wisaa/forms/templates', {method: 'POST', body: {
                  id: t.id, title: t.title, duplicateUrl: String(url).trim(), respondentUrl: t.respondentUrl || undefined,
                  provider: t.provider || 'auto', visibility: t.visibility, subject: t.subject || undefined,
                  grade: t.grade || undefined, questionMap: t.questionMap || [], linkStatus: 'unverified',
                }});
                if (!fixed.ok) return uiToast(fixed.data?.message || 'تعذّر تصحيح الرابط؛ تحقق من أنه رابط تكرار.', 'warn');
                uiToast('صُحح رابط القالب نفسه. جرّب النسخ ثم سجّل تحققك اليدوي.', 'ok');
                await loadFormsTemplatesList();
              } finally { busy(b, false); }
            }}, 'تصحيح رابط التكرار') : null,
            linkValid && canEdit ? h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: async ev => {
              const b = ev.currentTarget;
              const confirmed = await uiConfirm('هل جرّبت رابط التكرار بحساب معلم آخر، وراجعت الأسئلة والمفاتيح والدرجات وإعدادات الاستجابة؟ سيُحفظ إقرارك اليدوي؛ وساع لم ينشئ النموذج الخارجي ولم يتحقق منه آليًا.', {title: 'تأكيد تجربة النسخ'});
              if (!confirmed) return;
              busy(b, true);
              try {
                const ur = await api('/api/wisaa/forms/templates', {method: 'POST', body: {
                  id: t.id, title: t.title, duplicateUrl: t.duplicateUrl, respondentUrl: t.respondentUrl || undefined,
                  provider: t.provider || 'auto', visibility: t.visibility, subject: t.subject || undefined,
                  grade: t.grade || undefined, questionMap: t.questionMap || [], linkStatus: 'verified', verificationMethod: 'teacher_attestation',
                }});
                if (!ur.ok) return uiToast(ur.data?.message || 'تعذّر تحديث حالة التحقق.', 'warn');
                uiToast('حُفظ إقرارك اليدوي بتجربة التكرار مع تاريخ المراجعة.', 'ok');
                await loadFormsTemplatesList();
              } finally { busy(b, false); }
            }}, 'أؤكد أنني جرّبت التكرار') : null));
      })));
    }
    $('forms-tpl-save-btn')?.addEventListener('click', async () => {
      const r = await api('/api/wisaa/forms/templates', {method: 'POST', body: {
        title: $('forms-tpl-title').value,
        duplicateUrl: $('forms-tpl-url').value,
        provider: $('forms-tpl-provider')?.value || 'auto',
        respondentUrl: ($('forms-tpl-resp-url')?.value || '').trim() || undefined,
        visibility: $('forms-tpl-vis').value,
        subject: $('studio-grade-subject').value,
        questionMap: parsedItems.map((q, i) => ({formsIndex: i + 1, questionId: q.id || 'q_' + (i + 1), header: q.stem, skillId: q.skillId || 'general', type: q.type || 'mcq', points: Number(q.points) > 0 ? Number(q.points) : 1, answerKey: q.answerKey ?? null})),
      }});
      show('forms-tpl-out', r.ok
        ? alertBox(r.data?.template?.linkStatus === 'verified'
          ? 'حُفظ رابط القالب مع تأكيد التحقق اليدوي.'
          : 'حُفظ رابط القالب. جرّب نسخه بحساب معلم ثانٍ وراجع الأسئلة والدرجات ثم سجّل تأكيدك اليدوي.', 'ok')
        : fail(r));
    });
    $('forms-tpl-list-btn')?.addEventListener('click', loadFormsTemplatesList);
    const OPT_LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي'];
    let selectedBuiltVariantIdx = 0;
    async function downloadBuiltVariant(idx, mode) {
      if (!builtForms || !builtForms.forms[idx]) return;
      const f = builtForms.forms[idx];
      const slug = ['a', 'b', 'c', 'd', 'e', 'f'][idx] || String(idx + 1);
      const topicTxt = valOrSample('studio-topic') || 'اختبار وِساع';
      const gradeSubjTxt = valOrSample('studio-grade-subject') || '';
      const schoolTxt = ($('studio-school-name')?.value || '').trim();
      const hdrMode = $('studio-hdr-mode')?.value || 'saudi';
      const formLetter = OPT_LETTERS[idx] || String(idx + 1);
      const questions = (f.items || []).map((it, qi) => {
        const keyRow = (f.answerKey || []).find(k => k.slot === it.slot) || (f.answerKey || [])[qi] || null;
        const optTexts = (it.options || []).map(o => (typeof o === 'object' && o ? String(o.text ?? o.label ?? '') : String(o)));
        let correctIdx = -1;
        if (keyRow && typeof keyRow.correctOptionIndex === 'number') correctIdx = keyRow.correctOptionIndex;
        else if (keyRow && keyRow.correctOptionText) correctIdx = optTexts.indexOf(keyRow.correctOptionText);
        else if (keyRow && typeof keyRow.correctSlotLetter === 'string') correctIdx = OPT_LETTERS.indexOf(keyRow.correctSlotLetter.trim());
        return {
          ...it, id: it.id || it.questionId || ('q_' + (qi + 1)),
          type: it.type || (optTexts.length ? 'mcq' : 'short_answer'),
          q: it.stem || it.q || '',
          stem: it.stem || it.q || '',
          o: optTexts,
          options: it.options || [],
          ...(optTexts.length && correctIdx >= 0 ? {c: correctIdx} : {}),
          answerKey: it.answerKey ?? keyRow?.answerKey ?? (keyRow ? (keyRow.correctOptionText || keyLabel(keyRow)) : ''),
          e: it.explanation || '',
          points: Number(keyRow?.points ?? it.points ?? 1) || 1,
          passage: it.passage || '',
          media: it.media || null,
          subQuestions: it.subQuestions || undefined,
        };
      });
      const body = {
        mode: mode === 'key' ? 'key' : 'student',
        title: topicTxt,
        subject: gradeSubjTxt,
        school: schoolTxt,
        hdr: hdrMode,
        formLabel: formLetter,
        formId: f.formId || f.formCode || ('FORM-' + formLetter),
        duration: ($('studio-duration')?.value ? (arNum($('studio-duration').value) + ' دقيقة') : '٤٥ دقيقة'),
        questions,
      };
      const r = await api('/api/wisaa/studio/export.docx', {method: 'POST', raw: true, body});
      if (r.ok) download(r.blob, 'wisaa-form-' + slug + (mode === 'key' ? '-key.docx' : '-student.docx'));
      else show('studio-forms-out', fail(r));
    }
    function renderBuiltFormsPanel() {
      if (!builtForms || !builtForms.forms?.length) return;
      const f = builtForms.forms[selectedBuiltVariantIdx] || builtForms.forms[0];
      const letter = OPT_LETTERS[selectedBuiltVariantIdx] || 'أ';
      $('studio-sheet-link').setAttribute('href', '/api/wisaa/omr/print?questions=' + f.questionCount + '&form=' + encodeURIComponent(letter) + '&formId=' + encodeURIComponent(f.formId || 'FORM-' + letter));
      const varSel = h('select', {
        class: 'wisaa-input',
        id: 'studio-variant-select',
        'aria-label': 'اختر النموذج المراد اقترانه بمفتاحه قبل التنزيل',
        onchange: e => { selectedBuiltVariantIdx = Number(e.target.value) || 0; renderBuiltFormsPanel(); },
      }, ...builtForms.forms.map((vf, i) => h('option', {value: String(i), ...(i === selectedBuiltVariantIdx ? {selected: 'selected'} : {})}, vf.labelAr + ' (' + (vf.formId || vf.formCode || ('FORM-' + (OPT_LETTERS[i] || (i + 1)))) + ')')));
      show('studio-forms-out',
        h('p', {}, builtForms.forms[0].equivalenceNoteAr),
        builtForms.hasGaps ? alertBox(builtForms.gaps.map(g => g.messageAr).join(' | ')) : null,
        h('div', {class: 'wisaa-subcard', id: 'uxa-variant-pair-box'},
          h('strong', {}, 'إقران نموذج الطالب بمفتاحه المطابق قبل التنزيل:'),
          h('div', {class: 'wisaa-actions-row wisaa-mt'}, varSel),
          h('p', {class: 'wisaa-muted'}, 'النموذج المحدد: ' + f.labelAr + ' · معرّف المطابقة: ' + (f.formId || f.formCode || letter) + ' · المفتاح المطابق: ' + f.answerKey.map(k => k.slot + ':' + keyLabel(k)).join(' · ')),
          h('div', {class: 'wisaa-actions-row'},
            h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', onclick: () => downloadBuiltVariant(selectedBuiltVariantIdx, 'student')}, 'تنزيل ورقة الطالب فقط (' + f.labelAr + ' — بدون مفاتيح)'),
            h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: () => downloadBuiltVariant(selectedBuiltVariantIdx, 'key')}, 'تنزيل المفتاح المطابق فقط (' + f.labelAr + ')'))),
        h('div', {class: 'wisaa-table-wrap wisaa-mt'}, h('table', {class: 'wisaa-table'}, h('thead', {}, h('tr', {}, h('th', {}, 'النموذج'), h('th', {}, 'معرّف المطابقة'), h('th', {}, 'الأسئلة'), h('th', {}, 'المفتاح'))),
          h('tbody', {}, builtForms.forms.map(vf => h('tr', {}, h('td', {}, vf.labelAr), h('td', {}, vf.formId || vf.formCode || '—'), h('td', {}, String(vf.questionCount)), h('td', {}, vf.answerKey.map(keyLabel).join(' '))))))));
    }
    $('studio-build-forms-btn').addEventListener('click', async () => {
      const pool = normalizePool(parsedItems);
      const r = await api('/api/wisaa/content/multi-form', {method: 'POST', body: {questionPool: pool, formCount: Number($('studio-form-count').value), blueprint: {title: valOrSample('studio-topic'), durationMinutes: Number($('studio-duration').value), totalQuestions: pool.length, seed: Date.now() % 100000}}});
      if (!r.ok) return show('studio-forms-out', fail(r));
      builtForms = r.data;
      selectedBuiltVariantIdx = 0;
      $('studio-export-docx-btn').disabled = false;
      renderBuiltFormsPanel();
    });
    $('studio-export-docx-btn').addEventListener('click', () => downloadBuiltVariant(selectedBuiltVariantIdx, 'student'));
    const entId = new URLSearchParams(location.search).get('entity');
    if (entId) {
      accountReady.then(() => api('/api/wisaa/entities/' + encodeURIComponent(entId))).then(r => {
        if (r && r.ok && r.data.entity) {
          const e = r.data.entity;
          $('studio-topic').value = e.title || '';
          show('studio-parse-out', h('h3', {}, 'مسودة محفوظة: ' + e.title), h('p', {}, e.payload?.objective || ''), h('ol', {}, (e.payload?.steps || []).map(s => h('li', {}, s))), e.payload?.checkQuestion ? h('p', {}, 'سؤال التحقق: ' + e.payload.checkQuestion) : null);
        }
      });
    }
  }

  // ---------- grading: OMR + roster ----------
  const HEIC_UNSUPPORTED_MSG = 'صيغة HEIC/HEIF غير مدعومة في هذا المتصفح؛ التقط الصورة مباشرة من الكاميرا أو اختر صيغة JPEG/PNG.';
  const isHeicFile = f => /\.(?:heic|heif)$/i.test(String(f?.name || '')) || /image\/(?:heic|heif)/i.test(String(f?.type || ''));
  async function decodeImageSource(file) {
    try {
      return await createImageBitmap(file, {imageOrientation: 'from-image'});
    } catch {
      try { return await createImageBitmap(file); } catch {
        const url = URL.createObjectURL(file);
        try {
          const img = await new Promise((res, rej) => {
            const el = new Image();
            el.onload = () => res(el);
            el.onerror = () => rej(new Error(isHeicFile(file) ? 'heic_unsupported' : 'decode_failed'));
            el.src = url;
          });
          return {width: img.naturalWidth || img.width, height: img.naturalHeight || img.height, _el: img};
        } finally { URL.revokeObjectURL(url); }
      }
    }
  }
  async function imageToPng(file, maxDim = 1600) {
    let src;
    try { src = await decodeImageSource(file); } catch (err) {
      const e = new Error(isHeicFile(file) || err?.message === 'heic_unsupported' ? 'heic_unsupported' : 'decode_failed');
      e.code = e.message;
      throw e;
    }
    try {
      const maxBytes = 3.5 * 1024 * 1024;
      const dims = [...new Set([maxDim, 1300, 1100, 960].filter(d => d <= maxDim))];
      let blob = null;
      for (const lim of dims) {
        const scale = Math.min(1, lim / Math.max(src.width, src.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(src.width * scale));
        c.height = Math.max(1, Math.round(src.height * scale));
        const ctx = c.getContext('2d');
        ctx.drawImage(src._el || src, 0, 0, c.width, c.height);
        try {
          const imgData = ctx.getImageData(0, 0, c.width, c.height);
          const d = imgData.data;
          for (let i = 0; i < d.length; i += 4) {
            const y = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
            d[i] = d[i + 1] = d[i + 2] = y;
            d[i + 3] = 255;
          }
          ctx.putImageData(imgData, 0, 0);
        } catch {}
        blob = await new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('encode_failed'))), 'image/png'));
        if (blob.size <= maxBytes) break;
      }
      return fileToBase64(blob);
    } finally {
      src.close?.();
    }
  }
  if (page === 'grading') {
    const polishOmrTextNode = node => {
      for (const cn of [...node.childNodes]) {
        if (cn.nodeType !== 3) continue;
        let t = cn.nodeValue || '';
        if (!t.includes('OMR')) continue;
        t = t
          .replace(/أوراق الإجابة OMR/g, 'أوراق التظليل (OMR)')
          .replace(/ورقة إجابة OMR/g, 'ورقة التظليل (OMR)')
          .replace(/تصحيح OMR/g, 'تصحيح ورقة التظليل (OMR)')
          .replace(/مسح OMR/g, 'مسح ورقة التظليل (OMR)')
          .replace(/(?<!\()OMR(?!\))/g, 'ورقة التظليل (OMR)');
        cn.nodeValue = t;
      }
    };
    document.querySelectorAll('main h1, main h2, main h3, main p, main summary, main label, main option, main button').forEach(polishOmrTextNode);
    const perPageSel = $('omr-per-page');
    if (perPageSel) {
      const opt1 = perPageSel.querySelector('option[value="1"]');
      if (opt1 && (opt1.textContent || '').length > 28) opt1.textContent = '١ ورقة بالصفحة (A4 قياسي)';
    }
    window.WisaaOmrStudio?.renderBatchQueue?.('omr-batch-box');
    const buildOmrQuery = (includePerPage = true) => {
      const qn = Math.min(60, Math.max(1, Number($('omr-count')?.value) || 20));
      const fc = $('omr-form-code')?.value || 'أ';
      const pp = $('omr-per-page')?.value === '2' ? '2' : '1';
      return 'questions=' + qn + '&written=' + (Number($('omr-written')?.value) ? 1 : 0) + '&writtenMax=' + Number($('omr-written')?.value || 0) + '&form=' + encodeURIComponent(fc) + (includePerPage ? '&perPage=' + pp : '');
    };
    const syncOmrPrintAndPreview = () => {
      const link = $('omr-print-link');
      if (link) link.setAttribute('href', '/api/wisaa/omr/print?' + buildOmrQuery(true));
      const box = $('omr-sheet-preview');
      if (box && !box.hidden) {
        const img = h('img', {
          src: '/api/wisaa/omr/sheet.svg?' + buildOmrQuery(false),
          alt: 'معاينة ورقة التظليل (OMR)',
          class: 'wisaa-omr-preview-img',
        });
        show(box,
          h('div', {class: 'wisaa-card-head'},
            h('strong', {}, 'معاينة ورقة الإجابة A4 (' + arNum(Math.min(60, Math.max(1, Number($('omr-count')?.value) || 20))) + ' سؤالًا — نموذج ' + ($('omr-form-code')?.value || 'أ') + ')'),
            h('span', {class: 'wisaa-badge wisaa-badge--teal'}, 'اطبع بمقياس ١٠٠٪')),
          img);
      }
    };
    for (const id of ['omr-count','omr-written']) $(id)?.addEventListener('input', syncOmrPrintAndPreview);
    $('omr-form-code')?.addEventListener('change', syncOmrPrintAndPreview);
    $('omr-per-page')?.addEventListener('change', syncOmrPrintAndPreview);
    $('omr-preview-toggle')?.addEventListener('click', e => {
      const box = $('omr-sheet-preview');
      if (!box) return;
      box.hidden = !box.hidden;
      e.currentTarget.setAttribute('aria-expanded', String(!box.hidden));
      e.currentTarget.textContent = box.hidden ? 'معاينة الورقة' : 'إخفاء المعاينة';
      if (!box.hidden) syncOmrPrintAndPreview();
    });
    const syncCardsLink = () => {
      const cnt = Math.min(60, Math.max(1, Number($('cards-count-input')?.value) || 20));
      const cl = $('cards-print-link');
      if (cl) cl.setAttribute('href', '/api/wisaa/live/cards.print?count=' + cnt);
    };
    $('cards-count-input')?.addEventListener('input', syncCardsLink);
    syncOmrPrintAndPreview();
    syncCardsLink();
    async function runOmrScan(fileOrBlob, triggerBtn) {
      if (!fileOrBlob) return show('omr-out', alertBox('اختر صورة الورقة أو التقطها بالكاميرا أولًا.'));
      const n = Number($('omr-count').value), marking = omrMarking(); if (!marking) return;
      const letters = [...$('omr-key').value.replace(/\s/g, '')];
      if (!Number.isInteger(n) || n < 1 || n > 60 || letters.length !== n || letters.some(l=>!'أبجد'.includes(l))) return show('omr-out', alertBox('المفتاح يجب أن يحوي ' + arNum(n) + ' حرفًا.'));
      const formCode = $('omr-form-code')?.value || 'أ';
      const targetFormId = 'FORM-' + formCode;
      busy(triggerBtn, true);
      show('omr-out', h('p', {class: 'wisaa-muted'}, 'جارٍ القراءة…'));
      show('omr-resolve-box');
      let r;
      try {
        const pngBase64 = await imageToPng(fileOrBlob);
        r = await api('/api/wisaa/omr/read', {method: 'POST', body: {pngBase64, questionCount: n, ...marking, formIdByCode: {'أ': 'FORM-أ', 'ب': 'FORM-ب', 'ج': 'FORM-ج', 'د': 'FORM-د'}, persist: $('omr-persist').checked,
          answerKey: {formId: targetFormId, answerKey: letters.map((l, i) => ({slot: i + 1, questionId: 'q' + (i + 1), correctSlotLetter: l, points: marking.unit}))}}});
      } catch (err) {
        const msg = (err?.code === 'heic_unsupported' || isHeicFile(fileOrBlob))
          ? HEIC_UNSUPPORTED_MSG
          : 'تعذر قراءة صورة الورقة؛ تحقق من صيغة الملف وأعد المحاولة.';
        return show('omr-out', alertBox(msg));
      } finally {
        busy(triggerBtn, false);
      }
      if (!r.ok) return show('omr-out', fail(r));
      const g = r.data.graded || {};
      show('omr-out', r.data.duplicate ? alertBox(r.data.messageAr || 'ورقة مكررة.', 'ok') : null,
        g.blockedReason ? alertBox(g.messageAr) : h('p', {}, g.status === 'ready_for_approval' ? 'جاهزة للاعتماد: ' + arNum(g.totalEarned) + ' من ' + arNum(g.totalPossible) : 'تحتاج مراجعتك قبل الاعتماد (' + arNum((g.needsReview || []).length) + ' موضع).'),
        !window.WisaaOmrStudio && (g.needsReview || []).length ? h('ul', {}, (g.needsReview || []).map(it => h('li', {}, it.messageAr))) : null,
        r.data.persisted ? h('p', {class: 'wisaa-muted'}, r.data.persisted.saved ? 'حُفظت القراءة في مساحتك.' : 'كانت محفوظة سابقًا.') : h('p', {class: 'wisaa-muted'}, 'لم تُحفظ (قراءة فقط).'));
      window.WisaaOmrStudio?.renderAmbiguityResolver?.('omr-resolve-box', r.data, letters, {formCode});
      window.WisaaOmrStudio?.renderBatchQueue?.('omr-batch-box');
    }
    const omrFileEl = $('omr-file');
    if (omrFileEl) omrFileEl.multiple = true;
    // Keep only content fingerprints and a request signature. Source images
    // and the answer key have to be reselected in the same tab to continue.
    const pendingKey = 'wisaa_omr_pending_v1';
    const resumePanel = h('div', {id:'omr-continue', 'aria-live':'polite'});
    $('omr-out')?.before(resumePanel);
    let pending = null, scanning = false, sessionVersion = 0;
    try {
      const raw = JSON.parse(sessionStorage.getItem(pendingKey));
      if (raw?.sig && Array.isArray(raw.ids) && raw.ids.length <= 120) pending = raw;
    } catch {}
    function endRecovery() {
      pending = null;
      try { sessionStorage.removeItem(pendingKey); } catch {}
      resumePanel.replaceChildren();
    }
    function refreshRecovery() {
      const progress = window.WisaaOmrStudio?.batchProgress?.();
      if (!progress) return;
      if (!progress.storedBatch) return show(resumePanel, alertBox('حفظ الجلسة غير متاح. صدّر درجاتك قبل مغادرة الصفحة.'));
      if (!pending || scanning) return;
      const done = pending.ids.filter(id => progress.ids.includes(id)).length;
      if (done === pending.ids.length) return endRecovery();
      show(resumePanel,
        alertBox('دفعة غير مكتملة. حُفظت في هذا التبويب ' + arNum(done) + ' من ' + arNum(pending.ids.length) + ' ورقة. اختر الصور نفسها وأدخل المفتاح والنموذج وعدد الأسئلة كما كانت، ثم اقرأ الصور لمتابعة المتبقي فقط. لم تُحفظ الصور أو نص المفتاح.'),
        h('button', {type:'button', class:'wisaa-btn wisaa-btn-ghost', onclick:endRecovery}, 'إنهاء المتابعة مع إبقاء الدرجات المحفوظة'));
    }
    window.addEventListener('wisaa:omr-clear', endRecovery);
    window.addEventListener('wisaa:omr-updated', refreshRecovery);
    window.addEventListener('wisaa:identity-cleared', () => { sessionVersion++; endRecovery(); show('omr-out'); show('omr-resolve-box'); });
    document.addEventListener('DOMContentLoaded', refreshRecovery, {once:true});
    refreshRecovery();
    const digest = async data => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), b=>b.toString(16).padStart(2,'0')).join('');
    async function runOmrBatchScan(fileList, triggerBtn) {
      if (scanning) return;
      const files = Array.from(fileList || []).filter(Boolean);
      if (!files.length) return show('omr-out', alertBox('اختر صورة ورقة أو عدة أوراق أو التقط بالكاميرا أولًا.'));
      if (files.length === 1 && !pending) return runOmrScan(files[0], triggerBtn);
      const n = Number($('omr-count').value), marking = omrMarking(); if (!marking) return;
      const letters = [...$('omr-key').value.replace(/\s/g, '')];
      if (!Number.isInteger(n) || n < 1 || n > 60 || letters.length !== n || letters.some(l=>!'أبجد'.includes(l))) return show('omr-out', alertBox('أدخل مفتاحًا من أ، ب، ج، د بعدد الأسئلة نفسه (١–٦٠).'));
      const studio = window.WisaaOmrStudio;
      if (!studio?.batchProgress || !crypto.subtle) return show('omr-out', alertBox('تعذّر تشغيل متابعة الدفعة. افتح الصفحة في متصفح حديث واتصال آمن.'));
      if (files.length > studio.batchProgress().capacity) return show('omr-out', alertBox('قسّم الصور إلى دفعات لا تتجاوز ١٢٠ ورقة.'));
      const formCode = $('omr-form-code')?.value || 'أ', targetFormId = 'FORM-' + formCode;
      const version = sessionVersion;
      let readyCnt = 0, reviewCnt = 0, dupCnt = 0, errCnt = 0, heicCnt = 0;
      const reviewQueue = [];
      scanning = true;
      busy(triggerBtn, true);
      try {
        show('omr-out', h('p', {role:'status'}, 'جارٍ مطابقة ملفات الدفعة…'));
        const unique = new Map();
        const scope = JSON.stringify([n,formCode,letters,marking]);
        for (const file of files) {
          const id = await digest(new TextEncoder().encode(scope + await digest(await file.arrayBuffer())));
          if (!unique.has(id)) unique.set(id, file);
        }
        const ids = [...unique.keys()];
        const sig = await digest(new TextEncoder().encode(JSON.stringify([n,formCode,letters,marking,ids.slice().sort()])));
        if (version !== sessionVersion) return;
        if (pending && pending.sig !== sig) return show('omr-out', alertBox('اختلفت الصور أو المفتاح أو النموذج عن الدفعة غير المكتملة. لم نغيّر درجاتها.'));
        const progress = studio.batchProgress();
        const rest = ids.filter(id=>!progress.ids.includes(id));
        if (progress.count + rest.length > progress.capacity) return show('omr-out', alertBox('لا تتسع الدفعة لهذه الصور. صدّر الدرجات وابدأ دفعة جديدة، أو اختر عددًا أقل.'));
        const restored = ids.length - rest.length;
        readyCnt = restored;
        dupCnt = files.length - ids.length;
        pending = {ids,sig};
        sessionStorage.setItem(pendingKey,JSON.stringify(pending));
        resumePanel.replaceChildren();
        show('omr-resolve-box');
        for (const id of rest) {
          if (version !== sessionVersion || !pending) return;
          const file = unique.get(id);
          show('omr-out', h('p', {class:'wisaa-muted'}, 'جارٍ قراءة الورقة ' + arNum(readyCnt+reviewCnt+errCnt+1) + ' من ' + arNum(ids.length) + '…'));
          try {
            const pngBase64 = await imageToPng(file);
            if (version !== sessionVersion || !pending) return;
            const r = await api('/api/wisaa/omr/read', {method: 'POST', body: {pngBase64, questionCount: n, ...marking, formIdByCode: {'أ': 'FORM-أ','ب': 'FORM-ب','ج': 'FORM-ج','د': 'FORM-د'}, persist: Boolean(me && $('omr-persist')?.checked),
              answerKey: {formId: targetFormId, answerKey: letters.map((l, qi) => ({slot: qi + 1, questionId: 'q' + (qi + 1), correctSlotLetter: l, points: marking.unit}))}}});
            if (version !== sessionVersion || !pending) return;
            if (!r.ok) { errCnt++; continue; }
            if (r.data.duplicate) dupCnt++;
            const g = r.data.graded || {};
            if (g.status === 'ready_for_approval' && !(g.needsReview || []).length) {
              const added = studio.addSheetToBatch({
                fingerprint:g.fingerprint || r.data.fingerprint || id, resumeId:id,
                studentLabel:file.name.replace(/\.[^.]+$/, ''), formCode,
                earned:g.totalEarned ?? 0, possible:g.totalPossible ?? n,
              });
              if (added) readyCnt++; else errCnt++;
            } else {
              reviewCnt++;
              reviewQueue.push({name:file.name, data:{...r.data,resumeId:id}, count:(g.needsReview || []).length});
            }
          } catch (err) {
            errCnt++;
            if (err?.code === 'heic_unsupported' || isHeicFile(file)) heicCnt++;
          }
        }
      } catch {
        return show('omr-out', alertBox('تعذّر تجهيز استرداد الدفعة. تحقق من الملفات وسماح المتصفح بتخزين بيانات الجلسة.'));
      } finally {
        scanning = false;
        refreshRecovery();
        busy(triggerBtn, false);
      }
      show('omr-out',
        alertBox('انتهى مسح الدفعة (' + arNum(files.length) + ' ورقة): جاهزة للاعتماد ' + arNum(readyCnt) + ' · محالة للمراجعة اليدوية ' + arNum(reviewCnt) + (dupCnt ? ' · مكررة ' + arNum(dupCnt) : '') + (errCnt ? ' · تعذّرت ' + arNum(errCnt) : '') + ' — لم تُعتمد أي ورقة بها تظليل ملتبس تلقائيًا.', reviewCnt > 0 || errCnt > 0 ? 'warn' : 'ok'),
        heicCnt ? alertBox(HEIC_UNSUPPORTED_MSG, 'warn') : null,
        reviewQueue.length ? h('div', {class: 'wisaa-stack wisaa-mt'}, reviewQueue.map((rq, idx) =>
          h('div', {class: 'wisaa-actions-row'},
            h('span', {class: 'wisaa-badge wisaa-badge--amber'}, rq.name + ' (' + arNum(rq.count) + ' موضع للمراجعة)'),
            h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', onclick: () => window.WisaaOmrStudio?.renderAmbiguityResolver?.('omr-resolve-box', rq.data, letters, {formCode})}, 'مراجعة الورقة #' + arNum(idx + 1))))) : null);
      if (reviewQueue.length) window.WisaaOmrStudio?.renderAmbiguityResolver?.('omr-resolve-box', reviewQueue[0].data, letters, {formCode});
      window.WisaaOmrStudio?.renderBatchQueue?.('omr-batch-box');
    }
    $('omr-read-btn')?.addEventListener('click', e => runOmrBatchScan($('omr-file')?.files, e.currentTarget));
    $('omr-cam-btn')?.addEventListener('click', e => {
      const btn = e.currentTarget;
      if (!window.WisaaOmrStudio?.openCameraModal) {
        $('omr-file')?.click();
        return;
      }
      window.WisaaOmrStudio.openCameraModal({
        fallbackFileInputId: 'omr-file',
        returnFocusEl: btn,
        onCapture: blob => runOmrScan(blob, btn),
      });
    });
    let rosterB64 = null;
    $('roster-preview-btn')?.addEventListener('click', async e => {
      const f = $('roster-file').files[0]; if (!f) return show('roster-out', alertBox('اختر ملف Excel.'));
      const btn = e.currentTarget; busy(btn, true);
      let r;
      try {
        rosterB64 = await fileToBase64(f);
        r = await api('/api/wisaa/import/roster', {method: 'POST', body: {fileBase64: rosterB64, commit: false}});
      } finally { busy(btn, false); }
      if (!r.ok) return show('roster-out', fail(r), r.status === 401 ? h('a', {href: loginHref()}, 'سجّل الدخول') : null);
      const d = r.data.diff; $('roster-commit-btn').disabled = false;
      show('roster-out', h('ul', {}, h('li', {}, 'إضافة: ' + arNum(d.added.length)), h('li', {}, 'نقل فصل: ' + arNum(d.updated.length)), h('li', {}, 'دون تغيير: ' + arNum(d.unchanged.length)), h('li', {}, 'يحتاج مراجعة: ' + arNum(d.needsReview.length)), h('li', {}, 'غير موجود في الملف (يبقى دون حذف): ' + arNum(d.absentFromFile.length))));
    });
    $('roster-commit-btn')?.addEventListener('click', async e => {
      const btn = e.currentTarget; busy(btn, true);
      let r;
      try { r = await api('/api/wisaa/import/roster', {method: 'POST', body: {fileBase64: rosterB64, commit: true}}); } finally { busy(btn, false); }
      show('roster-out', r.ok ? alertBox(r.data.persisted.reimport ? 'هذا الملف مستورد سابقًا؛ لم يتغير شيء.' : 'حُفظ الكشف: ' + arNum(r.data.rosterSize) + ' طالبًا.', 'ok') : fail(r));
    });
  }

  // ---------- analytics ----------
  let lastExcellence = [], lastAnalysisPayload = null, lastAnalysisReload = null, analysisRevision = 0;
  function beginAnalysisRequest() {
    analysisRevision++;
    document.dispatchEvent(new Event('wisaa:analysis-reset'));
    lastAnalysisPayload = null; lastAnalysisReload = null; lastExcellence = [];
    if ($('noor-source-panel')?.dataset.state === 'loading') {
      $('noor-source-panel').dataset.state = 'superseded';
      if ($('noor-source-meta')) $('noor-source-meta').textContent = 'بدأ طلب تحليل أحدث؛ أعد تحليل هذا المصدر عند العودة إليه';
      show('noor-output', h('p', {class: 'wisaa-muted'}, 'أُوقف عرض الطلب السابق لأن طلب تحليل أحدث بدأ. لن تُستبدل النتائج الحالية باستجابة قديمة.'));
    }
    if ($('analytics-connect-btn')) $('analytics-connect-btn').disabled = true;
    if ($('cert-from-excellence')) $('cert-from-excellence').disabled = true;
    if ($('analytics-next-actions')) $('analytics-next-actions').hidden = true;
    show('analytics-connect-out', h('p', {class: 'wisaa-muted'}, 'أكمل تحليل المصدر الحالي قبل إنشاء الخطة وكراسة الطالب والتقرير.'));
    return analysisRevision;
  }
  function isCurrentAnalysisRequest(revision) { return revision === analysisRevision; }
  function setAnalysisConnection(d, saveSource = null) {
    lastAnalysisPayload = d.interventionPayload || null;
    lastAnalysisReload = saveSource;
    if ($('analytics-next-actions')) $('analytics-next-actions').hidden = false;
    const btn = $('analytics-connect-btn');
    if (btn) btn.disabled = !lastAnalysisPayload;
    if (lastAnalysisPayload) {
      show('analytics-connect-out', alertBox('المصدر محفوظ وجاهز للربط. ستُحسب الخطة والتقرير من نسخته المحفوظة.', 'ok'));
      return;
    }
    show('analytics-connect-out',
      alertBox(d.interventionIssue?.messageAr || 'هذا تحليل للمعاينة. احفظ مصدره في مساحتك قبل ربط الخطة والتقرير.'),
      me && saveSource ? h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', onclick: async e => {
        const target = e.currentTarget; busy(target, true);
        try { await saveSource(); } finally { busy(target, false); }
      }}, 'حفظ المصدر وتجهيز الربط') : (!me ? h('a', {href: loginHref(), class: 'wisaa-btn wisaa-btn-secondary'}, 'تسجيل الدخول لحفظ المصدر') : null));
  }
  function prepareNoorAnalysis() {
    const slot = typeof document !== 'undefined' && typeof document.getElementById === 'function' ? document.getElementById('noor-mapping-slot') : null;
    if (slot && slot.dataset && slot.dataset.mounted === '1') { slot.hidden = true; slot.replaceChildren(); }
    const panel = $('noor-source-panel');
    if (panel) { panel.open = true; panel.dataset.state = 'loading'; }
    if ($('noor-source-meta')) $('noor-source-meta').textContent = 'جارٍ تحليل المصدر الحالي…';
    if ($('noor-output')) $('noor-output').dataset.state = 'loading';
    show('noor-output', h('p', {role: 'status'}, 'جارٍ تحليل صفوف المصدر الحالي…'));
  }
  function invalidateNoorDraft() {
    const panel = $('noor-source-panel');
    if (!panel || !['ready', 'loading', 'incomplete'].includes(panel.dataset.state)) return;
    beginAnalysisRequest();
    const slot = typeof document !== 'undefined' && typeof document.getElementById === 'function' ? document.getElementById('noor-mapping-slot') : null;
    if (slot && slot.dataset && slot.dataset.mounted === '1') { slot.hidden = true; slot.replaceChildren(); }
    panel.open = true; panel.dataset.state = 'dirty';
    if ($('noor-source-meta')) $('noor-source-meta').textContent = 'تغيّر المصدر أو الدرجة العظمى أو العتبات؛ أعد التحليل';
    if ($('noor-output')) $('noor-output').dataset.state = 'dirty';
    show('noor-output', alertBox('تغيّر الإدخال. اضغط «حلّل الملف» أو «حلّل النص» لتحديث النتائج قبل التصدير أو المتابعة.'));
  }
  function parseRemeasurementRows(rawText) {
    const records = [], errors = [];
    const lines = String(rawText || '').split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim(); if (!line) continue;
      const parts = line.split(/[|\t]/.test(line) ? /[|\t]/ : /[,،]/).map(x => x.trim());
      if (![2, 3].includes(parts.length) || parts.some(x => !x)) { errors.push('السطر ' + arNum(i + 1) + ': استخدم «الاسم | الدرجة» أو «معرف الطالب | الاسم | الدرجة».'); continue; }
      if (parts.length === 3) records.push({studentId: parts[0], identitySource: 'explicit', name: parts[1], score: parts[2]});
      else records.push({name: parts[0], score: parts[1]});
    }
    if (records.length > 2000) errors.push('تجاوز الإدخال ٢٠٠٠ صف؛ قسّمه إلى دفعات. لم يُحذف أي صف.');
    if (!records.length && !errors.length) errors.push('أدخل صفًا واحدًا على الأقل للقياس البعدي.');
    return {records, errors};
  }
  async function submitPlanMutation(planId, expectedVersion, payload, remeasure = false) {
    if (!Number.isInteger(expectedVersion) || expectedVersion < 0) return {ok: false, status: 409, data: {error: 'plan_changed', messageAr: 'حدّث نسخة الخطة قبل الحفظ؛ بقيت المدخلات كما هي.'}};
    const body = {...payload, expectedVersion};
    try { body.operationId = await operationIdFor(remeasure ? 'plan-remeasurement' : 'plan-execution', {planId, ...body}); }
    catch { return {ok: false, status: 0, data: {messageAr: 'تعذر تثبيت عملية الحفظ. بقيت المدخلات كما هي؛ أعد المحاولة عبر اتصال آمن.'}}; }
    return api('/api/wisaa/plans/' + encodeURIComponent(planId) + (remeasure ? '/remeasure' : ''), {method: remeasure ? 'POST' : 'PATCH', body});
  }
  function reportRefreshTargets(report) {
    const targets = [], seen = new Set();
    const add = (kind, ref, body, label) => {
      const key = kind + ':' + ref;
      if (ref && !seen.has(key)) { seen.add(key); targets.push({kind, body, label}); }
    };
    for (const section of report.sections || []) {
      const ref = typeof section?.sourceRef === 'string' ? section.sourceRef : '';
      if (ref.startsWith('plan:')) add('plan', ref, {planId: ref.slice(5)}, 'تحديث متابعة الخطة والقياس');
      if (section?.computed && ref.startsWith('assessment:')) add('assessment', ref, {assessmentId: ref.slice(11)}, 'تحديث المؤشرات من الاختبار');
      if (section?.computed && ['noor_import', 'forms_import'].includes(section.sourceType)) add('import', ref, {sourceType: section.sourceType, sourceRef: ref}, 'تحديث النتائج من الملف المحفوظ');
    }
    return targets.sort((a, b) => Number(b.kind === 'plan') - Number(a.kind === 'plan'));
  }
  async function refreshReportSource(reportId, expectedVersion, source) {
    const body = {...source, expectedVersion};
    try { body.operationId = await operationIdFor('report-source-refresh', {reportId, ...body}); }
    catch { return {ok: false, status: 0, data: {messageAr: 'تعذر تثبيت عملية تحديث التقرير. أعد المحاولة؛ بقيت المسودة كما هي.'}}; }
    return api('/api/wisaa/reports/' + encodeURIComponent(reportId) + '/refresh-computed', {method: 'POST', body});
  }
  function planLinkedReportNotice(linkedReport) {
    if (!linkedReport) return [];
    const message = linkedReport.status === 'updated_draft'
      ? 'حُدّثت مسودة التقرير ببيانات التنفيذ والقياس الجديدة.'
      : linkedReport.status === 'source_changed'
        ? 'تغيّر مصدر التقرير المرتبط. افتح التقرير لمراجعة التحديث؛ تبقى النسخة المعتمدة محفوظة، وقد تتطلب الحالة إعادةً للتعديل أو مسودة جديدة.'
        : 'تعذر تحديث التقرير المرتبط تلقائيًا. افتحه لمراجعة المصدر وأحدث النتائج.';
    return [alertBox(message, linkedReport.status === 'updated_draft' ? 'ok' : 'warn'),
      linkedReport.id ? h('a', {class: 'wisaa-btn wisaa-btn-ghost', href: '/wisaa/reports?reportId=' + encodeURIComponent(linkedReport.id)}, 'افتح التقرير المرتبط') : null];
  }
  function noorFinite(value) {
    return value !== null && value !== undefined && value !== '' && typeof value !== 'boolean' && Number.isFinite(Number(value));
  }
  function noorStatusLabel(row) {
    if (row.duplicate) return 'مكرر — مستبعد من المؤشرات';
    return ({graded: 'مصحح', absent: 'غائب', unrecorded: 'لم يُرصد', exempt: 'معفى', grading: 'قيد التصحيح', incomplete: 'غير مكتمل', missing: 'درجة مفقودة', invalid: 'قيمة تحتاج مراجعة', negative_score: 'درجة سالبة — تحتاج مراجعة', exceeds_max: 'تتجاوز العظمى — تحتاج مراجعة'})[row.status] || 'يحتاج مراجعة';
  }
  function noorResultModel(d) {
    const exactRat = v => {
      if (!noorFinite(v)) return null;
      let s = String(v).trim().replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, c => String(c.charCodeAt(0) - 1776)).replace(',', '.');
      if (/e/i.test(s)) s = Number(s).toFixed(12).replace(/0+$/, '').replace(/\.$/, '');
      const neg = s.startsWith('-'); s = s.replace(/^[+-]/, '');
      const [ip = '0', fp = ''] = s.split('.');
      if (typeof BigInt !== 'function') return null;
      return {num: (neg ? -1n : 1n) * BigInt((ip + fp) || '0'), den: 10n ** BigInt(fp.length)};
    };
    const maxScore = d.maxScore ?? d.confirmedMaxScore ?? null;
    const cmpPct = (row, pct) => {
      const mx = noorFinite(row.maxScore) ? row.maxScore : maxScore;
      const sc = row.rawScoreExact ?? row.rawScore ?? row.score;
      const a = exactRat(sc), b = exactRat(mx), p = exactRat(pct);
      if (a && b && p && b.num > 0n) {
        const l = a.num * b.den * 100n * p.den, r = p.num * b.num * a.den;
        return l > r ? 1 : l < r ? -1 : 0;
      }
      return row.percent < pct ? -1 : row.percent > pct ? 1 : 0;
    };
    const analysis = d.combined || d.analysis || {}, counts = analysis.counts || {}, stats = analysis.stats || {};
    // A single row contract feeds the roster, groups, charts and CSV. Older full
    // cohort responses are supported, but an incomplete response never exports.
    const fallback = [...(analysis.gradedItems || []).map(r => ({...r, status: 'graded', includedInMetrics: true})), ...(analysis.nonGradedItems || [])];
    const rows = (Array.isArray(d.rows) ? d.rows : Array.isArray(analysis.rows) ? analysis.rows : fallback).map(r => ({...r, name: String(r.name || ''), percent: noorFinite(r.percent) ? Number(r.percent) : null}));
    const graded = rows.filter(r => r.status === 'graded' && !r.duplicate && r.includedInMetrics !== false && noorFinite(r.score));
    const included = new Set(graded), excluded = rows.filter(r => !included.has(r));
    const complete = Number.isInteger(counts.enrolled) && rows.length === counts.enrolled && graded.length === counts.graded;
    const supportCutoffPct = noorFinite(d.thresholds?.supportCutoffPct) ? Number(d.thresholds.supportCutoffPct) : 60;
    const excellenceCutoffPct = noorFinite(d.thresholds?.excellenceCutoffPct) ? Number(d.thresholds.excellenceCutoffPct) : 85;
    const percentRows = graded.filter(r => r.percent !== null && r.percent >= 0 && r.percent <= 100);
    const canClassify = complete && graded.length > 0 && percentRows.length === graded.length;
    const groups = {excellence: [], practice: [], support: [], absent: [], excluded: [], unclassified: []};
    for (const row of graded) {
      if (!canClassify) groups.unclassified.push(row);
      else (cmpPct(row, supportCutoffPct) < 0 ? groups.support : cmpPct(row, excellenceCutoffPct) >= 0 ? groups.excellence : groups.practice).push(row);
    }
    for (const row of excluded) (['absent', 'unrecorded'].includes(row.status) && !row.duplicate ? groups.absent : groups.excluded).push({...row, statusLabel: noorStatusLabel(row)});
    const masteryPercent = canClassify ? Math.round(groups.excellence.length / graded.length * 10000) / 100 : null;
    return {analysis, counts, stats, rows, graded, excluded, complete, canClassify, groups, masteryPercent, supportCutoffPct, excellenceCutoffPct,
      maxScore, cmpPct, scores: canClassify ? percentRows.map(r => r.percent) : []};
  }
  function noorCsvRows(model) {
    if (!model.complete) return [];
    const cmp = typeof model.cmpPct === 'function' ? model.cmpPct : ((r, pct) => r.percent < pct ? -1 : r.percent > pct ? 1 : 0);
    return model.rows.map((r, i) => {
      const included = r.status === 'graded' && !r.duplicate && r.includedInMetrics !== false;
      const tier = !included ? 'مستبعد من المتوسط' : !model.canClassify ? 'العظمى غير مؤكدة' : cmp(r, model.supportCutoffPct) < 0 ? 'دعم علاجي' : cmp(r, model.excellenceCutoffPct) >= 0 ? 'إتقان وتفوق' : 'ممارسة وتثبيت';
      const explicitId = r.identitySource === 'explicit' || r.externalId ? r.studentId : '';
      return [i + 1, explicitId || '', r.name, r.className || '', noorStatusLabel(r), noorFinite(r.score) ? Number(r.score) : '', r.maxScore ?? model.maxScore ?? '', r.percent === null ? '' : Math.round(r.percent * 100) / 100 + '%', tier, r.rawScore ?? '', r.reviewReason || ''];
    });
  }
  function setNoorSourceSummary(model, d, sourceName) {
    const title = $('noor-source-title'), meta = $('noor-source-meta'), action = $('noor-source-action'), panel = $('noor-source-panel');
    if (title) title.textContent = sourceName || (d.sourceType === 'noor_file_import' ? 'كشف نور — ملف Excel' : 'كشف نور — جدول ملصق');
    if (meta) meta.textContent = 'عدد الصفوف: ' + arNum(model.rows.length) + ' · الدرجات المرصودة: ' + arNum(model.graded.length) + ' · ' + (model.maxScore ? 'العظمى ' + arNum(model.maxScore) : 'العظمى غير مؤكدة') + (d.persisted ? ' · محفوظ في مساحتك' : ' · معاينة غير محفوظة');
    if (action) action.textContent = 'استبدال المصدر أو تعديل الدرجة العظمى';
    if (panel) { panel.open = !model.complete; panel.dataset.state = model.complete ? 'ready' : 'incomplete'; }
    const output = $('noor-output');
    if (output) output.dataset.state = model.complete ? 'ready' : 'incomplete';
    const example = $('noor-example-panel');
    if (example) example.open = false;
  }
  function noorSheetControls(sheets, required, run) {
    const choices = {};
    const changed = () => {
      // Invalidate previous charts, CSV actions and save handlers immediately.
      if (editor.dataset.changed) return;
      editor.dataset.changed='1';
      beginAnalysisRequest();
      const slot = typeof document !== 'undefined' && typeof document.getElementById === 'function' ? document.getElementById('noor-mapping-slot') : null;
      if (slot && slot.dataset && slot.dataset.mounted === '1' && required) {
        slot.hidden = false;
        show(slot, editor, alertBox('تغيّر الاختيار. أعد التحليل لتحديث النتائج قبل الحفظ.'));
      } else {
        show('noor-output',editor,alertBox('تغيّر الاختيار. أعد التحليل لتحديث النتائج قبل الحفظ.'));
      }
    };
    const submitSelection = () => {
      const mappingBySheet={}, selected=[];
      for(const [index,{use,...fields}] of Object.entries(choices)) if(use.checked) {
        selected.push(Number(index));
        if(!fields.nameCol) continue; // An opt-in hidden sheet is read for the first time.
        const values=Object.fromEntries(Object.entries(fields).map(([key,el])=>[key,Number(el.value)]));
        const used=Object.values(values).filter(n=>n>=0);
        if(values.nameCol<0 || values.scoreCol<0 || new Set(used).size !== used.length)
          return show(error,alertBox('اختر عمودًا مختلفًا لكل حقل وتأكد من تحديد الاسم والدرجة.'));
        mappingBySheet[index]=values;
      }
      if (!selected.length) return show(error,alertBox('اختر ورقة واحدة على الأقل.'));
      return run({mappingBySheet,sheets:selected});
    };
    const colLabel = (s, v, i) => {
      const samples = Array.isArray(s.mapping?.sampleValues?.[i]) && s.mapping.sampleValues[i].length
        ? ' (قيم: ' + s.mapping.sampleValues[i].map(x => arNum(x)).join('، ') + ')'
        : '';
      return arNum(i+1)+' · '+(v||'بلا عنوان') + samples;
    };
    const cards=sheets.map(s=>{
      const use=h('input',{type:'checkbox',checked:s.selected,onchange:changed});
      const choice=choices[s.index]={use};
      const fields=[];
      for(const [key,label] of [['nameCol','اسم الطالب'],['scoreCol','الدرجة'],['idCol','معرّف الطالب'],['classCol','الفصل']]) {
        if(!s.mapping) break;
        const col=s.mapping[key];
        const select=choice[key]=h('select',{class:'wisaa-input',onchange:changed,'aria-label':label+' في '+s.name},
          h('option',{value:'-1',selected:col<0},key==='scoreCol'||key==='nameCol'?'اختر العمود':'غير محدد'),
          ...s.mapping.headers.map((v,i)=>h('option',{value:i,selected:i===col},colLabel(s,v,i))));
        select.value=String(col);
        fields.push(h('label',{},label,select));
      }
      const dupScoreCols = required && Array.isArray(s.mapping?.scoreCols) && s.mapping.scoreCols.length > 1 ? s.mapping.scoreCols : [];
      const quickScorePick = dupScoreCols.length
        ? h('div',{class:'wisaa-actions-row wisaa-mt',role:'group','aria-label':'اختيار سريع لعمود الدرجة في '+s.name},
            ...dupScoreCols.map(colIdx => h('button',{
              type:'button',
              class:'wisaa-btn wisaa-btn-secondary',
              onclick:() => {
                if (choice.scoreCol) choice.scoreCol.value = String(colIdx);
                return submitSelection();
              }
            }, 'اعتماد عمود ' + colLabel(s, s.mapping.headers[colIdx], colIdx))))
        : null;
      return h('div',{class:'wisaa-mt'},
        h('label',{class:'wisaa-check'},sheets.length>1 || s.state!=='visible' ? use : null,s.name,
          s.state!=='visible'?' · ورقة مخفية. اخترها صراحةً لتضمينها.':''),
        quickScorePick,
        fields.length?h('div',{class:'wisaa-form-grid'},fields):null);
    });
    const error=h('div',{'aria-live':'polite'});
    const applyBtn = h('button',{class:'wisaa-btn wisaa-btn-primary',type:'button',onclick:submitSelection},'اعتمد الاختيار وأعد التحليل');
    const editor = required
      ? h('section',{class:'wisaa-subcard noor-mapping-card',role:'region','aria-labelledby':'noor-mapping-heading'},
          h('h3',{id:'noor-mapping-heading',tabindex:'-1'},'أي عمود يمثل الدرجة؟'),
          h('p',{class:'wisaa-muted'},'لم تُحسب أي نتيجة لأن أكثر من عمود يحتمل أن يكون الدرجة أو ينقص تعيين الأعمدة. اختر العمود الصحيح بالاعتماد على العنوان والقيم الظاهرة أدناه؛ تبقى الدرجة العظمى والعتبات وخيار الحفظ محفوظة.'),
          cards, error, h('div',{class:'wisaa-actions-row wisaa-mt'}, applyBtn))
      : h('details',{class:'wisaa-details wisaa-mt',open:false},
          h('summary',{},'مراجعة الأعمدة والأوراق ('+arNum(sheets.filter(s=>s.selected).length)+' من '+arNum(sheets.length)+')'),
          h('p',{class:'wisaa-muted'},'الأرقام تعني ترتيب الأعمدة من بداية الجدول. لتفريق الأسماء المتشابهة اختر معرّفًا فريدًا.'), cards, error, applyBtn);
    return editor;
  }
  function renderNoor(d, {saveSource = null, sourceName = '', remap = null, onFixRow = null} = {}) {
    if (noorFinite(d.inferredMaxScore) && $('noor-max') && !$('noor-max').value.trim()) {
      $('noor-max').value = String(d.inferredMaxScore);
    }
    const buildLocalManagerSummaryText = (m, srcName) => {
      const st = m.stats, cn = m.counts, gr = m.groups;
      const fPct = v => noorFinite(v) ? arNum(v) + '٪' : '—';
      const day = new Date(Date.now() + 10800000).toISOString().slice(0, 10);
      const lines = [
        'موجز نتائج تحليل نور (نسخة للمدير — خالية من أسماء ومعرّفات الطلاب)',
        'المصدر: ' + (srcName || 'كشف نور') + ' · تاريخ المعاينة (الرياض): ' + day,
        'المسجلون: ' + arNum(cn.enrolled) + ' · الدرجات المرصودة: ' + arNum(cn.graded) + ' · الغائبون: ' + arNum(cn.absent || 0) + ' · المعفَون: ' + arNum(cn.exempt || 0) + ' · ناقص/فارغ: ' + arNum(cn.missing || 0),
      ];
      if (cn.graded < 5) {
        lines.push('تنبيه خصوصية: أقل من ٥ درجات مرصودة؛ حُجبت النسب المئوية والتفاصيل لحماية خصوصية الطلاب.');
      } else {
        lines.push('متوسط النسب: ' + fPct(st.equalWeightPercentMean) + (noorFinite(st.mean) && m.maxScore ? ' (متوسط الدرجات ' + arNum(st.mean) + ' من ' + arNum(m.maxScore) + ')' : ''));
        lines.push('نسبة النجاح: ' + fPct(st.passRatePercent) + (noorFinite(st.passCount) ? ' (' + arNum(st.passCount) + ' من ' + arNum(m.analysis.contract?.denominator ?? cn.graded) + ')' : ''));
        lines.push('توزيع المستويات (بدون أسماء): إتقان وتفوق (≥' + arNum(m.excellenceCutoffPct) + '٪): ' + arNum(gr.excellence.length) + ' · ممارسة وتثبيت: ' + arNum(gr.practice.length) + ' · دعم علاجي (<' + arNum(m.supportCutoffPct) + '٪): ' + arNum(gr.support.length));
      }
      lines.push('ملاحظة: معاينة محلية للطباعة فقط (لا تتضمن أسماء طلاب؛ للحفظ السحابي والاعتماد المدرسي الرسمي يلزم تسجيل الدخول).');
      return lines.join('\n');
    };
    const model = noorResultModel(d), {stats: s, counts: n, groups} = model;
    const resultRevision = analysisRevision;
    const controls = remap && d.sheets?.length ? noorSheetControls(d.sheets,d.mappingRequired,remap) : null;
    const issues = d.reviewIssues || [];
    const canUse = model.complete && model.canClassify && !issues.length && !d.mappingRequired;
    const message = !model.complete ? 'لم تكتمل صفوف المصدر في الاستجابة؛ أعد تحليل المصدر قبل إنشاء الخطة أو تصدير النتائج.' :
      'أكّد الأعمدة والدرجة العظمى وصحّح أخطاء الصفوف قبل حفظ التحليل أو ربطه بالخطة.';
    lastExcellence = canUse ? groups.excellence.map(r => r.name) : [];
    setAnalysisConnection(canUse ? d : {...d, interventionPayload: null, interventionIssue: {messageAr:message}}, canUse ? saveSource : null);
    if ($('cert-from-excellence')) $('cert-from-excellence').disabled = !lastExcellence.length;
    setNoorSourceSummary(model, d, sourceName);
    const slot = typeof document !== 'undefined' && typeof document.getElementById === 'function' ? document.getElementById('noor-mapping-slot') : null;
    const hasLiveSlot = Boolean(slot && slot.dataset && slot.dataset.mounted === '1');
    if (hasLiveSlot && !d.mappingRequired) { slot.hidden = true; slot.replaceChildren(); }
    if (issues.length || d.mappingRequired) {
      const panel=$('noor-source-panel');
      if(panel) {panel.open=!d.mappingRequired || !hasLiveSlot; panel.dataset.state='incomplete';}
      if($('noor-source-meta')) $('noor-source-meta').textContent='لم يُعتمد الكشف. راجع الأعمدة والصفوف المحددة.';
    }
    if (d.mappingRequired) {
      const alertNode = alertBox('لم تُحسب أي نتيجة لأن تعيين الأعمدة أو الأوراق يحتاج اختيارك.');
      const focusHeading = () => {
        const heading = typeof document !== 'undefined' && typeof document.getElementById === 'function' ? document.getElementById('noor-mapping-heading') : null;
        if (heading) {
          heading.scrollIntoView?.({behavior: 'smooth', block: 'start'});
          heading.focus?.({preventScroll: false});
        }
      };
      if (hasLiveSlot) {
        slot.hidden = false;
        show(slot, controls || alertNode);
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(focusHeading);
        else focusHeading();
        if (typeof setTimeout === 'function') setTimeout(focusHeading, 60);
        return [alertNode];
      }
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(focusHeading);
      if (typeof setTimeout === 'function') setTimeout(focusHeading, 60);
      return [alertNode, controls];
    }
    const samplePreview = $('noor-sample-preview');
    if (samplePreview) samplePreview.hidden = true;
    const pct = value => noorFinite(value) ? arNum(value) + '٪' : '—';
    const metric = (label, value, detail) => h('div', {class: 'noor-metric'}, h('span', {}, label), h('strong', {}, value), h('small', {}, detail));
    const chartsWrap = h('div', {class: 'wchart-mount wisaa-mt'});
    if (window.WisaaCharts && model.complete) {
      window.WisaaCharts.renderAnalyticsSuite(chartsWrap, {
        mastery: groups.excellence.length, practice: groups.practice.length, support: groups.support.length,
        absent: groups.absent.length, otherExcluded: groups.excluded.length, unclassified: groups.unclassified.length,
        gradedTotal: model.graded.length, canComputeMastery: model.canClassify,
        supportCutoffPct: model.supportCutoffPct, excellenceCutoffPct: model.excellenceCutoffPct,
        scores: model.scores, groups,
        histogramEmptyMessage: model.graded.length && !model.canClassify ? 'أكد الدرجة العظمى لكل درجة مرصودة ثم أعد التحليل لعرض توزيع النسب.' : 'لا توجد درجات مصححة لعرض توزيعها؛ الحالات غير المرصودة تبقى مستبعدة.',
      }, {
        onCopySupport: () => {
          if (resultRevision !== analysisRevision) {
            uiToast('تغيّر المصدر؛ أكمل التحليل الحالي قبل نسخ قائمة الدعم.', 'warn');
            return false;
          }
          return true;
        },
        onSendCertificates: names => {
          if (resultRevision !== analysisRevision) return uiToast('تغيّر المصدر؛ أكمل التحليل الحالي قبل تجهيز الشهادات.', 'warn');
          // Use the same current roster as the studio action, even on a second import.
          if (names.length) $('cert-from-excellence')?.click();
        },
      });
    }
    const exportNoorCsvBtn = h('button', {
      type: 'button', class: 'wisaa-btn wisaa-btn-secondary', disabled: !model.complete || !model.rows.length || issues.length>0,
      onclick: () => {
        if (resultRevision !== analysisRevision) return uiToast('تغيّر المصدر؛ أكمل التحليل الحالي قبل التصدير.', 'warn');
        if (issues.length) return;
        const rows = noorCsvRows(model);
        if (!rows.length) return uiToast('لا توجد صفوف مكتملة للتصدير. أعد تحليل المصدر؛ لم يُنشأ ملف فارغ.', 'warn');
        downloadCsv('wisaa-noor-analytics-' + new Date(Date.now() + 10800000).toISOString().slice(0, 10) + '.csv',
          ['م', 'معرف الطالب', 'اسم الطالب', 'الفصل', 'الحالة', 'الدرجة', 'العظمى', 'النسبة', 'المجموعة', 'القيمة الأصلية', 'سبب المراجعة'], rows);
      },
    }, 'تصدير التحليل CSV (Excel / نور)');
    const managerCardHost = h('div', {id: 'noor-local-manager-host', class: 'wisaa-mt', hidden: true});
    const managerSummaryBtn = h('button', {
      type: 'button', id: 'noor-local-manager-btn', class: 'wisaa-btn wisaa-btn-secondary',
      disabled: !model.complete || !model.rows.length || issues.length > 0 || !model.canClassify,
      onclick: () => {
        if (resultRevision !== analysisRevision) return uiToast('تغيّر المصدر؛ أكمل التحليل الحالي أولًا.', 'warn');
        managerCardHost.hidden = !managerCardHost.hidden;
        if (managerCardHost.hidden) return;
        const summaryText = buildLocalManagerSummaryText(model, sourceName);
        const copyStatus = h('small', {class: 'wisaa-muted', role: 'status'});
        const day = new Date(Date.now() + 10800000).toISOString().slice(0, 10);
        show(managerCardHost, h('section', {id: 'noor-local-manager-card', class: 'wisaa-subcard noor-manager-card', role: 'region', 'aria-label': 'بطاقة موجز المدير بدون أسماء'},
          h('div', {class: 'noor-results-head'},
            h('h4', {}, 'بطاقة موجز للمدير — خالية من أسماء الطلاب'),
            h('span', {class: 'wisaa-badge'}, 'معاينة محلية · بدون أسماء')),
          h('p', {class: 'wisaa-muted'}, 'المصدر: ' + (sourceName || 'كشف نور') + ' · تاريخ المعاينة (الرياض): ' + day + ' · لا تتضمن أي أسماء أو معرّفات فردية.'),
          n.graded < 5
            ? alertBox('أقل من ٥ درجات مرصودة؛ حُجبت النسب المئوية والتوزيع التفصيلي تلقائيًا لحماية خصوصية الطلاب.')
            : h('div', {class: 'noor-key-metrics'},
                metric('الدرجات المرصودة', arNum(n.graded), 'من ' + arNum(n.enrolled) + ' · غائب ' + arNum(n.absent || 0) + ' · معفى ' + arNum(n.exempt || 0)),
                metric('متوسط النسب', pct(s.equalWeightPercentMean), noorFinite(s.mean) && model.maxScore ? arNum(s.mean) + ' من ' + arNum(model.maxScore) : ''),
                metric('نسبة النجاح', pct(s.passRatePercent), noorFinite(s.passCount) ? arNum(s.passCount) + ' من ' + arNum(model.analysis.contract?.denominator ?? n.graded) : ''),
                metric('توزيع المستويات', arNum(groups.excellence.length) + ' / ' + arNum(groups.practice.length) + ' / ' + arNum(groups.support.length), 'إتقان · ممارسة · دعم (دون أسماء)')),
          h('p', {class: 'wisaa-muted'}, 'هذه بطاقة محلية للطباعة الفورية؛ لحفظ التقرير في سجل المدرسة أو اعتماده رسميًا، يلزم تسجيل الدخول كمعلم.'),
          h('div', {class: 'wisaa-actions-row wisaa-mt'},
            h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-primary', onclick: () => window.print?.()}, 'طباعة بطاقة الموجز'),
            h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', onclick: async () => {
              try { await navigator.clipboard.writeText(summaryText); copyStatus.textContent = 'نُسخ موجز المدير النصي (بدون أسماء).'; }
              catch { copyStatus.textContent = 'تعذّر النسخ التلقائي؛ يمكنك استخدام زر الطباعة.'; }
            }}, 'نسخ الموجز النصي (بدون أسماء)'),
            copyStatus)));
      },
    }, 'بطاقة موجز للمدير (بدون أسماء)');
    const statRow = (label, value) => h('tr', {}, h('th', {scope: 'row'}, label), h('td', {}, value));
    const roster = h('details', {class: 'wisaa-details wisaa-mt'},
      h('summary', {}, 'راجع صفوف المصدر وحالات الطلاب (' + arNum(model.rows.length) + ')'),
      h('p', {class: 'wisaa-muted'}, 'تصدير CSV يشمل جميع الصفوف وحالاتها. الصفر درجة مرصودة؛ الغائب والمعفى وغير المرصود والفارغ والمكرر لا يضافون إلى المتوسط. انسخ معرّف الطالب عند توفره لإعادة القياس.'),
      h('div', {class: 'wisaa-table-wrap'}, h('table', {class: 'wisaa-table noor-roster-table'},
        h('caption', {}, 'صفوف المصدر التي تُستخدم في النتائج والتصدير'),
        h('thead', {}, h('tr', {}, ...['الطالب', 'معرّف الطالب', 'الفصل', 'الحالة', 'الدرجة', 'العظمى', 'النسبة'].map(label => h('th', {scope: 'col'}, label)))),
        h('tbody', {}, ...model.rows.map(r => h('tr', {}, h('td', {}, r.name), h('td', {}, r.identitySource === 'explicit' || r.externalId ? bdiCode(r.studentId) : 'غير متاح'), h('td', {}, r.className || '—'), h('td', {}, noorStatusLabel(r)), h('td', {}, arNum(r.score)), h('td', {}, arNum(r.maxScore ?? model.maxScore)), h('td', {}, pct(r.percent))))))));
    const renderIssueItem = r => {
      const rowObj = model.rows.find(x => x.sourceRow === r.row && (r.sheetIndex == null || x.sheetIndex == null || x.sheetIndex === r.sheetIndex));
      const canInlineFix = Boolean(onFixRow && rowObj && ['exceeds_max', 'negative_score', 'non_numeric'].includes(r.reason));
      if (!canInlineFix) {
        return h('li', {}, (d.sheets?.[r.sheetIndex]?.name || '') + ' · الصف ' + arNum(r.row) + ' — ' + (r.labelAr || (r.reason === 'missing_name' ? 'اسم الطالب مفقود' : 'تحقق من فواصل الصف وعلامات الاقتباس.')));
      }
      const fixErr = h('small', {class: 'wisaa-muted', role: 'status'});
      const fixInp = h('input', {
        type: 'number', min: '0', ...(model.maxScore ? {max: String(model.maxScore)} : {}), step: 'any',
        class: 'wisaa-input noor-inline-fix-input', 'data-fix-row': String(r.row),
        placeholder: model.maxScore ? ('٠–' + arNum(model.maxScore)) : 'الدرجة الصحيحة',
        'aria-label': 'تصحيح درجة ' + rowObj.name,
      });
      const applyFix = () => {
        const valStr = String(fixInp.value ?? '').trim();
        const num = Number(valStr);
        if (!valStr || !Number.isFinite(num) || num < 0 || (model.maxScore && num > model.maxScore)) {
          fixErr.textContent = model.maxScore ? ('أدخل درجة صالحة بين ٠ و ' + arNum(model.maxScore) + '.') : 'أدخل درجة رقمية صالحة.';
          fixInp.focus?.();
          return;
        }
        onFixRow(rowObj, valStr);
      };
      return h('li', {class: 'noor-issue-fix-row'},
        h('span', {}, (d.sheets?.[r.sheetIndex]?.name || '') + ' · الصف ' + arNum(r.row) + ' (' + rowObj.name + ': ' + arNum(rowObj.rawScore) + ') — ' + (r.labelAr || '')),
        h('div', {class: 'wisaa-actions-row wisaa-mt'},
          fixInp,
          h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-primary noor-inline-fix-btn', 'data-fix-row': String(r.row), onclick: applyFix}, 'صحّح وأعد التحليل'),
          fixErr));
    };
    return [
      controls,
      issues.length ? h('div',{class:'wisaa-alert-warn',role:'alert'},
        h('strong',{},'معاينة مؤقتة. صحّح الصفوف المحددة أدناه أو المصدر ثم أعد التحليل قبل الحفظ والتصدير.'),
        h('ul',{},...issues.slice(0,20).map(renderIssueItem)),
        issues.length>20?'إجمالي الصفوف المطلوب مراجعتها '+arNum(issues.length):null):null,
      h('div', {class: 'noor-results-head'}, h('h3', {}, 'نتائج تحليل المصدر'), h('div', {class: 'wisaa-actions-row'}, exportNoorCsvBtn, managerSummaryBtn)),
      managerCardHost,
      n.graded<5 ? h('p',{class:'wisaa-alert-warn'},'أقل من خمس درجات مرصودة. هذا الكشف وملف CSV للاستخدام الداخلي فقط. تُحجب النتائج في تقرير المستلم لحماية خصوصية الطلاب.'):null,
      h('p', {class: 'wisaa-muted'}, d.disclaimerAr || d.officialApiDisclaimerAr || ''),
      !model.complete ? alertBox('لم تكتمل صفوف المصدر في الاستجابة. لا يمكن اعتماد الرسم أو تصدير جدول ناقص؛ أعد التحليل.') : null,
      d.requiresMaxScoreConfirmation ? alertBox('الدرجة العظمى غير مؤكدة؛ حُفظت الدرجات كما وردت ولم تُحسب نسبها. أكد العظمى ثم أعد التحليل.') : null,
      h('div', {class: 'noor-key-metrics'},
        metric('الدرجات المرصودة', arNum(n.graded), 'من ' + arNum(n.enrolled) + ' صفوف في المصدر'),
        metric('متوسط النسب', pct(s.equalWeightPercentMean), noorFinite(s.mean) && model.maxScore ? 'متوسط الدرجات ' + arNum(s.mean) + ' من ' + arNum(model.maxScore) : 'الدرجات المرصودة ذات العظمى المؤكدة'),
        metric('نسبة الإتقان', pct(model.masteryPercent), model.canClassify ? arNum(groups.excellence.length) + ' من ' + arNum(model.graded.length) + ' درجات مرصودة · العتبة ' + arNum(model.excellenceCutoffPct) + '٪' : 'تحتاج درجات ذات عظمى مؤكدة'),
        metric('نسبة النجاح', pct(s.passRatePercent), noorFinite(s.passCount) ? arNum(s.passCount) + ' من ' + arNum(model.analysis.contract?.denominator ?? n.graded) + ' · درجة النجاح ' + arNum(s.passThreshold) + (model.canClassify ? ' (والدعم < ' + arNum(model.supportCutoffPct) + '٪: ' + arNum(groups.support.length) + ' — عدّاد مستقل)' : '') : 'لم تُحدد درجة نجاح')),
      h('p', {class: 'wisaa-muted'}, 'خارج المتوسط: غائب ' + arNum(n.absent || 0) + ' · معفى ' + arNum(n.exempt || 0) + ' · لم يُرصد ' + arNum(n.unrecorded || 0) + ' · ناقص/فارغ ' + arNum(n.missing || 0) + ' · يحتاج مراجعة ' + arNum(n.needsReview || 0) + ' · مكرر ' + arNum(model.rows.filter(r => r.duplicate).length)),
      chartsWrap.childElementCount ? chartsWrap : null, roster,
      h('details', {class: 'wisaa-details wisaa-mt'}, h('summary', {}, 'تفاصيل المؤشرات والمقامات'),
        h('div', {class: 'wisaa-table-wrap'}, h('table', {class: 'wisaa-table'}, h('caption', {}, 'المؤشرات (المقام: الدرجات المرصودة فقط)'), h('tbody', {},
          statRow('المسجلون في المصدر', arNum(n.enrolled)), statRow('الدرجات المرصودة', arNum(n.graded)), statRow('الغائبون', arNum(n.absent)), statRow('المعفَون', arNum(n.exempt || 0)), statRow('لم يُرصد', arNum(n.unrecorded)), statRow('ناقص / فارغ', arNum(n.missing || 0)), statRow('يحتاج مراجعة', arNum(n.needsReview)),
          statRow('المتوسط — درجة', arNum(s.mean)), statRow('الوسيط — درجة', arNum(s.median)), statRow('متوسط النسب متساوي الوزن', pct(s.equalWeightPercentMean)), statRow('نسبة مجموع النقاط إلى مجموع العظمى', pct(s.totalPointsRatioPercent)),
          statRow('مجموع النقاط المرصودة', arNum(s.totalEarned)), statRow('مجموع الدرجات العظمى', arNum(s.totalPossible)), statRow('نسبة النجاح (عدّاد مستقل عن الدعم)', pct(s.passRatePercent)), statRow('مجموعة الدعم العلاجي (أقل من ' + arNum(model.supportCutoffPct) + '٪)', arNum(groups.support.length)), statRow('نسبة الإتقان', pct(model.masteryPercent)))))),
      ...(d.classes || []).map(x => h('p', {class: 'wisaa-muted'}, x.sheetName + ' · ' + arNum(x.analysis?.counts?.enrolled ?? 0) + ' صفوف' + (x.skipped?.length ? ' · صفوف غير طلابية مستبعدة: ' + arNum(x.skipped.length) : ''))),
      d.changesSincePrevious ? h('p', {}, 'مقارنة بالاستيراد السابق: إضافة ' + arNum(d.changesSincePrevious.added.length) + '، نقل ' + arNum(d.changesSincePrevious.updated.length) + '، غير موجود في الملف ' + arNum(d.changesSincePrevious.absentFromFile.length)) : null,
      d.persisted ? h('p', {class: 'wisaa-muted'}, d.persisted.reimport ? 'المصدر نفسه محفوظ سابقًا؛ لم يتكرر.' : 'حُفظ الاستيراد.') : null];
  }
  if (page === 'analytics') {
    const persistEl = $('noor-persist');
    if (persistEl) {
      let persistLbl = persistEl.closest?.('label');
      if (!persistLbl && persistEl.parentNode) {
        persistLbl = h('label', {class: 'wisaa-check', for: 'noor-persist'});
        persistEl.parentNode.insertBefore(persistLbl, persistEl);
        persistLbl.append(persistEl, ' احفظ التحليل في مساحتي لربطه بالخطة والتقرير');
      }
      if (persistLbl && persistLbl.style) {
        persistLbl.style.minHeight = '44px';
        persistLbl.style.display = 'inline-flex';
        persistLbl.style.alignItems = 'center';
        persistLbl.style.gap = '10px';
        persistLbl.style.padding = '8px 6px';
        persistLbl.style.cursor = 'pointer';
        persistLbl.style.lineHeight = '1.35';
      }
      if (persistEl.style) {
        persistEl.style.width = '20px';
        persistEl.style.height = '20px';
        persistEl.style.flexShrink = '0';
      }
    }
    if ($('noor-source-panel') && !$('noor-mapping-slot')) {
      const mappingSlot = h('div', {id: 'noor-mapping-slot', class: 'wisaa-mt', 'aria-live': 'polite', hidden: true});
      mappingSlot.dataset.mounted = '1';
      $('noor-source-panel').before?.(mappingSlot);
    }
    const pasteElInit = $('noor-paste-input');
    if (pasteElInit && !document.querySelector('label[for="noor-paste-input"]')) {
      const pasteLbl = h('label', {for: 'noor-paste-input', class: 'wisaa-sr-only'}, 'الصق جدول درجات نور هنا');
      pasteElInit.before?.(pasteLbl);
      if (!pasteElInit.getAttribute('aria-label')) pasteElInit.setAttribute('aria-label', 'الصق جدول درجات نور هنا');
    }
    const maxInputInit = $('noor-max');
    if (maxInputInit && !$('noor-pass-pct')) {
      const passInp = h('input', {id: 'noor-pass-pct', type: 'number', min: '0', max: '100', step: 'any', value: '50', class: 'wisaa-input', placeholder: '50'});
      const supInp = h('input', {id: 'noor-support-pct', type: 'number', min: '1', max: '100', step: 'any', value: '60', class: 'wisaa-input', placeholder: '60'});
      const excInp = h('input', {id: 'noor-excellence-pct', type: 'number', min: '1', max: '100', step: 'any', value: '85', class: 'wisaa-input', placeholder: '85'});
      const threshRow = h('div', {class: 'wisaa-form-grid wisaa-field-full'},
        h('label', {}, 'عتبة النجاح (٪)', passInp),
        h('label', {}, 'حد الدعم العلاجي (أقل من ٪)', supInp),
        h('label', {}, 'عتبة الإتقان والتفوق (٪ فأعلى)', excInp));
      maxInputInit.closest?.('label')?.after?.(threshRow);
      [passInp, supInp, excInp].forEach(el => el.addEventListener('input', invalidateNoorDraft));
    }
    const formsMaxEl = $('forms-max');
    if (formsMaxEl) { formsMaxEl.setAttribute('min', '0.001'); formsMaxEl.setAttribute('step', 'any'); }
    async function loadSavedPlans() {
      const r = await api('/api/wisaa/plans');
      if (!r.ok) return show('plans-list-out', r.status === 401 ? h('p', {class: 'wisaa-muted'}, 'سجّل الدخول كمعلم لعرض خططك العلاجية وإعادة القياس.') : fail(r));
      const list = r.data.plans || [];
      const qs = me?.schoolId ? '?school=' + encodeURIComponent(me.schoolId) : '';
      show('plans-list-out', list.length ? list.map(p => {
        const pl = p.payload || {};
        let curStatus = pl.planStatus || p.status;
        const stLabel = ({draft: 'مسودة', active: 'قيد التنفيذ', remeasured: 'أُعيد قياسها', completed: 'مكتملة', archived: 'مؤرشفة'})[curStatus] || p.status;
        const ownerInp = h('input', {class: 'wisaa-input', placeholder: 'المسؤول عن التنفيذ', value: pl.assignedTo || ''});
        const dueInp = h('input', {class: 'wisaa-input', type: 'date', value: pl.dueDate || ''});
        const execNote = h('input', {class: 'wisaa-input', placeholder: 'وصف شاهد التنفيذ (مثال: حصة دعم + بطاقة خروج)'});
        const postMaxInp = h('input', {class: 'wisaa-input', type: 'number', min: '0.001', step: 'any', value: String(pl.baseline?.metrics?.maxScore || 20)});
        const postLines = h('textarea', {class: 'wisaa-textarea', rows: '3', placeholder: 'معرف الطالب | الاسم | الدرجة (مثال:\next:123 | طالب اصطناعي | 16)\nأو الاسم | الدرجة عند عدم توفر معرف'});
        const msgBox = h('div', {'aria-live': 'polite'});
        const planFailure = result => {
          show(msgBox, fail(result), result.data?.error === 'plan_changed' ? h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', onclick: async e => {
            const button = e.currentTarget; busy(button, true);
            let latest;
            try { latest = await api('/api/wisaa/plans'); } finally { busy(button, false); }
            if (!latest.ok) return show(msgBox, fail(latest));
            const fresh = (latest.data.plans || []).find(item => item.id === p.id);
            if (!fresh || !Number.isInteger(fresh.version)) return show(msgBox, alertBox('لم تتوفر أحدث نسخة للخطة في القائمة. بقيت مدخلاتك؛ افتح الخطة الحالية قبل إعادة الحفظ.'));
            p.version = fresh.version;
            curStatus = fresh.payload?.planStatus || fresh.status;
            const currentStatusLabel = ({draft: 'مسودة', active: 'قيد التنفيذ', remeasured: 'أُعيد قياسها', completed: 'مكتملة', archived: 'مؤرشفة'})[curStatus] || curStatus;
            show(msgBox, alertBox('حُمّلت نسخة الخطة ' + arNum(p.version) + ' مع الاحتفاظ بمدخلاتك. الحالة الحالية: ' + currentStatusLabel + '؛ المسؤول الحالي: ' + (fresh.payload?.assignedTo || 'غير محدد') + '؛ شواهد التنفيذ: ' + arNum(fresh.payload?.executionLog?.length || 0) + '. راجعها ثم أعد الحفظ.'));
          }}, 'حدّث نسخة الخطة مع الاحتفاظ بمدخلاتي') : null);
        };
        const rem = pl.remeasurementResult;
        const hasDelta = rem && typeof rem.deltaPercentagePoints === 'number';
        const deltaBox = h('div', {class: 'wisaa-mt'});
        if (window.WisaaCharts && rem && noorFinite(rem.preMeanPercent) && noorFinite(rem.postMeanPercent)) {
          window.WisaaCharts.renderDeltaGauge(deltaBox, {
            beforeAvg: rem.preMeanPercent,
            afterAvg: rem.postMeanPercent,
            matchedCount: rem.matchedCount,
            missingPostCount: rem.missingPostCount,
            unitAr: rem.deltaUnitAr || 'نقطة مئوية',
          });
          polishDeltaGaugeSvg(deltaBox);
        }
        return h('div', {class: 'wisaa-subcard'},
          h('strong', {}, p.title), ' ', h('span', {class: 'wisaa-badge'}, stLabel),
          pl.assignedTo ? h('p', {class: 'wisaa-muted'}, 'المسؤول: ' + pl.assignedTo + (pl.dueDate ? ' · الموعد: ' + pl.dueDate : '') + ' · شواهد التنفيذ: ' + (pl.executionLog?.length || 0)) : null,
          rem ? alertBox('نتيجة إعادة القياس: المشتركون ' + arNum(rem.matchedCount) + (hasDelta ? (' · الفرق ' + (rem.deltaPercentagePoints >= 0 ? '+' : '') + arNum(rem.deltaPercentagePoints) + ' ' + (rem.deltaUnitAr || 'نقطة مئوية') + (typeof rem.deltaPoints === 'number' ? ' (' + (rem.deltaPoints >= 0 ? '+' : '') + arNum(rem.deltaPoints) + ' درجة)' : '')) : ' · لا يوجد طلاب مشتركون لحساب الفرق') + ' (غائب/غير مطابق بعدي: ' + arNum(rem.missingPostCount) + (rem.missingPreCount ? ' · دون قياس قبلي: ' + arNum(rem.missingPreCount) : '') + (rem.ambiguousCount ? ' · أسماء متشابهة معزولة: ' + arNum(rem.ambiguousCount) : '') + ')', hasDelta ? 'ok' : 'warn') : null,
          deltaBox.childElementCount ? deltaBox : null,
          h('div', {class: 'wisaa-actions-row'},
            h('a', {class: 'wisaa-btn wisaa-btn-ghost', href: '/api/wisaa/plans/' + encodeURIComponent(p.id) + '/workbook.docx' + qs}, 'كراسة الطالب (Word)')),
          h('details', {class: 'wisaa-details'},
            h('summary', {}, 'تحديث المسؤول وتسجيل شاهد تنفيذ'),
            h('div', {class: 'wisaa-form-grid'}, h('label', {}, 'المسؤول', ownerInp), h('label', {}, 'الموعد المستهدف', dueInp), h('label', {class: 'wisaa-field-full'}, 'شاهد تنفيذ جديد (اختياري)', execNote)),
            h('p', {class: 'wisaa-muted'}, 'إذا تعذر تأكيد الحفظ، أعد المحاولة بالمدخلات نفسها؛ سيُستخدم معرّف العملية نفسه لمنع تكرار الشاهد.'),
            h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', onclick: async e => {
              const note = execNote.value.trim();
              if (note && note.length < 3) return show(msgBox, alertBox('اكتب وصف شاهد التنفيذ (3 أحرف على الأقل) أو اتركه فارغًا.'));
              const btn = e.currentTarget;
              busy(btn, true);
              const body = {assignedTo: ownerInp.value, dueDate: dueInp.value || undefined, ...(curStatus === 'draft' ? {planStatus: 'active'} : {}), ...(note.length >= 3 ? {executionEntry: {note}} : {})};
              let u;
              try {
                u = await submitPlanMutation(p.id, p.version, body);
              } finally {
                busy(btn, false);
              }
              if (!u.ok) return planFailure(u);
              p.version = u.data.plan?.version ?? p.version;
              show('plans-action-out', alertBox(u.data.plan?.operation?.replayed ? 'هذا الحفظ مكتمل سابقًا؛ أُعيد عرضه دون تكرار الشاهد.' : 'حُفظ التنفيذ.', 'ok'), ...planLinkedReportNotice(u.data.plan?.linkedReport || u.data.linkedReport));
              loadSavedPlans();
            }}, 'حفظ التنفيذ')),
          h('details', {class: 'wisaa-details'},
            h('summary', {}, 'إعادة قياس بعدي مستقل (Δ نقطة مئوية)'),
            h('div', {class: 'wisaa-form-grid'}, h('label', {}, 'الدرجة العظمى للقياس البعدي', postMaxInp)),
            h('label', {}, 'درجات القياس البعدي (معرف الطالب | الاسم | الدرجة، أو الاسم | الدرجة)', postLines),
            h('p', {class: 'wisaa-muted'}, 'انسخ المعرّف الصريح من جدول النتائج عند توفره. الاسم وحده يُستخدم فقط عندما يكون فريدًا؛ الأسماء المتكررة تحتاج معرّفات. عند تعذر الرد، أعد المحاولة بالمدخلات نفسها.'),
            h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-primary', onclick: async e => {
              const parsed = parseRemeasurementRows(postLines.value);
              if (parsed.errors.length) return show(msgBox, alertBox(parsed.errors.join(' ')));
              const postRecords = parsed.records, postMaxScore = Number(postMaxInp.value);
              if (!Number.isFinite(postMaxScore) || postMaxScore <= 0) return show(msgBox, alertBox('أدخل درجة عظمى موجبة للقياس البعدي.'));
              const btn = e.currentTarget;
              busy(btn, true);
              let rm;
              try {
                rm = await submitPlanMutation(p.id, p.version, {postMaxScore, postRecords}, true);
              } finally {
                busy(btn, false);
              }
              if (!rm.ok) return planFailure(rm);
              p.version = rm.data.version ?? p.version;
              show('plans-action-out', alertBox(rm.data.operation?.replayed ? 'نتيجة القياس محفوظة سابقًا؛ أُعيد فتحها دون تكرار.' : 'حُفظت نتيجة القياس البعدي.', 'ok'), ...planLinkedReportNotice(rm.data.linkedReport));
              loadSavedPlans();
            }}, 'احسب فرق القياس البعدي')),
          msgBox);
      }) : [h('p', {class: 'wisaa-muted'}, 'لا توجد خطط علاجية محفوظة بعد؛ حلّل النتائج ثم اختر «أنشئ خطة علاجية وكراسة طالب ومسودة تقرير».')]);
    }
    $('plans-refresh-btn')?.addEventListener('click', loadSavedPlans);
    accountReady.then(() => { if (me) loadSavedPlans(); });
    $('analytics-connect-btn')?.addEventListener('click', async e => {
      if (!lastAnalysisPayload) return;
      const requestRevision = analysisRevision;
      const btn = e.currentTarget;
      busy(btn, true);
      let r;
      try {
        r = await connectIntervention(lastAnalysisPayload);
      } finally {
        busy(btn, false);
        if (!lastAnalysisPayload) btn.disabled = true;
      }
      if (!isCurrentAnalysisRequest(requestRevision)) { uiToast(r.ok ? 'اكتمل حفظ خطة المصدر السابق وتقريره؛ تجدهما في الخطط العلاجية والتقارير.' : 'تعذر حفظ خطة المصدر السابق وتقريره.', r.ok ? 'ok' : 'warn'); return; }
      if (!r.ok) return show('analytics-connect-out', ...interventionFailure(r, lastAnalysisReload), r.status === 401 ? h('a', {href: loginHref()}, 'سجّل الدخول لحفظ الخطة والتقرير') : null);
      const b = r.data;
      const qs = me?.schoolId ? '?school=' + encodeURIComponent(me.schoolId) : '';
      show('analytics-connect-out', alertBox(b.operation?.replayed ? 'الخطة وكراسة الطالب والتقرير محفوظة مسبقًا؛ أُعيد فتحها دون إنشاء نسخة مكررة.' : 'أُنشئت الخطة العلاجية وكراسة الطالب ومسودة التقرير من النتائج المحفوظة نفسها.', 'ok'),
        h('div', {class: 'wisaa-actions-row'},
          h('a', {class: 'wisaa-btn wisaa-btn-secondary', href: '/api/wisaa/plans/' + encodeURIComponent(b.plan.id) + '/workbook.docx' + qs}, 'تنزيل كراسة الطالب (Word — خالية من المفاتيح)'),
          h('a', {class: 'wisaa-btn wisaa-btn-ghost', href: '/wisaa/reports?reportId=' + encodeURIComponent(b.report.id)}, 'افتح مسودة التقرير (' + b.report.id.slice(-6) + ')')));
      loadSavedPlans();
    });
    function patchRawNoorScore(rawText, sourceRow, scoreCol, newScore) {
      const lines = String(rawText ?? '').replace(/^\uFEFF/, '').split(/\r\n?|\n/);
      const idx = Number(sourceRow) - 1;
      if (idx < 0 || idx >= lines.length) return null;
      const nonEmpty = lines.map(l => l.trim()).filter(Boolean);
      const sep = ['\t', ';', '|', ',', '،'].find(d => {
        if (d !== ',' && d !== '،') return nonEmpty.some(l => l.includes(d));
        if (!nonEmpty.some(l => l.includes(d))) return false;
        const decRe = d === ',' ? /(?:^|\s)[+-]?[0-9٠-٩۰-۹]+,[0-9٠-٩۰-۹]+(?=\s|$)/g : /(?:^|\s)[+-]?[0-9٠-٩۰-۹]+،[0-9٠-٩۰-۹]+(?=\s|$)/g;
        if (nonEmpty.some(l => l.replace(decRe, ' ').includes(d))) return true;
        return nonEmpty.every(l => !/\s/.test(l) && l.includes(d));
      });
      const line = lines[idx];
      if (!sep) {
        const m = /^(.+?\s+)([^\s]+)$/.exec(line.trim());
        if (!m) return null;
        lines[idx] = m[1] + String(newScore);
        return lines.join('\n');
      }
      const cells = []; let cur = '', q = false;
      for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (q) { if (c === '"' && line[i + 1] === '"') { cur += '""'; i++; } else if (c === '"') { q = false; cur += c; } else cur += c; }
        else if (c === sep) { cells.push(cur); cur = ''; }
        else { if (c === '"') q = true; cur += c; }
      }
      cells.push(cur);
      if (!Number.isInteger(scoreCol) || scoreCol < 0 || scoreCol >= cells.length) return null;
      cells[scoreCol] = String(newScore);
      lines[idx] = cells.join(sep);
      return lines.join('\n');
    }
    async function runNoorFileAnalysis(persistOverride = null, selection = {}, csvRawOverride = null) {
      const requestRevision = beginAnalysisRequest();
      const f = $('noor-file').files[0]; if (!f && csvRawOverride === null) return show('noor-output', alertBox('اختر ملف Excel.'));
      const maxScore = Number($('noor-max').value) || null;
      const persist = persistOverride ?? $('noor-persist').checked;
      const numVal = id => { const raw = String($(id)?.value ?? '').trim(); if (!raw) return null; const n = Number(raw); return Number.isFinite(n) ? n : null; };
      const passPct = numVal('noor-pass-pct'), supportCutoffPct = numVal('noor-support-pct'), excellenceCutoffPct = numVal('noor-excellence-pct');
      const threshBody = {
        ...(passPct !== null && passPct >= 0 && passPct <= 100 ? {passThresholdPct: passPct, ...(maxScore ? {passThreshold: (maxScore * passPct) / 100} : {})} : {}),
        ...(supportCutoffPct !== null && supportCutoffPct > 0 && supportCutoffPct <= 100 ? {supportCutoffPct} : {}),
        ...(excellenceCutoffPct !== null && excellenceCutoffPct > 0 && excellenceCutoffPct <= 100 ? {excellenceCutoffPct} : {}),
      };
      prepareNoorAnalysis();
      const btn = $('noor-file-btn');
      busy(btn, true);
      let r, csvRaw = csvRawOverride;
      const csv = csvRawOverride !== null || /\.csv$/i.test(f?.name || '');
      try {
        if (csv && csvRaw === null) {
          if (f.size > 480*1024) return show('noor-output',alertBox('قسّم ملف CSV إلى أجزاء أصغر من ٤٨٠ كيلوبايت. لم يُحفظ شيء.'));
          csvRaw = new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());
        }
        const source = csv ? {rawText: csvRaw} : {fileBase64:await fileToBase64(f)};
        if (!isCurrentAnalysisRequest(requestRevision)) return;
        r = await api(csv ? '/api/wisaa/analyze/noor-text' : '/api/wisaa/import/noor', {method: 'POST', body: {...source,...selection,...threshBody,maxScore,persist}});
      } catch {
        if (!isCurrentAnalysisRequest(requestRevision)) return;
        return show('noor-output', alertBox('تعذر قراءة الملف. استخدم Excel أو CSV بترميز UTF-8 ثم أعد المحاولة.'));
      } finally {
        busy(btn, false);
      }
      if (!isCurrentAnalysisRequest(requestRevision)) return;
      if (!r.ok && r.data?.error==='noor_mapping_required' && r.data?.sheets) {
        r={ok:true,data:{...r.data,mappingRequired:true}};
      }
      const onFixRow = csv && csvRaw !== null ? (rowObj, newScore) => {
        const sCol = r.data?.sheets?.[0]?.mapping?.scoreCol;
        const patched = patchRawNoorScore(csvRaw, rowObj.sourceRow, sCol, newScore);
        if (patched !== null) runNoorFileAnalysis(persistOverride, selection, patched);
      } : null;
      show('noor-output', r.ok ? renderNoor(r.data, {saveSource: () => runNoorFileAnalysis(true,selection,csvRaw), remap: next=>runNoorFileAnalysis(persist,next,csvRaw), onFixRow, sourceName: f?.name || 'كشف CSV'}) : fail(r));
    }
    $('noor-file-btn').addEventListener('click', () => runNoorFileAnalysis());
    $('noor-file')?.addEventListener('change', invalidateNoorDraft);
    $('noor-max')?.addEventListener('input', invalidateNoorDraft);
    $('noor-paste-input')?.addEventListener('input', invalidateNoorDraft);
    $('noor-persist')?.addEventListener('change', beginAnalysisRequest);
    async function runNoorTextAnalysis({useSampleDefaults = false, triggerBtn = null, persistOverride = null, selection = {}} = {}) {
      const requestRevision = beginAnalysisRequest();
      if (useSampleDefaults) {
        const pasteEl = $('noor-paste-input');
        const maxEl = $('noor-max');
        if (pasteEl && !pasteEl.value.trim() && pasteEl.dataset.sample) pasteEl.value = pasteEl.dataset.sample;
        if (maxEl && !maxEl.value.trim()) maxEl.value = '20';
      }
      const maxScore = Number($('noor-max').value) || (useSampleDefaults ? 20 : undefined);
      const numVal = id => { const raw = String($(id)?.value ?? '').trim(); if (!raw) return null; const n = Number(raw); return Number.isFinite(n) ? n : null; };
      const passPct = numVal('noor-pass-pct'), supportCutoffPct = numVal('noor-support-pct'), excellenceCutoffPct = numVal('noor-excellence-pct');
      const threshBody = {
        ...(passPct !== null && passPct >= 0 && passPct <= 100 ? {passThresholdPct: passPct, ...(maxScore ? {passThreshold: (maxScore * passPct) / 100} : {})} : {}),
        ...(supportCutoffPct !== null && supportCutoffPct > 0 && supportCutoffPct <= 100 ? {supportCutoffPct} : {}),
        ...(excellenceCutoffPct !== null && excellenceCutoffPct > 0 && excellenceCutoffPct <= 100 ? {excellenceCutoffPct} : {}),
      };
      prepareNoorAnalysis();
      if (triggerBtn) busy(triggerBtn, true);
      let r;
      try {
        r = await api('/api/wisaa/analyze/noor-text', {
          method: 'POST',
          body: {
            ...selection, ...threshBody, rawText: $('noor-paste-input').value,
            maxScore,
            persist: !useSampleDefaults && (persistOverride ?? Boolean(me && $('noor-persist')?.checked)),
          },
        });
      } catch {
        if (!isCurrentAnalysisRequest(requestRevision)) return;
        return show('noor-output', alertBox('تعذر تحليل الجدول؛ بقي النص كما هو. أعد المحاولة.'));
      } finally {
        if (triggerBtn) busy(triggerBtn, false);
      }
      if (!isCurrentAnalysisRequest(requestRevision)) return;
      if (!r.ok && r.data?.error==='noor_mapping_required' && r.data?.sheets) {
        r={ok:true,data:{...r.data,mappingRequired:true}};
      }
      const onFixRow = (rowObj, newScore) => {
        const pasteEl = $('noor-paste-input');
        const sCol = r.data?.sheets?.[0]?.mapping?.scoreCol;
        const patched = patchRawNoorScore(pasteEl?.value || '', rowObj.sourceRow, sCol, newScore);
        if (patched !== null && pasteEl) {
          pasteEl.value = patched;
          runNoorTextAnalysis({useSampleDefaults: false, persistOverride, selection});
        }
      };
      show('noor-output', r.ok ? renderNoor(r.data, {saveSource: useSampleDefaults ? null : () => runNoorTextAnalysis({persistOverride: true,selection}), remap: next=>runNoorTextAnalysis({selection:next,useSampleDefaults,persistOverride}), onFixRow, sourceName: useSampleDefaults ? 'فصل افتراضي — بيانات توضيحية' : 'جدول درجات ملصق'}) : fail(r));
    }
    $('noor-try-sample-btn')?.addEventListener('click', e => runNoorTextAnalysis({useSampleDefaults: true, triggerBtn: e.currentTarget}));
    // Auto-render an interactive executive sample mastery preview after deferred wisaa-charts.js loads
    function mountInitialAnalyticsPreview() {
      const host = $('noor-sample-preview');
      if (!host || host.hidden || host.dataset.previewMounted === '1' || !window.WisaaCharts) return;
      host.dataset.previewMounted = '1';
      const donutSlot = h('div');
      const histSlot = h('div');
      window.WisaaCharts.renderMasteryDonut(donutSlot, {
        title: 'معاينة توزيع الإتقان (عينة فصل افتراضي)',
        badgeText: 'عينة تفاعلية · ١٨ طالبًا',
        mastery: 8,
        practice: 5,
        support: 3,
        absent: 2,
      });
      window.WisaaCharts.renderScoreHistogram(histSlot, [96, 94, 92, 90, 88, 88, 86, 85, 82, 78, 74, 70, 65, 55, 48, 42], {
        title: 'توزيع الدرجات حسب الشرائح (عينة افتراضية)',
      });
      show(host,
        h('div', {class: 'wisaa-subcard'},
          h('div', {class: 'wisaa-card-head'},
            h('strong', {}, 'معاينة فورية قبل رفع ملف «نور»'),
            h('span', {class: 'wisaa-badge wisaa-badge--teal'}, 'عينة افتراضية · الغائب معزول عن المتوسط')),
          h('div', {class: 'wchart-grid'}, donutSlot.firstChild, histSlot.firstChild),
          h('div', {class: 'wisaa-actions-row wisaa-mt'},
            h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', onclick: e => runNoorTextAnalysis({useSampleDefaults: true, triggerBtn: e.currentTarget})}, 'حلّل العينة الكاملة مع مجموعات الفصل والشهادات'))));
    }
    if (window.WisaaCharts) mountInitialAnalyticsPreview();
    else {
      document.addEventListener('DOMContentLoaded', mountInitialAnalyticsPreview, {once: true});
      window.addEventListener('load', mountInitialAnalyticsPreview, {once: true});
    }
    $('noor-analyze-btn').addEventListener('click', () => runNoorTextAnalysis({useSampleDefaults: false}));
    const formsFileInp = $('forms-file');
    if (formsFileInp) formsFileInp.setAttribute('accept', '.xlsx,.csv');
    let lastFormsImportedHeaders = [];
    const REVIEW_REASON_AR = {missing_identity:'الاسم والبريد مفقودان',identity_conflict:'راجع الاسم والبريد ومعرّف الطالب والشعبة',invalid_max_score:'درجة عظمى غير صالحة',conflicting_max_score:'تعارض في الدرجة العظمى',grading_pending:'أكمل التصحيح ثم أكّد المراجعة',multiple_attempts:'محاولات متعددة للطالب نفسه',missing_max_score:'حدّد الدرجة العظمى',invalid_score:'راجع الدرجة',
      missing_response_id: 'استجابة بدون معرّف فريد (Response ID)',
      duplicate_replay: 'معرّف استجابة مكرر (أُوقِف الاستبدال الصامت)',
      older_timestamp_file: 'ملف أقدم زمنيًا من آخر استيراد محفوظ',
    };
    (function mountFormsDriftPanel() {
      const card = $('forms-card');
      if (!card || $('forms-drift-box')) return;
      const tplSel = h('select', {id: 'forms-drift-tpl', class: 'wisaa-input'}, h('option', {value: ''}, '— اختر قالبًا محفوظًا أو أدخل الأسئلة أدناه —'));
      const expTa = h('textarea', {id: 'forms-drift-expected', class: 'wisaa-textarea', rows: '3', placeholder: 'عناوين أسئلة القالب المتوقعة (سؤال في كل سطر)'});
      const impTa = h('textarea', {id: 'forms-drift-headers', class: 'wisaa-textarea', rows: '3', placeholder: 'أعمدة ملف نتائج Microsoft/Google Forms المستورد (عمود في كل سطر — يُعبأ تلقائيًا بعد رفع الملف)'});
      const driftOut = h('div', {id: 'forms-drift-out', class: 'wisaa-preview-box', 'aria-live': 'polite'});
      let cachedTemplates = [];
      const emptyFormsEvidence = () => ({options: Object.create(null), keys: Object.create(null), points: Object.create(null)});
      let currentEvidence = emptyFormsEvidence();
      const evidenceHost = h('div', {class: 'wisaa-stack'});
      const evidencePanel = h('details', {class: 'wisaa-details'}, h('summary', {}, 'أكمل التحقق من خيارات النموذج ومفاتيحه ودرجاته'),
        h('p', {class: 'wisaa-muted'}, 'أدخل القيم من النموذج الحالي بعد فتحه في Microsoft أو Google. تبقى الحقول فارغة حتى تراجعها؛ لا ننسخ الخريطة القديمة بوصفها دليلًا جديدًا. تطابق عناوين Excel وحده لا يثبت صحة المفتاح.'), evidenceHost);
      function paintFormsEvidence(hit) {
        currentEvidence = emptyFormsEvidence();
        const map = Array.isArray(hit?.questionMap) ? hit.questionMap : [];
        if (!map.length) return evidenceHost.replaceChildren(h('p', {class: 'wisaa-muted'}, 'اختر قالبًا محفوظًا بخريطة خيارات ومفاتيح كاملة. الإدخال اليدوي للعناوين يفحص العناوين فقط.'));
        if (map.length > 200) return evidenceHost.replaceChildren(alertBox('القالب القديم يتجاوز حد 200 بند. قسّمه إلى قوالب أصغر قبل فحصه؛ لم تُحذف أي بنود.'));
        evidenceHost.replaceChildren(...map.map((q, i) => {
          const key = String(q.questionId) + (q.subQuestionId ? '::' + q.subQuestionId : '');
          const manual = ['essay', 'guided_writing', 'rewrite'].includes(q.type) || q.formsType === 'LongText';
          const choice = /^Choice/.test(q.formsType || '') || ['mcq', 'multi_select', 'true_false', 'harakat_practice'].includes(q.type) || q.options?.length;
          const observedOptions = h('textarea', {class: 'wisaa-textarea', rows: '3', placeholder: 'كل خيار حالي في سطر مستقل، بالترتيب الموجود في النموذج', oninput: ev => { const v = ev.target.value.trim(); if (v) currentEvidence.options[key] = v.split(/\r?\n/).map(x => x.trim()).filter(Boolean); else delete currentEvidence.options[key]; }});
          const observedKey = h('textarea', {class: 'wisaa-textarea', rows: '2', placeholder: 'نص الإجابة الصحيحة الحالية، أو كل إجابة مقبولة في سطر', oninput: ev => { const v = ev.target.value.trim(); if (v) currentEvidence.keys[key] = v.split(/\r?\n/).map(x => x.trim()).filter(Boolean); else delete currentEvidence.keys[key]; }});
          const observedPoints = h('input', {type: 'number', class: 'wisaa-input', min: '0.01', step: '0.01', placeholder: 'الدرجة الحالية في النموذج', oninput: ev => { if (ev.target.value.trim()) currentEvidence.points[key] = ev.target.value; else delete currentEvidence.points[key]; }});
          return h('details', {class: 'wisaa-details'}, h('summary', {}, (i + 1) + '. ' + String(q.formsHeader || '').slice(0, 120)),
            h('div', {class: 'wisaa-stack wisaa-mt'},
              choice ? h('label', {}, 'الخيارات الحالية', observedOptions) : null,
              manual ? h('p', {class: 'wisaa-muted'}, 'هذا سؤال ذو تقدير يدوي؛ لا يُدّعى له مفتاح تلقائي.') : h('label', {}, 'المفتاح الحالي', observedKey),
              h('label', {}, 'الدرجة الحالية', observedPoints)));
        }));
      }
      paintFormsEvidence(null);
      const loadBtn = h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: async ev => {
        const b = ev.currentTarget; busy(b, true);
        try {
          const tr = await api('/api/wisaa/forms/templates');
          if (!tr.ok) return show(driftOut, fail(tr));
          cachedTemplates = tr.data.templates || [];
          tplSel.replaceChildren(h('option', {value: ''}, cachedTemplates.length ? '— اختر قالبًا محفوظًا —' : '— لا توجد قوالب محفوظة —'),
            ...cachedTemplates.map(t => h('option', {value: t.id}, t.title + ' (' + (t.questionMap?.length || 0) + ' سؤال)')));
          expTa.readOnly = false;
          paintFormsEvidence(null);
        } finally { busy(b, false); }
      }}, 'تحميل قوالبي');
      tplSel.addEventListener('change', () => {
        const hit = cachedTemplates.find(t => t.id === tplSel.value);
        if (hit && Array.isArray(hit.questionMap)) expTa.value = hit.questionMap.map(q => q.formsHeader || q.header || '').filter(Boolean).join('\n');
        expTa.readOnly = Boolean(hit);
        paintFormsEvidence(hit);
      });
      const runBtn = h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', onclick: async ev => {
        const hit = cachedTemplates.find(t => t.id === tplSel.value);
        const qMap = hit && Array.isArray(hit.questionMap) && hit.questionMap.length
          ? hit.questionMap
          : expTa.value.split(/\r?\n/).map(s => s.trim()).filter(Boolean).map((stem, i) => ({formsIndex: i + 1, formsHeader: stem, questionId: 'q_' + (i + 1)}));
        const headers = impTa.value.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
        if (!qMap.length || !headers.length) return show(driftOut, alertBox('أدخل خريطة الأسئلة المتوقعة وأعمدة ملف النتائج أولًا.'));
        const b = ev.currentTarget; busy(b, true);
        let dr;
        try {
          dr = await api('/api/wisaa/forms/drift-check', {method: 'POST', body: {questionMap: qMap, headers, importedOptions: currentEvidence.options, importedAnswerKeys: currentEvidence.keys, importedPoints: currentEvidence.points}});
        } finally { busy(b, false); }
        if (!dr.ok) return show(driftOut, fail(dr));
        const res = dr.data;
        show(driftOut,
          alertBox(res.summaryAr, res.safeForAutoSkillAnalysis ? 'ok' : 'warn'),
          h('ul', {},
            h('li', {}, 'متطابق: ' + arNum(res.matched?.length || 0)),
            h('li', {}, 'مُعاد الترتيب: ' + arNum(res.reordered?.length || 0)),
            h('li', {}, 'معدّل الصياغة: ' + arNum(res.renamed?.length || 0)),
            h('li', {}, 'محذوف: ' + arNum(res.removed?.length || 0)),
            h('li', {}, 'مضاف: ' + arNum(res.added?.length || 0)),
            h('li', {}, 'مكرر العنوان: ' + arNum(res.duplicateHeaders?.length || 0)),
            h('li', {}, 'تغيّر الخيارات أو مفاتيحها: ' + arNum((res.optionTextDrifted?.length || 0) + (res.optionIdDrifted?.length || 0))),
            h('li', {}, 'تغيّر الإجابات الصحيحة: ' + arNum(res.answerKeyDrifted?.length || 0)),
            h('li', {}, 'تغيّر الدرجات: ' + arNum(res.pointsDrifted?.length || 0)),
            h('li', {}, 'أدلة تحتاج استكمالًا: ' + arNum(res.missingEvidence?.length || 0))),
          res.missingEvidence?.length ? h('p', {class: 'wisaa-muted'}, [...new Set(res.missingEvidence.map(x => x.messageAr))].join(' ')) : null);
      }}, 'افحص تطابق النموذج والنتائج');
      card.append(h('details', {id: 'forms-drift-box', class: 'wisaa-details wisaa-mt'},
        h('summary', {}, 'فحص انجراف أعمدة Microsoft / Google Forms قبل تحليل المهارات'),
        h('div', {class: 'wisaa-stack wisaa-mt'},
          h('div', {class: 'wisaa-actions-row'}, tplSel, loadBtn),
          h('label', {}, 'الأسئلة المتوقعة (من القالب)', expTa),
          h('label', {}, 'أعمدة ملف النتائج المستورد', impTa),
          evidencePanel,
          h('div', {class: 'wisaa-actions-row'}, runBtn),
          driftOut)));
    })();
    async function runFormsAnalysis(persistOverride = null) {
      const requestRevision = beginAnalysisRequest();
      const f = $('forms-file').files[0]; if (!f) return show('forms-out', alertBox('اختر ملف نتائج Microsoft Forms (.xlsx) أو Google Forms (.csv).'));
      const roster = $('forms-roster').value.split(/\r?\n/).map(l => l.split(/[,،]/).map(x => x.trim())).filter(x => x[0]).map(([name, email, studentId, className]) => ({name, email: email || '',studentId: studentId || undefined, className: className || undefined}));
      const maxScore = Number($('forms-max').value) || null;
      const persist = persistOverride ?? Boolean(me && $('noor-persist')?.checked);
      const isCsv = /\.csv$/i.test(f.name || '') || f.type === 'text/csv';
      const btn = $('forms-match-btn');
      busy(btn, true);
      let r;
      try {
        const body = isCsv
          ? {csvText: await f.text(), provider: 'google_forms', roster, maxScore, persist}
          : {fileBase64: await fileToBase64(f), roster, maxScore, persist};
        if (!isCurrentAnalysisRequest(requestRevision)) return;
        r = await api('/api/wisaa/import/forms', {method: 'POST', body: {...body,requireGradingConfirmation:true,gradingConfirmed:Boolean($('forms-confirmed')?.checked)}});
      } catch {
        if (!isCurrentAnalysisRequest(requestRevision)) return;
        return show('forms-out', alertBox('تعذر قراءة ملف Forms؛ تحقق من الملف وأعد المحاولة.'));
      } finally {
        busy(btn, false);
      }
      if (!isCurrentAnalysisRequest(requestRevision)) return;
      if (!r.ok) return show('forms-out', fail(r));
      const d = r.data;
      if (Array.isArray(d.headers) && d.headers.length) {
        lastFormsImportedHeaders = d.headers;
        if ($('forms-drift-headers')) $('forms-drift-headers').value = d.headers.join('\n');
      }
      const fs = d.analysis?.stats || {};
      if (d.canPersist===false) { lastAnalysisPayload=null; lastAnalysisReload=null; if ($('analytics-next-actions')) $('analytics-next-actions').hidden=true; } else setAnalysisConnection(d, () => runFormsAnalysis(true));
      const revList = Array.isArray(d.needsReview) ? d.needsReview : [];
      show('forms-out',
        d.canPersist===false ? alertBox('المعاينة فقط. راجع الهوية والدرجة واكتمال التصحيح قبل الحفظ أو الربط.') : h('p', {class: 'wisaa-muted'}, d.disclaimerAr),
        h('ul', {},
          h('li', {}, 'المصدر: ' + (d.provider === 'google_forms' ? 'Google Forms (CSV)' : 'Microsoft Forms (Excel)') + (d.maxScore ? ' · الدرجة العظمى: ' + arNum(d.maxScore) : '')),
          h('li', {}, 'مطابق: ' + arNum(d.matchedCount)),
          h('li', {}, 'محاولات مكررة: ' + arNum(d.duplicateCount)),
          h('li', {}, 'غير مطابق للكشف: ' + arNum(d.unmatchedCount)),
          h('li', {}, 'أسماء ملتبسة تحتاج قرارك: ' + arNum(d.ambiguousCount)),
          h('li', {}, (d.canPersist===false ? 'لم تكتمل المطابقة (لا يُعدّ غيابًا) ' : 'لم يسلّم (لم يُرصد — دون صفر) ') + arNum(d.notSubmittedCount) + (d.notSubmitted.length ? ' (' + d.notSubmitted.map(x => x.name).join('، ') + ')' : '')),
          fs.equalWeightPercentMean !== null && fs.equalWeightPercentMean !== undefined ? h('li', {}, 'متوسط النسب (متساوي الوزن): ' + arNum(fs.equalWeightPercentMean) + '٪ | النسبة المجمّعة: ' + arNum(fs.totalPointsRatioPercent) + '٪') : null),
        revList.length > 4 ? h('details',{},h('summary',{},'عرض أسباب المراجعة كلها ('+arNum(revList.length)+')'),h('ul',{},...revList.map(x=>h('li',{},(x.row?'صف '+arNum(x.row)+' • ':'')+(REVIEW_REASON_AR[x.reason]||'يتطلب مراجعة'))))) : revList.length ? alertBox('تنبيهات مراجعة الاستيراد (' + arNum(revList.length) + '): ' + revList.slice(0, 4).map(x => (REVIEW_REASON_AR[x.reason] || 'يتطلب مراجعة') + (x.row ? ' (صف ' + arNum(x.row) + ')' : '')).join(' · '), 'err') : null,
        d.persisted ? h('p', {class: 'wisaa-muted'}, d.persisted.refreshed ? 'حُدّث سجل نتائج Forms واستُكملت بياناته.' : (d.persisted.reimport ? 'ملف نتائج Forms نفسه مستورد سابقًا؛ لم يتكرر.' : 'حُفظ استيراد نتائج Forms.')) : null);
    }
    $('forms-match-btn').addEventListener('click', () => runFormsAnalysis());
    function invalidateFormsDraft(e) { if (e && $('forms-confirmed')) $('forms-confirmed').checked=false; lastAnalysisPayload=null; lastAnalysisReload=null; if ($('analytics-next-actions')) $('analytics-next-actions').hidden=true;
      beginAnalysisRequest();
      show('forms-out', alertBox('تغيّر ملف النتائج أو الكشف أو الدرجة العظمى؛ أعد التحليل لتحديث النتائج قبل ربطها بالخطة والتقرير.'));
    }
    $('forms-file')?.addEventListener('change', invalidateFormsDraft); $('forms-confirmed')?.addEventListener('change',()=>invalidateFormsDraft(null));
    $('forms-roster')?.addEventListener('input', invalidateFormsDraft);
    $('forms-max')?.addEventListener('input', invalidateFormsDraft);
    let selectedCertTheme = 'sapphire', certPreviewLoaded = false;
    const certThemeBtns = [...document.querySelectorAll('.wcert-theme-btn[data-cert-theme]')];
    certThemeBtns.forEach(btn => btn.addEventListener('click', () => {
      certRevision++;
      selectedCertTheme = btn.dataset.certTheme || 'sapphire';
      certThemeBtns.forEach(b => {
        const on = b === btn;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-checked', String(on));
      });
      runCertPreview();
    }));
    let certGenderSel = $('cert-default-gender');
    if (!certGenderSel) {
      certGenderSel = h('select', {id: 'cert-default-gender', class: 'wisaa-input', 'aria-label': 'صيغة المخاطبة الجماعية في الشهادات'},
        h('option', {value: 'm'}, 'طالب (مدارس البنين — افتراضي)'),
        h('option', {value: 'f'}, 'طالبة (مدارس البنات — تلقائي للجميع)'),
      );
      const certGrid = $('cert-card')?.querySelector('.wisaa-form-grid');
      const genderLabel = h('label', {}, 'صيغة المخاطبة الجماعية (طالب / طالبة)', certGenderSel);
      if (certGrid) certGrid.append(genderLabel);
      else $('cert-names')?.before(genderLabel);
    }
    const certDefaultGender = () => (certGenderSel?.value === 'f' ? 'f' : 'm');
    const syncCertNamesHint = () => {
      const lbl = $('cert-card')?.querySelector('label[for="cert-names"]');
      if (!lbl) return;
      lbl.textContent = certDefaultGender() === 'f'
        ? 'الأسماء (اسم في كل سطر؛ الصيغة الحالية: طالبة للجميع — ويمكن إضافة «،ذ» لطالب و«،ط» تبقى مدعومة)'
        : 'الأسماء (اسم في كل سطر؛ أضف «،ط» للطالبة أو اختر صيغة «طالبة» الجماعية أعلاه)';
    };
    const normCertName = s => String(s || '').replace(/[،,]\s*(ط|ذ|f|m)$/i, '').replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/\s+/g, ' ').trim().toLowerCase();
    function updateCertCountPill() {
      const pill = $('cert-count-pill');
      const raw = ($('cert-names')?.value || '').trim();
      if (!pill) return;
      if (!raw) {
        pill.textContent = 'أدخل أسماء أو اختر تعبئة المثال.';
        pill.classList.remove('is-warn');
        return;
      }
      const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      const seen = new Set();
      let dupCount = 0;
      for (const l of lines) {
        const k = normCertName(l);
        if (!k) continue;
        if (seen.has(k)) dupCount++;
        else seen.add(k);
      }
      const isF = certDefaultGender() === 'f';
      const unit = isF
        ? (lines.length === 1 ? ' مستحقة' : lines.length === 2 ? ' مستحقتان' : lines.length <= 10 ? ' مستحقات' : ' مستحقة')
        : (lines.length === 1 ? ' مستحق' : lines.length === 2 ? ' مستحقان' : lines.length <= 10 ? ' مستحقين' : ' مستحقًا');
      pill.textContent = arNum(lines.length) + unit + (dupCount ? ' · تنبيه: ' + arNum(dupCount) + ' مكرر' : '');
      pill.classList.toggle('is-warn', dupCount > 0);
    }
    const recipients = $('cert-names');
    let linkedRoster = false, certPreviewSeq = 0, certRevision = 0;
    function invalidateCertificate() {
      certRevision++;
      certPreviewSeq++;
      certPreviewLoaded = false;
      updateCertCountPill();
      show('cert-out', h('p', {class:'wisaa-muted'}, recipients.value.trim()
        ? 'تغيّرت بيانات الشهادات. اعرض المعاينة المحدّثة قبل التنزيل.'
        : 'أدخل الأسماء أو اختر مجموعة التفوق من آخر تحليل.'));
    }
    $('cert-card').addEventListener('input', e => {
      if (e.target.id === 'cert-include-crest' || e.target.id === 'cert-default-gender') { certRevision++; return; }
      if (e.target === recipients) linkedRoster = false;
      invalidateCertificate();
    });
    document.addEventListener('wisaa:analysis-reset', () => {
      if (!linkedRoster) return;
      recipients.value = '';
      linkedRoster = false;
      invalidateCertificate();
      show('cert-out', alertBox('تغيّر مصدر الدرجات. اختر مجموعة التفوق من التحليل المحدّث.'));
    });
    const hasRecipients = () => Boolean(recipients.value.trim());
    syncCertNamesHint();
    updateCertCountPill();
    const certRows = () => {
      const defG = certDefaultGender();
      const crit = $('cert-criterion').value.trim();
      return recipients.value.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
        const explicitF = /[،,]\s*(ط|f)$/i.test(l);
        const explicitM = /[،,]\s*(ذ|m)$/i.test(l);
        return {name: l.replace(/[،,]\s*(ط|ذ|f|m)$/i, '').trim(), gender: explicitF ? 'f' : explicitM ? 'm' : defG, criterion: crit};
      });
    };
    const template = () => ({schoolName: $('cert-school').value.trim(), title: $('cert-title').value.trim(), criterionLabel: 'مجال التميّز', theme: selectedCertTheme, includeCrest: Boolean($('cert-include-crest')?.checked), origin: location.origin, fontBaseUrl: location.origin, issuedAt: ($('cert-date')?.value || '').trim() || new Date(Date.now() + 10800000).toISOString().slice(0, 10), signatories: [{role: $('cert-signer').value.trim(), name: ''}]});
    async function runCertPreview(triggerBtn = null) {
      if (!hasRecipients()) return invalidateCertificate();
      const seq = ++certPreviewSeq;
      busy(triggerBtn, true);
      let r;
      try { r = await api('/api/wisaa/certificates/preview', {method: 'POST', body: {rows: certRows(), template: template()}}); } finally { busy(triggerBtn, false); }
      if (seq !== certPreviewSeq) return;
      if (!r.ok) return show('cert-out', fail(r));
      certPreviewLoaded = true;
      const frame = h('iframe', {class: 'wisaa-cert-frame', title: 'معاينة الشهادات', sandbox: 'allow-same-origin'});
      frame.style.minBlockSize = '420px';
      let certRo = null;
      const fitCertFrame = () => {
        try {
          const doc = frame.contentDocument;
          if (!doc || !doc.head) return;
          const avail = frame.clientWidth || frame.parentElement?.clientWidth || 440;
          const scale = Math.min(1, Math.max(0.25, (avail - 24) / 1140));
          let st = doc.getElementById('wisaa-cert-fit-style');
          if (!st) {
            st = doc.createElement('style');
            st.id = 'wisaa-cert-fit-style';
            doc.head.append(st);
          }
          st.textContent = `@media screen { html, body { overflow-x: hidden; } body { zoom: ${scale.toFixed(4)}; display: flex; flex-direction: column; align-items: center; padding: 12px; } .cert { margin: 0 auto 14px; box-shadow: 0 8px 24px rgba(17,24,28,0.12); flex-shrink: 0; } }`;
        } catch {}
      };
      frame.addEventListener('load', () => {
        fitCertFrame();
        if (typeof ResizeObserver === 'function' && !certRo) {
          certRo = new ResizeObserver(() => {
            if (!frame.isConnected) { certRo.disconnect(); return; }
            fitCertFrame();
          });
          certRo.observe(frame);
        }
      });
      frame.srcdoc = r.data.html;
      show('cert-out', h('p', {}, 'عدد الشهادات: ' + arNum(r.data.count)), r.data.issues.length ? alertBox(r.data.issues.map(i => i.message || i.messageAr || i.code || i.reason).join(' | ')) : null, frame);
    }
    $('cert-from-excellence').addEventListener('click', () => {
      if (!lastExcellence.length) return;
      recipients.value = lastExcellence.join('\n');
      linkedRoster = true;
      invalidateCertificate();
      runCertPreview();
      window.WisaaActivateTab?.('certs');
      $('cert-card')?.scrollIntoView({behavior: 'smooth', block: 'start'});
      uiToast('تمت تعبئة أسماء مجموعة التفوق (' + arNum(lastExcellence.length) + ') في استوديو الشهادات.', 'ok');
    });
    $('cert-preview-btn').addEventListener('click', e => runCertPreview(e.currentTarget));
    $('cert-include-crest')?.addEventListener('change', () => { if (hasRecipients()) runCertPreview(); });
    certGenderSel?.addEventListener('change', () => {
      certRevision++;
      syncCertNamesHint();
      updateCertCountPill();
      if (hasRecipients()) runCertPreview();
    });
    document.addEventListener('wisaa:tab-change', ev => {
      if (ev.detail?.tabId === 'certs' && hasRecipients() && !certPreviewLoaded && !linkedRoster) runCertPreview();
    });
    if (location.hash === '#certs' || location.hash === '#cert-card') runCertPreview();
    $('cert-docx-btn')?.addEventListener('click', async e => {
      if (!hasRecipients()) return invalidateCertificate();
      const revision = certRevision;
      const btn = e.currentTarget;
      busy(btn, true);
      let r;
      try {
        r = await api('/api/wisaa/certificates/docx', {method: 'POST', raw: true, body: {rows: certRows(), template: template()}});
      } finally {
        busy(btn, false);
      }
      if (revision !== certRevision) return;
      if (r.ok) download(r.blob, 'wisaa-certificates.docx'); else show('cert-out', fail(r));
    });
    $('cert-bundle-btn').addEventListener('click', async e => {
      if (!hasRecipients()) return invalidateCertificate();
      const revision = certRevision;
      const btn = e.currentTarget;
      busy(btn, true);
      let r;
      try {
        r = await api('/api/wisaa/certificates/bundle', {method: 'POST', raw: true, body: {rows: certRows(), template: template()}});
      } finally {
        busy(btn, false);
      }
      if (revision !== certRevision) return;
      if (r.ok) download(r.blob, 'wisaa-certificates.zip'); else show('cert-out', fail(r));
    });
    $('cert-print-btn').addEventListener('click', async e => {
      if (!hasRecipients()) return invalidateCertificate();
      const revision = certRevision;
      const btn = e.currentTarget; busy(btn, true);
      let r;
      try { r = await api('/api/wisaa/certificates/print', {method: 'POST', raw: true, body: {rows: certRows(), template: template()}}); } finally { busy(btn, false); }
      if (revision !== certRevision) return;
      if (!r.ok) return show('cert-out', fail(r));
      const url = URL.createObjectURL(r.blob);
      const w = window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      if (!w) show('cert-out', alertBox('اسمح بالنوافذ المنبثقة لفتح نسخة الطباعة.'));
    });
  }

  // ---------- reports ----------
  if (page === 'reports') {
    let openReport = null, importedSections = [], selectedSourcePlanId = null, repOpenSeq = 0, cachedPlans = [];
    const statusAr = s => ({not_submitted: 'لم يقدم', in_review: 'قيد المراجعة', returned: 'أعيد للتعديل', approved_internal: 'معتمد داخليًا', finalized_personal: 'منتهٍ بصفة شخصية', archived: 'مؤرشف'}[s] || s);
    const reportRiyadhDay = ms => { const n = Number(ms); return Number.isFinite(n) && n > 0 ? new Date(n + 10800000).toISOString().slice(0, 10) : ''; };
    const PROV_AR = {user_input: 'إدخال المعلم', title_outline: 'هيكل مقترح من العنوان (بانتظار تعبئة المعلم)', computed_source: 'محسوب مقفل من مصدر قياس', source_summary: 'ملخص محسوب من المصدر', uploaded_structure: 'مستخرج من نموذج مرفوع', missing: 'حقل ناقص بانتظار الإكمال', pending_user_attachment: 'بانتظار إرفاق شواهد فعلية', default: 'قيمة افتراضية', empty: 'فارغ'};
    const prefillFromEntity = e => {
      if (!e) return;
      const p = e.payload || {};
      $('rep-title').value = e.title ? (e.title.startsWith('تقرير') ? e.title : 'تقرير متابعة — ' + e.title) : '';
      if (e.entityType === 'plan' || p.baseline || p.targetCriteria || p.activities) {
        selectedSourcePlanId = e.id || null;
        if ($('rep-entry-mode')) $('rep-entry-mode').value = 'data';
        if ($('rep-family')) $('rep-family').value = 'improvement_plan';
        const lines = [
          p.title ? 'الخطة المرجعية: ' + p.title : '',
          p.assignedTo ? 'المسؤول عن التنفيذ: ' + p.assignedTo : '',
          p.dueDate ? 'موعد إعادة القياس المجدول: ' + p.dueDate : '',
          p.targetCriteria?.supportTargetAr || '',
          Array.isArray(p.activities?.remedial) && p.activities.remedial.length ? 'أنشطة الدعم المخططة: ' + p.activities.remedial.map(a => a.title || a.skill).filter(Boolean).join('، ') : '',
        ].filter(Boolean);
        $('rep-facts').value = lines.join('\n');
        importedSections = [
          {id: 'plan_ref', heading: 'مرجع الخطة والأهداف', body: lines.join('\n'), computed: false},
          {id: 'plan_exec', heading: 'ما نُفّذ وتاريخه (أكمل من واقع التنفيذ)', body: '', computed: false},
          {id: 'plan_post', heading: 'القياس البعدي ومصدره (يُضاف بعد القياس الفعلي)', body: '', computed: false},
        ];
      } else {
        $('rep-facts').value = [p.objective || '', ...(Array.isArray(p.steps) ? p.steps : [])].filter(Boolean).join('\n');
      }
    };
    const composeCard = $('rep-compose-card');
    let planPickerEl = null;
    if (composeCard && !$('rep-plan-picker-wrap')) {
      planPickerEl = h('select', {id: 'rep-plan-picker', class: 'wisaa-input', 'aria-label': 'اختيار خطة محفوظة'}, h('option', {value: ''}, 'اختر خطة علاجية محفوظة للبدء منها…'));
      const loadPlanBtn = h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', onclick: () => {
        const chosen = cachedPlans.find(p => p.id === planPickerEl.value);
        if (!chosen) return uiToast('اختر خطة محفوظة من القائمة أولًا.', 'warn');
        prefillFromEntity({...chosen, entityType: 'plan'});
        uiToast('عُبئت مسودة التقرير من الخطة المحفوظة دون اختلاق تنفيذ أو نتائج بعدية.', 'ok');
      }}, 'ابدأ من الخطة المحددة');
      const pickerWrap = h('div', {id: 'rep-plan-picker-wrap', class: 'wisaa-subcard wisaa-mt'},
        h('strong', {}, 'البدء من خطة علاجية محفوظة (R01)'),
        h('p', {class: 'wisaa-muted'}, 'اختر خطة محفوظة في مساحتك لبدء مسودة تقرير مرتبطة بها مع حفظ الحقول الناقصة للتحرير.'),
        h('div', {class: 'wisaa-actions-row'}, planPickerEl, loadPlanBtn));
      $('rep-upload-box')?.before?.(pickerWrap);
    }
    $('rep-parse-upload-btn')?.addEventListener('click', async e => {
      const file = $('rep-upload-file')?.files?.[0];
      const rawText = $('rep-upload-text')?.value || '';
      if (!file && !rawText.trim()) return show('rep-upload-out', alertBox('ارفع ملف Word (.docx) أو الصق عناوين النموذج أولًا.'));
      const btn = e.currentTarget;
      busy(btn, true);
      let r;
      try {
        const body = file ? {docxBase64: await fileToBase64(file)} : {rawText};
        r = await api('/api/wisaa/reports/parse-upload', {method: 'POST', body});
      } catch {
        return show('rep-upload-out', alertBox('تعذر قراءة الملف المرفوع؛ تحقق من الملف وأعد المحاولة.'));
      } finally {
        busy(btn, false);
      }
      if (!r.ok) return show('rep-upload-out', fail(r));
      importedSections = r.data.sections || [];
      if (r.data.title) $('rep-title').value = r.data.title;
      if ($('rep-entry-mode')) $('rep-entry-mode').value = 'upload';
      show('rep-upload-out', alertBox(r.data.noticeAr + ' (' + importedSections.length + ' أقسام)', 'ok'));
    });
    let repListSeq = 0, repSearchTimer = null;
    async function list() {
      const seq = ++repListSeq;
      const q = new URLSearchParams({q: $('rep-search').value, status: $('rep-filter').value});
      const r = await api('/api/wisaa/reports?' + q);
      if (seq !== repListSeq) return;
      if (!r.ok) return show('rep-list', fail(r), r.status === 401 ? h('a', {href: loginHref()}, 'دخول المعلم') : null);
      show('rep-list', r.data.reports.length ? r.data.reports.map(x => { const dt = x.issuedAt || reportRiyadhDay(x.updatedAt); return h('button', {type: 'button', class: 'wisaa-subcard wisaa-list-item', onclick: () => open(x.id)}, h('strong', {}, x.title), h('span', {class: 'wisaa-badge'}, statusAr(x.approvalStatus)), h('span', {class: 'wisaa-muted'}, ' إصدار ' + arNum(x.version) + (dt ? ' · ' + dt : ''))); }) : [h('p', {class: 'wisaa-muted'}, 'لا توجد تقارير في هذه المساحة.')]);
    }
    async function open(id) {
      const seq = ++repOpenSeq, actorId = me?.teacherId, scope = selectedSchool();
      openReport = null;
      if (typeof id !== 'string' || !/^[A-Za-z0-9_]{1,120}$/.test(id)) return show('rep-detail', alertBox('رابط التقرير غير صالح؛ افتح تقريرًا من قائمتك أو ارجع إلى الحزمة المحفوظة.'));
      show('rep-detail', h('p', {class: 'wisaa-muted', role: 'status'}, 'جارٍ فتح التقرير المطلوب…'));
      let r;
      try { r = await api('/api/wisaa/reports/' + encodeURIComponent(id)); }
      catch { r = {ok: false, status: 0, data: {messageAr: 'تعذر الاتصال لفتح التقرير المطلوب؛ أعد المحاولة.'}}; }
      if (seq !== repOpenSeq) return;
      if (actorId !== me?.teacherId || scope !== selectedSchool()) return show('rep-detail', alertBox('تغيّرت مساحة العمل أو الحساب؛ أعد فتح التقرير في المساحة الحالية.'));
      if (!r.ok) {
        if (r.status === 401) return show('rep-detail', alertBox('سجّل الدخول لفتح التقرير المطلوب.'), h('a', {href: loginHref(), class: 'wisaa-link-btn'}, 'دخول المعلم'));
        if (r.status === 403 || r.status === 404) return show('rep-detail', alertBox('التقرير المطلوب غير موجود أو غير متاح في مساحة العمل الحالية. تأكد من اختيار المدرسة والحساب الصحيحين.'));
        return show('rep-detail', fail(r), h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: () => open(id)}, 'أعد محاولة فتح التقرير'));
      }
      if (r.data?.report?.id !== id) return show('rep-detail', alertBox('لم تطابق استجابة الخادم التقرير المطلوب؛ حدّث الصفحة وأعد المحاولة.'));
      openReport = r.data.report; renderDetail(Array.isArray(r.data.evidence) ? r.data.evidence : []);
      $('rep-detail')?.scrollIntoView?.({block: 'start'});
    }
    async function act(action, extra = {}, btn = null) {
      busy(btn, true);
      let r;
      try {
        r = await api('/api/wisaa/reports/' + encodeURIComponent(openReport.id) + '/transition', {method: 'POST', body: {action, expectedVersion: openReport.version, ...extra}});
      } finally { busy(btn, false); }
      if (!r.ok) return show('rep-msg', fail(r));
      openReport = r.data.report; uiToast('تم تحديث حالة التقرير بنجاح.', 'ok');
      if(action==='return' && openReport.restricted) {openReport=null;show('rep-detail',alertBox('أعيد التقرير إلى صاحبه للتعديل.','ok'));}
      else await open(openReport.id);
      list();
    }
    function renderDetail(evidence) {
      const x = openReport, scopeSchool = Boolean(me && me.schoolId);
      const issuedAtRiyadh = x.issuedAt || reportRiyadhDay(x.updatedAt) || new Date(Date.now() + 10800000).toISOString().slice(0, 10);
      const issuedAtUtc = x.issuedAtUtc || (Number.isFinite(Number(x.updatedAt)) && Number(x.updatedAt) > 0 ? new Date(Number(x.updatedAt)).toISOString() : '');
      if(x.restricted) {
        const reviewable=x.approvalStatus==='in_review';
        const selected=new Set();
        function reviewLink(url) {
          if(!url)return null;
          const target=new URL(url);
          if(target.protocol!=='https:'||target.username||target.password)return null;
          const link=h('a',{rel:'noreferrer noopener',target:'_blank'},'فتح المصدر الخارجي');
          link.href=target.href;
          return link;
        }
        const qs=new URLSearchParams({school:me.schoolId,version:x.version,audience:'summary'});
        return show('rep-detail',
          h('h3',{},x.title),h('p',{},x.approvalStatusAr+' · الإصدار '+arNum(x.version)+' · تاريخ الإصدار (الرياض): '+issuedAtRiyadh),
          h('p',{},'تظهر المؤشرات المجمّعة والشواهد المأذون بها فقط. تظل الأسماء والملاحظات الخاصة لدى المالك.'),
          x.sourceStatus==='stale'?alertBox('تغيّر المصدر، أعد التقرير للتحديث قبل الاعتماد.'):null,
          ...x.sections.map(s=>h('p',{},s.body)),
          ...x.computedTables.map(t=>h('table',{class:'wisaa-table'},
            h('thead',{},h('tr',{},...t.headers.map(c=>h('th',{},c)))),
            h('tbody',{},...t.rows.map(row=>h('tr',{},...row.map(c=>h('td',{},c))))))),
          ...evidence.map(item=>h('div',{class:'wisaa-subcard'},
            h('p',{},({plan:'خطة',execution:'تنفيذ',impact:'أثر'})[item.proofType]+' · '+item.title+' · تاريخ التنفيذ: '+(item.occurredOn||'دون تاريخ')),h('p',{},item.description),
            reviewLink(item.sourceUrl),
            h('label',{},h('input',{type:'checkbox',disabled:!item.occurredOn,onchange:event=>{
              if(event.target.checked)selected.add(item.id);else selected.delete(item.id);
            }}),' راجعت هذا الشاهد وأقر احتسابه لهذا الإصدار'))),
          reviewable?h('div',{class:'wisaa-actions-row'},
            h('button',{type:'button',class:'wisaa-btn wisaa-btn-primary',disabled:x.sourceStatus==='stale',
              onclick:e=>act('approve',{reviewedEvidenceIds:[...selected]},e.currentTarget)},'اعتماد الإصدار والشواهد المحددة'),
            h('button',{type:'button',class:'wisaa-btn wisaa-btn-ghost',onclick:async e=>{
              const btn=e.currentTarget;
              const reason=await uiPrompt('سبب الإعادة للتعديل','',{title:'إعادة التقرير للتعديل'});
              if(openReport===x && reason?.trim()) act('return',{reason:reason.trim()},btn);
            }},'إعادة للتعديل')):h('div',{class:'wisaa-actions-row'},
              h('a',{href:'/api/wisaa/reports/'+x.id+'/export.docx?'+qs},'موجز Word'),
              h('a',{href:'/api/wisaa/reports/'+x.id+'/print?'+qs},'طباعة الموجز')),
          h('div',{id:'rep-msg','aria-live':'polite'}));
      }
      function witnessRow(item){
        const result=h('div',{'aria-live':'polite'});
        function revoke(grant) {
          return h('button',{type:'button',class:'wisaa-btn wisaa-btn-ghost',onclick:async e=>{
            const btn=e.currentTarget;busy(btn,true);
            try{
              const r=await api('/api/wisaa/evidence-shares/'+grant.id+'/revoke',{method:'POST',body:{}});
              if(!r.ok)return show(result,fail(r));
              if(openReport===x) await open(x.id);
            } finally {busy(btn,false);}
          }},'إلغاء إذن '+grant.recipientId);
        }
        const share=scopeSchool && ['in_review','approved_internal'].includes(x.approvalStatus) && item.reviewStatus!=='expired'
          ?h('button',{type:'button',class:'wisaa-btn wisaa-btn-ghost',onclick:async e=>{
            const btn=e.currentTarget;
            const recipientId=(await uiPrompt('معرّف المعلم في المدرسة. سيظهر له وصف الشاهد ورابطه لمدة ٧ أيام. إلغاء الإذن لا يلغي روابط الجهة الخارجية.','',{title:'إتاحة شاهد واحد'}))?.trim();
            if(!recipientId||openReport!==x)return;
            busy(btn,true);
            try{
              const r=await api('/api/wisaa/reports/'+x.id+'/evidence/'+item.id+'/share',{method:'POST',body:{recipientId,expectedVersion:x.version}});
              if(!r.ok)return show(result,fail(r));
              if(openReport!==x)return;
              const url=new URL(r.data.path,location.origin).href;
              result.append(makeQrCard({label:'عرض الشاهد لهذا المستلم فقط',url}),revoke({...r.data,recipientId}));
            } finally {busy(btn,false);}
          }},'إصدار رابط ورمز لهذا الشاهد'):null;
        return h('li',{},h('p',{},({plan:'خطة',execution:'تنفيذ',impact:'أثر'})[item.proofType]+' · '+item.title+
          ' · تاريخ التنفيذ: '+(item.occurredOn||'دون تاريخ')+' · '+({approved:'راجعه المدير',pending:'مرفق غير محتسب',expired:'رابط منتهٍ'})[item.reviewStatus]),
          share,...(item.grants||[]).map(revoke),result);
      }
      const facts = h('textarea', {class: 'wisaa-textarea', rows: '4', 'aria-label': 'الوقائع'}); facts.value = x.facts;
      const editSections = (x.sections || []).map(s => ({...s}));
      const secWrap = h('div', {class: 'wisaa-stack'});
      const drawSections = () => {
        show(secWrap,
          ...editSections.map((s, idx) => {
            const hd = h('input', {class: 'wisaa-input', value: s.heading || '', disabled: Boolean(s.computed), oninput: e => { s.heading = e.target.value; }, 'aria-label': 'عنوان القسم'});
            const bd = h('textarea', {class: 'wisaa-textarea', rows: '3', disabled: Boolean(s.computed), oninput: e => { s.body = e.target.value; }, 'aria-label': 'محتوى القسم'}); bd.value = s.body || '';
            const landToggle = !s.computed ? h('label', {class: 'wisaa-check'}, h('input', {type: 'checkbox', checked: s.orientation === 'landscape', onchange: e => { if (e.target.checked) s.orientation = 'landscape'; else delete s.orientation; }}), 'صفحة أفقية (Landscape)') : null;
            return h('div', {class: 'wisaa-subcard'},
              h('div', {class: 'wisaa-actions-row'},
                h('strong', {}, 'القسم ' + (idx + 1)),
                s.computed ? h('span', {class: 'wisaa-badge wisaa-badge--teal'}, 'محسوب مقفل ضد التعديل اليدوي') : null,
                landToggle,
                h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', disabled: idx === 0, onclick: () => { [editSections[idx - 1], editSections[idx]] = [editSections[idx], editSections[idx - 1]]; drawSections(); }}, '▲'),
                h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', disabled: idx === editSections.length - 1, onclick: () => { [editSections[idx + 1], editSections[idx]] = [editSections[idx], editSections[idx + 1]]; drawSections(); }}, '▼')),
              hd, bd);
          }),
          h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: () => { editSections.push({id: 'sec_' + Date.now().toString(36), heading: 'قسم جديد', body: '', computed: false}); drawSections(); }}, '+ إضافة قسم'));
      };
      drawSections();
      const refreshTargets = reportRefreshTargets(x);
      const verBox = h('div', {class: 'wisaa-preview-box', 'aria-live': 'polite'});
      const ev = {type: h('select', {class: 'wisaa-input', 'aria-label': 'نوع الشاهد'}, h('option', {value: 'execution'}, 'تنفيذ'), h('option', {value: 'plan'}, 'خطة'), h('option', {value: 'impact'}, 'أثر بقياس موثّق')),
        title: h('input', {class: 'wisaa-input', placeholder: 'وصف الشاهد', 'aria-label': 'وصف الشاهد'}), date: h('input', {class: 'wisaa-input', type: 'date', 'aria-label': 'تاريخ التنفيذ'}), url: h('input', {class: 'wisaa-input', placeholder: 'رابط https (حتى ٢٠٤٨ حرفًا — اختياري)', 'aria-label': 'رابط الشاهد'}),
        landscape: h('input', {type: 'checkbox', 'aria-label': 'تصدير الشاهد بصفحة أفقية'})};
      const provenanceBox = x.fieldProvenance
        ? h('details', {class: 'wisaa-details wisaa-mt'},
            h('summary', {}, 'سجل منشأ الحقول وطريقة البدء'),
            h('ul', {}, ...Object.entries(x.fieldProvenance).map(([k, v]) => h('li', {}, k + ': ' + (PROV_AR[v] || v)))))
        : null;
      show('rep-detail',
        h('h3', {}, x.title),
        h('div', {class: 'wisaa-table-wrap'}, h('table', {class: 'wisaa-table'}, h('tbody', {}, h('tr', {}, h('th', {}, 'هوية المستند'), h('td', {}, x.documentIdentity)), h('tr', {}, h('th', {}, 'أصل القالب'), h('td', {}, x.templateOrigin + (x.templateAuthorizationRef ? ' (' + x.templateAuthorizationRef + ')' : ''))),
          h('tr', {}, h('th', {}, 'حالة المحتوى'), h('td', {}, x.contentStatusAr)), h('tr', {}, h('th', {}, 'حالة الاعتماد'), h('td', {}, x.approvalStatusAr)),
          h('tr', {}, h('th', {}, 'تاريخ الإصدار (توقيت الرياض)'), h('td', {'data-issued-at-riyadh': issuedAtRiyadh}, issuedAtRiyadh, issuedAtUtc ? h('small', {class: 'wisaa-muted', dir: 'ltr'}, ' · UTC: ' + issuedAtUtc) : null)),
          h('tr', {}, h('th', {}, 'الإصدار'), h('td', {}, x.version + (x.approvedVersion ? ' (آخر نسخة معتمدة: ' + x.approvedVersion + ')' : '') + (x.impactFlagged ? ' — تغير المصدر بعد الاعتماد' : '')))))),
        x.missingFields?.length ? alertBox('مسودة ناقصة — الحقول المطلوب إكمالها قبل التقديم أو الاعتماد: ' + x.missingFields.join('، ') + '. لا يُفترض حضور أو أثر غير موثق.') : null,
        provenanceBox,
        x.returnReason ? alertBox('سبب الإعادة: ' + x.returnReason) : null,
        x.sourceStatus === 'stale' ? alertBox(x.approvalStatus === 'in_review'
          ? 'تغيّر المصدر المحفوظ بعد إعداد التقرير. يحتاج التقرير إلى الإعادة للتعديل قبل تحديث المؤشرات؛ تبقى النسخة الحالية محفوظة.'
          : x.approvalStatus === 'archived'
            ? 'تغيّر مصدر هذا التقرير المؤرشف. تبقى النسخة المؤرشفة محفوظة؛ استخدم المصدر الحالي لإنشاء تقرير جديد عند الحاجة.'
            : 'تغيّر المصدر المحفوظ بعد إعداد التقرير. استخدم زر تحديث المصدر أدناه لمراجعة أحدث النتائج قبل الاعتماد؛ تبقى النسخ المعتمدة محفوظة.') : null,
        h('label', {}, 'الوقائع', facts),
        h('h4', {}, 'أقسام التقرير (يمكن الترتيب والتعديل مع قفل الأرقام المحسوبة)'),
        secWrap,
        h('div', {class: 'wisaa-actions-row'},
          h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', onclick: async e => {
            const btn = e.currentTarget; busy(btn, true);
            let r;
            try { r = await api('/api/wisaa/reports/' + encodeURIComponent(x.id), {method: 'PATCH', body: {facts: facts.value, sections: editSections, expectedVersion: x.version}}); } finally { busy(btn, false); }
            if (!r.ok) return show('rep-msg', fail(r));
            openReport = r.data.report; uiToast('حُفظت تعديلات التقرير.', 'ok'); await open(x.id); list();
          }}, 'حفظ التعديل'),
          ...refreshTargets.map(target => h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: async e => {
            if (facts.value !== x.facts || JSON.stringify(editSections) !== JSON.stringify(x.sections || [])) return show('rep-msg', alertBox('احفظ تعديلات الوقائع والأقسام أولًا قبل تحديث المصدر؛ لم تُفقد مسودتك.'));
            const btn = e.currentTarget; busy(btn, true);
            let rf;
            try { rf = await refreshReportSource(x.id, x.version, target.body); } finally { busy(btn, false); }
            if (openReport?.id !== x.id || openReport.version !== x.version) { uiToast(rf.ok ? 'اكتمل تحديث التقرير السابق؛ تجده في قائمة التقارير.' : 'تعذر تحديث التقرير السابق.', rf.ok ? 'ok' : 'warn'); return; }
            if (!rf.ok) return show('rep-msg', fail(rf));
            uiToast('حُدّثت المسودة من المصدر المحفوظ. تبقى النسخ المعتمدة في تاريخ الإصدارات.', 'ok');
            await open(rf.data.report?.id || x.id); list();
          }}, target.label)),
          h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: async e => {
            const btn = e.currentTarget; busy(btn, true);
            let vr;
            try { vr = await api('/api/wisaa/reports/' + encodeURIComponent(x.id) + '/versions'); } finally { busy(btn, false); }
            if (!vr.ok) return show(verBox, fail(vr));
            const allV = [...(vr.data.approvedSnapshots || []), ...(vr.data.draftRevisions || [])];
            show(verBox, allV.length ? h('ul', {}, allV.map(v => h('li', {}, 'إصدار ' + arNum(v.version) + ' (' + (v.kind === 'approved_snapshot' ? 'لقطة معتمدة' : 'مسودة سابقة') + ') ',
              h('button', {type: 'button', class: 'wisaa-link-btn', onclick: async ev => {
                const rb = ev.currentTarget; busy(rb, true);
                let rr;
                try { rr = await api('/api/wisaa/reports/' + encodeURIComponent(x.id) + '/restore', {method: 'POST', body: {targetVersion: v.version, expectedVersion: openReport.version}}); } finally { busy(rb, false); }
                if (!rr.ok) return show('rep-msg', fail(rr));
                openReport = rr.data.report; uiToast('استُعيد الإصدار رقم ' + arNum(v.version) + '.', 'ok'); await open(x.id); list();
              }}, 'استعادة')))) : h('p', {class: 'wisaa-muted'}, 'لا توجد إصدارات سابقة بعد.'));
          }}, 'تاريخ الإصدارات والاستعادة'),
          scopeSchool ? h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: e => act('submit', {}, e.currentTarget)}, 'إرسال للمراجعة') : h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: e => act('finalize_personal', {}, e.currentTarget)}, 'إنهاء بصفة شخصية'),
          (() => { const qs = new URLSearchParams(); if (x.approvedVersion) qs.set('version', String(x.approvedVersion)); if (me && me.schoolId) qs.set('school', me.schoolId); const qStr = qs.toString() ? '?' + qs.toString() : ''; const encId = encodeURIComponent(x.id); qs.set('audience','summary'); return [
            h('a', {class: 'wisaa-btn wisaa-btn-ghost', href: '/api/wisaa/reports/' + encId + '/export.docx' + qStr}, x.approvedVersion ? 'Word (النسخة المعتمدة)' : 'Word (مسودة)'),
            h('a', {class: 'wisaa-btn wisaa-btn-ghost', href: '/api/wisaa/reports/' + encId + '/print' + qStr, target: '_blank', rel: 'noopener'}, 'طباعة النسخة الداخلية / PDF'),
            h('a', {class: 'wisaa-btn wisaa-btn-ghost', href: '/api/wisaa/reports/' + encId + '/print?' + qs, target:'_blank',rel:'noopener'}, 'موجز للمستلم دون أسماء / PDF'),
            h('a', {class: 'wisaa-btn wisaa-btn-ghost', href: '/api/wisaa/reports/' + encId + '/export.docx?' + qs}, 'موجز للمستلم / Word'),
          ]; })()),
        h('div', {id: 'rep-msg', 'aria-live': 'polite'}),
        verBox,
        h('h4', {}, 'الشواهد'), h('p',{},'تظل الروابط قيد المراجعة. تاريخ التنفيذ منفصل عن تاريخ إصدار التقرير. أضف النتائج المتوقعة إلى الخطة. يتطلب الأثر قياسًا مرتبطًا قبل التنفيذ وبعده.'),
        h('p',{},'شواهد التنفيذ المعتمدة '+arNum(evidence.filter(e=>e.proofType==='execution'&&e.reviewStatus==='approved').length)),
        h('ul',{},...evidence.map(witnessRow)),
        h('div', {class: 'wisaa-form-grid'}, ev.type, ev.title, ev.date, ev.url),
        h('label', {class: 'wisaa-check wisaa-mt'}, ev.landscape, 'شاهد أفقي (Landscape عند التصدير للطباعة وWord)'),
        h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: async e => {
          const btn = e.currentTarget; busy(btn, true);
          let r;
          try { r = await api('/api/wisaa/reports/' + encodeURIComponent(x.id) + '/evidence', {method: 'POST', body: {proofType: ev.type.value, title: ev.title.value, occurredOn: ev.date.value, sourceUrl: ev.url.value || undefined, orientation: ev.landscape.checked ? 'landscape' : undefined}}); } finally { busy(btn, false); }
          if (!r.ok) return show('rep-msg', fail(r));
          uiToast('تم ربط الشاهد بالتقرير.', 'ok'); await open(x.id);
        }}, 'اربط الشاهد'));
    }
    $('rep-save-btn').addEventListener('click', async e => {
      const btn = e.currentTarget;
      busy(btn, true);
      const originVal = $('rep-origin').value;
      const refVal = $('rep-official-ref').value;
      const payload = {
        entryMode: $('rep-entry-mode')?.value || 'prompt',
        family: $('rep-family').value,
        title: $('rep-title').value.trim(),
        documentIdentity: $('rep-identity').value,
        templateOrigin: originVal,
        officialSourceRef: refVal,
        ...(originVal === 'school' && refVal.trim() ? {templateAuthorizationRef: refVal.trim()} : {}),
        ...(selectedSourcePlanId ? {sourcePlanId: selectedSourcePlanId} : {}),
        facts: $('rep-facts').value.trim(),
        sections: importedSections,
      };
      let r;
      try {
        r = await api('/api/wisaa/reports', {method: 'POST', body: payload});
      } finally {
        busy(btn, false);
      }
      if (!r.ok) {
        const offlineBtn = r.status === 0 && me ? h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', onclick: () => { enqueueOffline('report_draft', payload); show('rep-detail', alertBox('حُفظت المسودة على هذا الجهاز (حُفظ على الجهاز) وستُرسل للخادم عند عودة الاتصال.', 'ok')); }}, 'احفظ محليًا على الجهاز للمزامنة لاحقًا') : null;
        return show('rep-detail', fail(r), offlineBtn, r.status === 401 ? h('a', {href: loginHref()}, 'دخول المعلم') : null);
      }
      importedSections = []; selectedSourcePlanId = null;
      await list(); open(r.data.report.id);
    });
    $('rep-search').addEventListener('input', () => {
      clearTimeout(repSearchTimer);
      repSearchTimer = setTimeout(() => list(), 220);
    });
    $('rep-filter').addEventListener('change', () => list());
    async function initializeReports() {
      if (me) {
        list();
        if (planPickerEl) {
          api('/api/wisaa/plans').then(pr => {
            if (!pr.ok || !Array.isArray(pr.data?.plans)) return;
            cachedPlans = pr.data.plans;
            planPickerEl.replaceChildren(
              h('option', {value: ''}, cachedPlans.length ? 'اختر خطة علاجية محفوظة للبدء منها…' : 'لا توجد خطط علاجية محفوظة بعد'),
              ...cachedPlans.map(p => h('option', {value: p.id}, p.title + (p.payload?.dueDate ? ' (' + p.payload.dueDate + ')' : ''))));
          }).catch(() => {});
        }
        const params = new URLSearchParams(location.search), requestedReports = params.getAll('reportId');
        if (requestedReports.length) return open(requestedReports.length === 1 ? requestedReports[0] : '');
        const entId = params.get('entity');
        if (entId) {
          api('/api/wisaa/entities/' + encodeURIComponent(entId)).then(r => {
            if (r.ok && r.data.entity) prefillFromEntity(r.data.entity);
          });
        }
      } else {
        show('rep-list', h('p', {class: 'wisaa-muted'}, 'سجّل الدخول كمعلم لعرض تقاريرك المحفوظة أو حفظ مسودات جديدة. ', h('a', {href: loginHref(), class: 'wisaa-link-btn'}, 'دخول المعلم')));
        if (new URLSearchParams(location.search).has('reportId')) show('rep-detail', alertBox('سجّل الدخول لفتح التقرير المطلوب.'), h('a', {href: loginHref(), class: 'wisaa-link-btn'}, 'دخول المعلم'));
      }
    }
    accountReady.then(initializeReports);
  }

  // ---------- shared school lifecycle & admin overview loaders ----------
  function hydrateSchoolExecutiveCockpit(d) {
    if (!d || !d.tamayoz) return;
    const t = d.tamayoz;
    const hasMetrics = t.hasLiveMetrics === true;
    const readiness = hasMetrics && typeof t.readinessScorePercent === 'number' && Number.isFinite(t.readinessScorePercent) ? Math.max(0, Math.min(100, t.readinessScorePercent)) : null;
    const readinessText = readiness === null ? '—' : arNum(readiness) + '٪';
    const modeBadge = $('school-cockpit-mode-badge');
    if (modeBadge) {
      modeBadge.className = 'wisaa-badge wisaa-badge--emerald';
      modeBadge.textContent = 'سجلات المدرسة متصلة · ' + (d.schoolName || t.schoolName || 'مدرستي');
    }
    if ($('school-kpi-teachers')) $('school-kpi-teachers').textContent = arNum(t.activeMembersCount) + ' عضوًا';
    if ($('school-kpi-teachers-sub')) $('school-kpi-teachers-sub').textContent = arNum(t.activeTeachersCount) + ' معلمًا نشطًا · ' + arNum(t.assessmentsCount) + ' اختبارًا محفوظًا';
    if ($('school-kpi-delta')) {
      if (t.avgDeltaPp !== null && t.avgDeltaPp !== undefined && Number.isFinite(Number(t.avgDeltaPp))) {
        const sign = t.avgDeltaPp >= 0 ? '+' : '';
        show('school-kpi-delta', bdiCode(sign + arNum(t.avgDeltaPp), 'w-ltr-iso'), ' نقطة');
      } else {
        $('school-kpi-delta').textContent = arNum(t.totalPlans) + ' خطة';
      }
    }
    if ($('school-kpi-delta-sub')) {
      $('school-kpi-delta-sub').textContent = t.remeasuredPlans > 0
        ? (t.avgDeltaPp==null?'حُجب المتوسط لحماية الخصوصية أو لنقص بيانات المقارنة':('متوسط أثر عبر ' + arNum(t.remeasuredPlans) + ' خطة معاد قياسها'))
        : (t.totalPlans > 0 ? (arNum(t.closedPlans) + ' خطة مغلقة من ' + arNum(t.totalPlans)) : 'بانتظار تسجيل أول خطة علاجية');
    }
    if ($('school-kpi-reports')) $('school-kpi-reports').textContent = arNum(t.approvedReports) + ' / ' + arNum(t.totalReports);
    if ($('school-kpi-reports-sub')) $('school-kpi-reports-sub').textContent = arNum(t.evidenceItems) + ' شاهدًا موثّقًا · ' + arNum(t.inReviewReports) + ' قيد المراجعة';
    if ($('school-kpi-tamayoz')) $('school-kpi-tamayoz').textContent = readinessText;
    if ($('school-kpi-tamayoz-sub')) $('school-kpi-tamayoz-sub').textContent = 'اكتمال سجلات الحزمة؛ لا يمثل مستوى إتقان الطلاب' + (!hasMetrics ? ' — لم تسجل مقاييس بعد' : '');
    if ($('school-tamayoz-pct-pill')) $('school-tamayoz-pct-pill').textContent = 'اكتمال الحزمة: ' + readinessText;
    const tBar = $('school-tamayoz-bar');
    if (tBar) {
      tBar.style.inlineSize = (readiness || 0) + '%';
      if (readiness === null) tBar.parentElement?.removeAttribute?.('aria-valuenow');
      else tBar.parentElement?.setAttribute('aria-valuenow', String(readiness));
      tBar.parentElement?.setAttribute('aria-valuetext', readiness === null ? 'لا توجد مقاييس محفوظة للحزمة' : 'اكتمال الحزمة ' + readinessText);
    }
    const domHost = $('school-tamayoz-domains');
    if (domHost && hasMetrics && Array.isArray(t.domains)) {
      show(domHost, t.domains.map(dom => {
        const tone = dom.percent >= 75 ? 'wsnap-chip--ok' : (dom.percent >= 40 ? 'wsnap-chip--mid' : 'wsnap-chip--low');
        return h('span', {class: 'wsnap-chip ' + tone, title: dom.noteAr}, dom.titleAr + ' · ' + arNum(dom.percent) + '٪');
      }));
    } else if (domHost) show(domHost, h('p', {class: 'wisaa-muted'}, 'تظهر عناصر الحزمة بعد إضافة سجلات موثّقة.'));
    if ($('school-heat-badge')) {
      $('school-heat-badge').textContent = 'لا قياس مرتبط بالصف والمادة؛ عدد الاختبارات لا يحدد مستوى الإتقان';
    }
    const kpis = $('school-kpi-grid'), heat = $('school-heat-grid');
    if (kpis) kpis.dataset.sourceState = hasMetrics ? 'connected' : 'empty';
    if (heat) heat.dataset.sourceState = 'empty';
    if ($('school-tamayoz-export-btn')) $('school-tamayoz-export-btn').disabled = !hasMetrics;
    if ($('school-tamayoz-msg')) show('school-tamayoz-msg', h('p', {class: 'wisaa-muted'}, hasMetrics ? (t.metricDefinitionAr || 'مؤشر داخلي لتوفر السجلات، بمتوسط أربعة مجالات متساوية الوزن. لا يمثل تقييمًا رسميًا أو جودة التدريس.') : 'أضف سجلًا محفوظًا قبل تصدير حزمة المدرسة.'),
      hasMetrics ? h('details', {class: 'wisaa-details'}, h('summary', {}, 'كيف تُحسب نسبة اكتمال الحزمة؟'), h('ul', {}, (t.domains || []).map(domain => h('li', {}, domain.titleAr + ': ' + (domain.calculationAr || domain.noteAr))))) : null);
  }
  async function loadAcademicTermManager(host, notice = '') {
    show(host, h('p', {class: 'wisaa-muted'}, 'جارٍ تحميل الفصول والعناصر غير المصنفة…'));
    const result = await api('/api/wisaa/school/terms');
    if (!result.ok) return show(host, fail(result));
    const terms = result.data.terms || [], openTerms = terms.filter(t => t.status === 'open'), archivedTerms = terms.filter(t => t.status === 'archived');
    const messages = h('div', {'aria-live': 'polite'}), rows = h('div', {class: 'wisaa-stack'}), previewBox = h('div', {'aria-live': 'polite'});
    const year = h('input', {class: 'wisaa-input', maxlength: '80', placeholder: 'مثال: 1448', 'aria-label': 'معرّف العام الدراسي'});
    const label = h('input', {class: 'wisaa-input', maxlength: '80', placeholder: 'الفصل الدراسي الأول', 'aria-label': 'اسم الفصل الدراسي'});
    const selector = h('select', {class: 'wisaa-input', 'aria-label': 'الفصل المستهدف'}, h('option', {value: ''}, 'اختر العام والفصل'), ...openTerms.map(t => h('option', {value: t.termId}, t.yearId + ' — ' + t.termLabel)));
    const selected = new Map();
    let cursor = null, loaded = false, loadingEntities = false, previewRevision = 0;
    const listedEntities = new Set();
    async function postOperation(path, kind, body) {
      try { return await api(path, {method: 'POST', body: {...body, operationId: await operationIdFor(kind, body)}}); }
      catch { return {ok: false, data: {messageAr: 'تعذر تثبيت العملية؛ حدّث الصفحة وأعد المحاولة.'}}; }
    }
    const more = h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', hidden: true, onclick: () => loadEntities()}, 'عرض عناصر أخرى');
    async function loadEntities() {
      if (loadingEntities) return;
      loadingEntities = true;
      busy(more, true);
      const response = await api('/api/wisaa/school/terms/entities?unclassifiedOnly=true&limit=100' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
      loadingEntities = false;
      busy(more, false);
      if (!response.ok) return show(messages, fail(response), h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', onclick: () => loadEntities()}, 'إعادة تحميل عناصر التصنيف'));
      if (!loaded) { rows.replaceChildren(); loaded = true; }
      const items = response.data.items || [];
      if (!items.length && !cursor) rows.append(h('p', {class: 'wisaa-muted'}, 'لا توجد عناصر نشطة غير مصنفة.'));
      for (const item of items) {
        const key = item.entityType + ':' + item.entityId;
        if (listedEntities.has(key)) continue;
        listedEntities.add(key);
        const check = h('input', {type: 'checkbox', onchange: e => { if (e.currentTarget.checked) selected.set(key, item); else selected.delete(key); }});
        const type = {assessment: 'اختبار', plan: 'خطة', live: 'جلسة مباشرة'}[item.entityType] || item.entityType;
        rows.append(h('label', {class: 'wisaa-check'}, check, type + ' — ' + item.title + ' (' + (ASSESSMENT_STATUS_AR[item.status] || item.status) + ')'));
      }
      cursor = response.data.nextCursor || null;
      more.hidden = !response.data.hasMore || !cursor;
    }
    const create = h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', onclick: async e => {
      if (!year.value.trim() || !label.value.trim()) return show(messages, alertBox('أدخل العام الدراسي واسم الفصل.'));
      const btn = e.currentTarget; busy(btn, true);
      let response;
      try {
        const body = {yearId: year.value.trim().replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))), termLabel: label.value.trim()};
        body.termId = 'term_' + await operationIdFor('create-academic-term', body);
        response = await api('/api/wisaa/school/terms', {method: 'POST', body});
      } catch { response = {ok: false, data: {messageAr: 'تعذر إنشاء الفصل؛ أعد المحاولة.'}}; }
      finally { busy(btn, false); }
      if (!response.ok) return show(messages, fail(response));
      loadAcademicTermManager(host, 'حُفظ الفصل. اختره ثم صنّف عناصره.');
    }}, 'إضافة فصل');
    const assign = h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', disabled: !openTerms.length, onclick: async e => {
      const term = openTerms.find(t => t.termId === selector.value);
      if (!term || !selected.size) return show(messages, alertBox('اختر الفصل وحدّد العناصر التابعة له قبل الحفظ.'));
      const items = [...selected.values()].map(i => ({entityType: i.entityType, entityId: i.entityId, expectedVersion: i.version, expectedAssignmentVersion: i.assignmentVersion || 0}));
      const btn = e.currentTarget; busy(btn, true);
      const response = await postOperation('/api/wisaa/school/terms/assign', 'assign-academic-term', {termId: term.termId, expectedTermVersion: term.version, items});
      busy(btn, false);
      if (!response.ok) return show(messages, fail(response), h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: () => loadAcademicTermManager(host)}, 'تحديث قائمة الفصول والعناصر'));
      loadAcademicTermManager(host, 'صُنّف ' + arNum(response.data.assignedCount) + ' عنصرًا في الفصل المحدد.');
    }}, 'حفظ تصنيف العناصر المحددة');
    const preview = h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-primary', disabled: !openTerms.length, onclick: async e => {
      if (!selector.value) return show(messages, alertBox('اختر الفصل الذي تريد معاينة أرشفته.'));
      const requestedTermId = selector.value, requestedPreview = ++previewRevision;
      const btn = e.currentTarget; busy(btn, true);
      const response = await api('/api/wisaa/school/rollover/preview', {method: 'POST', body: {termId: requestedTermId}});
      busy(btn, false);
      if (selector.value !== requestedTermId || requestedPreview !== previewRevision) return;
      if (!response.ok) return show(previewBox, fail(response));
      const p = response.data, reviewed = h('input', {type: 'checkbox'}), reason = h('input', {class: 'wisaa-input', maxlength: '300', placeholder: 'سبب أرشفة الفصل', 'aria-label': 'سبب أرشفة الفصل'});
      const execute = h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', onclick: async ev => {
        if (selector.value !== p.term.termId || requestedPreview !== previewRevision) return show(messages, alertBox('تغيّر الفصل المختار؛ اعرض معاينته من جديد قبل الأرشفة.'));
        if (!reviewed.checked || reason.value.trim().length < 5) return show(messages, alertBox('راجع القائمة وأكّدها، ثم اكتب سبب الأرشفة بخمسة أحرف على الأقل.'));
        const button = ev.currentTarget; busy(button, true);
        const archived = await postOperation('/api/wisaa/school/rollover', 'academic-term-rollover', {previewId: p.previewId, confirmationToken: p.confirmationToken, confirmed: true, reason: reason.value.trim()});
        busy(button, false);
        if (!archived.ok) return show(messages, fail(archived), h('p', {class: 'wisaa-muted'}, 'إذا تغيّرت القائمة أو انتهت المعاينة، اعرض معاينة جديدة قبل التنفيذ.'));
        loadSchoolLifecycle(archived.data.noteAr);
      }}, 'تأكيد أرشفة القائمة المعروضة');
      show(previewBox, h('div', {class: 'wisaa-subcard wisaa-mt'},
        h('h4', {}, 'معاينة: ' + p.term.yearId + ' — ' + p.term.termLabel),
        h('p', {}, 'اختبارات: ' + arNum(p.counts.assessments) + ' · خطط: ' + arNum(p.counts.plans) + ' · جلسات: ' + arNum(p.counts.liveSessions)),
        h('p', {class: 'wisaa-muted'}, 'تبقى التقارير والتسليمات محفوظة. العناصر غير المصنفة (' + arNum(p.unclassifiedCount) + ') وعناصر الفصول الأخرى تبقى دون إغلاق.'),
        h('div', {style: 'max-height:24rem;overflow:auto'}, h('ul', {}, (p.items || []).map(i => h('li', {}, ({assessment: 'اختبار', plan: 'خطة', live: 'جلسة'}[i.entityType] || i.entityType) + ' — ' + i.title)))),
        h('p', {class: 'wisaa-muted'}, 'تنتهي هذه المعاينة: ' + new Date(p.expiresAt).toLocaleString('ar-SA')),
        h('label', {class: 'wisaa-check'}, reviewed, 'راجعت عناصر هذا الفصل وأوافق على أرشفتها'), reason, execute));
    }}, 'معاينة العناصر قبل الأرشفة');
    selector.addEventListener('change', () => { previewRevision++; show(previewBox); });
    const restorableTerms = archivedTerms.filter(t => t.archiveId);
    const restoreSelector = h('select', {class: 'wisaa-input', 'aria-label': 'الفصل المؤرشف المراد استرجاعه'}, h('option', {value: ''}, 'اختر الفصل المؤرشف'), ...restorableTerms.map(t => h('option', {value: t.archiveId}, t.yearId + ' — ' + t.termLabel)));
    const restoreBox = h('div', {'aria-live': 'polite'});
    let restoreRevision = 0;
    const statusName = value => ({draft: 'مسودة', assigned: 'مُتاح للطلاب', closed: 'مغلق', active: 'قيد التنفيذ', remeasured: 'أُعيد قياسها', completed: 'مكتملة', archived: 'مؤرشف', lobby: 'بانتظار الانضمام', live: 'مباشرة', ended: 'منتهية'}[value] || value);
    const restorePreview = h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', disabled: !restorableTerms.length, onclick: async e => {
      if (!restoreSelector.value) return show(messages, alertBox('اختر الفصل المؤرشف الذي تريد مراجعة استرجاعه.'));
      const requestedArchiveId = restoreSelector.value, requestedPreview = ++restoreRevision;
      const btn = e.currentTarget; busy(btn, true);
      const response = await api('/api/wisaa/school/rollover/restore/preview', {method: 'POST', body: {archiveId: requestedArchiveId}});
      busy(btn, false);
      if (restoreSelector.value !== requestedArchiveId || requestedPreview !== restoreRevision) return;
      if (!response.ok) return show(restoreBox, fail(response));
      const p = response.data, reviewed = h('input', {type: 'checkbox'}), reason = h('input', {class: 'wisaa-input', maxlength: '300', placeholder: 'سبب استرجاع أرشفة الفصل', 'aria-label': 'سبب استرجاع أرشفة الفصل'});
      const execute = h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', onclick: async ev => {
        if (restoreSelector.value !== requestedArchiveId || requestedPreview !== restoreRevision) return show(messages, alertBox('تغيّر الفصل المؤرشف المختار؛ اعرض معاينة الاسترجاع من جديد.'));
        if (!reviewed.checked || reason.value.trim().length < 5) return show(messages, alertBox('راجع الحالات التي ستُسترجع وأكّدها، ثم اكتب السبب بخمسة أحرف على الأقل.'));
        const button = ev.currentTarget; busy(button, true);
        const restored = await postOperation('/api/wisaa/school/rollover/restore', 'academic-term-rollover-restore', {previewId: p.previewId, confirmationToken: p.confirmationToken, confirmed: true, reason: reason.value.trim()});
        busy(button, false);
        if (!restored.ok) return show(messages, fail(restored), h('p', {class: 'wisaa-muted'}, 'إذا تغيّر أحد العناصر بعد الأرشفة تتوقف عملية الاسترجاع كاملة. راجع حالة الفصل من جديد قبل المحاولة.'));
        loadSchoolLifecycle(restored.data.noteAr);
      }}, 'تأكيد استرجاع الحالات المعروضة');
      show(restoreBox, h('div', {class: 'wisaa-subcard wisaa-mt'},
        h('h4', {}, 'معاينة الاسترجاع: ' + p.term.yearId + ' — ' + p.term.termLabel),
        h('p', {class: 'wisaa-muted'}, 'تعود العناصر التي غيّرتها هذه الأرشفة إلى حالاتها السابقة فقط. لا تتغير التقارير أو التسليمات. قد يصبح الاختبار متاحًا للطلاب مجددًا إذا كان متاحًا قبل الأرشفة.'),
        h('div', {style: 'max-height:24rem;overflow:auto'}, h('ul', {}, (p.items || []).map(i => h('li', {}, ({assessment: 'اختبار', plan: 'خطة', live: 'جلسة'}[i.entityType] || i.entityType) + ' — ' + i.title + ': من «' + statusName(i.afterStatus) + '» إلى «' + statusName(i.beforeStatus) + '»')))),
        h('p', {class: 'wisaa-muted'}, 'تنتهي هذه المعاينة: ' + new Date(p.expiresAt).toLocaleString('ar-SA')),
        h('label', {class: 'wisaa-check'}, reviewed, 'راجعت الحالات السابقة وأوافق على استرجاعها'), reason, execute));
    }}, 'معاينة استرجاع الأرشفة');
    restoreSelector.addEventListener('change', () => { restoreRevision++; show(restoreBox); });
    show(host, notice ? alertBox(notice, 'ok') : null,
      h('h3', {}, 'الفصول الدراسية وأرشيفها'),
      h('p', {class: 'wisaa-muted'}, 'حدّد هوية العام والفصل، ثم صنّف عناصره صراحة. لا تُستنتج تبعيتها من العنوان أو التاريخ.'),
      h('details', {class: 'wisaa-details'}, h('summary', {}, 'إضافة فصل دراسي'), h('div', {class: 'wisaa-form-grid'}, h('label', {}, 'العام الدراسي', year), h('label', {}, 'اسم الفصل', label)), create),
      h('label', {class: 'wisaa-mt'}, 'الفصل المستهدف', selector),
      h('details', {class: 'wisaa-details wisaa-mt', open: !openTerms.length}, h('summary', {}, 'تصنيف العناصر التي لم ترتبط بفصل'), rows, more, assign),
      h('div', {class: 'wisaa-actions-row wisaa-mt'}, preview), messages, previewBox,
      archivedTerms.length ? h('details', {class: 'wisaa-details wisaa-mt'}, h('summary', {}, 'استرجاع أرشفة فصل'),
        h('p', {class: 'wisaa-muted'}, 'الفصول المؤرشفة: ' + archivedTerms.map(t => t.yearId + ' — ' + t.termLabel).join('، ')),
        restorableTerms.length ? h('div', {class: 'wisaa-stack'}, h('label', {}, 'الفصل المؤرشف المراد استرجاعه', restoreSelector), restorePreview, restoreBox) : null,
        archivedTerms.some(t => !t.archiveId) ? h('ul', {class: 'wisaa-muted'}, archivedTerms.filter(t => !t.archiveId).map(t => h('li', {}, t.yearId + ' — ' + t.termLabel + ': ' + (t.restoreUnavailableReason === 'changed_since_archive' ? 'تغيّرت سجلات الفصل بعد الأرشفة؛ توقف الاسترجاع التلقائي لحماية التغييرات الجديدة.' : 'لا توجد لقطة للحالات السابقة تتيح استرجاع هذا الأرشيف تلقائيًا.')))) : null) : null);
    await loadEntities();
  }
  async function loadSchoolLifecycle(notice = null) {
    const out = $('school-lifecycle-out');
    if (!out) return;
    const noticeBox = typeof notice === 'string' && notice ? alertBox(notice, 'ok') : null;
    const r = await api('/api/wisaa/school/lifecycle');
    if (!r.ok) {
      if ($('school-cockpit-mode-badge')) $('school-cockpit-mode-badge').textContent = 'تعذر تحديث سجلات المدرسة';
      if ($('school-kpi-grid')) $('school-kpi-grid').dataset.sourceState = 'error';
      if ($('school-tamayoz-export-btn')) $('school-tamayoz-export-btn').disabled = true;
      return show(out, noticeBox, h('p', {class: 'wisaa-muted'}, r.data?.messageAr || 'هذه اللوحة متاحة لمدير المدرسة داخل مساحة مدرسية نشطة فقط.'));
    }
    const d = r.data;
    hydrateSchoolExecutiveCockpit(d);
    const termManager = h('section', {class: 'wisaa-subcard wisaa-mt', id: 'school-academic-term-manager'});
    const handSel = h('select', {class: 'wisaa-input', 'aria-label': 'المعلم المستلم للإدارة'},
      ...(d.members || []).filter(m => m.active && m.role === 'teacher').map((m, idx) => h('option', {value: m.teacherId}, m.name || ('معلم نشط #' + arNum(idx + 1)))));
    const handReason = h('input', {class: 'wisaa-input', placeholder: 'سبب تسليم الإدارة (5 أحرف على الأقل)'});
    const scMsg = h('div', {'aria-live': 'polite'});
    show(out,
      noticeBox,
      h('p', {}, 'الأرشيف المحفوظ في المدرسة: تقارير ' + arNum(d.counts.reports) + ' · اختبارات ' + arNum(d.counts.assessments) + ' · خطط ' + arNum(d.counts.plans)),
      h('h3', {}, 'أعضاء المدرسة'),
      h('ul', {}, (d.members || []).map((m, idx) => h('li', {}, (m.name || ('عضو #' + arNum(idx + 1))) + ' — [' + (m.role === 'director' ? 'مدير' : 'معلم') + ' · ' + (m.active ? 'نشط' : 'موقوف') + '] ',
        m.active && m.role === 'teacher' ? h('button', {type: 'button', class: 'wisaa-link-btn', onclick: async e => {
          const ok = await uiConfirm('إلغاء عضوية هذا المعلم فورًا من مساحة المدرسة؟', {title: 'إلغاء العضوية'});
          if (!ok) return;
          const btn = e.currentTarget; busy(btn, true);
          let rv;
          try { rv = await api('/api/wisaa/school/members/' + encodeURIComponent(m.teacherId) + '/revoke', {method: 'POST', body: {reason: 'إلغاء عضوية بقرار مدير المدرسة'}}); } finally { busy(btn, false); }
          if (!rv.ok) return show(scMsg, fail(rv));
          loadSchoolLifecycle(rv.data?.noteAr || 'أُلغيت عضوية المعلم فورًا من مساحة المدرسة.');
        }}, 'إلغاء العضوية') : null))),
      termManager,
      handSel.options.length ? h('div', {class: 'wisaa-form-grid wisaa-mt'},
        h('label', {}, 'تسليم إدارة المدرسة إلى', handSel),
        h('label', {}, 'سبب التسليم', handReason),
        h('div', {class: 'wisaa-actions-row'}, h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: async e => {
          const ok = await uiConfirm('تأكيد نقل صلاحية مدير المدرسة؟ ستتحول عضويتك إلى معلم فورًا.', {title: 'تسليم إدارة المدرسة'});
          if (!ok) return;
          const btn = e.currentTarget;
          busy(btn, true);
          let ho;
          try { ho = await api('/api/wisaa/school/handover', {method: 'POST', body: {targetTeacherId: handSel.value, reason: handReason.value}}); } finally { busy(btn, false); }
          if (!ho.ok) return show(scMsg, fail(ho));
          accountReady = loadAccount();
          await accountReady;
          loadSchoolLifecycle(ho.data.noteAr);
        }}, 'نقل صلاحية المدير'))) : null,
      scMsg,
      d.events?.length ? h('details', {class: 'wisaa-details wisaa-mt'}, h('summary', {}, 'سجل أحداث المدرسة (' + arNum(d.events.length) + ')'),
        h('ul', {}, d.events.map(ev => h('li', {}, (SCHOOL_EVENT_AR[ev.eventType] || ev.eventType) + (ev.termLabel ? ' — ' + ev.termLabel : '') + ' (' + new Date(ev.createdAt).toLocaleDateString('ar-SA') + ')')))) : null);
    await loadAcademicTermManager(termManager);
  }
  async function loadPlatformAdminPanel(targetId = null) {
    let out = targetId ? $(targetId) : $('wisaa-admin-overview-out');
    if (!me?.admin) {
      if (out) show(out, h('p', {class: 'wisaa-muted'}, 'هذه اللوحة مخصّصة لمشرف المنصة المسجّل في إعدادات البيئة فقط.'));
      return;
    }
    if (!out) {
      const host = $('school-lifecycle-out')?.closest('section') || document.querySelector('main');
      if (!host) return;
      let panel = $('wisaa-admin-overview-sec');
      if (!panel) {
        panel = h('section', {class: 'wisaa-card wisaa-mt', id: 'wisaa-admin-overview-sec'},
          h('h2', {}, 'لوحة إشراف المنصة ومراجعة محتوى المجتمع'),
          h('div', {id: 'wisaa-admin-overview-out', 'aria-live': 'polite'}));
        host.parentElement?.insertBefore(panel, host.nextSibling);
      }
      out = $('wisaa-admin-overview-out');
    }
    const r = await api('/api/wisaa/admin/overview');
    if (!r.ok) return show(out, fail(r));
    const d = r.data;
    const c = d.counts || {};
    const qLib = d.moderationQueue?.libraryItems || [];
    const qForms = d.moderationQueue?.formsTemplates || [];
    const adminMsg = h('div', {'aria-live': 'polite'});
    show(out,
      h('p', {class: 'wisaa-muted'}, d.piiFreePolicyAr),
      adminMsg,
      h('div', {class: 'wisaa-table-wrap'}, h('table', {class: 'wisaa-table'}, h('tbody', {},
        h('tr', {}, h('th', {}, 'المدارس / الأعضاء النشطون'), h('td', {}, arNum(c.schoolsCount) + ' / ' + arNum(c.activeMembersCount)), h('th', {}, 'مكتبة المجتمع (معلّق / مبلّغ / منشور)'), h('td', {}, arNum(c.communityLibraryPending) + ' / ' + arNum(c.communityLibraryFlagged) + ' / ' + arNum(c.communityLibraryPublished))),
        h('tr', {}, h('th', {}, 'قوالب Forms (معلّق / منشور)'), h('td', {}, arNum(c.formsTemplatesPending) + ' / ' + arNum(c.formsTemplatesPublished)), h('th', {}, 'بلاغات الكتالوج المفتوحة / تحكيم بشري معتمد'), h('td', {}, arNum(c.catalogReportsOpen) + ' / ' + arNum(c.reviewItemsApproved)))))),
      qLib.length ? h('div', {class: 'wisaa-stack wisaa-mt'}, h('strong', {}, 'موارد مكتبة المجتمع بانتظار المراجعة:'), ...qLib.map(it => {
        const panel=h('div',{'aria-live':'polite'});
        const contentCheck=h('input',{type:'checkbox'}),keyCheck=h('input',{type:'checkbox'}),notes=h('textarea',{class:'wisaa-textarea',rows:'2'});
        let reviewedVersion=null;
        const reviewBtn=h('button',{type:'button',class:'wisaa-btn wisaa-btn-secondary',onclick:async()=>{
          const rr=await api('/api/wisaa/library/'+encodeURIComponent(it.id));if(!rr.ok)return show(panel,fail(rr));
          const item=rr.data.item,p=item.payload?.provenance||{},qs=rr.data.authoring?.questions||[];reviewedVersion=item.version;
          contentCheck.checked=false;keyCheck.checked=false;
          show(panel,h('p',{},'المصدر: '+(p.sourceName||'غير مسجل')+' — صاحب الحق: '+(p.ownerName||'غير مسجل')),
            h('p',{},'حالة الإذن: '+(p.licenseStatus||'unknown')+' — '+(p.permissionEvidence||p.licenseName||'')),
            p.sourceUrl?h('a',{href:p.sourceUrl,target:'_blank',rel:'noopener noreferrer'},'فتح مرجع المصدر'):null,
            h('p',{},'النسخة المعروضة: '+item.version+' · '+qs.length+' سؤالًا'),
            libraryDocxButton(it.id,'تنزيل المحتوى والمفاتيح للمراجعة','key'),
            h('details',{class:'wisaa-details'},h('summary',{},'قراءة جميع الأسئلة'),h('ol',{},qs.map(q=>h('li',{},q.stem)))),
            h('label',{class:'wisaa-checkbox-row'},contentCheck,' راجعت المصدر والمحتوى والنطاق الدراسي لهذا الإصدار.'),
            h('label',{class:'wisaa-checkbox-row'},keyCheck,' تحققت من مفاتيح الإجابة وسلّم التصحيح.'),h('label',{},'ملاحظات المراجعة',notes));
        }},'فتح ملف المراجعة');
        const approve=h('button',{type:'button',class:'wisaa-btn wisaa-btn-primary',onclick:async e=>{
          if(!reviewedVersion||!contentCheck.checked||!keyCheck.checked)return show(adminMsg,alertBox('افتح المورد وراجع المصدر والمحتوى والمفاتيح ثم سجّل الإقرارين.','warn'));
          const btn=e.currentTarget;busy(btn,true);let mr;
          try{mr=await api('/api/wisaa/library/'+encodeURIComponent(it.id)+'/publish',{method:'POST',body:{visibility:'community',reviewStatus:'published',review:{version:reviewedVersion,contentReviewed:true,answerKeysChecked:true,notes:notes.value}}});}finally{busy(btn,false);}
          if(!mr.ok)return show(adminMsg,fail(mr));uiToast('سُجّل قرار المراجعة ونُشر هذا الإصدار.','ok');loadPlatformAdminPanel(targetId);
        }},'اعتماد الإصدار ونشره');
        return h('div',{class:'wisaa-subcard'},h('strong',{},it.title),' ',h('span',{class:'wisaa-badge wisaa-badge--amber'},REVIEW_STATUS_AR[it.reviewStatus]||it.reviewStatus),h('div',{class:'wisaa-actions-row'},reviewBtn,approve),panel);
      })) : h('p', {class: 'wisaa-muted wisaa-mt'}, 'لا توجد موارد مكتبة معلّقة حاليًا.'),
      qForms.length ? h('div', {class: 'wisaa-stack wisaa-mt'}, h('strong', {}, 'قوالب Forms المجتمعية بانتظار المراجعة:'), ...qForms.map(ft =>
        h('div', {class: 'wisaa-subcard'},
          h('strong', {}, ft.title), ' ', h('span', {class: 'wisaa-badge wisaa-badge--amber'}, REVIEW_STATUS_AR[ft.reviewStatus] || ft.reviewStatus),
          h('div', {class: 'wisaa-actions-row wisaa-mt'},
            h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-primary', onclick: async e => {
              const btn = e.currentTarget; busy(btn, true);
              let fr;
              try { fr = await api('/api/wisaa/forms/templates/' + encodeURIComponent(ft.id) + '/review', {method: 'POST', body: {reviewStatus: 'published'}}); } finally { busy(btn, false); }
              if (!fr.ok) return show(adminMsg, fail(fr));
              uiToast('تم اعتماد ونشر قالب Forms للمجتمع.', 'ok');
              loadPlatformAdminPanel(targetId);
            }}, 'اعتماد ونشر القالب'))))) : null);
  }
  if (page === 'school') {
    const kpiDelta = $('school-kpi-delta');
    if (kpiDelta && !kpiDelta.querySelector('bdi')) {
      const m = /^([+\-−]?[0-9٠-٩.,٫]+)\s*(.*)$/.exec((kpiDelta.textContent || '').trim());
      if (m) show(kpiDelta, bdiCode(m[1], 'w-ltr-iso'), m[2] ? (' ' + m[2]) : '');
    }
    $('school-lifecycle-load-btn')?.addEventListener('click', () => loadSchoolLifecycle());
    $('school-tamayoz-export-btn')?.addEventListener('click', async e => {
      const btn = e.currentTarget;
      busy(btn, true);
      show('school-tamayoz-msg', h('p', {class: 'wisaa-muted'}, 'جارٍ تجميع شواهد «تميز» وبناء ملف Word…'));
      let r;
      try {
        r = await api('/api/wisaa/school/tamayoz-export', {method: 'POST', body: {}, raw: true});
      } finally {
        busy(btn, false);
      }
      if (!r.ok) {
        const extra = r.status === 401
          ? h('a', {href: loginHref(), class: 'wisaa-btn wisaa-btn-secondary wisaa-mt'}, 'سجّل الدخول كمدير أو معلم مدرسة')
          : (r.status === 403 && me?.memberships?.length
            ? h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary wisaa-mt', onclick: () => { try { localStorage.setItem(scopeKey, me.memberships[0].schoolId); } catch {} location.reload(); }}, 'التبديل إلى مساحة: ' + SCHOOL_LABEL(me.memberships[0]))
            : null);
        return show('school-tamayoz-msg', fail(r), extra);
      }
      download(r.blob, 'wisaa-tamayoz-evidence.docx');
      uiToast('تم تصدير حزمة شواهد «تميز» بصيغة Word بنجاح.', 'ok');
      show('school-tamayoz-msg', alertBox('تم تنزيل ملف حزمة شواهد التقويم الذاتي «تميز» (wisaa-tamayoz-evidence.docx) بنجاح.', 'ok'));
    });
    accountReady.then(() => { if (me?.schoolId) loadSchoolLifecycle(); });
  }
  if (page === 'admin') {
    $('admin-overview-btn')?.addEventListener('click', () => loadPlatformAdminPanel('admin-overview-out'));
    $('admin-mod-btn')?.addEventListener('click', () => loadPlatformAdminPanel('admin-overview-out'));
    accountReady.then(() => { if (me?.admin) loadPlatformAdminPanel('admin-overview-out'); });
  }

  // ---------- teacher tools & community library ----------
  if (page === 'tools') {
    function openLibraryEditorAnchor() {
      if (location.hash !== '#lib-card') return;
      const card=$('lib-card'),tabs=card?.closest('[data-ws-tabs="teacher-tools"]');
      if (!card || !tabs) return;
      if (typeof window.WisaaActivateTab === 'function') window.WisaaActivateTab('records');
      else {
        tabs.querySelectorAll('.ws-tab-btn[data-tab-target]').forEach(button=>{
          const active=button.dataset.tabTarget==='records';
          button.classList.toggle('is-active',active);button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1;
        });
        tabs.querySelectorAll('.ws-tab-panel[data-tab-id]').forEach(panel=>{
          const active=panel.dataset.tabId==='records';
          panel.classList.toggle('is-active',active);panel.hidden=!active;panel.setAttribute('aria-hidden',String(!active));
        });
      }
      const heading=card.querySelector('h2');
      if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}
      card.scrollIntoView({block:'start',behavior:'auto'});
    }
    const queueLibraryEditorAnchor=()=>requestAnimationFrame(openLibraryEditorAnchor);
    window.addEventListener('hashchange',queueLibraryEditorAnchor);
    document.addEventListener('click',event=>{
      if(event.button!==0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)return;
      const link=event.target.closest?.('a[href]');if(!link || link.target==='_blank')return;
      const target=new URL(link.href,location.href);
      if(target.origin===location.origin && target.pathname===location.pathname && target.hash==='#lib-card')queueLibraryEditorAnchor();
    });
    if(document.readyState==='complete')queueLibraryEditorAnchor();
    else document.addEventListener('DOMContentLoaded',queueLibraryEditorAnchor,{once:true});
    if ($('tr-date') && !$('tr-date').value) $('tr-date').value = new Date().toISOString().slice(0, 10);
    async function loadRecords() {
      const r = await api('/api/wisaa/teacher/records');
      if (!r.ok) return show('tr-out', fail(r), r.status === 401 ? h('a', {href: loginHref()}, 'دخول المعلم') : null);
      const list = r.data.records || [];
      if ($('tr-portfolio-docx') && me?.schoolId) $('tr-portfolio-docx').setAttribute('href', '/api/wisaa/teacher/portfolio.docx?school=' + encodeURIComponent(me.schoolId));
      show('tr-out', list.length ? h('ul', {}, list.map(rec => h('li', {'data-record-type': rec.recordType}, '[' + (RECORD_TYPE_AR[rec.recordType] || rec.recordType) + '] ' + rec.title + (rec.occurredOn ? ' (' + rec.occurredOn + ')' : ''), rec.recordType === 'performance_evidence' ? h('a', {class: 'wisaa-link-btn', href: '/api/wisaa/teacher/portfolio.docx?recordId=' + encodeURIComponent(rec.id) + (me?.schoolId ? '&school=' + encodeURIComponent(me.schoolId) : '')}, ' — Word') : null))) : h('p', {class: 'wisaa-muted'}, 'لا توجد سجلات محفوظة بعد.'));
    }
    $('tr-save-btn')?.addEventListener('click', async e => {
      const recType = $('tr-type').value;
      const desc = valOrSample('tr-desc').trim();
      const occurredOn = $('tr-date').value || new Date(Date.now() + 10800000).toISOString().slice(0, 10);
      const qrUrl = $('tr-qr').value.trim() || undefined;
      const incidentId = $('tr-incident-id')?.value.trim() || undefined;
      const STATE_MAP = {'حاضر': 'present', 'غائب': 'absent', 'متأخر': 'late', 'بعذر': 'excused', present: 'present', absent: 'absent', late: 'late', excused: 'excused'};
      let payload;
      if (recType === 'performance_evidence') {
        payload = {description: desc, impactNote: desc, element: 'شاهد مهني'};
      } else if (recType === 'attendance') {
        const entries = ($('tr-attendance-lines')?.value || '').split(/\r?\n/).map(l => l.split(/[|،,]/).map(s => s.trim())).filter(p => p[0] && STATE_MAP[p[1]]).map(([studentRef, st]) => ({studentRef, state: STATE_MAP[st]}));
        if (!entries.length) return show('tr-out', alertBox('أدخل طالبًا واحدًا على الأقل مع حالته الصريحة (مثال: أحمد علي | حاضر)؛ لا تُنشأ سجلات حضور افتراضية.'));
        payload = {entries, notes: desc};
      } else if (recType === 'behavior_referral') {
        payload = {incidentId, reason: desc, description: desc};
      } else {
        payload = {description: desc, facts: desc, notes: desc, objective: desc};
      }
      const body = {recordType: recType, title: valOrSample('tr-title'), className: valOrSample('tr-class'), occurredOn, qrUrl, incidentId, payload};
      const btn = e.currentTarget;
      busy(btn, true);
      let r;
      try {
        r = await api('/api/wisaa/teacher/records', {method: 'POST', body});
      } finally {
        busy(btn, false);
      }
      if (!r.ok) {
        const offlineBtn = r.status === 0 && me ? h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', onclick: () => { enqueueOffline('teacher_record', body); show('tr-out', alertBox('حُفظ السجل محليًا على الجهاز للمزامنة لاحقًا.', 'ok')); }}, 'احفظ محليًا') : null;
        return show('tr-out', fail(r), offlineBtn);
      }
      await loadRecords();
    });
    $('tr-list-btn')?.addEventListener('click', loadRecords);

    let libListSeq = 0, libSearchTimer = null, libLoadedItems = [], libLoadedQuery = '';
    let libEditing = null, libBasePayload = {}, libChildren = [], libEditorSeq = 0, libEditorPhase = 'ready';
    function libraryDocxButton(id,label,mode='student') {
      const status=h('span',{class:'wisaa-muted',role:'status'}),reviewPanel=h('div',{'aria-live':'polite'});
      const button=h('button',{type:'button',class:'wisaa-btn wisaa-btn-secondary',onclick:async()=>{
        busy(button,true);status.textContent='';show(reviewPanel);
        try{const response=await api('/api/wisaa/library/'+encodeURIComponent(id)+'/export.docx'+(mode==='key'?'?mode=key':''),{raw:true});
          if(response.ok)download(response.blob,'wisaa-library-'+id+(mode==='key'?'-key.docx':'-student.docx'));
          else {
            status.textContent=response.data?.messageAr || response.data?.error?.message || 'تعذر تنزيل المورد في نطاق الحساب الحالي.';
            if(['source_content_review_required','source_review_required'].includes(response.data?.error)){
              const identity=libraryEditorIdentity(),opened=await api('/api/wisaa/library/'+encodeURIComponent(id));
              if(!opened.ok)return show(reviewPanel,fail(opened));
              if(identity!==libraryEditorIdentity())return show(reviewPanel,alertBox('تغيّر الحساب؛ افتح المورد من جديد للمراجعة.'));
              const item=opened.data.item,content=h('input',{type:'checkbox'}),keys=h('input',{type:'checkbox'});
              const approve=h('button',{type:'button',class:'wisaa-btn wisaa-btn-primary',disabled:true,onclick:async()=>{
                if(!content.checked||!keys.checked||identity!==libraryEditorIdentity())return;
                busy(approve,true);
                try{const result=await api('/api/wisaa/library/'+encodeURIComponent(id)+'/export.docx',{method:'POST',raw:true,body:{mode,review:{version:item.version,contentReviewed:true,answerKeysChecked:true}}});
                  if(result.ok){download(result.blob,'wisaa-library-'+id+(mode==='key'?'-key.docx':'-student.docx'));show(reviewPanel);status.textContent='سُجلت مراجعتك للإصدار '+item.version+' ونُزّل الملف.';}
                  else{status.textContent=result.data?.messageAr||'تعذر اعتماد الإصدار وتنزيله؛ افتح النسخة الحالية مجددًا.';content.checked=false;keys.checked=false;}
                }finally{busy(approve,false);approve.disabled=!content.checked||!keys.checked;}
              }},'تسجيل المراجعة وتنزيل Word');
              const enable=()=>{approve.disabled=!content.checked||!keys.checked;};content.addEventListener('change',enable);keys.addEventListener('change',enable);
              show(reviewPanel,h('p',{},'مراجعة «'+item.title+'» — الإصدار '+item.version+'. إثبات الاقتباس يحدد موضعه في المصدر، وتبقى صحة الإجابة مسؤولية المراجعة.'),
                h('details',{class:'wisaa-details'},h('summary',{},'عرض الأسئلة والمفاتيح وإحالات المصادر'),h('pre',{},JSON.stringify(opened.data.authoring?.questions||[],null,2))),
                h('label',{class:'wisaa-checkbox-row'},content,' راجعت محتوى الأسئلة وإحالاتها ونطاقها الدراسي لهذا الإصدار.'),
                h('label',{class:'wisaa-checkbox-row'},keys,' تحققت من صحة مفاتيح الإجابة وسلّم التصحيح لهذا الإصدار.'),approve);
            }
          }
        }finally{busy(button,false);}
      }},label);
      return h('div',{},button,status,reviewPanel);
    }
    function libraryBundleDownloadButton(path,label,filename) {
      const status=h('span',{class:'wisaa-muted',role:'status'}),button=h('button',{type:'button',class:'wisaa-btn wisaa-btn-secondary',onclick:async()=>{
        busy(button,true);try{const r=await api(path,{raw:true});if(r.ok)download(r.blob,filename);else status.textContent=r.data?.messageAr||'تعذّر تنزيل النسخة في نطاق الحساب الحالي.';}finally{busy(button,false);}
      }},label);return h('span',{},button,status);
    }
    const libClone = value => JSON.parse(JSON.stringify(value ?? {}));
    const libValue = id => $(id)?.value?.trim() || '';
    function libQuestionCount(value) {
      if (!value || typeof value !== 'object') return 0;
      if (Array.isArray(value)) return value.reduce((n,v)=>n+libQuestionCount(v),0);
      if (typeof (value.stem ?? value.q) === 'string') return 1;
      return ['questions','items','children','sections','resources','payload','forms'].reduce((n,k)=>n+libQuestionCount(value[k]),0);
    }
    function renderLibraryComponents() {
      const host=$('lib-components'); if(!host)return;
      show(host,libChildren.length ? libChildren.map((child,index)=>{
        const move=delta=>{const target=index+delta;if(target<0||target>=libChildren.length)return;[libChildren[index],libChildren[target]]=[libChildren[target],libChildren[index]];renderLibraryComponents();host.querySelector('[data-lib-child-index="'+target+'"] button')?.focus();};
        return h('div',{class:'wisaa-subcard','data-lib-child-index':String(index)},h('strong',{},(index+1)+'. '+(child.title||child.stem||child.q||'مورد')),
          h('p',{class:'wisaa-muted'},libQuestionCount(child)+' سؤالًا · إصدار المصدر '+(child.sourceVersion||child.version||1)),
          h('div',{class:'wisaa-actions-row'},h('button',{type:'button',class:'wisaa-link-btn',disabled:index===0,onclick:()=>move(-1),'aria-label':'نقل '+(child.title||'المورد')+' لأعلى'},'لأعلى'),
            h('button',{type:'button',class:'wisaa-link-btn',disabled:index===libChildren.length-1,onclick:()=>move(1),'aria-label':'نقل '+(child.title||'المورد')+' لأسفل'},'لأسفل'),
            h('button',{type:'button',class:'wisaa-link-btn',onclick:()=>{libChildren.splice(index,1);renderLibraryComponents();$('lib-kind')?.focus();},'aria-label':'حذف '+(child.title||'المورد')+' من التجميعة'},'إزالة')));
      }) : h('p',{class:'wisaa-muted'},'لم تضف موارد بعد. اختر موارد من المكتبة أدناه.'));
    }
    function setLibraryEditorPhase(phase,message='') {
      libEditorPhase=phase;
      const button=$('lib-create-btn'),pending=phase==='loading'||phase==='saving';
      if(button){button.disabled=phase!=='ready';button.setAttribute('aria-busy',pending?'true':'false');button.textContent=phase==='loading'?'جارٍ تحميل المورد…':phase==='saving'?'جارٍ حفظ الإصدار…':phase==='failed'?'تعذّر فتح المورد':libEditing?'حفظ إصدار جديد':'حفظ في مكتبتي';}
      if($('lib-editor-status'))$('lib-editor-status').textContent=message || (libEditing?'تعديل «'+libEditing.title+'» — الإصدار '+libEditing.version+'؛ الحفظ ينشئ إصدارًا جديدًا.':'مورد جديد — مسودة خاصة');
      $('lib-card')?.setAttribute('aria-busy',pending?'true':'false');
    }
    function libraryEditorIdentity() { return String(me?.teacherId||'')+'|'+String(me?.scopeId||'')+'|'+selectedSchool(); }
    function invalidateLibraryEditorIdentity() {
      setLibraryEditor();setLibraryEditorPhase('failed','تغيّر الحساب أو نطاق المدرسة؛ أعد فتح المورد في النطاق الحالي قبل الحفظ.');
      show('lib-editor-message',alertBox('تغيّر الحساب أو نطاق المدرسة؛ أعد فتح المورد في النطاق الحالي قبل الحفظ.','warn'));
    }
    if ($('lib-license') && !$('lib-permission-scope')) {
      const scopeSel = h('select', {id: 'lib-permission-scope', class: 'wisaa-input'},
        h('option', {value: ''}, 'حسب نوع المصدر (افتراضي آمن)'),
        h('option', {value: 'view_only'}, 'عرض وإحالة فقط (view_only)'),
        h('option', {value: 'copy_only'}, 'نسخ دون تعديل (copy_only)'),
        h('option', {value: 'copy_and_adapt'}, 'نسخ وتعديل (copy_and_adapt)'),
        h('option', {value: 'distribute'}, 'توزيع ومشاركة كاملة (distribute)'));
      $('lib-license').closest?.('label')?.after?.(h('label', {}, 'نطاق الإذن والحقوق (T05)', scopeSel));
    }
    function setLibraryEditor(item=null) {
      ++libEditorSeq;libEditing=item;libBasePayload=libClone(item?.payload || {});
      // Both persisted collection shapes are editable. Normalize items into the
      // ordered children editor without retaining a duplicate hidden copy.
      libChildren=libClone([...(Array.isArray(libBasePayload.items)?libBasePayload.items:[]),...(Array.isArray(libBasePayload.children)?libBasePayload.children:[])]);
      if(Array.isArray(libBasePayload.items))delete libBasePayload.items;
      const p=item?.payload?.provenance || {};
      const values={'lib-title':item?.title || '','lib-summary-text':item?.payload?.summaryText || '', 'lib-kind':item?.payload?.resourceType==='summary'?'summary':item?.kind || 'form','lib-subject':item?.subject || '', 'lib-grade':item?.grade || '',
        'lib-desc':item?.payload?.description || '', 'lib-exam-type':item?.payload?.examType || 'other','lib-questions-json':JSON.stringify(item?.payload?.questions || [],null,2),
        'lib-license':p.licenseStatus || 'unknown','lib-permission-scope':p.permissionScope || '','lib-source-name':p.sourceName || '', 'lib-source-owner':p.ownerName || '', 'lib-source-url':p.sourceUrl || '',
        'lib-source-edition':p.edition || '', 'lib-license-name':p.licenseName || '', 'lib-permission-evidence':p.permissionEvidence || '', 'lib-change-reason':''};
      for(const [id,value]of Object.entries(values))if($(id))$(id).value=value;
      if($('lib-permission-declaration'))$('lib-permission-declaration').checked=p.declarationAccepted === true; if($('lib-summary-wrap')) $('lib-summary-wrap').hidden=values['lib-kind']!=='summary';
      setLibraryEditorPhase('ready');
      renderLibraryComponents();
    }
    function readLibraryEditor() {
      if(libEditorPhase!=='ready')throw new Error(libEditorPhase==='loading'?'انتظر اكتمال تحميل المورد قبل الحفظ.':libEditorPhase==='saving'?'انتظر اكتمال الحفظ الحالي.':'تعذّر فتح المورد؛ أعد فتحه أو اختر «مورد جديد» قبل الحفظ.');
      const questionInput=$('lib-questions-json');
      questionInput?.setAttribute('aria-invalid','false');
      const rejectQuestion=(path,field,message)=>{
        questionInput?.setAttribute('aria-invalid','true');questionInput?.focus();
        throw new Error(path+' — الحقل «'+field+'»: '+message+' بقي النص المدخل كما هو لتصحيحه، ولم يُرسل طلب حفظ.');
      };
      let questions;try{questions=JSON.parse(libValue('lib-questions-json') || '[]');}catch{rejectQuestion('قائمة الأسئلة','JSON','الصيغة غير صحيحة؛ راجع الأقواس وعلامات الاقتباس.');}
      if(!Array.isArray(questions))rejectQuestion('قائمة الأسئلة','questions','استخدم قائمة JSON من الأسئلة كما في المثال.');
      // This is the direct JSON editor boundary, not a migration of old server
      // drafts. Inspect the parsed copy without renaming fields or changing UI.
      const has=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);
      const checkQuestion=(question,path,depth=0)=>{
        if(!question||typeof question!=='object'||Array.isArray(question))rejectQuestion(path,'question','يجب أن يكون السؤال كائنًا يحوي type وstem وanswerKey.');
        if(depth>16)rejectQuestion(path,'subQuestions','تجاوز تداخل الفقرات الحد المسموح؛ افتح السؤال في محرر الإنشاء.');
        if(has(question,'text'))rejectQuestion(path,'text','هذا الحقل غير معتمد لنص السؤال؛ استخدم stem بعد مراجعة النص.');
        if(has(question,'key'))rejectQuestion(path,'key','هذا الحقل غير معتمد للمفتاح؛ استخدم answerKey بعد مراجعة الإجابة.');
        if(typeof(question.stem??question.q)!=='string'||!String(question.stem??question.q).trim())rejectQuestion(path,'stem','أضف نص السؤال. يدعم استيراد المكتبة أيضًا الاسم السابق q.');
        if(!['essay','guided_writing','rewrite','letter_tracing'].includes(question.type)&&(question.answerKey==null||question.answerKey===''))rejectQuestion(path,'answerKey','أضف مفتاح الإجابة الموافق لنوع السؤال.');
        if(question.rubric!=null){
          if(!Array.isArray(question.rubric))rejectQuestion(path,'rubric','استخدم قائمة معايير، لكل معيار criterion وmax.');
          question.rubric.forEach((row,index)=>{
            const field='rubric['+index+']';
            if(typeof row==='string'){
              if(!row.trim())rejectQuestion(path,field,'اكتب نص المعيار أو احذف العنصر الفارغ.');
              return;
            }
            if(!row||typeof row!=='object'||Array.isArray(row))rejectQuestion(path,field,'اكتب معيارًا يحوي criterion وmax كما في المثال.');
            if(has(row,'label'))rejectQuestion(path,field+'.label','label غير معتمد لاسم معيار التصحيح؛ استخدم criterion أو name بعد المراجعة.');
            if(has(row,'score'))rejectQuestion(path,field+'.score','هذا الاسم محجوز لنتائج الطلاب ويُحذف من محتوى المكتبة؛ انقل درجة المعيار صراحةً إلى max بعد مراجعتها.');
            if(!String(row.criterion??row.name??row.title??row.descriptor??'').trim())rejectQuestion(path,field+'.criterion','أضف اسم المعيار في criterion أو name.');
            // Preserve supported stored weights without renaming. The score
            // alias is explicitly blocked above because storage strips it.
            const weightField=row.max!=null?'max':row.points!=null?'points':'max';
            const max=Number(String(row.max??row.points??'').replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-1632)).replace(/[۰-۹]/g,d=>String(d.charCodeAt(0)-1776)).replace(/٫/g,'.'));
            if(!Number.isFinite(max)||max<=0||max>1000)rejectQuestion(path,field+'.'+weightField,'أضف درجة موجبة للمعيار لا تتجاوز ١٠٠٠.');
          });
        }
        if(question.subQuestions!=null){
          if(!Array.isArray(question.subQuestions))rejectQuestion(path,'subQuestions','استخدم قائمة لفقرات السؤال.');
          question.subQuestions.forEach((child,index)=>checkQuestion(child,path+' / الفقرة '+(index+1),depth+1));
        }
      };
      questions.forEach((question,index)=>checkQuestion(question,'السؤال '+(index+1)));
      const licenseStatus = libValue('lib-license') || 'unknown';
      const explicitScope = libValue('lib-permission-scope') || libBasePayload.provenance?.permissionScope || '';
      const resolvedScope = explicitScope || (licenseStatus === 'original' ? 'copy_and_adapt' : 'view_only');
      const provenance={...(libBasePayload.provenance || {}),licenseStatus,sourceName:libValue('lib-source-name'),ownerName:libValue('lib-source-owner'),sourceUrl:libValue('lib-source-url'),edition:libValue('lib-source-edition'),licenseName:libValue('lib-license-name'),permissionEvidence:libValue('lib-permission-evidence'),permissionScope:resolvedScope,declarationAccepted:Boolean($('lib-permission-declaration')?.checked)};
      const emptySource=!libBasePayload.provenance && provenance.licenseStatus==='unknown' && !provenance.declarationAccepted &&
        ![provenance.sourceName,provenance.ownerName,provenance.sourceUrl,provenance.edition,provenance.licenseName,provenance.permissionEvidence].some(Boolean);
      const payload={...libClone(libBasePayload),description:libValue('lib-desc'),examType:libValue('lib-exam-type')||'other',questions,children:libClone(libChildren),...(emptySource?{}:{provenance})};
      delete payload.review; if(libValue('lib-kind')==='summary'){payload.resourceType='summary';payload.summaryText=libValue('lib-summary-text');}else if(payload.resourceType==='summary'){delete payload.resourceType;delete payload.summaryText;}
      return {title:libValue('lib-title'),kind:libValue('lib-kind')==='summary'?'lesson':libValue('lib-kind'),subject:libValue('lib-subject'),grade:libValue('lib-grade'),payload,...(emptySource?{}:{provenance}),
        ...(libEditing?{expectedVersion:libEditing.version,changeReason:libValue('lib-change-reason')}:{} )};
    }
    async function editLibraryItem(id) {
      if(libEditorPhase==='saving')return show('lib-editor-message',alertBox('انتظر اكتمال حفظ المورد الحالي قبل فتح مورد آخر.','warn'));
      setLibraryEditor();const seq=libEditorSeq,identity=libraryEditorIdentity();
      setLibraryEditorPhase('loading','جارٍ تحميل المورد المحدد؛ الحفظ متوقف حتى يكتمل فتحه.');
      show('lib-editor-message',h('p',{class:'wisaa-muted',role:'status'},'جارٍ تحميل المورد المحدد…'));
      try {
        const response=await api('/api/wisaa/library/'+encodeURIComponent(id)+'?purpose=edit');
        if(seq!==libEditorSeq)return;
        if(identity!==libraryEditorIdentity())return invalidateLibraryEditorIdentity();
        if(!response.ok){setLibraryEditorPhase('failed','تعذّر تحميل المورد؛ أعد اختياره أو اختر «مورد جديد».');return show('lib-editor-message',fail(response));}
        if(response.data?.item?.id!==id)throw new Error('لم يصل المورد المحدد؛ أعد فتحه قبل الحفظ.');
        setLibraryEditor(response.data.item);show('lib-editor-message');$('lib-title')?.focus();
        $('lib-card')?.scrollIntoView({block:'start',behavior:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
      } catch(error) {
        if(seq!==libEditorSeq)return;
        setLibraryEditorPhase('failed','تعذّر تحميل المورد؛ أعد اختياره أو اختر «مورد جديد».');
        show('lib-editor-message',alertBox(error.message||'تعذّر فتح المورد؛ لم يتغير أي إصدار.','warn'));
      }
    }
    window.addEventListener('wisaa:identity-cleared',invalidateLibraryEditorIdentity);
    window.addEventListener('storage',event=>{if(event.key===null||event.key===scopeKey||event.key==='wisaa_identity_epoch_v2')invalidateLibraryEditorIdentity();});
    $('lib-new-btn')?.addEventListener('click',()=>{if(libEditorPhase==='saving')return show('lib-editor-message',alertBox('انتظر اكتمال الحفظ الحالي قبل إنشاء مورد جديد.','warn'));setLibraryEditor();show('lib-editor-message');$('lib-title')?.focus();});
    $('lib-content-file')?.addEventListener('change',async e=>{
      const file=e.currentTarget.files?.[0];if(!file)return;
      try{
        if(file.size>200000)throw new Error('ملف الأسئلة يتجاوز200كيلوبايت؛ قسّمه قبل إضافته.');
        const parsed=JSON.parse(await file.text()),qs=Array.isArray(parsed)?parsed:parsed.questions || parsed.payload?.questions;
        if(!Array.isArray(qs))throw new Error('الملف لا يحمل قائمة questions. افتح المورد المركب من المكتبة للحفاظ على أجزائه.');
        $('lib-questions-json').value=JSON.stringify(qs,null,2);show('lib-editor-message',alertBox('أضيفت '+qs.length+' أسئلة إلى المحرر؛ احفظ لإصدار النسخة.','ok'));
      }catch(error){show('lib-editor-message',alertBox(error.message,'warn'));}finally{e.currentTarget.value='';}
    });
    renderLibraryComponents();
    async function loadLibrary(noticeNode = null, cursor = '') {
      const seq = ++libListSeq;
      if($('lib-recipient-code'))$('lib-recipient-code').textContent=me?.teacherId?'معرّف استلام النسخ الخاصة بك  '+me.teacherId:'';
      const q = $('lib-search')?.value || '';
      const queryScope = String(me?.teacherId || '') + ':' + selectedSchool() + ':' + q;
      if (queryScope !== libLoadedQuery) cursor = '';
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (cursor) params.set('cursor', cursor);
      const r = await api('/api/wisaa/library' + (params.size ? '?' + params.toString() : ''));
      if (seq !== libListSeq) return;
      if (!r.ok) {
        if (cursor) return uiToast('تعذّر تحميل المزيد. حاول مرة أخرى.', 'error');
        return show('lib-out', fail(r), r.status === 401 ? h('a', {href: loginHref()}, 'دخول المعلم') : null);
      }
      libLoadedQuery = queryScope;
      const incoming = r.data.items || [];
      const unique = new Map((cursor ? libLoadedItems : []).map(item => [item.id,item]));
      incoming.forEach(item => unique.set(item.id,item));
      const list = libLoadedItems = [...unique.values()];
      const libMsg = h('div', {'aria-live': 'polite'}, noticeNode);
      const more = r.data.hasMore && r.data.nextCursor ? h('button', {type:'button', class:'wisaa-btn wisaa-btn-secondary'}, 'تحميل المزيد') : null;
      if (more) more.addEventListener('click', async () => { busy(more,true); try { await loadLibrary(null,r.data.nextCursor); } finally { busy(more,false); } });
      const libAct = (btn, req, okMsg, reload = true) => async () => {
        busy(btn, true);
        let res;
        try { res = await req(); } finally { busy(btn, false); }
        if (!res.ok) return show(libMsg, fail(res));
        const msg = typeof okMsg === 'function' ? okMsg(res) : okMsg;
        uiToast(msg, 'ok');
        if (reload) loadLibrary(alertBox(msg, 'ok'));
        else show(libMsg, alertBox(msg, 'ok'));
      };
      show('lib-out', libMsg, ...(list.length ? list.map(it => {
        const encId = encodeURIComponent(it.id);
        const own=it.ownerId===me?.teacherId && it.scopeId===me?.scopeId;
        const pubSchoolBtn = own && it.visibility === 'private' && me?.schoolId ? h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost'}, 'نشر للمدرسة') : null;
        if (pubSchoolBtn) pubSchoolBtn.addEventListener('click', libAct(pubSchoolBtn, () => api('/api/wisaa/library/' + encId + '/publish', {method: 'POST', body: {visibility: 'school'}}), 'تم نشر المورد لمساحة المدرسة.'));
        const pubCommBtn = own && it.visibility !== 'community' ? h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost'}, 'إرسال لمراجعة المجتمع') : null;
        if (pubCommBtn) pubCommBtn.addEventListener('click', libAct(pubCommBtn, () => api('/api/wisaa/library/' + encId + '/publish', {method: 'POST', body: {visibility: 'community',reviewStatus:'pending_review'}}), 'أُرسل المورد لمراجعة المصدر والمحتوى قبل ظهوره في المجتمع.'));
        const copyBtn = h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary'}, 'نسخة مستقلة');
        copyBtn.addEventListener('click', libAct(copyBtn, () => api('/api/wisaa/library/' + encId + '/copy', {method: 'POST', body: {}}), 'أُنشئت نسخة مستقلة في مساحتك دون المساس بالأصل.'));
        const diffBtn = it.sourceItemId ? h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost'}, 'مقارنة بالأصل') : null;
        if (diffBtn) diffBtn.addEventListener('click', libAct(diffBtn, () => api('/api/wisaa/library/' + encId + '/upstream-diff'), d => d.data.diffSummaryAr || 'لا توجد فروقات مسجلة.', false));
        const detail=h('div',{'aria-live':'polite'});
        const addBtn=h('button',{type:'button',class:'wisaa-btn wisaa-btn-ghost',onclick:()=>{
          if(libEditing?.id===it.id)return show(libMsg,alertBox('لا يمكن إضافة التجميعة إلى نفسها.','warn'));
          if(libChildren.some(c=>c.sourceItemId===it.id&&c.sourceVersion===it.version))return show(libMsg,alertBox('هذا الإصدار مضاف بالفعل.','warn'));
          libChildren.push({title:it.title,subject:it.subject,grade:it.grade,sourceItemId:it.id,sourceVersion:it.version,payload:libClone(it.payload)});
          if($('lib-kind'))$('lib-kind').value='collection';if($('lib-summary-wrap'))$('lib-summary-wrap').hidden=true;renderLibraryComponents();show(libMsg,alertBox('أضيف «'+it.title+'» إلى التجميعة. رتّبه ثم احفظ.','ok'));
        }},'أضف للتجميعة');
        const editBtn=own?h('button',{type:'button',class:'wisaa-btn wisaa-btn-secondary',onclick:()=>editLibraryItem(it.id)},'تعديل المحتوى'):null;
        const versionsBtn=own?h('button',{type:'button',class:'wisaa-btn wisaa-btn-ghost',onclick:async()=>{
          const r=await api('/api/wisaa/library/'+encId+'/versions');if(!r.ok)return show(detail,fail(r));
          show(detail,h('h4',{},'سجل الإصدارات'),h('ul',{},(r.data.versions||[]).map(v=>h('li',{},'الإصدار '+v.version+' — '+v.changeReason+' ',
            v.version!==r.data.currentVersion?h('button',{type:'button',class:'wisaa-link-btn',onclick:async()=>{
              const out=await api('/api/wisaa/library/'+encId+'/restore',{method:'POST',body:{version:v.version,expectedVersion:r.data.currentVersion,changeReason:'استعادة محتوى الإصدار '+v.version}});
              if(!out.ok)return show(detail,fail(out));setLibraryEditor(out.data.item);loadLibrary(alertBox('استُعيد المحتوى في إصدار جديد، وبقي السجل السابق محفوظًا.','ok'));
            }},'استعادة المحتوى في إصدار جديد'):h('span',{class:'wisaa-badge'},'الحالي')))));
        }},'الإصدارات'):null;
        const targetField=own?h('input',{class:'wisaa-input',dir:'ltr',placeholder:'معرّف الزميل من مكتبته','aria-label':'معرّف حساب المعلم المستلم'}):null;
        const shareBtn=own?h('button',{type:'button',class:'wisaa-btn wisaa-btn-ghost',onclick:async e=>{
          if(!targetField.value.trim())return show(detail,alertBox('اكتب معرّف حساب الزميل أولًا لحماية المفتاح.'));
          busy(e.currentTarget,true);let r;try{r=await api('/api/wisaa/library/'+encId+'/share',{method:'POST',body:{expiresInDays:30,recipientId:targetField.value.trim()}});}finally{busy(e.currentTarget,false);}
          if(!r.ok)return show(detail,fail(r));const share=r.data.share,shareUrl=new URL(share.path,location.origin).href;
          show(detail,alertBox('رابط نسخة خاصة للمعلم يشمل المحتوى والمفتاح والتنسيق — الإصدار '+share.itemVersion+'، صالح30يومًا.','ok'),makeQrCard({label:'نسخة المعلم من المورد',url:shareUrl,copyLabel:'نسخ رابط الزميل'}),
            h('button',{type:'button',class:'wisaa-btn wisaa-btn-ghost',onclick:async()=>{const rr=await api('/api/wisaa/library/shares/'+encodeURIComponent(share.id)+'/revoke',{method:'POST',body:{}});show(detail,rr.ok?alertBox('أُلغي رابط النسخة؛ النسخ التي أُنشئت قبل الإلغاء تبقى مستقلة.','ok'):fail(rr));}},'إلغاء هذا الرابط'));
        }},'رابط نسخة للزميل'):null;
        const linksBtn=own?h('button',{type:'button',class:'wisaa-btn wisaa-btn-ghost',onclick:async()=>{
          const r=await api('/api/wisaa/library/'+encId+'/shares');if(!r.ok)return show(detail,fail(r));
          const links=r.data.shares||[];show(detail,h('h4',{},'روابط النسخ الصادرة'),links.length?h('ul',{},links.map(s=>h('li',{},'الإصدار '+s.itemVersion+' — '+(s.revokedAt?'ملغى':Number(s.expiresAt)<=Date.now()?'منتهٍ':'نشط')+' ',
            !s.revokedAt&&Number(s.expiresAt)>Date.now()?h('button',{type:'button',class:'wisaa-link-btn',onclick:async()=>{const out=await api('/api/wisaa/library/shares/'+encodeURIComponent(s.id)+'/revoke',{method:'POST',body:{}});if(!out.ok)return show(detail,fail(out));linksBtn.click();}},'إلغاء الرابط'):null))):h('p',{},'لا توجد روابط صادرة.'));
        }},'إدارة الروابط'):null;
        const bundleBtn=own&&(it.kind==='collection'||it.payload?.resourceType==='summary')?h('button',{type:'button',class:'wisaa-btn wisaa-btn-primary',onclick:async()=>{
          busy(bundleBtn,true);let r;try{r=await api('/api/wisaa/library/'+encId+'/bundles',{method:'POST',body:{expectedVersion:it.version,expiresInDays:30}});}finally{busy(bundleBtn,false);}
          if(!r.ok)return show(detail,fail(r));const b=r.data.bundle||r.data,studentUrl=new URL(b.path,location.origin).href;
          show(detail,h('h4',{},'حزمة الطالب — الإصدار '+b.itemVersion),alertBox(b.resourceCount+' موارد مستقلة · '+b.questionCount+' سؤالًا · غلاف وفهرس وQR لكل مورد. الرابط صالح 30 يومًا ويمكن إلغاؤه.','ok'),
            h('div',{class:'wisaa-actions-row'},h('a',{href:b.path,target:'_blank',rel:'noopener noreferrer',class:'wisaa-btn wisaa-btn-primary'},'معاينة الحزمة وتنزيل PDF'),
              libraryBundleDownloadButton(b.studentDocxPath,'Word — حزمة الطالب','wisaa-bundle-'+b.id+'-student.docx'),
              h('a',{href:'/wisaa/collections/key/'+encodeURIComponent(b.id),target:'_blank',rel:'noopener noreferrer',class:'wisaa-btn wisaa-btn-secondary'},'مفتاح المعلم وPDF'),
              libraryBundleDownloadButton(b.teacherDocxPath,'Word — مفاتيح المعلم','wisaa-bundle-'+b.id+'-key.docx')),
            h('ol',{},b.resources.map(c=>h('li',{},h('a',{href:c.path,target:'_blank',rel:'noopener noreferrer'},c.title),' · الإصدار '+c.sourceVersion+' · '+c.questionCount+' سؤالًا'))),
            makeQrCard({label:'رابط الطالب إلى الحزمة — بلا مفاتيح إجابة',url:studentUrl,copyLabel:'نسخ رابط الحزمة للطلاب',allowLocalSessionQr:true}),
            h('button',{type:'button',class:'wisaa-btn wisaa-btn-ghost',onclick:async()=>{const out=await api('/api/wisaa/collection-bundles/'+encodeURIComponent(b.id)+'/revoke',{method:'POST',body:{}});show(detail,out.ok?alertBox('أُلغي رابط الحزمة وكل روابط مواردها؛ الملفات التي نُزّلت سابقًا تبقى لدى أصحابها.','ok'):fail(out));}},'إلغاء روابط هذه الحزمة'));
        }},'إصدار حزمة PDF وWord'):null;
        const bundleHistoryBtn=own&&(it.kind==='collection'||it.payload?.resourceType==='summary')?h('button',{type:'button',class:'wisaa-btn wisaa-btn-ghost',onclick:async()=>{
          const r=await api('/api/wisaa/library/'+encId+'/bundles');if(!r.ok)return show(detail,fail(r));const bundles=r.data.bundles||[];
          show(detail,h('h4',{},'حزم الطالب الصادرة'),bundles.length?h('ul',{},bundles.map(b=>h('li',{},'إصدار '+b.itemVersion+' · '+(b.revokedAt?'ملغاة':Number(b.expiresAt)<=Date.now()?'منتهية':'نشطة')+' ',!b.revokedAt&&Number(b.expiresAt)>Date.now()?h('button',{type:'button',class:'wisaa-link-btn',onclick:async()=>{const out=await api('/api/wisaa/collection-bundles/'+encodeURIComponent(b.id)+'/revoke',{method:'POST',body:{}});if(!out.ok)return show(detail,fail(out));bundleHistoryBtn.click();}},'إلغاء الحزمة'):null))):h('p',{},'لم تصدر حزمًا من هذا المورد بعد.'));
        }},'حزم الطالب الصادرة'):null;
        return h('div', {class: 'wisaa-subcard'},
          h('strong', {}, it.title), ' ', h('span', {class: 'wisaa-badge'}, (VISIBILITY_AR[it.visibility] || it.visibility) + ' · ' + (REVIEW_STATUS_AR[it.reviewStatus] || it.reviewStatus)+' · الإصدار '+it.version),
          h('p', {class: 'wisaa-muted'}, (it.subject || '') + (it.grade ? ' — ' + it.grade : '') + ' · ' + (it.rightsNote || '')),
          h('p',{class:'wisaa-muted'},(it.payload?.resourceType==='summary'?'ملخص دراسي · ':'')+libQuestionCount(it.payload)+' سؤالًا · المصدر: '+(it.payload?.provenance?.sourceName||'لم يكتمل سجل المصدر')),
          h('div', {class: 'wisaa-actions-row'},bundleBtn,bundleHistoryBtn,editBtn,addBtn,copyBtn,diffBtn,versionsBtn,
            libraryDocxButton(it.id,it.payload?.resourceType==='summary'?'Word — الملخص':it.kind==='collection'?'Word — دمج كأسئلة اختبار':'Word — الأسئلة كاملة'),
            it.payload?.resourceType==='summary'&&!libQuestionCount(it.payload)?null:libraryDocxButton(it.id,'Word — مفتاح المعلم','key'),
            it.payload?.resourceType==='summary'?h('details',{},h('summary',{},'قراءة الملخص'),...String(it.payload.summaryText||'').split(/\n+/).map(t=>h('p',{},t))):h('a',{class:'wisaa-btn wisaa-btn-ghost',href:'/wisaa/create?library='+encId},it.kind==='collection'?'دمج كأسئلة في المحرر':'فتح بالمحرر وPDF'),targetField,shareBtn,linksBtn,pubSchoolBtn,pubCommBtn),detail);
      }) : [h('p', {class: 'wisaa-muted'}, 'لا توجد موارد مطابقة في المكتبة.')]), list.length ? h('p',{class:'wisaa-muted',role:'status'}, 'المعروض: '+list.length+' موردًا'+(more?' — تتوفر نتائج إضافية':'')) : null, more);
    }
    $('lib-create-btn')?.addEventListener('click', async e => {
      const btn = e.currentTarget;
      if(libEditorPhase!=='ready')return show('lib-editor-message',alertBox(libEditorPhase==='loading'?'انتظر اكتمال تحميل المورد قبل الحفظ.':libEditorPhase==='saving'?'انتظر اكتمال الحفظ الحالي.':'تعذّر فتح المورد؛ أعد اختياره أو اختر «مورد جديد» قبل الحفظ.','warn'));
      const seq=libEditorSeq,identity=libraryEditorIdentity(),editing=libEditing;
      let r;
      try {
        const body=readLibraryEditor();
        setLibraryEditorPhase('saving',editing?'جارٍ حفظ إصدار جديد من «'+editing.title+'»…':'جارٍ حفظ المورد الجديد…');
        r = await api('/api/wisaa/library'+(editing?'/'+encodeURIComponent(editing.id):''), {method: editing?'PUT':'POST', body});
      } catch(error) {
        if(seq!==libEditorSeq)return;
        return show('lib-editor-message',alertBox(error.message || 'تعذّر قراءة محتوى المورد.','warn'));
      } finally {
        if(seq===libEditorSeq)setLibraryEditorPhase('ready');
      }
      if(seq!==libEditorSeq)return;
      if(identity!==libraryEditorIdentity())return invalidateLibraryEditorIdentity();
      if (!r.ok) return show('lib-editor-message', fail(r));
      setLibraryEditor(r.data.item);show('lib-editor-message',alertBox('حُفظ الإصدار '+r.data.item.version+' مع '+libQuestionCount(r.data.item.payload)+' سؤالًا.','ok'));
      loadLibrary();
    });
    $('lib-kind')?.addEventListener('change',()=>{$('lib-summary-wrap').hidden=$('lib-kind').value!=='summary';}); if($('lib-search')) $('lib-search').value=(new URLSearchParams(location.search).get('librarySearch')||'').slice(0,100); $('lib-list-btn')?.addEventListener('click', () => loadLibrary());
    $('lib-search')?.addEventListener('input', () => {
      clearTimeout(libSearchTimer);
      libSearchTimer = setTimeout(() => loadLibrary(), 220);
    });
    accountReady.then(() => { if (me) { loadRecords(); loadLibrary(); if (me.admin) loadPlatformAdminPanel(); } });

    async function loadTtFamLinks() {
      await accountReady;
      const r = await api('/api/wisaa/family/links');
      if (!r.ok) return show('tt-fam-out', r.status === 401 ? h('p', {class: 'wisaa-muted'}, 'سجّل الدخول كمعلم لإصدار وإدارة رموز المتابعة.') : fail(r));
      const list = r.data.links || [];
      show('tt-fam-out', list.length ? h('ul', {}, list.map(l => h('li', {}, l.studentFirstName + ' — [' + (FAMILY_STATE_AR[l.state] || l.state) + '] ',
        l.state !== 'revoked' ? h('button', {type: 'button', class: 'wisaa-link-btn', onclick: async e => {
          const btn = e.currentTarget; busy(btn, true);
          let dr;
          try { dr = await api('/api/wisaa/family/links/' + encodeURIComponent(l.id) + '/revoke', {method: 'POST', body: {}}); } finally { busy(btn, false); }
          if (!dr.ok) return show('tt-fam-out', fail(dr));
          loadTtFamLinks();
        }}, 'إلغاء') : null))) : h('p', {class: 'wisaa-muted'}, 'لا توجد رموز صادرة بعد.'));
    }
    $('tt-fam-create-btn')?.addEventListener('click', async e => {
      const btn = e.currentTarget;
      busy(btn, true);
      let r;
      try {
        await accountReady;
        r = await api('/api/wisaa/family/links', {method: 'POST', body: {studentName: $('tt-fam-student-name')?.value || '', studentRef: $('tt-fam-student-ref')?.value || undefined, relationshipConfirmed: Boolean($('tt-fam-confirm-rel')?.checked)}});
      } finally { busy(btn, false); }
      if (!r.ok) return show('tt-fam-out', fail(r));
      const famUrl = location.origin + '/wisaa/family?code=' + encodeURIComponent(r.data.pairingCode);
      show('tt-fam-out',
        alertBox('رمز ولي الأمر: ' + r.data.pairingCode, 'ok'),
        makeQrCard({label: 'رمز QR لولي الأمر لفتح بوابة الأسرة مباشرة', url: famUrl, code: r.data.pairingCode, copyLabel: 'نسخ رابط الأسرة'}),
        h('p', {class: 'wisaa-muted'}, r.data.noticeAr));
    });
    $('tt-fam-list-btn')?.addEventListener('click', loadTtFamLinks);
    $('tt-diff-build-btn')?.addEventListener('click', async () => {
      const vocab = valOrSample('tt-diff-vocab').split(/[,،]/).map(s => s.trim()).filter(Boolean);
      const r = await api('/api/wisaa/differentiate', {method: 'POST', body: {objective: valOrSample('tt-diff-objective'), stem: valOrSample('tt-diff-stem'), vocabulary: vocab}});
      if (!r.ok) return show('tt-diff-out', fail(r));
      const d = r.data;
      const cards = [d.versions?.support, d.versions?.practice, d.versions?.enrichment].filter(Boolean);
      show('tt-diff-out',
        h('p', {class: 'wisaa-muted'}, d.disclaimerAr || ''),
        h('div', {class: 'wisaa-diff-grid'}, cards.map(v => h('div', {class: 'wisaa-subcard'},
          h('strong', {}, v.labelAr || v.tier), h('p', {}, v.prompt || v.stem),
          h('p', {class: 'wisaa-muted'}, 'الهدف المشترك: ' + (v.objective || d.objective)),
          v.hint ? h('p', {class: 'wisaa-muted'}, 'تلميح: ' + v.hint) : null,
          Array.isArray(v.steps) && v.steps.length ? h('ul', {}, v.steps.map(s => h('li', {}, s))) : null))));
    });

    $('tt-parse-schedule-btn').addEventListener('click', async () => {
      const r = await api('/api/wisaa/teacher/schedule-parse', {method: 'POST', body: {text: valOrSample('tt-schedule-input'), existingClasses: valOrSample('tt-existing').split(/[,،]/).map(s => s.trim()).filter(Boolean)}});
      if (!r.ok) return show('tt-schedule-out', fail(r));
      const d = r.data;
      show('tt-schedule-out', h('p', {class: 'wisaa-muted'}, d.noteAr), h('p', {}, 'حصص: ' + d.periods.filter(p => p.kind === 'lesson').length + ' · فسح: ' + d.periods.filter(p => p.kind === 'break').length),
        h('p', {}, 'فصول مرتبطة: ' + d.classes.map(c => c.name + (c.existing ? ' (موجود)' : ' (جديد مقترح)')).join('، ')),
        d.issues.length ? alertBox(d.issues.map(i => i.reason === 'time_conflict' ? 'تعارض في ' + i.day + ' ' + i.slot + ': ' + i.classes.join(' و ') : 'سطر ' + i.line + ': ' + i.reason).join(' | ')) : null);
    });
    $('tt-entities-btn').addEventListener('click', async () => {
      const r = await api('/api/wisaa/entities');
      show('tt-entities-out', r.ok ? (r.data.entities.length ? h('ul', {}, r.data.entities.map(x => h('li', {}, x.title + ' — ' + (x.generation === 'ai' ? 'مولد بالذكاء' : 'قالب')))) : h('p', {class: 'wisaa-muted'}, 'لا مسودات بعد.')) : fail(r));
    });
    $('school-lifecycle-load-btn')?.addEventListener('click', () => loadSchoolLifecycle());
  }

  // ---------- language lab ----------
  let voiceReady = false;
  function speak(text, onResult) {
    const status = $('lab-audio-status');
    if (!('speechSynthesis' in window)) {
      if (status) status.textContent = 'المتصفح لا يدعم النطق الصوتي؛ لم يُسجل استماع.';
      if (onResult) onResult(false);
      return;
    }
    const voices = speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang));
    if (!voices.length && voiceReady) {
      if (status) status.textContent = 'لا يتوفر صوت إنجليزي على هذا الجهاز؛ لم يُسجل استماع.';
      if (onResult) onResult(false);
      return;
    }
    const u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; if (voices[0]) u.voice = voices[0]; u.rate = 0.85;
    u.onend = () => { if (status) status.textContent = 'تم تشغيل النطق الصوتي.'; if (onResult) onResult(true); };
    u.onerror = () => { if (status) status.textContent = 'تعذر تشغيل الصوت؛ لم يُسجل استماع.'; if (onResult) onResult(false); };
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  }
  if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = () => { voiceReady = true; };
  document.querySelectorAll('[data-speak]').forEach(btn => btn.addEventListener('click', async () => {
    const word = btn.dataset.speak || '';
    if (btn.dataset.letter) { $('lab-selected-letter').textContent = btn.dataset.letter + ' — ' + word + ' (' + btn.dataset.meaning + ')'; $('lab-stroke-guide').textContent = 'طريقة الكتابة: ' + btn.dataset.guide; }
    if (page === 'lab' && word) {
      const itemKey = btn.dataset.itemKey || (btn.dataset.letter ? 'letter:' + btn.dataset.letter : 'word:' + word.toLowerCase());
      const meta = {itemKey, ...(btn.dataset.bookId ? {bookId: btn.dataset.bookId} : {}), ...(btn.dataset.unitId ? {unitId: btn.dataset.unitId} : {})};
      // Await the initial viewed POST so guest learner cookie is established before listened fires (no first-click cookie race).
      await api('/api/wisaa/language/progress', {method: 'POST', body: {...meta, event: 'viewed'}});
      speak(word, played => {
        api('/api/wisaa/language/progress', {method: 'POST', body: {...meta, event: 'listened', audioPlayed: played}}).then(() => loadLabProgress());
      });
    } else {
      speak(word);
    }
  }));
  async function loadLabProgress() {
    if (page !== 'lab') return;
    const arD = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
    const r = await api('/api/wisaa/language/progress');
    if (!r.ok) return show('lab-progress-bar', h('p', {class: 'wisaa-muted'}, 'تبدأ لوحة التقدّم بمجرد الاستماع لكلمة أو إنهاء جولة تدريبية.'));
    const s = r.data.counts || r.data.summary || {};
    show('lab-progress-bar', h('div', {class: 'wisaa-actions-row'},
      h('span', {class: 'wisaa-badge'}, 'تمت المعاينة: ' + arD(s.viewedCount ?? 0)),
      h('span', {class: 'wisaa-badge wisaa-badge--amber'}, 'استُمع إليه: ' + arD(s.listenedCount ?? 0)),
      h('span', {class: 'wisaa-badge wisaa-badge--teal'}, 'مكتمل: ' + arD(s.completedCount ?? 0)),
      h('span', {class: 'wisaa-badge wisaa-badge--emerald'}, 'إتقان مستقل: ' + arD(s.independentMasteryCount ?? 0))));
  }
  if (page === 'lab') {
    const arD = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
    const letterTiles = [...document.querySelectorAll('.wisaa-letter-tile[data-letter]')];
    let fcIndex = 0;
    const syncFlashcard = idx => {
      if (!letterTiles.length) return;
      fcIndex = ((idx % letterTiles.length) + letterTiles.length) % letterTiles.length;
      const t = letterTiles[fcIndex];
      letterTiles.forEach((b, i) => b.classList.toggle('is-active', i === fcIndex));
      if ($('lab-fc-glyph')) $('lab-fc-glyph').textContent = (t.dataset.letter || '') + (t.dataset.lower || '');
      if ($('lab-fc-ipa')) $('lab-fc-ipa').textContent = t.dataset.phonics || '';
      if ($('lab-fc-word')) $('lab-fc-word').textContent = t.dataset.speak || '';
      if ($('lab-fc-ar')) $('lab-fc-ar').textContent = t.dataset.meaning || '';
      if ($('lab-fc-counter')) $('lab-fc-counter').textContent = arD(fcIndex + 1) + ' / ' + arD(letterTiles.length);
    };
    letterTiles.forEach((tile, i) => tile.addEventListener('click', () => syncFlashcard(i)));
    $('lab-fc-prev')?.addEventListener('click', () => syncFlashcard(fcIndex - 1));
    $('lab-fc-next')?.addEventListener('click', () => syncFlashcard(fcIndex + 1));
    $('lab-fc-speak')?.addEventListener('click', () => {
      const t = letterTiles[fcIndex];
      if (t) t.click();
    });
    const bookSel = $('lab-book-select');
    const unitSel = $('lab-unit-select');
    let booksMeta = [];
    try { booksMeta = JSON.parse(unitSel?.dataset?.booksMeta || '[]'); } catch { booksMeta = []; }
    const syncLabUnits = () => {
      if (!bookSel || !unitSel || !booksMeta.length) return;
      const b = booksMeta.find(x => x.id === bookSel.value) || booksMeta[0];
      if (!b || !Array.isArray(b.units)) return;
      show(unitSel, b.units.map(u => h('option', {value: u.id}, u.title + (u.count ? ' (' + arD(u.count) + (u.count >= 3 && u.count <= 10 ? ' كلمات)' : ' كلمة)') : ''))));
    };
    bookSel?.addEventListener('change', syncLabUnits);
    syncLabUnits();
    loadLabProgress();
    $('lab-refresh-progress-btn')?.addEventListener('click', loadLabProgress);
    $('lab-start-round-btn')?.addEventListener('click', async () => {
      const bookId = bookSel?.value || 'we-can';
      const unitId = unitSel?.value || '';
      const r = await api('/api/wisaa/language/round?bookId=' + encodeURIComponent(bookId) + (unitId ? '&unitId=' + encodeURIComponent(unitId) : ''));
      if (!r.ok) return show('lab-round-panel', fail(r));
      const d = r.data;
      const qs = d.activities?.wordToArabic || [];
      const picks = new Map();
      show('lab-round-panel',
        h('h3', {}, (d.bookTitle || bookId) + ' — ' + (d.unitTitle || '')),
        h('p', {class: 'wisaa-muted'}, d.disclaimerAr || ''),
        ...qs.map((q, idx) => h('fieldset', {class: 'wisaa-subcard'},
          h('legend', {}, arD(idx + 1) + '. ما معنى الكلمة: ' + q.wordEn + '؟'),
          h('div', {class: 'wisaa-actions-row'}, (q.options || []).map(opt =>
            h('label', {class: 'wisaa-chip'}, h('input', {type: 'radio', name: 'lab-q-' + idx, value: opt, onchange: () => picks.set(q.wordEn, opt)}), ' ', opt))))),
        h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-primary wisaa-mt', onclick: async () => {
          const answers = qs.map(q => ({wordEn: q.wordEn, chosenAr: picks.get(q.wordEn) || ''}));
          const sub = await api('/api/wisaa/language/progress', {method: 'POST', body: {bookId: d.bookId, unitId: d.unitId, itemKey: 'round:' + d.bookId + ':' + d.unitId, event: 'round_completed', answers}});
          if (!sub.ok) return show('lab-round-panel', fail(sub));
          const res = sub.data;
          show('lab-round-panel', alertBox('النتيجة: ' + res.score + ' / ' + res.maxScore + ' — الحالة: ' + (res.masteryLabelAr || res.masteryState), res.score === res.maxScore ? 'ok' : 'warn'));
          loadLabProgress();
        }}, 'اعتماد إجابات الجولة'));
    });
  }
  const canvas = $('lab-trace-canvas');
  if (canvas) {
    const ctx = canvas.getContext('2d'); let drawing = false; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.strokeStyle = '#1D4ED8';
    const pt = e => { const r = canvas.getBoundingClientRect(); return {x: (e.clientX - r.left) * canvas.width / r.width, y: (e.clientY - r.top) * canvas.height / r.height}; };
    canvas.addEventListener('pointerdown', e => { drawing = true; canvas.setPointerCapture(e.pointerId); const p = pt(e); ctx.beginPath(); ctx.moveTo(p.x, p.y); });
    canvas.addEventListener('pointermove', e => { if (!drawing) return; const p = pt(e); ctx.lineTo(p.x, p.y); ctx.stroke(); });
    canvas.addEventListener('pointerup', () => { drawing = false; });
    canvas.style.touchAction = 'none';
    $('lab-clear-canvas').addEventListener('click', () => ctx.clearRect(0, 0, canvas.width, canvas.height));
  }

  // ---------- learn & exam shared 25-type interactive question engine ----------
  let items = [], current = null, assisted = false, pendingAttempt = null;
  let activeCollector = null, activeControl = null;
  async function learnerHelp() {
    if (page === 'exam') return show('wisaa-ai-output', h('p', {class: 'wisaa-muted'}, 'المساعدة والتلميحات غير متاحة أثناء الاختبار للحفاظ على عدالة التقييم.'));
    if (page !== 'learn' || !current) return show('wisaa-ai-output', h('p', {class: 'wisaa-muted'}, 'افتح سؤالًا أولًا لطلب تلميح.'));
    const r = await api('/api/wisaa/learn/hint', {method: 'POST', body: {itemId: current.id}});
    if (!r.ok) return show('wisaa-ai-output', fail(r));
    assisted = true; show('wisaa-ai-output', h('p', {}, r.data.hintAr), h('p', {class: 'wisaa-muted'}, r.data.noteAr));
  }
  function mathFrag(text) {
    const f = document.createDocumentFragment();
    if (window.WisaaMath?.appendMathNodes) window.WisaaMath.appendMathNodes(f, text, false);
    else if (text !== undefined && text !== null) f.append(document.createTextNode(String(text)));
    return f;
  }
  function mediaImg(m) {
    const src = m?.src || (typeof m?.svg==='string' && /^\s*<svg[\s>]/i.test(m.svg) ? 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(m.svg) : '');
    return /^(?:data:image\/(?:svg\+xml|png|jpeg|webp)[;,]|\/(?!\/))/i.test(src) && !/[\\]|\.\./.test(src) ? h('img', {class: 'wisaa-media-img', src, alt: m.alt || 'صورة السؤال',onerror:e=>e.currentTarget.replaceWith(h('strong',{role:'alert'},'لم تظهر الصورة. أعد تحميل الاختبار أو أبلغ المعلّم.'))}) : h('strong',{role:'alert'},'تعذّر عرض الصورة. أبلغ المعلّم.');
  }
  function safeAudioUrl(u) {
    const s = String(u || '').trim();
    if (!s || /^\/\//.test(s) || /^javascript:/i.test(s)) return '';
    if (/^\/(?!\/)|^blob:|^data:audio\//i.test(s)) return s;
    try {
      const parsed = new URL(s, location.origin);
      return parsed.origin === location.origin ? parsed.href : '';
    } catch { return ''; }
  }
  function createListeningAudioControl(q, prefix = 'q') {
    const a = q && typeof q.audio === 'object' ? q.audio : null;
    const isListening = q?.type === 'listening';
    if (!a && !isListening) return null;
    const maxReplays = Math.max(1, Math.min(10, Number(a?.maxReplays) || 2));
    const statusId = prefix + '-audio-status';
    const audioUrl = safeAudioUrl(a?.url);

    // HTML5 <audio> player with replay cap, live counter, automatic lock, and honest technical fallback (never exposes transcript/key!)
    if (audioUrl) {
      const playKey = 'wisaa_audio_plays_' + prefix + '_' + String(q?.id || audioUrl).slice(-40);
      let playsUsed = 0;
      try { playsUsed = Math.max(0, Math.min(maxReplays, Number(sessionStorage.getItem(playKey)) || 0)); } catch {}
      let inPlayback = false;
      let failed = false;
      const counterEl = h('span', {
        id: statusId,
        class: 'wisaa-badge wisaa-audio-counter',
        role: 'status',
        'aria-live': 'polite',
      }, 'المتبقي: ' + Math.max(0, maxReplays - playsUsed) + ' من ' + maxReplays);
      const fallbackEl = h('div', {
        class: 'wisaa-alert-warn wisaa-audio-fallback',
        role: 'alert',
        hidden: true,
      }, '');
      const audioEl = h('audio', {
        class: 'wisaa-listening-audio',
        preload: 'none',
        src: audioUrl,
        'aria-label': 'المقطع الصوتي للسؤال',
      });
      const playBtn = h('button', {
        type: 'button',
        class: 'wisaa-btn wisaa-btn-secondary wisaa-audio-play',
        'aria-describedby': statusId,
      }, playsUsed >= maxReplays ? 'انتهى حد التشغيل' : 'تشغيل المقطع الصوتي');
      const syncCounter = () => {
        const rem = Math.max(0, maxReplays - playsUsed);
        counterEl.textContent = 'المتبقي: ' + rem + ' من ' + maxReplays;
        try { sessionStorage.setItem(playKey, String(playsUsed)); } catch {}
        if (rem <= 0 && !inPlayback) {
          playBtn.disabled = true;
          playBtn.setAttribute('aria-disabled', 'true');
          playBtn.textContent = 'انتهى حد التشغيل';
        }
      };
      if (playsUsed >= maxReplays) syncCounter();
      const showFallback = () => {
        failed = true;
        inPlayback = false;
        playBtn.disabled = true;
        playBtn.setAttribute('aria-disabled', 'true');
        fallbackEl.textContent = 'تعذر تشغيل الصوت — تواصل مع المعلم لتفعيل البديل التقني';
        fallbackEl.hidden = false;
      };
      audioEl.addEventListener('error', showFallback);
      audioEl.addEventListener('ended', () => {
        inPlayback = false;
        try { audioEl.currentTime = 0; } catch {}
        if (playsUsed >= maxReplays) {
          syncCounter();
        } else if (!failed) {
          playBtn.disabled = false;
          playBtn.textContent = 'تشغيل المقطع الصوتي';
          syncCounter();
        }
      });
      audioEl.addEventListener('play', () => {
        if (failed || (playsUsed >= maxReplays && !inPlayback)) {
          try { audioEl.pause(); } catch {}
        }
      });
      playBtn.addEventListener('click', () => {
        if (failed || inPlayback || playsUsed >= maxReplays) return;
        playsUsed += 1;
        inPlayback = true;
        playBtn.disabled = true;
        playBtn.textContent = 'جارٍ تشغيل المقطع الصوتي…';
        syncCounter();
        try {
          const pr = audioEl.play();
          if (pr && typeof pr.catch === 'function') {
            pr.catch(() => showFallback());
          }
        } catch {
          showFallback();
        }
      });
      return h('div', {class: 'wisaa-listening-player wisaa-stack', 'data-listening-player': 'html5'},
        audioEl,
        h('div', {class: 'wisaa-actions-row'}, playBtn, counterEl),
        fallbackEl);
    }

    if (a?.ttsText) {
      const ttsPlayKey = 'wisaa_audio_tts_plays_' + prefix + '_' + String(q?.questionId || q?.id || 'listen').slice(-40);
      let playsUsed = 0;
      try { playsUsed = Math.max(0, Math.min(maxReplays, Number(sessionStorage.getItem(ttsPlayKey)) || 0)); } catch {}
      const remInit = Math.max(0, maxReplays - playsUsed);
      const counterEl = h('span', {id: statusId, class: 'wisaa-badge wisaa-audio-counter', role: 'status', 'aria-live': 'polite'}, 'المتبقي: ' + remInit + ' من ' + maxReplays);
      const fallbackEl = h('div', {class: 'wisaa-alert-warn wisaa-audio-fallback', role: 'alert', hidden: true}, '');
      const btn = h('button', {
        type: 'button',
        class: 'wisaa-btn wisaa-btn-secondary wisaa-audio-play',
        'aria-describedby': statusId,
        disabled: remInit <= 0,
        'aria-disabled': remInit <= 0 ? 'true' : undefined,
        onclick: () => {
          if (playsUsed >= maxReplays) return;
          playsUsed += 1;
          try { sessionStorage.setItem(ttsPlayKey, String(playsUsed)); } catch {}
          const rem = Math.max(0, maxReplays - playsUsed);
          counterEl.textContent = 'المتبقي: ' + rem + ' من ' + maxReplays;
          if (rem <= 0) { btn.disabled = true; btn.setAttribute('aria-disabled', 'true'); btn.textContent = 'انتهى حد التشغيل'; }
          speak(a.ttsText, ok => {
            if (!ok) {
              fallbackEl.textContent = 'تعذر تشغيل الصوت — تواصل مع المعلم لتفعيل البديل التقني';
              fallbackEl.hidden = false;
            }
          });
        },
      }, remInit <= 0 ? 'انتهى حد التشغيل' : 'تشغيل المقطع الصوتي');
      return h('div', {class: 'wisaa-listening-player wisaa-stack', 'data-listening-player': 'tts'},
        h('div', {class: 'wisaa-actions-row'}, btn, counterEl, a.note ? h('span', {class: 'wisaa-muted'}, a.note) : null),
        fallbackEl);
    }

    if (isListening) {
      return h('div', {class: 'wisaa-alert-warn wisaa-audio-fallback', role: 'alert'}, 'تعذر تشغيل الصوت — تواصل مع المعلم لتفعيل البديل التقني');
    }
    return null;
  }
  function createQuestionInput(q, prefix = 'q', onChange = null) {
    const t = q.type;
    const notify = () => { if (typeof onChange === 'function') onChange(); };

    if (t === 'matching' || t === 'classification' || t === 'word_image_match') {
      const map = {};
      const selects = new Map();
      const el = h('div', {class: 'wisaa-match-list'}, (q.items || []).map(it => {
        map[it.id] = '';
        const sel = h('select', {
          class: 'wisaa-input',
          'aria-label': it.text || it.id,
          onchange: e => { map[it.id] = e.target.value; notify(); },
        },
        h('option', {value: ''}, '— اختر المطابق —'),
        ...(q.targets || []).map(tg => h('option', {value: tg.id}, tg.text || tg.id)));
        selects.set(String(it.id), sel);
        return h('div', {class: 'wisaa-match-row'}, h('div', {}, it.media ? mediaImg(it.media) : null, it.text ? h('strong', {}, it.text) : null), sel);
      }));
      const isAnswered = () => Object.values(map).some(v => v !== '' && v !== null && v !== undefined);
      const collect = () => {
        const out = {};
        for (const [k, v] of Object.entries(map)) {
          if (v !== '' && v !== null && v !== undefined) out[k] = v;
        }
        return Object.keys(out).length ? out : null;
      };
      const restore = savedMap => {
        if (!savedMap || typeof savedMap !== 'object' || Array.isArray(savedMap)) return false;
        let restored = false;
        for (const [id, sel] of selects.entries()) {
          const raw = Object.hasOwn(savedMap, id) ? savedMap[id] : '';
          const v = raw === null || raw === undefined ? '' : String(raw);
          const valid = v === '' || [...sel.options].some(o => o.value === v);
          const finalVal = valid ? v : '';
          map[id] = finalVal;
          sel.value = finalVal;
          if (finalVal !== '') restored = true;
        }
        return restored;
      };
      return {el, collect, restore, isAnswered};
    }

    if (t === 'word_order' || t === 'sentence_order' || t === 'image_sequence') {
      const order = (q.items || []).map(it => (typeof it === 'string' ? {id: it, text: it} : it));
      let touched = false;
      const wrap = h('div', {class: 'wisaa-order-list'});
      const moveItem = (fromIdx, toIdx) => {
        if (toIdx < 0 || toIdx >= order.length || fromIdx === toIdx) return;
        [order[fromIdx], order[toIdx]] = [order[toIdx], order[fromIdx]];
        touched = true;
        drawOrder(toIdx);
        notify();
      };
      const drawOrder = (focusIdx = -1) => {
        const rows = order.map((it, idx) => {
          const upBtn = h('button', {
            type: 'button',
            class: 'wisaa-btn wisaa-btn-ghost',
            disabled: idx === 0,
            'aria-label': 'تحريك العنصر ' + (idx + 1) + ' لأعلى',
            onclick: () => moveItem(idx, idx - 1),
          }, '▲');
          const downBtn = h('button', {
            type: 'button',
            class: 'wisaa-btn wisaa-btn-ghost',
            disabled: idx === order.length - 1,
            'aria-label': 'تحريك العنصر ' + (idx + 1) + ' لأسفل',
            onclick: () => moveItem(idx, idx + 1),
          }, '▼');
          const row = h('div', {
            class: 'wisaa-order-row',
            tabindex: '0',
            onkeydown: ev => {
              if (ev.key === 'ArrowUp' && idx > 0) { ev.preventDefault(); moveItem(idx, idx - 1); }
              else if (ev.key === 'ArrowDown' && idx < order.length - 1) { ev.preventDefault(); moveItem(idx, idx + 1); }
            },
          },
          h('div', {}, h('span', {class: 'wisaa-badge'}, String(idx + 1)), ' ', it.media ? mediaImg(it.media) : null, it.text ? h('span', {}, it.text) : null),
          h('div', {class: 'wisaa-order-controls'}, upBtn, downBtn));
          return row;
        });
        const confirmBar = h('div', {class: 'wisaa-actions-row wisaa-mt'},
          touched
            ? h('span', {class: 'wisaa-badge wisaa-badge--teal', role: 'status'}, 'تم تأكيد الترتيب ✓')
            : h('button', {
                type: 'button',
                class: 'wisaa-btn wisaa-btn-secondary wisaa-order-confirm',
                onclick: () => { touched = true; drawOrder(); notify(); },
              }, 'تأكيد هذا الترتيب'));
        show(wrap, ...rows, confirmBar);
        if (focusIdx >= 0 && rows[focusIdx]) rows[focusIdx].focus();
      };
      drawOrder();
      const isAnswered = () => touched && order.length > 0;
      const collect = () => (touched ? order.map(it => it.id) : null);
      const restore = arr => {
        if (!Array.isArray(arr) || !arr.length) return false;
        const byId = new Map(order.map(it => [String(it.id), it]));
        const next = [];
        const used = new Set();
        for (const rawId of arr) {
          const key = String(rawId);
          if (byId.has(key) && !used.has(key)) {
            next.push(byId.get(key));
            used.add(key);
          }
        }
        if (!next.length) return false;
        for (const it of order) {
          if (!used.has(String(it.id))) next.push(it);
        }
        order.length = 0;
        order.push(...next);
        touched = true;
        drawOrder();
        return true;
      };
      return {el: wrap, collect, restore, isAnswered};
    }

    if (t === 'image_labeling') {
      const map = {};
      const selects = new Map();
      const el = h('div', {class: 'wisaa-match-list'},
        ...(q.targets || []).map(tg => {
          map[tg.id] = '';
          const sel = h('select', {
            class: 'wisaa-input',
            'aria-label': 'الجزء ' + tg.id,
            onchange: e => { map[tg.id] = e.target.value; notify(); },
          },
          h('option', {value: ''}, '— اختر التسمية —'),
          ...(q.labelBank || []).map(lbl => h('option', {value: lbl}, lbl)));
          selects.set(String(tg.id), sel);
          return h('div', {class: 'wisaa-match-row'}, h('strong', {}, 'الموضع ' + tg.id), sel);
        }));
      const isAnswered = () => Object.values(map).some(v => v !== '' && v !== null && v !== undefined);
      const collect = () => {
        const out = {};
        for (const [k, v] of Object.entries(map)) {
          if (v !== '' && v !== null && v !== undefined) out[k] = v;
        }
        return Object.keys(out).length ? out : null;
      };
      const restore = savedMap => {
        if (!savedMap || typeof savedMap !== 'object' || Array.isArray(savedMap)) return false;
        let restored = false;
        for (const [id, sel] of selects.entries()) {
          const raw = Object.hasOwn(savedMap, id) ? savedMap[id] : '';
          const v = raw === null || raw === undefined ? '' : String(raw);
          const valid = v === '' || [...sel.options].some(o => o.value === v);
          const finalVal = valid ? v : '';
          map[id] = finalVal;
          sel.value = finalVal;
          if (finalVal !== '') restored = true;
        }
        return restored;
      };
      return {el, collect, restore, isAnswered};
    }

    if (t === 'color_quantity') {
      const picked = new Set();
      let touched = false;
      const cellBtns = new Map();
      const counter = h('p', {class: 'wisaa-muted'}, 'المختار: 0');
      const syncCells = () => {
        counter.textContent = 'المختار: ' + picked.size;
        for (const [cid, btn] of cellBtns.entries()) {
          btn.setAttribute('aria-pressed', picked.has(cid) ? 'true' : 'false');
        }
      };
      const grid = h('div', {class: 'wisaa-color-grid'}, (q.cells || []).map(cid => {
        const idStr = String(cid);
        const btn = h('button', {
          type: 'button',
          class: 'wisaa-color-cell',
          'aria-pressed': 'false',
          onclick: () => {
            if (picked.has(idStr)) picked.delete(idStr); else picked.add(idStr);
            touched = true;
            syncCells();
            notify();
          },
        }, idStr);
        cellBtns.set(idStr, btn);
        return btn;
      }));
      const isAnswered = () => touched && picked.size > 0;
      const collect = () => (touched && picked.size > 0 ? [...picked] : null);
      const restore = val => {
        if (!Array.isArray(val) || !val.length) return false;
        picked.clear();
        let restored = false;
        for (const v of val) {
          const s = String(v);
          if (cellBtns.has(s)) { picked.add(s); restored = true; }
        }
        if (restored) touched = true;
        syncCells();
        return restored;
      };
      return {el: h('div', {}, counter, grid), collect, restore, isAnswered};
    }

    if (t === 'branching_story') {
      const startNode = q.startNode || 'start';
      const path = [startNode];
      const box = h('div', {class: 'wisaa-stack'});
      const drawBranch = () => {
        const curKey = path[path.length - 1];
        const node = (q.nodes || {})[curKey] || {};
        show(box,
          h('div', {class: 'wisaa-subcard'}, h('p', {}, node.text || ''), node.terminal ? h('span', {class: 'wisaa-badge wisaa-badge--teal'}, 'نهاية المسار — يمكنك الاعتماد') : null),
          !node.terminal && Array.isArray(node.choices) ? h('div', {class: 'wisaa-stack'}, node.choices.map(ch => h('button', {
            type: 'button',
            class: 'wisaa-btn wisaa-btn-secondary',
            onclick: () => { path.push(ch.next); drawBranch(); notify(); },
          }, ch.label))) : null,
          path.length > 1 ? h('button', {
            type: 'button',
            class: 'wisaa-btn wisaa-btn-ghost',
            onclick: () => { path.length = 1; drawBranch(); notify(); },
          }, 'إعادة المسار من البداية') : null);
      };
      drawBranch();
      const isAnswered = () => path.length > 1;
      const collect = () => (path.length > 1 ? path.slice() : null);
      const restore = savedPath => {
        if (!Array.isArray(savedPath) || savedPath.length <= 1) return false;
        const nodes = q.nodes || {};
        const valid = [startNode];
        const startIdx = String(savedPath[0]) === String(startNode) ? 1 : 0;
        for (let i = startIdx; i < savedPath.length; i++) {
          const key = String(savedPath[i]);
          if (Object.hasOwn(nodes, key)) valid.push(key);
          else break;
        }
        if (valid.length <= 1) return false;
        path.length = 0;
        path.push(...valid);
        drawBranch();
        return true;
      };
      return {el: box, collect, restore, isAnswered};
    }

    if ((t === 'reading_comprehension' || t === 'listening') && Array.isArray(q.subQuestions)) {
      const subMap = {};
      const subCtrls = new Map();
      const hasSubVal = v => (Array.isArray(v) ? v.length > 0 : Boolean(String(v ?? '').trim()));
      const el = h('div', {class: 'wisaa-stack'},
        createListeningAudioControl(q, prefix),
        ...q.subQuestions.map((sq, idx) => {
          const isManualSub = sq.type === 'essay' || sq.type === 'guided_writing' || sq.type === 'rewrite';
          const isMultiSub = sq.type === 'multi_select';
          let subBox;
          if (Array.isArray(sq.options) && sq.options.length) {
            const inputs = [];
            subBox = h('div', {class: 'wisaa-options'}, sq.options.map((o, i) => {
              const val = o.id || String(i);
              const inp = h('input', {
                type: isMultiSub ? 'checkbox' : 'radio',
                name: prefix + '-sub-' + sq.id,
                value: val,
                onchange: ev => {
                  if (isMultiSub) {
                    const arr = Array.isArray(subMap[sq.id]) ? subMap[sq.id] : [];
                    subMap[sq.id] = ev.currentTarget.checked ? [...new Set([...arr, val])] : arr.filter(x => x !== val);
                  } else {
                    subMap[sq.id] = val;
                  }
                  notify();
                },
              });
              inputs.push(inp);
              return h('label', {class: 'wisaa-option'}, inp, o.media ? mediaImg(o.media) : null, h('span', {}, mathFrag(o.text ?? o.label ?? (typeof o==='string' ? o : ''))));
            }));
            subCtrls.set(String(sq.id), {kind: isMultiSub ? 'multi' : 'single', inputs, options: sq.options});
          } else if (isManualSub) {
            const ta = h('textarea', {
              class: 'wisaa-textarea',
              rows: '3',
              placeholder: 'اكتب إجابتك المقالية ليصححها المعلم…',
              oninput: e => { subMap[sq.id] = e.target.value; notify(); },
              onchange: e => { subMap[sq.id] = e.target.value; notify(); },
            });
            subBox = ta;
            subCtrls.set(String(sq.id), {kind: 'text', el: ta});
          } else {
            const inp = h('input', {
              class: 'wisaa-input',
              placeholder: 'اكتب إجابتك',
              oninput: e => { subMap[sq.id] = e.target.value; notify(); },
              onchange: e => { subMap[sq.id] = e.target.value; notify(); },
            });
            subBox = inp;
            subCtrls.set(String(sq.id), {kind: 'text', el: inp});
          }
          return h('fieldset', {class: 'wisaa-subcard'},
            h('legend', {}, (idx + 1) + '. ' + sq.stem + (isManualSub ? ' (تصحيح يدوي)' : '')),
            subBox);
        }));
      const isAnswered = () => Object.values(subMap).some(hasSubVal);
      const collect = () => {
        const out = {};
        for (const [k, v] of Object.entries(subMap)) {
          if (hasSubVal(v)) out[k] = Array.isArray(v) ? v.slice() : v;
        }
        return Object.keys(out).length ? out : null;
      };
      const restore = savedSubMap => {
        if (!savedSubMap || typeof savedSubMap !== 'object' || Array.isArray(savedSubMap)) return false;
        let restored = false;
        for (const sq of q.subQuestions) {
          const key = String(sq.id);
          if (!Object.hasOwn(savedSubMap, key)) continue;
          const raw = savedSubMap[key];
          const ctrl = subCtrls.get(key);
          if (!ctrl || raw === undefined || raw === null) continue;
          if (ctrl.kind === 'multi') {
            const want = new Set((Array.isArray(raw) ? raw : [raw]).map(String));
            const matched = [];
            for (const inp of ctrl.inputs) {
              const on = want.has(String(inp.value));
              inp.checked = on;
              if (on) matched.push(inp.value);
            }
            subMap[key] = matched;
            if (matched.length) restored = true;
          } else if (ctrl.kind === 'single') {
            const target = String(raw);
            let found = '';
            for (let i = 0; i < ctrl.inputs.length; i++) {
              const inp = ctrl.inputs[i];
              const optTxt = String(ctrl.options?.[i]?.text ?? ctrl.options?.[i] ?? '').trim();
              const on = String(inp.value) === target || (optTxt && optTxt === target);
              inp.checked = on && !found;
              if (inp.checked) found = inp.value;
            }
            if (found) { subMap[key] = found; restored = true; }
          } else if (ctrl.kind === 'text') {
            const str = String(raw);
            ctrl.el.value = str;
            subMap[key] = str;
            if (str.trim()) restored = true;
          }
        }
        return restored;
      };
      return {el, collect, restore, isAnswered};
    }

    if (t === 'essay' || t === 'guided_writing' || t === 'rewrite') {
      const ta = h('textarea', {
        class: 'wisaa-textarea',
        rows: '5',
        placeholder: 'اكتب إجابتك هنا (تُحفظ للتصحيح اليدوي بواسطة المعلم ولا تُحتسب صفرًا)…',
        oninput: () => notify(),
        onchange: () => notify(),
      });
      const el = h('div', {class: 'wisaa-stack'},
        h('span', {class: 'wisaa-badge wisaa-badge--amber'}, 'تصحيح يدوي وفق معيار معلن'),
        page !== 'exam' && Array.isArray(q.rubric) && q.rubric.length ? h('p', {class: 'wisaa-muted'}, 'معايير التقييم: ' + q.rubric.map(r => r.criterion + ' (' + r.max + ')').join(' · ')) : null,
        ta);
      const isAnswered = () => Boolean(ta.value.trim());
      const collect = () => (ta.value.trim() ? ta.value : '');
      const restore = val => {
        if (typeof val !== 'string' || !val) return false;
        ta.value = val;
        return Boolean(val.trim());
      };
      return {el, collect, restore, isAnswered};
    }

    if (t === 'letter_tracing') {
      const cv = h('canvas', {width: '280', height: '140', class: 'wisaa-trace-canvas', tabindex: '0', 'aria-label': 'لوحة تتبع الحرف'});
      const paths = [];
      let legacyStrokes = 0, drawing = false, curStroke = null;
      const ctx = cv.getContext('2d');
      const clamp01 = v => Math.max(0, Math.min(1, Math.round(v * 10000) / 10000));
      const normPt = e => {
        const r = cv.getBoundingClientRect();
        const w = r.width || cv.width || 280;
        const ht = r.height || cv.height || 140;
        return [clamp01((e.clientX - r.left) / w), clamp01((e.clientY - r.top) / ht)];
      };
      const redraw = () => {
        if (!ctx) return;
        ctx.clearRect(0, 0, cv.width, cv.height);
        ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#1D4ED8';
        for (const stroke of paths) {
          if (!Array.isArray(stroke) || !stroke.length) continue;
          ctx.beginPath();
          const [x0, y0] = stroke[0];
          ctx.moveTo(x0 * cv.width, y0 * cv.height);
          if (stroke.length === 1) {
            ctx.lineTo(x0 * cv.width + 0.1, y0 * cv.height + 0.1);
          } else {
            for (let i = 1; i < stroke.length; i++) {
              const [xi, yi] = stroke[i];
              ctx.lineTo(xi * cv.width, yi * cv.height);
            }
          }
          ctx.stroke();
        }
      };
      if (ctx) {
        ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#1D4ED8';
        cv.addEventListener('pointerdown', e => {
          drawing = true;
          try { if (e.pointerId !== undefined) cv.setPointerCapture(e.pointerId); } catch {}
          const np = normPt(e);
          curStroke = [np];
          if (paths.length < 60) paths.push(curStroke);
          ctx.beginPath();
          ctx.moveTo(np[0] * cv.width, np[1] * cv.height);
          ctx.lineTo(np[0] * cv.width + 0.1, np[1] * cv.height + 0.1);
          ctx.stroke();
        });
        cv.addEventListener('pointermove', e => {
          if (!drawing || !curStroke) return;
          const np = normPt(e);
          const last = curStroke[curStroke.length - 1];
          const dx = np[0] - last[0], dy = np[1] - last[1];
          if (curStroke.length < 150 && (dx * dx + dy * dy) >= 0.000064) curStroke.push(np);
          ctx.lineTo(np[0] * cv.width, np[1] * cv.height);
          ctx.stroke();
        });
        const endStroke = () => {
          if (!drawing) return;
          drawing = false;
          curStroke = null;
          notify();
        };
        cv.addEventListener('pointerup', endStroke);
        cv.addEventListener('pointercancel', endStroke);
        cv.style.touchAction = 'none';
      }
      const note = h('input', {
        class: 'wisaa-input',
        placeholder: 'ملاحظة اختيارية أو تأكيد إتمام التتبع',
        oninput: () => notify(),
        onchange: () => notify(),
      });
      const el = h('div', {class: 'wisaa-stack'},
        q.letter ? h('p', {}, 'الحرف المستهدف: ', h('strong', {}, q.letter), q.strokeHint ? ' — ' + q.strokeHint : '') : null,
        cv,
        h('div', {class: 'wisaa-actions-row'}, h('button', {
          type: 'button',
          class: 'wisaa-btn wisaa-btn-ghost',
          onclick: () => { paths.length = 0; legacyStrokes = 0; ctx?.clearRect(0, 0, cv.width, cv.height); notify(); },
        }, 'مسح اللوحة')),
        note);
      const isAnswered = () => paths.length > 0 || legacyStrokes > 0 || Boolean(note.value.trim());
      const collect = () => {
        const count = paths.length || legacyStrokes;
        const noteText = note.value.trim();
        if (!count && !noteText) return null;
        return {completed: true, strokes: count, paths: paths.map(st => st.map(pt => [pt[0], pt[1]])), note: noteText};
      };
      const restore = val => {
        if (!val) return false;
        let restored = false;
        const rawPaths = Array.isArray(val) ? val : (Array.isArray(val.paths) ? val.paths : (Array.isArray(val.strokes) ? val.strokes : null));
        if (rawPaths && rawPaths.length) {
          paths.length = 0;
          for (const st of rawPaths.slice(0, 60)) {
            if (!Array.isArray(st) || !st.length) continue;
            const cleanSt = [];
            for (const p of st.slice(0, 150)) {
              if (Array.isArray(p) && p.length >= 2 && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1]))) {
                cleanSt.push([clamp01(Number(p[0])), clamp01(Number(p[1]))]);
              } else if (p && typeof p === 'object' && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y))) {
                cleanSt.push([clamp01(Number(p.x)), clamp01(Number(p.y))]);
              }
            }
            if (cleanSt.length) paths.push(cleanSt);
          }
          if (paths.length) { redraw(); restored = true; }
        } else if (typeof val === 'object' && Number(val.strokes) > 0) {
          legacyStrokes = Number(val.strokes);
          restored = true;
        }
        if (typeof val === 'object' && !Array.isArray(val) && typeof val.note === 'string' && val.note.trim()) {
          note.value = val.note;
          restored = true;
        }
        return restored;
      };
      return {el, collect, restore, isAnswered};
    }

    if (Array.isArray(q.options) && q.options.length) {
      const name = prefix + '-opt';
      const inputs = [];
      const fs = h('fieldset', {class: 'wisaa-options'},
        h('legend', {class: 'wisaa-sr-only'}, 'الخيارات'),
        createListeningAudioControl(q, prefix),
        ...q.options.map((o, i) => {
          const inp = h('input', {
            type: q.type === 'multi_select' ? 'checkbox' : 'radio',
            name,
            value: o.id || String(i),
            onchange: () => notify(),
          });
          inputs.push(inp);
          return h('label', {class: 'wisaa-option'}, inp, o.media ? mediaImg(o.media) : null, h('span', {}, mathFrag(o.text ?? o.label ?? (typeof o==='string' ? o : ''))));
        }));
      const isAnswered = () => inputs.some(i => i.checked);
      const collect = () => {
        const sel = inputs.filter(i => i.checked).map(i => i.value);
        return q.type === 'multi_select' ? (sel.length ? sel : null) : (sel[0] ?? null);
      };
      const restore = val => {
        if (val === undefined || val === null || val === '') return false;
        const want = Array.isArray(val) ? new Set(val.map(String)) : new Set([String(val)]);
        if (!want.size) return false;
        let restored = false;
        for (const inp of inputs) {
          const on = want.has(String(inp.value));
          inp.checked = on;
          if (on) restored = true;
        }
        if (!restored && Array.isArray(q.options)) {
          for (let i = 0; i < inputs.length; i++) {
            const optTxt = String(q.options[i]?.text ?? q.options[i] ?? '').trim();
            if (optTxt && want.has(optTxt)) { inputs[i].checked = true; restored = true; }
          }
        }
        return restored;
      };
      return {el: fs, collect, restore, isAnswered};
    }

    const inpAttrs = {
      class: 'wisaa-input',
      autocomplete: 'off',
      placeholder: q.unit ? 'أدخل الإجابة (' + q.unit + ')' : 'اكتب إجابتك',
      oninput: () => notify(),
      onchange: () => notify(),
    };
    if (t === 'counting') inpAttrs.inputmode = 'numeric';
    const inp = h('input', inpAttrs);
    const isAnswered = () => Boolean(inp.value.trim());
    const collect = () => inp.value;
    const restore = val => {
      if (val === undefined || val === null) return false;
      const str = String(val);
      if (!str.trim()) return false;
      inp.value = str;
      return true;
    };
    const audioCtrl = createListeningAudioControl(q, prefix);
    const lbl = h('label', {}, 'إجابتك' + (q.unit ? ' (الوحدة: ' + q.unit + ')' : ''), inp);
    return {el: audioCtrl ? h('div', {class: 'wisaa-stack'}, audioCtrl, lbl) : lbl, collect, restore, isAnswered};
  }
  const LEARN_PENDING_KEY = 'wisaa_learn_pending_v1';
  function readLearnPending() {
    try { const raw = JSON.parse(sessionStorage.getItem(LEARN_PENDING_KEY) || 'null'); return raw && typeof raw === 'object' ? raw : null; }
    catch { return null; }
  }
  function saveLearnPending(val) {
    try { if (val) sessionStorage.setItem(LEARN_PENDING_KEY, JSON.stringify(val)); else sessionStorage.removeItem(LEARN_PENDING_KEY); } catch {}
  }
  function learnAttemptKey(itemId, response, wasAssisted) {
    const raw = String(itemId || '') + '|' + JSON.stringify(response ?? '') + '|' + (wasAssisted ? '1' : '0');
    let h1 = 2166136261, h2 = 0x811c9dc5;
    for (let i = 0; i < raw.length; i++) {
      const c = raw.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 16777619);
      h2 = Math.imul(h2 ^ (c + i), 2246822519);
    }
    return 'lp_' + (h1 >>> 0).toString(36) + '_' + (h2 >>> 0).toString(36) + '_' + raw.length.toString(36);
  }
  function openItem(id) {
    current = items.find(q => q.id === id) || items[0]; assisted = false; pendingAttempt = null;
    if (!current) return show('learn-question', h('p', {}, 'لا توجد أسئلة متاحة.'));
    try { localStorage.setItem('wisaa_learn_last', JSON.stringify({itemId: current.id, at: Date.now()})); } catch {}
    const ctrl = createQuestionInput(current, 'learn-' + current.id);
    activeControl = ctrl;
    activeCollector = ctrl.collect;
    show('learn-question', h('p', {class: 'wisaa-muted'}, (current.nameAr || current.type) + ' (' + (items.findIndex(x => x.id === current.id) + 1) + ' / ' + items.length + ')'),
      h('h2', {class: 'wisaa-question-stem'}, mathFrag(current.stem)),
      current.media ? mediaImg(current.media) : null,
      current.passage ? h('p', {class: 'wisaa-passage'}, current.passage) : null,
      ctrl.el);
    ['learn-hint-btn', 'learn-submit-btn', 'learn-skip-btn'].forEach(b => { $(b).hidden = false; });
    const savedPending = readLearnPending();
    if (savedPending && savedPending.itemId === current.id) {
      pendingAttempt = savedPending;
      assisted = Boolean(savedPending.assisted);
      if (typeof ctrl.restore === 'function') ctrl.restore(savedPending.response);
      show('learn-feedback', alertBox('تمت استعادة إجابتك غير المرسلة بعد انقطاع الاتصال؛ اضغط «تحقق» لإتمام الإرسال دون تكرار.', 'ok'));
    } else {
      show('learn-feedback');
    }
  }
  async function ensureLearnSession(showAccountFn) {
    if (items.length) return true;
    const r = await api('/api/wisaa/learn/start', {method: 'POST', body: {}});
    if (!r.ok) { show('learn-question', fail(r)); return false; }
    showAccountFn?.(Boolean(r.data.claimed));
    items = Array.isArray(r.data.items) ? r.data.items : [];
    return true;
  }
  async function refreshQueue({probe = false, onOpenItem = null} = {}) {
    const r = await api(probe ? '/api/wisaa/learn/queue?probe=1' : '/api/wisaa/learn/queue');
    if (!r.ok) return;
    const d = r.data || {};
    if (probe && d.active === false) return;
    const notebook = Array.isArray(d.notebook) ? d.notebook : [];
    const due = Array.isArray(d.due) ? d.due : notebook.filter(x => x && x.due);
    const openTarget = async id => {
      if (typeof onOpenItem === 'function') return onOpenItem(id);
      if (!items.some(q => q.id === id)) await ensureLearnSession();
      openItem(id);
    };
    if (d.nextStep) {
      show('learn-next', h('strong', {}, 'الخطوة التالية: '), d.nextStep.reasonAr, d.nextStep.itemId ? h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: () => openTarget(d.nextStep.itemId)}, 'افتح') : null);
    }
    const headerSummary = notebook.length
      ? h('p', {class: 'wisaa-muted', 'data-notebook-count': String(notebook.length)},
          'دفتر الأخطاء والمراجعة (' + arNum(notebook.length) + ')' + (due.length ? ' · مستحق الآن: ' + arNum(due.length) : ' · لا مراجعات متأخرة اليوم'))
      : null;
    show('learn-queue', notebook.length ? [headerSummary, ...notebook.map(n => {
      const note = h('input', {class: 'wisaa-input', placeholder: 'ماذا فهمت؟', 'aria-label': 'ملاحظتي'}); note.value = n.note || '';
      return h('div', {class: 'wisaa-subcard', 'data-notebook-item': String(n.itemId || '')}, h('strong', {}, n.stem), h('span', {class: 'wisaa-badge'}, (d.states && d.states[n.state]) || n.state), n.due ? h('span', {class: 'wisaa-badge'}, 'مستحق الآن') : h('span', {class: 'wisaa-muted'}, ' موعد المراجعة: ' + new Date(n.dueAt).toLocaleDateString('ar-SA')),
        h('p', {class: 'wisaa-muted'}, n.causeHypothesisAr), note, h('div', {class: 'wisaa-actions-row'}, h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: () => api('/api/wisaa/learn/note', {method: 'POST', body: {itemId: n.itemId, note: note.value}})}, 'احفظ ملاحظتي'), h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: () => openTarget(n.itemId)}, 'راجع')));
    })] : [h('p', {class: 'wisaa-muted'}, 'لا توجد أخطاء مسجلة بعد.')]);
  }
  if (page === 'learn') {
    const accountLink = h('div', {id:'learn-account-link',class:'wisaa-subcard',role:'status',hidden:true});
    $('learn-start-btn').insertAdjacentElement('afterend', accountLink);
    function showLearningAccount(claimed) {
      accountLink.hidden = false;
      if (claimed) { accountLink.replaceChildren(h('p', {}, 'دفتر التعلم مرتبط بحسابك. سجّل الدخول بالحساب نفسه على جهاز آخر ثم افتح التعلم لاستعادة محاولاتك ومراجعاتك.')); return; }
      const button = h('button', {type:'button',class:'wisaa-btn wisaa-btn-secondary',onclick:async () => {
        busy(button,true);
        const result = await api('/api/wisaa/learn/claim', {method:'POST',body:{}});
        busy(button,false);
        if (result.ok) { showLearningAccount(true); return; }
        accountLink.replaceChildren(fail(result), h('p', {}, 'الربط يحتاج حسابًا مسجلًا؛ لا يمكن الاستعادة باسم المتعلم وحده.'), h('a', {href:loginHref('/wisaa/learn'),class:'wisaa-btn wisaa-btn-primary'}, 'سجّل الدخول ثم اربط الدفتر'));
      }}, 'اربط دفتر هذا المتصفح بحسابي');
      accountLink.replaceChildren(h('p', {}, 'محاولاتك محفوظة لجلسة هذا المتصفح. اربط الدفتر بحساب مسجل لاستعادته من جهاز آخر. لا يدمج هذا الإجراء درجات الاختبارات المدرسية.'), button);
    }
    const openFromNotebook = async id => {
      if (!items.some(q => q.id === id)) {
        const ok = await ensureLearnSession(showLearningAccount);
        if (!ok) return;
      }
      openItem(id);
    };
    refreshQueue({probe: true, onOpenItem: openFromNotebook});
    $('learn-start-btn').addEventListener('click', async () => {
      const r = await api('/api/wisaa/learn/start', {method: 'POST', body: {}});
      if (!r.ok) return show('learn-question', fail(r));
      showLearningAccount(Boolean(r.data.claimed));
      items = r.data.items; await refreshQueue({onOpenItem: openFromNotebook});
      const savedPending = readLearnPending();
      let last = null; try { last = JSON.parse(localStorage.getItem('wisaa_learn_last') || 'null'); } catch {}
      openItem(savedPending?.itemId || last?.itemId || items[0]?.id);
    });
    $('learn-hint-btn').addEventListener('click', () => { if (drawer) { drawer.hidden = false; fab?.setAttribute('aria-expanded', 'true'); } learnerHelp(); });
    $('learn-skip-btn').addEventListener('click', () => { const i = items.findIndex(q => q.id === current.id); openItem(items[(i + 1) % items.length].id); });
    $('learn-submit-btn').addEventListener('click', async e => {
      const response = activeCollector ? activeCollector() : '';
      const hasAnswer = activeControl && typeof activeControl.isAnswered === 'function'
        ? activeControl.isAnswered()
        : !(response === undefined || response === null || response === '' || (Array.isArray(response) && !response.length));
      if (!hasAnswer || response === undefined || response === null || response === '' || (Array.isArray(response) && !response.length)) return show('learn-feedback', alertBox('اختر أو اكتب إجابة أولًا.'));
      const detKey = learnAttemptKey(current.id, response, assisted);
      const saved = pendingAttempt || readLearnPending();
      pendingAttempt = (saved && saved.itemId === current.id && saved.clientAttemptKey === detKey)
        ? saved
        : {id: detKey, clientAttemptKey: detKey, itemId: current.id, response, assisted};
      saveLearnPending(pendingAttempt);
      const btn = e.currentTarget;
      busy(btn, true);
      let r;
      try {
        r = await api('/api/wisaa/learn/attempt', {method: 'POST', body: {clientAttemptId: pendingAttempt.id, clientAttemptKey: pendingAttempt.clientAttemptKey, itemId: current.id, response, assisted, mode: 'practice'}});
      } finally {
        busy(btn, false);
      }
      if (!r.ok) return show('learn-feedback', fail(r), r.status === 0 ? h('p', {class: 'wisaa-muted'}, 'إجابتك محفوظة على هذا الجهاز حتى بعد إعادة التحميل؛ اضغط «تحقق» مرة أخرى عند عودة الاتصال، ولن تُحتسب مرتين.') : null);
      pendingAttempt = null;
      saveLearnPending(null);
      const d = r.data;
      show('learn-feedback', alertBox(d.correct ? (d.assisted ? 'صحيح بعد مساعدة — سجلناه «نجح بمساعدة».' : 'صحيح.') : 'غير صحيح بعد — أُضيف إلى دفتر الأخطاء بموعد مراجعة.', d.correct ? 'ok' : 'warn'), d.explanation ? h('p', {}, 'الشرح: ' + d.explanation) : null);
      refreshQueue();
    });
    // Writing coach: 6-stage D1-persisted Arabic/English coach with transparent located rules (not AI grade or AI detector).
    let activeDraftId = null;
    $('learn-writing-check-btn').addEventListener('click', async () => {
      const r = await api('/api/wisaa/writing/evaluate', {method: 'POST', body: {lang: $('learn-writing-lang')?.value || 'ar', currentText: valOrSample('learn-writing-draft'), promptTitle: valOrSample('learn-writing-title')}});
      if (!r.ok) return show('learn-writing-output', fail(r));
      const fb = r.data.feedback || {};
      const criteria = Object.values(fb.criteria || {});
      show('learn-writing-output',
        h('p', {class: 'wisaa-muted'}, fb.disclaimerAr || 'ملاحظات بقواعد معلنة محددة الموقع؛ لا تغيّر نصك ولا تمنح درجة آلية ولا تدّعي كشف الذكاء الاصطناعي.'),
        h('ul', {}, criteria.map(c => h('li', {}, (c.met ? '✓ ' : '• ') + (c.nameAr || c.nameEn || c.id || '') + ': ' + (c.feedbackAr || c.feedbackEn || '')))));
    });
    $('learn-writing-save-btn').addEventListener('click', async e => {
      const stage = $('learn-writing-stage')?.value || 'draft';
      const lang = $('learn-writing-lang')?.value || 'ar';
      const promptTitle = valOrSample('learn-writing-title') || 'مسودة كتابة';
      const text = valOrSample('learn-writing-draft');
      const btn = e.currentTarget;
      busy(btn, true);
      let r;
      try {
        r = activeDraftId
          ? await api('/api/wisaa/writing/drafts/' + encodeURIComponent(activeDraftId), {method: 'PATCH', body: {stage, currentText: text}})
          : await api('/api/wisaa/writing/drafts', {method: 'POST', body: {lang, promptTitle, stage: stage === 'understand' ? 'understand' : 'draft', currentText: text}});
      } finally {
        busy(btn, false);
      }
      if (!r.ok) return show('learn-writing-output', fail(r));
      activeDraftId = r.data.draft.id;
      show('learn-writing-output', alertBox('حُفظت المسودة على الخادم (المرحلة: ' + (r.data.draft.stageLabelAr || r.data.draft.stage) + ' · عدد التنقيحات: ' + (r.data.draft.revisions?.length || 1) + ').', 'ok'));
    });
    $('learn-writing-list-btn')?.addEventListener('click', async () => {
      const r = await api('/api/wisaa/writing/drafts');
      if (!r.ok) return show('learn-writing-output', fail(r));
      const list = Array.isArray(r.data.drafts) ? r.data.drafts : (r.data.drafts?.drafts || []);
      show('learn-writing-output', list.length ? h('ul', {}, list.map(d => h('li', {}, h('button', {type: 'button', class: 'wisaa-link-btn', onclick: () => { activeDraftId = d.id; $('learn-writing-title').value = d.promptTitle; $('learn-writing-lang').value = d.lang; $('learn-writing-stage').value = d.stage; $('learn-writing-draft').value = d.currentText; }}, d.promptTitle + ' [' + (d.stageLabelAr || d.stage) + ']')))) : h('p', {class: 'wisaa-muted'}, 'لا توجد مسودات محفوظة بعد.'));
    });
    $('diff-build-btn')?.addEventListener('click', async () => {
      const vocab = valOrSample('diff-vocab').split(/[,،]/).map(s => s.trim()).filter(Boolean);
      const r = await api('/api/wisaa/differentiate', {method: 'POST', body: {objective: valOrSample('diff-objective'), stem: valOrSample('diff-stem'), vocabulary: vocab}});
      if (!r.ok) return show('diff-out', fail(r));
      const d = r.data;
      const cards = [d.versions?.support, d.versions?.practice, d.versions?.enrichment].filter(Boolean);
      show('diff-out',
        h('p', {class: 'wisaa-muted'}, d.disclaimerAr || ''),
        d.readabilityFormulaPolicy?.noteAr ? h('p', {class: 'wisaa-muted'}, d.readabilityFormulaPolicy.noteAr) : null,
        h('div', {class: 'wisaa-diff-grid'}, cards.map(v => h('div', {class: 'wisaa-subcard'},
          h('strong', {}, v.labelAr || v.tier), h('p', {}, v.prompt || v.stem),
          h('p', {class: 'wisaa-muted'}, 'الهدف المشترك: ' + (v.objective || d.objective)),
          v.hint ? h('p', {class: 'wisaa-muted'}, 'تلميح: ' + v.hint) : null,
          Array.isArray(v.steps) && v.steps.length ? h('ul', {}, v.steps.map(s => h('li', {}, s))) : null))));
    });
  }

  // ---------- student exam (/wisaa/exam) ----------
  if (page === 'exam') {
    document.querySelectorAll('[data-teacher-only]').forEach(el => { el.hidden = true; });
    document.querySelectorAll('[data-wisaa-key-panel], .wisaa-key-reveal').forEach(el => { el.replaceChildren(); el.hidden = true; });
    try { sessionStorage.removeItem('wisaa_create_print_v1'); } catch {}

    const qs = new URLSearchParams(location.search);
    const urlCode = (qs.get('code') || '').trim().toUpperCase();
    const urlForm = (qs.get('form') || '').trim();
    if (urlCode && $('exam-code')) $('exam-code').value = urlCode;
    let activeExam = null, collectors = [], timerId = null, draftSyncTimer = null, submitted = false, submitting = false;
    let activeClientSubId = null, activeDraftKey = null, activeStartedAt = null, activeEndsAt = null, activeStudentKey = null;
    let syncing = null, dirty = false, localSaved = false, localVersion = 0, waitingServerVersion = null;
    let serverSkewMs = 0, serverSyncAvailable = false, examJumpBtns = [], currentExamIdx = 0, activeDraftVersion = 0, draftConflictPending = false;
    const examDeviceId = (() => {
      try {
        let id = sessionStorage.getItem('wisaa_exam_device_id');
        if (!id) { id = 'dev_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8); sessionStorage.setItem('wisaa_exam_device_id', id); }
        return id;
      } catch { return 'dev_' + Math.random().toString(36).slice(2, 8); }
    })();

    // Keep the viewer outside the input label. Inspecting a drawing must
    // never select, clear or save an answer. Follow the displayed order.
    function enableExamFigures(card, slot) {
      const images = [...card.querySelectorAll('img.wisaa-media-img')];
      if (!images.length || typeof HTMLDialogElement === 'undefined') return;
      const title = 'صور السؤال ' + arNum(slot);
      const trigger = h('button', {
        type:'button', class:'wisaa-btn wisaa-btn-secondary wexam-figures', 'aria-haspopup':'dialog',
        'aria-label':'تكبير ' + title,
        onclick: () => {
          const tray = h('div', {class:'wexam-figure-body', tabindex:'0', role:'region', 'aria-label':title});
          for (const img of images) {
            if (!card.contains(img)) continue;
            const label = img.closest('.wisaa-option');
            const options = [...card.querySelectorAll('.wisaa-option')];
            const index = label ? options.indexOf(label) : -1;
            const copy = h('img', {alt:img.alt,src:img.src,
              onerror:e=>e.currentTarget.replaceWith(alertBox('تعذّر تحميل الرسم. راجع المعلّم قبل الإجابة.'))});
            tray.append(h('figure', {}, index < 0 ? null : h('figcaption', {}, 'الخيار ' + arNum(index+1)), copy));
          }
          if (!tray.childElementCount) { uiAlert('تعذّر عرض الصور. راجع المعلّم قبل الإجابة.'); return; }
          const dlg = h('dialog', {class:'wexam-viewer', 'aria-label':title});
          const scale = h('button', {type:'button',class:'wisaa-btn wisaa-btn-secondary', 'aria-pressed':'false',
            onclick: () => {
              const large = tray.classList.toggle('is-large');
              scale.setAttribute('aria-pressed', String(large));
              scale.textContent = large ? 'تصغير' : 'تكبير ×٢';
            }}, 'تكبير ×٢');
          const close = h('button', {type:'button', class:'wisaa-btn wisaa-btn-primary', onclick:()=>dlg.close()}, 'إغلاق');
          dlg.append(h('div',{class:'wexam-viewer-bar'},h('strong',{},title),scale,close),tray);
          dlg.addEventListener('close', () => {
            dlg.remove();
            if (trigger.isConnected && !trigger.disabled) trigger.focus({preventScroll:true});
          }, {once:true});
          document.body.append(dlg);
          dlg.showModal();
          close.focus({preventScroll:true});
        }
      }, images.length === 1 ? 'تكبير الصورة' : 'عرض الصور بحجم أكبر');
      card.querySelector('.wisaa-question-stem').after(trigger);
    }

    function revealExamQuestion(card) {
      if (!card) return;
      const top = document.querySelector('.wisaa-app-top')?.getBoundingClientRect().height || 0;
      const progress = $('exam-progress-wrap')?.getBoundingClientRect().height || 0;
      const margin = Math.max(72,top) + progress + 12;
      window.scrollTo({top: Math.max(0,window.scrollY + card.getBoundingClientRect().top - margin),
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
    }

    function lockSubmittedExamUi() {
      const submitBtn = $('exam-submit-btn');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.hidden = true;
        submitBtn.setAttribute('aria-hidden', 'true');
        if (submitBtn.parentElement && submitBtn.parentElement.classList.contains('wisaa-actions-row')) {
          submitBtn.parentElement.hidden = true;
        }
      }
      const qBox = $('exam-questions');
      if (qBox) {
        qBox.querySelectorAll('input, select, textarea, button').forEach(el => {
          el.disabled = true;
          el.setAttribute('aria-disabled', 'true');
        });
      }
    }

    function renderCommittedExamReceipt(d) {
      submitted = true;
      submitting = false;
      clearTimeout(draftSyncTimer);
      clearInterval(timerId);
      if (activeDraftKey) {
        try { localStorage.removeItem(activeDraftKey); } catch {}
        try { sessionStorage.removeItem(activeDraftKey); } catch {}
      }
      setExamSyncState('submitted');
      lockSubmittedExamUi();
      const timerEl = $('exam-timer');
      if (timerEl) timerEl.textContent = 'تم إغلاق التسليم بنجاح';
      const isPendingManual = d.scoreStatus === 'pending_manual' || d.status === 'partially_graded_pending_manual' || Number(d.pendingManualCount || 0) > 0;
      const submittedTimeStr = d.submittedAt ? new Date(d.submittedAt).toLocaleString('ar-SA') : '';
      const headerMsg = d.replayed ? 'سبق تسليم هذا الاختبار. احتفظنا بإجابتك الأولى.' : 'تم تسليم الاختبار بنجاح';
      const lines = [
        alertBox(headerMsg, 'ok'),
        submittedTimeStr ? h('p', {class:'wisaa-muted'}, 'وقت التسليم ' + submittedTimeStr) : null,
        !d.replayed && d.noteAr && d.noteAr !== 'تم تسليم الاختبار وتصحيحه آليًا بالكامل.' ? h('p', {}, d.noteAr) : null,
      ];
      if (isPendingManual) {
        lines.push(alertBox('بانتظار التصحيح اليدوي — النتيجة المعروضة للأجزاء المصححة آليًا مؤقتة وليست الدرجة النهائية حتى يعتمد المعلم تصحيح الأسئلة المقالية.', 'warn'));
        if (!d.restricted) {
          lines.push(h('p', {}, (d.autoGradedPoints !== null && d.autoGradedPoints !== undefined ? ('المصحح آليًا (مؤقت): ' + d.autoGradedPoints + ' / ' + d.autoGradedMaxPoints + ' · ') : '') + 'بانتظار التصحيح اليدوي للمعلم: ' + (d.pendingManualCount || 0) + ' بند (' + (d.pendingManualMaxPoints ?? 0) + ' درجة — لا تُحتسب صفرًا).'));
        }
      } else if (!d.restricted && d.earned !== null && d.earned !== undefined) {
        lines.push(h('p', {}, h('strong', {}, 'الدرجة النهائية ', h('bdi',{dir:'ltr'},d.earned + ' / ' + d.maxPoints + (d.percent !== null && d.percent !== undefined ? ' (' + d.percent + '%)' : '')))));
      }
      if (d.submissionId) lines.push(h('details', {class:'wisaa-muted'},
        h('summary', {}, 'عرض رقم الإيصال'), h('bdi', {dir:'ltr'}, String(d.submissionId))));
      show('exam-result', h('div', {
        id: 'exam-receipt', tabindex:'-1',
        class: 'wisaa-subcard wisaa-exam-receipt',
        role: 'status',
        'data-submission-id': String(d.submissionId || ''),
        'data-replayed': String(Boolean(d.replayed)),
      }, ...lines));
      const receipt = $('exam-receipt');
      receipt?.focus({preventScroll:true});
      receipt?.scrollIntoView({block:'center',behavior:'instant'});
    }

    function isExamAnswered(c) {
      if (c && typeof c.isAnswered === 'function') return Boolean(c.isAnswered());
      const v = c.collect();
      if (v === undefined || v === null || v === '') return false;
      if (Array.isArray(v)) return v.length > 0;
      if (typeof v === 'object') {
        if ('completed' in v) return Boolean(v.completed);
        return Object.values(v).some(x => (Array.isArray(x) ? x.length > 0 : Boolean(String(x ?? '').trim())));
      }
      return Boolean(String(v).trim());
    }

    function ensureExamSyncBadge() {
      let badge = $('exam-sync-badge');
      if (badge) return badge;
      const chipsRow = $('exam-form-badge')?.parentElement;
      if (!chipsRow) return null;
      badge = h('span', {id: 'exam-sync-badge', class: 'wisaa-badge', role: 'status', 'aria-live': 'polite'});
      chipsRow.append(badge);
      return badge;
    }
    function setExamSyncState(state) {
      const badge = ensureExamSyncBadge();
      if (!badge) return;
      if (state === 'submitted') {
        badge.className = 'wisaa-badge wisaa-badge--emerald';
        badge.textContent = 'تم التسليم المؤكد';
      } else if (state === 'synced') {
        badge.className = 'wisaa-badge wisaa-badge--teal';
        badge.textContent = 'متزامن مع الخادم';
      } else {
        badge.className = 'wisaa-badge wisaa-badge--amber';
        badge.textContent = localSaved ? 'محفوظ محليًا على جهازك' : 'لم يكتمل الحفظ. أبقِ الصفحة مفتوحة.';
        if (!localSaved) state='unsaved';
      }
      badge.dataset.syncState = state;
    }

    function syncExamProgress() {
      const wrap = $('exam-progress-wrap');
      const rail = $('exam-jump-rail');
      if (!collectors.length || !wrap || !rail) return;
      let done = 0;
      collectors.forEach((c, idx) => {
        const ans = isExamAnswered(c);
        if (ans) done++;
        const jb = examJumpBtns[idx];
        if (jb) {
          jb.classList.toggle('is-answered', ans);
          jb.classList.toggle('is-current', idx === currentExamIdx);
          jb.setAttribute('aria-current', idx === currentExamIdx ? 'step' : 'false');
        }
      });
      const pct = Math.round((done / collectors.length) * 100);
      const fill = wrap.querySelector('.wexam-progress-fill');
      const lbl = wrap.querySelector('.wexam-progress-label');
      if (fill) fill.style.inlineSize = pct + '%';
      if (lbl) lbl.textContent = 'أجبت عن ' + arNum(done) + ' من ' + arNum(collectors.length) + ' (' + arNum(pct) + '٪)';
    }

    function examDraftStorageKey(code, studentName, formCode) {
      return 'wisaa_exam_draft_v1:' + String(code || '').toUpperCase() + ':' + String(formCode || '') + ':' + String(studentName || '').trim().toLowerCase();
    }
    function collectExamAnswers() {
      const answers = {};
      for (const c of collectors) answers[c.questionId] = c.collect();
      return answers;
    }
    function reviewConflict(serverDraft,version,message) {
      draftConflictPending=true;
      waitingServerVersion=version;
      clearTimeout(draftSyncTimer);
      $('exam-submit-btn').disabled=true;
      setExamSyncState('local');
      const serverAnswers=serverDraft?.answers || {};
      const answerCount=Object.values(serverAnswers).filter(v=>v!==null && v!=='' && v!==undefined).length;
      const remote = h('button',{type:'button',class:'wisaa-btn wisaa-btn-secondary',onclick:()=>{
        // Rebuild controls so blank/removed answers in the chosen snapshot
        // never retain the other window's input or private collector state.
        collectors.forEach((c,i)=>{
          const ctrl=createQuestionInput(activeExam.selectedForm.items[i],'exam-'+activeExam.shareCode+'-'+i,()=>persistExamDraft());
          c.el.replaceWith(ctrl.el);
          Object.assign(c,{el:ctrl.el,collect:ctrl.collect,restore:ctrl.restore,isAnswered:ctrl.isAnswered});
        });
        restoreExamDraftIntoDom($('exam-questions'),serverAnswers);
        localVersion=activeDraftVersion=version;
        dirty=draftConflictPending=false;
        waitingServerVersion=null;
        $('exam-submit-btn').disabled=false;
        persistExamDraft(true);
        setExamSyncState('synced');
        show('exam-result',alertBox('استعدت نسخة الخادم. راجع الإجابات قبل التسليم.','ok'));
      }},'تحميل النسخة الأحدث من الخادم');
      const mine=h('button',{type:'button',class:'wisaa-btn wisaa-btn-ghost',onclick:async()=>{
        mine.disabled=remote.disabled=true;
        await syncDraftToServer(true);
        if (!draftConflictPending) show('exam-result',alertBox('حُفظت إجابات هذه النافذة. راجعها قبل التسليم.','ok'));
        else if (mine.isConnected) {
          mine.disabled=remote.disabled=false;
          show('exam-result',alertBox('تعذّر تأكيد الحفظ. حافظنا على النسختين، أعد المحاولة عند عودة الاتصال.','warn'),remote,mine);
        }
      }},'الاحتفاظ بإجابات هذا الجهاز واستبدال الخادم');
      show('exam-result',alertBox(message || 'توجد إجابات أحدث من نافذة أخرى. اختر نسخة واحدة قبل التسليم.','warn'),
        h('p',{},'عدد الإجابات على الخادم '+arNum(answerCount)+'، وفي هذه النافذة '+arNum(collectors.filter(isExamAnswered).length)+'.'),
        h('div',{class:'wisaa-actions-row wisaa-mt'},remote,mine));
      $('exam-result')?.scrollIntoView({block:'center'});
    }
    function syncDraftToServer(forceOverwrite=false) {
      if (!activeExam || submitted || submitting || !serverSyncAvailable || (draftConflictPending && !forceOverwrite)) return;
      if (syncing) return syncing;
      syncing=sendDraft(forceOverwrite).finally(()=>{syncing=null;});
      return syncing;
    }
    window.addEventListener('online',()=>{if(dirty)syncDraftToServer();});
    function getExamClientToken(shareCode) {
      const key = 'wisaa_exam_ctok:' + String(shareCode || '').toUpperCase();
      let tok = '';
      try { tok = sessionStorage.getItem(key) || ''; } catch {}
      if (!tok || !/^[A-Za-z0-9_-]{12,120}$/.test(tok)) {
        const bytes = new Uint8Array(18);
        try { if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes); else throw 0; }
        catch { for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256); }
        tok = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
        try { sessionStorage.setItem(key, tok); } catch {}
      }
      return tok;
    }
    function saveOfflineExamSnapshot(shareCode, data) {
      try { sessionStorage.setItem('wisaa_exam_paper_v1:' + String(shareCode || '').toUpperCase(), JSON.stringify(data)); } catch {}
    }
    function loadOfflineExamSnapshot(shareCode) {
      try { return JSON.parse(sessionStorage.getItem('wisaa_exam_paper_v1:' + String(shareCode || '').toUpperCase()) || 'null'); } catch { return null; }
    }
    async function sendDraft(forceOverwrite) {
      const studentName = ($('exam-student-name')?.value || '').trim();
      const studentRef = ($('exam-student-ref')?.value || '').trim() || undefined;
      if (studentName.length < 2) return;
      const snapshot=collectExamAnswers();
      const r = await api('/api/wisaa/assessments/join/' + encodeURIComponent(activeExam.shareCode) + '/draft', {
        method: 'POST',
        body: {
          studentName,
          studentRef,
          studentKey: activeStudentKey || undefined,
          clientToken: getExamClientToken(activeExam.shareCode),
          deviceId: examDeviceId,
          expectedDraftVersion: forceOverwrite ? waitingServerVersion : activeDraftVersion,
          formCode: activeExam.selectedForm.formCode,
          clientAttemptId: activeClientSubId,
          answers: snapshot,
          savedAt: Date.now(),
        },
      });
      if (submitted) return;
      if (r.ok && r.data?.conflict && r.data?.serverDraft) {
        if (JSON.stringify(snapshot) !== JSON.stringify(r.data.serverDraft.answers || {})) {
          reviewConflict(r.data.serverDraft,Number(r.data.serverDraftVersion),r.data.messageAr);
          return;
        }
      }
      if (r.ok && (r.data?.saved === true || r.data?.conflict)) {
        localVersion=activeDraftVersion=Number(r.data.serverDraftVersion ?? r.data.draftVersion);
        waitingServerVersion=null;
        draftConflictPending=false;
        if (!submitting) $('exam-submit-btn').disabled=false;
        dirty=JSON.stringify(snapshot)!==JSON.stringify(collectExamAnswers());
        persistExamDraft(true);
        setExamSyncState(dirty?'local':'synced');
        if(dirty && !submitting) {
          clearTimeout(draftSyncTimer);
          draftSyncTimer=setTimeout(syncDraftToServer,250);
        }
      } else if (r.status === 404 || r.status === 405 || r.status === 501) {
        serverSyncAvailable = false;
      } else {
        setExamSyncState('local');
      }
    }
    function persistExamDraft(skipServerSync = false) {
      syncExamProgress();
      if (!activeDraftKey || submitted) return;
      if (!skipServerSync) dirty=true;
      const value=JSON.stringify({
        clientAttemptId:activeClientSubId,clientSubmissionId:activeClientSubId,
        formCode:activeExam?.selectedForm?.formCode || '',
        startedAt:activeStartedAt, endsAt:activeEndsAt, draftVersion:localVersion,
        pending:dirty, answers:collectExamAnswers(), savedAt:Date.now(),
      });
      // Restore prefers the session snapshot. If this write exceeded session
      // quota, invalidate its older value only after durable local success.
      let inSession=false, onDevice=false;
      try { sessionStorage.setItem(activeDraftKey,value);inSession=true; } catch {}
      try { localStorage.setItem(activeDraftKey,value);onDevice=true; } catch {}
      if (!inSession && onDevice) {
        try { sessionStorage.removeItem(activeDraftKey); }
        catch { onDevice=false; } // A stale session may still shadow this save.
      }
      localSaved=inSession||onDevice;
      if (!skipServerSync) {
        setExamSyncState('local');
        if (serverSyncAvailable && !draftConflictPending) {
          clearTimeout(draftSyncTimer);
          draftSyncTimer = setTimeout(syncDraftToServer, 1200);
        }
      }
    }
    function restoreExamDraftIntoDom(container, savedAnswers) {
      if (!savedAnswers || typeof savedAnswers !== 'object') return false;
      let restoredAny = false;
      for (const c of collectors) {
        if (!Object.hasOwn(savedAnswers, c.questionId)) continue;
        const val = savedAnswers[c.questionId];
        if (val === undefined || val === null || val === '') continue;
        if (typeof c.restore === 'function' && c.restore(val)) restoredAny = true;
      }
      syncExamProgress();
      return restoredAny;
    }

    function startCountdown(endsAtMs, skewMs = 0) {
      clearInterval(timerId);
      const timerEl = $('exam-timer');
      if (!timerEl) return;
      const targetEnd = Number.isFinite(Number(endsAtMs)) && Number(endsAtMs) > 0
        ? Number(endsAtMs)
        : (Date.now() + skewMs + 30 * 60 * 1000);
      const tick = () => {
        const nowServer = Date.now() + (Number.isFinite(Number(skewMs)) ? Number(skewMs) : 0);
        const remSec = Math.max(0, Math.ceil((targetEnd - nowServer) / 1000));
        const m = String(Math.floor(remSec / 60)).padStart(2, '0');
        const s = String(remSec % 60).padStart(2, '0');
        timerEl.textContent = 'الوقت المتبقي: ' + m + ':' + s;
        if (remSec <= 0) { clearInterval(timerId); timerEl.textContent = 'انتهى وقت الاختبار المحدد من الخادم — سلّم الآن لتثبيت آخر إجاباتك المؤكدة'; }
      };
      tick();
      timerId = setInterval(tick, 1000);
    }

    async function loadExamPaper({btn = null, probeResume = false} = {}) {
      const code = ($('exam-code')?.value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      let studentName = ($('exam-student-name')?.value || '').trim();
      let studentRef = ($('exam-student-ref')?.value || '').trim() || undefined;
      const recoveryCode = probeResume ? '' : ($('exam-recovery-code')?.value || '').trim();
      if (!code) return probeResume ? null : show('exam-status', alertBox('أدخل رمز الاختبار أولًا.'));
      if (!probeResume && !recoveryCode && studentName.length < 2) return show('exam-status', alertBox('اكتب اسم الطالب (حرفان على الأقل) قبل فتح الاختبار.'));
      if (btn) busy(btn, true);
      if (!probeResume) show('exam-status', h('p', {class: 'wisaa-muted'}, 'جارٍ تحميل ورقة الاختبار…'));
      const path = '/api/wisaa/assessments/join/' + encodeURIComponent(code) + (urlForm ? '?form=' + encodeURIComponent(urlForm) : '');
      const clientToken = getExamClientToken(code);
      let r, startRes = null;
      try {
        startRes = await api('/api/wisaa/assessments/join/' + encodeURIComponent(code) + (recoveryCode ? '/recover' : '/start'), {
          method: 'POST',
          body: probeResume ? {resume: true, probe: true, clientToken, formCode: urlForm || undefined} : (recoveryCode ? {recoveryCode, clientToken} : {studentName, studentRef, clientToken, formCode: urlForm || undefined}),
        });
        if (probeResume && (!startRes.ok || startRes.data?.active === false || !startRes.data?.selectedForm)) return null;
        if (!startRes.ok && startRes.status === 0 && !probeResume) {
          const cachedPaper = loadOfflineExamSnapshot(code);
          if (cachedPaper && cachedPaper.selectedForm) {
            r = {ok: true, status: 200, data: cachedPaper};
            if (!studentName && cachedPaper._studentName) {
              studentName = cachedPaper._studentName;
              studentRef = cachedPaper._studentRef || undefined;
              if ($('exam-student-name')) $('exam-student-name').value = studentName;
              if ($('exam-student-ref')) $('exam-student-ref').value = studentRef || '';
            }
          } else {
            r = startRes;
          }
        } else if (startRes.ok && startRes.data?.selectedForm) {
          r = {ok: true, status: startRes.status, data: startRes.data};
        } else if (startRes.ok) {
          const formQ = startRes.data?.formCode ? ('?form=' + encodeURIComponent(startRes.data.formCode)) : (urlForm ? '?form=' + encodeURIComponent(urlForm) : '');
          r = await api('/api/wisaa/assessments/join/' + encodeURIComponent(code) + formQ);
        } else if (startRes.status === 404 && (startRes.data?.error === 'assessment_not_found' || startRes.data?.error === 'assessment_not_published')) {
          r = startRes;
        } else if (startRes.status === 404 || startRes.status === 405 || startRes.status === 501) {
          r = await api(path);
        } else {
          r = startRes;
        }
      } finally {
        if (btn) busy(btn, false);
      }
      if (!r.ok) return probeResume ? null : show('exam-status', fail(r));
      if (r.ok && r.data?.selectedForm) {
        saveOfflineExamSnapshot(code, {
          shareCode: r.data.shareCode || code,
          title: r.data.title,
          durationMinutes: r.data.durationMinutes,
          policy: r.data.policy,
          selectedForm: r.data.selectedForm,
          studentKey: startRes?.data?.studentKey || r.data.studentKey || undefined,
          startedAt: startRes?.data?.startedAt || r.data.startedAt || undefined,
          endsAt: startRes?.data?.endsAt || r.data.endsAt || undefined,
          _studentName: studentName || startRes?.data?.studentName || '',
          _studentRef: studentRef || startRes?.data?.studentRef || '',
        });
      }
      if((recoveryCode || probeResume) && startRes?.ok && startRes.data?.studentName){
        studentName=startRes.data.studentName;studentRef=startRes.data.studentRef || undefined;
        if($('exam-student-name')) $('exam-student-name').value=studentName;
        if($('exam-student-ref')) $('exam-student-ref').value=studentRef || '';
        if(recoveryCode && $('exam-recovery-code')) $('exam-recovery-code').value='';
      }
      activeExam = r.data;
      submitted = false;
      submitting = false;
      draftConflictPending = false;
      activeDraftVersion = Number(startRes?.data?.draftVersion || startRes?.data?.lastDraft?.draftVersion || 0);
      clearTimeout(draftSyncTimer);
      const submitBtnEl = $('exam-submit-btn');
      if (submitBtnEl) {
        submitBtnEl.hidden = false;
        submitBtnEl.removeAttribute('aria-hidden');
        if (submitBtnEl.parentElement && submitBtnEl.parentElement.classList.contains('wisaa-actions-row')) {
          submitBtnEl.parentElement.hidden = false;
        }
      }
      const form = activeExam.selectedForm;
      if (!form || !Array.isArray(form.items) || !form.items.length) {
        return show('exam-status', alertBox('لا توجد أسئلة متاحة في هذا النموذج.'));
      }
      const durationMs = Math.max(60000, Math.round(Number(activeExam.durationMinutes || 30) * 60 * 1000));
      serverSyncAvailable = Boolean(startRes && startRes.ok && startRes.data && Number.isFinite(Number(startRes.data.endsAt)));
      const sd = serverSyncAvailable ? startRes.data : null;
      activeStudentKey = sd?.studentKey || null;
      serverSkewMs = sd && Number.isFinite(Number(sd.serverNow)) ? (Number(sd.serverNow) - Date.now()) : 0;

      activeDraftKey = examDraftStorageKey(activeExam.shareCode, activeStudentKey || studentName, form.formCode) + ':' + String(sd?.startedAt || studentRef || '');
      let localDraft = null;
      try { localDraft=JSON.parse(sessionStorage.getItem(activeDraftKey)||'null'); } catch {}
      if(!localDraft) try { localDraft=JSON.parse(localStorage.getItem(activeDraftKey)||'null'); } catch {}

      const srvEndsAt = sd && Number.isFinite(Number(sd.endsAt)) && Number(sd.endsAt) > 0 ? Number(sd.endsAt) : null;
      const srvStartedAt = sd && Number.isFinite(Number(sd.startedAt)) && Number(sd.startedAt) > 0 ? Number(sd.startedAt) : null;
      const locEndsAt = localDraft && Number.isFinite(Number(localDraft.endsAt)) && Number(localDraft.endsAt) > 0 ? Number(localDraft.endsAt) : null;
      const locStartedAt = localDraft && Number.isFinite(Number(localDraft.startedAt)) && Number(localDraft.startedAt) > 0 ? Number(localDraft.startedAt) : null;

      if (srvEndsAt) {
        activeEndsAt = srvEndsAt;
        activeStartedAt = srvStartedAt || (srvEndsAt - durationMs);
      } else if (locEndsAt) {
        activeEndsAt = locEndsAt;
        activeStartedAt = locStartedAt || (locEndsAt - durationMs);
        serverSkewMs = 0;
      } else {
        activeStartedAt = Date.now();
        activeEndsAt = activeStartedAt + durationMs;
        serverSkewMs = 0;
      }

      const candId = (localDraft && (localDraft.clientAttemptId || localDraft.clientSubmissionId)) || (sd && (sd.clientAttemptId || sd.attemptId)) || '';
      activeClientSubId = (typeof candId === 'string' && /^[A-Za-z0-9_-]{8,80}$/.test(candId))
        ? candId
        : ('esub_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10));

      show('exam-status');
      $('exam-join-card').hidden = true;
      $('exam-paper').hidden = false;
      $('exam-title').textContent = activeExam.title;
      $('exam-form-badge').textContent = form.labelAr || form.formCode;
      $('exam-count-badge').textContent = form.questionCount + ' سؤال · ' + form.totalPoints + ' درجة';
      $('exam-restricted-note').hidden = !activeExam.policy?.restricted;
      startCountdown(activeEndsAt, serverSkewMs);
      collectors = [];
      examJumpBtns = [];
      currentExamIdx = 0;
      const cards = form.items.map((item, idx) => {
        const ctrl = createQuestionInput(item, 'exam-' + activeExam.shareCode + '-' + idx, () => persistExamDraft());
        collectors.push({questionId: item.questionId, collect: ctrl.collect, restore: ctrl.restore, isAnswered: ctrl.isAnswered, el: ctrl.el});
        const card = h('article', {class: 'wisaa-subcard wisaa-exam-item', id: 'exam-q-' + idx},
          h('p', {class: 'wisaa-muted'}, 'السؤال ' + item.slot + ' من ' + form.questionCount + ' · ' + item.points + ' درجة'),
          h('h3', {class: 'wisaa-question-stem'}, mathFrag(item.stem)),
          item.media ? mediaImg(item.media) : null,
          item.passage ? h('p', {class: 'wisaa-passage'}, typeof item.passage==='string' ? item.passage : [item.passage.title,item.passage.text || item.passage.body].filter(Boolean).join('\n')) : null,
          ctrl.el);
        enableExamFigures(card, item.slot);
        card.addEventListener('focusin', () => { currentExamIdx = idx; syncExamProgress(); });
        card.addEventListener('click', () => { currentExamIdx = idx; syncExamProgress(); });
        return card;
      });
      show('exam-questions', cards);
      const progWrap = $('exam-progress-wrap');
      const jumpRail = $('exam-jump-rail');
      if (progWrap && jumpRail) {
        const fill = h('span', {class: 'wexam-progress-fill'});
        fill.style.inlineSize = '0%';
        show(progWrap,
          h('div', {class: 'wexam-progress-head'},
            h('strong', {class: 'wexam-progress-label'}, 'أجبت عن ٠ من ' + arNum(form.items.length)),
            h('span', {class: 'wisaa-muted'}, 'انقر رقم أي سؤال للانتقال السريع')),
          h('div', {class: 'wexam-progress-track', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(form.items.length)}, fill));
        progWrap.hidden = false;
        examJumpBtns = form.items.map((item, idx) => h('button', {
          type: 'button',
          class: 'wexam-jump-btn' + (idx === 0 ? ' is-current' : ''),
          'aria-label': 'الانتقال إلى السؤال ' + item.slot,
          onclick: () => {
            currentExamIdx = idx;
            syncExamProgress();
            revealExamQuestion($('exam-q-' + idx));
          },
        }, arNum(item.slot)));
        show(jumpRail, examJumpBtns);
        jumpRail.hidden = false;
      }

      const srvDraftObj = sd && sd.lastDraft && typeof sd.lastDraft === 'object' ? sd.lastDraft : null;
      const srvAnswers = srvDraftObj ? (srvDraftObj.answers && typeof srvDraftObj.answers === 'object' ? srvDraftObj.answers : srvDraftObj) : null;
      const locAnswers = localDraft && localDraft.answers && typeof localDraft.answers === 'object' ? localDraft.answers : null;
      // Timestamps cannot determine ownership across skewed devices.
      // Restore a whole snapshot, including answers that were cleared.
      dirty=Boolean(locAnswers && localDraft.pending && JSON.stringify(locAnswers)!==JSON.stringify(srvAnswers));
      localVersion=dirty ? Number(localDraft.draftVersion || 0) : activeDraftVersion;
      const chosen=dirty || !serverSyncAvailable ? locAnswers : srvAnswers;
      const didRestore=chosen ? restoreExamDraftIntoDom($('exam-questions'),chosen) : false;
      if (sd && (sd.submittedAt || sd.submittedReceipt)) {
        renderCommittedExamReceipt(sd.submittedReceipt || {
          submissionId: 'committed',
          replayed: true,
          submittedAt: sd.submittedAt,
          restricted: Boolean(activeExam.policy?.restricted),
          noteAr: 'سُلّم هذا الاختبار مسبقًا في الخادم؛ لا يمكن إعادة التسليم.',
        });
        return;
      }
      persistExamDraft(true);
      setExamSyncState(serverSyncAvailable && !dirty ? 'synced' : 'local');
      if (serverSyncAvailable && dirty && localVersion!==activeDraftVersion) {
        reviewConflict(srvDraftObj,activeDraftVersion);
        return;
      }
      if (serverSyncAvailable && dirty) {
        draftSyncTimer = setTimeout(syncDraftToServer, 800);
      }
      syncExamProgress();
      show('exam-result', didRestore
        ? alertBox(serverSyncAvailable ? 'تمت استعادة إجاباتك المحفوظة ومتابعة الوقت المتبقي دون إعادة ضبط؛ راجعها ثم اضغط تسليم.' : 'تمت استعادة إجاباتك المحفوظة محليًا بعد انقطاع الجلسة؛ راجعها ثم اضغط تسليم.', 'ok')
        : null);
      $('exam-submit-btn').disabled = false;
      if (didRestore) {
        const next = collectors.findIndex(c => !isExamAnswered(c));
        if (next < 0) return;
        currentExamIdx = next;
        syncExamProgress();
        requestAnimationFrame(() => {
          if (submitted || currentExamIdx !== next) return;
          examJumpBtns[next]?.scrollIntoView({inline:'center',block:'nearest',behavior:'instant'});
          const card = $('exam-q-' + next);
          if (!card) return;
          card.tabIndex = -1;
          card.focus({preventScroll:true});
          revealExamQuestion(card);
        });
      }
    }
    $('exam-load-btn')?.addEventListener('click', e => loadExamPaper({btn: e.currentTarget}));
    if (urlCode) loadExamPaper({probeResume: true});

    $('exam-submit-btn')?.addEventListener('click', async e => {
      if (!activeExam || submitted || submitting || draftConflictPending) return;
      submitting = true;
      clearTimeout(draftSyncTimer);
      $('exam-questions').inert=true;
      const btn = e.currentTarget;
      busy(btn,true);
      if(syncing) await syncing;
      if (draftConflictPending) {
        submitting=false;busy(btn,false);btn.disabled=true;
        $('exam-questions').inert=false;
        return;
      }
      const studentName = ($('exam-student-name')?.value || '').trim();
      const studentRef = ($('exam-student-ref')?.value || '').trim() || undefined;
      const answers = collectExamAnswers();
      persistExamDraft(true);
      let r;
      try {
        r = await api('/api/wisaa/assessments/join/' + encodeURIComponent(activeExam.shareCode) + '/submit', {
          method: 'POST',
          body: {
            studentName,
            studentRef,
            studentKey: activeStudentKey || undefined,
            clientToken: getExamClientToken(activeExam.shareCode),
            formCode: activeExam.selectedForm.formCode,
            clientSubmissionId: activeClientSubId,
            clientAttemptId: activeClientSubId,
            expectedDraftVersion: serverSyncAvailable ? activeDraftVersion : undefined,
            startedAt: activeStartedAt,
            answers,
          },
        });
      } finally {
        submitting = false;
        $('exam-questions').inert=false;
        if (!submitted) busy(btn, false);
      }
      if (!r.ok || !r.data?.submissionId) {
        if (r.data?.error==='draft_version_conflict') {
          show('exam-result',fail(r));
          await syncDraftToServer();
          return;
        }
        setExamSyncState('local');
        return show('exam-result', fail(r), (r.status === 0 || r.ok) && localSaved ? alertBox('إجاباتك محفوظة محليًا على جهازك؛ اضغط «تسليم» مجددًا عند عودة الاتصال ولن تتكرر المحاولة.', 'warn') : null);
      }
      renderCommittedExamReceipt(r.data);
    });
  }

  // ---------- family (/wisaa/family) ----------
  if (page === 'family') {
    const FAM_DEMOS = {
      mastery: {
        pct: 86,
        title: 'موجز الطالب: عمر (نموذج)',
        badge: 'تقدّم مستقر',
        badgeCls: 'wisaa-badge wisaa-badge--emerald',
        summary: 'أكمل ٣ أنشطة هذا الأسبوع بإتقان في الكسور الاعتيادية والفهم القرائي.',
        strengths: ['نقطة قوة: جمع الكسور المتشابهة', 'نقطة قوة: استنتاج الفكرة الرئيسة'],
        tip: 'خطوة دعم منزلية هادئة (٥ دقائق): اطلب من ابنك شرح خطوة حل مسألة واحدة بصوت عالٍ لتعزيز الثقة والتثبيت.',
        tipCls: 'wisaa-alert-ok',
      },
      support: {
        pct: 64,
        title: 'موجز الطالب: عمر (نموذج)',
        badge: 'نقطة تثبيت هذا الأسبوع',
        badgeCls: 'wisaa-badge wisaa-badge--amber',
        summary: 'أظهر تحسنًا في القراءة الجهرية، ويحتاج مراجعة قصيرة في توحيد المقامات قبل اختبار الفترة.',
        strengths: ['نقطة قوة: القراءة وفهم المفردات', 'مهارة للتثبيت: توحيد المقامات'],
        tip: 'خطوة دعم منزلية هادئة (٥ دقائق): شاركه مثالًا واحدًا من دفتر الأخطاء بتشجيع هادئ دون استعجال ثم مسألة مشابهة قصيرة.',
        tipCls: 'wisaa-alert-warn',
      },
    };
    let activeFamDemo = 'mastery';
    const demoBtns = [...document.querySelectorAll('[data-fam-demo]')];
    demoBtns.forEach(btn => btn.addEventListener('click', () => {
      const mode = btn.dataset.famDemo === 'support' ? 'support' : 'mastery';
      activeFamDemo = mode;
      const data = FAM_DEMOS[mode];
      demoBtns.forEach(b => {
        const on = b === btn;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-pressed', String(on));
      });
      const arc = $('fam-demo-arc');
      if (arc) arc.setAttribute('stroke-dashoffset', (226.2 * (1 - data.pct / 100)).toFixed(1));
      if ($('fam-demo-pct')) $('fam-demo-pct').textContent = arNum(data.pct) + '٪';
      if ($('fam-demo-title')) $('fam-demo-title').textContent = data.title;
      const badge = $('fam-demo-badge');
      if (badge) { badge.className = data.badgeCls; badge.textContent = data.badge; }
      if ($('fam-demo-summary')) $('fam-demo-summary').textContent = data.summary;
      const stWrap = $('fam-demo-strengths');
      if (stWrap) {
        show(stWrap, data.strengths.map((s, idx) => h('span', {class: 'wsnap-chip ' + (mode === 'support' && idx === 1 ? 'wsnap-chip--mid' : 'wsnap-chip--ok')}, s)));
      }
      const tip = $('fam-demo-tip');
      if (tip) { tip.className = data.tipCls; tip.textContent = data.tip; }
    }));
    $('fam-demo-print-btn')?.addEventListener('click', () => window.print());
    $('fam-demo-wa-btn')?.addEventListener('click', () => {
      const data = FAM_DEMOS[activeFamDemo] || FAM_DEMOS.mastery;
      const msg = [
        'السلام عليكم ورحمة الله وبركاته',
        data.title + ' (' + data.badge + ' · ' + arNum(data.pct) + '٪)',
        data.summary,
        data.strengths.join(' | '),
        data.tip,
        '— عبر بوابة متابعة الأسرة في منصة وِساع',
      ].join('\n');
      copyText(msg, 'تم نسخ ملخص واتساب لولي الأمر.');
    });
    const qs = new URLSearchParams(location.search);
    const urlCode = (qs.get('code') || '').trim().toUpperCase();
    if (urlCode && $('fam-code')) $('fam-code').value = urlCode;
    async function loadDigest(probe = false) {
      const r = await api('/api/wisaa/family/digest' + (probe ? '?probe=1' : ''));
      if (!r.ok) {
        if ($('fam-sample-preview')) $('fam-sample-preview').hidden = false;
        return show('fam-digest-out', h('p', {class: 'wisaa-muted'}, r.data?.messageAr || 'أدخل رمز المتابعة لتفعيل موجز الطالب.'));
      }
      const d = r.data;
      if (d && d.linked === false) {
        if ($('fam-sample-preview')) $('fam-sample-preview').hidden = false;
        return show('fam-digest-out', h('p', {class: 'wisaa-muted'}, d.messageAr || 'أدخل رمز المتابعة الذي استلمته من معلم الطالب لتفعيل الموجز.'));
      }
      if ($('fam-sample-preview')) $('fam-sample-preview').hidden = true;
      const freqSel = h('select', {class: 'wisaa-input', 'aria-label': 'تكرار الإشعارات'},
        h('option', {value: 'weekly'}, 'موجز أسبوعي'),
        h('option', {value: 'important_only'}, 'التنبيهات المهمة فقط'),
        h('option', {value: 'paused'}, 'إيقاف مؤقت'));
      freqSel.value = d.preferences?.frequency || 'weekly';
      const famMsg = h('div', {'aria-live': 'polite'});
      show('fam-digest-out',
        h('h3', {}, 'موجز الطالب: ' + d.studentFirstName),
        h('p', {}, d.summaryAr),
        alertBox(d.homeActionStepAr, 'ok'),
        h('p', {class: 'wisaa-muted'}, d.dataBoundaryNoticeAr),
        d.recentItems?.length ? h('ul', {}, d.recentItems.map(it => h('li', {}, it.title + ' (' + it.submittedOn + ') — ' + it.statusAr + (it.percent !== null ? ' · ' + it.percent + '%' : '')))) : null,
        h('div', {class: 'wisaa-actions-row wisaa-mt'},
          h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', onclick: () => window.print()}, 'طباعة / حفظ PDF'),
          h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: () => {
            const itemsTxt = (d.recentItems || []).slice(0, 4).map(it => '• ' + it.title + ' — ' + it.statusAr + (it.percent !== null ? ' (' + arNum(it.percent) + '٪)' : '')).join('\n');
            const msg = [
              'السلام عليكم ورحمة الله وبركاته',
              'موجز الطالب: ' + d.studentFirstName,
              d.summaryAr,
              itemsTxt,
              'خطوة الدعم المنزلية: ' + d.homeActionStepAr,
              '— بوابة متابعة الأسرة · منصة وِساع',
            ].filter(Boolean).join('\n');
            copyText(msg, 'تم نسخ ملخص واتساب لولي الأمر.');
          }}, 'نسخ ملخص واتساب')),
        h('div', {class: 'wisaa-actions-row wisaa-mt'},
          freqSel,
          h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', onclick: async e => {
            const btn = e.currentTarget; busy(btn, true);
            let p;
            try { p = await api('/api/wisaa/family/preferences', {method: 'PATCH', body: {frequency: freqSel.value}}); } finally { busy(btn, false); }
            if (!p.ok) return show(famMsg, fail(p));
            uiToast('حُفظت تفضيلات الإشعارات.', 'ok');
            loadDigest();
          }}, 'حفظ تفضيلات الإشعارات'),
          h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: async e => {
            const ok = await uiConfirm('إلغاء ربط المتابعة مع هذا الطالب؟', {title: 'إلغاء الربط'});
            if (!ok) return;
            const btn = e.currentTarget; busy(btn, true);
            let rv;
            try { rv = await api('/api/wisaa/family/revoke', {method: 'POST', body: {}}); } finally { busy(btn, false); }
            if (!rv.ok) return show(famMsg, fail(rv));
            if ($('fam-sample-preview')) $('fam-sample-preview').hidden = false;
            show('fam-digest-out', alertBox('أُلغي ربط المتابعة بنجاح.', 'ok'));
          }}, 'إلغاء الربط')),
        famMsg);
    }
    $('fam-claim-btn')?.addEventListener('click', async e => {
      const btn = e.currentTarget;
      busy(btn, true);
      let r;
      try {
        r = await api('/api/wisaa/family/claim', {method: 'POST', body: {code: $('fam-code').value}});
      } finally {
        busy(btn, false);
      }
      if (!r.ok) return show('fam-digest-out', fail(r));
      loadDigest();
    });
    $('fam-refresh-btn')?.addEventListener('click', () => loadDigest(true));
    loadDigest(true);
    async function loadLinks() {
      await accountReady;
      const r = await api('/api/wisaa/family/links');
      if (!r.ok) return show('fam-teacher-out', r.status === 401 ? h('p', {class: 'wisaa-muted'}, 'سجّل الدخول كمعلم لإصدار وإدارة رموز المتابعة.') : fail(r));
      const list = r.data.links || [];
      show('fam-teacher-out', list.length ? h('ul', {}, list.map(l => h('li', {}, l.studentFirstName + ' — [' + (FAMILY_STATE_AR[l.state] || l.state) + '] ',
        l.state !== 'revoked' ? h('button', {type: 'button', class: 'wisaa-link-btn', onclick: async e => {
          const btn = e.currentTarget; busy(btn, true);
          let dr;
          try { dr = await api('/api/wisaa/family/links/' + encodeURIComponent(l.id) + '/revoke', {method: 'POST', body: {}}); } finally { busy(btn, false); }
          if (!dr.ok) return show('fam-teacher-out', fail(dr));
          loadLinks();
        }}, 'إلغاء') : null))) : h('p', {class: 'wisaa-muted'}, 'لا توجد رموز صادرة بعد.'));
    }
    $('fam-create-link-btn')?.addEventListener('click', async e => {
      const btn = e.currentTarget;
      busy(btn, true);
      let r;
      try {
        await accountReady;
        r = await api('/api/wisaa/family/links', {method: 'POST', body: {studentName: $('fam-student-name').value, studentRef: $('fam-student-ref').value || undefined, relationshipConfirmed: Boolean($('fam-confirm-rel')?.checked)}});
      } finally {
        busy(btn, false);
      }
      if (!r.ok) return show('fam-teacher-out', fail(r));
      const famUrl = location.origin + '/wisaa/family?code=' + encodeURIComponent(r.data.pairingCode);
      show('fam-teacher-out',
        alertBox('رمز ولي الأمر: ' + r.data.pairingCode, 'ok'),
        makeQrCard({label: 'رمز QR لمشاركة ولي الأمر مباشرة', url: famUrl, code: r.data.pairingCode, copyLabel: 'نسخ رابط المتابعة'}),
        h('p', {class: 'wisaa-muted'}, r.data.noticeAr));
    });
    $('fam-list-links-btn')?.addEventListener('click', loadLinks);
  }

  // ---------- live ----------
  function renderLiveShapeTiles(options, counts = [], {correctIdx = -1, totalAnswered = 0, showKey = false} = {}) {
    const denom = Math.max(1, totalAnswered || counts.reduce((a, b) => a + (Number(b) || 0), 0));
    return h('div', {class: 'wlive-shapes-grid', role: 'list', 'aria-label': 'توزيع الإجابات'}, options.map((opt, i) => {
      const meta = LIVE_TILES[i % 4];
      const c = Number(counts[i] || 0);
      const pct = totalAnswered > 0 ? Math.round((c / denom) * 100) : 0;
      const barFill = h('i', {class: 'wlive-bar-fill'});
      barFill.style.inlineSize = pct + '%';
      const body = h('div', {class: 'wisaa-stack'});
      body.style.flex = '1';
      body.style.minInlineSize = '0';
      body.style.gap = '6px';
      body.append(
        h('div', {},
          h('strong', {}, meta.letter + ') '),
          h('span', {}, mathFrag(opt)),
          showKey && i === correctIdx ? h('span', {class: 'wisaa-badge wisaa-badge--emerald'}, 'الصحيح') : null),
        h('div', {class: 'wlive-bar', role: 'progressbar', 'aria-valuenow': String(pct), 'aria-valuemin': '0', 'aria-valuemax': '100'}, barFill),
        h('small', {class: 'wisaa-muted'}, arNum(c) + ' إجابة (' + arNum(pct) + '٪)'));
      return h('div', {class: meta.cls + (showKey && i === correctIdx ? ' is-selected' : ''), role: 'listitem'},
        liveShapeSvg(i),
        body);
    }));
  }

  if (page === 'live-host') {
    let session = null, timer = null, hostMuted = false, lastPhaseKey = '';
    const qrCache = {joinCode: '', joinNode: null, dispCode: '', dispNode: null};
    const stopHostPolling = () => { if (timer) { clearInterval(timer); timer = null; } };
    const startHostPolling = () => {
      stopHostPolling();
      if (!session || session.state === 'ended') return;
      timer = setInterval(async () => {
        if (!session || session.state === 'ended') { stopHostPolling(); return; }
        const sid = session.id;
        const x = await api('/api/wisaa/live/' + encodeURIComponent(sid));
        if (x.ok && session?.id === sid) {
          session = x.data;
          if (session.state === 'ended') stopHostPolling();
          renderHost();
        }
      }, 2500);
    };
    const renderHost = () => {
      const s = session; if (!s) return;
      if (s.state === 'ended') stopHostPolling();
      const phaseKey = s.id + ':' + s.state + ':' + s.currentIndex;
      if (lastPhaseKey && lastPhaseKey !== phaseKey) playLiveChime(hostMuted, s.state === 'ended' ? 'end' : 'next');
      lastPhaseKey = phaseKey;
      const q = s.questions[s.currentIndex], res = s.results[s.currentIndex] || {counts: [], total: 0};
      const joinUrl = location.origin + '/wisaa/live/join?code=' + encodeURIComponent(s.joinCode);
      const dispUrl = location.origin + '/wisaa/live/display?pair=' + encodeURIComponent(s.displayCode);
      if (qrCache.joinCode !== s.joinCode || !qrCache.joinNode) {
        qrCache.joinCode = s.joinCode;
        qrCache.joinNode = makeQrCard({label: 'انضمام الطلاب (QR)', url: joinUrl, code: s.joinCode, codeClass: 'wisaa-code', copyLabel: 'نسخ رابط الطلاب', allowLocalSessionQr: true});
      }
      if (qrCache.dispCode !== s.displayCode || !qrCache.dispNode) {
        qrCache.dispCode = s.displayCode;
        qrCache.dispNode = makeQrCard({label: 'ربط شاشة السبورة (QR)', url: dispUrl, code: s.displayCode, codeClass: 'wisaa-code', copyLabel: 'نسخ رابط السبورة', allowLocalSessionQr: true});
      }
      const control = action => async e => {
        const btn = e?.currentTarget || null; busy(btn, true);
        let r;
        try { r = await api('/api/wisaa/live/' + encodeURIComponent(s.id) + '/control', {method: 'POST', body: {action, expectedRevision: s.revision}}); } finally { busy(btn, false); }
        if (r.ok) { session = r.data; if (session.state === 'ended') stopHostPolling(); renderHost(); } else show('live-host-msg', fail(r));
      };
      const stateAr = ({lobby: 'بانتظار البدء', live: 'جارية الآن', ended: 'منتهية'})[s.state] || s.state;
      const fsBtn = h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: e => toggleFullscreen($('live-host-panel')?.closest('section'), e.currentTarget)}, document.fullscreenElement ? 'إنهاء ملء الشاشة' : 'ملء الشاشة');
      const muteBtn = h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', 'aria-pressed': String(hostMuted), onclick: () => { hostMuted = !hostMuted; renderHost(); }}, hostMuted ? 'الصوت: مكتوم' : 'الصوت: مفعل');
      const liveCsvBtn = h('button', {
        type: 'button',
        class: 'wisaa-btn wisaa-btn-ghost',
        onclick: () => {
          const rows = s.questions.map((item, idx) => {
            const rItem = s.results[idx] || {total: 0, correct: 0, counts: []};
            const acc = rItem.total > 0 ? Math.round((rItem.correct / rItem.total) * 100) : 0;
            const c = rItem.counts || [];
            return [idx + 1, item.stem || '', rItem.total || 0, rItem.correct || 0, acc + '%', c[0] || 0, c[1] || 0, c[2] || 0, c[3] || 0];
          });
          downloadCsv(
            'wisaa-live-' + (s.joinCode || 'session') + '.csv',
            ['م', 'السؤال', 'إجمالي الإجابات', 'الإجابات الصحيحة', 'نسبة الإتقان', 'أ', 'ب', 'ج', 'د'],
            rows
          );
        },
      }, 'تصدير CSV');
      const hudBar = h('div', {class: 'wlive-hud-bar'},
        h('span', {class: 'wisaa-badge ' + (s.state === 'live' ? 'wisaa-badge--emerald' : s.state === 'ended' ? 'wisaa-badge--amber' : 'wisaa-badge--teal')}, stateAr),
        h('span', {class: 'wisaa-badge'}, 'المشاركون: ' + arNum(s.participants)),
        h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: () => copyText(joinUrl, 'تم نسخ رابط دخول الطلاب.')}, 'نسخ رابط الطلاب'),
        h('a', {class: 'wisaa-btn wisaa-btn-secondary', href: '/wisaa/live/display?pair=' + encodeURIComponent(s.displayCode), target: '_blank', rel: 'noopener'}, 'فتح شاشة السبورة'),
        liveCsvBtn,
        fsBtn,
        muteBtn);
      const endedSummary = s.state === 'ended'
        ? h('div', {class: 'wisaa-subcard wisaa-mt'},
            alertBox('انتهت الجلسة الصفية وأُوقف التحديث التلقائي. إجمالي المشاركين: ' + arNum(s.participants) + ' · عدد الأسئلة: ' + arNum(s.questions.length) + '.', 'ok'),
            h('ul', {class: 'wisaa-list-compact'}, s.questions.map((item, idx) => {
              const rItem = s.results[idx] || {total: 0, correct: 0};
              const acc = rItem.total > 0 ? Math.round((rItem.correct / rItem.total) * 100) : 0;
              return h('li', {}, 'السؤال ' + arNum(idx + 1) + ': أجاب ' + arNum(rItem.total) + ' · الصحيح ' + arNum(rItem.correct) + ' (' + arNum(acc) + '٪)');
            })))
        : null;
      show('live-host-panel',
        hudBar,
        s.state !== 'ended' ? h('div', {class: 'wisaa-split-2 wisaa-mt'}, qrCache.joinNode, qrCache.dispNode) : null,
        s.state !== 'ended' ? h('p', {class: 'wisaa-muted'}, 'صلاحية رمز الشاشة حتى ' + new Date(s.displayExpiresAt).toLocaleTimeString('ar-SA')) : null,
        endedSummary,
        h('h3', {class: 'wisaa-mt'}, 'السؤال ' + arNum(s.currentIndex + 1) + ' من ' + arNum(s.questions.length) + ': ', mathFrag(q.stem)),
        renderLiveShapeTiles(q.options, res.counts, {correctIdx: q.answer, totalAnswered: res.total, showKey: true}),
        h('div', {class: 'wisaa-actions-row wisaa-mt'},
          s.state === 'lobby' ? h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-primary', onclick: control('start')}, 'ابدأ') : null,
          s.state === 'live' ? h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', disabled: s.currentIndex <= 0, onclick: control('prev')}, 'السابق') : null,
          s.state === 'live' ? h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-secondary', disabled: s.currentIndex >= s.questions.length - 1, onclick: control('next')}, 'التالي') : null,
          s.state !== 'ended' ? h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: control('renew_display')}, 'جدد رمز الشاشة') : null,
          s.state !== 'ended' ? h('button', {type: 'button', class: 'wisaa-btn wisaa-btn-ghost', onclick: async e => {
            const btn = e.currentTarget;
            const ok = await uiConfirm('إنهاء الجلسة؟ تُحفظ الإجابات ولا تقبل إجابات جديدة.', {title: 'إنهاء الجلسة الصفية'});
            if (ok) control('end')({currentTarget: btn});
          }}, 'إنهاء') : null),
        h('div', {id: 'live-host-msg', 'aria-live': 'polite'}));
      const cardPanel = $('live-card-scan-panel');
      if (cardPanel) cardPanel.hidden = s.state !== 'live';
    };
    $('live-card-scan-btn')?.addEventListener('click', async e => {
      if (!session || session.state !== 'live') return show('live-card-scan-out', alertBox('ابدأ الجلسة أولًا قبل مسح بطاقات الإجابة.'));
      const files = [...($('live-card-files')?.files || [])].slice(0, 40);
      if (!files.length) return show('live-card-scan-out', alertBox('اختر صورة بطاقة إجابة واحدة على الأقل.'));
      const btn = e.currentTarget;
      const sid = session.id;
      busy(btn, true);
      let r;
      try {
        const scans = [];
        for (const f of files) scans.push({pngBase64: await imageToPng(f, 960)});
        r = await api('/api/wisaa/live/' + encodeURIComponent(sid) + '/card-scan', {method: 'POST', body: {scans}});
      } catch (err) {
        const msg = err?.code === 'heic_unsupported'
          ? HEIC_UNSUPPORTED_MSG
          : 'تعذر قراءة إحدى صور البطاقات؛ تحقق من صيغة الصورة وأعد المحاولة.';
        return show('live-card-scan-out', alertBox(msg));
      } finally {
        busy(btn, false);
      }
      if (!r.ok) return show('live-card-scan-out', fail(r));
      show('live-card-scan-out',
        alertBox(r.data.noteAr, r.data.needsReviewCount ? 'warn' : 'ok'),
        h('p', {class: 'wisaa-muted'}, 'مقبولة: ' + arNum(r.data.acceptedCount) + ' · مكررة: ' + arNum(r.data.duplicateCount) + ' · تحتاج مراجعة: ' + arNum(r.data.needsReviewCount)));
      const x = await api('/api/wisaa/live/' + encodeURIComponent(sid));
      if (x.ok && session?.id === sid) { session = x.data; renderHost(); }
    });
    async function loadHostSessions() {
      const r = await api('/api/wisaa/live');
      if (!r.ok) return show('live-sessions-list', r.status === 401 ? h('p', {class: 'wisaa-muted'}, 'سجّل الدخول لاستئناف جلساتك السابقة.') : fail(r));
      const list = r.data.sessions || [];
      show('live-sessions-list', list.length ? list.map(s => h('button', {type: 'button', class: 'wisaa-subcard wisaa-list-item', onclick: async () => {
        const x = await api('/api/wisaa/live/' + encodeURIComponent(s.id));
        if (x.ok) { session = x.data; lastPhaseKey = ''; renderHost(); startHostPolling(); }
      }}, h('strong', {}, s.title), h('span', {class: 'wisaa-badge'}, ({lobby: 'انتظار', live: 'جارية', ended: 'منتهية'})[s.state] || s.state), h('span', {class: 'wisaa-muted'}, ' رمز: ', bdiCode(s.joinCode))))
        : [h('p', {class: 'wisaa-muted'}, 'لا توجد جلسات سابقة بعد.')]);
    }
    const modelSearchInp = $('live-model-search');
    const modelSel = $('live-model-select');
    const launchModelBtn = $('live-launch-model-btn');
    const urlParams = new URLSearchParams(location.search);
    const initModelId = (urlParams.get('modelId') || '').trim();
    const initAsmId = (urlParams.get('assessmentId') || '').trim();
    let savedAsms = [];

    const normLive = s => String(s || '').toLowerCase()
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا').replace(/[ىئئی]/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ک/g, 'ك')
      .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/\s+/g, ' ').trim();

    const LIVE_STOP = new Set(['في', 'من', 'الي', 'علي', 'عن', 'مع', 'او', 'و', 'الصف', 'صف', 'ماده', 'اختبار', 'اختبارات', 'نموذج', 'نماذج', 'تدريب']);
    const LIVE_SYN = {'1': 'اول', '2': 'ثاني', '3': 'ثالث', '4': 'رابع', '5': 'خامس', '6': 'سادس', '7': 'اول متوسط', '8': 'ثاني متوسط', '9': 'ثالث متوسط', '10': 'اول ثانوي', '11': 'ثاني ثانوي', '12': 'ثالث ثانوي', 'انقليزي': 'انجليزي', 'انكليزي': 'انجليزي', 'رياضايت': 'رياضيات'};
    const stripLiveAl = t => (t.length >= 6 && /^(?:وال|بال|فال|كال)/.test(t) ? t.slice(3) : t.length >= 5 && t.startsWith('لل') ? t.slice(2) : t.length >= 4 && t.startsWith('ال') ? t.slice(2) : t);

    function renderModelOptions(bankModels, preferVal = '', rawQuery = '') {
      if (!modelSel) return;
      const groups = [];
      const rawToks = normLive(rawQuery).split(' ').filter(Boolean);
      const specific = rawToks.filter(t => !LIVE_STOP.has(t) && !LIVE_STOP.has(stripLiveAl(t)));
      const qTokens = specific.length ? specific : rawToks;
      const filteredSaved = qTokens.length
        ? savedAsms.filter(a => {
            const hay = normLive([a.title, a.shareCode, a.subject, a.grade].filter(Boolean).join(' '));
            const hayWords = hay.split(' ').filter(Boolean);
            const hayStems = new Set(hayWords.map(stripLiveAl));
            return qTokens.every(t => {
              const st = stripLiveAl(t);
              if (hay.includes(t) || hay.includes(st) || hayStems.has(st)) return true;
              const syn = LIVE_SYN[t] || LIVE_SYN[st];
              if (!syn) return false;
              return syn.split(' ').every(p => hay.includes(p) || hayStems.has(stripLiveAl(p)));
            });
          })
        : savedAsms;
      if (filteredSaved.length) {
        groups.push(h('optgroup', {label: 'اختباراتي المحفوظة'}, ...filteredSaved.map(a =>
          h('option', {value: 'asm:' + a.id}, a.title + ' (رمز ' + a.shareCode + ')'))));
      }
      if (bankModels.length) {
        groups.push(h('optgroup', {label: 'بنك نماذج وِساع'}, ...bankModels.map(m =>
          h('option', {value: 'model:' + m.id}, [m.title, m.gradeAr, m.subjectAr].filter(Boolean).join(' · ')))));
      }
      if (!groups.length) groups.push(h('option', {value: ''}, 'لا توجد نماذج مطابقة — جرّب كلمة أخرى'));
      show(modelSel, groups);
      if (preferVal && [...modelSel.options].some(o => o.value === preferVal)) modelSel.value = preferVal;
    }

    let searchTimer = null, bankPickerSeq = 0;
    async function refreshBankPicker(q = '', preferVal = '') {
      const my = ++bankPickerSeq;
      const qs = q.trim() ? '?q=' + encodeURIComponent(q.trim()) : '?browse=1';
      const r = await api('/api/wisaa/catalog/search' + qs);
      if (my !== bankPickerSeq) return;
      const list = r.ok && Array.isArray(r.data?.results) ? r.data.results : [];
      if (initModelId && !q.trim() && !list.some(m => m.id === initModelId)) {
        const mr = await api('/api/wisaa/catalog/model/' + encodeURIComponent(initModelId));
        if (my !== bankPickerSeq) return;
        if (mr.ok && mr.data?.model) {
          const m = mr.data.model;
          list.unshift({id: m.id, title: m.title, gradeAr: m.gradeAr, subjectAr: m.subjectAr});
        }
      }
      renderModelOptions(list, preferVal || (initAsmId ? 'asm:' + initAsmId : (initModelId ? 'model:' + initModelId : '')), q);
    }
    if (modelSel) {
      refreshBankPicker('');
      modelSearchInp?.addEventListener('input', () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => refreshBankPicker(modelSearchInp.value), 220);
      });
    }
    launchModelBtn?.addEventListener('click', async e => {
      const raw = modelSel?.value || '';
      if (!raw) return show('live-host-panel', alertBox('اختر نموذجًا من القائمة أولًا.'));
      const body = raw.startsWith('asm:') ? {assessmentId: raw.slice(4)} : {modelId: raw.replace(/^model:/, '')};
      const btn = e.currentTarget;
      busy(btn, true);
      let r;
      try { r = await api('/api/wisaa/live', {method: 'POST', body}); } finally { busy(btn, false); }
      if (!r.ok) return show('live-host-panel', fail(r), r.status === 401 ? h('a', {href: loginHref()}, 'دخول المعلم') : null);
      session = r.data; lastPhaseKey = ''; renderHost(); startHostPolling(); loadHostSessions();
    });
    accountReady.then(async () => {
      if (me) {
        loadHostSessions();
        const ar = await api('/api/wisaa/assessments');
        if (ar.ok && Array.isArray(ar.data?.assessments)) {
          savedAsms = ar.data.assessments.slice(0, 20);
          refreshBankPicker(modelSearchInp?.value || '');
        }
      } else {
        show('live-sessions-list', h('p', {class: 'wisaa-muted'}, 'سجّل الدخول كمعلم لاستئناف جلساتك السابقة أو إنشاء جلسة جديدة.'));
      }
    });
    $('live-create-btn').addEventListener('click', async e => {
      const questions = valOrSample('live-questions').split(/\r?\n/).map(l => l.split('|').map(x => x.trim())).filter(p => p.length >= 4).map(p => ({stem: p[0], options: p.slice(1, -1), answer: Number(p[p.length - 1]) - 1}));
      const btn = e.currentTarget;
      busy(btn, true);
      let r;
      try {
        r = await api('/api/wisaa/live', {method: 'POST', body: {title: valOrSample('live-title'), questions}});
      } finally {
        busy(btn, false);
      }
      if (!r.ok) return show('live-host-panel', fail(r), r.status === 401 ? h('a', {href: loginHref()}, 'دخول المعلم') : null);
      session = r.data; lastPhaseKey = ''; renderHost(); startHostPolling(); loadHostSessions();
    });
  }
  if (page === 'live-join') {
    const urlJoinCode = (new URLSearchParams(location.search).get('code') || '').replace(/\D/g, '').slice(0, 6);
    if (urlJoinCode && $('live-join-code')) $('live-join-code').value = urlJoinCode;
    let timer = null, lastRev = -1;
    const poll = async () => {
      const r = await api('/api/wisaa/live/state');
      if (!r.ok) { show('live-student-panel', fail(r)); if (r.status === 401) { clearInterval(timer); timer = null; $('live-join-form-wrap').hidden = false; } return; }
      const s = r.data; if (s.revision === lastRev && s.myAnswer !== null) return; lastRev = s.revision;
      if (s.state === 'ended') { clearInterval(timer); timer = null; return show('live-student-panel', alertBox('انتهت الجلسة. شكرًا لمشاركتك.', 'ok')); }
      if (!s.question) return show('live-student-panel', h('p', {}, 'مرحبًا ' + s.name + '، انتظر بدء السؤال…'));
      const q = s.question;
      show('live-student-panel',
        h('p', {class: 'wisaa-muted'}, 'السؤال ' + arNum(q.index + 1) + ' من ' + arNum(q.total)),
        h('h2', {}, mathFrag(q.stem)),
        h('div', {class: 'wlive-shapes-grid'}, q.options.map((o, i) => {
          const meta = LIVE_TILES[i % 4];
          return h('button', {
            type: 'button',
            class: meta.cls + (s.myAnswer === i ? ' is-selected' : ''),
            'aria-pressed': String(s.myAnswer === i),
            disabled: s.myAnswer !== null,
            onclick: async e => {
              busy(e.currentTarget, true);
              const a = await api('/api/wisaa/live/answer', {method: 'POST', body: {questionIndex: q.index, answer: i}});
              if (!a.ok) show('live-student-panel', fail(a));
              lastRev = -1; poll();
            },
          },
            liveShapeSvg(i),
            h('strong', {}, meta.letter + ')'),
            h('span', {}, mathFrag(o)));
        })),
        s.myAnswer !== null ? alertBox('سُجلت إجابتك بنجاح — انتظر انتقال المعلم للسؤال التالي.', 'ok') : null);
    };
    const startPolling = () => { $('live-join-form-wrap').hidden = true; poll(); clearInterval(timer); timer = setInterval(poll, 2000); };
    $('live-join-btn').addEventListener('click', async e => {
      const btn = e.currentTarget; busy(btn, true);
      let r;
      try { r = await api('/api/wisaa/live/join', {method: 'POST', body: {joinCode: $('live-join-code').value, name: $('live-join-name').value}}); } finally { busy(btn, false); }
      if (!r.ok) return show('live-student-panel', fail(r));
      startPolling();
    });
    api('/api/wisaa/live/state?probe=1').then(r => { if (r.ok && r.data && r.data.joined !== false && r.data.state && r.data.state !== 'ended') startPolling(); }); // zero-401 resume probe
  }
  if (page === 'live-display') {
    let timer = null, dispMuted = false, lastDispPhase = '';
    let countdownId = null, countdownSec = 45, countdownRunning = false;
    const dispQrCache = {joinCode: '', node: null};
    const renderCountdownPill = () => {
      const pill = $('live-display-timer-pill');
      const btn = $('live-display-timer-btn');
      if (pill) pill.textContent = countdownSec > 0 ? ('مؤقت السؤال: ' + arNum(countdownSec) + ' ث') : 'انتهى وقت السؤال!';
      if (btn) btn.textContent = countdownRunning ? 'إيقاف المؤقت' : (countdownSec === 0 ? 'إعادة ٤٥ ث' : 'تشغيل المؤقت');
    };
    const stopCountdown = (reset = false) => {
      if (countdownId) { clearInterval(countdownId); countdownId = null; }
      countdownRunning = false;
      if (reset) countdownSec = 45;
      renderCountdownPill();
    };
    $('live-display-timer-btn')?.addEventListener('click', () => {
      if (countdownRunning) { stopCountdown(false); return; }
      if (countdownSec <= 0) countdownSec = 45;
      countdownRunning = true;
      renderCountdownPill();
      countdownId = setInterval(() => {
        countdownSec = Math.max(0, countdownSec - 1);
        renderCountdownPill();
        if (countdownSec <= 0) {
          stopCountdown(false);
          playLiveChime(dispMuted, 'end');
        }
      }, 1000);
    });
    const stopDisplayPolling = () => { if (timer) { clearInterval(timer); timer = null; } stopCountdown(false); };
    $('live-display-fs-btn')?.addEventListener('click', e => toggleFullscreen(document.documentElement, e.currentTarget));
    $('live-display-mute-btn')?.addEventListener('click', e => {
      dispMuted = !dispMuted;
      e.currentTarget.setAttribute('aria-pressed', String(dispMuted));
      e.currentTarget.textContent = dispMuted ? 'الصوت: مكتوم' : 'الصوت: مفعل';
    });
    const setDisplayHeading = text => {
      const h1 = $('live-display-h1');
      if (h1) h1.textContent = text || 'شاشة العرض الصفية';
    };
    const poll = async code => {
      const r = await api('/api/wisaa/live/display?code=' + encodeURIComponent(code));
      if (!r.ok) { stopDisplayPolling(); $('live-display-pair').hidden = false; return show('live-display-panel', fail(r)); }
      const d = r.data;
      if (d.state === 'ended') stopDisplayPolling();
      const phaseKey = d.state + ':' + (d.question ? d.question.index : -1);
      if (lastDispPhase && lastDispPhase !== phaseKey) {
        playLiveChime(dispMuted, d.state === 'ended' ? 'end' : 'next');
        if (d.state !== 'ended') stopCountdown(true);
      }
      lastDispPhase = phaseKey;
      const joinUrl = location.origin + '/wisaa/live/join?code=' + encodeURIComponent(d.joinCode);
      if (dispQrCache.joinCode !== d.joinCode || !dispQrCache.node) {
        dispQrCache.joinCode = d.joinCode;
        dispQrCache.node = makeQrCard({label: 'امسح للانضمام من جوالك', url: joinUrl, code: d.joinCode, codeClass: 'wisaa-display-code', copyLabel: 'نسخ رابط الطلاب', allowLocalSessionQr: true});
      }
      if (!d.question) {
        setDisplayHeading(d.title);
        return show('live-display-panel',
          h('div', {class: 'wlive-hud-bar'},
            h('span', {class: 'wisaa-badge wisaa-badge--teal'}, d.state === 'ended' ? 'انتهت الجلسة' : 'بانتظار بدء المعلم'),
            h('span', {class: 'wisaa-badge'}, 'المشاركون: ' + arNum(d.participants))),
          h('h2', {}, d.title),
          d.state === 'ended' ? alertBox('انتهت الجلسة الصفية. شكرًا لمشاركة الجميع.', 'ok') : dispQrCache.node,
          h('p', {}, 'انضم ' + arNum(d.participants) + ' طالبًا'));
      }
      setDisplayHeading(d.title + ' — السؤال ' + (d.question.index + 1));
      show('live-display-panel',
        h('div', {class: 'wlive-hud-bar'},
          h('span', {class: 'wisaa-badge wisaa-badge--teal'}, 'رمز الدخول: ', bdiCode(d.joinCode)),
          h('span', {class: 'wisaa-badge'}, 'السؤال ' + arNum(d.question.index + 1) + ' من ' + arNum(d.question.total)),
          h('span', {class: 'wisaa-badge wisaa-badge--emerald'}, 'أجاب ' + arNum(d.question.answered) + ' من ' + arNum(d.participants))),
        d.state === 'ended' ? alertBox('انتهت الجلسة الصفية — عرض الملخص النهائي (دون أسماء طلاب).', 'ok') : null,
        h('h2', {}, mathFrag(d.question.stem)),
        renderLiveShapeTiles(d.question.options, d.question.counts, {totalAnswered: d.question.answered, showKey: false}),
        d.state !== 'ended' ? h('div', {class: 'wisaa-mt'}, dispQrCache.node) : null);
    };
    const startDisplay = code => {
      const c = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (!c) return;
      $('live-display-pair').hidden = true;
      lastDispPhase = '';
      poll(c);
      stopDisplayPolling();
      timer = setInterval(() => poll(c), 2000);
    };
    $('live-display-btn').addEventListener('click', () => startDisplay($('live-display-code').value));
    const urlPair = (new URLSearchParams(location.search).get('pair') || new URLSearchParams(location.search).get('code') || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (urlPair && $('live-display-code')) {
      $('live-display-code').value = urlPair;
      startDisplay(urlPair);
    }
  }
  function omrMarking() {
    const assessmentId = $('omr-exam-id')?.value.trim(), written = Number($('omr-written')?.value || 0);
    const unit = Number($('omr-unit')?.value || 1);
    if (!assessmentId && $('omr-persist')?.checked) {
      show('omr-out',alertBox('أدخل معرّف الاختبار وإصداره قبل الحفظ.')); return null;
    }
    if (!Number.isFinite(unit) || unit<=0 || unit>100 || !$('omr-unit').checkValidity()) {
      show('omr-out',alertBox('حدّد درجة صحيحة لكل اختيار من ٠٫٠١ إلى ١٠٠.')); return null;
    }
    return {assessmentId, unit, writtenItems: written ? [{id:'w1',maxPoints:written}] : []};
  }
})();
