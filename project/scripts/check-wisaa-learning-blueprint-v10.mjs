// Behavioral V10 checks against source functions and local D1. Requires private pack assets from the current build. No browser.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {parse} from 'acorn';
import {Miniflare} from 'miniflare';
import * as plan from '../cloudflare/published81/wisaa/question-plan.mjs';
import * as learning from '../cloudflare/published81/wisaa/wisaa-learning.mjs';
import {MODELS, preloadAllOffloadedPacks, catalogCoverage, libModel, fullItem, publicModel} from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import {parseSheetOpts, handleCatalogApi, loadLibModel} from '../cloudflare/published81/wisaa/catalog-api.mjs';
import {renderBrowse, renderSubject, renderModel, renderPrint} from '../cloudflare/published81/wisaa/catalog-pages.mjs';
import {buildExternalAiPrompt} from '../cloudflare/published81/wisaa/content-engine.mjs';
import {normalizeGenerationSpec} from '../cloudflare/published81/wisaa/wisaa-question-validator.mjs';
import {buildQuestionPromptText} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
import {collectLibraryQuestions} from '../cloudflare/published81/wisaa/wisaa-library.mjs';
import {WisaaError, jsonRes, readJson} from '../cloudflare/published81/wisaa/wisaa-http.mjs';

const root = path.resolve(import.meta.dirname, '..');
const out = path.resolve(process.argv[2] || path.join(root, '../evidence/implementation-v10/learning'));
await fs.mkdir(out,{recursive:true});
const sourceDir = path.join(root,'cloudflare/published81/wisaa');
const blueprintSource = await fs.readFile(path.join(sourceDir,'blueprint-client.js'),'utf8');
const wizardSource = await fs.readFile(path.join(sourceDir,'create-wizard.js'),'utf8');
const playSource = await fs.readFile(path.join(sourceDir,'catalog-play.js'),'utf8');
// Use the same private build output and integrity-checked loader as a local Worker.
// No network, target substitution or synthetic questions.
const privateBank = {ASSETS: {async fetch(request) {
  const url = new URL(request.url);
  assert.equal(url.origin, 'https://assets.local');
  assert.match(url.pathname, /^\/__wisaa_private\/bank\/v8-1447h\/[pms][1-6]-[a-z_]+\.json$/);
  const bytes = await fs.readFile(path.join(root, 'dist/public-draft/assets', url.pathname));
  return new Response(bytes, {headers:{'content-type':'application/json'}});
}}};
const checks=[];
async function test(id,label,fn){try{const evidence=await fn();checks.push({id,label,status:'pass',...(evidence?{evidence}:{})});console.log('PASS '+id+' '+label);}catch(error){checks.push({id,label,status:'fail',error:String(error.stack||error)});console.error('FAIL '+id+' '+error.message);}}
function astParts(source){const functions=new Map(),nodes=[];function walk(n){if(!n||typeof n!=='object')return;nodes.push(n);if(n.type==='FunctionDeclaration'&&n.id)functions.set(n.id.name,source.slice(n.start,n.end));for(const v of Object.values(n))if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object')walk(v);}walk(parse(source,{ecmaVersion:'latest'}));return {functions,nodes};}
const parts=astParts(blueprintSource),wizardParts=astParts(wizardSource);
const types={mcq:'اختيار من متعدد',true_false:'صواب وخطأ',fill_blank:'أكمل الفراغ',short_answer:'إجابة قصيرة'};
const controls={'bp-semester':{value:'1'},'bp-edition':{value:'fixture'},...Object.fromEntries(Object.keys(types).map((t,i)=>['bp-quota-'+t,{value:i?4:8}]))};
const context=vm.createContext({QUESTION_PLAN:plan,TYPE_LABELS:types,typePlanEl:{value:'balanced'},examTypeEl:{value:'final'},stageEl:{value:'primary'},gradeEl:{value:'p6'},subjectEl:{value:'math'},$:id=>controls[id],selectedOptionText:e=>e.value,autoTitle:()=> 'خطة اصطناعية'});
vm.runInContext(['requestedQuestionPlan','buildBlueprintGenerationPayload','blueprintEvidence'].map(n=>parts.functions.get(n)).join('\n'),context);
const requested={ok:true,totalQ:20,totalMarks:30,bloom:{remember:25,understand:25,apply:25,analyze:25},rows:[{id:'unit-a',title:'الوحدة أ',learningOutcomeId:'outcome-a',questions:20,marks:30,remember:5,understand:5,apply:5,analyze:5}]};
let payload,questions;

await test('LEARN-01','Blueprint defaults mix four supported types and rejects conflicting manual quotas',()=>{
  payload=context.buildBlueprintGenerationPayload(requested);
  assert.equal(payload.questionPlan.ok,true);assert.equal(payload.types.length,4);assert.equal(Object.values(payload.typeQuotas).reduce((a,b)=>a+b,0),20);
  context.typePlanEl.value='custom';controls['bp-quota-mcq'].value=7;assert.equal(context.requestedQuestionPlan(requested).ok,false);
  controls['bp-quota-mcq'].value=8;assert.equal(context.requestedQuestionPlan(requested).ok,true);
  context.typePlanEl.value='mcq';assert.deepEqual([...context.requestedQuestionPlan(requested).types],['mcq']);context.typePlanEl.value='balanced';
  questions=Object.entries(payload.typeQuotas).flatMap(([type,count])=>Array.from({length:count},()=>({type,stem:'سؤال اصطناعي',points:1.5,unitId:'unit-a',learningOutcomeId:'outcome-a'}))).map((q,i)=>({...q,id:'q'+i,bloomLevel:['remember','understand','apply','analyze'][Math.floor(i/5)]}));
  const result=context.blueprintEvidence(questions,payload);assert.equal(result.metadataMatches,true);assert.equal(result.semanticMatchVerified,false);assert.equal(result.status,'needs_teacher_review');
  const missing=context.blueprintEvidence(questions.map(({unitId,bloomLevel,learningOutcomeId,...q})=>q),payload);
  assert.equal(missing.metadataMatches,false);assert.equal(missing.missing.unitId,20);assert.ok(missing.rows.some(r=>r.status==='missing_evidence'));
  const wrong=context.blueprintEvidence(questions.map(q=>({...q,type:'mcq'})),payload);assert.equal(wrong.metadataMatches,false);
  return {quotas:{...payload.typeQuotas},metadataVerifiedOnly:true};
});
await test('LEARN-02','Real blueprint handoff preserves mixed groups, IDs, points and review evidence',()=>{
  const handoff={storageOwner:'teacher:scope',questions,title:'خطة اختبار',grade:'p6',subject:'math',semester:1,totalPoints:30,examType:'final',typeQuotas:payload.typeQuotas,spec:payload.blueprint,blueprintEvidence:context.blueprintEvidence(questions,payload)};
  const storage=new Map([['wisaa_blueprint_generated_v1',JSON.stringify(handoff)]]);
  const ctx=vm.createContext({science34:false,sampleInput34:null,draftOwner:'teacher:scope',STORE:'draft',S:{},fresh:()=>({print:{}}),STAGES:[{id:'primary',grades:[1,2,3,4,5,6]}],SUBJECTS:[{id:'math'}],copyQuestionData:plan.copyQuestionRecord,round2:n=>Math.round(n*100)/100,sessionStorage:{getItem:k=>storage.get(k),removeItem:k=>storage.delete(k),setItem:(k,v)=>storage.set(k,v)}});
  const block=wizardParts.nodes.filter(n=>n.type==='TryStatement'&&wizardSource.slice(n.start,n.end).includes('var bpRaw =')).sort((a,b)=>(a.end-a.start)-(b.end-b.start))[0];
  assert.ok(block);const transfer=()=>{ctx.bpBefore=ctx.S;ctx.bpWarning='';vm.runInContext('(function(){'+wizardSource.slice(block.start,block.end)+'\n})()',ctx);};
  transfer();
  const key='wisaa_blueprint_generated_v1';
  assert.equal(storage.has(key),false);
  const saved=ctx.S, prior=storage.get('draft');
  for(const candidate of ['{',JSON.stringify({...handoff,storageOwner:'another'}),JSON.stringify({...handoff,questions:Array(61).fill(questions[0])})]){
    storage.set(key,candidate);transfer();assert.equal(storage.get(key),candidate);assert.equal(storage.get('draft'),prior);assert.equal(ctx.S,saved);
  }
  const write=ctx.sessionStorage.setItem;
  storage.set(key,JSON.stringify({...handoff,title:'طلب جديد'}));
  for(const failure of [()=>{throw Error('quota')},()=>{}]){
    ctx.sessionStorage.setItem=failure;transfer();assert.equal(ctx.S,saved);assert.ok(ctx.bpWarning);assert.ok(storage.has(key));assert.equal(storage.get('draft'),prior);
  }
  ctx.sessionStorage.setItem=write;transfer();assert.equal(ctx.S.title,'طلب جديد');assert.equal(storage.has(key),false);
  assert.equal(ctx.S.items.length,20);assert.equal(Object.keys(ctx.S.groups).length,4);assert.equal(ctx.S.questionPlanMode,'custom');assert.equal(ctx.S.items[0].unitId,'unit-a');assert.equal(ctx.S.items[0].bloomLevel,'remember');assert.equal(ctx.S.items[0].learningOutcomeId,'outcome-a');assert.equal(ctx.S.blueprintEvidence.semanticMatchVerified,false);assert.equal(ctx.S.print.total,30);
  const prompt=buildExternalAiPrompt({...payload,count:20});assert.match(prompt,/unit-a/);assert.match(prompt,/outcome-a/);assert.match(prompt,/bloomLevel/);
  const normalized=normalizeGenerationSpec({...payload,blueprint:{...payload.blueprint,typeQuotas:{mcq:20}}});
  assert.equal(normalized.blueprint.unitQuotas[0].learningOutcomeId,'outcome-a');
  assert.deepEqual(normalized.blueprint.typeQuotas,normalized.questionPlan.typeQuotas);
  const generationPrompt=buildQuestionPromptText(normalized);assert.match(generationPrompt,/unit-a/);assert.match(generationPrompt,/outcome-a/);assert.match(generationPrompt,/bloomLevel/);assert.match(generationPrompt,/learningOutcomeId/);
});

const mixedPayload={examType:'central',questions:[{id:'q-a',type:'mcq',stem:'ما ناتج جمع اثنين واثنين؟',options:['أربعة','خمسة'],answerKey:'أربعة',points:2},{id:'q-b',type:'short_answer',stem:'اكتب ناتج جمع عددين.',answerKey:'أربعة',points:3},{id:'q-c',type:'essay',stem:'فسّر خطوات الحل.',rubric:[{name:'الشرح',max:5}],points:5}]};
const community=libModel({id:'lib_'+'a'.repeat(32),kind:'collection',title:'تجميعة متنوعة',grade:'السادس الابتدائي',subject:'الرياضيات'},mixedPayload,'p6','math');
await test('LEARN-03','Mixed catalog exports require explicit partial choice while full authoring retains all types',()=>{
  assert.equal(community.totalQuestions,3);assert.equal(community.items.length,1);assert.equal(community.skipped,2);assert.equal(community.examType,'central');
  assert.throws(()=>parseSheetOpts(new URL('https://fixture.test/sheet'),community),e=>e.code==='partial_export_confirmation_required');
  assert.equal(parseSheetOpts(new URL('https://fixture.test/sheet?allowPartial=1'),community).sel.length,1);
  assert.deepEqual(collectLibraryQuestions(mixedPayload).map(q=>q.type),['mcq','short_answer','essay']);
  assert.match(renderModel(community),/wc-partial-model/);assert.match(renderModel(community),/create\?library=/);assert.match(renderPrint(community),/wc-partial-print/);
  assert.match(playSource,/قبل بدء التدريب/);assert.equal(publicModel(community).learningAvailable,false);
});
await test('LEARN-04','Coverage distinguishes metadata from loaded questions and gives missing cells an explicit recovery path',async ()=>{
  const cold=catalogCoverage();
  assert.equal(cold.embeddedModelCount,350);
  assert.equal(cold.offloadedModelCount,324);
  assert.equal(cold.offloadedQuestionCount,3240);
  assert.equal(cold.loadedOffloadedQuestionCount,0);
  assert.equal(cold.questionCount,6554);
  assert.equal(MODELS.reduce((n,m)=>n+m.items.filter(id=>Boolean(fullItem(id,m))).length,0),3314);
  assert.equal((await preloadAllOffloadedPacks(privateBank)).length,81);
  assert.equal(catalogCoverage().loadedOffloadedQuestionCount,3240);
  const c=catalogCoverage();assert.equal(c.modelCount,MODELS.length);assert.ok(c.missingCells>0);assert.equal(c.completeCurriculumCoverage,false);assert.equal(c.futureExamPrediction,false);
  assert.equal(c.questionCount,MODELS.reduce((n,m)=>n+m.items.filter(id=>Boolean(fullItem(id,m))).length,0));
  assert.ok(c.rows.some(r=>r.subject==='pedagogy'));assert.ok(c.rows.some(r=>r.unknownSemesterCount>0));
  const html=renderBrowse();assert.match(html,/مصفوفة الصفوف/);assert.match(html,/لم يُثبت تحكيم مختص/);
  const missing=c.rows.filter(row=>row.gradeId&&row.modelCount===0);assert.ok(missing.length>0);
  const tableRows=[...html.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(match=>match[1]);
  for(const row of missing){
    assert.equal(row.questionCount,0);
    const href='/wisaa/browse/grade/'+encodeURIComponent(row.gradeId)+'/'+encodeURIComponent(row.subject);
    const cell=tableRows.find(text=>text.includes('href="'+href+'"'));
    assert.ok(cell,'Missing material must remain reachable: '+href);
    assert.match(cell,/لا نماذج/);assert.match(cell,/إضافة مرجع أو استيراد أسئلتك/);
  }
  const first=missing[0],materialPath='/wisaa/browse/grade/'+encodeURIComponent(first.gradeId)+'/'+encodeURIComponent(first.subject);
  const emptyPage=renderSubject(first.gradeId,first.subject,new URL('https://fixture.test'+materialPath+'?semester=1&edition=1448&count=20'));
  assert.match(emptyPage,/لا نماذج جاهزة لهذه المادة في الفهرس/);
  assert.match(emptyPage,/id="wc-scope-check"/);assert.match(emptyPage,/href="\/wisaa\/sources"/);
  assert.match(emptyPage,/استيراد أسئلتك/);
  const createHref=emptyPage.match(/id="wc-scope-create" href="([^"]+)"/)?.[1];assert.ok(createHref);
  const create=new URL(createHref.replaceAll('&amp;','&'),'https://fixture.test');
  assert.equal(create.pathname,'/wisaa/create');assert.equal(create.searchParams.get('grade'),first.gradeId);assert.equal(create.searchParams.get('subject'),first.subject);
  assert.equal(create.searchParams.get('semester'),'1');assert.equal(create.searchParams.get('edition'),'1448');assert.equal(create.searchParams.get('count'),'20');
  return {models:c.modelCount,questions:c.questionCount,missingCells:c.missingCells,recoveryLinksChecked:missing.length,humanReviewedModels:MODELS.filter(m=>m.humanExpertVerified===true).length};
});

const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("local learning verification")}}',compatibilityDate:'2026-05-22',cf:false,telemetry:{enabled:false},d1Databases:{DB:'wisaa-learning-v10'},d1Persist:false,outboundService:async()=>new Response('blocked',{status:503})});
const db=await mf.getD1Database('DB');
const schema=await fs.readFile(path.join(root,'cloudflare/migrations/0012_wisaa_platform.sql'),'utf8');
for(const sql of schema.slice(schema.indexOf('CREATE TABLE IF NOT EXISTS wisaa_learners'),schema.indexOf('CREATE TABLE IF NOT EXISTS wisaa_imports')).split(';').map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();
const migration=await fs.readFile(path.join(root,'cloudflare/migrations/0018_wisaa_learning_sources.sql'),'utf8');
for(const sql of migration.split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();
const now=1798200000000,intervals=[1000,3000,7000],owner={teacherId:'fixture_owner'},peer={teacherId:'fixture_peer'};
const request=new Request('https://fixture.test/');
const lrn=await learning.resolveLearner(db,request,now,{create:true,actor:owner});
const sample={type:'mcq',stem:'ما ناتج اثنين زائد اثنين؟',options:[{id:'a',text:'أربعة'},{id:'b',text:'خمسة'}],answerKey:'a',points:2,skillId:'addition',explanation:'نجمع اثنين مع اثنين فنحصل على أربعة.'};
let snapshot;
try {
await test('LEARN-05','Only approved source snapshots enter an isolated, immutable learning notebook',async()=>{
  await assert.rejects(()=>learning.registerCatalogSource(db,lrn,{kind:'community',question:sample,permissionVerified:false},now),e=>e.code==='learning_source_unapproved');
  snapshot=await learning.registerCatalogSource(db,lrn,{kind:'catalog',modelId:'fixture_model',itemId:'q1',version:'1',question:sample,permissionVerified:true},now);
  const first=await learning.recordAttempt(db,lrn,{itemId:snapshot.id,clientAttemptId:'catalog:fixture:001',response:'b',earned:999,correct:true},now,intervals);
  assert.equal(first.earned,0);assert.equal(first.correct,false);
  const replay=await learning.recordAttempt(db,lrn,{itemId:snapshot.id,clientAttemptId:'catalog:fixture:001',response:'a'},now+1,intervals);assert.equal(replay.replayed,true);assert.equal(replay.earned,0);
  const queue=await learning.learningQueue(db,lrn,now+1001);assert.ok(queue.notebook.some(r=>r.itemId===snapshot.id&&r.sourceModelId==='fixture_model'));assert.equal(queue.due[0].itemId,snapshot.id);
  const renewed=await learning.registerCatalogSource(db,lrn,{kind:'catalog',modelId:'fixture_model',itemId:'q1',version:'2',question:{...sample,points:3},permissionVerified:true},now+2);assert.notEqual(renewed.id,snapshot.id);
  const stored=await db.prepare('SELECT question_json FROM wisaa_learning_sources WHERE learner_id=? AND id=?').bind(lrn.id,snapshot.id).first();assert.equal(JSON.parse(stored.question_json).points,2);
  const pub=learning.publicItem(snapshot);assert.equal(pub.answerKey,undefined);assert.equal(pub.explanation,undefined);assert.equal(pub.sourceModelId,'fixture_model');
});
await test('LEARN-06','First independent success is no longer offered as an untried item',async()=>{
  const q=learning.learnItems()[0];await learning.recordAttempt(db,lrn,{itemId:q.id,clientAttemptId:'independent:first',response:q.sampleCorrectResponse},now,intervals);
  const queue=await learning.learningQueue(db,lrn,now+5);assert.notEqual(queue.nextStep.itemId,q.id);assert.ok(!queue.notebook.some(r=>r.itemId===q.id));
});
await test('LEARN-07','A valid account restores progress across devices; another account or signed-out cookie cannot',async()=>{
  const restored=await learning.resolveLearner(db,new Request('https://fixture.test/new-device'),now+10,{actor:owner});assert.equal(restored.id,lrn.id);
  const cookie=lrn.setCookie.split(';')[0],cookieRequest=new Request('https://fixture.test/',{headers:{Cookie:cookie}});
  await assert.rejects(()=>learning.resolveLearner(db,cookieRequest,now+10),e=>e.code==='learner_session_required');
  const other=await learning.resolveLearner(db,cookieRequest,now+10,{create:true,actor:peer});assert.notEqual(other.id,lrn.id);
  await assert.rejects(()=>learning.recordAttempt(db,other,{itemId:snapshot.id,clientAttemptId:'cross:account:attempt',response:'a'},now+11,intervals),e=>e.code==='item_not_found');
  assert.equal((await learning.learnItemsFor(db,other)).some(q=>q.id===snapshot.id),false);
  const forged=await learning.resolveLearner(db,new Request('https://fixture.test/',{headers:{'X-Learner-Name':'fixture_owner','X-Teacher-Id':'fixture_owner'}}),now+12,{create:true});assert.notEqual(forged.id,lrn.id);assert.equal(forged.claimedBy,null);
});
await test('LEARN-08','Hints are saved by the server and prevent forged independent credit',async()=>{
  await learning.hint(db,lrn,{itemId:snapshot.id},now+2000);
  const result=await learning.recordAttempt(db,lrn,{itemId:snapshot.id,clientAttemptId:'catalog:hint:second',response:'a',assisted:false},now+2001,intervals);assert.equal(result.assisted,true);
  const queue=await learning.learningQueue(db,lrn,now+2002);assert.equal(queue.notebook.find(r=>r.itemId===snapshot.id).state,'succeeded_with_help');
});
await test('LEARN-11','Guest progress can be explicitly claimed and restored, while another account cannot claim it',async()=>{
  const guest=await learning.resolveLearner(db,new Request('https://fixture.test/guest'),now+21,{create:true});
  const claimAccount={teacherId:'claim_owner'};await learning.claimLearner(db,guest,claimAccount);
  const restored=await learning.resolveLearner(db,new Request('https://fixture.test/new-device'),now+22,{actor:claimAccount});assert.equal(restored.id,guest.id);
  await assert.rejects(()=>learning.claimLearner(db,restored,peer),e=>e.code==='learner_claimed_by_other');
  const client=await fs.readFile(path.join(sourceDir,'wisaa-client.js'),'utf8');assert.match(client,/showLearningAccount\(Boolean\(r.data.claimed\)\)/);assert.match(client,/api\('\/api\/wisaa\/learn\/claim'/);
});
await test('LEARN-12','Stored community permission and review version control learning inclusion and respect revocation',async()=>{
  const schema=await fs.readFile(path.join(root,'cloudflare/migrations/0013_wisaa_complete.sql'),'utf8');
  for(const sql of schema.slice(schema.indexOf('CREATE TABLE IF NOT EXISTS wisaa_library_items'),schema.indexOf('CREATE TABLE IF NOT EXISTS wisaa_teacher_records')).split(';').map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();
  const id='lib_'+'b'.repeat(32),helpers={WisaaError,jsonRes,readJson,requireDb:()=>db,optionalTeacher:async()=>owner};
  await db.prepare("INSERT INTO wisaa_library_items(id,scope_id,owner_id,kind,visibility,review_status,title,payload_json,created_at,updated_at) VALUES(?,?,?,'collection','community','published',?,?,?,?)").bind(id,'scope',owner.teacherId,'مصدر اصطناعي',JSON.stringify(mixedPayload),now,now).run();
  let model=await loadLibModel({},helpers,id);assert.equal(model,null,'An unreviewed source must be absent from the public catalog');
  const itemId=libModel({id,kind:'collection',title:'مصدر اصطناعي'},mixedPayload,null,null).items[0];
  const call=async attemptId=>{const r=await handleCatalogApi(new Request('https://fixture.test/api/wisaa/catalog/check',{method:'POST',headers:{Origin:'https://fixture.test','Content-Type':'application/json'},body:JSON.stringify({modelId:id,itemId,choice:0,clientAttemptId:attemptId})}),{},null,helpers);return r.json();};
  await assert.rejects(()=>call('source:unapproved:001'),e=>e.status===404&&e.code==='model_not_found');
  const approved={...mixedPayload,provenance:{licenseStatus:'original',sourceName:'اصطناعي',ownerName:'مؤلف الفحص',permissionScope:'copy_and_adapt',declarationAccepted:true},review:{reviewerId:'reviewer',reviewedAt:now,version:1,contentReviewed:true,answerKeysChecked:true}};
  await db.prepare('UPDATE wisaa_library_items SET payload_json=? WHERE id=?').bind(JSON.stringify(approved),id).run();
  model=await loadLibModel({},helpers,id);assert.equal(model.learningPermission.ok,true);assert.equal((await call('source:approved:001')).learning.saved,true);
  approved.provenance.revoked=true;await db.prepare('UPDATE wisaa_library_items SET payload_json=? WHERE id=?').bind(JSON.stringify(approved),id).run();
  model=await loadLibModel({},helpers,id);assert.equal(model,null,'A revoked source must be absent, not merely disabled for progress saving');
  await assert.rejects(()=>call('source:revoked:001'),e=>e.status===404&&e.code==='model_not_found');
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM wisaa_attempts WHERE client_attempt_id IN ('source:unapproved:001','source:revoked:001')").first()).n,0,'Blocked sources must create no attempts');
});
await test('LEARN-09','Actual catalog check records a server graded attempt without school assessment writes',async()=>{
  const m=MODELS.find(m=>m.items.length),itemId=m.items[0],it=fullItem(itemId,m),choice=(it.c+1)%it.o.length;
  const helpers={WisaaError,jsonRes,readJson,requireDb:()=>db,optionalTeacher:async()=>owner};
  const call=body=>handleCatalogApi(new Request('https://fixture.test/api/wisaa/catalog/check',{method:'POST',headers:{Origin:'https://fixture.test','Content-Type':'application/json'},body:JSON.stringify(body)}),{},null,helpers);
  const res=await call({modelId:m.id,itemId,choice,clientAttemptId:'catalog:api:001',earnedPoints:100});const data=await res.json();assert.equal(data.correct,false);assert.equal(data.learning.saved,true);assert.equal(data.learning.claimed,true);
  const replay=await (await call({modelId:m.id,itemId,choice:it.c,clientAttemptId:'catalog:api:001'})).json();assert.equal(replay.correct,false);assert.equal(replay.learning.replayed,true);
  const row=await db.prepare('SELECT earned,mode,item_version FROM wisaa_attempts WHERE learner_id=? AND client_attempt_id=?').bind(lrn.id,'catalog:api:001').first();assert.equal(row.earned,0);assert.equal(row.mode,'practice');assert.ok(row.item_version.includes(':'));
  const queue=await learning.learningQueue(db,lrn,now+3000);assert.ok(queue.notebook.some(r=>r.sourceModelId===m.id));
  const tables=(await db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()).results.map(r=>r.name);assert.equal(tables.includes('wisaa_assessment_attempts'),false);
});
await test('LEARN-10','Catalog navigation restores focus to question headings, preserves same-question choice focus, and announces position',()=>{
  const fn=astParts(playSource).functions.get('render');assert.ok(fn);
  const focus=[];const heading={focus:()=>focus.push('heading')},choice={focus:()=>focus.push('choice'),disabled:false};
  let active={id:'',getAttribute:key=>key==='data-choice'?'1':null};
  const fakeRoot={classList:{toggle(){}},contains:n=>n===active,replaceChildren(){},append(){},querySelector:selector=>selector.includes('data-choice')?choice:heading};
  const ctx=vm.createContext({root:fakeRoot,document:{get activeElement(){return active;},getElementById:()=>null},presentMode:false,renderTopBar:()=>null,renderModeBar:()=>null,renderJumpGrid:()=>null,finished:false,model:{items:[{id:'a'},{id:'b'}]},cur:1,runId:'run',renderedQuestionKey:'run:0',renderPracticeTools:()=>null,resolveItemAudioSpec:()=>null,renderQuestion:()=>[],paintPresent(){},syncLearnerHelpDrawer(){},learningSyncNote:'',questionAnnouncer:{textContent:''},AR:String});
  vm.runInContext(fn,ctx);ctx.render();assert.equal(focus.at(-1),'heading');assert.match(ctx.questionAnnouncer.textContent,/2/);assert.equal(heading.tabIndex,-1);
  focus.length=0;ctx.render();assert.equal(focus.at(-1),'choice');
});
} finally { await mf.dispose(); }
const report={schema:'wisaa.learning-blueprint.v10',status:checks.every(c=>c.status==='pass')?'pass':'fail',checks,
  limits:['No browser geometry or screen-reader/device acceptance in this script.','Catalog simulation summaries remain local; server notebook stores question-by-question practice.','Independent review means the same question after a delay; no validated parallel-question mastery claim.','Source content review remains a human gate; no future exam prediction or model training claim.']};
await fs.writeFile(path.join(out,'checks.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({status:report.status,passed:checks.filter(c=>c.status==='pass').length,total:checks.length,output:path.join(out,'checks.json')}));
if(report.status!=='pass')process.exitCode=1;
