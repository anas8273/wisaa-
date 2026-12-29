// Bounded endpoint/control-flow regression with actual operation/quota storage.
// Synthetic identities and provider results; no real AI, account, or quota.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {Miniflare} from 'miniflare';
import {WisaaError} from '../cloudflare/published81/wisaa/wisaa-http.mjs';
import {runContentGenerationOperation} from '../cloudflare/published81/wisaa/wisaa-operation-guard.mjs';
import {applyNaturalLanguageEdit,consumeContentGenerateQuota,refundContentGenerateQuota} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
const root=path.resolve(import.meta.dirname,'..');
const out=path.resolve(process.argv[2]||path.join(root,'../evidence/nl-accounting.json'));
const source=await fs.readFile(path.join(root,'cloudflare/published81/wisaa/wisaa-api.js'),'utf8');
const marker="'/api/wisaa/content/nl-edit': ",start=source.indexOf(marker)+marker.length,end=source.indexOf("\n      '/api/wisaa/references/preview'",start);
assert.ok(start>=marker.length&&end>start);
const handlerSource=source.slice(start,end).trim().replace(/,$/,'');
const factory=new Function('teacher','nowMs','resolveEntitlements','consumeContentGenerateQuota','refundContentGenerateQuota','runContentGenerationOperation','applyNaturalLanguageEdit','request','env','ctx','previous','WisaaError','RDB','return ('+handlerSource+');');
const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("fixture")}}',compatibilityDate:'2026-05-22',cf:false,telemetry:{enabled:false},d1Databases:{DB:'nl-accounting'},d1Persist:false,outboundService:async()=>new Response('',{status:503})});
const checks=[];
const clock=Date.UTC(2026,11,26,12),actor={teacherId:'synthetic',scopeId:'nl-accounting-scope'};
let providerCalls=0,quotaCalls=0,refundCalls=0;
try {
  const db=await mf.getD1Database('DB');
  await db.prepare('CREATE TABLE wisaa_quota(scope_id TEXT NOT NULL,day TEXT NOT NULL,kind TEXT NOT NULL,used INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(scope_id,day,kind))').run();
  const quota=async(...args)=>{quotaCalls++;return consumeContentGenerateQuota(...args);};
  const refund=async(...args)=>{refundCalls++;return refundContentGenerateQuota(...args);};
  const make=(edit=applyNaturalLanguageEdit,tier='active')=>factory(async()=>actor,()=>clock,async()=>({tier,aiDailyLimit:tier==='active'?20:0}),quota,refund,runContentGenerationOperation,edit,{}, {DB:db},{},null,WisaaError,()=>db);
  const draft={title:'عينة فحص محلية',subject:'الرياضيات',subjectId:'math',grade:'الثالث الابتدائي',gradeId:'p3',language:'ar',questions:[{id:'q-one',type:'mcq',stem:'كم عدد أضلاع المثلث؟',options:['ثلاثة','أربعة','خمسة','ستة'],answerKey:'ثلاثة',points:1,difficulty:'medium'}]};
  const local=make();
  for(const command of ['اجعل السؤال الأول صعب وسهل','راجع الحلول']){
    const before=quotaCalls;
    const result=await local({draft:structuredClone(draft),command,opts:{useAi:true},operationId:'local-only-same'});
    assert.equal(quotaCalls,before);checks.push({name:command,passed:true,error:result.error||null,quotaCalls:0});
  }
  const expiredLocal=await make(applyNaturalLanguageEdit,'expired')({draft,command:'راجع الحلول',opts:{useAi:true},operationId:'expired-review'});
  assert.equal(expiredLocal.ok,true);assert.equal(quotaCalls,0);
  checks.push({name:'Local review works without reserving an expired AI entitlement',passed:true});
  const providerEdit=async(draft,command,opts)=>{
    const attempt=await opts.runAiProvider(async()=>{
      providerCalls++;
      if(command==='provider-error')throw new WisaaError(503,'provider_fixture_failed','فشل مزود تجريبي');
      return {accepted:command==='provider-invalid'?[]:[{id:'replacement',type:'mcq',stem:'عينة بديلة',options:['أ','ب'],answerKey:'أ',difficulty:'medium'}]};
    });
    return {ok:!!attempt?.accepted?.length,draft,attempt};
  };
  const handler=make(providerEdit),base={draft,command:'provider-valid',opts:{useAi:true},operationId:'provider-repeat-001'};
  const first=await handler(base),again=await handler(structuredClone(base));
  assert.equal(providerCalls,1);assert.equal(quotaCalls,1);assert.deepEqual(again.attempt,first.attempt);assert.equal(again.operation.state,'completed');
  checks.push({name:'Provider retry reuses persisted result and one allowance',passed:true,providerCalls,quotaCalls});
  await assert.rejects(handler({...base,command:'different-intent'}),e=>e.code==='operation_conflict');
  assert.equal(providerCalls,1);assert.equal(quotaCalls,1);
  checks.push({name:'Operation ID cannot be reused for a different intent',passed:true});
  const invalid=await handler({...base,command:'provider-invalid',operationId:'invalid-output-001'});
  assert.equal(invalid.ok,false);assert.equal(invalid.operation.state,'failed');assert.equal(refundCalls,1);
  await handler({...base,command:'provider-invalid',operationId:'invalid-output-001'});
  assert.equal(providerCalls,2);assert.equal(refundCalls,1);
  checks.push({name:'Unusable result is refunded and failed retry does not dispatch',passed:true});
  await assert.rejects(handler({...base,command:'provider-error',operationId:'error-output-001'}),e=>e.code==='provider_fixture_failed');
  assert.equal(refundCalls,2);
  const usage=await db.prepare("SELECT used FROM wisaa_quota WHERE scope_id=? AND kind='content_generate'").bind(actor.scopeId).first();
  assert.equal(usage.used,1);
  checks.push({name:'Provider failure refunds; only one successful result remains charged',passed:true,used:usage.used});
  await refundContentGenerateQuota(db,actor.scopeId,clock,{operationId:'error-output-001'});
  const repeatRefund=await db.prepare("SELECT used FROM wisaa_quota WHERE scope_id=? AND kind='content_generate'").bind(actor.scopeId).first();
  assert.equal(repeatRefund.used,1);checks.push({name:'Repeated refund cannot subtract another successful operation',passed:true});
  const expired=make(providerEdit,'expired'),before=providerCalls;
  await assert.rejects(expired({...base,operationId:'expired-provider-001'}),e=>e.code==='plan_expired_generation_locked');
  assert.equal(providerCalls,before);
  checks.push({name:'Expired entitlement blocks actual provider dispatch',passed:true});
  const result={checkedOn:'2026-12-26',passed:true,checks,method:'Exact NL endpoint handler; real local edit validation, D1 quota and persistent operation guard; provider dispatch callback synthesized.',liveProviderCalls:0,realQuotaConsumed:false};
  await fs.mkdir(path.dirname(out),{recursive:true});await fs.writeFile(out,JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
} finally {await mf.dispose();}
