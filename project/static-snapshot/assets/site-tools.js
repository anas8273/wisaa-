'use strict';
(() => {
  const dialog = document.querySelector('#gettingStartedDialog');
  const tabs = [...document.querySelectorAll('[data-guide-tab]')];
  let guideTrigger = null, guideNavigating = false;

  function selectGuide(role, focus = false) {
    for (const tab of tabs) {
      const selected = tab.dataset.guideTab === role;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected;
      if (selected && focus) tab.focus({ preventScroll: true });
    }
  }
  function openGuide(trigger) {
    if (!dialog || document.querySelector('dialog[open]:not(#gettingStartedDialog)')) return;
    guideTrigger = trigger || document.activeElement;
    guideNavigating = false;
    if (typeof closeNav === 'function') closeNav();
    if (!dialog.open) dialog.showModal();
    const selected = tabs.find(tab => tab.getAttribute('aria-selected') === 'true') || tabs[0];
    selected?.focus({ preventScroll: true });
  }
  function leaveGuide(action) {
    guideNavigating = true;
    dialog.close();
    action();
  }
  document.addEventListener('click', event => {
    const open = event.target.closest('[data-open-guide]');
    if (open) { openGuide(open); return; }
    const tab = event.target.closest('[data-guide-tab]');
    if (tab) { selectGuide(tab.dataset.guideTab); return; }
    const route = event.target.closest('[data-guide-route]');
    if (route) leaveGuide(() => {
      if (typeof go === 'function') go(route.dataset.guideRoute);
      window.nafsUI?.focusPage();
    });
    if (event.target.closest('[data-guide-settings]')) leaveGuide(() => document.querySelector('#settingsBtn')?.click());
  });
  dialog?.addEventListener('keydown', event => {
    const index = tabs.indexOf(document.activeElement);
    if (index === -1 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowLeft' ? 1 : -1) + tabs.length) % tabs.length;
    selectGuide(tabs[next].dataset.guideTab, true);
  });
  dialog?.addEventListener('close', () => {
    if (!guideNavigating && guideTrigger?.isConnected) guideTrigger.focus({ preventScroll: true });
    guideTrigger = null;
    guideNavigating = false;
  });
  window.nafsGuide = { open: openGuide };

  const root = document.querySelector('#siteStats');
  if (!root) return;
  const visitors = document.querySelector('#visitorCount');
  const status = document.querySelector('#statsStatus'), since = document.querySelector('#statsSince');
  const retry = document.querySelector('#retryStats');
  const operationRows = [
    { key: 'completedRounds', count: document.querySelector('#completedRoundCount'), since: document.querySelector('#completedRoundSince'), empty: 'بانتظار أول جولة مكتملة.' },
    { key: 'preparedPdfs', count: document.querySelector('#preparedPdfCount'), since: document.querySelector('#preparedPdfSince'), empty: 'بانتظار أول ملف.' },
  ];
  const operationStatus = document.querySelector('#operationStatsStatus');
  const hasOperations = Boolean(operationStatus && operationRows.every(row => row.count && row.since));
  const numberFormat = new Intl.NumberFormat('ar-SA');
  const dateFormat = new Intl.DateTimeFormat('ar-SA-u-ca-gregory', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Riyadh' });
  let inFlight = null, hasSnapshot = false, hasStarted = false;
  let operationInFlight = null, operationSnapshot = null, visitorRetry = false, operationRetry = false;

  function retryState() {
    retry.hidden = !visitorRetry && !operationRetry;
    retry.disabled = Boolean(inFlight || operationInFlight);
  }

  function validOperationMetric(value) {
    if (!value || !Number.isSafeInteger(value.total) || value.total < 0) throw new Error('invalid_operations');
    if (value.total === 0) {
      if (value.startedAt !== null || value.updatedAt !== null) throw new Error('invalid_operation_period');
    } else if (![value.startedAt, value.updatedAt].every(time => Number.isSafeInteger(time) && time > 0 && Number.isFinite(new Date(time).getTime())) || value.updatedAt < value.startedAt) throw new Error('invalid_operation_period');
    return { total: value.total, startedAt: value.startedAt, updatedAt: value.updatedAt };
  }
  function renderOperations(data) {
    if (data?.preview || data?.readOnly) {
      for (const row of operationRows) { row.count.textContent = '—'; row.since.textContent = ''; }
      operationSnapshot = null;
      operationStatus.textContent = 'إحصاءات الأنشطة غير متاحة في هذه الجلسة.';
      root.dataset.operationStatsState = 'unavailable';
      return;
    }
    const metrics = Object.fromEntries(operationRows.map(row => [row.key, validOperationMetric(data?.metrics?.[row.key])]));
    for (const row of operationRows) {
      const previous = operationSnapshot?.[row.key], next = metrics[row.key];
      // A slow GET cannot erase a newer confirmed completion response.
      if (previous && ((previous.updatedAt || 0) > (next.updatedAt || 0) || previous.updatedAt === next.updatedAt && previous.total > next.total)) metrics[row.key] = previous;
    }
    for (const row of operationRows) {
      const value = metrics[row.key];
      row.count.textContent = numberFormat.format(value.total);
      row.since.textContent = value.startedAt === null ? row.empty : `منذ ${dateFormat.format(new Date(value.startedAt))}`;
    }
    operationSnapshot = metrics;
    operationStatus.textContent = '';
    root.dataset.operationStatsState = 'ready';
  }
  function refreshOperations() {
    if (!hasOperations) return Promise.resolve();
    if (operationInFlight) return operationInFlight;
    const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 8000);
    operationRetry = false;
    root.dataset.operationStatsState = operationSnapshot ? 'updating' : 'loading';
    operationStatus.textContent = operationSnapshot ? 'جارٍ تحديث نشاط المنصة…' : 'جارٍ تحميل نشاط المنصة…';
    operationInFlight = (async () => {
      const response = await fetch('/api/platform-activity', { method: 'GET', credentials: 'same-origin', cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error('operations_unavailable');
      renderOperations(await response.json());
    })().catch(() => {
      operationStatus.textContent = operationSnapshot ? 'تعذّر تحديث النشاط؛ تظهر آخر أعداد جرى تحميلها.' : 'تعذّر تحميل نشاط المنصة الآن. يمكنك إعادة المحاولة.';
      root.dataset.operationStatsState = operationSnapshot ? 'stale' : 'unavailable';
      operationRetry = true;
    }).finally(() => { clearTimeout(timeout); operationInFlight = null; retryState(); });
    retryState();
    return operationInFlight;
  }
  if (hasOperations) window.addEventListener('nafs-operations-updated', event => {
    try { renderOperations({ metrics: event.detail }); operationRetry = false; retryState(); } catch { /* Ignore malformed optional statistics updates. */ }
  });

  // Only browser-visitor aggregates have a corresponding public feature. The
  // legacy account aggregate is not an activity, membership or live-user count.
  // Keep it out of both the display and this display's validation dependencies.
  function statsState(value) { root.dataset.statsState = value; }

  async function request(method, prepare = false) {
    const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch('/api/site-stats' + (prepare ? '?prepare=1' : ''), { method, credentials: 'same-origin', cache: 'no-store', signal: controller.signal });
      const data = await response.json();
      // A repaired invalid cookie uses HTTP 400; let the caller perform its one
      // bounded retry after the browser has applied the server's Set-Cookie.
      if (method === 'POST' && data?.cookieReady === false && !data.preview && !data.readOnly) return { needsCookie: true };
      if (!response.ok) throw new Error('statistics_unavailable');
      return data;
    } finally { clearTimeout(timeout); }
  }
  function render(data) {
    if (data?.preview || data?.readOnly) {
      visitors.textContent = '—';
      since.textContent = '';
      status.textContent = 'الإحصاءات غير متاحة في هذه الجلسة.';
      statsState('unavailable');
      hasSnapshot = false;
      return false;
    }
    if (!data || !Number.isSafeInteger(data.visitors) || data.visitors < 0) throw new Error('invalid_statistics');
    if (data.startedAt !== null && (!Number.isSafeInteger(data.startedAt) || data.startedAt <= 0 || !Number.isFinite(new Date(data.startedAt).getTime()))) throw new Error('invalid_statistics_date');
    if ((data.visitors === 0) !== (data.startedAt === null)) throw new Error('incomplete_statistics');
    visitors.textContent = numberFormat.format(data.visitors);
    since.textContent = data.startedAt === null ? 'بانتظار أول زيارة.' : `منذ ${dateFormat.format(new Date(data.startedAt))}`;
    status.textContent = '';
    statsState('ready');
    hasSnapshot = true;
    return true;
  }
  async function cycle(canRecord) {
    const data = await request('GET', canRecord);
    if (!render(data)) return;
    if (!canRecord) {
      status.textContent = '';
      return;
    }
    let recorded = await request('POST');
    if (recorded.needsCookie) recorded = await request('POST');
    if (recorded.needsCookie) {
      status.textContent = '';
      return;
    }
    // A service/preview session can read aggregates without a visitor identity.
    // Keep a successful aggregate snapshot, but never invent a recorded visit.
    if (recorded.preview || recorded.readOnly) {
      status.textContent = '';
      return;
    }
    render(recorded);
  }
  async function coordinatedCycle() {
    if (!navigator.locks?.request) return cycle(false);
    const controller = new AbortController();
    let acquired = false;
    const timer = setTimeout(() => { if (!acquired) controller.abort(); }, 8000);
    try {
      // The entire bootstrap is serialized across tabs: a second first-time
      // tab reads the cookie established by the first before it can write.
      return await navigator.locks.request('nafs-site-stats-v1', { mode: 'exclusive', signal: controller.signal }, async () => {
        acquired = true;
        clearTimeout(timer);
        return cycle(true);
      });
    } finally { clearTimeout(timer); }
  }
  function refresh() {
    if (inFlight) return inFlight;
    root.setAttribute('aria-busy', 'true');
    statsState(hasSnapshot ? 'updating' : 'loading');
    visitorRetry = false;
    retry.hidden = !operationRetry;
    retry.disabled = true;
    status.textContent = hasSnapshot ? 'جارٍ تحديث الإحصاءات…' : 'جارٍ تحميل الإحصاءات…';
    inFlight = coordinatedCycle().catch(() => {
      status.textContent = hasSnapshot ? 'تعذّر تحديث الإحصاءات؛ تظهر آخر أعداد جرى تحميلها.' : 'تعذّر تحميل الإحصاءات الآن. يمكنك إعادة المحاولة.';
      statsState(hasSnapshot ? 'stale' : 'unavailable');
      visitorRetry = true;
    }).finally(() => {
      root.setAttribute('aria-busy', 'false');
      inFlight = null;
      retryState();
    });
    return inFlight;
  }
  window.nafsStats = { refresh };
  retry.addEventListener('click', () => { void refresh(); void refreshOperations(); });
  function startWhenVisible() {
    if (hasStarted || document.visibilityState === 'hidden' || document.prerendering) return;
    hasStarted = true;
    document.removeEventListener('visibilitychange', startWhenVisible);
    document.removeEventListener('prerenderingchange', startWhenVisible);
    refresh();
    refreshOperations();
  }
  document.addEventListener('visibilitychange', startWhenVisible);
  document.addEventListener('prerenderingchange', startWhenVisible);
  startWhenVisible();
})();
