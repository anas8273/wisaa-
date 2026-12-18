// Keep the browser runtime as source text so it survives Worker minification.
const runtime = String.raw`
 const timedPracticeMinutes=[30,40,45,60];
 let timedPracticeClock=null,timedPracticeTimer=null;
 function timedDeadline(round){return round.started+round.timing.minutes*60000;}
 function normalizeTimedPractice(value,started,finished){
  if(!value||!/^[a-f0-9]{32}$/.test(value.id)||!timedPracticeMinutes.includes(value.minutes)||!Number.isSafeInteger(started)||started<1)return null;
  const deadline=started+value.minutes*60000;
  if(!Number.isSafeInteger(deadline)||!Number.isSafeInteger(value.checkedAt)||value.checkedAt<started||value.checkedAt>deadline)return null;
  const timing={id:value.id,minutes:value.minutes,checkedAt:value.checkedAt};
  if(finished&&['submitted','expired','clock'].includes(value.reason)&&Number.isSafeInteger(value.endedAt)&&value.endedAt>=started&&value.endedAt<=deadline&&
     (value.reason==='expired'?value.endedAt===deadline:value.endedAt<deadline)){
   timing.endedAt=value.endedAt;
   timing.reason=value.reason;
  }
  return timing;
 }
 function timedPracticeNow(round){
  const wall=Date.now(),monotonic=performance.now();
  if(timedPracticeClock?.id!==round.timing.id){
   // A new document cannot measure elapsed time on a rolled-back wall clock.
   // Close on a substantial rollback rather than silently adding time.
   timedPracticeClock={id:round.timing.id,wall:Math.max(wall,round.timing.checkedAt),monotonic,rollback:wall+2000<round.timing.checkedAt};
  }
  const elapsed=timedPracticeClock.wall+Math.floor(Math.max(0,monotonic-timedPracticeClock.monotonic));
  const trusted=Math.max(wall,round.timing.checkedAt);
  if(trusted>elapsed){timedPracticeClock.wall=trusted;timedPracticeClock.monotonic=monotonic;}
  return {now:Math.max(trusted,elapsed),rollback:timedPracticeClock.rollback};
 }
 function timedRoundIsVisible(){
  return view==='practice'&&practiceScreen==='round';
 }
 function settleTimedPractice(){
  const round=learn.active;
  if(!round?.timing||round.finished)return false;
  const clock=timedPracticeNow(round),expired=clock.now>=timedDeadline(round);
  if(!expired&&!clock.rollback)return false;
  finish(expired?'expired':'clock',timedRoundIsVisible());
  return true;
 }
 function timedPracticeText(round){
  const seconds=Math.max(0,Math.ceil((timedDeadline(round)-timedPracticeNow(round).now)/1000));
  return ar(Math.floor(seconds/60))+':'+ar(seconds%60).padStart(2,ar(0));
 }
 function observeTimedPractice(flush=false){
  if(timedPracticeTimer!==null){clearTimeout(timedPracticeTimer);timedPracticeTimer=null;}
  const round=learn.active;
  if(!round?.timing||round.finished||settleTimedPractice())return;
  const now=Math.min(timedPracticeNow(round).now,timedDeadline(round));
  if(now-round.timing.checkedAt>=15000||flush&&now>round.timing.checkedAt){round.timing.checkedAt=now;void save();}
  if(timedRoundIsVisible()){
   const timer=$('[data-timed-remaining]'),warning=$('[data-timed-warning]');
   if(timer)timer.textContent=timedPracticeText(round);
   if(warning&&!timedPracticeClock.warned&&timedDeadline(round)-now<=60000){
    timedPracticeClock.warned=true;
    warning.textContent='بقيت دقيقة أو أقل.';
   }
  }
  if(!flush)timedPracticeTimer=setTimeout(observeTimedPractice,500);
 }
 function renderTimedPracticeSetup(){
  const selected=learn.grade==='g3'?40:45;
  const prior=learn.active&&!learn.active.finished;
  const options=timedPracticeMinutes.map(minutes=>'<option value="'+minutes+'"'+(minutes===selected?' selected':'')+'>'+ar(minutes)+' دقيقة</option>').join('');
  area.innerHTML=titleBlock('التدريب','محاكاة موقّتة','جولة تدريبية لمادة واحدة.')+
   '<section class="panel"><h2>'+grades[learn.grade]+' · '+subjectNames[learn.subject]+'</h2>'+
   '<p>حتى '+ar(30)+' سؤالًا. يمكنك تخطّي الأسئلة والرجوع إليها. يبدأ الوقت عند الضغط على زر البدء ويستمر عند مغادرة الصفحة. عند انتهائه تُحفظ الإجابات وتظهر النتيجة مع عدد الأسئلة المتروكة.</p>'+
   (prior?'<p>بدء المحاكاة يُغلق الجولة المحفوظة. يمكنك العودة إليها أولًا.</p>':'')+
   '<label class="journey-label" for="timedPracticeMinutes">مدة التدريب</label><select id="timedPracticeMinutes">'+options+'</select>'+
   '<div class="result-actions"><button type="button" class="button primary" data-do="start-timed-practice">ابدأ المحاكاة</button>'+
   (prior?'<button type="button" class="button light" data-do="resume">تابع الجولة المحفوظة</button>':'')+
   '<button type="button" class="text-button" data-do="cancel-mode">العودة إلى خيارات التدريب</button></div></section>';
 }
 function openTimedPractice(){
  practiceScreen='timed-setup';
  go('practice',{refresh:true});
 }
 function showTimedPracticeSubmission(round){
  const panel=$('[data-timed-submit-panel]');
  if(!panel)return;
  const blanks=round.ids.filter(id=>!round.responses[id]?.locked).length;
  $('[data-timed-submit-summary]').textContent=blanks?'أسئلة دون إجابة: '+ar(blanks)+'. ستبقى ضمن مجموع الجولة.':'أجبت عن جميع الأسئلة.';
  panel.hidden=false;
  $('[data-do=confirm-timed-practice]')?.focus();
 }
 function timedPracticeResultNote(round){
  if(round.timing.reason==='expired')return 'انتهى الوقت. حُفظت الإجابات التي اخترتها حتى نهاية الوقت.';
  if(round.timing.reason==='clock')return 'تغيّر وقت الجهاز أثناء غياب الصفحة. أُغلقت الجولة وحُفظت الإجابات المتاحة.';
  return 'أُغلقت المحاكاة عند تأكيد التسليم.';
 }
 window.addEventListener('pageshow',()=>observeTimedPractice());
 window.addEventListener('pagehide',()=>observeTimedPractice(true));
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)observeTimedPractice();});
`;

