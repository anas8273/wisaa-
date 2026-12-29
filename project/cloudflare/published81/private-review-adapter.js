import {SAMPLE_PATH,privateTeacherSample,canUseTeacherSample} from './wisaa/private-teacher-sample.mjs';
import {withEnv} from 'cloudflare:workers';
import {reviewDatabase} from './review81-database.js';
import {privateReviewClient,patchPrivateReviewClassroomClient,patchPrivateReviewEasyClient} from './private-review-client.js';
import {privateReviewAI} from './private-review-ai.js';
import {bootstrapReviewCounters} from './review81-seeds.js';
import {reviewPdfResponse} from './review-pdf.js';
import {sharedReviewAssetResponse} from './private-review-assets.js';
import {privateReviewErrorResponse} from './private-review-errors.js';
export {reviewDatabase,prefixReviewSql} from './review81-database.js';

const CANONICAL='https://upgrade-nafes.top';
const STUDENT_COOKIE='__Host-review81_student_v2',VISITOR_COOKIE='review81-visitor-v1';
const WISAA_LEARNER_COOKIE='__Host-review81_wisaa_learner',WISAA_LIVE_COOKIE='__Host-review81_wisaa_live',WISAA_GUARDIAN_COOKIE='__Host-review81_wisaa_guardian';
const rewriteReviewCookie=(line,from,to,userKeyPrefix='')=>{const[pair,...attrs]=line.split(';');const eq=pair.indexOf('=');const val=eq>=0?pair.slice(eq+1):'';const boundVal=val&&userKeyPrefix?userKeyPrefix+'.'+val:val;const kept=attrs.map(v=>v.trim()).filter(v=>!/^(?:domain|path|httponly|secure|samesite|partitioned)(?:=|$)/i.test(v));return[to+'='+boundVal,...kept,'Path=/','HttpOnly','Secure','SameSite=None','Partitioned'].join('; ');};
const unwrapBoundWisaaToken=(raw,userKey)=>{if(!raw)return '';const prefix=userKey.slice(0,16)+'.';if(!raw.startsWith(prefix))return '';const tok=raw.slice(prefix.length);return /^[a-f0-9]{64}$/.test(tok)?tok:'';};
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow, noarchive'};
const json=(value,status=200,extra={})=>Response.json(value,{status,headers:{...headers,...extra}});
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
const hash=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),n=>n.toString(16).padStart(2,'0')).join('');
function decoded(value){try{return decodeURIComponent(value||'');}catch{return '';}}
export function privateReviewIdentity(request){
 const uid=request.headers.get('oai-authenticated-user-id')?.trim();
 const email=(request.headers.get('oai-authenticated-user-email')||'').trim().toLowerCase();
 const rawName=request.headers.get('oai-authenticated-user-full-name')||'';
 const name=(request.headers.get('oai-authenticated-user-full-name-encoding')==='percent-encoded-utf-8'?decoded(rawName):rawName).trim();
 // These headers are accepted only behind the native Sites authenticated gateway.
 // There is no query/body/cookie fallback and no production Google identity claim.
 if(!uid||uid.length>512||/[\u0000-\u001f]/.test(uid)||!email||email.length>254||!email.includes('@'))return null;
 return {uid,email,name:name.slice(0,120)};
}
export function privateOwner(identity,env){
 // Owner access requires an explicit binding, even for previously provisioned accounts.
 const expected=typeof env?.REVIEW81_OWNER_EMAIL==='string'?env.REVIEW81_OWNER_EMAIL.trim().toLowerCase():'';
 return Boolean(expected.length<=254 && /^[^@\s]+@[^@\s]+$/.test(expected) && identity?.email===expected);
}
function cookie(request,name){const list=(request.headers.get('cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(name+'='));return list.length===1?list[0].slice(name.length+1):'';}
const REVIEW_MODE_PREFIX = 'native-private-review-mode:';
const REVIEW_MODES = new Set(['admin', 'free', 'premium', 'expired']);
function reviewMode(account, access) {
 if (account.role !== 'owner') return 'reviewer';
 const mode = access?.granted_by?.startsWith(REVIEW_MODE_PREFIX) ? access.granted_by.slice(REVIEW_MODE_PREFIX.length) : 'admin';
 return REVIEW_MODES.has(mode) ? mode : 'admin';
}
function studentCookie(line) {
 const [pair,...attributes] = line.split(';');
 const retained = attributes.map(value=>value.trim()).filter(value=>!/^(?:domain|path|httponly|secure|samesite|partitioned)(?:=|$)/i.test(value));
 // A versioned cookie avoids collisions with legacy unpartitioned sessions.
 // Each top-level context receives its own cookie, bound again to the Sites UID.
 return [pair.replace(/^__Host-nafs_student=/,STUDENT_COOKIE+'='),...retained,'Path=/','HttpOnly','Secure','SameSite=None','Partitioned'].join('; ');
}
const clearStudent=()=>studentCookie(`${STUDENT_COOKIE}=; Max-Age=0`);
const clearWisaaCookies=()=>[
  rewriteReviewCookie('__Host-wisaa_learner=; Max-Age=0','__Host-wisaa_learner',WISAA_LEARNER_COOKIE),
  rewriteReviewCookie('__Host-wisaa_live=; Max-Age=0','__Host-wisaa_live',WISAA_LIVE_COOKIE),
  rewriteReviewCookie('__Host-wisaa_guardian=; Max-Age=0','__Host-wisaa_guardian',WISAA_GUARDIAN_COOKIE),
];
async function accountFor(db,identity,env){
 const userKey=await hash('native-sites-review81|'+identity.uid),teacherId=userKey.slice(0,32),email=userKey+'@native-sites.review.invalid',now=Date.now();
 await db.batch([
  db.prepare("INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET email=excluded.email").bind(teacherId,'native-sites-review81|'+userKey,email,identity.name||'مراجع المعاينة الخاصة','',now),
  db.prepare("INSERT INTO review81_native_accounts(user_key,teacher_id,email,display_name,secret,created_at,last_seen_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(user_key) DO UPDATE SET email=excluded.email,display_name=excluded.display_name,last_seen_at=excluded.last_seen_at").bind(userKey,teacherId,identity.email,identity.name,random(),now,now),
 ]);
 if(privateOwner(identity,env))await db.prepare("UPDATE review81_native_accounts SET role='owner' WHERE user_key=? AND NOT EXISTS(SELECT 1 FROM review81_native_accounts WHERE role='owner')").bind(userKey).run();
 const account=await db.prepare('SELECT user_key,teacher_id,role,secret FROM review81_native_accounts WHERE user_key=?').bind(userKey).first();
 const owner=privateOwner(identity,env)?await db.prepare("SELECT teacher_id FROM review81_native_accounts WHERE role='owner'").first():null;
 if(account.role==='owner' && !owner)account.role='reviewer';
 const token=await hash('review81-teacher-session|'+account.secret+'|'+userKey),csrf=await hash('review81-native-csrf|'+account.secret+'|'+userKey);
 await db.batch([
  db.prepare('INSERT INTO classroom_sessions(token_hash,teacher_id,csrf,expires_at) VALUES(?,?,?,?) ON CONFLICT(token_hash) DO UPDATE SET expires_at=excluded.expires_at').bind(await hash(token),teacherId,csrf,now+86400000),
  db.prepare("INSERT INTO classroom_access(email,expires_at,granted_by,updated_at) VALUES(?,?,?,?) ON CONFLICT(email) DO UPDATE SET expires_at=CASE WHEN classroom_access.granted_by IN ('native-private-review','native-private-review-mode:admin','native-private-review-mode:premium') THEN excluded.expires_at ELSE classroom_access.expires_at END").bind(email,now+86400000,'native-private-review',now),
 ]);
 const access = await db.prepare('SELECT expires_at,granted_by FROM classroom_access WHERE email=?').bind(email).first();
 return {...account,token,csrf,scope:teacherId,ownerId:owner?.teacher_id,reviewMode:reviewMode(account,access),email};
}
async function assertStudent(db,token,userKey){
 if(!/^[a-f0-9]{64}$/.test(token))return false;
 return !!await db.prepare('SELECT s.student_id FROM classroom_student_sessions s JOIN review81_native_student_owners o ON o.student_id=s.student_id WHERE s.token_hash=? AND s.expires_at>? AND o.user_key=?').bind(await hash(token),Date.now(),userKey).first();
}
async function boundedBody(request){
 if(Number(request.headers.get('Content-Length')||0)>65536)throw Object.assign(Error('too_large'),{status:413});
 const reader=request.body?.getReader();if(!reader)return {value:null,raw:''};let size=0,text='',decoder=new TextDecoder();
 for(;;){const v=await reader.read();if(v.done)break;size+=v.value.length;if(size>65536){await reader.cancel();throw Object.assign(Error('too_large'),{status:413});}text+=decoder.decode(v.value,{stream:true});}
 const raw=text+decoder.decode();try{return {value:JSON.parse(raw),raw};}catch{return {value:null,raw};}
}
function setCookies(response){return typeof response.headers.getSetCookie==='function'?response.headers.getSetCookie():response.headers.get('Set-Cookie')?[response.headers.get('Set-Cookie')]:[];}
function allowChatGptReviewFrame(headers){
 // The deployed product also serves top-level pages. Limit this exception to
 // authenticated review HTML and keep its script, object and child-frame rules.
 const policies=(headers.get('Content-Security-Policy')||'').split(',');
 const allowed="frame-ancestors 'self' https://chatgpt.com";
 headers.set('Content-Security-Policy',policies.map(policy=>{
  const directives=policy.split(';').map(value=>value.trim()).filter(Boolean);
  return [...directives.filter(value=>!/^frame-ancestors(?:\s|$)/i.test(value)),allowed].join('; ');
 }).join(', '));
 headers.delete('X-Frame-Options');
}
async function outbound(response,request,account,db){
 const url=new URL(request.url),h=new Headers(response.headers),cookies=setCookies(response);h.delete('Set-Cookie');
 for(const line of cookies){
  if(line.startsWith('__Host-nafs_student='))h.append('Set-Cookie',studentCookie(line));
  if(line.startsWith('nafs-visitor-v1='))h.append('Set-Cookie',line.replace('nafs-visitor-v1=',VISITOR_COOKIE+'='));
  if(line.startsWith('__Host-wisaa_learner='))h.append('Set-Cookie',rewriteReviewCookie(line,'__Host-wisaa_learner',WISAA_LEARNER_COOKIE,account.user_key.slice(0,16)));
  if(line.startsWith('__Host-wisaa_live='))h.append('Set-Cookie',rewriteReviewCookie(line,'__Host-wisaa_live',WISAA_LIVE_COOKIE,account.user_key.slice(0,16)));
  if(line.startsWith('__Host-wisaa_guardian='))h.append('Set-Cookie',rewriteReviewCookie(line,'__Host-wisaa_guardian',WISAA_GUARDIAN_COOKIE,account.user_key.slice(0,16)));
 }
 for(const[k,v]of Object.entries(headers))h.set(k,v);h.set('X-Nafs-Review-Scope',account.scope);h.set('X-Nafs-Review-Mode',account.reviewMode);
 const location=h.get('Location');if(location?.startsWith(CANONICAL))h.set('Location',url.origin+location.slice(CANONICAL.length));
 const type=h.get('content-type')||'';let body=response.body;
 if(response.ok&&type.includes('text/html')&&['GET','HEAD'].includes(request.method)&&url.pathname!=='/content-review')allowChatGptReviewFrame(h);
 if(request.method==='GET'&&response.ok&&['/classroom.js','/easy-client.js'].includes(url.pathname)&&/javascript/.test(type)){
  const code=await response.text();body=url.pathname==='/classroom.js'?patchPrivateReviewClassroomClient(code):patchPrivateReviewEasyClient(code);h.delete('Content-Length');h.delete('ETag');
 }else if(type.includes('application/json')){
  let text=await response.text();text=text.split(CANONICAL).join(url.origin);
  try{const value=JSON.parse(text);if(value&&typeof value==='object'&&!Array.isArray(value)){if(url.pathname==='/api/classroom/me'&&value.teacher){value.teacher.email=request.headers.get('oai-authenticated-user-email');value.nativeAuth='sites';value.reviewPreview=true;value.reviewMode=account.reviewMode;}text=JSON.stringify(value);}}catch{}
  body=text;h.delete('Content-Length');h.delete('ETag');
 }else if(type.includes('text/html')&&request.method==='GET'&&response.ok&&!['/terms','/terms.html','/classroom-privacy','/classroom-privacy.html'].includes(url.pathname)){
  h.delete('Content-Length');h.delete('ETag');
  // Native same-origin form navigation needs an Origin header. A blanket
  // no-referrer policy makes it null even for the PDF attachment POST.
  if(url.pathname!=='/content-review')h.set('Referrer-Policy','same-origin');
  // The browser generates the PDF, then submits it to its authenticated
  // attachment endpoint. No PDF is retained by that endpoint.
  body=(await response.text()).replaceAll('لا تُرسل للطباعة خارج جهازك.','يُجهّز PDF في جهازك، ويمرّ عند التنزيل عبر اتصال حسابك الآمن دون حفظ نسخة على الخادم.');
  if(['/help','/help.html'].includes(url.pathname))body=body.replaceAll('سجّل باستخدام Google','ادخل بحساب ChatGPT المسموح له في هذه المعاينة').replace('تسجيل الدخول باستخدام Google مخصص لحساب المعلم.','الدخول إلى هذه المعاينة الخاصة يتطلب حساب ChatGPT المسموح له، سواء للتجربة كمعلم أو كطالب.').replace('إنشاء التكليفات والنتائج والتقارير يحتاج إلى تفعيل إضافة لوحة المعلم من إدارة المنصة.','إنشاء التكليفات والنتائج والتقارير يتبع صلاحية المعلم المحددة لحسابك في المعاينة الخاصة.').replace('إذا لم يكن الحساب مفعّلًا، استخدم «إرسال طلب تفعيل للإدارة»، ثم «تحديث حالة التفعيل» بعد مراجعة الطلب. تسجيل الدخول وطلب التفعيل لا يسحبان أي مبلغ؛ الاتفاق على المدة والسعر يتم مع الإدارة.','يستطيع مالك المعاينة تجربة حالات الصلاحية من أدوات المراجعة المتاحة له. هذه تجربة خاصة بحساب ChatGPT؛ لا تختبر دخول Google أو دفع اشتراك فعلي.');
  const teacherTools=url.pathname==='/wisaa/create' && await canUseTeacherSample(db,account).catch(()=>false) ? '<meta name="wisaa-teacher-tools" content="enabled">' : '';
  // Keep the account bootstrap synchronous and before product JS. Never delay
  // charset detection or the document title on a second authenticated roundtrip.
  const bootstrap=`${teacherTools}<meta name="nafs-review-scope" content="${account.scope}"><meta name="nafs-review-mode" content="${account.reviewMode}"><script src="/review81-native.js"></script>`;
  const beforeTitle=body.match(/^([\s\S]*?<\/title>)/i)?.[1];
  const early=beforeTitle && !/<script\b|<\/head>/i.test(beforeTitle);
  if(early)body=beforeTitle+bootstrap+body.slice(beforeTitle.length);
  h.delete('Content-Encoding');h.delete('Last-Modified');
  const transformed=new HTMLRewriter().on('head',{element(e){if(!early)e.prepend(bootstrap,{html:true});}}).on('a[href]',{element(e){const href=e.getAttribute('href');if(href?.startsWith(CANONICAL))e.setAttribute('href',url.origin+href.slice(CANONICAL.length));}}).transform(new Response(body,{status:response.status,headers:h}));
  return new Response(await transformed.text(),{status:response.status,headers:h});
 }
 return new Response(body,{status:response.status,statusText:response.statusText,headers:h});
}
export async function privateReviewFetch(request,env,ctx,actual){
 const identity=privateReviewIdentity(request),url=new URL(request.url),path=url.pathname;
 if(!identity)return json({error:'private_sign_in_required',message:'يلزم تسجيل الدخول إلى المعاينة الخاصة.'},401);
 if(env.NAFS_REVIEW81_PRIVATE!=='1'||!env.DB){
  // Native Sites runtime configuration is separate from wrangler build vars.
  // Log only the missing binding/flag, never account headers or secret values.
  console.error(JSON.stringify({event:'private-review-config-missing',privateEnabled:env.NAFS_REVIEW81_PRIVATE==='1',databaseBound:!!env.DB}));
  return privateReviewErrorResponse(request,{error:'private_review_unavailable',message:'المعاينة غير جاهزة مؤقتًا. أعد المحاولة بعد قليل.'},503,{...headers,'Retry-After':'60'});
 }
 // Match the live domain's static-edge canonical URLs without depending on
 // native asset-first dispatch (all review assets are internally namespaced).
 if(['GET','HEAD'].includes(request.method)&&['/classroom.html','/help.html','/terms.html','/classroom-privacy.html'].includes(path))return new Response(null,{status:307,headers:{...headers,Location:path.slice(0,-5)+url.search}});
 if(!['GET','HEAD','OPTIONS'].includes(request.method)&&(request.headers.get('Origin')!==url.origin||request.headers.get('Sec-Fetch-Site')==='cross-site'))return json({error:'origin_rejected'},403);
 try{
  // Static code only. Identity, preview and binding checks must stay above.
  if(path==='/review81-native.js'){
   if(!['GET','HEAD'].includes(request.method))return json({error:'method_not_allowed'},405);
   return new Response(request.method==='HEAD'?null:privateReviewClient,{headers:{...headers,'Content-Type':'application/javascript; charset=utf-8'}});
  }
  if(path==='/assets/wisaa-visuals/wisaa-theme-boot.js'&&['GET','HEAD'].includes(request.method)){
   const js=await env.ASSETS.fetch(new Request(new URL(path,url)));
   const type=js.headers.get('Content-Type')||'';
   if(js.status===200&&/^(?:text|application)\/javascript(?:;|$)/i.test(type)){
    if(request.method==='HEAD')await js.body?.cancel();
    return new Response(request.method==='HEAD'?null:js.body,{headers:{...headers,'Content-Type':type}});
   }
   await js.body?.cancel();
  }
  const sharedAsset=await sharedReviewAssetResponse(request,env);
  if(sharedAsset)return sharedAsset;
  const db=reviewDatabase(env.DB);await bootstrapReviewCounters(db);const account=await accountFor(db,identity,env);
  const pdfResponse = await reviewPdfResponse(request, env, account);
  if (pdfResponse) return pdfResponse;
  const context={scope:account.scope,csrf:account.csrf,teacherId:account.teacher_id,preview:true,nativeAuth:'sites',reviewMode:account.reviewMode,canChangeReviewMode:account.role==='owner'};
  if (path === '/review-mode') {
   if (request.method !== 'POST') return json({error:'method_not_allowed'},405);
   if (account.role !== 'owner') return json({error:'owner_required'},403);
   if (request.headers.get('X-CSRF-Token') !== account.csrf) return json({error:'csrf_rejected'},403);
   const {value} = await boundedBody(request);
   if (!value || Object.keys(value).length !== 1 || !REVIEW_MODES.has(value.mode)) return json({error:'invalid_review_mode'},400);
   const now = Date.now();
   const expiresAt = value.mode === 'free' ? 0 : value.mode === 'expired' ? now - 86400000 : now + 86400000;
   await db.prepare('UPDATE classroom_access SET expires_at=?,granted_by=?,updated_at=? WHERE email=?').bind(expiresAt,REVIEW_MODE_PREFIX+value.mode,now,account.email).run();
   return json({ok:true,reviewMode:value.mode});
  }
  if(path==='/review-context')return request.method==='GET'?json(context,200,{'X-Nafs-Review-Scope':account.scope}):json({error:'method_not_allowed'},405);
  if(path.startsWith('/api/classroom/auth/'))return json({error:'native_private_sign_in',message:'تستخدم المعاينة الخاصة دخول ChatGPT/Sites. دخول Google خاص بالمنصة العامة.'},403);
  if(path==='/api/classroom/status')return json({enabled:true,googleConfigured:false,nativeAuth:'sites',preview:true,siteUserScope:account.scope},200,{'X-Nafs-Review-Scope':account.scope});
  const studentToken=cookie(request,STUDENT_COOKIE),validStudent=await assertStudent(db,studentToken,account.user_key);
  if(path.startsWith('/api/classroom/student')&&!validStudent)return json({error:'student_identity_changed',message:'أعد الدخول إلى الاختبار بحسابك الحالي.'},401,{'Set-Cookie':clearStudent(),'X-Nafs-Review-Scope':account.scope});
  if(path==='/api/classroom/logout'&&request.method==='POST'){
   if(request.headers.get('X-CSRF-Token')!==account.csrf)return json({error:'csrf_rejected'},403);
   const rawWisaaLearner=cookie(request,WISAA_LEARNER_COOKIE),rawWisaaLive=cookie(request,WISAA_LIVE_COOKIE),rawWisaaGuardian=cookie(request,WISAA_GUARDIAN_COOKIE);
   const tokLearner=unwrapBoundWisaaToken(rawWisaaLearner,account.user_key),tokLive=unwrapBoundWisaaToken(rawWisaaLive,account.user_key),tokGuardian=unwrapBoundWisaaToken(rawWisaaGuardian,account.user_key);
   const stmts=[
    db.prepare('UPDATE review81_native_accounts SET secret=? WHERE user_key=?').bind(random(),account.user_key),
    db.prepare('DELETE FROM classroom_sessions WHERE teacher_id=?').bind(account.teacher_id),
    db.prepare('DELETE FROM classroom_student_sessions WHERE student_id IN (SELECT student_id FROM review81_native_student_owners WHERE user_key=?)').bind(account.user_key),
   ];
   // Revoke all presented, identity-bound sessions in the same transaction as logout.
   if(tokLearner){stmts.push(db.prepare('UPDATE wisaa_learners SET token_hash=? WHERE token_hash=?').bind(await hash('revoked|'+random()),await hash(tokLearner)));}
   if(tokLive){stmts.push(db.prepare('UPDATE wisaa_live_participants SET token_hash=? WHERE token_hash=?').bind(await hash('revoked|'+random()),await hash(tokLive)));}
   if(tokGuardian){const nowTs=Date.now();stmts.push(db.prepare('UPDATE wisaa_family_links SET guardian_token_hash=NULL, revoked_at=COALESCE(revoked_at,?), updated_at=? WHERE guardian_token_hash=?').bind(nowTs,nowTs,await hash(tokGuardian)));}
   await db.batch(stmts);
   const logoutHeaders=new Headers({...headers,'X-Nafs-Review-Scope':account.scope});
   logoutHeaders.append('Set-Cookie',clearStudent());
   if(rawWisaaLearner)logoutHeaders.append('Set-Cookie',clearWisaaCookies()[0]);
   if(rawWisaaLive)logoutHeaders.append('Set-Cookie',clearWisaaCookies()[1]);
   if(rawWisaaGuardian)logoutHeaders.append('Set-Cookie',clearWisaaCookies()[2]);
   return Response.json({ok:true,nativeAuth:'sites'},{status:200,headers:logoutHeaders});
  }
  // Original Google configuration gates require non-empty values. These are
  // explicit non-secret markers; OAuth routes above never reach the kernel.
  const owner=account.ownerId?await db.prepare('SELECT t.email,a.granted_by FROM classroom_teachers t LEFT JOIN classroom_access a ON a.email=t.email WHERE t.id=?').bind(account.ownerId).first():null;
  const ownerIsTeacher = owner?.granted_by?.startsWith(REVIEW_MODE_PREFIX) && owner.granted_by !== REVIEW_MODE_PREFIX + 'admin';
  const ai=privateReviewAI(env);
  const isolated={...env,DB:db,AI:ai,CLASSROOM_AI_ENABLED:ai?'1':'0',CLASSROOM_ENABLED:'1',CLASSROOM_ORIGIN:CANONICAL,CLASSROOM_ADMIN_EMAIL:ownerIsTeacher?'no-owner@native-sites.review.invalid':owner?.email||'no-owner@native-sites.review.invalid',GOOGLE_CLIENT_ID:'native-private-review-no-oauth',GOOGLE_CLIENT_SECRET:'native-private-review-no-oauth'};
  const internalUrl=new URL(CANONICAL);internalUrl.pathname=url.pathname;internalUrl.search=url.search;
  const wisaaLearner=unwrapBoundWisaaToken(cookie(request,WISAA_LEARNER_COOKIE),account.user_key),wisaaLive=unwrapBoundWisaaToken(cookie(request,WISAA_LIVE_COOKIE),account.user_key),wisaaGuardian=unwrapBoundWisaaToken(cookie(request,WISAA_GUARDIAN_COOKIE),account.user_key);
  // An authenticated account may recover its notebook in a new session, but
  // a revoked cookie must not be treated as an implicit fresh login.
  if(path.startsWith('/api/wisaa/learn/') && path!=='/api/wisaa/learn/start' && cookie(request,WISAA_LEARNER_COOKIE)) {
    const valid=wisaaLearner && await db.prepare('SELECT id FROM wisaa_learners WHERE token_hash=?').bind(await hash(wisaaLearner)).first();
    if(!valid)return json({error:'learner_session_required',message:'انتهت جلسة التعلّم. ابدأ جلسة جديدة.'},401,{'Set-Cookie':clearWisaaCookies()[0]});
  }
  const inputHeaders=new Headers(request.headers);inputHeaders.delete('Authorization');inputHeaders.delete('Cookie');inputHeaders.set('Cookie','__Host-nafs_teacher='+account.token+(validStudent?'; __Host-nafs_student='+studentToken:'')+(cookie(request,VISITOR_COOKIE)?'; nafs-visitor-v1='+cookie(request,VISITOR_COOKIE):'')+(wisaaLearner?'; __Host-wisaa_learner='+wisaaLearner:'')+(wisaaLive?'; __Host-wisaa_live='+wisaaLive:'')+(wisaaGuardian?'; __Host-wisaa_guardian='+wisaaGuardian:''));
  if(inputHeaders.has('Origin'))inputHeaders.set('Origin',CANONICAL);
  let body;
  if(request.method==='POST'&&(path==='/api/classroom/join'||path==='/api/classroom/student/logout')){
   const parsed=await boundedBody(request),value=parsed.value;body=parsed.raw;inputHeaders.delete('Content-Length');if(value?.attemptToken&&typeof value.attemptToken==='string'&&/^[a-f0-9]{64}$/.test(value.attemptToken)){value.attemptToken=await hash('review81-join|'+account.user_key+'|'+value.attemptToken);body=JSON.stringify(value);}
  }
  const internal=new Request(internalUrl,{method:request.method,headers:inputHeaders,...(!['GET','HEAD'].includes(request.method)?{body:body??request.body,duplex:'half'}:{})});
  const response=await withEnv(isolated,()=>path===SAMPLE_PATH
    ? privateTeacherSample(request,internal,isolated,ctx,actual,account)
    : actual.fetch(internal,isolated,ctx));
  if(path==='/api/classroom/join'&&request.method==='POST'&&response.ok){
   const token=setCookies(response).find(v=>v.startsWith('__Host-nafs_student='))?.split(';')[0].slice('__Host-nafs_student='.length),value=await response.clone().json(),studentId=value?.student?.id;
   if(!token||!studentId)return json({error:'student_identity_unverified'},503,{'Set-Cookie':clearStudent()});
   await db.prepare('INSERT INTO review81_native_student_owners(student_id,user_key,claimed_at) SELECT student_id,?,? FROM classroom_student_sessions WHERE token_hash=? AND student_id=? AND expires_at>? ON CONFLICT(student_id) DO NOTHING').bind(account.user_key,Date.now(),await hash(token),studentId,Date.now()).run();
   if(!await assertStudent(db,token,account.user_key)){await db.prepare('DELETE FROM classroom_student_sessions WHERE token_hash=?').bind(await hash(token)).run();return json({error:'student_identity_changed',message:'هذا الدخول مرتبط بحساب آخر. اطلب من المعلم إعادة إصدار رمز الطالب.'},403,{'Set-Cookie':clearStudent(),'X-Nafs-Review-Scope':account.scope});}
  }
  return await outbound(response,request,account,db);
 }catch(error){if(error?.status===413)return json({error:'too_large'},413);console.error(JSON.stringify({event:'private-review-error',path,code:error?.message||'unavailable'}));return privateReviewErrorResponse(request,{error:'private_review_unavailable',message:'تعذّر تحميل المعاينة الخاصة. أعد المحاولة.'},error?.status||503,headers);}
}
