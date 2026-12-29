/** Owner QA only. This module is never imported by the public entry point. */
const protect={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex,nofollow,noarchive','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; connect-src 'self'"};
const hex=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),i=>i.toString(16).padStart(2,'0')).join('');
const paths=['/wisaa','/wisaa/home','/wisaa/create','/wisaa/library'];
const labels=['البوابة','الرئيسية','المحرّر','مكتبتي'];
export const eligible=(url,method)=>method==='GET'&&paths.includes(url.pathname)&&['cold','warm'].includes(url.searchParams.get('field'))&&url.searchParams.size===1;
export function observe(response){
 if(response.status!==200||!response.headers.get('content-type')?.includes('text/html'))return response;
 const headers=new Headers(response.headers);
 for(const k of ['Content-Length','Content-Encoding','ETag','Last-Modified'])headers.delete(k);
 headers.set('Cache-Control','private, no-store');
 return response.text().then(t=>new Response(t.replace('</head>','<script defer src="/wisaa/field.js"></script></head>'),{headers}));
}
const files=['create-wizard.js','create-wizard.css','wisaa-forms-ui.js','google-draft.mjs','wisaa-archive.js','wisaa-shell.js','wisaa-sw.js','wisaa-author.js','wisaa-client.js'];
export async function probe(env,url){
 const asset=async n=>{
  const u=new URL('/__review81_static__/'+n,url);
  const r=await env.ASSETS.fetch(new Request(u));if(r.status!==200)throw Error('missing');
  return r;
 };
 const m=await(await asset('private-proof.json')).json();
 if(!m||!['canonicalSha','privateSha'].every(k=>/^[a-f0-9]{64}$/.test(m[k]))||m.release!=='20261229e')throw Error('manifest');
 const rows=await Promise.all(files.map(async n=>{
  const actual=await hex(await(await asset('wisaa-visuals/'+n)).arrayBuffer());
  return {asset:n,actual,match:m.files[n]===actual};
 }));
 const db=await env.DB.prepare('SELECT 1 AS ok').first('ok')===1;
 const wired=Boolean(env.WISAA_RUNNER_ORIGIN&&env.WISAA_RUNNER_OWNER_ID&&env.WISAA_RUNNER_TOKEN);
 return {release:m.release,base:'eb83783',db,runnerConfigured:wired,assets:rows,build:{worker:m.privateSha,canonical:m.canonicalSha},ok:db&&rows.every(r=>r.match),at:new Date().toISOString()};
}
function collect(){
 const q=new URLSearchParams(location.search),label=q.get('field'),runId=Math.random().toString(36).slice(2,10),metric={page:location.pathname,cacheLabel:label,runId,at:new Date().toISOString(),width:innerWidth,lcp:null,inp:null,cls:null};
 let start=null,last=null,sum=0,interactions=new Map();
 const key='wis-device.20261229e.'+location.pathname+'.'+label,sKey='wis-device.20261229e.samples.'+location.pathname+'.'+label;
 const store=()=>{
  try{sessionStorage.setItem(key,JSON.stringify(metric))}catch{}
  try{
   if(typeof sessionStorage.getItem==='function'){
    const arr=JSON.parse(sessionStorage.getItem(sKey)||'[]');
    const list=Array.isArray(arr)?arr.filter(x=>x&&x.runId!==runId):[];
    list.push(metric);
    sessionStorage.setItem(sKey,JSON.stringify(list.slice(-10)));
   }
  }catch{}
 };
 function watch(type,fn,opt={}){
  if(!window.PerformanceObserver?.supportedEntryTypes.includes(type))return;
  try{const o=new PerformanceObserver(list=>{for(const e of list.getEntries())fn(e);store()});o.observe({type,buffered:true,...opt});return o}catch{}
 }
 watch('largest-contentful-paint',e=>{metric.lcp=Math.round(e.startTime)});
 const move=watch('layout-shift',e=>{
  if(e.hadRecentInput)return;
  if(start===null||e.startTime-last>=1000||e.startTime-start>=5000){start=e.startTime;sum=0}
  sum+=e.value;last=e.startTime;metric.cls=Math.max(metric.cls||0,sum);
 });
 if(move)metric.cls=0;
 watch('event',e=>{if(!e.interactionId)return;
  interactions.set(e.interactionId,Math.max(e.duration,interactions.get(e.interactionId)||0));
  const ts=[...interactions.values()].sort((a,b)=>b-a);
  metric.inp=ts[Math.min(ts.length-1,Math.floor((performance.interactionCount||ts.length)/50))];
 },{durationThreshold:16});
 store();addEventListener('pagehide',store);
}
function panel(){
 const $=id=>document.getElementById(id),record={lab:'owner-controlled • approximations • no device attestation',runs:[],summary:[]};
 const num=n=>Number.isFinite(n)&&n>=0?n:null;
 const p75=vals=>{const a=vals.filter(v=>v!==null).sort((x,y)=>x-y);return a.length?a[Math.min(a.length-1,Math.ceil(a.length*0.75)-1)]:null};
 for(const page of ['/wisaa','/wisaa/home','/wisaa/create','/wisaa/library'])for(const label of ['cold','warm']){
  let rawList=[];
  try{const arr=JSON.parse(sessionStorage.getItem('wis-device.20261229e.samples.'+page+'.'+label)||'null');if(Array.isArray(arr)&&arr.length)rawList=arr;}catch{}
  if(!rawList.length){try{const single=JSON.parse(sessionStorage.getItem('wis-device.20261229e.'+page+'.'+label)||'null');if(single)rawList=[single];}catch{}}
  const clean=[];
  for(const r of rawList){
   if(!r||r.page!==page||r.cacheLabel!==label)continue;
   const row={page,cache:label,width:num(r.width),at:Number.isFinite(Date.parse(r.at))?new Date(r.at).toISOString():null,lcp:num(r.lcp),inp:num(r.inp),cls:num(r.cls)};
   record.runs.push(row);clean.push(row);
  }
  if(clean.length)record.summary.push({page,cache:label,samples:clean.length,p75:{lcp:p75(clean.map(x=>x.lcp)),inp:p75(clean.map(x=>x.inp)),cls:p75(clean.map(x=>x.cls))}});
 }
 $('runs').textContent=record.runs.length?record.runs.map(r=>[r.page,r.cache,r.lcp??'—',r.inp??'—',r.cls?.toFixed(4)??'—'].join('   ')).join('\n'):'لم تُسجّل قراءات في هذا التبويب بعد.';
 $('save').onclick=()=>{const a=document.createElement('a');a.download='Wisaa-device.json';a.href=URL.createObjectURL(new Blob([JSON.stringify(record,null,2)],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)};
 fetch('/wisaa/field.json',{cache:'no-store',signal:AbortSignal.timeout(12000)}).then(r=>r.json()).then(d=>{
  record.site=d;
  $('proof').textContent=d.ok?'تطابقت الأصول التسعة واستجابت قاعدة الاختبار.':'تعذّر التحقق الكامل من النسخة. راجع الإيصال.';
  $('plug').textContent=d.runnerConfigured?'أُدخلت إعدادات المشغّل. تحقّق من الجلسة في المحرر.':'مشغّل Microsoft غير مربوط بهذا الموقع. لا تُرسل الأسئلة إلى Microsoft.';
 }).catch(()=>{record.liveRefresh=false}).finally(()=>{$('save').disabled=false});
 addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
}
const page='<!doctype html><html dir="rtl" lang="ar"><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8"><title>وِساع | تحقق المالك</title><style>body{margin:0;background:#f3f7f8;color:#122e43;font:17px/1.75 system-ui}main{max-width:44rem;margin:auto;padding:6vh 5vw}article{background:white;border:1px solid #dce5ea;border-radius:18px;margin:16px 0;padding:20px}h1,h2,p{margin:4px 0 12px}h2{font-size:1.2em}small{color:#365664}button,a{background:#085c59;color:#fff;display:inline-block;border:none;border-radius:10px;padding:11px 16px;margin:4px 0;font:inherit;text-decoration:none}a+a{background:#e6f4f1;color:#07443d}pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:14px}button:disabled{opacity:.65}</style><script defer src="/wisaa/field.js"></script></head><body><main><small>وِساع　 /　 مراجعة المالك　 •　 20261229e</small><h1>افحص النسخة من جهازك</h1><article><h2>حالة المعاينة</h2><p id="proof" role="status">جارٍ فحص الأصول وقاعدة الاختبار…</p><p id="plug"></p><a href="/wisaa/create?sample=science34">فتح اختبار العلوم بالصور</a></article><article><h2>قياس الأداء على الجهاز</h2><p>استخدم اتصال بيانات الهاتف. ابدأ من جلسة جديدة، افتح كل صفحة وتفاعل معها ثم ارجع بزر المتصفح وكرّر الزيارة (٥ زيارات باردة + ٥ دافئة لكل مسار). تسميات الزيارات يدوية، ولا يفرّغ الفحص ذاكرة جهازك.</p>'+paths.map((p,i)=>'<p>'+labels[i]+'　<a href="'+p+'?field=cold">أول زيارة</a> <a href="'+p+'?field=warm">إعادة الزيارة</a></p>').join('')+'<h2>قراءات هذا التبويب</h2><small>الصفحة، الزيارة، ظهور أكبر عنصر بالمللي ثانية، تقدير زمن التفاعل بالمللي ثانية، والانزياح. تعني الشرطة أن القياس غير متاح.</small><pre id="runs" dir="ltr"></pre><p>هذه قراءات تشخيصية محلية. تُحفظ في هذا التبويب دون رفع بيانات الاختبار وتُحسب قيم المئين ٧٥ من القراءات المتوفرة فقط دون استبدال القيم الناقصة بصفر.</p><button disabled id="save">تنزيل إيصال الفحص</button></article></main></body></html>';
export async function ownerDevice(req,env,allowed){
 const u=new URL(req.url);
 const out=(s,t='text/plain',status=200)=>new Response(s,{status,headers:{...protect,'Content-Type':t+'; charset=utf-8'}});
 if(!allowed)return out(null,'text/plain',403);
 if(req.method!=='GET')return out(null,'text/plain',405);
 if(u.pathname==='/wisaa/field'){
  // A browser that delays JavaScript can still see the actual hosting result.
  let result;
  try {result=await probe(env,u)} catch {}
  const notice=result?.ok?'تطابقت الأصول التسعة واستجابت قاعدة الاختبار.':'تعذّر التحقق الكامل من النسخة. راجع الإيصال.';
  const plug=!result?.ok?'لم تثبت حالة الربط بعد.':result.runnerConfigured?'أُدخلت إعدادات المشغّل. تحقّق من الجلسة في المحرر.':'مشغّل Microsoft غير مربوط بهذا الموقع. لا تُرسل الأسئلة إلى Microsoft.';
  return out(page.replace('جارٍ فحص الأصول وقاعدة الاختبار…',notice).replace('id="plug"></p>','id="plug">'+plug+'</p><a href="/wisaa/field.json">عرض بصمات النسخة</a>'),'text/html');
 }
 if(u.pathname==='/wisaa/field.js')return out('if(location.pathname==="/wisaa/field")('+panel.toString()+')();else ('+collect.toString()+')();','text/javascript');
 try{const v=await probe(env,u);return out(JSON.stringify(v),'application/json',v.ok?200:503)}catch{return out('{"ok":false}','application/json',503)}
}
