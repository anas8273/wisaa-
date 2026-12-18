// Wisa'a Accessible RTL UI Kit (toasts, alert, confirm, prompt, modal).
// Served via Workers ASSETS (/assets/wisaa-visuals/wisaa-ui-kit.js) — 0 B in worker.js.
// Strict CSP 'self': DOM-only nodes (createElement / textContent), focus-trapped, dark-mode & RTL aware.
(function () {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const MAX_TOASTS = 4;
  let modalSeq = 0;
  let activeModal = null;
  const modalQueue = [];

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function makeIcon(paths, size) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(size || 18));
    svg.setAttribute('height', String(size || 18));
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (const def of paths) {
      const child = document.createElementNS(SVG_NS, def[0]);
      for (const [k, v] of Object.entries(def[1])) child.setAttribute(k, v);
      svg.append(child);
    }
    return svg;
  }

  const TONE_ICONS = {
    info: [['circle', {cx: '12', cy: '12', r: '9'}], ['path', {d: 'M12 11v5'}], ['path', {d: 'M12 7.5v.5'}]],
    ok: [['circle', {cx: '12', cy: '12', r: '9'}], ['path', {d: 'M8.5 12.5l2.5 2.5 5-5.5'}]],
    warn: [['path', {d: 'M12 3L2.8 19.5h18.4z'}], ['path', {d: 'M12 9v4.5'}], ['path', {d: 'M12 16.8v.4'}]],
    err: [['circle', {cx: '12', cy: '12', r: '9'}], ['path', {d: 'M9.5 9.5l5 5'}], ['path', {d: 'M14.5 9.5l-5 5'}]],
  };

  function normalizeTone(raw) {
    const s = String(raw || 'info').toLowerCase();
    if (s === 'ok' || s === 'success' || s === 'emerald') return 'ok';
    if (s === 'warn' || s === 'warning' || s === 'amber') return 'warn';
    if (s === 'err' || s === 'error' || s === 'danger' || s === 'rose') return 'err';
    return 'info';
  }

  // ---------- Toasts ----------
  function ensureToastStack() {
    let stack = document.getElementById('wui-toast-stack');
    if (!stack) {
      stack = el('div', 'wui-toast-stack');
      stack.id = 'wui-toast-stack';
      stack.setAttribute('dir', 'rtl');
      stack.setAttribute('role', 'region');
      stack.setAttribute('aria-label', 'الإشعارات');
      stack.setAttribute('aria-live', 'polite');
      (document.body || document.documentElement).append(stack);
    }
    return stack;
  }

  function toast(msg, tone = 'info', opts = {}) {
    const text = String(msg ?? '').trim();
    if (!text) return {dismiss() {}};
    const norm = normalizeTone(tone);
    const stack = ensureToastStack();
    while (stack.children.length >= MAX_TOASTS) {
      stack.firstElementChild?.remove();
    }

    const item = el('div', `wui-toast wui-toast--${norm}`);
    item.setAttribute('role', norm === 'err' || norm === 'warn' ? 'alert' : 'status');

    const ico = el('span', 'wui-toast-ico');
    ico.append(makeIcon(TONE_ICONS[norm] || TONE_ICONS.info, 18));

    const label = el('span', 'wui-toast-msg', text);
    const closeBtn = el('button', 'wui-toast-close', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'إغلاق الإشعار');

    item.append(ico, label, closeBtn);
    stack.append(item);

    let timer = null;
    let dismissed = false;
    const duration = Number.isFinite(Number(opts?.duration)) ? Number(opts.duration) : (norm === 'err' ? 5600 : 4200);

    function dismiss() {
      if (dismissed) return;
      dismissed = true;
      clearTimeout(timer);
      item.classList.add('is-leaving');
      setTimeout(() => item.remove(), 180);
    }

    function arm() {
      clearTimeout(timer);
      if (duration > 0) timer = setTimeout(dismiss, duration);
    }

    closeBtn.addEventListener('click', dismiss);
    item.addEventListener('mouseenter', () => clearTimeout(timer));
    item.addEventListener('mouseleave', arm);
    item.addEventListener('focusin', () => clearTimeout(timer));
    item.addEventListener('focusout', arm);
    arm();
    return {dismiss};
  }

  // ---------- Focus-Trapped Accessible Modal ----------
  const FOCUSABLE_SEL = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function focusablesIn(root) {
    return Array.from(root.querySelectorAll(FOCUSABLE_SEL)).filter(n => !n.hidden && n.offsetParent !== null);
  }

  function runNextModal() {
    if (activeModal || !modalQueue.length) return;
    const job = modalQueue.shift();
    mountModal(job);
  }

  function mountModal(job) {
    const opts = job.opts || {};
    const kind = job.kind || 'alert';
    const uid = ++modalSeq;
    const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const isDanger = Boolean(opts.danger || opts.tone === 'danger' || opts.tone === 'err' || opts.tone === 'error');
    const isWide = Boolean(opts.wide);

    const backdrop = el('div', 'wui-backdrop');
    backdrop.setAttribute('dir', 'rtl');
    backdrop.dataset.wuiKind = kind;

    const dialog = el('div', 'wui-modal' + (isDanger ? ' wui-modal--danger' : '') + (isWide ? ' wui-modal--wide' : ''));
    dialog.setAttribute('role', kind === 'alert' || kind === 'confirm' ? 'alertdialog' : 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('tabindex', '-1');

    const titleId = 'wui-modal-title-' + uid;
    const descId = 'wui-modal-desc-' + uid;
    dialog.setAttribute('aria-labelledby', titleId);
    dialog.setAttribute('aria-describedby', descId);

    // Header
    const head = el('div', 'wui-modal-head');
    const defaultTitle = kind === 'confirm' ? 'تأكيد الإجراء' : kind === 'prompt' ? 'إدخال القيمة' : 'تنبيه';
    const titleEl = el('h2', 'wui-modal-title', opts.title || defaultTitle);
    titleEl.id = titleId;

    const closeBtn = el('button', 'wisaa-icon-btn wui-modal-close', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'إغلاق النافذة');
    head.append(titleEl, closeBtn);

    // Body
    const body = el('div', 'wui-modal-body');
    body.id = descId;
    const msgText = String(job.msg ?? '').trim();
    if (msgText) {
      const lines = msgText.split(/\n+/);
      for (const line of lines) {
        if (line.trim()) body.append(el('p', 'wui-modal-msg', line));
      }
    }
    if (opts.content) {
      const extra = Array.isArray(opts.content) ? opts.content : [opts.content];
      for (const node of extra) {
        if (node instanceof Node) body.append(node);
      }
    }

    let field = null;
    let errEl = null;
    if (kind === 'prompt') {
      const labelText = opts.label || '';
      const fieldId = 'wui-modal-input-' + uid;
      if (labelText) {
        const lbl = el('label', 'wui-modal-label', labelText);
        lbl.setAttribute('for', fieldId);
        body.append(lbl);
      }
      field = opts.multiline ? el('textarea', 'wisaa-textarea wui-modal-input') : el('input', 'wisaa-input wui-modal-input');
      field.id = fieldId;
      if (!opts.multiline) field.type = opts.inputType || 'text';
      else field.rows = Number(opts.rows) || 3;
      const initVal = opts.defaultValue !== undefined ? opts.defaultValue : (opts.value !== undefined ? opts.value : '');
      field.value = String(initVal ?? '');
      if (opts.placeholder) field.placeholder = String(opts.placeholder);
      if (opts.maxLength) field.maxLength = Number(opts.maxLength);
      if (opts.dir) field.dir = String(opts.dir);
      field.setAttribute('autocomplete', 'off');
      errEl = el('p', 'wui-modal-err');
      errEl.hidden = true;
      errEl.setAttribute('role', 'alert');
      body.append(field, errEl);
    }

    // Actions
    const actions = el('div', 'wui-modal-actions');
    const okLabel = opts.okLabel || (kind === 'confirm' ? 'تأكيد' : kind === 'prompt' ? 'حفظ' : 'حسنًا');
    const okBtn = el('button', 'wisaa-btn ' + (isDanger ? 'wui-btn-danger' : 'wisaa-btn-primary') + ' wui-btn-ok', okLabel);
    okBtn.type = 'button';

    let cancelBtn = null;
    if (kind === 'confirm' || kind === 'prompt' || opts.cancelLabel) {
      cancelBtn = el('button', 'wisaa-btn wisaa-btn-secondary wui-btn-cancel', opts.cancelLabel || 'إلغاء');
      cancelBtn.type = 'button';
      actions.append(okBtn, cancelBtn);
    } else {
      actions.append(okBtn);
    }

    dialog.append(head, body, actions);
    backdrop.append(dialog);
    (document.body || document.documentElement).append(backdrop);

    let closed = false;
    function finish(value) {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKeyDown, true);
      backdrop.remove();
      activeModal = null;
      if (prevFocus && document.contains(prevFocus)) {
        try { prevFocus.focus(); } catch {}
      }
      job.resolve(value);
      runNextModal();
    }

    function cancel() {
      if (kind === 'confirm') finish(false);
      else if (kind === 'prompt') finish(null);
      else finish(undefined);
    }

    function submit() {
      if (kind === 'prompt' && field) {
        const val = field.value;
        if (opts.required && !val.trim()) {
          if (errEl) {
            errEl.textContent = opts.requiredMessage || 'يرجى إدخال قيمة قبل المتابعة.';
            errEl.hidden = false;
          }
          field.focus();
          return;
        }
        finish(val);
        return;
      }
      if (kind === 'confirm') finish(true);
      else finish(undefined);
    }

    function onKeyDown(e) {
      if (!activeModal || activeModal.backdrop !== backdrop) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cancel();
        return;
      }
      if (e.key === 'Tab') {
        const list = focusablesIn(dialog);
        if (!list.length) { e.preventDefault(); dialog.focus(); return; }
        const first = list[0];
        const last = list[list.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !dialog.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !dialog.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const active = document.activeElement;
        if (active && active.tagName === 'TEXTAREA') return;
        if (active === cancelBtn || active === closeBtn) return;
        if (kind === 'prompt' && active === field) {
          e.preventDefault();
          submit();
        } else if ((kind === 'alert' || kind === 'confirm') && (active === dialog || active === okBtn)) {
          e.preventDefault();
          submit();
        }
      }
    }

    closeBtn.addEventListener('click', cancel);
    cancelBtn?.addEventListener('click', cancel);
    okBtn.addEventListener('click', submit);
    backdrop.addEventListener('click', e => {
      if (e.target === backdrop && opts.backdropClose !== false) cancel();
    });
    document.addEventListener('keydown', onKeyDown, true);

    activeModal = {backdrop, dialog, close: cancel};

    requestAnimationFrame(() => {
      if (field) {
        field.focus();
        if (typeof field.select === 'function' && field.value) field.select();
      } else if (isDanger && cancelBtn) {
        cancelBtn.focus();
      } else {
        okBtn.focus();
      }
    });
  }

  function enqueueModal(kind, msg, opts) {
    return new Promise(resolve => {
      modalQueue.push({kind, msg, opts: opts || {}, resolve});
      runNextModal();
    });
  }

  function alertDialog(msg, opts = {}) {
    return enqueueModal('alert', msg, typeof opts === 'string' ? {title: opts} : opts);
  }

  function confirmDialog(msg, opts = {}) {
    return enqueueModal('confirm', msg, typeof opts === 'string' ? {title: opts} : opts);
  }

  function promptDialog(msg, opts = {}) {
    const normalized = typeof opts === 'string' ? {defaultValue: opts} : (opts || {});
    return enqueueModal('prompt', msg, normalized);
  }

  function modalDialog(opts = {}) {
    return enqueueModal('alert', opts.message || '', opts);
  }

  window.WisaaUI = Object.freeze({
    toast,
    alert: alertDialog,
    confirm: confirmDialog,
    prompt: promptDialog,
    modal: modalDialog,
  });
})();
