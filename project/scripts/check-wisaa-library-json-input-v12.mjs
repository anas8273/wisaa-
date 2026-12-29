import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {parse} from 'acorn';
import {Miniflare} from 'miniflare';
import * as library from '../cloudflare/published81/wisaa/wisaa-library.mjs';
import {copyQuestionRecord,distributeQuestionPoints} from '../cloudflare/published81/wisaa/question-plan.mjs';
import {gradeResponse} from '../cloudflare/published81/wisaa/grading-engine.mjs';
import {validateQuestionRecord} from '../cloudflare/published81/wisaa/content-engine.mjs';
import {evaluateAssessmentReadiness} from '../cloudflare/published81/wisaa/wisaa-question-validator.mjs';
import {QUESTION_TYPE_SAMPLES} from '../cloudflare/published81/wisaa/question-samples.mjs';

const root=path.resolve(import.meta.dirname,'..');
const output=path.resolve(process.argv[2]||path.join(root,'../evidence/implementation-v12/library-json-input'));
await fs.mkdir(output,{recursive:true});
const source=await fs.readFile(path.join(root,'cloudflare/published81/wisaa/wisaa-client.js'),'utf8');
const pages=await fs.readFile(path.join(root,'cloudflare/published81/wisaa/wisaa-pages.mjs'),'utf8');
const clone=value=>JSON.parse(JSON.stringify(value));
const checks=[];
async function check(name,work){try{const facts=await work();checks.push({name,passed:true,...(facts?{facts}:{})});}catch(error){checks.push({name,passed:false,error:String(error.stack||error)});}}
function visit(node,fn){if(!node||typeof node!=='object')return;fn(node);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(n=>visit(n,fn));else if(value&&typeof value==='object')visit(value,fn);}
let editorBlock;
visit(parse(source,{ecmaVersion:'latest'}),node=>{if(node.type==='BlockStatement'&&node.body?.some(n=>n.type==='FunctionDeclaration'&&n.id?.name==='setLibraryEditor'))editorBlock=node;});
assert.ok(editorBlock);
const functions=new Set(['libQuestionCount','renderLibraryComponents','setLibraryEditorPhase','libraryEditorIdentity','invalidateLibraryEditorIdentity','setLibraryEditor','readLibraryEditor','editLibraryItem']);
const variables=new Set(['libEditing','libClone','libValue']);
const code=editorBlock.body.filter(node=>node.type==='FunctionDeclaration'&&functions.has(node.id?.name)||node.type==='VariableDeclaration'&&node.declarations.some(d=>variables.has(d.id?.name))||node.type==='ExpressionStatement'&&/^(?:\$\('lib-(?:create|new)-btn'\)|window\.addEventListener\('(?:wisaa:identity-cleared|storage)')/.test(source.slice(node.start,node.end))).map(node=>source.slice(node.start,node.end)).join('\n');
const owner={teacherId:'json_owner',scopeId:'t:json_owner',role:'teacher'};
const permission={licenseStatus:'original',sourceName:'عينات اصطناعية لفحص إدخال JSON',ownerName:'مؤلف اصطناعي',permissionScope:'copy_and_adapt',declarationAccepted:true};
let now=Date.now();
const canonical={id:'json_short',type:'short_answer',stem:'اكتب عدد أضلاع المثلث.',answerKey:'3',points:2};
function fixture(transport=async()=>({ok:false,data:{messageAr:'لم تُحدد جهة حفظ'}})){
  const nodes=new Map(),calls=[],focus=[];
  const get=id=>{if(!nodes.has(id))nodes.set(id,{id,value:'',checked:false,disabled:false,textContent:'',attrs:{},listeners:{},setAttribute(k,v){this.attrs[k]=v;},addEventListener(k,fn){this.listeners[k]=fn;},focus(){focus.push(id);},scrollIntoView(){},querySelector(){return null;}});return nodes.get(id);};
  const context=vm.createContext({JSON,URL,Date,me:owner,scopeKey:'wisaa_scope',selectedSchool:()=>'',
    $:get,h:(tag,attrs,...children)=>({tag,...attrs,children,textContent:children.filter(x=>typeof x==='string').join('')}),
    show:(id,...children)=>{get(typeof id==='string'?id:id.id).children=children;},alertBox:(textContent,type)=>({textContent,type}),fail:r=>({textContent:r.data?.messageAr||'تعذّر'}),
    window:{matchMedia:()=>({matches:true}),addEventListener(){}},loadLibrary:()=>{},
    api:async(url,options={})=>{calls.push({url,options:clone(options)});return transport(url,options);},
  });
  vm.runInContext(code,context);context.setLibraryEditor();
  get('lib-title').value='مسودة إدخال متقدم';get('lib-license').value='original';get('lib-source-name').value=permission.sourceName;get('lib-source-owner').value=permission.ownerName;get('lib-permission-declaration').checked=true;
  return {context,nodes,calls,focus,get,read:expression=>vm.runInContext(expression,context),save:()=>get('lib-create-btn').listeners.click({currentTarget:get('lib-create-btn')}),
    messages:()=>get('lib-editor-message').children?.map(node=>node.textContent||'').join(' ')||''};
}
const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("JSON input fixture")}}',compatibilityDate:'2026-05-22',cf:false,telemetry:{enabled:false},d1Databases:{DB:'wisaa-json-input-v12'},d1Persist:false,outboundService:async()=>new Response('blocked',{status:503})});
const db=await mf.getD1Database('DB');
const schema=await fs.readFile(path.join(root,'cloudflare/migrations/0013_wisaa_complete.sql'),'utf8');
for(const sql of schema.slice(schema.indexOf('CREATE TABLE IF NOT EXISTS wisaa_library_items'),schema.indexOf('CREATE TABLE IF NOT EXISTS wisaa_teacher_records')).split(';').map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();
for(const sql of (await fs.readFile(path.join(root,'cloudflare/migrations/0017_wisaa_library_versions_shares.sql'),'utf8')).split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();
async function transport(url,options={}){
  const u=new URL(url,'https://fixture.test');
  if(options.method==='POST')return {ok:true,data:{item:await library.createLibraryItem(db,owner,options.body,++now)}};
  const id=u.pathname.split('/').pop();
  if(options.method==='PUT')return {ok:true,data:{item:await library.updateLibraryItem(db,owner,id,options.body,++now)}};
  assert.equal(u.searchParams.get('purpose'),'edit');
  return {ok:true,data:{item:await library.getLibraryItem(db,owner,id)}};
}
async function assertBlocked(raw,patterns,{item=null}={}){
  const f=fixture(transport);if(item)f.context.setLibraryEditor(item);
  f.get('lib-title').value='عنوان محفوظ أثناء التصحيح';f.get('lib-desc').value='وصف لا ينبغي مسحه';f.get('lib-change-reason').value='تصحيح البنية';
  f.get('lib-questions-json').value=typeof raw==='string'?raw:JSON.stringify(raw,null,2);
  const before={text:f.get('lib-questions-json').value,title:f.get('lib-title').value,description:f.get('lib-desc').value,identity:f.read('libEditing'),phase:f.read('libEditorPhase')};
  await f.save();assert.equal(f.calls.length,0,'Invalid direct JSON must not issue a save request');
  for(const pattern of patterns)assert.match(f.messages(),pattern);
  assert.equal(f.get('lib-questions-json').value,before.text);assert.equal(f.get('lib-title').value,before.title);assert.equal(f.get('lib-desc').value,before.description);
  assert.equal(f.read('libEditing'),before.identity);assert.equal(f.read('libEditorPhase'),before.phase);assert.equal(f.get('lib-create-btn').disabled,false);
  assert.equal(f.get('lib-questions-json').attrs['aria-invalid'],'true');assert.equal(f.focus.at(-1),'lib-questions-json');
  return f;
}
try{
await check('The displayed example passes current validation and actual editor save into isolated D1',async()=>{
  const example=pages.match(/<textarea id="lib-json-example"[^>]*>([\s\S]*?)<\/textarea>/)?.[1];assert.ok(example);
  const questions=JSON.parse(example);assert.equal(questions.length,2);questions.forEach(q=>assert.equal(validateQuestionRecord(q).valid,true));
  const f=fixture(transport);f.get('lib-questions-json').value=example;
  const body=f.context.readLibraryEditor();assert.deepEqual(clone(body.payload.questions),questions);assert.equal(f.get('lib-questions-json').value,example);
  await f.save();assert.equal(f.calls.length,1);assert.equal(f.calls[0].options.method,'POST');
  const saved=await library.getLibraryItem(db,owner,f.read('libEditing.id'));assert.deepEqual(saved.payload.questions,questions);assert.equal(saved.version,1);
  assert.equal(f.get('lib-questions-json').attrs['aria-invalid'],'false');
  return {savedQuestions:questions.length,version:saved.version};
});
await check('All eight dedicated question types keep their keys, scores, identities and rubrics through editor save',async()=>{
  const types=['mcq','true_false','fill_blank','short_answer','numeric','matching','essay','reading_comprehension'];
  const questions=types.map(type=>copyQuestionRecord(QUESTION_TYPE_SAMPLES.find(q=>q.type===type)));
  questions.forEach(q=>assert.equal(validateQuestionRecord(q).valid,true,JSON.stringify(q)));
  const f=fixture(transport);f.get('lib-questions-json').value=JSON.stringify(questions);
  assert.deepEqual(clone(f.context.readLibraryEditor().payload.questions),questions);await f.save();assert.equal(f.calls.length,1);
  const saved=await library.getLibraryItem(db,owner,f.read('libEditing.id'));assert.deepEqual(saved.payload.questions,questions);
  assert.deepEqual(library.collectLibraryQuestions(saved.payload).map(q=>q.type),types);
  return {types,storedQuestions:saved.payload.questions.length};
});
await check('text/key fixture is stopped before transport; explicit two-step correction saves the same draft',async()=>{
  const invalid=[canonical,{id:'json_bad',type:'short_answer',text:'اكتب عدد أضلاع المربع.',key:'4',points:1}];
  const f=await assertBlocked(invalid,[/السؤال 2/,/«text»/,/stem/]);
  invalid[1].stem=invalid[1].text;delete invalid[1].text;f.get('lib-questions-json').value=JSON.stringify(invalid,null,2);
  await f.save();assert.equal(f.calls.length,0);assert.match(f.messages(),/«key»/);assert.match(f.messages(),/answerKey/);
  invalid[1].answerKey=invalid[1].key;delete invalid[1].key;f.get('lib-questions-json').value=JSON.stringify(invalid,null,2);
  await f.save();assert.equal(f.calls.length,1);const saved=await library.getLibraryItem(db,owner,f.read('libEditing.id'));
  assert.deepEqual(saved.payload.questions,invalid);assert.equal(saved.title,'عنوان محفوظ أثناء التصحيح');assert.equal(saved.payload.description,'وصف لا ينبغي مسحه');
  assert.equal(f.get('lib-questions-json').attrs['aria-invalid'],'false');
});
await check('Conflicting alias fields are not silently ignored when canonical fields also exist',async()=>{
  await assertBlocked([{...canonical,text:'نص آخر لا يجوز إسقاطه بصمت'}],[/السؤال 1/,/«text»/]);
  await assertBlocked([{...canonical,key:'9'}],[/السؤال 1/,/«key»/]);
  await assertBlocked([{id:'essay_bad',type:'essay',stem:'فسر طريقتك.',answerKey:null,points:1,rubric:[{criterion:'المعيار الصحيح',label:'معيار مختلف',max:1}]}],[/السؤال 1/,/rubric\[0\]\.label/,/criterion/]);
});
await check('rubric.label names the exact main question and reading child without changing either draft',async()=>{
  const essay={id:'essay_bad',type:'essay',stem:'فسر طريقتك.',answerKey:null,points:1,rubric:[{label:'توضيح الحل',max:1}]};
  await assertBlocked([canonical,essay],[/السؤال 2/,/rubric\[0\]\.label/]);
  const reading={id:'reading_bad',type:'reading_comprehension',stem:'اقرأ ثم أجب.',passage:'نص اصطناعي للتدريب.',answerKey:{child_1:'3',essay_bad:''},points:3,subQuestions:[{...canonical,id:'child_1'},essay]};
  await assertBlocked([reading],[/السؤال 1 \/ الفقرة 2/,/rubric\[0\]\.label/]);
  await assertBlocked([{...reading,subQuestions:[{...canonical,text:'نص بديل غير معتمد'}]}],[/السؤال 1 \/ الفقرة 1/,/«text»/]);
});
await check('Malformed JSON and wrong list, question, key, rubric and child shapes preserve raw input',async()=>{
  const cases=[['[{"stem":',[/JSON/]],['{"questions":[]}',[/questions/]],[[null],[/السؤال 1/,/question/]],[[{...canonical,answerKey:null}],[/answerKey/]],[[{...canonical,subQuestions:{}}],[/subQuestions/]],[[{...canonical,rubric:{criterion:'غير قائمة',max:1}}],[/«rubric»/]],[[{...canonical,rubric:['   ']}],[/rubric\[0\]/]],[[{...canonical,rubric:[{criterion:'معيار',max:0}]}],[/rubric\[0\]\.max/]]];
  for(const [input,patterns]of cases)await assertBlocked(input,patterns);
  return {blockedCases:cases.length};
});
await check('Supported rubric names and Arabic numeric weights are retained verbatim, with manual draft support',async()=>{
  const questions=['criterion','name','title','descriptor'].map((field,index)=>({id:'rub_'+index,type:'essay',stem:'اشرح طريقة التحقق.',answerKey:null,points:1,rubric:[{[field]:'وضوح الشرح',max:'١'}]}));
  questions.push({id:'manual_draft',type:'essay',stem:'ناقش حل المسألة.',points:1});
  const f=fixture(transport);f.get('lib-questions-json').value=JSON.stringify(questions);await f.save();assert.equal(f.calls.length,1);
  const saved=await library.getLibraryItem(db,owner,f.read('libEditing.id'));assert.deepEqual(saved.payload.questions,questions);
});
await check('Existing max and points rubric weights survive title-only editing without adding or renaming fields',async()=>{
  const rubrics=[{criterion:'وزن points',points:2},{criterion:'أولوية max',max:2,points:99},{criterion:'بديل points عند null',max:null,points:2}];
  const questions=rubrics.map((row,index)=>({id:'legacy_weight_'+index,type:'essay',stem:'اشرح طريقة الحل.',answerKey:null,points:2,rubric:[row]}));
  questions.forEach(q=>assert.equal(validateQuestionRecord(q).valid,true));
  const original=await library.createLibraryItem(db,owner,{title:'سلالم قديمة صالحة',kind:'form',payload:{questions}},++now);
  const f=fixture(transport);await f.context.editLibraryItem(original.id);const before=f.get('lib-questions-json').value;
  f.get('lib-title').value='العنوان بعد التصحيح';f.get('lib-change-reason').value='تعديل العنوان فقط';const body=f.context.readLibraryEditor();
  assert.deepEqual(clone(body.payload.questions),questions);assert.equal(f.get('lib-questions-json').value,before);assert.equal(body.expectedVersion,1);
  await f.save();assert.equal(f.calls.length,2);assert.equal(f.calls[1].options.method,'PUT');assert.equal(f.calls[1].options.body.expectedVersion,1);
  const saved=await library.getLibraryItem(db,owner,original.id);assert.equal(saved.version,2);assert.equal(saved.title,'العنوان بعد التصحيح');assert.deepEqual(saved.payload.questions,questions);
  assert.deepEqual(library.collectLibraryQuestions(saved.payload).map(q=>q.rubric),questions.map(q=>q.rubric));
  assert.equal(Object.hasOwn(saved.payload.questions[0].rubric[0],'max'),false);assert.equal(saved.payload.questions[1].rubric[0].max,2);assert.equal(saved.payload.questions[1].rubric[0].points,99);
  for(const q of questions) {
    assert.equal(validateQuestionRecord(q).normalized.rubric[0].max,2);
    assert.equal(gradeResponse(q,'محاولة').rubricMax,2);
    assert.equal(distributeQuestionPoints([q],5)[0].rubric[0].max,5);
    assert.equal(evaluateAssessmentReadiness([q],{teacherApproved:true}).exportReady,true);
  }
  const key=await library.exportLibraryDocx(db,owner,original.id,{mode:'key'});
  assert.equal(key.questionCount,3);assert.ok(key.bytes.length>1000);
  assert.deepEqual((await library.getLibraryItem(db,owner,original.id)).payload.questions,questions);
  return {variants:rubrics.length,version:saved.version,renamedFields:0};
});
await check('Invalid higher-priority rubric weights cannot be hidden by valid lower-priority values',async()=>{
  for(const max of [0,-1,'','غير رقمي',false])await assertBlocked([{id:'bad_priority',type:'essay',stem:'اشرح طريقة الحل.',answerKey:null,points:2,rubric:[{criterion:'وضوح الشرح',max,points:2}]}],[/rubric\[0\]\.max/]);
  await assertBlocked([{id:'bad_points_priority',type:'essay',stem:'اشرح طريقة الحل.',answerKey:null,points:2,rubric:[{criterion:'وضوح الشرح',max:null,points:0}]}],[/rubric\[0\]\.points/]);
  return {blockedPriorityCases:6};
});
await check('Legacy text-only and mixed rubrics stay editable without invented criterion names or marks',async()=>{
  const questions=[{id:'text_rubric',type:'essay',stem:'اشرح طريقة الحل.',answerKey:null,points:2,rubric:['  وضوح الشرح  ']},
    {id:'mixed_rubric',type:'essay',stem:'اشرح طريقة التحقق.',answerKey:null,points:2,rubric:['سلامة الخطوات',{criterion:'صحة الناتج',max:1}]}];
  questions.forEach(q=>assert.equal(validateQuestionRecord(q).valid,true));
  const original=await library.createLibraryItem(db,owner,{title:'معايير نصية سابقة',kind:'form',payload:{questions}},++now);
  const f=fixture(transport);await f.context.editLibraryItem(original.id);const before=f.get('lib-questions-json').value;
  f.get('lib-title').value='تحديث العنوان مع بقاء المعايير النصية';f.get('lib-change-reason').value='تعديل العنوان فقط';const body=f.context.readLibraryEditor();
  assert.deepEqual(clone(body.payload.questions),questions);assert.equal(f.get('lib-questions-json').value,before);await f.save();
  assert.equal(f.calls.length,2);assert.equal(f.calls[1].options.body.expectedVersion,1);
  const saved=await library.getLibraryItem(db,owner,original.id);assert.equal(saved.version,2);assert.deepEqual(saved.payload.questions,questions);
  assert.deepEqual(library.collectLibraryQuestions(saved.payload).map(q=>q.rubric),questions.map(q=>q.rubric));
  for(const q of questions){
    const draft=validateQuestionRecord(q);
    assert.ok(draft.warnings.includes('manual_type_without_rubric'));
    assert.deepEqual(draft.normalized.rubric,q.rubric);
    assert.equal(gradeResponse(q,'محاولة').rubricMax,null);
    assert.deepEqual(distributeQuestionPoints([q],5)[0].rubric,q.rubric);
    assert.equal(evaluateAssessmentReadiness([q],{teacherApproved:true}).exportReady,false);
    const parent={id:'read',type:'reading_comprehension',stem:'اقرأ ثم أجب.',passage:'نص اصطناعي للتدريب.',points:q.points,subQuestions:[q],answerKey:{[q.id]:null}};
    assert.equal(evaluateAssessmentReadiness([parent],{teacherApproved:true}).exportReady,false);
    assert.throws(()=>library.collectLibraryQuestions({questions:[parent]},{forOutput:true}),e=>e.status===422&&e.code==='manual_rubric_required');
  }
  for(const mode of ['student','key'])await assert.rejects(library.exportLibraryDocx(db,owner,saved.id,{mode}),e=>e.status===422&&e.code==='manual_rubric_required');
  return {textOnlyAndMixedAccepted:true,storedVerbatim:true,version:saved.version};
});
await check('rubric.score is blocked before storage can strip it, and explicit score-to-max correction persists the grade',async()=>{
  const question={id:'score_must_be_explicit',type:'essay',stem:'اشرح طريقة التحقق.',answerKey:null,points:2,rubric:[{criterion:'وضوح الشرح',score:2}]};
  const stripped=library.sanitizeLibraryPayload({questions:[question]});
  assert.ok(stripped.strippedKeys.includes('questions[0].rubric[0].score'));
  const f=await assertBlocked([question],[/السؤال 1/,/rubric\[0\]\.score/,/محجوز لنتائج الطلاب/,/max/]);
  await assertBlocked([{...question,rubric:[{criterion:'وضوح الشرح',max:2,score:2}]}],[/rubric\[0\]\.score/]);
  await assertBlocked([{...question,rubric:[{criterion:'وضوح الشرح',max:2,score:null}]}],[/rubric\[0\]\.score/]);
  const corrected=clone(question);corrected.rubric[0].max=corrected.rubric[0].score;delete corrected.rubric[0].score;
  f.get('lib-questions-json').value=JSON.stringify([corrected],null,2);await f.save();assert.equal(f.calls.length,1);
  const saved=await library.getLibraryItem(db,owner,f.read('libEditing.id'));assert.deepEqual(saved.payload.questions,[corrected]);assert.equal(saved.payload.questions[0].rubric[0].max,2);
  assert.equal(f.get('lib-questions-json').attrs['aria-invalid'],'false');assert.equal(f.get('lib-title').value,'عنوان محفوظ أثناء التصحيح');
  return {unsupportedStoredAlias:'score',blockedBeforeTransport:true,explicitCorrectionSaved:true,storedMax:2};
});
await check('Zero, false, q alias, option text and named matching items remain valid input',async()=>{
  const questions=[{id:'zero',type:'numeric',stem:'ما ناتج طرح اثنين من اثنين؟',answerKey:0,points:1},
    {id:'false',type:'true_false',stem:'المثلث له أربعة أضلاع.',options:[{id:'t',text:'صواب'},{id:'f',text:'خطأ'}],answerKey:false,points:1},
    {id:'alias_q',type:'short_answer',q:'اكتب عدد أضلاع المثلث.',answerKey:'3',points:1},
    {id:'named_match',type:'matching',stem:'صل كل عدد بضعفه.',items:[{id:'a',text:'2'},{id:'b',text:'3'}],targets:[{id:'r',text:'6'},{id:'s',text:'4'}],answerKey:{a:'s',b:'r'},points:2}];
  const f=fixture(transport);f.get('lib-questions-json').value=JSON.stringify(questions);await f.save();assert.equal(f.calls.length,1);
  const saved=await library.getLibraryItem(db,owner,f.read('libEditing.id'));assert.deepEqual(saved.payload.questions,questions);
  assert.equal(library.collectLibraryQuestions(saved.payload)[2].stem,questions[2].q);
});
await check('An old raw server draft stays readable for edit and requires explicit correction before a new version',async()=>{
  const raw={id:'old_raw',type:'short_answer',text:'اكتب عدد أضلاع المثلث.',key:'3',points:2};
  const original=await library.createLibraryItem(db,owner,{title:'مسودة سابقة',kind:'form',provenance:permission,payload:{questions:[raw]}},++now);
  const f=fixture(transport);await f.context.editLibraryItem(original.id);
  assert.equal(f.calls.length,1);assert.ok(f.calls[0].url.endsWith('?purpose=edit'));assert.deepEqual(JSON.parse(f.get('lib-questions-json').value),[raw]);
  await f.save();assert.equal(f.calls.length,1);assert.match(f.messages(),/«text»/);
  assert.equal((await library.getLibraryItem(db,owner,original.id)).version,1);
  f.get('lib-questions-json').value=JSON.stringify([{...canonical,id:'old_raw'}]);f.get('lib-change-reason').value='تصحيح أسماء الحقول';await f.save();
  assert.equal(f.calls.length,2);assert.equal(f.calls[1].options.method,'PUT');assert.equal(f.calls[1].options.body.expectedVersion,1);
  const saved=await library.getLibraryItem(db,owner,original.id);assert.equal(saved.version,2);assert.deepEqual(saved.payload.questions,[{...canonical,id:'old_raw'}]);
  assert.deepEqual(original.payload.questions,[raw]);return {priorVersion:1,correctedVersion:2,rawDraftStillReadable:true};
});
await check('Advanced help gives the supported field names and a separate tab for the eight typed editors',()=>{
  const block=pages.slice(pages.indexOf('id="lib-json-guidance"'),pages.indexOf('<summary>المصدر وحق المشاركة'));
  assert.match(block,/href="\/wisaa\/create" target="_blank" rel="noopener"/);
  for(const word of ['اختيار متعدد','صواب وخطأ','إكمال','إجابة قصيرة','عددي','توصيل','مقالي','قراءة مركبة','stem','answerKey','criterion','max'])assert.ok(block.includes(word),word);
  assert.match(block,/aria-describedby="lib-json-schema-help lib-editor-message"/);
});
}finally{await mf.dispose();}
const receipt={schema:'wisaa.library-json-input.v12',scope:'Actual readLibraryEditor and save event functions with isolated D1 and DOM stubs; no build, browser or hosted acceptance.',passed:checks.filter(c=>c.passed).length,total:checks.length,checks};
await fs.writeFile(path.join(output,'receipt.json'),JSON.stringify(receipt,null,2)+'\n');
for(const c of checks)console.log((c.passed?'PASS ':'FAIL ')+c.name+(c.error?'\n'+c.error:''));
console.log(JSON.stringify({passed:receipt.passed,total:receipt.total,output}));
if(receipt.passed!==receipt.total)process.exitCode=1;
