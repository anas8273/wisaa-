/* Wisa'a create print page (/wisaa/create/print).
   Consumes a single role-bound snapshot from this print tab,
   renders A4 pages via WisaaPaper (pure DOM nodes only), and performs true
   post-layout page measurement after fonts load & beforeprint (CHK-07). */
(function () {
  'use strict';
  var PRINT_STORE = 'wisaa_create_print_v1';
  var P = window.WisaaPaper;
  var root = document.getElementById('cp-root');
  var printBtn = document.getElementById('cp-print');
  var closeBtn = document.getElementById('cp-close');

  function showPrintError(error) {
    var status = document.getElementById('cp-export-error');
    if (!status) { status=document.createElement('p');status.id='cp-export-error';status.className='cp-empty';status.setAttribute('role','alert');root.parentNode.insertBefore(status,root); }
    status.textContent=error && error.message || 'تعذّر تجهيز النسخة للطباعة.';
  }
  async function requirePrintFonts() {
    if (!window.WisaaExamFonts || typeof window.WisaaExamFonts.requireRendered !== 'function') throw new Error('لم يكتمل تحميل التحقق من خط الطباعة؛ أعد تحميل الصفحة.');
    var fonts=new Set(Array.from(root.querySelectorAll('.cp-paper')).map(function(paper){return paper.getAttribute('data-exam-font') || 'majalla';}));
    for (var font of fonts) {
      try { await window.WisaaExamFonts.requireRendered(font); }
      catch (error) {
        var info = await window.WisaaExamFonts.status?.().catch(function(){return null;});
        var alternate = info?.fonts?.find(function(row){return row.key === info.portableDefault && row.key !== font && row.portable && row.available;});
        if (!alternate) throw error;
        throw new Error(error.message + ' يمكنك اختيار ' + alternate.family + ' من إعدادات الورقة ثم إعادة فتحها. لم يتغيّر الخط المحفوظ.');
      }
    }
  }
  async function requirePrintImages() {
    for (var image of root.querySelectorAll('img[data-required-image="1"]')) {
      try {
        if (!image.complete || !image.naturalWidth) await image.decode();
        if (!(image.naturalWidth > 0 && image.naturalHeight > 0)) throw new Error();
      } catch (_) { throw new Error('تعذّر تحميل صورة مطلوبة. أعد فتح الورقة عند عودة الاتصال.'); }
    }
  }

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
    return (landscape ? 210 : 297) - topMm - bottomMm - frameMm;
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

  function syncPageCount(paper, pages) {
    paper.setAttribute('data-measured-pages', String(pages));
    paper.classList.toggle('cp-paper--multi', pages > 1);
    if (paper.classList.contains('cp-paper--saudi')) paper.classList.toggle('cp-paper--saudi-multi', pages > 1);
    var turnStyle = paper.getAttribute('data-turnover-style') || 'auto';
    paper.setAttribute('data-turnover-active', pages > 1 && turnStyle !== 'none' ? '1' : '0');
    var nm = paper.getAttribute('data-digits-mode') || 'ar';
    var formatted = P.digits ? P.digits(pages, nm) : String(pages);
    var vals = paper.querySelectorAll('[data-pages-val]');
    for (var j = 0; j < vals.length; j++) vals[j].textContent = formatted;
  }

  function measureAndSyncPages() {
    if (!root || !P) return;
    var pxPerMm;
    var papers = root.querySelectorAll('.cp-paper');
    for (var i = 0; i < papers.length; i++) {
      var paper = papers[i];
      // The A4 paginator accounts for whole questions, section continuations,
      // and cover breaks. A later font/beforeprint callback must not replace
      // its count with an estimate of the retained unpaginated source.
      var paginated = Number(paper.getAttribute('data-paginated-pages'));
      if (Number.isInteger(paginated) && paginated > 0 && paginated <= 64) {
        syncPageCount(paper, paginated);
        continue;
      }
      if (!pxPerMm) pxPerMm = measurePxPerMm();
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
      syncPageCount(paper, pages);
    }
  }

  if (printBtn) {
    printBtn.addEventListener('click', async function () {
      if (window.WisaaPrintBlocked) return;
      printBtn.disabled=true;
      try {
        await Promise.all([requirePrintFonts(),requirePrintImages()]);
        if (window.WisaaPrintBlocked) return;
        if (window.WisaaDirectPdf && typeof window.WisaaDirectPdf.printText === 'function') await window.WisaaDirectPdf.printText();
        else {measureAndSyncPages();window.print();}
      } catch(error) {if (!window.WisaaPrintBlocked) showPrintError(error);}
      finally {printBtn.disabled=!!window.WisaaPrintBlocked;}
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

  if (!root || !P) {
    disableExports();
    try { sessionStorage.removeItem(PRINT_STORE); } catch (_) {}
    try { localStorage.removeItem(PRINT_STORE); } catch (e) { /* ignore */ }
    if (root) showPrintError(new Error('تعذّر تحميل مكوّن ورقة الاختبار. أعد تحميل الصفحة قبل الطباعة.'));
    return;
  }

  function fitPreview() {
    root.style.setProperty('--cp-fit', String(Math.min(1, Math.max(0.1, (root.clientWidth - 25) / ((landscape ? 297 : 210) * 96 / 25.4)))));
  }
  fitPreview();
  window.addEventListener('resize', fitPreview);
  root.setAttribute('role','region');
  root.setAttribute('aria-label','معاينة ورقة الاختبار');
  root.tabIndex = 0;

  function disableExports() {
    window.WisaaPrintBlocked = true;
    if (root) root.setAttribute('data-print-blocked','1');
    ['cp-native-text', 'cp-pdf', 'cp-print'].forEach(function(id) {
      var action = document.getElementById(id); if (action) action.disabled = true;
    });
  }
  var params = new URLSearchParams(location.search);
  function consumePrint() {
    var raw;
    try { localStorage.removeItem(PRINT_STORE); } catch (_) {}
    try {
      raw = sessionStorage.getItem(PRINT_STORE);
      sessionStorage.removeItem(PRINT_STORE);
      var token = new URLSearchParams(location.hash.slice(1)).get('handoff');
      if (location.hash) history.replaceState(null, '', location.pathname + location.search);
      if (!raw || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(token)) return null;
      var job = JSON.parse(raw), key = params.get('key'), portfolio = params.get('portfolio');
      if (!job || job.jobId !== token || typeof job.version !== 'string' || !job.version ||
          !Number.isFinite(job.at) || job.at > Date.now() || Date.now() - job.at > 120000) return null;
      if (params.getAll('key').length > 1 || params.getAll('portfolio').length > 1 ||
          (portfolio !== null && (portfolio !== '1' || key !== null)) ||
          (key !== null && key !== 'only' && key !== '1')) return null;
      var role = portfolio ? 'portfolio' : key === 'only' ? 'teacher' : key === '1' ? 'combined' : 'student';
      if (job.role !== role || job.keyOnly !== (key === 'only') ||
          job.withKey !== (key !== null) || !!job.portfolio !== !!portfolio) return null;
      if ((job.opts && job.opts.contentVersionId && job.opts.contentVersionId !== job.version) ||
          !Array.isArray(job.sheets) || job.sheets.some(function(s) { return !s || (s.contentVersionId && s.contentVersionId !== job.version); })) return null;
      return job;
    } catch (_) { return null; }
  }
  var payload = consumePrint();
  // Do not restore an answer key from the browser's back-forward cache.
  window.addEventListener('pagehide',function() {
    disableExports();
    if (window.WisaaDirectPdf) window.WisaaDirectPdf.releaseText();
    if (document.querySelectorAll) document.querySelectorAll('.cp-pdf-workspace').forEach(function(node){node.remove();});
    root.textContent = '';
    document.title = 'طباعة — وِساع';
    payload = null;
  });
  var hasPortfolio = payload && payload.portfolio && typeof payload.portfolio === 'object' &&
    !Array.isArray(payload.portfolio) && typeof P.renderSchoolPortfolio === 'function';
  var validSheets = payload && Array.isArray(payload.sheets) && payload.sheets.length &&
    payload.sheets.every(function(sheet) { return sheet && typeof sheet === 'object' && !Array.isArray(sheet); });
  if (!hasPortfolio && !validSheets) {
    disableExports();
    root.textContent = '';
    var emptyBox = document.createElement('div');
    emptyBox.className = 'cp-empty';
    emptyBox.setAttribute('role', 'status');
    var pMsg = document.createElement('p');
    pMsg.textContent = 'لا توجد ورقة جاهزة للطباعة في هذه الجلسة حاليًا. قد تكون النسخة منتهية أو استُخدمت سابقًا. ارجع إلى المسودة واطلب طباعة النسخة الحالية.';
    var backLink = document.createElement('a');
    backLink.href = '/wisaa/create';
    backLink.textContent = 'العودة إلى معالج إنشاء الاختبارات ←';
    emptyBox.appendChild(pMsg);
    emptyBox.appendChild(backLink);
    root.appendChild(emptyBox);
    return;
  }

  var opts = Object.assign({}, payload.opts || {});
  if (!opts.font) opts.font = 'naskh';
  var landscape = opts.orientation === 'landscape';
  root.setAttribute('data-orientation',landscape ? 'landscape' : 'portrait');
  fitPreview();
  if (hasPortfolio) {
    document.title = (payload.portfolio.title || 'حقيبة المدرسة') + ' — طباعة — وِساع';
    root.textContent = '';
    try { root.appendChild(P.renderSchoolPortfolio(payload.portfolio, opts)); }
    catch (error) { disableExports(); showPrintError(error); return; }
    Promise.all([requirePrintFonts(), requirePrintImages()]).catch(function(error) {
      if (window.WisaaPrintBlocked) return;
      disableExports();
      showPrintError(error);
    });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(measureAndSyncPages);
    else setTimeout(measureAndSyncPages, 0);
    return;
  }

  var keyMode = params.get('key');
  var keyStyleParam = params.get('keyStyle');
  if (keyStyleParam === 'inplace' && !opts.keyStyle) opts.keyStyle = 'inplace';
  // Never allow URL query params to escalate a student-only (withKey: false) payload into an answer key.
  var allowKey = payload.withKey === true || payload.keyOnly === true;
  var keyOnly = allowKey && (keyMode === 'only' || payload.keyOnly === true);
  var withKey = allowKey && (keyMode === '1' || payload.withKey === true || keyOnly);

  var firstTitle = (payload.sheets[0] && payload.sheets[0].title) || 'ورقة أسئلة';
  document.title = (keyOnly ? 'مفتاح الإجابة — ' : '') + firstTitle + ' — طباعة — وِساع';

  root.textContent = '';
  try { payload.sheets.forEach(function (sheet) {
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
  }); } catch(error) {
    root.textContent='';disableExports();showPrintError(error);return;
  }
  Promise.all([requirePrintFonts(),requirePrintImages()]).catch(function(error) {
    if (window.WisaaPrintBlocked) return;
    disableExports();
    showPrintError(error);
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
