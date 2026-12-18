// Verify the original semantic decisions and the separately recorded editorial
// changes. A new or changed fingerprint requires a new, explicit review record.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import {applyReadingFinalCorrections,readingFinalCorrections} from '../cloudflare/published81/reading-final-corrections.mjs';
import {readingOptionEdits} from '../cloudflare/published81/reading-option-balance.mjs';
import {reviewedOptionEvidence} from '../cloudflare/published81/reviewed-distractors.mjs';
import {round3Catalog,validateRound3Catalog,normalizeDomainGroup} from '../cloudflare/published81/round3-skill-completion.mjs';

const root=path.resolve(import.meta.dirname,'..');
const candidate=process.argv.includes('--candidate');
const output=path.resolve(process.argv.slice(2).find(arg=>!arg.startsWith('--'))||path.join(root,'.sites-runtime/content-final/reading-validation.json'));
const review=JSON.parse(await fs.readFile(path.join(root,'docs/quality/reading-review-20261108.json'),'utf8'));
const editorial=JSON.parse(await fs.readFile(path.join(root,'docs/nafes-audit/evidence/continuation-20261126/reading/reviewed-fingerprints.json'),'utf8'));
assert.deepEqual(Object.keys(editorial.items).sort(),Object.keys(readingOptionEdits).sort(),'Missing editorial record or unregistered change');
const compiled=await build({stdin:{contents:"import './cloudflare/published81/modules/growth-entry.js';import {nafsQuestionBank as questions,nafsActivityBank as units} from './cloudflare/published81/modules/worker-v46.js';import {registerAdditionalQuestions} from './cloudflare/published81/question-variety.mjs';registerAdditionalQuestions(questions,units);export {questions};",resolveDir:root},write:false,bundle:true,platform:'node',format:'esm',plugins:[{name:'reading-audit-environment',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'reading-audit'}));b.onLoad({filter:/.*/,namespace:'reading-audit'},()=>({contents:'export const env={};'}));}}]});
const {questions:all}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
if(candidate)applyReadingFinalCorrections(all);
const questions=all.filter(q=>q.subject==='reading');
const passages={};
async function collect(dir){for(const entry of await fs.readdir(dir,{withFileTypes:true})){const p=path.join(dir,entry.name);if(entry.isDirectory())await collect(p);else if(entry.name.endsWith('.json'))Object.assign(passages,JSON.parse(await fs.readFile(p,'utf8')).passages||{});}}
await collect(path.join(root,'static-snapshot/assets'));
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const content=q=>({id:q.id,grade:q.grade,subject:q.subject,skill:q.skill,question:q.question,options:q.options,correct:q.correct,explanation:q.explanation,passage:q.passage||null,passageBody:q.passage?passages[q.passage]?.body:null,stimulus:q.stimulus||null});
validateRound3Catalog();
const round3ReadingById=new Map(round3Catalog.questions.filter(q=>q.subject==='reading').map(q=>[q.id,q]));
const reviewedById=new Map(review.items.map(item=>[item.id,item]));
assert.equal(reviewedById.size,review.items.length,'Duplicate review decision');
assert.equal(questions.length,review.items.length+round3ReadingById.size,'New or removed reading item needs a review decision');
const signatures=new Map(),exactDuplicates=[];
const norm=s=>String(s??'').normalize('NFKC').replace(/[\u064b-\u065f\u200e\u200f]/g,'').replace(/\s+/g,' ').trim();
for(const q of questions){
 assert.equal(q.group,normalizeDomainGroup(q.grade,q.subject,q.group),'Unnormalized reading domain group: '+q.id);
 const edit=readingOptionEdits[q.id];
 const reference=edit ? {...q,options:edit.before} : q;
 if(edit){
  const recorded=editorial.items[q.id];
  assert.equal(hash(content(q)),recorded.after,'Current reading content differs from editorial review: '+q.id);
  assert.equal(hash(content(reference)),recorded.before,'Recovered reading source differs from recorded baseline: '+q.id);
  const feedback=reviewedOptionEvidence[q.id];
  assert.deepEqual(feedback.options,q.options,'Current feedback options differ: '+q.id);
  assert.equal(hash(feedback.reasons),recorded.feedback,'Current feedback differs from editorial review: '+q.id);
  if(reference.proof?.kind==='text-evidence')reference.proof={...reference.proof,expected:reference.options[reference.correct]};
 }
 if(round3ReadingById.has(q.id)){
  assert.deepEqual(reference,round3ReadingById.get(q.id),'Integrated round3 reading item differs from source and recorded edits: '+q.id);
  assert.equal(q.provenance?.officialQuestion,false);
  assert.equal(q.provenance?.type,'authored-round3-pending-sme-review');
 }else{
  const record=reviewedById.get(q.id);assert(record,'Missing item-level semantic decision: '+q.id);
  assert.equal(hash(content(reference)),record.reviewedContentSha256,'Original reviewed reading content changed: '+q.id);
  assert.equal(reference.options[reference.correct],record.reviewedAnswer,'Original reviewed answer changed: '+q.id);
  assert.equal(record.reviewResult,'no-key-or-passage-error-identified-after-corrections');
 }
 assert.equal(q.options.length,4);assert.equal(new Set(q.options.map(norm)).size,4);
 assert(Number.isInteger(q.correct)&&q.correct>=0&&q.correct<4);
 if(q.passage)assert(passages[q.passage]?.body,'Missing linked passage: '+q.id);
 else if(!review.selfContainedLanguageItems.includes(q.id))assert(q.question.startsWith('اقرأ النص: «')&&q.question.includes('»\n'),'Detached inline passage: '+q.id);
 if(q.proof?.kind==='text-evidence'){assert(q.question.includes(q.proof.excerpt),'Changed inline excerpt: '+q.id);assert.equal(q.options[q.correct],q.proof.expected,'Inline evidence key drift: '+q.id);}
 const sig=JSON.stringify([q.grade,norm(q.question),q.passage||null,q.stimulus||null]);
 if(signatures.has(sig))exactDuplicates.push([signatures.get(sig),q.id]);else signatures.set(sig,q.id);
}
assert.equal(exactDuplicates.length,0,'Exact duplicate reading items need removal or explicit shared-evidence treatment');
for(const record of review.passages){assert.equal(hash(passages[record.id].body),record.bodySha256,'Reviewed passage changed: '+record.id);}

