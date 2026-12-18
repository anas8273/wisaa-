/* Presentation-only measurement. No sessions, requests, answers, or storage. */
(() => {
  'use strict';
  if (window.__nafsMobileLayout) return;
  window.__nafsMobileLayout = true;
  let dock;
  let pending = false;
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
  function measure() {
    pending = false;
    const next = document.querySelector('.mobile-dock');
    if (next !== dock) {
      if (dock) observer?.unobserve(dock);
      dock = next;
      if (dock) observer?.observe(dock);
    }
    const height = dock && getComputedStyle(dock).display !== 'none'
      ? Math.ceil(dock.getBoundingClientRect().height) : 0;
    const value = height + 'px';
    if (document.documentElement.style.getPropertyValue('--nafs-bottom-dock') !== value)
      document.documentElement.style.setProperty('--nafs-bottom-dock', value);
  }
  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(measure);
  }
  function start() {
    measure();
    window.addEventListener('resize', schedule, {passive: true});
    window.addEventListener('hashchange', schedule);
    window.addEventListener('pageshow', schedule);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once: true});
  else start();
})();
