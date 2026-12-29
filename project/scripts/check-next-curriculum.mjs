// Full local authoring/validation/grade/DOCX data path. DOM stubs only in
// the click-handler test. The document builders below test internal drafts.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import {gradeFiveBook,scienceLessons,scienceReviewProgress} from '../cloudflare/published81/wisaa/curriculum-1448.mjs';
import {generateWisaaQuestions,approveQuestionDraft} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
import {gradeResponse} from '../cloudflare/published81/wisaa/grading-engine.mjs';
import {evaluateAssessmentReadiness} from '../cloudflare/published81/wisaa/wisaa-question-validator.mjs';
import {buildExamSheetDocx,buildExamKeyDocx,normalizeSaudiPrintOpts} from '../cloudflare/published81/wisaa/docx-export.mjs';
import {readZip} from '../cloudflare/published81/wisaa/zip.mjs';
import {copyQuestionRecord} from '../cloudflare/published81/wisaa/question-plan.mjs';
import {unifiedSearchHub as hub} from '../cloudflare/published81/wisaa/wisaa-search-engine.mjs';
import {curriculumReviewFor} from '../cloudflare/published81/wisaa/curriculum-scope-v19.mjs';
const out=process.argv[2];
if(out)mkdirSync(out,{recursive:true});
const digest=b=>createHash('sha256').update(b).digest('hex');
const run=extra=>generateWisaaQuestions({},{mode:'bank',examType:'quiz',gradeId:'p5',subjectId:'science',semester:1,edition:'1448',count:20,types:['mcq'],...extra});
const lesson='معالم سطح الأرض';
const full=await run({}),land=await run({lesson,count:8,edition:'١٤٤٨'});
const expected=[1,3,0,2,0,2,3,1,2,0,3,1,0,3,1,2,1,3,0,2];
assert.equal(full.questions.length,20);
assert.deepEqual(full.questions.map(q=>q.correctIndex),expected);
assert.deepEqual(land.questions.map(q=>q.answerKey),['هضبة','أخدود بحري','الرصيف القاري','جبل بحري مغمور بالماء','تزداد تدريجيًا','الدلتا','يساوي ثلاثة أمثاله','الجزء العلوي الصلب من الستار']);
assert.equal(new Set(full.questions.map(q=>q.stem)).size,20);
assert.equal(new Set(full.questions.map(q=>q.lessonId)).size,12);
assert.equal(new Set(full.questions.map(q=>q.unitId)).size,3);
assert.equal((await run({lesson})).deficit,12);
for(const draft of [full,land]){
  assert.equal(draft.quality.criticalErrorCount,0);
  assert.equal(draft.quality.practiceOnly,true);
  assert.equal(draft.quality.answerKeyReview.analysis.passed,true);
  assert.equal(draft.provider.liveCallExecuted,false);
  assert.equal(draft.exportReady,false);
  assert.equal(approveQuestionDraft(draft).exportReady,false);
  assert.equal(evaluateAssessmentReadiness(draft.questions.map(copyQuestionRecord),{teacherApproved:true}).exportReady,false);
}
for(const q of full.questions){
  assert.equal(q.humanExpertVerified,false);assert.equal(q.isOfficialExam,false);
  assert.equal(q.curriculumRef.id,gradeFiveBook.id);assert.equal(q.semesterStatus,'unknown');
  assert.equal(new Set(q.options.map(o=>o.text)).size,4);
  for(const o of q.options)assert.equal(gradeResponse({...q,points:1},o.id).earnedPoints,Number(o.text===q.answerKey));
}
for(const l of scienceLessons){
  const d=await run({lesson:l.title});
  assert.ok(d.questions.length&&d.questions.every(q=>q.lessonId===l.lessonId&&q.curriculumRef.from===l.from&&q.curriculumRef.to===l.to),l.title);
}
const negatives=[{semester:2},{semester:3},{gradeId:'p6'},{subjectId:'math'},{examType:'final'},{examType:'central'},{edition:'1449'},{period:2},{lesson:'الدرس ٥-٢: '+lesson},{unitIds:['fake']},{lessonId:'fake'},{courseId:'other'},{types:['true_false']},{topic:'معادلات'},{sourceText:'محتوى من مرجع المعلم'}];
for(const extra of negatives)assert.equal((await run(extra)).questions.length,0,JSON.stringify(extra));
const visual=land.questions.filter(q=>q.media);
const images=visual.map(q=>digest(Buffer.from(q.media.src.split(',')[1],'base64')));
assert.equal(new Set(images).size,6);
const opts=normalizeSaudiPrintOpts({language:'ar',grade:'الخامس الابتدائي',subject:'العلوم',totalMarks:8});
const questions=land.questions.map(q=>({...q,key:q.correctIndex,options:q.options.map(o=>o.text),points:1}));
const files={};
for(const [kind,build] of [['student',buildExamSheetDocx],['key',buildExamKeyDocx]]){
  const doc=build({title:'تدريب داخلي على معالم سطح الأرض',forms:[{label:'أ',questions}],opts});
  const bytes=doc.bytes||doc,zip=await readZip(bytes);
  const xml=new TextDecoder().decode(zip.get('word/document.xml')).replace(/<[^>]*>/g,'');
  const hashes=[...zip].filter(([key])=>key.startsWith('word/media/')).map(([,blob])=>digest(blob));
  if(kind==='student'){
    assert.ok(images.every(id=>hashes.includes(id)));
    for(const q of questions){assert.ok(xml.includes(q.stem));assert.ok(!xml.includes(q.explanation));}
  }else for(const q of questions)assert.ok(xml.includes(q.answerKey));
  files[kind]={sha256:digest(bytes),matchedImages:images.filter(id=>hashes.includes(id)).length};
  if(out)writeFileSync(join(out,'internal-'+kind+'.docx'),bytes);
}
const ledger=scienceLessons.map(l=>({bookId:gradeFiveBook.id,lessonId:l.lessonId,edition:'1448',authorId:'a',reviewerId:'b',contentVersion:'test',independentlyVerified:true,decision:'approved',revision:1}));
const none=scienceReviewProgress([{...ledger[0],decision:'activity_completed'},{...ledger[1],reviewerId:'a'},{...ledger[2],edition:'1447'}]);
assert.equal(none.reviewed,0);
const first=scienceReviewProgress(ledger.slice(0,4).concat(ledger[1]));
assert.equal(first.percent,33);assert.deepEqual(first.units.map(u=>u.complete),[true,false,false]);
const all=scienceReviewProgress(ledger);
assert.equal(all.partReviewed,true);assert.equal(all.fullCourseVerified,false);
const reopened=scienceReviewProgress([{...ledger[0],revision:2,decision:'withdrawn'},...ledger]);
assert.equal(reopened.reviewed,11);
const queries=['نافس علوم ثالث ابتدائي لدورة ٢٠٢٦','نافس علوم سادس لدورة ٢٠٢٦','علوم الأرض والفضاء ثالث ثانوي','اللغة العربية سادس','اللغة العربية سادس طبعة ١٤٤٨','علوم خامس ف١ طبعة ١٤٤٨','قراءة نافس سادس'];
const results=queries.map(query=>{const r=hub(query);return {query,models:r.models.map(m=>m.examType),reference:r.assessmentReference,notice:r.noticeAr};});
assert.equal(results[0].reference.included,false);assert.equal(results[0].models.length,0);
assert.equal(results[1].reference.included,true);assert.ok(results[1].models.length);
assert.equal(results[2].reference.page,27);assert.equal(results[2].models.length,0);
assert.ok(results[3].models.length&&!results[3].models.includes('nafes'));
assert.equal(results[4].reference.bookEquivalence,false);assert.equal(results[5].reference.lessons,12);
assert.ok(results[6].models.length&&results[6].models.every(t=>t==='nafes'));
for(const query of ['نافس علوم سادس لعام ٢٠٢٦','نافس علوم سادس لدورة ٢٠٢٦م']){
  const result=hub(query);
  assert.equal(result.intent.edition,null);assert.ok(result.models.length);assert.equal(result.assessmentReference.cycle,'2026');
}
assert.equal(hub('نافس علوم سادس لدورة ٢٠٢٧').models.length,0);
assert.equal(results[5].reference.summaryReview.reviewed,0);
const scopes=[];
for(const key of 's1-biology-2 s1-critical-2 s3-digital-2 s3-reading-1 s3-biology-1 s3-biology-2 s2-business-1 s2-business-2 s3-business-1 s3-business-2 s2-chemistry-2 s3-chemistry-2'.split(' ')){
 const [gradeId,subjectId,semester]=key.split('-');
 const review=curriculumReviewFor({mode:'bank',gradeId,subjectId,semester,edition:'1447'});
 assert.equal(review.practiceOnly,true);
 const result=await run({examType:'final',gradeId,subjectId,semester});
 assert.equal(result.questions.length,0);
 scopes.push({key,annualPlanPage:review.reviewReference.page,practiceOnly1447:review.practiceOnly,verified1448:false,final1448:result.questions.length});
}
const {registerHooks}=await import('node:module');
const hooks=registerHooks({load(url,ctx,next){
  return url.endsWith('?raw') ? {format:'module',shortCircuit:true,source:'export default '+JSON.stringify(readFileSync(new URL(url),'utf8'))} : next(url,ctx);
}});
const {routeWisaa}=await import('../cloudflare/published81/wisaa/wisaa-api.js');
hooks.deregister();
const api=async(path,input)=>{
  const origin='https://wisaa.test';
  const response=await routeWisaa(new Request(origin+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(input)}),{},{});
  const data=await response.json();
  assert.equal(response.status,200,JSON.stringify(data).slice(0,260));
  return {ok:response.ok,data};
};
for(const [suffix,mode] of [['studio/export.docx','student'],['studio/export.docx','key'],['forms/export-package?format=docx'],['forms/export-package?format=zip']]){
 const origin='https://wisaa.test';
 const res=await routeWisaa(new Request(origin+'/api/wisaa/'+suffix,{method:'POST',headers:{origin,'content-type':'application/json'},
    body:JSON.stringify({teacherApproved:true,mode,questions:full.questions.slice(0,4)})}),{},{});
 assert.equal(res.status,422);
 assert.equal((await res.json()).error,'practice_only');
}
for (const prompt of ['علوم نافس ثالث ٢٠٢٦','تدريب نافس علوم لثالث ب ٢٠٢٦','علوم سادس ابتدائي لنافس ٢٠٢٧','اختبار قصير خامس علوم ١٤٤٨ ف١ الجزء الثاني']){
 const {data}=await api('/api/wisaa/content/generate',{prompt,mode:'bank',types:['mcq'],count:3});
 assert.equal(data.questions.length,0);assert.ok(data.note);
}
const hidden=await api('/api/wisaa/content/generate',{mode:'bank',examType:'quiz',gradeId:'p5',subjectId:'science',semester:1,edition:'1448',lesson,count:8,types:['mcq'],includeKey:false});
assert.equal(hidden.data.questions.length,8);
assert.ok(hidden.data.questions.every(q=>!q.answerKey&&!q.correctOptionId&&q.correctIndex==null&&!q.explanation));
const src=readFileSync(new URL('../cloudflare/published81/wisaa/create-wizard.js',import.meta.url),'utf8');
const take=(a,b)=>src.slice(src.indexOf('function '+a+'('),src.indexOf('function '+b+'('));
for(const count of [8,20]){
  const S={items:[],print:{}},buttons={};
  const h=(tag,attrs,...children)=>{
    const element={...attrs,isConnected:true,appendChild:el=>children.push(el),querySelectorAll:()=>children};
    if(tag==='button')buttons[attrs.id]=element;
    return element;
  };
  const no=()=>{};
  runInNewContext(take('ensureOptionIdentity','distributeHalfStepPoints')+take('sciencePartOneTraining','examKindTitle')+'sciencePartOneTraining();',
    {S,h,P:null,beginDraftOperation:no,showInlineStatus:no,checkDraftOperation:()=>true,subjectLabel:no,gradeLabel:no,termLabel:no,
      copyQuestionData:copyQuestionRecord,save:no,onContentMutated:no,rerender:no,api});
  await buttons['cw-science-1448-'+count].onclick();assert.equal(S.items.length,count);assert.equal(S.phase,2);assert.equal(S.items.filter(q=>q.media).length,6);
}
console.log(JSON.stringify({book:gradeFiveBook,lessons:scienceLessons,scopes,results,items:20,choices:80,exclusions:negatives.length,figures:images,files,handlerCounts:[8,20],localHttp:true,keysHidden:true,mockLedgerOnly:{none,first,all,reopened},humanReview:false,officialApproval:false},null,2));
