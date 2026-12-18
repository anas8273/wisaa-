// This runtime is appended after the single-subject timer to reuse its clock,
// answer controls, existing learner store, and finish/expiry behavior.
const runtime = String.raw`
 let sectionedPendingResult=null;
 let sectionedFailedResult=null;
 let sectionedBreakTimer=null;
 function sectionedSubjects(grade){
  return grade==='g3'?['reading','math']:['reading','math','science'];
 }
 function sectionedMinutes(grade){return grade==='g3'?40:45;}
 function sectionedQuestionCount(grade,subject){return grade==='g3'||subject==='reading'?20:25;}
 function sectionedBreakDeadline(plan,index=plan.receipts.length){
  return plan.format==='nafes-2026'&&index>0&&index<sectionedSubjects(plan.grade).length?plan.receipts[index-1].endedAt+300000:0;
 }
 function sectionedBreakRemaining(plan){
  const deadline=sectionedBreakDeadline(plan);
  return Math.max(0,Math.min(300000,deadline-Date.now()));
 }
 function sectionedBreakText(remaining){
  const seconds=Math.ceil(remaining/1000);
  return ar(Math.floor(seconds/60))+':'+ar(seconds%60).padStart(2,ar(0));
 }
 function stopSectionedBreak(){
  if(sectionedBreakTimer!==null){clearTimeout(sectionedBreakTimer);sectionedBreakTimer=null;}
 }
 function observeSectionedBreak(){
  stopSectionedBreak();
  if(view!=='practice'||practiceScreen!=='sectioned-progress'||!learn.sectioned)return;
  const timer=$('[data-sectioned-break]'),advance=$('[data-do=advance-sections]');
  if(!timer||!advance)return;
  const remaining=sectionedBreakRemaining(learn.sectioned);
  timer.textContent=sectionedBreakText(remaining);
  advance.disabled=remaining>0;
  if(remaining>0){sectionedBreakTimer=setTimeout(observeSectionedBreak,500);return;}
  const status=$('[data-sectioned-break-ready]');
  if(status)status.textContent='انتهت الاستراحة. يمكنك بدء القسم التالي.';
 }
 function sectionedRoundIndex(round,plan=learn.sectioned){
  if(!plan||!round?.timing||round.grade!==plan.grade||round.timing.minutes!==sectionedMinutes(plan.grade))return -1;
  return sectionedSubjects(plan.grade).findIndex((subject,index)=>subject===round.subject&&round.timing.id===plan.id+index);
 }
 function sectionedOutcomeKey(round){
  return round?.finished&&round.timing?round.timing.id+':'+round.started+':'+round.timing.endedAt:null;
 }
 function normalizeSectionedPractice(value){
  if(!value||!gradeIds.includes(value.grade)||!/^[a-f0-9]{31}$/.test(value.id)||!Number.isSafeInteger(value.startedAt)||value.startedAt<1||!Array.isArray(value.receipts))return null;
  const format=value.format==='nafes-2026'?value.format:null;
  const subjects=sectionedSubjects(value.grade);
  const receipts=[];
  for(const receipt of value.receipts.slice(0,subjects.length)){
   if(!receipt||!Number.isSafeInteger(receipt.total)||receipt.total<1||receipt.total>30||
      format&&receipt.total!==sectionedQuestionCount(value.grade,subjects[receipts.length])||
      !Number.isSafeInteger(receipt.score)||receipt.score<0||!Number.isSafeInteger(receipt.omitted)||
      receipt.omitted<0||receipt.score+receipt.omitted>receipt.total||
      !Number.isSafeInteger(receipt.endedAt)||receipt.endedAt<1||
      !['submitted','expired','clock'].includes(receipt.reason))break;
   receipts.push({total:receipt.total,score:receipt.score,omitted:receipt.omitted,endedAt:receipt.endedAt,reason:receipt.reason});
  }
  return {id:value.id,grade:value.grade,startedAt:value.startedAt,receipts,...(format?{format}:{})};
 }
 function mergeSectionedPractice(base,local,remote){
  if(local?.id!==remote?.id)return remote?.id!==base?.id?remote:local;
  if(!local)return null;
  if(remote.receipts.length>=local.receipts.length)return remote;
  return {...local,receipts:[...remote.receipts,...local.receipts.slice(remote.receipts.length)]};
 }
 function sameSectionedRound(left,right){
  return left?.timing?.id===right?.timing?.id&&left?.started===right?.started&&JSON.stringify(left?.ids)===JSON.stringify(right?.ids);
 }
 function conflictingSectionedWrite(base,local,remote){
  const index=sectionedRoundIndex(local.active,local.sectioned);
  if(index<0)return false;
  const localPlan=local.sectioned,remotePlan=remote.sectioned;
  if(local.active.finished&&base.active?.finished&&sameSectionedRound(local.active,base.active)&&
     local.active.timing.endedAt===base.active.timing.endedAt&&index<base.sectioned?.receipts.length&&index<remotePlan?.receipts.length)return false;
  const otherOpenRound=Boolean(remote.active&&!remote.active.finished&&sectionedRoundIndex(remote.active,remotePlan)<0);
  if(localPlan.id!==remotePlan?.id)return remotePlan?.id!==base.sectioned?.id||otherOpenRound;
  // A tab can queue a finish or another stage while the first durable
  // draft is still open. That write must also leave its history untouched.
  if(index!==remotePlan.receipts.length||otherOpenRound||local.active.started<sectionedBreakDeadline(remotePlan,index))return true;
  const remoteIndex=sectionedRoundIndex(remote.active,remotePlan);
  return remoteIndex===index&&!sameSectionedRound(local.active,remote.active);
 }
 function restoreSectionedViewAfterCommit(previous,durable){
  if(!previous.sectioned)return;
  const recovered=sectionedFailedResult&&sectionedOutcomeKey(durable.active)===sectionedFailedResult;
  if(recovered)sectionedFailedResult=null;
  if(view!=='practice'||!['round','result','sectioned-progress'].includes(practiceScreen)||sectionedPendingResult)return;
  const planChanged=previous.sectioned.id!==durable.sectioned?.id||JSON.stringify(previous.sectioned.receipts)!==JSON.stringify(durable.sectioned?.receipts);
  const roundChanged=sectionedRoundIndex(previous.active,previous.sectioned)>=0&&!sameSectionedRound(previous.active,durable.active);
  if(recovered||planChanged||roundChanged)void Promise.resolve().then(()=>{if(view==='practice')resumeSectionedPractice();});
 }
 function mergeSectionedRound(active,plan,localState,remoteState){
  const local=localState.active,remote=remoteState.active;
  const localIndex=sectionedRoundIndex(local,plan),remoteIndex=sectionedRoundIndex(remote,plan);
  if(remoteIndex<0)return active;
  if(localIndex<0)return sectionedRoundIndex(local,localState.sectioned)>=0?remote:active;
  if(remoteIndex>localIndex)return remote;
  if(remoteIndex===localIndex&&!sameSectionedRound(local,remote))return remote;
  return active;
 }
 function recordSectionedOutcome(round,result,omitted){
  const plan=learn.sectioned,index=sectionedRoundIndex(round,plan);
  if(index<0||index!==plan.receipts.length)return;
  plan.receipts.push({score:result.score,total:result.total,omitted,endedAt:round.timing.endedAt,reason:round.timing.reason});
 }
 function restoreSectionedPractice(raw,active){
  const plan=normalizeSectionedPractice(raw);
  if(!plan||!active?.finished||active.ids.length>30||sectionedRoundIndex(active,plan)!==plan.receipts.length||
     plan.format==='nafes-2026'&&active.ids.length!==sectionedQuestionCount(plan.grade,active.subject))return plan;
  // A durable finished round can restore an outcome from a backup that was
  // taken before its aggregate receipt was copied into the section summary.
  const answers=active.ids.filter(id=>active.responses[id]?.locked);
  plan.receipts.push({score:answers.filter(id=>active.responses[id].choice===questionById(id).correct).length,
   total:active.ids.length,omitted:active.ids.length-answers.length,endedAt:active.timing.endedAt,reason:active.timing.reason});
  return plan;
 }
 function sectionedRows(grade,subject,format){
  const exact=format==='nafes-2026';
  const rows=bank.questions.filter(q=>q.grade===grade&&q.subject===subject&&!q.reassessment&&(!exact||q.origin==='platform-original'));
  return balancedStudentAssessment(rows,learn,exact?sectionedQuestionCount(grade,subject):30);
 }
 function sectionedHasQuestions(grade){
  return sectionedSubjects(grade).every(subject=>sectionedRows(grade,subject,'nafes-2026').length===sectionedQuestionCount(grade,subject));
 }
 function sectionedButton(action,label,style='primary',disabled=false){
  return '<button type="button" class="button '+style+'" data-do="'+action+'"'+(disabled?' disabled':'')+'>'+label+'</button>';
 }
 function sectionedBanner(){
  const plan=learn.sectioned,complete=plan.receipts.length===sectionedSubjects(plan.grade).length;
  return '<div class="resume-banner"><span>محاكاة الأقسام · '+grades[plan.grade]+'</span>'+
   sectionedButton('resume-sections',complete?'عرض نتيجة المحاكاة':'متابعة محاكاة الأقسام','light')+
   (complete?'':sectionedButton('close-sections','إغلاق المحاكاة','light'))+'</div>';
 }
 function openSectionedSetup(){
  const plan=learn.sectioned;
  if(plan&&plan.receipts.length<sectionedSubjects(plan.grade).length){resumeSectionedPractice();return;}
  practiceScreen='sectioned-setup';go('practice',{refresh:true});
 }
 function renderSectionedSetup(){
  const grade=learn.grade,subjects=sectionedSubjects(grade),minutes=sectionedMinutes(grade);
  const blocked=Boolean(learn.active&&!learn.active.finished);
  const missing=!sectionedHasQuestions(grade);
  const list=subjects.map(subject=>'<li>'+subjectNames[subject]+' · '+ar(minutes)+' دقيقة · '+ar(sectionedQuestionCount(grade,subject))+' سؤالًا</li>').join('');
  area.innerHTML=titleBlock('تدريب على إدارة الوقت','محاكاة متعددة الأقسام','اختر صفّك وابدأ من القسم الأول.')+
   gradePicker()+'<section class="panel"><h2>أقسام '+grades[grade]+'</h2><ol>'+list+'</ol>'+
   '<p>يتبع عدد الأسئلة والوقت واستراحة '+ar(5)+' دقائق بين الأقسام دليل نافس لعام '+ar(2026)+'. يبدأ مؤقت كل قسم عند فتحه ويستمر عند مغادرة الصفحة. تظهر درجات التدريب بعد إكمال الأقسام.</p>'+
   '<p>الأسئلة من بنك Upgrade التدريبي. تبدأ المحاكاة بالقسم الأول مباشرة، وتنتهي بملخص التدريب.</p>'+
   (blocked?'<p role="status">لديك جولة مفتوحة. تابعها أولًا.</p>':missing?'<p role="status">يتعذّر بدء المحاكاة لأن أسئلة أحد الأقسام أقل من العدد المطلوب.</p>':'')+
   '<div class="result-actions">'+(blocked?sectionedButton('resume','تابع جولتك المحفوظة'):missing?'':sectionedButton('start-sections','ابدأ قسم '+subjectNames[subjects[0]]))+
   (learn.sectioned?sectionedButton('resume-sections','عرض المحاكاة المحفوظة','light'):'')+
   sectionedButton('cancel-mode','العودة للاختيارات','light')+'</div></section>';
 }
 function startSectionedPractice(){
  if(practiceScreen!=='sectioned-setup'||learn.active&&!learn.active.finished)return;
  const grade=learn.grade;
  if(!sectionedHasQuestions(grade))return;
  if(learn.sectioned&&learn.sectioned.receipts.length<sectionedSubjects(learn.sectioned.grade).length){resumeSectionedPractice();return;}
  const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join('').slice(0,31);
  learn.sectioned={id,grade,startedAt:Date.now(),receipts:[],format:'nafes-2026'};
  startSectionedStage();
 }
 function startSectionedStage(){
  const plan=learn.sectioned,index=plan?.receipts.length;
  if(sectionedPendingResult||!plan||learn.active&&!learn.active.finished||sectionedBreakRemaining(plan)>0)return;
  const subject=sectionedSubjects(plan.grade)[index];
  if(!subject)return;
  const rows=sectionedRows(plan.grade,subject,plan.format);
  if(!rows.length||plan.format==='nafes-2026'&&rows.length!==sectionedQuestionCount(plan.grade,subject)){
   toast('يتعذّر بدء هذا القسم لأن أسئلته أقل من العدد المطلوب. يمكنك العودة لاحقًا.');return;
  }
  stopSectionedBreak();
  const started=Date.now();
  learn.grade=plan.grade;learn.subject=subject;
  learn.active={grade:plan.grade,subject,mode:'test',ids:rows.map(q=>q.id),index:0,responses:{},hints:{},
   started,finished:false,timing:{id:plan.id+index,minutes:sectionedMinutes(plan.grade),checkedAt:started}};
  practiceScreen='round';lastResult=null;void save();go('practice',{refresh:true});
 }
 function resumeSectionedPractice(){
  if(!learn.sectioned){openSetup();return;}
  if(sectionedRoundIndex(learn.active)>=0&&!learn.active.finished){resumeRound();return;}
  practiceScreen='sectioned-progress';go('practice',{refresh:true});
 }
 function renderSectionedClose(){
  const plan=learn.sectioned;
  if(!plan){practiceSetup();return;}
  area.innerHTML=titleBlock('محاكاة الأقسام','هل تريد إغلاق المحاكاة؟','تبقى نتائج الأقسام المغلقة ضمن تقدّمك. تُلغى إجابات القسم المفتوح إذا أكدت الإغلاق.')+
   '<section class="panel"><div class="result-actions"><button type="button" class="button primary" data-do="confirm-close-sections" data-sectioned-id="'+plan.id+'">أغلق المحاكاة</button>'+
   sectionedButton('resume-sections','تابع المحاكاة','light')+'</div></section>';
 }
 function closeSectionedPractice(id){
  if(practiceScreen!=='sectioned-close'||!learn.sectioned||id!==learn.sectioned.id)return;
  if(sectionedRoundIndex(learn.active)>=0)learn.active=null;
  learn.sectioned=null;
  sectionedFailedResult=null;
  void save();openSetup();toast('أُغلقت المحاكاة. بقيت نتائج الأقسام المغلقة في تقدّمك.');
 }
 function showSavedSectionedOutcome(round,saving,showResult){
  sectionedPendingResult=saving;
  const outcome=sectionedOutcomeKey(round);
  if(showResult)renderSectionedProgress();
  void saving.then(saved=>{
   if(sectionedPendingResult!==saving)return;
   sectionedPendingResult=null;
   sectionedFailedResult=saved?null:outcome;
   if(view!=='practice'||practiceScreen!=='sectioned-progress')return;
   renderSectionedProgress();
   const heading=area.querySelector('h1');
   if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}
   window.scrollTo({top:0,behavior:window.nafsUI?.reduceMotion()?'instant':'smooth'});
  });
 }
 function renderSectionedProgress(){
  stopSectionedBreak();
  if(sectionedPendingResult){
   practiceScreen='sectioned-progress';
   area.innerHTML=titleBlock('محاكاة الأقسام','جارٍ حفظ القسم','')+'<section class="panel" data-sectioned-pending role="status">انتظر لحظة حتى تكتمل عملية الحفظ.</section>';
   return;
  }
  const plan=learn.sectioned;
  if(!plan){practiceSetup();return;}
  if(sectionedRoundIndex(learn.active)>=0&&!learn.active.finished){renderQuestion();return;}
  practiceScreen='sectioned-progress';
  const subjects=sectionedSubjects(plan.grade),count=plan.receipts.length,complete=count===subjects.length;
  const last=plan.receipts.at(-1);
  const notSaved=sectionedFailedResult&&sectionedOutcomeKey(learn.active)===sectionedFailedResult;
  const notice=(last?.reason==='expired'?'انتهى وقت القسم. ':last?.reason==='clock'?'تغيّر وقت الجهاز. أُغلق القسم. ':'')+
   (notSaved?'تعذّر حفظ القسم على هذا المتصفح. تبقى النتيجة متاحة في هذه الصفحة. ':last?.reason==='expired'||last?.reason==='clock'?'حُفظت الإجابات. ':'');
  const blocked=Boolean(learn.active&&!learn.active.finished);
  const next=subjects[count];
  const remaining=sectionedBreakRemaining(plan);
  const waiting=remaining>0;
  const breakStatus=waiting?'<p>الوقت المتبقي للاستراحة <bdi role="timer" dir="ltr" data-sectioned-break>'+sectionedBreakText(remaining)+'</bdi></p><p role="status" data-sectioned-break-ready></p>':'';
  const rows=subjects.map((subject,index)=>{
   const receipt=plan.receipts[index];
   const summary=complete?'<p>الصحيحة <strong>'+ar(receipt.score)+'</strong> من '+ar(receipt.total)+' · المتروكة '+ar(receipt.omitted)+'</p>':
    '<p>'+(receipt?index===count-1&&notSaved?'أُغلق القسم في هذه الصفحة':'أُغلق القسم وحُفظت إجاباته':index===count?'القسم التالي':'لم يبدأ بعد')+'</p>';
   return '<li><strong>'+subjectNames[subject]+'</strong>'+summary+'</li>';
  }).join('');
  const score=plan.receipts.reduce((sum,row)=>sum+row.score,0),total=plan.receipts.reduce((sum,row)=>sum+row.total,0);
  area.innerHTML=titleBlock(grades[plan.grade],complete?'نتيجة محاكاة الأقسام':count?'استراحة بين الأقسام':'تابع المحاكاة',
   complete?'النتيجة تصف هذه الجولة التدريبية.':'ابدأ القسم التالي عندما تكون جاهزًا. مؤقته يبدأ عند الضغط على زر البدء.')+
   '<section class="panel" data-sectioned-summary><p role="status">'+notice+(complete?'الصحيحة إجمالًا: '+ar(score)+' من '+ar(total)+'.':'الأقسام المغلقة: '+ar(count)+' من '+ar(subjects.length)+'.')+'</p>'+
   breakStatus+'<ol>'+rows+'</ol><div class="result-actions">'+
   (complete?(sectionedRoundIndex(learn.active)===subjects.length-1&&learn.active.finished?sectionedButton('review-last-section','راجع إجابات القسم الأخير'):''):
    blocked?sectionedButton('resume','تابع جولتك المحفوظة'):sectionedButton('advance-sections','ابدأ قسم '+subjectNames[next],'primary',waiting))+
   (complete?'':sectionedButton('close-sections','إغلاق المحاكاة','light'))+sectionedButton('cancel-mode','العودة للاختيارات','light')+'</div></section>';
  if(waiting)sectionedBreakTimer=setTimeout(observeSectionedBreak,500);
 }
 function sectionedQuestionStatus(round){
  const index=sectionedRoundIndex(round);
  return index<0?'':'<p class="report-note" data-sectioned-current>القسم '+ar(index+1)+' من '+ar(sectionedSubjects(round.grade).length)+' · '+subjectNames[round.subject]+'</p>';
 }
`;

