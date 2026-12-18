'use strict';
(() => {
  const copy = value => JSON.parse(JSON.stringify(value));
  function create({key, normalize, merge, onCommit, onError}) {
    const queue = [];
    const maxQueuedOperations = 32, maxQueuedBytes = 8 * 1024 * 1024;
    let inFlight = null, cancelCurrent = null, queuedBytes = 0, blocked = false, blockedLocal = null;
    function report(reason) { onError(reason); window.dispatchEvent(new Event('nafs-storage-error')); }
    function apply(operation, remote) {
      return operation.replace || !remote ? copy(operation.local)
        : merge(copy(operation.base), copy(operation.local), copy(remote));
    }
    function overlay(remote) {
      if (blocked) return copy(blockedLocal);
      return queue.reduce((next, operation) => apply(operation, next), copy(remote));
    }
    function commit() {
      let durable = null, committed = 0;
      try {
        do {
          durable = null;
          while (queue.length) {
            if (++committed > 64) {
              blocked = true; blockedLocal = copy(queue.at(-1).local); queue.length = 0; queuedBytes = 0;
              report('queue-full'); return false;
            }
            let remote = null;
            try { remote = normalize(JSON.parse(localStorage.getItem(key) || 'null')); } catch {}
            durable = apply(queue[0], remote);
            localStorage.setItem(key, JSON.stringify(durable));
            queuedBytes -= queue.shift().bytes;
          }
          if (durable) onCommit(durable);
          // onCommit can emit a state event that queues another local save.
          // Drain that intent under the same lock before resolving success.
        } while (queue.length && !blocked);
        if (blocked) return false;
        return true;
      } catch { report('write-failed'); return false; }
    }
    function flush() {
      if (inFlight) return inFlight;
      if (blocked) return Promise.resolve(false);
      if (!queue.length) return Promise.resolve(true);
      // Without this API the bounded latest-read merge still works, but does
      // not claim atomicity between separate browser event loops.
      if (!navigator.locks?.request) {
        // Retain synchronous localStorage behavior while installing the guard
        // before onCommit can re-enter write(). Nested work stays in one drain.
        let finish;
        const result = new Promise(resolve => { finish = resolve; });
        inFlight = result;
        const saved = commit();
        inFlight = null; finish(saved);
        return result;
      }
      let cancelled = false, timer;
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const deadline = new Promise(resolve => {
        cancelCurrent = reason => { if (cancelled) return; cancelled = true; controller?.abort(); if (reason) report(reason); resolve(false); };
        timer = setTimeout(() => cancelCurrent?.('lock-timeout'), 8000);
      });
      const locked = navigator.locks.request(key, {mode: 'exclusive', ...(controller ? {signal: controller.signal} : {})}, () => cancelled ? false : commit())
        .catch(() => { if (!cancelled) report('lock-unavailable'); return false; });
      inFlight = Promise.race([locked, deadline]).finally(() => { cancelled = true; clearTimeout(timer); inFlight = null; cancelCurrent = null; });
      return inFlight;
    }
    return Object.freeze({
      write({base, local, replace = false}) {
        // Capture intent before waiting: add, then remove, must remain two
        // ordered operations even when another tab is holding the lock.
        if (blocked && !replace) { blockedLocal = copy(local); return Promise.resolve(false); }
        const wasBlocked = blocked;
        if (replace && blocked) { blocked = false; blockedLocal = null; }
        const bytes = 2 * (JSON.stringify(base).length + JSON.stringify(local).length);
        if (queue.length >= maxQueuedOperations || queuedBytes + bytes > maxQueuedBytes) {
          // Do not accumulate whole snapshots forever while storage is full
          // or another context holds a lock. Preserve the latest session in
          // memory for export; an explicit restore is needed to resume writes.
          blocked = true; blockedLocal = copy(local); queue.length = 0; queuedBytes = 0;
          cancelCurrent?.(); report('queue-full'); return Promise.resolve(false);
        }
        queue.push({base: copy(base), local: copy(local), replace, bytes}); queuedBytes += bytes;
        if (wasBlocked && inFlight) return inFlight.then(() => flush());
        return flush();
      },
      whenSaved: () => blocked ? Promise.resolve(false) : inFlight || Promise.resolve(queue.length === 0),
      overlay,
    });
  }
  window.NafsStateStore = Object.freeze({create});
})();
