import {patchCompleteStudentLearning} from './student-journey.mjs';

function replaceExact(code, before, after) {
  if (code.split(before).length !== 2) throw Error('answer_progression_boundary_changed: ' + before);
  return code.replace(before, () => after);
}

export function patchClassroomProgression(code) {
  code = replaceExact(code, 'const errors={', "const errors={answers_incomplete:'أكمل الإجابات قبل تسليم التكليف.',teacher_bank_changed:'تغيّر سؤال من بنكك أثناء الحفظ. حمّل الأسئلة من جديد وأعد اختياره.',");
  code = replaceExact(code, '<small>${escape(q.skill)}</small></span></label>',
    '<small>${escape(q.skill)}${q.id.startsWith("tq-")?" · سؤال من بنكك":""}</small></span></label>');
  code = replaceExact(code, ' const answer=draft[q.id]||{};',
    " const hasChoice=()=>Number.isInteger(draft[q.id]?.choice)&&draft[q.id].choice>=0&&draft[q.id].choice<q.options.length;\n const answer=draft[q.id]||{};");
  code = replaceExact(code, "questionIndex===d.questions.length-1?'disabled':''}>التالي",
    "questionIndex===d.questions.length-1||!hasChoice()?'disabled':''}>التالي");
  code = replaceExact(code, "d.assignment.closed?'disabled':''}>مراجعة وتسليم الإجابات",
    "d.assignment.closed||!hasChoice()?'disabled':''}>مراجعة وتسليم الإجابات");
  code = replaceExact(code, 'إجاباتك مسودة على هذا الجهاز حتى تضغط «تسليم». يمكنك تعديلها قبل التسليم.',
    '<span id="studentNextHint" role="status">${hasChoice()?\'\':questionIndex===d.questions.length-1?\'اختر إجابة قبل التسليم. \':\'اختر إجابة لتفعيل «التالي». \'}</span>إجاباتك مسودة على هذا الجهاز حتى تضغط «تسليم». يمكنك تعديلها قبل التسليم.');
  code = replaceExact(code, "document.querySelector('#questionForm').onchange=e=>{draft[q.id]",
    "document.querySelector('#questionForm').onchange=e=>{if(!e.target.matches('input[name=choice]'))return;draft[q.id]");
  code = replaceExact(code, "+' إجابة مختارة';};document.querySelector('#hint')",
    "+' إجابة مختارة';document.querySelector('#nextQ').disabled=questionIndex===d.questions.length-1||!hasChoice();const submit=document.querySelector('#submitAnswers');if(submit)submit.disabled=d.assignment.closed||!hasChoice();document.querySelector('#studentNextHint').textContent='';};document.querySelector('#hint')");
  code = replaceExact(code, "${num(Object.values(draft).filter(x=>Number.isInteger(x.choice)).length)} إجابة مختارة</span>",
    "الإجابات المختارة: ${num(Object.values(draft).filter(x=>Number.isInteger(x.choice)).length)}</span>");
  code = replaceExact(code, "textContent=num(d.questions.filter(q=>Number.isInteger(draft[q.id]?.choice)).length)+' إجابة مختارة';",
    "textContent='الإجابات المختارة: '+num(d.questions.filter(q=>Number.isInteger(draft[q.id]?.choice)).length);");
  code = replaceExact(code, "document.querySelector('#nextQ').onclick=()=>{questionIndex++;",
    "document.querySelector('#nextQ').onclick=()=>{if(!hasChoice()||questionIndex>=d.questions.length-1)return;questionIndex++;");
  code = replaceExact(code, 'if(r.submission){clearDraft();draft={};}questionIndex=0;',
    "if(r.submission){clearDraft();draft={};}const pending=r.questions.findIndex(q=>!Number.isInteger(draft[q.id]?.choice));questionIndex=pending<0?Math.max(0,r.questions.length-1):pending;");
  code = replaceExact(code, "if(!confirm(missing?`يوجد ${missing} سؤال دون إجابة وسيُحسب غير صحيح. هل تريد التسليم النهائي؟`:'هل تريد تسليم الإجابات؟ لن يمكن تعديلها بعد التسليم.'))return;",
    "if(missing){questionIndex=d.questions.findIndex(q=>!Number.isInteger(draft[q.id]?.choice));renderQuestion();message('أكمل الإجابات قبل تسليم التكليف.');return;}if(!studentActivitiesComplete())return;if(!confirm('هل تريد تسليم الإجابات؟ لن يمكن تعديلها بعد التسليم.'))return;");
  code = replaceExact(code, 'function renderQuestion(){const version=routeVersion;', `function studentActivitiesComplete(){
 const d=studentData,remaining=(d?.activities||[]).filter(a=>!(d.completed||[]).some(c=>c.activity_id===a.id));
 if(!remaining.length)return true;
 message('بقي '+num(remaining.length)+' من أنشطة التكليف. أكملها ثم حدّث المتابعة قبل التسليم.');
 document.querySelector('[data-class-activity]')?.focus();
 document.querySelector('#refreshStudent')?.scrollIntoView({block:'nearest'});
 return false;
}
function renderQuestion(){const version=routeVersion;`);
  code = replaceExact(code, "document.querySelector('#submitActivities').onclick=async e=>{e.target.disabled=true;",
    "document.querySelector('#submitActivities').onclick=async e=>{if(!studentActivitiesComplete())return;e.target.disabled=true;");
  code = replaceExact(code, "${a.closed?'disabled':''}>ابدأ النشاط", "${a.closed||d.submission?'disabled':''}>ابدأ النشاط");
  return code;
}

