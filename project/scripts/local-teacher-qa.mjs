// Development-runner fixture ONLY. Do not import from either application entry.
// It seeds a disposable Miniflare D1 with named synthetic users, then lets the
// unchanged application validate their ordinary hashed sessions and CSRF tokens.
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';

export const LOCAL_TEACHER_QA_MARKER='nafes-local-teacher-qa-only-20261109';
export const LOCAL_TEACHER_QA_PAGE='/qa-teacher.html';
const SESSION_ROUTE='/__local_teacher_qa/session';
const hosts=new Set(['localhost','127.0.0.1','[::1]','terminal.local']);
const duration=2*60*60*1000;
const cookieNames={'__Host-nafs_teacher':'nafs_local_qa_teacher','__Host-nafs_student':'nafs_local_qa_student','__Host-wisaa_learner':'nafs_local_qa_wisaa_learner','__Host-wisaa_live':'nafs_local_qa_wisaa_live','__Host-wisaa_guardian':'nafs_local_qa_wisaa_guardian'};
const examCookiePattern=/^__Secure-wisaa_exam_([A-Z0-9]{1,32})$/;
const localExamCookiePattern=/^wisaa_local_qa_exam_([A-Z0-9]{1,32})$/;
const teachers=Object.freeze([
 {id:'0000000000000000000000000000a101',email:'teacher-a@nafes-local.example.test',name:'معلم الفحص المحلي أ'},
 {id:'0000000000000000000000000000b202',email:'teacher-b@nafes-local.example.test',name:'معلم الفحص المحلي ب'},
]);
const planOwner={id:'0000000000000000000000000000c303',email:'admin@nafes-local.example.test',name:'مالك اختبار الباقات'};
const school='مدرسة بيانات تجريبية محلية';
const hash=value=>createHash('sha256').update(value).digest('hex');
const token=()=>randomBytes(32).toString('hex');
const safe=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function isLocalTeacherQaOrigin(value,port){
 try{const url=new URL(value);return ['http:','https:'].includes(url.protocol)&&hosts.has(url.hostname.toLowerCase())&&!url.username&&!url.password&&url.pathname==='/'&&!url.search&&!url.hash&&Number(url.port||(url.protocol==='https:'?443:80))===port&&Number.isSafeInteger(port)&&port>=1&&port<=65535;}catch{return false;}
}

export function localTeacherQaBindings({enabled=false,origin,port}){
 if(enabled!==true)return {};
 if(!isLocalTeacherQaOrigin(origin,port))throw Error('local_teacher_qa_origin_rejected');
 // The canonical kernel requires configured strings before allowing sessions.
 // These values have no credentials, cannot authorize Google, and only enter
 // the disposable runtime. Auth-start/callback are blocked by the local route.
 return {CLASSROOM_ENABLED:'1',CLASSROOM_ORIGIN:new URL(origin).origin,GOOGLE_CLIENT_ID:'local-qa-only-no-google-client',GOOGLE_CLIENT_SECRET:'local-qa-only-no-google-secret',CLASSROOM_ADMIN_EMAIL:'admin@nafes-local.example.test'};
}

function headers(extra={}){return new Headers({'Cache-Control':'no-store','Referrer-Policy':'same-origin','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','X-Local-Teacher-QA':LOCAL_TEACHER_QA_MARKER,...extra});}
function error(status,code){return new Response(code,{status,headers:headers({'Content-Type':'text/plain; charset=utf-8'})});}
function sameToken(left,right){if(typeof left!=='string'||typeof right!=='string'||!/^([a-f0-9]{64})$/.test(left)||!/^([a-f0-9]{64})$/.test(right))return false;return timingSafeEqual(Buffer.from(left),Buffer.from(right));}
function cookie(name,value,origin,seconds=duration/1000){return `${name}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${seconds}${new URL(origin).protocol==='https:'?'; Secure':''}`;}
function parseCookie(value,name){const matches=String(value||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(name+'='));return matches.length===1?matches[0].slice(name.length+1):'';}

