// Exercise the actual teacher-facing hard route across both semesters.
// Measures are editorial warning signals, never claims of human calibration.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {basename} from 'node:path';
import {MODELS} from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import {bankCandidates} from '../cloudflare/published81/wisaa/catalog-reserve.mjs';
import {addTrueFalse} from '../cloudflare/published81/wisaa/catalog-tf-reserve.mjs';
import {pairedCandidates} from '../cloudflare/published81/wisaa/catalog-pairs-v19.mjs';
import {addChallenges} from '../cloudflare/published81/wisaa/catalog-challenge-v29.mjs';
import {normalizeGenerationSpec} from '../cloudflare/published81/wisaa/wisaa-question-validator.mjs';
import {generateWisaaQuestions} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
const env={ASSETS:{fetch:async req=>new Response(readFileSync(new URL(
  '../cloudflare/published81/wisaa/bank-packs/v8-1447h/'+basename(new URL(req.url).pathname),import.meta.url)))}};
const clean=s=>s.toLowerCase().replace(/[ً-ٰٟـ]/gu,'').replace(/[إأآ]/gu,'ا');
function leak(stem,answer) {
  if(answer.length<=3)return false;
  const phrase=clean(answer).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  return new RegExp('(?<![\\p{L}\\p{N}_])'+phrase+'(?![\\p{L}\\p{N}_])','u').test(clean(stem));
}
assert.ok(leak('أصبحَ قاضٍ بينهما','قاضٍ'));
assert.ok(!leak('أوراقٌ وكتبه','كُتُب'));
const counts={scopes:0,sourceItems:0,choiceItems:0,additionalItems:0,additionalLengthFlags:0,compound:0,sameLesson:0,long:0,duplicateKeys:0,crossHints:0,staleRejected:0};
const unique=new Set();
for (const key of new Set(MODELS.filter(m=>m.examType==='final').map(m=>m.gradeId+'-'+m.subject))) {
  const [gradeId,subjectId]=key.split('-');
  for (const semester of [1,2]){
    const body={gradeId,subjectId,semester,examType:'final',edition:'1447',mode:'bank',types:['mcq'],count:30};
    const spec=normalizeGenerationSpec(body);
    const base=await bankCandidates(env,body,spec);
    const binary=await addTrueFalse(env,base,{...spec,types:['mcq','true_false']});
    const paired=await pairedCandidates(env,body,base.questions);
    const pool=new Map();
    for (const q of binary.questions.concat(paired)){
      const id=q.catalogItemId;
      assert.ok(!unique.has(id),id);
      unique.add(id);pool.set(id,q);counts.sourceItems++;
      assert.equal(q.options[q.correctIndex].text,q.answerKey,id);
      if(q.type!=='mcq')continue;
      counts.choiceItems++;
      if(!/^ws-(extra18|pair19)-/.test(id))continue;
      counts.additionalItems++;
      const maxWrong=Math.max(...q.options.filter((_,i)=>i!==q.correctIndex).map(o=>o.text.length));
      if(q.answerKey.length>2*maxWrong)counts.additionalLengthFlags++;
    }
    const query={...body,count:20,difficulty:'hard'};
    const result=await generateWisaaQuestions(env,query);
    assert.equal(result.questions.length,20);
    const used=new Set();
    for (const q of result.questions){
      const ids=q.challengeParts||[q.catalogItemId];
      for(const id of ids){assert.ok(!used.has(id),id);used.add(id);}
      if(!q.challengeParts)continue;
      const [a,b]=ids.map(id=>pool.get(id));
      assert.ok(a&&b&&a!==b);
      assert.match(q.catalogItemId,/^ws-challenge31-/);
      assert.ok(a.unitId && a.unitId===b.unitId,q.catalogItemId);
      counts.compound++;
      if(a.lessonId && a.lessonId===b.lessonId)counts.sameLesson++;
      if(q.stem.length>260)counts.long++;
      if(clean(a.answerKey)===clean(b.answerKey))counts.duplicateKeys++;
      if(leak(a.stem,b.answerKey)||leak(b.stem,a.answerKey))counts.crossHints++;
    }
    if(!counts.staleRejected){
      const hard=normalizeGenerationSpec(query);
      assert.ok((await addChallenges(env,base,hard)).questions.some(q=>q.challengeParts));
      for(const edit of [q=>q.unitId+='!',q=>q.lessonId+='!',q=>q.stem+='!',q=>q.correctIndex=(q.correctIndex+1)%4,q=>q.options.reverse(),q=>q.difficulty='easy'===q.difficulty?'medium':'easy']){
        const stale=structuredClone(base);
        edit(stale.questions[0]);
        assert.equal(await addChallenges(env,stale,hard),stale);
        counts.staleRejected++;
      }
    }
    counts.scopes++;
  }
}
console.log(JSON.stringify(counts));
assert.equal(counts.scopes,168);
assert.ok(counts.additionalItems>=1500);
assert.equal(counts.additionalLengthFlags,0);
assert.equal(counts.compound,2377);
assert.ok(counts.sameLesson>=1586);
assert.equal(counts.long,0);
assert.equal(counts.duplicateKeys,0);
assert.equal(counts.crossHints,0);
assert.equal(counts.staleRejected,6);
