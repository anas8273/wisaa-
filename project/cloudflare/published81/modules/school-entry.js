import previous from './audit-entry.js';
import { schoolFetch, attachSchool } from './school.js';
import { files } from './school-assets.js';
const RELEASE='school-v2-reviewed-20261101';
const headers={
 'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
 'Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex,nofollow',
 'X-Frame-Options':'DENY','X-Nafs-School-Release':RELEASE
};
const policy="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
export default {
 async fetch(request,env,ctx){
  const url=new URL(request.url),path=url.pathname;
  if(path.startsWith('/api/school/'))return schoolFetch(request,env,ctx,previous);
  if(path==='/easy-school/')return Response.redirect(new URL('/easy-school'+url.search,url).href,302);
  if(files[path]){
   if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405,headers:{...headers,Allow:'GET, HEAD'}});
   const file=files[path];return new Response(request.method==='HEAD'?null:file.body,{headers:{...headers,'Content-Type':file.type,...(file.type.startsWith('text/html')?{'Content-Security-Policy':policy}:{})}});
  }
  if(path==='/api/classroom/assignments'&&request.method==='POST'){
   const copy=request.clone(),response=await previous.fetch(request,env,ctx);
   return attachSchool(copy,env,ctx,previous,response);
  }
  let response=await previous.fetch(request,env,ctx);
  if(path==='/easy-client.js'&&request.method==='GET'&&response.ok){
   const source=await response.text(),marker="status('تم إنشاء الرابط. انسخه وأرسله للطلاب؛ يكتب الطالب اسمه وتظهر النتيجة في لوحة المعلم.');";
   const addition="if(result.schoolSharingWarning)status('حُفظ الاختبار ورابطه، لكن تعذّرت مشاركة نتيجته مع المدرسة. افتح لوحة المدرسة لمشاركته يدويًا.',true);";
   const body=source.split(marker).length===2?source.replace(marker,()=>marker+addition):source;
   const h=new Headers(response.headers);h.delete('Content-Length');h.delete('ETag');h.set('X-Nafs-School-Release',RELEASE);
   return new Response(body,{status:response.status,headers:h});
  }
  if(request.method==='GET'&&response.ok&&(response.headers.get('content-type')||'').includes('text/html')&&['/','/index.html','/classroom','/classroom.html','/easy-help'].includes(path)){
   let rewriter=new HTMLRewriter();
   if(path!=='/easy-help')rewriter=rewriter.on('head',{element(e){e.append('<script defer src="/easy-school-nav.js"></script>',{html:true});}});
   if(path==='/easy-help')rewriter=rewriter.on('#faq-admin .faq-answer',{element(e){e.setInnerContent('<p>«ملخص التنفيذ للإدارة» يخص اختبارات حساب المعلم نفسه. أما <a href="/easy-school">لوحة المدرسة</a> فتجمع الاختبارات التي يوافق معلمو المدرسة على مشاركتها، بعد إنشاء المدرسة ودعوة مديرها بواسطة إدارة المنصة.</p><p>المدير يدعو المعلمين ببريدهم، وكل معلم يقبل الدعوة من حسابه. الاختبارات السابقة لا تُشارك تلقائيًا، ويمكن سحب المشاركة أو مغادرة المدرسة. أسماء المدارس المكتوبة لا تمنح الوصول إلى النتائج.</p><p>«لوحة الإدارة» الأصلية مخصصة لمالك المنصة لإدارة التفعيل. تقارير المدرسة تعرض مؤشرات وصفية لا درجات نافس الرسمية.</p>',{html:true});}}).on('.school-guide .instruction-list',{element(e){e.setInnerContent('<li><b>افتح لوحة المدرسة.</b> تسجّل الإدارة المدرسة وتدعو المدير ببريده؛ يقبل الدعوة من حسابه.</li><li><b>ادعُ المعلمين.</b> تُعرض الدعوات لهم داخل اللوحة؛ لا ترسل المنصة بريدًا تلقائيًا.</li><li><b>راجع النتائج المشتركة.</b> صفِّ بحسب الصف والمادة والمعلم والفترة ونوع الاختبار.</li><li><b>نزّل التقرير.</b> صدّر ملخص المدرسة PDF أو جدول المعلمين CSV مع نطاق التقرير.</li>',{html:true});}}).on('.school-guide .card-actions',{element(e){e.prepend('<a class="button primary" href="/easy-school">فتح لوحة المدرسة</a>',{html:true});}});
   response=rewriter.transform(response);const h=new Headers(response.headers);h.delete('Content-Length');h.delete('ETag');h.set('X-Nafs-School-Release',RELEASE);return new Response(response.body,{status:response.status,headers:h});
  }
  return response;
 }
};