function replaceOnce(source, before, after, name) {
  if (source.split(before).length !== 2) throw Error('timed_practice_boundary_changed:' + name);
  return source.replace(before, () => after);
}

export function patchTimedStudentPractice(source) {
  let code = source;
  const patch = (before, after, name) => { code = replaceOnce(code, before, after, name); };
  patch(' function practicePathPicker(){', runtime + ' function practicePathPicker(){', 'runtime');
  patch("['review','bookmark','راجع أخطاءك'", "['timed','test','محاكاة موقّتة','حدّد مدة الجولة وتدرّب على إدارة الوقت.'],['review','bookmark','راجع أخطاءك'", 'entry');
  patch(' function requestMode(mode){', " function requestMode(mode){\n  if(mode==='timed'){openTimedPractice();return;}", 'mode-selection');
  patch("else if(view==='practice'){if(practiceScreen==='confirm')", "else if(view==='practice'){if(practiceScreen==='timed-setup')renderTimedPracticeSetup();else if(practiceScreen==='confirm')", 'setup-route');
  patch('  updateSidebar();if(view===', "  if(learn.active?.timing&&!learn.active.finished){const wasVisible=timedRoundIsVisible();observeTimedPractice();if(wasVisible&&learn.active.finished)return;}\n  updateSidebar();if(view===", 'expiry-on-route');
  patch(" function sessionBanner(){return learn.active&&!learn.active.finished?", " function sessionBanner(){if(learn.active?.timing&&learn.active.finished)return '<div class=\"resume-banner\"><span>نتيجة المحاكاة الموقّتة محفوظة</span><button type=\"button\" class=\"text-button\" data-do=\"resume\">عرض النتيجة</button></div>';return learn.active&&!learn.active.finished?", 'saved-result');
  patch(' function start(mode=setupMode){', ' function start(mode=setupMode,minutes){', 'start');
  patch("  learn.active={grade:learn.grade,subject:learn.subject,mode,ids:rows.map(q=>q.id),index:0,responses:{},hints:{},started:Date.now(),finished:false};", "  const started=Date.now();\n  const timing=mode==='test'&&minutes!==undefined&&timedPracticeMinutes.includes(minutes)?{id:Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join(''),minutes,checkedAt:started}:null;\n  learn.active={grade:learn.grade,subject:learn.subject,mode,ids:rows.map(q=>q.id),index:0,responses:{},hints:{},started,finished:false,...(timing?{timing}:{})};", 'start-data');
  patch("  if(action==='replace-start')", "  if(action==='start-timed-practice'){\n   const minutes=Number($('#timedPracticeMinutes')?.value);\n   if(practiceScreen==='timed-setup'&&timedPracticeMinutes.includes(minutes)&&available().length){learn.active=null;start('test',minutes);}\n   return;\n  }\n  if(action==='confirm-timed-practice'){\n   const panel=$('[data-timed-submit-panel]');\n   if(timedRoundIsVisible()&&learn.active?.timing&&panel&&!panel.hidden)finish('submitted');\n   return;\n  }\n  if(action==='cancel-timed-submit'){const panel=$('[data-timed-submit-panel]');if(panel){panel.hidden=true;$('[data-timed-submit]')?.focus();}return;}\n  if(action==='replace-start')", 'timed-actions');
  patch("  const button=selector=>control.matches(selector)?control:null;", "  if(learn.active?.timing&&!learn.active.finished){const inRound=timedRoundIsVisible();if(settleTimedPractice()&&inRound)return;}\n  const button=selector=>control.matches(selector)?control:null;", 'expired-input');
  patch('   if(clean.active.finished&&clean.active.ids.some', "   if(a.timing&&a.mode==='test'&&!a.focus){\n    const timing=normalizeTimedPractice(a.timing,clean.active.started,clean.active.finished);\n    if(timing){clean.active.timing=timing;clean.active.finished=Boolean(timing.reason);}\n   }\n   if(clean.active.finished&&!clean.active.timing&&clean.active.ids.some", 'restore-round');
  patch("mode:s.mode,time:s.time,score:s.score,total:s.total,", "mode:s.mode,time:s.time,score:s.score,total:s.total,...(s.timing&&s.mode==='test'&&!s.focus&&normalizeTimedPractice(s.timing,s.started,true)?.reason?{started:s.started,timing:normalizeTimedPractice(s.timing,s.started,true)}:{}),", 'restore-result');
  patch("time:a.time}));", "time:a.time,...(/^[a-f0-9]{32}$/.test(a.timedPracticeId||'')?{timedPracticeId:a.timedPracticeId}:{})}));", 'restore-history');
  patch(' const answerKey=a=>', " const answerKey=a=>a.timedPracticeId?'timed:'+a.timedPracticeId:", 'answer-deduplication');
  patch(' const sessionKey=s=>', " const sessionKey=s=>s.timing?'timed:'+s.timing.id:", 'result-deduplication');
  patch('  const answers={};\n  for(const id of new Set(', "  const timedId=local.active?.timing?.id;\n  const previousTimedResult=timedId&&remote.sessions.some(s=>s.timing?.id===timedId);\n  const answers={};\n  for(const id of new Set(", 'merge-result-state');
  patch('   const rows=mergeRows(base.answers[id]||[],local.answers[id]||[],remote.answers[id]||[],answerKey,5);', "   const remoteRows=remote.answers[id]||[],localRows=local.answers[id]||[];\n   const current=previousTimedResult?[...localRows.filter(a=>a.timedPracticeId!==timedId),...remoteRows.filter(a=>a.timedPracticeId===timedId)]:localRows;\n   const rows=mergeRows(base.answers[id]||[],current,remoteRows,answerKey,5);", 'preserve-first-result-history');
  patch('  const localRoundChanged=JSON.stringify(local.active)!==JSON.stringify(base.active);', "  const localRoundChanged=JSON.stringify(local.active)!==JSON.stringify(base.active);\n  let active=keepRound||localRoundChanged?local.active:remote.active;\n  if(previousTimedResult)active=remote.active;\n  else if(timedId&&remote.active?.timing?.id===timedId){\n   const {timing,...localProgress}=local.active;\n   const {timing:baseTiming,...baseProgress}=base.active||{};\n   if(baseTiming?.id===timedId&&JSON.stringify(localProgress)===JSON.stringify(baseProgress))active=remote.active;\n   active={...active,timing:{...active.timing,checkedAt:Math.max(timing.checkedAt,remote.active.timing.checkedAt)}};\n  }", 'merge-clock-checkpoint');
  patch('  return {...local,answers,', "  const sessions=previousTimedResult?[...local.sessions.filter(s=>s.timing?.id!==timedId),...remote.sessions.filter(s=>s.timing?.id===timedId)]:local.sessions;\n  return {...local,answers,", 'merge-local-sessions');
  patch('local.sessions,remote.sessions,sessionKey,60),active:keepRound||localRoundChanged?local.active:remote.active', "sessions,remote.sessions,sessionKey,60),active", 'preserve-first-result');
  patch("  const s=learn.active;if(!s||s.finished)return practiceSetup();practiceScreen='round';const first=firstUnanswered(s);if(s.index>first)s.index=first;", "  const s=learn.active;if(!s||s.finished)return practiceSetup();practiceScreen='round';if(s.timing&&settleTimedPractice())return;const first=s.timing?s.ids.length:firstUnanswered(s);if(s.index>first)s.index=first;", 'expiry-on-render');
  patch('data-do="pause">${icon(\'chevron\')}حفظ والعودة', 'data-do="pause">${icon(\'chevron\')}${s.timing?\'العودة مع استمرار الوقت\':\'حفظ والعودة\'}', 'pause-label');
  patch('<div class="session-track"><i style="width:${answered/s.ids.length*100}%"></i></div>', '<div class="session-track"><i style="width:${answered/s.ids.length*100}%"></i></div>\n  ${s.timing?\'<p class="report-note">الوقت المتبقي <bdi role="timer" dir="ltr" data-timed-remaining>\'+timedPracticeText(s)+\'</bdi> · أُجيب عن <b data-timed-answered>\'+ar(answered)+\'</b> من \'+ar(s.ids.length)+\'.</p><p role="status" data-timed-warning></p>\':\'\'}', 'clock-display');
  patch("${locked?(assessment?'تُعرض النتيجة عند الإنهاء'", "${s.timing?'يمكنك العودة للأسئلة المتروكة.':locked?(assessment?'تُعرض النتيجة عند الإنهاء'", 'timed-navigation-hint');
  patch("${!locked?'disabled':''}>${s.index===s.ids.length-1?'إنهاء الجولة':'التالي'}", "${!s.timing&&!locked?'disabled':''}>${s.index===s.ids.length-1?'إنهاء الجولة':'التالي'}", 'skip-blank');
  patch('  <div class="question-map"', '  ${s.timing?\'<div class="result-actions"><button type="button" class="button light" data-timed-submit data-do="finish">تسليم المحاكاة</button></div><section class="panel" data-timed-submit-panel hidden aria-labelledby="timedSubmitTitle"><h2 id="timedSubmitTitle">هل تريد تسليم المحاكاة؟</h2><p data-timed-submit-summary></p><div class="result-actions"><button type="button" class="button primary" data-do="confirm-timed-practice">تأكيد التسليم</button><button type="button" class="text-button" data-do="cancel-timed-submit">متابعة الإجابة</button></div></section>\':\'\'}\n  <div class="question-map"', 'submit-confirmation');
  patch("  $('#answerForm').onchange=e=>{const i=", "  $('#answerForm').onchange=e=>{const attempt=s.timing?learn.active:s;if(s.timing&&(attempt?.timing?.id!==s.timing.id||attempt.finished||settleTimedPractice()))return;const i=", 'choice-after-expiry');
  patch('s.responses[q.id]={choice:i,locked:assessment,recorded:false};save();', 'attempt.responses[q.id]={choice:i,locked:assessment,recorded:false};save();', 'save-current-round-answer');
  patch('Number(button.dataset.jump)>firstUnanswered(s));', '!s.timing&&Number(button.dataset.jump)>firstUnanswered(s));', 'map-after-answer');
  patch("$('[data-learning-next-hint]').textContent='تُعرض النتيجة عند الإنهاء';", "if(s.timing){$('[data-timed-answered]').textContent=ar(attempt.ids.filter(id=>attempt.responses[id]?.locked).length);$('[data-timed-submit-panel]').hidden=true;}else $('[data-learning-next-hint]').textContent='تُعرض النتيجة عند الإنهاء';", 'hint-after-answer');
  patch("  $('#answerForm').onsubmit=e=>{e.preventDefault();", "  if(s.timing)observeTimedPractice();\n  const answerForm=$('#answerForm');if(!answerForm)return;\n  answerForm.onsubmit=e=>{e.preventDefault();", 'clock-after-form');
  patch('index>firstUnanswered(s))return;', '!s.timing&&index>firstUnanswered(s))return;', 'jump-skipped');
  patch("if(action==='next'&&!s.responses", "if(action==='next'&&!s.timing&&!s.responses", 'next-skipped');
  patch("function roundLabel(s){if(s.focus", "function roundLabel(s){if(s.timing)return 'محاكاة موقّتة';if(s.focus", 'round-label');
  patch("<b>${labels[s.mode]} ·", "<b>${s.timing?'محاكاة موقّتة':labels[s.mode]} ·", 'history-label');
  patch(" function finish(){\n  const s=learn.active;if(!s||s.finished)return;\n  const first=firstUnanswered(s),unanswered=s.ids.length-first;\n  if(unanswered){", ` function finish(reason,showResult=true){
  const s=learn.active;if(!s||s.finished)return;
  if(s.timing){
   const clock=timedPracticeNow(s),deadline=timedDeadline(s);
   if(clock.now>=deadline)reason='expired';
   else if(clock.rollback)reason='clock';
   if(!['submitted','expired','clock'].includes(reason)){showTimedPracticeSubmission(s);return;}
   s.timing.reason=reason;
   s.timing.endedAt=reason==='expired'?deadline:Math.min(clock.now,deadline-1);
   s.timing.checkedAt=s.timing.endedAt;
  }
  const first=s.timing?0:firstUnanswered(s),unanswered=s.ids.filter(id=>!s.responses[id]?.locked).length;
  if(unanswered&&!s.timing){`, 'finish');
  patch('assisted:Boolean(s.hints[q.id]),time:Date.now()}', 'assisted:Boolean(s.hints[q.id]),time:s.timing?.endedAt??Date.now(),...(s.timing?{timedPracticeId:s.timing.id}:{})}', 'timed-history');
  patch("s.finished=true;practiceScreen='result';const result={grade:s.grade,subject:s.subject,mode:s.mode,time:Date.now(),", "s.finished=true;if(showResult)practiceScreen='result';const result={grade:s.grade,subject:s.subject,mode:s.mode,time:s.timing?.endedAt??Date.now(),...(s.timing?{started:s.started,timing:{...s.timing}}:{}),", 'store-closure');
  patch("lastResult=result;save();if(!unanswered)", "lastResult=result;const savedResult=save();if(!unanswered)", 'result-commit');
  patch("s.mode);renderResult();window.scrollTo", `s.mode);if(!showResult)return;renderResult();
  if(s.timing){
   const heading=area.querySelector('h1');if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}
   void savedResult.then(saved=>{
    const persisted=learn.active;
    if(saved&&view==='practice'&&practiceScreen==='result'&&persisted?.finished&&persisted.timing?.id===s.timing.id&&
       (persisted.timing.endedAt!==s.timing.endedAt||JSON.stringify(persisted.responses)!==JSON.stringify(s.responses)))renderResult();
   });
  }
  window.scrollTo`, 'preserve-view');
  patch("  area.innerHTML=\`${titleBlock('محاولة اكتملت. وفهم يتقدم.'", "  area.innerHTML=\`${s.timing?'<p role=\"status\" class=\"report-note\">'+timedPracticeResultNote(s)+'</p>':''}${titleBlock('محاولة اكتملت. وفهم يتقدم.'", 'result-reason');
  return code;
}
