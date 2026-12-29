// Exercise the same public generation function with locally pinned files only.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {basename} from 'node:path';
import {TF_ROWS,addTrueFalse} from '../cloudflare/published81/wisaa/catalog-tf-reserve.mjs';
import {generateWisaaQuestions} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
import {collectCatalogBankResultAsync,normAr} from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import {validateQuestionItem,normalizeGenerationSpec} from '../cloudflare/published81/wisaa/wisaa-question-validator.mjs';
const getFile=file=>readFile(new URL('../cloudflare/published81/wisaa/bank-packs/v8-1447h/'+file,import.meta.url));
const env={ASSETS:{fetch:async req=>new Response(await getFile(basename(new URL(req.url).pathname)))}};
const inventory=new Map(),slices=new Set(),stems=new Set();
for(const [grade] of TF_ROWS) {
  for(const q of JSON.parse(await getFile('tf18-'+grade+'.json')).items) {
    slices.add([grade,q.subject,q.semester].join('-'));
    assert.ok(!stems.has(normAr(q.q)),q.id);
    stems.add(normAr(q.q));inventory.set(q.id,q);
  }
}
assert.equal(inventory.size,1680);assert.equal(slices.size,168);
let checks=0;
const newPatterns=new Set();
for (const key of slices) {
  const [gradeId,subjectId,s]=key.split('-');
  const disputed=['s3-biology-1','s3-biology-2'].includes(key);
  const common={mode:'bank',gradeId,subjectId,semester:+s,examType:'final',edition:'1447',types:['true_false']};
  const mix=await generateWisaaQuestions(env,{...common,types:['mcq','true_false'],typeQuotas:{mcq:10,true_false:10},difficultyMix:{easy:30,medium:50,hard:20},count:20});
  assert.equal(mix.complete,!disputed,key); assert.equal(mix.questions.length,20,key);
  for(const type of ['mcq','true_false'])assert.equal(mix.questions.filter(q=>q.type===type).length,10,key);
  for(const [d,n] of Object.entries({easy:6,medium:10,hard:4}))assert.equal(mix.questions.filter(q=>q.difficulty===d).length,n,key);
  for(const size of [4,5,7,10,12,-1]){
    const request=size<0?{...common,count:10,edition:'1448'}:{...common,count:size};
    const result=await generateWisaaQuestions(env,request);
    const n=size<0?0:Math.min(size,10);
    assert.equal(result.questions.length,n,key);
    assert.equal(result.complete,!disputed && n===request.count,key);
    assert.equal(result.deficit,request.count-n);
    assert.equal(result.exportReady,false);
    assert.equal(result.provider.liveCallExecuted,false);
    const answers=[];
    for(const q of result.questions){
      assert.equal(q.type,'true_false');
      const item=inventory.get(q.catalogItemId);
      assert.equal(q.correctIndex,item.value?0:1);
      assert.equal(q.answerKey,item.value?'صواب':'خطأ');
      assert.ok(q.lessonAr && q.lessonAnchorId && q.explanation && !q.humanExpertVerified && q.needsHumanSmeSignoff);
      assert.ok(validateQuestionItem(q,normalizeGenerationSpec(request)).valid,q.catalogItemId);
      answers.push(+item.value);
    }
    if (size===10 && result.questions.every(q=>/-r2[89]$/.test(q.catalogItemId)))newPatterns.add(answers.join(''));
    assert.doesNotMatch(answers.join(''),/000|111/);
    assert.ok(Math.abs(2*answers.filter(Boolean).length-n)<=1,key);checks++;
  }
}
assert.equal(newPatterns.size,7,'Distinct V28/V29 binary answer patterns');
const spec={mode:'bank',gradeId:'p6',subjectId:'math',semester:1,examType:'final',types:['mcq','true_false'],edition:'1447',count:30};
const base=await collectCatalogBankResultAsync(env,spec);
const damaged={ASSETS:{fetch:async()=>{const bytes=await getFile('tf18-p6.json');bytes[10]^=1;return new Response(bytes);}}};
await assert.rejects(()=>addTrueFalse(damaged,base,spec),e=>e.code==='catalog_pack_integrity_failed');
assert.equal((await addTrueFalse(env,base,{...spec,topic:'الجبر'})).questions.length,20);
console.log(JSON.stringify({checks,dualQuota:slices.size,uniqueStems:stems.size,scopes:slices.size,pinRejection:true,customTopicIsolation:true}));
