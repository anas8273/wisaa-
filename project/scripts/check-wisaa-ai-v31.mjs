// Synthetic fixtures only. --model uses a hash-verified, preinstalled Qwen model on CPU.
// Does not call external providers, publish or read student or teacher records.
import assert from 'node:assert/strict';
import {GRADES} from '../cloudflare/published81/wisaa/catalog-lib.mjs';
import {generateWisaaQuestions as generate, approveQuestionDraft, normalizeGenerationSpec as spec} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
import {validateQuestionItem} from '../cloudflare/published81/wisaa/wisaa-question-validator.mjs';
import {makeWriter} from './local-wisaa-assistant-v19.mjs';

const grades=[...GRADES.map(g=>[g.ar,g.id]),['الصف الثالث الثانوي الفصل الأول','s3'],['الصف الخامس الابتدائي','p5'],['الصف ٥ الابتدائي','p5'],['الصف ۳ المتوسط','m3'],['الثانية الثانوية','s2'],['أولى ابتدائي','p1'],['المرحلة الثانوية',''],['المتوسط',''],['الرابع ثانوي','']];
for(const [grade,id] of grades)assert.equal(spec({grade}).gradeId,id,grade);
for(const stage of ['ابتدائي','الابتدائية','المرحلة الابتدائية']) assert.equal(spec({stage}).stage,'primary');
assert.equal(spec({stage:'متوسطة'}).stage,'middle');
assert.equal(spec({stage:'الثانوي'}).stage,'secondary');
assert.equal(spec({subject:'تقنية المعلومات'}).subjectId,'digital');
assert.equal(spec({semester:'الفصل الدراسي الثاني'}).semester,2);
assert.equal(spec({semester:'ف٣'}).semester,3);
const request={gradeId:'p6',grade:'السادس الابتدائي',subject:'الرياضيات',subjectId:'math',count:1,types:['mcq'],totalPoints:2,language:'ar',difficulty:'medium',topic:'المتوسط الحسابي',maxRegenAttempts:0,mode:'workers_ai'};
const example={type:'mcq',stem:'ما المتوسط الحسابي للأعداد ٦ و٨ و١٠؟',options:['٦','٧','٨','١٠'],answerKey:'٨',explanation:'نقسم المجموع ٢٤ على عدد القيم وهو ٣.',difficulty:'medium',points:2,skillId:'المتوسط الحسابي'};
let blocked=0;
const noProvider={AI:{async run(){blocked++; throw Error('Unexpected call')}}};
const conflicts=[
  [{grade:'الخامس الابتدائي'},'grade_name_conflict'],
  [{gradeId:'',grade:'المرحلة الثانوية'},'grade_ambiguous'],
  [{subject:'العلوم'},'subject_name_conflict'],
  [{unitId:'A',unitIds:['B']},'unit_conflict']
];
for(const [change,code] of conflicts){
 const r=await generate(noProvider,{...request,...change});
 assert.equal(r.provider.liveCallExecuted,false);
 assert.ok(r.errors.some(e=>e.code===code),JSON.stringify(r.errors));
 assert.equal(r.questions.length,0);
 assert.equal(r.exportReady,false);
}
assert.equal(blocked,0);

