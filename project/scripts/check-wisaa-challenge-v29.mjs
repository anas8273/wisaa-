// Cross-check each delivered option against the original pinned source keys.
// This is deliberately independent of the matching plan and its stored keys.
// Usage: node scripts/check-wisaa-challenge-v29.mjs
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {basename} from 'node:path';
import {MODELS,normAr} from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import {bankCandidates} from '../cloudflare/published81/wisaa/catalog-reserve.mjs';
import {addTrueFalse} from '../cloudflare/published81/wisaa/catalog-tf-reserve.mjs';
import {pairedCandidates} from '../cloudflare/published81/wisaa/catalog-pairs-v19.mjs';
import {generateWisaaQuestions} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
import {validateQuestionItem,normalizeGenerationSpec} from '../cloudflare/published81/wisaa/wisaa-question-validator.mjs';
import {isPracticeScope} from '../cloudflare/published81/wisaa/curriculum-scope-v19.mjs';

function environment(tamper=false) {
  return {ASSETS:{fetch:async req=>{
    const filename=basename(new URL(req.url).pathname);
    const bytes=await readFile(new URL('../cloudflare/published81/wisaa/bank-packs/v8-1447h/'+filename,import.meta.url));
    if(tamper&&filename==='challenge29.json')bytes[17]^=1;
    return new Response(bytes);
  }}};
}
const env=environment();
const summary={scopes:0,readyForReview:0,practiceOnly:0,independent:0,newlyAuthored:0,compound:0,
  sameUnit:0,applicationOrAnalysis:0,independentInReviewScopes:0,compoundInReviewScopes:0,humanCalibrated:false,official:false};
