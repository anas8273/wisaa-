import assert from 'node:assert/strict';
import {outcomeCoverageCatalog,outcomeCoverageAnchorIds} from '../cloudflare/published81/outcome-coverage-catalog.mjs';
import {scienceOutcomeCoverageCatalog,scienceOutcomeCoverageAnchorIds} from '../cloudflare/published81/science-outcome-coverage.mjs';
import {readingOutcomeCoverageCatalog,readingOutcomeCoverageAnchorIds} from '../cloudflare/published81/reading-outcome-coverage.mjs';
import {mathOutcomeCoverageCatalog,mathOutcomeCoverageAnchorIds} from '../cloudflare/published81/math-outcome-coverage.mjs';
import {mathReassessmentRepairQuestions} from '../cloudflare/published81/math-reassessment-repair.mjs';
import {reassessmentGapQuestions} from '../cloudflare/published81/reassessment-gap-items.mjs';
import {round3Catalog,validateRound3Catalog} from '../cloudflare/published81/round3-skill-completion.mjs';
import {additionalCatalog} from '../cloudflare/published81/question-variety.mjs';

// These are the audited totals before the separately authored outcome catalogs.
// Do not derive expectations from the worker response under test. The additive
// catalogs run their own content validators when imported. The independently
// fixed additions below also reject omission of an entire approved catalog.
export const catalogBaseline=Object.freeze({questions:2295,activityUnits:337,skills:259,additionalQuestions:1158});
export const approvedOutcomeCounts=Object.freeze({science:Object.freeze({questions:24,skills:9}),reading:Object.freeze({questions:10,skills:5}),math:Object.freeze({questions:96,skills:37})});
const approved=[
 ['science',scienceOutcomeCoverageCatalog,scienceOutcomeCoverageAnchorIds],
 ['reading',readingOutcomeCoverageCatalog,readingOutcomeCoverageAnchorIds],
 ['math',mathOutcomeCoverageCatalog,mathOutcomeCoverageAnchorIds],
];
const sortedIds=rows=>rows.map(row=>row.id).sort();
for(const [subject,catalog,anchorIds] of approved){
 const fixed=approvedOutcomeCounts[subject];
 assert.equal(catalog.questions.length,fixed.questions,subject+' approved question count changed');
 assert.equal(catalog.skills.length,fixed.skills,subject+' approved skill count changed');
 assert.equal(catalog.activityUnits.length,fixed.skills,subject+' approved activity count changed');
 assert.equal(anchorIds.length,fixed.skills,subject+' approved anchor count changed');
 assert(catalog.questions.every(q=>q.subject===subject),subject+' source contains a different subject');
 assert.deepEqual(sortedIds(outcomeCoverageCatalog.questions.filter(q=>q.subject===subject)),sortedIds(catalog.questions),subject+' aggregate IDs differ from approved source');
 assert.deepEqual(sortedIds(outcomeCoverageCatalog.activityUnits.filter(unit=>unit.subject===subject)),sortedIds(catalog.activityUnits),subject+' aggregate activity IDs differ from approved source');
}
const approvedAnchors=approved.flatMap(([,catalog,ids])=>ids);
assert.deepEqual([...outcomeCoverageAnchorIds].sort(),approvedAnchors.slice().sort(),'Aggregate anchors differ from approved sources');
assert.deepEqual(outcomeCoverageCatalog.skills.map(s=>s.anchorId).sort(),approvedAnchors.slice().sort(),'Aggregate skills differ from approved sources');
const addedQuestions=Object.values(approvedOutcomeCounts).reduce((sum,value)=>sum+value.questions,0),addedSkills=Object.values(approvedOutcomeCounts).reduce((sum,value)=>sum+value.skills,0);
const {questions,activityUnits,skills}=outcomeCoverageCatalog;
assert.equal(questions.length,addedQuestions,'Aggregate question count differs from fixed additions');
assert.equal(activityUnits.length,addedSkills,'Aggregate activity count differs from fixed additions');
assert.equal(skills.length,addedSkills,'Aggregate skill count differs from fixed additions');
const anchors=new Set(outcomeCoverageAnchorIds),ids=new Set(questions.map(q=>q.id));
assert.equal(anchors.size,outcomeCoverageAnchorIds.length,'Duplicate outcome anchor IDs');
assert.equal(ids.size,questions.length,'Duplicate outcome question IDs');
assert.equal(skills.length,anchors.size,'Every new skill needs one registered anchor');
assert.equal(activityUnits.length,anchors.size,'Every new skill needs one activity');
assert.equal(new Set(activityUnits.map(unit=>unit.id)).size,activityUnits.length,'Duplicate outcome activity IDs');
for(const id of anchors){
 const anchor=questions.find(q=>q.id===id);
 assert(anchor&&anchor.referenceQuestionId===id&&anchor.baseQuestionId===id&&!anchor.reassessment,'Invalid registered outcome anchor '+id);
 const family=questions.filter(q=>q.referenceQuestionId===id);
 assert(family.length>=2,'New skill needs distinct usable questions '+id);
 assert(family.every(q=>q.grade===anchor.grade&&q.subject===anchor.subject&&q.skillId===anchor.skillId),'Outcome family changed identity '+id);
 assert(activityUnits.some(unit=>unit.questionIds.includes(id)&&unit.questionIds.every(questionId=>family.some(q=>q.id===questionId))),'Missing linked outcome activity '+id);
}
for(const q of questions)assert(anchors.has(q.referenceQuestionId),'Unregistered outcome question '+q.id);
// This is a separate repair to an existing skill, not a new outcome skill or
// a retroactive change to the historical fresh28/baseline totals.
const repairQuestionCount=1,approvedRepairId='repair29-g9-math-47-both-sides',repairAnchorId='test-g9-math-47';
assert.equal(mathReassessmentRepairQuestions.length,repairQuestionCount,'Approved repair count changed');
assert.deepEqual(mathReassessmentRepairQuestions.map(q=>q.id),[approvedRepairId],'Approved repair ID changed');
const repair=mathReassessmentRepairQuestions[0];
assert.equal(repair.referenceQuestionId,repairAnchorId);assert.equal(repair.baseQuestionId,repairAnchorId);assert.equal(repair.skillId,'skill-'+repairAnchorId);
assert.equal(repair.grade,'g9');assert.equal(repair.subject,'math');assert.equal(repair.reassessment,false);
assert(!ids.has(repair.id)&&!repair.id.startsWith('fresh28-'),'Repair must remain separate from outcome/fresh28 additions');
assert.deepEqual(additionalCatalog.questions.filter(q=>q.id===approvedRepairId),mathReassessmentRepairQuestions,'Repair missing or changed in assembled additions');
export const outcomeQuestionIds=Object.freeze(questions.map(q=>q.id));
export const reassessmentRepairQuestionIds=Object.freeze([approvedRepairId]);
validateRound3Catalog();
const round3QuestionCount=108,round3TrainingCount=62,round3ReassessmentCount=46,round3ActivityUnitCount=29;
assert.equal(round3Catalog.questions.length,round3QuestionCount,'Approved round3 question count changed');
assert.equal(round3Catalog.questions.filter(q=>!q.reassessment).length,round3TrainingCount,'Approved round3 training count changed');
assert.equal(round3Catalog.questions.filter(q=>q.reassessment).length,round3ReassessmentCount,'Approved round3 reassessment count changed');
assert.equal(round3Catalog.activityUnits.length,round3ActivityUnitCount,'Approved round3 activity unit count changed');
export const round3QuestionIds=Object.freeze(round3Catalog.questions.map(q=>q.id));
const reassessmentGapCount=28;
export const reassessmentGapQuestionIds=Object.freeze(reassessmentGapQuestions.map(q=>q.id));
assert.equal(new Set(reassessmentGapQuestionIds).size,reassessmentGapCount,'Missing or duplicate reassessment question');
assert.equal(new Set(reassessmentGapQuestions.map(q=>q.skillId)).size,reassessmentGapCount,'Each gap needs its own skill');
assert(reassessmentGapQuestions.every(q=>q.reassessment),'These questions belong to the reassessment bank');
export const gradeThreePracticeModes=Object.freeze({
 'order-g3-equivalent-fractions':'order',
 'error-g3-equal-groups':'error',
 'quiz-g3-plane-shapes':'quiz',
});
export const catalogContract=Object.freeze({
 questions:catalogBaseline.questions+addedQuestions+repairQuestionCount+round3QuestionCount+reassessmentGapCount,
 activityUnits:catalogBaseline.activityUnits+addedSkills+round3ActivityUnitCount+Object.keys(gradeThreePracticeModes).length,
 skills:catalogBaseline.skills+addedSkills,
 additionalQuestions:catalogBaseline.additionalQuestions+addedQuestions+repairQuestionCount+round3QuestionCount+reassessmentGapCount,
 reassessmentGapQuestions:reassessmentGapCount,
 outcomeQuestions:addedQuestions,
 outcomeActivityUnits:addedSkills,
 outcomeSkills:addedSkills,
 reassessmentRepairQuestions:repairQuestionCount,
 round3Questions:round3QuestionCount,
 round3ActivityUnits:round3ActivityUnitCount,
});
