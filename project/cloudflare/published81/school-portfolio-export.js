// Use the same local PDF renderer as the student sheet and teacher reports.
// This downloads a PDF; opening the browser print dialog is a separate action.
(() => {
  'use strict';
  const MAX_CLIENT_PDF_PAGES = 120;
  function countPortfolioPages(html) {
    if (typeof DOMParser === 'function') {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const bookPages = Number(doc.querySelector('.np-book.np-paginated')?.dataset?.pages);
      if (Number.isSafeInteger(bookPages) && bookPages > 0) return bookPages;
      const leafCount = doc.querySelectorAll('.np-page').length;
      if (leafCount > 0) return leafCount;
    }
    const attr = /\bdata-pages\s*=\s*["'](\d+)["']/i.exec(html);
    if (attr) {
      const parsed = Number(attr[1]);
      if (Number.isSafeInteger(parsed) && parsed > 0) return parsed;
    }
    return (html.match(/\bclass\s*=\s*["'][^"']*\bnp-page\b/gi) || []).length;
  }
  async function normalizeImages(html,current){
    if(!/\bsrc\s*=\s*["']data:image\/(?:webp|svg\+xml)/i.test(html))return html;
    const doc=new DOMParser().parseFromString(html,'text/html'),cache=new Map();
    async function png(source){
      if(cache.has(source))return cache.get(source);
      const pending=new Promise((resolve,reject)=>{
        const image=new Image();let timer,watch,settled=false;
        function finish(error,value){
          if(settled)return;settled=true;clearTimeout(timer);clearInterval(watch);
          image.onload=image.onerror=null;
          if(error)reject(error);else resolve(value);
        }
        timer=setTimeout(()=>finish(Error('تعذّر تجهيز صورة القالب خلال المهلة. أعد المحاولة.')),20000);
        watch=setInterval(()=>{if(!current())finish(Error('تغيّر الملف أثناء تجهيز صور القالب.'));},200);
        image.onerror=()=>finish(Error('تعذّر تحميل صورة القالب.'));
        image.onload=()=>{
          let canvas;
          try{
            if(!current())throw Error('تغيّر الملف أثناء تجهيز صور القالب.');
            if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>16777216)
              throw Error('صورة القالب أكبر من المساحة المتاحة.');
            canvas=document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
            const context=canvas.getContext('2d');if(!context)throw Error('تعذّر تجهيز صورة القالب.');
            context.drawImage(image,0,0);
            const value=canvas.toDataURL('image/png');
            if(!/^data:image\/png;base64,/.test(value))throw Error('تعذّر تحويل صورة القالب إلى صيغة PDF.');
            if(value.length>4194304)throw Error('صورة القالب تتجاوز حد أداة PDF.');
            finish(null,value);
          }catch(error){finish(error);}finally{if(canvas)canvas.width=canvas.height=1;}
        };
        if(!current()){finish(Error('تغيّر الملف أثناء تجهيز صور القالب.'));return;}
        image.src=source;
      });
      cache.set(source,pending);return pending;
    }
    for(const image of doc.images){
      const source=image.getAttribute('src')||'';
      if(/^data:image\/(?:webp|svg\+xml)[;,]/i.test(source))image.src=await png(source);
      if(!current())return null;
    }
    return doc.body.innerHTML;
  }
  async function download({html,title,schoolName,paginated=false,current,authorize,onProgress,onDeliveryState,nativeDocument,nativeRender}) {
    if (typeof html !== 'string' || !html.trim()) throw Error('لا يوجد ملف مدرسي جاهز للتنزيل.');
    if (typeof current !== 'function' || typeof authorize !== 'function') throw Error('تعذّر التحقق من حالة الملف والحساب.');
    if (!current()) return null;
    if(nativeDocument&&typeof nativeRender==='function'){
      if(await authorize()!==true||!current())return null;
      const book=nativeDocument.querySelector('.np-book.np-paginated'),pages=Number(book?.dataset.pages);
      const css=nativeDocument.getElementById('np-offline-style')?.content?.textContent;
      if(!book||!Number.isSafeInteger(pages)||pages<1||pages>600||!css||/<\/style/i.test(css))throw Error('تعذّر تجهيز صفحات الطباعة المباشرة.');
      const detached=document.implementation.createHTMLDocument(title);
      detached.documentElement.lang='ar';detached.documentElement.dir='rtl';
      const meta=detached.createElement('meta');meta.setAttribute('charset','utf-8');detached.head.prepend(meta);
      const style=detached.createElement('style');style.textContent=css;detached.head.append(style);
      detached.body.append(detached.importNode(book,true));
      const controller=new AbortController();
      const timeout=setTimeout(()=>controller.abort(),120000),watch=setInterval(()=>{if(!current())controller.abort();},200);
      let response;
      try{
        onProgress?.({completed:0,total:0});
        response=await nativeRender({data:{html:'<!doctype html>'+detached.documentElement.outerHTML,pages},signal:controller.signal});
        if(!current()){await response.body?.cancel();return null;}
        if(response.headers.get('Content-Type')?.split(';')[0]!=='application/pdf'||Number(response.headers.get('X-Nafes-Pdf-Pages'))!==pages)throw Error('لم يكتمل تجهيز PDF بالطباعة المباشرة.');
        const bytes=new Uint8Array(await response.arrayBuffer());
        if(bytes.length>24*1024*1024||new TextDecoder().decode(bytes.subarray(0,5))!=='%PDF-')throw Error('تعذّر التحقق من ملف PDF.');
        if(!current()||await authorize()!==true||!current())return null;
        const filename=('ملف-نافس-المدرسي-'+(schoolName||'المدرسة')).replace(/[\\/:*?"<>|]/g,'-')+'.pdf';
        const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
        const link=document.createElement('a');link.href=url;link.download=filename;link.hidden=true;document.body.append(link);link.click();link.remove();
        setTimeout(()=>URL.revokeObjectURL(url),60000);
        onDeliveryState?.({state:'download-requested',pages});
        return {pages,bytes:bytes.length,filename,engine:'chromium-print'};
      }catch(error){
        if(!current())return null;
        if(controller.signal.aborted)throw Error('انتهت مهلة تجهيز PDF. أعد المحاولة.');
        throw error;
      }finally{clearTimeout(timeout);clearInterval(watch);}
    }
    if (typeof window.NafsExport?.pdf !== 'function') throw Error('تعذّر تحميل أداة PDF. حدّث الصفحة وأعد المحاولة.');
    const pageCount = countPortfolioPages(html);
    if (pageCount > MAX_CLIENT_PDF_PAGES) {
      const nf = new Intl.NumberFormat('ar-SA');
      throw Error(
        `خدمة PDF المباشرة غير مفعّلة في هذه البيئة، وعدد صفحات الملف (${nf.format(pageCount)} صفحة) يتجاوز حد التصدير داخل المتصفح (${nf.format(MAX_CLIENT_PDF_PAGES)} صفحة). استخدم زر «طباعة سريعة وحفظ PDF (A4)» واختر «حفظ بتنسيق PDF»، أو حدّد صفًا ومادة لتقليل الصفحات.`
      );
    }
    // The preserved template uses WebP artwork and an SVG logo. Convert their
    // pixels locally to the PNG format accepted by the existing PDF sanitizer.
    html=await normalizeImages(html,current);
    if(!html||!current())return null;
    const result = await window.NafsExport.pdf({
      // Composed pages already contain author-formatted numerals and outcome
      // identifiers. Keep the exact same text as their measured preview.
      html:'<main class="np-pdf-document"'+(paginated?' data-no-localize':'')+'>'+html+'</main>',
      title,
      filename:'ملف-نافس-المدرسي-'+(schoolName||'المدرسة'),
      styles:paginated?['/portfolio-document.css']:['/portfolio-publication.css'],
      current,
      autoDownload:true,
      authorize:async () => current() && await authorize() === true && current(),
      onProgress,
      onDeliveryState,
    });
    if (!result || !current()) return null;
    if (!Number.isInteger(result.pages) || result.pages<1 || !Number.isFinite(result.bytes) || result.bytes<1)
      throw Error('لم يكتمل تجهيز PDF. أعد المحاولة.');
    return result;
  }
  window.NafesPortfolioPdf = {download};
})();
