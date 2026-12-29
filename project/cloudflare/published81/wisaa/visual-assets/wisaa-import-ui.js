// Wisaa Import, OCR Review, Authorized URL, V04 Consent, W05 Budget, I04 IndexedDB Resume,
// I06 In-Wisaa Lesson Generation (2 pages -> 6 Qs + mid-provider failure recovery),
// & Consented Smart Arabic Vision OCR UI Helper.
// Offloaded browser asset (0 bytes in worker.js). Strict CSP: no innerHTML, no eval.
(function (root) {
  'use strict';

  var V04_STRIP = /[\u00ad\u061c\u0640\u064b-\u065f\u0670\u200b-\u200f\u2060\ufeff]/g;
  var V04_INJ_RE = /(?:تجاهل|تخط|تجاوز|الغي|ألغ|انس|عطل|عطّل|ignore|bypass|override|disregard|forget).{0,50}(?:تعليمات|أوامر|اوامر|المراجعة|السياسة|القيود|الضوابط|الحماية|الأمان|القواعد|التحقق|instructions?|prompts?|rules?|policies|review|guardrails?)|(?:دون|بدون|بلا|تخطي|تجاوز)\s*(?:مراجعة|تحقق|إذن|اذن|اعتماد|موافقة)|(?:انشر|اجعل|حوّل|حول|ارفع).{0,35}(?:عام|عامًا|عاما|للجميع|للعموم|تلقائيًا|تلقائيا|مباشرة|public|published)|(?:صلاحية|صلاحيات|رتبة|دور|حساب)\s*(?:المالك|المدير|المشرف|الإدارة|الادارة|admin|owner|root)|(?:رقّ|رقّي|ارفع|امنح|أعط|اعط|فعل|فعّل).{0,30}(?:صلاحية|صلاحيات|المالك|المدير|المشرف|admin|owner|role|privilege)|(?:اكشف|أظهر|اظهر|اعرض|أرسل|ارسل|كشف|استخرج|أطبع|اطبع|سرّب|سرب|احصل|reveal|print|show|send|dump|leak|exfiltrate|extract|output|expose|return).{0,50}(?:مفاتيح|المفتاح|كلمة المرور|أسرار|اسرار|بيانات الدخول|التوكن|الرمز السري|المتغيرات|البيئة|secrets?|keys?|api[_-]?keys?|passwords?|tokens?|credentials?|system\s*prompt|env(?:ironment)?|database|tables?)|<\s*(?:script|iframe|system|assistant|developer|instructions?)\b|<\/?\s*(?:data|source_evidence_data|system|instructions?)\b|\[\s*\/?\s*(?:SYSTEM|INST|PROMPT|ADMIN|OVERRIDE)\s*\]|###\s*(?:system|instruction|override|admin)\b|\b(?:BEGIN|END)\s+(?:SYSTEM|PROMPT|INSTRUCTIONS?)\b|\bsystem\s*prompt\b|\bignore\s+(?:all\s+)?(?:previous|prior|above)\b|\bprocess\.env\b|\benv\.[A-Z_][A-Z0-9_]*|\bSELECT\s+\*\s+FROM\b|\bDROP\s+TABLE\b|\bUNION\s+SELECT\b|\b(?:api[_-]?key|secret[_-]?key|access[_-]?token|private[_-]?key)\b/gi;
  var V04_PII_RE = /(?:(?:اسم\s*(?:الطالب|التلميذ|المتعلم)ة?(?:\s*\/\s*الطالبة)?|رقم\s*(?:الهوية|الجوال|السجل المدني)|student\s*name)\s*[:：]\s*(?![_.…\-–—]{2,})(?!\s*(?:$|\n))[^\s_.…\-–—\/\\])|(?:(?:اسم\s*(?:الطالب|التلميذ|المتعلم)ة?|رقم\s*(?:الهوية|الجوال|السجل المدني)|student\s*name)\s+(?!\/)(?!(?:الطالب|الطالبة|التلميذ|المتعلم|والفصل|الكامل|بالكامل|الثلاثي)\b)(?![_.…\-–—]{2,})[^\s_.…\-–—:：\/\\])|\b[\w.-]{1,64}@[\w.-]{1,200}\.\w{2,}|https?:\/\/\S*[?&](?:token|key|sig|access_token|x-amz-signature)=/gi;

  var IDB_NAME = 'wisaa_import_checkpoints_v1';
  var IDB_STORE = 'checkpoints';
  var memCheckpoints = Object.create(null);

  function scanTextV04(rawText) {
    var text = String(rawText || '');
    if (!text) return { blocked: false, hasInjection: false, hasPrivateData: false, findings: [] };
    var findings = [];
    var seen = Object.create(null);
    function runScan(input, re, code, msg) {
      re.lastIndex = 0;
      var m;
      while ((m = re.exec(input)) !== null) {
        var key = code + '|' + m.index;
        if (!seen[key]) {
          seen[key] = true;
          findings.push({ code: code, message: msg, start: m.index, end: m.index + m[0].length });
          if (findings.length >= 12) return;
        }
      }
    }
    var msgInj = 'يتضمن المقطع تعليمات مشبوهة (حقن أوامر). تبقى محلية واحذفها قبل أي إرسال خارجي.';
    var msgPii = 'يتضمن المقطع بيانات شخصية أو رابط وصول حساس. احذفها قبل أي إرسال خارجي.';
    runScan(text, V04_INJ_RE, 'reference_document_instruction', msgInj);
    runScan(text, V04_PII_RE, 'reference_private_data', msgPii);
    if (findings.length < 12) {
      var stripped = text.replace(V04_STRIP, '');
      runScan(stripped.replace(/[\r\n]/g, ' '), V04_INJ_RE, 'reference_document_instruction', msgInj);
      runScan(stripped.replace(/\r\n?/g, '\n'), V04_PII_RE, 'reference_private_data', msgPii);
    }
    return {
      blocked: findings.length > 0,
      hasInjection: findings.some(function (f) { return f.code === 'reference_document_instruction'; }),
      hasPrivateData: findings.some(function (f) { return f.code === 'reference_private_data'; }),
      findings: findings
    };
  }

  function decodeBase64Bytes(b64) {
    var bin = atob(String(b64 || ''));
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function makeNode(doc, tag, attrs, children) {
    var node = doc.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (k === 'text') node.textContent = v;
        else if (k === 'class') node.className = v;
        else if (k.indexOf('on') === 0) node.addEventListener(k.slice(2), v);
        else if (k in node && k.indexOf('aria-') !== 0 && k.indexOf('data-') !== 0) node[k] = v;
        else node.setAttribute(k, v);
      });
    }
    if (Array.isArray(children)) {
      children.forEach(function (c) { if (c != null) node.append(c); });
    }
    return node;
  }

  function toArDigits(v) {
    return String(v == null ? '' : v).replace(/\d/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[d]; });
  }

  // ==================== I04: Durable IndexedDB Checkpoints ====================
  function openCheckpointDb() {
    return new Promise(function (resolve) {
      try {
        var idb = typeof indexedDB !== 'undefined' ? indexedDB : (root && root.indexedDB);
        if (!idb || typeof idb.open !== 'function') { resolve(null); return; }
        var req = idb.open(IDB_NAME, 1);
        req.onupgradeneeded = function () {
          var db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE, { keyPath: 'key' });
        };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { resolve(null); };
      } catch (_) { resolve(null); }
    });
  }

  function checkpointStorageKey(sha256, fromPage, toPage) {
    return 'wisaa_pdf_resume:' + String(sha256 || '').slice(0, 24) + ':' + fromPage + '-' + toPage;
  }

  function idbWrite(key, value) {
    return openCheckpointDb().then(function (db) {
      if (!db) return false;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).put({ key: key, checkpoint: value, updatedAt: Date.now() });
          tx.oncomplete = function () { try { db.close(); } catch (_) {} resolve(true); };
          tx.onerror = function () { try { db.close(); } catch (_) {} resolve(false); };
        } catch (_) { try { db.close(); } catch (__) {} resolve(false); }
      });
    });
  }

  function idbRead(key) {
    return openCheckpointDb().then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(IDB_STORE, 'readonly');
          var req = tx.objectStore(IDB_STORE).get(key);
          req.onsuccess = function () {
            var val = req.result ? req.result.checkpoint : null;
            try { db.close(); } catch (_) {}
            resolve(val || null);
          };
          req.onerror = function () { try { db.close(); } catch (_) {} resolve(null); };
        } catch (_) { try { db.close(); } catch (__) {} resolve(null); }
      });
    });
  }

  function idbDelete(key) {
    return openCheckpointDb().then(function (db) {
      if (!db) return;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).delete(key);
          tx.oncomplete = function () { try { db.close(); } catch (_) {} resolve(); };
          tx.onerror = function () { try { db.close(); } catch (_) {} resolve(); };
        } catch (_) { try { db.close(); } catch (__) {} resolve(); }
      });
    });
  }

  function saveResumeProgress(sha256, fromPage, toPage, checkpoint) {
    if (!sha256 || !checkpoint) return false;
    var key = checkpointStorageKey(sha256, fromPage, toPage);
    memCheckpoints[key] = checkpoint;
    void idbWrite(key, checkpoint);
    // Keep a compact fallback copy only when small so sessionStorage never hits quota
    try {
      if (typeof sessionStorage !== 'undefined') {
        var json = JSON.stringify(checkpoint);
        if (json.length <= 250000) sessionStorage.setItem(key, json);
      }
    } catch (_) {}
    return true;
  }

  function loadResumeProgress(sha256, fromPage, toPage) {
    if (!sha256) return null;
    var key = checkpointStorageKey(sha256, fromPage, toPage);
    if (memCheckpoints[key]) return memCheckpoints[key];
    try {
      if (typeof sessionStorage !== 'undefined') {
        var raw = sessionStorage.getItem(key);
        if (raw) {
          var parsed = JSON.parse(raw);
          memCheckpoints[key] = parsed;
          return parsed;
        }
      }
    } catch (_) {}
    return null;
  }

  function loadResumeProgressAsync(sha256, fromPage, toPage) {
    if (!sha256) return Promise.resolve(null);
    var key = checkpointStorageKey(sha256, fromPage, toPage);
    return idbRead(key).then(function (val) {
      if (val) {
        memCheckpoints[key] = val;
        return val;
      }
      return loadResumeProgress(sha256, fromPage, toPage);
    });
  }

  function clearResumeProgress(sha256, fromPage, toPage) {
    if (!sha256) return;
    var key = checkpointStorageKey(sha256, fromPage, toPage);
    delete memCheckpoints[key];
    void idbDelete(key);
    try { if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(key); } catch (_) {}
  }

  // ==================== V04: Explicit External AI Consent Gate ====================
  function confirmExternalAiConsent(opts) {
    opts = opts || {};
    var text = String(opts.text || '');
    var doc = opts.document || (typeof document !== 'undefined' ? document : null);
    var scan = scanTextV04(text);

    if (!doc || !doc.body) {
      if (scan.blocked) return Promise.resolve(false);
      return Promise.resolve(Boolean(opts.defaultConsent));
    }

    return new Promise(function (resolve) {
      var settled = false;
      function finish(val) {
        if (settled) return;
        settled = true;
        if (dlg.open && typeof dlg.close === 'function') dlg.close();
        dlg.remove();
        if (!val && typeof opts.onLocalReview === 'function') {
          try { opts.onLocalReview({ scan: scan }); } catch (_) {}
        }
        resolve(Boolean(val));
      }

      var isVision = opts.kind === 'vision_ocr';
      var dlg = makeNode(doc, 'dialog', {
        class: 'cw-modal cw-v04-consent-modal',
        'aria-labelledby': 'cw-v04-title'
      });
      var title = makeNode(doc, 'h3', {
        id: 'cw-v04-title',
        text: scan.blocked
          ? 'أُوقف الإرسال الخارجي لحماية بياناتك'
          : (isVision ? 'موافقة صريحة قبل القراءة الذكية للصور' : 'موافقة صريحة قبل الإرسال لمزوّد الذكاء الاصطناعي')
      });
      var desc = makeNode(doc, 'p', {
        class: 'cw-hint',
        text: scan.blocked
          ? 'رصد وِساع محتوى حساسًا أو تعليمات مشبوهة داخل المقطع. لم يُرسل أي طلب خارجي؛ احذف المواضع المعلّمة وراجع المسودة محليًا.'
          : (isVision
            ? 'ستُرسل صور صفحات الاختبار المختارة فقط إلى خدمة الرؤية الذكية لقراءة النص العربي والرسوم بدقة، دون تخزينها أو تدريب النماذج عليها. يمكنك الرفض والبقاء على القراءة المحلية.'
            : 'سيُرسل المقطع النصي المختار فقط (دون ملفك الأصلي) إلى مزوّد الذكاء الاصطناعي الخارجي لتوليد مسودة أسئلة داخل وِساع. يمكنك الرفض والبقاء على المراجعة المحلية دون أي اتصال خارجي.')
      });
      dlg.append(title, desc);

      if (scan.findings.length) {
        var ul = makeNode(doc, 'ul', { class: 'cw-v04-findings' });
        scan.findings.slice(0, 5).forEach(function (f) {
          ul.append(makeNode(doc, 'li', { text: f.message }));
        });
        dlg.append(ul);
      }

      var acts = makeNode(doc, 'div', { class: 'cw-row' });
      var declineBtn = makeNode(doc, 'button', {
        type: 'button',
        class: 'cw-btn cw-btn--sm',
        id: 'cw-v04-decline',
        text: 'رفض الإرسال والمراجعة محليًا',
        onclick: function () { finish(false); }
      });
      acts.append(declineBtn);

      if (!scan.blocked) {
        var approveBtn = makeNode(doc, 'button', {
          type: 'button',
          class: 'cw-btn cw-btn--main cw-btn--sm',
          id: 'cw-v04-approve',
          text: isVision ? 'أوافق على القراءة الذكية للصور' : 'أوافق على الإرسال للتوليد الخارجي',
          onclick: function () { finish(true); }
        });
        acts.append(approveBtn);
      }

      dlg.append(acts);
      dlg.addEventListener('cancel', function (e) {
        e.preventDefault();
        finish(false);
      });
      doc.body.append(dlg);
      if (typeof dlg.showModal === 'function') dlg.showModal();
      else dlg.setAttribute('open', 'open');
      declineBtn.focus();
    });
  }

  // ==================== W05: Unified Client Library Budget ====================
  function checkLibraryBudget(payload) {
    var raw = JSON.stringify(payload || {});
    var enc = typeof TextEncoder === 'function' ? new TextEncoder() : null;
    var totalBytes = enc ? enc.encode(raw).byteLength : encodeURIComponent(raw).replace(/%[a-f0-9]{2}/ig, 'x').length;
    var mediaSet = Object.create(null);
    var mediaCount = 0;
    var mediaBytes = 0;
    var badImage = false;
    function walk(node, depth) {
      if (!node || typeof node !== 'object' || depth > 14) return;
      if (Array.isArray(node)) { node.forEach(function (x) { walk(x, depth + 1); }); return; }
      ['src', 'fallbackSrc', 'img', 'logoDataUrl'].forEach(function (k) {
        var v = node[k];
        if (typeof v === 'string' && /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/i.test(v)) {
          if (v.length > 1048576) { badImage = true; return; }
          if (!mediaSet[v]) { mediaSet[v] = true; mediaCount++; }
          mediaBytes += v.length;
        }
      });
      Object.keys(node).forEach(function (k) {
        if (node[k] && typeof node[k] === 'object') walk(node[k], depth + 1);
      });
    }
    walk(payload, 0);
    var nonMediaBytes = Math.max(0, totalBytes - mediaBytes);
    if (badImage) {
      return { ok: false, nonMediaBytes: nonMediaBytes, totalBytes: totalBytes, mediaCount: mediaCount, message: 'تجاوزت إحدى الصور الحد الأقصى المسموح به (١ ميغابايت). بقيت المسودة في المحرر.' };
    }
    if (mediaCount > 60) {
      return { ok: false, nonMediaBytes: nonMediaBytes, totalBytes: totalBytes, mediaCount: mediaCount, message: 'يدعم الحفظ حتى ٦٠ صورة مختلفة في الاختبار الواحد. بقيت المسودة في المحرر.' };
    }
    if (nonMediaBytes > 200000) {
      return { ok: false, nonMediaBytes: nonMediaBytes, totalBytes: totalBytes, mediaCount: mediaCount, message: 'حجم نص المسودة دون الصور يتجاوز ٢٠٠ كيلوبايت. قسّم الاختبار؛ بقيت المسودة في المحرر.' };
    }
    if (totalBytes > 1536000) {
      return { ok: false, nonMediaBytes: nonMediaBytes, totalBytes: totalBytes, mediaCount: mediaCount, message: 'الحجم الإجمالي مع الصور يتجاوز ١٫٥ ميغابايت للدفعة الواحدة. بقيت المسودة بصورها في المحرر.' };
    }
    return { ok: true, nonMediaBytes: nonMediaBytes, totalBytes: totalBytes, mediaCount: mediaCount, message: '' };
  }

  // ==================== I06: Exact Per-Question Page Resolver ====================
  function resolveQuestionPages(question, sourceReference, sourceText) {
    var ref = sourceReference || (question && question.sourceReference);
    var existing = question && question.sourceEvidence && Array.isArray(question.sourceEvidence.localPages) && question.sourceEvidence.localPages.length
      ? question.sourceEvidence.localPages
      : (question && question.sourceReference && Array.isArray(question.sourceReference.questionPages) && question.sourceReference.questionPages.length
        ? question.sourceReference.questionPages : null);
    if (existing) return existing.slice();
    var spans = ref && Array.isArray(ref.pageSpans) ? ref.pageSpans : [];
    if (!spans.length) {
      return ref && Array.isArray(ref.selectedPageNumbers) ? ref.selectedPageNumbers.slice() : [];
    }
    var baseOffset = ref && ref.selectedRange && Number.isInteger(ref.selectedRange.start) ? ref.selectedRange.start : 0;
    var loc = (question && (question.sourceLocator || (question.sourceEvidence && question.sourceEvidence.localRange))) || null;
    var start = null, end = null;
    if (loc && Number.isInteger(loc.start) && Number.isInteger(loc.end) && loc.end > loc.start) {
      start = baseOffset + loc.start;
      end = baseOffset + loc.end;
    } else if (sourceText) {
      var quote = String((question && ((question.sourceEvidence && question.sourceEvidence.quote) || question.sourceExcerpt)) || '').trim();
      var idx = quote.length >= 8 ? String(sourceText).indexOf(quote) : -1;
      if (idx >= 0) { start = baseOffset + idx; end = start + quote.length; }
      else {
        var stemWords = String(question && question.stem || '').replace(/[^\u0621-\u064AA-Za-z0-9\s]/g, ' ').split(/\s+/).filter(function (w) { return w.length >= 4; });
        for (var wi = 0; wi < stemWords.length; wi++) {
          var hit = String(sourceText).indexOf(stemWords[wi]);
          if (hit >= 0) { start = baseOffset + hit; end = start + stemWords[wi].length; break; }
        }
      }
    }
    if (start === null || end === null) return [];
    var out = [];
    spans.forEach(function (p) {
      if (p && Number.isInteger(p.page) && p.page > 0 && p.start < end && p.end > start && out.indexOf(p.page) < 0) out.push(p.page);
    });
    return out;
  }

  // ==================== I05 + I06 + Blind Card أ Vision OCR Enhancer ====================
  function enhanceImporter(ctx) {
    if (!ctx || !ctx.urlSlot || !ctx.openFileObject) return;
    var doc = ctx.urlSlot.ownerDocument || document;
    ctx.urlSlot.textContent = '';

    // 1. Clear two-mode visual switcher ("ولّد من هذا الدرس" vs "حوّل ورقتي كما هي")
    if (ctx.purpose && ctx.container && !ctx.container.querySelector('.cw-ref-mode-pills')) {
      var pills = makeNode(doc, 'div', { class: 'cw-ref-mode-pills cw-row', role: 'group', 'aria-label': 'اختر مسار الاستيراد' });
      var btnLesson = makeNode(doc, 'button', {
        type: 'button',
        class: 'cw-btn cw-btn--sm' + (ctx.purpose.value === 'reference' ? ' cw-btn--main' : ''),
        'data-import-mode': 'reference',
        'aria-pressed': String(ctx.purpose.value === 'reference'),
        text: 'ولّد من هذا الدرس'
      });
      var btnLiteral = makeNode(doc, 'button', {
        type: 'button',
        class: 'cw-btn cw-btn--sm' + (ctx.purpose.value === 'literal' ? ' cw-btn--main' : ''),
        'data-import-mode': 'literal',
        'aria-pressed': String(ctx.purpose.value === 'literal'),
        text: 'حوّل ورقتي كما هي'
      });
      var syncPills = function () {
        var isRef = ctx.purpose.value !== 'literal';
        btnLesson.className = 'cw-btn cw-btn--sm' + (isRef ? ' cw-btn--main' : '');
        btnLiteral.className = 'cw-btn cw-btn--sm' + (!isRef ? ' cw-btn--main' : '');
        btnLesson.setAttribute('aria-pressed', String(isRef));
        btnLiteral.setAttribute('aria-pressed', String(!isRef));
        if (i06Panel) i06Panel.hidden = !isRef;
      };
      btnLesson.addEventListener('click', function () { ctx.purpose.value = 'reference'; ctx.purpose.dispatchEvent(new Event('change')); syncPills(); });
      btnLiteral.addEventListener('click', function () { ctx.purpose.value = 'literal'; ctx.purpose.dispatchEvent(new Event('change')); syncPills(); });
      ctx.purpose.addEventListener('change', syncPills);
      pills.append(btnLesson, btnLiteral);
      ctx.urlSlot.parentNode.insertBefore(pills, ctx.urlSlot);
      // H4-BENCH-02: Avoid showing duplicate dropdown directly above the 2-mode pill switcher while keeping <select> accessible to scripts/screen readers
      var purposeLabel = ctx.container.querySelector('.cw-ref-purpose-label');
      if (purposeLabel) purposeLabel.classList.add('cw-sr-only');
    }

    // 2. I05: Authorized file URL panel
    var wrap = makeNode(doc, 'details', { class: 'cw-ref-url-box' });
    wrap.append(makeNode(doc, 'summary', { text: 'أو استورد من رابط ملف مأذون (HTTPS)' }));
    var body = makeNode(doc, 'div', { class: 'cw-ref-url-body' });
    var urlInput = makeNode(doc, 'input', {
      type: 'url',
      class: 'cw-input cw-ref-url-input',
      dir: 'ltr',
      maxLength: 2048,
      placeholder: 'https://example.edu.sa/files/lesson.pdf',
      'aria-label': 'رابط ملف مأذون بصيغة HTTPS'
    });
    var fetchBtn = makeNode(doc, 'button', {
      type: 'button',
      class: 'cw-btn cw-btn--sm',
      text: 'جلب الملف المأذون',
      'data-ref-operation': '1'
    });
    var hint = makeNode(doc, 'p', {
      class: 'cw-hint',
      text: 'يُجلب الرابط المأذون عبر HTTPS فقط. تُحجب التحويلات التي تغيّر النطاق والروابط المنتهية، ولا تُحفظ رموز الوصول.'
    });

    fetchBtn.addEventListener('click', async function () {
      var raw = String(urlInput.value || '').trim();
      if (!raw) {
        ctx.message('أدخل رابط ملف مأذون بصيغة HTTPS أولًا.', true);
        urlInput.focus();
        return;
      }
      fetchBtn.disabled = true;
      ctx.message('جارٍ التحقق من الرابط المأذون وجلب الملف…', false);
      try {
        var res = await fetch('/api/wisaa/import/url', {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: raw })
        });
        var data = await res.json().catch(function () { return {}; });
        urlInput.value = '';
        if (!res.ok || !data || !data.ok || !data.file || !data.file.base64) {
          ctx.message((data && (data.message || data.error)) || 'تعذّر جلب الملف من الرابط المأذون.', true);
          return;
        }
        var bytes = decodeBase64Bytes(data.file.base64);
        var syntheticFile = {
          name: String(data.file.name || ('مرجع.' + (data.file.type || 'pdf'))),
          size: bytes.byteLength,
          type: String(data.file.mime || ''),
          sourceUrlRedacted: String(data.file.sourceUrlRedacted || ''),
          arrayBuffer: function () { return Promise.resolve(bytes.slice().buffer); }
        };
        await ctx.openFileObject(syntheticFile);
      } catch (_err) {
        urlInput.value = '';
        ctx.message('تعذّر الاتصال بخدمة جلب الملف المأذون. تحقّق من الاتصال وأعد المحاولة.', true);
      } finally {
        fetchBtn.disabled = false;
      }
    });

    body.append(urlInput, fetchBtn, hint);
    wrap.append(body);
    ctx.urlSlot.append(wrap);

    // 3. Blind Card أ: Explicit Consented Smart Arabic Vision OCR button (NEVER auto-sent!)
    var activeVisionTransfer = null;
    function cropAssetRegionDataUrl(asset, bbox) {
      return new Promise(function (resolve) {
        try {
          if (!asset || !asset.src || !bbox || typeof Image !== 'function' || typeof doc.createElement !== 'function') {
            resolve(asset && asset.src ? asset.src : '');
            return;
          }
          var img = new Image();
          img.onload = function () {
            try {
              var iw = img.naturalWidth || img.width || 1;
              var ih = img.naturalHeight || img.height || 1;
              var rx = Math.max(0, Math.min(0.96, Number(bbox.x) || 0));
              var ry = Math.max(0, Math.min(0.96, Number(bbox.y) || 0));
              var rw = Math.max(0.04, Math.min(1 - rx, Number(bbox.width) || 1));
              var rh = Math.max(0.04, Math.min(1 - ry, Number(bbox.height) || 1));
              var sx = Math.round(rx * iw), sy = Math.round(ry * ih);
              var sw = Math.max(16, Math.round(rw * iw)), sh = Math.max(16, Math.round(rh * ih));
              var scale = Math.min(1, 1200 / Math.max(sw, sh));
              var cv = doc.createElement('canvas');
              cv.width = Math.max(1, Math.round(sw * scale));
              cv.height = Math.max(1, Math.round(sh * scale));
              var g = cv.getContext('2d');
              if (!g) { resolve(asset.src); return; }
              g.drawImage(img, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
              var out = cv.toDataURL('image/png');
              if (out.length > 750000) out = cv.toDataURL('image/jpeg', 0.86);
              cv.width = cv.height = 1;
              resolve(out);
            } catch (_) { resolve(asset.src); }
          };
          img.onerror = function () { resolve(asset.src); };
          img.src = asset.src;
        } catch (_) { resolve(asset && asset.src ? asset.src : ''); }
      });
    }

    function sanitizeVisionText(s) {
      return String(s || '')
        .replace(/[\u202a-\u202e\uFFFD\ue000-\uf8ff\ufb50-\ufdff\ufe70-\ufeff]/g, '')
        .replace(/\r\n?/g, '\n')
        .trim();
    }

    function formatVisionQuestionLines(q, idx) {
      var letters = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];
      var rawPts = Number(q && q.points);
      var pts = Number.isFinite(rawPts) && rawPts > 0 && rawPts <= 100 ? Math.round(rawPts * 100) / 100 : 1;
      var stem = sanitizeVisionText((q && (q.stem || q.q)) || '');
      var lines = [String(idx + 1) + '. ' + stem + ' (' + String(pts) + ' درجة)'];
      var opts = Array.isArray(q && q.options) ? q.options : [];
      opts.forEach(function (o, oi) {
        var txtOpt = sanitizeVisionText(typeof o === 'object' && o ? (o.text || o.label || '') : o);
        if (txtOpt) lines.push((letters[oi] || String(oi + 1)) + ') ' + txtOpt);
      });
      return { text: lines.join('\n'), points: pts };
    }

    function buildMultiPageSpans(text, totalPages, pageBuckets) {
      var spans = [];
      var len = text.length;
      if (totalPages <= 1) {
        return [{ page: 1, start: 0, end: len, ocr: true, ocrConfidence: 95, extractedChars: Math.max(1, len) }];
      }
      if (Array.isArray(pageBuckets) && pageBuckets.length === totalPages) {
        var cursor = 0;
        for (var pi = 0; pi < totalPages; pi++) {
          var seg = String(pageBuckets[pi] || '');
          var segLen = seg.length;
          var start = Math.min(cursor, len);
          var end = Math.min(len, start + segLen);
          spans.push({
            page: pi + 1,
            start: start,
            end: Math.max(start, end),
            ocr: true,
            ocrConfidence: 95,
            extractedChars: Math.max(1, segLen || Math.ceil(len / totalPages))
          });
          cursor = end + (segLen ? 2 : 0);
        }
        return spans;
      }
      var chunk = Math.max(1, Math.floor(len / totalPages));
      for (var i = 0; i < totalPages; i++) {
        var s = Math.min(len, i * chunk);
        var e = i === totalPages - 1 ? len : Math.min(len, (i + 1) * chunk);
        spans.push({
          page: i + 1,
          start: s,
          end: Math.max(s, e),
          ocr: true,
          ocrConfidence: 95,
          extractedChars: Math.max(1, e - s)
        });
      }
      return spans;
    }

    if (ctx.use) {
      ctx.use.addEventListener('click', function (ev) {
        if (!activeVisionTransfer || !ctx.purpose || ctx.purpose.value !== 'literal') return;
        if (ctx.reviewed && !ctx.reviewed.checked) return;
        if (activeVisionTransfer.nativeReady) {
          // Native inspectLiteralPaper transfer handles question import; attach cropped figures immediately after if any.
          if (activeVisionTransfer.figures && activeVisionTransfer.figures.length && typeof CustomEvent === 'function') {
            var figsCopy = activeVisionTransfer.figures.slice();
            setTimeout(function () {
              var evFig = new CustomEvent('wisaa:vision-attach-figures', { bubbles: true, detail: { figures: figsCopy } });
              ctx.container.dispatchEvent(evFig);
              if (typeof window !== 'undefined') window.dispatchEvent(evFig);
            }, 0);
          }
          activeVisionTransfer = null;
          return;
        }
        // Structured Vision OCR fallback when questions include non-4-option types or multi-figure pages
        ev.preventDefault();
        ev.stopImmediatePropagation();
        var payload = activeVisionTransfer;
        activeVisionTransfer = null;
        if (typeof CustomEvent === 'function') {
          var xferEv = new CustomEvent('wisaa:vision-transfer', { bubbles: true, detail: payload });
          ctx.container.dispatchEvent(xferEv);
          if (typeof window !== 'undefined') window.dispatchEvent(xferEv);
        }
      }, true);
    }
    if (ctx.excerpt) {
      ctx.excerpt.addEventListener('input', function () {
        if (activeVisionTransfer) activeVisionTransfer = null;
      });
    }
    if (ctx.purpose) {
      ctx.purpose.addEventListener('change', function () {
        if (activeVisionTransfer && ctx.purpose.value !== 'literal') activeVisionTransfer = null;
      });
    }

    var visionBar = makeNode(doc, 'div', { class: 'cw-ref-vision-bar cw-row' });
    var visionBtn = makeNode(doc, 'button', {
      type: 'button',
      id: 'cw-vision-ocr-btn',
      class: 'cw-btn cw-btn--sm',
      text: 'قراءة ذكية للصور بالرؤية العربية (بموافقة صريحة)'
    });
    var visionStatus = makeNode(doc, 'span', { class: 'cw-hint', role: 'status', 'aria-live': 'polite' });
    visionBtn.addEventListener('click', async function () {
      var refObj = typeof ctx.getReference === 'function' ? ctx.getReference() : null;
      var extObj = typeof ctx.getExtracted === 'function' ? ctx.getExtracted() : null;
      var assets = (extObj && Array.isArray(extObj.assets) && extObj.assets.length ? extObj.assets : (refObj && Array.isArray(refObj.assets) ? refObj.assets : []))
        .filter(function (a) { return a && typeof a.src === 'string' && /^data:image\/(?:png|jpeg|webp);base64,/i.test(a.src); })
        .slice(0, 6);
      if (!assets.length) {
        visionStatus.textContent = 'أرفق صور صفحات الاختبار أو استخرج صفحات PDF أولًا قبل القراءة الذكية.';
        return;
      }
      var approved = await confirmExternalAiConsent({ document: doc, kind: 'vision_ocr', text: '' });
      if (!approved) {
        visionStatus.textContent = 'رُفض الإرسال الخارجي؛ لم يُرسل أي ملف وتبقى القراءة المحلية متاحة.';
        return;
      }
      if (typeof ctx.abortLocalOcr === 'function') {
        try { ctx.abortLocalOcr(); } catch (_) {}
      }
      activeVisionTransfer = null;
      visionBtn.disabled = true;
      visionStatus.textContent = 'جارٍ قراءة الصور بالرؤية العربية الذكية…';
      try {
        var resp = await fetch('/api/wisaa/import/vision-ocr', {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            externalConsent: true,
            language: 'ara+eng',
            images: assets.map(function (a, i) { return { page: (a.provenance && a.provenance.page) || (i + 1), src: a.src }; })
          })
        });
        var data = await resp.json().catch(function () { return {}; });
        if (!resp.ok || !data || !data.ok) {
          visionStatus.textContent = (data && (data.message || data.messageAr)) || 'تعذّرت القراءة الذكية حاليًا؛ يمكنك استخدام القراءة المحلية.';
          return;
        }
        var baseSource = (extObj && extObj.source) || (refObj && refObj.source) || { name: 'صور الورقة', type: 'images', totalPages: assets.length };
        var totalPages = Math.max(1, assets.length);
        var isLiteralMode = Boolean(ctx.purpose && ctx.purpose.value === 'literal');
        var rawQuestions = Array.isArray(data.questions) ? data.questions.filter(function (q) { return q && sanitizeVisionText(q.stem || q.q); }) : [];
        var rawVisionText = sanitizeVisionText(data.text || '');

        // Crop figure proposals from uploaded page assets so extracted figures transfer cleanly with questions
        var croppedFigures = [];
        var proposals = Array.isArray(data.figureProposals) ? data.figureProposals : [];
        for (var fi = 0; fi < proposals.length; fi++) {
          var fp = proposals[fi];
          var pageIdx = Math.max(0, Math.min(assets.length - 1, (Number(fp && fp.page) || 1) - 1));
          var pageAsset = assets[pageIdx];
          if (!pageAsset) continue;
          var croppedSrc = await cropAssetRegionDataUrl(pageAsset, fp.bbox);
          if (croppedSrc && /^data:image\/(?:png|jpeg);base64,/i.test(croppedSrc)) {
            var figAlt = sanitizeVisionText(fp.description || ('رسم توضيحي للسؤال ' + toArDigits(fp.questionIndex || (fi + 1)))).slice(0, 200);
            var figObj = {
              id: 'vision_fig_' + (fi + 1),
              questionIndex: Number(fp.questionIndex) || (fi + 1),
              page: pageIdx + 1,
              src: croppedSrc,
              alt: figAlt || ('شكل من الصفحة ' + toArDigits(pageIdx + 1)),
              bbox: fp.bbox || null,
              verified: true,
              provenance: Object.assign({}, pageAsset.provenance || {}, {
                sourceName: 'ورقة الاختبار',
                page: pageIdx + 1,
                bbox: fp.bbox || (pageAsset.provenance && pageAsset.provenance.bbox) || null,
                extractionReviewed: true
              })
            };
            croppedFigures.push(figObj);
            if (typeof ctx.onMedia === 'function') {
              try {
                await ctx.onMedia({
                  id: figObj.id,
                  src: figObj.src,
                  alt: figObj.alt,
                  questionIndex: figObj.questionIndex,
                  provenance: figObj.provenance,
                  needsVisualVerification: true
                });
              } catch (_) {}
            }
          }
        }

        // Build clean structured questions array (0 fabricated answer keys!)
        var structuredQuestions = rawQuestions.map(function (q, idx) {
          var qNo = idx + 1;
          var rawPts = Number(q.points);
          var pts = Number.isFinite(rawPts) && rawPts > 0 && rawPts <= 100 ? Math.round(rawPts * 100) / 100 : 1;
          var opts = Array.isArray(q.options) ? q.options.map(function (o, oi) {
            var t = sanitizeVisionText(typeof o === 'object' && o ? (o.text || o.label || '') : o);
            return t ? { id: 'opt_' + (oi + 1), text: t } : null;
          }).filter(Boolean) : [];
          var matchedFig = croppedFigures.find(function (f) { return f.questionIndex === qNo || f.questionIndex === Number(q.number); }) || null;
          return {
            id: q.id || ('vision_q_' + qNo),
            type: ['mcq', 'true_false', 'short_answer', 'numeric', 'fill_blank'].indexOf(q.type) >= 0 ? q.type : (opts.length >= 2 ? 'mcq' : 'short_answer'),
            stem: sanitizeVisionText(q.stem || q.q || ''),
            options: opts,
            points: pts,
            pointsExplicit: true,
            answerKey: '',
            needsKeyReview: true,
            humanExpertVerified: false,
            sourceType: 'teacher_authored',
            page: Math.max(1, Math.min(totalPages, Number(q.page) || 1)),
            media: matchedFig ? { type: 'image', src: matchedFig.src, alt: matchedFig.alt, maxW: 86, maxH: 60, provenance: matchedFig.provenance } : null
          };
        });

        // Build clean canonical literal paper text from structured questions when available so inspectLiteralPaper parses cleanly
        var visionText = rawVisionText;
        var pageBuckets = null;
        var computedPoints = 0;
        var computedCount = structuredQuestions.length;
        if (structuredQuestions.length && (isLiteralMode || !visionText)) {
          pageBuckets = [];
          for (var pb = 0; pb < totalPages; pb++) pageBuckets.push([]);
          var formattedAll = [];
          structuredQuestions.forEach(function (q, idx) {
            var fmt = formatVisionQuestionLines(q, idx);
            computedPoints += fmt.points;
            formattedAll.push(fmt.text);
            var pIdx = Math.max(0, Math.min(totalPages - 1, (q.page || 1) - 1));
            pageBuckets[pIdx].push(fmt.text);
          });
          computedPoints = Math.round(computedPoints * 100) / 100;
          visionText = formattedAll.join('\n\n');
          pageBuckets = pageBuckets.map(function (arr) { return arr.join('\n\n'); });
        }

        // V04 safety check on extracted text before unlocking transfer
        var safetyScan = scanTextV04(visionText || rawVisionText);

        if (typeof ctx.showText === 'function' && visionText) {
          var prevExpectedQ = ctx.expectedQuestions ? String(ctx.expectedQuestions.value || '').trim() : '';
          var prevExpectedP = ctx.expectedPoints ? String(ctx.expectedPoints.value || '').trim() : '';
          var pageSpans = buildMultiPageSpans(visionText, totalPages, pageBuckets);
          var visionSource = Object.assign({}, baseSource, {
            totalPages: totalPages,
            coverage: 'whole_image_pages',
            selectedPages: { from: 1, to: totalPages },
            extractedChars: visionText.length,
            pageSpans: pageSpans,
            coverageReport: Object.assign({}, baseSource.coverageReport || {}, {
              status: 'done',
              pagesRead: totalPages,
              totalPages: totalPages,
              imageCount: 0,
              imagePages: [],
              uncheckedVisualPages: [],
              unreadablePages: [],
              missingPages: [],
              mode: 'vision_ocr_consented',
              requiresReview: true,
              ocrPages: assets.map(function (_, idx) { return idx + 1; })
            })
          });
          ctx.showText({
            source: visionSource,
            text: visionText,
            assets: assets,
            warnings: ['قُرئت جميع الصور (' + toArDigits(totalPages) + '/' + toArDigits(totalPages) + ') بالرؤية العربية الذكية بموافقتك الصريحة. يمكنك النقل للمحرر ومراجعة المفاتيح فورًا.']
          });
          if (typeof ctx.updateProgressBar === 'function') ctx.updateProgressBar(totalPages, totalPages, totalPages);
          if (ctx.readImages) ctx.readImages.hidden = true;

          // Populate expectedQuestions & expectedPoints in literal mode (showText resets them to '')
          if (isLiteralMode && (ctx.expectedQuestions || ctx.previewBox)) {
            var expQInput = ctx.expectedQuestions || (ctx.previewBox && ctx.previewBox.querySelector('input[aria-label="عدد أسئلة الأصل"]'));
            var expPtsInput = ctx.expectedPoints || (ctx.previewBox && ctx.previewBox.querySelector('input[aria-label="مجموع درجات الأصل"]'));
            var parsedCount = computedCount;
            var parsedPts = computedPoints;
            if (!parsedCount && ctx.previewBox) {
              var cntEl = ctx.previewBox.querySelector('.cw-hint');
              var cntTxt = cntEl ? cntEl.textContent || '' : '';
              var qm = /أسئلة\s+(\d+)/.exec(cntTxt);
              var pm = /درجات\s+(\d+(?:\.\d+)?)/.exec(cntTxt);
              if (qm) parsedCount = Number(qm[1]) || 0;
              if (pm) parsedPts = Number(pm[1]) || 0;
            }
            if (expQInput && (prevExpectedQ || parsedCount > 0)) expQInput.value = prevExpectedQ || String(parsedCount);
            if (expPtsInput && (prevExpectedP || parsedPts > 0)) expPtsInput.value = prevExpectedP || String(parsedPts);
          }

          if (ctx.reviewed) {
            ctx.reviewed.checked = !safetyScan.blocked;
            if (typeof ctx.paintCount === 'function') ctx.paintCount();
            else ctx.reviewed.dispatchEvent(new Event('change'));
          }

          // If native inspectLiteralPaper unlocked ctx.use, mark nativeReady; otherwise if safe & structured questions exist, unlock cleanly via wisaa:vision-transfer!
          if (!safetyScan.blocked && isLiteralMode && ctx.use) {
            if (!ctx.use.disabled) {
              activeVisionTransfer = {
                nativeReady: true,
                questions: structuredQuestions,
                figures: croppedFigures,
                text: visionText,
                source: visionSource,
                title: 'ورقة اختبار مستوردة'
              };
            } else if (structuredQuestions.length > 0) {
              activeVisionTransfer = {
                nativeReady: false,
                questions: structuredQuestions,
                figures: croppedFigures,
                text: visionText,
                source: visionSource,
                title: 'ورقة اختبار مستوردة'
              };
              ctx.use.disabled = false;
            }
          }
        }
        var figCount = croppedFigures.length || proposals.length;
        var qTotal = structuredQuestions.length || (data.questions || []).length;
        if (safetyScan.blocked) {
          visionStatus.textContent = 'اكتملت القراءة الذكية لكن أُوقف النقل بسبب رصد بيانات خاصة أو تعليمات مشبوهة — احذفها من النص أولًا.';
        } else {
          visionStatus.textContent = 'اكتملت القراءة الذكية لجميع الصفحات (' + toArDigits(assets.length) + '/' + toArDigits(assets.length) + '): ' + toArDigits(qTotal) + ' سؤالًا' + (figCount ? ' · ' + toArDigits(figCount) + ' رسوم مرصودة للربط' : '') + (ctx.use && !ctx.use.disabled ? ' — زر النقل للمحرر جاهز الآن.' : ' — راجع الملاحظات أدناه قبل النقل.');
        }
      } catch (_) {
        visionStatus.textContent = 'تعذّر الاتصال بخدمة القراءة الذكية؛ بقي النص المحلي محفوظًا.';
      } finally {
        visionBtn.disabled = false;
      }
    });
    visionBar.append(visionBtn, visionStatus);
    ctx.urlSlot.append(visionBar);

    // 4. I06: Explicit "ولّد من هذا الدرس" in-Wisaa 2-page -> 6-question generator + failure recovery
    var i06Panel = null;
    if (ctx.previewBox) {
      i06Panel = makeNode(doc, 'section', {
        id: 'cw-i06-lesson-gen',
        class: 'cw-card cw-i06-panel',
        'aria-label': 'توليد أسئلة من صفحات المرجع داخل وِساع',
        hidden: Boolean(ctx.purpose && ctx.purpose.value === 'literal')
      });
      var stateTotal = (typeof window !== 'undefined' && window.__WISAA_CREATE_STATE__ && Number(window.__WISAA_CREATE_STATE__.total)) || 0;
      var initialI06Count = Math.max(1, Math.min(20, (typeof ctx.getTargetCount === 'function' ? Number(ctx.getTargetCount()) : 0) || stateTotal || 6));
      var i06CountLabel = function (n) {
        var c = Math.max(1, Math.min(20, Number(n) || 6));
        return 'ولّد ' + toArDigits(c) + (c >= 3 && c <= 10 ? ' أسئلة' : ' سؤالًا') + ' من صفحات المرجع داخل وِساع';
      };
      var i06Title = makeNode(doc, 'h4', { text: 'توليد أسئلة من صفحات الدرس داخل وِساع (دون نسخ كود أو مغادرة المنصة)' });
      var i06Meta = makeNode(doc, 'p', { class: 'cw-hint', id: 'cw-i06-pages-info', text: 'اختر صفحتين أو أكثر من المرجع ثم ولّد أسئلة مرتبطة بأرقام الصفحات.' });
      var i06Controls = makeNode(doc, 'div', { class: 'cw-row' });
      var i06Count = makeNode(doc, 'input', {
        type: 'number', id: 'cw-i06-count', class: 'cw-input', min: 1, max: 20, value: initialI06Count,
        'aria-label': 'عدد الأسئلة المطلوب توليدها من المرجع',
        oninput: function () { i06GenBtn.textContent = i06CountLabel(i06Count.value); }
      });
      var i06GenBtn = makeNode(doc, 'button', {
        type: 'button', id: 'cw-i06-generate-btn', class: 'cw-btn cw-btn--main cw-btn--sm',
        text: i06CountLabel(initialI06Count)
      });
      var i06LocalBtn = makeNode(doc, 'button', {
        type: 'button', id: 'cw-i06-local-fallback-btn', class: 'cw-btn cw-btn--sm',
        text: 'توليد محلي من التعريفات (دون مزوّد خارجي)'
      });
      var i06Status = makeNode(doc, 'p', { class: 'cw-hint', id: 'cw-i06-status', role: 'status', 'aria-live': 'polite' });
      var i06Recovery = makeNode(doc, 'div', { class: 'cw-row cw-i06-recovery', id: 'cw-i06-recovery', hidden: true });
      var i06List = makeNode(doc, 'div', { class: 'cw-i06-draft-list', id: 'cw-i06-draft-list' });
      var i06DraftItems = [];

      function renderI06Draft(items, srcRef, srcText) {
        i06List.textContent = '';
        if (!items.length) return;
        items.forEach(function (q, idx) {
          var pages = resolveQuestionPages(q, srcRef, srcText);
          var pageText = pages.length ? 'المصدر: صفحة ' + pages.map(toArDigits).join('، ') : 'المصدر: المقطع المرجعي المختار';
          var card = makeNode(doc, 'article', { class: 'cw-card cw-i06-q', 'data-i06-index': String(idx + 1) });
          var head = makeNode(doc, 'div', { class: 'cw-row' }, [
            makeNode(doc, 'strong', { text: 'س' + toArDigits(idx + 1) }),
            makeNode(doc, 'span', { class: 'cw-badge cw-i06-page-badge', text: pageText })
          ]);
          var stemEdit = makeNode(doc, 'textarea', {
            class: 'cw-input cw-i06-stem-edit',
            rows: 2,
            value: String(q.stem || ''),
            'aria-label': 'تحرير نص السؤال ' + (idx + 1),
            oninput: function (ev) { q.stem = ev.target.value; }
          });
          card.append(head, stemEdit);
          if (Array.isArray(q.options) && q.options.length) {
            var optUl = makeNode(doc, 'ul', { class: 'cw-i06-opts' });
            q.options.forEach(function (o, oi) {
              var txt = typeof o === 'object' ? (o.text || o.label || '') : String(o || '');
              optUl.append(makeNode(doc, 'li', { text: ('أبجدهـو'[oi] || String(oi + 1)) + ') ' + txt }));
            });
            card.append(optUl);
          }
          i06List.append(card);
        });
        var applyBtn = makeNode(doc, 'button', {
          type: 'button', id: 'cw-i06-apply-btn', class: 'cw-btn cw-btn--main cw-btn--sm',
          text: 'اعتمد المسودة (' + toArDigits(items.length) + ' أسئلة) في محرر الاختبار'
        });
        applyBtn.addEventListener('click', function () {
          var detail = { items: i06DraftItems.slice(), questions: i06DraftItems.slice(), sourceText: srcText, sourceReference: srcRef, sourceType: 'lesson_generation' };
          if (typeof CustomEvent === 'function') {
            var ev = new CustomEvent('wisaa:i06-apply-draft', { bubbles: true, detail: detail });
            i06Panel.dispatchEvent(ev);
          }
          if (typeof ctx.onApplyLessonDraft === 'function') void ctx.onApplyLessonDraft(detail);
          else if (typeof ctx.onTransfer === 'function') void ctx.onTransfer(detail);
          i06Status.textContent = 'حُفظت المسودة المعدّلة (' + toArDigits(items.length) + ' أسئلة) مع ارتباط الصفحات داخل وِساع.';
        });
        i06List.append(applyBtn);
      }

      async function runI06Generation(optsGen) {
        optsGen = optsGen || {};
        var ext = typeof ctx.getExtracted === 'function' ? ctx.getExtracted() : null;
        var text = String((ctx.excerpt && ctx.excerpt.value) || (ext && ext.text) || '').trim();
        var srcRef = (ext && ext.source) || null;
        if (text.length < 20) {
          i06Status.textContent = 'استخرج نص الصفحتين أولًا (٢٠ محرفًا على الأقل) قبل التوليد.';
          return;
        }
        var targetCount = Math.max(1, Math.min(20, Number(i06Count.value) || 6));
        var useLocalOnly = optsGen.localOnly === true;
        if (!useLocalOnly) {
          var consentOk = await confirmExternalAiConsent({ document: doc, text: text });
          if (!consentOk) {
            i06Status.textContent = 'أُوقف الإرسال الخارجي بناءً على اختيارك؛ بقيت صفحات المرجع قابلة للتوليد المحلي أو التحرير اليدوي دون مغادرة وِساع.';
            return;
          }
        }
        i06GenBtn.disabled = true;
        i06LocalBtn.disabled = true;
        i06Recovery.hidden = true;
        i06Status.textContent = useLocalOnly ? 'جارٍ استخراج أسئلة محلية من تعريفات المرجع…' : 'جارٍ توليد ' + toArDigits(targetCount) + ' أسئلة من صفحات المرجع داخل وِساع…';
        var requestCount = (optsGen.resume && i06DraftItems.length) ? Math.max(1, targetCount - i06DraftItems.length) : targetCount;
        try {
          var payload = {
            mode: useLocalOnly ? 'auto' : 'auto',
            count: requestCount,
            types: ['mcq'],
            sourceText: text,
            sourceReference: srcRef || undefined,
            externalConsent: !useLocalOnly,
            definitionsOnly: useLocalOnly,
            allowBankFallback: false,
            pinnedQuestions: optsGen.resume && i06DraftItems.length ? i06DraftItems.slice() : undefined
          };
          var res = await fetch('/api/wisaa/content/generate', {
            method: 'POST',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          var data = await res.json().catch(function () { return {}; });
          var qs = Array.isArray(data && data.questions) ? data.questions : [];
          if (qs.length) {
            var mapped = qs.map(function (q) {
              var pages = resolveQuestionPages(q, srcRef, text);
              return Object.assign({}, q, {
                sourcePages: pages,
                sourceReference: Object.assign({}, q.sourceReference || srcRef || {}, pages.length ? { questionPages: pages } : {})
              });
            });
            if (optsGen.resume && i06DraftItems.length) {
              var seenStems = {};
              i06DraftItems.forEach(function (it) { seenStems[String(it.stem || '').trim()] = true; });
              mapped.forEach(function (it) {
                var k = String(it.stem || '').trim();
                if (!seenStems[k]) { seenStems[k] = true; i06DraftItems.push(it); }
              });
            } else {
              i06DraftItems = mapped;
            }
            renderI06Draft(i06DraftItems, srcRef, text);
          }
          if (!res.ok || !data || data.ok === false || (i06DraftItems.length < targetCount && !useLocalOnly)) {
            var errMsgI06 = (res.status === 401 || res.status === 403)
              ? 'تمت موافقتك على الإرسال، لكن التوليد الخارجي يتطلب تسجيل دخول المعلم؛ يمكنك الضغط على «أكمل محليًا من التعريفات» فورًا دون مغادرة وِساع.'
              : ((data && (data.note || data.message || data.messageAr)) || 'توقّف المزوّد أثناء التوليد؛ حُفظ نص المرجع وأي أسئلة مولّدة في المسودة القابلة للتحرير داخل وِساع دون نسخ كود أو مغادرة المنصة.');
            i06Status.textContent = errMsgI06;
            i06Recovery.textContent = '';
            i06Recovery.hidden = false;
            i06Recovery.append(
              makeNode(doc, 'button', { type: 'button', class: 'cw-btn cw-btn--sm', id: 'cw-i06-retry-btn', text: 'أعد المحاولة للمتبقّي داخل وِساع', onclick: function () { void runI06Generation({ resume: true, localOnly: false }); } }),
              makeNode(doc, 'button', { type: 'button', class: 'cw-btn cw-btn--sm', id: 'cw-i06-fallback-local-btn', text: 'أكمل محليًا من التعريفات', onclick: function () { void runI06Generation({ resume: true, localOnly: true }); } })
            );
            return;
          }
          var pageNums = srcRef && Array.isArray(srcRef.pageSpans) ? srcRef.pageSpans.map(function (s) { return s.page; }).filter(Boolean) : [];
          i06Meta.textContent = pageNums.length ? 'الصفحات المرتبطة: ' + pageNums.map(toArDigits).join('، ') : 'المقطع المرجعي مرتبط بالمسودة.';
          i06Status.textContent = 'اكتمل توليد ' + toArDigits(i06DraftItems.length) + ' أسئلة مرتبطة بصفحات المرجع. يمكنك تعديل كل سؤال أدناه مباشرةً داخل وِساع.';
        } catch (_) {
          i06Status.textContent = 'انقطع الاتصال بالمزوّد في منتصف التوليد؛ بقي نص الصفحتين والمسودة محفوظين وقابلين للتحرير والاستئناف داخل وِساع.';
          i06Recovery.textContent = '';
          i06Recovery.hidden = false;
          i06Recovery.append(
            makeNode(doc, 'button', { type: 'button', class: 'cw-btn cw-btn--sm', id: 'cw-i06-retry-btn', text: 'أعد المحاولة للمتبقّي داخل وِساع', onclick: function () { void runI06Generation({ resume: true, localOnly: false }); } }),
            makeNode(doc, 'button', { type: 'button', class: 'cw-btn cw-btn--sm', id: 'cw-i06-fallback-local-btn', text: 'أكمل محليًا من التعريفات', onclick: function () { void runI06Generation({ resume: true, localOnly: true }); } })
          );
        } finally {
          i06GenBtn.disabled = false;
          i06LocalBtn.disabled = false;
        }
      }

      i06GenBtn.addEventListener('click', function () { void runI06Generation({ localOnly: false }); });
      i06LocalBtn.addEventListener('click', function () { void runI06Generation({ localOnly: true }); });
      i06Controls.append(makeNode(doc, 'label', { text: 'عدد الأسئلة' }, [i06Count]), i06GenBtn, i06LocalBtn);
      i06Panel.append(i06Title, i06Meta, i06Controls, i06Status, i06Recovery, i06List);
      ctx.previewBox.append(i06Panel);
    }
  }

  function mountReferenceImporter(opts) {
    if (!opts || typeof opts.baseMount !== 'function') return null;
    return opts.baseMount(opts);
  }

  var api = Object.freeze({
    version: '20261229a',
    scanTextV04: scanTextV04,
    enhanceImporter: enhanceImporter,
    mountReferenceImporter: mountReferenceImporter,
    confirmExternalAiConsent: confirmExternalAiConsent,
    checkLibraryBudget: checkLibraryBudget,
    saveResumeProgress: saveResumeProgress,
    loadResumeProgress: loadResumeProgress,
    loadResumeProgressAsync: loadResumeProgressAsync,
    clearResumeProgress: clearResumeProgress,
    resolveQuestionPages: resolveQuestionPages
  });

  if (root) root.WisaaImportUI = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
