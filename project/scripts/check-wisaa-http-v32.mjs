// Run with Node 24 from the root of a checkout of Wisaa V32:
// node project/scripts/check-wisaa-http-v32.mjs [optional-new-receipt.json]
// Set WISAA_TEST_DELIVERY=1 for recovery, failure injection and repeat policy checks.
// Set WISAA_TOUCH=1 to run the local student UI test with Python Playwright and Chromium.
// Optional: set WISAA_SCIENCE_XLSX to a real export from the synthetic
// V27 or V32 trial. No raw workbook or response contents enter the receipt.
// Local test only. Uses the assessment and import routes and their original
// service functions. Loads the entire Wisaa router, excluding
// offloaded browser assets. The classroom and imported learners are synthetic. This does not
// run the complete Worker, hosted D1, or Microsoft Forms.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash, randomBytes} from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {registerHooks} from 'node:module';
import {pathToFileURL} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {createServer} from 'node:http';
import {once} from 'node:events';
const root=path.resolve('project');
const fixture=path.resolve('review/science-access-v31a/Wisaa-Science-Fixture-V31a.json');
const out=process.argv[2];
const base=path.join(root,'cloudflare/published81/wisaa');
const digest=v=>createHash('sha256').update(v).digest('hex');
const moduleHashes={};
// The Wisaa router is imported intact. Browser-only ?raw assets are
// offloaded at build time, so API tests do not need inline CSS and JS.
const hooks=registerHooks({
  resolve(specifier,ctx,next){
    if(specifier.endsWith('?raw')&&specifier.startsWith('./'))
      return {url:new URL(specifier,ctx.parentURL).href,shortCircuit:true};
    return next(specifier,ctx);
  },
  load(url,ctx,next){
    if(url.endsWith('?raw'))return {format:'module',source:'export default "";',shortCircuit:true};
    return next(url,ctx);
  }
});
for(const file of ['wisaa-api.js','wisaa-app-router.mjs','wisaa-assessments.mjs','wisaa-workflow.mjs',
    'catalog-lib.mjs','wisaa-reports.mjs','question-plan.mjs','content-engine.mjs','grading-engine.mjs',
    'wisaa-question-validator.mjs','analytics-engine.mjs','wisaa-imports.mjs','wisaa-http.mjs',
    'wisaa-data-integrity.mjs','xlsx-reader.mjs','zip.mjs','../classroom-account.mjs']){
  moduleHashes[file]=digest(await fs.readFile(path.join(base,file)));
}
const local=name=>import(pathToFileURL(path.join(base,name)).href);
const {routeWisaa}=await local('wisaa-api.js');
const {loadBankQuestionsByIds}=await local('wisaa-assessments.mjs');
const {buildZipStored}=await local('zip.mjs');
const {validateQuestionItem}=await local('wisaa-question-validator.mjs');
hooks.deregister();
const {readdir,readFile}=fs;

const counters={requests:0,status:{},transactions:0,peakActiveSubmits:0,accepted:0,replayed:0};
let inFlight=0;
const nextTick=()=>new Promise(resolve=>setImmediate(resolve));

