// Ordinary local assessments share a receipt between tabs that resume the same round.
// Timed sections, activities and imported historical results retain their existing contracts.
export function patchUntimedLearningAttempts(source) {
  const replace = (previous, next) => {
    if (!source.includes(previous) || source.indexOf(previous) !== source.lastIndexOf(previous))
      throw Error('untimed_assessment_boundary_changed: ' + previous.slice(0, 80));
    source = source.replace(previous, () => next);
  };
  const helpers = `
 function untimedAssessment(s){return s&&!s.timing&&(s.mode==='test'||s.mode==='diagnostic');}
 function validStudyId(id){return typeof id==='string'&&/^(?:[a-f0-9]{32}|legacy:[0-9]{1,16}:[a-f0-9]{8})$/.test(id);}
 function legacyStudyId(a){
  // All tabs must derive the same ID when they restore a pre-ID unfinished round.
  let hash=2166136261;
  for(const ch of JSON.stringify([a.grade,a.subject,a.mode,a.ids]))hash=Math.imul(hash^ch.charCodeAt(0),16777619);
  return 'legacy:'+Math.max(0,Math.trunc(a.started))+':'+(hash>>>0).toString(16).padStart(8,'0');
 }
 function newStudyId(){return Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');}
 function mergeStudyProgress(base,local,remote){
  const responses={...remote.responses};
  for(const [id,answer] of Object.entries(local.responses)){
   if(!responses[id]||JSON.stringify(answer)!==JSON.stringify(base?.responses?.[id]))responses[id]=answer;
  }
  return {...local,responses,hints:{...local.hints,...remote.hints},orders:{...local.orders,...remote.orders}};
 }
 function syncStudyControls(active){
  const form=area.querySelector('#answerForm');if(!form)return;
  const answer=active.responses[active.ids[active.index]];
  for(const input of form.querySelectorAll('input[name="answer"]')){
   input.checked=Number(input.value)===answer?.choice;
   input.closest('label').classList.toggle('chosen',input.checked);
  }
  const first=firstUnanswered(active);
  for(const button of area.querySelectorAll('[data-jump]')){
   const index=Number(button.dataset.jump),answered=Boolean(active.responses[active.ids[index]]?.locked);
   button.disabled=index>first;button.classList.toggle('answered',answered);
   button.setAttribute('aria-label','السؤال '+ar(index+1)+(answered?'، أُجيب عنه':''));
  }
  const advance=area.querySelector('[data-do="next"],[data-do="finish"]');
  if(advance)advance.disabled=!answer?.locked;
  const instruction=area.querySelector('[data-learning-next-hint]');
  if(instruction&&answer?.locked)instruction.textContent='تُعرض النتيجة عند الإنهاء';
 }
 function showCommittedStudy(previous){
  if(view!=='practice')return;
  const active=learn.active;
  const visibleReceipt=practiceScreen==='result'&&area.querySelector('.result-hero')?.dataset.studyAttemptId;
  if(visibleReceipt&&visibleReceipt!==active?.studyAttemptId){practiceSetup();return;}
  if(practiceScreen==='round'&&previous?.studyAttemptId&&previous.studyAttemptId!==active?.studyAttemptId){practiceSetup();return;}
  if(practiceScreen==='setup'&&active?.studyAttemptId&&!active.finished&&previous?.studyAttemptId!==active.studyAttemptId){
   if(!area.querySelector('.resume-banner'))area.querySelector('.mode-grid')?.insertAdjacentHTML('beforebegin',sessionBanner());
   return;
  }
  if(!previous?.studyAttemptId||!['round','result'].includes(practiceScreen))return;
  const receipt=learn.sessions.find(s=>s.studyAttemptId===previous.studyAttemptId);
  if(!receipt){
   if(practiceScreen==='round'&&active?.studyAttemptId===previous.studyAttemptId&&!active.finished&&JSON.stringify(previous.responses)!==JSON.stringify(active.responses))syncStudyControls(active);
   return;
  }
  if(active?.studyAttemptId===previous.studyAttemptId&&active.finished){
   if(!previous.finished||JSON.stringify(previous.responses)!==JSON.stringify(active.responses)){
    lastResult=receipt;renderResult();
   }
  }else{practiceSetup();}
 }
 `;
  replace(' const answerKey=a=>a.timedPracticeId?', helpers+"const answerKey=a=>a.studyAttemptId?'study:'+a.studyAttemptId:a.timedPracticeId?");
  replace(' const sessionKey=s=>s.timing?', " const sessionKey=s=>s.studyAttemptId?'study:'+s.studyAttemptId:s.timing?");
  replace('  const timedId=local.active?.timing?.id;', `  const studyId=local.active?.studyAttemptId;
  // Finalized assessments also stamp every scored answer. A receipt can leave
  // the 60-session history while one of those five-per-question rows remains.
  const hasStudyEvidence=studyId&&(remote.sessions.some(s=>s.studyAttemptId===studyId)||
   local.active.ids.some(id=>remote.answers[id]?.some(row=>row.studyAttemptId===studyId)));
  // Once the entire retained history postdates a displaced round, its stale
  // tab must not recreate expired results or replace the current round.
  const pastStudyWindow=studyId&&base.active?.studyAttemptId===studyId&&remote.active?.studyAttemptId!==studyId&&
   remote.sessions.length===60&&remote.sessions.every(s=>s.time>local.active.started);
  const completedStudy=hasStudyEvidence||pastStudyWindow;
  const timedId=local.active?.timing?.id;`);
  replace('   const current=previousTimedResult?', `   const current=completedStudy?[...localRows.filter(a=>a.studyAttemptId!==studyId),...remoteRows.filter(a=>a.studyAttemptId===studyId)]:previousTimedResult?`);
  replace('  if(previousTimedResult)active=remote.active;', `  const oldStudyId=base.active?.studyAttemptId;
  const clearedOlderStudy=oldStudyId&&!local.active&&remote.active&&remote.active.studyAttemptId!==oldStudyId;
  if(clearedOlderStudy||completedStudy||previousTimedResult)active=remote.active;
  else if(studyId&&remote.active?.studyAttemptId===studyId&&!local.active.finished){
   active=mergeStudyProgress(base.active?.studyAttemptId===studyId?base.active:null,local.active,remote.active);
  }`);
  replace('  const sessions=previousTimedResult?', `  const sessions=completedStudy?[...local.sessions.filter(s=>s.studyAttemptId!==studyId),...remote.sessions.filter(s=>s.studyAttemptId===studyId)]:previousTimedResult?`);
  replace('  onCommit(durable){restoreSectionedViewAfterCommit', '  onCommit(durable){const oldStudy=learn.active;restoreSectionedViewAfterCommit');
  replace("learn=durable;learningBaseline=copyLearning(learn);window.dispatchEvent", "learn=durable;learningBaseline=copyLearning(learn);showCommittedStudy(oldStudy);window.dispatchEvent");
  replace('  const operation={base:copyLearning(learningBaseline)', '  if(untimedAssessment(learn.active)&&!learn.active.studyAttemptId)learn.active.studyAttemptId=newStudyId();\n  const operation={base:copyLearning(learningBaseline)');
  replace('assisted:a.assisted,time:a.time,...(/^[a-f0-9]{32}$/.test(a.timedPracticeId', 'assisted:a.assisted,time:a.time,...(validStudyId(a.studyAttemptId)?{studyAttemptId:a.studyAttemptId}:{}),...(/^[a-f0-9]{32}$/.test(a.timedPracticeId');
  replace('score:s.score,total:s.total,...(s.timing', 'score:s.score,total:s.total,...(untimedAssessment(s)&&!s.source&&validStudyId(s.studyAttemptId)?{studyAttemptId:s.studyAttemptId}:{}),...(s.timing');
  replace('   if(clean.active.finished&&!clean.active.timing', '   if(untimedAssessment(clean.active))clean.active.studyAttemptId=validStudyId(a.studyAttemptId)?a.studyAttemptId:legacyStudyId(clean.active);\n   if(clean.active.finished&&!clean.active.timing');
  replace('time:s.timing?.endedAt??Date.now(),...(s.timing?{timedPracticeId:s.timing.id}', 'time:s.timing?.endedAt??Date.now(),...(s.studyAttemptId?{studyAttemptId:s.studyAttemptId}:{}),...(s.timing?{timedPracticeId:s.timing.id}');
  replace('time:s.timing?.endedAt??Date.now(),...(s.timing?{started:s.started,timing:{...s.timing}}', 'time:s.timing?.endedAt??Date.now(),...(s.studyAttemptId?{studyAttemptId:s.studyAttemptId}:{}),...(s.timing?{started:s.started,timing:{...s.timing}}');
  replace('const attempt=s.timing?learn.active:s;if(s.timing&&', 'const attempt=s.timing||s.studyAttemptId?learn.active:s;if(s.studyAttemptId&&(attempt?.studyAttemptId!==s.studyAttemptId||attempt.finished))return;if(s.timing&&');
  replace('Number(button.dataset.jump)>firstUnanswered(s));', 'Number(button.dataset.jump)>firstUnanswered(attempt));');
  replace(' }\n function gameProgress(){', "  if(s.studyAttemptId){const hero=area.querySelector('.result-hero');if(hero)hero.dataset.studyAttemptId=s.studyAttemptId;}\n }\n function gameProgress(){");
  replace("if(action==='new-round'){learn.active=null;", "if(action==='new-round'){const receipt=area.querySelector('.result-hero')?.dataset.studyAttemptId;if(receipt&&learn.active?.studyAttemptId!==receipt){practiceSetup();return;}learn.active=null;");
  replace('  learn=mergeLearning(remote,{keepRound:Boolean', '  const oldStudy=learn.active;learn=mergeLearning(remote,{keepRound:Boolean');
  replace('learningBaseline=JSON.parse(JSON.stringify(remote));window.refreshPlanContext?.();','learningBaseline=JSON.parse(JSON.stringify(remote));showCommittedStudy(oldStudy);window.refreshPlanContext?.();');
  return source;
}
