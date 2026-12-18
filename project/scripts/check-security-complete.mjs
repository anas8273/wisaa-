import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {patchIndependentReassessmentKernel} from '../cloudflare/published81/independent-reassessment-build-patch.mjs';
import {patchTestSubmission} from '../cloudflare/published81/answer-progression.mjs';
import {patchServerReliability} from '../cloudflare/published81/server-reliability-build-patch.mjs';

const root=path.resolve(import.meta.dirname,'..');process.chdir(root);
const baseline=process.argv.includes('--baseline');
const built=process.argv.includes('--built');
assert(!(baseline&&built),'--baseline and --built are separate checks');
const builtWorker=path.join(root,'.sites-runtime/public81-draft-build/canonical-worker.js');
const output=path.resolve(process.argv.slice(2).find(value=>!value.startsWith('--'))||'.sites-runtime/security-complete/'+(baseline?'baseline':'checks')+'.json');
const origin='https://security-complete.test',checks=[],raceEvents=[],now=Date.now();
const id=()=>randomBytes(16).toString('hex'),token=()=>randomBytes(32).toString('hex'),hash=value=>createHash('sha256').update(value).digest('hex');
let db;
// Built mode exercises the shipping canonical worker without source-patch hooks.
// The wrapper only injects local session revocation/rotation/expiry fixtures.
const entry=(built?`import previous from ${JSON.stringify(builtWorker)};\n`:
 `import previous from './cloudflare/published81/modules/growth-entry.js';\nimport {route} from './cloudflare/published81/archive-api.js';\n`)+String.raw`export default{async fetch(request,env,ctx){
 const revoke=request.headers.get('X-Fixture-Student-Write-Race')||request.headers.get('X-Fixture-Revoke-Before-Write');
 let fired=false;
 const wrap=statement=>new Proxy(statement,{get(target,key){
  if(key==='bind')return(...values)=>wrap(target.bind(...values));
  if(key==='first'||key==='run')return async(...args)=>{if(!fired){fired=true;await env.FIXTURE_GATE.fetch('https://fixture.test/',{method:'POST',body:revoke});}return target[key](...args);};
  const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;
 }});
 const DB=revoke?new Proxy(env.DB,{get(target,key){
  if(key==='prepare')return sql=>/^INSERT INTO classroom_(submissions|activity_completions)\b/.test(sql)?wrap(target.prepare(sql)):target.prepare(sql);
  const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;
 }}):env.DB;
 const runtime={...env,DB};return `+(built?'previous.fetch(request,runtime,ctx)':
 'await route(request,runtime,ctx,{previous})||previous.fetch(request,runtime,ctx)')+String.raw`;
}};`;
const builtHash=built?hash(await fs.readFile(builtWorker)):null;
const compiled=await build({stdin:{contents:entry,resolveDir:root},bundle:true,write:false,format:'esm',platform:'browser',external:['cloudflare:workers'],plugins:built?[]:[{name:'security-complete',setup(builder){
 builder.onLoad({filter:/published81[\\/]modules[\\/]worker-v46\.js$/},async args=>{
  let code=patchTestSubmission(patchIndependentReassessmentKernel(await fs.readFile(args.path,'utf8')).code);
  if(!baseline)code=patchServerReliability(code).code;
  return {contents:code,loader:'js'};
 });
 builder.onResolve({filter:/^\.\/independent-reassessment\.js$/},()=>({path:path.join(root,'cloudflare/published81/independent-reassessment.js')}));
}}]});
async function studentWriteRace(request){
 const raw=await request.text(),value=raw.startsWith('{')?JSON.parse(raw):{tokenHash:raw,mode:'revoke'};
 if(value.mode==='natural-expiry'){
  const enteredAt=Date.now();await new Promise(resolve=>setTimeout(resolve,Math.max(0,value.expiresAt-Date.now()+80)));
  raceEvents.push({mode:value.mode,tokenHash:value.tokenHash,enteredAt,expiresAt:value.expiresAt,continuedAt:Date.now()});
 }else if(value.mode==='rotate-csrf')await db.prepare('UPDATE classroom_student_sessions SET csrf=? WHERE token_hash=?').bind('rotated-student-csrf',value.tokenHash).run();
 else await db.prepare('DELETE FROM classroom_student_sessions WHERE token_hash=?').bind(value.tokenHash).run();
 return Response.json({ok:true});
}
const mf=new Miniflare({modules:true,script:compiled.outputFiles[0].text,compatibilityDate:'2026-05-22',cf:false,telemetry:{enabled:false},outboundService:async()=>new Response('External network is disabled in this isolated check',{status:503}),d1Databases:{DB:'security-complete-isolated'},bindings:{CLASSROOM_ENABLED:'1',CLASSROOM_ORIGIN:origin,CLASSROOM_ADMIN_EMAIL:'admin@example.test',GOOGLE_CLIENT_ID:'local-fixture',GOOGLE_CLIENT_SECRET:'local-fixture'},serviceBindings:{ASSETS:async()=>new Response('',{status:404}),FIXTURE_GATE:studentWriteRace}});
async function req(route,{method='GET',data,session,csrf,extra={}}={}){
 const response=await mf.dispatchFetch(origin+(route.startsWith('/api/')?route:'/api/classroom'+route),{method,headers:{Origin:origin,'Sec-Fetch-Site':'same-origin',...(session?{Cookie:session.cookie,'X-CSRF-Token':csrf??session.csrf}:{}),...(data===undefined?{}:{'Content-Type':'application/json'}),...extra},...(data===undefined?{}:{body:JSON.stringify(data)})});
 return {status:response.status,body:await response.json(),headers:response.headers};
}
const post=(route,data,session,extra)=>req(route,{method:'POST',data,session,extra});
const ok=async(promise,status=200,error)=>{const result=await promise;assert.equal(result.status,status,JSON.stringify(result.body));if(error)assert.equal(result.body.error,error);return result;};
async function teacher(email){
 const teacherId=id(),access=token(),csrf=token();
 await db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)').bind(teacherId,'isolated-'+teacherId,email,'معلم التحقق','مدرسة التحقق',now).run();
 await db.prepare('INSERT INTO classroom_sessions VALUES(?,?,?,?)').bind(hash(access),teacherId,csrf,now+86400000).run();
 await db.prepare('INSERT INTO classroom_access VALUES(?,?,?,?)').bind(email,now+86400000,teacherId,now).run();
 return {id:teacherId,email,cookie:'__Host-nafs_teacher='+access,csrf};
}
const studentSession=response=>({id:response.body.student.id,cookie:response.headers.get('Set-Cookie').split(';')[0],csrf:response.body.csrf});
let teacherAccount,catalog,question,activity;
async function assignment({activities=[],kind='test',name='طالب التحقق',questionIds=[question.id]}={}){
 const created=(await ok(post('/assignments',{requestId:id(),title:'تدقيق سلامة التسليم',className:'الثالث أ',grade:'g3',subject:'math',kind,questionIds,activities,students:[],joinMode:'name',dueAt:null},teacherAccount),201)).body;
 const detail=(await ok(req('/assignments/'+created.id,{session:teacherAccount}))).body;
 const joined=await ok(post('/join',{shareCode:created.url.split('/').at(-1),name,attemptToken:token()}));
 return {created,detail,student:studentSession(joined),answers:Object.fromEntries(detail.questions.map(q=>[q.id,{choice:q.correct}]))};
}
async function count(sql,value){return (await db.prepare(sql).bind(value).first()).n;}
try{
 db=await mf.getD1Database('DB');
 const schema=JSON.parse(await fs.readFile('cloudflare/published81/schema-metadata.json','utf8')).result[0].results;
 for(const type of ['table','index'])for(const row of schema.filter(row=>row.type===type&&row.sql&&!row.name.startsWith('sqlite_')&&!row.name.startsWith('_cf_')))await db.prepare(row.sql).run();
 if(built)for(const sql of (await fs.readFile('cloudflare/published81/public82-content.sql','utf8')).split('--> statement-breakpoint').filter(sql=>sql.trim()))await db.prepare(sql).run();
 teacherAccount=await teacher('teacher@example.test');
 catalog=(await ok(req('/catalog?grade=g3&subject=math',{session:teacherAccount}))).body;
 question=catalog.questions[0];activity={id:catalog.activities[0].id,mode:catalog.activities[0].modes[0]};
 const mixed=await assignment({activities:[activity]});
 if(baseline){
  const first=await post('/student/submit',{answers:mixed.answers},mixed.student);
  const late=await post('/student/activity',activity,mixed.student);
  await db.prepare('UPDATE classroom_assignments SET closed=1 WHERE id=?').bind(mixed.created.id).run();
  const retry=await post('/student/submit',{answers:mixed.answers},mixed.student);
  assert.equal(first.status,200);assert.equal(late.status,200);assert.equal(retry.status,409);
  checks.push({reproduced:'mixed assignment finalized before required activity',status:first.status},{reproduced:'new activity evidence written after final submission',status:late.status,rows:await count('SELECT COUNT(*) n FROM classroom_activity_completions WHERE student_id=?',mixed.student.id)},{reproduced:'successful submission retry rejected after manual close',status:retry.status,error:retry.body.error});
 }else{
  await ok(post('/student/submit',{answers:mixed.answers},mixed.student),400,'activities_incomplete');
  assert.equal(await count('SELECT COUNT(*) n FROM classroom_submissions WHERE student_id=?',mixed.student.id),0);
  await ok(post('/student/activity',activity,mixed.student));
  const receipt=(await ok(post('/student/submit',{answers:mixed.answers},mixed.student))).body.submission;
  assert.equal(receipt.score,1);
  const recorded=await db.prepare('SELECT * FROM classroom_activity_completions WHERE student_id=?').bind(mixed.student.id).first();
  const repeated=(await ok(post('/student/activity',{...activity,assisted:true},mixed.student))).body;
  assert.equal(repeated.reused,true);assert.deepEqual(await db.prepare('SELECT * FROM classroom_activity_completions WHERE student_id=?').bind(mixed.student.id).first(),recorded);
  checks.push('Mixed assignments require every assigned activity before finalization; retrying a recorded activity preserves its timestamp and assistance flag');

  await db.prepare('UPDATE classroom_assignments SET closed=1 WHERE id=?').bind(mixed.created.id).run();
  assert.deepEqual((await ok(post('/student/submit',{answers:{}},mixed.student))).body.submission,receipt);
  await ok(req('/student/submit',{method:'POST',data:{answers:mixed.answers},session:mixed.student,csrf:'wrong'}),403,'csrf_rejected');
  await db.prepare('UPDATE classroom_assignments SET closed=0,due_at=? WHERE id=?').bind(now-1000,mixed.created.id).run();
  assert.deepEqual((await ok(post('/student/submit',{answers:mixed.answers},mixed.student))).body.submission,receipt);
  await db.prepare('UPDATE classroom_access SET expires_at=0 WHERE email=?').bind(teacherAccount.email).run();
  assert.deepEqual((await ok(post('/student/submit',{answers:mixed.answers},mixed.student))).body.submission,receipt);
  assert.equal(await count('SELECT COUNT(*) n FROM classroom_submissions WHERE student_id=?',mixed.student.id),1);
  await db.prepare('UPDATE classroom_access SET expires_at=? WHERE email=?').bind(now+86400000,teacherAccount.email).run();
  checks.push('Successful submission retries recover the exact receipt after closure, deadline or entitlement expiry; CSRF remains required and no second submission is stored');

  const historical=await assignment({activities:[activity],name:'تسليم محفوظ سابقاً'});
  await db.prepare('INSERT INTO classroom_submissions(student_id,answers,score,total,assisted,submitted_at) VALUES(?,?,?,?,?,?)').bind(historical.student.id,JSON.stringify(historical.answers),1,1,0,now).run();
  await ok(post('/student/activity',activity,historical.student),409,'already_submitted');
  assert.equal(await count('SELECT COUNT(*) n FROM classroom_activity_completions WHERE student_id=?',historical.student.id),0);
  checks.push('A pre-existing final submission with missing activities cannot acquire new activity evidence after finalization');

  const fresh=await assignment();
  await ok(post('/student/submit',{answers:{}},fresh.student),400,'answers_incomplete');
  await ok(post('/student/submit',{answers:{[question.id]:{choice:4}}},fresh.student),400,'invalid_answers');
  assert.equal(await count('SELECT COUNT(*) n FROM classroom_submissions WHERE student_id=?',fresh.student.id),0);
  await db.prepare('UPDATE classroom_assignments SET closed=1 WHERE id=?').bind(fresh.created.id).run();
  await ok(post('/student/submit',{answers:fresh.answers},fresh.student),409,'assignment_closed');
  assert.equal(await count('SELECT COUNT(*) n FROM classroom_submissions WHERE student_id=?',fresh.student.id),0);
  checks.push('Receipt recovery never admits a new incomplete, malformed or closed-assignment submission');

  const practice=await assignment({kind:'practice',questionIds:catalog.questions.slice(0,2).map(q=>q.id)});
  const [firstPractice,secondPractice]=practice.detail.questions;
  for(const answers of [{},{[firstPractice.id]:{choice:firstPractice.correct}},{...practice.answers,[secondPractice.id]:{choice:null}}]){
   await ok(post('/student/submit',{answers},practice.student),400,'answers_incomplete');
   assert.equal(await count('SELECT COUNT(*) n FROM classroom_submissions WHERE student_id=?',practice.student.id),0);
  }
  await ok(post('/student/submit',{answers:{...practice.answers,[secondPractice.id]:{choice:4}}},practice.student),400,'invalid_answers');
  assert.equal(await count('SELECT COUNT(*) n FROM classroom_submissions WHERE student_id=?',practice.student.id),0);
  const practiceAnswers={...practice.answers,[firstPractice.id]:{choice:firstPractice.correct,assisted:true}};
  const practiceReceipt=(await ok(post('/student/submit',{answers:practiceAnswers},practice.student))).body.submission;
  assert.equal(practiceReceipt.score,2);assert.equal(practiceReceipt.total,2);assert.equal(practiceReceipt.assisted,1);
  assert.deepEqual((await ok(post('/student/submit',{answers:{}},practice.student))).body.submission,practiceReceipt);
  assert.equal(await count('SELECT COUNT(*) n FROM classroom_submissions WHERE student_id=?',practice.student.id),1);
  checks.push('Practice rejects empty, partial, null-choice and invalid-choice submissions without a stored result; complete answers retain assistance and an immutable retry receipt');

  const activityOnly=await assignment({kind:'practice',questionIds:[],activities:[activity]});
  await ok(post('/student/submit',{answers:{}},activityOnly.student),400,'activities_incomplete');
  await ok(post('/student/activity',activity,activityOnly.student));
  const activityReceipt=(await ok(post('/student/submit',{answers:{}},activityOnly.student))).body.submission;
  assert.equal(activityReceipt.total,0);assert.equal(activityReceipt.score,0);
  assert.equal(await count('SELECT COUNT(*) n FROM classroom_submissions WHERE student_id=?',activityOnly.student.id),1);
  checks.push('Activity-only practice can still finalize with no question answers after every assigned activity is completed');

  const race=await assignment(),raceHash=hash(race.student.cookie.split('=')[1]);
  await ok(post('/student/submit',{answers:race.answers},race.student,{'X-Fixture-Revoke-Before-Write':raceHash}),401,'student_code_required');
  assert.equal(await count('SELECT COUNT(*) n FROM classroom_submissions WHERE student_id=?',race.student.id),0);
  const activityRace=await assignment({activities:[activity]}),activityHash=hash(activityRace.student.cookie.split('=')[1]);
  await ok(post('/student/activity',activity,activityRace.student,{'X-Fixture-Revoke-Before-Write':activityHash}),401,'student_code_required');
  assert.equal(await count('SELECT COUNT(*) n FROM classroom_activity_completions WHERE student_id=?',activityRace.student.id),0);
  checks.push('Revoking a student session between initial authorization and either write prevents final submission and activity evidence atomically');

  for(const target of ['submission','activity']){
   const rotated=await assignment({activities:target==='activity'?[activity]:[]}),rotatedHash=hash(rotated.student.cookie.split('=')[1]);
   const rotatedRoute=target==='activity'?'/student/activity':'/student/submit',rotatedData=target==='activity'?activity:{answers:rotated.answers};
   await ok(post(rotatedRoute,rotatedData,rotated.student,{'X-Fixture-Student-Write-Race':JSON.stringify({mode:'rotate-csrf',tokenHash:rotatedHash})}),403,'csrf_rejected');
   const table=target==='activity'?'classroom_activity_completions':'classroom_submissions';
   assert.equal(await count('SELECT COUNT(*) n FROM '+table+' WHERE student_id=?',rotated.student.id),0);
   const expired=await assignment({activities:target==='activity'?[activity]:[]}),expiredHash=hash(expired.student.cookie.split('=')[1]),expiresAt=Date.now()+1500;
   await db.prepare('UPDATE classroom_student_sessions SET expires_at=? WHERE token_hash=?').bind(expiresAt,expiredHash).run();
   await ok(post(rotatedRoute,target==='activity'?activity:{answers:expired.answers},expired.student,{'X-Fixture-Student-Write-Race':JSON.stringify({mode:'natural-expiry',tokenHash:expiredHash,expiresAt})}),401,'student_code_required');
   const timing=raceEvents.find(event=>event.tokenHash===expiredHash);
   assert(timing&&timing.enteredAt<expiresAt&&timing.continuedAt>expiresAt,'Student write must begin with a valid session and resume after natural expiry');
   assert.equal(await count('SELECT COUNT(*) n FROM '+table+' WHERE student_id=?',expired.student.id),0);
  }
  checks.push('Student submission and activity writes recheck the same CSRF and database-clock expiry at execution; rotated or naturally expired sessions leave no records');

  const concurrent=await assignment();
  const simultaneous=await Promise.all([post('/student/submit',{answers:concurrent.answers},concurrent.student),post('/student/submit',{answers:Object.fromEntries(concurrent.detail.questions.map(q=>[q.id,{choice:(q.correct+1)%4}]))},concurrent.student)]);
  simultaneous.forEach(result=>assert.equal(result.status,200));
  assert.deepEqual(simultaneous[0].body.submission,simultaneous[1].body.submission);
  assert.equal(await count('SELECT COUNT(*) n FROM classroom_submissions WHERE student_id=?',concurrent.student.id),1);
  checks.push('Two simultaneous final-submit requests preserve one immutable receipt regardless of answer differences');

  const other=await teacher('other@example.test');
  await ok(req('/assignments/'+mixed.created.id,{session:other}),404,'assignment_not_found');
  await ok(req('/assignments/'+mixed.created.id+'/archive',{method:'PATCH',data:{archived:true},session:other}),404,'assignment_not_found');
  await ok(req('/assignments/'+mixed.created.id+'/archive',{method:'PATCH',data:{archived:true},session:teacherAccount}));
  await ok(post('/student/submit',{answers:mixed.answers},mixed.student),404,'assignment_not_found');
  await ok(req('/assignments/'+mixed.created.id+'/archive',{method:'PATCH',data:{archived:false},session:teacherAccount}));
  assert.deepEqual((await ok(req('/student',{session:mixed.student}))).body.submission,receipt);
  checks.push('Cross-teacher ownership stays concealed; archived-link access remains closed and restoration preserves the original receipt');

  const admin=await teacher('admin@example.test'),principal=await teacher('principal@example.test');
  await ok(req('/api/school/schools',{session:teacherAccount}),403,'admin_required');
  const school=(await ok(post('/api/school/schools',{name:'مدرسة موافقة المشاركة',principalEmail:principal.email},admin),201)).body;
  await ok(post('/api/school/invitations/'+school.invitationId+'/accept',{shareFutureTests:true},other),404,'invitation_not_found');
  await ok(post('/api/school/invitations/'+school.invitationId+'/accept',{},principal),400,'consent_required');
  await ok(post('/api/school/invitations/'+school.invitationId+'/accept',{shareFutureTests:true},principal));
  await ok(req('/api/school/membership',{method:'DELETE',session:principal}),409,'last_principal');
  await ok(req('/api/school/overview?school='+school.school.id,{session:other}),404,'school_not_found');
  const invitation=(await ok(post('/api/school/invitations',{email:teacherAccount.email,role:'teacher'},principal),201)).body;
  await ok(post('/api/school/invitations',{email:other.email,role:'principal'},principal),400,'invalid_invitation');
  await ok(post('/api/school/invitations/'+invitation.id+'/accept',{shareFutureTests:true},teacherAccount));
  await ok(req('/api/school/overview',{session:teacherAccount}),404,'school_not_found');
  const beforeShare=(await ok(req('/api/school/overview',{session:principal}))).body;
  assert.equal(beforeShare.summary.tests,0,'Consent cannot auto-share assignments created before acceptance');
  checks.push('School invitations require the addressed account and explicit consent; teachers cannot read principal aggregates or grant principal roles, unrelated accounts are concealed, and the last principal cannot orphan the school');

  const shared=await assignment({name:'اسم طالب لا يظهر في التجميع'});
  const overview=(await ok(req('/api/school/overview',{session:principal}))).body;
  assert.equal(overview.summary.tests,1);assert.equal(overview.summary.participations,1);
  assert(!JSON.stringify(overview).includes('اسم طالب لا يظهر في التجميع'));
  await ok(req('/api/school/assignments/'+shared.created.id+'/sharing',{method:'DELETE',session:other}),404,'assignment_not_found');
  await ok(req('/api/school/preference',{method:'PUT',data:{autoShare:false},session:teacherAccount}));
  await assignment();
  assert.equal((await ok(req('/api/school/overview',{session:principal}))).body.summary.tests,1);
  await ok(req('/api/school/assignments/'+shared.created.id+'/sharing',{method:'DELETE',session:teacherAccount}));
  assert.equal((await ok(req('/api/school/overview',{session:principal}))).body.summary.tests,0);
  await ok(req('/api/school/assignments/'+shared.created.id+'/sharing',{method:'PUT',data:{consent:false},session:teacherAccount}),400,'consent_required');
  await ok(req('/api/school/assignments/'+shared.created.id+'/sharing',{method:'PUT',data:{consent:true},session:teacherAccount}));
  await ok(req('/api/school/members/'+teacherAccount.id,{method:'DELETE',session:principal,csrf:'wrong'}),403,'csrf_rejected');
  await ok(req('/api/school/members/'+teacherAccount.id,{method:'DELETE',session:principal}));
  assert.equal((await ok(req('/api/school/overview',{session:principal}))).body.summary.tests,0);
  assert.equal((await ok(req('/assignments/'+shared.created.id,{session:teacherAccount}))).body.assignment.id,shared.created.id);
  checks.push('School sharing includes only consented subsequent assignments; stopping auto-share, withdrawing one test, and revoking membership remove school visibility without deleting teacher records or exposing student names in aggregates');
 }
 const manifest=JSON.parse(await fs.readFile('cloudflare/published81/module-manifest.json','utf8'));
 for(const row of manifest)assert.equal(hash(await fs.readFile('cloudflare/published81/modules/'+row.name)),row.sha256);
 const artifact=built?{path:path.relative(root,builtWorker),sha256:builtHash,sourcePatchesAppliedByTest:false}:null;
 if(built)assert.equal(hash(await fs.readFile(builtWorker)),builtHash,'Built worker changed during the security check');
 const report={passed:true,baselineReproduction:baseline,builtArtifact:artifact,checks,raceEvents,limits:[built?'Built canonical worker with isolated D1; synthetic local fixture sessions only.':'Isolated actual API kernel and D1; synthetic local fixture sessions only.','No live Google, physical device, hosted identity or production data is used.','This is workflow integrity, not secrecy of the public self-study question bank.']};
 await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(report,null,2));console.log(JSON.stringify({passed:true,baselineReproduction:baseline,built,checks:checks.length,output}));
}catch(error){await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify({passed:false,baselineReproduction:baseline,builtArtifact:built?{path:path.relative(root,builtWorker),sha256:builtHash,sourcePatchesAppliedByTest:false}:null,checks,error:String(error.stack||error)},null,2));throw error;}
finally{await mf.dispose();}
