'use strict';
(() => {
  // Operational aggregates only. Raw attempt keys never leave this browser.
  // This queue is optional: an unavailable statistics service cannot interrupt learning.
  const storageKey = 'nafs-operation-queue-v1', maxAge = 86400000, maxQueue = 32;
  const kinds = new Set(['learning_completed', 'pdf_prepared']);
  const pending = new Map(), acknowledged = new Set();
  let inFlight = null, controller = null, suspended = false;
  function valid(row) {
    return row && kinds.has(row.kind) && typeof row.eventId === 'string' && /^[0-9a-f]{64}$/.test(row.eventId)
      && Number.isSafeInteger(row.occurredAt) && Date.now() - row.occurredAt <= maxAge && row.occurredAt - Date.now() <= 60000;
  }
  function clean(row) { return { kind: row.kind, eventId: row.eventId, occurredAt: row.occurredAt }; }
  function stored() {
    try {
      const rows = JSON.parse(localStorage.getItem(storageKey) || '[]');
      return Array.isArray(rows) ? rows.filter(valid).slice(-maxQueue).map(clean) : [];
    } catch { return []; }
  }
  function persist() {
    const rows = new Map(stored().map(row => [row.eventId, row]));
    for (const [id, row] of pending) if (valid(row)) rows.set(id, clean(row));
    for (const id of acknowledged) rows.delete(id);
    const bounded = [...rows.values()].sort((a, b) => a.occurredAt - b.occurredAt).slice(-maxQueue);
    try {
      if (bounded.length) localStorage.setItem(storageKey, JSON.stringify(bounded));
      else localStorage.removeItem(storageKey);
    } catch { /* The in-memory queue still works when browser storage is unavailable. */ }
    return bounded;
  }
  function drop(id) {
    pending.delete(id); acknowledged.add(id); persist();
    if (acknowledged.size > 256) acknowledged.delete(acknowledged.values().next().value);
  }
  function maySend() { return !suspended && document.visibilityState !== 'hidden' && !document.prerendering && navigator.onLine !== false; }
  async function send(row) {
    controller = new AbortController();
    const current = controller, timeout = setTimeout(() => current.abort(), 8000);
    try {
      const response = await fetch('/api/platform-activity', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: current.signal,
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(clean(row)),
      });
      let data;
      try { data = await response.json(); } catch { return { retry: true }; }
      if (data?.preview || data?.readOnly) return { skip: true };
      if (response.status === 409 && data?.error === 'visitor_required') return { prepare: true };
      if (response.status === 429 || response.status >= 500) return { retry: true };
      if (!response.ok) return { skip: true };
      return data?.recorded === true || data?.duplicate === true ? { accepted: true, metrics: data.metrics } : { retry: true };
    } finally { clearTimeout(timeout); if (controller === current) controller = null; }
  }
  async function run() {
    for (const row of persist()) if (!acknowledged.has(row.eventId)) pending.set(row.eventId, row);
    // A live Map iterator also processes an operation completed while a request is in flight.
    for (const [id, row] of pending) {
      if (!valid(row)) { drop(id); continue; }
      if (!maySend()) break;
      try {
        let result = await send(row);
        if (result.prepare && window.nafsStats?.refresh) {
          await window.nafsStats.refresh();
          if (!maySend()) break;
          result = await send(row);
        }
        if (result.retry || result.prepare) break;
        drop(id);
        if (result.accepted) window.dispatchEvent(new CustomEvent('nafs-operations-updated', { detail: result.metrics }));
      } catch { break; }
    }
  }
  function flush() {
    if (inFlight) return inFlight;
    if (!maySend()) return Promise.resolve();
    inFlight = run().catch(() => {}).finally(() => { inFlight = null; });
    return inFlight;
  }
  async function record(kind, stableKey) {
    try {
      if (!kinds.has(kind) || (stableKey !== undefined && (typeof stableKey !== 'string' || !stableKey || stableKey.length > 512))) return false;
      if (kind === 'learning_completed' && !stableKey) return false;
      if (!crypto?.subtle || (!stableKey && !crypto.randomUUID)) return false;
      const raw = kind + ':' + (stableKey || crypto.randomUUID());
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
      const eventId = Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('');
      if (acknowledged.has(eventId) || pending.has(eventId)) return false;
      pending.set(eventId, { kind, eventId, occurredAt: Date.now() });
      if (pending.size > maxQueue) pending.delete(pending.keys().next().value);
      persist(); void flush();
      return true;
    } catch { return false; }
  }
  window.NafsMetrics = { record };
  window.addEventListener('online', () => { void flush(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') controller?.abort();
    else void flush();
  });
  window.addEventListener('pagehide', () => { suspended = true; controller?.abort(); });
  window.addEventListener('pageshow', () => { suspended = false; void flush(); });
  document.addEventListener('prerenderingchange', () => { void flush(); });
  void flush();
})();