export function patchLearningProgression(code) {
  code = replaceExact(code, ' function renderQuestion(){', `
 function firstUnanswered(s){
  const index=s.ids.findIndex(id=>!s.responses[id]?.locked);
  return index<0?s.ids.length:index;
 }
 function renderQuestion(){`);
  code = replaceExact(code, "practiceScreen='round';const q=questionById(s.ids[s.index]),r=s.responses[q.id]",
    "practiceScreen='round';const first=firstUnanswered(s);if(s.index>first)s.index=first;const q=questionById(s.ids[s.index]),r=s.responses[q.id]");
  code = replaceExact(code, "${feedback&&(i===q.correct?'right':r.choice===i?'wrong':'')}",
    "${feedback?(i===q.correct?'right':r.choice===i?'wrong':''):''}");
  code = replaceExact(code, "${assessment?'تُعرض النتيجة عند الإنهاء':'يمكنك العودة ومراجعة إجاباتك'}",
    "${locked?(assessment?'تُعرض النتيجة عند الإنهاء':'يمكنك العودة ومراجعة إجاباتك'):assessment?'اختر إجابة للمتابعة.':'اختر إجابة ثم تحقّق منها للمتابعة.'}");
  code = replaceExact(code, "<span>${locked?(assessment?", "<span data-learning-next-hint>${locked?(assessment?");
  code = replaceExact(code, " ${!assessment&&!locked?'disabled':''}>", " ${!locked?'disabled':''}>");
  code = replaceExact(code, "${i===s.index?'aria-current=\"step\"':''}>", "${i===s.index?'aria-current=\"step\"':''} ${i>first?'disabled':''}>");
  code = replaceExact(code, 'if(assessment)$(`[data-jump="${s.index}"]`).classList.add(\'answered\');',
    "if(assessment){const current=$('[data-jump][aria-current=step]');current.classList.add('answered');current.setAttribute('aria-label','السؤال '+ar(s.index+1)+'، أُجيب عنه');$$('[data-jump]').forEach(button=>button.disabled=Number(button.dataset.jump)>firstUnanswered(s));$('[data-do=next],[data-do=finish]').disabled=false;$('[data-learning-next-hint]').textContent='تُعرض النتيجة عند الإنهاء';}");
  code = replaceExact(code, "if(jump){learn.active.index=Number(jump.dataset.jump);save();renderQuestion();return;}",
    "if(jump){const s=learn.active,index=Number(jump.dataset.jump);if(!s||index<0||index>s.ids.length-1||index>firstUnanswered(s))return;s.index=index;save();renderQuestion();return;}");
  code = replaceExact(code, "const s=learn.active;s.index=Math.max(0,Math.min(s.ids.length-1,s.index+(action==='next'?1:-1)))",
    "const s=learn.active;if(action==='next'&&!s.responses[s.ids[s.index]]?.locked)return;s.index=Math.max(0,Math.min(s.ids.length-1,s.index+(action==='next'?1:-1)))");
  code = replaceExact(code, "if(action==='finish')finish();if(action==='finish-force')finish(true);",
    "if(action==='finish')finish();");
  code = replaceExact(code, "  if(action==='first-unanswered'){const s=learn.active;s.index=s.ids.findIndex(id=>!s.responses[id]?.locked);save();renderQuestion();}\n", "");
  code = replaceExact(code, '<div id="finishNotice" class="finish-notice" hidden></div>', '');
  code = replaceExact(code, '</div></section><section class="panel next-step"><span class="eyebrow dark">خطوة مرتبطة بجولتك</span><h2>${esc(followup.question?.skill||weak?.name||\'ثبّت ما تعلمته\')}</h2>',
    '</div></section>${s.focus&&!rr?\'\':`<section class="panel next-step"><span class="eyebrow dark">خطوة مرتبطة بجولتك</span><h2>${s.focus?\'مصدر سؤال المهارة\':esc(followup.question?.skill||weak?.name||\'ثبّت ما تعلمته\')}</h2>');
  code = replaceExact(code, 'افتح خطة المهارة والتدريب ${icon(\'arrow\')}</a>`}</section></div>',
    'افتح خطة المهارة والتدريب ${icon(\'arrow\')}</a>`}</section>`}</div>');
  const start=code.indexOf(' function finish(force=false){');
  const end=code.indexOf('  for(const id of s.ids)',start);
  if(start<0||end<0)throw Error('answer_progression_finish_boundary_changed');
  return patchCompleteStudentLearning(code.slice(0,start)+` function finish(){
  const s=learn.active;if(!s||s.finished)return;
  const first=firstUnanswered(s),unanswered=s.ids.length-first;
  if(unanswered){s.index=first;save();renderQuestion();toast('أكمل الإجابات قبل إظهار النتيجة.');$('input[name="answer"]')?.focus();return;}
`+code.slice(end));
}