async function wisaaCurrentStatements(){
 let stm=[];
 const dir='./project/cloudflare/migrations';
 for(const f of (await readdir(dir)).filter(s=>/^00(?:1[6-9]|2[0-3])_wisaa_.*[.]sql$/.test(s)).sort()){
  const s=await readFile(dir+'/'+f,'utf8');
  stm.push(...s.split('--> statement-breakpoint').map(x=>x.trim()).filter(Boolean));
 }
 return stm;
}
function mkRuntime(dir,origin){
 const sqlite=new DatabaseSync(dir+'/science.sqlite');
 let dropAck=false, beforeDraft=null;
 const finishWrite=(hasSubmission,value)=>{
   if(dropAck&&hasSubmission){
     dropAck=false;
     throw Error('Simulated lost database acknowledgment');
   }
   return value;
 };
 let waitForPeer=null;
 function pairManualGradeWrites(){
   const pair=Promise.withResolvers();
   const timeout=setTimeout(()=>pair.reject(Error('Manual grade writes did not overlap')),10000);
   let arrived=0;
   waitForPeer=async()=>{
     if(++arrived===2){clearTimeout(timeout);waitForPeer=null;pair.resolve()}
     await pair.promise;
   };
 }
 const adapt=(q,params=[])=>({
   isSubmissionWrite:/INSERT INTO wisaa_assessment_submissions/i.test(q),
   bind(...arg){return adapt(q,arg)},
   first:async key=>{await nextTick();const r=sqlite.prepare(q).get(...params);return (key?r?.[key]:r)??null},
   all:async ()=>{await nextTick();return {success:true,results:sqlite.prepare(q).all(...params)}},
   run:async function(){await nextTick();
     if(waitForPeer&&/UPDATE wisaa_assessment_submissions\s+SET answers_json/i.test(q))await waitForPeer();
     if(beforeDraft&&/UPDATE wisaa_exam_sessions SET last_draft_json/i.test(q)){const act=beforeDraft;beforeDraft=null;await act()}return finishWrite(this.isSubmissionWrite,this.syncRun())},
   syncRun(){const m=sqlite.prepare(q).run(...params);return {success:true,meta:{changes:m.changes,last_row_id:m.lastInsertRowid},results:[]}}
 });
 const db={pairManualGradeWrites,beforeNextDraftWrite:fn=>{beforeDraft=fn},dropNextSubmissionAcknowledgment:()=>{dropAck=true},prepare:adapt,exec:async q=>sqlite.exec(q),batch:async ss=>{
   const out=[]; sqlite.exec("BEGIN IMMEDIATE");
   try{for(const s of ss)out.push(s.syncRun());sqlite.exec("COMMIT");counters.transactions++}catch(e){sqlite.exec("ROLLBACK");throw e}
   return finishWrite(ss.some(s=>s.isSubmissionWrite),out);
 }};
 const previous={fetch:async req=>{
  if(new URL(req.url).pathname!='/api/classroom/me')throw Error('Unexpected upstream');
  const token=/__Host-nafs_teacher=([a-f0-9]{64})/.exec(req.headers.get('Cookie')||'')?.[1];
  if(!token)return Response.json({},{status:401});
  const hash=createHash('sha256').update(token).digest('hex');
  const r=sqlite.prepare('SELECT t.id,t.name,t.email,s.csrf FROM classroom_sessions s JOIN classroom_teachers t ON s.teacher_id=t.id WHERE s.token_hash=? AND s.expires_at>?').get(hash,Date.now());
  return r?Response.json({teacher:{id:r.id,name:r.name,email:r.email},csrf:r.csrf}):Response.json({},{status:401})
 }};
 const server=createServer(async(req,res)=>{
   try{
    const chunks=[];for await(const c of req)chunks.push(c);
    const payload=Buffer.concat(chunks);
    const loopback = 'http://127.0.0.1:'+server.address().port;
    const requestOrigin = req.headers.origin===origin ? origin : loopback;
    const input=new Request(requestOrigin+req.url,{method:req.method,headers:req.headers,...(payload.length?{body:payload}:{})});
    const isSubmission=req.url.endsWith('/submit') && Boolean(req.headers.cookie);
    if(isSubmission)counters.peakActiveSubmits=Math.max(counters.peakActiveSubmits,++inFlight);
    let r;
    try {r=await routeWisaa(input,{DB:db,CLASSROOM_ORIGIN:requestOrigin},{},{previous});}
    finally{if(isSubmission)inFlight--}
    if(!r)throw Error('Route not handled');
    const bytes=Buffer.from(await r.arrayBuffer());
    if(isSubmission&&r.ok)counters[JSON.parse(bytes.toString()).replayed?'replayed':'accepted']++;
    counters.requests++;counters.status[r.status]=(counters.status[r.status]||0)+1;
    res.writeHead(r.status,Object.fromEntries(r.headers));res.end(bytes);
   }catch(e){console.error(e);res.writeHead(500,{'Content-Type':'application/json'});res.end('{"error":"fixture"}')}
 });
 server.listen(0,'127.0.0.1');
 const ready=once(server,'listening');
 return {browserUrl:()=> "http://127.0.0.1:"+server.address().port,getD1Database:async()=>{await ready;return db},dispatchFetch:async(url,opts)=>{
    const u=new URL(url);if(u.origin!==origin)throw Error('outbound blocked');
    await ready;return fetch('http://127.0.0.1:'+server.address().port+u.pathname+u.search,opts);
   },dispose:async()=>{if(server.listening)await new Promise(ok=>server.close(ok));if(sqlite.isOpen)sqlite.close()}
 };
}

