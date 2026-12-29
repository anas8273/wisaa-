// No provider, account or network. Use verified pack bytes and the real workflow.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {basename} from 'node:path';
import {MODELS} from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import {generateWisaaQuestions} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
import {unifiedSearchHub,primeTeacherSearch} from '../cloudflare/published81/wisaa/wisaa-search-engine.mjs';
import {validateQuestionItem,normalizeGenerationSpec} from '../cloudflare/published81/wisaa/wisaa-question-validator.mjs';
const env={ASSETS:{async fetch(r) {
  const file=basename(new URL(r.url).pathname);
  const data=await readFile(new URL('../cloudflare/published81/wisaa/bank-packs/v8-1447h/'+file,import.meta.url));
  return new Response(data,{headers:{'content-type':'application/json'}});
}}};
const phrase='اختبار نهائي علوم رابع ف١ ٢٠ سؤال';
unifiedSearchHub('تهيئة الفهرس');
await primeTeacherSearch(env,phrase);
const result=unifiedSearchHub(phrase);
assert.ok(result.availableScopedItems>=20);
assert.equal(result.countDeficit,0);
const requests=[...new Set(MODELS.filter(m=>m.examType==='final').map(m=>m.gradeId+':'+m.subject))];
const mix={easy:30,medium:50,hard:20};
const cases={mcq20:{},balance5:{difficultyMix:mix,count:5},balance10:{difficultyMix:mix,count:10},balance20:{difficultyMix:mix},tooMany:{count:21},hard:{difficulty:'hard'},mixedTypes:{types:['mcq','true_false'],typeQuotas:{mcq:10,true_false:10}},nextEdition:{edition:'1448'}};
const counts={},gaps=[];
for(const [test,extra] of Object.entries(cases)) {
  const tally=counts[test]={scopes:0,complete:0,partial:0,empty:0,unresolved:0,questions:0};
  for (const code of requests) for(const semester of [1,2]) {
    const [gradeId,subjectId]=code.split(':');
    const body={mode:'bank',gradeId,subjectId,examType:'final',semester,count:20,types:['mcq'],edition:'1447',...extra};
    const r=await generateWisaaQuestions(env,body), n=r.questions.length;
    assert.ok(r.ok && r.source==='catalog_bank',JSON.stringify([test,body,r.source,r.note]));
    assert.equal(r.provider.liveCallExecuted,false);
    assert.equal(r.exportReady,false);
    assert.equal(r.matchedCount,n);
    assert.equal(r.requestedCount,body.count);
    assert.equal(r.deficit,body.count-n);
    assert.equal(r.draft.missingCount,r.deficit);
    assert.equal(r.isPartial,!r.complete);
    assert.equal(r.coverageSufficient,r.complete);
    assert.equal(r.coverageGapStatus,r.complete?'PROVEN_COMPLETE':n?'PARTIAL':'OPEN');
    assert.equal(new Set(r.questions.map(q=>q.catalogItemId)).size,n);
    if (!r.complete) {
      assert.doesNotMatch(r.note,/تم التجميع الدقيق/);
      gaps.push([test,code,semester,n,r.deficit,r.planCheck.missingDifficulties.map(x=>x.difficulty+'='+x.missing),r.quality.acceptedCriticalErrors.flatMap(x=>x.codes)]);
    }
    if (test==='mcq20') assert.equal(n,20);
    if (test==='nextEdition') assert.equal(n,0);
    if (r.deficit) assert.equal(r.teacherActionOptions.find(a=>a.action==='authorised_verified_completion')?.deficit,r.deficit);
    if (r.complete) assert.ok(r.planCheck.complete && !r.teacherActionOptions.some(a=>a.deficit));
    for (const q of r.questions) {
      assert.ok(q.gradeId===gradeId && q.subject===subjectId && q.semester===semester && q.examType===body.examType);
      assert.ok(body.types.includes(q.type));
      if (test==='hard') assert.equal(q.difficulty,'hard');
    }
    tally.scopes++; tally.questions+=n;
    if (r.complete) tally.complete++; else if (!n) tally.empty++; else if(r.deficit) tally.partial++; else tally.unresolved++;
  }
}
const wrong=validateQuestionItem({type:'mcq',stem:'اختر Which resource is renewable in this exercise?',options:['أ','ب','ج','د'],answerKey:'أ'},normalizeGenerationSpec({subjectId:'digital',language:'ar',types:['mcq'],count:1}));
assert.ok(wrong.criticalErrors.includes('language_mismatch'));
console.log(JSON.stringify({date:'2026-12-26',scope:'local',courses:requests.length,search:result.availableScopedItems,counts}));
if(process.argv.includes('--gaps')) console.log(JSON.stringify(gaps));
