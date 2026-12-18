import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {gapItems,gapFigures} from '../cloudflare/published81/gap-reading-primary.mjs';

const root=path.resolve(import.meta.dirname,'..');
const normalize=s=>s.normalize('NFKC').replace(/[\u064b-\u065f\u0670]/g,'').replace(/\s+/g,' ').trim();
function validate(q){
  assert.match(q.id,/^fresh28-gap-(?:test|supp)-g(?:3|6)-reading-/);
  assert.equal(q.options.length,4);
  assert(q.options.every(x=>typeof x==='string'&&x.trim()));
  assert.equal(new Set(q.options.map(normalize)).size,4);
  assert.equal(q.correct,0);
  assert.equal(q.options[q.correct],q.proof.expected);
  assert.equal(q.proof.kind,'text-evidence');
  assert(q.proof.excerpt.length>=40);
  assert(q.question.startsWith('اقرأ النص: «'+q.proof.excerpt+'»\n'));
  assert(q.question.endsWith('؟'));
  assert.equal(q.explanation,q.proof.evidence);
  assert(q.explanation.length>=35);
  assert(['knowledge','application','reasoning'].includes(q.cognitiveDemand));
  assert(!/[<>]/.test(q.question));
}
const old=JSON.parse(await fs.readFile(path.join(root,'docs/fresh-question-catalog-checks-20261108.json'),'utf8'));
const anchors=old.coverage.filter(x=>!x.after.eligible&&x.subject==='reading'&&['g3','g6'].includes(x.grade));
assert.equal(anchors.length,34);
assert.equal(gapItems.length,102);
assert.deepEqual(Object.keys(gapFigures),[]);
assert.equal(new Set(gapItems.map(q=>q.id)).size,102);
assert.equal(new Set(gapItems.map(q=>normalize(q.question))).size,102);
assert.equal(new Set(gapItems.map(q=>normalize(q.proof.excerpt))).size,102);
assert.deepEqual(new Set(gapItems.map(q=>q.referenceQuestionId)),new Set(anchors.map(a=>a.anchor)));
for(const a of anchors)assert.equal(gapItems.filter(q=>q.referenceQuestionId===a.anchor).length,3,a.anchor);
let rejectedMutations=0;
for(const q of gapItems){
  validate(q);
  for(const mutate of [x=>x.correct=1,x=>x.options[1]=x.options[0],x=>x.question=x.question.replace(x.proof.excerpt,'نص مفقود'),x=>x.proof.expected='مفتاح غير مطابق']){
    const bad=structuredClone(q);mutate(bad);assert.throws(()=>validate(bad));rejectedMutations++;
  }
}
const report={passed:true,recordedAt:new Date().toISOString(),questions:102,anchors:34,questionsPerAnchor:3,
  byGrade:{g3:gapItems.filter(q=>q.referenceQuestionId.includes('-g3-')).length,g6:gapItems.filter(q=>q.referenceQuestionId.includes('-g6-')).length},
  distinctEmbeddedExcerpts:102,rejectedMutations,
  cognitiveDemand:Object.fromEntries(['knowledge','application','reasoning'].map(x=>[x,gapItems.filter(q=>q.cognitiveDemand===x).length])),
  checks:['Exact gap anchor set, three records per skill','Unique IDs, stems and excerpts','Four nonempty normalized-distinct options per record','Complete excerpt retained inside every question','Wrong-key, duplicate-option, removed-excerpt and mismatched-proof mutations rejected'],
  limits:['Mechanical checks do not independently prove semantic correctness or psychometric equivalence.','Passages are newly authored finite practice material, not official past examination questions.','Editorial review is described separately; independent review and integration are performed by the parent workflow.']};
const output=path.resolve(process.argv[2]||path.join(root,'docs/gap-reading-primary-checks.json'));
await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(report));
