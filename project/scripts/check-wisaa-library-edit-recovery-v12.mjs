import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {parse} from 'acorn';
import {Miniflare} from 'miniflare';
import * as library from '../cloudflare/published81/wisaa/wisaa-library.mjs';
import * as bundles from '../cloudflare/published81/wisaa/collection-bundle.mjs';
import {WisaaError,jsonRes} from '../cloudflare/published81/wisaa/wisaa-http.mjs';

const root=path.resolve(import.meta.dirname,'..');
const output=path.resolve(process.argv[2]||path.join(root,'../evidence/implementation-v12/library-edit-recovery'));
await fs.mkdir(output,{recursive:true});
const checks=[];
async function check(name,fn){try{const facts=await fn();checks.push({name,passed:true,...(facts?{facts}:{})});}catch(error){checks.push({name,passed:false,error:String(error.stack||error)});}}
function visit(node,fn){if(!node||typeof node!=='object')return;fn(node);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(n=>visit(n,fn));else if(value&&typeof value==='object')visit(value,fn);}
const normalize=value=>JSON.parse(JSON.stringify(value));
const defer=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};
const owner={teacherId:'edit_owner',scopeId:'t:edit_owner',role:'teacher'},peer={teacherId:'edit_peer',scopeId:'t:edit_peer',role:'teacher'},now=Date.now();
const permission={licenseStatus:'original',sourceName:'مسودة أصلية لفحص الاسترداد',ownerName:'معلم اصطناعي',permissionScope:'copy_and_adapt',declarationAccepted:true};
const rawQuestions=[{id:'repair_short',type:'short',stem:'اكتب عدد أضلاع المثلث.',answerKey:'3',points:2},{id:'repair_tf',type:'tf',stem:'المربع له أربعة أضلاع.',options:['صواب','خطأ'],correctIndex:0,answerKey:'صواب',points:1}];
const canonical=rawQuestions.map(q=>({...q,type:q.type==='short'?'short_answer':'true_false'}));

// Execute the actual GET route body, including its real D1 read and authorization
// boundary, without importing or rebuilding the complete Worker entry point.
const apiSource=await fs.readFile(path.join(root,'cloudflare/published81/wisaa/wisaa-api.js'),'utf8');
const routeMarker="m = /^\\/api\\/wisaa\\/library\\/([A-Za-z0-9_]+)$/.exec(path);";
const routeStart=apiSource.indexOf(routeMarker),routeEnd=apiSource.indexOf("    if (m && method === 'PUT')",routeStart);
assert.ok(routeStart>0&&routeEnd>routeStart,'The exact library item GET route was found');
const routeCode='let m;\n'+apiSource.slice(routeStart,routeEnd);
const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
const executeGet=new AsyncFunction('library','RDB','auth','path','method','url','jsonRes','NOW',routeCode);
async function getRoute(db,id,{purpose='',actor=owner,authError=null}={}){
  const url=new URL('https://fixture.test/api/wisaa/library/'+id+(purpose?'?purpose='+purpose:''));
  return executeGet(library,()=>db,async()=>{if(authError)throw authError;return actor;},url.pathname,'GET',url,jsonRes,()=>now);
}
const requestResult=async work=>{try{const response=await work();return {ok:response.ok,status:response.status,data:await response.json()};}catch(error){return {ok:false,status:error.status||500,data:{error:error.code,messageAr:error.messageAr||error.message}};}};

