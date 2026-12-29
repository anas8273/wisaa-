// Bounded source regressions for Forms transfer loss; no provider or browser.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {buildFormsInterchangePackage, buildGoogleFormsInterchangePayload, validateFormsExportApproval} from '../cloudflare/published81/wisaa/wisaa-forms-bridge.mjs';

const source = path.resolve(import.meta.dirname, '../cloudflare/published81/wisaa/wisaa-forms-bridge.mjs');
const receiptPath = path.resolve(process.argv[2] || 'docs/wisaa/evidence/phase1-20261226/forms-loss-guard.json');
const checks = [];
const base = {id:'forms-guard-choice',type:'mcq',stem:'اختر الشكل المناسب.',options:[{id:'a',text:'مثلث'},{id:'b',text:'مربع'}],answerKey:'a',points:2};
const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M1 9L5 1L9 9Z"/></svg>';
const acknowledged = pkg => ({teacherChoice:'converted_review_acknowledged',approvalHash:pkg.approvalHash,questionsVersion:pkg.questionsVersion});
function check(name, fn) {
  try { fn(); checks.push({name,status:'pass'}); }
  catch (error) { checks.push({name,status:'fail',error:error.stack || String(error)}); }
}
function needsMediaReview(question) {
  const before = JSON.stringify(question), pkg = buildFormsInterchangePackage([question]);
  assert.equal(pkg.manifest.exportStatus,'converted_with_review');
  assert.equal(pkg.manifest.teacherDecisionRequired,true);
  assert.ok(!pkg.manifest.exportLabelAr.includes('كامل'));
  assert.match(pkg.convertedWithReview[0].conversionNoteAr,/لا تُرفق.*أرفقها يدويًا/);
  assert.equal(validateFormsExportApproval(pkg).code,'teacher_choice_required');
  assert.equal(validateFormsExportApproval(pkg,acknowledged(pkg)).ok,true);
  assert.equal(JSON.stringify(question),before);
  return pkg;
}

check('Inline SVG requires explicit media review; changing it invalidates old approval; plain control stays direct', () => {
  const plain = buildFormsInterchangePackage([base]);
  assert.equal(plain.manifest.exportStatus,'full_direct');
  assert.equal(validateFormsExportApproval(plain).ok,true);
  const q = {...base,media:{type:'image',svg,alt:'شكل هندسي'}};
  const pkg = needsMediaReview(q);
  const changed = buildFormsInterchangePackage([{...q,media:{...q.media,svg:svg.replace('L5 1','L5 2')}}]);
  assert.notEqual(changed.approvalHash,pkg.approvalHash);
  assert.equal(validateFormsExportApproval(changed,acknowledged(pkg)).code,'stale_forms_approval');
  const google = buildGoogleFormsInterchangePayload([q]);
  assert.equal(google.exportStatus,'converted_with_review');
  assert.equal(google.liveVerified,false);
});

check('Option images and images inside reading descendants cannot remain an unreviewed direct transfer', () => {
  const optionImage = {...base,options:[{id:'a',text:'',media:{type:'image',src:'/assets/triangle.png',alt:'الشكل الأول'}},{id:'b',text:'',media:{type:'image',svg,alt:'الشكل الثاني'}}]};
  needsMediaReview(optionImage);
  needsMediaReview({...base,media:undefined,items:[{id:'image-item',text:'عنصر',media:{svg}}]});
  needsMediaReview({id:'forms-guard-reading-image',type:'reading_comprehension',stem:'اقرأ الوصف ثم أجب.',passage:'لدى الطفل بطاقتان هندسيتان.',subQuestions:[optionImage],answerKey:{[base.id]:'a'},points:2});
});

check('Unsupported reading children are refused before mapping in both providers, even with conversion acknowledgement', () => {
  for (const type of ['matching','classification','listening','reading_comprehension']) {
    const child = {id:'guard-child',type,stem:'صل كل عنصر بما يناسبه.',points:2,items:[{id:'left',text:'عنصر'}],targets:[{id:'right',text:'هدف'}],answerKey:{left:'right'}};
    const q = {id:'guard-parent',type:'reading_comprehension',stem:'اقرأ ثم أجب.',passage:'نص القراءة التجريبي.',points:2,subQuestions:[child],answerKey:{'guard-child':child.answerKey}};
    for (const build of [buildFormsInterchangePackage,buildGoogleFormsInterchangePayload]) {
      assert.throws(() => build([q],{teacherChoice:'converted_review_acknowledged'}), e => e.status===422 && e.code==='unsupported_forms_subquestion' && e.extra.subQuestionId==='guard-child' && e.extra.type===type);
    }
  }
  const child = {id:'valid-child',type:'numeric',stem:'كم بطاقة لدى الطفل؟',answerKey:2,points:1};
  const valid = buildFormsInterchangePackage([{id:'valid-parent',type:'reading_comprehension',stem:'اقرأ ثم أجب.',passage:'لدى الطفل بطاقتان.',points:1,subQuestions:[child],answerKey:{'valid-child':2}}]);
  assert.equal(valid.questionMap[0].type,'numeric');
  assert.equal(valid.manifest.exportStatus,'converted_with_review');
});

const receipt = {schema:'wisaa.phase1.forms-transfer-loss-guard.v1',scope:'Three source-function regressions only; no canonical Worker, hosted provider, browser, live Forms creation or native Word acceptance.',source,sourceSha256:createHash('sha256').update(await fs.readFile(source)).digest('hex'),passed:checks.filter(x=>x.status==='pass').length,total:checks.length,checks};
await fs.mkdir(path.dirname(receiptPath),{recursive:true});
await fs.writeFile(receiptPath,JSON.stringify(receipt,null,2)+'\n');
console.log(JSON.stringify(receipt,null,2));
if (receipt.passed !== receipt.total) process.exitCode=1;
