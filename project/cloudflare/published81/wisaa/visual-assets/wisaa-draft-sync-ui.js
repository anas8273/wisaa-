// Wisaa Draft Sync & Guest Persistence UI (0 B Worker bundle impact).
// Mounts at #cw-sync-root. Handles:
// - L01/W04: Pre-edit guest storage disclosure, full IndexedDB+localStorage draft persistence
//   (questions, images/attachments, school header/logo, print settings, source references) across tab close/reopen.
// - W04: Complete .wisaa.json backup Export + SHA-256 verified Import/Restore.
// - L02/T01: Explicit consent migration dialog preserving same-name cloud drafts, deterministic
//   idempotent draftId for network-drop safety, and mandatory verified GET readback before clearing local draft.
// - L04/O03: Full per-question multi-device conflict merge UI (>12 diffs, aligned by stable q.id,
//   comparing full text, options, marks, answerKey, and image hashes) + server approval revocation notice.
(() => {
  'use strict';

  const LS_KEY = 'wisaa.guest.draft.v2';
  const LEGACY_LS_KEY = 'wisaa_create_v1';
  const CONSENT_LOG_KEY = 'wisaa.guest.consent.log.v1';
  const IDB_NAME = 'wisaa_guest_drafts_db';
  const IDB_STORE = 'drafts';
  const IDB_KEY = 'active_draft';
  const BACKUP_FORMAT = 'wisaa.backup.v2';
  const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

  let hydrated = false;
  let inflightLoad = null;
  let lastKnownDraft = null;

  const arNum = x => String(x).replace(/[0-9]/g, c => '٠١٢٣٤٥٦٧٨٩'[c]);
  const normTitle = s => String(s || '')
    .normalize('NFKC')
    .replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, c => String(c.charCodeAt(0) - 1776))
    .replace(/[\u00ad\u061c\u0640\u064b-\u065f\u0670\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();

  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') node.className = String(v);
      else if (k === 'style' && typeof v === 'object' && node.style) Object.assign(node.style, v);
      else if (k.startsWith('on') && typeof v === 'function') node[k] = v;
      else if (k === 'checked' || k === 'disabled' || k === 'hidden' || k === 'value') node[k] = v;
      else node.setAttribute(k, String(v));
    }
    for (const ch of children.flat()) {
      if (ch === null || ch === undefined || ch === false) continue;
      node.appendChild(typeof ch === 'string' || typeof ch === 'number' ? document.createTextNode(String(ch)) : ch);
    }
    return node;
  }

  function sanitizeObject(val, depth = 0) {
    if (depth > 20 || val === null || val === undefined) return val;
    if (typeof val !== 'object') return val;
    if (Array.isArray(val)) return val.map(x => sanitizeObject(x, depth + 1));
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      if (FORBIDDEN_KEYS.has(k)) continue;
      out[k] = sanitizeObject(v, depth + 1);
    }
    return out;
  }

  function canonicalStringify(val) {
    if (val === null || typeof val !== 'object') return JSON.stringify(val);
    if (Array.isArray(val)) return '[' + val.map(canonicalStringify).join(',') + ']';
    const keys = Object.keys(val).filter(k => !FORBIDDEN_KEYS.has(k) && val[k] !== undefined).sort();
    return '{' + keys.map(k => JSON.stringify(k) + ':' + canonicalStringify(val[k])).join(',') + '}';
  }

  function fallbackHashHex(str) {
    // Deterministic 64-hex digest fallback only when crypto.subtle is unavailable (non-secure context).
    const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      for (let j = 0; j < 8; j++) {
        h[j] = Math.imul(h[j] ^ (c + j * 31 + i), 0x01000193) >>> 0;
        h[j] = ((h[j] << 7) | (h[j] >>> 25)) >>> 0;
      }
    }
    return h.map(x => x.toString(16).padStart(8, '0')).join('');
  }

  async function sha256Hex(str) {
    const text = String(str ?? '');
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder === 'function') {
      try {
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
        return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
      } catch {}
    }
    return fallbackHashHex(text);
  }

  // ---- IndexedDB + localStorage dual persistence ----
  function openIdb() {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    return new Promise(resolve => {
      try {
        const req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async function idbPut(key, value) {
    const db = await openIdb();
    if (!db) return false;
    return new Promise(resolve => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(value, key);
        tx.oncomplete = () => { try { db.close(); } catch {} resolve(true); };
        tx.onerror = () => { try { db.close(); } catch {} resolve(false); };
      } catch {
        try { db.close(); } catch {}
        resolve(false);
      }
    });
  }

  async function idbGet(key) {
    const db = await openIdb();
    if (!db) return null;
    return new Promise(resolve => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = () => { try { db.close(); } catch {} resolve(req.result ?? null); };
        req.onerror = () => { try { db.close(); } catch {} resolve(null); };
      } catch {
        try { db.close(); } catch {}
        resolve(null);
      }
    });
  }

  async function idbDelete(key) {
    const db = await openIdb();
    if (!db) return false;
    return new Promise(resolve => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).delete(key);
        tx.oncomplete = () => { try { db.close(); } catch {} resolve(true); };
        tx.onerror = () => { try { db.close(); } catch {} resolve(false); };
      } catch {
        try { db.close(); } catch {}
        resolve(false);
      }
    });
  }

  function normalizeDraftState(raw) {
    const s = sanitizeObject(raw && typeof raw === 'object' ? raw : {});
    const rawList = Array.isArray(s.items) && s.items.length
      ? s.items
      : (Array.isArray(s.questions) && s.questions.length
        ? s.questions
        : (Array.isArray(s.items) ? s.items : (Array.isArray(s.questions) ? s.questions : [])));
    const normalizedItems = rawList.map((q, idx) => {
      const cleanQ = sanitizeObject(q && typeof q === 'object' ? q : {});
      if (!cleanQ.id) cleanQ.id = 'q_' + (idx + 1);
      return cleanQ;
    });
    const print = sanitizeObject(s.print && typeof s.print === 'object' ? s.print : {});
    const referenceMedia = Array.isArray(s.referenceMedia) ? s.referenceMedia : [];
    const units = Array.isArray(s.units) ? s.units : [];
    return {
      version: 2,
      title: String(s.title || '').trim(),
      subject: String(s.subject || '').trim(),
      grade: s.grade === undefined || s.grade === null ? '' : String(s.grade).trim(),
      stage: String(s.stage || '').trim(),
      term: s.term === undefined || s.term === null ? '' : String(s.term).trim(),
      track: String(s.track || '').trim(),
      examType: String(s.examType || 'other').trim(),
      topic: String(s.topic || '').trim(),
      extraTopic: String(s.extraTopic || '').trim(),
      raw: typeof s.raw === 'string' ? s.raw : '',
      promptText: typeof s.promptText === 'string' ? s.promptText : '',
      units,
      blueprintSpec: s.blueprintSpec ?? null,
      items: normalizedItems,
      questions: normalizedItems.map(q => sanitizeObject(q)),
      print,
      sourceImage: s.sourceImage ?? null,
      sourceImageName: String(s.sourceImageName || '').trim(),
      sourceText: typeof s.sourceText === 'string' ? s.sourceText : '',
      sourceReference: s.sourceReference ?? null,
      referenceMedia,
      savedAt: Number(s.savedAt) || Date.now(),
    };
  }

  function hasDraftContent(d) {
    if (!d || typeof d !== 'object') return false;
    const list = Array.isArray(d.items) && d.items.length
      ? d.items
      : (Array.isArray(d.questions) ? d.questions : []);
    return list.length > 0 || Boolean(
      String(d.title || '').trim() ||
      String(d.subject || '').trim() ||
      String(d.topic || '').trim() ||
      String(d.extraTopic || '').trim() ||
      String(d.raw || '').trim() ||
      String(d.promptText || '').trim() ||
      String(d.sourceText || '').trim() ||
      d.sourceImage ||
      d.sourceReference ||
      (Array.isArray(d.referenceMedia) && d.referenceMedia.length > 0) ||
      (Array.isArray(d.units) && d.units.length > 0) ||
      d.blueprintSpec ||
      d.print?.logoDataUrl ||
      String(d.print?.schoolName || '').trim() ||
      String(d.print?.headerText || '').trim()
    );
  }

  function readLocalStorageDraftSync() {
    if (typeof localStorage === 'undefined') return null;
    for (const key of [LS_KEY, LEGACY_LS_KEY]) {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = normalizeDraftState(JSON.parse(raw));
        if (hasDraftContent(parsed)) return parsed;
      } catch {}
    }
    return null;
  }

  async function saveGuestDraft(rawState, opts = {}) {
    const draft = normalizeDraftState({...rawState, savedAt: Date.now()});
    if (!hasDraftContent(draft) && opts.allowEmpty !== true) {
      const existing = lastKnownDraft || readLocalStorageDraftSync() || await idbGet(IDB_KEY);
      if (hasDraftContent(existing)) {
        return {ok: true, skipped: true, reason: 'empty_draft_preserved_existing', record: normalizeDraftState(existing)};
      }
      return {ok: true, skipped: true, reason: 'empty_draft_noop', record: draft};
    }
    const contentHash = await sha256Hex(canonicalStringify({
      title: draft.title,
      subject: draft.subject,
      grade: draft.grade,
      stage: draft.stage,
      term: draft.term,
      examType: draft.examType,
      items: draft.items,
      print: draft.print,
      sourceImage: draft.sourceImage,
      sourceText: draft.sourceText,
      sourceReference: draft.sourceReference,
      referenceMedia: draft.referenceMedia,
    }));
    const record = {...draft, contentHash};
    const idbOk = await idbPut(IDB_KEY, record);
    let lsOk = false;
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(LS_KEY, JSON.stringify(record));
        lsOk = true;
      } catch {
        // Large images exceeded localStorage quota: save lightweight pointer + text in localStorage while full blobs live in IndexedDB.
        if (idbOk) {
          try {
            const slim = {...record, storedInIdb: true, sourceImage: record.sourceImage ? '[idb]' : null, referenceMedia: []};
            localStorage.setItem(LS_KEY, JSON.stringify(slim));
            lsOk = true;
          } catch {}
        }
      }
    }
    hydrated = true;
    lastKnownDraft = record;
    return {ok: idbOk || lsOk, storage: idbOk ? 'indexeddb+localstorage' : (lsOk ? 'localstorage' : 'none'), record};
  }

  async function loadGuestDraft() {
    if (inflightLoad) return inflightLoad;
    inflightLoad = (async () => {
      try {
        const fromIdb = await idbGet(IDB_KEY);
        const normIdb = fromIdb && typeof fromIdb === 'object' ? normalizeDraftState(fromIdb) : null;
        const idbValid = hasDraftContent(normIdb);
        const fromLs = readLocalStorageDraftSync();
        hydrated = true;
        if (idbValid && fromLs) {
          const idbTs = Number(normIdb.savedAt) || 0;
          const lsTs = Number(fromLs.savedAt) || 0;
          const chosen = (!fromLs.storedInIdb && lsTs > idbTs) ? fromLs : normIdb;
          lastKnownDraft = chosen;
          return normalizeDraftState(chosen);
        }
        if (idbValid) {
          lastKnownDraft = normIdb;
          return normalizeDraftState(normIdb);
        }
        if (fromLs) {
          lastKnownDraft = fromLs;
          return normalizeDraftState(fromLs);
        }
        return null;
      } finally {
        inflightLoad = null;
      }
    })();
    return inflightLoad;
  }

  async function clearGuestDraftStorage() {
    lastKnownDraft = null;
    hydrated = true;
    await idbDelete(IDB_KEY);
    const clearStores = store => {
      if (!store) return;
      try { store.removeItem(LS_KEY); } catch {}
      try { store.removeItem(LEGACY_LS_KEY); } catch {}
      try {
        const toRemove = [];
        for (let i = 0; i < store.length; i++) {
          const k = store.key(i);
          if (k && (k.startsWith('wisaa_create_v2:guest') || k.startsWith('wisaa_create_undo_v2:guest'))) toRemove.push(k);
        }
        for (const k of toRemove) store.removeItem(k);
      } catch {}
    };
    if (typeof localStorage !== 'undefined') clearStores(localStorage);
    if (typeof sessionStorage !== 'undefined') clearStores(sessionStorage);
  }

  function recordConsentLog(entry) {
    if (typeof localStorage === 'undefined') return;
    try {
      const prev = JSON.parse(localStorage.getItem(CONSENT_LOG_KEY) || '[]');
      const list = Array.isArray(prev) ? prev : [];
      list.push({at: new Date().toISOString(), ...sanitizeObject(entry)});
      localStorage.setItem(CONSENT_LOG_KEY, JSON.stringify(list.slice(-30)));
    } catch {}
  }

  function readConsentLog() {
    if (typeof localStorage === 'undefined') return [];
    try {
      const parsed = JSON.parse(localStorage.getItem(CONSENT_LOG_KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
  }

  // ---- Complete .wisaa.json Export & Verified Import/Restore (W04) ----
  async function exportBackupJson(rawState, {triggerDownload = true} = {}) {
    const draft = normalizeDraftState(rawState);
    const body = {
      format: BACKUP_FORMAT,
      exportedAt: new Date(draft.savedAt).toISOString(),
      title: draft.title,
      subject: draft.subject,
      grade: draft.grade,
      stage: draft.stage,
      term: draft.term,
      examType: draft.examType,
      items: draft.items,
      questions: draft.questions,
      print: draft.print,
      sourceImage: draft.sourceImage,
      sourceText: draft.sourceText,
      sourceReference: draft.sourceReference,
      referenceMedia: draft.referenceMedia,
    };
    const sha256 = await sha256Hex(canonicalStringify(body));
    const envelope = {...body, sha256};
    const json = JSON.stringify(envelope, null, 2);
    if (triggerDownload && typeof document !== 'undefined' && typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      const safeName = (draft.title || 'wisaa-draft').replace(/[^\u0600-\u06FFa-zA-Z0-9_-]+/g, '-').slice(0, 60) || 'wisaa-draft';
      const url = URL.createObjectURL(new Blob([json], {type: 'application/json;charset=utf-8'}));
      const a = el('a', {href: url, download: safeName + '.wisaa.json'});
      document.body?.appendChild(a);
      a.click();
      a.remove?.();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    }
    return {envelope, json, sha256};
  }

  async function importBackupJson(input) {
    let rawText = '';
    if (typeof input === 'string') rawText = input;
    else if (input && typeof input.text === 'function') rawText = await input.text();
    else throw new Error('صيغة ملف النسخة الاحتياطية غير مدعومة.');

    let parsed;
    try { parsed = JSON.parse(rawText); } catch {
      throw new Error('ملف .wisaa.json تالف أو غير صالح للقراءة.');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('بنية ملف النسخة الاحتياطية غير صحيحة.');
    }
    const clean = sanitizeObject(parsed);
    const fmt = String(clean.format || '');
    if (fmt && fmt !== BACKUP_FORMAT && fmt !== 'wisaa.backup.v1') {
      throw new Error('إصدار ملف النسخة الاحتياطية غير معروف: ' + fmt);
    }
    if (!Array.isArray(clean.questions) && !Array.isArray(clean.items)) {
      throw new Error('ملف النسخة الاحتياطية لا يحتوي على قائمة أسئلة صالحة.');
    }
    if (clean.sha256) {
      const {sha256: expected, ...withoutHash} = clean;
      const actual = await sha256Hex(canonicalStringify(withoutHash));
      if (String(expected).toLowerCase() !== actual.toLowerCase()) {
        throw new Error('فشل التحقق من سلامة ملف النسخة الاحتياطية (تطابق بصمة SHA-256)؛ لم تُستبدل مسودتك الحالية.');
      }
    }
    const restored = normalizeDraftState(clean);
    await saveGuestDraft(restored);
    return {ok: true, draft: restored, verifiedHash: Boolean(clean.sha256)};
  }

  // ---- Deterministic Migration Idempotency & Verified Readback (L02, T01) ----
  async function computeMigrationDraftId(guestDraft) {
    const d = normalizeDraftState(guestDraft);
    const digest = await sha256Hex(canonicalStringify({
      title: d.title,
      subject: d.subject,
      grade: d.grade,
      questions: d.questions,
      print: d.print,
      sourceText: d.sourceText,
    }));
    return 'exam_' + digest.slice(0, 32);
  }

  async function migrateGuestDraftSafely({
    guestDraft,
    cloudDrafts = [],
    consentDecision = 'migrate_separate',
    saveFn,
    fetchItemFn,
    logConsentFn,
  }) {
    if (!['migrate_separate', 'migrate_new'].includes(consentDecision)) {
      throw new Error('يلزم موافقة صريحة من المستخدم قبل نقل مسودة الضيف.');
    }
    const draft = normalizeDraftState(guestDraft);
    const sameNameExists = Array.isArray(cloudDrafts) && cloudDrafts.some(c => normTitle(c?.title) && normTitle(c.title) === normTitle(draft.title));
    const draftId = await computeMigrationDraftId(draft);
    const targetTitle = sameNameExists ? (draft.title + ' (نسخة ضيف منقولة)').slice(0, 190) : (draft.title || 'مسودة منقولة');
    const body = {
      draftId,
      kind: 'form',
      visibility: 'private',
      title: targetTitle,
      subject: draft.subject,
      grade: draft.grade,
      consentDecision,
      payload: {
        examType: draft.examType || 'other',
        questions: draft.questions,
        print: draft.print,
        sourceImage: draft.sourceImage,
        sourceText: draft.sourceText,
        sourceReference: draft.sourceReference,
        referenceMedia: draft.referenceMedia,
      },
    };
    const created = await saveFn(body);
    if (!created || !created.id) {
      throw new Error('لم يؤكد الخادم إنشاء المسودة المنقولة؛ أبقينا النسخة المحلية سليمة لإعادة المحاولة.');
    }
    // Mandatory server GET readback verification BEFORE removing local original!
    const readback = await fetchItemFn(created.id);
    const rbQuestions = Array.isArray(readback?.payload?.questions) ? readback.payload.questions : null;
    if (!readback || readback.id !== created.id || !rbQuestions || rbQuestions.length !== draft.questions.length) {
      throw new Error('فشل التحقق بالقراءة الراجعة (GET) من الخادم؛ أبقينا مسودتك المحلية سليمة دون حذف.');
    }
    await clearGuestDraftStorage();
    const consentEntry = {
      consentDecision,
      sameNameDetected: sameNameExists,
      draftId,
      targetId: created.id,
      targetTitle,
      replayed: Boolean(created.replayed),
      readbackVerified: true,
    };
    recordConsentLog(consentEntry);
    if (typeof logConsentFn === 'function') {
      try { await logConsentFn(consentEntry); } catch {}
    }
    return {ok: true, id: created.id, title: targetTitle, draftId, replayed: Boolean(created.replayed), localCleared: true, sameNamePreserved: sameNameExists, consentEntry};
  }

  // ---- Full Per-Question Diff Engine Beyond 12 Diffs (L04, O03) ----
  const FIELD_LABELS = {
    stem: 'نص السؤال',
    options: 'الخيارات',
    answerKey: 'مفتاح الإجابة',
    points: 'الدرجة/السلم',
    media: 'الصورة/المرفق',
    type: 'نوع السؤال',
    all: 'سؤال كامل',
    other: 'تفاصيل إضافية',
  };

  function mediaSignature(q) {
    return canonicalStringify([
      q?.image ?? null,
      q?.imageDataUrl ?? null,
      q?.media ?? null,
      q?.mediaHash ?? null,
      q?.attachments ?? null,
    ]);
  }

  function diffQuestionFields(sq, lq) {
    const fields = [];
    if (String(sq?.stem ?? sq?.q ?? '') !== String(lq?.stem ?? lq?.q ?? '')) fields.push('stem');
    if (canonicalStringify(sq?.options ?? null) !== canonicalStringify(lq?.options ?? null)) fields.push('options');
    if (canonicalStringify(sq?.answerKey ?? sq?.correctIndex ?? sq?.answer ?? null) !== canonicalStringify(lq?.answerKey ?? lq?.correctIndex ?? lq?.answer ?? null)) fields.push('answerKey');
    if (canonicalStringify([sq?.points ?? null, sq?.rubric ?? null]) !== canonicalStringify([lq?.points ?? null, lq?.rubric ?? null])) fields.push('points');
    if (mediaSignature(sq) !== mediaSignature(lq)) fields.push('media');
    if (String(sq?.type || 'mcq') !== String(lq?.type || 'mcq')) fields.push('type');
    return fields.length ? fields : ['other'];
  }

  function computeFullQuestionDiffs(serverPayload, localPayload) {
    const sq = Array.isArray(serverPayload?.questions) ? serverPayload.questions : (Array.isArray(serverPayload?.items) ? serverPayload.items : []);
    const lq = Array.isArray(localPayload?.questions) ? localPayload.questions : (Array.isArray(localPayload?.items) ? localPayload.items : []);
    const sMap = new Map(sq.map((q, i) => [String(q?.id || ('idx_' + i)), {q, i}]));
    const lMap = new Map(lq.map((q, i) => [String(q?.id || ('idx_' + i)), {q, i}]));
    const questionDiffs = [];

    for (const [id, {q: localQ, i: localIndex}] of lMap) {
      const srv = sMap.get(id);
      if (!srv) {
        questionDiffs.push({id, status: 'added', fields: ['all'], serverQ: null, localQ, serverIndex: -1, localIndex});
      } else if (canonicalStringify(srv.q) !== canonicalStringify(localQ)) {
        questionDiffs.push({id, status: 'modified', fields: diffQuestionFields(srv.q, localQ), serverQ: srv.q, localQ, serverIndex: srv.i, localIndex});
      }
    }
    for (const [id, {q: serverQ, i: serverIndex}] of sMap) {
      if (!lMap.has(id)) {
        questionDiffs.push({id, status: 'removed', fields: ['all'], serverQ, localQ: null, serverIndex, localIndex: -1});
      }
    }

    const titleChanged = String(serverPayload?.title ?? '') !== String(localPayload?.title ?? '');
    const printChanged = canonicalStringify(serverPayload?.print || {}) !== canonicalStringify(localPayload?.print || {});
    return {
      titleChanged,
      printChanged,
      totalDiffs: questionDiffs.length + (titleChanged ? 1 : 0) + (printChanged ? 1 : 0),
      questionDiffCount: questionDiffs.length,
      truncated: false,
      questionDiffs,
    };
  }

  function buildMergedPayload(serverItem, localDraft, decisions = {}) {
    const srvPayload = sanitizeObject(serverItem?.payload || {});
    const locPayload = sanitizeObject(localDraft?.payload || localDraft || {});
    const sq = Array.isArray(srvPayload.questions) ? srvPayload.questions : (Array.isArray(srvPayload.items) ? srvPayload.items : []);
    const lq = Array.isArray(locPayload.questions) ? locPayload.questions : (Array.isArray(locPayload.items) ? locPayload.items : []);
    const sMap = new Map(sq.map((q, i) => [String(q?.id || ('idx_' + i)), q]));
    const lMap = new Map(lq.map((q, i) => [String(q?.id || ('idx_' + i)), q]));
    const seen = new Set();
    const mergedQuestions = [];
    const order = [...sq.map((q, i) => String(q?.id || ('idx_' + i))), ...lq.map((q, i) => String(q?.id || ('idx_' + i)))];

    for (const id of order) {
      if (seen.has(id)) continue;
      seen.add(id);
      const sQ = sMap.get(id) || null;
      const lQ = lMap.get(id) || null;
      const choice = decisions[id] || (sQ && lQ && canonicalStringify(sQ) === canonicalStringify(lQ) ? 'server' : 'mine');
      if (choice === 'server') {
        if (sQ) mergedQuestions.push(sQ);
      } else if (choice === 'both') {
        if (sQ) mergedQuestions.push(sQ);
        if (lQ) mergedQuestions.push({...lQ, id: id + '_merged_' + (mergedQuestions.length + 1)});
      } else {
        if (lQ) mergedQuestions.push(lQ);
      }
    }

    const useLocalPrint = decisions.__print !== 'server';
    const useLocalTitle = decisions.__title !== 'server';
    return {
      title: useLocalTitle ? String(localDraft?.title || serverItem?.title || '') : String(serverItem?.title || ''),
      payload: {
        ...srvPayload,
        ...locPayload,
        print: useLocalPrint ? (locPayload.print || srvPayload.print || {}) : (srvPayload.print || {}),
        questions: mergedQuestions,
      },
      mergedDiffCount: Object.keys(decisions).filter(k => !k.startsWith('__')).length,
    };
  }

  // ---- Visible Accessible Dialogs (Zero innerHTML, Strict CSP) ----
  function closeExistingModal(id) {
    if (typeof document === 'undefined') return;
    document.getElementById(id)?.remove?.();
  }

  const THEME_CARD = 'var(--w-card, var(--wisaa-surface, var(--surface, Canvas)))';
  const THEME_SOFT = 'var(--w-soft, var(--wisaa-surface-subtle, var(--surface, Canvas)))';
  const THEME_INK = 'var(--w-ink, var(--wisaa-text, var(--ink, CanvasText)))';
  const THEME_MUTE = 'var(--w-mute, var(--wisaa-text-muted, var(--ink, CanvasText)))';
  const THEME_LINE = 'var(--w-line, var(--wisaa-border-strong, var(--border, currentColor)))';
  const THEME_WARN_BG = 'var(--wisaa-amber-soft, rgba(245, 158, 11, 0.16))';
  const THEME_WARN_BORDER = 'var(--wisaa-amber, #d97706)';
  const BTN_STYLE = {
    minHeight: '44px',
    padding: '8px 14px',
    borderRadius: '10px',
    border: '1.5px solid ' + THEME_LINE,
    background: THEME_SOFT,
    color: THEME_INK,
    font: 'inherit',
    fontSize: '0.85rem',
    fontWeight: '700',
    lineHeight: '1.2',
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    whiteSpace: 'nowrap',
  };

  function openGuestMigrationDialog({guestDraft, cloudDrafts = [], saveFn, fetchItemFn, logConsentFn, onComplete, onDefer}) {
    closeExistingModal('wisaa-guest-migration-modal');
    const draft = normalizeDraftState(guestDraft);
    const sameName = Array.isArray(cloudDrafts) && cloudDrafts.find(c => normTitle(c?.title) && normTitle(c.title) === normTitle(draft.title));
    const statusLine = el('p', {role: 'status', class: 'cw-sync-status'});
    const modal = el('div', {
      id: 'wisaa-guest-migration-modal',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': 'wisaa-mig-title',
      class: 'cw-sync-modal-backdrop',
      style: {position: 'fixed', inset: '0', background: 'rgba(6,11,24,.62)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: '9999', padding: '16px'},
    },
      el('div', {
        class: 'cw-sync-modal-card',
        dir: 'rtl',
        style: {background: THEME_CARD, color: THEME_INK, border: '1px solid ' + THEME_LINE, borderRadius: '14px', maxWidth: '540px', width: '100%', padding: '20px', boxShadow: '0 20px 50px rgba(0,0,0,.32)'},
      },
        el('h2', {id: 'wisaa-mig-title'}, 'لديك مسودة محلية من وضع الضيف'),
        el('p', {}, 'المسودة المحلية «' + (draft.title || 'بدون عنوان') + '» تحتوي على ' + arNum(draft.questions.length) + ' سؤال. اختر إجراءك الصريح قبل نقلها إلى حسابك:'),
        sameName
          ? el('div', {
              role: 'alert',
              class: 'cw-sync-warn cw-sync-same-name',
              'data-same-name-detected': 'true',
              style: {background: THEME_WARN_BG, color: THEME_INK, border: '1px solid ' + THEME_WARN_BORDER, padding: '12px', borderRadius: '10px', display: 'grid', gap: '8px'},
            },
              el('strong', {}, 'تنبيه تطابق الاسم: توجد مسودة سحابية بنفس العنوان «' + sameName.title + '». لن ندمجها أو نستبدلها تلقائيًا — اختر الإبقاء على النسختين مستقلتين أو الإبقاء محليًا:'),
              el('div', {
                class: 'cw-sync-side-by-side',
                style: {display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '8px'},
              },
                el('div', {
                  class: 'cw-sync-compare-card',
                  'data-side': 'cloud',
                  style: {background: THEME_CARD, color: THEME_INK, border: '1px solid ' + THEME_LINE, borderRadius: '8px', padding: '10px'},
                },
                  el('small', {style: {display: 'block', color: THEME_MUTE, fontWeight: '700'}}, 'النسخة السحابية في حسابك'),
                  el('strong', {style: {display: 'block', marginTop: '4px'}}, sameName.title || draft.title),
                  el('span', {style: {display: 'block', fontSize: '0.82em', color: THEME_MUTE, marginTop: '4px'}}, 'ستبقى محفوظة في حسابك دون أي تغيير أو استبدال.'),
                ),
                el('div', {
                  class: 'cw-sync-compare-card',
                  'data-side': 'guest',
                  style: {background: THEME_CARD, color: THEME_INK, border: '1px solid ' + THEME_LINE, borderRadius: '8px', padding: '10px'},
                },
                  el('small', {style: {display: 'block', color: THEME_MUTE, fontWeight: '700'}}, 'مسودة الضيف المحلية (' + arNum(draft.questions.length) + ' سؤال)'),
                  el('strong', {style: {display: 'block', marginTop: '4px'}}, (draft.title + ' (نسخة ضيف منقولة)').slice(0, 190)),
                  el('span', {style: {display: 'block', fontSize: '0.82em', color: THEME_MUTE, marginTop: '4px'}}, 'ستُحفظ كنسخة مستقلة، ولا تُحذف محليًا قبل التحقق بالقراءة الراجعة (GET).'),
                ),
              ),
            )
          : null,
        el('p', {style: {fontSize: '0.9em', color: THEME_MUTE}}, 'أمان النقل: لن نمسح النسخة المحلية إلا بعد تأكيد الخادم بالحفظ والتحقق بالقراءة الراجعة (GET). عند انقطاع الشبكة يمكنك إعادة المحاولة دون تكرار.'),
        statusLine,
        el('div', {class: 'cw-sync-actions', style: {display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '14px'}},
          el('button', {
            type: 'button',
            class: 'cw-btn cw-btn--main cw-btn-primary',
            style: {...BTN_STYLE},
            'data-action': 'migrate-separate',
            onclick: async e => {
              const btn = e.currentTarget;
              btn.disabled = true;
              statusLine.textContent = 'جارٍ النقل الآمن والتحقق من الخادم…';
              try {
                const res = await migrateGuestDraftSafely({guestDraft: draft, cloudDrafts, consentDecision: 'migrate_separate', saveFn, fetchItemFn, logConsentFn});
                statusLine.textContent = 'تم نقل المسودة والتحقق منها بنجاح (' + res.title + ').';
                modal.remove?.();
                onComplete?.(res);
              } catch (err) {
                btn.disabled = false;
                statusLine.textContent = err?.message || 'تعذّر النقل الآن؛ بقيت مسودتك المحلية سليمة لإعادة المحاولة.';
              }
            },
          }, sameName ? 'انقلها كنسخة مستقلة (إبقاء النسختين)' : 'انقل مسودة الضيف إلى حسابي'),
          el('button', {
            type: 'button',
            class: 'cw-btn cw-btn--sm cw-btn-secondary',
            style: {...BTN_STYLE},
            'data-action': 'defer-local',
            onclick: () => {
              recordConsentLog({consentDecision: 'defer_local', sameNameDetected: Boolean(sameName), title: draft.title});
              modal.remove?.();
              onDefer?.({consentDecision: 'defer_local'});
            },
          }, 'أبقِها محليًا دون نقل الآن'),
        ),
      ),
    );
    document.body?.appendChild(modal);
    return modal;
  }

  function openConflictMergeDialog({serverItem, localDraft, onApplyMerged, onSaveSeparateCopy, onLoadServer}) {
    closeExistingModal('wisaa-conflict-merge-modal');
    const srvPayload = {...(serverItem?.payload || {}), title: serverItem?.title || ''};
    const locPayload = {...(localDraft?.payload || localDraft || {}), title: localDraft?.title || ''};
    const summary = computeFullQuestionDiffs(srvPayload, locPayload);
    const decisions = {};
    for (const d of summary.questionDiffs) decisions[d.id] = 'mine';
    decisions.__title = 'mine';
    decisions.__print = 'mine';

    const statusLine = el('p', {role: 'status', class: 'cw-sync-status'});
    const listBox = el('div', {class: 'cw-conflict-list', style: {maxHeight: '50vh', overflowY: 'auto', display: 'grid', gap: '10px', marginTop: '12px'}});

    const updateAllChoice = choice => {
      for (const d of summary.questionDiffs) decisions[d.id] = choice;
      listBox.querySelectorAll?.('input[type="radio"]')?.forEach(r => { r.checked = r.value === choice; });
    };

    for (const [idx, diff] of summary.questionDiffs.entries()) {
      const badgeText = diff.fields.map(f => FIELD_LABELS[f] || f).join(' · ');
      const srvStem = diff.serverQ ? String(diff.serverQ.stem ?? diff.serverQ.q ?? '') : '— (غير موجود على الخادم)';
      const locStem = diff.localQ ? String(diff.localQ.stem ?? diff.localQ.q ?? '') : '— (محذوف محليًا)';
      const nameAttr = 'merge_q_' + idx;
      const makeRadio = (val, labelAr) => el('label', {style: {display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer', minHeight: '44px'}},
        el('input', {type: 'radio', name: nameAttr, value: val, checked: decisions[diff.id] === val, onchange: () => { decisions[diff.id] = val; }}),
        labelAr,
      );
      const card = el('article', {
        class: 'cw-diff-card',
        'data-diff-qid': diff.id,
        'data-diff-status': diff.status,
        style: {border: '1px solid ' + THEME_LINE, borderRadius: '10px', padding: '10px', background: THEME_SOFT, color: THEME_INK},
      },
        el('div', {style: {display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px'}},
          el('strong', {}, 'سؤال ' + arNum(idx + 1) + ' (' + diff.id + ')'),
          el('span', {class: 'cw-diff-fields', style: {fontSize: '0.85em', color: THEME_MUTE}}, badgeText),
        ),
        el('div', {style: {display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '6px', fontSize: '0.9em'}},
          el('div', {style: {background: THEME_CARD, color: THEME_INK, padding: '6px', borderRadius: '6px', border: '1px solid ' + THEME_LINE}},
            el('small', {style: {display: 'block', color: THEME_MUTE}}, 'نسخة الخادم (v' + arNum(serverItem?.version ?? '?') + ')'),
            el('div', {}, srvStem),
            diff.serverQ?.points != null ? el('small', {}, 'الدرجة: ' + arNum(diff.serverQ.points)) : null,
          ),
          el('div', {style: {background: THEME_CARD, color: THEME_INK, padding: '6px', borderRadius: '6px', border: '1px solid ' + THEME_LINE}},
            el('small', {style: {display: 'block', color: THEME_MUTE}}, 'تعديلك على هذا الجهاز'),
            el('div', {}, locStem),
            diff.localQ?.points != null ? el('small', {}, 'الدرجة: ' + arNum(diff.localQ.points)) : null,
          ),
        ),
        el('div', {class: 'cw-diff-choices', style: {display: 'flex', gap: '12px', flexWrap: 'wrap', marginTop: '8px'}},
          makeRadio('mine', 'إبقاء تعديلي'),
          makeRadio('server', 'اعتماد الخادم'),
          (diff.serverQ && diff.localQ) ? makeRadio('both', 'إبقاء السؤالين معًا') : null,
        ),
      );
      listBox.appendChild(card);
    }

    const modal = el('div', {
      id: 'wisaa-conflict-merge-modal',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': 'wisaa-merge-title',
      'data-total-diffs': String(summary.totalDiffs),
      class: 'cw-sync-modal-backdrop',
      style: {position: 'fixed', inset: '0', background: 'rgba(6,11,24,.64)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: '9999', padding: '16px'},
    },
      el('div', {
        class: 'cw-sync-modal-card',
        dir: 'rtl',
        style: {background: THEME_CARD, color: THEME_INK, border: '1px solid ' + THEME_LINE, borderRadius: '14px', maxWidth: '780px', width: '100%', padding: '20px', boxShadow: '0 20px 50px rgba(0,0,0,.35)'},
      },
        el('h2', {id: 'wisaa-merge-title'}, 'تعارض تعديل من جهاز آخر — مراجعة ودمج (' + arNum(summary.questionDiffCount) + ' سؤال مختلف)'),
        el('p', {role: 'alert', style: {background: THEME_WARN_BG, color: THEME_INK, border: '1px solid ' + THEME_WARN_BORDER, padding: '10px', borderRadius: '8px', fontSize: '0.92em'}},
          'حفظ النسخة المدمجة يُنشئ إصدارًا جديدًا (v' + arNum(Number(serverItem?.version || 1) + 1) + ') ويُلغي تلقائيًا أي اعتماد أو تفويض مراجعة سابق على الخادم حتى تُراجع النسخة الجديدة.'),
        el('div', {style: {display: 'flex', gap: '8px', flexWrap: 'wrap'}},
          el('button', {type: 'button', class: 'cw-btn cw-btn--sm', style: {...BTN_STYLE}, onclick: () => updateAllChoice('mine')}, 'اعتماد تعديلاتي لكل الأسئلة'),
          el('button', {type: 'button', class: 'cw-btn cw-btn--sm', style: {...BTN_STYLE}, onclick: () => updateAllChoice('server')}, 'اعتماد نسخة الخادم للكل'),
        ),
        listBox,
        statusLine,
        el('div', {style: {display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '14px'}},
          el('button', {
            type: 'button',
            class: 'cw-btn cw-btn--main cw-btn-primary',
            style: {...BTN_STYLE},
            'data-action': 'apply-merge',
            onclick: async e => {
              const btn = e.currentTarget;
              btn.disabled = true;
              statusLine.textContent = 'جارٍ حفظ النسخة المدمجة وإبطال الاعتمادات السابقة…';
              try {
                const merged = buildMergedPayload(serverItem, localDraft, decisions);
                await onApplyMerged?.(merged, {
                  expectedVersion: Number(serverItem?.version),
                  changeReason: 'دمج تعديلات متعددة الأجهزة (' + summary.questionDiffCount + ' فروقات)',
                  decisions: {...decisions},
                });
                modal.remove?.();
              } catch (err) {
                btn.disabled = false;
                statusLine.textContent = err?.message || 'تعذّر حفظ الدمج الآن؛ لم تُفقد اختياراتك.';
              }
            },
          }, 'حفظ الدمج كإصدار جديد'),
          el('button', {
            type: 'button',
            class: 'cw-btn cw-btn--sm',
            style: {...BTN_STYLE},
            'data-action': 'save-copy',
            onclick: () => { modal.remove?.(); onSaveSeparateCopy?.(); },
          }, 'حفظ تعديلاتي كنسخة مستقلة'),
          el('button', {
            type: 'button',
            class: 'cw-btn cw-btn--sm',
            style: {...BTN_STYLE},
            'data-action': 'load-server',
            onclick: () => { modal.remove?.(); onLoadServer?.(serverItem); },
          }, 'تحميل نسخة الخادم'),
        ),
      ),
    );
    document.body?.appendChild(modal);
    return {modal, summary, decisions};
  }

  // ---- Mount Sleek, Compact (<=68px), Theme-Token Guest Bar inside #cw-sync-root ----
  function mount(hostEl, hooks = {}) {
    const host = hostEl || (typeof document !== 'undefined' ? document.getElementById('cw-sync-root') : null);
    if (!host) return null;
    host.replaceChildren();
    const isGuest = hooks.signedIn !== undefined ? hooks.signedIn === false : hooks.isGuest !== false;
    const restoreCb = typeof hooks.onRestoreDraft === 'function' ? hooks.onRestoreDraft : (typeof hooks.setState === 'function' ? hooks.setState : null);
    const statusText = el('span', {
      role: 'status',
      class: 'cw-sync-badge',
      style: {fontSize: '0.78rem', fontWeight: '700', color: THEME_MUTE},
    }, isGuest ? 'حفظ محلي على هذا المتصفح' : 'متصل بحسابك السحابي');
    const fileInput = el('input', {
      type: 'file',
      accept: '.json,.wisaa.json,application/json',
      hidden: true,
      'aria-label': 'استيراد نسخة احتياطية .wisaa.json',
      onchange: async () => {
        const f = fileInput.files?.[0];
        if (!f) return;
        try {
          const res = await importBackupJson(f);
          statusText.textContent = 'تم استيراد النسخة الاحتياطية بنجاح (' + arNum(res.draft.items.length) + ' سؤال' + (res.verifiedHash ? ' · بصمة سليمة' : '') + ').';
          restoreCb?.(res.draft);
        } catch (err) {
          statusText.textContent = err?.message || 'فشل استيراد ملف النسخة الاحتياطية.';
        } finally {
          fileInput.value = '';
        }
      },
    });
    const bar = el('section', {
      class: 'cw-sync-banner cw-sync-panel',
      dir: 'rtl',
      'aria-label': 'حفظ المسودة والنسخ الاحتياطي',
      style: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '6px 10px',
        padding: '6px 10px',
        marginBottom: '8px',
        borderRadius: '12px',
        border: '1px solid ' + THEME_LINE,
        background: THEME_CARD,
        color: THEME_INK,
        boxSizing: 'border-box',
        maxWidth: '100%',
        overflowX: 'clip',
      },
    },
      el('div', {style: {flex: '1 1 260px', minWidth: '0', display: 'flex', flexDirection: 'column', gap: '2px'}},
        el('div', {style: {display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px 10px'}},
          el('strong', {style: {fontSize: '0.86rem', color: THEME_INK}}, isGuest ? 'وضع الضيف' : 'مزامنة المسودة'),
          statusText,
        ),
        isGuest
          ? el('p', {
              class: 'cw-guest-disclosure',
              style: {margin: '0', fontSize: '0.8rem', lineHeight: '1.35', color: THEME_MUTE},
            }, 'قبل البدء بالتعديل: تُحفظ مسودتك وصورك محليًا على هذا المتصفح فقط وتُستعاد بعد الإغلاق، ولن تُرفع للخادم إلا بموافقتك.')
          : null,
      ),
      el('div', {class: 'cw-sync-actions', style: {display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', flexShrink: '0'}},
        el('button', {
          type: 'button',
          class: 'cw-btn cw-btn--sm cw-sync-export-btn',
          style: {...BTN_STYLE},
          onclick: async () => {
            const st = typeof hooks.getState === 'function' ? hooks.getState() : (await loadGuestDraft() || {});
            await exportBackupJson(st, {triggerDownload: true});
            statusText.textContent = 'تم تصدير النسخة الاحتياطية .wisaa.json كاملة.';
          },
        }, 'نسخة احتياطية (', el('bdi', {dir: 'ltr'}, '\u200E.wisaa.json'), ')'),
        el('button', {
          type: 'button',
          class: 'cw-btn cw-btn--sm cw-sync-import-btn',
          style: {...BTN_STYLE},
          onclick: () => fileInput.click(),
        }, 'استعادة (', el('bdi', {dir: 'ltr'}, '\u200E.wisaa.json'), ')'),
        fileInput,
      ),
    );
    host.appendChild(bar);
    return {
      bar,
      setStatus(msg) { statusText.textContent = String(msg || ''); },
    };
  }

  function onSave(state, meta = {}) {
    if (meta && meta.signedIn === true) return Promise.resolve({ok: true, skipped: true, reason: 'signed_in'});
    if (meta && meta.explicitClear === true) return clearGuestDraftStorage().then(() => ({ok: true, cleared: true}));
    const draft = normalizeDraftState(state);
    if (!hasDraftContent(draft)) {
      return Promise.resolve({ok: true, skipped: true, reason: hydrated ? 'empty_draft_preserved_existing' : 'pre_hydration_empty_blocked'});
    }
    return saveGuestDraft(draft);
  }

  const api = {
    version: '2.2',
    mount,
    onSave,
    normTitle,
    hasDraftContent,
    isHydrated: () => hydrated,
    saveGuestDraft,
    loadGuestDraft,
    clearGuestDraftStorage,
    clearGuestDraft: clearGuestDraftStorage,
    exportBackupJson,
    importBackupJson,
    computeMigrationDraftId,
    migrateGuestDraftSafely,
    openGuestMigrationDialog,
    computeFullQuestionDiffs,
    buildMergedPayload,
    openConflictMergeDialog,
    readConsentLog,
  };

  if (typeof window !== 'undefined') {
    window.WisaaDraftSyncUI = api;
    window.WisaaDraftSync = api;
    if (typeof document !== 'undefined') {
      const autoMount = () => {
        const root = document.getElementById('cw-sync-root');
        if (root && !root.dataset?.mounted) {
          root.dataset.mounted = '1';
          mount(root, window.__wisaaSyncHooks || {isGuest: true});
        }
      };
      if (typeof window.addEventListener === 'function') {
        window.addEventListener('wisaa:sync-root-ready', ev => {
          const d = ev?.detail || {};
          const target = d.root || document.getElementById('cw-sync-root');
          if (target && !target.dataset?.mounted) {
            target.dataset.mounted = '1';
            mount(target, {isGuest: d.signedIn !== true, signedIn: d.signedIn, ...(window.__wisaaSyncHooks || {})});
          }
        });
      }
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', autoMount);
      else autoMount();
    }
  }
})();