export async function createLocalTeacherQa({enabled=false,origin,port,db,dispatchFetch,ephemeral=false,planQa=false}){
 if(enabled!==true)return {enabled:false,handle:async()=>null,requestHeaders:input=>new Headers(input),responseHeaders:input=>new Headers(input)};
 if(!isLocalTeacherQaOrigin(origin,port)||ephemeral!==true)throw Error('local_teacher_qa_requires_disposable_local_runtime');
 if(!db?.prepare||typeof dispatchFetch!=='function')throw Error('local_teacher_qa_runtime_missing');
 const expectedOrigin=new URL(origin).origin,nonce=token();
 let seedPromise=null;
 const local=url=>{try{const parsed=new URL(url);return parsed.origin===expectedOrigin&&isLocalTeacherQaOrigin(parsed.origin,port);}catch{return false;}};

 async function sessionFor(teacher){
  const access=token(),csrf=token();
  await db.prepare('INSERT INTO classroom_sessions (token_hash,teacher_id,csrf,expires_at) VALUES (?,?,?,?)').bind(hash(access),teacher.id,csrf,Date.now()+duration).run();
  return {access,csrf};
 }
 async function api(path,{method='GET',session,data}={}){
  const response=await dispatchFetch(expectedOrigin+'/api/classroom'+path,{method,redirect:'manual',headers:{Origin:expectedOrigin,'Sec-Fetch-Site':'same-origin',...(session?{Cookie:'__Host-nafs_teacher='+session.access,'X-CSRF-Token':session.csrf}:{}),...(data===undefined?{}:{'Content-Type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)})});
  let body;try{body=await response.json();}catch{throw Error('local_teacher_qa_invalid_application_response');}
  if(!response.ok)throw Error('local_teacher_qa_application_rejected:'+response.status+':'+String(body?.error||'unknown'));
  return {body,headers:response.headers};
 }
 async function seed(){
  if(seedPromise)return seedPromise;
  seedPromise=(async()=>{
   const now=Date.now();
   for(const teacher of (planQa?[...teachers,planOwner]:teachers)){
    await db.prepare('INSERT OR IGNORE INTO classroom_teachers (id,google_sub,email,name,school,created_at) VALUES (?,?,?,?,?,?)').bind(teacher.id,'local-qa-'+teacher.id,teacher.email,teacher.name,school,now).run();
    await db.prepare('INSERT OR REPLACE INTO classroom_access (email,expires_at,granted_by,updated_at) VALUES (?,?,?,?)').bind(teacher.email,now+duration,'local-qa-fixture-only',now).run();
   }
   const sessions=await Promise.all(teachers.map(sessionFor));
   const catalogue=(await api('/catalog?grade=g3&subject=math',{session:sessions[0]})).body;
   if(!Array.isArray(catalogue.questions)||catalogue.questions.length<3)throw Error('local_teacher_qa_catalogue_insufficient');
   const questionIds=catalogue.questions.slice(0,3).map(question=>question.id);
   const assignments=[];
   for(let index=0;index<teachers.length;index++){
    const result=await api('/assignments',{method:'POST',session:sessions[index],data:{requestId:hash('local-qa-assignment-'+index).slice(0,32),title:index?'اختبار حساب الفحص ب — عزل البيانات':'اختبار الفحص المحلي — رحلة المعلم والطالب',className:'الثالث أ — بيانات تجريبية',grade:'g3',subject:'math',kind:'test',questionIds,activities:[],students:[],joinMode:'name',dueAt:null}});
    const url=new URL(result.body.url);if(url.origin!==expectedOrigin)throw Error('local_teacher_qa_assignment_origin_changed');
    const shareCode=/^#join\/([a-f0-9]{36})$/.exec(url.hash)?.[1]||/^\/s\/([a-f0-9]{36})$/.exec(url.pathname)?.[1];
    if(!shareCode)throw Error('local_teacher_qa_assignment_link_invalid');
    assignments.push({id:result.body.id,url:url.pathname+url.hash,shareCode});
   }
   const attemptToken=token();
   // Use the real join endpoint, rather than inserting a fabricated submission.
   const join=await api('/join',{method:'POST',data:{shareCode:assignments[0].shareCode,name:'طالب الفحص المحلي',attemptToken}});
   const studentToken=readStudentCookie(join.headers);
   return {assignments,attemptToken,studentToken};
  })();
  try{return await seedPromise;}catch(error){seedPromise=null;throw error;}
 }
 function readStudentCookie(input){const set=input.getSetCookie();const matching=set.find(value=>value.startsWith('__Host-nafs_student='));const value=matching?.split(';')[0].split('=')[1];if(!/^[a-f0-9]{64}$/.test(value||''))throw Error('local_teacher_qa_student_session_missing');return value;}
 function page(state){
  const form=(action,label,sub='')=>`<form method="post" action="${SESSION_ROUTE}"><input type="hidden" name="nonce" value="${nonce}"><button name="action" value="${action}"><strong>${label}</strong>${sub?`<small>${sub}</small>`:''}</button></form>`;
  const ownerForm=planQa?form('plan-owner','فتح حساب الإدارة والمالك التجريبي','معاينة لوحة الإدارة (/admin) ورموز المعلمين (/admin/activation) واستحقاقات المدارس (/plans)'):'';
  return `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>وِساع — حسابات المعاينة المحلية</title><style>*{box-sizing:border-box}body{font:16px/1.8 system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;margin:0;background:#f2f8fa;color:#132b35}main{max-width:780px;margin:32px auto;padding:28px;background:#fff;border:1px solid #d5e6eb;border-radius:22px;box-shadow:0 14px 36px -16px rgba(19,43,53,.12)}h1{font-size:26px;margin:0 0 10px;color:#132b35}.warning{border:1px solid #e7b97a;padding:14px 18px;background:#fff7ea;color:#5c3705;border-radius:14px;font-size:14.5px}form{margin:12px 0}button,a{font:inherit}button{width:100%;min-height:56px;padding:12px 18px;background:#156674;color:#fff;border:0;border-radius:14px;cursor:pointer;display:flex;flex-direction:column;align-items:flex-start;gap:2px;text-align:right}button:hover{background:#0f4f5b}button small{font-size:13px;opacity:.9;font-weight:400}button[value="guest"]{background:#eef6f8;color:#132b35;border:1px solid #cde1e8}button:focus-visible,a:focus-visible{outline:3px solid #9e4b08;outline-offset:3px}.links{display:flex;flex-wrap:wrap;gap:10px 18px;margin-top:18px;padding-top:16px;border-top:1px solid #dfedf1}a{color:#156674;font-weight:600;overflow-wrap:anywhere}</style><main><h1>حسابات الفحص — معاينة وِساع المحلية</h1><p class="warning"><strong>هذه محاكاة للهوية فقط.</strong> الواجهة والخادم وقاعدة البيانات المحلية حقيقية، لكن جميع الأسماء والتكليفات تجريبية. لا تثبت هذه التجربة دخول Google أو حساب أنس أو الهوية المستضافة. لا بيانات إنتاج ولا نشر ولا مزوّد ذكاء اصطناعي حقيقي.</p><p>اختر الدور المطلوب لتجربة المنصة فورًا بضغطة واحدة (تنتهي الجلسة المحلية خلال ساعتين، وتغيير الدور لا يحذف النتائج):</p>${form('teacher-a','فتح حساب معلم الفحص أ (مفعّل بالكامل)','تجربة لوحة المعلم، إنشاء تكليف وQR، المساعد الذكي، بنك المعلم، وملف المدرسة')}${form('teacher-b','فتح حساب معلم الفحص ب — اختبار عزل البيانات','التحقق من عدم ظهور تكليفات أو نتائج المعلم الأول لدى معلم آخر')}${ownerForm}${form('student','فتح تجربة الطالب في التكليف الصفي','تجربة شاشة حل الاختبار المرسل من المعلم ورؤية النتيجة')}${form('guest','الخروج إلى وضع الزائر (بدون تسجيل دخول)','معاينة الرئيسية والتدريب المجاني ووضع عدم الاتصال')}<div class="links"><a href="/wisaa/home">الرئيسية في وِساع</a><a href="/wisaa/create">إنشاء اختبار</a><a href="/wisaa/library">مكتبتي</a><a href="/">العودة للرئيسية (مسار نافس)</a><a href="/classroom">لوحة المعلم</a><a href="/school-readiness#school-portfolio">ملف نافس المدرسي (١٤ قسمًا)</a><a href="${safe(state.assignments[0].url)}">رابط التكليف التجريبي</a><a href="/qa-mobile.html">فحص شاشات الجوال</a></div></main></html>`;
 }
 async function handle(request){
  const url=new URL(request.url),isQaRoute=[LOCAL_TEACHER_QA_PAGE,SESSION_ROUTE].includes(url.pathname);
  if(!isQaRoute){
   if(local(url)&&['/api/classroom/auth/start','/api/classroom/auth/callback'].includes(url.pathname))return error(403,'local_qa_no_google_login_use_qa_teacher_page');
   return null;
  }
  if(!local(url)||url.search||url.username||url.password)return error(404,'Not found');
  if(url.pathname===LOCAL_TEACHER_QA_PAGE){
   if(!['GET','HEAD'].includes(request.method))return error(405,'Method not allowed');
   const state=await seed();return new Response(request.method==='HEAD'?null:page(state),{headers:headers({'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"})});
  }
  if(request.method!=='POST')return error(405,'Method not allowed');
  if(request.headers.get('Origin')!==expectedOrigin||request.headers.get('Sec-Fetch-Site')==='cross-site')return error(403,'local_qa_origin_rejected');
  if(request.headers.get('Content-Type')?.split(';')[0].trim()!=='application/x-www-form-urlencoded')return error(415,'local_qa_form_required');
  const bytes=await request.arrayBuffer();if(bytes.byteLength>1024)return error(413,'local_qa_body_too_large');
  const fields=new URLSearchParams(new TextDecoder().decode(bytes));
  if([...fields.keys()].sort().join(',')!=='action,nonce'||!sameToken(fields.get('nonce'),nonce))return error(403,'local_qa_csrf_rejected');
  const action=fields.get('action');if(!['teacher-a','teacher-b','student','guest'].includes(action)&&!(planQa&&action==='plan-owner'))return error(400,'local_qa_unknown_fixture_role');
  const state=await seed(),out=headers({Location:action==='guest'?'/wisaa/home':action==='student'?'/classroom#student':action==='plan-owner'?'/plans':'/wisaa/home'});
  for(const pair of String(request.headers.get('Cookie')||'').split(';')) {
   const name=pair.trim().split('=')[0];if(localExamCookiePattern.test(name))out.append('Set-Cookie',cookie(name,'',expectedOrigin,0));
  }
  for(const[canonical,name]of Object.entries(cookieNames))if(action==='guest'||canonical==='__Host-wisaa_learner'||canonical==='__Host-wisaa_live'||canonical==='__Host-wisaa_guardian'||(action==='student'?canonical==='__Host-nafs_teacher':canonical==='__Host-nafs_student'))out.append('Set-Cookie',cookie(name,'',expectedOrigin,0));
  if(action.startsWith('teacher-')||action==='plan-owner'){const session=await sessionFor(action==='plan-owner'?planOwner:teachers[action==='teacher-a'?0:1]);out.append('Set-Cookie',cookie(cookieNames['__Host-nafs_teacher'],session.access,expectedOrigin));}
  if(action==='student'){
   const join=await api('/join',{method:'POST',data:{shareCode:state.assignments[0].shareCode,name:'طالب الفحص المحلي',attemptToken:state.attemptToken}});
   out.append('Set-Cookie',cookie(cookieNames['__Host-nafs_student'],readStudentCookie(join.headers),expectedOrigin));
  }
  return new Response(null,{status:303,headers:out});
 }
 function requestHeaders(input,{url}={}){
  const result=new Headers(input);if(!local(url))return result;
  const original=result.get('Cookie')||'',reserved=new Set([...Object.keys(cookieNames),...Object.values(cookieNames)]);
  const values=original.split(';').map(value=>value.trim()).filter(value=>value&&!reserved.has(value.split('=')[0])&&!examCookiePattern.test(value.split('=')[0])&&!localExamCookiePattern.test(value.split('=')[0]));
  for(const[canonical,qa]of Object.entries(cookieNames)){const value=parseCookie(original,qa);if(/^[a-f0-9]{64}$/.test(value))values.push(canonical+'='+value);}
  for(const pair of original.split(';')) {
   const name=pair.trim().split('=')[0],match=localExamCookiePattern.exec(name);if(!match)continue;
   const value=parseCookie(original,name);if(/^[a-f0-9]{64}$/.test(value))values.push('__Secure-wisaa_exam_'+match[1]+'='+value);
  }
  if(values.length)result.set('Cookie',values.join('; '));else result.delete('Cookie');
  return result;
 }
 function responseHeaders(input,{url}={}){
  const result=new Headers(input);if(!local(url))return result;
  const values=result.getSetCookie();result.delete('Set-Cookie');
  for(const value of values){const name=value.split('=')[0],exam=examCookiePattern.exec(name);
   if(exam){const content=value.split(';')[0].slice(name.length+1),seconds=/;\s*Max-Age=(\d+)/i.exec(value)?.[1];result.append('Set-Cookie',cookie('wisaa_local_qa_exam_'+exam[1],content,expectedOrigin,seconds==='0'?0:duration/1000));continue;}
   if(!cookieNames[name]){result.append('Set-Cookie',value);continue;}
   const content=value.split(';')[0].slice(name.length+1),seconds=/;\s*Max-Age=(\d+)/i.exec(value)?.[1];
   result.append('Set-Cookie',cookie(cookieNames[name],content,expectedOrigin,seconds==='0'?0:duration/1000));
  }
  const cc=result.get('Cache-Control')||'';
  const path=url?new URL(url).pathname:'';
  const ct=(result.get('Content-Type')||'').toLowerCase();
  const isDynamic=ct.includes('text/html')||!cc.startsWith('public,')||values.length>0||path.startsWith('/api/')||path.startsWith('/qa-')||path.startsWith('/__');
  result.set('X-Local-Teacher-QA',LOCAL_TEACHER_QA_MARKER);
  if(isDynamic)result.set('Cache-Control','no-store');
  return result;
 }
 return {enabled:true,handle,requestHeaders,responseHeaders};
}
