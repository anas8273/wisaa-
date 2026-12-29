// Node/VM regression for live authoring functions. Does not access real users.
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {webcrypto,createHash} from 'node:crypto';
import vm from 'node:vm';
import {strict as assert} from 'node:assert';
import {createCanvas,loadImage} from '@napi-rs/canvas';
import * as QUESTION_PLAN from '../cloudflare/published81/wisaa/question-plan.mjs';
import {createLibraryItem,getLibraryItem} from '../cloudflare/published81/wisaa/wisaa-library.mjs';
const src=readFileSync(new URL('../cloudflare/published81/wisaa/create-wizard.js',import.meta.url),'utf8');
const sub=(a,b)=>{const x=src.indexOf(a),y=src.indexOf(b,x+1);assert(x>=0&&y>x,a);return src.slice(x,y);};
const storage=new Map(),sessionStorage={setItem(k,v){storage.set(k,v)},getItem(k){return storage.get(k)||null}};
const ctx=vm.createContext({QUESTION_PLAN,ar:String,TextEncoder,crypto:webcrypto,URLSearchParams,sessionStorage,setTimeout,clearTimeout,AbortController,
  draftOperationSequence:0,UNDO_STORE:'undo',P:{keyIndexes:()=>[]},nlUndoStack:[],draftOwner:'teacher:scope',me:{teacherId:'teacher',scopeId:'scope'},tempLogo:'',
  deliveryTitle:()=>ctx.S.title,gradeLabel:()=>'خامس',subjectLabel:()=>'الرياضيات',includedItems:()=>ctx.S.items,poolPayload:q=>q,
  computeContentVersionId:()=>String(ctx.S.items[2].stem),onContentMutated(){ctx.draftOperationSequence++},rerender(){},captureDraftState:()=>ctx.draftOperationSequence,draftOperationCurrent:v=>v===ctx.draftOperationSequence,
  mixedBankDraftAR5:()=>false,curriculumCheckNeeded:()=>false,questionMediaIssues:()=>[],CHECKS:['reviewed']});
