import assert from 'node:assert/strict';
// Source-only ablation, no HTTP or database. Read the original private packs.
import {readFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {OFFLOADED_BANK_INDEX as index} from '../cloudflare/published81/wisaa/catalog-pack-index.mjs';
import {collectCatalogBankResultAsync} from '../cloudflare/published81/wisaa/catalog-lib.mjs';


import {applyNaturalLanguageEdit as edit,compareExamVariants as review} from '../cloudflare/published81/wisaa/authored-equivalence.mjs';
import {learnerView,modelById} from '../cloudflare/published81/wisaa/catalog-lib.mjs';

import {pairedCandidates} from '../cloudflare/published81/wisaa/catalog-pairs-v19.mjs';

const root=resolve(import.meta.dirname,'../cloudflare/published81/wisaa/bank-packs/v8-1447h');
const assets=async request=>{
  const path=new URL(request.url).pathname;
  if (!/^\/__wisaa_private\/bank\/v8-1447h\/[\w-]+\.json$/.test(path)) return new Response('',{status:404});
  return new Response(await readFile(join(root,path.split('/').pop())),{headers:{'content-type':'application/json'}});
};
const env={ASSETS:{fetch:assets}}, command='أنشئ نموذج ب مختلف';
let before=0,after=0,blocked=0,used=0;
  for(const code of [...index.packRows.map(r=>r[0]),...index.embeddedFlagshipCombos])for(const semester of [1,2]) {
    const [gradeId,subjectId]=code.split('-');
    const spec={gradeId,subjectId,semester,subject:subjectId,examType:'final',edition:'1447',count:30};
    const key=code+'-'+semester;
    const {questions}=await collectCatalogBankResultAsync(env,spec);
    const left=questions.filter(q=>q.catalogItemId.includes('-a-')).map((q,i)=>({...q,points:i%3+1}));
    const right=questions.filter(q=>q.catalogItemId.includes('-b-'));
    assert.equal(left.length,10,key);assert.equal(right.length,10,key);
    const pool=await pairedCandidates(env,spec,questions);
    const original=await edit({...spec,questions:left},command,{candidatePool:right});
    const draft={...spec,sections:[{id:'sec_1',items:left}]};
    const result=await edit(draft,command,{},env);
    const held=!!learnerView(modelById('ws-'+code+'-final-s'+semester+'-a')).practiceOnly;
    if(original.comparison?.equivalent)before++;
    if(held){
      assert.equal(result.ok,false,key);
      assert.equal(result.error,code==='s3-biology'?'insufficient_distinct_items':'variant_requires_review',key);
      assert.deepEqual(result.draft,draft,key);
      blocked+=pool.length;
    }else{
      assert.equal(result.comparison?.equivalent,true,key);
      const [a,b]=result.draft.forms;
      assert.equal(review(a,b,spec).overlapCount,0,key);
      assert.equal(new Set([...a.questions,...b.questions].map(q=>q.id)).size,20,key);
      after++;
      used+=b.questions.filter(x=>x.sourceVersion==='pairs-v19').length;
    }
  }
const counts={before,after,blocked,used};
assert.deepEqual(counts,{before:13,after:156,blocked:43,used:613});
console.log(JSON.stringify(counts));