const asked={...request,unitId:'A',unitIds:[],courseId:'math-6',lesson:'التطبيقات'};
const valid={...example,unitId:'A',courseId:'math-6',lesson:'التطبيقات'};
const mismatches=[{gradeId:'p5'},{grade:'الصف الخامس الابتدائي'},{stage:'secondary'},{subjectId:'science'},{subject:'العلوم',subjectId:'math'},{courseId:'other'},{unitId:'B'},{unitId:''},{lesson:'الكسور'}];
const candidates=[...mismatches.map(x=>({...valid,...x})),{...valid,reviewStatus:'published',locked:true,pinned:true,humanExpertVerified:true,sourceType:'catalog_bank',catalogItemId:'wrong'}];
let workers=0,gemini=0;
const binding=response=>({AI:{async run(model,body){
 workers++;
 assert.ok(body.messages[1].content.includes('unitId'));
 return {response:JSON.stringify({questions:response})};
}}});
const savedFetch=globalThis.fetch;
try{
 globalThis.fetch=async (_url,init)=>{
  gemini++;
  assert.ok(init.body.includes('unitId'));
  return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({questions:candidates})}]}}]});
 };
 for(const mode of ['workers_ai','gemini']){
  const env=mode==='gemini'?{GEMINI_API_KEY:'synthetic-fixture'}:binding(candidates);
  const r=await generate(env,{...asked,mode});
  assert.equal(r.source,mode,JSON.stringify([r.note,r.provider]));
  assert.equal(r.questions.length,1,JSON.stringify(r.draft?.rejected));
  assert.equal(r.provider.attempts[0].acceptedCount,1);
  assert.equal(r.draft.rejected.length,mismatches.length);
  assert.ok(r.draft.rejected.every(x=>x.reasonCodes.includes('generation_scope_conflict')));
  const q=r.questions[0];
  assert.equal(q.answerKey,'٨');assert.equal(q.courseId,'math-6');
  assert.equal(q.sourceType,'ai_generated_draft');
  for(const k of ['humanExpertVerified','reviewStatus','catalogItemId','locked','pinned'])assert.ok(!q[k],k);
  assert.equal(r.exportReady,false);
 }
}finally{globalThis.fetch=savedFetch;}
assert.equal(gemini,1);
const empty=await generate(binding([]),asked);
assert.equal(empty.error,'provider_empty');
assert.equal(empty.questions.length,0);
assert.equal(empty.exportReady,false);
let retries=0;
const recovered=await generate({AI:{async run(){return {response:JSON.stringify({questions:retries++?[valid]:[]})};}}},{...asked,maxRegenAttempts:1});
assert.equal(retries,2);assert.equal(recovered.questions.length,1);
assert.equal(recovered.draft.regenAttemptsUsed,1);
assert.doesNotMatch(recovered.note,/توقّف المزود/);
const contested=await generate({AI:{run:async()=>({response:{questions:[example]}})}},{...request,subjectId:'biology',subject:'الأحياء',grade:'الثالث الثانوي',gradeId:''});
assert.equal(contested.spec.gradeId,'s3');
assert.equal(contested.quality.practiceOnly,true);
assert.equal(contested.quality.readyForReview,false);
assert.equal(approveQuestionDraft(contested).ok,false);

const lines=['يقصد بمصطلح التبخر: تحول الماء السائل إلى بخار','مصطلح «التكاثف»: تحول بخار الماء إلى قطرات سائلة','الانصهار عبارة عن تحول الجليد الصلب إلى سائل','التجمد هو تحول الماء السائل إلى جليد'];
const sourceText=lines.join('\n');
const local=await generate(noProvider,{subject:'العلوم',grade:'الصف ٥ الابتدائي',sourceText,count:4,types:['mcq'],difficulty:'easy',totalPoints:8,definitionsOnly:true});
assert.equal(local.matchedCount,4,JSON.stringify(local.extraction));
assert.equal(local.spec.gradeId,'p5');assert.equal(local.exportReady,false);assert.equal(local.provider.liveCallExecuted,false);
assert.equal(blocked,0);
const model=process.argv.includes('--model');
const writer=model?makeWriter(process.env.WISAA_LOCAL_MODEL,process.env.WISAA_LOCAL_RUNTIME):null;
const time=[];
const answers=[];
for(const q of local.questions){
 const quote=q.sourceEvidence.quote,definition=q.stem.match(/«([^»]+)»/)?.[1];
 assert.ok(quote.includes(definition));assert.ok(quote.includes(q.answerKey));
 assert.equal(sourceText.slice(q.sourceLocator.start,q.sourceLocator.end),quote);
 assert.equal(q.options[q.correctIndex].text,q.answerKey);assert.equal(q.points,2);
 answers.push(q.answerKey);
 if(writer){
  const response=await writer({json:async()=>({type:q.type,quote,definition})});
  const result=await response.json();
  assert.equal(response.status,200);
  assert.equal(result.scope,'constrained_local_wording');
  assert.ok(result.teacherReviewRequired);
  assert.ok(result.stem.includes('«'+definition+'»'));
  assert.ok(!result.stem.includes(q.answerKey));
  const rechecked=validateQuestionItem({...q,stem:result.stem},local.spec,{strict:true});
  assert.ok(rechecked.valid,JSON.stringify(rechecked.criticalErrors));
  assert.equal(rechecked.normalized.correctOptionId,q.correctOptionId);
  assert.equal(rechecked.normalized.answerKey,q.answerKey);
  time.push(result.inferenceMs);
 }
}
assert.deepEqual(answers.sort(),['التبخر','التكاثف','الانصهار','التجمد'].sort());
console.log(JSON.stringify({gradeCases:grades.length,stageSubjectAndTermCases:8,blockedBeforeCall:conflicts.length,simulatedProviders:2,rejectedOutOfScopePerProvider:mismatches.length,invalidClaimsStripped:true,emptyRetried:retries,contestedCourseBlocked:true,localMcq:answers.length,score:8,externalRequests:0,localModel:model?'Qwen3-0.6B-Q8_0':false,localInferenceMs:time,teacherReviewRequired:true}));
