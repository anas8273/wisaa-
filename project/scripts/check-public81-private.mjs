import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {review81Statements} from './generate-review81-schema.mjs';
import {prefixReviewSql} from '../cloudflare/published81/review81-database.js';
import {privateReviewClient} from '../cloudflare/published81/private-review-client.js';
import vm from 'node:vm';
const origin='https://private-review.test',output=resolve(process.argv[2]||'.sites-runtime/public81/private-qa.json'),checks=[];
const hash=value=>createHash('sha256').update(value).digest('hex'),random=()=>randomBytes(32).toString('hex');
const manifest=JSON.parse(await readFile('cloudflare/published81/module-manifest.json','utf8'));
for(const row of manifest)assert.equal(hash(await readFile('cloudflare/published81/modules/'+row.name)),row.sha256,row.name);
const compiled=await build({stdin:{contents:`import actual from './cloudflare/published81/modules/growth-entry.js';import {privateReviewFetch} from './cloudflare/published81/private-review-adapter.js';export default{fetch(r,e,c){return privateReviewFetch(r,e,c,actual)}};`,resolveDir:process.cwd()},bundle:true,write:false,format:'esm',platform:'browser',external:['cloudflare:workers']});
const mf=new Miniflare({cf:false,telemetry:{enabled:false},modules:true,script:compiled.outputFiles[0].text,compatibilityDate:'2026-05-22',d1Databases:{DB:'public81-private-isolated-fixture'},bindings:{NAFS_REVIEW81_PRIVATE:'1',REVIEW81_OWNER_EMAIL:'owner@example.test'},serviceBindings:{ASSETS:async request=>new Response(new URL(request.url).pathname==='/help'?await readFile('cloudflare/published81/static-overrides/help.html','utf8'):'<!doctype html><html lang="ar" dir="rtl"><head><title>نافس</title></head><body><main>معاينة</main></body></html>',{headers:{'Content-Type':'text/html; charset=utf-8'}})}});
const db=await mf.getD1Database('DB');
const owner={uid:'native-fixture-owner',email:'owner@example.test',name:'مالك المعاينة'},a={uid:'native-fixture-a',email:'a@example.test',name:'مراجع أ'},b={uid:'native-fixture-b',email:'b@example.test',name:'مراجع ب'};
async function req(path,{identity=owner,method='GET',data,csrf,cookie,from=origin,extra={}}={}){
 const response=await mf.dispatchFetch(origin+path,{method,headers:{...(identity?{'oai-authenticated-user-id':identity.uid,'oai-authenticated-user-email':identity.email,'oai-authenticated-user-full-name':encodeURIComponent(identity.name),'oai-authenticated-user-full-name-encoding':'percent-encoded-utf-8'}:{}),Origin:from,'Sec-Fetch-Site':'same-origin','Sec-Fetch-Mode':'cors',...(csrf?{'X-CSRF-Token':csrf}:{}),...(cookie?{Cookie:cookie}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{}),...extra},...(data!==undefined?{body:JSON.stringify(data)}:{})});
 const text=await response.text();let body;try{body=JSON.parse(text);}catch{body=text;}return {status:response.status,body,headers:response.headers};
}
const expect=async(promise,status,code)=>{const r=await promise;assert.equal(r.status,status,JSON.stringify(r.body));if(code)assert.equal(r.body.error,code);return r;};
const read=(path,identity=owner,cookie)=>req('/api/classroom'+path,{identity,cookie});
const post=(path,data,identity=owner,csrf,cookie)=>req('/api/classroom'+path,{identity,method:'POST',data,csrf,cookie});
function assertStudentCookie(response, cleared=false) {
 const line=response.headers.get('Set-Cookie');
 assert(line?.startsWith('__Host-review81_student_v2='));
 const attributes=line.split(';').slice(1).map(value=>value.trim().toLowerCase());
 for(const value of ['path=/','httponly','secure','samesite=none','partitioned'])assert.equal(attributes.filter(attribute=>attribute===value).length,1,line);
 assert(!attributes.some(value=>value.startsWith('domain=')));
 if(cleared){assert.equal(line.split(';')[0],'__Host-review81_student_v2=');assert(attributes.includes('max-age=0'));}
 return line.split(';')[0];
}
function browserFixture(initialMode='admin'){
 const scope='a'.repeat(32),elements=new Map(),events=new Map(),documentEvents=new Map(),requests=[],timers=new Map(),state={scope,status:200,offline:false,reloads:0,next:null,mode:initialMode};
 const windowEvents=new EventTarget();
 let timerId=0;
 class Node{constructor(){this.children=[];this.dataset={};this.textContent='';this.id='';this.style={};this.attributes={};}setAttribute(name,value){this.attributes[name]=value;}append(...nodes){this.children.push(...nodes);for(const node of nodes)if(node.id)elements.set(node.id,node);}prepend(...nodes){this.children.unshift(...nodes);}replaceChildren(...nodes){this.children=[];this.append(...nodes);}remove(){if(this.id)elements.delete(this.id);}}
 class Store{constructor(){this.map=new Map();}get length(){return this.map.size;}getItem(k){return this.map.get(String(k))??null;}setItem(k,v){this.map.set(String(k),String(v));}removeItem(k){this.map.delete(String(k));}clear(){this.map.clear();}key(i){return [...this.map.keys()][i]??null;}}
 const localStorage=new Store(),sessionStorage=new Store(),document={hidden:false,head:new Node(),body:new Node(),documentElement:new Node(),querySelectorAll:()=>[],querySelector:selector=>({content:selector.includes('nafs-review-mode')?initialMode:scope}),createElement:()=>new Node(),getElementById:id=>elements.get(id)||null,addEventListener:(name,fn)=>documentEvents.set(name,fn)};
 localStorage.setItem('legacy-private23','untouched');localStorage.setItem('review81:'+'b'.repeat(32)+':attempt','WORK_B');
 const location={href:origin+'/classroom#student',origin,pathname:'/classroom',hash:'#student',reload(){state.reloads++;},assign(value){state.assigned=value;}};
 const c={console,URL,Event,AbortController,setTimeout:(fn,ms)=>{const id=++timerId;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id),Storage:Store,localStorage,sessionStorage,document,location,addEventListener:(name,fn)=>{events.set(name,[...(events.get(name)||[]),fn]);windowEvents.addEventListener(name,fn);},dispatchEvent:event=>windowEvents.dispatchEvent(event)};c.window=c;
 c.fetch=async(input,options={})=>{requests.push({input,options});if(state.next){const next=state.next;state.next=null;return next;}if(state.offline)throw Error('offline');return {ok:state.status===200,status:state.status,headers:{get:name=>name==='X-Nafs-Review-Scope'?state.scope:name==='X-Nafs-Review-Mode'?state.mode:null},json:async()=>({scope:state.scope,csrf:'csrf',teacherId:'id',reviewMode:state.mode})};};
 vm.runInContext(privateReviewClient,vm.createContext(c),{filename:'actual-private-review-client.js'});
 return {c,state,requests,localStorage,sessionStorage,elements,timers,expire:()=>{for(const {fn} of [...timers.values()])fn();},ready:()=>documentEvents.get('DOMContentLoaded')?.(),event:async name=>{const event=new Event(name);Object.defineProperty(event,'persisted',{value:true});await Promise.all((events.get(name)||[]).map(fn=>fn(event)));await new Promise(resolve=>setImmediate(resolve));},visibility:async hidden=>{document.hidden=hidden;documentEvents.get('visibilitychange')?.();await new Promise(resolve=>setImmediate(resolve));}};
}
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const turn=()=>new Promise(resolve=>setImmediate(resolve));
const browserResponse=(scope='a'.repeat(32),status=200)=>({ok:status===200,status,headers:{get:name=>name==='X-Nafs-Review-Scope'?scope:null},json:async()=>({scope})});
try{
 const {statements,counts}=await review81Statements({includeSeeds:true});assert.deepEqual(counts,{baselineTables:32,baselineIndexes:20,baselineTriggers:4});
 for(const sql of statements)await db.prepare(sql).run();
 const objects=(await db.prepare("SELECT name,type FROM sqlite_master WHERE name LIKE 'review81_%'").all()).results;
 assert.equal(objects.filter(o=>o.type==='table').length,37);assert.equal(objects.filter(o=>o.type==='trigger').length,5);
 await db.prepare('CREATE TABLE classroom_teachers(id TEXT PRIMARY KEY, sentinel TEXT)').run();await db.prepare("INSERT INTO classroom_teachers VALUES('legacy-private23','untouched')").run();
 await db.prepare('CREATE TABLE site_users(user_key TEXT PRIMARY KEY,first_seen_at INTEGER,last_seen_at INTEGER)').run();await db.prepare("INSERT INTO site_users VALUES('legacy-private23',1,1)").run();
 assert.equal(prefixReviewSql("SELECT * FROM classroom_teachers WHERE name='classroom_teachers' -- classroom_teachers\n"),"SELECT * FROM review81_classroom_teachers WHERE name='classroom_teachers' -- classroom_teachers\n");
 checks.push('Actual 32-table/20-index/4-trigger metadata plus content-quality and native-only tables create a separate review81_ namespace; SQL literals and comments stay intact');
 await expect(req('/review-context',{identity:null}),401,'private_sign_in_required');await expect(req('/?uid=test',{identity:null}),401);await expect(req('/classroom',{identity:{uid:'',email:'owner@example.test',name:'forged'}}),401);
 const fresh=await Promise.all([req('/review-context'),read('/me'),read('/status')]);fresh.forEach(r=>assert.equal(r.status,200,JSON.stringify(r.body)));
 const context=fresh[0].body,me=fresh[1].body;assert.equal(me.csrf,context.csrf);assert.equal(me.teacher.admin,true);assert.equal(me.nativeAuth,'sites');assert.equal(fresh[2].body.googleConfigured,false);
 assert(!JSON.stringify(fresh).includes('native-private-review-no-oauth'));assert(!fresh.some(r=>r.headers.get('Set-Cookie')?.includes('__Host-nafs_teacher')));
 for(const response of fresh){const token=response.body.csrf||context.csrf;await expect(req('/api/classroom/profile',{method:'PUT',data:{name:'معلم المراجعة',school:'مدرسة اختبار خاصة'},csrf:token,cookie:response.headers.get('Set-Cookie')||''}),200);}
 checks.push('Missing gateway identity fails closed for assets and APIs; parallel fresh status/me/context requests share stable per-account CSRF and never expose original Google cookies or compatibility markers');
 const privateHelp=await expect(req('/help'),200);assert(privateHelp.body.includes('ادخل بحساب ChatGPT المسموح له'));assert(!privateHelp.body.includes('سجّل باستخدام Google'));assert(privateHelp.body.includes('لا تختبر دخول Google أو دفع اشتراك فعلي'));assert(privateHelp.body.includes('faq-fresh-followup'));
 assert(!privateHelp.body.includes('تسجيل الدخول باستخدام Google مخصص لحساب المعلم.'),'The student-account FAQ must not contradict the private ChatGPT sign-in guidance');
 assert(privateHelp.body.includes('الدخول إلى هذه المعاينة الخاصة يتطلب حساب ChatGPT المسموح له، سواء للتجربة كمعلم أو كطالب.'));
 assert((await readFile('cloudflare/published81/static-overrides/help.html','utf8')).includes('تسجيل الدخول باستخدام Google مخصص لحساب المعلم.'),'The public help keeps its actual Google identity instructions');
 checks.push('Private help describes the actual ChatGPT review identity and finite follow-up pools without promising live Google or payment acceptance');
 const [ca,cb]=await Promise.all([req('/review-context',{identity:a}),req('/review-context',{identity:b})]);
 assert.notEqual(ca.body.scope,cb.body.scope);assert.equal((await read('/me',a)).body.teacher.admin,false);
 const fakeOwner={...b,uid:'different-uid-same-owner-email',email:owner.email};assert.equal((await read('/me',fakeOwner)).body.teacher.admin,false);
 await expect(req('/api/classroom/profile',{method:'PUT',identity:b,data:{name:'مرفوض',school:'مرفوض'},csrf:ca.body.csrf}),403,'csrf_rejected');
 await expect(req('/api/classroom/profile',{method:'PUT',data:{name:'مرفوض',school:'مرفوض'},csrf:context.csrf,from:'https://other.test'}),403,'origin_rejected');
 await expect(req('/api/classroom/auth/start'),403,'native_private_sign_in');
 const oversizeAt=Date.now();await expect(Promise.race([post('/join',{junk:'x'.repeat(70000)}),new Promise((_,reject)=>{const timer=setTimeout(()=>reject(Error('oversize request hung')),2000);timer.unref();})]),413,'too_large');assert(Date.now()-oversizeAt<2000);
 checks.push('Native identities get isolated teacher workspaces; owner is pinned once to UID, same-email UID takeover is denied, original OAuth is blocked, and cross-account CSRF/origin writes fail');
 const catalog=(await expect(read('/catalog?grade=g3&subject=math'),200)).body;assert(catalog.questions.length>0);
 const payload={title:'اختبار خصوصية المعاينة',className:'الثالث أ',grade:'g3',subject:'math',kind:'test',questionIds:[catalog.questions[0].id],activities:[],students:[],joinMode:'name',dueAt:null,requestId:random().slice(0,32)};
 const created=(await expect(post('/assignments',payload,owner,context.csrf),201)).body;assert(created.url.startsWith(origin+'/'));const share=created.url.split('/').at(-1);
 const guest=(await expect(read('/join/'+share,a),200)).body;assert(Array.isArray(guest.preview.questions));assert(guest.preview.questions.length>0);assert(!Object.hasOwn(guest,'reviewPreview'),'Do not widen strict public JSON contracts');
 await expect(read('/assignments/'+created.id,a),404,'assignment_not_found');assert.equal((await read('/assignments',a)).body.assignments.length,0);
 const attempt=random(),joinedA=await expect(post('/join',{shareCode:share,name:'الطالب أ',attemptToken:attempt},a),200),cookieA=joinedA.headers.get('Set-Cookie').split(';')[0];
 assertStudentCookie(joinedA);assert(!cookieA.includes('__Host-nafs_student='));
 await expect(read('/student',a,cookieA),200);assertStudentCookie(await expect(read('/student',b,cookieA),401,'student_identity_changed'),true);
 await expect(post('/student/logout',{attemptToken:attempt},b,joinedA.body.csrf,cookieA),401,'student_identity_changed');
 const joinedB=await expect(post('/join',{shareCode:share,name:'الطالب ب',attemptToken:attempt},b),200);assert.notEqual(joinedB.body.student.id,joinedA.body.student.id);
 const restoredA=await expect(post('/join',{shareCode:share,name:'الطالب أ',attemptToken:attempt},a),200);assert.equal(restoredA.body.student.id,joinedA.body.student.id);
 const publicCookie=cookieA.replace('__Host-review81_student_v2=','__Host-nafs_student=');await expect(read('/student',a,publicCookie),401,'student_identity_changed');
 const legacyCookie=cookieA.replace('__Host-review81_student_v2=','__Host-review81_student=');await expect(read('/student',a,legacyCookie),401,'student_identity_changed');
 await expect(read('/student',a,legacyCookie+'; '+cookieA),200);
 const cookieB=assertStudentCookie(joinedB);
 await expect(req('/api/classroom/student/logout',{method:'POST',identity:b,data:{attemptToken:attempt},csrf:joinedB.body.csrf,cookie:cookieB,from:'https://other.test'}),403,'origin_rejected');
 await expect(post('/student/logout',{attemptToken:attempt},b,'wrong',cookieB),403,'csrf_rejected');
 assertStudentCookie(await expect(post('/student/logout',{attemptToken:attempt},b,joinedB.body.csrf,cookieB),200),true);
 await expect(read('/student',b,cookieB),401,'student_identity_changed');
 await expect(read('/student',a,restoredA.headers.get('Set-Cookie').split(';')[0]),200);
 checks.push('Real original-kernel name entry runs with native-scoped attempts: cookie A cannot be read or logged out by B, the same browser attempt under B creates a different student, A resumes its own record, and legacy/public student cookies are ignored');
 const studentId=joinedA.body.student.id,codePath='/assignments/'+created.id+'/students/'+studentId+'/code';
 const firstReset=(await expect(post(codePath,{},owner,context.csrf),200)).body;
 const codeA=await expect(post('/join',{shareCode:share,code:firstReset.code},a),200);
 await expect(post('/join',{shareCode:share,code:firstReset.code},b),403,'student_identity_changed');
 await expect(read('/student',b,codeA.headers.get('Set-Cookie').split(';')[0]),401);
 const secondReset=(await expect(post(codePath,{},owner,context.csrf),200)).body;
 assert.equal(await db.prepare('SELECT student_id FROM review81_native_student_owners WHERE student_id=?').bind(studentId).first(),null);
 await expect(post('/join',{shareCode:share,code:firstReset.code},a),401,'invalid_student_code');
 const codeB=await expect(post('/join',{shareCode:share,code:secondReset.code},b),200);assert.equal(codeB.body.student.id,studentId);
 await expect(read('/student',a,codeA.headers.get('Set-Cookie').split(';')[0]),401);
 checks.push('Code claim is atomic and UID-bound; a second account cannot inherit a claimed code. The original teacher reset atomically clears both original sessions and the native ownership claim, allowing the newly issued code to be claimed safely');
 const detail=(await expect(read('/assignments/'+created.id),200)).body;
 await expect(post('/student/submit',{answers:{[detail.questions[0].id]:{choice:detail.questions[0].correct}}},b,codeB.body.csrf,codeB.headers.get('Set-Cookie').split(';')[0]),200);
 assert.equal((await read('/assignments/'+created.id)).body.students.find(s=>s.id===studentId).score,1);
 const stats=await expect(req('/api/site-stats?prepare=1'),200);const visitor=stats.headers.get('Set-Cookie')?.split(';')[0];assert(visitor?.startsWith('review81-visitor-v1='));
 await expect(req('/api/site-stats',{method:'POST',cookie:visitor}),200);
 assert((await db.prepare('SELECT COUNT(*) n FROM review81_site_visitors').first()).n>0);
 await db.prepare('CREATE TABLE site_operation_totals(kind TEXT PRIMARY KEY,total INTEGER,started_at INTEGER,updated_at INTEGER)').run();await db.prepare("INSERT INTO site_operation_totals VALUES('learning_completed',999,NULL,NULL)").run();
 await expect(req('/api/platform-activity',{method:'POST',cookie:visitor,data:{kind:'learning_completed',eventId:random(),occurredAt:Date.now()}}),200);
 assert.equal((await db.prepare("SELECT total FROM review81_site_operation_totals WHERE kind='learning_completed'").first()).total,1);
 assert.equal((await db.prepare("SELECT total FROM site_operation_totals WHERE kind='learning_completed'").first()).total,999);
 assert.deepEqual((await db.prepare('SELECT * FROM site_users').all()).results,[{user_key:'legacy-private23',first_seen_at:1,last_seen_at:1}]);
 assert.deepEqual((await db.prepare('SELECT * FROM classroom_teachers').all()).results,[{id:'legacy-private23',sentinel:'untouched'}]);
 checks.push('Original submission, scoring and statistics execute. withEnv also scopes the compiled kernel’s imported global DB; existing private23 business sentinels stay byte-for-byte unchanged');
 assertStudentCookie(await expect(post('/logout',{},owner,context.csrf),200),true);const after=(await expect(req('/review-context'),200)).body;assert.notEqual(after.csrf,context.csrf);
 await expect(read('/student',b,codeB.headers.get('Set-Cookie').split(';')[0]),200);
 checks.push('Review student cookies use Secure, HttpOnly, host-only SameSite=None and Partitioned for embedded contexts; legacy cookie names cannot shadow them, matching clears reach student/teacher logout and identity rejection, and logout preserves another account’s student session');
 await expect(req('/api/classroom/profile',{method:'PUT',data:{name:'قديم',school:'قديم'},csrf:context.csrf}),403,'csrf_rejected');
 await expect(req('/api/classroom/profile',{method:'PUT',data:{name:'جديد',school:'جديد'},csrf:after.csrf}),200);
 // Review modes exercise the original entitlement gates with the same verified account.
 const changeMode=(mode, options={})=>req('/review-mode',{method:'POST',data:{mode},csrf:after.csrf,...options});
 await expect(req('/review-mode'),405,'method_not_allowed');
 await expect(changeMode('premium',{identity:a,csrf:ca.body.csrf}),403,'owner_required');
 await expect(changeMode('free',{csrf:'wrong'}),403,'csrf_rejected');
 await expect(changeMode('free',{from:'https://other.test'}),403,'origin_rejected');
 await expect(changeMode('unknown'),400,'invalid_review_mode');
 await expect(changeMode('premium'),200);
 const premium=(await expect(read('/me'),200)).body;
 assert.equal(premium.teacher.id,me.teacher.id);assert.equal(premium.teacher.admin,false);assert.equal(premium.teacher.active,true);assert.equal(premium.reviewMode,'premium');
 await expect(read('/access'),403,'admin_required');
 await expect(changeMode('free'),200);
 const free=(await expect(read('/me'),200)).body;
 assert.equal(free.teacher.admin,false);assert.equal(free.teacher.active,false);assert.equal(free.teacher.accessUntil,0);assert.equal(free.teacher.freeTrialAvailable,true);
 assert.equal((await expect(req('/review-context'),200)).body.reviewMode,'free');
 const freePayload={title:'تجربة المعلم المجاني',className:'الثالث أ',grade:'g3',subject:'math',kind:'test',questionIds:[detail.questions[0].id],activities:[],students:[],joinMode:'name',dueAt:null};
 const trial=(await expect(post('/assignments',{...freePayload,requestId:'8'.repeat(32)},owner,after.csrf),201)).body;
 assert.equal((await expect(read('/me'),200)).body.teacher.freeTrialAvailable,false);
 await expect(post('/assignments',{...freePayload,requestId:'9'.repeat(32)},owner,after.csrf),403,'free_trial_used');
 await expect(changeMode('premium'),200);assert.equal((await expect(read('/me'),200)).body.teacher.active,true);
 await expect(changeMode('expired'),200);
 const expired=(await expect(read('/me'),200)).body;
 assert.equal(expired.teacher.active,false);assert.equal(expired.teacher.admin,false);assert(expired.teacher.accessUntil>0&&expired.teacher.accessUntil<Date.now());
 await expect(read('/assignments/'+created.id),403,'subscription_required');
 await expect(read('/assignments/'+trial.id),200);
 const expiry=expired.teacher.accessUntil;await req('/review-context');await req('/classroom');
 assert.equal((await read('/me')).body.teacher.accessUntil,expiry,'Ordinary review requests must not reactivate an expired subscription');
 const requested=await expect(post('/subscription/request',{},owner,after.csrf),200);assert(requested.body.requested_at>0);
 assert.equal((await read('/me')).body.teacher.requestedAt,requested.body.requested_at);
 await expect(changeMode('free'),200);assert.equal((await read('/me')).body.teacher.freeTrialAvailable,false,'Mode switches preserve the consumed free trial');
 await expect(changeMode('admin'),200);
 const adminAgain=(await expect(read('/me'),200)).body;assert.equal(adminAgain.teacher.id,me.teacher.id);assert.equal(adminAgain.teacher.admin,true);
 assert.equal((await expect(read('/assignments/'+created.id),200)).body.students.find(student=>student.id===studentId).score,1);
 checks.push('Owner-only review mode changes preserve the verified teacher identity and trial ledger, exercise paid/free/expired/admin gates in the original kernel, keep expired access expired across page requests, save activation requests, and reject wrong-CSRF, cross-origin and non-owner changes');
 const page=await expect(req('/classroom'),200);assert.match(page.body,/<meta name="nafs-review-scope"/);assert.match(page.body,/\/review81-native\.js/);
 const client=await expect(req('/review81-native.js'),200);assert.match(client.body,/review81:/);assert.match(client.body,/visibilitychange/);assert.match(client.body,/private_identity_unverified/);
 for(const hashRoute of ['#student','#report/assignment']){
  const f=browserFixture();f.c.location.hash=hashRoute;f.localStorage.setItem('attempt','WORK_A');f.sessionStorage.setItem('draft','UNSENT_A');assert.equal(f.localStorage.map.get('review81:'+'a'.repeat(32)+':attempt'),'WORK_A');assert.equal(f.localStorage.getItem('legacy-private23'),null);assert.equal(f.localStorage.length,1);assert.equal(f.localStorage.key(0),'attempt');
  f.state.scope='b'.repeat(32);await f.event('focus');assert.equal(f.state.reloads,1);assert.equal(f.c.document.documentElement.dataset.reviewLocked,'1');assert.equal(f.localStorage.map.get('review81:'+'b'.repeat(32)+':attempt'),'WORK_B');assert.equal(f.sessionStorage.map.get('review81:'+'b'.repeat(32)+':draft'),undefined);
 }
 const ownerUi=browserFixture();ownerUi.ready();assert.equal(ownerUi.elements.get('review81-mode').children.length,4);assert(ownerUi.elements.get('review81-mode').children.some(option=>option.selected&&option.value==='admin'));
 const reviewerUi=browserFixture('reviewer');reviewerUi.ready();assert.equal(reviewerUi.elements.get('review81-mode'),undefined);
 const changedMode=browserFixture();changedMode.state.mode='expired';await changedMode.event('focus');assert.equal(changedMode.state.reloads,1);assert.equal(changedMode.c.NafsReviewContext.isCurrent(),false);
 const changedModeApi=browserFixture();changedModeApi.state.mode='free';await assert.rejects(changedModeApi.c.fetch('/api/classroom/me'),/private_identity_changed/);assert.equal(changedModeApi.state.reloads,1);
 const offline=browserFixture(),recoveries=[];
 offline.c.addEventListener('nafs-review-verified',event=>recoveries.push({type:event.type,current:offline.c.NafsReviewContext.isCurrent(),locked:offline.c.document.documentElement.dataset.reviewLocked}));
 assert(Object.isFrozen(offline.c.NafsReviewContext));assert.equal(offline.c.NafsReviewContext.scope,'a'.repeat(32));assert.equal(offline.c.NafsReviewContext.isCurrent(),true);assert.equal(offline.c.nafsSession,undefined);offline.sessionStorage.setItem('draft','UNSENT_A');offline.state.offline=true;await offline.event('focus');assert.equal(offline.c.document.documentElement.dataset.reviewLocked,'1');assert.equal(offline.c.NafsReviewContext.isCurrent(),false);const before=offline.requests.length;await assert.rejects(offline.c.fetch('/api/classroom/profile',{method:'PUT'}),/private_identity_unverified/);assert.equal(offline.requests.length,before+1);assert(!offline.requests.some(r=>r.options.method==='PUT'));assert.equal(offline.sessionStorage.getItem('draft'),'UNSENT_A');assert.equal(recoveries.length,0);
 offline.state.offline=false;await offline.event('focus');assert.equal(offline.c.document.documentElement.dataset.reviewLocked,undefined);assert.equal(offline.c.NafsReviewContext.isCurrent(),true);
 assert.deepEqual(recoveries,[{type:'nafs-review-verified',current:true,locked:undefined}]);
 await offline.visibility(true);assert.equal(offline.c.document.documentElement.dataset.reviewLocked,'1');await offline.visibility(false);assert.equal(offline.c.document.documentElement.dataset.reviewLocked,undefined);
 assert.equal(recoveries.length,2);assert(recoveries.every(event=>event.current===true&&event.locked===undefined));
 const signedout=browserFixture();signedout.state.status=401;await signedout.event('pageshow');assert.equal(signedout.c.document.documentElement.dataset.reviewLocked,'1');assert(signedout.elements.get('review81-lock').children.some(n=>n.textContent.includes('انتهت جلسة')));
 const changed=browserFixture();changed.state.scope='b'.repeat(32);await assert.rejects(changed.c.fetch('/api/classroom/me'),/private_identity_changed/);assert.equal(changed.state.reloads,1);
 checks.push('The exact served native client executes in VM: student/report A→B focus reloads under a privacy mask, storage remains under A, unknown network preserves unsent work and blocks writes, same-account retry restores view, hidden/bfcache and 401 are masked, and changed-scope API responses cannot reach old renderers');
 {
  const f=browserFixture(),read=deferred(),check=deferred();f.state.next=read.promise;const inflight=f.c.fetch('/journey-catalog.json');f.state.next=check.promise;const focus=f.event('focus');assert.equal(f.c.NafsReviewContext.isCurrent(),false);let delivered=false;inflight.then(()=>{delivered=true;});read.resolve(browserResponse());await turn();assert.equal(delivered,false,'read waits for current verification');check.resolve(browserResponse());await focus;assert.equal((await inflight).status,200);assert.equal(delivered,true);assert.equal(f.state.reloads,0);assert.equal(f.c.document.documentElement.dataset.reviewLocked,undefined);
 }
 for(const mode of ['switch','signed-out','offline']){
  const f=browserFixture(),read=deferred(),check=deferred();f.state.next=read.promise;const inflight=f.c.fetch('/journey-catalog.json');const rejected=assert.rejects(inflight,/private_identity_(?:changed|unverified)/);f.state.next=check.promise;const focus=f.event('focus');read.resolve(browserResponse());await turn();if(mode==='offline')check.reject(Error('offline'));else check.resolve(browserResponse(mode==='switch'?'b'.repeat(32):'a'.repeat(32),mode==='signed-out'?401:200));await focus;await rejected;assert.equal(f.c.document.documentElement.dataset.reviewLocked,'1');assert.equal(f.c.NafsReviewContext.isCurrent(),false);assert.equal(f.state.reloads,mode==='switch'?1:0);
 }
 {
  const f=browserFixture(),old=deferred(),latest=deferred();f.state.next=old.promise;const first=f.event('focus');await f.visibility(true);f.state.next=latest.promise;const visible=f.visibility(false);assert.equal(f.c.NafsReviewContext.isCurrent(),false);old.resolve(browserResponse('b'.repeat(32)));await first;assert.equal(f.state.reloads,0);assert.equal(f.c.NafsReviewContext.isCurrent(),false);latest.resolve(browserResponse());await visible;await turn();assert.equal(f.c.NafsReviewContext.isCurrent(),true);assert.equal(f.c.document.documentElement.dataset.reviewLocked,undefined);assert.equal(f.state.reloads,0);
 }
 checks.push('Concurrent real-client requests survive focus when the latest verification confirms the same UID; switched UID, 401 and offline never deliver the waiting response. A visibility-invalidated pending check cannot deadlock, unmask, or overwrite a newer check');
 for(const stalledAt of ['response','body']){
  const f=browserFixture(),stall=deferred();f.sessionStorage.setItem('draft','KEEP_AFTER_TIMEOUT');
  f.state.next=stalledAt==='response'?stall.promise:{...browserResponse(),json:()=>stall.promise};
  const focus=f.event('focus');await turn();assert.equal(f.timers.size,1);assert.equal([...f.timers.values()][0].ms,12000);
  const request=f.requests.at(-1);f.expire();await focus;
  assert.equal(request.options.signal.aborted,true);assert.equal(f.c.NafsReviewContext.isCurrent(),false);assert.equal(f.timers.size,0);
  assert(f.elements.get('review81-lock').children.some(node=>node.textContent.includes('أعد التحقق')));
  assert.equal(f.sessionStorage.getItem('draft'),'KEEP_AFTER_TIMEOUT');
  await f.event('focus');assert.equal(f.c.NafsReviewContext.isCurrent(),true);assert.equal(f.timers.size,0);
  stall.resolve(stalledAt==='response'?browserResponse('b'.repeat(32)):{scope:'b'.repeat(32)});await turn();assert.equal(f.state.reloads,0);assert.equal(f.c.NafsReviewContext.isCurrent(),true);
 }
 checks.push('A stalled identity response or body times out after 12 seconds, aborts the network request, retains the unsent draft and offers retry; late stale completion cannot override the successful retry');
 for(const row of manifest)assert.equal(hash(await readFile('cloudflare/published81/modules/'+row.name)),row.sha256,row.name);
 checks.push('Logout rotates the native server secret and revokes prior CSRF. The preserved Arabic UI receives early per-UID storage/lifecycle guard and explicit private-data banner; all fourteen recovered production modules remain unchanged');
 await mkdir(dirname(output),{recursive:true});await writeFile(output,JSON.stringify({passed:true,target:'Preserved actual public81 kernel + native Sites private-review adapter + isolated real D1',productionWrites:false,publicDeployment:false,checks},null,2));console.log(JSON.stringify({passed:true,checks:checks.length,output}));
}catch(error){await mkdir(dirname(output),{recursive:true});await writeFile(output,JSON.stringify({passed:false,checks,error:String(error.stack||error)},null,2));throw error;}finally{await mf.dispose();}
