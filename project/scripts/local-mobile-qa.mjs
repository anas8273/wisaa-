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

export const mobileQaHtml = `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>وِساع — فحص الشاشات الضيقة</title>
<style>*{box-sizing:border-box}body{margin:0;background:#eef2ef;color:#173a30;font:16px/1.8 system-ui}header{max-width:900px;margin:auto;padding:16px;text-align:center}h1{font-size:26px;margin:0}nav{display:flex;justify-content:center;gap:8px;flex-wrap:wrap}button,a{font:inherit}button,a#direct{min-height:44px;padding:8px 12px;border:1px solid #89a899;border-radius:8px;background:white;color:#173a30}button:focus-visible,a:focus-visible{outline:3px solid #a56a24;outline-offset:3px}main{display:flex;direction:ltr;justify-content:center;align-items:flex-start;gap:24px;overflow:auto;padding:12px}section{flex:none}h2{text-align:center;font-size:16px}iframe{display:block;height:844px;box-sizing:content-box;border:1px solid #b3c7be;background:white}pre{direction:ltr;text-align:left;white-space:pre-wrap;overflow-wrap:anywhere;max-width:390px;font:12px/1.6 monospace}p{margin:8px 0}small{display:block}button[aria-pressed=true]{background:#125f61;color:white}</style>
<header><h1>فحص الجوال المحلي</h1><p>نفس صفحات التطبيق وملفاته بعرض 320 و360 و390 بكسل. لا يحاكي هذا الإطار جهازًا أو متصفحًا جوالًا.</p><small>وضع تطوير صريح: السماح بالإطار من نفس الأصل فقط. الدخول والبيانات وسياسات المنتج الأخرى كما هي.</small><nav><button data-path="/wisaa/home" aria-pressed="false">رئيسية وِساع</button><button data-path="/wisaa/create" aria-pressed="false">إنشاء اختبار</button><button data-path="/wisaa/analytics" aria-pressed="false">تحليل نور والخطط</button><button data-path="/wisaa/browse" aria-pressed="false">مكتبة النماذج</button><button data-path="/wisaa/library" aria-pressed="false">مكتبتي</button><button data-path="/wisaa/student" aria-pressed="false">التدريب في وِساع</button><button data-path="/" aria-pressed="true">التعلّم — نافس</button><button data-path="/#practice" aria-pressed="false">التدريب</button><button data-path="/create-test" aria-pressed="false">إنشاء ورقة</button><button data-path="/classroom" aria-pressed="false">المعلم</button><button data-path="/help" aria-pressed="false">المساعدة</button><button data-path="/content-review" aria-pressed="false">المصادر</button><button data-path="/wisaa/archive">التجميعات</button><button data-path="/wisaa/reports">التقارير</button><button data-path="/wisaa/create?mode=upload">رفع ملف</button><button id="measure">تحديث القياسات</button><a id="direct" href="/" target="_blank" rel="noopener">فتح الصفحة مباشرة</a></nav></header>
<main>${[320, 360, 390].map(width => `<section><h2>${width}px</h2><iframe width="${width}" title="التطبيق بعرض ${width} بكسل" src="/?${MOBILE_QA_MARKER}=1"></iframe><pre data-qa-report>جارٍ تحميل الصفحة…</pre></section>`).join('')}</main>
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
  const buttons=[...doc.querySelectorAll('.ws-desk a,.ws-path a,.au-bar a,.au-bar button,.ws-learner')];
  const hits=buttons.map(a=>{const r=a.getBoundingClientRect();return r.top>=0&&r.bottom<=win.innerHeight&&r.height>=44&&a.contains(doc.elementFromPoint(r.x+r.width/2,r.y+r.height/2))});
  report.textContent=JSON.stringify({count:hits.length,onScreen:hits.filter(Boolean).length,route:win.location.pathname+win.location.hash,viewport:win.innerWidth,documentWidth:width,overflowPx:Math.max(0,overflow),readyState:doc.readyState,stylesheets:doc.styleSheets.length,scripts:doc.scripts.length,overflowCandidates:offenders},null,2);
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

// Keep the original comparison intact. Single-frame mode is opt-in on the same
// loopback-only route for low-memory hosts, and retains the same session checks.
export function wisaaViewportPage() {
  const controls = [320,360,390,430,768,1366,1440,1920].map(w=>'<button data-width="'+w+'">'+w+'</button>').join('');
  const focused = mobileQaHtml.replace(/<main>.*?<\/main>/,'<main><section><iframe width="390" title="وِساع" src="/wisaa/home?__local_mobile_qa=1"></iframe><pre data-qa-report></pre></section></main>');
  return focused.replace(/<header>.*?<nav>/,'<header><nav>'+controls+
    '<button data-path="/wisaa/home">وِساع</button><button data-path="/wisaa/create">المحرر</button><button data-path="/wisaa/create?sample=science34">علوم</button>')
   .replace('const hits=buttons.map','const xy=buttons.map(a=>[a.innerText,Math.round(a.getBoundingClientRect().x),Math.round(a.getBoundingClientRect().y)]); const hits=buttons.map')
   .replace('JSON.stringify({count:hits.length','JSON.stringify({xy,count:hits.length')
   .replace('function measure(frame){',`document.querySelectorAll('[data-width]').forEach(b=>b.addEventListener('click',()=>{frames[0].width=b.dataset.width;setTimeout(()=>measure(frames[0]),500)}));
function measure(frame){`);
}
