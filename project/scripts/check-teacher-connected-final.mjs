import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash, randomBytes} from 'node:crypto';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';

const root=path.resolve(import.meta.dirname,'..');
process.chdir(root);
const baseline=process.argv.includes('--baseline');
const candidate=process.argv.includes('--candidate');
const output=path.resolve(process.argv.slice(2).find(value=>!value.startsWith('--'))||'docs/quality/teacher-connected-final-20261108.json');
const builtPath=path.join(root,'.sites-runtime/public81-draft-build/canonical-worker.js');
const sha=value=>createHash('sha256').update(value).digest('hex');
const id=()=>randomBytes(16).toString('hex');
const token=()=>randomBytes(32).toString('hex');
const origin='https://teacher-connected.test';
const checks=[],races=[],raceEvents=[],now=Date.now();
let clockEvidence=null;
let db;
const retryBarriers=new Map();
async function raceFixture(request){
 const value=await request.json();
 if(value.mode==='concurrent-retry'){
  const barrier=retryBarriers.get(value.tokenHash);
  barrier.entered();
  await barrier.resume;
 }else if(value.mode==='natural-expiry'){
  const enteredAt=Date.now();
  await new Promise(resolve=>setTimeout(resolve,Math.max(0,value.expiresAt-Date.now()+80)));
  raceEvents.push({mode:value.mode,tokenHash:value.tokenHash,enteredAt,expiresAt:value.expiresAt,continuedAt:Date.now()});
 }else if(value.mode==='rotate-csrf'){
  await db.prepare('UPDATE classroom_sessions SET csrf=? WHERE token_hash=?').bind('rotated-csrf',value.tokenHash).run();
 }else if(value.mode==='expire-access'){
  await db.prepare('UPDATE classroom_access SET expires_at=0 WHERE email=?').bind(value.email).run();
 }else{
  await db.prepare('DELETE FROM classroom_sessions WHERE token_hash=?').bind(value.tokenHash).run();
 }
 return Response.json({ok:true});
}
const workerBytes=await fs.readFile(builtPath),workerSha256=sha(workerBytes);
const entry=String.raw`
import worker from ${JSON.stringify(candidate?'./cloudflare/published81/modules/growth-entry.js':builtPath)};
${candidate?"import {route as archiveRoute} from './cloudflare/published81/archive-api.js';":''}
export default { async fetch(request,env,ctx){
 const wanted=request.headers.get('X-Local-Race-Write');
 const revoke=request.headers.get('X-Local-Race-Teacher');
 let fired=false;
 const before=async sql=>{if(!fired&&wanted&&sql.startsWith(wanted)){fired=true;await env.RACE_FIXTURE.fetch('https://local-fixture.test/',{method:'POST',body:revoke});}};
 const wrap=(statement,sql)=>new Proxy(statement,{get(target,key){
  if(key==='bind')return(...values)=>wrap(target.bind(...values),sql);
  if(['first','run','all'].includes(key))return async(...values)=>{await before(sql);return target[key](...values);};
  const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;
 }});
 const runtimeDB=wanted?new Proxy(env.DB,{get(target,key){
  if(key==='prepare')return sql=>wrap(target.prepare(sql),sql);
  if(key==='batch')return async statements=>{await before(wanted);return target.batch(statements);};
  const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;
 }}):env.DB;
 const runtime={...env,DB:runtimeDB};
 return ${candidate?'await archiveRoute(request,runtime,ctx,{previous:worker})||':''}worker.fetch(request,runtime,ctx);
}};`;
let candidateManifest=null;
const plugins=[];
if(candidate){
 const {patchTeacherWriteIntegrity}=await import('../cloudflare/published81/teacher-write-integrity.mjs');
 const {patchIndependentReassessmentKernel}=await import('../cloudflare/published81/independent-reassessment-build-patch.mjs');
 const {patchTestSubmission}=await import('../cloudflare/published81/answer-progression.mjs');
 const {patchServerReliability}=await import('../cloudflare/published81/server-reliability-build-patch.mjs');
 plugins.push({name:'teacher-integrity-candidate',setup(builder){
  builder.onLoad({filter:/published81[\\/]modules[\\/]worker-v46\.js$/},async args=>{
   const previous=patchServerReliability(patchTestSubmission(patchIndependentReassessmentKernel(await fs.readFile(args.path,'utf8')).code)).code;
   const patched=patchTeacherWriteIntegrity(previous);candidateManifest=patched.manifest;
   return {contents:patched.code,loader:'js'};
  });
  builder.onResolve({filter:/^\.\/independent-reassessment\.js$/},()=>({path:path.join(root,'cloudflare/published81/independent-reassessment.js')}));
 }});
}
const compiled=await build({stdin:{contents:entry,resolveDir:root},bundle:true,write:false,format:'esm',platform:'browser',external:['cloudflare:workers'],plugins});
const mf=new Miniflare({modules:true,script:compiled.outputFiles[0].text,compatibilityDate:'2026-05-22',cf:false,telemetry:{enabled:false},outboundService:async()=>new Response('External network is disabled in this isolated check',{status:503}),d1Databases:{DB:'teacher-connected-isolated'},bindings:{CLASSROOM_ENABLED:'1',CLASSROOM_ORIGIN:origin,CLASSROOM_ADMIN_EMAIL:'admin@example.test',GOOGLE_CLIENT_ID:'local-test-only',GOOGLE_CLIENT_SECRET:'local-test-only'},serviceBindings:{ASSETS:async()=>new Response('',{status:404}),RACE_FIXTURE:raceFixture}});
async function req(route,{method='GET',data,session,csrf,extra={},foreignOrigin}={}){
 const url=origin+(route.startsWith('/api/')?route:'/api/classroom'+route);
 const response=await mf.dispatchFetch(url,{method,headers:{Origin:foreignOrigin||origin,'Sec-Fetch-Site':foreignOrigin?'cross-site':'same-origin',...(session?{Cookie:session.cookie,'X-CSRF-Token':csrf??session.csrf}:{}),...(data===undefined?{}:{'Content-Type':'application/json'}),...extra},...(data===undefined?{}:{body:JSON.stringify(data)})});
 const text=await response.text();let body;try{body=JSON.parse(text);}catch{body=text;}
 return {status:response.status,headers:response.headers,body};
}
async function expect(promise,status=200,error){const result=await promise;assert.equal(result.status,status,JSON.stringify(result.body));if(error)assert.equal(result.body.error,error);return result;}
const post=(route,data,session,extra)=>req(route,{method:'POST',data,session,extra});
async function teacher(email='teacher-'+id()+'@example.test',{active=true}={}){
 const teacherId=id(),access=token(),csrf=token();
 await db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)').bind(teacherId,'fixture-'+teacherId,email,'معلم اختبار محلي','مدرسة اختبار معزولة',now).run();
 await db.prepare('INSERT INTO classroom_sessions VALUES(?,?,?,?)').bind(sha(access),teacherId,csrf,now+86400000).run();
 if(active)await db.prepare('INSERT INTO classroom_access VALUES(?,?,?,?)').bind(email,now+86400000,teacherId,now).run();
 return {id:teacherId,email,cookie:'__Host-nafs_teacher='+access,csrf,tokenHash:sha(access)};
}
async function count(table,where,values=[]){return (await db.prepare('SELECT COUNT(*) n FROM '+table+' WHERE '+where).bind(...values).first()).n;}
const studentSession=response=>({id:response.body.student.id,cookie:response.headers.get('Set-Cookie').split(';')[0],csrf:response.body.csrf});
function raceHeaders(teacher,write,mode='revoke',extra={}){return {'X-Local-Race-Write':write,'X-Local-Race-Teacher':JSON.stringify({tokenHash:teacher.tokenHash,email:teacher.email,mode,...extra})};}
let catalog,ordered,activity,owner;
function payload(overrides={}){return {requestId:id(),title:'اختبار رحلة مترابطة',className:'الثالث أ',grade:'g3',subject:'math',kind:'test',questionIds:ordered,activities:[],students:[],joinMode:'name',dueAt:null,...overrides};}
async function create(account=owner,overrides={}){const data=payload(overrides);const result=await expect(post('/assignments',data,account),201);return {...result.body,payload:data};}
async function join(assignment,name='طالب تجربة معزولة'){const attemptToken=token();const response=await expect(post('/join',{shareCode:assignment.url.split('/').at(-1),name,attemptToken}));return {...studentSession(response),attemptToken,state:response.body};}
function noKey(value){for(const q of value.questions||[])for(const field of ['correct','explanation'])assert.equal(Object.hasOwn(q,field),false,'Unsubmitted test leaked '+field);}
try{
 db=await mf.getD1Database('DB');
 const clockStart=Date.now();clockEvidence=await db.prepare("SELECT CAST(unixepoch('subsec')*1000 AS INTEGER) now_ms").first();const clockEnd=Date.now();assert(Number.isSafeInteger(clockEvidence.now_ms));assert(clockEvidence.now_ms>=clockStart-100&&clockEvidence.now_ms<=clockEnd+100);clockEvidence={...clockEvidence,hostStart:clockStart,hostEnd:clockEnd,expression:"CAST(unixepoch('subsec')*1000 AS INTEGER)"};
 const schema=JSON.parse(await fs.readFile('cloudflare/published81/schema-metadata.json','utf8')).result[0].results;
 for(const type of ['table','index'])for(const row of schema.filter(row=>row.type===type&&row.sql&&!row.name.startsWith('sqlite_')&&!row.name.startsWith('_cf_')))await db.prepare(row.sql).run();
 for(const sql of (await fs.readFile('cloudflare/published81/public82-content.sql','utf8')).split('--> statement-breakpoint').filter(sql=>sql.trim()))await db.prepare(sql).run();
 owner=await teacher();
 catalog=(await expect(req('/catalog?grade=g3&subject=math',{session:owner}))).body;
 ordered=[catalog.questions[2].id,catalog.questions[0].id,catalog.questions[1].id];
 activity={id:catalog.activities[0].id,mode:catalog.activities[0].modes[0]};

 const created=await create();
 const detail=(await expect(req('/assignments/'+created.id,{session:owner}))).body;
 assert.deepEqual(detail.questions.map(q=>q.id),ordered);
 assert.equal(detail.assignment.title,created.payload.title);
 const retry=(await expect(post('/assignments',created.payload,owner))).body;
 assert.equal(retry.id,created.id);assert.equal(retry.reused,true);
 assert.equal(await count('classroom_assignments','teacher_id=?',[owner.id]),1);
 const preview=(await expect(req('/join/'+created.url.split('/').at(-1)))).body;
 assert.deepEqual(preview.preview.questions.map(q=>q.id),ordered);noKey(preview.preview);
 const learner=await join(created);
 assert.deepEqual(learner.state.questions.map(q=>q.id),ordered);noKey(learner.state);
 const answers=Object.fromEntries(detail.questions.map((q,i)=>[q.id,{choice:i===0?(q.correct+1)%4:q.correct}]));
 await expect(post('/student/submit',{answers:{[ordered[0]]:answers[ordered[0]]}},learner),400,'answers_incomplete');
 const receipt=(await expect(post('/student/submit',{answers},learner))).body.submission;
 assert.equal(receipt.score,2);assert.equal(receipt.total,3);assert.equal(receipt.assisted,0);
 const report=(await expect(req('/assignments/'+created.id,{session:owner}))).body;
 assert.deepEqual(report.students[0].answers,Object.fromEntries(Object.entries(answers).map(([id,value])=>[id,{...value,assisted:false}])));assert.equal(report.students[0].score,2);
 const restored=(await expect(req('/student',{session:learner}))).body;
 assert.deepEqual(restored.submission,receipt);assert.deepEqual(restored.questions.map(q=>q.id),ordered);
 for(const q of restored.questions){assert.equal(q.correct,detail.questions.find(v=>v.id===q.id).correct);assert.equal(typeof q.explanation,'string');}
 const duplicate=(await expect(post('/student/submit',{answers:Object.fromEntries(detail.questions.map(q=>[q.id,{choice:q.correct}]))},learner))).body;
 assert.deepEqual(duplicate.submission,receipt);assert.equal(await count('classroom_submissions','student_id=?',[learner.id]),1);
 checks.push({id:'teacher-student-report',passed:true,evidence:'Actual built API/D1: ordered authoring, save retry, key-free test preview/join, incomplete rejection, one wrong answer, exact stored grade and immutable receipt recovered after reload.'});

 const other=await teacher();
 await expect(req('/assignments/'+created.id,{session:other}),404,'assignment_not_found');
 await expect(req('/assignments/'+created.id,{method:'PATCH',data:{closed:true},session:other}),404,'assignment_not_found');
 await expect(post('/assignments',payload(),owner,{'X-CSRF-Token':'invalid'}),403,'csrf_rejected');
 await expect(req('/assignments',{method:'POST',data:payload(),session:owner,foreignOrigin:'https://foreign.test'}),403,'origin_rejected');
 await expect(req('/assignments/'+created.id),401,'login_required');
 const share=(await expect(post('/assignments/'+created.id+'/report-shares',{studentId:learner.id,expiresInDays:1,includeName:false},owner),201)).body;
 const shared=(await expect(req('/shared-report?token='+share.url.split('/').at(-1)))).body;
 assert(!JSON.stringify(shared).includes(learner.state.student.name));
 await expect(req('/assignments/'+created.id+'/report-shares/'+share.id,{method:'DELETE',session:other}),404,'assignment_not_found');
 await expect(req('/assignments/'+created.id+'/report-shares/'+share.id,{method:'DELETE',session:owner}));
 await expect(req('/shared-report?token='+share.url.split('/').at(-1)),404);
 checks.push({id:'ownership-report-sharing',passed:true,evidence:'Unrelated/anonymous accounts cannot read or change the assignment; CSRF and foreign-origin writes reject; anonymous report snapshot omits name when requested and stops after revocation.'});

 await expect(req('/assignments/'+created.id,{method:'PATCH',data:{closed:true},session:owner}));
 assert.equal((await expect(req('/join/'+created.url.split('/').at(-1)))).body.preview,null);
 await expect(post('/join',{shareCode:created.url.split('/').at(-1),name:'طالب جديد',attemptToken:token()}),409,'assignment_closed');
 assert.deepEqual((await expect(post('/student/submit',{answers},learner))).body.submission,receipt);
 await expect(req('/assignments/'+created.id+'/archive',{method:'PATCH',data:{archived:true},session:owner}));
 await expect(req('/join/'+created.url.split('/').at(-1)),404,'assignment_not_found');
 assert((await expect(req('/archive?view=archived',{session:owner}))).body.assignments.some(a=>a.id===created.id));
 await expect(req('/assignments/'+created.id+'/archive',{method:'PATCH',data:{archived:false},session:owner}));
 assert.deepEqual((await expect(req('/assignments/'+created.id,{session:owner}))).body.students,report.students);
 await expect(req('/assignments/'+created.id,{method:'PATCH',data:{closed:false},session:owner}));
 checks.push({id:'close-archive-restore',passed:true,evidence:'Closing blocks new joins and retains prior receipt; archiving blocks the link; restoration preserves every stored grade/answer and permits explicit reopen.'});

 const coded=await create(owner,{joinMode:'code',students:['طالب برمز']});
 const codeLearner=studentSession(await expect(post('/join',{shareCode:coded.url.split('/').at(-1),code:coded.roster[0].code})));
 const rotated=(await expect(post('/assignments/'+coded.id+'/students/'+coded.roster[0].id+'/code',{},owner))).body;
 await expect(req('/student',{session:codeLearner}),401,'student_code_required');
 await expect(post('/join',{shareCode:coded.url.split('/').at(-1),code:coded.roster[0].code}),401,'invalid_student_code');
 const resumed=studentSession(await expect(post('/join',{shareCode:coded.url.split('/').at(-1),code:rotated.code})));
 assert.equal(resumed.id,codeLearner.id);
 checks.push({id:'student-access-rotation',passed:true,evidence:'Regenerating a student code invalidates the old code and every old student session while preserving the student record.'});

 const mixed=await create(owner,{activities:[activity]});const mixedStudent=await join(mixed,'طالب النشاط');
 const mixedDetail=(await expect(req('/assignments/'+mixed.id,{session:owner}))).body;
 const mixedAnswers=Object.fromEntries(mixedDetail.questions.map(q=>[q.id,{choice:q.correct}]));
 await expect(post('/student/submit',{answers:mixedAnswers},mixedStudent),400,'activities_incomplete');
 await expect(post('/student/activity',activity,mixedStudent));
 await expect(post('/student/submit',{answers:mixedAnswers},mixedStudent));
 assert.equal((await expect(req('/assignments/'+mixed.id,{session:owner}))).body.students[0].activities.length,1);
 const trialTeacher=await teacher(undefined,{active:false});
 const trial=await create(trialTeacher);
 await expect(post('/assignments',payload(),trialTeacher),403,'free_trial_used');
 assert.equal((await expect(post('/assignments',trial.payload,trialTeacher))).body.id,trial.id);
 await expect(req('/assignments/'+trial.id+'/archive',{method:'PATCH',data:{archived:true},session:trialTeacher}));
 await expect(post('/assignments',payload(),trialTeacher),403,'free_trial_used');
 checks.push({id:'mixed-activities-trial',passed:true,evidence:'A mixed assignment requires the assigned activity and returns it in the teacher report; the free account retains one immutable trial across retry and archive.'});

 if(!baseline){
  const racingTrial=await teacher(undefined,{active:false}),data=payload();
  const entered=Promise.withResolvers(),resume=Promise.withResolvers();
  retryBarriers.set(racingTrial.tokenHash,{entered:entered.resolve,resume:resume.promise});
  const first=post('/assignments',data,racingTrial,raceHeaders(racingTrial,'INSERT INTO classroom_assignments','concurrent-retry'));
  let second;
  try{
   await Promise.race([entered.promise,first.then(result=>assert.fail('Request finished before its write barrier: '+result.status))]);
   second=await expect(post('/assignments',data,racingTrial),201);
  }finally{
   resume.resolve();
  }
  const replay=await first;
  retryBarriers.delete(racingTrial.tokenHash);
  assert.equal(replay.status,200,JSON.stringify(replay.body));
  assert.equal(replay.body.id,second.body.id);
  for(const table of ['classroom_assignments','classroom_assignment_requests','classroom_trial_tests'])assert.equal(await count(table,'teacher_id=?',[racingTrial.id]),1);
  await expect(post('/assignments',payload(),racingTrial),403,'free_trial_used');
  races.push({id:'concurrent-trial-replay',response:[201,200],assignmentCount:1,trialCount:1});

  const admin=await teacher('admin@example.test',{active:false});
  const account=await teacher(undefined,{active:false});
  const free=await create(account);
  const activate={email:account.email,expiresAt:Date.now()+86400000,expectedUpdatedAt:0,note:'fixture'};
  const changeAccess=(data,session=admin)=>req('/access',{method:'PUT',data,session});
  await expect(changeAccess(activate,account),403,'admin_required');
  const granted=(await expect(changeAccess(activate))).body;
  const paid=await create(account,{kind:'practice'});
  await expect(changeAccess(activate),409,'access_changed');
  const renewal={...activate,expiresAt:activate.expiresAt+86400000,expectedUpdatedAt:granted.updatedAt};
  const renewed=(await expect(changeAccess(renewal))).body;
  assert.equal((await expect(changeAccess({...renewal,expectedUpdatedAt:renewed.updatedAt}))).body.reused,true);
  const revoked=(await expect(changeAccess({...renewal,expiresAt:0,expectedUpdatedAt:renewed.updatedAt}))).body;
  await expect(req('/assignments/'+paid.id,{session:account}),403,'subscription_required');
  const deniedReplay=await expect(post('/assignments',paid.payload,account),403,'free_trial_used');
  assert(!Object.hasOwn(deniedReplay.body,'url'));
  assert.equal((await expect(post('/assignments',free.payload,account))).body.id,free.id);
  assert.equal(await count('classroom_assignments','teacher_id=?',[account.id]),2);
  assert.equal(await count('classroom_access_events','email=?',[account.email]),3);
  await expect(changeAccess({...renewal,expectedUpdatedAt:revoked.updatedAt}));
  assert.equal((await expect(post('/assignments',paid.payload,account))).body.id,paid.id);
  checks.push({id:'manual-teacher-access-lifecycle',passed:true,evidence:'Actual admin activation, stale update rejection, renewal, identical renewal reuse, revocation and reactivation. Paid request replay stays hidden after revocation; the exact free-trial request remains available.'});
 }

 // Revoke a real local fixture session at the exact write boundary after normal auth.
 // No header or fabricated identity is ever sent to a hosted Site.
 {
  const t=await teacher();const data=payload({joinMode:'code',students:['طالب لا ينشأ بعد الخروج']});
  const response=await post('/assignments',data,t,raceHeaders(t,'INSERT INTO classroom_assignments'));
  const rows=await count('classroom_assignments','teacher_id=?',[t.id]);
  if(baseline){assert.equal(response.status,201);assert.equal(rows,1);}else{assert.equal(response.status,401,JSON.stringify(response.body));assert.equal(rows,0);assert.equal(await count('classroom_assignment_requests','teacher_id=?',[t.id]),0);assert.equal(await count('classroom_students','name=?',['طالب لا ينشأ بعد الخروج']),0);}
  races.push({id:'create-after-session-revoked',response:response.status,persisted:rows,fixed:!baseline});
 }
 {
  const t=await teacher();const response=await req('/profile',{method:'PUT',data:{name:'تغيير بعد الخروج',school:'مدرسة جديدة'},session:t,extra:raceHeaders(t,'UPDATE classroom_teachers')});
  const row=await db.prepare('SELECT name FROM classroom_teachers WHERE id=?').bind(t.id).first();
  if(baseline){assert.equal(response.status,200);assert.equal(row.name,'تغيير بعد الخروج');}else{assert.equal(response.status,401,JSON.stringify(response.body));assert.equal(row.name,'معلم اختبار محلي');}
  races.push({id:'profile-after-session-revoked',response:response.status,persisted:row.name==='تغيير بعد الخروج',fixed:!baseline});
 }
 {
  const t=await teacher(),a=await create(t);const response=await req('/assignments/'+a.id,{method:'PATCH',data:{closed:true},session:t,extra:raceHeaders(t,'UPDATE classroom_assignments SET closed')});
  const row=await db.prepare('SELECT closed FROM classroom_assignments WHERE id=?').bind(a.id).first();
  if(baseline){assert.equal(response.status,200);assert.equal(row.closed,1);}else{assert.equal(response.status,401,JSON.stringify(response.body));assert.equal(row.closed,0);}
  races.push({id:'close-after-session-revoked',response:response.status,persisted:!!row.closed,fixed:!baseline});
 }
 {
  const t=await teacher(),a=await create(t,{joinMode:'code',students:['طالب رمز سباق']}),s=a.roster[0];
  const learner=studentSession(await expect(post('/join',{shareCode:a.url.split('/').at(-1),code:s.code})));
  const before=await db.prepare('SELECT code_hash FROM classroom_students WHERE id=?').bind(s.id).first();
  const response=await post('/assignments/'+a.id+'/students/'+s.id+'/code',{},t,raceHeaders(t,'UPDATE classroom_students SET code_hash'));
  const after=await db.prepare('SELECT code_hash FROM classroom_students WHERE id=?').bind(s.id).first();
  if(baseline){assert.equal(response.status,200);assert.notEqual(before.code_hash,after.code_hash);assert.equal((await req('/student',{session:learner})).status,401);}else{assert.equal(response.status,401,JSON.stringify(response.body));assert.deepEqual(after,before);await expect(req('/student',{session:learner}));}
  races.push({id:'rotate-code-after-session-revoked',response:response.status,persisted:after.code_hash!==before.code_hash,fixed:!baseline});
 }
 {
  const t=await teacher(),a=await create(t);const response=await post('/assignments/'+a.id+'/report-shares',{expiresInDays:1,includeName:false},t,raceHeaders(t,'INSERT INTO classroom_report_shares'));
  const rows=await count('classroom_report_shares','assignment_id=?',[a.id]);
  if(baseline){assert.equal(response.status,201);assert.equal(rows,1);}else{assert.equal(response.status,401,JSON.stringify(response.body));assert.equal(rows,0);}
  races.push({id:'share-report-after-session-revoked',response:response.status,persisted:rows,fixed:!baseline});
 }
 {
  const t=await teacher(),a=await create(t);
  const share=(await expect(post('/assignments/'+a.id+'/report-shares',{expiresInDays:1,includeName:false},t),201)).body;
  const response=await req('/assignments/'+a.id+'/report-shares/'+share.id,{method:'DELETE',session:t,extra:raceHeaders(t,'UPDATE classroom_report_shares')});
  const row=await db.prepare('SELECT revoked_at FROM classroom_report_shares WHERE id=?').bind(share.id).first();
  if(baseline){assert.equal(response.status,200);assert.notEqual(row.revoked_at,null);}else{assert.equal(response.status,401,JSON.stringify(response.body));assert.equal(row.revoked_at,null);}
  races.push({id:'revoke-report-after-session-revoked',response:response.status,persisted:row.revoked_at!==null,fixed:!baseline});
 }
 if(!baseline){
  const t=await teacher(),a=await create(t),response=await req('/assignments/'+a.id,{method:'PATCH',data:{closed:true},session:t,extra:raceHeaders(t,'UPDATE classroom_assignments SET closed','expire-access')});
  assert.equal(response.status,403,JSON.stringify(response.body));assert.equal((await db.prepare('SELECT closed FROM classroom_assignments WHERE id=?').bind(a.id).first()).closed,0);
  const paid=await teacher(),data=payload();const createDenied=await post('/assignments',data,paid,raceHeaders(paid,'INSERT INTO classroom_assignments','expire-access'));
  assert.equal(createDenied.status,403,JSON.stringify(createDenied.body));assert.equal(await count('classroom_assignments','teacher_id=?',[paid.id]),0);
  races.push({id:'entitlement-expiry-before-write',response:403,persisted:0,fixed:true});
  const rotated=await teacher();
  const stale=await req('/profile',{method:'PUT',data:{name:'تغيير بجلسة قديمة',school:'مدرسة جديدة'},session:rotated,extra:raceHeaders(rotated,'UPDATE classroom_teachers','rotate-csrf')});
  assert.equal(stale.status,403,JSON.stringify(stale.body));assert.equal(stale.body.error,'csrf_rejected');
  assert.equal((await db.prepare('SELECT name FROM classroom_teachers WHERE id=?').bind(rotated.id).first()).name,'معلم اختبار محلي');
  const unsubscribed=await teacher(),u=await create(unsubscribed);
  const allowedShare=(await expect(post('/assignments/'+u.id+'/report-shares',{expiresInDays:1,includeName:false},unsubscribed),201)).body;
  await db.prepare('UPDATE classroom_access SET expires_at=0 WHERE email=?').bind(unsubscribed.email).run();
  await expect(req('/assignments/'+u.id+'/report-shares/'+allowedShare.id,{method:'DELETE',session:unsubscribed}));
  assert.notEqual((await db.prepare('SELECT revoked_at FROM classroom_report_shares WHERE id=?').bind(allowedShare.id).first()).revoked_at,null);
  races.push({id:'csrf-rotation-and-unpaid-revocation',response:403,persisted:0,fixed:true,entitlementFreeReportRevocationStillAllowed:true});
  const firstTrial=await teacher(undefined,{active:false}),trialPayload=payload();
  const deniedTrial=await post('/assignments',trialPayload,firstTrial,raceHeaders(firstTrial,'INSERT INTO classroom_assignments'));
  assert.equal(deniedTrial.status,401,JSON.stringify(deniedTrial.body));
  for(const table of ['classroom_assignments','classroom_assignment_requests','classroom_trial_tests'])assert.equal(await count(table,'teacher_id=?',[firstTrial.id]),0);
  await db.prepare('INSERT INTO classroom_sessions VALUES(?,?,?,?)').bind(firstTrial.tokenHash,firstTrial.id,firstTrial.csrf,now+86400000).run();
  const successfulTrial=await expect(post('/assignments',trialPayload,firstTrial),201);
  assert.equal(await count('classroom_trial_tests','teacher_id=?',[firstTrial.id]),1);
  assert.equal((await expect(post('/assignments',trialPayload,firstTrial))).body.id,successfulTrial.body.id);
  races.push({id:'denied-create-transaction-and-trial-recovery',response:401,persisted:0,fixed:true,retryAfterValidSessionCreatesExactlyOneTrial:true});
  const expiring=await teacher(),expiresAt=Date.now()+1500;
  await db.prepare('UPDATE classroom_sessions SET expires_at=? WHERE token_hash=?').bind(expiresAt,expiring.tokenHash).run();
  const naturalSession=await req('/profile',{method:'PUT',data:{name:'تغيير بعد انتهاء الوقت',school:'مدرسة جديدة'},session:expiring,extra:raceHeaders(expiring,'UPDATE classroom_teachers','natural-expiry',{expiresAt})});
  const reached=raceEvents.find(event=>event.tokenHash===expiring.tokenHash);assert(reached&&reached.enteredAt<expiresAt&&reached.continuedAt>expiresAt,'Request must reach the write while valid and continue only after natural expiry');
  assert.equal(naturalSession.status,401,JSON.stringify(naturalSession.body));assert.equal((await db.prepare('SELECT name FROM classroom_teachers WHERE id=?').bind(expiring.id).first()).name,'معلم اختبار محلي');
  const expiringAccess=await teacher(),accessEndsAt=Date.now()+1500;
  await db.prepare('UPDATE classroom_access SET expires_at=? WHERE email=?').bind(accessEndsAt,expiringAccess.email).run();
  const naturalAccess=await post('/assignments',payload(),expiringAccess,raceHeaders(expiringAccess,'INSERT INTO classroom_assignments','natural-expiry',{expiresAt:accessEndsAt}));
  const accessReached=raceEvents.find(event=>event.tokenHash===expiringAccess.tokenHash);assert(accessReached&&accessReached.enteredAt<accessEndsAt&&accessReached.continuedAt>accessEndsAt);
  assert.equal(naturalAccess.status,403,JSON.stringify(naturalAccess.body));assert.equal(await count('classroom_assignments','teacher_id=?',[expiringAccess.id]),0);
  races.push({id:'natural-expiry-after-request-before-write',response:[401,403],persisted:0,fixed:true,sessionTiming:{enteredAt:reached.enteredAt,expiresAt,continuedAt:reached.continuedAt},entitlementTiming:{enteredAt:accessReached.enteredAt,expiresAt:accessEndsAt,continuedAt:accessReached.continuedAt}});

  const archiveOwner=await teacher(),archiveAssignment=await create(archiveOwner);
  const archiveCsrf=await req('/assignments/'+archiveAssignment.id+'/archive',{method:'PATCH',data:{archived:true},session:archiveOwner,extra:raceHeaders(archiveOwner,'UPDATE classroom_assignments AS a','rotate-csrf')});
  assert.equal(archiveCsrf.status,403,JSON.stringify(archiveCsrf.body));assert.equal(archiveCsrf.body.error,'csrf_rejected');
  assert.equal((await db.prepare('SELECT archived FROM classroom_assignments WHERE id=?').bind(archiveAssignment.id).first()).archived,0);
  const archiveExpired=await teacher(),archiveExpiredAssignment=await create(archiveExpired),archiveExpiresAt=Date.now()+1500;
  await db.prepare('UPDATE classroom_sessions SET expires_at=? WHERE token_hash=?').bind(archiveExpiresAt,archiveExpired.tokenHash).run();
  const archiveExpiry=await req('/assignments/'+archiveExpiredAssignment.id+'/archive',{method:'PATCH',data:{archived:true},session:archiveExpired,extra:raceHeaders(archiveExpired,'UPDATE classroom_assignments AS a','natural-expiry',{expiresAt:archiveExpiresAt})});
  const archiveTiming=raceEvents.find(event=>event.tokenHash===archiveExpired.tokenHash);
  assert(archiveTiming&&archiveTiming.enteredAt<archiveExpiresAt&&archiveTiming.continuedAt>archiveExpiresAt,'Archive request must reach its write before session expiry and resume after it');
  assert.equal(archiveExpiry.status,401,JSON.stringify(archiveExpiry.body));assert.equal(archiveExpiry.body.error,'login_required');
  assert.equal((await db.prepare('SELECT archived FROM classroom_assignments WHERE id=?').bind(archiveExpiredAssignment.id).first()).archived,0);
  races.push({id:'archive-csrf-and-natural-expiry-before-write',response:[403,401],persisted:0,fixed:true,sessionTiming:{enteredAt:archiveTiming.enteredAt,expiresAt:archiveExpiresAt,continuedAt:archiveTiming.continuedAt}});

  const rotatingOwner=await teacher(),rotatingAssignment=await create(rotatingOwner,{joinMode:'code',students:['طالب إكمال المعاملة']}),rotatingStudent=rotatingAssignment.roster[0];
  const oldSession=studentSession(await expect(post('/join',{shareCode:rotatingAssignment.url.split('/').at(-1),code:rotatingStudent.code})));
  assert(/^[a-f0-9]{32}$/.test(rotatingStudent.id)&&/^[a-f0-9]{64}$/.test(rotatingOwner.tokenHash));
  // Test-only trigger forces expiry after the authorized update inside the same
  // real D1 transaction. The operation must still invalidate the old sessions.
  await db.prepare("CREATE TRIGGER fixture_expire_after_code_update AFTER UPDATE OF code_hash ON classroom_students WHEN NEW.id='"+rotatingStudent.id+"' BEGIN UPDATE classroom_sessions SET expires_at=0 WHERE token_hash='"+rotatingOwner.tokenHash+"'; END").run();
  const newCode=(await expect(post('/assignments/'+rotatingAssignment.id+'/students/'+rotatingStudent.id+'/code',{},rotatingOwner))).body.code;
  await expect(req('/student',{session:oldSession}),401,'student_code_required');
  await expect(post('/join',{shareCode:rotatingAssignment.url.split('/').at(-1),code:rotatingStudent.code}),401,'invalid_student_code');
  assert.equal(studentSession(await expect(post('/join',{shareCode:rotatingAssignment.url.split('/').at(-1),code:newCode}))).id,rotatingStudent.id);
  races.push({id:'code-rotation-completes-authorized-transaction',fixed:true,oldStudentSessionInvalidated:true,localTriggerExpiresTeacherAfterFirstWrite:true});
 }
 assert.equal(sha(await fs.readFile(builtPath)),workerSha256,'Built artifact changed during check');
 const reportData={passed:true,baselineReproduction:baseline,mode:candidate?'source-candidate-isolated':'built-worker-isolated',builtArtifact:{path:path.relative(root,builtPath),sha256:workerSha256},candidateManifest,clockEvidence,checks,races,limits:['This runs actual API code and SQLite/D1 transactions locally with explicit fixture sessions, not live Google or hosted Sites authentication.','No real browser, physical phone receipt, printer, public deployment or production database is used.','Full UI state, keyboard and PDF rendering remain separately tested. The public self-study question bank is not a secure examination bank.']};
 await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(reportData,null,2)+'\n');console.log(JSON.stringify({passed:true,mode:reportData.mode,baseline,checks:checks.length,races:races.length,output}));
}catch(error){await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify({passed:false,baselineReproduction:baseline,candidate,builtArtifact:{path:path.relative(root,builtPath),sha256:workerSha256},clockEvidence,checks,races,error:String(error.stack||error)},null,2)+'\n');throw error;}
finally{await mf.dispose();}
