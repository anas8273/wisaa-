// Wisa'a printable sheet: print button + auto-open the print dialog once (skip with ?noprint=1 or data-auto-print="0").
(function () {
  'use strict';
  const btn = document.getElementById('sh-print');
  if (btn) btn.addEventListener('click', () => window.print());
  const auto = !/[?&]noprint=1\b/.test(location.search) && document.body?.dataset?.autoPrint !== '0';
  if (auto) window.addEventListener('load', () => setTimeout(() => { try { window.print(); } catch (e) { /* ignore */ } }, 350));
})();
