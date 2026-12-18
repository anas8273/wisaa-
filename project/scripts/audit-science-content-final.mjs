// Current item-level science evidence guard. Semantic decisions are recorded in
// the review ledger, not inferred from passing a schema or copying proof.expected.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {applyScienceEditorialCorrections,scienceEditorialCorrections} from '../cloudflare/published81/science-editorial-final.mjs';
import {scienceOutcomeCoverageCatalog,validateScienceOutcomeCoverage} from '../cloudflare/published81/science-outcome-coverage.mjs';
import {round3Catalog,validateRound3Catalog} from '../cloudflare/published81/round3-skill-completion.mjs';
import {reviewedOptionEvidence} from '../cloudflare/published81/reviewed-distractors.mjs';

const root=path.resolve(import.meta.dirname,'..');
export const semanticProjection=q=>Object.fromEntries(['id','grade','subject','skill','group','question','options','correct','explanation','passage','stimulus'].map(k=>[k,q[k]??null]));
export const digest=value=>createHash('sha256').update(typeof value==='string'?value:JSON.stringify(value)).digest('hex');

// Both subject audits use drafts and independent solutions recorded before the
// items entered the running bank. The peer review separately pins the served
// version and each option's feedback, including the documented math typography.
export async function checkReservedSubjectItems(bank,subject){
 const reference=path.join(root,'docs/nafes-audit/evidence/reference-20261126/curriculum/reassessment-drafts');
 const read=async (file,hash)=>{
  const value=JSON.parse(await fs.readFile(file,'utf8'));
  assert.equal(digest(value),hash,'independent reserved-item evidence changed: '+path.basename(file));
  return value;
 };
 const [drafts,solutions,peer]=await Promise.all([
  read(path.join(reference,'items.json'),'2548be90681e427184c9d3c77d7e938883335d1a7dba82b0315786207f49d679'),
  read(path.join(reference,'answer-checks.json'),'440cf76e5c4e682bf87e9dff0a61d9634e423b1aa6d074ac580047b1f2ecf7f9'),
  read(path.join(root,'docs/nafes-audit/evidence/continuation-20261126/remeasure/individual-feedback-peer.json'),'55f78af1f1f06c7835f8f7a3d0f2c679d4b426449295bea5c7f75e9b4213d208'),
 ]);
 assert.equal(drafts.items.length,28);
 assert.equal(solutions.checked,28);assert.equal(solutions.errors,0);
 assert.equal(peer.checkedOptionSlots,112);assert.equal(peer.externalEducatorSignoff,false);
 const expected=new Map(drafts.items.filter(q=>q.subject===subject).map(q=>[q.id.replace(/^draft-reassess-20261126-/,'remeasure-'),q]));
 const actual=bank.filter(q=>q.reservedForReassessment===true);
 assert.deepEqual(actual.map(q=>q.id).sort(),[...expected.keys()].sort(),'reserved subject item IDs changed: '+subject);
 const checks=actual.map(q=>{
  const draft=expected.get(q.id), solved=solutions.items.find(s=>s.id===draft.id), verified=peer.rows.find(s=>s.id===q.id);
  assert(solved?.passed && solved.witness && verified,q.id);
  assert.equal(q.provenance?.draftId,draft.id,q.id);
  assert.equal(q.grade,draft.grade,q.id);assert.equal(q.subject,draft.subject,q.id);assert.equal(q.skillId,draft.skillId,q.id);
  assert(q.reassessment===true && q.reservedForReassessment===true && q.evidenceId===q.id,q.id);
  assert.equal(q.provenance?.officialQuestion,false,q.id);assert.equal(q.provenance?.reviewStatus,'pending-subject-review',q.id);
  assert.equal(q.provenance?.outcomeCode,draft.reference.outcomeCode,q.id);assert.equal(q.provenance?.referencePage,draft.reference.pdfPage,q.id);
  assert.equal(digest([q.question,q.options,q.correct,q.explanation]),verified.sourceHash,'reserved subject content changed: '+q.id);
  assert.deepEqual(q.options,verified.options.map(o=>o.answer),q.id);
  assert.deepEqual(verified.options.flatMap((o,i)=>o.keyed?[i]:[]),[draft.correctIndex],q.id);
  const feedback=reviewedOptionEvidence[q.id];
  assert.deepEqual(feedback.options,q.options,q.id);assert.equal(feedback.correct,q.correct,q.id);
  assert.equal(digest(feedback.reasons),verified.feedbackHash,q.id);
  const solutionText=solved.answer.replaceAll('⁄','/');
  const liveAnswer=q.id==='remeasure-g9-math-absolute'?solutionText.replaceAll('|س','|x').replace('، وس =','، حيث x ='):solutionText;
  assert.equal(q.correct,draft.correctIndex,'reserved subject key moved: '+q.id);
  assert.equal(q.options[q.correct],liveAnswer,'reserved subject solution changed: '+q.id);
  return {id:q.id,grade:q.grade,skillId:q.skillId,correct:q.correct,answer:liveAnswer,independentSolution:solved.witness,feedbackSlots:feedback.reasons.length};
 });
 const gradeCounts=Object.fromEntries([...new Set(checks.map(q=>q.grade))].sort().map(g=>[g,checks.filter(q=>q.grade===g).length]));
 assert.deepEqual(gradeCounts,subject==='math'?{g3:3,g6:10,g9:9}:{g6:4,g9:2});
 return {questions:checks.length,gradeCounts,items:checks,humanSpecialistApproval:false};
}
export async function loadScienceBank(){
 const result=await build({stdin:{contents:"import './cloudflare/published81/modules/growth-entry.js';import {nafsQuestionBank as questions,nafsActivityBank as units} from './cloudflare/published81/modules/worker-v46.js';import {registerAdditionalQuestions,additionalCatalog} from './cloudflare/published81/question-variety.mjs';registerAdditionalQuestions(questions,units);export {questions,additionalCatalog};",resolveDir:root},write:false,bundle:true,platform:'node',format:'esm',plugins:[{name:'science-isolated-env',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'science'}));b.onLoad({filter:/.*/,namespace:'science'},()=>({contents:'export const env={};'}));}}]});
 const {questions,additionalCatalog}=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));
 return {questions:questions.filter(q=>q.subject==='science'),figures:additionalCatalog.figures};
}
const normalize=s=>String(s).normalize('NFKC').replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[\u064b-\u065f]/g,'').replace(/−/g,'-');
const quantities=q=>[...normalize(q.question).matchAll(/\d+(?:\.\d+)?/g)].map(m=>Number(m[0]));
const responseNumber=q=>{const m=normalize(q.options[q.correct]).match(/^[+\-]?\d+(?:\.\d+)?/);return m?Number(m[0]):null;};
const responseValue=(q,method)=>{const value=responseNumber(q);return value!==null&&method==='opposing-horizontal-forces'&&/غرب|يسار/.test(q.options[q.correct])?-value:value;};

