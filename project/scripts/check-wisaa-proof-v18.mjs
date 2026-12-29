import {generateWisaaQuestions as generate} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
import {buildFormsInterchangePackage} from '../cloudflare/published81/wisaa/wisaa-forms-bridge.mjs';
import {curriculumReviewFor,isPracticeScope} from '../cloudflare/published81/wisaa/curriculum-scope-v19.mjs';
import {createHash} from 'node:crypto';
import {basename} from 'node:path';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const ASSETS={async fetch(r){return new Response(await readFile(new URL('../cloudflare/published81/wisaa/bank-packs/v8-1447h/'+basename(new URL(r.url).pathname),import.meta.url)),{headers:{'content-type':'application/json'}});}};
const facts=['التبخر: تحول المادة من الحالة السائلة إلى الحالة الغازية','التكاثف: تحول المادة من الحالة الغازية إلى الحالة السائلة','الانصهار: تحول المادة من الحالة الصلبة إلى الحالة السائلة','التجمد: تحول المادة من الحالة السائلة إلى الحالة الصلبة'];
const demo={count:4,types:['mcq'],totalPoints:8,subject:'العلوم',sourceText:facts.join('\n')};
let forbiddenCalls=0;
const extracted=await generate({AI:{run(){forbiddenCalls++;throw Error('No live call permitted');}},ASSETS},{...demo,mode:'workers_ai',definitionsOnly:true});
assert.equal(forbiddenCalls,0);
assert.equal(extracted.matchedCount,4);
assert.equal(extracted.provider.liveCallExecuted,false);
assert.equal(extracted.source,'source_text_draft');
const ref=await generate({},demo);
assert.equal(ref.matchedCount,4);
for (const item of ref.questions){
 assert.ok(item.needsHumanReview&&facts.includes(item.sourceExcerpt));
 assert.equal(item.answerKey,item.sourceExcerpt.split(':')[0]);
 assert.ok(!item.stem.includes(item.answerKey));
 assert.equal(new Set(item.options.map(o=>o.text)).size,4);
}
assert.equal(ref.exportReady,false);assert.equal(ref.complete,false);
assert.equal(ref.provider.liveCallExecuted,false);
assert.equal((await generate({},{...demo,sourceText:facts.slice(0,3).join('\n')})).questions.length,0);
assert.equal((await generate({},{...demo,sourceText:[...facts,facts[0]].join('\n')})).questions.length,0);
const explicit=await generate({}, {...demo,mode:'gemini'});
assert.equal(explicit.error,'generation_provider_unavailable');assert.equal(explicit.questions.length,0);
const invalid=await generate({AI:{run:async()=>({response:'{"unrelated":true}'})}},{...demo,mode:'workers_ai',maxRegenAttempts:1});
assert.equal(invalid.error,'invalid_provider_response');assert.equal(invalid.questions.length,0);assert.equal(invalid.exportReady,false);
const original=globalThis.fetch;
try{
 globalThis.fetch=async()=>Response.json({candidates:[{content:{parts:[{thought:true,text:JSON.stringify({questions:ref.questions})}]}}]});
 const blank=await generate({GEMINI_API_KEY:'local-fixture'},{...demo,mode:'gemini'});
 assert.equal(blank.error,'provider_empty');assert.equal(blank.matchedCount,0);
}finally{globalThis.fetch=original;}
// A repaired scope does not grant permission to reuse its older items. Check
// archived identities separately from the actual current generation path.
const bankFile=async key=>JSON.parse(await readFile(new URL('../cloudflare/published81/wisaa/bank-packs/v8-1447h/'+key+'.json',import.meta.url)));
const manifest=await bankFile('manifest');
async function archive(version){
 const bytes=await readFile(new URL('../docs/wisaa/scope-archive-v'+version+'.json',import.meta.url));
 assert.equal(createHash('sha256').update(bytes).digest('hex'),manifest['scopeRepairV'+version].historicalArchiveSha256);
 return JSON.parse(bytes);
}
const v28=await archive(28),v29=await archive(29);
const items=semesters=>Object.values(semesters).flatMap(s=>s.models.flatMap(m=>m.items));
const historical28=items(v28.semesters);
assert.equal(historical28.length,60);
assert.deepEqual(Object.keys(v28.semesters).sort(),['s2-biology-2','s2-physics-2','s3-physics-1']);
assert.equal(v28.officialApproval,false);
const supplements28=[];
for(const grade of ['s2','s3']){
 for(const q of (await bankFile('reserve18-'+grade)).items){
  if(!/^ws-extra18-(?:s2-(?:biology|physics)-s2|s3-physics-s1)-/.test(q.id)) continue;
  assert.match(q.id,/-r28$/);
  assert.equal(isPracticeScope({catalogItemId:q.id}),false);
  supplements28.push({id:q.id.slice(0,-4)});
 }
}
assert.equal(supplements28.length,12);
const oldDigital=[...items(v29.courseV28.semesters),...Object.values(v29.retired).flat()];
assert.equal(oldDigital.length,74);
const oldBiology=items(v29.biologyV28.semesters);
assert.equal(oldBiology.length,40);
const restricted=new Set();
for(const {id} of [...historical28,...supplements28,...oldDigital,...oldBiology]){
 assert.ok(id&&!restricted.has(id),id); restricted.add(id);
 // Old drafts can keep the original ID, use an internal prefix or retain the
 // underlying catalog ID separately. Test even if the grade label is lost.
 for(const q of [{id},{catalogItemId:id},{id:'bank_q_12_'+id},{catalogItemId:'bank_q_12_'+id}]){
  const review=curriculumReviewFor(q);
  assert.equal(isPracticeScope(q),true,id);
  assert.equal(review.practiceOnly,true,id);
  assert.equal(review.status,'semester_conflict',id);
  assert.equal(review.certified,false,id);
  assert.match(review.warning,/تعارض/,id);
 }
}
assert.equal(restricted.size,186);
const physics=[],currentIds=new Set();
const expected={
 's2-physics-1':null,'s2-physics-2':'r28','s3-physics-1':'r28','s3-physics-2':null,
 's2-biology-1':null,'s2-biology-2':'r28','s3-biology-1':'practice','s3-biology-2':'practice',
 's3-digital-1':'r29','s3-digital-2':'r29',
};
for(const [code,revision] of Object.entries(expected)){
 const [gradeId,subjectId,term]=code.split('-'), semester=Number(term), practice=revision==='practice';
 // Keep the original five-question test as well as checking both complete model sets.
 for(const count of [5,20]){
  const r=await generate({ASSETS},{mode:'bank',gradeId,subjectId,count,types:['mcq'],semester,examType:'final',edition:'1447'});
  assert.equal(r.source,'catalog_bank',code);
  assert.equal(r.provider.liveCallExecuted,false,code);
  assert.equal(r.matchedCount,count,code);
  assert.equal(r.questions.length,count,code);
  assert.equal(r.curriculumReview.certified,false,code);
  assert.equal(r.curriculumReview.practiceOnly,practice,code);
  assert.equal(r.curriculumReview.status,practice?'semester_conflict':'teacher_review_required',code);
  assert.equal(Boolean(r.curriculumReview.warning),practice,code);
  assert.equal(r.complete,!practice,code);
  assert.equal(r.coverageSufficient,!practice,code);
  assert.equal(r.exportReady,false,code);
  assert.equal(r.quality.practiceOnly,practice,code);
  if(practice){
   assert.match(r.note,/تعارض/);
   assert.match(r.curriculumReview.warning,/تدريب غير رسمي/);
   assert.equal(r.quality.readyForReview,false);
  }else if(revision || code==='s2-biology-1'){
   assert.match(r.curriculumReview.lessonCaution,/طابق|مراجعة|راجع/,code);
  }
  assert.equal(new Set(r.questions.map(q=>q.catalogItemId)).size,count,code);
  for(const q of r.questions){
   const id=q.catalogItemId;
   assert.equal(q.gradeId,gradeId,id); assert.equal(q.semester,semester,id);
   assert.equal(q.answerKey,q.options[q.correctIndex].text,id);
   assert.equal(q.correctOptionId,q.options[q.correctIndex].id,id);
   assert.equal(q.needsHumanSmeSignoff,true,id);
   assert.equal(q.humanExpertVerified,false,id);
   assert.equal(q.isOfficialExam,false,id);
   assert.equal(curriculumReviewFor(q).certified,false,id);
   assert.equal(isPracticeScope(q),practice,id);
   if(practice) assert.match(q.curriculumRef.titleAr,/إثرائي/);
   else{
    assert.ok(!restricted.has(id),id);
    if(revision)assert.ok(id.endsWith('-'+revision),id);
   }
   if(count===20){assert.ok(!currentIds.has(id),id); currentIds.add(id);}
  }
  if(subjectId==='physics'&&count===5)physics.push(r.curriculumReview.status);
 }
}
assert.equal(currentIds.size,200);
const f=buildFormsInterchangePackage([{id:'demo',stem:'أي الكسور أكبر من النصف؟',type:'mcq',options:['٣/٤','١/٣','١/٦','١/٤'],answerKey:'٣/٤',points:1}]);
assert.deepEqual(f.manifest.numericLayoutReview,[1]);
assert.equal(f.manifest.liveVerified,false);
console.log(JSON.stringify({local:true,referenceTerms:4,sourceVerified:false,readyToExport:false,ambiguousDefinitionsRejected:true,absentProviderGuard:true,thoughtOnlyRejected:true,invalidEnvelopeRejected:true,physics,restrictedIdentities:restricted.size,identityEncodings:4,currentItems:currentIds.size,practiceScopes:2,certified:false,fractionReview:f.manifest.numericLayoutReview}));
