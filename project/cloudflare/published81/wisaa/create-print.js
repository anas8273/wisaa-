/* Wisa'a create print page (/wisaa/create/print).
   Reads sheet payload from sessionStorage (with localStorage fallback across tabs)
   and renders A4 pages via WisaaPaper (DOM-only, zero innerHTML). */
(function () {
  'use strict';
  var PRINT_STORE = 'wisaa_create_print_v1';
  var P = window.WisaaPaper;
  var root = document.getElementById('cp-root');
  var printBtn = document.getElementById('cp-print');
  var closeBtn = document.getElementById('cp-close');

  if (printBtn) {
    printBtn.addEventListener('click', function () { window.print(); });
  }
  if (closeBtn) {
    closeBtn.addEventListener('click', function () {
      if (window.opener && !window.opener.closed) window.close();
      else location.href = '/wisaa/create';
    });
  }

  if (!root || !P) return;

  var raw = '';
  try { raw = sessionStorage.getItem(PRINT_STORE) || ''; } catch (e) { raw = ''; }
  if (!raw) {
    try { raw = localStorage.getItem(PRINT_STORE) || ''; } catch (e) { raw = ''; }
  }
  // Always clear any leftover persistent handoff entry immediately so keys/sheets never linger on shared devices.
  try { localStorage.removeItem(PRINT_STORE); } catch (e) { /* ignore */ }
  var payload = null;
  try { payload = raw ? JSON.parse(raw) : null; } catch (e) { payload = null; }

  if (!payload || !Array.isArray(payload.sheets) || !payload.sheets.length) return;

  var params = new URLSearchParams(location.search);
  var keyMode = params.get('key');
  // Never allow URL query params to escalate a student-only (withKey: false) payload into an answer key.
  var allowKey = !!payload.withKey || !!payload.keyOnly;
  var keyOnly = allowKey && (keyMode === 'only' || !!payload.keyOnly);
  var withKey = allowKey && (keyMode === '1' || !!payload.withKey || keyOnly);
  var opts = payload.opts || {};

  var firstTitle = (payload.sheets[0] && payload.sheets[0].title) || 'ورقة أسئلة';
  document.title = (keyOnly ? 'مفتاح الإجابة — ' : '') + firstTitle + ' — طباعة — وِساع';

  root.textContent = '';
  payload.sheets.forEach(function (sheet) {
    if (!keyOnly) {
      var paper = P.render(sheet, opts);
      paper.classList.add('cp-page-break');
      root.appendChild(paper);
    }
    if (withKey) {
      var keyPaper = P.renderKey(sheet, opts);
      keyPaper.classList.add('cp-page-break');
      root.appendChild(keyPaper);
    }
  });
})();