// Each operation is derived from the printed stem, not generation/proof data.
const numericRules=[
 [['fresh28-g9-science-average-stop','fresh28-gap-test-g6-science-58-distance-time','expand-test-g9-science-60-a'],([d,t])=>d/t,'distance-over-total-time'],
 [['retest-g9-science-1','expand-test-g9-science-60-b'],([d1,t1,d2,t2])=>(d1+d2)/(t1+t2),'whole-journey-speed'],
 [['retest-g9-science-2'],([d,t,stop])=>d/(t+stop),'speed-including-stop'],
 [['fresh28-gap-test-g6-science-58-force-direction','practice-g6-science-006'],([right,left])=>right-left,'opposing-horizontal-forces'],
 [['fresh28-gap-test-g9-science-61-acceleration','expand-test-g9-science-61-a'],([force,mass])=>force/mass,'newton-second-law'],
 [['fresh28-gap-test-g9-science-55-mass','practice-g9-science-004'],([p,n])=>p+n,'mass-number'],
 [['expand-test-g9-science-55-a'],([p])=>p,'atomic-number'],
 [['expand-test-g9-science-56-a'],([p,e])=>p-e,'net-charge'],
 [['fresh28-gap-test-g9-science-50-gamete'],([chromosomes])=>chromosomes/2,'meiosis-halving'],
 [['expand-test-g9-science-50-b'],([chromosomes])=>chromosomes,'mitosis-conservation'],
 [['fresh28-gap-test-g9-science-58-balance','expand-test-g9-science-58-a'],([a,b])=>a+b,'closed-reaction-mass-sum'],
 [['fresh28-gap-test-g9-science-58-closed','practice-g9-science-005','expand-test-g9-science-58-b'],([mass])=>mass,'closed-container-mass'],
 [['fresh28-gap-supp-g9-science-003-current'],([voltage,resistance])=>voltage/resistance,'ohms-law-current'],
 [['fresh28-gap-supp-g9-science-003-voltage','expand-supp-g9-science-003-a'],([current,resistance])=>current*resistance,'ohms-law-voltage'],
 [['practice-g9-science-009'],([oldResistance,voltage,newResistance])=>voltage/newResistance,'ohms-law-changed-resistor'],
 [['fresh28-gap-supp-g9-science-023-compute'],([mass,energy,delta])=>energy/(mass*delta),'specific-heat'],
 [['fresh28-gap-supp-g9-science-015-stick','expand-supp-g9-science-015-a'],([mass1,speed1,mass2])=>mass1*speed1/(mass1+mass2),'inelastic-momentum'],
 [['expand-supp-g9-science-015-b'],([mass,speed1,speed2])=>(speed1+speed2)/2,'equal-mass-inelastic-momentum'],
 [['fresh28-gap-supp-g6-science-016-reflection-surface','expand-supp-g6-science-016-b'],([surfaceAngle])=>90-surfaceAngle,'reflection-normal-complement'],
 [['fresh28-gap-supp-g6-science-016-reflection-normal','expand-supp-g6-science-016-a'],([incident])=>incident,'reflection-equal-angles'],
 [['fresh28-gap-supp-g9-science-024-missing'],([input,motion,sound])=>input-motion-sound,'energy-budget'],
 [['expand-supp-g9-science-024-a'],([input,useful])=>input-useful,'energy-remainder'],
 [['fresh28-gap-supp-g9-science-033-balance'],([inflow,outflow])=>inflow-outflow,'aquifer-balanced-withdrawal'],
 [['coverage29-g6-science-mass-1','coverage29-g6-science-mass-2'],([a,b])=>a+b,'closed-system-total-mass'],
];
export function checkPrintedScienceNumbers(bank){
 const byId=new Map(bank.map(q=>[q.id,q]));const records=[];
 for(const[ids,solve,method]of numericRules)for(const id of ids){
  const q=byId.get(id);assert(q,'missing numeric science item '+id);
  const expected=solve(quantities(q));assert(Number.isFinite(expected));
  assert.equal(responseValue(q,method),expected,'printed science key mismatch: '+id);
  const matching=q.options.filter(option=>responseValue({...q,options:[option],correct:0},method)===expected);
  assert.equal(matching.length,1,'numeric science options no longer unique: '+id);
  records.push({id,method,printedQuantities:quantities(q),computed:expected});
 }
 return records;
}
export function checkPrintedScienceTables(bank){
 const q=bank.find(q=>q.id==='coverage29-g6-science-reaction-rate-2');assert(q,'missing reaction-rate table');
 const measured=q.stimulus.rows.map(([label,volume,time])=>({label,volume:Number(normalize(volume).match(/\d+/)?.[0]),seconds:Number(normalize(time).match(/\d+/)?.[0])}));
 assert(measured.length===2&&measured.every(row=>row.volume>0&&row.seconds>0));
 assert.equal(measured[0].volume,measured[1].volume,'the compared reaction volumes must match');
 const rates=measured.map(row=>({...row,rate:row.volume/row.seconds}));assert.notEqual(rates[0].rate,rates[1].rate);
 const faster=rates.reduce((a,b)=>a.rate>b.rate?a:b),expected='كان معدل إنتاج الغاز المتوسط أكبر في التجربة '+faster.label;
 assert.equal(q.options[q.correct],expected,'printed reaction-rate table contradicts selected answer');
 return [{id:q.id,method:'measured-volume-over-time',rates,faster:faster.label}];
}
export function checkScienceCoverageIntegration(bank,ledger){
 const expected=scienceOutcomeCoverageCatalog.questions;
 const actual=bank.filter(q=>expected.some(item=>item.id===q.id));
 assert.equal(actual.length,expected.length,'science outcome coverage was not integrated');
 validateScienceOutcomeCoverage({questions:actual,skills:scienceOutcomeCoverageCatalog.skills});
 for(const q of actual){
  const frozen=ledger.items.find(item=>item.id===q.id);
  assert(frozen?.method==='current-authored-outcome-complete-review-with-independent-cross-review','missing new-outcome item review: '+q.id);
  assert.deepEqual(q.provenance,frozen.reviewedProvenance,'science outcome attribution changed after review: '+q.id);
  assert.deepEqual(q,expected.find(item=>item.id===q.id),'science coverage transport changed authored content');
 }
 return {items:actual.length,skills:scienceOutcomeCoverageCatalog.skills.length};
}
export function checkItemLedger(bank,ledger,reservedIds=[]){
 validateRound3Catalog();
 const round3ScienceById=new Map(round3Catalog.questions.filter(q=>q.subject==='science').map(q=>[q.id,q]));
 const newIds=new Set(reservedIds);
 const historicalBank=bank.filter(q=>!round3ScienceById.has(q.id)&&!newIds.has(q.id));
 assert.equal(historicalBank.length,ledger.items.length,'science ledger is not exhaustive for this bank');
 assert.equal(ledger.items.length,629);
 assert.equal(ledger.items.length+round3ScienceById.size,643,'previously reviewed science inventory changed');
 assert.equal(bank.length,ledger.items.length+round3ScienceById.size+newIds.size,'science items missing or unexpected');
 const expected=new Map(ledger.items.map(q=>[q.id,q]));assert.equal(expected.size,ledger.items.length);
 assert.deepEqual(bank.map(q=>q.id).sort(),[...expected.keys(),...round3ScienceById.keys(),...newIds].sort(),'science inventory contains a duplicate, missing or unreviewed ID');
 const laterReviews=new Map(scienceEditorialCorrections.filter(fix=>fix.reviewedOn).map(fix=>[fix.id,fix]));
 for(const q of historicalBank){
  const item=expected.get(q.id);assert(item,'unreviewed science item: '+q.id);
  const followup=laterReviews.get(q.id);
  if(followup){
   for(const field of Object.keys(followup.after))assert.deepEqual(q[field],followup.after[field],'science content changed after review: '+q.id);
  }
  // Compare the original ledger against its own edition, retaining all unaffected fields.
  const reviewedInLedger=followup?{...q,...followup.before}:q;
  assert.equal(digest(semanticProjection(reviewedInLedger)),item.semanticSha256,'science content changed after review: '+q.id);
  assert(q.options.length===4&&new Set(q.options.map(normalize)).size===4&&Number.isInteger(q.correct)&&q.correct>=0&&q.correct<4);
  assert.equal(q.options[q.correct],item.reviewedAnswer,'reviewed science answer changed: '+q.id);
  assert.equal(item.humanSpecialistApproval,false,'this audit must not fabricate human approval');
 }
 for(const q of bank.filter(item=>round3ScienceById.has(item.id))){
  assert.deepEqual(q,round3ScienceById.get(q.id),'round3 science item changed after assembly: '+q.id);
  assert(q.options.length===4&&new Set(q.options.map(normalize)).size===4&&Number.isInteger(q.correct)&&q.correct>=0&&q.correct<4);
  assert.equal(q.provenance?.officialQuestion,false);
  assert.equal(q.provenance?.humanSmeReviewed,false);
 }
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const ledger=JSON.parse(await fs.readFile(path.join(root,'docs/quality/science-review-20261108.json'),'utf8'));
 const {questions,figures}=await loadScienceBank();
 const {checkScienceTaskIdentity}=await import('./science-task-equivalence-check.mjs');
 const reviewedScienceTaskGroups=checkScienceTaskIdentity(questions);
 const allBefore=structuredClone(questions);applyScienceEditorialCorrections(questions);
 assert.deepEqual(allBefore,questions,'Science editorial changes are not integrated into the assembled product');
 const reserved=await checkReservedSubjectItems(questions,'science');
 const reservedIds=reserved.items.map(q=>q.id);
 checkItemLedger(questions,ledger,reservedIds);
 const numeric=checkPrintedScienceNumbers(questions);
 const tableChecks=checkPrintedScienceTables(questions);
 const outcomeCoverage=checkScienceCoverageIntegration(questions,ledger);
 let mutationChecks=0;
 for(const fix of scienceEditorialCorrections){
  const fixture={id:fix.id,...structuredClone(fix.before)};applyScienceEditorialCorrections([fixture]);assert.deepEqual(semanticProjection(fixture),semanticProjection({id:fix.id,...fix.after}));
  const once=structuredClone(fixture);applyScienceEditorialCorrections([fixture]);assert.deepEqual(fixture,once);
  assert.equal(fix.before.options[fix.before.correct],fix.after.options[fix.after.correct]);
  const changed={id:fix.id,...structuredClone(fix.before),correct:(fix.before.correct+1)%4};assert.throws(()=>applyScienceEditorialCorrections([changed]),/science_editorial_boundary_changed/);mutationChecks++;
 }
 const pending=scienceEditorialCorrections.slice(0,2).map(fix=>({id:fix.id,...structuredClone(fix.before)}));
 pending[1].question+=' تغير غير مراجع';const pristine=structuredClone(pending);
 assert.throws(()=>applyScienceEditorialCorrections(pending),/science_editorial_boundary_changed/);assert.deepEqual(pending,pristine,'A rejected correction batch must remain unchanged');mutationChecks++;
 const sample=structuredClone(questions);sample[0].correct=(sample[0].correct+1)%4;assert.throws(()=>checkItemLedger(sample,ledger,reservedIds),/changed after review/);mutationChecks++;
 const words=structuredClone(questions);words[0].question+=' لا';assert.throws(()=>checkItemLedger(words,ledger,reservedIds),/changed after review/);mutationChecks++;
 assert.throws(()=>checkItemLedger(questions.slice(1),ledger,reservedIds),/not exhaustive/);mutationChecks++;
 const changedReserved=structuredClone(questions),newItem=changedReserved.find(q=>q.id===reservedIds[0]);
 newItem.correct=(newItem.correct+1)%4;
 await assert.rejects(checkReservedSubjectItems(changedReserved,'science'),/reserved subject content changed/);mutationChecks++;
 await assert.rejects(checkReservedSubjectItems(questions.filter(q=>q.id!==reservedIds[0]),'science'),/reserved subject item IDs changed/);mutationChecks++;
 const numerical=structuredClone(questions);const first=numerical.find(q=>q.id===numeric[0].id);first.correct=(first.correct+1)%4;assert.throws(()=>checkPrintedScienceNumbers(numerical),/printed science key mismatch/);mutationChecks++;
 const changedTable=structuredClone(questions);changedTable.find(q=>q.id==='coverage29-g6-science-reaction-rate-2').stimulus.rows[0][2]='15 ثانية';assert.throws(()=>checkPrintedScienceTables(changedTable),/contradicts selected answer/);mutationChecks++;
 const changedProvenance=structuredClone(questions);changedProvenance.find(q=>q.id==='coverage29-g6-science-mass-1').provenance.referencePage=99;assert.throws(()=>checkScienceCoverageIntegration(changedProvenance,ledger),/invalid_science_outcome_provenance/);mutationChecks++;
 const missingCoverage=questions.filter(q=>q.id!=='coverage29-g6-science-mass-1');assert.throws(()=>checkScienceCoverageIntegration(missingCoverage,ledger),/not integrated/);mutationChecks++;
 for(const reference of ledger.references){const bytes=await fs.readFile(path.join(root,reference.path));assert.equal(digest(bytes.toString()),reference.sha256,'historical review evidence changed');}
 for(const entry of JSON.parse(await fs.readFile(path.join(root,'cloudflare/published81/module-manifest.json'),'utf8'))){const bytes=await fs.readFile(path.join(root,'cloudflare/published81/modules',entry.name));assert.equal(digest(bytes.toString()),entry.sha256,'locked module changed');}
 for(const visual of ledger.visuals){const text=figures['/'+visual.src]||await fs.readFile(path.join(root,'static-snapshot/assets',visual.src),'utf8');assert.equal(digest(text),visual.sha256,'science visual changed after review');}
 const result={passed:true,recordedAt:new Date().toISOString(),scope:'assembled science content and editorial integration; model-assisted semantic ledger plus independent printed-number checks',items:questions.length,gradeCounts:Object.fromEntries(['g6','g9'].map(g=>[g,questions.filter(q=>q.grade===g).length])),skillScopes:new Set(questions.map(q=>q.grade+'/'+q.skill)).size,editorialRepairs:scienceEditorialCorrections.length,independentNumericChecks:numeric.length,numeric,independentTableComputations:tableChecks.length,tableChecks,outcomeCoverage,visualSourceHashes:ledger.visuals.length,tableStimuli:questions.filter(q=>q.stimulus?.type==='table').length,mutationChecks,ledgerSha256:digest(JSON.stringify(ledger)),productAccepted:false,limits:ledger.limits};
 result.previousQuestions=questions.length-reserved.questions;result.reservedReassessment=reserved;
 result.reviewedScienceTaskGroups=reviewedScienceTaskGroups;
 const output=path.resolve(process.argv[2]||'.sites-runtime/science-final-checks.json');await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({...result,reservedReassessment:reserved.questions,numeric:undefined,tableChecks:undefined,limits:undefined,output},null,2));
}
