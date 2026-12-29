// Local-only synthetic fixtures. Exercises product services, on-disk schema in memory,
// and actual ZIP/XML parsing. No cloud calls or synthetic success responses.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {wisaaPlatformStatements,wisaaCompleteStatements,wisaaLifecycleStatements,wisaaCurrentStatements} from './generate-review81-schema.mjs';
import {analyzeCohortScores,analyzePrePostMatched,analyzeItemsAndSkills,parseNoorTable} from '../cloudflare/published81/wisaa/analytics-engine.mjs';
import {analyzeNoorWorkbook,persistImport,previousImport} from '../cloudflare/published81/wisaa/wisaa-imports.mjs';
import {buildZipStored} from '../cloudflare/published81/wisaa/zip.mjs';
import {sha256Hex} from '../cloudflare/published81/wisaa/wisaa-http.mjs';
import * as A from '../cloudflare/published81/wisaa/wisaa-assessments.mjs';

const useD1=process.env.WISAA_LOCAL_D1==='1';
const emulator=useD1 ? new (await import('miniflare')).Miniflare({modules:true,script:'export default {fetch(){return new Response("blocked",{status:403})}}',compatibilityDate:'2026-05-22',cf:false,telemetry:{enabled:false},d1Databases:{DB:'noor-isolated'},d1Persist:false,outboundService:async()=>new Response('blocked',{status:503})}) : null;
const sql = new DatabaseSync(':memory:');
for (const fn of [wisaaPlatformStatements,wisaaCompleteStatements,wisaaLifecycleStatements,wisaaCurrentStatements]) {
  for (const statement of await fn()??true) sql.exec(statement);
}
const db = emulator ? await emulator.getD1Database("DB") : {
  prepare(query) {
    const stmt = sql.prepare(query);
    return {run:()=>({meta:stmt.run()}),bind(...args) {
      return {first: () => stmt.get(...args) || null, run: () => ({meta:stmt.run(...args)}), all: () => ({results:stmt.all(...args)})};
    }};
  },
  batch(batch) {
    sql.exec('BEGIN');
    try { const result = batch.map(s => s.run()); sql.exec('COMMIT'); return result; }
    catch (e) { sql.exec('ROLLBACK'); throw e; }
  }
};
if (emulator) for (const fn of [wisaaPlatformStatements,wisaaCompleteStatements,wisaaLifecycleStatements,wisaaCurrentStatements]) {
  for (const statement of await fn()??true) await db.prepare(statement).run();
}
const actor = {scopeId:'synthetic-teacher',teacherId:'synthetic-teacher',role:'teacher'};
const now = Date.now();

