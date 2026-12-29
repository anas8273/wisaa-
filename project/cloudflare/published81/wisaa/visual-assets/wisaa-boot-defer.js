// Wisa'a post-paint deferred script loader (100% strict CSP 'self', zero inline scripts).
// Prevents non-critical secondary scripts from starving critical CSS / LCP on Slow-4G,
// then loads them in exact deterministic execution order immediately after first paint.
(function () {
  'use strict';
  var cur = document.currentScript;
  var raw = cur && cur.getAttribute('data-wisaa-scripts');
  if (!raw) return;
  var list = raw.split(',').map(function (s) { return s.trim(); }).filter(function (s) {
    return /^\/(?!\/)/.test(s);
  });
  if (!list.length) return;
  var started = false;
  function loadAll() {
    if (started) return;
    started = true;
    var remaining = list.length;
    var done = function () {
      if (--remaining <= 0) {
        try { window.dispatchEvent(new CustomEvent('wisaa:deferred-scripts-ready')); } catch (e) {}
      }
    };
    for (var i = 0; i < list.length; i++) {
      var s = document.createElement('script');
      s.src = list[i];
      s.async = false;
      s.addEventListener('load', done, { once: true });
      s.addEventListener('error', done, { once: true });
      document.body.appendChild(s);
    }
  }
  function schedule() {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(function () { setTimeout(loadAll, 0); });
    } else {
      setTimeout(loadAll, 0);
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', schedule, { once: true });
  } else {
    schedule();
  }
})();
