import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {basename} from 'node:path';
import {generateWisaaQuestions} from '../cloudflare/published81/wisaa/wisaa-workflow.mjs';
import {gradeResponse} from '../cloudflare/published81/wisaa/grading-engine.mjs';
import {buildExamSheetDocx,buildExamKeyDocx,normalizeSaudiPrintOpts,extractDocxXmlEntries} from '../cloudflare/published81/wisaa/docx-export.mjs';
import {collectCatalogBankResultAsync} from '../cloudflare/published81/wisaa/catalog-lib.mjs';

const env={ASSETS:{fetch:async req=>new Response(readFileSync(new URL('../cloudflare/published81/wisaa/bank-packs/v8-1447h/'+basename(new URL(req.url).pathname),import.meta.url)))}};
const base={mode:'bank',subjectId:'science',gradeId:'p5',semester:1,examType:'final',types:['mcq'],edition:'1447',count:20};
const get=extra=>generateWisaaQuestions(env,{...base,...extra});
const lesson='معالم سطح الأرض';
const lessonId='editorial-p5-science-final-s1-الدرس ٥-١';
const expected=['هضبة','الدلتا','الرصيف القاري','عاد الصدى بعد ست ثوانٍ','أخدود بحري','تتباعدان','الغلاف الصخري','بروز قمته فوق سطح الماء'];
const paper=await get({lesson,count:8});
assert.equal(paper.complete,true);
assert.equal(paper.exportReady,false);
assert.equal(paper.provider.liveCallExecuted,false);
assert.equal(new Set(paper.questions.map(q=>q.catalogItemId)).size,8);
assert.equal(new Set(paper.questions.map(q=>q.stem)).size,8);
assert.deepEqual(paper.questions.map(q=>q.answerKey),expected);
for(const q of paper.questions){
  assert.equal(q.lessonId,lessonId);
  assert.equal(q.sourceVersion,'landforms-v37');
  assert.equal(q.needsHumanSmeSignoff,true);
  assert.ok(!q.humanExpertVerified&&!q.isOfficialExam);
  assert.equal(new Set(q.options.map(o=>o.text)).size,4);
  for(const o of q.options)assert.equal(gradeResponse({...q,points:1},o.id).earnedPoints,Number(o.text===q.answerKey));
}
for(const extra of [{lesson},{lessonId},{lesson:'الدرس ٥-١: '+lesson},{lesson:'الدرس 5-1: '+lesson}]){
  const r=await get(extra);
  assert.deepEqual(r.questions.map(q=>q.answerKey),expected);
  assert.equal(r.complete,false);
  assert.equal(r.deficit,12);
}
for(const extra of [{lesson,semester:2},{lesson,edition:'١٤٤٨'},{lesson:'الدرس ٥-٢: '+lesson},{lesson,gradeId:'p4'},{lesson,unitId:'editorial-p5-science-final-s1-u6'}]){
  assert.equal((await get(extra)).questions.length,0);
}
const original=await collectCatalogBankResultAsync(env,base);
assert.equal(original.questions.length,20);
assert.ok(!original.questions.some(q=>q.sourceVersion==='landforms-v37'));
const larger=await get({count:21});
for(const old of original.questions){
  const q=larger.questions.find(q=>q.catalogItemId===old.catalogItemId);
  assert.equal(q?.stem,old.stem);assert.equal(q.answerKey,old.answerKey);
}
const standard=await get({});
assert.equal(standard.questions.length,20);
assert.equal(new Set(standard.questions.map(q=>q.lessonId)).size,12);
assert.equal((await get({topic:'الصفائح الأرضية'})).questions[0].answerKey,'تتباعدان');
const out=process.env.WISAA_PRINT_SAMPLE_DIR;
if(out){
  mkdirSync(out,{recursive:true});
  const opts=normalizeSaudiPrintOpts({schoolName:'........................',headerLayout:'school',year:'١٤٤٧ هـ',term:'الأول',duration:'١٥ دقيقة',subject:'العلوم',grade:'الخامس الابتدائي',digits:'ar',language:'ar',totalMarks:8,closingSignatures:true});
  const questions=paper.questions.map(q=>({...q,key:q.correctIndex,points:1,options:q.options.map(o=>o.text)}));
  for(const [kind,build] of [['Student',buildExamSheetDocx],['Key',buildExamKeyDocx]]){
    const doc=build({title:'تدريب على معالم سطح الأرض',forms:[{label:'أ',questions}],opts});
    const bytes=doc.bytes||doc;
    const body=extractDocxXmlEntries(bytes)['word/document.xml'].replace(/<[^>]*>/g,'');
    if(kind==='Student')for(const q of questions)assert.ok(body.includes(q.stem),q.stem);
    else for(const text of expected)assert.ok(body.includes(text),text);
    writeFileSync(out+'/Wisaa-Grade5-Landforms-'+kind+'.docx',bytes);
  }
}
console.log(JSON.stringify({lessons:12,items:8,gradedChoices:32,wrongScopeChecks:5,originalItemsPreserved:20,humanApproval:false}));