const courses=[...new Set(MODELS.filter(m=>m.examType==='final').map(m=>m.gradeId+'-'+m.subject))];
const allIds=new Set();
for (const code of courses) for (const semester of [1,2]) {
  const [gradeId,subjectId]=code.split('-');
  const common={mode:'bank',gradeId,subjectId,semester,examType:'final',types:['mcq'],edition:'1447'};
  const query={...common,count:20,difficulty:'hard'};
  const original={...common,count:30};
  const sourceSpec=normalizeGenerationSpec(original);
  const pool=await bankCandidates(env,original,sourceSpec);
  const binary=await addTrueFalse(env,pool,{...sourceSpec,types:['mcq','true_false']});
  const alternatives=await pairedCandidates(env,original,pool.questions);
  const sources=new Map([...binary.questions,...alternatives].map(q=>[q.catalogItemId,q]));
  const result=await generateWisaaQuestions(env,query), held=isPracticeScope(query);
  assert.ok(result.ok && !result.exportReady && !result.provider.liveCallExecuted);
  const expectedHeld = (semester===2&&['s1-biology','s1-critical','s3-digital'].includes(code))||(semester===1&&code==='s3-reading')||code==='s3-biology'||code==='s2-business'||code==='s3-business'||(semester===2&&['s2-chemistry','s3-chemistry'].includes(code));
  assert.equal(held,expectedHeld,code+'-'+semester);
  assert.equal(result.complete,!held,code);
  assert.equal(result.questions.length,20);
  assert.equal(result.challengeCoverage.calibrated,false);
  assert.equal(result.quality.acceptedCriticalErrors.length,0);
  const used=new Set(),stems=new Set(),histogram=[0,0,0,0];
  function unique(q){
    const id=q.catalogItemId,stem=normAr(q.stem);
    assert.ok(!used.has(id)&&!stems.has(stem),id);
    used.add(id);stems.add(stem);
  }
  for(const q of result.questions) {
    const id=q.catalogItemId;
    assert.ok(!allIds.has(id),id);allIds.add(id);
    assert.equal(q.difficulty,'hard');
    assert.equal(q.type,'mcq');
    assert.equal(q.options[q.correctIndex].text,q.answerKey);
    assert.equal(q.options[q.correctIndex].id,q.correctOptionId);
    histogram[q.correctIndex]++;
    const checked=validateQuestionItem(q,normalizeGenerationSpec(query));
    assert.ok(checked.valid,id+' '+checked.criticalErrors);
    if(q.sourceVersion!=='compound-v29'){
      unique(q);summary.independent++;
      if(!held)summary.independentInReviewScopes++;
      if(q.sourceVersion==='authored-v29'){
        summary.newlyAuthored++;
        const anchor=sources.get(q.lessonAnchorId);
        assert.ok(anchor&&anchor.lessonId&&anchor.unitId);
        assert.equal(q.lessonId,anchor.lessonId);
        assert.equal(q.unitId,anchor.unitId);
        assert.ok(q.stem.length<=260);
        assert.equal(new Set(q.options.map(o=>o.text)).size,4);
        assert.equal(q.humanExpertVerified,false);
        assert.equal(q.difficultyCalibration,'editorial_estimate_only');
      }else{
        const row=sources.get(id);
        assert.equal(row.difficulty,'hard');
        assert.equal(row.stem,q.stem);
        assert.equal(row.answerKey,q.answerKey);
      }
      continue;
    }
    summary.compound++;
    if(!held)summary.compoundInReviewScopes++;
    assert.equal(q.challengeParts.length,2);
    assert.equal(q.humanExpertVerified,false);
    assert.equal(q.eligibleForSkillAnalysis,false);
    assert.equal(q.difficultyCalibration,'editorial_estimate_only');
    const parts=q.challengeParts.map(id=>sources.get(id));
    for(const item of parts){
      assert.ok(item&&item.semester===semester&&item.gradeId===gradeId&&item.subject===subjectId);
      assert.equal(item.edition,'1447');
      assert.ok(q.stem.includes(item.stem));
      assert.ok(q.explanation.includes(item.explanation));
      unique(item);
    }
    if(parts[0].unitId&&parts[0].unitId===parts[1].unitId)summary.sameUnit++;
    if(parts.some(a=>['apply','analyze'].includes(a.bloom)))summary.applicationOrAnalysis++;
    assert.ok(parts.some(a=>['medium','hard'].includes(a.difficulty)));
    const en=subjectId==='english';
    function answerSet(item){
      const texts=en&&item.type==='true_false'?['True','False']:item.options.map(x=>x.text);
      return [texts,texts[item.correctIndex]];
    }
    const [left,keyL]=answerSet(parts[0]),[right,keyR]=answerSet(parts[1]);
    const join=(a,b)=>(en?'(1) ':'(أ) ')+a+(en?'   (2) ':'   (ب) ')+b;
    const possible=new Map(left.flatMap(a=>right.map(b=>[join(a,b),Number(a===keyL)*2+Number(b===keyR)])));
    assert.equal(q.answerKey,join(keyL,keyR),id);
    assert.deepEqual(q.options.map(o=>possible.get(o.text)).sort(),[0,1,2,3]);
  }
  assert.deepEqual(histogram,[5,5,5,5]);
  summary.scopes++;
  if(held)summary.practiceOnly++;else summary.readyForReview++;
}
assert.equal(summary.scopes,168);
assert.equal(summary.readyForReview,156);
assert.equal(summary.practiceOnly,12);
assert.equal(summary.independent+summary.compound,3360);
assert.equal(summary.newlyAuthored,242);
assert.equal(summary.sameUnit,summary.compound);
assert.equal(summary.independent,983);
const base={mode:'bank',gradeId:'p4',subjectId:'math',semester:1,examType:'final',edition:'1447',types:['mcq'],count:20,difficulty:'hard'};
for (const extra of [{edition:'1448'},{topic:'جمع الأعداد'},{lessonId:'lesson-outside-scope'},{difficulty:'medium'},{difficultyMix:{easy:30,medium:50,hard:20},difficulty:'mixed'}]){
  const r=await generateWisaaQuestions(env,{...base,...extra});
  assert.ok(!r.questions.some(q=>q.challengeParts||q.sourceVersion==='authored-v29'));
}
const extra=await generateWisaaQuestions(env,{...base,count:21});
assert.ok(!extra.complete&&extra.deficit===1);
await assert.rejects(()=>bankCandidates(environment(true),base,normalizeGenerationSpec(base)),e=>e.code==='catalog_pack_integrity_failed');
console.log(JSON.stringify(summary));
