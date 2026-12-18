import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {randomBytes,createHash} from 'node:crypto';
import {Script} from 'node:vm';
import {build} from 'esbuild';
import {selectIndependentPlan,independentComparison,independentPlan,questionSignature} from '../cloudflare/published81/independent-reassessment.js';
import {mathEvidenceGroups} from '../cloudflare/published81/math-semantic-equivalence.mjs';
const root=path.resolve(import.meta.dirname,'..'),checks=[],paths=[];
const output=path.resolve(process.argv.find(a=>a.endsWith('.json'))||'docs/independent-reassessment-checks.json');
const q=(id,skill='skill-a',extra={})=>({id,grade:'g6',subject:'math',question:'مسألة '+id,skill,group:'مجال',options:['1','2','3','4'],correct:0,passage:null,stimulus:null,...extra});
const initial=q('initial'),support=q('support'),prior=q('prior');
const source={assignment:{id:'source',grade:'g6',subject:'math',kind:'test'},questions:[initial]};
const base={eligible:true,reasonCode:'ready',grade:'g6',subject:'math',subjectLabel:'الرياضيات',questionIds:[support.id],worksheet:{questions:[support]},skills:[{id:'skill-a',name:'مهارة أ'}],learningTargets:[{skillId:'skill-a',name:'مهارة أ'}],warnings:[],targetStudents:[{id:'student',name:'طالب'}]};
const fresh=[q('fresh-1'),q('fresh-2'),q('fresh-3')];
const defaultInput={source,plan:base,bank:[initial,support,prior,...fresh],history:[{id:'old',questions:[prior]}],skillKey:q=>q.skill,renderQuestion:q=>({...q})};
const select=changes=>selectIndependentPlan({...defaultInput,...changes});
const plan=select();assert.equal(plan.eligible,true);assert.deepEqual(plan.questionIds,['fresh-1','fresh-2']);assert.deepEqual(plan.activities,[]);assert.equal(plan.game,null);assert.equal(plan.independence.historyCount,1);assert.equal(plan.independence.outsideChainVerified,false);
assert.deepEqual(select().questionIds,plan.questionIds);assert(plan.worksheet.questions.every(q=>q.reused===false));
checks.push('Deterministic selection uses two fresh questions per matching skill and reserves initial questions, printed support worksheet and saved follow-ups');
const aliases=[{...initial,id:'initial-alias',options:['4','1','2','3'],correct:1},{...support,id:'support-alias',options:['1','8','9','10']},{...prior,id:'prior-alias',question:'مسألة   prior'}];
assert.deepEqual(select({bank:[...aliases,...fresh]}).questionIds,plan.questionIds);
const differentFigure={...initial,id:'figure-new',stimulus:{type:'table',rows:[['A','3']]}};
assert(select({bank:[differentFigure,...fresh]}).questionIds.includes('figure-new'));
checks.push('Changing IDs, option order or distractors does not bypass exposure exclusion; genuinely different stimulus data remains distinguishable');
const missing=select({plan:{...base,skills:[...base.skills,{id:'skill-b',name:'مهارة ب'}],learningTargets:[...base.learningTargets,{skillId:'skill-b',name:'مهارة ب'}]}});assert.equal(missing.eligible,false);assert.equal(missing.reasonCode,'independent_questions_exhausted');assert.deepEqual(missing.questionIds,[]);assert.deepEqual(missing.independence.missingSkills,['مهارة ب']);
const exhausted=select({withdrawn:fresh.map(q=>q.id)});assert.equal(exhausted.eligible,false);assert.deepEqual(exhausted.questionIds,[]);
assert(missing.reason.includes('مهارة ب'));assert(missing.reason.includes('مواصلة التدريب'));
const single=select({bank:[initial,support,prior,fresh[0]]});assert(single.eligible);assert.equal(single.questionIds.length,1);assert(single.warnings.some(w=>w.includes('فقرة متابعة واحدة فقط')&&w.includes('مهارة أ')));assert(!plan.warnings.some(w=>w.includes('فقرة متابعة واحدة فقط')));
checks.push('Exhaustion names affected skills and suggests continued practice; a single available follow-up item is explicitly flagged as limited evidence');
const withdrawnVariants=[q('anchor'),q('variant','skill-a',{baseQuestionId:'anchor'}),q('nested-variant','skill-a',{referenceQuestionId:'variant'})];
assert.equal(select({bank:withdrawnVariants,withdrawn:['anchor']}).eligible,false);
assert.equal(select({bank:[q('wrong-grade','skill-a',{grade:'g9'}),q('wrong-subject','skill-a',{subject:'science'}),q('wrong-skill','skill-b')]}).eligible,false);
const conflict=q('fresh-1-alias','skill-a',{question:fresh[0].question,correct:1});assert.deepEqual(select({bank:[fresh[0],conflict,fresh[1],fresh[2]]}).questionIds,['fresh-2','fresh-3']);
checks.push('Missing one target skill, withdrawn content and exhausted alternatives block the whole check; different paths/skills and conflicting answer keys never fill a gap');
// Use the actual reviewed items, including units, time qualifiers, Arabic
// punctuation and equivalent calculation explanations. Skill matching is held
// constant here to isolate candidate conflict handling; built API checks below
// exercise the real skill resolver across all eight paths.
const reviewedBundle=await build({stdin:{resolveDir:root,contents:"import './cloudflare/published81/modules/growth-entry.js';import {nafsQuestionBank as questions,nafsActivityBank as units} from './cloudflare/published81/modules/worker-v46.js';import {registerAdditionalQuestions} from './cloudflare/published81/question-variety.mjs';registerAdditionalQuestions(questions,units);export {questions};"},bundle:true,write:false,format:'esm',platform:'node',plugins:[{name:'reviewed-math-test-environment',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'reviewed-math'}));b.onLoad({filter:/.*/,namespace:'reviewed-math'},()=>({contents:'export const env={};'}));}}]});
const reviewedBank=await import('data:text/javascript;base64,'+Buffer.from(reviewedBundle.outputFiles[0].text).toString('base64'));
const reviewedById=new Map(reviewedBank.questions.map(q=>[q.id,q]));
const answerText=value=>String(value).normalize('NFKC').replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/\s+/g,' ').trim();
let differingReviewedAnswers=0;
for(const group of mathEvidenceGroups){
 const rows=group.map(id=>{assert(reviewedById.has(id),id);return reviewedById.get(id);});
 const target='reviewed-task',grade=rows[0].grade;
 const input={source:{assignment:{id:'reviewed-source',grade,subject:'math'},questions:[]},plan:{eligible:true,grade,subject:'math',subjectLabel:'الرياضيات',worksheet:{questions:[]},skills:[{id:target,name:rows[0].skill}],learningTargets:[{skillId:target}],warnings:[]},bank:rows,skillKey:()=>target,renderQuestion:q=>({...q})};
 for(const ordered of [rows,[...rows].reverse()]){
  const available=selectIndependentPlan({...input,bank:ordered});
  assert(available.eligible,'Reviewed equivalent answer wording must not exhaust an unseen task: '+group.join(','));
  assert.equal(available.questionIds.length,1,'One reviewed task must occupy only one assessment place');
  assert.equal(available.questionIds[0],ordered[0].id);
  for(const exposed of rows){
   assert.equal(selectIndependentPlan({...input,bank:ordered,source:{...input.source,questions:[exposed]}}).eligible,false,'Initial exposure excludes the entire reviewed task');
   assert.equal(selectIndependentPlan({...input,bank:ordered,plan:{...input.plan,worksheet:{questions:[exposed]}}}).eligible,false,'Printed support exposure excludes the entire reviewed task');
   assert.equal(selectIndependentPlan({...input,bank:ordered,history:[{id:'previous',questions:[exposed]}]}).eligible,false,'Recorded history excludes the entire reviewed task');
  }
 }
 assert.equal(selectIndependentPlan({...input,bank:[rows[0],{...rows[0],correct:(rows[0].correct+1)%4}]}).eligible,false,'Conflicting duplicate IDs are not a reviewed pair');
 if(answerText(rows[0].options[rows[0].correct])!==answerText(rows[1].options[rows[1].correct])){
  differingReviewedAnswers++;
  const unreviewed=rows.map((q,i)=>({...q,id:'unreviewed-'+i,evidenceId:group[0],question:rows[0].question,passage:rows[0].passage,stimulus:rows[0].stimulus}));
  assert.equal(selectIndependentPlan({...input,bank:unreviewed}).eligible,false,'An unreviewed evidenceId cannot exempt conflicting keys');
 }
}
assert.equal(differingReviewedAnswers,6,'Review changed mathematical answer-wording cases explicitly');
checks.push(mathEvidenceGroups.length+' actual reviewed mathematical groups retain one unseen task, including '+differingReviewedAnswers+' with equivalent answer wording; all exposure lanes exclude both aliases, and unknown evidence IDs or contradictory duplicate IDs stay blocked');
const comparison={independentCheck:false,exposureVerified:false,repeatedQuestionCount:0,warnings:['لم يُتحقق من عدم تعرّض الطالب لها سابقًا']};
const followup={assignment:{id:'followup',grade:'g6',subject:'math',kind:'test'},questions:plan.worksheet.questions,independence:plan.independence};
const evaluated=independentComparison(comparison,source,followup);assert.equal(evaluated.independentCheck,true);assert.equal(evaluated.exposureScope,'linked-assignment-chain');assert.equal(evaluated.outsideChainVerified,false);
for(const changed of [
 {...followup,questions:[initial,...followup.questions.slice(1)]},
 {...followup,questions:[{...followup.questions[0],question:'تغير السؤال'},...followup.questions.slice(1)]},
 {...followup,assignment:{...followup.assignment,kind:'practice'}},
 {...followup,independence:{...followup.independence,sourceAssignmentId:'other'}},
 {...followup,independence:{...followup.independence,selected:null}},
 {...followup,independence:{...followup.independence,sourceSignatures:'invalid'}},
 {...followup,independence:{...followup.independence,selected:[null]}},
 {...followup,independence:null},
])assert.equal(independentComparison(comparison,source,changed).independentCheck,false);
assert.equal(independentComparison(comparison,{...source,questions:[{...initial,question:'مصدر تغير'}]},followup).independentCheck,false);
checks.push('Comparison validates stored proof against current source and follow-up snapshots; altered stems, wrong source, absent proof and assisted practice stay non-independent');
const database=(history,withdrawn=[])=>({
 prepare(sql){return{
  bind(...args){if(sql.includes('classroom_followups'))assert.deepEqual(args,['source','teacher','teacher','teacher','teacher','source']);return this;},
  async all(){return{results:sql.includes('classroom_followups')?history:withdrawn.map(question_id=>({question_id}))};}
 };}
});
const hydrated=await independentPlan({DB:database([{id:'h',snapshot:JSON.stringify({questions:[prior],passages:{}})}])},source,base,defaultInput.bank,'teacher',defaultInput.skillKey,defaultInput.renderQuestion);assert.deepEqual(hydrated.questionIds,plan.questionIds);
const tooMany=await independentPlan({DB:database(Array.from({length:201},(_,i)=>({id:String(i),snapshot:'{}'})))},source,base,defaultInput.bank,'teacher',defaultInput.skillKey,defaultInput.renderQuestion);assert.equal(tooMany.eligible,false);assert.equal(tooMany.reasonCode,'exposure_history_limit');
await assert.rejects(()=>independentPlan({DB:database([{id:'bad',snapshot:'{"questions":false}'}])},source,base,defaultInput.bank,'teacher',defaultInput.skillKey,defaultInput.renderQuestion),/invalid_followup_snapshot/);
await assert.rejects(()=>independentPlan({DB:database([{id:'bad',snapshot:JSON.stringify({questions:[q('bad','skill-a',{passage:'missing'})]})}])},source,base,defaultInput.bank,'teacher',defaultInput.skillKey,defaultInput.renderQuestion),/invalid_followup_snapshot/);
assert.equal((await independentPlan({DB:database([])},{...source,assignment:{...source.assignment,archived:true}},base,defaultInput.bank,'teacher',defaultInput.skillKey,defaultInput.renderQuestion)).reasonCode,'source_archived');
checks.push('Stored history is teacher/source scoped, hydrated before exclusion and bounded; malformed snapshots fail closed rather than fabricating fresh exposure');

