import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {startIndependentForms,compareExamVariants} from '../cloudflare/published81/wisaa/authored-equivalence.mjs';
import {OFFLOADED_BANK_INDEX as index} from '../cloudflare/published81/wisaa/catalog-pack-index.mjs';
import {isPracticeScope} from '../cloudflare/published81/wisaa/curriculum-scope-v19.mjs';
import {validateQuestionRecord} from '../cloudflare/published81/wisaa/content-engine.mjs';
import {PAIR_ROWS} from '../cloudflare/published81/wisaa/catalog-pairs-index.mjs';
const root=new URL('../cloudflare/published81/wisaa/bank-packs/v8-1447h/',import.meta.url);
const env={ASSETS:{fetch:async r=>new Response(readFileSync(new URL(new URL(r.url).pathname.split('/').at(-1),root)))}};
const ids=new Set(),stems=new Set(),held=[],results=[];
for(const course of [...index.packRows.map(r=>r[0]),...index.embeddedFlagshipCombos])for(const semester of [1,2]){
 const [gradeId,subjectId]=course.split('-');
 const input={gradeId,subjectId,semester,edition:'1447',examType:'final',totalPoints:23.5,count:10};
 assert.equal((await startIndependentForms(env,{...input,edition:'1448'})).ok,false);
 const label=course+'-'+semester;
 for(const count of [5,10]){
  const r=await startIndependentForms(env,{...input,count});
  assert.equal(r.ok,!isPracticeScope(input),label);
  if(!r.ok){if(count===10)held.push(label);continue}
  assert.equal(r.exportReady,false);
  assert.equal(r.available,10);
  const [a,b]=r.forms;
  assert.ok(compareExamVariants(a,b,input).equivalent);
  assert.equal(r.comparison.overlapCount,0);
  assert.equal(new Set([...a.questions,...b.questions].map(q=>q.stem)).size,2*count);
  for(const f of r.forms){
   assert.equal(f.questions.length,count);
   assert.equal(f.questions.reduce((s,q)=>s+q.points,0),23.5);
   for(const q of f.questions){
    assert.equal(q.options[q.correctIndex].text,q.answerKey);
    assert.equal(q.correctOptionId,q.options[q.correctIndex].id);
    assert.equal(q.edition,'1447');assert.ok(q.needsHumanReview);
    if(count===10 && q.sourceVersion==='pairs-v19'){
     assert.ok(validateQuestionRecord(q).valid,q.id);
     assert.ok(!ids.has(q.id)&&!stems.has(q.stem),q.id);ids.add(q.id);stems.add(q.stem);
    }
   }
  }
  results.push(label+'-'+count);
 }
}
assert.equal(ids.size,PAIR_ROWS.reduce((s,a)=>s+a[3],0));assert.equal(held.length,2);assert.equal(results.length,332);
console.log(JSON.stringify({pairs:results.length,held,alternatives:ids.size,edition1448Blocked:168}));