export function patchTestSubmission(code) {
  return replaceExact(code, 'let h={},C=0,D=0;for(let f of m.questions)',
    'm.questions.some(f=>b.answers[f.id]?.choice==null)&&B(400,"answers_incomplete");let h={},C=0,D=0;for(let f of m.questions)');
}

function installTrialPaging({root, sections, actions, message, hasAnswer}) {
  const previous=actions.querySelector('[data-trial-previous]');
  const next=actions.querySelector('[data-trial-next]');
  const submit=actions.querySelector('[data-trial-submit]');
  const reading=[...root.querySelectorAll('[data-trial-passage]')];
  const first=selected.findIndex(q=>!hasAnswer(q));
  if(first>=0&&trialIndex>first)trialIndex=first;
  function show(focus=false) {
    const question=selected[trialIndex],last=trialIndex===selected.length-1;
    sections.forEach((section,index)=>section.hidden=index!==trialIndex);
    reading.forEach(passage=>passage.hidden=passage.dataset.trialPassage!==question.passage);
    previous.disabled=trialIndex===0;
    next.hidden=last;
    next.disabled=!hasAnswer(question);
    submit.hidden=!last;
    submit.disabled=!hasAnswer(question);
    if(!hasAnswer(question))message.textContent=last?'اختر إجابة قبل تسليم الاختبار.':'اختر إجابة لتفعيل «التالي».';
    else message.textContent=last?'اكتملت الإجابات. يمكنك مراجعتها ثم تسليمها.':'';
    root.querySelector('[data-trial-position]').textContent='السؤال '+num(trialIndex+1)+' من '+num(selected.length);
    if(focus){
      const heading=sections[trialIndex].querySelector('h2');
      heading.tabIndex=-1;
      heading.focus();
    }
  }
  previous.onclick=()=>{
    if(trialIndex===0)return;
    trialIndex--;rememberTrial();show(true);
  };
  next.onclick=()=>{
    if(trialIndex>=selected.length-1||!hasAnswer(selected[trialIndex]))return;
    trialIndex++;rememberTrial();show(true);
  };
  show();
  return show;
}

