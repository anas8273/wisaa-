// Run node scripts/audit-nafes-v37.mjs [path-to-20261108-Sites-checkout]
// No historical files are written or synthesized. This is not a replacement
// for November 26 peer decisions, remeasurement witnesses or ETEC alignment.
import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {checkPrintedScienceNumbers,checkPrintedScienceTables,checkItemLedger} from './audit-science-content-final.mjs';
import {SKILL_ENRICHMENT_DATA as meta,OUTCOME_CATALOG as codes} from '../cloudflare/published81/skill-enrichment-data.js';
import {reviewedOptionEvidence as feedback} from '../cloudflare/published81/reviewed-distractors.mjs';
import {readingOptionEdits} from '../cloudflare/published81/reading-option-balance.mjs';
import {DOMAIN_GROUP_ALIASES} from '../cloudflare/published81/round3-skill-completion.mjs';
import {mathOutcomeCoverageCatalog} from '../cloudflare/published81/math-outcome-coverage.mjs';

const root=resolve(import.meta.dirname,'..'), archive=process.argv[2];
const sha=b=>createHash('sha256').update(Buffer.isBuffer(b)?b:JSON.stringify(b)).digest('hex');
const raw=path=>readFileSync(join(root,path));
const result={kind:'source-assembly',externalCertification:false,originalAuditsClosed:false,subjects:{},historical:null,missingRecords:['reassessment-drafts/items.json','reassessment-drafts/answer-checks.json','remeasure/individual-feedback-peer.json','reading/reviewed-fingerprints.json','remeasure-77/evidence/alignment.json']};
const {outputFiles}=await build({
 stdin:{resolveDir:root,contents:`import './cloudflare/published81/modules/growth-entry.js';
 import {nafsQuestionBank as questions,nafsActivityBank as units} from './cloudflare/published81/modules/worker-v46.js';
 import {registerAdditionalQuestions} from './cloudflare/published81/question-variety.mjs';
 registerAdditionalQuestions(questions,units);export {questions};`},
 bundle:true,platform:'node',format:'esm',write:false,plugins:[{name:'audit',setup(b){
   b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'mock'}));
   b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:'export const env={};'}));
 }}]
});
const {questions}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const byId=new Map(questions.map(q=>[q.id,q]));
assert.equal(byId.size,questions.length);
const passages=Object.assign({},...['content','practice-extension','supplemental-questions','questions','activities','games-data','reassessment'].map(f=>JSON.parse(raw('static-snapshot/assets/'+f+'.json')).passages));
const skills=new Set();
function checkItem(q){
 assert.ok(q.question?.trim()&&q.explanation?.trim(),q.id);
 assert.equal(q.options.length,4,q.id);
 assert.equal(new Set(q.options.map(x=>x.trim().normalize('NFKC'))).size,4,q.id);
 assert.ok(Number.isInteger(q.correct)&&q.options[q.correct]?.trim(),q.id);
 const notes=feedback[q.id];
 if(notes){
  assert.deepEqual(notes.options,q.options,q.id);
  assert.equal(notes.correct,q.correct,q.id);
  assert.equal(notes.reasons.length,4,q.id);
  assert.ok(notes.reasons.every(x=>x.trim()),q.id);
 }else assert.ok(q.generation,q.id);
}
const example=questions.find(q=>feedback[q.id]);
assert.throws(()=>checkItem({...example,correct:(example.correct+1)%4}),assert.AssertionError);
assert.throws(()=>checkItem({...example,options:Array(4).fill('مكرر')}),assert.AssertionError);
result.mutationsRejected=2;
for(const q of questions){
 const row=result.subjects[q.subject]??={items:0,depth:0,reserved:0,passages:0};
 row.items++;if(q.origin==='authored-depth-practice')row.depth++;
 if(q.reservedForReassessment)row.reserved++;
 if(q.passage){assert.ok(passages[q.passage]?.body,q.id);row.passages++;}
 checkItem(q);
 if(feedback[q.id])row.optionFeedback=(row.optionFeedback||0)+1;
 skills.add([q.grade,q.subject,q.skill].join('/'));
}
assert.deepEqual([...skills].sort(),Object.keys(meta).sort());
const pending=[];
for(const key of skills){
 const a=meta[key].alignment;
 assert.ok(a&&a.officialApproval!==true,key);
 if(a.provenanceKind==='pending-specialist-candidate')pending.push(key);
 if(a.catalogCode){const c=codes[a.catalogCode];assert.equal(a.title,c?.title,key);assert.equal(a.page,c?.page,key);}
}
assert.equal(skills.size,310);
assert.equal(Object.values(meta).filter(m=>m.remeasure77).length,77);
result.alignment={skills:skills.size,remeasure:Object.values(meta).filter(m=>m.remeasure77).length,pendingSpecialist:pending.sort(),independentlyConfirmed:false};
const science=questions.filter(q=>q.subject==='science');
result.sciencePrinted={numeric:checkPrintedScienceNumbers(science).length,tables:checkPrintedScienceTables(science).length};
if(archive){
 const ledger=(name,pin)=>{
   const bytes=readFileSync(join(archive,'docs/quality/'+name+'-20261108.json'));
   assert.equal(sha(bytes),pin,name);return JSON.parse(bytes);
 };
 const sci=ledger('science-review','ab303e61a241255fdfcf81f4c81fd04555ffb399614eec3eb94938b13e9cfbf1');
 const read=ledger('reading-review','eedab9fc1ab3123f0db23510267a560ce79c812ccfcc26894a232b83b33e68ad');
 const math=ledger('math-review','98bc2034c6949289609284c75b2bf2f61ef2aaa7a4840866d854d291743ea475');
 const gap=ledger('math-outcome-coverage','19e7b07077ed1baf8ab1f11d7d8d5f1d95b3524507db3e4ec4b6980610119625');
 for(const r of sci.references)assert.equal(sha(readFileSync(join(archive,r.path))),r.sha256,r.path);
 const classic=science.filter(q=>q.origin!=='authored-depth-practice');
 checkItemLedger(classic,sci,classic.filter(q=>q.reservedForReassessment).map(q=>q.id));
 for(const r of read.passages)assert.equal(sha(passages[r.id].body),r.bodySha256,r.id);
 let revised=0;
 for(const r of read.items){
   const q=byId.get(r.id),before=readingOptionEdits[r.id]?.before;
   if(before)revised++;
   const projection={id:q.id,grade:q.grade,subject:q.subject,skill:q.skill,question:q.question,options:before||q.options,correct:q.correct,explanation:q.explanation,passage:q.passage||null,passageBody:q.passage?passages[q.passage]?.body:null,stimulus:q.stimulus||null};
   assert.equal(sha(projection),r.reviewedContentSha256,q.id);
   assert.equal(projection.options[q.correct],r.reviewedAnswer,q.id);
 }
 const oldAlt=new Map([['fresh28-gap-test-g3-math-32-vertices','مضلع له خمسة أضلاع وخمسة رؤوس.'],['fresh28-gap-supp-g3-math-004-unit-count','الشكل مؤلف من 8 مربعات وحدة: صفان من ثلاثة وصف من اثنين.']]);
 let originalGroups=0;
 for(const r of math.items){
   const q=byId.get(r.id);
   const aliases=DOMAIN_GROUP_ALIASES[q.grade+'/'+q.subject]||{};
   if(q.group!==r.group){assert.equal(aliases[r.group],q.group,q.id);originalGroups++;}
   const stimulus=oldAlt.has(q.id)?{...q.stimulus,alt:oldAlt.get(q.id)}:q.stimulus||null;
   const projection={id:q.id,grade:q.grade,subject:q.subject,question:q.question,options:q.options,correct:q.correct,explanation:q.explanation,hint:q.hint||null,skill:q.skill,group:r.group,passage:q.passage||null,stimulus};
   assert.equal(sha(projection),r.contentSha256,q.id);assert.equal(q.options[q.correct],r.answer,q.id);
 }
 for(const r of gap.records)assert.equal(sha(mathOutcomeCoverageCatalog.questions.find(q=>q.id===r.id)),r.contentSha256,r.id);
 result.historical={ledgers:4,science:sci.items.length,reading:read.items.length,readingPriorOptions:revised,math:math.items.length,priorMathGroups:originalGroups,priorMathAlts:2,mathGapSubset:gap.records.length};
}
result.bankSha256=sha(questions);
console.log(JSON.stringify(result,null,2));
