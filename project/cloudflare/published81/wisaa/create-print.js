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
    // saudi-detailed: 8.2mm top + 8.5mm bottom + 7.0mm inner frame gap; saudi compact: 12mm top + 13.8mm bottom; default: 10mm + 10mm
    var topMm = isDetailed ? 8.2 : (isSaudi ? 12 : 10);
    var bottomMm = isDetailed ? 8.5 : (isSaudi ? 13.8 : 10);
    var frameMm = !hasBorder ? 0 : (isSaudi ? (isDetailed ? 11.1 : 1.2) : 11);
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
    var cover = paper.querySelector('.cp-cover-page');
    var selector = '.cp-saudi-cliche, .cp-head, .cp-student, .cp-grade, .cp-audio-qr, .cp-sec-box, .cp-sec-banner, .cp-q, .cp-omr, .cp-omr-bottom, .cp-spec-wrap, .cp-closing, .cp-foot, .cp-key-strip, .cp-key-row, .cp-key-table tbody tr';
    var rawBlocks = paper.querySelectorAll(selector);
    var blocks = [];
    for (var i = 0; i < rawBlocks.length; i++) {
      var b = rawBlocks[i];
      if (cover && cover.contains(b)) continue;
      if (b.classList.contains('cp-foot') && b.closest && b.closest('.cp-closing')) continue;
      if (b.classList.contains('cp-omr') && b.closest && b.closest('.cp-body-cols--omr')) continue;
      var parentSecBox = b.closest ? b.closest('.cp-sec-box') : null;
      if (b.classList.contains('cp-sec-box')) {
        var sbH = b.getBoundingClientRect().height || 0;
        if (sbH > printablePx + 2 && b.querySelectorAll('.cp-q').length > 1) continue;
      } else if (parentSecBox) {
        var psH = parentSecBox.getBoundingClientRect().height || 0;
        if (psH <= printablePx + 2) continue;
      }
      blocks.push(b);
    }
    if (!blocks.length) return { pages: cover ? 1 : 1, breakBlocks: [], lastPageBlocks: [], lastPageHeight: 0 };
    var pages = cover ? 2 : 1;
    var breakBlocks = [];
    var pageBlocks = cover ? [[cover], []] : [[]];
    if (cover) {
      var firstBodyAnchor = paper.querySelector('.cp-saudi-body') || blocks[0];
      if (firstBodyAnchor) breakBlocks.push(firstBodyAnchor);
    }
    var curY = 0;
    var prevBottom = null;
    for (var k = 0; k < blocks.length; k++) {
      var blk = blocks[k];
      var rect = blk.getBoundingClientRect();
      var h = rect.height;
      if (!(h > 0)) continue;
      var gap = prevBottom !== null ? Math.max(0, rect.top - prevBottom) : 0;
      prevBottom = rect.bottom;
      var forceBreak = blk.classList.contains('cp-sec-break-before') || blk.classList.contains('cp-spec-wrap--inplace');
      var isBanner = blk.classList.contains('cp-sec-banner');
      var nextH = (isBanner && k + 1 < blocks.length) ? (blocks[k + 1].getBoundingClientRect().height || 0) : 0;
      var needed = curY > 0 ? (gap + h + (isBanner ? Math.min(nextH, printablePx * 0.45) : 0)) : h;
      if (curY > 0 && (forceBreak || curY + needed > printablePx + 1.5)) {
        pages += 1;
        breakBlocks.push(blk);
        pageBlocks.push([blk]);
        curY = h;
      } else {
        curY += (curY > 0 ? gap : 0) + h;
        pageBlocks[pageBlocks.length - 1].push(blk);
      }
    }
    var lastPage = pageBlocks[pageBlocks.length - 1] || [];
    return { pages: pages, breakBlocks: breakBlocks, lastPageBlocks: lastPage, lastPageHeight: curY };
  }

  function isOrphanClosingPage(lastPageBlocks) {
    if (!Array.isArray(lastPageBlocks) || !lastPageBlocks.length) return false;
    return lastPageBlocks.every(function (el) {
      return el.classList.contains('cp-closing') || el.classList.contains('cp-foot');
    });
  }

  function renderTurnOverMarkers(paper, pages, breakBlocks, turnStyle, turnText, nm) {
    if (!(pages > 1) || turnStyle === 'none' || !turnText) return;
    var anchors = Array.isArray(breakBlocks) ? breakBlocks.slice(0, pages - 1) : [];
    if (!anchors.length) {
      var qs = paper.querySelectorAll('.cp-q');
      if (qs.length >= 2) anchors.push(qs[Math.floor(qs.length / 2)]);
      else {
        var tail = paper.querySelector('.cp-closing, .cp-foot');
        if (tail) anchors.push(tail);
      }
    }
    var paperIsLtr = paper.getAttribute('data-is-ltr') === '1';
    var turnIsLtr = paper.getAttribute('data-turnover-ltr') === '1' || turnStyle === 'en_turnover';
    var fmtNum = function (n) { return P && P.digits ? P.digits(n, nm) : String(n); };
    var totalTxt = fmtNum(pages);
    for (var b = 0; b < anchors.length; b++) {
      var anchor = anchors[b];
      var parent = anchor && anchor.parentNode;
      if (!parent) continue;
      var pageNo = b + 1;
      if (pageNo >= pages) break;
      var isList = parent.tagName === 'OL' || parent.tagName === 'UL';
      var isTbody = parent.tagName === 'TBODY';
      var marker = document.createElement(isList ? 'li' : 'div');
      marker.className = 'cp-turnover cp-turnover-marker';
      marker.setAttribute('role', 'separator');
      marker.setAttribute('data-turnover-page', String(pageNo));
      marker.setAttribute('data-turnover-style', turnStyle);
      marker.setAttribute('dir', paperIsLtr ? 'ltr' : 'rtl');
      var pgSpan = document.createElement('span');
      pgSpan.className = 'cp-turnover-page';
      pgSpan.textContent = paperIsLtr
        ? ('Page ' + fmtNum(pageNo) + ' of ' + totalTxt)
        : ('الصفحة ' + fmtNum(pageNo) + ' من ' + totalTxt);
      var txtSpan = document.createElement('span');
      txtSpan.className = 'cp-turnover-text';
      txtSpan.setAttribute('dir', turnIsLtr ? 'ltr' : 'rtl');
      txtSpan.textContent = turnText;
      marker.appendChild(pgSpan);
      marker.appendChild(txtSpan);
      if (isTbody) {
        var tr = document.createElement('tr');
        tr.className = 'cp-turnover-row';
        tr.setAttribute('role', 'separator');
        var td = document.createElement('td');
        td.colSpan = 99;
        td.appendChild(marker);
        tr.appendChild(td);
        parent.insertBefore(tr, anchor);
      } else {
        parent.insertBefore(marker, anchor);
      }
    }
  }

  function measureAndSyncPages() {
    if (!root || !P) return;
    var pxPerMm = measurePxPerMm();
    var papers = root.querySelectorAll('.cp-paper');
    for (var i = 0; i < papers.length; i++) {
      var paper = papers[i];
      var oldTurn = paper.querySelectorAll('.cp-turnover, .cp-turnover-row');
      for (var t = 0; t < oldTurn.length; t++) oldTurn[t].remove();
      var printablePx = printableHeightMm(paper) * pxPerMm;
      if (!(printablePx > 0)) continue;
      var foot = paper.querySelector('.cp-foot');
      var closing = paper.querySelector('.cp-closing');
      var hasCover = !!paper.querySelector('.cp-cover-page');
      if (foot) foot.classList.remove('cp-foot--compact');
      if (closing) closing.classList.remove('cp-closing--compact');
      paper.classList.remove('cp-paper--tight-tail', 'cp-paper--tight-tail-2');

      var computePages = function () {
        var cPx = measurePaperContentPx(paper);
        var s = simulateFragmentPages(paper, printablePx);
        var pCount = hasCover
          ? Math.max(2, s.pages)
          : Math.max(1, Math.ceil((cPx - 2) / printablePx), s.pages);
        return { contentPx: cPx, sim: s, pages: pCount };
      };
      var m = computePages();
      var pages = m.pages, sim = m.sim, contentPx = m.contentPx;

      // V8-RV-12: Prevent .cp-closing or .cp-foot from spilling alone onto a sparse trailing orphan page
      if (pages > (hasCover ? 2 : 1) && (closing || foot)) {
        var tailEl = closing || foot;
        var tailH = tailEl.getBoundingClientRect().height || 48;
        var spillPx = hasCover ? sim.lastPageHeight : (contentPx - (pages - 1) * printablePx);
        var orphanClosing = isOrphanClosingPage(sim.lastPageBlocks) || (spillPx > 0 && spillPx <= tailH + 36);
        if (orphanClosing) {
          if (closing) closing.classList.add('cp-closing--compact');
          if (foot) foot.classList.add('cp-foot--compact');
          paper.classList.add('cp-paper--tight-tail');
          m = computePages();
          pages = m.pages; sim = m.sim; contentPx = m.contentPx;
          var stillOrphan = pages > (hasCover ? 2 : 1) && (isOrphanClosingPage(sim.lastPageBlocks) || ((hasCover ? sim.lastPageHeight : (contentPx - (pages - 1) * printablePx)) <= tailH + 44));
          if (stillOrphan) {
            paper.classList.add('cp-paper--tight-tail-2');
            m = computePages();
            pages = m.pages; sim = m.sim; contentPx = m.contentPx;
          }
        }
      }
      paper.setAttribute('data-measured-pages', String(pages));
      paper.classList.toggle('cp-paper--multi', pages > 1);
      if (paper.classList.contains('cp-paper--saudi')) {
        paper.classList.toggle('cp-paper--saudi-multi', pages > 1);
      }
      var turnStyle = paper.getAttribute('data-turnover-style') || 'auto';
      var turnText = paper.getAttribute('data-turnover-text') || '';
      if (!turnText && turnStyle !== 'none' && P.resolveTurnOverMarker) {
        var resolvedTurn = P.resolveTurnOverMarker(turnStyle, paper.getAttribute('data-is-ltr') === '1');
        turnStyle = resolvedTurn.style;
        turnText = resolvedTurn.text;
      }
      var turnActive = pages > 1 && turnStyle !== 'none' && !!turnText;
      paper.setAttribute('data-turnover-active', turnActive ? '1' : '0');
      var nm = paper.getAttribute('data-digits-mode') || 'ar';
      var formatted = P.digits ? P.digits(pages, nm) : String(pages);
      var vals = paper.querySelectorAll('[data-pages-val]');
      for (var j = 0; j < vals.length; j++) {
        vals[j].textContent = formatted;
      }
      if (turnActive) {
        renderTurnOverMarkers(paper, pages, sim.breakBlocks, turnStyle, turnText, nm);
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

  measureAndSyncPages();
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () {
      measureAndSyncPages();
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(measureAndSyncPages);
    });
  } else {
    setTimeout(measureAndSyncPages, 0);
  }
})();
