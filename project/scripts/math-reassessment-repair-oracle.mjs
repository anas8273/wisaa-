// Test-only oracle: derive the inequality from its printed coefficients rather
// than trusting an authored proof or answer key. The hash pins the peer-reviewed
// wording; it is not used as a mathematical correctness oracle.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

export const mathRepairQuestionSha256='25264e0ca5e3595b227c4e16b3e5d702767e8a69ad04c6de47de9ad5f64c332e';
export const mathRepairSourceSha256='04ee0f9f3817a2da3b39a375b5ca8a825f79878aee7638544bc5e25200c35ebd';
const sha=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

function solvePrintedInequality(q){
  const match=q.question.match(/^ما مجموعة حلول المتباينة (\d+)x − (\d+) ≤ (\d+)x \+ (\d+)؟$/);
  assert(match,'Unsupported printed inequality');
  const [leftCoefficient,leftSubtrahend,rightCoefficient,rightConstant]=match.slice(1).map(Number);
  const coefficient=leftCoefficient-rightCoefficient;
  assert(coefficient>0,'This reviewed case divides by a positive coefficient');
  const boundary=(leftSubtrahend+rightConstant)/coefficient;
  const matches=q.options.flatMap((option,index)=>{
    const parsed=option.replaceAll('−','-').match(/^x (≤|≥) (-?\d+(?:\.\d+)?)$/);
    assert(parsed,'Unsupported answer notation');
    return parsed[1]==='≤'&&Number(parsed[2])===boundary?[index]:[];
  });
  assert.deepEqual(matches,[q.correct],'Printed inequality has an incorrect or ambiguous key');
  // Check the inclusive boundary and witnesses on both sides in the original
  // two-sided expression, independently of the rearranged answer notation.
  const truth=x=>leftCoefficient*x-leftSubtrahend<=rightCoefficient*x+rightConstant;
  assert.equal(truth(boundary),true);
  assert.equal(truth(boundary-1),true);
  assert.equal(truth(boundary+1),false);
  return {method:'printed-two-sided-linear-inequality',coefficient,boundary,relation:'≤',matchingOptionCount:matches.length,boundaryIncluded:true};
}

export function auditMathReassessmentRepair(questions){
  assert.equal(questions.length,1);
  const q=questions[0];
  assert.equal(q.id,'repair29-g9-math-47-both-sides');
  assert.equal(q.referenceQuestionId,'test-g9-math-47');
  assert.equal(q.grade,'g9');assert.equal(q.subject,'math');
  assert.equal(q.skill,'المتباينات');assert.equal(q.group,'الجبر والدوال');
  assert.equal(sha(q),mathRepairQuestionSha256,'Reviewed follow-up content changed');
  const arithmetic=solvePrintedInequality(q);
  assert.throws(()=>solvePrintedInequality({...q,correct:1}),/incorrect or ambiguous/);
  assert.throws(()=>solvePrintedInequality({...q,question:q.question.replace('5x','6x')}),/incorrect or ambiguous/);
  return {id:q.id,anchor:q.referenceQuestionId,questions:1,contentSha256:sha(q),sourceModuleSha256:mathRepairSourceSha256,reviewMethod:'two-agent-complete-stem-options-explanation-and-task-difference-review',arithmetic,wrongKeyMutationRejected:true,changedPrintedCoefficientRejected:true,humanSubjectTeacherApproval:false};
}