const clientSource=await fs.readFile(path.join(root,'cloudflare/published81/wisaa/wisaa-client.js'),'utf8');
let editorBlock;
visit(parse(clientSource,{ecmaVersion:'latest'}),node=>{if(node.type==='BlockStatement'&&node.body?.some(n=>n.type==='FunctionDeclaration'&&n.id?.name==='setLibraryEditor'))editorBlock=node;});
assert.ok(editorBlock);
const functionNames=new Set(['libQuestionCount','renderLibraryComponents','setLibraryEditorPhase','libraryEditorIdentity','invalidateLibraryEditorIdentity','setLibraryEditor','readLibraryEditor','editLibraryItem']);
const declarations=new Set(['libEditing','libClone','libValue']);
const clientNodes=editorBlock.body.filter(node=>
  node.type==='FunctionDeclaration'&&functionNames.has(node.id?.name)||
  node.type==='VariableDeclaration'&&node.declarations.some(d=>declarations.has(d.id?.name))||
  node.type==='ExpressionStatement'&&(/^(?:\$\('lib-(?:create|new)-btn'\)|window\.addEventListener\('(?:wisaa:identity-cleared|storage)')/.test(clientSource.slice(node.start,node.end)))
);
const clientCode=clientNodes.map(n=>clientSource.slice(n.start,n.end)).join('\n');
function fixture(transport=async()=>({ok:false,status:503,data:{messageAr:'تعذّر الاتصال'}})){
  const nodes=new Map(),events={},calls=[];
  const get=id=>{if(!nodes.has(id))nodes.set(id,{id,value:'',checked:false,disabled:false,textContent:'',attrs:{},listeners:{},setAttribute(k,v){this.attrs[k]=v;},addEventListener(k,fn){this.listeners[k]=fn;},focus(){},scrollIntoView(){},querySelector(){return null;}});return nodes.get(id);};
  const context=vm.createContext({JSON,URL,Date,me:owner,scopeKey:'wisaa_scope',selectedSchool:()=>'',
    $:get,h:(tag,attrs,...children)=>({tag,...attrs,children,textContent:children.filter(x=>typeof x==='string').join('')}),
    show:(id,...children)=>{get(typeof id==='string'?id:id.id).children=children;},alertBox:(textContent,type)=>({textContent,type}),fail:r=>({textContent:r.data?.messageAr||'تعذر'}),
    window:{matchMedia:()=>({matches:true}),addEventListener:(name,fn)=>{events[name]=fn;}},
    api:async(url,options={})=>{calls.push({url,options});return transport(url,options);},loadLibrary:()=>{},
  });
  vm.runInContext(clientCode,context);
  context.setLibraryEditor();
  return {context,nodes,events,calls,get,read:expression=>vm.runInContext(expression,context),save:()=>get('lib-create-btn').listeners.click({currentTarget:get('lib-create-btn')}),fresh:()=>get('lib-new-btn').listeners.click()};
}
const item=(id,version=1)=>({id,version,title:'مورد '+id,kind:'form',payload:{questions:[canonical[0]],provenance:permission}});

const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("library edit regression")}}',compatibilityDate:'2026-05-22',cf:false,telemetry:{enabled:false},d1Databases:{DB:'library-edit-v12'},d1Persist:false,outboundService:async()=>new Response('blocked',{status:503})});
const db=await mf.getD1Database('DB');
const schema=await fs.readFile(path.join(root,'cloudflare/migrations/0013_wisaa_complete.sql'),'utf8');
for(const sql of schema.slice(schema.indexOf('CREATE TABLE IF NOT EXISTS wisaa_library_items'),schema.indexOf('CREATE TABLE IF NOT EXISTS wisaa_teacher_records')).split(';').map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();
for(const file of ['0017_wisaa_library_versions_shares.sql','0020_wisaa_collection_bundles.sql'])for(const sql of (await fs.readFile(path.join(root,'cloudflare/migrations',file),'utf8')).split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();
let invalid;
try{
await check('Invalid question types remain readable for explicit repair while default authoring rejects them',async()=>{
  invalid=await library.createLibraryItem(db,owner,{kind:'collection',title:'تجميعة تحتاج تصحيح النوع',provenance:permission,payload:{questions:rawQuestions}},now);
  assert.equal(invalid.version,1);
  await assert.rejects(()=>getRoute(db,invalid.id),e=>e.status===422&&e.code==='unsupported_library_question_type');
  const response=await getRoute(db,invalid.id,{purpose:'edit'}),data=await response.json();
  assert.equal(response.status,200);assert.equal(data.item.id,invalid.id);assert.equal(data.authoring,undefined);assert.deepEqual(data.item.payload.questions.map(q=>q.type),['short','tf']);
  await assert.rejects(()=>getRoute(db,invalid.id,{purpose:'other'}),e=>e.code==='unsupported_library_question_type');
});
await check('Raw edit purpose preserves authentication, tenant isolation and database errors',async()=>{
  await assert.rejects(()=>getRoute(db,invalid.id,{purpose:'edit',actor:peer}),e=>e.status===404&&e.code==='library_item_not_found');
  const authError=new WisaaError(401,'fixture_unauthorized','سجّل الدخول');
  await assert.rejects(()=>getRoute(db,invalid.id,{purpose:'edit',authError}),e=>e===authError);
  const databaseError=new Error('fixture database unavailable');
  await assert.rejects(()=>getRoute({prepare(){throw databaseError;}},invalid.id,{purpose:'edit'}),e=>e===databaseError);
});
await check('Wizard reports strict authoring failure before copying or replacing its current draft',async()=>{
  const source=await fs.readFile(path.join(root,'cloudflare/published81/wisaa/create-wizard.js'),'utf8');let node;
  visit(parse(source,{ecmaVersion:'latest'}),n=>{if(n.type==='FunctionDeclaration'&&n.id?.name==='openLibraryQueryImport')node=n;});
  assert.ok(node);const alerts=[],calls=[],draft={title:'المسودة المحفوظة',items:[{id:'untouched',stem:'تبقى هذه المسودة'}]};
  const context=vm.createContext({hasLibraryImportParam:true,qs:new URLSearchParams({library:invalid.id}),accountReady:Promise.resolve(),draftOwner:'same-owner',signedIn:true,S:draft,
    wizardLibraryRequest:async(url,method)=>{calls.push({url,method});const r=await requestResult(()=>getRoute(db,invalid.id));return {...r,message:r.data.messageAr};},
    uiAlert:async text=>alerts.push(text),h:()=>{throw new Error('No import dialog should be built for an invalid resource');}});
  vm.runInContext(source.slice(node.start,node.end),context);await context.openLibraryQueryImport();
  assert.equal(alerts.length,1);assert.match(alerts[0],/نوع سؤال غير مدعوم/);assert.equal(calls.length,1);assert.equal(calls[0].method,'GET');assert.equal(context.S,draft);assert.equal(context.S.title,'المسودة المحفوظة');
});
await check('Loading or failing another resource clears the old save target and blocks programmatic save',async()=>{
  const pending=defer(),f=fixture(()=>pending.promise);f.context.setLibraryEditor(item('old',3));
  const loading=f.context.editLibraryItem('broken');
  assert.equal(f.get('lib-title').value,'');assert.equal(f.read('libEditing'),null);assert.equal(f.get('lib-create-btn').disabled,true);assert.match(f.get('lib-create-btn').textContent,/تحميل/);
  assert.throws(()=>f.context.readLibraryEditor(),/انتظر اكتمال تحميل/);await f.save();assert.equal(f.calls.length,1);
  pending.resolve({ok:false,status:404,data:{messageAr:'المورد غير متاح'}});await loading;
  assert.equal(f.read('libEditorPhase'),'failed');assert.equal(f.get('lib-create-btn').disabled,true);assert.match(f.get('lib-create-btn').textContent,/تعذّر فتح/);
  await f.save();assert.equal(f.calls.length,1);assert.equal(f.read('libEditing'),null);
  f.fresh();assert.equal(f.get('lib-create-btn').disabled,false);assert.equal(f.read('libEditorPhase'),'ready');assert.equal(f.context.readLibraryEditor().expectedVersion,undefined);
});
await check('Late A response cannot replace B or alter its expected version',async()=>{
  const a=defer(),b=defer(),f=fixture(url=>url.includes('/A?')?a.promise:b.promise);
  const loadA=f.context.editLibraryItem('A'),loadB=f.context.editLibraryItem('B');
  b.resolve({ok:true,data:{item:item('B',7)}});await loadB;a.resolve({ok:true,data:{item:item('A',2)}});await loadA;
  assert.equal(f.read('libEditing.id'),'B');assert.equal(f.get('lib-title').value,'مورد B');assert.equal(f.context.readLibraryEditor().expectedVersion,7);assert.equal(f.get('lib-create-btn').disabled,false);
});
await check('New draft and identity departure invalidate pending reads without re-enabling stale save',async()=>{
  for(const event of ['new','wisaa:identity-cleared','storage']){
    const pending=defer(),f=fixture(()=>pending.promise),loading=f.context.editLibraryItem('A');
    if(event==='new')f.fresh();else f.events[event](event==='storage'?{key:'wisaa_scope'}:{});
    pending.resolve({ok:true,data:{item:item('A')}});await loading;
    assert.equal(f.read('libEditing'),null);assert.equal(f.get('lib-title').value,'');assert.equal(f.get('lib-create-btn').disabled,event!=='new');
  }
});
await check('Saving captures one target and refuses a resource switch until it finishes',async()=>{
  const pending=defer(),f=fixture(()=>pending.promise);f.context.setLibraryEditor(item('A',4));f.get('lib-change-reason').value='تصحيح مورد واحد';
  const saving=f.save();assert.equal(f.read('libEditorPhase'),'saving');await f.context.editLibraryItem('B');f.fresh();
  assert.equal(f.calls.length,1);assert.equal(f.calls[0].url,'/api/wisaa/library/A');assert.equal(f.calls[0].options.method,'PUT');assert.equal(f.calls[0].options.body.expectedVersion,4);
  pending.resolve({ok:true,data:{item:item('A',5)}});await saving;
  assert.equal(f.read('libEditing.id'),'A');assert.equal(f.context.readLibraryEditor().expectedVersion,5);assert.equal(f.get('lib-create-btn').disabled,false);
});
await check('Late save completion after account departure cannot restore content or enable saving',async()=>{
  const pending=defer(),f=fixture(()=>pending.promise);f.context.setLibraryEditor(item('A',4));const saving=f.save();
  f.events['wisaa:identity-cleared']({});pending.resolve({ok:true,data:{item:item('A',5)}});await saving;
  assert.equal(f.read('libEditing'),null);assert.equal(f.read('libEditorPhase'),'failed');assert.equal(f.get('lib-title').value,'');assert.equal(f.get('lib-create-btn').disabled,true);
});
await check('Actual editor opens raw invalid D1 draft, saves canonical repair, then creates a valid student bundle',async()=>{
  const prior=await library.createLibraryItem(db,owner,{kind:'form',title:'مورد سابق يجب ألا يتغير',provenance:permission,payload:{questions:[canonical[0]]}},now+1);
  const f=fixture(async(url,options)=>{
    const u=new URL(url,'https://fixture.test'),id=u.pathname.split('/').pop();
    if(options.method==='PUT')return {ok:true,data:{item:await library.updateLibraryItem(db,owner,id,options.body,now+2)}};
    return requestResult(()=>getRoute(db,id,{purpose:u.searchParams.get('purpose')||''}));
  });
  f.context.setLibraryEditor(prior);await f.context.editLibraryItem(invalid.id);
  assert.equal(f.read('libEditing.id'),invalid.id);assert.deepEqual(JSON.parse(f.get('lib-questions-json').value).map(q=>q.type),['short','tf']);
  f.get('lib-questions-json').value=JSON.stringify(canonical);f.get('lib-change-reason').value='تصحيح الأنواع إلى القيم المعتمدة';await f.save();
  assert.equal(f.calls.at(-1).url,'/api/wisaa/library/'+invalid.id);assert.equal(f.calls.at(-1).options.method,'PUT');
  const repaired=await library.getLibraryItem(db,owner,invalid.id);assert.equal(repaired.version,2);assert.deepEqual(repaired.payload.questions.map(q=>q.type),['short_answer','true_false']);
  assert.equal((await library.getLibraryItem(db,owner,prior.id)).version,1);
  const authored=await (await getRoute(db,invalid.id)).json();assert.equal(authored.authoring.questions.length,2);
  const bundle=await bundles.createCollectionBundle(db,owner,invalid.id,{expectedVersion:2,expiresInDays:1},now+3);
  const student=await bundles.getPublicCollectionBundle(db,bundle.path.split('/').pop(),{},now+4);
  assert.equal(bundle.resourceCount,1);assert.equal(student.questionCount,2);assert.equal(student.version,2);assert.equal(JSON.stringify(student).includes('answerKey'),false);
  return {savedVersion:2,canonicalTypes:repaired.payload.questions.map(q=>q.type),studentQuestions:student.questionCount,priorItemVersion:1};
});
}finally{await mf.dispose();}
const receipt={schema:'wisaa.library-edit-recovery.v12',checkedAt:new Date().toISOString(),evidence:'Actual GET route and editor functions with isolated D1, delayed API responses and DOM stubs. No Worker build, live browser or hosted auth claim.',passed:checks.filter(c=>c.passed).length,total:checks.length,checks};
await fs.writeFile(path.join(output,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');
for(const c of checks)console.log((c.passed?'PASS ':'FAIL ')+c.name+(c.error?'\n'+c.error:''));
console.log(JSON.stringify({passed:receipt.passed,total:receipt.total,output}));
if(receipt.passed!==receipt.total)process.exitCode=1;
