// No external calls, accounts or claim of official textbook certification.
// Verify actual selection and projection, including originally mislabeled rows.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {basename} from 'node:path';
import {createHash} from 'node:crypto';
import {curriculumReviewFor, isPracticeScope} from '../cloudflare/published81/wisaa/curriculum-scope-v19.mjs';
import {generateWisaaQuestions} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
import {TF_ROWS} from '../cloudflare/published81/wisaa/catalog-tf-reserve.mjs';

const dir = new URL('../cloudflare/published81/wisaa/bank-packs/v8-1447h/',import.meta.url);
const fetchFile=name=>readFile(new URL(name,dir));
const env={ASSETS:{fetch:async req=>new Response(await fetchFile(basename(new URL(req.url).pathname)))}};
const base={mode:'bank',examType:'final',edition:'1447',count:10};
const scope=key=>{const [gradeId,subjectId,s]=key.split('-');return {gradeId,subjectId,semester:Number(s)};};
const practice=['s3-biology-1','s3-biology-2'];
for (const key of practice){
  const spec=scope(key),r=await generateWisaaQuestions(env,{...base,...spec,types:['mcq']});
  assert.equal(r.curriculumReview.practiceOnly,true,key);
  assert.equal(r.curriculumReview.certified,false);
  assert.equal(r.exportReady,false);
  assert.match(r.curriculumReview.warning,/تدريب غير رسمي/);
  assert.match(r.note,/تعارض/);
  assert.ok(isPracticeScope({...spec,semester:String(spec.semester)}));
  const mix=await generateWisaaQuestions(env,{...base,...spec,types:['mcq','true_false'],count:20,typeQuotas:{mcq:10,true_false:10}});
  assert.equal(mix.complete,false,key);
  assert.equal(mix.questions.filter(q=>q.type==='true_false').length,10,key);
  assert.equal(mix.curriculumReview.practiceOnly,true);
}
assert.ok(isPracticeScope({gradeId:'s3',subject:'الأحياء',term:1}));
assert.ok(!isPracticeScope({gradeId:'s2',subject:'الفيزياء',term:'2'}));
for(const [key,blocked] of [['s2-biology-2',/نبات|بيئة|الحيوان/],['s2-physics-2',/موائع|موجات|ضوء/],['s3-physics-1',/دوائر|التوصيل على/]]){
 const spec=scope(key);
 const result=await generateWisaaQuestions(env,{...base,...spec,count:30,types:['mcq']});
 assert.ok(result.questions.length>20 && !result.curriculumReview.practiceOnly && !result.curriculumReview.certified,key);
 assert.ok(result.curriculumReview.lessonCaution);
 for(const q of result.questions){
  assert.match(q.catalogItemId,/-r28$/);
  assert.doesNotMatch(q.lessonAr,blocked);
  assert.ok(!isPracticeScope(q));
  const retired={...q,catalogItemId:q.catalogItemId.replace(/-r28$/,'')};
  assert.ok(isPracticeScope(retired));
  assert.ok(curriculumReviewFor(retired).practiceOnly);
 }
}
assert.ok(!isPracticeScope({gradeId:'s3',subject:'التقنية الرقمية',semester:'2'}));
for(const semester of [1,2]){
  const options={...base,gradeId:'s3',subjectId:'digital',semester,types:['mcq'],count:30};
  const result=await generateWisaaQuestions(env,options);
  assert.equal(result.questions.length,semester===1?22:24);
  assert.equal(result.curriculumReview.certified,false);
  assert.match(result.curriculumReview.lessonCaution,/كامل مقرر.*مدرس/);
  assert.equal(new Set(result.questions.map(q=>q.lessonAr)).size,9);
  for(const q of result.questions){
   assert.match(q.catalogItemId,/-r29$/);
   assert.doesNotMatch(q.stem+q.lessonAr,/تعلم الآلة|شبك.*عصبي|التخصيص|تعلّم الآلة|الانتشار العكسي/);
   assert.ok(!isPracticeScope(q));
   assert.ok(isPracticeScope({...q,catalogItemId:q.catalogItemId.replace(/-r29$/,'')}));
  }
  const mixed=await generateWisaaQuestions(env,{...options,count:20,types:['mcq','true_false'], typeQuotas:{mcq:10,true_false:10}});
  assert.ok(mixed.complete && !mixed.exportReady);
  assert.equal(mixed.questions.filter(q=>q.type==='true_false').length,10);
}
for(const id of ['ws-pair19-s3-digital-1-v21-q2','tf18-s3-digital-s2-03-r28','ws-extra18-s3-digital-s1-02','ws-s3-biology-final-s1-a-q1']){
 assert.ok(isPracticeScope({id}),id);
}
assert.equal(curriculumReviewFor({}).certified,false);
assert.equal(curriculumReviewFor(scope('p6-math-1')).practiceOnly,false);
assert.equal(curriculumReviewFor(scope('p6-math-1')).lessonCaution,'');
const overlap=[
  ['p6-math-1',1,/أول لقاء تال/],
  ['m2-science-1',7,/موج|صوت|ضوء|محركات|الحرار/],
  ['m2-science-2',4,/دوران|المناع|الهضم|التنفس|الإخراج/],
  ['m3-science-1',4,/الكيميائ|سرعة التفاعل/],
  ['m3-science-2',3,/انقسام|الوراث|DNA/],
  ['s2-biology-1',4,/الجهاز|المناع|أجهزة الدوران/],
  ['s3-digital-2',10,/تصنيف|تعلم|خوارزمي|مصفوفة|التخصيص/],
  ['s3-digital-1',10,/التصنيف|التعلّم|تعلم|خوارزمي|بيانات|نماذج|نموذج|مصفوفة|التخصيص/],
];
let checked=0, revised=0;
for (const [key,count,blocked] of overlap){
  const spec=scope(key);
  const digest=TF_ROWS.find(([grade])=>grade===spec.gradeId)[1];
  const bytes=await fetchFile('tf18-'+spec.gradeId+'.json');
  assert.equal(createHash('sha256').update(bytes).digest('hex'),digest);
  const items=JSON.parse(bytes).items.filter(q=>q.subject===spec.subjectId&&q.semester===spec.semester);
  const r=await generateWisaaQuestions(env,{...base,...spec,types:['true_false']});
  assert.ok(r.complete&&!r.curriculumReview.certified,key);
  if(key!=='p6-math-1')assert.ok(r.curriculumReview.lessonCaution,key);
  assert.equal(r.questions.length,10);
  assert.equal(r.questions.filter(q=>q.correctIndex===0).length,5);
  const changed=r.questions.filter(q=>/-r(?:19|29)$/.test(q.catalogItemId));
  assert.equal(changed.length,count,key);
  if (key==='p6-math-1') {
    assert.equal(changed[0].lessonAr,'المضاعف المشترك الأصغر');
    assert.match(changed[0].stem,/للمرة التالية بعد ٢٤ دقيقة/);
    assert.equal(changed[0].correctIndex,0);
  }
  revised+=changed.length;
  for (const q of r.questions){
    const row=items.find(a=>a.id===q.catalogItemId);
    assert.ok(row);
    assert.equal(q.lessonAnchorId,row.anchor);
    assert.equal(q.lessonId,row.lessonId);
    assert.equal(q.sourceSha256,digest);
    assert.equal(q.sourceVersion,row.id.endsWith('-r29')?'tf-reserve-v29':row.id.endsWith('-r19')?'tf-reserve-v19':'tf-reserve-v18');
    assert.doesNotMatch(q.lessonAr,blocked,key+' '+q.lessonAr);
    assert.equal(q.correctIndex,row.value?0:1);
    assert.equal(q.answerKey,row.value?'صواب':'خطأ');
    assert.ok(q.explanation&&q.needsHumanSmeSignoff&&!q.isOfficialExam&&!q.humanExpertVerified);
    checked++;
  }
}
assert.equal(checked,80);assert.equal(revised,43);
console.log(JSON.stringify({practiceScopes:practice.length,partiallyRelabeledScopes:overlap.length-1,clarified:1,checked,revised,officialCertification:false}));
