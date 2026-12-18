import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {build} from 'esbuild';
import {createHash,randomBytes} from 'node:crypto';
import {Miniflare} from 'miniflare';
import {freshQuestions,freshQuestionFigures,freshActivityUnits,validateFreshQuestion} from '../cloudflare/published81/fresh-question-catalog.mjs';
import {readingOptionEdits} from '../cloudflare/published81/reading-option-balance.mjs';
import {additionalCatalog,registerAdditionalQuestions,extendQuestionResponse} from '../cloudflare/published81/question-variety.mjs';
import {selectIndependentPlan,questionSignature} from '../cloudflare/published81/independent-reassessment.js';
import {catalogContract,outcomeQuestionIds,round3QuestionIds,reassessmentGapQuestionIds} from './catalog-contract.mjs';
import {mathReassessmentRepairQuestions} from '../cloudflare/published81/math-reassessment-repair.mjs';
import {auditMathReassessmentRepair} from './math-reassessment-repair-oracle.mjs';
const root=path.resolve(import.meta.dirname,'..'),output=path.resolve(process.argv[2]||'docs/followup-expansion-checks-20261108.json'),checks=[];
const repairArithmetic=auditMathReassessmentRepair(mathReassessmentRepairQuestions);
for(const q of freshQuestions){validateFreshQuestion(q);const bad=structuredClone(q);bad.correct=(q.correct+1)%4;assert.throws(()=>validateFreshQuestion(bad),/incorrect_fresh_reviewed_key/);const duplicate=structuredClone(q);duplicate.options[1]=duplicate.options[0];assert.throws(()=>validateFreshQuestion(duplicate),/duplicate_fresh_options/);}
assert.equal(freshQuestions.length,646);assert.equal(freshActivityUnits.length,230);assert(Object.keys(freshQuestionFigures).length>=12);assert.equal(new Set(freshQuestions.map(q=>questionSignature(q,q.grade,q.subject))).size,646);
const index=extendQuestionResponse('/easy-plan-resource-index.json',{questions:[],units:[]});assert(index.questions.every(q=>!('correct'in q)&&!('options'in q)&&!('proof'in q)));
checks.push('646 authored records/230 anchors pass strict metadata/provenance,646 wrong-key mutations,646 duplicate-option mutations; metadata index contains no keys,options or proof');
// Expose the unchanged original planner in memory only. This is the actual E2
// implementation, not a copied selection formula or rewritten support planner.
const compiled=await build({stdin:{contents:"import './cloudflare/published81/modules/growth-entry.js';export {nafsQuestionBank as questions,nafsActivityBank as units,supportPlanForAudit,skillKeyForAudit,renderItemForAudit} from './cloudflare/published81/modules/worker-v46.js';",resolveDir:root},bundle:true,write:false,platform:'node',format:'esm',plugins:[{name:'read-only-audit',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'stub-env',namespace:'audit'}));b.onLoad({filter:/.*/,namespace:'audit'},()=>({contents:'export const env={};'}));b.onLoad({filter:/modules[\\/]worker-v46\.js$/},async({path:file})=>({contents:await fs.readFile(file,'utf8')+'\nexport {E2 as supportPlanForAudit,lu as skillKeyForAudit,gg as renderItemForAudit};',loader:'js'}));}}]});
const {questions:bank,units,supportPlanForAudit,skillKeyForAudit,renderItemForAudit}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
registerAdditionalQuestions(bank,units);assert.equal(bank.length,catalogContract.questions);
const full=[...bank],laterIds=new Set([...outcomeQuestionIds,...mathReassessmentRepairQuestions.map(q=>q.id),...round3QuestionIds,...reassessmentGapQuestionIds]);
const old=bank.filter(q=>!q.id.startsWith('fresh28-')&&!laterIds.has(q.id));
const freshEra=bank.filter(q=>!laterIds.has(q.id));
const grouped=new Map();for(const q of old){const k=[q.grade,q.subject,skillKeyForAudit(q)].join('|');if(!grouped.has(k))grouped.set(k,q);}
function scenario(initial,history=[]){
 const source={assignment:{id:'audit-'+initial.id,grade:initial.grade,subject:initial.subject,kind:'test',title:'فحص مهارة',className:'تحقق'},questions:[renderItemForAudit(initial,new Set())],activities:[],students:[{id:'fixture-student',name:'طالب تحقق',submitted_at:1,answers:{[initial.id]:{choice:(initial.correct+1)%4}},activities:[]}]};
 const support=supportPlanForAudit(source);assert(support.eligible);
 const input={source,plan:support,bank,history,withdrawn:[],skillKey:skillKeyForAudit,renderQuestion:q=>renderItemForAudit(q,new Set())};
 const next=selectIndependentPlan(input);
 const reserved=new Set([...source.questions,...support.worksheet.questions,...history.flatMap(row=>row.questions)].map(q=>questionSignature(q,initial.grade,initial.subject)));
 const available=bank.filter(q=>q.grade===initial.grade&&q.subject===initial.subject&&skillKeyForAudit(q)===skillKeyForAudit(initial)&&!reserved.has(questionSignature(renderItemForAudit(q,new Set()),initial.grade,initial.subject)));
 if(next.eligible)assert(next.worksheet.questions.every(q=>!reserved.has(questionSignature(q,initial.grade,initial.subject))));
 return {source,support,next,reserved,available};
}
function assess(initial){const {support,next,available}=scenario(initial);return{total:bank.filter(q=>q.grade===initial.grade&&q.subject===initial.subject&&skillKeyForAudit(q)===skillKeyForAudit(initial)).length,supportIds:support.questionIds,available:new Set(available.map(q=>questionSignature(renderItemForAudit(q,new Set()),initial.grade,initial.subject))).size,eligible:next.eligible,selected:next.questionIds.length};}
bank.splice(0,bank.length,...old);const before=new Map([...grouped].map(([k,q])=>[k,assess(q)]));
bank.splice(0,bank.length,...freshEra);const afterFresh28=new Map([...grouped].map(([k,q])=>[k,assess(q)]));
bank.splice(0,bank.length,...full);const coverage=[...grouped].map(([key,q])=>({grade:q.grade,subject:q.subject,skill:q.skill,group:q.group,anchor:q.id,before:before.get(key),afterFresh28:afterFresh28.get(key),after:assess(q)}));
const historicalImproved=coverage.filter(r=>!r.before.eligible&&r.afterFresh28.eligible);
const improved=coverage.filter(r=>!r.before.eligible&&r.after.eligible);
// The old 228 claim counted the budget paraphrase as fresh after support had
// already shown the same 50/8/6 task. Curated equivalence correctly removes it.
// Preserve that historical failure; the separately reviewed repair restores it.
assert.equal(historicalImproved.length,227);
assert.deepEqual(coverage.filter(r=>!r.afterFresh28.eligible).map(r=>r.anchor),['test-g9-math-47']);
assert.equal(improved.length,228);assert(coverage.every(r=>r.after.eligible));
const repaired=coverage.find(r=>r.anchor==='test-g9-math-47');
assert.equal(repaired.afterFresh28.available,0);assert.equal(repaired.after.available,1);
assert.deepEqual(repaired.after.supportIds,['expand-test-g9-math-47-a','expand-test-g9-math-47-b','fresh28-g9-math-47-negative']);
const initial=bank.find(q=>q.id===repaired.anchor),chain=scenario(initial),repairId=mathReassessmentRepairQuestions[0].id;
assert.deepEqual(chain.next.questionIds,[repairId]);
const priorBudget=bank.find(q=>q.id==='expand-test-g9-math-47-b'),aliasBudget=bank.find(q=>q.id==='fresh28-g9-math-47-budget');
assert.equal(questionSignature(priorBudget,'g9','math'),questionSignature(aliasBudget,'g9','math'));
assert(chain.reserved.has(questionSignature(aliasBudget,'g9','math')));
assert(chain.next.warnings.some(w=>w.includes('فقرة متابعة واحدة')),'One-item evidence limitation must remain visible');
const repairHistory=[{id:'recorded-repair-followup',questions:chain.next.worksheet.questions}];
const exhausted=scenario(initial,repairHistory);assert.equal(exhausted.next.eligible,false);assert.equal(exhausted.next.reasonCode,'independent_questions_exhausted');
// A new identifier for the same printed repair task must not create a new
// opportunity after the task has appeared in the connected assignment history.
bank.push({...mathReassessmentRepairQuestions[0],id:'fixture-same-printed-repair',evidenceId:'fixture-same-printed-repair'});
assert.equal(scenario(initial,repairHistory).next.eligible,false);bank.pop();
const repairRegression={...repairArithmetic,historicalFresh28Available:0,finalAvailable:1,supportIds:repaired.after.supportIds,selectedIds:chain.next.questionIds,budgetParaphraseRemainsExcluded:true,recordedRepairCannotRepeat:true,duplicatePrintedRepairCannotRepeat:true,limitedEvidenceWarningShown:true};
const previous=JSON.parse(await fs.readFile(path.join(root,'docs/fresh-question-catalog-checks-20261108.json'),'utf8'));
const previousGaps=previous.coverage.filter(r=>!r.after.eligible);assert.equal(previousGaps.length,184);
// Some prior "two alternatives" claims also counted an already-seen semantic
// alias. Keep the two-alternative requirement for every other historical gap;
// explicitly exercise the remaining task and limited-evidence warning here.
const limitedLegacyDefinitions=[
 {anchor:'supp-g6-math-007',remaining:'fresh28-gap-supp-g6-math-007-distribute-mental',seen:'expand-supp-g6-math-007-a',alias:'fresh28-gap-supp-g6-math-007-reasonable-product',reason:'49 × 6 using 50 × 6 − 6 is already in support; 25 × 16 by regrouping remains distinct.'},
 {anchor:'supp-g9-math-011',remaining:'fresh28-gap-supp-g9-math-011-missing-condition',seen:'expand-supp-g9-math-011-b',alias:'fresh28-gap-supp-g9-math-011-solve-angle',reason:'The corresponding-angle equation 3x + 5 = 65 is already in support; evaluating the necessary parallelism condition remains distinct.'},
 {anchor:'supp-g6-science-006',remaining:'fresh28-gap-supp-g6-science-006-plant-cycle',seen:'expand-supp-g6-science-006-a',alias:'fresh28-gap-supp-g6-science-006-incomplete-vs-complete',reason:'Comparing the locust and butterfly cycles already elicited the pupa. The plant cycle remains available.'},
 {anchor:'supp-g9-science-002',remaining:'fresh28-gap-supp-g9-science-002-metal',seen:'expand-supp-g9-science-002-a',alias:'fresh28-gap-supp-g9-science-002-sharing',reason:'A shared electron pair already elicited the covalent bond. Metallic bonding remains available.'},
 {anchor:'supp-g9-science-019',remaining:'fresh28-gap-supp-g9-science-019-infer',seen:'expand-supp-g9-science-019-a',alias:'fresh28-gap-supp-g9-science-019-negative',reason:'The force for a negative charge in an upward field is already in support. Inferring the sign remains available.'},
 {anchor:'test-g9-science-61',remaining:'fresh28-gap-test-g9-science-61-balanced',seen:'expand-test-g9-science-61-b',alias:'fresh28-gap-test-g9-science-61-compare',reason:'The doubled-mass comparison at fixed net force is already in support. Reasoning about balanced forces remains available.'},
 {anchor:'test-g9-science-65',remaining:'fresh28-gap-test-g9-science-65-transform',seen:'expand-test-g9-science-65-a',alias:'fresh28-gap-test-g9-science-65-diverge',secondSeen:'expand-test-g9-science-65-b',secondAlias:'fresh28-gap-test-g9-science-65-subduction',reason:'Formation of oceanic crust and naming subduction are both already in support. Identifying a transform boundary remains available.'}
];
assert.deepEqual(previousGaps.filter(row=>coverage.find(r=>r.anchor===row.anchor).after.available<2).map(row=>row.anchor).sort(),limitedLegacyDefinitions.map(row=>row.anchor).sort());
const limitedExistingSkills=limitedLegacyDefinitions.map(definition=>{
 const initial=bank.find(q=>q.id===definition.anchor),step=scenario(initial);
 const exposures=[[definition.seen,definition.alias]];if(definition.secondSeen)exposures.push([definition.secondSeen,definition.secondAlias]);
 for(const [seen,alias] of exposures){
  const signature=questionSignature(bank.find(q=>q.id===alias),initial.grade,initial.subject);
  assert.equal(signature,questionSignature(bank.find(q=>q.id===seen),initial.grade,initial.subject));
  assert(step.reserved.has(signature));
 }
 assert.deepEqual(step.next.questionIds,[definition.remaining]);
 assert(step.next.warnings.some(w=>w.includes('فقرة متابعة واحدة')));
 assert.equal(scenario(initial,[{id:'recorded-'+definition.anchor,questions:step.next.worksheet.questions}]).next.eligible,false);
 return {...definition,available:1,supportIds:step.support.questionIds,limitedEvidenceWarningShown:true,recordedTaskCannotRepeat:true};
});
for(const row of previousGaps){const current=coverage.find(r=>r.anchor===row.anchor);assert(current.after.available>=(limitedExistingSkills.some(item=>item.anchor===row.anchor)?1:2),row.anchor+' lacks its explicitly reviewed fresh depth');assert.equal(freshQuestions.filter(q=>q.id.startsWith('fresh28-gap-')&&q.referenceQuestionId===row.anchor).length,3);}
for(const id of ['test-g6-math-25','test-g6-science-49','test-g9-science-49'])assert(coverage.find(r=>r.anchor===id).after.eligible,id+' still blocked');
const scopeCounts=Object.fromEntries([...new Set(coverage.map(r=>r.grade+'/'+r.subject))].map(scope=>{const rows=coverage.filter(r=>r.grade+'/'+r.subject===scope);return[scope,{beforeQuestions:old.filter(q=>q.grade+'/'+q.subject===scope).length,afterQuestions:full.filter(q=>q.grade+'/'+q.subject===scope).length,skillIdentities:rows.length,availableBefore:rows.filter(r=>r.before.eligible).length,availableAfter:rows.filter(r=>r.after.eligible).length,blockedAfter:rows.filter(r=>!r.after.eligible).length}]}));
checks.push('Actual original support planner and current independent selector checked every existing grade/subject/group/skill identity; initial question and all3 support slots excluded before freshness evaluation');
// All newly authored records pass through the original authenticated classroom
// catalog, assignment snapshot, answer-hidden student preview and real scorer.
const worker=await build({stdin:{contents:"import previous from './cloudflare/published81/modules/growth-entry.js';import {nafsQuestionBank,nafsActivityBank} from './cloudflare/published81/modules/worker-v46.js';import {registerAdditionalQuestions} from './cloudflare/published81/question-variety.mjs';registerAdditionalQuestions(nafsQuestionBank,nafsActivityBank);export default previous;",resolveDir:root},bundle:true,write:false,format:'esm',platform:'browser',external:['cloudflare:workers']});
const origin='https://fresh-content.test',hash=s=>createHash('sha256').update(s).digest('hex');
const mf=new Miniflare({cf:false,telemetry:{enabled:false},modules:true,script:worker.outputFiles[0].text,compatibilityDate:'2026-05-22',d1Databases:{DB:'fresh-content-review'},bindings:{CLASSROOM_ENABLED:'1',CLASSROOM_ADMIN_EMAIL:'owner@example.test',CLASSROOM_ORIGIN:origin,GOOGLE_CLIENT_ID:'fixture-only',GOOGLE_CLIENT_SECRET:'fixture-only'},serviceBindings:{ASSETS:async()=>new Response('',{status:404})}});
const apiPaths=[];
try{
 const db=await mf.getD1Database('DB'),schema=JSON.parse(await fs.readFile(path.join(root,'cloudflare/published81/schema-metadata.json'),'utf8')).result[0].results;
 for(const type of ['table','index'])for(const row of schema.filter(row=>row.sql&&row.type===type&&!row.name.startsWith('sqlite_')&&!row.name.startsWith('_cf_')))await db.prepare(row.sql).run();
 const teacherId=randomBytes(16).toString('hex'),token=randomBytes(32).toString('hex'),csrf=randomBytes(32).toString('hex'),cookie='__Host-nafs_teacher='+token;
 await db.prepare('INSERT INTO classroom_teachers(id,google_sub,email,name,school,created_at) VALUES (?,?,?,?,?,?)').bind(teacherId,'fixture-'+teacherId,'owner@example.test','معلم التحقق','مدرسة التحقق',Date.now()).run();
 await db.prepare('INSERT INTO classroom_sessions(token_hash,teacher_id,csrf,expires_at) VALUES (?,?,?,?)').bind(hash(token),teacherId,csrf,Date.now()+86400000).run();
 async function request(route,{data,student,guest=false}={}){const session=student||(!guest?{cookie,csrf}:null);const r=await mf.dispatchFetch(origin+'/api/classroom'+route,{method:data===undefined?'GET':'POST',headers:{Origin:origin,'Sec-Fetch-Site':'same-origin',...(session?{Cookie:session.cookie,'X-CSRF-Token':session.csrf}:{}),...(data===undefined?{}:{'Content-Type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)})});const body=await r.json();assert(r.ok,JSON.stringify({route,status:r.status,body}));return{body,headers:r.headers};}
 for(const scope of Object.keys(scopeCounts)){const[grade,subject]=scope.split('/'),scopeItems=[...freshQuestions,...mathReassessmentRepairQuestions].filter(q=>q.grade===grade&&q.subject===subject),catalog=(await request('/catalog?grade='+grade+'&subject='+subject)).body;assert(scopeItems.every(q=>catalog.questions.some(x=>x.id===q.id)));for(let batch=0;batch<scopeItems.length;batch+=50){const sample=scopeItems.slice(batch,batch+50);
  const created=(await request('/assignments',{data:{title:'فحص التطبيقات الأصلية',className:'مجموعة تحقق',grade,subject,kind:'test',questionIds:sample.map(q=>q.id),activities:[],students:[],joinMode:'name',dueAt:null,requestId:randomBytes(16).toString('hex')}})).body;
  const detail=(await request('/assignments/'+created.id)).body;for(const q of sample){
   const retained=detail.questions.find(x=>x.id===q.id),edit=readingOptionEdits[q.id];
   if(edit)assert.deepEqual(q.options,edit.before,q.id+'/original source');
   const expected=q.options.map((value,index)=>edit?.edits[index]?.text??value);
   assert.deepEqual(retained.options,expected,q.id+'/assignment options');
   assert.deepEqual(retained.stimulus,q.stimulus);assert.equal(retained.correct,q.correct);
  }
  const shareCode=created.url.split('/').at(-1),preview=(await request('/join/'+shareCode,{guest:true})).body;assert(preview.preview.questions.every(q=>!('correct'in q)&&!('explanation'in q)&&!('proof'in q)));
  const join=await request('/join',{guest:true,data:{shareCode,name:'طالب تحقق',attemptToken:randomBytes(32).toString('hex')}}),student={cookie:join.headers.get('Set-Cookie').split(';')[0],csrf:join.body.csrf};await request('/student/submit',{student,data:{answers:Object.fromEntries(sample.map(q=>[q.id,{choice:q.correct}]))}});
  const scored=(await request('/assignments/'+created.id)).body;assert.equal(scored.students.find(s=>s.id===join.body.student.id).score,sample.length);apiPaths.push({grade,subject,batch,questions:sample.length,score:sample.length});}
 }
}finally{await mf.dispose();}
checks.push('All 646 fresh28 questions and the 1 separate repair accepted, shared with hidden keys, preserved in snapshots and scored 647/647 through actual original classroom APIs across 8 grade/subject paths');
checks.push('Historical fresh28 improvement is 227 skills under reviewed semantic identity; the separate two-sided inequality restores the 228th. Its budget alias stays excluded, and both the repair and a same-stem duplicate exhaust after recorded exposure.');
checks.push('177 of 184 original gap skills retain at least two fresh alternatives after support. Two math and five science skills retain one, show the limited-evidence warning, and reject reuse after recorded exposure; no blanket lowering of the depth requirement.');
const manifest=JSON.parse(await fs.readFile(path.join(root,'cloudflare/published81/module-manifest.json'),'utf8'));for(const row of manifest)assert.equal(hash(await fs.readFile(path.join(root,'cloudflare/published81/modules',row.name))),row.sha256);
checks.push('All14 pinned baseline module hashes unchanged');
const report={passed:true,recordedAt:new Date().toISOString(),newQuestions:646,separateRepairQuestions:1,newSinceV4:552,newSkills:0,expandedSkillAnchors:230,newDiagrams:Object.keys(freshQuestionFigures).length,newTables:freshQuestions.filter(q=>q.stimulus?.type==='table').length,embeddedNewReadingTexts:freshQuestions.filter(q=>q.subject==='reading').length,bankBefore:old.length,bankAfter:full.length,scopeCounts,historicalFresh28ImprovedSkills:historicalImproved.length,improvedPreviouslyBlockedSkills:improved.length,repairRegression,limitedExistingSkills,checks,apiPaths,coverage,limits:['Availability is measured with one initial item, actual original support-plan slots and no previously saved follow-ups; real histories may exhaust pools earlier.','Freshness means distinct stem/passage/stimulus and the reviewed semantic math and science groups in the recorded chain, not externally verified exposure or psychometric equivalence.','Skill identities are existing platform group/skill pairs, not an official outcome-coverage denominator.','New questions are original finite authored content; no official past-paper, unlimited bank or educator certification claim.',`This audit does not certify all ${catalogContract.questions} legacy+new items pedagogically.`, 'Historical fresh28 comparison excludes all later outcomeCoverage questions and the separate repair; the final column includes them. New outcome skill availability is audited separately.', 'The repaired inequality skill and seven explicitly listed legacy gaps have one fresh follow-up after their support worksheets; limited-evidence warnings are asserted, and later attempts must disclose exhaustion instead of repeating tasks.']};
assert.equal(apiPaths.reduce((sum,p)=>sum+p.score,0),647);
await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:true,newQuestions:646,bankAfter:full.length,skills:coverage.length,improved:improved.length,blockedAfter:coverage.filter(r=>!r.after.eligible).length,scopeCounts,output}));
