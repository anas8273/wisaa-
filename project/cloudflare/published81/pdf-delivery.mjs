// Inserted into the pinned export engine, alongside its expiry and session helpers.
export function discardDelivery(record) {
  if (record.closed) return;
  record.closed = true;
  clearTimeout(record.expiry);
  clearInterval(record.watch);
  // Every invalidation path (new document, account change, dismissal or expiry)
  // must release native-download handlers and their captured PDF bytes.
  try { record.cleanup?.(); } catch {}
  for (const url of record.urls) URL.revokeObjectURL(url);
  record.notice.remove();
  deliveries.delete(record);
}

export async function delivery(bytes, options, item, status) {
  const filename = safeName(options.filename || options.title);
  const reviewFile = Boolean(document.querySelector('meta[name="nafs-review-scope"]'));
  if (reviewFile && bytes.byteLength > 24 * 1024 * 1024) {
    throw Error('حجم ملف PDF يتجاوز حد التنزيل (٢٤ ميجابايت). قلّل عدد الأسئلة أو نطاق التقرير ثم أعد المحاولة.');
  }
  const file = new Blob([bytes], {type: 'application/pdf'});
  // Native delivery submits this Blob directly; it needs no extra Blob URL.
  const url = reviewFile ? null : URL.createObjectURL(file);
  const record = {urls: url ? [url] : [], options, notice: status, generation, closed: false};
  deliveries.add(record);
  const result = {pages:item.pages.length,filename,bytes:bytes.byteLength,version:VERSION};
  const reportState = (state, message = '') => {
    // Delivery status is distinct from drawing pages and from receipt by the
    // operating system. Optional UI listeners must not interrupt either flow.
    try { options.onDeliveryState?.({state,pages:result.pages,message}); } catch {}
  };

  const current = () => !record.closed && record.generation === generation && alive(options);
  const style = 'display:inline-flex;align-items:center;min-height:44px;background:none;border:0;color:white;text-decoration:underline;padding:8px;margin-inline:4px;font:inherit;cursor:pointer';
  const format = new Intl.NumberFormat('ar-SA', {maximumFractionDigits: 1});
  const useMegabytes = result.bytes >= 1024 * 1024;
  const useKilobytes = !useMegabytes && result.bytes >= 1024;
  const size = useMegabytes ? result.bytes / (1024 * 1024) : useKilobytes ? result.bytes / 1024 : result.bytes;
  const sizeUnit = useMegabytes ? 'ميجابايت' : useKilobytes ? 'كيلوبايت' : 'بايت';
  const details = document.createElement('small');
  details.className = 'nafs-pdf-file-details';
  details.style.cssText = 'display:block;margin:4px 0;line-height:1.65';
  const name = document.createElement('bdi');
  name.textContent = result.filename;
  name.style.cssText = 'display:block;overflow-wrap:anywhere';
  details.append(name, document.createTextNode(`حجم الورق A4 · الصفحات ${format.format(result.pages)} · ${format.format(size)} ${sizeUnit}`));
  function control(tag, label) {
    const el = document.createElement(tag);
    if (tag === 'button') el.type = 'button';
    el.textContent = label;
    el.style.cssText = style;
    return el;
  }
  function guardLink(event) {
    if (!current()) {
      event.preventDefault();
      discardDelivery(record);
    }
  }
  const initiateDownload = () => {
    if (!current()) return;
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
  };
  async function permitted() {
    if (current() && await authorize(options) && current()) return true;
    discardDelivery(record);
    return false;
  }
  const protectedFile = Boolean(options.authorize);
  const canPreview = !(typeof options?.appendPages === 'function' && !options?.html?.trim());
  if (reviewFile) {
    let automaticDownloadRequested = false;
    const download = control('button', 'تنزيل الملف');
    download.type = 'submit';
    const view = canPreview ? control('button', 'معاينة الصفحات') : null;
    const retry = control('button', 'إعادة المحاولة');
    const close = control('button', 'إغلاق');
    const source = control('a', 'فتح صفحة المصدر في تبويب مستقل');
    source.href = window.location.href;
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    const extra = window.self !== window.top && window.location.protocol === 'https:' ? [source] : [];
    if (view) view.onclick = async () => {
      if (view.disabled) return;
      view.disabled = true;
      try { if (await permitted()) await preview(options); }
      catch (error) { options.onError?.(error.message); }
      finally { view.disabled = false; if (!current()) close.onclick(); }
    };
    let contextRequest;
    record.cleanup = () => {
      window.removeEventListener('pagehide', close.onclick);
      contextRequest?.abort();
    };
    close.onclick = () => discardDelivery(record);
    window.addEventListener('pagehide', close.onclick);
    async function prepareDownload() {
      if (!current()) return false;
      retry.disabled = true;
      status.replaceChildren(document.createTextNode('جارٍ تجهيز تنزيل PDF…'),...extra,close);
      reportState('preparing');
      let contextTimer, timedOut = false;
      try {
        if (!await permitted()) return false;
        contextRequest = new AbortController();
        contextTimer = setTimeout(() => { timedOut = true; contextRequest?.abort(); },10000);
        const contextResponse = await window.fetch('/review-context',{cache:'no-store',signal:contextRequest.signal});
        if (!contextResponse.ok) throw Error('تعذّر التحقق من الحساب. أعد المحاولة.');
        const context = await contextResponse.json();
        if (context.scope !== document.querySelector('meta[name="nafs-review-scope"]')?.content || !context.csrf) throw Error('تغيّر حساب الدخول. حدّث الصفحة ثم أعد المحاولة.');
        if (!await permitted()) return false;
        const form = document.createElement('form');
        form.action = '/api/review/pdf';
        form.method = 'POST';
        form.enctype = 'multipart/form-data';
        // The HTTP attachment stays in the authenticated frame's browsing
        // context. Opening a new tab can change its authentication cookies.
        form.target = '_self';
        form.style.display = 'inline';
        for (const [name,value] of Object.entries({csrf:context.csrf,scope:context.scope,mode:context.reviewMode || 'reviewer'})) {
          const input = document.createElement('input');
          input.type = 'hidden'; input.name = name; input.value = value;
          form.append(input);
        }
        if (typeof window.FormDataEvent === 'function') {
          form.addEventListener('formdata',event=>event.formData.append('pdf',file,filename));
        } else if (typeof window.DataTransfer === 'function' && typeof window.File === 'function') {
          const input = document.createElement('input');
          input.type = 'file'; input.name = 'pdf'; input.hidden = true;
          const transfer = new window.DataTransfer();
          transfer.items.add(new window.File([file],filename,{type:'application/pdf'}));
          input.files = transfer.files;
          if (input.files?.length !== 1) throw Error('افتح صفحة المصدر في متصفحك لتنزيل الملف.');
          form.append(input);
        } else {
          throw Error('افتح صفحة المصدر في متصفحك لتنزيل الملف.');
        }
        // Native form submission preserves the user's tap; session and mode
        // are checked again by the server before returning any PDF bytes.
        form.onsubmit = event => {
          if (!current()) { event.preventDefault(); close.onclick(); }
        };
        form.append(download);
        status.replaceChildren(document.createTextNode('ملف PDF جاهز. اضغط لتنزيله. يمرّ الملف عبر اتصال حسابك الآمن دون حفظ نسخة على الخادم.'),details,form,...(view?[view]:[]),...extra,close);
        reportState('ready');
        // Only callers explicitly requesting a one-action download use this.
        // Keep the native form, its server-side session checks and the visible
        // button: some browsers can still require a fresh tap after rendering.
        if (options.autoDownload === true && !automaticDownloadRequested && current() && typeof form.requestSubmit === 'function') {
          automaticDownloadRequested = true;
          try {
            form.requestSubmit();
            if (current()) reportState('download-requested');
          } catch {
            reportState('ready', 'الملف جاهز. استخدم زر تنزيل الملف لإكمال الطلب.');
          }
        }
        return true;
      } catch (error) {
        const message = timedOut ? 'لم يكتمل التحقق من الحساب خلال المهلة. تحقق من الاتصال ثم أعد المحاولة.' : error.message;
        if (current()) {
          status.replaceChildren(document.createTextNode(message),retry,...(view?[view]:[]),...extra,close);
          reportState('error', message);
          return {error:message};
        }
        return false;
      } finally {
        clearTimeout(contextTimer);
        contextRequest = null;
        retry.disabled = false;
        if (!current()) close.onclick();
      }
    }
    retry.onclick = prepareDownload;
    record.expiry = setTimeout(() => close.onclick(),300000);
    record.watch = setInterval(() => { if (!current()) close.onclick(); },750);
    // Do not report readiness to the export caller while account verification
    // is still pending. Failure leaves its retry controls and original draft.
    const prepared = await prepareDownload();
    return prepared === true ? result : prepared || null;
  }
  const download = control(protectedFile ? 'button' : 'a', 'تنزيل الملف');
  const view = control(protectedFile ? 'button' : 'a', protectedFile ? 'معاينة الصفحات' : 'فتح الملف');
  if (protectedFile) {
    download.onclick = async () => {
      if (!current() || download.disabled) return;
      download.disabled = true;
      updateDeliveryNotice('ملف PDF جاهز.');
      reportState('ready');
      try {
        // Acquire the OS handle during the tap. No bytes are written until
        // the picker closes and we recheck the current teacher/session.
        if (typeof window.showSaveFilePicker === 'function' && window.self === window.top) {
          const handle = await window.showSaveFilePicker({
            suggestedName: filename,
            types: [{description: 'PDF', accept: {'application/pdf': ['.pdf']}}],
          });
          if (!await permitted()) return;
          const writer = await handle.createWritable();
          try {
            if (!current()) { await writer.abort(); return; }
            await writer.write(file);
            if (!current()) { await writer.abort(); return; }
            await writer.close();
          } catch (error) {
            try { await writer.abort(); } catch {}
            throw error;
          }
        } else if (await permitted()) {
          initiateDownload();
        }
      } catch (error) {
        if (error.name !== 'AbortError' && current()) {
          const message = 'تعذّر إكمال تنزيل ملف PDF. أعد المحاولة، أو افتح «معاينة الصفحات» للطباعة.';
          updateDeliveryNotice(message);
          reportState('error', message);
          try { options.onError?.(message); } catch {}
        }
      } finally { download.disabled = false; }
    };
    view.onclick = async () => {
      if (view.disabled) return;
      view.disabled = true;
      try {
        // A foreground tab hides the review page and interrupts its session
        // check on mobile. The existing exact-page viewer stays in this tab.
        if (await permitted()) await preview(options);
      } catch (error) { options.onError?.(error.message); }
      finally { view.disabled = false; }
    };
  } else {
    download.href = url;
    download.download = filename;
    download.onclick = guardLink;
    view.href = url;
    view.target = '_blank';
    view.rel = 'noopener noreferrer';
    view.onclick = guardLink;
  }
  const close = control('button', 'إغلاق');
  close.onclick = () => discardDelivery(record);
  const controls = [document.createTextNode('ملف PDF جاهز.'), details, download, view];
  function updateDeliveryNotice(message) {
    // Keep the same actionable controls even when the caller has no error UI.
    controls[0] = document.createTextNode(message);
    status.replaceChildren(...controls, close);
  }
  if (window.self !== window.top && window.location.protocol === 'https:') {
    const page = control('a', 'فتح صفحة المصدر في تبويب مستقل');
    page.href = window.location.href;
    page.target = '_blank';
    page.rel = 'noopener noreferrer';
    controls.push(page);
  }
  status.replaceChildren(...controls, close);
  record.expiry = setTimeout(() => discardDelivery(record), 300000);
  record.watch = setInterval(() => { if (!current()) discardDelivery(record); }, 750);
  initiateDownload();
  reportState('ready');
  if (options.autoDownload === true && current()) reportState('download-requested');
  return result;
}
