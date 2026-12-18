// Wisa'a synchronous pre-paint theme boot (CSP 'self' compliant, 0 B in worker.js).
(function () {
  'use strict';
  try {
    var doc = document.documentElement;
    var saved = '';
    try { saved = localStorage.getItem('wisaa_theme') || ''; } catch (e) {}
    var mode = saved === 'light' || saved === 'dark' ? saved : 'auto';
    var mq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
    var resolved = mode === 'auto' ? (mq && mq.matches ? 'dark' : 'light') : mode;
    doc.setAttribute('data-theme', resolved);
    doc.setAttribute('data-theme-mode', mode);
    var ms = document.querySelector('meta[name="color-scheme"]');
    if (ms) ms.setAttribute('content', mode === 'auto' ? 'light dark' : mode);
    var mt = document.querySelector('meta[name="theme-color"]');
    if (mt) mt.setAttribute('content', resolved === 'dark' ? '#060B18' : '#1D4ED8');
  } catch (e) {}
})();
