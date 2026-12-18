// Development runner only. Never imported by either application build.
// Opt-in framing changes only the local response headers, not the app response body.
const localHosts = new Set(['localhost', '127.0.0.1', '[::1]', 'terminal.local']);
export const MOBILE_QA_MARKER = '__local_mobile_qa';

export function localMobileQaRequest(url, method, enabled) {
  return enabled === true && localHosts.has(url.hostname.toLowerCase())
    && ['GET', 'HEAD'].includes(method);
}

export function mobileQaResponseHeaders(headers, {url, method, enabled}) {
  const result = new Headers(headers);
  if (!localMobileQaRequest(url, method, enabled)
    || url.searchParams.get(MOBILE_QA_MARKER) !== '1'
    || !/\btext\/html\b/i.test(result.get('Content-Type') || '')) return result;
  // Preserve every other CSP directive; never relax script, connection, or form policy.
  const policy = (result.get('Content-Security-Policy') || '').split(';')
    .map(value => value.trim()).filter(value => value && !/^frame-ancestors(?:\s|$)/i.test(value));
  policy.push("frame-ancestors 'self'");
  result.set('Content-Security-Policy', policy.join('; '));
  result.set('X-Frame-Options', 'SAMEORIGIN');
  result.set('X-Local-Mobile-QA', 'same-origin-frame-only');
  result.set('Cache-Control', 'no-store');
  return result;
}

export const mobileQaHtml = `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>نافس — فحص الجوال المحلي</title>
<style>*{box-sizing:border-box}body{margin:0;background:#eef2ef;color:#173a30;font:16px/1.8 system-ui}header{max-width:900px;margin:auto;padding:16px;text-align:center}h1{font-size:26px;margin:0}nav{display:flex;justify-content:center;gap:8px;flex-wrap:wrap}button,a{font:inherit}button,a#direct{min-height:44px;padding:8px 12px;border:1px solid #89a899;border-radius:8px;background:white;color:#173a30}button:focus-visible,a:focus-visible{outline:3px solid #a56a24;outline-offset:3px}main{display:flex;direction:ltr;justify-content:center;align-items:flex-start;gap:24px;overflow:auto;padding:12px}section{flex:none}h2{text-align:center;font-size:16px}iframe{display:block;height:820px;box-sizing:content-box;border:1px solid #b3c7be;background:white}pre{direction:ltr;text-align:left;white-space:pre-wrap;overflow-wrap:anywhere;max-width:390px;font:12px/1.6 monospace}p{margin:8px 0}small{display:block}button[aria-pressed=true]{background:#125f61;color:white}</style>
<header><h1>فحص الجوال المحلي</h1><p>نفس صفحات التطبيق وملفاته بعرض 360 و390 بكسل. لا يحاكي هذا الإطار جهازًا أو متصفحًا جوالًا.</p><small>وضع تطوير صريح: السماح بالإطار من نفس الأصل فقط. الدخول والبيانات وسياسات المنتج الأخرى كما هي.</small><nav><button data-path="/" aria-pressed="true">التعلّم</button><button data-path="/#practice" aria-pressed="false">التدريب</button><button data-path="/create-test" aria-pressed="false">إنشاء ورقة</button><button data-path="/classroom" aria-pressed="false">المعلم</button><button data-path="/help" aria-pressed="false">المساعدة</button><button data-path="/content-review" aria-pressed="false">المصادر</button><button id="measure">تحديث القياسات</button><a id="direct" href="/" target="_blank" rel="noopener">فتح الصفحة مباشرة</a></nav></header>
<main>${[360, 390].map(width => `<section><h2>${width}px</h2><iframe width="${width}" title="التطبيق بعرض ${width} بكسل" src="/?${MOBILE_QA_MARKER}=1"></iframe><pre data-qa-report>جارٍ تحميل الصفحة…</pre></section>`).join('')}</main>
<script>
const frames=[...document.querySelectorAll('iframe')];
function measure(frame){
 const report=frame.parentElement.querySelector('[data-qa-report]');
 try{
  const win=frame.contentWindow,doc=frame.contentDocument;if(!doc||!doc.body)return;
  const width=doc.documentElement.clientWidth;
  const overflow=Math.max(doc.documentElement.scrollWidth,doc.body.scrollWidth)-width;
  const offenders=overflow>1?[...doc.body.querySelectorAll('*')].filter(node=>{
   const rect=node.getBoundingClientRect(),style=win.getComputedStyle(node);
   return rect.width>0&&style.visibility!=='hidden'&&style.display!=='none'&&(rect.left<-1||rect.right>width+1);
  }).slice(0,8).map(node=>node.tagName.toLowerCase()+(node.id?'#'+node.id:'')+(typeof node.className==='string'&&node.className?'.'+node.className.trim().split(/\\s+/).join('.') :'')):[];
  report.textContent=JSON.stringify({route:win.location.pathname+win.location.hash,viewport:win.innerWidth,documentWidth:width,overflowPx:Math.max(0,overflow),readyState:doc.readyState,stylesheets:doc.styleSheets.length,scripts:doc.scripts.length,overflowCandidates:offenders},null,2);
 }catch{report.textContent='تعذّرت قراءة الإطار. استخدم رابط الصفحة المباشر أو ارجع إلى أحد أزرار الفحص.';}
}
frames.forEach(frame=>frame.addEventListener('load',()=>measure(frame)));
document.querySelectorAll('[data-path]').forEach(button=>button.addEventListener('click',()=>{
 const target=new URL(button.dataset.path,location.origin);target.searchParams.set('${MOBILE_QA_MARKER}','1');
 frames.forEach(frame=>frame.src=target.pathname+target.search+target.hash);
 document.getElementById('direct').href=button.dataset.path;
 document.querySelectorAll('[data-path]').forEach(item=>item.setAttribute('aria-pressed',String(item===button)));
}));
document.getElementById('measure').addEventListener('click',()=>frames.forEach(measure));
</script></html>`;
