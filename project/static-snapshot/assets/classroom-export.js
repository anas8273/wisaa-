'use strict';
// Local-only PDF export. Student content is never sent to a rendering service.
(function(){
 const PAGE_W=794,PAGE_H=1123,CONTENT_H=892,CONTENT_W=678;
 let libraries=null,busy=false;
 const safeName=s=>String(s||'nafs-report').normalize('NFKC').replace(/[\\/:*?"<>|\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,100).replace(/\.pdf$/i,'')+'.pdf';
 const safeUrl=s=>{try{const u=new URL(s,location.href);return u.origin===location.origin&&/^https?:$/.test(u.protocol)?u.href:null;}catch{return null;}};
 const delay=()=>new Promise(resolve=>setTimeout(resolve,0));
 const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function load(src,ready){
  if(ready())return Promise.resolve();
  return new Promise((resolve,reject)=>{const s=document.createElement('script');let done=false;const finish=error=>{if(done)return;done=true;clearTimeout(timer);s.onload=s.onerror=null;if(error){s.remove();reject(error);}else resolve();};const timer=setTimeout(()=>finish(Error('تعذّر تحميل أداة PDF. تحقق من الاتصال وأعد المحاولة.')),20000);s.src=src;s.onload=()=>finish(ready()?null:Error('تعذّر تجهيز أداة PDF.'));s.onerror=()=>finish(Error('تعذّر تحميل أداة PDF.'));document.head.append(s);});
 }
 async function prepareLibraries(){if(!libraries)libraries=Promise.all([load('/vendor/pdf-lib.min.js',()=>!!window.PDFLib),load('/vendor/html2canvas.min.js',()=>!!window.html2canvas)]).catch(e=>{libraries=null;throw e;});return libraries;}
 const CSS=`
 @font-face{font-family:Nafs;src:url('/fonts/arabic-400.woff2') format('woff2');font-weight:400;font-display:block}
 @font-face{font-family:Nafs;src:url('/fonts/arabic-700.woff2') format('woff2');font-weight:700;font-display:block}
 html,body{margin:0!important;padding:0!important;background:white!important;color:#193c3b!important;direction:rtl;font-family:MOEReport,Nafs,Arial,sans-serif!important}
 *,*:before,*:after{box-sizing:border-box;animation:none!important;transition:none!important;text-shadow:none!important}
 .nafs-pdf-source{width:${CONTENT_W}px;position:absolute;left:1200px;top:0}
 .nafs-pdf-page{width:${PAGE_W}px;height:${PAGE_H}px;padding:58px 58px 52px;background:#fff;position:relative;overflow:hidden;direction:rtl;border:0;box-shadow:none}
 .nafs-pdf-topline{display:flex;align-items:center;justify-content:space-between;gap:20px;border-top:5px solid #07a869;padding:10px 0 13px;margin:0 0 11px;color:#316458;font-size:10px;line-height:1.5;height:70px}
 .nafs-pdf-moe{position:relative;display:block;width:90px;height:62px;overflow:hidden;flex:0 0 90px}.nafs-pdf-moe img{position:absolute;width:160px;height:160px;max-width:none;left:-37px;top:-48px}.nafs-pdf-topline b{font-size:12px}.nafs-pdf-topline span{max-width:440px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 .nafs-pdf-content{font-size:12px!important;line-height:1.9!important;width:${CONTENT_W}px;display:flow-root;color:#193c3b;background:white}
 .nafs-pdf-content,.nafs-pdf-content *{letter-spacing:0!important}
 .nafs-pdf-content main,.nafs-pdf-content article,.nafs-pdf-content section{max-width:100%;min-width:0}
 .nafs-pdf-content main{padding:0;margin:0;min-height:0!important;height:auto!important}.nafs-pdf-content h1{font-size:25px;line-height:1.6;margin:8px 0 14px}.nafs-pdf-content h2{font-size:18px;line-height:1.7;margin:12px 0}.nafs-pdf-content h3{font-size:15px;line-height:1.8;margin:10px 0}
 .nafs-pdf-content p{margin:8px 0}.nafs-pdf-content .panel{padding:18px;margin:0 0 16px;border-radius:10px;box-shadow:none}.nafs-pdf-content .report-head{margin:0 0 18px}
 .nafs-pdf-content .no-print,.nafs-pdf-content .pdf-hide,.nafs-pdf-content [hidden],.nafs-pdf-content button{display:none!important}
 .nafs-pdf-content .table-filtered{display:table-row!important}.nafs-pdf-content .table-wrap{overflow:visible;max-width:100%}
 .nafs-pdf-content table{width:100%!important;min-width:0!important;border-collapse:collapse;table-layout:auto;font-size:11px;line-height:1.75}
 .nafs-pdf-content thead{display:table-header-group}.nafs-pdf-content tbody{display:table-row-group}.nafs-pdf-content tr{display:table-row}.nafs-pdf-content td,.nafs-pdf-content th{display:table-cell;padding:8px;overflow-wrap:anywhere;word-break:normal;text-align:right;vertical-align:top}
 .nafs-pdf-content th{background:#eaf2ec;color:#1b5646}.nafs-pdf-content td:before{display:none!important}.nafs-pdf-content tr{break-inside:avoid}
 .nafs-pdf-content svg,.nafs-pdf-content img{max-width:100%;max-height:700px}.nafs-pdf-content figure{max-width:100%;margin:12px 0}
 .nafs-pdf-content .operations-report{padding:0!important;margin:0!important;max-width:none!important;width:100%!important}
 .nafs-pdf-content .operations-identity{display:none!important}
 .nafs-pdf-content .operations-status{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
 .nafs-pdf-content .operations-status p{font-size:10px;margin:4px 0}.nafs-pdf-content .operations-status b{font-size:20px}
 .nafs-pdf-content .operations-report .report-head h1{font-size:23px}.nafs-pdf-content .operations-report .report-head>p{font-size:11px}
 .nafs-pdf-content .operations-report .metrics{margin:12px 0}.nafs-pdf-content .operations-scope p{font-size:10px;margin:4px 0}.nafs-pdf-content .operations-report .panel{padding:12px;margin:0 0 12px}.nafs-pdf-content .operations-report .panel h2{font-size:17px;margin:5px 0 10px}.nafs-pdf-content .operations-report .report-head{padding-bottom:10px;margin-bottom:12px}.nafs-pdf-content .operations-report .metric{padding:9px}
 .nafs-pdf-content .metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.nafs-pdf-content .metric{padding:12px}.nafs-pdf-content .metric strong{font-size:26px}.nafs-pdf-content .metric span,.nafs-pdf-content .metric small{font-size:10px}
 .nafs-pdf-content .report-charts{display:grid;grid-template-columns:1fr 1.2fr;gap:12px}.nafs-pdf-content .completion-chart{gap:12px}.nafs-pdf-content .completion-chart svg{width:118px}
 .nafs-pdf-content .skill-row{grid-template-columns:1.1fr 1.8fr 50px;gap:12px;padding:12px 0}.nafs-pdf-content .skill-label{grid-column:auto}.nafs-pdf-content .skill-row small{font-size:10px}.nafs-pdf-content .skill-row strong{font-size:17px}
 .nafs-pdf-content .rem-worksheet-question{padding:16px 0}.nafs-pdf-content .rem-worksheet-options{grid-template-columns:1fr 1fr}.nafs-pdf-content .rem-worksheet-question img{max-height:200px}.nafs-pdf-content .rem-working-lines{height:54px}
 .nafs-pdf-content details>summary{list-style:none}.nafs-pdf-content details>summary:after{display:none!important}.nafs-pdf-content details>summary::-webkit-details-marker{display:none}
 .nafs-pdf-content a{color:#176958;text-decoration:underline;overflow-wrap:anywhere}.nafs-pdf-content .report-note{font-size:10px;line-height:1.8}
 .nafs-pdf-footer{position:absolute;bottom:26px;left:58px;right:58px;display:flex;justify-content:space-between;gap:20px;border-top:0;background:linear-gradient(to right,#3d7eb9,#0da9a6,#07a869) top/100% 3px no-repeat;padding-top:12px;color:#647b71;font-size:9px;line-height:1.6}
 `;
 function clean(doc){
  doc.querySelectorAll('script,iframe,object,embed,base,meta[http-equiv],form,button,input,select,textarea,.no-print,.pdf-hide,[hidden]').forEach(n=>n.remove());
  doc.querySelectorAll('*').forEach(el=>{for(const attr of [...el.attributes])if(/^on/i.test(attr.name)||attr.name==='srcdoc'||attr.name==='srcset')el.removeAttribute(attr.name);if(el.hasAttribute('src')&&!safeUrl(el.getAttribute('src')))el.removeAttribute('src');for(const name of ['href','xlink:href'])if(el.hasAttribute(name)){const href=el.getAttribute(name);if(!safeUrl(href)&&!href.startsWith('#'))el.removeAttribute(name);}});
  doc.querySelectorAll('details').forEach(n=>n.open=true);
 }
 async function renderFrame(html,styles){
  const parsed=new DOMParser().parseFromString(String(html),'text/html');clean(parsed);
  const supplied=[...(styles||[]),'/report-identity.css',...Array.from(parsed.querySelectorAll('link[rel=stylesheet]'),n=>n.getAttribute('href'))].map(safeUrl).filter(Boolean);
  const summary=!!parsed.querySelector('.report-summary-page');
  const embedded=Array.from(parsed.querySelectorAll('style'),n=>n.textContent).join('\n');parsed.querySelectorAll('style,link').forEach(n=>n.remove());
  const frame=document.createElement('iframe');frame.title='تجهيز ملف PDF';frame.setAttribute('aria-hidden','true');frame.style.cssText='position:fixed;left:-100000px;top:0;width:1100px;height:1500px;border:0;pointer-events:none';
  const loaded=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('لم تكتمل تهيئة صفحات التقرير. أعد المحاولة.')),20000);frame.onload=()=>{clearTimeout(timer);resolve();};});
  frame.srcdoc='<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer">'+[...new Set(supplied)].map(s=>'<link rel="stylesheet" href="'+escape(s)+'">').join('')+'<style>'+embedded.replace(/<\/style/gi,'<\\/style')+'\n'+CSS+'\n'+(summary?'.nafs-pdf-source{width:794px}.nafs-pdf-summary-page{padding:0}.report-summary-page{width:794px!important;max-width:none!important;min-height:1123px!important;margin:0!important;box-shadow:none!important;border-radius:0!important}':'')+'</style></head><body><div class="nafs-pdf-source '+(summary?'':'nafs-pdf-content')+'">'+parsed.body.innerHTML+'</div><div id="nafsPdfPages"></div></body></html>';
  document.body.append(frame);
  try{await loaded;const doc=frame.contentDocument;if(!doc?.body)throw Error('تعذّر فتح مساحة تجهيز PDF.');await Promise.race([doc.fonts.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('تعذّر تحميل الخط العربي للتقرير.')),20000))]);await Promise.all(Array.from(doc.images,img=>img.complete?Promise.resolve():new Promise(resolve=>{img.onload=img.onerror=resolve;setTimeout(resolve,10000);})));return frame;}catch(e){frame.remove();throw e;}
 }
 function paginate(doc,title){
  const source=doc.querySelector('.nafs-pdf-source'),holder=doc.querySelector('#nafsPdfPages'),pages=[];let state;
  const summary=source.querySelector('.report-summary-page');
  if(summary){
   const page=doc.createElement('section');page.className='nafs-pdf-page nafs-pdf-summary-page';page.append(summary);holder.append(page);
   if(summary.scrollHeight>PAGE_H+2||summary.scrollWidth>PAGE_W+2||summary.getBoundingClientRect().height>PAGE_H+2)throw Error('تجاوز الملخص صفحة واحدة. اختر التقرير التفصيلي لعرض المحتوى كاملًا.');
   inlineSvg(doc,page);source.remove();return [page];
  }
  function newPage(){if(pages.length>=120)throw Error('التقرير كبير جدًا للتنزيل دفعة واحدة. اختر تقرير طالب أو نطاقًا أصغر.');const page=doc.createElement('section');page.className='nafs-pdf-page';page.innerHTML='<header class="nafs-pdf-topline"><div class="nafs-pdf-moe"><img src="/education-logo.png" alt="وزارة التعليم"></div><b>نافس · Upgrade</b><span>'+escape(title)+'</span></header><div class="nafs-pdf-content"></div><footer class="nafs-pdf-footer"><span>منصة الترقية الإلكترونية · متابعة التعلّم</span><span class="nafs-pdf-page-number"></span></footer>';holder.append(page);pages.push(page);state={page,content:page.querySelector('.nafs-pdf-content'),clones:new Map(),items:0};return state;}
  function chain(ancestors){let parent=state.content;for(const original of ancestors){let clone=state.clones.get(original);if(!clone){clone=original.cloneNode(false);clone.removeAttribute('id');clone.removeAttribute('hidden');if(original.tagName==='OL'){const first=original.querySelector(':scope > li');if(first)clone.start=Number(original.getAttribute('start')||1);}if(original.tagName==='TABLE')for(const child of original.children)if(['THEAD','COLGROUP','CAPTION'].includes(child.tagName))clone.append(child.cloneNode(true));parent.append(clone);state.clones.set(original,clone);}parent=clone;}return parent;}
  function used(){return Math.ceil(state.content.getBoundingClientRect().height);}
  function prune(){for(const [original,clone] of [...state.clones].reverse()){const children=[...clone.children].filter(c=>!['THEAD','COLGROUP','CAPTION'].includes(c.tagName));if(!clone.textContent.trim()&&!children.length||original.tagName==='TABLE'&&!clone.querySelector('tbody tr')||original.tagName==='TBODY'&&!children.length){clone.remove();state.clones.delete(original);}}}
  const flow=node=>!node.matches('[data-pdf-keep],.pdf-keep,.chart-panel,.question-analysis,.skill-export-question,.rem-worksheet-question,.rem-reflection')&&(node.tagName==='MAIN'||node.tagName==='SECTION'||node.matches('.rem-print-skills,.rem-learner-needs,.rem-sequence,.skill-chart'));
  function headingReserve(node){
   if(!/^H[1-4]$/.test(node.tagName)&&node.tagName!=='SUMMARY')return 0;
   let next=node.nextElementSibling;while(next&&doc.defaultView.getComputedStyle(next).display==='none')next=next.nextElementSibling;
   while(next&&next.children.length&&(flow(next)||next.getBoundingClientRect().height>CONTENT_H))next=next.firstElementChild;
   if(!next)return 55;const style=doc.defaultView.getComputedStyle(next);
   return Math.min(CONTENT_H/2,Math.ceil(next.getBoundingClientRect().height)+(parseFloat(style.marginTop)||0)+(parseFloat(style.marginBottom)||0)+18);
  }
  function atomic(node,ancestors,allowSplit=true){
   const clone=node.cloneNode(true);clone.removeAttribute?.('id');let parent=chain(ancestors);parent.append(clone);
   const reserve=headingReserve(node);
   if(used()+reserve<=CONTENT_H){state.items++;return;}
   clone.remove();prune();
   if(state.items){newPage();parent=chain(ancestors);parent.append(clone);if(used()+reserve<=CONTENT_H){state.items++;return;}clone.remove();prune();}
   if(allowSplit&&node.children?.length&&node.tagName!=='TR'){
    const next=[...ancestors,node];for(const child of node.childNodes){if(child.nodeType===3){if(child.textContent.trim()){const p=doc.createElement('p');p.textContent=child.textContent;atomic(p,next,false);}}else if(child.nodeType===1)walk(child,next);}return;
   }
   // A single unusually long paragraph is divided at word boundaries; table
   // rows or visuals are never silently cropped to make a page appear valid.
   if(!node.children?.length&&node.textContent.trim().split(/\s+/).length>25){
    const words=node.textContent.trim().split(/\s+/);let at=0;
    while(at<words.length){let low=1,high=words.length-at,best=0;const part=node.cloneNode(false);parent=chain(ancestors);parent.append(part);while(low<=high){const mid=(low+high)>>1;part.textContent=words.slice(at,at+mid).join(' ');if(used()<=CONTENT_H){best=mid;low=mid+1;}else high=mid-1;}if(!best)throw Error('تعذّر توزيع فقرة طويلة على صفحات التقرير.');part.textContent=words.slice(at,at+best).join(' ');at+=best;state.items++;if(at<words.length)newPage();}return;
   }
   throw Error('يوجد جدول أو عنصر أطول من صفحة A4. استخدم الطباعة أو قلّل نطاق التقرير.');
  }
  function walk(node,ancestors=[]){
   if(node.nodeType!==1)return;
   const style=doc.defaultView.getComputedStyle(node);if(style.display==='none'||node.matches('script,style,link'))return;
   if(node.tagName==='TABLE'){
    const bodies=[...node.children].filter(n=>n.tagName==='TBODY');const rows=bodies.length?bodies.flatMap(body=>[...body.children].filter(n=>n.tagName==='TR').map(row=>({row,body}))):[...node.children].filter(n=>n.tagName==='TR').map(row=>({row,body:null}));
    for(const {row,body} of rows)atomic(row,[...ancestors,node,...(body?[body]:[])],false);if(!rows.length)atomic(node,ancestors,false);return;
   }
   // Large containers are traversed before the append attempt so table rows
   // get repeating headers and no giant canvas is ever allocated.
   if((flow(node)||node.getBoundingClientRect().height>CONTENT_H)&&node.children.length){for(const child of node.childNodes){if(child.nodeType===1)walk(child,[...ancestors,node]);else if(child.nodeType===3&&child.textContent.trim()){const p=doc.createElement('p');p.textContent=child.textContent;atomic(p,[...ancestors,node],false);}}return;}
   atomic(node,ancestors);
  }
  newPage();for(const child of source.children)walk(child);
  if(!state.items&&pages.length>1){pages.pop().remove();}
  if(!pages.length||pages.length===1&&!state.items)throw Error('لا يوجد محتوى قابل للتصدير في هذا التقرير.');
  const nf=new Intl.NumberFormat('ar-SA');pages.forEach((page,i)=>page.querySelector('.nafs-pdf-page-number').textContent='صفحة '+nf.format(i+1)+' من '+nf.format(pages.length));
  // The canvas library serializes SVGs into local images. Inline their computed
  // paint styles so class-based chart colors and labels survive that boundary.
  inlineSvg(doc,holder);
  source.remove();return pages;
 }
 function inlineSvg(doc,holder){for(const svg of holder.querySelectorAll('svg'))for(const node of [svg,...svg.querySelectorAll('*')]){const style=doc.defaultView.getComputedStyle(node);for(const property of ['fill','fill-opacity','stroke','stroke-width','stroke-dasharray','stroke-dashoffset','stroke-linecap','stroke-linejoin','opacity','font-family','font-size','font-weight','text-anchor','dominant-baseline'])node.style.setProperty(property,style.getPropertyValue(property));}}
 async function printDocument(options){
  if(busy)throw Error('انتظر اكتمال تجهيز الملف الحالي.');busy=true;let frame;
  try{
   if(!options?.html?.trim())throw Error('لا يوجد محتوى للطباعة.');
   frame=await renderFrame(options.html,options.styles);if(options.current&&!options.current()){frame.remove();return null;}
   const doc=frame.contentDocument,pages=paginate(doc,String(options.title||'تقرير متابعة التعلّم'));
   const style=doc.createElement('style');style.textContent='@page{size:A4 portrait;margin:0}html,body{width:794px!important}#nafsPdfPages{width:794px}.nafs-pdf-page{break-after:page;page-break-after:always}.nafs-pdf-page:last-child{break-after:auto;page-break-after:auto}@media print{.nafs-pdf-page{margin:0!important;print-color-adjust:exact;-webkit-print-color-adjust:exact}}';doc.head.append(style);
   frame.style.cssText='position:fixed;left:-100000px;top:0;width:794px;height:1123px;border:0';
   frame.contentWindow.addEventListener('afterprint',()=>frame.remove(),{once:true});
   frame.contentWindow.focus();frame.contentWindow.print();setTimeout(()=>frame.remove(),60000);return {pages:pages.length};
  }catch(error){frame?.remove();throw error;}finally{busy=false;}
 }
 function addLinks(pdfDoc,page,element){
  const base=element.getBoundingClientRect(),scaleX=595.28/PAGE_W,scaleY=841.89/PAGE_H;
  const clamp=(value,max)=>Math.max(0,Math.min(max,value));
  for(const anchor of element.querySelectorAll('a[href]')){
   const raw=anchor.getAttribute('href');if(!raw||raw.startsWith('#'))continue;const href=safeUrl(raw);if(!href)continue;
   const rectangles=anchor.getClientRects?[...anchor.getClientRects()]:[anchor.getBoundingClientRect()];
   for(const box of rectangles){
    if(![box.left,box.right,box.top,box.bottom].every(Number.isFinite))continue;
    const left=clamp(box.left-base.left,PAGE_W),right=clamp(box.right-base.left,PAGE_W),top=clamp(box.top-base.top,PAGE_H),bottom=clamp(box.bottom-base.top,PAGE_H);
    if(right<=left||bottom<=top)continue;
    const annotation=pdfDoc.context.obj({Type:PDFLib.PDFName.of('Annot'),Subtype:PDFLib.PDFName.of('Link'),Rect:[left*scaleX,(PAGE_H-bottom)*scaleY,right*scaleX,(PAGE_H-top)*scaleY],Border:[0,0,0],A:pdfDoc.context.obj({S:PDFLib.PDFName.of('URI'),URI:PDFLib.PDFString.of(href)})});
    page.node.addAnnot(pdfDoc.context.register(annotation));
   }
  }
 }
 async function pdf(options){
  if(busy){const error=Error('يجري تجهيز ملف PDF آخر. انتظر اكتماله.');options?.onError?.(error.message);throw error;}
  busy=true;let frame,status;
  const valid=()=>!options.current||options.current();
  try{
   if(!options||typeof options.html!=='string'||!options.html.trim())throw Error('لا يوجد محتوى لتصديره.');
   status=document.createElement('div');status.className='nafs-pdf-status no-print';status.setAttribute('role','status');status.setAttribute('aria-live','polite');status.style.cssText='position:fixed;bottom:20px;inset-inline:20px;z-index:10000;padding:14px 20px;background:#173e43;color:#fff;border-radius:12px;text-align:center;font:14px Nafs,Arial,sans-serif';status.textContent='جارٍ تجهيز ملف PDF…';([...document.querySelectorAll('dialog[open]')].at(-1)||document.body).append(status);
   await prepareLibraries();if(!valid())return null;
   frame=await renderFrame(options.html,options.styles);if(!valid())return null;
   const pages=paginate(frame.contentDocument,String(options.title||'تقرير نافس').slice(0,200)),pdfDoc=await PDFLib.PDFDocument.create();pdfDoc.setTitle(String(options.title||'تقرير نافس'));pdfDoc.setAuthor('Upgrade Nafes');pdfDoc.setCreator('Upgrade Nafes — local PDF export');let repeatedHeader=null,headerBox=null,headerPoints=0;
   // Pagination creates the running-header images after renderFrame has waited
   // for the source images. Wait for those new images too, then render the
   // header directly instead of depending on an off-screen page crop.
   await Promise.all(Array.from(frame.contentDocument.images,img=>img.complete?Promise.resolve():new Promise(resolve=>{img.onload=img.onerror=resolve;setTimeout(resolve,10000);})));if(!valid())return null;
   const header=pages[0].querySelector('.nafs-pdf-topline');
   if(header){
    const pageRect=pages[0].getBoundingClientRect(),height=pages[0].querySelector('.nafs-pdf-content').getBoundingClientRect().top-pageRect.top;
    headerPoints=height*841.89/PAGE_H;headerBox={left:0,top:0,width:PAGE_W,height};
    // Draw this short running header in its own local canvas. Browser text
    // shaping retains Arabic correctly; explicit geometry prevents off-screen
    // DOM capture from dropping the ministry logo or header on later pages.
    const hc=frame.contentDocument.createElement('canvas');hc.width=Math.ceil(PAGE_W*1.7);hc.height=Math.ceil(height*1.7);
    const ctx=hc.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,hc.width,hc.height);ctx.scale(1.7,1.7);ctx.fillStyle='#07a869';ctx.fillRect(58,58,678,4);
    const logo=header.querySelector('img');if(!logo?.complete||!logo.naturalWidth)throw Error('تعذّر تحميل شعار الوزارة للتقرير. أعد المحاولة.');
    ctx.save();ctx.beginPath();ctx.rect(PAGE_W/2-45,68,90,62);ctx.clip();ctx.drawImage(logo,PAGE_W/2-45-37,68-48,160,160);ctx.restore();
    ctx.direction='rtl';ctx.textBaseline='middle';ctx.fillStyle='#15445a';ctx.font='700 12px MOEReport, Nafs, Arial';ctx.textAlign='right';ctx.fillText('نافس · Upgrade',PAGE_W-58,98);
    ctx.font='400 10px MOEReport, Nafs, Arial';ctx.textAlign='left';let label=String(options.title||'تقرير متابعة التعلّم');while(label.length&&ctx.measureText(label).width>245)label=label.slice(0,-1);if(label!==String(options.title||'تقرير متابعة التعلّم'))label+='…';ctx.fillText(label,58,98);
    repeatedHeader=await pdfDoc.embedJpg(hc.toDataURL('image/jpeg',.97));hc.width=hc.height=1;
   }
   for(let i=0;i<pages.length;i++){
    if(!valid())return null;status.textContent='جارٍ تجهيز PDF · صفحة '+(i+1)+' من '+pages.length;
    const canvas=await html2canvas(pages[i],{scale:1.7,backgroundColor:'#ffffff',logging:false,useCORS:false,allowTaint:false,windowWidth:1100,windowHeight:1500,width:PAGE_W,height:PAGE_H,scrollX:0,scrollY:0,imageTimeout:15000});
    const image=await pdfDoc.embedJpg(canvas.toDataURL('image/jpeg',.94));const page=pdfDoc.addPage([595.28,841.89]);page.drawImage(image,{x:0,y:0,width:595.28,height:841.89});if(repeatedHeader){page.drawRectangle({x:0,y:841.89-headerPoints,width:595.28,height:headerPoints,color:PDFLib.rgb(1,1,1)});page.drawImage(repeatedHeader,{x:headerBox.left*595.28/PAGE_W,y:841.89-(headerBox.top+headerBox.height)*841.89/PAGE_H,width:headerBox.width*595.28/PAGE_W,height:headerBox.height*841.89/PAGE_H});}addLinks(pdfDoc,page,pages[i]);canvas.width=canvas.height=1;await delay();
   }
   // Use an attachment MIME type for the delivery blob. The bytes remain a
   // genuine PDF and the .pdf filename is preserved; this avoids embedded PDF
   // viewers intercepting a download into an unrelated preview tab.
   if(!valid())return null;const bytes=await pdfDoc.save(),filename=safeName(options.filename||options.title),url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'})),link=document.createElement('a');
   const triggerDownload=()=>{const anchor=document.createElement('a');anchor.href=url;anchor.download=filename;anchor.textContent='تنزيل الملف';anchor.hidden=true;([...document.querySelectorAll('dialog[open]')].at(-1)||document.body).append(anchor);anchor.click();anchor.remove();};
   link.href=url;link.download=filename;link.type='application/octet-stream';link.textContent='تنزيل '+filename;link.style.color='white';link.style.textDecoration='underline';link.onclick=event=>{event.preventDefault();triggerDownload();};
   const previewUrl=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'})),preview=document.createElement('a');preview.href=previewUrl;preview.target='_blank';preview.rel='noopener';preview.textContent='فتح الملف';preview.style.cssText='color:white;text-decoration:underline;margin-inline-start:18px';
   status.replaceChildren(document.createTextNode('ملف PDF جاهز. إذا لم يبدأ التنزيل: '),link,preview);triggerDownload();const readyStatus=status;setTimeout(()=>{URL.revokeObjectURL(url);URL.revokeObjectURL(previewUrl);readyStatus.remove();},300000);status=null;return {pages:pages.length,filename,bytes:bytes.length};
  }catch(error){options?.onError?.(error.message||'تعذّر إعداد ملف PDF.');throw error;}finally{frame?.remove();status?.remove();busy=false;}
 }
 window.NafsExport={pdf,print:printDocument};
})();
