#!/usr/bin/env node
// Narrow semantic-identity regression fixtures. No provider or broad math solver claim.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {evaluateAssessmentReadiness, validateQuestionBatch} from '../cloudflare/published81/wisaa/wisaa-question-validator.mjs';
import {resolveQuestionOptionKey} from '../cloudflare/published81/wisaa/question-plan.mjs';

const project=path.resolve(import.meta.dirname,'..');
const file=path.join(project,'cloudflare/published81/wisaa/wisaa-question-validator.mjs');
const output=path.resolve(process.argv[2]||path.join(project,'../../phase1-implementation-evidence/arithmetic-duplicates.json'));
const before=await fs.readFile(file), checks=[];
const spec={language:'ar',subjectId:'math',gradeId:'p3',requestedCount:2};
const question=(id,stem,answer)=>({id,type:'mcq',stem,options:[answer,answer+1,answer+2,answer+3].map((n,i)=>({id:`${id}-o${i+1}`,text:String(n)})),answerKey:`${id}-o1`,correctIndex:0,correctOptionId:`${id}-o1`,points:1,difficulty:'medium',skillId:'synthetic-arithmetic'});
const hasNear=result=>result.warnings.some(w=>(w.codes||[]).includes('near_duplicate'));
async function test(name,fn){try{const facts=await fn();checks.push({name,passed:true,...(facts?{facts}:{})});}catch(e){checks.push({name,passed:false,error:String(e.stack||e)});}}

await test('S05 original audit wording is flagged for review without deletion or key mutation',()=>{
  const questions=[question('a','ما ناتج جمع ٤ و٦؟',10),question('b','احسب مجموع العددين ٦ و٤.',10)], original=JSON.stringify(questions);
  const result=evaluateAssessmentReadiness(questions,spec);
  assert(hasNear(result));assert.equal(result.hasCriticalErrors,false);assert.equal(result.exportReady,false);
  assert.equal(evaluateAssessmentReadiness(questions,{...spec,teacherApproved:true}).exportReady,true);
  const batch=validateQuestionBatch(questions,spec,{strict:false,quarantineWarnings:false});
  assert.equal(batch.accepted.length,2);assert.equal(batch.rejected.length,0);assert(batch.accepted[1].reviewWarnings.includes('near_duplicate'));
  const selected=resolveQuestionOptionKey(batch.accepted[1].answerKey,batch.accepted[1].options);
  assert.equal(batch.accepted[1].options[selected].id,questions[1].answerKey);assert.equal(JSON.stringify(questions),original);
  return {accepted:2,rejected:0,explicitTeacherReviewRequired:true,automaticDeletion:false};
});

const positives=[
  ['Addition in words and symbols','أوجد مجموع العددين ٤ و٦.','احسب ٦ + ٤',10],
  ['Multiplication in words with commuted operands','ما حاصل ضرب ٤ في ٦؟','احسب ضرب العددين ٦ و٤.',24],
  ['Multiplication in words and symbols','احسب ضرب العددين ٤ و٦.','أوجد ناتج ٦ × ٤',24],
  ['Subtraction wording uses from-order correctly','ما ناتج طرح ٣ من ٨؟','احسب ٨ - ٣',5],
  ['Division wording keeps dividend and divisor','ما ناتج قسمة ٨ على ٢؟','أوجد ناتج ٨ ÷ ٢',4],
  ['Signed addition stays an explicit two-operand computation','احسب -٢ + ٣','ما ناتج ٣ + -٢؟',1],
];
for(const [name,a,b,answer] of positives)await test(name,()=>{
  const result=evaluateAssessmentReadiness([question('a',a,answer),question('b',b,answer)],spec);
  assert(hasNear(result),JSON.stringify(result));assert.equal(result.hasCriticalErrors,false,JSON.stringify(result));
});

const negatives=[
  ['Equal result with different operands is not a duplicate','ما ناتج جمع ٤ و٦؟','احسب مجموع العددين ٥ و٥.',10,10],
  ['Different operations with the same operands remain distinct','ما ناتج جمع ٤ و٦؟','احسب ضرب العددين ٤ و٦.',10,24],
  ['Equal answers cannot collapse addition and multiplication','احسب ٢ + ٢','أوجد ناتج ٢ × ٢',4,4],
  ['Subtraction is not commutative','احسب ٨ - ٣','أوجد ناتج ٣ - ٨',5,-5],
  ['Division is not commutative','احسب ٨ ÷ ٢','أوجد ناتج ٢ ÷ ٨',4,0.25],
  ['Swapping from in word subtraction changes meaning','ما ناتج طرح ٣ من ٨؟','احسب ناتج طرح ٨ من ٣.',5,-5],
  ['A contextual task is not stripped down to its numbers','جمع خالد ٤ كرات ثم ٦ كرات. كم كرة جمع؟','احسب مجموع العددين ٦ و٤.',10,10],
  ['Different contextual goals are not grouped by arithmetic operands','اشترى خالد ٤ أقلام ومعه ٦ أقلام. كم قلمًا لديه؟','كتب خالد الرقمين ٤ و٦. ما الرقم الأكبر؟',10,6],
  ['Representation instructions are not silently removed','احسب مجموع العددين ٤ و٦.','احسب مجموع العددين ٤ و٦ باستخدام خط الأعداد.',10,10],
  ['A third operand remains outside the narrow fingerprint','احسب ٤ + ٦ + ٢','أوجد ناتج ٦ + ٤ + ٢',12,12],
];
for(const [name,a,b,answerA,answerB] of negatives)await test(name,()=>{
  const result=evaluateAssessmentReadiness([question('a',a,answerA),question('b',b,answerB)],spec);
  assert.equal(hasNear(result),false,JSON.stringify(result));
  assert(!result.criticalErrors.some(e=>e.codes.includes('duplicate_question')),JSON.stringify(result));
});
await test('Different attached reading contexts are preserved by the readiness comparison',()=>{
  const a={...question('a','ما ناتج جمع ٤ و٦؟',10),passage:'سياق اصطناعي أول مستقل.'};
  const b={...question('b','احسب مجموع العددين ٦ و٤.',10),passage:'سياق اصطناعي ثان مستقل.'};
  assert.equal(hasNear(evaluateAssessmentReadiness([a,b],spec)),false);
});
await test('Exact duplicates remain a blocking error even after acknowledgement',()=>{
  const a=question('a','احسب ٤ + ٦',10),b={...a,id:'b'};
  const result=evaluateAssessmentReadiness([a,b],{...spec,teacherApproved:true});
  assert.equal(result.exportReady,false);assert(result.criticalErrors.some(e=>e.codes.includes('duplicate_question')));
});
const after=await fs.readFile(file), report={schema:'wisaa.phase1.arithmetic-near-duplicate.v1',finishedAtUtc:new Date().toISOString(),source:file,sourceSha256:createHash('sha256').update(before).digest('hex'),sourceUnchanged:before.equals(after),passed:checks.filter(c=>c.passed).length,failed:checks.filter(c=>!c.passed).length,checks,limits:['Only complete explicit two-operand computations are fingerprinted.','Addition and multiplication use commutativity; subtraction and division preserve semantic operand order.','No general word-problem equivalence, answer validity, difficulty calibration or curriculum-approval claim.','Near duplicates require current teacher review; they are not automatically deleted.']};
await fs.mkdir(path.dirname(output),{recursive:true});await fs.writeFile(output,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({passed:report.passed,failed:report.failed,sourceUnchanged:report.sourceUnchanged,output},null,2));
if(report.failed||!report.sourceUnchanged)process.exitCode=1;
