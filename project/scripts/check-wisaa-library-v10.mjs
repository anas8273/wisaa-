import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {parse} from 'acorn';
import {Miniflare} from 'miniflare';
import * as questionPlan from '../cloudflare/published81/wisaa/question-plan.mjs';
import * as library from '../cloudflare/published81/wisaa/wisaa-library.mjs';
import {previewAuthorizedReference} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
import {scanCommunity} from '../cloudflare/published81/wisaa/catalog-api.mjs';
import {extractDocxXmlEntries} from '../cloudflare/published81/wisaa/docx-export.mjs';
import {WisaaError} from '../cloudflare/published81/wisaa/wisaa-http.mjs';

const root=path.resolve(import.meta.dirname,'..');
const output=path.resolve(process.argv[2]||path.join(root,'../evidence/implementation-v10/library'));
await fs.mkdir(output,{recursive:true});
const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("local library verification")}}',compatibilityDate:'2026-05-22',cf:false,telemetry:{enabled:false},d1Databases:{DB:'wisaa-library-v10'},d1Persist:false,outboundService:async()=>new Response('blocked',{status:503})});
const db=await mf.getD1Database('DB');
const schema=await fs.readFile(path.join(root,'cloudflare/migrations/0013_wisaa_complete.sql'),'utf8');
const librarySchema=schema.slice(schema.indexOf('CREATE TABLE IF NOT EXISTS wisaa_library_items'),schema.indexOf('CREATE TABLE IF NOT EXISTS wisaa_teacher_records'));
for(const sql of librarySchema.split(';').map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();
const migration=await fs.readFile(path.join(root,'cloudflare/migrations/0017_wisaa_library_versions_shares.sql'),'utf8');
for(const sql of migration.split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();

const now=1798200000000;
const owner={teacherId:'fixture_owner',scopeId:'t:fixture_owner',role:'teacher'};
const peer={teacherId:'fixture_peer',scopeId:'t:fixture_peer',role:'teacher'};
const admin={teacherId:'fixture_admin',scopeId:'t:fixture_admin',role:'teacher',admin:true};
const permission={licenseStatus:'original',sourceName:'مادة اختبار اصطناعية',ownerName:'مؤلف اصطناعي للفحص',permissionScope:'copy_and_adapt',declarationAccepted:true};
const q1={id:'q1',type:'mcq',stem:'ما ناتج أربعة مضافًا إليها أربعة؟',options:['ستة','ثمانية','عشرة','اثنا عشر'],answerKey:'ثمانية',correctIndex:1,marks:3,skillId:'addition',sourceRef:{title:'أصلي اصطناعي'}};
const q2={id:'q2',type:'short_answer',stem:'اكتب عاصمة المملكة العربية السعودية.',answerKey:'الرياض',acceptedAnswers:['الرياض','مدينة الرياض'],points:2,answerLines:4};
const q3={id:'q3',type:'essay',stem:'فسر بخطوتين كيف تراجع صحة الحل.',points:4,rubric:[{name:'وضوح الطريقة',max:2},{name:'التحقق',max:2}],modelAnswer:'مراجعة العمليات ثم التعويض في المسألة.',answerLines:6};
const checks=[];
async function check(name,fn){try{const facts=await fn();checks.push({name,passed:true,...(facts?{facts}:{})});}catch(error){checks.push({name,passed:false,error:String(error.stack||error)});}}
const expectError=async(fn,code)=>assert.rejects(fn,error=>error.code===code);
let collection,copy,sourceA;
const wizardSource=await fs.readFile(path.join(root,'cloudflare/published81/wisaa/create-wizard.js'),'utf8');
const wizardBody=parse(wizardSource,{ecmaVersion:'latest',sourceType:'script'}).body[0].expression.callee.body.body;
const wizardFunctions=wizardBody.filter(node=>node.type==='FunctionDeclaration').map(node=>wizardSource.slice(node.start,node.end)).join('\n');
function wizardFixture(){
  const store=new Map();
  const ctx=vm.createContext({QUESTION_PLAN:questionPlan,crypto:globalThis.crypto,URL,Date,JSON,P:null,draftOwner:'fixture_owner:t:fixture_owner',libraryBackupOwner:'fixture_owner:t:fixture_owner',libraryBackupKey:'fixture_backup',tempLogo:'',tempImage:'',formsCache:{},nlUndoStack:[],swappedExcludeIds:[],inlineReplaceSlotIdx:-1,inlineReplaceReason:'',draftOperationSequence:0,signedIn:true,me:owner,accountReady:Promise.resolve(),location:{origin:'https://fixture.test'},sessionStorage:{setItem:(k,v)=>store.set(k,v),getItem:k=>store.get(k)||null},save:()=>{},rerender:()=>{},paintLibraryImportBackup:()=>{},saveUndoStack:()=>{}});
  vm.runInContext(wizardFunctions,ctx);
  for(const node of wizardBody.filter(n=>n.type==='VariableDeclaration'&&n.declarations.some(d=>['STAGES','SUBJECTS','portablePrintFont'].includes(d.id.name))))vm.runInContext(wizardSource.slice(node.start,node.end),ctx);
  vm.runInContext('save=function(){};rerender=function(){};paintLibraryImportBackup=function(){};saveUndoStack=function(){};S=fresh();S.storageOwner=draftOwner;',ctx);
  return {ctx,store};
}
try{
await check('Portable defaults do not replace saved explicit or legacy print choices',()=>{
  const {ctx}=wizardFixture();
  ctx.portablePrintFont='naskh';
  assert.equal(ctx.fresh().print.font,'naskh');
  assert.equal(ctx.restoredPrintSettings({font:'majalla',automaticFont:true}).font,'naskh');
  for(const saved of [{font:'majalla'}, {font:'majalla',automaticFont:false}, {font:'sans'}]) {
    const restored=ctx.restoredPrintSettings(saved);
    assert.equal(restored.font,saved.font);
    assert.equal(restored.automaticFont,false);
  }
});
await check('Marks normalize only inside questions; student data stays stripped',()=>{
  const {clean,strippedKeys}=library.sanitizeLibraryPayload({questions:[q1],marks:99,students:[{name:'fixture'}],payload:{responses:[{marks:8}]}});
  assert.equal(clean.questions[0].points,3);assert.equal(clean.questions[0].marks,undefined);assert.equal(clean.marks,undefined);assert.equal(clean.students,undefined);assert.equal(clean.payload.responses,undefined);assert.ok(strippedKeys.includes('marks'));
  assert.throws(()=>library.sanitizeLibraryPayload({questions:[{...q1,marks:-1}]}),e=>e.code==='invalid_question_weight');
});
await check('Three ordered resources keep mixed types, provenance, weights and editable print options',async()=>{
  const a=await library.createLibraryItem(db,owner,{kind:'form',title:'المورد الأول',provenance:permission,payload:{questions:[q1],examType:'final',print:{headerLayout:'yamal',scoreTableMode:'administrative'}}},now);
  const b=await library.createLibraryItem(db,owner,{kind:'form',title:'المورد الثاني',provenance:permission,payload:{questions:[q2]}},now+1);
  const c=await library.createLibraryItem(db,owner,{kind:'form',title:'المورد الثالث',provenance:permission,payload:{questions:[q3]}},now+2);
  sourceA=a;
  collection=await library.createLibraryItem(db,owner,{kind:'collection',title:'حقيبة المراجعة المتنوعة',provenance:permission,payload:{examType:'final',print:{headerLayout:'collection',scoreTableMode:'sections'},children:[c,a,b].map(it=>({title:it.title,sourceItemId:it.id,sourceVersion:it.version,payload:it.payload}))}},now+3);
  const qs=library.collectLibraryQuestions(collection.payload);
  assert.deepEqual(qs.map(q=>q.id),['q3','q1','q2']);assert.deepEqual(qs.map(q=>q.points),[4,3,2]);assert.deepEqual(qs[2].acceptedAnswers,q2.acceptedAnswers);
  assert.equal(collection.payload.children[1].payload.print.headerLayout,'yamal');
  assert.equal(collection.visibility,'private');assert.equal(collection.version,1);
  return {resources:3,questions:qs.length,types:qs.map(q=>q.type)};
});
await check('Unproven permission, empty collections and missing reviewer attestations cannot publish as reviewed',async()=>{
  const unknown=await library.createLibraryItem(db,owner,{kind:'form',title:'مسودة بلا إذن',payload:{questions:[q1]}},now+4);
  await expectError(()=>library.publishLibraryItem(db,owner,unknown.id,{visibility:'community'},now+5),'source_permission_missing');
  await expectError(()=>library.createLibraryShare(db,owner,unknown.id,{},now+5),'source_permission_missing');
  const empty=await library.createLibraryItem(db,owner,{kind:'collection',title:'تجميعة فارغة',provenance:permission,payload:{}},now+4);
  await expectError(()=>library.publishLibraryItem(db,owner,empty.id,{visibility:'community'},now+5),'library_has_no_questions');
  const pending=await library.publishLibraryItem(db,owner,collection.id,{visibility:'community'},now+6);assert.equal(pending.reviewStatus,'pending_review');
  await expectError(()=>library.publishLibraryItem(db,admin,collection.id,{visibility:'community'},now+7),'content_review_required');
  collection=await library.publishLibraryItem(db,admin,collection.id,{visibility:'community',review:{version:1,contentReviewed:true,answerKeysChecked:true,notes:'مراجعة اصطناعية للفحص'}},now+8);
  assert.equal(collection.payload.review.reviewerId,admin.teacherId);assert.equal(collection.payload.review.reviewedAt,now+8);
  assert.equal(library.checkLibraryRetrievalPermission(collection.payload,{reviewStatus:'published',version:1,now:now+9}).ok,true);
  assert.equal(library.checkLibraryRetrievalPermission({questions:[q1]},{reviewStatus:'published',version:1,now}).ok,false);
  for(const field of ['items','children']){
    const incomplete=await library.createLibraryItem(db,owner,{kind:'collection',title:'مورد فرعي بلا سند',provenance:permission,payload:{[field]:[{title:'فرع بلا مصدر',payload:{questions:[q2]}}]}},now+9);
    await expectError(()=>library.createLibraryShare(db,owner,incomplete.id,{},now+9),'source_permission_missing');
  }
});
await check('Independent copies preserve content and lineage without inheriting approval or changing the original',async()=>{
  copy=await library.copyLibraryItem(db,peer,collection.id,now+10);
  assert.equal(copy.sourceItemId,collection.id);assert.equal(copy.sourceVersion,1);assert.equal(copy.visibility,'private');assert.equal(copy.payload.review,undefined);
  assert.deepEqual(library.collectLibraryQuestions(copy.payload),library.collectLibraryQuestions(collection.payload));
  assert.equal((await library.getLibraryItem(db,owner,collection.id)).version,1);
  await expectError(()=>library.getLibraryItem(db,owner,copy.id),'library_item_not_found');
});
await check('Version updates require the opened revision; history and explicit restore preserve old content',async()=>{
  const edited=structuredClone(collection.payload);edited.children.reverse();edited.children[0].payload.questions[0].answerLines=7;
  collection=await library.updateLibraryItem(db,owner,collection.id,{payload:edited,expectedVersion:1,changeReason:'تعديل الترتيب ومساحة الإجابة'},now+11);
  assert.equal(collection.version,2);assert.equal(collection.reviewStatus,'pending_review');assert.equal(collection.payload.review,undefined);
  await expectError(()=>library.updateLibraryItem(db,owner,collection.id,{payload:edited,expectedVersion:1,changeReason:'تعديل متزامن قديم'},now+12),'library_version_conflict');
  await library.publishLibraryItem(db,admin,collection.id,{visibility:'community',review:{version:2,contentReviewed:true,answerKeysChecked:true}},now+13);
  assert.equal((await library.compareUpstreamUpdate(db,peer,copy.id)).hasUpdate,true);
  const history=await library.listLibraryVersions(db,owner,collection.id);assert.deepEqual(history.versions.map(v=>v.version),[2,1]);
  collection=await library.restoreLibraryVersion(db,owner,collection.id,{version:1,expectedVersion:2},now+14);
  assert.equal(collection.version,3);assert.deepEqual(library.collectLibraryQuestions(collection.payload).map(q=>q.id),['q3','q1','q2']);
  assert.deepEqual(library.collectLibraryQuestions((await library.getLibraryItem(db,peer,copy.id)).payload),library.collectLibraryQuestions(copy.payload));
});
await check('Concurrent saves accept one revision and reject the stale writer without overwriting history',async()=>{
  const current=await library.getLibraryItem(db,owner,sourceA.id);
  const results=await Promise.allSettled(['الأول','الثاني'].map((label,i)=>library.updateLibraryItem(db,owner,current.id,{title:'تعديل '+label,payload:current.payload,expectedVersion:1,changeReason:'تعديل متزامن '+label},now+20+i)));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.filter(r=>r.status==='rejected'&&r.reason.code==='library_version_conflict').length,1);
  const history=await library.listLibraryVersions(db,owner,current.id);assert.deepEqual(history.versions.map(v=>v.version),[2,1]);
});
await check('Teacher-copy links pin content version and expose metadata only before authenticated copy',async()=>{
  const item=await library.createLibraryItem(db,owner,{kind:'form',title:'نسخة مشاركة ثابتة',provenance:permission,payload:{questions:[q2],print:{headerLayout:'yamal_alt',scoreTableMode:'questions'}}},now+30);
  const share=await library.createLibraryShare(db,owner,item.id,{expiresInDays:1},now+31),token=new URL(share.path,'https://fixture.test').searchParams.get('libraryShare');
  const metadata=await library.inspectLibraryShare(db,token,now+32);assert.equal(metadata.questionCount,1);assert.equal(metadata.requiresTeacherLogin,true);assert.equal(metadata.itemVersion,1);assert.equal(JSON.stringify(metadata).includes('answerKey'),false);assert.equal(metadata.ownerId,undefined);
  const stored=await db.prepare('SELECT token_hash FROM wisaa_library_shares WHERE id=?').bind(share.id).first();assert.notEqual(stored.token_hash,token);assert.match(stored.token_hash,/^[a-f0-9]{64}$/);
  await library.updateLibraryItem(db,owner,item.id,{payload:{...item.payload,questions:[{...q2,answerLines:12}]},expectedVersion:1,changeReason:'زيادة مساحة الإجابة'},now+33);
  const clone=await library.copySharedLibraryItem(db,peer,token,now+34);assert.equal(clone.sourceVersion,1);assert.equal(clone.payload.questions[0].answerLines,4);assert.equal(clone.payload.print.headerLayout,'yamal_alt');
  await expectError(()=>library.copySharedLibraryItem(db,null,token,now+35),'login_required');
  await expectError(()=>library.revokeLibraryShare(db,peer,share.id,now+35),'share_not_found');
  await library.revokeLibraryShare(db,owner,share.id,now+36);
  await expectError(()=>library.copySharedLibraryItem(db,peer,token,now+37),'share_inactive');
  assert.equal((await library.getLibraryItem(db,peer,clone.id)).payload.questions[0].answerLines,4);
  const exp=await library.createLibraryShare(db,owner,item.id,{expiresInDays:1},now+40),et=new URL(exp.path,'https://fixture.test').searchParams.get('libraryShare');
  await expectError(()=>library.inspectLibraryShare(db,et,now+40+86400000),'share_inactive');
});
await check('Full Word export keeps every mixed item and separates the teacher key',async()=>{
  const student=await library.exportLibraryDocx(db,owner,collection.id),key=await library.exportLibraryDocx(db,owner,collection.id,{mode:'key'});
  assert.equal(student.questionCount,3);assert.equal(key.questionCount,3);
  const sx=extractDocxXmlEntries(student.bytes)['word/document.xml'],kx=extractDocxXmlEntries(key.bytes)['word/document.xml'];
  for(const q of [q1,q2,q3])assert.ok(sx.includes(q.stem),q.id);
  assert.equal(sx.includes(q3.modelAnswer),false);assert.ok(kx.includes('للـمعلم')||kx.includes('للمعلم')||kx.includes('نموذج الإجابة'));
  await fs.writeFile(path.join(output,'Wisaa-Collection-Mixed-Student.docx'),student.bytes);await fs.writeFile(path.join(output,'Wisaa-Collection-Mixed-Key.docx'),key.bytes);
});
await check('Community exam-type filter queries stored metadata instead of returning an empty list',async()=>{
  await library.publishLibraryItem(db,admin,collection.id,{visibility:'community',review:{version:3,contentReviewed:true,answerKeysChecked:true}},now+50);
  const helpers={requireDb:()=>db,WisaaError};
  const hit=await scanCommunity({},helpers,{examType:'final'}),miss=await scanCommunity({},helpers,{examType:'quiz'});
  assert.equal(hit.available,true);assert.ok(hit.rows.some(r=>r.id===collection.id));assert.equal(miss.rows.some(r=>r.id===collection.id),false);
});
await check('Preview allowlist rejects unknown licenses and cannot self-authorize retrieval',()=>{
  for(const licenseStatus of ['banana','public','leaked','unknown']){const r=previewAuthorizedReference({licenseStatus,rawText:'١. سؤال أول'});assert.equal(r.ok,false);assert.equal(r.excludedFromRetrieval,true);}
  const r=previewAuthorizedReference({licenseStatus:'authorized',authorizationVerified:true,readyForRetrieval:true,rawText:'١. سؤال أول\n۲. سؤال ثان'});
  assert.equal(r.ok,true);assert.equal(r.extractedItems.length,2);assert.equal(r.excludedFromRetrieval,true);assert.equal(r.authorizationVerified,false);
});
await check('Oversized, deeply nested or unsupported content is rejected, never truncated',async()=>{
  await expectError(()=>library.createLibraryItem(db,owner,{kind:'lesson',title:'طويل',payload:{description:'ع'.repeat(110000)}},now),'payload_too_large');
  let deep={};for(let i=0;i<18;i++)deep={children:[deep]};assert.throws(()=>library.sanitizeLibraryPayload(deep),e=>e.code==='library_structure_too_large');
  assert.throws(()=>library.collectLibraryQuestions({questions:[{type:'not_supported',stem:'سؤال غير معروف'}]}),e=>e.code==='unsupported_library_question_type');
});
await check('Authoring keeps all resource questions, unique editor IDs, original references and print settings',()=>{
  const item={...collection,payload:{...collection.payload,items:[{provenance:permission,questions:[q1]}]}};
  const draft=library.libraryAuthoringPayload(item);
  assert.equal(draft.questions.length,4);assert.equal(new Set(draft.questions.map(q=>q.id)).size,4);
  assert.deepEqual(draft.questions.find(q=>q.stem===q2.stem).acceptedAnswers,q2.acceptedAnswers);
  assert.equal(draft.print.headerLayout,'collection');assert.ok(draft.sources.length>=4);
});
await check('Wizard opens real mixed content with source records and a recoverable preceding draft',()=>{
  const {ctx,store}=wizardFixture();
  ctx.S.title='المسودة السابقة';ctx.S.items=[{...q1,points:3}];ctx.S.saved={shareCode:'prior'};
  const source={...collection,subject:'العلوم',grade:'p5'};
  ctx.applyLibraryAuthoring(source,library.libraryAuthoringPayload(source));
  assert.equal(ctx.S.items.length,3);assert.equal(ctx.S.items[1].options[1].text,'ثمانية');assert.equal(ctx.S.items[1].answerKey,'ثمانية');
  assert.equal(ctx.S.items[2].acceptedAnswers[1],'مدينة الرياض');assert.equal(ctx.S.items[0].rubric[0].max,2);
  assert.equal(ctx.S.print.headerLayout,'collection');assert.equal(ctx.S.print.total,9);assert.equal(ctx.S.grade,5);assert.equal(ctx.S.subject,'science');assert.equal(ctx.S.phase,2);assert.equal(ctx.S.saved,null);
  assert.equal(ctx.S.libraryProvenance.licenseStatus,'original');assert.ok(ctx.S.libraryResourceSources.length>=4);
  assert.equal(JSON.parse(store.get('fixture_backup')).draft.title,'المسودة السابقة');assert.equal(ctx.readLibraryImportBackup().draft.saved.shareCode,'prior');
  ctx.draftOwner='different-account';assert.equal(ctx.readLibraryImportBackup(),null);
});
await check('Wizard refuses replacement when backup storage fails and never treats preview metadata as content',()=>{
  const {ctx}=wizardFixture();ctx.S.title='تبقى المسودة';
  assert.throws(()=>ctx.applyLibraryAuthoring(collection,{questionCount:3}),/لا يحتوي أسئلة/);
  ctx.sessionStorage.setItem=()=>{throw new Error('quota');};
  assert.throws(()=>ctx.applyLibraryAuthoring(collection,library.libraryAuthoringPayload(collection)),/quota/);
  assert.equal(ctx.S.title,'تبقى المسودة');
});
await check('Wizard teacher links require explicit provenance and contain full payload; changed layouts invalidate the current link',async()=>{
  const {ctx}=wizardFixture();ctx.S.title='مشاركة اصطناعية';ctx.S.items=[{...q2}];ctx.S.print.total=2;ctx.requireQuestionReview=()=>true;
  const calls=[];ctx.wizardLibraryRequest=async(url,method,body)=>{calls.push({url,method,body});return url.endsWith('/share')?{ok:true,data:{share:{id:'share_fixture',path:'/wisaa/create?libraryShare='+'a'.repeat(43),itemVersion:1,expiresAt:Date.now()+86400000}}}:{ok:true,data:{item:{...collection,id:'share_item',ownerId:owner.teacherId,scopeId:owner.scopeId,version:1}}};};
  const denied=await ctx.createWizardTeacherShare({});assert.equal(denied.ok,false);assert.equal(calls.length,0);
  const shared=await ctx.createWizardTeacherShare(permission);assert.equal(shared.ok,true);assert.equal(calls[0].body.payload.questions[0].answerKey,q2.answerKey);assert.equal(calls[0].body.provenance.ownerName,permission.ownerName);assert.equal(calls[0].body.payload.print.headerLayout,'school');
  assert.match(ctx.currentColleagueShareUrl(),/libraryShare=/);ctx.S.print.headerLayout='yamal_alt';assert.equal(ctx.currentColleagueShareUrl(),'');
});
}finally{await mf.dispose();}
const result={suite:'wisaa-library-v10',date:'2026-12-25',evidence:'Current source functions with isolated Miniflare D1 plus actual wizard functions in a Node VM with storage/network stubs; no hosted migration, live accounts or browser acceptance.',passed:checks.filter(c=>c.passed).length,total:checks.length,checks};
await fs.writeFile(path.join(output,'receipt.json'),JSON.stringify(result,null,2)+'\n');
checks.forEach(c=>console.log((c.passed?'PASS ':'FAIL ')+c.name+(c.error?'\n'+c.error:'')));
console.log(JSON.stringify({passed:result.passed,total:result.total,output}));
if(result.passed!==result.total)process.exitCode=1;
