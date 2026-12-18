// End-to-end content transport against the built private worker and isolated D1.
// Browser functions are taken from its actual responses and executed in Node;
// this is not hosted sign-in, a rendered browser, or physical PDF verification.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import {createHash,randomBytes} from 'node:crypto';
import {parse} from 'acorn';
import {Miniflare} from 'miniflare';
import {review81Statements} from './generate-review81-schema.mjs';
import {catalogBaseline,catalogContract} from './catalog-contract.mjs';
import {outcomeCoverageCatalog,outcomeCoverageAnchorIds} from '../cloudflare/published81/outcome-coverage-catalog.mjs';

const root=path.resolve(import.meta.dirname,'..'),assets=path.join(root,'dist/client');
const output=path.resolve(process.argv[2]||'docs/quality/outcome-coverage-transport-20261108.json');
const workerPath=path.join(root,'dist/server/index.js'),workerBytes=await fs.readFile(workerPath);
const hash=value=>createHash('sha256').update(value).digest('hex'),workerSha256=hash(workerBytes);
const origin='https://outcome-transport.test',uid='local-outcome-fixture-owner';
const expected=outcomeCoverageCatalog,anchors=new Set(outcomeCoverageAnchorIds),newIds=new Set(expected.questions.map(q=>q.id));
const checks=[],paths=[],paperChecks=[],skillChecks=[];
const mf=new Miniflare({cf:false,telemetry:{enabled:false},modules:true,script:workerBytes.toString(),compatibilityDate:'2026-05-22',d1Databases:{DB:'outcome-transport-isolated'},bindings:{NAFS_REVIEW81_PRIVATE:'1',REVIEW81_OWNER_EMAIL:'owner@example.test'},serviceBindings:{ASSETS:async request=>{
 let name=decodeURIComponent(new URL(request.url).pathname);if(name.endsWith('/'))name+='index.html';if(!path.extname(name))name+='.html';
 const file=path.resolve(assets,'.'+name);if(!file.startsWith(assets+path.sep))return new Response('',{status:404});
 try{return new Response(await fs.readFile(file));}catch{return new Response('',{status:404});}
}}});
function walk(node,visit){if(!node||typeof node!=='object')return;visit(node);for(const value of Object.values(node))if(Array.isArray(value))value.forEach(n=>walk(n,visit));else if(value&&typeof value==='object')walk(value,visit);}
function declarations(code,names){
 const wanted=new Set(names),found=new Map();walk(parse(code,{ecmaVersion:'latest'}),node=>{
  if(node.type==='FunctionDeclaration'&&wanted.has(node.id?.name))found.set(node.id.name,code.slice(node.start,node.end));
  else if(node.type==='VariableDeclarator'&&wanted.has(node.id?.name)&&node.init)found.set(node.id.name,'var '+node.id.name+'='+code.slice(node.init.start,node.init.end)+';');
 });
 for(const name of names)assert(found.has(name),'Actual built asset missing '+name);return names.map(name=>found.get(name)).join('\n');
}
async function req(route,{data,csrf,cookie}={}){
 const r=await mf.dispatchFetch(origin+route,{method:data===undefined?'GET':'POST',redirect:'manual',headers:{Origin:origin,'Sec-Fetch-Site':'same-origin','oai-authenticated-user-id':uid,'oai-authenticated-user-email':'owner@example.test',...(data===undefined?{}:{'Content-Type':'application/json'}),...(csrf?{'X-CSRF-Token':csrf}:{}),...(cookie?{Cookie:cookie}:{})},...(data===undefined?{}:{body:JSON.stringify(data)})});
 const text=await r.text();let body;try{body=JSON.parse(text);}catch{body=text;}assert(r.ok,JSON.stringify({route,status:r.status,body}).slice(0,1800));return {body,headers:r.headers,status:r.status};
}
const get=async route=>(await req(route)).body;
function assertTransport(banks){
 assert.equal(banks[0].questions.length,180,'The immutable primary bank must stay 180');
 for(const q of expected.questions){
  const occurrences=banks.flatMap((bank,lane)=>bank.questions.filter(row=>row.id===q.id).map(row=>({lane,row})));
  assert.equal(occurrences.length,1,'Missing or duplicate transported question '+q.id);
  assert.equal(occurrences[0].lane,anchors.has(q.id)?1:3,'Incorrect anchor/variant lane '+q.id);
  for(const field of ['question','options','correct','skill','skillId','grade','subject','referenceQuestionId','baseQuestionId'])assert.deepEqual(occurrences[0].row[field],q[field],q.id+' changed '+field);
 }
}
function assertActivity(actual,expected,where){
 assert(actual,where+' missing activity '+expected.id);
 for(const field of ['id','grade','subject','title','questionIds','modes'])assert.deepEqual(actual[field],expected[field],where+' changed activity '+expected.id+' '+field);
}
function noKeys(questions){for(const q of questions)for(const key of ['correct','explanation','proof'])assert(!Object.hasOwn(q,key),'Student test leaked '+key+' for '+q.id);}
try{
 const db=await mf.getD1Database('DB');for(const sql of(await review81Statements({includeSeeds:true})).statements)await db.prepare(sql).run();
 const bankPaths=['/questions.json','/easy-supplemental-v2.json','/reassessment.json','/easy-practice-v2.json'];
 const [learning,improvement,client,searchCode,textCode,visualCode,generated,index,journey,...banks]=await Promise.all(['/easy-learning.js','/easy-improvement.js','/easy-client.js','/review-journey-search.js','/nafs-text.js','/question-visuals.js','/easy-generated-catalog.json','/easy-plan-resource-index.json','/journey-catalog.json',...bankPaths].map(get));
 assertTransport(banks);
 const merge=vm.runInNewContext(declarations(learning,['mergeBanks'])+';mergeBanks;',{gradeIds:['g3','g6','g9'],subjectNames:{math:'الرياضيات',reading:'القراءة',science:'العلوم'}});
 const merged=merge(...banks),byId=new Map(merged.questions.map(q=>[q.id,q]));
 assert.equal(merged.questions.length,catalogContract.questions);assert.equal(byId.size,catalogContract.questions);
 const skills=new Set(merged.questions.filter(q=>!q.reassessment).map(q=>q.grade+'|'+q.subject+'|'+q.skillId));assert.equal(skills.size,catalogContract.skills);
 for(const q of expected.questions){const actual=byId.get(q.id);assert(actual,q.id+' absent from learner bank');for(const field of ['question','options','correct','skill','skillId','grade','subject'])assert.deepEqual(actual[field],q[field],q.id+' changed after hydration');}
 for(const collection of [generated.questions,index.questions,journey.questions]){
  assert.equal(new Set(collection.map(q=>q.id)).size,collection.length);
  for(const id of newIds)assert(collection.some(q=>q.id===id),'Generated/search index lost '+id);
 }
 assert.equal(journey.questions.length,catalogContract.questions);assert.equal(journey.units.length,catalogContract.activityUnits);
 for(const q of index.questions)for(const field of ['correct','options','explanation','proof'])assert(!Object.hasOwn(q,field),'Metadata index leaked '+field);
 for(const unit of expected.activityUnits){
  for(const [where,collection]of [['supplemental',banks[1].activityUnits],['generated',generated.activityUnits],['plan-index',index.units],['journey',journey.units]])assertActivity(collection.find(row=>row.id===unit.id),unit,where);
  assert(unit.questionIds.every(id=>byId.has(id)),'Activity references missing question '+unit.id);
 }
 checks.push({id:'four-bank-hydration',passed:true,questions:merged.questions.length,newQuestions:newIds.size,newAnchors:anchors.size,evidence:'Actual built four JSON banks and actual delivered mergeBanks; base stays 180, each new anchor exists once in supplemental and each variant once in practice.'});

 // Contract mutations guard against omissions that a permissive UI might hide.
 let mutationCount=0;
 for(const mode of ['missing-anchor','duplicate-anchor','anchor-in-practice','wrong-identity']){
  const altered=structuredClone(banks),first=expected.questions.find(q=>anchors.has(q.id)),row=altered[1].questions.find(q=>q.id===first.id);
  if(mode==='missing-anchor')altered[1].questions=altered[1].questions.filter(q=>q.id!==first.id);
  if(mode==='duplicate-anchor')altered[1].questions.push(structuredClone(row));
  if(mode==='anchor-in-practice'){altered[1].questions=altered[1].questions.filter(q=>q.id!==first.id);altered[3].questions.push(row);}
  if(mode==='wrong-identity')row.skillId='incorrect-skill';
  assert.throws(()=>assertTransport(altered));mutationCount++;
 }
 const malformed=structuredClone(banks),variant=malformed[3].questions.find(q=>newIds.has(q.id));assert(variant);variant.reassessment=true;
 assert.throws(()=>merge(...malformed),/invalid-practice-link/);mutationCount++;
 const firstUnit=expected.activityUnits[0];
 for(const change of [{questionIds:[]},{grade:'wrong-grade'},{subject:'wrong-subject'}]){assert.throws(()=>assertActivity({...firstUnit,...change},firstUnit,'mutation'));mutationCount++;}
 checks.push({id:'transport-regression-rejections',passed:true,mutations:mutationCount,evidence:'Four question-contract and three activity-metadata mutations fail; the actual delivered merger separately rejects a practice variant marked as legacy retest.'});

 // Evaluate the provenance expression from the delivered renderQuestion itself.
 // New anchors keep their authored origin through core hydration; unlike practice
 // variants they were previously mislabeled as school-file questions on page 0.
 const renderCode=declarations(learning,['renderQuestion']),sourceExpressions=[];
 walk(parse(renderCode,{ecmaVersion:'latest'}),node=>{if(node.type==='TemplateLiteral')for(let i=0;i<node.expressions.length;i++)if(node.quasis[i].value.cooked?.endsWith('<p class="source-line">'))sourceExpressions.push(renderCode.slice(node.expressions[i].start,node.expressions[i].end));});
 assert.equal(sourceExpressions.length,1,'Expected exactly one question source-line expression');
 const questionSource=vm.runInNewContext('(q)=>('+sourceExpressions[0]+')',{ar:n=>Number(n).toLocaleString('ar-SA-u-nu-arab')});
 for(const original of expected.questions){const label=questionSource(byId.get(original.id));assert.equal(label,'سؤال تدريبي أصلي للمنصة · ليس سؤالًا رسميًا',original.id+' has a false source label');assert(!label.includes('ملف الدعم')&&!label.includes('صفحة'));}
 const legacy=merged.questions.find(q=>q.reviewedPdf!==false&&q.origin!=='platform-original'&&Number.isInteger(q.sourcePage)&&q.sourcePage>0);assert(legacy,'Expected an existing school-file question with a real page');
 assert.equal(questionSource(legacy),'من ملف الدعم المدرسي، صفحة '+Number(legacy.sourcePage).toLocaleString('ar-SA-u-nu-arab')+' · صياغة رقمية مراجعة');
 checks.push({id:'actual-question-provenance-label',passed:true,authoredQuestions:expected.questions.length,authoredAnchors:anchors.size,legacyPagePreserved:true,evidence:'The exact source-line expression inside delivered renderQuestion labels every new anchor/variant as authored and non-official, with no school-file/page-0 attribution; an existing real-page source is preserved.'});

 const learnerContext={window:{nafsActivities:{skillUnit:()=>null}}};vm.runInNewContext(improvement,learnerContext);const learnerCore=learnerContext.window.NafsImprovementCore;assert(learnerCore?.plan);
 const searchContext={window:{},URL};vm.runInNewContext(searchCode,searchContext);const search=searchContext.window.NafsJourneySearch;assert(search?.buildCatalog);
 const searchable=search.buildCatalog(journey);
 for(const id of anchors){
  const anchor=byId.get(id),family=expected.questions.filter(q=>q.referenceQuestionId===id),plan=learnerCore.plan(merged,[],{answers:{}},anchor.grade,anchor.subject,id);
  assert(plan&&plan.anchor.id===id&&plan.practiceIds.length>0,'New skill cannot open a learner plan '+id);
  assert(plan.questions.every(q=>q.skillId===anchor.skillId),'New learner plan changes skill '+id);
  const rows=search.search(searchable,{query:anchor.skill,kind:'skill',grade:anchor.grade,subject:anchor.subject});
  assert(rows.some(row=>row.anchorId===id&&family.every(q=>row.questionIds.includes(q.id))),'New skill absent from search '+id);
  for(const q of family)assert(searchable.rows.some(row=>row.kind==='question'&&row.id===q.id&&row.anchorId===id),'Search item links wrong anchor '+q.id);
  const unit=expected.activityUnits.find(unit=>unit.questionIds.includes(id)),activityRow=searchable.rows.find(row=>row.kind==='activity'&&row.id===unit.id);assert(activityRow);
  assert.equal(activityRow.grade,anchor.grade);assert.equal(activityRow.subject,anchor.subject);assert.deepEqual(Array.from(activityRow.questionIds),unit.questionIds);assert(activityRow.questionIds.every(questionId=>byId.get(questionId).skillId===anchor.skillId));assert.equal(activityRow.href,'/#activity/'+unit.id+'/quiz');
  skillChecks.push({anchorId:id,grade:anchor.grade,subject:anchor.subject,skill:anchor.skill,questions:family.length,practiceQuestions:plan.practiceIds.length,independentAvailable:plan.independent,activity:unit.id,searchable:true});
 }
 checks.push({id:'learner-plan-and-search',passed:true,skills:skillChecks.length,evidence:'Actual delivered learner planner/search expose every new skill and question; activity payloads and search links retain grade, subject, ordered question IDs and the same skill family. Activity interaction itself is tested by the separate connected-learning suite.'});

 const paper=vm.createContext({window:{}});vm.runInContext(textCode,paper);vm.runInContext(visualCode,paper);
 vm.runInContext(declarations(client,['PAPER_LAYOUT_STYLE','paperDisplayTitle','renderPaperLayout']),paper);
 const options={formatText:paper.window.NafsText.format,renderVisual:paper.window.NafsQuestionVisuals.render,passages:merged.passages};
 for(const scope of new Set(expected.questions.map(q=>q.grade+'/'+q.subject))){
  const [grade,subject]=scope.split('/'),questions=expected.questions.filter(q=>q.grade===grade&&q.subject===subject).map(q=>byId.get(q.id));
  for(const paperLayout of ['classic','sidebar','mono']){
   const draft={grade,subject,paperLayout,paperPurpose:'worksheet',title:'فحص نقل المهارات'},student=paper.renderPaperLayout({...options,draft,questions}),key=paper.renderPaperLayout({...options,draft,questions,answer:true});
   assert.deepEqual([...student.matchAll(/class="sheet-question" data-question-id="([^"]+)"/g)].map(m=>m[1]),questions.map(q=>q.id));
   assert.deepEqual([...key.matchAll(/class="exam-answer" data-question-id="([^"]+)"/g)].map(m=>m[1]),questions.map(q=>q.id));
   assert.equal((student.match(/class="sheet-option-letter"/g)||[]).length,questions.length*4);
   assert(!student.includes('class="exam-answer"')&&!student.includes('class="sheet-answer-table"')&&!student.includes('data-correct'));
   if(paperLayout==='sidebar')assert.deepEqual([...student.matchAll(/data-answer-for="([^"]+)"/g)].map(m=>m[1]),questions.map(q=>q.id));
   for(const q of questions)if(q.stimulus?.type==='image'){assert(student.includes('src="/'+q.stimulus.src+'"'),'Paper lost figure '+q.id);const image=await req('/'+q.stimulus.src);assert(typeof image.body==='string'&&image.body.includes('<svg'));}
   const tables=questions.filter(q=>q.stimulus?.type==='table').length;assert.equal((student.match(/class="question-stimulus question-stimulus-table"/g)||[]).length,tables);
   paperChecks.push({grade,subject,layout:paperLayout,questions:questions.length,matchingSidebar:paperLayout==='sidebar',studentWithoutKey:true,tables});
  }
 }
 checks.push({id:'built-paper-renderer',passed:true,layouts:paperChecks.length,evidence:'Actual delivered paper renderer preserves every new question and option, matching sidebar rows, separate answer keys and available stimuli across three layouts. Structural HTML only.'});

 const context=await get('/review-context');
 for(const scope of new Set(expected.questions.map(q=>q.grade+'/'+q.subject))){
  const [grade,subject]=scope.split('/'),questions=expected.questions.filter(q=>q.grade===grade&&q.subject===subject),catalog=await get('/api/classroom/catalog?grade='+grade+'&subject='+subject);
  for(const q of questions)assert(catalog.questions.some(row=>row.id===q.id),'Teacher catalog missing '+q.id);
  for(const unit of expected.activityUnits.filter(unit=>unit.grade===grade&&unit.subject===subject)){const row=catalog.activities.find(row=>row.id===unit.id);assert(row,'Teacher catalog missing activity '+unit.id);assert.equal(row.title,unit.title);assert.deepEqual(row.modes,unit.modes);}
  for(let offset=0;offset<questions.length;offset+=50){
   const selected=questions.slice(offset,offset+50).reverse(),questionIds=selected.map(q=>q.id);
   const payload={title:'فحص نقل نواتج التعلم',className:'مجموعة محلية معزولة',grade,subject,kind:'test',questionIds,activities:[],students:[],joinMode:'name',dueAt:null,requestId:randomBytes(16).toString('hex')};
   const created=(await req('/api/classroom/assignments',{data:payload,csrf:context.csrf})).body;
   const detail=await get('/api/classroom/assignments/'+created.id);assert.deepEqual(detail.questions.map(q=>q.id),questionIds);
   for(const q of selected){const retained=detail.questions.find(row=>row.id===q.id);assert.equal(retained.question,q.question);assert.deepEqual(retained.options,q.options);assert.equal(retained.correct,q.correct);assert.deepEqual(retained.stimulus,q.stimulus);}
   const shareCode=created.url.split('/').at(-1),preview=await get('/api/classroom/join/'+shareCode);noKeys(preview.preview.questions);assert.deepEqual(preview.preview.questions.map(q=>q.id),questionIds);
   const joined=await req('/api/classroom/join',{data:{shareCode,name:'طالب تحقق محلي',attemptToken:randomBytes(32).toString('hex')}}),cookie=joined.headers.get('Set-Cookie').split(';')[0];noKeys(joined.body.questions);
   const answers=Object.fromEntries(selected.map(q=>[q.id,{choice:q.correct}]));
   const submitted=(await req('/api/classroom/student/submit',{data:{answers},cookie,csrf:joined.body.csrf})).body;assert.equal(submitted.submission.score,selected.length);
   const report=await get('/api/classroom/assignments/'+created.id),student=report.students.find(row=>row.id===joined.body.student.id);assert.equal(student.score,selected.length);assert.deepEqual(Object.keys(student.answers).sort(),questionIds.slice().sort());
   const restored=(await req('/api/classroom/student',{cookie})).body;assert.deepEqual(restored.submission,submitted.submission);
   paths.push({grade,subject,questions:selected.length,score:student.score,orderedSnapshot:true,previewWithoutKey:true,storedReceiptRecovered:true});
  }
 }
 assert.equal(paths.reduce((sum,p)=>sum+p.questions,0),catalogContract.outcomeQuestions);
 checks.push({id:'teacher-student-stored-score',passed:true,questions:catalogContract.outcomeQuestions,evidence:'Every new question passes through the built teacher catalog, reordered saved assignment, answer-free student preview/join, correct submission and persisted teacher report/receipt in isolated D1.'});
 assert.equal(hash(await fs.readFile(workerPath)),workerSha256,'Built worker changed during verification');
 const evidence={passed:true,recordedAt:new Date().toISOString(),evidenceType:'built-local-api-d1-and-exact-served-functions',workerSha256,baseline:catalogBaseline,expected:catalogContract,checks,skills:skillChecks,apiPaths:paths,papers:paperChecks,limits:['Synthetic trusted gateway fixture exists only in isolated local Miniflare; no hosted identity or production database was used.','Executing delivered browser functions verifies content linkage and markup, not navigation, layout, physical printing or mobile PDF receipt.','New skill families are finite; this check does not certify all independent support/reassessment chains, full official curriculum coverage or educator review.']};
 await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(evidence,null,2)+'\n');console.log(JSON.stringify({passed:true,workerSha256,...catalogContract,groups:checks.length,output}));
}finally{await mf.dispose();}
