// Private source extraction and projection. Synthetic texts only. No network.
import assert from 'node:assert/strict';
import {generateWisaaQuestions as generate} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
import {stripQuestionForStudent} from '../cloudflare/published81/wisaa/wisaa-assessments.mjs';
import {copyQuestionRecord} from '../cloudflare/published81/wisaa/question-plan.mjs';
import {verifyExamSourceQuestions} from '../cloudflare/published81/wisaa/exam-source-boundary.mjs';
import {buildFormsInterchangePackage} from '../cloudflare/published81/wisaa/wisaa-forms-bridge.mjs';
import {runContentGenerationOperation} from '../cloudflare/published81/wisaa/wisaa-operation-guard.mjs';
import {sha256Hex} from '../cloudflare/published81/wisaa/wisaa-http.mjs';
const sourceText='التبخر هو تحوّل الماء السائل إلى بخار. التكاثف هو تحوّل بخار الماء إلى قطرات سائلة. الترشح هو مرور الماء عبر مسام التربة. الجريان السطحي هو انتقال الماء فوق سطح الأرض. التسامي هو تحوّل المادة الصلبة إلى غاز مباشرة.\nالتجمد هو تحوّل الماء السائل إلى جليد.\nالانصهار هو تحوّل الجليد إلى ماء سائل. الهطول هو نزول الماء من السحب بأشكال مختلفة. النتح هو خروج بخار الماء من أوراق النبات.';
const six='التبخر هو تحوّل الماء السائل إلى بخار. التكاثف هو تحوّل بخار الماء إلى قطرات سائلة. التجمد هو تحوّل الماء السائل إلى جليد.\nالانصهار هو تحوّل الجليد إلى ماء سائل. الهطول هو نزول الماء من السحب بأشكال مختلفة. النتح هو خروج بخار الماء من أوراق النبات.';
const types=['mcq','fill_blank','short_answer'];
const base={definitionsOnly:true,mode:'auto',subject:'العلوم',gradeId:'p6',semester:1,sourceText,count:6,totalPoints:12,
  types,typeQuotas:{mcq:2,fill_blank:2,short_answer:2},questionPlanMode:'custom',difficulty:'easy'};