const questions = JSON.parse(await fs.readFile(fixture, 'utf8'));
assert.equal(questions.length, 10);
const indices = [1,2,3,0,2,1,0,3,0,1];
const text = o => typeof o === 'string' ? o : o.text;
const pool = questions.map(({id, type, stem, options, points, media, explanation}, i) => {
  assert.equal(type, 'mcq');
  assert.equal(points, 1);
  assert.equal(options.length, 4);
  const correct=options[indices[i]];
  assert.equal(questions[i].c,indices[i],'Science option index changed');
  assert.equal(questions[i].answerKey,correct.id || text(correct),'Science answer changed');
  options = options.map((o, idx) => ({text:text(o),id:'opt_'+(idx+1),...(o.media ? {media:o.media} : {})}));
  const result=validateQuestionItem(questions[i],{},{strict:true});
  assert.equal(result.valid,true);
  assert.equal(result.normalized.correctOptionId,options[indices[i]].id);
  assert.ok(result.normalized.answerKey);
  return {id,type,stem,options,points,media,explanation,answerKey:result.normalized.answerKey};
});
const origin = 'https://wisaa.test';
const sha = digest;
const hex = n => randomBytes(n).toString('hex');
const day = 86_400_000;
const persistDir = await fs.mkdtemp(path.join(os.tmpdir(), 'wisaa-attempt-'));
const mkLocal = () => mkRuntime(persistDir,origin);
let runtime = mkLocal();
let db = await runtime.getD1Database('DB');
async function req(p, {session, method = 'GET', data, headers = {}, clock, cookie} = {}) {
  const h = {Origin: origin, 'Sec-Fetch-Site': 'same-origin', ...(session ? {Cookie: session.cookie, 'X-CSRF-Token': session.csrf} : {}), ...(cookie ? {Cookie: cookie} : {}),
    ...(data !== undefined ? {'Content-Type': 'application/json'} : {}), ...(clock ? {'X-Wisaa-Test-Clock': String(clock)} : {}), ...headers};
  const r = await runtime.dispatchFetch(origin + p, {method, headers: h, redirect: 'manual', ...(data !== undefined ? {body: JSON.stringify(data)} : {})});
  const type = r.headers.get('Content-Type') || '';
  const body = type.includes('json') ? await r.json() : new Uint8Array(await r.arrayBuffer());
  return {status: r.status, body, headers: r.headers};
}
async function applySql(raw) { for (const s of raw.split('--> statement-breakpoint').map(x => x.trim()).filter(Boolean)) await db.prepare(s).run(); }
async function migrate() {
  const meta = JSON.parse(await fs.readFile(path.join(root, 'cloudflare/published81/schema-metadata.json'), 'utf8')).result[0].results;
  for (const type of ['table', 'index', 'trigger']) for (const row of meta.filter(r => r.type === type && r.sql && !/^(?:sqlite_|_cf_)/.test(r.name))) await db.prepare(row.sql).run();
  for (const f of ['public82-content.sql', 'plans-schema.sql', 'school-readiness.sql', 'school-portfolio.sql', 'wisaa/wisaa-schema.sql', 'wisaa/wisaa-schema-v2.sql', 'wisaa/wisaa-schema-v3.sql']) await applySql(await fs.readFile(path.join(root, 'cloudflare/published81', f), 'utf8'));
  for (const sql of await wisaaCurrentStatements()) await db.prepare(sql).run();
}
async function teacher(label) {
  const id = hex(16), token = hex(32), csrf = hex(32), email = label + '@example.test';
  await db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES(?,?,?,?,?,?)').bind(id, 'fx-' + id, email, 'معلم ' + label, '', Date.now()).run();
  await db.prepare('INSERT INTO classroom_sessions VALUES(?,?,?,?)').bind(sha(token), id, csrf, Date.now() + 30 * day).run();
  await db.prepare('INSERT INTO classroom_access VALUES(?,?,?,?)').bind(email, Date.now() + 30 * day, id, Date.now()).run();
  return {id, email, cookie: '__Host-nafs_teacher=' + token, csrf};
}
function expect(r,...status) {
  if (!status.includes(r.status)) throw Error('Unexpected HTTP '+r.status+' / '+JSON.stringify(r.body).slice(0,365));
  return r.body;
}
function noKeys(o) {
  const s = JSON.stringify(o);
  assert.ok(!/"(?:answerKey|correctOptionId[s]?|correctIndex|correctIndices|modelAnswer|acceptedAnswers|explanation|correct|c|key)":/i.test(s),'Student received a protected key');
  for (const q of questions) if(q.explanation)assert.ok(!s.includes(q.explanation),'Explanation visible before grading');
}
// Exercise only the student lifecycle on an isolated assessment. No account
// data, session identifiers or response URLs are written to the evidence file.
async function testDelivery({owner,assessmentBody,rootUrl}) {
  const checks={};
  const takeCookie=r=>r.headers.getSetCookie().find(v=>v.startsWith('__Secure-wisaa_exam_'))?.split(';')[0];
  const make=async(policy={})=>{
    const data={...assessmentBody,policy};
    const a=expect(await req(rootUrl,{method:'POST',session:owner,data}),201).assessment;
    const url=rootUrl+'/'+a.id, join=rootUrl+'/join/'+a.shareCode;
    const post=(op,body,cookie)=>req(join+'/'+op,{method:'POST',data:body,cookie});
    const teacherGet=async op=>expect(await req(url+'/'+op,{session:owner}),200)[op];
    async function begin(i){
      const identity={studentName:'متعلم تجريبي '+i,studentRef:'trial-'+i};
      const r=await post('start',identity);
      const s=expect(r,200);
      const cookie=takeCookie(r);
      assert.ok(cookie);
      const answers=Object.fromEntries(pool.map((q,n)=>[q.id,q.options[indices[n]].id]));
      return {cookie,identity,body:{...identity,studentKey:s.studentKey,formCode:s.formCode,answers,clientSubmissionId:hex(16),expectedDraftVersion:0}};
    }
    return {a,url,post,teacherGet,begin};
  };

  const x=await make(), p=await x.begin(1);
  const submit=(i,payload={})=>x.post('submit',{...i.body,...payload},i.cookie);
  const draft=(i,payload={})=>x.post('draft',{...i.body,...payload},i.cookie);
  // Parallel saves with the same starting version must not overwrite each other.
  const drafts=await Promise.all([draft(p),draft(p,{answers:{}})]);
  const winner=drafts.map(r=>expect(r,200)).find(v=>v.saved);
  const conflicted=drafts.find(r=>r.body.conflict===true)?.body;
  assert.ok(winner&&conflicted);
  assert.equal(winner.draftVersion,1);
  assert.equal(conflicted.serverDraftVersion,1);
  assert.equal(expect(await submit(p),409).error,'draft_version_conflict');
  assert.equal((await x.teacherGet('submissions')).length,0);
  checks.staleSubmitBlocked=true;
  p.body.expectedDraftVersion=1;
  // Recovery invalidates the first browser and allows exactly one successful
  // redemption even when the same student opens two tabs.
  const recovery=expect(await req(x.url+'/sessions/recover',{session:owner,method:'POST',
    data:{studentKey:p.body.studentKey,reason:'تبديل الجهاز في تجربة محلية',identityVerified:true}}),201);
  expect(await draft(p),403);
  expect(await submit(p),403);
  const restored=await Promise.all([0,1].map(()=>x.post('recover',{recoveryCode:recovery.recoveryCode})));
  assert.deepEqual(restored.map(r=>r.status).sort(),[200,403]);
  const good=restored.find(r=>r.status===200);
  p.cookie=takeCookie(good);
  assert.equal(good.body.draftVersion,1);
  assert.deepEqual(good.body.lastDraft.answers,conflicted.serverDraft.answers);
  expect(await submit(p,{studentName:'متعلم آخر'}),403);
  expect(await submit(p,{studentRef:'شعبة أخرى'}),403);
  checks.recovery={oldSessionDenied:true,redeemOnce:true,draftRetained:true,identityChecked:true};

  // Simulate a dropped acknowledgment *after* the SQL write committed. A
  // reopened tab may generate a new request ID. It must find the first result.
  db.dropNextSubmissionAcknowledgment();
  const lost=await submit(p);
  assert.ok(lost.status>=500);
  assert.equal((await x.teacherGet('submissions')).length,1);
  const resume=expect(await x.post('start',p.identity,p.cookie),200);
  const retry=expect(await submit(p,{clientSubmissionId:hex(16),answers:{}}),200,201);
  const afterRetry=await x.teacherGet('submissions');
  checks.lostAck={receiptRecovered:!!resume.submittedReceipt,savedRows:afterRetry.length,replayed:!!retry.replayed,score:retry.earned};
  if (resume.submittedReceipt) assert.equal(resume.submittedReceipt.submissionId,retry.submissionId);
  expect(await draft(p),409);

  // A failed insert must leave the student's draft and right to submit intact.
  const b=await x.begin(2);
  await db.exec("CREATE TRIGGER abort_trial BEFORE INSERT ON wisaa_assessment_submissions BEGIN SELECT RAISE(ABORT,'fixture rollback'); END;");
  const failed=await submit(b);
  assert.ok(failed.status>=500);
  await db.exec('DROP TRIGGER abort_trial');
  const beforeRetry=expect(await x.post('start',b.identity,b.cookie),200);
  assert.equal(beforeRetry.submittedAt,null);
  assert.equal(expect(await submit(b),200,201).earned,10);
  checks.failedWriteRolledBack=true;

  // Repeated attempts may be permitted. Only users should be listed in the
  // teacher's recovery screen, even after a burst of independent attempt IDs.
  const y=await make({allowRepeats:true}), c=await y.begin(3);
  const attempts=await Promise.all([0,1,2,3].flatMap(i=>{
    const body={...c.body,clientSubmissionId:hex(16),answers:i%2?{}:c.body.answers};
    return [y.post('submit',body,c.cookie),y.post('submit',body,c.cookie)];
  }));
  const rc=attempts.map(r=>expect(r,200,201));
  assert.equal(new Set(rc.map(r=>r.submissionId)).size,4);
  assert.equal(rc.filter(r=>r.replayed).length,4);
  assert.equal((await y.teacherGet('submissions')).length,4);
  checks.repeatSessions=(await y.teacherGet('sessions')).length;

  // No marks or item correctness should be returned by a restricted quiz.
  // On a retry after a lost receipt the same restrictions must still hold.
  const z=await make({restricted:true,allowRepeats:true}), d=await z.begin(4);
  const both=await Promise.all([0,1].map(i=>z.post('submit',{...d.body,clientSubmissionId:hex(16)},d.cookie)));
  checks.restrictedWrites=(await z.teacherGet('submissions')).length;
  for(const r of both.filter(r=>r.status===201)){
    assert.equal(r.body.earned,null);assert.equal(r.body.percent,null);
    assert.ok(r.body.items.every(it=>it.isCorrect===null&&it.earnedPoints===null));
    noKeys(r.body);
  }
  checks.restrictedGradesHidden=true;
  // One student has a confirmed full draft, the other has no saved answer.
  // After the deadline late payloads survive for review but cannot alter marks.
  const late=await make();
  const savedLate=await late.begin(5),emptyLate=await late.begin(6);
  expect(await late.post('draft',savedLate.body,savedLate.cookie),200);
  await db.prepare('UPDATE wisaa_exam_sessions SET ends_at=? WHERE assessment_id=?')
    .bind(Date.now()-60000,late.a.id).run();
  const lateDraft=expect(await late.post('draft',{...savedLate.body,answers:{},expectedDraftVersion:1},savedLate.cookie),200);
  assert.equal(lateDraft.lateDraft,true);assert.equal(lateDraft.acceptedForScoring,false);
  const submittedLate=expect(await late.post('submit',{...savedLate.body,answers:{},expectedDraftVersion:1},savedLate.cookie),201);
  const submittedEmpty=expect(await late.post('submit',emptyLate.body,emptyLate.cookie),201);
  assert.equal(submittedLate.usedConfirmedDraft,true);
  assert.equal(submittedEmpty.usedConfirmedDraft,false);
  assert.ok(submittedLate.latePayloadSaved&&submittedEmpty.latePayloadSaved);
  assert.equal(submittedLate.earned,10);
  assert.equal(submittedEmpty.earned,0);
  checks.lateScores=[submittedLate.earned,submittedEmpty.earned];

  // Independent learners can share an attempt identifier. A retry by the
  // earliest learner must return that learner's receipt even past ten records.
  const repeat=await make({allowRepeats:true});
  const clients=await Promise.all(Array.from({length:12},(_,i)=>repeat.begin(i+10)));
  const sameId=hex(16), submissions=[];
  for (const [idx,user] of clients.entries()){
    const res=expect(await repeat.post('submit',{...user.body,answers:idx?{}:user.body.answers,clientSubmissionId:sameId},user.cookie),201);
    assert.equal(res.studentName,user.identity.studentName);
    submissions.push(res.submissionId);
  }
  const replay=expect(await repeat.post('submit',{...clients[0].body,clientSubmissionId:sameId},clients[0].cookie),201);
  assert.equal(replay.replayed,true);
  assert.equal(replay.submissionId,submissions[0]);assert.equal(replay.earned,10);
  assert.equal(new Set(submissions).size,12);
  assert.equal((await repeat.teacherGet('submissions')).length,12);
  checks.sameRequestIdDifferentLearners=12;

  // A sign-out while a save awaits the database must prevent a stale write.
  const expired=await make(), user=await expired.begin(30);
  db.beforeNextDraftWrite(()=>db.exec("DELETE FROM wisaa_exam_access WHERE student_key='ref:trial-30'"));
  const denied=await expired.post('draft',user.body,user.cookie);
  checks.credentialRotationAtSave=denied.status;
  const stored=await db.prepare('SELECT last_draft_json FROM wisaa_exam_sessions WHERE assessment_id=? AND student_key=?')
    .bind(expired.a.id,user.body.studentKey).first();
  assert.equal(denied.status,403);assert.equal(stored.last_draft_json,null);

  // Independent manual marks sent at once from two grading tabs.
  const syntheticEssay=['اشرح سبب تكوّن قطرات الماء على جدار كوب بارد.','اشرح وظيفة الجذور في النبات.'].map((stem,i)=>({id:'rubric_'+i,type:'essay',stem,points:1,rubric:[{criterion:'شرح علمي صحيح',max:1}]}));
  const manualBody={...assessmentBody,policy:{revealScoreOnSubmit:false},questions:[...pool.slice(0,8),...syntheticEssay]};
  const manualAsm=expect(await req(rootUrl,{method:'POST',session:owner,data:manualBody}),201).assessment;
  const manualJoin=rootUrl+'/join/'+manualAsm.shareCode;
  const pupil={studentName:'متعلم تجريبي',studentRef:'mock-manual-1'};
  const start=await req(manualJoin+'/start',{method:'POST',data:pupil});
  const manualCookie=start.headers.getSetCookie().find(c=>c.startsWith('__Secure-wisaa_exam_'))?.split(';')[0];
  const manualStart=expect(start,200);
  const responses=Object.fromEntries(pool.slice(0,8).map((q,n)=>[q.id,q.options[indices[n]].id]));
  const signed={...pupil,studentKey:manualStart.studentKey,formCode:manualStart.formCode,answers:{...responses,rubric_0:'يتكثف بخار الماء',rubric_1:'تمتص الماء والأملاح'},clientSubmissionId:hex(16),expectedDraftVersion:0};
  const pending=expect(await req(manualJoin+'/submit',{method:'POST',data:signed,cookie:manualCookie}),201);
  assert.equal(pending.pendingManualCount,2);
  assert.equal(pending.earned,null);
  assert.ok(!pending.noteAr.includes('8'));
  const url=rootUrl+'/'+manualAsm.id+'/submissions/'+pending.submissionId+'/grade';
  const grade=(i,score=1,s=owner)=>req(url,{method:'POST',session:s,data:{questionId:syntheticEssay[i].id,earnedPoints:score,reason:'تعليل صحيح'}});
  const load=()=>db.prepare('SELECT earned,pending_manual,answers_json FROM wisaa_assessment_submissions WHERE id=?').bind(pending.submissionId).first();
  assert.ok([403,404].includes((await grade(0,1,await teacher('not-grader'))).status));
  expect(await grade(0,2),422);
  // Pause both writes until both handlers have read the same initial scores.
  db.pairManualGradeWrites();
  const concurrent=await Promise.all([grade(0),grade(1)]);
  assert.deepEqual(concurrent.map(x=>x.status).sort(),[200,409]);
  const retryIndex=concurrent.findIndex(x=>x.status===409);
  assert.equal(concurrent[retryIndex].body.error,'grading_conflict');
  const interim=await load();
  assert.equal(interim.pending_manual,1);
  assert.equal(JSON.parse(interim.answers_json).auditTrail.length,1);
  const updated=expect(await grade(retryIndex),200).submission;
  const committed=await load();
  const trail=JSON.parse(committed.answers_json).auditTrail;
  assert.equal(updated.earned,10);
  assert.equal(committed.earned,10);
  assert.equal(committed.pending_manual,0);
  assert.deepEqual(trail.map(t=>t.questionId).sort(),['rubric_0','rubric_1']);
  const hidden=expect(await req(manualJoin+'/submit',{method:'POST',data:signed,cookie:manualCookie}),201);
  assert.equal(hidden.replayed,true);
  assert.equal(hidden.earned,null);
  assert.equal(hidden.pendingManualCount,0);
  assert.ok(hidden.items.every(i=>i.earnedPoints===null&&i.isCorrect===null));
  checks.manualGrading={conflictStatus:409,afterRetry:committed.earned,auditEntries:trail.length,hidden:true};

  // An interrupted regrade must never leave a new key with the old marks,
  // a phantom change log, or an undo token that has already been consumed.
  const edited=await make(), testPupil=await edited.begin(37);
  const prior=expect(await edited.post('submit',testPupil.body,testPupil.cookie),201);
  assert.equal(prior.earned,10);
  const keyUrl=edited.url+'/rekey';
  const change={questionId:pool[0].id,newAnswerKey:'opt_1',reason:'تصحيح تجريبي محلي'};
  const edit=(suffix,data)=>req(keyUrl+suffix,{method:'POST',session:owner,data});
  const snapshot=async()=>({
    version:(await db.prepare('SELECT version FROM wisaa_saved_assessments WHERE id=?').bind(edited.a.id).first()).version,
    earned:(await db.prepare('SELECT earned FROM wisaa_assessment_submissions WHERE id=?').bind(prior.submissionId).first()).earned,
    audit:(await db.prepare("SELECT COUNT(*) n FROM wisaa_operations WHERE kind IN ('assessment_rekey_audit','assessment_rekey_rollback') AND json_extract(result_json,'$.assessmentId')=?").bind(edited.a.id).first()).n,
  });
  const preview=expect(await edit('/preview',change),200);
  assert.equal(preview.affectedCount,1);
  const apply=()=>edit('',{...change,previewHash:preview.previewHash});
  const interrupt=async action=>{
    const before=await snapshot();
    await db.prepare("CREATE TRIGGER interrupt_regrade BEFORE UPDATE OF earned ON wisaa_assessment_submissions BEGIN SELECT RAISE(ABORT,'fixture regrade rollback'); END;").run();
    try { expect(await action(),503); }
    finally { await db.prepare("DROP TRIGGER interrupt_regrade").run(); }
    assert.deepEqual(await snapshot(),before);
  };
  await interrupt(apply);
  const revised=expect(await apply(),200);
  assert.deepEqual(await snapshot(),{version:2,earned:9,audit:1});
  expect(await apply(),409);
  const undo=()=>edit('/rollback',{rekeyId:revised.rekeyId,reason:'استرجاع تجريبي محلي'});
  await interrupt(undo);
  expect(await undo(),200);
  assert.deepEqual(await snapshot(),{version:3,earned:10,audit:2});
  expect(await undo(),409);
  checks.rekey={original:10,corrected:9,restored:10,interruptedChangeReverted:true,interruptedUndoReverted:true};

  // Check all 200 scope-bound bank records before selection. A malformed
  // final item must not be skipped, even if the blueprint only uses one.
  const scope=(await db.prepare('SELECT scope_id FROM wisaa_saved_assessments WHERE id=?').bind(edited.a.id).first()).scope_id;
  const ids=Array.from({length:200},(_,i)=>'bank_trial_'+i);
  const statements=ids.map((id,i)=>db.prepare(
    'INSERT INTO wisaa_bank_questions (id,scope_id,owner_id,qtype,payload_json,created_at,updated_at) VALUES (?,?,?,?,?,?,?)'
  ).bind(id,scope,owner.id,'mcq',JSON.stringify({...pool[0],id,stem:'نبتة رقم '+(i+1)+'، '+pool[0].stem}),Date.now(),Date.now()));
  for(let i=0;i<ids.length;i+=40)await db.batch(statements.slice(i,i+40));
  const assign=questionIds=>req(rootUrl,{method:'POST',session:owner,data:{
    title:'تجربة بنك وِساع', questionIds, status:'assigned', formCount:1, teacherApproved:true,
    blueprint:{totalQuestions:1}, checkedBank:{found:[],missing:[]}
  }});
  const sizes=[];
  const bankDb={prepare(sql){return {bind(...args){
    assert.ok(args.length<=51);
    sizes.push(args.length-1);
    return db.prepare(sql).bind(...args);
  }}}};
  const snapshot200=await loadBankQuestionsByIds(bankDb,scope,ids,true);
  assert.deepEqual(snapshot200.found.map(q=>q.id),ids);
  assert.deepEqual(sizes,[50,50,50,50]);
  expect(await assign(ids.slice(0,1)),201);
  assert.equal(expect(await assign([...ids,'overflow']),422).error,'too_many_bank_ids');
  assert.equal(expect(await assign([ids[0],'other_scope_question']),422).error,'bank_questions_missing');
  await db.prepare("UPDATE wisaa_bank_questions SET payload_json='bad' WHERE id=?").bind(ids.at(-1)).run();
  assert.equal(expect(await assign(ids),422).error,'bank_question_unreadable');
  checks.bank={batchSizes:sizes,verifiedThrough:ids.length,unreadableBlocked:true,oversizeBlocked:true,missingBlocked:true};
  assert.deepEqual(checks.lostAck,{receiptRecovered:true,savedRows:1,replayed:true,score:10});
  assert.equal(checks.repeatSessions,1);
  assert.equal(checks.restrictedWrites,1);
  return checks;
}

