import assert from 'node:assert/strict';

// The source-mode tests also exercise the frozen client before this feature.
// Extract its helpers only when the routed client actually includes them.
export function untimedAssessmentNames(code) {
  return code.includes('function untimedAssessment(')
    ? ['untimedAssessment','validStudyId','legacyStudyId','newStudyId','mergeStudyProgress','syncStudyControls','showCommittedStudy']
    : [];
}

export function checkUntimedAssessmentReceipts(c) {
  const clone=value=>structuredClone(value);
  const id=c.newStudyId();
  assert.match(id,/^[a-f0-9]{32}$/);
  assert.notEqual(id,c.newStudyId());
  const ids=c.bank.questions.filter(q=>q.grade==='g3'&&q.subject==='math'&&!q.reassessment).slice(0,3).map(q=>q.id);
  const started=1_790_000_000_000;
  const state=c.initial();
  state.active={grade:'g3',subject:'math',mode:'test',ids,index:0,orders:{},responses:{},hints:{},started,finished:false,studyAttemptId:id};
  const base=c.validateLearning(state);
  const answer=choice=>({choice,locked:true,recorded:false});
  const left=clone(base),right=clone(base);
  left.active.responses[ids[0]]=answer(1);left.active.index=1;
  right.active.responses[ids[1]]=answer(2);right.active.index=2;
  const merged=c.mergeLearning(right,{base,local:left});
  assert.equal(merged.active.responses[ids[0]].choice,1);
  assert.equal(merged.active.responses[ids[1]].choice,2);
  assert.equal(merged.active.index,1);
  const first=clone(base),later=clone(base);
  for(const [i,next] of [first,later].entries()){
    next.active.finished=true;
    for(const qid of ids){
      const q=c.questionById(qid),choice=(q.correct+i)%4;
      next.active.responses[qid]={choice,locked:true,recorded:true};
      next.answers[qid]=[{correct:i===0,assisted:false,time:started+10+i,studyAttemptId:id}];
    }
    next.sessions=[{grade:'g3',subject:'math',mode:'test',time:started+10+i,score:i===0?3:0,total:3,assisted:0,studyAttemptId:id}];
  }
  const protectedResult=c.validateLearning(c.mergeLearning(first,{base,local:later}));
  assert.deepEqual(clone(protectedResult.sessions),clone(first.sessions));
  assert.deepEqual(clone(protectedResult.answers),clone(first.answers));
  assert.deepEqual(clone(protectedResult.active.responses),clone(first.active.responses));
  const nextRound=clone(first);
  nextRound.active={...clone(base.active),studyAttemptId:c.newStudyId(),started:started+100};
  const late=c.mergeLearning(nextRound,{base,local:later});
  assert.equal(late.active.studyAttemptId,nextRound.active.studyAttemptId);
  assert.equal(late.sessions.length,1);
  const cleared=clone(first);cleared.active=null;
  assert.equal(c.mergeLearning(nextRound,{base:first,local:cleared}).active.studyAttemptId,nextRound.active.studyAttemptId);
  const full=clone(nextRound);
  full.sessions=Array.from({length:60},(_,i)=>({grade:'g3',subject:'math',mode:'test',time:started+200+i,score:1,total:1,assisted:0}));
  const aged=c.mergeLearning(full,{base,local:later});
  assert.equal(aged.sessions.length,60);assert.equal(aged.sessions.some(s=>s.studyAttemptId===id),false);
  assert.equal(aged.active.studyAttemptId,full.active.studyAttemptId);
  assert.equal(aged.answers[ids[0]].find(row=>row.studyAttemptId===id).correct,true);
  full.answers={};
  const expired=c.mergeLearning(full,{base,local:later});
  assert.equal(expired.sessions.some(s=>s.studyAttemptId===id),false);
  assert.equal(Object.values(expired.answers).flat().some(row=>row.studyAttemptId===id),false);
  assert.equal(expired.active.studyAttemptId,full.active.studyAttemptId);
  const legacy=clone(base);delete legacy.active.studyAttemptId;
  legacy.answers[ids[0]]=[{correct:false,assisted:false,time:started-150}];
  legacy.sessions=[{grade:'g3',subject:'math',mode:'test',time:started-150,score:0,total:1,assisted:0}];
  const restored=c.validateLearning(legacy),again=c.validateLearning(legacy);
  assert.match(restored.active.studyAttemptId,/^legacy:/);
  assert.equal(restored.active.studyAttemptId,again.active.studyAttemptId);
  assert.deepEqual(clone(restored.sessions),clone(legacy.sessions));
  assert.deepEqual(clone(restored.answers),clone(legacy.answers));
  assert.equal(c.validateLearning(restored).active.studyAttemptId,restored.active.studyAttemptId);
  assert(!c.untimedAssessment({mode:'practice'}));
  assert(!c.untimedAssessment({mode:'test',timing:{id}}));
  return 'Ordinary assessments retain edits to distinct questions, first confirmed grade and per-question receipts, a newer round and historical data without IDs.';
}