const singles=(type,text=sourceText,count=6)=>({...base,types:[type],typeQuotas:{[type]:count},count,totalPoints:count*2,sourceText:text});
let calls=0;
const guard=()=>{calls++;throw Error('External dependency must not run');};
const run=(request,options={})=>generate({AI:{run:guard},ASSETS:{fetch:guard}},{...request,mode:'workers_ai'},options);
const assertProjection=data=>{
  assert.doesNotMatch(JSON.stringify(data,(_,v)=>v==null?undefined:v),/"(?:answerKeyReview|keyVector|correctIndex|correctIndices|answerKey|acceptedAnswers|explanation|sourceLocator|sourceEvidence|sourceExcerpt|sourceReference|sourceGrounding|sourceText)":/);
};
const shortage=await run({...base,sourceText:six});
assert.equal(shortage.deficit,2);assert.equal(shortage.matchedCount,4);
assert.equal(shortage.planCheck.complete,false);
assert.equal(shortage.extraction.minimumForPlan,8);assert.equal(shortage.extraction.missingDefinitions,2);
assert.equal(shortage.extraction.missingChoice,2);
assert.deepEqual(shortage.questions.map(q=>q.type),['fill_blank','fill_blank','short_answer','short_answer']);
assert.ok(shortage.questions.every(q=>q.points===2));assert.match(shortage.note,/8 من 12/);
const mixed=await run(base);
assert.equal(mixed.questions[0].answerKey,'التبخر');
assert.deepEqual(mixed.questions.slice(2).map(q=>q.answerKey),['التجمد','الانصهار','الهطول','النتح']);
assert.equal(mixed.extraction.missingChoice,0);
for(const q of mixed.questions){
 assert.doesNotMatch(q.stem,/وفق المرجع|الوارد في النص/);
 for(const gap of mixed.questions.filter(x=>x.type!=='mcq')){
  assert.ok(!q.stem.includes(gap.answerKey));
  assert.ok(q.options.every(o=>!o.text.includes(gap.answerKey)));
 }
}
for(const result of [mixed,...await Promise.all(types.map(type=>run(singles(type))))]){
  assert.equal(result.matchedCount,6);assert.equal(result.planCheck.complete,true);
  assert.equal(result.deficit,0);assert.equal(result.exportReady,false);
  assert.equal(result.provider.liveCallExecuted,false);assert.equal(result.provider.attempts.length,0);
  assert.equal(result.source,'source_text_draft');
  assert.equal(result.questions.reduce((s,q)=>s+q.points,0),12);
  assert.equal(new Set(result.questions.map(q=>q.sourceExcerpt)).size,6);
  assert.equal(new Set(result.questions.map(q=>q.answerKey)).size,6);
  assert.equal(result.extraction.usable,9);
  for (const q of result.questions) {
    const pos=q.sourceLocator;
    assert.equal(sourceText.slice(pos.start,pos.end),q.sourceExcerpt);
    assert.equal(sourceText.slice(0,pos.start).split('\n').length,pos.line);
    assert.ok(q.sourceExcerpt.startsWith(q.answerKey));assert.equal(q.sourceEvidence.quote,q.sourceExcerpt);
    assert.equal(q.sourceEvidence.status,'unverified');assert.equal(q.sourceEvidence.humanExpertVerified,false);
    assert.equal(q.sourceEvidence.officialCurriculumVerified,false);
    assert.equal(q.needsHumanReview,true);assert.ok(!q.stem.includes(q.answerKey));
    assert.equal(q.sourceEvidence.answerSupport,'requires_teacher_review');
    if(q.type==='mcq'){
      assert.equal(new Set(q.options.map(o=>o.text)).size,4);
      assert.equal(q.options[q.correctIndex].text,q.answerKey);
    } else assert.deepEqual(q.acceptedAnswers,[q.answerKey]);
    const record=copyQuestionRecord(q);
    const [rechecked]=await verifyExamSourceQuestions(null,null,[record],{final:false});
    assert.deepEqual(rechecked.sourceEvidence.localRange,pos);
    assert.equal(rechecked.sourceEvidence.quote,q.sourceExcerpt);
    assertProjection(stripQuestionForStudent(q));
  }
  assertProjection(buildFormsInterchangePackage(result.questions,{includeKey:false,teacherChoice:'proceed_partial_with_supplementary_paper'}));
}
assert.deepEqual(mixed.planCheck.actualTypes,base.typeQuotas);
const en='Condensation is the change of water vapor to liquid water. Evaporation means the change of liquid water to vapor. Freezing is the change of liquid water to ice. Melting is the change of ice to liquid water.';
const english=await run({...singles('mcq',en,4),language:'en',subject:'English',subjectId:'english'});
assert.equal(english.questions.length,4);assert.ok(english.questions.every(q=>q.stem.startsWith('Which term')));
const scarce=await run(singles('mcq',en.split('. ').slice(0,3).join('. '),4));
assert.equal(scarce.matchedCount,0);assert.equal(scarce.deficit,4);
const one=await run(singles('short_answer','التبخر هو تحول الماء السائل إلى بخار.',4));
assert.equal(one.matchedCount,1);assert.equal(one.deficit,3);assert.equal(one.questions[0].points,2);
const unsupported=await run(singles('true_false',sourceText,2));
assert.equal(unsupported.matchedCount,0);assert.equal(unsupported.deficit,2);
for(const bad of [
 'التبخر هو تحول الماء السائل إلى بخار. التبخر هو تحوّل الماء السائل إلى جليد.',
 'الطاقة: القدرة على إنجاز شغل. الحركة تعني القدرة على إنجاز شغل.',
 'هذه جملة عامة عن الطاقة بلا مصطلح. هل الشمس هي مصدر الطاقة الرئيس؟',
 'مثال: هذا مثال عن دورة الماء في الطبيعة. النتح هو خروج بخار الماء من أوراق النبات؟',
 'التبخر: هو التبخر من الماء السائل. التكاثف هو ربما تغير في الحالة الفيزيائية.',
 'الانصهار: https://example.org/term. التغذية هي حاجة إلى مواد وهي مصادر غذائية.',
 'الطاقة: أكمل ____ هذه العبارة. التبخر هو تحول الماء السائل إلى بخار، والتكاثف هو عملية عكسية.'
]){
 const r=await run(singles('short_answer',bad,2));assert.equal(r.matchedCount,0,bad);assert.equal(r.exportReady,false);
}
const numbered='١. التبخر: هُوَ تحوّل الماء السائل إلى بخار.\n2. الطاقة هِيَ القدرة على إنجاز شغل.\n٣) الحركة: هي تغير موضع جسم مع الزمن.';
const marked=await run(singles('short_answer',numbered,3));
assert.deepEqual(marked.questions.map(q=>q.answerKey),['التبخر','الطاقة','الحركة']);
assert.equal(marked.extraction.ignored,0);
for(const q of marked.questions){
 assert.equal(numbered.slice(q.sourceLocator.start,q.sourceLocator.end),q.sourceExcerpt);
 assert.doesNotMatch(q.stem,/«(?:هُوَ|هي|هِيَ) /u);
}
const quoted='• التبخر: تحوّل الماء السائل إلى بخار\r\n• التكاثف: تحوّل بخار الماء إلى قطرات سائلة';
const local=await run(singles('fill_blank',quoted,2));
assert.equal(local.matchedCount,2);assert.equal(local.questions[1].sourceLocator.line,2);
const context={sourceId:'test-local',sourceName:'مرجع تجريبي',version:1,sourceSha256:await sha256Hex(quoted),snapshotHash:'synthetic',segments:[{id:'c1',start:0,text:quoted,sha256:await sha256Hex(quoted),pageSpans:[{start:0,end:quoted.length,page:3}]}]};
const reviewed=await run(singles('short_answer',quoted,2),{sourceContext:context});
for(const q of reviewed.questions){
 assert.deepEqual(q.sourceEvidence.pages,[3]);assert.equal(q.sourceEvidence.status,'quote_verified');
 assert.equal(q.sourceEvidence.answerSupport,'requires_teacher_review');
 assert.equal(q.sourceEvidence.officialCurriculumVerified,false);
}
assert.equal(reviewed.matchedCount,2);assert.equal(reviewed.exportReady,false);
const many=Array.from({length:24},(_,i)=>'المصطلح '+String.fromCharCode(1576+i)+': نص تدريبي مختلف رقمه '+(i+1)+' للمراجعة.').join(' ');
for(const count of [5,6,8,10,12,16,20]){
 const r=await run(singles('mcq',many,count));
 assert.equal(r.matchedCount,count);
 const a=r.answerKeyReview.analysis;
 assert.equal(a.cyclicForward||a.cyclicBackward,false);
 assert.equal(a.periodicPeriod,0);assert.ok(a.maxRun<3);
 assert.ok(Math.max(...a.counts)-Math.min(...a.counts)<=1);
}
assert.equal(calls,0);
import fs from 'node:fs/promises';
import path from 'node:path';
import {Miniflare} from 'miniflare';
import {build} from 'esbuild';
const root=path.resolve(import.meta.dirname,'..');
const rawPlugin={name:'raw-source',setup(b){b.onResolve({filter:/\?raw$/},a=>({path:path.resolve(a.resolveDir,a.path.slice(0,-4)),namespace:'raw'}));b.onLoad({filter:/.*/,namespace:'raw'},async a=>({contents:'export default '+JSON.stringify(await fs.readFile(a.path,'utf8')),loader:'js'}));}};
const wrapper=await build({stdin:{resolveDir:root,contents:`import {routeWisaa} from './cloudflare/published81/wisaa/wisaa-api.js';export default {async fetch(request,env,ctx){return await routeWisaa(request,env,ctx)||new Response('',{status:404})}}`},bundle:true,write:false,format:'esm',platform:'browser',plugins:[rawPlugin],external:['cloudflare:workers']});
const mf=new Miniflare({modules:true,script:wrapper.outputFiles[0].text,compatibilityDate:'2026-05-22',compatibilityFlags:['nodejs_compat'],cf:false,telemetry:{enabled:false},d1Databases:{DB:'local-source'},d1Persist:false,outboundService:async()=>new Response('blocked',{status:503})});
try{
async function call(input,route='generate'){
const response=await mf.dispatchFetch('https://wisaa.test/api/wisaa/content/'+route,{method:'POST',headers:{'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.25',origin:'https://wisaa.test'},body:JSON.stringify(input)});
const data=await response.json();if(response.status!==200)throw Error(JSON.stringify(data).slice(0,300));return data;
}
const withKeys=await call({...base,includeKey:true});
assert.equal(withKeys.questions.length,6);
assert.equal(withKeys.questions[5].sourceEvidence.localRange.line,3);
for(const req of [{...base,includeKey:false},{...base,savedPreferences:{includeKey:false}},{...base,includeKey:'false'},{...base,count:0,includeKey:false}]){
 const stripped=await call(req);assert.equal(stripped.includeKey,false);
 assert.equal(stripped.teacherKeyAttached,false);assertProjection(stripped);
}
const db=await mf.getD1Database('DB');
const ipHash=await sha256Hex('wisaa-guest-gen|192.0.2.25'),scope='guest_ip:'+ipHash.slice(0,24);
const input={...base,includeKey:false};
await runContentGenerationOperation(db,scope,'v19_local_reference',input,async()=>mixed,Date.now());
const replay=await call({operationId:'v19_local_reference',input:{...base,savedPreferences:{includeKey:false}}},'operations/inspect');
assert.equal(replay.state,'completed');assert.equal(replay.result.matchedCount,6);assertProjection(replay);
}finally{await mf.dispose()}
console.log(JSON.stringify({source:'synthetic',providerCalls:calls,definitions:9,shortfallAtSix:shortage.deficit,answerIsolation:true,coverage:mixed.planCheck.actualTypes,gradePoints:12,registeredQuotes:2,unregisteredQuotes:6,emptyOrAmbiguous:7,arabicNumbered:3,englishTerms:4,mcqLengthChecks:7,studentProjection:true,formsWithoutKey:true,apiNoKey:true,replayNoKey:true,humanReviewRequired:true}));