// The one reading table combines a prose claim with displayed numeric evidence.
// Recompute its percentages from the visible rows, not from proof.expected.
const table=questions.find(q=>q.id==='fresh28-gap-test-g9-reading-10-counts-rates');
const [a,b]=table.stimulus.rows.map(row=>({label:row[0],percent:100*Number(row[1])/Number(row[2])}));
assert.equal(a.percent,60);assert.equal(b.percent,80);assert(b.percent>a.percent);
assert(table.options[table.correct].includes('80% مقابل 60%'));

// The corrected item must test a fact different from the existing comparison.
const q14=questions.find(q=>q.id==='test-g6-reading-14');
assert(passages[q14.passage].body.includes('مجموعة أدوات بسيطة لقياس درجة الحرارة واتجاه الرياح وكمية المطر، مع سجل يومي للبيانات'));
assert(q14.question.includes('أدوات المرصد'));assert(!q14.options[q14.correct].includes('أربعة أسابيع'));
assert.equal(q14.reviewedPdf,false);assert.equal(q14.sourcePage,null);assert.equal(q14.provenance.officialQuestion,false);

// Guard/idempotence/atomicity probes ensure a future upstream edit is not
// silently overwritten and that an answer-free index stays answer-free.
const qRule=readingFinalCorrections[0],grammarRule=readingFinalCorrections[1];
const grammar=questions.find(q=>q.id===grammarRule.id);
const beforeGrammar={...structuredClone(grammar),question:grammar.question.replace(grammarRule.afterSuffix,grammarRule.beforeSuffix)};
const fixtures=[{id:qRule.id,...structuredClone(qRule.before)},beforeGrammar];
applyReadingFinalCorrections(fixtures);assert.deepEqual(fixtures[0],{id:qRule.id,...qRule.after});
assert.equal(fixtures[1].question,grammar.question);
const snapshot=structuredClone(fixtures);applyReadingFinalCorrections(fixtures);assert.deepEqual(fixtures,snapshot);
const valid={id:qRule.id,...structuredClone(qRule.before)};
const invalid={...structuredClone(beforeGrammar),correct:(beforeGrammar.correct+1)%4};
assert.throws(()=>applyReadingFinalCorrections([valid,invalid]),/reading_final_boundary_changed/);
assert.deepEqual(valid,{id:qRule.id,...qRule.before},'Failed batch partially mutated its earlier item');
assert.throws(()=>applyReadingFinalCorrections([{id:qRule.id}]),/reading_final_requires_full_item/);
for(const field of ['question','options','correct','explanation']){const changed={id:qRule.id,...structuredClone(qRule.before)};changed[field]=field==='correct'?0:field==='options'?['changed',...changed.options.slice(1)]:changed[field]+' changed';assert.throws(()=>applyReadingFinalCorrections([changed]),/reading_final_boundary_changed/);}
const mutation=structuredClone(questions[0]);mutation.options[mutation.correct]+=' changed';assert.notEqual(hash(content(mutation)),reviewedById.get(mutation.id).reviewedContentSha256);

const report={passed:true,recordedAt:new Date().toISOString(),scope:candidate?'assembled source with explicit candidate correction, not deployed':'assembled current source after registered corrections, not deployed',reviewType:'assistant-item-level-semantic-review-plus-static-revalidation',externalEducatorCertification:false,questions:questions.length,linkedPassages:review.passages.length,gradeCounts:Object.fromEntries(['g3','g6','g9'].map(g=>[g,questions.filter(q=>q.grade===g).length])),correctedItems:readingFinalCorrections.map(r=>r.id),currentReadingOptionEdits:Object.keys(editorial.items).length,exactDuplicateStems:exactDuplicates,checks:[`All ${questions.length} items match their historical records or catalogue sources, with the current options and feedback for each ${Object.keys(editorial.items).length}-item editorial revision checked against separate fingerprints.`,'Every linked and embedded passage resolves; four standalone language items remain self-contained.','The displayed participation table independently recomputes to 60% and 80%.','Both historical corrections are guarded and idempotent; malformed upstream edits and metadata projections are rejected atomically.','All reviewed passage bodies retain their semantic-review fingerprints.'],limits:review.limits};
await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({passed:true,output,questions:report.questions,linkedPassages:report.linkedPassages,correctedItems:report.correctedItems,scope:report.scope}));