for(const [a,b] of [['function copyQuestionData(','var STORE ='],['function newDocumentId(','function documentModelId('],['function privatePayload(','function queuePrivateSave('],['function ensureOptionIdentity(','function distributeHalfStepPoints('],['function copyAuthoredQuestion(','function prepareAuthoredForms('],['function undoBelongsToCurrentDraft(','function parseSingleReplaceIndex('],['function commitSingleQuestionReplacement(','async function swapQuestionSlot('],['async function requestWord(','async function createDocxBody('],['function questionReviewCurrent(','function requireQuestionReview(']]) vm.runInContext(sub(a,b),ctx);
const rows=Array.from({length:5},(_,i)=>({id:'q'+(i+1),version:'1.0',type:'numeric',stem:i===2?'6 + 4':'سؤال رقم '+(i+1),answerKey:i===2?10:i+1,points:1}));
const original=structuredClone(rows);
ctx.S={documentId:ctx.newDocumentId(),items:rows,print:{total:5,forms:1,exclude:{}},title:'عنوان جديد',checks:{0:true},reviewContentVersion:'6 + 4'};
const tests=[];
async function probe(id,fn){try{const details=await fn();tests.push({id,ok:true,details});}catch(e){tests.push({id,ok:false,error:e.stack});}}
await probe('W01',async()=>{
  let done;
  ctx.api=()=>new Promise(resolve=>done=resolve);
  const request=ctx.requestWord('/api/wisaa/create/key.docx',{});
  ctx.pushUndoSnapshot({targetIndex:2});
  const prev=rows[2];
  ctx.commitSingleQuestionReplacement(2,prev,{...prev,stem:'15 + 25'},'تعديل',true);
  done({ok:true,blob:'OLD'});
  await assert.rejects(request,/لم يُنزّل الإصدار القديم/);
  ctx.S.reviewContentVersion='15 + 25';
  assert.equal(ctx.questionReviewCurrent(),false);
  assert.equal(ctx.S.items[2].answerKey,undefined);
  assert.throws(()=>ctx.privatePayload(),/مراجعة مفتاحه/);
  ctx.commitSingleQuestionReplacement(2,rows[2],{...rows[2],answerKey:40},'تعديل',false);
  assert.equal(ctx.S.items[2].answerKey,40);
  ctx.api=async()=>({ok:true,blob:'CURRENT'});
  assert.equal((await ctx.requestWord('/api/wisaa/create/key.docx',{})).blob,'CURRENT');
  return {staleDownload:'blocked',correctedKey:40};
});
await probe('W06',async()=>{
  assert.deepEqual(ctx.S.items.filter((_,i)=>i!==2),original.filter((_,i)=>i!==2));
  assert.equal(ctx.performUndo(),true);
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.S.items)),original);
  assert.equal(ctx.S.title,'عنوان جديد');
  return {undo:'slot 3 restored',preserved:4};
});
await probe('W02',async()=>{
 const a='مُحَمَّد',b='مُحَمَّد';
 assert.notEqual(a,b);assert.equal(a.normalize('NFC'),b.normalize('NFC'));assert.equal(ctx.normStemForDup(a),ctx.normStemForDup(b));
 return {a,b,equivalent:true};
});
await probe('W03/fallback',async()=>{
 ctx.crypto={getRandomValues:webcrypto.getRandomValues.bind(webcrypto)};
 assert.match(ctx.newDocumentId(),/^exam_[a-f0-9]{32}$/);
 ctx.S.documentId='exam_legacy';
 const b=ctx.privatePayload();
 assert.equal(ctx.S.documentId,'exam_legacy');assert.equal(b.draftId,ctx.privatePayload().draftId);assert.match(b.draftId,/^exam_[a-f0-9]{32}$/);
 return {private:b.visibility,oldIdentityKept:true};
});
// SQLite-backed statement adapter for the actual library service. The first
// connection is closed before any recovery checks. No server or test account.
function localStore(sqlite){
 return {prepare(sql){
   const stmt=sqlite.prepare(sql);
   let args=[];
   return {
     bind(...v){args=v;return this},
     run(){return {meta:stmt.run(...args)}},
     first(){return stmt.get(...args)??null},
     all(){return {results:stmt.all(...args)}}
   };
 },batch(stmts){
   sqlite.exec('BEGIN');
   try{const out=stmts.map(s=>s.run());sqlite.exec('COMMIT');return out}
   catch(e){sqlite.exec('ROLLBACK');throw e}
 }};
}
await probe('W05',async()=>{
 const hash=b=>createHash('sha256').update(b).digest('hex');
 const hashes=[];
 async function jpeg(i){
   const c=createCanvas(260,200);const brush=c.getContext('2d');brush.fillStyle='#123456';brush.fillRect(10+i*10,20,120,100);
   const raw=c.toBuffer('image/jpeg');
   const padding=82000-raw.length;
   const extras=[50000,padding-50000].map(n=>{const x=Buffer.alloc(n,32);x[0]=255;x[1]=254;x.writeUInt16BE(n-2,2);return x;});
   const data=Buffer.concat([raw.subarray(0,2),...extras,raw.subarray(2)]);
   assert.equal(data.length,82000);assert.equal((await loadImage(data)).width,260);
   return data;
 }
 const media=[];
 for(let i=0;i<15;i++){
   const data=await jpeg(i);
   media.push({type:'image',src:'data:image/jpeg;base64,'+data.toString('base64'),alt:'شكل'+(i+1)});
   if(i<5){hashes.push(hash(data));ctx.S.items[i].media=media[i];}
 }
 assert.equal(new Set(media.map(m=>m.src)).size,15);
 const before=JSON.stringify(ctx.S),base=ctx.S,ui={TextEncoder};
 vm.runInNewContext(readFileSync(new URL('../cloudflare/published81/wisaa/visual-assets/wisaa-import-ui.js',import.meta.url),'utf8'),ui);
 const dir=mkdtempSync(join(tmpdir(),'wisaa-w05-'));
 const path=join(dir,'library.sqlite');
 let sqlite;
 try{
   let body;const rejections=[];
   for(const loaded of [false,true]){
     ctx.window=loaded?ui:{};
     ctx.S=base;
     const current=JSON.parse(JSON.stringify(ctx.privatePayload()));
     assert.equal(JSON.stringify(ctx.S),before);
     if(body)assert.deepEqual(current,body);else body=current;
     assert.equal(current.visibility,'private');
     for(const oversized of ['text','images']){
       ctx.S=structuredClone(base);
       if(oversized==='text')ctx.S.items[0].stem='ع'.repeat(110000);
       else ctx.S.items=media.map((m,i)=>({...base.items[0],id:'sample'+i,media:m}));
       const frozen=JSON.stringify(ctx.S);
       assert.throws(()=>ctx.privatePayload(),e=>{
         rejections.push({loaded,oversized,message:e.message});
         return typeof e.message==='string'&&e.message.length>0;
       });
       assert.equal(JSON.stringify(ctx.S),frozen);
     }
   }
   ctx.S=base;
   const budget=ui.WisaaImportUI.checkLibraryBudget(body.payload);
   assert.equal(budget.ok,true);assert.equal(budget.mediaCount,5);
   assert.ok(budget.totalBytes>200000&&budget.nonMediaBytes<200000);
   sqlite=new DatabaseSync(path);
   const schema=readFileSync(new URL('../cloudflare/published81/wisaa/wisaa-schema-v2.sql',import.meta.url),'utf8');
   sqlite.exec(schema.slice(schema.indexOf('CREATE TABLE IF NOT EXISTS wisaa_library_items'),schema.indexOf('CREATE TABLE IF NOT EXISTS wisaa_teacher_records')));
   sqlite.exec(readFileSync(new URL('../cloudflare/migrations/0017_wisaa_library_versions_shares.sql',import.meta.url),'utf8'));
   const actor={...ctx.me,role:'teacher',schoolId:'school_1'};
   const saved=await createLibraryItem(localStore(sqlite),actor,body);
   sqlite.close();sqlite=null;
   sqlite=new DatabaseSync(path);
   const db=localStore(sqlite),reopened=await getLibraryItem(db,actor,saved.id);
   const rowBytes=sqlite.prepare('SELECT length(CAST(payload_json AS BLOB)) AS n FROM wisaa_library_items WHERE id=?').get(saved.id).n;
   assert.ok(rowBytes<=200000);
   assert.equal(reopened.visibility,'private');
   assert.equal(reopened.payload.questions.length,5);
   for(let i=0;i<5;i++){
     const q=reopened.payload.questions[i];
     assert.equal(q.id,base.items[i].id);assert.equal(q.media.src,media[i].src);
     const data=Buffer.from(q.media.src.split(',')[1],'base64');
     assert.equal(data.length,82000);assert.equal(hash(data),hashes[i]);
     assert.equal((await loadImage(data)).width,260);
   }
   assert.equal((await createLibraryItem(db,actor,body)).replayed,true);
   for(const other of [{...actor,teacherId:'someone_else'},{...actor,scopeId:'other_school'}]){
     await assert.rejects(()=>getLibraryItem(db,other,saved.id),e=>[403,404].includes(e.status));
   }
   await assert.rejects(()=>createLibraryItem(db,actor,{kind:'lesson',title:'نص مفرط',payload:{text:'ع'.repeat(110000)}}),e=>e.code==='payload_too_large');
   assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM wisaa_library_items').get().n,1);
   assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM wisaa_library_media').get().n,5);
   assert.equal(JSON.stringify(ctx.S),before);
   assert.equal(rejections.length,4);
   for(const {loaded,oversized,message} of rejections){
     assert.match(message,oversized==='text'?/٢٠٠/:/الحجم الإجمالي/,(loaded?'UI':'Cold')+' must explain '+oversized+' rejection: '+message);
   }
   return {decoded:5,fileBytes:82000,hashes,rowBytes,localBytes:Buffer.byteLength(before),privateSave:'reopened on fresh SQLite connection',lossBytes:0,deniedOtherActors:2,guardModes:['cold','UI'],blocked:['oversized text','oversized media'],replayedWithoutDuplication:true};
 }finally{
   ctx.S=base;delete ctx.window;
   sqlite?.close();rmSync(dir,{recursive:true,force:true});
 }
});
await probe('W04',async()=>{
 const guest={storageOwner:'guest:unique',v:1,items:[original[0]],print:{},title:'ضيف'};
 const account={...ctx.S,storageOwner:ctx.draftOwner,title:'حساب المعلم',items:[original[1]]};
 const key='guest';sessionStorage.setItem(key,JSON.stringify(guest));
 Object.assign(ctx,{S:account,guestDraftOffer:{key,draft:guest},signedIn:true,STORE:'account',stage:{appendChild(){}},fresh:()=>({}),nQuestions:String,readLibraryImportBackup:()=>null,writeLibraryImportBackup(){sessionStorage.setItem('prior',JSON.stringify(ctx.S));},restoredPrintSettings:p=>p,paintLibraryImportBackup(){},uiAlert:msg=>{throw Error(msg);},h(tag,attr){if(tag==='button'&&attr.class.includes('--main'))ctx.activate=attr.onclick;return {};}});
 vm.runInContext(sub('if (guestDraftOffer && signedIn === true) {','if(!science34&&msDevices28&&msModule28'),ctx);
 ctx.activate();
 assert.equal(JSON.parse(sessionStorage.getItem('prior')).title,'حساب المعلم');
 assert.equal(JSON.parse(sessionStorage.getItem('account')).title,'ضيف');
 assert.equal(sessionStorage.getItem(key),JSON.stringify(guest));
 return {previous:true,guest:true,versionCopied:true};
});
console.log(JSON.stringify({tests,failed:tests.filter(r=>!r.ok).length},null,2));
if(tests.some(r=>!r.ok))process.exitCode=1;
