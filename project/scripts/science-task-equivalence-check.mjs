import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {applyReviewedTaskIds, reviewedTaskId, scienceEvidenceGroups} from '../cloudflare/published81/reviewed-task-equivalence.mjs';
import {createQuestionSelection, selectionScript} from '../cloudflare/published81/question-selection.mjs';
import {balancedStudentAssessment,localReassessmentCandidates} from '../cloudflare/published81/student-journey.mjs';
import {questionSignature,selectIndependentPlan} from '../cloudflare/published81/independent-reassessment.js';

export function checkScienceTaskIdentity(questions){
 const byId=new Map(questions.map(q=>[q.id,q]));
 assert.equal(scienceEvidenceGroups.length,7);assert.equal(new Set(scienceEvidenceGroups.flat()).size,14);
 const context={window:{}};runInNewContext(selectionScript,context);
 const results=[];
 for(const group of scienceEvidenceGroups){
  const pair=group.map(id=>byId.get(id));assert(pair.every(Boolean));
  const [a,b]=pair;assert.equal(a.grade,b.grade);assert.equal(a.subject,'science');assert.equal(b.subject,a.subject);assert.equal(a.skill,b.skill);
  assert(pair.every(q=>q.evidenceId===group[0]));assert.equal(context.window.NafsSelection.uniqueRows(pair).length,1);
  const storage={value:null,getItem(){return this.value;},setItem(k,v){this.value=v;}};
  const old=createQuestionSelection({storage,random:()=>0}),current=createQuestionSelection({storage,scienceEquivalenceGroups:scienceEvidenceGroups,random:()=>0});
  assert.equal(old.uniqueRows(pair).length,2);old.remember([a]);assert.equal(current.summary(current.choose([b],1)).repeatedCount,1);
  assert.equal(balancedStudentAssessment(pair,{},2).length,1);
  const historical=pair.map(q=>({...q,evidenceId:q.id}));assert.equal(balancedStudentAssessment(historical,{},2).length,2);
  for(const [original,alias] of [[a,b],[b,a]]){
   assert.equal(localReassessmentCandidates(pair,original).length,0);
   const input={source:{assignment:{id:'test',grade:a.grade,subject:'science'},questions:[]},plan:{eligible:true,skills:[{id:a.skill,name:a.skill}],worksheet:{questions:[]},learningTargets:[{skillId:a.skill}],warnings:[]},bank:[alias],skillKey:q=>q.skill,renderQuestion:q=>q};
   const ready=selectIndependentPlan(input);assert.deepEqual(ready.questionIds,[alias.id]);assert(ready.warnings.some(w=>w.includes('لا تكفي وحدها')));
   const snapshot={...original};delete snapshot.evidenceId;delete snapshot.subject; // Older classroom snapshots carry the subject on their assignment.
   const check=changes=>assert.equal(selectIndependentPlan({...input,...changes}).reasonCode,'independent_questions_exhausted');
   check({source:{...input.source,questions:[snapshot]}});check({plan:{...input.plan,worksheet:{questions:[snapshot]}}});check({history:[{questions:[snapshot]}]});
   assert.equal(questionSignature(snapshot,a.grade,'science'),questionSignature(alias,a.grade,'science'));
  }
  const control=questions.find(q=>q.grade===a.grade&&q.skill===a.skill&&!reviewedTaskId(q,'science')&&q.question!==a.question);
  assert(control);assert.equal(localReassessmentCandidates([...pair,control],a).some(q=>q.id===control.id),true);
  assert.notEqual(questionSignature(a,a.grade,'science'),questionSignature({...control,evidenceId:a.evidenceId},a.grade,'science'));
  const foreign={id:a.id,subject:'reading',evidenceId:'retained'};applyReviewedTaskIds([foreign]);assert.equal(foreign.evidenceId,'retained');
  results.push({ids:group,skill:a.skill,grade:a.grade,independentNegativeControl:control.id});
 }
 return results;
}
