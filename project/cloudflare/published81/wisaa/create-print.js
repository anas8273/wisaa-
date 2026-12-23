/* Wisa'a create print page (/wisaa/create/print).
   Reads sheet payload from sessionStorage (with localStorage fallback across tabs),
   renders A4 pages via WisaaPaper (pure DOM nodes only), and performs true
   post-layout page measurement after fonts load & beforeprint (CHK-07). */
(function () {
  'use strict';
  var PRINT_STORE = 'wisaa_create_print_v1';
  var P = window.WisaaPaper;
  var root = document.getElementById('cp-root');
  var printBtn = document.getElementById('cp-print');
  var closeBtn = document.getElementById('cp-close');

  function measurePxPerMm() {
    var ruler = document.createElement('div');
    ruler.setAttribute('aria-hidden', 'true');
    ruler.style.position = 'absolute';
    ruler.style.visibility = 'hidden';
    ruler.style.pointerEvents = 'none';
    ruler.style.inlineSize = '100mm';
    ruler.style.blockSize = '100mm';
    ruler.style.padding = '0';
    ruler.style.border = '0';
    ruler.style.insetBlockStart = '-9999px';
    ruler.style.insetInlineStart = '-9999px';
    document.body.appendChild(ruler);
    var h = ruler.getBoundingClientRect().height;
    ruler.remove();
    return h > 10 ? h / 100 : (96 / 25.4);
  }

  function printableHeightMm(paper) {
    var isDetailed = paper.classList.contains('cp-paper--detailed');
    var isSaudi = paper.classList.contains('cp-paper--saudi');
    var hasBorder = paper.classList.contains('cp-paper--border');
    // Match @page margins in create-print.css & docx-export.mjs exactly:
    // saudi-detailed: 11.6mm top + 18mm bottom; saudi compact: 12mm top + 13.8mm bottom; default: 10mm + 10mm
    var topMm = isDetailed ? 11.6 : (isSaudi ? 12 : 10);
    var bottomMm = isDetailed ? 18 : (isSaudi ? 13.8 : 10);
    var frameMm = !hasBorder ? 0 : (isSaudi ? (isDetailed ? 7 : 1.2) : 11);
    return 297 - topMm - bottomMm - frameMm;
  }

  function measurePaperContentPx(paper) {
    var prevMin = paper.style.minBlockSize;
    var prevBlock = paper.style.blockSize;
    paper.style.minBlockSize = '0px';
    paper.style.blockSize = 'auto';
    var cs = window.getComputedStyle ? window.getComputedStyle(paper) : null;
    var padTop = cs ? (parseFloat(cs.paddingTop) || 0) : 0;
    var padBot = cs ? (parseFloat(cs.paddingBottom) || 0) : 0;
    var rawH = paper.scrollHeight || paper.getBoundingClientRect().height || 0;
    paper.style.minBlockSize = prevMin;
    paper.style.blockSize = prevBlock;
    return Math.max(0, rawH - padTop - padBot);
  }

  function simulateFragmentPages(paper, printablePx) {
    var blocks = paper.querySelectorAll('.cp-saudi-cliche, .cp-head, .cp-student, .cp-grade, .cp-audio-qr, .cp-sec-banner, .cp-q, .cp-omr, .cp-omr-bottom, .cp-spec-wrap, .cp-closing, .cp-foot, .cp-key-strip, .cp-key-row');
    if (!blocks.length) return 1;
    var pages = 1;
    var curY = 0;
    var prevBottom = null;
    for (var k = 0; k < blocks.length; k++) {
      if (blocks[k].classList.contains('cp-foot') && blocks[k].closest && blocks[k].closest('.cp-closing')) continue;
      var rect = blocks[k].getBoundingClientRect();
      var h = rect.height;
      if (!(h > 0)) continue;
      var gap = prevBottom !== null ? Math.max(0, rect.top - prevBottom) : 0;
      prevBottom = rect.bottom;
      var isBanner = blocks[k].classList.contains('cp-sec-banner');
      var nextH = (isBanner && k + 1 < blocks.length) ? (blocks[k + 1].getBoundingClientRect().height || 0) : 0;
      var needed = curY > 0 ? (gap + h + (isBanner ? Math.min(nextH, printablePx * 0.45) : 0)) : h;
      if (curY > 0 && curY + needed > printablePx + 1.5) {
        pages += 1;
        curY = h;
      } else {
        curY += (curY > 0 ? gap : 0) + h;
      }
    }
    return pages;
  }

  function measureAndSyncPages() {
    if (!root || !P) return;
    var pxPerMm = measurePxPerMm();
    var papers = root.querySelectorAll('.cp-paper');
    for (var i = 0; i < papers.length; i++) {
      var paper = papers[i];
      var printablePx = printableHeightMm(paper) * pxPerMm;
      if (!(printablePx > 0)) continue;
      var foot = paper.querySelector('.cp-foot');
      if (foot) foot.classList.remove('cp-foot--compact');
      var contentPx = measurePaperContentPx(paper);
      var pages = Math.max(1, Math.ceil((contentPx - 2) / printablePx), simulateFragmentPages(paper, printablePx));
      // Prevent .cp-foot from orphaning alone onto a blank trailing page
      if (pages > 1 && foot) {
        var footH = foot.getBoundingClientRect().height || 26;
        var spillPx = contentPx - (pages - 1) * printablePx;
        if (spillPx > 0 && spillPx <= footH + 12) {
          foot.classList.add('cp-foot--compact');
          contentPx = measurePaperContentPx(paper);
          pages = Math.max(1, Math.ceil((contentPx - 2) / printablePx), simulateFragmentPages(paper, printablePx));
        }
      }
      paper.setAttribute('data-measured-pages', String(pages));
      paper.classList.toggle('cp-paper--multi', pages > 1);
      if (paper.classList.contains('cp-paper--saudi')) {
        paper.classList.toggle('cp-paper--saudi-multi', pages > 1);
      }
      var turnStyle = paper.getAttribute('data-turnover-style') || 'auto';
      paper.setAttribute('data-turnover-active', pages > 1 && turnStyle !== 'none' ? '1' : '0');
      var nm = paper.getAttribute('data-digits-mode') || 'ar';
      var formatted = P.digits ? P.digits(pages, nm) : String(pages);
      var vals = paper.querySelectorAll('[data-pages-val]');
      for (var j = 0; j < vals.length; j++) {
        vals[j].textContent = formatted;
      }
    }
  }

  if (printBtn) {
    printBtn.addEventListener('click', function () {
      measureAndSyncPages();
      window.print();
    });
  }
  if (closeBtn) {
    closeBtn.addEventListener('click', function () {
      if (window.opener && !window.opener.closed) window.close();
      else location.href = '/wisaa/create';
    });
  }

  window.addEventListener('beforeprint', measureAndSyncPages);
  window.WisaaPrintMeasure = measureAndSyncPages;

  if (!root || !P) return;

  var raw = '';
  try { raw = sessionStorage.getItem(PRINT_STORE) || ''; } catch (e) { raw = ''; }
  if (!raw) {
    try { raw = localStorage.getItem(PRINT_STORE) || ''; } catch (e) { raw = ''; }
  }
  // Always clear any leftover persistent handoff entry immediately so keys/sheets never linger on shared devices.
  try { localStorage.removeItem(PRINT_STORE); } catch (e) { /* ignore */ }
  var payload = null;
  try { payload = raw ? JSON.parse(raw) : null; } catch (e) { payload = null; }

  if (!payload) {
    root.textContent = '';
    var emptyBox = document.createElement('div');
    emptyBox.className = 'cp-empty';
    emptyBox.setAttribute('role', 'status');
    var pMsg = document.createElement('p');
    pMsg.textContent = 'لا توجد ورقة جاهزة للطباعة في هذه الجلسة حاليًا. افتح معالج الإنشاء لتجهيز ورقتك ثم اضغط «ورقة الأسئلة PDF».';
    var backLink = document.createElement('a');
    backLink.href = '/wisaa/create';
    backLink.textContent = 'العودة إلى معالج إنشاء الاختبارات ←';
    emptyBox.appendChild(pMsg);
    emptyBox.appendChild(backLink);
    root.appendChild(emptyBox);
    return;
  }

  var opts = payload.opts || {};
  if (payload.portfolio && typeof P.renderSchoolPortfolio === 'function') {
    document.title = (payload.portfolio.title || 'حقيبة المدرسة') + ' — طباعة — وِساع';
    root.textContent = '';
    root.appendChild(P.renderSchoolPortfolio(payload.portfolio, opts));
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(measureAndSyncPages);
    else setTimeout(measureAndSyncPages, 0);
    return;
  }

  if (!Array.isArray(payload.sheets) || !payload.sheets.length) return;

  var params = new URLSearchParams(location.search);
  var keyMode = params.get('key');
  var keyStyleParam = params.get('keyStyle');
  if (keyStyleParam === 'inplace' && !opts.keyStyle) opts.keyStyle = 'inplace';
  // Never allow URL query params to escalate a student-only (withKey: false) payload into an answer key.
  var allowKey = !!payload.withKey || !!payload.keyOnly;
  var keyOnly = allowKey && (keyMode === 'only' || !!payload.keyOnly);
  var withKey = allowKey && (keyMode === '1' || !!payload.withKey || keyOnly);

  var firstTitle = (payload.sheets[0] && payload.sheets[0].title) || 'ورقة أسئلة';
  document.title = (keyOnly ? 'مفتاح الإجابة — ' : '') + firstTitle + ' — طباعة — وِساع';

  root.textContent = '';
  payload.sheets.forEach(function (sheet) {
    if (!keyOnly) {
      var paper = P.render(sheet, opts);
      paper.classList.add('cp-page-break');
      root.appendChild(paper);
    }
    if (withKey) {
      var keyPaper = P.renderKey(sheet, opts);
      keyPaper.classList.add('cp-page-break');
      root.appendChild(keyPaper);
    }
  });

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () {
      measureAndSyncPages();
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(measureAndSyncPages);
    });
  } else {
    setTimeout(measureAndSyncPages, 0);
  }
})();
