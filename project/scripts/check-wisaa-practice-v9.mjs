// Source/API regression suite with in-memory SQLite; no Worker/browser/provider claim.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import vm from 'node:vm';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {libModel, publicModel, MODELS, fullItem} from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import {handleCatalogApi, CATALOG_BATCH_BYTES, CATALOG_BATCH_ANSWERS} from '../cloudflare/published81/wisaa/catalog-api.mjs';
import {readJson, WisaaError, jsonRes} from '../cloudflare/published81/wisaa/wisaa-http.mjs';
import {syntheticPublishedLibraryPayload} from './wisaa-synthetic-library-fixture.mjs';
const root=path.resolve(import.meta.dirname,'..');
const output=path.resolve(root,'../evidence/v9/practice');await fs.mkdir(output,{recursive:true});
const dbsql=new DatabaseSync(':memory:');
const migration=await fs.readFile(path.join(root,'cloudflare/migrations/0013_wisaa_complete.sql'),'utf8');
dbsql.exec(migration.slice(migration.indexOf('CREATE TABLE IF NOT EXISTS wisaa_library_items'),migration.indexOf('CREATE TABLE IF NOT EXISTS wisaa_teacher_records')));
const db={prepare(q){const st=dbsql.prepare(q);const bound=v=>({all:async()=>({results:st.all(...v)}),first:async()=>st.get(...v)||null,run:async()=>({meta:{changes:Number(st.run(...v).changes)}})});return {...bound([]),bind:(...v)=>bound(v)}}};
const helpers={requireDb:()=>db,readJson,WisaaError,jsonRes};
const id=n=>'lib_'+String(n).padStart(32,'0');
const row={id:id(1),title:'نموذج درجات اصطناعي',kind:'collection',grade:'سادس ابتدائي',subject:'الرياضيات'};
const q=(n,points)=>({type:'mcq',stem:'سؤال اصطناعي '+n,options:['اختيار أول','اختيار ثان'],answerKey:'opt_2',explanation:'مفتاح خاص '+n,points,skillId:'مهارة الاختبار'});
const weighted={questions:[q(1,1),q(2,2.5),q(3,6.5)]};
const add=(n,payload,vis='community',status='published')=>dbsql.prepare('INSERT INTO wisaa_library_items(id,scope_id,owner_id,kind,visibility,review_status,title,subject,grade,rights_note,payload_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id(n),'scope_test','teacher_test','collection',vis,status,row.title,row.subject,row.grade,'fixture',JSON.stringify(syntheticPublishedLibraryPayload(payload)),1,1);
add(1,weighted);add(2,{questions:Array.from({length:600},(_,i)=>q(i+1,0.1))});add(3,weighted,'private');add(4,weighted,'community','pending_review');
const externalFetch=globalThis.fetch;globalThis.fetch=async()=>{throw new Error('No network in this suite')};
const request=async(route,body,origin='https://wisaa.test')=>{
 const req=new Request('https://wisaa.test/api/wisaa/catalog/'+route,{method:'POST',headers:{'content-type':'application/json',origin},body:JSON.stringify(body)});
 const res=await handleCatalogApi(req,{}, {},helpers);assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'no-store');return await res.json();
};
const checks=[];const check=async(name,fn)=>{try{await fn();checks.push({name,ok:true});console.log('PASS '+name)}catch(e){checks.push({name,ok:false,error:String(e.stack||e)});console.error('FAIL '+name+' '+e.message)}};
try {
await check('community weights preserved and no public answer keys',()=>{
 const m=libModel(row,weighted,null,null),pub=publicModel(m);assert.deepEqual(pub.items.map(x=>x.points),[1,2.5,6.5]);
 assert.equal(pub.items.some(x=>'c'in x||'e'in x||'answerKey'in x),false);
 for(const points of [0,-1,Infinity,'bad',0.001]) {const bad=libModel(row,{questions:[q('bad',points)]},null,null);assert.equal(bad.items.length,0);assert.equal(bad.skipped,1)}
 const missing=libModel(row,{questions:[q('missing',undefined)]},null,null);assert.equal(publicModel(missing).items[0].points,1);
});
await check('weighted complete result: 7.5/10, not two-thirds',async()=>{
 const result=await request('grade-batch',{modelId:id(1),answers:[{itemId:'q1',choice:1},{itemId:'q2',choice:0},{itemId:'q3',choice:1}]});
 assert.equal(result.score,2);assert.equal(result.total,3);assert.equal(result.earnedPoints,7.5);assert.equal(result.maxPoints,10);assert.equal(result.answeredPoints,10);assert.equal(result.pct,75);assert.equal(result.complete,true);assert.equal(result.skills[0].pct,75);assert.equal(result.results[2].earnedPoints,6.5);
});
await check('partial result has no final percentage or verdict/key on skipped question',async()=>{
 const result=await request('grade-batch',{modelId:id(1),answers:[{itemId:'q1',choice:1},{itemId:'q2',choice:1}]});
 assert.equal(result.earnedPoints,3.5);assert.equal(result.maxPoints,10);assert.equal(result.answeredPoints,3.5);assert.equal(result.unansweredPoints,6.5);assert.equal(result.complete,false);assert.equal(result.pct,null);assert.equal(result.answeredPct,100);assert.equal(result.skipped,1);assert.equal(result.skills[0].pct,null);
 const skipped=result.results[2];for(const key of ['correct','correctIndex','explanation','earnedPoints','answerKey']) assert.equal(Object.hasOwn(skipped,key),false,key);
});
await check('null, blank, and missing responses remain unanswered in a mixed batch',async()=>{
 for(const empty of [null,'',' ',undefined]) {
  const d=await request('grade-batch',{modelId:id(1),answers:[{itemId:'q1',choice:1},{itemId:'q2',choice:empty}]});assert.equal(d.answered,1);assert.equal(d.earnedPoints,1);assert.equal(d.results[1].status,'skip');assert.equal(Object.hasOwn(d.results[1],'correctIndex'),false);
  await assert.rejects(()=>request('grade-batch',{modelId:id(1),answers:[{itemId:'q1',choice:empty}]}),e=>e.code==='empty_submission');
 }
});
await check('single answer rejects empty/boolean/out-of-range values without keys',async()=>{
 for(const choice of [null,undefined,'',false,true,5,-1,1.1,{},'0x0']) await assert.rejects(()=>request('check',{modelId:id(1),itemId:'q1',choice}),e=>e.code==='invalid_choice');
 const good=await request('check',{modelId:id(1),itemId:'q3',choice:'1'});assert.equal(good.earnedPoints,6.5);assert.equal(good.maxPoints,6.5);assert.equal(good.correct,true);
});
await check('batch rejects invalid rows, foreign IDs and duplicates',async()=>{
 for(const choice of [false,5,-1,1.1,{},'0x0']) await assert.rejects(()=>request('grade-batch',{modelId:id(1),answers:[{itemId:'q1',choice}]}),e=>e.code==='invalid_choice');
 await assert.rejects(()=>request('grade-batch',{modelId:id(1),answers:[null]}),e=>e.code==='invalid_answers');
 await assert.rejects(()=>request('grade-batch',{modelId:id(1),answers:[{itemId:'not-in-model',choice:0}]}),e=>e.code==='invalid_item');
 await assert.rejects(()=>request('grade-batch',{modelId:id(1),answers:[{itemId:'q1',choice:0},{itemId:'q1',choice:1}]}),e=>e.code==='duplicate_answer');
});
await check('600 answers over former 16KiB limit preserve exact decimal points',async()=>{
 const body={modelId:id(2),answers:Array.from({length:600},(_,i)=>({itemId:'q'+(i+1),choice:1}))};assert.ok(Buffer.byteLength(JSON.stringify(body))>16384);
 const d=await request('grade-batch',body);assert.equal(d.total,600);assert.equal(d.answered,600);assert.equal(d.earnedPoints,60);assert.equal(d.maxPoints,60);assert.equal(d.pct,100);assert.equal(d.complete,true);
});
await check('bounded request and item count limits return explicit errors',async()=>{
 assert.equal(CATALOG_BATCH_BYTES,256*1024);assert.equal(CATALOG_BATCH_ANSWERS,1000);
 await assert.rejects(()=>request('grade-batch',{modelId:id(1),answers:[{itemId:'q1',choice:1}],padding:'x'.repeat(CATALOG_BATCH_BYTES)}),e=>e.status===413&&e.code==='payload_too_large');
 await assert.rejects(()=>request('grade-batch',{modelId:id(1),answers:Array(1001).fill({itemId:'q1',choice:1})}),e=>e.status===413&&e.code==='too_many_answers');
});
await check('private/pending resources and cross-origin batch remain inaccessible',async()=>{
 for(const n of [3,4]) await assert.rejects(()=>request('grade-batch',{modelId:id(n),answers:[{itemId:'q1',choice:1}]}),e=>e.code==='model_not_found');
 await assert.rejects(()=>request('grade-batch',{modelId:id(1),answers:[{itemId:'q1',choice:1}]},'https://foreign.test'),e=>e.code==='origin_rejected');
});
await check('legacy bank defaults to one point per item with partial classification',async()=>{
 const m=MODELS.find(m=>m.items.length>1),it=fullItem(m.items[0],m);const d=await request('grade-batch',{modelId:m.id,answers:[{itemId:m.items[0],choice:it.c}]});
 assert.equal(d.maxPoints,m.items.length);assert.equal(d.earnedPoints,1);assert.equal(d.answeredPoints,1);assert.equal(d.pct,null);assert.equal(d.answeredPct,100);
});
await check('player summary/history keep partial attempts out of best completed score',async()=>{
 const src=await fs.readFile(path.join(root,'cloudflare/published81/wisaa/catalog-play.js'),'utf8');
 const begin=src.indexOf('  function practiceSummary('),end=src.indexOf('  // Player state',begin);assert.ok(begin>0&&end>begin);
 let saved={};const context=vm.createContext({LS:{get:()=>saved,set:(k,v)=>{saved=v}},LIB_KEY:'fixture',Date,Math,dayKey:()=> '2026-12-25',answers:[{status:'ok'},{status:'skip'},{status:'skip'}]});
 vm.runInContext(src.slice(begin,end)+'\nthis.summary = practiceSummary; this.record = recordAttempt;',context);
 const items=[{points:1},{points:2.5},{points:6.5}],m={id:'fixture',title:'fixture',items};
 const first=context.record(m,1,3,10,'run');assert.equal(first.complete,false);assert.equal(first.pct,null);assert.equal(first.answeredPct,100);assert.equal(saved.best,undefined);assert.equal(saved.history[0].answeredPoints,1);
 context.answers=[{status:'ok'},{status:'bad'},{status:'ok'}];const full=context.record(m,2,3,20,'run');assert.equal(full.pct,75);assert.equal(saved.best,75);assert.equal(saved.history.length,1);assert.equal(saved.history[0].maxPoints,10);assert.equal(saved.history[0].complete,true);
});
} finally {globalThis.fetch=externalFetch;dbsql.close()}
const files=['catalog-lib.mjs','catalog-api.mjs','catalog-play.js','catalog-app.js'];const sourceHashes={};for(const name of files){const b=await fs.readFile(path.join(root,'cloudflare/published81/wisaa',name));sourceHashes[name]={bytes:b.length,sha256:createHash('sha256').update(b).digest('hex')}}
const receipt={suite:'wisaa-practice-v9',scope:'source functions, request body reader, in-memory SQLite, isolated browser-function evaluation; no live browser/Worker/provider',passed:checks.filter(x=>x.ok).length,total:checks.length,checks,sourceHashes};await fs.writeFile(path.join(output,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify({passed:receipt.passed,total:receipt.total,receipt:path.join(output,'receipt.json')}));if(receipt.passed!==receipt.total)process.exitCode=1;
