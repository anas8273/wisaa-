// Versioned sources on temporary D1. No remote collection or model provider.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {Miniflare} from 'miniflare';
import {listSources,getSource,createSource,updateSource,reviewSource,revokeSource,resolveSourceContext,splitSourceText,SOURCE_LIMITS} from '../cloudflare/published81/wisaa/wisaa-source-registry.mjs';
import {renderSourceCenterPage} from '../cloudflare/published81/wisaa/source-center.mjs';
const root=path.resolve(import.meta.dirname,'..'),out=path.resolve(root,'../evidence/implementation-v12/sources');
await fs.mkdir(out,{recursive:true});const checks=[];
async function check(name,fn){try{checks.push({name,passed:true,facts:await fn()});console.log('PASS '+name)}catch(error){checks.push({name,passed:false,error:String(error.stack||error)});console.log('FAIL '+name+'\n'+error.stack)}}
const hash=text=>createHash('sha256').update(text).digest('hex');
const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("sources fixture")}}',compatibilityDate:'2026-05-22',cf:false,telemetry:{enabled:false},d1Databases:{DB:'v12-sources'},d1Persist:false,outboundService:async()=>new Response('No network in source registry tests',{status:503})});
const actor={scopeId:'school:test',teacherId:'owner'},otherTeacher={...actor,teacherId:'other'},otherScope={...actor,scopeId:'school:other'},now=Date.now();
const original={title:'مادة علمية أصلية للتجربة',kind:'authored',rightsKind:'original',rightsNote:'هذا نص أصلي كتبته لغرض الفحص المحلي.',publishedOn:'2026-12-25',text:Array.from({length:18},(_,i)=>'فقرة '+(i+1)+': تمتص الجذور الماء والأملاح من التربة، وتنقل الساق الماء إلى الأوراق. تصنع الأوراق الغذاء بمساعدة ضوء الشمس. نراجع المفهوم ونقارنه بنمو النبات.').join('\n\n')};
const review={contentReviewed:true,rightsConfirmed:true,note:'راجعت النص الأصلي وملاءمة الفقرات وحق استخدامها في الاختبار المحلي.'};
let source;
try{
 const db=await mf.getD1Database('DB');for(const sql of (await fs.readFile(path.join(root,'cloudflare/migrations/0021_wisaa_source_registry.sql'),'utf8')).split('--> statement-breakpoint').filter(x=>x.trim()))await db.prepare(sql).run();
 await check('A new reference is pending regardless of client approval claims',async()=>{
  source=(await createSource(db,actor,{...original,status:'approved',reviewedAt:now,reviewerId:'ministry'},now)).source;
  assert.equal(source.status,'pending');assert.equal(source.review,null);assert.equal(source.version,1);
  await assert.rejects(resolveSourceContext(db,actor,{sourceId:source.id,version:1,chunkIds:['c1']},now),e=>e.code==='source_not_reviewed');
  const listed=await listSources(db,actor,{},now);assert.equal(listed.sources.length,1);assert.equal(listed.sources[0].text,undefined);assert.equal(listed.sources[0].chunks,undefined);return {id:source.id,chunks:source.chunks.length};
 });
 await check('Unknown rights, invalid URLs, expired grants and oversized content fail without silent trimming',async()=>{
  for(const rightsKind of ['unknown','', 'assumed_public'])await assert.rejects(createSource(db,actor,{...original,rightsKind},now),e=>e.code==='source_rights_unknown');
  for(const url of ['javascript:alert(1)','//example.test/doc','https://user:password@example.test/doc','http://example.test/doc'])await assert.rejects(createSource(db,actor,{...original,kind:'web',url},now),e=>e.code==='source_url_invalid');
  await assert.rejects(createSource(db,actor,{...original,kind:'web',url:''},now),e=>e.code==='source_url_required');
  await assert.rejects(createSource(db,actor,{...original,grantExpiresAt:now},now),e=>e.code==='source_grant_expired');
  await assert.rejects(createSource(db,actor,{...original,text:'س'.repeat(40001)},now),e=>e.code==='source_text_limit');
  await assert.rejects(createSource(db,actor,{...original,extra:'ع'.repeat(100001)},now),e=>e.code==='source_payload_limit');
  await assert.rejects(createSource(db,actor,{...original,publishedOn:'2026-02-30'},now),e=>e.code==='source_date_invalid');
 });
 await check('Owner and school isolation applies to list, details, edit, review, revoke and context',async()=>{
  for(const foreign of [otherTeacher,otherScope]){
   assert.equal((await listSources(db,foreign,{},now)).sources.length,0);
   await assert.rejects(getSource(db,foreign,source.id,{},now),e=>e.status===404);
   await assert.rejects(updateSource(db,foreign,source.id,{...original,expectedVersion:1},now),e=>e.status===404);
   await assert.rejects(reviewSource(db,foreign,source.id,{...review,expectedVersion:1},now),e=>e.status===404);
   await assert.rejects(revokeSource(db,foreign,source.id,{expectedVersion:1,reason:'سبب محلي تجريبي'},now),e=>e.status===404);
   await assert.rejects(resolveSourceContext(db,foreign,{sourceId:source.id,version:1,chunkIds:['c1']},now),e=>e.status===404);
  }
  await assert.rejects(listSources(db,null,{},now),e=>e.status===401);
 });
 await check('Explicit current-version review is required and repeated review keeps its original receipt',async()=>{
  await assert.rejects(reviewSource(db,actor,source.id,{...review,contentReviewed:false,expectedVersion:1},now),e=>e.code==='source_review_confirmation');
  await assert.rejects(reviewSource(db,actor,source.id,{...review,expectedVersion:2},now),e=>e.code==='source_version_conflict');
  source=(await reviewSource(db,actor,source.id,{...review,expectedVersion:1},now+1000)).source;assert.equal(source.status,'approved');
  await reviewSource(db,actor,source.id,{...review,note:'ملاحظة أخرى لا تستبدل أول دليل اعتماد لهذا الإصدار.',expectedVersion:1},now+2000);
  const again=(await getSource(db,actor,source.id,{},now+2000)).source;assert.equal(again.review.reviewedAt,now+1000);assert.equal(again.review.note,review.note);
 });
 await check('Chunk offsets and hashes reconstruct the full normalized text without omitting characters',async()=>{
  assert.equal(source.chunks.map(c=>c.text).join(''),source.text);let cursor=0;
  for(const chunk of source.chunks){assert.equal(chunk.start,cursor);assert.equal(source.text.slice(chunk.start,chunk.end),chunk.text);assert.equal(chunk.sha256,hash(chunk.text));assert.ok(chunk.text.length<=SOURCE_LIMITS.chunkChars);cursor=chunk.end;}
  assert.equal(cursor,source.text.length);
  const emoji='ا'.repeat(1399)+'🌱'+ 'ب'.repeat(1500);const chunks=await splitSourceText(emoji);assert.equal(chunks.map(c=>c.text).join(''),emoji);assert.ok(chunks.every(c=>!/[\uD800-\uDBFF]$/.test(c.text)));
  return {chars:source.text.length,chunks:source.chunks.length};
 });
 await check('Context is deterministic and citations identify exactly the selected chunks and version',async()=>{
  const body={sourceId:source.id,version:1,chunkIds:source.chunks.slice(0,2).map(c=>c.id)};
  const a=await resolveSourceContext(db,actor,body,now+3000),b=await resolveSourceContext(db,actor,body,now+9000);
  assert.deepEqual(a,b);assert.equal(a.sourceText,source.chunks.slice(0,2).map(c=>c.text).join('\n\n'));assert.equal(a.sourceReference.sha256,hash(source.text));assert.equal(a.sourceReference.selectedTextSha256,hash(a.sourceText));assert.deepEqual(a.sourceReference.registrySelection,a.registrySelection);assert.deepEqual(a.sourceReference.segments.map(c=>c.sha256),source.chunks.slice(0,2).map(c=>c.sha256));
  assert.equal(a.retrieval.modelTraining,false);assert.equal(a.retrieval.futureExamPrediction,false);
  await assert.rejects(resolveSourceContext(db,actor,{...body,chunkIds:['c1','c1']},now),e=>e.code==='source_chunks_invalid');
  await assert.rejects(resolveSourceContext(db,actor,{...body,chunkIds:['c999']},now),e=>e.code==='source_chunk_mismatch');
 });
 await check('Keyword retrieval includes later words and returns no fabricated match',async()=>{
  const tailText=Array.from({length:90},(_,i)=>'كلمة'+i).join(' ')+' الزهرة '+Array.from({length:60},(_,i)=>'نص'+i).join(' ');
  const temp=(await createSource(db,actor,{...original,title:'مصدر بحث بالكلمات',text:tailText},now)).source;await reviewSource(db,actor,temp.id,{...review,expectedVersion:1},now);
  const found=await resolveSourceContext(db,actor,{sourceId:temp.id,version:1,query:'الزَّهرة'},now);assert.ok(found.sourceText.includes('الزهرة'));assert.equal(found.retrieval.method,'keyword_overlap');
  await assert.rejects(resolveSourceContext(db,actor,{sourceId:temp.id,version:1,query:'ميكروسكوب'},now),e=>e.code==='source_no_matching_excerpt');
 });
 await check('Selecting over 6000 characters fails, preserving the reference and selection',async()=>{
  const large=(await createSource(db,actor,{...original,title:'مرجع طويل',text:original.text.repeat(4)},now)).source;await reviewSource(db,actor,large.id,{...review,expectedVersion:1},now);
  await assert.rejects(resolveSourceContext(db,actor,{sourceId:large.id,version:1,chunkIds:large.chunks.slice(0,6).map(c=>c.id)},now),e=>e.code==='source_context_limit');
  assert.equal((await getSource(db,actor,large.id,{},now)).source.text,large.text);
 });
 await check('Update creates an immutable new pending version; stale source links are blocked',async()=>{
  const v1=source.text;source=(await updateSource(db,actor,source.id,{...original,text:original.text+'\n\nأضفنا مراجعة جديدة عن نمو النبات.',expectedVersion:1},now+10000)).source;
  assert.equal(source.version,2);assert.equal(source.status,'pending');assert.equal(source.review,null);assert.equal((await getSource(db,actor,source.id,{version:1},now)).source.text,v1);
  await assert.rejects(resolveSourceContext(db,actor,{sourceId:source.id,version:1,chunkIds:['c1']},now),e=>e.code==='source_version_conflict');
  await assert.rejects(resolveSourceContext(db,actor,{sourceId:source.id,version:2,chunkIds:['c1']},now),e=>e.code==='source_not_reviewed');
 });
 await check('Concurrent updates produce one version winner and never mix snapshots',async()=>{
  const attempts=await Promise.allSettled(['ألف','باء'].map(suffix=>updateSource(db,actor,source.id,{...original,title:'إصدار '+suffix,text:original.text+'\n\nخاتمة '+suffix,expectedVersion:2},now+11000)));
  assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1);assert.equal(attempts.filter(r=>r.status==='rejected').length,1);const winner=attempts.find(r=>r.status==='fulfilled').value.source;
  const current=(await getSource(db,actor,source.id,{},now)).source;assert.equal(current.version,3);assert.equal(current.title,winner.title);assert.equal(current.text,winner.text);assert.equal(current.history.length,3);source=current;
 });
 await check('Revocation blocks all versions, and expired authorization blocks reviewed context',async()=>{
  await reviewSource(db,actor,source.id,{...review,expectedVersion:3},now+12000);await revokeSource(db,actor,source.id,{expectedVersion:3,reason:'انتهى السماح باستخدام هذا المصدر التجريبي.'},now+13000);
  for(const version of [1,2,3])await assert.rejects(resolveSourceContext(db,actor,{sourceId:source.id,version,chunkIds:['c1']},now+14000),e=>e.code==='source_revoked');
  await assert.rejects(updateSource(db,actor,source.id,{...original,expectedVersion:3},now+14000),e=>e.code==='source_revoked');
  const exp=(await createSource(db,actor,{...original,title:'إذن محدود',grantExpiresAt:now+30000},now)).source;await reviewSource(db,actor,exp.id,{...review,expectedVersion:1},now+1000);
  await assert.rejects(resolveSourceContext(db,actor,{sourceId:exp.id,version:1,chunkIds:['c1']},now+30000),e=>e.code==='source_grant_expired');
 });
 await check('Adversarial HTML stays data; the screen uses DOM text and handles account changes',async()=>{
  const attack='<img src=x onerror=alert(1)> نص صالح للاختبار ولا يُنفذ HTML.';
  const s=(await createSource(db,actor,{...original,title:'<script>alert(1)</script>',text:attack},now)).source;assert.equal(s.text,attack);
  const ui=await fs.readFile(path.join(root,'cloudflare/published81/wisaa/visual-assets/wisaa-source-center.js'),'utf8'),page=renderSourceCenterPage();
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|\beval\s*\(/.test(ui));assert.ok(ui.includes("'wisaa:identity-cleared'"));assert.ok(ui.includes('current!==epoch'));assert.ok(ui.includes("'X-CSRF-Token'"));assert.ok(ui.includes("response.status===401"));assert.ok(page.includes('ولا يثبت ما سيأتي في الاختبارات'));assert.ok(page.includes('wisaa-source-center.js'));assert.ok(!page.includes('<script>'));
 });
}finally{await mf.dispose()}
const receipt={schema:'wisaa-sources-v12',at:new Date().toISOString(),scope:'Temporary D1 functions and source integration. No browser, live source, external right verification or model provider.',browser:false,liveSourceFetch:false,modelTraining:false,limits:SOURCE_LIMITS,total:checks.length,passed:checks.filter(c=>c.passed).length,checks};await fs.writeFile(path.join(out,'receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify({total:receipt.total,passed:receipt.passed}));if(receipt.passed!==receipt.total)process.exitCode=1;
