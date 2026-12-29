// Local D1 behavior only; this does not provision or claim a hosted Cron Trigger.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {Miniflare} from 'miniflare';
import {maintainAllContentGenerationOperations as maintain,inspectContentGenerationOperation as inspect} from '../cloudflare/published81/wisaa/wisaa-operation-guard.mjs';
import {runWisaaScheduledMaintenance as scheduled,WISAA_MAINTENANCE_CRON} from '../cloudflare/published81/wisaa/wisaa-maintenance.mjs';
const root=path.resolve(import.meta.dirname,'..'),out=path.resolve(root,'../evidence/implementation-v12/maintenance');
await fs.mkdir(out,{recursive:true});
const checks=[];
async function check(name,fn){try{checks.push({name,passed:true,facts:await fn()});console.log('PASS '+name)}catch(error){checks.push({name,passed:false,error:String(error.stack||error)});console.log('FAIL '+name+'\n'+error.stack)}}
const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("maintenance fixture")}}',compatibilityDate:'2026-05-22',cf:false,telemetry:{enabled:false},d1Databases:{DB:'v12-maintenance'},d1Persist:false});
try {
 const db=await mf.getD1Database('DB'),now=Date.now(),old=now-31*86400000;
 for(const sql of (await fs.readFile(path.join(root,'cloudflare/migrations/0016_wisaa_session_generation_guards.sql'),'utf8')).split('--> statement-breakpoint').filter(x=>x.trim())) await db.prepare(sql).run();
 const insert=(id,{scope='inactive:teacher:a',status='completed',body={questions:[{stem:'نص خاص لا يخرج في سجل الصيانة'}]},at=old}={})=>db.prepare('INSERT INTO wisaa_content_operations VALUES (?,?,?,?,?,?,?)').bind(scope,id,'fixture-hash',status,typeof body==='string'?body:JSON.stringify(body),at,at).run();
 await check('Maintenance is opt-in, unrelated triggers do not touch a database',async()=>{
  const blocked={get DB(){throw Error('must not access')}};
  assert.equal((await scheduled({cron:WISAA_MAINTENANCE_CRON},blocked,now)).state,'disabled');
  assert.equal((await scheduled({cron:'0 0 * * *'},{WISAA_MAINTENANCE_ENABLED:'1',get DB(){throw Error('must not access')}},now)).state,'unrelated_trigger');
 });
 await check('Missing database and invalid time fail explicitly',async()=>{
  await assert.rejects(scheduled({cron:WISAA_MAINTENANCE_CRON},{WISAA_MAINTENANCE_ENABLED:'1'},now),e=>e.code==='generation_storage_required');
  await assert.rejects(maintain(db,NaN),e=>e.code==='invalid_maintenance_time');
 });
 await check('Inactive scopes expire terminal bodies while preserving identities, timestamps and reconciliation',async()=>{
  await insert('old_result');await insert('old_failed',{scope:'inactive:teacher:b',status:'failed',body:{messageAr:'ناتج قديم',reconciliation:{actorId:'head',outcome:'provider_failed',evidenceNote:'تمت مراجعة الحالة'}}});
  await insert('old_running',{status:'running',body:null});await insert('recent_result',{at:now});
  const before=(await db.prepare('SELECT scope_id,operation_id,input_hash,status,created_at,updated_at FROM wisaa_content_operations ORDER BY operation_id').all()).results;
  const result=await scheduled({cron:WISAA_MAINTENANCE_CRON},{WISAA_MAINTENANCE_ENABLED:'1',DB:db},now);
  assert.equal(result.compactedCount,2);assert.equal(result.hasMore,false);
  const after=(await db.prepare('SELECT scope_id,operation_id,input_hash,status,created_at,updated_at FROM wisaa_content_operations ORDER BY operation_id').all()).results;assert.deepEqual(after,before);
  assert.equal((await inspect(db,'inactive:teacher:a','old_result',null,now)).state,'expired');
  assert.equal((await inspect(db,'inactive:teacher:a','old_running',null,now)).state,'unresolved');
  assert.ok((await inspect(db,'inactive:teacher:a','recent_result',null,now)).result.questions.length);
  const failed=JSON.parse((await db.prepare("SELECT result_json FROM wisaa_content_operations WHERE operation_id='old_failed'").first()).result_json);assert.equal(failed.reconciliation.actorId,'head');assert.equal(failed.messageAr,undefined);
  assert.ok(!JSON.stringify(result).includes('نص خاص'));return {compacted:result.compactedCount,identitiesUnchanged:true};
 });
 await check('Terminal malformed legacy payload cannot block the entire cleanup',async()=>{
  await insert('legacy_invalid_json',{body:'{invalid'});
  const result=await maintain(db,now);assert.equal(result.compactedCount,1);assert.equal((await inspect(db,'inactive:teacher:a','legacy_invalid_json',null,now)).state,'expired');
 });
 await check('Batch limit is 100 and backlog is visible; a second invocation completes idempotently',async()=>{
  for(let offset=0;offset<103;offset+=50)await db.batch(Array.from({length:Math.min(50,103-offset)},(_,i)=>db.prepare('INSERT INTO wisaa_content_operations VALUES (?,?,?,?,?,?,?)').bind('inactive:teacher:large','batch_'+(offset+i),'fixture-hash','completed',JSON.stringify({questions:[{stem:'عينة '+(offset+i)}]}),old,old)));
  const first=await maintain(db,now),second=await maintain(db,now),third=await maintain(db,now);
  assert.equal(first.compactedCount,100);assert.equal(first.hasMore,true);assert.equal(second.compactedCount,3);assert.equal(second.hasMore,false);assert.equal(third.compactedCount,0);
  return {first:first.compactedCount,second:second.compactedCount,third:third.compactedCount};
 });
 await check('Concurrent row changes are preserved by compare-and-swap',async()=>{
  await insert('race_result');let raced=false;
  const facade={prepare:sql=>db.prepare(sql),async batch(statements){if(!raced){raced=true;await db.prepare("UPDATE wisaa_content_operations SET result_json=?,updated_at=? WHERE operation_id='race_result'").bind(JSON.stringify({questions:[{stem:'ناتج أحدث'}]}),now).run()}return db.batch(statements)}};
  const result=await maintain(facade,now);assert.equal(result.selectedCount,1);assert.equal(result.compactedCount,0);
  assert.equal((await inspect(db,'inactive:teacher:a','race_result',null,now)).result.questions[0].stem,'ناتج أحدث');
 });
 await check('Actual public entry forwards the scheduled event and global maintenance has no HTTP route',async()=>{
  const entry=await fs.readFile(path.join(root,'cloudflare/published81/review-entry.js'),'utf8'),api=await fs.readFile(path.join(root,'cloudflare/published81/wisaa/wisaa-api.js'),'utf8');
  assert.match(entry,/async scheduled\(controller,env,ctx\)/);assert.ok(entry.includes('await runWisaaScheduledMaintenance(controller,env)'));
  assert.ok(!api.includes('maintainAllContentGenerationOperations'));assert.ok(!entry.includes('result.questions'));
  const actual=await fs.readFile(path.join(root,'cloudflare/published81/public-entry.js'),'utf8');
  const controller={cron:WISAA_MAINTENANCE_CRON},env={WISAA_MAINTENANCE_ENABLED:'1',DB:db},ctx={};let count=0;
  const sandbox={app:{async scheduled(c,e,x){assert.equal(c,controller);assert.equal(e,env);assert.equal(x,ctx);count++;return scheduled(c,e,now);}},withPublicSeo:app=>app};
  vm.createContext(sandbox);vm.runInContext(actual.replace(/^import .*;\s*$/gm,'').replace('export default','globalThis.worker ='),sandbox);
  assert.equal(typeof sandbox.worker.scheduled,'function');const result=await sandbox.worker.scheduled(controller,env,ctx);assert.equal(count,1);assert.equal(result.state,'completed');
 });
} finally {await mf.dispose()}
const receipt={version:'v12',at:new Date().toISOString(),scope:'Local D1 function and source integration; no hosted Cron Trigger',hostedCronEnabled:false,total:checks.length,passed:checks.filter(x=>x.passed).length,checks};
await fs.writeFile(path.join(out,'receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify({total:receipt.total,passed:receipt.passed}));if(receipt.passed!==receipt.total)process.exitCode=1;
