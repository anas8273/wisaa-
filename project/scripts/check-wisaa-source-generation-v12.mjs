import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {Miniflare} from 'miniflare';
import {createSource,reviewSource,updateSource,revokeSource,resolveSourceContext} from '../cloudflare/published81/wisaa/wisaa-source-registry.mjs';
import {resolveRegisteredGenerationInput} from '../cloudflare/published81/wisaa/source-generation.mjs';
import {normalizeInputReference} from '../cloudflare/published81/wisaa/question-plan.mjs';
import {runContentGenerationOperation,inspectContentGenerationOperation} from '../cloudflare/published81/wisaa/wisaa-operation-guard.mjs';
const root=path.resolve(import.meta.dirname,'..'),out=path.resolve(root,'../evidence/implementation-v12/source-generation');await fs.mkdir(out,{recursive:true});
const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("source-generation fixture")}}',compatibilityDate:'2026-05-22',cf:false,telemetry:{enabled:false},d1Databases:{DB:'v12-source-generation'},d1Persist:false});
const checks=[];async function check(name,fn){try{checks.push({name,passed:true,facts:await fn()});console.log('PASS '+name)}catch(error){checks.push({name,passed:false,error:String(error.stack||error)});console.log('FAIL '+name+'\n'+error.stack)}}
try{
 const db=await mf.getD1Database('DB');for(const file of ['0016_wisaa_session_generation_guards.sql','0021_wisaa_source_registry.sql'])for(const sql of (await fs.readFile(path.join(root,'cloudflare/migrations',file),'utf8')).split('--> statement-breakpoint').filter(x=>x.trim()))await db.prepare(sql).run();
 const actor={scopeId:'school:source-test',teacherId:'owner'},now=Date.now(),data={title:'دورة الماء',kind:'authored',rightsKind:'original',rightsNote:'كتبت هذا النص الأصلي لأغراض الفحص فقط.',text:'تسخّن الشمس الماء فيتبخر. يرتفع بخار الماء ويبرد فيتكاثف مكونًا السحب. عندما تتجمع قطرات الماء تهطل على الأرض، ثم يتجمع الماء لتبدأ الدورة من جديد.'};
 const source=(await createSource(db,actor,data,now)).source;
 const selection={sourceId:source.id,version:1,chunkIds:['c1']};
 await check('Ordinary input remains unchanged and never opens the source store',async()=>{const input={sourceText:'نص يقدمه المعلم بنفسه.'};assert.equal(await resolveRegisteredGenerationInput(null,null,input,now),input)});
 await check('A registry claim requires login and actual current review',async()=>{
  await assert.rejects(resolveRegisteredGenerationInput(db,null,{sourceRegistry:selection},now),e=>e.status===401);
  await assert.rejects(resolveRegisteredGenerationInput(db,actor,{sourceRegistry:selection},now),e=>e.code==='source_not_reviewed');
  await reviewSource(db,actor,source.id,{expectedVersion:1,contentReviewed:true,rightsConfirmed:true,note:'راجعت المفاهيم وإذن استخدام النص الأصلي.'},now+1);
 });
 let first,input,called=0;
 await check('Server replaces claimed metadata with the exact approved reference and preserves citations',async()=>{
  const context=await resolveSourceContext(db,actor,selection,now+2);
  input={topic:'دورة الماء',count:3,sourceText:context.sourceText,sourceReference:{...context.sourceReference,name:'اسم مزور',rightsKind:'claimed',reviewedAt:99}};
  first=await resolveRegisteredGenerationInput(db,actor,input,now+3);assert.equal(first.sourceReference.name,data.title);assert.equal(first.sourceReference.reviewedAt,now+1);assert.equal(first.sourceText,data.text);
  const normalized=normalizeInputReference(first.sourceReference);assert.deepEqual(normalized.registrySelection,selection);assert.deepEqual(normalized.segments,context.sourceReference.segments);assert.equal(normalized.selectionScope,'registry_chunks');assert.equal(normalized.attributionStatus,'input_reference_needs_verification');
  return {sourceVersion:normalized.registrySelection.version,segments:normalized.segments.length};
 });
 await check('Operation retry and inspection retain the same input identity without a provider repeat',async()=>{
  const second=await resolveRegisteredGenerationInput(db,actor,input,now+9999);assert.deepEqual(first,second);
  const scope=actor.scopeId+':teacher:'+actor.teacherId;
  await runContentGenerationOperation(db,scope,'source_generation_once',first,async()=>{called++;return {ok:true,questions:[{stem:'عينة أصلية'}]}},now+3);
  await runContentGenerationOperation(db,scope,'source_generation_once',second,async()=>{called++},now+4);
  const result=await inspectContentGenerationOperation(db,scope,'source_generation_once',second,now+5);assert.equal(result.state,'completed');assert.equal(called,1);
 });
 await check('Edited text and a foreign owner cannot reuse an approved source identity',async()=>{
  await assert.rejects(resolveRegisteredGenerationInput(db,actor,{...input,sourceText:'نص آخر غير معتمد.'},now),e=>e.code==='source_excerpt_changed');
  await assert.rejects(resolveRegisteredGenerationInput(db,{...actor,teacherId:'another'},input,now),e=>e.status===404);
  const independent={sourceText:'مقتطف عدله المعلم بصورة مستقلة.',sourceReference:{name:data.title,selectionScope:'edited_excerpt'}};assert.equal(await resolveRegisteredGenerationInput(db,actor,independent,now),independent);
 });
 await check('A source update or revocation after import blocks the next generation dispatch',async()=>{
  await updateSource(db,actor,source.id,{...data,text:data.text+' توجد صور متعددة للهطول.',expectedVersion:1},now+10);
  await assert.rejects(resolveRegisteredGenerationInput(db,actor,input,now+11),e=>e.code==='source_version_conflict');
  await revokeSource(db,actor,source.id,{expectedVersion:2,reason:'سحب المرجع التجريبي من الاستخدام.'},now+12);
  await assert.rejects(resolveRegisteredGenerationInput(db,actor,input,now+13),e=>e.code==='source_revoked');assert.equal(called,1);
 });
}finally{await mf.dispose()}
const receipt={at:new Date().toISOString(),scope:'Local source registry, operation identity and reference normalization; no AI provider',liveProvider:false,total:checks.length,passed:checks.filter(x=>x.passed).length,checks};await fs.writeFile(path.join(out,'receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify({total:receipt.total,passed:receipt.passed}));if(receipt.passed!==receipt.total)process.exitCode=1;