export function patchQuickTrialProgression(code) {
  code=replaceExact(code, 'questions:selected,answers:snapshot',
    "questions:selected.map(q=>({...q,passage:typeof q.passage==='string'?(passages[q.passage]||null):q.passage})),answers:snapshot");
  code=replaceExact(code, "let trialIdentity='',trialAnswers=Object.create(null),trialChecked=false;",
    "let trialIdentity='',trialAnswers=Object.create(null),trialChecked=false,trialIndex=0;\n"+installTrialPaging.toString());
  code=replaceExact(code, 'answers:trialAnswers,submitted:trialChecked','answers:trialAnswers,submitted:trialChecked,index:trialIndex');
  code=replaceExact(code, 'trialIdentity=identity;trialAnswers=Object.create(null);trialChecked=false;',
    'trialIdentity=identity;trialAnswers=Object.create(null);trialChecked=false;trialIndex=0;');
  code=replaceExact(code, "saved.answers&&typeof saved.answers==='object'){for(const q of selected)",
    "saved.answers&&typeof saved.answers==='object'){if(Number.isInteger(saved.index)&&saved.index>=0&&saved.index<selected.length)trialIndex=saved.index;for(const q of selected)");
  code=replaceExact(code, "trialAnswers=Object.create(null);trialChecked=false;rememberTrial();renderInteractive();",
    "trialAnswers=Object.create(null);trialChecked=false;trialIndex=0;rememberTrial();renderInteractive();");
  code=replaceExact(code, "content+='<section class=\"exam-passage\"><h2>'+esc(p.title)",
    "content+='<section class=\"exam-passage\" data-trial-passage=\"'+esc(q.passage)+'\"><h2>'+esc(p.title)");
  code=replaceExact(code, '<p class="nafs-trial-progress" role="status"',
    '<p class="nafs-trial-position" data-trial-position></p><p class="nafs-trial-progress" role="status"');
  code=replaceExact(code, '<button type="button" data-trial-submit class="primary">',
    '<button type="button" data-trial-previous>السابق</button><button type="button" data-trial-next class="primary">التالي</button><button type="button" data-trial-submit class="primary">');
  code=replaceExact(code, 'rememberTrial();updateProgress();};', 'rememberTrial();updateProgress();showTrialPage();};');
  code=replaceExact(code, " actions.querySelector('[data-trial-submit]').onclick=",
    " const showTrialPage=installTrialPaging({root,sections,actions,message,hasAnswer});\n actions.querySelector('[data-trial-submit]').onclick=");
  code=replaceExact(code, "if(missing>=0){message.textContent='أكمل '+num(selected.filter(q=>!hasAnswer(q)).length)+' أسئلة متبقية قبل التسليم.';",
    "if(missing>=0){trialIndex=missing;showTrialPage();message.textContent='أكمل الإجابات قبل التسليم.';");
  return replaceExact(code, "onclick=reset;updateProgress();window.NafsNumerals", "onclick=reset;updateProgress();showTrialPage();window.NafsNumerals");
}
