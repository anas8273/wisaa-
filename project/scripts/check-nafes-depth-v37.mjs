// Independent checks on the real response extender and the existing, unmodified
// near-duplicate-aware coverage report. Usage: node scripts/check-nafes-depth-v37.mjs <coverage.json>
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {depthQuestions,depthUnits} from '../cloudflare/published81/nafes-depth-v37.mjs';
import {extendQuestionResponse} from '../cloudflare/published81/question-variety.mjs';
import {reviewedOptionEvidence} from '../cloudflare/published81/reviewed-distractors.mjs';
const coverage=JSON.parse(readFileSync(process.argv[2],'utf8'));
assert.equal(coverage.skills.length,310);
assert.equal(coverage.gaps.count,0);
assert.ok(coverage.skills.every(s=>s.uniqueTrainingNear>=5));
assert.equal(coverage.issues.P0.length+coverage.issues.P1.length+coverage.issues.P2count,0);
const ids=new Set(depthQuestions.map(q=>q.id));
assert.equal(ids.size,288);
assert.equal(new Set(depthQuestions.map(q=>[q.grade,q.subject,q.skill].join(':'))).size,216);
assert.equal(new Set(depthQuestions.map(q=>q.question.trim())).size,288);
const byKey=[0,0,0,0];
for(const q of depthQuestions){
  assert.equal(q.reassessment,false);
  assert.equal(q.provenance.officialQuestion,false);
  assert.equal(new Set(q.options).size,4);
  assert.equal(reviewedOptionEvidence[q.id].reasons[q.correct],q.explanation);
  byKey[q.correct]++;
}
assert.deepEqual(byKey,[72,72,72,72]);
const served={};
for(const route of ['easy-plan-resource-index','easy-practice-v2','easy-generated-catalog','reassessment']){
 const path='/'+route+'.json';
 const body=extendQuestionResponse(path,{questions:[],units:[],videos:[],activityUnits:[]});
 extendQuestionResponse(path,body);
 const extra=body.questions.filter(q=>ids.has(q.id));
 served[route]=extra.length;
 if(route==='reassessment'){assert.equal(extra.length,0);continue}
 assert.equal(extra.length,288);
 assert.deepEqual(new Set(extra.map(q=>q.id)),ids);
 if(route==='easy-plan-resource-index'){
   for(const q of extra)for(const field of ['question','options','correct','explanation'])assert.equal(Object.hasOwn(q,field),false);
   const activityIds=body.units.filter(u=>u.id.startsWith('depth37-')).flatMap(u=>u.questionIds);
   assert.equal(activityIds.length,288);
   assert.deepEqual(new Set(activityIds),ids);
 }
}
console.log({served,activities:depthUnits.length,byKey,minimumDistinctTraining:Math.min(...coverage.skills.map(s=>s.uniqueTrainingNear)),humanSignOff:false});