const results = {baseline:"e0e0d6c9cab599b2aa99d9205a6c4d0344688422",moduleHashes,node:process.version,http:counters, fixture:sha(JSON.stringify(questions)), system:'Full Wisaa router on loopback + node:sqlite, local D1 adapter and synthetic classroom identity. No Microsoft or Cloudflare service.', attempts:[]};
try {
const roster=[{studentId:'ext:1',name:'ريم',className:'أ'},{studentId:'ext:2',name:'هند',className:'ب'}];
async function workbook({cls='أ',previousResponseIds=[],id='١',id2='2',date=46382.45,date1904=false,header='إجمالي النقاط',previousLatestTimestamp,grade='٨',reverse=false,studentId='١'}={}){
  const head=['ID','اسم الطالب','الصف',header,'وقت الإكمال','رقم الطالب'];
  const data=[[id,'ريم',cls,grade,date,studentId],[id2,'هند','ب','10',date,'2']];
  const rows=[head,...(reverse?data.reverse():data)];
  const xml=rows.map((r,i)=>'<row r="'+(i+1)+'">'+r.map((s,j)=>'<c r="'+'ABCDEF'[j]+(i+1)+'" '+(typeof s==='number'?'><v>'+s+'</v>':'t="inlineStr"><is><t>'+s+'</t></is>')+'</c>').join('')+'</row>').join('');
  const bytes=buildZipStored([
    {name:'xl/workbook.xml',content:'<workbook><workbookPr date1904="'+Number(date1904)+'"/><sheets><sheet name="Results" sheetId="1" r:id="rId1"/></sheets></workbook>'},
    {name:'xl/_rels/workbook.xml.rels',content:'<Relationships><Relationship Id="rId1" Type="x/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'},
    {name:'xl/worksheets/sheet1.xml',content:'<worksheet><sheetData>'+xml+'</sheetData></worksheet>'}
  ]);
  return Buffer.from(bytes).toString("base64");
}
  await migrate();
  const session = await teacher('owner');
  const rootUrl = '/api/wisaa/assessments';
  const data = {title:'اختبار تدريبي في العلوم',trackId:'general-ed',status:'assigned',
    questions:pool,formCount:1,durationMinutes:30,totalPoints:10,blueprint:{seed:'sci31',shuffleOptions:true},teacherApproved:true};
  const assessment = expect(await req(rootUrl,{method:'POST',session,data}),201).assessment;
  assert.equal(assessment.totalPoints,10);
  const code = assessment.shareCode;
  const join = rootUrl+'/join/'+code;
  const post = (part,data,cookie) => req(join+'/'+part,{method:'POST',data,cookie});
  const read = () => req(rootUrl+'/'+assessment.id+'/submissions',{session});
  const bad = expect(await post('start',{studentName:' '}),400);
  assert.equal(bad.error,'student_name_required');
  results.missingNameRejected = true;
  const scenarios=[[[],1],[[1,4],1],[Array.from({length:10},(_,i)=>i),1],...[1,2,3].flatMap(offset=>Array.from({length:10},(_,i)=>[[i],offset]))];
  assert.equal(scenarios.length,33);
  results.noTeacherCookieBlocked=(await req(rootUrl+'/'+assessment.id+'/submissions')).status;
  assert.equal(results.noTeacherCookieBlocked,401);
  const other=await teacher('other');
  results.otherTeacherBlocked=(await req(rootUrl+'/'+assessment.id+'/submissions',{session:other})).status;
  assert.ok([403,404].includes(results.otherTeacherBlocked));
  const prepared=await Promise.all(scenarios.map(async ([mistakes,offset],attempt)=>{
    const identity={studentName:'متعلم تجريبي '+(attempt+1),studentRef:'test-'+(attempt+1)};
    const start = await post('start',identity);
    const s = expect(start,200);
    noKeys(s);
    const cookie = start.headers.getSetCookie().find(c=>c.startsWith('__Secure-wisaa_exam_'+code+'='))?.split(';')[0];
    assert.ok(cookie);
    const view = expect(await req(join,{cookie}),200);
    noKeys(view);
    const {items,formCode} = view.selectedForm;
    assert.equal(items.length,10);
    const answers={};
    let stemImages=0, optionImages=0;
    for (const item of items) {
      const i=pool.findIndex(q=>q.id===item.questionId);
      assert.ok(i>=0);
      const src=pool[i];
      assert.equal(item.stem,src.stem);
      assert.equal(item.points,src.points);
      assert.equal(item.options.length,4);
      assert.ok(item.media?.src===src.media?.src,'Stem media lost');
      if(item.media?.src) {assert.equal(item.media.alt,src.media.alt);stemImages++;}
      for (const option of src.options) {
        const delivered=item.options.find(o=>o.id===option.id);
        assert.ok(delivered,'Option missing');
        assert.equal(delivered.text,option.text);
        assert.ok(delivered.media?.src===option.media?.src,'Option image lost or moved');
        if(delivered.media?.src){assert.equal(delivered.media.alt,option.media.alt);optionImages++;}
      }
      answers[item.questionId]=src.options[(indices[i]+offset*Number(mistakes.includes(i)))%4].id;
    }
    assert.equal(stemImages,1);
    assert.equal(optionImages,4);
    assert.equal(Object.keys(answers).length,10);
    const clientSubmissionId = hex(16);
    const body = {...identity,formCode,studentKey:s.studentKey,startedAt:s.startedAt,answers,clientSubmissionId,clientAttemptId:clientSubmissionId};
    const draft = {...body, expectedDraftVersion:0, deviceId:'science-qa-device'};
    const saved = expect(await post('draft',draft,cookie),200);
    assert.ok(saved.saved);
    const stale = expect(await post('draft',{...draft,answers:{}},cookie),200);
    assert.ok(stale.conflict);
    const resumed = expect(await post('start',identity,cookie),200);
    assert.equal(resumed.startedAt,s.startedAt);
    assert.deepEqual(resumed.lastDraft.answers,answers);
    assert.equal(resumed.draftVersion,1);
    body.expectedDraftVersion = resumed.draftVersion;
    if(!attempt){
       results.missingSessionSubmit=(await post('submit',body)).status;
       assert.ok([401,403].includes(results.missingSessionSubmit));
    }
    return {body,cookie,mistakes,offset,stemImages,optionImages};
  }));
  // All 33 students use the same assessment. Each submits the identical payload
  // four times in parallel with the same client attempt ID and session cookie.
  const copies=4;
  const started=performance.now();
  const raw=await Promise.all(prepared.flatMap(({body,cookie})=>Array.from({length:copies},()=>post('submit',body,cookie))));
  results.burst={students:prepared.length,requests:raw.length,copiesPerStudent:copies,elapsedMs:Math.round(performance.now()-started)};
  assert.ok(counters.peakActiveSubmits>1,'No overlap observed');
  const ids=new Set();
  for(const [i,{mistakes,offset,stemImages,optionImages}] of prepared.entries()){
    const receipts=raw.slice(i*copies,(i+1)*copies).map(x=>expect(x,200,201));
    const sent=receipts.find(r=>!r.replayed);
    assert.ok(sent?.submissionId,'No original receipt');
    assert.equal(receipts.filter(r=>r.replayed===true).length,copies-1);
    assert.ok(!ids.has(sent.submissionId),'Two students share a receipt');
    ids.add(sent.submissionId);
    for(const receipt of receipts){
      assert.equal(receipt.submissionId,sent.submissionId);
      assert.equal(receipt.earned,10-mistakes.length);
      assert.equal(receipt.pendingManualCount,0);
    }
    results.attempts.push({wrongQuestions:mistakes.map(i=>i+1),wrongOffset:offset,altTextsVerified:true,items:10,stemImages,optionImages,keysHidden:true,resumed:true,staleDraftBlocked:true,expected:10-mistakes.length,earned:sent.earned,retrySameReceipt:true});
  }
  assert.equal(ids.size,33);
  assert.equal(counters.accepted,33);
  assert.equal(counters.replayed,99);
  const grades = async () => {
    const got = expect(await read(),200);
    assert.equal(got.submissions.length,33);
    const scores = got.submissions.map(s=>s.earned).sort((a,b)=>b-a);
    assert.deepEqual(scores,[10,...Array(30).fill(9),8,0]);
    return scores;
  };
  results.teacherBeforeRestart = await grades();
  const endpoint='/api/wisaa/import/forms';
  const imported=async (input={},extra={})=>expect(await req(endpoint,{session,method:'POST',data:{fileBase64:await workbook(input),roster,maxScore:10,gradingConfirmed:true,persist:true,...extra}}),200);
  const good=await imported();
  assert.equal(good.provider,'microsoft_forms');
  assert.ok(good.persisted?.importId);
  assert.deepEqual(good.analysis.gradedItems.map(x=>[x.className,x.score]),[['أ',8],['ب',10]]);
  const again=await imported();
  assert.equal(again.persisted.importId,good.persisted.importId);
  assert.equal(again.persisted.reimport,true);
  const denied=[];
  for(const [args,opts,why] of [
    [{cls:'ب'},{},'identity_conflict'],
    [{studentId:'٢'},{},'identity_conflict'],
    [{id2:'1'},{},'duplicate_replay'],
    [{},{previousResponseIds:['1']},'duplicate_replay'],
    [{date:45000},{previousLatestTimestamp:good.latestTimestamp},'older_timestamp_file'],
    [{},{gradingConfirmed:false},'grading_pending'],
    [{grade:'١١'},{},'invalid_score']
  ]){
    const r=await imported(args,opts);assert.equal(r.persisted,null);assert.equal(r.canPersist,false);
    assert.ok(r.needsReview.some(n=>n.reason===why),JSON.stringify(r.needsReview));denied.push(why);
  }
  results.xlsx={source:'Synthetic workbook XML using V32 test fixture. No export from Microsoft.',sameImportId:true,rejected:denied,mean:good.analysis.stats.mean};
  assert.equal(results.xlsx.mean,9);
  const checkImports=async()=>{
    const stored=await db.prepare("SELECT summary_json FROM wisaa_imports WHERE kind='forms_results'").all();
    assert.equal(stored.results.length,1);
    const x=JSON.parse(stored.results[0].summary_json);
    assert.deepEqual(x.analysis.gradedItems.map(i=>[i.className,i.score]),[['أ',8],['ب',10]]);
    return x.analysis.gradedItems.map(i=>i.score);
  };
  results.xlsx.before=await checkImports();
  await runtime.dispose();
  runtime = mkLocal();
  db = await runtime.getD1Database('DB');
  results.teacherAfterRestart = await grades();
  results.xlsx.after=await checkImports();
  if(process.env.WISAA_SCIENCE_XLSX){
    const file=await fs.readFile(process.env.WISAA_SCIENCE_XLSX);
    const historical=process.env.WISAA_TRIAL==='27';
    const people=historical?[{studentId:'qa-27',name:'تجربة وِساع ٢٨ – طالب افتراضي',className:'الخامس – تجريبي'}]:
      ['الأولى','الثانية'].map((suffix,i)=>({studentId:'qa-'+i,name:'تجربة وِساع '+suffix,className:'خامس تجريبي'}));
    const expected=historical?[8]:[10,8];
    const real=async(extra={})=>expect(await req(endpoint,{session,method:'POST',data:{
      fileBase64:file.toString('base64'),roster:people,maxScore:10,gradingConfirmed:true,persist:true,...extra}}),200);
    const hold=await real({gradingConfirmed:false});
    assert.equal(hold.persisted,null);
    const one=await real();
    assert.equal(one.provider,'microsoft_forms');
    assert.equal(one.received,people.length);
    assert.equal(one.matchedCount,people.length);
    assert.equal(one.needsReview.length,0);
    assert.ok(one.persisted?.importId);
    const scores=r=>people.map(p=>r.analysis.gradedItems.find(x=>x.studentId===p.studentId&&x.className===p.className)?.score);
    assert.deepEqual(scores(one),expected);
    assert.ok(Number.isFinite(one.latestTimestamp));
    const second=await real();
    assert.equal(second.persisted.importId,one.persisted.importId);
    assert.equal(second.persisted.reimport,true);
    assert.equal((await real({previousResponseIds:one.responseIds})).persisted,null);
    await runtime.dispose();
    runtime=mkLocal();
    db=await runtime.getD1Database('DB');
    const stored=await db.prepare("SELECT summary_json FROM wisaa_imports WHERE id=?").bind(one.persisted.importId).first();
    assert.deepEqual(scores(JSON.parse(stored.summary_json)),expected);
    results.exportCheck={source:'Microsoft Forms Excel export, synthetic learners',quiz:historical?27:32,
      columns:one.headers.length,matched:one.matchedCount,scores:expected,mean:one.analysis.stats.mean,
      mapping:one.mapping,heldWhenUnconfirmed:true,sameImportOnRetry:true,replayBlocked:true,persistedAfterRestart:true};
  }
  results.scoreFrequencies=Object.fromEntries([0,8,9,10].map(n=>[n,results.teacherAfterRestart.filter(x=>x===n).length]));
  results.matched=results.attempts.filter(a=>a.expected===a.earned).length;assert.equal(results.matched,33);
  results.distinctSubmissions=(await db.prepare('SELECT count(distinct id) n FROM wisaa_assessment_submissions').first()).n;
  assert.equal(results.distinctSubmissions,33);
  expect(await req(rootUrl+'/'+assessment.id+'/share-state',{session,method:'POST',data:{action:'revoke'}}),200);
  expect(await post('start',{studentName:'طالب بعد الإغلاق'}),410);
  results.revokedLinkBlocked=true;
  results.integrity=(await db.prepare('PRAGMA integrity_check').first()).integrity_check; assert.equal(results.integrity,'ok');
  if(process.env.WISAA_TEST_DELIVERY==='1')results.delivery=await testDelivery({owner:session,assessmentBody:data,rootUrl});
  if(process.env.WISAA_TOUCH==='1'){
    const ui=expect(await req(rootUrl,{method:'POST',session,data}),201).assessment;
    const url=runtime.browserUrl()+'/wisaa/exam?code='+encodeURIComponent(ui.shareCode);
    const {stdout}=await promisify(execFile)('python3',[path.join(root,'scripts/check-wisaa-student-touch.py'),url],{timeout:240000});
    results.touch=JSON.parse(stdout);
    const records=expect(await req(rootUrl+'/'+ui.id+'/submissions',{session}),200).submissions;
    assert.deepEqual(records.map(x=>x.earned).sort((a,b)=>b-a),results.touch.map(x=>x.expected).sort((a,b)=>b-a));
    assert.equal(new Set(records.map(x=>x.id)).size,results.touch.length);
  }
  if(out)await fs.writeFile(out,JSON.stringify(results,null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify({...results,moduleHashes:undefined,attempts:results.attempts.length}));
} finally {
  await runtime.dispose();
  await fs.rm(persistDir,{recursive:true,force:true});
}