function replaceOnce(source, before, after, name) {
  if (source.split(before).length !== 2) throw Error('sectioned_practice_boundary_changed:' + name);
  return source.replace(before, () => after);
}

export function patchSectionedStudentPractice(source) {
  let code = source;
  const patch = (before, after, name) => { code = replaceOnce(code, before, after, name); };
  patch(' function practicePathPicker(){', runtime + ' function practicePathPicker(){', 'runtime');
  patch("['timed','test','محاكاة موقّتة'", "['sectioned','test','محاكاة متعددة الأقسام','أكمل أقسام صفّك، لكل قسم مؤقته.'],['timed','test','محاكاة موقّتة'", 'entry');
  patch("  if(mode==='timed'){", "  if(mode==='sectioned'){openSectionedSetup();return;}\n  if(mode==='timed'){", 'mode');
  patch("if(practiceScreen==='timed-setup')renderTimedPracticeSetup();", "if(practiceScreen==='sectioned-setup')renderSectionedSetup();else if(practiceScreen==='sectioned-progress')renderSectionedProgress();else if(practiceScreen==='sectioned-close')renderSectionedClose();else if(practiceScreen==='timed-setup')renderTimedPracticeSetup();", 'render');
  patch(' function sessionBanner(){if(learn.active?.timing&&learn.active.finished)return ', ' function sessionBanner(){const plan=learn.sectioned?sectionedBanner():"";if(learn.active?.timing&&learn.sectioned&&sectionedRoundIndex(learn.active)>=0)return plan;if(learn.active?.timing&&learn.active.finished)return plan+', 'saved-plan');
  patch("return learn.active&&!learn.active.finished?`<div class=\"resume-banner\"", "return plan+(learn.active&&!learn.active.finished?`<div class=\"resume-banner\"", 'ordinary-banner-start');
  patch("${icon('arrow')}</button></div>`:'';}\n function home()", "${icon('arrow')}</button></div>`:'');}\n function home()", 'ordinary-banner-end');
  patch("  if(action==='start-timed-practice'){", "  if(action==='start-sections'){startSectionedPractice();return;}\n  if(action==='resume-sections'){resumeSectionedPractice();return;}\n  if(action==='advance-sections'){if(practiceScreen==='sectioned-progress')startSectionedStage();return;}\n  if(action==='close-sections'){if(learn.sectioned){practiceScreen='sectioned-close';go('practice',{refresh:true});}return;}\n  if(action==='confirm-close-sections'){closeSectionedPractice(control.dataset.sectionedId);return;}\n  if(action==='review-last-section'){if(practiceScreen==='sectioned-progress'&&learn.sectioned?.receipts.length===sectionedSubjects(learn.sectioned.grade).length&&sectionedRoundIndex(learn.active)===learn.sectioned.receipts.length-1&&learn.active.finished)renderResult(true);return;}\n  if(action==='start-timed-practice'){", 'actions');
  patch('  const helpByEvidence=new Map();', '  if(raw.sectioned){const plan=restoreSectionedPractice(raw.sectioned,clean.active);if(plan)clean.sectioned=plan;}\n  const helpByEvidence=new Map();', 'restore');
  patch(' function mergeLearning(remote,{keepRound=false,base=learningBaseline,local=learn}={}){', ' function mergeLearning(remote,{keepRound=false,base=learningBaseline,local=learn}={}){\n  if(conflictingSectionedWrite(base,local,remote))return remote;', 'reject-stale-write');
  patch('  onCommit(durable){if(JSON.stringify(durable.active)', '  onCommit(durable){restoreSectionedViewAfterCommit(learn,durable);if(JSON.stringify(durable.active)', 'refresh-after-conflict');
  patch('  return {...local,answers,', "  const sectioned=base.sectioned||local.sectioned||remote.sectioned?mergeSectionedPractice(base.sectioned,local.sectioned,remote.sectioned):null;\n  if(sectioned)active=mergeSectionedRound(active,sectioned,local,remote);\n  else if(local.sectioned&&sectionedRoundIndex(active,local.sectioned)>=0)active=null;\n  return {...local,...(sectioned?{sectioned}:local.sectioned?{sectioned:null}:{}),answers,", 'merge');
  patch('};learn.sessions.push(result);learn.sessions=learn.sessions.slice(-60);lastResult=result;', '};if(s.timing&&learn.sectioned)recordSectionedOutcome(s,result,unanswered);learn.sessions.push(result);learn.sessions=learn.sessions.slice(-60);lastResult=result;', 'receipt');
  patch('if(!showResult)return;renderResult();', 'if(s.timing&&learn.sectioned&&sectionedRoundIndex(s)>=0){showSavedSectionedOutcome(s,savedResult,showResult);return;}if(!showResult)return;renderResult();', 'confirm-durable-outcome');
  patch(" function renderResult(){\n  const s=learn.active;if(!s||!s.finished)return practiceSetup();", " function renderResult(showSectionReview=false){\n  const s=learn.active;if(!s||!s.finished)return practiceSetup();\n  if(!showSectionReview&&s.timing&&learn.sectioned&&sectionedRoundIndex(s)>=0)return renderSectionedProgress();", 'section-result');
  patch('  ${s.timing?\'<p class="report-note">الوقت المتبقي', '  ${s.timing&&learn.sectioned?sectionedQuestionStatus(s):\'\'}\n  ${s.timing?\'<p class="report-note">الوقت المتبقي', 'section-label');
  patch('data-timed-submit data-do="finish">تسليم المحاكاة</button>', 'data-timed-submit data-do="finish">\'+(learn.sectioned&&sectionedRoundIndex(s)>=0?\'تسليم القسم\':\'تسليم المحاكاة\')+\'</button>', 'submit-label');
  patch('id="timedSubmitTitle">هل تريد تسليم المحاكاة؟</h2>', 'id="timedSubmitTitle">\'+(learn.sectioned&&sectionedRoundIndex(s)>=0?\'هل تريد تسليم القسم؟\':\'هل تريد تسليم المحاكاة؟\')+\'</h2>', 'confirm-label');
  patch("  panel.hidden=false;\n  $('[data-do=confirm-timed-practice]')?.focus();", "  if(learn.sectioned&&sectionedRoundIndex(round)>=0)panel.dataset.sectionAttempt=round.timing.id+':'+round.started;\n  panel.hidden=false;\n  $('[data-do=confirm-timed-practice]')?.focus();", 'confirm-current-attempt');
  patch("   if(timedRoundIsVisible()&&learn.active?.timing&&panel&&!panel.hidden)finish('submitted');", "   if(timedRoundIsVisible()&&learn.active?.timing&&panel&&!panel.hidden){\n    if(learn.sectioned&&sectionedRoundIndex(learn.active)>=0&&panel.dataset.sectionAttempt!==learn.active.timing.id+':'+learn.active.started){resumeSectionedPractice();return;}\n    finish('submitted');\n   }", 'stale-confirmation');
  patch('if(timedPracticeClock?.id!==round.timing.id){', 'if(timedPracticeClock?.id!==round.timing.id||timedPracticeClock.started!==round.started){', 'clock-identity');
  patch('timedPracticeClock={id:round.timing.id,wall:', 'timedPracticeClock={id:round.timing.id,started:round.started,wall:', 'clock-start');
  patch('attempt?.timing?.id!==s.timing.id||attempt.finished||settleTimedPractice()', 'attempt?.timing?.id!==s.timing.id||attempt.started!==s.started||!attempt.ids.includes(q.id)||attempt.finished||settleTimedPractice()', 'stale-answer');
  return code;
}