import {deflateSync,crc32} from 'node:zlib';
import {createHash} from 'node:crypto';
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b};
function chunk(k,v){let a=Buffer.concat([Buffer.from(k),v]);return Buffer.concat([u32(v.length),a,u32(crc32(a))])}
function png(k,len) {
 const raw=Buffer.alloc(128*129);for(let y=0;y<128;y++)for(let x=0;x<128;x++)raw[129*y+1+x]=(x+k*y)%256;
 const p=[Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([u32(128),u32(128),Buffer.from([8,0,0,0,0])])),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))];
 if(len)p.splice(-1,0,chunk('tEXt',Buffer.concat([Buffer.from('Note\x00'),Buffer.alloc(len-17-Buffer.concat(p).length,65)])));
 return 'data:image/png;base64,'+Buffer.concat(p).toString('base64');
}
const digest=src=>createHash('sha256').update(Buffer.from(src.split(',')[1],'base64')).digest('hex');
const bytes=82000;
const questions=Array.from({length:10},(_,i)=>({
 id:'test_'+i,version:'1.0',type:'mcq',stem:'أي البدائل يطابق القيمة المطلوبة في البند '+(i+1)+'؟',
 options:['شمال','جنوب','شرق','غرب'],answerKey:['شمال','جنوب','شرق','غرب'][i%4],points:1,
 ...(i<5?{media:{type:'image',src:png(i+1,bytes),alt:'رسم توضيحي '+i}}:{})
}));
const data={formCode:'أ',title:'فحص قنوات النقل',subject:'علوم',grade:'الخامس',includeKey:true,questions};
const fixture={status:'assigned',title:'اختبار العينة المحلية',teacherApproved:true,formCount:1,questions:[
  {id:'q1',type:'mcq',stem:'ما ناتج ٥ + ٥؟',points:1,options:[{id:'a',text:'١٠'},{id:'b',text:'١٢'}],answerKey:'a',skillId:'sum'},
  {id:'q2',type:'mcq',stem:'ما ناتج ٤ + ٤؟',points:9,options:[{id:'a',text:'٨'},{id:'b',text:'٧'}],answerKey:'a',skillId:'sum'},
]};
const probe={};
async function timed(work){
 const began=performance.now();probe.peak=Math.max(probe.peak,++probe.pending);
 try{return await work()}catch(err){probe.errors++;throw err}
 finally{probe.pending--;probe.ms.push(performance.now()-began)}
}
async function submit(exam,n,attempts=1) {
  const student={studentName:'متعلم محلي '+n,studentRef:'s'+n};
  const started=await A.startAssessmentSession(db,exam.shareCode,student,now+1);
  const auth={sessionToken:started._sessionToken};
  const args={...student,clientSubmissionId:'client-'+n,expectedDraftVersion:0,answers:{q1:'a',q2:'a'}};
  const receipts=await Promise.all(Array.from({length:attempts},()=>timed(()=>A.submitAssessmentAttempt(db,exam.shareCode,args,now+30,auth))));
  const recovered=(await A.startAssessmentSession(db,exam.shareCode,student,now+40,auth)).submittedReceipt;
  assert.equal(recovered.finalEarned,10);
  for (const r of receipts) {
    assert.equal(r.submissionId,recovered.submissionId);
    assert.equal(r.finalEarned,recovered.finalEarned);
  }
  return recovered;
}
const input={...fixture,operationKey:'f'.repeat(64)};
try{
const failed=[];
async function check(name,fn){try{console.log(name,JSON.stringify(await fn()??true),'OK')}catch(e){console.error(name,e.message.slice(0,260));failed.push(name)}}
await check('replay',async()=>{
 const [first,second]=await Promise.all([1,2].map(()=>A.createSavedAssessment(db,actor,input,now)));
 const again=await A.createSavedAssessment(db,actor,input,now+500);
 assert.deepEqual([first.id,first.shareCode,first.createdAt],[second.id,second.shareCode,second.createdAt]);
 assert.equal(again.shareCode,first.shareCode);assert.ok(again.replayed);
 const changed=structuredClone(input);changed.questions[0].answerKey='b';
 await assert.rejects(()=>A.createSavedAssessment(db,actor,changed,now+900),{status:409});
 for(const person of [{...actor,scopeId:'b'},{...actor,teacherId:'b'}]){
    const other=await A.createSavedAssessment(db,person,input,now+1);assert.notEqual(other.shareCode,first.shareCode);
 }
 return {writesForThreeRequests:(await db.prepare('SELECT COUNT(*) n FROM wisaa_saved_assessments WHERE owner_id=? AND scope_id=?').bind(actor.teacherId,actor.scopeId).first()).n,isolated:true};
});
await check('five-images',async()=>{
 const illustrated={...input,questions:questions.map(q=>({...q,answerKey:'opt_'+(q.options.indexOf(q.answerKey)+1),options:q.options.map((text,i)=>({id:'opt_'+(i+1),text}))})),operationKey:'d'.repeat(64)};
 const made=await A.createSavedAssessment(db,actor,illustrated,now+1);
 const student=await A.startAssessmentSession(db,made.shareCode,{studentName:'اختبار',studentRef:'fixture'},now+10);
 const restored=await A.createSavedAssessment(db,actor,illustrated,now+15);
 const keys=['answerKey','correctAnswer','rubric','explanation'];
 const verify=items=>questions.slice(0,5).map(q=>{
    const match=items.find(item=>item.questionId===q.id);
    assert.equal(digest(match.media.src),digest(q.media.src));return digest(q.media.src);
 });
 const hashes=verify(restored.forms[0].items);
 assert.deepEqual(verify(student.selectedForm.items),hashes);
 assert.ok(keys.every(k=>!JSON.stringify(student.selectedForm).includes('"'+k+'":')));
 const row=await db.prepare("SELECT * FROM wisaa_saved_assessments WHERE id=?").bind(made.id).first();
 assert.equal(JSON.parse(row.forms_json).imageSlots.length,5);
 await db.prepare("UPDATE wisaa_assessment_media SET src=? WHERE assessment_id=?").bind("corrupt",made.id).run();
 await assert.rejects(()=>A.getAssessmentByShareCode(db,made.shareCode,{sessionToken:student._sessionToken}),{code:"assessment_media_incomplete"});
 return {bytes:Buffer.byteLength(JSON.stringify(illustrated)),hashes};
});
await check('noSilentTruncation',async()=>{
 const tooMany=Array.from({length:201},(_,i)=>({...fixture.questions[0],id:'q'+i}));
 await assert.rejects(()=>A.createSavedAssessment(db,actor,{...input,operationKey:'e'.repeat(64),questions:tooMany},now),{status:422,code:'too_many_questions'});
});
await check('peak',async()=>{
 const results=[];
 for (const n of [33,66,132]){
    const exam=await A.createSavedAssessment(db,actor,fixture,now+1);
    Object.assign(probe,{ms:[],pending:0,errors:0,peak:0});
    const start=performance.now();
    const receipts=await Promise.all(Array.from({length:n},(_,i)=>submit(exam,i,4)));
    const ids=new Set(receipts.map(r=>r.submissionId));
    const total=(await A.listAssessmentSubmissions(db,actor,exam.id)).totalCount;
    assert.equal(ids.size,n);assert.equal(total,n);
    assert.equal(probe.ms.length,n*4);assert.equal(probe.pending,0);assert.equal(probe.errors,0);
    probe.ms.sort((a,b)=>a-b);
    const p=q=>Math.ceil(probe.ms[Math.ceil(probe.ms.length*q)-1]);
    results.push({submittedP50Ms:p(.50),submittedP95Ms:p(.95),maxMs:p(1),clientMaxInflight:probe.peak,errors:probe.errors,errorRate:probe.errors/probe.ms.length,students:n,requests:n*4,receipts:ids.size,persisted:total,ms:Math.round(performance.now()-start)});
 }
 return results;
});
if(failed.length)process.exitCode=1;
}finally{await emulator?.dispose();sql.close()}
