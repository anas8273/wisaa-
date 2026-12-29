/* Wisaa Microsoft Forms 5-State & 4-Outcome UI Controller (Section 06 Contract)
 * Pure browser static asset (0 bytes in Cloudflare Worker bundle).
 * Strict CSP: zero inline scripts, zero eval, zero untrusted innerHTML.
 * Modern Web Guidance: accessible polite live regions, VoiceOver repeat dedup,
 * synchronized aria-invalid/aria-describedby, Async Clipboard + readonly manual fallback.
 */
(function (global) {
  'use strict';

  var STATES = Object.freeze({
    CONNECT: 'ربط حساب Microsoft',
    READY: 'إنشاء اختبار في Microsoft Forms',
    CREATING: 'جارٍ الإنشاء',
    CHECKING: 'نتحقق من حالة الطلب',
    OPEN: 'فتح الاختبار',
  });

  var RECEIPT_PREFIX = 'wisaa_ms_cloud_receipt_v1:';
  var STUDENT_LINK_PREFIX = 'wisaa_ms_student_url_v1:';
  var lastSpoken = '';

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs && typeof attrs === 'object') {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === undefined || v === null || v === false) return;
        if (k === 'text') node.textContent = String(v);
        else if (k === 'class') node.className = String(v);
        else if (k === 'hidden') node.hidden = Boolean(v);
        else if (k === 'disabled') node.disabled = Boolean(v);
        else if (k === 'readonly' || k === 'readOnly') node.readOnly = Boolean(v);
        else if (k.indexOf('on') === 0 && typeof v === 'function') node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v === true ? '' : String(v));
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined || child === false) continue;
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    }
    return node;
  }

  function announce(region, message) {
    if (!region) return;
    var text = String(message || '');
    if (text && text === lastSpoken) text += '\u00A0';
    lastSpoken = text;
    region.textContent = text;
  }

  function safeStorageKey(prefix, actor) {
    var owner = JSON.stringify([actor?.teacherId, actor?.scopeId]);
    return prefix + encodeURIComponent(owner);
  }

  function readSessionJson(key) {
    try {
      var raw = global.sessionStorage && global.sessionStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function writeSessionJson(key, val) {
    try {
      if (!global.sessionStorage) return;
      if (val === null) global.sessionStorage.removeItem(key);
      else global.sessionStorage.setItem(key, JSON.stringify(val));
    } catch (_) {}
  }

  function validateEditUrl(raw) {
    if (typeof raw !== 'string' || raw.length > 2048 || /[\s\\#\u0000-\u001f]/u.test(raw)) return null;
    try {
      var u = new URL(raw);
      if (u.origin !== 'https://forms.office.com' && u.origin !== 'https://forms.cloud.microsoft') return null;
      if (u.username || u.password || u.hash || u.searchParams.getAll('subpage').length>1 ||
          (u.searchParams.has('subpage') && u.searchParams.get('subpage')!=='design') ||
          Array.from(u.searchParams.keys()).some(k=>!['id','subpage'].includes(k))) return null;
      if (u.pathname.toLowerCase() !== '/pages/designpagev2.aspx') return null;
      var id = u.searchParams.get('id');
      if (!id || u.searchParams.getAll('id').length !== 1 || !/^[A-Za-z0-9_.~-]{1,512}={0,2}$/.test(id)) return null;
      var clean = new URL('/Pages/DesignPageV2.aspx', u.origin);
      clean.searchParams.set('id', id);
      clean.searchParams.set('subpage', 'design');
      return clean.href;
    } catch (_) {
      return null;
    }
  }

  function validateStudentResponseUrl(raw) {
    var s = String(raw || '').trim();
    if (!s || s.length > 2000 || /[\s\\\u0000-\u001f]/u.test(s)) {
      return { ok: false, message: 'أدخل رابط استجابة صحيحًا يبدأ بـ https:// من Microsoft Forms.' };
    }
    var u;
    try {
      u = new URL(s);
    } catch (_) {
      return { ok: false, message: 'صيغة الرابط غير صالحة.' };
    }
    var host = u.hostname.toLowerCase();
    var path = u.pathname;
    var isMs = host === 'forms.office.com' || host === 'forms.microsoft.com' || host === 'forms.cloud.microsoft';
    if (u.protocol !== 'https:' || u.username || u.password || u.port || !isMs) {
      return { ok: false, message: 'يُقبل رابط HTTPS من Microsoft Forms فقط (forms.office.com أو forms.cloud.microsoft).' };
    }
    var params = Object.create(null), forbidden = Boolean(u.hash);
    u.searchParams.forEach(function (v, k) {
      var key = k.toLowerCase();
      if((key==='id' && k!=='id') || Object.hasOwn(params,key) || !['id','origin','embed'].includes(key) ||
        !/^[a-zA-Z0-9_.~-]{1,512}={0,2}$/.test(v)) forbidden=true;
      params[key]=v;
    });
    var isTemplate = /^\/Pages\/ShareFormPage\.aspx$/i.test(path);
    var isEdit = /designpage/i.test(path) || /design|duplicate/i.test(params.subpage || '');
    if (isTemplate || isEdit) {
      return { ok: false, message: 'هذا رابط تحرير أو تكرار للمعلم ويحوي صلاحية نسخ المفتاح. ضع رابط استجابة الطالب فقط (ResponsePage أو /r/...).' };
    }
    if(forbidden)return {ok:false,message:'انسخ رابط الاستجابة المباشر وحده دون رموز مشاركة أو حقول إضافية.'};
    var isRespondent = (/^\/r\/[A-Za-z0-9_-]{1,128}\/?$/i.test(path)&&!params.id) || (/^\/Pages\/ResponsePage\.aspx$/i.test(path) && Boolean(params.id));
    if (!isRespondent) {
      return { ok: false, message: 'صيغة رابط الطالب غير معروفة. انسخ رابط جمع الاستجابات من زر «جمع الاستجابات» في Microsoft Forms.' };
    }
    return { ok: true, url: u.href };
  }

  async function copyWithFallback(text, statusEl, fallbackHost, okMsg, manualLabel, current) {
    if (!text) return false;
    if (fallbackHost) fallbackHost.replaceChildren();
    try {
      if (global.navigator && global.navigator.clipboard && typeof global.navigator.clipboard.writeText === 'function') {
        await global.navigator.clipboard.writeText(text);
        if(current && !current())return false;
        announce(statusEl, okMsg);
        return true;
      }
    } catch (_) {}
    if(current && !current())return false;
    if (fallbackHost) {
      var input = el('input', {
        type: 'text',
        class: 'cw-input',
        dir: 'ltr',
        readOnly: true,
        'aria-label': manualLabel || 'الرابط للنسخ اليدوي',
      });
      input.value = text;
      fallbackHost.replaceChildren(
        el('p', { class: 'cw-hint', text: 'تعذّر النسخ التلقائي للحافظة. انسخ الرابط يدويًا من الحقل أدناه (لا يُسجَّل الرابط في السجلات):' }),
        input
      );
      try { input.focus(); input.select(); } catch (_) {}
    }
    announce(statusEl, 'انسخ الرابط يدويًا من الحقل الظاهر.');
    return false;
  }

  function tryAutoOpen(url) {
    try {
      if (typeof global.open !== 'function') return false;
      var w = global.open(url, '_blank', 'noopener,noreferrer');
      return Boolean(w && !w.closed);
    } catch (_) {
      return false;
    }
  }

  function loadAdapter(assetVersion) {
    var suffix = assetVersion ? ('?v=' + encodeURIComponent(assetVersion)) : '';
    return import('/wisaa/google-draft.mjs' + suffix);
  }

  function mount(host, ctx) {
    if (!host || !ctx || typeof ctx.api !== 'function') return null;
    var existing = host.querySelector('[data-wisaa-forms-ui="1"]');
    if (existing) existing.remove();

    var state = 'connect'; // 'connect' | 'ready' | 'creating' | 'checking' | 'open'
    var busy = false;
    var setupAvailable = false, readySettled = false;
    var lockedByRunner = false, runnerProfile = null, multiTeacherCapable = false;
    var activeReceipt = null;
    var currentRevisionSig = '';
    var openTimer = null, inLaunch = false, epoch=0, readyCheck, pendingTab=null;
    function signature(ticket) {
      if(!ticket || typeof ticket!=='object' || !ticket.documentId || !ticket.fingerprint)return '';
      return JSON.stringify([ticket.documentId,ticket.fingerprint,ctx.variant?.()||null]);
    }
    function currentSig(){return signature(ctx.captureDraftState?.());}
    function matches(r){
      var a=currentActor();
      return !!(r&&a&&a.teacherId===r.owner&&a.scopeId===r.scopeId&&r.revision&&r.revision===currentSig()&&/^[A-Za-z0-9_-]{32}$/.test(r.sourceId));
    }
    function reserve(){
      if(!global.open||pendingTab)return;
      try{
        pendingTab=global.open('about:blank','_blank');
        if(!pendingTab)return;
        pendingTab.opener=null;
        var doc=pendingTab.document;
        doc.documentElement.dir='rtl';doc.documentElement.lang='ar';
        doc.title='وِساع | تجهيز الاختبار';
        doc.body.textContent='نجهّز مسودة الاختبار الخاصة في Microsoft Forms… يمكنك الرجوع إلى وِساع في أي وقت.';
      }catch(_){closePending();}
    }
    function closePending(){
      var tab=pendingTab;pendingTab=null;
      try{if(tab&&!tab.closed&&tab.location.href==='about:blank')tab.close();}catch(_){}
    }
    function showEdit(url){
      var link=validateEditUrl(url),tab=pendingTab;pendingTab=null;
      if(!link)return false;
      try{
        if(tab&&!tab.closed){
          var canReuse=true;
          try{
            var cur=tab.location.href;
            if(cur&&cur!=='about:blank'&&!/^https:\/\/live\.browser\.run\//i.test(cur))canReuse=false;
          }catch(_){ /* cross-origin login tab can still be navigated to owner editUrl */ }
          if(canReuse){tab.location.replace(link);return true;}
        }
      }catch(_){}
      return tryAutoOpen(link);
    }
    function userMessage(e){
      return e && /[ء-ي]/.test(e.message) ? e.message : 'تعذّر متابعة إعداد الاختبار. راجع البيانات وحالة الاتصال.';
    }

    var root = el('section', {
      class: 'cw-ms24 cw-forms-v06',
      'data-wisaa-forms-ui': '1',
      'data-ms-state': state,
      'aria-label': 'إنشاء مسودة في Microsoft Forms',
    });

    var stateBadge = el('span', { class: 'cw-badge cw-badge--teal', 'data-ms-state-badge': '1', text: STATES.CONNECT });
    var header = el('div', { class: 'cw-ms-v06-head' },
      el('strong', { text: 'Microsoft Forms · مسودة خاصة مملوكة للمعلم' }),
      stateBadge
    );
    var reviewNotice = el('div', { class: 'cw-alert cw-alert--warn', hidden: true, role: 'status' });
    var statusLive = el('p', { class: 'cw-hint', id: 'cw-ms-v06-status', role: 'status', 'aria-live': 'polite', text: 'جارٍ التحقق من حالة ربط Microsoft…' });

    // Outcome 1 & 2: Primary 5-state action button + durable open/new-copy controls
    var primaryBtn = el('button', {
      type: 'button',
      class: 'cw-btn cw-btn--main',
      id: 'cw-ms-primary',
      disabled: true,
    }, STATES.CONNECT);

    var openDirectLink = el('a', {
      class: 'cw-btn',
      id: 'cw-ms-open-direct',
      target: '_blank',
      rel: 'noopener noreferrer',
      referrerpolicy: 'no-referrer',
      hidden: true,
      text: STATES.OPEN,
    });

    var newCopyBtn = el('button', {
      type: 'button',
      class: 'cw-btn',
      id: 'cw-ms-new-copy',
      hidden: true,
      text: 'إنشاء نسخة جديدة',
    });

    var reconcileBtn = el('button', {
      type: 'button',
      class: 'cw-btn',
      id: 'cw-ms-reconcile',
      hidden: true,
      text: STATES.CHECKING,
    });

    var outcome12Box = el('div', { class: 'cw-ms-outcome cw-ms-outcome--create', 'data-outcome': 'create-and-open' },
      el('div', { class: 'cw-row' }, primaryBtn, openDirectLink, reconcileBtn, newCopyBtn)
    );

    var GUEST_NOTICE_AR = 'يلزم دخول المعلم لإنشاء رابط اختبار إلكتروني حي أو مشاركة للطلاب — مسودتك محفوظة محليًا ولن تُفقد';
    var GUEST_LOGIN_HREF = '/wisaa/login?next=%2Fwisaa%2Fcreate';
    function renderGuestNotice(container, statusTarget) {
      if (statusTarget) announce(statusTarget, GUEST_NOTICE_AR);
      if (!container) return;
      var loginLink = el('a', {
        class: 'cw-btn cw-btn--main',
        href: GUEST_LOGIN_HREF,
        'data-guest-login-cta': '1',
        text: 'دخول المعلم والمتابعة',
      });
      if (loginLink.style) { loginLink.style.minHeight = '44px'; loginLink.style.display = 'inline-flex'; loginLink.style.alignItems = 'center'; }
      container.replaceChildren(
        el('div', { class: 'cw-alert cw-alert--warn', role: 'status', 'data-guest-notice': '1' },
          el('p', { text: GUEST_NOTICE_AR }),
          el('div', { class: 'cw-row' }, loginLink)
        )
      );
      container.hidden = false;
    }

    // Clear alternatives when Microsoft cloud connection is unavailable (zero helper download / zero PC move)
    var altGuestNotice = el('div', { 'data-alt-guest-notice': '1', hidden: true });
    var wisaaExamAltBtn = typeof ctx.onOpenWisaaExam === 'function'
      ? el('button', {
          type: 'button',
          class: 'cw-btn',
          id: 'cw-ms-open-wisaa-exam',
          onclick: function () {
            if (!currentActor()) {
              renderGuestNotice(altGuestNotice, statusLive);
              return;
            }
            altGuestNotice.hidden = true;
            altGuestNotice.replaceChildren();
            ctx.onOpenWisaaExam();
          },
        }, 'فتح اختبار وِساع الإلكتروني')
      : null;
    var altBox = el('div', { class: 'cw-ms-alts', hidden: true },
      el('p', { class: 'cw-hint', text: 'ملاحظة صادقة: لا توفر Microsoft واجهة رسمية عامة لإنشاء اختبارات بالصور. إذا لم تكن جلسة Microsoft السحابية متصلة حاليًا، تبقى مسودتك محفوظة بالكامل ويمكنك إخراجها فورًا داخل وِساع دون أي أداة أو انتقال للكمبيوتر:' }),
      el('div', { class: 'cw-row' }, wisaaExamAltBtn),
      altGuestNotice
    );

    // Outcome 3: Separate teacher duplication / colleague copy (NEVER automatic; warns about answer-key exposure; supports independent copy + explicit revocation)
    var dupStatus = el('p', { class: 'cw-hint', role: 'status', 'aria-live': 'polite' });
    var dupFallback = el('div', {});
    var createDupBtn = el('button', { type: 'button', class: 'cw-btn', id: 'cw-ms-create-template', hidden: true, text: 'إصدار رابط تكرار مستقل لمعلم آخر' });
    var revokeDupBtn = el('button', { type: 'button', class: 'cw-btn', id: 'cw-ms-revoke-template', hidden: true, text: 'إلغاء رابط التكرار' });
    var dupOpenLink = el('a', { class: 'cw-btn', id: 'cw-ms-open-template', target: '_blank', rel: 'noopener noreferrer', referrerpolicy: 'no-referrer', hidden: true, text: 'فتح رابط التكرار' });
    var colleagueBtn = typeof ctx.onOpenColleagueShare === 'function'
      ? el('button', {
          type: 'button',
          class: 'cw-btn',
          id: 'cw-ms-colleague-copy',
          onclick: function () {
            if (!currentActor()) { renderGuestNotice(dupFallback, dupStatus); return; }
            if (!clearForeign() && studentBound() && updateReviewBanner()) ctx.onOpenColleagueShare();
            else announce(dupStatus, 'راجع الأسئلة وحسابك أولًا. لم تُنشأ مشاركة.');
          },
        }, 'مشاركة نسخة مقيّدة لزميل داخل وِساع')
      : null;
    createDupBtn.addEventListener('click', async function () {
      if (busy || !matches(activeReceipt) || state !== 'open' || !multiTeacherCapable) return;
      var actor = currentActor();
      if (!actor) return;
      busy = true;
      announce(dupStatus, 'جارٍ إنشاء رابط تكرار مستقل لا يمنح تعديل الأصل…');
      try {
        var adapter = await loadAdapter(ctx.assetVersion);
        var svc = adapter.cloud23(ctx.api, actor.teacherId, actor.scopeId);
        var res = await svc.createTemplate(activeReceipt.sourceId, { restrictedTenant: ctx.restrictedTenant === true, allowTenantTemplate: ctx.allowTenantTemplate === true });
        if (!res?.teacherDuplicateUrl) throw new Error('تعذّر إصدار رابط التكرار.');
        activeReceipt.teacherDuplicateUrl = res.teacherDuplicateUrl;
        activeReceipt.templateRevoked = false;
        dupOpenLink.href = res.teacherDuplicateUrl;
        dupOpenLink.hidden = false;
        revokeDupBtn.hidden = false;
        announce(dupStatus, 'أُصدر رابط تكرار مستقل. أي معلم يستخدمه يحصل على نسخته المستقلة دون استجاباتك ودون صلاحية تعديل أصلك. يمكنك إلغاء الرابط في أي وقت.');
      } catch (err) {
        announce(dupStatus, userMessage(err));
      } finally { busy = false; }
    });
    revokeDupBtn.addEventListener('click', async function () {
      if (busy || !matches(activeReceipt) || !multiTeacherCapable) return;
      var actor = currentActor();
      if (!actor) return;
      busy = true;
      announce(dupStatus, 'جارٍ إلغاء رابط التكرار…');
      try {
        var adapter = await loadAdapter(ctx.assetVersion);
        var svc = adapter.cloud23(ctx.api, actor.teacherId, actor.scopeId);
        await svc.revokeTemplate(activeReceipt.sourceId);
        activeReceipt.teacherDuplicateUrl = null;
        activeReceipt.templateRevoked = true;
        dupOpenLink.removeAttribute('href');
        dupOpenLink.hidden = true;
        revokeDupBtn.hidden = true;
        announce(dupStatus, 'أُلغي رابط التكرار — توقّف إنشاء نسخ جديدة مع بقاء النسخ المستقلة السابقة سليمة لدى أصحابها.');
      } catch (err) {
        announce(dupStatus, userMessage(err));
      } finally { busy = false; }
    });
    var outcome3Summary = el('summary', { text: 'مشاركة نسخة مستقلة مع معلم آخر (رابط تكرار منفصل)' });
    outcome3Summary.addEventListener('click', function () {
      if (!currentActor()) renderGuestNotice(dupFallback, dupStatus);
    });
    var outcome3Box = el('details', { class: 'cw-ms-tools', 'data-outcome': 'teacher-duplicate' },
      outcome3Summary,
      el('p', { class: 'cw-alert cw-alert--warn', text: 'تحذير مهم: رابط التكرار يتيح للمعلّم المستلم إنشاء نسخته الخاصة متضمنةً الصور ومفتاح الإجابة دون أي استجابات طلابية ودون صلاحية تعديل اختبارك الأصلي. لا ترسله للطلاب أبدًا.' }),
      el('div', { class: 'cw-row' }, createDupBtn, dupOpenLink, revokeDupBtn, colleagueBtn),
      dupStatus,
      dupFallback
    );
    outcome3Box.addEventListener('toggle', function () {
      if (outcome3Box.open && !currentActor()) renderGuestNotice(dupFallback, dupStatus);
    });

    // Outcome 4: Separate restricted student response link channel
    var studentErrId = 'cw-ms-student-url-err';
    var studentInput = el('input', {
      type: 'url',
      id: 'cw-ms-student-url',
      class: 'cw-input',
      dir: 'ltr',
      autocomplete: 'off',
      spellcheck: 'false',
      'aria-invalid': 'false',
      placeholder: 'https://forms.office.com/r/... أو ResponsePage.aspx?id=...',
    });
    var studentErr = el('p', { id: studentErrId, class: 'cw-alert cw-alert--warn', hidden: true });
    var studentStatus = el('p', { class: 'cw-hint', role: 'status', 'aria-live': 'polite' });
    var studentFallback = el('div', {});
    var copyStudentBtn = el('button', { type: 'button', class: 'cw-btn', id: 'cw-ms-copy-student', hidden: true, text: 'نسخ رابط إجابة الطالب' });
    var openStudentLink = el('a', { class: 'cw-btn', id: 'cw-ms-open-student', target: '_blank', rel: 'noopener noreferrer', referrerpolicy: 'no-referrer', hidden: true, text: 'معاينة رابط الطالب' });

    // A pasted response URL is a separate capability. The editor may change
    // scope or revision before blur/clipboard events, even without a job.
    const studentActor=currentActor(), studentSig=currentSig();
    const studentTeacher=studentActor?.teacherId, studentSchool=studentActor?.scopeId;
    const studentKey=studentActor&&studentSig?safeStorageKey(STUDENT_LINK_PREFIX,studentActor)+':'+encodeURIComponent(studentSig):null;
    function studentBound(){
      const a=currentActor();
      return root.isConnected && !!studentKey && a?.teacherId===studentTeacher && a?.scopeId===studentSchool && currentSig()===studentSig &&
        (typeof ctx.questionReviewCurrent!=='function'||ctx.questionReviewCurrent());
    }
    function resetStudent(clearText){
      if(clearText)studentInput.value='';
      openStudentLink.removeAttribute('href');openStudentLink.hidden=copyStudentBtn.hidden=true;
      studentStatus.textContent='';studentFallback.replaceChildren();
      studentErr.hidden=true;studentErr.textContent='';
      studentInput.setAttribute('aria-invalid','false');studentInput.removeAttribute('aria-describedby');
    }
    function readyStudent(){
      if(studentBound())return true;
      resetStudent(true);
      if(!currentActor()){
        renderGuestNotice(studentFallback,studentStatus);
        return false;
      }
      announce(studentStatus,'افتح نسختك في المدرسة المقصودة وأكمل مراجعة الأسئلة قبل إدخال رابط الطالب.');
      return false;
    }
    function parseStudent(){
      const res=validateStudentResponseUrl(studentInput.value);
      const edit=matches(activeReceipt)&&validateEditUrl(activeReceipt.editUrl);
      if(res.ok&&edit){
        const responseId=new URL(res.url).searchParams.get('id');
        if(responseId && responseId!==new URL(edit).searchParams.get('id'))
          return {ok:false,message:'يختلف معرّف رابط الاستجابة عن المسودة المفتوحة. انسخ رابط جمع الاستجابات من الاختبار المقصود وراجعه.'};
      }
      return res;
    }
    function syncStudentUrl(announceResult) {
      if(!readyStudent())return;
      var raw = studentInput.value.trim();
      var key = studentKey;
      resetStudent(false);
      if (!raw) {
        studentInput.setAttribute('aria-invalid', 'false');
        studentInput.removeAttribute('aria-describedby');
        studentErr.hidden = true;
        copyStudentBtn.hidden = true;
        openStudentLink.hidden = true;
        writeSessionJson(key, null);
        return;
      }
      var res = parseStudent();
      if (!res.ok) {
        studentInput.setAttribute('aria-invalid', 'true');
        studentInput.setAttribute('aria-describedby', studentErrId);
        openStudentLink.removeAttribute('href');writeSessionJson(key,null);
        studentErr.textContent = res.message;
        studentErr.hidden = false;
        copyStudentBtn.hidden = true;
        openStudentLink.hidden = true;
        if (announceResult) announce(studentStatus, res.message);
        return;
      }
      studentInput.setAttribute('aria-invalid', 'false');
      studentInput.removeAttribute('aria-describedby');
      studentErr.hidden = true;
      openStudentLink.href = res.url;
      openStudentLink.hidden = false;
      copyStudentBtn.hidden = false;
      writeSessionJson(key, { url: res.url, revision: studentSig, savedAt: Date.now() });
      if (announceResult) announce(studentStatus, 'صيغة الرابط للاستجابة. افتح المعاينة وتأكد من عنوان الاختبار وصلاحية الإجابة قبل الإرسال.');
    }

    var saveStudentBtn = el('button', {
      type: 'button',
      class: 'cw-btn',
      id: 'cw-ms-verify-student',
      onclick: function () { syncStudentUrl(true); },
    }, 'التحقق من رابط إجابة الطالب');

    copyStudentBtn.addEventListener('click', function () {
      if(!readyStudent())return;
      const res=parseStudent();
      if (!res.ok || openStudentLink.href!==res.url || copyStudentBtn.hidden) { syncStudentUrl(true); return; }
      copyWithFallback(res.url, studentStatus, studentFallback, 'نُسخ رابط الاستجابة. تأكد من هوية المستلمين قبل إرساله.', 'رابط إجابة الطالب',
        ()=>root.isConnected && readyStudent() && !copyStudentBtn.hidden && openStudentLink.href===res.url && parseStudent().url===res.url);
    });

    studentInput.addEventListener('blur', function () {
      if (studentInput.value.trim()) syncStudentUrl(true);
    });
    studentInput.addEventListener('input', function () {
      if(!readyStudent())return;
      resetStudent(false);
      writeSessionJson(studentKey,null);
    });

    var outcome4Summary = el('summary', { text: 'رابط إجابة الطالب (قناة استجابة مقيّدة منفصلة)' });
    outcome4Summary.addEventListener('click', function () {
      if (!currentActor()) renderGuestNotice(studentFallback, studentStatus);
    });
    var outcome4Box = el('details', { class: 'cw-ms-tools', 'data-outcome': 'student-response' },
      outcome4Summary,
      el('p', { class: 'cw-hint', text: 'بعد مراجعة المسودة في Microsoft Forms وإيقاف «إظهار النتائج تلقائيًا» وتحديد المستجيبين المصرح لهم، الصق رابط جمع الاستجابات هنا للتحقق من خلوّه من روابط التحرير والتكرار.' }),
      el('label', { class: 'cw-label', for: 'cw-ms-student-url', text: 'رابط إجابة الطالب في Microsoft Forms' }),
      studentInput,
      studentErr,
      el('div', { class: 'cw-row' }, saveStudentBtn, copyStudentBtn, openStudentLink),
      studentStatus,
      studentFallback
    );
    outcome4Box.addEventListener('toggle', function () {
      if (outcome4Box.open && !currentActor()) renderGuestNotice(studentFallback, studentStatus);
    });

    root.append(header, reviewNotice, outcome12Box, statusLive, altBox, outcome3Box, outcome4Box);
    host.appendChild(root);

    function currentActor() {
      var a = typeof ctx.getActor === 'function' ? ctx.getActor() : null;
      return a && a.teacherId && a.scopeId ? a : null;
    }

    function receiptKey() {
      return safeStorageKey(RECEIPT_PREFIX, currentActor())+':'+encodeURIComponent(currentRevisionSig);
    }

    function updateReviewBanner() {
      var unreviewed = typeof ctx.getUnreviewedItems === 'function' ? (ctx.getUnreviewedItems() || []) : [];
      var reviewed = typeof ctx.questionReviewCurrent === 'function' ? Boolean(ctx.questionReviewCurrent()) : unreviewed.length === 0;
      if (!reviewed) {
        reviewNotice.hidden = false;
        reviewNotice.replaceChildren(
          el('span', { text: unreviewed.length ? ('أكمل مراجعة العناصر التالية قبل الإنشاء: ' + unreviewed.map(function (u) { return 'س' + u.ordinal; }).join('، ') + '.') : 'أكمل مراجعة الأسئلة والمفاتيح والدرجات قبل تفعيل الإنشاء.' }),
          ...(unreviewed.length && typeof ctx.focusUnreviewedItem === 'function'
            ? [el('button', { type: 'button', class: 'cw-link', onclick: function () { ctx.focusUnreviewedItem(unreviewed[0]); } }, 'انتقل لأول بند يحتاج مراجعة')]
            : [])
        );
        return false;
      }
      reviewNotice.hidden = true;
      reviewNotice.replaceChildren();
      return true;
    }

    function setState(next, message) {
      state = next;
      root.setAttribute('data-ms-state', next);
      var label = next === 'connect' ? STATES.CONNECT
        : next === 'ready' ? STATES.READY
        : next === 'creating' ? STATES.CREATING
        : next === 'checking' ? STATES.CHECKING
        : STATES.OPEN;
      stateBadge.textContent = label;
      primaryBtn.textContent = label;
      primaryBtn.setAttribute('aria-busy', (next === 'creating' || next === 'checking') ? 'true' : 'false');

      var reviewedOk = updateReviewBanner();
      var validEdit = reviewedOk && matches(activeReceipt) && validateEditUrl(activeReceipt.editUrl);
      if(next!=='open'||!validEdit)openDirectLink.removeAttribute('href');

      if (next === 'open' && validEdit) {
        if(studentInput.value.trim() && studentBound() && !parseStudent().ok)syncStudentUrl(true);
        openDirectLink.href = validEdit;
        openDirectLink.hidden = false;
        newCopyBtn.hidden = false;
        reconcileBtn.hidden = true;
        primaryBtn.disabled = false;
        altBox.hidden = true;
        createDupBtn.hidden = !multiTeacherCapable;
        revokeDupBtn.hidden = !(multiTeacherCapable && activeReceipt?.teacherDuplicateUrl && !activeReceipt?.templateRevoked);
      } else if (next === 'checking') {
        openDirectLink.hidden = true;
        newCopyBtn.hidden = true;
        reconcileBtn.hidden = false;
        reconcileBtn.disabled = busy || !matches(activeReceipt);
        primaryBtn.disabled = true;
        altBox.hidden = true;
        createDupBtn.hidden = true;
        revokeDupBtn.hidden = true;
      } else if (next === 'creating') {
        openDirectLink.hidden = true;
        newCopyBtn.hidden = true;
        reconcileBtn.hidden = true;
        primaryBtn.disabled = true;
        altBox.hidden = true;
        createDupBtn.hidden = true;
        revokeDupBtn.hidden = true;
      } else if (next === 'ready') {
        openDirectLink.hidden = true;
        newCopyBtn.hidden = true;
        reconcileBtn.hidden = true;
        primaryBtn.disabled = busy || !reviewedOk || lockedByRunner;
        altBox.hidden = false;
        createDupBtn.hidden = true;
        revokeDupBtn.hidden = true;
      } else {
        openDirectLink.hidden = true;
        newCopyBtn.hidden = true;
        reconcileBtn.hidden = true;
        primaryBtn.disabled = busy || !setupAvailable || !reviewedOk;
        if(!setupAvailable)primaryBtn.textContent=currentActor()?'خدمة Microsoft غير مفعّلة في هذه البيئة':'سجّل دخولك كمعلم للربط';
        altBox.hidden = false;
        createDupBtn.hidden = true;
        revokeDupBtn.hidden = true;
      }
      if (message) announce(statusLive, message);
    }

    function restorePersistedState() {
      var actor = currentActor();
      if(actor)actor={...actor};
      if (!actor) return;
      var sig = currentRevisionSig = currentSig();
      var saved = readSessionJson(receiptKey());
      // An edit link in sessionStorage is not proof that this draft still belongs to the teacher.
      if (matches(saved)) {
        activeReceipt = {...saved,editUrl:null,status:'checking'};
        setState('checking','استعدنا رقم الطلب. تحقّق من مسودتك دون إرسال الأسئلة مرة أخرى.');
      }
      var savedStudent = studentBound()&&readSessionJson(studentKey);
      if (savedStudent && savedStudent.url && savedStudent.revision === sig) {
        studentInput.value = savedStudent.url;
        syncStudentUrl(false);
      }
    }

    async function probeConnection() {
      var generation=++epoch;
      var owner=currentActor();if(owner)owner={...owner};
      if(!owner){
        setupAvailable=false;
        setState('connect','سجّل الدخول بحساب المعلّم المصرّح له قبل إنشاء مسودة Microsoft. لم تُرسل أسئلة.');
        return;
      }
      var sig=currentSig();
      // Ignore both resolved and rejected results from an older check.
      // When the account changes, scrub any old link before returning.
      function staleProbe(){
        if (!root.isConnected || generation!==epoch || clearForeign()) return true;
        if (sig!==currentSig()) {
          setupAvailable=false;runnerProfile=null;
          setState('connect','تغيّرت المسودة. حدّث حالة الاتصال قبل الإرسال.');
          return true;
        }
        return false;
      }
      // The wizard can attach its container after mounting this controller.
      if(clearForeign())return;
      restorePersistedState();
      try {
        readySettled = false;
        if (ctx.capabilityEndpoint) {
          var cap = await ctx.api(ctx.capabilityEndpoint, null, { method: 'GET' });
          if (staleProbe()) return;
          if (cap?.ok && cap.data?.channels?.microsoftForms && cap.data.channels.microsoftForms.available === false) {
            setupAvailable = false; runnerProfile = null; multiTeacherCapable = false;
            setState('connect', cap.data.channels.microsoftForms.labelAr || 'خدمة إنشاء Microsoft Forms غير مفعّلة في هذه البيئة. لم تُرسل أي أسئلة.');
            return;
          }
        }
        var r = await ctx.api('/api/wisaa/teacher/cloud-quiz', { op: 'ready' });
        if (staleProbe()) return;
        if (!r?.ok || typeof r.data?.ready!=='boolean') throw Error('ready-unavailable');
        var ready = Boolean(r && r.ok && r.data && r.data.ready === true);
        runnerProfile = ready ? r.data.runnerProfile : null;
        multiTeacherCapable = Boolean(r && r.ok && r.data && r.data.multiTeacher === true);
        setupAvailable = Boolean(r && r.ok && r.data && r.data.setup === true);
        lockedByRunner = Boolean(r && r.ok && r.data && r.data.locked === true);
        if (!matches(activeReceipt) && multiTeacherCapable && typeof ctx.getSourceId === 'function') {
          var serverSourceId = ctx.getSourceId();
          if (/^[A-Za-z0-9_-]{32}$/.test(serverSourceId || '')) {
            var rec = await ctx.api('/api/wisaa/teacher/cloud-quiz', { op: 'receipt', teacherId: owner.teacherId, scopeId: owner.scopeId, sourceId: serverSourceId });
            if (!staleProbe() && rec?.ok && rec.data?.found && rec.data.status === 'ready') {
              var recoveredUrl = validateEditUrl(rec.data.editUrl);
              if (recoveredUrl) {
                activeReceipt = { status: 'open', created: true, autoOpened: false, editUrl: recoveredUrl, teacherDuplicateUrl: rec.data.teacherDuplicateUrl || null, templateRevoked: Boolean(rec.data.templateRevoked), sourceId: serverSourceId, owner: owner.teacherId, scopeId: owner.scopeId, revision: currentSig(), updatedAt: Date.now() };
                setState('open', 'استُعيدت المسودة المحفوظة من الخادم دون إعادة إنشاء — اضغط «فتح الاختبار».');
                return;
              }
            }
          }
        }
        if (matches(activeReceipt)) return;
        if (lockedByRunner) {
          setState('checking', 'يوجد طلب سابق يتطلب مراجعة مسودات Microsoft قبل أي محاولة جديدة.');
          return;
        }
        if (ready) {
          setState('ready', runnerProfile==='synthetic-choice-png-v1'
            ? 'تجربة ببيانات مصطنعة فقط. اختيار بإجابة واحدة، مع تحويل الصور محليًا إلى PNG. الحد ٧٠٠ ألف بايت للطلب كاملًا.'
            : 'الجلسة متصلة ومهيأة — اضغط «إنشاء اختبار في Microsoft Forms» لإنشاء مسودة خاصة مغلقة الردود.');
        } else if (setupAvailable) {
          setState('connect', 'اضغط «ربط حساب Microsoft» لإتمام الدخول الآمن ثم بدء الإنشاء مباشرة.');
        } else {
          setState('connect', 'خدمة إنشاء Microsoft Forms غير مفعّلة في هذه البيئة. لم تُرسل أي أسئلة؛ يمكنك استخدام اختبار وِساع الإلكتروني أو Google Forms أو Word/PDF.');
        }
      } catch (_) {
        if (staleProbe()) return;
        setupAvailable=false;runnerProfile=null;
        if (!matches(activeReceipt)) {
          setState('connect', 'تعذّر التحقق من اتصال Microsoft. اضغط «تحديث حالة الاتصال» للمحاولة مجددًا. لم تُرسل أي أسئلة.');
        }
      } finally {
        if (generation === epoch) readySettled = true;
      }
    }

    async function runReconcile() {
      if (busy || !matches(activeReceipt)) return;
      var actor = currentActor();
      if(actor)actor={...actor};
      if (!actor) return;
      var ticket = typeof ctx.captureDraftState === 'function' ? ctx.captureDraftState() : null;
      var isCurrent = function () {
        var a = currentActor();
        return root.isConnected && Boolean(a) && a.teacherId === actor.teacherId && a.scopeId === actor.scopeId &&
          (typeof ctx.questionReviewCurrent !== 'function' || ctx.questionReviewCurrent()) &&
          (typeof ctx.draftOperationCurrent !== 'function' || ctx.draftOperationCurrent(ticket));
      };
      busy = true;
      setState('checking', 'نتحقق من حالة الطلب في Microsoft دون إعادة إرسال الأسئلة…');
      try {
        var adapter = await loadAdapter(ctx.assetVersion);
        var svc = adapter.cloud23(ctx.api, actor.teacherId, actor.scopeId);
        let job;
        for(let attempt=0;attempt<4;attempt++){
          if(!isCurrent()||!matches(activeReceipt))return;
          job=await svc.reconcile(activeReceipt.sourceId, isCurrent, function (msg) {
            if (isCurrent()) announce(statusLive, msg);
          });
          if(!isCurrent()||!matches(activeReceipt))return;
          if(!['queued','running'].includes(job?.status)||attempt===3)break;
          announce(statusLive,'ما زال الاختبار قيد التجهيز. سنستعلم مجددًا دون إعادة إرسال الأسئلة.');
          await new Promise(resolve=>{openTimer=setTimeout(resolve,1800);});
        }
        if (!isCurrent()) return;
        if (job && job.status === 'ready') {
          var cleanUrl = validateEditUrl(job.editUrl);
          if (!cleanUrl) throw new Error('تعذّر التحقق من رابط التحرير المرجع.');
          activeReceipt = {
            status: 'open',
            editUrl: cleanUrl,
            sourceId: activeReceipt.sourceId,
            owner: actor.teacherId,
            scopeId: actor.scopeId,
            revision: signature(ticket),
            updatedAt: Date.now(),
          };
          writeSessionJson(receiptKey(), {...activeReceipt,editUrl:undefined});
          var opened = showEdit(cleanUrl);
          setState('open', opened ? 'تم التحقق وفتح الاختبار في Microsoft Forms.' : 'تم التحقق من المسودة. منع المتصفح الفتح التلقائي — اضغط «فتح الاختبار».');
        } else if (job && (job.status === 'queued' || job.status === 'running')) {
          setState('checking', 'نتحقق من حالة الطلب — ما زال الاختبار قيد التجهيز في Microsoft. أعد الضغط بعد لحظات.');
        } else {
          setState('checking', 'لم يكتمل الطلب أو حالته غير مؤكدة. افحص مسودات Microsoft قبل إنشاء نسخة جديدة.');
        }
      } catch (err) {
        if (isCurrent()) setState('checking', (err && /[ء-ي]/.test(err.message)) ? err.message : 'تعذّر التحقق من حالة الطلب الآن. حاول الاستعلام مجددًا دون إعادة إرسال.');
      } finally {
        busy = false;
        if (root.isConnected) setState(state);
      }
    }

    async function runConnectThenCreate() {
      var actor = currentActor();
      if(actor)actor={...actor};
      if (!actor) { announce(statusLive, 'سجّل دخول المعلم أولًا. لم تُرسل أي أسئلة.'); return; }
      var ticket = typeof ctx.captureDraftState === 'function' ? ctx.captureDraftState() : null;
      var isCurrent = function () {
        var a = currentActor();
        return root.isConnected && Boolean(a) && a.teacherId === actor.teacherId && a.scopeId === actor.scopeId &&
          (typeof ctx.questionReviewCurrent !== 'function' || ctx.questionReviewCurrent()) &&
          (typeof ctx.draftOperationCurrent !== 'function' || ctx.draftOperationCurrent(ticket));
      };
      busy = true;
      setState('connect', 'جارٍ فتح نافذة ربط حساب Microsoft الآمنة…');
      var tab = null;
      try {
        tab = pendingTab;pendingTab=null;
        if (!tab || tab.closed) throw new Error('اسمح بفتح نافذة تسجيل الدخول ثم اضغط «ربط حساب Microsoft» مجددًا.');
        tab.opener = null;
        var adapter = await loadAdapter(ctx.assetVersion);
        var svc = adapter.cloud23(ctx.api, actor.teacherId, actor.scopeId);
        var loginUrl = await svc.connect();
        if (!isCurrent()) return;
        tab.location.replace(loginUrl);
        announce(statusLive, 'أكمل تسجيل الدخول في نافذة Microsoft ثم عد إلى وِساع.');
        var deadline = Date.now() + 240000;
        var linked = false;
        while (isCurrent() && Date.now() < deadline) {
          await new Promise(function (r) { openTimer = setTimeout(r, 3000); });
          if (!isCurrent()) return;

          var p = await svc.probe();
          if (!isCurrent())return;
          if (p && p.ready===true&&!p.locked) { runnerProfile=p.runnerProfile; linked = true; break; }
          if (tab.closed) break;
        }
        if (!linked) throw new Error('لم يكتمل ربط حساب Microsoft. لم تُرسل أي أسئلة.');
        busy = false;
        setState('ready', 'تم ربط حساب Microsoft. جارٍ نقل الأسئلة والصور…');
        // Preserve the already-authorized browser tab for runCreate() so showEdit()
        // opens the created draft directly on mobile without triggering popup blockers!
        if (tab && !tab.closed) { pendingTab = tab; tab = null; }
        await runCreate();
      } catch (err) {
        if (tab && !tab.closed) tab.close();
        busy = false;
        if (isCurrent()) setState('connect', userMessage(err));
      }finally{
        busy=false;
        if(tab&&!tab.closed)tab.close();
      }
    }

    async function runCreate() {
      if (busy) return;
      if (!updateReviewBanner()) return;
      var actor = currentActor();
      if(actor)actor={...actor};
      if (!actor) { announce(statusLive, 'سجّل دخول المعلم أولًا. لم تُرسل أي أسئلة.'); return; }
      var ticket = typeof ctx.captureDraftState === 'function' ? ctx.captureDraftState() : null;
      currentRevisionSig = signature(ticket);
      if(!currentRevisionSig)throw Error("احفظ المسودة أولًا لربط الطلب بنسختها.");
      var isCurrent = function () {
        var a = currentActor();
        return root.isConnected && Boolean(a) && a.teacherId === actor.teacherId && a.scopeId === actor.scopeId &&
          (typeof ctx.questionReviewCurrent !== 'function' || ctx.questionReviewCurrent()) &&
          (typeof ctx.draftOperationCurrent !== 'function' || ctx.draftOperationCurrent(ticket));
      };

      busy = true;
      setState('creating', 'جارٍ نقل الأسئلة والصور — فحص الأسئلة والصور والمفاتيح والدرجات…');
      var preparedSourceId = '';
      try {
        var input = await ctx.getDraftInput();
        if (!isCurrent()) return;
        var adapter = await loadAdapter(ctx.assetVersion);
        var draft = await adapter.prepareMs25(Object.assign({}, input, {
          teacherTools35: true,
          runnerProfile: runnerProfile,
          reviewed: true,
        }));
        if (!isCurrent()) return;
        draft.createTemplate = false; // Outcome 1 strictly forbids auto template creation
        preparedSourceId = adapter.ms25SourceId ? adapter.ms25SourceId(draft) : '';
        var svc = adapter.cloud23(ctx.api, actor.teacherId, actor.scopeId);
        if(!/^[A-Za-z0-9_-]{32}$/.test(preparedSourceId))throw Error('تعذّر حفظ معرّف المسودة. لم تُرسل الأسئلة.');
        // Write intent before the only POST. Keep only a scoped id and never the question key.
        activeReceipt={status:'checking',sourceId:preparedSourceId,owner:actor.teacherId,scopeId:actor.scopeId,revision:currentRevisionSig,updatedAt:Date.now()};
        writeSessionJson(receiptKey(),activeReceipt);
        if(!matches(readSessionJson(receiptKey()))){activeReceipt=null;throw Error('اسمح بحفظ إيصال الطلب في هذا المتصفح. لم تُرسل الأسئلة.');}
        var remote = await svc.remote(draft, isCurrent, function (msg) {
          if (isCurrent()) announce(statusLive, msg);
        });
        if (!isCurrent()) return;
        var started = Date.now();
        while (isCurrent()) {
          var job = await remote.status();
          if (!isCurrent()) return;
          if (job.status === 'ready') {
            var cleanUrl = validateEditUrl(job.editUrl);
            if (!cleanUrl) throw new Error('تعذّر التحقق من رابط المسودة المرجع.');
            var opened = showEdit(cleanUrl);
            activeReceipt = {
              status: 'open',
              created: true,
              editUrl: cleanUrl,
              teacherDuplicateUrl: job.teacherDuplicateUrl || null,
              studentResponseUrl: job.studentResponseUrl || null,
              sourceId: preparedSourceId || remote.id,
              owner: actor.teacherId,
              scopeId: actor.scopeId,
              revision: currentRevisionSig,
              questionCount: draft.questions.length,
              totalPoints: draft.totalPoints,
              autoOpened: opened,
              updatedAt: Date.now(),
            };
            writeSessionJson(receiptKey(), {...activeReceipt,editUrl:undefined});
            busy = false;
            setState('open', opened
              ? ('تم إنشاء الاختبار والتحقق من ' + draft.questions.length + ' أسئلة و' + draft.totalPoints + ' درجات وفتحه في حسابك.')
              : ('تم إنشاء الاختبار والتحقق من ' + draft.questions.length + ' أسئلة. منع المتصفح الفتح التلقائي — اضغط «فتح الاختبار».'));
            return;
          }
          if (job.status === 'failed') {
            throw new Error('لم يكتمل إنشاء الاختبار في Microsoft. افحص مسوداتك قبل المحاولة مجددًا.');
          }
          if (Date.now() - started > 1200000) {
            activeReceipt = {
              status: 'checking',
              sourceId: preparedSourceId || remote.id,
              owner: actor.teacherId,
              scopeId: actor.scopeId,
              revision: currentRevisionSig,
              updatedAt: Date.now(),
            };
            writeSessionJson(receiptKey(), {...activeReceipt,editUrl:undefined});
            busy = false;
            setState('checking', 'نتحقق من حالة الطلب — انتهت مهلة الانتظار دون فقد الطلب. اضغط «نتحقق من حالة الطلب» للاستعلام دون تكرار.');
            return;
          }
          var prog = job?.progress;
          announce(statusLive, prog && prog.totalQuestions ? ('جارٍ نقل الأسئلة والصور (' + (prog.completedQuestions || 0) + '/' + prog.totalQuestions + ' أسئلة' + (prog.totalImages ? (' · ' + (prog.completedImages || 0) + '/' + prog.totalImages + ' صور') : '') + ')…') : 'جارٍ نقل الأسئلة والصور…');
          await new Promise(function (r) { openTimer = setTimeout(r, 1800); });
        }
      } catch (err) {
        busy = false;
        if (!isCurrent()) return;
        if(matches(activeReceipt)){
          if(!remote && ([400,403,413,422].includes(err?.status)||err?.rejectedBeforeWrite===true)){
            writeSessionJson(receiptKey(),null);activeReceipt=null;
          }else{
            setState('checking','حُفظ رقم الطلب. تحقّق من حالته دون إرسال جديد. '+userMessage(err));
            return;
          }
        }
        setState('ready',userMessage(err));
      }finally{
        busy=false;
      }
    }

    const firstActor=currentActor();
    const boundTeacher=firstActor?.teacherId,boundScope=firstActor?.scopeId;
    function stillBound(){
      const a=currentActor();
      return a?.teacherId===boundTeacher&&a?.scopeId===boundScope&&(!activeReceipt||matches(activeReceipt));
    }
    function clearForeign(){
      if(studentInput.value&&!studentBound())resetStudent(true);
      if(stillBound())return false;
      epoch++;closePending();setupAvailable=false;lockedByRunner=false;runnerProfile=null;activeReceipt=null;
      resetStudent(true);
      openDirectLink.removeAttribute('href');openDirectLink.hidden=true;
      setState('connect','تغيّر الحساب أو المدرسة أو نسخة الاختبار. افتح مسودتك في النطاق الحالي وراجعها قبل الإرسال.');
      return true;
    }
    function guardLink(event){
      if(!root.isConnected||clearForeign()||!matches(activeReceipt)||!updateReviewBanner()||state!=='open'||
         validateEditUrl(activeReceipt.editUrl)!==openDirectLink.href){
        event.preventDefault();openDirectLink.removeAttribute('href');openDirectLink.hidden=true;
      }
    }
    for(const ev of ['pointerdown','click','auxclick','contextmenu','focus'])openDirectLink.addEventListener(ev,guardLink);
    for(const ev of ['pointerdown','click','auxclick','contextmenu','focus']){
      openStudentLink.addEventListener(ev,function(event){
        if(!root.isConnected||!readyStudent()||openStudentLink.hidden||parseStudent().url!==openStudentLink.href){
          event.preventDefault();resetStudent(true);
        }
      });
    }
    root.addEventListener('focusin',clearForeign);
    root.addEventListener('pointerenter',clearForeign);
    async function activate(){
      if(!root.isConnected||clearForeign()||busy||inLaunch)return;
      if(!currentActor()||!updateReviewBanner()){
        if(!currentActor())setState('connect','يلزم حساب معلّم مفعّل لإنشاء مسودة Microsoft. لم تُرسل الأسئلة.');
        return;
      }
      if(matches(activeReceipt)&&state==='open'&&validateEditUrl(activeReceipt.editUrl)){
        reserve();if(!showEdit(activeReceipt.editUrl))announce(statusLive,'اضغط رابط فتح الاختبار لمتابعة المسودة نفسها.');return;
      }
      if(!matches(activeReceipt)&&readySettled&&state==='connect'&&!setupAvailable){
        announce(statusLive,'خدمة إنشاء Microsoft Forms غير مفعّلة في هذه البيئة. لم تُرسل أي أسئلة.');
        return;
      }
      var actor={...currentActor()}, sig=currentSig(),ticket=ctx.captureDraftState?.();
      inLaunch=true;
      reserve(); // Only the original tap can reliably reserve a tab on a phone.
      try {
        if(readyCheck)await readyCheck;
        if(!root.isConnected || sig!==currentSig() || actor.teacherId!==currentActor()?.teacherId ||
           actor.scopeId!==currentActor()?.scopeId || (ctx.draftOperationCurrent&&!ctx.draftOperationCurrent(ticket)) || !updateReviewBanner()){
          if(root.isConnected)setState('connect','تغيّر الحساب أو النموذج. راجع المسودة من جديد.');
          return;
        }
        if(matches(activeReceipt)){await runReconcile();return;}
        if(lockedByRunner)return;
        if(state==='connect' && setupAvailable)await runConnectThenCreate();
        else if(state==='ready')await runCreate();
      }catch(err){
        if(root.isConnected)setState(matches(activeReceipt)?'checking':'connect',userMessage(err));
      }finally{
        closePending();inLaunch=false;busy=false;
        if(root.isConnected&&(sig!==currentSig()||actor.teacherId!==currentActor()?.teacherId||actor.scopeId!==currentActor()?.scopeId)){
          activeReceipt=null;setupAvailable=false;setState('connect','تغيّر الحساب أو المسودة. حدّث الاتصال قبل الإرسال.');
        }
      }
    }
    primaryBtn.activate=activate;
    primaryBtn.addEventListener('click',activate);
    reconcileBtn.addEventListener('click',activate);
    // Re-submitting an unchanged paper must not create a second remote draft.
    newCopyBtn.textContent='الرجوع لتعديل الأسئلة';
    newCopyBtn.addEventListener('click',function(){if(!busy&&ctx.onEdit)ctx.onEdit();});
    var retry=el('button',{type:'button',class:'cw-link',id:'cw-ms-check-connection'},'تحديث حالة الاتصال');
    retry.addEventListener('click',function(){
      if(!clearForeign()&&!busy&&!inLaunch){setupAvailable=false;setState('connect','نتحقق من الاتصال…'); readyCheck=probeConnection();}
    });
    statusLive.after(retry);
    readyCheck=probeConnection();
    return {
      root:root,getState:function(){return state;},getReceipt:function(){return activeReceipt?Object.assign({},activeReceipt):null;},refresh:probeConnection,
      destroy:function(){epoch++;closePending();if(openTimer)clearTimeout(openTimer);root.remove();}
    };
  }

  // Progressive enhancer for existing wizard markup without breaking check-cloud-intent.mjs
  // Unifies Step 2 & Step 3 into ONE honest 1-tap mobile Microsoft Forms / Google Forms / Wisaa E-Exam UX
  // and eliminates contradictory legacy 2-device / pairing-code / helper-tool prompts (Blind Card A #24).
  function enhance(root) {
    var scope = root || document;
    if (!scope || !scope.querySelectorAll) return;
    var allowLegacyPair = false;
    try { allowLegacyPair = Boolean(global.__wisaaAllowLegacyPair || (global.localStorage && global.localStorage.getItem('wisaa_dev_pair') === '1')); } catch (_) {}

    // Upgrade cloud button labels to Section 06 canonical wording
    var reviewCloud = scope.querySelector('#cw-review-cloud');
    if (reviewCloud && !reviewCloud.dataset.v06Enhanced && !reviewCloud.textContent) {
      reviewCloud.dataset.v06Enhanced = '1';
      reviewCloud.textContent = STATES.READY;
    }
    var msCloud = scope.querySelector('#cw-ms-cloud');
    if (msCloud && !msCloud.dataset.v06Enhanced) {
      msCloud.dataset.v06Enhanced = '1';
      var titleEl = msCloud.querySelector('.cw-opt-title');
      if (titleEl) titleEl.textContent = STATES.READY;
    }
    var shortcut = scope.querySelector('#cw-ms-shortcut');
    if (shortcut && !shortcut.dataset.v06Enhanced) {
      shortcut.dataset.v06Enhanced = '1';
      var sub = shortcut.querySelector('span');
      if (sub && /بجهاز مرتبط/.test(sub.textContent || '')) sub.textContent = 'مسودة خاصة';
    }

    if (!allowLegacyPair) {
      // 1. Hide ALL legacy 2-device / pairing-code panels (.cw-ms-pair) on Step 2 and Step 3
      scope.querySelectorAll('.cw-ms-pair').forEach(function (det) {
        if (det.dataset.v06Hidden) return;
        det.dataset.v06Hidden = '1';
        det.hidden = true;
      });

      // 2. Hide legacy "بدائل متقدمة للجهاز المرتبط" / "خيارات أخرى للجهاز المرتبط" accordions
      scope.querySelectorAll('details.cw-saudi-more').forEach(function (det) {
        if (det.dataset.v06Hidden) return;
        var sum = det.querySelector('summary');
        if (sum && /(?:ا|ل)لجهاز المرتبط|أداة المعلّم|رمز الربط/.test(sum.textContent || '')) {
          det.dataset.v06Hidden = '1';
          det.hidden = true;
        }
      });

      // 3. Unify Step 2 (.cw-ms-quick) so a phone-only teacher NEVER sees contradictory
      //    "عبر الجهاز المرتبط" / "أداة وِساع المرتبطة" / "HTTPS على الجهازين" messages!
      scope.querySelectorAll('.cw-ms-quick').forEach(function (sec) {
        if (sec.dataset.v06Unified) return;
        sec.dataset.v06Unified = '1';
        sec.querySelectorAll('.cw-opt-sub').forEach(function (subEl) {
          if (/أداة وِساع المرتبطة|أداة مرتبطة|أداة المعلّم المرتبطة|متصفح الهاتف وحده لا يكفي/.test(subEl.textContent || '')) {
            subEl.textContent = 'تُجهَّز قنوات الإخراج الإلكتروني مباشرة في الخطوة التالية من الجوال (Microsoft Forms عند تفعيله، أو Google Forms، أو اختبار وِساع الإلكتروني — دون أداة أو كمبيوتر آخر).';
          }
        });
        sec.querySelectorAll('button').forEach(function (b) {
          if (/عبر الجهاز المرتبط/.test(b.textContent || '')) {
            b.textContent = 'المتابعة إلى خطوة الإخراج (Forms واختبار وِساع)';
            if (!b.dataset.v06Redirected) {
              b.dataset.v06Redirected = '1';
              b.addEventListener('click', function (ev) {
                var target = scope.querySelector('#cw-review-cloud') || scope.querySelector('#cw-ms-primary') || scope.querySelector('[data-phase="3"], #cw-step-3, .cw-phase-next');
                if (target && target !== b) {
                  ev.preventDefault();
                  ev.stopImmediatePropagation();
                  if (typeof target.click === 'function') target.click();
                  else if (typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'start' });
                }
              }, true);
            }
          }
        });
      });

      // 4. Hide legacy Step 3 PC-helper / .gs code-paste buttons inside manual export accordions
      ['#cw-ms-go', '#cw-x-ms-direct', '#cw-x-google'].forEach(function (sel) {
        var btn = scope.querySelector(sel);
        if (btn && !btn.dataset.v06Hidden && /الجهاز المرتبط|أداة وساع|كود خاص|Apps Script/.test(btn.textContent || '')) {
          btn.dataset.v06Hidden = '1';
          btn.hidden = true;
        }
      });
    }

    // Hide any leftover external ChatGPT prompt accordion
    var extPrompt = scope.querySelector('#cw-ext-prompt');
    if (extPrompt && /ChatGPT/i.test(extPrompt.textContent || '')) {
      extPrompt.hidden = true;
    }

    // H05/M03: Enforce >= 44px touch targets on Stage 3 Forms card checkbox labels & summaries
    // (including "راجعت أوصاف الصور..." and Google consent checkboxes).
    scope.querySelectorAll('label.cw-ms-check, .cw-ms24 label, .cw-ms-tools > summary').forEach(function (node) {
      if (!node || !node.style || node.dataset?.v06Touch44) return;
      if (node.dataset) node.dataset.v06Touch44 = '1';
      node.style.minHeight = '44px';
      node.style.boxSizing = 'border-box';
      node.style.cursor = 'pointer';
      if (String(node.tagName || node.tag || '').toUpperCase() === 'LABEL') {
        node.style.display = 'flex';
        node.style.alignItems = 'center';
        if (!node.style.gap) node.style.gap = '10px';
        if (!node.style.paddingTop) node.style.paddingTop = '8px';
        if (!node.style.paddingBottom) node.style.paddingBottom = '8px';
      } else {
        if (!node.style.paddingTop) node.style.paddingTop = '10px';
        if (!node.style.paddingBottom) node.style.paddingBottom = '10px';
      }
    });
  }

  if (typeof document !== 'undefined' && typeof MutationObserver === 'function') {
    var scheduled = false;
    var kick = function () {
      if (scheduled) return;
      scheduled = true;
      setTimeout(function () {
        scheduled = false;
        var root = document.getElementById('cw-stage') || document;
        enhance(root);
      }, 0);
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', kick, { once: true });
    } else {
      kick();
    }
    var obs = new MutationObserver(kick);
    var startObs = function () {
      var target = document.getElementById('cw-stage') || document.body;
      if (target) obs.observe(target, { childList: true, subtree: target === document.body });
    };
    if (document.body) startObs();
    else document.addEventListener('DOMContentLoaded', startObs, { once: true });
  }

  global.WisaaFormsUI = Object.freeze({
    STATES: STATES,
    mount: mount,
    enhance: enhance,
    validateEditUrl: validateEditUrl,
    validateStudentResponseUrl: validateStudentResponseUrl,
  });
})(typeof window !== 'undefined' ? window : globalThis);
