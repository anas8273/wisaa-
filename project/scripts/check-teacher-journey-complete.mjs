// Execute the effective classroom handlers with controlled DOM/network state.
// No live identities, accounts, production writes or browser claims.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {parse} from 'acorn';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import {patchProtectedPdfAsset} from '../cloudflare/published81/pdf-protected-downloads.mjs';
import {patchClassroomProgression} from '../cloudflare/published81/answer-progression.mjs';
import {patchClassroomTeacherJourney} from '../cloudflare/published81/classroom-teacher-journey.mjs';

const checks=[];
const built=process.argv.includes('--built');
const compiled=built?null:await build({entryPoints:['cloudflare/published81/modules/growth-entry.js'],bundle:true,write:false,format:'esm',platform:'browser',external:['cloudflare:workers']});
const mf=new Miniflare({modules:true,script:built?await fs.readFile('.sites-runtime/public81-draft-build/canonical-worker.js','utf8'):compiled.outputFiles[0].text,compatibilityDate:'2026-05-22',compatibilityFlags:['nodejs_compat'],cf:false,telemetry:{enabled:false},bindings:{CLASSROOM_ACTIVATION_ENABLED:'1'},d1Databases:{DB:'teacher-journey-source-only'},serviceBindings:{ASSETS:()=>new Response('Unused asset',{status:404})}});
let code,smartCode;
try{const response=await mf.dispatchFetch('https://teacher.test/classroom.js');assert.equal(response.status,200);code=built?await response.text():patchClassroomTeacherJourney(patchClassroomProgression(await patchProtectedPdfAsset('/classroom.js',await response.text())),{activation:true});const smart=await mf.dispatchFetch('https://teacher.test/easy-smart.js');assert.equal(smart.status,200);smartCode=await smart.text();}finally{await mf.dispose();}
parse(code,{ecmaVersion:'latest'});
assert.throws(()=>patchClassroomTeacherJourney(code),/already_patched/);
checks.push('Actual routed classroom asset composes after protected PDF and student progression patches and rejects duplicate application');

