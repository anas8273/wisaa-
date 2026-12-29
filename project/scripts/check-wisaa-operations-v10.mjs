// V10 operations and session-recovery: direct functions on temporary D1; synthetic
// teachers/students only. No live provider, hosted DB, browser or real-device claim.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {Miniflare} from 'miniflare';
import {build} from 'esbuild';
import {runContentGenerationOperation as run,inspectContentGenerationOperation as inspect,maintainContentGenerationOperations as maintain,reconcileContentGenerationOperation as reconcile,GENERATION_RETENTION} from '../cloudflare/published81/wisaa/wisaa-operation-guard.mjs';
import {startAssessmentSession as start,saveAssessmentDraft as draft,listRecoverableAssessmentSessions as sessions,issueAssessmentSessionRecovery as issue,redeemAssessmentSessionRecovery as redeem,getAssessmentByShareCode} from '../cloudflare/published81/wisaa/wisaa-assessments.mjs';
import {WisaaError,sha256Hex} from '../cloudflare/published81/wisaa/wisaa-http.mjs';
const root=path.resolve(import.meta.dirname,'..'),out=path.resolve(root,'../evidence/implementation-v10/operations');
await fs.mkdir(out,{recursive:true});const checks=[];
async function check(name,fn){try{const facts=await fn();checks.push({name,passed:true,facts});console.log('PASS '+name)}catch(error){checks.push({name,passed:false,error:String(error.stack||error)});console.log('FAIL '+name+'\n'+error.stack)}}
const rawPlugin={name:'raw-source',setup(b){b.onResolve({filter:/\?raw$/},a=>({path:path.resolve(a.resolveDir,a.path.slice(0,-4)),namespace:'raw'}));b.onLoad({filter:/.*/,namespace:'raw'},async a=>({contents:'export default '+JSON.stringify(await fs.readFile(a.path,'utf8')),loader:'js'}));}};
const wrapper=await build({stdin:{resolveDir:root,contents:`import {routeWisaa} from './cloudflare/published81/wisaa/wisaa-api.js';export default {async fetch(request,env,ctx){return await routeWisaa(request,env,ctx)||new Response('',{status:404})}}`},bundle:true,write:false,format:'esm',platform:'browser',plugins:[rawPlugin],external:['cloudflare:workers']});
const mf=new Miniflare({modules:true,script:wrapper.outputFiles[0].text,compatibilityDate:'2026-05-22',compatibilityFlags:['nodejs_compat'],cf:false,telemetry:{enabled:false},d1Databases:{DB:'operations-v10'},d1Persist:false,outboundService:async()=>new Response('blocked',{status:503}),bindings:{CLASSROOM_ORIGIN:'https://wisaa.test',CLASSROOM_ENABLED:'1',WISAA_TEST_CLOCK:'1'},serviceBindings:{ASSETS:async()=>new Response('',{status:404})}});
const T=Date.now(),scope='school:fixture:teacher:owner',input={topic:'الجمع',count:2},actor={scopeId:'school:fixture',teacherId:'owner',role:'teacher'},director={...actor,teacherId:'head',role:'director'};
try{
const db=await mf.getD1Database('DB');
for(const file of ['cloudflare/published81/wisaa/wisaa-schema.sql','cloudflare/published81/wisaa/wisaa-schema-v2.sql','cloudflare/migrations/0016_wisaa_session_generation_guards.sql','cloudflare/migrations/0019_wisaa_operation_session_recovery.sql'])for(const sql of (await fs.readFile(path.join(root,file),'utf8')).split('--> statement-breakpoint').filter(s=>s.trim()))await db.prepare(sql).run();
let calls=0;
await check('WA49 concurrent and sequential retry invokes provider once; inspection dispatches nothing',async()=>{
const execute=async()=>{calls++;await new Promise(r=>setTimeout(r,15));return {ok:true,questions:[{id:'q1',stem:'2+2',answerKey:'4'}]}};
const results=await Promise.all([run(db,scope,'op_completed_1',input,execute,T),run(db,scope,'op_completed_1',input,execute,T)]);
assert.deepEqual(results[0],results[1]);assert.equal(calls,1);assert.equal((await inspect(db,scope,'op_completed_1',input,T)).state,'completed');
assert.deepEqual((await run(db,scope,'op_completed_1',input,execute,T)).questions,results[0].questions);assert.equal(calls,1);
await assert.rejects(inspect(db,scope,'op_completed_1',{count:3},T),e=>e.code==='operation_conflict');
assert.equal((await inspect(db,'school:other','op_completed_1',input,T)).state,'not_found');return {providerCalls:calls};
});
await check('WA49 confirmed thrown failure is replayed; explicit new identity runs once',async()=>{
let attempts=0;const fail=async()=>{attempts++;throw new WisaaError(503,'provider_failed','فشل تجريبي مؤكد')};
await assert.rejects(run(db,scope,'op_failed_1',input,fail,T),e=>e.code==='provider_failed'&&e.extra.newAttemptAllowed===true);
await assert.rejects(run(db,scope,'op_failed_1',input,async()=>{attempts++;return {ok:true}},T));assert.equal(attempts,1);
const prior=await inspect(db,scope,'op_failed_1',input,T);assert.equal(prior.state,'failed');assert.equal(prior.newAttemptAllowed,true);
await run(db,scope,'op_failed_new',input,async()=>{attempts++;return {ok:true,questions:[{id:'new'}]}},T);assert.equal(attempts,2);
});
await check('WA49 terminal ok:false payload exposes an explicit new attempt; replay never dispatches',async()=>{
let attempts=0;const r=await run(db,scope,'op_empty_1',input,async()=>{attempts++;return {ok:false,source:'unavailable',questions:[],note:'لا مزود'}},T);
assert.equal(r.operation.state,'failed');assert.equal(r.operation.newAttemptAllowed,true);
await run(db,scope,'op_empty_1',input,async()=>{attempts++},T);assert.equal(attempts,1);assert.equal((await inspect(db,scope,'op_empty_1',input,T)).state,'failed');
});
await check('WA49 stale running remains unresolved and cannot be blindly redispatched',async()=>{
await db.prepare("INSERT INTO wisaa_content_operations VALUES (?,?,?,'running',NULL,?,?)").bind(scope,'op_orphan_1',await sha256Hex(JSON.stringify({count:2,topic:'الجمع'})),T-40*86400000,T-40*86400000).run();
const v=await inspect(db,scope,'op_orphan_1',input,T);assert.equal(v.state,'unresolved');assert.equal(v.newAttemptAllowed,false);assert.equal(v.retryAfterSeconds,null);
await assert.rejects(run(db,scope,'op_orphan_1',input,async()=>{throw new Error('must not dispatch')},T),e=>e.code==='generation_unresolved');
});
await check('WA49 reconciliation requires scoped administrator, confirmed provider evidence, and stale state',async()=>{
const b={operationScope:scope,outcome:'provider_failed',providerVerified:true,evidenceNote:'راجعت سجل المزود التجريبي وثبت عدم وجود ناتج محفوظ.'};
await assert.rejects(reconcile(db,actor,'op_orphan_1',b,T),e=>e.status===403);
await assert.rejects(reconcile(db,director,'op_orphan_1',{...b,providerVerified:false},T),e=>e.status===422);
await assert.rejects(reconcile(db,director,'op_orphan_1',{...b,operationScope:'school:other:teacher:owner'},T),e=>e.status===403);
await assert.rejects(reconcile(db,director,'op_completed_1',b,T),e=>e.status===409);
const r=await reconcile(db,director,'op_orphan_1',b,T);assert.equal(r.state,'failed');assert.equal(r.newAttemptAllowed,true);
const stored=JSON.parse((await db.prepare('SELECT result_json FROM wisaa_content_operations WHERE operation_id=?').bind('op_orphan_1').first()).result_json);assert.equal(stored.reconciliation.actorId,'head');
});
await check('WA51 retention compacts terminal payloads only and preserves replay identity and reconciliation evidence',async()=>{
const future=T+32*86400000;
await db.prepare("INSERT INTO wisaa_content_operations VALUES (?,?,?,'running',NULL,?,?)").bind(scope,'op_live_old',await sha256Hex('x'),T-60*86400000,T-60*86400000).run();
const result=await maintain(db,scope,future);assert.ok(result.compactedCount>=4);assert.equal(result.unresolvedCount,1);
const v=await inspect(db,scope,'op_completed_1',input,future);assert.equal(v.state,'expired');assert.equal(v.newAttemptAllowed,true);assert.equal(v.result,undefined);
await assert.rejects(run(db,scope,'op_completed_1',input,async()=>{calls++},future),e=>e.status===410);assert.equal(calls,1);
assert.equal((await db.prepare('SELECT status FROM wisaa_content_operations WHERE operation_id=?').bind('op_live_old').first()).status,'running');
const stored=JSON.parse((await db.prepare('SELECT result_json FROM wisaa_content_operations WHERE operation_id=?').bind('op_orphan_1').first()).result_json);assert.ok(stored.reconciliation);return result;
});
await check('WA49 durable completion failure remains unresolved rather than permitting duplicate dispatch',async()=>{
const failing={prepare(sql){const stmt=db.prepare(sql);if(sql.startsWith('UPDATE wisaa_content_operations SET status=?'))return {bind(){return {run:async()=>{throw new Error('simulated D1 completion failure')}}}};return stmt},batch:xs=>db.batch(xs)};
let count=0;
await assert.rejects(run(failing,scope,'op_durable_fail',input,async()=>{count++;return {ok:true,questions:[{id:'saved-remotely'}]}},T),e=>e.code==='generation_result_unconfirmed'&&e.extra.newAttemptAllowed===false);
assert.equal((await inspect(db,scope,'op_durable_fail',input,T+16*60000)).state,'unresolved');
await assert.rejects(run(db,scope,'op_durable_fail',input,async()=>{count++},T+16*60000),e=>e.code==='generation_unresolved');assert.equal(count,1);
});
await check('WA49 unexpected transport exception stays unresolved and offers no new attempt',async()=>{
let calls=0;await assert.rejects(run(db,scope,'op_unexpected_throw',input,async()=>{calls++;throw new Error('transport outcome unknown')},T),e=>e.code==='generation_unresolved'&&e.extra.newAttemptAllowed===false);
assert.equal((await inspect(db,scope,'op_unexpected_throw',input,T+16*60000)).state,'unresolved');assert.equal(calls,1);
});
await check('WA51 UTF-8 result size is measured in bytes before storage',async()=>{
await assert.rejects(run(db,scope,'op_large_result',input,async()=>({ok:true,questions:[{stem:'ع'.repeat(600000)}]}),T),e=>e.code==='generation_result_unconfirmed');
const row=await db.prepare('SELECT status,result_json FROM wisaa_content_operations WHERE operation_id=?').bind('op_large_result').first();assert.equal(row.status,'running');assert.equal(row.result_json,null);
});
const forms={durationMinutes:30,forms:[{formId:'formA',formCode:'A',items:[{questionId:'q1',slot:1,type:'mcq',stem:'اختر العدد اثنين',points:2,options:[{id:'a',text:'1'},{id:'b',text:'2'}],answerKey:'b',explanation:'2',rubric:[{answer:'secret'}]}]}]};
async function addAssessment(id,code){await db.prepare('INSERT INTO wisaa_saved_assessments (id,scope_id,owner_id,title,track_id,share_code,policy_json,forms_json,version,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').bind(id,actor.scopeId,actor.teacherId,'اختبار استرداد اصطناعي','general-ed',code,JSON.stringify({durationMinutes:30,restricted:true,allowRepeats:false}),JSON.stringify(forms),1,'assigned',T,T).run()}
await addAssessment('asm_recovery','RECOV001');await addAssessment('asm_other','RECOV002');
const pupil={studentName:'طالب تجريبي',studentRef:'pupil-1'},started=await start(db,'RECOV001',pupil,T);
await draft(db,'RECOV001',{...pupil,studentKey:started.studentKey,answers:{q1:'a'},draftVersion:1},T+1000,{sessionToken:started._sessionToken});
let issued,recovered;
await check('WA52 issuing recovery enforces ownership and verified identity; names alone never reclaim a session',async()=>{
assert.equal((await sessions(db,actor,'asm_recovery')).sessions.length,1);
await assert.rejects(issue(db,{...actor,teacherId:'other'},'asm_recovery',{studentKey:started.studentKey,identityVerified:true,reason:'الجهاز السابق غير متاح'},T+2000),e=>e.status===404);
await assert.rejects(issue(db,{...actor,scopeId:'school:other',role:'director'},'asm_recovery',{studentKey:started.studentKey,identityVerified:true,reason:'الجهاز السابق غير متاح'},T+2000),e=>e.status===404);
await assert.rejects(issue(db,actor,'asm_recovery',{studentKey:started.studentKey,reason:'الجهاز السابق غير متاح'},T+2000),e=>e.status===422);
await assert.rejects(start(db,'RECOV001',pupil,T+2000),e=>e.status===401);
issued=await issue(db,actor,'asm_recovery',{studentKey:started.studentKey,identityVerified:true,reason:'فقد الجهاز السابق بعد التحقق من هوية الطالب'},T+2000);
assert.match(issued.recoveryCode,/^[a-f0-9]{32}$/);assert.equal(issued.expiresAt,T+2000+15*60000);
await assert.rejects(start(db,'RECOV001',pupil,T+3000,{sessionToken:started._sessionToken}),e=>e.status===403);
const audits=(await db.prepare("SELECT result_json FROM wisaa_operations WHERE kind='exam_session_recovery'").all()).results;
assert.equal(audits.length,1);assert.ok(!audits[0].result_json.includes(issued.recoveryCode));assert.ok(!audits[0].result_json.includes(started._sessionToken));
});
await check('WA52 redeemed session preserves answers, time, form and student-only projection',async()=>{
recovered=await redeem(db,'RECOV001',{recoveryCode:issued.recoveryCode},T+4000,{requesterHash:'new-device'});
assert.equal(recovered.studentKey,started.studentKey);assert.equal(recovered.startedAt,started.startedAt);assert.equal(recovered.endsAt,started.endsAt);assert.equal(recovered.formCode,started.formCode);assert.equal(recovered.lastDraft.answers.q1,'a');assert.equal(recovered.recovered,true);
assert.equal(recovered.selectedForm.items[0].answerKey,undefined);assert.equal(recovered.selectedForm.items[0].explanation,undefined);assert.equal(recovered.selectedForm.items[0].rubric,undefined);
await draft(db,'RECOV001',{...pupil,studentKey:started.studentKey,answers:{q1:'b'},draftVersion:2},T+5000,{sessionToken:recovered._sessionToken});
assert.ok(recovered._sessionToken!==started._sessionToken);
});
await check('WA52 recovery is single use, wrong-assessment isolated, and old cookie remains invalid',async()=>{
await assert.rejects(redeem(db,'RECOV001',{recoveryCode:issued.recoveryCode},T+6000,{requesterHash:'replay'}),e=>e.code==='recovery_code_invalid');
await assert.rejects(redeem(db,'RECOV002',{recoveryCode:issued.recoveryCode},T+6000,{requesterHash:'cross'}),e=>e.code==='recovery_code_invalid');
await assert.rejects(getAssessmentByShareCode(db,'RECOV001',{now:T+6000,sessionToken:started._sessionToken}),e=>e.status===403);
});
await check('WA52 concurrent redemption grants exactly one credential and reissue invalidates the old code',async()=>{
const a=await issue(db,actor,'asm_recovery',{studentKey:started.studentKey,identityVerified:true,reason:'إعادة اختبار الاسترداد في بيئة محلية'},T+40000);
const results=await Promise.allSettled([redeem(db,'RECOV001',{recoveryCode:a.recoveryCode},T+41000,{requesterHash:'A'}),redeem(db,'RECOV001',{recoveryCode:a.recoveryCode},T+41000,{requesterHash:'B'})]);
assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.filter(r=>r.status==='rejected').length,1);
const b=await issue(db,actor,'asm_recovery',{studentKey:started.studentKey,identityVerified:true,reason:'انتهى الوصول للجهاز التجريبي مجددا'},T+80000);
await assert.rejects(redeem(db,'RECOV001',{recoveryCode:a.recoveryCode},T+81000,{requesterHash:'old'}),e=>e.status===403);
await assert.rejects(redeem(db,'RECOV001',{recoveryCode:b.recoveryCode},T+80000+15*60000,{requesterHash:'expired'}),e=>e.status===403);
});
await check('WA52 recovery throttles invalid codes and never resets an expired exam clock',async()=>{
const windowStart=Math.floor(T/(15*60000))*15*60000;
await db.prepare('INSERT INTO wisaa_exam_recovery_attempts VALUES (?,?,?,60)').bind('asm_recovery','limited',windowStart).run();
await assert.rejects(redeem(db,'RECOV001',{recoveryCode:'0'.repeat(32)},T,{requesterHash:'limited'}),e=>e.status===429);
const expiredAt=T+31*60000,code=await issue(db,actor,'asm_recovery',{studentKey:started.studentKey,identityVerified:true,reason:'استرداد بعد انتهاء الوقت دون تمديد'},expiredAt);
const view=await redeem(db,'RECOV001',{recoveryCode:code.recoveryCode},expiredAt+1000,{requesterHash:'late'});
assert.equal(view.endsAt,started.endsAt);assert.equal(view.expired,true);assert.equal(view.remainingMs,0);
});
await check('WA52 uncredentialed legacy sessions recover by teacher authorization without attempt recreation',async()=>{
await db.prepare('INSERT INTO wisaa_exam_sessions (assessment_id,student_key,student_name,student_ref,form_code,started_at,ends_at,extra_minutes,last_draft_json) VALUES (?,?,?,?,?,?,?,?,?)').bind('asm_other','legacy-key','طالب سابق','legacy-ref','A',T-50000,T+50000,0,JSON.stringify({answers:{q1:'a'},draftVersion:1})).run();
const code=await issue(db,actor,'asm_other',{studentKey:'legacy-key',identityVerified:true,reason:'ترقية جلسة قديمة بعد التحقق من الطالب'},T);
const v=await redeem(db,'RECOV002',{recoveryCode:code.recoveryCode},T+1000,{requesterHash:'legacy'});assert.equal(v.studentKey,'legacy-key');assert.equal(v.startedAt,T-50000);assert.equal(v.lastDraft.answers.q1,'a');
const resumed=await start(db,'RECOV002',{studentName:'طالب سابق',studentRef:'legacy-ref'},T+2000,{sessionToken:v._sessionToken});assert.equal(resumed.studentKey,'legacy-key');assert.equal(resumed.startedAt,T-50000);assert.equal(resumed.lastDraft.answers.q1,'a');
});
await check('WA49 client recovery checks saved identity and explicit new attempt removes the old identity',async()=>{
const source=await fs.readFile(path.join(root,'cloudflare/published81/wisaa/create-wizard.js'),'utf8');
const extracted=source.slice(source.indexOf('function generationRecoveryOptions('),source.indexOf('async function generateInApp(',source.indexOf('function generationRecoveryOptions(')));
let seen=[];const ctx={generateInApp:(b,s,o)=>seen.push(o)};vm.createContext(ctx);vm.runInContext(extracted,ctx);
const options=ctx.generationRecoveryOptions(null,null,{operationId:'op_1',recoveryPayload:{operationId:'op_1'},count:2},{operation:{newAttemptAllowed:false}},409);
assert.equal(options.onNewAttempt,undefined);options.onCheck();assert.equal(seen[0].operationId,'op_1');assert.equal(seen[0].recoverOnly,true);
const failed=ctx.generationRecoveryOptions(null,null,{operationId:'op_1',recoveryPayload:{operationId:'op_1'},recoverOnly:true,count:2},{operation:{newAttemptAllowed:true}},503);failed.onNewAttempt();assert.equal(seen[1].operationId,undefined);assert.equal(seen[1].recoveryPayload,undefined);assert.equal(seen[1].recoverOnly,undefined);assert.equal(seen[1].count,2);
assert.ok(source.includes('/api/wisaa/content/operations/inspect'));assert.ok(source.includes('قد يواصل الخادم إكماله'));
});
await check('WA52 actual HTTP router checks origin, sets HttpOnly cookie, hides credentials and blocks anonymous issuance',async()=>{
const at=T+40*60000,issued=await issue(db,actor,'asm_recovery',{studentKey:started.studentKey,identityVerified:true,reason:'تحقق HTTP محلي لاسترداد محاولة محددة'},at);
const call=async(path,body,{origin='https://wisaa.test',cookie=''}={})=>mf.dispatchFetch('https://wisaa.test'+path,{method:body===undefined?'GET':'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Wisaa-Test-Clock':String(at+1000),...(cookie?{Cookie:cookie}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
const route='/api/wisaa/assessments/join/RECOV001/recover';
assert.equal((await call(route,{recoveryCode:issued.recoveryCode},{origin:'https://foreign.test'})).status,403);
const r=await call(route,{recoveryCode:issued.recoveryCode});assert.equal(r.status,200);const data=await r.json();assert.equal(data._sessionToken,undefined);assert.equal(data.recoveryCode,undefined);assert.equal(data.selectedForm.items[0].answerKey,undefined);assert.equal(data.endsAt,started.endsAt);
const cookie=r.headers.get('set-cookie');assert.match(cookie,/HttpOnly/);assert.match(cookie,/Secure/);assert.match(cookie,/SameSite=Lax/);
const resumed=await call('/api/wisaa/assessments/join/RECOV001',undefined,{cookie:cookie.split(';')[0]});assert.equal(resumed.status,200);assert.equal((await resumed.json()).selectedForm.items[0].answerKey,undefined);
assert.equal((await call('/api/wisaa/assessments/asm_recovery/sessions/recover',{studentKey:started.studentKey,identityVerified:true,reason:'غير مخول'})).status,401);
assert.equal((await call(route,{recoveryCode:issued.recoveryCode})).status,403);
});
await check('0019 is additive and replayable; UI/API expose only one-time POST recovery',async()=>{
const sql=await fs.readFile(path.join(root,'cloudflare/migrations/0019_wisaa_operation_session_recovery.sql'),'utf8');for(const part of sql.split('--> statement-breakpoint').filter(x=>x.trim()))await db.prepare(part).run();
const source=await fs.readFile(path.join(root,'cloudflare/published81/wisaa/wisaa-api.js'),'utf8');assert.ok(source.includes("sub === 'recover' && method === 'POST'"));assert.ok(source.includes('const {_sessionToken, ...view} = await assessments.redeemAssessmentSessionRecovery'));assert.ok(source.includes("sessions(?:\\/(recover))?"));
const rows=await db.prepare('SELECT COUNT(*) n FROM wisaa_exam_sessions').first();assert.equal(rows.n,2);
});
} finally {await mf.dispose()}
const files=['cloudflare/published81/wisaa/wisaa-operation-guard.mjs','cloudflare/published81/wisaa/wisaa-assessments.mjs','cloudflare/published81/wisaa/wisaa-api.js','cloudflare/published81/wisaa/create-wizard.js','cloudflare/published81/wisaa/wisaa-client.js','cloudflare/published81/wisaa/wisaa-pages.mjs','cloudflare/migrations/0019_wisaa_operation_session_recovery.sql'];
const hashes=Object.fromEntries(await Promise.all(files.map(async f=>[f,createHash('sha256').update(await fs.readFile(path.join(root,f))).digest('hex')])));
const receipt={createdAt:new Date().toISOString(),type:'synthetic-source-functions-and-actual-HTTP-router-temporary-D1',liveProvider:false,hosted:false,browser:false,realTwoDeviceTest:false,policy:GENERATION_RETENTION,checks,total:checks.length,passed:checks.filter(x=>x.passed).length,sourceSha256:hashes};
await fs.writeFile(path.join(out,'receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify({total:receipt.total,passed:receipt.passed}));if(checks.some(x=>!x.passed))process.exitCode=1;