if(!process.argv.includes('--pure')){
 const {Miniflare}=await import('miniflare');const {review81Statements}=await import('./generate-review81-schema.mjs');
 const origin='https://independent-review.test',assets=path.join(root,'dist/client'),mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};
 // A fixture-only rendezvous makes both competing requests read the same
 // history before either may insert, so the transactional guard is exercised.
 const wrapped=await build({stdin:{resolveDir:root,contents:`import worker from './dist/server/index.js';
const waiting=[];function rendezvous(){return new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('fixture_barrier_timeout')),5000);waiting.push(()=>{clearTimeout(timer);resolve();});if(waiting.length===2){const release=waiting.splice(0);release.forEach(done=>done());}});}
export default{async fetch(request,env,ctx){if(request.headers.get('X-Fixture-Atomic-Race')!=='1')return worker.fetch(request,env,ctx);let gated=false;const wrap=(statement,sql)=>new Proxy(statement,{get(target,key){if(key==='bind')return(...args)=>wrap(target.bind(...args),sql);if(key==='all'&&sql.startsWith('WITH RECURSIVE connected(id) AS')&&sql.includes('SELECT a.id,a.snapshot FROM'))return async(...args)=>{const result=await target.all(...args);if(!gated){gated=true;await rendezvous();}return result;};const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;}});const DB=new Proxy(env.DB,{get(target,key){if(key==='prepare')return sql=>wrap(target.prepare(sql),sql);const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;}});const result=await worker.fetch(request,{...env,DB},ctx);const headers=new Headers(result.headers);headers.set('X-Fixture-History-Gate',gated?'passed':'not-reached');return new Response(result.body,{status:result.status,headers});}};`},bundle:true,write:false,format:'esm',platform:'browser',external:['cloudflare:workers']});
 const mf=new Miniflare({cf:false,telemetry:{enabled:false},modules:true,script:wrapped.outputFiles[0].text,compatibilityDate:'2026-05-22',d1Databases:{DB:'independent-reassessment-built'},bindings:{NAFS_REVIEW81_PRIVATE:'1',REVIEW81_OWNER_EMAIL:'owner@example.test'},serviceBindings:{ASSETS:async request=>{let name=decodeURIComponent(new URL(request.url).pathname);if(name.endsWith('/'))name+='index.html';if(!path.extname(name))name+='.html';const file=path.resolve(assets,'.'+name);if(!file.startsWith(assets+path.sep))return new Response('',{status:404});try{return new Response(await fs.readFile(file),{headers:{'Content-Type':mime[path.extname(file)]||'application/octet-stream'}});}catch{return new Response('',{status:404});}}}});
 const user={uid:'independent-owner-fixture',email:'owner@example.test'};
 async function req(route,{data,csrf,cookie,identity=user,atomicRace=false}={}){const res=await mf.dispatchFetch(origin+route,{method:data===undefined?'GET':'POST',redirect:'manual',headers:{Origin:origin,'Sec-Fetch-Site':'same-origin',...(identity?{'oai-authenticated-user-id':identity.uid,'oai-authenticated-user-email':identity.email}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{}),...(csrf?{'X-CSRF-Token':csrf}:{}),...(cookie?{Cookie:cookie}:{}),...(atomicRace?{'X-Fixture-Atomic-Race':'1'}:{})},...(data===undefined?{}:{body:JSON.stringify(data)})});const text=await res.text();let body;try{body=JSON.parse(text);}catch{body=null;}return{status:res.status,body,text,headers:res.headers};}
 const ok=async(promise,status=200)=>{const result=await promise;assert.equal(result.status,status,JSON.stringify(result.body));return result;};
 try{
  const db=await mf.getD1Database('DB');for(const sql of(await review81Statements({includeSeeds:true})).statements)await db.prepare(sql).run();
  const csrf=(await ok(req('/review-context'))).body.csrf;
  const client=(await ok(req('/easy-remediation.js'))).text;assert(client.includes('checkPreview'));assert(client.includes('stage=check'));assert(client.includes('authorize:async()=>'));new Script(client);
  checks.push('The built remediation client passes protected-PDF and reassessment patches together, loads successfully and remains syntactically valid');
  const pathsToCheck=[['g3','math'],['g3','reading'],['g6','math'],['g6','reading'],['g6','science'],['g9','math'],['g9','reading'],['g9','science']];
  let raceChecked=false;
  for(const [grade,subject]of pathsToCheck){
   const catalog=(await ok(req('/api/classroom/catalog?grade='+grade+'&subject='+subject))).body;assert(catalog.questions.length);const first=catalog.questions[0];
   const initialPayload={requestId:randomBytes(16).toString('hex'),title:'تحقق قياس '+grade+' '+subject,className:'مجموعة التحقق',grade,subject,kind:'test',questionIds:[first.id],activities:[],students:[],joinMode:'name',dueAt:null};
   const initialAssignment=(await ok(req('/api/classroom/assignments',{csrf,data:initialPayload}),201)).body;
   const detail=(await ok(req('/api/classroom/assignments/'+initialAssignment.id))).body;
   const shareCode=initialAssignment.url.split('/').at(-1),joined=await ok(req('/api/classroom/join',{data:{shareCode,name:'طالب '+grade+' '+subject,attemptToken:randomBytes(32).toString('hex')}}));
   const student={cookie:joined.headers.get('Set-Cookie').split(';')[0],csrf:joined.body.csrf};
   await ok(req('/api/classroom/student/submit',{...student,data:{answers:{[first.id]:{choice:(detail.questions[0].correct+1)%4}}}}));
   const supportPlan=(await ok(req('/api/classroom/assignments/'+initialAssignment.id+'/remediation'))).body;
   const checkPlan=(await ok(req('/api/classroom/assignments/'+initialAssignment.id+'/remediation?stage=check'))).body;
   assert(checkPlan.independence,'The built kernel has no independent reassessment hook');
   if(!checkPlan.eligible){assert(checkPlan.reasonCode==='independent_questions_exhausted'||!supportPlan.eligible);assert.deepEqual(checkPlan.questionIds,[]);paths.push({grade,subject,result:'blocked-without-fresh-alternatives',reasonCode:checkPlan.reasonCode,missingSkills:checkPlan.independence.missingSkills||[]});continue;}
   const excluded=new Set([...detail.questions,...supportPlan.worksheet.questions].map(q=>questionSignature(q,grade,subject)));
   assert(checkPlan.worksheet.questions.every(q=>!excluded.has(questionSignature(q,grade,subject))));assert(checkPlan.questionIds.every(id=>id!==first.id&&!supportPlan.questionIds.includes(id)));
   const payload={requestId:randomBytes(16).toString('hex'),title:'قياس ببدائل جديدة',className:checkPlan.className,grade,subject,kind:'test',questionIds:checkPlan.questionIds,activities:[],students:checkPlan.targetStudents.map(s=>s.name),joinMode:'code',dueAt:null,remediation:{sourceAssignmentId:initialAssignment.id,stage:'check'}};
   const created=(await ok(req('/api/classroom/assignments',{csrf,data:payload}),201)).body;
   const newDetail=(await ok(req('/api/classroom/assignments/'+created.id))).body;assert(newDetail.independence?.verified);assert.deepEqual(newDetail.questions.map(q=>q.id),checkPlan.questionIds);
   const checkJoined=await ok(req('/api/classroom/join',{data:{shareCode:created.url.split('/').at(-1),code:created.roster[0].code}}));assert.equal(checkJoined.body.gameAvailable,false);
   const laterStudent={cookie:checkJoined.headers.get('Set-Cookie').split(';')[0],csrf:checkJoined.body.csrf};
   await ok(req('/api/classroom/student/submit',{...laterStudent,data:{answers:Object.fromEntries(newDetail.questions.map(q=>[q.id,{choice:q.correct}]))}}));
   const comparisons=(await ok(req('/api/classroom/assignments/'+initialAssignment.id+'/followups'))).body.followups;
   const c=comparisons.find(f=>f.id===created.id).comparison;assert.equal(c.independentCheck,true);assert.equal(c.exposureScope,'linked-assignment-chain');assert.equal(c.outsideChainVerified,false);assert.equal(c.repeatedQuestionCount,0);assert.equal(c.beforePercent,0);assert.equal(c.afterPercent,100);
   const retained=(await ok(req('/api/classroom/assignments/'+initialAssignment.id))).body;assert.equal(retained.students.find(s=>s.id===joined.body.student.id).score,0);
   const next=(await ok(req('/api/classroom/assignments/'+initialAssignment.id+'/remediation?stage=check'))).body;if(next.eligible)assert(next.questionIds.every(id=>!checkPlan.questionIds.includes(id)));else assert.deepEqual(next.questionIds,[]);
   if(next.eligible&&!raceChecked){
    const racePayload={...payload,questionIds:next.questionIds,students:next.targetStudents.map(s=>s.name)};
    const race=await Promise.all([req('/api/classroom/assignments',{csrf,atomicRace:true,data:{...racePayload,requestId:randomBytes(16).toString('hex')}}),req('/api/classroom/assignments',{csrf,atomicRace:true,data:{...racePayload,requestId:randomBytes(16).toString('hex')}})]);
    assert(race.every(r=>r.headers.get('X-Fixture-History-Gate')==='passed'));
    assert.deepEqual(race.map(r=>r.status).sort(),[201,409],JSON.stringify(race.map(r=>({status:r.status,body:r.body}))));
    assert.equal(race.find(r=>r.status===409).body.error,'assignment_limit_or_conflict');
    const resulting=(await ok(req('/api/classroom/assignments/'+initialAssignment.id+'/followups'))).body.followups;
    assert.equal(resulting.filter(f=>race.some(r=>r.status===201&&r.body.id===f.id)).length,1);
    raceChecked=true;
   }
   paths.push({grade,subject,result:'fresh-check-created-submitted-scored',questions:newDetail.questions.length,originalScore:0,afterPercent:100,nextFresh:next.eligible});
  }
  assert.equal(paths.length,8);assert(paths.some(p=>p.result==='fresh-check-created-submitted-scored'));assert(raceChecked,'No fresh path available to exercise simultaneous creation');
  checks.push('A fixture barrier forces two check creations to read identical history before insertion; the real transactional guard allows exactly one201 and rejects the other409 with no duplicate follow-up');
  checks.push('Eight grade/subject paths execute real built teacher and student APIs; each either emits fresh matching questions or blocks explicit exhaustion, with original scores retained');
 }finally{await mf.dispose();}
}
const manifest=JSON.parse(await fs.readFile(path.join(root,'cloudflare/published81/module-manifest.json'),'utf8'));for(const row of manifest)assert.equal(createHash('sha256').update(await fs.readFile(path.join(root,'cloudflare/published81/modules',row.name))).digest('hex'),row.sha256);
checks.push('All fourteen baseline module hashes remain unchanged');
await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify({passed:true,pureOnly:process.argv.includes('--pure'),checks,paths,limits:['Exposure outside the linked assignment chain is unknown.','Distinct questions are not a psychometric equivalence or causal-effect guarantee.','No hosted Google login or physical-phone result is established by isolated API tests.']},null,2));
console.log(JSON.stringify({passed:true,pureOnly:process.argv.includes('--pure'),checks:checks.length,paths:paths.length,output}));