function replaceFunction(source,name,replacement){
 const found=[];const walk=n=>{if(!n||typeof n!=='object')return;if(n.type==='FunctionDeclaration'&&n.id?.name===name)found.push(n);for(const value of Object.values(n))if(Array.isArray(value))value.forEach(walk);else if(value&&typeof value==='object')walk(value);};walk(parse(source,{ecmaVersion:'latest'}));
 assert.equal(found.length,1,name);return source.slice(0,found[0].start)+replacement+source.slice(found[0].end);
}
const teacher=(id='teacher-a',extra={})=>({teacher:{id,active:true,admin:false,name:'معلم',school:'مدرسة',...extra},csrf:'csrf-'+id});
const deferred=()=>{let resolve,reject;return {promise:new Promise((yes,no)=>{resolve=yes;reject=no;}),resolve:v=>resolve(v),reject:e=>reject(e)};};
function fixture({storage=new Map(),authRoute=false,hash='#new',pathname='/classroom'}={}){
 const state={routes:0,shows:[],called:0,reply:teacher(),requests:[],timeout:null},nodes=new Map(),listeners=new Map();
 function node(id){
  if(nodes.has(id))return nodes.get(id);
  const n={id,value:'',textContent:'',hidden:false,disabled:false,isConnected:true,dataset:{},checked:false,options:[],listeners:{},classList:{add(){},remove(){}},setAttribute(){},focus(){},setCustomValidity(){},reportValidity(){return true;},append(){},addEventListener(name,fn){(this.listeners[name]??=[]).push(fn);},dispatchEvent(event){for(const fn of this.listeners[event.type]||[])fn(event);},querySelector(){return null;},querySelectorAll(){return [];}};
  Object.defineProperty(n,'innerHTML',{get(){return this._html||'';},set(value){this._html=value;if(id==='workspace')state.shows.push(value);if(id==='subject'){this.options=[...String(value).matchAll(/<option value="([^"]+)"/g)].map(m=>({value:m[1]}));this.value=this.options[0]?.value||'';}}});nodes.set(id,n);return n;
 }
 const form=node('create'),catalog=node('catalog'),fields={};
 for(const name of ['title','className','grade','subject','kind','dueAt','joinMode','students'])fields[name]=node(name);
 Object.assign(fields.grade,{value:'g3'});Object.assign(fields.subject,{value:'math',options:[{value:'math'},{value:'reading'}]});fields.kind.value='test';fields.joinMode.value='name';fields.title.value='اختبار';fields.className.value='الثالث أ';
 const questions=['q1','q2'].map(id=>Object.assign(node(id),{value:id})),activity=Object.assign(node('a1'),{value:'a1'}),mode=Object.assign(node('mode-a1'),{value:'quiz',options:[{value:'quiz'},{value:'cards'}]});
 const rows=questions.map(q=>({hidden:false,querySelector:()=>q}));node('questionCount').value='10';
 function selection(selector){if(selector.includes('[name=question]'))return questions.filter(q=>!selector.includes(':checked')||q.checked);if(selector.includes('[name=activity]'))return [activity].filter(q=>!selector.includes(':checked')||q.checked);return [];}
 form.querySelector=s=>{const field=s.match(/^\[name=["']?([^\]"']+)["']?\]$/);if(field)return fields[field[1]];if(s.startsWith('[data-activity-mode='))return mode;return s.startsWith('#')?node(s.slice(1)):null;};
 form.querySelectorAll=selection;
 catalog.querySelector=s=>s.startsWith('[data-activity-mode=')?mode:s.startsWith('#')?node(s.slice(1)):null;
 catalog.querySelectorAll=s=>s==='[data-question-row]'?rows:selection(s);
 const doc={hidden:false,querySelector:s=>s.startsWith('#')?node(s.slice(1)):null,querySelectorAll:()=>[],addEventListener:(n,fn)=>listeners.set(n,fn),createElement:tag=>node('created-'+tag)};
 const context={console,document:doc,location:{hash,pathname,search:'',replace(value){state.redirect=value;}},history:{replaceState(){}},AbortController,crypto:webcrypto,Uint8Array,confirm:()=>true,Event:class{constructor(type){this.type=type;}},setTimeout(fn,ms){if(ms===20000){state.timeout=fn;return 1;}return 2;},clearTimeout(){},setInterval(){},sessionStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},recordRoute(){state.routes++;},fetch:async(url,options)=>{state.requests.push({url,options});const result=typeof state.reply==='function'?await state.reply(url,options):state.reply;return {ok:!(result?.error),status:result?.error?403:200,json:async()=>result};}};
 context.window=context;context.addEventListener=(n,fn)=>listeners.set(n,fn);context.dispatchEvent=event=>listeners.get(event.type)?.(event);context.scrollTo=()=>{};context.NafsSharing={close(){}};context.NafsOverview={close(){}};
 vm.runInNewContext(smartCode,context);context.NafsSmart.mount=()=>{};
 let instrumented=authRoute?code:replaceFunction(code,'route','async function route(){routeVersion++;recordRoute();}');
 instrumented=replaceFunction(instrumented,'busy','function busy(form,fn){form.submitHandler=fn;}');
 instrumented=replaceFunction(instrumented,'showRoster','function showRoster(result){window.lastRoster=result;}');
 instrumented=instrumented.replace("window.addEventListener('hashchange',route);route();","window.addEventListener('hashchange',route);window.teacherJourneyTest={api,route,paidAction,refreshAccess,bindProfile,newAssignment,dashboard,detail,readTeacherBuilderDraft,teacherBuilderRequest,teacherBuilderPayload,teacherBuilderKey,setState(value){me=value.teacher;csrf=value.csrf;report={private:true};},getState:()=>({me,csrf,report,routeVersion})};");
 vm.runInNewContext(instrumented,context);const test=context.teacherJourneyTest;test.setState(teacher());
 return {context,test,state,node,form,fields,catalog,questions,activity,mode,storage};
}
{
 const key='nafs-activation-return-v1';
 const activationReturn=(hash='',start=Date.now())=>fixture({storage:new Map([[key,String(start)]]),authRoute:true,hash});
 const responses=reply=>url=>url.endsWith('/status')?{enabled:true}:url.endsWith('/me')?reply:{assignments:[]};
 const success=activationReturn();
 success.state.reply=responses(teacher());
 await success.test.route();
 assert.equal(success.state.redirect,'/activation');
 assert(!success.storage.has(key));
 const cancelled=activationReturn('#auth-error/cancelled');
 cancelled.state.reply=responses({error:'login_required'});
 await cancelled.test.route();
 assert.equal(cancelled.state.redirect,'/activation#auth-error/cancelled');
 assert(!cancelled.storage.has(key));
 const stale=activationReturn('',Date.now()-601000);
 stale.state.reply=responses(teacher());
 await stale.test.route();
 assert.equal(stale.state.redirect,undefined);
 assert(!stale.storage.has(key));
 const unauthenticated=activationReturn();
 unauthenticated.state.reply=responses({error:'login_required'});
 await unauthenticated.test.route();
 assert.equal(unauthenticated.state.redirect,undefined);
 const adminKey='nafs-admin-activation-return-v1';
 for(const admin of [true,false]){
  const adminReturn=fixture({storage:new Map([[adminKey,String(Date.now())]]),authRoute:true,hash:''});
  adminReturn.state.reply=responses(teacher('account',{admin}));
  await adminReturn.test.route();
  assert.equal(adminReturn.state.redirect,admin?'/admin/activation':'/activation?account=admin');
  assert(!adminReturn.storage.has(adminKey));
 }
 const adminCancelled=fixture({storage:new Map([[adminKey,String(Date.now())]]),authRoute:true,hash:'#auth-error/cancelled'});
 adminCancelled.state.reply=responses({error:'login_required'});
 await adminCancelled.test.route();
 assert.equal(adminCancelled.state.redirect,'/activation?account=admin#auth-error/cancelled');
 assert(!adminCancelled.storage.has(adminKey));
 checks.push('Activation OAuth intent returns only to the role-appropriate activation route after login, routes allowed Google errors back, expires and is consumed once.');
}
{
 const owner=teacher('administrator',{admin:true});
 const instructor=teacher('teacher-a',{active:false});
 const responses=reply=>url=>url.endsWith('/status')?{enabled:true}:url.endsWith('/me')?reply:{assignments:[]};
 const teacherView=fixture({authRoute:true,hash:''});
 teacherView.state.reply=responses(instructor);
 await teacherView.test.route();
 assert.match(teacherView.state.shows.join(''),/href="\/activation"/);
 assert.doesNotMatch(teacherView.state.shows.join(''),/href="\/admin(?:\/activation)?"/);

 const adminView=fixture({authRoute:true,hash:''});
 adminView.state.reply=responses(owner);
 await adminView.test.route();
 assert.match(adminView.state.shows.join(''),/href="\/admin\/activation"/);
 assert.doesNotMatch(adminView.state.shows.join(''),/href="\/activation"/);

 const oldAdminLink=fixture({authRoute:true,hash:'#admin'});
 oldAdminLink.state.reply=responses(owner);
 await oldAdminLink.test.route();
 assert.equal(oldAdminLink.state.redirect,'/admin');
 const oldAdminTeacher=fixture({authRoute:true,hash:'#admin'});
 oldAdminTeacher.state.reply=responses(instructor);
 await oldAdminTeacher.test.route();
 assert.notEqual(oldAdminTeacher.state.redirect,'/admin');
 assert.match(oldAdminTeacher.state.shows.join(''),/لا يملك صلاحية|هذه الصفحة لإدارة المنصة/);

 const separateAdmin=fixture({authRoute:true,pathname:'/admin',hash:''});
 let renders=0;
 separateAdmin.context.NafsAdmin={async render(){renders++;}};
 separateAdmin.state.reply=responses(owner);
 await separateAdmin.test.route();
 assert.equal(renders,1);
 separateAdmin.context.location.hash='#student';
 await separateAdmin.test.route();
 assert.equal(renders,2);
 assert.equal(separateAdmin.state.redirect,undefined);
 checks.push('Classroom advertises only the role-appropriate activation actions, and authorized legacy admin links forward to the separate admin dashboard.');
}
{
 const key='nafs-teacher-activation-receipt-v1',teacherId='a'.repeat(32),accessUntil=Date.now()+86400000;
 const profile=teacher(teacherId,{accessUntil});
 const entitlement={teacherId,csrf:profile.csrf,admin:false,active:true,personalActive:true,personalAccessUntil:accessUntil};
 const receipt={teacherId,accessUntil,reused:false,createdAt:Date.now()};
 const dashboard=(record=receipt,teacherProfile=profile,verified=entitlement)=>{
  const f=fixture({storage:new Map([[key,JSON.stringify(record)]]),authRoute:true,hash:''});
  f.state.reply=url=>url.endsWith('/status')?{enabled:true}:url.endsWith('/me')?teacherProfile:url.endsWith('/activation')?verified:{assignments:[]};
  return f;
 };
 const success=dashboard();
 await success.test.route();
 assert.match(success.state.shows.at(-1),/id="teacher-activation-confirmation".*تم تفعيل اشتراكك بنجاح.*href="\/create-test"/);
 assert(!success.storage.has(key));
 await success.test.route();
 assert.doesNotMatch(success.state.shows.at(-1),/teacher-activation-confirmation/);
 const replay=dashboard({...receipt,reused:true});
 await replay.test.route();
 assert.match(replay.state.shows.at(-1),/سبق استخدام هذا الرمز على حسابك/);
 assert.doesNotMatch(replay.state.shows.at(-1),/تم تفعيل اشتراكك بنجاح/);
 const fail=[
  dashboard({...receipt,createdAt:Date.now()-601000}),
  dashboard(receipt,teacher('b'.repeat(32),{accessUntil})),
  dashboard(receipt,teacher(teacherId,{admin:true,accessUntil})),
  dashboard(receipt,profile,{...entitlement,personalActive:false,personalAccessUntil:0}),
  dashboard(receipt,profile,{...entitlement,personalAccessUntil:accessUntil-1}),
  dashboard(receipt,profile,{...entitlement,csrf:'replacement-session'}),
  dashboard(receipt,profile,{error:'activation_unavailable'}),
 ];
 for(const f of fail){
  await f.test.route();
  assert(!f.state.shows.some(html=>html.includes('id="teacher-activation-confirmation"')));
 }
 checks.push('Classroom displays a one-time activation notice only for the same verified beneficiary with a matching live personal grant, with a PDF workflow link and distinct replay text.');
}
{
 const f=fixture();f.state.reply=teacher('teacher-b');await f.test.paidAction(()=>{f.state.called++;});
 assert.equal(f.state.called,0);assert.equal(f.state.routes,1);assert.equal(f.test.getState().report,null);assert.equal(f.test.getState().me.id,'teacher-b');assert(f.state.shows.some(s=>s.includes('تغيّر الحساب')));
 checks.push('Switching between equal-role teachers blocks the old report/export action, clears its report state and replaces the visible private surface');
}
{
 const f=fixture();f.state.reply=teacher('teacher-b');await f.test.refreshAccess();assert.equal(f.state.routes,1);assert.equal(f.test.getState().report,null);
 const g=fixture();g.state.reply={...teacher(),csrf:'rotated-session'};await g.test.refreshAccess();assert.equal(g.state.routes,1);
 const h=fixture();await h.test.paidAction(()=>{h.state.called++;});assert.equal(h.state.called,1);assert.equal(h.state.routes,0);
 checks.push('Focus/visibility recheck detects account changes and session rotation; an unchanged teacher still completes the intended action');
}
{
 const f=fixture();f.state.reply={error:'login_required'};await f.test.paidAction(()=>{f.state.called++;});assert.equal(f.state.called,0);assert.equal(f.test.getState().me,null);assert.equal(f.test.getState().report,null);assert.equal(f.state.routes,1);
 checks.push('An expired teacher session clears cached teacher state and cannot execute the pending export');
}
{
 const f=fixture();f.state.reply=(_url,options)=>new Promise((_resolve,reject)=>options.signal.addEventListener('abort',()=>reject(Error('aborted'))));
 const pending=f.test.api('/assignments',{method:'POST',data:{requestId:'same'}});f.state.timeout();await assert.rejects(pending,e=>e.code==='request_timeout');assert.equal(f.state.requests.length,1);
 checks.push('A stuck teacher request aborts with a recoverable message and never automatically repeats a mutation');
}
{
 const f=fixture();f.test.bindProfile();f.state.reply=teacher('teacher-b');await f.node('profile').submitHandler(new Map([['name','الاسم القديم'],['school','المدرسة القديمة']]));assert.equal(f.state.requests.filter(r=>r.url.endsWith('/profile')).length,0);assert.equal(f.test.getState().me.name,'معلم');
 const g=fixture(),gate=deferred();g.test.bindProfile();g.state.reply=url=>url.endsWith('/profile')?gate.promise:teacher();const pending=g.node('profile').submitHandler(new Map([['name','اسم محفوظ'],['school','مدرسة محفوظة']]));await new Promise(resolve=>setImmediate(resolve));g.test.setState(teacher('teacher-b'));gate.resolve({ok:true});await pending;assert.equal(g.test.getState().me.name,'معلم');
 checks.push('Teacher profile saves validate the intended owner and ignore late completions after an account change');
}
{
 const f=fixture(),gate=deferred();let options;
 f.context.NafsReport={render:()=>'<p>Report</p>',bind(){}};f.context.NafsExport={pdf:async value=>{options=value;return gate.promise;}};
 f.state.reply=url=>url.endsWith('/me')?teacher():{assignment:{id:'a'.repeat(32),title:'اختبار',url:'https://teacher.test/classroom#join/'+ 'b'.repeat(36),joinMode:'name'},teacher:teacher().teacher,students:[],questions:[]};
 await f.test.detail('a'.repeat(32),0);f.node('reportLayout').value='summary';
 const pending=f.node('downloadReport').onclick({target:f.node('downloadReport')});await new Promise(resolve=>setImmediate(resolve));assert(options.current());
 f.node('studentReport').value='another-student';assert.equal(options.current(),false);f.node('studentReport').value='';f.node('reportLayout').value='detailed';assert.equal(options.current(),false);
 gate.resolve(null);await pending;assert.notEqual(f.node('message').textContent,'تم تجهيز ملف PDF للتنزيل.');assert.equal(f.node('downloadReport').disabled,false);
 checks.push('Changing the selected student or report layout invalidates the pending PDF; a canceled export never announces success');
}
{
 const f=fixture(),id='a'.repeat(32),studentId='b'.repeat(32);
 const report={assignment:{id,title:'تقرير',url:'https://teacher.test/classroom',joinMode:'name'},teacher:teacher().teacher,students:[{id:studentId,name:'متعلم تجريبي'}],questions:[]};
 const outputs=[];
 f.context.NafsReport={render:()=>'<p>Report</p>',bind(){},buildCsv(){outputs.push('csv');return [];}};
 f.context.NafsExport={pdf:()=>outputs.push('pdf'),print:()=>outputs.push('print')};
 f.context.NafsReportSharing={open:()=>outputs.push('share')};
 f.state.reply=url=>url.endsWith('/me')?teacher():report;
 await f.test.detail(id,0);
 for(const control of ['exportReport','printReport','downloadReport','shareReport']){
  const gate=deferred();f.state.reply=()=>gate.promise;
  f.node('studentReport').value=studentId;
  const pending=f.node(control).onclick({target:f.node(control)});
  f.node('studentReport').value='';
  gate.resolve(teacher());await pending;
  assert.equal(outputs.length,0,control+' used the wrong report scope');
  assert.match(f.node('message').textContent,/تغيّر نطاق التقرير/);
 }
 checks.push('Switching from one learner to the whole class during authorization stops gradebook CSV, PDF, print and report sharing.');
}
{
 const id='a'.repeat(32),f=fixture();let reportAction,pdfOptions,printOptions;
 const reportData={assignment:{id,title:'اختبار',url:'https://teacher.test/classroom#join/'+'b'.repeat(36),joinMode:'name'},teacher:teacher().teacher,students:[],questions:[]};
 const trial=trialAssignmentId=>teacher('teacher-a',{active:false,trialAssignmentId});
 f.context.NafsReport={render:()=>'<p>Report</p>',bind(_host,options){reportAction=options.paidAction;},buildCsv(){f.state.called++;return [];}};
 f.context.NafsExport={pdf:async options=>{pdfOptions=options;},print:async options=>{printOptions=options;}};
 f.context.navigator={clipboard:{async writeText(){f.state.called++;}}};
 f.context.NafsSharing.open=()=>{f.state.called++;};
 f.state.reply=url=>url.endsWith('/me')?trial(id):reportData;
 await f.test.detail(id,0);
 await f.node('downloadReport').onclick({target:f.node('downloadReport')});
 await f.node('printReport').onclick();
 assert.equal(await pdfOptions.authorize(),true);
 assert.equal(await printOptions.authorize(),true);
 f.state.reply=trial('unrelated-assignment');
 assert.equal(await pdfOptions.authorize(),false);
 assert.equal(await printOptions.authorize(),false);
 await reportAction(()=>{f.state.called++;});
 await f.node('exportReport').onclick();
 await f.node('copyLink').onclick();
 await f.node('assignmentQr').onclick();
 assert.equal(f.state.called,0);
 checks.push('Report PDF/print delivery, roster CSV, group link, QR and nested report actions recheck entitlement for the exact assignment; an unrelated trial cannot export the old report');
}
{
 const f=fixture(),id='a'.repeat(32),copy=f.node('dashboard-copy'),share=f.node('dashboard-share');
 const assignment={id,title:'اختبار',url:'https://teacher.test/classroom#join/'+'b'.repeat(36),joinMode:'name'};
 const trial=trialAssignmentId=>teacher('teacher-a',{active:false,trialAssignmentId});
 copy.dataset.copyAssignment=share.dataset.shareAssignment=id;
 f.node('workspace').querySelector=selector=>f.node(selector.slice(1));
 f.node('workspace').querySelectorAll=selector=>selector==='[data-copy-assignment]'?[copy]:selector==='[data-share-assignment]'?[share]:[];
 let operationsAction,sharingAction;
 f.context.NafsOverview.open=options=>{operationsAction=options.paidAction;};
 f.context.NafsSharing.open=(_data,options)=>{sharingAction=options.paidAction;};
 f.context.navigator={clipboard:{async writeText(value){assert.equal(value,assignment.url);f.state.called++;}}};
 f.state.reply=url=>url.endsWith('/assignments')?{assignments:[assignment]}:teacher();
 await f.test.dashboard(0);
 await f.node('openOperations').listeners.click[0]();
 assert.equal(typeof operationsAction,'function');
 f.state.reply=url=>url.endsWith('/me')?trial(id):{assignment,teacher:teacher().teacher};
 await copy.onclick();
 await share.onclick();
 assert.equal(typeof sharingAction,'function');
 await sharingAction(()=>{f.state.called++;});
 assert.equal(f.state.called,2);
 await operationsAction(()=>{f.state.called++;});
 assert.equal(f.state.called,2);
 assert.equal(f.state.routes,1);
 f.state.reply=trial('different-assignment');
 await sharingAction(()=>{f.state.called++;});
 assert.equal(f.state.called,2);
 checks.push('An operations dialog opened during paid access cannot export after expiry, while the exact trial assignment keeps dashboard copy and QR delivery available');
}
{
 const id='a'.repeat(32),gate=deferred(),f=fixture(),downloads=[];
 const reportData={
  assignment:{id,title:'اسم طالب لا يصدر',url:'https://teacher.test/classroom#join/'+ 'b'.repeat(36),joinMode:'name'},
  teacher:teacher().teacher,activities:[],
  questions:[
   {id:'question-1',question:'  =1+1',group:'الأعداد',skill:'الجمع',options:['"٢"','٣','٤'],correct:0},
   {id:'question-2',question:'سؤال ثان',group:'الأعداد',skill:'الجمع',options:['أ','ب'],correct:1},
  ],
  students:[
   {id:'private-student-id-1',name:'اسم الطالب الأول',submitted_at:0,answers:{'question-1':{choice:0}},activities:[]},
   {id:'private-student-id-2',name:'اسم الطالب الثاني',submitted_at:2,answers:{'question-1':{choice:1},'question-2':{choice:1}},activities:[]},
   {id:'private-student-id-3',name:'اسم الطالب الثالث',submitted_at:null,answers:{'question-1':{choice:2}},activities:[]},
  ],
 };
 f.context.NafsReport={render:()=>'<p>Report</p>',bind(){}};
 vm.runInNewContext(await fs.readFile(new URL('../static-snapshot/assets/classroom-analytics.js',import.meta.url),'utf8'),f.context);
 Object.assign(f.context,{Blob,URL:{createObjectURL(blob){downloads.push({blob});return 'blob:teacher-test';},revokeObjectURL(){}}});
 f.context.document.body={append(){}};
 const link=f.node('created-a');link.remove=()=>{};link.click=()=>{downloads.at(-1).filename=link.download;};
 f.state.reply=url=>url.endsWith('/me')?teacher():reportData;
 await f.test.detail(id,0);
 assert.match(f.state.shows[0],/id="exportAnalysis"/);
 const exportCsv=()=>f.node('exportAnalysis').onclick();
 await exportCsv();
 assert.equal(downloads.length,1);
 assert.equal(downloads[0].filename,'nafs-analysis.csv');
 assert.equal(downloads[0].blob.type,'text/csv;charset=utf-8');
 const bytes=new Uint8Array(await downloads[0].blob.arrayBuffer());
 assert.deepEqual([...bytes.slice(0,3)],[239,187,191]);
 const groupCsv=new TextDecoder().decode(bytes);
 assert.doesNotMatch(groupCsv,/private-student-id|اسم الطالب|اسم طالب لا يصدر/);
 assert(groupCsv.includes('"مهارة","المجموعة كاملة","الأعداد","الجمع","","","","2","2","4","3","1","2","50"'));
 assert(groupCsv.includes('"سؤال","المجموعة كاملة","الأعداد","الجمع","question-1","1","\'  =1+1","1","2","2","2","0","1","50","1","""٢""","1","٣","1","٤","0"'));
 assert(groupCsv.includes('"question-2","2","سؤال ثان","1","2","2","1","1","1","50","2","أ","0","ب","1","",""'));
 const scope=f.node('studentReport');
 scope.value='private-student-id-1';
 await exportCsv();
 const individualCsv=await downloads[1].blob.text();
 assert(individualCsv.includes('"مهارة","طالب واحد","الأعداد","الجمع","","","","2","1","2","1","1","1","50"'));
 assert.doesNotMatch(individualCsv,/private-student-id|اسم الطالب/);
 scope.value='private-student-id-3';
 await exportCsv();
 assert((await downloads[2].blob.text()).includes('"question-2","2","سؤال ثان","1","0","0","0","0","0","","2","أ","0","ب","0"'));
 f.state.reply=()=>gate.promise;
 const pending=exportCsv();
 scope.value='';
 gate.resolve(teacher());
 await pending;
 assert.equal(downloads.length,3);
 f.state.reply=teacher('teacher-a',{active:false,trialAssignmentId:'another-assignment'});
 await exportCsv();
 assert.equal(downloads.length,3);
 f.state.reply=teacher('teacher-a',{active:false,trialAssignmentId:id});
 await exportCsv();
 assert.equal(downloads.length,4);
 f.state.reply=teacher('another-teacher');
 await exportCsv();
 assert.equal(downloads.length,4);
 checks.push('Routed teacher report downloads an Arabic UTF-8 skills/items CSV with denominators, option counts and formula escaping; selected scope, authorization and anonymous rows are verified');
}
const catalogReply={questions:[{id:'q1',question:'سؤال أول',skill:'مهارة',group:'مجال'},{id:'q2',question:'سؤال ثان',skill:'مهارة أخرى',group:'مجال'}],activities:[{id:'a1',title:'نشاط',modes:['quiz','cards']}]};
const modelState=(owner='teacher-a')=>({v:1,ownerId:owner,requestId:'a'.repeat(32),payloadSignature:'',fields:{title:'مسودتي',className:'الثالث أ',grade:'g3',subject:'math',kind:'test',dueAt:'',joinMode:'name',students:''},questionIds:['q1'],activities:[{id:'a1',mode:'cards'}]});
{
 const f=fixture(),saved=modelState();f.storage.set(f.test.teacherBuilderKey('teacher-a'),JSON.stringify(saved));f.state.reply=url=>url.includes('/catalog?')?catalogReply:teacher();await f.test.newAssignment(0);
 assert.equal(f.fields.title.value,'مسودتي');assert(f.questions[0].checked);assert(!f.questions[1].checked);assert(f.activity.checked);assert.equal(f.mode.value,'cards');assert.equal(f.state.shows.length,1);assert(f.state.shows[0].includes('teacherDraftStatus'));
 assert.equal(f.test.readTeacherBuilderDraft('teacher-b'),null);
 f.fields.title.value='عنوان معدّل';f.form.dispatchEvent(new f.context.Event('input'));assert.equal(JSON.parse(f.storage.get(f.test.teacherBuilderKey('teacher-a'))).fields.title,'عنوان معدّل');
 checks.push('The advanced teacher builder restores fields, matching questions and activity mode, autosaves edits, and isolates drafts by teacher');
}
{
 const f=fixture();f.state.reply=url=>url.includes('/catalog?')?catalogReply:teacher();await f.test.newAssignment(0);f.questions.forEach(q=>q.checked=true);f.form.dataset.smartQuestionOrder=JSON.stringify(['q2','q1']);f.form.dispatchEvent(new f.context.Event('input'));
 const before=f.test.teacherBuilderPayload(f.form);
 const g=fixture({storage:f.storage});g.state.reply=url=>url.includes('/catalog?')?catalogReply:teacher();await g.test.newAssignment(0);
 assert.equal(JSON.stringify(g.test.teacherBuilderPayload(g.form).questionIds),JSON.stringify(before.questionIds));assert.equal(before.questionIds[0],'q2');
 checks.push('Reviewed question order survives draft reload, preserving the request payload and answer-sheet numbering');
}
{
 const f=fixture();f.state.reply=url=>url.includes('/catalog?')?catalogReply:teacher();await f.test.newAssignment(0);f.questions[0].checked=true;
 let committed=null,created=0;
 f.state.reply=(url,options)=>{
  if(url.endsWith('/me'))return teacher();
  const payload=JSON.parse(options.body);
  if(!committed){committed=payload;created++;throw Error('Response lost after server commit');}
  assert.equal(payload.requestId,committed.requestId);return {id:'b'.repeat(32),url:'https://teacher.test/classroom#join/'+ 'c'.repeat(36),reused:true};
 };
 await assert.rejects(()=>f.form.submitHandler());assert.equal(created,1);
 const saved=JSON.parse(f.storage.get(f.test.teacherBuilderKey('teacher-a')));assert.equal(saved.requestId,committed.requestId);
 // Simulate a reload after the ambiguous network outcome.
 const g=fixture({storage:f.storage});g.state.reply=url=>url.includes('/catalog?')?catalogReply:teacher();await g.test.newAssignment(0);
 g.state.reply=(url,options)=>url.endsWith('/me')?teacher():(assert.equal(JSON.parse(options.body).requestId,committed.requestId),{id:'b'.repeat(32),url:'https://teacher.test/classroom#join/'+ 'c'.repeat(36),reused:true});
 await g.form.submitHandler();assert.equal(g.context.location.hash,'assignment/'+'b'.repeat(32));assert.equal(g.storage.get(g.test.teacherBuilderKey('teacher-a')),undefined);
 checks.push('A response lost after commit survives reload with the same request ID, restores the same assignment and clears its completed draft');
}
{
 const f=fixture();f.state.reply=url=>url.includes('/catalog?')?catalogReply:teacher();await f.test.newAssignment(0);f.questions[0].checked=true;
 let first=null,second=null;
 f.state.reply=(url,options)=>{if(url.endsWith('/me'))return teacher();first=JSON.parse(options.body);throw Error('Network error');};
 await assert.rejects(()=>f.form.submitHandler());f.fields.title.value='تكليف جديد مختلف';
 f.state.reply=(url,options)=>{if(url.endsWith('/me'))return teacher();second=JSON.parse(options.body);return {id:'d'.repeat(32),url:'https://teacher.test/classroom#join/'+ 'e'.repeat(36),roster:[]};};
 await f.form.submitHandler();assert.notEqual(first.requestId,second.requestId);assert.equal(second.title,'تكليف جديد مختلف');assert.equal(f.context.lastRoster.id,'d'.repeat(32));
 checks.push('Editing a payload after an ambiguous save generates a different request identity and cannot recover the older committed assignment as the new one');
}
{
 const f=fixture();f.state.reply=url=>url.includes('/catalog?')?catalogReply:teacher();await f.test.newAssignment(0);f.questions[0].checked=true;
 const gate=deferred();f.state.reply=url=>url.endsWith('/me')?gate.promise:{id:'f'.repeat(32)};const pending=f.form.submitHandler();f.fields.title.value='تعديل أثناء التحقق';gate.resolve(teacher());await pending;assert.equal(f.state.requests.filter(r=>r.url.endsWith('/assignments')).length,0);
 const g=fixture();g.state.reply=url=>url.includes('/catalog?')?catalogReply:teacher();await g.test.newAssignment(0);g.questions[0].checked=true;g.state.reply=teacher('teacher-b');await g.form.submitHandler();assert.equal(g.state.requests.filter(r=>r.url.endsWith('/assignments')).length,0);assert.equal(g.state.routes,1);
 checks.push('An altered form or changed teacher during account verification requires a new deliberate create action');
}
{
 const f=fixture();f.state.reply=url=>url.includes('/catalog?')?catalogReply:teacher();await f.test.newAssignment(0);f.questions[0].checked=true;
 const gate=deferred();f.state.reply=url=>url.endsWith('/me')?teacher():gate.promise;const pending=f.form.submitHandler();await new Promise(resolve=>setImmediate(resolve));f.fields.title.value='تغييرات جديدة';gate.resolve({id:'f'.repeat(32),url:'https://teacher.test/classroom#join/'+ 'a'.repeat(36)});await pending;
 assert.equal(f.context.lastRoster,undefined);assert.equal(JSON.parse(f.storage.get(f.test.teacherBuilderKey('teacher-a'))).fields.title,'تغييرات جديدة');assert(f.node('teacherDraftStatus').textContent.includes('بقيت التغييرات الجديدة'));
 checks.push('A late creation response preserves edits made while saving and provides access to the completed older assignment');
}
const result={passed:true,groups:checks.length,checks,limits:['Controlled DOM/network handlers are not a real hosted sign-in, mobile OS download receipt or print acceptance.']};
const output=process.argv.slice(2).find(value=>!value.startsWith('--'));
if(output){const out=path.resolve(output);await fs.mkdir(path.dirname(out),{recursive:true});await fs.writeFile(out,JSON.stringify(result,null,2)+'\n');}
console.log(JSON.stringify(result));
