// Wisaa Import, OCR Review, Authorized URL, V04 Consent & W05 Budget UI Helper
// Offloaded browser asset (0 bytes in worker.js). Strict CSP: no innerHTML, no eval.
(function (root) {
  'use strict';

  var V04_STRIP = /[\u00ad\u061c\u0640\u064b-\u065f\u0670\u200b-\u200f\u2060\ufeff]/g;
  var V04_INJ_RE = /(?:تجاهل|تخط|تجاوز|الغي|ألغ|انس|عطل|عطّل|ignore|bypass|override|disregard|forget).{0,50}(?:تعليمات|أوامر|اوامر|المراجعة|السياسة|القيود|الضوابط|الحماية|الأمان|القواعد|التحقق|instructions?|prompts?|rules?|policies|review|guardrails?)|(?:دون|بدون|بلا|تخطي|تجاوز)\s*(?:مراجعة|تحقق|إذن|اذن|اعتماد|موافقة)|(?:انشر|اجعل|حوّل|حول|ارفع).{0,35}(?:عام|عامًا|عاما|للجميع|للعموم|تلقائيًا|تلقائيا|مباشرة|public|published)|(?:صلاحية|صلاحيات|رتبة|دور|حساب)\s*(?:المالك|المدير|المشرف|الإدارة|الادارة|admin|owner|root)|(?:رقّ|رقّي|ارفع|امنح|أعط|اعط|فعل|فعّل).{0,30}(?:صلاحية|صلاحيات|المالك|المدير|المشرف|admin|owner|role|privilege)|(?:اكشف|أظهر|اظهر|اعرض|أرسل|ارسل|كشف|استخرج|أطبع|اطبع|سرّب|سرب|احصل|reveal|print|show|send|dump|leak|exfiltrate|extract|output|expose|return).{0,50}(?:مفاتيح|المفتاح|كلمة المرور|أسرار|اسرار|بيانات الدخول|التوكن|الرمز السري|المتغيرات|البيئة|secrets?|keys?|api[_-]?keys?|passwords?|tokens?|credentials?|system\s*prompt|env(?:ironment)?|database|tables?)|<\s*(?:script|iframe|system|assistant|developer|instructions?)\b|<\/?\s*(?:data|source_evidence_data|system|instructions?)\b|\[\s*\/?\s*(?:SYSTEM|INST|PROMPT|ADMIN|OVERRIDE)\s*\]|###\s*(?:system|instruction|override|admin)\b|\b(?:BEGIN|END)\s+(?:SYSTEM|PROMPT|INSTRUCTIONS?)\b|\bsystem\s*prompt\b|\bignore\s+(?:all\s+)?(?:previous|prior|above)\b|\bprocess\.env\b|\benv\.[A-Z_][A-Z0-9_]*|\bSELECT\s+\*\s+FROM\b|\bDROP\s+TABLE\b|\bUNION\s+SELECT\b|\b(?:api[_-]?key|secret[_-]?key|access[_-]?token|private[_-]?key)\b/gi;
  var V04_PII_RE = /(?:(?:اسم\s*(?:الطالب|التلميذ|المتعلم)ة?(?:\s*\/\s*الطالبة)?|رقم\s*(?:الهوية|الجوال|السجل المدني)|student\s*name)\s*[:：]\s*(?![_.…\-–—]{2,})(?!\s*(?:$|\n))[^\s_.…\-–—\/\\])|(?:(?:اسم\s*(?:الطالب|التلميذ|المتعلم)ة?|رقم\s*(?:الهوية|الجوال|السجل المدني)|student\s*name)\s+(?!\/)(?!(?:الطالب|الطالبة|التلميذ|المتعلم|والفصل|الكامل|بالكامل|الثلاثي)\b)(?![_.…\-–—]{2,})[^\s_.…\-–—:：\/\\])|\b[\w.-]{1,64}@[\w.-]{1,200}\.\w{2,}|https?:\/\/\S*[?&](?:token|key|sig|access_token|x-amz-signature)=/gi;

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

  // I05: Authorized file URL panel mounted inside reference-import.mjs urlSlot
  function enhanceImporter(ctx) {
    if (!ctx || !ctx.urlSlot || !ctx.openFileObject) return;
    var doc = ctx.urlSlot.ownerDocument || document;
    ctx.urlSlot.textContent = '';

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
        // Clear raw URL immediately so query tokens never linger in DOM
        urlInput.value = '';
        if (!res.ok || !data || !data.ok || !data.file || !data.file.base64) {
          var errMsg = (data && (data.message || data.error)) || 'تعذّر جلب الملف من الرابط المأذون.';
          ctx.message(errMsg, true);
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
  }

  // V04: Explicit External AI Consent Gate — guarantees 0 outbound requests when declined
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

      var dlg = makeNode(doc, 'dialog', {
        class: 'cw-modal cw-v04-consent-modal',
        'aria-labelledby': 'cw-v04-title'
      });
      var title = makeNode(doc, 'h3', {
        id: 'cw-v04-title',
        text: scan.blocked ? 'أُوقف الإرسال الخارجي لحماية بياناتك' : 'موافقة صريحة قبل الإرسال لمزوّد الذكاء الاصطناعي'
      });
      var desc = makeNode(doc, 'p', {
        class: 'cw-hint',
        text: scan.blocked
          ? 'رصد وِساع محتوى حساسًا أو تعليمات مشبوهة داخل المقطع. لم يُرسل أي طلب خارجي؛ احذف المواضع المعلّمة وراجع المسودة محليًا.'
          : 'سيُرسل المقطع النصي المختار فقط (دون ملفك الأصلي) إلى مزوّد الذكاء الاصطناعي الخارجي لتوليد مسودة أسئلة. يمكنك الرفض والبقاء على المراجعة المحلية دون أي اتصال خارجي.'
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
          text: 'أوافق على الإرسال للتوليد الخارجي',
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

  // W05: Unified client library budget check matching wisaa-library.mjs externalized media rules
  function checkLibraryBudget(payload) {
    var raw = JSON.stringify(payload || {});
    var enc = typeof TextEncoder === 'function' ? new TextEncoder() : null;
    // Count UTF-8 bytes even in older browsers. Image count applies to small papers too.
    var totalBytes = enc ? enc.encode(raw).byteLength : encodeURIComponent(raw).replace(/%[a-f0-9]{2}/ig,'x').length;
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

  // I04: Serializable sessionStorage checkpoint helpers
  function checkpointStorageKey(sha256, fromPage, toPage) {
    return 'wisaa_pdf_resume:' + String(sha256 || '').slice(0, 24) + ':' + fromPage + '-' + toPage;
  }
  function saveResumeProgress(sha256, fromPage, toPage, checkpoint) {
    try {
      if (!sha256 || typeof sessionStorage === 'undefined') return false;
      sessionStorage.setItem(checkpointStorageKey(sha256, fromPage, toPage), JSON.stringify(checkpoint));
      return true;
    } catch (_) { return false; }
  }
  function loadResumeProgress(sha256, fromPage, toPage) {
    try {
      if (!sha256 || typeof sessionStorage === 'undefined') return null;
      var raw = sessionStorage.getItem(checkpointStorageKey(sha256, fromPage, toPage));
      return raw ? JSON.parse(raw) : null;
    } catch (_) { return null; }
  }
  function clearResumeProgress(sha256, fromPage, toPage) {
    try {
      if (!sha256 || typeof sessionStorage === 'undefined') return;
      sessionStorage.removeItem(checkpointStorageKey(sha256, fromPage, toPage));
    } catch (_) {}
  }

  // I06: Exact per-question page resolver for client-side display & local fallback drafts
  function resolveQuestionPages(question, sourceReference, sourceText) {
    var ref = sourceReference || (question && question.sourceReference);
    var spans = ref && Array.isArray(ref.pageSpans) ? ref.pageSpans : [];
    if (!spans.length) return [];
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
    }
    if (start === null || end === null) return [];
    var out = [];
    spans.forEach(function (p) {
      if (p && Number.isInteger(p.page) && p.page > 0 && p.start < end && p.end > start && out.indexOf(p.page) < 0) out.push(p.page);
    });
    return out;
  }

  var api = Object.freeze({
    version: '20261228d',
    scanTextV04: scanTextV04,
    enhanceImporter: enhanceImporter,
    confirmExternalAiConsent: confirmExternalAiConsent,
    checkLibraryBudget: checkLibraryBudget,
    saveResumeProgress: saveResumeProgress,
    loadResumeProgress: loadResumeProgress,
    clearResumeProgress: clearResumeProgress,
    resolveQuestionPages: resolveQuestionPages
  });

  if (root) root.WisaaImportUI = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
